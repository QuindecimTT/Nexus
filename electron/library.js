// Everything that touches the library folder on disk. Paths from the interface are
// always relative to the library and are checked before use.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { pipeline } = require('stream/promises');
const { Transform } = require('stream');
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

class Library {
  constructor(root) {
    this.root = path.resolve(root);
    for (const d of ['Documents', 'Gallery', 'Files']) fs.mkdirSync(path.join(this.root, d), { recursive: true });
  }

  abs(rel = '') {
    const p = path.resolve(this.root, String(rel));
    if (p !== this.root && !p.startsWith(this.root + path.sep)) throw new Error('That path is outside the library.');
    return p;
  }

  rel(abs) { return path.relative(this.root, abs).split(path.sep).join('/'); }

  contains(abs) { const p = path.resolve(abs); return p === this.root || p.startsWith(this.root + path.sep); }

  async entry(abs, dirent) {
    const st = await fsp.stat(abs);
    const name = path.basename(abs);
    const dir = st.isDirectory();
    return { name, rel: this.rel(abs), dir, kind: dir ? 'folder' : kindOf(name), size: dir ? 0 : st.size, mtime: st.mtimeMs };
  }

  async list(rel = '') {
    const dir = this.abs(rel);
    const names = (await fsp.readdir(dir)).filter((n) => !JUNK.test(n));
    const out = (await Promise.all(names.map((n) => this.entry(path.join(dir, n)).catch(() => null)))).filter(Boolean);
    await Promise.all(out.filter((e) => e.dir).map(async (e) => {
      e.count = (await fsp.readdir(this.abs(e.rel)).catch(() => [])).filter((n) => !JUNK.test(n)).length;
    }));
    return out.sort((a, b) => b.dir - a.dir || naturalCompare(a.name, b.name));
  }

  /** Every file below a folder, as entries. */
  async walk(rel = '') {
    const out = [];
    const visit = async (dir) => {
      const items = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const d of items) {
        if (JUNK.test(d.name) || d.isSymbolicLink()) continue;
        const p = path.join(dir, d.name);
        if (d.isDirectory()) await visit(p);
        else { const e = await this.entry(p).catch(() => null); if (e) out.push(e); }
      }
    };
    await visit(this.abs(rel));
    return out;
  }

  async mkdir(rel, name) {
    const p = await uniquePath(path.join(this.abs(rel), safeName(name)));
    await fsp.mkdir(p);
    return this.rel(p);
  }

  async rename(rel, name) {
    const from = this.abs(rel);
    if (from === this.root) throw new Error('The library itself cannot be renamed.');
    let to = path.join(path.dirname(from), safeName(name));
    if (to === from) return rel;
    if (to.toLowerCase() !== from.toLowerCase()) to = await uniquePath(to);
    await fsp.rename(from, to);
    return this.rel(to);
  }

  async move(rel, destRel) {
    const from = this.abs(rel), dest = this.abs(destRel);
    if (from === this.root) throw new Error('The library itself cannot be moved.');
    if (dest === from || dest.startsWith(from + path.sep)) throw new Error('A folder cannot be moved into itself.');
    if (path.dirname(from) === dest) return rel;
    const to = await uniquePath(path.join(dest, path.basename(from)));
    await fsp.rename(from, to);
    return this.rel(to);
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
      done.push(this.rel(to));
    }
    return done;
  }

  /** Folders that directly contain images, wherever they are in the library. */
  async albums() {
    const byDir = new Map();
    for (const f of await this.walk()) {
      if (f.kind !== 'image') continue;
      const dir = path.posix.dirname(f.rel);
      if (!byDir.has(dir)) byDir.set(dir, []);
      byDir.get(dir).push(f);
    }
    return [...byDir].map(([rel, imgs]) => {
      imgs.sort((a, b) => naturalCompare(a.name, b.name));
      return {
        rel: rel === '.' ? '' : rel,
        name: rel === '.' ? 'Library' : path.posix.basename(rel),
        parent: path.posix.dirname(rel).replace(/^(\.|Gallery)$/, '').replace(/^Gallery\//, ''),
        count: imgs.length, covers: imgs.slice(0, 3).map(({ rel, mtime }) => ({ rel, mtime })),
        mtime: Math.max(...imgs.map((i) => i.mtime)),
      };
    }).sort((a, b) => collator.compare(a.rel, b.rel));
  }

  /** Images of one album in name order. Numbered when most file names carry a number. */
  async album(rel) {
    const images = (await this.list(rel)).filter((e) => e.kind === 'image').sort((a, b) => naturalCompare(a.name, b.name));
    const numbered = images.length > 0 && images.filter((i) => /\d/.test(path.parse(i.name).name)).length * 2 >= images.length;
    return { rel, name: rel ? path.basename(rel) : 'Library', numbered, images: images.map((im, i) => ({ ...im, n: i + 1 })) };
  }

  async docs() {
    const all = (await this.walk()).filter((e) => e.kind === 'doc');
    const ok = await Promise.all(all.map((e) => (/^html?$/.test(extOf(e.name)) ? isNexusDoc(this.abs(e.rel)) : true)));
    return all.filter((_, i) => ok[i]).sort((a, b) => b.mtime - a.mtime);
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

  async createDoc(name = 'Untitled', body = '') {
    const dir = this.abs('Documents');
    await fsp.mkdir(dir, { recursive: true });
    const p = await uniquePath(path.join(dir, safeName(name) + '.html'));
    await fsp.writeFile(p, docHtml(path.parse(p).name, body), { flag: 'wx' });
    return this.rel(p);
  }

  /** Unpack a .zip into its own new folder. Returns the folder. */
  async unzip(zipAbs, destRel = 'Gallery', onProgress = () => {}) {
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
      const disk = await fsp.statfs(this.root);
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
      return { rel: this.rel(target), count: files.length };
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
