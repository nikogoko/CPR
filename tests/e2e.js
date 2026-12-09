// Whole-site check: the REAL page in Chromium talking to the REAL server functions (served by a tiny local server), in two storage modes.
//   node tests/e2e.js blobs      -> old storage (in memory)
//   node tests/e2e.js db         -> database mode (local Postgres `pt` from supabase/setup.sql + the PostgREST stand-in in tests/emulator.mjs; needs `npm i --no-save pg`)
// The screenshot read (extract) is faked in the browser; fetching from Wolt/Glovo and Face ID are NOT covered here.
// Run with NODE_PATH=$(npm root -g) so Playwright is found.
const { chromium } = require("playwright"); const http = require("http"), fs = require("fs"), path = require("path");
const mode = process.argv[2] === "db" ? "db" : "blobs", root = path.join(__dirname, "..");
let bad = 0; const ck = (m, c) => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", m); };
(async () => {
  const mem = new Map();
  globalThis.__priceTrackerTestStore = { get: async (k) => (mem.has(k) ? JSON.parse(JSON.stringify(mem.get(k))) : null), setJSON: async (k, v) => mem.set(k, JSON.parse(JSON.stringify(v))), delete: async (k) => mem.delete(k), list: async ({ prefix } = {}) => ({ blobs: [...mem.keys()].filter((k) => k.startsWith(prefix || "")).map((key) => ({ key })) }) };
  process.env.SITE_PASSWORD = "pw";
  let pool;
  if (mode === "db") {
    const em = await import(path.join(__dirname, "emulator.mjs")); pool = em.pool; await pool.query("truncate history_rows restart identity");
    process.env.SUPABASE_URL = "https://example.supabase.co"; process.env.SUPABASE_SERVICE_KEY = "svc"; globalThis.__priceTrackerDbFetch = em.fakeFetch;
  }
  const fns = {}; for (const n of ["history", "save", "pending", "settings", "usage", "sources", "links", "export", "migratehistory", "aimatch", "passkey"]) fns[n] = (await import(path.join(root, "netlify/functions", n + ".mjs"))).default;
  const srv = http.createServer(async (q, r) => {
    const m = /^\/\.netlify\/functions\/(\w+)/.exec(q.url);
    if (!m) { r.setHeader("content-type", "text/html"); return r.end(fs.readFileSync(path.join(root, "index.html"))); }
    const chunks = []; for await (const c of q) chunks.push(c);
    const resp = await fns[m[1]](new Request("http://localhost" + q.url, { method: q.method, headers: q.headers, body: q.method === "POST" ? Buffer.concat(chunks) : undefined }));
    r.statusCode = resp.status; r.setHeader("content-type", "application/json"); r.end(Buffer.from(await resp.arrayBuffer()));
  }).listen(mode === "db" ? 8796 : 8795);
  const url = "http://localhost:" + (mode === "db" ? 8796 : 8795) + "/";
  const b = await chromium.launch(); const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 1100, height: 900 } }); const p = await ctx.newPage();
  const errs = [], dialogs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => { dialogs.push(d.message()); d.accept(); });
  let reply = []; await p.route("**/.netlify/functions/extract", (r) => r.fulfill({ json: { items: reply, unreadable: 0 } }));
  const item = (name, size, price, reg = "", extra = {}) => ({ item: name, size, sale_price: String(price), regular_price: String(reg), notes: "", popular: false, isNew: false, age18: false, ...extra });
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const tab = (name) => p.locator("#tabs button", { hasText: name }).first();
  const readAndSave = async (restaurant, platform, items, date) => {
    await p.click('#tabs button:has-text("Add")');
    const have = await p.$$eval("#rest option", (o) => o.map((x) => x.value));
    if (have.includes(restaurant)) await p.selectOption("#rest", restaurant); else { await p.selectOption("#rest", "__new"); await p.fill("#newRest", restaurant); }
    await p.selectOption("#platform", platform); await p.fill("#date", date || "");
    reply = items; await p.setInputFiles("#files", [{ name: "a.png", mimeType: "image/png", buffer: PNG }]); await p.click("#readBtn");
    await p.waitForFunction((n) => document.querySelectorAll("#rows tr").length >= n, items.length, { timeout: 10000 });
    await p.click("#saveBtn"); await p.waitForFunction(() => /Saved \d+ price/.test(document.querySelector("#status").textContent), null, { timeout: 15000 });
    return p.textContent("#status");
  };

  // login: wrong then right
  await p.goto(url); await p.fill("#pw", "nope"); await p.click("#loginBtn"); await p.waitForTimeout(600);
  ck("a wrong password is refused", !(await p.isHidden("#pw")) || (await p.isHidden("#app")));
  await p.fill("#pw", "pw"); await p.click("#loginBtn"); await p.waitForTimeout(900);
  ck("the right password opens the site", !(await p.isHidden("#app")));

  // add + save
  let st = await readAndSave("Gennaro", "Wolt", [item("Margherita", "Pizza 33", 25, 30, { popular: true }), item("Pepperoni", "Pizza 33", 28), item("Cola 0.33 L", "Drinks", 4)], "2026-11-01");
  ck("saving 3 prices says so", /Saved 3 price/.test(st));
  await readAndSave("Gennaro", "Wolt", [item("Margherita", "Pizza 33", 27, 30), item("Pepperoni", "Pizza 33", 26), item("Cola 0.33 L", "Drinks", 4)], "2026-11-15");
  await readAndSave("Domino", "Wolt", [item("Margherita", "Pizza 33", 29), item("Pepperoni", "Pizza 33", 24), item("Cola 330 ml", "Drinks", 3)], "2026-11-15");
  await readAndSave("Domino", "Wolt", [item("Margherita", "Pizza 33", 26), item("Pepperoni", "Pizza 33", 30)], "2026-11-01");
  ck("the tabs show Gennaro and Domino", (await p.$$eval("#tabs button", (b) => b.map((x) => x.textContent))).join("|") === "➕ Add|Domino|Gennaro|⚖ Compare|📈 Compare line");

  // restaurant tab
  const allCats = async () => { await p.selectOption("#headSel", { label: "All categories (side by side)" }); await p.waitForTimeout(250); };
  await tab("Gennaro").click(); await p.waitForTimeout(400); await p.selectOption("#headSel", "Pizza 33"); await p.waitForTimeout(250);
  ck("Gennaro's tab: newest date first, price changes shown (Margherita +2, Pepperoni -2)", /15th November 2026/.test(await p.$eval("#dateSel", (s) => s.selectedOptions[0].textContent)) && (await p.$$eval("#grid .chg", (e) => e.map((x) => x.textContent.trim()))).join("|").includes("▲ 2.00") && (await p.$$eval("#grid .chg", (e) => e.map((x) => x.textContent.trim()))).join("|").includes("▼ 2.00"));
  const colours = await p.$$eval("#grid .chg", (e) => e.map((x) => (x.textContent.includes("▲") ? "up:" : "down:") + getComputedStyle(x).color));
  ck("Gennaro (my restaurant): a rise is red, a drop is green", colours.some((c) => c === "up:rgb(198, 40, 40)") && colours.some((c) => c === "down:rgb(31, 122, 46)"));
  await tab("Domino").click(); await p.waitForTimeout(400); await p.selectOption("#headSel", "Pizza 33"); await p.waitForTimeout(250);
  ck("Domino: the normal colours (rise green)", (await p.$$eval("#grid .chg", (e) => e.map((x) => (x.textContent.includes("▲") ? "up:" : "down:") + getComputedStyle(x).color))).some((c) => c === "up:rgb(31, 122, 46)" || c === "down:rgb(198, 40, 40)"));

  // compare
  await p.locator("#tabs button", { hasText: /^⚖ Compare$/ }).click(); await p.waitForTimeout(700);
  const grid = await p.$$eval("#cmpGrid tr", (trs) => trs.map((t) => [...t.children].map((c) => c.textContent.trim())));
  const row = (n) => grid.find((r) => r[0] === n) || [];
  ck("Compare: Margherita 30 (original price) vs Domino 29, Pepperoni 26 vs 24, and 'Cola 0.33 L' matches 'Cola 330 ml'", /30/.test(row("Margherita")[1]) && /29/.test(row("Margherita")[2]) && /24/.test(row("Pepperoni")[2]) && /3\.00/.test(row("Cola 0.33 L")[2]));
  ck("Compare has Average price and Average difference rows", grid.some((r) => r[0] === "Average price") && grid.some((r) => r[0] === "Average difference"));
  ck("Compare: Prices are pills, Original selected; Promo changes Margherita to the sale price", (await p.$eval("#cmpBasis button.active", (x) => x.textContent)) === "Original price");
  await p.click('#cmpBasis button:has-text("Promo")'); await p.waitForTimeout(400);
  ck("…after Promo the row for Margherita shows 27 (sale) not 30 (regular)", /27/.test((await p.$$eval("#cmpGrid tr", (trs) => trs.map((t) => [...t.children].map((c) => c.textContent.trim())))).find((r) => r[0] === "Margherita")[1]));

  // compare line
  await p.locator("#tabs button", { hasText: "Compare line" }).click(); await p.waitForTimeout(500); await p.selectOption("#lnCat", "Pizza 33"); await p.selectOption("#lnItem", "Margherita"); await p.waitForTimeout(300);
  ck("Compare line: items listed, a chart with lines for Gennaro and Domino", (await p.$$("#lnChart svg polyline")).length === 2);
  const box = await p.locator("#lnChart svg").boundingBox(); await p.mouse.move(box.x + box.width / 2, box.y + 100); await p.waitForTimeout(200);
  ck("hover shows a box with both prices", /Gennaro: \d/.test(await p.textContent(".lineTip")) && /Domino: \d/.test(await p.textContent(".lineTip")));
  await p.fill("#lnFrom", "2026-11-10"); await p.waitForTimeout(300);
  ck("From date: only the 15 Nov dots remain (one per restaurant)", (await p.$$("#lnChart svg circle")).length === 2);
  await p.click("#lnAllTime");

  // Excel
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 15000 }), p.click("#dlBtn")]);
  const ExcelJS = require(path.join(root, "node_modules/exceljs")); const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(await dl.path());
  ck("Excel: 'All data' has all 11 rows and one sheet per restaurant", wb.getWorksheet("All data").rowCount - 1 === 11 && wb.worksheets.map((w) => w.name).sort().join() === "All data,Domino,Gennaro");

  // settings
  await p.click("#settingsBtn"); await p.waitForTimeout(500);
  ck("Settings shows where prices are kept (" + mode + ")", mode === "db" ? /Supabase database/.test(await p.textContent("#dbInfo")) : /old storage/.test(await p.textContent("#dbInfo")));
  await p.fill("#setKeep", "90"); await p.selectOption("#setMine", "Domino"); await p.click("#setSave"); await p.waitForTimeout(700);
  ck("Settings save works (no error message)", !/error|must|choose/i.test(await p.textContent("#setMsg")));
  await p.fill("#setKeep", "3"); await p.click("#setSave"); await p.waitForTimeout(500);
  ck("a keep-days of 3 is refused with a plain message", /7 to 365/.test(await p.textContent("#setMsg")));
  await p.fill("#setKeep", "90"); await p.click("#setSave"); await p.waitForTimeout(500); await p.click("#setClose"); await p.waitForTimeout(400);
  await tab("Domino").click(); await p.waitForTimeout(300); await p.selectOption("#headSel", "Pizza 33"); await p.waitForTimeout(250);
  ck("after choosing Domino as my restaurant, Domino's rise is red", (await p.$$eval("#grid .chg", (e) => e.map((x) => (x.textContent.includes("▲") ? "up:" : "down:") + getComputedStyle(x).color))).some((c) => c === "up:rgb(198, 40, 40)" || c === "down:rgb(31, 122, 46)"));

  // delete a day
  await tab("Domino").click(); await p.waitForTimeout(300);
  const before = await p.$$eval("#dateSel option", (o) => o.length); await p.click("#delDateBtn"); await p.waitForTimeout(800);
  ck("Delete this date removes one day (Domino has one fewer)", (await p.$$eval("#dateSel option", (o) => o.length)) === before - 1);

  // reload: data persists
  await p.reload(); await p.waitForTimeout(1200);
  ck("after a page reload the restaurants are still there", (await p.$$eval("#tabs button", (b) => b.map((x) => x.textContent))).includes("Gennaro"));
  if (mode === "db") ck("the rows really are in the database", Number((await pool.query("select count(*) from history_rows")).rows[0].count) === 8);   // 11 saved, the 3 prices of one Domino day deleted
  ck("no page errors; the only pop-up was the delete question", errs.length === 0 && dialogs.length === 1 && /cannot be undone/.test(dialogs[0])); if (errs.length || dialogs.length) console.log(errs, dialogs);
  await b.close(); srv.close(); if (pool) await pool.end(); process.exit(bad ? 1 : 0);
})();
