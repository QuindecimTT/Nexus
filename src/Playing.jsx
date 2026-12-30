// What is playing on this computer, in any program that tells Windows about it: browsers, Spotify, players and most others.
import { useEffect, useRef, useState } from 'react';
import { AudioLines, ExternalLink, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { call, iconUrl, useNexus } from './lib.jsx';
import { colorsFrom } from './palette.js';
import { span } from './calc.js';

const NAMES = [[/spotify/i, 'Spotify'], [/brave/i, 'Brave'], [/chrome/i, 'Chrome'], [/msedge|edge/i, 'Edge'], [/308046B0AF4A39CB|firefox/i, 'Firefox'], [/zune|music\.ui/i, 'Media Player'], [/vlc/i, 'VLC'], [/apple.*music/i, 'Apple Music'], [/tidal/i, 'TIDAL'], [/opera/i, 'Opera']];
export const playerName = (id = '') => NAMES.find(([r]) => r.test(id))?.[1] || id.replace(/\.exe$/i, '').split(/[!_\\/]/)[0].split('.').pop();

/** Asks every two seconds while the page can be seen. */
export function usePlaying(on) {
  const [m, set] = useState(null), again = useRef(() => {});
  useEffect(() => {
    if (!on) { set(null); return; }
    let live = true, t, fails = 0;
    const f = async () => { clearTimeout(t); if (!document.hidden) { try { const x = await call('playing'); fails = 0; if (live) set(x && (x.title || x.artist) ? { ...x, got: Date.now() } : null); } catch { if (++fails > 2) { if (live) set(null); return; } } } if (live) t = setTimeout(f, 2000); };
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

export function Seek({ m, onError }) {
  const [, tick] = useState(0), [held, hold] = useState(null);
  useEffect(() => { if (!m.playing) return; const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, [m.playing]);
  if (!(m.len > 1)) return null; const now = held ?? at(m), pc = now / m.len * 100;
  const go = (e) => { const r = e.currentTarget.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * m.len; };
  return <div className="seek"><span>{span(now)}</span><div className={m.seek ? 'can' : ''} role="slider" aria-label="Place in the song" aria-valuenow={Math.round(pc)} aria-valuemin={0} aria-valuemax={100} onPointerDown={(e) => { if (m.seek) { e.currentTarget.setPointerCapture(e.pointerId); hold(go(e)); } }} onPointerMove={(e) => held !== null && hold(go(e))} onPointerUp={(e) => { if (held === null) return; const to = go(e); call('playDo', 'seek', to).catch(onError); m.pos = to; m.age = 0; m.got = Date.now(); hold(null); }}><i style={{ width: pc + '%' }} /></div><span>{span(m.len)}</span></div>;
}

/** The card: the cover as a turning record, with its own light behind it. */
export function Playing({ m, again, colors, onError, open = true }) {
  const act = (what) => { call('playDo', what).then(again, onError); if (what === 'play' && m) { m.playing = !m.playing; again(); } }, c = colors || [];
  return (
    <section className={'card playing' + (m?.playing ? ' on' : '')} style={Object.fromEntries(c.map((v, i) => ['--p' + (i + 1), v]))} aria-label="Now playing">
      {m?.art && <img className="play-back" src={iconUrl(m.art)} alt="" aria-hidden />}
      <div className="disc" aria-hidden>{m?.art ? <img src={iconUrl(m.art)} alt="" draggable={false} key={m.art} /> : <AudioLines size={30} strokeWidth={1.4} />}<i /></div>
      <div className="play-main">
        <small>{m ? playerName(m.app) : 'Now playing'}{m?.playing && <span className="eq" aria-hidden><i /><i /><i /><i /></span>}{m && open && <button className="icon-btn" aria-label={`Go to ${playerName(m.app)}`} title={`Go to ${playerName(m.app)}`} onClick={() => call('playShow', m.app).catch(onError)}><ExternalLink size={13} /></button>}</small>
        <b title={m?.title}>{m?.title || 'Nothing is playing'}</b><span className="by">{m ? [m.artist, m.album].filter(Boolean).join(' · ') : 'Start a song or a video in any program.'}</span>
        {m && <Seek m={m} onError={onError} />}
        <div className="play-keys"><button aria-label="Previous" disabled={!m} onClick={() => act('prev')}><SkipBack size={17} fill="currentColor" /></button><button className="big" aria-label={m?.playing ? 'Pause' : 'Play'} onClick={() => (m ? act('play') : call('media', 'play').then(again, onError))}>{m?.playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}</button><button aria-label="Next" disabled={!m} onClick={() => act('next')}><SkipForward size={17} fill="currentColor" /></button></div>
      </div>
    </section>
  );
}
/** The same on the home page, sharing what the app already knows. */
export function PlayingCard() { const { playing, playAgain, cover, toast } = useNexus(); return <Playing m={playing} again={playAgain} colors={cover} onError={(e) => toast(e.message, true)} />; }
