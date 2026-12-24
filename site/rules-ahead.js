/* The Regulatory Updates page: the rule list (ictRules) and the "Rules on the way" block (ictAhead). Loaded only when the page is opened.
   Every rule is one <details> row, so a closed row prints short, an open one prints in full, and the browser's find opens the row it matches. */
var ictRules = (function () {
  const row = (o) => `<details class="rr ${o.cls || ""}"${o.id ? ` data-id="${esc(o.id)}"` : ""}${o.open ? " open" : ""}><summary><span class="rr-top"><span class="rr-st rr-${o.tone} ${o.pillCls || ""}">${esc(o.pill)}</span> ${o.top.filter(Boolean).map((t) => `<span>${t}</span>`).join(" ")}</span> <span class="rr-h">${esc(o.head)}</span> <span class="rr-f">${o.foot}</span></summary><div class="rr-b">${o.body}</div></details>`;
  const out = (u, t) => `<a href="${safeUrl(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
  const today = () => istDay(Date.now()), in90 = () => istDay(Date.now() + 90 * 864e5);
  const cleanTitle = (t) => String(t || "").replace(/[.\s]*\[?Click here to (?:provide your comments|see rationale for rejection of comments)\]?\.?\s*$/i, "");
  // The first sentence of the stored summary says what changed; summaries that only repeat the title fall back to the title.
  function headline(e) {
    const s = String(e.summary || "").trim(), first = (/^.+?[a-z0-9)%]{3,}\.(?=\s+[A-Z]|$)/.exec(s) || [s])[0];
    return first.length < 40 || /^\S+ (issued|sought comments on):|^\S+ notified the .* Regulations|^(Master |A )?(Circular|Direction|Regulations|Rules|Press|Ministry|DPIIT)/i.test(first) ? cleanTitle(e.title) : first;
  }
  // A date the summary states in so many words ("Comments are due January 4, 2027", "To be implemented by December 31, 2026"). Nothing is worked out from the title.
  function stated(e) {
    const m = (e.doc_type === "consultation paper" ? /\bcomments\b[^.]{0,30}?\b(?:due|by|until|till)(?: by| on)? (\w+) (\w+),? (\d{4})/i : /\bto be implemented by (\w+) (\w+),? (\d{4})/i).exec(e.summary || "");
    if (!m) return "";
    const [d, mon] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]], k = MONTH_ABBR.findIndex((x) => x.toLowerCase() === mon.slice(0, 3).toLowerCase());
    return k < 0 || !(+d >= 1 && +d <= 31) ? "" : `${m[3]}-${String(k + 1).padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  // The before/after comparisons, read from the official texts; each names the rule it belongs to by its address.
  const cmp = { d: null, p: null };
  const loadCmp = () => cmp.p ||= fetch("/data/rule-diffs.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => (cmp.d = d)).catch((e) => { cmp.p = null; throw e; });
  const cmpOf = (e) => cmp.d?.cards.find((c) => c.rule_url === e.url);

  // Status and date of one rule. "In force" is only said of a rule a person has verified (regStatusLabel).
  function when(e) {
    const t = today(), c = cmpOf(e), st = stated(e);
    if (e.doc_type === "consultation paper") return st ? { day: st, tone: st >= t ? "draft" : "none", pill: st >= t ? "Draft, open for comments" : "Draft, comments closed", text: `${st >= t ? "Comments close" : "Comments closed"} <b>${esc(toDMY(st))}</b>` } : { tone: "draft", pill: "Draft", text: "Closing date for comments not given" };
    const day = c ? c.effective.date : e.effective_on ? String(e.effective_on).slice(0, 10) : st, label = regStatusLabel(e);
    const text = day ? `${!c && !e.effective_on ? "To be implemented by" : c?.effective.approx ? "From about" : "From"} <b>${esc(toDMY(day))}</b>` : `Effective date not given${/\beffect|into force/i.test(e.summary || "") ? ", see the summary" : ""}`;
    if (day > t) return { day, tone: "coming", pill: "Coming", text };
    if (label !== "Status not checked") return { day, tone: label === "In force" ? "on" : "none", pill: label, text };
    return day ? { day, tone: "on", pill: "Took effect", text } : { tone: "none", pill: e.issued_on ? "Issued" : label, text };   // the open row still says the status is not checked
  }
  const due = (e) => { const w = when(e); return !!w.day && w.day >= today() && w.day <= in90() && (w.tone === "draft" || w.tone === "coming" || w.day === today()); };

  const cmpTable = (c) => `<div class="dfc-grid" role="table" aria-label="${esc(c.title)}: before and after"><div class="dfc-h" role="row"><span role="columnheader">What changes</span><span role="columnheader">Before</span><span role="columnheader">After</span></div>
        ${c.rows.map((r) => `<div class="dfc-r" role="row"><span class="dfc-i" role="rowheader">${esc(r.item)}${r.ref ? `<small>${esc(r.ref)}</small>` : ""}</span><span class="dfc-b" role="cell">${esc(r.before)}</span><span class="dfc-a" role="cell">${esc(r.after)}</span></div>`).join("")}</div>
      <p class="sub" style="margin:10px 0 0"><b>Effective date.</b> ${esc(c.effective.rule)}${c.effective.approx ? ". The date shown is counted from the Gazette date; confirm the exact day in the official text" : ""}.</p>
      ${(c.notes || []).map((n) => `<p class="sub" style="margin:6px 0 0">${esc(n)}</p>`).join("")}
      <p class="dsrc" style="margin-top:8px">Sources: ${c.sources.map((s) => out(s.url, s.label)).join(" · ")}</p>`;
  function ruleRow(e, open) {
    const w = when(e), c = cmpOf(e), head = headline(e), title = cleanTitle(e.title);
    return row({ cls: "regcard", id: e.id, open, tone: w.tone, pill: w.pill, head,
      top: [newPill(e), esc(e.regulator || "Regulator"), (e.instruments || []).length ? `Affects ${esc(e.instruments.join(", "))}` : ""],
      foot: `${w.text} · ${e.issued_on ? `Issued ${esc(toDMY(e.issued_on))}` : "Undated"}`,
      body: `${e.summary ? `<p>${esc(e.summary)}</p>` : ""}${c ? cmpTable(c) : ""}${regBA(e)}${title !== head ? `<p class="sub">Official title: ${esc(title)}</p>` : ""}<div class="meta">${regMeta(e)}</div>
        <div class="rr-go"><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">Official document ↗</a><button type="button" class="link" data-rl="${esc(e.id)}">Copy link to this rule</button></div>` });
  }

  const STEP = 40, openIn = (box) => new Set([...box.querySelectorAll("details.regcard[open]")].map((d) => d.dataset.id));
  function list(keepFocus) {
    const box = $("reg-body"), top = $("reg-due"); if (!box) return;
    if (!state.eventsLoaded) {
      if (!state.eventsFailed) { box.innerHTML = skelCards(3); return; }
      box.innerHTML = `<div class="empty">The rules did not load. Check the connection and open this page again.</div>`; top.innerHTML = $("ahead").innerHTML = ""; return;
    }
    if (!cmp.p) loadCmp().then(() => list(document.activeElement?.id === "reg-q")).catch((e) => console.error(e));
    const all = state.events.filter((e) => e.event_type === "regulation"), day = regDay, t = today(), weekAgo = istDay(Date.now() - 7 * 864e5), q = regs.q.trim().toLowerCase();
    if (state.story) { if (all.some((e) => String(e.id) === state.story)) { regs.link = state.story; state.story = null; } else if (state.eventsAll) state.story = null; }   // ?tab=regulation&story=<id>
    const found = all.filter((e) => (!regs.regulator || e.regulator === regs.regulator) && (!regs.instrument || (e.instruments || []).includes(regs.instrument)) && (!regs.doc || e.doc_type === regs.doc) &&
        (!regs.year || day(e).slice(0, 4) === regs.year) && (!regs.soon || when(e).tone === "coming") && (!regs.week || (regWeekDay(e) >= weekAgo && regWeekDay(e) <= t)) &&
        (!regs.topic || (Array.isArray(e.topics) && e.topics.includes(regs.topic))) && (!regs.status || (regs.status === "verified" ? !!e.verified_on : regStatusKey(e) === regs.status)) &&
        (!q || [e.title, e.summary].some((x) => x && x.toLowerCase().includes(q))))
      .sort((a, b) => day(b).localeCompare(day(a)));
    // What needs attention sits above everything; a filtered list repeats it, soonest first, so no match is missing.
    const soon = all.filter(due).sort((a, b) => when(a).day.localeCompare(when(b).day)), plain = regPlain() && !regs.instrument && !regs.soon && !regs.week, linked = regs.link && all.find((e) => String(e.id) === regs.link);
    const rows = plain ? found.filter((e) => !soon.includes(e)) : [...soon.filter((e) => found.includes(e)), ...found.filter((e) => !soon.includes(e))];
    const wasTop = openIn(top); if (linked && !top.querySelector("#rr-link")) wasTop.add(regs.link);
    top.innerHTML = (linked ? `<div id="rr-link"><p class="sub">The rule in your link. <button type="button" class="link" data-rclear>Close it</button></p>${ruleRow(linked, wasTop.has(regs.link))}</div>` : "") +
      `<h3>Needs attention</h3><p class="sub">Comments closing or rules taking effect in the next 90 days, soonest first.</p>${soon.length ? `<div class="ah-g">${soon.filter((e) => e !== linked).map((e) => ruleRow(e, wasTop.has(String(e.id)))).join("")}</div>` : `<p class="sub">No rule on file has a date in the next 90 days.</p>`}`;

    const years = [...new Set(all.map((e) => day(e).slice(0, 4)).filter(Boolean))].sort().reverse(), regulators = [...new Set(all.map((e) => e.regulator).filter(Boolean))].sort(), pairs = (a) => a.map((x) => [x, x]);
    const sel = (id, label, cur, opts) => `<select id="${id}" aria-label="${label}"><option value="">${label}: all</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    const chips = [[regs.regulator, "regulator"], [regs.instrument, "instrument"], [DOC_TYPES[regs.doc] || regs.doc, "doc"], [regs.year, "year"], [regs.topic, "topic"], [(REG_STATUS.find((x) => x[0] === regs.status) || [0, regs.status])[1], "status"],
      [regs.soon && "Not yet in force", "soon"], [regs.week && "Changed this week", "week"], [q && `“${regs.q.trim()}”`, "q"]].filter((c) => c[0]);
    const was = openIn(box), draw = (a) => a.map((e) => ruleRow(e, was.has(String(e.id)))).join("");
    let rest = ""; for (let i = REG_N; i < rows.length; i += STEP) rest += `<div class="rr-more" data-from="${i}"${i < regs.n ? "" : ' hidden="until-found"'}>${draw(rows.slice(i, i + STEP))}</div>`;
    box.innerHTML = `<div class="rr-all"><h3>All rules, newest first</h3><p class="sub" style="margin:0">${nfmt(all.length)} official documents${state.lastReview ? `, reviewed ${esc(toDMY(istDay(state.lastReview)))}` : ""}. Not legal advice. Check the official document.</p></div><div class="qviews" role="group" aria-label="Quick views">${REG_VIEWS.map((v, i) => `<button type="button" data-rv="${i}" aria-pressed="${v[2]()}">${v[0]}</button>`).join("")}</div>` +
      `<div class="filters"><input type="search" id="reg-q" placeholder="Search rules: KYC, custodian, VRR…" aria-label="Search rules" value="${esc(regs.q)}" autocomplete="off">${sel("reg-r", "Regulator", regs.regulator, pairs(regulators))}${sel("reg-i", "Applies to", regs.instrument, pairs(["FPI", "FDI", "FVCI"]))}${sel("reg-t", "Topic", regs.topic, pairs(REG_TOPICS))}${sel("reg-s", "Status", regs.status, REG_STATUS)}${sel("reg-d", "Document", regs.doc, Object.entries(DOC_TYPES))}${sel("reg-y", "Year", regs.year, pairs(years))}</div>` +
      (regs.topic ? `<p class="sub">Only ${nfmt(all.filter((e) => e.topics?.length).length)} of ${nfmt(all.length)} documents have a topic tag so far, so this list is incomplete.</p>` : "") +
      `<div class="fchips">${chips.length ? `<span><b>${rows.length}</b> ${rows.length === 1 ? "document" : "documents"}</span>` + chips.map((c) => `<button type="button" data-rc="${c[1]}" aria-label="Remove filter: ${esc(c[0])}">${esc(c[0])} ✕</button>`).join("") + `<button type="button" class="clr" data-rc="all">Clear all</button>` : ""}</div>` +
      (rows.length ? draw(rows.slice(0, REG_N)) + rest + `<div class="filters" style="justify-content:center"><button class="reset" id="reg-more" type="button"></button></div>`
        : noRows(all.length ? "No documents match these filters." : "No regulatory updates yet. Official documents from SEBI, RBI and other regulators on foreign investors and custodians appear here after the daily review."));
    const total = rows.length, label = () => { const b = $("reg-more"); if (b) { b.textContent = `Show more (${total - regs.n} older)`; b.parentNode.hidden = total <= regs.n; } };
    const reveal = (n) => { regs.n = n; box.querySelectorAll(".rr-more").forEach((d) => { if (+d.dataset.from < n) d.removeAttribute("hidden"); }); label(); };
    label();
    if ($("reg-more")) $("reg-more").onclick = () => { const from = regs.n; reveal(from + STEP); box.querySelector(`.rr-more[data-from="${from}"] summary`)?.focus({ preventScroll: true }); };
    box.querySelectorAll(".rr-more").forEach((d) => d.addEventListener("beforematch", () => reveal(+d.dataset.from + STEP)));   // the browser's find reached a later row
    [["reg-r", "regulator"], ["reg-i", "instrument"], ["reg-d", "doc"], ["reg-y", "year"], ["reg-t", "topic"], ["reg-s", "status"]].forEach(([id, k]) => { $(id).onchange = (ev) => { regs[k] = ev.target.value; regs.n = REG_N; list(); }; });
    $("reg-q").oninput = (ev) => { regs.q = ev.target.value; regs.n = REG_N; list(true); };
    window.msEnhance?.();
    if (keepFocus) { const i = $("reg-q"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    box.querySelectorAll("[data-rv]").forEach((b) => b.onclick = () => { regReset(); REG_VIEWS[b.dataset.rv][1](); list(); });
    box.querySelectorAll("[data-rc]").forEach((b) => b.onclick = () => { const k = b.dataset.rc; if (k === "all") regReset(); else regs[k] = k === "soon" || k === "week" ? false : ""; regs.n = REG_N; list(); });
  }
  $("tab-regulation").addEventListener("click", (ev) => {
    const l = ev.target.closest("[data-rl]");
    if (l) copyLink(`${location.origin}/?tab=regulation&story=${encodeURIComponent(l.dataset.rl)}`, l);
    else if (ev.target.closest("[data-rclear]")) { regs.link = null; syncUrl(); list(); }
  });

  // Before vs after: major rule changes, old rule next to new rule (data/rule-diffs.json, written from the official texts).
  async function diffs() {
    const box = $("diff-body"); if (!box || box.querySelector(".dfc")) return;
    try { await loadCmp(); } catch { box.innerHTML = `<div class="empty">Could not load the rule changes. Try again in a moment.</div>`; return; }
    box.innerHTML = cmp.d.cards.map((c) => {
      const e = c.effective, on = e.date <= today();
      return row({ cls: "dfc", tone: on ? "on" : "coming", pillCls: "dfc-eff", pill: `${on ? "In force since" : "Takes effect"}${e.approx ? " about" : ""} ${toDMY(e.date)}`, top: [esc(c.regulator), `Affects ${esc(c.instruments.join(", "))}`], head: c.title, foot: esc(c.document), body: cmpTable(c) });
    }).join("") + `<p class="note">Checked against the official texts on ${esc(toDMY(cmp.d.checkedOn))}. ${esc(cmp.d.note)}</p>`;
  }
  return { list, diffs, row, out, headline, stated, cleanTitle };
})();

/* Rules on the way: changes a regulator has proposed or announced that are not in an official rule yet.
   Two sources, always labelled: the regulator's own consultation papers, and news headlines (view rule_news, unreviewed).
   Headlines about the same regulator and subject are shown as one row. */
var ictAhead = (function () {
  // First match wins, so the narrow subjects come before the broad ones.
  const TOPICS = [
    ["KYC for foreign investors", /\bkyc\b|know your client|digital verification/i],
    ["Capital gains tax", /ltcg|capital gains/i],
    ["Anti-avoidance tax rules", /anti-avoidance|\bgaar\b/i],
    ["Tax treaty claims", /treaty|double taxation|residency/i],
    ["Disclosure by foreign funds", /disclosure/i],
    ["Depository receipts", /depository receipts?/i],
    ["Investing in Indian debt", /debt|\bbonds?\b/i],
    ["FPI registration", /registration|onboarding/i],
    ["Settlement", /settle|netting/i],
    ["Derivatives", /derivativ|etcd|p-?notes?\b/i],
    ["Custodians", /custodian/i],
    ["Foreign direct investment", /\bfdi\b|foreign direct|press note/i],
    ["FATCA and CRS", /fatca|\bcrs\b/i],
  ];
  const OTHER = "Rules for foreign investors";
  const topicOf = (t) => (TOPICS.find((x) => x[1].test(t)) || [OTHER])[0];
  const DAY = 864e5, at = (d) => +new Date(String(d).slice(0, 10)), docDay = (e) => String(e.issued_on || e.published_at || "").slice(0, 10);
  const isPaper = (e) => e.doc_type === "consultation paper";

  // news: rows of rule_news. rules: the official documents the page already holds. Returns cards, newest first.
  function build(news, rules, now) {
    const cards = [], newest = (a, b) => String(b.published_at).localeCompare(String(a.published_at));
    const sameReg = (a, b) => a === b || a === "Government" || b === "Government";   // headlines often say "Govt" for the tax department or DPIIT
    // Subjects first; a headline that names no subject then joins a card of the same regulator from the same days.
    const rows = [...news].sort(newest).map((n) => ({ n, topic: topicOf(n.title) }));
    [...rows.filter((x) => x.topic !== OTHER), ...rows.filter((x) => x.topic === OTHER)].forEach(({ n, topic }) => {
      const g = topic === OTHER ? cards.find((c) => c.reg === n.regulator && c.news.some((m) => Math.abs(at(m.published_at) - at(n.published_at)) <= 4 * DAY))
        : cards.find((c) => sameReg(c.reg, n.regulator) && c.topic === topic && at(c.from) - at(n.published_at) <= 21 * DAY);
      if (g) { g.news.push(n); if (n.published_at < g.from) g.from = n.published_at; if (g.reg === "Government") g.reg = n.regulator; } else cards.push({ reg: n.regulator, topic, news: [n], from: n.published_at, day: n.published_at.slice(0, 10) });
    });
    rules.filter((e) => isPaper(e) && now - at(docDay(e)) < 365 * DAY).forEach((e) => {
      const topic = topicOf(e.title), g = cards.find((c) => c.reg === e.regulator && c.topic === topic && topic !== OTHER && at(c.day) >= at(docDay(e)) - DAY);
      if (g) g.paper = g.paper || e; else cards.push({ reg: e.regulator, topic, news: [], paper: e, from: docDay(e), day: docDay(e) });
    });
    [...cards].forEach((c) => {
      // An official document on the same subject, issued after the proposal or up to a month before the first report, probably carries the change.
      const since = c.paper ? at(docDay(c.paper)) : at(c.from) - 30 * DAY;
      c.done = c.topic === OTHER ? null : rules.filter((e) => !isPaper(e) && sameReg(c.reg, e.regulator) && docDay(e) && at(docDay(e)) >= since && topicOf(e.title) === c.topic).sort((a, b) => docDay(b).localeCompare(docDay(a)))[0] || null;
      // A proposal reported after that document is a new one: it gets its own card.
      const later = c.done ? c.news.filter((n) => n.stage === "proposed" && at(n.published_at) > at(docDay(c.done)) + 3 * DAY) : [];
      if (later.length) { cards.push({ reg: c.reg, topic: c.topic, news: later, day: later[0].published_at.slice(0, 10), stage: "proposed" }); c.news = c.news.filter((n) => !later.includes(n)); }
      c.stage = c.done ? "done" : c.news.some((n) => n.stage === "announced") ? "announced" : "proposed";
    });
    return cards.filter((c) => (c.news.length || c.paper) && (c.stage !== "done" || now - at(c.day) < 30 * DAY)).sort((a, b) => (a.stage === "done") - (b.stage === "done") || b.day.localeCompare(a.day));
  }

  const LABEL = { proposed: ["Proposed", "Not a rule yet.", "draft"], announced: ["Announced", "No official text found yet.", "coming"], done: ["Official text found", "Check that it covers this change.", "on"] };
  function card(c) {
    const { row, out, cleanTitle } = ictRules, lead = c.news.find((n) => n.stage === c.stage) || c.news[0], more = c.news.filter((n) => n !== lead).sort((a, b) => b.published_at.localeCompare(a.published_at)), L = LABEL[c.stage], from = lead ? `${lead.source_name || "News"}, media report` : "Regulator's own paper";
    return row({ cls: "ah", id: `${c.reg}|${c.topic}|${c.stage}`, tone: L[2], pill: L[0], top: [esc(c.reg), esc(toDMY(c.day))], head: lead ? lead.title : cleanTitle(c.paper.title), foot: `${esc(c.topic)} · ${esc(from)}${more.length ? ` and ${more.length} more` : ""}`,
      body: `<p>${L[1]}</p><p>${lead ? out(lead.url, `Read the report: ${lead.source_name || "News"} ↗`) : out(c.paper.url, "Official document ↗")}</p>
      ${c.paper && lead ? `<p>Official proposal: ${out(c.paper.url, `consultation paper, ${toDMY(docDay(c.paper))}`)}</p>` : ""}
      ${c.done ? `<p>Official document: ${out(c.done.url, `${c.done.title.slice(0, 90)}, ${toDMY(docDay(c.done))}`)}</p>` : ""}
      ${more.length ? `<p>${more.length} more report${more.length === 1 ? "" : "s"}${more.length > 40 ? ", newest 40 shown" : ""}:</p><ul>${more.slice(0, 40).map((n) => `<li>${out(n.url, n.title)} <span>${esc(n.source_name || "")}, ${esc(toDMY(n.published_at.slice(0, 10)))}</span></li>`).join("")}</ul>` : ""}` });
  }
  let news = null, all = false;
  async function draw() {
    const box = $("ahead"); if (!box || !state.eventsLoaded) return;
    let failed = false; const few = innerWidth < 700 ? 3 : 6;
    try { news = news || await api("rule_news?select=*&order=published_at.desc&limit=300"); } catch (e) { console.error(e); failed = true; }
    const cards = build(news || [], state.events.filter((e) => e.event_type === "regulation"), Date.now()), show = all ? cards : cards.slice(0, few);
    box.innerHTML = `<div class="ah-top"><h3>Rules on the way</h3><p class="sub">Changes for foreign investors and custodians that are proposed or announced, but may not be in an official rule yet. Media reports are found automatically and not checked by hand.</p></div>
      ${failed ? `<p class="sub">The news reports did not load. Only official proposals are shown.</p>` : ""}
      ${show.length ? `<div class="ah-g">${show.map(card).join("")}</div>` : `<p class="sub">Nothing proposed or announced in the last few months.</p>`}
      ${cards.length > few ? `<button type="button" class="reset" id="ah-more" aria-expanded="${all}">${all ? "Show fewer" : `Show all ${cards.length}`}</button>` : ""}`;
    if ($("ah-more")) $("ah-more").onclick = () => { all = !all; draw(); };
  }
  return { draw, build };
})();
