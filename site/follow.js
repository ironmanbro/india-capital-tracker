/* Following: investors, countries and companies this browser follows, and which of their stories are new to this reader.
   Everything stays in localStorage under "ict-follow" (older visits stored a plain list of firm keys there, still read).
   Each follow keeps the ids of the stories the page has already shown, because a story's own dates cannot say when it appeared:
   the news review publishes stories up to days after they were collected. A story counts as new until its page has been opened. */
var ictFollow = (function () {
  const KEY = "ict-follow", KINDS = ["investor", "country", "company"], NOTE = "Kept on this device only";
  // shortcut: a story that waits over 14 days between collection and publication is not counted; the limit stops old stories
  // that are given a country or an investor later from looking new. Use a "first shown" date if the database ever stores one.
  const LAG = 14 * 864e5;
  const shown = new Map();   // new stories already on screen, kept so redraws do not take them away while someone reads
  const uid = (f) => `${f.k}:${f.id}`, time = (e) => +new Date(e.fetched_at) || 0;

  function read() {
    let a; try { a = JSON.parse(load(KEY)); } catch {}
    const had = new Set();
    return (Array.isArray(a) ? a : []).map((x) => typeof x === "string" ? { k: "investor", id: x } : x)
      .filter((x) => x && KINDS.includes(x.k) && x.id && typeof x.id === "string" && !had.has(uid(x)) && had.add(uid(x)))
      .map((x) => ({ k: x.k, id: x.id, name: typeof x.name === "string" ? x.name : "", at: +x.at || 0, ids: Array.isArray(x.ids) ? x.ids : [] }));
  }
  const write = (a) => { try { localStorage.setItem(KEY, JSON.stringify(a)); return true; } catch { return false; } };   // blocked or full
  const find = (k, id) => read().find((x) => x.k === k && x.id === id);

  const ready = (k) => state.eventsAll && (k === "country" || (state.holdReady && !state.holdFailed));   // filings can merge two spellings of a firm
  const failed = (k) => !ready(k) && !!($("retry-load") || (k !== "country" && state.holdFailed));
  function node(f) { ensureNet(); const g = net.g.nodes; return (f.k === "investor" && g.get(f.id)) || g.get(invKey(f.name || f.id)); }
  const stories = (f) => f.k === "country" ? state.events.filter((e) => countryOf(e) === f.name) : [...((f.k === "company" && window.ictCompany?.pageFor(f.name)?.deals) || node(f)?.stories || [])];
  const fresh = (f) => { if (!f.at) return []; const ids = new Set(f.ids); return stories(f).filter((e) => !ids.has(e.id) && time(e) > f.at - LAG).sort(newest); };
  // Reads the list again before saving, and only adds, so a second tab holding older data cannot undo what the first one marked.
  function seen(k, id) {
    const a = read(), f = a.find((x) => x.k === k && x.id === id); if (!f) return;
    const now = state.events.reduce((m, e) => Math.max(m, time(e)), 0), old = new Set(state.events.filter((e) => time(e) <= now - LAG).map((e) => e.id));
    f.ids = [...new Set([...f.ids, ...stories(f).map((e) => e.id)])].filter((i) => !old.has(i)); f.at = Math.max(f.at, now);
    write(a);
  }

  const label = (on, name) => `<span aria-hidden="true">${on ? "★" : "☆"}</span> ${on ? "Following" : "Follow"}<span class="sr-only"> ${esc(name)}</span>`;
  const li = (e) => `<li><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a> <span class="sub">${dmy(e.published_at || e.fetched_at)}${e.source_name ? ` · ${esc(e.source_name)}` : ""}</span></li>`;
  function newHtml(f) {
    const l = [...(shown.get(uid(f))?.values() || [])].sort(newest); if (!l.length) return "";
    return `<b>${nfmt(l.length)} new since you last looked</b><ul>${l.slice(0, 5).map(li).join("")}</ul>${l.length > 5 ? `<details><summary>${nfmt(l.length - 5)} more</summary><ul>${l.slice(5).map(li).join("")}</ul></details>` : ""}`;
  }
  /* The Follow button, as HTML for a page template. kind: "investor", "country" or "company". slug: the page's address name
     (for an investor its firm key also works). name: as the site writes it, since stories are matched by name. */
  function button(kind, slug, name) {
    const id = kind === "investor" && !net.g?.nodes.has(slug) && window.ictInvestor?.keyOfSlug(slug) || slug, f = { k: kind, id, name }, on = !!find(kind, id);
    later(0);
    return `<div class="flw" data-k="${kind}" data-id="${esc(id)}" data-name="${esc(name)}"><button type="button" class="csvbtn" data-fl aria-pressed="${on}">${label(on, name)}</button><span class="sub" role="status">${NOTE}</span><div class="fl-new">${on ? newHtml(f) : ""}</div></div>`;
  }
  // Brings every button on the page up to date, and marks as seen what is really in front of the reader.
  function paint() {
    let wait = false;
    document.querySelectorAll(".flw").forEach((el) => {
      const { k, id, name } = el.dataset, f = find(k, id), b = el.querySelector("[data-fl]");
      if (b.getAttribute("aria-pressed") !== String(!!f)) { b.setAttribute("aria-pressed", !!f); b.innerHTML = label(!!f, name); }
      if (!f) { shown.delete(uid({ k, id })); el.querySelector(".fl-new").innerHTML = ""; return; }
      if (!ready(k)) { wait ||= !failed(k); return; }
      if (document.visibilityState !== "visible" || !el.getClientRects().length || (document.body.classList.contains("tear-on") && !el.closest("#tear"))) return;
      const n = fresh(f);
      if (n.length) { const m = shown.get(uid(f)) || new Map(); n.forEach((e) => m.set(e.id, e)); shown.set(uid(f), m); }
      const h = newHtml(f), box = el.querySelector(".fl-new"); if (box.dataset.n !== String(shown.get(uid(f))?.size || 0)) { box.innerHTML = h; box.dataset.n = shown.get(uid(f))?.size || 0; }
      seen(k, id);
    });
    return wait;
  }

  const href = (f) => f.k === "investor" ? `#firm/${encodeURIComponent(f.id)}` : `/${f.k === "country" ? "countries" : "companies"}/${encodeURIComponent(f.id)}`;
  // The Following card on Today. Nothing followed: nothing shown.
  function list(box) {
    box ||= $("ov-follow"); if (!box) return false;
    let a = read(); box.hidden = !a.length; if (!a.length) { box.innerHTML = box._h = ""; return false; }
    const start = a.filter((f) => !f.at && ready(f.k)); start.forEach((f) => seen(f.k, f.id)); if (start.length) a = read();   // counting starts from here
    const rows = a.map((f) => ({ f, n: ready(f.k) ? fresh(f).length : null, name: f.name || (state.eventsAll && node(f)?.name) || nameCase(f.id) })).sort((x, y) => (y.n || 0) - (x.n || 0));
    const row = ({ f, n, name }) => `<div class="ovrow"><div class="fl-w"><a class="t" href="${esc(href(f))}"${f.k === "country" ? ` data-flc="${esc(f.name)}"` : ""}>${esc(name)}</a> <span class="sub">${f.k[0].toUpperCase() + f.k.slice(1)}</span></div>
      ${n ? `<span class="newtag">${nfmt(n)} new</span>` : `<span class="sub">${n === 0 ? "Nothing new" : failed(f.k) ? "Could not check" : "Checking…"}</span>`}<button type="button" class="link" data-flu="${esc(uid(f))}">Unfollow<span class="sr-only"> ${esc(name)}</span></button></div>`;
    const h = `<div class="ovh"><div><h3>Following</h3><div class="sub">New stories since you last opened each one. ${NOTE}.${state.lastReview ? ` News reviewed ${istTime(state.lastReview)} IST.` : ""}</div></div></div>${rows.slice(0, 5).map(row).join("")}${rows.length > 5 ? `<details><summary>${rows.length - 5} more</summary>${rows.slice(5).map(row).join("")}</details>` : ""}`;
    if (box._h !== h) box.innerHTML = box._h = h;
    return a.some((f) => !ready(f.k) && !failed(f.k));
  }

  function toggle(k, id, name) {
    const a = read(), on = !a.some((x) => x.k === k && x.id === id);
    const ok = write(on ? [...a, { k, id, name, at: 0, ids: [] }] : a.filter((x) => x.k !== k || x.id !== id));
    if (ok && on && ready(k)) seen(k, id);
    paint(); list();
    return !ok ? "Not saved: this browser is blocking storage or it is full" : on ? `Following ${name}. ${NOTE}` : `Stopped following ${name}`;
  }
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-fl]"), u = ev.target.closest("[data-flu]"), c = ev.target.closest("[data-flc]");
    if (b) { const el = b.closest(".flw"), d = el.dataset; if (!find(d.k, d.id) && needLogin(`Sign in to follow ${d.name}`)) return; el.querySelector("[role=status]").textContent = toggle(d.k, d.id, d.name); }
    if (u) { const f = read().find((x) => uid(x) === u.dataset.flu); if (f) { $("sr-status").textContent = toggle(f.k, f.id, f.name || nameCase(f.id)); ($("ov-follow").querySelector("[data-flu]") || $("gq")).focus(); } }
    if (c && !(ev.metaKey || ev.ctrlKey || ev.shiftKey)) { ev.preventDefault(); openMapCountry(c.dataset.flc); }
  });
  let timer; const tick = () => { const w = paint(), l = list(); if (w || l) later(1000); };   // until the stories are in
  const later = (ms) => { clearTimeout(timer); timer = setTimeout(tick, ms); };
  addEventListener("storage", (e) => { if (e.key === KEY || e.key === null) later(0); });       // another tab changed it
  document.addEventListener("visibilitychange", () => later(0));
  return { button, list: (box) => { if (list(box)) later(1000); } };
})();
