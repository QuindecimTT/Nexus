// The storage map: every folder and file as an area as large as what it takes. Click a folder to go in.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, ExternalLink, Folder, HardDrive, Square, Trash2 } from 'lucide-react';
import { KIND, KindIcon, bytes, call, nx, useNexus } from './lib.jsx';
import { Btn, MenuAt } from './ui.jsx';

/** Lay areas out so that they stay close to square. `box` is [x, y, w, h]. */
export function squarify(items, box) {
  const out = []; let [x, y, w, h] = box, rest = items.filter((i) => i.size > 0); const sum = rest.reduce((a, i) => a + i.size, 0); if (!sum || w <= 0 || h <= 0) return out;
  const k = w * h / sum, worst = (row, s, side) => { const a = row.map((i) => i.size * k); return Math.max(side * side * Math.max(...a) / (s * s), s * s / (side * side * Math.min(...a))); };
  while (rest.length) {
    const side = Math.min(w, h); let row = [rest[0]], s = rest[0].size * k, n = 1;
    while (n < rest.length) { const t = s + rest[n].size * k; if (worst([...row, rest[n]], t, side) > worst(row, s, side)) break; row.push(rest[n]); s = t; n++; }
    const d = side ? s / side : 0; let at = 0; for (const i of row) { const l = i.size * k / d; out.push([i, w >= h ? [x, y + at, d, l] : [x + at, y, l, d]]); at += l; }
    if (w >= h) { x += d; w -= d; } else { y += d; h -= d; } rest = rest.slice(n);
  }
  return out;
}
const color = (i) => (i.dir ? 'var(--accent)' : (KIND[i.kind] || KIND.file)[2]), sep = /[\\/]/;

export default function Sizes({ route }) {
  const { run, confirm, toast } = useNexus(), [places, setPlaces] = useState(null), [root, setRoot] = useState(''), [at, setAt] = useState(''), [prog, setProg] = useState(null), [done, setDone] = useState(null), [view, setView] = useState(null), [menu, setMenu] = useState(null), [tip, setTip] = useState(null), ref = useRef(), [box, setBox] = useState([0, 0]), from = useRef(null);
  useEffect(() => { call('places').then(setPlaces); if (route.root) scan(route.root); return () => { call('sizesStop'); }; }, []);
  useEffect(() => nx.on('sizes', (m) => { if (m.busy) setProg(m); if (m.done) { setProg(null); setDone(m); } }), []);
  useLayoutEffect(() => { const o = new ResizeObserver(([e]) => setBox([e.contentRect.width, e.contentRect.height])); o.observe(ref.current); return () => o.disconnect(); }, []);
  useEffect(() => { if (done) { let live = true; call('sizesAt', done.root, at || done.root).then((v) => live && setView(v)); return () => { live = false; }; } }, [done, at]);
  const scan = (p) => run(async () => { setDone(null); setView(null); setAt(''); setProg({ files: 0, size: 0 }); try { setRoot(await call('sizesOf', p)); } catch (e) { setProg(null); throw e; } });
  const tiles = useMemo(() => (view && box[0] ? squarify(view.kids, [0, 0, ...box]).map(([i, r]) => [i, r, i.kids && r[2] > 90 && r[3] > 74 ? squarify(i.kids, [5, 27, r[2] - 10, r[3] - 32]) : null]) : []), [view, box]);
  const into = (i, r) => { if (!i.dir) return; from.current = r; setTip(null); setAt(i.path); }, here = at || root, up = here !== root && here ? here.slice(0, Math.max(here.lastIndexOf('\\'), here.lastIndexOf('/'))) : '';
  // Going into a folder grows out of the place it had.
  useLayoutEffect(() => { const r = from.current, el = ref.current?.querySelector('.tm'); if (!r || !el || document.documentElement.dataset.motion === 'off') return; from.current = null; el.animate([{ transform: `translate(${r[0]}px,${r[1]}px) scale(${r[2] / box[0]},${r[3] / box[1]})`, opacity: .4 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' }); }, [view]);
  const crumbs = root ? [[root.replace(/[\\/]+$/, '').split(sep).pop() || root, ''], ...here.slice(root.length).split(sep).filter(Boolean).map((n, i, a) => [n, root.replace(/[\\/]+$/, '') + (root.includes('\\') ? '\\' : '/') + a.slice(0, i + 1).join(root.includes('\\') ? '\\' : '/')])] : [];
  const trash = (i) => confirm({ title: `Delete “${i.name}”?`, text: `${bytes(i.size)}${i.dir ? `, with ${i.count.toLocaleString()} files in it` : ''}. It goes to the Recycle Bin, and the space is free once that is emptied.`, ok: 'Move to Recycle Bin', onDone: () => run(async () => { await call('sizesTrash', root, i.path); toast(`${bytes(i.size)} moved to the Recycle Bin.`); setDone({ ...done }); }) });
  const ctx = (e, i) => { e.preventDefault(); e.stopPropagation(); if (i.rest) return; setTip(null); setMenu({ x: e.clientX, y: e.clientY, items: [...(i.dir ? [['Look inside', Folder, () => into(i)]] : []), ['Show in Explorer', ExternalLink, () => run(() => call('reveal', i.path))], null, ['Delete', Trash2, () => trash(i), true]] }); };
  const hover = (e, i) => { e.stopPropagation(); setTip({ i, x: e.clientX, y: e.clientY }); };
  return (
    <div className="page sizes">
      <header className="page-head"><div><h1>Storage map</h1><p>{view ? `${bytes(view.size)} in ${view.count.toLocaleString()} files. The larger the area, the more it takes.` : 'See what fills your disks, and clean up what you do not need.'}</p></div>
        <div className="row">{(places ? [...places.drives, ...places.folders] : []).map((d) => <button key={d.path} className={'sz-place' + (root === d.path ? ' on' : '')} onClick={() => scan(d.path)}>{d.total ? <HardDrive size={17} /> : <Folder size={16} />}<span><b>{d.name}</b>{d.total && <i><u style={{ width: (1 - d.free / d.total) * 100 + '%' }} /></i>}</span></button>)}</div></header>
      {done && <nav className="sz-path" aria-label="Where you are"><Btn icon={ArrowUp} kind="ghost" aria-label="Up" disabled={!up} onClick={() => setAt(up.length <= root.length ? '' : up)} />{crumbs.map(([n, p], i) => <button key={p} aria-current={i === crumbs.length - 1} onClick={() => setAt(p)}>{n}</button>)}<span className="grow" />{done.skipped > 0 && <small>{done.skipped.toLocaleString()} folders are closed to Nexus by Windows.</small>}</nav>}
      <div className="sz-box" ref={ref} onMouseLeave={() => setTip(null)}>
        {prog ? <div className="sz-wait"><span className="sz-ring" /><b>{bytes(prog.size)}</b><p>{prog.files.toLocaleString()} files counted</p><Btn icon={Square} onClick={() => { call('sizesStop'); setProg(null); }}>Stop</Btn></div>
          : !view ? <div className="sz-wait"><HardDrive size={44} strokeWidth={1.1} /><b>Choose a drive or a folder above</b><p>Nothing is changed. Counting a whole drive can take a few minutes.</p></div>
            : <div className="tm" key={view.path}>{tiles.map(([i, r, kids], n) => <div key={i.path || 'rest'} role="button" tabIndex={i.dir ? 0 : -1} aria-label={`${i.name}, ${bytes(i.size)}`} className={'tm-a' + (i.dir ? ' dir' : '') + (i.rest ? ' rest' : '')} style={{ left: r[0], top: r[1], width: r[2], height: r[3], '--c': color(i), '--k': `var(--c${n % 4 + 1})` }} onClick={() => into(i, r)} onKeyDown={(e) => e.key === 'Enter' && into(i, r)} onContextMenu={(e) => ctx(e, i)} onMouseMove={(e) => hover(e, i)}>
              {r[2] > 54 && r[3] > 24 && <span><b>{i.name}</b><small>{bytes(i.size)}</small></span>}{!i.dir && !i.rest && r[2] > 90 && r[3] > 90 && <KindIcon kind={i.kind} size={Math.min(54, r[3] / 3)} />}
              {kids?.map(([k, q]) => <i key={k.path || 'rest'} className={k.dir ? 'dir' : ''} style={{ left: q[0], top: q[1], width: Math.max(0, q[2] - 2), height: Math.max(0, q[3] - 2), '--c': color(k) }} onMouseMove={(e) => hover(e, k)} onContextMenu={(e) => ctx(e, k)}>{q[2] > 62 && q[3] > 22 && <em>{k.name}</em>}</i>)}</div>)}</div>}
      </div>
      {tip && <div className="sz-tip" style={{ left: Math.min(tip.x + 16, innerWidth - 330), top: Math.min(tip.y + 18, innerHeight - 90) }}><b>{tip.i.name}</b><span>{bytes(tip.i.size)}{view?.size ? `, ${(tip.i.size / view.size * 100).toFixed(1)}%` : ''}{tip.i.count ? `, ${tip.i.count.toLocaleString()} files` : ''}</span></div>}
      {menu && <MenuAt {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
