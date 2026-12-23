// The Worker's /investors/<slug> route, run with a stand-in for the static-assets binding: it must serve the home page for that path,
// leave every other path and the /sb/ data routes alone, and only answer GET and HEAD.
const path = require("path"), { pathToFileURL } = require("url");
const fails = []; const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fails.push(msg); };
(async () => {
  const w = (await import(pathToFileURL(path.resolve(__dirname, "..", "worker.js")).href)).default, asked = [];
  const env = { ASSETS: { fetch: async (req) => { asked.push(new URL(req.url).pathname); return new Response("<html>HOME</html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8", "x-from": "assets" } }); } } };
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
  // The old workers.dev address forwards every page to the same page on the current address; the current address is never forwarded.
  const old = "https://india-capital-tracker.ironmanbro.workers.dev";
  for (const p of ["/", "/about", "/investors/temasek?tab=1", "/sb/rest/v1/stories"]) {
    asked.length = 0; r = await w.fetch(new Request(old + p), env, ctx);
    check(r.status === 301 && r.headers.get("location") === "https://indiancapitaltracker.com" + p && !asked.length, `the old address forwards ${p}`);
  }
  asked.length = 0; r = await w.fetch(new Request("https://indiancapitaltracker.com/about"), env, ctx);
  check(r.status === 200 && asked[0] === "/about", "the current address serves its own pages");
  // Saved answers for /sb/ and /sbz/, with stand-ins for Cloudflare's edge cache and the database.
  const saved = new Map(), waiting = [], c2 = { waitUntil: (p) => waiting.push(p) }, settle = () => Promise.all(waiting.splice(0));
  let calls = 0, body = "[1]", status = 206; const real = globalThis.fetch;
  globalThis.caches = { default: {
    match: async (k) => { calls++; return saved.get(k)?.clone(); },
    put: async (k, res) => { calls++; if (res.status === 206) throw new TypeError("206 cannot be saved"); saved.set(k, res); } } };
  globalThis.fetch = async (u, init) => { calls++; return new Response(init.method === "HEAD" ? null : body, { status, headers: { "content-type": "application/json", "content-range": "0-0/*" } }); };
  const ask = async (p, init) => { const q = await w.fetch(new Request("https://indiancapitaltracker.com" + p, init), env, c2), t = await q.text(); await settle(); return [q.status, q.headers.get("x-edge"), t, q.headers.get("content-range")].join(" "); };
  const P = "/rest/v1/stories?select=id", old1 = () => saved.forEach((v, k) => { const h = new Headers(v.headers); h.set("x-at", String(Date.now() - 200e3)); saved.set(k, new Response(v.body, { headers: h })); });
  check(await ask("/sb" + P) === "206 MISS [1] 0-0/*" && await ask("/sb" + P) === "206 HIT [1] 0-0/*", "a second visit gets the saved answer, with its row range");
  check(/^200 MISS/.test(await ask("/sbz" + P)) && /^200 HIT/.test(await ask("/sbz" + P)), "/sbz/ answers a plain 200 and is saved separately");
  body = "[2]"; old1();
  check(/STALE \[1\]/.test(await ask("/sb" + P)) && /HIT \[2\]/.test(await ask("/sb" + P)), "an old answer is replaced after one visit");
  status = 500; old1(); await ask("/sb" + P);
  check(/STALE \[2\]/.test(await ask("/sb" + P)), "a database error never replaces a saved answer");
  status = 200; saved.clear(); await ask("/sb" + P, { method: "HEAD" }); await ask("/sb" + P, { headers: { authorization: "Bearer x" } });
  check(!saved.size, "HEAD and signed-in requests are never saved");
  calls = 0; await ask("/sb/bundle", { method: "POST", body: JSON.stringify({ paths: Array.from({ length: 60 }, (_, i) => "rest/v1/stories?offset=" + i) }) });
  check(saved.size > 0 && calls <= 50, `a bundle stays within the free plan's 50 calls (${calls})`);
  // The weekly email's stop link: opening it changes nothing, the button does, and a failure is never reported as done.
  const U = "https://indiancapitaltracker.com/unsubscribe", T = "?t=11111111-2222-3333-4444-555555555555", sent = []; let ok = true;
  globalThis.fetch = async (u, init) => { sent.push([u, init.body]); return new Response(null, { status: ok ? 204 : 500 }); };
  r = await w.fetch(new Request(U + T), env, ctx); check(r.status === 200 && !sent.length && /<form method="post">/.test(await r.text()), "opening the unsubscribe link only shows a button");
  r = await w.fetch(new Request(U + "?t=<script>", { method: "POST" }), env, ctx); check(r.status === 400 && !sent.length && !/<script>/.test(await r.text()), "a broken unsubscribe link does nothing");
  r = await w.fetch(new Request(U + T, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" }), env, ctx);
  check(r.status === 200 && sent.length === 1 && sent[0][0].endsWith("/rpc/stop_weekly_email") && JSON.parse(sent[0][1]).p_token === T.slice(3) && /is off/.test(await r.text()), "one-click unsubscribe stops the email");
  ok = false; r = await w.fetch(new Request(U + T, { method: "POST" }), env, ctx); check(r.status === 502 && /still on the list/.test(await r.text()), "a failed unsubscribe says so");
  globalThis.fetch = real;
  const cfg = require("fs").readFileSync(path.resolve(__dirname, "..", "wrangler.jsonc"), "utf8");
  for (const [p, to] of [["/countries/singapore", "/?tab=country&c=singapore"], ["/countries", "/?tab=country"], ["/sectors/financial-services", "/?tab=sector&s=financial-services"], ["/sectors", "/?tab=sector"], ["/countries/united-states/", "/?tab=country&c=united-states"]]) {
    const r = await w.fetch(new Request("https://indiancapitaltracker.com" + p), env, ctx);
    check(r.status === 302 && r.headers.get("location") === "https://indiancapitaltracker.com" + to, `${p} opens its page`);
  }
  check(/"workers_dev": true/.test(cfg) && /"\/", "\/\*\.html"/.test(cfg), "the old address stays switched on and pages reach the Worker");
  console.log(fails.length ? `${fails.length} problem(s)` : "worker test passed"); process.exit(fails.length ? 1 : 0);
})();
