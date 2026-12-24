// Writes what the Worker needs to answer /investors/<slug>, /companies/<slug>, /countries/<slug> and /sectors/<slug> with a real
// title, description and first text (search engines and link previews read those; the app then draws the full page), plus the
// A-Z list pages and sitemap.xml. It opens the site itself and asks its own code for names and addresses, so the two always agree.
//   cd tests && npm ci && npx playwright install chromium && node ../pipeline/pages/build_pages.js
const fs = require("fs"), path = require("path");
const { ROOT, serve, routeDb } = require("../../tests/lib");
const { chromium } = require("../../tests/node_modules/playwright");
const SITE = "https://indiancapitaltracker.com", OUT = path.join(ROOT, "data", "pages");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Runs in the page. Uses the site's own functions.
async function collect() {
  const day = (d) => String(d || "").slice(0, 10), plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + "s"}`;
  const money = (e) => { const a = amountCr(e); return a && a.usd != null && FIRM.has(e.deal_stage) && isOneDeal(e) ? fmtUsd(a.usd) : ""; };
  const out = { investors: {}, companies: {}, countries: {}, sectors: {} };
  // Private people appear in filings too. Their pages open, but no text about them is written here or offered to search engines.
  const ORG = /\b(llc|ltd|limited|inc|corp\w*|company|co|plc|lp|llp|fund\w*|trust|capital|partners?|bank|group|holdings?|invest\w*|asset|management|ventures?|equity|pension|insurance|sicav|icav|ucits|gmbh|ag|sa|nv|bv|b v|s a|pte|pvt|pcc|vcc|etf|authority|government|ministry|fpi|global|securities|finance|financial|international|mauritius|singapore|advis\w*|portfolio|master|opportunities)\b/i;
  const keys = new Set(); ensureNet(); net.g.nodes.forEach((n, k) => { if (!isCompany(n)) keys.add(k); }); state.holdings.forEach((h) => keys.add(invKey(h.holder))); state.groups.forEach((g, k) => keys.add(k));
  for (const k of keys) {
    const p = ictInvestor.profile(k); if (!p || !p.name) continue;
    const slug = p.slug, person = p.holdings.some((h) => /individual/i.test(h.category)) || !(ORG.test(p.name) || p.type || (p.group && p.group.members.length > 1) || state.profiles.has(k));
    if (person) continue;
    const facts = [p.metrics.deals && plural(p.metrics.deals, "reported deal"), p.metrics.stakes && plural(p.metrics.stakes, "stake") + " of 1% or more"].filter(Boolean);
    const who = p.country && !/^india/i.test(p.country) ? ` from ${/^(united|uae|netherlands|cayman)/i.test(p.country) ? "the " : ""}${p.country}` : "";
    out.investors[slug] = {
      n: p.name, d: `${p.name} in India: ${facts.join(" and ") || "registrations and group names"}${p.metrics.topSector && p.metrics.topSector !== "Other" ? `, mostly in ${p.metrics.topSector.toLowerCase()}` : ""}. Holdings, deals and co-investors with a source for each.`,
      p: `${p.name} is an investor${who} followed by Indian Capital Tracker: ${facts.join(" and ") || "named in official registers"}.`,
      h: [["Stakes of 1% or more", p.holdings.slice(0, 12).map((h) => [h.company, `${h.pct.toFixed(2)}%, filing of ${day(h.asOf)}`, ictCompany.slugFor(h.company)])],
        ["Latest deals", p.deals.slice(0, 10).map((d) => [d.title, [day(d.date), money(d.e)].filter(Boolean).join(", "), d.target ? ictCompany.slugFor(d.target) : null])]].filter((x) => x[1].length),
      ix: p.metrics.deals + p.metrics.stakes >= 2 ? 1 : 0, m: [p.updated.deals, p.updated.holdings].filter(Boolean).sort().pop() || "" };
  }
  for (const p of ictCompany.list()) {
    const H = ictCompany.holders(p), n = p.deals.length, facts = [n && plural(n, "report") + " of foreign deals", H.rows.length && plural(H.rows.length, "foreign holder") + " of 1% or more"].filter(Boolean);
    const inv = (x) => { const k = invKey(String(x || "").trim()); const s = ictInvestor.profile(k) ? ictInvestor.slugOf(k) : null; return s && out.investors[s] ? s : null; };
    out.companies[p.slug] = {
      n: p.name, d: `Foreign money in ${p.name}${p.symbol ? ` (NSE: ${p.symbol})` : ""}: ${facts.join(" and ") || "foreign deals and holders"}, each with its date and source.`,
      p: `${p.name}${p.symbol ? ` (NSE: ${p.symbol})` : ""}: ${facts.join(" and ") || "no foreign deal or holder on file"}.`,
      h: [["Foreign holders of 1% or more", H.rows.filter((h) => inv(h.holder)).slice(0, 12).map((h) => [nameCase(h.holder), `${(+h.pct).toFixed(2)}%, filing of ${day(H.asOf)}`, inv(h.holder)])],
        ["Latest foreign deals", p.deals.slice(0, 10).map((e) => [e.title, [day(e.published_at || e.fetched_at), money(e)].filter(Boolean).join(", "), e.investor ? inv(e.investor) : null])]].filter((x) => x[1].length),
      ix: n + H.rows.length >= 2 ? 1 : 0, m: [n && day(p.deals[0].published_at || p.deals[0].fetched_at), H.asOf].filter(Boolean).sort().pop() || "" };
  }
  // Other spellings and symbols that open the same page: the Worker forwards them to the main address.
  const alias = (o, from, to) => { if (from && from !== to && !o[from] && o[to] && typeof o[to] === "object") o[from] = to; };
  Object.keys(ALIAS).forEach((a) => alias(out.investors, a.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80), ictInvestor.slugOf(ALIAS[a])));
  ictCompany.index().slugs.forEach((p, s) => alias(out.companies, s, p.slug));
  const wait = async (f) => { for (let i = 0; i < 80; i++) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 250)); } return null; };
  const tiles = (box) => [...box.querySelectorAll(".cb-g>div")].slice(0, 9).map((d) => [d.querySelector("span").textContent.trim(), d.querySelector("b").textContent.trim(), null]);
  const newest = day(state.events.reduce((m, e) => { const d = day(e.published_at || e.fetched_at); return d > m && d <= day(new Date().toISOString()) ? d : m; }, ""));
  setTab("country"); await wait(() => document.querySelector("#country-body .cty-lead"));
  const names = [...document.querySelectorAll("#cty-c option")].map((o) => o.textContent);
  for (const c of names) {
    ictCountry.draw(c); const box = document.getElementById("country-body");
    if (!await wait(() => box.querySelector(".cty-lead") && box.querySelector("h2").textContent.startsWith(c + " and India"))) throw new Error("country page did not draw: " + c);
    const lead = box.querySelector(".cty-lead").textContent.trim();
    out.countries[ictCountry.slug(c)] = { n: c, d: `${c} and India: ${lead}`, p: lead, h: [["Key figures", tiles(box)]], ix: /^Little money/.test(lead) ? 0 : 1, m: newest };
  }
  setTab("sector"); await wait(() => document.querySelector("#sct-r tbody tr"));
  for (const [s, name] of [...document.querySelectorAll("#sct-r tbody tr")].map((r) => [r.dataset.s, r.querySelector("a").textContent])) {
    ictSector.draw(s); const box = document.getElementById("sector-body");
    if (!await wait(() => box.querySelector("#sct-t") && box.querySelector("h2").textContent === name)) continue;   // listed for shares only: no page of its own
    const lead = box.querySelector(".cty-lead").textContent.trim();
    out.sectors[s] = { n: name, d: `Foreign funds in Indian ${name.toLowerCase()}: ${lead}`, p: lead, h: [["Key figures", tiles(box)]], ix: 1, m: newest };
  }
  return out;
}

const cut = (s, n) => s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…";
function write(all) {
  const n = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, Object.keys(v).length]));
  // A half-loaded database must never publish a site full of "not found".
  if (n.investors < 500 || n.companies < 500 || n.countries < 10 || n.sectors < 10) throw new Error("too few pages, nothing written: " + JSON.stringify(n));
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const urls = [["/", ""], ["/investors", ""], ["/companies", ""], ["/countries", ""], ["/sectors", ""], ["/rules", ""], ["/about", ""], ["/weekly", ""],
    ...fs.readdirSync(path.join(ROOT, "weekly")).filter((f) => f.endsWith(".html")).sort().reverse().map((f) => ["/weekly/" + f.slice(0, -5), ""])];
  for (const [kind, pages] of Object.entries(all)) {
    const shards = {};
    for (const slug of Object.keys(pages).sort()) {
      const p = pages[slug]; if (typeof p === "string") { (shards[slug[0]] ||= {})[slug] = p; continue; } p.d = cut(p.d.replace(/\s+/g, " "), 160); (shards[slug[0]] ||= {})[slug] = p;
      if (p.ix) urls.push([`/${kind}/${slug}`, p.m]);
    }
    for (const [c, v] of Object.entries(shards)) fs.writeFileSync(path.join(OUT, `${kind}-${c}.json`), JSON.stringify(v) + "\n");
  }
  fs.writeFileSync(path.join(ROOT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, m]) => `<url><loc>${SITE}${u}</loc>${m ? `<lastmod>${m}</lastmod>` : ""}</url>`).join("\n")}\n</urlset>\n`);
  fs.writeFileSync(path.join(OUT, "sectors.json"), JSON.stringify(Object.entries(all.sectors).map(([s, p]) => [s, p.n])) + "\n");
  for (const [kind, title, text] of [["countries", "Countries investing in India, A to Z", "Foreign direct investment, portfolio holdings and Indian money going out, one country at a time."], ["investors", "Foreign investors in India, A to Z", "Funds, companies and governments with at least two deals or stakes in India on this site."], ["companies", "Indian companies with foreign investors, A to Z", "Indian companies with at least two foreign deals or named foreign holders on this site."]]) {
    const list = Object.entries(all[kind]).filter(([, p]) => p.ix).sort((a, b) => a[1].n.localeCompare(b[1].n, "en")), by = new Map();
    list.forEach((x) => { const c = /^[a-z]/i.test(x[1].n) ? x[1].n[0].toUpperCase() : "0-9"; by.set(c, [...(by.get(c) || []), x]); });
    fs.writeFileSync(path.join(ROOT, kind + ".html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Indian Capital Tracker</title><meta name="description" content="${text} Each page lists holdings, deals and sources."><link rel="canonical" href="${SITE}/${kind}"><link rel="icon" href="/favicon.svg">
<meta property="og:type" content="website"><meta property="og:site_name" content="Indian Capital Tracker"><meta property="og:title" content="${title}"><meta property="og:description" content="${text}"><meta property="og:url" content="${SITE}/${kind}"><meta property="og:image" content="${SITE}/og.png"><meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/static.css"></head><body><main>
<nav><a class="brand" href="/"><span class="mark" aria-hidden="true">ICT</span>Capital Tracker</a><a href="/weekly">Weekly</a><a href="/investors">Investors</a><a href="/companies">Companies</a><a href="/countries">Countries</a><a href="/sectors">Sectors</a><a href="/rules">Rulebook</a></nav>
<h1>${title}</h1><p class="m">${text} ${list.length.toLocaleString("en-US")} in all.</p>
<p class="az">${[...by.keys()].map((c) => `<a href="#l-${c}">${c}</a>`).join(" ")}</p>
${[...by].map(([c, l]) => `<h2 id="l-${c}">${c}</h2><ul class="cols">${l.map(([s, p]) => `<li><a href="/${kind}/${s}">${esc(p.n)}</a></li>`).join("")}</ul>`).join("\n")}
</main></body></html>\n`);
  }
  console.log(JSON.stringify(n), urls.length, "addresses in the sitemap");
}

(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }); await routeDb(ctx);
    const page = await ctx.newPage(); page.setDefaultTimeout(240000);
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForFunction(() => state.eventsAll && state.holdReady && state.groups.size);
    if (await page.evaluate(() => !!state.holdFailed)) throw new Error("holdings did not load, nothing written");
    await page.evaluate(() => loadScript("/investor-profile.js"));
    write(await page.evaluate(collect));
  } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
