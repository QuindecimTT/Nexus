import { useEffect, useRef, useState } from 'react';
import { Film, Play } from 'lucide-react';
import { KindIcon, full, hasCover, isVeiled, look, thumb } from './lib.jsx';

const ext = (e) => e.rel.slice(e.rel.lastIndexOf('.') + 1).toLowerCase();
export const isVideo = (e) => /^(mp4|webm|mkv|mov|avi|m4v)$/.test(ext(e));
const playable = (e) => /^(mp4|webm|m4v)$/.test(ext(e)), mayMove = (url) => /\.(gif|webp)(\?|$)/i.test(url);

/** True once the element is on the screen; with `only`, false again when it leaves. */
function useNear(ref, only) {
  const [near, set] = useState(false);
  useEffect(() => { const o = new IntersectionObserver(([x]) => { if (x.isIntersecting) { set(true); if (!only) o.disconnect(); } else if (only) set(false); }, { rootMargin: '200px' }); o.observe(ref.current); return () => o.disconnect(); }, [only]);
  return near;
}

/** The first picture of a GIF, standing still. */
export function Still({ src, max = 480, ...rest }) {
  const ref = useRef(), near = useNear(ref);
  useEffect(() => {
    if (!near) return;
    const im = new Image(); let live = true;
    im.onload = () => { const c = ref.current; if (!live || !c) return; const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight, 1)); c.width = Math.max(1, im.naturalWidth * k); c.height = Math.max(1, im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); };
    im.src = src; return () => { live = false; };
  }, [src, near]);
  return <canvas ref={ref} width="1" height="1" aria-hidden {...rest} />;
}

function VideoArt({ e, play }) {
  const ref = useRef(), near = useNear(ref, true), [bad, setBad] = useState(0), able = playable(e) && !isVeiled(e) && !hasCover(e.rel);
  if (play && able) return <video ref={ref} src={near ? full(e) : undefined} autoPlay muted loop playsInline tabIndex={-1} />;
  // Windows makes the still. Where it cannot, the video itself shows its first picture.
  if (!bad) return <img ref={ref} src={thumb(e)} alt="" loading="lazy" draggable={false} onError={() => setBad(1)} />;
  return able ? <video ref={ref} src={near ? full(e) + '#t=0.1' : undefined} muted preload="metadata" playsInline tabIndex={-1} /> : <span ref={ref} className="no-art"><Film size={30} strokeWidth={1.4} /></span>;
}

/** The thumbnail of a picture or video. Nothing in it moves unless `play` is on. */
export function Art(p) { return <ArtOf key={p.e.rel + p.e.mtime} {...p} />; }
function ArtOf({ e, play, alt = '' }) {
  const [bad, setBad] = useState(false), fail = () => setBad(true); // damaged, or no picture at all
  if (bad) return <span className="no-art"><KindIcon kind="image" size={30} /></span>;
  if (isVideo(e)) return <VideoArt key={e.rel + !!play} e={e} play={play} />;
  const src = thumb(e), quiet = isVeiled(e) || hasCover(e.rel);
  if (mayMove(src)) return play && !quiet ? <img src={full(e)} alt={alt} loading="lazy" draggable={false} onError={fail} /> : <Still src={src} />;
  return <img src={src} alt={alt} loading="lazy" draggable={false} onError={fail} />;
}

const WINDOWS = /win/i.test(navigator.platform);
/** What Windows shows for a file or folder. Until that is there, and where there is none, the plain icon. */
export function Look(p) { return WINDOWS ? <WindowsLook key={p.e.rel + p.e.mtime} {...p} /> : <KindIcon kind={p.e.kind} size={p.size} />; }
function WindowsLook({ e, size }) {
  const [is, set] = useState('');
  return <>{is !== 'yes' && <KindIcon kind={e.kind} size={size} />}{is !== 'no' && <img className={'look' + (is ? ' on' : '')} src={look(e)} alt="" loading="lazy" draggable={false} onLoad={(x) => set(x.currentTarget.naturalWidth > 1 ? 'yes' : 'no')} onError={() => set('no')} />}</>;
}

/** What kind of moving thing this is, in the corner of its thumbnail. */
export const MoveMark = ({ e }) => (isVideo(e) || ext(e) === 'gif' ? <i className="move-mark">{isVideo(e) ? <Play size={11} fill="currentColor" /> : 'GIF'}</i> : null);
