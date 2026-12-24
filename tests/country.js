// Country pages: the flow map agrees with its list and opens a country; a direct link opens that country even when the stories arrive late, both money cards fill, and an unknown name falls back.
const { chromium } = require("playwright"), { serve, routeDb } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(); let bad = 0;
  const check = (ok, name) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) bad++; };
  await Promise.all([["norway", "Norway", 1366], ["singapore", "Singapore", 390], ["nowhere-land", "United States", 1366]].map(async ([slug, name, width]) => {
    const ctx = await browser.newContext({ viewport: { width, height: 860 } }); await routeDb(ctx); await ctx.addInitScript(() => localStorage.setItem("ict-member", "1"));
    const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.route(/\/stories\?/, async (r) => { await new Promise((f) => setTimeout(f, 3000)); await r.fallback(); });   // stories last, as on a slow line
    await p.goto(`${base}/countries/${slug}`); await p.waitForSelector(".cty-lead", { timeout: 45000 });
    const v = await p.evaluate(() => ({ h: document.querySelector(".cty-h h2").textContent, c: location.pathname.replace("/countries/", ""), t: document.title, wait: !!document.getElementById("tear-wait"), cards: document.querySelectorAll(".cty-in .cb-g > div").length, wide: document.documentElement.scrollWidth > innerWidth }));
    check(v.h.startsWith(name) && v.c === name.toLowerCase().replace(/ /g, "-") && v.t.startsWith(name) && !v.wait, `${slug}: opens ${name} (${v.h}, c=${v.c})`);
    check(v.cards > 1 && !v.wide && !errs.length, `${slug}: figures shown, no sideways scrolling, no script errors ${errs[0] || ""}`); await ctx.close();
  }));
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } }); await routeDb(ctx); await ctx.addInitScript(() => localStorage.setItem("ict-member", "1"));
  const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/?tab=country&c=japan`); await p.waitForSelector(".fm li", { timeout: 45000 }); await p.waitForSelector(".cty-lead");
  const m = await p.evaluate(() => { const y = [...new Set(flows.dpiit.filter((x) => x.kind === "country" && /^\d{4}/.test(x.fy)).map((x) => x.fy))].sort().at(-2), top = flows.dpiit.filter((x) => x.kind === "country" && x.fy === y).sort((a, b) => b.usd_m - a.usd_m)[0];
    return { lines: document.querySelectorAll(".fm .fl").length, rows: document.querySelectorAll(".fm li").length, first: document.querySelector(".fm li").textContent, want: countryName(top.name) + fmtUsd(+top.usd_m), cur: document.querySelector('.fm li [aria-current="true"]')?.dataset.m }; });
  check(m.lines === m.rows && m.first === m.want && m.cur === "Japan", "map: a line for every row, the largest first, the open country marked " + JSON.stringify(m));
  await p.click('.fm [data-d="out"]'); await p.waitForFunction(() => /Indian companies invest/.test(document.getElementById("cty-map-t").textContent), null, { timeout: 15000 }); await p.click(".fm li:nth-child(1) button"); await p.waitForTimeout(800);
  check(await p.evaluate(() => document.querySelector(".cty-h h2").textContent.startsWith(document.querySelector(".fm li button").dataset.m)) && !errs.length, "map: a click opens that country " + (errs[0] || ""));
  // Leaving the page gives its address back, and Back returns to it.
  await p.evaluate(() => setTab("flows")); await p.waitForTimeout(300); const away = new URL(p.url()); await p.goBack(); await p.waitForFunction(() => state.tab === "country");
  check(away.pathname === "/" && away.searchParams.get("tab") === "flows" && /\/countries\//.test(p.url()), `the address follows between pages (${away.pathname}${away.search}, then ${new URL(p.url()).pathname})`);
  await browser.close(); srv.close(); console.log(bad ? `${bad} problem(s)` : "country test passed"); process.exit(bad ? 1 : 0);
})();
