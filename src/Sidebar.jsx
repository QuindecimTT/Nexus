import { useEffect, useState } from 'react';
import { AppWindow, FileText, Folder, House, Images, Maximize2, Pin, PinOff, Plus, Search, Snowflake } from 'lucide-react';
import { AppArt, Logo, applyAccent, call, nx, timeParts, useClock } from './lib.jsx';

export default function Sidebar() {
  const [state, setState] = useState(null);
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [run, setRun] = useState(0);
  const [err, setErr] = useState('');
  const now = useClock();
  useEffect(() => { call('state').then(setState); const off = [nx.on('state', setState), nx.on('hover', setHover), nx.on('shown', () => setRun((n) => n + 1))]; return () => off.forEach((f) => f()); }, []);
  useEffect(() => { if (state) applyAccent(state.settings.accent); }, [state?.settings.accent]);
  if (!state) return null;
  const { h, m } = timeParts(now, state.settings.clock24);
  const go = (p) => call('dashboard', p);
  const launch = (a) => call('launch', a.id).catch((e) => { setErr(e.message); setTimeout(() => setErr(''), 4000); });
  const Item = ({ icon: I, label, onClick, cls = '' }) => <button className={'s-item ' + cls} onClick={onClick} aria-label={label}><span><I size={20} strokeWidth={1.7} /></span><b>{label}</b></button>;
  return (
    <div className={`dock ${state.settings.sidebarSide}${hover || pinned ? ' wide' : ''}`}>
      <aside key={run}>
        <div className="s-top"><button className="s-logo" onClick={() => go()} aria-label="Open dashboard"><span><Logo size={30} /></span><b>Nexus</b></button>
          <button className="icon-btn s-pin" aria-pressed={pinned} aria-label={pinned ? 'Let the sidebar collapse' : 'Keep the sidebar open'} onClick={() => { setPinned(!pinned); call('pinBar', !pinned); }}>{pinned ? <PinOff size={15} /> : <Pin size={15} />}</button></div>
        <time className="s-clock"><span>{h}</span><span>{m}</span><b>{now.toLocaleDateString(undefined, { weekday: 'long' })}<small>{now.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</small></b></time>
        <div className="s-group">
          <Item icon={Search} label="Search" onClick={() => go({ page: 'home', search: true })} />
          <Item icon={House} label="Home" onClick={() => go({ page: 'home' })} />
          <Item icon={Folder} label="Files" onClick={() => go({ page: 'files' })} />
          <Item icon={Images} label="Gallery" onClick={() => go({ page: 'gallery' })} />
          <Item icon={FileText} label="Documents" onClick={() => go({ page: 'docs' })} />
        </div>
        <div className="s-apps">
          {state.apps.map((a) => <button key={a.id} className="s-item app" onClick={() => launch(a)} aria-label={a.name}><span><AppArt app={a} size={38} /></span><b>{a.name}</b></button>)}
          <Item icon={state.apps.length ? Plus : AppWindow} label="Add an icon" cls="dim" onClick={() => go({ page: 'apps', add: true })} />
        </div>
        {err && <p className="s-err">{err}</p>}
        <div className="s-end"><Item icon={Snowflake} label="Freeze screen" cls="ice" onClick={() => call('freeze')} /><Item icon={Maximize2} label="Open dashboard" onClick={() => go()} /></div>
      </aside>
    </div>
  );
}
