// A visitor sees Today only; every other tab and tear sheet shows the login screen. A signed-in browser does not.
const { chromium } = require("playwright");
const { serve, routeDb } = require("./lib");
// The site may be running with the lock off (LOGIN_REQUIRED = false). The test always checks it switched on, so it still works when it is needed.
const lockOn = (ctx) => ctx.route((u) => u.hostname === "127.0.0.1", async (r) => {
  if (r.request().resourceType() !== "document") return r.fallback();
  const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace("const LOGIN_REQUIRED = false", "const LOGIN_REQUIRED = true") });
});
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(); let bad = 0;
  const check = (ok, name) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) bad++; };
  for (const [url, member, locked] of [["/", false, false], ["/?tab=flows", false, true], ["/?tab=onepager", false, true], ["/investors/blackstone", false, true], ["/?tab=flows", true, false]]) {
    const ctx = await browser.newContext(); await routeDb(ctx); await lockOn(ctx);
    if (member) await ctx.addInitScript(() => localStorage.setItem("ict-member", "1"));
    const p = await ctx.newPage(); await p.goto(base + url); await p.waitForTimeout(6000);
    const r = await p.evaluate(() => ({ gate: !!document.getElementById("gate"), tab: state.tab, sheet: document.body.classList.contains("tear-on") }));
    check(r.gate === locked && !r.sheet && (!locked || r.tab === "overview"), `${url} ${member ? "signed in" : "visitor"}: ${locked ? "locked" : "open"}`);
    await ctx.close();
  }
  // A signed-in user who is not the owner: asks through request_research, sees their own list, never the owner's tables.
  const ctx = await browser.newContext(), asked = []; await lockOn(ctx);
  await ctx.addInitScript(() => localStorage.setItem("ict-member", "1"));
  await ctx.route(/rest\/v1\/.*(research|investor_briefs)/, (r) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    asked.push({ url: r.request().url(), body: r.request().postData(), auth: r.request().headers().authorization });
    r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: /request_research/.test(r.request().url()) ? '"Queued. It appears here when ready."' : '[{"name":"Member Fund","slug":"member-fund","holder_key":"member fund","status":"queued"}]' });
  });
  const p = await ctx.newPage(); await p.goto(base + "/?tab=onepager"); await p.waitForTimeout(6000);
  await p.evaluate(() => { window.Clerk = { session: { getToken: async () => "member-token" }, user: { primaryEmailAddress: { emailAddress: "m@x.test" } } }; researchUi(); });
  await p.waitForSelector("#rq:not([hidden]) button");
  await p.fill("#iq", "Member Fund"); await p.click("#rq button"); await p.waitForTimeout(1500);
  const sent = asked.find((a) => /request_research/.test(a.url));
  check(sent && JSON.parse(sent.body).p_name === "Member Fund" && JSON.parse(sent.body).p_email === "m@x.test" && sent.auth === "Bearer member-token", "member request goes to request_research with their token");
  check(/Queued/.test(await p.textContent("#rq-msg")) && /Member Fund/.test(await p.textContent("#op-list")) && /Researching/.test(await p.textContent("#op-list")), "member sees the message and their own list");
  check(asked.every((a) => /\/rpc\//.test(a.url)), "member never reads the owner tables");
  await ctx.close();
  // A direct link or refresh: sign-in finishes after the data, and the saved brief must still appear.
  // The sign-in screen is always dark: every word on it must be readable in both page themes.
  const g = await browser.newContext(); await routeDb(g); await lockOn(g); const gp = await g.newPage(); await gp.goto(base + "/?tab=flows"); await gp.waitForSelector("#gate");
  for (const theme of ["light", "dark"]) {
    const dim = await gp.evaluate((t) => {
      document.documentElement.dataset.theme = t;
      const lum = (c) => c.match(/[\d.]+/g).slice(0, 3).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
      return [...document.querySelectorAll("#gate *:not(.gate-go)")].filter((e) => !e.closest(".gate-clerk") && e.getAttribute("aria-pressed") !== "true").filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
        .filter((e) => (lum(getComputedStyle(e).color) + 0.05) / (lum("rgb(5,8,13)") + 0.05) < 4.5).map((e) => e.textContent.trim().slice(0, 30));
    }, theme);
    check(!dim.length, "sign-in screen is readable in the " + theme + " theme " + JSON.stringify(dim.slice(0, 8)));
  }
  await g.close();
  const late = await browser.newContext(); await routeDb(late); await lockOn(late);
  await late.addInitScript(() => { localStorage.setItem("ict-member", "1"); localStorage.setItem("ict-owner-signin", "1"); });
  await late.route("**/owner-auth.js", (r) => r.fulfill({ contentType: "text/javascript", body: 'window.ictSignIn=function(){};window.ictSession=new Promise(function(ok){setTimeout(function(){window.Clerk={session:{getToken:async function(){return "t"}}};ok()},8000)});' }));
  await late.route(/rest\/v1\/rpc\/investor_brief/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: '{"name":"Member Fund","slug":"member-fund","holder_key":"member fund","status":"done","researched_at":"2026-12-13","brief":{"basics":{"founded":{"value":"2011","as_of":"2026-02-28","url":"https://example.com"}},"leadership":[{"name":"A Person","value":"Partner","url":"https://example.com"}]}}' }));
  const q = await late.newPage(); await q.goto(base + "/investors/member-fund");
  check(await q.waitForSelector(".ts-brief", { timeout: 20000 }).then(() => true, () => false), "direct link shows the brief once sign-in finishes");
  // The tear sheet stays dark in both page themes: every word on it must stay readable.
  for (const theme of ["light", "dark"]) {
    const dim = await q.evaluate((t) => {
      document.documentElement.dataset.theme = t;
      const lum = (c) => c.match(/[\d.]+/g).slice(0, 3).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
      return [...document.querySelectorAll("#tear .ts *")].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length)
        .filter((e) => (lum(getComputedStyle(e).color) + 0.05) / (lum("rgb(7,8,11)") + 0.05) < 4.5).map((e) => e.tagName + " " + e.textContent.trim().slice(0, 30));
    }, theme);
    check(!dim.length, "tear sheet text is readable in the " + theme + " theme " + JSON.stringify(dim.slice(0, 8)));
  }
  await late.close();
  await browser.close(); srv.close(); console.log(bad ? `${bad} problem(s)` : "gate test passed"); process.exit(bad ? 1 : 0);
})();
