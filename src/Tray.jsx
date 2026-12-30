// The ends of the taskbar, on the home page: Start and task view on the left; hidden icons, network, sound, battery, notifications and Show desktop on the right.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Airplay, AppWindow, BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, Bell, Bluetooth, Cable, Camera, ChevronUp, ClipboardList, Ellipsis, Grid2x2, Layers, MicOff, Mic, Monitor, MonitorCog, MonitorSpeaker, Moon, Plane, Play, RefreshCw, Search, Settings2, SlidersHorizontal, SunMedium, Usb, Volume1, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react';
import { call, iconUrl, nx, useNexus } from './lib.jsx';
import { MenuAt, Pick, Slider, Switch } from './ui.jsx';

const whole = (v) => `${Math.round(v * 100)}%`;
const Loud = ({ vol, mute, size = 18 }) => { const I = mute || vol === 0 ? VolumeX : vol < .5 ? Volume1 : Volume2; return <I size={size} strokeWidth={1.8} />; };

/** A panel that opens from a button and stays inside the window. */
function Panel({ from, label, onClose, children }) {
  const ref = useRef(), [pos, set] = useState({ left: 0, top: 0, visibility: 'hidden' });
  useLayoutEffect(() => {
    const place = () => { const r = ref.current, b = from.getBoundingClientRect(), up = b.top - r.offsetHeight - 10; set({ left: Math.max(8, Math.min(b.right - r.offsetWidth, innerWidth - r.offsetWidth - 8)), top: up >= 8 ? up : Math.max(8, Math.min(b.bottom + 10, innerHeight - r.offsetHeight - 8)) }); };
    place(); const o = new ResizeObserver(place); o.observe(ref.current); return () => o.disconnect();
  }, [from]);
  useEffect(() => {
    ref.current.focus({ preventScroll: true });
    const out = (e) => { if (!ref.current?.contains(e.target) && !from.contains(e.target)) onClose(); }, key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); from.focus(); } };
    addEventListener('mousedown', out, true); addEventListener('keydown', key, true); return () => { removeEventListener('mousedown', out, true); removeEventListener('keydown', key, true); };
  }, [from]);
  return createPortal(<section className="menu tray-panel" ref={ref} style={pos} role="dialog" aria-label={label} tabIndex={-1}>{children}</section>, document.body);
}

/** Moves at once on the screen, and tells Windows a few times a second while it is dragged. */
function useSend(run) {
  const t = useRef(), last = useRef(0);
  return useCallback((fn) => { clearTimeout(t.current); const go = () => { last.current = Date.now(); run(fn); }, wait = 70 - (Date.now() - last.current); if (wait <= 0) go(); else t.current = setTimeout(go, wait); }, []);
}

function Sound({ onChange }) {
  const { run } = useNexus(), [s, set] = useState(null), send = useSend(run), busy = useRef(0);
  const load = () => call('sound').then((x) => { if (Date.now() - busy.current > 900) { set(x); onChange(x); } }, (e) => set((was) => was || { error: e.message }));
  useEffect(() => { load(); const t = setInterval(load, 1500); return () => clearInterval(t); }, []);
  const change = (what, key, patch) => {
    busy.current = Date.now();
    set((was) => { const n = what === 'app' ? { ...was, apps: was.apps.map((a) => (a.key === key ? { ...a, ...patch } : a)) } : { ...was, [what]: { ...was[what], ...patch } }; onChange(n); return n; });
    const v = patch.vol ?? patch.mute; if (patch.mute !== undefined) run(() => call('setSound', what, key, v)); else send(() => call('setSound', what, key, v));
  };
  if (!s) return <p className="none">Asking Windows…</p>;
  const line = (what, key, name, v, art) => <div className={'vol' + (v.mute ? ' mute' : '')} key={what + key}><button className="icon-btn" aria-pressed={v.mute} aria-label={`${v.mute ? 'Unmute' : 'Mute'} ${name}`} title={v.mute ? 'Unmute' : 'Mute'} onClick={() => change(what, key, { mute: !v.mute })}>{art || <Loud {...v} />}</button><span><b>{name}</b><Slider label={`Volume of ${name}`} min={0} max={1} step={.01} value={v.vol} show={whole} onChange={(x) => change(what, key, { vol: x })} /></span></div>;
  return <>
    <h3>Sound</h3>
    {s.error || !s.out ? <p className="none">{s.error || 'No speakers or headphones were found.'}</p> : <>
      {line('out', '', 'Everything', s.out)}
      {s.outs.length > 0 && <Pick label="Play sound on" value={s.out.id} options={s.outs.map((d) => [d.id, d.name])} onChange={(id) => run(async () => { await call('setSound', 'device', id); busy.current = 0; load(); })} />}
      <h4>Programs</h4>
      <div className="vols">{s.apps.length ? s.apps.map((a) => line('app', a.key, a.name, a, <span className="art">{a.icon ? <img src={iconUrl(a.icon)} alt="" /> : a.key === 'system' ? <MonitorSpeaker size={18} /> : <AppWindow size={18} />}{a.mute && <VolumeX size={12} className="off" />}</span>)) : <p className="none">No program is using sound right now.</p>}</div></>}
    {s.mic && <button className="line" aria-pressed={s.mic.mute} onClick={() => change('mic', '', { mute: !s.mic.mute })}>{s.mic.mute ? <MicOff size={17} /> : <Mic size={17} />}<span><b>Microphone</b><small>{s.mic.name}</small></span><em>{s.mic.mute ? 'Off' : 'On'}</em></button>}
    <Links of={[['sound', Settings2, 'Sound settings'], ['mixer', SlidersHorizontal, 'Windows mixer']]} />
  </>;
}

function Links({ of }) {
  const { run } = useNexus();
  return <div className="tools">{of.map(([k, I, t]) => <button key={k} className="pillb" onClick={() => run(() => call('panel', k))}><I size={15} />{t}</button>)}</div>;
}

const RADIOS = { WiFi: ['Wi-Fi', Wifi], Bluetooth: ['Bluetooth', Bluetooth] };
function Network() {
  const { run } = useNexus(), [n, set] = useState(null), [busy, setBusy] = useState('');
  const load = () => call('network').then(set, (e) => set({ error: e.message, radios: [] }));
  useEffect(() => { load(); }, []);
  const flip = (r, on) => run(async () => { setBusy(r.kind); try { await call('radio', r.kind, on); set((x) => ({ ...x, radios: x.radios.map((y) => (y.kind === r.kind ? { ...y, on } : y)) })); await new Promise((ok) => setTimeout(ok, 1500)); await load(); } finally { setBusy(''); } });
  if (!n) return <p className="none">Asking Windows…</p>;
  return <>
    <h3>Network and Bluetooth</h3>
    <div className="line fixed">{n.wifi ? <Wifi size={18} /> : n.on ? <Cable size={18} /> : <WifiOff size={18} />}<span><b>{n.on ? n.name || 'Connected' : 'Not connected'}</b><small>{n.error || (n.on ? `${n.wifi ? `Wi-Fi${n.bars ? `, signal ${n.bars} of 5` : ''}` : 'Cable'}${n.internet === false ? ', without internet' : ''}` : 'No network')}</small></span></div>
    {n.radios.map((r) => { const [t, I] = RADIOS[r.kind]; return <div className="line fixed" key={r.kind}><I size={18} /><span><b>{t}</b><small>{busy === r.kind ? 'One moment…' : r.on ? 'On' : 'Off'}</small></span><Switch label={t} on={r.on} onChange={(v) => !busy && flip(r, v)} /></div>; })}
    <Links of={[['networks', Wifi, 'Choose a network'], ['bluetooth', Bluetooth, 'Bluetooth devices'], ['network', Settings2, 'Network settings'], ['airplane', Plane, 'Airplane mode']]} />
  </>;
}

function Power({ battery }) {
  const { run } = useNexus(), [light, set] = useState(null), send = useSend(run), m = battery.minutes;
  useEffect(() => { call('brightness').then(set, () => {}); }, []);
  return <>
    <h3>Battery</h3>
    <div className="line fixed"><Cell b={battery} /><span><b>{whole(battery.level)}</b><small>{battery.plugged ? 'Plugged in' : m ? `About ${m >= 60 ? `${Math.floor(m / 60)} h ` : ''}${m % 60} min left` : 'On battery'}</small></span></div>
    {light !== null && <div className="vol"><i className="icon-btn"><SunMedium size={18} /></i><span><b>Screen brightness</b><Slider label="Screen brightness" min={0} max={100} value={light} show={(v) => `${v}%`} onChange={(v) => { set(v); send(() => call('setBrightness', v)); }} /></span></div>}
    <Links of={[['battery', Settings2, 'Power settings'], ['nightlight', Moon, 'Night light']]} />
  </>;
}
const Cell = ({ b, size = 18 }) => { const I = b.plugged ? BatteryCharging : b.level > .7 ? BatteryFull : b.level > .25 ? BatteryMedium : BatteryLow; return <I size={size} strokeWidth={1.8} />; };

const MORE = [['quick', SlidersHorizontal, 'Windows quick settings'], ['search', AppWindow, 'Windows search'], ['run', Play, 'Run a command'], null, ['clips', ClipboardList, 'Clipboard'], ['snip', Camera, 'Take a screenshot'], null, ['project', MonitorCog, 'Second screen'], ['cast', Airplay, 'Cast to a screen'], ['display', Monitor, 'Display settings'], ['nightlight', Moon, 'Night light'], ['eject', Usb, 'Remove a USB drive safely'], ['updates', RefreshCw, 'Windows updates']];

export function TrayStart() {
  const { run } = useNexus(), [menu, setMenu] = useState(null), press = (k) => () => run(() => call('panel', k)), over = (m) => () => run(() => call('over', m));
  const theirs = (items) => (e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, items }); };
  return <div className="tray start"><button aria-label="Start" title="All your programs. Right-click for the Windows Start menu" onClick={over('start')} onContextMenu={theirs([['Windows Start menu', Grid2x2, press('start')], ['Windows search', AppWindow, press('search')], ['Run a command', Play, press('run')]])}><Grid2x2 size={18} strokeWidth={1.8} /></button><button aria-label="Switch windows" title="Every open window. Right-click for the task view of Windows" onClick={over('switcher')} onContextMenu={theirs([['Task view of Windows', Layers, press('taskview')]])}><Layers size={18} strokeWidth={1.8} /></button><button aria-label="Launcher" title="Open, find, calculate, or do anything" onClick={over('launcher')}><Search size={18} strokeWidth={1.8} /></button>{menu && <MenuAt {...menu} onClose={() => setMenu(null)} />}</div>;
}

export function Tray({ again }) {
  const { run, toast, state } = useNexus(), own = state.settings.ownNotices, [now, setNow] = useState(null), [snd, setSnd] = useState(null), [at, setAt] = useState(null), [menu, setMenu] = useState(null);
  useEffect(() => {
    let t; const look = () => { if (!document.hidden) call('tray').then(setNow, () => {}); }, hear = () => { if (!document.hidden) call('sound').then(setSnd, () => {}); };
    look(); hear(); t = setInterval(look, 10000); addEventListener('focus', hear); const off = nx.on('shown', hear); return () => { clearInterval(t); removeEventListener('focus', hear); off(); };
  }, []);
  const press = (k) => () => { setAt(null); run(() => call('panel', k)); };
  const flip = (name) => (e) => { const el = e.currentTarget; setAt((x) => (x?.name === name ? null : { name, el })); };
  const net = now?.net, battery = now?.battery, has = (name) => ({ 'aria-expanded': at?.name === name, 'aria-haspopup': 'dialog', onClick: flip(name) });
  const louder = (e) => { if (!snd?.out) return; const vol = Math.max(0, Math.min(1, snd.out.vol + (e.deltaY < 0 ? .02 : -.02))); setSnd({ ...snd, out: { ...snd.out, vol } }); run(() => call('setSound', 'out', '', vol)); };
  return (
    <div className="tray" role="toolbar" aria-label="Taskbar buttons">
      <button aria-label="Hidden icons" title="Hidden icons of programs running in the background" onClick={press('tray')}><ChevronUp size={18} /></button>
      <button aria-label="Network and Bluetooth" title={!net ? 'Network' : net.on ? (net.wifi ? 'Connected over Wi-Fi' : 'Connected by cable') : 'Not connected'} {...has('net')}>{!net || net.on ? (net && !net.wifi ? <Cable size={18} strokeWidth={1.8} /> : <Wifi size={18} strokeWidth={1.8} />) : <WifiOff size={18} strokeWidth={1.8} />}</button>
      <button aria-label="Sound" title={snd?.out ? `Volume ${snd.out.mute ? 'off' : whole(snd.out.vol)}. Scroll to change it` : 'Sound'} onWheel={louder} {...has('sound')}><Loud vol={snd?.out?.vol ?? 1} mute={snd?.out?.mute} /></button>
      {battery && <button className="wide" aria-label="Battery" title={battery.plugged ? 'Plugged in' : 'On battery'} {...has('power')}><Cell b={battery} />{whole(battery.level)}</button>}
      <button aria-label="Notifications" title="Notifications and calendar" onClick={own ? () => { setAt(null); run(() => call('over', 'notices')); } : press('notifications')} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, items: [['Notifications of Windows', Bell, press('notifications')]] }); }}><Bell size={17} strokeWidth={1.8} /></button>
      <button aria-label="More Windows buttons" title="More" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(null); setMenu({ x: r.right - 250, y: r.top - 10 }); }}><Ellipsis size={18} /></button>
      <button className="show-desk" aria-label="Show desktop" title="Minimize every window. Click again to bring them back" onClick={() => run(async () => { setAt(null); const r = await call('showDesktop'); if (r === 'none') toast('Every window is already out of the way.'); again?.(); })}><Monitor size={17} strokeWidth={1.8} /></button>
      {at && <Panel from={at.el} label={{ net: 'Network and Bluetooth', sound: 'Sound', power: 'Battery' }[at.name]} onClose={() => setAt(null)}>{at.name === 'net' ? <Network /> : at.name === 'sound' ? <Sound onChange={setSnd} /> : <Power battery={battery} />}</Panel>}
      {menu && <MenuAt {...menu} items={menu.items || MORE.map((m) => m && [m[2], m[1], m[0] === 'clips' ? () => run(() => call('over', 'clips')) : press(m[0])])} onClose={() => setMenu(null)} />}
    </div>
  );
}
