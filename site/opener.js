// Opener: globe with beams into India. Shown on the first visit of each calendar day; skipped for reduced motion.
(function () {
  const op = document.getElementById("opener");
  if (!op) return;

  const cv = document.getElementById("op-canvas"), cx = cv.getContext("2d");
  const HUBS = [[-0.1, 51.5, "London"], [55.3, 25.2, "Dubai"], [103.8, 1.3, "Singapore"], [139.7, 35.7, "Tokyo"]];
  const WORLD = ICT_WORLD;
  const CITIES = [[72.9, 19.1], [77.6, 13.0], [77.2, 28.6]];                 // Mumbai, Bengaluru, Delhi
  const INDIA = ICT_INDIA;
  const L0 = 60, F0 = 20, rad = (d) => d * Math.PI / 180;
  let W = 0, H = 0, R = 0, GX = 0, GY = 0, t = 0, raf = 0, done = false;

  // Orthographic projection: [screen x, screen y, on the visible side of the globe].
  const P = (lo, la) => {
    const l = rad(lo - L0), f = rad(la), f0 = rad(F0);
    const cosc = Math.sin(f0) * Math.sin(f) + Math.cos(f0) * Math.cos(f) * Math.cos(l);
    return [GX + R * Math.cos(f) * Math.sin(l), GY - R * (Math.cos(f0) * Math.sin(f) - Math.sin(f0) * Math.cos(f) * Math.cos(l)), cosc > 0];
  };
  const trace = (c, pts, close) => { c.beginPath(); let pen = false; pts.forEach(([a, b, v]) => { if (v) { pen ? c.lineTo(a, b) : c.moveTo(a, b); pen = true; } else pen = false; }); if (close) c.closePath(); };
  // For filled shapes: a hidden point is pinned to the globe's edge so fills stay inside the disc.
  const PE = (lo, la) => { const q = P(lo, la); if (q[2]) return q; const dx = q[0] - GX, dy = q[1] - GY, d = Math.hypot(dx, dy) || 1; return [GX + dx / d * R, GY + dy / d * R, true]; };
  const layer = document.createElement("canvas"), lx = layer.getContext("2d");

  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = op.clientWidth; H = op.clientHeight;
    cv.width = layer.width = W * dpr; cv.height = layer.height = H * dpr;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); lx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (W >= 768) { R = Math.min(W * 0.36, H * 0.52); GX = W * 0.68; GY = H * 0.56; }
    else { R = Math.min(W * 0.46, H * 0.3); GX = W / 2; GY = H * 0.7; }
    paintGlobe();
  }

  // Globe, graticule, continents and India: drawn once per size, then copied each frame.
  function paintGlobe() {
    const c = lx;
    c.clearRect(0, 0, W, H);
    const g0 = c.createRadialGradient(GX - 60, GY - 120, 40, GX, GY, R);
    g0.addColorStop(0, "rgba(40,70,120,.35)"); g0.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g0; c.beginPath(); c.arc(GX, GY, R, 0, 7); c.fill();
    c.strokeStyle = "rgba(255,255,255,.07)"; c.lineWidth = 1;
    for (let lo = -180; lo < 180; lo += 15) { const pts = []; for (let la = -80; la <= 80; la += 4) pts.push(P(lo, la)); trace(c, pts, false); c.stroke(); }
    for (let la = -75; la <= 75; la += 15) { const pts = []; for (let lo = -180; lo <= 180; lo += 4) pts.push(P(lo, la)); trace(c, pts, false); c.stroke(); }
    c.save(); c.beginPath(); c.arc(GX, GY, R, 0, 7); c.clip();
    c.fillStyle = "rgba(255,255,255,.07)"; c.strokeStyle = "rgba(255,255,255,.16)"; c.lineWidth = .6;
    WORLD.forEach((ring) => { if (!ring.some((p) => P(p[0], p[1])[2])) return; trace(c, ring.map((p) => PE(p[0], p[1])), true); c.fill(); c.stroke(); });
    c.fillStyle = "rgba(111,149,255,.22)"; c.strokeStyle = "rgba(255,255,255,.5)"; c.lineWidth = 1;
    INDIA.forEach((ring) => { trace(c, ring.map((p) => PE(p[0], p[1])), true); c.fill(); c.stroke(); });
    c.restore();
    c.strokeStyle = "rgba(111,149,255,.35)"; c.beginPath(); c.arc(GX, GY, R, 0, 7); c.stroke();
  }

  function draw() {
    cx.clearRect(0, 0, W, H);
    cx.drawImage(layer, 0, 0, W, H);
    const cities = CITIES.map((c) => P(c[0], c[1]));
    cx.globalCompositeOperation = "lighter";
    HUBS.forEach((h, hi) => {
      const hp = P(h[0], h[1]); if (!hp[2]) return;
      cities.forEach((cp, ci) => {
        if (!cp[2]) return;
        const mx = (hp[0] + cp[0]) / 2, my = (hp[1] + cp[1]) / 2;
        const dx = mx - GX, dy = my - GY, d = Math.hypot(dx, dy) || 1;
        const qx = mx + dx / d * 60, qy = my + dy / d * 60;
        const grad = cx.createLinearGradient(hp[0], hp[1], cp[0], cp[1]);
        grad.addColorStop(0, "rgba(255,209,102,0)"); grad.addColorStop(1, "rgba(255,209,102,.5)");
        cx.strokeStyle = grad; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(hp[0], hp[1]); cx.quadraticCurveTo(qx, qy, cp[0], cp[1]); cx.stroke();
        const s = (t * 0.006 + hi * 0.17 + ci * 0.31) % 1, u = 1 - s;
        cx.fillStyle = "rgba(255,230,160,.95)"; cx.beginPath();
        cx.arc(u * u * hp[0] + 2 * u * s * qx + s * s * cp[0], u * u * hp[1] + 2 * u * s * qy + s * s * cp[1], 2.2, 0, 7); cx.fill();
      });
    });
    cx.globalCompositeOperation = "source-over";
    cx.font = "500 12px Geist, system-ui, sans-serif"; cx.textBaseline = "middle";
    HUBS.forEach((h) => {
      const hp = P(h[0], h[1]); if (!hp[2]) return;
      cx.fillStyle = "rgba(111,149,255,.95)"; cx.beginPath(); cx.arc(hp[0], hp[1], 3, 0, 7); cx.fill();
      // Keep labels on screen: put them left of the dot near the right edge.
      const tw = cx.measureText(h[2]).width, left = hp[0] + 7 + tw > W - 8;
      cx.fillStyle = "rgba(245,245,247,.75)"; cx.fillText(h[2], left ? hp[0] - 7 - tw : Math.max(hp[0] + 7, 8), hp[1]);
    });
    cities.forEach((cp) => { if (cp[2]) { cx.fillStyle = "rgba(255,209,102,.95)"; cx.beginPath(); cx.arc(cp[0], cp[1], 3.5, 0, 7); cx.fill(); } });
    t++; raf = requestAnimationFrame(draw);
  }

  // Live figure: NSDL's latest daily FPI net flow. Nothing is shown if it does not load.
  async function figures() {
    try {
      const rows = await api("fpi_flows?select=day,net_cr&route=eq.Total&order=day.desc&limit=1");
      const fpi = rows[0];
      if (!fpi || fpi.net_cr == null) return;
      const n = +fpi.net_cr, day = safeDate(fpi.day).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
      const el = document.getElementById("op-fpi"), b = document.createElement("b");
      b.textContent = (n >= 0 ? "Net inflow " : "Net outflow ") + fmtUsd(usdMOf(Math.abs(n)));
      el.textContent = ""; el.append("Foreign portfolio investors (NSDL), " + day, b);
      document.getElementById("op-ticker").textContent = "FPI net flow " + (n >= 0 ? "+" : "−") + fmtUsd(usdMOf(Math.abs(n))) + "   ·   NSDL   ·   " + day;
    } catch {}
  }

  function dismiss() {
    if (done) return;
    done = true;
    try { localStorage.setItem("ict-opener-last", String(Date.now())); localStorage.removeItem("ict-opener-seen"); } catch {}
    op.classList.add("out");
    setTimeout(() => { cancelAnimationFrame(raf); op.remove(); }, 750);
  }

  size(); window.addEventListener("resize", size);
  draw(); figures();
  // Closes by itself after 2 seconds (the data loads underneath meanwhile), or earlier on a click. The Enter button gets focus so
  // keyboard users can close it too.
  op.addEventListener("click", dismiss);
  setTimeout(dismiss, 2000);
  document.getElementById("op-enter").focus({ preventScroll: true });
})();
