/* shot.js — ekspor halaman/bagian jadi foto (PNG/JPG/WebP) tanpa library luar.
   DOM -> clone bergaya terhitung -> SVG foreignObject -> canvas. Hasil SELALU berlatar (latar aurora/tema ikut terfoto) dan berlebar 1920 px (rasio desktop 16:9, tinggi bertambah bila isi lebih panjang).
   Ringan untuk laptop: (1) clone dikerjakan bertahap (potongan ~8 ms) sehingga halaman tidak membeku, (2) hanya gaya yang berbeda dari bawaan browser yang disalin (SVG jauh lebih kecil, hasil piksel sama),
   (3) animasi latar/partikel/blur dijeda selama proses & pratinjau, (4) resolusi dibatasi anggaran piksel sesuai mode kualitas (Low..Ultra) supaya memori aman.
   Pengaturan (localStorage 'mecabot_shot_v1'): fmt png|jpg|webp, q 50-100, scale 1|2, preview true|false.
   API: MecabotShot.save(el, {title, sub, name, skip}, btn)   MecabotShot.capture(el, opts) -> Promise<{canvas, width, height}>   MecabotShot.cfg()
   Batasan: gambar/font dari domain lain tidak ikut, animasi dibekukan pada keadaan saat foto diambil, backdrop-filter (blur kaca) tidak dirender. */
(function() {
  'use strict';
  if (window.MecabotShot) return;

  // ---- daftar properti, dikelompokkan agar hanya yang relevan yang dibaca ----
  var P_ALWAYS = ['display', 'position', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
    'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
    'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
    'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat', 'background-clip', '-webkit-background-clip',
    'box-shadow', 'opacity', 'overflow-x', 'overflow-y', 'box-sizing', 'transform', 'filter', 'float', 'vertical-align', 'text-overflow', 'text-decoration-line'];
  var P_BCOL = ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'];          // initial = currentcolor -> ditulis hanya bila garis terlihat
  var P_TEXT = ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-numeric', 'line-height', 'letter-spacing', 'text-align', 'text-transform',
    'text-shadow', 'white-space', 'word-break', 'overflow-wrap', 'visibility', '-webkit-text-fill-color', 'list-style-type'];                      // diwariskan: dibandingkan dengan induk
  var P_POS = ['top', 'left', 'right', 'bottom'];
  var P_FLEXC = ['flex-direction', 'flex-wrap', 'align-items', 'align-content', 'justify-content', 'justify-items', 'gap', 'row-gap', 'column-gap'];
  var P_FLEXI = ['flex-grow', 'flex-shrink', 'flex-basis', 'align-self', 'justify-self', 'order'];
  var P_GRIDC = ['grid-template-columns', 'grid-template-rows', 'grid-auto-flow'];
  var P_GRIDI = ['grid-column-start', 'grid-column-end', 'grid-row-start', 'grid-row-end'];
  var P_TABLE = ['border-collapse', 'border-spacing', 'table-layout'];
  var P_SVG = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stop-color', 'stop-opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule'];
  var INH = {};                                                                                                                                  // properti diwariskan
  P_TEXT.concat(['border-collapse', 'border-spacing', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'fill-opacity', 'stroke-opacity', 'fill-rule']).forEach(function(p) { INH[p] = 1; });
  var NOSKIP = {};                                                                                                                               // nilainya bergantung tata letak: selalu ditulis
  ['width', 'height', 'top', 'left', 'right', 'bottom', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left'].forEach(function(p) { NOSKIP[p] = 1; });
  var FULL = P_ALWAYS.concat(P_BCOL, P_TEXT, P_POS, ['z-index', 'transform-origin'], P_FLEXC, P_FLEXI, P_GRIDC, P_GRIDI, P_TABLE, P_SVG, ['object-fit']);   // akar clone & elemen pengganti: tulis semua

  var SKIP = { SCRIPT: 1, STYLE: 1, LINK: 1, META: 1, NOSCRIPT: 1, TEMPLATE: 1, VIDEO: 1, AUDIO: 1, IFRAME: 1, OBJECT: 1, EMBED: 1 };
  var MAXPX = 15000, FW = 1920, FH = 1080, MARG = 48, PADC = 22;
  var BUDGET = { low: 6e6, medium: 1e7, high: 1.4e7, ultra: 1.6e7 };     // maksimum piksel kanvas per mode kualitas (menjaga memori laptop)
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

  // ---- jeda kerja: potong pekerjaan panjang agar halaman & animasi pemindai tetap lancar ----
  var chan = null, chq = [];
  function tick() {
    if (!chan) { chan = new MessageChannel(); chan.port1.onmessage = function() { var f = chq.shift(); if (f) f(); }; }
    return new Promise(function(res) { chq.push(res); chan.port2.postMessage(0); });
  }

  // ---- nilai bawaan browser per tag (iframe kosong tanpa CSS halaman) ----
  var bFrame = null, bBody = null, bCache = {};
  function baseOf(el) {
    var ns = el.namespaceURI, tag = el.localName, key = ns + '|' + tag;
    if (bCache[key]) return bCache[key];
    if (!bFrame) {
      bFrame = document.createElement('iframe'); bFrame.setAttribute('aria-hidden', 'true'); bFrame.setAttribute('data-noshot', ''); bFrame.tabIndex = -1;
      bFrame.style.cssText = 'position:fixed;left:-9999px;top:0;width:900px;height:700px;border:0;visibility:hidden;pointer-events:none;';
      document.body.appendChild(bFrame);
      var d = bFrame.contentDocument; d.open(); d.write('<!doctype html><html><head></head><body></body></html>'); d.close(); bBody = d.body;
    }
    var d2 = bFrame.contentDocument, m = {}, e2;
    try { e2 = d2.createElementNS(ns, tag); bBody.appendChild(e2); } catch (x) { bCache[key] = m; return m; }
    var cs = d2.defaultView.getComputedStyle(e2);
    FULL.forEach(function(p) { m[p] = cs.getPropertyValue(p); });
    bBody.removeChild(e2);
    return (bCache[key] = m);
  }
  function freeBase() { if (bFrame) { try { document.body.removeChild(bFrame); } catch (e) {} } bFrame = null; bBody = null; bCache = {}; }

  // gaya clone. ctx = { pi: nilai terwariskan induk (objek), pd: display induk } ; ctx null = tulis semuanya
  function styleOf(el, cs, ctx, pseudo) {
    var s = '', disp = cs.display, inl = disp === 'inline', base = null, isSvg = el.namespaceURI === 'http://www.w3.org/2000/svg', out = {};
    if (ctx && !pseudo) base = baseOf(el);
    function put(list, force) {
      for (var i = 0; i < list.length; i++) {
        var p = list[i], v = cs.getPropertyValue(p);
        if (!v) continue;
        if (inl && (p === 'width' || p === 'height')) continue;
        if (INH[p]) { out[p] = v; if (ctx && !force && ctx.pi[p] === v) continue; }
        else if (base && !force && !NOSKIP[p] && base[p] === v) continue;
        s += p + ':' + v + ';';
      }
    }
    if (!ctx || pseudo) {                                                     // tulis penuh (akar clone, pseudo, elemen pengganti)
      put(FULL, true);
      return { css: s, inh: out };
    }
    put(P_ALWAYS); put(P_TEXT);
    // garis/warna yang awalnya "currentcolor": hanya bila terlihat
    var bw = ['top', 'right', 'bottom', 'left'];
    for (var b = 0; b < 4; b++) if (cs.getPropertyValue('border-' + bw[b] + '-style') !== 'none' && parseFloat(cs.getPropertyValue('border-' + bw[b] + '-width')) > 0) s += P_BCOL[b] + ':' + cs.getPropertyValue(P_BCOL[b]) + ';';
    if (cs.getPropertyValue('text-decoration-line') !== 'none') s += 'text-decoration-color:' + cs.getPropertyValue('text-decoration-color') + ';';
    var pos = cs.position, pd = ctx.pd || '';
    var flexItem = /flex|grid/.test(pd), gridItem = /grid/.test(pd);
    if (pos !== 'static') { put(P_POS); put(['z-index']); }
    else if (flexItem) put(['z-index']);
    if (cs.getPropertyValue('transform') !== 'none') s += 'transform-origin:' + cs.getPropertyValue('transform-origin') + ';';
    if (/flex|grid/.test(disp)) put(P_FLEXC);
    if (/grid/.test(disp)) put(P_GRIDC);
    if (flexItem) put(P_FLEXI);
    if (gridItem) put(P_GRIDI);
    if (/table/.test(disp) || /^(th|td|tr|caption)$/.test(el.localName)) put(P_TABLE);
    if (isSvg) put(P_SVG);
    return { css: s, inh: out };
  }

  function cssFull(el, pseudo) { return styleOf(el, getComputedStyle(el, pseudo || null), null, pseudo).css; }

  function pseudoNode(src, which) {
    var ps = getComputedStyle(src, which), c = ps.content;
    if (!c || c === 'none' || c === 'normal' || ps.display === 'none') return null;
    var sp = document.createElement('span'), txt = '';
    if (c.charAt(0) === '"' || c.charAt(0) === "'") txt = c.slice(1, -1).replace(/\\([0-9a-f]{1,6}) ?/gi, function(m, h) { try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return ''; } }).replace(/\\(.)/g, '$1');
    else if (/^attr\(/.test(c)) txt = src.getAttribute(c.slice(5, -1).trim()) || '';
    else if (/^url\(/.test(c)) return null;
    sp.setAttribute('style', styleOf(src, ps, null, which).css);
    if (txt) sp.textContent = txt;
    return sp;
  }

  function snapCanvas(src) {                                                   // kanvas FX -> gambar; dikecilkan bila terlalu besar
    var dst = document.createElement('img');
    try {
      var cv = src;
      if (src.width > 1920) {
        var k = 1920 / src.width; cv = document.createElement('canvas'); cv.width = 1920; cv.height = Math.max(1, Math.round(src.height * k));
        cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
      }
      dst.src = cv.toDataURL('image/png');
    } catch (e) { /* tainted */ }
    return dst;
  }

  // satu node (tanpa anak). Mengembalikan { dst, descend } atau null
  function shallow(src, skipSel, ctx, cs) {
    if (src.nodeType === 3) return { dst: src.cloneNode(false), descend: false };
    if (src.nodeType !== 1 || SKIP[src.tagName.toUpperCase()]) return null;
    if (skipSel && src.matches(skipSel)) return null;
    var tag = src.tagName.toLowerCase(), dst;
    if (cs.display === 'none' && tag !== 'details') return null;
    if (tag === 'canvas') { dst = snapCanvas(src); dst.setAttribute('style', styleOf(src, cs, null).css); return { dst: dst, descend: false }; }
    if (tag === 'img') {
      dst = document.createElement('img');
      try {
        var c = document.createElement('canvas'); c.width = src.naturalWidth || 1; c.height = src.naturalHeight || 1;
        c.getContext('2d').drawImage(src, 0, 0); dst.src = c.toDataURL('image/png');
      } catch (e) { /* lintas origin: dilewati */ }
      dst.setAttribute('style', styleOf(src, cs, null).css); return { dst: dst, descend: false };
    }
    dst = src.cloneNode(false);
    dst.removeAttribute('id'); dst.removeAttribute('class'); dst.removeAttribute('onclick');
    for (var i = dst.attributes.length - 1; i >= 0; i--) if (/^on/i.test(dst.attributes[i].name)) dst.removeAttribute(dst.attributes[i].name);
    var st = styleOf(src, cs, ctx);
    dst.setAttribute('style', st.css);
    if (tag === 'input') {
      if (src.type === 'password') dst.setAttribute('value', '••••••'); else dst.setAttribute('value', src.value);
      if (src.checked) dst.setAttribute('checked', 'checked'); else dst.removeAttribute('checked');
      return { dst: dst, descend: false };
    }
    if (tag === 'textarea') { dst.textContent = src.value; return { dst: dst, descend: false }; }
    if (tag === 'select') {
      var o = src.options[src.selectedIndex], sp = document.createElement('span');
      sp.textContent = o ? o.text : ''; sp.setAttribute('style', styleOf(src, cs, null).css); return { dst: sp, descend: false };
    }
    if (tag === 'details') dst.setAttribute('open', 'open');                    // semua isi ikut terfoto
    if (tag === 'summary' && src.parentNode && src.parentNode.nodeName.toLowerCase() === 'details') dst.appendChild(document.createTextNode('▾ '));
    var pb = pseudoNode(src, '::before'); if (pb) dst.appendChild(pb);
    return { dst: dst, descend: true, inh: st.inh, disp: cs.display };
  }

  // salin pohon secara bertahap (iteratif, tanpa rekursi) dengan jeda tiap ~8 ms
  async function buildTree(root, skipSel, asRoot) {
    var cs0 = getComputedStyle(root), r0 = shallow(root, skipSel, asRoot ? null : { pi: {}, pd: '' }, cs0);
    if (!r0) return null;
    var stack = [], t0 = performance.now();
    if (r0.descend) stack.push({ src: root, dst: r0.dst, next: root.firstChild, inh: r0.inh, disp: r0.disp });
    while (stack.length) {
      var f = stack[stack.length - 1];
      if (!f.next) { var pa = pseudoNode(f.src, '::after'); if (pa) f.dst.appendChild(pa); stack.pop(); continue; }
      var ch = f.next; f.next = ch.nextSibling;
      if (ch.parentNode !== f.src) { f.next = null; continue; }                // DOM berubah di tengah jalan: hentikan cabang ini
      var cs = ch.nodeType === 1 ? getComputedStyle(ch) : null, r = shallow(ch, skipSel, { pi: f.inh, pd: f.disp }, cs);
      if (r) { f.dst.appendChild(r.dst); if (r.descend) stack.push({ src: ch, dst: r.dst, next: ch.firstChild, inh: r.inh, disp: r.disp }); }
      if (performance.now() - t0 > 8) { await tick(); t0 = performance.now(); }
    }
    return r0.dst;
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
  async function bgLayer(Wt, Ht) {
    var L = document.createElement('div');
    L.setAttribute('style', 'position:absolute;left:0;top:0;width:' + Wt + 'px;height:' + Ht + 'px;overflow:hidden;background:' + baseColor() + ';');
    var bg = document.getElementById('bg');
    if (bg && getComputedStyle(bg).display !== 'none') {
      var r = bg.getBoundingClientRect(), vw = Math.max(1, Math.round(r.width)), vh = Math.max(1, Math.round(r.height));
      var cl = await buildTree(bg, null, true);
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

  function capture(el, o) { return doCapture(el, o || {}); }
  async function doCapture(el, o) {
    var C = cfg(), rect = el.getBoundingClientRect(), W = Math.ceil(rect.width);
    if (!W) throw new Error('bagian tidak terlihat');
    var cs = getComputedStyle(el), fg = cs.color, light = document.body.classList.contains('light');
    var closed = [];                                              // buka dulu <details> tertutup agar ukuran aslinya terbaca; dikembalikan setelah disalin
    (el.matches('details') ? [el] : []).concat([].slice.call(el.querySelectorAll('details'))).forEach(function(d) { if (!d.open) { closed.push(d); d.open = true; } });
    var inner;
    try { inner = await buildTree(el, o.skip ? o.skip + ',[data-noshot]' : '[data-noshot]', true); }
    finally { closed.forEach(function(d) { d.open = false; }); }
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
    await tick();

    // tinggi isi diukur di shadow root terisolasi dari CSS halaman -> sama dengan hasil render SVG (node dipindah, bukan digandakan)
    var host = document.createElement('div');
    host.setAttribute('style', 'position:fixed;left:-30000px;top:0;width:' + cbW + 'px;');
    var sr = host.attachShadow({ mode: 'open' }); sr.appendChild(cb);
    document.body.appendChild(host);
    var cbH = Math.ceil(cb.getBoundingClientRect().height);
    document.body.removeChild(host);

    var s = Math.max(0.3, Math.min(1.5, (FW - MARG * 2) / cbW));
    var H = Math.max(FH, Math.ceil(cbH * s + MARG * 2));
    var tier = document.documentElement.getAttribute('data-q'), budget = BUDGET[tier] || BUDGET.high;
    var scale = Math.min(C.scale, Math.sqrt(budget / (FW * H)), MAXPX / H, MAXPX / FW);       // anggaran piksel sesuai mode kualitas
    if (!(scale > 0.2)) throw new Error('bagian terlalu panjang untuk difoto');

    var frame = document.createElement('div');
    frame.setAttribute('style', 'position:relative;width:' + FW + 'px;height:' + H + 'px;overflow:hidden;font-family:' + cs.fontFamily + ';');
    frame.appendChild(await bgLayer(FW, H));
    var pos = document.createElement('div');
    pos.setAttribute('style', 'position:absolute;left:' + ((FW - cbW * s) / 2) + 'px;top:' + MARG + 'px;width:' + cbW + 'px;transform:scale(' + s + ');transform-origin:0 0;');
    pos.appendChild(cb); frame.appendChild(pos);
    freeBase();

    await inlineUrls(frame); await tick();
    var xml = new XMLSerializer().serializeToString(frame);
    frame = null; pos = null; cb = null; inner = null;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + FW + '" height="' + H + '"><foreignObject x="0" y="0" width="100%" height="100%">' + xml + '</foreignObject></svg>';
    xml = null; await tick();
    // data URL dibuat di luar thread utama (FileReader) -> tanpa encodeURIComponent raksasa
    var durl = await new Promise(function(res, rej) { var fr = new FileReader(); fr.onload = function() { res(fr.result); }; fr.onerror = function() { rej(new Error('gagal menyiapkan gambar')); }; fr.readAsDataURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })); });
    svg = null;
    var img = await new Promise(function(res, rej) { var im = new Image(); im.onload = function() { res(im); }; im.onerror = function() { rej(new Error('browser menolak merender bagian ini')); }; im.src = durl; });
    durl = null; await tick();
    var cv = document.createElement('canvas'); cv.width = Math.round(FW * scale); cv.height = Math.round(H * scale);
    var cx = cv.getContext('2d'); cx.fillStyle = baseColor(); cx.fillRect(0, 0, cv.width, cv.height);
    cx.scale(scale, scale); cx.drawImage(img, 0, 0, FW, H);
    img.src = ''; img = null;
    return { canvas: cv, width: cv.width, height: cv.height };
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
  function copyPng(src) {                                                      // src: Blob PNG yang sudah ada, atau canvas
    if (!(navigator.clipboard && window.ClipboardItem)) return Promise.reject(new Error('browser tidak mendukung salin gambar'));
    return navigator.clipboard.write([new ClipboardItem({ 'image/png': src instanceof Blob ? Promise.resolve(src) : new Promise(function(res, rej) { src.toBlob(function(b) { b ? res(b) : rej(new Error('gagal')); }, 'image/png'); }) })]);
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
      'html.msp-freeze *,html.msp-freeze *::before,html.msp-freeze *::after{animation-play-state:paused !important;transition:none !important;backdrop-filter:none !important;-webkit-backdrop-filter:none !important}' +
      '.msp-scan{position:fixed;inset:0;z-index:39990;pointer-events:none;overflow:hidden;contain:strict}' +
      '.msp-scan>*{position:absolute;will-change:transform,opacity;backface-visibility:hidden}' +
      '.msp-scan .v{inset:0;background:radial-gradient(ellipse at 50% 50%,rgba(0,0,0,0) 40%,rgba(2,6,4,.55) 100%)}' +
      '.msp-scan .bm{top:-10%;bottom:-10%;left:-30vw;width:30vw;' +
        'background:linear-gradient(90deg,transparent,rgba(var(--g-rgb,63,185,80),.07) 30%,rgba(var(--g-rgb,63,185,80),.2) 48%,rgba(255,255,255,.26) 50%,rgba(var(--g-rgb,63,185,80),.2) 52%,rgba(var(--g-rgb,63,185,80),.07) 70%,transparent)}' +
      '.msp-scan .bm.b2{width:12vw;left:-14vw;opacity:.7}' +
      '.msp-scan u{width:40px;height:40px;border:2px solid rgb(var(--g-rgb,63,185,80));border-radius:7px;filter:drop-shadow(0 0 6px rgba(var(--g-rgb,63,185,80),.55))}' +
      '.msp-scan u:nth-of-type(1){left:22px;top:22px;border-right:0;border-bottom:0}.msp-scan u:nth-of-type(2){right:22px;top:22px;border-left:0;border-bottom:0}' +
      '.msp-scan u:nth-of-type(3){left:22px;bottom:22px;border-right:0;border-top:0}.msp-scan u:nth-of-type(4){right:22px;bottom:22px;border-left:0;border-top:0}' +
      '.msp-scan .pl{left:0;right:0;bottom:9vh;margin:0 auto;width:max-content;min-width:230px;padding:12px 22px 15px;white-space:nowrap;border-radius:16px;background:rgba(8,12,10,.66);border:1px solid rgba(var(--g-rgb,63,185,80),.35);' +
        'box-shadow:0 10px 34px rgba(0,0,0,.35);color:#e9f5ec;font:600 12px/1 inherit;letter-spacing:.14em;text-transform:uppercase;text-align:center;overflow:hidden}' +
      '.msp-scan .pl span{display:inline-flex;align-items:center;justify-content:center;gap:11px}' +
      '.msp-scan .pl s{display:block;width:14px;height:14px;border-radius:50%;border:2px solid rgba(var(--g-rgb,63,185,80),.25);border-top-color:rgb(var(--g-rgb,63,185,80))}' +
      '.msp-scan .pl p{position:absolute;left:0;right:0;bottom:0;height:3px;margin:0;background:linear-gradient(90deg,rgba(var(--g-rgb,63,185,80),.6),rgb(var(--g-rgb,63,185,80)));transform-origin:0 50%;transform:scaleX(0)}' +
      '.msp-scan .fl{inset:0;background:#fff;opacity:0}' +
            '.msp-busy{border-color:rgb(var(--g-rgb,63,185,80)) !important}' +
      '';
    document.head.appendChild(st);
  }

  function preview(res, o, onClose) {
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
    function close() {
      if (url) URL.revokeObjectURL(url); document.removeEventListener('keydown', key, true); ov.remove();
      try { res.canvas.width = 1; res.canvas.height = 1; } catch (e) {}                      // bebaskan memori kanvas besar
      if (onClose) onClose();
    }
    function key(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
    document.addEventListener('keydown', key, true);
    ov.addEventListener('mousedown', function(e) { if (e.target === ov) close(); });
    ov.querySelector('.msp-x').addEventListener('click', close);
    sel.addEventListener('change', function() { fmt = sel.value; load(); });
    ov.querySelector('#msp-dl').addEventListener('click', function() { if (blob && !busy) { download(blob, fileName(o.name || o.title, fmt)); say('Diunduh ✓'); } });
    var cb = ov.querySelector('#msp-copy');
    cb.addEventListener('click', function() {
      cb.disabled = true; say('Menyalin…');
      copyPng(fmt === 'png' && blob ? blob : res.canvas).then(function() { say('Tersalin ke clipboard ✓ — tinggal tempel (Ctrl+V)'); })
        .catch(function(e) { say('Tidak bisa menyalin (' + (e && e.message || 'ditolak browser') + '). Pakai Unduh.'); })
        .then(function() { cb.disabled = false; });
    });
    load();
    ov.querySelector('#msp-dl').focus();
  }

  function showScan() {
    css();
    var d = document.createElement('div'); d.className = 'msp-scan'; d.setAttribute('data-noshot', ''); d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<div class="v"></div><div class="bm"></div><div class="bm b2"></div><u></u><u></u><u></u><u></u>' +
      '<div class="pl"><span><s></s>Memindai tampilan</span><p></p></div><div class="fl"></div>';
    document.body.appendChild(d);
    var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches, A = [];
    // Web Animations API, hanya transform/opacity -> dikerjakan GPU (compositor), tetap mulus walau thread utama sibuk & tetap jalan di mode Low
    function an(sel, kf, op) { var e = d.querySelectorAll(sel), r = []; for (var i = 0; i < e.length; i++) { try { r.push(e[i].animate(typeof kf === 'function' ? kf(i) : kf, op)); } catch (x) {} } return r; }
    if (!still && d.animate) {
      var W = window.innerWidth, ez = 'cubic-bezier(.22,1,.36,1)', sw = 'cubic-bezier(.4,0,.2,1)';
      an('.v', [{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: 'ease-out', fill: 'both' });
      an('.bm:not(.b2)', [{ transform: 'translate3d(0,0,0) skewX(-14deg)' }, { transform: 'translate3d(' + Math.round(W * 1.3) + 'px,0,0) skewX(-14deg)' }], { duration: 1500, iterations: Infinity, easing: sw });
      an('.b2', [{ transform: 'translate3d(0,0,0) skewX(-14deg)' }, { transform: 'translate3d(' + Math.round(W * 1.45) + 'px,0,0) skewX(-14deg)' }], { duration: 1500, delay: 140, iterations: Infinity, easing: sw });
      var dir = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
      an('u', function(i) { return [{ transform: 'translate3d(' + dir[i][0] * 34 + 'px,' + dir[i][1] * 34 + 'px,0) scale(1.35)', opacity: 0 }, { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 }]; }, { duration: 700, easing: ez, fill: 'both', delay: 60 });
      an('.pl', [{ transform: 'translate3d(0,16px,0)', opacity: 0 }, { transform: 'translate3d(0,0,0)', opacity: 1 }], { duration: 600, delay: 150, easing: ez, fill: 'both' });
      an('.pl s', [{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 800, iterations: Infinity, easing: 'linear' });
      an('.pl p', [{ transform: 'scaleX(0)' }, { transform: 'scaleX(.92)' }], { duration: 1500, easing: 'cubic-bezier(.3,.6,.2,1)', fill: 'forwards' });
    } else {
      d.querySelector('.pl p').style.transform = 'scaleX(.6)';
    }
    return { end: function() {
      return new Promise(function(res) {
        var done = false; function fin() { if (done) return; done = true; d.remove(); res(); }
        try {
          if (still || !d.animate) return fin();
          an('.pl p', [{ transform: 'scaleX(.92)' }, { transform: 'scaleX(1)' }], { duration: 160, fill: 'forwards' });
          an('.fl', [{ opacity: 0 }, { opacity: .5, offset: .22 }, { opacity: 0 }], { duration: 460, easing: 'ease-out' });
          an('u', function(i) { return [{ transform: 'translate3d(0,0,0) scale(1)' }, { transform: 'translate3d(' + dir0(i) + ') scale(.82)' }]; }, { duration: 220, easing: 'ease-in', fill: 'forwards' });
          d.animate([{ opacity: 1 }, { opacity: 1, offset: .35 }, { opacity: 0 }], { duration: 460, fill: 'forwards' }).onfinish = fin;
        } catch (e) { fin(); }
        setTimeout(fin, 700);
      });
    } };
  }
  function dir0(i) { return [[1, 1], [-1, 1], [1, -1], [-1, -1]][i].map(function(v) { return v * 10 + 'px'; }).join(',') + ',0'; }

  // ---- jeda animasi halaman selama proses & pratinjau (rAF ditahan, animasi CSS dijeda, blur dimatikan) ----
  var BUSY = false, held = {}, hid = 9e8, frozen = false, raf0 = null, caf0 = null, thawT = 0;
  function freeze() {
    if (frozen) return; frozen = true;
    raf0 = window.requestAnimationFrame; caf0 = window.cancelAnimationFrame;
    window.requestAnimationFrame = function(cb) { var id = ++hid; held[id] = cb; return id; };
    window.cancelAnimationFrame = function(id) { if (held[id]) delete held[id]; else caf0.call(window, id); };
    document.documentElement.classList.add('msp-freeze');
    clearTimeout(thawT); thawT = setTimeout(thaw, 180000);                       // pengaman: pulihkan otomatis bila ada yang tersangkut
  }
  function thaw() {
    if (!frozen) return; frozen = false; clearTimeout(thawT);
    window.requestAnimationFrame = raf0; window.cancelAnimationFrame = caf0;
    document.documentElement.classList.remove('msp-freeze');
    var h = held; held = {};
    Object.keys(h).forEach(function(id) { try { raf0.call(window, h[id]); } catch (e) {} });
  }

  function save(el, o, btn) {
    if (BUSY) return Promise.resolve();
    BUSY = true;
    var old = btn ? btn.textContent : '', reduce = false, released = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    function release() { if (released) return; released = true; thaw(); BUSY = false; }
    css(); freeze();
    var pulse = null;
    if (btn) {
      btn.disabled = true; btn.classList.add('msp-busy');
      try { if (btn.animate && !reduce) pulse = btn.animate([{ boxShadow: '0 0 0 0 rgba(63,185,80,.65)' }, { boxShadow: '0 0 0 9px rgba(63,185,80,0)' }], { duration: 900, iterations: Infinity }); } catch (e) {}
    }
    var scan = showScan(), MIN = reduce ? 300 : 1500;                 // overlay ber-data-noshot di luar halaman: tidak ikut terfoto
    var wait = new Promise(function(res) { setTimeout(res, MIN); });
    var keep = false;
    return Promise.all([capture(el, o), wait]).then(function(a) {
      var r = a[0], C = cfg();
      return scan.end().then(function() {
        if (C.preview) { keep = true; preview(r, o || {}, release); }
        else encode(r.canvas, C.fmt, C.q).then(function(b) { download(b, fileName((o || {}).name || (o || {}).title, C.fmt)); r.canvas.width = 1; r.canvas.height = 1; });
        if (btn) btn.textContent = '✓';
        return r;
      });
    }).catch(function(e) { scan.end(); if (btn) { btn.textContent = '✗'; btn.title = 'Gagal: ' + e.message; } try { console.warn('Foto gagal:', e); } catch (x) {} })
      .then(function(r) { if (!keep) release(); if (pulse) pulse.cancel(); if (btn) { btn.classList.remove('msp-busy'); setTimeout(function() { btn.textContent = old; btn.disabled = false; }, 1500); } return r; });
  }

  window.MecabotShot = { capture: capture, save: save, cfg: cfg, fileName: fileName };
})();
