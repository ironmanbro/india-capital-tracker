// A visitor opens Home, three other pages and any direct link; then the login screen. After signing in, one short form.
const { chromium } = require("playwright");
const { serve, routeDb } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(), shots = process.argv[2]; let bad = 0;
  const check = (ok, name) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) bad++; };
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const visitor = async (seen, size) => { const c = await browser.newContext({ viewport: size || { width: 1200, height: 900 }, serviceWorkers: "block" }); await routeDb(c, { visitor: true }); await c.addInitScript((s) => { localStorage.setItem("ict-ccy-first", "1"); localStorage.setItem("ict-opener-last", String(Date.now())); if (s && !sessionStorage.getItem("t")) { sessionStorage.setItem("t", "1"); localStorage.setItem("ict-free", s); } }, seen ? JSON.stringify(seen) : ""); return c; };
  const now = (p) => p.evaluate(() => ({ gate: document.querySelector("#gate-t")?.textContent || "", tab: state.tab, sheet: document.body.classList.contains("tear-on"), left: document.getElementById("free-left")?.textContent || "", free: freePages() }));
  const start = async (c, url) => { const p = await c.newPage(); await p.goto(base + url); await p.waitForFunction(() => typeof state !== "undefined" && state.urlReady && state.holdReady && state.eventsAll, null, { timeout: 90000 }); await p.waitForTimeout(800); return p; };
  const go = async (p, t) => { await p.evaluate((t) => t.startsWith("/") ? openTearSheet(t.split("/").pop(), { slug: true, push: true }) : setTab(t), t); await p.waitForTimeout(700); return now(p); };
  // Home is free and never counted; three different pages open, the fourth asks for a sign-in; an opened page stays open.
  let c = await visitor(), p1 = await start(c, "/"), r = await now(p1);
  check(!r.gate && !r.free.length && !r.left, "home is open and not counted");
  r = await go(p1, "flows"); check(!r.gate && r.tab === "flows" && /2 free pages left/.test(r.left), "page 1 opens:" + r.left);
  r = await go(p1, "flows"); check(r.free.length === 1, "the same page counts once");
  r = await go(p1, "/investors/blackstone"); check(!r.gate && r.sheet && /1 free page left/.test(r.left), "page 2, a one-pager, opens:" + r.left);
  await p1.evaluate(() => ictInvestor.close()); await p1.waitForTimeout(300);
  r = await go(p1, "country"); check(!r.gate && r.tab === "country", "page 3 opens:" + r.left);
  r = await go(p1, "sector"); check(/3 free pages/.test(r.gate) && r.tab === "overview", "page 4 asks to sign in: " + r.gate);
  await p1.waitForTimeout(6000); check(await p1.evaluate(() => { const g = document.querySelector("#gate .gate-go"), f = document.querySelector("#gate .gate-clerk"); return g.offsetHeight > 0 || f.offsetHeight > 60; }), "there is always a way to sign in on the wall");
  if (shots) await p1.screenshot({ path: shots + "/wall-1200.png" });
  await p1.click(".gate-x"); r = await go(p1, "flows"); check(!r.gate && r.tab === "flows", "a page opened before still opens");
  r = await go(p1, "/investors/temasek"); check(!!r.gate && !r.sheet, "a new one-pager asks to sign in"); await c.close();
  // Addresses opened directly always work, even with the free pages used up.
  const used = ["flows", "country", "sector"];
  for (const u of ["/investors/kedaara", "/?tab=markets"]) { c = await visitor(used); p1 = await start(c, u); await p1.waitForTimeout(2500); r = await now(p1); check(!r.gate && (r.sheet || r.tab === "markets"), `a shared link opens: ${u}`);
    if (r.sheet) {   // following and saving a PDF need an account; reading does not
      await p1.evaluate(() => { window.printed = 0; window.print = () => window.printed++; });
      await p1.waitForSelector("#ts-follow [data-fl]"); await p1.click("#ts-follow [data-fl]"); r = await now(p1); check(/follow/.test(r.gate) && !await p1.evaluate(() => localStorage.getItem("ict-follow")), "Follow asks to sign in: " + r.gate); await p1.click(".gate-x");
      await p1.click("#ts-print"); r = await now(p1); check(/PDF/.test(r.gate) && !await p1.evaluate(() => window.printed), "PDF asks to sign in: " + r.gate); await p1.click(".gate-x"); check((await now(p1)).sheet, "closing it goes back to the page");
    } await c.close(); }
  // After the first sign-in: name, firm and role are needed, the contact tick is not and starts empty.
  const FAKE = 'window.Clerk={load:function(){return Promise.resolve()},user:{id:"u1",fullName:"Test Person",primaryEmailAddress:{emailAddress:"t@x.test"}},session:{getToken:function(){return Promise.resolve("tok")}},signOut:function(){return Promise.resolve()}};';
  for (const w of [1200, 375]) for (const down of [false, true]) {
    if (down && w === 375) continue;
    c = await visitor(used, { width: w, height: 900 }); await c.addInitScript(() => localStorage.setItem("ict-owner-signin", "1")); let saved = null;
    await c.route("https://clerk.indiancapitaltracker.com/**", (r) => r.fulfill({ contentType: "text/javascript", headers: cors, body: /clerk-js/.test(r.request().url()) ? FAKE : "" }));
    await c.route(/rest\/v1\/rpc\/(my_profile|save_profile|is_admin)/, (r) => { const u = r.request().url(); if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); if (/save_profile/.test(u)) { saved = r.request().postDataJSON(); return r.fulfill({ status: 204, headers: cors }); }
      r.fulfill({ status: down && /my_profile/.test(u) ? 404 : 200, headers: cors, contentType: "application/json", body: /is_admin/.test(u) ? "false" : down ? '{"message":"missing"}' : saved ? JSON.stringify({ name: saved.p_name, firm: saved.p_firm, kind: saved.p_kind, role: saved.p_role, may_contact: saved.p_contact }) : "null" }); });
    p1 = await start(c, "/");
    if (down) { await p1.waitForTimeout(3000); check(!await p1.$("#gate") && (await go(p1, "odi")).tab === "odi", "if the details question fails, the member still gets in"); await c.close(); continue; }
    await p1.waitForSelector("#me-firm", { timeout: 20000 }); check(!await p1.isChecked("#me-contact") && await p1.inputValue("#me-name") === "Test Person", `${w}: the contact box starts empty`);
    await p1.click(".me .gate-go"); await p1.waitForTimeout(300); check(saved === null, `${w}: it cannot be saved without firm and role`);
    if (shots) await p1.screenshot({ path: `${shots}/details-${w}.png` });
    check(await p1.evaluate(() => document.querySelector("#gate").scrollWidth <= innerWidth), `${w}: the form fits`);
    await p1.fill("#me-firm", "Test & <b>Firm</b>"); await p1.selectOption("#me-kind", "Law or tax firm"); await p1.fill("#me-role", "Partner"); await p1.click(".me .gate-go"); await p1.waitForSelector("#gate", { state: "detached" });
    check(saved && saved.p_contact === false && saved.p_firm === "Test & <b>Firm</b>" && saved.p_role === "Partner", `${w}: saved without contact permission`);
    r = await go(p1, "odi"); check(!r.gate && r.tab === "odi" && !r.left, `${w}: a member opens every page`);
    if (w === 1200) { await p1.click("text=My details"); await p1.waitForSelector("#me-firm"); check(await p1.inputValue("#me-firm") === "Test & <b>Firm</b>", "My details shows what was saved"); await p1.check("#me-contact"); await p1.click(".me .gate-go"); await p1.waitForSelector("#gate", { state: "detached" }); check(saved.p_contact === true, "contact permission can be changed later"); }
    await c.close();
  }
  c = await visitor(used, { width: 375, height: 812 }); p1 = await start(c, "/"); await go(p1, "odi"); if (shots) await p1.screenshot({ path: shots + "/wall-375.png" }); await c.close();
  // A signed-in user who is not the owner: asks through request_research, sees their own list, never the owner's tables.
  const ctx = await browser.newContext(), asked = [];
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
  const g = await visitor(used), gp = await start(g, "/"); await go(gp, "odi"); await gp.waitForSelector("#gate");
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
  const late = await browser.newContext(); await routeDb(late);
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
