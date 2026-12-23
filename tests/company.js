// Company pages: a listed company, a start-up, two similar names, a lock-in, an unknown address, and links into them.
const { chromium } = require("playwright"), { serve, routeDb } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(); let bad = 0;
  const check = (ok, name) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) bad++; };
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, serviceWorkers: "block", colorScheme: "dark" }); await routeDb(ctx);
  await ctx.addInitScript(() => { localStorage.setItem("ict-member", "1"); localStorage.setItem("ict-ccy-first", "1"); });
  const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
  const open = async (slug) => { await p.goto(`${base}/companies/${slug}`); await p.waitForSelector("#ts-body h1", { timeout: 60000 }); await p.waitForFunction(() => state.eventsAll, null, { timeout: 60000 }); await p.waitForTimeout(2500);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/co-${slug}.png` });
    return p.evaluate(() => ({ t: document.getElementById("ts-body").innerText, over: document.documentElement.scrollWidth > innerWidth, path: location.pathname })); };
  let r = await open("atomberg-technologies"); check(/Atomberg/.test(r.t) && !/undefined|NaN|null/.test(r.t) && !r.over, "a newly listed company opens");
  check(/Share lock-ins ending/i.test(r.t) && /does not mean they will be/.test(r.t), "its lock-in dates carry the plain warning");
  r = await open("ATOMBERG"); check(r.path === "/companies/atomberg-technologies", "the symbol leads to the same page");
  const x = await p.evaluate(() => { const c = ictCompany, l = c.list(), slugs = new Set(l.map((y) => y.slug)), start = l.find((y) => !y.symbol && y.deals.length); return { n: l.length, dup: l.length - slugs.size, start: start.slug, power: c.pageFor("Adani Power")?.id, ent: c.pageFor("Adani Enterprises")?.id, big: l.filter((y) => y.holds.length).sort((a, b) => b.deals.length - a.deals.length)[0].slug }; });
  console.log(JSON.stringify(x)); check(x.dup === 0, "every company has its own address"); check(x.power && x.ent && x.power !== x.ent, "similar names stay apart");
  r = await open(x.big); check(/Named foreign holders/i.test(r.t) && !r.over && !/undefined|NaN/.test(r.t), "a listed company with holders opens");
  r = await open(x.start); check(/Foreign deals/i.test(r.t) && !/FPI limit status/i.test(r.t), "an unlisted company opens, with no limit block");
  r = await open("no-such-company-xyz"); check(/No company found/.test(r.t), "an unknown address says so");
  check(!errs.length, `no script errors ${errs[0] || ""}`);
  await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
