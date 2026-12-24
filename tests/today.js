// Today in three sentences: the wording for buying, selling, zero, missing and stale data. No browser or network needed.
const assert = require("assert"), { build } = require("../site/today.js");
const day = (d, Total, Equity = Total, Debt = 0) => ({ day: d, Total, Equity, Debt });
const base = { loaded: true, sector: [], index: [], rules: [], holidays: [], today: "2026-12-23", amt: (n) => `₹${n} cr`, usd: (n) => `$${n}m` };
const say = (x) => build({ ...base, daily: [], ...x }), T = (x, i) => say(x)[i].text;
const dec = [day("2026-12-21", 500), day("2026-12-22", -100), day("2026-12-23", -50)];

// 1. What happened
assert.equal(T({ daily: dec }, 0), "Foreign funds sold more in Indian markets than they bought.");
assert.equal(T({ daily: [day("2026-12-23", 70)] }, 0), "Foreign funds bought more in Indian markets than they sold.");
assert.equal(T({ daily: [day("2026-12-23", 0)] }, 0), "Foreign funds bought and sold equal amounts in Indian markets.");
assert.equal(say({ daily: dec })[0].meta, "NSDL, reported 23 Dec 2026");
assert.ok(say({ loaded: false })[0].retry && !/0/.test(T({ loaded: false }, 0)), "a failed load is not a zero");
assert.match(T({}, 0), /no daily figures/);
assert.equal(say({ daily: dec })[0].day.Total, -50, "the figure shown above the sentence");
assert.equal(say({ daily: [...dec.slice(0, 2), day("2026-12-23", 0, -400, 20)] })[0].day.Total, -100, "a day without a total is left out");
const old = say({ daily: dec, today: "2026-12-29" }); assert.match(old[0].text, /^On 23 Dec 2026, foreign funds sold/); assert.match(old[0].meta, /No newer figures yet/);
assert.ok(!/newer/.test(say({ daily: dec, today: "2026-12-28" })[0].meta), "a long weekend is not stale");

// 2. In context
assert.equal(T({ daily: dec }, 1), "So far in December, they have bought ₹350 cr more than they sold."); assert.match(say({ daily: dec })[1].meta, /21 to 23 Dec 2026, 3 reported days/);
assert.match(T({ daily: dec, today: "2027-01-02" }, 1), /^In December, they have bought/);
assert.match(T({ daily: [day("2026-12-22", 5), day("2026-12-23", -5)] }, 1), /about the same amount/);
assert.equal(T({ daily: [day("2026-11-30", -9), day("2026-12-01", -5)] }, 1), "They have been net sellers for 2 reported days in a row.");
const run = Array.from({ length: 25 }, (_, i) => day(`2026-11-${String(i + 1).padStart(2, "0")}`, -10));
assert.equal(T({ daily: [day("2026-10-30", -900), ...run, day("2026-11-26", -800)] }, 1), "That is the most net selling in one day since 30 Oct 2026.");
assert.equal(T({ daily: [...run, day("2026-11-26", -800)] }, 1), "That is the most net selling in one day in at least 26 reported days.");
assert.match(T({ daily: [...run, day("2026-11-26", -10)] }, 1), /^In November/, "an equal day is not the largest");
const sector = [{ as_of: "2026-12-15", sector: "Others", net_equity_inr_cr: 9000, net_equity_usd_mn: 900 }, { as_of: "2026-12-15", sector: "IT", net_equity_inr_cr: 50, net_equity_usd_mn: 5 }, { as_of: "2026-12-15", sector: "Oil, Gas & Fuels", net_equity_inr_cr: -700, net_equity_usd_mn: -70 }];
const sec = say({ sector, daily: [day("2026-12-01", 5)] })[1]; assert.equal(sec.text, "Their biggest sector move in shares was Oil, Gas & Fuels: they sold $70m more than they bought."); assert.equal(sec.sector, "oil-gas-fuels"); assert.match(sec.meta, /shares only, fortnight to 15 Dec 2026/);
assert.match(T({ sector: null }, 1), /nothing to compare/);

// 3. What's next
const hol = [{ day: "2026-12-25", description: "Christmas" }], ix = [{ day: "2027-01-29", provider: "J.P. Morgan", event: "Scheduled start: Saudi Arabia begins joining. The cap falls to 9%.", source: "Reuters" }];
const rule = (url, title, effective_on = "2027-06-01") => ({ url, title, effective_on, regulator: "SEBI" });
assert.equal(T({ holidays: hol, index: ix }, 2), "Indian stock markets are closed on 25 Dec 2026 for Christmas.");
assert.equal(T({ holidays: hol, today: "2026-12-25" }, 2), "Indian stock markets are closed today for Christmas.");
assert.equal(T({ holidays: [{ day: "2026-12-26", description: "Saturday" }], index: ix }, 2), "J.P. Morgan index update due 29 Jan 2027: Saudi Arabia begins joining.");
assert.equal(T({ rules: [rule("a", "New form"), rule("a", "New form")] }, 2), "A SEBI rule takes effect on 1 Jun 2027: New form.", "one document stored twice is one rule");
assert.equal(T({ rules: [rule("a", "New form"), rule("b", "Other")] }, 2), "2 rules take effect on 1 Jun 2027: New form, and 1 more.");
assert.match(T({ rules: [rule("a", "Past", "2026-12-01")] }, 2), /No dated event/); assert.match(T({ rules: null, index: null, holidays: null }, 2), /did not load/); assert.match(say({ index: null, holidays: hol })[2].meta, /Some dates did not load/);
console.log("today sentences: all passed");
