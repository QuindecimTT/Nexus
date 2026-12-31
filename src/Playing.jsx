// What is playing on this computer, in any program that tells Windows about it: browsers, Spotify, players and most others.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AudioLines, ExternalLink, Heart as Heart1, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { call, iconUrl, useNexus } from './lib.jsx';
import { colorsFrom } from './palette.js';
import { span } from './calc.js';

const NAMES = [[/spotify/i, 'Spotify'], [/brave/i, 'Brave'], [/chrome/i, 'Chrome'], [/msedge|edge/i, 'Edge'], [/308046B0AF4A39CB|firefox/i, 'Firefox'], [/zune|music\.ui/i, 'Media Player'], [/vlc/i, 'VLC'], [/apple.*music/i, 'Apple Music'], [/tidal/i, 'TIDAL'], [/opera/i, 'Opera']];
export const playerName = (id = '') => NAMES.find(([r]) => r.test(id))?.[1] || id.replace(/\.exe$/i, '').split(/[!_\\/]/)[0].split('.').pop();

/** Asks every two seconds while the page can be seen, and less often while Windows does not answer. */
export function usePlaying(on) {
  const [m, set] = useState(null), again = useRef(() => {});
  useEffect(() => {
    if (!on) { set(null); return; }
    let live = true, t, fails = 0;
    const f = async () => { clearTimeout(t); if (!document.hidden) { try { const x = await call('playing'); fails = 0; if (live) set(x && (x.title || x.artist) ? { ...x, got: Date.now() } : null); } catch { if (++fails > 2 && live) set(null); } } if (live) { clearTimeout(t); t = setTimeout(f, fails > 2 ? 15000 : 2000); } };
    again.current = f; f(); document.addEventListener('visibilitychange', f); return () => { live = false; clearTimeout(t); document.removeEventListener('visibilitychange', f); };
  }, [on]);
  return [m, () => setTimeout(() => again.current(), 250)];
}
/** The colors of the cover, or null. */
export function useCover(art) {
  const [c, set] = useState(null);
  useEffect(() => { if (!art) { set(null); return; } let live = true; colorsFrom(iconUrl(art)).then((x) => live && set(x), () => live && set(null)); return () => { live = false; }; }, [art]);
  return c;
}
const at = (m) => Math.min(m.len, m.pos + (m.playing ? (m.age || 0) + (Date.now() - m.got) / 1000 : 0));

/** The song as a wave: always the same one for the same song. What has been played is lit. */
const wave = (text, n) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); const r = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) / 4294967296; }, a = r() * 9, b = r() * 9; return Array.from({ length: n }, (_, i) => { const x = i / n, body = .5 + .27 * Math.sin(x * 11 + a) + .2 * Math.sin(x * 27 + b), ends = Math.min(1, .3 + x * 9, .3 + (1 - x) * 9); return Math.max(.12, Math.min(1, (body * .7 + r() * .42) * ends)); }); };
const BARS = 46;
function Wave({ m, onError }) {
  const [, tick] = useState(0), [held, hold] = useState(null), bars = useMemo(() => wave(m.title + '|' + m.artist, BARS), [m.title, m.artist]);
  useEffect(() => { if (!m.playing) return; const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, [m.playing]);
  const long = m.len > 1, now = long ? held ?? at(m) : 0, on = long ? now / m.len : 1;
  const where = (e) => { const r = e.currentTarget.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * m.len; }, go = (to) => { call('playDo', 'seek', to).catch(onError); m.pos = to; m.age = 0; m.got = Date.now(); hold(null); };
  return <div className={'wave' + (long ? '' : ' live')}>
    <div className={'wave-in' + (m.seek && long ? ' can' : '')} {...(long && { role: 'slider', tabIndex: m.seek ? 0 : -1, 'aria-label': 'Place in the song', 'aria-valuenow': Math.round(on * 100), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuetext': span(now) })} onKeyDown={(e) => { const d = { ArrowRight: 5, ArrowLeft: -5 }[e.key]; if (d && m.seek) { e.preventDefault(); go(Math.max(0, Math.min(m.len, now + d))); } }}
      onPointerDown={(e) => { if (m.seek && long) { e.currentTarget.setPointerCapture(e.pointerId); hold(where(e)); } }} onPointerMove={(e) => held !== null && hold(where(e))} onPointerUp={(e) => held !== null && go(where(e))}>
      {bars.map((h, i) => { const x = (i + .5) / BARS; return <i key={i} className={x <= on ? 'lit' : ''} style={{ '--h': h, '--i': i, '--x': x }} />; })}</div>
    {long && <p><span>{span(now)}</span><span>{span(m.len)}</span></p>}</div>;
}
function Heart({ m, again, onError }) {
  const [on, set] = useState(m.like.on), [hit, setHit] = useState(0), [busy, setBusy] = useState(false); useEffect(() => { if (!busy) set(m.like.on); }, [m.like.on, m.title, m.artist, busy]);
  const press = async () => { if (busy) return; const was = on; setBusy(true); set(!was); if (!was) setHit((n) => n + 1); try { const r = await call('playLike', { app: m.app, title: m.title, artist: m.artist }); set(r.on); again(); } catch (e) { set(was); onError(e); } setTimeout(() => setBusy(false), 1200); };
  return <button className={'heart' + (on ? ' on' : '')} aria-pressed={on} aria-label={on ? 'Liked. Take it back' : 'Like this song'} title={m.like.sure ? (on ? 'In your Liked Songs' : 'Add to your Liked Songs') : 'Like or unlike in Spotify'} onClick={press}><Heart1 size={19} fill={on ? 'currentColor' : 'none'} key={'h' + hit} />{hit > 0 && <span className="sparks" key={hit} aria-hidden>{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ '--a': i * 40 + 'deg' }} />)}</span>}</button>;
}

/** The card: the cover fills it, and the song runs along as a wave in its colors. */
export function Playing({ m, again, colors, onError, open = true }) {
  const act = (what) => { call('playDo', what).then(again, onError); if (what === 'play' && m) { m.playing = !m.playing; again(); } }, c = colors || [], el = useRef();
  const lean = (e) => { const r = el.current.getBoundingClientRect(); el.current.style.setProperty('--mx', ((e.clientX - r.x) / r.width - .5).toFixed(3)); el.current.style.setProperty('--my', ((e.clientY - r.y) / r.height - .5).toFixed(3)); }, still = () => { el.current.style.setProperty('--mx', 0); el.current.style.setProperty('--my', 0); };
  return (
    <section ref={el} className={'card playing' + (m?.playing ? ' on' : '') + (m ? '' : ' quiet')} style={Object.fromEntries(c.map((v, i) => ['--p' + (i + 1), v]))} aria-label="Now playing" onMouseMove={lean} onMouseLeave={still}>
      <div className="p-art" aria-hidden>{m?.art ? <img src={iconUrl(m.art)} alt="" draggable={false} key={m.art} /> : <AudioLines strokeWidth={.7} />}</div><i className="p-shade" aria-hidden />
      <header>{<span className="p-from">{m ? playerName(m.app) : 'Now playing'}{m?.playing && <span className="eq" aria-hidden><i /><i /><i /><i /></span>}</span>}{m && open && <button className="p-go" aria-label={`Go to ${playerName(m.app)}`} title={`Go to ${playerName(m.app)}`} onClick={() => call('playShow', m.app).catch(onError)}><ExternalLink size={14} /></button>}</header>
      <div className="p-low" key={m ? m.title + m.artist : ''}>
        <b title={m?.title}>{m?.title || 'Nothing is playing'}</b><span className="by">{m ? [m.artist, m.album].filter(Boolean).join(' · ') : 'Start a song or a video in any program.'}</span></div>
      {m && <Wave m={m} onError={onError} />}
      <div className="p-keys"><span>{m?.like && <Heart m={m} again={again} onError={onError} />}</span><button aria-label="Previous" disabled={!m} onClick={() => act('prev')}><SkipBack size={18} fill="currentColor" /></button><button className="big" aria-label={m?.playing ? 'Pause' : 'Play'} onClick={() => (m ? act('play') : call('media', 'play').then(again, onError))}>{m?.playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button><button aria-label="Next" disabled={!m} onClick={() => act('next')}><SkipForward size={18} fill="currentColor" /></button><span /></div>
    </section>
  );
}
/** The same on the home page, sharing what the app already knows. */
export function PlayingCard() { const { playing, playAgain, cover, toast } = useNexus(); return <Playing m={playing} again={playAgain} colors={cover} onError={(e) => toast(e.message, true)} />; }
