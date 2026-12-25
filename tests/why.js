// The "Why" box on the Flows page: the split, the clues, reading headlines, and the page itself on a phone and a laptop.
const { chromium } = require("playwright"); const { serve, routeDb } = require("./lib");
const fails = []; const check = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) fails.push(m); };
const NEWS = [["FIIs dump Rs 10,230 crore of Indian stocks in biggest single-day selloff in two months", "2026-12-08T13:00:00+00:00", "The Economic Times"], ["FPIs turn net sellers amid global tariff fears", "2026-12-21T11:00:00+00:00", "Test Paper"],
  ["Banking and financial stocks lead record $16 billion FPI inflows in November", "2026-12-05T05:00:00+00:00", "The Economic Times"], ["KOSPI rebounds, foreign investors selling", "2026-12-21T11:00:00+00:00", "Invezz"]].map(([title, published_at, source_name]) => ({ title, published_at, source_name, url: "https://e.com" }));
(async () => {
  const { srv, base } = await serve(), b = await chromium.launch();
  for (const width of [390, 1440]) {
    const ctx = await b.newContext({ viewport: { width, height: 900 } }); await routeDb(ctx);
    await ctx.addInitScript(() => localStorage.setItem("ict-opener-last", String(Date.now())));
    if (!process.env.LIVE_NEWS) await ctx.route(/\/flow_news\?/, (r) => { const q = new URL(r.request().url()).searchParams, [a, z] = q.getAll("published_at").map((x) => x.slice(x.indexOf(".") + 1)); r.fulfill({ json: NEWS.filter((n) => n.published_at >= a && n.published_at < z), headers: { "access-control-allow-origin": "*" } }); });
    const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && /why|flow_news/.test(m.text()) && errs.push(m.text()));
    await p.goto(base + "/?tab=flows"); await p.waitForSelector("#why-d .wy-parts", { timeout: 90000 });
    if (width === 390) {
      const r = await p.evaluate(() => {
        const W = ictWhy, s = W.split([["Equity", "Sub-total", -8097], ["Equity", "Stock Exchange", -8000], ["Equity", "Primary market & others", -97], ["Debt-FAR", "Sub-total", -347], ["Debt-VRR", "Sub-total", -78], ["Debt-General Limit", "Sub-total", -243], ["Mutual Funds", "Sub-total", 1176], ["Mutual Funds", "Equity schemes", 1176], ["Hybrid", "Sub-total", 14], ["Total", "Total", -7575]].map(([segment, route, net_cr]) => ({ segment, route, net_cr })));
        const flat = Array.from({ length: 40 }, (_, i) => [new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10), i % 2 ? 100 : 100.1]), jump = [...flat, ["2026-11-10", 103], ["2026-11-11", 103.05]], vix = W.MOVES[1], us = W.MOVES[2];
        const deal = (investor, target, cr, event_type) => ({ investor, target, event_type, published_at: "2026-12-21", title: "A newspaper headline", amount_text: `₹${cr} cr` });
        const N = (title, published_at) => ({ title, published_at }), day = { day: "2026-12-22", trade: "2026-12-21" };
        return {
          split: [s.total, s.lead.map((x) => x[0]).join(), s.against.map((x) => x[0]).join(), Math.round(s.parts.find((x) => x[0] === "Bonds")[1]), s.direct],
          mv: [W.move(vix, jump, "2026-11-10", "2026-11-10", -1).verdict, W.move(vix, jump, "2026-11-10", "2026-11-10", 1).verdict, W.move(vix, jump, "2026-11-11", "2026-11-11", -1).verdict, W.move(vix, jump, "2026-12-20", "2026-12-20", -1)],
          night: W.move(us, jump, "2026-11-11", "2026-11-11", -1).text,
          deals: (() => { const d = W.bigDeals([deal("A", "X", 500, "exit"), deal("A", "X", 500, "exit"), deal("B", "Y", 90, "exit"), deal("C", "Y", 90, "entry")], -1000); return [d.net, d.top.length, d.fits]; })(),
          small: W.bigDeals([deal("A", "X", 60, "exit")], -1000).fits,
          read: ["FIIs dump Rs 10,230 crore of Indian stocks in biggest single-day selloff in two months", "FPIs turn net sellers amid tariff fears", "Rupee rises 14 paise to 94.61 against US dollar amid FII inflows", "FIIs invest $22 billion in IPOs, dump $50 billion in listed stocks: Why the sharp contrast?", "KOSPI rebounds above 5,100, so why are foreign investors still selling?", "SEBI proposes scrapping disclosure for FPIs amid outflows", "FII inflows into India likely to continue in 2027", "FPIs turn net sellers after 16 sessions, offload equities worth Rs 1,096 crore", "Samsung Electronics Stocks Edge Lower as Foreign Funds Sell 960 Billion Won", "Foreign investors offload Tk85cr Marico shares in six months", "RBI allows NRIs and OCIs to invest in FPI-permitted debt instruments without limit", "Foreign investors return to India after two years: Factors behind the move"].map((t) => { const x = W.read(t); return x ? x.dir + (x.cause ? "c" : "") : "-"; }).join(),
          when: [W.news([N("FPIs turn net sellers amid fears", "2026-12-21T11:00:00+00:00")], day, -1).length, W.news([N("FPIs turn net sellers amid fears", "2026-12-20T11:00:00+00:00")], day, -1).length, W.news([N("FPIs turn net sellers amid fears", "2026-12-21T11:00:00+00:00")], day, 1).length, W.news([N("Record FPI inflows in November", "2026-12-05T05:00:00+00:00")], { month: "2026-11" }, 1).length, W.news([N("Record FPI inflows in November", "2026-12-05T05:00:00+00:00")], { month: "2026-12" }, 1).length],
          none: ictWhy.html(day, { s, sign: -1, moves: [], deals: { net: 0, top: [] }, ipos: [], news: [] }).includes("No clear reason found"),
        };
      });
      const want = { split: [-7575, "Shares", "Mutual fund units", -668, -97], mv: ["Same way", "Opposite way", "Normal move", null], night: "rose from 100.00% to 103.00%", deals: [-500, 1, true], small: false, read: "-1,-1c,1,-,-,-,-,-1,-,-,-,1", when: [1, 0, 0, 1, 0], none: true };
      Object.keys(want).forEach((k) => check(JSON.stringify(r[k]) === JSON.stringify(want[k]), `${k}: ${JSON.stringify(r[k])}`));
    }
    const seen = async (id) => { await p.waitForFunction((i) => document.querySelector(`#${i} .wy-parts`), id, { timeout: 60000 }); return p.locator("#" + id).innerText(); };
    const shot = async (id, n) => { if (process.env.SHOT) await p.locator("#" + id).screenshot({ path: `${process.env.SHOT}/why-${n}-${width}.png` }); };
    await shot("why-d", "latest");
    await p.selectOption("#why-d select", "2026-12-22"); let t = await seen("why-d"); await shot("why-d", "22dec");
    check(/went out/.test(t) && /Adani Enterprises/.test(t) && /big deals/.test(t) && /tariff fears/.test(t) && !/KOSPI/.test(t) && /most of the trades were on 21 Dec 2026/.test(t), `${width}: 22 December names the big sale, the headline and the trade day`);
    await p.selectOption("#why-d select", "2026-12-09"); t = await seen("why-d"); await shot("why-d", "09dec"); check(/10,230/.test(t) && /What else moved/.test(t), `${width}: 9 December shows the 8 December headline and the market moves`);
    await p.click('#why-d [data-wy="1"]'); await seen("why-d"); check(await p.evaluate(() => document.querySelector("#why-d select").value === "2026-12-08" && document.activeElement.dataset.wy === "1"), `${width}: the arrow steps one day back and keeps the focus`);
    await p.click('#fpiview [data-v="m"]'); await p.selectOption("#why-m select", "2026-11"); t = await seen("why-m"); await shot("why-m", "nov"); check(/came in/.test(t) && /lead record \$16 billion/.test(t), `${width}: November shows its own headline`);
    await p.selectOption("#why-m select", "2024-10"); t = await seen("why-m"); await shot("why-m", "oct24"); check(/No clear reason found/.test(t), `${width}: an old month says no clear reason`);
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: no sideways scroll`);
    await p.evaluate(() => { setTab("overview"); scrollTo(0, 0); }); await p.waitForSelector("#ov-why", { timeout: 60000 }); await shot("ov-chart-card", "home"); await p.click("#ov-why"); await p.waitForFunction(() => state.tab === "flows"); check(true, `${width}: the home line opens the box`);
    check(!errs.length, `${width}: no script errors ${errs.join("; ").slice(0, 300)}`); await ctx.close();
  }
  { // The other tabs' big files are held back: Flows must not wait for them, and they must still arrive.
    const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: "block" }); await routeDb(ctx);
    let free; const gate = new Promise((ok) => { free = ok; });
    await ctx.route(/\/stories\?select=id|shareholdings|dataset=eq\.extra&limit=50/, async (r) => { await gate; await r.fallback(); });
    await ctx.addInitScript(() => { const f = window.fetch; window.__early = []; window.fetch = (u, o) => { if (/\/stories\?select=id|shareholdings|dataset=eq\.extra&limit=50/.test(u) && !document.querySelector("#why-d .wy-parts")) window.__early.push(String(u)); return f(u, o); }; });
    const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(base + "/?tab=flows"); const ok = await p.waitForSelector("#why-d .wy-parts", { timeout: 30000 }).then(() => true, () => false);
    check(ok && await p.evaluate(() => /FPI net, /.test($("tab-flows").innerText) && !state.eventsLoaded), "Flows and the Why box draw before any story has arrived");
    check(await p.evaluate(() => window.__fx > 60), "the exchange rate is there from the first drawing");
    const early = await p.evaluate(() => window.__early); check(!early.length, "no big file is asked for before the box is drawn " + early.join().slice(0, 200));
    free(); await p.evaluate(() => setTab("feed"));
    check(await p.waitForFunction(() => state.eventsAll && state.holdReady && document.querySelector("#feed .card, #feed article, #feed li, #feed .row"), null, { timeout: 90000 }).then(() => true, () => false), "stories and holdings still load afterwards, and Deals shows them");
    check(!errs.length, "no script errors " + errs.join("; ").slice(0, 300)); await ctx.close();
  }
  await b.close(); srv.close(); console.log(fails.length ? fails.length + " failed" : "all passed"); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
