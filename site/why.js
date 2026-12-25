/* Why foreign money came in or went out, for one day or one month (Flows page).
   Three layers, never mixed: what drove it (NSDL's own split), likely reasons (what else moved, big named deals, IPOs), and what the papers said.
   NSDL dates a day's flow one working day after the trades: NSE's own daily FPI figure matches NSDL's next day (0.95 match over 37 days, against 0.39 for the same day). So every clue is read from the trade day. */
window.ictWhy = (() => {
  const DAY = 864e5, addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
  const PART = (s) => /^MF|^Mutual/.test(s) ? "Mutual fund units" : { Equity: "Shares", Hybrid: "Hybrid", AIF: "AIF units", AIFs: "AIF units" }[s] || (/^Debt/.test(s) ? "Bonds" : null);

  // ---------- Layer 1: which part drove it ----------
  function split(rows) {
    const by = {}; let total = null;
    rows.forEach((r) => {
      if (r.segment === "Total") total = (total || 0) + +r.net_cr;
      else { const k = PART(r.segment); if (k && (!r.route || r.route === "Sub-total")) by[k] = (by[k] || 0) + +r.net_cr; }
    });
    const parts = Object.entries(by).filter(([, v]) => Math.abs(v) >= 1).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    const same = parts.filter(([, v]) => Math.sign(v) === Math.sign(total)), against = parts.filter(([, v]) => Math.sign(v) !== Math.sign(total) && Math.abs(v) >= Math.abs(total) * .1);
    const lead = []; let got = 0; for (const p of same) { if (got >= Math.abs(total) * .6 && lead.length) break; lead.push(p); got += Math.abs(p[1]); }
    const via = (route) => rows.filter((r) => r.segment === "Equity" && r.route === route).reduce((a, r) => a + +r.net_cr, 0);
    return { total, parts, lead, against, equity: by.Shares || 0, direct: via("Primary market & others"), exchange: via("Stock Exchange"), routed: rows.some((r) => r.route === "Stock Exchange") };
  }

  // ---------- Layer 2: what else moved ----------
  // A move is a clue only when it is bigger than usual for that series and points the way the money went.
  const MOVES = [
    { k: "fx", name: "Rupee", out: 1, pct: true, say: (d) => `${d > 0 ? "fell" : "rose"} ${Math.abs(d).toFixed(2)}% against the dollar` },
    { k: "vix", name: "India VIX (fear gauge)", out: 1, pct: true, say: (d, a, b) => `${d > 0 ? "rose" : "fell"} from ${a.toFixed(1)} to ${b.toFixed(1)}` },
    { k: "us10y", name: "US 10-year yield", out: 1, night: true, say: (d, a, b) => `${d > 0 ? "rose" : "fell"} from ${a.toFixed(2)}% to ${b.toFixed(2)}%` },
    { k: "dxy", name: "US dollar index", out: 1, pct: true, night: true, say: (d, a, b) => `${d > 0 ? "rose" : "fell"} from ${a.toFixed(1)} to ${b.toFixed(1)}` },
  ];
  const chg = (m, a, b) => m.pct ? (b / a - 1) * 100 : b - a;
  // from/to: the move is measured from the last reading before `from` to the last reading in from..to.
  function move(m, pts, from, to, sign) {
    if (!pts?.length) return null;
    // US markets close after India does, so on one day India could only react to the US close of the night before.
    const back = m.night && from === to ? 1 : 0;
    let j = -1; pts.forEach((p, i) => { if (back ? p[0] < from : p[0] <= to) j = i; });
    let i = back ? j - 1 : -1; if (!back) pts.forEach((p, n) => { if (p[0] < from) i = n; });
    if (i < 0 || j <= i || (!back && pts[j][0] < (from === to ? from : addDays(to, -5))) || (back && pts[j][0] < addDays(from, -5))) return null;   // no reading near that date
    const days = pts.slice(1).map((p, n) => chg(m, pts[n][1], p[1])).slice(Math.max(0, j - 120), Math.max(20, j));
    const usual = Math.sqrt(days.reduce((a, x) => a + x * x, 0) / days.length) * Math.sqrt(j - i), d = chg(m, pts[i][1], pts[j][1]);
    const big = Math.abs(d) > usual, fits = big && Math.sign(d) * m.out === -sign;
    return { name: m.name, text: m.say(d, pts[i][1], pts[j][1]), verdict: fits ? "Same way" : big ? "Opposite way" : "Normal move", fits, night: !!back };
  }
  // Named foreign investors' block and bulk deals, netted per company so a transfer between two funds of one house counts as nothing.
  function bigDeals(rows, equity) {
    const seen = new Set(), by = new Map(); let net = 0;
    rows.forEach((e) => {
      // Not from the title: a deal the papers also covered carries their headline.
      const cr = +(/^₹([\d.,]+) cr$/.exec(e.amount_text || "")?.[1] || "").replace(/,/g, ""); if (!cr || !/^(entry|exit)$/.test(e.event_type)) return;
      const k = [e.investor, e.target, cr, e.event_type, (e.published_at || "").slice(0, 10)].join("|").toUpperCase(); if (seen.has(k)) return; seen.add(k);
      const v = e.event_type === "entry" ? cr : -cr, t = by.get(e.target) || { target: e.target, net: 0, who: new Map() }; net += v;
      t.net += v; t.who.set(e.investor, (t.who.get(e.investor) || 0) + v); by.set(e.target, t);
    });
    const top = [...by.values()].filter((t) => Math.sign(t.net) === Math.sign(equity) && Math.abs(t.net) >= Math.abs(equity) * .05).sort((a, b) => Math.abs(b.net) - Math.abs(a.net)).slice(0, 3)
      .map((t) => ({ target: t.target, net: t.net, who: [...t.who].filter(([, v]) => Math.sign(v) === Math.sign(t.net)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([n]) => n) }));
    return { net, top, fits: !!top.length && Math.sign(net) === Math.sign(equity) && Math.abs(net) >= Math.abs(equity) * .1 };
  }
  const MONS = { JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06", JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12" };
  const isoOf = (s) => { const m = /^(\d{2})-(\w{3})-(\d{4})/.exec(s || ""); return m ? `${m[3]}-${MONS[m[2].toUpperCase()]}-${m[1]}` : ""; };
  // Main-board share sales whose bidding closed in from..to, ₹500 cr or more at the top price.
  function ipos(rows, from, to) {
    const by = new Map();
    rows.map((r) => r.data).forEach((d) => {
      const end = isoOf(d.issueEndDate), price = Math.max(0, ...(String(d.issuePrice || "").match(/\d+(\.\d+)?/g) || []).map(Number)), cr = price * +(d.issueSize || 0) / 1e7;
      if (/^(EQ|Equity)$/.test(d.series) && end >= from && end <= to && cr >= 500) by.set(d.symbol, { name: d.companyName, cr, end });
    });
    return [...by.values()].sort((a, b) => b.cr - a.cr).slice(0, 3);
  }

  // ---------- Layer 3: what the papers said ----------
  const WHO = "(?:FPIs?|FIIs?|foreign (?:portfolio |institutional )?(?:investors?|funds?|money))";
  const OUT = /\b(sell(s|ing|ers?)?|sold|dump(s|ed)?|offload(s|ed)?|outflows?|pull(s|ed)? out|withdr[ae]w\w*|exit(s|ed)?|exodus|flee|fled)\b/i;
  const IN = /\b(buy(s|ing|ers?)?|bought|pump(s|ed)?|inflows?|pour(s|ed)?|invest(s|ed)?|return(s|ed)?|lap(s|ped)? up)\b/i;
  const NOT = /\b(kospi|hcmc|vietnam|korean?|taiwan|china|chinese|japan|indonesia|pakistan|bangladesh|sebi|disclosures?|norms?|rules?|tax|ltcg|stakes?|bulk deal|block deal|sips?|mutual funds?|psus?|stocks? to|likely|may|could|might|should|can|will|says|explain(s|ed)|myths?|onboarding|promoters?|quarters?|allows?|permits?|urged|expected|nfo)\b|\?\s*$/i;
  // "Foreign investors" can be about any country, so the headline must also name something Indian. FPI and FII are Indian terms already.
  const INDIA = /\b(FPIs?|FIIs?|Indian?|RBI|Sensex|Nifty|Dalal|rupee|crore|cr|Rs)\b|₹/i;
  const CAUSE = /\b(as (?!foreign|fpis?\b|fiis?\b)|amid|amidst|due to|because|ahead of|on back of|led by|driven by|triggered by|following|fears?|worr(y|ies)|why|on (weak|strong|global|tariff|war|valuation|profit|rate|crude|oil|us|earnings)|after (?!\d|a |one|two|three|four|five|six|seven|eight|nine|ten))\b/i;
  const MNAME = ["jan(?:uary)?", "feb(?:ruary)?", "mar(?:ch)?", "apr(?:il)?", "may", "june?", "july?", "aug(?:ust)?", "sep(?:t|tember)?", "oct(?:ober)?", "nov(?:ember)?", "dec(?:ember)?"];
  function read(t) {
    const x = String(t || "").replace(/\b(AI|tech|global|bond)( \w+)? sell-?off\b/gi, "");
    if (!new RegExp(`\\b${WHO}\\b`, "i").test(x) || NOT.test(x) || !INDIA.test(x)) return null;
    const o = OUT.exec(x), i = IN.exec(x); if (!o === !i) return null;   // says both, or neither
    const w = new RegExp(`\\b${WHO}\\b`, "i").exec(x), at = Math.max(w.index, (o || i).index);
    const own = x.replace(/\bsince (mid-)?[a-z]+/gi, "");   // "highest since Sept" is not about September
    const months = MNAME.flatMap((m, n) => new RegExp(`\\b${m}\\b`, "i").test(own) ? [n + 1] : []);
    // The cause must come after the selling or buying: "Rupee rises as FPIs buy" gives the flow as a cause, not a reason for it.
    return { dir: o ? -1 : 1, cause: CAUSE.test(x.slice(at)) || /\bwhy\b/i.test(x), months, long: !/\b(daily|single-day)\b/i.test(x) && (months.length > 0 || /\b(20\d\d|so far|since|(this|last|past|per|a|in|for|over|after) (\d+ |the )?(sessions?|days?|weeks?|months?|years?)|straight|consecutive)\b/i.test(x)) };
  }
  // sel: { month: "YYYY-MM" } or { day, trade }. Times are India time: a day's news runs from the trade day's open to NSDL's day at the close.
  function news(rows, sel, sign) {
    const seen = new Set(), out = [];
    rows.forEach((n) => {
      const r = read(n.title); if (!r || r.dir !== sign || /\.(id|vn)$/.test(n.source_name)) return;   // copy sites from other countries
      const at = new Date(Date.parse(n.published_at) + 5.5 * 36e5).toISOString(), d = at.slice(0, 10);
      if (sel.day) { if (r.long || at < sel.trade + "T09:15" || at > sel.day + "T15:30") return; }
      else { const m = +sel.month.slice(5), end = addDays(sel.month + "-28", 4).slice(0, 8) + "07"; if (r.months.length ? !r.months.includes(m) || r.months.length > 1 || d < sel.month || d > end : d.slice(0, 7) !== sel.month) return; }
      const k = n.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").slice(0, 60); if (seen.has(k)) return; seen.add(k);
      out.push({ ...n, cause: r.cause, own: r.months.length ? 1 : 0 });
    });
    return out.sort((a, b) => b.cause - a.cause || b.own - a.own || (a.published_at < b.published_at ? 1 : -1)).slice(0, 3);
  }

  // ---------- The page ----------
  const memo = {}, get = (k, fn) => memo[k] ||= fn().catch((e) => { delete memo[k]; throw e; });
  const soft = (p) => p.catch((e) => { console.error(e); return null; });   // one clue that does not load must not hide the others
  const macro = () => get("macro", () => loadScript("/data/macro.js").then(() => window.ICT_MACRO));
  const word = (n) => `<b class="wy-${n < 0 ? "o" : "i"}">${crore(n)}</b>`, amt = (n) => `<b>${bothH(Math.abs(n))}</b>`, list = (a) => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  const cap = (s) => titleCase(s).replace(/\b(Lp|Llc|Plc|Gqg|Etf|Ii|Iii|Icav)\b/g, (w) => w.toUpperCase());

  async function load(sel) {
    const from = sel.day ? sel.trade : sel.month + "-01", to = sel.day ? sel.trade : addDays(addDays(sel.month + "-28", 4).slice(0, 8) + "01", -1);
    const rows = sel.day ? api(`fpi_flows?select=segment,route,net_cr&day=eq.${sel.day}&limit=100`)
      : sel.partial ? apiAll(`fpi_flows?select=day,segment,route,net_cr&day=gte.${from}&day=lte.${to}`, "day.asc,segment.asc,route.asc") : api(`fpi_monthly?select=segment,net_cr&month=eq.${from}&limit=50`);
    const [r, M, X, deals, ipo, said] = await Promise.all([rows, soft(macro()), soft(loadExtra()),
      soft(api(`stories?select=amount_text,event_type,investor,target,published_at&source=in.(nse_bulk,nse_block)&published_at=gte.${from}&published_at=lt.${addDays(to, 1)}&order=amount_usd_m.desc.nullslast&limit=500`)),
      soft(get("ipo", () => api("feed_records?select=data&dataset=in.(ipo_current,ipo_upcoming)&limit=1000"))),
      soft(api(`flow_news?select=title,url,source_name,published_at&published_at=gte.${from}&published_at=lt.${addDays(to, sel.day ? 6 : 9)}&order=published_at.desc&limit=300`))]);
    const s = split(r), sign = Math.sign(s.total), fx = (X?.fx_usd_inr?.data || []).map((p) => [p.date, +p.usd_inr]);
    const pts = { fx: null, vix: M?.mkt?.vix, us10y: M?.mkt?.us10y, dxy: M?.mkt?.dxy };
    const end = sel.partial ? sel.last : to, moves = MOVES.map((m) => m.k === "fx" ? move(m, M?.usdinr, from, end, sign) || move(m, fx, from, end, sign) : move(m, pts[m.k], from, end, sign)).filter(Boolean);
    return { s, sign, moves, deals: bigDeals(deals || [], s.equity), ipos: ipo ? ipos(ipo, sel.day ? addDays(from, -7) : from, to) : [], news: said && news(said, sel, sign), from, to };
  }

  function html(sel, d) {
    const { s, sign } = d, when = sel.day ? "that day" : "that month", way = sign < 0 ? "out" : "in";
    if (s.total == null) return `<p class="note">No figures for this date.</p>`;
    const low = (k) => k === "AIF units" ? k : k.toLowerCase(), shareLed = s.lead.some(([k]) => k === "Shares");
    const max = Math.max(...s.parts.map(([, v]) => Math.abs(v)), 1);
    let h = `<p class="wy-sum">Foreign funds ${sign < 0 ? "took out" : "put in"} ${amt(s.total)} net.${sign && s.lead.length ? ` Mostly ${list(s.lead.map(([k]) => low(k)))}.` : ""}</p><div class="wy-g"><div>
      <h4>What drove it</h4><ul class="wy-parts">${s.parts.map(([k, v]) => `<li><span>${k}</span><i class="wy-${v < 0 ? "o" : "i"}" style="width:${Math.max(2, Math.abs(v) / max * 100)}%"></i>${word(v)}</li>`).join("")}</ul>`;
    if (s.routed && Math.abs(s.equity) >= 1) h += `<p class="note">Of the shares figure, ${word(s.exchange)} was on the stock exchange and ${word(s.direct)} was outside it, such as IPOs and share placements.</p>`;
    const clues = [];
    if (shareLed && d.deals.fits) { const p = Math.round(d.deals.net / s.equity * 100); clues.push(`Named foreign investors net ${sign < 0 ? "sold" : "bought"} ${amt(d.deals.net)} in big deals${p <= 100 ? `, about ${p}% of the shares figure` : `, more than the whole shares figure, so others went the other way`}.`); }
    const fit = d.moves.filter((m) => m.fits); if (fit.length) clues.push(`${list(fit.map((m) => m.name.replace(/ \(.*/, "")))} moved more than usual, the way that often goes with money going ${way}.`);
    const direct = s.routed && sign > 0 && s.direct >= s.total * .25;
    if (direct) clues.push(`IPOs, placements and other direct deals brought in ${amt(s.direct)} of the shares money.`);
    if (d.news?.some((n) => n.cause)) clues.push("The papers gave a reason. See the headlines.");
    h += `</div><div class="wy-l"><h4>Likely reasons <span class="sub">clues, not proof</span></h4>${clues.length ? `<ul class="wy-c">${clues.map((c) => `<li>${c}</li>`).join("")}</ul>` : `<p><b>No clear reason found.</b> ${d.moves.length ? "Nothing we track stood out." : `We do not hold market figures for ${when}.`}</p>`}`;
    if (shareLed && d.deals.top.length) h += `<h5>Biggest named deals</h5><ul class="wy-c">${d.deals.top.map((t) => `<li>${esc(cap(t.who[0]))}${t.who.length > 1 ? ` and ${t.who.length - 1} more` : ""} ${t.net < 0 ? "sold" : "bought"} ${esc(t.target)}: ${amt(t.net)}</li>`).join("")}</ul>`;
    if (direct && d.ipos.length) h += `<h5>Big IPOs that closed ${sel.day ? "in the week before" : when}</h5><p>${list(d.ipos.map((i) => `${esc(i.name)} (₹${nfmt(Math.round(i.cr))} cr)`))}</p>`;
    if (d.moves.length) h += `<h5>What else moved</h5><ul class="wy-m">${d.moves.map((m) => `<li><span><b>${m.name}</b> ${m.text}${m.night ? " the night before" : ""}</span><em class="${m.fits ? "on" : ""}">${m.verdict}</em></li>`).join("")}</ul>`;
    h += `</div><div class="wy-n"><h4>What the news said <span class="sub">the paper’s view, not ours</span></h4>${d.news?.length ? `<ul class="wy-c">${d.news.map((n) => `<li><a href="${safeUrl(n.url)}" target="_blank" rel="noopener">${esc(n.title)}</a> <span class="sub">${esc(n.source_name || "")} · ${toDMY(String(n.published_at).slice(0, 10))}</span></li>`).join("")}</ul>` : `<p class="note">${d.news ? `We hold no headline about ${when}’s flow.` : "The headlines did not load."}</p>`}`;
    return h + `</div></div><p class="note">Things that move together do not prove a cause. A weak rupee can be the result of selling, not the reason. “Same way” means bigger than usual and in the direction that often goes with money going ${way}.${sel.day ? ` NSDL dates this ${toDMY(sel.day)}, but most of the trades were on ${toDMY(sel.trade)}, so the clues are from that day.` : ""} Sources: NSDL, NSE, Yahoo Finance, FBIL, news outlets.</p>`;
  }

  // v: "d" or "m". Newest first; the choice is kept when the page redraws.
  const pick = {}; let turn = 0;
  function options(v) {
    if (v === "m") return flows.monthly.slice(-60).reverse().map((m) => ({ id: m.month.slice(0, 7), month: m.month.slice(0, 7), partial: m.partial, last: flows.daily[flows.daily.length - 1]?.day, label: monLabel(m.month) + (m.partial ? " (so far)" : "") }));
    const wd = (iso) => { let d = addDays(iso, -1); while ([0, 6].includes(new Date(d + "T00:00:00Z").getUTCDay())) d = addDays(d, -1); return d; };
    return flows.daily.map((d, i, a) => ({ id: d.day, day: d.day, trade: i ? a[i - 1].day : wd(d.day), label: toDMY(d.day) })).reverse();
  }
  async function draw(v) {
    const box = $("why-" + v), opts = box && options(v); if (!opts?.length) return;
    let at = Math.max(0, opts.findIndex((o) => o.id === pick[v])); const sel = opts[at];
    if (box.dataset.drawn === sel.id + CCY) return; box.dataset.drawn = sel.id + CCY;
    const net = v === "d" ? flows.daily.find((d) => d.day === sel.day).Total : flows.monthly.find((m) => m.month.startsWith(sel.month)).net, focus = document.activeElement?.dataset?.wy;
    box.innerHTML = `<div class="fhead"><h3>Why money ${net < 0 ? "went out" : "came in"}</h3><div class="wy-nav"><button type="button" class="reset" data-wy="1" aria-label="Earlier ${v === "d" ? "day" : "month"}"${at === opts.length - 1 ? " disabled" : ""}>‹</button><select aria-label="${v === "d" ? "Day" : "Month"}" data-wy="s">${opts.map((o) => `<option value="${o.id}"${o === sel ? " selected" : ""}>${o.label}</option>`).join("")}</select><button type="button" class="reset" data-wy="-1" aria-label="Later ${v === "d" ? "day" : "month"}"${at ? "" : " disabled"}>›</button></div></div><div class="wy-b" aria-live="polite"><p class="note">Loading…</p></div>`;
    const go = (id) => { pick[v] = id; draw(v); };
    box.querySelector("select").onchange = (e) => go(e.target.value); box.querySelectorAll("button").forEach((b) => b.onclick = () => go(opts[at + +b.dataset.wy].id));
    if (focus) { const f = box.querySelector(`[data-wy="${focus}"]`); (f?.disabled ? box.querySelector("select") : f)?.focus({ preventScroll: true }); }
    const mine = ++turn, body = box.querySelector(".wy-b"); box._turn = mine;
    try { const d = await get(sel.id, () => load(sel)); if (box._turn === mine) body.innerHTML = html(sel, d); }
    catch (e) { console.error(e); if (box._turn === mine) { box.dataset.drawn = ""; body.innerHTML = `<p class="note">The reasons did not load. <button type="button" class="link">Try again</button></p>`; body.querySelector("button").onclick = () => draw(v); } }
  }
  return { draw, split, move, MOVES, bigDeals, ipos, read, news, html };
})();
