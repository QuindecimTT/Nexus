import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { bluetoothRow } from './Send.jsx';
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, FilePlus2, Images, PanelLeftClose, Pin, Plus, Shuffle, Snowflake, Trash2, Upload, X } from 'lucide-react';
import { AppArt, KIND, KindIcon, ago, bytes, call, docTitle, full, longDate, thumb, timeParts, useClock, useLoad, useNexus, isVeiled } from './lib.jsx';
import { useAppMenu } from './Apps.jsx';
import { Art, Still } from './Moving.jsx';
import { MenuAt, Pick } from './ui.jsx';
import { Ornament } from './Ornament.jsx';
import { themeOf } from './theme.js';
import { Machine, Nixie } from './Steam.jsx';
import { stage } from './Backdrop.jsx';
import { Search } from './Search.jsx';
import { spaceApps, spaceNow } from './Spaces.jsx';
import { Board, Extra, useWide } from './Widgets.jsx';
import { PlayingCard } from './Playing.jsx';
import Deck, { OpenBar, useOpen } from './Deck.jsx';

// Where icons sit: [ring, angle]. Filled nearest first, alternating sides.
const SEATS = [[2, 0], [2, 180], [2, 38], [2, 142], [2, -38], [2, 218], [3, 0], [3, 180], [3, 35], [3, 145], [3, -35], [3, 215], [3, 66], [3, 114], [3, -66], [3, 246]];
const RX = [0, .245, .335, .445], RY = [0, .56, .76, 1];

/**
 * Turns the rings. The wheel and dragging give them a push, they slow down by themselves, and then settle where every name can be read.
 * Changing the space sends them around once.
 */
function useSpin(ref, space, still) {
  const s = useRef({ a: 0, v: 0, raf: 0, held: false });
  const put = () => ref.current?.style.setProperty('--spin', s.current.a.toFixed(2) + 'deg');
  const go = () => {
    const o = s.current; if (o.raf) return; let last = performance.now();
    const f = (now) => {
      const dt = Math.min(.05, (now - last) / 1000); last = now; o.raf = requestAnimationFrame(f); if (o.held) return;
      const home = Math.round(o.a / 360) * 360;
      if (Math.abs(o.v) > 26) o.v *= Math.exp(-dt * 1.7); else { o.v += (home - o.a) * 14 * dt; o.v *= Math.exp(-dt * 6.5); if (Math.abs(o.v) < .6 && Math.abs(home - o.a) < .15) { cancelAnimationFrame(o.raf); o.raf = 0; o.a = o.v = 0; put(); ref.current?.classList.remove('spinning'); return; } }
      o.a += o.v * dt; put();
    };
    ref.current?.classList.add('spinning'); o.raf = requestAnimationFrame(f);
  };
  useEffect(() => () => cancelAnimationFrame(s.current.raf), []);
  const was = useRef(space);
  useEffect(() => {
    if (was.current === space) return; was.current = space; if (still) return;
    stage.burst(); ref.current.animate([{ '--turned': '-300deg', '--far': 1.7 }, { '--turned': '0deg', '--far': 1 }], { duration: 1500, easing: 'cubic-bezier(.13,.9,.25,1)' });
  }, [space]);
  if (still) return {};
  return {
    onWheel: (e) => { if (e.target.closest('.search') || Math.abs(e.deltaY) < 4) return; s.current.v = Math.max(-620, Math.min(620, s.current.v + e.deltaY * 1.5)); go(); },
    onPointerDown: (e) => {
      if (e.button !== 0 || e.target.closest('button,.search,input')) return;
      const el = ref.current, o = s.current, r = el.getBoundingClientRect(), turn = (m) => Math.atan2((m.clientY - r.top - r.height / 2) * r.width / r.height, m.clientX - r.left - r.width / 2) * 180 / Math.PI; let was = turn(e), t = performance.now(), on = false;
      const move = (m) => { let d = turn(m) - was; d = (d + 540) % 360 - 180; if (!on && Math.abs(d) < 1.2) return; if (!on) { on = true; o.held = true; go(); } const now = performance.now(); o.v = o.v * .6 + d / Math.max(.008, (now - t) / 1000) * .4; t = now; was = turn(m); o.a += d; put(); };
      const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('blur', end); o.held = false; if (performance.now() - t > 120) o.v = 0; o.v = Math.max(-620, Math.min(620, o.v)); };
      addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('blur', end);
    },
  };
}

export function greeting(h) { return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }

function Orbit() {
  const { state, launch, editApp, searchRef, go } = useNexus();
  const now = useClock(), s = state.settings;
  const ref = useRef();
  const [box, setBox] = useState(null);
  const [openMenu, menu] = useAppMenu();
  useLayoutEffect(() => {
    const el = ref.current;
    const place = () => { const r = el.getBoundingClientRect(); stage.ring = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: Math.min(r.height * .41, r.width * .3) }; };
    const o = new ResizeObserver(([e]) => { setBox({ w: e.contentRect.width, h: e.contentRect.height }); place(); });
    o.observe(el); const home = el.closest('.home'); home.addEventListener('scroll', place); const t = setTimeout(place, 420);
    return () => { o.disconnect(); clearTimeout(t); home.removeEventListener('scroll', place); stage.ring = null; };
  }, []);
  const drift = (e) => { const r = ref.current.getBoundingClientRect(); ref.current.style.setProperty('--px', ((e.clientX - r.left) / r.width - .5).toFixed(3)); ref.current.style.setProperty('--py', ((e.clientY - r.top) / r.height - .5).toFixed(3)); };

  const { h, m, s: sec, ap } = timeParts(now, s.clock24);
  const W = box?.w || 1200, H = box?.h || 560;
  const icon = Math.max(46, Math.min(74, H * .108, W * .068) * (H > 560 ? s.home.iconSize : Math.min(1, s.home.iconSize)));
  const ryMax = H / 2 - icon * .82;
  const rings = [1, 2, 3].map((i) => ({ rx: W * RX[i], ry: ryMax * RY[i] }));
  // Where an icon sits is worked out by the page itself, so the rings can turn without drawing everything again. The outer ring goes the other way.
  const seat = (i) => { const [r, d] = SEATS[i]; return { '--rx': rings[r - 1].rx + 'px', '--ry': rings[r - 1].ry + 'px', '--a': d + 'deg', '--way': r === 3 ? -.6 : 1, '--i': i }; };
  const spin = useSpin(ref, state.space, s.motion === 'off');
  const apps = spaceApps(state), over = apps.length > SEATS.length;
  const shown = apps.slice(0, over ? SEATS.length - 1 : SEATS.length);
  const ghosts = apps.length ? Math.min(1, SEATS.length - shown.length) : 6;

  return (
    <section className={'orbit' + (s.home.float ? ' float' : '')} ref={ref} onMouseMove={drift} {...spin} style={{ '--H': H + 'px', '--W': W + 'px' }}>
      {box && <svg className="rings" width={W} height={H} aria-hidden>
        <defs><linearGradient id="ring" x1="0" x2="1"><stop offset="0" stopColor="var(--c1)" stopOpacity=".5" /><stop offset=".5" stopColor="#fff" stopOpacity=".07" /><stop offset="1" stopColor="var(--c2)" stopOpacity=".5" /></linearGradient></defs>
        {rings.slice(1).map((r, i) => { const d = `M${W / 2 - r.rx},${H / 2}a${r.rx},${r.ry} 0 1,1 ${2 * r.rx},0a${r.rx},${r.ry} 0 1,1 ${-2 * r.rx},0`; return (
          <g key={i} className="ring"><path d={d} stroke="url(#ring)" fill="none" />
            {s.motion !== 'off' && [0, .5].map((o) => <circle key={o} r={i ? 2.4 : 3} className="mote" style={{ fill: `var(--c${i * 2 + (o ? 2 : 1)})`, color: `var(--c${i * 2 + (o ? 2 : 1)})` }}><animateMotion dur={`${46 + i * 22}s`} begin={`${-o * (46 + i * 22)}s`} repeatCount="indefinite" path={d} keyPoints={i % 2 ? '1;0' : '0;1'} keyTimes="0;1" calcMode="linear" /></circle>)}</g>); })}
      </svg>}
      {box && themeOf(s) === 'steamworks' && <Machine W={W} H={H} r={Math.min(H * .41, W * .3)} />}
      {box && <Ornament theme={themeOf(s)} x={W / 2} y={H / 2} r={Math.min(H * .41, W * .3)} hour={now.getHours() + now.getMinutes() / 60} />}
      <div className="core">
        {s.home.greeting && <p className="greet">{greeting(now.getHours())}{s.name ? `, ${s.name}` : ''}{now.getHours() < 5 ? '?' : ''}</p>}
        <time className="clock">{themeOf(s) === 'steamworks' ? <><Nixie text={String(h)} /><i>:</i><Nixie text={String(m)} /></> : <>{h}<i>:</i>{m}</>}{(ap || s.seconds) && <small>{s.seconds && <span>{sec}</span>}{ap}</small>}</time>
        <p className="date">{longDate(now)}</p>
        <Search inputRef={searchRef} />
      </div>
      {box && shown.map((a, i) => (
        <button key={a.id} className="sat" style={{ ...seat(i), '--s': icon + 'px', '--c': a.color || 'var(--accent)' }} onClick={() => launch(a)} onContextMenu={(e) => openMenu(e, a)} title={a.name}><AppArt app={a} size={icon} /><span>{a.name}</span></button>
      ))}
      {box && over && <button className="sat more" style={{ ...seat(SEATS.length - 1), '--s': icon + 'px' }} onClick={() => go({ page: 'apps' })}><span className="art" style={{ width: icon, height: icon }}>+{apps.length - shown.length}</span><span>All programs</span></button>}
      {box && !over && Array.from({ length: ghosts }, (_, k) => shown.length + k).map((i) => (
        <button key={'g' + i} className="sat ghost" style={{ ...seat(i), '--s': icon + 'px' }} onClick={() => editApp({})} aria-label="Add an icon"><span className="art" style={{ width: icon, height: icon }}><Plus size={20} strokeWidth={1.5} /></span><span>Add icon</span></button>
      ))}
      {menu}
    </section>
  );
}

function Gauge({ label, v, text, note, c }) {
  const C = 2 * Math.PI * 34, at = Math.max(.012, Math.min(1, v || 0));
  return (
    <div className="gauge" style={{ '--c': c, '--v': at }} role="img" aria-label={`${label}: ${text}. ${note || ''}`}>
      <svg viewBox="0 0 84 84" aria-hidden><circle cx="42" cy="42" r="34" className="track" /><circle cx="42" cy="42" r="34" className="fill" strokeDasharray={`${C * at} ${C}`} transform="rotate(-90 42 42)" /></svg>
      <b>{text}</b><span>{label}</span>{note && <small>{note}</small>}
    </div>
  );
}

function System() {
  const { state, go } = useNexus();
  const [s, set] = useState(null);
  useEffect(() => { let live = true; const f = () => !document.hidden && call('system').then((x) => live && set(x)).catch(() => {}); f(); const t = setInterval(f, 3000); return () => { live = false; clearInterval(t); }; }, []);
  const all = state.tasks.length, done = state.tasks.filter((t) => t.done).length, pct = (v) => `${Math.round((v || 0) * 100)}%`;
  return (
    <section className="card system"><header><h2>Your computer</h2><button className="link" onClick={() => go({ page: 'sizes' })}>Storage map</button></header>
      <div className="gauges"><Gauge label="Processor" c="var(--c1)" v={s?.cpu} text={pct(s?.cpu)} /><Gauge label="Memory" c="var(--c4)" v={s?.mem} text={pct(s?.mem)} /><Gauge label="Disk Space" c="var(--c3)" v={s?.disk} text={pct(s?.disk)} note={s && `${bytes(s.diskFree)} free`} /><Gauge label="Tasks" c="var(--c2)" v={all ? done / all : 0} text={all ? `${done}/${all}` : '0'} note={all ? 'done' : 'none yet'} /></div>
    </section>
  );
}

export function Tasks() {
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

const keyOf = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
export function Week() {
  const { state } = useNexus();
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return { d, n: state.days?.[keyOf(d)] || 0 }; });
  const top = Math.max(4, ...days.map((x) => x.n)), sum = days.reduce((a, x) => a + x.n, 0);
  return (
    <section className="card week"><header><h2>Your week</h2><span className="count">{sum} {sum === 1 ? 'thing' : 'things'} opened</span></header>
      <div className="bars">{days.map(({ d, n }, i) => <div key={i} title={`${d.toLocaleDateString(undefined, { weekday: 'long' })}: ${n} opened`} className={i === 6 ? 'now' : ''}><i><b style={{ height: `${Math.max(n ? 8 : 0, n / top * 100)}%` }} /></i><span>{d.toLocaleDateString(undefined, { weekday: 'narrow' })}</span></div>)}</div>
    </section>
  );
}

export function Calendar() {
  const now = useClock(), today = keyOf(now);
  const [off, setOff] = useState(0);
  const first = new Date(now.getFullYear(), now.getMonth() + off, 1);
  const cells = Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i - first.getDay() + 1));
  const rows = cells[35].getMonth() === first.getMonth() ? 42 : 35;
  return (
    <section className="card calendar">
      <header><h2>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2><div className="row tight">{off !== 0 && <button className="link" onClick={() => setOff(0)}>Today</button>}<button className="icon-btn" aria-label="Previous month" onClick={() => setOff(off - 1)}><ChevronLeft size={16} /></button><button className="icon-btn" aria-label="Next month" onClick={() => setOff(off + 1)}><ChevronRight size={16} /></button></div></header>
      <div className="days">{cells.slice(0, 7).map((d) => <em key={d.getDay()}>{d.toLocaleDateString(undefined, { weekday: 'narrow' })}</em>)}{cells.slice(0, rows).map((d) => <span key={+d} className={(d.getMonth() !== first.getMonth() ? 'out ' : '') + (keyOf(d) === today ? 'today' : '')}>{d.getDate()}</span>)}</div>
    </section>
  );
}

/** Which folder the pictures on the home page come from. Hidden folders are not offered. */
export function PhotosFrom() {
  const { state, run } = useNexus(), from = state.settings.home.photosFrom;
  const [albums] = useLoad(() => call('albums'), [state.leftOut.join('|')]);
  const list = (albums || []).filter((a) => !isVeiled(a.rel)).map((a) => [a.rel, a.parent ? `${a.name} (${a.parent})` : a.name]);
  if (from !== '*' && !list.some(([v]) => v === from)) list.unshift([from, from.split('/').pop() || 'Library']);
  return <Pick label="Pictures from" value={from} options={[['*', 'All pictures'], ...list]} onChange={(v) => run(() => call('settings', { home: { ...state.settings.home, photosFrom: v } }))} />;
}

export function Spotlight() {
  const { go, state } = useNexus();
  const { photosFrom: from, photosAs, photosCount } = state.settings.home, grid = photosAs !== 'one';
  const [seed, setSeed] = useState(() => String(Math.random())); // new pictures on every visit
  const [pics] = useLoad(() => call('somePhotos', grid ? photosCount : Math.min(8, photosCount), from, seed), [state.veiled.join('|'), state.leftOut.join('|'), from, grid, photosCount, seed]);
  const again = <button className="icon-btn" aria-label="Show other pictures" title="Show other pictures" onClick={() => { setSeed(String(Math.random())); setI(0); }}><Shuffle size={15} /></button>;
  const [i, setI] = useState(0);
  const n = pics?.length || 0, at = n ? i % n : 0;
  useEffect(() => { if (grid || n < 2 || state.settings.motion === 'off') return; const t = setInterval(() => setI((x) => x + 1), 9000); return () => clearInterval(t); }, [n, grid, state.settings.motion]);
  const show = (p) => go({ page: 'gallery', album: p.rel.split('/').slice(0, -1).join('/'), photo: p.rel });
  if (!n || grid) return (
    <section className="card spot-card"><header><h2>Pictures</h2><span className="grow" />{again}<PhotosFrom /></header>
      {n ? <div className="spot-grid">{pics.map((x) => <button key={x.rel} aria-label={`Open ${x.name}`} title={x.name} onClick={() => show(x)}><Art e={x} play={state.settings.animate} /></button>)}</div>
        : pics && <button className="photo-empty" onClick={() => go({ page: 'gallery' })}><Images size={26} strokeWidth={1.4} /><b>No pictures here</b><span>Add pictures or a .zip, or choose another folder</span></button>}
    </section>
  );
  const p = pics[at], folder = p.rel.split('/').slice(0, -1);
  return (
    <section className="card spotlight has">
      <button className="spot" aria-label={`Open ${p.name}`} onClick={() => show(p)}>{pics.map((x, k) => (k === at || k === (at + 1) % n) && (/\.(gif|webp)$/i.test(x.rel) && !state.settings.animate ? <Still key={x.rel} src={full(x)} max={1200} className={k === at ? 'on' : ''} /> : <img key={x.rel} src={full(x)} alt="" className={k === at ? 'on' : ''} />))}</button>
      <div className="spot-from">{again}<PhotosFrom /></div>
      <div className="spot-info"><small>From your pictures</small><b>{p.name.replace(/\.\w+$/, '')}</b><div className="row"><button className="white" onClick={() => go({ page: 'gallery', album: folder.join('/') })}>{folder[folder.length - 1] || 'Library'}<ArrowUpRight size={14} /></button><span className="grow" />{n > 1 && pics.map((x, k) => <button key={x.rel} className="dot" aria-label={`Photo ${k + 1}`} aria-current={k === at} onClick={() => setI(k)} />)}</div></div>
    </section>
  );
}

export function Recent({ card }) {
  const { state, openEntry, newDoc, run, toast, go, send } = useNexus();
  const [tab, setTab] = useState('recent'), [menu, setMenu] = useState(null);
  const [pins] = useLoad(() => call('pinned'), [state.pins]);
  const list = (tab === 'recent' ? state.recents : pins || []).slice(0, 6);
  const drop = (r) => run(() => (tab === 'recent' ? call('forget', r.rel ?? r.path) : call('togglePin', r.rel))), words = tab === 'recent' ? 'Remove from this list' : 'Unpin';
  const ctx = (e, r) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, items: [['Open', ArrowUpRight, () => openEntry(r)], [words, X, () => drop(r)], ...(r.rel ? [bluetoothRow([r.rel], send)] : []), ...(tab === 'recent' ? [null, ['Clear the list', Trash2, () => run(() => call('forget'))]] : [])] }); };
  const add = () => run(async () => { const p = await call('pickFiles'); if (p.length) { await call('import', p, 'Files'); toast(`${p.length} ${p.length === 1 ? 'file' : 'files'} added.`); go({ page: 'files', rel: 'Files' }); } });
  return (
    <section className={'recent' + (card ? ' card' : '')}>
      <header><h2>Pick up again</h2><div className="tabs">{[['recent', 'Recent'], ['pinned', 'Pinned']].map(([k, t]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t}</button>)}</div><span className="grow" />
        <button className="white" onClick={newDoc}><FilePlus2 size={15} />New document</button><button className="pillb" onClick={add}><Upload size={15} />Add files</button><button className="pillb" onClick={() => run(() => call('sidebar'))}><PanelLeftClose size={15} />Shrink</button><button className="pillb ice" onClick={() => run(() => call('freeze'))}><Snowflake size={15} />Freeze</button></header>
      {list.length ? <ul>{list.map((r) => <li key={r.rel || r.path} style={{ '--c': (KIND[r.kind] || KIND.file)[2] }} onContextMenu={(e) => ctx(e, r)}><button onClick={() => openEntry(r)}>{r.kind === 'image' && r.rel ? <Art e={{ ...r, mtime: r.mtime || r.at }} /> : <span className="big-kind"><KindIcon kind={r.kind} size={92} /></span>}<span className="tag">{(KIND[r.kind] || KIND.file)[1]}</span><b>{r.kind === 'doc' ? docTitle(r.name) : r.name}</b><small>{r.at ? ago(r.at) : r.dir ? 'Folder' : bytes(r.size)}</small></button><button className="gone" aria-label={`${tab === 'recent' ? 'Remove' : 'Unpin'} ${r.name}`} title={words} onClick={() => drop(r)}><X size={14} /></button></li>)}</ul>
        : <p className="none">{tab === 'recent' ? 'Files and documents you open will wait for you here.' : 'Pin a file or folder from its right-click menu to keep it here.'}</p>}{menu && <MenuAt {...menu} onClose={() => setMenu(null)} />}
    </section>
  );
}

export default function Home() {
  const { state } = useNexus(), h = state.settings.home;
  if (h.layout === 'deck') return <Deck />;
  return <OrbitHome h={h} />;
}
function OrbitHome({ h }) {
  const [open, act] = useOpen(h.openBar), wide = useWide();
  const bar = (h.openBar || h.tray) && <OpenBar open={open} act={act} />;
  const all = [['system', System], ['week', Week], ['tasks', Tasks], ['playing', PlayingCard], ['calendar', Calendar], ['spotlight', Spotlight]].filter(([k]) => h[k]).map(([k, C]) => [k, <C />]), more = h.extra.map((x) => [x.id, <Extra item={x} />]);
  if (wide) return <div className="home free"><Board h={h} cards={[['orbit', <Orbit />], ...(h.recent ? [['recent', <Recent />]] : []), ...all, ...more]} />{bar}</div>;
  const side = [...all, ...more];
  return <div className="home flow"><Orbit />{bar}{side.length > 0 && <div className="side">{side.map(([k, el]) => <div className="cell" key={k}>{el}</div>)}</div>}{h.recent && <Recent />}</div>;
}
