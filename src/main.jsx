import '@fontsource-variable/sora';
import '@fontsource-variable/figtree';
import '@fontsource-variable/lora';
import '@fontsource-variable/jetbrains-mono';
import './style.css';
import './look.css';
import './home.css';
import './files.css';
import './deck.css';
import './over.css';
import '@fontsource-variable/quicksand';
import '@fontsource-variable/cormorant-garamond';
import '@fontsource-variable/exo-2';
import '@fontsource/marcellus';
import '@fontsource/nixie-one';
import '@fontsource-variable/cinzel';
import './themes.css';
import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LayoutGrid, ChevronsLeft, ChevronsRight, ExternalLink, Maximize, Minimize, Minus, PanelLeftClose, Plus, Search as SearchIcon, Settings as Cog, Snowflake, X } from 'lucide-react';
import { applyLook } from './theme.js';
import { Backdrop } from './Backdrop.jsx';
import { LightNav, TabArt, TabEditor, tabName, useTabMenu } from './Tabs.jsx';
import { PowerRow, Tubes, useSystem, useWindows } from './Live.jsx';
import { useAppMenu } from './Apps.jsx';
import { setThumbs, AppArt, Ctx, Logo, call, nx, timeParts, useClock, useNexus } from './lib.jsx';
import { Confirm } from './ui.jsx';
import { Search } from './Search.jsx';
import Home from './Home.jsx';
import Apps, { AppEditor } from './Apps.jsx';
import Files, { Computer } from './Files.jsx';
import Gallery, { Viewer } from './Gallery.jsx';
import Docs from './Docs.jsx';
import Settings from './Settings.jsx';
import Sidebar from './Sidebar.jsx';
import Freeze from './Freeze.jsx';
import { SyncDialog } from './Sync.jsx';
import { SendDialog } from './Send.jsx';
import Over from './Over.jsx';
import Sizes from './Sizes.jsx';
import { Peek } from './Peek.jsx';
import { SpaceBar } from './Spaces.jsx';
import { WidgetPicker, useWide } from './Widgets.jsx';
import { useCover, usePlaying } from './Playing.jsx';
import { stage } from './Backdrop.jsx';
import { colorsFrom, readColors } from './palette.js';

const PAGES = { home: Home, apps: Apps, board: Apps, files: Files, pc: Computer, gallery: Gallery, docs: Docs, settings: Settings, sizes: Sizes };

const Item = ({ id, icon: I, label, onClick, cls = '', on }) => <button className={'rail-item ' + cls + (on ? ' on' : '')} data-tab={id} data-tip={label} aria-current={on ? 'page' : undefined} aria-label={label} onClick={onClick}><span><I size={21} strokeWidth={1.7} /></span><b>{label}</b></button>;

function Rail({ active, go, act }) {
  const { state, openTab, editTab, launch, run } = useNexus(), s = state.settings;
  const sys = useSystem(s.sidebarPulse), [open] = useWindows(s.railApps), [appMenu, menu2] = useAppMenu();
  const apps = s.railApps ? [...state.apps].filter((a) => !a.page).sort((a, b) => b.launches - a.launches).slice(0, 12) : [];
  const [openMenu, menu] = useTabMenu();
  return (
    <>
      <LightNav className={'rail' + (s.railWide ? ' wide' : '')} tips={!s.railWide} active={active} aria-label="Main">
        <button className="rail-logo" aria-label="Nexus" onClick={() => go({ page: 'home' })}><span><Logo size={42} /></span><b>Nexus</b></button>
        <div className="rail-tabs" data-scroll>
          {state.tabs.filter((t) => !t.hidden).map((t) => <button key={t.id} className={'rail-item' + (active === t.id ? ' on' : '')} data-tab={t.id} data-tip={tabName(t)} aria-current={active === t.id ? 'page' : undefined} aria-label={tabName(t)} onClick={() => openTab(t)} onContextMenu={(e) => openMenu(e, t)}><span><TabArt tab={t} /></span><b>{tabName(t)}</b>{(t.type === 'link' || t.type === 'program') && <ExternalLink className="ext" size={11} aria-hidden />}</button>)}
          <Item id="+" icon={Plus} label="Add a tab" cls="plus" onClick={() => editTab({})} />
          {apps.length > 0 && <div className="rail-apps">{apps.map((a) => <button key={a.id} className={'rail-item app' + (open?.some((w) => w.app === a.id) ? ' live' : '')} data-tab={'app-' + a.id} data-tip={a.name} aria-label={`Open ${a.name}`} style={{ '--c': a.color || 'var(--accent)' }} onClick={() => launch(a)} onContextMenu={(e) => appMenu(e, a)}><span><AppArt app={a} size={34} /></span><b>{a.name}</b></button>)}</div>}
        </div>
        {s.sidebarPulse && <Tubes sys={sys} />}
        <div className="rail-end"><Item id="wide" icon={s.railWide ? ChevronsLeft : ChevronsRight} label={s.railWide ? 'Make narrow' : 'Make wide'} onClick={() => run(() => call('settings', { railWide: !s.railWide }))} /><Item id="freeze" icon={Snowflake} label="Freeze screen" cls="ice" onClick={() => act('freeze')} /><Item id="shrink" icon={PanelLeftClose} label="Shrink to sidebar" onClick={() => act('sidebar')} /><Item id="settings" on={active === 'settings'} icon={Cog} label="Settings" onClick={() => go({ page: 'settings' })} /></div>
      </LightNav>
      {menu}{menu2}
    </>
  );
}

function TopBar({ route, full, act, onSearch, h24 }) {
  const t = timeParts(useClock(), h24), wide = useWide(), orbit = useNexus().state.settings.home.layout === 'orbit', [pick, setPick] = useState(false);
  return (
    <div className="topbar">
      {route.page === 'home' && <SpaceBar />}{pick && <WidgetPicker onClose={() => setPick(false)} />}
      {route.page !== 'home' && <><time>{t.h}:{t.m} {t.ap}</time><button className="top-search" onClick={onSearch}><SearchIcon size={15} />Search<kbd>Ctrl K</kbd></button></>}
      <span className="grow" />
      {route.page === 'home' && orbit && <PowerRow bar />}
      {route.page === 'home' && orbit && <button className="w-open" onClick={() => setPick(true)} title={wide ? 'Add, remove and arrange widgets' : 'Add and remove widgets'}><LayoutGrid size={15} />Widgets</button>}
      <button aria-label="Minimize" title="Minimize" onClick={() => act('minimize')}><Minus size={16} /></button>
      <button aria-label={full ? 'Leave fullscreen' : 'Fullscreen'} title={full ? 'Leave fullscreen' : 'Fullscreen'} onClick={() => act('toggleFull')}>{full ? <Minimize size={15} /> : <Maximize size={15} />}</button>
      <button aria-label="Close Nexus" title="Close Nexus" className="x" onClick={() => act('quit')}><X size={17} /></button>
    </div>
  );
}

function Main() {
  const [state, setState] = useState(null);
  const [route, setRoute] = useState({ page: 'home' });
  const [full, setFull] = useState(true), [room, setRoom] = useState('');
  const [toastMsg, setToast] = useState(null);
  const [editing, setEditing] = useState(null);
  const [tabForm, setTabForm] = useState(null);
  const [ask, setAsk] = useState(null);
  const [syncing, setSyncing] = useState(null), [sending, setSending] = useState(null);
  const [palette, setPalette] = useState(false);
  const [media, setMedia] = useState(null), [peek, setPeek] = useState(null);
  const [arrive, setArrive] = useState(0);
  const shell = useRef(), searchRef = useRef(), tt = useRef(), routeRef = useRef(route), stateRef = useRef(state);
  const flushers = useRef(new Set()).current, openHere = useRef(), freshDoc = useRef();
  routeRef.current = route; stateRef.current = state;

  const toast = useCallback((text, bad) => { clearTimeout(tt.current); setToast({ text, bad }); tt.current = setTimeout(() => setToast(null), bad ? 6500 : 3200); }, []);
  const run = useCallback(async (fn) => { try { return await fn(); } catch (e) { toast(e.message, true); } }, []);
  const go = useCallback((r) => {
    if (r.openTab) { const t = stateRef.current.tabs.find((x) => x.id === r.openTab); if (t) openTab(t); return; }
    if (r.hit) return openHere.current(r.hit); if (r.fresh) return freshDoc.current();
    setMedia(null); setPeek(null); setPalette(false); setRoute(r); if (r.search) setTimeout(() => searchRef.current?.focus(), 80); if (r.add) setEditing({}); }, []);
  const openTab = useCallback((t) => run(async () => {
    if (t.type === 'page') return go({ page: t.id });
    if (t.type === 'board') return go({ page: 'board', tab: t.id });
    if (t.type !== 'folder') return call('openTab', t.id);
    let rel = await call('relOf', t.target);
    if (rel === null) { await call('syncFolders', [t.target]); rel = await call('relOf', t.target); } // a folder tab brings its folder into This PC
    go({ page: rel.startsWith('@') ? 'pc' : 'files', rel, tab: t.id });
  }), []);
  const confirm = useCallback((a) => (a.trash && !stateRef.current.settings.confirmDelete ? a.onDone() : setAsk(a)), []);
  const act = useCallback((name) => run(async () => { if (name === 'sidebar') { document.body.classList.add('leaving'); await new Promise((r) => setTimeout(r, 220)); } try { await call(name); } finally { setTimeout(() => document.body.classList.remove('leaving'), 300); } }), []);

  useEffect(() => {
    call('state').then((s) => { if (!s.tabs.find((t) => t.id === s.settings.startPage)?.hidden && PAGES[s.settings.startPage]) setRoute({ page: s.settings.startPage }); setState(s); }); call('info').then((i) => setFull(i.full)); call('barRoom').then(setRoom);
    const off = [nx.on('state', setState), nx.on('window', (w) => setFull(w.full)), nx.on('room', setRoom), nx.on('covered', (v) => { stage.covered = v; dispatchEvent(new Event('nexus-covered')); }), nx.on('ring', (t) => toast(`${t.label || 'Your timer'}: time is up.`)), nx.on('route', go), nx.on('shown', () => setArrive((n) => n + 1)), nx.on('flush', async () => { await Promise.all([...flushers].map((f) => f())); await call('flushed'); })];
    const key = (e) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'k' && !e.shiftKey) { e.preventDefault(); if (routeRef.current.page === 'home') searchRef.current?.focus(); else setPalette(true); }
      if (e.ctrlKey && e.key.toLowerCase() === 'n') { e.preventDefault(); newDoc(); }
      if (e.key === 'F11') { e.preventDefault(); call('toggleFull'); }
    };
    const stop = (e) => { e.preventDefault(); };
    addEventListener('keydown', key); addEventListener('dragover', stop); addEventListener('drop', stop);
    return () => { off.forEach((f) => f()); removeEventListener('keydown', key); removeEventListener('dragover', stop); removeEventListener('drop', stop); };
  }, []);
  const active = route.tab || route.page;
  const s0 = state?.settings, [playing, playAgain] = usePlaying(!!s0 && (s0.home.playing || s0.musicGlow)), cover = useCover(playing?.art), tint = s0?.musicGlow && playing?.playing && cover ? cover : null;
  useEffect(() => { stage.tint = tint; if (state) applyLook(state.settings, tint); }, [state?.settings, tint]);
  // The colors of a new background are read once and then remembered.
  useEffect(() => {
    if (!s0?.wallpaper || !s0.autoColor || s0.palette) return; const url = `nexus://icon/${s0.wallpaper}`, keep = (c) => c && call('settings', { palette: c.join() });
    if (!/\.(mp4|webm|m4v)$/i.test(url)) { colorsFrom(url).then(keep, () => {}); return; }
    const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.muted = true; v.src = url + '#t=1'; v.onloadeddata = () => { try { keep(readColors(v)); } catch {} v.src = ''; }; v.load();
  }, [s0?.wallpaper, s0?.autoColor, s0?.palette]);
  useEffect(() => { call('atPage', active); }, [active]);

  useEffect(() => { if (arrive) shell.current?.animate([{ opacity: 0, transform: 'translateX(-48px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' }); }, [arrive]);

  const newDoc = useCallback((where) => run(async () => go({ page: 'docs', doc: await call('newDoc', 'Untitled', undefined, undefined, typeof where === 'string' ? where : undefined) })), []);
  const launch = useCallback((a, fresh) => run(async () => { if ((await call('launch', a.id, fresh === true)) !== 'switched') toast(`Opening ${a.name}`); }), []);
  /** Open anything: library entries inside Nexus when it can show them, everything else in its own program. */
  const openEntry = useCallback((e) => run(async () => {
    if (e.rel === undefined || e.rel === null) return call('openExternalPath', e.path);
    const parent = e.rel.split('/').slice(0, -1).join('/');
    if (e.kind === 'folder' || e.dir) return go({ page: e.rel.startsWith('@') ? 'pc' : 'files', rel: e.rel });
    if (e.kind === 'image' && ['files', 'pc'].includes(routeRef.current.page)) {
      // Shown over the folder, so closing it leads straight back to the same spot.
      call('remember', e.rel, 'image'); const a = await call('album', parent), at = a.images.findIndex((x) => x.rel === e.rel);
      return setMedia(at < 0 ? { items: [e], at: 0 } : { items: a.images, at, numbered: a.numbered });
    }
    if (e.kind === 'image') { call('remember', e.rel, 'image'); return go({ page: 'gallery', album: parent, photo: e.rel, quiet: !stateRef.current.settings.files.autoplay }); }
    if (e.kind === 'doc' && !(e.rel.startsWith('@') && stateRef.current.settings.files.docsIn === 'windows')) return go({ page: 'docs', doc: e.rel });
    if ((e.kind === 'video' && /\.(mp4|webm|m4v)$/i.test(e.name)) || e.kind === 'audio') { call('remember', e.rel, e.kind); return setMedia({ items: [e], at: 0 }); }
    await call('openFile', e.rel);
  }), []);
  const openHit = useCallback((h) => run(async () => {
    if (h.source === 'shortcut') return call('launch', h.id);
    if (h.source === 'task') return go({ page: 'home' });
    const rel = await call('relOf', h.path);
    if (rel !== null) return openEntry({ rel, name: h.name, kind: h.kind });
    await call('openExternalPath', h.path);
  }), []);
  openHere.current = (h) => openEntry(h); freshDoc.current = () => newDoc();
  const ctx = useMemo(() => ({ state, playing, playAgain, cover, peek: setPeek, go, run, toast, launch, openEntry, openHit, newDoc, searchRef, flushers, editApp: setEditing, editTab: setTabForm, syncFolder: setSyncing, send: setSending, openTab, confirm }), [state, playing, cover]);
  if (!state) return null;
  setThumbs(state);
  const Page = PAGES[route.page];
  return (
    <Ctx.Provider value={ctx}>
      <Backdrop settings={state.settings} />
      <div className={'shell' + (room ? ` room-${room}` : '') + (room === 'left' && state.settings.sidebarNav ? ' no-rail' : '')} ref={shell}>
        <Rail active={active} go={go} act={act} />
        <main><TopBar route={route} full={full} act={act} h24={state.settings.clock24} onSearch={() => setPalette(true)} /><div className="view" key={route.page + (route.page === 'board' ? route.tab : '')}><Page route={route} /></div></main>
      </div>
      {palette && <div className="palette-wrap" onMouseDown={(e) => e.target === e.currentTarget && setPalette(false)}><Search autoFocus onDone={() => setPalette(false)} /></div>}
      {peek && <Peek {...peek} onClose={() => setPeek(null)} />}
      {media && <Viewer items={media.items} start={media.at} numbered={media.numbered} quiet={!state.settings.files.autoplay} onClose={() => setMedia(null)} />}
      {editing && <AppEditor app={editing} onClose={() => setEditing(null)} />}
      {tabForm && <TabEditor tab={tabForm} onClose={() => setTabForm(null)} />}
      {syncing && <SyncDialog rel={syncing} onClose={() => setSyncing(null)} />}
      {sending && <SendDialog rels={sending} onClose={() => setSending(null)} />}
      {ask && <Confirm {...ask} onClose={() => setAsk(null)} />}
      {toastMsg && <div className={'toast' + (toastMsg.bad ? ' bad' : '')} role="status">{toastMsg.text}</div>}
    </Ctx.Provider>
  );
}

const q = new URLSearchParams(location.search), view = q.get('view');
document.documentElement.dataset.view = view;
/** One mistake in drawing would otherwise leave the whole window empty. */
class Safe extends Component {
  state = { why: '' };
  static getDerivedStateFromError(e) { return { why: String(e?.message || e) }; }
  componentDidCatch(e) { call('pageFailed', view, String(e?.stack || e).slice(0, 600)).catch(() => {}); }
  render() { return this.state.why ? view === 'main' ? <div className="oops"><h1>Something went wrong here</h1><p>{this.state.why}</p><button onClick={() => call('pageFailed', view)}>Try again</button></div> : null : this.props.children; }
}
createRoot(document.getElementById('root')).render(<Safe>{view === 'sidebar' ? <Sidebar /> : view === 'over' ? <Over /> : view === 'freeze' ? <Freeze primary={q.has('primary')} /> : <Main />}</Safe>);
