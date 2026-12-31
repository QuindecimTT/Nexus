// The Deck: the home page as a full desk of live cards.
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Activity, ExternalLink, FolderOpen, ListPlus, Monitor, Plus, Settings2, Trash2 } from 'lucide-react';
import { AppArt, KindIcon, Logo, bytes, call, iconUrl, longDate, nx, timeParts, useClock, useNexus } from './lib.jsx';
import { useAppMenu } from './Apps.jsx';
import { stage } from './Backdrop.jsx';
import { Media, PowerRow, Spark, WindowActs, WindowArt, pct, useSystem, useWindows } from './Live.jsx';
import { Search } from './Search.jsx';
import { MenuAt, useDrop } from './ui.jsx';
import { Tray, TrayStart } from './Tray.jsx';
import { Machine, Nixie } from './Steam.jsx';
import { themeOf } from './theme.js';
import { PlayingCard } from './Playing.jsx';
import { Calendar, Recent, Spotlight, Tasks, Week, greeting } from './Home.jsx';

/** Rings of light around the atom. Each one fills with something about the computer. */
function Reactor({ sys, tasks, steam }) {
  const ref = useRef(), [box, setBox] = useState(null);
  useLayoutEffect(() => { if (!steam) return setBox(null); const el = ref.current, hero = el.closest('.hero'), f = () => { const a = el.getBoundingClientRect(), b = hero.getBoundingClientRect(); setBox({ W: b.width - 2, H: b.height - 2, x: a.left - b.left - 1 + a.width / 2, y: a.top - b.top - 1 + a.height / 2, r: a.width * .59 }); }; const o = new ResizeObserver(f); o.observe(hero); return () => o.disconnect(); }, [steam]);
  useLayoutEffect(() => {
    const el = ref.current, place = () => { const r = el.getBoundingClientRect(); stage.ring = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.height * .49 }; };
    const o = new ResizeObserver(place); o.observe(el); const home = el.closest('.deck'); home.addEventListener('scroll', place); const t = setTimeout(place, 420);
    return () => { o.disconnect(); clearTimeout(t); home.removeEventListener('scroll', place); stage.ring = null; };
  }, []);
  const rows = [['Processor', sys?.cpu, 1, pct(sys?.cpu)], ['Memory', sys?.mem, 4, pct(sys?.mem)], ['Disk Space', sys?.disk, 2, sys ? `${bytes(sys.diskFree)} free` : ''], ['Tasks', tasks[1] ? tasks[0] / tasks[1] : 0, 3, tasks[1] ? `${tasks[0]} of ${tasks[1]} done` : 'None yet']];
  return (
    <>{box && <Machine {...box} small />}<div className="reactor">
      <div className="reactor-art atom-on" ref={ref}>
        <svg viewBox="0 0 300 300" aria-hidden>{rows.map(([t, v, c], i) => { const r = 138 - i * 21, C = 2 * Math.PI * r; return <g key={t} style={{ '--c': `var(--c${c})` }}><circle cx="150" cy="150" r={r} className="track" /><circle cx="150" cy="150" r={r} className="fill" strokeDasharray={`${C * Math.max(.015, Math.min(1, v || 0))} ${C}`} transform="rotate(-90 150 150)" /></g>; })}</svg>
        <Logo size={74} />
      </div>
      <ul>{rows.map(([t, , c, text]) => <li key={t} style={{ '--c': `var(--c${c})` }}><i /><span>{t}</span><b>{text}</b></li>)}</ul>
    </div></>
  );
}

function Hero() {
  const { state, searchRef } = useNexus(), s = state.settings, now = useClock();
  const sys = useSystem(s.home.system), { h, m, s: sec, ap } = timeParts(now, s.clock24), steam = themeOf(s) === 'steamworks';
  return (
    <section className="card hero"><div className="streaks" aria-hidden><i /><i /><i /></div>
      <div className="hero-main">
        {s.home.greeting && <p className="greet">{greeting(now.getHours())}{s.name ? `, ${s.name}` : ''}{now.getHours() < 5 ? '?' : ''}</p>}
        <time className="clock">{steam ? <><Nixie text={String(h)} /><i>:</i><Nixie text={String(m)} /></> : <>{h}<i>:</i>{m}</>}{(ap || s.seconds) && <small>{s.seconds && <span>{sec}</span>}{ap}</small>}</time>
        <p className="date">{longDate(now)}</p>
        <Search inputRef={searchRef} />
      </div>
      {s.home.system && <Reactor steam={steam} sys={sys} tasks={[state.tasks.filter((t) => t.done).length, state.tasks.length]} />}
      {s.home.system && <div className="hero-spark" title="How busy the processor has been"><Spark values={sys?.past} w={800} h={54} /></div>}
    </section>
  );
}

function Launch({ open }) {
  const { state, launch, editApp, go } = useNexus();
  const [openMenu, menu] = useAppMenu(), [over, drop] = useDrop(([p]) => editApp({ target: p }));
  const apps = state.apps.filter((a) => !a.page), size = Math.round(58 * state.settings.home.iconSize);
  return (
    <section className={'card launch' + (over ? ' dropping' : '')} {...drop}>
      <header><h2>Launch</h2><button className="link" onClick={() => go({ page: 'apps' })}>All programs</button></header>
      <div className="launch-grid" style={{ '--s': size + 'px' }}>
        {apps.map((a) => <button key={a.id} className={'app' + (open?.some((w) => w.app === a.id) ? ' live' : '')} style={{ '--c': a.color || 'var(--accent)' }} title={a.name} onClick={() => launch(a)} onContextMenu={(e) => openMenu(e, a)}><AppArt app={a} size={size} /><span>{a.name}</span></button>)}
        <button className="app add" onClick={() => editApp({})} aria-label="Add an icon"><span className="art" style={{ width: size, height: size }}><Plus size={22} strokeWidth={1.5} /></span><span>Add</span></button>
      </div>{menu}
    </section>
  );
}

/** Every open window, across the home page, the way the taskbar has them. */
export function OpenBar({ open, act }) {
  const { openBar, tray } = useNexus().state.settings.home;
  const roll = (e) => { if (e.deltaY) e.currentTarget.scrollLeft += e.deltaY; };
  return (
    <section className="running open-bar" aria-label={openBar ? 'Open programs' : 'Taskbar'}>{tray && <TrayStart />}{openBar ? <><h2>Open programs{open?.length > 0 && <span className="count">{open.length}</span>}</h2>
      {open?.length ? <ul onWheel={roll}>{open.map((w) => <li key={w.id} className={w.min ? 'min' : ''} style={{ '--c': w.color || 'var(--accent)' }}><button className="go" title={w.title} onClick={() => act(w, 'activate')}><WindowArt win={w} /><span><b>{w.title}</b><small>{w.min ? 'Minimized' : w.name || 'Program'}</small></span></button><WindowActs win={w} act={act} /></li>)}</ul>
        : <p className="none">{open ? 'Nothing else is open right now.' : 'Looking for open programs…'}</p>}</> : <span className="grow" />}{tray && <Tray again={() => setTimeout(act.again, 500)} />}
    </section>
  );
}
/** The open windows, and what can be done with them. */
export function useOpen(on) {
  const { run } = useNexus(), [open, again] = useWindows(on);
  const act = (w, what) => run(async () => { await call('windowDo', w.id, what); setTimeout(again, 350); }); act.again = again;
  return [open, act];
}

function Desk() {
  const { run, toast, editApp, confirm } = useNexus();
  const [items, set] = useState(null), [menu, setMenu] = useState(null);
  useEffect(() => { const f = () => call('desktop').then(set, () => set([])); f(); return nx.on('desktop', f); }, []);
  const open = (d) => run(() => call('openExternalPath', d.path));
  const adopt = () => run(async () => { const n = await call('adoptDesktop'); toast(n ? `${n} ${n === 1 ? 'icon' : 'icons'} added to Launch.` : 'Every shortcut is already in Launch.'); });
  const bin = () => run(async () => { const b = await call('bin'); if (!b?.count) return toast('The Recycle Bin is empty.'); confirm({ title: 'Empty the Recycle Bin?', text: `${b.count.toLocaleString()} ${b.count === 1 ? 'item' : 'items'}, ${bytes(b.size)}. They cannot be brought back afterwards.`, ok: 'Empty it', onDone: () => run(async () => { await call('emptyBin'); toast('The Recycle Bin is empty.'); }) }); });
  const ctx = (e, d) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, items: [['Open', FolderOpen, () => open(d)], ['Add to Launch', Plus, () => editApp({ target: d.path, name: d.name.replace(/\.\w+$/, '') })], ['Show in Explorer', ExternalLink, () => run(() => call('reveal', d.path))]] }); };
  return (
    <section className="card desk"><header><h2>Your desktop</h2><div className="row tight">{items?.some((d) => d.kind === 'app') && <button className="link" title="Add every shortcut to Launch" onClick={adopt}><ListPlus size={15} />Add all</button>}<button className="icon-btn" aria-label="Open the Recycle Bin" title="Recycle Bin. Right-click to empty it" onClick={() => run(() => call('windowsTool', 'bin'))} onContextMenu={(e) => { e.preventDefault(); bin(); }}><Trash2 size={16} /></button><button className="icon-btn" aria-label="Open the desktop folder" title="Open the desktop folder" onClick={() => run(() => call('openDesktop'))}><ExternalLink size={15} /></button></div></header>
      {items?.length ? <div className="desk-grid">{items.map((d) => <button key={d.path} title={d.path} onClick={() => open(d)} onContextMenu={(e) => ctx(e, d)}><span>{d.icon ? <img src={iconUrl(d.icon)} alt="" draggable={false} /> : <KindIcon kind={d.kind} size={28} />}</span><b>{d.name}</b></button>)}</div> : <p className="none"><Monitor size={26} strokeWidth={1.4} />{items ? 'Your Windows desktop is empty.' : 'Looking…'}</p>}
      {menu && <MenuAt {...menu} onClose={() => setMenu(null)} />}
    </section>
  );
}

function Controls() {
  const { state, run, toast } = useNexus();
  const tool = (k) => () => run(() => call('windowsTool', k));
  return (
    <section className="card controls"><header><h2>Quick controls</h2></header>
      <Media sound={state.settings.home.playing} onError={(e) => toast(e.message, true)} /><PowerRow />
      <div className="tools"><button className="pillb" onClick={tool('taskmgr')}><Activity size={15} />Task Manager</button><button className="pillb" onClick={tool('settings')}><Settings2 size={15} />Windows settings</button></div>
    </section>
  );
}

function Note() {
  const { state, run, flushers } = useNexus();
  const [v, set] = useState(state.note || ''), latest = useRef(v), timer = useRef();
  const save = () => { if (!timer.current) return; clearTimeout(timer.current); timer.current = null; return run(() => call('note', latest.current)); };
  useEffect(() => { flushers.add(save); return () => { flushers.delete(save); save(); }; }, []);
  return <section className="card note"><header><h2>Note</h2></header><textarea value={v} aria-label="Note" placeholder="Jot something down. It saves by itself." spellCheck={state.settings.spellcheck} onChange={(e) => { set(e.target.value); latest.current = e.target.value; clearTimeout(timer.current); timer.current = setTimeout(save, 600); }} /></section>;
}

export default function Deck() {
  const { state } = useNexus(), h = state.settings.home, [open, act] = useOpen(h.launch || h.openBar);
  const rows = [
    ['top', [['hero', true, <Hero />], ['spot', h.spotlight, <Spotlight />], ['cal', h.calendar, <Calendar />]]],
    ['mid', [['launch', h.launch, <Launch open={open} />], ['playing', h.playing, <PlayingCard />], ['ctl', h.controls, <Controls />], ['tasks', h.tasks, <Tasks />]]],
    ['low', [['desk', h.desk, <Desk />], ['recent', h.recent, <Recent card />], ['note', h.note, <Note />], ['week', h.week, <Week />]]],
  ];
  return <div className="deck">{rows.map(([name, cards]) => { const on = cards.filter((c) => c[1]); return <Fragment key={name}>{on.length > 0 && <div className={'deck-row ' + name}>{on.map(([k, , el]) => <div key={k} className={'slot s-' + k}>{el}</div>)}</div>}{name === 'top' && (h.openBar || h.tray) && <OpenBar open={open} act={act} />}</Fragment>; })}</div>;
}
