// A direct /investors/<slug> link on a slow connection: a loading box at once, the sheet before the older stories, and no early "not found".
const { chromium } = require("playwright"), { serve } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(); let bad = 0;
  const check = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
  const story = (i, investor) => ({ id: "s" + i, title: "TEST deal " + i, url: "https://example.com/" + i, source: "x", source_name: "x", published_at: "2026-11-01T00:00:00Z", fetched_at: "2026-11-01T00:00:00Z", event_type: "entry", investor, target: "Target " + i, parties: [{ name: investor, role: "investor" }] });
  const newest = Array.from({ length: 1000 }, (_, i) => story(i, i < 2 ? "Quick Fund" : "Filler Capital " + i));
  const rule = (i) => ({ ...story(i, null), event_type: "regulation", regulator: "SEBI", issued_on: "2026-01-01", target: null, parties: [] });
  newest[999] = rule(999);
  const older = [story(1000, "Old Fund"), story(1001, "Quick Fund"), rule(1002)];

  async function visit(slug, hold, holdingsDown) {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" }), asked = [];
    let release; const gate = new Promise((ok) => { release = ok; });
    await ctx.route(/supabase\.co\//, async (r) => {
      const u = r.request().url(), off = +(/offset=(\d+)/.exec(u) || [0, 0])[1];
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
      if (/shareholdings/.test(u)) asked.push(off);
      let body = [];
      if (holdingsDown && /shareholdings/.test(u)) return r.fulfill({ status: 500, headers: cors, contentType: "application/json", body: "{}" });
      if (/\/stories\?/.test(u)) { if (off >= 1000) await gate; body = off === 0 ? newest : off === 1000 ? older : []; }
      return r.fulfill({ headers: cors, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
    });
    if (hold) await ctx.route(/investor-profile\.js/, async (r) => { await hold; await r.continue(); });
    const p = await ctx.newPage(); await p.goto(base + (slug[0] === "/" ? slug : "/investors/" + slug), { waitUntil: "domcontentloaded" });
    return { ctx, p, release, asked };
  }

  // The Regulation page adds the older rules once they arrive.
  const g = await visit("/?tab=regulation"), rules = g.p.locator(".regcard");
  await rules.first().waitFor({ timeout: 15000 }).catch(() => {});
  const early = await rules.count(); g.release(); await rules.nth(1).waitFor({ timeout: 15000 }).catch(() => {});
  check(early === 1 && await rules.count() === 2, "older rules join the list on the Regulation page"); await g.ctx.close();

  // Loading box before the tear sheet code has arrived.
  let free; const held = new Promise((ok) => { free = ok; });
  let v = await visit("quick-fund", held);
  check(await v.p.locator("#tear-wait").isVisible(), "a loading box shows before the code arrives");
  free();
  // Newest 1,000 stories are enough to show the sheet; older ones are still held back.
  const sheet = v.p.locator("#ts-sheet");
  await sheet.waitFor({ timeout: 15000 }).catch(() => {});
  check(await sheet.count() === 1, "the sheet shows before the older stories arrive");
  check(await v.p.locator("#tear-wait").count() === 0, "the loading box goes away");
  check(await v.p.locator("#tear .ts-partial").count() === 1, "it says older stories are still loading");
  v.release();
  await v.p.waitForFunction(() => /3 stories in all/.test((document.querySelector("#ts-sheet") || {}).textContent || ""), null, { timeout: 15000 }).catch(() => {});
  check(/3 stories in all/.test(await sheet.textContent().catch(() => "")), "the sheet is redrawn with the older stories");
  check(await v.p.locator("#tear .ts-partial").count() === 0, "the note goes away");
  check(v.asked.includes(3000), "holding pages are asked for together, not one after another: " + v.asked.join());
  await v.ctx.close();

  // An investor named only in older stories is not called "not found" while they are still loading.
  v = await visit("old-fund");
  await v.p.waitForTimeout(3000);
  check(!/No investor found/.test(await v.p.locator("body").textContent()), "no early 'not found'");
  v.release();
  await v.p.locator("#ts-sheet").waitFor({ timeout: 15000 }).catch(() => {});
  check(await v.p.locator("#ts-sheet h1").textContent().then((t) => /Old Fund/.test(t)).catch(() => false), "the sheet opens once they arrive");
  await v.ctx.close();

  // A failed holdings download is said plainly, never shown as "none".
  v = await visit("quick-fund", null, true); v.release();
  await v.p.locator("#ts-sheet").waitFor({ timeout: 15000 }).catch(() => {});
  check(/Holdings did not load/.test(await v.p.locator("#tear").textContent().catch(() => "")), "failed holdings are not shown as none");
  await v.ctx.close();

  await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
