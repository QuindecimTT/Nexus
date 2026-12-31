// Live parts shared by the home page and both sidebars: how busy the computer is, what is open, and quick controls.
import { useEffect, useReducer, useRef, useState } from 'react';
import { AppWindow, Lock, Minus, Moon, Pause, Play, Power, RotateCcw, SkipBack, SkipForward, Volume1, Volume2, VolumeX, X } from 'lucide-react';
import { call, iconUrl, useNexus } from './lib.jsx';

/** Asks again and again while the window can be seen. */
function usePoll(name, ms, on = true) {
  const [v, set] = useState(null);
  const again = useRef(() => {});
  useEffect(() => {
    if (!on) return;
    let live = true, t;
    const f = async () => { clearTimeout(t); if (!document.hidden) { const x = await call(name).catch(() => null); if (live && x) set(x); } if (live) t = setTimeout(f, ms); };
    again.current = f; f(); document.addEventListener('visibilitychange', f);
    return () => { live = false; clearTimeout(t); document.removeEventListener('visibilitychange', f); };
  }, [on]);
  return [v, () => again.current()];
}

export function useSystem(on = true) {
  const [s] = usePoll('system', 2500, on);
  const past = useRef([]);
  const last = useRef(null);
  if (s && last.current !== s) { last.current = s; past.current = [...past.current, s.cpu].slice(-40); }
  return s && { ...s, past: past.current };
}
export const useWindows = (on = true) => usePoll('windows', 1800, on);
export const pct = (v) => `${Math.round((v || 0) * 100)}%`;

export function Spark({ values, w = 200, h = 40 }) {
  if (!values || values.length < 2) return <svg className="spark" viewBox={`0 0 ${w} ${h}`} aria-hidden />;
  const n = Math.max(8, values.length - 1), x = (i) => w - (values.length - 1 - i) * (w / n), y = (v) => h - 3 - Math.min(1, v) * (h - 8);
  const line = values.map((v, i) => { if (!i) return `M${x(0).toFixed(1)},${y(v).toFixed(1)}`; const mx = ((x(i) + x(i - 1)) / 2).toFixed(1); return `C${mx},${y(values[i - 1]).toFixed(1)} ${mx},${y(v).toFixed(1)} ${x(i).toFixed(1)},${y(v).toFixed(1)}`; }).join('');
  return <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden><path className="area" d={`${line}L${w},${h}L${x(0)},${h}Z`} /><path className="line" d={line} vectorEffect="non-scaling-stroke" /></svg>;
}

/** Three neon tubes that fill with processor, memory and disk use. */
export function Tubes({ sys }) {
  return <div className="tubes" role="img" aria-label={`Processor ${pct(sys?.cpu)}, memory ${pct(sys?.mem)}, disk space ${pct(sys?.disk)}`}>{[['cpu', 1, 'CPU'], ['mem', 4, 'RAM'], ['disk', 2, 'Disk Space']].map(([k, c, t]) => <span key={k} style={{ '--c': `var(--c${c})` }}><i><b style={{ height: `${Math.max(6, (sys?.[k] || 0) * 100)}%` }} /></i><em>{t}</em><strong>{pct(sys?.[k])}</strong></span>)}</div>;
}

export function WindowArt({ win, size = 30 }) {
  return <span className="win-art" style={{ width: size, height: size }}>{win.icon ? <img src={iconUrl(win.icon)} alt="" draggable={false} /> : <AppWindow size={size * .62} strokeWidth={1.6} />}</span>;
}
export function WindowActs({ win, act }) {
  return <span className="win-acts"><button className="icon-btn" aria-label={`Minimize ${win.title}`} title="Minimize" onClick={(e) => { e.stopPropagation(); act(win, 'minimize'); }}><Minus size={14} /></button><button className="icon-btn" aria-label={`Close ${win.title}`} title="Close" onClick={(e) => { e.stopPropagation(); act(win, 'close'); }}><X size={14} /></button></span>;
}

/** Windows has one button for play and pause and does not say which it will be, so this only remembers what was pressed. */
export function Media({ onError = () => {}, slim, sound }) {
  const [on, set] = useState(false), [, bump] = useReducer((n) => n + 1, 0);
  const tap = (k) => { call('media', k).catch(onError); if (k === 'play') set(!on); bump(); };
  const B = ({ k, t, I, big }) => <button className={big ? 'big' : ''} aria-label={t} title={t} onClick={() => tap(k)}><I size={big ? 19 : 17} strokeWidth={1.9} fill={big ? 'currentColor' : 'none'} /></button>;
  if (slim) return <button className="play-one" aria-label="Play or pause" onClick={() => tap('play')}>{on ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}</button>;
  const vol = <div>{B({ k: 'mute', t: 'Mute', I: VolumeX })}{B({ k: 'down', t: 'Quieter', I: Volume1 })}{B({ k: 'up', t: 'Louder', I: Volume2 })}</div>;
  if (sound) return <div className="media sound"><b>Sound</b>{vol}</div>;
  return <div className="media"><div>{B({ k: 'prev', t: 'Previous track', I: SkipBack })}{B({ k: 'play', t: 'Play or pause', I: on ? Pause : Play, big: true })}{B({ k: 'next', t: 'Next track', I: SkipForward })}</div>{vol}</div>;
}

const POWER = { lock: ['Lock', Lock], sleep: ['Sleep', Moon], restart: ['Restart', RotateCcw, 'Restart the computer?'], off: ['Shut down', Power, 'Shut down the computer?'] };
/** Lock, Sleep, Restart and Shut down. With `bar`, small and without words, for the top of Orbit. */
export function PowerRow({ bar }) {
  const { confirm, run } = useNexus();
  const go = (k) => { const [name, , ask] = POWER[k], does = () => run(() => call('power', k)); if (ask) confirm({ title: ask, text: 'Save your work in other programs first. Nexus saves its own.', ok: name, onDone: does }); else does(); };
  if (bar) return <div className="power-bar" role="group" aria-label="Power">{Object.entries(POWER).map(([k, [t, I]]) => <button key={k} className={'p-' + k} aria-label={t} title={t} onClick={() => go(k)}><I size={16} strokeWidth={2} /></button>)}</div>;
  return <div className="power">{Object.entries(POWER).map(([k, [t, I]]) => <button key={k} className={'p-' + k} onClick={() => go(k)}><i><I size={18} strokeWidth={1.9} /></i>{t}</button>)}</div>;
}
