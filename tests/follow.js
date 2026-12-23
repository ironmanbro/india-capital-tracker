// Following (site/follow.js) on fixed stories: follow, reload, a new story counted, seen, unfollow, two tabs, blocked, full and corrupted storage.
const { chromium } = require("playwright"), { serve, routeDb } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(); let bad = 0;
  const check = (ok, name) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) bad++; };
  const day = (n) => new Date(Date.now() - n * 864e5).toISOString();
  const story = (id, o) => ({ id, source: "news", source_name: "Test Wire", url: `https://example.com/${id}`, title: `Zz Alpha story ${id}`, summary: "", published_at: day(5), fetched_at: day(5), event_type: "entry", event_types: ["entry"], investor: "Zz Alpha", investor_country: "Norway", target: "Qq Foods", parties: [{ name: "Zz Alpha", role: "investor" }], deal_stage: "completed", flow_kind: "capital", reports: 1, amount_usd_m: 100, ...o });
  let stories, offline = false;
  const reset = () => { stories = [story(1), story(2), story(3, { investor: "Zz Other", investor_country: "Japan", target: "Qq Steel", parties: [{ name: "Zz Other", role: "investor" }] })]; };
  async function visit(init, width = 1366) {
    const ctx = await browser.newContext({ viewport: { width, height: 860 }, serviceWorkers: "block", colorScheme: width < 700 ? "light" : "dark" }); await routeDb(ctx);
    await ctx.route(/\/stories\?/, (r) => offline ? r.abort() : r.fulfill({ json: stories, headers: { "access-control-allow-origin": "*" } }));
    await ctx.route(/\/shareholdings\?/, (r) => r.fulfill({ json: [], headers: { "access-control-allow-origin": "*" } }));
    await ctx.addInitScript(() => { try { localStorage.setItem("ict-member", "1"); localStorage.setItem("ict-ccy-first", "1"); localStorage.setItem("ict-opener-last", String(Date.now())); } catch {} });
    if (init) await ctx.addInitScript(init);
    return ctx;
  }
  const errs = [];
  async function open(ctx, path, sel) { const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); await p.goto(base + path); if (sel) await p.waitForSelector(sel, { timeout: 45000 }); return p; }
  const loaded = (p) => p.waitForFunction(() => state.eventsAll && state.holdReady, null, { timeout: 45000 });
  const NOR = "/?tab=country&c=norway", BTN = "#cty-follow [data-fl]";
  const card = async (p) => { await loaded(p); await p.waitForFunction(() => window.ictFollow || localStorage.getItem("ict-follow") === null, null, { timeout: 15000 }); await p.waitForTimeout(1500); return p.evaluate(() => { const b = document.getElementById("ov-follow"); return { hidden: b.hidden, t: b.innerText.replace(/\s+/g, " ") }; }); };
  const shot = (p, n) => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/${n}.png` });

  for (const width of [1366, 375]) {
    reset(); const ctx = await visit(null, width), w = width < 700 ? "phone" : "laptop";
    let p = await open(ctx, "/"); await loaded(p); await p.waitForTimeout(500);
    check(await p.evaluate(() => document.getElementById("ov-follow").hidden && !window.ictFollow), `${w}: nothing followed: no section, and its code is not loaded`); await p.close();
    p = await open(ctx, NOR, BTN); await loaded(p);
    check(await p.getAttribute(BTN, "aria-pressed") === "false" && /Follow Norway/.test(await p.textContent(BTN)), `${w}: the button names the country`);
    await p.click(BTN);
    check(await p.getAttribute(BTN, "aria-pressed") === "true" && /Following Norway.*this device/.test(await p.textContent("#cty-follow [role=status]")), `${w}: following is announced, and where it is kept`);
    const g = await p.evaluate((s) => ({ h: document.querySelector(s).offsetHeight, wide: document.documentElement.scrollWidth > innerWidth }), BTN);
    check(!g.wide && (width > 700 || g.h >= 44), `${w}: fits, button ${g.h}px high`); await shot(p, `country-${w}`);
    await p.reload(); await p.waitForSelector(BTN); check(await p.getAttribute(BTN, "aria-pressed") === "true", `${w}: still followed after a reload`); await p.close();
    p = await open(ctx, "/investors/zz-alpha", "#ts-follow [data-fl]"); await loaded(p); await p.click("#ts-follow [data-fl]"); await shot(p, `investor-${w}`);
    check(await p.getAttribute("#ts-follow [data-fl]", "aria-pressed") === "true", `${w}: an investor can be followed from the one-pager (${await p.innerText("#ts-follow")})`); await p.close();

    // 4 was collected 2 days ago but published only now, 5 is an old story that gained this country later, 6 is new but about others.
    stories.push(story(4, { fetched_at: day(6), published_at: day(9) }), story(5, { fetched_at: day(60), published_at: day(60) }), story(6, { investor: "Zz Other", investor_country: "Japan", parties: [{ name: "Zz Other", role: "investor" }] }));
    p = await open(ctx, "/"); let c = await card(p);
    check(!c.hidden && (c.t.match(/1 new/gi) || []).length === 2, `${w}: one new story each for Norway and Zz Alpha, by when the site first showed it (${c.t})`);
    if (process.env.SHOT) { await p.locator("#ov-follow").scrollIntoViewIfNeeded(); await shot(p, `today-${w}`); }
    await p.reload(); c = await card(p); check((c.t.match(/1 new/gi) || []).length === 2, `${w}: seeing the count does not reset it`);
    await p.click('#ov-follow [data-flc="Norway"]'); await p.waitForSelector("#cty-follow .fl-new li");
    check(/1 new since you last looked/.test(await p.innerText("#cty-follow .fl-new")) && /story 4/.test(await p.innerText("#cty-follow .fl-new")), `${w}: the country page lists the new story`); await shot(p, `country-new-${w}`);
    await p.close(); p = await open(ctx, "/"); c = await card(p);
    check((c.t.match(/1 new/gi) || []).length === 1 && /Nothing new/.test(c.t), `${w}: Norway is seen, Zz Alpha is still new`);
    await p.click('#ov-follow a[href^="#firm/"]'); await p.waitForSelector("#firm-follow .fl-new li"); check(true, `${w}: the firm profile lists it too`); await p.close();

    const a = await open(ctx, NOR, BTN), b = await open(ctx, NOR, BTN); await loaded(a); await loaded(b);
    await a.click(BTN); await b.waitForFunction((s) => document.querySelector(s).getAttribute("aria-pressed") === "false", BTN, { timeout: 8000 });
    check(await b.evaluate(() => JSON.parse(localStorage.getItem("ict-follow")).length) === 1, `${w}: unfollowing in one tab updates the other and keeps the other follow`); await a.close(); await b.close();
    p = await open(ctx, "/"); await card(p); await p.click("#ov-follow [data-flu]");
    check(await p.evaluate(() => document.getElementById("ov-follow").hidden && /Stopped following/.test(document.getElementById("sr-status").textContent)), `${w}: the last unfollow hides the section and is announced`); await ctx.close();
  }

  reset(); let ctx = await visit(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "ict-follow") throw new DOMException("full", "QuotaExceededError"); return set.call(this, k, v); }; });
  let p = await open(ctx, NOR, BTN); await loaded(p); await p.click(BTN);
  check(await p.getAttribute(BTN, "aria-pressed") === "false" && /Not saved/.test(await p.textContent("#cty-follow [role=status]")), "full storage: says it was not saved"); await ctx.close();

  ctx = await visit(() => { sessionStorage.setItem("x", "1"); window.Clerk = { user: { id: "u1" } }; Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }); });
  p = await open(ctx, "/"); await p.waitForFunction(() => state.eventsAll, null, { timeout: 45000 });
  const r = await p.evaluate(async () => { await loadScript("/follow.js"); document.getElementById("ov-follow").insertAdjacentHTML("beforebegin", `<div id="tf">${ictFollow.button("company", "qq-foods", "Qq Foods")}</div>`); const b = document.querySelector("#tf [data-fl]"); b.click(); return { on: b.getAttribute("aria-pressed"), t: document.querySelector("#tf [role=status]").textContent, h: document.getElementById("ov-follow").hidden }; });
  check(r.on === "false" && /Not saved/.test(r.t) && r.h, "blocked storage: the page works and says it was not saved"); await ctx.close();

  for (const junk of ["{not json", "{\"a\":1}", "[null,5,{\"k\":\"constructor\",\"id\":\"x\"},{\"k\":\"country\"},{\"k\":\"country\",\"id\":\"norway\",\"name\":7,\"ids\":\"x\",\"at\":\"y\"}]"]) {
    ctx = await visit(`if (!sessionStorage.getItem("s")) { sessionStorage.setItem("s", "1"); localStorage.setItem("ict-follow", ${JSON.stringify(junk)}); }`);
    p = await open(ctx, "/?tab=country&c=japan", BTN); await loaded(p); await p.click(BTN); await p.reload(); await p.waitForSelector(BTN);
    check(await p.getAttribute(BTN, "aria-pressed") === "true", `corrupted storage (${junk.slice(0, 12)}): following still works`); await ctx.close();
  }
  ctx = await visit(() => { if (!localStorage.getItem("ict-follow")) localStorage.setItem("ict-follow", '["zz alpha"]'); }); p = await open(ctx, "/"); let c = await card(p);
  check(/Zz Alpha/.test(c.t) && /Nothing new/.test(c.t) && await p.evaluate(() => follows().join() === "zz alpha"), "follows saved by the old version are kept, and the daily email still reads the firm keys");
  await p.evaluate(() => { document.getElementById("ov-follow").insertAdjacentHTML("beforebegin", `<div id="tf">${ictFollow.button("company", "qq-foods", "Qq Foods")}</div>`); document.querySelector("#tf [data-fl]").click(); });
  stories.push(story(7)); await p.reload(); c = await card(p);
  check((c.t.match(/1 new/gi) || []).length === 2 && await p.evaluate(() => !!document.querySelector('#ov-follow a[href="/companies/qq-foods"]')), `a company is counted and linked (${c.t})`);
  offline = true; await p.reload(); await p.waitForSelector("#retry-load", { timeout: 60000 }); await p.waitForTimeout(1500);
  c = await p.innerText("#ov-follow"); check(/Could not check/.test(c) && !/Nothing new|\d new/i.test(c), "stories did not load: says so, no count"); await ctx.close();
  check(!errs.length, `no script errors ${errs[0] || ""}`);
  await browser.close(); srv.close(); console.log(bad ? `${bad} problem(s)` : "follow test passed"); process.exit(bad ? 1 : 0);
})();
