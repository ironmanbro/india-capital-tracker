/* Investor research brief: what the Claude research task found, shown on the tear sheet to the owner only.
   Every line carries its source; anything missing says so. */
(function () {
  "use strict";
  function fpiHealth(fpi, today) {
    if (!fpi) return "Not matched in NSDL register";
    if (fpi.status && !/^registered$/i.test(fpi.status)) return fpi.status;
    var days = Math.round((Date.parse(String(fpi.validUpto).slice(0, 10)) - Date.parse(today)) / 864e5);
    if (isNaN(days)) return "No expiry date listed";
    return days < 0 ? "Expired" : days <= 180 ? "Expires soon" : "Valid";
  }
  var link = function (u) { return /^https:\/\//i.test(u || "") ? ' <a href="' + safeUrl(u) + '" target="_blank" rel="noopener">source ↗</a>' : ""; };
  // A fact the owner opened and confirmed. Keyed by source and wording, so changed research loses the mark.
  var shown = null, id = function (f) { return f.url + "|" + f.value; };
  var mark = function (f) {
    if (!/^https:\/\//i.test(f.url || "")) return "";   // no real source, nothing to check
    var on = (shown.checked || []).indexOf(id(f)) >= 0;
    if (!auth.admin) return on ? ' <span class="ts-ok">✓ checked</span>' : "";
    return ' <button type="button" class="ts-chk" data-chk="' + esc(id(f)) + '" aria-pressed="' + on + '">' + (on ? "✓ checked" : "mark checked") + "</button>";
  };
  var cite = function (f) { return esc(f.value) + ' <span class="ts-src">' + (f.as_of ? "as of " + esc(dmy(f.as_of)) : "") + link(f.url) + mark(f) + "</span>"; };
  var save = function (row, body) { return authRest("investor_briefs?holder_key=eq." + encodeURIComponent(row.holder_key), { method: "PATCH", headers: { Prefer: "return=minimal" }, body: body }); };
  // The owner takes a wrong brief away from members (and can put it back).
  var hideLabel = function (hidden) { return hidden ? "Hidden from members · show" : "Hide brief"; };
  addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("button[data-hide]"); if (!t || !shown) return;
    var row = shown, on = !row.hidden;
    save(row, { hidden: on }).then(function () { row.hidden = on; t.textContent = hideLabel(on); }).catch(function () { t.textContent = "not saved, try again"; });
  });
  addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("button[data-chk]"); if (!t || !shown) return;
    var row = shown, key = t.getAttribute("data-chk"), before = row.checked || [], on = before.indexOf(key) < 0;
    var paint = function (v) { document.querySelectorAll("button[data-chk]").forEach(function (x) { if (x.getAttribute("data-chk") !== key) return; x.setAttribute("aria-pressed", v); x.textContent = v ? "✓ checked" : "mark checked"; }); };
    row.checked = on ? before.concat(key) : before.filter(function (k) { return k !== key; }); paint(on);
    save(row, { checked: row.checked })
      .catch(function () { row.checked = before; paint(!on); t.textContent = "not saved, try again"; });
  });
  var item = function (f, label) {
    var head = label || f.name;
    return "<li>" + (head ? "<b>" + esc(head) + "</b>: " : "") + cite(f) + "</li>";
  };
  // cls "ts-np" keeps a long section off the one-page print.
  var block = function (title, items, empty, cls) {
    return "<section" + (cls ? ' class="' + cls + '"' : "") + "><h2>" + title + "</h2>" + (items.length ? "<ul>" + items.join("") + "</ul>" : '<p class="ts-none">' + (empty || "Not found") + "</p>") + "</section>";
  };
  function html(row, fpi) {
    shown = row;
    var b = row.brief || {}, list = function (k) { return (b[k] || []).map(function (f) { return item(f); }); };
    var health = fpiHealth(fpi, new Date().toISOString().slice(0, 10));
    var detail = fpi ? [fpi.category ? "Category " + fpi.category : "", fpi.country, fpi.status, fpi.validUpto ? "valid to " + dmy(fpi.validUpto) : ""].filter(Boolean).join(" · ") : "";
    var basics = [["founded", "Founded"], ["hq", "Headquarters"], ["business", "What they do"], ["aum", "Assets under management"], ["revenue", "Revenue"], ["valuation", "Valuation"]].map(function (k) {
      var f = (b.basics || {})[k[0]]; return "<div><dt>" + k[1] + "</dt><dd>" + (f ? cite(f) : "Not found") + "</dd></div>";
    });
    // Briefs researched before these keys existed lack them altogether.
    var funds = (b.funds || []).map(function (f) {
      var bits = [f.fund, f.closed_year ? "closed " + f.closed_year : "", f.raised ? "raised " + f.raised : "", f.stage].filter(Boolean).join(" · ");
      return "<li>" + cite({ value: bits, url: f.url, as_of: f.as_of }) + "</li>";
    });
    var strategy = b.strategy ? '<dl class="ts-dl">' + [["deal_size", "Deal size"], ["control", "Control"], ["style", "Style"], ["sectors", "Sectors"]].map(function (k) {
      var f = b.strategy[k[0]]; return "<div><dt>" + k[1] + "</dt><dd>" + (f ? cite(f) : "Not found") + "</dd></div>";
    }).join("") + "</dl>" : '<p class="ts-none">Not researched yet</p>';
    var today = new Date().toISOString().slice(0, 10);
    var fresh = (b.india_deals || []).concat(b.news || []).filter(function (f) { var days = (Date.parse(today) - Date.parse(f.as_of)) / 864e5; return days >= 0 && days <= 90 && f.as_of !== String(row.researched_at).slice(0, 10); })   // undated facts carry the research day: not news
      .sort(function (x, y) { return x.as_of < y.as_of ? 1 : -1; })[0];
    var why = [fresh ? dmy(fresh.as_of) + ": " + fresh.value : "", health === "Expired" || health === "Expires soon" ? "FPI registration: " + health.toLowerCase() : ""].filter(Boolean);
    var family = (b.related || []).map(function (f) { return item(f, f.name + " (" + f.grade + ")"); });
    var points = (b.talking_points || []).map(function (t) { return "<li>" + esc(t.text) + ' <span class="ts-src">' + link(t.based_on) + "</span></li>"; });
    return '<section class="ts-brief" aria-label="Research brief"><p class="ts-none">Researched ' + esc(dmy(row.researched_at)) + " by Claude. Check the source before quoting a figure." + (auth.admin ? ' <button type="button" class="ts-chk" data-hide>' + hideLabel(row.hidden) + "</button>" : "") + "</p>" +
      (why.length ? '<p class="ts-why"><b>Why call now</b> ' + why.map(esc).join(" · ") + "</p>" : "") +
      '<section><h2>FPI health check</h2><p class="ts-health" data-h="' + esc(health) + '"><b>' + esc(health) + "</b>" + (detail ? " · " + esc(detail) : "") + "</p></section>" +
      (auth.admin ? block("Talking points <small>Suggested by Claude</small>", points, "", "ts-np") : "") +
      "<section><h2>Strategy</h2>" + strategy + "</section>" + block("Funds", funds, b.funds ? "Not found" : "Not researched yet", "ts-funds") +
      block("Red flags", list("red_flags"), "None found in sources searched", "ts-flags") +
      (family.length ? '<section class="ts-np"><h2>Related entities <small>India family</small></h2><p class="ts-root">' + esc(row.name || "This investor") + '</p><ul class="ts-tree">' + family.join("") + "</ul></section>"
        : block("Related entities", [], b.related ? "None found in sources searched" : "Not checked yet", "ts-np")) +
      '<section class="ts-np"><h2>Company basics</h2><dl class="ts-dl">' + basics.join("") + "</dl></section>" + block("Global leadership", list("leadership"), "", "ts-np") + block("India presence", list("india_offices"), "", "ts-np") +
      block("India team", list("india_team"), "", "ts-np") + block("India investments and deals", list("india_deals"), "", "ts-np") + block("Latest news", list("news"), "", "ts-np") +
      '<p class="ts-none ts-ponly">The full research brief is on the site.</p></section>';
  }
  // Signed-in users who are not the owner reach the database only through two functions, with their Clerk token.
  var member = function () { return !auth.admin && !!(window.Clerk && Clerk.session); };
  function rpc(fn, body) {
    return Clerk.session.getToken().then(function (t) {
      return fetch(SUPABASE_URL + "/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: KEY, Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
    }).then(function (res) { return res.json().then(function (j) { if (!res.ok) throw new Error(j.message || res.statusText); return j; }); });
  }
  // The saved brief for an investor, or null. Signed-out visitors never ask.
  function load(key, slug) {
    if (member()) return rpc("investor_brief", { p_key: key || null, p_slug: slug }).catch(function () { return null; });
    if (!auth.session) return Promise.resolve(null);
    // two rows mean two firms share the slug: show neither
    return authRest("investor_briefs?select=*&limit=2&" + (key ? "holder_key=eq." + encodeURIComponent(key) : "slug=eq." + encodeURIComponent(slug))).then(function (r) { return r && r.length === 1 ? r[0] : null; }).catch(function () { return null; });
  }
  // FPI register details for a name we hold no filing for: only an exact name match counts.
  function registry(name, key) {
    var first = String(name).replace(/[*%,()]/g, " ").trim().split(/\s+/)[0];
    return api("fpi_registry?select=name,country,category,status,valid_upto&name=ilike." + encodeURIComponent(first + "*") + "&limit=200").then(function (rows) {
      var r = (rows || []).find(function (x) { return invKey(x.name) === key; });
      return r ? { category: r.category, country: r.country, status: r.status, validUpto: r.valid_upto } : null;
    }).catch(function () { return null; });
  }
  // Resolves to a message for the owner.
  // key and slug are passed from a tear sheet, so the brief lands on that same page.
  function request(name, key, slug) {
    name = String(name || "").trim(); key = key || (name.length > 1 ? invKey(name) : "");
    if (!key) return Promise.resolve("Type the investor's name.");
    if (member()) {
      var mail = Clerk.user && Clerk.user.primaryEmailAddress && Clerk.user.primaryEmailAddress.emailAddress;
      return rpc("request_research", { p_name: name, p_key: key, p_slug: slug || ictInvestor.slugOf(key), p_email: mail || null }).catch(function (e) { return e.message; });
    }
    return authRest("research_requests", { method: "POST", headers: { Prefer: "return=minimal" }, body: { name: name.slice(0, 200), holder_key: key, slug: slug || ictInvestor.slugOf(key) } })
      .then(function () { return "Queued. Open Claude and press Run now on the research task."; })
      .catch(function (e) { return /duplicate key/i.test(e.message) ? "Already in the queue." : "Could not queue it: " + e.message; });
  }
  // Every investor with a brief, asked for once a session. A failed ask is tried again next time.
  var indexP;
  function index() {
    return indexP || (indexP = (member() ? rpc("brief_index") : authRest("rpc/brief_index", { method: "POST", body: {} })).catch(function () { indexP = null; return []; }));
  }
  // Hands the requests to the cards on My one-pager, and looks again each minute while something is being researched.
  var timer;
  function list(box) {
    if (!auth.admin && !member()) { clearTimeout(timer); indexP = null; window.ictReqs = window.ictIndex = null; drawPagers(); return; }   // signed out
    var rows = member() ? rpc("my_research").then(function (rows) { return (rows || []).map(function (q) { q.linked = q.brief && (q.brief.related || []).length; return q; }); })
      : Promise.all([authRest("research_requests?select=name,slug,holder_key,status,note&order=created_at.desc&limit=100"),
        authRest("research_interest?select=holder_key,email,clerk_id&order=created_at.desc&limit=200").catch(function () { return []; }),
        authRest("investor_briefs?select=holder_key,related:brief->related&limit=200").catch(function () { return []; })]).then(function (r) {
        return (r[0] || []).map(function (q) {
          q.note = [q.note].concat((r[1] || []).filter(function (i) { return i.holder_key === q.holder_key; }).map(function (i) { return "asked by " + (i.email || i.clerk_id); })).filter(Boolean).join(" · ");
          var b = (r[2] || []).find(function (x) { return x.holder_key === q.holder_key; }); q.linked = b && (b.related || []).length; return q;
        });
      });
    clearTimeout(timer);
    index().then(function (all) { window.ictIndex = all || []; drawPagers(); if (state.tab === "investors") renderInvestors(); });
    rows.then(function (rows) {
      var seen = {}; window.ictReqs = (rows || []).filter(function (q) { return !seen[q.holder_key] && (seen[q.holder_key] = true); });   // newest first: one card per name
      drawPagers();
      if (window.ictReqs.some(function (q) { return q.status === "queued"; })) timer = setTimeout(function () { if (state.tab === "investors") list(box); }, 60000);
    }).catch(function (e) { box.querySelector("#rq-msg").textContent = "Could not load requests: " + e.message; });
  }
  function panel(box) {
    if (!box.firstChild) {
      box.innerHTML = '<form class="filters"><button type="submit" class="link">Deep research the name typed above</button></form><p class="sub" id="rq-msg" role="status"></p>';
      box.querySelector("form").onsubmit = function (e) {
        e.preventDefault(); var input = document.getElementById("iq");   // the one search box on this page
        request(input.value).then(function (m) { box.querySelector("#rq-msg").textContent = m; if (/^(Queued|Already|Ready)/.test(m)) { input.value = ""; renderInvestors(); drawPagers(); } list(box); });
      };
    }
    list(box);
  }
  window.ictBrief = { fpiHealth: fpiHealth, html: html, load: load, registry: registry, request: request, panel: panel };
})();
