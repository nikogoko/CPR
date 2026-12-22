// The saved prices can live in a Supabase database (table history_rows, see supabase/setup.sql) instead of Netlify Blobs.
// It is used only when SUPABASE_URL and SUPABASE_SERVICE_KEY are set in Netlify; until then the site keeps using Blobs, so nothing breaks.
// The server talks to Supabase's web interface (PostgREST) with the secret service key; the key never reaches the page.
// Tests replace the network with globalThis.__priceTrackerDbFetch.

export class DbError extends Error {}

const url = () => String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/i, "");   // also fine if the address was pasted with /rest/v1 on the end
const key = () => String(process.env.SUPABASE_SERVICE_KEY || "").trim();
export const dbOn = () => !!globalThis.__priceTrackerDbFetch || !!(url() && key());

const TIMEOUT_MS = 8000;   // a normal function may only run about 10 seconds

async function call(path, { method = "GET", body, prefer } = {}) {
  const f = globalThis.__priceTrackerDbFetch || fetch;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await f(`${url()}/rest/v1/${path}`, {
      method, signal: ctl.signal,
      headers: { apikey: key(), ...(key().startsWith("sb_") ? {} : { Authorization: `Bearer ${key()}` }), "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) },   // the new sb_secret_ keys are not JWTs: apikey alone; the older service_role key is a JWT and also goes in Authorization
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (e) {
    throw new DbError(e?.name === "AbortError" ? "The database took too long to answer. Please try again." : "Could not reach the database: " + (e?.message || e));
  } finally { clearTimeout(timer); }
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    const msg = String(data?.message || data?.hint || text || res.status);
    if (res.status === 401 || res.status === 403) throw new DbError("The database refused the key. Check SUPABASE_SERVICE_KEY in Netlify (use the service_role secret key, not the anon key), then redeploy.");
    if (/history_rows|upsert_history|import_history|prune_auto|schema cache/i.test(msg) && (res.status === 404 || /does not exist|not find|schema cache/i.test(msg)))
      throw new DbError("The database is reachable but the setup is missing. Paste supabase/setup.sql into Supabase > SQL Editor and press Run.");
    throw new DbError("Database error: " + msg);
  }
  return data;
}

// What the page and the rest of the server call a row (a row from the database -> the shape used everywhere else).
const fromDb = (r) => ({
  restaurant: r.restaurant, platform: r.platform || "", item: r.item, size: r.size, sale_price: Number(r.sale_price),
  regular_price: r.regular_price === null || r.regular_price === undefined ? "" : Number(r.regular_price),
  notes: r.notes || "", popular: r.popular === true, isNew: r.is_new === true, age18: r.age18 === true, date: r.date, ...(r.auto ? { auto: true } : {})
});

// rows must already be checked and carry restaurant_key. Returns { saved, replaced, skipped }.
export const dbUpsert = (rows, auto) => call("rpc/upsert_history", { method: "POST", body: { p_rows: rows, p_auto: !!auto } });
// Copies rows in without overwriting; each row keeps its own auto mark. Returns how many were new.
export const dbImport = (rows) => call("rpc/import_history", { method: "POST", body: { p_rows: rows } });
export const dbPrune = (cutoff) => call("rpc/prune_auto", { method: "POST", body: { p_cutoff: cutoff } });

// Supabase answers at most 1000 rows per request (its "max rows" setting), however many are asked for, so a short answer does NOT mean the end.
// Keep asking until an empty answer comes back.
const PART = 1000;
const quoted = (v) => encodeURIComponent('"' + String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"');   // a value PostgREST reads as plain text
async function rowsAfter(after, want, filter = "") {   // up to `want` rows after an id, oldest first; stops early only when the table has no more
  const got = [];
  while (got.length < want) {
    const list = (await call(`history_rows?select=*&id=gt.${got.length ? got[got.length - 1].id : after}${filter}&order=id.asc&limit=${Math.min(PART, want - got.length)}`)) || [];
    if (!list.length) return { got, end: true };
    got.push(...list);
  }
  return { got, end: false };
}

// Every restaurant + app also shows its newest saved day, even when that day is older than the cutoff.
// Walks the restaurant + app pairs from the newest to the oldest (one small question each) and stops at the first one inside the window.
async function newestOldDays(cutoff) {
  const out = [], seen = [];
  for (let guardN = 0; guardN < 150; guardN++) {
    const skip = seen.length ? `&and=(${seen.map(([k, p]) => `or(restaurant_key.neq.${quoted(k)},platform.neq.${quoted(p)})`).join(",")})` : "";
    const top = ((await call(`history_rows?select=restaurant_key,platform,date&order=date.desc&limit=1${skip}`)) || [])[0];
    if (!top) break;
    seen.push([top.restaurant_key, top.platform]);
    if (String(top.date) >= cutoff) continue;   // inside the window: already shown
    const same = `&restaurant_key=eq.${quoted(top.restaurant_key)}&platform=eq.${quoted(top.platform)}&date=eq.${quoted(top.date)}`;
    out.push(...(await rowsAfter(0, 10000, same)).got);
  }
  return out;
}

// A page of rows after the given id, oldest id first. Returns { rows, next } where next is null at the end.
// With a cutoff ("YYYY-MM-DD"), only days from then on, plus each restaurant + app's newest day (added on the last page).
export async function dbReadPage(after = 0, limit = 5000, cutoff = "") {
  const n = Math.max(1, Math.min(10000, Number(limit) || 5000)), a = Math.max(0, Number(after) || 0);
  const { got, end } = await rowsAfter(a, n, cutoff ? `&date=gte.${quoted(cutoff)}` : "");
  const rows = got.map(fromDb);
  if (end && cutoff) rows.push(...(await newestOldDays(cutoff)).map(fromDb));
  return { rows, next: end ? null : got[got.length - 1].id };
}

// Everything, grouped like the old per-restaurant records: [{ name, rows }].
export async function dbReadAll() {
  const byName = new Map();
  for (let after = 0, more = true; more; ) {
    const { got, end } = await rowsAfter(after, 5000);
    for (const r of got) { const k = r.restaurant_key; if (!byName.has(k)) byName.set(k, { name: r.restaurant, rows: [] }); byName.get(k).rows.push(fromDb(r)); }
    more = !end; if (more) after = got[got.length - 1].id;
  }
  return [...byName.values()];
}

// Deletes one restaurant + app + day. Returns how many rows went.
export async function dbDeleteDate(restaurantKey, platform, date) {
  const q = `restaurant_key=eq.${encodeURIComponent(restaurantKey)}&platform=eq.${encodeURIComponent(platform)}&date=eq.${encodeURIComponent(date)}`;
  const gone = (await call(`history_rows?${q}&select=id`, { method: "DELETE", prefer: "return=representation" })) || [];
  return gone.length;
}

// Does one restaurant exist? (for a clear "not found" answer)
export async function dbHasRestaurant(restaurantKey) {
  return ((await call(`history_rows?select=id&restaurant_key=eq.${encodeURIComponent(restaurantKey)}&limit=1`)) || []).length > 0;
}

// Used by Settings to show whether the database works.
export async function dbCheck() {
  const some = (await call("history_rows?select=id&limit=1")) || [];
  const head = await call("history_rows?select=id&order=id.desc&limit=1");
  return { ok: true, any: some.length > 0, lastId: head?.[0]?.id || 0 };
}
