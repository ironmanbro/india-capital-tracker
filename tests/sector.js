// Sector pages, this week's changes, IPO dates and the emerging market table.
const { chromium } = require("playwright"), { serve, routeDb } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(); let bad = 0;
  const check = (ok, name) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) bad++; };
  await Promise.all([1366, 390].map(async (width) => {
    const ctx = await browser.newContext({ viewport: { width, height: 860 } }); await routeDb(ctx); await ctx.addInitScript(() => localStorage.setItem("ict-member", "1"));
    const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message)); const wide = () => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    await p.goto(`${base}/?tab=sector`); await p.waitForSelector("#sct-r", { timeout: 45000 });
    const k = await p.evaluate(async () => { const all = await api("fpi_sector_latest?select=sector,net_equity_inr_cr,auc_equity_inr_cr&order=net_equity_rank,sector"), want = all.filter((r) => r.net_equity_inr_cr || r.auc_equity_inr_cr).map((r) => r.sector);
      return { same: [...document.querySelectorAll("#sct-r tbody .nm")].map((a) => a.textContent).join("|") === want.join("|"), alerts: document.querySelectorAll("#sector-body .cty-r").length, own: location.pathname !== "/sectors", label: /Shares only/.test(document.getElementById("sector-body").textContent) }; });
    check(k.same && k.alerts >= 1 && k.alerts <= 3 && !k.own && k.label && !(await wide()), `${width}: opens on the sectors ranked by shares bought, with alerts ${JSON.stringify(k)}`);
    await p.click('#sct-r tr[data-s="capital-goods"] a'); await p.waitForSelector("#sct-t"); check(await p.evaluate(() => document.querySelector("#sector-body h2").textContent === "Capital Goods" && /shares, bonds and hybrids together/.test(document.querySelector("#sector-body .cty-lead").textContent)), `${width}: a tap on the list opens that sector`);
    await p.click("#sct-all"); await p.waitForSelector("#sct-r"); check(/\/sectors$/.test(p.url()), `${width}: the button goes back to the list`);
    await p.goto(`${base}/sectors/healthcare`); await p.waitForSelector("#sct-t", { timeout: 45000 });
    const v = await p.evaluate(async () => { const all = await api("rpc/sector_flows", { method: "POST", body: "{}" }), d = all.map((r) => r.d).sort().at(-1), now = all.filter((r) => r.d === d), sum = now.filter((r) => r.s !== "Grand Total").reduce((t, r) => t + r.auc_cr, 0), g = now.find((r) => r.s === "Grand Total").auc_cr;
      return { h: document.querySelector("#sector-body h2").textContent, rows: document.querySelectorAll("#sct-t tbody tr").length, want: now.length - 1, off: Math.abs(sum - g) }; });
    check(v.h === "Healthcare" && v.rows === v.want && v.off < 30, `${width}: the link opens its sector, every sector listed, sectors add up to NSDL's total ${JSON.stringify(v)}`);
    await p.click('#sct-t tr[data-s="power"] a'); await p.waitForFunction(() => document.querySelector("#sector-body h2").textContent === "Power");
    check(/\/sectors\/power$/.test(p.url()) && !(await wide()), `${width}: a click opens that sector and the address follows`);
    await p.evaluate(() => setTab("filings")); await p.waitForSelector("#ipo:not([hidden]) h3", { timeout: 90000 });
    const l = await p.evaluate(() => ictIpo.lockIns([{ symbol: "A", kind: "EQ", close_date: "2026-12-04" }, { symbol: "A", kind: "Equity", close_date: "2026-12-04" }, { symbol: "S", kind: "SME", close_date: "2026-12-04" }, { symbol: "O", kind: "EQ", close_date: "2026-08-03" }], "2026-12-23"));
    check(l.length === 1 && l[0].d30 === "2027-01-06" && l[0].d90 === "2027-03-07" && !(await wide()), `${width}: anchor dates count from the weekday after closing, main board only, one row an IPO`);   // closed Friday 4 Dec, allotted Monday 7 Dec
    await p.evaluate(() => { cty.c = "singapore"; setTab("country"); }); await p.waitForSelector("#cty-em:not([hidden])", { timeout: 45000 });
    const e = await p.evaluate(() => ({ t: [...document.querySelectorAll("#cty-em table")].map((t) => `${t.querySelectorAll("tr.me").length}/${t.querySelectorAll("tbody tr").length}`).join(), week: /in the last 7 days/.test(document.getElementById("country-body").textContent) }));
    check(e.t === "1/10,1/11" && e.week && !(await wide()) && !errs.length, `${width}: country page shows this week and India among ten markets for FDI and eleven for shares ${e.t} ${errs[0] || ""}`); await ctx.close();
  }));
  await browser.close(); srv.close(); console.log(bad ? `${bad} problem(s)` : "sector test passed"); process.exit(bad ? 1 : 0);
})();
