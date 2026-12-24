/* Investor tear sheet: aggregator + renderer. Loaded the first time a tear sheet is opened (/investors/<slug>).
   It merges what the app already holds for one investor (stories, 1%+ stakes from shareholding filings, the NSDL FPI register,
   Wikidata/site facts, co-investor links) with an optional GLEIF record from /data/lei.json. It reads the app's own resolver
   (invKey, aliases) so an investor is the same entity here as on the Network and Investors tabs. Nothing is invented: a field
   with no source shows as "–" or is left out. */
(function () {
  "use strict";
  // The RBI ODI feed writes names as "Firm - ODI"; that suffix is a data-source tag, not part of the name.
  var cleanName = function (s) { return String(s || "").replace(/\s+[-\u2013]\s+ODI$/i, "").trim(); };
  var slugify = function (k) { return String(k).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "investor"; };

  // ---- slugs: stable, derived from the app's investor key ----
  var slugs = null, slugSig = "";
  function slugTable() {
    var sig = state.events.length + "|" + state.holdings.length + "|" + state.groups.size;
    if (slugs && slugSig === sig) return slugs;
    ensureNet();
    var keys = new Set(net.g.nodes.keys()); state.holdings.forEach(function (h) { keys.add(invKey(h.holder)); }); state.groups.forEach(function (g, k) { keys.add(k); });
    var by = new Map(), from = new Map();
    Array.from(keys).sort().forEach(function (k) { var base = slugify(k), s = base, i = 1; while (from.has(s) && from.get(s) !== k) s = base + "-" + (++i); from.set(s, k); by.set(k, s); });
    Object.keys(ALIAS).forEach(function (a) { var s = slugify(a); if (!from.has(s)) from.set(s, ALIAS[a]); });   // a fund that joined a group keeps its old address
    slugSig = sig; return (slugs = { by: by, from: from });
  }
  var slugOf = function (key) { return slugTable().by.get(key) || slugify(key); };
  var keyOfSlug = function (s) { return slugTable().from.get(String(s).toLowerCase()) || null; };

  // ---- GLEIF (optional, from the static file the pipeline writes) ----
  var leiMap = null, leiP = null;
  function loadLei() {
    return leiP || (leiP = fetch("/data/lei.json", { cache: "default" }).then(function (r) { return r.ok ? r.json() : { entries: [] }; }).catch(function () { return { entries: [] }; }).then(function (d) {
      leiMap = new Map(); (d.entries || []).forEach(function (e) { (e.names || []).concat([e.legalName]).forEach(function (n) { if (n) leiMap.set(invKey(n), e); }); }); return leiMap;
    }));
  }

  // The firm key also covers its subsidiaries, so a legal entity is used only when it carries the firm's own name:
  // "Bcp Topco Ix" must never head Blackstone's sheet.
  function leiFor(p) { var e = leiMap.get(p.key) || null; return e && baseKey(e.legalName) === baseKey(p.name) ? e : null; }

  // ---- aggregator ----
  function sideOf(e, key) {
    var ps = e.parties && e.parties.length ? e.parties : e.investor ? [{ name: e.investor, role: "investor" }] : [];
    var tname = e.target || (ps.find(function (p) { return p.role === "target"; }) || {}).name;
    if (tname && invKey(tname.trim()) === key) return null;                                  // the firm is the company invested in, not the investor
    var me = ps.find(function (p) { return invKey((p.name || "").trim()) === key; }); if (!me) return null;
    var side = function (x) { return x.role === "seller" ? "sell" : "buy"; };
    return { role: me.role === "seller" ? "Exit" : "Investment", alone: ps.filter(function (x) { return x.role !== "target" && side(x) === side(me); }).length === 1 };
  }
  // Each company this investor was named in: its newest filing we hold against the one before. A name can drop out
  // only because the stake fell under 1%, so that is never called a sale.
  function changes(key) {
    var byCo = new Map(), out = [];
    state.holdings.forEach(function (h) { var c = invKey(h.company); if (!byCo.has(c)) byCo.set(c, []); byCo.get(c).push(h); });
    byCo.forEach(function (rows) {
      if (!rows.some(function (h) { return invKey(h.holder) === key; })) return;
      var dates = Array.from(new Set(rows.map(function (h) { return h.period_end; }))).sort().reverse();
      if (dates.length < 2) return;
      var at = function (d) { return rows.find(function (h) { return h.period_end === d && invKey(h.holder) === key && +h.pct >= 1; }); };
      var now = at(dates[0]), was = at(dates[1]); if (!now && !was) return;
      var a = was ? +was.pct : null, b = now ? +now.pct : null; if (a === b) return;
      out.push({ company: titleCase((now || was).company), was: a, now: b, from: dates[1], to: dates[0] });
    });
    return out.sort(function (x, y) { return x.to < y.to ? 1 : -1; });
  }
  // Reasons to get in touch, only from what we hold: a deal or bigger stake in the last 90 days, or a licence running out.
  function whyNow(p, today) {
    // A story counts only when this firm leads it or its headline names it; a firm listed further down is not the reason to call.
    var ours = function (x) { return invKey(((x.e || {}).investor || "").trim()) === p.key || [p.name].concat(p.aka || []).some(function (n) { return n && x.title.toLowerCase().indexOf(n.toLowerCase()) >= 0; }); };
    var recent = function (d) { var days = (Date.parse(today) - Date.parse(String(d).slice(0, 10))) / 864e5; return days >= 0 && days <= 90; };
    var out = [], d = p.deals.find(function (x) { return recent(x.date) && ours(x); }), c = p.changes.find(function (x) { return recent(x.to) && x.now != null && (x.was == null || x.now > x.was); });
    if (d) out.push("Deal on " + dmy(d.date) + ": " + d.title);
    if (c) out.push("Stake " + (c.was == null ? "newly named" : "up") + " in " + c.company + " (" + c.now.toFixed(2) + "%)");
    var left = p.fpi && p.fpi.validUpto ? Math.round((Date.parse(String(p.fpi.validUpto).slice(0, 10)) - Date.parse(today)) / 864e5) : NaN;
    if (left < 0) out.push("FPI registration date has passed (" + dmy(p.fpi.validUpto) + ")");
    else if (left <= 180) out.push("FPI registration ends " + dmy(p.fpi.validUpto));
    return out;
  }
  // Everything we can tie to one group. Its own funds and holdings already share its key, so their deals and stakes are in the
  // totals once; funds it manages for others and group companies are only listed here.
  function groupOf(key) {
    var g = state.groups.get(key); if (!g) return null;
    var bare = function (x) { return baseKey(x || "").replace(/&/g, "and").replace(/\b(industries|enterprises)\b/g, "").replace(/\s+/g, " ").trim(); };
    var latest = new Map(); state.holdings.forEach(function (h) { var c = bare(h.company); if (!latest.has(c) || h.period_end > latest.get(c)) latest.set(c, h.period_end); });
    var cos = new Map(); g.members.forEach(function (m) { var c = bare(m.name); if ((m.relation === "part_of" || latest.has(c)) && !cos.has(c)) cos.set(c, { name: m.name, deals: 0, holders: 0 }); });
    state.holdings.forEach(function (h) { var c = bare(h.company), o = cos.get(c); if (o && h.period_end === latest.get(c) && +h.pct >= 1) o.holders++; });
    var into = state.events.filter(function (e) { var o = cos.get(bare(e.target)); if (o) o.deals++; return !!o; })
      .sort(function (a, b) { return (a.published_at || a.fetched_at) < (b.published_at || b.fetched_at) ? 1 : -1; });
    // Stakes and trades filed in the names of the funds it manages: shown on their own, never in the totals.
    var plain = function (x) { return baseKey(x || "").replace(/[^a-z0-9]+/g, " ").trim(); }, funds = new Set(g.members.filter(function (m) { return m.relation === "fund_of"; }).map(function (m) { return plain(m.name); })), seen = new Set();
    var isFund = function (x) { return funds.has(plain(x)) && invKey(x) !== key; };
    var stakes = !funds.size ? [] : state.holdings.filter(function (h) { var c = bare(h.company), k = c + "|" + plain(h.holder); return isFund(h.holder) && +h.pct >= 1 && h.period_end === latest.get(c) && !seen.has(k) && seen.add(k); }).sort(function (a, b) { return b.pct - a.pct; });
    var trades = !funds.size ? [] : state.events.filter(function (e) { return e.investor && isFund(e.investor); }).sort(function (a, b) { return (a.published_at || a.fetched_at) < (b.published_at || b.fetched_at) ? 1 : -1; });
    return { name: g.name, stakes: stakes, trades: trades, members: g.members, companies: Array.from(cos.values()).sort(function (a, b) { return b.deals - a.deals || b.holders - a.holders || a.name.localeCompare(b.name); }), into: into, regs: null };
  }
  // Registration numbers and dates of the group's own and managed names, once the two official lists have answered.
  function addRegs(p, regs) {
    p.group.regs = regs;
    var mine = new Set(p.group.members.filter(function (m) { return m.relation !== "related"; }).map(function (m) { return baseKey(m.name); })), own = regs.filter(function (x) { return mine.has(baseKey(x.name)); });
    p.fpiGroup = own.filter(function (x) { return x.list === "NSDL" && !x.gone; }).length || p.fpiGroup;
    var y = own.map(function (x) { return +String(x.on || "").slice(0, 4); }).filter(Boolean).sort()[0], s = p.metrics.since;
    if (y && (!s || y < s.year)) p.metrics.since = { year: y, basis: "first registration we found" };
  }
  function groupHtml(p) {
    var g = p.group; if (!g || g.members.length < 2) return "";
    var of = function (r) { return g.members.filter(function (m) { return m.relation === r; }); };
    var why = function (l) { return !l.length ? "" : '<p class="ts-none">How we know: ' + Array.from(new Set(l.map(function (m) { return m.rule; }).filter(Boolean))).map(esc).join("; ") + ".</p>"; };
    var regOf = function (m) { return (g.regs || []).filter(function (r) { return baseKey(r.name) === baseKey(m.name); }).map(function (r) { return (/^IFSC/.test(r.reg_no || "") ? "" : r.list + " ") + esc(r.reg_no || "") + (r.gone ? " (" + esc(r.gone) + ")" : ""); }).join(" · "); };
    var fundName = function (x) { return esc(smartCase(x).replace(/\b(absl|msci|ucits|plc|ifsc|amc|cdpq|cppib|bii|fih|hwic|gqg|icav|cit|hdfc|icici|ftse|saif|omers|lp|llc|llp|etf|vcc|aif|fpi|fii|fvci|mo|nasdaq|qia|ihc|rsc|i{1,3}|iv|vi{0,3})\b/gi, function (w) { return w.toUpperCase(); }).replace(/\bblackrock\b/gi, "BlackRock").replace(/\bishares\b/gi, "iShares")); };
    var list = function (title, note, l) { if (!l.length) return ""; return rows(title, note, l.map(function (m) { return "<li><b>" + fundName(m.name) + "</b><span>" + regOf(m) + "</span></li>"; }), why(l)); };
    var rows = function (title, note, li, end) { var ul = function (x) { return '<ul class="ts-co ts-grp">' + x.join("") + "</ul>"; };
      return "<section><h2>" + title + " <small>" + li.length + " · " + note + "</small></h2>" + ul(li.length > 15 ? li.slice(0, 12) : li) + (li.length > 15 ? '<details class="ts-more"><summary>Show ' + (li.length - 12) + " more</summary>" + ul(li.slice(12)) + "</details>" : "") + end + "</section>"; };
    var many = function (n, w) { return n ? nfmt(n) + " " + w + (n === 1 ? "" : "s") : ""; };
    var cos = g.companies.length ? "<section><h2>Group companies <small>" + g.companies.length + ' · not in the totals above</small></h2><ul class="ts-co ts-grp">' + g.companies.map(function (c) { return "<li>" + coLink(c.name) + "<span>" + ([many(c.deals, "foreign deal stor").replace(/stors$/, "stories").replace(/stor$/, "story"), many(c.holders, "foreign holder") + (c.holders ? " of 1%+" : "")].filter(Boolean).join(" · ") || "Nothing found yet") + "</span></li>"; }).join("") + "</ul>" + why(of("part_of")) + "</section>" : "";
    var stories = function (title, l) { return l.length ? "<section><h2>" + title + " <small>newest first · " + l.length + " in all</small></h2><ul class=\"ts-d\">" + l.slice(0, 8).map(function (e) { var a = amountCr(e); return '<li><div class="d1"><span class="dt">' + dmy(e.published_at || e.fetched_at) + "</span>" + grade(srcOf(e)[1] === "news" ? "C" : "A") + '<span class="amt">' + (a && a.usd != null && FIRM.has(e.deal_stage) ? money(a.usd) : "") + '</span></div><a href="' + safeUrl(e.url) + '" target="_blank" rel="noopener">' + esc(e.title) + '</a><div class="src">' + esc(srcOf(e)[0]) + " · " + (e.target ? coLink(e.target) : "") + "</div></li>"; }).join("") + "</ul></section>" : ""; };
    var into = stories("Foreign deals in group companies", g.into);
    var fundStakes = g.stakes.length ? rows("Stakes held by its funds", "1%+, latest filing, not in the totals above", g.stakes.map(function (h) { return "<li><b>" + coLink(titleCase(h.company)) + "</b><span>" + (+h.pct).toFixed(2) + "% · " + fundName(h.holder) + " · " + dmy(h.period_end) + "</span></li>"; }), "") : "", fundDeals = stories("Deals by its funds", g.trades);
    var left = list("Own funds and holdings", "counted in the totals above", of("vehicle_of")), managed = list("Funds it manages", "not in the totals above", of("fund_of")), other = list("Same name, link not stated", "not in the totals above", of("related"));
    return '<section class="ts-group" aria-label="The whole group"><h2>The whole group <small>names we found, not a full list</small></h2><div class="ts-grid"><div class="ts-col">' + (fundStakes || fundDeals ? fundStakes + fundDeals + left + '</div><div class="ts-col">' + managed + other + cos + into : cos || into ? left + managed + other + '</div><div class="ts-col">' + cos + into : left + '</div><div class="ts-col">' + managed + other) + "</div></div></section>";
  }
  // Fund sizes as reported in the news: the firm's own fund, with an amount. The same size reported again within 200 days is one fund.
  function fundSizes(stories, key) {
    var out = [];
    stories.filter(function (e) {
      var a = amountCr(e), first = String(e.investor || "").toLowerCase().split(/[^a-z0-9]+/)[0], t = e.title || "";
      return a && a.usd && (e.event_types || []).includes("fund_launch") && first && invKey(e.investor.trim()) === key && t.toLowerCase().includes(first) && /\bfunds?\b|\brais/i.test(t) && !/\binvestment\b|\bbacking\b|\binvests (rs|inr|usd|₹|\$)/i.test(t);
    }).sort(function (a, b) { return (a.published_at || a.fetched_at) < (b.published_at || b.fetched_at) ? 1 : -1; }).forEach(function (e) {
      var usd = amountCr(e).usd, day = Date.parse(e.published_at || e.fetched_at);
      if (!out.some(function (x) { return Math.abs(x.usd / usd - 1) < 0.03 && Math.abs(Date.parse(x.date) - day) < 200 * 864e5; })) out.push({ usd: usd, date: e.published_at || e.fetched_at, title: e.title, url: e.url, planned: !FIRM.has(e.deal_stage) || /\bplans?\b/i.test(e.title) });
    });
    return out;
  }
  // "Appropriately Regulated Fund (12) · Pension Fund (1)", most common first.
  function typeList(rows) {
    var m = new Map(); rows.forEach(function (r) { if (r.sub_category) m.set(r.sub_category, (m.get(r.sub_category) || 0) + 1); });
    var l = Array.from(m.entries()).sort(function (a, b) { return b[1] - a[1]; }), rest = l.slice(3).reduce(function (n, x) { return n + x[1]; }, 0);
    return l.slice(0, 3).map(function (x) { return x[0] + (rows.length > 1 ? " (" + nfmt(x[1]) + ")" : ""); }).join(" · ") + (rest ? " · other types (" + nfmt(rest) + ")" : "");
  }
  function profile(key) {
    ensureNet();
    var n = net.g.nodes.get(key), reg = state.registry.get(key), w = state.profiles.get(key);
    var seenCo = new Set();                                                    // filings spell a company two ways ("Ltd" and "Limited"): count it once
    var holds = firmStakes(key).holds.filter(function (h) { return +h.pct >= 1; }).sort(function (a, b) { return b.pct - a.pct; }).filter(function (h) { var k = invKey(h.company); if (seenCo.has(k)) return false; seenCo.add(k); return true; });
    if (!n && !holds.length && !reg && !w && !state.groups.has(key)) return null;
    var deals = [];
    (n ? Array.from(n.stories) : []).forEach(function (e) {
      var s = sideOf(e, key); if (!s) return;
      var a = amountCr(e), kind = srcOf(e)[1];
      deals.push({ e: e, title: e.title, url: e.url, date: e.published_at || e.fetched_at, target: e.target || "", role: s.role, alone: s.alone, usd: a ? a.usd : null, firm: FIRM.has(e.deal_stage), stage: e.deal_stage || "", grade: kind === "news" ? "C" : "A", source: srcOf(e)[0], sector: sectorOf(e), types: e.event_types || [] });
    });
    deals.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    var disclosed = deals.filter(function (d) { return d.usd != null && d.firm; });
    // Sector allocation: by value where several deals carry an amount that is this firm's alone, otherwise by number of deals.
    var bySec = new Map(); deals.forEach(function (d) { var s = bySec.get(d.sector) || { sector: d.sector, n: 0, usd: 0 }; s.n++; if (d.usd != null && d.firm && d.alone) s.usd += d.usd; bySec.set(d.sector, s); });
    var secs = Array.from(bySec.values()), valued = disclosed.filter(function (d) { return d.alone; }).length >= 3, basis = valued ? "value" : "count";
    secs.sort(function (a, b) { return (valued ? b.usd - a.usd : b.n - a.n) || b.n - a.n; });
    var named = secs.filter(function (s) { return s.sector !== "Other"; }), top = (named[0] || secs[0] || {}).sector || null;
    var firstDeal = deals.length ? deals[deals.length - 1].date : null, regYear = reg && reg.reg_year ? +reg.reg_year : null, dealYear = firstDeal ? +String(firstDeal).slice(0, 4) : null;
    var since = regYear && (!dealYear || regYear <= dealYear) ? { year: regYear, basis: "NSDL FPI registration" } : dealYear ? { year: dealYear, basis: "first deal in our data" } : null;
    var lead = function (e) { return invKey((e.investor || "").trim()) === key; };   // a story's country and type describe its main investor, not the partners
    var cc = new Map(); (n ? Array.from(n.stories) : []).forEach(function (e) { if (e.investor_country && lead(e) && sideOf(e, key)) cc.set(e.investor_country, (cc.get(e.investor_country) || 0) + 1); });
    var storyCountry = Array.from(cc.entries()).sort(function (a, b) { return b[1] - a[1]; })[0];
    // Co-investors: other investors named on the same side of the same stories (the network graph links investors to the company, not to each other).
    var cm = new Map();
    deals.forEach(function (d) {
      var mine = d.role === "Exit" ? "sell" : "buy";
      (d.e.parties || []).forEach(function (x) {
        if (x.role === "target") return; var k = invKey((x.name || "").trim()); if (!k || k === key || (x.role === "seller" ? "sell" : "buy") !== mine) return;
        var nd = net.g.nodes.get(k); if (!nd || isCompany(nd)) return; var o = cm.get(k) || { key: k, name: nd.name, stories: 0 }; o.stories++; cm.set(k, o);
      });
    });
    var co = Array.from(cm.values()).sort(function (a, b) { return b.stories - a.stories || a.name.localeCompare(b.name); }).slice(0, 8).map(function (c) { return { key: c.key, name: c.name, slug: slugOf(c.key), stories: c.stories }; });
    var name = cleanName(!n && state.groups.has(key) ? state.groups.get(key).name : n ? n.name : titleCase((holds[0] && holds[0].holder) || (reg && reg.holder) || key));
    // Each section is dated from its own source; null when the source carries no date.
    var day = function (d) { return d ? String(d).slice(0, 10) : null; };
    var updated = { holdings: day(holds.map(function (h) { return h.period_end || ""; }).sort().pop()), deals: day(deals.map(function (d) { return d.e.published_at || ""; }).sort().pop()), fpi: day(reg && reg.last_seen) };
    return {
      updated: updated, changes: changes(key), group: groupOf(key),
      key: key, slug: slugOf(key), name: name, aka: n ? Array.from(n.names.keys()).map(cleanName).filter(function (x, i, a) { return x && x.toLowerCase() !== name.toLowerCase() && a.findIndex(function (y) { return y.toLowerCase() === x.toLowerCase(); }) === i; }).slice(0, 6) : [],
      country: (w && w.country) || (storyCountry ? countryName(storyCountry[0]) : "") || (reg && reg.country ? countryName(reg.country) : ""),
      hq: (w && w.headquarters) || "", website: w && /^https?:\/\//.test(w.website || "") ? w.website : "", parent: (w && (w.owner || w.parent)) || "", founded: w && w.inception ? String(w.inception).slice(0, 4) : (w && w.site_founded) || "",
      fpi: reg ? { category: reg.category || "", sub: reg.sub_category || "", regNo: reg.reg_no || "", year: reg.reg_year || null, validUpto: reg.valid_upto || "", status: reg.status || "" } : null,
      metrics: { disclosed: disclosed.length, deals: deals.length, stakes: holds.length, topSector: top, since: since },
      holdings: holds.map(function (h) { return { company: titleCase(h.company), symbol: h.symbol || "", pct: +h.pct, asOf: h.period_end, category: h.category || "" }; }),
      funds: fundSizes(n ? Array.from(n.stories) : [], key), deals: deals, sectors: secs.filter(function (s) { return !valued || s.usd > 0; }).slice(0, 7), sectorBasis: basis, coinvestors: co,
      type: n ? (function () { var m = new Map(); Array.from(n.stories).forEach(function (e) { if (e.investor_type && lead(e) && sideOf(e, key)) m.set(e.investor_type, (m.get(e.investor_type) || 0) + 1); }); var t = Array.from(m.entries()).sort(function (a, b) { return b[1] - a[1]; })[0]; return t ? INV_TYPES[t[0]] || "" : ""; })() : ""
    };
  }

  // ---- renderer ----
  var smartCase = function (s) { s = String(s || ""); return s && s === s.toUpperCase() && /[A-Z]{3}/.test(s) ? titleCase(s.toLowerCase()) : s; };
  var money = function (usd) { return usd == null ? "–" : fmtUsd(usd); };
  var addrLine = function (a) { return a ? [].concat(a.lines || [], [a.city, a.region, a.postalCode, a.country]).filter(Boolean).join(", ") : ""; };
  var grade = function (g) { return '<span class="ts-g ' + g.toLowerCase() + '" title="' + (g === "A" ? "Grade A: exchange, regulator or filed document" : "Grade C: reported in the news, not confirmed by a filing") + '">' + g + "</span>"; };
  // From our copy of the IFSCA list, by exact name. A missing row is not proof of absence, so it is never a bare "No".
  function giftText(g, group) {
    var own = group && group.regs ? group.regs.filter(function (r) { return r.list === "IFSCA" && !r.gone; }).length : 0;
    if (own) return "Yes · " + own + " registration" + (own === 1 ? "" : "s") + " in this group";
    if (!g) return "Not checked";
    var r = g.rows[0];
    return (r ? "Yes" + (r.sub_category || r.category ? " · " + esc(r.sub_category || r.category) : "") : "No match in IFSCA list") + " · " + (g.at ? "list read " + dmy(g.at) : "list date unknown");
  }
  function html(p, lei, ifsca) {
    var legal = lei ? smartCase(lei.legalName) : p.name, f = p.fpi, now = new Date().toISOString().slice(0, 10);
    var initials = legal.split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join("").toUpperCase() || "?";
    var place = [lei && lei.headquarters && lei.headquarters.city ? smartCase(lei.headquarters.city) : p.hq, p.country].filter(function (x, i, a) { return x && a.indexOf(x) === i; }).join(", ");
    var badges = [
      lei ? '<span class="ts-b lei" title="Legal Entity Identifier, from GLEIF">LEI ' + esc(lei.lei) + "</span>" : "",
      place ? '<span class="ts-b">' + esc(place) + "</span>" : "",
      f ? '<span class="ts-b reg" title="' + esc(f.sub || "SEBI-registered foreign portfolio investor") + '">NSDL ' + (f.category ? "Cat " + esc(f.category) + " " : "") + "FPI" + (f.status && f.status !== "Registered" ? " · " + esc(f.status) : "") + "</span>" : p.fpiGroup ? '<span class="ts-b reg" title="FPIs in NSDL\'s register whose name starts with this name">' + nfmt(p.fpiGroup) + " registered FPI" + (p.fpiGroup === 1 ? "" : "s") + (p.group && p.group.regs ? " in this group" : " under this name") + "</span>" : '<span class="ts-b off" title="No FPI in NSDL\'s register has exactly this name. Its funds may be registered under other names.">No FPI matched by name</span>',
      (ifsca || []).slice(0, 2).map(function (x) { return '<span class="ts-b reg" title="IFSCA directory">IFSCA · ' + esc(x.sub_category || x.category) + "</span>"; }).join(""),
      p.website ? '<a class="ts-b link" href="' + safeUrl(p.website) + '" target="_blank" rel="noopener">' + esc(p.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")) + " ↗</a>" : ""].join("");
    var m = p.metrics, kpi = function (l, v, s) { return '<div class="ts-k"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s">' + s + "</div></div>"; };
    var byFunds = p.group ? p.group.stakes.length : 0;
    var kpis = kpi("Disclosed deals", nfmt(m.disclosed), nfmt(m.deals) + " stor" + (m.deals === 1 ? "y" : "ies") + " in all") + kpi("Listed stakes (1%+)", nfmt(m.stakes), m.stakes ? "Filed shareholding patterns" : byFunds ? "In its own name; " + byFunds + " held by its funds" : "None filed") +
      kpi("Top sector", m.topSector ? esc(m.topSector) : "–", p.sectorBasis === "value" ? "By disclosed value" : "By number of deals") + kpi("Active since", m.since ? m.since.year : "–", m.since ? esc(m.since.basis) : "No registration or deal found");
    var hold = p.holdings.length ? '<table class="ts-t" data-csv="skip"><thead><tr><th>Company</th><th class="n">Stake</th><th class="n">As of</th><th><span class="ts-vh">Grade</span></th></tr></thead><tbody>' + p.holdings.slice(0, 12).map(function (h) { return "<tr><td>" + coLink(h.company) + (h.symbol ? ' <span class="ts-sym">' + esc(h.symbol) + "</span>" : "") + '</td><td class="n">' + h.pct.toFixed(2) + '%</td><td class="n">' + dmy(h.asOf) + "</td><td>" + grade("A") + "</td></tr>"; }).join("") + "</tbody></table>" + (p.holdings.length > 12 ? '<p class="ts-more">+ ' + (p.holdings.length - 12) + " more in the app</p>" : "") : '<p class="ts-none">' + (byFunds ? "None in its own name. Stakes held by its funds (" + byFunds + ") are listed under The whole group." : "No holding of 1% or more found in the shareholding filings we read.") + "</p>";
    var deals = p.deals.length ? '<ul class="ts-d">' + p.deals.slice(0, 8).map(function (d) { return "<li><div class=\"d1\"><span class=\"ts-role " + d.role.toLowerCase() + "\">" + d.role + "</span><span class=\"dt\">" + dmy(d.date) + "</span>" + grade(d.grade) + '<span class="amt">' + (d.usd != null && d.firm ? money(d.usd) : "") + "</span></div><a href=\"" + safeUrl(d.url) + '" target="_blank" rel="noopener">' + esc(d.title) + '</a><div class="src">' + esc(d.source) + (d.target ? " · " + coLink(d.target) : "") + termsOf(d.e).map(function (x) { return " · " + esc(x); }).join("") + "</div></li>"; }).join("") + "</ul>" : '<p class="ts-none">No deals naming this investor in our stories.</p>';
    var max = Math.max.apply(null, p.sectors.map(function (s) { return p.sectorBasis === "value" ? s.usd : s.n; }).concat([1]));
    var sec = p.sectors.length ? p.sectors.map(function (s) { var v = p.sectorBasis === "value" ? s.usd : s.n; return '<div class="ts-s"><span class="nm">' + esc(s.sector) + '</span><span class="bar"><i style="width:' + Math.max(3, v / max * 100) + '%"></i></span><span class="vl">' + (p.sectorBasis === "value" ? money(s.usd) : nfmt(s.n) + " deal" + (s.n === 1 ? "" : "s")) + "</span></div>"; }).join("") : '<p class="ts-none">No sector to show.</p>';
    var co = p.coinvestors.length ? '<ul class="ts-co">' + p.coinvestors.map(function (c) { return '<li><a href="/investors/' + esc(c.slug) + '" data-ts="' + esc(c.key) + '">' + esc(c.name) + "</a><span>" + c.stories + " shared stor" + (c.stories === 1 ? "y" : "ies") + "</span></li>"; }).join("") + "</ul>" : '<p class="ts-none">No co-investors named on the same stories.</p>';
    var why = whyNow(p, now);
    var at = function (label, d) { return d ? label + " " + dmy(d) : "No date"; };
    var pc = function (v) { return v == null ? "not named" : v.toFixed(2) + "%"; };
    var changed = p.changes.length ? '<ul class="ts-co">' + p.changes.slice(0, 8).map(function (c) {
      var up = c.now != null && (c.was == null || c.now > c.was);
      return "<li>" + coLink(c.company) + "<span>" + pc(c.was) + " → " + pc(c.now) + (up ? " ▲" : " ▼") + " · " + dmy(c.from) + " to " + dmy(c.to) + (c.now == null ? " · may only be under 1%" : "") + "</span></li>";
    }).join("") + "</ul>" : '<p class="ts-none">No earlier filing to compare yet, or no change in the filings we hold.</p>';
    var facts = [["Legal name", lei ? esc(lei.legalName) : ""], ["Registered address", lei ? esc(addrLine(lei.legalAddress)) : ""], ["Headquarters", lei && lei.headquarters ? esc(addrLine(lei.headquarters)) : ""], ["Jurisdiction", lei ? esc(lei.jurisdiction || "") : ""],
      ["Parent (GLEIF)", lei && lei.directParent ? esc(smartCase(lei.directParent.legalName)) + " · " + esc(lei.directParent.lei) : ""], ["Ultimate parent (GLEIF)", lei && lei.ultimateParent ? esc(smartCase(lei.ultimateParent.legalName)) : ""], ["Owner or parent (Wikidata)", esc(p.parent)],
      ["NSDL registration", f && f.regNo ? esc(f.regNo) + (f.validUpto ? " · valid to " + dmy(f.validUpto) : "") : ""], ["Fund type (NSDL)", esc(p.fundTypes || (f && f.sub) || "")], ["Founded", esc(p.founded)], ["GIFT City (IFSC)", giftText(p.gift, p.group)]].filter(function (r) { return r[1]; });
    var fx = facts.length ? "<dl class=\"ts-dl\">" + facts.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>" : '<p class="ts-none">No registry facts found.</p>';
    var funds = !p.funds.length ? "" : '<section><h2>Fund sizes reported <small>newest first</small></h2><ul class="ts-co">' + p.funds.slice(0, 6).map(function (x) { return '<li><a href="' + safeUrl(x.url) + '" target="_blank" rel="noopener">' + esc(x.title) + "</a><span>" + money(x.usd) + (x.planned ? " · planned" : "") + " · " + dmy(x.date) + "</span></li>"; }).join("") + '</ul><p class="ts-none">From news reports, as stated. A first close is part of the final size. A fund may invest outside India too.</p></section>';
    return '<article class="ts" id="ts-sheet" aria-label="Investor tear sheet for ' + esc(legal) + '">' +
      '<header class="ts-h"><div class="ts-av" aria-hidden="true">' + esc(initials) + '</div><div class="ts-id"><h1 tabindex="-1">' + esc(legal) + '</h1><div class="ts-badges">' + badges + "</div>" + (p.aka.length ? '<div class="ts-aka">Also written as ' + p.aka.map(esc).join(" · ") + "</div>" : "") + (p.type ? '<div class="ts-aka">' + esc(p.type) + "</div>" : "") + '</div><div class="ts-brand"><b>Indian Capital Tracker</b><span>Investor tear sheet · ' + dmy(now) + "</span></div></header>" +
      (why.length ? '<p class="ts-why"><b>Why call now</b> ' + why.map(esc).join(" · ") + "</p>" : "") +
      '<section class="ts-kpis" aria-label="Key figures">' + kpis + "</section>" +
      '<div class="ts-grid"><div class="ts-col"><section><h2>Listed Indian holdings <small>1%+ stakes · ' + at("latest filing", p.updated.holdings) + '</small></h2>' + hold + "</section><section><h2>What changed <small>between filings</small></h2>" + changed + "</section><section><h2>Recent deals <small>newest first · " + at("latest", p.updated.deals) + "</small></h2>" + deals + "</section></div>" +
      '<div class="ts-col"><section><h2>Sector allocation</h2>' + sec + "</section><section><h2>Top co-investors</h2>" + co + "</section><section><h2>Identity &amp; registration <small>" + at("FPI register seen", p.updated.fpi) + "</small></h2>" + fx + "</section>" + funds + "</div></div>" + groupHtml(p) +
      '<footer class="ts-f">Sources: ' + ["news and exchange stories", p.holdings.length ? "shareholding-pattern filings (NSE/BSE XBRL)" : "", f ? "SEBI/NSDL FPI register" : "", lei ? "GLEIF (lei " + esc(lei.checkedOn || "") + ")" : "", p.parent || p.hq ? "Wikidata" : ""].filter(Boolean).join(", ") + ". Grade A = filed or exchange record; Grade C = news report. Deals marked disclosed have an amount and an agreed or completed stage. Links between firms are not ownership records. Not investment advice. <span class='ts-ponly'>Lists are cut to fit one page; the full page is on the site. </span>indiancapitaltracker.com/investors/" + esc(p.slug) + "</footer></article>";
  }

  // ---- the page overlay ----
  var el = null, cssP = null, lastFocus = null, current = null;
  function css() { return cssP || (cssP = new Promise(function (ok) { var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/tearsheet.css"; l.onload = l.onerror = ok; document.head.appendChild(l); })); }
  function script(src) { return new Promise(function (ok, no) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  function shell() {
    if (el) return el;
    el = document.createElement("div"); el.id = "tear"; el.setAttribute("role", "region"); el.setAttribute("aria-label", "Investor tear sheet");
    el.innerHTML = '<div class="ts-wrap"><div class="ts-bar"><button type="button" class="ts-btn" id="ts-back">← Back to the tracker</button><div class="ts-tools"><span id="ts-msg" role="status" aria-live="polite"></span><button type="button" class="ts-btn" id="ts-research" hidden>Research</button><button type="button" class="ts-btn" id="ts-link">Copy link</button><button type="button" class="ts-btn" id="ts-png">Copy PNG</button><button type="button" class="ts-btn" id="ts-print">Print / Save PDF</button></div></div><div class="fl-slot" id="ts-follow"></div><div id="ts-body"></div></div>';
    document.body.appendChild(el);
    el.querySelector("#ts-back").onclick = function () { close(true); };
    el.querySelector("#ts-print").onclick = function () { if (!needLogin("Sign in to save this as a PDF")) window.print(); };
    el.querySelector("#ts-png").onclick = copyPng;
    el.querySelector("#ts-link").onclick = function () { copyLink(location.origin + location.pathname, this); };
    el.querySelector("#ts-research").hidden = !(auth.admin || (window.Clerk && Clerk.session));
    el.querySelector("#ts-research").onclick = function () { var c = current; if (c) briefJs().then(function () { return ictBrief.request(c.name, c.key, c.slug); }).then(say); };
    el.addEventListener("click", function (e) { var a = e.target.closest("a[data-ts]"); if (a && !(e.metaKey || e.ctrlKey || e.shiftKey)) { e.preventDefault(); open(a.dataset.ts, { push: true }); } });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !el.hidden && !document.querySelector(".cmdk:not([hidden])")) close(true); });
    return el;
  }
  function say(t) { var m = el.querySelector("#ts-msg"); m.textContent = t; clearTimeout(say.t); say.t = setTimeout(function () { m.textContent = ""; }, 3500); }
  function copyPng() {
    var node = el.querySelector("#ts-sheet"); if (!node) return; say("Making the image…");
    (window.htmlToImage ? Promise.resolve() : script("/vendor/html-to-image.js")).then(function () { return htmlToImage.toBlob(node, { pixelRatio: 2, backgroundColor: "#0B0E14", skipFonts: true, cacheBust: false }); }).then(function (blob) {
      if (!blob) throw new Error("no image");
      if (navigator.clipboard && window.ClipboardItem) return navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]).then(function () { say("Copied to the clipboard"); });
      throw new Error("clipboard images are not supported here");
    }).catch(function () {
      return htmlToImage.toBlob(node, { pixelRatio: 2, backgroundColor: "#0B0E14", skipFonts: true }).then(function (blob) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = (current ? current.slug : "tear-sheet") + ".png"; document.body.appendChild(a); a.click(); a.remove(); say("Saved as an image file"); });
    }).catch(function () { say("Could not make the image. Use Print / Save PDF instead."); });
  }
  var briefJs = function () { return window.ictBrief ? Promise.resolve() : loadScript("/research-brief.js"); };
  var seq = 0;
  // The saved research brief, if the signed-in owner has one for this investor. Resolves to null on any failure: the sheet still works.
  // On a direct link or refresh, sign-in is still loading: wait for it, or the answer is wrongly "nothing".
  function signedIn() {
    var before = false; try { before = !!localStorage.getItem("ict-owner-signin"); } catch (e) {}
    return window.ictSession || (before ? loadScript("/owner-auth.js").then(function () { return window.ictSession; }) : Promise.resolve());
  }
  function brief(key, slug) {
    return signedIn().then(function () {
      if (!auth.session && !(window.Clerk && Clerk.session)) return null;
      return briefJs().then(function () { return ictBrief.load(key, slug); });
    }).catch(function () { return null; });
  }
  // The newest stories are enough to draw with; all = true also waits for the older ones.
  function ready(all) { return new Promise(function (ok) { (function t(n) { if (state.events && state.events.length && state.holdReady && (!all || state.eventsAll)) return ok(true); if (n > 960) return ok(false); setTimeout(function () { t(n + 1); }, 250); })(0); }); }
  // The empty sheet with its loading lines. Company pages (company.js) open in it too; research is for investors only.
  function frame(label) {
    shell(); el.hidden = false; el.scrollTop = 0; document.body.classList.add("tear-on"); lastFocus = lastFocus || document.activeElement; el.setAttribute("aria-label", label);
    var mine = ++seq, body = el.querySelector("#ts-body"), wait = document.getElementById("tear-wait"); current = null;
    el.querySelector("#ts-research").style.display = label === "Company page" ? "none" : ""; el.querySelector("#ts-follow").innerHTML = "";
    body.innerHTML = '<div class="ts"><div class="ts-load" aria-busy="true"><i></i><i></i><i></i></div></div>'; if (wait) wait.remove();
    return { body: body, css: css(), ready: ready, live: function () { return mine === seq && !el.hidden; }, name: function (s) { current = { slug: s }; } };
  }
  function open(target, o) {
    o = o || {}; var isSlug = !!o.slug, body = frame("Investor tear sheet").body, mine = seq; el.querySelector("#ts-research").textContent = "Research";
    return Promise.all([css(), ready(), loadLei()]).then(function go(r) {
      if (mine !== seq) return;   // another page was opened meanwhile
      if (!r[1]) { body.innerHTML = '<div class="ts"><p class="ts-none">The data did not load. Reload to try again.</p></div>'; return; }
      var key = isSlug ? keyOfSlug(target) : target, p = key && profile(key);
      // Named only in older stories? Do not say "not found" before they are in.
      if (!p && !state.eventsAll) return ready(true).then(function (ok) { if (mine === seq) return go([r[0], ok]); });
      if (!p) return brief(isSlug ? null : key, String(target)).then(function (row) {
        if (mine !== seq) return;
        if (!row) return notFound();
        return ictBrief.registry(row.name, row.holder_key || invKey(row.name)).then(function (fpi) {
          if (mine !== seq) return;
          current = { name: row.name, slug: row.slug || String(target), key: row.holder_key };
          body.innerHTML = '<article class="ts" id="ts-sheet" aria-label="Research brief for ' + esc(row.name) + '"><h1 tabindex="-1">' + esc(row.name) + "</h1>" + ictBrief.html(row, fpi) + '<footer class="ts-f">Not investment advice.</footer></article>';
          el.querySelector("#ts-research").textContent = "Research again"; document.title = row.name + " · Research brief · Indian Capital Tracker";
          if (o.push) history.pushState({ tear: current.key }, "", "/investors/" + current.slug);
          body.querySelector("h1").focus({ preventScroll: true });
        });
      });
      function notFound() { document.title = "Investor not found · Indian Capital Tracker"; body.innerHTML = '<div class="ts"><h1 tabindex="-1">No investor found for “' + esc(String(target)) + '”</h1><p class="ts-none">It may be spelled differently, or no story or filing names it yet. <a href="/" data-home>Go to the tracker</a>.</p></div>'; }
      current = p; if (window.savePager) savePager(p.key, p.name); var lei = leiFor(p), found = null, extra = null;
      // Redrawn when late data arrives, so the brief is put back each time.
      var draw = function () {
        var note = function (t) { body.querySelector("#ts-sheet").insertAdjacentHTML("afterbegin", '<p class="ts-none" role="status">' + t + "</p>"); };
        body.innerHTML = html(p, lei, found); if (extra) body.querySelector(".ts-f").insertAdjacentHTML("beforebegin", extra());
        if (!state.eventsAll) note('<span class="ts-partial">Older stories are still loading. Deal counts may go up.</span>');
        if (state.holdFailed) note("Holdings did not load, so stakes shown here are not complete. Reload to try again.");
      };
      draw();
      part("/follow.js", function () { if (current && current.key === p.key) el.querySelector("#ts-follow").innerHTML = ictFollow.button("investor", p.key, p.name); });
      // Registration numbers of the group's own and managed names, from both official lists.
      if (p.group && p.group.members.length > 1) {
        api("group_regs?select=list,name,reg_no,on:on_date,gone&order=reg_no&limit=1000&canonical=eq." + encodeURIComponent(p.group.name)).then(function (r) {
          if (!current || current.key !== p.key || !p.group) return;
          addRegs(p, r); draw();
          var mine = new Set(p.group.members.filter(function (m) { return m.relation !== "related"; }).map(function (m) { return baseKey(m.name); })), nos = r.filter(function (x) { return x.list === "NSDL" && !x.gone && mine.has(baseKey(x.name)); }).map(function (x) { return x.reg_no; }), parts = [];
          for (var i = 0; i < nos.length; i += 100) parts.push(api("fpi_registry?select=sub_category&reg_no=in.(" + nos.slice(i, i + 100).map(encodeURIComponent).join(",") + ")"));
          return Promise.all(parts).then(function (x) { if (current && current.key === p.key && nos.length) { p.fundTypes = typeList([].concat.apply([], x)); draw(); } });
        }).catch(function () {});   // the names stay, without numbers
      }
      if (!p.fpi && !(p.group && p.group.members.length > 1) && p.name.length > 2) api("fpi_registry?select=reg_no,sub_category&status=eq.Registered&limit=1000&name=ilike." + encodeURIComponent(p.name.replace(/[*%_,()]/g, " ").trim() + " *"))
        .then(function (rows) { if (current && current.key === p.key && Array.isArray(rows) && rows.length) { p.fpiGroup = rows.length; p.fundTypes = typeList(rows); draw(); } }).catch(function () {});
      if (!state.eventsAll) ready(true).then(function (ok) {
        if (!ok || current !== p) return;
        var q = profile(p.key); if (q) { q.gift = p.gift; q.fpiGroup = p.fpiGroup; q.fundTypes = p.fundTypes; if (q.group && p.group && p.group.regs) addRegs(q, p.group.regs); q.updated.fpi = q.updated.fpi || p.updated.fpi; p = current = q; }
        draw();
      });
      brief(key, p.slug).then(function (row) {
        if (!row || current !== p) return;
        return (p.fpi ? Promise.resolve(Object.assign({ country: p.country }, p.fpi)) : ictBrief.registry(p.name, key)).then(function (fpi) {
          if (current !== p) return; extra = function () { return ictBrief.html(row, fpi); }; draw(); el.querySelector("#ts-research").textContent = "Research again";
        });
      }); document.title = p.name + ": India investments, holdings and deals · Indian Capital Tracker";
      if (o.push) history.pushState({ tear: p.key }, "", "/investors/" + p.slug);
      el.scrollTop = 0; var h1 = body.querySelector("h1"); if (h1) h1.focus({ preventScroll: true });
      if (p.fpi && p.fpi.regNo && !p.updated.fpi) api("fpi_registry?select=last_seen&limit=1&reg_no=eq." + encodeURIComponent(p.fpi.regNo))
        .then(function (rows) { if (rows && rows[0] && rows[0].last_seen && current === p) { p.updated.fpi = String(rows[0].last_seen).slice(0, 10); draw(); } }).catch(function () {});
      var names = [p.name].concat(p.aka).slice(0, 3); if (typeof api === "function") Promise.all(names.map(function (nm) { return api("ifsca_entities?select=name,category,sub_category,reg_date&name=eq." + encodeURIComponent(typeof gClean === "function" ? gClean(nm) : nm) + "&limit=2"); }).concat([api("runs_latest?select=finished_at&source=eq.ifsca_directory").catch(function () { return []; })]))
        .then(function (rs) { var at = rs.pop(), rows = [].concat.apply([], rs); if (current !== p) return; p.gift = { rows: rows, at: at && at[0] && at[0].finished_at ? String(at[0].finished_at).slice(0, 10) : null }; found = rows; draw(); })
        .catch(function () {});   // lookup failed: the row stays "Not checked"
    });
  }
  function close(push) {
    if (!el || el.hidden) return; el.hidden = true; document.body.classList.remove("tear-on"); current = null; document.title = SITE_TITLE;
    if (push && /^\/(investors|companies)\//.test(location.pathname)) { history.pushState(null, "", "/" + (location.search || "")); syncUrl(); } if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} } lastFocus = null;
  }
  window.ictInvestor = { _clean: cleanName, profile: profile, slugOf: slugOf, keyOfSlug: keyOfSlug, open: open, close: close, frame: frame, html: html, _lei: function () { return loadLei(); } };
  addEventListener("popstate", function () { var m = location.pathname.match(/^\/investors\/([^/]+)/); if (m) open(decodeURIComponent(m[1]), { slug: true }); else if (!/^\/companies\//.test(location.pathname)) close(false); });
})();
