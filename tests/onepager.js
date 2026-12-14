// What changed, Why call now, the family list and the owner's checked mark, on made-up TEST data.
const { chromium } = require("playwright"), { serve, routeDb } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(), shots = process.argv[2]; let bad = 0;
  const check = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } }); await routeDb(ctx);
  await ctx.addInitScript(() => localStorage.setItem("ict-member", "1"));
  const p = await ctx.newPage(), errors = [], patches = []; p.on("pageerror", (e) => errors.push(e.message));
  await ctx.route(/rest\/v1\/investor_briefs/, (r) => { if (r.request().method() === "PATCH") patches.push(r.request().postDataJSON()); r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } }); });
  await p.goto(base + "/"); await p.waitForFunction(() => window.state && state.holdReady || typeof state !== "undefined" && state.holdReady, null, { timeout: 30000 });
  await p.addScriptTag({ url: "/investor-profile.js" }); await p.addScriptTag({ url: "/research-brief.js" });
  const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const got = await p.evaluate(([old, now]) => {
    const h = (company, holder, period_end, pct) => ({ company, holder, period_end, pct, symbol: "", category: "FPI", source: "xbrl" });
    state.holdings = [h("Alpha Limited", "Test Fund", old, 2), h("Alpha Limited", "Test Fund", now, 3), h("Beta Limited", "Test Fund", old, 1.5), h("Beta Limited", "Other Holder", now, 5), h("Gamma Limited", "Test Fund", now, 4)];
    const x = ictInvestor.profile(invKey("Test Fund")), page = document.createElement("div"); page.innerHTML = ictInvestor.html(x, null, null);
    return { changes: x.changes.map((c) => [c.company, c.was, c.now].join()).sort(), why: (page.querySelector(".ts-why") || {}).textContent || "", text: page.textContent };
  }, [day(120), day(20)]);
  check(got.changes.join("|") === "Alpha,2,3|Beta,1.5," || got.changes.join("|") === "Alpha Limited,2,3|Beta Limited,1.5,", "a bigger stake and a dropped name are listed; a single filing is not " + got.changes.join("|"));
  check(/Stake up in Alpha/.test(got.why), "why call now names the bigger stake: " + got.why);
  check(/may only be under 1%/.test(got.text) && !/sold/i.test(got.text), "a dropped name is never called a sale");
  const f = { value: "TEST fact", url: "https://example.com/a", as_of: day(5) };
  await p.evaluate(([f, day0]) => {
    auth.admin = true; auth.session = { access_token: "t", expires_at: 4e9, user: {} };
    window.TEST = { holder_key: "test fund", name: "Test Fund", researched_at: day0, checked: [], brief: { basics: { founded: f }, news: [f], related: [{ name: "Test Holdco", grade: "reported", ...f }, { name: "Test AIF", grade: "confirmed", ...f }] } };
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/tearsheet.css"; document.head.appendChild(l);
    document.body.classList.add("tear-on"); document.body.insertAdjacentHTML("beforeend", '<div id="tear"><div class="ts-wrap"><article class="ts">' + ictBrief.html(TEST, null) + "</article></div></div>");
  }, [f, day(0)]);
  check(await p.locator(".ts-why").textContent().then((t) => t.includes("TEST fact")), "a brief with recent news says why to call");
  check((await p.locator(".ts-tree li").count()) === 2, "related entities show as a family");
  await p.locator("button.ts-chk").first().click(); await p.waitForTimeout(500);
  check(patches.length === 1 && patches[0].checked.length === 1 && (await p.locator('button.ts-chk[aria-pressed="true"]').count()) > 0, "marking a fact saves it");
  const member = await p.evaluate(() => { auth.admin = false; const d = document.createElement("div"); d.innerHTML = ictBrief.html(TEST, null); return { buttons: d.querySelectorAll("button").length, ok: d.querySelectorAll(".ts-ok").length }; });
  check(member.buttons === 0 && member.ok > 0, "members see the mark but cannot change it");
  if (shots) for (const w of [1200, 390]) { await p.setViewportSize({ width: w, height: 900 }); await p.screenshot({ path: shots + "/family-" + w + ".png" }); }
  check(!errors.length, "no page errors " + errors.join(" "));
  await browser.close(); srv.close(); console.log(bad ? bad + " problem(s)" : "one-pager test passed"); process.exit(bad ? 1 : 0);
})();
