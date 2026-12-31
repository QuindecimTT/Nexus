import { useEffect, useRef, useState } from 'react';
import { applyLook } from './theme.js';
import { Backdrop } from './Backdrop.jsx';
import { call, longDate, nx, timeParts, useClock } from './lib.jsx';

// Asked for by the main process with a user gesture: fullscreen first, then the
// keyboard (Windows key, Alt+Tab, Esc), then the mouse pointer.
window.__lock = async () => {
  if (window.__done) return;
  if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  if (!window.__keys) { try { await navigator.keyboard.lock(); window.__keys = true; } catch {} }
  if (!document.pointerLockElement) await document.body.requestPointerLock()?.catch?.(() => {});
};
document.addEventListener('fullscreenchange', () => { window.__keys = false; });

export default function Freeze({ primary }) {
  const now = useClock();
  const [state, setState] = useState(null);
  const [info, setInfo] = useState(null);
  const [pin, setPin] = useState('');
  const [mood, setMood] = useState('');
  const [until, setUntil] = useState(0);
  const typed = useRef('');
  const wait = Math.max(0, Math.ceil((until - now.getTime()) / 1000));
  useEffect(() => { call('state').then((s) => { applyLook(s.settings); setState(s); }); call('freezeInfo').then((i) => { setInfo(i); setUntil(i.until); if (i.typed) { typed.current = window.__typed = i.typed; setPin(i.typed); } }); }, []);
  useEffect(() => {
    if (!primary) return;
    let idle;
    const show = (v) => { typed.current = window.__typed = v; setPin(v); };
    const enter = async (auto) => {
      const code = typed.current, r = await call('unfreeze', code, auto);
      if (r.more) return; // it was only a guess that the passcode ends here, so typing goes on
      if (!auto || typed.current === code) show('');
      if (r.ok) { window.__done = true; document.exitPointerLock(); }
      setMood(r.ok ? 'open' : 'wrong'); if (r.until) setUntil(r.until);
    };
    const key = async (e) => {
      e.preventDefault?.();
      if (mood === 'open' || Date.now() < until) return;
      clearTimeout(idle); idle = setTimeout(() => show(''), 15000);
      if (/^\d$/.test(e.key) && typed.current.length < 12) { setMood(''); show(typed.current + e.key); if (state?.settings.freezeAuto && typed.current.length === info?.len) return enter(true); }
      if (e.key === 'Backspace') show(typed.current.slice(0, -1));
      if (e.key === 'Enter' && typed.current) return enter(false);
    };
    addEventListener('keydown', key);
    const off = nx.on('key', (k) => key({ key: k }));
    return () => { off(); removeEventListener('keydown', key); clearTimeout(idle); };
  }, [mood, until, state, info]);
  if (!state || !info) return <div className="frost" />;
  const { h, m, ap } = timeParts(now, state.settings.clock24);
  return (
    <div className={`frost ${mood}${info.shot ? ' shot' : ''}`} onContextMenu={(e) => e.preventDefault()}>
      {info.shot ? <img className="still" src={info.shot} alt="" /> : <Backdrop settings={state.settings} />}
      {primary && <div className="frost-core">
        {!info.shot && state.settings.freezeClock && <><time className="clock">{h}<i>:</i>{m}{ap && <small>{ap}</small>}</time><p className="date">{longDate(now)}</p></>}
        {state.settings.freezeText && <p className="frost-text">{state.settings.freezeText}</p>}
        <div className={'pin' + (info.shot && !pin && !mood && !wait ? ' quiet' : '')}>
          <div className="dots" aria-label={`${pin.length} digits typed`}>{Array.from({ length: Math.max(4, pin.length) }, (_, i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}</div>
          <p role="status">{mood === 'open' ? 'Unfrozen' : wait ? `Too many tries. Wait ${wait} seconds.` : mood === 'wrong' ? 'That passcode is not right. Try again.' : state.settings.freezeAuto ? 'Type your passcode' : 'Type your passcode, then press Enter'}</p>
        </div>
      </div>}
    </div>
  );
}
