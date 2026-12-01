/* =====================================================================
   MECABOT · performa/fx.js  —  mesin latar (partikel/konstelasi) + sorot kursor
   Dimuat OTOMATIS hanya bila tier memerlukan (Medium: digambar sekali / High, Super High: hidup).
   Pada tier Low file ini TIDAK diunduh dan tidak ada listener/loop yang berjalan.
   Antarmuka:  MecabotFX.init({S, Q, onSlow})  ·  .engine()  ·  .stop()  ·  .reseed()  ·  .draw()
   ===================================================================== */
(function() {
  'use strict';
  var $ = function(id) { return document.getElementById(id); };
  var S = null, Q = null, ctx = null;
  // ---------- kanvas partikel ----------
  var cv = $('bg-cv'), cx = cv.getContext('2d'), W = 0, H = 0, dpr = 1, parts = [], raf = 0, lastDraw = 0, mouse = { x: -1e4, y: -1e4 };
  var sprites = {}, rafCount = 0, rateT = performance.now(), badWin = 0, bootT = performance.now(), fpsNow = 0;
  function cssRGB(n, d) { var v = getComputedStyle(document.body).getPropertyValue(n).trim(); return v || d; }
  function mkSprite(rgb) {
    var c = document.createElement('canvas'); c.width = c.height = 32; var x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(' + rgb + ',1)'); g.addColorStop(.25, 'rgba(' + rgb + ',.55)'); g.addColorStop(1, 'rgba(' + rgb + ',0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return c;
  }
  function palette() {
    var light = document.body.classList.contains('light');
    return [light ? '154,116,20' : '230,196,110', cssRGB('--g-rgb', '63,185,80'), light ? '90,100,130' : '235,240,255'];
  }
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, S.q === 'ultra' ? 2 : 1.25); W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function seed() {
    var cfg = Q[S.q], n = Math.round(cfg.n * (innerWidth < 720 ? .5 : 1)), pal = palette(), stars = S.bg === 'konstelasi';
    sprites = pal.map(mkSprite); parts = [];
    for (var i = 0; i < n; i++) parts.push({ x: Math.random() * W, y: Math.random() * H, r: stars ? .7 + Math.random() * 1.3 : 1.2 + Math.random() * 2.6,
      vx: (Math.random() - .5) * (stars ? .22 : .1), vy: stars ? (Math.random() - .5) * .22 : -(.06 + Math.random() * .22), a: .25 + Math.random() * .6, tw: Math.random() * 6.28, c: i % 7 === 0 ? 1 : (i % 11 === 0 ? 2 : 0) });
  }
  function frame(animate, t) {
    cx.clearRect(0, 0, W, H);
    var stars = S.bg === 'konstelasi', light = document.body.classList.contains('light'), i, p, j, q, dx, dy, d, inter = S.q === 'ultra';
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      if (animate) {
        p.x += p.vx; p.y += p.vy; p.tw += .02;
        if (inter) { dx = p.x - mouse.x; dy = p.y - mouse.y; d = dx * dx + dy * dy; if (d < 22500 && d > 1) { d = Math.sqrt(d); p.x += dx / d * (150 - d) * .004 * (stars ? -1 : 1); p.y += dy / d * (150 - d) * .004 * (stars ? -1 : 1); } }
        if (p.x < -10) p.x = W + 10; else if (p.x > W + 10) p.x = -10; if (p.y < -10) p.y = H + 10; else if (p.y > H + 10) p.y = -10;
      }
      var al = p.a * (.65 + .35 * Math.sin(p.tw)) * (light ? .55 : 1), s = p.r * (stars ? 3.2 : 5);
      cx.globalAlpha = al; cx.drawImage(sprites[p.c], p.x - s, p.y - s, s * 2, s * 2);
    }
    if (stars) {
      cx.lineWidth = .7; var lim = S.q === 'ultra' ? 120 : 95, base = light ? '120,95,30' : '226,200,140';
      for (i = 0; i < parts.length; i++) {
        for (j = i + 1; j < parts.length; j++) {
          dx = parts[i].x - parts[j].x; if (dx > lim || dx < -lim) continue; dy = parts[i].y - parts[j].y; if (dy > lim || dy < -lim) continue;
          d = Math.sqrt(dx * dx + dy * dy); if (d < lim) { cx.globalAlpha = (1 - d / lim) * (light ? .22 : .28); cx.strokeStyle = 'rgb(' + base + ')'; cx.beginPath(); cx.moveTo(parts[i].x, parts[i].y); cx.lineTo(parts[j].x, parts[j].y); cx.stroke(); }
        }
        if (inter) { dx = parts[i].x - mouse.x; dy = parts[i].y - mouse.y; d = Math.sqrt(dx * dx + dy * dy); if (d < 160) { cx.globalAlpha = (1 - d / 160) * .5; cx.strokeStyle = 'rgb(' + cssRGB('--g-rgb', '63,185,80') + ')'; cx.beginPath(); cx.moveTo(parts[i].x, parts[i].y); cx.lineTo(mouse.x, mouse.y); cx.stroke(); } }
      }
    }
    cx.globalAlpha = 1;
  }
  function loop(t) {
    raf = requestAnimationFrame(loop);
    rafCount++;
    if (t - rateT >= 1000) {
      fpsNow = Math.round(rafCount * 1000 / (t - rateT)); rafCount = 0; rateT = t;
      var fb = $('q-fps'); if (fb) fb.textContent = '≈ ' + fpsNow + ' fps';
      if (!document.hidden && t - bootT > 4000 && Q[S.q].canvas === 'live') { badWin = fpsNow < 22 ? badWin + 1 : 0; if (badWin >= 3) { badWin = 0; ctx.onSlow(); } }
    }
    var cfg = Q[S.q], fps = (cfg.fps && innerWidth < 720) ? Math.min(cfg.fps, 30) : cfg.fps; if (fps && t - lastDraw < 1000 / fps - 2) return; lastDraw = t;
    frame(true, t);
  }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  function engine() {
    stop(); var cfg = Q[S.q], active = cfg.canvas !== 'none' && S.bg !== 'polos' && S.bg !== 'mesh';
    cv.style.display = active ? '' : 'none'; if (!active) return;
    resize(); seed();
    if (cfg.canvas === 'static') { frame(false, 0); return; }
    badWin = 0; bootT = performance.now(); rateT = bootT; rafCount = 0; raf = requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', function() { if (!S) return; if (document.hidden) stop(); else if (Q[S.q].canvas === 'live') engine(); });
  var rt; window.addEventListener('resize', function() { clearTimeout(rt); rt = setTimeout(function() { if (S && cv.style.display !== 'none') engine(); }, 180); });

  // ---------- sorot kursor + kilau kartu ----------
  var spot = $('bg').querySelector('.spot'), pm = null;
  window.addEventListener('pointermove', function(e) {
    if (!S) return; mouse.x = e.clientX; mouse.y = e.clientY; if (pm || !Q[S.q].fx) return; pm = e;
    requestAnimationFrame(function() {
      var ev = pm; pm = null; if (S.q === 'ultra') spot.style.transform = 'translate3d(' + ev.clientX + 'px,' + ev.clientY + 'px,0)';
      var c = ev.target.closest && ev.target.closest('.form-card,.summary-card,.stat-card,.month-card,.detail-card');
      if (c) { var r = c.getBoundingClientRect(); c.style.setProperty('--px', (ev.clientX - r.left) + 'px'); c.style.setProperty('--py', (ev.clientY - r.top) + 'px'); }
    });
  }, { passive: true });
  window.addEventListener('pointerleave', function() { mouse.x = mouse.y = -1e4; });

  function reseed() { if (!S || cv.style.display === 'none') return; seed(); if (Q[S.q].canvas === 'static') frame(false, 0); }
  function release() { stop(); cv.width = 1; cv.height = 1; parts = []; sprites = {}; }
  window.MecabotFX = {
    init: function(c) { ctx = c; S = c.S; Q = c.Q; },
    engine: engine, stop: stop, reseed: reseed, release: release
  };
})();
