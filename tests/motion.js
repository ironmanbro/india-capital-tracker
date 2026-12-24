// Motion checks: tickers settle to exactly the same text as a reduced-motion load (so no figure is ever changed), no ticker wrapper is left behind,
// the morning-tape beam exists (and is off under reduced motion), and the FPI/FDI pill slides to the chosen tab.
// Set ICT_VIA_WORKER=1 to send database calls through the deployed Worker (for machines that cannot reach the database directly).
const { chromium } = require("playwright");
const { serve, routeDb } = require("./lib");
const fails = []; const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fails.push(msg); };
const WORKER = "https://indiancapitaltracker.com/sb/";
const CCYS = process.env.CCYS?.split(",") || ["USD", "INR", "EUR", "GBP", "JPY", "AED"];
const SEL = "#tape-cells .tc:nth-child(1) .v, #tape-cells .tc:nth-child(2) .v, #tape-cells .tc:nth-child(4) .v, #ov-kpi4 .k4 .n";
const ready = (p) => p.waitForFunction(() => typeof state !== "undefined" && state.events.length > 0 && document.querySelectorAll("#ov-kpi4 .k4 .n").length === 4, null, { timeout: 60000 });
async function load(browser, base, ccy, reduce) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: reduce ? "reduce" : "no-preference" });
  await routeDb(ctx);
  // The page reads data through same-origin /sb/*; the local static server has no Worker, so forward those reads to the deployed one.
  await ctx.route(/\/sbz?\//, async (r) => { try { await r.fulfill({ response: await r.fetch({ url: WORKER + r.request().url().replace(/^https?:\/\/[^/]+\/sbz?\//, "") }) }); } catch { await r.abort(); } });
  await ctx.addInitScript(() => { localStorage.setItem("ict-opener-last", String(Date.now())); window.__ticks = 0; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.querySelector?.(".tick")) window.__ticks++; }))).observe(document, { childList: true, subtree: true }); });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/?currency=${ccy}`); await ready(p); await p.waitForTimeout(1500);
  return { ctx, p, errs };
}
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch();
  for (const c of CCYS) {
    const a = await load(browser, base, c, true), b = await load(browser, base, c, false);
    const mid = await b.p.evaluate(() => window.__ticks);   // tickers started during load
    await a.p.waitForTimeout(2500); await b.p.waitForTimeout(2500);
    // Rates and flows can arrive late on a slow day, so read again until both pages have settled (40 s at most).
    let ta, tb;
    for (const end = Date.now() + 40000; ;) {
      ta = await a.p.$$eval(SEL, (e) => e.map((x) => x.textContent)); tb = await b.p.$$eval(SEL, (e) => e.map((x) => x.textContent));
      if ((ta.length === 7 && JSON.stringify(ta) === JSON.stringify(tb) && await b.p.evaluate(() => !document.querySelector(".tick"))) || Date.now() > end) break;
      await b.p.waitForTimeout(1000);
    }
    check(JSON.stringify(ta) === JSON.stringify(tb), `${c}: settled figures equal the untouched figures (${ta.length} checked)${JSON.stringify(ta) === JSON.stringify(tb) ? "" : ` ${ta} / ${tb}`}`);
    check(mid > 0 && await b.p.evaluate(() => !document.querySelector(".tick")), `${c}: ${mid} tickers ran, none left behind`);
    check(await a.p.evaluate(() => window.__ticks === 0), `${c}: reduced motion never animates numbers`);
    check(!a.errs.length && !b.errs.length, `${c}: no script errors`);
    await a.ctx.close(); await b.ctx.close();
  }
  const m = await load(browser, base, "USD", false), r = await load(browser, base, "USD", true);
  check(await m.p.evaluate(() => getComputedStyle(document.querySelector(".tape-beam"), "::after").animationName !== "none"), "tape beam animates by default");
  check(await r.p.evaluate(() => getComputedStyle(document.querySelector(".tape-beam"), "::after").display === "none"), "tape beam is off under reduced motion");
  await m.p.waitForTimeout(500);
  const px = () => m.p.$eval("#ov-ctabs", (g) => g.style.getPropertyValue("--px"));
  check(await m.p.$eval("#ov-ctabs", (g) => g.classList.contains("has-pill")), "FPI/FDI group has a pill");
  const before = await px(); await m.p.click('#ov-ctabs [data-c="fdi"]'); await m.p.waitForTimeout(400);
  check(before !== await px() && await m.p.$eval('#ov-ctabs [data-c="fdi"]', (b) => b.offsetLeft + "px") === await px(), "pill moved under the FDI tab");
  await browser.close(); srv.close();
  console.log(fails.length ? `${fails.length} problem(s)` : "motion test passed"); process.exit(fails.length ? 1 : 0);
})();
