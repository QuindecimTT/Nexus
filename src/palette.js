// The strongest colors of a picture or a video, for the lights around it.
const hsl = (r, g, b) => { const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2; const h = !d ? 0 : M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; };
export function hex(h, s, l) { const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); }

/** Four colors out of raw pixels (RGBA), the strongest first. They are made bright enough to glow. */
export function colorsOf(px) {
  const bins = Array.from({ length: 18 }, () => ({ w: 0, x: 0, y: 0, s: 0 })); let grey = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const [h, s, l] = hsl(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255), w = s * s * (1 - Math.abs(2 * l - 1)) ** .7;
    grey += .012; const b = bins[Math.floor(h / 20) % 18]; b.w += w; b.x += Math.cos(h * Math.PI / 180) * w; b.y += Math.sin(h * Math.PI / 180) * w; b.s += s * w;
  }
  const best = bins.filter((b) => b.w > grey).sort((a, b) => b.w - a.w), out = [];
  for (const b of best) { const h = (Math.atan2(b.y, b.x) * 180 / Math.PI + 360) % 360; if (out.every((o) => Math.min(Math.abs(o[0] - h), 360 - Math.abs(o[0] - h)) > 24)) out.push([h, Math.min(1, .45 + b.s / b.w * .6)]); if (out.length === 4) break; }
  if (!out.length) return ['#8d97ab', '#c9d2e2', '#5a6478', '#eef2f8'];
  for (let i = 0; out.length < 4; i++) out.push([(out[i][0] + [28, 332, 180][out.length - 1]) % 360, out[i][1] * .9]);
  return out.map(([h, s], i) => hex(h, s, [.56, .52, .6, .5][i]));
}
export function readColors(el, w = el.naturalWidth || el.videoWidth, h = el.naturalHeight || el.videoHeight) {
  if (!w || !h) return null;
  const c = document.createElement('canvas'), k = 72 / Math.max(w, h); c.width = Math.max(1, w * k); c.height = Math.max(1, h * k);
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(el, 0, 0, c.width, c.height);
  return colorsOf(x.getImageData(0, 0, c.width, c.height).data);
}
export const colorsFrom = (url) => new Promise((ok, no) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { try { ok(readColors(im)); } catch (e) { no(e); } }; im.onerror = no; im.src = url; });
/** The first color, light enough for buttons with dark text on them. */
export const accentFrom = (c) => { const n = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255), [h, s] = hsl(...n); return hex(h, Math.min(.95, s), .69); };
