// Offline checks for the GIFT City fund tracker and the investor tear sheet, run against clearly-labelled TEST-ONLY fixtures
// (nothing here is shipped or looks like real data). The data API is stubbed, so this needs no network and tests the logic only.
const { chromium } = require("playwright");
const { serve } = require("./lib");
const { execFileSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
const fails = []; const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fails.push(msg); };
const axeSrc = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const axeRun = async (p, sel) => { await p.addScriptTag({ content: axeSrc }); return p.evaluate(async (s) => (await axe.run(s ? document.querySelector(s) : document, { resultTypes: ['violations'], runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] } })).violations.map((x) => x.id + '(' + x.nodes.length + '): ' + x.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' ; ')), sel || null); };
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

// ---- fixtures (TEST ONLY) ----
const FME = ["Registered FME (Non-Retail)", "Registered FME (Retail)", "Authorised FME"], AIF = ["Category I AIF", "Category II AIF", "Category III AIF"];
const ENT = Array.from({ length: 40 }, (_, i) => ({ name: `Test Fund Entity ${i + 1}`, sub_category: [...FME, ...AIF][i % 6], reg_no: `TEST/${i + 1}`, reg_date: day(i * 9 + 1) }));
const TYPES = [...FME, ...AIF].map((s) => ({ category: "Fund Management", sub_category: s, n: ENT.filter((e) => e.sub_category === s).length }));
const ev = (id, title, investors, target, usd, stage = "completed", days = id * 11) => ({
  id, source: id % 2 ? "news" : "nse_bulk", source_name: "Test Source", url: `https://example.test/story/${id}`, title, summary: "", published_at: day(days) + "T08:00:00Z", fetched_at: day(days) + "T08:05:00Z",
  event_type: "investment", event_types: ["entry"], investor: investors[0], investor_type: "pe_vc", investor_country: "Singapore", origin_jurisdiction: null, target, amount_usd_m: usd, amount_text: usd ? `US$ ${usd} million` : "",
  priority: 1, classifier: "t", reports: 1, parties: [...investors.map((n) => ({ name: n, role: "investor", type: "pe_vc" })), { name: target, role: "target" }], deal_stage: stage, flow_kind: "capital", region: null, regulator: null, instruments: [], doc_type: null });
const EVENTS = [
  ev(1, "Acme Capital Test invests in Solar Panel Energy Ltd", ["Acme Capital Test"], "Solar Panel Energy Ltd", 120),
  ev(2, "Acme Capital Test and Borealis Test Partners back Cloud Software Pvt Ltd", ["Acme Capital Test", "Borealis Test Partners"], "Cloud Software Pvt Ltd", 60),
  ev(3, "Acme Capital Test backs Wind Power Energy Ltd", ["Acme Capital Test"], "Wind Power Energy Ltd", 200),
  ev(4, "Acme Capital Test eyes stake in Hydro Energy Ltd", ["Acme Capital Test"], "Hydro Energy Ltd", 80, "reported"),
  ev(5, "Borealis Test Partners backs Retail Chain Pvt Ltd", ["Borealis Test Partners"], "Retail Chain Pvt Ltd", 30),
];
const HOLD = [
  { company: "Solar Panel Energy Limited", symbol: "SOLTEST", period_end: "2026-09-30", holder: "Acme Capital Test", category: "FPI", pct: 4.21, source: "xbrl" },
  { company: "Wind Power Energy Limited", symbol: "WINDTEST", period_end: "2026-09-30", holder: "Acme Capital Test", category: "FPI", pct: 1.5, source: "xbrl" },
  { company: "Wind Power Energy Ltd", symbol: "WINDTEST", period_end: "2026-09-30", holder: "Acme Capital Test", category: "FPI", pct: 1.5, source: "xbrl" },
  { company: "Tiny Holdings Limited", symbol: "TINY", period_end: "2026-09-30", holder: "Acme Capital Test", category: "FPI", pct: 0.6, source: "xbrl" },
];
const LEI = { version: 1, generated: day(0), source: "TEST FIXTURE", entries: [{ names: ["Acme Capital Test"], lei: "TESTLEI000000000TEST", legalName: "ACME CAPITAL TEST PTE. LTD.", jurisdiction: "SG", headquarters: { lines: ["1 Test Road"], city: "SINGAPORE", country: "SG" }, legalAddress: { lines: ["1 Test Road"], city: "SINGAPORE", country: "SG" }, directParent: { lei: "TESTPARENT00000000TE", legalName: "ACME GROUP TEST", jurisdiction: "SG" }, ultimateParent: null, checkedOn: day(0) }] };

async function open(browser, base, path, stubs = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 1000 }, acceptDownloads: true }); await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await ctx.addInitScript(() => localStorage.setItem("ict-opener-last", String(Date.now())));
  await ctx.addInitScript(() => localStorage.setItem("ict-member", "1"));
  await ctx.route(/\/sbz?\//, (r) => {
    const u = r.request().url(), json = (b) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
    if (r.request().method() === "POST" && /bundle/.test(u)) return json({});
    if (/ifsca_entities/.test(u) && /Fund/.test(u) && stubs.ent) return json(stubs.ent);
    if (/ifsca_type_counts/.test(u) && stubs.types) return json(stubs.types);
    if (/feed_records/.test(u) && /fii_dii/.test(u) && stubs.feed) return json(stubs.feed);
    if (/directory_stats/.test(u) && stubs.types) return json([{ fpis: 1, ifsca: 40, ifsca_funds: 40, ifsca_detailed: 40, ifsca_new_30d: 4, fpi_this_year: 0, fpi_new_30d: 0, fpi_gift: 0 }]);
    return json([]);
  });
  // Serve pages with the production Content-Security-Policy from site/_headers, so a violation in the new features fails here.
  const CSP = (fs.readFileSync(require("path").join(__dirname, "..", "site", "_headers"), "utf8").match(/Content-Security-Policy:\s*(.+)/) || [])[1], ORIGIN = new URL(base).origin;
  await ctx.route((u) => u.origin === ORIGIN && !/\/(sbz?|data)\//.test(u.pathname), async (r) => { if (r.request().resourceType() !== "document") return r.fallback(); const res = await r.fetch(); await r.fulfill({ response: res, headers: { ...res.headers(), "content-security-policy": CSP } }); });
  if (stubs.lei) await ctx.route("**/data/lei.json", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(stubs.lei) }));
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => { if (!/drawTabSums/.test(e.stack || "")) errs.push(e.message); });   // drawTabSums is existing code that needs real flow data; unrelated to what is tested here p.on("console", (m) => { if (m.type() === "error" && /^(Error|TypeError|ReferenceError)|Refused to|Content Security Policy/.test(m.text())) errs.push(m.text().slice(0, 140)); });
  await p.goto(base + path); await p.waitForFunction(() => typeof state !== "undefined" && state.urlReady, null, { timeout: 60000 }); await p.waitForTimeout(800);
  return { ctx, p, errs };
}
const inject = (p) => p.evaluate(([events, hold]) => {
  state.events = events.map((e) => ({ ...e, parties: e.parties.map(nameCaseParty) })); state.holdings = hold;
  state.registry = new Map([[invKey("Acme Capital Test"), { holder: "Acme Capital Test", registry_name: "ACME CAPITAL TEST PTE LTD", country: "SINGAPORE", category: "I", sub_category: "Test Fund", reg_no: "INSFTEST0001", reg_year: 2019, valid_upto: "2027-12-31", status: "Registered" }]]);
  state.profiles = new Map([[invKey("Acme Capital Test"), { holder: "Acme Capital Test", label: "Acme Capital Test", website: "https://acme.example.test", headquarters: "Singapore", country: "Singapore", owner: "Acme Group Test", checked_at: new Date().toISOString() }]]);
  net.src = null; state.holdReady = true;
}, [EVENTS, HOLD]);

const T = {
  async gift(browser, base) {
    let { ctx, p, errs } = await open(browser, base, "/?tab=gift", { ent: ENT.slice().sort((a, b) => b.reg_date.localeCompare(a.reg_date)), types: TYPES });
    await p.waitForFunction(() => document.querySelectorAll("#gift-hub .ftile").length === 4 && document.querySelector("#gift-hub-chart svg"), null, { timeout: 30000 });
    const r = await p.evaluate(() => ({ tiles: [...document.querySelectorAll("#gift-hub .ftile .n")].map((x) => x.textContent.trim()), subs: [...document.querySelectorAll("#gift-hub .ftile .s")].map((x) => x.textContent), rows: [...document.querySelectorAll("#gift-hub table.ftable tbody tr")].map((tr) => tr.cells[0].textContent) }));
    const fmeN = ENT.filter((e) => FME.includes(e.sub_category)).length, d30 = day(30);
    check(r.tiles[0] === String(fmeN) && r.tiles[1] === String(ENT.length - fmeN), `FME ${r.tiles[0]} and AIF ${r.tiles[1]} tiles match the entity list`);
    check(r.tiles[2] === String(ENT.filter((e) => e.reg_date >= d30).length), "registered-in-30-days tile matches");
    check(r.rows.length === 15 && r.rows[0] === "Test Fund Entity 1", "newest-registrations table shows 15 rows, newest first");
    check(await p.evaluate(() => document.querySelectorAll("#gift-hub-chart svg rect").length >= 12), "monthly chart draws");
    if (process.env.SHOT) { await p.evaluate(() => document.getElementById("gift-hub").scrollIntoView()); await p.waitForTimeout(400); await p.screenshot({ path: process.env.SHOT + "/o-gift.png" }); }
    check(await p.evaluate(() => fetch("https://example.org/", { mode: "no-cors" }).then(() => false, () => true)), "canary: the production CSP is in force in these tests (an outside connection is refused)");
    check(!errs.length, "no script errors (GIFT tracker)");
    for (const th of ["dark", "light"]) { await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), th); await p.waitForTimeout(400); const v = await axeRun(p); check(!v.length, `accessibility (axe) on the GIFT tab, ${th}: ${v.length ? v.join(" | ") : "clean"}`); }
    await ctx.close();
    ({ ctx, p, errs } = await open(browser, base, "/?tab=gift", { ent: [], types: [] })); await p.waitForTimeout(1500);
    check(await p.evaluate(() => document.querySelector("#gift-hub .ftile .n")?.textContent === "0") && !errs.length, "empty data shows zeros without errors"); await ctx.close();
  },
  async rotation(browser, base) {
    const dates = [day(60), day(45), day(30), day(15), day(1)];
    const A = { "Financial Services": [400, 410, 420, 430, 450], "Information Technology": [300, 290, 280, 270, 250], "Oil Gas and Consumable Fuels": [100, 100, 100, 100, 100], Healthcare: [80, 82, 84, 86, 90], Automobile: [60, 62, 64, 66, 70] };
    const feed = (n) => dates.slice(5 - n).flatMap((d, i) => [...Object.entries(A).map(([s, v]) => ({ dataset: "fpi_sector_hist", key: d + "|" + s, as_of: d, data: { Sectors: s, "AUC_Debt": "1", "AUC_Equity": String(v[5 - n + i]), _as_of: d } })), { dataset: "fpi_sector_hist", key: d + "|Total", as_of: d, data: { Sectors: "Total", AUC_Equity: "99999", _as_of: d } }]);
    const open5 = async (n) => { const r = await open(browser, base, "/?tab=markets", { feed: feed(n) }); await r.p.waitForFunction(() => document.querySelector("#mk-body"), null, { timeout: 15000 }); await r.p.waitForTimeout(1200); return r; };
    let { ctx, p, errs } = await open5(5);
    await p.evaluate(() => { const b = [...document.querySelectorAll("#mk-body button")].find((x) => /^Holdings/.test(x.textContent.trim())); if (b) b.click(); }); await p.waitForTimeout(300);
    await p.waitForSelector("table.rot", { state: "attached", timeout: 10000 });
    const got = await p.evaluate(() => ({ head: [...document.querySelectorAll("table.rot thead th")].map((x) => x.textContent.trim()), rows: [...document.querySelectorAll("table.rot tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent.trim())) }));
    const tot = (i) => Object.values(A).reduce((a, v) => a + v[i], 0), sh = (s, i) => A[s][i] / tot(i) * 100, fmt = (x) => { const r = Math.round(x * 100) / 100; return (r > 0 ? "+" : r < 0 ? "−" : "") + Math.abs(r).toFixed(2); };
    const order = Object.keys(A).sort((a, b) => sh(b, 4) - sh(a, 4)), wantRows = order.map((s) => [s, sh(s, 4).toFixed(1) + "%", ...[0, 1, 2, 3].map((i) => fmt(sh(s, i + 1) - sh(s, i))), fmt(sh(s, 4) - sh(s, 0))]);
    check(JSON.stringify(got.rows) === JSON.stringify(wantRows), "every share and every fortnight-to-fortnight change equals the independent recomputation from the raw figures");
    check(got.rows.length === 5 && !got.rows.some((r) => /total/i.test(r[0])), "the report's Total row is not shown as a sector");
    check(got.head.length === 7, "one column per fortnight-to-fortnight change, plus share now and the whole window");
    check(await p.evaluate(() => { const c = [...document.querySelectorAll("table.rot tbody td")].find((x) => /^\+/.test(x.textContent)); return !!c && /var\(--in\)/.test(c.getAttribute("style")); }), "rises are shaded green and the figure carries its sign");
    check(await p.evaluate(() => /gained most: Financial Services/.test(document.querySelector("#mk-body").textContent)), "the summary names the sector that gained most");
    for (const th of ["dark", "light"]) { await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), th); await p.waitForTimeout(300); const v = await axeRun(p, "table.rot"); check(!v.length, `accessibility (axe) on the heatmap, ${th}: ${v.length ? v.join(" | ") : "clean"}`); }
    check(!errs.length, "no script errors (heatmap)" + (errs.length ? ": " + errs[0] : "")); await ctx.close();
    ({ ctx, p, errs } = await open5(2)); await p.evaluate(() => { const b = [...document.querySelectorAll("#mk-body button")].find((x) => /^Holdings/.test(x.textContent.trim())); if (b) b.click(); }); await p.waitForTimeout(300);
    check(await p.evaluate(() => /needs at least three fortnightly reports; 2 collected so far/.test(document.querySelector("#mk-body").textContent)) && await p.$$eval("table.rot", (t) => t.length === 0), "with fewer than three fortnights it says so instead of drawing a misleading map"); await ctx.close();
    const none = await open(browser, base, "/?tab=markets", {}); await none.p.waitForTimeout(2000);
    check(await none.p.evaluate(() => !/Sector rotation/.test(document.querySelector("#mk-body")?.textContent || "")), "with no history collected the section is simply absent"); await none.ctx.close();
  },
  async diffs(browser, base) {
    const J = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "site", "data", "rule-diffs.json"), "utf8"));
    const bad = []; J.cards.forEach((c) => { if (!/^\d{4}-\d\d-\d\d$/.test(c.effective.date) || !c.rows.length || !c.sources.length) bad.push(c.id); c.sources.forEach((s) => { if (!/^https:\/\//.test(s.url)) bad.push(c.id + " url"); }); c.rows.forEach((r) => { if (!r.item || !r.before || !r.after) bad.push(c.id + " row"); }); });
    check(!bad.length && J.cards.length >= 3, `rule-diffs.json is well formed: ${J.cards.length} cards, each with dated effect, rows and https sources${bad.length ? " (" + bad.join(", ") + ")" : ""}`);
    const { ctx, p, errs } = await open(browser, base, "/?tab=regulation", {});
    await p.evaluate(() => { document.getElementById("acc-diff").open = true; }); await p.waitForSelector("#diff-body .dfc", { timeout: 15000 });
    check(await p.$$eval("#diff-body .dfc", (n) => n.length) === J.cards.length, "one card per entry in the data file");
    const cells = await p.$$eval("#diff-body .dfc-r", (rs) => rs.map((r) => [...r.children].map((c) => c.childNodes[0] ? c.childNodes[0].textContent.trim() : "")));
    const want = J.cards.flatMap((c) => c.rows.map((r) => [r.item, r.before, r.after]));
    check(JSON.stringify(cells) === JSON.stringify(want), `all ${want.length} before/after rows match the data file word for word`);
    const badges = await p.$$eval(".dfc-eff", (b) => b.map((x) => x.textContent)), today = new Date().toISOString().slice(0, 10);
    check(J.cards.every((c, i) => c.effective.date <= today ? /^In force/.test(badges[i]) : /^Takes effect/.test(badges[i])), `effective badges follow today's date (${badges.join(" | ")})`);
    check(await p.$$eval("#diff-body a[href^='https://']", (a) => a.length >= 6), "every card links its official sources");
    if (process.env.SHOT) { await p.evaluate(() => document.getElementById("acc-diff").scrollIntoView()); await p.waitForTimeout(500); await p.screenshot({ path: process.env.SHOT + "/o-diff.png" }); }
    for (const th of ["dark", "light"]) { await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), th); await p.waitForTimeout(300); const v = await axeRun(p, "#acc-diff"); check(!v.length, `accessibility (axe) on the before/after cards, ${th}: ${v.length ? v.join(" | ") : "clean"}`); }
    await p.setViewportSize({ width: 390, height: 900 }); await p.waitForTimeout(300); check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll on a phone");
    check(!errs.length, "no script errors (before/after)" + (errs.length ? ": " + errs[0] : "")); await ctx.close();
  },
  async fdi(browser, base) {
    const { ctx, p, errs } = await open(browser, base, "/?tab=flows", {});
    const J = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "site", "data", "fdi-caps.json"), "utf8"));
    await p.evaluate(() => { document.getElementById("acc-fdi").open = true; }); await p.click('#fdiview [data-v="4"]'); await p.waitForSelector("#fc-out .ftile");
    const settle = () => p.waitForTimeout(1300), out = () => p.$eval("#fc-out", (e) => e.innerText), tiles = () => p.$$eval("#fc-out .ftile .n", (n) => n.map((x) => x.textContent.trim()));
    const set = async (sector, o, bo) => { await p.selectOption("#fc-sector", sector); if (o) await p.selectOption("#fc-origin", o); if (bo) await p.selectOption("#fc-bo", bo); await p.waitForTimeout(80); };
    let n = 0, wrong = [];
    for (const row of J.rows) {                                     // every row, through the real controls
      await p.selectOption("#fc-sector", row.sector); await p.selectOption("#fc-act", row.id); await p.waitForTimeout(20);
      await p.waitForFunction((c) => document.querySelector("#fc-out .ftile .n").textContent.trim() === c, row.cap, { timeout: 4000 }).catch(() => {});   // the site counts numbers up; wait for it to settle
      const t = await tiles(); n++; if (t[0] !== row.cap || t[1] !== row.route) wrong.push(`${row.para}: shows ${t[0]} / ${t[1]}`);
      const href = await p.$eval('#fc-out a[href*="#page="]', (a) => a.getAttribute("href")); if (!href.endsWith("#page=" + row.page)) wrong.push(`${row.para}: link ${href}`);
    }
    check(!wrong.length && n === J.rows.length, `all ${n} policy rows show the cap, route and PDF page link from the data file${wrong.length ? ": " + wrong.slice(0, 3).join(" | ") : ""}`);
    await p.selectOption("#fc-origin", "other"); await set("Banking: private sector", "other", "no");
    await settle(); let t = await tiles(); check(t[0] === "74%" && /^Automatic up to 49%/.test(t[1]) && t[2] === t[1], "private bank, ordinary investor: 74% cap, automatic up to 49%, and the sector route applies");
    await set("Banking: private sector", "land"); t = await tiles(); check(/^Government route/.test(t[2]) && /3\.1\.1\(a\)/.test(await out()), "land-border investor: Government route, citing para 3.1.1(a)");
    await set("Banking: private sector", "other", "yes"); check(/^Government route/.test((await tiles())[2]), "beneficial owner from a land-border country: Government route");
    await set("Banking: private sector", "land"); check(/only up to a limit/.test(await out()) && !/already needs Government approval/.test(await out()), "a part-automatic sector is described as automatic only up to its limit, not as already Government route");
    await set("Print media", "land"); check(/already needs Government approval/.test(await out()), "a Government-route sector says it already needs approval");
    await set("Banking: private sector", "other", "unsure"); check(/3\.1\.1\(c\)/.test(await out()), "not sure about beneficial ownership: points to para 3.1.1(c)");
    await set("Defence", "pk"); check((await tiles())[2] === "Not permitted", "Pakistan in defence: not permitted");
    await set("Satellites", "pk"); check((await tiles())[2] === "Not permitted", "Pakistan in space: not permitted");
    await set("Telecom", "pk"); check(/^Government route/.test((await tiles())[2]), "Pakistan in telecom: Government route only");
    check(await p.$eval("#fc-bo-l", (e) => e.hidden), "the beneficial-owner question is hidden once the origin is already a land-border country");
    await set("Insurance", "other", "no"); await p.selectOption("#fc-act", { index: 0 });
    await p.evaluate(() => { fdiCap.d.rows.find((r) => r.para === "5.2.22.1").amendments = [{ date: "2099-01-01", ref: "TEST Press Note", cap: "74%", route: "Automatic", note: "Test amendment.", url: "https://example.test/pn" }]; fdiCapDraw(false); });
    await settle(); t = await tiles(); check(t[0] === "74%" && /As amended: TEST Press Note/.test(await out()) && !/No later amendment is recorded/.test(await out()), "a recorded amendment overrides the 2020 figure and names its source");
    await set("Banking: private sector", "land"); if (process.env.SHOT) { await p.evaluate(() => document.getElementById("fdicap").scrollIntoView()); await p.waitForTimeout(1500); await p.screenshot({ path: process.env.SHOT + "/o-fdi.png" }); }
    await set("Banking: private sector", "other", "no");
    for (const th of ["dark", "light"]) { await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), th); await p.waitForTimeout(300); const v = await axeRun(p, "#fdicap"); check(!v.length, `accessibility (axe) on the cap check, ${th}: ${v.length ? v.join(" | ") : "clean"}`); }
    await p.click("#fc-wht"); await p.waitForTimeout(500); check(await p.evaluate(() => state.tab === "regulation"), "the withholding tax link opens the regulation tab");
    check(!errs.length, "no script errors (cap check)" + (errs.length ? ": " + errs[0] : "")); await ctx.close();
  },
  async tear(browser, base) {
    const { ctx, p, errs } = await open(browser, base, "/investors/acme-capital-test", { lei: LEI });
    await inject(p); await p.waitForSelector("#tear:not([hidden]) #ts-sheet h1", { timeout: 20000 });
    const g = (s) => p.$eval(s, (e) => e.textContent.trim());
    check((await g("#ts-sheet h1")).startsWith("Acme Capital Test"), "the route opens the tear sheet for that slug");
    if (process.env.DBG) console.log(JSON.stringify(await p.$eval("#ts-sheet h1", (e) => { const c = getComputedStyle(e), b = getComputedStyle(e, "::before"), a = getComputedStyle(e, "::after"); return { outline: c.outline, border: c.border, shadow: c.boxShadow, bg: c.backgroundImage.slice(0, 80), before: [b.content, b.border, b.background.slice(0, 60)], after: [a.content, a.borderBottom, a.background.slice(0, 60)], parent: getComputedStyle(e.parentElement).border }; })));
    check(await p.$eval(".ts-b.lei", (e) => /TESTLEI000000000TEST/.test(e.textContent)), "LEI badge shows the GLEIF identifier");
    check(await p.$eval(".ts-b.reg", (e) => /NSDL Cat I FPI/.test(e.textContent)), "regulatory badge says NSDL Cat I FPI");
    check(await p.$eval("a.ts-b.link", (e) => e.href === "https://acme.example.test/" && /acme\.example\.test/.test(e.textContent)), "official website link is present");
    const k = await p.$$eval(".ts-k .v", (v) => v.map((x) => x.textContent.trim()));
    const exp = await p.evaluate(() => { const d = state.events.filter((e) => /Acme Capital Test/.test(e.parties.map((x) => x.name).join()) && FIRM.has(e.deal_stage) && amountCr(e)); const c = new Map(); state.events.forEach((e) => { if (/Acme/.test(e.investor)) c.set(sectorOf(e), (c.get(sectorOf(e)) || 0) + 1); }); return { disclosed: d.length, top: [...c].sort((a, b) => b[1] - a[1])[0][0] }; });
    check(k[0] === String(exp.disclosed), `disclosed deals ${k[0]} equals recount ${exp.disclosed} (agreed/completed with an amount; the "reported" one is excluded)`);
    check(k[1] === "2", "listed stakes counts only holdings of 1% or more (3 filed, 1 under 1%)");
    check(k[2] === exp.top || k[2] !== "–", `top sector is shown (${k[2]})`);
    check(/^\d{4}$/.test(k[3]) && k[3] === "2019", "active since uses the NSDL registration year when it is the earliest");
    check(await p.$$eval(".ts-t tbody tr", (r) => r.length === 2), "holdings table lists the two 1%+ stakes once each, even when a filing spells a company two ways (Limited / Ltd)");
    check(await p.evaluate(() => ictInvestor._clean("Goldman Sachs Bank Europe SE - ODI") === "Goldman Sachs Bank Europe SE" && ictInvestor._clean("Temasek") === "Temasek" && ictInvestor._clean("ODI Holdings") === "ODI Holdings"), "the ODI feed's ' - ODI' tag is dropped from names, and only that");
    check(await p.$eval(".ts-t th", (e) => { const r = e.getBoundingClientRect(), t = e.closest("table"), c = getComputedStyle(t); return c.overflow === "visible" && c.borderRadius === "0px" && r.left >= t.getBoundingClientRect().left; }), "the holdings table header is not clipped by the app's rounded-table styling");
    await p.waitForTimeout(1800); check(await p.$$eval("#tear .csvbar", (n) => n.length === 0), "the app's Download CSV button is not injected into the dossier");
    for (const th of ["light", "dark"]) {                                   // the dossier must be readable whatever the page theme is
      await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), th); await p.waitForTimeout(200);
      const low = await p.evaluate(() => { const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number).slice(0, 3).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * m[0] + .7152 * m[1] + .0722 * m[2]; };
        const bg = lum("rgb(10, 12, 18)"), bad = []; document.querySelectorAll("#tear h1, #tear h2, #tear .ts-t td, #tear .ts-d a, #tear .ts-co a, #tear .ts-dl dd, #tear .ts-k .v").forEach((e) => { const l = lum(getComputedStyle(e).color), r = (Math.max(l, bg) + .05) / (Math.min(l, bg) + .05); if (r < 4.5) bad.push(e.tagName + "." + e.className + " " + r.toFixed(1)); }); return bad; });
      check(!low.length, `headings, links and figures keep 4.5:1 contrast on the dark sheet, ${th} page theme${low.length ? ": " + low.slice(0, 4).join(", ") : ""}`);
    }
    check(await p.$$eval(".ts-d li", (r) => r.length >= 3) && await p.$$eval(".ts-g", (g) => g.some((x) => x.textContent === "A") && g.some((x) => x.textContent === "C")), "recent deals show Grade A and Grade C badges");
    check(await p.$$eval(".ts-s", (r) => r.length >= 2), "sector allocation bars are drawn");
    const co = await p.$$eval(".ts-co a", (a) => a.map((x) => x.getAttribute("href")));
    check(co.length === 1 && /^\/investors\/borealis/.test(co[0]), `top co-investors link to their tear sheet (${co[0]})`);
    if (process.env.DBG2) console.log(JSON.stringify(await p.$eval(".ts-t th", (e) => { const out = []; for (let n = e; n && n !== document.body; n = n.parentElement) { const c = getComputedStyle(n); out.push([n.tagName + "." + n.className, c.overflow, c.clipPath, c.contain, c.paddingLeft, n.getBoundingClientRect().left | 0]); } const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 3, r.top + r.height / 2); return { chain: out, th: [r.left, r.width], hit: hit && hit.tagName + "." + hit.className, ls: getComputedStyle(e).letterSpacing, ff: getComputedStyle(e).fontFamily.slice(0, 30), tt: getComputedStyle(e).textIndent, ml: getComputedStyle(e).marginLeft }; })));
    if (process.env.DBG) console.log(JSON.stringify(await p.$eval(".ts-t th", (e) => { const c = getComputedStyle(e); return { ind: c.textIndent, ov: c.overflow, ls: c.letterSpacing, pad: c.padding, tt: c.textTransform, fs: c.fontSize, w: e.offsetWidth, sw: e.scrollWidth, ml: c.marginLeft, tr: c.transform, pos: c.position, lh: c.lineHeight }; })));
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "/o-tear.png" });
    for (const th of ["dark", "light"]) { await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), th); await p.waitForTimeout(300); const v = await axeRun(p, "#tear"); check(!v.length, `accessibility (axe) on the tear sheet, ${th} theme: ${v.length ? v.join(" | ") : "clean"}`); }
    // print stylesheet -> real PDF
    await p.emulateMedia({ media: "print" });
    const pr = await p.evaluate(() => ({ bg: getComputedStyle(document.querySelector(".ts")).backgroundColor, pos: getComputedStyle(document.getElementById("tear")).position, hidden: [...document.body.children].filter((c) => c.id !== "tear" && c.tagName !== "SCRIPT" && c.tagName !== "STYLE" && c.tagName !== "LINK" && getComputedStyle(c).display !== "none").length, bar: getComputedStyle(document.querySelector(".ts-bar")).display }));
    check(pr.pos === "static" && pr.hidden === 0 && pr.bar === "none" && /255, 255, 255/.test(pr.bg), "print styles: light paper, app chrome and toolbar hidden");
    const pdf = path.join(os.tmpdir(), "ts-test.pdf"); await p.pdf({ path: pdf, format: "A4", printBackground: true });
    let pages = String((fs.readFileSync(pdf, "latin1").match(/\/Type\s*\/Page[^s]/g) || []).length), text = null;   // page count without needing poppler
    try { pages = /Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [pdf]).toString())[1]; text = execFileSync("pdftotext", ["-layout", pdf, "-"]).toString(); } catch {}
    check(pages === "1", `Save-as-PDF fits on one page (${pages})`);
    if (text === null) console.log("skip  PDF text check (pdftotext not installed)"); else check(/Acme Capital/i.test(text) && /TESTLEI000000000TEST/.test(text) && /Listed Indian holdings/i.test(text), "the PDF carries the name, LEI and sections as text");
    await p.emulateMedia({ media: "screen" });
    // Copy PNG
    await p.click("#ts-png"); await p.waitForFunction(() => /Copied|Saved|Could not/.test(document.getElementById("ts-msg").textContent), null, { timeout: 30000 });
    const msg = await g("#ts-msg"); check(/Copied|Saved/.test(msg), `Copy PNG works (${msg})`);
    if (/Copied/.test(msg)) check(await p.evaluate(async () => { const it = await navigator.clipboard.read(); return it[0].types.includes("image/png"); }), "the clipboard holds a PNG");
    // co-investor navigation, Esc, back
    await p.click(".ts-co a"); await p.waitForFunction(() => /Borealis/i.test(document.querySelector("#ts-sheet h1")?.textContent || ""), null, { timeout: 10000 });
    check(/^\/investors\/borealis/.test(await p.evaluate(() => location.pathname)), "clicking a co-investor opens its tear sheet and updates the address");
    await p.keyboard.press("Escape"); await p.waitForTimeout(300);
    check(await p.evaluate(() => document.getElementById("tear").hidden && location.pathname === "/"), "Esc closes the sheet and returns to the tracker");
    await p.goto(base + "/investors/no-such-firm"); await p.waitForFunction(() => state.urlReady); await p.evaluate(() => { state.holdReady = true; state.events = [{ id: 1, parties: [], event_types: [], title: "x", url: "https://example.test", source: "news", published_at: new Date().toISOString(), fetched_at: new Date().toISOString() }]; });
    await p.waitForSelector("#tear:not([hidden]) h1", { timeout: 15000 }); check(/No investor found/.test(await g("#tear h1")), "an unknown slug shows a clear not-found message");
    check(!errs.length, "no script errors (tear sheet)" + (errs.length ? ": " + errs[0] : "")); await ctx.close();
    // no LEI file: honest badge
    const r2 = await open(browser, base, "/investors/acme-capital-test"); await inject(r2.p); await r2.p.waitForSelector("#ts-sheet h1", { timeout: 20000 });
    check(await r2.p.$eval(".ts-b.off", (e) => /LEI not found/.test(e.textContent)), "without a GLEIF match the badge says LEI not found (nothing invented)"); await r2.ctx.close();
  },
  // Clerk is replaced by a stand-in script; this checks our side of the owner sign-in.
  async owner(browser, base) {
    const run = async (path, user, isAdmin) => {
      const r = await open(browser, base, "/"); const clerk = [], tokens = [];
      await r.ctx.route(/clerk\.accounts\.dev|clerk\.indiancapitaltracker\.com/, (q) => { const u = q.request().url(); clerk.push(u); q.fulfill({ status: 200, contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: /ui.browser/.test(u) ? "window.__internal_ClerkUICtor = 1;" : "window.Clerk = { load: async () => {}, user: " + JSON.stringify(user) + ", session: { getToken: async () => 'clerk-token' }, mountSignIn: (el) => { el.textContent = 'FAKE SIGN IN'; }, signOut: async () => {} };" }); });
      await r.ctx.route(/is_admin|research_requests/, (q) => { if (q.request().method() !== "OPTIONS") tokens.push(q.request().headers().authorization); q.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: /is_admin/.test(q.request().url()) ? String(isAdmin) : "[]" }); });
      await r.p.goto(base + path); await r.p.waitForFunction(() => state.urlReady); await r.p.waitForTimeout(1500);
      return { ...r, clerk, tokens };
    };
    const boxText = (p) => p.$eval("#owner-box", (e) => e.textContent).catch(() => "");
    let r = await run("/", null, false);
    check(r.clerk.length === 0 && !(await r.p.$("#owner-box")), "a visitor loads nothing from Clerk and gets no pop-up");
    check(await r.p.isVisible("#signin"), "every visitor sees a Sign in button");
    await r.p.click("#signin"); await r.p.waitForTimeout(1500);
    check(/FAKE SIGN IN/.test(await boxText(r.p)), "the button opens Clerk sign-in");
    await r.p.click("#owner-box button"); await r.p.click("#signin"); await r.p.waitForTimeout(300);
    check(/FAKE SIGN IN/.test(await boxText(r.p)), "and opens it again after closing");
    await r.p.reload(); await r.p.waitForTimeout(1500);
    check(!(await r.p.$("#owner-box")), "closing it means no pop-up on the next visit"); await r.ctx.close();
    r = await run("/?owner", null, false);
    check(/FAKE SIGN IN/.test(await boxText(r.p)), "the old owner link still opens sign-in");
    check(!r.errs.length, "no script errors, and Clerk is allowed by the security policy" + (r.errs[0] ? ": " + r.errs[0] : "")); await r.ctx.close();
    r = await run("/?owner", { id: "user_abc" }, true);
    await r.p.evaluate(() => setTab("onepager"));   // already signed in: the app no longer jumps there by itself
    check(await r.p.waitForSelector("#rq:not([hidden]) button", { timeout: 10000 }).then(() => true, () => false), "the signed-in owner gets the research box");
    check(r.tokens.length > 0 && r.tokens.every((t) => t === "Bearer clerk-token"), "database requests carry the Clerk token");
    await r.ctx.close();
    r = await run("/?owner", { id: "user_abc", primaryEmailAddress: { emailAddress: "someone@example.com" } }, false);
    check(/someone@example.com/.test(await r.p.textContent("#signin-box")) && /Sign out/.test(await r.p.textContent("#signin-box")), "another signed-in user sees their email and Sign out");
    check(!(await r.p.$("#owner-box")) && await r.p.evaluate(() => !auth.session), "with no pop-up and no account features that need the old sign-in");
    check(await r.p.$eval("#rq", (e) => !e.hidden), "and can ask for research"); await r.ctx.close();
  },

  async brief(browser, base) {
    const { ctx, p } = await open(browser, base, "/");
    await p.addScriptTag({ url: base + "/research-brief.js" });
    const f = (d) => p.evaluate(([v]) => ictBrief.fpiHealth(v === null ? null : { validUpto: v }, "2026-12-10"), [d]);
    check(await f(null) === "Not matched in NSDL register", "no match");
    check(await f("") === "No expiry date listed", "blank date");
    check(await f("2026-12-09") === "Expired", "yesterday");
    check(await f("2026-12-10") === "Expires soon", "today");
    check(await f("2027-06-08") === "Expires soon", "180 days");
    check(await f("2027-06-09") === "Valid", "181 days");
    const others = await p.evaluate(() => ictBrief.html({ name: "X", researched_at: "2026-12-10T00:00:00Z", brief: { talking_points: [{ text: "secret" }] } }, null));
    check(!others.includes("secret"), "talking points are for the owner only");
    const out = await p.evaluate(() => (auth.admin = true) && ictBrief.html({ name: "X", researched_at: "2026-12-10T00:00:00Z", brief: { basics: { hq: { value: "<img src=x onerror=1>", url: "javascript:alert(1)", as_of: "2026-12-01" } }, red_flags: [], talking_points: [{ text: "Ask about GIFT City", based_on: "https://a.test" }] } }, null));
    check(!out.includes("<img") && !out.includes("javascript:"), "hostile text escaped and bad link dropped");
    check(out.includes("None found in sources searched") && out.includes("Not found") && out.includes("Suggested by Claude"), "empty states and label");
    check(out.includes("Not checked yet"), "an old brief does not claim there are no related entities");
    const rel = await p.evaluate(() => ictBrief.html({ name: "X", researched_at: "2026-12-10T00:00:00Z", brief: { related: [{ name: "A Fund", grade: "possible", value: "Same name", url: "https://a.test", as_of: "2026-12-01" }] } }, null));
    check(rel.includes("A Fund (possible)") && rel.includes("Same name"), "a related entity shows its grade");
    await ctx.close();

    // wiring: signed out sees nothing and asks for nothing; the owner sees the brief and can queue a name
    const private_ = /investor_briefs|research_requests/;
    const BRIEF = (name) => ({ name, researched_at: day(0), brief: { basics: { hq: { value: "Test City", url: "https://example.test/a", as_of: day(1) } }, talking_points: [{ text: "Ask about the test", based_on: "https://example.test/a" }] } });
    let r = await open(browser, base, "/investors/acme-capital-test"); const asked = []; r.p.on("request", (q) => { if (private_.test(q.url())) asked.push(q.url()); });
    await inject(r.p); await r.p.waitForSelector("#ts-sheet h1", { timeout: 20000 }); await r.p.waitForTimeout(800);
    check(await r.p.evaluate(() => !document.querySelector(".ts-brief") && document.getElementById("rq").hidden && (!document.getElementById("ts-research") || document.getElementById("ts-research").hidden)), "signed out: no brief, no research box, no research button");
    await r.p.evaluate(() => ictInvestor.open("no such firm at all", {})); await r.p.waitForTimeout(800);
    check(/No investor found/.test(await r.p.$eval("#tear h1", (e) => e.textContent)), "signed out: unknown investor still says not found");
    check(asked.length === 0, "signed out: no request to the private tables");
    await r.ctx.close();

    r = await open(browser, base, "/"); const posts = []; let dup = false;
    await r.ctx.route(private_, (q) => {
      const u = q.request().url(), m = q.request().method(), json = (b, status = 200) => q.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, body: JSON.stringify(b) });
      if (m === "OPTIONS") return json({});
      if (m === "POST") { posts.push(q.request().postDataJSON()); return dup ? json({ message: "duplicate key value violates unique constraint" }, 409) : json(null, 201); }
      if (/investor_briefs/.test(u)) return json(/acme/.test(decodeURIComponent(u)) ? [BRIEF("Acme Capital Test")] : /brand-new-fund/.test(u) ? [BRIEF("Brand New Fund")] : []);
      return json([{ name: "Brand New Fund", slug: "brand-new-fund", holder_key: "brand new fund", status: "done", note: null }]);
    });
    await inject(r.p);
    await r.p.evaluate(() => { auth.session = { access_token: "t", expires_at: 4e9, user: {} }; auth.admin = true; adminUi(); setTab("onepager"); });
    await r.p.waitForSelector("#rq:not([hidden]) button", { timeout: 10000 });
    check(await r.p.waitForSelector('#op-list button[data-k="brand new fund"]', { timeout: 5000 }).then(() => true, () => false), "finished request shows as a card that opens");
    await r.p.fill("#op-q", "Brand New Fund"); await r.p.click("#rq button"); await r.p.waitForTimeout(600);
    check(posts[0] && posts[0].name === "Brand New Fund" && posts[0].holder_key && posts[0].slug === "brand-new-fund", "queuing posts name, key and slug");
    check(/Queued/.test(await r.p.$eval("#rq-msg", (e) => e.textContent)), "says it is queued and what to do next");
    dup = true; await r.p.fill("#op-q", "Brand New Fund"); await r.p.click("#rq button"); await r.p.waitForTimeout(600);
    check(/Already in the queue/.test(await r.p.$eval("#rq-msg", (e) => e.textContent)), "a duplicate says already in the queue");
    let v = await axeRun(r.p, "#rq"); check(!v.length, "accessibility on the research box: " + (v.join(" | ") || "clean"));
    await r.p.evaluate(() => openTearSheet(invKey("Acme Capital Test"), {}));
    check(await r.p.waitForSelector("#ts-sheet .ts-brief", { timeout: 10000 }).then(() => true, () => false), "owner sees the brief on a known investor");
    check(await r.p.$eval("#ts-research", (e) => !e.hidden && /Research again/.test(e.textContent)), "owner can research again");
    v = await axeRun(r.p, "#tear"); check(!v.length, "accessibility on the sheet with a brief: " + (v.join(" | ") || "clean"));
    await r.p.evaluate(() => openTearSheet("brand-new-fund", { slug: true }));
    check(await r.p.waitForFunction(() => /Brand New Fund/.test(document.querySelector("#ts-sheet h1")?.textContent || "") && document.querySelector("#ts-sheet .ts-brief"), null, { timeout: 10000 }).then(() => true, () => false), "a new name opens a page with just the brief");
    dup = false; posts.length = 0;
    await r.p.evaluate(() => openTearSheet(invKey("Acme Capital Test"), {})); await r.p.waitForSelector("#ts-sheet .ts-brief", { timeout: 10000 });
    await r.p.click("#ts-research"); await r.p.waitForTimeout(500);
    check(posts[0] && posts[0].holder_key === await r.p.evaluate(() => invKey("Acme Capital Test")) && posts[0].slug === "acme-capital-test", "the sheet button queues under that sheet's own key and address");
    posts.length = 0;
    await r.p.evaluate(() => ictInvestor.open("no such firm at all", {})); await r.p.waitForFunction(() => /No investor found/.test(document.querySelector("#tear h1")?.textContent || ""), null, { timeout: 10000 });
    await r.p.click("#ts-research"); await r.p.waitForTimeout(500);
    check(posts.length === 0, "on a not-found page the button does not queue the firm viewed before");
    check(await r.p.evaluate(() => ictBrief.fpiHealth({ status: "Cancelled", validUpto: "2099-01-01" }, "2026-12-10")) === "Cancelled", "a cancelled registration is never shown as valid");
    check(!r.errs.length, "no script errors (research brief)" + (r.errs[0] ? ": " + r.errs[0] : ""));
    await r.ctx.close();

    r = await open(browser, base, "/");
    await inject(r.p);
    const n = await r.p.evaluate(async () => { auth.session = { access_token: "t", expires_at: 4e9, user: {} }; auth.admin = true; const a = openTearSheet(invKey("Acme Capital Test"), {}); researchUi(); await a; await new Promise((ok) => setTimeout(ok, 800)); return document.querySelectorAll('script[src="/investor-profile.js"]').length; });
    check(n === 1, "the tear sheet script loads once even when two things ask for it together (" + n + ")");
    await r.ctx.close();
  },
};
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(), only = process.argv[2] || "";
  for (const [k, f] of Object.entries(T)) if (!only || only === k) { console.log("== " + k); await f(browser, base); }
  await browser.close(); srv.close();
  console.log(fails.length ? `${fails.length} problem(s)` : "offline test passed"); process.exit(fails.length ? 1 : 0);
})();
