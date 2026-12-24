/* Company pages (/companies/<slug>): one Indian company, the foreign deals reported in it and the foreign holders named in its filing.
   Read with the main page, because every company link asks it whether a page exists. The page itself opens in the investor tear sheet's
   frame (investor-profile.js, tearsheet.css). Names are grouped by NSE symbol first, then by the same name once legal words are dropped.
   Any other pair is merged only when it is listed below or confirmed in entity_alias: two pages for one company is a smaller mistake than one page for two. */
var ictCompany = (function () {
  // symbol | full name (blank = the name in its shareholding filing) | other names used in exchange files and the news, checked by hand on 23 Dec 2026
  const LISTED = `360ONE|360 ONE WAM|IIFL Wealth
ABH|ABH Healthcare
ACEVECTOR|AceVector
ADANIPORTS||Adani Port & Sez
ADD|Alps Digital Devices
ADVENZYMES||Advanced Enzyme Tech
AHIMSA|Ahimsa Industries
ABLBL||Aditya Birla Lifes Bran
ALPEXSOLAR|Alpex Solar
AMCL|ANB Metal Cast
AMRUTANJAN||Amrutajan Health
ANONDITA|Anondita Medicare
ANZEN|Anzen India Energy Yield Plus Trust|Anzen Ind Ene Yld Plu Tru
AONESTEELS|A-One Steels India
APOLLOHOSP||Apollo Hospitals
APTUS||Aptus Value Hsg Fin I
ARCIIL|ARC Insulation & Insulators|ARC Insulation & Insu
ARCIL||Asset Reconstruc Co (I)|Arcil
ASIANPAINT|Asian Paints
ASIANTILES|Asian Granito India
ASTERDM||Aster DM
ATCENERGY|ATC Energies System
ATOMBERG|Atomberg Technologies|Atomberg
AWL|AWL Agri Business|Adani Wilmar
AWHCL||Antony Waste Hdg Cell
BAJAJ-AUTO|Bajaj Auto
BAJAJFINSV|Bajaj Finserv
BAJAJHLDNG|Bajaj Holdings & Investment|Bajaj Holdings & Invs
BAJFINANCE|Bajaj Finance
BALKRISIND||Balkrishna Ind
BANSALWIRE|Bansal Wire Industries
BASF|BASF India
BAYERCROP|Bayer CropScience
BHEL|Bharat Heavy Electricals|Bharat Heavy Elect
BIOPOL|Biopol Chemicals
BLACKBUCK||Zinka Logistics Sol
BLUESTONE||BlueStone|BlueStone Jewellery
BRACEPORT|Brace Port Logistics
BRITANNIA||Britannia Ind
BSE|BSE
BSOFT|Birlasoft
CAMS||Cams
CESC|CESC
CGCL||Money Matters F S
CHOLAFIN||Cholamandalam In & Fin Co
CIGNITITEC|Cigniti Technologies
CKKRETAIL|C K K Retail Mart
CLASSICEIL|Classic Electrodes (India)|Classic Electrode (Ind)
CLEANMAX||Clean Max Enviro En Sol|Clean Max Enviro Energy
COROMANDEL||Coromandel Internl
CROMPTON||Crompt Grea Con Elec
CUBEINVIT|Cube Highways Trust
DABUR|Dabur India
DCI||DC Infotech and Comun
DHANI|Dhani Services
DIXON|Dixon Technologies (India)|Dixon Techno (India)
DRREDDY|Dr. Reddy's Laboratories|Dr. Reddys Lab
DUGLOBAL|DUDigital Global
EDELWEISS||Edelweiss Fin Serv
EICHERMOT|Eicher Motors
ELECTCAST||Electrosteel Cast
ELITECON|Elitecon International
EMBASSY|Embassy Office Parks REIT
ENCOMPAS|Encompass Design India
ENVIRO|Envirotech Systems
EPL|EPL
ETERNAL||Zomato
FEDDERSHOL|Fedders Holding
FIBE||Fibe
FIRSTCRY||FirstCry
FIVESTAR||Five-Star Bus Fin
FUSIONCX|Fusion CX
FWSTC|Flywings Simulator Training Centre|Flywings Simulat T C
GAIL|GAIL (India)
GANGAFORGE|Ganga Forging
GATECH|GACM Technologies
GENUSPOWER||Genus Power Infrastru
GKSL||Gujarat Kidney N Sup Sp
GREENASIA|Green Asia Impex
GROWW||Billionbrains Garage Vn|Groww
GTECJAINX|G-TEC Jainx Education
GUJVICTORY||Gujarat Victory Forging
HAPPSTMNDS|Happiest Minds Technologies|Happiest Minds Techno
HAPPYFORGE|Happy Forgings
HDFCAMC||HDFC AMC|HDFC Asset Management
HDFCLIFE||HDFC Life Ins Co|HDFC Life
HDFIRE|HD Fire Protect
HOMEFIRST||Home First Fin Co Ind|Home First Finance
HTEL|Hy-Tech Engineers
HUBTOWN||Ackruti City
ICICIAMC||ICICI Prudential AMC
ICICIPRULI|ICICI Life Insurance|ICICI Prudential Life Insurance
ICICIGI||ICICI Lombard GIC
IGIL||Intl Gemological Inst
IIFLCAPS||IIFL Capital
IKS||Inventurus Knowledge So
INDIGRID|IndiGrid Infrastructure Trust|India Grid Trust|IndiGrid
INDIGO||Inter-Globe Aviation|IndiGo
INVICTA|Invicta Diagnostic
IOLCP||IOL Chemicals
ITC|ITC
ITCHOTELS|ITC Hotels
JAMNAAUTO||Jamna Auto Ind
JIOFIN|Jio Financial Services|Jio Fin Services
KALYANKJIL||Kalyan Jewellers
KAYNES|Kaynes Technology India|Kaynes Technology Ind
KEC|KEC International
KEI|KEI Industries
KIMS||Krishna Inst of Med Sci
LENSKART||Lenskart
LOTUSDEV||Sri Lotus Devlprs N Rty
LTIM|LTIMindtree
M&M||Mah & Mah
MANAKCOAT||Man Coat Metal & Ind
MARUSHIKA|Marushika Technology
MARUTI||Maruti Suzuki
MAXHEALTH||Max Healthcare Ins|Max Healthcare
MEDANTA||Medanta
MEDIASSIST||Medi Assist Health Ser
METROPOLIS|Metropolis Healthcare
MINDSPACE|Mindspace Business Parks REIT|Mindspace Business P REIT
MOTILALOFS|Motilal Oswal Financial Services|Motilal Oswal Financial S
MYMUDRA|My Mudra Fincorp
NHIT|National Highways Infra Trust|National Highw Infra Trus|NHAI InvIT
NIKITA|Nikita Greentech Recycling|Nikita Grentec Recycl
NIMBSPROJ|Nimbus Projects
NIVABUPA||Niva Bupa Health Insurance
NRBBEARING||NRB Bearings
NUVAMA||Nuvama Wealth Manage|Nuvama Wealth
NXST|Nexus Select Trust
OLAELEC|Ola Electric Mobility|Ola Electric
PARSVNATH|Parsvnath Developers
PAYTM||Paytm
PIIND|PI Industries
PNBHOUSING||PNB Housing Fin
POLICYBZR||Policybazaar
RADIANTCMS|Radiant Cash Management Services|Radiant Cash Mgmt Ser
RADIOWALLA|Radiowalla Network
RATNAVEER||Ratnaveer Precision Eng
RCDL|Rajgor Castor Derivatives|Rajgor Castor Derivati
RELIANCE|Reliance Industries
RRKABEL|RR Kabel
RSYSTEMS||R Systems
SAGILITY||Sagility India
SAMMAANCAP||Indiabulls Housing Finance
SANOFI||Aventis Pharma
SBICARD||SBI Cards
SBIN|State Bank of India
SESHAPAPER||Seshasaye Pap & Boards
SFABTECH|Shreyas Fabtech
SHADOWFAX||Shadowfax
SHAILY||Shaily Eng Plastics
SHK||SH Kelkar
SHANTIGEAR||Shanthi Gears
SOLARA||Solara Active Pha Sci
SONACOMS||Sona Comstar
STARHEALTH||Star Health|Star Health Insurance
TAC|TAC Infosec
TANLA|Tanla Platforms
TATACAP|Tata Capital
TEMPSENS|Tempsens Instruments (India)|Tempsens Inst (India)
THELEELA||Schloss Bangalore|Leela Hotels
THOMASCOTT|Thomas Scott (India)
THYROCARE|Thyrocare Technologies|Thyrocare Tech
VALUE360|Value 360 Communications|Value 360 Communication
WATRANA|Watrana Rentals
WEWORK||WeWork India
WINDLAS|Windlas Biotech
YATHARTH||Yatharth Hospital|Yatharth Hospitals
YOGIRAJ|Yogiraj Powertech
ZETWERK||Zetwerk Manufacturing B|Zetwerk
ZFCVINDIA||ZF Com Ve Ctr Sys Ind`.split("\n").map((l) => l.split("|"));
  // Unlisted: the name to use | the same company's other names.
  const UNLISTED = `Acko Technology & Services|Acko Tech
Altius Telecom Infrastructure Trust|Altius InvIT
BookMyShow|Big Tree Entertainment
Cloudnine Hospitals|Cloudnine|Kids Clinic India
Haldiram's|Haldiram
Indira IVF|Indira IVF Hospital
JSW MG Motor India|MG Motor India
Bangalore International Airport|Bengaluru International Airport
Namma Yatri|Moving Tech Innovations
Nxtra Data|Nxtra
Oyo|Prism
Tessolve Semiconductor|Tessolve
Tynor Orthotics|Tynor`.split("\n").map((l) => l.split("|"));
  // A deal's target is not always a company ("India operations", "Two Indian hospital chains", "UPL agritech arm"). Those get no page.
  const NOT_CO = /^(india|indian|two|three|four|five|six|seven|several|unnamed|undisclosed|an?|new|premium|south india-based|south asia|pe-backed|manufacturing|display|luxury|diamond|global (business|gaming|treasury))\b|\b(operations?|projects?|platform|plants?|facilit(y|ies)|units?|assets?|portfolio|business(es)?|jvs?|ventures? with|funds?|hub|offices?|mall|land|property|warehouse|warehousing|terminal|centres?|parks? \(|subsidiar(y|ies)|arm|stakes?|investments?|sector|expansion|r&d|research|gcc|brands|institutions|firms?|compan(y|ies)|chains?|startups|stocks|franchise|infrastructure and|cloud infrastructure|parcel|servers|solar loan|invits|ncds|gift city|mixed-use|formulations|venture)\b|\bindia (manufacturing|renewables)$|\btower invit$|\bport$|, (mumbai|pune|bengaluru)$|^(mumbai|pune|hyderabad|maharashtra|gujarat|karnataka|tamil nadu|telangana|andhra pradesh|uttar pradesh|haryana) |^(highway(-| and )roop|ritz-carlton bengaluru|care hospitals and kims health|associated road carriers, calyx container terminals|delhivery; pine labs|adani data centre)$/i;
  const LEGAL = /\b(limited|ltd|lmitied|private|pvt|the)\b/g;
  const norm = (s) => String(s || "").toLowerCase().replace(/&/g, " and ").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").replace(LEGAL, " ").replace(/ (l|limi|limit)$/, "").replace(/\s+/g, " ").trim().replace(/\b([a-z0-9]) (?=[a-z0-9]\b)/g, "$1");
  const bare = (s) => String(s || "").replace(/\s+/g, " ").replace(/\s*\(formerly.*$/i, "").replace(/^the /i, "").replace(/[\s,]+(private limited|pvt\.? ltd\.?|limited|lmitied|ltd\.?|limit?|l)\s*$/i, "").trim();
  const slugify = (s) => String(s).toLowerCase().replace(/['’.]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  const at = (e) => e.published_at || e.fetched_at;
  // India's own National Pension System is in the exchange rows, but it is not foreign.
  const isDeal = (e) => !/\bnational pension system\b/i.test(e.investor || "") && (e.flow_kind || "capital") === "capital" && !e.event_types.includes("outbound") && e.event_types.some((t) => t === "entry" || t === "exit");

  // ---- every company with a deal or a named holder ----
  let idx = null, sig = "";
  function index() {
    const now = `${state.events.length}|${state.holdings.length}|${(state.coAlias || []).length}`;
    if (idx && sig === now) return idx;
    const known = new Map(), names = new Map(), pages = new Map(), slugs = new Map(), said = new Map();
    const learn = (n, id) => { const k = norm(n); if (k && !known.has(k)) known.set(k, id); };
    // The newest filing's name first: holdings arrive newest first.
    LISTED.forEach(([s, full]) => { if (full) names.set(`s:${s}`, full); });
    state.holdings.forEach((h) => { const id = h.symbol ? `s:${h.symbol}` : `n:${norm(h.company)}`; learn(h.company, id); if (!names.has(id)) names.set(id, h.company); });
    LISTED.forEach(([s, full, ...also]) => { const id = `s:${s}`; [full, ...also].forEach((n) => learn(n, id)); });
    (state.coAlias || []).forEach((a) => { const id = a.symbol ? `s:${a.symbol}` : known.get(norm(a.canonical)) || `n:${norm(a.canonical)}`; if (!names.has(id)) names.set(id, a.canonical); learn(a.canonical, id); learn(a.alias, id); });
    UNLISTED.forEach(([full, ...also]) => { const id = known.get(norm(full)) || `n:${norm(full)}`; if (!names.has(id)) names.set(id, full); [full, ...also].forEach((n) => learn(n, id)); });
    const find = (raw) => {
      const n = String(raw || "").trim(), hit = known.get(norm(n)); if (!norm(n)) return null; if (hit) return hit;
      const issue = n.replace(/\s+(ipo( anchor book)?|qip)$/i, ""), m = /^(.+?)\s*\((.+)\)$/.exec(issue), parts = m && !/^(i|india)$/i.test(m[2]) ? [m[1], m[2]] : [issue];
      for (const p of parts) if (known.has(norm(p))) return known.get(norm(p));
      if (NOT_CO.test(issue) || issue.split(/;| and /).some((p, _, a) => a.length > 1 && known.has(norm(p)))) return null;
      return norm(parts[0]) ? `n:${norm(parts[0])}` : null;
    };
    const page = (id) => pages.get(id) || pages.set(id, { id, symbol: id[0] === "s" ? id.slice(2) : "", deals: [], holds: [] }).get(id);
    state.events.forEach((e) => {
      if (!isDeal(e)) return;
      const t = e.target || (e.parties || []).find((p) => p.role === "target")?.name, id = t && find(t); if (!id) return;
      page(id).deals.push(e); const c = bare(t.replace(/\s+(ipo( anchor book)?|qip)$/i, "").replace(/\s*\((?!i\)|india\))[^)]*\)$/i, "")), m = said.get(id) || said.set(id, new Map()).get(id); m.set(c, (m.get(c) || 0) + 1);
    });
    state.holdings.forEach((h) => { if (+h.pct >= 1) page(h.symbol ? `s:${h.symbol}` : `n:${norm(h.company)}`).holds.push(h); });
    // The page address comes from the name. Two companies with one name: the listed one also carries its symbol, a second unlisted one cannot happen (same name, same page).
    // A filing's name is often all capitals: use the spelling the stories have ("PhysicsWallah") where it is the same name.
    const written = (n, p) => n !== n.toUpperCase() || !/[A-Z]{3}/.test(n) || LISTED.some((l) => l[0] === p.symbol && l[1]) ? n : [...(said.get(p.id) || new Map()).keys()].find((x) => norm(x) === norm(n) && /[a-z]/.test(x)) || nameCase(n);
    [...pages.values()].sort((a, b) => (a.id < b.id ? 1 : -1)).forEach((p) => {
      p.name = written(bare(names.get(p.id) || [...(said.get(p.id) || [])].sort((a, b) => b[1] - a[1])[0]?.[0] || p.symbol), p);
      p.aka = [...(said.get(p.id) || new Map()).keys()].filter((x) => norm(x) !== norm(p.name)).slice(0, 4);
      const s = slugify(p.name) || slugify(p.id); p.slug = slugs.has(s) ? `${s}-${slugify(p.symbol || p.id)}` : s; slugs.set(p.slug, p);
      p.deals.sort((a, b) => (at(a) < at(b) ? 1 : -1));
    });
    // Other spellings and the symbol also open the page, so an address keeps working when a company gets its symbol or a new name.
    pages.forEach((p) => { if (p.symbol && !slugs.has(slugify(p.symbol))) slugs.set(slugify(p.symbol), p); });
    pages.forEach((p) => { p.also = `${p.name} ${p.symbol}`; });
    known.forEach((id, k) => { const s = slugify(k); if (pages.has(id)) pages.get(id).also += ` ${k}`; if (pages.has(id) && !slugs.has(s)) slugs.set(s, pages.get(id)); });
    sig = now; return (idx = { pages, slugs, find });
  }
  const pageFor = (name) => { if (!name || !state.events) return null; const x = index(), id = x.find(name); return (id && x.pages.get(id)) || null; };
  const list = () => [...index().pages.values()];

  // ---- figures ----
  const isBuy = (e) => e.event_types.includes("entry"), isLoan = (e) => (e.parties || []).some((p) => p.role === "lender");
  // Only exchange-recorded trades are added up: each row is one trade that took place. News reports are never added, because the same money is
  // often reported twice (announced and then completed, or once for each investor in a round) and nothing in the text says so reliably.
  function traded(p, buy) {
    const seen = new Set(), l = p.deals.filter((e) => srcOf(e)[1] === "exch" && isBuy(e) === buy && amountCr(e)).filter((e) => { const k = `${at(e).slice(0, 10)}|${norm(e.investor).replace(/ /g, "")}|${e.amount_text || e.amount_usd_m}`; return !seen.has(k) && seen.add(k); });
    return { n: l.length, usd: l.reduce((s, e) => s + amountCr(e).usd, 0), from: l.length ? at(l[l.length - 1]) : null };
  }
  const largest = (p) => p.deals.filter((e) => FIRM.has(e.deal_stage) && !isLoan(e) && amountCr(e) && isOneDeal(e)).sort((a, b) => amountCr(b).usd - amountCr(a).usd)[0];
  // The newest filing only, each holder once. Dates in these filings are often not quarter-ends, so they are never compared.
  function holders(p) {
    const asOf = p.holds.reduce((m, h) => (h.period_end > m ? h.period_end : m), ""), seen = new Set();
    return { asOf, rows: p.holds.filter((h) => h.period_end === asOf).sort((a, b) => b.pct - a.pct).filter((h) => { const k = norm(h.holder); return !seen.has(k) && seen.add(k); }) };
  }
  const plural = (n, w) => `${nfmt(n)} ${w}${n === 1 ? "" : "s"}`;
  function lead(p, H) {
    const d = p.deals, out = [];
    if (d.length) out.push(`${plural(d.length, "report")} of foreign deals in ${p.name} since ${dmy(at(d[d.length - 1]))}, the latest on ${dmy(at(d[0]))}`);
    if (H.rows.length) out.push(`${plural(H.rows.length, "foreign holder")} of 1% or more named in ${d.length ? "its" : `${p.name}'s`} filing as of ${dmy(H.asOf)}, the largest with ${(+H.rows[0].pct).toFixed(2)}%`);
    return out.join("; ") + ".";
  }

  // ---- the page ----
  const G = (g) => `<span class="ts-g ${g.toLowerCase()}" title="${g === "A" ? "Grade A: exchange, regulator or filed document" : "Grade C: reported in the news, not confirmed by a filing"}">${g}</span>`;
  const none = (t) => `<p class="ts-none">${t}</p>`;
  function dealRow(e) {
    const a = amountCr(e), role = isLoan(e) ? "Loan" : isBuy(e) ? "Buy" : "Sale", who = (e.parties || []).filter((x) => x.role !== "target").map((x) => x.name), kind = srcOf(e);
    const by = [...new Set(who.length ? who : e.investor ? [e.investor] : [])].slice(0, 4).map((n) => { const k = invKey(n.trim()); return `<a href="/investors/${esc(ictInvestor.slugOf(k))}" data-ts="${esc(k)}">${esc(n)}</a>`; }).join(", ");
    return `<li><div class="d1"><span class="ts-role ${role === "Sale" ? "exit" : "investment"}">${role}</span><span class="dt">${dmy(at(e))}</span><span>${STAGES[e.deal_stage]?.[0] || "Stage not stated"}</span>${G(kind[1] === "news" ? "C" : "A")}<span class="amt">${a ? fmtUsd(a.usd) : "Amount not stated"}</span></div>
      <a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a><div class="src">${esc(kind[1] === "news" ? e.source_name || "News" : kind[0])}${by ? ` · ${by}` : ""}${termsOf(e).map((x) => ` · ${esc(x)}`).join("")}</div></li>`;
  }
  function limitHtml(p, L) {
    if (!p.symbol) return "";
    const head = (d) => `<section><h2>FPI limit status <small>${d ? `NSDL list of ${dmy(d)}` : ""}</small></h2>`;
    if (!L) return head() + none("NSDL's limit lists did not load. Reload to try again.") + "</section>";
    if (!L.length) return "";
    const g = (r, re) => { const k = Object.keys(r.raw || {}).find((x) => re.test(x)); return k ? r.raw[k] : ""; }, me = norm(p.name);
    const mine = L.filter((r) => norm(r.company) === me);
    if (!mine.length) return head(L[0].as_of) + none("Not found by name on NSDL's red flag list or breach list.") + "</section>";
    return head(mine[0].as_of) + mine.map((r) => { const b = r.list === "breach", row = (k, v) => v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : "";
      return `<dl class="ts-dl">${row("Status", b ? "Breach list: FPI holding is above the limit" : "Red flag list: FPI holding is close to the limit")}${row("FPI holding", g(r, /aggregate investment/) && `${g(r, /aggregate investment/)}%`)}${row("Limit", g(r, /permissible limit/) && `${g(r, /permissible limit/)}%`)}${row("Room left (shares)", g(r, /headroom/))}${row(b ? "On the list since" : "Flagged since", g(r, /date when/))}</dl>`; }).join("") + "</section>";
  }
  // Upcoming ends of share lock-ins. A date means shares can be sold, never that they will be.
  let locks = [];
  function lockHtml() {
    if (!locks.length) return "";
    return `<section><h2>Share lock-ins ending <small>dates from the prospectus dated ${dmy(locks[0].as_of)}</small></h2><dl class="ts-dl">${locks.map((r) => `<div><dt>${dmy(r.expiry_date)}</dt><dd>${esc(r.holder_group)}${r.shares ? `, ${nfmt(r.shares)} shares${r.pct_of_equity ? ` (${(+r.pct_of_equity).toFixed(2)}%)` : ""}` : ""}<br><small>${r.basis === "stated in filing" ? "Stated in the filing" : "Calculated from SEBI's rule"} · <a href="${safeUrl(r.source_url)}" target="_blank" rel="noopener">Source</a></small></dd></div>`).join("")}</dl>
      <p class="ts-none">After these dates the shares can be sold. That does not mean they will be.</p></section>`;
  }
  // Total foreign ownership by quarter, from the filing's own subtotals. Shown only when rows are held.
  let owned = [];
  const OTHER_LINES = ["fdi_pct", "fvci_pct", "foreign_swf_pct", "overseas_depositories_pct", "other_foreign_inst_pct", "foreign_companies_pct", "foreign_nationals_pct", "nri_pct"];
  function ownedHtml() {
    if (!owned.length) return "";
    const q = owned.slice(0, 8), v = (x) => x == null ? "–" : `${(+x).toFixed(2)}%`, other = (r) => { const l = OTHER_LINES.map((k) => r[k]).filter((x) => x != null); return l.length ? l.reduce((a, x) => a + +x, 0) : null; };
    const [a, b] = q, pp = b && a.fpi_pct != null && b.fpi_pct != null ? a.fpi_pct - b.fpi_pct : null;
    return `<section><h2>Foreign ownership by quarter <small>share of all shares</small></h2>${pp == null ? "" : `<p class="ts-none">Portfolio investors (FPIs) ${Math.abs(pp) < 0.005 ? "held the same share as" : `held ${Math.abs(pp).toFixed(2)} points ${pp > 0 ? "more" : "less"} than`} on ${dmy(b.quarter_end)}.</p>`}
      <table class="ts-t" data-csv="skip" data-plain><thead><tr><th>Quarter end</th><th class="n">FPIs</th><th class="n">Promoters abroad</th><th class="n">Other foreign</th></tr></thead><tbody>${q.map((r) => `<tr><td><a href="${safeUrl(r.source_url)}" target="_blank" rel="noopener">${dmy(r.quarter_end)}</a></td><td class="n">${v(r.fpi_pct)}</td><td class="n">${v(r.foreign_promoter_pct)}</td><td class="n">${v(other(r))}</td></tr>`).join("")}</tbody></table>
      <p class="ts-none" style="margin-top:10px">Source: the company's shareholding filing for each quarter (open the date). Other foreign adds up FDI, foreign companies, depositories, foreign individuals and NRIs. A dash means the filing does not state that line.</p></section>`;
  }
  let allDeals = false;
  function html(p, L, filing) {
    const H = holders(p), buy = traded(p, true), sell = traded(p, false), big = largest(p), initials = p.name.split(/[^A-Za-z0-9]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
    const kpi = (l, v, s) => `<div class="ts-k"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
    const sum = (x) => x.n ? `${plural(x.n, "bulk or block trade")} since ${dmy(x.from)}` : "No bulk or block trade held";
    const shown = allDeals ? p.deals : p.deals.slice(0, 12), cat = (c) => String(c || "").replace(/ in bse shp.*$/i, "").replace(/^Individuals Or Foreign Individuals$/i, "Individual").replace(/^Foreign$/, "Foreign holder");
    return `<article class="ts" id="ts-sheet" aria-label="Foreign money in ${esc(p.name)}">
      <header class="ts-h"><div class="ts-av" aria-hidden="true">${esc(initials)}</div><div class="ts-id"><h1 tabindex="-1">${esc(p.name)}</h1><div class="ts-badges">${p.symbol ? `<span class="ts-b reg" title="Stock exchange symbol">NSE ${esc(p.symbol)}</span>` : `<span class="ts-b off">No exchange symbol held</span>`}</div>${p.aka.length ? `<div class="ts-aka">Also reported as ${p.aka.map(esc).join(" · ")}</div>` : ""}</div>
        <div class="ts-brand"><b>Indian Capital Tracker</b><span>Company page · ${dmy(new Date().toISOString())}</span></div></header>
      <p class="ts-lead">${esc(lead(p, H))}</p>
      ${p.deals.length ? `<section class="ts-kpis" aria-label="Key figures">${buy.n + sell.n ? kpi("Exchange buying", buy.n ? fmtUsd(buy.usd) : "–", sum(buy)) + kpi("Exchange selling", sell.n ? fmtUsd(sell.usd) : "–", sum(sell)) : ""}${kpi("Largest deal", big ? fmtUsd(amountCr(big).usd) : "–", big ? `${isBuy(big) ? "Buy" : "Sale"}, ${STAGES[big.deal_stage][0].toLowerCase()}, ${dmy(at(big))}` : "No agreed or completed deal with an amount")}${kpi("Deal reports", nfmt(p.deals.length), "All stages, listed below")}</section>
      <p class="ts-none">${buy.n + sell.n ? "Exchange buying and selling add up NSE's bulk and block trades by foreign clients that we hold, and are kept apart. " : ""}News reports are not added up, because one deal is often reported more than once. An amount is the full reported size, co-investors included.</p>` : ""}
      <div class="ts-grid" style="margin-top:22px"><div class="ts-col"><section><h2>Foreign deals <small>${p.deals.length ? `newest first · latest ${dmy(at(p.deals[0]))}` : ""}</small></h2>${p.deals.length ? `<ul class="ts-d">${shown.map(dealRow).join("")}</ul>${p.deals.length > shown.length ? `<button type="button" class="ts-btn" id="co-all" style="margin-top:12px;min-height:44px">Show all ${nfmt(p.deals.length)}</button>` : ""}` : none("No foreign deal in this company is in our stories.")}</section></div>
      <div class="ts-col">${ownedHtml()}<section><h2>Named foreign holders of 1% or more <small>${H.rows.length ? `as of ${dmy(H.asOf)}` : ""}</small></h2>${H.rows.length ? `<table class="ts-t" data-csv="skip"><thead><tr><th>Holder</th><th class="n">Stake</th></tr></thead><tbody>${H.rows.map((h) => { const k = invKey(h.holder); return `<tr><td><a href="/investors/${esc(ictInvestor.slugOf(k))}" data-ts="${esc(k)}">${esc(nameCase(h.holder))}</a>${cat(h.category) ? `<div class="src">${esc(cat(h.category))}</div>` : ""}</td><td class="n">${(+h.pct).toFixed(2)}%</td></tr>`; }).join("")}</tbody></table>
        <p class="ts-none" style="margin-top:10px">Source: the company's shareholding filing at NSE${filing?.url ? ` (<a href="${safeUrl(filing.url)}" target="_blank" rel="noopener">open the file</a>${filing.on ? `, filed ${dmy(filing.on)}` : ""})` : ""}. Holders under 1% are not named, so this is not total foreign ownership.</p>` : none(state.holdFailed ? "Shareholding filings did not load. Reload to try again." : p.symbol ? "No foreign holder of 1% or more in the filings we hold. We do not hold every company's filing." : "No shareholding filing held for this company.")}</section>${lockHtml()}${limitHtml(p, L)}</div></div>
      <footer class="ts-f">Sources: ${[p.deals.length && "news and exchange deal files", p.holds.length && "shareholding-pattern filings (NSE)", p.symbol && L?.length && "NSDL limit monitor"].filter(Boolean).join(", ")}. Grade A = filed or exchange record; Grade C = news report. Companies are matched by symbol, then by name, so a deal reported under another name may be missing. Not investment advice. indiancapitaltracker.com/companies/${esc(p.slug)}</footer></article>`;
  }
  const readFrame = () => (window.ictInvestor ? Promise.resolve() : loadScript("/investor-profile.js"));
  let limits = null;
  async function open(slug, o) {
    o = o || {}; slug = String(slug).toLowerCase(); allDeals = false; locks = []; owned = [];
    if (!authAllowed("/companies/" + slug)) { ictGate("/companies/" + encodeURIComponent(slug)); return; }
    countPage("/companies/" + slug);
    try { await readFrame(); } catch (e) { const w = $("tear-wait"); if (w) w.querySelector("p").textContent = "The page did not load. Reload to try again."; throw e; }
    const f = ictInvestor.frame("Company page"), body = f.body;
    if (o.push) history.pushState({ co: slug }, "", "/companies/" + slug);
    const [, ok] = await Promise.all([f.css, f.ready()]); if (!f.live()) return;
    const fail = (h, t) => { body.innerHTML = `<div class="ts"><h1 tabindex="-1">${h}</h1>${none(t)}</div>`; body.querySelector("h1").focus({ preventScroll: true }); };
    if (!ok) return fail("This page did not load", "The data did not load. Reload to try again.");
    const get = () => index().slugs.get(slug) || null;
    let p = get(), L, filing = null, asked = "", first = true;
    if (!p && !state.eventsAll) { await f.ready(true); if (!f.live()) return; p = get(); }
    if (!p) {
      document.title = "Company not found · Indian Capital Tracker";
      return state.eventsAll && !state.holdFailed ? fail(`No company found for “${esc(slug)}”`, `It may be spelled differently, or no foreign deal or filing here names it. <a href="/">Go to the tracker</a>.`)
        : fail("This page did not load", "Part of the data did not load, so this company could not be looked up. Reload to try again.");
    }
    const draw = () => {
      if (!f.live()) return; p = get() || p; f.name(p.slug);
      body.innerHTML = html(p, L === undefined ? [] : L, filing);
      if (!state.eventsAll) body.querySelector("#ts-sheet").insertAdjacentHTML("afterbegin", none("Older stories are still loading. Deal counts may go up."));
      const all = body.querySelector("#co-all"); if (all) all.onclick = () => { allDeals = true; const n = body.querySelectorAll(".ts-d>li").length; draw(); body.querySelectorAll(".ts-d>li")[n]?.querySelector("a")?.focus(); };
      if (first) { first = false; body.querySelector("h1").focus({ preventScroll: true }); }
    };
    document.title = `${p.name}: foreign investors, holdings and deals · Indian Capital Tracker`;
    if (location.pathname !== "/companies/" + p.slug) history.replaceState(history.state, "", "/companies/" + p.slug + location.search);
    draw(); if (o.push) track("open", "company", p.name);
    part("/follow.js", () => { if (f.live() && $("ts-follow")) $("ts-follow").innerHTML = ictFollow.button("company", p.slug, p.name); });
    if (!state.eventsAll) f.ready(true).then(draw);
    // Extras: the limit lists, and the address of the filing the holders come from. The page stands without them.
    if (p.symbol) {
      limits ||= api("fpi_limits?select=list,as_of,company,raw&order=id.asc"); limits.then((r) => { L = r; draw(); }, () => { limits = null; L = null; draw(); });
      api(`lockin_calendar?select=holder_group,expiry_date,shares,pct_of_equity,basis,source_url,as_of&symbol=eq.${encodeURIComponent(p.symbol)}&expiry_date=gte.${dayStr(new Date())}&order=expiry_date.asc&limit=5`).then((r) => { if (Array.isArray(r) && r.length && f.live()) { locks = r; draw(); } }).catch(() => {});
      api(`foreign_ownership?select=quarter_end,fpi_pct,foreign_promoter_pct,${OTHER_LINES.join(",")},source_url&symbol=eq.${encodeURIComponent(p.symbol)}&order=quarter_end.desc&limit=8`).then((r) => { if (Array.isArray(r) && r.length && f.live()) { owned = r; draw(); } }).catch(() => {});
      const H = holders(p);
      if (H.asOf) api(`shareholdings?select=source_file&symbol=eq.${encodeURIComponent(p.symbol)}&period_end=eq.${H.asOf}&source_file=like.https*&order=id.desc&limit=1`).then((r) => {
        const url = r[0]?.source_file, m = /_(\d\d)(\d\d)(20\d\d)\d{6}_WEB\.xml$/.exec(url || ""); if (url) { filing = { url, on: m && `${m[3]}-${m[2]}-${m[1]}` }; draw(); }   // NSE puts the filing time in the file's name
      }).catch(() => {});
    }
  }
  const slugFor = (name) => pageFor(name)?.slug || null;
  const link = (name, label) => { const s = slugFor(name); return s ? `<a class="flink" href="/companies/${esc(s)}" data-co="${esc(s)}">${esc(label)}</a>` : null; };
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[data-co]"); if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault(); a.closest("dialog[open]")?.close(); open(a.dataset.co, { push: true });
  });
  const fromPath = () => { const m = /^\/companies\/([^/]+)/.exec(location.pathname); if (m) { let s = m[1]; try { s = decodeURIComponent(s); } catch {} open(s); } };
  addEventListener("popstate", fromPath);
  addEventListener("DOMContentLoaded", fromPath);
  return { open, slugFor, link, list, pageFor, traded, holders, index };
})();
