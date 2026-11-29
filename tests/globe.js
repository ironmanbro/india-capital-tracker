// Capital flow globe: lazy load, figures equal the page's own DPIIT data, hover/click hit-testing, the Filter button, rotate-to-country, cleanup, reduced motion.
// Data comes from the deployed Worker (the local static server has no /sb/* route).
const { chromium } = require("playwright");
const { serve } = require("./lib");
const WORKER = "https://india-capital-tracker.ironmanbro.workers.dev/sb/";
const fails = []; const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fails.push(msg); };
async function open(browser, base, reduce, hits) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 1000 }, reducedMotion: reduce ? "reduce" : "no-preference" });
  await ctx.addInitScript(() => localStorage.setItem("ict-opener-last", String(Date.now())));
  await ctx.route(/\/sb\//, async (r) => { try { await r.fulfill({ response: await r.fetch({ url: WORKER + r.request().url().replace(/^https?:\/\/[^/]+\/sb\//, "") }) }); } catch { await r.abort(); } });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  p.on("request", (r) => { if (/globe\.js|vendor\/cobe/.test(r.url())) hits.push(r.url()); });
  return { ctx, p, errs };
}
const dataReady = (p) => p.waitForFunction(() => typeof flows !== "undefined" && flows.dpiit && flows.dpiit.length > 0 && state.events.length > 0, null, { timeout: 90000 });
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch();
  // 1. nothing loads until the card is on screen
  const hits = []; let { ctx, p, errs } = await open(browser, base, false, hits);
  await p.goto(base + "/?tab=flows"); await dataReady(p); await p.waitForTimeout(1500);
  check(hits.length === 0 && await p.evaluate(() => typeof ictGlobe === "undefined"), "globe.js and cobe are not requested while the FDI section is closed");
  await p.evaluate(() => { document.getElementById("acc-fdi").open = true; document.getElementById("globe-card").scrollIntoView(); });
  await p.waitForFunction(() => window.ictGlobe && ictGlobe._dbg().live, null, { timeout: 30000 }); await p.waitForTimeout(800);
  check(hits.some((u) => /globe\.js/.test(u)) && hits.some((u) => /cobe\.js/.test(u)), "globe.js and cobe load once the card is visible");

  // 2. figures equal the page's own data, computed independently
  const fdi = await p.evaluate(() => {
    const rows = flows.dpiit.filter((r) => r.kind === "country" && r.fy !== "cumulative"), fy = [...new Set(rows.map((r) => r.fy))].sort().pop();
    const m = {}; rows.filter((r) => r.fy === fy).forEach((r) => { const k = countryName((typeof COUNTRY !== "undefined" && COUNTRY[String(r.name).toLowerCase()]) || r.name); m[k] = (m[k] || 0) + +r.usd_m; });
    return { fy, m };
  });
  const g = await p.evaluate(() => ictGlobe._dbg());
  check(g.rows.length > 0 && g.rows.every(([k, v]) => Math.abs(v - fdi.m[k]) < 1e-6), `FDI markers equal DPIIT FY ${fdi.fy} values (${g.rows.length} countries)`);
  check(g.rows.every((r, i) => !i || g.rows[i - 1][1] >= r[1]), "markers are ordered by real value");
  check(g.markers === g.rows.length + 2, "one marker per mapped country plus Mumbai and GIFT City");
  const legend = await p.$$eval("#globe-legend .gn", (e) => e.map((x) => x.textContent));
  check(JSON.stringify(legend) === JSON.stringify(g.rows.map((r) => r[0])), "legend lists the same countries in the same order");

  // 3. hover, click, filter
  const top = g.rows[0][0], box = await (await p.$("#globe-stage")).boundingBox();
  await p.evaluate((k) => ictGlobe._focus(k), top); await p.waitForTimeout(1500);
  await p.mouse.move(box.x + 12, box.y + 12); await p.mouse.move(box.x + 20, box.y + 20); await p.waitForTimeout(300);   // pointer over the globe pauses auto-rotation
  const pt = await p.evaluate((k) => ictGlobe._project(k), top);
  check(pt && pt.vis && Math.abs(pt.x - g.size / 2) < g.size * 0.12 && Math.abs(pt.y - g.size / 2) < g.size * 0.2, `${top} rotates to the front of the globe`);
  await p.mouse.move(box.x + pt.x, box.y + pt.y, { steps: 6 }); await p.waitForTimeout(400);
  const tipOk = await p.$eval("#globe-tip", (t, k) => !t.hidden && t.textContent.includes(k), top);
  if (!tipOk) console.log("debug", JSON.stringify({ box, pt, at: await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [box.x + pt.x, box.y + pt.y]), tip: await p.$eval("#globe-tip", (t) => [t.hidden, t.textContent]) }));
  check(tipOk, "hovering a marker shows its tooltip");
  await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(300);
  const det = await p.$eval("#globe-detail", (d) => d.textContent);
  check(det.includes(top) && /FDI/.test(det) && /Registered FPIs/.test(det) && /Deals/.test(det), "clicking a marker shows its FDI, deals and FPI figures");
  const btn = await p.$("#globe-go");
  check(!!btn, "Filter deals button is offered");
  if (btn && !(await btn.isDisabled())) { await btn.click(); await p.waitForTimeout(600); check(await p.evaluate((k) => state.tab === "feed" && !!state.country, top), "Filter button opens the Feed on that country"); }
  else check(true, `Filter button disabled for ${top} (no named deals in the feed)`);

  // 4. measures
  await p.goto(base + "/?tab=flows"); await dataReady(p);
  await p.evaluate(() => { document.getElementById("acc-fdi").open = true; document.getElementById("globe-card").scrollIntoView(); });
  await p.waitForFunction(() => window.ictGlobe && ictGlobe._dbg().live, null, { timeout: 30000 });
  for (const m of ["deals", "fpi"]) {
    await p.click(`#globe-measure [data-m="${m}"]`); await p.waitForTimeout(m === "fpi" ? 3000 : 500);
    const d = await p.evaluate(() => ictGlobe._dbg());
    check(d.rows.length > 0 && d.rows.every((r, i) => r[1] > 0 && (!i || d.rows[i - 1][1] >= r[1])), `${m}: ${d.rows.length} countries, real positive values in order`);
  }

  // 5. cleanup when the card leaves the screen
  await p.evaluate(() => { document.getElementById("acc-fdi").open = false; }); await p.waitForTimeout(800);
  check(await p.evaluate(() => !ictGlobe._dbg().live) && await p.$$eval("#globe-stage canvas", (c) => c.length === 0), "WebGL instance and canvas are removed when the card is hidden");
  check(!errs.length, "no script errors"); await ctx.close();

  // 6. reduced motion: no auto-rotation
  const h2 = []; ({ ctx, p, errs } = await open(browser, base, true, h2));
  await p.goto(base + "/?tab=flows"); await dataReady(p);
  await p.evaluate(() => { document.getElementById("acc-fdi").open = true; document.getElementById("globe-card").scrollIntoView(); });
  await p.waitForFunction(() => window.ictGlobe && ictGlobe._dbg().live, null, { timeout: 30000 }); const a = await p.evaluate(() => ictGlobe._dbg().phi); await p.waitForTimeout(1500);
  check(a === await p.evaluate(() => ictGlobe._dbg().phi), "reduced motion: globe does not auto-rotate"); check(!errs.length, "reduced motion: no script errors");
  await browser.close(); srv.close();
  console.log(fails.length ? `${fails.length} problem(s)` : "globe test passed"); process.exit(fails.length ? 1 : 0);
})();
