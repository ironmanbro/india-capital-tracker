// The group one-pager: Kedaara and Aditya Birla join every checked name, count own funds once, and only list the rest.
const { chromium } = require("playwright"), { serve, routeDb } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(), shots = process.argv[2]; let bad = 0;
  const check = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" }); await routeDb(ctx);
  await ctx.addInitScript(() => { localStorage.setItem("ict-member", "1"); localStorage.setItem("ict-ccy-first", "1"); localStorage.setItem("ict-opener-last", String(Date.now())); });
  const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(base + "/?tab=investors"); await p.waitForFunction(() => state.eventsAll && state.holdReady && document.querySelector("#investors .nm"), null, { timeout: 90000 }); await p.waitForTimeout(1500);
  const find = (q) => p.evaluate((q) => { const i = document.getElementById("iq"); i.value = q; i.dispatchEvent(new Event("input")); return [...document.querySelectorAll("#investors .nm")].slice(0, 3).map((a) => a.textContent); }, q);
  for (const [q, want] of [["kedaara", /^Kedaara Capital$/], ["Kedaara Capital", /^Kedaara Capital$/], ["kedaara sapphire", /^Kedaara Capital$/], ["absl", /^Aditya Birla Group$/], ["aditya birla", /^Aditya Birla Group$/]]) { const r = await find(q); check(want.test(r[0] || ""), `search "${q}" leads to the group: ${r.join(" | ")}`); }
  const open = async (slug) => { await p.goto(`${base}/investors/${slug}`); await p.waitForSelector("#ts-sheet .ts-group", { timeout: 90000 }); await p.waitForFunction(() => state.eventsAll && !document.querySelector(".ts-partial"), null, { timeout: 90000 }); await p.waitForTimeout(3000); return p.evaluate(() => ({ h1: document.querySelector("#ts-sheet h1").textContent, all: document.querySelector("#ts-sheet").textContent, group: document.querySelector(".ts-group").textContent, own: document.querySelectorAll(".ts-group .ts-grp")[0].children.length, wide: document.documentElement.scrollWidth - innerWidth })); };
  const shot = async (n) => { if (!shots) return; for (const w of [1200, 390]) { await p.setViewportSize({ width: w, height: w > 1000 ? 2100 : 4200 }); await p.waitForTimeout(300); await p.locator("#ts-sheet").screenshot({ path: `${shots}/${n}-${w}.png` }); } await p.setViewportSize({ width: 1200, height: 900 }); };
  let g = await open("kedaara");
  check(g.h1 === "Kedaara Capital" && g.own === 15, `Kedaara lists its 15 funds and holdings: ${g.h1}, ${g.own}`);
  check(/IFSC\/AIF2\/2024-25\/0195/.test(g.group) && /INIGFP070425/.test(g.group), "a holding shows both its registration numbers"); check(/Kedaara II Continuation/.test(g.group) && !/IFSCA IFSC/.test(g.group), "names and numbers are written properly");
  check(/Lenskart/i.test(g.all), "the stake filed by a Kedaara fund is on the sheet");
  const once = await p.evaluate(() => { const x = ictInvestor.profile(invKey("Kedaara Capital")); return { stakes: x.metrics.stakes, deals: x.deals.length, ids: new Set(x.deals.map((d) => d.url)).size }; });
  check(once.stakes === 1 && once.deals === once.ids, `each stake and deal counts once: ${JSON.stringify(once)}`);
  check(/first registration we found/.test(g.all) && /Active since2021/.test(g.all), "active since uses the group's oldest registration");
  check(once.deals === 4 || !process.env.FRESH, "the ASG Eye Hospitals deal names Kedaara too");
  check(await p.evaluate(() => Math.round(amountCr({ title: "Aditya Birla seals Rs 17,200 crore Sprng Energy deal", amount_usd_m: 17200 * 10 / 88 }).cr) === 17200 && Math.round(amountCr({ title: "Stake at up to Rs 3,700 crore valuation", amount_usd_m: 136.4 }).cr) !== 3700), "a headline's rupee figure is shown as published, never another figure in it");
  await p.setViewportSize({ width: 375, height: 812 }); await p.waitForTimeout(300);
  check(await p.evaluate(() => !/255, 255, 255\)/.test(getComputedStyle(document.querySelector("#ts-sheet .ts-t tbody tr")).backgroundColor)), "stake rows stay readable on a phone"); check(await p.evaluate(() => [...document.querySelectorAll(".ts-group *")].every((e) => e.getBoundingClientRect().right <= 376 && (!e.matches("li>span") || e.scrollWidth <= e.clientWidth + 1))), "Kedaara fits a phone"); await p.setViewportSize({ width: 1200, height: 900 });
  check(!/United States/i.test(await p.evaluate(() => document.querySelector(".ts-badges").textContent)), "a partner's country is not shown as Kedaara's");
  await shot("kedaara");
  await p.emulateMedia({ media: "print" }); const pages = ((await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length; await p.emulateMedia({ media: "screen" }); check(pages === 1, `Kedaara prints on one page: ${pages}`);
  g = await open("kedaara-ii-continuation-fund"); check(g.h1 === "Kedaara Capital", "an old fund address opens the group");
  g = await open("aditya-birla");
  check(g.h1 === "Aditya Birla Group", "Aditya Birla Group has a page");
  check(["Hindalco", "Vodafone Idea", "UltraTech", "ABSL India Flexicap", "Foreign deals in group companies", "Same name, link not stated"].every((t) => g.group.includes(t)), "it lists group companies, managed funds and money in");
  const ab = await p.evaluate(() => { const x = ictInvestor.profile(invKey("ABSL")); return { stakes: x.holdings.map((h) => h.company), deals: x.deals.map((d) => d.title), into: x.group.into.length, cos: x.group.companies.map((c) => `${c.name} ${c.deals}/${c.holders}`) }; });
  check(!ab.stakes.some((c) => /all time/i.test(c)), "the Sun Life fund's stake is not counted as the group's: " + ab.stakes.join()); console.log(JSON.stringify(ab, null, 1));
  await shot("birla");
  await p.setViewportSize({ width: 375, height: 812 }); await p.waitForTimeout(400);
  check(await p.evaluate(() => [...document.querySelectorAll(".ts-group *")].every((e) => e.getBoundingClientRect().right <= 376 && (!e.matches("li>span") || e.scrollWidth <= e.clientWidth + 1))), "Aditya Birla fits a phone");
  await p.emulateMedia({ media: "print" }); const n2 = ((await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length; check(n2 === 1, `Aditya Birla prints on one page: ${n2}`);
  // The groups added on 23 Dec 2026: found by an old, short or fund name; separate funds' stakes joined; look-alike names kept out.
  await p.setViewportSize({ width: 1200, height: 900 }); await p.goto(base + "/?tab=investors"); await p.waitForFunction(() => state.eventsAll && state.holdReady && document.querySelector("#investors .nm"), null, { timeout: 90000 }); await p.waitForTimeout(1500);
  for (const [q, want] of [["saif", /^Elevation Capital$/], ["internet fund", /^Tiger Global$/], ["reliance", /^Reliance Industries/], ["hdfc flexi cap", /^HDFC Group$/], ["360 one", /^360 ONE/], ["blume", /^Blume Ventures$/]]) { const r = await find(q); check(want.test(r[0] || ""), `"${q}" finds ${r[0]}`); }
  const j = await p.evaluate(async () => { await loadScript("/investor-profile.js"); const st = (n) => ictInvestor.profile(invKey(n)).metrics.stakes; return { orbimed: st("OrbiMed"), norwest: st("Norwest"), nexus: st("Nexus Venture Partners"), apart: ["Fairfax County Employees' Retirement System", "Reliance Power", "Tiger Pacific Capital LP", "Al Mehwar Commercial Investments"].every((n) => !["fairfax", "reliance industries", "tiger global", "international company"].includes(invKey(n))), wrong: ["Actis", "Lightspeed", "Ribbit"].map((n) => ictInvestor.profile(invKey(n)).country).join() }; });
  check(j.orbimed > 1 && j.norwest > 1 && j.nexus > 1 && j.apart, "stakes of separate funds are joined, look-alikes stay apart: " + JSON.stringify(j)); check(!/France|Canada/.test(j.wrong), "Actis, Lightspeed and Ribbit are not another company of that name");
  await p.click("#investors tr[data-k]"); await p.waitForSelector("#ts-sheet .ts-group"); check(/Blume Ventures/.test(await p.textContent("#ts-sheet h1")), "a group with no deals opens from the list");
  for (const s of ["blume-ventures", "true-north", "icici"]) { g = await open(s); check(!!g.group, `/investors/${s} opens from its own link`); }
  let cut = 0; await p.route(/entity_alias/, (r) => (cut++ ? r.fallback() : r.abort())); g = await open("blume-ventures"); check(cut > 1 && !!g.group, "a group list that fails once is asked for again"); await p.unroute(/entity_alias/);
  // Big fund managers: hundreds of names, stakes in the funds' names shown apart from the totals; the two Fidelity firms never mixed.
  for (const [slug, min, fund] of [["blackrock", 300, /iShares Core MSCI/], ["fidelity-investments", 300, /Blue Chip Growth/i], ["fidelity-international", 90, /India Focus Fund/i], ["morgan-stanley", 70, /Institutional Fund/i]]) {
    g = await open(slug); const x = await p.evaluate((s) => { const q = ictInvestor.profile(ictInvestor.keyOfSlug(s)), n = (r) => q.group.members.filter((m) => m.relation === r).length; return { funds: n("fund_of"), stakes: q.metrics.stakes, held: q.group.stakes.length, trades: q.group.trades.length, holders: q.group.stakes.map((h) => h.holder), names: q.group.members.map((m) => m.name) }; }, slug);
    const regs = await p.evaluate(() => (document.querySelector(".ts-group").textContent.match(/NSDL IN\w+/g) || []).length);
    check(x.funds >= min && fund.test(g.group) && regs >= min * 0.9, `${slug}: ${x.funds} funds, ${regs} registrations, ${x.stakes} own stakes, ${x.held} held by funds, ${x.trades} fund deals`);
    if (slug === "fidelity-investments") check(!x.names.some((n) => /^FIL |^Fidelity Funds|India Focus/i.test(n)) && x.held > 5, "Fidelity Investments lists no Fidelity International fund");
    if (slug === "fidelity-international") check(!x.names.some((n) => /FMR|Contrafund|Investment Trust ?:|Puritan|Multi-Asset Base/i.test(n)) && x.held > 5, "Fidelity International lists no Fidelity Investments fund");
    await p.setViewportSize({ width: 375, height: 812 }); await p.waitForTimeout(300); check(await p.evaluate(() => [...document.querySelectorAll(".ts-group *")].every((e) => e.getBoundingClientRect().right <= 376)), `${slug} fits a phone`);
    await shot(slug); await p.setViewportSize({ width: 1200, height: 900 });
    await p.emulateMedia({ media: "print" }); const pages = ((await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length; check(pages === 1, `${slug} prints on ${pages} page`); await p.emulateMedia({ media: "screen" });
  }
  g = await open("kotak-mahindra"); check(await p.evaluate(() => { return [...document.querySelectorAll(".ts-more")].some((d) => !d.open && d.querySelectorAll("li").length === 22); }), "a long fund list is cut at 12, the rest one click away");
  check(!errs.length, `no script errors ${errs[0] || ""}`);
  await browser.close(); srv.close(); console.log(bad ? `${bad} problem(s)` : "group test passed"); process.exit(bad ? 1 : 0);
})();
