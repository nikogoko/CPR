// The two main tabs, Gennaro (pizza) and Lime (cakes): each shows only its own restaurants; Move, Save-on-Lime and a reload all behave. Real page + real server functions (old storage, in memory).
import { createRequire } from "node:module";
const require = createRequire("/home/user/cpr/package.json");
const { chromium } = require("playwright"); const http = require("http"), fs = require("fs");
const mem = new Map();
globalThis.__priceTrackerTestStore = { get: async (k) => (mem.has(k) ? JSON.parse(JSON.stringify(mem.get(k))) : null), setJSON: async (k, v) => mem.set(k, JSON.parse(JSON.stringify(v))), delete: async (k) => mem.delete(k), list: async ({ prefix } = {}) => ({ blobs: [...mem.keys()].filter((k) => k.startsWith(prefix || "")).map((key) => ({ key })) }) };
process.env.SITE_PASSWORD = "pw"; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY;
const fns = {}; for (const n of ["history", "save", "settings", "usage", "sources", "links", "pending", "passkey"]) fns[n] = (await import(`/home/user/cpr/netlify/functions/${n}.mjs`)).default;
const call = async (fn, b) => { const r = await fn(new Request("http://x/f", { method: "POST", headers: { "x-site-password": "pw" }, body: JSON.stringify(b) })); return [r.status, await r.json()]; };
let bad = 0; const ck = (n, c) => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", n); };
const R = (restaurant, item, size, price) => ({ restaurant, platform: "Wolt", item, size, sale_price: String(price), regular_price: "", notes: "", date: "2026-11-01" });
await call(fns.save, { rows: [R("Gennaro", "Margherita", "Pizza 33", 31.95), R("Luna Pizza Bar", "Margherita", "Pizza 33", 29), R("Lime", "Napoleon", "Cakes", 24), R("Lime", "Honey cake", "Cakes", 22), R("Assorti", "Napoleon", "Cakes", 26), R("Assorti", "Honey cake", "Cakes", 21)] });
const srv = http.createServer(async (q, r) => {
  const m = /^\/\.netlify\/functions\/(\w+)/.exec(q.url);
  if (!m) { r.setHeader("content-type", "text/html"); return r.end(fs.readFileSync("/home/user/cpr/index.html")); }
  const chunks = []; for await (const c of q) chunks.push(c);
  const resp = await fns[m[1]](new Request("http://localhost" + q.url, { method: q.method, headers: q.headers, body: q.method === "POST" ? Buffer.concat(chunks) : undefined }));
  r.statusCode = resp.status; r.setHeader("content-type", "application/json"); r.end(Buffer.from(await resp.arrayBuffer()));
}).listen(8797);
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1100, height: 900 } }); const p = await ctx.newPage();
const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
const tabs = async () => (await p.$$eval("#tabs button", (x) => x.map((y) => y.textContent.replace(/^[^\w]+\s*/, "")))).join("|");
const open = async () => { await p.goto("http://localhost:8797/"); await p.waitForTimeout(500); if (await p.isVisible("#pw")) { await p.fill("#pw", "pw"); await p.click("#loginBtn"); } await p.waitForSelector("#tabs button"); await p.waitForTimeout(800); };
await open();
ck("starts on Gennaro: its restaurants only", /Gennaro/.test(await tabs()) && /Luna Pizza Bar/.test(await tabs()) && !/\bLime\b/.test(await tabs()));
await p.click('#brands button[data-b="lime"]'); await p.waitForTimeout(300);
ck("Lime tab shows the cake restaurant Lime, not the pizza places", /Lime/.test(await tabs()) && !/Gennaro|Luna/.test(await tabs()));
ck("Lime tab is themed (body.lime) and titled", (await p.evaluate(() => document.body.classList.contains("lime"))) && /Lime/.test(await p.textContent("#brandTitle")));
// Assorti has not been filed anywhere: it is on Gennaro until moved
ck("a restaurant nobody filed under Lime stays on Gennaro (Assorti not on Lime yet)", !/Assorti/.test(await tabs()));
await p.click('#brands button[data-b="gennaro"]'); await p.waitForTimeout(300);
ck("... and Assorti shows on the Gennaro tab", /Assorti/.test(await tabs()));
await p.locator("#tabs button", { hasText: "Assorti" }).first().click(); await p.waitForTimeout(300);
ck("a restaurant page offers 'Move to Lime'", (await p.textContent("#moveBrand")).trim() === "Move to Lime");
await p.click("#moveBrand"); await p.waitForTimeout(800);
ck("after Move to Lime, Assorti left the Gennaro tab", !/Assorti/.test(await tabs()));
await p.click('#brands button[data-b="lime"]'); await p.waitForTimeout(300);
ck("... and is on the Lime tab", /Assorti/.test(await tabs()));
const [, st] = await call(fns.settings, { action: "load" });
ck("the server remembers it (so every device agrees)", st.settings.limeRestaurants.includes("Assorti"));
// Compare on the Lime tab: Lime is the restaurant to beat, only cake restaurants are compared
await p.locator("#tabs button", { hasText: "Compare" }).first().click(); await p.waitForTimeout(500);
const ref = await p.evaluate(() => document.querySelector("#cmpRef")?.value);
ck("Compare on Lime starts from Lime", ref === "Lime");
ck("Compare on Lime lists only cake restaurants", !/Gennaro|Luna/.test(await p.textContent("#compareView")));
// saving prices while on the Lime tab files a NEW restaurant under Lime
await p.click('#tabs button:has-text("Add")');
await p.selectOption("#rest", "__new"); await p.fill("#newRest", "Entree"); await p.selectOption("#platform", "Wolt");
await p.route("**/.netlify/functions/extract", (r) => r.fulfill({ json: { items: [{ item: "Napoleon", size: "Cakes", sale_price: "25", regular_price: "", notes: "", popular: false, isNew: false, age18: false }], unreadable: 0 } }));
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
await p.setInputFiles("#files", [{ name: "a.png", mimeType: "image/png", buffer: PNG }]); await p.click("#readBtn");
await p.waitForFunction(() => document.querySelectorAll("#rows tr").length >= 1, null, { timeout: 10000 });
await p.click("#saveBtn"); await p.waitForFunction(() => /Saved \d+ price/.test(document.querySelector("#status").textContent), null, { timeout: 15000 }); await p.waitForTimeout(1500);
ck("a restaurant saved on the Lime tab appears there", /Entree/.test(await tabs()));
// a reload remembers the tab and the filing
await open();
ck("after a reload the page is still on Lime", /Lime/.test(await tabs()) && /Entree/.test(await tabs()) && !/Gennaro/.test(await tabs()));
await p.screenshot({ path: process.env.SHOT || "/tmp/lime.png" });
await p.click('#brands button[data-b="gennaro"]'); await p.waitForTimeout(300);
ck("back on Gennaro: pizza places only, no Entree/Assorti/Lime", /Gennaro/.test(await tabs()) && !/Entree|Assorti|\bLime\b/.test(await tabs()));
// resetting the rules does not un-file restaurants
await call(fns.settings, { action: "reset" });
ck("resetting the rules keeps the Lime filing", (await call(fns.settings, { action: "load" }))[1].settings.limeRestaurants.includes("Entree"));
ck("no errors in the page", errs.length === 0); if (errs.length) console.log(errs);
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
