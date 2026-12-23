/* Rules on the way: changes a regulator has proposed or announced that are not in an official rule yet.
   Two sources, always labelled: the regulator's own consultation papers, and news headlines (view rule_news, unreviewed).
   Headlines about the same regulator and subject are shown as one card. Loaded only when the Regulation page is opened. */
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

  const LABEL = { proposed: ["Proposed", "Not a rule yet."], announced: ["Announced", "No official text found yet."], done: ["Official text found", "Check that it covers this change."] };
  const out = (u, t) => `<a href="${safeUrl(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
  function card(c) {
    const lead = c.news.find((n) => n.stage === c.stage) || c.news[0], more = c.news.filter((n) => n !== lead).sort((a, b) => b.published_at.localeCompare(a.published_at)), L = LABEL[c.stage];
    return `<article class="ah ah-${c.stage}"><div class="ah-h"><span class="ah-st">${L[0]}</span><span>${esc(c.reg)} · ${esc(toDMY(c.day))}</span></div>
      <h4>${esc(c.topic)}</h4>
      <p class="ah-t">${lead ? out(lead.url, lead.title) : out(c.paper.url, c.paper.title.replace(/\.? ?Click here to provide your comments\.?$/i, ""))}</p>
      <p class="sub">${lead ? `${esc(lead.source_name || "News")}, media report. ` : "Regulator's own paper. "}${L[1]}</p>
      ${c.paper && lead ? `<p class="sub">Official proposal: ${out(c.paper.url, `consultation paper, ${toDMY(docDay(c.paper))}`)}</p>` : ""}
      ${c.done ? `<p class="sub">Official document: ${out(c.done.url, `${c.done.title.slice(0, 90)}, ${toDMY(docDay(c.done))}`)}</p>` : ""}
      ${more.length ? `<details><summary>${more.length} more report${more.length === 1 ? "" : "s"}</summary><ul>${more.slice(0, 40).map((n) => `<li>${out(n.url, n.title)} <span class="sub">${esc(n.source_name || "")}, ${esc(toDMY(n.published_at.slice(0, 10)))}</span></li>`).join("")}</ul></details>` : ""}</article>`;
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
