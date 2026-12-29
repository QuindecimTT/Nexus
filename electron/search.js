// A small in-memory index: library, chosen folders and installed programs, by name,
// plus the contents of text documents. Nothing leaves the computer.
const fsp = require('fs').promises;
const path = require('path');
const { kindOf, extOf, JUNK } = require('./library');

const SKIP = /^(node_modules|\$RECYCLE\.BIN|System Volume Information|AppData|__pycache__|\..*|Windows|Program Files( \(x86\))?|ProgramData|\$.*)$/i;
const TEXT = new Set(['txt', 'md', 'markdown', 'html', 'htm']);
const MAX_ENTRIES = 250000, MAX_TEXT_FILE = 1e6, MAX_TEXT_TOTAL = 80e6;

const stripHtml = (s) => s.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

class SearchIndex {
  constructor() { this.entries = []; this.building = false; this.run = 0; }

  async build(roots, { content = true } = {}) {
    const run = ++this.run;
    this.building = true;
    const entries = [], seen = new Set();
    let textTotal = 0;
    for (const { root, source } of roots) {
      const stack = [root];
      while (stack.length && entries.length < MAX_ENTRIES) {
        const dir = stack.pop();
        const items = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
        if (run !== this.run) return false; // a newer build took over
        for (const d of items) {
          if (JUNK.test(d.name) || SKIP.test(d.name) || d.isSymbolicLink()) continue;
          const p = path.join(dir, d.name), key = p.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          const isDir = d.isDirectory();
          if (isDir) stack.push(p);
          if (source === 'programs') {
            if (isDir || !/\.(lnk|url|appref-ms)$/i.test(d.name) || /uninstall|readme|release notes/i.test(d.name)) continue;
            entries.push({ name: path.parse(d.name).name, path: p, kind: 'app', source });
            continue;
          }
          const e = { name: d.name, path: p, kind: isDir ? 'folder' : kindOf(d.name), source };
          if (content && !isDir && TEXT.has(extOf(d.name)) && textTotal < MAX_TEXT_TOTAL) {
            const st = await fsp.stat(p).catch(() => null);
            // A file with a size but no blocks on disk is an online-only cloud file: reading it would download it.
            const cloudOnly = st && st.blocks === 0 && st.size > 1024;
            if (st && st.size && st.size < MAX_TEXT_FILE && !(cloudOnly && source !== 'library')) {
              const raw = await fsp.readFile(p, 'utf8').catch(() => '');
              e.text = (/^html?$/.test(extOf(d.name)) ? stripHtml(raw) : raw).replace(/\s+/g, ' ').trim();
              textTotal += e.text.length;
            }
          }
          entries.push(e);
        }
      }
    }
    if (run !== this.run) return false;
    for (const e of entries) { e.low = e.name.toLowerCase(); if (e.text) e.lowText = e.text.toLowerCase(); }
    this.entries = entries;
    this.building = false;
    return true;
  }

  query(q, extra = [], limit = 60) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const phrase = words.join(' ');
    const hits = [];
    for (const e of [...extra, ...this.entries]) {
      const low = e.low ?? e.name.toLowerCase(), text = e.lowText ?? e.text?.toLowerCase() ?? '';
      let score = 0;
      if (words.every((w) => low.includes(w))) {
        score = low === phrase || low.startsWith(phrase + '.') ? 100 : low.startsWith(phrase) ? 85 : new RegExp(`(^|[^a-z0-9])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(low) ? 70 : 55;
      } else if (text && words.every((w) => low.includes(w) || text.includes(w))) score = 30;
      if (!score) continue;
      score += { shortcut: 12, library: 8, programs: 6 }[e.source] || 0;
      if (e.kind === 'folder') score += 1;
      const hit = { name: e.name, path: e.path, kind: e.kind, source: e.source, id: e.id, icon: e.icon, score };
      const word = words.find((w) => text.includes(w));
      if (word) {
        const at = text.indexOf(phrase) >= 0 ? text.indexOf(phrase) : text.indexOf(word);
        hit.snippet = (at > 40 ? '…' : '') + e.text.slice(Math.max(0, at - 40), at + 90).trim() + '…';
      }
      hits.push(hit);
    }
    return hits.sort((a, b) => b.score - a.score || a.name.length - b.name.length).slice(0, limit);
  }
}

module.exports = { SearchIndex };
