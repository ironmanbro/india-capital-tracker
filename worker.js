// Edge cache for the site's public data reads.
// Files are served straight from Cloudflare's asset store. Page addresses pass through here for their titles (see appPage).
// /sb/* and /sbz/*: anonymous reads of the public Supabase REST API, answered from Cloudflare's cache
// and refreshed in the background, so most visitors never wait on the database in Mumbai.
// Anything with a sign-in token, any write, and any other path is NOT cached.

const ORIGIN = "https://urpphqybqmxlwhjghsmf.supabase.co";
const OLD_HOST = "india-capital-tracker.ironmanbro.workers.dev", HOME = "https://indiancapitaltracker.com";
const FRESH = 120;            // seconds an answer is served without asking the database
const STALE = 6 * 3600;          // seconds an older answer may still be served while it refreshes
// RPC functions that return the same public summary for everyone. Nothing else is cached over POST.
const PUBLIC_RPC = new Set(["home_summary", "data_coverage", "fpi_watch", "country_brief", "country_page", "sector_flows"]);

async function sha(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// /unsubscribe?t=<code>: the link in the weekly email. Opening it only shows a button, because mail scanners open every link;
// the button, or a mail app's own unsubscribe (RFC 8058), sends a POST, and that stops the email.
const PUB_KEY = "sb_publishable_zSo8W_FfT_fZEcfMWoumOw_Yv9mmVWB";   // the same public key the site uses
async function unsubscribe(req, url) {
  const page = (status, h, p) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Weekly email</title></head><body style="font:16px/1.5 system-ui,sans-serif;max-width:480px;margin:15vh auto;padding:0 16px"><h1 style="font-size:22px">${h}</h1>${p}<p><a href="/">Open Indian Capital Tracker</a></p></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" } });
  const t = url.searchParams.get("t") || "";
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(t)) return page(400, "This link is not complete", "<p>Open the full link from the email.</p>");
  if (req.method !== "POST") return page(200, "Stop the weekly email?", `<form method="post"><button style="font:inherit;min-height:44px;padding:8px 20px">Stop the weekly email</button></form>`);
  const r = await fetch(`${ORIGIN}/rest/v1/rpc/stop_weekly_email`, { method: "POST", headers: { apikey: PUB_KEY, "content-type": "application/json" }, body: JSON.stringify({ p_token: t }) }).catch(() => null);
  return r && r.ok ? page(200, "The weekly email is off", "<p>Your address has been removed from the list.</p>") : page(502, "That did not work", "<p>You are still on the list. Please try again in a few minutes.</p>");
}

// /investors/<slug>, /companies/<slug>, /countries/<slug>, /sectors/<slug>: the same single-page app, sent with that page's own title,
// description and first text, so search engines and link previews see the page and not the home page. The text comes from
// site/data/pages/, written once a day by pipeline/pages/build_pages.js. An address that is not there answers 404 but still carries the
// app, so a firm added since the last run opens normally.
const NAMES = { investors: "Foreign investors", companies: "Indian companies", countries: "Countries", sectors: "Sectors" };
const TITLES = { investors: (n) => `${n}: India investments, holdings and deals`, companies: (n) => `${n}: foreign investors, holdings and deals`, countries: (n) => `${n} and India: FDI, FPI and outbound investment`, sectors: (n) => `${n}: foreign investor flows and holdings in India` };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function renderPage(html, kind, slug, page, list) {
  const url = `${HOME}/${kind}${slug ? `/${slug}` : ""}`, found = page || list;
  const title = `${page ? TITLES[kind](page.n) : list ? "Which sectors foreign funds are buying in India" : "Page not found"} · Indian Capital Tracker`;
  const text = page ? page.d : list ? "Indian sectors ranked by net buying and selling of foreign portfolio investors, from NSDL's fortnightly reports." : "No page with this address was found.";
  const link = (l, s) => s ? `<a href="/${l}/${esc(s)}">` : "";
  const other = { investors: "companies", companies: "investors" }[kind];
  const body = page ? `<h1>${esc(page.n)}${kind === "countries" ? " and India" : ""}</h1><p>${esc(page.p)}</p>${page.h.map(([h, rows]) => `<h2>${esc(h)}</h2><ul>${rows.map(([a, b, s]) => `<li>${link(other, s)}${esc(a)}${s ? "</a>" : ""}${b ? `: ${esc(b)}` : ""}</li>`).join("")}</ul>`).join("")}<p><a href="/${kind}">${NAMES[kind]}: full list</a></p>`
    : list ? `<h1>Which sectors foreign funds are buying</h1><ul>${list.map(([s, n]) => `<li>${link(kind, s)}${esc(n)}</a></li>`).join("")}</ul>` : "";
  const ld = page && { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [["Indian Capital Tracker", HOME + "/"], [NAMES[kind], `${HOME}/${kind}`], [page.n, url]].map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) };
  const set = (re, v) => { html = html.replace(re, (_, a, b) => a + esc(v) + b); };
  set(/(<title>)[^<]*(<\/title>)/, title);
  for (const k of ['name="description"', 'property="og:description"', 'name="twitter:description"']) set(new RegExp(`(<meta ${k} content=")[^"]*(")`), text);
  for (const k of ['property="og:title"', 'name="twitter:title"']) set(new RegExp(`(<meta ${k} content=")[^"]*(")`), title);
  set(/(<meta property="og:url" content=")[^"]*(")/, url);
  set(/(<link rel="canonical" href=")[^"]*(")/, url);
  const head = (!found || (page && !page.ix) ? '<meta name="robots" content="noindex,follow">' : "") + (ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` : "");
  html = html.replace("</head>", () => head + "</head>");
  // The waiting screen shows this text until the app has drawn the page.
  if (body) html = html.replace(/(<div id="tear-wait"[^>]*>)([\s\S]*?)(<\/div>)/, (_, a, b, c) => `${a}${b}<article>${body}</article>${c}`);
  return html;
}
async function appPage(req, env, url, kind, raw) {
  const get = (p) => env.ASSETS.fetch(new Request(new URL(p, url)));
  let slug = raw; try { slug = decodeURIComponent(raw); } catch {}
  slug = slug.toLowerCase().replace(/\/+$/, "");
  const home = await get("/"), shard = !/^[a-z0-9]/.test(slug) && slug ? null : await get(`/data/pages/${slug ? `${kind}-${slug[0]}` : kind}.json`);
  const h = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" });
  home.headers.forEach((v, k) => { if (/^(content-security-policy|strict-transport-security|x-|referrer-policy|permissions-policy|cross-origin)/.test(k)) h.set(k, v); });
  let status = 404, page = null, list = null;
  if (shard && shard.ok) { const d = await shard.json(); if (!slug) list = d; else page = Object.hasOwn(d, slug) ? d[slug] : null; }
  else if (shard && shard.status !== 404) status = 200;   // the list could not be read: never call a real page missing
  if (typeof page === "string") return Response.redirect(`${url.origin}/${kind}/${page}${url.search}`, 301);   // another spelling of the same name
  if (page && raw !== slug) return Response.redirect(`${url.origin}/${kind}/${slug}${url.search}`, 301);
  if (page || list) status = 200;
  let html = await home.text(); if (page || list || status === 404) html = renderPage(html, kind, slug, page, list);
  return new Response(req.method === "HEAD" ? null : html, { status, headers: h });
}

export default {
  async fetch(req, env, ctx) {
    try { return await handle(req, env, ctx); } catch (e) { return new Response(JSON.stringify({ message: "data service unavailable" }), { status: 502, headers: { "content-type": "application/json", "cache-control": "no-store" } }); }
  },
};

// POST /sb/bundle {paths: ["rest/v1/stories?select=...", ...]}: many public reads in one round trip, each answered through
// handle() exactly as if the page had asked for it (same cache, same freshness). Only plain table reads; no RPC, no sign-in token.
// Answer: {path: body text} for every path that succeeded; a path left out is simply fetched by the page on its own.
const BUNDLE_MAX = 16;   // each path can take 3 calls (look up, ask, save) and the free plan allows 50 per request
async function bundle(req, env, ctx) {
  if (req.method !== "POST" || req.headers.has("authorization")) return new Response("not found", { status: 404 });
  let paths;
  try { paths = (await req.json()).paths; } catch { paths = null; }
  if (!Array.isArray(paths)) return new Response("bad request", { status: 400 });
  paths = [...new Set(paths.filter((p) => typeof p === "string" && p.length < 4000 && /^rest\/v1\/[a-z_0-9]+(\?|$)/.test(p)))].slice(0, BUNDLE_MAX);
  const apikey = req.headers.get("apikey") || "";
  const base = new URL(req.url).origin + "/sb/";
  const out = {};
  await Promise.all(paths.map(async (p) => {
    try {
      const r = await handle(new Request(base + p, { headers: { apikey, accept: "application/json" } }), env, ctx);
      if (r.ok) out[p] = await r.text();      // cached answers come back as 206 (the database always sends a row range)
    } catch {}
  }));
  return new Response(JSON.stringify(out), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

async function handle(req, env, ctx) {
    const url = new URL(req.url);
    // The old address only forwards, to the same page on the current one.
    if (url.hostname === OLD_HOST) return Response.redirect(HOME + url.pathname + url.search, 301);
    if (url.pathname === "/unsubscribe") return unsubscribe(req, url);
    const app = /^\/(investors|companies|countries|sectors)\/(.+)$/.exec(url.pathname) || /^\/(sectors)\/?()$/.exec(url.pathname);
    if (app && (req.method === "GET" || req.method === "HEAD")) return appPage(req, env, url, app[1], app[2]);
    // The older addresses of country and sector pages.
    const tab = url.pathname === "/" && { country: ["countries", "c"], sector: ["sectors", "s"] }[url.searchParams.get("tab")];
    if (tab) {
      const q = new URLSearchParams(url.search), s = (q.get(tab[1]) || "").toLowerCase().replace(/[^a-z-]/g, ""); q.delete("tab"); q.delete(tab[1]);
      if (s || tab[0] === "sectors") return Response.redirect(`${url.origin}/${tab[0]}${s ? `/${s}` : ""}${q.size ? `?${q}` : ""}`, 301);
    }
    // Pages reach the Worker only so the old address can be forwarded; on this address they are served as usual.
    if ((req.method === "GET" || req.method === "HEAD") && !/^\/sbz?\//.test(url.pathname)) return env.ASSETS.fetch(req);
    if (url.pathname === "/sb/bundle") return bundle(req, env, ctx);
    // /sbz/ is the same data answered as a plain 200 (no 206) with its own cache keys, so Cloudflare itself can compress it; /sb/ is unchanged.
    const z = url.pathname.startsWith("/sbz/"), path = url.pathname.slice(z ? 4 : 3); // drop "/sb" or "/sbz"
    if (!path.startsWith("/rest/v1/")) return new Response("not found", { status: 404 });

    const rpc = path.startsWith("/rest/v1/rpc/") ? path.slice(13) : null;
    const isRead = req.method === "GET";   // a HEAD answer has no body and must never be saved as the GET one
    const cacheable = !req.headers.has("authorization") && (isRead || (req.method === "POST" && PUBLIC_RPC.has(rpc)));

    const upstreamInit = async () => {
      const h = new Headers();
      for (const k of ["apikey", "accept", "content-type", "prefer", "range", "accept-profile", "authorization"]) { const v = req.headers.get(k); if (v) h.set(k, v); }
      return { method: req.method, headers: h, body: req.method === "POST" ? await req.clone().text() : undefined };
    };
    const forward = async () => fetch(ORIGIN + path + url.search, await upstreamInit());

    if (!cacheable) {
      const r = await forward();
      const out = new Response(r.body, r);
      out.headers.set("Cache-Control", "no-store");
      out.headers.delete("set-cookie");
      return out;
    }

    const body = req.method === "POST" ? await req.clone().text() : "";
    const key = (z ? "z1:" : "v2:") + await sha(`${path}${url.search}#${rpc ? body : ""}|${req.headers.get("prefer") || ""}|${req.headers.get("range") || ""}`);
    // Cloudflare's own edge cache: free, with no daily limit on saves (Workers KV allows 1,000 a day, and then old answers stay).
    // Each Cloudflare location keeps its own copy. It refuses status 206, so an answer is saved as 200 with its row range beside it.
    const cache = caches.default, slot = `${HOME}/__edge/${key}`;
    const hit = await cache.match(slot);
    const now = Date.now();

    const refresh = async () => {
      const r = await forward();
      if (!r.ok) return r;
      const buf = await r.arrayBuffer();
      const ct = r.headers.get("content-type") || "application/json", cr = r.headers.get("content-range") || "";
      ctx.waitUntil(cache.put(slot, new Response(buf, { headers: { "content-type": ct, "cache-control": `public, max-age=${STALE}`, "x-at": String(Date.now()), "x-cr": cr } })));
      const headers = new Headers({ "content-type": ct });
      if (cr) headers.set("content-range", cr);
      return new Response(buf, { status: r.status, headers });
    };

    const send = (res, state) => {
      const out = new Response(res.body, z ? { status: 200, headers: res.headers } : res);
      out.headers.set("Cache-Control", `public, max-age=${FRESH}`);
      out.headers.set("x-edge", state);
      return out;
    };

    if (hit) {
      const age = (now - Number(hit.headers.get("x-at") || 0)) / 1000, cr = hit.headers.get("x-cr");
      if (age > FRESH) ctx.waitUntil(refresh().catch(() => {}));
      const headers = new Headers({ "content-type": hit.headers.get("content-type") });
      if (cr) headers.set("content-range", cr);
      return send(new Response(hit.body, { status: cr ? 206 : 200, headers }), age > FRESH ? "STALE" : "HIT");
    }
    const r = await refresh();
    return r.ok ? send(r, "MISS") : r;
}
