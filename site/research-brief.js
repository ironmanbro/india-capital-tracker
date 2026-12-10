/* Investor research brief: what the Claude research task found, shown on the tear sheet to the owner only.
   Every line carries its source; anything missing says so. */
(function () {
  "use strict";
  function fpiHealth(fpi, today) {
    if (!fpi) return "Not matched in NSDL register";
    var days = Math.round((Date.parse(String(fpi.validUpto).slice(0, 10)) - Date.parse(today)) / 864e5);
    if (isNaN(days)) return "No expiry date listed";
    return days < 0 ? "Expired" : days <= 180 ? "Expires soon" : "Valid";
  }
  var link = function (u) { return /^https:\/\//i.test(u || "") ? ' <a href="' + safeUrl(u) + '" target="_blank" rel="noopener">source ↗</a>' : ""; };
  var item = function (f, label) {
    var head = label || f.name;
    return "<li>" + (head ? "<b>" + esc(head) + "</b>: " : "") + esc(f.value) + ' <span class="ts-src">' + (f.as_of ? "as of " + esc(dmy(f.as_of)) : "") + link(f.url) + "</span></li>";
  };
  var block = function (title, items, empty) {
    return "<section><h2>" + title + "</h2>" + (items.length ? "<ul>" + items.join("") + "</ul>" : '<p class="ts-none">' + (empty || "Not found") + "</p>") + "</section>";
  };
  function html(row, fpi) {
    var b = row.brief || {}, list = function (k) { return (b[k] || []).map(function (f) { return item(f); }); };
    var health = fpiHealth(fpi, new Date().toISOString().slice(0, 10));
    var detail = fpi ? [fpi.category ? "Category " + fpi.category : "", fpi.country, fpi.status, fpi.validUpto ? "valid to " + dmy(fpi.validUpto) : ""].filter(Boolean).join(" · ") : "";
    var basics = [["founded", "Founded"], ["hq", "Headquarters"], ["business", "What they do"], ["aum", "Assets under management"], ["revenue", "Revenue"], ["valuation", "Valuation"]].map(function (k) {
      var f = (b.basics || {})[k[0]]; return f ? item(f, k[1]) : "<li><b>" + k[1] + "</b>: Not found</li>";
    });
    var points = (b.talking_points || []).map(function (t) { return "<li>" + esc(t.text) + ' <span class="ts-src">' + link(t.based_on) + "</span></li>"; });
    return '<section class="ts-brief" aria-label="Research brief"><p class="ts-none">Researched ' + esc(dmy(row.researched_at)) + " by Claude. Check the source before quoting a figure.</p>" +
      '<section><h2>FPI health check</h2><p class="ts-health" data-h="' + esc(health) + '"><b>' + health + "</b>" + (detail ? " · " + esc(detail) : "") + "</p></section>" +
      block("Talking points <small>Suggested by Claude</small>", points) +
      block("Red flags", list("red_flags"), "None found in sources searched") +
      block("Company basics", basics) + block("Global leadership", list("leadership")) + block("India presence", list("india_offices")) +
      block("India team", list("india_team")) + block("India investments and deals", list("india_deals")) + block("Latest news", list("news")) + "</section>";
  }
  window.ictBrief = { fpiHealth: fpiHealth, html: html };
})();
