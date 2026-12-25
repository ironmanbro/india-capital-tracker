const SUPABASE_URL = "https://urpphqybqmxlwhjghsmf.supabase.co";
const KEY = "sb_publishable_zSo8W_FfT_fZEcfMWoumOw_Yv9mmVWB";

const TYPES = {
  entry:       "Investment into India",
  exit:        "Sale or exit",
  fund_launch: "Fund launch",
  relocation:  "Jurisdiction move",
  outbound:    "Indian investment abroad",
  regulation:  "Regulation",
};
// How far a deal had got when it was last reported. Totals count only agreed or completed deals.
const STAGES = { completed: ["Completed", "#10B981"], agreed: ["Agreed", "#3B82F6"], talks: ["In talks", "#F59E0B"], plan: ["Plan or pledge", "#9aa4b2"] };
const FIRM = new Set(["agreed", "completed"]);
// Two mistakes in how some headlines were read, put right once here so every total agrees: a firm still "eyeing" a deal has not agreed it,
// and a firm named as the seller is not also an investor in that deal.
const TENTATIVE = /\b(eyes|eyeing|mulls?|weighs?|explor(es|ing)|consider(s|ing)|in talks|final leg|up for sale|may (buy|sell|invest|acquire|change))\b/i;
function tidyStory(e, same = (a, b) => a === b) {
  if (e.deal_stage === "agreed" && TENTATIVE.test(e.title || "") && !/\bto (invest|buy|acquire)\b/i.test(e.title)) e.deal_stage = "talks";
  const me = (e.parties || []).find((p) => e.investor && same(p.name || "", e.investor));
  if (me?.role === "seller" && e.event_types.includes("exit") && e.event_types.includes("entry")) { e.event_types = e.event_types.filter((t) => t !== "entry"); if (e.event_type === "entry") e.event_type = "exit"; }
  return e;
}
// Stake, round and adviser of a news deal, read from the words of its own headline and summary; anything not stated stays empty.
// The summary is read first: a headline often covers two companies, so the sentence with the figure must also name this deal's company.
const STAKE_RE = new RegExp(String.raw`\b(?:s(?:ell|ells|old|elling)|b(?:uy|uys|ought|uying)|acquir(?:e|es|ed|ing)|acquisition of|pick(?:s|ed|ing)? up|t(?:ake|akes|aking|ook)|offload(?:s|ed|ing)?|divest(?:s|ed|ing)?|for)\s+(?:(?:its|their|the|an?|entire|remaining|further|additional|another|minority|majority)\s+)*((?:up ?to|about|around|nearly|almost|over|more than)\s+)?(?:an? )?(\d{1,3}(?:\.\d+)?)\s?(?:%|per ?cent\b|pc\b)(?=\s+(?:of\b|in\b|(?:[\w.'’&-]+ ){0,3}(?:stake|equity|shareholding|holding|unitholding|interest)))(?!\s+(?:stake\s+)?(?:in|of) the issue)`, "i");
const ROUND_RE = /\b(pre-series [a-k]|series [a-k]\d?|pre-seed|seed(?= (?:round|funding|fundraise|capital|stage)))\b/i;
const ADVISER_RE = /^(.{3,60}?) (?:advised|advises|assisted|assists|acts for|acted for) /i;
function dealTerms(e) {
  if (!/entry|exit/.test(e.event_type || "") || srcOf(e)[1] !== "news") return {};
  const key = (String(e.target || "").toLowerCase().match(/[a-z0-9]{3,}/g) || []).find((w) => !/^(the|india|indian|new)$/.test(w)), text = `${e.title || ""}. ${e.summary || ""}`;
  // "...99% stake in Another Co" is not a stake in this deal's company, and a story about two companies does not say whose figure it is.
  const own = (t) => { const x = STAKE_RE.exec(t), after = x && t.slice(x.index + x[0].length).toLowerCase(); return x && t.toLowerCase().includes(key) && !(/^\s+(?:stake\s+)?in\s/.test(after) && !after.includes(key)); };
  const part = key && !/;| and /.test(e.target) && [e.summary, e.title].flatMap((t) => String(t || "").split(/;\s|\.\s/)).find(own), m = part && STAKE_RE.exec(part), r = ROUND_RE.exec(text), a = ADVISER_RE.exec(e.title || "");
  return { stake: m && +m[2] > 0 && +m[2] <= 100 ? `${m[1] ? m[1].toLowerCase().trim().replace("upto", "up to") + " " : ""}${+m[2]}%` : "", round: r ? r[1].toLowerCase().replace(/\b[a-k]\d?$/, (x) => x.toUpperCase()).replace(/^./, (x) => x.toUpperCase()).replace("-series", "-Series") : "", adviser: a ? a[1] : "" };
}
const termsOf = (e) => { const t = dealTerms(e); return [t.stake && `Stake ${t.stake}`, t.round, t.adviser && `Adviser: ${t.adviser}`].filter(Boolean); };
const termsTag = (e) => termsOf(e).map((x) => `<span class="tg" title="As stated in the news report">${esc(x)}</span>`).join("");
const stageTag = (e) => STAGES[e.deal_stage] ? `<span class="stg" style="--sc:${STAGES[e.deal_stage][1]}" title="Deal stage as last reported">${STAGES[e.deal_stage][0]}</span>` : "";
// A sale by a company's own holding vehicle (same name as the company, or flagged as promoter) is a promoter selling down, not a foreign investor leaving.
const GENERIC_WORD = /^(THE|INDIA|INDIAN|PRIVATE|LIMITED|LTD|PVT|HOLDINGS?|INVESTMENTS?|CAPITAL|FUND|GROUP|GLOBAL|ASIA|INTERNATIONAL)$/;
const nameWords = (n) => String(n || "").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !GENERIC_WORD.test(w));
const isPromoterSale = (e) => {
  if (e.event_type !== "exit" || !/^(nse|bse)_/.test(e.source || "")) return false;
  if (/promoter/i.test(e.raw?.remarks || "")) return true;
  const t = nameWords(e.target), c = new Set(nameWords(e.investor));
  return t.length > 0 && t.every((w) => c.has(w)); // every distinctive word of the company's name is in the seller's name
};
const promTag = (e) => isPromoterSale(e) ? `<span class="stg prom" title="Possible promoter sale: the seller's name matches the company, so this is likely the owner selling down, not a foreign investor leaving. Judged from the name, so it can be wrong.">Possible promoter</span>` : "";
const presTag = (e) => e.flow_kind === "presence" ? `<span class="stg pres" title="A company setting up, expanding or closing its own operations, not an investment in an Indian business">Business presence</span>` : "";
const KPI_GROUPS = [
  { label: "All stories", types: [] },
  { label: "Investments into India", types: ["entry"] },
  { label: "Sales and exits", types: ["exit"] },
  // Both are rare, so they share a box: offshore/GIFT City fund launches and funds moving jurisdiction.
  { label: "Fund launches & moves", types: ["fund_launch", "relocation"] },
  { label: "Indian investment abroad", types: ["outbound"] },
];

// One-line summary for a folded section: the first sentence, or whole words ending in "…". Never cut in the middle of a word.
function accSub(text) {
  const t = String(text).replace(/\s+/g, " ").trim(); if (t.length <= 120) return t;
  const first = /^.{20,120}?[.!?](?=\s|$)/.exec(t); if (first) return first[0];
  return t.slice(0, 117).replace(/\s+\S*$/, "").replace(/[,;:(\s]+$/, "") + "…";
}
document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("#d-more")) document.body.classList.add("home-more"); });
const state = { events: [], types: new Set(), tab: "overview" };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Links built from stored data open only if they are web addresses (never javascript: or data:).
const safeUrl = (u) => /^https?:\/\//i.test(String(u ?? "").trim()) ? esc(String(u).trim()) : "#";
const color = (t) => `var(--${TYPES[t] ? t : "other"})`;

function store(k, v) { try { v === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} }
function load(k) { try { return localStorage.getItem(k); } catch { return null; } }
// A thin bar at the top of the page shows while any data request is in flight.
const busy = { n: 0, set(d) { this.n = Math.max(0, this.n + d); document.documentElement.classList.toggle("busy", this.n > 0); $("busybar")?.setAttribute("aria-hidden", this.n ? "false" : "true"); } };
async function api(path, opts = {}) {
  busy.set(1);
  try { return await apiRaw(path, opts); } finally { busy.set(-1); }
}
// Public reads go through our own edge cache first (Cloudflare, same origin); if it is unavailable the database is asked directly.
// A 5xx is one failed question, usually a busy database: only that one is asked again, and the rest keep using the cache.
let edgeOk = true;
async function apiRaw(path, opts = {}) {
  const init = { ...opts, headers: { apikey: KEY, "Content-Type": "application/json", ...(opts.headers || {}) } };
  let res;
  if (edgeOk && !init.headers.Authorization) {
    try { res = await fetch(`/sbz/rest/v1/${path}`, init); if (res.status === 404) edgeOk = false; if (res.status === 404 || res.status >= 500) res = null; } catch { res = null; edgeOk = false; }
  }
  if (!res) res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, init);
  if (!res.ok) { const err = new Error((await res.json().catch(() => ({}))).message || res.statusText); err.status = res.status; throw err; }
  return res.status === 204 ? null : res.json();
}

// e.g. "26 Oct 2026, 1:15 am"
const REVIEW_LATE = 26 * 36e5;   // the news review runs daily; past this the site says it is late
const dealLine = (e) => e.investor && e.target ? (e.event_type === "exit" ? `${e.investor} sold ${e.target}` : `${e.investor} → ${e.target}`) : e.title;
const istTime = (iso) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });

function ago(iso) {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}
// Every amount is shown as "₹X cr (~$Y)". Rupee amounts keep the reported figure; others convert from US$.
const CR_UNIT = { "lakh crore": 1e5, "lakh cr": 1e5, "crore": 1, "crores": 1, "cr": 1, "billion": 100, "bn": 100, "million": 0.1, "mn": 0.1, "lakh": 0.01 };
// The rupee rate is FBIL's published USD/INR reference rate (the rate Indian banks, custodians and auditors use). It is used while it is
// under 3 days old. FBIL's public feed runs about a week behind, so the ECB reference rate (Frankfurter, current to the previous working day) is normally
// the one in use for today's figures; the footer says which one and gives FBIL's latest for comparison.
const fbilAt = { day: null, t: 0 };   // asked thousands of times per drawing, so the date is read once
function fbilFresh() { if (!CCY_R.day) return false; if (fbilAt.day !== CCY_R.day) { fbilAt.day = CCY_R.day; fbilAt.t = +new Date(CCY_R.day + "T00:00:00Z"); } return CCY_R.usdinr > 60 && CCY_R.usdinr < 140 && Date.now() - fbilAt.t < 3 * 864e5; }
const flowRate = { src: null, r: 0 };
function usdInr() {
  if (fbilFresh()) return CCY_R.usdinr;
  if (window.__fx > 60 && window.__fx < 140) return window.__fx; // ECB reference rate (Frankfurter), once loaded
  try { if (flowRate.src !== flows.daily) { const d = flows.daily.slice().reverse().find((x) => x.usd && Math.abs(x.Total) > 100); flowRate.src = flows.daily; flowRate.r = d ? d.Total * 10 / d.usd : 0; } } catch {}
  return flowRate.r > 60 && flowRate.r < 140 ? flowRate.r : 88;
}
const RUPEES = /(?:rs\.?|₹|inr)\s*([\d,]*\.?\d+)[\s-]*(lakh\s+crore|lakh\s+cr|crores?|cr|billion|bn|million|mn|lakh)?\b/i;
function amountCr(e) {
  // A rupee amount as reported (exchange deals, Indian news) is shown exactly as published; only its US$ figure is converted.
  // Converting the stored US$ back to rupees at today's rate made "₹2,396.4 cr" deals show as "₹2,351 cr".
  // With no amount text, the headline's own rupee figure is used, but only when it is the same amount as the stored US$ (within 10%).
  const stored = +e.amount_usd_m > 0 ? { cr: e.amount_usd_m * usdInr() / 10, usd: +e.amount_usd_m } : null;
  let m = RUPEES.exec(e.amount_text || "");
  if (!m && stored) { const t = RUPEES.exec(e.title || ""), cr = t?.[2] ? parseFloat(t[1].replace(/,/g, "")) * CR_UNIT[t[2].toLowerCase().replace(/\s+/g, " ")] : 0; if (Math.abs(cr / stored.cr - 1) < 0.1) m = t; }
  if (m) {
    const n = parseFloat(m[1].replace(/,/g, "")), u = (m[2] || "").toLowerCase().replace(/\s+/g, " ");
    const cr = u ? n * CR_UNIT[u] : n / 1e7;
    return { cr, usd: cr * 10 / usdInr() };
  }
  return stored;
}
const fmtCr = (cr) => cr >= 1e5 ? `₹${+(cr / 1e5).toFixed(1)} lakh cr` : `₹${cr.toLocaleString("en-IN", { maximumFractionDigits: cr >= 100 ? 0 : cr >= 1 ? 1 : 2 })} cr`;
// ---------- Currency: one choice for the whole site, kept on this device ----------
// Amounts are stored in US$ (millions). Every figure is shown in the chosen currency, with a second currency in small brackets:
// the rupee, or US$ when the rupee is chosen. Rates are units per US$: INR from the ECB reference rate, the others from FBIL's daily reference rates.
const CCYS = { USD: ["US dollar", "$"], INR: ["Indian rupee", "₹"], EUR: ["Euro", "€"], GBP: ["Pound", "£"], JPY: ["Yen", "¥"], AED: ["UAE dirham", "AED "] };
let CCY = "INR", CCY_R = {};   // the rupee is the default; a visitor's own choice (kept on their device) wins
try { const c = localStorage.getItem("ict-ccy"); if (CCYS[c]) CCY = c; CCY_R = JSON.parse(localStorage.getItem("ict-ccy-rates2") || "{}") || {}; } catch {}
var URL_CCY = false;   // a link that names a currency wins for this visit, without overwriting the visitor's saved choice
try { const uc = (new URLSearchParams(location.search).get("currency") || "").toUpperCase(); if (CCYS[uc]) { CCY = uc; URL_CCY = true; } } catch {}
const effCcy = () => CCY === "USD" || CCY === "INR" || CCY_R[CCY] > 0 ? CCY : "USD";   // a currency whose rate has not loaded yet shows as US$
function fmtBig(code, m) { return m >= 1e6 ? `${code} ${+(m / 1e6).toFixed(2)} trillion` : m >= 1000 ? `${code} ${+(m / 1000).toFixed(m >= 1e4 ? 1 : 2)} billion` : `${code} ${m >= 10 ? Math.round(m).toLocaleString("en-US") : +m.toFixed(1)} million`; }
const fmtUsd = (u) => { const c = effCcy(); return c === "USD" ? fmtBig("USD", u) : c === "INR" ? fmtCr(u * usdInr() / 10) : fmtBig(c, u * CCY_R[c]); };
const fmtUsdS = (u) => {
  const c = effCcy(), sy = CCYS[c][1];
  if (c === "INR") { const cr = u * usdInr() / 10; return cr >= 1e5 ? `₹${+(cr / 1e5).toFixed(1)}L cr` : `₹${cr >= 100 ? Math.round(cr).toLocaleString("en-IN") : +cr.toFixed(1)} cr`; }
  const m = c === "USD" ? u : u * CCY_R[c];
  return m >= 1e6 ? `${sy}${+(m / 1e6).toFixed(1)}tn` : m >= 1000 ? `${sy}${+(m / 1000).toFixed(1)}bn` : `${sy}${m >= 10 ? Math.round(m) : +m.toFixed(1)}m`;
};
// The second currency for the small brackets (cr = ₹ crore): the rupee, or US$ when the rupee is the main currency.
const fmtAlt = (cr) => effCcy() === "INR" ? fmtBig("USD", cr * 10 / usdInr()) : fmtCr(cr);
async function ccyLoadRates() {
  try {
    const rows = await api(`fx_ref?select=day,ccy,rate&ccy=in.(USD,EUR,GBP,JPY,AED)&day=gte.${dayStr(new Date(Date.now() - 20 * 864e5))}&order=day.desc&limit=100`);
    const by = {}; rows.forEach((r) => { (by[r.day] = by[r.day] || {})[r.ccy] = +r.rate; });
    const day = Object.keys(by).sort().reverse().find((d) => by[d].USD && ["EUR", "GBP", "JPY", "AED"].every((c) => by[d][c]));
    if (!day) return false;
    const u = by[day].USD, r = {}; ["EUR", "GBP", "JPY", "AED"].forEach((c) => { r[c] = u / by[day][c]; });   // units of c per US$
    const before = JSON.stringify([usdInr(), CCY_R[CCY]]);
    CCY_R = { ...r, day, usdinr: u }; try { localStorage.setItem("ict-ccy-rates2", JSON.stringify(CCY_R)); } catch {}
    if (before !== JSON.stringify([usdInr(), CCY_R[CCY]])) { try { render(); } catch {} }
    try { fxNote(); } catch {}
    return true;
  } catch { return false; }
}
const money = (e) => { const a = amountCr(e); return a ? `${fmtUsd(a.usd)} (${fmtAlt(a.cr)})` : e.amount_text || ""; };
// Amounts are US$ first, with the rupee figure (₹ crore or lakh crore) in small brackets. `cr` is ₹ crore.
const usdMOf = (cr) => cr * 10 / usdInr();
const mkUsd = (cr) => cr == null || isNaN(cr) ? "–" : { h: `${cr < 0 ? "−" : ""}${bothH(Math.abs(cr))}` };
const bothT = (cr) => `${fmtUsd(usdMOf(cr))} (${fmtAlt(cr)})`;
const usdBr = (m) => `${fmtUsd(m)} <small class="inr">(${fmtAlt(m * usdInr() / 10)})</small>`;
const bothH = (cr) => `${fmtUsd(usdMOf(cr))} <small class="inr">(${fmtAlt(cr)})</small>`;
const compactN = (v) => Math.abs(v) >= 1e5 ? `${+(v / 1e5).toFixed(1)}L` : Math.abs(v) >= 1000 ? `${+(v / 1000).toFixed(1)}k` : String(Math.round(v));
const usdAxis = (v) => v === 0 ? "0" : `${v < 0 ? "−" : ""}${fmtUsdS(Math.abs(v))}`;

// All stories are loaded once; every filter is applied in the page so the tiles, chips,
// feed and investor list always describe the same set.
const firstDraw = {}; firstDraw.p = new Promise((ok) => { firstDraw.done = ok; });
// Opening straight on Flows: its own figures and the Why box come first. The stories, holdings and extra records (about 1.5 MB, for other tabs)
// wait for them, for at most 6 seconds, or until another tab is opened.
const flowsFirst = { p: null, done() {} };
const loadFx = () => loadFx.p ||= api("feed_records?select=data&dataset=eq.extra&key=eq.fx_usd_inr&limit=1").then((r) => r[0]?.data || []).catch(() => { loadFx.p = null; return []; });
async function refresh() {
  const cols0 = "id,source,source_name,url,title,summary,published_at,fetched_at,event_type,investor,investor_type,investor_country,origin_jurisdiction,target,amount_usd_m,amount_text,priority,classifier,reports,event_types,parties,deal_stage,flow_kind,region,regulator,instruments,doc_type,issued_on,effective_on,reg_doc_url,reg_doc_title";
  // The verification columns come from a database migration; until it is applied the request is repeated without them.
  const colsNew = cols0 + ",reg_status,topics,verified_on,reg_number,supersedes_hint,change_before,change_after,change_quote,change_checked_on";
  let cols = colsNew;
  try {
    // A cold database can answer the first request slowly or time out; try again twice before giving up.
    let events, runs, latest, reviewed;
    const useStories = (rows) => {
      // Older stories carry one category; newer ones can carry several.
      state.events = rows.map((e) => ({ ...e, title: e.source && e.source.startsWith("nse") ? nseTitle(e.title) : tidyTitle(e.title), investor: nameCase(e.investor), target: nameCase(e.target), investor_country: e.investor_country ? countryName(e.investor_country) : e.investor_country,
        event_types: e.event_types?.length ? e.event_types : [e.event_type], parties: (e.parties || []).map(nameCaseParty) }));
      state.events.forEach((e) => tidyStory(e, (a, b) => invKey(a) === invKey(b)));
      fillCountries(state.events);
      state.eventsLoaded = true;
      mergeFirms();
    };
    // The flows charts load alongside the stories instead of after them.
    const flowsReady = loadFlows();
    if (!state.eventsLoaded && !flowsFirst.p && /[?&]tab=flows\b/.test(location.search)) {
      flowsFirst.p = new Promise((ok) => { flowsFirst.done = ok; setTimeout(ok, 6000); });
      loadScript("/why.js").catch(() => {}); loadFx();
    }
    // Drawing uses functions from scripts further down the page, so quick data waits until the whole page has been read.
    const pageRead = document.readyState === "loading" && new Promise((r) => document.addEventListener("DOMContentLoaded", r, { once: true }));
    if (state.tab === "overview") flowsReady.then(() => pageRead).then(() => drawToday(true));   // the opening sentences need no stories
    if (flowsFirst.p && !state.eventsLoaded) {
      // The exchange rate comes with it, so the US$ amounts do not change a moment later.
      Promise.all([loadFx(), flowsReady, pageRead]).then(([fx]) => { const r = fx.slice(-1)[0]?.usd_inr; if (r > 60 && r < 140) window.__fx = r; return renderFlows(); }).catch(console.error).then(flowsFirst.done);
      await flowsFirst.p;
    }
    let complete = false;
    const preview = state.eventsLoaded ? null : async (rows) => {
      await flowsReady; await pageRead;
      if (complete || rows.length < 1000) return;
      useStories(rows.map((e) => ({ ...e, url: `https://www.google.com/search?q=${encodeURIComponent(e.title)}` }))); render(); xtOnce(); firstDraw.done();
      $("updated").textContent = "Loading stories…";
    };
    // The first drawing leaves out the story links: they are two thirds of the download (Google News addresses are very long).
    // They arrive with the full list a moment later; until then a headline opens a search for itself.
    if (preview) { const light = api(`stories?select=${cols.replace(",url,", ",")}&order=published_at.desc.nullslast,id&limit=1000`); light.then(preview).catch(() => {}); await light.catch(() => {}); }
    for (let attempt = 0; ; attempt++) {
      try {
        [events, runs, latest, reviewed] = await Promise.all([
          apiAll(`stories?select=${cols}`, "published_at.desc.nullslast,id").catch((err) => { if (cols === cols0 || err?.status !== 400) throw err; cols = cols0; return apiAll(`stories?select=${cols}`, "published_at.desc.nullslast,id"); }),
          api(`runs?select=*&order=started_at.desc&limit=60`),
          api(`runs_latest?select=source,finished_at`).catch(() => []),
          api(`runs?select=finished_at&source=eq.review&order=finished_at.desc&limit=1`),
        ]);
        break;
      } catch (err) {
        if (attempt >= 2) throw err;
        $("updated").textContent = "Loading is taking longer than usual, trying again…";
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
    complete = true;
    await pageRead; await loadAliases.p;               // so one firm's two spellings are counted once from the first full drawing
    useStories(events);
    state.eventsAll = true;                            // the investor tear sheet redraws once older stories are in
    state.runs = runs;
    state.latest = Object.fromEntries(latest.map((r) => [r.source, r.finished_at]));
    // News appears only after the review, so "News" is dated by the review run alone, never by another collector.
    state.lastReview = state.latest.review || null;
    // One draw once both are in: every US$ figure uses the exchange rate that comes with the flows (usdInr), so drawing earlier
    // would show amounts that change a moment later.
    await flowsReady;
    if (state.tab === "sector") openSector();
    if (state.tab === "regulation") { renderRegs(document.activeElement?.id === "reg-q"); part("/rules-ahead.js", () => ictAhead.draw(), "ahead"); }
    if (state.tab === "country") openCountry();   // the page may have been opened before the stories arrived
    render(); showReviewed(); firstDraw.done();
    try { if (state.tab === "flows") { drawFxDesk(); drawMctx(); } } catch {}
    xtOnce();
    preloadTabs();
  } catch (e) {
    // Say so plainly instead of showing zeros that look like real data, and offer a retry.
    $("updated").innerHTML = `Couldn't load the latest data. <button class="link" type="button" id="retry-load">Try again</button>`;
    $("retry-load").onclick = () => { $("updated").textContent = "Loading…"; refresh(); };
    xtOnce(); firstDraw.done();
    drawToday(true);   // the flow figures may be in even when the stories are not
    const k = $("kpis"); if (k && !state.events.length) k.innerHTML = "";
    state.eventsFailed = true; if (state.tab === "regulation") renderRegs();
  }
}

// The status line at the top. Every page needs it, so the loader calls it too: Today does not draw the story list.
function showReviewed() {
  $("updated").textContent = `News checked ${state.lastReview ? ago(state.lastReview) : "not yet"}`; $("updated").title = state.lastReview ? `News reviewed ${istTime(state.lastReview)} IST` : "";
}
// Once the first page has settled, fetch the other tabs' data one at a time, in menu order, while the browser is idle, so a later visit doesn't wait.
// Skipped on data-saver and 2G connections.
async function preloadTabs() {
  const c = navigator.connection || {};
  if (preloadTabs.done || c.saveData || /2g/.test(c.effectiveType || "")) return;
  preloadTabs.done = true;
  await new Promise((r) => setTimeout(r, matchMedia("(max-width:700px)").matches ? 10000 : 3000));   // later on a phone, where this work slows the first screen
  for (const warm of [renderFpiHistory, loadFxDesk, loadMacro, () => part("/part-markets.js", () => openMarkets()), () => part("/part-markets.js", () => openOdi()), openDirectory]) {   // menu order: Flows, Deals, Investors, GIFT City
    await new Promise((r) => window.requestIdleCallback ? requestIdleCallback(r, { timeout: 4000 }) : setTimeout(r, 800));
    try { await warm(); } catch (e) { console.warn("preload", e); }
  }
}

// One date format across the site: 26 Nov 2026 (Indian day-first, month spelled out so it cannot be misread).
const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const toDMY = (iso) => iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${+iso.slice(8, 10)} ${MONTH_ABBR[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : (iso || "");
function fromDMY(t) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00`);
  return !isNaN(d) && d.getDate() === Number(m[1]) && d.getMonth() + 1 === Number(m[2]) ? iso : null;
}
// Safari cannot read "30-Oct-2026" or "2026-10-30 12:00:00" with new Date(); turn them into a form every browser reads.
const MON3 = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function safeDate(v) {
  const t = String(v ?? "").trim(), m = /^(\d{1,2})[- ]([A-Za-z]{3})[a-z]*[- ,]+(\d{4})$/.exec(t);
  if (m && MON3.includes(m[2].toLowerCase())) return new Date(Date.UTC(+m[3], MON3.indexOf(m[2].toLowerCase()), +m[1]));
  const f = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/.exec(t);
  return new Date(f ? `${f[1]}T${f[2]}Z` : t);
}
const dayStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const when = (e) => new Date(e.published_at || e.fetched_at);

// ---------- Quick views, the short filter row and the active-filter chips ----------
const CY = new Date().getFullYear();
{ const cu = $("preset").querySelector('option[value="custom"]'); for (let y = CY; y >= 2021; y--) cu.insertAdjacentHTML("beforebegin", `<option value="y${y}">${y === CY ? `This year (${y})` : y}</option>`); }
const typesEq = (t) => t.length === state.types.size && t.every((x) => state.types.has(x));
const clearView = () => { state.types.clear(); state.itypes = null; state.sort = null; state.country = state.sector = state.story = null; $("stage").value = ""; $("preset").value = "all"; applyPreset(); };
const QVIEWS = [
  ["All deals", () => {}, () => !state.types.size && !state.itypes && state.sort !== "big" && !state.country && !state.sector && $("preset").value === "all"],
  ["Biggest this year", () => { $("preset").value = "y" + CY; applyPreset(); state.sort = "big"; $("stage").value = "firm"; }, () => state.sort === "big" && $("preset").value === "y" + CY],
  ["Exits", () => state.types.add("exit"), () => typesEq(["exit"]) && state.sort !== "big"],
  ["Sovereign and pension funds", () => { state.itypes = new Set(["sovereign", "pension"]); }, () => !!state.itypes],
  ["Fund launches", () => { state.types.add("fund_launch"); state.types.add("relocation"); }, () => typesEq(["fund_launch", "relocation"])],
  ["Indian companies abroad", () => state.types.add("outbound"), () => typesEq(["outbound"])],
];
function drawFilters() {
  $("qviews").innerHTML = QVIEWS.map((v, i) => `<button type="button" data-qv="${i}" aria-pressed="${v[2]()}">${v[0]}</button>`).join("");
  $("qviews").querySelectorAll("button").forEach((b) => b.onclick = () => { clearView(); QVIEWS[b.dataset.qv][1](); setTab("feed"); render(); });
  const ti = KPI_GROUPS.findIndex((g) => g.types.length ? typesEq(g.types) : !state.types.size);
  $("ftype").value = ti < 0 ? "" : String(ti);
  const fc = $("fcountry");
  if (fc.options.length < 2 && state.events.length) {
    const n = new Map();
    state.events.forEach((e) => { const c = countryOf(e); if (c && c !== "India") n.set(c, (n.get(c) || 0) + 1); });
    [...n].sort((a, b) => b[1] - a[1]).slice(0, 25).sort((a, b) => a[0].localeCompare(b[0])).forEach(([c]) => fc.add(new Option(c, c)));
  }
  if (state.country && ![...fc.options].some((o) => o.value === state.country)) fc.add(new Option(state.country, state.country));
  fc.value = state.country || "";
  const chips = [], add = (label, off) => chips.push([label, off]);
  if (state.types.size) add(ti > 0 ? KPI_GROUPS[ti].label : [...state.types].map((t) => TYPES[t] || t).join(", "), () => state.types.clear());
  const pv = $("preset").value;
  if (pv !== "all") add(pv === "custom" ? periodLabel() : $("preset").selectedOptions[0].text, () => { $("preset").value = "all"; applyPreset(); });
  if (state.country) add(`Investor from ${state.country}`, () => { state.country = null; });
  if (state.sector) add(`Sector: ${state.sector}`, () => { state.sector = null; });
  if (state.itypes) add("Sovereign and pension funds", () => { state.itypes = null; });
  if (state.sort === "big") add("Largest first", () => { state.sort = null; });
  [["source", ""], ["region", ""], ["stage", ""], ["flow", "capital"]].forEach(([id, d]) => { if ($(id).value !== d) add($(id).selectedOptions[0].text, () => { $(id).value = d; }); });
  const q = $("q").value.trim();
  if (q) add(`“${q}”`, () => { $("q").value = ""; });
  const n = filtered().length;
  document.querySelector(".filterbar").classList.toggle("on", chips.length > 0);
  $("fchips").innerHTML = chips.length ? `<span><b>${n.toLocaleString("en-IN")}</b> ${n === 1 ? "story" : "stories"}</span>` +
    chips.map((c, i) => `<button type="button" data-chip="${i}" aria-label="Remove filter: ${esc(c[0])}">${esc(c[0])} ✕</button>`).join("") +
    `<button type="button" class="clr" data-chip="all">Clear all</button>` : "";
  $("fchips").querySelectorAll("button").forEach((b) => b.onclick = () => {
    if (b.dataset.chip === "all") { clearView(); $("q").value = ""; $("source").value = $("region").value = $("stage").value = ""; $("flow").value = "capital"; }
    else chips[b.dataset.chip][1]();
    render();
  });
}
$("ftype").addEventListener("change", () => { state.types = new Set(KPI_GROUPS[+$("ftype").value].types); state.story = null; render(); });
$("fcountry").addEventListener("change", () => { state.country = $("fcountry").value || null; state.story = null; render(); });
$("fmore").addEventListener("click", () => {
  const on = document.querySelector(".filterbar").classList.toggle("more");
  $("fmore").setAttribute("aria-expanded", on); $("fmore").textContent = on ? "Fewer filters" : "More filters";
});

// ---------- Quick views on Investors and Registrations (they set the dropdowns already there) ----------
const selSet = (id, v) => { const e = $(id); if (e && (v === "" || [...e.options].some((o) => o.value === v))) e.value = v; };
const selFire = (...ids) => ids.forEach((id) => ["input", "change"].forEach((t) => $(id)?.dispatchEvent(new Event(t, { bubbles: true }))));
const iVal = (id) => $(id)?.value || "";
const INV_VIEWS = [
  ["All investors", {}], ["Buyers", { icat: "entry" }], ["Sellers", { icat: "exit" }], ["Sovereign funds", { itype: "sovereign" }],
  ["Private equity", { itype: "pe_vc" }], ["Biggest deals", { isort: "size" }],
].map(([l, o]) => [l, { iq: "", icat: "", itype: "", isort: "active", ...o }]);
const DIR_VIEWS = [
  ["All FPIs", {}], ["Registered this year", { "dyear-f": String(new Date().getFullYear()) }], ["Category I", { "dcat-f": "I" }], ["Category II", { "dcat-f": "II" }],
].map(([l, o]) => [l, { "dcountry-f": "", "dcat-f": "", "dyear-f": "", ...o }]);
function drawSideViews() {
  const row = (box, views) => {
    if (!box) return;
    box.innerHTML = views.map((v, i) => `<button type="button" data-sv="${i}" aria-pressed="${Object.entries(v[1]).every(([id, x]) => iVal(id) === x)}">${v[0]}</button>`).join("");
    box.querySelectorAll("button").forEach((b) => b.onclick = () => { const o = views[b.dataset.sv][1]; Object.entries(o).forEach(([id, x]) => selSet(id, x)); selFire(...Object.keys(o).slice(-1)); });
  };
  // The deal quick views and chips belong to the Deals tab only.
  $("qviews").hidden = $("fchips").hidden = state.tab !== "feed";
  row($("iqviews"), INV_VIEWS);
  const dq = $("dqviews"); if (dq) { dq.hidden = state.tab === "gift" || dir.view === "ifsca"; row(dq, DIR_VIEWS); }
  try { drawGiftViews(); } catch {}
  const ic = $("ichips"); if (!ic) return;
  const chips = [["icat", ""], ["itype", ""], ["isort", "active"]].filter(([id, d]) => iVal(id) !== d).map(([id, d]) => [$(id).selectedOptions[0].text, id, d]);
  if (iVal("iq").trim()) chips.push([`“${iVal("iq").trim()}”`, "iq", ""]);
  const sig = chips.map((c) => c[0]).join("|"); if (ic.dataset.sig === sig) return; ic.dataset.sig = sig;
  ic.innerHTML = chips.length ? chips.map((c, i) => `<button type="button" data-ic="${i}" aria-label="Remove filter: ${esc(c[0])}">${esc(c[0])} ✕</button>`).join("") + `<button type="button" class="clr" data-ic="all">Clear all</button>` : "";
  ic.querySelectorAll("button").forEach((b) => b.onclick = () => { (b.dataset.ic === "all" ? chips : [chips[b.dataset.ic]]).forEach((c) => selSet(c[1], c[2])); if (b.dataset.ic === "all") $("iq").value = ""; selFire("isort"); });
}
["click", "input", "change"].forEach((t) => document.addEventListener(t, () => setTimeout(drawSideViews, 0)));
window.addEventListener("popstate", () => setTimeout(drawSideViews, 50));
setTimeout(drawSideViews, 0);

function applyPreset() {
  const v = $("preset").value;
  if (v === "custom") return;
  if (v === "all") { $("from").value = ""; $("to").value = ""; return; }
  if (v[0] === "y") { const y = v.slice(1); $("from").value = `${y}-01-01`; $("to").value = +y === CY ? dayStr(new Date()) : `${y}-12-31`; return; }
  $("from").value = dayStr(new Date(Date.now() - (Number(v) - 1) * 864e5));
  $("to").value = dayStr(new Date());
}

// Every filter except the category; the tiles and chips use this so they can show each category's count.
function base() {
  if (state.story) return state.events.filter((e) => String(e.id) === state.story);
  const q = $("q").value.trim().toLowerCase();
  const src = $("source").value, stage = $("stage").value, flow = $("flow").value, region = $("region").value;
  const v = $("preset").value;
  const from = v !== "all" && $("from").value ? new Date(`${$("from").value}T00:00:00`) : null;
  const to = v !== "all" && $("to").value ? new Date(`${$("to").value}T23:59:59.999`) : null;
  const sinceHours = v === "1" ? new Date(Date.now() - 864e5) : null;
  return uniqueDeals(state.events.filter((e) => {
    if (e.event_type === "regulation") return false;
    const t = when(e);
    return (!sinceHours || t >= sinceHours) && (sinceHours || ((!from || t >= from) && (!to || t <= to))) &&
      (!src || (src === "news" ? e.source === "news" : src === "reg" ? e.source === "sebi" || e.source === "rbi" : e.source.startsWith("nse"))) &&
      (!region || e.region === region) &&
      (!stage || (stage === "firm" ? FIRM.has(e.deal_stage) : e.deal_stage === stage)) && (!flow || (e.flow_kind || "capital") === flow) &&
      (!state.itypes || state.itypes.has(e.investor_type) || e.parties.some((p) => state.itypes.has(p.type))) &&
      (!state.country || countryOf(e) === state.country) && (!state.sector || sectorOf(e) === state.sector) &&
      (!q || [e.title, e.investor, e.target, e.summary, e.source_name, ...e.parties.map((p) => p.name)].some((x) => x && x.toLowerCase().includes(q)));
  }));
}

function filtered() {
  const r = base().filter((e) => !state.types.size || e.event_types.some((t) => state.types.has(t)));
  if (state.sort !== "big") return r;
  const a = (e) => amountCr(e)?.usd || 0;
  return r.filter(isOneDeal).sort((x, y) => a(y) - a(x));
}

function periodLabel() {
  const v = $("preset").value;
  if (v === "all") return "All time";
  if (v === "1") return "in the last 24 hours";
  if (v[0] === "y") return v.slice(1);
  const f = $("from").value, t = $("to").value;
  const fmt = toDMY;
  if (f && t) return `${fmt(f)} – ${fmt(t)}`;
  if (f) return `from ${fmt(f)}`;
  if (t) return `up to ${fmt(t)}`;
  return "All time";
}

// The month of the oldest story, so the note follows the history as it grows.
function firstMonth() {
  const t = state.events.reduce((m, e) => { const x = e.event_type !== "regulation" && (e.published_at || e.fetched_at); return x && (!m || x < m) ? x : m; }, null);
  return t ? new Date(t).toLocaleString("en-GB", { month: "long", year: "numeric" }) : "the start";
}

// Header tiles: stories matching the current filters, by kind.
function renderKpis() {
  const fmt = (n) => n.toLocaleString("en-IN");
  const rows = base();
  $("kpis").innerHTML = KPI_GROUPS.map((g, i) => {
    const n = rows.filter((e) => !g.types.length || e.event_types.some((t) => g.types.includes(t))).length;
    const on = g.types.length ? g.types.length === state.types.size && g.types.every((t) => state.types.has(t)) : !state.types.size;
    const bar = g.types.length ? color(g.types[0]) : "var(--ink)";
    return `<button class="kpi" data-kpi="${i}" aria-pressed="${on}"><div class="n">${fmt(n)}</div>` +
      `<div class="l">${g.label}</div><div class="s">${esc(periodLabel())}</div>` +
      `<div class="bar" style="background:${bar}"></div></button>`;
  }).join("");
  $("kpis").querySelectorAll(".kpi").forEach((b) => b.onclick = () => {
    state.types = new Set(KPI_GROUPS[b.dataset.kpi].types);
    setTab("feed");
    render();
  });
  showReviewed();
  const shown = filtered().length;
  const pool = state.events.filter((e) => e.event_type !== "regulation").length;   // deal stories only: rule documents have their own tab
  $("kpi-note").textContent = `${shown === pool ? `${fmt(shown)} deal stories` : `Showing ${fmt(shown)} of ${fmt(pool)} deal stories (the rest are outside the filters above: period, deal type, country, and "capital deals only" by default)`}. Tap a box to filter. Counts follow the filters above; a deal reported by several outlets, or by the news and the exchange, counts once. Data from ${firstMonth()} to date.`;
  // On phones the filters fold away behind one button that shows how many are in use.
  const active = [$("preset").value !== "all", !!$("source").value, !!$("region").value, !!$("stage").value, $("flow").value !== "capital"].filter(Boolean).length;
  $("ftoggle").textContent = active ? `Filters (${active})` : "Filters";
  drawFilters();
}

// ---------- Regulation (SEBI and RBI documents on foreign investment) ----------
const REGIONS = { gulf: "Gulf", japan: "Japan", korea: "Korea", singapore: "Singapore", hubs: "Fund hubs", global: "Overseas rules" };
const regionTag = (e) => e.region && REGIONS[e.region] ? `<span class="src-tag" title="From a foreign source">${esc(REGIONS[e.region])}</span>` : "";
const DOC_TYPES = { circular: "Circular", notification: "Notification", "consultation paper": "Consultation paper", "press note": "Press note", "master direction": "Master direction", other: "Other" };
const REG_TIP = "Suggested by the automated review; confirm in the official document.";
// Verification and legal-status labels. Nothing is called "In force" or "Superseded" unless a person verified it.
const regDay = (e) => String(e.issued_on || e.published_at || "");
// India's calendar day (IST) as YYYY-MM-DD, so "this week" does not shift by a day with the viewer's own time zone.
const istDay = (d) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const regWeekDay = (e) => e.issued_on ? String(e.issued_on).slice(0, 10) : e.published_at ? istDay(e.published_at) : "";
function regStatusLabel(e) {
  const v = !!e.verified_on, s = e.reg_status;
  if (s === "superseded") return v ? "Superseded" : "Possibly superseded";
  if (s === "amended") return v ? "As amended" : "Possibly amended";
  if (s === "current" && v) return "In force";
  if (e.doc_type === "consultation paper") return "Draft, not a rule yet";
  return "Status not checked";
}
const regBadge = (e) => `<span class="src-tag" title="${esc(e.verified_on ? "Checked against the official document." : REG_TIP)}">${e.verified_on ? "Verified " + esc(toDMY(e.verified_on)) : "Auto-reviewed"}</span><span class="src-tag${regStatusLabel(e) === "Status not checked" ? " st-unchecked" : ""}" title="${esc(e.verified_on ? "Status confirmed by a person." : REG_TIP)}">${regStatusLabel(e)}</span>`;
// Regulator, document type, instruments and dates for a regulation item.
const regMeta = (e) => [
  newPill(e),
  gradePill("A", "Grade A: the regulator's own document"),
  regBadge(e),
  `<span class="tpill" style="--tc:var(--regulation)">${esc(e.regulator || "Regulator")}</span>`,
  ...(Array.isArray(e.topics) ? e.topics : []).map((t) => `<span class="tpill" style="--tc:var(--regulation)">${esc(t)}</span>`),
  e.doc_type ? `<span class="src-tag">${esc(DOC_TYPES[e.doc_type] || e.doc_type)}</span>` : "",
  ...(e.instruments || []).map((i) => `<span class="src-tag">${esc(i)}</span>`),
  e.issued_on ? `<span class="src-tag">Issued ${esc(toDMY(e.issued_on))}</span>` : `<span class="src-tag" title="${esc(e.published_at ? "No issue date was stated; the list is ordered by the date the item was published or collected." : "No date is known.")}">Undated</span>`,
  e.effective_on ? `<span class="src-tag">Effective ${esc(toDMY(e.effective_on))}</span>` : "",
].join("");
const regDocLink = (e) => e.reg_doc_url ? `<a class="src-tag" href="${safeUrl(e.reg_doc_url)}" target="_blank" rel="noopener" title="${esc(e.reg_doc_title || "Official document")}">Official document ↗</a>` : "";
// Before / After block: only for regulation rows, only text taken from the document itself.
const regBA = (e) => {
  if (e.event_type !== "regulation" || !(e.change_after || e.change_before)) return "";
  const hint = Array.isArray(e.supersedes_hint) && e.supersedes_hint.length ? ` (${esc(e.supersedes_hint.join(", "))})` : "";
  const prev = e.change_before ? esc(e.change_before)
    : `<i>Earlier position not stated in this document</i>${e.reg_doc_url ? ` <a href="${safeUrl(e.reg_doc_url)}" target="_blank" rel="noopener">Earlier document ↗</a>` : hint}`;
  return `<div class="regba"><div class="regba-cols"><div><b>Before</b><p>${prev}</p></div><div><b>After</b><p>${e.change_after ? esc(e.change_after) : "<i>Not stated</i>"}</p></div></div>${e.change_quote ? `<blockquote><i>“${esc(e.change_quote)}”</i></blockquote>` : ""}<small>${e.change_checked_on ? "Checked " + esc(toDMY(e.change_checked_on)) : "Suggested from the document text"}</small></div>`;
};
const regs = { regulator: "", instrument: "", doc: "", year: "", topic: "", status: "", q: "", soon: false, week: false, n: 15 };
const REG_TOPICS = ["Registration", "KYC/AML", "Investment limits", "Debt routes", "FEMA", "Tax", "Custody & settlement", "Derivatives & P-notes", "Disclosure", "Reporting", "Other"];
const REG_STATUS = [["verified", "Verified"], ["superseded", "Superseded (or possibly)"], ["amended", "Amended (or possibly)"], ["unchecked", "Status not checked"]];
// The Regulation tab shows this many rows first; "Show more" adds 40 at a time.
const REG_N = 15;
const regReset = () => Object.assign(regs, { regulator: "", instrument: "", doc: "", year: "", topic: "", status: "", q: "", soon: false, week: false, n: REG_N, link: null });
const regPlain = () => !regs.regulator && !regs.doc && !regs.year && !regs.q && !regs.topic && !regs.status;
const regStatusKey = (e) => e.reg_status === "superseded" ? "superseded" : e.reg_status === "amended" ? "amended" : e.reg_status === "current" && e.verified_on ? "current" : "unchecked";
const REG_VIEWS = [
  ["All rules", () => {}, () => regPlain() && !regs.instrument && !regs.soon && !regs.week],
  ["FPI", () => { regs.instrument = "FPI"; }, () => regs.instrument === "FPI" && !regs.soon],
  ["FDI", () => { regs.instrument = "FDI"; }, () => regs.instrument === "FDI" && !regs.soon],
  ["FVCI", () => { regs.instrument = "FVCI"; }, () => regs.instrument === "FVCI" && !regs.soon],
  ["Proposals", () => { regs.doc = "consultation paper"; }, () => regs.doc === "consultation paper"],
  ["Not yet in force", () => { regs.soon = true; }, () => regs.soon],
  ["Changed this week", () => { regs.week = true; }, () => regs.week],
];
const renderRegs = (keepFocus) => part("/rules-ahead.js", () => ictRules.list(keepFocus), "reg-body");   // the list itself lives in rules-ahead.js
// Home: regulatory changes issued this calendar month (the last 30 days early in a month).
function renderOvRegChanges() {
  const box = $("ov-regchg");
  if (!box || !state.events?.length) return;
  const now = new Date(), month = now.toISOString().slice(0, 7), since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const d = (e) => String(e.issued_on || (e.published_at || "").slice(0, 10));
  const all = state.events.filter((e) => e.event_type === "regulation");
  let rows = all.filter((e) => d(e).startsWith(month)), label = "this month";
  if (rows.length < 2) { rows = all.filter((e) => d(e) >= since); label = "in the last 30 days"; }
  rows.sort((a, b) => d(b).localeCompare(d(a)));
  box.innerHTML = rows.length ? rows.slice(0, 4).map((e) => `<div class="ovrow"><span class="stripe" style="background:var(--regulation)"></span><div style="min-width:0"><div class="t"><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a></div><div class="meta" style="margin-top:5px">${regMeta(e)}</div></div></div>`).join("") + (rows.length > 4 ? `<div class="sub">${rows.length - 4} more ${label}.</div>` : "")
    : `<div class="sub">No changes to the rules for foreign investors ${label}.</div>`;
}

// ---------- Story card components (shared by Feed, the board and Home) ----------
// Category pill: the type's colour as text over a faint fill of the same colour.
const typePill = (t) => `<span class="tpill" style="--tc:${color(t)}">${esc(TYPES[t] || t)}</span>`;
const typePills = (e) => [...e.event_types].sort((a, b) => Object.keys(TYPES).indexOf(a) - Object.keys(TYPES).indexOf(b)).map(typePill).join("");
// Amount: US$ in bold mono, ₹ crore beside it when the story gives one.
const amtTag = (e) => {
  const a = amountCr(e);
  if (!a) return e.amount_text ? `<b class="amt-tag">${esc(e.amount_text)}</b>` : "";
  return `<b class="amt-tag">${fmtUsd(a.usd)}<span>${esc(fmtAlt(a.cr))}</span></b>`;
};
// Where the story came from, with a small icon per kind of source.
const SRC_ICON = {
  exch: '<path d="M3 17l5-5 4 4 8-9"/>',
  reg: '<path d="M3 10l9-6 9 6M5 10v9M19 10v9M9 10v9M15 10v9M3 21h18"/>',
  doc: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M8 13h8M8 17h6"/>',
  news: '<path d="M4 5h13v14H5a1 1 0 0 1-1-1z"/><path d="M17 8h3v10a1 1 0 0 1-1 1h-2M7 9h7M7 13h7M7 16h4"/>',
};
// Source grades. A = official: an exchange, depository, regulator, central bank or government department. C = reported in the news.
const GRADE = { A: ["Grade A, official", "Grade A: published by an official source (exchange, depository, regulator, central bank or government department)"], C: ["Grade C, media", "Grade C: reported in the news, not independently verified"] };
const gradePill = (g, tip) => !GRADE[g] ? "" : `<span class="grade grade-${g.toLowerCase()}" title="${esc(tip || GRADE[g][1])}">${GRADE[g][0]}</span>`;
// One deal often arrives twice: a news report and the exchange's own bulk/block row. Sums and rankings keep the larger figure
// (a news total can cover several fund-level rows); on a tie the official row stays.
// shortcut: holding companies are matched only if listed here; add a line when another pair shows up twice.
const DEAL_PARENT = [[/\bbcp topco\b/, "blackstone"]];
function uniqueDeals(list) {
  const words = (v) => ` ${DEAL_PARENT.reduce((n, [re, to]) => n.replace(re, to), String(v || "").toLowerCase()).replace(/[^a-z0-9]+/g, " ").trim()} `;
  const firm = (v) => words(v).replace(/ (limited|ltd)(?= )/g, "").trim();
  const when = (e) => new Date(e.published_at || e.fetched_at).getTime();
  const exch = new Map(), drop = new Set();
  list.forEach((e) => { if (srcOf(e)[1] === "exch" && e.investor && firm(e.target) && amountCr(e)) { const k = firm(e.target); exch.set(k, [...(exch.get(k) || []), e]); } });
  list.forEach((n) => {
    if (srcOf(n)[1] !== "news" || words(n.investor).length < 5 || !firm(n.target) || !amountCr(n)) return;
    const same = (exch.get(firm(n.target)) || []).filter((x) => typeOf(x) === typeOf(n) && Math.abs(when(x) - when(n)) <= 3 * 864e5 && words(x.investor).includes(words(n.investor)));
    if (!same.length) return;
    if (amountCr(n).usd > Math.max(...same.map((x) => amountCr(x).usd))) same.forEach((x) => drop.add(x)); else drop.add(n);
  });
  // The same deal in two news reports (announced, then cleared): same investor, same company, amounts within 10% (rupee and US$ reports differ by the exchange rate), 90 days. The newer one stays.
  const seen = new Map();
  [...list].sort((a, b) => when(b) - when(a)).forEach((n) => {
    if (drop.has(n) || srcOf(n)[1] !== "news" || !n.investor || !firm(n.target) || !amountCr(n)) return;
    const k = `${firm(n.investor)}|${firm(n.target).split(" ")[0]}|${typeOf(n)}`, usd = amountCr(n).usd, prev = seen.get(k) || [];
    if (prev.some((x) => when(x) - when(n) <= 90 * 864e5 && Math.abs(amountCr(x).usd - usd) <= 0.1 * usd)) drop.add(n); else seen.set(k, [...prev, n]);
  });
  return list.filter((e) => !drop.has(e));
}
const srcOf = (e) => {
  const s = String(e.source || "").toLowerCase();
  if (s.startsWith("nse")) return ["NSE", "exch"];
  if (s.startsWith("bse")) return ["BSE", "exch"];
  if (s.includes("nsdl")) return ["NSDL", "reg"];
  if (s.includes("sebi")) return ["SEBI filing", "doc"];
  if (s.includes("rbi")) return ["RBI", "reg"];
  if (s.includes("ifsca")) return ["IFSCA", "reg"];
  return ["News", "news"];
};
const srcTag = (e) => { const [l, k] = srcOf(e); const lab = k === "exch" ? `Exchange · ${l}` : l; return `<span class="src-tag ${k === "news" ? "s-news" : ""}" title="${esc(k === "news" ? "Reported in the news: " + (e.source_name || l) : (e.source_name || l) + " filing")}"><svg viewBox="0 0 24 24" aria-hidden="true">${SRC_ICON[k]}</svg>${lab}${gradePill(k === "news" ? "C" : "A")}</span>`; };
// Placeholder cards shown while stories load, laid out like the real ones.
const skelCards = (n = 3) => Array.from({ length: n }, () => `<div class="skel" aria-hidden="true"><div class="sk-row"><span class="skb pill" style="width:84px"></span><span class="skb pill" style="width:56px"></span></div><span class="skb line" style="width:92%"></span><span class="skb line" style="width:68%"></span><div class="sk-row"><span class="skb pill" style="width:60px"></span><span class="skb pill" style="width:110px"></span></div></div>`).join("") + `<span class="sr-only">Loading stories</span>`;

// No-results card: a search icon over a short message.
// `act` names a recovery button (see NORES_ACT), so every empty result has a way back.
const noRows = (msg, act) => `<div class="nores" role="status"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8.5 11h5"/></svg><p>${msg}</p>${act ? `<button class="reset" type="button" data-nores="${act}">${NORES_ACT[act][0]}</button>` : ""}</div>`;
const NORES_ACT = {
  feed: ["Reset filters", () => $("reset").click()],
  dir: ["Clear search and filters", () => { ["dq", "iq2", "gq"].forEach((id) => $(id) && ($(id).value = "")); ["dcountry-f", "dcat-f", "dyear-f", "itype2", "icat2"].forEach((id) => $(id) && ($(id).selectedIndex = 0)); dir.new30 = false; runDirSearch(true); try { drawGiftViews(); } catch {} }],
  net: ["Reset · show all firms", () => $("nreset").click()],
  file: ["Choose other files", () => $("shp-file").click()],
};
document.addEventListener("click", (ev) => { const b = ev.target.closest("[data-nores]"); if (b) NORES_ACT[b.dataset.nores]?.[1](); });

function renderFeed() {
  const rows = filtered();
  $("fnote-slot").innerHTML = feedNotice();
  // While the stories are still loading, show the loading placeholder, not "no match".
  if (!rows.length && !state.eventsLoaded) { $("feed").innerHTML = `<div class="skl" aria-busy="true"><i></i><i></i><i></i></div>`; return; }
  if (!rows.length) { $("feed").innerHTML = noRows("No stories match these filters, so try a wider date range or reset them.", "feed"); return; }
  // The list shows 50 stories and adds more on request: 1,000+ cards at once made the page 58,000px tall, and 400 was the hard limit before.
  const sig = `${rows.length}:${rows[0]?.id}:${state.sort}`;
  if (feedPage.sig !== sig) { feedPage.sig = sig; feedPage.n = 50; }
  const left = rows.length - feedPage.n;
  let day = "";
  const byDay = state.sort !== "big", dayHead = (e) => { const d = istDay(e.published_at || e.fetched_at); if (!byDay || d === day) return ""; day = d; return `<h3 class="day-h">${d === istDay(new Date()) ? "Today, " : ""}${toDMY(d)}</h3>`; };
  $("feed").innerHTML = rows.slice(0, feedPage.n).map((e) => {
    const who = e.parties.length
      ? `<span>${e.parties.map((p) => `<strong>${firmLink(p.name)}</strong>${p.role && p.role !== "other" ? ` (${esc(p.role)})` : ""}`).join(", ")}</span>`
      : e.investor && `<strong>${firmLink(e.investor)}</strong>`;
    // Separators stick to the word before them, so a wrapped line never starts with "·" or "→".
    const deal = [who, e.target && coLink(e.target)].filter(Boolean).join("&nbsp;→ ");
    const bits = [
      deal,
      e.origin_jurisdiction && `jurisdiction: ${esc(e.origin_jurisdiction)}`,
      e.reports > 1 && `${e.reports} reports`,
      esc(e.source_name || e.source),
      ago(e.published_at || e.fetched_at),
    ].filter(Boolean).join("&nbsp;· ");
    return `${dayHead(e)}<article class="card scard">
      <div>
        <div class="meta">${isNew(e) ? `<span class="newtag">New</span>` : ""}${typePills(e)}${stageTag(e)}${presTag(e)}${promTag(e)}</div>
        <div style="margin:4px 0"><a class="title" href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a></div>
        <div class="meta">${bits}&nbsp;· <button class="link sharebtn" type="button" data-share="${esc(e.id)}">Copy link</button></div>
      </div>
      ${e.summary && e.classifier !== "rules" ? `<div class="summary">${esc(e.summary)}</div>` : ""}
      ${e.event_type === "regulation" ? `<div class="meta" style="margin-top:6px">${regMeta(e)}</div>${regBA(e)}` : ""}
      <div class="scard-foot">${amtTag(e)}${termsTag(e)}${srcTag(e)}${regionTag(e)}${regDocLink(e)}</div>
    </article>`;
  }).join("") + (left > 0 ? `<div class="filters" style="justify-content:center;margin:14px 0"><button class="reset" id="feed-more" type="button">Show ${Math.min(100, left)} more (${nfmt(left)} left)</button><button class="reset" id="feed-all" type="button">Show all ${nfmt(rows.length)}</button></div>` : `<p class="sub" style="text-align:center;margin:14px 0">That is all ${nfmt(rows.length)}.</p>`);
}
const feedPage = { n: 50, sig: "" };
document.addEventListener("click", (ev) => {
  const t = ev.target.closest?.("#feed-more, #feed-all"); if (!t) return;
  feedPage.n += t.id === "feed-all" ? 1e6 : 100; renderFeed();
});

const INV_TYPES = {
  pe_vc: "Private equity / VC", sovereign: "Sovereign wealth fund", pension: "Pension fund", asset_manager: "Asset manager",
  fpi: "FPI", strategic: "Company (strategic)", bank: "Bank", family_office: "Family office", hedge_fund: "Hedge fund",
  government: "Government", other: "Other",
};
// Vague placeholders the news uses instead of a name; they are not contactable leads.
const GENERIC = /^(global|foreign|overseas|offshore|international|institutional)\s+(investors?|funds?|players?)$/i;
// "Carlyle Group" and "Carlyle" are one firm: compare names without legal or group suffixes.
const baseKey = (n) => n.toLowerCase().replace(/[.,']/g, "").replace(/\s*&\s*co\b/g, "")
  .replace(/\b(group|inc|llc|ltd|limited|plc|lp|pte|sa|ag|nv|bv|co|corp|corporation|holdings?)\b/g, "").replace(/\s+/g, " ").trim();
// Other spellings of one firm, checked by hand against the stories (keys and values are baseKey output).
// Kept apart on purpose: a parent and its listed Indian arm (Novartis / Novartis India, ABB / ABB India,
// Fairfax / Fairfax India), "Fidelity" (Fidelity Investments or Fidelity International) and "Japan".
const ALIAS = {
  "bain capital": "bain", "tpg capital": "tpg", "peak xv partners": "peak xv", "accel india": "accel",
  "leapfrog investments": "leapfrog", "polunin capital partners": "polunin", "polunin fund": "polunin",
  "westbridge capital": "westbridge", "i squared capital": "i squared", "cvc capital": "cvc",
  "warburg": "warburg pincus", "chryscap": "chryscapital", "cppib": "cpp investments", "advent": "advent international",
  "alpha wave": "alpha wave global", "alpha wave ventures": "alpha wave global", "nexus": "nexus venture partners",
  "bessemer": "bessemer venture partners", "macquarie asset": "macquarie", "panthera": "panthera growth partners",
  "general atlantic singapore": "general atlantic", "bofa": "bank of america", "citi": "citigroup",
  "nps korea": "national pension service of korea", "national pension service": "national pension service of korea",
  "gqg": "gqg partners", "gqg partners emerging markets equity fund": "gqg partners", "goldman sachs trust ii goldman sachs gqg partners intl opportunities fund": "gqg partners",
  "ihc": "international holding company", "ta": "ta associates",
  // Group entities that the exchange files name separately; checked against the stories on 26-Nov-26. Funds run by these firms stay separate.
  "goldman sachs bank europe se - odi": "goldman sachs", "goldman sachs bank europe se": "goldman sachs", "goldman sachs bank europese": "goldman sachs",
  "goldman sachs bank europe se- odi": "goldman sachs", "goldman sachs (singapore)": "goldman sachs", "goldman sachs investments mauritius i": "goldman sachs",
  "goldman sachs investments (mauritius) i short term": "goldman sachs", "goldman sachs (singapore) - odi": "goldman sachs",
  "morgan stanley asia singapore": "morgan stanley", "morgan stanley asia singapore -odi": "morgan stanley", "morgan stanley pe": "morgan stanley",
  "bnp paribas financial markets": "bnp paribas", "bnp paribas arbitrage": "bnp paribas", "bnp paribas financial markets - odi": "bnp paribas",
  "societe generale - odi": "societe generale", "societe generale odi": "societe generale",
  "citigroup global markets singapore": "citigroup", "citigroup global markets mauritius private": "citigroup",
  "norges bank on account of the government pension fund global": "norges bank", "norges bank investment management": "norges bank", "norges": "norges bank", "government pension fund global": "norges bank",
  "abu dhabi investment authority": "adia", "abu dhabi investment authority - monsoon": "adia", "abu dhabi investment authority - stable": "adia", "abu dhabi investment authority - way": "adia",
  "goldman sachs funds - goldman sachs india equity p": "goldman sachs funds - goldman sachs india equity portfolio",
  "nomura singapore": "nomura",
  "fairfax financial": "fairfax", "foxconn singapore": "foxconn", "bnp paribas financial markets-odi": "bnp paribas",
  "eight roads investments mauritius ii": "eight roads", "everstone capital": "everstone", "chubu electric power": "chubu electric",
  "cube mobility investments pteltd": "cube mobility investments",
};
// A holder named in a filing joins the news firm it matches once words like "Fund" are dropped (see mergeFirms).
const EXTRA = new Map(), loose = (k) => k.replace(/\b(funds?|investments?|trust)\b/g, "").replace(/\s+/g, " ").trim();
const invKey = (n) => { const k = baseKey(n); return ALIAS[k] || EXTRA.get(k) || k; };
function mergeFirms() {
  if (!state.events?.length || !state.holdings?.length) return;
  EXTRA.clear();
  const news = new Map();
  firstSeen().forEach((_, k) => { const l = loose(k); if (l.length > 2 && !news.has(l)) news.set(l, k); });
  state.holdings.forEach((h) => {
    const b = baseKey(h.holder), k = ALIAS[b] || b, hit = news.get(loose(k));
    if (hit && hit !== k) EXTRA.set(b, hit);
  });
}
// Names the owner has confirmed as the same investor, or its own holding vehicles. Funds an investor only manages stay separate.
async function loadAliases() {
  const get = () => apiAll("entity_alias?select=alias,kind,relation,rule,entity_group(canonical,symbol)&status=eq.confirmed", "alias_key,kind");
  const all = await get().catch(() => new Promise((ok) => setTimeout(ok, 1500)).then(get)).catch(() => []), inv = all.filter((r) => r.kind === "investor" && r.entity_group), rows = inv.filter((r) => /^(same|vehicle_of)$/.test(r.relation));
  state.coAlias = all.filter((r) => r.kind === "company" && r.relation === "same" && r.entity_group).map((r) => ({ alias: r.alias, ...r.entity_group }));   // for company pages
  rows.forEach((r) => { const a = baseKey(r.alias), k = baseKey(r.entity_group?.canonical || ""); if (a && k && a !== k) ALIAS[a] = ALIAS[k] || k; });
  // Every member with how it is linked, for the group part of the one-pager. Managed funds and group companies are listed there, never merged.
  inv.forEach((r) => { const k = invKey(r.entity_group.canonical), g = state.groups.get(k) || { name: r.entity_group.canonical, members: [] }; g.members.push({ name: r.alias, relation: r.relation, rule: r.rule }); state.groups.set(k, g); });
}
// A group known only by its funds' names is shown under the group's own name.
const groupName = (key, name) => { const g = state.groups.get(key), b = baseKey(name); return !g || b === key || g.members.some((m) => m.relation === "same" && baseKey(m.name) === b) ? name : g.name; };
const dmy = (iso) => toDMY(dayStr(new Date(iso)));
let invShown = 60;

// Exchange rows and many headlines name no country. A firm gets one only when every story that does name it agrees;
// failing that, an exchange row uses the country the fund is registered in (SEBI's FPI register).
function fillCountries(events) {
  const known = new Map();
  events.forEach((e) => { if (!e.investor || !e.investor_country) return; const k = invKey(e.investor); known.set(k, known.has(k) && known.get(k) !== e.investor_country ? null : e.investor_country); });
  events.forEach((e) => { if (e.investor && !e.investor_country) e.investor_country = known.get(invKey(e.investor)) || (/^(nse|bse)/.test(e.source || "") && e.origin_jurisdiction ? countryName(e.origin_jurisdiction) : null); });
}
// The first time each firm appears anywhere in the data, regardless of the filters.
function firstSeen() {
  const m = new Map();
  state.events.forEach((e) => {
    const t = e.published_at || e.fetched_at;
    (e.parties.length ? e.parties : e.investor ? [{ name: e.investor }] : []).forEach((p) => {
      const k = invKey((p.name || "").trim());
      if (k && (!m.has(k) || t < m.get(k))) m.set(k, t);
    });
  });
  return m;
}

// Totals reported in the news ("Indian companies", "Overseas AIFs") are statistics, not investors.
const NOT_A_FIRM = /\b(residents|aifs|remittances)\b|^(indian|overseas|foreign) (companies|firms|investors|funds|entities)\b/i;
function buildInvestors() {
  const by = new Map(), seenFirst = firstSeen();
  filtered().forEach((e) => {
    const people = e.parties.length ? e.parties : e.investor ? [{ name: e.investor, role: null, type: e.investor_type }] : [];
    const seen = new Set();
    people.forEach((p) => {
      const name = (p.name || "").trim();
      const k = invKey(name);
      if (!k || GENERIC.test(name) || NOT_A_FIRM.test(name) || seen.has(k)) return;
      seen.add(k);
      const r = by.get(k) || { key: k, names: new Map(), stories: [], roles: new Set(), cats: {}, types: new Map(), country: null, first: null, last: null, biggest: null };
      r.names.set(name, (r.names.get(name) || 0) + 1);
      r.stories.push(e);
      if (p.role) r.roles.add(p.role);
      // In a two-sided deal the seller is on the exit side and the buyer on the investment side.
      let cats = e.event_types;
      if (cats.includes("exit") && cats.includes("entry")) {
        if (p.role === "seller") cats = cats.filter((t) => t !== "entry");
        else if (["buyer", "investor"].includes(p.role)) cats = cats.filter((t) => t !== "exit");
      }
      cats.forEach((t) => r.cats[t] = (r.cats[t] || 0) + 1);
      const ty = p.type || (name === e.investor ? e.investor_type : null);
      if (ty) r.types.set(ty, (r.types.get(ty) || 0) + 1);
      if (name === e.investor && e.investor_country) r.country = e.investor_country;
      const t = e.published_at || e.fetched_at;
      if (!r.last || t > r.last) r.last = t;
      if (!r.first || t < r.first) r.first = t;
      // A story's amount is this firm's only if no other firm is on the same side (e.g. one of several IPO anchors).
      const side = (x) => x.role === "seller" ? "sell" : "buy";
      const alone = people.filter((x) => side(x) === side(p)).length === 1;
      if (alone && amountCr(e) && FIRM.has(e.deal_stage) && (!r.biggest || amountCr(e).usd > amountCr(r.biggest).usd)) r.biggest = e;
      by.set(k, r);
    });
  });
  return [...by.values()].map((r) => ({
    ...r,
    name: [...r.names.entries()].sort((a, b) => (baseKey(b[0]) === r.key) - (baseKey(a[0]) === r.key) || b[1] - a[1] || a[0].length - b[0].length)[0][0],
    type: [...r.types.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null,
    first: seenFirst.get(r.key) || r.first,
    stories: r.stories.sort((a, b) => (b.published_at || b.fetched_at) > (a.published_at || a.fetched_at) ? 1 : -1),
  }));
}

// Foreign holders named in shareholding filings, one entry per firm (the same firm in the news shares its key).
state.iv = "all";
function buildHolders() {
  const latest = new Map(), by = new Map();
  state.holdings.forEach((h) => { if (!latest.has(h.company) || h.period_end > latest.get(h.company)) latest.set(h.company, h.period_end); });
  state.holdings.filter((h) => h.period_end === latest.get(h.company)).forEach((h) => {
    const k = invKey(h.holder), r = by.get(k) || { key: k, names: new Map(), cos: [], top: null };
    { const dn = nameCase(h.holder); r.names.set(dn, (r.names.get(dn) || 0) + 1); }
    r.cos.push(h);
    if (!r.top || h.pct > r.top.pct) r.top = h;
    by.set(k, r);
  });
  by.forEach((r) => r.name = [...r.names.entries()].sort((a, b) => (baseKey(b[0]) === r.key) - (baseKey(a[0]) === r.key) || b[1] - a[1])[0][0]);
  by.forEach((r) => r.name = groupName(r.key, r.name));
  return by;
}
document.querySelectorAll("#iview button").forEach((b) => b.onclick = () => {
  state.iv = b.dataset.v; invShown = 60;
  document.querySelectorAll("#iview button").forEach((x) => x.setAttribute("aria-pressed", x === b));
  renderInvestors();
});
// ---------- Investors: what each one bought and sold, and who invests alongside it ----------
// Deals of the last 12 months, by investor. A deal's amount counts only when it is agreed or completed and no other firm is on the same side.
const ivYr = { src: null, n: 0, by: null };
function investorYear(key) {
  if (ivYr.src !== state.events || ivYr.n !== state.events.length) {
    const since = Date.now() - 365 * 864e5, by = new Map();
    state.events.forEach((e) => {
      if (e.event_type === "regulation" || when(e) < since || !FIRM.has(e.deal_stage) || (e.flow_kind || "capital") !== "capital" || !isNamedDeal(e) || !isOneDeal(e)) return;
      const ps = (e.parties.length ? e.parties : [{ name: e.investor, role: null }]).filter((p) => p.role !== "target"), exitOnly = e.event_types.includes("exit") && !e.event_types.includes("entry");
      if (!exitOnly && !e.event_types.includes("entry")) return;
      const sold = (p) => p.role === "seller" || (exitOnly && p.role !== "buyer"), done = new Set();
      ps.forEach((p) => {
        const k = invKey((p.name || "").trim()); if (!k || done.has(k)) return; done.add(k);
        const alone = ps.filter((x) => sold(x) === sold(p)).length === 1, v = by.get(k) || { buy: [], sell: [] };
        v[sold(p) ? "sell" : "buy"].push({ e, usd: alone ? amountCr(e)?.usd || 0 : 0 }); by.set(k, v);
      });
    });
    Object.assign(ivYr, { src: state.events, n: state.events.length, by });
  }
  const v = ivYr.by.get(key) || { buy: [], sell: [] };
  // The same deal reported by several papers counts once.
  const side = (a) => { const one = new Set(uniqueDeals(a.map((x) => x.e))), rows = a.filter((x) => one.has(x.e)); return { n: rows.length, usd: rows.reduce((t, x) => t + x.usd, 0) }; };
  return { buy: side(v.buy), sell: side(v.sell) };
}
// What changed in the last 7 days for one country or investor, next to the 7 days before. The same deal reported by several papers counts once.
function weekHtml(list, extra = "") {
  const D = 864e5, now = Date.now(), pick = (a, b) => uniqueDeals(list.filter((e) => e.event_type !== "regulation" && when(e) >= now - b * D && when(e) < now - a * D));
  const w = pick(0, 7), p = pick(7, 14), n = (k) => `${k || "No"} ${k === 1 ? "story" : "stories"}`;
  return `<p class="sub">${n(w.length)} in the last 7 days, ${p.length || "none"} in the 7 days before.${extra}</p>${w.length ? netStories(w, 4) : ""}`;
}
function yearHtml(y) {
  if (!y.buy.n && !y.sell.n) return '<span class="sub">No firm deal</span>';
  const t = y.buy.usd + y.sell.usd, one = (x, w) => x.n ? `${x.usd ? fmtUsd(x.usd) : `${x.n} deal${x.n === 1 ? "" : "s"}`} ${w}` : "";
  return `${t ? `<span class="bs" aria-hidden="true"><i class="b" style="width:${y.buy.usd / t * 100}%"></i><i class="s" style="width:${y.sell.usd / t * 100}%"></i></span>` : ""}<span>${[one(y.buy, "bought"), one(y.sell, "sold")].filter(Boolean).join("<br>")}</span>`;
}
// Investors named on the same side of the same deals, then investors in the same companies (from deal stories and filings of 1% or more).
function alongside(key) {
  ensureNet();
  const me = net.g.nodes.get(key), out = new Map(); if (!me) return [];
  const row = (k) => out.get(k) || out.set(k, { k, deals: [], cos: new Set() }).get(k);
  me.stories.forEach((e) => {
    const ps = e.parties.filter((p) => p.role !== "target").map((p) => ({ k: invKey((p.name || "").trim()), sell: p.role === "seller" })), mine = ps.find((p) => p.k === key);
    if (mine) new Set(ps.filter((p) => p.k !== key && p.sell === mine.sell && net.g.nodes.has(p.k)).map((p) => p.k)).forEach((k) => row(k).deals.push(e));
  });
  (net.g.adj.get(key) || new Map()).forEach((_, c) => {
    if (!isCompany(net.g.nodes.get(c))) return;
    net.g.adj.get(c).forEach((_, k) => { if (k !== key && !isCompany(net.g.nodes.get(k))) row(k).cos.add(net.g.nodes.get(c).name); });
  });
  return [...out.values()].map((x) => ({ ...x, name: net.g.nodes.get(x.k).name, n: uniqueDeals(x.deals).length, cos: [...x.cos] }))
    .sort((a, b) => b.n - a.n || b.cos.length - a.cos.length || a.name.localeCompare(b.name));
}
function alongHtml(key, max) {
  const all = alongside(key), rows = all.slice(0, max);
  return rows.length ? `<ol class="along">${rows.map((x) => `<li><a href="#firm/${encodeURIComponent(x.k)}">${esc(x.name)}</a><small>${[x.n ? `${x.n} deal${x.n === 1 ? "" : "s"} together` : "", x.cos.length ? `both in ${x.cos.slice(0, 3).map(esc).join(", ")}${x.cos.length > 3 ? ` and ${x.cos.length - 3} more` : ""}` : ""].filter(Boolean).join(" · ")}</small></li>`).join("")}</ol>` : `<p class="sub">No other investor shares a deal or a company with it in our data.</p>`;
}
// The side panel: the short version of a profile, without leaving the list.
function openInvestor(key) {
  ensureNet();
  const d = $("ivp"), node = net.g.nodes.get(key), n = buildInvestors().find((x) => x.key === key), h = buildHolders().get(key), reg = state.registry.get(key);
  const name = n?.name || h?.name || node?.name; if (!name) { if (state.groups.has(key) || researched(key)) openTearSheet(key, { push: true }); else location.hash = `#firm/${encodeURIComponent(key)}`; return; }
  const facts = [n?.country || (reg && countryName(reg.country)), INV_TYPES[n?.type] || reg?.sub_category].filter(Boolean).map(esc).join(" · ");
  const held = [...(h?.cos || [])].sort((a, b) => b.pct - a.pct), tag = researched(key);
  d.innerHTML = `<button type="button" class="reset x" aria-label="Close">✕</button><h2 id="ivp-t" tabindex="-1">${esc(name)}</h2><div class="sub">${facts}${tag ? ` · ${tag}` : ""}</div>
    <div class="acts"><a class="csvbtn" href="#firm/${encodeURIComponent(key)}">Full profile →</a><button type="button" class="csvbtn" data-sheet>One-page sheet</button></div>
    <h3>Last 12 months</h3>${yearHtml(investorYear(key))}<p class="note">Agreed and completed deals. An amount is counted only when no other firm is on the same side of the deal.</p>
    ${held.length ? `<h3>Stakes of 1% or more (${held.length})</h3>${held.slice(0, 5).map((x) => `<div class="cty-r"><span>${coLink(x.company, titleCase(x.company))}<small class="sub">as of ${dmy(x.period_end)}</small></span><b class="num">${(+x.pct).toFixed(2)}%</b></div>`).join("")}` : ""}
    <h3>What changed this week</h3>${weekHtml(n?.stories || [])}
    <h3>Latest stories</h3>${n?.stories.length ? netStories(n.stories, 4) : '<p class="sub">Not named in the stories loaded.</p>'}
    <h3>Invests alongside</h3>${alongHtml(key, 5)}`;
  d.querySelector(".x").onclick = () => d.close();
  d.onclick = (ev) => { if (ev.target === d || ev.target.closest("a[href^='#firm/']")) d.close(); };   // the area outside the panel is the dialog's own backdrop
  d.querySelector("[data-sheet]").onclick = () => { d.close(); openTearSheet(key); };
  d.showModal(); d.scrollTop = 0; d.querySelector("h2").focus();
}
// ---------- Forgiving name search, for the investor list and the header search ----------
const NAME_FILLER = new Set("the of and a in for ltd limited pvt private pte inc llc llp lp plc co corp corporation company group holding holdings".split(" "));
const splitName = (() => { const kept = new Map(); return (n) => { let w = kept.get(n); if (!w) kept.set(n, w = String(n || "").normalize("NFD").replace(/[\u0300-\u036f'’.]/g, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)); return w; }; })();
// Letters to add, drop, change or swap to turn a into b; gives up above max.
function typos(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p2 = [], p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    for (let j = 1; j <= b.length; j++) {
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1);
    }
    if (Math.min(...c) > max) return max + 1;
    p2 = p; p = c;
  }
  return p[b.length];
}
const nearWord = (q, w) => { const max = q.length >= 8 ? 2 : 1; return q.length >= 4 && w.length >= 4 && typos(q, w, max) <= max; };
// How well a search fits any of a firm's spellings: 5 the name itself, 4 its start, 3 every word starts one of its words, 2 letters inside it or its initials, 1 only with a typo, 0 no.
function nameFit(query, names) {
  const all = splitName(query), main = all.filter((w) => !NAME_FILLER.has(w)), q = main.length ? main : all, qs = q.join("");
  let best = 0; if (!qs) return 0;
  for (const n of names) {
    const every = splitName(n), w = main.length ? every.filter((x) => !NAME_FILLER.has(x)) : every, ns = w.join("");
    const fit = ns === qs ? 5 : ns.startsWith(qs) ? 4 : q.every((x) => w.some((y) => y.startsWith(x))) ? 3
      : ns.includes(qs) || q.every((x) => x.length > 2 && w.some((y) => y.includes(x))) || (q.length === 1 && qs.length > 2 && [w, every].some((z) => z.map((y) => y[0]).join("") === qs)) ? 2
      : q.every((x) => w.some((y) => y.startsWith(x) || nearWord(x, y))) || nearWord(qs, ns) ? 1 : 0;
    if (fit > best) best = fit;
    if (best === 5) break;
  }
  return best;
}
// Every hand-checked spelling of a firm, so "government pension fund global" finds Norges Bank.
const aliasesOf = (() => { let m, size; return (key) => { const all = Object.keys(ALIAS).length; if (size !== all) { size = all; m = new Map(); Object.entries(ALIAS).forEach(([k, v]) => m.set(v, [...(m.get(v) || []), k])); } return m.get(key) || []; }; })();
// Rows that fit, best first (ties keep their order). Typo guesses are used only when nothing fits properly.
function nameFind(query, rows, names) {
  const hit = rows.map((r) => ({ r, fit: nameFit(query, names(r)) })).filter((x) => x.fit).sort((a, b) => b.fit - a.fit);
  return { guess: hit[0]?.fit === 1, rows: hit.filter((x) => x.fit > 1 || hit[0].fit === 1).map((x) => x.r) };
}

function renderInvestors() {
  const news = buildInvestors(), holders = buildHolders();
  // The type list offers only the types present in the current results.
  const present = new Set(news.map((r) => r.type).filter(Boolean));
  const tsel = $("itype"), cur = tsel.value;
  tsel.innerHTML = `<option value="">All investor types</option>` + Object.entries(INV_TYPES).filter(([k]) => present.has(k))
    .map(([k, l]) => `<option value="${k}"${k === cur ? " selected" : ""}>${l}</option>`).join("");
  const q = $("iq").value.trim(), cat = $("icat").value, ty = tsel.value, sort = $("isort").value, src = state.iv;
  const all = new Map(news.map((r) => [r.key, { key: r.key, name: r.name, news: r, hold: null }]));
  holders.forEach((h, k) => { const x = all.get(k); if (x) x.hold = h; else all.set(k, { key: k, name: h.name, news: null, hold: h }); });
  if (q) state.groups.forEach((g, k) => { if (!all.has(k)) all.set(k, { key: k, name: g.name, news: null, hold: null }); });   // a group with no deal or stake yet can still be found
  if (q) (window.ictIndex || []).forEach((b) => { if (!all.has(b.holder_key)) all.set(b.holder_key, { key: b.holder_key, name: b.name, news: null, hold: null }); });   // so can a firm we only have a research brief for
  const nm = (r) => [...(r.news?.names.keys() || []), ...(r.hold?.names.keys() || [])];
  const stories = (r) => r.news?.stories.length || 0, held = (r) => r.hold?.cos.length || 0, last = (r) => r.news?.last || "";
  let rows = [...all.values()].filter((r) => (src === "all" || (src === "news" ? r.news : r.hold)) && (!cat || r.news?.cats[cat]) && (!ty || r.news?.type === ty))
    .sort({
      // "Most active" means most deals and news first. Holdings only break ties, so a fund that merely holds many shares
      // (and has no news) no longer outranks investors that are actually doing deals.
      active: (a, b) => (src === "holders" ? held(b) - held(a) : 0) || stories(b) - stories(a) || (last(b) > last(a) ? 1 : last(b) < last(a) ? -1 : 0) || held(b) - held(a),
      holdings: (a, b) => held(b) - held(a) || (b.hold?.top.pct || 0) - (a.hold?.top.pct || 0),
      recent: (a, b) => (last(b) > last(a) ? 1 : -1),
      size: (a, b) => (b.news?.biggest ? amountCr(b.news.biggest).usd : 0) - (a.news?.biggest ? amountCr(a.news.biggest).usd : 0) || stories(b) - stories(a),
      name: (a, b) => a.name.localeCompare(b.name),
    }[sort]);
  let guess = false;
  if (q) {
    const names = (r) => [r.name, ...nm(r), ...aliasesOf(r.key), ...(state.groups.get(r.key)?.members.filter((m) => m.relation === "fund_of").map((m) => m.name) || [])];
    let f = nameFind(q, rows, names);
    // "Goldman Sachs Asset Management" is not listed, but its first two words are: offer those as close names.
    for (let w = q.split(/\s+/).slice(0, -1); !f.rows.length && w.length > 1; w = w.slice(0, -1)) f = { ...nameFind(w.join(" "), rows, names), guess: true };
    const from = rows.filter((r) => (r.news?.country || "").toLowerCase().includes(q.toLowerCase()));
    guess = f.guess && !from.length;
    const keep = new Set([...(f.guess && from.length ? [] : f.rows), ...from]);
    rows = sort === "active" ? [...keep] : rows.filter((r) => keep.has(r));   // the best name comes first, unless the reader chose an order
  }
  const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString(), both = rows.filter((r) => r.news && r.hold).length;
  $("isum").textContent = rows.length
    ? `${guess ? `No exact match for “${q}”. Close names: ` : ""}${rows.length.toLocaleString("en-IN")} investor${rows.length === 1 ? "" : "s"} · ${rows.filter((r) => r.news).length.toLocaleString("en-IN")} in the news · ${rows.filter((r) => r.hold).length.toLocaleString("en-IN")} with filed stakes of 1% or more${both ? ` · ${both} in both` : ""}`
    : "";
  if (!rows.length) { $("investors").innerHTML = `${state.holdings.length ? `<div class="empty">${q ? `“${esc(q)}” is not in the tracker with these filters. ${$("rq").hidden ? "Sign in to ask for it to be researched." : "Press “Deep research the name typed above” to ask for it."}` : "No investors match these filters."}</div>` : `<div class="skel"></div><div class="skel"></div><div class="skel"></div>`}`; $("imore").hidden = true; return; }
  $("investors").innerHTML = `<table class="ivt"><thead><tr><th scope="col">Investor</th><th scope="col" class="w-w">Country</th><th scope="col">Last 12 months</th><th scope="col" class="num w-w">Stakes of 1%+</th><th scope="col">Last deal</th></tr></thead><tbody>` + rows.slice(0, invShown).map((r) => {
    const n = r.news, h = r.hold, g = state.registry.get(r.key), country = n?.country || (g ? countryName(g.country) : ""), type = (n && INV_TYPES[n.type]) || g?.sub_category || (n ? "" : h ? "Holder named in filings" : state.groups.has(r.key) ? "Group of registered funds" : "Research brief only");
    const e = n?.stories.find((x) => x.target) || n?.stories[0], tags = [n && n.first >= monthAgo ? "New" : "", researched(r.key)].filter(Boolean);
    return `<tr data-k="${esc(r.key)}"><td><a class="nm" href="#firm/${encodeURIComponent(r.key)}">${esc(r.name)}</a>${tags.map((t) => `<span class="new">${t}</span>`).join("")}<small class="w-w">${esc(type)}</small><small class="w-n">${[esc(country), h ? `${h.cos.length} stake${h.cos.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ") || esc(type)}</small></td>
      <td class="w-w">${esc(country || "–")}</td><td>${yearHtml(investorYear(r.key))}</td>
      <td class="num w-w">${h ? `${h.cos.length}<small>largest ${(+h.top.pct).toFixed(1)}%, ${esc(titleCase(h.top.company).replace(/^(.{16}\S*)\s.*$/, "$1…"))}</small>` : "–"}</td>
      <td>${e ? `${esc(e.target ? nameCase(e.target) : "Not named")}<small>${dmy(e.published_at || e.fetched_at)}</small>` : '<span class="sub">–</span>'}</td></tr>`;
  }).join("") + "</tbody></table>";
  $("imore").hidden = rows.length <= invShown;
}

const SOURCES = {
  news: ["Google News (live)", "Checked every hour for the last 24 hours of news."],
  review: ["Review and cleanup", "Checks new headlines, keeps the relevant ones and merges repeats. News appears on this page only after this step."],
  nse_bulk: ["NSE bulk deals", "The exchange's daily file of large trades; only foreign buyers and sellers are kept."],
  nse_block: ["NSE block deals", "The exchange's daily file of block trades; only foreign buyers and sellers are kept."],
  news_backfill: ["Google News history (Apr 2026 to date)", "One-time collection of past weeks."],
  nsdl_flows: ["NSDL FPI flows", "Daily FPI buying and selling by segment, checked twice a day. Feeds the Flows tab."],
  nsdl_fpi_list: ["NSDL FPI register", "The full list of SEBI-registered FPIs, read daily. Feeds the Directory tab."],
  ifsca_directory: ["IFSCA directory", "GIFT City (IFSC) regulated entities and funds, list read daily and registration details filled in gradually. Feeds the Directory tab."],
  fund_groups: ["New funds in investor groups", "Once a day, new names on the registers, in filings and in NSE deals join their investor group when the name fits its rule."],
  dpiit_fdi: ["DPIIT FDI fact sheet", "Quarterly FDI by country, sector and state, loaded when each new fact sheet comes out. Feeds the Flows tab."],
};
// A plain click on a row opens the side panel; the name stays a real link, so it can be opened in a new tab.
$("investors").addEventListener("click", (ev) => { const tr = ev.target.closest("tr[data-k]"); if (!tr || ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); openInvestor(tr.dataset.k); });
// Plain-language reason for a failed run.
function whyFailed(r) {
  const err = r.error || "";
  if (/HTTP 50[0-9]|HTTP 429/.test(err)) return "Google News briefly refused requests. Nothing is lost: the next run tries again automatically.";
  if (/HTTP 4/.test(err)) return "The source refused the request. It is retried on the next run.";
  return err ? "Something went wrong on this run; it is retried automatically." : "";
}

function renderRuns() {
  const latest = new Map();
  // Only sources the site still uses; older ones (like the retired RBI FDI feed) are left out.
  (state.runs || []).forEach((r) => { if (SOURCES[r.source] && !latest.has(r.source)) latest.set(r.source, r); });
  const order = ["review", "news", "nse_bulk", "nse_block", "nsdl_flows", "dpiit_fdi", "nsdl_fpi_list", "ifsca_directory", "fund_groups", "news_backfill"];
  const rows = [...latest.values()].sort((a, b) => order.indexOf(a.source) - order.indexOf(b.source));
  $("runs").innerHTML = `<thead><tr><th>Source</th><th>Last run</th><th>Status</th><th class="num">Items read</th><th class="num">Added</th><th>What it means</th></tr></thead><tbody>` +
    rows.map((r) => {
      const [label, about] = SOURCES[r.source] || [r.source, ""];
      return `<tr><td><strong>${esc(label)}</strong></td>
        <td>${r.finished_at ? `${esc(istTime(r.finished_at))}<div class="sub">${ago(r.finished_at)}</div>` : "–"}</td>
        <td class="${r.ok ? "ok" : "fail"}">${r.ok ? "Working" : "Retrying"}</td>
        <td class="num">${r.items_found ?? ""}</td><td class="num">${r.items_new ?? ""}</td>
        <td class="sub">${esc(r.ok ? about : whyFailed(r))}</td></tr>`;
    }).join("") + `</tbody>`;
}

// ---------- Flows ----------
const crore = (n) => `${n < 0 ? "−" : n > 0 ? "+" : ""}${bothH(Math.abs(n))}`;
const usdm = (n) => n == null || isNaN(n) ? "–" : `${n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-IN")}m`;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monLabel = (iso) => `${MON[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
const flows = { daily: [], monthly: [], dpiit: [], seg: "Total", dseg: "sector", loaded: false };
const DEBT = ["Debt-General Limit", "Debt-VRR", "Debt-FAR"];

async function loadFlows(retried) {
  try {
    const since = dayStr(new Date(Date.now() - 400 * 864e5));
    const [daily, monthly, dpiit] = await Promise.all([
      apiAll(`fpi_flows?select=day,segment,route,net_cr,net_usd_m&route=in.(Sub-total,Total)&day=gte.${since}`, "day.asc,segment.asc,route.asc"),
      api(`fpi_monthly?select=month,segment,net_cr&segment=eq.Total&order=month.asc`),
      api(`dpiit_fdi?select=kind,name,fy,usd_m,edition&order=fy.asc`).catch(() => []),
    ]);
    // A slow or failed reply can come back as an error object instead of a list; treat that as a failed load, not a script error.
    if (!Array.isArray(daily) || !Array.isArray(monthly) || !Array.isArray(dpiit)) throw new Error("unexpected reply");
    flows.dpiit = dpiit.map((r) => ({ ...r, usd_m: +r.usd_m }));
    // One row per day with the segments the charts use.
    const byDay = new Map();
    daily.forEach((r) => {
      const d = byDay.get(r.day) || { day: r.day, Total: 0, Equity: 0, Debt: 0, usd: 0 };
      if (r.segment === "Total") { d.Total = +r.net_cr; d.usd = +r.net_usd_m; }
      else if (r.segment === "Equity") d.Equity = +r.net_cr;
      else if (DEBT.includes(r.segment)) d.Debt += +r.net_cr;
      byDay.set(r.day, d);
    });
    flows.daily = [...byDay.values()];
    flows.monthly = monthly.map((m) => ({ month: m.month, net: +m.net_cr, partial: false }));
    // NSDL's monthly table leaves out the month in progress; add it from the daily figures.
    const cur = flows.daily.length ? flows.daily[flows.daily.length - 1].day.slice(0, 7) : null;
    if (cur && !flows.monthly.some((m) => m.month.startsWith(cur))) {
      flows.monthly.push({ month: `${cur}-01`, net: flows.daily.filter((d) => d.day.startsWith(cur)).reduce((a, d) => a + d.Total, 0), partial: true });
    }
    flows.loaded = true;
  } catch (e) {
    // One quiet second try first: a cold or busy database often answers the second time.
    if (!retried) { await new Promise((r) => setTimeout(r, 1500)); return loadFlows(true); }
    // Name the problem in plain words and offer a retry, instead of showing the script's own error text.
    $("ftiles").innerHTML = `<div class="empty">The FPI flow figures did not load. <button type="button" class="link" id="retry-flows">Try again</button></div>`;
    const rb = $("retry-flows");
    if (rb) rb.onclick = async () => { rb.disabled = true; rb.textContent = "Loading…"; await loadFlows(); if (flows.loaded) $("ftiles").innerHTML = ""; try { render(); } catch {} };
  }
}

function tile(label, value, sub, sign) {
  const arrow = "";
  return `<div class="ftile"><div class="l">${label}</div><div class="n">${arrow}${value}</div><div class="s">${sub}</div></div>`;
}

// The Flows period, as YYYY-MM-DD bounds. Months count if any of their days fall inside it.
function flowRange() {
  const v = $("fpreset").value, today = dayStr(new Date()), y = today.slice(0, 4);
  if (v === "custom") return { from: $("ffrom").value || "2000-01-01", to: $("fto").value || today };
  const from = { 30: dayStr(new Date(Date.now() - 29 * 864e5)), 90: dayStr(new Date(Date.now() - 89 * 864e5)), month: today.slice(0, 8) + "01",
    ytd: `${y}-01-01`, fy: today.slice(5) >= "04" ? `${y}-04-01` : `${y - 1}-04-01`, all: "2000-01-01" }[v];
  return { from, to: today };
}
const inDays = (day, r) => day >= r.from && day <= r.to;
const inMonths = (iso, r) => iso.slice(0, 7) >= r.from.slice(0, 7) && iso.slice(0, 7) <= r.to.slice(0, 7);
function rangeLabel(r) {
  return r.from === "2000-01-01" ? `up to ${toDMY(r.to)}` : `${toDMY(r.from)} to ${toDMY(r.to)}`;
}

// Hybrid, mutual fund and AIF units: shown when equity and debt alone do not add up to the total.
const otherSeg = (d, sep) => { const o = d.Total - d.Equity - d.Debt; return Math.abs(o) >= 1 ? `${sep}Other ${crore(o)}` : ""; };

function renderFlowTiles() {
  const r = flowRange(), all = flows.daily, d = all.filter((x) => inDays(x.day, r)), last = all[all.length - 1];
  const t = [];
  if (last) {
    t.push(tile(`FPI net, ${toDMY(last.day)}`, crore(last.Total), `Equity ${crore(last.Equity)} · Debt ${crore(last.Debt)}${otherSeg(last, " · ")}`, Math.sign(last.Total)));
    // Daily figures where we have them; before daily history starts, whole months from the monthly report.
    const start = all[0].day, sum = (k) => d.reduce((a, x) => a + x[k], 0);
    const early = flows.monthly.filter((m) => !m.partial && m.month < start.slice(0, 8) + "01" && inMonths(m.month, r));
    const ps = sum("Total") + early.reduce((a, m) => a + m.net, 0);
    const parts = [];
    if (d.length || !early.length) parts.push(`${d.length} trading day${d.length === 1 ? "" : "s"}`);
    if (early.length) parts.push(`${d.length ? "plus " : ""}${early.length} full month${early.length === 1 ? "" : "s"} before ${toDMY(start)}`);
    else parts.push(`Equity ${crore(sum("Equity"))}`);
    t.push(tile(`FPI net, ${rangeLabel(early.length ? { ...r, from: early.map((m) => m.month).sort()[0].slice(0, 7) + "-01" } : r)}`, crore(ps), parts.join(" · "), Math.sign(ps)));
    const y = last.day.slice(0, 4), ys = flows.monthly.filter((x) => x.month.startsWith(y)).reduce((a, x) => a + x.net, 0);
    t.push(tile(`FPI net, ${y} so far`, crore(ys), `All segments, Jan–${MON[+last.day.slice(5, 7) - 1]}`, Math.sign(ys)));
  }
  $("ftiles").innerHTML = t.join("") || `<div class="empty">No FPI data yet.</div>`;
}

// Diverging bars on one zero line: blue above for net inflow, orange below for net outflow.
// Charts show bars, a line, or both (the Bars / Line / Both switch above them). The line is a second measure, chosen per chart:
//  kind "cum": the running total, for flows that swing above and below zero (a percentage of a value near or below zero says little);
//  kind "pct": the change on the previous period, for levels that stay positive (growth).
// With Both, the line gets its own panel under the bars, on the same dates: two scales never share one plot.
const pctChg = (v, prev) => prev == null || prev === 0 || v == null ? null : (v - prev) / Math.abs(prev) * 100;
const fmtPct = (c) => c == null ? "–" : `${c >= 0 ? "+" : "−"}${Math.abs(c) >= 100 ? Math.round(Math.abs(c)).toLocaleString("en-IN") : Math.abs(c).toFixed(1)}%`;
const cumLine = (name = "Running total") => ({ kind: "cum", name, full: (m) => `${m < 0 ? "−" : "+"}${usdBr(Math.abs(m))}` });
const pctLine = (name = "Change on previous") => ({ kind: "pct", name, full: fmtPct });
function niceScale(vals, k = 1) {   // k turns the stored US$ into the currency on screen, so the ticks are round there
  vals = vals.map((v) => v * k);
  // Round tick values (1, 2 or 5 times a power of ten); the scale is widened to the outer ticks.
  const raw = (Math.max(0, ...vals) - Math.min(0, ...vals)) / 4 || 1, pow = 10 ** Math.floor(Math.log10(raw));
  const tstep = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw);
  const max = Math.ceil(Math.max(0, ...vals) / tstep) * tstep, min = Math.floor(Math.min(0, ...vals) / tstep) * tstep;
  const ticks = []; for (let v = min; v <= max + tstep / 2; v += tstep) ticks.push(+v.toPrecision(12) / k);
  return { min: min / k, max: max / k, ticks };
}
function barChart(el, points, opts) {
  const { height = 220, label, tip, axis } = opts, lineSpec = opts.line || pctLine();
  el._args = [points, opts];
  if (!points.length) { el.innerHTML = `<div class="empty">No data in this period.</div>`; return; }
  // The line's values: running total or change on the previous point.
  let run = 0;
  const lv = points.map((p, i) => lineSpec.kind === "cum" ? (run += p.v) : i && !p.short ? pctChg(p.v, points[i - 1].v) : null);
  const lvals = lv.filter((v) => v != null);
  const canLine = lvals.length > 1;
  const mode = canLine ? el.dataset.mode || "both" : "bar";
  const showBars = mode !== "line", showLine = mode !== "bar", both = showBars && showLine;
  const W = Math.max(320, el.clientWidth || 800), H = height + (both ? Math.round(height * .7) : 0), B = 26;
  const fmt = (v) => v === 0 ? "0" : Math.abs(v) >= 1000 ? `${v < 0 ? "−" : ""}${(Math.abs(v) / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })}k` : `${v < 0 ? "−" : ""}${Math.abs(v)}`;
  const lfmt = lineSpec.kind === "cum" ? (axis || fmt) : (v) => v === 0 ? "0" : `${v < 0 ? "−" : ""}${Math.abs(Math.round(v))}%`;
  const k = opts.count ? 1 : effCcy() === "INR" ? usdInr() / 10 : effCcy() === "USD" ? 1 : CCY_R[effCcy()];
  const sBar = niceScale(points.map((p) => p.v), k), sLine = niceScale(lvals, lineSpec.kind === "cum" ? k : 1);
  const main = showBars ? sBar : sLine, mainFmt = showBars ? (axis || fmt) : lfmt;
  // On a phone the axis takes only the room its longest label needs, so the bars get the rest.
  const room = (ticks, f) => Math.max(...ticks.map((v) => String(f(v)).length)) * 7.4 + 10;
  const L = Math.max(room(main.ticks, mainFmt), both ? room(sLine.ticks, lfmt) : 0, W < 480 ? 0 : 72), R = 8;
  // Numbers sit on the bars when each has room for its own; with less room only the biggest and the latest get one, and crowded charts keep the hover.
  const labelled = showBars && opts.vals !== false && (W - L - R) / points.length >= 40, T = labelled ? 22 : 10;
  const vtxt = points.map((p) => p.v == null ? "" : String((axis || fmt)(p.v))), vw = Math.max(...vtxt.map((t) => t.length)) * 7.4 + 6, end = points.length - 1;
  const peak = points.reduce((a, p, i) => Math.abs(p.v || 0) > Math.abs(points[a].v || 0) ? i : a, 0);
  const vshow = (i) => labelled && points[i].v != null && ((W - L - R) / points.length >= vw || i === end || (i === peak && (end - peak) * (W - L - R) / points.length >= vw));
  const b1 = both ? height - B : H - B, t2 = both ? b1 + 38 : T;   // foot of the bars, top of the line panel
  const span = (main.max - main.min) || 1, y = (v) => T + (main.max - v) / span * (b1 - T);
  const span2 = (sLine.max - sLine.min) || 1, y2 = both ? (v) => t2 + (sLine.max - v) / span2 * (H - B - t2) : y;
  const step = (W - L - R) / points.length, bw = Math.max(2, Math.min(28, step - 2));
  const every = Math.ceil(points.length / Math.max(1, Math.floor((W - L - R) / (Math.max(0, ...points.map((p, i) => String(label(p, i) || "").length)) * 7.4 + 10))));
  let g = main.ticks.map((v) => `<line class="${v === 0 ? "zero" : "grid"}" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${mainFmt(v)}</text>`).join("");
  if (both) g += `<text class="axis" x="${L}" y="${t2 - 11}">${esc(lineSpec.name)}</text>` + sLine.ticks.filter((v, i, a) => a.length < 5 || i % 2 === 0 || v === 0).map((v) => `<line class="${v === 0 ? "zero" : "grid"}" x1="${L}" x2="${W - R}" y1="${y2(v)}" y2="${y2(v)}"/><text class="axis" x="${L - 6}" y="${y2(v) + 4}" text-anchor="end">${lfmt(v)}</text>`).join("");
  points.forEach((p, i) => {
    const x = L + i * step + (step - bw) / 2, z = y(0);
    if (showBars) {
      // Rounded only at the data end; flat against the zero line.
      const v = p.v, h = Math.max(1, Math.abs(y(v) - z)), r = Math.min(4, bw / 2, h);
      const d = v >= 0
        ? `M${x},${z}V${z - h + r}Q${x},${z - h} ${x + r},${z - h}H${x + bw - r}Q${x + bw},${z - h} ${x + bw},${z - h + r}V${z}Z`
        : `M${x},${z}V${z + h - r}Q${x},${z + h} ${x + r},${z + h}H${x + bw - r}Q${x + bw},${z + h} ${x + bw},${z + h - r}V${z}Z`;
      g += `<path class="bar" d="${d}" fill="var(--c-${v >= 0 ? "in" : "out"})"${p.partial ? ' fill-opacity=".55"' : ""}/>`;
      if (vshow(i)) g += `<text class="vlab" x="${Math.max(L + vw / 2, Math.min(W - vw / 2, x + bw / 2))}" y="${v >= 0 ? z - h - 4 : z + h + 12}" text-anchor="middle">${esc(vtxt[i])}</text>`;
    }
    g += `<rect class="hit" data-i="${i}" x="${L + i * step}" y="${T}" width="${step}" height="${H - T - B}"/>`;
    const lab = label(p, i);
    if (lab && i % every === 0) g += `<text class="axis" x="${L + i * step + step / 2}" y="${H - 8}" text-anchor="middle">${esc(lab)}</text>`;
  });
  let keyColor = "var(--accent)"; // line colour, reused by the key below
  if (showLine) {
    const cx = (i) => (L + i * step + step / 2).toFixed(1);
    const idx = lv.map((v, i) => [v, i]).filter(([v]) => v != null);
    // Running totals take the colour of where they ended (in or out); percentage lines stay the accent colour.
    const lc = lineSpec.kind === "cum" ? `var(--c-${idx[idx.length - 1][0] >= 0 ? "in" : "out"})` : "var(--accent)";
    keyColor = lc;
    const gid = `lg${(barChart.n = (barChart.n || 0) + 1)}`, base = Math.min(H - B, Math.max(t2, y2(0)));
    // Strongest at the line, fading toward the zero line: downward for a line above zero, upward below it.
    const below = idx.reduce((a, [v]) => a + v, 0) < 0;
    g = `<defs><linearGradient id="${gid}" x1="0" y1="${below ? 1 : 0}" x2="0" y2="${below ? 0 : 1}"><stop offset="0" stop-color="${lc}" stop-opacity=".22"/><stop offset="1" stop-color="${lc}" stop-opacity="0"/></linearGradient></defs>` + g;
    g += `<path d="M${cx(idx[0][1])},${base}${idx.map(([v, i]) => `L${cx(i)},${y2(v).toFixed(1)}`).join("")}L${cx(idx[idx.length - 1][1])},${base}Z" fill="url(#${gid})" stroke="none"${both ? ' opacity=".7"' : ""}/>`;
    g += `<polyline fill="none" stroke="${lc}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${idx.map(([v, i]) => `${cx(i)},${y2(v).toFixed(1)}`).join(" ")}"/>`;
    if (points.length <= 40) idx.forEach(([v, i]) => { g += `<circle cx="${cx(i)}" cy="${y2(v).toFixed(1)}" r="2.6" fill="var(--panel)" stroke="${lc}" stroke-width="1.6"/>`; });
  }
  // Line key and its latest value.
  const last = lv[lv.length - 1], lastLab = label(points[points.length - 1], points.length - 1) || "";
  const key = canLine && showLine && !both ? `<span style="color:${keyColor}">━ ${esc(lineSpec.name)}</span> · ` : "";
  const latest = lineSpec.kind === "cum" ? `${esc(lineSpec.name)} to ${esc(lastLab)}: <b>${lineSpec.full(last)}</b>` : last == null ? "" : `Latest ${esc(lastLab)} against the one before: <b style="color:var(--${last >= 0 ? "in" : "out"})">${fmtPct(last)}</b>`;
  // The switch lives inside the chart box, so it never becomes a cell of the card's own grid.
  const tog = canLine ? `<div class="seg ctog" role="group" aria-label="Chart type">${[["bar", "Bars"], ["line", "Line"], ["both", "Both"]].map(([m, l]) => `<button data-m="${m}" aria-pressed="${m === mode}">${l}</button>`).join("")}</div>` : "";
  g += `<line class="xhair" x1="0" x2="0" y1="${T}" y2="${H - B}"/>`;
  el.innerHTML = tog + `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(el.dataset.title || el.closest("section,.fcard,.ovc")?.querySelector("h2,h3,.acc-t")?.textContent?.trim() || "Chart")}">${g}</svg>` + (canLine ? `<div class="fchg">${key}${latest}</div>` : "");
  el.querySelectorAll(".ctog button").forEach((b) => b.onclick = () => { el.dataset.mode = b.dataset.m; barChart(el, ...el._args); });
  // The tooltip sits in page coordinates just above the chosen column, so it scrolls with the chart.
  const tipEl = $("ftip");
  if (tipEl.parentNode !== document.body) document.body.appendChild(tipEl);
  el.querySelectorAll(".hit").forEach((h) => {
    const show = () => {
      document.querySelectorAll(".fchart .hit.on").forEach((x) => x.classList.remove("on"));
      h.classList.add("on");
      const hi = +h.dataset.i, lvv = lv[hi], pv = points[hi].v, prev = points[hi - 1]?.v;
      const xh = el.querySelector(".xhair"), xc = L + hi * step + step / 2;
      xh.setAttribute("x1", xc); xh.setAttribute("x2", xc); xh.classList.add("on");
      // Direction and change on the previous period, for every chart, under the chart's own rows.
      const dir = `<div class="row"><span>Direction</span><span style="color:var(--c-${pv >= 0 ? "in" : "out"})">${pv >= 0 ? "↗ Net inflow" : "↘ Net outflow"}</span></div>`;
      const chg = prev == null || lineSpec.kind !== "cum" ? "" : `<div class="row"><span>Change on previous</span><span>${fmtPct(pctChg(pv, prev))}</span></div>`;
      tipEl.innerHTML = tip(points[hi]) + dir + chg + (lvv == null ? "" : `<div class="row"><span>${esc(lineSpec.name)}</span><span style="color:var(--c-${lineSpec.kind === "cum" ? (lvv >= 0 ? "in" : "out") : "accent"})">${lineSpec.full(lvv)}</span></div>`); tipEl.hidden = false;
      const r = h.getBoundingClientRect(), w = tipEl.offsetWidth, ht = tipEl.offsetHeight;
      const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, document.documentElement.clientWidth - w - 8));
      const top = r.top - ht - 6 >= 0 ? r.top - ht - 6 : r.top + 6;
      tipEl.style.left = `${left + scrollX}px`; tipEl.style.top = `${top + scrollY}px`;
    };
    h.addEventListener("mouseenter", show);
    h.addEventListener("click", (ev) => { ev.stopPropagation(); show(); });
    h.addEventListener("mouseleave", (ev) => { if (ev.pointerType !== "touch" && matchMedia("(hover: hover)").matches) hideTip(); });
  });
}

function hideTip() {
  $("ftip").hidden = true;
  document.querySelectorAll(".fchart .xhair.on").forEach((x) => x.classList.remove("on"));
  document.querySelectorAll(".fchart .hit.on").forEach((x) => x.classList.remove("on"));
}
// Tapping anywhere outside a bar closes the tooltip.
document.addEventListener("click", (ev) => { if (!ev.target.closest?.(".fchart .hit")) hideTip(); });

function renderFlowCharts() {
  hideTip();
  const seg = flows.seg, r = flowRange(), d = flows.daily.filter((x) => inDays(x.day, r)), mon = flows.monthly;
  // Daily figures exist only for the recent weeks; say so when the chosen period reaches further back, and offer the monthly view for the rest.
  const dstart = flows.daily[0] && flows.daily[0].day, note = $("fday-note");
  if (note) {
    const short = dstart && r.from < dstart;
    note.hidden = !short;
    if (short) { note.innerHTML = `NSDL publishes daily figures only for the recent weeks: this chart starts on ${toDMY(dstart)}. The figures above also count whole months before that date. For the earlier part of ${r.from === "2000-01-01" ? "the history" : rangeLabel(r)}, <button class="link" type="button" id="fday-tomonth">see the monthly view</button>.`; $("fday-tomonth").onclick = () => $("fpiview").querySelector('[data-v="m"]').click(); }
  }
  const mN = flows.mrange == null ? 36 : flows.mrange, monS = mN ? mon.slice(-mN) : mon;
  document.querySelectorAll("#mseg button").forEach((b) => { b.setAttribute("aria-pressed", String(+b.dataset.v === mN)); b.onclick = () => { flows.mrange = +b.dataset.v; renderFlowCharts(); }; });
  $("fday").dataset.title = "FPI net investment by day";
  barChart($("fday"), d.map((x) => ({ ...x, v: usdMOf(x[seg]) })), {
    axis: usdAxis, line: cumLine(),
    label: (p) => `${p.day.slice(8, 10)} ${MON[+p.day.slice(5, 7) - 1]}`,
    tip: (p) => `<b>${toDMY(p.day)}</b><div class="row"><span>All segments</span><span>${crore(p.Total)}</span></div><div class="row"><span>Equity</span><span>${crore(p.Equity)}</span></div><div class="row"><span>Debt</span><span>${crore(p.Debt)}</span></div><div class="row"><span>In US$</span><span>${usdm(p.usd)}</span></div>`,
  });
  $("fday-sub").textContent = `In your chosen currency (second currency in brackets) · ${seg === "Total" ? "all segments" : seg.toLowerCase()} · ${d.length} trading day${d.length === 1 ? "" : "s"}${d.length ? ` from ${toDMY(d[0].day)} to ${toDMY(d[d.length - 1].day)}` : " in this period"}`;
  $("fmonth").dataset.title = "FPI net investment by month";
  barChart($("fmonth"), monS.map((m) => ({ ...m, v: usdMOf(m.net) })), {
    axis: usdAxis, line: cumLine(),
    label: (p) => monS.some((m) => m.month.slice(0, 4) !== p.month.slice(0, 4)) ? monLabel(p.month) : MON[+p.month.slice(5, 7) - 1],
    tip: (p) => `<b>${monLabel(p.month)}${p.partial ? " (so far)" : ""}</b><div class="row"><span>Net, all segments</span><span>${crore(p.net)}</span></div>`,
  });
  $("fmonth-sub").textContent = `In your chosen currency (second currency in brackets) · all segments${mon.some((m) => m.partial) ? " · lighter bar = month in progress" : ""}`;
}

// ---------- DPIIT fact sheet: by country, sector and state, and the long-run total ----------
// "Apr–Sep" when the latest fact sheet covers only part of a financial year, else "".
const fdiPart = (rows) => { const m = (rows[0]?.edition || "").slice(0, 3); return m && m !== "Mar" ? `Apr–${m}` : ""; };
// The long-run totals can stop at the last full year even when the by-country tables run into the next one.
const fdiPartAnnual = (all, last) => all.some((r) => r.kind === "country" && r.fy !== "cumulative" && r.fy > last) ? "" : fdiPart(all);
function hbars(el, legendEl, kind) {
  const rows = flows.dpiit.filter((r) => r.kind === kind && r.fy !== "cumulative");
  const fys = [...new Set(rows.map((r) => r.fy))].sort();
  const cur = fys[fys.length - 1], prev = fys[fys.length - 2];
  if (!cur) { el.innerHTML = `<div class="empty">No DPIIT data yet.</div>`; legendEl.innerHTML = ""; return; }
  const part = fdiPart(flows.dpiit);
  const fyl = (fy) => `FY ${fy}${fy === cur && part ? ` (${part})` : ""}`;
  legendEl.innerHTML = `<span><i style="background:var(--in)"></i>${fyl(cur)}</span>${prev ? `<span><i class="prev" style="background:var(--muted)"></i>${fyl(prev)}</span>` : ""}`;
  const v = (name, fy) => rows.find((r) => r.name === name && r.fy === fy)?.usd_m ?? null;
  const names = [...new Set(rows.map((r) => r.name))].sort((a, b) => (v(b, cur) ?? 0) - (v(a, cur) ?? 0));
  const max = Math.max(...names.flatMap((n) => [v(n, cur) ?? 0, v(n, prev) ?? 0]), 1);
  el.innerHTML = names.map((n) => {
    const a = v(n, cur), b = v(n, prev);
    const ch = !part && a != null && b ? Math.round((a / b - 1) * 100) : null;
    return `<div class="hrow"><div class="hname" title="${esc(n)}">${esc(n)}</div>
      <div class="htrack"><i class="cur" style="width:${(a ?? 0) / max * 100}%"></i>${prev ? `<i class="prev" style="width:${(b ?? 0) / max * 100}%"></i>` : ""}</div>
      <div class="hval">${a == null ? "–" : usdBr(a)}<span>${b == null ? "" : `${usdBr(b)}${ch == null ? "" : ` · ${ch >= 0 ? "+" : "−"}${Math.abs(ch)}%`}`}</span></div></div>`;
  }).join("");
  return { cur: part ? `${cur} (${part})` : cur, prev };
}

function renderDpiit() {
  if (!flows.dpiit.length) { ["dcountry", "dwhere", "dannual"].forEach((id) => $(id).innerHTML = `<div class="empty">No DPIIT data yet.</div>`); return; }
  const ed = flows.dpiit[0].edition;
  $("dpiit-sub").textContent = `Long-term stakes in Indian companies. From DPIIT's quarterly FDI fact sheet, by financial year; data up to ${ed}.`;
  const c = hbars($("dcountry"), $("dlegend1"), "country") || {};
  $("dcountry-sub").textContent = `FDI equity inflow by source country · chosen currency · FY ${c.cur}${c.prev ? ` vs FY ${c.prev}` : ""}${/\(/.test(c.cur || "") ? ". Part of a year against a full year, so not like for like" : ""}`;
  const w = hbars($("dwhere"), $("dlegend2"), flows.dseg) || {};
  $("dwhere-sub").textContent = `FDI equity inflow by ${flows.dseg === "state" ? "state" : "sector"} · chosen currency · FY ${w.cur}${w.prev ? ` vs FY ${w.prev}` : ""}${/\(/.test(w.cur || "") ? ". Part of a year against a full year, so not like for like" : ""}`;
  $("dwhere-note").textContent = flows.dseg === "state"
    ? "Ten states with the most FDI equity since October 2019, when state data began, by latest year."
    : "Ten sectors with the most FDI equity since 2000, by latest year. Services covers banking, insurance, outsourcing, R&D and similar.";
  const yrs = [...new Set(flows.dpiit.filter((r) => r.kind === "annual").map((r) => r.fy))].sort();
  const av = (fy, name) => flows.dpiit.find((r) => r.kind === "annual" && r.fy === fy && r.name === name)?.usd_m ?? 0;
  const part = fdiPartAnnual(flows.dpiit, yrs[yrs.length - 1]);
  const pts = yrs.map((fy, i) => { const short = i === yrs.length - 1 && part; return { fy, v: av(fy, "Total FDI"), eq: av(fy, "Equity"), prev: i && !short ? av(yrs[i - 1], "Total FDI") : null, partial: i === yrs.length - 1, short }; });
  $("dannual").dataset.title = "Total FDI into India by financial year";
  barChart($("dannual"), pts, {
    height: 220, line: pctLine("Change on previous year"),
    label: (p) => `FY${p.fy.slice(5)}`,
    tip: (p) => `<b>FY ${p.fy}${p.short ? ` (${p.short}, provisional)` : p.partial ? " (provisional)" : ""}</b><div class="row"><span>Total FDI</span><span>${usdBr(p.v)}</span></div><div class="row"><span>of which equity</span><span>${usdBr(p.eq)}</span></div>${p.prev ? `<div class="row"><span>Change on year</span><span>${p.v >= p.prev ? "+" : "−"}${Math.abs(Math.round((p.v / p.prev - 1) * 100))}%</span></div>` : ""}`,
  });
  $("dannual-sub").textContent = `Total FDI inflow by financial year · chosen currency · FY ${yrs[0]} to FY ${yrs[yrs.length - 1]} · lighter bar = provisional${part ? `, ${part} only` : ""}`;
}
document.querySelectorAll("#dseg button").forEach((b) => b.onclick = () => {
  flows.dseg = b.dataset.s;
  document.querySelectorAll("#dseg button").forEach((x) => x.setAttribute("aria-pressed", x === b));
  renderDpiit(); try { syncUrl(); } catch {}
});

function renderFlows() {
  if (!flows.loaded || state.tab !== "flows") return;
  const r = flowRange();
  $("fpi-dailyctl").toggleAttribute("data-custom", $("fpreset").value === "custom");
  if ($("fpreset").value !== "custom") { $("ffrom").value = r.from === "2000-01-01" ? "" : r.from; $("fto").value = r.to; }
  ["ffrom", "fto"].forEach((id) => { if (document.activeElement !== $(`${id}-txt`)) $(`${id}-txt`).value = toDMY($(id).value); });
  $("fcover").textContent = `Data available: FPI daily from ${flows.daily.length ? toDMY(flows.daily[0].day) : "—"}, FPI monthly from ${flows.monthly.length ? monLabel(flows.monthly[0].month) : "—"}. Earlier dates show nothing yet; history grows every trading day.`;
  renderFlowTiles(); renderFlowCharts(); renderDpiit();
  const why = part("/why.js", () => { const d = ictWhy.draw("d"); ictWhy.draw("m"); return d; }, "why-d");
  const ft = fpiLine();
  $("fl-take").hidden = !ft; $("fl-take").innerHTML = ft;
  try { syncUrl(); } catch {}
  return why;
}
document.querySelectorAll("#fseg button").forEach((b) => b.onclick = () => {
  flows.seg = b.dataset.s;
  document.querySelectorAll("#fseg button").forEach((x) => x.setAttribute("aria-pressed", x === b));
  renderFlowCharts(); try { syncUrl(); } catch {}
});
$("fpreset").addEventListener("change", renderFlows);
// Quick period buttons: set the period list and redraw; the list still offers this month and custom dates.
const syncTf = () => document.querySelectorAll("#tfseg button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === $("fpreset").value));
document.querySelectorAll("#tfseg button").forEach((b) => b.onclick = () => { $("fpreset").value = b.dataset.v; $("fpreset").dispatchEvent(new Event("change")); });
$("fpreset").addEventListener("change", syncTf); syncTf();
["ffrom", "fto"].forEach((id) => $(id).addEventListener("change", () => {
  if ($(id).value && !$(id).validity.valid) return;
  $("fpreset").value = "custom";
  renderFlows();
}));
// Phones fire resize when the address bar shows or hides; only a width change needs a redraw.
let lastW = innerWidth;
addEventListener("resize", () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(flows.t); flows.t = setTimeout(renderFlows, 150); });

function render() {
  ["from", "to"].forEach((id) => { if (document.activeElement !== $(`${id}-txt`)) $(`${id}-txt`).value = toDMY($(id).value); });
  // Today shows none of the Deals and Investors lists, and drawing them cost about half its start-up time; they are drawn when their tab opens (setTab).
  const lists = state.tab !== "overview"; state.listsStale = !lists;
  if (lists) { renderKpis(); renderFeed(); renderBoard(); renderInvestors(); } renderRuns(); renderFlows(); renderOverview(); setTitle(); renderSources(); try { drawTabSums(); drawCompCal(); } catch {}
  if (state.tab === "firm") renderFirm();
  if (state.tab === "regulation" && !document.querySelector("#reg-body .regcard, #reg-body .qviews")) renderRegs();
  syncUrl(); glossifyPage();
}

// ---------- Network: which firms appear on the same deal stories ----------
// Built from every loaded story, not the Feed filters. Investors link to the company they bought into or sold;
// a story with no company links its firms to each other (co-investors, or buyer and seller).
const net = { src: null, g: null, sig: "" };
// A link's weight counts its stories and any filed stakes; its label says which.
const edgeW = (ed) => ed.stories.size + ed.stakes.length;
const edgeLabel = (ed) => [ed.stories.size && `${ed.stories.size} stor${ed.stories.size === 1 ? "y" : "ies"} name both`,
  ...ed.stakes.map((h) => `${titleCase(h.holder)} holds ${(+h.pct).toFixed(2)}% (as of ${dmy(h.period_end)})`)].filter(Boolean).join(" · ");
// Descriptions rather than names ("offshore backer", "Malaysian investor", "UAE") would link unrelated deals.
const VAGUE = /^(global|offshore|foreign|overseas|international|institutional|malaysian|polish|mauritius-based|singapore sovereign)\b.*\b(investors?|funds?|lenders?|backers?|company|wealth fund)$|^(uae|japan|qatar|new zealand|nordic countries|usd .*)$/i;
// A firm counts as a company (rather than an investor) when the stories mostly name it as the one invested in.
const isCompany = (n) => n.asTarget > n.asFirm;
function buildNetwork() {
  const nodes = new Map(), edges = new Map(), adj = new Map();
  const node = (name, asTarget) => {
    const nm = (name || "").trim(), k = invKey(nm);
    if (!k || GENERIC.test(nm) || VAGUE.test(nm)) return null;
    const n = nodes.get(k) || { key: k, names: new Map(), stories: new Set(), asTarget: 0, asFirm: 0 };
    n.names.set(nm, (n.names.get(nm) || 0) + 1);
    if (asTarget) n.asTarget++; else n.asFirm++;
    nodes.set(k, n);
    return n;
  };
  const link = (a, b, e, stake) => {
    if (a.key === b.key) return;
    const id = a.key < b.key ? `${a.key}|${b.key}` : `${b.key}|${a.key}`;
    const ed = edges.get(id) || { id, a: a.key, b: b.key, stories: new Set(), stakes: [] };
    if (e) ed.stories.add(e);
    if (stake) ed.stakes.push(stake);
    edges.set(id, ed);
    [[a, b], [b, a]].forEach(([x, y]) => { if (!adj.has(x.key)) adj.set(x.key, new Map()); adj.get(x.key).set(y.key, ed); });
  };
  state.events.forEach((e) => {
    const ps = e.parties.length ? e.parties : e.investor ? [{ name: e.investor, role: "investor" }] : [];
    const tname = e.target || ps.find((p) => p.role === "target")?.name;
    const t = tname ? node(tname, true) : null;
    const firms = new Map();
    ps.filter((p) => p.role !== "target").forEach((p) => { const n = node(p.name, false); if (n && n !== t) firms.set(n.key, n); });
    const all = [...firms.values()];
    [...all, t].forEach((n) => n && n.stories.add(e));
    if (t) all.forEach((f) => link(f, t, e));
    else all.forEach((a, i) => all.slice(i + 1).forEach((b) => link(a, b, e)));
  });
  // Stakes of 1% or more from each company's latest shareholding filing link the holder to the company.
  // Filings use full legal names ("Affle 3i Limited"), so a company joins the stories' firm when the names
  // match once common company words are dropped.
  const coKey = (x) => invKey(x).replace(/\b(solutions|industries|enterprises|technologies|technology|services)\b/g, "").replace(/\s+/g, " ").trim();
  const byCo = new Map([...nodes.values()].map((n) => [coKey(n.key), n]));
  const latest = new Map();
  state.holdings.forEach((h) => { if (!latest.has(h.company) || h.period_end > latest.get(h.company)) latest.set(h.company, h.period_end); });
  state.holdings.filter((h) => h.period_end === latest.get(h.company)).forEach((h) => {
    const co = byCo.get(coKey(h.company)) || node(titleCase(h.company), true), holder = node(titleCase(h.holder), false);
    if (!co || !holder || co === holder) return;
    byCo.set(coKey(co.key), co);
    link(holder, co, null, h);
  });
  nodes.forEach((n) => n.name = [...n.names.entries()].sort((a, b) => (baseKey(b[0]) === n.key) - (baseKey(a[0]) === n.key) || b[1] - a[1] || a[0].length - b[0].length)[0][0]);
  nodes.forEach((n) => n.name = groupName(n.key, n.name));
  return { nodes, edges, adj };
}

// With paged set, the first 5 show and "View more" / "View all" reveal the rest (see the [data-pg] handler).
// Smooth scrolling (Lenis) is off for people who ask for reduced motion; scrolling to the top goes through it when on.
let lenis = null;
function toTop(instant) {
  if (lenis) lenis.scrollTo(0, { immediate: !!instant, duration: 0.8 });
  else scrollTo({ top: 0, behavior: instant ? "auto" : "smooth" });
}
addEventListener("DOMContentLoaded", () => {
  if (window.Lenis && !matchMedia("(prefers-reduced-motion: reduce)").matches) lenis = new Lenis({ autoRaf: true, duration: 1.1, allowNestedScroll: true });
});
const PAGE = 5;
const pgBar = (n) => n > PAGE ? `<div class="pgbar"><span class="sub">Showing ${PAGE} of ${n}</span><button class="link" type="button" data-pg="10">View ${Math.min(10, n - PAGE)} more</button><button class="link" type="button" data-pg="all">View all ${n}</button></div>` : "";
const pgHide = (i, paged) => paged && i >= PAGE ? " hidden data-pi" : "";
function netStories(list, limit = 15, paged = false) {
  const rows = [...list].sort((a, b) => (b.published_at || b.fetched_at) > (a.published_at || a.fetched_at) ? 1 : -1).slice(0, limit);
  const body = `<ul class="slist">${rows.map((e, i) => `<li${pgHide(i, paged)}><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a>
    <div class="sub">${dmy(e.published_at || e.fetched_at)} · ${esc(e.source_name || e.source || "")}${money(e) ? ` · ${esc(money(e))}` : ""}</div></li>`).join("")}</ul>`;
  return paged ? `<div class="pg">${body}${pgBar(rows.length)}</div>` : body;
}

function ensureNet() {
  const sig = `${state.events.length}|${state.holdings.length}`;
  if (net.src !== state.events || net.sig !== sig) {
    net.src = state.events; net.sig = sig; net.g = buildNetwork();
  }
}
// The graph's layout differs on phones; redraw when the window crosses widths.
let netW = innerWidth;
addEventListener("resize", () => { if (innerWidth === netW) return; netW = innerWidth; clearTimeout(net.rt); net.rt = setTimeout(() => { if (state.tab === "firm") renderFirm(); }, 200); });
// ---------- Firm profile (#firm/<key>), opened from any firm name ----------
// A story about a private (unlisted) funding round: seed, Series A-H, growth, bridge or pre-IPO.
const ROUND = /\b(pre-?seed|seed|series [a-h]|pre-series [a-c]|bridge|growth (?:round|capital)|funding round|pre-ipo|venture debt)\b/i;
const CAT_WORDS = { entry: ["investment", "investments"], exit: ["exit", "exits"], fund_launch: ["fund launch", "fund launches"], relocation: ["move", "moves"], outbound: ["outbound investment", "outbound investments"], regulation: ["regulatory update", "regulatory updates"] };
// A small map of one firm and the firms it is linked to: the strongest links around it, and the links among those.
// Shown on every profile. Click a firm to open its own profile. Same input, same picture.
function egoMap(key, el) {
  const { nodes, adj, edges } = net.g, sm = innerWidth < 700, me = nodes.get(key), around = adj.get(key);
  if (!me || !around || !around.size) { el.innerHTML = `<div class="sub" style="padding:6px 2px">No links recorded yet. This firm has not been named alongside another firm, and no stake of 1% or more is on file.</div>`; return; }
  const wt = (e) => e.stories.size + e.stakes.length, deg = (k) => adj.get(k)?.size || 0, cap = sm ? 10 : 18;
  const ranked = [...around.entries()].map(([k, e]) => ({ n: nodes.get(k), w: wt(e) })).filter((x) => x.n).sort((a, b) => b.w - a.w || deg(b.n.key) - deg(a.n.key)).slice(0, cap);
  const list = [me, ...ranked.map((x) => x.n)], keys = new Set(list.map((n) => n.key)), lines = [...edges.values()].filter((e) => keys.has(e.a) && keys.has(e.b));
  const W = sm ? Math.max(300, Math.min(360, innerWidth - 60)) : 900, H = sm ? 460 : 480, cx = W / 2, cy = H / 2;
  const P = list.map((n, i) => { const a = (i - 1) * 6.283 / Math.max(1, list.length - 1) + 0.3, r = Math.min(W, H) * 0.34; return i ? { k: n.key, x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, dx: 0, dy: 0 } : { k: n.key, x: cx, y: cy, dx: 0, dy: 0, fixed: true }; });
  const at = new Map(P.map((q) => [q.k, q])), kk = 0.62 * Math.sqrt(W * H / P.length);
  for (let it = 0; it < 260; it++) {
    const t = W * 0.08 * (1 - it / 260) + 1; P.forEach((q) => { q.dx = 0; q.dy = 0; });
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], b = P[j]; let dx = a.x - b.x, dy = a.y - b.y; const d = Math.hypot(dx, dy) || 0.01, F = kk * kk / d; dx /= d; dy /= d; a.dx += dx * F; a.dy += dy * F; b.dx -= dx * F; b.dy -= dy * F;
    }
    lines.forEach((e) => { const a = at.get(e.a), b = at.get(e.b); let dx = a.x - b.x, dy = a.y - b.y; const d = Math.hypot(dx, dy) || 0.01, F = d * d / kk; dx /= d; dy /= d; a.dx -= dx * F; a.dy -= dy * F; b.dx += dx * F; b.dy += dy * F; });
    P.forEach((q) => { if (q.fixed) return; q.dx += (cx - q.x) * 0.02; q.dy += (cy - q.y) * 0.02; const len = Math.hypot(q.dx, q.dy) || 0.01, m = Math.min(len, t); q.x = Math.min(W - (sm ? 40 : 60), Math.max(sm ? 40 : 60, q.x + q.dx / len * m)); q.y = Math.min(H - 34, Math.max(36, q.y + q.dy / len * m)); });
  }
  const mxe = Math.max(1, ...lines.map(wt)), d0 = Math.max(1, ...list.map((n) => deg(n.key)));
  const rOf = (n) => n.key === key ? (sm ? 16 : 20) : (sm ? 5 : 6) + Math.sqrt(deg(n.key) / d0) * (sm ? 8 : 11);
  const info = (n) => { const q = at.get(n.key), r = rOf(n), label = n.name.length > 22 ? n.name.slice(0, 21) + "…" : n.name, anchor = q.x < (sm ? 80 : 110) ? "start" : q.x > W - (sm ? 80 : 110) ? "end" : "middle", lx = anchor === "start" ? q.x - r : anchor === "end" ? q.x + r : q.x; return { q, r, label, anchor, lx, w: label.length * (sm ? 6.2 : 6.7) }; };
  const placed = [], ly = new Map();
  [...list].sort((a, b) => (b.key === key) - (a.key === key) || deg(b.key) - deg(a.key)).forEach((n) => {
    const { q, r, anchor, lx, w } = info(n), x0 = anchor === "middle" ? lx - w / 2 : anchor === "start" ? lx : lx - w; let pick = q.y - r - 5;
    for (const dy of [-r - 5, r + 15, -r - 20, r + 30]) { const y = q.y + dy, bx = { x0, x1: x0 + w, y0: y - 12, y1: y + 4 }; if (!placed.some((o) => o.x0 < bx.x1 && o.x1 > bx.x0 && o.y0 < bx.y1 && o.y1 > bx.y0)) { pick = y; placed.push(bx); break; } }
    ly.set(n.key, pick);
  });
  const fillOf = (n) => isCompany(n) ? "var(--node-co,var(--muted))" : "var(--entry)";
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(me.name)} and the ${ranked.length} firms it is most linked to">
    <g stroke="var(--muted)" stroke-linecap="round">${lines.map((e) => { const a = at.get(e.a), b = at.get(e.b), c = e.a === key || e.b === key;
      return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke-opacity="${c ? 0.55 : 0.2}" stroke-width="${(0.8 + wt(e) / mxe * 3.5).toFixed(1)}"${e.stories.size ? "" : ' stroke-dasharray="4 3"'}/>`; }).join("")}</g>
    ${list.map((n) => { const { q, r, label, anchor, lx } = info(n), c = n.key === key;
      return `<g ${c ? "" : `class="gm" data-k="${esc(n.key)}" tabindex="0" role="link" style="cursor:pointer"`}>
        <circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${fillOf(n)}" stroke="${c ? "var(--ink)" : "var(--panel)"}" stroke-width="${c ? 3 : 2}"><title>${esc(n.name)} · ${deg(n.key)} linked firm${deg(n.key) === 1 ? "" : "s"}${c ? "" : " · click to open"}</title></circle>
        <text x="${lx.toFixed(1)}" y="${ly.get(n.key).toFixed(1)}" text-anchor="${anchor}" font-size="${sm ? 11 : 12}" font-weight="${c ? 800 : 600}" fill="var(--ink)" paint-order="stroke" stroke="var(--panel)" stroke-width="3">${esc(label)}</text></g>`; }).join("")}
  </svg>
  <div class="flegend" style="padding:0 4px 4px"><span><i style="background:var(--entry)"></i>Investor or buyer</span><span><i style="background:var(--node-co,var(--muted))"></i>Company invested in</span><span>Showing the ${ranked.length} strongest of ${around.size} links · bigger dot = more links · thicker line = more stories · dashed = stake only · click a firm to open its profile</span></div>`;
  const open = (k) => { location.hash = `#firm/${encodeURIComponent(k)}`; };
  el.querySelectorAll(".gm").forEach((g) => { g.onclick = () => open(g.dataset.k); g.onkeydown = (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); open(g.dataset.k); } }; });
}
const egoCard = (id = "ego-map") => `<div class="fcard" style="margin-top:14px"><div class="fhead"><div><h3>Connections map</h3><div class="sub">The firms it is linked to through deal stories and filed stakes, and the links among them</div></div></div><div id="${id}"></div></div>`;

function renderFirm() {
  const box = $("firm-body");
  if (!state.events?.length) { box.innerHTML = skelCards(3); return; }
  ensureNet();
  const n = net.g.nodes.get(net.firm);
  if (!n) { box.innerHTML = noRows("No firm by that name in the stories. Try part of the name.", "net"); return; }
  const list = [...n.stories], cats = {}, priv = list.filter((e) => ROUND.test(e.title)), rest = list.filter((e) => !ROUND.test(e.title));
  let buy = 0, sell = 0, target = 0, big = null, first = null, last = null;
  list.forEach((e) => {
    const ps = e.parties.length ? e.parties : e.investor ? [{ name: e.investor, role: "investor" }] : [];
    const tname = e.target || ps.find((p) => p.role === "target")?.name;
    if (tname && invKey(tname.trim()) === n.key) target++;
    const me = ps.find((p) => invKey((p.name || "").trim()) === n.key), side = (x) => x.role === "seller" ? "sell" : "buy";
    if (!(tname && invKey(tname.trim()) === n.key)) { if (me?.role === "seller") sell++; else buy++; }
    // As on the Investors tab, a deal's amount counts as this firm's only if no other firm is on its side.
    const alone = !me || ps.filter((x) => x.role !== "target" && side(x) === side(me)).length === 1;
    e.event_types.forEach((t) => cats[t] = (cats[t] || 0) + 1);
    const a = amountCr(e);
    if (alone && a && FIRM.has(e.deal_stage) && (!big || a.usd > amountCr(big).usd)) big = e;
    const t = e.published_at || e.fetched_at;
    if (!first || t < first) first = t;
    if (!last || t > last) last = t;
  });
  const links = [...(net.g.adj.get(n.key) || new Map()).entries()].sort((a, b) => b[1].stories.size - a[1].stories.size);
  const tile = (l, v, s) => `<div class="ftile"><div class="l">${l}</div><div class="n">${v}</div>${s ? `<div class="s">${s}</div>` : ""}</div>`;
  const others = [...n.names.keys()].filter((x) => x !== n.name);
  const held = firmStakes(n.key).holds, topHeld = held.reduce((m, h) => !m || h.pct > m.pct ? h : m, null);
  // Stories about the companies this firm holds, even where the firm itself is not named.
  const heldNews = new Set();
  (net.g.adj.get(n.key) || new Map()).forEach((e, k) => { if (e.stakes.length) net.g.nodes.get(k).stories.forEach((x) => { if (!n.stories.has(x)) heldNews.add(x); }); });
  const back = { investors: "Investors", feed: "Feed", flows: "Flows", directory: "Directory" }[net.back] || (net.back === "overview" ? "Home" : "Investors");
  // Who they are, as far as the stories say: the most common investor type and home country.
  const tc = new Map(), cc = new Map();
  list.forEach((e) => { const ps = e.parties.length ? e.parties : e.investor ? [{ name: e.investor }] : []; if (ps.some((x) => invKey((x.name || "").trim()) === n.key)) { if (e.investor_type) tc.set(e.investor_type, (tc.get(e.investor_type) || 0) + 1); if (e.investor_country && invKey(e.investor || "") === n.key) cc.set(e.investor_country, (cc.get(e.investor_country) || 0) + 1); } });
  const top1 = (m) => [...m].sort((x, y) => y[1] - x[1])[0]?.[0], ptype = INV_TYPES[top1(tc)], pcountry = top1(cc);
  const initials = n.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const newest = (a) => [...a].sort((x, y) => (y.published_at || y.fetched_at) > (x.published_at || x.fetched_at) ? 1 : -1);
  const stakes = stakesHtml(n.key), hasStakes = !!String(stakes || "").trim();
  const nPane = (id, l, c, hid) => `<button type="button" data-v="${id}" aria-pressed="${id === "o"}"${hid ? " hidden" : ""}>${l}${c != null ? ` <span class="pf-ct">${c}</span>` : ""}</button>`;
  box.innerHTML = `
    <button class="link backbtn" id="firm-back" type="button">← Back to ${back}</button>
    <div class="pf-head"><div class="pf-av" aria-hidden="true">${esc(initials || "?")}</div>
      <div class="pf-title"><h2>${esc(n.name)}</h2>
        <div class="pf-chips">${ptype ? `<span class="pf-chip">${esc(ptype)}</span>` : ""}${pcountry ? `<span class="pf-chip">${esc(pcountry)}</span>` : ""}${held.length ? `<span class="pf-chip">Holds ${held.length} listed ${held.length === 1 ? "company" : "companies"}</span>` : ""}${target ? `<span class="pf-chip">Invested in by others</span>` : ""}</div>
        <div class="sub">${others.length ? `Also written as ${others.map(esc).join(", ")} · ` : ""}First seen ${dmy(first)} · latest ${dmy(last)}</div></div>
      <div class="pf-actions"><button class="reset" id="firm-feed" type="button">All deals</button>
        <button class="reset" id="firm-tear" type="button">Tear sheet</button></div></div><div class="fl-slot" id="firm-follow"></div>
    <div class="ftiles">
      ${tile("Stories", list.length, Object.entries(cats).map(([k, v]) => `${v} ${(CAT_WORDS[k] || [k, k])[v === 1 ? 0 : 1]}`).join(" · "))}
      ${big ? tile("Largest disclosed deal", esc(money(big)).replace(/\(.*\)/, (x) => x.replace(/ /g, "\u00a0")), esc(big.title)) : ""}
      ${buy || sell ? tile("Role in deals", `${buy} as investor or buyer`, sell ? `${sell} as seller` : "") : ""}
      ${held.length ? tile("Listed companies held (1%+)", held.length, `Filings as of ${dmy(held.reduce((m, h) => h.period_end > m ? h.period_end : m, ""))}`) + tile("Largest stake", `${(+topHeld.pct).toFixed(2)}%`, esc(titleCase(topHeld.company))) : ""}
      ${priv.length ? tile("Private rounds", priv.length, "Unlisted companies") : ""}
      ${target ? tile("As the company invested in", target) : ""}
    </div>
    <div class="seg viewseg" id="firm-views" role="group" aria-label="Profile sections">${nPane("o", "Overview")}${nPane("d", "Deals and news", list.length + heldNews.size)}${nPane("h", "Stakes", null, !hasStakes)}${nPane("l", "Linked firms", links.length, !links.length)}${nPane("x", "Registrations and filings")}</div>
    <div class="fpane" data-p="o">${buy || sell ? `<div id="mb"></div>` : ""}${aboutHtml(n.key)}
      <div class="fcard" style="margin-top:14px"><div class="fhead"><div><h3>Invests alongside</h3><div class="sub">Investors on the same deals, then investors in the same companies.</div></div></div>${alongHtml(n.key, 10)}<details><summary>Show the connections map</summary>${egoCard()}</details></div>
      <div class="fcard" style="margin-top:14px"><div class="fhead"><div><h3>Latest stories</h3><div class="sub">The five newest. Open Deals and news for all ${list.length}.</div></div></div>${list.length ? netStories(newest(list).slice(0, 5), 5, false) : `<div class="sub">No stories.</div>`}</div></div>
    <div class="fpane" data-p="d" hidden>
      ${priv.length ? `<div class="fcard" style="margin-top:4px"><div class="fhead"><div><h3>Private (unlisted) deals</h3><div class="sub">Funding rounds in companies that are not listed, from startup and business news. Amounts are as reported.</div></div></div>${netStories(priv, 200, true)}</div>` : ""}
      <div class="fcard" style="margin-top:14px"><div class="fhead"><h3>Stories</h3></div>${rest.length ? netStories(rest, 200, true) : `<div class="sub" style="margin-top:8px">No other stories.</div>`}</div>
      ${heldNews.size ? `<div class="fcard" style="margin-top:14px"><div class="fhead"><div><h3>News on companies it holds</h3><div class="sub">Stories about the companies it holds a stake in, where this firm is not named</div></div></div>${netStories(heldNews, 50, true)}</div>` : ""}</div>
    <div class="fpane" data-p="h" hidden>${stakes}</div>
    <div class="fpane" data-p="l" hidden><div class="fcard" style="margin-top:4px"><div class="fhead"><div><h3>Linked firms</h3><div class="sub">Named on the same deal stories, or holding a stake. Click one to open its profile.</div></div></div>
      <ul class="pf-links">${links.map(([k, ed]) => `<li><a href="#firm/${encodeURIComponent(k)}">${esc(net.g.nodes.get(k).name)}</a><div class="sub">${esc(edgeLabel(ed))}</div></li>`).join("")}</ul></div></div>
    <div class="fpane" data-p="x" hidden><div id="firm-x"><div class="skl" aria-busy="true"><i></i><i></i><i></i></div></div></div>
    <p class="note">Built from news stories, which may contain errors; check the original article. A link is not an ownership record.</p>`;
  paneSwitch("firm-views", (v) => showPane(box, v));
  egoMap(n.key, $("ego-map"));
  if (buy || sell) part("/part-brief.js", () => mbMount(n.key, n.name, "firm"));   // the meeting brief is for investors, not for companies that were invested in
  $("firm-tear").onclick = () => openTearSheet(n.key);
  part("/follow.js", () => { if (net.firm === n.key && $("firm-follow")) $("firm-follow").innerHTML = ictFollow.button("investor", n.key, n.name); });
  $("firm-back").onclick = () => { location.hash = ""; setTab(net.back && net.back !== "firm" ? net.back : "investors"); toTop(true); };
  $("firm-feed").onclick = () => { $("q").value = n.name; state.types.clear(); location.hash = ""; setTab("feed"); render(); };
  firmXrefs(n);
  setTitle();
}
// ---------- Stakes over 1% from shareholding-pattern filings (added by hand on the Sources tab) ----------
state.holdings = []; state.groups = new Map(); state.registry = new Map(); state.profiles = new Map();
// The same filing can arrive as "Molbio Diagnostics Limited" and "Molbio Diagnostics Ltd". Both take one name, and a holder's stake for a date is kept once.
function oneCompany(rows) {
  const name = new Map(), seen = new Set();
  return rows.map((h) => { const k = h.company.toLowerCase().replace(/\b(limited|ltd)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim(); if (!name.has(k)) name.set(k, h.company); return { ...h, company: name.get(k) }; })
    .filter((h) => { const k = `${h.company}|${h.holder}|${h.period_end}`; return !seen.has(k) && seen.add(k); });
}
async function loadHoldings() {
  try {
    // Pages and the two fact tables are asked for together: one after another took over 40 seconds on a slow line.
    const aliases = loadAliases.p || loadAliases();
    const facts = Promise.all([api("holder_registry?select=*&limit=1000").catch(() => []), api("investor_profiles?select=*&limit=1000").catch(() => [])]);
    state.holdings = await apiAll("shareholdings?select=company,symbol,period_end,holder,category,pct,source", "period_end.desc,company,holder"); try { renderPresets(); } catch {}
    state.holdings = oneCompany(state.holdings);
    await aliases;
    mergeFirms();
    // Facts about each holder: the SEBI register (matched by name) and Wikidata/Wikipedia for the best known.
    const [reg, prof] = await facts;
    state.registry = new Map(reg.map((r) => [invKey(r.holder), r]));
    state.profiles = new Map(prof.filter((r) => r.label).map((r) => [invKey(r.holder), r]));
    net.src = null; // rebuild the graph with the stakes
    if (state.tab === "firm") renderFirm();
    if (state.tab === "investors") renderInvestors();
  } catch { if (!state.holdings.length) state.holdFailed = true; }
  state.holdReady = true;                              // the investor tear sheet waits for this
}
// The latest filing for each company, as rows where this firm is the holder or the company.
function firmStakes(key) {
  const latest = new Map();
  state.holdings.forEach((h) => { if (!latest.has(h.company) || h.period_end > latest.get(h.company)) latest.set(h.company, h.period_end); });
  const cur = state.holdings.filter((h) => h.period_end === latest.get(h.company));
  // Filings use the full legal name ("Lenskart Solutions Limited"); the stories use the short one.
  const co = (x) => invKey(x).replace(/\b(solutions|industries|enterprises|technologies|technology|services|india)\b/g, "").replace(/\s+/g, " ").trim();
  return { holds: cur.filter((h) => invKey(h.holder) === key), heldBy: cur.filter((h) => co(h.company) === co(key)) };
}
// What we know about who the holder is. Each fact comes from the SEBI/NSDL register or from Wikidata and is
// left out when no source has it; nothing is guessed.
function aboutHtml(key) {
  const r = state.registry.get(key), w = state.profiles.get(key);
  if (!r && !w) return "";
  const rows = [], add = (l, v) => { if (v) rows.push(`<div><dt>${l}</dt><dd>${v}</dd></div>`); };
  const place = [w?.headquarters, w?.country].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(", ") || (r?.country ? countryName(r.country) : "");
  add("Type", esc(w?.description || r?.sub_category || ""));
  add("Based in", esc(place));
  add("Founded", esc(w?.inception ? w.inception.slice(0, 4) : w?.site_founded || ""));
  add("Office", w?.site_address && !place.includes(w.site_address) ? esc(w.site_address) : "");
  add("Owner or parent", esc(w?.owner || w?.parent || ""));
  add("Registered in India as an FPI since", r?.reg_year ? `${r.reg_year}${r.category ? ` (Category ${esc(r.category)})` : ""}` : "");
  add("SEBI registration", r ? `${esc(r.reg_no)}${r.valid_upto ? ` · valid until ${dmy(r.valid_upto)}` : ""}${r.status && r.status !== "Registered" ? ` · ${esc(r.status)}` : ""}` : "");
  add("Website", w?.website && /^https?:\/\//.test(w.website) ? `<a href="${esc(w.website)}" target="_blank" rel="noopener">${esc(w.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a>` : "");
  const site = w?.website && /^https?:\/\//.test(w.website) ? w.website : "";
  const social = (w?.site_links || []).filter((u) => /^https:\/\//.test(u)).map((u) => `<a href="${safeUrl(u)}" target="_blank" rel="noopener">${esc((u.match(/\/\/(?:www\.)?([^./]+)/) || [])[1] || "link")}</a>`).join(" · ");
  add("Elsewhere", social);
  const src = [r && "SEBI/NSDL FPI register", site && `<a href="${safeUrl(site)}" target="_blank" rel="noopener">Its website</a>`, w && `<a href="https://www.wikidata.org/wiki/${esc(w.wikidata_id)}" target="_blank" rel="noopener">Wikidata</a>`, w?.wikipedia_url && `<a href="${esc(w.wikipedia_url)}" target="_blank" rel="noopener">Wikipedia</a>`].filter(Boolean).join(" · ");
  return `<div class="fcard about" style="margin-top:14px"><div class="fhead"><h3>About this investor</h3></div>
    <dl>${rows.join("")}</dl>${w?.summary ? `<p class="sub" style="margin:10px 0 0">${esc(w.summary)}</p>` : ""}
    ${w?.site_description && w.site_description.length >= 40 && w.site_description !== w.summary ? `<p class="sub" style="margin:8px 0 0"><b>In its own words</b>${site ? ` (${esc(site.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))})` : ""}: “${esc(w.site_description)}”</p>` : ""}
    <p class="sub" style="margin:8px 0 0">Sources: ${src}${w ? `. Checked ${dmy(w.checked_at)}` : ""}. Only facts found in these sources are shown.</p></div>`;
}
function stakesHtml(key) {
  const { holds, heldBy } = firmStakes(key);
  if (!holds.length && !heldBy.length) return "";
  const kOf = new Map();
  net.g?.adj.get(key)?.forEach((e, k) => e.stakes.forEach((x) => kOf.set(x, k)));
  const row = (name, h) => `<tr><td>${(kOf.get(h) || (name === h.holder && invKey(h.holder))) ? `<a href="#firm/${encodeURIComponent(kOf.get(h) || invKey(h.holder))}">${esc(name)}</a>` : name === h.company ? coLink(h.company, titleCase(h.company)) : esc(name)}${h.source === "nse_rss" ? ` <span class="sub" title="Read automatically from the filing; not checked by hand">auto</span>` : ""}</td><td class="num">${(+h.pct).toFixed(2)}%</td><td>${dmy(h.period_end)}</td></tr>`;
  const table = (head, rows) => `<div class="pg"><div class="ftable-wrap" style="margin-top:8px"><table class="ftable"><thead><tr><th>${head}</th><th class="num">Stake</th><th>As of</th></tr></thead><tbody>${rows.map((r, i) => r.replace("<tr>", `<tr${pgHide(i, true)}>`)).join("")}</tbody></table></div>${pgBar(rows.length)}</div>`;
  return `<div class="fcard" style="margin-top:14px"><div class="fhead"><div><h3>Stakes over 1%</h3><div class="sub">From the company's quarterly shareholding-pattern filing</div></div></div>
    ${holds.length ? table("Company", holds.sort((a, b) => b.pct - a.pct).map((h) => row(h.company, h))) : ""}
    ${heldBy.length ? table("Shareholder", heldBy.sort((a, b) => b.pct - a.pct).map((h) => row(h.holder, h))) : ""}</div>`;
}

// Reads a shareholding-pattern XBRL file without relying on exact element names, which differ between
// taxonomy versions: facts are grouped by context, and a context with a shareholder name, a share count and a
// percentage is one holder. The owner checks every row before saving.
function parseShp(text) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("This is not an XML file.");
  const ctx = new Map();
  for (const c of doc.getElementsByTagNameNS("*", "context")) {
    const p = c.getElementsByTagNameNS("*", "instant")[0] || c.getElementsByTagNameNS("*", "endDate")[0];
    const dims = [...c.getElementsByTagNameNS("*", "explicitMember"), ...c.getElementsByTagNameNS("*", "typedMember")]
      .map((m) => `${m.getAttribute("dimension") || ""} ${m.textContent.trim()}`).join(" ");
    ctx.set(c.getAttribute("id"), { period: p?.textContent.trim() || "", dims });
  }
  const facts = new Map();
  for (const el of doc.documentElement.children) {
    const ref = el.getAttribute("contextRef");
    if (!ref || !el.textContent.trim()) continue;
    // NSE files keep a holder's name under "D_<Category>_Context15" and its shares and percentage under
    // "<Category>_Context15": pair them by the shared part.
    const key = ref.replace(/^D_/, "");
    if (!facts.has(key)) facts.set(key, {});
    facts.get(key)[el.localName] = el.textContent.trim();
  }
  const pick = (g, ...res) => { for (const re of res) for (const k in g) if (re.test(k)) return g[k]; return ""; };
  const any = (...res) => { for (const re of res) for (const g of facts.values()) for (const k in g) if (re.test(k)) return g[k]; return ""; };
  const rows = [];
  facts.forEach((g, ref) => {
    const holder = pick(g, /^NameOf(The)?Shareholders?$/i, /NameOf(The)?Shareholder|ShareholderName|NameOfTheEntity$/i);
    const pct = parseFloat(pick(g, /ShareholdingAsAPercentage|AsAPercentageOfTotal/i, /Percent/i));
    if (!holder || !Number.isFinite(pct)) return;
    const shares = parseFloat(pick(g, /^NumberOfFullyPaidUpEquityShares/i, /^NumberOfShares$/i).replace(/,/g, ""));
    const where = `${ref.replace(/_Context\d*I?$/, "")} ${(ctx.get(ref) || ctx.get("D_" + ref))?.dims || ""}`;
    const category = where.replace(/Member\b/g, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[^A-Za-z]+/g, " ").match(/foreign portfolio[a-z ]*|foreign[a-z ]*|insurance[a-z ]*|mutual fund[a-z ]*|bodies corporate|promoter[a-z ]*|individual[a-z ]*/i)?.[0].trim() || "";
    rows.push({ holder, pct, shares: Number.isFinite(shares) ? shares : null, category, foreign: /foreign|fpi|fii|overseas/i.test(where) });
  });
  // Some filings store 1.23% as 0.0123.
  if (rows.length && rows.every((r) => r.pct <= 1)) rows.forEach((r) => r.pct = +(r.pct * 100).toFixed(4));
  const periods = [...ctx.values()].map((c) => c.period).filter(Boolean).sort();
  const date = any(/DateOfReport|PeriodEnd|QuarterEnd|ShareholdingPatternAsOn/i) || periods[periods.length - 1] || "";
  return {
    company: any(/^NameOfTheCompany$|NameOfTheListedEntity|^NameOfCompany$/i, /CompanyName|EntityName/i),
    symbol: any(/^Symbol$|NSESymbol|ScripSymbol/i, /ScripCode/i),
    period_end: /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : "",
    rows: rows.filter((r) => r.pct >= 1).sort((a, b) => b.pct - a.pct),
  };
}
$("shp-file").addEventListener("change", async () => {
  const files = [...$("shp-file").files], out = $("shp-out");
  if (!files.length) return;
  out.innerHTML = `<p style="margin:10px 0"><span class="stbadge run">Reading ${files.length} file${files.length === 1 ? "" : "s"}…</span></p>`;
  if (state.events.length) ensureNet();
  const items = [];
  for (const f of files) {
    try {
      const p = parseShp(await f.text());
      // Use the name the stories already know ("Lenskart" for "Lenskart Solutions Limited") so the profile finds it.
      const filed = p.company, ck = invKey(filed);
      const known = [...(net.g?.nodes.values() || [])].filter((n) => ck === n.key || ck.startsWith(n.key + " ")).sort((a, b) => b.key.length - a.key.length)[0];
      if (known) p.company = known.name;
      items.push({ f, p, filed, known });
    } catch (e) { items.push({ f, err: e.message }); }
  }
  const ok = items.filter((x) => x.p?.rows.length);
  out.innerHTML = `<p class="sub" style="margin:10px 0">${ok.length} of ${files.length} file${files.length === 1 ? "" : "s"} have named holders of 1% or more. Foreign holders are ticked. Check names and stakes against the filings before saving.</p>` +
    items.map((x, n) => !x.p?.rows.length
      ? `<div class="shpbad"><span class="stbadge ${x.err ? "bad" : "warn"}">${x.err ? "✕ Invalid XBRL file" : "! No holders ≥1%"}</span> <b>${esc(x.f.name)}</b> <span class="sub">${esc(x.err || "Read fine, but no named holders with 1% or more.")}</span></div>`
      : `<details class="shpf" data-n="${n}" ${items.length <= 3 ? "open" : ""}><summary><span class="stbadge ok">✓ Parsed ${/nse/i.test(x.f.name) ? "NSE" : /bse/i.test(x.f.name) ? "BSE" : ""} XBRL</span> <b>${esc(x.p.company || x.f.name)}</b> · quarter ending ${esc(x.p.period_end || "?")} · <span class="shpc">${x.p.rows.filter((r) => r.foreign).length}</span> of ${x.p.rows.length} ticked <span class="sub">(${esc(x.f.name)})</span></summary>
        <div class="filters" style="margin:10px 0">
          <label>Company <input type="text" class="shp-co" value="${esc(x.p.company)}" style="width:16em" autocomplete="off"></label>
          <label>Symbol <input type="text" class="shp-sym" value="${esc(x.p.symbol)}" style="width:7em" autocomplete="off"></label>
          <label>Quarter ending <input type="date" class="shp-date" value="${esc(x.p.period_end)}"></label></div>
        ${x.known && x.filed !== x.known.name ? `<p class="sub" style="margin:-4px 0 8px">Filed as "${esc(x.filed)}"; saved as "${esc(x.known.name)}" to match the stories. Change it above if that is wrong.</p>` : ""}
        <div class="ftable-wrap"><table class="ftable"><thead><tr><th>Save</th><th>Shareholder</th><th>Category in the file</th><th class="num">Shares</th><th class="num">Stake</th></tr></thead><tbody>
          ${x.p.rows.map((r, i) => `<tr><td><input type="checkbox" data-i="${i}" ${r.foreign ? "checked" : ""} aria-label="Save ${esc(r.holder)}"></td><td>${esc(r.holder)}</td><td>${esc(r.category || "—")}</td><td class="num">${r.shares == null ? "—" : r.shares.toLocaleString("en-IN")}</td><td class="num">${r.pct.toFixed(2)}%</td></tr>`).join("")}
        </tbody></table></div></details>`).join("") +
    (ok.length ? `<p style="margin:12px 0 0"><button class="reset" id="shp-save" type="button">Save all ticked rows</button> <span class="sub" id="shp-msg" role="status" aria-live="polite"></span></p>` : "") +
    (ok.length < items.length ? `<p class="sub" style="margin:10px 0 0">${items.length - ok.length} file${items.length - ok.length === 1 ? "" : "s"} could not be used. Shareholding XBRL files come from the company's page on NSE or BSE (Shareholding Pattern, XBRL link). <button class="reset" type="button" data-nores="file">Choose other files</button></p>` : "");
  out.querySelectorAll(".shpf").forEach((d) => d.addEventListener("change", () => { d.querySelector(".shpc").textContent = d.querySelectorAll("input[data-i]:checked").length; }));
  $("shp-save")?.addEventListener("click", async () => {
    if (!dir.ownerKey) { $("shp-msg").textContent = "Open the site with your owner link first."; return; }
    const msg = [], skipped = [];
    let saved = 0, done = 0;
    for (const d of out.querySelectorAll(".shpf")) {
      const x = items[+d.dataset.n];
      const rows = [...d.querySelectorAll("input[data-i]:checked")].map((c) => x.p.rows[+c.dataset.i]).map(({ holder, category, shares, pct }) => ({ holder, category, shares, pct }));
      const body = { key: dir.ownerKey, company: d.querySelector(".shp-co").value.trim(), symbol: d.querySelector(".shp-sym").value.trim(), period_end: d.querySelector(".shp-date").value, file: x.f.name, rows };
      if (!rows.length) continue;
      if (!body.company || !body.period_end) { skipped.push(`${x.f.name} (company or quarter missing)`); continue; }
      $("shp-msg").textContent = `Saving ${++done}…`;
      try {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/holdings`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        if (!res.ok) throw new Error(await res.text());
        saved += (await res.json()).saved; d.open = false; d.classList.add("shpdone");
      } catch (e) { skipped.push(`${x.f.name} (${e.message})`); }
    }
    $("shp-msg").textContent = `Saved ${saved} rows from ${done - skipped.length} file${done - skipped.length === 1 ? "" : "s"}.${skipped.length ? ` Not saved: ${skipped.join("; ")}` : ""}`;
    loadHoldings();
  });
});

// ---------- What changed: this month so far against the same point last month ----------
const monthName = (y, m) => new Date(y, m, 1).toLocaleString("en-GB", { month: "long" });
function dealsLine() {
  // In the first days of a month a month-to-date count says little, so report the last full month against the one before it.
  const now = new Date(), day = now.getDate(), early = day < 8, y = now.getFullYear(), m = now.getMonth() - (early ? 1 : 0);
  const lastDay = (yy, mm) => new Date(yy, mm + 1, 0).getDate();
  const cap = state.events.filter((e) => (e.flow_kind || "capital") === "capital");
  const span = (a, b) => cap.filter((e) => { const t = when(e); return t >= a && t <= b; });
  const cnt = (rows, t) => rows.filter((e) => e.event_types.includes(t)).length;
  // Same rule as "The last 30 days": agreed or completed investments with an amount, leaving out outsized pledges.
  const val = (rows) => uniqueDeals(rows.filter((e) => e.event_types.includes("entry") && FIRM.has(e.deal_stage) && isNamedDeal(e)))
    .reduce((a, e) => { const x = amountCr(e); return a + (x && x.usd <= 10000 ? x.cr : 0); }, 0);
  const cur = early ? span(new Date(y, m, 1), new Date(y, m, lastDay(y, m), 23, 59, 59)) : span(new Date(y, m, 1), now);
  const prev = span(new Date(y, m - 1, 1), new Date(y, m - 1, early ? lastDay(y, m - 1) : Math.min(day, lastDay(y, m - 1)), 23, 59, 59));
  const ci = cnt(cur, "entry"), ce = cnt(cur, "exit"), pi = cnt(prev, "entry"), pe = cnt(prev, "exit"), v = val(cur);
  const vs = ci > pi ? "up from" : ci < pi ? "down from" : "level with";
  const sx = (n) => `sale${n === 1 ? "" : "s"} or exit${n === 1 ? "" : "s"}`;
  return `${early ? "In" : "So far in"} ${monthName(y, m)}: <b>${ci} investment${ci === 1 ? "" : "s"}</b> into India${v ? ` (${bothT(v)} agreed or completed)` : ""} and <b>${ce} ${sx(ce)}</b>, ${vs} ${pi} investment${pi === 1 ? "" : "s"} and ${pe} ${sx(pe)} ${early ? "in" : "by this date in"} ${monthName(y, m - 1)}.`;
}
function fpiLine() {
  const d = flows.daily;
  if (!d.length) return "";
  const last = d[d.length - 1], ym = last.day.slice(0, 7), dd = last.day.slice(8);
  const p = new Date(`${ym}-01T00:00:00`); p.setMonth(p.getMonth() - 1);
  const pym = dayStr(p).slice(0, 7), mn = (s) => monthName(+s.slice(0, 4), +s.slice(5, 7) - 1);
  const cur = d.filter((x) => x.day.startsWith(ym)).reduce((a, x) => a + x.Total, 0);
  // Once the data's month is over, it is a full month: compare it with the whole month before, not "so far".
  const done = ym < dayStr(new Date()).slice(0, 7);
  const before = d.filter((x) => x.day.startsWith(pym) && (done || x.day.slice(8) <= dd));
  const amt = (n) => bothT(Math.abs(n));
  let t = `FPIs <b>${cur < 0 ? "have taken out" : "have put in"} ${amt(cur)}</b> ${done ? "in" : "so far in"} ${mn(ym)} (to ${toDMY(last.day)})`;
  if (before.length) { const b = before.reduce((a, x) => a + x.Total, 0); t += `, against ${b < 0 ? "an outflow" : "an inflow"} of ${amt(b)} ${done ? "in" : "by the same date in"} ${mn(pym)}`; }
  return `${t}.`;
}

// ---------- Following: kept on this device only; follow.js owns the list, the daily email needs only the firm keys ----------
const follows = () => { try { return JSON.parse(load("ict-follow")).map((x) => x?.k === "investor" ? x.id : x).filter((x) => typeof x === "string"); } catch { return []; } };
const isNew = (e) => !!state.prevVisit && new Date(e.fetched_at || e.published_at) > new Date(state.prevVisit);
const newest = (a, b) => (b.published_at || b.fetched_at) > (a.published_at || a.fetched_at) ? 1 : -1;
function renderFollowing() { if ((load("ict-follow") || "[]") !== "[]") part("/follow.js", () => ictFollow.list($("ov-follow"))); }

// ---------- Where the money comes from and goes: investor country and sector ----------
const COUNTRY = { usa: "United States", us: "United States", "u.s.": "United States", "united states of america": "United States", uk: "United Kingdom", "u.k.": "United Kingdom", "united arab emirates": "UAE", "the netherlands": "Netherlands", korea: "South Korea", "republic of korea": "South Korea" };
const MULTILATERAL = /^(world bank|ibrd|ifc|international finance corporation|asian development bank|adb|aiib|asian infrastructure investment bank|new development bank)\b/i;   // owned by many governments, so no home country
const countryOf = (e) => { if (MULTILATERAL.test((e.investor || "").trim())) return null; const c = (e.investor_country || "").trim(); return c ? COUNTRY[c.toLowerCase()] || c : null; };
// Indian investors are outbound capital, not a source of foreign money: left out of "home country" breakdowns (they are under Going abroad).
const foreignCountryOf = (e) => { const c = countryOf(e); return c && c !== "India" ? c : null; };
// The stories carry no sector, so it is read from the company and headline; checked in this order.
const SECTORS = [
  ["Healthcare", /hospital|health|pharma|diagnostic|clinic|medic|ivf|life ?science|biotech/i],
  ["Financial services", /bank|financ|fintech|insur|nbfc|payment|wealth|\bamc\b|asset manag|funds? manag|broking|lend|credit|stock exchange|mutual fund|paytm|securities/i],
  ["Energy and renewables", /renewable|solar|wind|power|energy|green|battery|\bev\b|electric|hydrogen|smart meter/i],
  ["Infrastructure and real estate", /infra|invit|highway|road|port\b|airport|logistic|warehous|real estate|realty|propert|data cent|mall|hotel|tower/i],
  ["Technology and internet", /tech|software|\bai\b|saas|digital|platform|internet|semiconductor|cloud|telecom|\bjio\b/i],
  ["Consumer and retail", /retail|consumer|food|beverage|fashion|jewel|beauty|restaurant|coffee|brand|e-?commerce|grocer|dairy|milk|eyewear|lenskart|apparel|houseware/i],
  ["Industrial and manufacturing", /manufactur|engineering|\bauto|chemical|steel|cement|precision|industrial|alumin|glass|explosive|defen[cs]e|drone|aerospace/i],
];
const sectorOf = (e) => (SECTORS.find(([, re]) => re.test(`${e.target || ""} ${e.title} ${e.summary || ""}`)) || ["Other"])[0];
function renderBreakdown() {
  const since = Date.now() - 90 * 864e5;
  const rows = state.events.filter((e) => (e.flow_kind || "capital") === "capital" && when(e) >= since);
  const tally = (f) => {
    const m = new Map();
    rows.forEach((e) => { const k = f(e); if (k) m.set(k, (m.get(k) || 0) + 1); });
    return [...m.entries()].filter(([k]) => k !== "Other").sort((a, b) => b[1] - a[1]).slice(0, 8);
  };
  const noSector = rows.filter((e) => sectorOf(e) === "Other").length;
  const col = (title, list, kind) => {
    const mx = list[0]?.[1] || 1;
    return `<div><h4 class="bkh">${title}</h4>${list.map(([k, n]) => `<button class="bkrow" type="button" data-${kind}="${esc(k)}"><span>${esc(k)}</span><span class="bkbar"><i style="width:${n / mx * 100}%"></i></span><b>${n}</b></button>`).join("") || `<div class="sub">No deals yet.</div>`}</div>`;
  };
  $("ov-break").innerHTML = `<div class="bkcols">${col("Foreign investor's home country", tally(foreignCountryOf), "country")}${col("Sector, read from the headline", tally(sectorOf), "sector")}</div>${noSector ? `<p class="note">${nfmt(noSector)} deals have no clear sector in the headline and are not shown.</p>` : ""}`;
}
$("ov-break").addEventListener("click", (ev) => {
  const b = ev.target.closest(".bkrow");
  if (!b) return;
  state.country = b.dataset.country || null; state.sector = b.dataset.sector || null; state.story = null;
  state.types.clear(); setTab("feed"); render(); toTop(true);
});

// ---------- Shareable links: the address keeps the tab and filters ----------
const URL_FIELDS = ["q", "preset", "from", "to", "source", "region", "stage", "flow"], URL_DEFAULT = { preset: "all", flow: "capital" };
// The Flows tab and the directories keep their filters in the address too.
const sct = { s: null };   // the sector page being read
const cty = { c: null };   // the country page being read, as it appears in the address
// An address can open this page before the later scripts (loadScript) have been read, so it waits for the whole page.
function openSector() {
  if (document.readyState === "loading") { addEventListener("DOMContentLoaded", openSector, { once: true }); return; }
  part("/sector.js", () => ictSector.draw(sct.s).then(() => pageDrawn("sector-body")), "sector-body");
}
function openCountry() {
  if (document.readyState === "loading") { addEventListener("DOMContentLoaded", openCountry, { once: true }); return; }
  loadScript("/country.js").then(() => ictCountry.draw(cty.c)).catch((e) => { console.error(e); $("country-body").innerHTML = `<div class="empty">The page did not load. Reload to try again.</div>`; }).then(() => pageDrawn("country-body"));
}
const FLOW_PRESET0 = $("fpreset").value, ISO_DAY = /^\d{4}-\d\d-\d\d$/;
const DIR_URL = { fpi: [["dq", "dq"], ["dc", "dcountry-f"], ["dk", "dcat-f"], ["dy", "dyear-f"]], ifsca: [["is", "iq2"], ["ig", "icat2"], ["it", "itype2"]] };
// Country and sector pages have an address of their own: /countries/japan, /sectors/healthcare.
const PAGE_PATH = /^\/(countries|sectors)(?:\/([a-z-]*))?\/?$/i;
const pagePath = () => state.tab === "country" && cty.c ? `/countries/${cty.c}` : state.tab === "sector" ? `/sectors${sct.s ? `/${sct.s}` : ""}` : null;
const SITE_TITLE = document.title.startsWith("Indian Capital Tracker") ? document.title : "Indian Capital Tracker";
// The text the server sent for this page covers the screen until the page itself is drawn.
function pageDrawn(id) { const w = $("tear-wait"); if (w && !/^\/(investors|companies)\//.test(location.pathname) && $(id).querySelector(".cty-h,.empty")) w.remove(); }
function syncUrl() {
  if (!state.urlReady) return;
  const p = new URLSearchParams();
  if (!["overview", "firm", "health"].includes(state.tab)) p.set("tab", state.tab);
  URL_FIELDS.forEach((id) => {
    const v = $(id).value;
    if (!v || v === (URL_DEFAULT[id] || "") || ((id === "from" || id === "to") && $("preset").value !== "custom")) return;
    p.set(id, v);
  });
  if (state.types.size) p.set("type", [...state.types].join(","));
  ["country", "sector", "story"].forEach((k) => state[k] && p.set(k, state[k]));
  if (state.sort) p.set("sort", state.sort);
  if (state.itypes) p.set("itype", [...state.itypes].join(","));
  if (URL_CCY || CCY !== "INR") p.set("currency", CCY);
  if (state.tab === "country" && cty.c) p.set("c", cty.c);
  if (state.tab === "sector" && sct.s) p.set("s", sct.s);
  if (state.tab === "regulation" && regs.link) p.set("story", regs.link);
  if (state.tab === "flows") {
    const fp = $("fpreset").value;
    if (fp && fp !== FLOW_PRESET0) p.set("fp", fp);
    if (fp === "custom") { if ($("ffrom").value) p.set("ff", $("ffrom").value); if ($("fto").value) p.set("ft", $("fto").value); }
    if (flows.seg !== "Total") p.set("fs", flows.seg);
    if (flows.dseg !== "sector") p.set("fd", flows.dseg);
  }
  if (state.tab === "directory" || state.tab === "gift") (DIR_URL[dir.view] || []).forEach(([k, id]) => { const v = $(id) && $(id).value; if (v) p.set(k, v); });
  try { sessionStorage.setItem("ict-view", p.toString()); } catch {}
  // A new tab gets its own history entry so Back returns to the previous one; filter changes only update the current entry.
  const tabParam = p.get("tab") || "", newTab = state.lastTabParam !== undefined && state.lastTabParam !== tabParam && !state.popping;
  state.lastTabParam = tabParam;
  const sheet = /^\/(investors|companies)\//.test(location.pathname), own = sheet ? null : pagePath();   // an open investor or company page keeps its address
  if (own) ["tab", "c", "s"].forEach((k) => p.delete(k));
  const s = p.toString(), url = (own || (PAGE_PATH.test(location.pathname) ? "/" : location.pathname)) + (s ? `?${s}` : "") + location.hash;
  if (url !== location.pathname + location.search + location.hash) history[newTab ? "pushState" : "replaceState"](null, "", url);
}
function applyUrl(fromPop) {
  // After a reload or back navigation with no filters in the address (rotation, a backgrounded phone tab), bring back this session's last view.
  let saved = "";
  try { const nav = performance.getEntriesByType("navigation")[0]; if (!fromPop && !location.search && nav && nav.type !== "navigate") saved = sessionStorage.getItem("ict-view") || ""; } catch {}
  const own = PAGE_PATH.exec(location.pathname), p = new URLSearchParams(location.search || (own ? "" : saved));
  if (own) { const c = own[1].toLowerCase() === "countries"; p.set("tab", c ? "country" : "sector"); if (own[2]) p.set(c ? "c" : "s", own[2]); else if (!c) sct.s = null; }
  const setSel = (id, v) => { const e = $(id); if (e.tagName !== "SELECT") { e.value = v; return; } const o = [...e.options].find((o) => o.value.toLowerCase() === String(v).toLowerCase() || o.text.toLowerCase() === String(v).toLowerCase()); if (o) e.value = o.value; };   // ?region=Gulf and ?region=gulf both work
  URL_FIELDS.forEach((id) => { if (p.has(id)) setSel(id, p.get(id)); else if (fromPop) $(id).value = URL_DEFAULT[id] || ""; });
  if (p.has("preset") && p.get("preset") !== "custom") applyPreset();
  if (p.get("type")) state.types = new Set(p.get("type").split(",").map((t) => t.trim().toLowerCase()).filter((t) => TYPES[t]));
  ["country", "sector", "story"].forEach((k) => state[k] = p.get(k) || null);
  if (p.get("s")) sct.s = p.get("s").toLowerCase().replace(/[^a-z-]/g, "");
  if (p.get("c")) cty.c = p.get("c").toLowerCase().replace(/[^a-z-]/g, "");
  state.sort = p.get("sort") === "big" ? "big" : null;
  state.itypes = p.get("itype") ? new Set(p.get("itype").split(",")) : null;
  if (p.get("ri") && ["FPI", "FDI", "FVCI"].includes(p.get("ri"))) regs.instrument = p.get("ri");
  try {
    const fp = p.get("fp"), ok = fp && [...$("fpreset").options].some((o) => o.value === fp);
    if (ok) { $("fpreset").value = fp; if (fp === "custom") { $("ffrom").value = ISO_DAY.test(p.get("ff") || "") ? p.get("ff") : ""; $("fto").value = ISO_DAY.test(p.get("ft") || "") ? p.get("ft") : ""; } }
    else if (fromPop) $("fpreset").value = FLOW_PRESET0;
    const fsb = [...document.querySelectorAll("#fseg button")].find((b) => b.dataset.s === p.get("fs")); flows.seg = fsb ? fsb.dataset.s : "Total";
    document.querySelectorAll("#fseg button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.s === flows.seg)));
    flows.dseg = p.get("fd") === "state" ? "state" : "sector";
    document.querySelectorAll("#dseg button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.s === flows.dseg)));
    syncTf();
    const view = p.get("tab") === "gift" ? "ifsca" : "fpi", pend = {};
    Object.entries(DIR_URL).forEach(([vw, list]) => list.forEach(([k, id]) => {
      const v = vw === view ? p.get(k) : null, el = $(id); if (!el) return;
      if (el.tagName === "SELECT") { if (v != null) pend[id] = v; else if (fromPop) el.value = ""; } else el.value = v || "";
    }));
    dir.urlPend = Object.keys(pend).length ? pend : null;
  } catch (e) { console.error(e); }
  const tab = (p.get("tab") && (OLD_TABS[p.get("tab")] || p.get("tab"))) || (state.story || state.country || state.sector ? "feed" : null) || (fromPop ? "overview" : null);
  if (tab && tab !== "health" && tab !== "firm" && $(`tab-${tab === "gift" ? "directory" : tab}`)) setTab(tab);
  state.urlReady = true;
  syncUrl();
  if (fromPop) { try { render(); } catch {} }
}
addEventListener("popstate", () => { if (!state.urlReady) return; state.popping = true; try { applyUrl(true); } finally { state.popping = false; } });
async function copyLink(url, btn) {
  const was = btn.textContent;
  try { await navigator.clipboard.writeText(url); btn.textContent = "Link copied"; } catch { prompt("Copy this link", url); }
  setTimeout(() => btn.textContent = was, 2000);
}
// Every page can be linked or cited: the link carries the tab and filters; the citation names the page, link and access date.
$("cp-link").addEventListener("click", () => { syncUrl(); copyLink(location.href, $("cp-link")); });
$("cp-cite").addEventListener("click", () => { syncUrl(); copyLink(`Indian Capital Tracker, "${$("ptitle").textContent}", ${location.origin}${location.pathname}${location.search}, accessed ${toDMY(dayStr(new Date()))}.`, $("cp-cite")); });
["feed", "board", "fnote-slot"].forEach((id) => $(id).addEventListener("click", (ev) => {
  const s = ev.target.closest("[data-share]"), c = ev.target.closest("[data-clear]");
  if (s) copyLink(`${location.origin}/?story=${encodeURIComponent(s.dataset.share)}`, s);
  else if (c) { c.dataset.clear.split(",").forEach((k) => state[k] = null); render(); }
}));
// The narrowing that comes from a shared link or the Home breakdown, shown above the feed so it can be cleared.
function feedNotice() {
  if (state.story) return `<div class="fnote">Showing one shared story. <button class="link" data-clear="story">Show all stories</button></div>`;
  const on = [state.country && `investor from <b>${esc(state.country)}</b>`, state.sector && `sector <b>${esc(state.sector)}</b>`].filter(Boolean);
  return "";
}

// ---------- Jargon explained ----------
const GLOSSARY = {
  "FPI": "Foreign portfolio investor. A foreign fund or institution registered with SEBI to buy Indian shares and bonds as investments, holding under 10% of any one company.",
  "FDI": "Foreign direct investment. A foreign company or investor taking a lasting stake, usually 10% or more of a company, or setting up a business in India.",
  "ODI": "Overseas direct investment. Money Indian companies put into joint ventures or subsidiaries abroad, as equity, loans or guarantees. RBI reports it monthly.",
  "JV": "Joint venture. A company the investor owns together with other partners.",
  "WOS": "Wholly owned subsidiary. A company the investor owns outright.",
  "GIFT City": "Gujarat International Finance Tec-City, near Gandhinagar. Its IFSC zone is treated as offshore, so funds there can pool global money in dollars.",
  "IFSC": "International Financial Services Centre. The zone inside GIFT City that runs on offshore-style rules: foreign currency, its own regulator, tax breaks.",
  "IFSCA": "International Financial Services Centres Authority. The single regulator for GIFT City (IFSC); it licenses the fund managers, banks and insurers there.",
  "NSDL": "National Securities Depository Ltd. Publishes daily FPI buying and selling, and the register of every FPI.",
  "DPIIT": "Department for Promotion of Industry and Internal Trade. Publishes India's official FDI figures each quarter.",
  "SEBI": "Securities and Exchange Board of India. Regulates the stock markets and registers FPIs.",
  "Block deal": "A large trade agreed between two parties and done in a separate window on the exchange, outside normal trading.",
  "Bulk deal": "A day's trading in which one buyer or seller deals in more than 0.5% of a listed company's shares.",
  "VRR": "Voluntary Retention Route. Lets FPIs buy Indian debt with fewer limits, in return for keeping the money invested for a minimum period.",
  "FAR bond": "Fully Accessible Route bond. A government bond that foreign portfolio investors can buy with no limit.",
  "FVCI": "Foreign venture capital investor. A foreign fund registered with SEBI to invest in Indian venture capital funds and unlisted start-ups, under its own SEBI regulations and separate from the FPI route.",
  "Category I FPI": "The lowest-risk FPI category in SEBI's rules: mainly government and government-related investors such as central banks and sovereign wealth funds, and some tightly regulated institutions.",
  "Category II FPI": "The broader FPI category in SEBI's rules: regulated funds, and other foreign investors that do not fall in Category I.",
  "FAR": "Fully Accessible Route. Government bonds that FPIs can buy with no limit.",
  "InvIT": "Infrastructure investment trust. Owns roads, power lines or similar assets and pays their income out to unit holders.",
  "OFS": "Offer for sale. Existing shareholders sell shares, through the exchange or inside an IPO; the company raises no new money.",
  "QIP": "Qualified institutional placement. A listed company raises money by selling new shares directly to large institutions.",
  "AIF": "Alternative investment fund. A private pooled fund registered with SEBI in India, such as private equity, venture capital or hedge funds.",
};
const GLOSS_RE = new RegExp(`\\b(${Object.keys(GLOSSARY).sort((a, b) => b.length - a.length).map((k) => k.replace(/ /g, "\\s")).join("|")})s?\\b`, "g");
// Underlines the first mention of each term in an element's text, leaving links and buttons alone.
function glossify(root) {
  if (!root) return;
  const seen = new Set([...root.querySelectorAll("jargon-term")].map((x) => x.getAttribute("term"))), walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => n.parentElement.closest("jargon-term,abbr,a,button,select,option,input,svg,script,style") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  const nodes = [];
  while (walk.nextNode()) nodes.push(walk.currentNode);
  nodes.forEach((t) => {
    GLOSS_RE.lastIndex = 0;
    let m, last = 0, out = null;
    while ((m = GLOSS_RE.exec(t.data))) {
      const key = Object.keys(GLOSSARY).find((k) => k.toLowerCase() === m[1].replace(/\s+/g, " ").toLowerCase());
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out = out || document.createDocumentFragment();
      out.append(t.data.slice(last, m.index));
      const a = document.createElement("jargon-term");
      a.setAttribute("term", key); a.textContent = m[0];
      out.append(a);
      last = m.index + m[0].length;
    }
    if (out) { out.append(t.data.slice(last)); t.replaceWith(out); }
  });
}
// "/" jumps to the search box (Ctrl/Cmd+K opens the quick-search palette).
document.addEventListener("keydown", (ev) => {
  if (ev.key === "/" && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)) { ev.preventDefault(); cmdk.open(); }
});
// <jargon-term term="ODI">ODI</jargon-term>: a focusable term with one shared tooltip. Hover or focus shows it; on touch, tap; Esc or tapping elsewhere closes it.
class JargonTerm extends HTMLElement {
  connectedCallback() { if (this.dataset.ready) return; this.dataset.ready = "1"; this.tabIndex = 0; if (!this.hasAttribute("term")) this.setAttribute("term", this.textContent.trim()); }
}
customElements.define("jargon-term", JargonTerm);
var jt = { el: null, cur: null, by: "" };
function jtShow(t) {
  const key = Object.keys(GLOSSARY).find((k) => k.toLowerCase() === (t.getAttribute("term") || "").toLowerCase()); if (!key) return;
  if (!jt.el) { jt.el = document.createElement("div"); jt.el.id = "jt-tip"; jt.el.setAttribute("role", "tooltip"); jt.el.hidden = true; document.body.append(jt.el); }
  jt.cur?.removeAttribute("aria-describedby"); jt.cur = t; t.setAttribute("aria-describedby", "jt-tip");
  jt.el.innerHTML = `<b>${esc(key)}</b><span>${esc(GLOSSARY[key])}</span>`; jt.el.style.maxWidth = Math.min(300, innerWidth - 24) + "px"; jt.el.hidden = false;
  const r = t.getBoundingClientRect(), w = jt.el.getBoundingClientRect();
  let y = r.bottom + 8; if (y + w.height > innerHeight - 12) y = Math.max(12, r.top - w.height - 8);
  jt.el.style.left = Math.max(12, Math.min(r.left, innerWidth - w.width - 12)) + "px"; jt.el.style.top = y + "px";
}
function jtHide() { if (jt.el) jt.el.hidden = true; jt.cur?.removeAttribute("aria-describedby"); jt.cur = null; }
document.addEventListener("pointerover", (e) => { if (e.pointerType === "touch") return; const t = e.target.closest?.("jargon-term"); if (t) jtShow(t); });
document.addEventListener("pointerout", (e) => { const t = e.target.closest?.("jargon-term"); if (t && !t.contains(e.relatedTarget)) jtHide(); });
document.addEventListener("focusin", (e) => { const t = e.target.closest?.("jargon-term"); if (t) { jtShow(t); jt.by = "focus"; } });
document.addEventListener("focusout", jtHide);
document.addEventListener("click", (e) => { const t = e.target.closest?.("jargon-term"); if (t) { if (jt.cur === t && jt.by === "click") jtHide(); else { jtShow(t); jt.by = "click"; } } else jtHide(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") jtHide(); });
addEventListener("scroll", jtHide, { passive: true });
const GLOSS_AREAS = ["#tab-overview .ovh .sub", "#ov-kpi4 .l", "#ov-kpi4 .s2", "#ov-digest li", "#ov-presets .sd", "#pp-go", "#ov-chart-card .sub", "#tab-odi .sub", "#tab-regulation .sub", "#tab-directory .note", "#ov-tiles .l", "#tab-flows > p", "#tab-flows .note", "#tab-flows h2", "#tab-directory .sub", "#fl-take", "#psub"];
function glossifyPage() { document.querySelectorAll(GLOSS_AREAS.join(",")).forEach(glossify); }

function route() {
  const m = location.hash.match(/^#firm\/(.+)$/);
  if (m) { if (state.tab !== "firm") net.back = state.tab; net.firm = decodeURIComponent(m[1]); setTab("firm"); toTop(true); }
  else if (state.tab === "firm") setTab("investors");
}
addEventListener("hashchange", route);
document.addEventListener("click", (ev) => { if (ev.target.closest("[data-login]")) { auth.next = null; openAuth("choose"); } });

// "View 10 more" / "View all" on a profile list: reveal the hidden rows of the nearest .pg block.
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-pg]");
  if (!b) return;
  const box = b.closest(".pg"), hid = [...box.querySelectorAll("[data-pi]")], n = b.dataset.pg === "all" ? hid.length : +b.dataset.pg;
  hid.slice(0, n).forEach((x) => { x.hidden = false; x.removeAttribute("data-pi"); });
  const left = hid.length - n, bar = box.querySelector(".pgbar"), total = box.querySelectorAll("li,tbody tr").length;
  if (left <= 0) bar.remove(); else { bar.querySelector(".sub").textContent = `Showing ${total - left} of ${total}`; b.parentNode.querySelector('[data-pg="10"]').textContent = `View ${Math.min(10, left)} more`; }
});
// ---------- Collapsible sections, view switches and the Flows navigator ----------
// A chart drawn while its section was closed had no width to measure; draw it again once it is on screen.
const redrawCharts = (root) => root.querySelectorAll(".fchart").forEach((el) => { if (el._args && el.offsetParent) { try { barChart(el, ...el._args); } catch {} } });
const accState = new Map();
document.addEventListener("toggle", (e) => { const d = e.target; if (d.matches && d.matches("details.acc")) { accState.set(d.id || d.dataset.k, d.open); if (d.open) redrawCharts(d); } }, true);
function paneSwitch(segId, show) {
  const seg = $(segId); if (!seg) return;
  seg.querySelectorAll("button").forEach((b) => b.onclick = () => { seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); show(b.dataset.v); });
}
const showPane = (box, key) => { box.querySelectorAll(":scope > .fpane").forEach((p) => { p.hidden = p.dataset.p !== key; if (!p.hidden) redrawCharts(p); }); };
// FPI: Daily, Monthly, Quarterly and Yearly are one card; the period filters belong to the daily view only.
paneSwitch("fpiview", (v) => {
  const box = $("sec-fpi"), pane = { d: "d", m: "m", q: "h", y: "h" }[v];
  $("fpi-dailyctl").hidden = v !== "d";
  if (v === "q" || v === "y") { const b = document.querySelector(`#fhseg [data-v="${v === "q" ? "q" : "fy"}"]`); if (b) b.click(); }
  showPane(box, pane);
});
// ---------- Before vs after: major rule changes, old rule next to new rule (data/rule-diffs.json, written from the official texts) ----------
document.addEventListener("toggle", (ev) => { if (ev.target && ev.target.id === "acc-diff" && ev.target.open) part("/rules-ahead.js", () => ictRules.diffs(), "diff-body"); }, true);
// ---------- FDI cap and route check: sector rows from the 2020 policy (data/fdi-caps.json) and the land-border rule (Press Note 2 of 2026) ----------
// Every row was read from the policy text and re-checked by pipeline/build_fdi_caps.py. A row can carry verified "amendments", which then override it.
const fdiCap = { d: null, p: null };
const fdiCapLoad = () => fdiCap.p ||= fetch("/data/fdi-caps.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => (fdiCap.d = d)).catch((e) => { fdiCap.p = null; throw e; });
async function fdiCapShow() {
  const out = $("fc-out"); if (!out) return;
  try { await fdiCapLoad(); } catch { out.innerHTML = `<div class="empty">Could not load the policy table. Try again in a moment.</div>`; return; }
  if (!$("fc-sector").options.length) {
    $("fc-sector").innerHTML = [...new Set(fdiCap.d.rows.map((r) => r.sector))].map((s) => `<option>${esc(s)}</option>`).join("");
    ["fc-sector", "fc-act", "fc-origin", "fc-bo"].forEach((id) => $(id).addEventListener("change", () => fdiCapDraw(id === "fc-sector")));
    $("fc-sub").textContent = `Caps and routes by sector from the ${fdiCap.d.policy.title}, with the land-border rule as restated by Press Note 2 (2026).`;
  }
  fdiCapDraw(true);
}
function fdiCapDraw(resetAct) {
  const d = fdiCap.d; if (!d) return;
  const rows = d.rows.filter((r) => r.sector === $("fc-sector").value);
  if (resetAct || !$("fc-act").options.length) $("fc-act").innerHTML = rows.map((r) => `<option value="${esc(r.id)}">${esc(r.activity.length > 90 ? r.activity.slice(0, 88) + "…" : r.activity)}</option>`).join("");
  const r = rows.find((x) => x.id === $("fc-act").value) || rows[0]; if (!r) return;
  const origin = $("fc-origin").value, bo = $("fc-bo").value, am = (r.amendments || []).slice(-1)[0];
  $("fc-bo-l").hidden = origin !== "other";
  const cap = am && am.cap ? am.cap : r.cap, route = am && am.route ? am.route : r.route, kind = am && am.routeKind ? am.routeKind : r.routeKind;
  const landish = origin === "land" || origin === "pk" || (origin === "other" && bo === "yes"), lb = d.landBorder, rule = (p) => lb.rules.find((x) => x.para === p);
  let overall, why = [];
  if (origin === "pk" && (r.tags || []).some((t) => t === "defence" || t === "space")) { overall = "Not permitted"; why.push(`Para ${rule("3.1.1(a)").para}: a citizen or entity of Pakistan can invest only under the Government route, and not in defence, space or atomic energy.`); }
  else if (landish) {
    overall = "Government route: prior approval needed";
    why.push(kind === "auto" ? `The sector is on the automatic route, but para 3.1.1(a) sends an investor from a land-border country, or whose beneficial owner is a citizen of one, to the Government route.`
      : kind === "mixed" ? `The sector allows the automatic route only up to a limit, but para 3.1.1(a) sends an investor from a land-border country, or whose beneficial owner is a citizen of one, to the Government route even within that limit.`
      : `The sector already needs Government approval, and para 3.1.1(a) applies on top of the sector's own conditions.`);
    why.push(`Para 3.1.1(b): a later change that brings beneficial ownership into this restriction also needs prior approval.`);
  } else {
    overall = route;
    if (origin === "other" && bo === "unsure") why.push(`Para 3.1.1(c): the Government route applies if a citizen or entity of a land-border country holds rights above the PML Rules (Rule 9(3)) thresholds, or can control the investor or the investee. Work this out before choosing the route.`);
    why.push(`Para 3.1.1(d): if the investor has any direct or indirect ownership by a citizen or entity of such a country, even where no approval is needed, a reporting requirement applies (DPIIT's Standard Operating Procedure).`);
  }
  const tone = overall === "Not permitted" ? "var(--out)" : /^Government/.test(overall) ? "var(--warn,#9a6700)" : "var(--in)";
  const link = (u, t) => `<a href="${safeUrl(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
  const stile = (l, v, s, st) => `<div class="ftile"><div class="l">${l}</div><div class="n" data-static${st ? ` style="${st}"` : ""}>${v}</div><div class="s">${s}</div></div>`;
  $("fc-out").innerHTML = `<div class="ftiles">
      ${stile("Foreign investment cap", esc(cap), am ? "As amended: " + esc(am.ref || am.date) : "Of the company's equity, per the 2020 policy")}
      ${stile("Entry route for this activity", esc(route), `Policy para ${esc(r.para)}`, "font-size:1.15rem;line-height:1.3")}
      ${stile("For this investor", esc(overall), "Cap and route above, plus the land-border rule", `color:${tone};font-size:1.1rem;line-height:1.3`)}</div>
    <ul class="digest" style="margin-top:12px">${why.map((w) => `<li>${esc(w)}</li>`).join("")}${r.note ? `<li>${esc(r.note)}</li>` : ""}</ul>
    ${am ? `<p class="note"><b>Amended.</b> ${esc(am.note || "")} Source: ${am.url ? link(am.url, am.ref || am.date) : esc(am.ref || am.date)}.</p>` : `<p class="note"><b>As of the 2020 policy.</b> ${esc(d.policy.warning)} No later amendment is recorded for this row.</p>`}
    <p class="note">Tax on income from the investment depends on the instrument and the investor's country: see the <button class="link" type="button" id="fc-wht">withholding tax reference</button>.</p>
    <p class="sub">Sources: ${link(d.policy.url + "#page=" + r.page, "Consolidated FDI Policy 2020, para " + r.para + " (PDF page " + r.page + ")")} · ${link(lb.url, "Press Note 2 (2026): land-border rule")} · ${link(d.links.rbiMasterDirection, "RBI Master Direction on foreign investment")} · ${link(d.links.ndiRules, "FEMA Non-debt Instruments Rules")}</p>`;
  $("fc-wht").onclick = () => goSpec({ tab: "regulation", open: "acc-wht" });
}
paneSwitch("fdiview", (v) => { showPane($("acc-fdi").querySelector(".acc-body"), v); if (v === "4") fdiCapShow(); });
// Sections that other code fills with "heading, note, content" groups are folded into click-to-open sections (or view buttons) as they arrive.
function regroup(box, o) {
  if (!box || box.querySelector(":scope > .acc, :scope > .viewseg")) return;
  const kids = [...box.children], heads = kids.filter((k) => k.matches("h2.fsec"));
  if (!heads.length) return;
  const pre = kids.slice(0, kids.indexOf(heads[0]));
  let groups = heads.map((h) => { const nodes = []; for (let j = kids.indexOf(h) + 1; j < kids.length && !kids[j].matches("h2.fsec"); j++) nodes.push(kids[j]); return { h, title: h.textContent.trim(), nodes }; });
  groups.filter((g) => (o.drop || []).includes(g.title)).forEach((g) => { g.h.remove(); g.nodes.forEach((x) => x.remove()); });
  groups = groups.filter((g) => !(o.drop || []).includes(g.title));
  const last = groups[groups.length - 1], post = last && last.nodes.length && last.nodes[last.nodes.length - 1].matches("p.dsrc") ? [last.nodes.pop()] : [];
  const frag = document.createDocumentFragment(); pre.forEach((x) => frag.append(x));
  if (o.mode === "tabs") {
    const seg = document.createElement("div"); seg.className = "seg viewseg"; seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "View");
    const cur = Math.min(regroup.pane[box.id] || 0, groups.length - 1);
    seg.innerHTML = groups.map((g, i) => `<button type="button" data-v="${i}" aria-pressed="${i === cur}">${esc((o.labels || {})[g.title] || g.title)}</button>`).join(""); frag.append(seg);
    groups.forEach((g, i) => { const d = document.createElement("div"); d.className = "fpane"; d.dataset.p = String(i); d.hidden = i !== cur; g.nodes.forEach((x) => d.append(x)); g.h.remove(); frag.append(d); });
    seg.querySelectorAll("button").forEach((b) => b.onclick = () => { regroup.pane[box.id] = +b.dataset.v; seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); showPane(box, b.dataset.v); });
  } else {
    const makeAcc = (g) => {
      const note = g.nodes.find((x) => x.matches && x.matches("p.note")), sub = note ? accSub(note.textContent) : "";
      const d = document.createElement("details"); d.className = "acc acc-in"; d.dataset.k = box.id + ":" + g.title;
      if (box.closest(".fl-rail")) d.name = "in-" + box.id;   // one section open at a time, or the rail turns into a wall
      d.open = accState.has(d.dataset.k) ? accState.get(d.dataset.k) : (o.open || []).includes(g.title);
      d.innerHTML = `<summary><span class="acc-t">${esc(g.title)}</span><span class="acc-s">${esc(sub)}</span></summary><div class="acc-body"></div>`;
      const body = d.querySelector(".acc-body"); g.nodes.forEach((x) => body.append(x)); g.h.remove(); return d;
    };
    if (o.panes) {
      // A few views, each holding its own folded sections; anything not listed goes under "More" so nothing is lost.
      const names = o.panes.map((p) => p[0]), held = o.panes.map(() => []), rest = [];
      const paneOf = (g) => o.panes.findIndex((p) => p[1].some((t) => g.title === t || g.title.startsWith(t)));
      groups.forEach((g) => { const i = paneOf(g); (i >= 0 ? held[i] : rest).push(makeAcc(g)); });
      // The source line that closed the last section belongs with that section's view, not under every view.
      if (post.length && groups.length) { const li = paneOf(groups[groups.length - 1]); (li >= 0 ? held[li] : rest).push(...post.splice(0)); }
      if (rest.length) { names.push("More"); held.push(rest); }
      const keep = names.map((_, i) => i).filter((i) => held[i].length);
      const cur = Math.min(regroup.pane[box.id] || 0, keep.length - 1);
      const seg = document.createElement("div"); seg.className = "seg viewseg"; seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "View");
      seg.innerHTML = keep.map((i, k) => `<button type="button" data-v="${k}" aria-pressed="${k === cur}">${esc(names[i])}</button>`).join(""); frag.append(seg);
      keep.forEach((i, k) => { const d = document.createElement("div"); d.className = "fpane"; d.dataset.p = String(k); d.hidden = k !== cur; held[i].forEach((x) => d.append(x)); frag.append(d); });
      seg.querySelectorAll("button").forEach((b) => b.onclick = () => { regroup.pane[box.id] = +b.dataset.v; seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); showPane(box, b.dataset.v); });
    } else groups.forEach((g) => frag.append(makeAcc(g)));
  }
  post.forEach((x) => frag.append(x)); box.append(frag);
}
regroup.pane = {};
function watchGroups(id, o) {
  const box = $(id); if (!box) return;
  const run = () => { mo.disconnect(); try { regroup(box, o); } finally { mo.observe(box, { childList: true }); } };
  const mo = new MutationObserver(run); mo.observe(box, { childList: true }); run();
}
watchGroups("odi-body", { mode: "tabs", labels: { "Each month": "By month", "Top destinations": "Top destinations", "Every investment": "All investments" } });
watchGroups("mk-body", { mode: "acc", open: ["New this week", "Daily FII and DII net flows"], drop: ["India's foreign exchange reserves", "Who invested in whom", "Most-pledged promoter holdings", "FPI debt limits"], panes: [
  ["Flows", ["Daily FII and DII net flows", "Did domestic buying cushion foreign selling?", "FII / FPI activity", "Derivatives positions"]],
  ["New this week", ["New this week"]],
  ["Holdings", ["Largest FPI government-bond holdings", "FPI equity by sector", "Sector rotation: where FPI weight moved"]]] });
watchGroups("filings-body", { mode: "acc", open: matchMedia("(min-width:1200px)").matches ? ["Bulk and block deals", "Competition Commission approvals", "SEBI takeover filings", "Funding and deal news"] : ["Bulk and block deals"], panes: [
  ["Deals", ["Bulk and block deals", "Competition Commission approvals", "Exchange announcements"]],
  ["Filings", ["SEBI takeover filings", "SEBI public issue filings", "SEBI enforcement orders"]],
  ["News", ["Funding and deal news"]]] });
// The Flows navigator: one tile per section; a tile opens the section and scrolls to it.
const FL_NAV = [["sec-fpi", "FPI flows", "Net investment by day, month, quarter and year"], ["acc-mctx", "Market context", "Hedging cost, US rates, dollar, India VIX, India ETFs"], ["acc-fx", "Rupee and reserves", "Exchange rates, USD/INR and forex reserves"], ["acc-debt", "Debt limits and bonds", "FPI limits used, FAR bond holdings"],
  ["acc-fdi", "FDI", "Foreign direct investment by country, sector, state"], ["acc-big", "Large deals and indices", "Deals over USD 250 million, index changes"]];
function drawFlowsNav() {
  const box = $("fl-nav"); if (!box || box.dataset.done) return; box.dataset.done = "1";
  box.innerHTML = `<p class="fnav-h">What is on this page. Tap a box to jump straight to it.</p><div class="fnav">${FL_NAV.map(([id, t, s2]) => `<button type="button" data-n="${id}"><b>${esc(t)}</b><span>${esc(s2)}</span></button>`).join("")}</div>`;
  // Indian money abroad and Exchange data are their own pages now (Going abroad; Money flow > Stock-market detail): open them.
  const GO = { "acc-odi": "odi", "acc-mk": "markets" };
  box.querySelectorAll("[data-n]").forEach((b) => b.onclick = () => { if (GO[b.dataset.n]) { setTab(GO[b.dataset.n]); toTop(); return; } const el = $(b.dataset.n); if (!el) return; if (el.tagName === "DETAILS") el.open = true; setTimeout(() => el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }), 60); });
}
drawFlowsNav();

// ---------- Phone behaviour ----------
(() => {
  const phone = () => matchMedia("(max-width:700px)").matches;
  // dots under swipe rows
  const dots = (row) => {
    if (!row || row.nextElementSibling?.classList.contains("m-dots")) return;
    const d = document.createElement("div"); d.className = "m-dots"; row.after(d);
    const draw = () => { const n = row.children.length; d.hidden = n < 2; if (n < 2 || !phone() || !row.offsetParent) return; const i = Math.round(row.scrollLeft / (row.scrollWidth / n)); d.innerHTML = Array.from({ length: n }, (_, k) => `<i class="${k === Math.min(i, n - 1) ? "on" : ""}"></i>`).join(""); };
    row.addEventListener("scroll", draw, { passive: true }); new MutationObserver(draw).observe(row, { childList: true }); draw();
  };
  ["ov-tiles", "ov-cross", "ftiles"].forEach((id) => dots($(id)));
  // Home: one button opens the rest
  const first = document.querySelector("#tab-overview .ovgrid-a");
  if (first && !$("m-more")) { const b = document.createElement("button"); b.id = "m-more"; b.type = "button"; b.className = "m-more"; b.textContent = "Show everything on Home"; b.onclick = () => { document.body.classList.add("home-more"); }; first.after(b); }
  // sticky title bar
  const bar = document.createElement("div"); bar.id = "mbar"; bar.setAttribute("role", "banner"); bar.innerHTML = '<span id="mbar-t"></span><span class="u" id="mbar-u"></span>'; document.body.append(bar);
  bar.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
  let tick = false;
  addEventListener("scroll", () => { if (tick) return; tick = true; requestAnimationFrame(() => { tick = false; if (!phone()) return; const on = scrollY > 140; if (on) { $("mbar-t").textContent = $("ptitle")?.textContent || ""; const u = $("updated")?.textContent.replace(/^Last updated:\s*/, "") || ""; $("mbar-u").textContent = u.replace(/\s*\(.*\)$/, ""); } bar.classList.toggle("show", on); }); }, { passive: true });
  // charts: drag a finger across a chart to read each bar
  document.addEventListener("pointermove", (ev) => {
    if (ev.pointerType !== "touch") return;
    const svg = ev.target.closest?.(".fchart svg"); if (!svg) return;
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    if (el && el.classList && el.classList.contains("hit")) el.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));
  }, { passive: true });
  // the install hint shows once, for a few seconds
  const hint = () => { const h = document.querySelector(".ios-hint"); if (h && !h.dataset.t) { h.dataset.t = "1"; setTimeout(() => { h.remove(); try { localStorage.setItem("ict-ios-hint", "1"); } catch {} }, 9000); } };
  setTimeout(hint, 1500); setTimeout(hint, 4000);
})();
// ---------- Jump menu: long tabs get a sticky row of links to their sections ----------
const JUMP_TABS = ["directory", "investors"];
function buildJump(t) {
  const sec = $("tab-" + t); if (!sec || sec.hidden || !JUMP_TABS.includes(t)) return;
  const items = [], seen = new Set();
  const root = sec.querySelector(":scope > #mk-body, :scope > #odi-body") || sec;
  [...root.children].forEach((c) => {
    if (c.classList.contains("jump") || !c.getClientRects().length) return;
    const h = c.matches("h2,h3") ? c : c.querySelector("h2,h3");
    if (!h || (!c.matches("h2,h3") && c.getBoundingClientRect().height < 80)) return;
    const label = h.textContent.replace(/\s+/g, " ").trim().replace(/(Current period|All available months|Historical · official|Financial years).*$/, "").trim();
    if (!label || seen.has(label)) return;
    seen.add(label); items.push([label.length > 26 ? label.slice(0, 25) + "…" : label, c]);
  });
  let nav = sec.querySelector(":scope > .jump");
  if (items.length < 3) { if (nav) nav.remove(); return; }
  if (!nav) { nav = document.createElement("nav"); nav.className = "qviews jump"; nav.setAttribute("aria-label", "Jump to a section"); sec.prepend(nav); }
  nav.innerHTML = items.map(([l], i) => `<button type="button" data-j="${i}">${esc(l)}</button>`).join("");
  items.forEach(([, el]) => el.classList.add("jump-t"));
  nav.onclick = (ev) => { const b = ev.target.closest("button[data-j]"); if (b && items[+b.dataset.j][1].tagName === "DETAILS") items[+b.dataset.j][1].open = true; if (b) items[+b.dataset.j][1].scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); };
}
// One load per file, shared by everyone who asks while it is still arriving. A failed load can be retried.
var scriptLoads = {};
function loadScript(src) { return scriptLoads[src] || (scriptLoads[src] = new Promise(function (ok, no) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = function (e) { delete scriptLoads[src]; s.remove(); no(e); }; document.head.appendChild(s); })); }
// Code that only some tabs use. The box shows a message if the file cannot be fetched.
const part = (file, run, box) => loadScript(file).then(run).catch((e) => { console.error(e); if ($(box)) $(box).innerHTML = '<div class="empty">This part of the page did not load. Check the connection and open it again.</div>'; });
// Pages that were merged into another one: old links and bookmarks open the page that took them over.
const OLD_TABS = { onepager: "investors", network: "investors" };
function setTab(t) {
  t = OLD_TABS[t] || t;
  if (t !== "flows") flowsFirst.done();
  document.documentElement.dataset.tab = t;
  [700, 2200, 5000].forEach((ms) => setTimeout(() => { try { buildJump(t); } catch {} }, ms));
  if (t === "country") openCountry();
  if (t === "filings") part("/ipo.js", () => ictIpo.draw());
  if (t === "sector") openSector();
  if (t === "flows") setTimeout(() => { try { drawDebtLimits(); drawIndexEvents(); drawPeers(); } catch {} }, 400);
  if (t === "regulation") setTimeout(() => { try { drawCompCal(); } catch {} }, 400);
  if (t === "flows") setTimeout(() => { try { drawFxDesk(); drawMctx(); } catch {} }, 300);
  if (t === "directory") setTimeout(() => { try { drawFpiWatch(); } catch {} }, 300);
  if (t === "markets") setTimeout(() => { try { drawFpiLimits(); renderAum(); } catch {} }, 300);
  if (t === "regulation") [300, 1800].forEach((ms) => setTimeout(() => { try { drawWht(); drawRegLib(); } catch {} }, ms));
  // The FPI watch lists belong to the FPI register only; GIFT City keeps its own totals.
  ["fpiwatch"].forEach((id) => { const e = $(id); if (e) e.hidden = t === "gift"; });
  setTimeout(() => { try { drawSideViews(); } catch {} }, 0);
  [0, 600, 1500].forEach((ms) => setTimeout(() => { try { drawTabSums(); } catch {} }, ms));
  // Going to Home drops the country, sector and story filters, so the address goes back to plain "/".
  if (t === "overview" && state.urlReady && authAllowed(t) && (state.country || state.sector || state.story)) { state.country = state.sector = state.story = null; setTimeout(() => { try { render(); } catch {} syncUrl(); }, 0); }
  if (!authAllowed(t)) {
    auth.next = t;
    const want = t; t = "overview"; queueMicrotask(() => ictGate(want));   // before the first paint, so Home never shows first
  }
  countPage(t);
  const was = state.tab;
  state.tab = t;
  document.querySelectorAll("nav.tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === t));
  const secId = t === "gift" ? "directory" : t;
  ["overview", "feed", "investors", "firm", "flows", "country", "sector", "odi", "regulation", "markets", "filings", "directory", "entity", "users", "health"].forEach((x) => $(`tab-${x}`).hidden = x !== secId);
  // Each view is its own page now (Going abroad and Stock-market detail have their own menu entries), so nothing is stacked under Flows.
  document.body.classList.remove("flows-stack");
  if (t === "odi" && $("acc-odi")) $("acc-odi").open = true;
  if (t === "markets" && $("acc-mk")) $("acc-mk").open = true;
  if (was === "firm" && t !== "firm" && location.hash.startsWith("#firm/")) history.replaceState(null, "", location.pathname + location.search);
  // Fade the section in when it changes.
  const sec = $(`tab-${secId}`); sec.classList.remove("enter"); void sec.offsetWidth; sec.classList.add("enter");
  // The news filters and story counts only apply to the story tabs.
  const stories = t === "feed" || t === "investors";
  document.querySelector(".filterbar").hidden = !stories;
  document.querySelector(".filterbar").classList.toggle("noq", t === "investors");
  ["kpis", "kpi-note"].forEach((id) => $(id).hidden = t !== "feed");
  if (t === "directory" || t === "gift") dir.view = t === "gift" ? "ifsca" : "fpi";
  document.body.dataset.dirview = dir.view;
  setTitle();
  if (typeof syncSearch === "function") syncSearch();
  if (state.listsStale && t !== "overview" && state.events?.length) render();
  if (t === "flows") { renderFlows(); renderFpiHistory(); }
  if (t === "users") part("/part-owner.js", () => { renderUsage(); return renderUsers(); }, "us-body");
  if (t === "markets" || t === "filings") part("/part-markets.js", () => openMarkets(), "mk-body");
  if (t === "odi") part("/part-markets.js", () => openOdi(), "odi-body");
  if (t === "regulation") { renderRegs(); part("/rules-ahead.js", () => ictAhead.draw(), "ahead"); }
  if (t === "health") { part("/part-brief.js", () => mbQueue()); part("/part-owner.js", () => renderOps()); }
  if (t === "directory" || t === "gift") { dir.view = t === "gift" ? "ifsca" : "fpi"; openDirectory(); }
  if (t === "investors") { drawPagers(); if (state.events?.length) renderInvestors(); }
  if (t === "firm") renderFirm();
  try { gnav.open = null; drawGnav(); } catch {}
  if (auth.session && t !== "entity") track("view", t, t === "firm" ? net.firm : null);
  if (typeof syncUrl === "function") syncUrl();
  if (t === "overview" && typeof renderOverview === "function") requestAnimationFrame(renderOverview);
  if (was !== t && $("sr-status")) $("sr-status").textContent = `${(TITLES[t] || [t])[0]} opened`;
}
document.querySelectorAll("nav.tabs button").forEach((b) => b.onclick = () => { setTab(b.dataset.tab); toTop(); });
document.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => {
  const v = b.dataset.view;
  if (v === "week") { clearView(); $("preset").value = "7"; applyPreset(); $("stage").value = "firm"; state.sort = "big"; render(); }
  if (v === "regyear") Object.assign(regs, { regulator: "", instrument: "", doc: "", q: "", soon: false, year: String(CY), n: REG_N });
  setTab(b.dataset.go); if (v === "regyear") renderRegs(); toTop();
});

// ---------- Page titles ----------
// Page titles are the question each page answers; the line under it says what this view shows.
const TITLES = {
  feed: ["Deal Tracker", "Every investment, sale and new fund involving foreign money, newest first"],
  investors: ["Investors", "Who invests in India from abroad: what they bought and sold, what they hold, and who they invest with"],
  firm: ["Investor profile", "One investor's deals, connections and sources"],
  entity: ["Profile", "Everything the site holds on one name"],
  users: ["Users", "Who signs in and what they open (owner only)"],
  flows: ["Inbound Capital", "Foreign funds' purchases and sales of Indian shares and bonds, day by day"],
  markets: ["Exchange Activity & Limits", "Daily buying and selling on the exchange, FPI limits and what FPIs hold"],
  filings: ["Bulk Deals & Filings", "Big trades, merger approvals, company announcements and SEBI filings"],
  sector: ["Sector Pages", "Which sectors foreign funds are buying and selling, ranked, with a page for each"],
  country: ["Country Pages", "Money coming into India and going out, one country at a time"],
  odi: ["Outbound Investment", "Money Indian companies sent overseas each month, and where it went (RBI data)"],
  regulation: ["Regulatory Updates", "The rules for foreign money in India, in plain English, and what changed recently"],
  directory: ["FPI Register", "Every foreign fund SEBI allows to invest in Indian markets (FPIs), and what they hold"],
  gift: ["GIFT City (IFSC)", "India's international finance hub in Gujarat: every fund manager, fund and bank registered there"],
  health: ["Data & Tools", "When each source last ran, and add a shareholding pattern (owner only)"],
};
function setTitle() {
  const t = state.tab;
  if (state.urlReady && t !== "country" && t !== "sector" && !document.body.classList.contains("tear-on")) document.title = SITE_TITLE;
  if (t === "overview") {
    const h = +new Date().toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false });
    // Signed-in people are greeted by first name: "Welcome" on their first visit, "Welcome back" after that.
    const usr = auth.session && auth.session.user, nm = String((usr && usr.user_metadata && usr.user_metadata.name) || "").trim().split(/\s+/)[0];
    const first = usr && usr.created_at && usr.last_sign_in_at && Math.abs(new Date(usr.last_sign_in_at) - new Date(usr.created_at)) < 12e4;
    $("ptitle").textContent = nm ? (first ? `Welcome, ${nm}` : `Welcome back, ${nm}`) : "Today";
    const day = new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" });
    const wk = state.events.filter((e) => Date.now() - new Date(e.published_at || e.fetched_at) < 7 * 864e5).length;
    $("psub").textContent = `Tracks the foreign money moving in and out of India. ${day}, ${wk} stor${wk === 1 ? "y" : "ies"} in 7 days.`;
  } else {
    [$("ptitle").textContent, $("psub").textContent] = TITLES[t] || ["", ""];
  }
}

// Styled confirm: action-named destructive button plus Cancel (HIG alerts)
function confirmSheet(msg, action) {
  return new Promise((res) => {
    const d = document.createElement("dialog");
    d.setAttribute("aria-label", "Confirm");
    d.style.cssText = "border:1px solid var(--line-2);border-radius:14px;background:var(--panel);color:var(--ink);padding:20px;max-width:340px";
    d.innerHTML = '<p style="margin:0 0 16px"></p><div style="display:flex;gap:8px;justify-content:flex-end"><button class="reset" data-x="0">Cancel</button><button class="reset" data-x="1" style="color:var(--bad)"></button></div>';
    d.querySelector("p").textContent = msg;
    d.querySelector('[data-x="1"]').textContent = action;
    d.onclick = (e) => { const b = e.target.closest("button[data-x]"); if (b) { d.close(b.dataset.x); } };
    d.onclose = () => { res(d.returnValue === "1"); d.remove(); };
    document.body.appendChild(d); d.showModal();
  });
}
// ---------- Light or dark (dark is the default) ----------
function applyTheme(v) { if (v === "light") document.documentElement.dataset.theme = "light"; else delete document.documentElement.dataset.theme; }
applyTheme(load("ict-theme") || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"));
// Printing uses the light colours whatever the screen theme is (dark text on white), then puts the screen theme back.
let printTheme = null;
addEventListener("beforeprint", () => { if (printTheme === null) { printTheme = document.documentElement.dataset.theme || ""; applyTheme("light"); } });
addEventListener("afterprint", () => { if (printTheme !== null) { applyTheme(printTheme === "light" ? "light" : "dark"); printTheme = null; } });
/* Sign colouring: "−₹970 cr" red, "+₹447 cr" green, everywhere, including after re-renders. Rupee-rate moves (.fxd) keep their own rule: a weaker rupee is not good news. */
{
  const SIGN = /(^|[^\w.])([−+])\s?(?:₹|\$|USD\s)?\d[\d,]*(?:\.\d+)?(?:\s?(?:lakh cr|cr|bn|billion|million|m|k|%|pp|bps))?/g;
  const SKIP = "script,style,textarea,input,select,code,pre,.sgn,.fxd,.cmdk,[data-nosgn]";
  const wrap = (node) => {
    const t = node.nodeValue; SIGN.lastIndex = 0;
    if (!/[−+]/.test(t) || !SIGN.test(t)) return;
    SIGN.lastIndex = 0;
    const host = node.parentElement;
    if (host.closest("svg")) {   // spans are not valid inside SVG text: colour the whole label when it is one signed amount
      const one = t.trim().match(/^([−+])\s?(?:₹|\$)?\d[\d,.]*(?:\s?(?:lakh cr|cr|bn|%))?$/);
      if (one) host.classList.add("sgn", one[1] === "−" ? "neg" : "pos");
      return;
    }
    const frag = document.createDocumentFragment(); let last = 0, m;
    while ((m = SIGN.exec(t))) {
      const start = m.index + m[1].length;
      frag.append(t.slice(last, start));
      const sp = document.createElement("span"); sp.className = "sgn " + (m[2] === "−" ? "neg" : "pos"); sp.textContent = m[0].slice(m[1].length);
      frag.append(sp); last = m.index + m[0].length;
    }
    frag.append(t.slice(last)); node.replaceWith(frag);
  };
  const tint = (root) => {   // a tile takes the direction of its first headline number
    (root.matches?.(".tc,.ftile,.kpi") ? [root] : []).concat([...root.querySelectorAll(".tc,.ftile,.kpi")]).forEach((tile) => {
      const first = tile.querySelector(".sgn"), head = tile.querySelector(".n,.v,.k,.val");
      const hit = head && head.querySelector(".sgn") ? head.querySelector(".sgn") : head && /^[−+]/.test(head.textContent.trim()) ? head : null;
      const dir = hit ? (hit.classList.contains("neg") || /^−/.test(hit.textContent.trim()) ? "neg" : "pos") : first && first === tile.querySelector(".sgn") && tile.querySelector(".v.out,.v.in") ? (tile.querySelector(".v.out") ? "neg" : "pos") : "";
      if (dir) tile.dataset.dir = dir; else delete tile.dataset.dir;
    });
  };
  const paint = (root) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentElement && !n.parentElement.closest(SKIP) && /[−+]/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    const list = []; let n; while ((n = w.nextNode())) list.push(n);
    list.forEach(wrap);
    tint(root.nodeType === 1 ? root : document.body);
  };
  let q = null; const todo = new Set();
  new MutationObserver((ms) => {
    ms.forEach((m) => m.addedNodes.forEach((a) => { if (a.nodeType === 1 && !a.classList.contains("sgn")) todo.add(a); else if (a.nodeType === 3 && a.parentElement) todo.add(a.parentElement); }));
    if (!q && todo.size) q = requestAnimationFrame(() => { q = null; const r = [...todo]; todo.clear(); r.forEach((e) => e.isConnected && paint(e)); });
  }).observe(document.body, { childList: true, subtree: true });
  paint(document.body);
}
$("theme").onclick = () => { const v = document.documentElement.dataset.theme === "light" ? "dark" : "light"; store("ict-theme", v); applyTheme(v); };

// ---------- One search box: the directory when it is open, the stories otherwise ----------
// The tab's own (hidden) box that the header search fills in.
const isDir = () => state.tab === "directory" || state.tab === "gift";
const searchBox = () => isDir() ? (dir.view === "fpi" ? "dq" : "iq2") : state.tab === "investors" ? "iq" : "q";
const SEARCH_HINT = { investors: "Search investors, funds or companies…", directory: "Search FPI names or registration numbers…", directory_ifsca: "Search GIFT City (IFSC) entities or funds…" };
function syncSearch() {
  const k = state.tab === "gift" ? "directory_ifsca" : state.tab;
  $("gq").placeholder = SEARCH_HINT[k] || "Search firms, FPIs, deals…";
  $("gq").value = $(searchBox()).value;
}
$("gq").addEventListener("input", () => {
  const v = $("gq").value;
  if (isDir()) { $(searchBox()).value = v; clearTimeout(dirTimer); dirTimer = setTimeout(() => runDirSearch(true), 300); return; }
  if (state.tab === "investors") { $("iq").value = v; invShown = 60; renderInvestors(); return; }
  if (state.tab !== "feed") return;
  $("q").value = v;
  render();
});

// Back to top: a button once the page is scrolled, and every menu tap starts at the top.
let totopQueued = false;
addEventListener("scroll", () => { if (totopQueued) return; totopQueued = true; requestAnimationFrame(() => { $("totop").classList.toggle("show", scrollY > 600); totopQueued = false; }); }, { passive: true });
$("totop").onclick = () => toTop();

// ---------- Floating notice: what is new since this browser's last visit ----------
function showToast(text, tab) {
  $("toast-t").textContent = text;
  $("toast-b").onclick = () => { setTab(tab); $("toast").classList.remove("show"); };
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"), 6000);
}
// ---------- Since your last visit: kept on this device only (localStorage, no cookie, no server) ----------
// state.prevVisit is read once at start and stays fixed all session, so NEW marks do not vanish while you read.
// The stamp is rewritten when the visitor leaves or hides the tab (pagehide and visibilitychange; unload is unreliable on phones).
const LV_KEY = "ict_last_visit";
const lvRead = () => load(LV_KEY) || load("ict-last-visit");   // the older key is read once, then retired
function lvWrite() { store(LV_KEY, new Date().toISOString()); store("ict-last-visit", undefined); }
addEventListener("pagehide", lvWrite);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") lvWrite(); });
const newPill = (e) => isNew(e) ? `<span class="newtag" title="Added since your last visit">New</span>` : "";
function renderNewBar() {
  const bar = $("newbar"); if (!bar) return;
  const prev = state.prevVisit; let off = false;
  try { off = sessionStorage.getItem("ict_newbar_off") === String(prev); } catch {}
  const deals = (state.events || []).filter((e) => e.event_type !== "regulation" && (e.flow_kind || "capital") === "capital" && isNew(e)).length;
  const rules = (state.events || []).filter((e) => e.event_type === "regulation" && isNew(e)).length;
  if (!prev || off || (!deals && !rules)) { bar.hidden = true; return; }
  const part = [deals && `<b>${nfmt(deals)}</b> new deal${deals === 1 ? "" : "s"}`, rules && `<b>${nfmt(rules)}</b> rule update${rules === 1 ? "" : "s"}`].filter(Boolean).join(" &amp; ");
  bar.innerHTML = `<span class="newtag">New</span><span>${part} since your last visit (${ago(prev)})</span>${deals ? `<button type="button" class="link" data-a="deals">See deals</button>` : ""}${rules ? `<button type="button" class="link" data-a="rules">See rules</button>` : ""}<button type="button" class="nb-x" data-a="x" aria-label="Dismiss this notice">&times;</button>`;
  bar.hidden = false;
  bar.querySelectorAll("[data-a]").forEach((b) => b.onclick = () => {
    const a = b.dataset.a;
    if (a === "x") { try { sessionStorage.setItem("ict_newbar_off", String(prev)); } catch {} bar.hidden = true; }
    else if (a === "rules") { setTab("regulation"); toTop(); }
    else { $("preset").value = "custom"; $("from").value = dayStr(new Date(prev)); $("to").value = dayStr(new Date()); state.types.clear(); setTab("feed"); render(); toTop(true); }
  });
}

// ---------- Overview ----------
const typeOf = (e) => [...e.event_types].sort((a, b) => Object.keys(TYPES).indexOf(a) - Object.keys(TYPES).indexOf(b))[0];
const tg = (t) => `<span class="tg"><i style="background:${color(t)}"></i>${TYPES[t] || t}</span>`;
let ovRegs = null;
async function loadOverviewRegs() {
  try {
    const [st, f] = await Promise.all([
      api("directory_stats?select=*"),
      api("fpi_registry?select=name,country,category,registered_on&registered_on=not.is.null&order=registered_on.desc,serial.desc&limit=4"),
    ]);
    ovRegs = { st: st[0] || {}, f };
  } catch { ovRegs = { st: {}, f: [] }; }
  if (moreOpen()) renderOverview(); else renderHomeV3();
}
// "Source · updated" lines: each names its dataset and when that source last ran successfully.
function renderSources() {
  document.querySelectorAll(".dsrc[data-src]").forEach((el) => {
    const t = el.dataset.src.split(",").map((k) => state.latest?.[k]).filter(Boolean).sort().pop();
    let txt = el.dataset.what;
    if (el.dataset.edition && flows.dpiit?.[0]) txt += ` · data up to ${flows.dpiit[0].edition}`;
    txt += t ? ` · updated ${istTime(t)} IST` : "";
    el.textContent = txt;
    el.classList.toggle("stale", !!t && Date.now() - new Date(t) > 3 * 864e5);
  });
  const ns = state.latest?.nsdl_flows, un = $("ub-nsdl");
  if (un) { un.textContent = `NSDL ${ns ? ago(ns) : "–"}`; un.title = ns ? `NSDL flows collected ${istTime(ns)} IST` : ""; }
  const dot = document.querySelector(".ub-dot"); if (dot) dot.classList.toggle("stale", [[ns, 3 * 864e5], [state.lastReview, REVIEW_LATE]].some(([t, max]) => !t || Date.now() - new Date(t) > max));
}

// Putting identical HTML back replays the cards' fade-in, which shows as flicker. These blocks are re-rendered
// on every data load and window resize, so a re-render with unchanged HTML is skipped.
document.querySelectorAll("#ov-deals,#ov-stories,#feed").forEach((el) => { if (el.innerHTML === "<!--skel-->") el.innerHTML = skelCards(3); });
["ov-tiles", "ov-flow", "ov-deals", "ov-stories", "ov-regs", "ov-week", "board"].forEach((id) => {
  const el = $(id), d = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
  if (!el) return;
  Object.defineProperty(el, "innerHTML", { configurable: true, get() { return d.get.call(el); }, set(v) { if (el.__h !== v) { el.__h = v; d.set.call(el, v); } } });
});
// Home tiles that draw on other tabs' data: Markets deals and FPIs by country.
let ovX = null;
async function loadOverviewCross() {
  if (ovX) return;
  ovX = true;
  try {
    const [deals, ctry, counts] = await Promise.all([
      dealRecords(),
      api("feed_records?select=data&dataset=eq.nsdl&key=eq.fpi_auc_country_top10&limit=1"),
      api("fpi_country_counts?select=country,n"),
    ]);
    const out = [];
    const val = (r) => mkNum(r.qty) * mkNum(r.watp) / 1e7;
    // mkOnce keeps the first row per trade in one pass. The old findIndex check compared every trade with every other one:
    // about 39 million key builds for 6,245 deal records, which froze the page for about 15 seconds.
    const buys = mkOnce(deals.filter((r) => /^((BULK|BLOCK)_DEALS|BSE_(BULK|BLOCK))\|/.test(r.key)).map((r) => r.data), mkTrade)
      .filter((r) => mkForeign(r.clientName) && /^b/i.test(r.buySell || "") && !isNaN(val(r)));
    const day = buys.map((r) => r.date).sort((a, b) => safeDate(b) - safeDate(a))[0];
    const top = buys.filter((r) => r.date === day).sort((a, b) => val(b) - val(a))[0];
    if (top) out.push(tile(`Largest foreign buy, ${esc(top.date)}`, bothH(val(top)), `${esc(top.clientName)} · ${esc(top.name || top.symbol)}`, 1));
    const t = (ctry[0]?.data || []).find((x) => x.rows?.length);
    if (t) {
      const all = t.rows.find((r) => /^total$/i.test(r.Country)), c1 = t.rows.filter((r) => r !== all && r.Country).sort((a, b) => (b["AUC (INR Cr.)_Total"] || 0) - (a["AUC (INR Cr.)_Total"] || 0))[0];
      const n = counts.find((c) => String(c.country || "").toUpperCase() === String(c1?.Country).toUpperCase())?.n;
      if (c1) out.push(tile("Largest FPI country by assets", esc(countryName(c1.Country)), `${all ? (c1["AUC (INR Cr.)_Total"] / all["AUC (INR Cr.)_Total"] * 100).toFixed(1) + "% of FPI assets" : ""}${n ? ` · ${nfmt(n)} FPIs registered` : ""}`, 0));
    }
    $("ov-cross").innerHTML = out.join("");
  } catch { ovX = null; }
}
// FPI net by year; the current year adds the month in progress from the daily figures, so it matches the Flows tiles.
function fpiYears() {
  const out = (home.data?.fpi_by_year || []).map((r) => ({ ...r }));
  if (flows.loaded && flows.monthly.length) {
    const y = new Date().getFullYear(), ms = flows.monthly.filter((m) => m.month.startsWith(String(y)));
    if (ms.length) { const r = out.find((x) => x.y === y) || (out.push({ y }), out[out.length - 1]); r.cr = Math.round(ms.reduce((a, m) => a + m.net, 0)); r.months = ms.length; r.partial = ms.some((m) => m.partial); }
  }
  return out;
}
// ---------- Summary panels at the top of Flows, Regulation and Registrations ----------
function drawTabSums() {
  const H = home.data; if (!H) { loadHome(); return; }
  const CYr = new Date().getFullYear(), card = (h, k, body, sub, wide) => `<div class="hc${wide ? " wide" : ""}"><h3>${h}</h3>${k ? `<div class="k">${k}</div>` : ""}${body}${sub ? `<div class="s">${sub}</div>` : ""}</div>`;
  if (state.tab === "flows" && $("fl-sum")) {
    const fy = []; for (let y = 2002; y <= CYr; y++) fy.push(fpiYears().find((r) => r.y === y) || { y, cr: null });
    const valid = fy.filter((r) => r.cr != null), best = valid.reduce((a, r) => r.cr > a.cr ? r : a, valid[0]), worst = valid.reduce((a, r) => r.cr < a.cr ? r : a, valid[0]);
    const u = (r) => `${r.cr < 0 ? "−" : "+"}${fmtUsd(Math.abs(usdOfYear(r.cr, r.y)))} (${fmtAlt(Math.abs(r.cr))})`;
    const oy = H.odi_by_year || [];
    $("fl-sum").innerHTML = card(`FPI net investment, ${fy[0].y} to ${CYr}`, "", vbars(fy.map((r) => r.cr == null ? { v: null, l: `'${String(r.y).slice(2)}`, t: `${r.y}: not available` } : { v: usdOfYear(r.cr, r.y), l: `'${String(r.y).slice(2)}`, t: `${r.y}: ${u(r)}` }), { signed: true, money: true, labelEvery: innerWidth < 700 ? 4 : 1, W: innerWidth < 700 ? 300 : 900 }),
        `Largest inflow: ${best.y}, ${u(best)}. Largest outflow: ${worst.y}, ${u(worst)}. Past years at that year's average rate.`, true) +
      card("Indian investment abroad", "", vbars(oy.filter((r) => r.months >= 6).map((r) => ({ v: r.usd_m, l: String(r.y), t: `${r.y}: ${fmtUsd(r.usd_m)}${r.months < 12 ? ` (${r.months} months)` : ""}. Opens the deals`, a: () => { setTab("odi"); toTop(); } })), { color: "var(--outbound)", money: true }), "Committed each year, from RBI.") +
      card(`Where it goes, ${CYr}`, "", hrows((H.odi_top_country || []).map((c) => ({ l: countryName(c.c), v: c.usd_m, r: fmtUsd(c.usd_m), c: "var(--outbound)" }))), "Top destinations of Indian overseas investment.");
  }
  if (state.tab === "regulation" && $("reg-sum")) {
    const today = dayStr(new Date());
    const soon = state.events.filter((e) => e.event_type === "regulation" && e.effective_on && String(e.effective_on) > today).sort((a, b) => String(a.effective_on).localeCompare(String(b.effective_on))).slice(0, 4);
    const recent = state.events.filter((e) => e.event_type === "regulation" && e.issued_on).sort((a, b) => String(b.issued_on).localeCompare(String(a.issued_on))).slice(0, 3);
    const ry = (H.rules_by_year || []).filter((r) => r.y >= 2021);
    $("reg-sum").innerHTML = card("Rule changes by year", "", vbars(ry.map((r) => ({ v: r.n, l: String(r.y), t: `${r.y}: ${r.n} documents. Shows that year`, dim: !!regs.year && regs.year !== String(r.y), a: () => { regs.year = regs.year === String(r.y) ? "" : String(r.y); regs.n = REG_N; renderRegs(); drawTabSums(); } })), { color: "var(--bar)" }), "SEBI, RBI, DPIIT and tax documents on foreign investors and custodians, from 2021 (October to December only that year).") +
      card("Taking effect soon", "", soon.length ? `<div class="soon">${soon.map((e) => `<div><b>${toDMY(String(e.effective_on))}</b>${esc(e.title)} <span class="src-tag">${regStatusLabel(e)}</span></div>`).join("")}</div>` : (recent.length ? `<div class="s">Nothing scheduled. Most recent rules:</div><div class="soon">${recent.map((e) => `<div><b>${toDMY(String(e.issued_on))}</b>${esc(e.title)} <span class="src-tag">${regStatusLabel(e)}</span></div>`).join("")}</div>` : '<div class="s">Nothing scheduled.</div>'), "");
  }
  if (state.tab === "gift" && $("regx-sum")) {
    const gy2 = (H.gift_by_year || []).filter((r) => r.y >= 2019), cats = H.gift_by_cat || [];
    $("regx-sum").innerHTML = card("GIFT City", `${nfmt(H.gift_total)} <small>entities regulated by IFSCA</small>`, hrows(cats.slice(0, 8).map((c) => ({ l: c.c, v: c.n, r: nfmt(c.n), c: "var(--bar)", t: `${c.c}: ${nfmt(c.n)} entities. Lists them`, a: () => { dir.new30 = false; selSet("icat2", c.c); selFire("icat2"); $("dir-ifsca-filters").scrollIntoView({ block: "center" }); } }))), "By licence category. Click a bar to list them.") +
      card("New entities by year", "", vbars(gy2.map((r) => ({ v: r.n, l: `'${String(r.y).slice(2)}`, t: `${r.y}: ${nfmt(r.n)} new GIFT City entities`, dim: r.y === CYr })), { color: "var(--bar)" }), "All kinds of entity, including jewellers and metals firms, by IFSCA registration year. The lighter bar is the year in progress.");
  } else if (state.tab === "directory" && $("regx-sum")) {
    const ry = (H.reg_by_year || []).filter((r) => r.y >= CYr - 4), cat = H.reg_by_cat || {};
    $("regx-sum").innerHTML = card("FPI register", `${nfmt(H.reg_total)} <small>registered FPIs · Category I ${nfmt(cat.I)} · Category II ${nfmt(cat.II)}</small>`,
        vbars(ry.map((r) => ({ v: r.n, l: String(r.y), t: `${r.y}: ${nfmt(r.n)} new FPIs. Lists them`, dim: r.y === CYr, a: () => { if (state.tab !== "directory") setTab("directory"); setTimeout(() => { selSet("dyear-f", String(r.y)); selFire("dyear-f"); $("dir-fpi-filters").scrollIntoView({ block: "center" }); }, 400); } })), { color: "var(--bar)" }), "FPIs on the register today, by the year in their registration number.") +
      card("Where FPIs are based", "", hrows((H.reg_by_country || []).map((c) => ({ l: countryName(c.c), v: c.n, r: nfmt(c.n), t: `${countryName(c.c)}: ${nfmt(c.n)} FPIs. Lists them`, a: () => { if (state.tab !== "directory") setTab("directory"); setTimeout(() => { const o = [...$("dcountry-f").options].find((o) => o.value.toLowerCase() === c.c.toLowerCase() || o.text.toLowerCase().startsWith(countryName(c.c).toLowerCase())); if (o) { $("dcountry-f").value = o.value; selFire("dcountry-f"); } $("dir-fpi-filters").scrollIntoView({ block: "center" }); }, 400); } }))), "Registered FPIs by country, from NSDL.");
  }
}

// ---------- Home: the whole site in six chart cards ----------
// Past years convert at that year's average rate (RBI reference rate, rounded); the current year at the live rate.
const FX_YEAR = { 2002: 48.6, 2003: 46.6, 2004: 45.3, 2005: 44.1, 2006: 45.3, 2007: 41.3, 2008: 43.5, 2009: 48.4, 2010: 45.7, 2011: 46.7, 2012: 53.4, 2013: 58.6, 2014: 61.0, 2015: 64.2, 2016: 67.2, 2017: 65.1, 2018: 68.4, 2019: 70.4, 2020: 74.1, 2021: 73.9, 2022: 78.6, 2023: 82.6, 2024: 83.7, 2025: 87.4 };
const fxOf = (y) => FX_YEAR[y] || usdInr();
const usdOfYear = (cr, y) => cr * 10 / fxOf(y);
const home = { data: null, loading: false };

// Chart interactions: every bar and row shows its figure on hover or tap; the ones with an action open the matching view.
const chartActs = [];
const actId = (fn) => { if (chartActs.length > 6000) chartActs.length = 0; chartActs.push(fn); return chartActs.length - 1; };
(() => {
  const tip = document.createElement("div"); tip.id = "ctip"; tip.setAttribute("role", "tooltip"); tip.hidden = true; document.body.appendChild(tip);
  const show = (el, x, y) => { const act = el.hasAttribute("data-a"); tip.innerHTML = `${esc(el.dataset.tip)}${act ? '<small>Click to open</small>' : ""}`; tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, x - w / 2))}px`; tip.style.top = `${y - h - 14 < 8 ? y + 18 : y - h - 14}px`; };
  document.addEventListener("pointermove", (e) => { const el = e.target.closest?.("[data-tip]"); if (el && el.dataset.tip) show(el, e.clientX, e.clientY); else tip.hidden = true; });
  document.addEventListener("pointerdown", (e) => { const el = e.target.closest?.("[data-tip]"); if (el && el.dataset.tip) show(el, e.clientX, e.clientY); else tip.hidden = true; });
  addEventListener("scroll", () => { tip.hidden = true; }, { passive: true });
  const run = (el, e) => { const fn = chartActs[+el.dataset.a]; if (!fn) return; e.preventDefault(); e.stopPropagation(); tip.hidden = true; fn(); };
  document.addEventListener("click", (e) => { const el = e.target.closest?.("[data-a]"); if (el) run(el, e); }, true);
  document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-a]")) run(e.target, e); }, true);
})();
function vbars(points, { signed = false, color = "var(--bar)", neg = "#f0884a", labelEvery = 1, W = 300, money = false } = {}) {
  // Money in and out keep their pair of colours; counts are neutral.
  if (signed && color === "var(--bar)") color = "var(--c-in)";
  if (neg === "#f0884a") neg = "var(--c-out)";
  if (color === "#f0884a") color = "var(--c-out)";
  const H = signed ? 120 : 90, n = points.length, gap = 3, bw = Math.max(3, (W - gap * (n - 1)) / n);
  const max = Math.max(1, ...points.map((p) => Math.abs(p.v || 0)));
  const mid = signed ? H / 2 : H;
  const lastHalf = String(points[n - 1]?.l || "").length * 3.7, lastLeft = lastHalf ? Math.min(W, W - bw / 2 + lastHalf) - 2 * lastHalf : W + 99;   // the last label wins over one it would touch
  const labelled = n <= 12 && bw >= 18;   // numbers on the bars when there is room; hover otherwise
  const bars = points.map((p, i) => {
    const x = i * (bw + gap), h = p.v == null ? 0 : Math.max(1.5, Math.abs(p.v) / max * (signed ? H / 2 - 4 : H - 4));
    const y = p.v < 0 ? mid : mid - h;
    const half = String(p.l).length * 3.7, c = x + bw / 2, end = c + half > W, start = !end && c < half;   // a label at either edge stays inside the chart
    const lab = p.l && (i === n - 1 || i % labelEvery === 0 && c + half + 4 < lastLeft) ? `<text x="${start ? 0 : end ? W : c}" y="${H + 12}" text-anchor="${start ? "start" : end ? "end" : "middle"}">${esc(p.l)}</text>` : "";
    const vl = labelled && p.v != null ? `<text class="vlab" x="${x + bw / 2}" y="${p.v < 0 ? y + h + 10 : y - 3}" text-anchor="middle" style="font-size:0.75rem">${esc(money ? usdAxis(p.v) : compactN(p.v))}</text>` : "";
    return vl + `<g class="cb${p.a ? " act" : ""}" data-tip="${esc(p.t || "")}"${p.a ? ` data-a="${actId(p.a)}" tabindex="0" role="button" aria-label="${esc(p.t || "")}"` : ""}><rect class="hit" x="${x - gap / 2}" y="0" width="${bw + gap}" height="${H}" fill="transparent"/><rect class="v" x="${x}" y="${y}" width="${bw}" height="${h}" rx="2" fill="${p.v < 0 ? neg : color}" opacity="${p.dim ? 0.55 : 1}"/></g>${lab}`;
  }).join("");
  return `<svg viewBox="0 ${labelled ? -12 : 0} ${W} ${H + 16 + (labelled ? 12 : 0)}" role="group" aria-label="Bar chart">${signed ? `<line x1="0" x2="${W}" y1="${mid}" y2="${mid}" stroke="var(--line)"/>` : ""}${bars}</svg>`;
}
const hrows = (items) => { const max = Math.max(1, ...items.map((x) => x.v)); return `<div class="rows">${items.map((x) => `<div class="row${x.a ? " act" : ""}" data-tip="${esc(x.t || `${x.l}: ${x.r}`)}"${x.a ? ` data-a="${actId(x.a)}" tabindex="0" role="button"` : ""}><span>${esc(x.l)}</span><span class="bar"><i style="width:${Math.round(x.v / max * 100)}%;background:${x.c || "var(--bar)"}"></i></span><span>${esc(x.r)}</span></div>`).join("")}</div>`; };
function drawCoverage() {
  const box = $("cov"); if (!box || !home.cov) return;
  const d = (x) => !x ? "–" : /^\d{4}-\d{2}-01$/.test(x) ? monLabel(x) : toDMY(x);
  box.innerHTML = `<h2>Data coverage</h2><p class="sub">What each section is built from and how far back it goes.</p><div class="cov-w"><table><thead><tr><th>Data</th><th>Source</th><th>From</th><th>Latest</th><th class="num">Records</th><th>Note</th></tr></thead><tbody>${
    home.cov.map((r) => `<tr><td><b>${esc(r.k)}</b></td><td>${esc(r.src)}</td><td>${d(r.a)}</td><td>${d(r.b)}</td><td class="num">${nfmt(r.n)}</td><td class="nt">${esc(r.note || "")}</td></tr>`).join("")}</tbody></table></div>`;
}
async function loadHome() {
  if (home.loading) return; home.loading = true;
  try { home.data = await api("rpc/home_summary", { method: "POST", body: "{}" }); } catch { home.data = {}; }
  renderHome(); drawTabSums();
}
// "More on Home" starts closed. Its cards are drawn when it is opened; drawing them unseen was about a third of the start-up work on a phone.
const moreOpen = () => $("ov-more").open;
$("ov-more").addEventListener("toggle", () => { if (moreOpen()) renderOverview(); });
function renderHome() {
  const box = $("hsum"); if (!box) return;
  if (!home.data) { loadHome(); return; }
  if (!state.events.length || !moreOpen()) return;
  const H = home.data, CYr = new Date().getFullYear();
  const fx = usdInr();
  const chip = $("fxchip"); chip.hidden = false;
  chip.innerHTML = `USD 1 = ₹${fx.toFixed(2)} <small>${fbilFresh() ? "FBIL " + CCY_R.day.slice(8, 10) + "/" + CCY_R.day.slice(5, 7) : window.__fx ? "ECB" : "estimate"}</small>`;
  chip.title = "Today's figures use this rate. Past years use that year's average rate.";
  const cards = [];
  // Flows: FPI net by year
  const fy = []; for (let y = 2014; y <= CYr; y++) fy.push(fpiYears().find((r) => r.y === y) || { y, cr: null, months: 0 });
  while (fy.length && fy[fy.length - 1].cr == null) fy.pop();
  if (fy.length) {
    const cur = fy[fy.length - 1];
    cards.push({ go: "flows", h: "FPI money in and out", k: `${cur.cr < 0 ? "−" : "+"}${fmtUsd(Math.abs(usdOfYear(cur.cr, cur.y)))} <small>${cur.y}${cur.months < 12 ? `, Jan to ${MON[cur.months - 1]}${cur.partial ? " so far" : ""}` : ""}</small>`,
      s: `Net FPI investment by year, from NSDL. Orange is money leaving.`,
      body: vbars(fy.map((r) => r.cr == null ? { v: null, l: `'${String(r.y).slice(2)}`, t: `${r.y}: not available` } : { v: usdOfYear(r.cr, r.y), l: `'${String(r.y).slice(2)}`, a: () => { setTab("flows"); toTop(); }, t: `${r.y}: ${r.cr < 0 ? "−" : "+"}${fmtUsd(Math.abs(usdOfYear(r.cr, r.y)))} (${fmtCr(Math.abs(r.cr))})` }), { signed: true, money: true, labelEvery: 2 }), more: "Open Flows" });
  }
  // Deals: this year by type, and the biggest
  const yr = state.events.filter((e) => when(e).getFullYear() === CYr && e.event_type !== "regulation");
  const typ = KPI_GROUPS.slice(1, 5).map((g) => ({ l: g.label, v: yr.filter((e) => e.event_types.some((t) => g.types.includes(t))).length, c: color(g.types[0]),
    a: () => { clearView(); $("preset").value = "y" + CYr; applyPreset(); state.types = new Set(g.types); render(); setTab("feed"); toTop(); } }));
  const big = yr.filter((e) => FIRM.has(e.deal_stage) && e.target && e.event_types.some((t) => t === "entry" || t === "exit") && amountCr(e)).sort((a, b) => amountCr(b).usd - amountCr(a).usd)[0];
  cards.push({ go: "feed", view: "big", h: `Deals in ${CYr}`, k: `${nfmt(yr.length)} <small>stories</small>`,
    s: big ? `Biggest agreed or completed: ${esc(big.investor || "")}${big.target ? ` → ${esc(big.target)}` : ""}, ${fmtUsd(amountCr(big).usd)}` : "Investments, exits, fund launches and Indian money abroad",
    body: hrows(typ.map((x) => ({ ...x, r: nfmt(x.v), t: `${x.l}: ${nfmt(x.v)} stories in ${CYr}` }))), more: "Open Deals" });
  // Investors: where the money comes from (distinct investors in reviewed deals, last 12 months)
  const since = Date.now() - 365 * 864e5, inv = new Map();
  state.events.forEach((e) => { if (when(e) < since || !e.investor) return; const c = countryOf(e); if (!c || c === "India") return; (inv.get(c) || inv.set(c, new Set()).get(c)).add(invKey(e.investor)); });
  const ic = [...inv].map(([c, s]) => ({ l: c, v: s.size })).sort((a, b) => b.v - a.v).slice(0, 6);
  const nInv = new Set(state.events.filter((e) => e.investor && when(e) >= since).map((e) => invKey(e.investor))).size;
  cards.push({ go: "investors", h: "Who is investing", k: `${nfmt(nInv)} <small>investors, last 12 months</small>`, s: "Investors named in deals, by home country", body: hrows(ic.map((x) => ({ ...x, r: nfmt(x.v), t: `${x.l}: ${nfmt(x.v)} investors. Opens their deals`, a: () => { clearView(); state.country = x.l; render(); setTab("feed"); toTop(); } }))), more: "Open Investors" });
  // Regulation: rule changes by year
  const ry = H.rules_by_year || [];
  const rCur = ry.find((r) => r.y === CYr)?.n || 0;
  cards.push({ go: "regulation", view: "regyear", h: "Rule changes", k: `${nfmt(rCur)} <small>official documents in ${CYr}</small>`, s: "Documents that change the rules for foreign investment. 2021 covers October to December.",
    body: vbars(ry.map((r) => ({ v: r.n, l: String(r.y), t: `${r.y}: ${r.n} rule documents`, a: () => { Object.assign(regs, { regulator: "", instrument: "", doc: "", q: "", soon: false, year: String(r.y), n: REG_N }); setTab("regulation"); renderRegs(); toTop(); } })), { color: "var(--bar)" }), more: "Open Regulation" });
  // Registrations: FPI and GIFT City
  const ry2 = (H.reg_by_year || []).filter((r) => r.y >= CYr - 4), gy = (H.gift_by_year || []).filter((r) => r.y >= 2019);
  cards.push({ go: "directory", h: "FPI registrations", k: `${nfmt(H.reg_total)} <small>registered FPIs</small>`,
    s: `Category I ${nfmt((H.reg_by_cat || {}).I)} · Category II ${nfmt((H.reg_by_cat || {}).II)}. By registration year: ${ry2.map((r) => `${r.y} ${nfmt(r.n)}`).join(" · ")}.`,
    body: vbars(ry2.map((r) => ({ v: r.n, l: String(r.y), t: `${r.y}: ${nfmt(r.n)} new FPIs`, a: () => { setTab("directory"); toTop(); }, dim: r.y === CYr })), { color: "var(--bar)" }), more: "Open the FPI register" });
  cards.push({ go: "gift", h: "GIFT City", k: `${nfmt(H.gift_total)} <small>entities regulated by IFSCA</small>`,
    s: "Fund managers, banks, insurers and others licensed at GIFT City (IFSC). Bars show new entities by registration year.",
    body: vbars(gy.map((r) => ({ v: r.n, l: `'${String(r.y).slice(2)}`, t: `${r.y}: ${nfmt(r.n)} new GIFT City entities`, a: () => { setTab("gift"); toTop(); }, dim: r.y === CYr })), { color: "var(--bar)" }), more: "Open GIFT City" });
  box.innerHTML = cards.map((c, i) => `<div class="hc" role="link" tabindex="0" data-hc="${i}"><h3>${c.h}</h3><div class="k">${c.k}</div>${c.body}<div class="s">${c.s}</div><div class="go">${c.more} →</div></div>`).join("");
  box.querySelectorAll(".hc").forEach((el) => {
    const c = cards[el.dataset.hc];
    const open = () => {
      if (c.view === "big") { clearView(); $("preset").value = "y" + CYr; applyPreset(); state.sort = "big"; $("stage").value = "firm"; render(); }
      if (c.view === "regyear") Object.assign(regs, { regulator: "", instrument: "", doc: "", q: "", soon: false, year: String(CYr), n: REG_N });
      setTab(c.go); if (c.view === "regyear") renderRegs(); toTop();
    };
    el.onclick = open; el.onkeydown = (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); open(); } };
  });
}

// A deal needs a named investor and a named target. Totals ("Overseas AIFs USD 14.8 billion", "Outward remittances rise 6.1%") are statistics, not deals.
const GENERIC_PARTY = /^(indian|overseas|foreign|resident|non-resident|domestic|global|total|all)\b|\b(entities|investors|residents|aifs|remittances|companies)$/i;
const isNamedDeal = (e) => !!(e.investor && e.target && !GENERIC_PARTY.test(e.investor.trim()) && !GENERIC_PARTY.test(e.target.trim()) && !/\b(rises?|falls?|jumps?|surges?|declines?)\b.{0,40}\d(\.\d+)?\s?%/i.test(e.title || ""));
// Rankings by size leave out totals ("Indian firms invest $20.5bn", remittances) and IPO demand figures, which are bids, not money invested.
const isOneDeal = (e) => !/\b(residents|aifs|remittances)\b|^(indian|overseas|foreign) (companies|firms|investors|funds|entities)\b/i.test((e.investor || "").trim())
  && !/\b(anchor demand|demand for|bids worth|oversubscri\w+|remittances|net fdi|fdi (in|out)flows?|(indian|india's) (firms|companies) invest)\b/i.test(e.title || "");
// "As of" on the Today panels that had no date: the newest item each one is built from.
function asofStamps(deals) {
  const newest = (list) => { const m = Math.max(0, ...list.map((e) => +new Date(e.published_at || e.fetched_at) || 0)); return m ? toDMY(dayStr(new Date(m))) : ""; };
  const put = (id, t) => { const el = $(id); if (el) el.textContent = t ? ` · to ${t}` : ""; };
  const all = state.events.filter((e) => e.event_type !== "regulation");
  put("asof-deals", newest(deals)); put("asof-stories", newest(all)); const n = newest(all); put("asof-where", n); put("asof-30", n);
}
// Today's alerts: only what needs a look today. Shown when there is something to say; otherwise the strip is not drawn.
function renderAlerts() {
  const box = $("ov-alerts"); if (!box || !state.events.length) return;
  const now = Date.now(), today = dayStr(new Date()), items = [];
  const soon = state.events.filter((e) => e.event_type === "regulation" && e.effective_on && String(e.effective_on) >= today && (new Date(e.effective_on) - now) / 864e5 <= 14).sort((a, b) => String(a.effective_on).localeCompare(String(b.effective_on)));
  if (soon.length) items.push({ k: "Rules", t: `${soon.length} rule${soon.length === 1 ? "" : "s"} take effect in the next 14 days`, s: `${toDMY(String(soon[0].effective_on))}: ${soon[0].title}`, go: "regulation", tone: "warn" });
  const big = state.events.filter((e) => now - new Date(e.published_at || e.fetched_at) < 3 * 864e5 && FIRM.has(e.deal_stage) && isNamedDeal(e) && (amountCr(e)?.cr || 0) >= 500).sort((a, b) => amountCr(b).cr - amountCr(a).cr);
  if (big.length) items.push({ k: "Deals", t: `${big.length} large deal${big.length === 1 ? "" : "s"} of ₹500 cr or more in the last 3 days`, s: `${dealLine(big[0])}: ${fmtCr(amountCr(big[0]).cr)}`, go: "feed", tone: "info" });
  const dueSoon = fw.data && (fw.data.expiring || []).filter((r) => r.valid_upto && (new Date(r.valid_upto) - now) / 864e5 <= 7).length;
  if (dueSoon) items.push({ k: "FPI register", t: `${dueSoon} FPI registration${dueSoon === 1 ? "" : "s"} expire within 7 days`, s: "Renewal is due; late fees apply after expiry", go: "directory", tone: "warn" });
  state.homeAlerts = items; try { renderDigest(); } catch {}
  box.hidden = !items.length;
  box.innerHTML = items.map((a) => `<button type="button" class="alert ${a.tone}" data-go="${a.go}"><b>${esc(a.k)}</b><span class="at">${esc(a.t)}</span><span class="as">${esc(a.s)}</span></button>`).join("");
  box.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => { setTab(b.dataset.go); toTop(); });
}
// Card titles are h3; where a page has no h2 above them, they are announced as level 2 so heading levels never skip.
function fixHeadingLevels() {
  document.querySelectorAll("section[id^=tab-]").forEach((sec) => {
    let last = 1, shift = null;
    sec.querySelectorAll("h1,h2,h3,h4,h5").forEach((h) => {
      if (h.closest("[hidden]")) return;
      const lv = +h.tagName[1];
      if (shift === null && lv > 2) shift = lv - 2;   // the first heading below the page title skips a level: lower every level from there by the same amount
      const want = Math.min(shift && lv > 2 ? lv - shift : lv, last + 1);
      if (want !== lv) h.setAttribute("aria-level", String(want)); else h.removeAttribute("aria-level");
      last = want;
    });
  });
}
// ---------- Home: role pills, key-figure row, weekly digest, one tabbed FPI/FDI chart, network story cards ----------
const PERSONAS = {
  fm: { label: "Global Fund Manager", chart: "fpi", about: "FPI flows, debt limits and the register.", go: [["FPI flows", { tab: "flows" }], ["Debt limits and FAR bonds", { tab: "flows", open: "acc-debt" }], ["FPI register", { tab: "directory" }]] },
  pe: { label: "PE/VC & Founders", chart: "fdi", about: "Deals into India, who is investing, who invests together.", go: [["Investments into India", { tab: "feed", set: { ftype: "1" } }], ["Private equity investors", { tab: "investors", set: { icat: "", itype: "pe_vc", isort: "active" } }], ["Country pages", { tab: "country" }]] },
  lc: { label: "Legal & Compliance", chart: "fpi", about: "New rules, effective dates and the FPI register.", go: [["Rules and circulars", { tab: "regulation" }], ["FPI register", { tab: "directory" }], ["Rulebook", { href: "/rules" }]] },
  cd: { label: "Custodian & DDP", chart: "fpi", about: "New and expiring FPIs, investment limits and rule changes.", go: [["FPI register and renewals", { tab: "directory" }], ["Investment limits", { tab: "markets", open: "acc-fpilim" }], ["Rules and circulars", { tab: "regulation" }]] },
};
const personaGet = () => { try { return localStorage.getItem("ict-persona") || ""; } catch { return ""; } };
const personaSet = (k) => { try { k ? localStorage.setItem("ict-persona", k) : localStorage.removeItem("ict-persona"); } catch {} };
var ovc = { tab: (PERSONAS[personaGet()] || {}).chart || "fpi", tries: 0, resAsked: false };
function goSpec(sp) {
  if (sp.href) { location.href = sp.href; return; }
  setTab(sp.tab); toTop();
  setTimeout(() => {
    if (sp.set) { Object.entries(sp.set).forEach(([id, v]) => selSet(id, v)); selFire(...Object.keys(sp.set).slice(-1)); }
    if (sp.open && $(sp.open)) { $(sp.open).open = true; $(sp.at || sp.open).scrollIntoView({ block: "start" }); }
  }, 150);
}
$("ov-pager").onclick = () => { setTab("investors"); toTop(); $("iq").focus({ preventScroll: true }); };
$("ov-search").onclick = () => document.querySelector(".cmdk-btn")?.click();
document.querySelectorAll(".pp-b").forEach((b) => b.onclick = () => {
  const k = b.dataset.persona === personaGet() ? "" : b.dataset.persona;
  personaSet(k); ovc.tab = (PERSONAS[k] || {}).chart || "fpi"; renderOverview();
});
document.querySelectorAll("#ov-ctabs button").forEach((b) => b.onclick = () => { ovc.tab = b.dataset.c; renderOverview(); });

function renderKpi4() {
  const box = $("ov-kpi4"); if (!box) return;
  const d = flows.daily, last = d[d.length - 1], now = Date.now();
  const card = (l, n, s, tone, g, tip) => `<div class="k4"><div class="l">${l}</div><div class="n ${tone || ""}">${n}</div><div class="s2">${s}</div>${g ? `<div class="kg">${gradePill(g, tip)}</div>` : ""}</div>`, out = [];
  const nf = ovRegs?.st?.fpi_new_30d;
  out.push(card("New FPIs · 30D", nf != null ? nfmt(nf) : "–", "Added to the NSDL register", "", nf != null ? "A" : "", "Grade A: NSDL FPI register"));
  const dd = uniqueDeals(state.events.filter((e) => now - new Date(e.published_at || e.fetched_at) < 30 * 864e5 && (e.flow_kind || "capital") === "capital" && amountCr(e) && FIRM.has(e.deal_stage) && isNamedDeal(e)));
  const val = dd.filter((e) => e.event_types.includes("entry")).reduce((a, e) => { const x = amountCr(e); return a + (x && x.usd <= 10000 ? x.cr : 0); }, 0);
  out.push(card("Disclosed deals · 30D", nfmt(dd.length), val ? `${bothT(val)} into India, agreed or completed` : "Agreed or completed, with an amount", "", dd.some((e) => srcOf(e)[1] === "news") ? "C" : "A", "A figure takes the lowest grade of its sources: this count includes deals reported in the news."));
  const m = odi.ovMonth, pm = odi.ovPrev;
  if (m) { const chg = pm?.total ? Math.round((m.total / pm.total - 1) * 100) : null; out.push(card(`Outbound ODI · ${monLabel(m.month)}`, fmtUsd(+m.total), `${nfmt(m.deals)} investments${chg == null ? "" : ` · ${chg >= 0 ? "+" : "−"}${Math.abs(chg)}% on prior month`}`, "", "A", "Grade A: RBI overseas direct investment data")); }
  else out.push(card("Outbound ODI", "–", "RBI figures loading"));
  const r = home.res;
  out.push(card("USD/INR & reserves", `₹${usdInr().toFixed(2)}`, r ? `${esc(r.label)} ${fmtUsd(r.usd)}${r.on ? ` · ${esc(String(r.on))}` : ""}` : "Reserves from RBI weekly data", "", "A", "Grade A: ECB reference rate (FBIL when fresher) and RBI reserves"));
  box.innerHTML = out.join("");
  try { window.ictTick && ictTick(box, ["kpi4", ".k4:nth-child(1) .n", ".k4:nth-child(2) .n", ".k4:nth-child(3) .n", ".k4:nth-child(4) .n"]); } catch {}
  if (!ovc.resAsked) {
    ovc.resAsked = true;
    api("feed_records?select=key,as_of,data&dataset=eq.rbi_reserves&order=as_of.desc.nullslast&limit=1").then((rows) => {
      const it = rows[0]?.data?.items || {}, k = Object.keys(it).find((x) => /total/i.test(x)) || Object.keys(it)[0];
      if (k && it[k] && isFinite(+it[k].usd_mn)) { home.res = { usd: +it[k].usd_mn, label: /total/i.test(k) ? "Reserves" : k, on: rows[0].data.as_on }; renderKpi4(); }
    }).catch(() => {});
  }
}
function renderDigest() {
  const ul = $("ov-digest"); if (!ul || !state.events.length) return;
  const rows = [];
  try { rows.push({ h: dealsLine() }); } catch {}
  try { const f = fpiLine(); if (f) rows.push({ h: f }); } catch {}
  (state.homeAlerts || []).forEach((a) => rows.push({ h: `<b>${esc(a.k)}:</b> ${esc(a.t)}. ${esc(a.s)}`, go: a.go }));
  const nf = ovRegs?.st?.fpi_new_30d; if (nf != null) rows.push({ h: `<b>${nfmt(nf)}</b> new FPIs registered in the last 30 days (NSDL register).`, go: "directory" });
  ul.innerHTML = rows.map((r, i) => `<li>${r.h}${r.go ? ` <button type="button" class="link" data-i="${i}">Open ↗</button>` : ""}</li>`).join("");
  ul.querySelectorAll("button[data-i]").forEach((b) => b.onclick = () => { setTab(rows[+b.dataset.i].go); toTop(); });
  const tmp = document.createElement("div");
  state.digestText = rows.map((r) => { tmp.innerHTML = r.h; return "• " + tmp.textContent.replace(/\s+/g, " ").trim(); });
  $("ov-wk-sub").textContent = `Week to ${toDMY(dayStr(new Date()))}`;
}
$("ov-copy")?.addEventListener("click", async () => {
  const lines = state.digestText || []; if (!lines.length) return;
  const text = `Indian Capital Tracker · This week in Indian capital (${toDMY(dayStr(new Date()))})\n\n${lines.join("\n")}\n\nSources: NSDL, NSE, SEBI, RBI and DPIIT (official); news reports (not independently verified).\n${location.origin}${location.pathname}`;
  try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement("textarea"); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); } catch {} t.remove(); }
  const b = $("ov-copy"); b.textContent = "Copied"; setTimeout(() => { b.textContent = "Copy brief"; }, 1800); showToast("Brief copied to clipboard", "overview");
});
function renderOvFdi() {
  const el = $("ov-fdi"); if (!el) return;
  const rows = (flows.dpiit || []).filter((r) => r.kind === "annual"), yrs = [...new Set(rows.map((r) => r.fy))].sort();
  if (!yrs.length) { el.innerHTML = `<div class="sub">FDI figures from DPIIT have not loaded yet.</div>`; return; }
  if (!el.clientWidth) { if (++ovc.tries < 30) requestAnimationFrame(renderOvFdi); return; }
  ovc.tries = 0;
  const av = (fy, name) => rows.find((r) => r.fy === fy && r.name === name)?.usd_m ?? 0;
  const part = fdiPartAnnual(flows.dpiit, yrs[yrs.length - 1]);
  const pts = yrs.map((fy, i) => ({ fy, v: av(fy, "Total FDI"), eq: av(fy, "Equity"), partial: i === yrs.length - 1, short: i === yrs.length - 1 && part }));
  el.dataset.title = "Total FDI into India by financial year";
  barChart(el, pts, { height: 190, line: pctLine("Change on previous year"), label: (p) => `FY${p.fy.slice(5)}`,
    tip: (p) => `<b>FY ${p.fy}${p.short ? ` (${p.short}, provisional)` : p.partial ? " (provisional)" : ""}</b><div class="row"><span>Total FDI</span><span>${usdBr(p.v)}</span></div><div class="row"><span>of which equity</span><span>${usdBr(p.eq)}</span></div>` });
  $("ov-fdi-sub").textContent = `DPIIT · total FDI by financial year, FY ${yrs[0]} to FY ${yrs[yrs.length - 1]} · lighter bar = provisional${part ? `, ${part} only` : ""}`;
}
const PRESETS = [
  { h: "Who is buying", d: "Foreign investors and the Indian companies they backed, last 90 days", f: { type: "entry", period: "90" }, n: () => stCount("entry"), u: "investments" },
  { h: "Who is selling", d: "Foreign investors who sold or exited, last 90 days", f: { type: "exit", period: "90" }, n: () => stCount("exit"), u: "sales and exits" },
  { h: "Stakes of 1% or more", d: "Holders named in company shareholding filings", f: { links: "stakes" }, n: () => (state.holdings || []).length, u: "filed holdings" },
];
const stCount = (t) => state.events.filter((e) => Date.now() - new Date(e.published_at || e.fetched_at) < 90 * 864e5 && (e.flow_kind || "capital") === "capital" && e.event_types.includes(t)).length;
function applyInvPreset(f) {
  clearView(); setTab("investors"); toTop();
  $("preset").value = f.period || "all"; applyPreset();
  $("icat").value = f.type || ""; $("isort").value = f.links ? "holdings" : "active";
  document.querySelector(`#iview [data-v="${f.links ? "holders" : "news"}"]`).click();
}
function renderPresets() {
  const box = $("ov-presets"); if (!box) return;
  box.innerHTML = PRESETS.map((p, i) => `<button type="button" class="sp" data-i="${i}"><span class="l">${p.h}</span><span class="n">${nfmt(p.n())}</span><span class="s2">${p.u}</span><span class="sd">${p.d}</span><span class="sg">Open list →</span></button>`).join("");
  box.querySelectorAll(".sp").forEach((b) => b.onclick = () => applyInvPreset(PRESETS[+b.dataset.i].f));
}
// ---------- Morning tape: four figures from the live series, each with its source grade ----------
function streakOf(d) {
  const last = d[d.length - 1]; if (!last || !last.Total) return null;
  const sg = Math.sign(last.Total); let n = 0, sum = 0;
  for (let i = d.length - 1; i >= 0 && Math.sign(d[i].Total) === sg; i--) { n++; sum += d[i].Total; }
  return { n, sum, dir: sg > 0 ? "in" : "out", capped: n === d.length };   // capped: the streak runs to the start of the loaded series, so n is a lower bound
}
function tapeDeal() {
  const now = Date.now(), pick = (h) => state.events.filter((e) => e.event_type !== "regulation" && now - new Date(e.published_at || e.fetched_at) < h * 36e5 && amountCr(e) && FIRM.has(e.deal_stage) && e.flow_kind !== "presence" && isNamedDeal(e)).sort((a, b) => amountCr(b).usd - amountCr(a).usd)[0];
  const a = pick(24); if (a) return { e: a, w: "24h" };
  const b = pick(168); return b ? { e: b, w: "7d" } : null;
}
function tapeRule() {
  const d = (e) => String(e.issued_on || (e.published_at || "").slice(0, 10));
  return state.events.filter((e) => e.event_type === "regulation").sort((a, b) => d(b).localeCompare(d(a)))[0] || null;
}
function renderTape() {
  const box = $("tape-cells"); if (!box || !state.events.length) return;
  const d = flows.daily, cells = [];
  const cell = (l, v, s, tone) => `<div class="tc"><div class="l">${l}</div><div class="v ${tone || ""}">${v}</div><div class="s2">${s}</div></div>`;
  const dl = tapeDeal();
  cells.push(dl ? cell(`Largest disclosed ${dl.e.event_type === "exit" ? "sale" : "deal"} · ${dl.w}`, amtTag(dl.e), `${newPill(dl.e)}<a href="${safeUrl(dl.e.url)}" target="_blank" rel="noopener">${esc(dealLine(dl.e).replace(/^(.{90}\S*)\s.*$/, "$1…"))}</a> ${gradePill(srcOf(dl.e)[1] === "news" ? "C" : "A")}`)
    : cell("Largest disclosed deal", "–", "No agreed or completed deal with an amount in the last 7 days"));
  const ru = tapeRule();
  if (ru) {
    const days = ru.effective_on ? Math.ceil((new Date(ru.effective_on) - Date.now()) / 864e5) : null;
    const eff = ru.effective_on ? `Effective ${toDMY(String(ru.effective_on))}${days != null && days > 0 ? ` (in ${days} day${days === 1 ? "" : "s"})` : ""}` : "No effective date given";
    cells.push(cell(`Latest rule update · ${esc(ru.regulator || "Regulator")}`, `${esc(ru.doc_type ? (DOC_TYPES[ru.doc_type] || ru.doc_type) : "Document")}${ru.issued_on ? ` · ${toDMY(String(ru.issued_on))}` : ""}`, `${newPill(ru)}<a href="${safeUrl(ru.url)}" target="_blank" rel="noopener">${esc(ru.title.replace(/^(.{80}\S*)\s.*$/, "$1…"))}</a><br>${eff} ${gradePill("A", "Grade A: the regulator's own document")}${ru.verified_on || ru.doc_type === "consultation paper" ? ` <span class="src-tag">${regStatusLabel(ru)}</span>` : ""}`));
  } else cells.push(cell("Latest rule update", "–", "No SEBI, RBI or tax rule yet"));
  const st = streakOf(d);
  cells.push(st ? cell("FPI streak", `${st.n}${st.capped ? "+" : ""} session${st.n === 1 ? "" : "s"}`, `Net ${st.dir === "in" ? "inflow" : "outflow"}, ${crore(st.sum)} in total${st.capped ? "<br>At least this long: the loaded series starts here" : ""}`, st.dir)
    : flows.loaded ? cell("FPI streak", "–", "No net flow on the latest session")
    : cell("FPI streak", "–", `The NSDL figures did not load. <button type="button" class="link" data-retry-flows>Try again</button>`));
  box.innerHTML = cells.join("");
  box.querySelectorAll("[data-retry-flows]").forEach((b) => { b.onclick = async () => { b.disabled = true; b.textContent = "Loading…"; await loadFlows(); try { render(); } catch {} }; });
  const t = (k) => state.latest?.[k] ? `${istTime(state.latest[k])} IST` : "–";
  if (state.lastReview && Date.now() - new Date(state.lastReview) > REVIEW_LATE) $("tape-rev").textContent = `News review is late: last done ${istTime(state.lastReview)} IST`;
  $("tape-ts").textContent = `NSDL run ${t("nsdl_flows")} · News reviewed ${state.lastReview ? `${istTime(state.lastReview)} IST` : "–"}`;
  try { glossify(box); } catch {}
  try { window.ictTick && ictTick(box, ["tape", ".tc:nth-child(1) .v", ".tc:nth-child(3) .v"]); } catch {}
}
const drawToday = (failed) => part("/today.js", () => ictToday.draw(failed), "today");   // the three opening sentences
function renderHomeV3() {
  if (!$("ov-kpi4")) return;
  drawToday();
  try { renderNewBar(); renderTape(); } catch (e) { console.error(e); }
  const pk = personaGet(), P = PERSONAS[pk], go = $("pp-go");
  document.querySelectorAll(".pp-b").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.persona === pk)));
  go.innerHTML = P ? `<span class="pp-about">${P.about}</span>` + P.go.map((g, i) => `<button type="button" class="pp-link" data-g="${i}">${g[0]} ${g[1].href ? "↗" : "→"}</button>`).join("") : `<span class="pp-about">Pick a view to tailor the shortcuts, the chart and the top deals.</span>`;
  go.querySelectorAll("[data-g]").forEach((b) => b.onclick = () => goSpec(P.go[+b.dataset.g][1]));
  document.querySelectorAll("#ov-ctabs button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.c === ovc.tab)));
  $("ov-pane-fpi").hidden = ovc.tab !== "fpi"; $("ov-pane-fdi").hidden = ovc.tab !== "fdi";
  renderKpi4(); renderDigest(); renderPresets();
  if (ovc.tab === "fdi") renderOvFdi();
  try { glossifyPage(); } catch {}
}
// The world map of flows, drawn only when it comes near the screen (it needs a 55 KB outline file).
let ovMap = null;
const openMapCountry = (c) => { cty.c = c.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, ""); setTab("country"); toTop(); };
const drawOvMap = () => Promise.all([loadScript("/world.js"), loadScript("/flowmap.js")]).then(() => ictMap.draw($("ov-map"), null, openMapCountry)).catch((e) => console.error(e));
function watchOvMap() {
  if (ovMap === "on") return drawOvMap();   // redraw when the currency changes
  if (ovMap) return;
  ovMap = new IntersectionObserver((x) => { if (x.some((i) => i.isIntersecting)) { ovMap.disconnect(); ovMap = "on"; drawOvMap(); } }, { rootMargin: "300px" });
  ovMap.observe($("ov-map"));
}
function renderOverview() { watchOvMap();  renderOverviewCore(); try { renderHomeV3(); } catch (e) { console.error(e); } }
function renderOverviewCore() {
  renderHome();
  renderAlerts();
  renderOvRegChanges();
  if (!odi.ovLoaded) { odi.ovLoaded = true; loadOvOdi(); }
  if (!$("tab-overview") || !state.events.length) return;
  // (The old cross-tab tiles are hidden now, so Home no longer downloads the exchange deal history for them.)
  const now = Date.now(), t7 = (e) => now - new Date(e.published_at || e.fetched_at) < 7 * 864e5;
  const d = flows.daily, last = d[d.length - 1];
  const mon = last ? d.filter((x) => x.day.startsWith(last.day.slice(0, 7))).reduce((a, x) => a + x.Total, 0) : null;
  const st = ovRegs?.st || {};
  $("ov-tiles").innerHTML = [
    last && tile(`FPI net, ${toDMY(last.day)}`, crore(last.Total), "Latest session", Math.sign(last.Total)),
    last && tile(`FPI net, ${monLabel(last.day)} so far`, crore(mon), "Month to date", Math.sign(mon)),
    tile("New FPIs, last 30 days", st.fpi_new_30d != null ? nfmt(st.fpi_new_30d) : "–", "NSDL register", 0),
  ].filter(Boolean).join("");
  if (last) {
    $("ov-flow-sub").textContent = `NSDL · ${toDMY(last.day)}`;
    // One line on what drove the day; the full reasons are on the Flows page.
    const big = [["Shares", last.Equity], ["Bonds", last.Debt]].filter(([, v]) => Math.sign(v) === Math.sign(last.Total)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
    $("ov-flow").innerHTML = big ? `<p class="sub">${big[0]} ${Math.abs(big[1]) >= Math.abs(last.Total) / 2 ? "drove most of it" : "were the biggest part"}: ${crore(big[1])}. <button type="button" class="link" id="ov-why">See why ↗</button></p>` : "";
    if (big) $("ov-why").onclick = () => { setTab("flows"); part("/why.js", () => $("why-d").scrollIntoView({ block: "start" }), "why-d"); };
    // Drawn at the card's width, so wait until the layout has given it one.
    const wait = !$("ov-fpibars").clientWidth;
    if (wait && state.tab === "overview" && (state.ovTry = (state.ovTry || 0) + 1) < 30) requestAnimationFrame(renderOverview);
    if (!wait) state.ovTry = 0;
    if (!wait) {
    const pts = d.slice(-20).map((x) => ({ ...x, v: usdMOf(x.Total) }));
    $("ov-fpibars").dataset.title = "FPI net investment, recent trading days";
    barChart($("ov-fpibars"), pts, {
      height: innerWidth >= 1200 ? 250 : 190, axis: usdAxis, line: cumLine(),
      label: (p) => `${p.day.slice(8, 10)} ${MON[+p.day.slice(5, 7) - 1]}`,
      tip: (p) => `<b>${toDMY(p.day)}</b><div class="row"><span>All segments</span><span>${crore(p.Total)}</span></div><div class="row"><span>Equity</span><span>${crore(p.Equity)}</span></div><div class="row"><span>Debt</span><span>${crore(p.Debt)}</span></div>`,
    });
    }
  } else $("ov-flow").innerHTML = `<div class="sub">No FPI figures yet.</div>`;
  // Biggest deals of the week by reported amount.
  const deals = uniqueDeals(state.events.filter((e) => t7(e) && amountCr(e) && FIRM.has(e.deal_stage) && e.flow_kind !== "presence" && isNamedDeal(e))).sort((a, b) => amountCr(b).usd - amountCr(a).usd);
  asofStamps(deals);
  const pk = personaGet(), pdeals = (pk === "pe" ? deals.filter((e) => typeOf(e) === "entry") : deals).slice(0, 5);
  $("ov-deals").innerHTML = pdeals.length ? pdeals.map((e, i) => `<div class="ovrow dl"><span class="rk">${i + 1}</span><div style="min-width:0"><div class="t"><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(dealLine(e))}</a></div><div class="sub">${newPill(e)}${window.ictCompany?.link(e.target, e.target)?.concat(" · ") || ""}<span class="dir dir-${typeOf(e)}">${TYPES[typeOf(e)]}</span> · ${ago(e.published_at || e.fetched_at)} ${srcTag(e)}</div></div>${amtTag(e)}</div>`).join("")
    : `<div class="sub">No deals with a reported amount in the last 7 days.</div>`;
  renderFollowing();
  if (!moreOpen()) return;
  $("ov-stories").innerHTML = state.events.slice(0, 6).map((e) => `<div class="ovrow scard"><div style="min-width:0"><div class="t"><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a></div>
      <div class="meta" style="margin-top:5px">${typePill(typeOf(e))}${srcTag(e)}<span>${ago(e.published_at || e.fetched_at)}</span></div></div>${amtTag(e)}</div>`).join("");
  if (ovRegs) {
    const rows = [...ovRegs.f.map((r) => ({ n: r.name, m: `FPI · ${r.country ? countryName(r.country) : ""} · Cat ${r.category || ""}`, d: r.registered_on, c: "var(--in)" }))].sort((a, b) => String(b.d || "").localeCompare(String(a.d || ""))).slice(0, 7);
    $("ov-regs").innerHTML = rows.map((r) => `<div class="ovrow"><div style="min-width:0"><div class="t">${esc(r.n)}</div><div class="meta" style="margin-top:5px"><span class="tg"><i style="background:${r.c}"></i>${esc(r.m)}</span> ${gradePill("A", "Grade A: NSDL register")}</div></div><span class="side">${toDMY(r.d)}</span></div>`).join("") || `<div class="sub">No new registrations.</div>`;
  }
  // The last 30 days: reported amounts by category, and investors with the most stories.
  const m30 = state.events.filter((e) => now - new Date(e.published_at || e.fetched_at) < 30 * 864e5);
  const groups = KPI_GROUPS.filter((g) => g.types.length).map((g) => {
    const list = m30.filter((e) => e.event_types.some((t) => g.types.includes(t)) && (e.flow_kind || "capital") === "capital");
    // Headline pledges (e.g. "$100bn over 10 years") would swamp the sums, so amounts over $10bn are left out.
    const withAmt = uniqueDeals(list.filter((e) => amountCr(e) && amountCr(e).usd <= 10000 && FIRM.has(e.deal_stage) && isNamedDeal(e)));
    return { g, n: list.length, k: withAmt.length, cr: withAmt.reduce((a, e) => a + amountCr(e).cr, 0) };
  });
  const top = Math.max(...groups.map((x) => x.cr), 1);
  const inv = new Map();
  m30.forEach((e) => (e.parties.length ? e.parties : e.investor ? [{ name: e.investor }] : []).forEach((p) => {
    const k = invKey((p.name || "").trim()); if (!k || GENERIC.test(p.name || "")) return;
    const r = inv.get(k) || { name: p.name, n: 0, cr: 0, types: new Set() };
    const a = amountCr(e); r.n++; r.cr += a && a.usd <= 10000 && FIRM.has(e.deal_stage) && e.flow_kind !== "presence" ? a.cr : 0; e.event_types.forEach((t) => r.types.add(t)); inv.set(k, r);
  }));
  const busiest = [...inv.values()].sort((a, b) => b.n - a.n || b.cr - a.cr).slice(0, 6);
  $("ov-week").innerHTML = `<div class="m30"><div>
      ${groups.map((x) => `<div class="m30row"><div class="m30l"><b>${x.g.label}</b><span class="sub">${x.n} capital deal${x.n === 1 ? "" : "s"}${x.k ? ` · ${x.k} agreed or completed with an amount` : ""}</span></div>
        <div class="m30bar"><i style="width:${x.cr / top * 100}%;background:${color(x.g.types[0])}"></i></div><div class="m30v">${x.cr ? bothH(x.cr) : "–"}</div></div>`).join("")}
      <p class="note" style="margin:8px 0 0">Sum of amounts for agreed or completed capital deals only: plans, pledges, talks and business-presence news are left out. Many deals disclose no amount.</p></div>
    <div>${busiest.map((r, i) => `<div class="ovrow"><span class="rank">${i + 1}</span><div style="min-width:0"><div class="t">${esc(r.name)}</div><div class="meta" style="margin-top:4px">${[...r.types].map(tg).join("")}</div></div><span class="side">${r.n} stor${r.n === 1 ? "y" : "ies"}${r.cr ? `<br>${bothH(r.cr)}` : ""}</span></div>`).join("") || `<div class="sub">No named investors in the last 30 days.</div>`}</div></div>`;
  document.querySelectorAll("#ov-tiles .ftile, #ov-cross .ftile").forEach((t) => { t.hidden = t.querySelector(".n")?.textContent.trim() === "–"; });
  renderBreakdown();
}

// ---------- Feed board: one column per category (desktop); the list stays on phones ----------
let feedView = load("ict-feed-view") || "list";
const boardOn = () => feedView === "board" && matchMedia("(min-width:701px)").matches;
function renderBoard() {
  const on = boardOn();
  $("board").hidden = !on; $("feed").hidden = on;
  document.querySelectorAll("#fview button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === feedView));
  if (!on) return;
  const rows = filtered();
  const cols = KPI_GROUPS.map((g, i) => ({ ...g, i })).filter((g) => g.types.length && (!state.types.size || g.types.some((t) => state.types.has(t))));
  $("board").style.gridTemplateColumns = `repeat(${cols.length},minmax(0,1fr))`;
  $("board").innerHTML = cols.map((g) => {
    const t = g.types[0], list = rows.filter((e) => e.event_types.some((x) => g.types.includes(x)));
    const card = (e) => {
      const who = e.parties.length ? e.parties[0].name : e.investor, own = e.event_types.find((x) => g.types.includes(x));
      const kind = g.types.length > 1 ? typePill(own) : "";
      return `<div class="bk scard"><div class="meta">${isNew(e) ? `<span class="newtag">New</span>` : ""}${kind}${stageTag(e)}${presTag(e)}${promTag(e)}${who ? `<span class="tg"><i style="background:${color(own)}"></i>${esc(who).slice(0, 26)}</span>` : ""}</div>
        <a class="t" href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a><div class="scard-foot">${amtTag(e)}${termsTag(e)}${srcTag(e)}</div><div class="m">${ago(e.published_at || e.fetched_at)} · ${esc(e.source_name || e.source)}${e.reports > 1 ? ` · ${e.reports} reports` : ""} · <button class="link sharebtn" type="button" data-share="${esc(e.id)}">Copy link</button></div></div>`;
    };
    return `<div class="bcol"><div class="bcolh"><span class="tg" style="background:none;padding:0"><i style="background:${color(t)}"></i></span>${g.label}<span class="c">${list.length}</span></div>
      ${list.slice(0, 12).map(card).join("") || `<div class="sub" style="padding:8px">Nothing in this period.</div>`}
      ${list.length > 12 ? `<button class="reset bmore" data-more="${g.i}">Show all ${list.length}</button>` : ""}</div>`;
  }).join("");
}
document.querySelectorAll("#fview button").forEach((b) => b.onclick = () => { feedView = b.dataset.v; store("ict-feed-view", feedView); renderBoard(); });
$("board").addEventListener("click", (ev) => {
  const m = ev.target.closest("[data-more]");
  if (m) { feedView = "list"; state.types = new Set(KPI_GROUPS[m.dataset.more].types); render(); }
});
// Phones fire "resize" when the address bar slides in or out; only a change of width needs a redraw.
let lastResizeW = innerWidth;
addEventListener("resize", () => { if (innerWidth === lastResizeW) return; lastResizeW = innerWidth; clearTimeout(state.bt); state.bt = setTimeout(() => { renderBoard(); if (state.tab === "overview") renderOverview(); }, 200); });

// ---------- Directory: NSDL's FPI register and IFSCA's directory of GIFT IFSC entities ----------
// Both lists are too long to load at once, so each search asks the database for one page of matches.
const GIFT_NON_FIN = ["Qualified Jewellers", "Metals & Commodities entities", "Surrendered/Cancelled CoRs"];
const dir = { new30: false, fin: true, view: "fpi", shown: 0, size: 50, stats: null, meta: false, seq: 0, sort: { col: "registered", desc: true }, isort: { col: "registered", desc: true } };
// GIFT IFSC table columns that can be sorted.
const IFSC_SORT = {
  name: [(d) => `name.${d ? "desc" : "asc"}`, false],
  type: [(d) => `sub_category.${d ? "desc" : "asc"}.nullslast,name.asc`, false],
  registered: [(d) => d ? "reg_date.desc.nullslast,first_seen.desc,name.asc" : "reg_date.asc.nullslast,name.asc", true],
};
// FPI table columns that can be sorted, and the database order for each direction.
const FPI_SORT = {
  name: [(d) => `name.${d ? "desc" : "asc"}`, false],
  country: [(d) => `country.${d ? "desc" : "asc"},name.asc`, false],
  registered: [(d) => d ? "registered_on.desc.nullslast,reg_year.desc.nullslast,serial.desc.nullslast" : "reg_year.asc.nullslast,serial.asc.nullslast", true],
  valid: [(d) => `valid_upto.${d ? "desc" : "asc"}.nullslast,name.asc`, false],
};
// One spelling per country everywhere (the NSDL, IFSCA, RBI and news sources each write them differently).
const COUNTRY_CANON = { "UNITED STATES OF AMERICA": "United States", "UNITED STATES": "United States", USA: "United States", US: "United States", "U.S.": "United States",
  "UNITED KINGDOM": "United Kingdom", UK: "United Kingdom", "U.K.": "United Kingdom", "UNITED ARAB EMIRATES": "UAE", UAE: "UAE",
  "INDIA IFSC [GIFT CITY]": "GIFT City (IFSC)", "INDIA IFSC (GIFT CITY)": "GIFT City (IFSC)", "GIFT IFSC": "GIFT City (IFSC)", "GIFT CITY": "GIFT City (IFSC)",
  "KOREA, REPUBLIC OF": "South Korea", KOREA: "South Korea", "REPUBLIC OF KOREA": "South Korea", "HONG KONG SAR": "Hong Kong", "RUSSIAN FEDERATION": "Russia",
  "TAIWAN, PROVINCE OF CHINA": "Taiwan", "VIET NAM": "Vietnam", "THE NETHERLANDS": "Netherlands", "CAYMAN ISLANDS": "Cayman Islands", "CAYMAN ISLAND": "Cayman Islands", HONGKONG: "Hong Kong", "BRITISH VIRGIN ISLANDS": "British Virgin Islands",
  "REPUBLIC OF MALTA": "Malta", "REPUBLIC OF SLOVENIA": "Slovenia", "KINGDOM OF BHUTAN": "Bhutan" };
const countryName = (c) => { const t = String(c ?? "").trim(); return t ? COUNTRY_CANON[t.toUpperCase()] || titleCase(t) : ""; };
const SHORT_COUNTRY = COUNTRY_CANON;
// Exchange files write client names in capitals (NORWEST VENTURE PARTNERS X MAURITIUS). Shown in normal case; words that really are
// capitals (LLC, ICAV, HDFC, UBS…) stay as they are. Mixed-case text is left alone.
const NAME_CAPS = new Set("AIIB LLC LLP LP PLC ICAV SICAV UCITS ETF FPI ODI NPS HDFC ICICI SBI LIC UBS BNP HSBC JP DSP IIFL KKR TPG CVC GIC ADIA USA UK UAE IFSC GIFT IT AI AG SA NV BV SE AB AS AIF VCC FII DII PCC ESG EM NSE BSE SEBI RBI FDI II III IV VI VII VIII IX XI XII HK FZE DMCC SPC FCP SCA SAS SRL BHD PJSC OPC REIT INVIT AMC MF PMS CPPIB CPP ADQ PIF QIA KIA CDPQ OMERS GSAM JPMORGAN MSCI FTSE ICICI IDFC IDBI AU SIDBI NABARD IFC IHC MUFG WAM ACC".split(" "));
const NAME_SUFFIX = { GMBH: "GmbH", PTE: "Pte", LTD: "Ltd", INC: "Inc", CORP: "Corp", CO: "Co" }, NAME_SMALL = new Set(["AND", "OF", "THE", "FOR", "ON", "IN"]);
const NC_MEMO = new Map();
function nameCase(v) {
  const t = String(v ?? ""); if (!/[A-Z]{2}/.test(t)) return t;
  const hit = NC_MEMO.get(t); if (hit !== undefined) return hit;
  const out = nameCaseRaw(t).replace(/^360 One\b/, "360 ONE"); NC_MEMO.set(t, out); return out;
}
function nameCaseRaw(t) {
  const words = t.split(/(\s+)/), isCap = (w) => /^[A-Z(][A-Z.'&,:()\-]*$/.test(w) && w.replace(/[^A-Z]/g, "").length >= 2;
  const caps = words.filter(isCap).length, longer = words.filter((w) => w.replace(/[^A-Za-z]/g, "").length >= 3), longCaps = longer.filter(isCap).length;
  // Only text that is mostly capitals is changed; a headline that merely mentions KKR or an IPO is left alone.
  if (!longer.length || longCaps / longer.length < 0.6 || (caps < 2 && longer.length > 1)) return t;
  return words.map((w, i) => {
    if (!isCap(w)) return w;
    const bare = w.replace(/[^A-Z]/g, "");
    if (NAME_SUFFIX[bare]) return w.replace(/[A-Z]+/, NAME_SUFFIX[bare]);
    if (NAME_SMALL.has(bare) && i > 0) return w.toLowerCase();
    if (NAME_CAPS.has(bare) || (bare.length <= 4 && !/[AEIOUY]/.test(bare))) return w;   // LLC, HDFC, UBS… and consonant-only initials (BNP, HSBC)
    return w.replace(/[A-Z]+/g, (m) => m[0] + m.slice(1).toLowerCase());
  }).join("");
}
// "NORWEST VENTURE PARTNERS X MAURITIUS sold Amagi Media Labs…": only the client's name (before bought/sold) is in capitals.
// Feeds print the rupee sign as a stray ` and sometimes cut a headline right after "Rs".
const tidyTitle = (t) => String(t ?? "").replace(/`\s*(?=\d)/g, "₹").replace(/`/g, "'").replace(/(?: ahead)? (?:of|for|at|to|worth) Rs\.?\s*$/i, "");
const nseTitle = (t) => { const m = /^(.+?)( (?:bought|sold) .*)$/.exec(String(t ?? "")); return m ? nameCase(m[1]) + m[2] : t; };
const nameCaseParty = (p) => (p && p.name ? { ...p, name: nameCase(p.name) } : p);
// SEBI's sub-category names are long; the table shows a short form and keeps the full name on hover.
const FPI_TYPE = {
  "Appropriately Regulated Fund": "Regulated fund",
  "Unregulated fund whose Investment Manager is Category I FPI": "Unregulated fund, Category I manager",
  "Unregulated fund - Limited Partnership / Trust": "Unregulated fund (LP or trust)",
  "Appropriately Regulated - Investment Manager": "Regulated investment manager",
  "Appropriately regulated fund not eligible as Category-I FPI": "Regulated fund (Category II)",
  "Entity whose Investment Manager is Category I FPI from FATF member country": "Entity with Category I manager",
  "Entity controlled or at least 75% owned by Government and Government related investor(s)": "Government-owned entity",
  "Appropriately Regulated - Insurance or Reinsurance Entity": "Insurer or reinsurer",
  "Appropriately Regulated - Bank": "Bank",
};
const titleCase = (s) => (s || "").toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(Of|And|The)\b/g, (w) => w.toLowerCase()).replace(/\bIfsc\b/g, "IFSC").replace(/\[Gift City\]/i, "(GIFT City)");
const nfmt = (n) => Number(n || 0).toLocaleString("en-IN");
// PostgREST filter text: drop characters that have meaning in its syntax.
const term = (s) => s.trim().replace(/[,()"*\\:]/g, " ").replace(/\s+/g, " ");

// All rows of a large table, a page at a time (the API caps one response); stable order so pages do not overlap.
// Every row of a large table, 1,000 at a time. Pages are fetched four at a time (was one after another, which kept
// Market data blank for about 10 seconds while the exchange-deal history paged in).
async function apiAll(path, order = "key") {
  const out = [], page = (o) => api(`${path}${path.includes("?") ? "&" : "?"}order=${order}&limit=1000&offset=${o}`);
  for (let o = 0; o < 100000; o += 4000) {
    const pages = await Promise.all([0, 1000, 2000, 3000].map((d) => page(o + d)));
    let short = false;
    for (const rows of pages) { if (short) break; out.push(...rows); if (rows.length < 1000) short = true; }
    if (short) break;
  }
  return out;
}
// The exchange bulk/block deal history is used by three views; it is downloaded once and shared.
const dealRecords = () => dealRecords.p ||= apiAll("feed_records?select=dataset,key,as_of,data&dataset=in.(nse_deals,bse_deals)").catch((e) => { dealRecords.p = null; throw e; });
async function apiPage(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: KEY, Prefer: "count=exact" } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || res.statusText);
  const total = +(res.headers.get("content-range") || "").split("/")[1] || 0;
  return { rows: await res.json(), total };
}

// FPI assets under custody by sector (NSDL, via the daily data job): latest date in the file.
// AUC by country: NSDL's top-10 table, shown as published (column names come from the file).
async function countryAum() {
  try {
    if (dir.country === undefined) dir.country = (await api("feed_records?select=data&dataset=eq.nsdl&key=eq.fpi_auc_country_top10&limit=1"))[0]?.data || null;
  } catch { dir.country = null; }
  if (!dir.countryN) try { dir.countryN = new Map((await api("fpi_country_counts?select=country,n")).map((c) => [String(c.country || "").toUpperCase(), c.n])); } catch {}
  const t = (dir.country || []).find((x) => x.rows && x.rows.length);
  if (!t) return "";
  const n = (v) => typeof v === "number" ? v : 0;
  const get = (r, re) => Object.entries(r).filter(([k]) => re.test(k)).reduce((a, [, v]) => a + n(v), 0);
  const rows = t.rows.map((r) => ({ c: r.Country, total: n(r["AUC (INR Cr.)_Total"]), eq: n(r["AUC (INR Cr.)_Equity"]), debt: get(r, /^AUC \(INR Cr\.\)_Debt_/) }));
  const all = rows.find((r) => /^total$/i.test(r.c)), list = rows.filter((r) => r !== all && r.c);
  const max = Math.max(...list.map((r) => r.total), 1);
  return `<h2 class="fsec">Assets held by country</h2><p class="note">FPI assets under custody for the ten largest countries, in the currency you chose, with a second currency in brackets (NSDL). ${all ? `All countries: ${bothT(all.total)}.` : ""}</p>
    <div class="ftable-wrap"><div class="scroll"><table class="ftable"><thead><tr><th>Country</th><th class="num">Equity</th><th class="num">Debt</th><th class="num">Total</th><th class="num">Share</th><th class="num">FPIs registered</th><th></th></tr></thead><tbody>${list.map((r) =>
      `<tr><td>${esc(countryName(r.c))}</td><td class="num">${bothH(r.eq)}</td><td class="num">${bothH(r.debt)}</td><td class="num">${bothH(r.total)}</td><td class="num">${all ? (r.total / all.total * 100).toFixed(1) + "%" : "–"}</td><td class="num">${dir.countryN?.has(String(r.c).toUpperCase()) ? nfmt(dir.countryN.get(String(r.c).toUpperCase())) : "–"}</td><td style="width:22%"><div style="height:6px;border-radius:3px;background:var(--accent);width:${(r.total / max * 100).toFixed(1)}%"></div></td></tr>`).join("")}</tbody></table></div></div>`;
}

$("dir-aum").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-sector]");
  if (!b) return;
  state.sector = b.dataset.sector; state.country = null; state.story = null; state.types.clear(); setTab("feed"); render(); toTop(true);
});

async function renderAum() {
  const w = $("dir-aum");
  const country = await countryAum();
  try {
    if (!dir.aum) dir.aum = (await api("feed_records?select=data&dataset=eq.fpi_sector&limit=200")).map((r) => r.data);
  } catch { dir.aum = null; }
  const rows = dir.aum || [];
  const cols = rows[0] ? Object.keys(rows[0]) : [];
  const dates = [...new Set(cols.map((c) => /^AUC as on (.+?)_IN INR Cr\./.exec(c)?.[1]).filter(Boolean))];
  const last = dates[dates.length - 1];
  if (!last) { w.innerHTML = country; return; }
  const num = (v) => parseFloat(String(v ?? "").replace(/,/g, "")) || 0;
  const pre = `AUC as on ${last}_IN INR Cr._`;
  const val = (r, suffix) => num(r[pre + suffix]);
  const grand = rows.find((r) => /grand total/i.test(r.Sectors || ""));
  const total = grand ? val(grand, "Total") : 0;
  const grp = (n) => (SECTORS.find(([, re]) => re.test(n)) || [null])[0];
  const list = rows.filter((r) => r !== grand && r.Sectors).map((r) => { const g = grp(r.Sectors); return { n: r.Sectors, eq: val(r, "Equity"), t: val(r, "Total"), g, k: g ? (state.events || []).filter((e) => sectorOf(e) === g).length : 0 }; }).sort((a, b) => b.t - a.t);
  const max = list[0]?.t || 1;
  w.innerHTML = country + `<h2 class="fsec">Assets held by sector</h2><p class="note">FPI assets under custody as on ${esc(last)}, in the currency you chose, with a second currency in brackets (NSDL). ${total ? `All sectors: ${bothT(total)}.` : ""}</p>
    <div class="ftable-wrap"><div class="scroll"><table class="ftable"><thead><tr><th>Sector</th><th class="num">Equity</th><th class="num">Total</th><th class="num">Share</th><th class="num" title="News stories in the same sector group, from the Feed">Stories</th><th></th></tr></thead><tbody>${list.map((r) =>
      `<tr><td>${esc(r.n)}</td><td class="num">${bothH(r.eq)}</td><td class="num">${bothH(r.t)}</td><td class="num">${total ? (r.t / total * 100).toFixed(1) + "%" : "–"}</td><td class="num">${r.g ? `<button class="link" data-sector="${esc(r.g)}" title="Open ${esc(r.g)} stories in the Feed">${nfmt(r.k)}</button>` : "–"}</td><td style="width:22%"><div style="height:6px;border-radius:3px;background:var(--accent);width:${(r.t / max * 100).toFixed(1)}%"></div></td></tr>`).join("")}</tbody></table></div></div>`;
}

async function openDirectory() {
  setTimeout(() => { try { drawTabSums(); } catch {} }, 300);
  if (!dir.meta) {
    try {
      const [[st], countries, types] = await Promise.all([api("directory_stats?select=*"), api("fpi_country_counts?select=country,n&order=n.desc"), api("ifsca_type_counts?select=*&order=n.desc")]);
      dir.stats = st;
      $("dcountry-f").innerHTML = `<option value="">All countries</option>` + countries.filter((c) => c.country).map((c) => `<option value="${esc(c.country)}">${esc(countryName(c.country))} (${nfmt(c.n)})</option>`).join("");
      const y = new Date().getFullYear();
      $("dyear-f").innerHTML = `<option value="">Any year</option>` + [0, 1, 2, 3, 4].map((i) => `<option value="${y - i}">Registered in ${y - i}</option>`).join("") + `<option value="older">Before ${y - 4}</option>`;
      dir.types = types;
      dir.countryN = new Map(countries.map((c) => [String(c.country || "").toUpperCase(), c.n]));
      const cats = [...new Map(types.map((t) => [t.category, 0])).keys()].filter(Boolean);
      const catN = (c) => types.filter((t) => t.category === c).reduce((a, t) => a + t.n, 0);
      $("icat2").innerHTML = `<option value="">All categories</option>` + cats.sort((a, b) => catN(b) - catN(a)).map((c) => `<option value="${esc(c)}">${esc(c)} (${nfmt(catN(c))})</option>`).join("");
      fillIfscaTypes();
      dir.meta = true;
    } catch (e) { $("dir-list").innerHTML = `<div class="empty">Could not load the directory: ${esc(e.message)}</div>`; return; }
  }
  if (dir.urlPend) {                                  // filters that came in the address, once their options exist
    const pe = dir.urlPend; dir.urlPend = null;
    ["dcountry-f", "dcat-f", "dyear-f", "icat2"].forEach((id) => pe[id] != null && selSet(id, pe[id]));
    fillIfscaTypes(); if (pe.itype2 != null) selSet("itype2", pe.itype2);
  }
  renderDirTiles(); runDirSearch(true); try { drawGiftViews(); } catch {}
}

// GIFT City quick views: the biggest licence categories, plus the entities registered in the last 30 days.
// ---------- GIFT City fund tracker: newly registered fund managers (FMEs) and AIFs, from IFSCA's own directory ----------
const GIFT_FME = ["Registered FME (Non-Retail)", "Registered FME (Retail)", "Authorised FME"], GIFT_AIF = ["Category I AIF", "Category II AIF", "Category III AIF"];
const giftHub = { rows: null, p: null, key: "" };
async function drawGiftHub() {
  const box = $("gift-hub"); if (!box) return;
  const on = state.tab === "gift"; box.hidden = !on; if (!on) return;
  if (!giftHub.rows) {
    if (!box.firstChild) box.innerHTML = `<div class="skl" aria-busy="true"><i></i><i></i><i></i></div>`;
    const list = encodeURIComponent(`in.(${[...GIFT_FME, ...GIFT_AIF].map((s) => `"${s}"`).join(",")})`);
    try { const got = await (giftHub.p ||= api(`ifsca_entities?select=name,sub_category,reg_no,reg_date&category=eq.Fund%20Management&sub_category=${list}&reg_date=not.is.null&order=reg_date.desc&limit=2000`)); if (!Array.isArray(got)) throw new Error("unexpected reply"); giftHub.rows = got; }
    catch (e) { giftHub.p = null; box.innerHTML = `<div class="empty">Could not load the fund tracker: ${esc(e.message)}</div>`; return; }
  }
  const rows = giftHub.rows, key = rows.length + "|" + (rows[0]?.reg_date || "") + "|" + CCY;
  if (giftHub.key === key) return; giftHub.key = key;
  const today = new Date(), iso = (d) => d.toISOString().slice(0, 10), d30 = iso(new Date(today - 30 * 864e5)), yr = String(today.getFullYear());
  const isFme = (r) => GIFT_FME.includes(r.sub_category), n = (f) => rows.filter(f).length;
  const months = []; for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(today.getFullYear(), today.getMonth() - i, 1)); months.push({ m: d.toISOString().slice(0, 7), lab: `${MONTH_ABBR[d.getUTCMonth()]}${d.getUTCMonth() === 0 ? " " + String(d.getUTCFullYear()).slice(2) : ""}` }); }
  const pts = months.map((o) => { const inM = rows.filter((r) => String(r.reg_date).slice(0, 7) === o.m); const fme = inM.filter(isFme).length; return { ...o, fme, aif: inM.length - fme, v: inM.length }; });
  const typeRow = (r) => r.sub_category.replace("Registered ", "").replace(" (Non-Retail)", " · non-retail").replace(" (Retail)", " · retail");
  box.innerHTML = `<div class="ftiles">${[
    tile("Fund management entities (FMEs)", nfmt(n(isFme)), "Registered and authorised, as listed by IFSCA", 0),
    tile("Alternative investment funds (AIFs)", nfmt(rows.length - n(isFme)), "Category I, II and III", 0),
    tile("New FMEs and AIFs, last 30 days", nfmt(n((r) => r.reg_date > d30)), `${nfmt(n((r) => r.reg_date > d30 && isFme(r)))} FMEs · ${nfmt(n((r) => r.reg_date > d30 && !isFme(r)))} AIFs`, 0),
    tile(`Fund managers and AIFs registered in ${yr}`, nfmt(n((r) => String(r.reg_date).startsWith(yr))), `${nfmt(n((r) => String(r.reg_date).startsWith(yr) && isFme(r)))} FMEs · ${nfmt(n((r) => String(r.reg_date).startsWith(yr) && !isFme(r)))} AIFs`, 0)].join("")}</div>
    <div class="fcard"><div class="fhead"><div><h3>New fund managers and AIFs by month</h3><div class="sub">Registration date in IFSCA's directory of regulated entities · last 12 months</div></div></div><div class="fchart" id="gift-hub-chart"></div></div>
    <div class="fcard"><div class="fhead"><div><h3>Most recently registered</h3><div class="sub">Fund managers and AIFs, newest first</div></div></div>${mkTable(["Name", "Type", "Reg. no.", "Registered"], rows.slice(0, 15).map((r) => [r.name, typeRow(r), r.reg_no || "–", toDMY(r.reg_date)]), 2)}
      <p class="dsrc" data-src="ifsca_directory" data-what="IFSCA Directory of Regulated Entities"></p></div>`;
  barChart($("gift-hub-chart"), pts, { count: true, height: 200, label: (p) => p.lab, axis: (v) => nfmt(v), line: { kind: "cum", name: "12-month running total", full: (v) => nfmt(v) },
    tip: (p) => `<b>${esc(p.lab)}</b><div class="row"><span>Fund managers (FMEs)</span><span>${nfmt(p.fme)}</span></div><div class="row"><span>AIFs</span><span>${nfmt(p.aif)}</span></div>` });
  try { renderSources(); } catch {}
}
function drawGiftViews() {
  try { drawGiftHub(); } catch (e) { console.error(e); }
  const box = $("gqviews"); if (!box) return;
  const on = state.tab === "gift" && dir.meta;
  box.hidden = !on; if (!on) return;
  const catN = (c) => (dir.types || []).filter((t) => t.category === c).reduce((a, t) => a + t.n, 0);
  const cats = [...new Set((dir.types || []).map((t) => t.category).filter(Boolean))].sort((a, b) => catN(b) - catN(a)).slice(0, 6);
  const cur = $("icat2").value, plain = !$("iq2").value && !$("itype2").value && !dir.new30;
  const finCats = cats.filter((c) => !GIFT_NON_FIN.includes(c)), otherCats = cats.filter((c) => GIFT_NON_FIN.includes(c) && c !== "Surrendered/Cancelled CoRs");
  const views = [["Financial services", "", false, plain && !cur && dir.fin, true], ...finCats.map((c) => [c.replace(/ entities$/i, ""), c, false, plain && cur === c]), ["Registered in the last 30 days", "", true, dir.new30 && !cur, false],
    ...otherCats.map((c) => [c.replace(/ entities$/i, ""), c, false, plain && cur === c]), ["All entities", "", false, plain && !cur && !dir.fin, false]];
  box.innerHTML = views.map((v, i) => `<button type="button" data-gv="${i}" aria-pressed="${!!v[3]}">${esc(v[0])}</button>`).join("");
  box.querySelectorAll("button").forEach((b) => b.onclick = () => {
    const v = views[b.dataset.gv]; dir.new30 = v[2]; if (v[4] !== undefined) dir.fin = v[4]; $("iq2").value = ""; selSet("itype2", ""); selSet("icat2", v[1]); fillIfscaTypes(); runDirSearch(true); drawGiftViews();
  });
}
function fillIfscaTypes() {
  const cat = $("icat2").value, cur = $("itype2").value;
  const list = (dir.types || []).filter((t) => t.sub_category && (!cat || t.category === cat));
  const merged = [...list.reduce((m, t) => m.set(t.sub_category, (m.get(t.sub_category) || 0) + t.n), new Map())].sort((a, b) => b[1] - a[1]);
  $("itype2").innerHTML = `<option value="">All types</option>` + merged.map(([k, n]) => `<option value="${esc(k)}"${k === cur ? " selected" : ""}>${esc(k)} (${nfmt(n)})</option>`).join("");
}

function renderDirTiles() {
  const s = dir.stats || {}, fpi = dir.view === "fpi";
  $("dir-intro").textContent = fpi
    ? "Every foreign portfolio investor registered with SEBI, from NSDL's FPI register. Updated daily."
    : "Every entity in IFSCA's directory of regulated entities at GIFT IFSC: fund managers, their schemes, banks, insurers and more. Updated daily.";
  $("dir-tiles").innerHTML = fpi ? [
    tile(`Registered in ${new Date().getFullYear()}`, nfmt(s.fpi_this_year), "From the year in the registration number", 0),
    tile("Registered in the last 30 days", nfmt(s.fpi_new_30d), "New FPIs, newest first in the list below", 0),
  ].join("") : [
    tile("FPIs based in GIFT City", nfmt(s.fpi_gift), "FPIs registered with GIFT City (IFSC) as their country", 0),
    tile("Entities in the directory", nfmt(s.ifsca), "All categories, including surrendered or cancelled", 0),
    tile("Fund management entries", nfmt(s.ifsca_funds), "Fund managers and their schemes", 0),
    tile("Registered in the last 30 days", nfmt(s.ifsca_new_30d), s.ifsca_detailed < s.ifsca ? `Registration dates read for ${nfmt(s.ifsca_detailed)} of ${nfmt(s.ifsca)} so far` : "From IFSCA's registration dates", 0),
  ].join("");
  $("dir-note").textContent = fpi
    ? "Source: NSDL's register of SEBI-registered FPIs. Addresses and phone numbers are left out because many FPIs are individuals. Registration dates are worked out from NSDL's validity date (a first registration runs three years); older registrations show the year from the registration number."
    : "Source: IFSCA's Directory of Regulated Entities. Contact people, phone numbers and emails are left out; IFSCA lists them in its own directory.";
  $("dir-fpi-filters").hidden = $("dq").hidden = !fpi; $("iq2").hidden = fpi; $("dir-ifsca-filters").hidden = fpi;
  Object.assign($("dir-src").dataset, fpi ? { src: "nsdl_fpi_list", what: "NSDL register of SEBI-registered FPIs" } : { src: "ifsca_directory", what: "IFSCA Directory of Regulated Entities" });
  renderSources();
}

function dirPath() {
  const enc = encodeURIComponent, off = `&limit=${dir.size}&offset=${dir.shown}`;
  if (dir.view === "fpi") {
    const q = term($("dq").value), f = [];
    if (q) f.push(`or=(name.ilike.*${enc(q)}*,reg_no.ilike.*${enc(q)}*)`);
    if ($("dcountry-f").value) f.push(`country=eq.${enc($("dcountry-f").value)}`);
    if ($("dcat-f").value) f.push(`category=eq.${$("dcat-f").value}`);
    const y = $("dyear-f").value;
    if (y === "older") f.push(`reg_year=lt.${new Date().getFullYear() - 4}`); else if (y) f.push(`reg_year=eq.${y}`);
    const order = FPI_SORT[dir.sort.col][0](dir.sort.desc);
    return `fpi_registry?select=reg_no,name,country,category,sub_category,status,valid_upto,reg_year,registered_on&${f.map((x) => x + "&").join("")}order=${order}${off}`;
  }
  const q = term($("iq2").value), f = [];
  if (q) f.push(`name=ilike.*${enc(q)}*`);
  if ($("icat2").value) f.push(`category=eq.${enc($("icat2").value)}`);
  // The register is shown without jewellers, commodity traders and cancelled licences until "All entities" is chosen (a name search always looks at everything).
  else if (dir.fin && !q && !dir.new30) f.push(`category=not.in.(${encodeURIComponent(GIFT_NON_FIN.map((c) => `"${c}"`).join(","))})`);
  if ($("itype2").value) f.push(`sub_category=eq.${enc($("itype2").value)}`);
  if (dir.new30) f.push(`reg_date=gt.${new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)}`);
  const order = IFSC_SORT[dir.isort.col][0](dir.isort.desc);
  return `ifsca_entities?select=enc_id,name,category,sub_category,reg_no,reg_date,address,website,first_seen&${f.map((x) => x + "&").join("")}order=${order}${off}`;
}

// GIFT entities whose exact name is also on the NSDL FPI register (case ignored).
async function fpiMatches(names) {
  const out = new Map(), q = (n) => `name.ilike."${n.replace(/[\\"]/g, "")}"`;
  for (let i = 0; i < names.length; i += 20) {
    const part = names.slice(i, i + 20).filter((n) => n && !/[%_*]/.test(n));
    if (!part.length) continue;
    (await api(`fpi_registry?select=name,reg_no,category,status&or=(${encodeURIComponent(part.map(q).join(","))})&limit=100`).catch(() => [])).forEach((r) => out.set(gNorm(r.name), r));
  }
  return out;
}
function dirRow(r) {
  if (dir.view === "fpi") {
    // registered_on is known for registrations of the last three years; older ones show the year only.
    const days = r.registered_on ? Math.floor((Date.now() - new Date(`${r.registered_on}T00:00:00+05:30`)) / 864e5) : null;
    const isNew = days != null && days < 30;
    const cat = r.category ? `<span class="pill ${r.category === "I" ? "c1" : "c2"}" title="Category ${r.category} FPI">Cat ${r.category}</span>` : "";
    const type = r.sub_category ? `<span title="${esc(r.sub_category)}">${esc(FPI_TYPE[r.sub_category] || r.sub_category)}</span>` : "–";
    const when = r.registered_on
      ? `${toDMY(r.registered_on)}<small>${days === 0 ? "today" : days === 1 ? "yesterday" : days < 60 ? `${days} days ago` : r.reg_year}</small>`
      : r.reg_year ? `${r.reg_year}<small>year only</small>` : "–";
    const st = r.status || "Registered";
    const stat = `<span class="stat${/late/i.test(st) ? " late" : st !== "Registered" ? " bad" : ""}"><i></i>${esc(st === "On Late Fee Window" ? "Late-fee window" : st)}</span>`;
    const country = r.country ? countryName(r.country) : "–";
    return `<tr class="r" data-reg="${esc(r.reg_no)}">
      <td><div class="fn">${firmLink(r.name)}${isNew ? `<span class="new" title="Registered in the last 30 days">NEW</span>` : ""}</div><div class="freg">${esc(r.reg_no)}<span class="cm"> · ${esc(country)}</span></div></td>
      <td class="h-country">${esc(country)}</td>
      <td class="h-cat">${cat}</td>
      <td class="h-type ftype">${type}</td>
      <td class="fwhen">${when}</td>
      <td class="h-valid fwhen">${r.valid_upto ? toDMY(r.valid_upto) : "–"}</td>
      <td class="h-status">${stat}</td>
    </tr><tr class="fmore" hidden><td colspan="7"><dl>
      <dt>Category</dt><dd>${r.category ? `Category ${esc(r.category)}` : "–"}</dd>
      <dt>Type</dt><dd>${esc(r.sub_category || "–")}</dd>
      <dt>Valid up to</dt><dd>${r.valid_upto ? toDMY(r.valid_upto) : "–"}</dd>
      <dt>Status</dt><dd>${esc(st)}</dd></dl></td></tr>`;
  }
  const days = r.reg_date ? Math.floor((Date.now() - new Date(`${r.reg_date}T00:00:00+05:30`)) / 864e5) : null;
  const isNew = days != null && days < 30;
  const site = r.website && /^(https?:\/\/)?[\w.-]+\.[a-z]{2,}/i.test(r.website) ? (/^https?:/i.test(r.website) ? r.website : `https://${r.website}`) : null;
  const when = r.reg_date ? `${toDMY(r.reg_date)}<small>${ago2(days)}</small>` : "–";
  const allCats = !$("icat2").value;
  return `<tr class="r x" title="Click for address and more">
    <td><div class="fn">${firmLink(r.name)}${isNew ? `<span class="new" title="Registered in the last 30 days">NEW</span>` : ""}</div><div class="freg">${esc(r.reg_no || "No registration number listed")}<span class="cm"> · ${esc(r.sub_category || "")}</span></div></td>
    <td class="h-type ftype">${esc(r.sub_category || "–")}${allCats && r.category ? `<small class="fcat">${esc(r.category)}</small>` : ""}</td>
    <td class="fwhen">${when}</td>
    <td class="h-fpi">${(() => { const f = dir.fpiHit?.get(gNorm(r.name)); return f ? `<span class="pill c1" title="Registered with SEBI as an FPI: ${esc(f.reg_no)}${f.status ? ` · ${esc(f.status)}` : ""}">Yes${f.category ? ` · Cat ${esc(f.category)}` : ""}</span>` : `<span class="ftype">–</span>`; })()}</td>
  </tr><tr class="fmore" hidden><td colspan="4"><dl>
    <dt>Category</dt><dd>${esc(r.category || "–")} · ${esc(r.sub_category || "–")}</dd>
    <dt>Registered as an FPI</dt><dd>${(() => { const f = dir.fpiHit?.get(gNorm(r.name)); return f ? `Yes · ${esc(f.reg_no)}${f.category ? ` · Category ${esc(f.category)}` : ""}` : "No FPI with this exact name"; })()}</dd>
    <dt>Address</dt><dd>${esc(r.address || "–")}</dd>
    ${site ? `<dt>Website</dt><dd><a href="${safeUrl(site)}" target="_blank" rel="noopener">${esc(r.website)}</a></dd>` : ""}
  </dl></td></tr>`;
}
const ago2 = (d) => d === 0 ? "today" : d === 1 ? "yesterday" : d < 60 ? `${d} days ago` : d < 730 ? `${Math.round(d / 30)} months ago` : `${Math.round(d / 365)} years ago`;

function dirTable(rows) {
  const fpi = dir.view === "fpi", sort = fpi ? dir.sort : dir.isort;
  const th = (col, label, cls = "") => {
    const on = sort.col === col;
    return `<th class="${cls}"${on ? ` aria-sort="${sort.desc ? "descending" : "ascending"}"` : ""}><button data-sort="${col}" title="Sort by ${label.toLowerCase()}">${label}<span class="arr">${on && !sort.desc ? "▲" : "▼"}</span></button></th>`;
  };
  const head = fpi
    ? `${th("name", "FPI")}${th("country", "Country", "h-country")}<th class="h-cat">Cat.</th><th class="h-type">Type</th>
       ${th("registered", "Registered")}${th("valid", "Valid until", "h-valid")}<th class="h-status">Status</th>`
    : `${th("name", "Entity")}${th("type", "Type", "h-type")}${th("registered", "Registered")}<th class="h-fpi" title="Same name on the NSDL FPI register">FPI</th>`;
  return `<div class="ftable-wrap"><div class="scroll"><table class="ftable ${fpi ? "t-fpi" : "t-ifsc"}"><thead><tr>${head}</tr></thead><tbody id="dir-tbody">${rows}</tbody></table></div></div>`;
}
// Header buttons sort. A row opens its details: always for GIFT IFSC (address), on phones for FPIs (hidden columns).
$("dir-list").addEventListener("click", (ev) => {
  const sb = ev.target.closest("th button[data-sort]");
  if (sb) {
    const col = sb.dataset.sort, key = dir.view === "fpi" ? "sort" : "isort", map = dir.view === "fpi" ? FPI_SORT : IFSC_SORT;
    dir[key] = dir[key].col === col ? { col, desc: !dir[key].desc } : { col, desc: map[col][1] };
    runDirSearch(true);
    return;
  }
  if (ev.target.closest("a")) return;
  const tr = ev.target.closest("tr.r");
  if (tr && (tr.classList.contains("x") || matchMedia("(max-width:700px)").matches)) {
    tr.nextElementSibling.hidden = !tr.nextElementSibling.hidden;
    tr.classList.toggle("open", !tr.nextElementSibling.hidden);
  }
});

// Contact details as IFSCA's directory publishes them. The CSV download stays an owner shortcut.
const LEADS_URL = `${SUPABASE_URL}/functions/v1/leads`;
$("leads-csv").addEventListener("click", async () => {
  const btn = $("leads-csv"), label = btn.textContent, cat = $("icat2").value;
  btn.disabled = true; btn.textContent = "Preparing…";
  try {
    // The code goes in the request body, never in a web address.
    const r = await fetch(LEADS_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: dir.ownerKey, format: "csv", category: cat || undefined }) });
    if (!r.ok) throw new Error(r.status === 401 ? "Not authorised" : "Failed");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await r.blob()); a.download = `gift-ifsc-leads-${dayStr(new Date())}.csv`;
    document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(a.href);
    btn.textContent = label;
  } catch (e) { btn.textContent = e.message; setTimeout(() => btn.textContent = label, 2500); }
  btn.disabled = false;
});

async function runDirSearch(reset) {
  if (reset) { dir.shown = 0; $("dir-list").innerHTML = `<div class="skl" aria-busy="true"><i></i><i></i><i></i></div>`; }
  const seq = ++dir.seq;
  try { syncUrl(); } catch {}
  try {
    const { rows, total } = await apiPage(dirPath());
    if (seq !== dir.seq) return; // a newer search has started
    if (dir.view !== "fpi") { const hit = await fpiMatches(rows.map((r) => r.name)); if (seq !== dir.seq) return; dir.fpiHit = new Map([...(reset ? [] : dir.fpiHit || []), ...hit]); }
    const html = rows.map(dirRow).join("");
    const none = noRows(dir.view === "ifsca" ? "No GIFT City entities match. Try a shorter name or clear the filters." : "No registered FPIs match. Try a shorter name or clear the filters.", "dir");
    if (reset) $("dir-list").innerHTML = html ? dirTable(html) : none;
    else $("dir-tbody").insertAdjacentHTML("beforeend", html);
    dir.shown += rows.length;
    const what = dir.view === "fpi" ? "FPI" : "entr";
    $("dir-sum").textContent = total ? `${nfmt(total)} ${what}${dir.view === "fpi" ? (total === 1 ? "" : "s") : (total === 1 ? "y" : "ies")} match · showing ${nfmt(dir.shown)}` : "";
    $("dir-more").hidden = dir.shown >= total;
  } catch (e) { if (seq === dir.seq) $("dir-list").innerHTML = `<div class="empty">Search failed: ${esc(e.message)}</div>`; }
}

document.querySelectorAll("#dirseg button").forEach((b) => b.onclick = () => {
  dir.view = b.dataset.v;
  document.querySelectorAll("#dirseg button").forEach((x) => x.setAttribute("aria-pressed", x === b));
  syncSearch(); renderDirTiles(); runDirSearch(true);
});
let dirTimer;
["dq", "iq2"].forEach((id) => ["input", "search"].forEach((ev) => $(id).addEventListener(ev, () => { clearTimeout(dirTimer); dirTimer = setTimeout(() => runDirSearch(true), 300); })));
["dcountry-f", "dcat-f", "dyear-f", "itype2"].forEach((id) => $(id).addEventListener("change", () => runDirSearch(true)));
$("icat2").addEventListener("change", () => { dir.new30 = false; fillIfscaTypes(); runDirSearch(true); drawGiftViews(); });
$("itype2").addEventListener("change", () => { drawGiftViews(); });
$("iq2").addEventListener("input", () => { drawGiftViews(); });
$("dir-more").addEventListener("click", () => runDirSearch(false));

// The Sources tab is for the site owner. Opening the site once with the private link (#owner-…) shows it
// on that browser from then on; #owner-off hides it again. The code is taken out of the address bar at once
// and confirmed by the server; no copy or hash of it is kept in this page.
async function checkOwner() {
  const h = location.hash.slice(1);
  if (h === "owner-off") { store("ict-owner"); history.replaceState(null, "", location.pathname + location.search); }
  else if (h.startsWith("owner-")) {
    history.replaceState(null, "", location.pathname + location.search);
    try {
      const r = await fetch(`${SUPABASE_URL}/functions/v1/holdings`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: h, check: true }) });
      if (r.ok) store("ict-owner", h);
    } catch {}
  }
  const o = load("ict-owner");
  dir.ownerKey = o && o.startsWith("owner-") ? o : null;
  sourcesUi();
  $("leads-csv").hidden = !dir.ownerKey;
}
checkOwner();
["q", "source", "region", "stage", "flow"].forEach((id) => $(id).addEventListener("input", render));
$("preset").addEventListener("change", () => { applyPreset(); render(); });
["from", "to"].forEach((id) => $(id).addEventListener("change", () => {
  if ($(id).value && !$(id).validity.valid) return;
  $("preset").value = $("from").value || $("to").value ? "custom" : "all";
  render();
}));
// Dates are shown and typed as DD/MM/YYYY; the hidden native inputs (YYYY-MM-DD) hold the value and give the calendar.
["from", "to", "ffrom", "fto"].forEach((id) => {
  const txt = $(`${id}-txt`);
  txt.addEventListener("input", () => {
    const d = txt.value.replace(/\D/g, "").slice(0, 8);
    txt.value = [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("/");
  });
  txt.addEventListener("change", () => {
    const iso = fromDMY(txt.value);
    if (txt.value && !iso) { txt.setCustomValidity("Use DD/MM/YYYY"); txt.reportValidity(); return; }
    txt.setCustomValidity("");
    $(id).value = iso || "";
    $(id).dispatchEvent(new Event("change"));
  });
});
document.querySelectorAll(".cal").forEach((b) => b.onclick = () => {
  const el = $(b.dataset.for);
  try { el.showPicker(); } catch { el.focus(); el.click(); }
});
$("imf").onclick = () => { $("ftoggle").click(); $("imf").setAttribute("aria-expanded", $("ftoggle").getAttribute("aria-expanded")); };
$("ftoggle").addEventListener("click", () => {
  const open = document.querySelector(".filterbar").classList.toggle("open");
  $("ftoggle").setAttribute("aria-expanded", open);
});
$("reset").addEventListener("click", () => {
  $("q").value = ""; $("iq").value = ""; $("icat").value = ""; $("itype").value = ""; $("isort").value = "active"; $("source").value = ""; $("region").value = ""; $("stage").value = ""; $("flow").value = "capital";
  $("preset").value = "all"; applyPreset(); state.types.clear(); state.itypes = null; state.sort = null; state.country = state.sector = state.story = null; if (state.tab !== "investors") setTab("feed"); render();
});
$("to").max = $("from").max = $("fto").max = $("ffrom").max = dayStr(new Date());
["iq", "icat", "itype", "isort"].forEach((id) => $(id).addEventListener("input", () => { invShown = 60; renderInvestors(); }));
$("imore").addEventListener("click", () => { invShown += 60; renderInvestors(); });
$("ireset").addEventListener("click", () => {
  $("gq").value = ""; invShown = 60; $("reset").click(); renderInvestors();
});

// Counts this page load once and shows the site's last-24-hour traffic.
let visitText = "";
// Visitor counts are the owner's own analytics: shown only to the signed-in owner.
function showVisits() { $("visits").textContent = auth.admin ? visitText : ""; }
async function countVisit() {
  let id = load("ict-visitor");
  if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); store("ict-visitor", id); }
  try {
    // apiRaw, not api: counting a visit is not data the reader waits for, so it must not keep the loading bar on.
    const v = await apiRaw("rpc/record_visit", { method: "POST", body: JSON.stringify({ p_visitor: id }) });
    const n = (x) => Number(x).toLocaleString("en-IN");
    visitText = `Last 24 hours: ${n(v.visitors)} visitor${v.visitors === 1 ? "" : "s"} · ${n(v.page_views)} visit${v.page_views === 1 ? "" : "s"}`
      + (v.total_visitors ? ` · All time: ${n(v.total_visitors)} visitor${v.total_visitors === 1 ? "" : "s"} · ${n(v.total_views)} visit${v.total_views === 1 ? "" : "s"} since ${dmy(v.since)}` : "");
    showVisits();
  } catch {}
}

// ---------- Sign-in (Supabase Auth). Only Home is open to everyone; every other tab asks you to sign in. ----------
var auth = { session: null, next: null, timer: null, notice: "", recovery: false };
// Set LOGIN_REQUIRED to false to open every tab again. "ict-member" is set once Clerk confirms a sign-in, and cleared when it does not.
const LOGIN_REQUIRED = true;
// Sign-in is switched off for now: no button, banner or unlock prompt, and the dialog never opens. Set true to bring it back.
const SIGNIN_ENABLED = false;
const OPEN_TABS = ["overview"];
// A visitor may open this many different pages before signing in. A page opened once stays open, and an address opened directly
// (a shared link, a search result) always works. The list of opened pages stays in this browser.
// shortcut: clearing the browser's storage starts the count again; good enough to ask people in, not to protect paid pages.
const FREE_PAGES = 3;
const pageId = (x) => x.replace(/^\/(investors|companies)\/(.*)$/, (_, k, s) => `/${k}/${s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`);
const LANDED = /^\/(investors|companies)\//.test(location.pathname) ? pageId(decodeURIComponent(location.pathname)) : null;
const isMember = () => !LOGIN_REQUIRED || !!auth.session || !!load("ict-member") || !!window.Clerk?.user;   // Clerk itself, for browsers that block storage
let landedTab = null;   // the tab the address itself asked for
const freePages = () => { try { const a = JSON.parse(load("ict-free")); return Array.isArray(a) ? a : []; } catch { return []; } };
// t: a tab name, or "/investors/<name>" or "/companies/<name>".
function authAllowed(t) {
  if (t === "users") return !!auth.admin; if (t === "health") return !!auth.admin || !!load("ict-owner");
  if (isMember() || OPEN_TABS.includes(t) || pageId(t) === LANDED || t === landedTab || !state.urlReady && !t.startsWith("/")) return true;
  const a = freePages(); return a.includes(pageId(t)) || a.length < FREE_PAGES;
}
function countPage(t) {
  if (!state.urlReady && !t.startsWith("/")) landedTab = t;
  else if (!isMember() && !OPEN_TABS.includes(t) && pageId(t) !== LANDED && t !== landedTab && !freePages().includes(pageId(t))) store("ict-free", JSON.stringify([...freePages(), pageId(t)]));
  freeLeft();
}
function freeLeft() { const n = $("free-left"), left = FREE_PAGES - freePages().length; if (n) n.textContent = isMember() || left === FREE_PAGES ? "" : ` · ${left > 0 ? `${left} free page${left === 1 ? "" : "s"} left` : "free pages used"}`; }
// For things that need an account from the start. Returns true when it showed the sign-in screen instead.
function needLogin(title) { if (isMember()) return false; ictGate(/^\/(investors|companies)\//.test(location.pathname) ? location.pathname : state.tab, title); return true; }
// ---------- Login screen (Clerk). Only Today is open; everything else asks you to sign in. ----------
// shortcut: this locks screens only, the data behind them is public; move the reads behind a signed-in check before charging for them.
function ictGate(next, title) {
  if ($("gate") || $("owner-box")) return;
  if (next) try { localStorage.setItem("ict-next", next); } catch {}
  const back = document.activeElement, d = document.createElement("div");
  d.id = "gate"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "gate-t");
  const flows = [24, 62, 100, 138].map((y, i) => `<path d="M8 ${y} C 90 ${y}, 120 80, 196 80"/><path class="run" style="animation-delay:-${i * 0.7}s" d="M8 ${y} C 90 ${y}, 120 80, 196 80"/>`).join("");
  const peeks = [["Why call now", "Deal announced this week: Example Fund buys into a logistics company."], ["India family", "Example Fund → India AIF → holding company, each with its source."], ["Checked facts", "Open a source, tick the fact, and see what is still unproven."]];
  d.innerHTML = `<div class="gate-card"><div class="gate-pitch"><h2 id="gate-t">${esc(title || `You have opened your ${FREE_PAGES} free pages`)}</h2><p>${title ? "It is free" : "Sign in to keep reading. It is free"}, with no password to remember.</p></div>
    <div class="gate-act"><div class="gate-clerk"><div></div></div>
    <button type="button" class="gate-go">Sign in or create an account</button>
    <p class="gate-or">Email code or a social account</p>
    <p class="gate-fine">We need your email address, then your name, firm and role. Sign-in is run by Clerk, a separate company. Your one-pager list stays in this browser only.<br><a href="/privacy.html">Privacy</a> · <a href="/terms.html">Terms</a></p>
    <button type="button" class="link gate-x">Not now</button></div></div>`;
  const slot = d.querySelector(".gate-clerk").firstElementChild, close = () => { if (slot.childElementCount) window.Clerk?.unmountSignIn(slot); d.remove(); back?.focus?.(); };
  d.querySelector(".gate-x").onclick = () => { try { localStorage.removeItem("ict-next"); } catch {} close(); };
  d.querySelector(".gate-go").onclick = () => { close(); $("signin").click(); };
  d.addEventListener("keydown", (e) => {
    if (e.key === "Escape") d.querySelector(".gate-x").click();
    if (e.key !== "Tab") return;
    const f = [...d.querySelectorAll("a[href],button,input")].filter((x) => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length), i = f.indexOf(document.activeElement);
    e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  });
  document.body.append(d); d.querySelector(".gate-go").focus();
  // The form itself replaces the button once it is really on screen; if it cannot load or draws nothing, the button stays.
  const mount = () => loadScript("/owner-auth.js").then(() => window.ictMountSignIn(slot)).then((ok) => { if (ok) new ResizeObserver(() => d.classList.toggle("has-form", slot.offsetHeight > 60)).observe(slot); }).catch(() => {});
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", mount); else mount();   // loadScript is defined further down the page
  // Remember that sign-in was started, so the return from Google finds the account.
  ["pointerdown", "keydown"].forEach((t) => slot.addEventListener(t, () => { try { localStorage.setItem("ict-owner-signin", "1"); } catch {} }, true));
}
// ---------- My one-pager: find an investor, and the ones opened before (kept in this browser). ----------
const myPagers = () => { try { return JSON.parse(localStorage.getItem("ict-onepagers") || "[]"); } catch { return []; } };
function savePager(key, name) {
  try { localStorage.setItem("ict-onepagers", JSON.stringify([{ key, name, at: new Date().toISOString().slice(0, 10) }, ...myPagers().filter((x) => x.key !== key)].slice(0, 100))); } catch {}
  drawPagers();
}
const researched = (key) => { const b = (window.ictIndex || []).find((x) => x.holder_key === key); return b ? `Researched ${dmy(b.researched_at)}` : ""; };
// Cards for what you opened, overlaid with what you asked to have researched (filled in by research-brief.js).
var opShow = "all";
function drawPagers() {
  const box = $("op-list"); if (!box) return;
  const all = new Map((window.ictReqs || []).map((r) => [r.holder_key, { key: r.holder_key, name: r.name, s: r.status === "done" ? "ready" : r.status === "queued" ? "wait" : "fail", note: r.note, linked: r.linked }]));
  myPagers().forEach((p) => all.set(p.key, Object.assign({ key: p.key, name: p.name, s: "ready" }, all.get(p.key), { at: p.at })));
  let rows = [...all.values()];
  const kinds = [["all", "All"], ["ready", "Ready"], ["wait", "Researching"], ["fail", "Not found"]].map(([k, label]) => [k, label, rows.filter((r) => k === "all" || r.s === k).length]).filter((k) => k[0] === "all" || k[2]);
  if (!kinds.some((k) => k[0] === opShow)) opShow = "all";
  const bar = $("op-f"); bar.hidden = kinds.length < 3;
  bar.innerHTML = kinds.map(([k, label, n]) => `<button type="button" data-f="${k}" aria-pressed="${k === opShow}">${label} ${n}</button>`).join("");
  bar.querySelectorAll("button").forEach((b) => b.onclick = () => { opShow = b.dataset.f; drawPagers(); $("op-f").querySelector('[aria-pressed="true"]').focus(); });
  if (opShow !== "all") rows = rows.filter((r) => r.s === opShow);
  // Investors with a saved research brief (filled in by research-brief.js for signed-in users).
  const res = window.ictIndex || [];
  $("op-res").innerHTML = res.length ? `<h3>Researched</h3>` + res.map((b) => `<button type="button" data-k="${esc(b.holder_key)}" class="op-row"><span class="op-top"><span class="op-ini" aria-hidden="true">${esc(b.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase())}</span><span class="op-badge" data-s="ready">Researched ${dmy(b.researched_at)}</span></span><b>${esc(b.name)}</b><span class="op-go">Open one-pager →</span></button>`).join("") : "";
  box.innerHTML = rows.map((r) => {
    const tag = r.s === "ready" ? "button" : "div";
    const info = [r.at ? `Opened ${toDMY(r.at)}` : "", researched(r.key), r.linked ? `${r.linked} linked ${r.linked === 1 ? "entity" : "entities"}` : "", r.s === "wait" ? "In the queue. This page updates itself." : "", r.note || ""].filter(Boolean);
    return `<${tag} ${tag === "button" ? `type="button" data-k="${esc(r.key)}"` : ""} class="op-row"><span class="op-top"><span class="op-ini" aria-hidden="true">${esc(r.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase())}</span><span class="op-badge" data-s="${r.s}">${{ ready: "Ready", wait: "Researching", fail: "Not found" }[r.s]}</span></span><b>${esc(r.name)}</b>${info.map((t) => `<small>${esc(t)}</small>`).join("")}${r.s === "ready" ? '<span class="op-go">Open one-pager →</span>' : ""}</${tag}>`;
  }).join("") || `<p class="note">None yet. Open an investor, then choose One-page sheet.</p>`;
  [box, $("op-res")].forEach((el) => el.querySelectorAll("[data-k]").forEach((b) => b.onclick = () => openTearSheet(b.dataset.k)));
}
const AUTH_KEY = "ict-auth";
function authMsg(j) {
  const c = j.error_code || j.code || "", m = j.msg || j.message || j.error_description || j.error || "";
  return ({ invalid_credentials: "Wrong email or password.", email_not_confirmed: "Confirm your email first: check your inbox for the link.", user_already_exists: "An account with this email already exists. Try signing in.",
    over_email_send_rate_limit: "Too many emails sent. Wait a few minutes and try again.", over_request_rate_limit: "Too many attempts. Wait a moment and try again.", weak_password: "That password is too weak. Use a longer, less common one.",
    signup_disabled: "Sign-ups are turned off right now.", otp_disabled: "We don't have an account for that email yet. Create one first.", same_password: "Choose a password you haven't used before." })[c] || (/invalid login/i.test(m) ? "Wrong email or password." : m) || "Something went wrong. Try again.";
}
async function authCall(path, { method = "POST", body, token, query = "" } = {}) {
  let res;
  try { res = await fetch(`${SUPABASE_URL}/auth/v1${path}${query}`, { method, headers: { apikey: KEY, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error("Can't reach the sign-in service. Check your connection."); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(authMsg(j));
  return j;
}
const authBack = () => encodeURIComponent(location.origin + location.pathname);
function authStore(r) {
  const exp = r.expires_at || Math.floor(Date.now() / 1000) + (r.expires_in || 3600);
  auth.session = { access_token: r.access_token, refresh_token: r.refresh_token, expires_at: exp, user: r.user || (auth.session && auth.session.user) || null };
  store(AUTH_KEY, JSON.stringify(auth.session));
  clearTimeout(auth.timer);
  auth.timer = setTimeout(authRefresh, Math.max(5000, (exp - 60) * 1000 - Date.now()));
}
function authClear() { auth.session = null; store(AUTH_KEY, undefined); clearTimeout(auth.timer); }
async function authRefresh() {
  if (!auth.session) return false;
  try { authStore(await authCall("/token", { query: "?grant_type=refresh_token", body: { refresh_token: auth.session.refresh_token } })); return true; }
  catch { authClear(); authUi(); if (!authAllowed(state.tab)) setTab("overview"); return false; }
}
// Google, LinkedIn and Apple sign-in: shown only for the providers switched on in Supabase (Authentication, Providers).
const SOCIAL = [["google", "Google"], ["linkedin_oidc", "LinkedIn"], ["apple", "Apple"]];
async function authLoadProviders() {
  if (!SIGNIN_ENABLED) return;
  try {
    const ext = (await (await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: KEY } })).json()).external || {};
    auth.providers = Object.fromEntries(SOCIAL.map(([k]) => [k, ext[k] === true]));
  } catch { auth.providers = {}; }
}
const aSocial = () => SOCIAL.some(([k]) => auth.providers?.[k]) ? `<div class="a-or">or continue with</div><div class="a-social">${SOCIAL.filter(([k]) => auth.providers[k]).map(([k, n]) => `<button class="a-btn ghost" type="button" data-social="${k}">${n}</button>`).join("")}</div>
    <p class="a-sub" style="font-size:0.75rem;margin-top:8px">By continuing you agree to the privacy notice: we record the pages you open and what you search while signed in.</p>` : "";
// After a social sign-in: record consent and take the name the provider shared.
async function authSocialFinish(u) {
  let flag = false;
  try { flag = sessionStorage.getItem("ict-social") === "1"; sessionStorage.removeItem("ict-social"); } catch {}
  if (!flag) return u;
  const m = u.user_metadata || {}, data = {};
  if (!m.consent_at) { data.consent_at = new Date().toISOString(); data.consent_version = "2026-10"; }
  if (!String(m.name || "").trim() && (m.full_name || m.preferred_username)) data.name = m.full_name || m.preferred_username;
  if (!Object.keys(data).length) return u;
  try { return await authCall("/user", { method: "PUT", token: auth.session.access_token, body: { data } }); } catch { return u; }
}
// Runs once at start: restore a saved session, or take the one an email link brings in the address (#access_token=…).
function authBoot() {
  const h = new URLSearchParams(location.hash.replace(/^#/, ""));
  if (h.get("access_token")) {
    authStore({ access_token: h.get("access_token"), refresh_token: h.get("refresh_token"), expires_in: +h.get("expires_in") || 3600 });
    if (h.get("type") === "recovery") auth.recovery = true;
    history.replaceState(null, "", location.pathname + location.search);
    authCall("/user", { method: "GET", token: auth.session.access_token }).then(async (u) => { u = await authSocialFinish(u); auth.session.user = u; store(AUTH_KEY, JSON.stringify(auth.session)); if (!auth.recovery) await authApplyPending(); authUi(); if (!auth.recovery) authAskName(); }).catch(() => {});
  } else if (h.get("error_description")) {
    auth.notice = (h.get("error_description") || "").replace(/\+/g, " ") + " Request a new link below.";
    history.replaceState(null, "", location.pathname + location.search);
  } else {
    try { const saved = JSON.parse(load(AUTH_KEY) || "null"); if (saved && saved.access_token) { auth.session = saved; if (saved.expires_at * 1000 < Date.now() + 10000) authRefresh(); else authStore(saved); } } catch {}
  }
  authLoadProviders();
  authUi(); authAdmin();
  if (auth.recovery) setTimeout(() => openAuth("reset"), 0);
  else if (auth.notice) setTimeout(() => openAuth("choose"), 0);
  else authAskName();
}
// The account line under the header, the lock marks on the tabs, and the phone bar.

// Currency picker: top of every page. Other currencies need a rate; fetch it first, then reload so every figure, chart and table agrees.
(() => {
  const sel = $("ccy"); if (!sel) return;
  sel.value = CCY;
  ccyLoadRates().then((ok) => { if (ok && CCY !== "USD" && CCY !== "INR" && !(+JSON.parse(localStorage.getItem("ict-ccy-first") || "0"))) { try { localStorage.setItem("ict-ccy-first", "1"); } catch {} location.reload(); } });
  sel.onchange = async () => {
    const c = sel.value; sel.disabled = true;
    if (c !== "USD" && c !== "INR" && !(CCY_R[c] > 0)) { const ok = await ccyLoadRates(); if (!ok) { sel.disabled = false; sel.value = CCY; $("toast-t") && ($("toast-t").textContent = "Could not load that currency's rate. Try again."); return; } }
    try { localStorage.setItem("ict-ccy", c); } catch {}
    try { const u = new URL(location.href); u.searchParams.set("currency", c); history.replaceState(null, "", u.pathname + u.search + u.hash); } catch {}
    location.reload();
  };
})();
function authUi() {
  const u = auth.session && auth.session.user, who = u && ((u.user_metadata && u.user_metadata.name) || u.email);
  document.body.classList.toggle("preview", SIGNIN_ENABLED && !auth.session);
  const a = $("acct");
  if (a) {
    a.innerHTML = auth.session ? `Signed in${who ? ` as <b>${esc(who)}</b>` : ""} · <button class="link" id="acct-act" type="button">My activity</button> · <button class="link" id="acct-mail" type="button">Daily email</button> · <button class="link" id="acct-priv" type="button">Privacy</button> · <button class="link" id="acct-out" type="button">Sign out</button>` : `<button class="reset signin" id="acct-in" type="button">Sign in</button>`;
    const out = $("acct-out"), inn = $("acct-in"), act = $("acct-act"), pv = $("acct-priv");
    if (act) act.onclick = () => { auth.prevScreen = null; openAuth("activity"); };
    if (pv) pv.onclick = () => { auth.prevScreen = null; openAuth("privacy"); };
    const ml = $("acct-mail"); if (ml) ml.onclick = () => { auth.prevScreen = null; openAuth("digest"); };
    if (out) out.onclick = authOut;
    if (inn) inn.onclick = () => { auth.next = null; openAuth("choose"); };
  }
  try { drawGnav(); } catch {}
  try { setTitle(); } catch {}
}
async function authOut() {
  const t = auth.session && auth.session.access_token;
  authClear(); auth.admin = false; authUi(); adminUi();
  if (t) authCall("/logout", { token: t }).catch(() => {});
  if (!authAllowed(state.tab)) setTab("overview");
}

const A_EYE = `<button type="button" class="a-eye" data-eye aria-label="Show password">Show</button>`;
const A_EMAIL = `<label for="a-em">Email</label><input id="a-em" type="email" placeholder="you@company.com" autocomplete="email" inputmode="email"><div class="a-err" data-e="a-em" role="alert"></div>`;
const lg = (full, short) => `<span class="lg">${full}</span><span class="sm">${short}</span>`;
const aBack = `<button type="button" class="a-lnk a-back" data-as="choose">← All sign-in options</button>`;
const A_SCREENS = {
  choose: () => `<h1 id="auth-title">Sign in or create an account</h1><p class="a-sub">${lg("You don't need an account to browse. An account lets you keep private notes and contacts on investors and follow firms.", "No account needed to browse. An account adds private investor notes.")}</p>
    ${auth.notice ? `<div class="a-note" role="alert">${esc(auth.notice)}</div>` : ""}
    <div class="a-opts">
      ${auth.providers?.linkedin_oidc !== false ? `<button class="a-btn a-li" type="button" data-social="linkedin_oidc">Continue with LinkedIn</button>` : ""}
      <button class="a-btn ghost a-opt" type="button" data-as="magic"><b>Email me a sign-in link</b><small>New or returning. No password needed.</small></button>
      <button class="a-btn ghost a-opt" type="button" data-as="signin"><b>Sign in with email and password</b><small>The usual way, for an account you already have.</small></button>
      <div class="a-or">new here?</div>
      <button class="a-btn ghost a-opt" type="button" data-as="signup"><b>Create account</b><small>Free. Takes under a minute.</small></button>
    </div>
    <p class="a-sub" style="font-size:0.75rem;margin-top:14px">By continuing you agree to the <button type="button" class="a-lnk" data-as="privacy">privacy notice</button>: we record the pages you open and what you search while signed in.</p>${aPerksMobile()}`,
  signin: () => `${aBack}<h1 id="auth-title">Sign in with email and password</h1><p class="a-sub">Sign in to keep private notes and contacts on investors.</p>
    ${auth.notice ? `<div class="a-note" role="alert">${esc(auth.notice)}</div>` : ""}
    <form novalidate data-do="signin">${A_EMAIL}
      <label for="a-pw">Password</label><div class="a-field"><input id="a-pw" type="password" placeholder="Your password" autocomplete="current-password">${A_EYE}</div><div class="a-err" data-e="a-pw" role="alert"></div>
      <div class="a-row"><button type="button" class="a-lnk" data-as="forgot">Forgot password?</button></div>
      <button class="a-btn" type="submit">Sign in</button></form>
    <div class="a-foot">New here? <button class="a-lnk" data-as="signup">Create an account</button></div>${aPerksMobile()}`,
  signup: () => `${aBack}<h1 id="auth-title">Create your account</h1><p class="a-sub">Free. Takes under a minute.</p>
    <form novalidate data-do="signup">
      <label for="a-nm">Full name</label><input id="a-nm" type="text" placeholder="Kishan Singhania" autocomplete="name"><div class="a-err" data-e="a-nm" role="alert"></div>
      ${A_EMAIL}
      <label for="a-pw">Password</label><div class="a-field"><input id="a-pw" type="password" placeholder="At least 8 characters" autocomplete="new-password">${A_EYE}</div>
      <div class="a-meter" id="a-meter" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="a-sub" id="a-mtxt" style="margin:6px 0 0;font-size:0.75rem">Use 8+ characters; mix letters and numbers.</div><div class="a-err" data-e="a-pw" role="alert"></div>
      <label class="a-chk"><input type="checkbox" id="a-agree"> <span>I agree that Indian Capital Tracker records the pages I open and what I search while signed in, as set out in the <button type="button" class="a-lnk" data-as="privacy">privacy notice</button>.</span></label><div class="a-err" data-e="a-agree" role="alert"></div>
      <button class="a-btn" type="submit">Create account</button></form>
    <div class="a-foot">Already have an account? <button class="a-lnk" data-as="signin">Sign in</button></div>${aPerksMobile()}`,
  name: () => `<h1 id="auth-title">What should we call you?</h1><p class="a-sub">Your name can be different from your email. We keep it so the site owner knows who is using the tracker.</p>
    <form novalidate data-do="name"><label for="a-nm">Full name</label><input id="a-nm" type="text" placeholder="Kishan Singhania" autocomplete="name"><div class="a-err" data-e="a-nm" role="alert"></div>
      <button class="a-btn" type="submit">Continue</button></form>`,
  magic: () => `${aBack}<h1 id="auth-title">Sign in with a link</h1><p class="a-sub">${lg("New or returning: enter your name and email and we'll send a link. Open it on this device to sign in. A new account is created the first time. No password needed.", "We'll email you a link. New accounts are created the first time. No password.")}</p>
    <form novalidate data-do="magic"><label for="a-nm">Full name</label><input id="a-nm" type="text" placeholder="Kishan Singhania" autocomplete="name" value="${esc(load("ict-name") || "")}"><div class="a-err" data-e="a-nm" role="alert"></div>${A_EMAIL}
      <label class="a-chk"><input type="checkbox" id="a-agree"> <span>I agree that Indian Capital Tracker records the pages I open and what I search while signed in, as set out in the <button type="button" class="a-lnk" data-as="privacy">privacy notice</button>.</span></label><div class="a-err" data-e="a-agree" role="alert"></div>
      <button class="a-btn" type="submit">Email me the link</button></form>
    <div class="a-foot"><button class="a-lnk" data-as="signin">← Back to sign in</button></div>`,
  forgot: () => `<h1 id="auth-title">Reset your password</h1><p class="a-sub">Enter your email and we'll send a link to choose a new one.</p>
    <form novalidate data-do="forgot">${A_EMAIL}<button class="a-btn" type="submit">Send reset link</button></form>
    <div class="a-foot"><button class="a-lnk" data-as="signin">← Back to sign in</button></div>`,
  reset: () => `<h1 id="auth-title">Choose a new password</h1><p class="a-sub">You're signed in from the email link. Pick a new password to finish.</p>
    <form novalidate data-do="reset">
      <label for="a-pw">New password</label><div class="a-field"><input id="a-pw" type="password" placeholder="At least 8 characters" autocomplete="new-password">${A_EYE}</div><div class="a-err" data-e="a-pw" role="alert"></div>
      <label for="a-pw2">Repeat it</label><input id="a-pw2" type="password" placeholder="Same password again" autocomplete="new-password"><div class="a-err" data-e="a-pw2" role="alert"></div>
      <button class="a-btn" type="submit">Save password and continue</button></form>`,
  privacy: () => `<h1 id="auth-title">Privacy notice</h1><p class="a-sub">In plain words: what we keep when you have an account, and your choices.</p>
    <div class="a-doc"><h2>What we record</h2><ul><li>Your name and email, so you can sign in.</li><li>While you are signed in: which tab you open, which firm or profile you open, what you search for, when you sign in, the time of each, and whether you used a phone, tablet or laptop.</li></ul>
    <h3>What we do not record</h3><ul><li>Your password (it is stored scrambled by our sign-in provider, Supabase, and we cannot read it).</li><li>Your IP address in our own records, or anything you do on other websites.</li><li>Anything you do while signed out.</li></ul>
    <h3>Why</h3><p>To see which parts of the site are useful, fix what is broken, and contact account holders about the site.</p>
    <h3>Who can see it</h3><p>Only the site owner. We do not sell or share it. Your data is stored with Supabase (database and sign-in), and the site is delivered through Cloudflare. Both may process data outside India. The full <a href="/privacy.html" target="_blank" rel="noopener">privacy notice</a>, <a href="/terms.html" target="_blank" rel="noopener">terms</a> and <a href="/disclaimer.html" target="_blank" rel="noopener">disclaimer</a> are on separate pages.</p>
    <h3>Your choices</h3><ul><li>Open <b>My activity</b> (under the header once you are signed in) to see everything we hold about your visits, download it, or delete it whenever you like.</li><li>To delete your account, message the site owner on LinkedIn (link in the page footer).</li></ul>
    <h3>How long</h3><p>Activity is deleted automatically after 12 months. Your account stays until you ask for it to be deleted.</p></div>
    <button class="a-btn ghost" type="button" data-back="1">← Back</button>`,
  activity: (d) => `<h1 id="auth-title">My activity</h1><p class="a-sub">Everything recorded about your visits while signed in. Only you and the site owner can see it.</p>
    <div id="a-act" class="a-doc" style="max-height:44vh;overflow:auto"><div class="skl" aria-busy="true"><i></i><i></i><i></i></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="a-btn ghost" type="button" id="a-dl" style="flex:1">Download</button><button class="a-btn ghost" type="button" id="a-del" style="flex:1">Delete all</button></div>
    <button class="a-btn ghost" type="button" data-back="1">← Back</button>`,
  digest: (d) => `<h1 id="auth-title">Daily email</h1><p class="a-sub">One short email each morning (about 9:30 am IST): yesterday's FPI flow, the biggest deals, new rules and new FPI registrations. Free. Switch it off here at any time.</p>
    <label class="a-chk"><input type="checkbox" id="dg-on"> <span>Email me the daily summary</span></label>
    <label class="a-chk"><input type="checkbox" id="dg-follow"> <span>Include news on the ${follows().length} firm${follows().length === 1 ? "" : "s"} I follow</span></label>
    <div class="a-note" id="dg-note" style="margin:10px 0">Sent to ${esc((auth.session && auth.session.user && auth.session.user.email) || "your sign-in address")}. We use this address only for this email.</div>
    <button class="a-btn" type="button" id="dg-save">Save</button><div class="a-foot" id="dg-msg" role="status"></div>
    <button class="a-btn ghost" type="button" data-back="1">← Back</button>`,
  sent: (d) => `<div class="a-ok" aria-hidden="true">✉︎</div><h1 id="auth-title">Check your email</h1>
    <p class="a-sub">${({ confirm: "We sent a link to confirm your account to", magic: "We sent a sign-in link to", recover: "If an account exists for", })[d.kind] || "We emailed"} <b style="color:var(--ink)">${esc(d.email)}</b>${d.kind === "recover" ? ", a reset link is on its way" : ""}. Open it on this device. It works once and expires soon.</p>
    <div class="a-note" style="margin-top:14px">Can't see it? Check your <b>spam</b> or <b>promotions</b> folder, and mark it "not spam" so the next one arrives in your inbox.</div>
    <button class="a-btn ghost" id="a-resend" type="button" disabled>Resend email</button><div class="a-foot" id="a-cd"></div>
    <div class="a-foot"><button class="a-lnk" data-as="signin">← Back to sign in</button></div>`,
};
const A_PERKS = [
  ["feed", "Live deal feed", "Every foreign investment, exit and fund launch. News is collected hourly and reviewed daily at 9am IST."],
  ["investors", "Investor profiles", "One page per firm: its deals, holdings and sources."],
  ["country", "Country pages", "Money in and money out, one country at a time."],
  ["flows", "FPI and FDI flows", "Daily, monthly and yearly since 1992-93, in the currency you chose, with a second in brackets."],
  ["markets", "Exchange Activity & Limits", "FII/FPI activity, FPI limits, and assets held by country and sector."],
  ["filings", "Bulk Deals & Filings", "Bulk and block deals, CCI approvals, announcements and SEBI filings."],
  ["directory", "FPI Register", "Every SEBI-registered FPI, with renewal watch lists."],
  ["gift", "GIFT City directory", "Every entity IFSCA regulates there."],
];
const aIcon = (t) => (document.querySelector(`nav.tabs button[data-tab="${t}"] svg`) || { outerHTML: "" }).outerHTML;
const aPerkList = () => A_PERKS.map(([t, h, x]) => `<li><span class="a-ic">${aIcon(t)}</span><div><b>${h}</b><small>${x}</small></div></li>`).join("");
// A taste of Flows: the last trading days of FPI net flow, drawn from the data the page already holds.
function aPreview() {
  const d = ((typeof flows !== "undefined" && flows.daily) || []).filter((x) => typeof x.Total === "number").slice(-24);
  if (d.length < 6) return "";
  const mx = Math.max(1, ...d.map((x) => Math.abs(x.Total))), w = 240 / d.length, bars = d.map((x, i) => {
    const h = Math.max(1.5, Math.abs(x.Total) / mx * 26);
    return `<rect x="${(i * w + 1).toFixed(1)}" y="${x.Total >= 0 ? 28 - h : 28}" width="${(w - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="var(--${x.Total >= 0 ? "in" : "out"})"/>`;
  }).join("");
  return `<div class="a-prev"><div class="a-ph"><b>FPI net flow, last ${d.length} trading days</b><small>a taste of Flows</small></div>
    <svg viewBox="0 0 240 56" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="240" y1="28" y2="28" stroke="var(--line)"/>${bars}</svg>
    <small>Inside: full charts, running totals and yearly history, plus the deals behind the moves.</small></div>`;
}
function authPitch() {
  const n = (state.events || []).length;
  return `<div><h2>See where foreign money is moving in India.</h2>
    <p>Investments, exits, FPI flows and fund launches in one place${n ? `, with ${n.toLocaleString("en-IN")} stories tracked` : ""}. Sign in free to keep private notes on investors.</p></div>
    <ul class="a-perks">${aPerkList()}</ul>${aPreview()}
    <div class="a-free"><b>Home stays free</b> for everyone: today's FPI flow, the biggest deals this week and the latest stories.</div>`;
}
const aPerksMobile = () => `<details class="a-mperks"><summary>What you get when you sign in</summary><ul class="a-perks">${aPerkList()}</ul></details>`;
function openAuth(screen = "choose", data = {}) {
  if (!SIGNIN_ENABLED) return;
  let box = $("auth");
  if (!box) {
    document.body.insertAdjacentHTML("beforeend", `<div class="auth" id="auth" role="dialog" aria-modal="true" aria-labelledby="auth-title" hidden>
      <button type="button" class="a-x" id="a-close">Continue to Home</button>
      <div class="a-brand"><div class="a-logo"><i>ICT</i> Indian Capital Tracker</div><div id="a-pitch"></div></div>
      <div class="a-form"><div class="a-card" id="a-card"></div></div></div>`);
    box = $("auth");
    $("a-close").onclick = closeAuth;
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { closeAuth(); return; }
      if (e.key !== "Tab") return;
      const f = [...box.querySelectorAll("button,input,a[href]")].filter((x) => !x.disabled && x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
  }
  $("a-pitch").innerHTML = authPitch();
  auth.opener = auth.opener || document.activeElement;
  box.hidden = false; document.body.classList.add("locked");
  authScreen(screen, data);
}
function closeAuth() {
  const box = $("auth");
  if (box) box.hidden = true;
  document.body.classList.remove("locked"); auth.notice = ""; auth.recovery = false;
  if (auth.opener && auth.opener.focus) auth.opener.focus(); auth.opener = null;
}
function authScreen(name, data = {}) {
  const card = $("a-card");
  card.innerHTML = `<div class="a-logo a-mlogo"><i>ICT</i> Indian Capital Tracker</div>` + A_SCREENS[name](data);
  card.querySelectorAll("[data-as]").forEach((b) => b.onclick = () => { auth.notice = ""; auth.prevScreen = name; authScreen(b.dataset.as, data); });
  card.querySelectorAll("[data-social]").forEach((b) => b.onclick = () => {
    const ag = card.querySelector("#a-agree");
    if (ag && !ag.checked) { const e = card.querySelector('[data-e="a-agree"]'); if (e) e.textContent = "Please tick this to continue."; return; }
    try { sessionStorage.setItem("ict-social", "1"); } catch {}
    location.href = `${SUPABASE_URL}/auth/v1/authorize?provider=${b.dataset.social}&redirect_to=${authBack()}`;
  });
  card.querySelectorAll("[data-back]").forEach((b) => b.onclick = () => { if (auth.prevScreen && !auth.session) authScreen(auth.prevScreen); else closeAuth(); });
  if (name === "activity") authActivity();
  if (name === "digest") authDigest();
  card.querySelectorAll("[data-eye]").forEach((b) => b.onclick = () => { const i = b.parentElement.querySelector("input"), show = i.type === "password"; i.type = show ? "text" : "password"; b.textContent = show ? "Hide" : "Show"; b.setAttribute("aria-label", show ? "Hide password" : "Show password"); });
  const pw = $("a-pw"), meter = $("a-meter");
  if (pw && meter) pw.oninput = () => {
    const v = pw.value; let sc = 0;
    if (v.length >= 8) sc++; if (/[a-z]/.test(v) && /[A-Z]/.test(v)) sc++; if (/\d/.test(v)) sc++; if (/[^A-Za-z0-9]/.test(v) || v.length >= 12) sc++;
    meter.querySelectorAll("i").forEach((x, i) => x.style.background = i < sc ? ["#ff453a", "#ff9f0a", "#ffd60a", "#30d158"][sc - 1] : "");
    $("a-mtxt").textContent = !v ? "Use 8+ characters; mix letters and numbers." : ["Too weak", "Getting there", "Good", "Strong"][Math.max(0, sc - 1)];
  };
  const f = card.querySelector("form");
  if (f) f.onsubmit = (e) => { e.preventDefault(); authSubmit(f, data); };
  if (name === "sent") {
    let n = 30; const rs = $("a-resend"), cd = $("a-cd");
    const tick = () => { if (!cd.isConnected) return; cd.textContent = n > 0 ? `You can resend in ${n}s` : ""; if (n <= 0) { rs.disabled = false; return; } n--; setTimeout(tick, 1000); };
    tick();
    rs.onclick = () => { rs.disabled = true; authSend(data.kind, data.email).then(() => { n = 30; tick(); }).catch((er) => { cd.textContent = er.message; }); };
  }
  setTimeout(() => { const first = card.querySelector("input:not([type=hidden])") || card.querySelector(".a-btn"); first && first.focus(); }, 50);
}
function aErr(f, id, msg) { const e = f.querySelector(`[data-e="${id}"]`), i = f.querySelector("#" + id); if (e) e.textContent = msg || ""; if (i) { i.classList.toggle("bad", !!msg); if (msg) i.setAttribute("aria-invalid", "true"); else i.removeAttribute("aria-invalid"); } return !msg; }
function authSend(kind, email, data) {
  if (kind === "recover") return authCall("/recover", { body: { email }, query: `?redirect_to=${authBack()}` });
  return authCall("/otp", { body: { email, create_user: true, data }, query: `?redirect_to=${authBack()}` });
}
// Anyone signed in without a saved name is asked for it once, whichever way they signed in (password, email link, Google).
// A name typed on the email-link screen is saved to the account once the link is opened on this device.
async function authApplyPending() {
  const n = load("ict-pending-name");
  if (!n || !auth.session) return false;
  try { const u = await authCall("/user", { method: "PUT", token: auth.session.access_token, body: { data: { name: n } } }); auth.session.user = u; store(AUTH_KEY, JSON.stringify(auth.session)); store("ict-pending-name"); return true; } catch { return false; }
}
const authNeedsName = () => !!(auth.session && auth.session.user && !String((auth.session.user.user_metadata || {}).name || "").trim());
function authAskName() { if (authNeedsName()) setTimeout(() => openAuth("name"), 0); }
function authDone() {
  closeAuth(); authUi(); track("signin", "auth", null); authAdmin();
  const t = auth.next; auth.next = null;
  if (t && t !== state.tab) setTab(t); else if (location.hash.startsWith("#firm/")) route();
  authAskName();
}
async function authSubmit(f, data) {
  const kind = f.dataset.do, val = (id) => (f.querySelector("#" + id) || {}).value || "", em = val("a-em").trim();
  let ok = true;
  if (f.querySelector("#a-nm")) ok = aErr(f, "a-nm", val("a-nm").trim().length > 1 ? "" : "Enter your name.") && ok;
  if (f.querySelector("#a-em")) ok = aErr(f, "a-em", /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) ? "" : em ? "That email doesn't look right." : "Enter your email.") && ok;
  if (f.querySelector("#a-pw")) { const need = kind === "signin" ? 1 : 8; ok = aErr(f, "a-pw", val("a-pw").length >= need ? "" : kind === "signin" ? "Enter your password." : "Use at least 8 characters.") && ok; }
  if (f.querySelector("#a-pw2")) ok = aErr(f, "a-pw2", val("a-pw2") === val("a-pw") ? "" : "The two passwords don't match.") && ok;
  if (f.querySelector("#a-agree")) ok = aErr(f, "a-agree", f.querySelector("#a-agree").checked ? "" : "Please tick this to create an account.") && ok;
  if (!ok) return;
  const btn = f.querySelector(".a-btn"), label = btn.textContent;
  btn.disabled = true; btn.innerHTML = '<span class="a-spin"></span> Please wait…';
  const fail = (er) => { btn.disabled = false; btn.textContent = label; const id = kind === "name" ? "a-nm" : f.querySelector("#a-pw") && kind !== "magic" && kind !== "forgot" ? "a-pw" : "a-em"; aErr(f, id, er.message); };
  try {
    if (kind === "signin") { authStore(await authCall("/token", { query: "?grant_type=password", body: { email: em, password: val("a-pw") } })); authDone(); }
    else if (kind === "signup") {
      const r = await authCall("/signup", { query: `?redirect_to=${authBack()}`, body: { email: em, password: val("a-pw"), data: { name: val("a-nm").trim(), consent_at: new Date().toISOString(), consent_version: "2026-10" } } });
      if (r.access_token) { authStore(r); authDone(); } else authScreen("sent", { kind: "confirm", email: em });
    }
    else if (kind === "name") {
      const u = await authCall("/user", { method: "PUT", token: auth.session.access_token, body: { data: { name: val("a-nm").trim() } } });
      auth.session.user = u; store(AUTH_KEY, JSON.stringify(auth.session));
      closeAuth(); authUi(); const t = auth.next; auth.next = null; if (t && t !== state.tab) setTab(t);
    }
    else if (kind === "magic") { store("ict-name", val("a-nm").trim()); store("ict-pending-name", val("a-nm").trim()); await authSend("magic", em, { name: val("a-nm").trim(), consent_at: new Date().toISOString(), consent_version: "2026-10" }); authScreen("sent", { kind: "magic", email: em }); }
    else if (kind === "forgot") { await authSend("recover", em); authScreen("sent", { kind: "recover", email: em }); }
    else if (kind === "reset") { const u = await authCall("/user", { method: "PUT", token: auth.session.access_token, body: { password: val("a-pw") } }); auth.session.user = u; store(AUTH_KEY, JSON.stringify(auth.session)); authDone(); }
  } catch (er) { fail(er); }
}

// ---------- Activity log: what each signed-in person opens. Each person can see and delete their own rows; only the owner sees everyone's. ----------
const trackDevice = () => innerWidth < 700 ? "phone" : innerWidth < 1100 && matchMedia("(pointer:coarse)").matches ? "tablet" : "laptop";
let lastTrack = { k: "", t: 0 };
async function authRest(path, { method = "GET", body, headers = {} } = {}) {
  if (!auth.session) throw new Error("Sign in first.");
  if (auth.session.expires_at * 1000 < Date.now() + 15000) await authRefresh();
  if (!auth.session) throw new Error("Your session ended. Sign in again.");
  const token = auth.session.clerk ? await Clerk.session.getToken() : auth.session.access_token;   // Clerk tokens last a minute: ask each time
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method, keepalive: method === "POST", headers: { apikey: KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || res.statusText);
  return res.status === 204 || res.headers.get("content-length") === "0" ? null : res.json().catch(() => null);
}
function track(kind, page, detail) {
  if (!auth.session || auth.session.clerk) return;   // the activity table is keyed to the old accounts
  const key = `${kind}|${page}|${detail || ""}`;
  if (key === lastTrack.k && Date.now() - lastTrack.t < 2500) return;
  lastTrack = { k: key, t: Date.now() };
  authRest("user_activity", { method: "POST", headers: { Prefer: "return=minimal" }, body: { kind, page: String(page).slice(0, 40), detail: detail ? String(detail).slice(0, 120) : null, device: trackDevice() } }).catch(() => {});
}
// What people type in the search box is logged once they stop typing.
let searchTimer;
$("gq").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { const v = $("gq").value.trim(); if (auth.session && v.length >= 3) track("search", state.tab, v); }, 1500); });

// "Daily email": the choice is kept on the account (user metadata); the morning job reads it. Nothing is sent unless it is switched on here.
function authDigest() {
  const m = (auth.session && auth.session.user && auth.session.user.user_metadata) || {};
  $("dg-on").checked = m.digest === "daily"; $("dg-follow").checked = m.digest_follow === true;
  $("dg-save").onclick = async () => {
    const msg = $("dg-msg"); msg.textContent = "Saving…";
    const data = { digest: $("dg-on").checked ? "daily" : "off", digest_follow: $("dg-follow").checked, digest_firms: $("dg-follow").checked ? follows().slice(0, 50) : [] };
    if (data.digest === "daily" && !m.digest_consent_at) data.digest_consent_at = new Date().toISOString();
    try { const u = await authCall("/user", { method: "PUT", token: auth.session.access_token, body: { data } }); auth.session.user = u; store(AUTH_KEY, JSON.stringify(auth.session)); msg.textContent = data.digest === "daily" ? "Saved. You will get the email each morning." : "Saved. The email is off."; }
    catch (e) { msg.textContent = e.message || "Could not save. Try again."; }
  };
}
// "My activity": see, download or delete your own rows.
const actWhen = (iso) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
async function authActivity() {
  const box = $("a-act");
  try {
    const rows = await authRest("user_activity?select=at,kind,page,detail,device&order=at.desc&limit=200");
    box.innerHTML = rows.length ? `<table>${rows.map((r) => `<tr><td class="m">${esc(actWhen(r.at))}</td><td>${esc(r.kind)} · ${esc(r.page)}${r.detail ? `<br><span style="color:var(--muted)">${esc(r.detail)}</span>` : ""}</td><td class="m">${esc(r.device || "")}</td></tr>`).join("")}</table>` : "Nothing recorded yet.";
    $("a-dl").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" })); a.download = "my-activity.json"; a.click(); };
    $("a-del").onclick = async () => {
      if (!(await confirmSheet("Delete all your recorded activity? This cannot be undone.", "Delete activity"))) return;
      try { await authRest("user_activity?id=gt.0", { method: "DELETE" }); box.textContent = "Deleted. Nothing is recorded about your past visits now."; } catch (e) { box.textContent = e.message; }
    };
  } catch (e) { box.textContent = e.message; }
}

// Owner only: the Users view. The database decides who the owner is; the page only asks.
async function authAdmin() {
  if (!auth.session) return;
  try { auth.admin = (await authRest("rpc/is_admin", { method: "POST", body: {} })) === true; } catch { auth.admin = false; }
  adminUi();
}
// The Sources tab shows for the owner key (as before) or for the signed-in owner account.
function sourcesUi() {
  const h = document.querySelector('nav.tabs button[data-tab="health"]');
  if (h) h.hidden = !((auth && auth.admin) || load("ict-owner"));
  if (h && h.hidden && state.tab === "health") setTab("overview");
}
function adminUi() {
  showVisits();
  const b = document.querySelector('nav.tabs button[data-tab="users"]');
  if (b) b.hidden = !auth.admin;
  sourcesUi();
  researchUi();
  try { drawGnav(); } catch {}
  if (!auth.admin && state.tab === "users") setTab("overview");
}
const usRpc = (fn, body) => authRest(`rpc/${fn}`, { method: "POST", body });
state.prevVisit = lvRead();
authBoot();
setTab("overview");
renderFollowing();
loadAliases.p = loadAliases();
refresh();
// Home shows nothing from the share filings (about 250 KB), so there they wait until the page is drawn. Every other address may need them at once.
if (location.pathname === "/" && !/[?&]tab=/.test(location.search) && !location.hash) firstDraw.p.then(loadHoldings); else if (flowsFirst.p) flowsFirst.p.then(loadHoldings); else loadHoldings();
loadOverviewRegs();
countVisit();
setInterval(refresh, 5 * 60 * 1000);

// ---------- Markets: data from the daily collector job (table feed_records) ----------
const mk = { loaded: false, data: {} };
const mkNum = (v) => { const n = parseFloat(String(v ?? "").replace(/,/g, "")); return isNaN(n) ? null : n; };
// NSE lists some trades in both the bulk and the block file, and the same story can be saved twice: keep one row per trade.
const mkOnce = (rows, key) => { const seen = new Set(); return rows.filter((r) => { const k = key(r); return seen.has(k) ? false : (seen.add(k), true); }); };
const mkTrade = (r) => [r.date, r.symbol || r.code, r.clientName, r.buySell, r.qty].map((x) => String(x ?? "").trim().toUpperCase()).join("|");
const mkFmt = (v, d = 0) => { const n = mkNum(v); return n === null ? "–" : n.toLocaleString("en-IN", { maximumFractionDigits: d }); };
// Source files write dates their own way (25-Nov-2026, 2026-11-25, 25/11/2026). Table cells and headings that are just a date
// are shown in the site's one format, 25 Nov 2026.
const MON_IX = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function normDate(v) {
  if (typeof v !== "string") return v;
  const t = v.trim(); let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ][\d:.]+Z?)?$/.exec(t))) return toDMY(`${m[1]}-${m[2]}-${m[3]}`);
  if ((m = /^(\d{1,2})[-\s]([A-Za-z]{3})[a-z]*[-\s](\d{4}|\d{2})$/.exec(t)) && MON_IX[m[2].toLowerCase()] != null) return `${+m[1]} ${MONTH_ABBR[MON_IX[m[2].toLowerCase()]]} ${m[3].length === 2 ? "20" + m[3] : m[3]}`;
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t)) && +m[2] <= 12) return `${+m[1]} ${MONTH_ABBR[+m[2] - 1]} ${m[3]}`;
  return v;
}
const normDatesIn = (t) => String(t).replace(/\b(20\d\d)-(\d\d)-(\d\d)\b/g, (x) => toDMY(x));
// A table that leaves out the listed columns when fewer than a quarter of their cells have a value (the registry match is by exact name, so it is often empty).
function mkSparse(head, rows, nText, cols) {
  const filled = (c) => c.h !== undefined || (c !== "–" && c !== "" && c != null), drop = new Set(cols.filter((i) => rows.length && rows.filter((r) => filled(r[i])).length / rows.length < 0.25));
  if (!drop.size) return mkTable(head, rows, nText);
  const keep = (_, i) => !drop.has(i);
  return mkTable(head.filter(keep), rows.map((r) => r.filter(keep)), nText - [...drop].filter((i) => i < nText).length);
}
const mkTable = (head, rows, nText = 1) => rows.length
  ? `<div class="ftable-wrap"><div class="scroll"><table class="ftable"><thead><tr>${head.map((h, i) => `<th${i >= nText ? ' class="num"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${i >= nText ? ' class="num"' : ""}>${c && typeof c === "object" ? c.h : esc(normDate(c))}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>`
  : `<p class="note">No data yet.</p>`;
// Same name test as the ingest function: a heuristic, so it can miss some foreign investors.
const MK_FOREIGN = /\b(PTE|LLC|L\.?P\.?|PLC|SICAV|ICAV|S\.?A\.?|SARL|GMBH|AG|INC|N\.?V\.?|B\.?V\.?|MAURITIUS|SINGAPORE|CAYMAN|IRELAND|LUXEMBOURG|NORWAY|ABU DHABI|DUBAI|QATAR|KUWAIT|SAUDI|JAPAN|KOREA|TAIWAN|HONG KONG|CANADA|AUSTRALIA|MASTER FUND|FEEDER|OFFSHORE|EMERGING MARKETS?|GOVERNMENT OF|MONETARY AUTHORITY|INVESTMENT AUTHORITY|PENSION|SOVEREIGN|ODI|FPI|GOLDMAN SACHS|MORGAN STANLEY|CITIGROUP|BNP PARIBAS|SOCIETE GENERALE|J\.?P\.? ?MORGAN|BOFA|MERRILL|NOMURA|UBS|CLSA|VANGUARD|BLACKROCK|GIC|NORGES|TEMASEK|FIDELITY|ABERDEEN|MACQUARIE|HSBC|BARCLAYS|CITADEL|JANE STREET|SOCIETE)\b/i, MK_DOMESTIC = /(MUTUAL FUND|\bMF\b|INSURANCE|\bHUF\b|PRIVATE LIMITED|PVT\.? LTD|BROKING|SHARE BROKERS)/i;
const mkForeign = (name) => MK_FOREIGN.test(name || "") && !MK_DOMESTIC.test(name || "");
// ---------- Cross-tab helpers ----------
// An investor name becomes a link to its profile when the firm appears in the stories (same key the Network tab uses).
const xFirm = (name) => {
  try {
    if (state.events?.length) { ensureNet(); const k = invKey(name); if (net.g.nodes.has(k)) return { h: `<a href="#firm/${encodeURIComponent(k)}">${esc(nameCase(name))}</a>` }; }
  } catch {}
  return nameCase(name) || "–";
};
// Registry facts for a list of client names: FPI country and category (NSDL register) and whether IFSCA lists the name.
async function xRegistry(names) {
  const out = new Map(), key = (n) => String(n || "").toUpperCase().replace(/\s+/g, " ").trim();
  const uniq = [...new Set(names.filter(Boolean))];
  // All name batches are looked up at once (they were one after another).
  const batches = []; for (let i = 0; i < uniq.length; i += 25) batches.push(encodeURIComponent(uniq.slice(i, i + 25).map((n) => `"${n.replace(/"/g, "")}"`).join(",")));
  const res = await Promise.all(batches.map((list) => Promise.all([
    api(`fpi_registry?select=name,country,category&name=in.(${list})&limit=100`).catch(() => []),
    api(`ifsca_entities?select=name&name=in.(${list})&limit=100`).catch(() => []),
  ])));
  res.forEach(([reg, gift]) => {
    reg.forEach((r) => out.set(key(r.name), { ...(out.get(key(r.name)) || {}), country: r.country, cat: r.category }));
    gift.forEach((r) => out.set(key(r.name), { ...(out.get(key(r.name)) || {}), gift: true }));
  });
  return { get: (n) => out.get(key(n)) || {} };
}
const lgsm = (a) => Array.isArray(a) ? `<span class="lg">${esc(a[0])}</span><span class="sm">${esc(a[1])}</span>` : esc(a);
const mkSec = (title, note, body) => `<h2 class="fsec">${esc(normDatesIn(title))}</h2><p class="note">${lgsm(note)}</p>${body}`;
// Sector rotation: how each sector's share of FPI equity assets under custody moved from one NSDL fortnightly report to the next.
// A share change mixes new buying or selling with price moves, so it shows where the weight went, not net flows.
function mkRotation(rows) {
  if (!rows.length) return "";
  const by = new Map();
  rows.forEach((r) => {
    const k = Object.keys(r).find((x) => /Equity$/.test(x)), s = String(r.Sectors || "").trim(), v = mkNum(r[k]), d = r._as_of;
    if (!s || v == null || !d || /^(grand\s+)?total$/i.test(s)) return;
    if (!by.has(d)) by.set(d, new Map()); by.get(d).set(s, v);
  });
  const dates = [...by.keys()].sort(), title = "Sector rotation: where FPI weight moved";
  const note = "Share of FPI equity assets under custody by sector, and how it changed between NSDL's fortnightly reports. A change in share mixes new buying or selling with price moves: it shows where the weight went, not net flows.";
  if (dates.length < 3) return mkSec(title, note, `<p class="note">This view needs at least three fortnightly reports; ${dates.length} collected so far.</p>`);
  const use = dates.slice(-8), shareOf = (d) => { const m = by.get(d), tot = [...m.values()].reduce((a, v) => a + v, 0); return (s) => m.has(s) && tot > 0 ? m.get(s) / tot * 100 : null; };
  const sh = use.map(shareOf), last = sh.length - 1, secs = [...by.get(use[last]).keys()].sort((a, b) => sh[last](b) - sh[last](a)).slice(0, 20);
  const delta = (s, i, j) => { const a = sh[i](s), b = sh[j](s); return a == null || b == null ? null : b - a; };
  let mx = 0; secs.forEach((s) => { for (let i = 0; i < last; i++) { const x = delta(s, i, i + 1); if (x != null) mx = Math.max(mx, Math.abs(x)); } });
  const cell = (x) => { if (x == null) return `<td class="num">–</td>`; const pct = mx ? Math.round(Math.min(1, Math.abs(x) / mx) * 55) : 0, r = Math.round(x * 100) / 100;
    return `<td class="num" style="background:color-mix(in srgb, var(${x >= 0 ? "--in" : "--out"}) ${pct}%, transparent)">${r > 0 ? "+" : r < 0 ? "−" : ""}${Math.abs(r).toFixed(2)}</td>`; };
  const win = secs.map((s) => [s, delta(s, 0, last)]).filter((x) => x[1] != null).sort((a, b) => b[1] - a[1]);
  const pp = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(2)} pp`;
  const sum = win.length >= 4 ? `<p class="sub"><b>Over the ${last} fortnights since ${toDMY(use[0])}:</b> gained most: ${win.slice(0, 3).map((x) => `${esc(x[0])} (${pp(x[1])})`).join(", ")}. Lost most: ${win.slice(-3).reverse().map((x) => `${esc(x[0])} (${pp(x[1])})`).join(", ")}.</p>` : "";
  const head = `<tr><th scope="col">Sector</th><th scope="col" class="num">Share now</th>${use.slice(1).map((d) => `<th scope="col" class="num">${esc(toDMY(d))}</th>`).join("")}<th scope="col" class="num">Whole window</th></tr>`;
  const body = secs.map((s) => `<tr><th scope="row">${esc(s)}</th><td class="num">${sh[last](s).toFixed(1)}%</td>${use.slice(1).map((_, i) => cell(delta(s, i, i + 1))).join("")}${cell(delta(s, 0, last))}</tr>`).join("");
  return mkSec(title, note, `${sum}<div class="ftable-wrap"><div class="scroll"><table class="ftable rot" data-csv="skip"><caption class="sr-only">Change in each sector's share of FPI equity assets, in percentage points, fortnight by fortnight</caption><thead>${head}</thead><tbody>${body}</tbody></table></div></div>
    <p class="dsrc" data-src="nsdl_fpi_list" data-what="NSDL fortnightly sector-wise FPI investment report"></p><p class="note">Figures are percentage points of the total. Green = the sector's share rose, red = it fell.</p>`);
}
// Did domestic institutions absorb foreign selling? DII net buying set against FII/FPI net selling, day by day.
// Figures are NSE cash-market net values as published (₹ crore); nothing here is estimated.
function mkCushion(pts) {
  const days = pts.filter((p) => p.v != null && p.dii != null);
  if (days.length < 5) return "";
  const state = (p) => p.v >= 0 ? "FII bought" : p.dii >= -p.v ? "Absorbed" : p.dii > 0 ? "Partly absorbed" : "Both selling";
  const sell = days.filter((p) => p.v < 0), sold = sell.reduce((a, p) => a - p.v, 0), bought = sell.reduce((a, p) => a + p.dii, 0);
  const full = sell.filter((p) => p.dii >= -p.v).length, part = sell.filter((p) => p.dii > 0 && p.dii < -p.v).length, both = sell.length - full - part;
  const cumF = days.reduce((a, p) => a + p.v, 0), cumD = days.reduce((a, p) => a + p.dii, 0), pct = sold > 0 ? Math.round(bought / sold * 100) : null;
  const sg = (v) => `${v < 0 ? "−" : "+"}${bothH(Math.abs(v))}`;
  const tile = (l, v, s) => `<div class="ftile"><div class="l">${l}</div><div class="n">${v}</div><div class="s">${s}</div></div>`;
  const tiles = `<div class="ftiles">
    ${tile("Days foreign investors sold", `${sell.length} of ${days.length}`, sell.length ? `${full} fully absorbed · ${part} partly · ${both} both selling` : "Foreign investors bought on every day")}
    ${tile("Domestic cover on those days", pct == null ? "–" : bought <= 0 ? "None" : pct > 300 ? "Over 300%" : `${pct}%`, pct == null ? "No foreign selling days in this window" : `DIIs net ${bought < 0 ? "sold " : "bought "}${bothH(Math.abs(bought))} on the days FIIs sold ${bothH(sold)}`)}
    ${tile("FII/FPI net, whole window", sg(cumF), `${days.length} trading days`)}
    ${tile("DII net, whole window", sg(cumD), `${days.length} trading days`)}</div>`;
  const rows = days.slice(-10).reverse().map((p) => [p.day, mkUsd(p.v), mkUsd(p.dii), mkUsd(p.v + p.dii), state(p)]);
  return mkSec("Did domestic buying cushion foreign selling?", "A day counts as absorbed when DII net buying was at least as large as FII/FPI net selling. NSE cash market, in the currency you chose, with a second currency in brackets.",
    tiles + mkTable(["Date", "FII/FPI net", "DII net", "Both together", "Cushion"], rows));
}

// ---------- Outbound (ODI) ----------
const odi = { loaded: false, rows: [], months: [], month: null, q: "", country: "", range: 24 };
// ---------- Extra sources (SEBI, news, derivatives, pledges, DPIIT): one load, shown on Home, Markets, Flows, profiles and Sources ----------
const xt = { p: null };
const loadExtra = () => xt.p ||= api("feed_records?select=key,data,loaded_at&dataset=eq.extra&limit=50").then((rows) => Object.fromEntries(rows.map((r) => [r.key, r]))).catch(() => { xt.p = null; return {}; });
const xtT = (v) => { const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/.exec(String(v)); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : new Date(v).getTime() || 0; };
const xtD = (ms) => ms ? toDMY(dayStr(new Date(ms))) : "–";
const xtA = (url, text) => url ? { h: `<a href="${safeUrl(url)}" target="_blank" rel="noopener">${esc(text)}</a>` } : text;
const xtSrc = (label, url, row) => `<p class="dsrc">Source: <a href="${safeUrl(url)}" target="_blank" rel="noopener">${esc(label)}</a>${row?.loaded_at ? ` · collected ${esc(istTime(row.loaded_at))} IST` : ""}</p>`;
const SRC_NAME = { entrackr: "Entrackr", inc42: "Inc42", yourstory: "YourStory", economic_times_startups: "ET Startups", pr_newswire_apac: "PR Newswire" };
function xtNews(X) {
  const seen = new Set();
  return [...(X.startup_funding_news?.data || []).map((r) => ({ title: r.title, url: r.link, src: SRC_NAME[r.source] || r.source, t: xtT(r.published), sum: r.summary })),
    ...(X.gdelt_india_investments?.data || []).map((r) => ({ title: (r.title || "").replace(/\s+/g, " "), url: r.url, src: r.domain, t: xtT(r.seendate), sum: "" }))]
    .filter((r) => r.title && r.url && DEAL_WORDS.test(`${r.title} ${r.sum || ""}`) && !seen.has(gNorm(r.title)) && seen.add(gNorm(r.title))).sort((a, b) => b.t - a.t);
}
// The news feeds are keyword searches, so some items are not about money moving at all. Only items that name a deal or an amount are listed.
const DEAL_WORDS = /\b(rais(?:e|es|ed|ing)|funding|invest(?:s|ed|ing|ment|ments|or|ors)?|acqui(?:re|res|red|sition)|stake|round|valuation|ipo|buyout|buy|sell|sells|sold|bid|merger|takeover|backed|led by|series [a-e]\b|seed|pre-seed|fdi|fpi|crore|million|billion|\$\s?\d|₹\s?\d|rs\.?\s?\d)/i;
// SEBI sometimes stores markup inside a filing title ("X - DRHP <br><a href='…'>X - Draft Abridged Prospectus</a>"): show only the text before it,
// and use the link inside it when the row has none. The collector now cleans new rows; this covers the rows already stored.
const xtClean = (r) => {
  const raw = String(r.title ?? ""); if (!/[<>]|&lt;|&gt;/.test(raw)) return r;
  const d = document.createElement("textarea"); d.innerHTML = raw; const t = d.value;
  const href = /href\s*=\s*['"]?([^'" >]+)/i.exec(t);
  return { ...r, title: t.split(/<\s*(?:br|a)\b/i)[0].replace(/<[^>]*>/g, "").replace(/[\s\u00a0|-]+$/, "").trim() || r.title.replace(/<[^>]*>/g, ""), url: r.url || (href && /^https?:\/\//i.test(href[1]) ? href[1] : r.url) };
};
const xtSebi = (X, k) => (X[`sebi/${k}`]?.data || []).map((r) => ({ ...xtClean(r), t: xtT(r.date) })).sort((a, b) => b.t - a.t);
const xtNet = (r, a, b) => mkNum(r[a]) - mkNum(r[b]);

function xtMarkets(X) {
  const out = [], oi = X["exchange/nse_participant_oi"]?.data || [], vol = X["exchange/nse_participant_volume"]?.data || [];
  const days = [...new Set(oi.map((r) => r.date))].sort().reverse();
  if (days.length) {
    const day = days[0], at = (rows, d, c) => rows.find((r) => r.date === d && r["Client Type"] === c);
    out.push(mkSec(`Derivatives positions by investor type, ${day}`, ["Open contracts on NSE futures and options by who holds them. Net is long minus short. FII means foreign institutional investors.", "NSE futures and options positions by holder. Net is long minus short."],
      mkTable(["Investor type", "Index futures net", "Stock futures net", "Index call options net", "Index put options net", "Total long", "Total short"],
        ["FII", "DII", "Pro", "Client"].map((c) => { const r = at(oi, day, c); return r ? [c, mkFmt(xtNet(r, "Future Index Long", "Future Index Short")), mkFmt(xtNet(r, "Future Stock Long", "Future Stock Short")),
          mkFmt(xtNet(r, "Option Index Call Long", "Option Index Call Short")), mkFmt(xtNet(r, "Option Index Put Long", "Option Index Put Short")), mkFmt(r["Total Long Contracts"]), mkFmt(r["Total Short Contracts"])] : null; }).filter(Boolean)) +
      mkTable(["Date", "FII index futures long", "FII index futures short", "Long share (%)", "FII volume (contracts)"], days.map((d) => { const r = at(oi, d, "FII"), v = at(vol, d, "FII"); if (!r) return null;
        const l = mkNum(r["Future Index Long"]), s = mkNum(r["Future Index Short"]); return [d, mkFmt(l), mkFmt(s), mkFmt(l / (l + s) * 100, 1), v ? mkFmt(v["Total Long Contracts"]) : "–"]; }).filter(Boolean)) +
      xtSrc("NSE participant-wise open interest and volume", "https://www.nseindia.com/all-reports-derivatives", X["exchange/nse_participant_oi"])));
  }
  const pl = (X["exchange/nse_pledged_shares"]?.data || []).map((r) => ({ n: r.comName, own: mkNum(r.percPromoterHolding), co: mkNum(r.percSharesPledged), of: mkNum(r.totPromoterHolding) > 0 ? mkNum(r.numSharesPledged) / mkNum(r.totPromoterHolding) * 100 : null, d: r.shp }))
    .filter((r) => r.of != null && r.of > 0 && r.own > 0).sort((a, b) => b.of - a.of).slice(0, 25);
  if (pl.length) out.push(mkSec("Most-pledged promoter holdings", ["Listed companies whose promoters have pledged the largest share of their own holding as loan collateral, from the latest quarterly disclosure. A high figure is a risk signal for lenders and investors.", "Promoters with the largest share of their holding pledged as loan collateral. A high figure is a risk signal."],
    mkTable(["Company", "Promoter holding (%)", "Pledged, share of promoter holding (%)", "Pledged, share of company (%)", "Disclosure as of"], pl.map((r) => [xFirm(r.n), mkFmt(r.own, 1), mkFmt(r.of, 1), mkFmt(r.co, 2), r.d || "–"]), 4) +
    xtSrc("NSE pledged shares disclosures", "https://www.nseindia.com/companies-listing/corporate-filings-pledged-data", X["exchange/nse_pledged_shares"])));
  const sebi = (k, title, note, n) => { const l = xtSebi(X, k).slice(0, n); if (l.length) out.push(mkSec(title, note, mkTable(["Date", "Filing", "Foreign link"], l.map((r) => [xtD(r.t), xtA(r.url, r.title), r.foreign_hint ? "Title suggests" : "–"]), 2) + xtSrc("SEBI", "https://www.sebi.gov.in/", X[`sebi/${k}`]))); };
  const hint = " The foreign-link flag only means the title contains a word such as Fund, Singapore or Mauritius, so open the filing to confirm.";
  sebi("takeovers", "SEBI takeover filings", "Open offers and acquisition filings under the takeover code, newest first." + hint, 25);
  sebi("public_issues", "SEBI public issue filings", "Draft and final offer documents for IPOs and other issues, newest first." + hint, 25);
  sebi("enforcement_orders", "SEBI enforcement orders", "Orders passed by SEBI, newest first. An order is not proof of wrongdoing by every name in the title.", 15);
  const ann = (X.nse_announcements?.data || []).slice(0, 40);
  if (ann.length) out.push(mkSec("Exchange announcements", ["Open offers, preferential issues, QIPs, warrants and foreign-investor filings that listed companies posted on NSE in the last 30 days. Picked by keyword, so open the filing to read it.", "Open offers, placements and foreign-investor filings on NSE in the last 30 days. Picked by keyword: open the filing to read it."],
    mkTable(["Date", "Company", "Subject", "Filing"], ann.map((r) => [String(r.date || "").slice(0, 10), xFirm(r.company || r.symbol), r.subject || "–", xtA(r.file, "Open")]), 3) + xtSrc("NSE corporate announcements", "https://www.nseindia.com/companies-listing/corporate-filings-announcements", X.nse_announcements)));
  const pib = (X.pib_releases?.data || []).slice(0, 15);
  if (pib.length) out.push(mkSec("Government releases", "Press Information Bureau releases that mention foreign investment, FDI policy or GIFT City.",
    mkTable(["Release", "Date"], pib.map((r) => [xtA(r.link, r.title), r.published || "–"]), 1) + xtSrc("PIB", "https://pib.gov.in/", X.pib_releases)));
  const news = xtNews(X).slice(0, 30);
  if (news.length) out.push(mkSec("Funding and deal news", ["Headlines from Indian startup media and global news coverage, newest first. These are reports, not verified facts, so open the source.", "Startup and global headlines, newest first. Reports, not verified facts: open the source."],
    mkTable(["Headline", "Source", "Date"], news.map((r) => [xtA(r.url, r.title), r.src, xtD(r.t)]), 1) + xtSrc("Entrackr, Inc42, YourStory, ET Startups, PR Newswire and GDELT", "https://www.gdeltproject.org/", X.startup_funding_news)));
  return out;
}

function xtHome(X) {
  const row = (t, href, meta, d) => `<div class="ovrow"><div style="min-width:0"><div class="t"><a href="${safeUrl(href)}" target="_blank" rel="noopener">${esc(t)}</a></div><div class="meta" style="margin-top:5px">${esc(meta)}</div></div><span class="side">${esc(d)}</span></div>`;
  const nw = xtNews(X).slice(0, 6), sb = [...xtSebi(X, "takeovers").map((r) => ({ ...r, k: "Takeover" })), ...xtSebi(X, "public_issues").map((r) => ({ ...r, k: "Public issue" }))].sort((a, b) => b.t - a.t).slice(0, 6);
  if ($("ov-news")) $("ov-news").innerHTML = nw.map((r) => row(r.title, r.url, r.src, xtD(r.t))).join("") || `<div class="sub">No headlines yet.</div>`;
  if ($("ov-sebi")) $("ov-sebi").innerHTML = sb.map((r) => row(r.title, r.url, `SEBI · ${r.k}`, xtD(r.t))).join("") || `<div class="sub">No filings yet.</div>`;
}

function xtFlows(X) {
  const el = $("dpiit-pubs"), l = (X.dpiit_fdi_publications?.data || []).filter((r) => r.is_fdi).sort((a, b) => xtT(b.date.split("/").reverse().join("-")) - xtT(a.date.split("/").reverse().join("-"))).slice(0, 12);
  if (!el || !l.length) return;
  el.innerHTML = mkTable(["Published", "Report", "Files"], l.map((r) => [r.date, xtA(r.post_url, r.title),
    { h: (r.files || []).filter((f) => f.url).slice(0, 3).map((f) => `<a href="${safeUrl(f.url)}" target="_blank" rel="noopener">${esc((f.title || "PDF").slice(0, 40))}</a>`).join("<br>") || "–" }]), 2) +
    xtSrc("DPIIT publications", "https://www.dpiit.gov.in/documents", X.dpiit_fdi_publications);
}

// Profile pages: mentions in the news and SEBI filings, and the pledge disclosure for a listed company.
function xtProfile(X, name, kind) {
  const n = gNorm(name);
  if (n.length < 4) return "";
  const has = (s) => gNorm(s).includes(n), out = [];
  const news = xtNews(X).filter((r) => has(`${r.title} ${r.sum}`)).slice(0, 8);
  if (news.length) out.push(eSec("In the news", "Funding and deal headlines that mention this name, newest first. Reports, not verified facts.", mkTable(["Headline", "Source", "Date"], news.map((r) => [xtA(r.url, r.title), r.src, xtD(r.t)]), 1)));
  const sb = ["takeovers", "public_issues", "enforcement_orders"].flatMap((k) => xtSebi(X, k).filter((r) => has(r.title)).map((r) => ({ ...r, k: k.replace("_", " ") }))).sort((a, b) => b.t - a.t).slice(0, 8);
  if (sb.length) out.push(eSec("SEBI filings", "Filings and orders with this name in the title.", mkTable(["Date", "Filing", "Type"], sb.map((r) => [xtD(r.t), xtA(r.url, r.title), r.k]), 2)));
  const an = (X.nse_announcements?.data || []).filter((r) => has(`${r.company} ${r.symbol}`)).slice(0, 8);
  if (an.length) out.push(eSec("Exchange announcements", "Recent NSE filings by this company that mention offers, placements or foreign investors.", mkTable(["Date", "Subject", "Filing"], an.map((r) => [String(r.date || "").slice(0, 10), r.subject || "–", xtA(r.file, "Open")]), 2)));
  const p = kind === "company" ? (X["exchange/nse_pledged_shares"]?.data || []).find((r) => gNorm(r.comName) === n) : null;
  if (p) out.push(eSec("Promoter pledge", `Latest disclosure, as of ${p.shp}.`, eFacts([["Promoter holding", `${mkFmt(p.percPromoterHolding, 1)}%`], ["Shares pledged", mkFmt(p.numSharesPledged)],
    ["Pledged, share of promoter holding", mkNum(p.totPromoterHolding) > 0 ? `${mkFmt(mkNum(p.numSharesPledged) / mkNum(p.totPromoterHolding) * 100, 1)}%` : ""]])));
  return out.join("");
}

// Sources tab: what each collected source holds and when it was last collected, with a link to the original.
function xtSources(X) {
  const el = $("xt-sources");
  if (!el) return;
  const S = [["SEBI takeover filings", "sebi/takeovers", "https://www.sebi.gov.in/"], ["SEBI public issue filings", "sebi/public_issues", "https://www.sebi.gov.in/"], ["SEBI enforcement orders", "sebi/enforcement_orders", "https://www.sebi.gov.in/"],
    ["Startup funding news (RSS)", "startup_funding_news", "https://entrackr.com/"], ["GDELT news", "gdelt_india_investments", "https://www.gdeltproject.org/"], ["DPIIT FDI publications", "dpiit_fdi_publications", "https://www.dpiit.gov.in/documents"],
    ["NSE participant open interest", "exchange/nse_participant_oi", "https://www.nseindia.com/all-reports-derivatives"], ["NSE participant volume", "exchange/nse_participant_volume", "https://www.nseindia.com/all-reports-derivatives"],
    ["NSE announcements", "nse_announcements", "https://www.nseindia.com/companies-listing/corporate-filings-announcements"], ["PIB releases", "pib_releases", "https://pib.gov.in/"], ["USD/INR rates (ECB)", "fx_usd_inr", "https://frankfurter.dev/"],
    ["NSE promoter pledges", "exchange/nse_pledged_shares", "https://www.nseindia.com/companies-listing/corporate-filings-pledged-data"]];
  el.innerHTML = `<h2 class="fsec">Collected sources</h2>` + mkTable(["Source", "Records", "Last collected (IST)"], S.map(([t, k, u]) => [xtA(u, t), X[k] ? mkFmt(X[k].data.length) : "–", X[k] ? istTime(X[k].loaded_at) : "Not yet collected"]), 1);
}

async function xtInit() {
  const X = await loadExtra(), fx = X.fx_usd_inr?.data?.slice(-1)[0]?.usd_inr;
  if (fx > 60 && fx < 140 && window.__fx !== fx) { const before = usdInr(); window.__fx = fx; if (usdInr() !== before) try { render(); } catch {} }
  const last = X.fx_usd_inr?.data?.slice(-1)[0];
  if (last && window.__fx) {
    window.__fxLast = last; fxNote();
  }
  xtHome(X); xtFlows(X); xtSources(X);
}
// The footer line that says which USD/INR rate the rupee figures use.
function fxNote() {
  const last = window.__fxLast; if (!last && !fbilFresh()) return;
  const dm = toDMY;
  const t = fbilFresh() ? `Exchange rates: US$1 = ₹${CCY_R.usdinr.toFixed(2)} (FBIL reference rate for ${dm(CCY_R.day)})`
    : `Exchange rates: US$1 = ₹${last.usd_inr.toFixed(2)} (European Central Bank reference rate for ${toDMY(last.date)}, via Frankfurter)${CCY_R.usdinr > 60 && CCY_R.day ? `. FBIL's own published rate runs about a week behind: ₹${CCY_R.usdinr.toFixed(2)} for ${dm(CCY_R.day)}` : ""}`;
  $("fx-home").textContent = t; $("fx-home").hidden = false; $("fx-foot").textContent = t + ". Daily FPI flows are converted from rupees at this rate, so they can differ slightly from NSDL's own US$ figures.";
}

// ---------- Search everything: a drop-down over every tab, and one profile for any name ----------
const gNorm = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const gClean = (q) => q.replace(/[*,()%"\\]/g, " ").trim();
const gdrop = { items: [], on: -1, seq: 0, timer: null };

function gLocal(q) {
  const n = gNorm(q), out = [];
  if (n.length < 2) return out;
  try {
    if (state.events?.length) {
      ensureNet();
      const f = nameFind(q, [...net.g.nodes.values()].sort((a, b) => (b.stories?.size || b.stories?.length || 0) - (a.stories?.size || a.stories?.length || 0)), (x) => [x.name, ...aliasesOf(x.key)]);
      f.rows.slice(0, 6).forEach((x) => out.push({ guess: f.guess, g: f.guess ? "Investors and firms: did you mean" : "Investors and firms", t: x.name, sub: "Profile with deals, links and sources", go: () => { location.hash = `#firm/${encodeURIComponent(x.key)}`; } }));
    }
  } catch {}
  const co = new Map();
  (state.events || []).forEach((e) => { if (e.target) co.set(gNorm(e.target), e.target); });
  (state.holdings || []).forEach((h) => { if (h.company) co.set(gNorm(h.company), h.company); });
  const cf = nameFind(q, [...co.values()], (c) => [c]);
  cf.rows.slice(0, 6).forEach((c) => out.push({ guess: cf.guess, g: cf.guess ? "Companies: did you mean" : "Companies", t: c, sub: "Stories, holders and exchange deals", go: () => { const s = window.ictCompany?.slugFor(c); s ? ictCompany.open(s, { push: true }) : openEntity("company", { name: c }); } }));
  return out.some((x) => !x.guess) ? out.filter((x) => !x.guess) : out;   // a typo guess never sits beside a real match
}
async function gRemote(q) {
  const c = gClean(q);
  if (c.length < 3) return [];
  const has = c.split(/\s+/).slice(0, 6).map((w) => `name=ilike.*${encodeURIComponent(w)}*`).join("&");   // the words in any order
  const [fpi, gift] = await Promise.all([
    api(`fpi_registry?select=reg_no,name,country,category,sub_category,status,registered_on,valid_upto&${has}&order=registered_on.desc.nullslast&limit=6`).catch(() => []),
    api(`ifsca_entities?select=enc_id,name,category,sub_category,reg_no,reg_date,address,website&${has}&order=reg_date.desc.nullslast&limit=6`).catch(() => []),
  ]);
  return [
    ...fpi.map((r) => ({ g: "FPIs", t: r.name, sub: `${r.country ? countryName(r.country) : ""}${r.category ? ` · Category ${r.category}` : ""}`, go: () => openEntity("fpi", r) })),
    ...gift.map((r) => ({ g: "GIFT City", t: r.name, sub: `${r.sub_category || r.category || ""}`, go: () => openEntity("gift", r) })),
  ];
}
function gDraw(q, items, loading) {
  const box = $("gdrop");
  gdrop.items = items; gdrop.on = -1;
  if (!q.trim()) { box.hidden = true; return; }
  let last = "", html = "";
  items.forEach((it, i) => {
    if (it.g !== last) { html += `<div class="gh">${esc(it.g)}</div>`; last = it.g; }
    html += `<button class="gi" type="button" role="option" data-i="${i}">${esc(it.t)}${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</button>`;
  });
  if (!items.length) html = `<div class="gn">${loading ? "Searching…" : "No match. Press Enter to search the stories."}</div>`;
  else if (loading) html += `<div class="gn">Searching registers…</div>`;
  box.innerHTML = html; box.hidden = false;
}
function gSearch() {
  const q = $("gq").value, seq = ++gdrop.seq;
  const local = gLocal(q);
  gDraw(q, local, q.trim().length >= 3);
  clearTimeout(gdrop.timer);
  if (q.trim().length < 3) return;
  gdrop.timer = setTimeout(async () => {
    const remote = await gRemote(q);
    if (seq === gdrop.seq) gDraw(q, [...local, ...remote], false);
  }, 250);
}
function gPick(i) {
  const it = gdrop.items[i];
  if (!it) return;
  $("gdrop").hidden = true; $("gq").value = ""; $("gq").blur();
  track("open", "search", `${it.t} · ${it.g}`);
  it.go();
}
$("gq").addEventListener("input", gSearch);
$("gq").addEventListener("focus", () => { if ($("gq").value.trim()) gSearch(); });
$("gq").addEventListener("keydown", (ev) => {
  const box = $("gdrop"), n = gdrop.items.length;
  if (ev.key === "Escape") { box.hidden = true; return; }
  if (!box.hidden && n && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) {
    ev.preventDefault();
    gdrop.on = (gdrop.on + (ev.key === "ArrowDown" ? 1 : -1) + n) % n;
    box.querySelectorAll(".gi").forEach((b, i) => b.classList.toggle("on", i === gdrop.on));
    box.querySelector(".gi.on")?.scrollIntoView({ block: "nearest" });
  }
  if (ev.key === "Enter") {
    if (gdrop.on >= 0) { ev.preventDefault(); gPick(gdrop.on); return; }
    // No name picked: search the stories, as before.
    if (!["feed", "investors", "directory", "gift"].includes(state.tab) && $("gq").value.trim()) {
      $("q").value = $("gq").value; box.hidden = true; setTab("feed"); render();
    }
  }
});
$("gdrop").addEventListener("mousedown", (ev) => { const b = ev.target.closest(".gi"); if (b) { ev.preventDefault(); gPick(+b.dataset.i); } });
document.addEventListener("click", (ev) => { if (!ev.target.closest(".htools")) $("gdrop").hidden = true; });
new MutationObserver(() => $("gq").setAttribute("aria-expanded", String(!$("gdrop").hidden))).observe($("gdrop"), { attributes: true, attributeFilter: ["hidden"] });
// Keyboard: Esc closes the search list and the phone section sheet; arrow keys move along the section menus.
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") { if (!$("gdrop").hidden) { $("gdrop").hidden = true; $("gq").focus(); } if (gnav.open) { gnav.open = null; drawGnav(); } }
  const list = ev.target.closest?.("nav.tabs, #subtabs, #gnav");
  if (!list || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"].includes(ev.key)) return;
  const bs = [...list.querySelectorAll("button:not([hidden])")], i = bs.indexOf(ev.target);
  if (i < 0) return;
  ev.preventDefault();
  const j = ev.key === "Home" ? 0 : ev.key === "End" ? bs.length - 1 : (i + (/Down|Right/.test(ev.key) ? 1 : -1) + bs.length) % bs.length;
  bs[j].focus();
});

// ---------- Cross-links: one firm, every screen ----------
// Finds the profile for any name the site shows (a story party, an FPI, an exchange client, an RBI outbound
// investor). Exact match first; otherwise the longest known firm whose name starts this one, so
// "Goldman Sachs (Singapore) Pte" finds "Goldman Sachs". Short keys are skipped to avoid false links.
function firmFor(name) {
  if (!name || !state.events?.length) return null;
  try { ensureNet(); } catch { return null; }
  const k = invKey(String(name).trim());
  if (net.g.nodes.has(k)) return net.g.nodes.get(k);
  if (net.prefixFor !== net.g) { net.prefixFor = net.g; net.prefix = [...net.g.nodes.values()].filter((n) => n.key.length >= 6).sort((a, b) => b.key.length - a.key.length); }
  return net.prefix.find((n) => k.startsWith(n.key + " ")) || null;
}
const coLink = (name, label = name) => window.ictCompany?.link(name, nameCase(label)) || firmLink(name, label);   // the company page where one exists, otherwise the firm profile
const firmLink = (name, label = name) => { const n = firmFor(name); return n ? `<a class="flink" href="#firm/${encodeURIComponent(n.key)}">${esc(nameCase(label))}</a>` : esc(nameCase(label)); };

// The rest of the site's data about one firm, added under its profile: FPI registrations, GIFT City licences,
// exchange deals and RBI outbound investments. Every row is matched back through firmFor, so a loose search
// never attaches another firm's records.
async function firmXrefs(n) {
  const el = $("firm-x"), key = n.key, like = encodeURIComponent(`*${term(n.name)}*`);
  const [fpis, gift, outb, deals] = await Promise.all([
    api(`fpi_registry?select=name,reg_no,country,category,status&name=ilike.${like}&order=name&limit=60`).catch(() => []),
    api(`ifsca_entities?select=name,category,sub_category,reg_no,reg_date&name=ilike.${like}&limit=40`).catch(() => []),
    api(`odi_deals?select=month,indian_party,jv_name,jv_type,country,activity,total,source_url&indian_party=ilike.${like}&order=month.desc,total.desc&limit=60`).catch(() => []),
    dealsAll(),
  ]);
  if ($("firm-x") !== el || net.firm !== key) return; // the user has moved on
  const mine = (x) => firmFor(x)?.key === key;
  const F = fpis.filter((r) => mine(r.name)), G = gift.filter((r) => mine(r.name)), O = outb.filter((r) => mine(r.indian_party)), D = deals.filter((r) => mine(r.clientName));
  const out = [];
  if (F.length) out.push(eSec(`FPI registrations · ${F.length}`, "Entities registered with SEBI as foreign portfolio investors, from NSDL's register.",
    mkTable(["Entity", "Registration", "Country", "Category", "Status"], F.slice(0, 25).map((r) => [r.name, r.reg_no, r.country ? countryName(r.country) : "–", r.category ? `Cat ${r.category}` : "–", r.status || "Registered"]), 5)));
  if (G.length) out.push(eSec(`GIFT City · ${G.length}`, "Entities licensed by IFSCA at GIFT IFSC.",
    mkTable(["Entity", "Type", "Registration", "Since"], G.slice(0, 25).map((r) => [r.name, r.sub_category || r.category || "–", r.reg_no || "–", r.reg_date ? toDMY(r.reg_date) : "–"]), 4)));
  if (D.length) out.push(eDeals(D));
  if (O.length) out.push(eSec(`Overseas investments · ${O.length}`, "Commitments to joint ventures and subsidiaries abroad, from RBI's monthly ODI data, in the currency you chose.",
    mkTable(["Month", "Overseas entity", "JV / WOS", "Country", "Activity", "Total"], O.slice(0, 25).map((r) => [monLabel(r.month), titleCase(r.jv_name), r.jv_type || "–", countryName(r.country), titleCase(r.activity), fmtUsd(+r.total)]), 5)));
  el.innerHTML = out.join("") || `<p class="note">Not found in the FPI register, the GIFT City list, exchange deals or RBI's outbound data under this name. These are matched by name, so an entity filed under a different name won't show.</p>`;
}

// Home: the latest month of Indian companies investing abroad.
async function loadOvOdi() {
  const box = $("ov-odi");
  try {
    const months = await api("odi_monthly?select=*&order=month.desc&limit=2");
    if (!months.length) { box.innerHTML = `<div class="sub">No RBI outbound data yet.</div>`; return; }
    const [m, prev] = months; odi.ovMonth = m; odi.ovPrev = prev; try { renderKpi4(); } catch {}
    const top = await api(`odi_deals?select=indian_party,jv_name,country,total&month=eq.${m.month}&is_individual=eq.false&order=total.desc&limit=4`);
    const chg = prev?.total ? Math.round((m.total / prev.total - 1) * 100) : null;
    box.innerHTML = `<div class="feat"><small>${esc(monLabel(m.month))} · RBI</small><div class="t">Indian companies committed <b class="amt-tag">${fmtUsd(+m.total)}</b> abroad across ${nfmt(m.deals)} investments${chg == null ? "" : `, ${chg >= 0 ? "up" : "down"} ${Math.abs(chg)}% on ${esc(monLabel(prev.month))}`}.</div></div>` +
      top.map((r) => `<div class="ovrow"><span class="stripe" style="background:var(--outbound)"></span><div style="min-width:0"><div class="t">${firmLink(r.indian_party, titleCase(r.indian_party))}</div><div class="sub">${esc(titleCase(r.jv_name))} · ${esc(countryName(r.country))}</div></div><b class="amt-tag">${fmtUsd(+r.total)}</b></div>`).join("");
  } catch (e) { box.innerHTML = `<div class="sub">Could not load RBI outbound data: ${esc(e.message)}</div>`; }
}

// One profile page for any FPI, GIFT City entity or company: facts, stories, deals and holdings from every tab.
const xCache = {};
async function dealsAll() {
  if (!xCache.deals) {
    try { xCache.deals = (await dealRecords()).filter((r) => /^((BULK|BLOCK)_DEALS|BSE_(BULK|BLOCK))\|/.test(r.key)).map((r) => r.data); xCache.deals = mkOnce(xCache.deals, mkTrade); }
    catch { xCache.deals = []; }
  }
  return xCache.deals;
}
const eFacts = (rows) => `<table class="ekv"><tbody>${rows.filter(([, v]) => v).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v.h !== undefined ? v.h : esc(v)}</td></tr>`).join("")}</tbody></table>`;
const eSec = (title, note, body) => `<h2 class="fsec">${esc(title)}</h2>${note ? `<p class="note">${esc(note)}</p>` : ""}${body}`;
function eStories(name) {
  const n = gNorm(name);
  if (n.length < 4) return "";
  const list = (state.events || []).filter((e) => gNorm(`${e.investor} ${e.target} ${e.title}`).includes(n)).slice(0, 12);
  if (!list.length) return "";
  return eSec("Stories", "From the Feed, newest first.", `<div class="ftable-wrap"><table class="ftable"><tbody>${list.map((e) =>
    `<tr><td><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a></td><td class="num">${esc(TYPES[typeOf(e)] || "")}</td><td class="num">${esc((e.published_at || e.fetched_at || "").slice(0, 10))}</td></tr>`).join("")}</tbody></table></div>`);
}
const eDeals = (rows) => rows.length ? eSec("Bulk and block deals", "From NSE, latest day files.", mkTable(["Date", "Investor", "Company", "Side", "Quantity", "Avg price", "Value"],
  rows.slice(0, 20).map((r) => [r.date, r.clientName || "–", r.name || r.symbol || "–", r.buySell || "–", mkFmt(r.qty), mkFmt(r.watp, 2), mkUsd(mkNum(r.qty) * mkNum(r.watp) / 1e7)]), 3)) : "";
const eHeld = (rows, who) => rows.length ? eSec(who === "holder" ? "Holdings in listed companies" : "Holders", "From shareholding-pattern filings.", mkTable(who === "holder" ? ["Company", "Category", "Stake (%)", "As of"] : ["Holder", "Category", "Stake (%)", "As of"],
  rows.slice(0, 30).map((h) => [who === "holder" ? `${h.company}${h.symbol ? ` (${h.symbol})` : ""}` : h.holder, h.category || "–", mkFmt(h.pct, 2), h.period_end || "–"]), 2)) : "";

async function openEntity(kind, ref) {
  if (state.tab !== "entity") state.prevTab = state.tab;
  setTab("entity");
  track("open", "entity", `${ref.name} (${kind})`);
  const box = $("entity-body");
  box.innerHTML = `<div class="skl" aria-busy="true"><i></i><i></i><i></i></div>`;
  try {
    const name = ref.name, n = gNorm(name);
    const deals = await dealsAll(), X = await loadExtra();
    const prof = state.profiles?.get(invKey(name));
    let head = "", facts = [], extra = "";
    if (kind === "fpi") {
      head = "Foreign portfolio investor";
      facts = [["Registration number", ref.reg_no], ["Country", ref.country ? countryName(ref.country) : ""], ["Category", ref.category ? `Category ${ref.category}${ref.sub_category ? ` · ${ref.sub_category}` : ""}` : ""],
        ["Status", ref.status], ["Registered", ref.registered_on], ["Valid until", ref.valid_upto]];
      const gift = await api(`ifsca_entities?select=name,category,sub_category,reg_date&name=eq.${encodeURIComponent(gClean(name))}&limit=1`).catch(() => []);
      if (gift[0]) facts.push(["Also in GIFT City", `${gift[0].sub_category || gift[0].category}${gift[0].reg_date ? `, registered ${gift[0].reg_date}` : ""}`]);
    } else if (kind === "gift") {
      head = "GIFT City entity";
      facts = [["Category", ref.category], ["Type", ref.sub_category], ["Registration number", ref.reg_no], ["Registered", ref.reg_date], ["Address", ref.address],
        ["Website", /^https?:\/\//i.test(ref.website || "") ? { h: `<a href="${safeUrl(ref.website)}" target="_blank" rel="noopener">${esc(ref.website)}</a>` } : ""]];
    } else {
      head = "Company";
      facts = [["Listed symbol", (state.holdings || []).find((h) => gNorm(h.company) === n)?.symbol]];
    }
    if (prof) facts.push(["About", prof.summary || prof.description || prof.site_description], ["Website", prof.website && /^https?:\/\//i.test(prof.website) ? { h: `<a href="${safeUrl(prof.website)}" target="_blank" rel="noopener">${esc(prof.website)}</a>` } : ""]);
    const myDeals = kind === "company" ? deals.filter((r) => gNorm(r.name) === n || gNorm(r.symbol) === n) : deals.filter((r) => gNorm(r.clientName) === n);
    const held = kind === "company" ? (state.holdings || []).filter((h) => gNorm(h.company) === n) : (state.holdings || []).filter((h) => gNorm(h.holder) === n);
    box.innerHTML = `<button class="reset" id="ent-back" type="button">← Back</button>
      <div class="pf-head"><div class="pf-av" aria-hidden="true">${esc(name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?")}</div>
        <div class="pf-title"><h2>${esc(name)}</h2><div class="pf-chips"><span class="pf-chip">${esc(head)}</span>${held.length ? `<span class="pf-chip">${held.length} holding${held.length === 1 ? "" : "s"} on file</span>` : ""}${myDeals.length ? `<span class="pf-chip">${myDeals.length} exchange deal${myDeals.length === 1 ? "" : "s"}</span>` : ""}</div></div></div>
      <div id="mb"></div>${eFacts(facts) || ""}${(() => { try { ensureNet(); return net.g.nodes.has(invKey(name)) ? egoCard("ego-map-e") : ""; } catch { return ""; } })()}${eStories(name)}${eDeals(myDeals)}${eHeld(held, kind === "company" ? "company" : "holder")}${extra}${xtProfile(X, name, kind)}`;
    regroup(box, { mode: "acc", open: ["Stories", "Holdings in listed companies", "Holders"] });   // each section opens on request
    if ($("ego-map-e")) egoMap(invKey(name), $("ego-map-e"));
    part("/part-brief.js", () => mbMount(invKey(name), name, kind));
    $("ent-back").onclick = () => setTab(state.prevTab || "overview");
    $("ptitle").textContent = name;
  } catch (e) { box.innerHTML = `<div class="empty">Could not load this profile: ${esc(e.message)}</div>`; }
}

// ---------- Phone navigation: four buttons; the merged ones open a sheet of views ----------
// Wide screens keep the full tab row (the CSS hides it only below 700px).
var gnav = { open: null };
// Six sections, each answering one question a reader brings. "also" lists pages a section owns (they highlight it) without
// showing them as sub-tabs. Tab ids are unchanged, so old links still open the right view (OLD_TABS).
// The phone bar has six slots about 60px wide, so it uses one-word labels; the top bar on a laptop keeps the full names.
const GSHORT = { home: "Pulse", money: "Flows", policy: "Rules" };
const GNAV = [
  { id: "home", label: "Market Pulse", icon: "overview", views: [["overview", "Market Pulse", "What happened today, in a few lines"], ["a:brief", "Weekly Brief", "One page you can copy or print", { act: "brief" }]] },
  { id: "money", label: "Capital Flows", icon: "flows", views: [["flows", "Inbound Capital", "Are foreign funds buying or selling?"], ["markets", "Exchange Activity & Limits", "Exchange flows, FPI limits and holdings"], ["sector", "Sector Pages", "FPI holdings and buying, by sector"], ["country", "Country Pages", "Money in and money out, one country at a time"], ["odi", "Outbound Investment", "Indian companies investing overseas"]] },
  { id: "deals", label: "Deals", icon: "feed", views: [["feed", "Deal Tracker", "Every investment, sale and new fund"], ["filings", "Bulk Deals & Filings", "Big trades, approvals and SEBI filings"]] },
  { id: "who", label: "Investors", icon: "investors", views: [["investors", "Investors", "Who they are, what they bought and sold, who they invest with"], ["directory", "FPI Register", "Foreign funds allowed to invest in Indian markets"]], also: ["firm", "entity"] },
  { id: "policy", label: "Regulation", icon: "regulation", views: [["regulation", "Regulatory Updates", "The rules for foreign money, in plain English"], ["a:rules", "Rulebook", "FPI, FDI and FVCI rules in plain English", { href: "/rules" }]] },
  { id: "gift", label: "GIFT City", icon: "gift", views: [["gift", "GIFT City (IFSC)", "Fund managers, banks and insurers in GIFT City"]] },
  { id: "tools", label: "Owner", icon: "health", views: [] },
];
// The owner menu has no public pages (About and Disclaimer are in the footer), so it is hidden from everyone else.
const gnavShown = () => GNAV.filter((g) => gnavViews(g).length);
const gnavOwner = (t) => GNAV.find((g) => gnavViews(g).some((v) => v[0] === t) || (g.also || []).includes(t));
function gnavViews(g) {
  const v = g.views.slice();
  if (g.id === "tools") {
    // Owner pages (source runs, shareholding uploader, users) show only to the owner or an admin; the rest are public.
    if (auth.admin || load("ict-owner")) v.push(["health", "Sources and uploads", "When each source last ran, and add a shareholding pattern"]);
    if (auth.admin) v.push(["users", "Users", "Site visits, who signs in and what they open"]);
  }
  return v;
}
function drawGnav() {
  let bar = $("gnav");
  if (!bar) {
    document.body.insertAdjacentHTML("beforeend", '<div id="gscrim"></div><div id="gsheet" role="menu"></div><div class="gnav" id="gnav" role="tablist" aria-label="Sections"></div>');
    $("gscrim").onclick = () => { gnav.open = null; drawGnav(); };
    bar = $("gnav");
  }
  const cur = gnavOwner(state.tab)?.id;
  try { drawPillars(cur); } catch (e) { console.error(e); }
  bar.innerHTML = gnavShown().map((g) => {
    const svg = document.querySelector(`nav.tabs button[data-tab="${g.icon}"] svg`)?.outerHTML || "";
    const multi = gnavViews(g).length > 1;
    return `<button type="button" role="tab" data-g="${g.id}" aria-selected="${g.id === cur}" class="${g.id === cur ? "on" : ""}"${multi ? ' aria-haspopup="menu"' : ""}>${svg}${GSHORT[g.id] || g.label}${multi ? '<span class="gd"></span>' : ""}</button>`;
  }).join("");
  bar.querySelectorAll("button").forEach((b) => b.onclick = () => {
    const g = GNAV.find((x) => x.id === b.dataset.g), v = gnavViews(g);
    if (v.length === 1) { gnav.open = null; setTab(v[0][0]); toTop(); return; }
    gnav.open = gnav.open === g.id ? null : g.id; drawGnav();
  });
  const og = GNAV.find((g) => g.id === gnav.open);
  $("gsheet").innerHTML = og ? `<h4>${og.label}</h4>` + gnavViews(og).map((v) => `<button type="button" role="menuitem" data-t="${v[0]}" class="${state.tab === v[0] ? "on" : ""}">${v[1]}<small>${v[2]}</small></button>`).join("") : "";
  $("gsheet").querySelectorAll("button").forEach((b) => b.onclick = () => { gnav.open = null; navTo(b.dataset.t); });
  document.body.classList.toggle("gopen", !!og);
  // Desktop rail: one button per group (its first view), and a strip of the group's views above the section.
  const grp = GNAV.find((g) => g.id === cur);
  document.querySelectorAll("nav.tabs button[data-tab]").forEach((b) => {
    const g = gnavOwner(b.dataset.tab);
    if (!g) return;
    const lead = gnavViews(g)[0]?.[0] === b.dataset.tab;
    if (!lead) b.hidden = true;
    else { b.setAttribute("aria-selected", g === grp); b.lastChild.textContent = g.label; }
  });
  let strip = $("subtabs");
  if (!strip) { ($("qviews") || document.querySelector("section#tab-overview")).insertAdjacentHTML("beforebegin", '<div class="subtabs" id="subtabs" role="tablist" aria-label="Views"></div>'); strip = $("subtabs"); }
  const views = grp ? gnavViews(grp).filter((v) => !v[3]) : [];
  strip.hidden = views.length < 2;
  strip.innerHTML = views.map((v) => `<button type="button" role="tab" data-t="${v[0]}" aria-selected="${state.tab === v[0]}">${v[1]}</button>`).join("");
  strip.querySelectorAll("button").forEach((b) => b.onclick = () => setTab(b.dataset.t));
}
// ---------- Top navigation: five pillars with dropdowns, built from GNAV ----------
// navTo: a pillar item is a tab id, a link ("a:" items with href) or an action (the weekly brief).
function navTo(id) {
  const it = GNAV.flatMap(gnavViews).find((v) => v[0] === id);
  if (it && it[3]?.href) { location.href = it[3].href; return; }
  if (it && it[3]?.act === "brief") { $("wbrief-open")?.click(); return; }
  setTab(id); toTop();
}
var pl = { open: null, t: 0, hover: false };
function plClose(focusBtn) {
  const was = pl.open; pl.open = null;
  document.querySelectorAll("#pillars .pl-btn[aria-expanded=true]").forEach((b) => { b.setAttribute("aria-expanded", "false"); if (focusBtn) b.focus(); });
  document.querySelectorAll("#pillars .pl-menu").forEach((m) => m.hidden = true);
  return was;
}
function plOpen(id) {
  plClose(); const li = document.querySelector(`#pillars [data-p="${id}"]`); if (!li) return;
  pl.open = id; li.querySelector(".pl-btn").setAttribute("aria-expanded", "true"); li.querySelector(".pl-menu").hidden = false;
}
function drawPillars(cur) {
  const nav = $("pillars"); if (!nav) return;
  nav.innerHTML = `<a class="pl-brand" href="/" title="Home"><span class="pl-mark">ICT</span> <span class="pl-name">Capital Tracker</span></a><ul class="pl-list">` + gnavShown().map((g) => {
    const v = gnavViews(g), on = g.id === cur, multi = v.length > 1;
    if (!multi) return `<li data-p="${g.id}"><button type="button" class="pl-btn${on ? " on" : ""}" data-t="${v[0][0]}"${on ? ' aria-current="page"' : ""}>${g.label}</button></li>`;
    return `<li data-p="${g.id}"><button type="button" class="pl-btn${on ? " on" : ""}" aria-haspopup="menu" aria-expanded="false"${on ? ' aria-current="page"' : ""}>${g.label}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg></button>
      <div class="pl-menu" role="menu" aria-label="${g.label}" hidden>${v.map((x) => `<button type="button" role="menuitem" data-t="${x[0]}" class="${state.tab === x[0] ? "on" : ""}"><b>${x[1]}${x[3]?.href ? " ↗" : ""}</b><small>${x[2]}</small></button>`).join("")}</div></li>`;
  }).join("") + "</ul>";
  nav.querySelectorAll("li").forEach((li) => {
    const btn = li.querySelector(".pl-btn"), menu = li.querySelector(".pl-menu");
    if (!menu) { btn.onclick = () => { plClose(); navTo(btn.dataset.t); }; return; }
    btn.onclick = () => { if (pl.open === li.dataset.p && !pl.hover) plClose(); else { plOpen(li.dataset.p); pl.hover = false; } };
    btn.onkeydown = (e) => { if (e.key === "ArrowDown") { e.preventDefault(); plOpen(li.dataset.p); menu.querySelector("button")?.focus(); } };
    li.onmouseenter = () => { if (matchMedia("(hover:hover)").matches) { clearTimeout(pl.t); if (pl.open !== li.dataset.p) { plOpen(li.dataset.p); pl.hover = true; } } };
    li.onmouseleave = () => { if (matchMedia("(hover:hover)").matches) { clearTimeout(pl.t); pl.t = setTimeout(() => plClose(), 160); } };
    menu.querySelectorAll("button").forEach((b) => b.onclick = () => { plClose(); navTo(b.dataset.t); });
    menu.onkeydown = (e) => {
      const items = [...menu.querySelectorAll("button")], i = items.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); plClose(true); }
      else if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
      else if (e.key === "Home") { e.preventDefault(); items[0].focus(); }
      else if (e.key === "End") { e.preventDefault(); items[items.length - 1].focus(); }
      else if (e.key === "Tab") plClose();
    };
  });
}
document.addEventListener("click", (e) => { if (pl.open && !e.target.closest("#pillars")) plClose(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && pl.open) plClose(true); });
drawGnav();

// ---------- Command palette (Ctrl/Cmd + K) ----------
// Searches what the page already holds: firms named in stories, the stories themselves and the site's sections.
class CommandPalette {
  constructor() {
    document.body.insertAdjacentHTML("beforeend", `<div class="cmdk" id="cmdk" hidden><div class="cmdk-box" role="dialog" aria-modal="true" aria-label="Quick search">
      <div class="cmdk-in"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input id="cmdk-q" type="text" placeholder="Search investors, companies, rules or jargon…" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="cmdk-list"><kbd>Esc</kbd></div>
      <div class="cmdk-list" id="cmdk-list" role="listbox"></div>
      <div class="cmdk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span><kbd>Esc</kbd> close</span></div></div></div>`);
    this.el = $("cmdk"); this.q = $("cmdk-q"); this.list = $("cmdk-list"); this.items = []; this.i = 0;
    this.el.addEventListener("mousedown", (e) => { if (e.target === this.el) this.close(); });
    this.q.addEventListener("input", () => { this.term = null; this.search(); });
    this.q.addEventListener("keydown", (e) => this.key(e));
    this.list.addEventListener("mousemove", (e) => { const b = e.target.closest("[data-i]"); if (b && +b.dataset.i !== this.i) this.move(+b.dataset.i - this.i); });
    this.list.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) this.pick(+b.dataset.i); });
    document.addEventListener("keydown", (e) => {
      if (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.el.hidden ? this.open() : this.close(); }
    });
  }
  // Built on open, so it always reflects the latest stories.
  index() {
    const firms = new Map(), add = (name, kind) => {
      const n = String(name || "").trim(); if (n.length < 2 || GENERIC.test(n)) return;
      const k = n.toLowerCase(), f = firms.get(k) || { name: n, kind, n: 0 }; f.n++; firms.set(k, f);
    };
    for (const e of state.events || []) { (e.parties || []).forEach((p) => add(p.name, "Investor")); if (!e.parties?.length) add(e.investor, "Investor"); if (!window.ictCompany?.slugFor(e.target)) add(e.target, "Company"); }
    const sections = GNAV.flatMap((g) => gnavViews(g).filter((v) => !v[3]).map((v) => ({ name: v[1], sub: v[2], tab: v[0] })));
    const ev = state.events || [], when = (e) => String(e.issued_on || e.published_at || e.fetched_at || "");
    return { firms: [...firms.values()], companies: window.ictCompany ? ictCompany.list() : [], deals: ev.filter((e) => e.event_type !== "regulation").slice(0, 400),
      circulars: ev.filter((e) => e.event_type === "regulation").sort((a, b) => when(b).localeCompare(when(a))),
      terms: Object.entries(GLOSSARY).map(([term, def]) => ({ term, def })), sections };
  }
  open() { this.data = this.index(); this.term = null; this.el.hidden = false; document.body.classList.add("cmdk-on"); this.q.value = ""; this.search(); this.q.focus(); }
  close() { this.el.hidden = true; document.body.classList.remove("cmdk-on"); }
  // Fuzzy score: a plain substring wins (more at a word start); otherwise every query character must appear in
  // order, with runs of consecutive characters and word starts scoring higher.
  score(text, q) {
    if (!q) return 1;
    const t = text.toLowerCase(), at = t.indexOf(q);
    if (at >= 0) return 100 - Math.min(at, 50) + (at === 0 || t[at - 1] === " " ? 50 : 0);
    let ti = 0, s = 0, run = 0;
    for (const c of q) {
      const j = t.indexOf(c, ti); if (j < 0) return 0;
      run = j === ti ? run + 1 : 0; s += 1 + run * 2 + (j === 0 || t[j - 1] === " " ? 3 : 0); ti = j + 1;
    }
    return s;
  }
  search(keep) {
    const q = this.q.value.trim().toLowerCase(), d = this.data;
    const rank = (arr, f, n) => arr.map((x) => [x, this.score(f(x), q)]).filter(([, sc]) => sc > 0).sort((a, b) => b[1] - a[1] || (b[0].n || 0) - (a[0].n || 0)).slice(0, n).map(([x]) => x);
    const firms = rank(d.firms, (f) => f.name, q ? 6 : 5);
    const cos = q ? rank(d.companies, (c) => c.also, 5) : [];
    const deals = rank(d.deals, (e) => `${e.title} ${e.investor || ""} ${e.target || ""}`, q ? 6 : 4);
    const circ = rank(d.circulars, (e) => `${e.title} ${e.regulator || ""} ${DOC_TYPES[e.doc_type] || e.doc_type || ""} ${e.reg_doc_title || ""}`, q ? 5 : 3);
    const terms = q ? rank(d.terms, (t) => t.term, 4) : [];
    const secs = rank(d.sections, (x) => `${x.name} ${x.sub}`, q ? 4 : 9);
    this.items = [
      ...firms.map((f) => ({ group: "Firms", html: `<b>${hl(f.name, q)}</b><small>${f.kind} · ${f.n} ${f.n === 1 ? "story" : "stories"}</small>`,
        run: () => { if (f.kind === "Investor") location.hash = `#firm/${encodeURIComponent(f.name)}`; else { $("q").value = f.name; setTab("feed"); render(); } } })),
      ...cos.map((c) => ({ group: "Companies", html: `<b>${hl(c.name, q)}</b><small>${esc([c.symbol, c.deals.length ? `${c.deals.length} deal report${c.deals.length === 1 ? "" : "s"}` : "named holders"].filter(Boolean).join(" · "))}</small>`, run: () => ictCompany.open(c.slug, { push: true }) })),
      ...deals.map((e) => ({ group: "Recent deals", html: `${typePill(typeOf(e))}<b>${hl(e.title, q)}</b>${amtTag(e)}`, run: () => window.open(safeUrl(e.url), "_blank", "noopener") })),
      ...circ.map((e) => ({ group: "Rules and circulars", html: `${newPill(e)}<b>${hl(e.title, q)}</b><small>${esc([e.regulator, DOC_TYPES[e.doc_type] || e.doc_type, e.issued_on && toDMY(e.issued_on), regStatusLabel(e)].filter(Boolean).join(" · "))}</small>`, run: () => window.open(safeUrl(e.reg_doc_url || e.url), "_blank", "noopener") })),
      ...terms.map((t) => ({ group: "Jargon", keep: true, html: `<span style="display:block;min-width:0;flex:1"><b style="display:block">${hl(t.term, q)}</b><small style="display:block;max-width:none;margin-top:2px;white-space:${this.term === t.term ? "normal" : "nowrap"}">${esc(this.term === t.term ? t.def : t.def.slice(0, 90) + (t.def.length > 90 ? "…" : ""))}</small></span>`, run: () => { this.term = this.term === t.term ? null : t.term; this.search(this.i); } })),
      ...secs.map((x) => ({ group: "Sections", html: `<b>${hl(x.name, q)}</b><small>${esc(x.sub)}</small>`, run: () => { setTab(x.tab); toTop(); } })),
      // Registered FPIs and GIFT City firms, from the database; they arrive a moment after the local matches.
      ...(this.remoteQ === q ? this.remote : []).map((x) => ({ group: x.g, html: `<b>${hl(x.t, q)}</b><small>${esc(x.sub)}</small>`, run: x.go })),
    ];
    clearTimeout(this.timer);
    if (q.length >= 3 && this.remoteQ !== q) this.timer = setTimeout(async () => { const r = await gRemote(q); if (this.q.value.trim().toLowerCase() !== q) return; this.remoteQ = q; this.remote = r; this.search(this.i); }, 250);
    let last = "";
    this.list.innerHTML = this.items.map((it, i) => `${it.group !== last ? `<div class="cmdk-g">${(last = it.group)}</div>` : ""}<div class="cmdk-it" role="option" data-i="${i}" id="cmdk-${i}">${it.html}</div>`).join("")
      || `<div class="cmdk-none">No matches. Try an investor, a company, a regulator or a term like FPI. The header search also looks through every registered FPI.</div>`;
    this.i = keep != null ? Math.min(keep, Math.max(0, this.items.length - 1)) : 0; this.move(0);
  }
  move(d) {
    if (!this.items.length) return;
    this.i = (this.i + d + this.items.length) % this.items.length;
    this.list.querySelectorAll(".cmdk-it").forEach((x) => x.setAttribute("aria-selected", +x.dataset.i === this.i));
    const cur = $(`cmdk-${this.i}`); cur?.scrollIntoView({ block: "nearest" }); this.q.setAttribute("aria-activedescendant", cur?.id || "");
  }
  key(e) {
    if (e.key === "ArrowDown") { e.preventDefault(); this.move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); this.move(-1); }
    else if (e.key === "Enter") { e.preventDefault(); this.pick(this.i); }
    else if (e.key === "Escape") { e.preventDefault(); this.close(); }
  }
  pick(i) { const it = this.items[i]; if (!it) return; if (it.keep) { it.run(); return; } this.close(); it.run(); }
}
// Wraps the matched part of a name in <mark>; text is escaped first.
function hl(text, q) {
  const t = esc(text); if (!q) return t;
  const i = String(text).toLowerCase().indexOf(q);
  return i < 0 ? t : `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`;
}
// ---------- Phone section sheet: drag to dismiss ----------
// The sheet follows the thumb 1:1 from where it was grabbed. On release, the gesture's velocity is projected
// forward (Apple's scroll-deceleration formula); if the projected point is past a third of the sheet, it closes,
// otherwise it springs back, with a little bounce because the thumb carried momentum.
(function sheetDrag() {
  const sheet = $("gsheet");
  if (!sheet) return;
  let start = null, hist = [];
  const project = (v, d = 0.998) => (v / 1000) * d / (1 - d);
  sheet.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || e.target.closest("button") && sheet.scrollHeight > sheet.clientHeight) return;
    start = { y: e.clientY, id: e.pointerId }; hist = [[e.timeStamp, 0]];
  });
  sheet.addEventListener("pointermove", (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dy = e.clientY - start.y;
    // A 6px threshold keeps taps on the list items working as taps.
    if (!sheet.classList.contains("dragging")) { if (Math.abs(dy) < 6) return; sheet.classList.add("dragging"); try { sheet.setPointerCapture(e.pointerId); } catch {} }
    // Pulling up past the resting point resists progressively instead of stopping hard.
    const y = dy > 0 ? dy : -(-dy * 120 * 0.55) / (120 + 0.55 * -dy);
    sheet.style.setProperty("--drag", `${y}px`);
    hist.push([e.timeStamp, dy]); if (hist.length > 5) hist.shift();
  });
  const end = (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dragging = sheet.classList.contains("dragging");
    start = null;
    if (!dragging) return;
    const [[t0, y0], [t1, y1]] = [hist[0], hist[hist.length - 1]];
    const v = t1 > t0 ? (y1 - y0) / (t1 - t0) * 1000 : 0; // px per second
    const cur = parseFloat(sheet.style.getPropertyValue("--drag")) || 0;
    sheet.classList.remove("dragging");
    sheet.classList.toggle("fling", Math.abs(v) > 300);
    if (cur + project(v) > sheet.offsetHeight / 3) { gnav.open = null; drawGnav(); }
    sheet.style.setProperty("--drag", "0px");
    setTimeout(() => sheet.classList.remove("fling"), 500);
  };
  sheet.addEventListener("pointerup", end);
  sheet.addEventListener("pointercancel", end);
})();

const cmdk = new CommandPalette();
$("cmdk-open").onclick = () => cmdk.open();

// ---------- FPI net investment over the years: NSDL's annual (since 1992-93) and quarterly reports, from feed_records ----------
const fh = { view: "fy", data: null };
async function renderFpiHistory() {
  const box = $("fhist");
  if (!box) return;
  if (!fh.data) {
    try {
      const rows = await api("feed_records?select=key,data&dataset=eq.nsdl&key=in.(fpi_investment_financial_year,fpi_quarterly_net_investment)");
      fh.data = Object.fromEntries(rows.map((r) => [r.key, r.data]));
    } catch { fh.data = {}; }
  }
  const pick = (r, re) => Object.entries(r).filter(([k]) => re.test(k)).reduce((a, [, v]) => a + (typeof v === "number" ? v : 0), 0);
  const mk = (label, r, tot, eq, debt, partial) => ({ label, total: tot(r), eq: eq(r), debt: debt(r), partial });
  let pts = [], note = "";
  if (fh.view === "fy") {
    const rows = ((fh.data.fpi_investment_financial_year || [])[0]?.rows || []).filter((r) => /^\d{4}-\d{2}/.test(String(r["Financial Year"])));
    pts = rows.map((r) => mk(String(r["Financial Year"]).replace(/\s*\*+/, ""), r, (x) => pick(x, /Total for the FY$/), (x) => pick(x, /INR crores_Equity$/i), (x) => pick(x, /_Debt_/), /\*/.test(r["Financial Year"])));
    note = "Financial years run April to March. The lighter bar, marked 'so far', is the year in progress. Debt is the sum of the general, VRR and FAR routes.";
  } else {
    const q = fh.data.fpi_quarterly_net_investment || {};
    Object.keys(q).sort().forEach((y) => (q[y][0] || []).filter((r) => /^quarter/i.test(r.Quarter)).forEach((r) => {
      const n = /Quarter\s*(\d)/i.exec(r.Quarter)?.[1];
      pts.push(mk(`Q${n} ${y.slice(2)}`, r, (x) => pick(x, /INR Crores_Total$/i), (x) => pick(x, /INR Crores_Equity$/i), (x) => pick(x, /_Debt_/), false));
    }));
    note = "Calendar-year quarters (Q1 is January to March). Earlier years are not in the data loaded so far.";
  }
  $("fhist-note").textContent = note;
  if (!pts.length) { box.innerHTML = `<div class="empty">No history loaded yet. It fills when the daily data job runs.</div>`; $("fhist-tiles").innerHTML = ""; return; }
  box.dataset.title = "FPI net investment over the years";
  const cum = (fh.data.fpi_investment_financial_year?.[0]?.rows || []).filter((r) => /^\d{4}-\d{2}/.test(String(r["Financial Year"]))).map((r) => pick(r, /Cumulative total/i)).pop();
  const best = pts.reduce((a, p) => p.total > a.total ? p : a), worst = pts.reduce((a, p) => p.total < a.total ? p : a), last = pts[pts.length - 1];
  const signed = (cr) => `${cr < 0 ? "−" : "+"}${bothH(Math.abs(cr))}`;
  $("fhist-tiles").innerHTML = [
    fh.view === "fy" && cum != null && tile("Net FPI investment since 1992-93", bothH(cum), "Cumulative, all segments", 0),
    tile(`Latest: ${esc(last.label)}${last.partial ? " (so far)" : ""}`, signed(last.total), `Equity ${signed(last.eq)}${pts.length > 1 ? ` · ${fmtPct(pctChg(last.total, pts[pts.length - 2].total))} on previous` : ""}`, Math.sign(last.total)),
    tile("Strongest inflow", signed(best.total), esc(best.label), 1),
    tile("Largest outflow", signed(worst.total), esc(worst.label), -1),
  ].filter(Boolean).join("");
  barChart(box, pts.map((p) => ({ ...p, v: usdMOf(p.total) })), {
    height: 230, axis: usdAxis, line: cumLine(), label: (p) => fh.view === "fy" ? p.label.slice(2) : p.label,
    tip: (p) => `<b>${esc(p.label)}${p.partial ? " (so far)" : ""}</b><div class="row"><span>All segments</span><span>${signed(p.total)}</span></div><div class="row"><span>Equity</span><span>${signed(p.eq)}</span></div><div class="row"><span>Debt</span><span>${signed(p.debt)}</span></div>`,
  });
}
document.querySelectorAll("#fhseg button").forEach((b) => b.onclick = () => {
  fh.view = b.dataset.v;
  document.querySelectorAll("#fhseg button").forEach((x) => x.setAttribute("aria-pressed", x === b));
  renderFpiHistory();
});

// The extra feed records (about 250 KB) wait until the first stories are drawn, so they do not compete with them for the connection.
const xtOnce = () => xtOnce.p ||= xtInit();
// Deep links (?tab=markets, #firm/...) run last, once every part of the page code above has been defined.
applyUrl();
route();
