const mem = new Map();
globalThis.__priceTrackerTestStore = { get: async (k) => (mem.has(k) ? JSON.parse(JSON.stringify(mem.get(k))) : null), setJSON: async (k, v) => mem.set(k, JSON.parse(JSON.stringify(v))), delete: async (k) => mem.delete(k), list: async ({ prefix } = {}) => ({ blobs: [...mem.keys()].filter((k) => k.startsWith(prefix || "")).map((key) => ({ key })) }) };
process.env.SITE_PASSWORD = "pw"; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY;
const H = (await import("/home/user/cpr/netlify/functions/history.mjs")).default, Sv = (await import("/home/user/cpr/netlify/functions/save.mjs")).default, St = (await import("/home/user/cpr/netlify/functions/settings.mjs")).default;
const call = async (fn, b) => { const r = await fn(new Request("http://x/f", { method: "POST", headers: { "x-site-password": "pw" }, body: JSON.stringify(b) })); return [r.status, await r.json()]; };
let bad = 0; const ck = (n, c) => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", n); };
const R = (o) => ({ restaurant: "G", platform: "Wolt", item: "M", size: "S", sale_price: 5, regular_price: "", notes: "", date: "2026-11-01", ...o });
await call(Sv, { rows: [1, 2, 3, 4, 5].map((i) => R({ item: "m" + i })) });
const got = []; let after = 0, n = 0; for (;;) { const [, o] = await call(H, { action: "readPage", after, limit: 2 }); got.push(...o.rows); n++; if (o.next === null) break; after = o.next; }
ck("old storage: readPage gives 5 rows in 3 pages", got.length === 5 && n === 3);
let [s, o] = await call(St, { action: "save", settings: { myRestaurant: "Domino" } });
ck("settings: myRestaurant saved", s === 200 && o.settings.myRestaurant === "Domino");
[s, o] = await call(St, { action: "save", settings: { myRestaurant: "x".repeat(101) } });
ck("settings: a 101-letter name refused", s === 400);
process.exit(bad ? 1 : 0);
