// On a phone no text may run past its card or the screen, or print over its neighbour, on any page or section and in any currency.
// Usage: node phone.js [base url]. PHONE_CCY=USD,AED  PHONE_W=440,375  PHONE_THEME=dark  PHONE_SHOTS=<folder> keeps a picture of each screen.
const { chromium } = require("playwright"), { serve, routeDb, TABS } = require("./lib");
const list = (k, d) => (process.env[k] || d).split(",");
// Sections behind a tap: [page, button text]
const TAPS = [...["Market context", "Rupee and reserves", "Debt limits", "FDI", "Large deals", "Monthly", "Quarterly", "Yearly"].map((t) => ["flows", t]),
  ...["Investment limits", "Holdings by country and sector", "New this week", "Holdings"].map((t) => ["markets", t]), ["filings", "Filings"], ["filings", "News"], ["odi", "Top destinations"], ["odi", "All investments"], ["country", "Money out"], ["overview", "search"]];

function findCutOff() {
  const out = new Set(), vw = innerWidth, w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement, tx = n.textContent.trim();
    if (!tx || e.closest("script,style,select,option,.sr,.sr-only,.skip,#sr-status") || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const g = document.createRange(); g.selectNodeContents(n); const q = g.getBoundingClientRect(); if (q.width < 2 || q.height < 2) continue;
    for (let a = e; a && a !== document.documentElement; a = a.parentElement) {
      const s = getComputedStyle(a), r = a.getBoundingClientRect();
      if (/auto|scroll/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1 || s.textOverflow === "ellipsis" && s.overflowX !== "visible" || s.position === "fixed") break;   // meant to scroll, or ends in "…"
      const card = a === document.body || s.overflowX !== "visible" || parseFloat(s.borderRightWidth) > 0 || a.tagName === "TD";
      if (card && !/^inline$|contents/.test(s.display) && (q.right > r.right + 1.5 || q.left < r.left - 1.5)) { out.add(`"${tx.slice(0, 40)}" runs ${Math.round(Math.max(q.right - r.right, r.left - q.left))}px past ${a.tagName.toLowerCase()}${a.id ? "#" + a.id : ""}.${a.className?.baseVal ?? a.className}`); break; }
    }
    // Squeezed to nothing: a name shown as one letter and dots.
    if (getComputedStyle(e).textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth && e.clientWidth < 40) out.add(`"${tx.slice(0, 40)}" squeezed to ${e.clientWidth}px`);
  }
  document.querySelectorAll("svg").forEach((v) => {   // axis labels printed over each other
    const t = [...v.querySelectorAll("text")].filter((x) => x.textContent.trim() && x.checkVisibility()).map((x) => [x.getBoundingClientRect(), x.textContent]);
    t.forEach(([a, x], i) => { const h = t[i + 1]; if (h && Math.abs(a.top - h[0].top) < 3 && a.right > h[0].left - 2 && h[0].right > a.left) out.add(`chart labels "${x}" and "${h[1]}" overlap`); });
  });
  if (document.documentElement.scrollWidth > vw + 1) out.add("the page scrolls sideways");
  return [...out];
}

(async () => {
  const { srv, base } = process.argv[2] ? { base: process.argv[2] } : await serve(), browser = await chromium.launch(); let bad = 0, screens = 0;
  for (const theme of list("PHONE_THEME", "dark")) for (const width of list("PHONE_W", "375")) for (const ccy of list("PHONE_CCY", "USD")) {
    const ctx = await browser.newContext({ viewport: { width: +width, height: 780 }, deviceScaleFactor: +process.env.PHONE_DPR || 1, isMobile: true, hasTouch: true, colorScheme: theme, serviceWorkers: "block" }); await routeDb(ctx);
    await ctx.addInitScript(([c, t]) => { localStorage.setItem("ict-member", "1"); localStorage.setItem("ict-ccy", c); localStorage.setItem("ict-ccy-first", "1"); localStorage.setItem("ict-theme", t); }, [ccy, theme]);
    const page = await ctx.newPage(); page.setDefaultTimeout(20000);
    for (const [tab, tap] of [...TABS.map((t) => [t]), ...TAPS]) {
      const name = `${tab}${tap ? " > " + tap : ""}`; let found = [];
      for (let go = 1; go <= 2; go++) try {   // one more try when a page or its data was slow
        await page.goto(`${base}/?tab=${tab}`, { waitUntil: "load" }); await page.waitForTimeout(3000);
        if (tap === "search") { await page.click("#cmdk-open"); await page.keyboard.type("gold"); await page.waitForTimeout(1200); }
        else if (tap) { await page.locator(`#tab-${tab}`).getByRole("button", { name: tap, exact: true }).first().click(); await page.waitForTimeout(1200); }
        for (let y = 0, h = await page.evaluate(() => document.documentElement.scrollHeight); y < Math.min(h, 12000); y += 700) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(60); }
        await page.waitForTimeout(700); found = await page.evaluate(findCutOff);
        if (process.env.PHONE_SHOTS) { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(250); await page.screenshot({ path: `${process.env.PHONE_SHOTS}/${name.replace(/\W+/g, "_")}-${width}-${ccy}-${theme}.png`, fullPage: true, clip: { x: 0, y: 0, width: +width, height: Math.min(3400, await page.evaluate(() => document.documentElement.scrollHeight)) } }); }
        break;
      } catch (e) { found = ["could not check: " + e.message.split("\n")[0]]; }
      screens++; if (found.length) { bad++; console.log(`FAIL ${name} (${width}px, ${ccy}, ${theme})`); found.slice(0, 6).forEach((f) => console.log("   " + f)); }
    }
    await ctx.close();
  }
  await browser.close(); srv?.close(); console.log(`${screens} phone screens checked, ${bad} with cut-off text`); process.exit(bad ? 1 : 0);
})();
