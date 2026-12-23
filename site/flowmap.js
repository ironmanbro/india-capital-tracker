/* Flow map on Home and the Country pages: lines run from each country to India (FDI received) or from India to it (money committed abroad).
   Line width follows the amount. The two are separate views and are never subtracted. Needs /world.js for the outlines. */
var ictMap = (function () {
  const AT = { Singapore: [103.8, 1.3], "United States": [-98, 39], Mauritius: [57.6, -20.3], Japan: [138, 36.5], UAE: [54.4, 24], Netherlands: [5.3, 52.2], "United Kingdom": [-1.5, 52.8], Cyprus: [33.2, 35], "Cayman Islands": [-81.3, 19.3],
    Germany: [10.4, 51], Luxembourg: [6.1, 49.8], France: [2.4, 46.6], Canada: [-106, 56], Switzerland: [8.2, 46.8], "Hong Kong": [114.2, 22.3], "South Korea": [127.8, 36.3], Australia: [134, -25], Indonesia: [113, -1], "Saudi Arabia": [45, 24], Oman: [56, 21],
    Brazil: [-52, -10], "South Africa": [24, -29], Ireland: [-8, 53.2], Spain: [-3.6, 40.2], Norway: [9, 61], Belgium: [4.6, 50.6], "Sri Lanka": [80.7, 7.8], Bangladesh: [90.3, 23.8], Vietnam: [106, 16], Mozambique: [35, -18], Russia: [60, 58], Italy: [12.5, 42.8] };
  const W = 1000, TOP = 76, LOW = -42, H = Math.round((TOP - LOW) / 360 * W * 1.15), X = (lo) => (lo + 180) / 360 * W, Y = (la) => (TOP - la) / (TOP - LOW) * H, IN = [X(79), Y(22)];
  const path = (P) => P.map((r) => "M" + r.map((q) => `${X(q[0]).toFixed(1)} ${Y(Math.max(LOW - 5, Math.min(TOP + 5, q[1]))).toFixed(1)}`).join("L") + "Z").join("");
  let dir = "in", land = "";   // what each map shows is kept on its own box: Home and the Country pages both have one

  function rows() {
    if (dir === "out") return { r: (home.data?.odi_top_country || []).map((x) => ({ c: countryName(x.c), v: +x.usd_m })), when: `${new Date().getFullYear()} so far`, src: "RBI" };
    const all = (flows.dpiit || []).filter((x) => x.kind === "country" && /^\d{4}/.test(x.fy)), y = [...new Set(all.map((x) => x.fy))].sort(), fy = y[y.length - 2] || y[0];   // the newest year is still part-filled
    return { r: all.filter((x) => x.fy === fy).map((x) => ({ c: countryName(x.name), v: +x.usd_m })).sort((a, b) => b.v - a.v), when: fy, src: "DPIIT" };
  }
  async function draw(el, cur, go) {
    if (!el) return;
    if (dir === "out" && !home.data) await loadHome();
    if (dir === "in" && !(flows.dpiit || []).length) await loadFlows();
    const { r, when, src } = rows(); if (!r.length) { el.innerHTML = ""; el.dataset.k = ""; return; }
    const max = Math.max(...r.map((x) => x.v)), key = `${dir}|${when}|${CCY}|${r.length}`, on = (c) => c === cur;
    if (el.dataset.k === key && el.firstChild) {   // same figures: move the highlight only, without drawing the lines again
      el.querySelectorAll("[data-m]").forEach((g) => { g.classList.toggle("on", on(g.dataset.m)); if (g.tagName === "BUTTON") g.setAttribute("aria-current", on(g.dataset.m)); }); wire(el, cur, go); return;
    }
    el.dataset.k = key; land ||= `<path class="land" d="${path(ICT_WORLD)}"/><path class="ind" d="${path(ICT_INDIA)}"/>`;
    const line = (x) => {
      const at = AT[x.c]; if (!at) return "";
      const [a, b] = [X(at[0]), Y(at[1])], d = Math.hypot(IN[0] - a, IN[1] - b), w = 1.5 + 7 * Math.sqrt(x.v / max), cx = (a + IN[0]) / 2, cy = Math.max(6, (b + IN[1]) / 2 - d * .22);
      return `<g data-m="${esc(x.c)}" class="${on(x.c) ? "on" : ""}" data-tip="${esc(`${x.c}: ${fmtUsd(x.v)} (${when})`)}"><path class="fl" pathLength="1" stroke-width="${w.toFixed(1)}" d="M${a.toFixed(1)} ${b.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${IN[0].toFixed(1)} ${IN[1].toFixed(1)}"/><circle class="dot" cx="${a.toFixed(1)}" cy="${b.toFixed(1)}" r="4"/><circle class="hit" cx="${a.toFixed(1)}" cy="${b.toFixed(1)}" r="${isPhone() ? 26 : 14}"/></g>`;
    };
    el.innerHTML = `<section class="fm watch" aria-labelledby="${el.id}-t" style="--fc:var(${dir === "in" ? "--c-in" : "--c-out"});--from:${dir === "in" ? 1 : -1}"><div class="fm-h"><div><h3 id="${el.id}-t">${dir === "in" ? "Where FDI into India comes from" : "Where Indian companies invest"}</h3><span class="sub">${dir === "in" ? `FDI equity, ${esc(when)}, the ten largest countries (${src})` : `Money committed, ${esc(when)}, the largest countries (${src})`}</span></div>
        <div class="seg" role="group" aria-label="Direction"><button type="button" data-d="in" aria-pressed="${dir === "in"}">Money in</button><button type="button" data-d="out" aria-pressed="${dir === "out"}">Money out</button></div></div>
      <svg viewBox="${isPhone() ? `150 0 780 ${H}` : `0 0 ${W} ${H}`}" role="img" aria-label="Map: ${esc(r.map((x) => `${x.c} ${fmtUsd(x.v)}`).join(", "))}">${land}${r.map(line).join("")}<circle cx="${IN[0]}" cy="${IN[1]}" r="6" fill="var(--ink)"/></svg>
      <ol>${r.map((x) => `<li><button type="button" data-m="${esc(x.c)}" aria-current="${on(x.c)}"><span>${esc(x.c)}</span><b class="num">${fmtUsd(x.v)}</b></button></li>`).join("")}</ol></section>`;
    const box = el.firstChild; box.classList.add("go"); setTimeout(() => box.classList.remove("go"), 1200);
    wire(el, cur, go);
  }
  function wire(el, cur, go) {
    el.querySelectorAll("[data-m]").forEach((b) => b.onclick = () => { go(b.dataset.m); if (el.id === "cty-map") $("country-body").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
    el.querySelectorAll("[data-d]").forEach((b) => b.onclick = () => { dir = b.dataset.d; draw(el, cur, go); });
  }
  return { draw };
})();
