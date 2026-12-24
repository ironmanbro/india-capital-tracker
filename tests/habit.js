// Daily-habit features, checked against the live public data: the "new since your last visit" bar and NEW pills (device-only memory),
// the morning tape (every figure recomputed from the raw series), and bookmarkable filter + currency URLs.
// Set ICT_VIA_WORKER=1 to send database calls through the deployed Worker (for machines that cannot reach the database directly).
const { chromium } = require("playwright");
const { serve, routeDb } = require("./lib");
const fails = []; const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fails.push(msg); };
async function ctxFor(browser, init) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await routeDb(ctx);
  await ctx.addInitScript(init); return ctx;
}
const ready = (p) => p.waitForFunction(() => typeof state !== "undefined" && state.events.length > 0 && flows.daily.length > 0, null, { timeout: 60000 });
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch();
  // 1. returning visitor, last visit three days ago
  let ctx = await ctxFor(browser, () => { localStorage.setItem("ict-opener-last", String(Date.now())); if (!sessionStorage.getItem("seed")) { localStorage.setItem("ict_last_visit", new Date(Date.now() - 3 * 864e5).toISOString()); sessionStorage.setItem("seed", "1"); } });
  let p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(base + "/"); await ready(p); await p.waitForTimeout(1500);
  const exp = await p.evaluate(() => ({
    deals: state.events.filter((e) => e.event_type !== "regulation" && (e.flow_kind || "capital") === "capital" && isNew(e)).length,
    rules: state.events.filter((e) => e.event_type === "regulation" && isNew(e)).length,
    d: flows.daily.slice(-60).map((x) => x.Total), last: flows.daily[flows.daily.length - 1],
  }));
  const bar = await p.evaluate(() => ({ hidden: document.getElementById("newbar").hidden, text: document.getElementById("newbar").innerText }));
  check(bar.hidden === !(exp.deals || exp.rules), `new-since bar shows exactly when something is new (${exp.deals} deals, ${exp.rules} rules)`);
  if (!bar.hidden) check(bar.text.includes(String(exp.deals)) || !exp.deals, "bar names the real deal count");
  const cells = await p.evaluate(() => [...document.querySelectorAll("#tape-cells .tc")].map((c) => c.innerText));
  check(cells.length === 3 && cells.every((t) => t.trim().length > 4), "morning tape has three filled cells");
  const sg = Math.sign(exp.last.Total); let n = 0; const all = await p.evaluate(() => flows.daily.map((x) => x.Total));
  for (let i = all.length - 1; i >= 0 && Math.sign(all[i]) === sg; i--) n++;
  check(cells[2].includes(String(n)), `streak equals the raw series (${n} sessions)`);
  check(/NSDL run/.test(await p.textContent("#tape-ts")), "tape shows the real pipeline run times");
  const dismissed = await p.evaluate(() => { const b = document.querySelector("#newbar [data-a=x]"); if (!b) return true; b.click(); return document.getElementById("newbar").hidden; });
  check(dismissed, "counter can be dismissed");
  const was = await p.evaluate(() => localStorage.getItem("ict_last_visit")); await p.evaluate(() => dispatchEvent(new Event("pagehide")));
  check(await p.evaluate((w) => localStorage.getItem("ict_last_visit") !== w && Date.now() - new Date(localStorage.getItem("ict_last_visit")) < 5000, was), "leaving rewrites ict_last_visit");
  check(errs.length === 0, "no script errors on a returning visit"); await ctx.close();
  // 2. first visit: nothing is marked new
  ctx = await ctxFor(browser, () => { localStorage.setItem("ict-opener-last", String(Date.now())); }); p = await ctx.newPage(); await p.goto(base + "/"); await ready(p); await p.waitForTimeout(1000);
  check(await p.evaluate(() => document.getElementById("newbar").hidden && !document.querySelector(".newtag")), "first visit marks nothing as new"); await ctx.close();
  // 3. bookmarkable URL
  ctx = await ctxFor(browser, () => { localStorage.setItem("ict-opener-last", String(Date.now())); if (!sessionStorage.getItem("s")) { localStorage.setItem("ict-ccy", "EUR"); sessionStorage.setItem("s", "1"); } });
  p = await ctx.newPage(); await p.goto(base + "/?region=Gulf&stage=Completed&currency=AED&preset=30"); await ready(p); await p.waitForTimeout(1500);
  const v = await p.evaluate(() => ({ region: region.value, stage: stage.value, preset: preset.value, ccy: ccy.value, saved: localStorage.getItem("ict-ccy"), q: location.search }));
  check(v.region === "gulf" && v.stage === "completed" && v.preset === "30" && v.ccy === "AED", "filters and currency load from the link, any letter case");
  check(/region=gulf/.test(v.q) && /stage=completed/.test(v.q) && /currency=AED/.test(v.q), "address keeps the canonical filter and currency");
  check(v.saved === "EUR", "a shared link does not overwrite the visitor's saved currency");
  const h0 = await p.evaluate(() => history.length);
  await p.evaluate(() => { stage.value = "agreed"; ["input", "change"].forEach((t) => stage.dispatchEvent(new Event(t, { bubbles: true }))); }); await p.waitForTimeout(800);
  const after = await p.evaluate(() => ({ q: location.search, h: history.length }));
  check(/stage=agreed/.test(after.q) && after.h === h0, "changing a filter updates the address without adding history entries (replaceState)"); await ctx.close();
  // 4. phone: the top strip has no empty boxes and its sync text is not clipped
  ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await routeDb(ctx);
  await ctx.addInitScript(() => { localStorage.setItem("ict-opener-last", String(Date.now())); });
  p = await ctx.newPage(); await p.goto(base + "/"); await ready(p); await p.waitForTimeout(1000);
  const strip = await p.evaluate(() => { const i = document.getElementById("install-app"); if (i) i.hidden = false;   // Chrome shows it when the site is installable
    return { empty: [...document.querySelectorAll(".ub-tools > *")].filter((e) => getComputedStyle(e).display !== "none" && !e.innerText.trim() && getComputedStyle(e).backgroundImage === "none").map((e) => e.id), clipped: [...document.querySelectorAll(".ub-k")].some((e) => e.scrollWidth > e.clientWidth), overflow: document.documentElement.scrollWidth > innerWidth }; });
  check(strip.empty.length === 0, "phone strip has no empty boxes" + (strip.empty.length ? ` (${strip.empty})` : ""));
  check(!strip.clipped && !strip.overflow, "phone strip text is not clipped and the page does not scroll sideways"); await ctx.close();
  // 5. market context data lives in /data/macro.js; the old /v2 pages are gone
  ctx = await ctxFor(browser, () => { localStorage.setItem("ict-opener-last", String(Date.now())); }); p = await ctx.newPage();
  const seen404 = []; p.on("response", (r) => { if (r.status() === 404 && /\/(data|v2)\//.test(r.url())) seen404.push(r.url()); });
  await p.goto(base + "/?tab=flows"); await p.waitForFunction(() => typeof mx !== "undefined" && mx.state >= 2, null, { timeout: 30000 }).catch(() => {});
  check(await p.evaluate(() => mx.state === 2 && !!window.ICT_MACRO && !!window.ICT_MACRO.fwd), "Flows market context loads /data/macro.js");
  check(seen404.length === 0, "no 404 for /data or /v2 files" + (seen404.length ? ` (${seen404})` : ""));
  const gone = await p.evaluate(async () => (await fetch("/v2/", { cache: "no-store" })).status);
  check(gone === 404, `/v2/ no longer exists (status ${gone})`); await ctx.close();
  await browser.close(); srv.close(); console.log(fails.length ? `${fails.length} problem(s)` : "habit checks passed"); process.exit(fails.length ? 1 : 0);
})();
