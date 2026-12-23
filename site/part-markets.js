/* Outbound investment, Markets and Filings tabs.
   Part of the main page, loaded the first time it is needed. Shares the main page's helpers. */
async function openOdi() {
  if (odi.loaded) return renderOdi();
  try {
    odi.months = await api("odi_monthly?select=*&order=month");
    odi.month = odi.months.at(-1)?.month || null;
    odi.loaded = true;
    await renderOdi();
  } catch (e) { $("odi-body").innerHTML = `<p class="note">Could not load outbound data: ${esc(e.message)}</p>`; }
}
const nextMonth = (ym) => { const [y, m] = ym.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; };
async function renderOdi() {
  const body = $("odi-body"), m = odi.months.find((x) => x.month === odi.month);
  if (!m) { body.innerHTML = `<p class="note">No data yet.</p>`; return; }
  if (odi.rowsFor !== odi.month) { odi.rows = await apiAll(`odi_deals?select=*&month=eq.${odi.month}&order=total.desc`); odi.rowsFor = odi.month; }
  const ml = (d) => monLabel(d.slice(0, 7));
  const prev = odi.months[odi.months.indexOf(m) - 1];
  const chg = prev && prev.total ? Math.round((m.total / prev.total - 1) * 100) : null;
  const byC = new Map();
  for (const r of odi.rows) { const c = byC.get(r.country) || { n: 0, v: 0 }; c.n++; c.v += +r.total; byC.set(r.country, c); }
  const countries = [...byC].sort((a, b) => b[1].v - a[1].v);
  const q = odi.q.toUpperCase();
  const list = odi.rows.filter((r) => (!odi.country || r.country === odi.country) && (!q || `${r.indian_party || ""} ${r.jv_name} ${r.activity}`.toUpperCase().includes(q)));
  const odiTidy = (s) => s.replace(/\bWholsale\b/g, "Wholesale").replace(/\s+\./g, ".").replace(/\[(.*?)\]/g, "($1)");
  const who = (r) => r.indian_party ? { h: firmLink(odiTidy(r.indian_party), odiTidy(titleCase(r.indian_party))) } : { h: `<span class="ftype">Individual</span>` };
  const src = `<p class="dsrc">Source: <a href="${esc(m.source_url)}" target="_blank" rel="noopener">RBI, Overseas Direct Investment for ${esc(ml(m.month))}</a>${m.released_on ? ` · released ${esc(toDMY(String(m.released_on).slice(0, 10)))}` : ""} · amounts are financial commitments reported by banks, provisional.</p>`;
  body.innerHTML = `
    <div class="filters fperiod"><select id="odi-month" aria-label="Month">${odi.months.slice().reverse().map((x) => `<option value="${x.month}"${x.month === odi.month ? " selected" : ""}>${esc(ml(x.month))}</option>`).join("")}</select></div>
    <p class="takeaway">In ${esc(ml(m.month))}, Indian companies committed <b>${fmtUsd(+m.total)}</b> abroad across ${nfmt(m.deals)} investments${chg == null ? "" : `, ${chg >= 0 ? "up" : "down"} ${Math.abs(chg)}% on ${esc(ml(prev.month))}`}. Equity ${fmtUsd(+m.equity)}, loans ${fmtUsd(+m.loan)}, guarantees ${fmtUsd(+m.guarantee)}.${odi.rows[0] && +m.total && +odi.rows[0].total / +m.total >= 0.25 ? ` One investment, ${esc(odiTidy(titleCase(odi.rows[0].indian_party || "an individual")))} into ${esc(odiTidy(titleCase(odi.rows[0].jv_name)))}, is ${Math.round(+odi.rows[0].total / +m.total * 100)}% of the month.` : ""}</p>
    ${mkSec("Each month", "Total financial commitment (equity + loans + guarantees), in the currency you chose.", `<div class="tfseg" id="odi-rng" role="group" aria-label="How far back" style="margin:0 0 10px">${[[24, "2 years"], [0, "All"]].map(([n, l]) => `<button type="button" data-v="${n}" aria-pressed="${n === odi.range}">${l}</button>`).join("")}</div><div class="fchart" id="odi-chart" data-mode="${odi.mode || "bar"}"></div>`)}
    ${mkSec("Top destinations", `Where the money went in ${ml(m.month)}. Click a country to filter the list below.`, mkTable(["Country", "Investments", "Amount", "Share"], countries.slice(0, 12).map(([c, x]) => [{ h: `<button class="link" type="button" data-odic="${esc(c)}">${esc(countryName(c))}</button>` }, nfmt(x.n), fmtUsd(x.v), `${Math.round(x.v / m.total * 100)}%`])))}
    ${mkSec("Every investment", `${nfmt(list.length)} of ${nfmt(odi.rows.length)} in ${ml(m.month)}, largest first. Names of individual investors are not shown.`, `
      <div class="filters"><input id="odi-q" type="search" placeholder="Search company, overseas entity or activity" value="${esc(odi.q)}" aria-label="Search outbound investments">
      <select id="odi-c" aria-label="Country"><option value="">All countries</option>${countries.map(([c]) => `<option${c === odi.country ? " selected" : ""} value="${esc(c)}">${esc(countryName(c))}</option>`).join("")}</select></div>
      ${mkTable(["Indian company", "Overseas entity", "JV / WOS", "Country", "Activity", "Equity", "Loan", "Guarantee", "Total"], list.slice(0, odi.n || 100).map((r) => [who(r), odiTidy(titleCase(r.jv_name)), r.jv_type || "–", countryName(r.country), odiTidy(titleCase(r.activity)), fmtUsd(+r.equity), fmtUsd(+r.loan), fmtUsd(+r.guarantee), fmtUsd(+r.total)]), 5)}
      ${list.length > (odi.n || 100) ? `<p><button class="reset" id="odi-more" type="button">Show 200 more</button></p>` : ""}`)}
    ${src}`;
  const pts = [];
  odi.months.forEach((x, i) => {
    for (let p = i && odi.months[i - 1].month.slice(0, 7); p && (p = nextMonth(p)) < x.month.slice(0, 7);) pts.push({ month: p + "-01", v: 0, short: true, gap: true });
    pts.push({ ...x, v: +x.total });
  });
  barChart($("odi-chart"), odi.range ? pts.slice(-odi.range) : pts, {
    axis: (v) => v === 0 ? "0" : fmtUsd(v),
    label: (p) => `${MON[+p.month.slice(5, 7) - 1]} ${p.month.slice(2, 4)}`,
    tip: (p) => p.gap ? `<b>${esc(ml(p.month))}</b><div class="row"><span>No data loaded for this month</span></div>` : `<b>${esc(ml(p.month))}</b><div class="row"><span>Equity</span><span>${fmtUsd(+p.equity)}</span></div><div class="row"><span>Loans</span><span>${fmtUsd(+p.loan)}</span></div><div class="row"><span>Guarantees</span><span>${fmtUsd(+p.guarantee)}</span></div><div class="row"><span>Total</span><span>${fmtUsd(+p.total)}</span></div>`,
  });
  if (pts.length > odi.months.length) $("odi-chart").insertAdjacentHTML("afterend", `<p class="dsrc">Months with no bar have no data loaded yet.</p>`);
  body.querySelectorAll("#odi-rng button").forEach((b) => b.onclick = () => { odi.range = +b.dataset.v; odi.mode = $("odi-chart").dataset.mode; renderOdi(); });
  $("odi-month").onchange = (e) => { odi.month = e.target.value; odi.country = ""; odi.n = 0; renderOdi(); };
  $("odi-c").onchange = (e) => { odi.country = e.target.value; odi.n = 0; renderOdi(); };
  let t; $("odi-q").oninput = (e) => { clearTimeout(t); t = setTimeout(() => { odi.q = e.target.value.trim(); odi.n = 0; renderOdi().then(() => { const i = $("odi-q"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 300); };
  body.querySelectorAll("[data-odic]").forEach((b) => b.onclick = () => { odi.country = b.dataset.odic; odi.n = 0; renderOdi().then(() => $("odi-c").scrollIntoView({ behavior: "smooth", block: "center" })); });
  if ($("odi-more")) $("odi-more").onclick = () => { odi.n = (odi.n || 100) + 200; renderOdi(); };
}

// New this week: the three early signs of a new custody client, in one place.
// A draft offer is a DRHP or UDRHP; addenda and corrections to one are not new filings.
const wkDraft = (title) => /DRHP|draft/i.test(title) && !/addendum|corrigendum/i.test(title);
function mkWeek(fpis, cci, X) {
  const since = dayStr(new Date(Date.now() - 7 * 864e5));
  const approvals = cci.filter((r) => String(r.as_of || "") >= since);
  const drafts = xtSebi(X, "public_issues").filter((r) => wkDraft(r.title) && r.t && dayStr(new Date(r.t)) >= since);
  // Plain headings, not nested fold-outs: the section card clips those. Short lists go first.
  const part = (title, n, table) => `<h3 style="margin:16px 0 6px">${title} (${n})</h3>${n ? table : `<p class="note">None in the last 7 days.</p>`}`;
  return mkSec("New this week", "The last 7 days: mergers the Competition Commission cleared, new draft IPO papers, and foreign investors who just registered.",
    part("CCI approvals", approvals.length, mkTable(["Decision", "Parties"], approvals.map((r) => [toDMY(r.as_of), r.data.parties || "–"]), 2)) +
    part("Draft IPO papers", drafts.length, mkTable(["Filed", "Filing"], drafts.map((r) => [xtD(r.t), xtA(r.url, r.title.split(/\s*[-–_]\s*U?DRHP/i)[0])]), 2)) +
    part("New FPIs", fpis.length, mkTable(["Registered", "FPI", "Country", "Category"], fpis.map((r) => [toDMY(r.registered_on), nameCase(r.name), countryName(r.country) || "–", r.category ? `Cat ${r.category}` : "–"]), 4)));
}

async function openMarkets() {
  if (mk.loaded) return;
  const body = $("mk-body");
  try {
    const [rows, cci, rbi] = await Promise.all([
      api("feed_records?select=dataset,key,as_of,data&dataset=in.(fii_dii,fpi_debt_summary,fpi_far_gsec,fpi_general_gsec,fpi_sector,fpi_sector_hist)&limit=20000&order=dataset"),
      api("feed_records?select=key,as_of,data&dataset=eq.cci&order=as_of.desc.nullslast&limit=25").catch(() => []),
      api("feed_records?select=key,as_of,data&dataset=eq.rbi_reserves&order=as_of.desc.nullslast&limit=1").catch(() => []),
    ]);
    mk.cci = cci; mk.rbi = rbi;
    mk.newFpis = await api(`fpi_registry?select=name,country,category,registered_on&registered_on=gte.${dayStr(new Date(Date.now() - 7 * 864e5))}&order=registered_on.desc,serial.desc&limit=200`).catch(() => null);
    rows.push(...await dealRecords().catch(() => []));
    for (const r of rows) (mk.data[r.dataset] ||= []).push(r);
    mk.loaded = true;
    await renderMarkets();
  } catch (e) { body.innerHTML = $("filings-body").innerHTML = `<p class="note">Could not load market data: ${esc(e.message)}</p>`; }
}

async function renderMarkets() {
  const d = (n) => (mk.data[n] || []).map((r) => r.data);
  const latest = (n, f) => { const all = d(n); const m = all.map(f).sort().pop(); return all.filter((x) => f(x) === m); };
  const dt = (x) => safeDate(x || 0).getTime() || 0;
  const out = [];
  // A failed load must not read as "nothing new".
  if (mk.newFpis) try { out.push(mkWeek(mk.newFpis, mk.cci || [], await loadExtra())); } catch (e) { console.error(e); }
  const fii = d("fii_dii").filter((r) => !/^dii$/i.test(r.category)).sort((a, b) => dt(b.date) - dt(a.date)).slice(0, 20);
  // Daily net flow per day, FII and DII side by side; the last 30 trading days, oldest first.
  const byDay = new Map();
  d("fii_dii").forEach((r) => { const e = byDay.get(r.date) || { day: r.date, v: 0, dii: 0 }; e[/^dii$/i.test(r.category) ? "dii" : "v"] = mkNum(r.netValue) || 0; byDay.set(r.date, e); });
  const flowPts = [...byDay.values()].sort((a, b) => dt(a.day) - dt(b.day)).slice(-30);
  out.push(mkSec("Daily FII and DII net flows", "Net buying (above zero) or selling (below) in the NSE cash market each day, in the currency you chose, with the second currency in the hover. The line is the running total over the days shown (up to the last 30 collected; a day the exchange figure was not collected is left out).",
    `<div class="fchart" id="mk-fii-chart"></div>`));
  try { out.push(mkCushion(flowPts)); } catch (e) { console.error(e); }
  out.push(mkSec("FII / FPI activity", "Daily foreign investor buying and selling in the cash market, in the currency you chose, with a second currency in brackets (NSE).",
    mkTable(["Date · category", "Buy", "Sell", "Net"], fii.map((r) => [`${r.date} · ${r.category}`, mkUsd(mkNum(r.buyValue)), mkUsd(mkNum(r.sellValue)), mkUsd(mkNum(r.netValue))]))));
  const deals = [
    ...(mk.data.nse_deals || []).filter((r) => /^(BULK|BLOCK)_DEALS\|/.test(r.key)).map((r) => ({ ...r.data, exchange: "NSE", kind: r.key.startsWith("BULK") ? "bulk" : "block" })),
    ...(mk.data.bse_deals || []).map((r) => r.data),
  ].filter((r) => mkForeign(r.clientName)).sort((a, b) => dt(b.date) - dt(a.date) || (mkNum(b.qty) * mkNum(b.watp)) - (mkNum(a.qty) * mkNum(a.watp)));
  const dealTotal = (deals.splice(0, deals.length, ...mkOnce(deals, mkTrade)), deals.length);
  deals.splice(mk.dealsN || 100);
  const reg = await xRegistry(deals.map((r) => r.clientName));
  out.push(mkSec("Bulk and block deals", `Latest ${deals.length} of ${nfmt(dealTotal)} NSE and BSE deals since April 2025 where the client looks foreign. "Foreign" is read from the client's name, so some are missed. Country and category come from NSDL's FPI register, GIFT City from IFSCA's list; both need an exact name match, so a dash means no match. Linked names have a profile.`,
    mkSparse(["Date", "Exchange", "Foreign investor", "Company invested in", "Country", "FPI category", "GIFT City", "Side", "Quantity", "Avg price", "Value"], deals.map((r) => {
      const f = reg.get(r.clientName);
      return [r.date, `${r.exchange || "NSE"} ${r.kind || ""}`.trim(), xFirm(r.clientName), r.name || r.symbol || "–", f.country ? countryName(f.country) : "–", f.cat ? `Cat ${f.cat}` : "–", f.gift ? "Yes" : "–",
        r.buySell || "–", mkFmt(r.qty), mkFmt(r.watp, 2), mkUsd(mkNum(r.qty) * mkNum(r.watp) / 1e7)];
    }), 8, [4, 5, 6]) + (deals.length < dealTotal ? `<p><button class="reset" id="mk-more" type="button">Show 200 more</button></p>` : "")));
  const who = (state.events || []).filter((e) => e.event_type === "entry" && e.investor && e.target && mkForeign(e.investor));
  who.splice(0, who.length, ...mkOnce(who, (e) => [e.investor, e.target, (e.published_at || e.fetched_at || "").slice(0, 10), e.amount_text].map((x) => String(x ?? "").toUpperCase()).join("|")).slice(0, 40));
  out.push(mkSec("Who invested in whom", "Latest investments from the news and exchange deals, newest first. Foreign investors only, judged from the name.",
    mkTable(["Foreign investor", "Company invested in", "Amount", "Date"], who.map((e) =>
      [xFirm(e.investor), e.target, e.amount_text || "–", (e.published_at || e.fetched_at || "").slice(0, 10)]), 2)));
  const debt = d("fpi_debt_summary");
  out.push(mkSec("FPI debt limits", "Limit use by instrument, in the currency you chose, with a second currency in brackets (NSDL).",
    mkTable(["Instrument", "Limit", "Invested", "Used (%)"], debt.map((r) => [r["Instrument Type"], mkUsd(mkNum(r["Upper Limit (Refer to Note 1 &2)_(INR Cr)_(A)"])),
      mkUsd(mkNum(r["Total Investment_(INR Cr)_(D)=(B)+(C)"])), mkFmt(r["% of Limits Utilised_(E)"], 1)]))));
  const cci = (mk.cci || []).map((r) => r.data);
  if (cci.length) {
    const link = (r) => { const h = (r.order_links || [])[0]; if (!h) return "–"; try { return { h: `<a href="${safeUrl(new URL(h, "https://www.cci.gov.in").href)}" target="_blank" rel="noopener">Order</a>` }; } catch { return "–"; } };
    out.push(mkSec("Competition Commission approvals", "Mergers and acquisitions cleared by the CCI, newest decision first. Foreign buyers are among the parties.",
      mkTable(["Decision", "Parties", "Combination", "Status", "Order"], cci.map((r) => [r.decision_date || "–", r.parties || "–", r.combination_no || "–", r.status || "–", link(r)]), 5)));
  }
  const rs = (mk.rbi || [])[0]?.data;
  if (rs && rs.items) {
    const both2 = (usdMn, inrCr) => usdMn == null || isNaN(usdMn) ? "–" : { h: `${usdMn < 0 ? "−" : ""}${fmtUsd(Math.abs(usdMn))} <small class="inr">(${inrCr < 0 ? "−" : ""}${fmtAlt(Math.abs(inrCr || 0))})</small>` };
    out.push(mkSec("India's foreign exchange reserves", `As on ${rs.as_on}, from the RBI's Weekly Statistical Supplement, in the currency you chose, with a second currency in brackets.`,
      mkTable(["Item", "Level", "Change in the week", "Change since end-March"], Object.entries(rs.items).map(([k, v]) =>
        [k, both2(mkNum(v.usd_mn), mkNum(v.inr_cr)), both2(mkNum(v.wk_chg_usd_mn), mkNum(v.wk_chg_inr_cr)), both2(mkNum(v.vs_end_mar_usd_mn), mkNum(v.vs_end_mar_inr_cr))]))));
  }
  const gs = [...d("fpi_far_gsec"), ...d("fpi_general_gsec")].sort((a, b) => b["Indicative Value Of Aggregate Holding Of FPIS (INR CR#)"] - a["Indicative Value Of Aggregate Holding Of FPIS (INR CR#)"]).slice(0, 20);
  out.push(mkSec("Largest FPI government-bond holdings", "Top 20 by value, in the currency you chose, with a second currency in brackets (NSDL).",
    mkTable(["Security", "FPI holding", "Outstanding", "FPI share (%)"], gs.map((r) => [r["Security Description"], mkUsd(mkNum(r["Indicative Value Of Aggregate Holding Of FPIS (INR CR#)"])),
      mkUsd(mkNum(r["Outstanding Position Of Govt# Securities (INR CR#)"])), mkFmt(r["Sec Holdings (%)"], 1)]))));
  const sec = d("fpi_sector").map((r) => { const k = Object.keys(r).find((x) => /Equity$/.test(x)); return [r.Sectors, mkNum(r[k]) || 0, k]; })
    .sort((a, b) => b[1] - a[1]).slice(0, 25);
  out.push(mkSec("FPI equity by sector", "FPI equity assets under custody by sector, in the currency you chose, with a second currency in brackets (NSDL).", mkTable(["Sector", "Assets"], sec.map((r) => [r[0], mkUsd(r[1])]))));
  try { out.push(mkRotation(d("fpi_sector_hist"))); } catch (e) { console.error(e); }
  try { out.push(...xtMarkets(await loadExtra())); } catch {}
  const isDeal = (h) => /<h2 class="fsec">(Bulk and block|Competition Commission|Exchange announcements|SEBI |Funding and deal|Government releases)/.test(h);
  $("mk-body").innerHTML = out.filter((h) => !isDeal(h)).join("");
  $("filings-body").innerHTML = out.filter(isDeal).join("");
  const sg = (v) => `${v < 0 ? "−" : "+"}`, usdP = flowPts.map((p) => ({ ...p, cr: p.v, diicr: p.dii, v: usdMOf(p.v), dii: usdMOf(p.dii) }));
  barChart($("mk-fii-chart"), usdP, { height: 200, label: (p) => p.day.slice(0, 6), axis: (v) => usdAxis(v), line: { kind: "cum", name: `${flowPts.length}-day running total`, full: (v) => `${v < 0 ? "−" : ""}${fmtUsd(Math.abs(v))}` }, tip: (p) => `<b>${esc(p.day)}</b><div class="row"><span>FII/FPI net</span><span>${sg(p.v)}${fmtUsd(Math.abs(p.v))} <small>(${sg(p.cr)}${fmtAlt(Math.abs(p.cr))})</small></span></div><div class="row"><span>DII net</span><span>${sg(p.dii)}${fmtUsd(Math.abs(p.dii))} <small>(${sg(p.diicr)}${fmtAlt(Math.abs(p.diicr))})</small></span></div>` });
  const more = $("mk-more"); if (more) more.onclick = () => { mk.dealsN = (mk.dealsN || 100) + 200; renderMarkets(); };
}
