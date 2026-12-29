import '@fontsource-variable/sora';
import '@fontsource-variable/figtree';
import '@fontsource-variable/lora';
import '@fontsource-variable/jetbrains-mono';
import './style.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AppWindow, FileText, Folder, House, Images, Maximize, Minimize, Minus, PanelLeftClose, Search as SearchIcon, Settings as Cog, Snowflake, X } from 'lucide-react';
import { Ctx, Logo, applyAccent, call, nx, timeParts, useClock } from './lib.jsx';
import { Confirm } from './ui.jsx';
import { Search } from './Search.jsx';
import Home from './Home.jsx';
import Apps, { AppEditor } from './Apps.jsx';
import Files from './Files.jsx';
import Gallery, { Viewer } from './Gallery.jsx';
import Docs from './Docs.jsx';
import Settings from './Settings.jsx';
import Sidebar from './Sidebar.jsx';
import Freeze from './Freeze.jsx';

const PAGES = { home: [House, 'Home', Home], apps: [AppWindow, 'Programs', Apps], files: [Folder, 'Files', Files], gallery: [Images, 'Gallery', Gallery], docs: [FileText, 'Documents', Docs], settings: [Cog, 'Settings', Settings] };

function Rail({ page, go, act }) {
  const Item = ({ icon: I, label, onClick, cls = '', on }) => <button className={'rail-item ' + cls} aria-current={on ? 'page' : undefined} aria-label={label} onClick={onClick}><I size={21} strokeWidth={1.65} /><span className="tip">{label}</span></button>;
  return (
    <nav className="rail" aria-label="Main">
      <button className="rail-logo" aria-label="Nexus" onClick={() => go({ page: 'home' })}><Logo size={34} /></button>
      <div>{['home', 'apps', 'files', 'gallery', 'docs'].map((k) => <Item key={k} icon={PAGES[k][0]} label={PAGES[k][1]} on={page === k} onClick={() => go({ page: k })} />)}</div>
      <div><Item icon={Snowflake} label="Freeze screen" cls="ice" onClick={() => act('freeze')} /><Item icon={PanelLeftClose} label="Shrink to sidebar" onClick={() => act('sidebar')} /><Item icon={Cog} label="Settings" on={page === 'settings'} onClick={() => go({ page: 'settings' })} /></div>
    </nav>
  );
}

function TopBar({ route, full, act, onSearch, h24 }) {
  const t = timeParts(useClock(), h24);
  return (
    <div className="topbar">
      {route.page !== 'home' && <><time>{t.h}:{t.m} {t.ap}</time><button className="top-search" onClick={onSearch}><SearchIcon size={15} />Search<kbd>Ctrl K</kbd></button></>}
      <span className="grow" />
      <button aria-label="Minimize" title="Minimize" onClick={() => act('minimize')}><Minus size={16} /></button>
      <button aria-label={full ? 'Leave fullscreen' : 'Fullscreen'} title={full ? 'Leave fullscreen' : 'Fullscreen'} onClick={() => act('toggleFull')}>{full ? <Minimize size={15} /> : <Maximize size={15} />}</button>
      <button aria-label="Close Nexus" title="Close Nexus" className="x" onClick={() => act('quit')}><X size={17} /></button>
    </div>
  );
}

function Main() {
  const [state, setState] = useState(null);
  const [route, setRoute] = useState({ page: 'home' });
  const [full, setFull] = useState(true);
  const [toastMsg, setToast] = useState(null);
  const [editing, setEditing] = useState(null);
  const [ask, setAsk] = useState(null);
  const [palette, setPalette] = useState(false);
  const [media, setMedia] = useState(null);
  const [arrive, setArrive] = useState(0);
  const shell = useRef(), searchRef = useRef(), tt = useRef(), routeRef = useRef(route);
  const flushers = useRef(new Set()).current;
  routeRef.current = route;

  const toast = useCallback((text, bad) => { clearTimeout(tt.current); setToast({ text, bad }); tt.current = setTimeout(() => setToast(null), bad ? 6500 : 3200); }, []);
  const run = useCallback(async (fn) => { try { return await fn(); } catch (e) { toast(e.message, true); } }, []);
  const go = useCallback((r) => { setMedia(null); setPalette(false); setRoute(r); if (r.search) setTimeout(() => searchRef.current?.focus(), 80); if (r.add) setEditing({}); }, []);
  const act = useCallback((name) => run(async () => { if (name === 'sidebar') { document.body.classList.add('leaving'); await new Promise((r) => setTimeout(r, 220)); } try { await call(name); } finally { setTimeout(() => document.body.classList.remove('leaving'), 300); } }), []);

  useEffect(() => {
    call('state').then(setState); call('info').then((i) => setFull(i.full));
    const off = [nx.on('state', setState), nx.on('window', (w) => setFull(w.full)), nx.on('route', go), nx.on('shown', () => setArrive((n) => n + 1)), nx.on('flush', async () => { await Promise.all([...flushers].map((f) => f())); await call('flushed'); })];
    const key = (e) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'k' && !e.shiftKey) { e.preventDefault(); if (routeRef.current.page === 'home') searchRef.current?.focus(); else setPalette(true); }
      if (e.ctrlKey && e.key.toLowerCase() === 'n') { e.preventDefault(); newDoc(); }
      if (e.key === 'F11') { e.preventDefault(); call('toggleFull'); }
    };
    const stop = (e) => { e.preventDefault(); };
    addEventListener('keydown', key); addEventListener('dragover', stop); addEventListener('drop', stop);
    return () => { off.forEach((f) => f()); removeEventListener('keydown', key); removeEventListener('dragover', stop); removeEventListener('drop', stop); };
  }, []);
  useEffect(() => { if (state) applyAccent(state.settings.accent); }, [state?.settings.accent]);

  useEffect(() => { if (arrive) shell.current?.animate([{ opacity: 0, transform: 'translateX(-48px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' }); }, [arrive]);

  const newDoc = useCallback(() => run(async () => go({ page: 'docs', doc: await call('newDoc', 'Untitled') })), []);
  const launch = useCallback((a) => run(async () => { await call('launch', a.id); toast(`Opening ${a.name}`); }), []);
  /** Open anything: library entries inside Nexus when it can show them, everything else in its own program. */
  const openEntry = useCallback((e) => run(async () => {
    if (e.rel === undefined || e.rel === null) return call('openExternalPath', e.path);
    const parent = e.rel.split('/').slice(0, -1).join('/');
    if (e.kind === 'folder' || e.dir) return go({ page: 'files', rel: e.rel });
    if (e.kind === 'image') { call('remember', e.rel, 'image'); return go({ page: 'gallery', album: parent, photo: e.rel }); }
    if (e.kind === 'doc') return go({ page: 'docs', doc: e.rel });
    if ((e.kind === 'video' && /\.(mp4|webm|m4v)$/i.test(e.name)) || e.kind === 'audio') { call('remember', e.rel, e.kind); return setMedia(e); }
    await call('openFile', e.rel);
  }), []);
  const openHit = useCallback((h) => run(async () => {
    if (h.source === 'shortcut') return call('launch', h.id);
    if (h.source === 'task') return go({ page: 'home' });
    const rel = await call('relOf', h.path);
    if (rel !== null) return openEntry({ rel, name: h.name, kind: h.kind });
    await call('openExternalPath', h.path);
  }), []);
  const ctx = useMemo(() => ({ state, go, run, toast, launch, openEntry, openHit, newDoc, searchRef, flushers, editApp: setEditing, confirm: setAsk }), [state]);
  if (!state) return null;
  const Page = PAGES[route.page][2];
  return (
    <Ctx.Provider value={ctx}>
      <div className="aurora back"><i /><i /><i /></div>
      <div className="shell" ref={shell}>
        <Rail page={route.page} go={go} act={act} />
        <main><TopBar route={route} full={full} act={act} h24={state.settings.clock24} onSearch={() => setPalette(true)} /><div className="view" key={route.page}><Page route={route} /></div></main>
      </div>
      {palette && <div className="palette-wrap" onMouseDown={(e) => e.target === e.currentTarget && setPalette(false)}><Search autoFocus onDone={() => setPalette(false)} /></div>}
      {media && <Viewer items={[media]} start={0} onClose={() => setMedia(null)} />}
      {editing && <AppEditor app={editing} onClose={() => setEditing(null)} />}
      {ask && <Confirm {...ask} onClose={() => setAsk(null)} />}
      {toastMsg && <div className={'toast' + (toastMsg.bad ? ' bad' : '')} role="status">{toastMsg.text}</div>}
    </Ctx.Provider>
  );
}

const q = new URLSearchParams(location.search), view = q.get('view');
document.documentElement.dataset.view = view;
createRoot(document.getElementById('root')).render(view === 'sidebar' ? <Sidebar /> : view === 'freeze' ? <Freeze primary={q.has('primary')} /> : <Main />);
