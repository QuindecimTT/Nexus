// The panels that open over every program: the launcher, Start, the window switcher, the clipboard and the notifications.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppWindow, ArrowUpRight, Bell, BellOff, Calculator, Check, ChevronLeft, ChevronRight, ClipboardList, Copy, FileText, Files as FilesIcon, Globe, Image as ImageIcon, LayoutGrid, Link2, Lock, LogOut, Minus, Moon, Palette, Pin, PinOff, Plus, Power, RotateCcw, Search, Settings2, Snowflake, Timer, Trash2, Type, X } from 'lucide-react';
import { AppArt, Ctx, KIND, KindIcon, Logo, ago, call, docTitle, iconUrl, longDate, nx, setThumbs, thumb, timeParts, useClock, useNexus } from './lib.jsx';
import { applyLook } from './theme.js';
import { answer, span, timerOf } from './calc.js';
import { commandsFor } from './commands.jsx';
import { Playing, useCover, usePlaying } from './Playing.jsx';
import { TimerRow } from './Widgets.jsx';
import { Calendar } from './Home.jsx';
import { spaceApps } from './Spaces.jsx';

const close = (back = true) => call('closeOver', back);

export default function Over() {
  const [state, setState] = useState(null), [now, set] = useState({ mode: null }), [msg, setMsg] = useState(null), t = useRef();
  useEffect(() => { call('state').then(setState); const off = [nx.on('state', setState), nx.on('over', set)]; call('overReady'); return () => off.forEach((f) => f()); }, []);
  useEffect(() => { if (state) applyLook(state.settings); }, [state?.settings]);
  const toast = useCallback((text) => { clearTimeout(t.current); setMsg(text); t.current = setTimeout(() => setMsg(null), 5000); }, []);
  const run = useCallback(async (fn) => { try { return await fn(); } catch (e) { toast(e.message); } }, []);
  const ctx = useMemo(() => ({ state, run, toast }), [state]);
  const Panel = { launcher: Launcher, start: Start, switcher: Switcher, clips: Clips, notices: Notices }[now.mode];
  useEffect(() => { const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); }, []);
  useLayoutEffect(() => { if (state && now.mode) call('overUp', now.at); }, [!state, now.at]);
  if (!state || !Panel) return null;
  setThumbs(state);
  return <Ctx.Provider value={ctx}><div className={'over o-' + now.mode} key={now.at} onMouseDown={(e) => { if (e.target === e.currentTarget || e.target.dataset.out !== undefined) close(); }}><Panel now={now} />{msg && <div className="toast bad" role="status">{msg}</div>}</div></Ctx.Provider>;
}

/** Finds programs, files, sums, conversions, timers and commands for what is typed. */
function useFinds(q) {
  const { state } = useNexus(), [hits, set] = useState([]), [more, setMore] = useState([]);
  // Windows looks as well. It takes a little longer, so what it finds joins the rest.
  useEffect(() => { setMore([]); if (q.trim().length < 2) return; let live = true; const t = setTimeout(() => call('searchWindows', q).then((r) => live && setMore(r), () => {}), 220); return () => { live = false; clearTimeout(t); }; }, [q]);
  useEffect(() => { if (!q.trim()) { set([]); return; } let live = true; const t = setTimeout(() => call('search', q).then((r) => live && set(r.hits), () => {}), 60); return () => { live = false; clearTimeout(t); }; }, [q]);
  return useMemo(() => {
    if (!q.trim()) return [];
    const a = answer(q), t = timerOf(q), had = new Set(hits.map((h) => h.path?.toLowerCase())), files = [...hits, ...more.filter((h) => !had.has(h.path.toLowerCase()))].map((h) => ({ ...h, type: 'hit' })), cmds = commandsFor(q, state).slice(0, 7).map((c) => ({ ...c, type: 'cmd' }));
    const seen = new Set(), rest = [...files, ...cmds].sort((x, y) => y.score - x.score).filter((x) => { if (x.type !== 'hit' || x.kind !== 'app') return true; const k = x.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    return [...(a ? [{ type: 'sum', ...a }] : []), ...(t ? [{ type: 'timer', ...t }] : []), ...rest.slice(0, 40), { type: 'web' }, { type: 'windows' }];
  }, [q, hits, more, state]);
}
function useAct() {
  const { run, state } = useNexus(), [sure, setSure] = useState(null);
  const act = (r, q) => run(async () => {
    if (r.type === 'sum') { await navigator.clipboard.writeText(r.value); return close(); }
    if (r.type === 'timer') { await call('addTimer', r.len, r.label); return close(); }
    if (r.type === 'web') { await close(false); return call('webSearch', q); }
    if (r.type === 'windows') return call('windowsSearch', q);
    if (r.type === 'cmd') { if (r.ask && sure !== r.name) return setSure(r.name); if (!r.stay && !/^(Left|Right|Fill|Center|Switch|Clipboard|Notifications|Start$)/.test(r.name)) await close(!r.away && !/^(Take|Wi-Fi|Bluetooth|Night|Windows|Task)/.test(r.name)); return r.run(); }
    return call('openFound', { source: r.source, id: r.id, path: r.path, kind: r.kind, name: r.name });
  });
  return [act, sure, () => setSure(null)];
}
function Found({ r, on, sure, q, onHover, onClick }) {
  const { state } = useNexus(), have = r.type === 'hit' && state.apps.some((a) => a.target.toLowerCase() === r.path?.toLowerCase()); let art, name, note, tag;
  if (r.type === 'sum') { art = <Calculator size={20} />; name = r.text; note = r.note; tag = 'Copy'; } else if (r.type === 'timer') { art = <Timer size={20} />; name = `Start a timer for ${span(r.len)}`; note = r.label || 'Nexus tells you when it is over'; tag = 'Timer'; }
  else if (r.type === 'windows') { art = <LayoutGrid size={20} />; name = `Look for “${q}” in Windows Search`; note = 'Opens the search of Windows with what you typed'; tag = 'Windows'; }
  else if (r.type === 'web') { art = <Globe size={20} />; name = `Search the web for “${q}”`; note = ''; tag = 'Web'; } else if (r.type === 'cmd') { const I = r.icon; art = <I size={20} strokeWidth={1.8} />; name = sure === r.name ? `Press Enter again: ${r.name.toLowerCase()}` : r.name; note = r.note; tag = 'Command'; }
  else { art = r.source === 'shortcut' ? <AppArt app={{ name: r.name, icon: r.icon }} size={36} /> : r.kind === 'app' ? <Program path={r.path} name={r.name} size={36} /> : <KindIcon kind={r.kind} size={21} />; name = r.kind === 'doc' ? docTitle(r.name) : r.name; note = r.snippet || (r.kind === 'app' && r.source !== 'windows' ? '' : r.path); tag = r.kind === 'app' ? 'Program' : KIND[r.kind]?.[1] || 'File'; }
  return <div className={'fnd' + (r.type === 'sum' ? ' sum' : '') + (sure === r.name && r.type === 'cmd' ? ' sure' : '')} role="option" aria-selected={on} data-on={on} onMouseMove={onHover} onClick={onClick}><span className="f-art">{art}</span><div><b>{name}</b>{note && <small>{note}</small>}</div>{r.type === 'hit' && r.kind === 'app' && r.source !== 'shortcut' && <AddApp name={r.name} path={r.path} have={have} />}<em>{tag}</em></div>;
}
/** Puts a program that was found on the home page. */
function AddApp({ name, path, have }) {
  const { run } = useNexus();
  return <button className={'add-app' + (have ? ' have' : '')} tabIndex={-1} disabled={have} aria-label={have ? `${name} is in Nexus` : `Add ${name} to Nexus`} title={have ? 'Already in Nexus' : 'Add to Nexus'} onClick={(e) => { e.stopPropagation(); run(() => call('saveApp', { name: name.replace(/\.(exe|lnk|url|appref-ms)$/i, ''), target: path })); }}>{have ? <Check size={15} /> : <Plus size={16} />}</button>;
}

/** The picture of an installed program, asked for when it comes into view. */
const seen = new Map();
export function Program({ path, name, size }) {
  const ref = useRef(), [icon, set] = useState(seen.get(path));
  useEffect(() => { if (seen.has(path)) { set(seen.get(path)); return; } const o = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; o.disconnect(); call('programIcon', path).then((i) => { seen.set(path, i); set(i); }, () => {}); }, { rootMargin: '160px' }); o.observe(ref.current); return () => o.disconnect(); }, [path]);
  return <span ref={ref} className="prog"><AppArt app={{ name, icon }} size={size} /></span>;
}

function Launcher() {
  const { state } = useNexus(), [q, setQ] = useState(''), [at, setAt] = useState(0), box = useRef(), input = useRef(), list = useFinds(q), [act, sure, calm] = useAct();
  const idle = useMemo(() => [...state.apps].sort((a, b) => b.last - a.last).slice(0, 7), [state.apps]);
  useEffect(() => { input.current.focus(); }, []); useEffect(() => { setAt(0); calm(); }, [q]);
  useEffect(() => { box.current?.querySelector('[data-on=true]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const key = (e) => {
    if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); setAt((a) => Math.min(a + 1, list.length - 1)); } if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)); }
    if (e.key === 'Enter' && list.length) { e.preventDefault(); act(e.ctrlKey ? { type: 'web' } : list[Math.min(at, list.length - 1)], q); }
  };
  return (
    <div className="launcher" role="dialog" aria-label="Launcher" onKeyDown={key}>
      <label className="l-bar"><span className="atom-on"><Logo size={34} /></span><input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Open, find, calculate, or do anything" aria-label="Launcher" spellCheck={false} autoComplete="off" />{q ? <button className="icon-btn" aria-label="Clear" onClick={() => { setQ(''); input.current.focus(); }}><X size={17} /></button> : <kbd>Esc</kbd>}</label>
      {q.trim() ? <div className="l-list" role="listbox" ref={box}>{list.map((r, i) => <Found key={i + (r.path || r.name || r.type)} r={r} q={q} on={i === at} sure={sure} onHover={() => at !== i && setAt(i)} onClick={() => act(r, q)} />)}</div>
        : <div className="l-idle">{idle.length > 0 && <div className="l-apps">{idle.map((a) => <button key={a.id} title={a.name} style={{ '--c': a.color || 'var(--accent)' }} onClick={() => call('openFound', { source: 'shortcut', id: a.id })}><AppArt app={a} size={46} /><span>{a.name}</span></button>)}</div>}
          <div className="l-tips">{['18% of 240', '6 ft in cm', 'timer 10 min tea', 'left half', 'mute', ...(state.spaces[1] ? [state.spaces[1].name.toLowerCase() + ' space'] : [])].map((t) => <button key={t} onClick={() => { setQ(t); input.current.focus(); }}>{t}</button>)}</div></div>}
    </div>
  );
}

const NEXT = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
/** Moves to the nearest button in the direction of an arrow key. */
function stepTo(root, from, [dx, dy]) {
  const mid = (el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, [x, y] = mid(from); let best, low = Infinity;
  for (const el of root.querySelectorAll('button:not([tabindex="-1"])')) { if (el === from || !el.offsetParent) continue; const [a, b] = mid(el), on = (a - x) * dx + (b - y) * dy, off = Math.abs((a - x) * dy) + Math.abs((b - y) * dx); if (on < 6) continue; const cost = on + off * 2.4; if (cost < low) { low = cost; best = el; } }
  best?.focus(); best?.scrollIntoView({ block: 'nearest' });
}
const ROOMS = [['files', FilesIcon, 'Files'], ['gallery', ImageIcon, 'Pictures'], ['docs', FileText, 'Documents'], ['settings', Settings2, 'Settings']];
const isProgram = (r) => r.kind === 'app' || /\.(exe|lnk|url|appref-ms)$/i.test(r.name);

function Start() {
  const { state, run } = useNexus(), [q, setQ] = useState(''), [programs, set] = useState(null), [recent, setRecent] = useState(null), [at, setAt] = useState(0), [sure, setSure] = useState(''), root = useRef(), input = useRef(), rail = useRef(), now = useClock(), found = useFinds(q), [act, sureCmd] = useAct();
  const load = () => call('recentApps').then(setRecent, () => setRecent([]));
  useEffect(() => { input.current.focus(); load(); const read = () => call('programs').then(set, () => set([])); read(); call('refreshPrograms'); return nx.on('programs', read); }, []); useEffect(() => { setAt(0); }, [q]);
  const letters = useMemo(() => { const m = new Map(); for (const p of programs || []) { const k = /\p{L}/u.test(p.name[0]) ? p.name[0].toUpperCase() : '#'; m.has(k) ? m.get(k).push(p) : m.set(k, [p]); } return [...m].sort(([a], [b]) => (a === '#') - (b === '#') || a.localeCompare(b)); }, [programs]);
  const groups = [['Pinned', spaceApps(state)], ...state.tabs.filter((t) => t.type === 'board' && !t.hidden).map((t) => [t.name, state.apps.filter((a) => a.page === t.id)])].filter(([, l]) => l.length), lately = state.recents.filter((r) => !isProgram(r)).slice(0, 6);
  const t = timeParts(now, state.settings.clock24), power = [['lock', Lock, 'Lock'], ['sleep', Moon, 'Sleep'], ['signout', LogOut, 'Sign out'], ['restart', RotateCcw, 'Restart'], ['off', Power, 'Shut down']];
  const press = (k) => { if (['signout', 'restart', 'off'].includes(k) && sure !== k) { setSure(k); setTimeout(() => setSure(''), 3500); return; } run(async () => { await close(); await call('power', k); }); };
  const nexus = (page = 'home') => run(() => call('openPage', { page })), forget = (k) => run(async () => { await call('forgetApp', k); await load(); });
  const key = (e) => {
    if (!q.trim()) {
      if (e.key === 'Enter' && e.target === input.current) { e.preventDefault(); return nexus(); }
      if (NEXT[e.key] && (e.target !== input.current || e.key === 'ArrowDown')) { e.preventDefault(); if (e.target === input.current) root.current.querySelector('.st-core').focus(); else if (e.target.closest('button')) stepTo(root.current, e.target.closest('button'), NEXT[e.key]); return; }
      if (e.key === 'Delete' && e.target.dataset.app) forget(e.target.dataset.app);
      if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.altKey && !e.metaKey) input.current.focus(); // typing searches, wherever the keyboard is
      return;
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(a + 1, found.length - 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)); } if (e.key === 'Enter' && found.length) { e.preventDefault(); act(found[at], q); }
  };
  // The light takes the color of what is pointed at, and Nexus leans toward the mouse.
  const warm = (e) => { const c = e.target.closest?.('[data-c]')?.dataset.c; root.current.style.setProperty('--hot', c || 'var(--c4)'); };
  const lean = (e) => { const b = e.currentTarget, r = b.getBoundingClientRect(); b.style.setProperty('--x', ((e.clientX - r.x) / r.width - .5).toFixed(3)); b.style.setProperty('--y', ((e.clientY - r.y) / r.height - .5).toFixed(3)); };
  let n = 0; const mine = new Set(state.apps.map((a) => a.target.toLowerCase()));
  return (
    <div className="start-menu" role="dialog" aria-label="Start" ref={root} onKeyDown={key} onMouseOver={warm} onFocus={warm} data-out="">
      <i className="o-light" aria-hidden><b /><b /><b /></i>
      <header data-out=""><div><time>{t.h}<i>:</i>{t.m}<small>{t.ap}</small></time><p>{longDate(now)}</p></div>
        <label className="l-bar"><Search size={20} aria-hidden /><input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find programs, files and settings" aria-label="Search from Start" spellCheck={false} /></label>
        <div className="st-power">{power.map(([k, I, l]) => <button key={k} className={sure === k ? 'sure' : ''} aria-label={l} title={l} onClick={() => press(k)}><I size={19} strokeWidth={1.8} /><b>{sure === k ? 'Click again' : l}</b></button>)}</div></header>
      {q.trim() ? <div className="st-found l-list" role="listbox">{found.map((r, i) => <Found key={i + (r.path || r.name || r.type)} r={r} q={q} on={i === at} sure={sureCmd} onHover={() => at !== i && setAt(i)} onClick={() => act(r, q)} />)}</div>
        : <div className="st-body" data-out="">
          <div className="st-nexus">
            <button className="st-core" aria-label="Open Nexus" onClick={() => nexus()} onMouseMove={lean} onMouseLeave={(e) => { e.currentTarget.style.setProperty('--x', 0); e.currentTarget.style.setProperty('--y', 0); }}>
              <span className="st-atom" aria-hidden><i /><i /><i /><Logo size={200} /></span><span className="st-word"><strong>Nexus</strong><small>Open your dashboard</small></span></button>
            <div className="st-rooms">{ROOMS.map(([p, I, l]) => <button key={p} onClick={() => nexus(p)}><I size={20} strokeWidth={1.8} /><b>{l}</b></button>)}</div>
          </div>
          <div className="st-pins" data-out="">
            <section className="st-now"><h2>Recent apps{recent?.length > 0 && <button className="st-clear" onClick={() => forget()}>Clear</button>}</h2>
              {recent?.length > 0 && <div className="st-tiles" style={{ '--n': { 5: 5, 6: 3 }[recent.length] || 4 }}>{recent.slice(0, 8).map((a, i) => { const src = a.icon || a.auto; return <div key={a.key} className="st-tile" data-c={a.color || 'var(--accent)'} style={{ '--c': a.color || 'var(--accent)', '--i': i }}>
                <button data-app={a.key} title={a.name} onClick={() => run(() => call('openRecent', a.key))}>{src && <img className="st-haze" src={iconUrl(src)} alt="" />}<AppArt app={a} size={56} /><span><b>{a.name}</b><small>{a.open ? <><i />Open now</> : ago(a.at)}</small></span></button>
                <button className="st-x" tabIndex={-1} aria-label={`Take ${a.name} off this list`} title="Take off this list" onClick={() => forget(a.key)}><X size={14} /></button></div>; })}</div>}
              {recent && !recent.length && <p className="none">Programs you use show up here, also the ones you open outside Nexus.</p>}</section>
            {groups.map(([name, l]) => <section key={name}><h2>{name}</h2><div className="st-grid">{l.map((a) => <button key={a.id} className="st-app" data-c={a.color || 'var(--accent)'} style={{ '--c': a.color || 'var(--accent)', '--i': n++ }} title={a.name} onClick={() => call('openFound', { source: 'shortcut', id: a.id })}><AppArt app={a} size={62} /><span>{a.name}</span></button>)}</div></section>)}
            {!groups.length && <p className="none">Icons you add to Nexus show up here.</p>}
            {lately.length > 0 && <section><h2>Opened lately</h2><div className="st-recent">{lately.map((r) => <button key={r.rel || r.path} title={r.name} onClick={() => run(async () => call('openFound', { path: r.path || await call('realPath', r.rel), kind: r.kind, name: r.name }))}>{r.rel && ['image', 'video'].includes(r.kind) ? <img className="st-pic" src={thumb(r)} alt="" /> : <span className="kind"><KindIcon kind={r.kind} /></span>}<div><b>{r.kind === 'doc' ? docTitle(r.name) : r.name}</b><small>{ago(r.at)}</small></div></button>)}</div></section>}</div>
          <aside className="st-all"><h2>All programs{programs && <span className="count">{programs.length}</span>}</h2><div className="st-az"><div className="st-list" ref={rail}>{letters.map(([k, l]) => <section key={k} data-l={k}><h3>{k}</h3>{l.map((p) => <div key={p.path} className="st-prog"><button onClick={() => call('openFound', { path: p.path, kind: 'app', name: p.name })}><Program path={p.path} name={p.name} size={34} /><b>{p.name}</b></button><AddApp name={p.name} path={p.path} have={mine.has(p.path.toLowerCase())} /></div>)}</section>)}{programs && !programs.length && <p className="none">Nexus is still reading your programs.</p>}</div>
            {letters.length > 5 && <nav aria-label="Letters">{letters.map(([k]) => <button key={k} tabIndex={-1} aria-label={`Programs with ${k}`} onClick={() => rail.current.querySelector(`[data-l="${k}"]`)?.scrollIntoView({ behavior: 'smooth' })}>{k}</button>)}</nav>}</div></aside>
        </div>}
    </div>
  );
}

// ───────────── windows, standing in an orbit. The one in front is the one that is chosen.
const LAYOUTS = [[[0, 0, 1, 1]], [[0, 0, .5, 1], [.5, 0, .5, 1]], [[0, 0, 2 / 3, 1], [2 / 3, 0, 1 / 3, 1]], [[0, 0, 1 / 3, 1], [1 / 3, 0, 1 / 3, 1], [2 / 3, 0, 1 / 3, 1]], [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]]];
const kept = new Map(); // the last picture of a window, for when it is minimized
function Switcher({ now }) {
  const { run, state } = useNexus(), [list, setList] = useState(now.list || []), [at, set] = useState(now.index || 0), [, draw] = useState(0), [screens, setScreens] = useState([]), [drag, setDrag] = useState(null), atRef = useRef(at), dragRef = useRef(null); atRef.current = at;
  const n = list.length, aim = (i) => { set(i); call('overAt', i); };
  useEffect(() => { let live = true, t; const f = async () => { const s = await call('shots').catch(() => ({})); if (!live) return; for (const [k, v] of Object.entries(s)) kept.set(k, v); draw((x) => x + 1); t = setTimeout(f, 1300); }; f(); call('screens').then(setScreens); const off = nx.on('overAt', set); return () => { live = false; clearTimeout(t); off(); }; }, []);
  const refresh = async () => { const l = await call('windowList'); if (!l.length) return close(); setList((was) => was.map((w) => l.find((x) => x.id === w.id)).filter(Boolean)); };
  const go = (w) => call('switchTo', w.id), shut = (w) => run(async () => { await call('windowDo', w.id, 'close'); setTimeout(refresh, 600); });
  const step = (d) => n && aim((atRef.current + d + n) % n);
  useEffect(() => { if (at >= n && n) aim(n - 1); }, [n]);
  useEffect(() => { const key = (e) => { if (['ArrowRight', 'ArrowDown'].includes(e.key) || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); step(1); } if (['ArrowLeft', 'ArrowUp'].includes(e.key) || (e.key === 'Tab' && e.shiftKey)) { e.preventDefault(); step(-1); } if (e.key === 'Enter' && list[atRef.current]) go(list[atRef.current]); if (e.key === 'Delete' && list[atRef.current] && !list[atRef.current].nexus) shut(list[atRef.current]); }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); }, [list]);
  const wheel = useRef(0), put = (w, s, z) => run(async () => { await call('placeWindow', w.id, s, { x: z[0], y: z[1], w: z[2], h: z[3] }); setTimeout(refresh, 500); });
  const grab = (e, w, i) => {
    if (e.button !== 0 || w.nexus) return; const from = [e.clientX, e.clientY]; let on = false;
    const move = (m) => { if (!on && Math.hypot(m.clientX - from[0], m.clientY - from[1]) < 7) return; on = true; const z = document.elementsFromPoint(m.clientX, m.clientY).find((x) => x.dataset?.zone); dragRef.current = { w, x: m.clientX, y: m.clientY, zone: z?.dataset.zone || '' }; setDrag(dragRef.current); };
    const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('blur', end); const d = dragRef.current; dragRef.current = null; setDrag(null); if (on) { const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 0); if (d?.zone) { const [s, l, k] = d.zone.split(':'); put(w, s, LAYOUTS[l][k]); } } };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('blur', end);
  };
  const W = Math.min(innerWidth * .4, 720), cur = list[at];
  const seat = (i) => { let d = i - at; if (d > n / 2) d -= n; if (d < -n / 2) d += n; const a = n > 1 ? d * Math.min(Math.PI / 3.4, 2 * Math.PI / n) : 0, z = Math.cos(a), s = d === 0 ? 1 : .34 + .3 * (z + 1) / 2; return { transform: `translate(-50%, -50%) translate(${Math.sin(a) * innerWidth * .37}px, ${(1 - z) * -innerHeight * .13}px) scale(${s})`, zIndex: Math.round(z * 50) + 60 - Math.abs(d), opacity: z < -.75 && n > 7 ? 0 : 1, filter: d === 0 ? 'none' : `brightness(${(.36 + .4 * (z + 1) / 2).toFixed(2)})`, '--c': list[i].color || 'var(--accent)' }; };
  return (
    <div className="switcher" role="dialog" aria-label="Windows" onWheel={(e) => { if (Date.now() - wheel.current > 110) { wheel.current = Date.now(); step(e.deltaY > 0 ? 1 : -1); } }}>
      <i className="o-light" aria-hidden><b /><b /><b /></i><div className="sw-out" data-out="" />
      {!n && <p className="none">No windows are open.</p>}
      <div className="sw-ring" style={{ '--w': W + 'px' }}>
        <svg viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden><ellipse cx="100" cy="30" rx="99" ry="29" vectorEffect="non-scaling-stroke" /></svg>
        {list.map((w, i) => { const pic = kept.get(w.id); return <div key={w.id} className={'sw-win' + (i === at ? ' on' : '') + (drag?.w.id === w.id ? ' away' : '')} style={seat(i)} onPointerDown={(e) => grab(e, w, i)} onClick={() => (i === at ? go(w) : aim(i))} aria-label={w.title}>
          <div className="sw-pic">{w.nexus ? <span className="sw-nexus atom-on"><Logo size={120} /></span> : pic ? <img src={pic} alt="" draggable={false} /> : <WinIcon w={w} size={84} />}{w.min && <em>Minimized</em>}</div>
          <footer>{w.nexus ? <Logo size={26} /> : <WinIcon w={w} size={26} />}<b>{w.title}</b>{!w.nexus && <><button className="icon-btn" aria-label={`Minimize ${w.title}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); run(async () => { await call('windowDo', w.id, 'minimize'); refresh(); }); }}><Minus size={16} /></button><button className="icon-btn" aria-label={`Close ${w.title}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); shut(w); }}><X size={16} /></button></>}</footer></div>; })}
      </div>
      {n > 0 && <div className={'sw-zones' + (drag ? ' ready' : '')}>{screens.map((s) => <section key={s.id}>{screens.length > 1 && <h3>{s.name}{s.main ? ', main' : ''}</h3>}<div>{LAYOUTS.map((l, li) => <div key={li} className="sw-lay" style={{ aspectRatio: `${s.w} / ${s.h}` }}>{l.map((z, k) => { const key = `${s.id}:${li}:${k}`; return <button key={k} data-zone={key} aria-label={`Place on ${s.name}, layout ${li + 1}, part ${k + 1}`} className={drag?.zone === key ? 'aim' : ''} style={{ left: z[0] * 100 + '%', top: z[1] * 100 + '%', width: z[2] * 100 + '%', height: z[3] * 100 + '%' }} onClick={() => cur && !cur.nexus && put(cur, s.id, z)} />; })}</div>)}</div></section>)}</div>}
      {n > 0 && <p className="sw-hint">{drag ? 'Let go over a place on a screen' : 'Click the window in front or press Enter to go to it. Drag one onto a layout to place it.'}</p>}
      {drag && <div className="sw-ghost" style={{ left: drag.x, top: drag.y }}>{kept.get(drag.w.id) ? <img src={kept.get(drag.w.id)} alt="" /> : <WinIcon w={drag.w} size={50} />}</div>}
    </div>
  );
}
const WinIcon = ({ w, size }) => (w.icon ? <img className="win-icon" src={iconUrl(w.icon)} alt="" width={size} height={size} draggable={false} /> : <AppWindow size={size * .8} strokeWidth={1.4} />);

// ───────────── what was copied
const CLIP = { text: [Type, 'Text'], link: [Link2, 'Link'], color: [Palette, 'Color'], image: [ImageIcon, 'Picture'], files: [FilesIcon, 'Files'] };
function Clips() {
  const { run, state } = useNexus(), [list, set] = useState(null), [q, setQ] = useState(''), [kind, setKind] = useState('all'), [at, setAt] = useState(0), input = useRef(), row = useRef();
  useEffect(() => { const f = () => call('clips').then(set); f(); input.current.focus(); return nx.on('clips', f); }, []);
  const text = (c) => (c.files ? c.files.join(' ') : c.text || ''), shown = (list || []).filter((c) => (kind === 'all' || (kind === 'pin' ? c.pin : c.kind === kind)) && (!q.trim() || text(c).toLowerCase().includes(q.trim().toLowerCase()))).sort((a, b) => !!b.pin - !!a.pin);
  useEffect(() => { setAt(0); }, [q, kind]); useEffect(() => { row.current?.children[at]?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }, [at]);
  const take = (c, paste = true) => run(() => call('clipTake', c.id, paste)), have = new Set((list || []).map((c) => c.kind));
  const key = (e) => { const c = shown[at]; if (e.key === 'ArrowRight') { if (q && e.target.selectionStart < q.length) return; e.preventDefault(); setAt((a) => Math.min(a + 1, shown.length - 1)); } if (e.key === 'ArrowLeft') { if (q && at === 0) return; e.preventDefault(); setAt((a) => Math.max(a - 1, 0)); } if (e.key === 'Enter' && c) { e.preventDefault(); take(c, !e.ctrlKey); } if (e.key === 'Delete' && c && !q) { e.preventDefault(); run(() => call('clipRemove', c.id)); } };
  return (
    <div className="clips" role="dialog" aria-label="Clipboard" onKeyDown={key}>
      <header><h2><ClipboardList size={19} />Clipboard</h2><label className="search-bar small"><Search size={15} aria-hidden /><input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find something you copied" aria-label="Find something you copied" spellCheck={false} /></label>
        <div className="chips">{[['all', 'All'], ['pin', 'Pinned'], ...Object.entries(CLIP).filter(([k]) => have.has(k)).map(([k, v]) => [k, v[1]])].map(([k, t]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{t}</button>)}</div><span className="grow" /><button className="pillb" onClick={() => run(() => call('clipClear'))}><Trash2 size={14} />Clear all but pinned</button></header>
      {!shown.length ? <p className="none">{!state.settings.clips ? 'Keeping what you copy is turned off in Settings, under General.' : list?.length ? 'Nothing like that was copied.' : 'What you copy from now on waits here. Passwords from a password manager are left out.'}</p>
        : <div className="c-row" ref={row} onWheel={(e) => { row.current.scrollLeft += e.deltaY; }}>{shown.map((c, i) => { const [I, t] = CLIP[c.kind]; return (
          <article key={c.id} className={'c-card k-' + c.kind + (i === at ? ' on' : '')} style={{ '--i': Math.min(i, 12), ...(c.kind === 'color' && { '--c': c.text.trim() }) }} onMouseEnter={() => setAt(i)}>
            <button className="c-in" aria-label={`Paste ${c.files ? c.files.length + ' files' : c.kind === 'image' ? 'picture' : c.text.slice(0, 60)}`} onClick={() => take(c)}>{c.kind === 'image' ? <img src={`nexus://clip/${c.id}-s.png`} alt="" draggable={false} /> : c.files ? <ul>{c.files.slice(0, 5).map((f) => <li key={f}><FilesIcon size={14} />{f.split(/[\\/]/).pop()}</li>)}{c.files.length > 5 && <li>and {c.files.length - 5} more</li>}</ul> : c.kind === 'color' ? <i className="c-color" /> : <p>{c.text}</p>}</button>
            <footer><span><I size={13} />{c.kind === 'color' ? c.text.trim() : c.kind === 'image' ? `${c.w} × ${c.h}` : t}</span><small>{ago(c.at)}</small><button className="icon-btn" aria-label={c.pin ? 'Unpin' : 'Pin'} title={c.pin ? 'Unpin' : 'Keep it'} aria-pressed={!!c.pin} onClick={() => run(() => call('clipPin', c.id))}>{c.pin ? <PinOff size={14} /> : <Pin size={14} />}</button><button className="icon-btn" aria-label="Only copy" title="Copy without pasting" onClick={() => take(c, false)}><Copy size={14} /></button><button className="icon-btn" aria-label="Remove" title="Remove" onClick={() => run(() => call('clipRemove', c.id))}><X size={14} /></button></footer>
          </article>); })}</div>}
    </div>
  );
}

// ───────────── notifications, what is playing, timers and the calendar
function Notices() {
  const { state, run, toast } = useNexus(), [n, set] = useState(null), [m, again] = usePlaying(true), cover = useCover(m?.art), now = useClock(), t = timeParts(now, state.settings.clock24);
  const load = useCallback((ask) => call('notices', ask).then(set, (e) => set({ may: 'Error', error: e.message, list: [] })), []);
  useEffect(() => { load(true); const i = setInterval(() => load(false), 4000); return () => clearInterval(i); }, []);
  const drop = (id) => { set((x) => ({ ...x, list: id === 'all' ? [] : x.list.filter((y) => y.id !== id) })); run(() => call('clearNotice', id)); };
  const groups = useMemo(() => { const g = new Map(); for (const x of n?.list || []) { const k = x.app || 'Windows'; g.has(k) ? g.get(k).push(x) : g.set(k, [x]); } return [...g]; }, [n]);
  return (
    <aside className="notices" role="dialog" aria-label="Notifications" tabIndex={-1} ref={(e) => { if (e && !e.dataset.ok) { e.dataset.ok = 1; e.focus({ preventScroll: true }); } }}>
      <header><time>{t.h}<i>:</i>{t.m}<small>{t.ap}</small></time><p>{longDate(now)}</p></header>
      <div className="n-scroll">
        {m && <Playing m={m} again={again} colors={cover} onError={(e) => toast(e.message)} />}
        {state.timers.length > 0 && <section className="card n-timers">{state.timers.map((x) => <TimerRow key={x.id} t={x} />)}</section>}
        <div className="n-head"><h2>Notifications</h2>{n?.list.length > 0 && <button className="link" onClick={() => drop('all')}>Clear all</button>}</div>
        {!n ? <p className="none">Asking Windows…</p> : n.may !== 'Allowed' ? <div className="n-none"><BellOff size={28} strokeWidth={1.4} /><b>Windows is not sharing its notifications</b><p>{n.error || 'Allow desktop apps to read notifications in Windows settings, then open this again.'}</p><div className="row"><button className="pillb" onClick={() => run(async () => { await close(false); await call('noticeSettings'); })}><Settings2 size={14} />Open that setting</button><button className="pillb" onClick={() => run(async () => { await close(false); await call('panel', 'notifications'); })}>Windows notifications</button></div></div>
          : !groups.length ? <div className="n-none"><Bell size={28} strokeWidth={1.4} /><b>All caught up</b></div>
            : groups.map(([app, l]) => <section key={app} className="n-app"><h3>{l[0].logo ? <img src={iconUrl(l[0].logo)} alt="" /> : <Bell size={15} />}{app}</h3>{l.map((x) => <article key={x.id}><button onClick={() => run(async () => { if (x.aumid) await call('openNotice', x.aumid); call('clearNotice', x.id).catch(() => {}); })}><b>{x.text[0] || app}</b>{x.text.length > 1 && <p>{x.text.slice(1).join('\n')}</p>}<small>{ago(x.at)}</small></button><button className="icon-btn" aria-label={`Clear ${x.text[0] || app}`} onClick={() => drop(x.id)}><X size={14} /></button></article>)}</section>)}
        <Calendar />
      </div>
      <footer><button className="pillb" onClick={() => run(async () => { await close(false); await call('panel', 'focus'); })}><Moon size={14} />Do not disturb</button><button className="pillb" onClick={() => run(async () => { await close(false); await call('panel', 'quick'); })}><Settings2 size={14} />Quick settings</button></footer>
    </aside>
  );
}
