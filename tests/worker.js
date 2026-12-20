// The Worker's /investors/<slug> route, run with a stand-in for the static-assets binding: it must serve the home page for that path,
// leave every other path and the /sb/ data routes alone, and only answer GET and HEAD.
const path = require("path"), { pathToFileURL } = require("url");
const fails = []; const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fails.push(msg); };
(async () => {
  const w = (await import(pathToFileURL(path.resolve(__dirname, "..", "worker.js")).href)).default, asked = [];
  const env = { ASSETS: { fetch: async (req) => { asked.push(new URL(req.url).pathname); return new Response("<html>HOME</html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8", "x-from": "assets" } }); } }, CACHE: { get: async () => null, put: async () => {} } };
  const ctx = { waitUntil() {} };
  let r = await w.fetch(new Request("https://example.test/investors/blackrock"), env, ctx);
  check(r.status === 200 && (await r.text()) === "<html>HOME</html>" && asked[0] === "/", "/investors/<slug> serves the home page (the app then opens that tear sheet)");
  check(/max-age=120/.test(r.headers.get("cache-control") || "") && r.headers.get("content-type").startsWith("text/html") && r.headers.get("x-from") === "assets", "it keeps the page's content type and sets the same cache policy as the home page");
  asked.length = 0; r = await w.fetch(new Request("https://example.test/investors/some-firm?x=1", { method: "HEAD" }), env, ctx);
  check(r.status === 200 && asked[0] === "/", "HEAD works too, and a query string is ignored");
  asked.length = 0; r = await w.fetch(new Request("https://example.test/investors/x", { method: "POST", body: "a" }), env, ctx);
  check(!asked.length, "a POST to the route is not served as the home page");
  asked.length = 0; r = await w.fetch(new Request("https://example.test/sb/nope"), env, ctx);
  check(r.status === 404 && !asked.length, "other /sb/ paths behave as before (404 for a non-REST path)");
  console.log(fails.length ? `${fails.length} problem(s)` : "worker test passed"); process.exit(fails.length ? 1 : 0);
})();
