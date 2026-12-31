// The home page of Orbit: everything on it can be dragged and resized. Places are counted in cells, 24 across and 16 down,
// so an arrangement looks the same on every screen that is large enough. On a small one the cards stand in rows instead.
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChartColumn, CheckSquare, CloudSun, Cpu, History, Images, Music, Play, Plus, RotateCcw, Search, StickyNote, TimerReset, Timer as TimerIcon, Trash2, X } from 'lucide-react';
import { call, useNexus } from './lib.jsx';
import { span, timerOf } from './calc.js';
import { themeOf } from './theme.js';
import { Btn, MenuAt, Modal, Switch } from './ui.jsx';

export const COLS = 24, ROWS = 16;
/** key: name, icon, usual place, smallest size */
export const FIXED = {
  orbit: ['Orbit', null, [4, 0, 16, 13], [9, 7]],
  system: ['Your computer', Cpu, [0, 0, 4, 5], [3, 4]], tasks: ['Tasks', CheckSquare, [0, 5, 4, 5], [3, 3]], week: ['Your week', ChartColumn, [0, 10, 4, 3], [3, 2]],
  calendar: ['Calendar', CalendarDays, [20, 0, 4, 5], [3, 4]], playing: ['Now playing', Music, [20, 5, 4, 4], [3, 3]], spotlight: ['Pictures', Images, [20, 9, 4, 4], [3, 3]], recent: ['Pick up again', History, [0, 13, 24, 3], [8, 2]],
};
const EXTRA = { weather: ['Weather', CloudSun, [4, 0, 3, 4], [3, 3]], note: ['Sticky note', StickyNote, [17, 0, 3, 4], [2, 2]], timer: ['Timer', TimerIcon, [4, 9, 3, 4], [3, 3]] };
const kindOf = (h, key) => FIXED[key] || EXTRA[h.extra.find((x) => x.id === key)?.type];
const NOTES = ['#ffd75e', '#ff9ec4', '#8fe3b0', '#8ecbff', '#c9a9ff', '#ffb27a'];

export function useWide() { const q = '(min-width: 1500px) and (min-height: 780px)', [v, set] = useState(() => matchMedia(q).matches); useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []); return v; }
export const placeOf = (h, key) => { const p = h.places[key], d = kindOf(h, key)?.[2] || [4, 4, 4, 4]; return Array.isArray(p) && p.length === 4 ? p : d; };

/** Screws in the corners of a plate, and short pipes to the one above. A press loosens a screw. */
function Fittings({ up }) { const [n, set] = useState([0, 0, 0]); return <span className="fit" aria-hidden>{['tl', 'tr', 'bl'].map((k, i) => <i key={k} className={k} style={{ '--n': n[i] }} onPointerDown={(e) => { e.stopPropagation(); set(n.map((v, j) => v + (j === i))); }} />)}<i className="br" />{up && <><u /><u /></>}</span>; }

/** One thing on the page. Drag it by its title or by the handle at the top, and size it by the corner. */
function Frame({ id, h, save, onRemove, children }) {
  const { state } = useNexus(), ref = useRef(), [now, setNow] = useState(null), [moving, setMoving] = useState(''), [menu, setMenu] = useState(null), stop = useRef(null);
  const at = now || placeOf(h, id), [x, y, w, t] = at, min = kindOf(h, id)?.[3] || [3, 3];
  useEffect(() => { setNow(null); }, [h.places[id]?.join()]);
  useEffect(() => () => stop.current?.(), []);
  const begin = (e, size) => {
    if (e.button !== 0) return; e.preventDefault(); e.stopPropagation();
    const el = ref.current, grid = el.parentElement.getBoundingClientRect(), cw = grid.width / COLS, ch = grid.height / ROWS, from = [e.clientX, e.clientY], a = placeOf(h, id); let to = a, on = false;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const move = (m) => {
      const dx = m.clientX - from[0], dy = m.clientY - from[1]; if (!on && Math.hypot(dx, dy) < 5) return; if (!on) { on = true; setMoving(size ? 'size' : 'move'); }
      if (size) { to = [a[0], a[1], clamp(Math.round(a[2] + dx / cw), min[0], COLS - a[0]), clamp(Math.round(a[3] + dy / ch), min[1], ROWS - a[1])]; Object.assign(el.style, { width: clamp(a[2] * cw + dx, min[0] * cw, (COLS - a[0]) * cw) + 'px', height: clamp(a[3] * ch + dy, min[1] * ch, (ROWS - a[1]) * ch) + 'px' }); }
      else { to = [clamp(Math.round(a[0] + dx / cw), 0, COLS - a[2]), clamp(Math.round(a[1] + dy / ch), 0, ROWS - a[3]), a[2], a[3]]; el.style.translate = `${dx}px ${dy}px`; }
      const g = el.parentElement.querySelector(':scope > .w-ghost'); Object.assign(g.style, { display: 'block', left: to[0] / COLS * 100 + '%', top: to[1] / ROWS * 100 + '%', width: to[2] / COLS * 100 + '%', height: to[3] / ROWS * 100 + '%' });
    };
    const end = () => { stop.current = null; removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('blur', end); el.parentElement?.querySelector(':scope > .w-ghost')?.style.setProperty('display', 'none'); el.style.translate = el.style.width = el.style.height = ''; if (on) { Object.assign(el.style, { width: to[2] / COLS * 100 + '%', height: to[3] / ROWS * 100 + '%' }); setNow(to); setMoving(''); if (to.join() !== a.join()) save({ places: { ...h.places, [id]: to } }); } };
    stop.current = end; addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('blur', end);
  };
  const head = (e) => { if (e.target.closest('.card > header') && !e.target.closest('button,input,select,a,label,textarea,.tabs')) begin(e); };
  return (
    <div ref={ref} data-w={id} className={'w ' + moving + (id === 'orbit' ? ' w-orbit' : '')} style={{ left: x / COLS * 100 + '%', top: y / ROWS * 100 + '%', width: w / COLS * 100 + '%', height: t / ROWS * 100 + '%' }} onPointerDown={head}
      onContextMenu={(e) => { if (e.defaultPrevented || e.target.closest('button,input,textarea,li,.search')) return; e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, items: [['Back to its usual place', RotateCcw, () => { const { [id]: _, ...rest } = h.places; save({ places: rest }); }], ...(onRemove ? [['Take it off the page', X, onRemove]] : [])] }); }}>
      {children}
      {id !== 'orbit' && id !== 'recent' && themeOf(state.settings) === 'steamworks' && <Fittings up={y > 0} />}
      <i className="w-grip" title="Drag to move" onPointerDown={(e) => begin(e)} aria-hidden /><i className="w-size" title="Drag to resize" onPointerDown={(e) => begin(e, true)} aria-hidden />
      {menu && <MenuAt {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

export function Board({ h, cards }) {
  const { run } = useNexus(), save = (p) => run(() => call('settings', { home: p }));
  return <div className="board"><i className="w-ghost" aria-hidden />{cards.map(([key, el]) => <Frame key={key} id={key} h={h} save={save} onRemove={key === 'orbit' ? null : () => remove(h, save, key)}>{el}</Frame>)}</div>;
}
function remove(h, save, key) { if (FIXED[key]) save({ [key]: false }); else { const { [key]: _, ...places } = h.places; save({ extra: h.extra.filter((x) => x.id !== key), places }); } }

/** Choose what is on the home page. */
export function WidgetPicker({ onClose }) {
  const { state, run } = useNexus(), h = state.settings.home, save = (p) => run(() => call('settings', { home: p }));
  const add = (type) => { const id = type + Date.now().toString(36), n = h.extra.length, [a, b, w, t] = EXTRA[type][2]; save({ extra: [...h.extra, { id, type, ...(type === 'note' && { color: NOTES[n % NOTES.length], text: '' }) }], places: { ...h.places, [id]: [Math.min(COLS - w, a + n % 3), Math.min(ROWS - t, b + n % 3), w, t] } }); onClose(); };
  return (
    <Modal title="Widgets" onClose={onClose} width={560}>
      <div className="w-pick">{Object.entries(EXTRA).map(([k, [t, I]]) => <button key={k} onClick={() => add(k)}><I size={26} strokeWidth={1.5} /><b>{t}</b><span><Plus size={13} />Add</span></button>)}</div>
      <div className="w-flips">{Object.entries(FIXED).filter(([, v]) => v[1]).map(([k, [t, I]]) => <label key={k} className="opt"><span><I size={16} strokeWidth={1.7} />{t}</span><Switch label={t} on={h[k]} onChange={(v) => save({ [k]: v })} /></label>)}</div>
      <p className="modal-text">Drag a widget by its title to move it, and by its lower right corner to resize it.</p>
      <footer><Btn icon={RotateCcw} onClick={() => save({ places: {} })}>Put everything back in place</Btn><Btn kind="primary" onClick={onClose}>Done</Btn></footer>
    </Modal>
  );
}

const useItem = (id) => { const { state, run } = useNexus(), h = state.settings.home, it = h.extra.find((x) => x.id === id); return [it, (p) => run(() => call('widgetSet', id, p)), () => remove(h, (p) => run(() => call('settings', { home: p })), id)]; };
export function Extra({ item }) { return item.type === 'weather' ? <Weather id={item.id} /> : item.type === 'timer' ? <Timers id={item.id} /> : <Sticky id={item.id} />; }

function Sticky({ id }) {
  const [it, save, gone] = useItem(id), { flushers } = useNexus(), [v, set] = useState(it.text || ''), last = useRef(v), t = useRef(), saver = useRef(save); saver.current = save;
  const flush = () => { if (!t.current) return; clearTimeout(t.current); t.current = null; return saver.current({ text: last.current }); };
  useEffect(() => { flushers.add(flush); return () => { flushers.delete(flush); flush(); }; }, []);
  return <section className="card sticky" style={{ '--n': it.color }}><header><span className="dots">{NOTES.map((c) => <button key={c} aria-label={`Color ${c}`} aria-pressed={c === it.color} style={{ background: c }} onClick={() => save({ color: c })} />)}</span><button className="icon-btn" aria-label="Remove this note" title="Remove this note" onClick={gone}><Trash2 size={14} /></button></header>
    <textarea aria-label="Sticky note" value={v} placeholder="Write something…" onChange={(e) => { set(e.target.value); last.current = e.target.value.slice(0, 5000); clearTimeout(t.current); t.current = setTimeout(flush, 600); }} /></section>;
}

export function useNow(ms, on = true) { const [, set] = useState(0); useEffect(() => { if (!on) return; const t = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(t); }, [ms, on]); }
export function TimerRow({ t, big }) {
  const { run } = useNexus(); useNow(250); const left = Math.max(0, (t.end - Date.now()) / 1000), C = 2 * Math.PI * 44;
  return <div className={'t-row' + (big ? ' big' : '')}><svg viewBox="0 0 100 100" aria-hidden><circle cx="50" cy="50" r="44" className="track" /><circle cx="50" cy="50" r="44" className="fill" strokeDasharray={`${C * left / t.len} ${C}`} transform="rotate(-90 50 50)" /></svg><div><b>{span(Math.ceil(left))}</b><small>{t.label || `${span(t.len)} timer`}</small></div><button className="icon-btn" aria-label="Stop this timer" title="Stop" onClick={() => run(() => call('stopTimer', t.id))}><X size={15} /></button></div>;
}
function Timers() {
  const { state, run, toast } = useNexus(), [v, set] = useState(''), l = [...state.timers].sort((a, b) => a.end - b.end);
  const add = (len, label = '') => run(() => call('addTimer', len, label));
  const own = (e) => { e.preventDefault(); const t = /^\d+(\.\d+)?$/.test(v.trim()) ? { len: v * 60, label: '' } : timerOf('timer ' + v); if (!t) return toast('Try “10 min tea” or “1h 30m”.', true); add(t.len, t.label); set(''); };
  return <section className="card timers"><header><h2>Timer</h2>{l.length > 1 && <span className="count">{l.length}</span>}</header>
    <div className="t-list">{l.length ? l.map((t, i) => <TimerRow key={t.id} t={t} big={i === 0} />) : <div className="t-none"><TimerReset size={34} strokeWidth={1.2} /></div>}</div>
    <div className="t-quick">{[5, 10, 25, 60].map((m) => <button key={m} className="pillb" onClick={() => add(m * 60)}>{m === 60 ? '1 h' : `${m} min`}</button>)}</div>
    <form onSubmit={own}><input value={v} onChange={(e) => set(e.target.value)} aria-label="New timer" placeholder="10 min tea" /><button className="icon-btn" aria-label="Start the timer"><Play size={14} fill="currentColor" /></button></form></section>;
}

const SKY = { 0: ['Clear', 'sun'], 1: ['Mostly clear', 'sun'], 2: ['Partly cloudy', 'part'], 3: ['Cloudy', 'cloud'], 45: ['Fog', 'fog'], 48: ['Icy fog', 'fog'], 51: ['Light drizzle', 'rain'], 53: ['Drizzle', 'rain'], 55: ['Heavy drizzle', 'rain'], 56: ['Icy drizzle', 'rain'], 57: ['Icy drizzle', 'rain'], 61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'rain'], 66: ['Icy rain', 'rain'], 67: ['Icy rain', 'rain'], 71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 77: ['Snow grains', 'snow'], 80: ['Showers', 'rain'], 81: ['Showers', 'rain'], 82: ['Heavy showers', 'rain'], 85: ['Snow showers', 'snow'], 86: ['Snow showers', 'snow'], 95: ['Thunderstorm', 'storm'], 96: ['Storm with hail', 'storm'], 99: ['Storm with hail', 'storm'] };
const sky = (c) => SKY[c] || ['', 'cloud'];
/** Drawn here, so it can move: sun, moon, clouds, rain, snow and lightning. */
export function Sky({ code, day = true, size = 26 }) {
  const k = sky(code)[1], cloud = <path className="cl" d="M12 32a7 7 0 0 1 .6-14A10 10 0 0 1 32 16.5 7.8 7.8 0 0 1 33 32Z" />;
  return <svg className={'sky ' + k} width={size} height={size} viewBox="0 0 44 44" aria-hidden>
    {['sun', 'part'].includes(k) && (day ? <g className="sn" transform={k === 'part' ? 'translate(9 -5) scale(.82)' : ''}><circle cx="22" cy="22" r="8.5" />{Array.from({ length: 8 }, (_, i) => <path key={i} d="M22 6.5v3.6" transform={`rotate(${i * 45} 22 22)`} />)}</g> : <path className="mn" transform={k === 'part' ? 'translate(9 -5) scale(.82)' : ''} d="M29 27.5A12 12 0 0 1 17.500 11a12 12 0 1 0 11.500 16.500Z" />)}
    {!['sun', 'fog'].includes(k) && cloud}{k === 'fog' && [16, 23, 30].map((y, i) => <path key={y} className="fg" d={`M${8 + i * 2} ${y}h${26 - i * 3}`} />)}
    {k === 'rain' && [15, 22, 29].map((x, i) => <path key={x} className="dr" style={{ animationDelay: -i * .35 + 's' }} d={`M${x} 34l-2 5`} />)}{k === 'snow' && [15, 22, 29].map((x, i) => <circle key={x} className="fl" style={{ animationDelay: -i * .6 + 's' }} cx={x} cy="36" r="1.5" />)}{k === 'storm' && <path className="bo" d="M23 27l-5 8h5l-2 7 7-10h-5l2-5Z" />}
  </svg>;
}

function Weather({ id }) {
  const [it, save] = useItem(id), { state, run } = useNexus(), [w, set] = useState(null), [err, setErr] = useState(''), [q, setQ] = useState(''), [found, setFound] = useState(null), [edit, setEdit] = useState(false), ref = useRef(), [tall, setTall] = useState(true);
  useEffect(() => { const o = new ResizeObserver(([e]) => setTall(e.contentRect.height > 200)); o.observe(ref.current); return () => o.disconnect(); }, []);
  useEffect(() => { if (it.lat === undefined) return; let live = true; const f = () => { if (!document.hidden) call('weather', it.lat, it.lon).then((x) => { if (live) { set(x); setErr(''); } }, (e) => live && setErr(e.message)); }; f(); const t = setInterval(f, 10 * 60000); addEventListener('online', f); return () => { live = false; clearInterval(t); removeEventListener('online', f); }; }, [it.lat, it.lon]);
  const f = state.settings.units === 'f' || (state.settings.units === 'auto' && it.us), deg = (c) => `${Math.round(f ? c * 1.8 + 32 : c)}°`;
  const search = (e) => { e.preventDefault(); if (q.trim()) run(async () => setFound(await call('findCity', q))); };
  if (it.lat === undefined || edit) return <section className="card weather ask" ref={ref}><header><h2>Weather</h2>{edit && <button className="icon-btn" aria-label="Back" onClick={() => setEdit(false)}><X size={15} /></button>}</header><form onSubmit={search}><Search size={15} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Which city?" aria-label="City" /></form>
    {found ? <ul>{found.map((c, i) => <li key={i}><button onClick={() => { save({ lat: c.lat, lon: c.lon, name: c.name, us: c.us }); set(null); setEdit(false); setFound(null); }}><b>{c.name}</b><small>{c.area}</small></button></li>)}{!found.length && <p className="none">No city with that name.</p>}</ul> : <p className="none">Type a city and press Enter. Only that city is sent to Open-Meteo, a free weather service.</p>}</section>;
  const hours = w?.hours || [], ts = hours.map((x) => x.t), lo = Math.min(...ts), hi = Math.max(...ts), X = (i) => 8 + i * (284 / Math.max(1, hours.length - 1)), Y = (t) => 34 - (t - lo) / Math.max(1, hi - lo) * 24;
  return (
    <section ref={ref} className={`card weather k-${w ? sky(w.now.code)[1] : 'cloud'}${w && !w.now.day ? ' night' : ''}`}><header><h2>{it.name}</h2><button className="link" onClick={() => setEdit(true)}>Change</button></header>
      {!w ? <p className="none">{err || 'Looking at the sky…'}</p> : <><div className="w-now"><Sky code={w.now.code} day={w.now.day} size={62} /><b>{deg(w.now.t)}</b><span>{sky(w.now.code)[0]}<small>Feels like {deg(w.now.feels)}</small></span></div>
        {tall && hours.length > 2 && <div className="w-hours"><svg viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden><path d={'M' + hours.map((x, i) => `${X(i).toFixed(1)},${Y(x.t).toFixed(1)}`).join('L')} vectorEffect="non-scaling-stroke" /></svg><div>{hours.filter((_, i) => i % 3 === 0).map((x) => <span key={x.time}>{deg(x.t)}<small>{new Date(x.time).toLocaleTimeString(undefined, { hour: 'numeric' })}</small></span>)}</div></div>}
        <ul className="w-days">{w.days.slice(1, 5).map((d) => <li key={d.date} title={sky(d.code)[0]}><small>{new Date(d.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short' })}</small><Sky code={d.code} size={24} /><b>{deg(d.hi)}</b><i>{deg(d.lo)}</i></li>)}</ul></>}
    </section>
  );
}
