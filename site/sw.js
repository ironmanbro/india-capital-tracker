// Offline support for the installed app. Pages and data load from the network first, so they are current;
// when there is no signal, or the line is stuck, the last copy is shown. Only public GET requests are kept; nothing else is stored.
const CACHE = "ict-v7";   // v5 drops v4, whose data copies had been overwritten by their own timestamps (see dataFetch)
const STAMPS = "ict-stamps-v1";
const SHELL = ["/", "/app.css", "/app.js", "/extras.js", "/company.js", "/fonts/geist-latin.woff2", "/fonts/geist-mono-latin.woff2", "/manifest.webmanifest", "/favicon.svg", "/icon-192.png"];
const DATA = "https://urpphqybqmxlwhjghsmf.supabase.co/rest/v1/";
const EDGE = "/sbz/rest/v1/";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== STAMPS).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});


// Public data reads: a copy under ten minutes old is used straight away (repeat visits open instantly; the data itself refreshes hourly),
// otherwise the network answers and the copy is renewed. Offline, the last copy of any age is shown.
async function dataFetch(req) {
  // The time each copy was stored lives in a second cache, under its own address. (It used to be stored in the same cache as
  // "<url>#t", but the Cache API ignores the part after "#", so the timestamp replaced the data and every repeat visit read a number.)
  const c = await caches.open(CACHE), st = await caches.open(STAMPS), hit = await c.match(req), tk = new Request(location.origin + "/__stamp?u=" + encodeURIComponent(req.url));
  if (hit) { const t = await st.match(tk); const age = t ? Date.now() - Number(await t.text()) : Infinity; if (age < 600000) return hit; }
  try {
    const res = await fetch(req);
    if (res.ok) { c.put(req, res.clone()); st.put(tk, new Response(String(Date.now()))); }
    return res;
  } catch { if (hit) return hit; throw new Error("offline"); }
}

async function networkFirst(e, key) {
  const req = e.request, cache = await caches.open(CACHE), own = !key || key === new URL(req.url).pathname;   // only the home page itself becomes the offline home page
  let saved;
  const net = fetch(req).then((res) => { if (res.ok && own) saved = cache.put(key || req, res.clone()); return res; });
  e.waitUntil(net.then(() => saved).catch(() => {}));
  try {
    // A stuck line must not hold up files the phone already has: after 1.5 seconds the saved copy is used, and the new one is kept for next time.
    // Other pages (/terms, /investors/...) keep waiting, because their saved copy is the home page.
    const late = own && new Promise((ok) => setTimeout(() => cache.match(key || req).then(ok, () => ok()), 1500));
    return late && await Promise.race([net, late]) || await net;
  } catch {
    const hit = await cache.match(key || req);
    if (hit) return hit;
    throw new Error("offline");
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  // /data/ holds the market context file, which a workflow refreshes several times a day. Never answer it from this app's cache:
  // that would show stale data on the first view.
  if (url.origin === location.origin && /^\/data(\/|$)/.test(url.pathname)) return;
  if (url.pathname === "/unsubscribe") return;   // its address carries a private code: never keep a copy, and never as the offline home page
  // The site itself: any page address opens the cached app shell when offline.
  if (req.mode === "navigate") { e.respondWith(networkFirst(e, "/")); return; }
  // Public data reads (stories, flows): latest from the network, last copy when offline.
  // Requests carrying a sign-in token (a signed-in user's own lists) are never stored.
  if ((req.url.startsWith(DATA) || url.pathname.startsWith(EDGE)) && !req.headers.has("authorization")) { e.respondWith(dataFetch(req)); return; }
  // The site's own scripts and styles: network first, so an update shows on the first visit. Offline, the last copy.
  if (url.origin === location.origin && /\.(js|css)$/.test(url.pathname) && !url.pathname.startsWith("/vendor/")) { e.respondWith(networkFirst(e)); return; }
  // Other same-origin files (icons, scripts in /vendor): cached copy first, refreshed in the background.
  if (url.origin === location.origin) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req);
      const fresh = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || fresh;
    }));
  }
});
