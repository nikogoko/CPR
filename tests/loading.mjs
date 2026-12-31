// While the saved prices are still arriving, the Compare tabs say "Loading…", not "no prices".
import { createRequire } from "node:module";
const require = createRequire("/home/user/cpr/package.json");
const { chromium } = require("playwright"); const http = require("http"), fs = require("fs");
const { DEFAULTS } = await import("/home/user/cpr/lib/settings-rules.mjs");
const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(fs.readFileSync("/home/user/cpr/index.html")); }).listen(8795);
const R = (restaurant, price) => ({ restaurant, platform: "Wolt", item: "Margherita", size: "Pizza 33", sale_price: price, regular_price: "", notes: "", date: "2026-11-01" });
const rows = [R("Gennaro", 25), R("Domino", 26)];
let bad = 0; const ck = (n, c) => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", n); };
const b = await chromium.launch(); const p = await b.newPage();
await p.route("**/.netlify/functions/*", async (r) => { const n = r.request().url().split("/").pop();
  if (n === "history") await new Promise((res) => setTimeout(res, 1500));   // a slow database
  r.fulfill({ json: n === "settings" ? { settings: DEFAULTS, defaults: DEFAULTS } : n === "usage" ? { today: 0, month: 0, limit: 50 } : n === "sources" ? { sources: {}, auto: null } : n === "links" ? { links: {} } : { rows, next: null } }); });
await p.goto("http://localhost:8795/"); await p.fill("#pw", "x"); await p.click("#loginBtn"); await p.waitForTimeout(500);
await p.locator("#tabs button", { hasText: /^.?\s*Compare$/ }).first().click().catch(async () => { await p.locator("#tabs button", { hasText: "Compare" }).first().click(); });
await p.waitForTimeout(300);
const early = (await p.textContent("#cmpEmpty")).trim();
ck("Compare says Loading… while the prices are still coming", early === "Loading…");
await p.waitForTimeout(2200);
ck("after they arrive, the comparison shows (no 'Loading…', no 'Save prices for at least two')", (await p.isHidden("#cmpEmpty")) || !/Loading|at least two/.test(await p.textContent("#cmpEmpty")));
await p.locator("#tabs button", { hasText: "Compare line" }).click(); await p.waitForTimeout(300);
ck("Compare line shows the dish list after loading", (await p.$$eval("#lnItem option", (o) => o.length)) >= 1);
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
