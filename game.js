/*
 * Fraction Pizza — PewPlay original educational game, revised shell.
 * Core kept from the original game: three levels (Halves & quarters /
 * Up to eighths / Equivalents up to twelfths), three kinds of order
 * (Serve the fraction by tapping slices, Read how much is left from
 * four fractions, Compare two plates), ten orders per shift, stars at
 * 5/8/10 right, equivalent cuts in the last level. Everything (art,
 * sound) is generated in code.
 * Revision: common pp-start/pp-panel shell, light/dark tablecloth,
 * zero-bar HUD (level panel, order/right scoreboard, red fullscreen),
 * paper order ticket, written explanation after
 * every answer, Hint button, streak chip, keyboard play (arrows +
 * Space to pick slices, Enter to serve, 1-4 to answer), pause truly
 * frozen and automatic in background. Fixes: Compare could serve a
 * whole 2/2 pizza when both plates were 1/2 outside Equivalents;
 * Read options are now checked by value so no second option can
 * secretly equal the answer.
 */
(function () {
  'use strict';

  var GAME_ID = 'fraction-pizza';
  var TAU = Math.PI * 2;
  var FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  /* Storage: keys prefixed with the game id. Old keys kept with their
     formats: level, best0/best1/best2, slices (orders right in total),
     played, muted (JSON-encoded, as the old kit wrote them). */
  var store = {
    get: function (k, d) {
      try {
        var v = localStorage.getItem(GAME_ID + ':' + k);
        if (v === null) return d;
        try { return JSON.parse(v); } catch (e) { return v; }
      } catch (e) { return d; }
    },
    set: function (k, v) {
      try { localStorage.setItem(GAME_ID + ':' + k, JSON.stringify(v)); } catch (e) { /* ignore */ }
    }
  };

  var LEVELS = [
    { label: 'Halves & quarters', dens: [2, 4] },
    { label: 'Up to eighths', dens: [2, 3, 4, 6, 8] },
    { label: 'Equivalents', dens: [2, 3, 4, 6, 8, 10, 12], equiv: true }
  ];
  var QN = 10;
  var level = Math.min(2, Math.max(0, +store.get('level', 0) || 0));

  /* DOM */
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var $ = function (id) { return document.getElementById(id); };
  var ui = {
    hud: $('hud'), hudOrder: $('hud-order'), hudDots: $('hud-dots'), hudLevel: $('hud-level'),
    hudRight: $('hud-right'), hudStreak: $('hud-streak'),
    corner: $('corner'), btnPause: $('btn-pause'), btnSound: $('btn-sound'), btnFs: $('btn-fullscreen'),
    card: $('card'), qTitle: $('q-title'), qBody: $('q-body'),
    qSub: $('q-sub'), qActions: $('q-actions'),
    sr: $('sr-status'), start: $('start'), record: $('record'),
    overlay: $('overlay'), ovTitle: $('ov-title'), ovName: $('ov-name'),
    ovText: $('ov-text'), ovPrimary: $('ov-primary'),
    ovSecondary: $('ov-secondary'), ovMenu: $('ov-menu')
  };
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  function announce(msg) { if (ui.sr) ui.sr.textContent = msg; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function gcd(a, b) { return b ? gcd(b, a % b) : a; }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  /* seeded rng, same family the original art used for toppings */
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Sound: tiny Web Audio synth */
  var Snd = {
    ac: null, muted: store.get('muted', false) === true,
    init: function () {
      if (!this.ac) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) { try { this.ac = new AC(); } catch (e) { this.ac = null; } }
      }
      if (this.ac && this.ac.state === 'suspended') this.ac.resume();
    },
    setMuted: function (m) { this.muted = m; store.set('muted', m); },
    ok: function () { return this.ac && this.ac.state === 'running' && !this.muted; },
    tone: function (f0, f1, dur, type, vol, delay) {
      if (!this.ok()) return;
      var t = this.ac.currentTime + (delay || 0);
      var o = this.ac.createOscillator(), g = this.ac.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.ac.destination);
      o.start(t); o.stop(t + dur + 0.02);
    },
    noise: function (dur, vol, freq) {
      if (!this.ok()) return;
      var n = Math.floor(this.ac.sampleRate * dur);
      var buf = this.ac.createBuffer(1, n, this.ac.sampleRate);
      var ch = buf.getChannelData(0);
      for (var i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var src = this.ac.createBufferSource(); src.buffer = buf;
      var f = this.ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq || 1800;
      var g = this.ac.createGain(); g.gain.value = vol || 0.05;
      src.connect(f); f.connect(g); g.connect(this.ac.destination);
      src.start();
    },
    pickSlice: function () { this.noise(0.04, 0.05, 1800); },
    click: function () { this.tone(660, 660, 0.05, 'square', 0.06); },
    right: function () { this.tone(660, 660, 0.08, 'triangle', 0.1); this.tone(990, 990, 0.12, 'triangle', 0.08, 0.09); },
    wrong: function () { this.tone(180, 150, 0.25, 'sawtooth', 0.05); },
    win: function () { var self = this; [523, 659, 784, 1047].forEach(function (f, i) { self.tone(f, f, 0.32, 'triangle', 0.14, i * 0.09); }); },
    lose: function () { var self = this; [392, 330, 262].forEach(function (f, i) { self.tone(f, f, 0.36, 'sawtooth', 0.07, i * 0.12); }); }
  };
  function syncSoundBtn() {
    ui.btnSound.setAttribute('aria-pressed', Snd.muted ? 'false' : 'true');
    ui.btnSound.setAttribute('aria-label', Snd.muted ? 'Sound off' : 'Sound on');
  }

  /* ---- questions (original generation, compare/read fixes noted) ---- */
  function pizza(n, seed) {
    var r = rng(seed), tops = [];
    for (var i = 0; i < 26; i++) {
      var a = r() * 7, d = Math.sqrt(r()) * 0.72, k = r();
      tops.push({ a: a, d: d, k: k < 0.45 ? 'pep' : k < 0.6 ? 'mush' : k < 0.8 ? 'olive' : 'basil', s: 0.8 + r() * 0.4, rot: r() * 7 });
    }
    return { n: n, tops: tops, sel: new Array(n).fill(false), eaten: new Array(n).fill(false), seed: seed };
  }

  var G = null;        // shift state
  var screen = 'start'; // start | play | pause | over
  var geo = { W: 0, H: 0, land: true, hits: [] };
  var fx = [];         // confetti bursts

  function newQ() {
    var L = LEVELS[level];
    var kinds = level === 0 ? ['serve', 'read', 'serve', 'compare'] : ['serve', 'read', 'compare'];
    var kind = pick(kinds);
    var den = pick(L.dens), num = 1 + Math.floor(Math.random() * (den - 1));
    if (den === 2) num = 1;
    G.q = { kind: kind, num: num, den: den };
    G.answered = false; G.ok = false; G.feedT = 0; G.picked = -1;
    G.hint = false; G.cursor = 0; G.explain = '';
    if (kind === 'serve') {
      /* in Equivalents the pizza may be cut finer than the fraction */
      var cut = den;
      if (L.equiv && Math.random() < 0.6) {
        var m = pick([2, 3].filter(function (k) { return den * k <= 12; }));
        if (m) cut = den * m;
      }
      G.P = [pizza(cut, Math.floor(Math.random() * 1e5))];
    } else if (kind === 'read') {
      var p = pizza(den, Math.floor(Math.random() * 1e5)), i;
      for (i = num; i < den; i++) p.eaten[i] = true;
      G.P = [p];
      var g = gcd(num, den);
      if (L.equiv && g > 1) G.q.alt = (num / g) + '/' + (den / g);
      var opts = new Set([num + '/' + den]);
      var seenVal = new Set([num / gcd(num, den) + '/' + den / gcd(num, den)]);
      var cands = [(den - num) + '/' + den, num + '/' + (den + 1),
        Math.min(num + 1, den) + '/' + den, Math.max(1, num - 1) + '/' + den,
        '1/' + den, num + '/' + (den * 2)];
      /* by value, not by string: no option may secretly equal the answer */
      shuffle(cands).forEach(function (c) {
        if (opts.size >= 4 || c === G.q.alt) return;
        var ab = c.split('/'), a = +ab[0], b = +ab[1];
        if (a < 1 || a >= b) return;
        if (a * den === num * b) return;
        var gv = gcd(a, b), rv = (a / gv) + '/' + (b / gv);
        if (seenVal.has(rv)) return;
        seenVal.add(rv);
        opts.add(c);
      });
      for (var t = 0; opts.size < 4 && t < 80; t++) {
        var b2 = 2 + Math.floor(Math.random() * 7), a2 = 1 + Math.floor(Math.random() * (b2 - 1));
        var g2 = gcd(a2, b2), rv2 = (a2 / g2) + '/' + (b2 / g2);
        if (a2 * den !== num * b2 && !seenVal.has(rv2)) { seenVal.add(rv2); opts.add(a2 + '/' + b2); }
      }
      G.opts = shuffle(Array.from(opts));
      if (G.q.alt && Math.random() < 0.5) G.opts[G.opts.indexOf(num + '/' + den)] = G.q.alt;
    } else {
      var d2 = pick(L.dens), n2 = 1 + Math.floor(Math.random() * (d2 - 1));
      if (d2 === 2) n2 = 1;
      var forcedEq = false;
      if (L.equiv && Math.random() < 0.3) {
        var k2 = pick([2, 3].filter(function (k) { return den * k <= 12; }));
        if (k2) { d2 = den * k2; n2 = num * k2; forcedEq = true; }
      }
      if (!forcedEq && !L.equiv && num * d2 === n2 * den) {
        /* resample plate B: the old n2+1 could make a whole 2/2 pizza */
        for (var t2 = 0; t2 < 60 && num * d2 === n2 * den; t2++) {
          d2 = pick(L.dens); n2 = 1 + Math.floor(Math.random() * (d2 - 1));
          if (d2 === 2) n2 = 1;
        }
      }
      var pa = pizza(den, Math.floor(Math.random() * 1e5));
      var pb = pizza(d2, Math.floor(Math.random() * 1e5));
      for (var i2 = num; i2 < den; i2++) pa.eaten[i2] = true;
      for (var i3 = n2; i3 < d2; i3++) pb.eaten[i3] = true;
      G.P = [pa, pb]; G.q.n2 = n2; G.q.d2 = d2;
    }
    renderCard(); renderHud();
    announce(questionText());
  }

  function questionText() {
    var q = G.q;
    if (q.kind === 'serve') return 'Order ' + (G.qi + 1) + ' of ' + QN + ': serve ' + q.num + '/' + q.den + ' of the pizza. Tap slices to pick them up.';
    if (q.kind === 'read') return 'Order ' + (G.qi + 1) + ' of ' + QN + ': how much pizza is left?';
    return 'Order ' + (G.qi + 1) + ' of ' + QN + ': which plate has more pizza, A or B, or the same amount?';
  }
  function hintText() {
    var q = G.q;
    if (q.kind === 'serve') {
      if (G.P[0].n !== q.den) return 'Hint: this pizza is cut into ' + G.P[0].n + ' slices. How many ' + G.P[0].n + 'ths make ' + q.num + '/' + q.den + '?';
      return 'Hint: the bottom number says how many equal slices; the top number says how many you need.';
    }
    if (q.kind === 'read') return 'Hint: count the slices still on the board, then count all the slices the pizza was cut into.';
    return 'Hint: imagine both pizzas cut into the same number of slices, then count.';
  }

  function judge(ok, explain) {
    if (G.answered) return;
    G.answered = true; G.ok = ok; G.feedT = 0; G.explain = explain;
    if (ok) {
      G.right++; G.streak++;
      G.bestStreak = Math.max(G.bestStreak, G.streak);
      Snd.right();
      if (!reduced) burst(geo.W * (geo.land ? 0.34 : 0.5), geo.H * 0.42);
    } else {
      G.streak = 0;
      Snd.wrong();
    }
    renderCard(); renderHud();
    announce((ok ? 'Correct. ' : 'Not quite. ') + explain);
  }
  function checkServe() {
    if (!G || G.q.kind !== 'serve' || G.answered || screen !== 'play') return;
    var p = G.P[0], k = p.sel.filter(Boolean).length, q = G.q;
    var need = q.num * p.n / q.den;
    var ok = k * q.den === q.num * p.n;
    var explain;
    if (ok) {
      explain = k + '/' + p.n + ' slices' + (p.n !== q.den ? ' is the same as ' : ' is ') + q.num + '/' + q.den + ' of the pizza.';
    } else {
      explain = q.num + '/' + q.den + ' of ' + p.n + ' slices is ' + need + (need === 1 ? ' slice' : ' slices') + '. You picked ' + k + '.';
    }
    judge(ok, explain);
  }
  function answerRead(i) {
    if (!G || G.q.kind !== 'read' || G.answered || screen !== 'play') return;
    G.picked = i;
    var q = G.q, right = G.opts[i] === q.num + '/' + q.den || G.opts[i] === q.alt;
    var explain = q.num + ' of ' + q.den + ' slices are left: ' + q.num + '/' + q.den +
      (q.alt ? ', which is the same as ' + q.alt : '') + '.';
    judge(right, explain);
  }
  function answerCompare(i) {
    if (!G || G.q.kind !== 'compare' || G.answered || screen !== 'play') return;
    G.picked = i;
    var q = G.q, cmp = q.num * q.d2 - q.n2 * q.den;
    var right = (cmp > 0 && i === 0) || (cmp < 0 && i === 1) || (cmp === 0 && i === 2);
    var explain = 'Plate A is ' + q.num + '/' + q.den + ' and plate B is ' + q.n2 + '/' + q.d2 + ' — ' +
      (cmp > 0 ? 'A has more.' : cmp < 0 ? 'B has more.' : 'they hold the same amount.');
    judge(right, explain);
  }

  function finish() {
    G.over = true; screen = 'over';
    var key = 'best' + level, best = +store.get(key, 0) || 0;
    var rec = G.right > best;
    if (rec) store.set(key, G.right);
    store.set('slices', (+store.get('slices', 0) || 0) + G.right);
    var stars = G.right >= 10 ? 3 : G.right >= 8 ? 2 : G.right >= 5 ? 1 : 0;
    if (G.right >= 8) Snd.win(); else Snd.lose();
    ui.ovTitle.textContent = LEVELS[level].label + ' · shift over';
    ui.ovName.textContent = stars === 3 ? 'Master pizzaiolo!' : stars >= 2 ? 'Tasty work!' : 'Keep practising';
    ui.ovText.textContent =
      '★'.repeat(stars) + '☆'.repeat(3 - stars) + '  ' + G.right + '/' + QN + ' orders right' +
      (rec && best > 0 ? ' — new best!' : '') + '\n' +
      'Best on this level: ' + Math.max(best, G.right) + '/' + QN +
      ' · best streak: ' + G.bestStreak +
      '\nOrders right in total: ' + (+store.get('slices', 0) || 0);
    ui.ovPrimary.textContent = 'Next shift';
    ui.ovSecondary.textContent = 'Main menu';
    ui.ovMenu.classList.add('hidden');
    ui.overlay.classList.remove('hidden');
    ui.ovPrimary.focus();
    announce(ui.ovName.textContent + ' ' + G.right + ' of ' + QN + ' orders right.');
  }

  function startShift(lv) {
    Snd.init();
    level = clamp(lv, 0, 2);
    store.set('level', level);
    store.set('played', (+store.get('played', 0) || 0) + 1);
    G = { qi: 0, right: 0, streak: 0, bestStreak: 0, over: false, q: null, P: [], opts: [] };
    screen = 'play';
    ui.start.classList.add('hidden');
    ui.overlay.classList.add('hidden');
    ui.hud.classList.remove('hidden');
    ui.card.classList.remove('hidden');
    newQ();
  }
  function toMenu() {
    screen = 'start';
    ui.overlay.classList.add('hidden');
    ui.hud.classList.add('hidden');
    ui.card.classList.add('hidden');
    ui.start.classList.remove('hidden');
    updateRecord();
  }
  function updateRecord() {
    var b = [0, 1, 2].map(function (i) { return (+store.get('best' + i, 0) || 0) + '/10'; });
    var total = +store.get('slices', 0) || 0;
    ui.record.textContent = total > 0
      ? 'Best shifts — Halves & quarters ' + b[0] + ' · Up to eighths ' + b[1] + ' · Equivalents ' + b[2] + ' · ' + total + ' orders right in total'
      : 'Serve, read and compare: ten orders, up to three stars.';
  }

  /* ---- order card (DOM) ---- */
  function fracHtml(s, cls) {
    var ab = s.split('/');
    return '<span class="frac ' + (cls || '') + '" role="img" aria-label="' + ab[0] + ' over ' + ab[1] + '">' +
      '<span class="num">' + ab[0] + '</span><span class="bar"></span><span class="den">' + ab[1] + '</span></span>';
  }
  function renderHud() {
    if (!G) return;
    ui.hudLevel.textContent = LEVELS[level].label;
    ui.hudOrder.textContent = Math.min(G.qi + 1, QN) + '/' + QN;
    var dots = '';
    for (var i = 0; i < QN; i++) dots += '<i class="' + (i < G.qi ? 'done' : i === G.qi ? 'now' : '') + '"></i>';
    ui.hudDots.innerHTML = dots;
    ui.hudRight.textContent = G.right;
    ui.hudStreak.textContent = G.streak >= 2
      ? 'Streak ×' + G.streak + ' — keep serving!'
      : 'Ten orders · up to ★★★';
  }
  function renderCard() {
    if (!G || !G.q) return;
    var q = G.q, html = '';
    ui.qSub.className = '';
    if (q.kind === 'serve') {
      ui.qTitle.textContent = 'Order for table 4';
      ui.qBody.innerHTML = fracHtml(q.num + '/' + q.den, 'big') + '<span class="q-of">of the pizza</span>';
      var k = G.P[0].sel.filter(Boolean).length;
      ui.qSub.textContent = G.answered ? (G.ok ? '✓ ' : '✕ ') + G.explain
        : G.hint ? hintText()
        : 'Tap slices to pick them up. Selected: ' + k + '/' + G.P[0].n + ' slices.';
      html = '<button id="btn-serve" class="pp-btn primary span2" type="button"' + (G.answered ? ' disabled' : '') + '>' +
        (G.answered ? (G.ok ? 'Correct!' : 'Not quite') : 'Serve') + '</button>' +
        '<button id="btn-hint" class="pp-btn span2" type="button"' + (G.answered || G.hint ? ' disabled' : '') + '>Hint</button>';
    } else if (q.kind === 'read') {
      ui.qTitle.textContent = 'How much pizza is left?';
      ui.qBody.innerHTML = '';
      ui.qSub.textContent = G.answered ? (G.ok ? '✓ ' : '✕ ') + G.explain
        : G.hint ? hintText() : 'Choose the fraction of pizza still on the board.';
      html = G.opts.map(function (o, i) {
        var right = o === q.num + '/' + q.den || o === q.alt;
        var cls = G.answered ? (right ? ' right' : G.picked === i ? ' wrong' : '') : '';
        return '<button class="pp-btn opt' + cls + '" type="button" data-opt="' + i + '"' +
          (G.answered ? ' disabled' : '') + ' aria-label="Answer ' + (i + 1) + ': ' + o.replace('/', ' over ') + '">' +
          '<span class="key">' + (i + 1) + '</span>' + fracHtml(o) + '</button>';
      }).join('') +
        '<button id="btn-hint" class="pp-btn span2" type="button"' + (G.answered || G.hint ? ' disabled' : '') + '>Hint</button>';
    } else {
      ui.qTitle.textContent = 'Which plate has more pizza?';
      ui.qBody.innerHTML = '';
      ui.qSub.textContent = G.answered ? (G.ok ? '✓ ' : '✕ ') + G.explain
        : G.hint ? hintText() : 'Tap a plate, or choose below.';
      var cmp = q.num * q.d2 - q.n2 * q.den;
      var labels = ['Plate A', 'Plate B', 'Same amount'];
      html = labels.map(function (lab, i) {
        var right = (cmp > 0 && i === 0) || (cmp < 0 && i === 1) || (cmp === 0 && i === 2);
        var cls = G.answered ? (right ? ' right' : G.picked === i ? ' wrong' : '') : '';
        return '<button class="pp-btn' + (i === 2 ? ' span2' : '') + cls + '" type="button" data-pick="' + i + '"' +
          (G.answered ? ' disabled' : '') + '><span class="key">' + (i + 1) + '</span> ' + lab + '</button>';
      }).join('') +
        '<button id="btn-hint" class="pp-btn span2" type="button"' + (G.answered || G.hint ? ' disabled' : '') + '>Hint</button>';
    }
    if (G.answered) ui.qSub.className = G.ok ? 'ok' : 'bad';
    ui.qActions.innerHTML = html;
    var serve = $('btn-serve');
    if (serve) serve.addEventListener('click', function () { Snd.init(); checkServe(); });
    var hint = $('btn-hint');
    if (hint) hint.addEventListener('click', function () {
      Snd.init(); Snd.click(); G.hint = true; renderCard();
    });
    Array.prototype.forEach.call(ui.qActions.querySelectorAll('[data-opt]'), function (b) {
      b.addEventListener('click', function () { Snd.init(); answerRead(+b.getAttribute('data-opt')); });
    });
    Array.prototype.forEach.call(ui.qActions.querySelectorAll('[data-pick]'), function (b) {
      b.addEventListener('click', function () { Snd.init(); answerCompare(+b.getAttribute('data-pick')); });
    });
  }

  /* ---- drawing ---- */
  function burst(x, y) {
    var cols = ['#f2b632', '#e8402a', '#fff3c0', '#4ab060'];
    for (var i = 0; i < 22; i++) {
      var a = Math.random() * TAU, sp = 60 + Math.random() * 180;
      fx.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 90, life: 0.8, t: 0, col: cols[i % cols.length] });
    }
  }
  function table(W, H) {
    var dark = isDark();
    ctx.fillStyle = dark ? '#2a140d' : '#f2ece0';
    ctx.fillRect(0, 0, W, H);
    var q = 36;
    for (var x = 0; x < W; x += q) for (var y = 0; y < H; y += q) {
      var ix = Math.floor(x / q), iy = Math.floor(y / q);
      if ((ix + iy) % 2 < 1) { ctx.fillStyle = dark ? 'rgba(150,35,30,.30)' : 'rgba(190,40,40,.42)'; ctx.fillRect(x, y, q, q); }
      if (ix % 2 < 1 && iy % 2 < 1) { ctx.fillStyle = dark ? 'rgba(110,20,20,.30)' : 'rgba(150,20,20,.30)'; ctx.fillRect(x, y, q, q); }
    }
    /* hanging-lamp glow over the table */
    var lamp = ctx.createRadialGradient(W / 2, -H * 0.25, 10, W / 2, -H * 0.25, Math.max(W, H) * 0.95);
    lamp.addColorStop(0, dark ? 'rgba(255,190,90,.30)' : 'rgba(255,225,160,.55)');
    lamp.addColorStop(1, 'rgba(255,225,160,0)');
    ctx.fillStyle = lamp; ctx.fillRect(0, 0, W, H);
    /* flour dust and basil leaves scattered on the cloth (fixed spots) */
    var pr = rng(42);
    for (var fi = 0; fi < 46; fi++) {
      ctx.fillStyle = dark ? 'rgba(255,240,210,.13)' : 'rgba(255,252,240,.5)';
      ctx.beginPath();
      ctx.arc(pr() * W, pr() * H, 1 + pr() * 2.6, 0, TAU); ctx.fill();
    }
    for (var bi = 0; bi < 7; bi++) {
      var bx = pr() * W, by = H * 0.72 + pr() * H * 0.24;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(pr() * 7);
      ctx.fillStyle = dark ? 'rgba(46,125,50,.55)' : 'rgba(46,125,50,.75)';
      ctx.beginPath(); ctx.ellipse(0, 0, 11, 5, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(20,70,25,.6)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.stroke();
      ctx.restore();
    }
    var g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.78);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, dark ? 'rgba(0,0,0,.55)' : 'rgba(60,20,10,.38)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function drawPizza(p, cx, cy, R, cursor) {
    /* wooden board */
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#a8703a';
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.12, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(120,72,30,.55)';
    [1.04, 0.94].forEach(function (f) {
      ctx.lineWidth = Math.max(1.5, R * 0.012);
      ctx.beginPath(); ctx.arc(cx, cy, R * f, 0, TAU); ctx.stroke();
    });
    ctx.strokeStyle = 'rgba(60,30,10,.45)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.12, 0, TAU); ctx.stroke();

    var n = p.n, step = TAU / n;
    for (var i = 0; i < n; i++) {
      var a0 = -Math.PI / 2 + i * step, a1 = a0 + step, mid = (a0 + a1) / 2;
      var lift = p.sel[i] ? R * 0.12 : 0;
      var ox = Math.cos(mid) * lift, oy = Math.sin(mid) * lift;
      if (p.eaten[i]) {
        /* eaten slice: crumbs and a little oil stay on the board */
        ctx.fillStyle = isDark() ? 'rgba(190,120,55,.30)' : 'rgba(160,100,40,.25)';
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R * 0.98, a0, a1); ctx.closePath(); ctx.fill();
        var r0 = rng(p.seed + i);
        for (var k0 = 0; k0 < 6; k0++) {
          var aa = a0 + r0() * step, dd = r0() * R * 0.9;
          ctx.fillStyle = '#d8a050';
          ctx.beginPath(); ctx.arc(cx + Math.cos(aa) * dd, cy + Math.sin(aa) * dd, 1.5 + r0() * 2, 0, TAU); ctx.fill();
        }
        continue;
      }
      ctx.save(); ctx.translate(ox, oy);
      if (p.sel[i]) { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 6; }
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a0, a1); ctx.closePath();
      var crust = ctx.createRadialGradient(cx, cy, R * 0.8, cx, cy, R);
      crust.addColorStop(0, '#e8a850'); crust.addColorStop(0.6, '#d08a38'); crust.addColorStop(1, '#a8601e');
      ctx.fillStyle = crust; ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.save(); ctx.clip();
      ctx.fillStyle = '#c8301e';
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.86, 0, TAU); ctx.fill();
      var r = rng(p.seed);
      ctx.fillStyle = '#f8e8b0';
      for (var k1 = 0; k1 < 64; k1++) {
        var a = r() * 7, d = Math.sqrt(r()) * R * 0.8;
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, R * (0.035 + r() * 0.045), R * (0.028 + r() * 0.04), r() * 3, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(210,140,40,.35)';
      for (var k2 = 0; k2 < 30; k2++) {
        var a2 = r() * 7, d2 = Math.sqrt(r()) * R * 0.8;
        ctx.beginPath(); ctx.arc(cx + Math.cos(a2) * d2, cy + Math.sin(a2) * d2, R * 0.02, 0, TAU); ctx.fill();
      }
      p.tops.forEach(function (t) {
        var x = cx + Math.cos(t.a) * t.d * R, y = cy + Math.sin(t.a) * t.d * R, s = R * 0.07 * t.s;
        if (t.k === 'pep') {
          ctx.fillStyle = '#9a1e14'; ctx.beginPath(); ctx.arc(x, y, s * 1.2, 0, TAU); ctx.fill();
          ctx.fillStyle = 'rgba(255,200,150,.25)'; ctx.beginPath(); ctx.arc(x - s * 0.3, y - s * 0.3, s * 0.5, 0, TAU); ctx.fill();
        } else if (t.k === 'mush') {
          ctx.save(); ctx.translate(x, y); ctx.rotate(t.rot);
          ctx.fillStyle = '#d8c8a8';
          ctx.beginPath(); ctx.arc(0, 0, s, Math.PI, 0); ctx.fill();
          ctx.fillRect(-s * 0.3, 0, s * 0.6, s * 0.8);
          ctx.restore();
        } else if (t.k === 'olive') {
          ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = s * 0.45;
          ctx.beginPath(); ctx.arc(x, y, s * 0.6, 0, TAU); ctx.stroke();
        } else {
          ctx.save(); ctx.translate(x, y); ctx.rotate(t.rot);
          ctx.fillStyle = '#2a7a2a';
          ctx.beginPath(); ctx.ellipse(0, 0, s * 1.3, s * 0.6, 0, 0, TAU); ctx.fill();
          ctx.restore();
        }
      });
      ctx.restore();
      ctx.strokeStyle = 'rgba(120,60,20,.6)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R); ctx.stroke();
      if (p.sel[i]) {
        ctx.strokeStyle = '#fff3a0'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a0, a1); ctx.closePath(); ctx.stroke();
        /* tick badge: selection is a shape too, not only colour */
        var bx = cx + Math.cos(mid) * R * 0.62, by = cy + Math.sin(mid) * R * 0.62, br = Math.max(10, R * 0.11);
        ctx.fillStyle = '#2e7d32';
        ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(2, br * 0.28); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(bx - br * 0.45, by);
        ctx.lineTo(bx - br * 0.12, by + br * 0.38);
        ctx.lineTo(bx + br * 0.5, by - br * 0.42);
        ctx.stroke();
      }
      if (cursor === i && !G.answered) {
        ctx.strokeStyle = isDark() ? '#ffd27a' : '#6a2a1a';
        ctx.lineWidth = 3; ctx.setLineDash([7, 6]);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R * 1.03, a0, a1); ctx.closePath(); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }
  function plateBadge(x, y, letter) {
    ctx.fillStyle = 'rgba(70,22,12,.88)';
    ctx.beginPath(); ctx.arc(x, y, 17, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,243,208,.6)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#fff3d0';
    ctx.font = '900 16px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(letter, x, y + 1);
  }
  function fracLabel(s, x, y, size) {
    var ab = s.split('/');
    ctx.fillStyle = 'rgba(70,22,12,.88)';
    var w = size * 1.5, h = size * 2.1;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - w / 2, y - h / 2, w, h, 10); else ctx.rect(x - w / 2, y - h / 2, w, h);
    ctx.fill();
    ctx.fillStyle = '#fff3d0';
    ctx.font = '900 ' + size + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(ab[0], x, y - size * 0.52);
    ctx.fillRect(x - size * 0.42, y - 1.5, size * 0.84, 3);
    ctx.fillText(ab[1], x, y + size * 0.52);
  }

  function draw() {
    var W = geo.W, H = geo.H;
    if (!W || !H) return;
    table(W, H);
    geo.hits = [];
    if (!G || screen === 'start') {
      /* quiet backdrop behind the start cards */
      var demo = pizza(8, 7);
      demo.eaten[6] = demo.eaten[7] = true; demo.sel[1] = demo.sel[2] = true;
      drawPizza(demo, W / 2, H / 2, Math.min(W, H) * 0.34, -1);
      return;
    }
    var q = G.q, land = geo.land;
    var cardW = land ? Math.min(350, W * 0.34) + 32 : 0;
    var areaW = W - cardW;
    if (q.kind === 'compare') {
      var R, pos;
      if (land) {
        R = Math.min(areaW * 0.20, H * (H < 520 ? 0.30 : 0.34), 210);
        pos = [[areaW * 0.27, H * (H < 520 ? 0.60 : 0.54)], [areaW * 0.73, H * (H < 520 ? 0.60 : 0.54)]];
      } else {
        R = Math.min(W * 0.205, H * 0.19, 180);
        pos = [[W * 0.27, H * 0.36], [W * 0.73, H * 0.36]];
      }
      var cmp = q.num * q.d2 - q.n2 * q.den;
      pos.forEach(function (xy, i) {
        drawPizza(G.P[i], xy[0], xy[1], R, -1);
        plateBadge(xy[0] - R * 0.78, xy[1] - R * 0.95, i === 0 ? 'A' : 'B');
        var right = (cmp > 0 && i === 0) || (cmp < 0 && i === 1);
        if (G.answered) {
          if (right || G.picked === i) {
            ctx.strokeStyle = right ? '#4ab060' : '#d84a3a';
            ctx.lineWidth = 6;
            ctx.beginPath(); ctx.arc(xy[0], xy[1], R * 1.2, 0, TAU); ctx.stroke();
          }
          fracLabel(i ? q.n2 + '/' + q.d2 : q.num + '/' + q.den, xy[0], xy[1] + R * 1.38, 20);
        }
        geo.hits.push({ x: xy[0], y: xy[1], r: R * 1.14, a: 'pick', i: i });
      });
    } else {
      var R1, cx, cy;
      if (land) {
        R1 = Math.min(areaW * 0.36, H * (H < 520 ? 0.32 : 0.37), 270);
        cx = areaW / 2; cy = H * (H < 520 ? 0.60 : 0.55);
      } else {
        R1 = Math.min(W * 0.38, H * 0.24, 220);
        cx = W / 2; cy = 158 + R1 * 1.16;
      }
      drawPizza(G.P[0], cx, cy, R1, q.kind === 'serve' ? G.cursor : -1);
      geo.hits.push({ x: cx, y: cy, r: R1 * 1.14, a: 'pizza', i: 0 });
    }
    /* confetti */
    fx = fx.filter(function (f) { return f.t < f.life; });
    fx.forEach(function (f) {
      ctx.globalAlpha = Math.max(0, 1 - f.t / f.life);
      ctx.fillStyle = f.col;
      ctx.beginPath(); ctx.arc(f.x, f.y, 4, 0, TAU); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  /* ---- loop / resize ---- */
  var lastT = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0.016);
    lastT = t;
    if (screen === 'play' && G && !G.over) {
      fx.forEach(function (f) {
        f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 260 * dt;
      });
      if (G.answered) {
        G.feedT += dt;
        if (G.feedT > (G.ok ? 1.5 : 3.0)) {
          G.qi++;
          if (G.qi >= QN) finish(); else newQ();
        }
      }
    }
    draw();
  }
  function resize() {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    geo.W = window.innerWidth; geo.H = window.innerHeight;
    geo.land = geo.W > geo.H * 1.1;
    canvas.width = Math.round(geo.W * dpr);
    canvas.height = Math.round(geo.H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('pewplay-theme', draw);

  /* ---- pause ---- */
  function pause() {
    if (screen !== 'play') return;
    screen = 'pause';
    ui.ovTitle.textContent = LEVELS[level].label;
    ui.ovName.textContent = 'Paused';
    ui.ovText.textContent = 'Order ' + (G.qi + 1) + ' of ' + QN + ' · ' + G.right + ' right so far.';
    ui.ovPrimary.textContent = 'Resume';
    ui.ovSecondary.textContent = 'Restart shift';
    ui.ovMenu.classList.remove('hidden');
    ui.overlay.classList.remove('hidden');
    ui.ovPrimary.focus();
  }
  function resume() {
    if (screen !== 'pause') return;
    screen = 'play';
    ui.overlay.classList.add('hidden');
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) pause(); });
  window.addEventListener('blur', pause);

  /* ---- input ---- */
  canvas.addEventListener('pointerdown', function (e) {
    Snd.init();
    if (screen !== 'play' || !G || G.answered || G.over) return;
    var x = e.clientX, y = e.clientY;
    for (var hi = 0; hi < geo.hits.length; hi++) {
      var h = geo.hits[hi];
      if (Math.hypot(x - h.x, y - h.y) > h.r) continue;
      if (h.a === 'pick') { answerCompare(h.i); return; }
      if (h.a === 'pizza' && G.q.kind === 'serve') {
        var p = G.P[0];
        if (Math.hypot(x - h.x, y - h.y) > h.r / 1.14 * 1.15) return;
        var a = Math.atan2(y - h.y, x - h.x) + Math.PI / 2;
        a = (a + TAU) % TAU;
        var i = Math.floor(a / (TAU / p.n)) % p.n;
        p.sel[i] = !p.sel[i];
        G.cursor = i;
        Snd.pickSlice();
        renderCard();
        announce((p.sel[i] ? 'Picked up' : 'Put back') + ' a slice. Selected ' +
          p.sel.filter(Boolean).length + ' of ' + p.n + ' slices.');
        return;
      }
    }
  });
  document.addEventListener('keydown', function (e) {
    var onButton = e.target && e.target.closest && e.target.closest('button');
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (e.code === 'Escape' && fsElement()) return;   // Esc leaves fullscreen, no pause
      if (screen === 'play') { pause(); e.preventDefault(); }
      else if (screen === 'pause') { resume(); e.preventDefault(); }
      return;
    }
    if (screen !== 'play' || !G || G.over) return;
    Snd.init();
    if (e.code === 'KeyM') { toggleSound(); return; }
    if (G.answered) return;
    var q = G.q;
    if (q.kind === 'serve') {
      var n = G.P[0].n;
      if (e.code === 'ArrowRight' || e.code === 'ArrowDown') { G.cursor = (G.cursor + 1) % n; e.preventDefault(); }
      else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') { G.cursor = (G.cursor + n - 1) % n; e.preventDefault(); }
      else if (e.code === 'Space' && !onButton && !e.repeat) {
        G.P[0].sel[G.cursor] = !G.P[0].sel[G.cursor];
        Snd.pickSlice(); renderCard(); e.preventDefault();
      } else if (e.code === 'Enter' && !onButton) { checkServe(); e.preventDefault(); }
    } else if (q.kind === 'read') {
      var num = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3 }[e.code];
      if (num !== undefined && num < G.opts.length) answerRead(num);
    } else {
      if (e.code === 'Digit1' || e.code === 'KeyA') answerCompare(0);
      else if (e.code === 'Digit2' || e.code === 'KeyB') answerCompare(1);
      else if (e.code === 'Digit3' || e.code === 'KeyS') answerCompare(2);
    }
  });

  function toggleSound() {
    Snd.init();
    Snd.setMuted(!Snd.muted);
    syncSoundBtn();
    if (!Snd.muted) Snd.click();
  }
  ui.btnSound.addEventListener('click', toggleSound);
  ui.btnPause.addEventListener('click', function () { Snd.init(); pause(); });
  [0, 1, 2].forEach(function (lv) {
    $('btn-level-' + lv).addEventListener('click', function () { startShift(lv); });
  });
  ui.ovPrimary.addEventListener('click', function () {
    Snd.init();
    if (screen === 'pause') resume();
    else if (screen === 'over') startShift(level);
  });
  ui.ovSecondary.addEventListener('click', function () {
    Snd.init();
    if (screen === 'pause') startShift(level);
    else if (screen === 'over') toMenu();
  });
  ui.ovMenu.addEventListener('click', function () { Snd.init(); toMenu(); });

  /* fullscreen: red button inside the game, also in the menu.
     iPhone Safari has no element fullscreen: button hidden.
     If the request is refused (iframe without allowfullscreen) it hides. */
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    var el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { ui.btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) ui.btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  ui.btnFs.addEventListener('click', function () {
    Snd.init(); Snd.click();
    try {
      var pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        var el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(function () { ui.btnFs.classList.add('hidden'); });
    } catch (err) { ui.btnFs.classList.add('hidden'); }
    ui.btnFs.blur();
  });

  /* test/screenshot hook: arrange a deterministic-looking order */
  function arrange(n) {
    startShift(n === 3 ? 2 : n - 1);
    var kinds = { 1: 'serve', 2: 'read', 3: 'compare' };
    for (var k = 0; k < 60 && G.q.kind !== kinds[n]; k++) newQ();
    G.qi = [0, 2, 5, 7][n]; G.right = [0, 2, 4, 6][n];
    G.streak = n === 1 ? 0 : 2; G.bestStreak = G.streak;
    if (n === 1) {
      var p = G.P[0], need = G.q.num * p.n / G.q.den;
      for (var i = 0; i < need; i++) p.sel[i] = true;
      G.cursor = need % p.n;
    }
    renderCard(); renderHud();
  }
  window.__fractionPizza = {
    arrange: arrange,
    debug: function () {
      if (!G) return { screen: screen, level: level };
      return {
        screen: screen, level: level, qi: G.qi, right: G.right,
        streak: G.streak, answered: G.answered, ok: G.ok, over: G.over,
        q: G.q, opts: G.opts, picked: G.picked,
        P: G.P.map(function (p) { return { n: p.n, sel: p.sel.slice(), eaten: p.eaten.slice() }; })
      };
    }
  };

  resize();
  syncSoundBtn();
  updateRecord();
  requestAnimationFrame(frame);
})();
