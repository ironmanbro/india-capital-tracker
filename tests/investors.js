// The Investors page: old addresses, the table, the side panel, the 12-month sums and "Invests alongside".
const { chromium } = require("playwright"), { serve, routeDb } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(); let bad = 0;
  const check = (ok, name) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) bad++; };
  for (const [label, width] of [["laptop", 1366], ["phone", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 860 }, colorScheme: label === "phone" ? "light" : "dark" }); await routeDb(ctx); await ctx.addInitScript(() => localStorage.setItem("ict-member", "1"));
    const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(`${base}/?tab=${label === "phone" ? "network" : "onepager"}`);
    await p.waitForFunction(() => state.eventsLoaded && state.holdReady && document.querySelectorAll("#investors tbody tr").length > 20, null, { timeout: 45000 });
    check(await p.evaluate(() => state.tab === "investors" && new URLSearchParams(location.search).get("tab") === "investors"), `${label}: an old address opens Investors`);
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label}: no sideways scrolling`);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/inv-${label}.png` });
    const find = async (q) => { await p.fill("#iq", q); await p.waitForTimeout(400); return p.evaluate(() => [document.getElementById("isum").textContent, document.getElementById("investors").textContent]); };
    const long = await find("Goldman Sachs Asset Management"); check(/Close names/.test(long[0]) && /Goldman Sachs/.test(long[1]), `${label}: a longer name offers the firm it starts with`);
    const none = await find("Zzqx <b>Capital"); check(!none[0] && /“Zzqx <b>Capital” is not in the tracker.*Sign in to ask/.test(none[1]), `${label}: an unknown name says what to do next: ${none[1]}`);
    await p.fill("#iq", "Temasek"); await p.waitForTimeout(400);
    await p.click("#investors tbody tr >> nth=0"); await p.waitForTimeout(500);
    const d = await p.evaluate(() => { const x = document.getElementById("ivp"), r = x.getBoundingClientRect(); return { open: x.open, t: x.textContent, fits: r.left >= 0 && Math.round(r.right) <= innerWidth, focus: x.contains(document.activeElement) }; });
    check(d.open && /Temasek/.test(d.t) && /Last 12 months/.test(d.t) && /Invests alongside/.test(d.t), `${label}: a click opens the side panel`);
    check(d.fits && d.focus, `${label}: it fits the screen and takes the focus`);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/ivp-${label}.png` });
    await p.keyboard.press("Escape"); check(await p.evaluate(() => !document.getElementById("ivp").open), `${label}: Escape closes it`);
    await p.click("#investors tbody tr >> nth=0"); await p.click('#ivp a[href^="#firm/"]'); await p.waitForTimeout(600);
    check(await p.evaluate(() => state.tab === "firm" && !document.getElementById("ivp").open && /Invests alongside/.test(document.getElementById("firm-body").textContent)), `${label}: Full profile opens and lists who it invests alongside`);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/firm-${label}.png`, fullPage: true });
    if (label === "laptop") {
      const r = await p.evaluate(() => {
        const at = new Date(Date.now() - 864e5).toISOString(), ev = (id, o) => ({ id, title: "TEST " + id, url: "https://example.com/" + id, published_at: at, fetched_at: at, source: "news", source_name: "x", event_type: "entry", event_types: ["entry"], flow_kind: "capital", deal_stage: "completed", amount_usd_m: 100, ...o });
        const P = (n, role = "investor") => ({ name: n, role });
        const keep = state.events;
        state.events = [ev("t1", { investor: "Zz Alpha", target: "Qq Foods", parties: [P("Zz Alpha")] }), ev("t2", { investor: "Zz Alpha", target: "Qq Steel", amount_usd_m: 150, parties: [P("Zz Alpha"), P("Zz Beta")] }),
          ev("t3", { investor: "Zz Alpha", target: "Qq Motors", event_type: "exit", event_types: ["exit"], parties: [P("Zz Alpha", "seller"), P("Zz Gamma", "buyer")] }), ev("t4", { investor: "Zz Alpha", target: "Qq Power", deal_stage: "talks", parties: [P("Zz Alpha")] }),
          ev("t5", { investor: "Zz Delta", target: "Qq Foods", published_at: "2020-01-01T00:00:00Z", parties: [P("Zz Delta")] })];
        const k = invKey("Zz Alpha"), y = investorYear(k), g = investorYear(invKey("Zz Gamma")), a = alongside(k), old = investorYear(invKey("Zz Delta"));
        const one = amountCr(state.events[0])?.usd; state.events = keep; ensureNet();
        return { y, g, old, one, a: a.map((x) => [x.name, x.n, x.cos.length]) };
      });
      check(r.one > 0 && r.y.buy.n === 2 && r.y.buy.usd === r.one && r.y.sell.n === 1 && r.y.sell.usd === r.one, "a shared deal is counted but its amount is not; talks are left out: " + JSON.stringify(r.y));
      check(r.g.buy.n === 1 && r.g.sell.n === 0 && r.old.buy.n === 0, "the buyer in a sale counts as buying; deals over a year old are left out");
      const h = await p.evaluate(() => { const x = (company, holder, period_end) => ({ company, holder, period_end, pct: 5 }); return oneCompany([x("Qq Labs Limited", "A", "2026-09-30"), x("Qq Labs Ltd", "A", "2026-09-30"), x("Qq Labs Ltd.", "B", "2026-09-30"), x("Qq Labs Limited", "A", "2026-06-30"), x("Qq Foods Ltd", "A", "2026-09-30")]).map((y) => y.company); });
      check(h.length === 4 && h.filter((x) => x === "Qq Labs Limited").length === 3, "Limited and Ltd are one company, and a stake is kept once per date");
      check(r.a[0][0] === "Zz Beta" && r.a[0][1] === 1 && r.a.some((x) => x[0] === "Zz Delta" && x[2] === 1), "the same deal ranks first, then the same company: " + JSON.stringify(r.a));
    }
    check(!errs.length, `${label}: no script errors` + (errs[0] ? ": " + errs[0] : "")); await ctx.close();
  }
  await browser.close(); srv.close(); console.log(bad ? `${bad} problem(s)` : "investors test passed"); process.exit(bad ? 1 : 0);
})();
