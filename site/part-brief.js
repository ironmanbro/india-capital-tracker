/* Meeting brief on investor profiles, and its review queue on the Sources tab.
   Part of the main page, loaded the first time it is needed. Shares the main page's helpers. */
// ---------- Meeting brief: one card at the top of every investor profile ----------
const mb = { enr: null, facts: null };
const MB_ITEMS = ["Background", "FPI registry", "Fund size", "Key people", "Deal history", "Cheque size", "Website"];
async function mbEnrich() {
  if (!mb.enr) { try { mb.enr = new Map((await api("investor_enrichment?select=*&limit=2000")).map((r) => [invKey(r.holder), r])); } catch { mb.enr = new Map(); } }
  if (!mb.facts) { try { mb.facts = new Map((await api("investor_facts?select=*&limit=5000")).map((r) => [r.holder_key, r])); } catch { mb.facts = new Map(); } }
  return mb.enr;
}
function mbEvents(key) {
  try { ensureNet(); const nd = net.g.nodes.get(key); if (nd) return [...nd.stories]; } catch {}
  return (state.events || []).filter((e) => {
    const ps = e.parties?.length ? e.parties : e.investor ? [{ name: e.investor }] : [];
    return ps.some((p) => invKey((p.name || "").trim()) === key) || (e.target && invKey(e.target.trim()) === key);
  });
}
function mbStats(list, key) {
  const now = Date.now(), yr = 365 * 864e5, o = { buy: [], sell: [], target: 0, usd: [], sectors: {}, co: new Map(), r12: 0, p12: 0 };
  list.forEach((e) => {
    const ps = e.parties?.length ? e.parties : e.investor ? [{ name: e.investor, role: "investor" }] : [];
    const tname = e.target || ps.find((p) => p.role === "target")?.name;
    if (tname && invKey(tname.trim()) === key) { o.target++; return; }
    const me = ps.find((p) => invKey((p.name || "").trim()) === key), sold = me?.role === "seller";
    (sold ? o.sell : o.buy).push(e);
    ps.forEach((p) => { const k = invKey((p.name || "").trim()); if (k && k !== key && p.role !== "target") { const c = o.co.get(k) || { name: p.name, n: 0 }; c.n++; o.co.set(k, c); } });
    if (sold) return;
    const age = now - new Date(e.published_at || e.fetched_at).getTime();
    if (age < yr) o.r12++; else if (age < 2 * yr) o.p12++;
    const sc = sectorOf(e); if (sc !== "Other") o.sectors[sc] = (o.sectors[sc] || 0) + 1;
    const a = amountCr(e);
    if (a && a.usd > 0 && ps.filter((x) => x.role !== "target" && x.role !== "seller").length === 1) o.usd.push(a.usd);
  });
  o.usd.sort((a, b) => a - b);
  return o;
}
const mbWhen = (e) => e.published_at || e.fetched_at;
const mbNoteFields = [["contact_name", "Contact name"], ["contact_role", "Their role"], ["email", "Email"], ["phone", "Phone"], ["last_meeting", "Last meeting", "date"], ["intro_path", "Who can introduce you"], ["next_step", "Next step"], ["notes", "Notes", "area"]];

function mbBuild(key, name, kind, enr, note, fa) {
  const ev = mbEvents(key), st = mbStats(ev, key), X = xt.last || {};
  const prof = state.profiles?.get(key), reg = state.registry?.get(key);
  const med = st.usd.length ? st.usd[Math.floor(st.usd.length / 2)] : null;
  const sectors = Object.entries(st.sectors).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const moves = [...st.buy, ...st.sell].sort((a, b) => new Date(mbWhen(b)) - new Date(mbWhen(a))).slice(0, 3);
  const co = [...st.co.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5);
  const n = gNorm(name), mention = (arr, f) => n.length < 4 ? 0 : (arr || []).filter((r) => gNorm(f(r)).includes(n)).length;
  const sebi = ["takeovers", "public_issues", "enforcement_orders"].reduce((a, k) => a + mention(xtSebi(X, k), (r) => r.title), 0);
  const news = mention(xtNews(X), (r) => r.title);
  const recentExit = st.sell.find((e) => Date.now() - new Date(mbWhen(e)) < 90 * 864e5);
  const fundM = fa?.fund_size_usd_m ?? (enr?.total_assets_usd ? enr.total_assets_usd / 1e6 : null), na = new Set(fa?.not_applicable || []);
  const people = fa?.key_people ? fa.key_people.split(/[;\n]+/).map((x) => x.trim()).filter(Boolean) : [enr?.ceo && `${enr.ceo} (CEO)`, enr?.chair && `${enr.chair} (chair)`, ...(enr?.founders || []).slice(0, 3).map((f) => `${f} (founder)`)].filter(Boolean);
  const facts = [["Type", prof?.description || reg?.sub_category], ["Based in", [prof?.headquarters || enr?.headquarters, prof?.country || (reg?.country ? countryName(reg.country) : "")].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(", ")],
    ["Fund size", fundM ? { h: usdBr(fundM) } : ""], ["Employees", enr?.employees ? nfmt(enr.employees) : ""], ["Key people", people.join(" · ")],
    ["About", fa?.background], ["Owner or parent", prof?.owner || prof?.parent], ["FPI registration", reg ? `${reg.reg_no}${reg.category ? ` · Category ${reg.category}` : ""}${reg.status && reg.status !== "Registered" ? ` · ${reg.status}` : ""}` : ""],
    ["Website", (fa?.website || prof?.website) && /^https?:\/\//.test(fa?.website || prof?.website) ? { h: `<a href="${safeUrl(fa?.website || prof.website)}" target="_blank" rel="noopener">${esc((fa?.website || prof.website).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a>` } : ""]];
  const pts = [];
  if (st.buy.length) pts.push(`${st.r12} investment${st.r12 === 1 ? "" : "s"} in the last 12 months${st.p12 ? ` against ${st.p12} the year before, so ${st.r12 > st.p12 ? "pace is rising" : st.r12 < st.p12 ? "pace has slowed" : "pace is steady"}` : ""}.`);
  if (sectors.length) pts.push(`Most active in ${sectors.map(([s, c]) => `${s} (${c})`).join(", ")}.`);
  if (med) pts.push(`Typical disclosed cheque about ${fmtUsd(med)}${st.usd.length > 2 ? `, from ${fmtUsd(st.usd[0])} to ${fmtUsd(st.usd[st.usd.length - 1])}` : ""}.`);
  if (co.length) pts.push(`Often invests alongside ${co.slice(0, 3).map(([, c]) => c.name).join(", ")}: ask about shared deals.`);
  if (moves[0]) pts.push(`Latest move: ${moves[0].title}.`);
  if (!pts.length) pts.push("No deals found in the stories yet, so lead with open questions about their India plans.");
  const watch = [recentExit && `Sold or exited something in the last 90 days: ${recentExit.title}.`, sebi && `${sebi} SEBI filing${sebi === 1 ? "" : "s"} name them.`, reg?.status && reg.status !== "Registered" && `FPI status is "${reg.status}".`].filter(Boolean);
  const has = (v) => !!v;
  const cov = [["Background", 15, has(prof?.description || prof?.summary || reg || fa?.background)], ["FPI registry", 10, has(reg)], ["Fund size", 10, has(fundM)], ["Key people", 15, people.length > 0 || has(note?.contact_name)],
    ["Deal history", 20, ev.length >= 3], ["Cheque size", 10, st.usd.length > 0], ["Website", 5, has(fa?.website || prof?.website)], ["Your notes", 15, has(note?.notes || note?.next_step)]].map(([l, w, ok]) => [l, w, ok || na.has(l)]);
  const pct = cov.reduce((a, [, w, ok]) => a + (ok ? w : 0), 0), missing = cov.filter(([, , ok]) => !ok).map(([l]) => l);
  const ownerForm = auth.admin ? `<details class="mbown"><summary>Edit shared facts (owner)</summary><form class="mbform" id="mb-facts">
    <label>Fund size (US$ million)<input name="fund_size_usd_m" type="number" min="0" step="any" value="${esc(fa?.fund_size_usd_m ?? "")}"></label>
    <label>Website<input name="website" type="url" maxlength="300" placeholder="https://" value="${esc(fa?.website || "")}"></label>
    <label class="wide">Key people (separate with ;)<input name="key_people" maxlength="1000" value="${esc(fa?.key_people || "")}"></label>
    <label class="wide">Background<textarea name="background" rows="3" maxlength="2000">${esc(fa?.background || "")}</textarea></label>
    <div class="wide"><span class="sub">Not applicable to this investor (counts as complete):</span> ${[...MB_ITEMS, "Your notes"].map((l) => `<label class="mbck"><input type="checkbox" name="na" value="${l}"${na.has(l) ? " checked" : ""}> ${l}</label>`).join("")}</div>
    <div class="wide mbact"><button class="reset" type="submit">Save shared facts</button><span class="sub" id="mb-fmsg">Visible to everyone who opens this profile.</span></div></form></details>` : "";
  const text = [`${name}`, ...facts.filter(([, v]) => v).map(([k, v]) => `${k}: ${v.h !== undefined ? v.h.replace(/<[^>]+>/g, "") : v}`), "", ...pts.map((p) => `- ${p}`), ...(watch.length ? ["", ...watch.map((p) => `! ${p}`)] : []),
    ...(note ? ["", ...mbNoteFields.filter(([f]) => note[f]).map(([f, l]) => `${l}: ${note[f]}`)] : [])].join("\n");
  const li = (a) => a.map((x) => `<li>${x}</li>`).join("");
  const form = auth.session ? `<form class="mbform" id="mb-form">${mbNoteFields.map(([f, l, t]) => t === "area"
    ? `<label class="wide">${l}<textarea name="${f}" rows="4" maxlength="8000">${esc(note?.[f] || "")}</textarea></label>`
    : `<label>${l}<input name="${f}" type="${t || "text"}" maxlength="200" value="${esc(note?.[f] || "")}"></label>`).join("")}
    <div class="wide mbact"><button class="reset" type="submit">Save notes</button><span class="sub" id="mb-msg">Private: only you can see these.</span></div></form>` : `<p class="note">Sign in to keep private notes and contacts for this investor.</p>`;
  const html = `<div class="fcard mb"><div class="fhead"><div><h3>Meeting brief</h3><div class="sub">Everything on one screen before you meet ${esc(name)}</div></div>
      <div style="display:flex;gap:8px"><button class="reset" id="mb-copy" type="button">Copy brief</button></div></div>
    ${eFacts(facts)}
    ${ownerForm}
    <div class="mbcols"><div><h4>Talking points</h4><ul>${li(pts.map(esc))}</ul></div>
      <div><h4>Last moves</h4><ul>${li(moves.map((e) => `<a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a> <span class="sub">${esc(dmy(mbWhen(e)))}</span>`)) || ""}${moves.length ? "" : `<li class="sub">None found</li>`}</ul>
        ${co.length ? `<h4>Often alongside</h4><ul>${li(co.map(([k, c]) => `<a href="#firm/${encodeURIComponent(k)}">${esc(c.name)}</a> <span class="sub">${c.n} deal${c.n === 1 ? "" : "s"}</span>`))}</ul>` : ""}
        ${watch.length ? `<h4>Watch-outs</h4><ul>${li(watch.map(esc))}</ul>` : ""}${news ? `<p class="sub">${news} recent news mention${news === 1 ? "" : "s"}. See In the news below.</p>` : ""}</div></div>
    <h4 style="margin-top:14px">Your contact and notes</h4>${form}</div>`;
  return { html, text, pct, missing, deals: ev.length };
}

// Owner tools on the Sources tab: which investors to research first, and a CSV import for shared facts.
const csvRows = (text) => { const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cell += c; }
  row.push(cell); if (row.some((x) => x.trim())) rows.push(row); return rows; };
async function mbQueue() {
  const el = $("mb-queue");
  if (!el || !auth.admin) return;
  const enr = await mbEnrich(); await loadExtra();
  let list = [];
  try { ensureNet(); list = [...net.g.nodes.values()].filter((n) => n.stories?.size >= 2); } catch {}
  const rows = list.map((n) => { const b = mbBuild(n.key, n.name, "firm", enr.get(n.key), null, mb.facts?.get(n.key)); return { n, ...b }; })
    .filter((r) => r.missing.filter((m) => m !== "Your notes").length).sort((a, b) => b.deals - a.deals || a.pct - b.pct).slice(0, 40);
  el.innerHTML = `<h2 class="fsec">Profiles to complete</h2><p class="note">The most active investors with gaps, most deals first. Open one and use "Edit shared facts", or import many at once below. "Your notes" is private to each user and left out here.</p>` +
    mkTable(["Investor", "Deals", "Complete", "Still missing"], rows.map((r) => [{ h: `<a href="#firm/${encodeURIComponent(r.n.key)}">${esc(r.n.name)}</a>` }, r.deals, `${r.pct}%`, r.missing.filter((m) => m !== "Your notes").join(", ")]), 1) +
    `<h2 class="fsec">Import shared facts (CSV)</h2><p class="note">Columns: name, fund_size_usd_m, key_people, website, background, not_applicable (items separated with ;, for example <code>FPI registry;Fund size</code>). Blank cells leave the existing value alone.</p>
    <input type="file" id="mb-csv" accept=".csv,text/csv"> <button class="reset" id="mb-csv-tpl" type="button">Download template</button> <span class="sub" id="mb-csv-msg"></span>`;
  $("mb-csv-tpl").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["name,fund_size_usd_m,key_people,website,background,not_applicable\n" + rows.slice(0, 20).map((r) => `"${r.n.name.replace(/"/g, '""')}",,,,,`).join("\n") + "\n"], { type: "text/csv" })); a.download = "investor-facts-template.csv"; a.click(); URL.revokeObjectURL(a.href); };
  $("mb-csv").onchange = async (ev) => {
    const f = ev.target.files[0], msg = $("mb-csv-msg");
    if (!f) return;
    const [head, ...body] = csvRows(await f.text()), col = (n) => head.findIndex((h) => h.trim().toLowerCase() === n), ix = ["name", "fund_size_usd_m", "key_people", "website", "background", "not_applicable"].map(col);
    if (ix[0] < 0) { msg.textContent = "The file needs a name column."; return; }
    const out = [], bad = [];
    body.forEach((r, i) => {
      const g = (j) => (j >= 0 ? (r[j] || "").trim() : ""), key = invKey(g(ix[0]));
      if (!key) return;
      const prev = mb.facts?.get(key) || {}, size = g(ix[1]), site = g(ix[3]), na = g(ix[5]).split(";").map((x) => x.trim()).filter((x) => MB_ITEMS.includes(x) || x === "Your notes");
      if (size && (isNaN(+size) || +size < 0)) return bad.push(`row ${i + 2}: fund size`);
      if (site && !/^https?:\/\//i.test(site)) return bad.push(`row ${i + 2}: website`);
      out.push({ holder_key: key, fund_size_usd_m: size ? +size : prev.fund_size_usd_m ?? null, key_people: g(ix[2]) || prev.key_people || null, website: site || prev.website || null,
        background: g(ix[4]) || prev.background || null, not_applicable: na.length ? na : prev.not_applicable || [], updated_at: new Date().toISOString() });
    });
    msg.textContent = "Importing…";
    try {
      for (let i = 0; i < out.length; i += 200) await authRest("investor_facts?on_conflict=holder_key", { method: "POST", body: out.slice(i, i + 200), headers: { Prefer: "resolution=merge-duplicates,return=minimal" } });
      out.forEach((r) => mb.facts.set(r.holder_key, r));
      msg.textContent = `Imported ${out.length} investors${bad.length ? `; skipped ${bad.length} (${bad.slice(0, 3).join(", ")})` : ""}.`;
      mbQueue();
    } catch (e) { msg.textContent = `Could not import: ${e.message}`; }
  };
}

async function mbMount(key, name, kind) {
  const box = $("mb");
  if (!box) return;
  const [enr, X] = await Promise.all([mbEnrich(), loadExtra()]);
  xt.last = X;
  let note = null;
  if (auth.session) { try { note = (await authRest(`investor_notes?select=*&holder_key=eq.${encodeURIComponent(key)}&limit=1`))?.[0] || null; } catch {} }
  if ($("mb") !== box) return; // the page changed while loading
  const fa = mb.facts?.get(key), brief = mbBuild(key, name, kind, enr.get(key), note, fa);
  box.innerHTML = brief.html;
  const copy = $("mb-copy");
  copy.onclick = async () => { try { await navigator.clipboard.writeText(brief.text); copy.textContent = "Copied"; } catch { copy.textContent = "Could not copy"; } setTimeout(() => copy.textContent = "Copy brief", 2000); };
  const ff = $("mb-facts");
  if (ff) ff.onsubmit = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ff), num = fd.get("fund_size_usd_m");
    const row = { holder_key: key, fund_size_usd_m: num === "" ? null : +num, key_people: String(fd.get("key_people")).trim() || null, website: String(fd.get("website")).trim() || null,
      background: String(fd.get("background")).trim() || null, not_applicable: fd.getAll("na"), updated_at: new Date().toISOString() };
    $("mb-fmsg").textContent = "Saving…";
    try { await authRest("investor_facts?on_conflict=holder_key", { method: "POST", body: row, headers: { Prefer: "resolution=merge-duplicates,return=minimal" } }); mb.facts.set(key, row); mbMount(key, name, kind); }
    catch (e) { $("mb-fmsg").textContent = `Could not save: ${e.message}`; }
  };
  const form = $("mb-form");
  if (form) form.onsubmit = async (ev) => {
    ev.preventDefault();
    const row = { holder_key: key, updated_at: new Date().toISOString() };
    new FormData(form).forEach((v, k) => { row[k] = String(v).trim() || null; });
    $("mb-msg").textContent = "Saving…";
    try { await authRest("investor_notes?on_conflict=user_id,holder_key", { method: "POST", body: row, headers: { Prefer: "resolution=merge-duplicates,return=minimal" } }); $("mb-msg").textContent = "Saved."; track("open", "notes", name.slice(0, 100)); }
    catch (e) { $("mb-msg").textContent = `Could not save: ${e.message}`; }
  };
}
