// How much every folder takes, counted in a thread of its own. The whole tree stays there, and the page asks for one part at a time.
const { Worker, isMainThread, parentPort } = require('worker_threads');
const fs = require('fs'), path = require('path');

if (!isMainThread) {
  const { kindOf } = require('./library');
  let tree = null, job = 0;
  const MANY = 48;
  async function scan(root, me) {
    const top = { n: root, d: 1, s: 0, k: [], c: 0 }, stack = [[root, top, []]]; let files = 0, told = Date.now(), skipped = 0;
    const dirs = [top];
    while (stack.length) {
      const batch = stack.splice(-24);
      await Promise.all(batch.map(async ([dir, node, up]) => {
        const items = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => { skipped++; return []; }), line = [...up, node];
        await Promise.all(items.map(async (d) => {
          if (d.isSymbolicLink()) return;
          const p = path.join(dir, d.name);
          if (d.isDirectory()) { const k = { n: d.name, d: 1, s: 0, k: [], c: 0 }; node.k.push(k); dirs.push(k); stack.push([p, k, line]); return; }
          const st = await fs.promises.lstat(p).catch(() => null); if (!st || !st.isFile()) return;
          const s = st.blocks === 0 && st.size > 4096 ? 0 : st.size; files++; // in the cloud, so it takes nothing here
          node.k.push({ n: d.name, s, m: st.mtimeMs }); for (const a of line) { a.s += s; a.c++; }
        }));
      }));
      if (me !== job) return null;
      if (Date.now() - told > 250) { told = Date.now(); parentPort.postMessage({ job: me, files, size: top.s, busy: true }); }
    }
    for (const d of dirs) d.k.sort((a, b) => b.s - a.s);
    return { top, files, skipped };
  }
  const find = (root, p) => { let n = tree?.root === root ? tree.top : null; for (const part of path.relative(root, p).split(path.sep).filter(Boolean)) n = n?.k?.find((x) => x.n === part); return n; };
  /** One folder with what is in it, and one level deeper for the larger ones. */
  const view = (n, dir, deep) => { const kids = n.k.slice(0, MANY), rest = n.k.slice(MANY); return { name: n.n, path: dir, size: n.s, count: n.c, kids: [...kids.map((k) => { const p = path.join(dir, k.n); return k.d ? { name: k.n, path: p, dir: true, size: k.s, count: k.c, ...(deep && k.s > n.s / 90 && { kids: view(k, p).kids }) } : { name: k.n, path: p, size: k.s, kind: kindOf(k.n), mtime: k.m }; }), ...(rest.length ? [{ name: `${rest.length.toLocaleString('en-US')} smaller things`, rest: true, size: rest.reduce((a, x) => a + x.s, 0) }] : [])].filter((k) => k.size > 0) }; };
  parentPort.on('message', async (m) => {
    if (m.scan) { const me = ++job, root = m.scan; const r = await scan(root, me); if (!r) return; tree = { root, ...r }; parentPort.postMessage({ job: me, done: true, root, files: r.files, size: r.top.s, skipped: r.skipped }); }
    if (m.stop) { job++; }
    if (m.view) { const n = find(m.root, m.view); parentPort.postMessage({ id: m.id, value: n?.d ? view(n, m.view, true) : null }); }
    if (m.gone) { const n = find(m.root, m.gone), up = []; let at = tree?.top; if (n && at) { up.push(at); for (const part of path.relative(m.root, path.dirname(m.gone)).split(path.sep).filter(Boolean)) { at = at.k.find((x) => x.n === part); up.push(at); } for (const a of up) { a.s -= n.s; a.c -= n.d ? n.c : 1; } at.k.splice(at.k.indexOf(n), 1); for (const a of up) a.k.sort((x, y) => y.s - x.s); } parentPort.postMessage({ id: m.id, value: true }); }
  });
} else {
  let w = null, next = 0, tell = () => {}, rest; const asked = new Map();
  const worker = () => { if (!w) { const me = w = new Worker(__filename); me.on('message', (m) => { if (m.id) { asked.get(m.id)?.(m.value); asked.delete(m.id); } else tell(m); }); me.on('error', (e) => { console.error('sizes', e.message); }); me.on('exit', () => { if (w === me) w = null; for (const f of asked.values()) f(null); asked.clear(); }); me.unref(); } clearTimeout(rest); rest = setTimeout(() => { w?.terminate(); w = null; }, 15 * 60000); rest.unref?.(); return w; };
  const ask = (m) => new Promise((ok) => { const id = ++next; asked.set(id, ok); worker().postMessage({ ...m, id }); });
  module.exports = { scan: (root, onTell) => { tell = onTell; worker().postMessage({ scan: root }); }, stop: () => w?.postMessage({ stop: true }), view: (root, p) => ask({ root, view: p }), gone: (root, p) => ask({ root, gone: p }) };
}
