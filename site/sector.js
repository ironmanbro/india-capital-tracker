/* Sector pages: what foreign portfolio investors hold, buy and sell in one sector (NSDL), FDI where DPIIT names the sector, and recent deals.
   Loaded only when the page is opened. Uses the main page's helpers. */
var ictSector = (function () {
  // NSDL sector: [group used for news deals, DPIIT's name for the closest sector]. DPIIT and the news use wider groups than NSDL, and the page says so.
  const MAP = { "Automobile and Auto Components": ["Industrial and manufacturing", "Automobiles"], "Capital Goods": ["Industrial and manufacturing"], Chemicals: ["Industrial and manufacturing", "Chemicals"],
    Construction: ["Infrastructure and real estate", "Infrastructure construction"], "Construction Materials": ["Infrastructure and real estate"], "Consumer Durables": ["Consumer and retail"], "Consumer Services": ["Consumer and retail"],
    "Fast Moving Consumer Goods": ["Consumer and retail"], "Financial Services": ["Financial services"], Healthcare: ["Healthcare", "Pharmaceuticals"], "Information Technology": ["Technology and internet", "Software & hardware"],
    "Metals & Mining": ["Industrial and manufacturing"], "Oil, Gas & Consumable Fuels": ["Energy and renewables"], Power: ["Energy and renewables", "Renewable energy"], Realty: ["Infrastructure and real estate", "Real estate development"],
    Telecommunication: ["Technology and internet", "Telecommunications"], Utilities: ["Energy and renewables"] };
  const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
  let data = null, top = null, seq = 0;
  const signed = (v) => { const t = fmtUsd(Math.abs(v)); return /[1-9]/.test(t) ? (v < 0 ? "−" : "+") + t : t; };
  const share = (a, b) => b ? `${(a / b * 100).toFixed(1)}%` : "–";
  const tile = (k, l) => `<div><b>${k}</b><span>${l}</span></div>`;

  const open = (s) => { toTop(true); return draw(s).then(() => { const h = $("sector-body").querySelector("h2"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }); };

  // The opening page: sectors ranked by net buying of shares in the latest fortnight, and what stands out. Shares only; a sector's own page covers bonds and hybrids too.
  async function list() {
    const box = $("sector-body"), my = ++seq; sct.s = null; syncUrl(); if (state.tab === "sector") document.title = "Which sectors foreign funds are buying in India · Indian Capital Tracker";
    if (!top) {
      box.innerHTML = `<div class="skl" style="min-height:100vh" aria-busy="true"><i></i><i></i><i></i></div>`;
      const [rows, alerts] = await Promise.all([api("fpi_sector_latest?select=*&order=net_equity_rank,sector").catch(() => null), api("fpi_sector_alerts?select=*&order=kind.desc,size_rank").catch(() => null)]);
      if (rows?.length) top = { rows: rows.filter((r) => r.net_equity_inr_cr || r.auc_equity_inr_cr), alerts };   // Sovereign holds no shares
      if (my !== seq) return;
    }
    if (!top) { box.innerHTML = `<div class="empty">Could not load the sector figures. <button type="button" class="link" id="sct-retry">Try again</button></div>`; $("sct-retry").onclick = list; return; }
    const { rows, alerts } = top, day = toDMY(rows[0].as_of), buys = rows.filter((r) => r.net_equity_inr_cr > 0), sells = rows.filter((r) => r.net_equity_inr_cr < 0), best = buys[0], worst = sells.at(-1), wide = innerWidth >= 700;   // two columns on a phone, so it stays a short list instead of 23 cards
    const net = (r) => Math.round(r.net_equity_usd_mn) || !r.net_equity_inr_cr ? signed(r.net_equity_usd_mn) : `${r.net_equity_inr_cr < 0 ? "sold" : "bought"} under ${fmtUsd(1)}`;
    const name = (r) => `<a class="nm" href="/sectors/${slug(r.sector)}" data-s="${slug(r.sector)}">${esc(r.sector)}</a>`;
    const run = (r) => r.streak_fortnights > 1 ? `${r.streak_fortnights} fortnights ${r.streak_direction}` : r.streak_direction ? `Started ${r.streak_direction}` : "–";
    // One of each kind, the largest by money: a run of buying, a run of selling, and a switch.
    const pick = alerts && [alerts.find((a) => a.kind === "streak" && a.direction === "buying"), alerts.find((a) => a.kind === "streak" && a.direction === "selling"), alerts.find((a) => a.kind === "reversal")].filter(Boolean);
    box.innerHTML = `<div class="cty-h"><h2>Which sectors foreign funds are buying</h2><p class="cty-lead">In the fortnight to ${day}, foreign funds were net buyers of shares in ${buys.length} sectors and net sellers in ${sells.length}.${best ? ` Most bought: ${esc(best.sector)}, ${net(best)}.` : ""}${worst ? ` Most sold: ${esc(worst.sector)}, ${net(worst)}.` : ""}</p></div>
      <section class="watch"><h3>What stands out</h3>${pick?.map((a) => `<div class="cty-r"><span><a class="nm" href="/sectors/${slug(a.sector)}" data-s="${slug(a.sector)}">${esc(a.alert)}</a><small class="sub">${a.kind === "streak" ? `Shares only, total since the fortnight to ${toDMY(rows.find((r) => r.sector === a.sector)?.streak_first_fortnight_end)}` : `Shares only, fortnight to ${day}`}</small></span><b class="num">${signed(a.kind === "streak" ? a.streak_net_equity_usd_mn : a.net_equity_usd_mn)}</b></div>`).join("") || `<p class="sub">${alerts ? "No long runs or switches this fortnight." : "Could not load these. The list below is complete."}</p>`}</section>
      <section class="watch"><h3>All sectors, most bought to most sold</h3><p class="sub"><b>Shares only,</b> fortnight to ${day}. Tap a sector to see its page, which counts shares, bonds and hybrids together, so its figures differ from these.</p>
        <div class="scroll"><table class="ivt" id="sct-r"><thead><tr><th scope="col">Sector</th><th scope="col" class="num">Net bought</th>${wide ? '<th scope="col">Run</th><th scope="col" class="num">Shares held</th>' : ""}</tr></thead><tbody>${rows.map((r) => `<tr data-s="${slug(r.sector)}"><td>${name(r)}${wide ? "" : `<small>${run(r)}</small>`}</td><td class="num">${net(r)}</td>${wide ? `<td>${run(r)}</td><td class="num">${fmtUsd(r.auc_equity_usd_mn)}</td>` : ""}</tr>`).join("")}</tbody></table></div>
        <p class="note">Source: <a href="${safeUrl(rows[0].source_url)}" target="_blank" rel="noopener">NSDL, fortnightly FPI sector report</a>, as of ${day}. Run: reports in a row with net buying, or net selling, of shares.</p></section>`;
    box.querySelectorAll(".cty-r a,#sct-r tbody tr").forEach((el) => el.onclick = (ev) => { if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); open(el.dataset.s); });
  }

  async function draw(want) {
    if (!$("sector-body")) return;
    if (!want) return list();
    const box = $("sector-body"), my = ++seq;
    if (!data) { box.innerHTML = `<div class="skl" aria-busy="true"><i></i><i></i><i></i></div>`; data = await api("rpc/sector_flows", { method: "POST", body: "{}" }).catch(() => null); if (my !== seq) return; }
    if (!data?.length) { data = null; box.innerHTML = `<div class="empty">Could not load the sector figures. <button type="button" class="link" id="sct-retry">Try again</button></div>`; $("sct-retry").onclick = () => draw(want); return; }
    const last = data.reduce((a, r) => r.d > a ? r.d : a, ""), dates = [...new Set(data.map((r) => r.d))].sort(), grand = data.find((r) => r.d === last && r.s === "Grand Total");
    const by = new Map(); data.forEach((r) => { if (r.s !== "Grand Total") (by.get(r.s) || by.set(r.s, []).get(r.s)).push(r); });
    const now = [...by].map(([s, rows]) => ({ s, rows, r: rows.find((x) => x.d === last) })).filter((x) => x.r).sort((a, b) => b.r.auc_usd - a.r.auc_usd);
    const cur = now.find((x) => slug(x.s) === want); if (!cur) return list();
    const { s, rows, r } = cur; sct.s = slug(s); syncUrl(); if (state.tab === "sector") document.title = `${s}: foreign investor flows and holdings in India · Indian Capital Tracker`;
    const recent = rows.slice(-6), six = recent.reduce((t, x) => t + (x.net_usd || 0), 0), [group, fdi] = MAP[s] || [];
    const at = (d) => rows.find((x) => x.d === d), W = innerWidth < 700 ? 330 : 600;
    const net = vbars(dates.map((d, i) => { const x = at(d); return { v: x ? x.net_usd : null, l: i % 3 === 0 || i === dates.length - 1 ? toDMY(d).replace(/ \d{4}$/, "") : "", t: x ? `Fortnight to ${toDMY(d)}: ${signed(x.net_usd)}` : `${toDMY(d)}: not available` }; }), { signed: true, W, money: true });
    const held = vbars(dates.map((d, i) => { const x = at(d); return { v: x ? x.auc_usd : null, l: i % 3 === 0 || i === dates.length - 1 ? toDMY(d).replace(/ \d{4}$/, "") : "", t: x ? `${toDMY(d)}: ${fmtUsd(x.auc_usd)}` : `${toDMY(d)}: not available` }; }), { W, money: true });
    const fy = fdi ? (flows.dpiit || []).filter((x) => x.kind === "sector" && x.name === fdi && /^\d{4}/.test(x.fy)) : [];
    const deals = group ? uniqueDeals(state.events.filter((e) => when(e) >= Date.now() - 365 * 864e5 && e.event_type !== "regulation" && (e.flow_kind || "capital") === "capital" && FIRM.has(e.deal_stage) && isNamedDeal(e) && isOneDeal(e) && sectorOf(e) === group && amountCr(e))).sort((a, b) => amountCr(b).usd - amountCr(a).usd).slice(0, 6) : [];
    box.innerHTML = `<p style="margin:0 0 10px"><button type="button" class="csvbtn" id="sct-all">← All sectors, ranked</button></p><div class="cb-pick"><label class="cb-lbl" for="sct-s">Sector</label><select id="sct-s" style="min-height:40px">${[...now].sort((a, b) => a.s.localeCompare(b.s)).map((x) => `<option value="${slug(x.s)}"${x === cur ? " selected" : ""}>${esc(x.s)}</option>`).join("")}</select></div>
      <div class="cty-h"><h2>${esc(s)}</h2><p class="cty-lead">Foreign portfolio investors hold ${fmtUsd(r.auc_usd)} here, ${share(r.auc_usd, grand?.auc_usd)} of everything they own in India. In the fortnight to ${toDMY(last)} they ${r.net_usd < 0 ? "sold" : "bought"} a net ${fmtUsd(Math.abs(r.net_usd))}. These figures count shares, bonds and hybrids together.</p>
        <button type="button" class="csvbtn" id="sct-link">Copy link to this page</button></div>
      <div class="cty-2"><section class="watch"><h3>Bought and sold, by fortnight</h3><div class="cb-g">${tile(signed(r.net_usd), `net in the fortnight to ${toDMY(last)}`)}${tile(signed(six), `net over the last ${recent.length} reports`)}</div><div class="cty-c">${net}</div></section>
        <section class="watch"><h3>Value held</h3><div class="cb-g">${tile(fmtUsd(r.auc_usd), `held on ${toDMY(last)}`)}${tile(share(r.auc_usd, grand?.auc_usd), "of all FPI holdings in India")}</div><div class="cty-c">${held}</div><p class="note">Value moves with prices as well as with buying and selling.</p></section></div>
      <section class="watch"><h3>All sectors: shares, bonds and hybrids</h3><div class="scroll"><table class="ivt" id="sct-t"><thead><tr><th scope="col">Sector</th><th scope="col" class="num">Held</th><th scope="col" class="num w-w">Share</th><th scope="col" class="num">Latest fortnight</th><th scope="col" class="num w-w">Last ${recent.length} reports</th></tr></thead><tbody>${now.map((x) => { const n6 = x.rows.slice(-6).reduce((t, y) => t + (y.net_usd || 0), 0);
        return `<tr data-s="${slug(x.s)}"${x === cur ? ' aria-current="true"' : ""}><td><a class="nm" href="/sectors/${slug(x.s)}">${esc(x.s)}</a></td><td class="num">${fmtUsd(x.r.auc_usd)}</td><td class="num w-w">${share(x.r.auc_usd, grand?.auc_usd)}</td><td class="num">${signed(x.r.net_usd)}</td><td class="num w-w">${signed(n6)}</td></tr>`; }).join("")}</tbody></table></div>
        <p class="note">Source: NSDL, fortnightly FPI sector report. Shares, bonds and hybrids together; the ranked list counts shares only. ${dates.length} reporting dates since ${toDMY(dates[0])}; a date NSDL's report was not collected for is missing, not zero.</p></section>
      <div class="cty-2"><section class="watch"><h3>FDI equity by year</h3>${fy.length ? `<div class="cty-c">${vbars(fy.map((x, i) => ({ v: +x.usd_m, l: x.fy, t: `${x.fy}${i === fy.length - 1 ? " (part year)" : ""}: ${fmtUsd(+x.usd_m)}`, dim: i === fy.length - 1 })), { color: "var(--c-in)", W, money: true })}</div><p class="note">DPIIT sector: ${esc(fdi)}. DPIIT groups companies differently from NSDL, so the two do not match exactly. The latest year is part-filled.</p>` : '<p class="sub">DPIIT\'s fact sheet names only the ten largest FDI sectors, and none of them matches this one.</p>'}
          <p class="note"><button type="button" class="link" id="sct-cap">Check the FDI limit for this sector</button></p></section>
        <section class="watch"><h3>Largest deals, 12 months</h3>${deals.map((e) => `<div class="cty-r"><span><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a><small class="sub">${toDMY(dayStr(when(e)))}</small></span><b class="num">${fmtUsd(amountCr(e).usd)}</b></div>`).join("") || `<p class="sub">${group ? "No agreed or completed deal with an amount in our stories." : "Our news groups have no match for this sector, so no deals are listed."}</p>`}
          ${group ? `<p class="note">News group: ${esc(group)}, wider than NSDL's sector and read from the headline, so a deal can be misplaced.</p>` : ""}</section></div>`;
    $("sct-all").onclick = () => open(null);
    $("sct-s").onchange = (e) => draw(e.target.value);
    $("sct-link").onclick = () => copyLink(`${location.origin}/sectors/${slug(s)}`, $("sct-link"));
    $("sct-cap").onclick = () => { setTab("regulation"); toTop(); };
    $("sct-t").onclick = (ev) => { const tr = ev.target.closest("tr[data-s]"); if (!tr || ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); open(tr.dataset.s); };
  }
  return { draw };
})();
