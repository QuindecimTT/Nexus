// Everything that was copied lately. It is only kept in memory and gone when Nexus closes, except what somebody pinned.
const { clipboard, ClipboardItem, nativeImage } = require('electron');
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const win32 = require('./win32');

const MOST = 60;
class Clips {
  constructor({ dir, pinned, onChange, onPins }) { Object.assign(this, { dir, onChange, onPins }); this.list = pinned.map((c) => ({ ...c, pin: true })); this.count = win32?.copies() ?? null; this.last = ''; }
  start() { if (this.count === null) this.read().then((c) => { this.last ||= c?.key || ''; }, () => {}); clearInterval(this.timer); this.timer = setInterval(() => this.look(), win32 ? 250 : 700); }
  stop() { clearInterval(this.timer); this.timer = null; }
  async look() {
    if (this.busy) return; const n = win32?.copies() ?? null; if (win32 && n === this.count) return; this.count = n; this.busy = true;
    // When something else was copied while this one was being read, it may be a password, so nothing is kept and the next look reads again.
    try { const c = await this.read(); if (win32 && win32.copies() !== n) this.count = -1; else if (this.timer && c && c.key !== this.last) { this.last = c.key; this.add(c); } } catch (e) { console.error('clipboard', e.message); } finally { this.busy = false; }
  }
  async read() {
    if (win32?.secret()) return null;
    const files = win32?.copied() || [], hash = (x) => crypto.createHash('sha1').update(x).digest('hex').slice(0, 20);
    if (files.length) return { kind: 'files', files, key: hash('f' + files.join('\n')) };
    const text = await clipboard.readText();
    if (text.trim()) return text.length > 500000 ? null : { kind: /^https?:\/\/\S+$/i.test(text.trim()) ? 'link' : /^#[0-9a-f]{6}$/i.test(text.trim()) ? 'color' : 'text', text, key: hash('t' + text) };
    const item = (await clipboard.read()).find((x) => x.types.includes('image/png')); if (!item) return null;
    const img = nativeImage.createFromBuffer(Buffer.from(await (await item.getType('image/png')).arrayBuffer())); if (img.isEmpty()) return null;
    const px = img.toBitmap(), { width: w, height: h } = img.getSize(), key = hash(px); if (px.length > 160e6) return null;
    return { kind: 'image', w, h, key, img };
  }
  add({ img, ...c }) {
    const was = this.list.find((x) => x.key === c.key);
    if (img && !was) { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(path.join(this.dir, c.key + '.png'), img.toPNG()); fs.writeFileSync(path.join(this.dir, c.key + '-s.png'), (c.w > 560 ? img.resize({ width: 560, quality: 'good' }) : img).toPNG()); }
    this.list = [{ ...c, ...was, id: c.key, at: Date.now() }, ...this.list.filter((x) => x.key !== c.key)];
    const loose = this.list.filter((x) => !x.pin).slice(MOST); if (loose.length) this.remove(loose.map((x) => x.id)); else this.onChange();
  }
  remove(ids) { for (const c of this.list) if (ids.includes(c.id) && c.kind === 'image') for (const n of ['.png', '-s.png']) fs.rmSync(path.join(this.dir, c.key + n), { force: true }); const pins = this.list.some((c) => c.pin && ids.includes(c.id)); this.list = this.list.filter((c) => !ids.includes(c.id)); if (pins) this.save(); this.onChange(); }
  clear() { this.remove(this.list.filter((c) => !c.pin).map((c) => c.id)); }
  pin(id) { const c = this.list.find((x) => x.id === id); if (c) { c.pin = !c.pin; this.save(); this.onChange(); } }
  save() { this.onPins(this.list.filter((c) => c.pin).map(({ pin, ...c }) => c)); }
  /** Pictures left behind by an earlier time, when nothing but the pins was kept. */
  tidy() { let l = []; try { l = fs.readdirSync(this.dir); } catch {} const keep = new Set(this.list.map((c) => c.key)); for (const n of l) if (!keep.has(n.replace(/(-s)?\.png$/, ''))) fs.rmSync(path.join(this.dir, n), { force: true }); }
  /** Put it back on the clipboard. */
  async take(id, filesTo) {
    const c = this.list.find((x) => x.id === id); if (!c) throw new Error('That is no longer in the list.');
    if (c.kind === 'files') { const there = c.files.filter((f) => fs.existsSync(f)); if (!there.length) throw new Error('Those files are no longer where they were.'); await filesTo(there); }
    else if (c.kind === 'image') await clipboard.write([new ClipboardItem({ 'image/png': new Blob([fs.readFileSync(path.join(this.dir, c.key + '.png'))], { type: 'image/png' }) })]);
    else await clipboard.writeText(c.text);
    this.last = c.key; this.list = [c, ...this.list.filter((x) => x !== c)]; c.at = Date.now(); this.onChange();
  }
}
module.exports = { Clips };
