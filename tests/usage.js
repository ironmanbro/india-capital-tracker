// Site visits (owner only): made-up totals, no real login. The last check asks the live database with the public key and must be refused.
// node tests/usage.js [folder for screenshots]
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), { serve, routeDb, ROOT } = require("./lib");
const day = (n) => { const d = new Date(Date.now() + 330 * 6e4), mon = (d.getUTCDay() + 6) % 7; return new Date(+d - (mon - n) * 864e5).toISOString().slice(0, 10); };   // n days from this week's Monday
const wk = (w, visits, visitors, back) => ({ week: day(-7 * w), visits, visitors, new_visitors: visitors - back, returning_visitors: back });
const MOCK = { as_of: new Date().toISOString(), this_week: day(0), tracking_since: day(-28) + "T03:00:00Z", visits: 1120, visitors: 700, came_back: 35, once: 600, top_visits: 90,
  weeks: [wk(4, 200, 100, 0), wk(3, 300, 200, 20), wk(1, 500, 400, 30), wk(0, 120, 60, 10)], hours: [{ hour: 23, visits: 700 }, { hour: 9, visits: 420 }] };   // week 2 has no visits
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(), shots = process.argv[2]; let bad = 0;
  const check = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
  for (const [name, width, height] of [["laptop", 1280, 900], ["phone", 375, 812]]) for (const theme of ["dark", "light"]) {
    const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", isMobile: width < 700, hasTouch: width < 700 }); await routeDb(ctx);
    await ctx.addInitScript((t) => { localStorage.setItem("ict-member", "1"); localStorage.setItem("ict-ccy-first", "1"); localStorage.setItem("ict-theme", t); }, theme);
    const calls = []; let mode = "ok";
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    await ctx.route(/rpc\/(record_visit|activity_|usage_summary)/, (r) => {   // record_visit too: a test must not add to the real count
      const u = r.request().url(); if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
      if (!u.includes("usage_summary")) return r.fulfill({ status: 503, headers: cors, json: { message: "off in this test" } });
      calls.push(u); return mode === "ok" ? r.fulfill({ headers: cors, json: MOCK }) : r.fulfill({ status: 403, headers: cors, json: { message: "not allowed" } });
    });
    const p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(base + "/"); await p.waitForFunction(() => typeof setTab === "function" && typeof auth !== "undefined", null, { timeout: 30000 }); await p.waitForTimeout(2500);
    await p.evaluate((t) => { document.documentElement.dataset.theme = t; setTab("users"); }, theme); await p.waitForTimeout(500);
    check(!calls.length && await p.evaluate(() => $("tab-users").hidden), `${name} ${theme}: a visitor cannot open it and nothing is asked`);
    await p.evaluate(() => { document.getElementById("gate")?.remove(); auth.session = { access_token: "t", expires_at: 4e9, user: {} }; auth.admin = true; adminUi(); setTab("users"); });
    await p.waitForSelector("#ug-csv"); await p.waitForTimeout(2500);   // the tiles count up to their value
    const text = await p.locator("#usage-body").innerText(), rows = await p.$$eval("#usage-body tbody tr", (t) => t.map((r) => [...r.cells].map((c) => c.textContent.trim())));
    check(rows.length === 5 && /incomplete/.test(rows[0][0]) && !/incomplete/.test(rows[1][0]), "five weeks, newest first, only this week incomplete");
    check(rows[1].slice(1).join() === "400,370,30,7.5%,500,1.3" && rows[2].slice(1).join() === "0,0,0,–,0,–" && rows[4].slice(3, 5).join() === "–,–", "shares, a week with no visits, and no returning share in the first week: " + rows[1].join(" | "));
    check(/5\.0%/.test(text) && /23:00 to 00:00/.test(text) && /too high/.test(text), "came back, busiest hour and the warning show");
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#ug-csv")]), csv = fs.readFileSync(await dl.path(), "utf8").split("\n");
    check(csv.length === 6 && /^"Week start","Week end","Week complete","Visitors","New visitors","Returning visitors","Returning share %","Visits","Visits per visitor"$/.test(csv[0]) && /"No","60"/.test(csv[5]), "CSV has weekly totals only");
    const m = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, tap: ["ug-csv"].map((i) => $(i).offsetHeight).concat(document.querySelector("#usage-body summary").offsetHeight), small: [...document.querySelectorAll("#usage-body *")].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && e.offsetWidth && parseFloat(getComputedStyle(e).fontSize) < 12).length }));
    check(m.wide <= 0 && !m.small && (width > 700 || m.tap.every((h) => h >= 44)), "fits, readable, 44 px buttons on a phone " + JSON.stringify(m));
    if (shots) { await p.evaluate(() => document.querySelector("#usage-body details").open = true); await p.waitForTimeout(600); await p.locator("#usage-body").screenshot({ path: path.join(shots, `${name}-${theme}.png`) }); }
    mode = "no"; await p.evaluate(() => renderUsage());
    check(/did not load: not allowed/.test(await p.locator("#usage-body").innerText()) && !(await p.locator("#usage-body .ftile").count()), "a refusal shows an error, never zeros");
    check(!errors.length, "no page errors " + errors.join("; ")); await ctx.close();
  }
  const key = /const KEY *= *"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, "index.html"), "utf8"))[1];
  const a = await fetch("https://urpphqybqmxlwhjghsmf.supabase.co/rest/v1/rpc/usage_summary", { method: "POST", headers: { apikey: key, "content-type": "application/json" }, body: "{}" }), body = await a.json();
  check(a.status === 401 && body.code === "42501" && !("weeks" in body), "the live database refuses the public key: " + a.status);
  await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
