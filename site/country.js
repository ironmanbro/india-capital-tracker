/* Country pages: money coming into India from one country, and Indian money going there. Loaded only when the page is opened.
   Uses the main page's helpers (state, api, fmtUsd, countryOf ...). There is no "net" figure on purpose: FDI is money received, FPI holdings
   are a stock, and outbound investment is money committed, so subtracting one from another would mean nothing. */
var ictCountry = (function () {
  const START = ["United States", "Singapore", "Mauritius", "UAE", "Japan", "Netherlands", "United Kingdom", "Luxembourg", "France", "Canada"];
  const LAND = /^(china|hong kong|macau|bangladesh|pakistan|bhutan|nepal|myanmar|afghanistan)$/i;
  const slug = (c) => c.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
  const cache = {}; let cur = null, seq = 0;
  const names = () => {
    const n = new Map(START.map((c) => [c, 0]));
    state.events.forEach((e) => { const c = countryOf(e); if (c && !/^(india|international|nordic|global)/i.test(c) && e.event_type !== "regulation") n.set(c, (n.get(c) || 0) + 1); });
    (flows.dpiit || []).forEach((x) => { const c = x.kind === "country" && /^\d{4}/.test(x.fy) && countryName(x.name); if (c && !n.has(c)) n.set(c, 0); });
    return [...n.keys()].sort();
  };
  const monthName = (m) => `${MONTH_ABBR[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
  const pct = (a, b) => b ? Math.round((a / b - 1) * 100) : null;
  const the = (c) => /^(united|uae|netherlands|cayman)/i.test(c) ? `the ${c}` : c;
  const usdOfCr = (cr) => +cr * 10 / usdInr();

  // The latest full financial year; DPIIT's newest column covers only part of a year.
  function fdiYears(rows) { const y = (rows || []).filter((r) => /^\d{4}/.test(r.fy)); return { years: y, part: y[y.length - 1], full: y[y.length - 2], total: (rows || []).find((r) => r.fy === "cumulative") }; }

  // One plain sentence. Each half is said only when its source has a figure.
  function lead(c, B, F, D) {
    const out = [];
    if (F.full) out.push(`${fmtUsd(+F.full.usd_m)} of FDI equity reached India from ${the(c)} in ${F.full.fy}`);
    else if (D.firmIn) out.push(`Investors from ${the(c)} made ${nfmt(D.firmIn)} reported investment${D.firmIn === 1 ? "" : "s"} in India in the last 12 months`);
    if (+B.odi_12m) { const p = pct(+B.odi_12m, +B.odi_prev12m); out.push(`Indian companies committed ${fmtUsd(+B.odi_12m)} there in the 12 months to ${monthName(B.odi_to)}${p != null && Math.abs(p) >= 5 && +B.odi_prev12m >= 50 ? `, ${Math.abs(p)}% ${p > 0 ? "more" : "less"} than the year before` : ""}`); }
    return out.length ? out.join("; ") + "." : `Little money is recorded between India and ${the(c)} in the sources used here.`;
  }
  const tile = (k, l) => `<div><b>${k}</b><span>${l}</span></div>`;
  const none = (t) => `<p class="sub">${t}</p>`;

  async function draw(c) {
    const box = $("country-body"); if (!box) return;
    const all = names();
    const hit = all.find((x) => slug(x) === slug(c || cur || START[0]));
    // Countries beyond the first ten are known only once the stories are in, and those redraw this page: do not open another country meanwhile.
    if (!hit && !state.events.length) { box.innerHTML = `<div class="skl" aria-busy="true"><i></i><i></i><i></i></div>`; return; }
    c = hit || START[0];
    cur = c; cty.c = slug(c); syncUrl(); if (state.tab === "country") document.title = `${c} and India: FDI, FPI and outbound investment · Indian Capital Tracker`; const my = ++seq, cn = esc(c);
    const pick = `<div class="cb-pick"><label class="cb-lbl" for="cty-c">Country</label><select id="cty-c" style="min-height:40px">${all.map((x) => `<option${x === c ? " selected" : ""}>${esc(x)}</option>`).join("")}</select>
      <div class="qviews cb-chips" role="group" aria-label="Main countries">${START.map((x) => `<button type="button" data-cc="${esc(x)}" aria-pressed="${x === c}">${esc(x)}</button>`).join("")}</div></div>`;
    const wire = () => { $("cty-c").onchange = (e) => go(e.target.value); box.querySelectorAll("[data-cc]").forEach((b) => b.onclick = () => go(b.dataset.cc)); };
    if (!cache[c] || !state.events.length) {
      box.innerHTML = pick + `<div class="skl" aria-busy="true"><i></i><i></i><i></i></div>`; wire();
      try { cache[c] = cache[c] || await api("rpc/country_page", { method: "POST", body: JSON.stringify({ c }) }); }
      catch { if (my === seq) { box.innerHTML = pick + `<div class="empty">Could not load ${cn}. <button type="button" class="link" id="cty-retry">Try again</button></div>`; wire(); $("cty-retry").onclick = () => draw(c); } return; }
      if (my !== seq || !state.events.length) return;   // another country was picked, or the stories are still loading (they redraw this page)
    }
    const B = cache[c], F = fdiYears(B.fdi), D = countryDeals(c), A = B.auc;
    const W = innerWidth < 700 ? 330 : 600;   // drawn near its real size, so the labels stay readable
    const inTiles = [
      F.full ? tile(fmtUsd(+F.full.usd_m), `FDI equity received in ${F.full.fy}${B.fdi_all?.[F.full.fy] ? ` · ${(F.full.usd_m / B.fdi_all[F.full.fy] * 100).toFixed(1)}% of India's total` : ""}`) : "",
      F.part && F.part !== F.full ? tile(fmtUsd(+F.part.usd_m), `FDI equity in ${F.part.fy} so far, fact sheet to ${esc(F.part.edition || "")}`) : "",
      A ? tile(fmtUsd(usdOfCr(A.total_cr)), `Indian shares and bonds held by its FPIs · ${(A.total_cr / A.all_cr * 100).toFixed(1)}% of all FPI holdings`) : "",
      tile(nfmt(D.firmIn), `investments reported, 12 months · ${D.stages(D.ins)}`),
      tile(nfmt(D.firmOut), `sales and exits reported, 12 months · ${D.stages(D.outs)}`),
      tile(nfmt(B.fpis || 0), `FPIs registered · ${nfmt(B.new_12m || 0)} new in 12 months · ${nfmt(B.expiring_90 || 0)} due for renewal in 90 days`),
    ].join("");
    const P = B.odi_parts || {}, mons = B.odi_months || [];
    const outTiles = +B.odi_12m ? [
      tile(fmtUsd(+B.odi_12m), `committed in the 12 months to ${monthName(B.odi_to)}`),
      tile(+B.odi_prev12m ? fmtUsd(+B.odi_prev12m) : "–", "committed in the 12 months before that"),
      tile(fmtUsd(+P.equity || 0), `equity · loans ${fmtUsd(+P.loan || 0)} · guarantees ${fmtUsd(+P.guarantee || 0)}`),
    ].join("") : "";
    const rules = state.events.filter((e) => e.event_type === "regulation" && new RegExp(`\\b${c === "United States" ? "(united states|USA|U\\.S\\.)" : c === "UAE" ? "(UAE|united arab emirates)" : c.replace(/[^a-z ]/gi, ".")}\\b`, "i").test(`${e.title} ${e.summary || ""}`)).sort((a, b) => when(b) - when(a)).slice(0, 4);
    box.innerHTML = pick + `<div class="cty-h"><h2>${cn} and India</h2><p class="cty-lead">${esc(lead(c, B, F, D))}</p>
        <button type="button" class="csvbtn" id="cty-link">Copy link to this page</button><div class="fl-slot" id="cty-follow" style="margin-top:8px"></div></div>
      <div class="cty-2">
        <section class="watch cty-in" aria-labelledby="cty-hi"><h3 id="cty-hi"><span class="cty-dot" aria-hidden="true">→</span> Money in: from ${cn} to India</h3><div class="cb-g">${inTiles}</div>
          ${F.years.length ? `<h4>FDI equity by financial year</h4><div class="cty-c">${vbars(F.years.map((r) => ({ v: +r.usd_m, l: r.fy, t: `${r.fy}${r === F.part ? " (part year)" : ""}: ${fmtUsd(+r.usd_m)}`, dim: r === F.part })), { color: "var(--c-in)", money: true, W })}</div><p class="note">DPIIT counts the country the money arrived from, which can be a holding company's country and not the owner's home. The paler bar is a part year.</p>`
            : none("DPIIT's fact sheet names only the ten largest FDI source countries, and this one is not among them.")}
          ${A ? "" : none("NSDL names only the ten largest countries by FPI holdings, and this one is not among them.")}</section>
        <section class="watch cty-out" aria-labelledby="cty-ho"><h3 id="cty-ho"><span class="cty-dot" aria-hidden="true">←</span> Money out: from India to ${cn}</h3>${outTiles ? `<div class="cb-g">${outTiles}</div>
          <h4>Committed each month</h4><div class="cty-c">${vbars(mons.map((r, i) => ({ v: +r.usd_m, l: i % 6 === 0 || i === mons.length - 1 ? monthName(r.m).replace(" 20", " '") : "", t: `${monthName(r.m)}: ${fmtUsd(+r.usd_m)}` })), { color: "var(--c-out)", W })}</div>
          <h4>By sector, 12 months</h4><div class="cty-c">${hrows((B.odi_sectors || []).map((r) => ({ l: titleCase(r.s).replace("Wholsale", "Wholesale").replace(/,(?=\S)/g, ", "), v: +r.usd_m, r: fmtUsd(+r.usd_m), c: "var(--c-out)" })))}</div>
          <h4>Largest Indian companies there, 12 months</h4><div class="cty-c">${hrows((B.odi_top || []).slice(0, 6).map((r) => ({ l: nameCase(r.p), v: +r.usd_m, r: fmtUsd(+r.usd_m), c: "var(--c-out)" })))}</div>
          <p class="note">RBI records money committed (equity, loans and guarantees), not money already sent. A guarantee may never be paid.</p>` : none(`RBI lists no Indian investment into ${cn} in the latest 12 months published.`)}</section>
      </div>
      <p class="note">Money in and money out are not subtracted from each other: one is money received, the other money committed, and FPI holdings are what is owned today.</p>
      <section class="watch"><h3>What changed this week</h3>${weekHtml(state.events.filter((e) => countryOf(e) === c), `<span id="cty-new"></span>`)}</section>
      <div class="cty-2">
        <section class="watch"><h3>Most active investors, 12 months</h3>${D.invs.map(([k, v]) => `<div class="cty-r"><span>${firmLink(k)}</span><span class="sub">${nfmt(v)} ${v === 1 ? "story" : "stories"}</span></div>`).join("") || none("No named investor in the last 12 months.")}</section>
        <section class="watch"><h3>Largest deals, 12 months</h3>${D.top.map((e) => `<div class="cty-r"><span><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a><small class="sub">${toDMY(dayStr(when(e)))}${STAGES[e.deal_stage] ? ` · ${STAGES[e.deal_stage][0]}` : ""}</small></span><b class="num">${fmtUsd(amountCr(e).usd)}</b></div>`).join("") || none("None with a reported amount.")}
          <p class="note">Amounts are the full size reported for each deal, including co-investors. Where the news names no country, exchange deals use the country the fund is registered in.</p>
          <button type="button" class="csvbtn" id="cty-deals">All deals from ${cn} →</button></section>
      </div>
      <section class="watch"><h3>Rules and tax for ${cn} investors</h3>
        ${LAND.test(c) ? `<p><b>Land-border rule.</b> Investors from countries sharing a land border with India, or with owners there, may need government approval even in open sectors. Check the exact case with the sector tool.</p>` : ""}
        ${rules.map((e) => `<div class="cty-r"><span><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a><small class="sub">${toDMY(dayStr(when(e)))} · ${esc(e.source_name || "")}</small></span></div>`).join("") || none(`No rule document held here names ${cn}.`)}
        <p class="note"><button type="button" class="link" id="cty-rules">Sector limits and withholding tax rates</button>. Treaty rates are not listed here: check the treaty text with a tax adviser.</p></section>`;
    box.insertAdjacentHTML("beforeend", `<section class="watch" id="cty-em" hidden></section>`);
    part("/follow.js", () => { if (my === seq && $("cty-follow")) $("cty-follow").innerHTML = ictFollow.button("country", slug(c), c); });
    wire(); map(c); peers(); newFpis(c, my);
    $("cty-link").onclick = () => copyLink(`${location.origin}/countries/${slug(c)}`, $("cty-link"));
    $("cty-deals").onclick = () => { clearView(); state.country = c; render(); setTab("feed"); toTop(); };
    $("cty-rules").onclick = () => { setTab("regulation"); toTop(); };
  }
  // The map of all countries. It is extra: the page works without it.
  const map = (c) => Promise.all([loadScript("/world.js"), loadScript("/flowmap.js")]).then(() => ictMap.draw($("cty-map"), c, go)).catch((e) => console.error(e));
  // Registrations of the last 7 days, one small list for all countries.
  let fresh = null;
  async function newFpis(c, my) {
    try { fresh ||= api(`fpi_registry?select=name,country&registered_on=gte.${dayStr(new Date(Date.now() - 7 * 864e5))}&limit=1000`); const n = (await fresh).filter((x) => countryName(x.country) === c).length;
      if (my === seq && $("cty-new")) $("cty-new").textContent = ` ${n ? nfmt(n) : "No"} new FPI${n === 1 ? "" : "s"} registered.`; } catch { fresh = null; }
  }
  // India next to other emerging markets, one year for all (World Bank).
  let em = null;
  async function peers() {
    try {
      em ||= fetch("/data/em-fdi.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }); const E = await em, el = $("cty-em"); if (!el) return;
      const y = Object.keys(E.rows[0].y).sort().filter((k) => E.rows.every((r) => r.y[k] != null)), Y = y.at(-1), show = y.slice(-5), rows = [...E.rows].sort((a, b) => b.y[Y] - a.y[Y]), i = rows.findIndex((r) => r.c === "IND");
      const v = (n) => `${n < 0 ? "−" : ""}${fmtUsd(Math.abs(n))}`;
      el.innerHTML = `<h3>India next to other emerging markets</h3><p class="sub">In ${Y} India took in ${v(rows[i].y[Y])} of foreign direct investment, number ${i + 1} of these ${rows.length} countries.</p>
        <div class="scroll"><table class="ivt cty-emt"><thead><tr><th scope="col">Country</th>${show.map((k, n) => `<th scope="col" class="num${n < show.length - 2 ? " w-w" : ""}">${k}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr${r.c === "IND" ? ' class="me"' : ""}><td>${esc(r.name)}</td>${show.map((k, n) => `<td class="num${n < show.length - 2 ? " w-w" : ""}">${v(r.y[k])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <p class="note">Net inflows, after money taken back out, by calendar year (World Bank, updated ${toDMY(E.updated)}, CC BY 4.0). So these are lower than DPIIT's figures above, which count equity received. A chosen group, not all emerging markets.</p>`;
      el.hidden = false;
    } catch (e) { em = null; console.error(e); }
  }
  const go = (c) => draw(c);
  return { draw, slug };
})();
