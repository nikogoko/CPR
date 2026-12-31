// Wolt page reader: the price is what the customer pays, including pre-selected extras such as the pizza box (+1.00).
const { parseWolt } = await import("/home/user/cpr/lib/menu-parsers.mjs");
let bad = 0; const ck = (n, c) => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", n); };
const page = (opt) => `<html>"items":[{"id":"a","name":"Margherita","price":3095,"options":[{"id":"x1","option_id":"opt1"}]},{"id":"b","name":"Salad","price":3500},{"id":"c","name":"Sale pizza","price":2000,"original_price":2500,"options":[{"id":"x2","option_id":"opt1"}]},{"id":"d","name":"Cola","price":350,"options":[{"id":"x3","option_id":"opt2"}]}],"categories":[{"id":"k","name":"Menu","item_ids":["a","b","c","d"]}],"options":[{"id":"opt1","name":"Box","type":"choice","values":[{"id":"v1","price":100,"name":"box"}]${opt ? ',"default_value":"v1"' : ""}},{"id":"opt2","name":"Size","type":"choice","values":[{"id":"s1","price":0,"name":"small"},{"id":"s2","price":50,"name":"large"}],"default_value":"s1"}]</html>`;
let r = parseWolt(page(true)); const by = (n) => r.find((x) => x.item === n);
ck("pizza box (+1.00, pre-selected) is included: 30.95 -> 31.95", by("Margherita").sale_price === "31.95");
ck("an item with no extras keeps its price", by("Salad").sale_price === "35.00");
ck("a crossed-out price gets the same extra: 20.00/25.00 -> 21.00/26.00", by("Sale pizza").sale_price === "21.00" && by("Sale pizza").regular_price === "26.00");
ck("a pre-selected choice that costs nothing changes nothing", by("Cola").sale_price === "3.50");
r = parseWolt(page(false));
ck("an extra that is NOT pre-selected is not added", r.find((x) => x.item === "Margherita").sale_price === "30.95");
process.exit(bad ? 1 : 0);
