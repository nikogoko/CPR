// The database backend, end to end: the REAL site functions against a REAL local Postgres (through the PostgREST stand-in).
import { fakeFetch, pool, log } from "./emulator.mjs";
import { createRequire } from "node:module";
const ExcelJS = createRequire("/home/user/cpr/package.json")("exceljs");
const mem = new Map();
globalThis.__priceTrackerTestStore = {
  get: async (k) => (mem.has(k) ? JSON.parse(JSON.stringify(mem.get(k))) : null), setJSON: async (k, v) => mem.set(k, JSON.parse(JSON.stringify(v))), delete: async (k) => mem.delete(k),
  list: async ({ prefix } = {}) => ({ blobs: [...mem.keys()].filter((k) => k.startsWith(prefix || "")).map((key) => ({ key })) })
};
process.env.SITE_PASSWORD = "pw"; process.env.SUPABASE_URL = "https://example.supabase.co"; process.env.SUPABASE_SERVICE_KEY = "svc";
const H = (await import("/home/user/cpr/netlify/functions/history.mjs")).default, Sv = (await import("/home/user/cpr/netlify/functions/save.mjs")).default;
const Ex = (await import("/home/user/cpr/netlify/functions/export.mjs")).default, Mg = (await import("/home/user/cpr/netlify/functions/migratehistory.mjs")).default;
const { pruneAutomatic } = await import("/home/user/cpr/lib/prune.mjs"), { saveRows } = await import("/home/user/cpr/lib/save-rows.mjs"), { historyKey } = await import("/home/user/cpr/lib/store.mjs");
const call = async (fn, b) => { const r = await fn(new Request("http://x/f", { method: "POST", headers: { "x-site-password": "pw" }, body: JSON.stringify(b) })); return [r.status, await r.json().catch(() => ({}))]; };
let bad = 0; const ck = (n, c) => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", n); };
const R = (o = {}) => ({ restaurant: "Gennaro", platform: "Wolt", item: "Margherita", size: "Pizza 33", sale_price: 25, regular_price: "", notes: "", popular: false, isNew: false, age18: false, date: "2026-11-10", ...o });
await pool.query("truncate history_rows restart identity");

// 0. the database is not used until it is switched on: with no keys the old storage answers
globalThis.__priceTrackerDbFetch = undefined; delete process.env.SUPABASE_URL;
let [s0] = await call(Sv, { rows: [R({ item: "Blobs only" })] });
ck("without SUPABASE_URL the old storage is used (nothing reaches the database)", s0 === 200 && (await pool.query("select count(*) from history_rows")).rows[0].count === "0" && mem.has(historyKey("Gennaro")));
process.env.SUPABASE_URL = "https://example.supabase.co"; globalThis.__priceTrackerDbFetch = fakeFetch;

// 1. saving through the real save function
let [st, out] = await call(Sv, { rows: [R(), R({ item: "Pepperoni", sale_price: 30, regular_price: 34, popular: true, notes: "-10%" }), R({ restaurant: "Domino", item: "Margherita", sale_price: 26 })] });
ck("save answers saved 3, replaced 0", st === 200 && out.saved === 3 && out.replaced === 0);
[st, out] = await call(Sv, { rows: [R({ restaurant: "GENNARO", item: "margherita", size: "pizza 33", sale_price: 27 })] });
ck("saving the same entry again replaces it (case-insensitive) and keeps the first spelling of the name", out.replaced === 1 && (await pool.query("select restaurant, sale_price from history_rows where lower(item)='margherita' and restaurant_key=$1", [historyKey("Gennaro")])).rows.every((r) => r.restaurant === "Gennaro") );
[st, out] = await call(Sv, { rows: [R({ item: "Dup", sale_price: 1 }), R({ item: "Dup", sale_price: 2 })] });
ck("two identical rows in one save do not crash; the last wins", st === 200 && Number((await pool.query("select sale_price from history_rows where item='Dup'")).rows[0].sale_price) === 2);
[st, out] = await call(Sv, { rows: [R({ sale_price: "abc" })] });
ck("a bad price is still refused with a plain message", st === 400 && /valid sale price/.test(out.error));
// automatic never overwrites by hand
await saveRows(globalThis.__priceTrackerTestStore, [R({ sale_price: 99 })], { auto: true, clearPending: false });
ck("an automatic save does not overwrite a price saved by hand", Number((await pool.query("select sale_price from history_rows where item='Margherita' and restaurant_key=$1", [historyKey("Gennaro")])).rows[0].sale_price) === 27);
await saveRows(globalThis.__priceTrackerTestStore, [R({ item: "Auto", date: "2026-09-01 06:00", sale_price: 5 })], { auto: true, clearPending: false });
await saveRows(globalThis.__priceTrackerTestStore, [R({ item: "Auto", date: "2026-09-01 06:00", sale_price: 6 })], { auto: true, clearPending: false });
ck("an automatic save does update an automatic row; rows are marked auto", (await pool.query("select sale_price, auto from history_rows where item='Auto'")).rows.map((r) => `${r.sale_price}/${r.auto}`).join() === "6/true");

// 2. reading in pages
const total = Number((await pool.query("select count(*) from history_rows")).rows[0].count);
const seen = []; let after = 0, pages = 0;
for (;;) { const [s, o] = await call(H, { action: "readPage", after, limit: 2 }); ck("page " + (pages + 1) + " answers 200", s === 200); seen.push(...o.rows); pages++; if (o.next === null) break; after = o.next; if (pages > 20) break; }
ck(`all ${total} rows arrive in pages of 2, none twice`, seen.length === total && new Set(seen.map((r) => r.restaurant + r.item + r.date)).size === total && pages === Math.ceil(total / 2));
const pep = seen.find((r) => r.item === "Pepperoni");
ck("a row comes back in the page's format (isNew, popular, numbers, regular price)", pep.popular === true && pep.isNew === false && pep.sale_price === 30 && pep.regular_price === 34 && pep.restaurant === "Gennaro" && pep.notes === "-10%");
ck("an empty regular price comes back as an empty string", seen.find((r) => r.item === "Margherita" && r.restaurant === "Domino").regular_price === "");
const [, one] = await call(H, { action: "read" });
ck("the old 'read' still returns everything (older pages keep working)", one.rows.length === total);

// 3. delete a day
const [s404] = await call(H, { action: "deleteDate", restaurant: "Nobody", platform: "Wolt", date: "2026-11-10" });
ck("deleting a day of an unknown restaurant says 404", s404 === 404);
[st, out] = await call(H, { action: "deleteDate", restaurant: "domino", platform: "Wolt", date: "2026-11-10" });
ck("deleting a restaurant's app-day removes just those rows", st === 200 && out.removed === 1 && Number((await pool.query("select count(*) from history_rows")).rows[0].count) === total - 1);

// 4. Excel export from the database
const [se, ex] = await call(Ex, {}); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(ex.base64, "base64"));
ck("the Excel export works from the database (All data has every row)", se === 200 && wb.getWorksheet("All data").rowCount - 1 === total - 1);

// 5. cleanup of old automatic rows
const removed = await pruneAutomatic(globalThis.__priceTrackerTestStore, "2026-11-20", 30);
ck("cleanup removes automatic rows older than 30 days, keeps hand-saved ones", removed === 1 && Number((await pool.query("select count(*) from history_rows where item='Auto'")).rows[0].count) === 0 && Number((await pool.query("select count(*) from history_rows where item='Margherita'")).rows[0].count) > 0);

// 6. moving the old storage over
mem.clear(); await pool.query("truncate history_rows restart identity");
const old = [R({ item: "Old A", sale_price: 7 }), R({ item: "Old B", date: "2026-08-01 06:00", auto: true, regular_price: 9 }), R({ item: "Old C", platform: "" })];
for (let i = 0; i < 1100; i++) old.push(R({ item: "Bulk " + i, date: "2026-07-01" }));
mem.set(historyKey("Gennaro"), { name: "Gennaro", rows: old }); mem.set(historyKey("Domino"), { name: "Domino", rows: [R({ restaurant: "Domino", item: "D1" })] });
let [ss, status] = await call(Mg, { action: "status" });
ck("status: database works, shows the old storage's restaurants and row count", ss === 200 && status.dbConfigured && status.dbWorks && status.oldRows === old.length + 1 && status.oldRestaurants.length === 2);
let copied = 0, calls = 0;
for (const r of status.oldRestaurants) for (let offset = 0; offset !== null; ) { const [cs, co] = await call(Mg, { action: "copy", key: r.key, offset }); if (cs !== 200) { console.log(co); break; } copied += co.copied; offset = co.next; calls++; }
ck(`all ${old.length + 1} rows copied (in pieces of 500: ${calls} calls)`, copied === old.length + 1 && calls === 4);
ck("copied rows keep their auto mark, empty platform and regular price", (await pool.query("select auto, regular_price from history_rows where item='Old B'")).rows[0].auto === true && Number((await pool.query("select regular_price from history_rows where item='Old B'")).rows[0].regular_price) === 9 && (await pool.query("select platform from history_rows where item='Old C'")).rows[0].platform === "");
let again = 0; for (const r of status.oldRestaurants) for (let offset = 0; offset !== null; ) { const [, co] = await call(Mg, { action: "copy", key: r.key, offset }); again += co.copied; offset = co.next; }
ck("copying again adds nothing and breaks nothing", again === 0 && Number((await pool.query("select count(*) from history_rows")).rows[0].count) === old.length + 1);
await pool.query("update history_rows set sale_price = 100 where item = 'Old A'");
for (let offset = 0; offset !== null; ) { const [, co] = await call(Mg, { action: "copy", key: status.oldRestaurants[0].key, offset }); offset = co.next; }
ck("copying never overwrites a newer price already in the database", Number((await pool.query("select sale_price from history_rows where item='Old A'")).rows[0].sale_price) === 100);

// 7. clear messages when something is wrong
process.env.SUPABASE_SERVICE_KEY = "";
globalThis.__priceTrackerDbFetch = (u, o) => fakeFetch(u, { ...o, headers: { ...o.headers, apikey: "BAD" } });
[ss, status] = await call(Mg, { action: "status" });
ck("a wrong key gives a plain message (not a crash)", ss === 200 && status.dbWorks === false && /refused the key/.test(status.dbError));
[st, out] = await call(Sv, { rows: [R({ item: "X" })] });
ck("saving with a wrong key says so", st >= 400 && /refused the key/.test(out.error));
globalThis.__priceTrackerDbFetch = async () => new Response(JSON.stringify({ message: 'relation "public.history_rows" does not exist' }), { status: 404 });
[ss, status] = await call(Mg, { action: "status" });
ck("a missing table says to run the setup code", /setup is missing/.test(status.dbError));
globalThis.__priceTrackerDbFetch = async () => { throw new Error("getaddrinfo ENOTFOUND"); };
[st, out] = await call(H, { action: "readPage", after: 0 });
ck("no network says it could not reach the database", st === 502 && /Could not reach the database/.test(out.error));

// 8. Supabase answers at most 1000 rows per request, however many are asked for (the real cause of "only one restaurant shows")
globalThis.__priceTrackerDbFetch = fakeFetch; process.env.SUPABASE_SERVICE_KEY = "svc";
await pool.query("truncate history_rows restart identity");
await pool.query("insert into history_rows (restaurant_key, restaurant, platform, item, size, sale_price, date) select 'k'||(i%3), 'R'||(i%3), 'Wolt', 'Item '||i, 'S', 5, '2026-11-01' from generate_series(1,2600) i");
const big = []; let aft = 0, reqs = 0;
for (;;) { const [s, o] = await call(H, { action: "readPage", after: aft, limit: 4000 }); big.push(...o.rows); reqs++; if (o.next === null) break; aft = o.next; if (reqs > 20) break; }
ck("2600 rows arrive in full although the database answers 1000 at a time (3 restaurants)", big.length === 2600 && new Set(big.map((r) => r.restaurant)).size === 3);
const [, ex2] = await call(Ex, {}); const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(Buffer.from(ex2.base64, "base64"));
ck("the Excel export also gets all 2600 rows", wb2.getWorksheet("All data").rowCount - 1 === 2600);
console.log("   sample of requests sent:", log.slice(0, 3).join(" | "));

// 9. "Show the last N days": nothing is deleted; every restaurant + app still shows its newest day
const dAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
await pool.query("truncate history_rows restart identity");
await call(Sv, { rows: [
  R({ date: dAgo(2) + " 10:00", item: "New A" }), R({ date: dAgo(50), item: "Mid A" }), R({ date: dAgo(120), item: "Old A" }),
  R({ platform: "Glovo", date: dAgo(200), item: "Glovo only old" }), R({ platform: "Glovo", date: dAgo(200), item: "Glovo only old 2", sale_price: 9 }), R({ platform: "Glovo", date: dAgo(300), item: "Glovo older still" }),
  R({ restaurant: "Ghost Cafe", date: dAgo(500), item: "Ghost dish" }), R({ restaurant: "Ghost Cafe", date: dAgo(520), item: "Ghost older" })
] });
const readAll = async () => { const got = []; let a = 0; for (let i = 0; i < 30; i++) { const [s, o] = await call(H, { action: "readPage", after: a, limit: 4000 }); got.push(...o.rows); if (o.next === null) break; a = o.next; } return got; };
mem.set("settings", { keepAutomaticDays: 30 });
let w = (await readAll()).map((r) => r.item).sort();
ck("30 days: the last 30 days + each restaurant/app's newest day only", JSON.stringify(w) === JSON.stringify(["Ghost dish", "Glovo only old", "Glovo only old 2", "New A"].sort()));
mem.set("settings", { keepAutomaticDays: 90 });
w = (await readAll()).map((r) => r.item);
ck("90 days adds the 50-days-ago day", w.includes("Mid A") && !w.includes("Old A") && w.includes("Ghost dish"));
mem.set("settings", { keepAutomaticDays: 365 });
w = (await readAll()).map((r) => r.item);
ck("365 days shows everything within a year (+ the Ghost cafe's newest day)", w.includes("Old A") && w.includes("Glovo older still") && w.includes("Ghost dish") && !w.includes("Ghost older"));
ck("nothing was deleted from the database", (await pool.query("select count(*) from history_rows")).rows[0].count === "8");
mem.delete("settings");
const [, oldRead] = await call(H, { action: "read" });
ck("the old all-at-once read follows the same window", oldRead.rows.length === 7);
await pool.end(); process.exit(bad ? 1 : 0);
