import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, FilePlus2, Images, Pin, Plus, Snowflake, Upload, X, PanelLeftClose, FolderInput } from 'lucide-react';
import { AppArt, KindIcon, ago, bytes, call, docTitle, longDate, nx, thumb, timeParts, useClock, useLoad, useNexus } from './lib.jsx';
import { useAppMenu } from './Apps.jsx';
import { Search } from './Search.jsx';

// Where icons sit: [ring, angle]. Filled nearest first, alternating sides.
const SEATS = [[2, 0], [2, 180], [2, 38], [2, 142], [2, -38], [2, 218], [3, 0], [3, 180], [3, 35], [3, 145], [3, -35], [3, 215], [3, 66], [3, 114], [3, -66], [3, 246]];
const RX = [0, .245, .335, .445], RY = [0, .56, .76, 1];

function greeting(h) { return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }

function Orbit() {
  const { state, launch, editApp, searchRef, go } = useNexus();
  const now = useClock();
  const ref = useRef();
  const [box, setBox] = useState(null);
  const [openMenu, menu] = useAppMenu();
  useLayoutEffect(() => { const o = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height })); o.observe(ref.current); return () => o.disconnect(); }, []);
  const drift = (e) => { const r = ref.current.getBoundingClientRect(); ref.current.style.setProperty('--px', ((e.clientX - r.left) / r.width - .5).toFixed(3)); ref.current.style.setProperty('--py', ((e.clientY - r.top) / r.height - .5).toFixed(3)); };

  const { h, m, ap } = timeParts(now, state.settings.clock24);
  const W = box?.w || 1200, H = box?.h || 560;
  const icon = Math.max(46, Math.min(68, H * .115));
  const ryMax = H / 2 - icon * .82;
  const rings = [1, 2, 3].map((i) => ({ rx: W * RX[i], ry: ryMax * RY[i] }));
  const seat = (i) => { const [r, d] = SEATS[i], a = d * Math.PI / 180; return { left: W / 2 + rings[r - 1].rx * Math.cos(a), top: H / 2 + rings[r - 1].ry * Math.sin(a), '--i': i }; };
  const over = state.apps.length > SEATS.length;
  const shown = state.apps.slice(0, over ? SEATS.length - 1 : SEATS.length);
  const ghosts = state.apps.length ? Math.min(1, SEATS.length - shown.length) : 6;

  return (
    <section className="orbit" ref={ref} onMouseMove={drift} style={{ '--H': H + 'px' }}>
      {box && <svg className="rings" width={W} height={H} aria-hidden>
        <defs><linearGradient id="ring" x1="0" x2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity=".55" /><stop offset=".5" stopColor="#fff" stopOpacity=".05" /><stop offset="1" stopColor="var(--accent)" stopOpacity=".55" /></linearGradient></defs>
        {rings.map((r, i) => { const d = `M${W / 2 - r.rx},${H / 2}a${r.rx},${r.ry} 0 1,1 ${2 * r.rx},0a${r.rx},${r.ry} 0 1,1 ${-2 * r.rx},0`; return (
          <g key={i} className={'ring r' + i}><path d={d} stroke="url(#ring)" fill="none" strokeDasharray={i === 0 ? '1 7' : undefined} strokeLinecap="round" />
            <circle r={i === 1 ? 3 : 2.2} className="mote"><animateMotion dur={`${46 + i * 22}s`} repeatCount="indefinite" path={d} keyPoints={i % 2 ? '1;0' : '0;1'} keyTimes="0;1" calcMode="linear" /></circle></g>); })}
      </svg>}
      <div className="core">
        <p className="greet">{greeting(now.getHours())}{state.settings.name ? `, ${state.settings.name}` : ''}{now.getHours() < 5 ? '?' : ''}</p>
        <time className="clock">{h}<i>:</i>{m}{ap && <small>{ap}</small>}</time>
        <p className="date">{longDate(now)}</p>
        <Search inputRef={searchRef} />
      </div>
      {box && shown.map((a, i) => (
        <button key={a.id} className="sat" style={{ ...seat(i), '--s': icon + 'px' }} onClick={() => launch(a)} onContextMenu={(e) => openMenu(e, a)} title={a.name}><AppArt app={a} size={icon} /><span>{a.name}</span></button>
      ))}
      {box && over && <button className="sat more" style={{ ...seat(SEATS.length - 1), '--s': icon + 'px' }} onClick={() => go({ page: 'apps' })}><span className="art" style={{ width: icon, height: icon }}>+{state.apps.length - shown.length}</span><span>All programs</span></button>}
      {box && !over && Array.from({ length: ghosts }, (_, k) => shown.length + k).map((i) => (
        <button key={'g' + i} className="sat ghost" style={{ ...seat(i), '--s': icon + 'px' }} onClick={() => editApp({})} aria-label="Add an icon"><span className="art" style={{ width: icon, height: icon }}><Plus size={20} strokeWidth={1.5} /></span><span>Add icon</span></button>
      ))}
      {menu}
    </section>
  );
}

function Recent() {
  const { state, openEntry } = useNexus();
  const [tab, setTab] = useState('recent');
  const [pins] = useLoad(() => call('pinned'), [state.pins]);
  const list = tab === 'recent' ? state.recents.slice(0, 6) : (pins || []).slice(0, 6);
  return (
    <section className="card recent">
      <header><h2>Pick up again</h2><div className="tabs">{[['recent', 'Recent'], ['pinned', 'Pinned']].map(([k, t]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t}</button>)}</div></header>
      {list.length ? <ul>{list.map((r) => <li key={r.rel || r.path}><button onClick={() => openEntry(r)}><span className="kind"><KindIcon kind={r.kind} /></span><b>{r.kind === 'doc' ? docTitle(r.name) : r.name}</b><small>{r.at ? ago(r.at) : r.dir ? 'Folder' : bytes(r.size)}</small></button></li>)}</ul>
        : <p className="none">{tab === 'recent' ? 'Files and documents you open will wait for you here.' : 'Pin a file or folder from its right-click menu to keep it here.'}</p>}
    </section>
  );
}

function Photos() {
  const { go } = useNexus();
  const [pics] = useLoad(() => call('latestPhotos', 5), []);
  return (
    <section className="card photos">
      <header><h2>Latest photos</h2><button className="link" onClick={() => go({ page: 'gallery' })}>Gallery<ArrowRight size={14} /></button></header>
      {pics?.length ? <div className={'mosaic n' + Math.min(5, pics.length)}>{pics.map((p) => <button key={p.rel} aria-label={p.name} onClick={() => go({ page: 'gallery', album: p.rel.split('/').slice(0, -1).join('/'), photo: p.rel })}><img src={thumb(p)} alt="" loading="lazy" /></button>)}</div>
        : <button className="photo-empty" onClick={() => go({ page: 'gallery' })}><Images size={26} strokeWidth={1.4} /><span>Add photos or a .zip to fill this space</span></button>}
    </section>
  );
}

function Tasks() {
  const { state, run } = useNexus();
  const [text, setText] = useState('');
  const save = (t) => run(() => call('tasks', t));
  const open = state.tasks.filter((t) => !t.done).length;
  return (
    <section className="card tasks">
      <header><h2>Tasks</h2><span className="count">{open ? `${open} to do` : state.tasks.length ? 'All done' : ''}</span></header>
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { save([{ text: text.trim() }, ...state.tasks]); setText(''); } }}><Plus size={16} aria-hidden /><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a task" aria-label="Add a task" /></form>
      <ul>{[...state.tasks].sort((a, b) => a.done - b.done).map((t) => <li key={t.id} className={t.done ? 'done' : ''}><label><input type="checkbox" checked={t.done} onChange={() => save(state.tasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))} /><span>{t.text}</span></label><button className="icon-btn" aria-label="Delete task" onClick={() => save(state.tasks.filter((x) => x.id !== t.id))}><X size={14} /></button></li>)}</ul>
    </section>
  );
}

function Computer() {
  const { run, newDoc, go, toast } = useNexus();
  const [s, set] = useState(null);
  useEffect(() => { let live = true; const f = () => !document.hidden && call('system').then((x) => live && set(x)).catch(() => {}); f(); const t = setInterval(f, 3000); return () => { live = false; clearInterval(t); }; }, []);
  const Bar = ({ label, v, note }) => <div className="meter"><span>{label}</span><i><b style={{ width: `${Math.max(2, v * 100)}%` }} className={v > .9 ? 'hot' : ''} /></i><em>{note}</em></div>;
  return (
    <section className="card quick">
      <div className="quick-grid">
        <button onClick={newDoc}><FilePlus2 size={19} strokeWidth={1.6} />New document</button>
        <button onClick={() => run(async () => { const p = await call('pickFiles'); if (p.length) { await call('import', p, 'Files'); toast(`${p.length} ${p.length === 1 ? 'file' : 'files'} added.`); go({ page: 'files', rel: 'Files' }); } })}><Upload size={19} strokeWidth={1.6} />Add files</button>
        <button onClick={() => run(() => call('sidebar'))}><PanelLeftClose size={19} strokeWidth={1.6} />Shrink to sidebar</button>
        <button className="freeze" onClick={() => run(() => call('freeze'))}><Snowflake size={19} strokeWidth={1.6} />Freeze screen</button>
      </div>
      {s && <div className="meters"><Bar label="Processor" v={s.cpu} note={`${Math.round(s.cpu * 100)}%`} /><Bar label="Memory" v={s.mem} note={`${Math.round(s.mem * 100)}%`} /><Bar label="Disk" v={s.disk} note={`${bytes(s.diskFree)} free`} /></div>}
    </section>
  );
}

export default function Home() {
  return <div className="home"><Orbit /><div className="deck"><Recent /><Photos /><Tasks /><Computer /></div></div>;
}
