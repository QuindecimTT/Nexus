import { useEffect, useRef, useState } from 'react';
import { CircleDot, Cog, ExternalLink, Lock, Maximize2, Pin, PinOff, Plus, Search, Snowflake } from 'lucide-react';
import { AppArt, Logo, call, nx, timeParts, useClock } from './lib.jsx';
import { applyLook } from './theme.js';
import { Media, Tubes, WindowActs, WindowArt, useSystem, useWindows } from './Live.jsx';
import { LightNav, TabArt, tabName } from './Tabs.jsx';

const Item = ({ id, icon: I, label, onClick, cls = '' }) => <button className={'s-item ' + cls} data-tab={id} onClick={onClick} aria-label={label}><span><I size={20} strokeWidth={1.7} /></span><b>{label}</b></button>;

/** Press and move to drag the window. A press that hardly moves is still a click. */
function useDragWindow() {
  const stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);
  return {
    onPointerDown: (e) => {
      if (e.button !== 0) return;
      stop.current?.();
      const el = e.currentTarget, id = e.pointerId, from = [e.screenX, e.screenY], spot = { dx: e.clientX * outerWidth / innerWidth, dy: e.clientY * outerHeight / innerHeight };
      let on = false;
      // Heard on the whole window: a quick flick is already outside the grip by its first move.
      const move = (m) => { if (on || Math.hypot(m.screenX - from[0], m.screenY - from[1]) < 5) return; on = true; try { el.setPointerCapture(id); } catch {} call('dragBar', spot); };
      const end = () => { stop.current = null; for (const n of ['pointerup', 'pointercancel', 'blur']) removeEventListener(n, end); removeEventListener('pointermove', move); if (on) call('dragBar', false); };
      stop.current = end; addEventListener('pointermove', move); for (const n of ['pointerup', 'pointercancel', 'blur']) addEventListener(n, end);
    },
    onClickCapture: (e) => { if (e.target === e.currentTarget && e.currentTarget.tagName !== 'BUTTON') e.stopPropagation(); },
  };
}

function Orb({ hover, sys }) {
  const drag = useDragWindow(), moved = useRef(false), C = 2 * Math.PI * 31;
  return (
    <button className={'orb' + (hover ? ' on' : '')} aria-label="Open the sidebar" {...drag} onPointerDown={(e) => { moved.current = false; drag.onPointerDown(e); }} onGotPointerCapture={() => { moved.current = true; }} onClick={() => !moved.current && call('orb', false)} onContextMenu={(e) => { e.preventDefault(); call('orbMenu'); }}>
      <svg viewBox="0 0 68 68" aria-hidden><circle cx="34" cy="34" r="31" className="track" /><circle cx="34" cy="34" r="31" className="fill" strokeDasharray={`${C * Math.max(.03, sys?.cpu || 0)} ${C}`} transform="rotate(-90 34 34)" /></svg>
      <Logo size={42} />
    </button>
  );
}

const useSmall = () => { const [v, set] = useState(innerWidth < 200); useEffect(() => { const f = () => set(innerWidth < 200); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []); return v; };

/** A name that glides slowly to its end and back when it does not fit. */
function Glide({ children }) {
  const ref = useRef(), [by, set] = useState(0);
  useEffect(() => { const b = ref.current, o = new ResizeObserver(() => set(Math.max(0, b.firstChild.offsetWidth - b.clientWidth))); o.observe(b); o.observe(b.firstChild); return () => o.disconnect(); }, []);
  return <b ref={ref} className={by > 2 ? 'glide' : ''} style={{ '--by': -by - 4 + 'px', '--for': 3 + by / 24 + 's' }}><i>{children}</i></b>;
}

export default function Sidebar() {
  const small = useSmall(), drag = useDragWindow();
  const [state, setState] = useState(null);
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [run, setRun] = useState(0);
  const [at, setAt] = useState('home');
  const [err, setErr] = useState('');
  const now = useClock(), busy = useRef(false);
  const set = state?.settings, sys = useSystem(!!set?.sidebarPulse), [open, again] = useWindows(!!set?.sidebarOpen);
  useEffect(() => { call('state').then(setState); call('info').then((i) => setAt(i.page)); const off = [nx.on('state', setState), nx.on('hover', setHover), nx.on('page', setAt), nx.on('shown', () => setRun((n) => n + 1))]; return () => off.forEach((f) => f()); }, []);
  useEffect(() => { if (small) setPinned(false); }, [small]);
  useEffect(() => { if (state) applyLook(state.settings); }, [state?.settings]);
  if (!state) return null;
  const s = state.settings, { h, m } = timeParts(now, s.clock24), wide = (hover && s.sidebarHover) || pinned;
  if (small) return <Orb hover={hover} sys={sys} />;
  const fail = (e) => { setErr(e.message); setTimeout(() => setErr(''), 4000); };
  const go = (route) => call('dashboard', route);
  // Let the light arrive on the tab before the dashboard opens over it.
  const pick = (t) => {
    if (t.type === 'link' || t.type === 'program') return call('openTab', t.id).catch(fail);
    if (busy.current) return; busy.current = true; setAt(t.id);
    setTimeout(() => { busy.current = false; go({ openTab: t.id }); }, s.motion === 'off' ? 0 : 380);
  };
  const act = (w, what) => call('windowDo', w.id, what).then(() => setTimeout(again, 350), fail);
  const apps = state.apps.filter((a) => !a.page);
  return (
    <div className={`dock ${s.sidebarSide}${wide ? ' wide' : ''}`}>
      <LightNav key={run} active={at} className="dock-in" aria-label="Sidebar">
        <div className="s-grab" title="Drag to move the sidebar" {...drag}><i className="s-grip" aria-hidden />
        <div className="s-top"><button className="s-logo" onClick={() => go()} aria-label="Nexus"><span><Logo size={34} /></span><b>Nexus</b></button>
          <button className="icon-btn s-pin" aria-pressed={pinned} aria-label={pinned ? 'Let the sidebar collapse' : 'Keep the sidebar open'} onClick={() => { setPinned(!pinned); call('pinBar', !pinned); }}>{pinned ? <PinOff size={15} /> : <Pin size={15} />}</button></div>
        {s.sidebarClock && <time className="s-clock"><span>{h}</span><span>{m}</span><b>{now.toLocaleDateString(undefined, { weekday: 'long' })}<small>{now.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</small></b></time>}
        </div>
        {s.sidebarMedia && <div className="s-media">{wide ? <Media onError={fail} /> : <Media slim onError={fail} />}</div>}
        <div className="s-scroll" data-scroll>
          <div className="s-group"><Item id="search" icon={Search} label="Search" onClick={() => go({ page: 'home', search: true })} />
            {s.sidebarNav && state.tabs.filter((t) => !t.hidden).map((t) => <button key={t.id} className={'s-item' + (at === t.id ? ' on' : '')} data-tab={t.id} aria-current={at === t.id ? 'page' : undefined} onClick={() => pick(t)} aria-label={tabName(t)}><span><TabArt tab={t} size={20} /></span><b>{tabName(t)}</b>{(t.type === 'link' || t.type === 'program') && <ExternalLink className="ext" size={13} aria-hidden />}</button>)}</div>
          {s.sidebarOpen && open?.length > 0 && <div className="s-open"><h3>Open now</h3>{open.map((w) => <div key={w.id} className={'s-win' + (w.min ? ' min' : '') + (w.front ? ' front' : '')} data-tab={'win-' + w.id} style={{ '--c': w.color || 'var(--accent)' }}><button className="s-item app" aria-label={w.title} onClick={() => act(w, w.front ? 'minimize' : 'activate')}><span><WindowArt win={w} size={30} /></span><Glide>{w.title}</Glide></button><WindowActs win={w} act={act} /></div>)}</div>}
          {s.sidebarApps && <div className="s-apps">
            {apps.map((a) => <button key={a.id} className={'s-item app' + (open?.some((w) => w.app === a.id) ? ' live' : '')} data-tab={'app-' + a.id} style={{ '--c': a.color || 'var(--accent)' }} onClick={() => call('launch', a.id).catch(fail)} aria-label={a.name}><span><AppArt app={a} size={38} /></span><Glide>{a.name}</Glide></button>)}
            <Item id="add" icon={Plus} label="Add an icon" cls="dim" onClick={() => go({ page: 'apps', add: true })} />
          </div>}
        </div>
        {err && <p className="s-err">{err}</p>}
        {s.sidebarPulse && <div className="s-pulse"><Tubes sys={sys} /></div>}
        <div className="s-end"><Item id="freeze" icon={Snowflake} label="Freeze screen" cls="ice" onClick={() => call('freeze')} /><Item id="lock" icon={Lock} label="Lock Windows" onClick={() => call('power', 'lock').catch(fail)} /><Item id="orb" icon={CircleDot} label="Shrink to a circle" onClick={() => call('orb', true)} />{s.sidebarAlways && <Item id="settings" icon={Cog} label="Settings" onClick={() => go({ page: 'settings' })} />}<Item id="open" icon={Maximize2} label="Open dashboard" onClick={() => go()} /></div>
      </LightNav>
    </div>
  );
}
