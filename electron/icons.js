// Finds the picture for a program: inside the .exe itself, in the shortcut, or next to it in its folder.
const fsp = require('fs').promises;
const path = require('path');

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

/** One stored icon to { png } or { w, h, bgra }. Icons are kept either as a PNG or as an old-style bitmap with a mask. */
function decode(b) {
  if (b.subarray(0, 4).equals(PNG)) return { png: b };
  const head = b.readUInt32LE(0), w = b.readInt32LE(4), h = b.readInt32LE(8) / 2, bpp = b.readUInt16LE(14);
  if (head < 40 || w < 1 || h < 1 || w > 512 || h > 512 || ![1, 4, 8, 24, 32].includes(bpp) || b.readUInt32LE(16)) return null;
  const colors = bpp <= 8 ? b.readUInt32LE(32) || 1 << bpp : 0, pal = head, bits = pal + colors * 4;
  const row = ((w * bpp + 31) >> 5) * 4, mask = bits + row * h, maskRow = ((w + 31) >> 5) * 4, out = Buffer.alloc(w * h * 4);
  if (mask > b.length) return null;
  let anyAlpha = false;
  if (bpp === 32) for (let i = bits + 3; i < mask; i += 4) if (b[i]) { anyAlpha = true; break; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const src = bits + (h - 1 - y) * row, o = (y * w + x) * 4;
    let p;
    if (bpp >= 24) p = src + x * (bpp / 8);
    else { const v = b[src + ((x * bpp) >> 3)], n = (v >> (8 - bpp - ((x * bpp) & 7))) & ((1 << bpp) - 1); p = pal + n * 4; }
    const m = mask + (h - 1 - y) * maskRow + (x >> 3), hidden = m < b.length && (b[m] >> (7 - (x & 7))) & 1;
    const a = anyAlpha ? b[p + 3] : hidden ? 0 : 255;
    for (let c = 0; c < 3; c++) out[o + c] = Math.round(b[p + c] * a / 255);
    out[o + 3] = a;
  }
  return { w, h, bgra: out };
}

const best = (list) => list.sort((a, b) => b.size - a.size || b.bpp - a.bpp)[0];

function fromIco(b) {
  if (b.length < 22 || b.readUInt16LE(2) !== 1) return null;
  const n = Math.min(b.readUInt16LE(4), 64), list = [];
  for (let i = 0, e = 6; i < n; i++, e += 16) list.push({ size: b[e] || 256, bpp: b.readUInt16LE(e + 6), len: b.readUInt32LE(e + 8), at: b.readUInt32LE(e + 12) });
  const top = best(list), icon = top && decode(b.subarray(top.at, top.at + top.len));
  return icon && { ...icon, size: top.size };
}

/** The largest icon stored in an .exe or .dll. Reads only the parts it needs, because programs can be huge. */
async function fromExe(file, index = 0) {
  const f = await fsp.open(file);
  try {
    const at = async (pos, len) => { const b = Buffer.alloc(len); const { bytesRead } = await f.read(b, 0, len, pos); if (bytesRead < len) throw new Error('short'); return b; };
    const mz = await at(0, 64);
    if (mz.toString('latin1', 0, 2) !== 'MZ') return null;
    const pe = mz.readUInt32LE(60), h = await at(pe, 24 + 240);
    if (h.toString('latin1', 0, 2) !== 'PE') return null;
    const dirs = 24 + (h.readUInt16LE(24) === 0x20b ? 112 : 96), rva = h.readUInt32LE(dirs + 16), count = h.readUInt16LE(6);
    if (!rva) return null;
    const table = await at(pe + 24 + h.readUInt16LE(20), count * 40);
    let base = null;
    for (let i = 0; i < count; i++) { const va = table.readUInt32LE(i * 40 + 12), size = Math.max(table.readUInt32LE(i * 40 + 8), table.readUInt32LE(i * 40 + 16)); if (rva >= va && rva < va + size) base = table.readUInt32LE(i * 40 + 20) - va; }
    if (base === null) return null;
    const root = rva + base;
    const dir = async (off) => { const d = await at(root + off, 16), n = Math.min(d.readUInt16LE(12) + d.readUInt16LE(14), 4096), b = await at(root + off + 16, n * 8); return Array.from({ length: n }, (_, i) => ({ id: b.readUInt32LE(i * 8), off: b.readUInt32LE(i * 8 + 4) & 0x7fffffff })); };
    const leaf = async (off) => { const [lang] = await dir(off), d = await at(root + lang.off, 8), len = d.readUInt32LE(4); if (len > 8e6) throw new Error('large'); return at(d.readUInt32LE(0) + base, len); };
    const types = await dir(0), groups = types.find((t) => t.id === 14), icons = types.find((t) => t.id === 3);
    if (!groups || !icons) return null;
    const all = await dir(groups.off), g = await leaf((index < 0 ? all.find((x) => x.id === -index) : all[index] || all[0])?.off ?? all[0].off), list = [];
    for (let i = 0, e = 6; i < g.readUInt16LE(4); i++, e += 14) list.push({ size: g[e] || 256, bpp: g.readUInt16LE(e + 6), id: g.readUInt16LE(e + 12) });
    const top = best(list), hit = (await dir(icons.off)).find((x) => x.id === top.id), icon = hit && decode(await leaf(hit.off));
    return icon ? { ...icon, size: top.size } : null;
  } catch { return null; } finally { await f.close(); }
}

/** A picture lying next to the program that looks like its icon. */
async function besideExe(file) {
  const dir = path.dirname(file), stem = path.parse(file).name.toLowerCase(), folder = path.basename(dir).toLowerCase(), places = [dir];
  if (/^app-\d/.test(folder)) places.push(path.dirname(dir)); // Discord and similar keep app.ico one folder up
  const found = [];
  for (const d of places) for (const n of await fsp.readdir(d).catch(() => [])) {
    const m = /^(.*)\.(ico|png)$/i.exec(n); if (!m) continue;
    const name = m[1].toLowerCase(), key = stem.replace(/[^a-z0-9]/g, '');
    let score = name === stem ? 9 : key.length > 2 && name.replace(/[^a-z0-9]/g, '').includes(key) ? 7 : /^(app|icon|appicon|app-icon|logo)$/.test(name) ? 6 : /icon|logo/.test(name) ? 4 : folder.length > 2 && name.includes(folder) ? 4 : m[2].toLowerCase() === 'ico' ? 2 : 0;
    if (/uninst|setup|tray|disabled|error/.test(name)) score -= 3;
    if (score > 0) found.push({ p: path.join(d, n), score: score + (m[2].toLowerCase() === 'ico' ? .5 : 0) });
  }
  found.sort((a, b) => b.score - a.score);
  return found[0] || null;
}

async function readPicture(p) {
  const b = await fsp.readFile(p).catch(() => null);
  if (!b || b.length > 2e7) return null;
  return b.subarray(0, 4).equals(PNG) ? { png: b, size: b.length > 24 ? b.readUInt32BE(16) : 0 } : fromIco(b);
}

/**
 * The best picture for an .exe. Its own icon wins when it is sharp enough; launchers that only start another
 * program, such as Discord's Update.exe, use the picture beside them first.
 */
async function iconFor(exe) {
  const side = await besideExe(exe), launcher = /^(update|launcher|start|squirrel)$/i.test(path.parse(exe).name);
  if (side && launcher && side.score >= 4) { const p = await readPicture(side.p); if (p) return p; }
  const own = await fromExe(exe);
  if (own && own.size >= 48) return own;
  const p = side && await readPicture(side.p);
  return p && p.size > (own?.size || 0) ? p : own;
}

module.exports = { fromIco, fromExe, besideExe, readPicture, iconFor };
