// The engine around the clock in the Steamworks theme. Every gear really meshes with its neighbor, and nearly everything can be touched:
// gears can be cranked, the furnace stoked, valves opened, the lever thrown, the lamp switched, the whistle blown and the flasks shaken.
// Drawn on two canvases: pipes and plates once, and what moves on top of them. Lengths are in units: the ring around the clock is 300 wide.
import { memo, useEffect, useRef } from 'react';
import { useNexus } from './lib.jsx';
import { useSystem } from './Live.jsx';
import { stage } from './Backdrop.jsx';

const TAU = Math.PI * 2, rad = (d) => d * Math.PI / 180, rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const METAL = { brass: ['#fff0bf', '#d9a54c', '#80521e', '#f2cc80', '#4e2f10'], copper: ['#ffd8bb', '#cc7443', '#73341a', '#eb9f6d', '#40190b'], iron: ['#b5bbc3', '#626872', '#2a2e35', '#868d97', '#14161a'], bronze: ['#e8cf9d', '#96703a', '#4b3216', '#bd9659', '#2a1a09'] };
const N = 106, PITCH = 318, INNER = 268; // teeth and size of the ring: every other gear has teeth of the same size, three units for each

function sheen(g, x, y, m, turns = 4) { const c = g.createConicGradient(.6, x, y), [a, b, d, e] = METAL[m]; for (let i = 0; i < turns; i++) for (const [o, v] of [[0, b], [.18, d], [.42, b], [.56, a], [.66, e], [.86, d]]) c.addColorStop((i + o) / turns, v); c.addColorStop(1, b); return c; }
function plate(g, x, y, r, m) { const c = g.createRadialGradient(x - r * .35, y - r * .4, r * .05, x, y, r); const k = METAL[m]; c.addColorStop(0, k[0]); c.addColorStop(.35, k[1]); c.addColorStop(1, k[2]); return c; }
function bolt(g, x, y, r, m = 'brass', slot) { g.fillStyle = '#0009'; g.beginPath(); g.arc(x + r * .2, y + r * .35, r * 1.18, 0, TAU); g.fill(); g.fillStyle = plate(g, x, y, r, m); g.beginPath(); if (slot === 'hex') for (let i = 0; i < 6; i++) g.lineTo(x + r * Math.cos(i * TAU / 6 + .3), y + r * Math.sin(i * TAU / 6 + .3)); else g.arc(x, y, r, 0, TAU); g.fill(); if (slot === 'slot') { const a = x * 1.7 + y; g.strokeStyle = '#2a1604'; g.lineWidth = r * .34; g.beginPath(); g.moveTo(x - r * .7 * Math.cos(a), y - r * .7 * Math.sin(a)); g.lineTo(x + r * .7 * Math.cos(a), y + r * .7 * Math.sin(a)); g.stroke(); } }
function teeth(g, n, r, add = 5.2, ded = 6.4) { for (let i = 0; i < n; i++) { const s = TAU / n, a = i * s; for (const [o, q] of [[-.31, r - ded], [-.135, r + add], [.135, r + add], [.31, r - ded]]) g.lineTo(q * Math.cos(a + o * s), q * Math.sin(a + o * s)); } g.closePath(); }
const loop = (g, r, back) => { g.moveTo(r, 0); g.arc(0, 0, r, 0, TAU, back); g.closePath(); };
function groove(g, r, w = 1) { g.lineWidth = w; g.strokeStyle = '#1c0e03b0'; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); g.strokeStyle = '#fff3cf66'; g.beginPath(); g.arc(0, 0, r + w, 0, TAU); g.stroke(); }

function drawGear(g, n, m, style) {
  const r = n * 3, ro = r - 13, hub = Math.max(7, r * .23), ri = hub + Math.max(3, r * .07), k = { spoke: 6, curve: 5, holes: 7, clock: 4 }[style] || 0;
  g.save(); g.shadowColor = '#000c'; g.shadowBlur = 16; g.beginPath(); teeth(g, n, r);
  if (k && ro - ri > 8) for (let i = 0; i < k; i++) {
    const a = i * TAU / k, w = TAU / k;
    if (style === 'holes') { const q = (ro + ri) / 2, h = Math.min((ro - ri) * .42, q * Math.sin(w / 2) * .74); const x = q * Math.cos(a), y = q * Math.sin(a); g.moveTo(x + h, y); g.arc(x, y, h, 0, TAU, true); g.closePath(); } else {
      const t = style === 'curve' ? .5 : 0, p1 = a + 6 / ro, p2 = a + w - 6 / ro, q1 = a + 5.5 / ri - t, q2 = a + w - 5.5 / ri - t; if (q2 <= q1 + .05) continue;
      g.moveTo(ro * Math.cos(p2), ro * Math.sin(p2)); g.arc(0, 0, ro, p2, p1, true);
      if (t) { const c = (ro + ri) / 2; g.quadraticCurveTo(c * Math.cos(p1 - .05), c * Math.sin(p1 - .05), ri * Math.cos(q1), ri * Math.sin(q1)); } else g.lineTo(ri * Math.cos(q1), ri * Math.sin(q1));
      g.arc(0, 0, ri, q1, q2); if (t) { const c = (ro + ri) / 2; g.quadraticCurveTo(c * Math.cos(p2 - .05), c * Math.sin(p2 - .05), ro * Math.cos(p2), ro * Math.sin(p2)); } g.closePath(); }
  }
  g.fillStyle = sheen(g, 0, 0, m, 3); g.fill('evenodd'); g.restore(); g.lineWidth = .8; g.strokeStyle = METAL[m][0] + '99'; g.stroke();
  groove(g, r - 9.5, .9); if (ro > 34) groove(g, ro + 1.4, .7);
  if (style === 'solid' && r > 30) { groove(g, r * .62, 1.2); for (let i = 0; i < 24; i++) { const a = i * TAU / 24; g.strokeStyle = '#2a160488'; g.lineWidth = .9; g.beginPath(); g.moveTo(r * .66 * Math.cos(a), r * .66 * Math.sin(a)); g.lineTo((ro - 1) * Math.cos(a), (ro - 1) * Math.sin(a)); g.stroke(); } }
  g.fillStyle = plate(g, 0, 0, hub, m === 'brass' ? 'copper' : 'brass'); g.beginPath(); g.arc(0, 0, hub, 0, TAU); g.fill(); groove(g, hub, 1); for (let i = 0; i < 6 && hub > 11; i++) bolt(g, hub * .66 * Math.cos(i * TAU / 6), hub * .66 * Math.sin(i * TAU / 6), hub * .13, 'iron'); bolt(g, 0, 0, hub * .36, 'iron', 'hex');
}
function drawRing(g) {
  g.save(); g.shadowColor = '#000d'; g.shadowBlur = 26; g.beginPath(); teeth(g, N, PITCH); loop(g, INNER + 14, true); g.fillStyle = sheen(g, 0, 0, 'brass', 6); g.fill('evenodd'); g.restore(); g.strokeStyle = '#fff0bf88'; g.lineWidth = .9; g.stroke();
  groove(g, PITCH - 9.5, 1.1); groove(g, INNER + 17, 1.1); g.strokeStyle = '#3a200780'; g.lineWidth = .9; for (let i = 0; i < 180; i++) { const a = i * TAU / 180, q = i % 5 ? 301 : 297; g.beginPath(); g.moveTo(305 * Math.cos(a), 305 * Math.sin(a)); g.lineTo(q * Math.cos(a), q * Math.sin(a)); g.stroke(); }
  for (let i = 0; i < 36; i++) { const a = (i + .5) * TAU / 36; bolt(g, 291 * Math.cos(a), 291 * Math.sin(a), i % 3 ? 2.6 : 4.4, i % 3 ? 'copper' : 'iron', i % 3 ? '' : 'slot'); }
}
/** A pipe is the same line drawn thinner and lighter each time. */
function pipe(g, pts, r, m = 'copper', bend = 20) {
  const path = () => { g.beginPath(); g.moveTo(...pts[0]); for (let i = 1; i < pts.length - 1; i++) g.arcTo(...pts[i], ...pts[i + 1], bend); g.lineTo(...pts.at(-1)); }, k = METAL[m];
  g.lineJoin = 'round'; g.lineCap = 'butt'; g.save(); g.shadowColor = '#000b'; g.shadowBlur = 11; g.shadowOffsetY = 4; for (const [w, c] of [[2.15, k[4]], [1.9, k[2]], [1.4, k[1]], [.8, k[3]], [.28, k[0]]]) { path(); g.lineWidth = r * w; g.strokeStyle = c; g.stroke(); g.shadowColor = 'transparent'; } g.restore();
}
function flange(g, x, y, r, a, m = 'brass') { g.save(); g.translate(x, y); g.rotate(a); const c = g.createLinearGradient(0, -r * 1.7, 0, r * 1.7), k = METAL[m]; [[0, 4], [.15, 1], [.38, 0], [.55, 3], [.8, 2], [1, 4]].forEach(([o, i]) => c.addColorStop(o, k[i])); g.shadowColor = '#000a'; g.shadowBlur = 7; g.fillStyle = c; for (const d of [-4.6, 1]) { g.beginPath(); g.roundRect(d, -r * 1.62, 3.9, r * 3.24, 1.2); g.fill(); } g.shadowColor = 'transparent'; for (const s of [-1, 1]) { g.fillStyle = k[1]; g.fillRect(-7, s * r * 1.32 - 1.5, 14, 3); } g.restore(); }
function glass(g, x, y, w, h, r) { g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); const c = g.createLinearGradient(x, 0, x + w, 0); [[0, '#ffffff66'], [.14, '#ffffff14'], [.3, '#ffffff05'], [.72, '#ffffff0a'], [.9, '#ffffff38'], [1, '#ffffff14']].forEach((q) => c.addColorStop(...q)); g.fillStyle = c; g.fill(); g.restore(); }
function dial(g, x, y, r, m, red, word) {
  g.save(); g.translate(x, y); g.shadowColor = '#000c'; g.shadowBlur = 16; g.fillStyle = sheen(g, 0, 0, m, 2); g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); g.shadowColor = 'transparent'; groove(g, r * .97, 1); groove(g, r * .82, 1.2);
  for (let i = 0; i < 8; i++) bolt(g, r * .9 * Math.cos(i * TAU / 8 + .4), r * .9 * Math.sin(i * TAU / 8 + .4), r * .042, 'iron', r > 40 && 'slot');
  const c = g.createRadialGradient(0, -r * .2, 0, 0, 0, r * .8); c.addColorStop(0, '#fbeed0'); c.addColorStop(.7, '#e2c793'); c.addColorStop(1, '#967241'); g.fillStyle = c; g.beginPath(); g.arc(0, 0, r * .8, 0, TAU); g.fill();
  if (red) { g.strokeStyle = '#b3341fd9'; g.lineWidth = r * .09; g.beginPath(); g.arc(0, 0, r * .67, rad(-10), rad(45)); g.stroke(); }
  for (let i = 0; i <= 30; i++) { const a = rad(135 + i * 9), q = i % 5 ? .67 : .58; g.strokeStyle = '#2b1807'; g.lineWidth = i % 5 ? .8 : 1.6; g.beginPath(); g.moveTo(r * .72 * Math.cos(a), r * .72 * Math.sin(a)); g.lineTo(r * q * Math.cos(a), r * q * Math.sin(a)); g.stroke(); }
  g.fillStyle = '#2b1807'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${r * .13}px Cinzel Variable, serif`; if (r > 40) for (let i = 0; i <= 6; i++) { const a = rad(135 + i * 45); g.fillText(i * 20, r * .46 * Math.cos(a), r * .46 * Math.sin(a)); } g.font = `600 ${r * .135}px Cinzel Variable, serif`; g.fillText(word, 0, r * .6); g.restore();
}
function needle(g, x, y, r, v) { g.save(); g.translate(x, y); g.rotate(rad(135 + 270 * clamp(v, 0, 1.04))); g.shadowColor = '#0008'; g.shadowBlur = 4; g.shadowOffsetY = 2; g.fillStyle = '#7d1d10'; g.beginPath(); g.moveTo(r * .69, 0); g.lineTo(0, r * .045); g.lineTo(-r * .2, r * .07); g.lineTo(-r * .2, -r * .07); g.lineTo(0, -r * .045); g.fill(); g.restore(); bolt(g, x, y, r * .1, 'brass'); const c = g.createLinearGradient(x, y - r * .8, x, y + r * .1); c.addColorStop(0, '#ffffff70'); c.addColorStop(1, '#ffffff00'); g.fillStyle = c; g.beginPath(); g.ellipse(x, y - r * .36, r * .58, r * .36, 0, 0, TAU); g.fill(); }
function wheel(g, r, m) { g.save(); g.shadowColor = '#000b'; g.shadowBlur = 8; g.strokeStyle = m; g.lineCap = 'round'; g.lineWidth = r * .2; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(r * .8 * Math.cos(i * TAU / 5), r * .8 * Math.sin(i * TAU / 5)); g.stroke(); } g.lineWidth = r * .3; g.beginPath(); g.arc(0, 0, r * .84, 0, TAU); g.stroke(); g.shadowColor = 'transparent'; g.strokeStyle = '#ffffff45'; g.lineWidth = r * .07; g.beginPath(); g.arc(0, 0, r * .88, 0, TAU); g.stroke(); for (let i = 0; i < 10; i++) { g.fillStyle = '#0004'; g.beginPath(); g.arc(r * .84 * Math.cos(i * TAU / 10 + .3), r * .84 * Math.sin(i * TAU / 10 + .3), r * .07, 0, TAU); g.fill(); } g.restore(); bolt(g, 0, 0, r * .25, 'brass', 'hex'); }

/** A short toot, made here. Only after a press on the whistle itself. */
function toot() { try { const a = new AudioContext(), out = a.createGain(), t = a.currentTime; out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(.05, t + .07); out.gain.setValueAtTime(.05, t + .45); out.gain.exponentialRampToValueAtTime(.0004, t + .95); out.connect(a.destination); for (const f of [622, 740, 932]) { const o = a.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(f * .93, t); o.frequency.linearRampToValueAtTime(f, t + .13); o.connect(out); o.start(t); o.stop(t + 1); } const b = a.createBuffer(1, a.sampleRate, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = a.createBufferSource(), q = a.createBiquadFilter(), v = a.createGain(); q.type = 'highpass'; q.frequency.value = 3000; v.gain.value = .28; s.buffer = b; s.connect(q); q.connect(v); v.connect(out); s.start(t); setTimeout(() => a.close(), 1500); } catch { /* no sound here */ } }

function engine(base, live, box, get) {
  const { W, H, x: cx, y: cy, r, small } = box, u = r / 300, dpr = Math.min(2, devicePixelRatio), S = u * dpr, X = W / 2 / u, Y = H / 2 / u, L = -cx / u, R = (W - cx) / u, T = -cy / u, D = (H - cy) / u;
  for (const c of [base, live]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  const b = base.getContext('2d'), g = live.getContext('2d'), set = (c) => c.setTransform(S, 0, 0, S, cx * dpr, cy * dpr);
  const sprite = (w, h, draw) => { const c = document.createElement('canvas'); c.width = Math.ceil(w * S); c.height = Math.ceil(h * S); const x = c.getContext('2d'); x.setTransform(S, 0, 0, S, c.width / 2, c.height / 2); draw(x); return { c, w: c.width / S, h: c.height / S }; }, put = (s, x, y, a = 0) => { if (a) { g.save(); g.translate(x, y); g.rotate(a); g.drawImage(s.c, -s.w / 2, -s.h / 2, s.w, s.h); g.restore(); } else g.drawImage(s.c, x - s.w / 2, y - s.h / 2, s.w, s.h); };

  // The gears. Each is placed against another one and takes its turn from it, so that a tooth always meets a gap.
  const gears = [{ n: N, x: 0, y: 0, k: 1, p: 0, ring: true }], add = (on, n, deg, m, style) => { const o = gears[on], t = rad(deg), d = (o.n + n) * 3; gears.push({ n, x: o.x + d * Math.cos(t), y: o.y + d * Math.sin(t), k: -o.k * o.n / n, p: t + Math.PI - Math.PI / n + (t - o.p) * o.n / n, m, style }); return gears.length - 1; };
  const A = add(0, 30, -140, 'copper', 'curve'), B1 = add(0, 22, -40, 'bronze', 'spoke'), C1 = add(0, 24, 140, 'iron', 'holes'), D1 = add(0, 28, 42, 'copper', 'spoke');
  add(A, 12, 200, 'brass', 'solid'); const B2 = add(B1, 26, 4, 'brass', 'curve'); add(B2, 11, 100, 'iron', 'solid'); const F = add(C1, 20, 160, 'brass', 'clock'); add(D1, 14, 20, 'brass', 'holes'); add(A, 9, 82, 'iron', 'solid'); add(D1, 10, -62, 'bronze', 'solid');
  const kinds = new Map(); for (const q of gears) { const key = q.ring ? 'ring' : [q.n, q.m, q.style].join(); if (!kinds.has(key)) kinds.set(key, sprite((q.n * 3 + 26) * 2, (q.n * 3 + 26) * 2, (x) => (q.ring ? drawRing(x) : drawGear(x, q.n, q.m, q.style)))); q.s = kinds.get(key); }
  const inside = [[-120, -70, 40], [95, -128, 26], [128, 62, 34], [-42, 118, 22]].map(([x, y, n], i) => ({ x, y, n, dir: i % 2 ? 1 : -1, s: sprite((n * 3 + 26) * 2, (n * 3 + 26) * 2, (c) => drawGear(c, n, ['bronze', 'iron'][i % 2], ['curve', 'holes', 'spoke', 'clock'][i])) }));

  // Where the rest stands.
  const at = { gauge: [L + 68, T + 74, 60], globe: [R - 62, T + 72, 46], fire: [R - 70, D - 68], cyl: [L + 44, gears[F].y], v1: [L + 30, 132, 27], v2: [R - 30, -112, 23], lamp: [-200, T + 58], horn: [200, T + 56], lever: [-196, D - 34], rpm: [196, D - 44, 34] };
  const cylEnd = at.cyl[0] + 46;
  set(b); b.clearRect(L, T, W / u, H / u);
  if (!small) {
    const lx = L + 30, rx = R - 30, top = T + 17, low = D - 15;
    pipe(b, [[lx + 14, D - 52], [lx + 14, low], [R - 70, low]], 9, 'copper', 24); pipe(b, [[L + 68, T + 40], [L + 68, top], [R - 62, top], [R - 62, T + 60]], 9, 'brass', 24);
    pipe(b, [[lx, T + 110], [lx, D - 100]], 11, 'copper'); pipe(b, [[rx, T + 100], [rx, D - 110]], 11, 'brass'); pipe(b, [[lx + 24, T + 118], [lx + 24, -62], [-352, -62]], 6.5, 'iron', 18); pipe(b, [[lx, 60], [-350, 60]], 7.5, 'brass'); pipe(b, [[rx, -58], [350, -58]], 7.5, 'copper'); pipe(b, [[rx - 26, D - 110], [rx - 26, 62], [350, 62]], 6.5, 'iron', 18);
    for (const [a1, a2, m] of [[158, 202, 'copper'], [-22, 22, 'brass']]) { const q = 346; pipe(b, Array.from({ length: 13 }, (_, i) => { const a = rad(a1 + (a2 - a1) * i / 12); return [q * Math.cos(a), q * Math.sin(a)]; }), 9, m, 60); for (const a of [a1, a2, (a1 + a2) / 2]) flange(b, q * Math.cos(rad(a)), q * Math.sin(rad(a)), 9, rad(a + 90)); }
    for (const [x, y, q, a] of [[lx, T + 150, 11, 90], [lx, 60, 11, 90], [lx, 172, 11, 90], [lx, D - 128, 11, 90], [rx, T + 142, 11, 90], [rx, -58, 11, 90], [rx, 52, 11, 90], [rx, D - 138, 11, 90], [-265, top, 9, 0], [-130, top, 9, 0], [130, top, 9, 0], [265, top, 9, 0], [-250, low, 9, 0], [-90, low, 9, 0], [90, low, 9, 0], [250, low, 9, 0], [L + 110, 60, 7.5, 0], [rx - 82, -58, 7.5, 0]]) flange(b, x, y, q, rad(a));
    dial(b, ...at.gauge, 'brass', true, 'Pressure'); dial(b, ...at.rpm, 'copper', false, 'Speed');
    // the stand of the plasma globe
    { const [x, y, q] = at.globe; b.save(); b.shadowColor = '#000b'; b.shadowBlur = 12; b.fillStyle = sheen(b, x, y + q + 8, 'brass', 2); b.beginPath(); b.moveTo(x - 27, y + q - 9); b.lineTo(x + 27, y + q - 9); b.lineTo(x + 35, y + q + 15); b.lineTo(x - 35, y + q + 15); b.fill(); b.restore(); for (const d of [-22, 0, 22]) bolt(b, x + d, y + q + 7, 3, 'iron', 'slot'); }
    // the sockets of the lamp and the whistle, and the box of the lever
    for (const [x, y] of [at.lamp, at.horn]) { b.fillStyle = sheen(b, x, y - 34, 'brass', 2); b.beginPath(); b.roundRect(x - 9, y - 44, 18, 20, 3); b.fill(); }
    { const [x, y] = at.lever; b.save(); b.shadowColor = '#000b'; b.shadowBlur = 12; const c = b.createLinearGradient(0, y - 8, 0, y + 20); c.addColorStop(0, '#8b929c'); c.addColorStop(1, '#23272d'); b.fillStyle = c; b.beginPath(); b.roundRect(x - 40, y - 6, 80, 24, 5); b.fill(); b.restore(); b.fillStyle = '#0c0a08'; b.beginPath(); b.roundRect(x - 26, y, 52, 7, 3); b.fill(); for (const d of [-34, 34]) bolt(b, x + d, y + 6, 3, 'brass', 'slot'); }
    // the bed of the engine
    { const [x, y] = at.cyl; b.fillStyle = '#17130fe0'; b.beginPath(); b.roundRect(x - 34, y + 26, gears[F].x - x + 60, 13, 4); b.fill(); for (let i = 0; i < 5; i++) bolt(b, x - 22 + i * 32, y + 32, 3, 'iron', 'hex'); }
  }
  const cyl = small || sprite(110, 74, (c) => { const v = c.createLinearGradient(0, -25, 0, 25), k = METAL.copper; [[0, 4], [.18, 1], [.36, 0], [.55, 3], [.82, 2], [1, 4]].forEach(([o, i]) => v.addColorStop(o, k[i])); c.shadowColor = '#000c'; c.shadowBlur = 10; c.fillStyle = v; c.beginPath(); c.roundRect(-42, -23, 80, 46, 7); c.fill(); c.shadowColor = 'transparent'; for (const x of [-36, -6, 26]) { const w = c.createLinearGradient(0, -28, 0, 28), q = METAL.brass; [[0, 4], [.2, 1], [.4, 0], [.6, 3], [1, 4]].forEach(([o, i]) => w.addColorStop(o, q[i])); c.fillStyle = w; c.beginPath(); c.roundRect(x, -27, 9, 54, 2); c.fill(); for (const y of [-21, 0, 21]) bolt(c, x + 4.5, y, 2.4, 'iron'); } });
  const FW = 116, FH = 122, stove = small || sprite(FW + 30, FH + 30, (c) => {
    c.shadowColor = '#000d'; c.shadowBlur = 14; const v = c.createLinearGradient(-58, 0, 58, 0), k = METAL.iron; [[0, 4], [.12, 2], [.3, 1], [.5, 2], [.85, 2], [1, 4]].forEach(([o, i]) => v.addColorStop(o, k[i])); c.fillStyle = v; c.beginPath(); c.roundRect(-52, -56, 104, 112, [44, 44, 8, 8]); c.fill(); c.shadowColor = 'transparent';
    c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.roundRect(-32, -30, 64, 62, [32, 32, 5, 5]); c.fill(); c.globalCompositeOperation = 'source-over'; c.strokeStyle = sheen(c, 0, 0, 'brass', 3); c.lineWidth = 6; c.beginPath(); c.roundRect(-34, -32, 68, 66, [34, 34, 6, 6]); c.stroke(); for (const x of [-20, -7, 7, 20]) { c.strokeStyle = '#0d0b0a'; c.lineWidth = 5; c.beginPath(); c.moveTo(x, -30); c.lineTo(x, 33); c.stroke(); c.strokeStyle = '#ffb36a55'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 2, -28); c.lineTo(x + 2, 33); c.stroke(); }
    for (let i = 0; i < 9; i++) { const a = Math.PI + i * Math.PI / 8; bolt(c, 43 * Math.cos(a), -12 + 37 * Math.sin(a), 2.8, 'brass'); } for (const x of [-44, 44]) for (const y of [8, 26, 46]) bolt(c, x, y, 2.8, 'brass'); c.fillStyle = sheen(c, 0, 46, 'brass', 2); c.beginPath(); c.roundRect(-26, 40, 52, 11, 2); c.fill(); c.fillStyle = '#2b1807'; c.font = '600 7.5px Cinzel Variable, serif'; c.textAlign = 'center'; c.fillText('FURNACE', 0, 48.6);
  });
  const w1 = small || sprite(70, 70, (c) => wheel(c, 27, '#a52a1c')), w2 = small || sprite(60, 60, (c) => wheel(c, 23, '#2d6d5e'));
  const puff = sprite(64, 64, (c) => { const v = c.createRadialGradient(0, 0, 0, 0, 0, 31); v.addColorStop(0, '#fff3e6b8'); v.addColorStop(.4, '#ffe9d455'); v.addColorStop(1, '#ffe9d400'); c.fillStyle = v; c.fillRect(-32, -32, 64, 64); });
  const horn = small || sprite(40, 74, (c) => { const v = c.createLinearGradient(-12, 0, 12, 0), k = METAL.brass; [[0, 4], [.2, 1], [.42, 0], [.6, 3], [1, 4]].forEach(([o, i]) => v.addColorStop(o, k[i])); c.fillStyle = v; c.beginPath(); c.moveTo(-6, -26); c.lineTo(6, -26); c.lineTo(8, 8); c.quadraticCurveTo(10, 20, 15, 27); c.lineTo(-15, 27); c.quadraticCurveTo(-10, 20, -8, 8); c.fill(); c.fillStyle = '#1a0e04'; c.fillRect(-6, -10, 12, 4); c.fillStyle = v; c.fillRect(-9, -2, 18, 4); c.fillRect(-9, -18, 18, 3); });
  const rim = sprite(600, 600, (c) => { c.beginPath(); loop(c, INNER + 15); loop(c, INNER - 9, true); c.fillStyle = sheen(c, 0, 0, 'copper', 4); c.fill(); groove(c, INNER + 13, 1.2); groove(c, INNER - 8, 1.4); const v = c.createLinearGradient(0, -INNER, 0, 0); v.addColorStop(0, '#ffffff1c'); v.addColorStop(1, '#ffffff00'); c.fillStyle = v; c.beginPath(); c.ellipse(0, -128, 190, 116, 0, 0, TAU); c.fill(); });

  let color = ['#ff8a2b', '#3fe0a8', '#ffd27a', '#b06cff'], colorAt = -1e9; const glows = new Map(), glow = (c) => { if (!glows.has(c)) glows.set(c, sprite(128, 128, (x) => { const v = x.createRadialGradient(0, 0, 0, 0, 0, 63); v.addColorStop(0, c + 'cc'); v.addColorStop(.3, c + '55'); v.addColorStop(1, c + '00'); x.fillStyle = v; x.fillRect(-64, -64, 128, 128); })); if (glows.size > 24) glows.delete(glows.keys().next().value); return glows.get(c); };
  const shine = (c, x, y, q, a) => { if (a <= .01) return; g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, a); const s = glow(c); g.drawImage(s.c, x - q, y - q, q * 2, q * 2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; };
  const flask = (x, y, w, h, i, name, key) => ({ x, y, w, h, i, name, key, v: .4, slosh: 0, sv: 0, boil: 0, bub: Array.from({ length: 11 }, () => ({ x: rnd(-.36, .36), y: Math.random(), s: rnd(.7, 2.1), v: rnd(.1, .3) })) });
  const flasks = small ? [] : [flask(-101, 184, 32, 104, 0, 'Processor', 'cpu'), flask(-35, 196, 32, 108, 3, 'Memory', 'mem'), flask(35, 196, 32, 108, 1, 'Disk space', 'disk'), flask(101, 184, 32, 104, 2, 'Tasks done', 'tasks')];
  const tubes = small ? [] : [{ x: L + 30, y1: T + 156, y2: 54 - 0, w: 15, i: 1, flow: 1 }, { x: R - 30, y1: 58, y2: D - 144, w: 15, i: 0, flow: -1 }];

  let ang = Math.random() * 6, speed = .1, dir = 1, lean = 1, heat = 0, press = .3, open = 0, blow = 0, turn1 = 0, turn2 = 0, to1 = 0, to2 = 0, lamp = 1, lit = 1, flash = 0, hold = null, mouse = null, mix = 0, time = 0, spinWas = 0, bits = [];
  const steam = (x, y, vx, vy, n = 1, s = 9) => { for (let i = 0; i < n && bits.length < 130; i++) bits.push({ x, y, vx: vx + rnd(-13, 13), vy: vy + rnd(-13, 13), s: s * rnd(.7, 1.3), t: 0, end: rnd(1, 2.3) }); }, spark = (x, y, n) => { for (let i = 0; i < n && bits.length < 170; i++) bits.push({ x, y, vx: rnd(-60, 60), vy: rnd(-170, -50), t: 0, end: rnd(.5, 1.3), hot: true }); };
  const near = (p, [x, y], q) => Math.hypot(p.x - x, p.y - y) < q;
  const hit = (p) => {
    if (!small) {
      if (near(p, at.gauge, 58)) return { tip: 'Pressure: it follows your processor and the furnace' }; if (near(p, at.globe, 50)) return { tip: 'Touch the plasma', act: () => { flash = 1; } };
      if (Math.abs(p.x - at.fire[0]) < 54 && Math.abs(p.y - at.fire[1]) < 58) return { tip: 'Stoke the furnace', act: () => { heat = Math.min(1.4, heat + .42); spark(...at.fire, 26); } };
      if (near(p, at.v1, 32)) return { tip: 'Let off steam', act: () => { open = 1.5; to1 += TAU * .75; } }; if (near(p, at.v2, 28)) return { tip: 'Mix the green gas into the amber', act: () => { to2 += TAU * .5; mix = mix ? 0 : 1; } };
      if (near(p, [at.lamp[0], at.lamp[1] + 2], 26)) return { tip: lamp ? 'Switch the lamp off' : 'Switch the lamp on', act: () => { lamp = lamp ? 0 : 1; } }; if (near(p, at.horn, 32)) return { tip: 'Blow the whistle', act: () => { blow = .8; toot(); } };
      if (Math.abs(p.x - at.lever[0]) < 46 && p.y > at.lever[1] - 48 && p.y < at.lever[1] + 22) return { tip: 'Run the machine the other way', act: () => { dir = -dir; steam(at.lever[0], at.lever[1], 0, -60, 7, 7); } };
      for (const f of flasks) if (Math.abs(p.x - f.x) < f.w * .8 && Math.abs(p.y - f.y) < f.h * .62) return { tip: `${f.name}: ${Math.round(f.v * 100)}%`, flask: f, act: () => { f.boil = 1; f.sv += rnd(-9, 9); } };
      if (p.x < cylEnd && p.x > at.cyl[0] - 44 && Math.abs(p.y - at.cyl[1]) < 28) return { tip: 'The engine', act: () => { steam(at.cyl[0], at.cyl[1] - 26, 10, -90, 12); speed += dir * .5; } };
    }
    const q = [...gears].reverse().find((o) => { const d = Math.hypot(p.x - o.x, p.y - o.y); return o.ring ? d < PITCH + 7 && d > INNER - 6 : d < o.n * 3 + 6; }); return q ? { tip: 'Crank it', gear: q } : null;
  };

  let raf = 0, last = performance.now(), drawn = last, late = 25, rest = 0, judged = last + 2000, dead = false;
  const frame = (now) => {
    if (dead) return; const { motion, sys, tasks } = get(), still = motion === 'off'; if (!still || hold) raf = requestAnimationFrame(frame); else raf = 0;
    if (stage.covered || document.hidden) { last = now; return; } if (!still && now - drawn < (motion === 'calm' ? 38 : hold || mouse ? 14 : 24) + rest) return; late = late * .92 + Math.min(200, now - drawn) * .08; drawn = now;
    // When the computer is busy the machine asks for fewer pictures, and for more again once it is not.
    if (now - judged > 2500) { judged = now; rest = late > 55 + rest * 1.6 ? Math.min(60, rest + 20) : late < 36 + rest * 1.3 ? Math.max(0, rest - 10) : rest; }
    const dt = Math.min(.06, (now - last) / 1000), e = (k) => 1 - Math.exp(-dt * k); last = now; time += dt;
    if (now - colorAt > 900) { colorAt = now; const st = document.documentElement.style; color = [1, 2, 3, 4].map((i) => { const v = st.getPropertyValue('--c' + i).trim(); return /^#[0-9a-f]{6}$/i.test(v) ? v : color[i - 1]; }); }
    // the machine: fire makes pressure, and pressure turns the gears
    const cpu = sys?.cpu || .1; heat *= Math.exp(-dt * .16); if (blow > 0) blow -= dt; if (open > 0) open -= dt;
    press += ((open > 0 || blow > 0 ? .04 : .2 + cpu * .42 + heat * .55) - press) * e(open > 0 ? 1.5 : .55); if (press > .95 && blow <= 0) blow = 1.6;
    lean += (dir - lean) * e(5); if (!hold) { speed += (dir * (.035 + press * .3) - speed) * e(.75); ang += speed * dt; }
    const spin = parseFloat(live.parentElement?.style.getPropertyValue('--spin')) || 0; if (Math.abs(spin - spinWas) < 60 && !still) speed = clamp(speed + (spin - spinWas) * .006, -3, 3); spinWas = spin;
    turn1 += (to1 - turn1) * e(4); turn2 += (to2 - turn2) * e(4); lit += (lamp - lit) * e(9); flash *= Math.exp(-dt * 2.2); mix = clamp(mix, 0, 1);
    set(g); g.clearRect(L, T, W / u, H / u);
    // behind the glass
    g.save(); g.beginPath(); g.arc(0, 0, INNER + 4, 0, TAU); g.clip(); { const c = g.createRadialGradient(0, 30, 20, 0, 0, INNER); c.addColorStop(0, '#0d0806f2'); c.addColorStop(.7, '#130b07ee'); c.addColorStop(1, '#2a160ae6'); g.fillStyle = c; g.fillRect(-INNER - 5, -INNER - 5, INNER * 2 + 10, INNER * 2 + 10); }
    if (!small) { g.globalAlpha = .2; for (const q of inside) put(q.s, q.x, q.y, ang * q.dir * 60 / q.n); g.globalAlpha = 1; } shine(color[0], 0, 250, 250, .3 + heat * .3); g.restore();
    // glass pipes, with something running through them
    for (const q of tubes) { const w = q.w, h = q.y2 - q.y1; if (h < 30) continue; g.fillStyle = '#0b0805'; g.fillRect(q.x - w * .8, q.y1, w * 1.6, h); const c = color[q.i === 0 && mix ? 1 : q.i]; g.save(); g.beginPath(); g.roundRect(q.x - w * .72, q.y1, w * 1.44, h, 4); g.clip(); g.fillStyle = c + '66'; g.fillRect(q.x - w, q.y1, w * 2, h); g.lineCap = 'round'; for (let i = 0; i < 3; i++) { g.strokeStyle = i === 1 ? '#ffffff8a' : c + 'd9'; g.lineWidth = [5, 1.6, 3][i]; g.setLineDash([[16, 22], [3, 31], [9, 40]][i]); g.lineDashOffset = -time * q.flow * [46, 74, 60][i] * (.4 + press); g.beginPath(); for (let y = q.y1; y <= q.y2; y += 6) g.lineTo(q.x + Math.sin(y * .06 + time * 2 + i * 2) * 3 + (i - 1) * 4, y); g.stroke(); } g.setLineDash([]); g.restore(); glass(g, q.x - w * .72, q.y1, w * 1.44, h, 4); shine(c, q.x, (q.y1 + q.y2) / 2, h * .62, .32 + .12 * Math.sin(time * 1.7 + q.x)); }
    // gears, the far ones first
    for (let i = gears.length - 1; i >= 0; i--) { const q = gears[i]; put(q.s, q.x, q.y, (q.p + q.k * ang) % TAU || 1e-6); }
    put(rim, 0, 0); { const s = new Date().getSeconds(); for (let i = 0; i < 60; i++) { const a = i * TAU / 60 - Math.PI / 2, x = (INNER + 3) * Math.cos(a), y = (INNER + 3) * Math.sin(a), on = i <= s; g.fillStyle = on ? color[0] : '#2a1406'; g.beginPath(); g.arc(x, y, i % 5 ? 1.7 : 2.8, 0, TAU); g.fill(); if (on && (i === s || i % 5 === 0)) shine(color[0], x, y, i === s ? 22 : 12, .9); } }
    if (!small) {
      // the engine: a crank on the gear pushes the rod in and out
      { const q = gears[F], a = q.p + q.k * ang, px = q.x + 33 * Math.cos(a), py = q.y + 33 * Math.sin(a), hx = px - Math.sqrt(Math.max(1, 92 * 92 - (py - q.y) ** 2)); g.lineCap = 'round'; for (const [w, c] of [[9, '#14161a'], [7, '#7d848e'], [2.4, '#d8dde4']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.moveTo(cylEnd - 26, q.y); g.lineTo(hx, q.y); g.stroke(); } for (const [w, c] of [[12, '#2a1405'], [9.5, '#b98437'], [3, '#ffe6a8']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.moveTo(hx, q.y); g.lineTo(px, py); g.stroke(); } bolt(g, hx, q.y, 7, 'iron', 'hex'); bolt(g, px, py, 8, 'brass', 'hex'); put(cyl, at.cyl[0], q.y); q.was ??= hx; const d = hx - q.was; if (!still && q.dirWas && Math.sign(d) && Math.sign(d) !== q.dirWas && Math.abs(speed) > .05) steam(at.cyl[0] - 20, q.y - 27, -6, -50, 3, 7); if (d) q.dirWas = Math.sign(d); q.was = hx; }
      // fire
      { const [x, y] = at.fire, k = .62 + heat * .5; g.fillStyle = '#1a0703'; g.fillRect(x - 33, y - 32, 66, 66); g.save(); g.beginPath(); g.roundRect(x - 33, y - 31, 66, 65, [32, 32, 5, 5]); g.clip(); for (let i = 0; i < 9; i++) { const f = Math.sin(time * (5 + i) + i * 2.3) * .5 + .5; shine(['#ff3b12', '#ff7a1c', '#ffc04a'][i % 3], x - 28 + i * 7, y + 30 - f * 17 * k - (i % 3) * 5, (27 - (i % 3) * 5) * (.8 + k * .5), .75 * k + f * .2); } g.restore(); shine('#ff7a1c', x, y + 6, 110 + heat * 60, .32 * k + .06 * Math.sin(time * 9)); put(stove, x, y); if (!still && Math.random() < dt * (1 + heat * 12)) spark(x + rnd(-14, 14), y - 50, 1); }
      needle(g, ...at.gauge, press + (press > .85 ? .012 * Math.sin(time * 50) : .004 * Math.sin(time * 7))); needle(g, ...at.rpm, clamp(Math.abs(speed) / 1.1, 0, 1));
      put(w1, at.v1[0], at.v1[1], turn1 || 1e-6); put(w2, at.v2[0], at.v2[1], turn2 || 1e-6); if (open > 0 && !still) steam(at.v1[0] + 24, at.v1[1], 130, -12, 2, 9);
      // whistle, lamp and lever
      put(horn, at.horn[0], at.horn[1]); if (blow > 0 && !still) steam(at.horn[0], at.horn[1] + 26, 0, 95, 2, 9);
      { const [x, y] = at.lamp, k = lit * (.9 + .06 * Math.sin(time * 23) * Math.sin(time * 3.1)); shine('#ffa640', x, y + 8, 150, .55 * k); g.beginPath(); g.moveTo(x - 7, y - 25); g.bezierCurveTo(x - 8, y - 12, x - 19, y - 4, x - 19, y + 8); g.arc(x, y + 8, 19, Math.PI, 0, true); g.bezierCurveTo(x + 19, y - 4, x + 8, y - 12, x + 7, y - 25); g.closePath(); const c = g.createRadialGradient(x, y + 5, 1, x, y + 6, 24); c.addColorStop(0, `rgba(255,190,96,${.18 + .6 * k})`); c.addColorStop(1, `rgba(120,64,20,${.28 + .2 * k})`); g.fillStyle = c; g.fill(); g.strokeStyle = '#ffe9c480'; g.lineWidth = 1; g.stroke(); g.strokeStyle = k > .3 ? '#fff1c9' : '#80562c'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 5, y - 22); for (let i = 0; i <= 6; i++) g.lineTo(x - 9 + i * 3, y + (i % 2 ? 15 : -4)); g.lineTo(x + 5, y - 22); g.stroke(); shine('#ffd48a', x, y + 5, 30, .9 * k); }
      { const [x, y] = at.lever, a = lean * .5; g.save(); g.translate(x, y + 4); g.rotate(a); g.fillStyle = '#9aa1ab'; g.fillRect(-2.6, -38, 5.2, 38); g.fillStyle = '#ffffff70'; g.fillRect(-1.6, -38, 1.4, 38); g.restore(); bolt(g, x + Math.sin(a) * 42, y + 4 - Math.cos(a) * 42, 8, 'copper'); shine(dir > 0 ? color[1] : color[0], x + (dir > 0 ? 34 : -34), y - 11, 13, 1); }
      // the plasma globe: its arcs reach for the mouse
      { const [x, y, q] = at.globe, m = mouse && Math.hypot(mouse.x - x, mouse.y - y) < 150 ? Math.atan2(mouse.y - y, mouse.x - x) : null; const c = g.createRadialGradient(x, y, 4, x, y, q); c.addColorStop(0, '#2b1440'); c.addColorStop(1, '#0a0612d9'); g.fillStyle = c; g.beginPath(); g.arc(x, y, q, 0, TAU); g.fill(); shine(color[3], x, y, q * 1.7, .5 + flash * .5); g.save(); g.beginPath(); g.arc(x, y, q - 1, 0, TAU); g.clip(); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round'; const n = 6 + Math.round(flash * 8); for (let i = 0; i < n; i++) { const a = m === null || (i > 3 && flash < .1) ? i * TAU / n + Math.sin(time * .9 + i * 2) * .7 + time * .15 : m + (i - 1.5) * .13; let k = 0; const pts = [[0, 0]]; for (let j = 1; j <= 7; j++) { k += rnd(-.12, .12); pts.push([Math.cos(a + k) * q * j / 7, Math.sin(a + k) * q * j / 7]); } for (const [w, o] of [[4.5, color[3] + '50'], [1.8, color[3] + 'd0'], [.7, '#ffffff']]) { g.strokeStyle = o; g.lineWidth = w; g.beginPath(); pts.forEach(([s, t]) => g.lineTo(x + s, y + t)); g.stroke(); } } g.restore(); bolt(g, x, y, 6, 'brass'); g.strokeStyle = '#ffffff4d'; g.lineWidth = 1.3; g.beginPath(); g.arc(x, y, q, 0, TAU); g.stroke(); g.fillStyle = '#ffffff3d'; g.beginPath(); g.ellipse(x - q * .36, y - q * .5, q * .3, q * .15, -.6, 0, TAU); g.fill(); }
      // flasks
      const level = { cpu: sys?.cpu, mem: sys?.mem, disk: sys?.disk, tasks: tasks[1] ? tasks[0] / tasks[1] : 0 };
      for (const f of flasks) {
        f.v += ((level[f.key] ?? .3) - f.v) * (still ? 1 : e(1.6)); f.boil *= Math.exp(-dt * .7); f.sv += (-f.slosh * 60 - f.sv * 2.2 + (mouse && hitFlask === f ? Math.sin(time * 9) * 26 : 0) + speed * Math.sin(time * 5) * 4) * dt; f.slosh = clamp(f.slosh + f.sv * dt, -.5, .5);
        const c = color[f.i], { x, y, w, h } = f, top = y - h / 2 + 9, bot = y + h / 2 - 7, lv = bot - (bot - top) * (.1 + .84 * clamp(f.v, 0, 1)); shine(c, x, (lv + bot) / 2, h * 1.05, .62 + f.boil * .38); g.save(); g.beginPath(); g.roundRect(x - w / 2, top, w, bot - top, w * .42); g.clip(); g.fillStyle = '#080605e0'; g.fillRect(x - w / 2, top, w, h);
        const v = g.createLinearGradient(0, lv, 0, bot); v.addColorStop(0, c); v.addColorStop(1, c + 'a8'); g.fillStyle = v; g.beginPath(); g.moveTo(x - w / 2, bot + 9); for (let i = 0; i <= 8; i++) { const s = i / 8 - .5; g.lineTo(x + s * w, lv + s * f.slosh * 34 + Math.sin(time * 4 + i) * (.6 + f.boil * 2.6)); } g.lineTo(x + w / 2, bot + 9); g.fill(); g.strokeStyle = '#ffffffb0'; g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= 8; i++) { const s = i / 8 - .5; g.lineTo(x + s * w, lv + s * f.slosh * 34 + Math.sin(time * 4 + i) * (.6 + f.boil * 2.6)); } g.stroke();
        for (const o of f.bub) { o.y += o.v * dt * (1 + f.boil * 7); if (o.y > 1) { o.y = 0; o.x = rnd(-.36, .36); } const by = bot - (bot - lv) * o.y; g.strokeStyle = '#ffffffa0'; g.fillStyle = '#ffffff40'; g.lineWidth = .7; g.beginPath(); g.arc(x + o.x * w + Math.sin(time * 3 + o.s * 9) * 1.6, by, o.s * (1 + f.boil * .5), 0, TAU); g.fill(); g.stroke(); } g.restore();
        glass(g, x - w / 2, top, w, bot - top, w * .42); g.strokeStyle = '#ffffff3d'; g.lineWidth = .9; g.beginPath(); g.roundRect(x - w / 2, top, w, bot - top, w * .42); g.stroke(); put(capTop, x, top - 3); put(capLow, x, bot + 3); if (f.boil > .3 && !still && Math.random() < dt * 14) steam(x, top - 8, 0, -30, 1, 5);
      }
    }
    // steam and sparks
    bits = bits.filter((q) => (q.t += dt) < q.end); for (const q of bits) { q.x += q.vx * dt; q.y += q.vy * dt; const k = q.t / q.end; if (q.hot) { q.vy += 90 * dt; g.globalCompositeOperation = 'lighter'; g.strokeStyle = `rgba(255,${Math.round(200 - 130 * k)},70,${1 - k})`; g.lineWidth = 1.7; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x - q.vx * .03, q.y - q.vy * .03); g.stroke(); g.globalCompositeOperation = 'source-over'; } else { q.vx *= Math.exp(-dt * 1.6); q.vy = q.vy * Math.exp(-dt * 1.6) - 26 * dt; const s = q.s * (1 + k * 3.4); g.globalAlpha = (1 - k) * Math.min(1, k * 9) * .62; g.drawImage(puff.c, q.x - s, q.y - s, s * 2, s * 2); } } g.globalAlpha = 1;
    if (hold) hold.t = now;
  };
  const cap = (up) => sprite(44, 24, (c) => { const v = c.createLinearGradient(-17, 0, 17, 0), k = METAL.brass; [[0, 4], [.2, 1], [.4, 0], [.62, 3], [1, 4]].forEach(([o, i]) => v.addColorStop(o, k[i])); c.fillStyle = v; c.beginPath(); c.roundRect(-18, -4, 36, 9, 2); c.fill(); c.beginPath(); c.roundRect(-10, up ? -9 : 4, 20, 6, 2); c.fill(); c.strokeStyle = '#2a160499'; c.lineWidth = .8; c.beginPath(); c.moveTo(-16, .5); c.lineTo(16, .5); c.stroke(); }), capTop = cap(true), capLow = cap(false); let hitFlask = null;
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); }, where = (ev) => { const q = live.getBoundingClientRect(); return { x: (ev.clientX - q.left - cx) / u, y: (ev.clientY - q.top - cy) / u }; };
  const move = (ev) => { const p = where(ev); mouse = p; const h = hit(p); hitFlask = h?.flask || null; live.style.cursor = h?.gear ? 'grab' : h?.act ? 'pointer' : ''; live.title = h?.tip || ''; }, out = () => { mouse = null; hitFlask = null; };
  const down = (ev) => {
    if (ev.button) return; const p = where(ev), h = hit(p); if (!h?.gear && !h?.act) return; ev.stopPropagation(); ev.preventDefault(); wake(); if (h.act) { h.act(); wake(); return; }
    const q = h.gear, a = (m) => Math.atan2(m.y - q.y, m.x - q.x); let was = a(p), t = performance.now(), v = 0, far = 0; hold = q; live.style.cursor = 'grabbing';
    const drag = (m) => { let d = a(where(m)) - was; d = Math.atan2(Math.sin(d), Math.cos(d)); was += d; far += Math.abs(d); const now = performance.now(), by = clamp(d / q.k, -.5, .5); ang += by; v = v * .6 + by / Math.max(.008, (now - t) / 1000) * .4; t = now; if (Math.abs(v) > 1.2 && Math.random() < .3) spark(where(m).x, where(m).y, 2); };
    const end = () => { removeEventListener('pointermove', drag); removeEventListener('pointerup', end); removeEventListener('blur', end); hold = null; live.style.cursor = ''; if (performance.now() - t > 140) v = 0; speed = far < .02 ? speed + (speed < 0 ? -.8 : .8) : clamp(v, -3, 3); stopDrag = null; };
    stopDrag = end; addEventListener('pointermove', drag); addEventListener('pointerup', end); addEventListener('blur', end);
  }; let stopDrag = null;
  live.addEventListener('pointermove', move); live.addEventListener('pointerleave', out); live.addEventListener('pointerdown', down); wake();
  return { wake, state: () => ({ ang, speed, dir, press, heat, open, lamp, blow, mix }), spots: { ...at, gear: [gears[A].x, gears[A].y], u, cx, cy }, stop: () => { dead = true; stopDrag?.(); cancelAnimationFrame(raf); live.removeEventListener('pointermove', move); live.removeEventListener('pointerleave', out); live.removeEventListener('pointerdown', down); } };
}

export const Machine = memo(function Machine({ W, H, x = W / 2, y = H / 2, r, small }) {
  const { state } = useNexus(), base = useRef(), live = useRef(), sys = useSystem(), now = useRef(), it = useRef(), motion = state.settings.motion;
  now.current = { motion: motion === 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : motion, sys, tasks: [state.tasks.filter((t) => t.done).length, state.tasks.length] };
  useEffect(() => { let on = true; const go = () => { if (on && r > 40) { it.current?.stop(); it.current = engine(base.current, live.current, { W, H, x, y, r, small }, () => now.current); live.current.engine = it.current; } }; document.fonts.load('600 12px "Cinzel Variable"').then(go, go); return () => { on = false; it.current?.stop(); it.current = null; }; }, [W, H, x, y, r, small, devicePixelRatio]);
  useEffect(() => { it.current?.wake(); });
  return <div className={'machine' + (small ? ' small' : '')} aria-hidden><canvas ref={base} /><canvas ref={live} className="moving" /></div>;
});

/** The clock in glass tubes: every digit has all the others behind it, unlit. */
export const Nixie = ({ text }) => [...text].map((d, i) => <em className="nix" key={i} data-d={d}>{d}</em>);
