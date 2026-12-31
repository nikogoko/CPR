const { chromium } = require("playwright"); const http = require("http"), fs = require("fs");
const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(fs.readFileSync("/home/user/cpr/index.html")); }).listen(8794);
const rulesSrc = fs.readFileSync("/home/user/cpr/lib/settings-rules.mjs", "utf8");
const { DEFAULT_WORD_GROUPS, DEFAULT_IGNORE_WORDS } = require("child_process").execFileSync("node", ["-e", "import('/home/user/cpr/lib/settings-rules.mjs').then(m=>console.log(JSON.stringify({DEFAULT_WORD_GROUPS:m.DEFAULT_WORD_GROUPS,DEFAULT_IGNORE_WORDS:m.DEFAULT_IGNORE_WORDS})))"]).toString().trim().split("\n").map(JSON.parse)[0];
const grab = (name) => name === "DEFAULT_WORD_GROUPS" ? DEFAULT_WORD_GROUPS : name === "DEFAULT_IGNORE_WORDS" ? DEFAULT_IGNORE_WORDS : null; const _oldGrab = (name) => { const a = rulesSrc.indexOf(`export const ${name} = `) + `export const ${name} = `.length; return eval(rulesSrc.slice(a, rulesSrc.indexOf("];", a) + 1)); };
const st = { limit: 50, sameSizes: ["30", "35"], normalSize: "33", normalWords: ["pizza"], smallSize: "20", smallWords: ["small"], percentBase: "theirs", defaultApp: "auto", wordGroups: grab("DEFAULT_WORD_GROUPS"), wordGroupsVersion: 2, ignoreWords: grab("DEFAULT_IGNORE_WORDS"), learnBilingual: true, matchLevel: "careful", keepAutomaticDays: 30, myRestaurant: "", schedule: { enabled: false, hours: [6], days: [1, 2, 3, 4, 5, 6, 7] } };
const R = (restaurant, item, price, date) => ({ restaurant, platform: "Wolt", item, size: "Pizza 33", sale_price: price, regular_price: "", notes: "", date });
const history = [R("Gennaro", "Margherita", 25, "2026-10-01"), R("Gennaro", "Margherita", 27, "2026-11-01"), R("Gennaro", "Pepperoni", 30, "2026-10-01"), R("Gennaro", "Pepperoni", 28, "2026-11-01"), R("Domino", "Margherita", 26, "2026-10-01"), R("Domino", "Margherita", 29, "2026-11-01"), R("Domino", "Pepperoni", 31, "2026-10-01"), R("Domino", "Pepperoni", 27, "2026-11-01")];
for (let i = 0; i < 10; i++) history.push(R("Amore", "Item " + i, 10 + i, "2026-11-01"));
let bad = 0; const ck = (m, c) => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", m); };
const S = { pages: [], copyCalls: 0, status: { dbConfigured: false, dbWorks: false, dbError: "", oldRestaurants: [{ name: "Gennaro", key: "history/a", rows: 1200 }], oldRows: 1200 }, settings: st };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1000, height: 900 } }); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.route("**/.netlify/functions/*", (r) => {
    const n = r.request().url().split("/").pop(), body = JSON.parse(r.request().postData() || "{}");
    if (n === "settings" && body.action === "save") S.settings = body.settings;
    let out = { rows: [] };
    if (n === "history") { const a = body.after || 0, l = body.limit; S.pages.push([a, l]); out = { rows: history.slice(a, a + 5), next: a + 5 < history.length ? a + 5 : null }; }   // pages of 5, whatever is asked
    else if (n === "settings") out = { settings: S.settings, defaults: S.settings };
    else if (n === "usage") out = { today: 0, month: 0, limit: 50 }; else if (n === "sources") out = { sources: {}, auto: null }; else if (n === "links") out = { links: {} };
    else if (n === "migratehistory") { if (body.action === "copy") { S.copyCalls++; out = { copied: 600, next: body.offset === 0 ? 500 : null }; } else out = S.status; }
    r.fulfill({ json: out });
  });
  await p.goto("http://localhost:8794/"); await p.fill("#pw", "x"); await p.click("#loginBtn"); await p.waitForTimeout(900);
  ck("the page loads the history page by page (18 rows in pages of 5 = 4 requests) and shows every restaurant", S.pages.length === 4 && (await p.$$eval("#tabs button", (b) => b.map((x) => x.textContent))).join() === "➕ Add,Amore,Domino,Gennaro,⚖ Compare,📈 Compare line");
  // My restaurant colours
  const col = async (name) => { await p.locator("#tabs button", { hasText: new RegExp("^" + name + "$") }).click(); await p.waitForTimeout(300); return p.$$eval("#grid .chg", (e) => e.map((x) => x.className.includes("up") + ":" + getComputedStyle(x).color)); };
  const g = await col("Gennaro"), d = await col("Domino");
  ck("Gennaro: a rise is red; Domino: a rise is green", g.some((x) => x.startsWith("true:rgb(198, 40, 40)")) && d.some((x) => x.startsWith("true:rgb(31, 122, 46)")));
  // Compare line: only shared dishes
  await p.locator("#tabs button", { hasText: "Compare line" }).click(); await p.waitForTimeout(400);
  ck("Compare line lists only dishes another restaurant sells (Margherita, Pepperoni; none of Amore's items belong to Gennaro anyway)", (await p.$$eval("#lnItem option", (o) => o.map((x) => x.value))).join() === "Margherita,Pepperoni");
  // Settings: database section
  await p.click("#settingsBtn"); await p.waitForTimeout(500);
  ck("Settings says the prices are in the old storage and offers no copy button yet", /old storage/.test(await p.textContent("#dbInfo")) && (await p.isHidden("#dbCopy")));
  ck("Settings has 'My restaurant'", (await p.$$eval("#setMine option", (o) => o.map((x) => x.textContent))).join() === "Gennaro (default),Amore,Domino");
  await p.click("#setClose"); await p.waitForTimeout(200);
  S.status = { dbConfigured: true, dbWorks: true, dbError: "", oldRestaurants: S.status.oldRestaurants, oldRows: 1200 };
  await p.click("#settingsBtn"); await p.waitForTimeout(500);
  ck("with the database working it says so and shows the copy button", /Supabase database/.test(await p.textContent("#dbInfo")) && !(await p.isHidden("#dbCopy")));
  await p.click("#dbCopy"); await p.waitForTimeout(900);
  ck("copying runs in pieces until done and reports the total", S.copyCalls === 2 && /Done: 1200 prices copied/.test(await p.textContent("#dbMsg")));
  S.status = { dbConfigured: true, dbWorks: false, dbError: "The database refused the key.", oldRestaurants: [], oldRows: 0 };
  await p.click("#setClose"); await p.click("#settingsBtn"); await p.waitForTimeout(500);
  ck("a broken database shows its plain message", /refused the key/.test(await p.textContent("#dbInfo")));
  await p.screenshot({ path: "/tmp/settings-db.png", fullPage: true });
  ck("no page errors", errs.length === 0); if (errs.length) console.log(errs);
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
