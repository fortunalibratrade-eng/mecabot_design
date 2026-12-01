/* shot.js — ekspor halaman/bagian jadi foto (PNG/JPG/WebP) tanpa library luar.
   DOM -> clone bergaya terhitung -> SVG foreignObject -> canvas. Hasil SELALU berlatar (latar aurora/tema ikut terfoto) dan berlebar 1920 px (rasio desktop 16:9, tinggi bertambah bila isi lebih panjang).
   Ada pratinjau: salin gambar ke clipboard / unduh. Pengaturan (localStorage 'mecabot_shot_v1'): fmt png|jpg|webp, q 50-100, scale 1|2, preview true|false.
   API: MecabotShot.save(el, {title, sub, name, skip}, btn)   MecabotShot.capture(el, opts) -> Promise<{canvas, width, height}>   MecabotShot.cfg()
   Batasan: gambar/font dari domain lain tidak ikut, animasi dibekukan pada keadaan saat foto diambil, backdrop-filter (blur kaca) tidak dirender. */
(function() {
  'use strict';
  if (window.MecabotShot) return;

  var PROPS = ['display', 'position', 'top', 'left', 'right', 'bottom', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
    'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
    'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
    'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat', 'background-clip', '-webkit-background-clip', '-webkit-text-fill-color',
    'box-shadow', 'text-shadow', 'color', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-numeric', 'line-height', 'letter-spacing', 'text-align', 'text-transform',
    'text-decoration-line', 'text-decoration-color', 'text-overflow', 'white-space', 'word-break', 'overflow-wrap', 'overflow-x', 'overflow-y', 'opacity', 'visibility',
    'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis', 'align-items', 'align-content', 'align-self', 'justify-content', 'justify-items', 'justify-self', 'order', 'gap', 'row-gap', 'column-gap',
    'grid-template-columns', 'grid-template-rows', 'grid-column-start', 'grid-column-end', 'grid-row-start', 'grid-row-end', 'grid-auto-flow',
    'transform', 'transform-origin', 'filter', 'vertical-align', 'float', 'box-sizing', 'z-index', 'object-fit', 'list-style-type', 'border-collapse', 'border-spacing', 'table-layout',
    'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stop-color', 'stop-opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'opacity'];
  var SKIP = { SCRIPT: 1, STYLE: 1, LINK: 1, META: 1, NOSCRIPT: 1, TEMPLATE: 1, VIDEO: 1, AUDIO: 1, IFRAME: 1, OBJECT: 1, EMBED: 1 };
  var MAXPX = 15000, FW = 1920, FH = 1080, MARG = 48, PADC = 22;
  var CFGK = 'mecabot_shot_v1';

  function cfg() {
    var o = {}; try { o = JSON.parse(localStorage.getItem(CFGK) || '{}') || {}; } catch (e) {}
    return {
      fmt: (o.fmt === 'jpg' || o.fmt === 'webp') ? o.fmt : 'png',
      q: Math.max(50, Math.min(100, +o.q || 92)),
      scale: +o.scale === 1 ? 1 : 2,
      preview: o.preview !== false
    };
  }

  function cssText(el, pseudo) {
    var cs = getComputedStyle(el, pseudo || null), s = '', inl = cs.display === 'inline';
    for (var i = 0; i < PROPS.length; i++) {
      var p = PROPS[i];
      if (inl && (p === 'width' || p === 'height')) continue;
      var v = cs.getPropertyValue(p);
      if (!v) continue;
      s += p + ':' + v + ';';          // url(data:...) ikut; url lain diinline (atau dibuang) di tahap async
    }
    return s;
  }

  function pseudoNode(src, which) {
    var ps = getComputedStyle(src, which), c = ps.content;
    if (!c || c === 'none' || c === 'normal' || ps.display === 'none') return null;
    var sp = document.createElement('span'), txt = '';
    if (c.charAt(0) === '"' || c.charAt(0) === "'") txt = c.slice(1, -1).replace(/\\([0-9a-f]{1,6}) ?/gi, function(m, h) { try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return ''; } }).replace(/\\(.)/g, '$1');
    else if (/^attr\(/.test(c)) txt = src.getAttribute(c.slice(5, -1).trim()) || '';
    else if (/^url\(/.test(c)) return null;
    sp.setAttribute('style', cssText(src, which) + (ps.display === 'inline' ? '' : ''));
    if (txt) sp.textContent = txt;
    return sp;
  }

  function build(src, skipSel) {
    if (src.nodeType === 3) return src.cloneNode(false);
    if (src.nodeType !== 1 || SKIP[src.tagName.toUpperCase()]) return null;
    if (skipSel && src.matches(skipSel)) return null;
    var cs = getComputedStyle(src);
    if (cs.display === 'none' && src.tagName.toLowerCase() !== 'details') return null;
    var tag = src.tagName.toLowerCase(), dst;
    if (tag === 'canvas') {
      dst = document.createElement('img');
      try { dst.src = src.toDataURL('image/png'); } catch (e) { /* tainted */ }
      dst.setAttribute('style', cssText(src));
      return dst;
    }
    if (tag === 'img') {
      dst = document.createElement('img');
      try {
        var c = document.createElement('canvas'); c.width = src.naturalWidth || 1; c.height = src.naturalHeight || 1;
        c.getContext('2d').drawImage(src, 0, 0); dst.src = c.toDataURL('image/png');
      } catch (e) { /* lintas origin: dilewati */ }
      dst.setAttribute('style', cssText(src));
      return dst;
    }
    dst = src.cloneNode(false);
    dst.removeAttribute('id'); dst.removeAttribute('class'); dst.removeAttribute('onclick');
    for (var i = dst.attributes.length - 1; i >= 0; i--) if (/^on/i.test(dst.attributes[i].name)) dst.removeAttribute(dst.attributes[i].name);
    dst.setAttribute('style', cssText(src));
    if (tag === 'input') {
      if (src.type === 'password') dst.setAttribute('value', '••••••');
      else dst.setAttribute('value', src.value);
      if (src.checked) dst.setAttribute('checked', 'checked'); else dst.removeAttribute('checked');
      return dst;
    }
    if (tag === 'textarea') { dst.textContent = src.value; return dst; }
    if (tag === 'select') {
      var o = src.options[src.selectedIndex];
      var sp = document.createElement('span'); sp.textContent = o ? o.text : ''; sp.setAttribute('style', cssText(src)); return sp;
    }
    var pb = pseudoNode(src, '::before'); if (pb) dst.appendChild(pb);
    if (tag === 'details') {
      dst.setAttribute('open', 'open');                                    // semua isi ikut terfoto
      for (var k = src.firstChild; k; k = k.nextSibling) {
        if (k.nodeType === 1 && k.tagName.toLowerCase() === 'summary') {
          var sm = build(k, skipSel);
          if (sm) { sm.insertBefore(document.createTextNode('▾ '), sm.firstChild); dst.appendChild(sm); }
        } else { var n0 = build(k, skipSel); if (n0) dst.appendChild(n0); }
      }
    } else {
      for (var ch = src.firstChild; ch; ch = ch.nextSibling) {
        var n = build(ch, skipSel);
        if (n) dst.appendChild(n);
      }
    }
    var pa = pseudoNode(src, '::after'); if (pa) dst.appendChild(pa);
    return dst;
  }

  // url(...) non-data di style -> ubah jadi data URL (satu origin) agar ikut di SVG; gagal -> dibuang
  function inlineUrls(root) {
    var jobs = [], cache = {};
    function conv(u) {
      if (!cache[u]) cache[u] = fetch(u).then(function(r) { if (!r.ok) throw 0; return r.blob(); }).then(function(b) {
        return new Promise(function(res, rej) { var f = new FileReader(); f.onload = function() { res(f.result); }; f.onerror = rej; f.readAsDataURL(b); });
      }).catch(function() { return null; });
      return cache[u];
    }
    [].slice.call(root.querySelectorAll('[style]')).concat(root.getAttribute && root.getAttribute('style') ? [root] : []).forEach(function(n) {
      var st = n.getAttribute('style') || '';
      if (st.indexOf('url(') < 0) return;
      var re = /url\((["']?)(?!data:)([^)"']+)\1\)/g, m, found = [];
      while ((m = re.exec(st))) found.push(m[2]);
      if (!found.length) return;
      jobs.push(Promise.all(found.map(function(u) { return conv(u); })).then(function(res) {
        var i = 0;
        st = st.replace(/url\((["']?)(?!data:)([^)"']+)\1\)/g, function() { var d = res[i++]; return d ? 'url(' + d + ')' : 'none'; });
        n.setAttribute('style', st);
      }));
    });
    return Promise.all(jobs);
  }

  function opaque(c) { return c && c !== 'transparent' && !/^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$/.test(c); }
  function baseColor() {
    var bg = document.getElementById('bg'), c = bg && getComputedStyle(bg).backgroundColor;
    if (opaque(c)) return c;
    c = getComputedStyle(document.body).backgroundColor; if (opaque(c)) return c;
    c = getComputedStyle(document.documentElement).backgroundColor; if (opaque(c)) return c;
    c = (getComputedStyle(document.documentElement).getPropertyValue('--bg-base') || '').trim(); if (c) return c;
    return document.body.classList.contains('light') ? '#efebe2' : '#06070b';
  }

  // lapisan latar persis seperti yang terlihat (aurora/konstelasi/gambar/vinyet), diskalakan menutupi bingkai
  function bgLayer(Wt, Ht) {
    var L = document.createElement('div');
    L.setAttribute('style', 'position:absolute;left:0;top:0;width:' + Wt + 'px;height:' + Ht + 'px;overflow:hidden;background:' + baseColor() + ';');
    var bg = document.getElementById('bg');
    if (bg && getComputedStyle(bg).display !== 'none') {
      var r = bg.getBoundingClientRect(), vw = Math.max(1, Math.round(r.width)), vh = Math.max(1, Math.round(r.height));
      var cl = build(bg, null);
      if (cl) {
        var k = Math.max(Wt / vw, Ht / vh);
        cl.style.cssText += 'position:absolute;left:0;top:0;right:auto;bottom:auto;width:' + vw + 'px;height:' + vh + 'px;opacity:1;';
        var holder = document.createElement('div');
        holder.setAttribute('style', 'position:absolute;left:' + ((Wt - vw * k) / 2) + 'px;top:' + ((Ht - vh * k) / 2) + 'px;width:' + vw + 'px;height:' + vh + 'px;transform:scale(' + k + ');transform-origin:0 0;overflow:hidden;');
        holder.appendChild(cl); L.appendChild(holder);
      }
    }
    return L;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>]/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  function stamp() { var d = new Date(); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear() + ' · ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  function slug(s) { return String(s || 'foto').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'foto'; }
  // mecabot_beranda_30-11-2026_18:00.png
  function fileName(base, fmt) {
    var d = new Date();
    return 'mecabot_' + slug(base) + '_' + p2(d.getDate()) + '-' + p2(d.getMonth() + 1) + '-' + d.getFullYear() + '_' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + '.' + (fmt === 'jpg' ? 'jpg' : fmt);
  }

  function capture(el, o) {
    o = o || {};
    var C = cfg();
    return new Promise(function(resolve, reject) {
      try {
        var rect = el.getBoundingClientRect(), W = Math.ceil(rect.width);
        if (!W) throw new Error('bagian tidak terlihat');
        var cs = getComputedStyle(el), fg = cs.color, light = document.body.classList.contains('light');
        var closed = [];                                              // buka dulu <details> tertutup agar ukuran aslinya terbaca, lalu kembalikan
        (el.matches('details') ? [el] : []).concat([].slice.call(el.querySelectorAll('details'))).forEach(function(d) { if (!d.open) { closed.push(d); d.open = true; } });
        var inner = build(el, o.skip ? o.skip + ',[data-noshot]' : '[data-noshot]');
        closed.forEach(function(d) { d.open = false; });
        if (!inner) throw new Error('tidak ada isi');
        inner.style.width = W + 'px'; inner.style.maxWidth = W + 'px';

        var cbW = W + PADC * 2;
        var cb = document.createElement('div');
        cb.setAttribute('style', 'box-sizing:border-box;width:' + cbW + 'px;padding:' + PADC + 'px;color:' + fg + ';font-family:' + cs.fontFamily + ';font-size:14px;line-height:1.4;');
        var head = document.createElement('div');
        head.setAttribute('style', 'display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin:0 0 14px;padding-bottom:10px;border-bottom:1px solid ' + (light ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.18)') + ';');
        head.innerHTML = '<div style="font-size:22px;font-weight:800;letter-spacing:.3px">MECABOT · ' + esc(o.title || 'Ringkasan') + '</div>' +
          '<div style="font-size:12px;opacity:.75;text-align:right">' + esc(o.sub || '') + (o.sub ? ' · ' : '') + esc(stamp()) + '</div>';
        cb.appendChild(head); cb.appendChild(inner);
        var foot = document.createElement('div');
        foot.setAttribute('style', 'margin-top:12px;font-size:11px;opacity:.55;');
        foot.textContent = 'Dibuat dari dashboard Mecabot · angka adalah kondisi saat foto diambil';
        cb.appendChild(foot);

        // tinggi isi diukur di shadow root terisolasi dari CSS halaman -> sama dengan hasil render SVG
        var host = document.createElement('div');
        host.setAttribute('style', 'position:fixed;left:-30000px;top:0;width:' + cbW + 'px;');
        var sr = host.attachShadow({ mode: 'open' }); sr.appendChild(cb.cloneNode(true));
        document.body.appendChild(host);
        var cbH = Math.ceil(sr.firstChild.getBoundingClientRect().height);
        document.body.removeChild(host);

        var s = Math.max(0.3, Math.min(1.5, (FW - MARG * 2) / cbW));
        var H = Math.max(FH, Math.ceil(cbH * s + MARG * 2));
        var scale = Math.min(C.scale, MAXPX / H, MAXPX / FW);
        if (!(scale > 0.2)) throw new Error('bagian terlalu panjang untuk difoto');

        var frame = document.createElement('div');
        frame.setAttribute('style', 'position:relative;width:' + FW + 'px;height:' + H + 'px;overflow:hidden;font-family:' + cs.fontFamily + ';');
        frame.appendChild(bgLayer(FW, H));
        var pos = document.createElement('div');
        pos.setAttribute('style', 'position:absolute;left:' + ((FW - cbW * s) / 2) + 'px;top:' + MARG + 'px;width:' + cbW + 'px;transform:scale(' + s + ');transform-origin:0 0;');
        pos.appendChild(cb); frame.appendChild(pos);

        inlineUrls(frame).then(function() {
          var xml = new XMLSerializer().serializeToString(frame);
          var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + FW + '" height="' + H + '"><foreignObject x="0" y="0" width="100%" height="100%">' + xml + '</foreignObject></svg>';
          var img = new Image();
          img.onload = function() {
            try {
              var cv = document.createElement('canvas'); cv.width = Math.round(FW * scale); cv.height = Math.round(H * scale);
              var cx = cv.getContext('2d'); cx.fillStyle = baseColor(); cx.fillRect(0, 0, cv.width, cv.height);
              cx.scale(scale, scale); cx.drawImage(img, 0, 0, FW, H);
              resolve({ canvas: cv, width: cv.width, height: cv.height });
            } catch (e) { reject(e); }
          };
          img.onerror = function() { reject(new Error('browser menolak merender bagian ini')); };
          img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        }).catch(reject);
      } catch (e) { reject(e); }
    });
  }

  // ---------- encode / unduh / salin ----------
  var MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
  function encode(canvas, fmt, q) {
    return new Promise(function(res, rej) {
      canvas.toBlob(function(b) { b ? res(b) : rej(new Error('gagal membuat gambar')); }, MIME[fmt] || MIME.png, (q || 92) / 100);
    });
  }
  function download(blob, name) {
    var a = document.createElement('a'), u = URL.createObjectURL(blob);
    a.href = u; a.download = name; document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function() { URL.revokeObjectURL(u); }, 4000);
  }
  function copyPng(canvas) {
    if (!(navigator.clipboard && window.ClipboardItem)) return Promise.reject(new Error('browser tidak mendukung salin gambar'));
    return navigator.clipboard.write([new ClipboardItem({ 'image/png': new Promise(function(res, rej) { canvas.toBlob(function(b) { b ? res(b) : rej(new Error('gagal')); }, 'image/png'); }) })]);
  }
  function size(b) { return b.size > 1048576 ? (b.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b.size / 1024)) + ' KB'; }

  // ---------- pratinjau ----------
  var cssDone = false;
  function css() {
    if (cssDone) return; cssDone = true;
    var st = document.createElement('style');
    st.textContent =
      '.msp{position:fixed;inset:0;z-index:40000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(4,5,8,.78);backdrop-filter:blur(6px);font-family:inherit}' +
      '.msp-box{width:min(1100px,100%);max-height:100%;display:flex;flex-direction:column;gap:12px;padding:14px;border-radius:16px;background:var(--surf-deep,#14161c);border:1px solid var(--border,rgba(255,255,255,.14));color:var(--text,#eee);box-shadow:0 20px 60px rgba(0,0,0,.6)}' +
      '.msp-h{display:flex;align-items:center;justify-content:space-between;gap:10px;font-weight:700;font-size:15px}' +
      '.msp-img{flex:1;min-height:0;overflow:auto;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,.12));background:#000;display:flex;align-items:flex-start;justify-content:center}' +
      '.msp-img img{display:block;max-width:100%;max-height:68vh;height:auto;object-fit:contain}' +
      '.msp-f{display:flex;flex-wrap:wrap;align-items:center;gap:10px;justify-content:space-between}' +
      '.msp-i{font-size:12px;opacity:.75;font-variant-numeric:tabular-nums}' +
      '.msp-a{display:flex;flex-wrap:wrap;gap:8px;align-items:center}' +
      '.msp-a select{padding:7px 10px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,.18));background:var(--hov2,#1c1f27);color:inherit;font:inherit;font-size:13px}' +
      '.msp-b{padding:8px 16px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,.18));background:var(--hov2,#1c1f27);color:inherit;font:inherit;font-size:13px;font-weight:600;cursor:pointer}' +
      '.msp-b.pri{background:linear-gradient(135deg,var(--green,#3fb950),var(--green-deep,#238636));border-color:var(--green,#3fb950);color:#fff}' +
      '.msp-b:disabled{opacity:.55;cursor:default}' +
      '.msp-x{background:none;border:none;color:inherit;font-size:20px;cursor:pointer;opacity:.7}' +
      '.msp-m{font-size:12px;min-height:16px;opacity:.85}' +
      '.msp-scan{position:fixed;inset:0;z-index:39990;pointer-events:none;overflow:hidden;opacity:1;transition:opacity .3s ease;' +
        'background:linear-gradient(rgba(var(--g-rgb,63,185,80),.07),rgba(var(--g-rgb,63,185,80),.02)),repeating-linear-gradient(0deg,rgba(var(--g-rgb,63,185,80),.05) 0 1px,transparent 1px 4px)}' +
      '.msp-scan.out{opacity:0}' +
      '.msp-scan i{position:absolute;left:0;right:0;top:0;height:170px;transform:translateY(-170px);' +
        'background:linear-gradient(to bottom,transparent,rgba(var(--g-rgb,63,185,80),.16) 65%,rgba(var(--g-rgb,63,185,80),.5) 97%,rgba(255,255,255,.9));' +
        'box-shadow:0 8px 36px rgba(var(--g-rgb,63,185,80),.75)}' +
      '.msp-scan b{position:absolute;left:50%;top:18px;transform:translateX(-50%);padding:6px 14px;border-radius:999px;font:600 12px/1 inherit;letter-spacing:.12em;text-transform:uppercase;' +
        'background:rgba(8,10,14,.72);color:rgb(var(--g-rgb,63,185,80));border:1px solid rgba(var(--g-rgb,63,185,80),.5)}' +
      '.msp-scan u{position:absolute;width:34px;height:34px;border:2px solid rgb(var(--g-rgb,63,185,80));opacity:.85}' +
      '.msp-scan u:nth-of-type(1){left:14px;top:14px;border-right:0;border-bottom:0}.msp-scan u:nth-of-type(2){right:14px;top:14px;border-left:0;border-bottom:0}' +
      '.msp-scan u:nth-of-type(3){left:14px;bottom:14px;border-right:0;border-top:0}.msp-scan u:nth-of-type(4){right:14px;bottom:14px;border-left:0;border-top:0}' +
            '.msp-busy{border-color:rgb(var(--g-rgb,63,185,80)) !important}' +
      '';
    document.head.appendChild(st);
  }

  function preview(res, o) {
    css();
    var C = cfg(), fmt = C.fmt, blob = null, url = null, busy = false;
    var ov = document.createElement('div'); ov.className = 'msp'; ov.setAttribute('data-noshot', ''); ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="msp-box"><div class="msp-h"><span>Pratinjau foto</span><button class="msp-x" type="button" aria-label="Tutup">✕</button></div>' +
      '<div class="msp-img"><img alt="Pratinjau"></div>' +
      '<div class="msp-f"><div><div class="msp-i" id="msp-i"></div><div class="msp-m" id="msp-m"></div></div>' +
      '<div class="msp-a"><select id="msp-fmt" aria-label="Format"><option value="png">PNG</option><option value="jpg">JPG</option><option value="webp">WebP</option></select>' +
      '<button class="msp-b" id="msp-copy" type="button">Salin gambar</button><button class="msp-b pri" id="msp-dl" type="button">Unduh</button></div></div></div>';
    document.body.appendChild(ov);
    var img = ov.querySelector('img'), info = ov.querySelector('#msp-i'), msg = ov.querySelector('#msp-m'), sel = ov.querySelector('#msp-fmt');
    sel.value = fmt;
    function say(t) { msg.textContent = t || ''; }
    function load() {
      busy = true; say('Menyiapkan…');
      encode(res.canvas, fmt, C.q).then(function(b) {
        if (url) URL.revokeObjectURL(url);
        blob = b; url = URL.createObjectURL(b); img.src = url; busy = false; say('');
        info.textContent = res.width + ' × ' + res.height + ' px · ' + fmt.toUpperCase() + ' · ' + size(b) + ' · ' + fileName(o.name || o.title, fmt);
      }).catch(function(e) { busy = false; say('Gagal: ' + e.message); });
    }
    function close() { if (url) URL.revokeObjectURL(url); document.removeEventListener('keydown', key, true); ov.remove(); }
    function key(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
    document.addEventListener('keydown', key, true);
    ov.addEventListener('mousedown', function(e) { if (e.target === ov) close(); });
    ov.querySelector('.msp-x').addEventListener('click', close);
    sel.addEventListener('change', function() { fmt = sel.value; load(); });
    ov.querySelector('#msp-dl').addEventListener('click', function() { if (blob && !busy) { download(blob, fileName(o.name || o.title, fmt)); say('Diunduh ✓'); } });
    var cb = ov.querySelector('#msp-copy');
    cb.addEventListener('click', function() {
      cb.disabled = true; say('Menyalin…');
      copyPng(res.canvas).then(function() { say('Tersalin ke clipboard ✓ — tinggal tempel (Ctrl+V)'); })
        .catch(function(e) { say('Tidak bisa menyalin (' + (e && e.message || 'ditolak browser') + '). Pakai Unduh.'); })
        .then(function() { cb.disabled = false; });
    });
    load();
    ov.querySelector('#msp-dl').focus();
  }

  function showScan() {
    css();
    var d = document.createElement('div'); d.className = 'msp-scan'; d.setAttribute('data-noshot', ''); d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<i></i><u></u><u></u><u></u><u></u><b>Memindai tampilan…</b>';
    document.body.appendChild(d);
    // Web Animations API: tetap jalan walau mode kualitas "Low" mematikan semua animasi CSS di aplikasi
    try {
      var bar = d.querySelector('i'), vh = window.innerHeight;
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && bar.animate)
        bar.animate([{ transform: 'translateY(-170px)' }, { transform: 'translateY(' + vh + 'px)' }], { duration: 1300, iterations: Infinity, easing: 'cubic-bezier(.45,.05,.3,1)' });
      else bar.style.transform = 'translateY(' + Math.round(vh * 0.4) + 'px)';
    } catch (e) {}
    return { end: function() { return new Promise(function(res) { d.classList.add('out'); setTimeout(function() { d.remove(); res(); }, 300); }); } };
  }

  function save(el, o, btn) {
    var old = btn ? btn.textContent : '', t0 = Date.now(), reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    css();
    var pulse = null;
    if (btn) {
      btn.disabled = true; btn.classList.add('msp-busy');
      try { if (btn.animate && !reduce) pulse = btn.animate([{ boxShadow: '0 0 0 0 rgba(63,185,80,.65)' }, { boxShadow: '0 0 0 9px rgba(63,185,80,0)' }], { duration: 900, iterations: Infinity }); } catch (e) {}
    }
    var pr = capture(el, o);                    // bagian sinkronnya (membaca DOM) selesai sebelum overlay dipasang -> overlay tidak ikut terfoto
    var scan = showScan(), MIN = reduce ? 300 : 1350;
    var wait = new Promise(function(res) { setTimeout(res, MIN); });
    return Promise.all([pr, wait]).then(function(a) {
      var r = a[0], C = cfg();
      return scan.end().then(function() {
        if (C.preview) preview(r, o || {});
        else encode(r.canvas, C.fmt, C.q).then(function(b) { download(b, fileName((o || {}).name || (o || {}).title, C.fmt)); });
        if (btn) btn.textContent = '✓';
        return r;
      });
    }).catch(function(e) { scan.end(); if (btn) { btn.textContent = '✗'; btn.title = 'Gagal: ' + e.message; } try { console.warn('Foto gagal:', e); } catch (x) {} })
      .then(function(r) { if (pulse) pulse.cancel(); if (btn) { btn.classList.remove('msp-busy'); setTimeout(function() { btn.textContent = old; btn.disabled = false; }, 1500); } return r; });
  }

  window.MecabotShot = { capture: capture, save: save, cfg: cfg, fileName: fileName };
})();
