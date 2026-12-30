// Sums and units for the launcher. Everything is read by hand here, so nothing that is typed ever runs as code.
const FN = { sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, sin: (d) => Math.sin(d * Math.PI / 180), cos: (d) => Math.cos(d * Math.PI / 180), tan: (d) => Math.tan(d * Math.PI / 180), log: Math.log10, ln: Math.log };
export function sum(text) {
  const t = text.toLowerCase().replace(/(\d),(?=\d{3}(\D|$))/g, '$1').replace(/×|(?<=[\d)\s])x(?=[\s\d(])/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\*\*/g, '^').replace(/\bof\b/g, '*');
  let i = 0; const ws = () => { while (t[i] === ' ') i++; }, eat = (c) => { ws(); if (t.startsWith(c, i)) { i += c.length; return true; } return false; };
  const atom = () => {
    ws(); if (eat('(')) { const v = add(); if (!eat(')')) throw 0; return v; }
    const n = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/.exec(t.slice(i)); if (n) { i += n[0].length; return +n[0]; }
    const w = /^(pi|e(?![a-z])|[a-z]+)/.exec(t.slice(i)); if (!w) throw 0; i += w[0].length;
    if (w[0] === 'pi') return Math.PI; if (w[0] === 'e') return Math.E; if (!Object.hasOwn(FN, w[0]) || !eat('(')) throw 0; const v = add(); if (!eat(')')) throw 0; return FN[w[0]](v);
  };
  const post = () => { let v = atom(); for (;;) { ws(); if (t[i] === '%' && !/^\s*[\d(]/.test(t.slice(i + 1))) { i++; v = { pct: num(v) }; } else if (t[i] === '!') { i++; const n = num(v); if (n < 0 || n > 170 || n % 1) throw 0; v = 1; for (let k = 2; k <= n; k++) v *= k; } else return v; } };
  const num = (v) => (typeof v === 'object' ? v.pct / 100 : v);
  const pow = () => { const v = post(); return eat('^') ? num(v) ** num(sign()) : v; }, sign = () => (eat('-') ? -num(sign()) : eat('+') ? sign() : pow());
  const mul = () => { let v = sign(); for (;;) { if (eat('*')) v = num(v) * num(sign()); else if (eat('/')) v = num(v) / num(sign()); else if (eat('%') || eat('mod')) v = num(v) % num(sign()); else return v; } };
  const add = () => { let v = mul(); for (;;) { const op = eat('+') ? 1 : eat('-') ? -1 : 0; if (!op) return typeof v === 'object' ? v : v; const r = mul(); v = num(v) + op * (typeof r === 'object' ? num(v) * r.pct / 100 : r); } }; // 80 + 10% adds a tenth
  const v = num(add()); ws(); if (i < t.length || !Number.isFinite(v)) throw 0; return v;
}

const U = {
  length: { mm: .001, millimeter: .001, cm: .01, centimeter: .01, m: 1, meter: 1, metre: 1, km: 1000, kilometer: 1000, in: .0254, inch: .0254, inches: .0254, ft: .3048, foot: .3048, feet: .3048, yd: .9144, yard: .9144, mi: 1609.344, mile: 1609.344 },
  weight: { mg: 1e-6, g: .001, gram: .001, kg: 1, kilo: 1, kilogram: 1, t: 1000, tonne: 1000, oz: .028349523125, ounce: .028349523125, lb: .45359237, lbs: .45359237, pound: .45359237, stone: 6.35029318 },
  volume: { ml: .001, milliliter: .001, cl: .01, l: 1, liter: 1, litre: 1, tsp: .00492892159375, teaspoon: .00492892159375, tbsp: .01478676478125, tablespoon: .01478676478125, cup: .2365882365, pt: .473176473, pint: .473176473, qt: .946352946, quart: .946352946, gal: 3.785411784, gallon: 3.785411784, floz: .0295735295625 },
  data: { b: 1, byte: 1, kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12, kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3, tib: 1024 ** 4 },
  time: { ms: .001, s: 1, sec: 1, second: 1, min: 60, minute: 60, h: 3600, hr: 3600, hour: 3600, day: 86400, week: 604800, year: 31557600 },
  speed: { kmh: 1 / 3.6, 'km/h': 1 / 3.6, kph: 1 / 3.6, mph: .44704, 'm/s': 1, knot: .514444 },
};
const TEMP = { c: [1, 0], celsius: [1, 0], f: [5 / 9, -160 / 9], fahrenheit: [5 / 9, -160 / 9], k: [1, -273.15], kelvin: [1, -273.15] };
const unit = (n) => { n = n.toLowerCase().replace(/^°/, ''); for (const [k, m] of Object.entries(U)) for (const x of [n, n.replace(/s$/, '')]) if (Object.hasOwn(m, x)) return [k, m[x]]; return null; };
export const pretty = (v) => { const a = Math.abs(v); return a && (a >= 1e15 || a < 1e-6) ? v.toExponential(6).replace(/\.?0+e/, 'e') : (+v.toPrecision(12)).toLocaleString('en-US', { maximumFractionDigits: a >= 100 ? 4 : 8 }); };

/** `{ text, note, value }` when what is typed is a sum or a conversion, otherwise null. */
export function answer(q) {
  q = q.trim().replace(/^=\s*/, ''); if (!q || q.length > 200) return null;
  const c = /^(.+?)\s*(°?[a-z/]+)\s+(?:in|to|as|=)\s+(°?[a-z/]+)$/i.exec(q);
  if (c) {
    let n; try { n = sum(c[1]); } catch { return null; }
    const [a, b] = [c[2], c[3]].map((x) => x.toLowerCase().replace('°', '')), out = (v) => ({ value: String(+v.toPrecision(12)), text: `${pretty(+v.toPrecision(8))} ${c[3]}`, note: `${pretty(n)} ${c[2]}` });
    if (TEMP[a] && TEMP[b]) return out((n * TEMP[a][0] + TEMP[a][1] - TEMP[b][1]) / TEMP[b][0]);
    const [x, y] = [unit(a), unit(b)]; return x && y && x[0] === y[0] ? out(n * x[1] / y[1]) : null;
  }
  if (!/\d|pi/i.test(q) || !/[-+*/^%×÷!(]|\bx\b|\d\s*x\s*\d|\bof\b/i.test(q) || /^[+-]?\d+([-/.]\d+)*$/.test(q) && !/^\d+\s*\/\s*\d+$/.test(q)) return null; // 555-1234 is a phone number, not a sum
  try { const v = sum(q); return { value: String(+v.toPrecision(12)), text: pretty(v), note: q }; } catch { return null; }
}

/** "10 min tea" or "1h 30m" becomes { len: seconds, label }. */
export function timerOf(q) {
  const m = /^(?:timer|remind me in|alarm)?\s*((?:\d+(?:\.\d+)?\s*(?:h(?:ours?|rs?)?|m(?:in(?:ute)?s?)?|s(?:ec(?:ond)?s?)?)\b\s*)+)(.*)$/i.exec(q.trim()); if (!m || (!/^(timer|remind|alarm)/i.test(q.trim()) && !m[2])) return null;
  let len = 0; for (const [, n, u] of m[1].matchAll(/(\d+(?:\.\d+)?)\s*([hms])/gi)) len += +n * { h: 3600, m: 60, s: 1 }[u.toLowerCase()];
  return len >= 1 && len <= 86400 ? { len: Math.round(len), label: m[2].replace(/^(for|to)\s+/i, '').trim() } : null;
}
export const span = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
