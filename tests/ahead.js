// Rules on the way: grouping of headlines, the link to an official document, and that no IFSCA or off-topic rule is on the site.
const { chromium } = require("playwright"); const { serve, routeDb } = require("./lib");
const fails = []; const check = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) fails.push(m); };
(async () => {
  const { srv, base } = await serve(), b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); await routeDb(ctx);
  await ctx.addInitScript(() => { localStorage.setItem("ict-member", "1"); localStorage.setItem("ict-opener-last", String(Date.now())); });
  const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(base + "/?tab=regulation"); await p.waitForSelector("#ahead .ah", { timeout: 60000 }); await p.waitForFunction(() => state.eventsLoaded);
  const live = await p.evaluate(() => ({ ifsca: state.events.filter((e) => e.event_type === "regulation" && (e.regulator === "IFSCA" || (e.instruments || []).join() === "GIFT City")).length, rules: state.events.filter((e) => e.event_type === "regulation").length,
    words: /IFSCA/.test(document.getElementById("tab-regulation").textContent), cards: document.querySelectorAll("#ahead .ah").length }));
  check(live.ifsca === 0 && live.rules > 50 && !live.words, "no IFSCA rule or wording on the page: " + JSON.stringify(live)); check(live.cards > 0 && live.cards <= 6, "cards are shown");
  check(await p.evaluate(() => document.getElementById("ahead").getBoundingClientRect().bottom <= document.getElementById("reg-body").getBoundingClientRect().top + 1), "the block does not cover the rule list");
  const r = await p.evaluate(() => {
    const now = Date.UTC(2026, 11, 23), n = (title, day, regulator, stage) => ({ title, published_at: day + "T05:00:00+00:00", regulator, stage, url: "https://e.com", source_name: "Mint" });
    const d = (title, day, regulator, doc_type) => ({ title, issued_on: day, regulator, doc_type, url: "https://e.com/d" });
    return ictAhead.build([n("SEBI may ease FPI disclosure norms", "2026-12-14", "SEBI", "proposed"), n("Sebi scraps FPI disclosure framework", "2026-12-22", "SEBI", "announced"), n("SEBI eases FPI rules", "2026-12-22", "SEBI", "announced"),
      n("CBDT issues checklist for treaty relief", "2026-12-04", "CBDT", "announced"), n("Govt introduces treaty checklist", "2026-12-04", "Government", "announced"), n("Govt may clarify anti-avoidance rules", "2026-12-09", "Government", "proposed"),
      n("SEBI changes KYC rules for NRIs", "2026-11-28", "SEBI", "announced"), n("SEBI to review FPI KYC norms", "2026-12-02", "SEBI", "proposed")],
    [d("Consultation Paper on the Additional Disclosure Framework", "2026-11-20", "SEBI", "consultation paper"), d("Revised forms for claiming double taxation relief, including disclosures", "2026-12-04", "CBDT", "notification"),
      d("Consultation Paper on netting of funds", "2026-01-16", "SEBI", "consultation paper"), d("Framework for net settlement of funds", "2026-04-24", "SEBI", "circular"), d("Review of Know Your Client process", "2026-11-04", "SEBI", "circular"), d("Old consultation on custodians", "2024-11-13", "SEBI", "consultation paper")], now)
      .map((c) => [c.topic, c.reg, c.stage, c.news.length, !!c.paper, !!c.done].join("|"));
  });
  check(JSON.stringify(r) === JSON.stringify(["Disclosure by foreign funds|SEBI|announced|3|true|false", "Anti-avoidance tax rules|Government|proposed|1|false|false", "KYC for foreign investors|SEBI|proposed|1|false|false", "Tax treaty claims|CBDT|done|2|false|true", "KYC for foreign investors|SEBI|done|1|false|true"]), "grouping and stages: " + JSON.stringify(r));
  // Home shows the map and a country opens its page.
  await p.evaluate(() => { setTab("overview"); }); await p.locator("#ov-map").scrollIntoViewIfNeeded(); await p.waitForSelector("#ov-map svg g[data-m]", { state: "attached", timeout: 20000 });
  await p.click('#ov-map li button[data-m="Japan"]'); await p.waitForFunction(() => state.tab === "country" && /Japan and India/.test(document.getElementById("country-body").textContent), null, { timeout: 20000 });
  check(true, "a country on the Home map opens its page"); check(!errs.length, "no script errors " + errs.join("; "));
  await b.close(); srv.close(); console.log(fails.length ? fails.length + " failed" : "all passed"); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
