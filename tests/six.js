// The six data additions, on a phone and a laptop: ownership by quarter, deal terms, the way-in guide, fund type and size, money into shares.
const { chromium } = require("playwright"), { serve, routeDb } = require("./lib");
// Made-up rows, for the test only: the table is empty until its owner switches it on.
const OWNED = [["2026-09-30", 21.4, 5], ["2026-06-30", 20.15, 5], ["2026-03-31", null, null]].map(([quarter_end, fpi_pct, foreign_promoter_pct]) => ({ quarter_end, fpi_pct, foreign_promoter_pct, fdi_pct: 0, fvci_pct: null, foreign_swf_pct: 0.5, overseas_depositories_pct: 1.25, other_foreign_inst_pct: 0, foreign_companies_pct: 0, foreign_nationals_pct: 0, nri_pct: 0.3, source_url: "https://example.com/filing.xml" }));
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(); let bad = 0;
  const check = (ok, name) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) bad++; };
  for (const width of [390, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", isMobile: width < 700, hasTouch: width < 700 }); await routeDb(ctx);
    await ctx.addInitScript(() => localStorage.setItem("ict-ccy-first", "1"));
    let rows = []; await ctx.route(/foreign_ownership\?/, (r) => r.fulfill({ json: rows, headers: { "access-control-allow-origin": "*" } }));
    const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
    const shot = async (sel, name) => { if (process.env.SHOT) await p.locator(sel).first().screenshot({ path: `${process.env.SHOT}/six-${name}-${width}.png` }); };
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    const open = async (path, sel) => { await p.goto(base + path); await p.waitForSelector(sel, { timeout: 60000 }); await p.waitForFunction(() => state.eventsAll, null, { timeout: 60000 }); await p.waitForTimeout(2500); };

    await open("/companies/hdfcbank", "#ts-sheet h1"); check(!/Foreign ownership by quarter/i.test(await p.innerText("#ts-body")), `${width}: no ownership block without rows`);
    rows = OWNED; await open("/companies/hdfcbank", "#ts-sheet h1"); let t = await p.innerText("#ts-body");
    check(/Foreign ownership by quarter/i.test(t) && /held 1\.25 points more than/.test(t) && /21\.40%\s+5\.00%\s+2\.05%/.test(t) && !/undefined|NaN/.test(t) && !await wide(), `${width}: ownership by quarter adds up, a missing line is a dash`);
    const cut = (sel) => p.evaluate((q) => [...document.querySelectorAll(q)].some((x) => x.getBoundingClientRect().right > x.closest("section").getBoundingClientRect().right + 1 || x.getBoundingClientRect().height > 70), sel);
    check(!await cut("#ts-sheet table[data-plain] td"), `${width}: the ownership table is not cut off`);
    await shot("section:has(> h2:text('Foreign ownership'))", "owned");

    await open("/investors/accel", "#ts-sheet h1"); t = await p.innerText("#ts-body");
    check(/Fund sizes reported/i.test(t) && (t.match(/\$550/g) || []).length >= 1 && !await wide(), `${width}: a firm's reported fund sizes are listed`); await shot("section:has(> h2:text('Fund sizes'))", "funds");
    const all = await p.evaluate(async () => { const s = new Set(state.events.filter((e) => e.event_types.includes("fund_launch") && e.investor).map((e) => invKey(e.investor.trim()))), out = []; for (const k of s) for (const f of ictInvestor.profile(k)?.funds || []) out.push([k, Math.round(f.usd), f.planned, f.title]); return out; });
    if (width > 700) console.log(all.map((x) => x.join(" | ")).join("\n")); check(all.length > 20 && !all.some((x) => /IndiGo|Pontaq|SBI Funds|AIIB|Daibiru/.test(x[3])), `${width}: ${all.length} fund sizes, none from an investment story`);
    await open("/investors/blackrock", "#ts-sheet h1"); await p.waitForFunction(() => /Fund type \(NSDL\)/i.test(document.getElementById("ts-body").innerText), null, { timeout: 20000 }).catch(() => {}); t = await p.innerText("#ts-body");
    check(/Fund type \(NSDL\)[\s\S]{0,40}Fund \(\d+\)/i.test(t), `${width}: a group's fund types come from NSDL: ${(/Fund type \(NSDL\)\s*(.*)/i.exec(t) || [])[1]}`); await shot("section:has(> h2:text('Identity'))", "type");

    for (const [c, land] of [["japan", false], ["china", true]]) {
      await open("/countries/" + c, ".cty-go"); await p.waitForSelector("#cty-em:not([hidden])"); t = await p.innerText(".cty-go");
      check(/How to enter India/i.test(t) && /Land-border rule/.test(t) === land && (await p.locator(".cty-go li").count()) === 6 && !await wide(), `${width}: ${c} has the six steps${land ? " and the land-border rule" : ""}`);
      if (!land) { await p.click(".cty-go summary"); check((await p.locator(".cty-go tbody tr").count()) === 9 && !await wide(), `${width}: nine papers, no sideways scrolling`); await shot(".cty-go", "enter"); await shot("#cty-em", "shares");
        const em = await p.innerText("#cty-em"); check(/South Korea/.test(em) && /Thailand/.test(em) && /out of Indian shares|into Indian shares/.test(em), `${width}: money into shares is shown for other markets`); check(!await cut("#cty-em td"), `${width}: no cell in the markets tables is cut or broken up`);
        await p.click("#cty-cap"); await p.waitForTimeout(1500); check(await p.evaluate(() => { const r = document.getElementById("fdicap").getBoundingClientRect(); return state.tab === "flows" && r.height > 0 && r.top < innerHeight && r.bottom > 0; }), `${width}: the FDI limit link lands on the tool`); }
    }
    await open("/?tab=feed", "#feed .card"); await p.evaluate(() => { feedPage.n = 1e6; renderFeed(); });
    const n = await p.evaluate(() => ({ s: [...document.querySelectorAll("#feed .tg")].filter((x) => /^Stake /.test(x.textContent)).length, a: [...document.querySelectorAll("#feed .tg")].filter((x) => /^Adviser: /.test(x.textContent)).length }));
    check(n.s > 0 && !await wide(), `${width}: deal cards show stake (${n.s}) and adviser (${n.a})`); if (process.env.SHOT) { await p.evaluate(() => { [...document.querySelectorAll("#feed .card")].forEach((x) => { if (!/Stake |Adviser:|Series/.test(x.querySelector(".scard-foot").textContent)) x.remove(); }); scrollTo(0, 0); document.querySelector("#feed .card").scrollIntoView({ block: "center" }); }); await p.waitForTimeout(800); await p.screenshot({ path: `${process.env.SHOT}/six-terms-${width}.png` }); }
    check(!errs.length, `${width}: no script errors ${errs[0] || ""}`); await ctx.close();
  }
  await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
