// When the page asks the database directly instead of through /sb/: only when the cache is missing or broken.
const fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "site", "index.html"), "utf8").match(/let edgeOk = true;\r?\nasync function apiRaw[\s\S]*?\n}/)[0];
(async () => {
  let bad = 0;
  // status from /sb/ -> [requests made for the first read, requests made for the next one]
  for (const [status, first, next] of [[200, 1, 1], [404, 2, 1], [500, 1, 1], [502, 2, 2], [503, 2, 2], [504, 1, 1]]) {
    let asked = 0;
    const fetch = async (u) => { asked++; const s = u.startsWith("/sb/") ? status : 200; return { status: s, ok: s < 300, statusText: "x", json: async () => ({}) }; };
    const api = new Function("fetch", "KEY", "SUPABASE_URL", `${src}; return apiRaw;`)(fetch, "k", "https://db");
    const count = async () => { asked = 0; await api("runs").catch(() => {}); return asked; };
    const got = [await count(), await count()], ok = got[0] === first && got[1] === next;
    console.log(`${ok ? "ok  " : "FAIL"} /sb/ ${status}: ${got}`); if (!ok) bad++;
  }
  process.exit(bad ? 1 : 0);
})();
