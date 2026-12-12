// A visitor sees Today only; every other tab and tear sheet shows the login screen. A signed-in browser does not.
const { chromium } = require("playwright");
const { serve, routeDb } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(); let bad = 0;
  const check = (ok, name) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) bad++; };
  for (const [url, member, locked] of [["/", false, false], ["/?tab=flows", false, true], ["/?tab=onepager", false, true], ["/investors/blackstone", false, true], ["/?tab=flows", true, false]]) {
    const ctx = await browser.newContext(); await routeDb(ctx);
    if (member) await ctx.addInitScript(() => localStorage.setItem("ict-member", "1"));
    const p = await ctx.newPage(); await p.goto(base + url); await p.waitForTimeout(6000);
    const r = await p.evaluate(() => ({ gate: !!document.getElementById("gate"), tab: state.tab, sheet: document.body.classList.contains("tear-on") }));
    check(r.gate === locked && !r.sheet && (!locked || r.tab === "overview"), `${url} ${member ? "signed in" : "visitor"}: ${locked ? "locked" : "open"}`);
    await ctx.close();
  }
  await browser.close(); srv.close(); console.log(bad ? `${bad} problem(s)` : "gate test passed"); process.exit(bad ? 1 : 0);
})();
