// One-time helper: copies the old saved prices (Netlify Blobs) into the Supabase database, a piece at a time (a normal function only runs ~10 seconds).
// Nothing is deleted from the old storage, and copying never overwrites anything already in the database, so it is safe to run again.
//   { action: "status" } -> { dbConfigured, dbWorks, dbError, oldRestaurants: [{ name, key, rows }], oldRows }
//   { action: "copy", key, offset } -> { copied, next }   (next = where to continue, or null when this restaurant is done)
import { guard, json, readBody } from "../../lib/http.mjs";
import { openStore, historyKey } from "../../lib/store.mjs";
import { dbOn, dbImport, dbCheck, DbError } from "../../lib/history-db.mjs";

const CHUNK = 500;

export default async (req) => {
  const blocked = guard(req);
  if (blocked) return blocked;
  try {
    const { action, key, offset } = await readBody(req);
    const store = await openStore();
    const { blobs } = await store.list({ prefix: "history/" });

    if (action === "copy") {
      if (!dbOn()) return json(400, { error: "The database is not connected yet (SUPABASE_URL and SUPABASE_SERVICE_KEY are missing in Netlify)." });
      if (typeof key !== "string" || !key.startsWith("history/")) return json(400, { error: "Unknown restaurant." });
      const rec = await store.get(key, { type: "json" });
      if (!rec || !Array.isArray(rec.rows)) return json(404, { error: "That restaurant is no longer in the old storage." });
      const from = Math.max(0, Number(offset) || 0), part = rec.rows.slice(from, from + CHUNK);
      const k = historyKey(rec.name);
      const copied = part.length ? await dbImport(part.map((r) => ({ ...r, restaurant: rec.name, restaurant_key: k, platform: r.platform || "", regular_price: r.regular_price ?? "" }))) : 0;
      return json(200, { copied, next: from + CHUNK < rec.rows.length ? from + CHUNK : null });
    }

    const records = await Promise.all(blobs.map(async (b) => ({ key: b.key, rec: await store.get(b.key, { type: "json" }) })));
    const old = records.filter((x) => x.rec && Array.isArray(x.rec.rows)).map((x) => ({ name: x.rec.name, key: x.key, rows: x.rec.rows.length }));
    let dbWorks = false, dbError = "";
    if (dbOn()) { try { await dbCheck(); dbWorks = true; } catch (e) { dbError = e.message; } }
    return json(200, { dbConfigured: dbOn(), dbWorks, dbError, oldRestaurants: old, oldRows: old.reduce((n, r) => n + r.rows, 0) });
  } catch (e) {
    return json(e instanceof DbError ? 502 : 500, { error: e.message });
  }
};
