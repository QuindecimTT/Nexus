// Everything that touches the library folder on disk. Paths from the interface are
// always relative to the library and are checked before use.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { pipeline } = require('stream/promises');
const { Transform } = require('stream');
const { execFile } = require('child_process');
const yauzl = require('yauzl');

const KINDS = {
  image: 'jpg jpeg png gif webp bmp avif svg ico jfif',
  doc: 'html htm md markdown txt',
  video: 'mp4 webm mkv mov avi m4v',
  audio: 'mp3 wav ogg flac m4a aac opus',
  archive: 'zip rar 7z tar gz',
  app: 'exe lnk msi bat cmd url appref-ms',
  pdf: 'pdf',
  office: 'doc docx xls xlsx ppt pptx odt ods odp rtf csv',
  code: 'js ts jsx tsx json py java c cpp h cs css xml yml yaml ini cfg log sh ps1 lua rs go',
};
const EXT = new Map(Object.entries(KINDS).flatMap(([k, v]) => v.split(' ').map((e) => [e, k])));
const extOf = (n) => path.extname(n).slice(1).toLowerCase();
const kindOf = (name) => EXT.get(extOf(name)) || 'file';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const naturalCompare = (a, b) => collator.compare(path.parse(a).name, path.parse(b).name) || collator.compare(a, b);

const JUNK = /^(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)$/i;
const NEXUS_DOC = '<meta name="generator" content="Nexus">';

/** Make one path segment legal on Windows. */
function safeName(name) {
  let n = String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').trim().slice(0, 180);
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = '_' + n;
  return n || 'Untitled';
}

const exists = (p) => fsp.access(p).then(() => true, () => false);

async function uniquePath(p) {
  const { dir, name, ext } = path.parse(p);
  for (let i = 2; await exists(p); i++) p = path.join(dir, `${name} (${i})${ext}`);
  return p;
}

async function isNexusDoc(file) {
  const h = await fsp.open(file).catch(() => null);
  if (!h) return false;
  try {
    const { buffer, bytesRead } = await h.read(Buffer.alloc(300), 0, 300, 0);
    return buffer.toString('utf8', 0, bytesRead).includes(NEXUS_DOC);
  } finally { await h.close(); }
}

const within = (root, p) => p === root || p.startsWith(root.endsWith(path.sep) ? root : root + path.sep);

/** The address of something that was just put in a folder. */
const under = (rel, abs) => (rel ? rel + '/' : '') + path.basename(abs);

/** Names Windows marks as hidden in a folder. */
const hiddenIn = (dir) => new Promise((ok) => {
  if (process.platform !== 'win32') return ok(new Set());
  // The folder is passed as the working directory, never as text in the command.
  execFile('cmd.exe', ['/d', '/c', 'chcp 65001>nul & dir /a:h /b'], { cwd: dir, windowsHide: true, timeout: 4000, maxBuffer: 8e6 }, (_e, out) => ok(new Set(String(out || '').split(/\r?\n/).filter(Boolean))));
});

class Library {
  constructor(root) {
    this.root = path.resolve(root);
    this.synced = []; // folders of the computer, addressed as @id/path
    this.links = []; // library folders on live sync: { rel, path }. They hold no copy, they are the Windows folder itself.
    this.makeFolders();
  }

  makeFolders() { for (const d of ['Documents', 'Pictures', 'Files']) fs.mkdirSync(path.join(this.root, d), { recursive: true }); }

  /** The live sync a library address falls under, if any. */
  link(rel) { return this.links.filter((l) => rel === l.rel || String(rel).startsWith(l.rel + '/')).sort((a, b) => b.rel.length - a.rel.length)[0] || null; }

  /** Forget the remembered file list, because something changed. */
  fresh() { this.seen = null; }

  /** A Nexus address to a real path. Plain addresses are in the library, @id ones in a synced folder. */
  abs(rel = '') {
    let root = this.root, rest = String(rel);
    const m = /^@([\w-]+)(?:\/|$)/.exec(rest);
    if (m) {
      const s = this.synced.find((x) => x.id === m[1]);
      if (!s) throw new Error('That folder is no longer connected to Nexus.');
      root = path.resolve(s.path); rest = rest.slice(m[0].length);
    } else {
      const l = this.link(rest);
      if (l) { root = path.resolve(l.path); rest = rest.slice(l.rel.length + 1); }
    }
    const p = path.resolve(root, rest);
    if (!within(root, p)) throw new Error('That path is outside the library.');
    return p;
  }

  /** A real path to a Nexus address, or null when it is not in the library or a synced folder. */
  rel(abs) {
    const p = path.resolve(abs), slash = (r) => path.relative(r, p).split(path.sep).join('/');
    if (within(this.root, p)) return slash(this.root);
    const l = this.links.filter((x) => within(path.resolve(x.path), p)).sort((a, b) => b.path.length - a.path.length)[0];
    if (l) return [l.rel, slash(path.resolve(l.path))].filter(Boolean).join('/');
    const s = this.synced.filter((x) => within(path.resolve(x.path), p)).sort((a, b) => b.path.length - a.path.length)[0];
    return s ? [`@${s.id}`, slash(path.resolve(s.path))].filter(Boolean).join('/') : null;
  }

  /** Folders that Nexus will not rename, move or delete. */
  isProtected(abs) {
    const p = path.resolve(abs).toLowerCase();
    if (p === this.root.toLowerCase() || p === path.parse(path.resolve(abs)).root.toLowerCase() || [...this.synced, ...this.links].some((s) => path.resolve(s.path).toLowerCase() === p)) return true;
    const env = process.env;
    const homes = [env.USERPROFILE, env.HOME, env.APPDATA, env.LOCALAPPDATA].filter(Boolean).map((x) => x.toLowerCase());
    if ([this.root, ...this.links.map((l) => path.resolve(l.path))].some((x) => x.toLowerCase().startsWith(p + path.sep))) return true;
    const system = [env.SystemRoot, env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramData].filter(Boolean).map((x) => x.toLowerCase());
    return homes.some((h) => h === p || h.startsWith(p + path.sep)) || system.some((x) => p === x || p.startsWith(x + path.sep));
  }

  guard(abs) { if (this.isProtected(abs)) throw new Error('Nexus will not change this folder, because Windows or Nexus depends on it.'); return abs; }

  /** A library address that may be renamed, moved or deleted, as a real path. */
  own(rel) {
    if (this.links.some((l) => l.rel === rel || l.rel.startsWith(rel + '/'))) throw new Error('This folder is on live sync. Stop syncing it first.');
    return this.guard(this.abs(rel));
  }

  /** Replaced by the app with a move to the Recycle Bin. */
  async discard(abs) { await fsp.rm(abs, { recursive: true }); }

  contains(abs) { return [this.root, ...this.links.map((l) => path.resolve(l.path))].some((r) => within(r, path.resolve(abs))); }

  async entry(abs, rel = this.rel(abs)) {
    const st = await fsp.stat(abs);
    const l = rel && !rel.startsWith('@') ? this.link(rel) : null, name = l?.rel === rel ? path.posix.basename(rel) : path.basename(abs);
    const dir = st.isDirectory();
    return { name, rel, ...(l && { sync: l.rel === rel ? 'on' : 'in' }), ...(st.size > 1024 && st.blocks === 0 && { cloud: true }), dir, kind: dir ? 'folder' : kindOf(name), size: dir ? 0 : st.size, mtime: st.mtimeMs, ctime: st.birthtimeMs };
  }

  async list(rel = '') {
    const dir = this.abs(rel);
    const synced = String(rel).startsWith('@') || !!this.link(rel), at = (n) => (rel ? rel + '/' + n : n);
    const [found, hidden] = await Promise.all([fsp.readdir(dir, { withFileTypes: true }), synced ? hiddenIn(dir) : new Set()]);
    const out = (await Promise.all(found.filter((d) => !JUNK.test(d.name)).map((d) => { const n = d.name; return this.entry(this.abs(at(n)), at(n)).catch(() => (this.links.some((l) => l.rel === at(n)) ? { name: n, rel: at(n), dir: true, kind: 'folder', size: 0, mtime: 0, ctime: 0, sync: 'lost' }
      // Something Windows will not describe is still there, so it is shown rather than left out.
      : { name: n, rel: at(n), dir: d.isDirectory(), kind: d.isDirectory() ? 'folder' : kindOf(n), size: 0, mtime: 0, ctime: 0, locked: true })); })));
    for (const e of out) if (hidden.has(e.name) || /^[.$]/.test(e.name)) e.hidden = true;
    // Counting what is in each folder is cheap in the library, but not in something like C:\Windows.
    if (!synced) await Promise.all(out.filter((e) => e.dir && e.sync !== 'lost').map(async (e) => {
      e.count = (await fsp.readdir(this.abs(e.rel)).catch(() => [])).filter((n) => !JUNK.test(n)).length;
    }));
    return out.sort((a, b) => b.dir - a.dir || naturalCompare(a.name, b.name));
  }

  /** Every file in the library, as entries. Remembered until something changes, because synced folders can be large. */
  async walk() {
    if (this.seen && Date.now() - this.seen.at < 60000) return this.seen.list;
    const mine = this.seen = { at: Date.now() };
    mine.list = this.walkAll().catch((e) => { if (this.seen === mine) this.seen = null; throw e; });
    return mine.list;
  }

  async walkAll() {
    const out = [];
    const visit = async (dir, rel) => {
      const items = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []), files = [];
      for (const d of items) {
        if (JUNK.test(d.name) || d.isSymbolicLink() || out.length > 60000) continue;
        const r = rel ? rel + '/' + d.name : d.name, linked = this.links.length && this.link(r);
        const p = linked ? this.abs(r) : path.join(dir, d.name);
        if (linked && (/^(node_modules|\.git)$/.test(d.name) || p === this.root)) continue; // the library may itself sit inside a synced folder
        if (d.isDirectory()) await visit(p, r); else files.push([p, r]);
      }
      out.push(...(await Promise.all(files.map(([p, r]) => this.entry(p, r).catch(() => null)))).filter(Boolean));
    };
    await visit(this.root, '');
    return out;
  }

  /** Move one thing, also between drives. The original only goes once the copy is complete. */
  async shift(from, to) {
    try { await fsp.rename(from, to); } catch (e) {
      if (e.code !== 'EXDEV') throw e;
      try { await fsp.cp(from, to, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true }); } catch (x) { await fsp.rm(to, { recursive: true, force: true }); throw x; }
      await this.discard(from);
    }
  }

  /** Move everything in one folder into another. Nothing is overwritten: a file with a taken name gets a number. */
  async pour(from, to, log = []) {
    await fsp.mkdir(to, { recursive: true });
    let n = 0;
    for (const name of await fsp.readdir(from)) {
      if (JUNK.test(name)) continue;
      const a = path.join(from, name), b = path.join(to, name), [sa, sb] = await Promise.all([fsp.lstat(a), fsp.lstat(b).catch(() => null)]);
      if (sa.isDirectory() && sb?.isDirectory()) { n += await this.pour(a, b, log); await fsp.rmdir(a).catch(() => {}); } else { const c = sb ? await uniquePath(b) : b; await this.shift(a, c); log.push([a, c]); n++; }
    }
    this.fresh();
    return n;
  }

  /** Put a library folder on live sync with a real one. What was in it moves there, so there is only ever one copy. */
  async sync(rel, target) {
    const to = path.resolve(target), low = (p) => p.toLowerCase();
    if (!rel || rel.startsWith('@')) throw new Error('Only folders in the Nexus library can be synced.');
    if (this.link(rel)) throw new Error('This folder is already on live sync.');
    if (this.links.some((l) => l.rel.startsWith(rel + '/'))) throw new Error('A folder inside this one is on live sync. Stop syncing that one first.');
    if (within(this.root, to)) throw new Error('Choose a folder outside the Nexus library.');
    if (this.links.some((l) => low(path.resolve(l.path)) === low(to))) throw new Error('That folder is already synced with another Nexus folder.');
    if (to === path.parse(to).root) throw new Error('Choose a folder, not a whole drive. Drives can be opened under This PC.');
    const from = path.join(this.root, rel);
    if (!(await fsp.stat(from)).isDirectory()) throw new Error('Only folders can be synced.');
    const moved = await this.pour(from, to);
    this.links.push({ rel, path: to });
    this.fresh();
    return moved;
  }

  /** Move the whole library somewhere else. If anything goes wrong, what was already moved comes back. */
  async relocate(target) {
    const to = path.resolve(target), old = this.root;
    if (to === old) return;
    if (within(old, to)) throw new Error('Choose a folder outside the current library.');
    if (this.links.some((l) => within(path.resolve(l.path), to))) throw new Error('That is inside a folder on live sync. Choose another place.');
    const log = [];
    try { await this.pour(old, to, log); } catch (e) {
      for (const [a, b] of log.reverse()) await fsp.mkdir(path.dirname(a), { recursive: true }).then(() => this.shift(b, a)).catch(() => {});
      this.fresh();
      throw e;
    }
    await fsp.rmdir(old).catch(() => {});
    this.root = to; this.makeFolders(); this.fresh();
  }

  async mkdir(rel, name) {
    const p = await uniquePath(path.join(this.abs(rel), safeName(name)));
    await fsp.mkdir(p);
    return under(rel, p);
  }

  async rename(rel, name) {
    const from = this.own(rel);
    let to = path.join(path.dirname(from), safeName(name));
    if (to === from) return rel;
    if (to.toLowerCase() !== from.toLowerCase()) to = await uniquePath(to);
    await fsp.rename(from, to);
    this.fresh();
    return under(path.posix.dirname(rel).replace(/^\.$/, ''), to);
  }

  async move(rel, destRel) {
    const from = this.own(rel), dest = this.abs(destRel);
    if (within(from, dest)) throw new Error('A folder cannot be moved into itself.');
    if (path.dirname(from) === dest) return rel;
    const to = await uniquePath(path.join(dest, path.basename(from)));
    await this.shift(from, to);
    this.fresh();
    return under(destRel, to);
  }

  /** Copy things that are already in Nexus. A copy next to its original gets a new name. */
  async copy(rels, destRel) { return this.importPaths(rels.map((r) => this.abs(r)), destRel); }

  async newFile(rel, name) {
    const p = await uniquePath(path.join(this.abs(rel), safeName(name)));
    await fsp.writeFile(p, '', { flag: 'wx' });
    this.fresh();
    return under(rel, p);
  }

  /** Size and counts of a file or everything in a folder. Gives up counting after a while in huge ones. */
  async properties(rel) {
    const p = this.abs(rel), st = await fsp.stat(p), end = Date.now() + 8000;
    let size = 0, files = 0, folders = 0, partial = false;
    const stack = st.isDirectory() ? [p] : [];
    if (!st.isDirectory()) size = st.size;
    while (stack.length) {
      if (Date.now() > end) { partial = true; break; }
      const dir = stack.pop();
      const items = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
      await Promise.all(items.map(async (d) => {
        if (d.isSymbolicLink()) return;
        if (d.isDirectory()) { folders++; stack.push(path.join(dir, d.name)); return; }
        files++;
        const one = await fsp.stat(path.join(dir, d.name)).catch(() => ({ size: 0 })); // awaited first, so parallel reads cannot overwrite each other's total
        size += one.size;
      }));
    }
    return { path: p, name: path.basename(p) || p, dir: st.isDirectory(), size, files, folders, partial, created: st.birthtimeMs, modified: st.mtimeMs, opened: st.atimeMs };
  }

  /** Copy files or folders from the computer into the library. Originals stay put. */
  async importPaths(paths, destRel = 'Files') {
    const dest = this.abs(destRel);
    await fsp.mkdir(dest, { recursive: true });
    const done = [];
    for (const src of paths) {
      const from = path.resolve(src);
      if (dest === from || dest.startsWith(from + path.sep)) throw new Error('A folder cannot be copied into itself.');
      const to = await uniquePath(path.join(dest, safeName(path.basename(from))));
      await fsp.cp(from, to, { recursive: true, errorOnExist: true, force: false });
      done.push(under(destRel, to));
    }
    this.fresh();
    return done;
  }

  /** Folders that directly contain images, wherever they are in the library. */
  async albums() {
    const byDir = new Map();
    for (const f of await this.walk()) {
      if (f.kind !== 'image' && f.kind !== 'video') continue;
      const dir = path.posix.dirname(f.rel);
      if (!byDir.has(dir)) byDir.set(dir, []);
      byDir.get(dir).push(f);
    }
    return [...byDir].map(([rel, imgs]) => {
      imgs.sort((a, b) => naturalCompare(a.name, b.name));
      return {
        rel: rel === '.' ? '' : rel,
        name: rel === '.' ? 'Library' : path.posix.basename(rel),
        parent: path.posix.dirname(rel).replace(/^(\.|Pictures)$/, '').replace(/^Pictures\//, ''),
        count: imgs.length, videos: imgs.filter((i) => i.kind === 'video').length, covers: imgs.filter((i) => !i.cloud).sort((a, b) => (a.kind === 'video') - (b.kind === 'video')).slice(0, 3).map(({ rel, mtime }) => ({ rel, mtime })),
        mtime: Math.max(...imgs.map((i) => i.mtime)),
      };
    }).sort((a, b) => collator.compare(a.rel, b.rel));
  }

  /** Images of one album in name order. Numbered when most file names carry a number. */
  async album(rel, numbering = 'auto') {
    const images = (await this.list(rel)).filter((e) => e.kind === 'image' || e.kind === 'video').sort((a, b) => naturalCompare(a.name, b.name));
    const numbered = numbering === 'always' ? images.length > 0 : numbering === 'never' ? false : images.length > 0 && images.filter((i) => /\d/.test(path.parse(i.name).name)).length * 2 >= images.length;
    return { rel, name: rel.startsWith('@') ? path.basename(this.abs(rel)) : path.posix.basename(rel) || 'Library', numbered, images: images.map((im, i) => ({ ...im, n: i + 1 })) };
  }

  async docs() {
    const all = (await this.walk()).filter((e) => e.kind === 'doc');
    const ok = await Promise.all(all.map((e) => (/^html?$/.test(extOf(e.name)) ? !e.cloud && isNexusDoc(this.abs(e.rel)) : true)));
    return all.filter((_, i) => ok[i]).sort((a, b) => b.mtime - a.mtime);
  }

  /** Folders in Documents with nothing in them yet. The others are known from the documents they hold. */
  async docFolders() {
    const out = [];
    const visit = async (rel, depth) => {
      const items = (await fsp.readdir(this.abs(rel), { withFileTypes: true }).catch(() => [{ name: '?' }])).filter((d) => !JUNK.test(d.name));
      if (!items.length && depth) out.push(rel);
      if (depth < 8) for (const d of items) if (d.isDirectory?.() && !/^([.$]|node_modules$)/.test(d.name) && out.length < 500) await visit(rel + '/' + d.name, depth + 1);
    };
    await visit('Documents', 0);
    return out;
  }

  async readDoc(rel) {
    const p = this.abs(rel);
    const ext = extOf(p);
    if ((await fsp.stat(p)).size > 60e6) throw new Error('This document is too large to edit here.');
    const text = (await fsp.readFile(p, 'utf8')).replace(/^\uFEFF/, '');
    if (/^html?$/.test(ext)) {
      if (!text.slice(0, 300).includes(NEXUS_DOC)) return { type: 'external' };
      return { type: 'rich', body: (text.match(/<body[^>]*>([\s\S]*)<\/body>/i) || [, ''])[1] };
    }
    return { type: ext === 'txt' ? 'text' : 'markdown', body: text.replace(/\r\n/g, '\n'), crlf: text.includes('\r\n') };
  }

  async writeDoc(rel, type, body, crlf) {
    const p = this.abs(rel);
    if (!(await exists(p))) throw new Error('This document was moved or deleted outside the editor.');
    let text = body;
    if (type === 'rich') text = docHtml(path.parse(p).name, body);
    else if (crlf) text = body.replace(/\n/g, '\r\n');
    const tmp = p + '.saving';
    await fsp.writeFile(tmp, text);
    await fsp.rename(tmp, p);
  }

  async createDoc(name = 'Untitled', body = '', ext = 'html', where = 'Documents') {
    const dir = this.abs(where);
    await fsp.mkdir(dir, { recursive: true });
    const p = await uniquePath(path.join(dir, safeName(name) + '.' + ext));
    await fsp.writeFile(p, ext === 'html' ? docHtml(path.parse(p).name, body) : body, { flag: 'wx' });
    this.fresh();
    return under(where, p);
  }

  /** Unpack a .zip into its own new folder. Returns the folder. */
  async unzip(zipAbs, destRel = 'Pictures', onProgress = () => {}) {
    const zip = await new Promise((ok, no) => yauzl.open(zipAbs, { lazyEntries: true, autoClose: false }, (e, z) => (e ? no(new Error('This .zip could not be read. It may be damaged.')) : ok(z))));
    let target;
    try {
      const entries = await new Promise((ok, no) => {
        const list = [];
        zip.on('entry', (e) => { list.push(e); zip.readEntry(); });
        zip.on('end', () => ok(list));
        zip.on('error', no);
        zip.readEntry();
      });
      let files = entries.filter((e) => !e.fileName.endsWith('/')).map((e) => ({ e, parts: e.fileName.split(/[\\/]/).filter(Boolean) }));
      files = files.filter((f) => f.parts.length && !f.parts.some((s) => JUNK.test(s) || s === '..'));
      if (!files.length) throw new Error('This .zip has no files in it.');
      if (files.some((f) => f.e.generalPurposeBitFlag & 1)) throw new Error('This .zip is password protected, so it cannot be unpacked here.');
      const total = files.reduce((s, f) => s + f.e.uncompressedSize, 0);
      const disk = await fsp.statfs(await exists(this.abs(destRel)) ? this.abs(destRel) : this.root);
      if (total > disk.bavail * disk.bsize * 0.95) throw new Error('There is not enough free space to unpack this .zip.');
      // "Trip.zip" holding a single "Trip" folder should not become Trip/Trip.
      if (files.every((f) => f.parts.length > 1 && f.parts[0] === files[0].parts[0])) files.forEach((f) => f.parts.shift());

      target = await uniquePath(path.join(this.abs(destRel), safeName(path.parse(zipAbs).name)));
      await fsp.mkdir(target, { recursive: true });
      let done = 0;
      for (const { e, parts } of files) {
        const wanted = path.join(target, ...parts.map(safeName));
        await fsp.mkdir(path.dirname(wanted), { recursive: true });
        const out = await uniquePath(wanted);
        const src = await new Promise((ok, no) => zip.openReadStream(e, (err, s) => (err ? no(err) : ok(s))));
        // Never write more than the archive declared, so a crafted file cannot fill the disk.
        let seen = 0;
        const cap = new Transform({ transform(c, _, cb) { seen += c.length; cb(seen > e.uncompressedSize ? new Error('This .zip is damaged.') : null, c); } });
        await pipeline(src, cap, fs.createWriteStream(out, { flags: 'wx' }));
        onProgress(++done, files.length);
      }
      this.fresh();
      return { rel: under(destRel, target), count: files.length };
    } catch (err) {
      if (target) await fsp.rm(target, { recursive: true, force: true }); // only the folder made above
      throw err;
    } finally { zip.close(); }
  }
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const DOC_CSS = `body{font:16px/1.6 Calibri,Arial,sans-serif;max-width:760px;margin:48px auto;padding:0 24px;color:#1a1c22}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #b9bec9;padding:6px 10px;vertical-align:top}th{background:#f0f2f6;text-align:left}
blockquote{border-left:3px solid #8a94a8;margin-left:0;padding-left:16px;color:#4a5160}pre{background:#f3f4f7;padding:12px 16px;border-radius:6px;white-space:pre-wrap}
code{font-family:Consolas,monospace}img{max-width:100%}ul[data-type=taskList]{list-style:none;padding-left:4px}ul[data-type=taskList] li{display:flex;gap:8px}ul[data-type=taskList] p{margin:0}
@media print{body{margin:0 auto;padding:0}}`;
function docHtml(title, body) {
  return `<!DOCTYPE html>\n<html><head>${NEXUS_DOC}<meta charset="utf-8"><title>${esc(title)}</title><style>${DOC_CSS}</style></head>\n<body>${body}</body></html>\n`;
}

module.exports = { Library, kindOf, extOf, naturalCompare, safeName, uniquePath, docHtml, JUNK };
