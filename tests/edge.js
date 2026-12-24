// A busy database answers some reads with a 5xx. Those are asked again directly; every other read must keep using the edge cache,
// or each visitor would send all their reads to the database that is already struggling.
const { chromium } = require("playwright"), { serve, routeDb } = require("./lib");
(async () => {
  const { srv, base } = await serve(), browser = await chromium.launch(), ctx = await browser.newContext({ serviceWorkers: "block" }); let bad = 0;
  const check = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
  await routeDb(ctx); const json = (status, v) => ({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(v) });
  await ctx.route(/\/sbz\/rest\/v1\//, (r) => r.fulfill(/zz_busy/.test(r.request().url()) ? json(500, { message: "timeout" }) : json(200, ["edge"])));
  await ctx.route(/supabase\.co\/rest\/v1\/zz_/, (r) => r.fulfill(json(200, ["database"])));
  const p = await ctx.newPage(); await p.goto(base + "/about.html"); await p.goto(base + "/"); await p.waitForFunction(() => typeof api === "function");
  const got = await p.evaluate(async () => [await api("zz_busy"), await api("zz_next")].flat().join());
  check(got === "database,edge", "one failed read is asked again directly, the next still uses the cache: " + got);
  await ctx.route(/\/sbz\/rest\/v1\//, (r) => r.fulfill(json(404, {})));
  const none = await p.evaluate(async () => [await api("zz_a"), await api("zz_b")].flat().join());
  check(none === "database,database", "with no edge cache at all the database is asked: " + none);
  await browser.close(); srv.close(); console.log(bad ? bad + " failed" : "edge test passed"); process.exit(bad ? 1 : 0);
})();
