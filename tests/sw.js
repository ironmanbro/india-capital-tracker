// The offline helper must hand out new code on the first visit after an update, and still work with no signal.
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const on = {}, store = new Map(); let online = true;
const cache = { match: async (r) => store.get(r.url || r), put: async (r, v) => void store.set(r.url || r, v) };
const ctx = { URL, self: { addEventListener: (k, f) => (on[k] = f) }, location: { origin: "https://x.test" }, caches: { open: async () => cache },
  fetch: async () => { if (!online) throw new Error("no signal"); return { ok: true, v: "new", clone() { return this; } }; } };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "site", "sw.js"), "utf8"), ctx);
const get = (p) => { let out; const url = "https://x.test" + p; store.set(url, { v: "old" }); on.fetch({ request: { method: "GET", url, mode: "no-cors", headers: new Map() }, respondWith: (x) => (out = x) }); return out; };
(async () => {
  assert.strictEqual((await get("/tearsheet.css")).v, "new", "styles come from the network first");
  assert.strictEqual((await get("/research-brief.js")).v, "new", "scripts come from the network first");
  assert.strictEqual((await get("/vendor/lib.js")).v, "old", "vendor files stay cache first");
  online = false;
  assert.strictEqual((await get("/tearsheet.css")).v, "old", "with no signal the saved copy is used");
  console.log("sw test passed");
})().catch((e) => { console.log("FAIL " + e.message); process.exit(1); });
