// Shared helpers: a tiny static server for site/ and the list of pages (tabs) the checks visit.
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..", "site");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const TABS = ["overview", "feed", "investors", "directory", "gift", "flows", "markets", "filings", "country", "sector", "odi", "regulation"];
// Static pages that must open and carry the shared legal/about content.
const STATIC_PAGES = ["about.html", "rules.html", "privacy.html", "terms.html", "disclaimer.html"];

// The live script policy, so a page that breaks it fails here first.
const CSP = /Content-Security-Policy: (.*)/.exec(fs.readFileSync(path.join(ROOT, "_headers"), "utf8"))[1].trim();
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0]); if (p === "/" || /^\/(investors|companies|countries|sectors)\//.test(p) || p === "/sectors") p = "/index.html";   // these pages are served by the Worker in production
      let f = path.join(ROOT, p); if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
      if (!fs.existsSync(f) && fs.existsSync(f + ".html")) f += ".html";
      if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("not found"); }
      res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", ...(f.endsWith(".html") && { "content-security-policy": CSP }) }); fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, "127.0.0.1", () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}
// ICT_VIA_WORKER=1 sends the page's direct database calls through the deployed Worker's cache. Use it on machines that cannot reach the database.
const DB = /urpphqybqmxlwhjghsmf\.supabase\.co/, WORKER = "https://indiancapitaltracker.com/sb/";
// Each real answer is kept on disk the first time and replayed for the rest of the day, so test runs do not slow the live database
// down for visitors. ICT_CACHE=<folder> picks the folder; delete it, or set ICT_CACHE= (empty), to read fresh data.
if (!process.env.ICT_VIA_WORKER) process.env.ICT_CACHE ??= path.join(require("os").tmpdir(), "ict-cache-" + new Date().toISOString().slice(0, 10));
async function recorded(r) {
  const q = r.request(), h = q.headers(), dir = process.env.ICT_CACHE;
  const f = path.join(dir, require("crypto").createHash("sha1").update([q.method(), q.url(), q.postData() || "", h.range || "", h.prefer || ""].join("|")).digest("hex"));
  try {
    if (!fs.existsSync(f + ".json")) {
      const a = await r.fetch({ timeout: 60000 }), hd = a.headers(); delete hd["content-encoding"]; delete hd["content-length"];
      if (!a.ok()) return await r.fulfill({ response: a });
      const tmp = `${f}.${process.pid}`; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f + ".body", await a.body()); fs.writeFileSync(tmp, JSON.stringify({ status: a.status(), headers: hd })); fs.renameSync(tmp, f + ".json");   // the .json last: it marks a complete copy
    }
    const m = JSON.parse(fs.readFileSync(f + ".json", "utf8"));
    await r.fulfill({ status: m.status, headers: { ...m.headers, "access-control-allow-origin": "*" }, body: fs.readFileSync(f + ".body") });   // each run has its own port
  } catch (e) { if (process.env.DBG) console.log("replay", e.message.slice(0, 200)); await r.abort().catch(() => {}); }
}
// The page tests look at pages, not at the sign-in screen, so they run as a signed-in browser. Pass { visitor: true } for a new visitor.
async function routeDb(ctx, o = {}) {
  if (!o.visitor) await ctx.addInitScript(() => { try { localStorage.setItem("ict-member", "1"); } catch {} });
  if (process.env.ICT_CACHE) return ctx.route(DB, recorded);
  if (!process.env.ICT_VIA_WORKER) return;
  await ctx.route(DB, async (r) => { try { await r.fulfill({ response: await r.fetch({ url: r.request().url().replace(/https:\/\/[^/]+\//, WORKER) }) }); } catch { await r.abort(); } });
}
module.exports = { ROOT, TABS, STATIC_PAGES, serve, routeDb };
