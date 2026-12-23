/* Sign-in with Clerk. Loaded only after someone presses "Sign in" (or opens /?owner). Who may read private data is
   decided by the database (is_admin), not by this file. The key below is Clerk's publishable key, which is meant to be public. */
(function () {
  "use strict";
  var HOST = "https://clerk.indiancapitaltracker.com", PUBLISHABLE = "pk_live_Y2xlcmsuaW5kaWFuY2FwaXRhbHRyYWNrZXIuY29tJA";
  var slot = document.getElementById("signin-box");
  function js(src, key) {
    return new Promise(function (ok, no) {
      var s = document.createElement("script"); s.src = src; s.crossOrigin = "anonymous"; if (key) s.setAttribute("data-clerk-publishable-key", key);
      s.onload = ok; s.onerror = function () { no(new Error("could not load " + src)); }; document.head.appendChild(s);
    });
  }
  function box(label) {
    var old = document.getElementById("owner-box"); if (old) old.remove();
    var b = document.createElement("div"); b.id = "owner-box"; b.setAttribute("role", "dialog"); b.setAttribute("aria-label", label);
    b.style.cssText = "position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px;overflow:auto;background:rgba(5,8,13,.92);color:#E2E8F0";
    var x = document.createElement("button"); x.type = "button"; x.className = "reset"; x.textContent = "Close"; x.onclick = function () { b.remove(); };
    var body = document.createElement("div"); b.appendChild(body); b.appendChild(x); document.body.appendChild(b); return body;
  }
  function signOut() {
    try { localStorage.removeItem("ict-owner-signin"); localStorage.removeItem("ict-member"); } catch (e) {}
    Clerk.signOut().then(function () { location.href = "/"; });
  }
  // The weekly email switch. Set true once the steps in pipeline/digest/README.md are done; until then nobody sees it.
  var WEEKLY_EMAIL = false;
  function weeklyCall(on) {
    return Clerk.session.getToken().then(function (t) {
      return fetch(SUPABASE_URL + "/rest/v1/rpc/set_weekly_email", { method: "POST", headers: { apikey: KEY, Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify(on == null ? {} : { p_on: on }) });
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.message || "Could not save. Try again."); return j; }); });
  }
  function weeklyBox(mail) {
    var b = box("Weekly email");
    b.innerHTML = '<h2>Weekly email</h2><p style="max-width:44ch">One short email each Saturday: foreign money, top deals, sectors, rule changes and dates ahead. Free. Stop it here, or with the link in every email.</p><label style="display:flex;gap:10px;align-items:center;min-height:44px"><input type="checkbox" disabled> <span></span></label><p role="status"></p>';
    var tick = b.querySelector("input"), msg = b.querySelector("[role=status]");
    b.querySelector("span").textContent = "Send the weekly email to " + mail;
    weeklyCall().then(function (on) { tick.checked = on; tick.disabled = false; tick.focus(); }).catch(function (e) { msg.textContent = e.message; });
    tick.onchange = function () {
      var want = tick.checked; tick.disabled = true; msg.textContent = "Saving…";
      weeklyCall(want).then(function (on) { tick.checked = on; msg.textContent = on ? "Saved. It arrives on Saturdays." : "Saved. The weekly email is off."; })
        .catch(function (e) { tick.checked = !want; msg.textContent = e.message; }).then(function () { tick.disabled = false; tick.focus(); });
    };
  }
  function showSignedIn() {
    var u = Clerk.user, who = (u.primaryEmailAddress && u.primaryEmailAddress.emailAddress) || "your account";
    var out = document.createElement("button"); out.type = "button"; out.className = "link"; out.textContent = "Sign out"; out.onclick = signOut;
    slot.textContent = "Signed in as " + who + " · ";
    if (WEEKLY_EMAIL) { var wk = document.createElement("button"); wk.type = "button"; wk.className = "link"; wk.textContent = "Weekly email"; wk.onclick = function () { weeklyBox(who); }; slot.append(wk, " · "); }
    var mine = document.createElement("button"); mine.type = "button"; mine.className = "link"; mine.textContent = "My details"; mine.onclick = function () { profile().then(askDetails).catch(function (e) { box("My details").textContent = e.message; }); };
    if (LOGIN_REQUIRED && !auth.admin) slot.append(mine, " · ");
    slot.appendChild(out);
  }
  // ---- Who are you: asked once after the first sign-in, changed any time under "My details". ----
  var NOTICE = "2026-12-23";   // the date on privacy.html; change both together
  var KINDS = ["Custodian or bank", "Law or tax firm", "Fund administrator", "Fund or asset manager", "Investment bank or adviser", "Company or startup", "Media or research", "Student", "Other"];
  function rpc(name, body) {
    return Clerk.session.getToken().then(function (t) {
      return fetch(SUPABASE_URL + "/rest/v1/rpc/" + name, { method: "POST", headers: { apikey: KEY, Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
    }).then(function (r) { return r.text().then(function (t) { var j = t ? JSON.parse(t) : null; if (!r.ok) throw new Error((j && j.message) || "Could not save. Try again."); return j; }); });
  }
  function profile() { return rpc("my_profile"); }
  function askDetails(old) {
    if (document.getElementById("gate")) document.getElementById("gate").remove();
    var u = Clerk.user, v = old || { name: u.fullName || "" }, back = document.activeElement, d = document.createElement("div"), rest = Array.from(document.body.children).filter(function (x) { return !x.inert; });
    d.id = "gate"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "me-t");
    var field = function (id, label, max, auto) { return '<label for="me-' + id + '">' + label + '</label><input id="me-' + id + '" required minlength="2" maxlength="' + max + '" autocomplete="' + auto + '" value="' + esc(v[id] || "") + '">'; };
    d.innerHTML = '<form class="gate-card me"><div class="gate-pitch"><h2 id="me-t">' + (old ? "My details" : "One last step") + "</h2><p>" + (old ? "Change what you told us." : "Tell us who you are. You are asked only once.") + "</p></div>" +
      field("name", "Your name", 80, "name") + field("firm", "Firm", 120, "organization") +
      '<label for="me-kind">Kind of firm</label><select id="me-kind" required><option value="">Choose one</option>' + KINDS.map(function (k) { return "<option" + (k === v.kind ? " selected" : "") + ">" + k + "</option>"; }).join("") + "</select>" +
      field("role", "Your role", 80, "organization-title") +
      '<label class="me-tick"><input type="checkbox" id="me-contact"' + (v.may_contact ? " checked" : "") + '><span>You may contact me about this product. Optional, and I can change it later.</span></label>' +
      '<p role="status"></p><button type="submit" class="gate-go">Save</button><p class="gate-fine">Only the site owner sees this. <a href="/privacy.html" target="_blank" rel="noopener">Privacy notice</a></p>' +
      '<button type="button" class="link gate-x">' + (old ? "Close" : "Sign out") + "</button></form>";
    var close = function () { d.remove(); rest.forEach(function (x) { x.inert = false; }); if (back && back.focus) back.focus(); };
    var get = function (id) { return d.querySelector("#me-" + id); }, msg = d.querySelector("[role=status]"), go = d.querySelector(".gate-go");
    rest.forEach(function (x) { x.inert = true; });
    d.querySelector(".gate-x").onclick = old ? close : signOut;
    d.querySelector("form").onsubmit = function (e) {
      e.preventDefault(); go.disabled = true; msg.textContent = "Saving…";
      rpc("save_profile", { p_name: get("name").value, p_firm: get("firm").value, p_kind: get("kind").value, p_role: get("role").value, p_contact: get("contact").checked, p_notice: NOTICE, p_email: (u.primaryEmailAddress && u.primaryEmailAddress.emailAddress) || null })
        .then(close).catch(function (x) { msg.textContent = x.message; go.disabled = false; });
    };
    document.body.append(d); get("name").focus();
  }
  var ready = js(HOST + "/npm/@clerk/ui@1/dist/ui.browser.js")
    .then(function () { return js(HOST + "/npm/@clerk/clerk-js@6/dist/clerk.browser.js", PUBLISHABLE); })
    .then(function () { return Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } }); });
  // Clerk's form in the site's own colours, so it can sit on the dark sign-in screen.
  var OPTIONS = {
    appearance: { options: { socialButtonsPlacement: "bottom" }, layout: { socialButtonsPlacement: "bottom" },
      variables: { colorPrimary: "#34D399", colorPrimaryForeground: "#04121F", colorBackground: "#0B111B", colorForeground: "#F1F5F9", colorMutedForeground: "#A8B3C4", colorInput: "#121B2A", colorInputForeground: "#F8FAFC", colorNeutral: "#E2E8F0", borderRadius: "10px" } },
    withSignUp: true, forceRedirectUrl: location.origin + "/", signUpForceRedirectUrl: location.origin + "/"
  };
  // Puts the form straight into the sign-in screen. Returns false when the visitor is already signed in.
  window.ictMountSignIn = function (node) {
    return ready.then(function () {
      if (Clerk.user || !node.isConnected) return false;
      sessionStorage.setItem("ict-just-signed-in", "1");
      Clerk.mountSignIn(node, OPTIONS); return true;
    });
  };
  window.ictSignIn = function () {
    ready.then(function () {
      if (!Clerk.user) sessionStorage.setItem("ict-just-signed-in", "1");
      if (!Clerk.user) Clerk.mountSignIn(box("Sign in"), OPTIONS);
    }).catch(function (e) { box("Sign in problem").textContent = "Sign-in did not load: " + e.message; });
  };
  // Settled once we know who is here; the tear sheet waits for this before asking for a saved brief.
  window.ictSession = ready.then(function () {
    if (!Clerk.user) {   // signed out or expired: lock again
      try { localStorage.removeItem("ict-member"); } catch (e) {}
      if (!authAllowed(state.tab)) setTab(state.tab);
      return;
    }
    showSignedIn();
    var next = null; var gate = document.getElementById("gate"); if (gate) gate.remove();
    try { localStorage.setItem("ict-member", "1"); next = localStorage.getItem("ict-next"); localStorage.removeItem("ict-next"); } catch (e) {}
    if (next && next.indexOf("/companies/") === 0) ictCompany.open(decodeURIComponent(next.split("/").pop()), { push: true });
    else if (next && next.charAt(0) === "/") openTearSheet(decodeURIComponent(next.split("/").pop()), { slug: true, push: true });
    else if (next) setTab(next);
    auth.session = { clerk: true, access_token: "", expires_at: 4e12, user: { id: Clerk.user.id, user_metadata: {} } };
    // Only the owner keeps a session in the app: notes and activity are still keyed to the old accounts.
    // Jump to My one-pager only straight after signing in, not on every later visit (it moved the owner mid-click).
    var fresh = sessionStorage.getItem("ict-just-signed-in"); sessionStorage.removeItem("ict-just-signed-in");
    return authAdmin().then(function () { if (!auth.admin) {
      auth.session = null; adminUi();
      // If the question cannot be read or saved, nobody is kept out because of it.
      if (LOGIN_REQUIRED) return profile().then(function (p) { if (!p) askDetails(null); }).catch(function (e) { console.warn("Details not asked:", e.message); });
    } else if (fresh) setTab("investors"); });
  }).catch(function (e) { console.warn("Sign-in did not load:", e.message); });
})();
