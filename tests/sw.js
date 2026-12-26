// The offline helper must hand out new code on the first visit after an update, and still work with no signal.
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const on = {}, store = new Map(); let online = true, jam = 0, kept = [];
const cache = { match: async (r) => store.get(r.url || r), put: async (r, v) => void store.set(r.url || r, v) };
const ctx = { URL, setTimeout, self: { addEventListener: (k, f) => (on[k] = f) }, location: { origin: "https://x.test" }, caches: { open: async () => cache },
  fetch: async () => { if (jam) await new Promise((ok) => setTimeout(ok, jam)); if (!online) throw new Error("no signal"); return { ok: true, v: "new", clone() { return this; } }; } };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "site", "sw.js"), "utf8"), ctx);
const get = (p, mode = "no-cors", copy = true) => { let out; const url = "https://x.test" + p; if (copy) store.set(mode === "navigate" ? "/" : url, { v: "old" }); on.fetch({ request: { method: "GET", url, mode, headers: new Map() }, respondWith: (x) => (out = x), waitUntil: (x) => kept.push(x) }); return out; };
(async () => {
  assert.strictEqual((await get("/tearsheet.css")).v, "new", "styles come from the network first");
  assert.strictEqual((await get("/research-brief.js")).v, "new", "scripts come from the network first");
  assert.strictEqual((await get("/vendor/lib.js")).v, "old", "vendor files stay cache first");
  jam = 2500;   // a stuck line: longer than the 1.5 seconds the page waits
  assert.strictEqual((await get("/app.js")).v, "old", "on a stuck line a script comes from the saved copy");
  await Promise.all(kept); assert.strictEqual(store.get("https://x.test/app.js").v, "new", "the new script is still kept for next time");
  assert.strictEqual((await get("/", "navigate")).v, "old", "on a stuck line the home page comes from the saved copy");
  await Promise.all(kept); assert.strictEqual(store.get("/").v, "new", "the new home page is kept for next time");
  assert.strictEqual((await get("/terms", "navigate")).v, "new", "a stuck Terms page is waited for, never swapped for the home page");
  assert.strictEqual((await get("/never-seen.js", "no-cors", false)).v, "new", "a file with no saved copy is waited for");
  jam = 0; online = false;
  assert.strictEqual((await get("/tearsheet.css")).v, "old", "with no signal the saved copy is used");
  assert.strictEqual((await get("/terms", "navigate")).v, "old", "with no signal any page opens the saved home page");
  console.log("sw test passed");
})().catch((e) => { console.log("FAIL " + e.message); process.exit(1); });
