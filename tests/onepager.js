// What changed, Why call now, the family list and the owner's checked mark, on made-up TEST data.
const { chromium } = require("playwright"), { serve, routeDb } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(), shots = process.argv[2]; let bad = 0;
  const check = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" }); await routeDb(ctx);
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
    return { changes: x.changes.map((c) => [c.company, c.was, c.now].join()).sort(), why: (page.querySelector(".ts-why") || {}).textContent || "", text: page.textContent, updated: x.updated || {}, heads: Array.from(page.querySelectorAll("h2"), (h) => h.textContent), newest: dmy(now), today: dmy(new Date().toISOString().slice(0, 10)) };
  }, [day(120), day(20)]);
  check(got.changes.join("|") === "Alpha,2,3|Beta,1.5," || got.changes.join("|") === "Alpha Limited,2,3|Beta Limited,1.5,", "a bigger stake and a dropped name are listed; a single filing is not " + got.changes.join("|"));
  const call = await p.evaluate((d) => {
    const ev = (id, title, investor, parties) => ({ id, title, investor, parties, target: "Zed Limited", event_type: "entry", event_types: ["entry"], flow_kind: "capital", status: "approved", stage: "completed", published_at: d + "T00:00:00Z", fetched_at: d + "T00:00:00Z", source: "gdelt", source_name: "TEST", url: "https://example.com/" + id, summary: "" });
    const keep = [state.events, state.eventsAll, state.holdings], P = (n) => ({ name: n, role: "investor" });
    const why = (e) => { state.events = state.eventsAll = [e]; state.holdings = []; const x = ictInvestor.profile(invKey("Test Fund")); return x ? { n: x.deals.length, w: ictInvestor.html(x, null, null) } : null; };
    const a = why(ev(1, "Other Firm behind Zed block deal", "Other Firm", [P("Other Firm"), P("Test Fund")])), b = why(ev(2, "Test Fund and Other Firm back Zed", "Other Firm", [P("Other Firm"), P("Test Fund")]));
    [state.events, state.eventsAll, state.holdings] = keep; const t = (x) => x && [x.n, /Deal on /.test(x.w)]; return [t(a), t(b)];
  }, day(5));
  check(JSON.stringify(call) === "[[1,false],[1,true]]", "why call now skips a story led by another firm: " + JSON.stringify(call));
  check(/Stake up in Alpha/.test(got.why), "why call now names the bigger stake: " + got.why);
  check(/may only be under 1%/.test(got.text) && !/sold/i.test(got.text), "a dropped name is never called a sale");
  const head = (t) => got.heads.find((h) => h.startsWith(t)) || "";
  check(got.updated.holdings === day(20) && head("Listed Indian holdings").includes(got.newest), "holdings heading shows the newest filing date: " + head("Listed Indian holdings"));
  check(got.updated.deals === null && /No date/.test(head("Recent deals")) && /No date/.test(head("Identity")) && !got.heads.some((h) => h.includes(got.today)), "a section with no dated source says No date, never today");
  const f = { value: "TEST fact", url: "https://example.com/a", as_of: day(5) };
  await p.evaluate(([f, day0]) => {
    auth.admin = true; auth.session = { access_token: "t", expires_at: 4e9, user: {} };
    window.TEST = { holder_key: "test fund", name: "Test Fund", researched_at: day0, checked: [], brief: { basics: { founded: f }, news: [f], related: [{ name: "Test Holdco", grade: "reported", ...f }, { name: "Test AIF", grade: "confirmed", ...f }] } };
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/tearsheet.css"; document.head.appendChild(l);
    document.body.classList.add("tear-on"); document.body.insertAdjacentHTML("beforeend", '<div id="tear"><div class="ts-wrap"><article class="ts">' + ictBrief.html(TEST, null) + "</article></div></div>");
  }, [f, day(0)]);
  check(await p.locator(".ts-why").textContent().then((t) => t.includes("TEST fact")), "a brief with recent news says why to call");
  check((await p.locator(".ts-tree li").count()) === 2, "related entities show as a family");
  await p.locator("button[data-chk]").first().click(); await p.waitForTimeout(500);
  check(patches.length === 1 && patches[0].checked.length === 1 && (await p.locator('button[data-chk][aria-pressed="true"]').count()) > 0, "marking a fact saves it");
  const member = await p.evaluate(() => { auth.admin = false; const d = document.createElement("div"); d.innerHTML = ictBrief.html(TEST, null); return { buttons: d.querySelectorAll("button").length, ok: d.querySelectorAll(".ts-ok").length }; });
  check(member.buttons === 0 && member.ok > 0, "members see the mark but cannot change it");

  // Owner can take a brief away from members, and bring it back.
  await p.evaluate(() => { auth.admin = true; document.querySelector("#tear .ts").innerHTML = ictBrief.html(TEST, null); });
  check((await p.locator("button[data-hide]").count()) === 1, "owner has a Hide brief button");
  if (await p.locator("button[data-hide]").count()) { await p.locator("button[data-hide]").click(); await p.waitForTimeout(500); }
  check(patches.length === 2 && patches[1].hidden === true, "Hide brief saves hidden");

  // A signed-in member reads a brief they never asked for; a rejected token leaves the sheet as it was.
  const asked = []; let status = 200;
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  await ctx.route(/rest\/v1\/rpc\/investor_brief/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    asked.push(r.request().postDataJSON());
    r.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(status === 200 ? { holder_key: "test fund", slug: "test-fund", name: "Test Fund", researched_at: day(0), checked: [], brief: { news: [f] } } : { message: "No suitable key or wrong key type" }) });
  });
  const read = await p.evaluate(async () => {
    document.getElementById("tear").remove(); auth.admin = false; auth.session = null;
    window.Clerk = { session: { getToken: () => Promise.resolve("t") } };
    const row = await ictBrief.load(invKey("Test Fund"), "test-fund"), d = document.createElement("div"); d.innerHTML = row ? ictBrief.html(row, null) : "";
    return { key: invKey("Test Fund"), name: row && row.name, text: d.textContent, hide: d.querySelectorAll("[data-hide]").length };
  });
  check(read.name === "Test Fund" && asked[0] && asked[0].p_key === read.key && asked[0].p_slug === "test-fund", "a member gets the brief by key: " + JSON.stringify(asked[0]));
  check(/TEST fact/.test(read.text) && !/Talking points/.test(read.text) && !read.hide, "the member view has no talking points and no owner button");
  status = 401;
  await p.evaluate(() => ictInvestor.open(invKey("Test Fund"))); await p.waitForTimeout(1500);
  check((await p.locator("#ts-sheet .ts-kpis").count()) === 1 && (await p.locator("#ts-sheet .ts-brief").count()) === 0, "a rejected token leaves the sheet without the brief");
  await ctx.route(/fpi_registry\?select=last_seen/, (r) => r.fulfill({ headers: cors, contentType: "application/json", body: JSON.stringify([{ last_seen: day(3) + "T10:00:00Z" }]) }));
  await p.evaluate(() => { state.registry.set(invKey("Test Fund"), { reg_no: "TEST1", category: "I", status: "Registered" }); return ictInvestor.open(invKey("Test Fund")); }); await p.waitForTimeout(1500);
  const idHead = await p.locator("#ts-sheet h2", { hasText: "Identity" }).textContent();
  check(idHead.includes(await p.evaluate((d) => dmy(d), day(3))), "identity heading shows when the FPI register was last seen: " + idHead);
  // Researched investors: listed on My one-pager, badged on cards and profile rows, asked for once.
  let indexCalls = 0;
  await ctx.route(/rest\/v1\/rpc\/(my_research|brief_index)/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const index = /brief_index/.test(r.request().url()); if (index) indexCalls++;
    r.fulfill({ headers: cors, contentType: "application/json", body: JSON.stringify(index ? [{ holder_key: "test fund", slug: "test-fund", name: "Test Fund", researched_at: day(1) }, { holder_key: "zz unseen capital", slug: "zz-unseen", name: "ZZ Unseen Capital", researched_at: day(2) }] : []) });
  });
  status = 200;
  await p.evaluate(() => {
    ictInvestor.close(); localStorage.setItem("ict-onepagers", JSON.stringify([{ key: invKey("Test Fund"), name: "Test Fund", at: "2026-01-01" }]));
    setTab("onepager"); ictBrief.panel(document.getElementById("rq"));
  });
  await p.waitForTimeout(1500);
  const d1 = await p.evaluate((d) => dmy(d), day(1)), text = (sel) => p.evaluate((q) => (document.querySelector(q) || {}).textContent || "", sel);
  check((await text("#op-list")).includes("Researched " + d1), "the investor's card shows the research date");
  check((await text("#op-res")).includes("ZZ Unseen Capital"), "a researched firm not in the site data is listed under Researched");
  await p.evaluate(() => { document.getElementById("iq").value = "Test Fund"; setTab("investors"); renderInvestors(); ictBrief.panel(document.getElementById("rq")); });
  await p.waitForTimeout(800);
  check((await text("#investors tbody tr")).includes("Researched " + d1), "the profile row shows the research date: " + (await text("#investors tbody tr")).slice(0, 80));
  await p.evaluate(() => { document.getElementById("iq").value = "ZZ Unseen Capital"; renderInvestors(); });
  check(/ZZ Unseen Capital/.test(await text("#investors tbody tr")) && /Research brief only/.test(await text("#investors tbody tr")), "search finds a firm that only has a brief: " + await text("#investors"));
  await p.click("#investors tbody tr td >> nth=0"); await p.waitForFunction(() => /^\/investors\//.test(location.pathname), null, { timeout: 30000 }).catch(() => {});
  check(await p.evaluate(() => /^\/investors\/(zz-unseen|test-fund)$/.test(location.pathname) && document.querySelector("#tear") !== null), "and a click opens its one-pager: " + await p.evaluate(() => location.pathname));
  await p.evaluate(() => { ictInvestor.close(); document.getElementById("iq").value = ""; });
  check(indexCalls === 1, "the research list is asked for once: " + indexCalls);
  await p.evaluate(() => { setTab("onepager"); const b = document.querySelector('#op-res [data-k="zz unseen capital"]'); if (b) b.click(); }); await p.waitForTimeout(2000);
  check(await p.evaluate(() => location.pathname === "/investors/test-fund" || location.pathname === "/investors/zz-unseen"), "opening it goes to its page: " + await p.evaluate(() => location.pathname));
  const dossier = await p.evaluate(() => { ictInvestor.close(true); net.src = null; ensureNet(); net.firm = invKey("Test Fund"); setTab("firm"); renderFirm(); return !!document.getElementById("firm-tear"); });
  check(dossier, "the profile page has a Tear sheet button");
  // Review fixes: a shared slug shows nothing, a fetch date is not a source date, signing out clears the list.
  await ctx.route(/rest\/v1\/investor_briefs\?select=\*/, (r) => r.fulfill({ headers: cors, contentType: "application/json", body: JSON.stringify([{ holder_key: "a&b", slug: "a-b" }, { holder_key: "a b", slug: "a-b" }]) }));
  check(await p.evaluate(async () => { auth.admin = true; auth.session = { access_token: "t", expires_at: 4e9, user: {} }; return (await ictBrief.load(null, "a-b")) === null; }), "a slug shared by two briefs shows neither");
  const undatedDeal = await p.evaluate(() => {
    state.events = state.events.concat([{ id: "t1", title: "TEST undated deal", url: "https://example.com/d", published_at: null, fetched_at: new Date().toISOString(), source: "x", source_name: "x", event_type: "entry", event_types: ["entry"], investor: "Test Fund", target: "Alpha Limited", parties: [{ name: "Test Fund", role: "investor" }, { name: "Alpha Limited", role: "target" }] }]);
    net.src = null; ensureNet(); const x = ictInvestor.profile(invKey("Test Fund")); return { n: x.deals.length, at: x.updated.deals };
  });
  check(undatedDeal.n > 0 && undatedDeal.at === null, "a deal with no published date does not date the section: " + JSON.stringify(undatedDeal));
  await p.evaluate(() => { auth.admin = false; auth.session = null; window.Clerk = null; window.ictIndex = null; ictBrief.panel(document.getElementById("rq")); }); await p.waitForTimeout(800);
  check(await p.evaluate(() => !window.ictIndex), "a signed-out visitor gets no research list");
  // Funds and strategy come from research, each with its source.
  const sec = await p.evaluate(([f]) => {
    const of = (brief) => { const d = document.createElement("div"); d.innerHTML = ictBrief.html({ holder_key: "test fund", name: "Test Fund", researched_at: f.as_of, checked: [], brief }, null); const h = (t) => { const x = Array.from(d.querySelectorAll("h2")).find((e) => e.textContent.startsWith(t)); return x ? x.parentNode.textContent : ""; }; return { funds: h("Funds"), strategy: h("Strategy") }; };
    return { old: of({ news: [f] }), empty: of({ funds: [], strategy: {} }), full: of({ funds: [{ fund: "TEST Fund III", closed_year: 2021, raised: "USD 1 billion", stage: "investing", url: f.url, as_of: f.as_of }], strategy: { deal_size: { ...f, value: "USD 50-200 million" } } }) };
  }, [f]);
  check(/Not researched yet/.test(sec.old.funds) && /Not researched yet/.test(sec.old.strategy), "an older brief says funds and strategy are not researched yet");
  check(/Not found/.test(sec.empty.funds) && /Not found/.test(sec.empty.strategy), "researched and empty says Not found");
  check(/TEST Fund III/.test(sec.full.funds) && /closed 2021/.test(sec.full.funds) && /raised USD 1 billion/.test(sec.full.funds) && /investing/.test(sec.full.funds) && /as of/.test(sec.full.funds) && /source/.test(sec.full.funds), "a fund row shows its figures, date and source: " + sec.full.funds);
  check(/USD 50-200 million/.test(sec.full.strategy) && /Not found/.test(sec.full.strategy), "strategy shows the sourced fact and Not found for the rest");

  // GIFT City: from our copy of the IFSCA list, never a bare "No", and nothing claimed when the lookup fails.
  let ifsca = [{ name: "Test Fund", category: "Fund", sub_category: "FME", reg_date: null }], ifscaStatus = 200;
  await ctx.route(/ifsca_entities\?select=name/, (r) => r.fulfill({ status: ifscaStatus, headers: cors, contentType: "application/json", body: JSON.stringify(ifscaStatus === 200 ? ifsca : { message: "down" }) }));
  await ctx.route(/runs_latest\?select=finished_at&source=eq\.ifsca_directory/, (r) => r.fulfill({ headers: cors, contentType: "application/json", body: JSON.stringify([{ finished_at: day(2) + "T05:00:00Z" }]) }));
  const gift = async () => { await p.evaluate(() => { ictInvestor.close(); return ictInvestor.open(invKey("Test Fund")); }); await p.waitForTimeout(2500); return p.evaluate(() => { const dt = Array.from(document.querySelectorAll("#ts-sheet dt")).find((e) => /GIFT City/.test(e.textContent)); return dt ? dt.nextElementSibling.textContent : ""; }); };
  const listed = await p.evaluate((d) => dmy(d), day(2));
  let g = await gift(); check(/^Yes/.test(g) && g.includes(listed), "GIFT City says Yes with the list date: " + g);
  ifsca = []; g = await gift(); check(/^No match in IFSCA list/.test(g) && g.includes(listed), "no row says No match, with the list date: " + g);
  ifscaStatus = 500; g = await gift(); check(g === "Not checked", "a failed lookup says Not checked: " + g);

  // Print / Save PDF gives one A4 page, even with a full sheet and a long brief on it.
  await p.evaluate(([old, now]) => {
    const h = (company, period_end, pct) => ({ company, holder: "Test Fund", period_end, pct, symbol: "TESTSYM", category: "FPI", source: "xbrl" });
    state.holdings = Array.from({ length: 15 }, (_, i) => "Very Long Named Test Company Number " + i + " Limited").flatMap((c, i) => [h(c, old, 2 + i / 10), h(c, now, 3 + i / 10)]);
    state.events = state.events.concat(Array.from({ length: 10 }, (_, i) => ({ id: "p" + i, title: "TEST deal number " + i + " with a long headline that wraps onto a second line when it is printed on paper", url: "https://example.com/p" + i, published_at: now + "T00:00:00Z", fetched_at: now + "T00:00:00Z", source: "x", source_name: "x", event_type: "entry", event_types: ["entry"], investor: "Test Fund", target: "Target " + i, parties: [{ name: "Test Fund", role: "investor" }, { name: "Co Investor " + i + " Capital", role: "investor" }, { name: "Target " + i, role: "target" }] })));
    net.src = null; ensureNet(); ictInvestor.close(); return ictInvestor.open(invKey("Test Fund"));
  }, [day(120), day(20)]);
  await p.waitForTimeout(2500);
  await p.evaluate(([f]) => {
    const many = (n) => Array.from({ length: n }, (_, i) => ({ ...f, value: "TEST long fact number " + i + " with enough words to fill a printed line or two on paper", name: "Name " + i, grade: "reported", fund: "Fund " + i }));
    document.querySelector("#ts-sheet .ts-f").insertAdjacentHTML("beforebegin", ictBrief.html({ holder_key: "test fund", name: "Test Fund", researched_at: f.as_of, checked: [], brief: { news: many(12), leadership: many(8), india_deals: many(12), india_team: many(10), related: many(12), red_flags: many(4), funds: many(6), strategy: { sectors: f } } }, null));
  }, [f]);
  await p.emulateMedia({ media: "print" });
  const pages = ((await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
  const shown = await p.evaluate(() => ["Funds", "Strategy", "FPI health", "Identity"].filter((t) => { const h = Array.from(document.querySelectorAll("#ts-sheet h2")).find((e) => e.textContent.startsWith(t)); return h && h.offsetParent; }));
  await p.emulateMedia({ media: "screen" });
  check(pages === 1, "print is one A4 page: " + pages);
  check(shown.length === 4, "the printed page keeps funds, strategy, FPI health and identity: " + shown.join());
  if (shots) for (const w of [1200, 390]) { await p.setViewportSize({ width: w, height: 900 }); await p.screenshot({ path: shots + "/family-" + w + ".png" }); }
  check(!errors.length, "no page errors " + errors.join(" "));
  await browser.close(); srv.close(); console.log(bad ? bad + " problem(s)" : "one-pager test passed"); process.exit(bad ? 1 : 0);
})();
