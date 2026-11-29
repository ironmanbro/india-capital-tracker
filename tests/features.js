// New workflow tools: FII/DII cushion, GIFT City tracker, tear sheet, FDI cap lookup, before/after cards, sector heatmap.
// Data comes from the deployed Worker (the local static server has no /sb/* route).
const { chromium } = require("playwright");
const { serve } = require("./lib");
const WORKER = "https://india-capital-tracker.ironmanbro.workers.dev/sb/";
const fails = []; const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fails.push(msg); };
const only = process.argv[2] || "";
async function open(browser, base, path, wait) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 1000 } });
  await ctx.addInitScript(() => localStorage.setItem("ict-opener-last", String(Date.now())));
  await ctx.route(/\/sb\//, async (r) => { try { await r.fulfill({ response: await r.fetch({ url: WORKER + r.request().url().replace(/^https?:\/\/[^/]+\/sb\//, "") }) }); } catch { await r.abort(); } });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && /^(Error|TypeError|ReferenceError)/.test(m.text())) errs.push(m.text().slice(0, 140)); });
  await p.goto(base + path); await p.waitForFunction(() => typeof state !== "undefined" && state.urlReady, null, { timeout: 90000 });
  if (wait) await p.waitForFunction(wait, null, { timeout: 90000 }); return { ctx, p, errs };
}
const T = {
  async cushion(browser, base) {
    const { ctx, p, errs } = await open(browser, base, "/?tab=markets", () => [...document.querySelectorAll("#mk-body .ftile .l")].some((l) => l.textContent === "Days foreign investors sold"));
    const exp = await p.evaluate(() => {
      const rows = mk.data.fii_dii.map((r) => r.data || r), by = new Map();
      rows.forEach((r) => { const e = by.get(r.date) || { v: 0, dii: 0 }; e[/^dii$/i.test(r.category) ? "dii" : "v"] = mkNum(r.netValue) || 0; by.set(r.date, e); });
      const d = [...by].sort((a, b) => Date.parse(String(a[0]).replace(/-/g, " ") + " UTC") - Date.parse(String(b[0]).replace(/-/g, " ") + " UTC")).slice(-30).map(([, e]) => e), sell = d.filter((e) => e.v < 0);
      const sold = sell.reduce((a, e) => a - e.v, 0), got = sell.reduce((a, e) => a + e.dii, 0), pct = sell.length ? Math.round(got / sold * 100) : null; return { days: d.length, sell: sell.length, full: sell.filter((e) => e.dii >= -e.v).length, pct, label: pct == null ? "–" : got <= 0 ? "None" : pct > 300 ? "Over 300%" : pct + "%" };
    });
    const tiles = await p.evaluate(() => { const box = [...document.querySelectorAll("#mk-body .ftiles")].find((b) => /Days foreign investors sold/.test(b.textContent)); return { t: [...box.querySelectorAll(".ftile .n")].map((x) => x.textContent.trim()), sub: box.querySelector(".ftile .s").textContent }; });
    check(tiles.t[0] === `${exp.sell} of ${exp.days}`, `selling days ${tiles.t[0]} equals recomputed ${exp.sell} of ${exp.days}`);
    check(tiles.t[1] === exp.label, `domestic cover "${tiles.t[1]}" equals recomputed "${exp.label}"`);
    check(new RegExp(`^${exp.full} fully absorbed`).test(tiles.sub), "fully absorbed count matches");
    check(await p.evaluate(() => { const box = [...document.querySelectorAll("#mk-body .ftiles")].find((b) => /Days foreign investors sold/.test(b.textContent)); return box.parentElement.querySelectorAll("table.ftable tbody tr").length === 10; }), "table shows the last 10 days");
    check(!errs.length, "no script errors on Markets"); if (process.env.SHOT) { await p.evaluate(() => { const b = [...document.querySelectorAll("#mk-body .ftiles")].find((x) => /Days foreign investors sold/.test(x.textContent)); b.closest("details")?.setAttribute("open", ""); b.scrollIntoView({ block: "center" }); }); await p.waitForTimeout(600); await p.screenshot({ path: process.env.SHOT + "/cushion.png" }); }
    await ctx.close();
  },
  async gift(browser, base) {
    const { ctx, p, errs } = await open(browser, base, "/?tab=gift", () => document.querySelectorAll("#gift-hub .ftile").length === 4 && !!document.querySelector("#gift-hub-chart svg"));
    const r = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll("#gift-hub .ftile .n")].map((x) => x.textContent.trim()), byType = (list) => (dir.types || []).filter((x) => x.category === "Fund Management" && list.includes(x.sub_category)).reduce((a, x) => a + x.n, 0);
      const d30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
      return { tiles, fme: nfmt(byType(GIFT_FME)), aif: nfmt(byType(GIFT_AIF)), new30: nfmt(giftHub.rows.filter((x) => x.reg_date >= d30).length), rows: document.querySelectorAll("#gift-hub table.ftable tbody tr").length, bars: document.querySelectorAll("#gift-hub-chart svg rect").length };
    });
    check(r.tiles[0] === r.fme, `FME tile ${r.tiles[0]} equals the type-count view ${r.fme}`);
    check(r.tiles[1] === r.aif, `AIF tile ${r.tiles[1]} equals the type-count view ${r.aif}`);
    check(r.tiles[2] === r.new30, `last-30-days tile ${r.tiles[2]} equals recount ${r.new30}`);
    check(r.rows === 15, "newest-registrations table has 15 rows"); check(r.bars >= 12, `monthly chart draws bars (${r.bars} shapes)`);
    check(!errs.length, "no script errors on the GIFT tab");
    if (process.env.SHOT) { await p.evaluate(() => document.getElementById("gift-hub").scrollIntoView()); await p.waitForTimeout(500); await p.screenshot({ path: process.env.SHOT + "/gift.png" }); }
    await ctx.close();
  },
};
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch();
  for (const [k, f] of Object.entries(T)) if (!only || only === k) { console.log("== " + k); await f(browser, base); }
  await browser.close(); srv.close();
  console.log(fails.length ? `${fails.length} problem(s)` : "features test passed"); process.exit(fails.length ? 1 : 0);
})();
