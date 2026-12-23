// Investor and header search on the site's real names: typos, joined or split words, word order, initials, suffixes; and no guesses beside real matches.
const { chromium } = require("playwright"), { serve, routeDb } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(); let bad = 0;
  const check = (ok, name) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) bad++; };
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, serviceWorkers: "block" }); await routeDb(ctx);
  await ctx.addInitScript(() => { localStorage.setItem("ict-member", "1"); localStorage.setItem("ict-ccy-first", "1"); localStorage.setItem("ict-opener-last", String(Date.now())); });
  const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/?tab=investors`); await p.waitForFunction(() => state.eventsAll && state.holdReady && document.querySelector("#investors .nm"), null, { timeout: 60000 }); await p.waitForTimeout(1500);
  const find = (q) => p.evaluate((q) => { const i = document.getElementById("iq"); i.value = q; const t = performance.now(); i.dispatchEvent(new Event("input")); return { ms: Math.round(performance.now() - t), sum: document.getElementById("isum").textContent, top: [...document.querySelectorAll("#investors .nm")].slice(0, 5).map((a) => a.textContent) }; }, q);
  for (const [q, want, at = 1] of [["blackrock", /^blackrock$/i], ["Blakrock", /blackrock/i], ["black rock", /^blackrock$/i], ["temsek", /temasek/i], ["Temasek Holdings Pvt Ltd", /^temasek$/i], ["softbnak", /softbank/i], ["partners gqg", /gqg/i], ["goldmen sachs", /goldman sachs/i], ["goldman", /^goldman sachs$/i], ["government pension fund global", /norges/i], ["abu dhabi investment authority", /adia|abu dhabi investment authority/i], ["société générale", /societe generale/i], ["sequoia", /sequoia/i], ["morgan stanly", /morgan stanley/i]]) {
    const r = await find(q); check(r.top.slice(0, at).some((n) => want.test(n)), `"${q}" finds it first (${r.top.join(" | ")}) ${r.ms} ms`);
  }
  let r = await find("Blakrock"); check(/No exact match for “Blakrock”/.test(r.sum), "a typo match says it is a guess");
  r = await find("blackrock"); check(!/No exact match/.test(r.sum) && r.top.every((n) => /blackrock/i.test(n)), "a right spelling shows no guesses");
  r = await find("zzqxv"); check(!r.top.length, "nonsense finds nothing");
  r = await find("norway"); check(r.top.length > 0, "a country still works");
  r = await find(""); check(r.top.length === 5, "empty shows everyone");
  const head = (q) => p.evaluate((q) => gLocal(q).map((x) => `${x.g}: ${x.t}`), q);
  for (const [q, want] of [["temsek", /did you mean: Temasek/i], ["relianse", /Companies: did you mean: .*Reliance/i], ["temasek", /^Investors and firms: Temasek/i]]) { const h = await head(q); check(h.some((x) => want.test(x)), `header "${q}": ${h.slice(0, 4).join(" | ")}`); }
  check((await head("temasek")).every((x) => !/did you mean/.test(x)), "header: no guesses beside real matches");
  check(!errs.length, `no script errors ${errs[0] || ""}`);
  await browser.close(); srv.close(); console.log(bad ? `${bad} problem(s)` : "search test passed"); process.exit(bad ? 1 : 0);
})();
