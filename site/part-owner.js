/* Users and Sources tabs (owner only).
   Part of the main page, loaded the first time it is needed. Shares the main page's helpers. */
// ---------- Users tab (owner): people, sessions, behaviour ----------
let usDays = 30, usQ = "", usSort = { k: "last_seen", d: -1 }, usSel = null, usKind = "", usData = null;
const istParts = (iso) => { const d = new Date(iso), f = (o) => d.toLocaleString("en-GB", { timeZone: "Asia/Kolkata", ...o }); return { h: +f({ hour: "2-digit", hour12: false }) % 24, dow: f({ weekday: "short" }), day: new Date(d.getTime() + 330 * 6e4).toISOString().slice(0, 10) }; };
const usDur = (ms) => ms < 6e4 ? "<1 min" : ms < 36e5 ? `${Math.round(ms / 6e4)} min` : `${(ms / 36e5).toFixed(1)} h`;
const usCsv = (name, head, rows) => { const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`, a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([[head, ...rows].map((r) => r.map(q).join(",")).join("\n")], { type: "text/csv" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
// Per-person numbers from their recorded actions inside the chosen period.
function usPerson(u, rows) {
  const since = Date.now() - usDays * 864e5, r = rows.filter((x) => new Date(x.at) >= since).sort((a, b) => new Date(a.at) - new Date(b.at));
  const o = { sessions: 0, time: 0, days: new Set(), pages: new Map(), kinds: new Map(), devices: new Map(), searches: 0, opens: 0, n: r.length, first: r[0]?.at, last: r[r.length - 1]?.at };
  let start = null, prev = null;
  r.forEach((x) => {
    const t = +new Date(x.at);
    if (prev === null || t - prev > 30 * 6e4) { if (start !== null) o.time += prev - start; o.sessions++; start = t; }
    prev = t; o.days.add(istParts(x.at).day);
    o.pages.set(x.page, (o.pages.get(x.page) || 0) + 1); o.kinds.set(x.kind, (o.kinds.get(x.kind) || 0) + 1); o.devices.set(x.device || "?", (o.devices.get(x.device || "?") || 0) + 1);
    if (/search/i.test(x.kind)) o.searches++; if (/open/i.test(x.kind)) o.opens++;
  });
  if (start !== null) o.time += prev - start;
  const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] || "–";
  o.topPage = top(o.pages); o.topDevice = top(o.devices); o.distinct = o.pages.size;
  const age = (Date.now() - new Date(u.created_at)) / 864e5, seen = u.last_seen ? (Date.now() - new Date(u.last_seen)) / 864e5 : null;
  o.status = !u.events ? "Never active" : age < 7 ? "New" : seen !== null && seen <= 7 ? "Active" : seen !== null && seen <= 30 ? "Cooling" : "Dormant";
  return o;
}
async function renderUsers() {
  const box = $("us-body");
  if (!auth.admin) { box.innerHTML = `<p class="note">This view is for the site owner.</p>`; return; }
  box.innerHTML = `<div class="skl" aria-busy="true"><i></i><i></i><i></i></div>`;
  try {
    const [sm, users] = await Promise.all([usRpc("activity_summary", { days: usDays }), usRpc("activity_users", {})]);
    const tl = new Map(await Promise.all(users.slice(0, 80).map((u) => usRpc("activity_timeline", { uid: u.id, lim: 1000 }).then((r) => [u.id, r]).catch(() => [u.id, []]))));
    usData = { sm, users, tl, per: new Map(users.map((u) => [u.id, usPerson(u, tl.get(u.id) || [])])) };
    drawUsers();
  } catch (e) { box.innerHTML = `<p class="note">Could not load: ${esc(e.message)}</p>`; }
}
function drawUsers() {
  const box = $("us-body"), { sm, users, tl, per } = usData, P = [...per.values()], now = Date.now();
  const bars = (rows, label) => rows.length ? rows.map((r) => `<div class="us-row"><span class="n">${nfmt(r.n)}</span>${esc(label(r))}<div class="us-bar"><i style="width:${(r.n / rows[0].n * 100).toFixed(0)}%"></i></div></div>`).join("") : `<div class="note">Nothing yet.</div>`;
  const all = users.flatMap((u) => (tl.get(u.id) || []).map((x) => ({ ...x, uid: u.id }))).filter((x) => now - new Date(x.at) < usDays * 864e5);
  const tally = (f, order) => { const m = new Map(); all.forEach((x) => { const k = f(x); m.set(k, (m.get(k) || 0) + 1); }); return (order || [...m.keys()]).map((k) => ({ k, n: m.get(k) || 0 })); };
  const hours = tally((x) => istParts(x.at).h, [...Array(24).keys()]), dows = tally((x) => istParts(x.at).dow, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  const kinds = tally((x) => x.kind).sort((a, b) => b.n - a.n);
  const dau = (d) => new Set(all.filter((x) => now - new Date(x.at) < d * 864e5).map((x) => x.uid)).size;
  const sessions = P.reduce((a, p) => a + p.sessions, 0), time = P.reduce((a, p) => a + p.time, 0), activeP = P.filter((p) => p.n);
  const newU = users.filter((u) => now - new Date(u.created_at) < usDays * 864e5).length, never = users.filter((u) => !u.events).length;
  const returning = activeP.filter((p) => p.days.size > 1).length, signedNoSeen = users.filter((u) => u.last_sign_in_at && !u.last_seen).length;
  const perDay = new Map((sm.per_day || []).map((d) => [d.day, d.n])), signups = new Map(), dauDay = new Map();
  users.forEach((u) => { const d = (u.created_at || "").slice(0, 10); signups.set(d, (signups.get(d) || 0) + 1); });
  all.forEach((x) => { const d = istParts(x.at).day, s = dauDay.get(d) || new Set(); s.add(x.uid); dauDay.set(d, s); });
  const q = usQ.trim().toLowerCase(), cols = [["name", "Person"], ["status", "Status"], ["created_at", "Joined"], ["last_sign_in_at", "Last sign-in"], ["last_seen", "Last seen"], ["events", "Actions (all time)"], ["n", "Actions (period)"], ["sessions", "Sessions"], ["time", "Time on site"], ["days", "Active days"], ["distinct", "Tabs used"], ["topPage", "Top tab"], ["searches", "Searches"], ["opens", "Profiles opened"], ["topDevice", "Device"]];
  const val = (u, k) => { const p = per.get(u.id); return k in p ? (k === "days" ? p.days.size : p[k]) : k === "name" ? (u.name || u.email || "") : u[k]; };
  const rows = users.filter((u) => !q || `${u.name || ""} ${u.email || ""}`.toLowerCase().includes(q)).sort((a, b) => { const x = val(a, usSort.k), y = val(b, usSort.k); return (x == null ? -1 : y == null ? 1 : typeof x === "number" ? x - y : String(x).localeCompare(String(y))) * usSort.d; });
  const cell = (u, k) => { const p = per.get(u.id); return k === "name" ? `<b>${esc(u.name || u.email)}</b>${u.name ? `<div class="sub">${esc(u.email)}</div>` : ""}` : k === "created_at" ? esc((u.created_at || "").slice(0, 10)) : k === "last_sign_in_at" || k === "last_seen" ? (u[k] ? `${esc(actWhen(u[k]))}<div class="sub">${ago(u[k])}</div>` : "–") : k === "time" ? usDur(p.time) : k === "days" ? p.days.size : k === "events" ? nfmt(u.events) : k === "status" ? `<span class="tg">${p.status}</span>` : esc(k in p ? p[k] : u[k]); };
  const sel = usSel && users.find((u) => u.id === usSel);
  box.innerHTML = `<div class="fhead" style="margin-bottom:8px"><p class="sub" style="margin:0;max-width:640px">Who signs in and what they open. Only you can see this. People can see and delete their own rows from "My activity". Per-person figures use each person's latest 1,000 actions.</p>
      <div class="seg" id="us-days" role="group" aria-label="Period">${[7, 30, 90, 365].map((d) => `<button data-d="${d}" aria-pressed="${d === usDays}">${d === 365 ? "1 year" : d + " days"}</button>`).join("")}</div></div>
    <div class="ftiles">${tile("Registered users", nfmt(sm.users_total), `${newU} joined in the period`, 0)}${tile(`Active, last ${usDays} days`, nfmt(sm.users_active), `${users.length ? Math.round(sm.users_active / sm.users_total * 100) : 0}% of all accounts`, 0)}${tile("Things recorded", nfmt(sm.events), `${activeP.length ? (sm.events / Math.max(sm.users_active, 1)).toFixed(1) : 0} per active person`, 0)}
      ${tile("Active today / week / month", `${dau(1)} · ${dau(7)} · ${dau(30)}`, "Distinct people, last 1 / 7 / 30 days", 0)}${tile("Sessions", nfmt(sessions), `${activeP.length ? (sessions / activeP.length).toFixed(1) : 0} per active person (30-min gap = new visit)`, 0)}${tile("Avg time per session", sessions ? usDur(time / sessions) : "–", `${usDur(time)} in total`, 0)}
      ${tile("Came back on another day", nfmt(returning), `${activeP.length ? Math.round(returning / activeP.length * 100) : 0}% of active people`, 0)}${tile("Never opened a page", nfmt(never), `${signedNoSeen} signed in but left no record`, 0)}${tile("Signed in, last 7 days", nfmt(users.filter((u) => u.last_sign_in_at && now - new Date(u.last_sign_in_at) < 7 * 864e5).length), "By last sign-in time", 0)}</div>
    <div class="us-grid" style="margin-top:12px"><div class="fcard"><div class="fhead"><div><h3>Actions per day</h3><div class="sub">All recorded actions, India time</div></div></div><div class="fchart" id="us-chart"></div></div>
      <div class="fcard"><div class="fhead"><div><h3>Active people per day</h3><div class="sub">Distinct people who did anything</div></div></div><div class="fchart" id="us-dau"></div></div>
      <div class="fcard"><div class="fhead"><div><h3>New sign-ups per day</h3><div class="sub">By account creation date</div></div></div><div class="fchart" id="us-new"></div></div></div>
    <div class="us-grid">
      <div class="fcard"><h3>Tabs opened</h3>${bars(sm.per_page, (r) => r.page)}</div>
      <div class="fcard"><h3>Devices</h3>${bars(sm.devices, (r) => r.device)}</div>
      <div class="fcard"><h3>Firms and profiles opened</h3>${bars(sm.top_open, (r) => r.detail)}</div>
      <div class="fcard"><h3>What people search for</h3>${bars(sm.top_search, (r) => r.detail)}</div>
      <div class="fcard"><h3>Action types</h3>${bars(kinds.map((x) => ({ n: x.n, k: x.k })), (r) => r.k)}</div>
      <div class="fcard"><h3>Time of day (India time)</h3>${bars(hours.filter((x) => x.n).map((x) => ({ n: x.n, k: x.k })), (r) => `${String(r.k).padStart(2, "0")}:00`)}</div>
      <div class="fcard"><h3>Day of week</h3>${bars(dows.map((x) => ({ n: x.n, k: x.k })).sort((a, b) => b.n - a.n).filter((x) => x.n), (r) => r.k)}</div>
      <div class="fcard"><h3>People by status</h3>${bars(["New", "Active", "Cooling", "Dormant", "Never active"].map((s) => ({ n: P.filter((p) => p.status === s).length, k: s })).filter((x) => x.n).sort((a, b) => b.n - a.n), (r) => r.k)}</div></div>
    <div class="fcard" style="margin-top:12px"><div class="fhead"><div><h3>People (${rows.length})</h3><div class="sub">Click a heading to sort, a person for their timeline. Click again to close it.</div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><input type="search" id="us-q" placeholder="Search name or email" aria-label="Search people" value="${esc(usQ)}" autocomplete="off"><button class="reset" id="us-csv" type="button">Download CSV</button></div></div>
      <div class="ftable-wrap"><div class="scroll"><table class="ftable" style="min-width:1250px"><thead><tr>${cols.map(([k, l]) => `<th${["events", "n", "sessions", "time", "days", "distinct", "searches", "opens"].includes(k) ? ' class="num"' : ""}><button class="link" data-sort="${k}" aria-label="Sort by ${esc(l)}">${esc(l)}${usSort.k === k ? (usSort.d > 0 ? " ▲" : " ▼") : ""}</button></th>`).join("")}</tr></thead>
        <tbody>${rows.map((u) => `<tr class="us-prow" data-u="${esc(u.id)}" tabindex="0" role="button" aria-expanded="${u.id === usSel}" style="cursor:pointer${u.id === usSel ? ";background:var(--chip)" : ""}">${cols.map(([k]) => `<td${["events", "n", "sessions", "time", "days", "distinct", "searches", "opens"].includes(k) ? ' class="num"' : ""}>${cell(u, k)}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${cols.length}" class="note">Nobody matches.</td></tr>`}</tbody></table></div></div>
      <div id="us-line" style="margin-top:10px"></div></div>`;
  document.querySelectorAll("#us-days button").forEach((b) => b.onclick = () => { usDays = +b.dataset.d; renderUsers(); });
  const chart = (id, m, days) => { const pts = []; for (let i = days - 1; i >= 0; i--) { const d = new Date(now - i * 864e5 + 330 * 6e4).toISOString().slice(0, 10); pts.push({ day: d, v: m(d) }); } barChart($(id), pts, { count: true, height: 160, label: (p) => p.day.slice(5), axis: (v) => String(Math.round(v)), line: { kind: "cum", name: "Running total", full: (v) => String(Math.round(v)) }, tip: (p) => `<b>${esc(p.day)}</b><div class="row"><span>Count</span><span>${nfmt(p.v)}</span></div>` }); };
  const span = Math.min(usDays, 90);
  chart("us-chart", (d) => perDay.get(d) || 0, span); chart("us-dau", (d) => dauDay.get(d)?.size || 0, span); chart("us-new", (d) => signups.get(d) || 0, span);
  $("us-q").oninput = (e) => { usQ = e.target.value; drawUsers(); const i = $("us-q"); i.focus(); i.setSelectionRange(usQ.length, usQ.length); };
  box.querySelectorAll("[data-sort]").forEach((b) => b.onclick = () => { usSort = { k: b.dataset.sort, d: usSort.k === b.dataset.sort ? -usSort.d : -1 }; drawUsers(); });
  $("us-csv").onclick = () => usCsv("people.csv", cols.map((c) => c[1]), rows.map((u) => cols.map(([k]) => { const v = val(u, k); return k === "time" ? usDur(v) : v; })));
  const open = (u) => { usSel = usSel === u ? null : u; usKind = ""; drawUsers(); };
  box.querySelectorAll(".us-prow").forEach((r) => { r.onclick = () => open(r.dataset.u); r.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(r.dataset.u); } }; });
  if (sel) {
    const all2 = tl.get(sel.id) || [], kinds2 = [...new Set(all2.map((x) => x.kind))], list = all2.filter((x) => !usKind || x.kind === usKind), p = per.get(sel.id);
    $("us-line").innerHTML = `<div class="fcard" style="background:var(--chip)"><div class="fhead"><div><b>${esc(sel.name || sel.email)}</b> <span class="sub">timeline, latest ${all2.length}${p.n ? ` · first in period ${esc(actWhen(p.first))}, last ${esc(actWhen(p.last))}` : ""}</span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><select id="us-kind" aria-label="Filter by action type"><option value="">All action types</option>${kinds2.map((k) => `<option${k === usKind ? " selected" : ""}>${esc(k)}</option>`).join("")}</select><button class="reset" id="us-tcsv" type="button">Download CSV</button><button class="reset" id="us-close" type="button">Close</button></div></div>
      <div style="max-height:440px;overflow:auto" data-lenis-prevent>${list.length ? list.map((r) => `<div class="us-row"><span class="n">${esc(actWhen(r.at))} · ${esc(r.device || "")}</span>${esc(r.kind)} · ${esc(r.page)}${r.detail ? ` · <span style="color:var(--muted)">${esc(r.detail)}</span>` : ""}</div>`).join("") : `<div class="note">No actions recorded.</div>`}</div></div>`;
    $("us-close").onclick = () => open(sel.id); $("us-kind").onchange = (e) => { usKind = e.target.value; drawUsers(); };
    $("us-tcsv").onclick = () => usCsv(`timeline-${sel.email || sel.id}.csv`, ["When", "Device", "Action", "Tab", "Detail"], list.map((r) => [r.at, r.device, r.kind, r.page, r.detail]));
    $("us-line").scrollIntoView({ block: "nearest" });
  }
}

// ---------- Site visits (owner): totals from usage_summary(), which the database gives only to the owner ----------
// Weeks run Monday to Sunday, India time. Definitions are in supabase/migrations/20270115_usage_summary.sql.
const ugPct = (a, b) => b ? `${(a / b * 100).toFixed(1)}%` : "–", ugAvg = (v, p) => p ? (v / p).toFixed(1) : "–", ugAdd = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
function ugWeeks(d) {
  const got = new Map(d.weeks.map((w) => [w.week, w])), start = istParts(d.tracking_since).day, out = [];
  for (let k = d.weeks[0].week; k <= d.this_week; k = ugAdd(k, 7)) {   // a tracked week without visits is a real zero, so it gets a row
    const w = got.get(k) || { visits: 0, visitors: 0, new_visitors: 0, returning_visitors: 0 };
    out.push({ ...w, week: k, end: ugAdd(k, 6), done: k < d.this_week, first: k <= start });   // nobody can be "returning" in the first tracked week
  }
  return out;
}
// Who signed up, from member_list(), which the database gives only to the owner.
async function membersHtml() {
  try {
    const l = await usRpc("member_list", {}), yes = l.filter((m) => m.may_contact).length;
    return `<h2 class="fsec">Members</h2><div class="sub">${nfmt(l.length)} signed up · ${nfmt(yes)} said you may contact them. Contact only those marked Yes.</div>${l.length ? mkTable(["Joined", "Name", "Firm", "Kind", "Role", "Email", "May contact"], l.map((m) => [dmy(m.created_at), m.name, m.firm, m.kind, m.role, m.may_contact ? m.email || "" : "Hidden: did not agree", m.may_contact ? "Yes" : "No"]), 7) : `<div class="empty">Nobody yet.</div>`}`;
  } catch (e) { return `<h2 class="fsec">Members</h2><div class="empty" role="alert">Members did not load: ${esc(e.message)}</div>`; }
}
async function renderUsage() {
  const box = $("usage-body");
  if (!auth.admin) { box.innerHTML = ""; return; }
  try { drawUsage(await usRpc("usage_summary", {})); }
  catch (e) { box.innerHTML = `<h2 class="fsec">Site visits</h2><div class="empty" role="alert">Site visits did not load: ${esc(e.message)}. <button class="reset" id="ug-retry" type="button">Try again</button></div>`; $("ug-retry").onclick = renderUsage; }
  if (LOGIN_REQUIRED) { const h = await membersHtml(); if (auth.admin) box.insertAdjacentHTML("afterbegin", h); }
  box.style.minHeight = "";   // the space was only held while loading
}
function drawUsage(d) {
  const box = $("usage-body");
  if (!d?.weeks) throw new Error("no answer from the database");
  if (!d.weeks.length) { box.innerHTML = `<h2 class="fsec">Site visits</h2><div class="empty">No visits recorded in the last 12 weeks.</div>`; return; }
  const W = ugWeeks(d).reverse(), last = W.find((w) => w.done), span = (w) => `${toDMY(w.week).slice(0, -5)} to ${toDMY(w.end)}`, hh = (h) => `${String(h).padStart(2, "0")}:00`;
  const share = (w) => w.first ? "–" : ugPct(w.returning_visitors, w.visitors), top = [...d.hours].sort((a, b) => b.visits - a.visits), most = Math.max(...W.map((w) => w.visitors), 1);
  const bar = (l, n, max) => `<div class="us-row"><span class="n">${nfmt(n)}</span>${l}<div class="us-bar"><i style="width:${(n / max * 100).toFixed(0)}%"></i></div></div>`;
  box.innerHTML = `<div class="fhead"><div><h2 class="fsec" style="margin-top:0">Site visits</h2><div class="sub">Last 12 weeks, India time. Counted since ${dmy(d.tracking_since)}. As of ${istTime(d.as_of)}. Source: this site's own visit counter.</div></div><button class="reset" id="ug-csv" type="button">Download weekly totals (CSV)</button></div>
    <div class="fcard" style="margin-bottom:12px"><h3>Read this before quoting a number</h3><p class="note" style="margin:6px 0 0">These totals are too high to use as an audience figure. Automated tests of this site open real pages, and each test counts as a new visitor. Your own visits and search-engine bots may be included too. The counter stores only a time and a random ID, so none of these can be separated from real readers.</p></div>
    <div class="ftiles">${tile("Visitors, last full week", last ? nfmt(last.visitors) : "–", last ? span(last) : "No full week yet", 0)}${tile("Returning share, last full week", last ? share(last) : "–", last && !last.first ? `${nfmt(last.returning_visitors)} of ${nfmt(last.visitors)} had visited in an earlier week` : "Needs an earlier week to compare", 0)}${tile("Came back on another day", ugPct(d.came_back, d.visitors), `${nfmt(d.came_back)} of ${nfmt(d.visitors)} visitors, last 12 weeks`, 0)}
      ${tile("Visits per visitor", ugAvg(d.visits, d.visitors), `${nfmt(d.visits)} visits; ${nfmt(d.once)} visitors came once`, 0)}${tile("Busiest hour", top[0] ? `${hh(top[0].hour)} to ${hh((top[0].hour + 1) % 24)}` : "–", top[0] ? `India time, ${ugPct(top[0].visits, d.visits)} of visits` : "", 0)}${tile("Most active browser", `${nfmt(d.top_visits)} visits`, `${ugPct(d.top_visits, d.visits)} of all visits. It may be yours`, 0)}</div>
    <div class="us-grid" style="margin-bottom:12px"><div class="fcard"><h3>Visitors per week</h3>${W.map((w) => bar(`${span(w)}${w.done ? "" : " (incomplete)"}`, w.visitors, most)).join("")}</div>
      <div class="fcard"><h3>Busiest hours (India time)</h3>${top.slice(0, 8).map((h) => bar(`${hh(h.hour)} to ${hh((h.hour + 1) % 24)}`, h.visits, top[0].visits)).join("")}<div class="sub" style="margin-top:8px">Visits in the last 12 weeks, top 8 hours.</div></div></div>
    ${mkTable(["Week", "Visitors", "New", "Returning", "Returning share", "Visits", "Visits per visitor"], W.map((w) => [`${span(w)}${w.done ? "" : " (incomplete)"}`, nfmt(w.visitors), nfmt(w.new_visitors), w.first ? "–" : nfmt(w.returning_visitors), share(w), nfmt(w.visits), ugAvg(w.visits, w.visitors)]))}
    <details class="fcard" style="margin-top:12px"><summary style="min-height:44px;display:flex;align-items:center;cursor:pointer">How these are counted</summary><ul class="note" style="padding-left:18px">
      <li><b>Visitor:</b> one browser, known by a random ID kept in that browser. One person on a phone and a laptop counts as two.</li>
      <li><b>Visit:</b> one page load, at most one a minute per browser. Moving between tabs is not counted.</li>
      <li><b>New:</b> the browser's first ever visit was in that week. <b>Returning:</b> its first visit was in an earlier week. Someone who comes twice in their first week is still new.</li>
      <li><b>Returning share:</b> returning visitors divided by all visitors in that week. The first week counted has none, so it shows a dash.</li>
      <li><b>Came back on another day:</b> visitors seen on two or more different days in the last 12 weeks, divided by all visitors in those weeks.</li>
      <li><b>Returning visitors are undercounted.</b> Clearing browser data, private windows or another device creates a new ID, so that person looks new.</li></ul></details>
    <h2 class="fsec">Registered users</h2>`;
  $("ug-csv").onclick = () => usCsv("weekly-visits.csv", ["Week start", "Week end", "Week complete", "Visitors", "New visitors", "Returning visitors", "Returning share %", "Visits", "Visits per visitor"],
    [...W].reverse().map((w) => [w.week, w.end, w.done ? "Yes" : "No", w.visitors, w.new_visitors, w.first ? "" : w.returning_visitors, w.first || !w.visitors ? "" : (w.returning_visitors / w.visitors * 100).toFixed(1), w.visits, w.visitors ? (w.visits / w.visitors).toFixed(2) : ""]));
}

// ---------- Sources tab (owner): collector health, run log and data quality ----------
// Expected minutes between runs, used to flag a source that has gone quiet.
const OPS_EVERY = { news: 30, review: 180, nse_bulk: 1440, nse_block: 1440, nsdl_flows: 720, nsdl_fpi_list: 1440, ifsca_directory: 1440, fund_groups: 1440, dpiit_fdi: 43200 };
let opsRuns = [], opsF = { source: "", status: "", n: 50 };
const opsDur = (r) => r.started_at && r.finished_at ? Math.max(0, new Date(r.finished_at) - new Date(r.started_at)) : null;
const opsFmtDur = (ms) => ms == null ? "–" : ms < 1000 ? `${ms} ms` : ms < 6e4 ? `${(ms / 1000).toFixed(1)} s` : `${(ms / 6e4).toFixed(1)} min`;
async function renderOps() {
  if (!$("ops-top")) return;
  try { opsRuns = await api("runs?select=*&order=started_at.desc&limit=1000"); } catch { opsRuns = state.runs || []; }
  drawOps();
}
function drawOps() {
  const now = Date.now(), ev = state.events || [], H = 36e5, D = 864e5, pct = (a, b) => b ? Math.round(a / b * 100) + "%" : "–";
  const known = opsRuns.filter((r) => SOURCES[r.source]), r24 = known.filter((r) => now - new Date(r.started_at) < D);
  const by = new Map(); known.forEach((r) => { (by.get(r.source) || by.set(r.source, []).get(r.source)).push(r); });
  const srcs = Object.keys(SOURCES).filter((k) => by.has(k)), health = srcs.map((k) => {
    const rs = by.get(k), last = rs[0], okRuns = rs.filter((r) => r.ok), lastOk = okRuns[0], every = OPS_EVERY[k];
    const since = lastOk ? (now - new Date(lastOk.finished_at || lastOk.started_at)) / 6e4 : Infinity;
    return { k, rs, last, lastOk, every, overdue: every ? since > every * 2.5 : false, rate: rs.length ? okRuns.length / rs.length : 0, avgMs: (() => { const d = rs.map(opsDur).filter((x) => x != null); return d.length ? d.reduce((a, b) => a + b, 0) / d.length : null; })(), read: rs.reduce((a, r) => a + (r.items_found || 0), 0), added: rs.reduce((a, r) => a + (r.items_new || 0), 0) };
  });
  const bad = health.filter((h) => !h.last.ok || h.overdue).length, added24 = r24.reduce((a, r) => a + (r.items_new || 0), 0);
  const fetched = (e) => new Date(e.fetched_at || e.published_at), newest = ev.length ? Math.max(...ev.map((e) => +fetched(e))) : null;
  const amt = ev.filter((e) => typeof amountCr === "function" && amountCr(e)).length, withP = ev.filter((e) => (e.parties && e.parties.length) || e.investor).length;
  const firm = ev.filter((e) => FIRM.has(e.deal_stage)).length, ctry = ev.filter((e) => e.investor_country).length, a7 = ev.filter((e) => now - fetched(e) < 7 * D).length, a24 = ev.filter((e) => now - fetched(e) < D).length;
  $("ops-top").innerHTML = `<div class="ftiles">${tile("Sources needing attention", `${bad} of ${health.length}`, bad ? "Failed last run or gone quiet" : "All sources healthy", 0)}${tile("Runs, last 24 hours", nfmt(r24.length), `${r24.filter((r) => !r.ok).length} failed · ${pct(r24.filter((r) => r.ok).length, r24.length)} succeeded`, 0)}${tile("Added, last 24 hours", nfmt(added24), `${nfmt(known.filter((r) => now - new Date(r.started_at) < 7 * D).reduce((a, r) => a + (r.items_new || 0), 0))} in 7 days`, 0)}
    ${tile("Newest story saved", newest ? ago(new Date(newest).toISOString()) : "–", newest ? istTime(new Date(newest).toISOString()) : "", 0)}${tile("Stories in total", nfmt(ev.length), `${nfmt(a24)} saved in 24 h · ${nfmt(a7)} in 7 days`, 0)}${tile("With an amount", pct(amt, ev.length), `${nfmt(amt)} stories`, 0)}
    ${tile("With a named investor", pct(withP, ev.length), `${nfmt(withP)} stories`, 0)}${tile("Agreed or completed", pct(firm, ev.length), `${nfmt(firm)} stories`, 0)}${tile("With investor country", pct(ctry, ev.length), `${nfmt(ctry)} stories`, 0)}</div>
    <h2 class="fsec">Every source</h2><p class="note">Last ${nfmt(known.length)} runs. "Quiet" means no successful run for over 2.5 times its normal gap.</p>` +
    mkTable(["Source", "Status", "Last run", "Last success", "Normal gap", "Runs", "Success", "Avg time", "Read (all)", "Added (all)", "Last error", "Recent runs"], health.map((h) => [
      { h: `<strong>${esc(SOURCES[h.k][0])}</strong>` },
      { h: `<span class="${h.last.ok && !h.overdue ? "ok" : "fail"}">${h.overdue ? "Quiet" : h.last.ok ? "Working" : "Failing"}</span>` },
      h.last.finished_at ? `${istTime(h.last.finished_at)} (${ago(h.last.finished_at)})` : "–",
      h.lastOk ? ago(h.lastOk.finished_at || h.lastOk.started_at) : "never",
      h.every ? (h.every >= 1440 ? `${Math.round(h.every / 1440)} d` : h.every >= 60 ? `${h.every / 60} h` : `${h.every} min`) : "one-off",
      nfmt(h.rs.length), `${Math.round(h.rate * 100)}%`, opsFmtDur(h.avgMs), nfmt(h.read), nfmt(h.added),
      { h: `<span class="sub">${esc((h.rs.find((r) => r.error) || {}).error || "").slice(0, 140) || "–"}</span>` },
      { h: `<span title="Newest first">${h.rs.slice(0, 20).map((r) => `<span style="color:var(--${r.ok ? "good" : "bad"})" aria-label="${r.ok ? "ok" : "failed"}">${r.ok ? "●" : "✕"}</span>`).join("")}</span>` }]), 1);
  const log = known.filter((r) => (!opsF.source || r.source === opsF.source) && (!opsF.status || (opsF.status === "ok" ? r.ok : !r.ok)));
  const cnt = (f) => { const m = new Map(); ev.forEach((e) => { const k = f(e); m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
  const top = (arr, n) => arr.slice(0, n).map(([k, c]) => `<div class="us-row"><span class="n">${nfmt(c)}</span>${esc(k || "Unknown")}<div class="us-bar"><i style="width:${(c / arr[0][1] * 100).toFixed(0)}%"></i></div></div>`).join("") || `<div class="note">Nothing yet.</div>`;
  const day = (e) => dayStr(fetched(e)), perDay = new Map(); ev.forEach((e) => perDay.set(day(e), (perDay.get(day(e)) || 0) + 1));
  $("ops-more").innerHTML = `<h2 class="fsec">Run log</h2><div class="filters"><select id="ops-src" aria-label="Source"><option value="">All sources</option>${srcs.map((k) => `<option value="${k}"${opsF.source === k ? " selected" : ""}>${esc(SOURCES[k][0])}</option>`).join("")}</select>
      <select id="ops-st" aria-label="Status"><option value="">All results</option><option value="ok"${opsF.status === "ok" ? " selected" : ""}>Succeeded</option><option value="bad"${opsF.status === "bad" ? " selected" : ""}>Failed</option></select>
      <button class="reset" id="ops-csv" type="button">Download CSV</button></div>` +
    mkTable(["Started", "Source", "Took", "Result", "Read", "Added", "Error"], log.slice(0, opsF.n).map((r) => [istTime(r.started_at), SOURCES[r.source][0], opsFmtDur(opsDur(r)), { h: `<span class="${r.ok ? "ok" : "fail"}">${r.ok ? "Succeeded" : "Failed"}</span>` }, r.items_found ?? "–", r.items_new ?? "–", { h: `<span class="sub">${esc(r.error || "").slice(0, 160) || "–"}</span>` }]), 2) +
    (log.length > opsF.n ? `<div style="text-align:center;margin-top:8px"><button class="reset" id="ops-more-btn" type="button">Show more (${log.length - opsF.n} left)</button></div>` : "") +
    `<h2 class="fsec">Data quality</h2><div class="us-grid"><div class="fcard"><h3>Stories by publisher</h3>${top(cnt((e) => e.source_name || e.source), 12)}</div>
      <div class="fcard"><h3>Stories by category</h3>${top(cnt((e) => (e.event_types || [e.event_type]).join(" + ")), 8)}</div>
      <div class="fcard"><h3>Stories by deal stage</h3>${top(cnt((e) => e.deal_stage || "No stage"), 8)}</div>
      <div class="fcard"><h3>Stories by collector</h3>${top(cnt((e) => e.source), 8)}</div>
      <div class="fcard"><h3>Investor countries</h3>${top(cnt((e) => e.investor_country).filter(([k]) => k), 10)}</div>
      <div class="fcard"><h3>Investor types</h3>${top(cnt((e) => e.investor_type).filter(([k]) => k), 8)}</div></div>
    <div class="fcard" style="margin-top:12px"><div class="fhead"><div><h3>Stories saved per day</h3><div class="sub">Last 45 days, by when the collector saved them</div></div></div><div class="fchart" id="ops-chart"></div></div>`;
  const pts = []; for (let i = 44; i >= 0; i--) { const d = dayStr(new Date(now - i * D)); pts.push({ day: d, v: perDay.get(d) || 0 }); }
  barChart($("ops-chart"), pts, { count: true, height: 170, label: (p) => p.day.slice(5), axis: (v) => String(Math.round(v)), line: { kind: "cum", name: "Running total", full: (v) => String(Math.round(v)) }, tip: (p) => `<b>${esc(p.day)}</b><div class="row"><span>Stories</span><span>${nfmt(p.v)}</span></div>` });
  $("ops-src").onchange = (e) => { opsF.source = e.target.value; opsF.n = 50; drawOps(); };
  $("ops-st").onchange = (e) => { opsF.status = e.target.value; opsF.n = 50; drawOps(); };
  const mb2 = $("ops-more-btn"); if (mb2) mb2.onclick = () => { opsF.n += 100; drawOps(); };
  $("ops-csv").onclick = () => usCsv("runs.csv", ["Started", "Finished", "Source", "Ok", "Read", "Added", "Error"], log.map((r) => [r.started_at, r.finished_at, r.source, r.ok, r.items_found, r.items_new, r.error]));
}
