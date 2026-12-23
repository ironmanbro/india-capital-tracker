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
  let data = null, seq = 0;
  const signed = (v) => { const t = fmtUsd(Math.abs(v)); return /[1-9]/.test(t) ? (v < 0 ? "−" : "+") + t : t; };
  const share = (a, b) => b ? `${(a / b * 100).toFixed(1)}%` : "–";
  const tile = (k, l) => `<div><b>${k}</b><span>${l}</span></div>`;

  async function draw(want) {
    const box = $("sector-body"), my = ++seq; if (!box) return;
    if (!data) { box.innerHTML = `<div class="skl" aria-busy="true"><i></i><i></i><i></i></div>`; data = await api("rpc/sector_flows", { method: "POST", body: "{}" }).catch(() => null); if (my !== seq) return; }
    if (!data?.length) { data = null; box.innerHTML = `<div class="empty">Could not load the sector figures. <button type="button" class="link" id="sct-retry">Try again</button></div>`; $("sct-retry").onclick = () => draw(want); return; }
    const last = data.reduce((a, r) => r.d > a ? r.d : a, ""), dates = [...new Set(data.map((r) => r.d))].sort(), grand = data.find((r) => r.d === last && r.s === "Grand Total");
    const by = new Map(); data.forEach((r) => { if (r.s !== "Grand Total") (by.get(r.s) || by.set(r.s, []).get(r.s)).push(r); });
    const now = [...by].map(([s, rows]) => ({ s, rows, r: rows.find((x) => x.d === last) })).filter((x) => x.r).sort((a, b) => b.r.auc_usd - a.r.auc_usd);
    const cur = now.find((x) => slug(x.s) === want) || now[0], { s, rows, r } = cur; sct.s = slug(s); syncUrl();
    const recent = rows.slice(-6), six = recent.reduce((t, x) => t + (x.net_usd || 0), 0), [group, fdi] = MAP[s] || [];
    const at = (d) => rows.find((x) => x.d === d), W = innerWidth < 700 ? 330 : 600;
    const net = vbars(dates.map((d, i) => { const x = at(d); return { v: x ? x.net_usd : null, l: i % 3 === 0 || i === dates.length - 1 ? toDMY(d).replace(/ \d{4}$/, "") : "", t: x ? `Fortnight to ${toDMY(d)}: ${signed(x.net_usd)}` : `${toDMY(d)}: not available` }; }), { signed: true, W, money: true });
    const held = vbars(dates.map((d, i) => { const x = at(d); return { v: x ? x.auc_usd : null, l: i % 3 === 0 || i === dates.length - 1 ? toDMY(d).replace(/ \d{4}$/, "") : "", t: x ? `${toDMY(d)}: ${fmtUsd(x.auc_usd)}` : `${toDMY(d)}: not available` }; }), { W, money: true });
    const fy = fdi ? (flows.dpiit || []).filter((x) => x.kind === "sector" && x.name === fdi && /^\d{4}/.test(x.fy)) : [];
    const deals = group ? uniqueDeals(state.events.filter((e) => when(e) >= Date.now() - 365 * 864e5 && e.event_type !== "regulation" && (e.flow_kind || "capital") === "capital" && FIRM.has(e.deal_stage) && isNamedDeal(e) && isOneDeal(e) && sectorOf(e) === group && amountCr(e))).sort((a, b) => amountCr(b).usd - amountCr(a).usd).slice(0, 6) : [];
    box.innerHTML = `<div class="cb-pick"><label class="cb-lbl" for="sct-s">Sector</label><select id="sct-s" style="min-height:40px">${[...now].sort((a, b) => a.s.localeCompare(b.s)).map((x) => `<option value="${slug(x.s)}"${x === cur ? " selected" : ""}>${esc(x.s)}</option>`).join("")}</select></div>
      <div class="cty-h"><h2>${esc(s)}</h2><p class="cty-lead">Foreign portfolio investors hold ${fmtUsd(r.auc_usd)} here, ${share(r.auc_usd, grand?.auc_usd)} of everything they own in India. In the fortnight to ${toDMY(last)} they ${r.net_usd < 0 ? "sold" : "bought"} a net ${fmtUsd(Math.abs(r.net_usd))}.</p>
        <button type="button" class="csvbtn" id="sct-link">Copy link to this page</button></div>
      <div class="cty-2"><section class="watch"><h3>Bought and sold, by fortnight</h3><div class="cb-g">${tile(signed(r.net_usd), `net in the fortnight to ${toDMY(last)}`)}${tile(signed(six), `net over the last ${recent.length} reports`)}</div><div class="cty-c">${net}</div></section>
        <section class="watch"><h3>Value held</h3><div class="cb-g">${tile(fmtUsd(r.auc_usd), `held on ${toDMY(last)}`)}${tile(share(r.auc_usd, grand?.auc_usd), "of all FPI holdings in India")}</div><div class="cty-c">${held}</div><p class="note">Value moves with prices as well as with buying and selling.</p></section></div>
      <section class="watch"><h3>All sectors</h3><div class="scroll"><table class="ivt" id="sct-t"><thead><tr><th scope="col">Sector</th><th scope="col" class="num">Held</th><th scope="col" class="num w-w">Share</th><th scope="col" class="num">Latest fortnight</th><th scope="col" class="num w-w">Last ${recent.length} reports</th></tr></thead><tbody>${now.map((x) => { const n6 = x.rows.slice(-6).reduce((t, y) => t + (y.net_usd || 0), 0);
        return `<tr data-s="${slug(x.s)}"${x === cur ? ' aria-current="true"' : ""}><td><a class="nm" href="/sectors/${slug(x.s)}">${esc(x.s)}</a></td><td class="num">${fmtUsd(x.r.auc_usd)}</td><td class="num w-w">${share(x.r.auc_usd, grand?.auc_usd)}</td><td class="num">${signed(x.r.net_usd)}</td><td class="num w-w">${signed(n6)}</td></tr>`; }).join("")}</tbody></table></div>
        <p class="note">Source: NSDL, fortnightly FPI sector report. Equity, debt and hybrids together. ${dates.length} reporting dates since ${toDMY(dates[0])}; a date NSDL's report was not collected for is missing, not zero.</p></section>
      <div class="cty-2"><section class="watch"><h3>FDI equity by year</h3>${fy.length ? `<div class="cty-c">${vbars(fy.map((x, i) => ({ v: +x.usd_m, l: x.fy, t: `${x.fy}${i === fy.length - 1 ? " (part year)" : ""}: ${fmtUsd(+x.usd_m)}`, dim: i === fy.length - 1 })), { color: "var(--c-in)", W, money: true })}</div><p class="note">DPIIT sector: ${esc(fdi)}. DPIIT groups companies differently from NSDL, so the two do not match exactly. The latest year is part-filled.</p>` : '<p class="sub">DPIIT\'s fact sheet names only the ten largest FDI sectors, and none of them matches this one.</p>'}
          <p class="note"><button type="button" class="link" id="sct-cap">Check the FDI limit for this sector</button></p></section>
        <section class="watch"><h3>Largest deals, 12 months</h3>${deals.map((e) => `<div class="cty-r"><span><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a><small class="sub">${toDMY(dayStr(when(e)))}</small></span><b class="num">${fmtUsd(amountCr(e).usd)}</b></div>`).join("") || `<p class="sub">${group ? "No agreed or completed deal with an amount in our stories." : "Our news groups have no match for this sector, so no deals are listed."}</p>`}
          ${group ? `<p class="note">News group: ${esc(group)}, wider than NSDL's sector and read from the headline, so a deal can be misplaced.</p>` : ""}</section></div>`;
    $("sct-s").onchange = (e) => draw(e.target.value);
    $("sct-link").onclick = () => copyLink(`${location.origin}/sectors/${slug(s)}`, $("sct-link"));
    $("sct-cap").onclick = () => { setTab("regulation"); toTop(); };
    $("sct-t").onclick = (ev) => { const tr = ev.target.closest("tr[data-s]"); if (!tr || ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); draw(tr.dataset.s); toTop(); };
  }
  return { draw };
})();
