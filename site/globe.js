/* Capital flow globe. Loaded lazily the first time its card scrolls into view; cobe 2.0.1 (MIT) is imported on demand from /vendor/cobe.js.
   Every figure comes from the page's own data: flows.dpiit (FDI by source country), state.events (deals by investor country) and fpi_country_counts.
   The only fixed data here is geography: country centroids and the two India hubs. A country with no centroid is listed, never invented. */
(function () {
  "use strict";
  var RM = matchMedia("(prefers-reduced-motion: reduce)"), $ = function (id) { return document.getElementById(id); };
  var LL = { "United States": [38, -97], Singapore: [1.35, 103.82], Mauritius: [-20.2, 57.55], Japan: [36.2, 138.25], Netherlands: [52.13, 5.29], UAE: [24, 54], "Cayman Islands": [19.31, -81.25], Cyprus: [35.13, 33.43],
    "United Kingdom": [54, -2], Germany: [51.17, 10.45], Canada: [56.13, -106.35], "South Korea": [35.9, 127.77], China: [35.86, 104.2], France: [46.6, 2.2], Sweden: [60.13, 18.64], Switzerland: [46.82, 8.23],
    "Hong Kong": [22.32, 114.17], Australia: [-25.27, 133.78], Luxembourg: [49.8, 6.13], Ireland: [53.41, -8.24], Italy: [41.87, 12.57], Spain: [40.46, -3.75], Norway: [60.47, 8.47], Denmark: [56.26, 9.5],
    Finland: [61.92, 25.75], Belgium: [50.5, 4.47], Malaysia: [4.21, 101.98], Thailand: [15.87, 100.99], "Saudi Arabia": [23.89, 45.08], Qatar: [25.35, 51.18], Kuwait: [29.31, 47.48], Bahrain: [26.07, 50.55],
    Oman: [21.47, 55.98], Israel: [31.05, 34.85], Brazil: [-14.24, -51.93], "South Africa": [-30.56, 22.94], Russia: [61.52, 105.32], Taiwan: [23.7, 121], Indonesia: [-0.79, 113.92], Vietnam: [14.06, 108.28],
    "British Virgin Islands": [18.42, -64.64], Bermuda: [32.31, -64.75], Seychelles: [-4.68, 55.49], Jersey: [49.21, -2.13], Guernsey: [49.45, -2.58], "New Zealand": [-40.9, 174.89], Austria: [47.52, 14.55],
    Poland: [51.92, 19.15], Turkey: [38.96, 35.24], Egypt: [26.82, 30.8], Mexico: [23.63, -102.55], Philippines: [12.88, 121.77] };
  var HUBS = [["Mumbai", [19.076, 72.8777]], ["GIFT City", [23.1645, 72.6869]]], MUM = HUBS[0][1];
  var EM = [0.0627, 0.7255, 0.5059], CY = [0.2196, 0.7412, 0.9725], HI = [0.78, 1, 0.92], ELEV = 0.02, WIN = { "30": "30D", "365": "1Y", all: "All" };
  var st = { m: "fdi", fy: null, win: "365", sel: null, hover: null, vis: false, fpi: null, fpiAsked: false, rows: [], unmapped: [], maps: null };
  var cobe = null, inst = null, raf = 0, stage, tip, size = 0, phi = 3 * Math.PI / 2 - MUM[1] * Math.PI / 180, theta = 0.3, tPhi = null, tTheta = null, vPhi = 0, drag = null, over = false, t0 = 0, wantLive = false;

  function canon(n) { var t = String(n == null ? "" : n).trim(); if (!t) return ""; var c = (typeof COUNTRY !== "undefined" && COUNTRY[t.toLowerCase()]) || t; return countryName(c); }
  var isIndia = function (k) { return /^india|gift/i.test(k); };

  // ---- Real aggregates, straight from the page's data ----
  function aggregate() {
    var fdi = {}, deals = {}, fpi = {}, fys = [];
    (flows.dpiit || []).forEach(function (r) { if (r.kind === "country" && r.fy !== "cumulative" && fys.indexOf(r.fy) < 0) fys.push(r.fy); });
    fys.sort(); if (!st.fy || fys.indexOf(st.fy) < 0) st.fy = fys[fys.length - 1] || null;
    (flows.dpiit || []).forEach(function (r) { if (r.kind === "country" && r.fy === st.fy) { var k = canon(r.name); if (k && !isIndia(k)) fdi[k] = (fdi[k] || 0) + (+r.usd_m || 0); } });
    var since = st.win === "all" ? 0 : Date.now() - (+st.win) * 864e5, allDeals = {};
    (state.events || []).forEach(function (e) {
      var c = countryOf(e), k = canon(c); if (!k || isIndia(k)) return;
      if ((e.flow_kind || "capital") !== "capital" || !FIRM.has(e.deal_stage) || (e.event_types || []).indexOf("entry") < 0 || !isNamedDeal(e)) return;
      var a = amountCr(e); if (!a || a.usd > 10000) return;
      var o = allDeals[k] || (allDeals[k] = { key: c, n: 0 }); o.n++;                                   // all-time count, used to enable the Filter button
      if (since && new Date(e.published_at || e.fetched_at) < since) return;
      var d = deals[k] || (deals[k] = { v: 0, n: 0, key: c }); d.v += a.usd; d.n++;
    });
    (st.fpi || []).forEach(function (r) { var k = canon(r.country); if (k && !isIndia(k)) fpi[k] = (fpi[k] || 0) + (+r.n || 0); });
    st.maps = { fdi: fdi, deals: deals, fpi: fpi, all: allDeals, fys: fys };
  }
  function buildRows() {
    aggregate();
    var src = st.maps, map = src[st.m], rows = [], un = [];
    Object.keys(map).forEach(function (k) { var v = st.m === "deals" ? map[k].v : map[k]; if (!(v > 0)) return; (LL[k] ? rows : un).push({ k: k, v: v, ll: LL[k] }); });
    rows.sort(function (a, b) { return b.v - a.v; }); rows = rows.slice(0, 30);
    var max = rows.length ? rows[0].v : 1; rows.forEach(function (r) { r.share = r.v / max; r.size = 0.035 + 0.075 * Math.sqrt(r.share); });
    st.rows = rows; st.unmapped = un.map(function (r) { return r.k; });
    if (st.sel && !rows.some(function (r) { return r.k === st.sel; })) st.sel = null;
  }
  var fmtV = function (v) { return st.m === "fpi" ? nfmt(v) + " FPIs" : fmtUsd(v); };

  // ---- Projection: the same maths cobe uses, so hit-testing matches what is drawn ----
  function project(ll) {
    var r = ll[0] * Math.PI / 180, a = ll[1] * Math.PI / 180 - Math.PI, o = Math.cos(r), p = [-o * Math.cos(a), Math.sin(r), o * Math.sin(a)], R = 0.8 + ELEV, v = [p[0] * R, p[1] * R, p[2] * R];
    var ct = Math.cos(theta), cp = Math.cos(phi), stt = Math.sin(theta), sp = Math.sin(phi), c = cp * v[0] + sp * v[2], s = sp * stt * v[0] + ct * v[1] - cp * stt * v[2];
    return { x: (c + 1) / 2 * size, y: (-s + 1) / 2 * size, vis: -sp * ct * v[0] + stt * v[1] + cp * ct * v[2] >= 0 || c * c + s * s >= 0.64 };
  }
  var focusOn = function (ll) { tPhi = 3 * Math.PI / 2 - ll[1] * Math.PI / 180; tTheta = Math.max(-0.7, Math.min(0.7, ll[0] * Math.PI / 180)); if (RM.matches) { phi = tPhi; theta = tTheta; tPhi = tTheta = null; draw(true); } };

  // ---- Globe lifecycle ----
  function markers(pulse) {
    var out = [];
    HUBS.forEach(function (h) { out.push({ location: h[1], size: 0.06, color: CY }); });
    st.rows.forEach(function (r) {
      var on = r.k === st.sel || r.k === st.hover, s = r.size * (1 + 0.16 * r.share * pulse) * (on ? 1.35 : 1);
      out.push({ location: r.ll, size: s, color: on ? HI : EM });
    });
    return out;
  }
  function arcs() { return st.rows.map(function (r) { return { from: r.ll, to: MUM, color: EM }; }); }
  function draw(force) {
    if (!inst) return;
    var p = RM.matches ? 0 : Math.sin((performance.now() - t0) / 650);
    inst.update({ phi: phi, theta: theta, markers: markers(p), arcs: arcs() });
    if (force) place();
  }
  function frame() {
    raf = requestAnimationFrame(frame);
    if (!inst) return;
    if (drag) { /* position follows the pointer */ }
    else if (tPhi != null) {
      var d = Math.atan2(Math.sin(tPhi - phi), Math.cos(tPhi - phi)); phi += d * 0.09; theta += (tTheta - theta) * 0.09;
      if (Math.abs(d) < 0.002 && Math.abs(tTheta - theta) < 0.002) tPhi = tTheta = null;
    } else if (Math.abs(vPhi) > 0.0002) { phi += vPhi; vPhi *= 0.95; }
    else if (!over && !RM.matches) phi += 0.0035;                                                          // gentle auto-rotation, paused while the pointer is over the globe
    if (RM.matches && !drag && tPhi == null && Math.abs(vPhi) <= 0.0002) { place(); return; }
    draw(); place();
  }
  function make() {
    if (inst || !cobe || !st.vis || !stage) return;
    var w = Math.round(stage.clientWidth); if (w < 80) return; size = w;
    var cv = document.createElement("canvas"); cv.className = "globe-cv"; cv.setAttribute("aria-hidden", "true"); stage.insertBefore(cv, stage.firstChild);
    inst = cobe(cv, { width: w, height: w, devicePixelRatio: Math.min(2, window.devicePixelRatio || 1), phi: phi, theta: theta, dark: 1, diffuse: 1.2, mapSamples: 16000, mapBrightness: 5,
      baseColor: [0.0588, 0.0902, 0.1647], markerColor: EM, glowColor: [0.1176, 0.1608, 0.2314], arcColor: EM, arcWidth: 0.5, arcHeight: 0.18, markerElevation: ELEV, markers: markers(0), arcs: arcs() });
    t0 = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
  }
  function destroy() {
    cancelAnimationFrame(raf); raf = 0;
    if (inst) { try { inst.destroy(); } catch (e) {} inst = null; }
    if (stage) Array.prototype.slice.call(stage.children).forEach(function (n) { if (n !== tip) n.remove(); });
  }

  // ---- DOM: legend, detail, tooltip ----
  function renderOpt() {
    var el = $("globe-opt"); if (!el) return;
    if (st.m === "fdi") el.innerHTML = (st.maps.fys.slice(-4).reverse().map(function (fy) { return '<button type="button" data-v="' + fy + '" aria-pressed="' + (fy === st.fy) + '">FY ' + fy + "</button>"; })).join("");
    else if (st.m === "deals") el.innerHTML = Object.keys(WIN).map(function (w) { return '<button type="button" data-v="' + w + '" aria-pressed="' + (w === st.win) + '">' + WIN[w] + "</button>"; }).join("");
    else el.innerHTML = "";
    el.hidden = st.m === "fpi";
  }
  function renderSub() {
    var s = { fdi: "FDI equity inflow by source country · FY " + st.fy + " · DPIIT fact sheet", deals: "Agreed or completed deals into India, by investor country · last " + (st.win === "all" ? "all loaded deals" : WIN[st.win] === "30D" ? "30 days" : "year") + " · amounts from reported figures",
      fpi: "Number of FPIs registered with NSDL, by country. A count of registrants, not money" }[st.m];
    $("globe-sub").textContent = s;
  }
  function renderLegend() {
    var ul = $("globe-legend"); if (!ul) return;
    if (!st.rows.length) { ul.innerHTML = '<li class="empty">' + (st.m === "fpi" && !st.fpi ? "Loading FPI counts…" : "No figures for this selection.") + "</li>"; }
    else ul.innerHTML = st.rows.map(function (r) { return '<li><button type="button" data-k="' + esc(r.k) + '" aria-pressed="' + (r.k === st.sel) + '"><span class="gn">' + esc(r.k) + '</span><span class="gv">' + fmtV(r.v) + '</span><i style="width:' + Math.max(4, r.share * 100) + '%"></i></button></li>'; }).join("");
    $("globe-note").textContent = (st.unmapped.length ? "Not on the globe (no coordinates): " + st.unmapped.slice(0, 12).join(", ") + (st.unmapped.length > 12 ? " and " + (st.unmapped.length - 12) + " more" : "") + ". " : "") + (st.m === "deals" ? "Only deals that name a country count. " : "") + "Markers are sized by the figure shown; the two cyan markers are Mumbai and GIFT City.";
  }
  function figs(k) {
    var m = st.maps, f = m.fdi[k], d = m.deals[k], p = m.fpi[k];
    return '<dl><div><dt>FDI · FY ' + st.fy + "</dt><dd>" + (f > 0 ? usdBr(f) : "–") + "</dd></div><div><dt>Deals · " + (st.win === "all" ? "all loaded" : WIN[st.win]) + "</dt><dd>" + (d ? fmtUsd(d.v) + " · " + nfmt(d.n) + " deal" + (d.n === 1 ? "" : "s") : "–") + "</dd></div><div><dt>Registered FPIs</dt><dd>" + (p > 0 ? nfmt(p) : "–") + "</dd></div></dl>";
  }
  function renderDetail() {
    var el = $("globe-detail"), k = st.sel || st.hover;
    if (!k) { el.innerHTML = '<p class="sub">Hover or tap a marker, or pick a country, to see its figures.</p>'; return; }
    var a = st.maps.all[k], n = a ? a.n : 0;
    el.innerHTML = "<h4>" + esc(k) + "</h4>" + figs(k) + '<button type="button" class="reset" id="globe-go"' + (n ? "" : " disabled") + ">Filter deals by " + esc(k) + "</button>" + (n ? "" : '<p class="sub">No named deals from this country in the loaded feed.</p>');
  }
  function place() {
    if (!tip) return;
    var k = st.hover, r = k && st.rows.filter(function (x) { return x.k === k; })[0];
    if (!r) { tip.hidden = true; return; }
    var p = project(r.ll); if (!p.vis) { tip.hidden = true; return; }
    tip.hidden = false; tip.innerHTML = "<b>" + esc(r.k) + "</b> " + fmtV(r.v);
    var x = Math.max(8, Math.min(size - tip.offsetWidth - 8, p.x + 12)); tip.style.transform = "translate(" + x + "px," + Math.max(8, p.y - 34) + "px)";
  }
  function pick(ev) {
    var b = stage.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top, best = null, bd = 20;
    st.rows.forEach(function (r) { var p = project(r.ll); if (!p.vis) return; var d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = r.k; } });
    return best;
  }
  function select(k, focus) {
    st.sel = k; if (k && focus) { var r = st.rows.filter(function (x) { return x.k === k; })[0]; if (r) focusOn(r.ll); }
    renderLegend(); renderDetail(); draw();
  }
  function setHover(k) { if (k === st.hover) return; st.hover = k; stage.style.cursor = k ? "pointer" : "grab"; if (!st.sel) renderDetail(); draw(); place(); }

  // ---- Wiring ----
  function bind() {
    stage = $("globe-stage"); tip = $("globe-tip"); if (!stage || stage._g) return; stage._g = 1;
    stage.addEventListener("pointerdown", function (e) { drag = { x: e.clientX, y: e.clientY, mv: 0, px: e.clientX, py: e.clientY }; vPhi = 0; tPhi = tTheta = null; try { stage.setPointerCapture(e.pointerId); } catch (x) {} stage.style.cursor = "grabbing"; });
    stage.addEventListener("pointermove", function (e) {
      if (drag) { var dx = e.clientX - drag.px, dy = e.clientY - drag.py; drag.px = e.clientX; drag.py = e.clientY; drag.mv += Math.abs(dx) + Math.abs(dy); phi += dx * 0.006; vPhi = dx * 0.006; theta = Math.max(-0.7, Math.min(0.7, theta + dy * 0.004)); draw(true); }
      else setHover(pick(e));
    });
    var up = function (e) { if (!drag) return; var click = drag.mv < 5; drag = null; stage.style.cursor = "grab"; if (click) { var k = pick(e); select(k && k === st.sel ? null : k, !!k); } };
    stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", function () { drag = null; });
    stage.addEventListener("pointerenter", function () { over = true; }); stage.addEventListener("pointerleave", function () { over = false; setHover(null); });
    $("globe-measure").addEventListener("click", function (e) { var b = e.target.closest("button[data-m]"); if (!b) return; st.m = b.dataset.m; Array.prototype.forEach.call($("globe-measure").children, function (x) { x.setAttribute("aria-pressed", String(x === b)); }); if (st.m === "fpi") loadFpi(); refresh(); });
    $("globe-opt").addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; if (st.m === "fdi") st.fy = b.dataset.v; else st.win = b.dataset.v; refresh(); });
    $("globe-legend").addEventListener("click", function (e) { var b = e.target.closest("button[data-k]"); if (b) select(b.dataset.k === st.sel ? null : b.dataset.k, true); });
    $("globe-detail").addEventListener("click", function (e) {
      if (!e.target.closest("#globe-go") || !st.sel) return; var a = st.maps.all[st.sel]; if (!a) return;
      state.country = a.key; state.story = null; setTab("feed"); try { toTop(); } catch (x) {} render();                // the Feed's own country filter
    });
    if (window.ResizeObserver) { var t; new ResizeObserver(function () { clearTimeout(t); t = setTimeout(function () { if (inst && Math.abs(stage.clientWidth - size) > 4) { destroy(); make(); } }, 150); }).observe(stage); }
  }
  function loadFpi() {
    if (st.fpiAsked) return; st.fpiAsked = true;
    api("fpi_country_counts?select=country,n").then(function (r) { st.fpi = r || []; refresh(); }).catch(function () { st.fpiAsked = false; });
  }
  function ready() { return typeof flows !== "undefined" && flows.dpiit && flows.dpiit.length && typeof state !== "undefined"; }
  function refresh() {
    bind(); if (!stage) return;
    if (!ready()) { $("globe-sub").textContent = "Loading country figures…"; return; }
    buildRows(); renderOpt(); renderSub(); renderLegend(); renderDetail();
    if (st.nogl) $("globe-note").textContent = "WebGL is not available here, so the globe is off. The list shows the same figures. " + $("globe-note").textContent;
    stage.setAttribute("aria-label", "Globe of foreign capital sources. Largest: " + st.rows.slice(0, 5).map(function (r) { return r.k + " " + fmtV(r.v); }).join(", ") + ". The list beside it has the same figures.");
    if (st.vis && inst) draw(true);
  }
  function visible(v) {
    st.vis = v; bind();
    if (!v) { destroy(); return; }
    if (!st.nogl && !hasGL()) { st.nogl = true; $("globe-stage").hidden = true; }
    loadFpi(); refresh();
    if (st.nogl || inst) return;
    if (cobe) return make();
    import("/vendor/cobe.js").then(function (m) { cobe = m.default; make(); }).catch(function () { $("globe-note").textContent = "The globe could not load. The list shows the same figures."; });
  }
  function hasGL() { try { var c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) { return false; } }
  window.ictGlobe = { visible: visible, refresh: function () { if (stage || $("globe-card")) refresh(); }, _dbg: function () { return { live: !!inst, markers: inst ? st.rows.length + HUBS.length : 0, rows: st.rows.map(function (r) { return [r.k, r.v]; }), phi: phi, theta: theta, size: size }; }, _project: function (k) { var r = st.rows.filter(function (x) { return x.k === k; })[0]; return r && project(r.ll); }, _focus: function (k) { var r = st.rows.filter(function (x) { return x.k === k; })[0]; r && focusOn(r.ll); } };
  window.addEventListener("pagehide", destroy);
  document.addEventListener("visibilitychange", function () { if (document.hidden) destroy(); else if (st.vis) visible(true); });
  if (window.ictGlobePending) visible(true);
})();
