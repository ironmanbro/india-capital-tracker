/* Owner's lead list (Investors tab). The database only answers the signed-in owner; this just draws it. */
(function () {
  "use strict";
  var PAGE = 50, shown = PAGE, seq = 0, timer;
  function query(box) {
    var q = box.querySelector("#ld-q").value.replace(/[*%,()\\]/g, " ").trim(), src = box.querySelector("#ld-src").value;
    var path = "custody_leads?select=*&order=total_usd_mn.desc,deals.desc,id.asc&limit=" + (shown + 1);
    if (q) path += "&investor=ilike." + encodeURIComponent("*" + q + "*");
    if (src === "fdi") path += "&source=like.FDI*";
    if (src === "ipo") path += "&source=like.IPO*";
    if (src === "ipof") path += "&source=like.IPO*&likely_foreign=eq.likely";
    return path;
  }
  function row(r) {
    var money = +r.total_usd_mn ? "US$ " + (+r.total_usd_mn).toLocaleString("en-US") + " mn" : "";
    return "<li><b>" + esc(r.investor) + "</b>" + (r.read_by_ocr ? " (scanned: check spelling)" : "") + "<br>" +
      esc([r.source, r.country, money, r.deals + (r.deals === 1 ? " deal" : " deals"), r.latest_date].filter(Boolean).join(" · ")) +
      "<br>" + esc(r.indian_companies || "") + (/^https:\/\//.test(r.link || "") ? ' <a href="' + safeUrl(r.link) + '" target="_blank" rel="noopener">source ↗</a>' : "") + "</li>";
  }
  function draw(box) {
    var mine = ++seq, msg = box.querySelector("#ld-msg");
    authRest(query(box)).then(function (rows) {
      if (mine !== seq) return; // a slower, older search must not overwrite a newer one
      box.querySelector("ul").innerHTML = rows.slice(0, shown).map(row).join("");
      box.querySelector("#ld-more").hidden = rows.length <= shown;
      msg.textContent = rows.length ? "" : "No leads match.";
    }).catch(function (e) { msg.textContent = "Could not load leads: " + e.message; });
  }
  function panel(box) {
    if (!box.firstChild) {
      box.innerHTML = '<details><summary><b>My leads</b> (only you can see this)</summary>' +
        '<div class="filters"><input type="text" id="ld-q" placeholder="Search leads…" aria-label="Search leads" autocomplete="off">' +
        '<select id="ld-src" aria-label="Lead source"><option value="">All sources</option><option value="fdi">FDI investors</option><option value="ipo">IPO anchor investors</option><option value="ipof">IPO anchors, likely foreign</option></select></div>' +
        '<p class="sub" id="ld-msg" role="status"></p><ul class="sub" style="line-height:1.5;display:grid;gap:10px"></ul><button type="button" class="link" id="ld-more" hidden>Show more</button></details>';
      box.querySelector("#ld-q").oninput = function () { clearTimeout(timer); timer = setTimeout(function () { shown = PAGE; draw(box); }, 300); };
      box.querySelector("#ld-src").onchange = function () { shown = PAGE; draw(box); };
      box.querySelector("#ld-more").onclick = function () { shown += PAGE; draw(box); };
      box.querySelector("details").ontoggle = function () { if (this.open) draw(box); };
    }
  }
  window.ictLeads = { panel: panel };
})();
