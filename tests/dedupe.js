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
console.log("dedupe ok");
