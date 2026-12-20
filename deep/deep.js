/* Deep Evaluasi — renderer. Semua angka dihitung backend (/api/deep-eval, /api/deep-eval/proyeksi); di sini hanya tampilan.
   Dimuat lazy saat laman dibuka. Hanya DOM + SVG (tanpa library, tanpa canvas). */
(function() {
  'use strict';
  var root = null, VIEW = 'all', D = null, P = null, CUR = '', HZ = 'Hari', LOGF = 'all', LOGALL = false, SPAN = '3m', FE = null, SF = null, FEQ = { expiry: null, watch: 48, tp: true, expiry_k: true };

  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }
  function num(v, d) { return v == null || isNaN(v) ? '–' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); }
  function money(v) {
    if (v == null || isNaN(v)) return '–';
    var a = Math.abs(v), s = a >= 1e6 ? new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 }).format(v) : num(v, 2);
    return (CUR ? CUR + ' ' : '') + s;
  }
  function sgn(v, f) { return v == null ? '–' : (v > 0 ? '+' : '') + f(v); }
  function cls(v) { return v > 0 ? 'pos' : (v < 0 ? 'neg' : ''); }
  function pct(v, d) { return v == null ? '–' : num(v, d == null ? 1 : d) + '%'; }
  function api(u) { return fetch(u, { cache: 'no-store' }).then(function(r) { if (!r.ok) throw new Error(r.status === 404 || r.status === 405 ? 'HTTP ' + r.status + ' — server memakai file lama: timpa file backend terbaru lalu restart python backend/app.py' : 'HTTP ' + r.status); return r.json(); }); }
  function shotLib() {
    return new Promise(function(res, rej) {
      if (window.MecabotShot) return res(window.MecabotShot);
      var sc = document.createElement('script'); sc.src = 'shot.js?v=' + (window.MECABOT_BUILD || Date.now()); sc.onload = function() { res(window.MecabotShot); }; sc.onerror = function() { rej(new Error('shot.js tidak termuat')); }; document.head.appendChild(sc);
    });
  }
  function card(title, sub, noShot) {
    var c = h('section', 'dp-card'), t = h('h3', null, title); if (sub) t.appendChild(h('small', null, sub));
    if (!noShot) {
      var b = h('button', 'dp-btn dp-shot', '📷'); b.type = 'button'; b.title = 'Foto bagian ini (pratinjau, salin, unduh)'; b.setAttribute('data-noshot', ''); b.style.marginLeft = 'auto';
      b.addEventListener('click', function() { shotLib().then(function(L) { return L.save(c, { title: 'Deep Evaluasi · ' + title, name: 'deep-' + title, sub: (D && D.header && D.header.t_start) ? 'sejak ' + D.header.t_start : '' }, b); }).catch(function(e) { b.title = 'Gagal: ' + e.message; }); });
      t.appendChild(b);
    }
    c.appendChild(t); return c;
  }
  function stat(k, v, s, c) { var d = h('div', 'dp-stat'); d.appendChild(h('div', 'k', k)); d.appendChild(h('div', 'v' + (c ? ' ' + c : ''), v)); if (s) d.appendChild(h('div', 's', s)); return d; }
  function table(head, rows) {
    var w = h('div', 'dp-tbl-wrap'), t = h('table', 'dp-tbl'), th = h('thead'), tr = h('tr');
    head.forEach(function(x) { tr.appendChild(h('th', null, x)); }); th.appendChild(tr); t.appendChild(th);
    var tb = h('tbody');
    rows.forEach(function(r) { var q = h('tr'); r.forEach(function(c, i) { var td = h('td'); if (c && typeof c === 'object' && c.t != null) { td.textContent = c.t; if (c.c) td.className = c.c; } else td.textContent = c; q.appendChild(td); }); tb.appendChild(q); });
    t.appendChild(tb); w.appendChild(t); return w;
  }
  function det(title, open) {
    var d = h('details', 'dp-det'); if (open) d.open = true;
    var sm = h('summary', null, title), b = h('button', 'dp-btn dp-shot', '📷'); b.type = 'button'; b.title = 'Foto sub-bagian ini (pratinjau, salin, unduh)'; b.setAttribute('data-noshot', '');
    b.style.cssText = 'float:right;padding:2px 8px;margin-left:8px';
    b.addEventListener('click', function(ev) { ev.preventDefault(); ev.stopPropagation(); shotLib().then(function(L) { return L.save(d, { title: 'Deep Evaluasi · ' + title, name: 'deep-' + title }, b); }).catch(function(e) { b.title = 'Gagal: ' + e.message; }); });
    sm.appendChild(b); d.appendChild(sm); var i = h('div', 'in'); d.appendChild(i); d._in = i; return d;
  }
  function bar(label, v, max, extra) {
    var r = h('div', 'dp-bar'), t = h('div', 't'), i = h('i'); i.style.width = (max ? Math.max(1, v / max * 100) : 0) + '%'; t.appendChild(i);
    r.appendChild(h('span', null, label)); r.appendChild(t); r.appendChild(h('span', 'mut', extra != null ? extra : String(v))); return r;
  }

  // ---------------- bagian-bagian ----------------
  function secHeader() {
    var H = D.header, c = card('Status waktu & modal');
    var g = h('div', 'dp-grid');
    g.appendChild(stat('Bot mulai dipakai', H.t_start, 'Sumber: ' + H.t_source));
    g.appendChild(stat('Modal awal murni (100%)', money(H.bal0), 'Sumber: ' + H.bal_source));
    g.appendChild(stat('Entry non-bot terdeteksi', String(H.n_manual), H.n_manual ? 'di tengah masa aktif bot' : 'tidak ada — data murni bot', H.n_manual ? 'neg' : 'pos'));
    g.appendChild(stat('Data', H.n_bot + ' trade bot · ' + H.days + ' hari', 'Mode modal: ' + H.mode + (H.n_cash ? ' · ' + H.n_cash + ' deposit/withdraw' : '')));
    c.appendChild(g);
    var w = [];
    if (/perkiraan/.test(H.t_source) || /perkiraan/.test(H.bal_source)) w.push('Titik awal / modal awal masih perkiraan karena EA versi baru belum mengirim riwayat akun. Pasang EA terbaru lalu klik "Ambil ulang data" di Jurnal.');
    if (!H.events_since) w.push('Event sinyal/order gagal/batal belum tercatat. Audit filter & radar teknis terisi setelah server versi ini berjalan dan EA mengirim event.');
    else w.push('Event & kesehatan koneksi tercatat sejak ' + H.events_since + ' (waktu broker); sebelum itu tidak ada datanya.');
    if (!H.server_offset_known) w.push('Selisih jam broker belum diketahui: sesi dihitung dengan asumsi jam broker = UTC.');
    w.forEach(function(x) { var d = h('div', 'dp-warn', x); d.style.marginTop = '10px'; c.appendChild(d); });
    return c;
  }

  function secSwitch() {
    var c = card('Tampilan data', null, true), s = h('div', 'dp-seg');
    [['all', 'Semua Data Era Bot'], ['pure', '100% Bot Murni'], ['manual', 'Khusus Entry Manual / Non-Bot']].forEach(function(o) {
      var b = h('button', 'dp-btn' + (VIEW === o[0] ? ' on' : ''), o[1]); b.type = 'button';
      b.addEventListener('click', function() { if (VIEW !== o[0]) { VIEW = o[0]; load(true); } }); s.appendChild(b);
    });
    c.appendChild(s);
    var vs = D.view_stats;
    if (!vs || !vs.n) { c.appendChild(h('div', 'dp-note', VIEW === 'manual' ? 'Tidak ada entry manual sejak bot mulai.' : 'Belum ada trade.')); return c; }
    var g = h('div', 'dp-grid'); g.style.marginTop = '12px';
    g.appendChild(stat('Trade', String(vs.n), vs.wins + ' menang · ' + vs.losses + ' kalah'));
    g.appendChild(stat('Net', sgn(vs.net, money), pct(vs.return_pct) + ' dari modal awal', cls(vs.net)));
    g.appendChild(stat('Win rate', pct(vs.win_rate), 'Profit factor ' + (vs.profit_factor == null ? '∞ (belum ada loss)' : vs.profit_factor)));
    g.appendChild(stat('Expectancy', sgn(vs.expectancy_pct, function(x) { return num(x, 2) + '%'; }) + ' / trade', money(vs.expectancy) + ' rata-rata', cls(vs.expectancy_pct)));
    c.appendChild(g); return c;
  }

  function secCompare() {
    var A = D.compare.actual, B = D.compare.pure, c = card('Kejujuran: Akun Aktual vs Bot Murni', 'bot murni = tanpa pengaruh entry manual');
    function ror(s) { return s.ror ? pct(s.ror.dd50) + ' turun ≥50%' : 'data < 20 trade'; }
    function d(a, b, f, inv) { return (a == null || b == null) ? '–' : { t: sgn(a - b, f), c: cls(inv ? b - a : a - b) }; }
    var f1 = function(x) { return num(x, 1); }, f2 = function(x) { return num(x, 2); };
    var rows = [
      ['Jumlah trade', A.n || 0, B.n || 0, d(A.n, B.n, function(x) { return String(x); })],
      ['Profit / Loss', money(A.net), money(B.net), d(A.net, B.net, money)],
      ['Return dari modal awal', pct(A.return_pct), pct(B.return_pct), d(A.return_pct, B.return_pct, function(x) { return num(x, 1) + '%'; })],
      ['Win rate', pct(A.win_rate), pct(B.win_rate), d(A.win_rate, B.win_rate, function(x) { return num(x, 1) + '%'; })],
      ['Profit factor', A.profit_factor == null ? '∞' : A.profit_factor, B.profit_factor == null ? '∞' : B.profit_factor, d(A.profit_factor, B.profit_factor, f2)],
      ['AVG RR (rata menang ÷ rata kalah, uang)', A.payoff == null ? '–' : '1:' + A.payoff, B.payoff == null ? '–' : '1:' + B.payoff, d(A.payoff, B.payoff, f2)],
      ['AVG RR (pips)', A.rr_pips == null ? '–' : '1:' + A.rr_pips, B.rr_pips == null ? '–' : '1:' + B.rr_pips, d(A.rr_pips, B.rr_pips, f2)],
      ['Max drawdown', pct(A.max_dd_pct), pct(B.max_dd_pct), d(A.max_dd_pct, B.max_dd_pct, f1, true)],
      ['Risk of Ruin (resampling)', ror(A), ror(B), ''],
      ['Expectancy per trade', sgn(A.expectancy_pct, f2) + '%', sgn(B.expectancy_pct, f2) + '%', d(A.expectancy_pct, B.expectancy_pct, f2)]
    ];
    c.appendChild(table(['Metrik', 'Akun Aktual', 'Bot Murni', 'Selisih'], rows));
    c.appendChild(h('div', 'dp-note', 'Risk of Ruin dihitung dengan resampling hasil nyata (bukan rumus 100 unit yang selalu membulat ke 100%). Win rate/PF dari sampel kecil belum konklusif.'));
    return c;
  }

  function secPoints() {
    var c = card('Sorotan: yang baik vs yang buruk', 'otomatis dari data'), g = h('div', 'dp-two'), a = h('div'), b = h('div');
    a.appendChild(h('div', 'pos', 'Sudah bagus')); b.appendChild(h('div', 'neg', 'Kelemahan / bahaya'));
    a.firstChild.style.cssText = b.firstChild.style.cssText = 'font-weight:700;margin-bottom:8px';
    function fill(box, list, k) { if (!list.length) box.appendChild(h('div', 'dp-note', 'Belum ada.')); list.forEach(function(p) { var q = h('div', 'dp-pt ' + k); q.appendChild(h('b', null, p.title)); q.appendChild(h('span', null, p.text)); box.appendChild(q); }); }
    fill(a, D.points.good, 'good'); fill(b, D.points.bad, 'bad'); add(g, a, b); c.appendChild(g); return c;
  }

  function secCont() {
    var k = D.contamination; if (!k) return null;
    var c = card('Dampak entry non-bot di tengah jalan'), g = h('div', 'dp-grid');
    g.appendChild(stat('Entry manual', k.n_manual + ' trade', 'WR ' + pct(k.manual_wr)));
    g.appendChild(stat('Net manual', sgn(k.manual_net, money), k.share_of_profit_pct == null ? '' : num(k.share_of_profit_pct, 0) + '% dari total profit akun', cls(k.manual_net)));
    g.appendChild(stat('Net bot: aktual vs murni', money(k.bot_actual_net) + ' vs ' + money(k.bot_pure_net), 'selisih ' + sgn(k.bot_actual_net - k.bot_pure_net, money)));
    g.appendChild(stat('Lot bot berikutnya', sgn(k.lot_dev_avg_pct, function(x) { return num(x, 1) + '%'; }), 'maks ' + sgn(k.lot_dev_max_pct, function(x) { return num(x, 1) + '%'; }) + ' vs bot murni'));
    g.appendChild(stat('Benturan batas posisi', k.concurrency.over_limit + 'x', 'puncak ' + k.concurrency.peak + ' posisi / batas ' + k.concurrency.limit, k.concurrency.over_limit ? 'neg' : 'pos'));
    g.appendChild(stat('Tumpang tindih', k.manual_during_bot + ' manual saat bot aktif', k.bot_during_manual + ' bot dibuka saat manual aktif'));
    g.appendChild(stat('Manual setelah bot error', k.rescue_n + ' trade', 'net ' + sgn(k.rescue_net, money) + ' (≤45 mnt setelah gagal/EA putus)', cls(k.rescue_net)));
    c.appendChild(g); var v = h('div', 'dp-warn', k.verdict); v.style.marginTop = '10px'; c.appendChild(v); return c;
  }

  // Efektivitas filter pembatalan order: harga menyentuh entry lalu SL = filter bekerja; lalu TP = filter gagal
  function filterBox() {
    var wrap = h('div'), out = h('div'); wrap.style.marginTop = '14px';
    wrap.appendChild(h('div', 'dp-note', 'Efektivitas Filter (pembatalan order): setelah order dibatalkan, jika harga tetap menyentuh entry lalu kena SL → Filter BEKERJA (rugi terhindar). Jika menyentuh entry lalu lanjut ke TP → Filter GAGAL (profit terbuang).'));
    var ctl = h('div', 'dp-seg'); ctl.style.cssText = 'margin:10px 0;flex-wrap:wrap;align-items:center;gap:8px';
    function num_(lab, val, w) { var l = h('label', 'dp-note', lab + ' '), i = h('input'); i.type = 'number'; i.min = 1; i.value = val; i.style.cssText = 'width:' + w + 'px;padding:5px 8px;border-radius:8px;border:1px solid var(--line,#3334);background:transparent;color:inherit'; l.appendChild(i); return [l, i]; }
    function chk(lab, key) { var l = h('label', 'dp-note'), i = h('input'); i.type = 'checkbox'; i.checked = !!FEQ[key]; i.addEventListener('change', function() { FEQ[key] = i.checked; draw(); }); l.appendChild(i); l.appendChild(document.createTextNode(' ' + lab)); l.style.cursor = 'pointer'; return l; }
    var ex = num_('Kedaluwarsa (candle)', FEQ.expiry || (FE && FE.cur_n) || 4, 64), wt = num_('Pantau setelah batal (candle)', FEQ.watch, 70), go = h('button', 'dp-btn', 'Hitung'); go.type = 'button';
    go.addEventListener('click', function() { FEQ.expiry = Math.max(1, +ex[1].value || 4); FEQ.watch = Math.max(1, +wt[1].value || 48); fetchF(); });
    add(ctl, ex[0], wt[0], chk('Batal: TP duluan', 'tp'), chk('Batal: kedaluwarsa', 'expiry_k'), go); wrap.appendChild(ctl); wrap.appendChild(out);
    function sel(rows) { var r = { n: 0, sl: 0, tp: 0, no_entry: 0, open: 0, amb: 0 }; ['tp', 'expiry', 'other'].forEach(function(k) { if (!rows[k]) return; if ((k === 'tp' && !FEQ.tp) || (k === 'expiry' && !FEQ.expiry_k)) return; Object.keys(r).forEach(function(f) { r[f] += rows[k][f] || 0; }); }); return r; }
    function hit(r) { return r.sl + r.tp ? num(r.sl / (r.sl + r.tp) * 100, 0) + '%' : '–'; }
    function draw() {
      out.textContent = '';
      if (!FE) { out.appendChild(h('div', 'dp-note', 'Memuat…')); return; }
      if (!FE.ok || FE.message) { out.appendChild(h('div', 'dp-empty', FE.message || 'Tidak ada data.')); if (!FE.n_candles) return; }
      if (!FE.actual) return;
      var A = sel(FE.actual), tot = A.sl + A.tp, k = FE.actual, aw = FE.avg_win, al = FE.avg_loss;
      var g = h('div', 'dp-grid');
      g.appendChild(stat('Filter bekerja', A.sl + 'x', 'rugi terhindar ≈ ' + money(A.sl * al), A.sl ? 'pos' : ''));
      g.appendChild(stat('Filter gagal', A.tp + 'x', 'profit terbuang ≈ ' + money(A.tp * aw), A.tp ? 'neg' : ''));
      g.appendChild(stat('Tingkat berhasil', hit(A), 'dari ' + tot + ' order yang jelas hasilnya'));
      g.appendChild(stat('Nilai bersih filter', sgn(A.sl * al - A.tp * aw, money), 'terhindar − terbuang (perkiraan)', cls(A.sl * al - A.tp * aw)));
      out.appendChild(g);
      var v = tot < 10 ? 'Sampel masih kecil (' + tot + ' order jelas) — belum bisa disimpulkan.' : (A.sl / tot >= 0.6 ? 'Pembatalan lebih sering menyelamatkan dari rugi daripada membuang profit.' : A.sl / tot <= 0.4 ? 'Pembatalan lebih sering membuang profit daripada menyelamatkan rugi — pertimbangkan melonggarkan aturan batal.' : 'Pembatalan seimbang antara menyelamatkan rugi dan membuang profit.');
      var vw = h('div', 'dp-warn', v); vw.style.margin = '10px 0'; out.appendChild(vw);
      var NM = { tp: 'TP duluan sebelum entry', expiry: 'Kedaluwarsa (belum kena)', other: 'Lainnya' };
      out.appendChild(table(['Jenis batal (aktual)', 'Jml', 'Bekerja', 'Gagal', 'Tak terpicu', 'Berjalan', 'Ambigu', 'Berhasil'], Object.keys(k).map(function(x) { var r = k[x]; return [{ t: NM[x] || x, c: 'l' }, r.n, r.sl, r.tp, r.no_entry, r.open, r.amb, hit(r)]; })));
      var sw = FE.sweep.map(function(r) { var a = sel(r.rows), rr = r.rows, nt = a.sl * al - a.tp * aw; return [{ t: r.n + ' candle' + (r.n === FEQ.expiry ? ' ◄' : ''), c: 'l' }, (rr.tp ? rr.tp.n : 0) + ' / ' + (rr.expiry ? rr.expiry.n : 0), a.sl, a.tp, hit(a), r.filled.n + ' (' + r.filled.tp + 'TP/' + r.filled.sl + 'SL)', { t: sgn(nt, money), c: cls(nt) }]; });
      var t2 = h('div', 'dp-note', 'Bila batas kedaluwarsa Filter diganti (dihitung ulang dari candle sejak order dipasang):'); t2.style.margin = '12px 0 6px'; out.appendChild(t2);
      out.appendChild(table(['Kedaluwarsa', 'Batal TP/Exp', 'Bekerja', 'Gagal', 'Berhasil', 'Terisi', 'Nilai bersih'], sw));
      var n = h('div', 'dp-note', 'Data: ' + FE.n_orders + ' order berlevel, ' + FE.n_candles + ' candle (' + FE.first + ' s/d ' + FE.last + ')' + (FE.n_no_level ? '; ' + FE.n_no_level + ' pembatalan tanpa data level diabaikan' : '') + (FE.skipped ? '; ' + FE.skipped + ' di luar rentang candle' : '') + '. Candle yang memuat entry dan TP/SL sekaligus dihitung "ambigu" (urutan tak bisa dipastikan), bukan ditebak. Nilai uang = jumlah × rata-rata rugi/menang bot (perkiraan).'); n.style.marginTop = '8px'; out.appendChild(n);
    }
    function fetchF() { out.textContent = ''; out.appendChild(h('div', 'dp-note', 'Menghitung…')); api('/api/deep-eval/filter?expiry=' + (FEQ.expiry || 4) + '&watch=' + FEQ.watch).then(function(r) { FE = r; if (!FEQ.expiry) FEQ.expiry = r.cur_n || 4; draw(); }).catch(function(e) { out.textContent = ''; out.appendChild(h('div', 'dp-empty', 'Gagal memuat: ' + e.message)); }); }
    if (FE) draw(); else fetchF();
    return wrap;
  }

  // Efektivitas filter STRATEGI (body minimal / ekor maksimal / close vs Fib): rekonstruksi sinyal dari candle + config Mecabot
  function strategyBox() {
    var wrap = h('div'), out = h('div'); wrap.style.marginTop = '18px';
    var tt = h('div', 'dp-note', 'Efektivitas kriteria Strategi (body, ekor, close vs Fib): candle yang DITOLAK kriteria disimulasikan memakai level Fib & RR dari config Mecabot. Kena TP = kriteria membuang profit; kena SL = kriteria menghindarkan rugi.'); wrap.appendChild(tt);
    var rf = h('button', 'dp-btn', 'Hitung ulang'); rf.type = 'button'; rf.style.margin = '10px 0'; rf.addEventListener('click', load); wrap.appendChild(rf); wrap.appendChild(out);
    function wr(x) { return x.win == null ? '–' : num(x.win, 0) + '%'; }
    function ex(x) { return x.exp_r == null ? '–' : sgn(x.exp_r, function(v) { return num(v, 2) + 'R'; }); }
    function verdict(x, be) {
      var n = x.tp + x.sl; if (n < 15) return { t: 'Sampel kecil (' + n + ')', c: 'mut' };
      if (x.ci[1] < be) return { t: 'Bekerja — menahan rugi', c: 'pos' };
      if (x.ci[0] > be) return { t: 'Merugikan — menahan profit', c: 'neg' };
      return { t: 'Belum jelas', c: 'mut' };
    }
    function draw() {
      out.textContent = '';
      if (!SF) { out.appendChild(h('div', 'dp-note', 'Menghitung…')); return; }
      if (SF.message) { out.appendChild(h('div', 'dp-empty', SF.message)); if (!SF.cfg) return; if (!SF.valid) return; }
      var c = SF.cfg, be = SF.breakeven;
      out.appendChild(h('div', 'dp-note', 'Config terpakai: Entry Fib ' + c.entry + ' · SL ' + c.sl + ' · TP ' + num(c.tp, 3) + ' (RR 1:' + num(SF.rr, 2) + ') · body ≥ ' + c.min_body + ' pips · ekor ≤ ' + num(SF.wick_limit, 0) + '% · close ' + (c.check_close ? 'wajib melewati Fib ' + c.wick_fib : 'tidak dicek') + ' · pending ' + c.expiry + ' candle' + (c.cancel_tp ? ' · batal bila TP duluan' : '') + '. Win rate impas = ' + num(be, 0) + '%.'));
      var NM = { body: 'Body terlalu kecil', wick: 'Ekor terlalu panjang', fib: 'Close tidak melewati Fib' };
      var v = SF.valid, rows = [[{ t: 'Lolos semua kriteria (dipakai bot)', c: 'l' }, v.signals, v.tp, v.sl, wr(v), ex(v), { t: '', c: '' }]];
      ['body', 'wick', 'fib'].forEach(function(k) { var x = SF.filters[k], vv = verdict(x, be); rows.push([{ t: NM[k] + ' (ditolak)', c: 'l' }, x.signals, x.tp, x.sl, wr(x), ex(x), vv]); });
      var t1 = table(['Kelompok sinyal', 'Sinyal', 'TP', 'SL', 'Win', 'Expect.', 'Penilaian kriteria'], rows); t1.style.marginTop = '10px'; out.appendChild(t1);
      out.appendChild(h('div', 'dp-note', 'Kelompok "ditolak" = candle yang HANYA gagal di kriteria itu (dua kriteria lain lolos), jadi efek tiap kriteria terpisah. Win di bawah ' + num(be, 0) + '% pada kelompok ditolak = kriteria benar; di atasnya = kriteria membuang peluang. Penilaian memakai rentang kepercayaan 95%, bukan angka tunggal.'));
      function tbl(title, list, field, curTo) {
        var tl = h('div', 'dp-note', title); tl.style.cssText = 'margin:14px 0 6px;font-weight:700'; out.appendChild(tl);
        out.appendChild(table([field, 'Sinyal', 'TP', 'SL', 'Win', 'Jika batas di sini: sinyal', 'Win', 'Expect.'], list.map(function(r) {
          var lab = (field === 'Body (pips)' ? (r.to == null ? '≥ ' + r.from : r.from + '–' + r.to) : (r.to == null ? '> ' + r.from + '%' : r.from + '–' + r.to + '%')), isCur = curTo ? (r.to != null && Math.abs(r.to - SF.wick_limit) < 1e-9) : r.cur;
          return [{ t: lab + (isCur ? ' ◄ batas sekarang' : ''), c: 'l' }, r.bucket.signals, r.bucket.tp, r.bucket.sl, wr(r.bucket), r.keep.signals, wr(r.keep), ex(r.keep)];
        })));
      }
      tbl('Body candle (hanya candle yang lolos kriteria ekor & Fib)', SF.body_table, 'Body (pips)', false);
      tbl('Ekor / body (hanya candle yang lolos kriteria body & Fib)', SF.wick_table, 'Ekor (% body)', true);
      var nt = h('div', 'dp-note', 'Data: ' + SF.n_candles + ' candle (' + SF.first + ' s/d ' + SF.last + '). Sinyal direkonstruksi dari candle dengan config yang berlaku SEKARANG; bila parameter pernah diubah, hasil lama dinilai dengan aturan baru. Simulasi OHLC: candle yang memuat entry & TP/SL sekaligus tidak ditebak (kolom hilang dari TP/SL). Win rate dari puluhan sinyal belum pasti — lihat penilaian, bukan angkanya saja.'); nt.style.marginTop = '8px'; out.appendChild(nt);
    }
    function load() { SF = null; draw(); api('/api/deep-eval/strategy-filter').then(function(r) { SF = r; draw(); }).catch(function(e) { out.textContent = ''; out.appendChild(h('div', 'dp-empty', 'Gagal memuat: ' + e.message)); }); }
    if (SF) draw(); else load();
    return wrap;
  }

  function secAudit() {
    var A = D.audit, R = A.risk, F = A.funnel, S = D.sessions, c = card('Audit menyeluruh', 'A–E'), pure = D.compare.pure;
    // A
    var a = det('A. Performa & statistik dasar', true);
    a._in.appendChild(table(['Ukuran', 'Nilai'], [
      ['Expectancy bot murni', sgn(pure.expectancy_pct, function(x) { return num(x, 2) + '% / trade'; }) + ' (' + money(pure.expectancy) + ')'],
      ['Rata-rata menang / kalah (uang)', money(pure.avg_win) + ' / ' + money(pure.avg_loss)],
      ['Rata-rata menang / kalah (pips)', (pure.avg_win_pips == null ? '–' : num(pure.avg_win_pips, 1)) + ' / ' + (pure.avg_loss_pips == null ? '–' : num(pure.avg_loss_pips, 1))],
      ['Net pips vs net uang', sgn(A.pips_vs_money.net_pips, function(x) { return num(x, 1) + ' pips'; }) + ' vs ' + sgn(A.pips_vs_money.net_money, money)],
      ['Menang / kalah beruntun terpanjang', pure.max_win_streak + ' / ' + pure.max_loss_streak]
    ]));
    a._in.appendChild(h('div', 'dp-note', 'Pips menilai kualitas sinyal; uang dipengaruhi ukuran lot compounding. Jika pips positif tetapi uang negatif, lot saat kalah lebih besar daripada saat menang.'));
    // B
    var b = det('B. Strategi (kriteria candle) & Filter (pembatalan order)');
    var mx = Math.max(F.valid, F.invalid, F.blocked || 0, F.placed, F.filled, 1);
    [['Sinyal valid', F.valid], ['Ditolak kriteria Strategi', F.invalid], ['Terpasang', F.placed], ['Terisi', F.filled], ['Dibatalkan Filter', F.cancelled], ['Gagal dipasang', F.failed], ['Diblok batas posisi', F.blocked || 0]].forEach(function(x) { b._in.appendChild(bar(x[0], x[1], mx)); });
    var inv = A.invalid, can = A.cancel;
    b._in.appendChild(table(['Alasan ditolak (kriteria Strategi)', 'Jumlah'], Object.keys(inv).map(function(k) { return [k, inv[k]]; })));
    b._in.appendChild(table(['Alasan order dibatalkan (Filter)', 'Jumlah'], Object.keys(can).map(function(k) { return [k, can[k]]; })));
    b._in.appendChild(h('div', 'dp-note', A.missed_profit_est ? 'Perkiraan profit yang lolos karena harga sudah ke TP sebelum entry: ' + money(A.missed_profit_est) + ' (jumlah batal × rata-rata menang; perkiraan, bukan hasil pasti).' : 'Belum ada order batal karena TP duluan.'));
    b._in.appendChild(filterBox());
    b._in.appendChild(strategyBox());
    // C
    var cc = det('C. Manajemen risiko & ketahanan modal (compounding)');
    cc._in.appendChild(table(['Ukuran', 'Nilai'], [
      ['Batas risiko (risk% + toleransi)', pct(R.limit)],
      ['Rata-rata / maks kerugian per trade', (R.avg_loss_pct == null ? '–' : num(R.avg_loss_pct, 2) + '%') + ' / ' + (R.max_loss_pct == null ? '–' : num(R.max_loss_pct, 2) + '%')],
      ['Kepatuhan risiko', R.compliance == null ? '–' : pct(R.compliance) + ' (' + R.leaks.length + ' bocor dari ' + R.n_loss + ' rugi)'],
      ['Kalah beruntun terburuk', R.worst_loss_run + 'x → saldo −' + pct(R.worst_run_drop_pct) + ', butuh +' + pct(R.recover_needed_pct) + ' untuk pulih'],
      ['Menang beruntun terbaik', R.best_win_run + 'x → saldo +' + pct(R.best_win_run_growth_pct)],
      ['Kerugian terburuk dalam 60 menit', pct(R.wave_loss_pct, 2) + ' saldo'],
      ['Skenario terburuk (semua posisi kena SL)', pct(D.cfg.max_pos * R.limit) + ' saldo (' + D.cfg.max_pos + ' posisi × ' + num(R.limit, 1) + '%)']
    ]));
    // D
    var dd = det('D. Radar masalah teknis & error'), H = A.health;
    dd._in.appendChild(table(['Ukuran', 'Nilai'], [
      ['Sinyal valid → terpasang', F.valid ? F.placed + ' dari ' + F.valid + ' (' + num(F.placed / F.valid * 100, 0) + '%)' : '–'],
      ['Gagal dipasang', F.failed],
      ['EA berhenti mengirim detak', H.gaps + 'x (total ' + Math.round(H.gap_sec / 60) + ' menit)'],
      ['Terputus dari broker', H.disconnects + 'x'],
      ['Lonjakan ping ≥300 ms', H.pings + 'x (maks ' + num(H.max_ping, 0) + ' ms)']
    ]));
    if (A.fail_list.length) dd._in.appendChild(table(['Waktu (broker)', 'Error eksekusi'], A.fail_list.slice().reverse().map(function(x) { return [x.ts, { t: x.text, c: 'l' }]; })));
    // E
    var ee = det('E. Karakter pasar & sensitivitas waktu');
    var mxn = Math.max.apply(null, S.sessions.map(function(s) { return Math.abs(s.net); }).concat([1]));
    ee._in.appendChild(table(['Sesi', 'Jam', 'Trade', 'WR', 'PF', 'Net'], S.sessions.map(function(s) { return [s.name, s.hours, s.n, s.n ? pct(s.win_rate, 0) : '–', s.pf == null ? '–' : s.pf, { t: s.n ? sgn(s.net, money) : '–', c: cls(s.net) }]; })));
    var hr = h('div', 'dp-hrs'); var mh = Math.max.apply(null, S.hours.map(function(x) { return Math.abs(x.net); }).concat([1]));
    S.hours.forEach(function(x) {
      var q = h('div', null, String(x.h)); q.title = 'Jam ' + x.h + ' UTC: ' + x.n + ' trade, net ' + num(x.net, 2);
      if (x.n) { var a2 = 0.15 + 0.6 * Math.abs(x.net) / mh; q.style.background = 'rgba(' + (x.net >= 0 ? 'var(--g-rgb)' : 'var(--r-rgb)') + ',' + a2.toFixed(2) + ')'; q.style.color = 'var(--text)'; }
      hr.appendChild(q);
    });
    ee._in.appendChild(h('div', 'dp-note', 'Peta jam (UTC) — hijau untung, merah rugi, makin pekat makin besar:')); ee._in.appendChild(hr);
    ee._in.appendChild(h('div', 'dp-note', 'Pasar datar & rilis berita tidak bisa dipastikan karena tidak ada data harga/kalender; yang tercatat hanya hari dengan ≥3 kekalahan: ' + (S.bad_days.length ? S.bad_days.map(function(x) { return x.day + ' (' + x.losses + 'x)'; }).join(', ') : 'tidak ada') + '.'));
    add(c, a, b, cc, dd, ee); return c;
  }

  // ---------------- grafik kurva + proyeksi ----------------
  function svg(tag, attrs) { var e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function chartCard() {
    var c = card('Kurva saldo & proyeksi masa depan', 'solid = riwayat, putus-putus = proyeksi 3 skenario'), W = 820, Ht = 320, L = 62, R = 14, T = 14, B = 30;
    var t0 = new Date(D.header.t_start.replace(' ', 'T')).getTime(), day = 86400000;
    var hist = D.curve.map(function(p) { return { x: (new Date(p.t.replace(' ', 'T')).getTime() - t0) / day, a: p.a, p: p.p }; });
    var xe = hist.length ? hist[hist.length - 1].x : 0, last = hist.length ? hist[hist.length - 1] : { a: 0, p: 0 };
    var proj = (P && P.ready) ? P.rows : [];
    var span = proj.length ? SPAN : 'hist', rng = { '1m': 30, '3m': 90, '1y': 365, all: 1095, hist: 0 }[span];
    var xlim = Math.max(1, xe + rng), pts = proj.filter(function(r) { return r.days <= rng; });
    var ys = [];
    hist.forEach(function(p) { ys.push(p.a, p.p); }); pts.forEach(function(r) { ys.push(r.pesimis, r.realistis, r.optimis); });
    ys = ys.filter(function(v) { return v > 0; });
    var ymin = Math.min.apply(null, ys), ymax = Math.max.apply(null, ys), LOGS = ymax / ymin > 8;
    function X(x) { return L + (x / xlim) * (W - L - R); }
    function Y(v) { v = Math.max(v, ymin); var a = LOGS ? (Math.log(v) - Math.log(ymin)) / (Math.log(ymax) - Math.log(ymin)) : (v - ymin) / (ymax - ymin || 1); return T + (1 - a) * (Ht - T - B); }
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + Ht, 'class': 'dp-chart', role: 'img', 'aria-label': 'Kurva saldo dan proyeksi' });
    for (var i = 0; i <= 4; i++) {
      var v = LOGS ? Math.exp(Math.log(ymin) + (Math.log(ymax) - Math.log(ymin)) * i / 4) : ymin + (ymax - ymin) * i / 4, y = Y(v);
      s.appendChild(svg('line', { x1: L, x2: W - R, y1: y, y2: y, stroke: 'currentColor', 'stroke-opacity': .1 }));
      var tx = svg('text', { x: L - 6, y: y + 4, 'text-anchor': 'end' }); tx.textContent = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(v); s.appendChild(tx);
    }
    for (var j = 0; j <= 4; j++) {
      var xv = xlim * j / 4, t = svg('text', { x: X(xv), y: Ht - 8, 'text-anchor': 'middle' });
      t.textContent = xv < 1 ? '0' : (xv < 60 ? Math.round(xv) + ' hr' : (xv < 700 ? num(xv / 30, 0) + ' bln' : num(xv / 365, 1) + ' thn')); s.appendChild(t);
    }
    function path(arr, color, dash, w) {
      var d = arr.map(function(p, k) { return (k ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); }).join(' ');
      var p = svg('path', { d: d, fill: 'none', stroke: color, 'stroke-width': w || 2, 'stroke-linejoin': 'round' }); if (dash) p.setAttribute('stroke-dasharray', dash); s.appendChild(p);
    }
    path(hist.map(function(p) { return [p.x, p.a]; }), '#58a6ff', null, 2.2);
    if (D.header.n_manual) path(hist.map(function(p) { return [p.x, p.p]; }), '#d4af37', null, 2);
    if (pts.length) {
      var base = P.bal_now;
      path([[xe, base]].concat(pts.map(function(r) { return [xe + r.days, r.pesimis]; })), '#f85149', '5 4');
      path([[xe, base]].concat(pts.map(function(r) { return [xe + r.days, r.realistis]; })), '#e6edf3', '5 4');
      path([[xe, base]].concat(pts.map(function(r) { return [xe + r.days, r.optimis]; })), '#3fb950', '5 4');
      s.appendChild(svg('line', { x1: X(xe), x2: X(xe), y1: T, y2: Ht - B, stroke: 'currentColor', 'stroke-opacity': .25, 'stroke-dasharray': '2 3' }));
    }
    if (proj.length) {
      var seg = h('div', 'dp-seg'); seg.style.marginBottom = '8px';
      [['1m', '+1 bulan'], ['3m', '+3 bulan'], ['1y', '+1 tahun'], ['all', '+3 tahun']].forEach(function(o) {
        var b = h('button', 'dp-btn' + (SPAN === o[0] ? ' on' : ''), o[1]); b.type = 'button'; b.addEventListener('click', function() { SPAN = o[0]; renderAll(); }); seg.appendChild(b);
      });
      c.appendChild(seg);
    }
    c.appendChild(s);
    var lg = h('div', 'dp-leg');
    [['#58a6ff', 'Saldo aktual'], D.header.n_manual ? ['#d4af37', 'Bot murni'] : null, pts.length ? ['#f85149', 'Pesimis (P10)'] : null, pts.length ? ['#e6edf3', 'Realistis (P50)'] : null, pts.length ? ['#3fb950', 'Optimis (P90)'] : null].forEach(function(x) {
      if (!x) return; var q = h('span'), i2 = h('i'); i2.style.background = x[0]; q.appendChild(i2); q.appendChild(document.createTextNode(x[1])); lg.appendChild(q);
    });
    c.appendChild(lg);
    if (LOGS) c.appendChild(h('div', 'dp-note', 'Sumbu saldo memakai skala logaritmik karena rentangnya sangat lebar.'));
    if (!proj.length) c.appendChild(h('div', 'dp-note', (P && P.message) || 'Proyeksi dimuat…'));
    return c;
  }

  function secProj() {
    var c = card('Proyeksi ketahanan lintas waktu', P && P.ready ? 'Monte Carlo ' + P.paths + ' jalur' : '');
    if (!P || !P.ready) { c.appendChild(h('div', 'dp-empty', (P && P.message) || 'Proyeksi belum tersedia.')); return c; }
    c.appendChild(h('div', 'dp-note', P.assumption));
    var g = h('div', 'dp-seg'); g.style.margin = '10px 0';
    ['Hari', 'Minggu', 'Bulan', 'Tahun'].forEach(function(k) { var b = h('button', 'dp-btn' + (HZ === k ? ' on' : ''), k); b.type = 'button'; b.addEventListener('click', function() { HZ = k; renderAll(); }); g.appendChild(b); });
    c.appendChild(g);
    var rows = P.rows.filter(function(r) { return new RegExp(HZ.toLowerCase()).test(r.label); }).map(function(r) {
      return [r.label, r.trades, money(r.pesimis), money(r.realistis), money(r.optimis), num(r.dd_med, 1) + '% / ' + num(r.dd_p90, 1) + '%', num(r.touch50, 1) + '%', r.lot_real == null ? '–' : r.lot_pes + ' / ' + r.lot_real + ' / ' + r.lot_opt];
    });
    c.appendChild(table(['Horizon', 'Trade', 'Pesimis', 'Realistis', 'Optimis', 'DD median / P90', 'Pernah −50%', 'Lot (pes/real/opt)'], rows));
    c.appendChild(h('div', 'dp-note', 'Proyeksi bukan jaminan: mengandaikan karakter bot sama seperti ' + (D.header.n_bot) + ' trade yang sudah ada. Sampel kecil = rentang pesimis–optimis lebar. Angka jauh ke depan (tahun) sangat sensitif terhadap compounding.'));
    return c;
  }

  function secButter() {
    var c = card('Butterfly effect: gangguan kecil hari ini', 'saldo median di akhir periode'); if (!P || !P.ready) { c.appendChild(h('div', 'dp-empty', 'Butuh data proyeksi.')); return c; }
    var labs = ['1 bulan', '3 bulan', '12 bulan'], rows = P.butterfly.map(function(b) {
      var r = [{ t: b.name, c: 'l' }]; labs.forEach(function(l) { var x = b[l]; r.push({ t: money(x.med) + (b.name.indexOf('Dasar') === 0 ? '' : '  (' + sgn(x.delta, function(v) { return num(v, 1) + '%'; }) + ')'), c: b.name.indexOf('Dasar') === 0 ? '' : cls(x.delta) }); });
      r.push(num(b['12 bulan'].dd, 1) + '% / ' + money(b['12 bulan'].dd_money)); return r;
    });
    c.appendChild(table(['Skenario', '1 bulan', '3 bulan', '12 bulan', 'DD median 12 bln'], rows));
    c.appendChild(h('div', 'dp-note', 'Urutan menang-kalah tidak mengubah hasil akhir secara persentase (efek perkalian compounding), tetapi menentukan SEBERAPA BESAR uang yang hilang saat drawdown — kalah beruntun di akhir (saldo besar) menghapus uang jauh lebih banyak daripada di awal. Selisih kecil antar baris bisa berupa noise simulasi; selisih besar (slippage, intervensi manual) adalah efek nyata yang menumpuk.'));
    var S = P.scal, w = h('div', 'dp-grid'); w.style.marginTop = '10px';
    if (S.known) {
      var mc = S.month_cap || {}; function m(v) { return v ? 'bulan ke-' + v : 'tidak tercapai ≤36 bln'; }
      w.appendChild(stat('Batas lot akun', num(S.vmax, 2) + ' lot', 'setara saldo ' + money(S.bcap)));
      w.appendChild(stat('Lot menyentuh batas', m(mc.realistis), 'pesimis: ' + m(mc.pesimis) + ' · optimis: ' + m(mc.optimis)));
      if (S.cent && (mc.realistis || mc.optimis)) { var wr = h('div', 'dp-warn', 'Pada skenario ini lot compounding membentur batas akun Cent (' + S.currency + '). Setelah itu pertumbuhan melambat (linear) — pertimbangkan pindah ke akun Standard (USD) sebelum bulan itu.'); wr.style.gridColumn = '1 / -1'; w.appendChild(wr); }
    } else w.appendChild(h('div', 'dp-warn', 'Batas lot akun belum diketahui. Pasang EA terbaru (mengirim batas lot) agar peringatan skalabilitas aktif.'));
    c.appendChild(w);
    var dc = P.decay, t = [];
    if (dc.sl_dist_first && dc.sl_dist_last) t.push('Jarak SL rata-rata: ' + num(dc.sl_dist_first, 2) + ' (sepertiga awal) → ' + num(dc.sl_dist_last, 2) + ' (sepertiga akhir).');
    t.push('Risiko tahunan: patokan tetap (mis. body minimal ' + (dc.min_body_pips || '10') + ' pips, ekor ≤' + (D.cfg.limit ? '30' : '30') + '%) bisa melemah bila volatilitas emas berubah drastis; evaluasi ulang parameter tiap beberapa bulan dengan data baru.');
    var nt = h('div', 'dp-note', t.join(' ')); nt.style.marginTop = '8px'; c.appendChild(nt); return c;
  }

  function secImport() {
    var c = card('Data log Expert MT5', 'isi audit dengan riwayat lama', true), src = D.header.event_sources || { live: 0, log: 0 };
    c.appendChild(h('div', 'dp-note', 'Event tercatat: ' + src.live + ' dari server langsung, ' + src.log + ' dari log Expert' + (D.header.events_since ? ' (mulai ' + D.header.events_since + ')' : '') + '. Impor ulang aman, data tidak ganda.'));
    var row = h('div', 'dp-seg'); row.style.margin = '10px 0';
    var msg = h('div', 'dp-note'), auto = h('button', 'dp-btn', 'Baca otomatis dari MT5'), pick = h('button', 'dp-btn', 'Pilih file .log'), inp = h('input');
    auto.type = pick.type = 'button'; inp.type = 'file'; inp.multiple = true; inp.accept = '.log'; inp.style.display = 'none';
    function done(r) {
      if (r.found === false) { msg.textContent = r.message; return; }
      msg.textContent = r.events_found + ' event dibaca dari ' + r.files + ' file (' + r.events_new + ' baru)' + (r.first ? ', ' + r.first + ' s/d ' + r.last : '') + '. Memuat ulang…';
      setTimeout(function() { P = null; load(true); }, 900);
    }
    function post(u, body) { msg.textContent = 'Memproses…'; return fetch(u, { method: 'POST', headers: { 'X-Mecabot': '1' }, body: body }).then(function(x) { return x.json().then(function(j) { if (!x.ok) throw new Error(j.detail || x.status); return j; }); }); }
    auto.addEventListener('click', function() { post('/api/deep-eval/import-log-auto').then(done).catch(function(e) { msg.textContent = 'Gagal: ' + e.message; }); });
    pick.addEventListener('click', function() { inp.click(); });
    inp.addEventListener('change', function() {
      var fs = Array.prototype.slice.call(inp.files), tot = { events_found: 0, events_new: 0, files: 0 }, p = Promise.resolve();
      fs.forEach(function(f) { p = p.then(function() { return post('/api/deep-eval/import-log?name=' + encodeURIComponent(f.name), f).then(function(r) { tot.events_found += r.events_found; tot.events_new += r.events_new; tot.files++; tot.first = tot.first || r.first; tot.last = r.last || tot.last; }).catch(function(e) { msg.textContent = f.name + ': ' + e.message; }); }); });
      p.then(function() { if (tot.files) done(tot); });
    });
    add(row, auto, pick); c.appendChild(row); c.appendChild(inp); c.appendChild(msg);
    c.appendChild(h('div', 'dp-note', 'Manual: di MT5 pilih File → Open Data Folder → MQL5 → Logs, lalu pilih file YYYYMMDD.log (boleh banyak). Bila pencarian otomatis gagal, isi MT5_LOG_DIR di .env.'));
    return c;
  }

  function secLog() {
    var c = card('Log masalah & anomali', 'kronologis, terbaru di atas'), items = D.anomalies, kinds = {};
    items.forEach(function(x) { kinds[x.kind] = (kinds[x.kind] || 0) + 1; });
    var NAMES = { order_failed: 'Order gagal', order_cancelled: 'Filter: order batal', risk_leak: 'Risiko bocor', manual: 'Entry manual', ea_gap: 'EA berhenti', ping_spike: 'Ping tinggi', disconnect: 'Terputus', config_error: 'Config ditolak', ea_start: 'EA mulai ulang', ea_stall: 'EA macet', ea_stop: 'EA dihentikan' };
    var f = h('div', 'dp-seg'); f.style.marginBottom = '10px';
    [['all', 'Semua (' + items.length + ')']].concat(Object.keys(kinds).map(function(k) { return [k, (NAMES[k] || k) + ' (' + kinds[k] + ')']; })).forEach(function(o) {
      var b = h('button', 'dp-btn' + (LOGF === o[0] ? ' on' : ''), o[1]); b.type = 'button'; b.addEventListener('click', function() { LOGF = o[0]; LOGALL = false; renderAll(); }); f.appendChild(b);
    });
    c.appendChild(f);
    var list = items.filter(function(x) { return LOGF === 'all' || x.kind === LOGF; });
    if (!list.length) { c.appendChild(h('div', 'dp-empty', 'Tidak ada catatan' + (D.header.events_since ? '.' : ' (pencatatan event belum dimulai).'))); return c; }
    var shown = LOGALL ? list : list.slice(0, 60);
    c.appendChild(table(['Waktu (broker)', 'Jenis', 'Keterangan'], shown.map(function(x) { return [x.ts, { t: NAMES[x.kind] || x.kind, c: x.sev === 'bad' ? 'neg' : 'mut' }, { t: x.text, c: 'l' }]; })));
    if (list.length > shown.length) { var b = h('button', 'dp-btn', 'Tampilkan semua (' + list.length + ')'); b.type = 'button'; b.style.marginTop = '10px'; b.addEventListener('click', function() { LOGALL = true; renderAll(); }); c.appendChild(b); }
    return c;
  }

  // ---------------- render ----------------
  function renderAll() {
    var y = window.scrollY; root.textContent = '';
    var top = h('div', 'dp-top'), t = h('h2', null, 'Deep Evaluasi'), bt = h('div', 'dp-seg');
    var back = h('button', 'dp-btn', '← Jurnal'); back.type = 'button'; back.addEventListener('click', function() { var n = document.querySelector('.nav-item[data-page="jurnal"]'); if (n) n.click(); });
    var rf = h('button', 'dp-btn', '↻ Muat ulang'); rf.type = 'button'; rf.addEventListener('click', function() { P = null; load(true); });
    add(bt, back, rf); add(top, t, bt); root.appendChild(top);
    if (!D) { root.appendChild(h('div', 'dp-empty', 'Memuat…')); return; }
    if (!D.ready) { var c0 = card('Belum bisa dievaluasi'); c0.appendChild(h('div', 'dp-empty', D.message)); root.appendChild(c0); return; }
    CUR = D.header.currency || '';
    [secHeader(), secSwitch(), secCompare(), secPoints(), secCont(), secAudit(), chartCard(), secProj(), secButter(), secImport(), secLog()].forEach(function(x) { if (x) root.appendChild(x); });
    window.scrollTo(0, y);
  }

  function load(force) {
    if (force) { D = null; renderAll(); }
    api('/api/deep-eval?view=' + VIEW).then(function(d) { D = d; renderAll(); return api('/api/deep-eval/proyeksi'); })
      .then(function(p) { P = p; renderAll(); })
      .catch(function(e) { root.appendChild(h('div', 'dp-warn', 'Gagal memuat: ' + e.message + '. Pastikan backend versi terbaru berjalan (restart python backend/app.py).')); });
  }

  window.MecabotDeep = {
    open: function(el) { root = el; if (!D) { renderAll(); } load(false); },
    close: function() { /* tidak ada timer/polling; tidak ada yang perlu dihentikan */ }
  };
})();
