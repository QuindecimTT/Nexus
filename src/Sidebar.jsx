import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Lock, Maximize2, Pin, PinOff, Plus, Search, Snowflake } from 'lucide-react';
import { AppArt, Logo, call, nx, timeParts, useClock } from './lib.jsx';
import { applyLook } from './theme.js';
import { Media, Tubes, WindowActs, WindowArt, useSystem, useWindows } from './Live.jsx';
import { LightNav, TabArt, tabName } from './Tabs.jsx';

const Item = ({ id, icon: I, label, onClick, cls = '' }) => <button className={'s-item ' + cls} data-tab={id} onClick={onClick} aria-label={label}><span><I size={20} strokeWidth={1.7} /></span><b>{label}</b></button>;

export default function Sidebar() {
  const [state, setState] = useState(null);
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [run, setRun] = useState(0);
  const [at, setAt] = useState('home');
  const [err, setErr] = useState('');
  const now = useClock(), busy = useRef(false);
  const set = state?.settings, sys = useSystem(!!set?.sidebarPulse), [open, again] = useWindows(!!set?.sidebarOpen);
  useEffect(() => { call('state').then(setState); call('info').then((i) => setAt(i.page)); const off = [nx.on('state', setState), nx.on('hover', setHover), nx.on('page', setAt), nx.on('shown', () => setRun((n) => n + 1))]; return () => off.forEach((f) => f()); }, []);
  useEffect(() => { if (state) applyLook(state.settings); }, [state?.settings]);
  if (!state) return null;
  const s = state.settings, { h, m } = timeParts(now, s.clock24), wide = (hover && s.sidebarHover) || pinned;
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
        <div className="s-top"><button className="s-logo" onClick={() => go()} aria-label="Nexus"><span><Logo size={34} /></span><b>Nexus</b></button>
          <button className="icon-btn s-pin" aria-pressed={pinned} aria-label={pinned ? 'Let the sidebar collapse' : 'Keep the sidebar open'} onClick={() => { setPinned(!pinned); call('pinBar', !pinned); }}>{pinned ? <PinOff size={15} /> : <Pin size={15} />}</button></div>
        {s.sidebarClock && <time className="s-clock"><span>{h}</span><span>{m}</span><b>{now.toLocaleDateString(undefined, { weekday: 'long' })}<small>{now.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</small></b></time>}
        {s.sidebarMedia && <div className="s-media">{wide ? <Media onError={fail} /> : <Media slim onError={fail} />}</div>}
        <div className="s-scroll" data-scroll>
          <div className="s-group"><Item id="search" icon={Search} label="Search" onClick={() => go({ page: 'home', search: true })} />
            {s.sidebarNav && state.tabs.filter((t) => !t.hidden).map((t) => <button key={t.id} className={'s-item' + (at === t.id ? ' on' : '')} data-tab={t.id} aria-current={at === t.id ? 'page' : undefined} onClick={() => pick(t)} aria-label={tabName(t)}><span><TabArt tab={t} size={20} /></span><b>{tabName(t)}</b>{(t.type === 'link' || t.type === 'program') && <ExternalLink className="ext" size={13} aria-hidden />}</button>)}</div>
          {s.sidebarOpen && open?.length > 0 && <div className="s-open"><h3>Open now</h3>{open.map((w) => <div key={w.id} className={'s-win' + (w.min ? ' min' : '') + (w.front ? ' front' : '')} data-tab={'win-' + w.id} style={{ '--c': w.color || 'var(--accent)' }}><button className="s-item app" aria-label={w.title} onClick={() => act(w, w.front ? 'minimize' : 'activate')}><span><WindowArt win={w} size={30} /></span><b>{w.title}</b></button><WindowActs win={w} act={act} /></div>)}</div>}
          {s.sidebarApps && <div className="s-apps">
            {apps.map((a) => <button key={a.id} className={'s-item app' + (open?.some((w) => w.app === a.id) ? ' live' : '')} data-tab={'app-' + a.id} style={{ '--c': a.color || 'var(--accent)' }} onClick={() => call('launch', a.id).catch(fail)} aria-label={a.name}><span><AppArt app={a} size={38} /></span><b>{a.name}</b></button>)}
            <Item id="add" icon={Plus} label="Add an icon" cls="dim" onClick={() => go({ page: 'apps', add: true })} />
          </div>}
        </div>
        {err && <p className="s-err">{err}</p>}
        {s.sidebarPulse && <div className="s-pulse"><Tubes sys={sys} /></div>}
        <div className="s-end"><Item id="freeze" icon={Snowflake} label="Freeze screen" cls="ice" onClick={() => call('freeze')} /><Item id="lock" icon={Lock} label="Lock Windows" onClick={() => call('power', 'lock').catch(fail)} /><Item id="open" icon={Maximize2} label="Open dashboard" onClick={() => go()} /></div>
      </LightNav>
    </div>
  );
}
