// Dish names written differently: the same dish must match, different dishes must not (real names from Gennaro, Lime, Luna, Napoli, Pizza Hut on Wolt).
import { createRequire } from "node:module";
const require = createRequire("/home/user/cpr/package.json");
const { chromium } = require("playwright"); const http = require("http"), fs = require("fs");
const { DEFAULTS } = await import("/home/user/cpr/lib/settings-rules.mjs");
const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(fs.readFileSync("/home/user/cpr/index.html")); }).listen(8796);
const same = [
  ["ოთხი ყველი", "პიცა ოთხი ყველით"], ["ოთხი ყველი", "Quattro Formaggi"], ["პიცა ოთხი ყველით", "33სმ 4 ყველი"], ["პიცა ოთხი ყველით", "Four Cheese"], ["ოთხი სეზონი", "Quattro Stagioni"],
  ["სოკოს პიცა", "პიცა სოკოთი"], ["ჰავაი", "პიცა ჰავაური"], ["ჰავაი", "Hawaiian"], ["ბარბექიუ", "BBQ"], ["მარგერიტა", "33სმ მარგარიტა"], ["პიცა მარგერიტა", "Margarita"],
  ["პეპერონი", "პიცა პეპერონი"], ["პეპერონი", "Pepperoni Pizza"], ["დიავოლა", "Diavola"], ["კაპრიჩოზა", "Capricciosa"], ["მარინარა", "Marinara"], ["პროშუტო კრუდო", "Prosciutto Crudo"], ["თინუსი", "ტუნა"], ["ანანასი", "Pineapple"],
  ["პლომბირის ტორტი (12-15 პერსონა)", "პლომბირის ტორტი 6-8 პერს"], ["პლომბირის ტორტი", "Ice cream cake"], ["პლომბირის ტორტი", "пломбир торт"], ["ნაპოლეონი \"კლასიკური\"", "Napoleon cake"], ["ეკლერი კლასიკური", "Eclair"],
  ["ბასკური ჩიზქეიქი", "Basque Cheesecake"], ["დიავოლა", "SALAMI PICANTE"], ["პიცა ოთხი ყველით", "QUATRO FORMAGGI"], ["მარგერიტა", "მარგერიტა / MARGHERITA (8 ნაჭერი)"], ["პეპერონი", "პეპერონი / PEPPERONI (8 ნაჭერი)"], ["დიავოლა", "პიცა დიავოლო"], ["პიცა ოთხი ყველით", "პიცა 4 ყველით"], ["ბურატინა", "ბურატა"], ["პროშუტო კრუდო", "პროშუტო"], ["ვეგანესა (სამარხვო)", "ვეგანური"], ["პიცა ოთხი ყველით", "4 ყველი 33სმ"], ["პეპერონი", "პეპერონი 33 სმ"], ["კაპრიჩოზა", "Capricciosa"], ["მარინარა", "MARINARA"], ["ხაჭოს ტარტი", "Cottage cheese tart"], ["ვაშლის ნამცხვარი (8-10 პერსონა)", "Apple pie"], ["შოკოლადის ტორტი 10-12 პერს", "Шоколадный торт"], ["თაფლის ტორტი", "მედოვიკი"], ["თაფლის ტორტი", "Honey cake"],
  ["ჰანი ქეიქი", "Honey cake"], ["ნიგვზის რულეტი სამარხვო", "Walnut roulade"], ["ალუბლის ტარტი", "Cherry tart"], ["ლიმნის ტარტი", "Lemon tart"], ["ტორტი ლავა", "Lava cake"], ["ბლინის ტორტი", "Блинный торт"],
  ["დათუნია (12 პერსონა)", "Teddy bear cake"], ["ყავის პავლოვა", "Coffee pavlova"], ["სნიკერსის ტორტი", "Snickers cake"], ["ირისი", "Toffee"], ["შუ", "Profiteroles"]
];
const different = [
  ["მარგარიტა", "პეპერონი"], ["ოთხი ყველი", "ხუთი ყველი"], ["ოთხი ყველი", "Africana"], ["პროშუტო კრუდო", "პასტა კრუდო"], ["ჰავაი", "მარგარიტა"], ["ნუთელას პიცა", "ნუტელას ჩიზქეიქი"], ["პროშუტო კრუდო", "STRACCIATELLA PARMA"],
  ["ხილის ტარტი", "ალუბლის ტარტი"], ["ლიმნის ტარტი", "ჟოლოს ტარტი"], ["შოკოლადის ტორტი", "პლომბირის ტორტი"], ["ტირამისუ", "ეკლერი"], ["ნაპოლეონი", "მედოვიკი"], ["ვაშლის ნამცხვარი", "შოკოლადის ნამცხვარი"]
];
let bad = 0; const ck = (n, c) => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", n); };
const b = await chromium.launch(); const p = await b.newPage();
await p.route("**/.netlify/functions/*", (r) => { const n = r.request().url().split("/").pop(); r.fulfill({ json: n === "settings" ? { settings: DEFAULTS, defaults: DEFAULTS } : n === "usage" ? { today: 0, month: 0, limit: 50 } : n === "sources" ? { sources: {}, auto: null } : n === "links" ? { links: {} } : { rows: [], next: null } }); });
await p.goto("http://localhost:8796/"); await p.fill("#pw", "x"); await p.click("#loginBtn"); await p.waitForTimeout(800);
const score = (pairs) => p.evaluate((pairs) => pairs.map(([a, b]) => nameSimilarity(a, b)), pairs);
const s1 = await score(same), s2 = await score(different);
same.forEach((pr, i) => ck(`same dish: ${pr[0]} = ${pr[1]}`, s1[i] > 0));
different.forEach((pr, i) => ck(`different dishes: ${pr[0]} / ${pr[1]}`, s2[i] === 0));
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
