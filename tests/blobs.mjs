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

// "Show the last N days" (old storage): nothing deleted; each restaurant + app keeps its newest day
const dAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
mem.clear();
await call(Sv, { rows: [R({ date: dAgo(2), item: "New" }), R({ date: dAgo(60), item: "Old" }), R({ restaurant: "Ghost", date: dAgo(400), item: "Ghost dish" }), R({ restaurant: "Ghost", date: dAgo(420), item: "Ghost older" })] });
await call(St, { action: "save", settings: { keepAutomaticDays: 30 } });
const win = async () => { const [, o] = await call(H, { action: "readPage", after: 0, limit: 100 }); return o.rows.map((r) => r.item).sort().join(","); };
ck("old storage, 30 days: last 30 days + newest day of each restaurant", await win() === "Ghost dish,New");
await call(St, { action: "save", settings: { keepAutomaticDays: 90 } });
ck("old storage, 90 days adds the older day", await win() === "Ghost dish,New,Old");
process.exit(bad ? 1 : 0);
