/* Owner sign-in with Clerk. Loaded only in a browser that has opened /?owner. Who may read private data is decided by the
   database (is_admin), not by this file. The key below is Clerk's publishable key, which is meant to be public. */
(function () {
  "use strict";
  var HOST = "https://driving-mule-9092.clerk.accounts.dev", PUBLISHABLE = "pk_test_ZHJpdmluZy1tdWxlLTkwOTIuY2xlcmsuYWNjb3VudHMuZGV2JA";
  function js(src, key) {
    return new Promise(function (ok, no) {
      var s = document.createElement("script"); s.src = src; s.crossOrigin = "anonymous"; if (key) s.setAttribute("data-clerk-publishable-key", key);
      s.onload = ok; s.onerror = function () { no(new Error("could not load " + src)); }; document.head.appendChild(s);
    });
  }
  function box(label) {
    var b = document.createElement("div"); b.id = "owner-box"; b.setAttribute("role", "dialog"); b.setAttribute("aria-label", label);
    b.style.cssText = "position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px;overflow:auto;background:rgba(5,8,13,.92);color:#E2E8F0";
    var x = document.createElement("button"); x.type = "button"; x.className = "reset"; x.textContent = "Close"; x.onclick = function () { b.remove(); };
    var body = document.createElement("div"); b.appendChild(body); b.appendChild(x); document.body.appendChild(b); return body;
  }
  function signOutButton(parent) {
    var out = document.createElement("button"); out.type = "button"; out.className = "reset"; out.textContent = "Owner sign out";
    out.onclick = function () {
      try { localStorage.removeItem("ict-owner-signin"); } catch (e) {}
      Clerk.signOut().then(function () { location.href = "/"; });
    };
    parent.appendChild(out); return out;
  }
  js(HOST + "/npm/@clerk/ui@1/dist/ui.browser.js")
    .then(function () { return js(HOST + "/npm/@clerk/clerk-js@6/dist/clerk.browser.js", PUBLISHABLE); })
    .then(function () { return Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } }); })
    .then(function () {
      if (!Clerk.user) { Clerk.mountSignIn(box("Owner sign in"), { forceRedirectUrl: location.origin + "/?owner", signUpForceRedirectUrl: location.origin + "/?owner" }); return; }
      auth.session = { clerk: true, access_token: "", expires_at: 4e12, user: { id: Clerk.user.id, user_metadata: { name: "Owner" } } };
      return authAdmin().then(function () {
        if (auth.admin) {
          var out = signOutButton(document.body); out.style.cssText = "position:fixed;right:12px;bottom:72px;z-index:999";
          setTab("investors"); return;
        }
        var body = box("Not the owner account"), p = document.createElement("p");
        p.textContent = "Signed in, but this account is not set as the owner yet. Your id: " + Clerk.user.id;
        body.appendChild(p); signOutButton(body);
      });
    })
    .catch(function (e) { box("Sign in problem").textContent = "Sign-in did not load: " + e.message; });
})();
