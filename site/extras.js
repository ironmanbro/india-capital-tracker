// Count-up on headline figures: once, when first scrolled into view. Exact original text is restored at the end.
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
  const SEL = ".kpi .n, .ftile .n, .m30v, .fcard .n, .ovc .big, .ovc .n", NUM = /\d[\d,]*(?:\.\d+)?/g, seen = new Set();
  const skip = (t) => /\d\s*[–\-\/:]\s*\d|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(19|20)\d\d\b/i.test(t) || !/\d/.test(t);
  const keyOf = (el) => (el.parentElement && (el.parentElement.querySelector(".l") || {}).textContent || "") + "|" + el.textContent;
  const io = new IntersectionObserver((list) => list.forEach((en) => {
    if (!en.isIntersecting) return;
    const el = en.target; io.unobserve(el);
    if (el.hasAttribute("data-static")) return;                 // legal figures (caps, routes) are never animated
    const k = keyOf(el), text = el.textContent;
    if (seen.has(k) || skip(text)) { seen.add(k); return; }
    seen.add(k);
    const nodes = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) if (NUM.test(n.nodeValue)) { NUM.lastIndex = 0; nodes.push([n, n.nodeValue]); } else NUM.lastIndex = 0;
    const t0 = performance.now(), D = 900;
    const frame = (now) => {
      const p = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - p, 3);
      nodes.forEach(([n, orig]) => { n.nodeValue = orig.replace(NUM, (m) => {
        const dec = (m.split(".")[1] || "").length, v = parseFloat(m.replace(/,/g, "")) * e;
        const s = v.toFixed(dec); return m.includes(",") ? Number(s).toLocaleString("en-IN", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s; }); });
      if (p < 1 && el.isConnected) requestAnimationFrame(frame); else nodes.forEach(([n, orig]) => { n.nodeValue = orig; });
    };
    requestAnimationFrame(frame);
  }), { threshold: .4 });
  const scan = (root) => root.querySelectorAll && root.querySelectorAll(SEL).forEach((el) => io.observe(el));
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && (n.matches(SEL) ? io.observe(n) : scan(n))))).observe(document.body, { childList: true, subtree: true });
  scan(document);
})();
// Charts draw in once, when first scrolled into view: bars grow, lines draw, progress bars fill. Same data re-rendered does not replay.
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window) || !Element.prototype.animate) return;
  const SVG = "svg:has(path.bar), svg:has(polyline), svg[preserveAspectRatio=none]:has(rect)", FILL = ".m30bar i, .us-bar i", seen = new Set();
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; };
  const opt = (delay) => ({ duration: 700, delay, easing: "cubic-bezier(0,0,.2,1)" });
  const play = (el) => {
    if (el.matches(FILL)) { el.style.transformOrigin = "left"; el.animate({ transform: ["scaleX(0)", "scaleX(1)"] }, opt(0)); return; }
    el.querySelectorAll("path.bar, rect:not(.hit)").forEach((b, i) => {
      const down = /--out/.test(b.getAttribute("fill") || "");
      b.style.transformBox = "fill-box"; b.style.transformOrigin = el.matches("[preserveAspectRatio=none]") ? "center" : down ? "top" : "bottom";
      b.animate({ transform: ["scaleY(0)", "scaleY(1)"] }, opt(Math.min(i * 12, 300)));
    });
    el.querySelectorAll("polyline").forEach((l) => {
      l.setAttribute("pathLength", "1");
      l.animate({ strokeDasharray: ["1 1", "1 1"], strokeDashoffset: [1, 0] }, opt(0));
    });
    el.querySelectorAll("path[fill-opacity], circle").forEach((a) => a.animate({ opacity: [0, 1] }, opt(350)));
  };
  const io = new IntersectionObserver((list) => list.forEach((en) => {
    if (!en.isIntersecting) return;
    const el = en.target; io.unobserve(el);
    const k = el.matches(FILL) ? null : (el.getAttribute("aria-label") || "") + "|" + hash(el.innerHTML);
    if (k) { if (seen.has(k)) return; seen.add(k); }
    play(el);
  }), { threshold: .3 });
  const scan = (root) => root.querySelectorAll && root.querySelectorAll(SVG + ", " + FILL).forEach((el) => io.observe(el));
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && ((n.matches(SVG + ", " + FILL) ? io.observe(n) : 0), scan(n))))).observe(document.body, { childList: true, subtree: true });
  scan(document);
})();
// Opener: globe with beams into India. Shown on the first visit of each calendar day; skipped for reduced motion, and on a line too slow to bring it in time.
(function () {
  const op = document.getElementById("opener"); if (!op) return;
  let last = 0; try { last = +localStorage.getItem("ict-opener-last") || 0; } catch {}
  if ((last && new Date(last).toDateString() === new Date().toDateString()) || matchMedia("(prefers-reduced-motion: reduce)").matches) { op.remove(); return; }
  const late = setTimeout(() => op.remove(), 1500);
  loadScript("/world.js").then(() => loadScript("/opener.js")).then(() => clearTimeout(late)).catch(() => op.remove());
})();
// Installable app: offline support, an "Install app" button where the browser offers it, and a one-time hint on iPhone/iPad.
(() => {
  if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  const btn = document.getElementById("install-app");
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  let prompt = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); prompt = e; if (btn) btn.hidden = false; });
  btn?.addEventListener("click", async () => { if (!prompt) return; prompt.prompt(); await prompt.userChoice.catch(() => {}); prompt = null; btn.hidden = true; });
  addEventListener("appinstalled", () => { if (btn) btn.hidden = true; });
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let seen = false; try { seen = localStorage.getItem("ict-ios-hint") === "1"; } catch {}
  if (ios && !standalone && !seen) setTimeout(() => {
    const d = document.createElement("div");
    d.className = "ios-hint"; d.setAttribute("role", "status");
    d.innerHTML = 'Use this as an app: tap <b>Share</b> then <b>Add to Home Screen</b>.<button type="button" aria-label="Dismiss">×</button>';
    d.querySelector("button").onclick = () => { d.remove(); try { localStorage.setItem("ict-ios-hint", "1"); } catch {} };
    document.body.appendChild(d);
  }, 8000);
})();

// ===================== Phone experience =====================
const isPhone = () => innerWidth <= 700;
// 3. Filters: any filter row with two or more dropdowns folds into a bottom sheet on phones.
function msClose() { document.querySelectorAll(".ms-open").forEach((f) => f.classList.remove("ms-open")); const fb = document.querySelector(".filterbar"); if (fb?.classList.contains("open")) { fb.classList.remove("open"); $("ftoggle")?.setAttribute("aria-expanded", "false"); } $("ms-scrim")?.remove(); document.body.style.overflow = ""; }
function msScrim() { if ($("ms-scrim")) return; const d = document.createElement("div"); d.id = "ms-scrim"; d.onclick = msClose; document.body.appendChild(d); document.body.style.overflow = "hidden"; }
function msCount(f) { return [...f.querySelectorAll("select")].filter((x) => x.selectedIndex > 0 && !/sort/i.test(x.getAttribute("aria-label") || "")).length; }
function msEnhance() {
  document.querySelectorAll(".filters").forEach((f) => {
    if (f.closest(".filterbar") || f.closest("#cx") || f.querySelectorAll("select").length < 2) return;
    if (!f.classList.contains("ms")) {
      f.classList.add("ms");
      f.insertAdjacentHTML("afterbegin", '<div class="ms-head"><span>Filters</span></div>');
      f.insertAdjacentHTML("beforeend", '<button type="button" class="msheet-btn" aria-expanded="false">Filters</button><button type="button" class="ms-done">Show results</button>');
      f.querySelector(".msheet-btn").onclick = () => { f.classList.add("ms-open"); msScrim(); };
      f.querySelector(".ms-done").onclick = msClose;
    }
    const n = msCount(f), b = f.querySelector(".msheet-btn"); if (b) b.innerHTML = `Filters${n ? ` <b>${n}</b>` : ""}`;
  });
  const fb = document.querySelector(".filterbar .filters");
  if (fb && !fb.querySelector(".ms-done")) {
    fb.insertAdjacentHTML("afterbegin", '<div class="ms-head"><span>Filters</span></div>');
    fb.insertAdjacentHTML("beforeend", '<button type="button" class="ms-done">Show results</button>');
    fb.querySelector(".ms-done").onclick = msClose;
  }
}
msEnhance();   // fold the static filter rows before data arrives, not after
$("ftoggle")?.addEventListener("click", () => { if (isPhone() && document.querySelector(".filterbar").classList.contains("open")) msScrim(); else $("ms-scrim")?.remove(); });
document.addEventListener("change", (e) => { const f = e.target.closest?.(".filters.ms"); if (f) { const b = f.querySelector(".msheet-btn"), n = msCount(f); if (b) b.innerHTML = `Filters${n ? ` <b>${n}</b>` : ""}`; } });
// 4. Tables: each cell carries its column name, so phones can show rows as cards.
function cardTables() {
  document.querySelectorAll("table").forEach((t) => {
    if (t.closest("#cx") || t.closest(".kpis") || t.hasAttribute("data-plain")) return;   // data-plain: a small table that fits a phone as it is
    const heads = [...t.querySelectorAll("thead th")].map((th) => th.textContent.replace(/[▲▼↑↓]/g, "").trim());
    if (heads.length < 3) return;
    t.classList.add("mcard");
    t.querySelectorAll("tbody tr").forEach((tr) => { if (tr.dataset.lb) return; tr.dataset.lb = 1; [...tr.children].forEach((td, i) => { if (heads[i]) td.dataset.label = heads[i]; }); });
  });
}
// 5. Charts: an expand button opens the chart full screen.
function chartButtons() {
  document.querySelectorAll(".hc").forEach((c) => {
    if (c.querySelector(":scope > .cx-btn") || !c.querySelector("svg")) return;
    c.insertAdjacentHTML("afterbegin", '<button type="button" class="cx-btn" aria-label="Open chart full screen">⤢</button>');
  });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".cx-btn"); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const c = b.parentElement, svg = c.querySelector("svg"); if (!svg) return;
  const title = c.querySelector("h3")?.textContent || "Chart";
  const o = document.createElement("div"); o.id = "cx"; o.setAttribute("role", "dialog"); o.setAttribute("aria-label", title);
  o.innerHTML = `<header><b>${esc(title)}</b><div class="cx-ctl"><button type="button" data-x aria-label="Close">✕</button></div></header><div class="cx-body"></div>`;
  const body = o.querySelector(".cx-body"), copy = svg.cloneNode(true);
  copy.style.width = `${innerWidth - 32}px`; copy.style.height = "auto"; copy.style.maxHeight = "none";
  { const vb = (svg.getAttribute("viewBox") || "").split(" ").map(Number); if (vb[2] && vb[2] < 400) { copy.style.width = "100%"; copy.style.minHeight = "50vh"; copy.setAttribute("preserveAspectRatio", "none"); } }
  body.appendChild(copy); document.body.appendChild(o); document.body.style.overflow = "hidden";
  const close = () => { o.remove(); document.body.style.overflow = ""; };
  o.querySelector("[data-x]").onclick = close;
  document.addEventListener("keydown", function k(ev) { if (ev.key === "Escape") { close(); document.removeEventListener("keydown", k); } });
}, true);
// 7. Deal cards: tap anywhere but a link to show the summary and sources.
document.addEventListener("click", (e) => {
  if (!isPhone()) return;
  const c = e.target.closest?.("#feed .scard"); if (!c || e.target.closest("a,button,select,input")) return;
  c.classList.toggle("mx");
});
document.addEventListener("click", (e) => {
  if (!isPhone() || e.target.closest?.("a,button")) return;
  e.target.closest?.('tr:has(>td[data-label="Avg price"])')?.classList.toggle("mx");
});
// 6. Swipe left or right to move between tabs.
(() => {
  let sx = 0, sy = 0, ok = false;
  const order = () => GNAV.map((g) => gnavViews(g)[0][0]);
  document.addEventListener("touchstart", (e) => {
    if (!isPhone() || e.touches.length !== 1 || document.body.style.overflow === "hidden") { ok = false; return; }
    const t = e.target; let el = t; ok = true;
    while (el && el !== document.body) { if (el.matches?.("svg,input,select,textarea,.qviews,.kpis,#ov-tiles,#ov-cross,#ftiles,.isumm,.netsvg,#gnav,#cx") || (el.scrollWidth > el.clientWidth + 4 && getComputedStyle(el).overflowX !== "visible")) { ok = false; break; } el = el.parentElement; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY;
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (!ok) return; ok = false;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < 90 || Math.abs(dx) < Math.abs(dy) * 2) return;
    const o = order(), cur = gnavOwner(state.tab), i = GNAV.indexOf(cur);
    const j = i + (dx < 0 ? 1 : -1); if (i < 0 || j < 0 || j >= o.length) return;
    setTab(o[j]); toTop(true);
  }, { passive: true });
})();
// 8. Pull down at the top of the page to refresh the data.
(() => {
  let y0 = null, d = 0; const ind = document.createElement("div"); ind.id = "ptr"; document.body.appendChild(ind);
  document.addEventListener("touchstart", (e) => { y0 = isPhone() && scrollY <= 0 && e.touches.length === 1 && document.body.style.overflow !== "hidden" ? e.touches[0].clientY : null; d = 0; }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (y0 == null) return; d = e.touches[0].clientY - y0;
    if (d <= 0) { ind.style.transform = "translate(-50%,-60px)"; return; }
    ind.textContent = d > 90 ? "Release to refresh" : "Pull to refresh";
    ind.style.transform = `translate(-50%,${Math.min(d, 110) * 0.5 - 50}px)`;
  }, { passive: true });
  document.addEventListener("touchend", async () => {
    if (y0 == null) return; y0 = null;
    if (d > 90) { ind.textContent = "Refreshing…"; ind.style.transform = "translate(-50%,0)"; try { await refresh(); home.data = null; home.loading = false; renderHome(); } catch {} ind.textContent = "Updated"; setTimeout(() => { ind.style.transform = "translate(-50%,-60px)"; }, 700); }
    else ind.style.transform = "translate(-50%,-60px)";
  });
})();
// Keep the phone enhancements applied as sections redraw.
let phoneT = 0;
new MutationObserver(() => { clearTimeout(phoneT); phoneT = setTimeout(() => { try { msEnhance(); cardTables(); chartButtons(); } catch {} }, 120); }).observe(document.body, { childList: true, subtree: true });
setTimeout(() => { try { msEnhance(); cardTables(); chartButtons(); } catch {} }, 500);

// ---------- Custody: FPI watch lists (expiring, late fee, new, dropped off, invalid) ----------
const fw = { data: null, view: "expiring", q: "", n: 25 };
const FW_VIEWS = [["expiring", "Renewal due in 90 days"], ["late_fee", "In late-fee window"], ["new", "New in 30 days"], ["dropped", "Dropped off the register"], ["invalid", "Invalid"]];
function csvDownload(name, rows) {
  const q = (v) => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const blob = new Blob(["﻿" + rows.map((r) => r.map(q).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
async function drawFpiWatch() {
  const box = $("fpiwatch"); if (!box || state.tab !== "directory") return;
  if (!fw.data) { if (fw.loading) return; fw.loading = true; try { fw.data = await api("rpc/fpi_watch", { method: "POST", body: "{}" }); } catch { fw.data = {}; } fw.loading = false; }
  const list = (fw.data[fw.view] || []), today = dayStr(new Date());
  const dd = (d) => d ? toDMY(String(d)) : "–", days = (d) => d ? Math.round((new Date(d) - new Date(today)) / 864e5) : null;
  const cols = fw.view === "new" ? ["FPI", "Registration no.", "Country", "Category", "Type", "Registered", "Valid until"] : fw.view === "dropped" ? ["FPI", "Registration no.", "Country", "Category", "Type", "Valid until", "Last listed"] : ["FPI", "Registration no.", "Country", "Category", "Type", "Valid until", "Days left"];
  const row = (r) => fw.view === "new" ? [nameCase(r.name), r.reg_no, countryName(r.country), r.category ? `Cat ${r.category}` : "", r.sub_category, dd(r.registered_on), dd(r.valid_upto)]
    : fw.view === "dropped" ? [nameCase(r.name), r.reg_no, countryName(r.country), r.category ? `Cat ${r.category}` : "", r.sub_category, dd(r.valid_upto), dd(r.last_seen)]
    : [nameCase(r.name), r.reg_no, countryName(r.country), r.category ? `Cat ${r.category}` : "", r.sub_category, dd(r.valid_upto), days(r.valid_upto)];
  const q = fw.q.trim().toLowerCase(), shown = list.filter((r) => !q || [r.name, r.reg_no, r.country].some((x) => String(x || "").toLowerCase().includes(q)));
  box.innerHTML = `<div class="watch-h"><div><h3>FPI watch lists</h3><div class="sub">From NSDL's FPI register, updated daily. Registration numbers and names only.</div></div><button type="button" class="csvbtn" id="fw-csv">Download CSV (${nfmt(shown.length)})</button></div>
    <div class="qviews" role="group" aria-label="Watch list">${FW_VIEWS.map(([k, l]) => `<button type="button" data-fw="${k}" aria-pressed="${fw.view === k}">${l}<b>${nfmt((fw.data[k] || []).length)}</b></button>`).join("")}</div>
    <div class="filters" style="margin-bottom:8px"><input type="search" id="fw-q" placeholder="Search name, registration number or country" aria-label="Search the watch list" value="${esc(fw.q)}" autocomplete="off"></div>
    <div class="watch-w"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${shown.slice(0, fw.n).map((r) => { const v = row(r); return `<tr>${v.map((x, i) => i === 6 && fw.view !== "new" && fw.view !== "dropped" ? `<td class="due${x != null && x <= 30 ? " soon" : ""}">${x == null ? "–" : x === 0 ? "today" : x < 0 ? `${-x} day${x === -1 ? "" : "s"} ago` : `${x} day${x === 1 ? "" : "s"}`}</td>` : `<td>${esc(x ?? "")}</td>`).join("")}</tr>`; }).join("") || `<tr><td colspan="${cols.length}">Nothing on this list.</td></tr>`}</tbody></table></div>
    ${shown.length > fw.n ? `<div style="margin-top:8px;display:flex;gap:10px;align-items:center"><button type="button" class="reset" id="fw-more">Show 25 more</button><span class="sub">Showing ${nfmt(Math.min(fw.n, shown.length))} of ${nfmt(shown.length)}. The CSV has the full list.</span></div>` : `<div class="sub" style="margin-top:6px">Showing all ${nfmt(shown.length)}.</div>`}`;
  box.querySelectorAll("[data-fw]").forEach((b) => b.onclick = () => { fw.view = b.dataset.fw; fw.n = 25; drawFpiWatch(); });
  const fm = $("fw-more"); if (fm) fm.onclick = () => { fw.n += 25; drawFpiWatch(); };
  const qi = $("fw-q"); qi.oninput = () => { fw.q = qi.value; fw.n = 25; drawFpiWatch().then(() => { const i = $("fw-q"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); };
  $("fw-csv").onclick = () => csvDownload(`fpi-${fw.view}-${today}.csv`, [cols, ...shown.map((r) => row(r))]);
}
// ---------- Excel/CSV export on every table ----------
function csvButtons() {
  document.querySelectorAll("table").forEach((t) => {
    if (t.closest(".watch,#cx,.fxd") || t.dataset.csv) return;
    const heads = [...t.querySelectorAll("thead th")].map((th) => th.textContent.replace(/[▲▼↑↓]/g, "").trim());
    if (heads.length < 3) return;
    t.dataset.csv = 1;
    const host = t.closest(".ftable-wrap,.cov-w") || t;
    host.insertAdjacentHTML("beforebegin", '<div class="csvbar"><button type="button" class="csvbtn">Download CSV</button></div>');
    host.previousElementSibling.querySelector("button").onclick = () => {
      const rows = [...t.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((td) => td.innerText.replace(/\s+/g, " ").trim()));
      const title = (document.getElementById("ptitle")?.textContent || "table").toLowerCase().replace(/\W+/g, "-");
      csvDownload(`${title}-${dayStr(new Date())}.csv`, [heads, ...rows]);
    };
  });
}
setInterval(() => { try { csvButtons(); if (state.tab === "directory" && $("fpiwatch") && !$("fpiwatch").innerHTML) drawFpiWatch(); } catch {} }, 1500);

// ---------- FX desk: FBIL reference rates, USD/INR against FPI flows, forward premia ----------
const fxd = { ref: null, fwd: null };
async function loadFxDesk() {
  if (fxd.loading) return; fxd.loading = true;
  try {
    const since = dayStr(new Date(Date.now() - 6 * 365 * 864e5));
    // Six years of USD for the chart; 60 days of the other currencies for the rate cards.
    const recent = dayStr(new Date(Date.now() - 60 * 864e5));
    const [usdRows, others, fwdLast] = await Promise.all([
      apiAll(`fx_ref?select=day,ccy,rate&ccy=eq.USD&day=gte.${since}`, "day.asc"),
      api(`fx_ref?select=day,ccy,rate&ccy=in.(EUR,GBP,JPY,AED)&day=gte.${recent}&order=day.asc`),
      api("fx_fwd?select=day&order=day.desc&limit=1"),
    ]);
    const ref = [...usdRows, ...others];
    const lastDay = fwdLast[0]?.day;
    fxd.fwd = lastDay ? await api(`fx_fwd?select=tenor,premia_pct,premia_rs,settle&day=eq.${lastDay}&order=settle.asc`) : [];
    fxd.fwdDay = lastDay; fxd.ref = ref.map((r) => ({ ...r, rate: +r.rate }));
    // Yearly average USD/INR from FBIL replaces the rounded table wherever a full year is loaded.
    const by = new Map(); fxd.ref.filter((r) => r.ccy === "USD").forEach((r) => { const y = +r.day.slice(0, 4); const a = by.get(y) || [0, 0]; a[0] += r.rate; a[1]++; by.set(y, a); });
    by.forEach(([sum, n], y) => { if (n > 150 && y < new Date().getFullYear()) FX_YEAR[y] = +(sum / n).toFixed(2); });
  } catch { fxd.ref = []; fxd.fwd = []; }
  fxd.loading = false; drawFxDesk(); try { renderHome(); drawTabSums(); } catch {}
}
function drawFxDesk() {
  const box = $("fxdesk"); if (!box || state.tab !== "flows") return;
  if (!fxd.ref) { loadFxDesk(); return; }
  if (!fxd.ref.length) { box.innerHTML = ""; return; }
  const ser = (c) => fxd.ref.filter((r) => r.ccy === c);
  const card = (c, lab, unit) => { const s = ser(c); if (!s.length) return ""; const l = s[s.length - 1], p = s[s.length - 2], m = s.find((r) => r.day >= dayStr(new Date(new Date(l.day) - 30 * 864e5)));
    const mul = c === "JPY" ? 100 : 1, ch = p ? (l.rate - p.rate) * mul : 0, cm = m ? (l.rate / m.rate - 1) * 100 : 0;
    return `<div class="fxc" data-tip="${esc(`${lab}: ₹${(l.rate * mul).toFixed(4)} on ${toDMY(l.day)}. 30-day change ${cm >= 0 ? "+" : ""}${cm.toFixed(2)}% (a rise means a weaker rupee)`)}"><div class="c">${lab}</div><div class="r">₹${(l.rate * mul).toFixed(2)}</div><div class="d"><span class="${ch > 0 ? "up" : ch < 0 ? "dn" : ""}">${ch >= 0 ? "+" : ""}${ch.toFixed(2)}</span> day · <span class="${cm > 0 ? "up" : cm < 0 ? "dn" : ""}">${cm >= 0 ? "+" : ""}${cm.toFixed(2)}%</span> 30 days</div></div>`; };
  const usd = ser("USD"), last = usd[usd.length - 1];
  // Monthly: average USD/INR line over FPI net bars (USD).
  const months = new Map(); usd.forEach((r) => { const k = r.day.slice(0, 7); const a = months.get(k) || [0, 0]; a[0] += r.rate; a[1]++; months.set(k, a); });
  const pts = [...months].map(([k, [sum, n]]) => { const fm = flows.monthly.find((m) => m.month.startsWith(k)); const fx = sum / n; return { k, fx, usd: fm ? fm.net * 10 / fx : null }; }).filter((x) => x.k >= "2021-01");
  const W = isPhone() ? 360 : 900, H = isPhone() ? 150 : 220, n = pts.length, bw = Math.max(1.5, W / n - 2), maxU = Math.max(1, ...pts.map((x) => Math.abs(x.usd || 0))), fxs = pts.map((x) => x.fx), lo = Math.min(...fxs) - 1, hi = Math.max(...fxs) + 1;
  const yfx = (v) => 10 + (hi - v) / (hi - lo) * (H - 20), mid = H / 2;
  const bars = pts.map((x, i) => { if (x.usd == null) return ""; const h = Math.abs(x.usd) / maxU * (H / 2 - 12), X = i * (W / n);
    return `<g class="cb" data-tip="${esc(`${monLabel(x.k + "-01")}: FPI ${x.usd < 0 ? "−" : "+"}${fmtUsd(Math.abs(x.usd))}, USD/INR average ₹${x.fx.toFixed(2)}`)}"><rect class="hit" x="${X}" y="0" width="${W / n}" height="${H}" fill="transparent"/><rect class="v" x="${X + 1}" y="${x.usd < 0 ? mid : mid - h}" width="${bw}" height="${h}" rx="1.5" fill="${x.usd < 0 ? "var(--out)" : "var(--in)"}" opacity=".8"/></g>`; }).join("");
  const line = pts.map((x, i) => `${i ? "L" : "M"}${(i + 0.5) * (W / n)},${yfx(x.fx)}`).join("");
  const ticks = pts.map((x, i) => x.k.endsWith("-01") ? `<text x="${(i + 0.5) * (W / n)}" y="${H + 14}" text-anchor="middle">${x.k.slice(0, 4)}</text>` : "").join("");
  const fwdRows = (fxd.fwd || []).filter((r) => ["1M", "2M", "3M", "6M", "9M", "12M", "1Y"].includes(r.tenor));
  box.innerHTML = `<h2>FX desk</h2><p class="sub" style="margin:0">FBIL reference rates (₹ per unit; yen per 100) for ${toDMY(last.day)}. FBIL's free feed runs about a week behind; the rate used for current figures is in the footer.</p>
    <div class="fxg">${card("USD", "US dollar")}${card("EUR", "Euro")}${card("GBP", "Pound")}${card("JPY", "Yen (100)")}${card("AED", "UAE dirham")}</div>
    <div class="fxrow"><div class="hc" style="cursor:default"><h3>USD/INR and FPI money, by month</h3>
      <svg viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="USD/INR against monthly FPI flows"><line x1="0" x2="${W}" y1="${mid}" y2="${mid}" stroke="var(--line)"/>${bars}<path d="${line}" fill="none" stroke="var(--ink)" stroke-width="2"/>${ticks}</svg>
      <div class="s">Bars: net FPI investment each month (green up for money in, red down for money out). Line: average USD/INR (higher means a weaker rupee). Hover for figures.</div></div>
      <div class="hc" style="cursor:default"><h3>USD/INR forward premia</h3><table><thead><tr><th>Tenor</th><th class="num">Annualised</th><th class="num">₹ premium</th></tr></thead><tbody>${fwdRows.map((r) => `<tr><td>${esc(r.tenor)}</td><td class="num">${(+r.premia_pct).toFixed(2)}%</td><td class="num">${(+r.premia_rs).toFixed(4)}</td></tr>`).join("") || '<tr><td colspan="3">Not available.</td></tr>'}</tbody></table>
      <div class="s">FBIL, ${fxd.fwdDay ? toDMY(fxd.fwdDay) : "–"}. The annualised premium is the cost of hedging dollars into rupees.</div></div></div>`;
  if ($("fxres")) $("fxres").innerHTML = reservesCard();
  if ($("fxbig")) $("fxbig").innerHTML = `<div class="hc" style="cursor:default;margin-top:16px"><h3>Large deals that will move dollars</h3><div class="s" style="margin-top:-4px">USD 250 million or more, agreed or completed, last 120 days. Pledges and plans are left out; a deal reported by the news and the exchange shows once. "In" brings dollars into India; "Out" takes them out.</div>
      <div class="watch-w" style="max-height:360px"><table><thead><tr><th>Date</th><th>Direction</th><th>Investor</th><th>Company</th><th>Stage</th><th class="num">Amount</th></tr></thead><tbody>${bigFlows().map(({ e, dir, usd }) => `<tr><td>${toDMY(dayStr(when(e)))}</td><td class="${dir === "In" ? "dn" : "up"}" style="font-weight:700">${dir}</td><td>${esc(e.investor || "")}</td><td>${esc(e.target || "")}</td><td>${esc(STAGES[e.deal_stage]?.[0] || "")}</td><td class="num">${fmtUsd(usd)}</td></tr>`).join("") || `<tr><td colspan="6">${state.events.length ? "No deals of USD 250 million or more in the last 120 days." : "Loading deals…"}</td></tr>`}</tbody></table></div></div>`;
}

// ---------- Market context: forward premia history, India ETFs, US yield, dollar index, India VIX (data file: /data/macro.js, refreshed by the "Refresh the market context data" workflow) ----------
const mx = { state: 0 };
function loadMacro() {
  if (mx.state) return; mx.state = 1;
  const el = document.createElement("script"); el.src = "/data/macro.js?t=" + Math.floor(Date.now() / 6e5);
  el.onload = () => { mx.state = 2; drawMctx(); }; el.onerror = () => { mx.state = 3; };
  document.head.appendChild(el);
}
const MX_INFO = {
  fwd: ["The cost of fixing today the rupee price for a future date, as a yearly percentage, for 1, 3 and 12 months ahead.", "A foreign investor who wants to remove currency risk pays about this much a year. Higher means hedging is dearer, so returns from Indian assets shrink after hedging.", "FBIL forward premia, from this site's own table."],
  etfp: ["How two US-listed India funds are priced. INDA tracks large and mid-sized Indian companies, EPI tracks earnings-weighted Indian companies. Both start at 100 a year ago.", "Above 100 means the fund is higher than a year ago. It shows how American investors value India.", "Yahoo Finance closing prices. Third-party data."],
  etft: ["The dollar value of those two funds traded each day.", "A spike means unusual interest. It does not say whether buyers or sellers won, so it is not net flow.", "Yahoo Finance price times volume. Third-party data."],
  us10y: ["What the US government pays to borrow for 10 years.", "Higher US yields make US bonds more attractive, which can pull money away from markets like India.", "Yahoo Finance (^TNX). Third-party data."],
  dxy: ["The US dollar measured against a basket of major currencies.", "A rising index means a stronger dollar, which tends to put pressure on the rupee and on flows into emerging markets.", "Yahoo Finance (DX-Y.NYB). Third-party data."],
  vix: ["India's fear gauge: the market's expectation of how much the Nifty will swing over the next 30 days, taken from option prices.", "Higher means more nervous. Readings above about 20 usually mean stress.", "Yahoo Finance (^INDIAVIX), built from NSE options. Third-party data."],
};
function mxChart(series, o = {}) {
  const ph = isPhone(), W = ph ? 340 : 520, H = ph ? 170 : 200, m = { l: ph ? 38 : 52, r: ph ? 22 : 8, t: 8, b: 26 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const xs = [...new Set(series.flatMap((l) => l.pts.map((p) => p[0])))].sort(), X = (d) => m.l + iw * xs.indexOf(d) / Math.max(1, xs.length - 1);
  const all = series.flatMap((l) => l.pts.map((p) => p[1])); let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * .08 || 1; lo -= pad; hi += pad; if (o.min != null) lo = Math.max(lo, o.min);
  const Y = (v) => m.t + ih * (1 - (v - lo) / (hi - lo)), step = (hi - lo) / 3;
  const grid = [0, 1, 2, 3].map((i) => { const v = lo + step * i; return `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${(o.y || ((x) => x.toFixed(0)))(v)}</text>`; }).join("");
  const n = Math.min(ph ? 4 : 5, xs.length), xt = Array.from({ length: n }, (_, i) => xs[Math.round(i * (xs.length - 1) / Math.max(1, n - 1))]).map((d) => `<text x="${X(d)}" y="${H - 7}" text-anchor="middle">${esc(o.span === "long" ? MONTH_ABBR[+d.slice(5, 7) - 1] + " " + d.slice(2, 4) : toDMY(d).replace(/ \d{4}$/, ""))}</text>`).join("");
  const lines = series.map((l) => `<path d="${l.pts.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join("")}" fill="none" stroke="${l.c}" stroke-width="${l.w || 1.8}"/>`).join("");
  const w = iw / xs.length, hits = xs.map((d) => { const parts = series.map((l) => { const p = l.pts.find((q) => q[0] === d); return p ? `${l.n ? l.n + " " : ""}${(o.tip || ((x) => x.toFixed(2)))(p[1])}` : null; }).filter(Boolean); return parts.length ? `<g class="cb" data-tip="${esc(toDMY(d) + ": " + parts.join(" · "))}"><rect class="hit" x="${X(d) - w / 2}" y="${m.t}" width="${w}" height="${ih}" fill="transparent"/></g>` : ""; }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || "chart")}" style="width:100%;height:auto"><g fill="var(--muted)" font-size="15">${grid}${xt}</g>${lines}${hits}</svg>`;
}
function mxSummary(M) {
  const out = [], d = flows.daily || [], f = (n) => nfmt(Math.round(Math.abs(n))), dir = (n) => n >= 0 ? "bought" : "sold";
  if (d.length >= 5) { const last = d[d.length - 1], l5 = d.slice(-5).reduce((a, x) => a + x.Total, 0), mt = d.filter((x) => x.day.slice(0, 7) === last.day.slice(0, 7)).reduce((a, x) => a + x.Total, 0);
    out.push(`FPIs net <b>${dir(l5)} ₹${f(l5)} cr</b> over the last 5 sessions (to ${toDMY(last.day)}); month to date they net ${dir(mt)} <b>₹${f(mt)} cr</b>.`); }
  const p3 = M.fwd && M.fwd["3M"];
  if (p3 && p3.length > 10) { const v = p3[p3.length - 1][1], b = p3[Math.max(0, p3.length - 5)][1], yr = p3.slice(-52).map((x) => x[1]); out.push(`The 3-month cost of hedging the rupee is <b>${v.toFixed(2)}% a year</b>, ${v >= b ? "up" : "down"} from ${b.toFixed(2)}% four weeks earlier, higher than ${Math.round(yr.filter((x) => x < v).length / yr.length * 100)}% of weeks in the past year.`); }
  const mk = (k, name, fmt, unit) => { const s = M.mkt && M.mkt[k]; if (!s || s.length < 30) return; const v = s[s.length - 1][1], b = s[Math.max(0, s.length - 21)][1], vs = s.map((x) => x[1]);
    out.push(`${name} is <b>${fmt(v)}</b>, ${v >= b ? "up" : "down"} ${unit ? Math.abs(v - b).toFixed(2) + unit : fmt(Math.abs(v - b))} in a month (one-year range ${fmt(Math.min(...vs))} to ${fmt(Math.max(...vs))}).`); };
  mk("us10y", "The US 10-year yield", (v) => v.toFixed(2) + "%", " percentage points"); mk("dxy", "The dollar index", (v) => v.toFixed(1), ""); mk("vix", "India VIX", (v) => v.toFixed(1), "");
  const i = M.etf && M.etf.inda; if (i) { const px = i.px, v = px[px.length - 1][1], hi = Math.max(...px.map((x) => x[1])); out.push(`INDA, the main US-listed India ETF, is at <b>${v.toFixed(1)}</b> (a year ago = 100), ${hi - v < 0.5 ? "at its one-year high" : (hi - v).toFixed(1) + " points below its one-year high"}.`); }
  return out;
}
function drawMctx() {
  const box = $("mctx"); if (!box || state.tab !== "flows") return;
  const M = window.ICT_MACRO; if (!M) { loadMacro(); if (mx.state === 3) box.innerHTML = ""; return; }
  const E = M.etf || {}, card = (id, title, tp, body, foot) => `<div class="hc"><h3>${title}${tp ? ' <span class="mx-tp">Third party</span>' : ""}<button type="button" class="mx-i" data-mx="${id}" aria-expanded="false" aria-label="What is this chart?" title="What is this?">?</button></h3><div class="mx-x" id="mx-${id}" hidden>${MX_INFO[id].map((t, i) => `<p><b>${["What it shows", "How to read it", "Source"][i]}.</b> ${esc(t)}</p>`).join("")}</div>${body}<div class="s">${foot}</div></div>`;
  const cards = [];
  if (M.fwd && M.fwd["3M"] && M.fwd["3M"].length > 10) cards.push(card("fwd", "Rupee forward premia", false, mxChart([{ n: "1M", pts: M.fwd["1M"], c: "var(--c-out)", w: 1.2 }, { n: "3M", pts: M.fwd["3M"], c: "var(--accent)", w: 2 }, { n: "12M", pts: M.fwd["12M"], c: "var(--muted)", w: 1.2 }], { min: 0, span: "long", y: (v) => v.toFixed(0) + "%", tip: (v) => v.toFixed(2) + "%", label: "Forward premia" }) + `<div class="mx-lg"><span><i style="background:var(--accent)"></i>3M</span><span><i style="background:var(--c-out)"></i>1M</span><span><i style="background:var(--muted)"></i>12M</span></div>`, "Annualised %, weekly since 2018. FBIL."));
  const ls = [["inda", "INDA", "var(--accent)"], ["epi", "EPI", "var(--muted)"]].filter((x) => E[x[0]]);
  if (ls.length) {
    cards.push(card("etfp", "India ETFs, price indexed to 100", true, mxChart(ls.map((x) => ({ n: x[1], pts: E[x[0]].px, c: x[2] })), { tip: (v) => v.toFixed(1), label: "India ETF prices" }), "INDA " + E.inda?.last?.toFixed(2) + " on " + toDMY(E.inda?.asof) + ". Yahoo Finance."));
    cards.push(card("etft", "India ETFs, value traded", true, mxChart(ls.map((x) => ({ n: x[1], pts: E[x[0]].traded, c: x[2], w: 1.2 })), { min: 0, tip: (v) => "US$ " + v.toFixed(0) + " mn", label: "India ETF value traded" }), "US$ mn a day. Activity, not net flow."));
  }
  [["us10y", "US 10-year yield", (v) => v.toFixed(1) + "%", "var(--accent)"], ["dxy", "US dollar index", (v) => v.toFixed(0), "var(--muted)"], ["vix", "India VIX", (v) => v.toFixed(0), "var(--c-out)"]].forEach(([k, t, yf, c]) => {
    const s = M.mkt && M.mkt[k]; if (s && s.length > 20) cards.push(card(k, t, true, mxChart([{ pts: s, c }], { y: yf, span: "long", tip: (v) => v.toFixed(2), label: t }), "One year. Yahoo Finance."));
  });
  if (!cards.length) { box.innerHTML = ""; return; }
  box.innerHTML = `<ul class="mx-sum">${mxSummary(M).map((x) => `<li>${x}</li>`).join("")}</ul><p class="mx-note">Facts and comparisons only. Nothing here says one thing caused another. Data to ${toDMY((M.fwd["3M"].slice(-1)[0] || [])[0])}; Yahoo Finance series are third-party. Built ${esc(M.built || "")}.</p><div class="mx-g">${cards.join("")}</div>`;
  box.querySelectorAll("[data-mx]").forEach((b) => b.onclick = () => { const e = $("mx-" + b.dataset.mx), open = e.hidden; e.hidden = !open; b.setAttribute("aria-expanded", String(open)); });
}
// ---------- Compliance calendar: every rule with an effective date, upcoming first ----------
function drawCompCal() {
  const box = $("compcal"); if (!box || state.tab !== "regulation" || !state.events.length) return;
  const today = dayStr(new Date()), past = dayStr(new Date(Date.now() - 90 * 864e5));
  const list = state.events.filter((e) => e.event_type === "regulation" && e.effective_on && String(e.effective_on) >= past).sort((a, b) => String(a.effective_on).localeCompare(String(b.effective_on)));
  const up = list.filter((e) => String(e.effective_on) >= today), done = list.filter((e) => String(e.effective_on) < today).reverse();
  const cols = ["Takes effect", "In", "Regulator", "Applies to", "Rule and what changes", "Document"];
  const row = (e) => { const d = Math.round((new Date(e.effective_on) - new Date(today)) / 864e5); return [toDMY(String(e.effective_on)), d === 0 ? "Today" : d > 0 ? `${d} days` : `${-d} days ago`, e.regulator || "", (e.instruments || []).join(", "), e.title, DOC_TYPES[e.doc_type] || e.doc_type || ""]; };
  const rows = [...up, ...done].map(row);
  box.innerHTML = `<div class="watch-h"><div><h3>Compliance calendar</h3><div class="sub">Rules for foreign investors by the date they take effect: ${nfmt(up.length)} coming up, ${nfmt(done.length)} in the last 90 days. Check each document for the exact obligations.</div></div><button type="button" class="csvbtn" id="cc-csv">Download CSV</button></div>
    <div class="watch-w"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${[...up, ...done].map((e, i) => { const r = rows[i]; return `<tr${String(e.effective_on) < today ? ' style="opacity:.6"' : ""}><td class="due${String(e.effective_on) >= today && (new Date(e.effective_on) - new Date(today)) / 864e5 <= 30 ? " soon" : ""}">${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td><td><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(r[4])}</a>${e.summary ? `<div class="sub" style="margin-top:3px">${esc(e.summary)}</div>` : ""}</td><td>${esc(r[5])}</td></tr>`; }).join("") || `<tr><td colspan="6">No dated rules in this window.</td></tr>`}</tbody></table></div>`;
  $("cc-csv").onclick = () => csvDownload(`compliance-calendar-${today}.csv`, [cols, ...rows]);
}
// ---------- FX desk: large deals likely to move FX ----------
function bigFlows() {
  const since = Date.now() - 120 * 864e5;
  return uniqueDeals(state.events.filter((e) => when(e) >= since && e.event_type !== "regulation" && (e.flow_kind || "capital") === "capital" && ["agreed", "completed"].includes(e.deal_stage) && (amountCr(e)?.usd || 0) >= 250))
    .map((e) => ({ e, dir: e.event_types.includes("outbound") || (e.event_types.includes("exit") && !e.event_types.includes("entry")) ? "Out" : "In", usd: amountCr(e).usd }))
    .sort((a, b) => when(b.e) - when(a.e)).slice(0, 25);
}

// ---------- Foreign investment limits (NSDL Red Flag and Breach lists) ----------
const fl = { view: "red_flag" };
async function drawFpiLimits() {
  const box = $("fpilim"); if (!box || state.tab !== "markets") return;
  if (!fl.data) { if (fl.loading) return; fl.loading = true; try { const got = await api("fpi_limits?select=list,as_of,raw&order=id.asc"); fl.data = Array.isArray(got) ? got : []; } catch { fl.data = []; } fl.loading = false; }
  const list = fl.data.filter((r) => r.list === fl.view), asOf = fl.data[0]?.as_of;
  const g = (r, re) => { const k = Object.keys(r.raw || {}).find((x) => re.test(x)); return k ? r.raw[k] : ""; };
  const cols = ["Company", "ISIN", "Security", "Foreign holding", "Limit", "Headroom (shares)", fl.view === "breach" ? "In breach since" : "Flagged since", "Listed on"];
  const rows = list.map((r) => [g(r, /company|issuer/), g(r, /^isin$/), g(r, /security type/), `${g(r, /aggregate investment/)}%`, `${g(r, /permissible limit/)}%`, g(r, /headroom/), g(r, /date when/), g(r, /listed/)]);
  box.innerHTML = `<div class="watch-h"><div><h3>Foreign investment limits</h3><div class="sub">NSDL's limit monitor${asOf ? ` for ${toDMY(asOf)}` : ""}. Red Flag: foreign holding close to the company's limit, so new FPI buying is restricted. Breach: holding above the limit.</div></div><button type="button" class="csvbtn" id="fl-csv">Download CSV</button></div>
    <div class="qviews" role="group" aria-label="List">${[["red_flag", "Red Flag list"], ["breach", "Breach list"]].map(([k, l]) => `<button type="button" data-fl="${k}" aria-pressed="${fl.view === k}">${l}<b>${nfmt(fl.data.filter((r) => r.list === k).length)}</b></button>`).join("")}</div>
    <div class="watch-w"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, i) => `<td${i === 3 ? ' class="due soon"' : ""}>${esc(v)}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${cols.length}">Not available.</td></tr>`}</tbody></table></div>`;
  box.querySelectorAll("[data-fl]").forEach((b) => b.onclick = () => { fl.view = b.dataset.fl; drawFpiLimits(); });
  $("fl-csv").onclick = () => csvDownload(`fpi-limits-${fl.view}-${asOf || dayStr(new Date())}.csv`, [cols, ...rows]);
}

// ---------- Forex reserves (RBI WSS) inside the FX desk ----------
async function loadReserves() { if (fxd.res || fxd.resLoading) return; fxd.resLoading = true; try { fxd.res = await api("fx_reserves?select=week,total_usd_m,wk_change_usd_m,fca_usd_m,gold_usd_m&order=week.asc"); } catch { fxd.res = []; } drawFxDesk(); }
function reservesCard() {
  if (!fxd.res) { loadReserves(); return ""; }
  const r = fxd.res; if (!r.length) return "";
  const l = r[r.length - 1], y = r.find((x) => x.week >= dayStr(new Date(new Date(l.week) - 365 * 864e5)));
  const pts = r.slice(-60).map((x) => ({ v: +x.total_usd_m / 1000, l: x.week.slice(5, 7) === "01" && x.week.slice(8) <= "07" ? x.week.slice(0, 4) : "", t: `${toDMY(x.week)}: USD ${(+x.total_usd_m / 1000).toFixed(1)} billion (week ${+x.wk_change_usd_m >= 0 ? "+" : "−"}${fmtUsd(Math.abs(+x.wk_change_usd_m))})` }));
  const lo = Math.min(...pts.map((p) => p.v)) * 0.98;
  return `<div class="hc" style="cursor:default;margin-top:16px"><h3>India's forex reserves</h3><div class="k">USD ${(+l.total_usd_m / 1000).toFixed(1)} billion <small>week to ${toDMY(l.week)} · ${+l.wk_change_usd_m >= 0 ? "+" : "−"}${fmtUsd(Math.abs(+l.wk_change_usd_m))} on the week${y ? ` · ${(+l.total_usd_m / +y.total_usd_m * 100 - 100).toFixed(1)}% on the year` : ""}</small></div>
    ${vbars(pts.map((p) => ({ ...p, v: p.v - lo })), { color: "var(--bar)", W: isPhone() ? 380 : 900 })}<div class="s">Weekly, from the RBI Weekly Statistical Supplement. Foreign currency assets USD ${(+l.fca_usd_m / 1000).toFixed(1)} billion, gold USD ${(+l.gold_usd_m / 1000).toFixed(1)} billion. Bars start at USD ${lo.toFixed(0)} billion to show the change.</div></div>`;
}
// ---------- Country pages (country.js draws them; these are the deal figures behind them) ----------
function countryDeals(c) {
  const since = Date.now() - 365 * 864e5;
  const deals = state.events.filter((e) => countryOf(e) === c && when(e) >= since && e.event_type !== "regulation");
  // Real, named deals only: no IPO demand figures, state-wide totals or companies expanding their own offices, and each deal once.
  const real = uniqueDeals(deals.filter((e) => (e.flow_kind || "capital") === "capital" && isNamedDeal(e) && isOneDeal(e)));
  const ins = real.filter((e) => e.event_types.includes("entry")), outs = real.filter((e) => e.event_types.includes("exit") && !e.event_types.includes("entry"));
  const firm = (a) => a.filter((e) => FIRM.has(e.deal_stage)).length;
  const sum = (a, st) => a.filter((e) => e.deal_stage === st).reduce((s, e) => s + (amountCr(e)?.usd || 0), 0);
  // Plans are counted, never added up: one ten-year pledge would be larger than every real deal together.
  const stages = (a) => { const early = a.filter((e) => e.deal_stage === "talks" || e.deal_stage === "plan").length; return `${fmtUsd(sum(a, "completed"))} completed · ${fmtUsd(sum(a, "agreed"))} agreed${early ? ` · ${nfmt(early)} more planned or in talks` : ""}`; };
  const top = [...ins, ...outs].filter((e) => FIRM.has(e.deal_stage) && amountCr(e)).sort((a, b) => amountCr(b).usd - amountCr(a).usd).slice(0, 6);
  // One line per investor, however its name is spelt.
  const invs = new Map(); deals.forEach((e) => { if (!e.investor) return; const k = invKey(e.investor).replace(/[^a-z0-9]/g, ""), v = invs.get(k) || [e.investor, 0]; v[1]++; invs.set(k, v); });
  return { ins, outs, firmIn: firm(ins), firmOut: firm(outs), stages, top, invs: [...invs.values()].sort((a, b) => b[1] - a[1]).slice(0, 8) };
}
// ---------- Weekly brief: one printable page (Save as PDF from the print dialog) ----------
function openWeeklyBrief() {
  const now = Date.now(), wk = (e) => now - when(e) < 7 * 864e5, today = dayStr(new Date());
  const deals = state.events.filter((e) => wk(e) && e.event_type !== "regulation" && (e.flow_kind || "capital") === "capital");
  const big = uniqueDeals(deals.filter((e) => FIRM.has(e.deal_stage) && amountCr(e))).sort((a, b) => amountCr(b).usd - amountCr(a).usd).slice(0, 10);
  const cut = (s, n = 160) => { s = String(s || ""); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s; };
  const rules = state.events.filter((e) => e.event_type === "regulation" && wk(e));
  const soon = state.events.filter((e) => e.event_type === "regulation" && e.effective_on && String(e.effective_on) >= today && (new Date(e.effective_on) - now) / 864e5 <= 45);
  const d7 = flows.daily.filter((d) => now - new Date(d.day) < 7 * 864e5), fpi = d7.reduce((a, d) => a + d.Total, 0);
  const cnt = (t) => deals.filter((e) => e.event_types.includes(t)).length, usd = usdInr();
  const fwN = (k) => (fw.data?.[k] || []).length;
  const o = document.createElement("div"); o.id = "wbrief";
  o.innerHTML = `<div class="wb-bar"><button type="button" id="wb-print" style="background:#fff;color:#111">Print or save as PDF</button><button type="button" id="wb-x" style="background:#333;color:#fff">Close</button></div><div class="wb">
    <h1>Indian Capital Tracker: weekly brief</h1><div class="m">Week to ${toDMY(today)} · USD 1 = ₹${usd.toFixed(2)} · public sources only</div>
    <h2>The week in numbers</h2><table><tr><td>Deal stories</td><td class="r"><b>${deals.length}</b></td><td>Investments into India</td><td class="r"><b>${cnt("entry")}</b></td><td>Sales and exits</td><td class="r"><b>${cnt("exit")}</b></td></tr>
      <tr><td>FPI net (NSDL, ${d7.length} days)</td><td class="r"><b>${d7.length ? `${fpi < 0 ? "−" : "+"}${fmtUsd(Math.abs(usdMOf(fpi)))}` : "–"}</b></td><td>New rule documents</td><td class="r"><b>${rules.length}</b></td><td>FPI renewals due in 90 days</td><td class="r"><b>${fw.data ? nfmt(fwN("expiring")) : "–"}</b></td></tr></table>
    <h2>Largest deals, agreed or completed</h2><table><tr><th>Date</th><th>Deal</th><th>Stage</th><th class="r">Amount</th></tr>${big.map((e) => `<tr><td>${toDMY(dayStr(when(e)))}</td><td>${esc(cut(e.title))}</td><td>${esc(STAGES[e.deal_stage]?.[0] || "")}</td><td class="r">${fmtUsd(amountCr(e).usd)}</td></tr>`).join("") || '<tr><td colspan="4">None this week.</td></tr>'}</table>
    <h2>Rule changes this week</h2><table>${rules.map((e) => `<tr><td>${esc(e.regulator || "")}</td><td><b>${esc(cut(e.title))}</b><div class="m">${String(e.summary || "").startsWith(String(e.title).slice(0, 60)) ? "" : esc(cut(e.summary, 240))}</div></td></tr>`).join("") || '<tr><td>None this week.</td></tr>'}</table>
    <h2>Taking effect in the next 45 days</h2><table>${soon.map((e) => `<tr><td>${toDMY(String(e.effective_on))}</td><td>${esc(cut(e.title))}</td></tr>`).join("") || '<tr><td>Nothing scheduled.</td></tr>'}</table>
    <p class="m" style="margin-top:20px">Built from news reports, NSE, NSDL, SEBI, RBI, DPIIT and FBIL. Check the original source before relying on any item. Not investment advice.</p></div>`;
  document.body.appendChild(o); document.body.style.overflow = "hidden";
  $("wb-x").onclick = () => { o.remove(); document.body.style.overflow = ""; };
  $("wb-print").onclick = () => print();
}
$("wbrief-open")?.addEventListener("click", async () => { if (!fw.data) { try { fw.data = await api("rpc/fpi_watch", { method: "POST", body: "{}" }); } catch {} } openWeeklyBrief(); });

// ---------- FPI debt limits and FAR bonds (CCIL) ----------
const dl = { view: "FAR" };
async function drawDebtLimits() {
  const box = $("debtlim"); if (!box || state.tab !== "flows") return;
  if (!dl.data) { if (dl.loading) return; dl.loading = true; try { dl.data = (await api("ccil_fpi?select=day,limits,securities&order=day.desc&limit=1"))[0] || null; } catch { dl.data = null; } dl.loading = false; if (!dl.data) { box.innerHTML = ""; return; } }
  const D = dl.data, cr = (v) => fmtUsd(usdMOf(v));   // main currency; the second currency goes in brackets
  const lim = D.limits.map((l) => `<div class="fxc"><div class="c">${esc(l.instrument)} · ${esc(l.route)} limit</div><div class="r">${(+l.used_pct).toFixed(2)}% used</div><div class="bar" style="height:8px;border-radius:4px;background:var(--line);margin:6px 0"><i style="display:block;height:100%;width:${Math.min(100, +l.used_pct)}%;background:var(--accent);border-radius:4px"></i></div><div class="d">${cr(l.total_cr)} of ${cr(l.limit_cr)} (${fmtAlt(l.total_cr)} of ${fmtAlt(l.limit_cr)}) · ${cr(l.available_cr)} available${+l.vrr_cr ? ` · VRR ${cr(l.vrr_cr)}` : ""}</div></div>`).join("");
  const kinds = ["FAR", "G-sec", "SDL", "T-bill"], rows = D.securities.filter((x) => x.kind === dl.view).sort((a, b) => b.fpi_cr - a.fpi_cr);
  const cols = ["Security", "ISIN", "FPI holding (₹ cr)", "Outstanding (₹ cr)", "FPI share"];
  const data = rows.map((x) => [x.security, x.isin, Math.round(x.fpi_cr).toLocaleString("en-IN"), x.outstanding_cr ? Math.round(x.outstanding_cr).toLocaleString("en-IN") : "–", x.outstanding_cr ? `${(+x.pct).toFixed(2)}%` : "–"]);
  const farTot = D.securities.filter((x) => x.kind === "FAR").reduce((a, x) => a + x.fpi_cr, 0);
  box.innerHTML = `<div class="watch-h"><div><h3>FPI debt limits and FAR bonds</h3><div class="sub">CCIL, ${toDMY(D.day)}. General-route limits for government securities, and FPI holdings by security. FAR (fully accessible route) bonds have no limit; FPIs hold ${fmtUsd(usdMOf(farTot))} (${fmtAlt(farTot)}) of them.</div></div><button type="button" class="csvbtn" id="dl-csv">Download CSV</button></div>
    <div class="fxd"><div class="fxg" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr))">${lim}</div></div>
    <div class="qviews" role="group" aria-label="Securities">${kinds.map((k) => `<button type="button" data-dl="${k}" aria-pressed="${dl.view === k}">${k === "FAR" ? "FAR bonds" : k === "SDL" ? "State bonds (SDL)" : k === "T-bill" ? "T-bills" : "G-secs (general route)"}<b>${D.securities.filter((x) => x.kind === k).length}</b></button>`).join("")}</div>
    <div class="watch-w"><table><thead><tr>${cols.map((c, i) => `<th${i > 1 ? ' class="num" style="text-align:right"' : ""}>${c.replace(" (₹ cr)", "")}</th>`).join("")}</tr></thead><tbody>${rows.map((x, ri) => `<tr>${[esc(x.security), esc(x.isin), bothH(x.fpi_cr), x.outstanding_cr ? bothH(x.outstanding_cr) : "–", esc(data[ri][4])].map((v, i) => `<td${i > 1 ? ' style="text-align:right"' : ""}>${v}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  box.querySelectorAll("[data-dl]").forEach((b) => b.onclick = () => { dl.view = b.dataset.dl; drawDebtLimits(); });
  $("dl-csv").onclick = () => csvDownload(`ccil-fpi-${dl.view}-${D.day}.csv`, [cols, ...data]);
}
// ---------- Index changes (MSCI, FTSE, J.P. Morgan, Bloomberg) ----------
// India beside two other markets. The two central banks count every non-resident; India's figure counts registered FPIs only, so the card says so.
async function drawPeers() {
  const box = $("fpeers"); if (!box) return;
  try { flows.peers ||= await api("peer_flows_compare?select=country,period_end,net_usd_m&order=period_end.desc&limit=60"); } catch { return; }
  const by = new Map(); flows.peers.forEach((r) => by.set(r.country, [...(by.get(r.country) || []), r]));
  const list = [...by], end = list.map(([, a]) => a[0].period_end).sort()[0];   // the latest month every country has published
  const rows = list.map(([c, a]) => ({ c, a: a.filter((r) => r.period_end <= end).slice(0, 12) })).filter((x) => x.a.length === 12).map((x) => ({ c: x.c, m: +x.a[0].net_usd_m, y: x.a.reduce((t, r) => t + +r.net_usd_m, 0) })).sort((a, b) => b.y - a.y);
  if (rows.length < 2) return;
  const v = (n) => `<span class="sgn ${n < 0 ? "neg" : "pos"}">${n < 0 ? "−" : "+"}${fmtUsd(Math.abs(n))}</span>`, mon = monLabel(end.slice(0, 7));
  box.innerHTML = `<div class="fhead"><div><h3>India beside other markets</h3><div class="sub">Net foreign buying of shares over the 12 months to ${esc(mon)}, the latest month all have published</div></div></div>
    ${rows.map((x) => `<div class="cty-r"><span>${esc(x.c)}<small class="sub">${esc(mon)}: ${v(x.m)}</small></span><b class="num">${v(x.y)}</b></div>`).join("")}
    <p class="note">Read as a guide, not a like-for-like ranking. India counts registered foreign portfolio investors only. South Korea and Brazil count all non-residents, from their balance of payments.</p>
    <p class="dsrc">Sources: <a href="https://www.fpi.nsdl.co.in/web/Reports/Yearwise.aspx?RptType=6" target="_blank" rel="noopener">NSDL</a> · <a href="https://ecos.bok.or.kr/" target="_blank" rel="noopener">Bank of Korea</a> · <a href="https://dadosabertos.bcb.gov.br/dataset/22930-sgs" target="_blank" rel="noopener">Banco Central do Brasil</a></p>`;
  box.hidden = false;
}
async function drawIndexEvents() {
  const box = $("idxev"); if (!box || state.tab !== "flows") return;
  if (!dl.idx) { try { dl.idx = await api("index_events?select=day,provider,index_name,event,est_flow_usd_m,url,source&order=day.desc"); } catch { dl.idx = []; } }
  const rows = dl.idx; if (!rows.length) { box.innerHTML = ""; return; }
  const cols = ["Date", "Provider", "Index", "What happened", "Estimated passive flow", "Source"];
  box.innerHTML = `<div class="watch-h"><div><h3>Index changes that move foreign money</h3><div class="sub">MSCI, FTSE Russell, J.P. Morgan, Bloomberg and Nifty 50 decisions and previews for India. Scheduled dates are as reported and can change. Flow estimates are brokers' figures as reported, not official.</div></div><button type="button" class="csvbtn" id="ix-csv">Download CSV</button></div>
    <div class="watch-w"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr><td>${toDMY(r.day)}</td><td>${esc(r.provider)}</td><td>${esc(r.index_name || "")}</td><td>${esc(r.event)}</td><td class="${r.est_flow_usd_m < 0 ? "due soon" : ""}">${r.est_flow_usd_m == null ? "–" : `${r.est_flow_usd_m < 0 ? "−" : "+"}${fmtUsd(Math.abs(r.est_flow_usd_m))}`}</td><td><a href="${safeUrl(r.url)}" target="_blank" rel="noopener">${esc(r.source || "Source")}</a></td></tr>`).join("")}</tbody></table></div>`;
  $("ix-csv").onclick = () => csvDownload(`index-changes-${dayStr(new Date())}.csv`, [cols, ...rows.map((r) => [r.day, r.provider, r.index_name, r.event, r.est_flow_usd_m ?? "", r.source])]);
}

// ---------- Reference library: the laws, rules and regulations behind foreign investment in India ----------
// Links go to the regulator's own pages (not to individual documents: pick the current edition there). "Edition checked" means the title and
// date were confirmed on the regulator's site; "Seen in the tracker" means the tracker's own rule feed already cites it; otherwise it is as listed.
const REG_SRC = {"FEMA": ["RBI: FEMA", "https://www.rbi.org.in/Scripts/Fema.aspx"], "RBIMD": ["RBI: Master Directions", "https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx"], "DPIIT": ["DPIIT documents", "https://www.dpiit.gov.in/documents"], "SACT": ["SEBI: Acts", "https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=1&ssid=1&smid=0"], "SREG": ["SEBI: Regulations", "https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=1&ssid=3&smid=0"], "SMC": ["SEBI: Master circulars", "https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=1&ssid=6&smid=0"], "SCIR": ["SEBI: Circulars", "https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=1&ssid=7&smid=0"], "FIU": ["FIU-India", "https://fiuindia.gov.in/"], "MCA": ["Ministry of Corporate Affairs", "https://www.mca.gov.in/"], "IT": ["Income Tax Department", "https://incometaxindia.gov.in/"], "IND": ["India Code (all central Acts)", "https://www.indiacode.nic.in/"], "IBBI": ["IBBI", "https://ibbi.gov.in/"], "FCRA": ["FCRA (MHA)", "https://fcraonline.nic.in/"], "MEITY": ["MeitY", "https://www.meity.gov.in/"]};
const REG_LIB = [[1, "Foreign Exchange Management Act (FEMA), 1999", "Act", "Parliament; RBI administers", "FEMA and RBI", "The base law for foreign exchange, foreign investment and cross-border payments.", "FEMA", "FEMA", ""], [2, "Foreign Exchange Management (Non-Debt Instruments) Rules, 2019", "Rules", "Ministry of Finance", "FEMA and RBI", "Foreign investment in equity and similar instruments: who may invest, in what, up to what limit.", "Non-Debt Instruments", "FEMA", ""], [3, "Foreign Exchange Management (Mode of Payment and Reporting of Non-Debt Instruments) Regulations, 2019", "Regulations", "RBI", "FEMA and RBI", "How money comes in and how each investment is reported (Forms FC-GPR, FC-TRS and others).", "Reporting of Non-Debt", "FEMA", ""], [4, "Foreign Exchange Management (Debt Instruments) Regulations, 2019", "Regulations", "RBI", "FEMA and RBI", "Foreign investment in government bonds, corporate bonds and other debt.", "Debt Instruments", "FEMA", ""], [5, "RBI Master Direction: Foreign Investment in India", "Master Direction", "RBI", "FEMA and RBI", "RBI's single consolidated direction on foreign investment compliance and reporting.", "Foreign Investment in India", "RBIMD", ""], [6, "RBI Master Direction: Know Your Customer (KYC)", "Master Direction", "RBI", "FEMA and RBI", "KYC rules for banks and other entities regulated by RBI.", "Know Your Customer", "RBIMD", ""], [7, "RBI Master Direction: External Commercial Borrowings, Trade Credits and Structured Obligations", "Master Direction", "RBI", "FEMA and RBI", "Borrowing from abroad by Indian entities: eligible lenders, end use, cost limits, reporting.", "External Commercial Borrowing", "RBIMD", ""], [8, "Consolidated FDI Policy, 2020, as amended", "Policy", "DPIIT", "FDI policy", "Which sectors are open to foreign direct investment, up to what share, and under which route.", "FDI Policy", "DPIIT", ""], [9, "DPIIT Press Notes and FDI Policy amendments", "Press notes", "DPIIT", "FDI policy", "Changes to the FDI policy, issued as numbered press notes.", "Press Note", "DPIIT", ""], [10, "SEBI (Foreign Portfolio Investors) Regulations, 2019", "Regulations", "SEBI", "SEBI", "Registration, categories, investment conditions and obligations of FPIs.", "Foreign Portfolio Investors", "SREG", ""], [11, "SEBI Master Circular for Foreign Portfolio Investors", "Master circular", "SEBI", "SEBI", "SEBI's consolidated operating instructions for FPIs, designated depository participants and custodians.", "Master Circular for Foreign Portfolio", "SMC", ""], [12, "SEBI (Foreign Venture Capital Investors) Regulations, 2000", "Regulations", "SEBI", "SEBI", "Registration and investment conditions for FVCIs.", "Foreign Venture Capital", "SREG", ""], [13, "SEBI FVCI operational guidelines", "Guidelines and circulars", "SEBI", "SEBI", "Day-to-day procedure for FVCI registration and reporting.", "FVCI", "SCIR", ""], [14, "SEBI (Alternative Investment Funds) Regulations, 2012", "Regulations", "SEBI", "SEBI", "Registration and conduct of AIFs, including those with foreign investors.", "Alternative Investment", "SREG", ""], [15, "SEBI (Custodian of Securities) Regulations, 1996", "Regulations", "SEBI", "SEBI", "Custodians, who hold securities and run reporting for FPIs.", "Custodian", "SREG", ""], [16, "SEBI (Depositories and Participants) Regulations, 2018", "Regulations", "SEBI", "SEBI", "Depositories (NSDL, CDSL) and their participants; demat accounts of FPIs.", "Depositories", "SREG", ""], [17, "SEBI (Stock Brokers) Regulations, 1992", "Regulations", "SEBI", "SEBI", "Registration and conduct of stock brokers.", "Stock Broker", "SREG", ""], [18, "SEBI FPI Master Circular and applicable operational circulars (same master circular as no. 11, with the later circulars)", "Master circular and circulars", "SEBI", "SEBI", "Operational circulars that update the FPI master circular between editions.", "Foreign Portfolio Investors", "SCIR", ""], [19, "SEBI (Intermediaries) Regulations, 2008", "Regulations", "SEBI", "SEBI", "Common rules for registered market intermediaries.", "Intermediaries", "SREG", ""], [20, "SEBI (Prohibition of Insider Trading) Regulations, 2015", "Regulations", "SEBI", "SEBI", "Trading on unpublished price-sensitive information and related disclosures.", "Insider Trading", "SREG", ""], [21, "SEBI (Prohibition of Fraudulent and Unfair Trade Practices relating to Securities Market) Regulations, 2003", "Regulations", "SEBI", "SEBI", "Fraud and market manipulation in securities.", "Fraudulent and Unfair", "SREG", ""], [22, "SEBI (Listing Obligations and Disclosure Requirements) Regulations, 2015", "Regulations", "SEBI", "SEBI", "Ongoing disclosures and governance rules for listed companies.", "Listing Obligations", "SREG", ""], [23, "SEBI (Issue of Capital and Disclosure Requirements) Regulations, 2018", "Regulations", "SEBI", "SEBI", "Rules for IPOs, rights issues, preferential issues and QIPs.", "Issue of Capital", "SREG", ""], [24, "SEBI (Substantial Acquisition of Shares and Takeovers) Regulations, 2011", "Regulations", "SEBI", "SEBI", "Disclosure and open-offer triggers when someone acquires a significant stake.", "Takeover", "SREG", ""], [25, "Prevention of Money Laundering Act (PMLA), 2002", "Act", "Parliament; FIU-India and ED administer", "Anti-money laundering", "Money-laundering offences, reporting duties and KYC obligations of financial institutions.", "Money Laundering", "FIU", ""], [26, "Prevention of Money Laundering Rules, 2005", "Rules", "Ministry of Finance", "Anti-money laundering", "Record-keeping, client identification and beneficial ownership under PMLA.", "Money Laundering", "FIU", ""], [27, "Companies Act, 2013", "Act", "Parliament; MCA administers", "Company law", "Companies: share issue, directors, filings and foreign-owned companies.", "Companies Act", "MCA", ""], [28, "Companies (Share Capital and Debentures) Rules, 2014", "Rules", "MCA", "Company law", "How shares and debentures are issued and recorded.", "Share Capital", "MCA", ""], [29, "Companies (Management and Administration) Rules, 2014", "Rules", "MCA", "Company law", "Registers, annual returns and meetings.", "Management and Administration", "MCA", ""], [30, "Companies (Significant Beneficial Owners) Rules, 2018", "Rules", "MCA", "Company law", "Disclosure of the people who ultimately own or control a company.", "Significant Beneficial", "MCA", ""], [31, "Income-tax Act, 2025", "Act", "Parliament; CBDT administers", "Tax", "India's income-tax law (replaces the 1961 Act).", "Income-Tax Act", "IT", "t"], [32, "Income-tax Rules, 2026", "Rules", "CBDT", "Tax", "Procedure, forms and computation rules under the 2025 Act.", "Income-Tax Rules", "IT", "t"], [33, "Double Taxation Avoidance Agreements (DTAAs)", "Treaties", "Government of India", "Tax", "Treaty rates and rules for tax on dividends, interest and gains paid to non-residents.", "DTAA", "IT", ""], [34, "Foreign Account Tax Compliance Act (FATCA)", "US law; India reporting rules", "US; CBDT for India", "Tax", "Reporting of US persons' accounts by Indian financial institutions.", "FATCA", "IT", "t"], [35, "Common Reporting Standard (CRS)", "International standard; India reporting rules", "OECD; CBDT for India", "Tax", "Automatic exchange of account information between tax authorities.", "Common Reporting Standard", "IT", "t"], [36, "Black Money (Undisclosed Foreign Income and Assets) and Imposition of Tax Act, 2015", "Act", "Parliament", "Tax", "Undisclosed foreign income and assets held by Indian residents.", "Black Money", "IND", ""], [37, "Benami Transactions (Prohibition) Act, 1988", "Act", "Parliament", "Other laws", "Prohibits holding property in another person's name; attachment and confiscation.", "Benami", "IND", ""], [38, "Foreign Contribution (Regulation) Act, 2010 (wherever applicable)", "Act", "Ministry of Home Affairs", "Other laws", "Receipt of foreign contributions by organisations; applies only to those covered.", "FCRA", "FCRA", ""], [39, "Insolvency and Bankruptcy Code, 2016", "Code", "Parliament; IBBI administers", "Other laws", "Resolution and liquidation of companies, including foreign creditors' rights.", "Insolvency", "IBBI", ""], [40, "Securities Contracts (Regulation) Act, 1956", "Act", "Parliament", "Other laws", "Regulation of stock exchanges and trading in securities.", "Securities Contracts", "IND", ""], [41, "Securities Contracts (Regulation) Rules, 1957", "Rules", "Ministry of Finance", "Other laws", "Listing conditions and minimum public shareholding.", "Securities Contracts", "IND", ""], [42, "Depositories Act, 1996", "Act", "Parliament", "Other laws", "Holding securities in electronic form.", "Depositories", "IND", ""], [43, "Indian Trusts Act, 1882", "Act", "Parliament", "Other laws", "Private trusts, relevant to trust-structured funds.", "Trusts", "IND", ""], [44, "Indian Contract Act, 1872", "Act", "Parliament", "Other laws", "General law of contracts.", "Contract", "IND", ""], [45, "Information Technology Act, 2000", "Act", "Parliament; MeitY administers", "Other laws", "Electronic records and signatures, cyber offences, data security duties.", "Information Technology", "MEITY", ""]];
const rl = { group: "", q: "" };
function drawRegLib() {
  const box = $("reglib-body"); if (!box || state.tab !== "regulation") return;
  const docs = (state.events || []).filter((e) => e.event_type === "regulation");
  const count = (k) => { const x = k.toLowerCase(); return docs.filter((e) => ((e.title || "") + " " + (e.summary || "")).toLowerCase().includes(x)).length; };
  const groups = [...new Set(REG_LIB.map((r) => r[4]))], q = rl.q.trim().toLowerCase();
  const rows = REG_LIB.filter((r) => (!rl.group || r[4] === rl.group) && (!q || (r[1] + " " + r[3] + " " + r[5]).toLowerCase().includes(q)));
  box.innerHTML = `<div class="qviews" role="group" aria-label="Group">${[["", "All " + REG_LIB.length], ...groups.map((g) => [g, g + " " + REG_LIB.filter((r) => r[4] === g).length])].map(([g, l]) => `<button type="button" data-rg="${esc(g)}" aria-pressed="${rl.group === g}">${esc(l)}</button>`).join("")}</div>
    <div class="filters"><input type="search" id="rl-q" placeholder="Search the list: FPI, KYC, custodian, tax…" aria-label="Search the list" value="${esc(rl.q)}" autocomplete="off"></div>
    <div class="watch-w"><table><thead><tr><th>#</th><th>Law or regulation</th><th>Issued by</th><th>In the tracker</th><th>Status</th><th>Official source</th></tr></thead><tbody>${rows.map((r) => {
      const c = docs.length && r[6] ? count(r[6]) : 0, st = r[8] === "c" ? '<span class="tagc ok">Edition checked</span>' : r[8] === "t" ? '<span class="tagc ok">Seen in the tracker</span>' : '<span class="tagc">As listed</span>', sc = REG_SRC[r[7]];
      return `<tr><td class="n">${r[0]}</td><td><b>${esc(r[1])}</b><div class="cov">${esc(r[2])}. ${esc(r[5])}</div></td><td>${esc(r[3])}</td><td>${c ? `<button class="cnt" type="button" data-rk="${esc(r[6])}">${c} document${c === 1 ? "" : "s"} →</button>` : '<span class="cov">none yet</span>'}</td><td>${st}</td><td><a href="${esc(sc[1])}" target="_blank" rel="noopener">${esc(sc[0])} ↗</a></td></tr>`;
    }).join("") || `<tr><td colspan="6">No match.</td></tr>`}</tbody></table></div>
    <p class="reglib-note">Links open the regulator's own pages, where you pick the current edition; the tracker does not copy their text. Titles are as given to us; "Edition checked" marks the ones whose title and date we confirmed on the regulator's site. A count shows how many tracked SEBI, RBI, DPIIT, tax and other documents mention the phrase; it is a search, not a legal mapping. Not legal advice.</p>`;
  box.querySelectorAll("[data-rg]").forEach((b) => b.onclick = () => { rl.group = b.dataset.rg; drawRegLib(); });
  const inp = $("rl-q"); inp.oninput = () => { rl.q = inp.value; const pos = inp.selectionStart; drawRegLib(); const n = $("rl-q"); n.focus(); n.setSelectionRange(pos, pos); };
  box.querySelectorAll("[data-rk]").forEach((b) => b.onclick = () => { regs.q = b.dataset.rk; regs.n = REG_N; renderRegs(); const t = $("reg-body"); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); });
}
// ---------- Withholding tax reference (domestic rates for non-residents) ----------
function drawWht() {
  const box = $("whtref"); if (!box || state.tab !== "regulation" || box.innerHTML) return;
  const rows = [
    ["Dividends", "20%", "10% on dividends paid on global depository receipts"],
    ["Interest on foreign currency borrowing or debt", "20%", "FCCBs and FCEBs before conversion: 10%"],
    ["Interest: older concessional cases", "5%", "Specified foreign currency borrowings made before 1 July 2023, and interest accrued before 1 July 2023 to FIIs/QFIs on rupee bonds, government and municipal debt securities"],
    ["Interest not meeting the concessional conditions", "30% (non-corporate) / 40% (foreign company)", ""],
    ["Royalties and fees for technical services", "20%", ""],
    ["Capital gains (foreign companies)", "12.5%, 20% or 35%", "Depends on whether the gain is long or short term and whether STT was paid"],
    ["No PAN where a treaty applies", "Higher of treaty rate or 20%", "Not for interest, royalties or technical fees if the required documents are given"],
  ];
  box.innerHTML = `<div class="watch-h"><div><h3>Withholding tax on payments to non-residents</h3><div class="sub">Domestic rates before treaty relief, plus surcharge where applicable and cess. Treaty rates can be lower: check the treaty for the investor's country.</div></div></div>
    <div class="watch-w" style="max-height:none"><table><thead><tr><th>Payment</th><th>Rate</th><th>Notes</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r[0])}</td><td><b>${esc(r[1])}</b></td><td>${esc(r[2])}</td></tr>`).join("")}</tbody></table></div>
    <div class="sub" style="margin-top:8px">Source: Deloitte, International Tax: India Highlights 2026 (updated August 2026). Country-by-country treaty rates are not shown because the official treaty pages could not be read automatically. Not tax advice.</div>`;
}
// Keep heading levels in order as pages fill in (see fixHeadingLevels). Runs at most once every 0.7 s, even while the page keeps changing.
{
  let headT = 0;
  new MutationObserver(() => { if (headT) return; headT = setTimeout(() => { headT = 0; try { fixHeadingLevels(); } catch {} }, 700); }).observe(document.body, { childList: true, subtree: true });
  setTimeout(() => { try { fixHeadingLevels(); } catch {} }, 1500);
}
/* Public preview: when signed out, gated Home cards show 5 rows, then a blurred remainder and an unlock prompt. */
(function(){
  function apply(){
    document.querySelectorAll("#ov-deals .pv-row").forEach(function(r){document.body.classList.contains("preview")?r.setAttribute("aria-hidden","true"):r.removeAttribute("aria-hidden")});
    document.querySelectorAll(".ovc.gated").forEach(function(c){
      var rows=c.querySelectorAll(".bkrow,.m30row"), on=document.body.classList.contains("preview");
      c.querySelectorAll(".pv-unlock").forEach(function(n){n.remove()});
      rows.forEach(function(r,i){var b=on&&i>=5;r.classList.toggle("pv-blur",b);b?r.setAttribute("aria-hidden","true"):r.removeAttribute("aria-hidden")});
      c.classList.toggle("pv-on",on&&rows.length>0);
      if(on&&rows.length>5){var u=document.createElement("div");u.className="pv-unlock";u.innerHTML='<b>Unlock the full breakdown</b><span>Free. No subscription, just a login.</span><button type="button" data-login>Sign in</button>';c.appendChild(u)}
    });
  }
  var t;function q(){clearTimeout(t);t=setTimeout(apply,60)}
  new MutationObserver(q).observe(document.body,{attributes:true,attributeFilter:["class"]});
  ["ov-break","ov-week","ov-deals"].forEach(function(id){var e=document.getElementById(id);if(e)new MutationObserver(q).observe(e,{childList:true})});
  q();
})();
/* Motion layer. Display only: every ticker ends by restoring the original text node, so no figure is ever changed. */
(function () {
  var RM = matchMedia("(prefers-reduced-motion: reduce)");   // vanilla stand-in for MotionConfig reducedMotion="user"
  var NUM = /\d[\d,]*(?:\.\d+)?/, seen = {}, DUR = 900;
  function fmtNum(v, dec, grouped, indian) {
    return v.toLocaleString(indian ? "en-IN" : "en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: grouped });
  }
  function tickEl(el, key, delay) {
    if (!el || el.querySelector(".tick")) return;
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n, m;
    while ((n = w.nextNode())) { m = NUM.exec(n.data); if (m) break; }
    if (!n || !m) return;
    var raw = m[0], val = parseFloat(raw.replace(/,/g, ""));
    if (!isFinite(val)) return;
    var pre = n.data.slice(0, m.index), suf = n.data.slice(m.index + raw.length);
    var p = seen[key]; seen[key] = { pre: pre, suf: suf, raw: raw, val: val };
    if (p && p.raw === raw && p.pre === pre && p.suf === suf) return;       // same figure re-rendered: leave it alone
    if (RM.matches || val === 0) return;
    var from = p && p.pre === pre && p.suf === suf ? p.val : 0;
    if (from === val) return;
    var dec = (raw.split(".")[1] || "").length, grouped = raw.indexOf(",") > -1, indian = /,\d\d,/.test(raw);
    var parent = n.parentNode, a = document.createTextNode(pre), b = document.createTextNode(suf);
    var box = document.createElement("data"), wrap = document.createElement("data"), f = document.createElement("data"), t = document.createElement("data");   // one box round the pieces: amount labels stack their children, and style their own <span>s
    wrap.className = "tick"; f.className = "tick-f"; f.textContent = raw; t.className = "tick-a"; t.setAttribute("aria-hidden", "true");
    t.textContent = fmtNum(from, dec, grouped, indian); wrap.appendChild(f); wrap.appendChild(t);
    box.append(a, wrap, b); parent.replaceChild(box, n);
    function done() { if (box.parentNode === parent) parent.replaceChild(n, box); }
    var t0 = performance.now() + (delay || 0);
    (function step(now) {
      if (!wrap.isConnected) return;
      var k = Math.min(1, Math.max(0, (now - t0) / DUR));
      if (k >= 1) return done();
      var e = 1 - Math.pow(1 - k, 4);                                           // ease-out quart: fast start, soft landing
      t.textContent = fmtNum(from + (val - from) * e, dec, grouped, indian);
      requestAnimationFrame(step);
    })(performance.now());
  }
  window.ictTick = function (root, sels) {
    var id = sels[0];
    for (var i = 1; i < sels.length; i++) tickEl(root.querySelector(sels[i]), id + i + "|" + (document.getElementById("ccy") || {}).value, i * 60);
  };

  // Sliding pill: one ::before per group, moved by CSS custom properties (the vanilla layoutId).
  var PG = ".seg,.subtabs", pend = new Set(), raf = 0;
  function place(g, animate) {
    var on = g.querySelectorAll('[aria-pressed="true"],[aria-selected="true"]');
    if (on.length !== 1) { g.classList.remove("has-pill"); return; }
    var b = on[0];
    if (!g._ro && window.ResizeObserver) { g._ro = new ResizeObserver(function () { place(g, false); }); g._ro.observe(g); }
    if (!g.offsetWidth || !b.offsetWidth) return;
    var first = !g.classList.contains("has-pill"), still = first || !animate || RM.matches;
    if (still) g.classList.add("pill-still");
    g.style.setProperty("--px", b.offsetLeft + "px"); g.style.setProperty("--py", b.offsetTop + "px");
    g.style.setProperty("--pw", b.offsetWidth + "px"); g.style.setProperty("--ph", b.offsetHeight + "px");
    g.style.setProperty("--pr", getComputedStyle(b).borderTopLeftRadius);
    g.classList.add("has-pill");
    if (still) { void g.offsetWidth; requestAnimationFrame(function () { g.classList.remove("pill-still"); }); }
  }
  function flush() { raf = 0; pend.forEach(function (g) { place(g, true); }); pend.clear(); }
  // Only groups on the open tab: a hidden one has no size, and is placed by its own ResizeObserver when it shows.
  function scan() { [].filter.call(document.querySelectorAll(PG), function (g) { return !pend.has(g) && (!g._ro || g.offsetWidth); }).forEach(function (g) { place(g, false); }); }
  var st = 0;
  function later() { clearTimeout(st); st = setTimeout(scan, 80); }
  function start() {
    scan();
    new MutationObserver(function (ms) {
      ms.forEach(function (m) { var g = m.target.closest && m.target.closest(PG); if (g) pend.add(g); });
      if (pend.size && !raf) raf = requestAnimationFrame(flush);
    }).observe(document.body, { attributes: true, attributeFilter: ["aria-pressed", "aria-selected"], subtree: true });
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    window.addEventListener("load", later); if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
/* Investor tear sheet: /investors/<slug>. The Worker serves this same page for that path; the dossier code loads only when one is opened. */
function openTearSheet(key, opts) {
  var page = "/investors/" + key;
  if (!authAllowed(page)) { ictGate("/investors/" + encodeURIComponent(pageId(page).split("/").pop())); return Promise.resolve(); }
  countPage(page);
  return (window.ictInvestor ? Promise.resolve() : loadScript("/investor-profile.js"))
    .then(function () { return ictInvestor.open(key, opts || { push: true }); })
    .catch(function (e) { var w = $("tear-wait"); if (w) w.querySelector("p").textContent = "The page did not load. Reload to try again."; throw e; });
}
// Sign-in loads only after someone asks for it (or has signed in here before). /?owner opens it directly.
(function () {
  const open = () => loadScript("/owner-auth.js").then(() => window.ictSignIn());
  $("signin").onclick = () => { try { localStorage.setItem("ict-owner-signin", "1"); } catch (e) {} open(); };   // remembered, so the return from Google finds the account
  if (OWNER_LINK) open();
  else try { if (localStorage.getItem("ict-owner-signin")) loadScript("/owner-auth.js"); } catch (e) {}
})();
// Deep research (My one-pager) and button (tear sheet): signed-in users. The database enforces who may do what; this only shows or hides.
function researchUi() {
  var leads = document.getElementById("leads");
  if (leads) { leads.hidden = !auth.admin; if (!auth.admin) leads.innerHTML = ""; else loadScript("/leads.js").then(function () { ictLeads.panel(leads); }); }
  var box = document.getElementById("rq"), btn = document.getElementById("ts-research"), may = auth.admin || !!(window.Clerk && Clerk.session);
  if (btn) btn.hidden = !may;
  if (!may) window.ictReqs = window.ictIndex = null;
  if (!box) return; box.hidden = !may;
  if (may) Promise.all([window.ictInvestor || loadScript("/investor-profile.js"), window.ictBrief || loadScript("/research-brief.js")]).then(function () { ictBrief.panel(box); });
}
(function () { var m = location.pathname.match(/^\/investors\/([^/]+)/); if (m) openTearSheet(decodeURIComponent(m[1]), { slug: true }); })();
// Motion 2: sliding nav indicator, slide direction, sort reorder, growing copy buttons, theme icon turn, spotlight, magnetic buttons.
(() => {
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const ease = "cubic-bezier(.2,.8,.2,1)", move = (el, frames, ms = 300) => { if (!still.matches) el.animate(frames, { duration: ms, easing: ease }); };

  // Nav indicator: the menu is rebuilt on every tab change, so remember where the old highlight was and glide from there.
  const mark = () => document.querySelector("#pillars .pl-btn.on")?.getBoundingClientRect();
  const draw = drawPillars;
  let line;
  drawPillars = (cur) => {
    const a = mark(); draw(cur); const b = mark();
    if (!a || !b || a.left === b.left || still.matches) return;
    line?.remove(); line = document.createElement("i"); line.setAttribute("aria-hidden", "true");
    line.style.cssText = `position:fixed;z-index:999;height:2px;background:var(--accent);pointer-events:none;top:${b.bottom - 2}px;left:${b.left}px;width:${b.width}px`;
    document.body.append(line);
    const me = line;
    me.animate([{ left: a.left + "px", width: a.width + "px" }, { left: b.left + "px", width: b.width + "px" }], { duration: 320, easing: ease }).onfinish = () => setTimeout(() => me.remove(), 150);
  };

  // Slide direction: a page further along the menu comes in from the right, an earlier one from the left.
  const go = setTab;
  setTab = (t) => {
    const was = state.tab; go(t);
    const order = GNAV.flatMap(gnavViews).map((v) => v[0]), a = order.indexOf(was), b = order.indexOf(state.tab);
    const sec = document.getElementById(`tab-${state.tab === "gift" ? "directory" : state.tab}`);
    if (sec && a >= 0 && b >= 0 && a !== b) move(sec, { translate: [b > a ? "32px 0" : "-32px 0", "0 0"] });
  };

  // Sorting: rows that stay glide to their new place, new rows fade in.
  document.addEventListener("click", (e) => {
    const btn = e.target.closest?.("th button[data-sort]"), box = btn?.closest("#dir-list, #tab-users");
    if (!box || still.matches) return;
    const rows = () => [...box.querySelectorAll("table.ftable tbody tr:not([hidden])")];
    const key = (r) => r.cells[0].textContent;
    const old = new Map(rows().map((r) => [key(r), r.getBoundingClientRect().top])), first = rows()[0];
    const mo = new MutationObserver(() => {
      const now = rows(); if (!now.length || now[0] === first) return;
      mo.disconnect();
      now.slice(0, 60).forEach((r) => { const y = old.get(key(r)); move(r, y === undefined ? { opacity: [0, 1] } : { transform: [`translateY(${y - r.getBoundingClientRect().top}px)`, "none"] }, 400); });
    });
    mo.observe(box, { childList: true, subtree: true });
    setTimeout(() => mo.disconnect(), 5000);
  }, true);

  // Copy buttons grow and shrink to fit their new label instead of jumping.
  const copy = copyLink;
  copyLink = async (url, btn) => {
    const grow = (from) => { const to = btn.offsetWidth; if (to !== from) move(btn, { width: [from + "px", to + "px"] }, 250); };
    const w = btn.offsetWidth; await copy(url, btn); grow(w);
    const w2 = btn.offsetWidth; setTimeout(() => grow(w2), 2010);
  };

  document.getElementById("theme")?.addEventListener("click", (e) => move(e.currentTarget.firstElementChild || e.currentTarget, { rotate: ["-180deg", "0deg"], scale: [.4, 1] }, 400));

  // Spotlight position, and a few action buttons that lean towards the pointer.
  if (!matchMedia("(hover:hover)").matches) return;
  const MAG = "#theme, #cp-link, #cp-cite";
  document.addEventListener("pointermove", (e) => {
    const card = e.target.closest?.(".fcard,.hc,.kpi,.card,.ovc,.ftile");
    if (card) { const r = card.getBoundingClientRect(); card.style.setProperty("--mx", e.clientX - r.left + "px"); card.style.setProperty("--my", e.clientY - r.top + "px"); }
  }, { passive: true });
  document.querySelectorAll(MAG).forEach((b) => {
    b.addEventListener("pointermove", (e) => { if (still.matches) return; const r = b.getBoundingClientRect(); b.style.translate = `${(e.clientX - r.left - r.width / 2) * .25}px ${(e.clientY - r.top - r.height / 2) * .35}px`; });
    b.addEventListener("pointerleave", () => { b.style.translate = ""; });
  });
})();
// One section at a time, picked from a row of buttons, instead of a stack of dropdowns.
function sectionBar(tab, list) {
  const box = document.getElementById(tab), items = list.map(([id, label]) => [document.getElementById(id), label]).filter(([el]) => el);
  const bar = document.createElement("div"); bar.className = "secbar";
  const show = (el) => items.forEach(([other], i) => {
    const on = other === el; other.classList.toggle("sw-off", !on); bar.children[i].setAttribute("aria-pressed", on);
    if (other.tagName === "DETAILS" && other.open !== on) other.open = on;
  });
  items.forEach(([el, label]) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.onclick = () => show(el); bar.append(b);
    el.addEventListener("toggle", () => { if (el.open && el.classList.contains("sw-off")) show(el); });   // links that open a section
  });
  box.insertBefore(bar, box.querySelector(":scope > #sec-fpi, :scope > details.acc"));
  show(items[0][0]);
}
sectionBar("tab-flows", [["sec-fpi", "FPI flows"], ["acc-mctx", "Market context"], ["acc-fx", "Rupee and reserves"], ["acc-debt", "Debt limits"], ["acc-fdi", "FDI"], ["acc-big", "Large deals"]]);
sectionBar("tab-markets", [["acc-mk", "Exchange data"], ["acc-fpilim", "Investment limits"], ["acc-aum", "Holdings by country and sector"]]);
// Open on the right layout from the first paint: ?tab=gift is the GIFT City view of the directory, so the FPI watch lists must not flash first.
document.body.dataset.dirview = /[?&]tab=gift\b/.test(location.search) ? "ifsca" : "fpi";
// Sideways-scrolling strips (filters, counters, tiles): fade the right edge while there is more to see, and let the keyboard reach them.
(function () {
  const STRIPS = ".qviews,#kpis,#isumm,#ftiles,#iqviews,#gqviews,#dqviews,.watch-w,.ftable-wrap>.scroll";
  // All measuring first, then all changes: mixing them makes the browser lay the page out again for every strip.
  const mark = (list) => [...list].map((e) => [e, e.scrollWidth - e.clientWidth, e.scrollLeft]).forEach(([e, extra, left]) => {
    e.classList.add("strip"); if (extra > 4 && e.tabIndex < 0) e.tabIndex = 0; e.classList.toggle("more", extra - left > 4);
  });
  const all = () => mark(document.querySelectorAll(STRIPS));
  document.addEventListener("scroll", (ev) => { if (ev.target.matches && ev.target.matches(STRIPS)) mark([ev.target]); }, true);
  addEventListener("resize", all); [500, 2000, 5000, 9000].forEach((ms) => setTimeout(all, ms)); document.addEventListener("click", () => setTimeout(all, 400));
})();
