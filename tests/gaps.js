// Habit-feature gaps: ⌘K finds circulars and jargon, and the Flows tab and the directories keep their filters in the address.
// Data comes from the deployed Worker (the local static server has no /sb/* route).
const { chromium } = require("playwright");
const { serve } = require("./lib");
const WORKER = "https://india-capital-tracker.ironmanbro.workers.dev/sb/";
const fails = []; const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fails.push(msg); };
async function open(browser, base, path) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem("ict-opener-last", String(Date.now())));
  await ctx.route(/\/sb\//, async (r) => { try { await r.fulfill({ response: await r.fetch({ url: WORKER + r.request().url().replace(/^https?:\/\/[^/]+\/sb\//, "") }) }); } catch { await r.abort(); } });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && /^Error|TypeError|ReferenceError/.test(m.text())) errs.push(m.text().slice(0, 120)); });
  await p.goto(base + path); await p.waitForFunction(() => typeof flows !== "undefined" && state.events.length > 0 && state.urlReady, null, { timeout: 90000 }); await p.waitForTimeout(1200);
  return { ctx, p, errs };
}
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch();
  // 1. ⌘K: circulars and jargon
  let { ctx, p, errs } = await open(browser, base, "/");
  const reg = await p.evaluate(() => { const r = state.events.filter((e) => e.event_type === "regulation"); return { n: r.length, title: r[Math.floor(r.length / 2)]?.title || "" }; });
  check(reg.n > 0, `${reg.n} circulars are in the loaded stories`);
  await p.keyboard.press("Control+k"); await p.waitForSelector("#cmdk:not([hidden])");
  const q = reg.title.split(/\s+/).slice(0, 4).join(" ");
  await p.fill("#cmdk-q", q); await p.waitForTimeout(250);
  const groups = await p.$$eval("#cmdk-list .cmdk-g", (g) => g.map((x) => x.textContent));
  check(groups.includes("Rules and circulars"), `searching a circular's words ("${q}") shows a Rules and circulars group`);
  check(await p.$$eval("#cmdk-list .cmdk-it", (x) => x.some((i) => /SEBI|RBI|IFSCA|MCA|CCI|DPIIT|[A-Z]{3,}/.test(i.textContent))), "a circular row shows its regulator");
  await p.fill("#cmdk-q", "FPI"); await p.waitForTimeout(250);
  check((await p.$$eval("#cmdk-list .cmdk-g", (g) => g.map((x) => x.textContent))).includes("Jargon"), "searching FPI shows a Jargon group");
  const idx = await p.$$eval("#cmdk-list .cmdk-it", (x) => x.findIndex((i) => /Foreign portfolio investor|portfolio/i.test(i.textContent) && i.querySelector("b")?.textContent.trim() === "FPI"));
  const before = await p.$eval("#cmdk-list", (l) => l.textContent.length);
  if (idx >= 0) { await p.click(`#cmdk-${idx}`); await p.waitForTimeout(200); }
  check(idx >= 0 && !(await p.$eval("#cmdk", (c) => c.hidden)) && await p.$eval("#cmdk-list", (l) => l.textContent.length) > before, "picking a jargon term opens its full definition and keeps the palette open");
  await p.fill("#cmdk-q", "zzzzqx"); await p.waitForTimeout(200);
  check(await p.$$eval("#cmdk-list .cmdk-it", (x) => x.length === 0), "a nonsense query shows no results");
  check(!errs.length, "no script errors in the palette"); await ctx.close();

  // 2. Flows filters in the address
  ({ ctx, p, errs } = await open(browser, base, "/?tab=flows&fp=30&fs=Equity&fd=state"));
  const f = await p.evaluate(() => ({ preset: $("fpreset").value, seg: flows.seg, dseg: flows.dseg, segOn: document.querySelector('#fseg [aria-pressed="true"]')?.dataset.s, tf: document.querySelector('#tfseg [aria-pressed="true"]')?.dataset.v }));
  check(f.preset === "30" && f.seg === "Equity" && f.segOn === "Equity" && f.dseg === "state", "Flows filters in the address are applied on load");
  await p.selectOption("#fpreset", "ytd"); await p.waitForTimeout(500);
  const u1 = await p.evaluate(() => location.search);
  check(/fp=ytd/.test(u1) && /fs=Equity/.test(u1) && /fd=state/.test(u1) && /tab=flows/.test(u1), `changing the period updates the address (${u1})`);
  await p.click('#fseg [data-s="Debt"]'); await p.waitForTimeout(400);
  check(/fs=Debt/.test(await p.evaluate(() => location.search)), "changing the segment updates the address");
  await p.click('#fseg [data-s="Total"]'); await p.waitForTimeout(400);
  check(!/fs=/.test(await p.evaluate(() => location.search)), "default segment is left out of the address");
  await ctx.close();
  ({ ctx, p, errs } = await open(browser, base, "/?tab=flows&fp=custom&ff=2026-01-05&ft=2026-02-20"));
  const c = await p.evaluate(() => ({ p: $("fpreset").value, f: $("ffrom").value, t: $("fto").value, txt: $("ffrom-txt").value }));
  check(c.p === "custom" && c.f === "2026-01-05" && c.t === "2026-02-20" && c.txt === "5 Jan 2026", "custom dates in the address are applied and shown in the date boxes");
  await p.goto(base + "/?tab=flows&fp=bogus&fs=nope&ff=garbage"); await p.waitForTimeout(2500);
  check(await p.evaluate(() => $("fpreset").value !== "bogus" && flows.seg === "Total"), "bad values in the address are ignored");
  check(!errs.length, "no script errors on Flows"); await ctx.close();

  // 3. Directory filters in the address
  ({ ctx, p, errs } = await open(browser, base, "/?tab=directory"));
  await p.waitForFunction(() => document.querySelectorAll("#dcountry-f option").length > 5, null, { timeout: 60000 });
  const country = await p.$eval("#dcountry-f", (s) => s.options[3].value);
  await ctx.close();
  ({ ctx, p, errs } = await open(browser, base, `/?tab=directory&dq=Capital&dk=II&dc=${encodeURIComponent(country)}`));
  await p.waitForFunction(() => document.querySelectorAll("#dcountry-f option").length > 5, null, { timeout: 60000 }); await p.waitForTimeout(1500);
  const d = await p.evaluate(() => ({ q: $("dq").value, gq: $("gq").value, k: $("dcat-f").value, c: $("dcountry-f").value }));
  check(d.q === "Capital" && d.gq === "Capital" && d.k === "II" && d.c === country, `directory filters in the address are applied (search, category II, ${country})`);
  await p.evaluate(() => { const g = $("gq"); g.value = "Alpha"; g.dispatchEvent(new Event("input", { bubbles: true })); }); await p.waitForTimeout(1500);   // the header search drives the directory search
  const u3 = await p.evaluate(() => location.search);
  check(/dq=Alpha/.test(u3) && /dk=II/.test(u3) && /dc=/.test(u3), `typing in the directory search updates the address (${u3})`);
  check(!errs.length, "no script errors in the directory"); await ctx.close();
  await browser.close(); srv.close();
  console.log(fails.length ? `${fails.length} problem(s)` : "gaps test passed"); process.exit(fails.length ? 1 : 0);
})();
