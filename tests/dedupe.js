// uniqueDeals(): a deal reported by both news and an exchange is counted once. Run: node dedupe.js
const assert = require("assert"), fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../site/index.html"), "utf8").replace(/\r\n/g, "\n");
const src = html.slice(html.indexOf("const DEAL_PARENT"), html.indexOf("const srcOf = (e) => {"));
const uniqueDeals = new Function("srcOf", "typeOf", "amountCr", `${src}; return uniqueDeals;`)(
  (e) => ["", e.source === "news" ? "news" : "exch"], (e) => e.type, (e) => ({ usd: e.usd }));
const d = (id, source, investor, target, usd, day = 8, type = "exit") => ({ id, source, investor, target, usd, type, published_at: `2026-12-0${day}` });
const ids = (...l) => uniqueDeals(l).map((e) => e.id).join();

// news total is larger than the one fund row it covers: keep the news figure
assert.equal(ids(d(1, "news", "GQG Partners", "Adani Power", 1350, 8), d(2, "nse", "Goldman Sachs Trust II Goldman Sachs GQG Partners Intl Opportunities Fund", "Adani Power Limited", 867, 7)), "1");
// exchange figure is larger: keep the official row (BCP Topco is Blackstone's holding company)
assert.equal(ids(d(3, "nse", "BCP Topco IX Pte. Ltd.", "MphasiS Limited", 598), d(4, "news", "Blackstone", "Mphasis", 448)), "3");
// different seller, target, direction or week: both stay
const x = d(5, "nse", "BNP Paribas", "Mphasis Limited", 50);
assert.equal(ids(x, d(6, "news", "Blackstone", "Mphasis", 448)), "5,6");
assert.equal(ids(x, d(7, "news", "BNP Paribas", "Fortis", 40)), "5,7");
assert.equal(ids(x, d(8, "news", "BNP Paribas", "Mphasis", 40, 8, "entry")), "5,8");
assert.equal(ids(x, d(9, "news", "BNP Paribas", "Mphasis", 40, 1)), "5,9");
// two exchange rows are never merged here (the database already handles those)
assert.equal(ids(x, d(10, "nse", "BNP Paribas", "Mphasis Limited", 50)), "5,10");
// one deal in two news reports (announced, then cleared) counts once and the newer report stays; a different amount is a different deal
assert.equal(ids(d(11, "news", "Advent International", "Yatharth Hospital", 350, 1, "entry"), d(12, "news", "Advent International", "Yatharth Hospitals", 367, 9, "entry")), "12");
assert.equal(ids(d(13, "news", "Advent International", "Yatharth Hospital", 350, 1, "entry"), d(14, "news", "Advent International", "Yatharth Hospitals", 500, 9, "entry")), "13,14");
console.log("dedupe ok");

const cut = (a, b) => html.slice(html.indexOf(a), html.indexOf(b));
const isOneDeal = new Function(`${cut("const isOneDeal", '// "As of" on the Today panels')}; return isOneDeal;`)();
const one = (investor, title) => isOneDeal({ investor, title });
assert(!one("BlackRock", "Jio's mega IPO breaks all records with Rs 2.5 lakh crore anchor demand"));
assert(!one("Indian companies", "Indian Firms Invest Record $20.5B in US"));
assert(!one("Indian residents (LRS)", "Outward remittances under LRS rise 6.1%"));
assert(!one("Overseas AIFs", "31 overseas AIFs shift to GIFT City"));
assert(!one("Foreign direct investment", "India's net FDI turns negative in September, records $4.9 billion outflow"));
assert(one("Eqt", "EQT collects record $15.6 bn for new Asia PE fund"));
assert(one("Global Infrastructure Partners", "GIP buys stake in road platform"));

const tidy = new Function(`${cut("const TENTATIVE", "const stageTag")}; return tidyStory;`)();
const st = (title, deal_stage, role, types) => tidy({ title, deal_stage, investor: "KKR", event_type: "entry", event_types: types, parties: [{ name: "KKR", role }] });
assert.equal(st("KKR eyes at least $1 billion stake in Medicover", "agreed", "buyer", ["entry"]).deal_stage, "talks");
assert.equal(st("KKR to buy Baby Memorial Hospital", "agreed", "buyer", ["entry"]).deal_stage, "agreed");
assert.equal(st("KKR eyes more deals after buying a hospital", "completed", "buyer", ["entry"]).deal_stage, "completed");
assert.equal(st("DLF to invest Rs 3,750 crore in IREO JV with Everstone, eyes 40% economic interest", "agreed", "buyer", ["entry"]).deal_stage, "agreed");
const sold = st("KKR and Singtel put STT GDC India up for sale", "agreed", "seller", ["entry", "exit"]);
assert.deepEqual([sold.event_types, sold.event_type], [["exit"], "exit"]);
assert.deepEqual(st("KKR buys Medicover India", "agreed", "buyer", ["entry", "exit"]).event_types, ["entry", "exit"]);

const fill = new Function("invKey", "countryName", `${cut("function fillCountries", "// The first time each firm appears")}; return fillCountries;`)((n) => n.toLowerCase(), (c) => c);
const ev = [["A", "Japan"], ["A", null], ["B", "Japan"], ["B", "UAE"], ["B", null], ["C", null]].map(([investor, investor_country]) => ({ investor, investor_country }));
fill(ev);
assert.deepEqual(ev.map((e) => e.investor_country), ["Japan", "Japan", "Japan", "UAE", null, null]);
const reg = [{ investor: "D", source: "nse_block", origin_jurisdiction: "Mauritius" }, { investor: "D", source: "news", origin_jurisdiction: "Mauritius" }, { investor: "A", source: "nse_block", origin_jurisdiction: "Mauritius" }, { investor: "A", investor_country: "Japan" }];
fill(reg);
assert.deepEqual(reg.map((e) => e.investor_country), ["Mauritius", null, "Japan", "Japan"]);   // the home country wins; only exchange rows fall back
console.log("feed rules ok");
