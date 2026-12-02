// ================================================================
//  FRACTION PIZZA — PewPlay
//  @bg #6a2a1a
//  @accent #f2b632
//  @files art.js
//  Le frazioni con la pizza: servire la frazione richiesta toccando
//  le fette, riconoscere la frazione di pizza rimasta e confrontare
//  due pizze. Frazioni equivalenti nei livelli più avanzati.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp, rand } = PP;
  const A = PP.art;
  const GAME_ID = 'fraction-pizza';
  const LEVELS = [{ label: 'Halves & quarters', dens: [2, 4] }, { label: 'Up to eighths', dens: [2, 3, 4, 6, 8] }, { label: 'Equivalents', dens: [2, 3, 4, 6, 8, 10, 12], equiv: true }];
  const QN = 10;

  let level = 0, frozen = false;
  let G = null, geo = {};
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);

  function pizza(n, seed) {
    const r = A.rng(seed), tops = [];
    for (let i = 0; i < 26; i++) { const a = r() * 7, d = Math.sqrt(r()) * 0.72; tops.push({ a, d, k: r() < 0.45 ? 'pep' : r() < 0.6 ? 'mush' : r() < 0.8 ? 'olive' : 'basil', s: 0.8 + r() * 0.4, rot: r() * 7 }); }
    return { n, tops, sel: new Array(n).fill(false), eaten: new Array(n).fill(false), seed };
  }
  function newQ() {
    const L = LEVELS[level], kinds = level === 0 ? ['serve', 'read', 'serve', 'compare'] : ['serve', 'read', 'compare'], kind = PP.pick(kinds);
    let den = PP.pick(L.dens), num = 1 + Math.floor(Math.random() * (den - 1));
    if (den === 2) num = 1;
    G.q = { kind, num, den }; G.answered = false; G.feedT = 0; G.picked = -1;
    if (kind === 'serve') {
      // in "Equivalents" la pizza può essere tagliata più fine della frazione richiesta
      let cut = den; if (L.equiv && Math.random() < 0.6) { const m = PP.pick([2, 3].filter(k => den * k <= 12)); if (m) cut = den * m; }
      G.P = [pizza(cut, Math.floor(Math.random() * 1e5))];
    } else if (kind === 'read') {
      const p = pizza(den, Math.floor(Math.random() * 1e5)); for (let i = num; i < den; i++) p.eaten[i] = true; G.P = [p];
      const g = gcd(num, den), opts = new Set([`${num}/${den}`]);
      if (L.equiv && g > 1) G.q.alt = `${num / g}/${den / g}`;
      const cands = [`${den - num}/${den}`, `${num}/${den + 1}`, `${Math.min(num + 1, den)}/${den}`, `${Math.max(1, num - 1)}/${den}`, `1/${den}`, `${num}/${den * 2}`];
      for (const c of PP.shuffle(cands)) if (opts.size < 4 && c !== G.q.alt && !c.startsWith('0') && c.split('/')[0] !== c.split('/')[1]) opts.add(c);
      for (let t = 0; opts.size < 4 && t < 50; t++) { const b = 2 + Math.floor(Math.random() * 7), a = 1 + Math.floor(Math.random() * (b - 1)), c = `${a}/${b}`; if (a * den !== num * b) opts.add(c); }
      G.opts = PP.shuffle([...opts]);
      if (G.q.alt) { G.opts[G.opts.indexOf(`${num}/${den}`)] = Math.random() < 0.5 ? G.q.alt : `${num}/${den}`; }
    } else {
      let d2 = PP.pick(L.dens), n2 = 1 + Math.floor(Math.random() * (d2 - 1)); if (d2 === 2) n2 = 1;
      if (L.equiv && Math.random() < 0.3) { const k = PP.pick([2, 3].filter(k => den * k <= 12)); if (k) { d2 = den * k; n2 = num * k; } }
      else if (num * d2 === n2 * den) n2 = n2 === 1 ? 2 : n2 - 1;
      const a = pizza(den, Math.floor(Math.random() * 1e5)), b = pizza(d2, Math.floor(Math.random() * 1e5));
      for (let i = num; i < den; i++) a.eaten[i] = true; for (let i = n2; i < d2; i++) b.eaten[i] = true;
      G.P = [a, b]; G.q.n2 = n2; G.q.d2 = d2;
    }
  }
  function newGame() { G = { qi: 0, right: 0, streak: 0, over: false }; newQ(); }
  function prep() { newGame(); }
  function start() { prep(); store.set('played', store.get('played', 0) + 1); }
  function judge(ok) {
    G.answered = true; G.ok = ok; G.feedT = 0;
    if (ok) { G.right++; sfx.tone(660, 0.08, 'triangle', 0.1); sfx.tone(990, 0.12, 'triangle', 0.08); PP.burst(geo.W / 2, geo.H * 0.45, ['#f2b632', '#e8402a', '#fff3c0'], 18, 220, 3, 0.7, 200); }
    else sfx.tone(180, 0.25, 'sawtooth', 0.06);
  }
  function check() {
    if (G.q.kind !== 'serve' || G.answered) return;
    const p = G.P[0], k = p.sel.filter(Boolean).length;
    judge(k * G.q.den === G.q.num * p.n);
  }
  function finish() {
    G.over = true;
    const k = `best${level}`, best = store.get(k, 0), rec = G.right > best; if (rec) store.set(k, G.right);
    store.set('slices', store.get('slices', 0) + G.right);
    G.right >= 8 ? sfx.win() : sfx.lose(); PP.game.overDelay = 200;
    const stars = G.right >= 10 ? 3 : G.right >= 8 ? 2 : G.right >= 5 ? 1 : 0;
    PP.result({ title: stars === 3 ? 'Master pizzaiolo!' : stars >= 2 ? 'Tasty work!' : 'Keep practising', score: `${G.right}/${QN}`, label: LEVELS[level].label, record: rec && best > 0, stats: [{ label: 'Stars', value: '★'.repeat(stars) + '☆'.repeat(3 - stars) }] });
  }
  function update(dt) { if (!G || frozen || G.over) return; if (G.answered) { G.feedT += dt; if (G.feedT > (G.ok ? 1.2 : 2.4)) { G.qi++; if (G.qi >= QN) finish(); else newQ(); } } }

  // ── DISEGNO ─────────────────────────────────────
  function layout() { const W = PP.W, H = PP.H, land = W > H * 1.1; geo = { W, H, land }; }
  function table(ctx, W, H) {
    A.drawSprite(ctx, 'fptable', 0, 0, W, H, (c, w, h) => {
      c.fillStyle = '#f2ece0'; c.fillRect(0, 0, w, h);
      const q = 36; for (let x = 0; x < w; x += q) for (let y = 0; y < h; y += q) { if ((x / q + y / q) % 2 < 1) { c.fillStyle = 'rgba(190,40,40,.55)'; c.fillRect(x, y, q, q); } if ((x / q) % 2 < 1 && (y / q) % 2 < 1) { c.fillStyle = 'rgba(150,20,20,.35)'; c.fillRect(x, y, q, q); } }
      c.fillStyle = A.pat(c, 'paper', { color: '#ece0cc', scale: 0.8 }); c.globalAlpha = 0.3; c.fillRect(0, 0, w, h); c.globalAlpha = 1;
      const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(60,20,10,.45)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    });
  }
  function drawPizza(ctx, p, cx, cy, R, interactive) {
    // tagliere di legno
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#a8703a'; ctx.beginPath(); ctx.arc(cx, cy, R * 1.12, 0, 7); ctx.fill(); ctx.restore();
    ctx.fillStyle = A.pat(ctx, 'wood', { color: '#b87a40', scale: 0.6 }); ctx.beginPath(); ctx.arc(cx, cy, R * 1.12, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(60,30,10,.4)'; ctx.lineWidth = 2; ctx.stroke();
    const n = p.n, step = Math.PI * 2 / n;
    p.rects = [];
    for (let i = 0; i < n; i++) {
      const a0 = -Math.PI / 2 + i * step, a1 = a0 + step, mid = (a0 + a1) / 2, lift = p.sel[i] ? R * 0.12 : 0;
      const ox = cx + Math.cos(mid) * lift, oy = cy + Math.sin(mid) * lift;
      p.rects.push({ a0, a1, cx, cy, R });
      if (p.eaten[i]) { // fetta mangiata: restano briciole e un po' d'olio
        ctx.fillStyle = 'rgba(160,100,40,.25)'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R * 0.98, a0, a1); ctx.closePath(); ctx.fill();
        const r = A.rng(p.seed + i); for (let k = 0; k < 6; k++) { const a = a0 + r() * step, d = r() * R * 0.9; ctx.fillStyle = '#d8a050'; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.5 + r() * 2, 0, 7); ctx.fill(); }
        continue;
      }
      ctx.save(); ctx.translate(ox - cx, oy - cy);
      if (p.sel[i]) { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 6; }
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a0, a1); ctx.closePath();
      const crust = ctx.createRadialGradient(cx, cy, R * 0.8, cx, cy, R); crust.addColorStop(0, '#e8a850'); crust.addColorStop(0.6, '#d08a38'); crust.addColorStop(1, '#a8601e'); ctx.fillStyle = crust; ctx.fill(); ctx.shadowColor = 'transparent';
      ctx.save(); ctx.clip();
      ctx.fillStyle = '#c8301e'; ctx.beginPath(); ctx.arc(cx, cy, R * 0.86, 0, 7); ctx.fill();
      // mozzarella a chiazze
      const r = A.rng(p.seed); ctx.fillStyle = '#f8e8b0'; for (let k = 0; k < 40; k++) { const a = r() * 7, d = Math.sqrt(r()) * R * 0.8; ctx.beginPath(); ctx.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, R * (0.08 + r() * 0.08), R * (0.06 + r() * 0.06), r() * 3, 0, 7); ctx.fill(); }
      ctx.fillStyle = 'rgba(210,140,40,.35)'; for (let k = 0; k < 30; k++) { const a = r() * 7, d = Math.sqrt(r()) * R * 0.8; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, R * 0.02, 0, 7); ctx.fill(); }
      for (const t of p.tops) {
        const x = cx + Math.cos(t.a) * t.d * R, y = cy + Math.sin(t.a) * t.d * R, s = R * 0.07 * t.s;
        if (t.k === 'pep') { ctx.fillStyle = '#9a1e14'; ctx.beginPath(); ctx.arc(x, y, s * 1.2, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(255,200,150,.25)'; ctx.beginPath(); ctx.arc(x - s * 0.3, y - s * 0.3, s * 0.5, 0, 7); ctx.fill(); }
        else if (t.k === 'mush') { ctx.save(); ctx.translate(x, y); ctx.rotate(t.rot); ctx.fillStyle = '#d8c8a8'; ctx.beginPath(); ctx.arc(0, 0, s, Math.PI, 0); ctx.fill(); ctx.fillRect(-s * 0.3, 0, s * 0.6, s * 0.8); ctx.restore(); }
        else if (t.k === 'olive') { ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = s * 0.45; ctx.beginPath(); ctx.arc(x, y, s * 0.6, 0, 7); ctx.stroke(); }
        else { ctx.save(); ctx.translate(x, y); ctx.rotate(t.rot); ctx.fillStyle = '#2a7a2a'; ctx.beginPath(); ctx.ellipse(0, 0, s * 1.3, s * 0.6, 0, 0, 7); ctx.fill(); ctx.restore(); }
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(120,60,20,.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R); ctx.stroke();
      if (p.sel[i]) { ctx.strokeStyle = '#fff3a0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a0, a1); ctx.closePath(); ctx.stroke(); }
      ctx.restore();
    }
  }
  function frac(ctx, s, x, y, size, col) {
    const [a, b] = s.split('/'); ctx.fillStyle = col; ctx.font = `900 ${size}px ${PP.FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(a, x, y - size * 0.55); ctx.fillRect(x - size * 0.45, y - 1.5, size * 0.9, 3); ctx.fillText(b, x, y + size * 0.55);
  }
  function pill(ctx, t, x, y, size) {
    ctx.font = `900 ${size}px ${PP.FONT}`; const w = ctx.measureText(t).width + 28;
    ctx.fillStyle = 'rgba(70,22,12,.82)'; ctx.beginPath(); ctx.roundRect(x - w / 2, y - size * 0.95, w, size * 1.9, size * 0.95); ctx.fill();
    PP.text(t, x, y, size, '#fff3d0', 'center', 900);
  }
  function draw(ctx, W, H) {
    if (!G) prep();
    layout(); table(ctx, W, H);
    const q = G.q, land = geo.land; G.btns = [];
    const card = (x, y, w, h) => { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4; ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill(); ctx.restore(); };
    if (q.kind === 'serve') {
      const R = land ? Math.min(H * 0.36, W * 0.25) : Math.min(W * 0.38, H * 0.26, 200), cx = land ? W * 0.36 : W / 2, cy = land ? H * 0.55 : 90 + R * 1.15;
      drawPizza(ctx, G.P[0], cx, cy, R, true);
      const px = land ? W * 0.66 : 20, py = land ? H * 0.28 : cy + R * 1.3, pw = land ? W * 0.3 : W - 40;
      card(px, py, pw, 150);
      PP.text('Order for table 4:', px + pw / 2, py + 22, 15, '#6a2a1a', 'center', 800);
      frac(ctx, `${q.num}/${q.den}`, px + pw / 2 - 40, py + 78, 34, '#c8301e'); PP.text('of the pizza', px + pw / 2 + 40, py + 78, 14, '#6a2a1a', 'center', 800);
      const k = G.P[0].sel.filter(Boolean).length; PP.text(`Selected: ${k}/${G.P[0].n}`, px + pw / 2, py + 132, 13, '#6a4a3a', 'center', 750);
      const b = A.button(ctx, px + pw / 2 - 80, py + 166, 160, 52, G.answered ? (G.ok ? 'Correct!' : `Need ${q.num * G.P[0].n / q.den} slices`) : 'Serve', { primary: true, color: G.answered ? (G.ok ? '#4ab060' : '#d84a3a') : '#f2b632', disabled: G.answered, size: G.answered && !G.ok ? 13 : 18 });
      G.btns.push({ ...b, a: 'serve' });
    } else if (q.kind === 'read') {
      const R = land ? Math.min(H * 0.36, W * 0.25) : Math.min(W * 0.38, H * 0.26, 200), cx = land ? W * 0.36 : W / 2, cy = land ? H * 0.55 : 90 + R * 1.15;
      drawPizza(ctx, G.P[0], cx, cy, R, false);
      const px = land ? W * 0.62 : 20, py = land ? H * 0.2 : cy + R * 1.25, pw = land ? W * 0.34 : W - 40;
      pill(ctx, 'How much pizza is left?', px + pw / 2, py - 4, 16);
      const cols = 2, bw = (pw - 12) / 2, bh = land ? 96 : Math.min(90, (H - py - 30) / 2 - 10);
      G.opts.forEach((o, i) => {
        const x = px + (i % cols) * (bw + 12), y = py + 20 + Math.floor(i / cols) * (bh + 12), right = o === `${q.num}/${q.den}` || o === q.alt;
        const col = G.answered ? (right ? '#d8f0c8' : G.picked === i ? '#f8c8c0' : '#fffaf0') : '#fffaf0';
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3; ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x, y, bw, bh, 14); ctx.fill(); ctx.restore();
        frac(ctx, o, x + bw / 2, y + bh / 2, Math.min(30, bh * 0.3), '#6a2a1a'); G.btns.push({ x, y, w: bw, h: bh, a: 'opt', i, right });
      });
    } else {
      const R = land ? Math.min((H - 130) / 2.3, W * 0.17) : Math.min(W * 0.36, H * 0.17, 170), y = land ? 92 + R * 1.12 : 0;
      pill(ctx, 'Which plate has more pizza?', W / 2, land ? 66 : 64, 16);
      const pos = land ? [[W * 0.28, y], [W * 0.72, y]] : [[W / 2, 90 + R * 1.15], [W / 2, 90 + R * 3.55]];
      pos.forEach(([x, yy], i) => {
        drawPizza(ctx, G.P[i], x, yy, R, false);
        const right = (q.num * q.d2 > q.n2 * q.den && i === 0) || (q.num * q.d2 < q.n2 * q.den && i === 1);
        if (G.answered) { ctx.strokeStyle = right ? '#4ab060' : G.picked === i ? '#d84a3a' : 'transparent'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, yy, R * 1.2, 0, 7); ctx.stroke(); frac(ctx, i ? `${q.n2}/${q.d2}` : `${q.num}/${q.den}`, x + R * 1.45, yy, 22, '#fff'); }
        G.btns.push({ x: x - R * 1.12, y: yy - R * 1.12, w: R * 2.24, h: R * 2.24, a: 'pick', i, right });
      });
      const eq = q.num * q.d2 === q.n2 * q.den, b = A.button(ctx, W / 2 - 70, land ? y - 24 : H - 64, 140, 48, 'Same amount', { primary: true, color: G.answered && eq ? '#4ab060' : '#f2b632', disabled: G.answered });
      G.btns.push({ ...b, a: 'pick', i: 2, right: eq });
    }
    // progresso
    for (let i = 0; i < QN; i++) { ctx.fillStyle = i < G.qi ? '#f2b632' : i === G.qi ? '#fff' : 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(20 + i * 18, 22, 6, 0, 7); ctx.fill(); }
    PP.text(`${G.right} right`, 14, 44, 12, '#fff', 'left', 800);
    PP.drawFx();
  }

  // ── INPUT ───────────────────────────────────────
  function pointerDown(p) {
    if (!G || G.over || frozen || G.answered) return;
    for (const b of G.btns || []) if (A.hit(p, b)) {
      if (b.a === 'serve') return check();
      if (b.a === 'opt') { G.picked = b.i; return judge(b.right); }
      if (b.a === 'pick') { G.picked = b.i; return judge(b.right); }
    }
    if (G.q.kind === 'serve') {
      const pz = G.P[0], r = pz.rects[0], dx = p.x - r.cx, dy = p.y - r.cy;
      if (Math.hypot(dx, dy) > r.R * 1.15) return;
      let a = Math.atan2(dy, dx) + Math.PI / 2; a = (a + Math.PI * 2) % (Math.PI * 2);
      const i = Math.floor(a / (Math.PI * 2 / pz.n)); pz.sel[i] = !pz.sel[i]; sfx.noise(0.04, 0.06, 1800);
    }
  }
  function keyDown(code) { if (code === 'Enter' && G && G.q.kind === 'serve') check(); }

  function demo(n) {
    level = n === 3 ? 2 : n - 1; start(); frozen = true;
    const kinds = { 1: 'serve', 2: 'read', 3: 'compare' };
    for (let k = 0; k < 40 && G.q.kind !== kinds[n]; k++) newQ();
    G.qi = [0, 2, 5, 7][n]; G.right = [0, 2, 4, 6][n];
    if (n === 1) { const p = G.P[0], need = G.q.num * p.n / G.q.den; for (let i = 0; i < need - 1; i++) p.sel[i] = true; }
  }
  function icon(c, S) {
    c.fillStyle = '#c8302a'; c.fillRect(0, 0, S, S);
    const p = pizza(8, 7); p.eaten[6] = p.eaten[7] = true; p.sel[2] = true; drawPizza(c, p, S / 2, S / 2, S * 0.4, false);
  }

  PP.run({
    id: GAME_ID,
    title: 'Fraction Pizza',
    intro: 'Learn fractions in a pizzeria: serve the right number of slices, say how much pizza is left and compare two plates.\nTen orders per shift.',
    stats: () => [{ label: 'Best', value: `${store.get(`best${level}`, 0)}/10`, hi: true }, { label: 'Orders right', value: store.get('slices', 0) }],
    choices: () => [{ label: 'Level', style: 'cards', value: level, onChange: i => { level = i; PP.showMain(); }, options: [{ label: 'Halves & quarters', desc: 'The first fractions' }, { label: 'Up to eighths', desc: 'Thirds, sixths and eighths too' }, { label: 'Equivalents', desc: '2/4 is the same as 1/2: up to twelfths' }] }],
    playLabel: 'Open the pizzeria',
    pauseText: () => `Order ${G.qi + 1} of ${QN}`,
    init() { level = store.get('level', 0); },
    start() { frozen = false; store.set('level', level); start(); },
    update, draw, pointerDown, keyDown, demo, icon,
  });
})();
