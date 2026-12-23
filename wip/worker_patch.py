import io
p='worker.js'; s=io.open(p,encoding='utf8').read()
new='''// /investors/<slug>, /companies/<slug>, /countries/<slug>, /sectors/<slug>: the same single-page app, sent with that page's own title,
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
  set(/(<title>)[^<]*(<\\/title>)/, title);
  for (const k of ['name="description"', 'property="og:description"', 'name="twitter:description"']) set(new RegExp(`(<meta ${k} content=")[^"]*(")`), text);
  for (const k of ['property="og:title"', 'name="twitter:title"']) set(new RegExp(`(<meta ${k} content=")[^"]*(")`), title);
  set(/(<meta property="og:url" content=")[^"]*(")/, url);
  set(/(<link rel="canonical" href=")[^"]*(")/, url);
  const head = (!found || (page && !page.ix) ? '<meta name="robots" content="noindex,follow">' : "") + (ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\\\u003c")}</script>` : "");
  html = html.replace("</head>", () => head + "</head>");
  // The waiting screen shows this text until the app has drawn the page.
  if (body) html = html.replace(/(<div id="tear-wait"[^>]*>)([\\s\\S]*?)(<\\/div>)/, (_, a, b, c) => `${a}${b}<article>${body}</article>${c}`);
  return html;
}
async function appPage(req, env, url, kind, raw) {
  const get = (p) => env.ASSETS.fetch(new Request(new URL(p, url)));
  let slug = raw; try { slug = decodeURIComponent(raw); } catch {}
  slug = slug.toLowerCase().replace(/\\/+$/, "");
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

export default {'''
s=s.replace('export default {',new,1)
a=s.index('    // /investors/<slug> and /companies/<slug> are the same'); b=s.index('    // Pages reach the Worker only so')
s=s[:a]+'''    const app = /^\\/(investors|companies|countries|sectors)\\/(.+)$/.exec(url.pathname) || /^\\/(sectors)\\/?()$/.exec(url.pathname);
    if (app && (req.method === "GET" || req.method === "HEAD")) return appPage(req, env, url, app[1], app[2]);
    // The older addresses of country and sector pages.
    const tab = url.pathname === "/" && { country: ["countries", "c"], sector: ["sectors", "s"] }[url.searchParams.get("tab")];
    if (tab) {
      const q = new URLSearchParams(url.search), s = (q.get(tab[1]) || "").toLowerCase().replace(/[^a-z-]/g, ""); q.delete("tab"); q.delete(tab[1]);
      if (s || tab[0] === "sectors") return Response.redirect(`${url.origin}/${tab[0]}${s ? `/${s}` : ""}${q.size ? `?${q}` : ""}`, 301);
    }
'''+s[b:]
s=s.replace('// Pages and files are served straight from Cloudflare\'s asset store (this Worker never runs for them).\n// Only /sb/* comes here: anonymous','// Files are served straight from Cloudflare\'s asset store. Page addresses pass through here for their titles (see appPage).\n// /sb/* and /sbz/*: anonymous')
io.open(p,'w',encoding='utf8',newline='\n').write(s)
