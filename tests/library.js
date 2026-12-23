// Regulation tab: verification badges, topic/status filters, undated items, hostile text, and the pre-migration fallback.
// The page's /sb/ calls are mocked, so this test does not need the deployed Worker.
const { chromium } = require("playwright");
const { serve } = require("./lib");
const fails = []; const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fails.push(msg); };
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const base = (id, o) => ({ id, source: "x", source_name: "x", url: "https://example.com/" + id, summary: "s", published_at: o.issued_on ? o.issued_on + "T00:00:00Z" : null, event_type: "regulation", event_types: ["regulation"], regulator: "SEBI", instruments: ["FPI"], doc_type: "circular", ...o });
const NEW = { reg_status: "unknown", topics: [], verified_on: null, reg_number: null };
const ROWS = [
  base(1, { title: "Verified current rule", issued_on: day(2), ...NEW, reg_status: "current", verified_on: "2026-11-01", topics: ["Registration"] }),
  base(2, { title: "Unverified old rule", issued_on: day(40), ...NEW, reg_status: "superseded" }),
  base(3, { title: "Undated rule", issued_on: null, ...NEW }),
  base(4, { title: "<img src=x onerror=window.__xss=1>", issued_on: day(60), ...NEW }),
  base(5, { title: "FIU guidance", regulator: "FIU-IND", issued_on: day(20), ...NEW, topics: ["KYC/AML"] }),
  base(6, { title: "Legacy row no new fields", issued_on: day(30) }),
  base(7, { title: "L".repeat(400), issued_on: day(90), ...NEW }),
];
const ist = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
ROWS.push(
  base(8, { title: "Unverified current claim", issued_on: day(50), ...NEW, reg_status: "current" }),
  base(9, { title: "Unverified amended rule", issued_on: day(55), ...NEW, reg_status: "amended" }),
  base(30, { title: "Verified amended rule", issued_on: day(56), ...NEW, reg_status: "amended", verified_on: "2026-11-01" }),
  base(10, { title: "Week edge inside", issued_on: ist(7), ...NEW }),
  base(11, { title: "Week edge outside", issued_on: ist(8), ...NEW }),
  base(12, { title: "Published only", issued_on: null, published_at: new Date().toISOString(), ...NEW }),
);
const CH = ["change_before", "change_after", "change_quote", "change_checked_on", "supersedes_hint"];
ROWS.push(
  base(20, { title: "BA both", issued_on: day(70), ...NEW, change_before: "Limit was 10 percent", change_after: "Limit is 15 percent", change_quote: "raised from 10 to 15 percent" }),
  base(21, { title: "BA after only", issued_on: day(71), ...NEW, change_after: "Form FPI-9 is now required", reg_doc_url: "https://example.com/old", change_checked_on: "2026-11-02" }),
  base(22, { title: "BA none", issued_on: day(72), ...NEW }),
  base(23, { title: "BA hostile", issued_on: day(73), ...NEW, change_before: "<img src=x onerror=window.__xss=1>", change_after: "<b>bold</b>", change_quote: "<script>window.__xss=2</script>" }),
  { ...base(24, { title: "BA on deal", issued_on: day(74), ...NEW, change_after: "must not show" }), event_type: "entry", event_types: ["entry"] },
);
const url = (r) => r.request().url();
async function open(browser, base0, mode) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 1000 } });
  await ctx.addInitScript(() => localStorage.setItem("ict-opener-last", String(Date.now())));
  const storyReqs = [];
  await ctx.route(/\/(sb|rest\/v1)\/|supabase\.co/, async (r) => {
    const u = url(r), json = (b, s = 200) => r.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(b) });
    if (/\/stories\?/.test(u)) {
      storyReqs.push(u);
      const hasNew = /reg_status/.test(u);
      if (mode === "fallback" && hasNew) return json({ message: "column stories.reg_status does not exist" }, 400);
      const off = +(/offset=(\d+)/.exec(u) || [0, 0])[1];
      return json(off ? [] : ROWS.map((x) => hasNew ? x : Object.fromEntries(Object.entries(x).filter(([k]) => !Object.keys(NEW).includes(k) && !CH.includes(k)))));
    }
    return json([]);
  });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(base0 + "/?tab=regulation"); await p.waitForFunction(() => typeof state !== "undefined" && state.urlReady, null, { timeout: 30000 });
  await p.waitForSelector("#reg-body .regcard", { timeout: 30000 });
  return { ctx, p, errs, storyReqs };
}
const rowTexts = (p) => p.$$eval("#reg-body .regcard", (a) => a.map((x) => x.textContent));
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch();
  {
    const { ctx, p, errs } = await open(browser, base, "ok");
    const rows = await rowTexts(p), by = (s) => rows.find((t) => t.includes(s)) || "";
    check(/Possibly superseded/.test(by("Unverified old rule")) && !/(^|[^y] )Superseded/.test(by("Unverified old rule").replace(/Possibly superseded/g, "")), "unverified superseded row says Possibly superseded only");
    check(/Verified/.test(by("Verified current rule")) && /In force/.test(by("Verified current rule")), "verified row shows Verified and In force");
    check(/Auto-reviewed/.test(by("Unverified old rule")), "unverified row shows Auto-reviewed");
    check(/Undated/.test(by("Undated rule")) && /Undated/.test(rows[rows.length - 1]), "undated row shows Undated and is last");
    check(/Status not checked/.test(by("Legacy row")), "row without new fields shows Status not checked");
    check(/Status not checked/.test(by("Unverified current claim")) && !/In force/.test(by("Unverified current claim")), "unverified current shows Status not checked, never In force");
    check(/Possibly amended/.test(by("Unverified amended rule")), "unverified amended shows Possibly amended");
    check(/As amended/.test(by("Verified amended rule")), "verified amended shows As amended");
    check(/Undated/.test(by("Published only")), "item with only published_at is tagged Undated");
    check(/Before/.test(by("BA both")) && /Limit was 10 percent/.test(by("BA both")) && /Limit is 15 percent/.test(by("BA both")) && /raised from 10 to 15 percent/.test(by("BA both")), "BA block shows before, after and quote");
    check(/Suggested from the document text/.test(by("BA both")), "unchecked BA says Suggested from the document text");
    check(/Earlier position not stated/.test(by("BA after only")) && /Earlier document/.test(by("BA after only")) && /Checked 2 Nov 2026/.test(by("BA after only")) && !/Suggested from/.test(by("BA after only")), "after-only BA: not stated, earlier-document link, Checked date");
    check(!/Before/.test(by("BA none")), "no BA block without change text");
    check(/<img src=x onerror=window.__xss=1>/.test(by("BA hostile")) && await p.evaluate(() => !document.querySelector("#reg-body .regba img, #reg-body .regba p b, #reg-body .regba script")), "BA text is escaped");
    check(await p.evaluate(() => window.__xss === undefined), "no window.__xss");
    check(rows.some((t) => t.includes("<img src=x onerror=window.__xss=1>")), "hostile title shown as text");
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "no horizontal overflow with a long title");
    check(await p.evaluate(() => [...document.querySelectorAll("#reg-r option")].some((o) => o.value === "FIU-IND")), "regulator select contains FIU-IND");
    await p.selectOption("#reg-t", "KYC/AML");
    let r2 = await rowTexts(p); check(r2.length === 1 && /FIU guidance/.test(r2[0]), "topic KYC/AML leaves only the FIU-IND row");
    await p.selectOption("#reg-t", "");
    await p.click('[data-rv] >> text="Changed this week"');
    r2 = await rowTexts(p); check(r2.length === 3 && /Verified current rule/.test(r2.join("|")) && /Week edge inside/.test(r2.join("|")) && /Published only/.test(r2.join("|")) && !/Week edge outside/.test(r2.join("|")), "Changed this week: last 7 days in India's calendar, edge day in, day 8 out, published-only in");
    await p.click("text=Clear all"); await p.selectOption("#reg-s", "superseded");
    r2 = await rowTexts(p); check(r2.length === 1 && /Unverified old rule/.test(r2[0]), "status filter finds the possibly superseded row");
    check(await p.evaluate(() => typeof regBadge === "function" && /Auto-reviewed/.test(regBadge({}))), "regBadge is exposed");
    check(await p.evaluate(() => /Not legal advice/.test(document.getElementById("tab-regulation").innerText)), "disclaimer shown");
    check(!errs.length, "no script errors" + (errs.length ? ": " + errs[0] : ""));
    await ctx.close();
  }
  {
    const { ctx, p, storyReqs } = await open(browser, base, "fallback");
    const rows = await rowTexts(p);
    check(storyReqs.some((u) => /reg_status/.test(u)) && storyReqs.some((u) => !/reg_status/.test(u)), "400 on new columns triggers a retry without them");
    check(rows.length === ROWS.length - 1 && !rows.some((t) => /Earlier position not stated/.test(t)) && rows.every((t) => /Status not checked/.test(t)), "rows render after the fallback with status not checked");
    await ctx.close();
  }
  await browser.close(); srv.close();
  console.log(fails.length ? `${fails.length} problem(s)` : "library test passed"); process.exit(fails.length ? 1 : 0);
})();
