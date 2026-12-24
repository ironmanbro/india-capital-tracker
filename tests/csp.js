// The script policy allows inline scripts only by their exact fingerprint, and no inline event handlers. Run with --fix after changing an inline script.
const fs = require("fs"), path = require("path"), crypto = require("crypto"), { ROOT } = require("./lib");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r\n/g, "\n"), want = new Set(); let bad = 0;
for (const f of fs.readdirSync(ROOT).filter((x) => /\.(html|js)$/.test(x))) {
  const s = read(f);
  if (/<link[^>]*rel="stylesheet"[^>]*href="(https?:)?\/\//.test(s) || /<link[^>]*href="https?:[^"]*"[^>]*rel="stylesheet"/.test(s)) { bad++; console.log(`FAIL ${f} loads a stylesheet from another site, which the rules block`); }
  if (f.endsWith(".html")) for (const m of s.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*ld\+json)[^>]*>([\s\S]*?)<\/script>/g)) want.add(`'sha256-${crypto.createHash("sha256").update(m[1]).digest("base64")}'`);
  if (/[ "'`]on(click|load|error|change|input|submit|toggle|key\w+|focus|blur|mouse\w+|pointer\w+)=\\?["']/.test(s)) { bad++; console.log(`FAIL ${f} has an inline event handler`); }
}
let h = read("_headers"); const list = [...want].sort().join(" ");
if (process.argv.includes("--fix")) { h = h.replace(/(script-src 'self')( HASHES| 'sha256-[^']+')+/, `$1 ${list}`); fs.writeFileSync(path.join(ROOT, "_headers"), h); }
const got = (/script-src ([^;]*)/.exec(h) || ["", ""])[1], have = (got.match(/'sha256-[^']+'/g) || []).sort().join(" ");
if (have !== list) { bad++; console.log("FAIL _headers does not match the inline scripts: run node csp.js --fix"); }
if (/; ?[a-z-]+-src ?;/.test(h)) { bad++; console.log("FAIL a rule in _headers names no source, which blocks everything of that kind"); }
if (/unsafe-inline|unsafe-eval/.test(got)) { bad++; console.log("FAIL script-src is loose"); }
console.log(bad ? `${bad} problem(s)` : "csp test passed"); process.exit(bad ? 1 : 0);
