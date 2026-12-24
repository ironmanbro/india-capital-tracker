// dealTerms(): stake, round and adviser come only from the words of this deal's own report. Run: node terms.js
const assert = require("assert"), fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "../site/app.js"), "utf8").replace(/\r\n/g, "\n"), code = src.slice(src.indexOf("const STAKE_RE"), src.indexOf("const termsOf"));
const dealTerms = new Function("srcOf", `${code}; return dealTerms;`)((e) => ["", e.source || "news"]);
const t = (title, summary, target, o) => dealTerms({ event_type: "exit", title, summary, target, ...o });
assert.equal(t("Sequoia Capital Sell 9.8% Stake In Mamaearth Parent", "Sequoia Capital sold a 9.8% stake in Honasa Consumer for Rs 1,636 crore.", "Honasa Consumer").stake, "9.8%");
assert.equal(t("x", "NVIDIA agreed to buy up to a 14.04% stake in LTN Compute, for Rs 219 crore.", "LTN Compute").stake, "up to 14.04%");
assert.equal(t("x", "A GIC arm to invest Rs 2,195 crore in Aditya Birla Fashion & Retail for a 7.5% stake.", "Aditya Birla Fashion & Retail").stake, "7.5%");
// a figure that belongs to another company, a holding left after the deal, a price fall, and part of an issue are not this deal's stake
assert.equal(t("Creador exits Ivalue Infosolutions; promoter offloads 1.88% stake in Indo Tech Transformers", "Creador exited iValue Infosolutions.", "iValue Infosolutions").stake, "");
assert.equal(t("Smallcap fund cuts Home First Finance stake to 5.77%", "It cut its stake in Home First Finance to 5.77%.", "Home First Finance").stake, "");
assert.equal(t("Groww shares fall 3% after block deal", "Ribbit was the likely seller in a Groww block deal.", "Groww").stake, "");
assert.equal(t("x", "Shalimar Paints allotted shares, with foreign portfolio investors taking a 75% stake in the issue.", "Shalimar Paints").stake, "");
assert.equal(t("Fortis Healthcare to acquire 99.2% stake in Gleneagles Healthcare", "IHH will raise its stake in Fortis Healthcare.", "Fortis Healthcare").stake, "");
assert.equal(t("x", "Alpha Wave exited Delhivery and Actis sold over 2% of Pine Labs.", "Delhivery; Pine Labs").stake, "");
const r = t("Cyril Amarchand Mangaldas advises Accel on follow-on investment in FirstClub’s Series B round", "Accel made an investment.", "FirstClub", { event_type: "entry" });
assert.equal(r.round, "Series B"); assert.equal(r.adviser, "Cyril Amarchand Mangaldas"); assert.equal(t("Matiks raises $10 Mn in Pre-Series A", "", "Matiks").round, "Pre-Series A");
assert.deepEqual(t("Series B 10% stake", "sold 10% of Foo", "Foo", { source: "exch" }), {});
console.log("ok   deal terms");
