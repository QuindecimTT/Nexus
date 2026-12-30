import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { AppWindow, File, FileText, Folder, Image, Film, Music, Archive, FileType, FileSpreadsheet, Code2, CheckSquare } from 'lucide-react';

export const nx = window.nexus;
export const call = nx.call;
export const Ctx = createContext(null);
export const useNexus = () => useContext(Ctx);

const enc = (rel) => rel.split('/').map(encodeURIComponent).join('/');
// Which thumbnails are blurred or replaced. The app sets this whenever its state changes.
let looks = { veiled: [], covers: {} };
export const setThumbs = (s) => { looks = s; };
export const hasCover = (rel) => !!looks.covers[rel];
const inVeil = (rel) => looks.veiled.some((v) => rel === v || rel.startsWith(v + '/'));
/** Takes an address, or an entry. An entry marked `clear` is seen inside its blurred folder, so only its own blur counts. */
export const isVeiled = (e) => (e.clear ? looks.veiled.includes(e.rel) : inVeil(e.rel ?? e));
export const look = (e) => `nexus://look/${enc(e.rel)}?v=${Math.round(e.mtime || 0)}`;
export const thumb = (e) => { const own = looks.covers[e.rel], veil = isVeiled(e) ? '&veil=1' : e.clear ? '&clear=1' : ''; return own ? `nexus://icon/${own}?own${veil}` : `nexus://thumb/${enc(e.rel)}?v=${Math.round(e.mtime || 0)}${veil}`; };
export const full = (e) => `nexus://file/${enc(e.rel)}?v=${Math.round(e.mtime || 0)}`;
export const iconUrl = (name) => `nexus://icon/${name}`;

export const KIND = {
  app: [AppWindow, 'Program', '#5cc8ff'], folder: [Folder, 'Folder', '#ffc956'], doc: [FileText, 'Document', '#8fb4ff'], image: [Image, 'Image', '#ff74c2'],
  video: [Film, 'Video', '#ff7468'], audio: [Music, 'Audio', '#45e3aa'], archive: [Archive, 'Archive', '#c8a27a'], pdf: [FileType, 'PDF', '#ff7468'],
  office: [FileSpreadsheet, 'Office file', '#45e3aa'], code: [Code2, 'Code', '#9a8cff'], file: [File, 'File', '#8a94a8'], task: [CheckSquare, 'Task', '#45e3aa'],
};
export function KindIcon({ kind, size = 18 }) {
  const [I, , c] = KIND[kind] || KIND.file;
  return <I size={size} color={c} strokeWidth={1.7} aria-hidden />;
}

export const bytes = (n) => { if (!n) return '0 KB'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; const i = Math.min(4, Math.floor(Math.log2(n) / 10)); const v = n / 1024 ** i; return `${v >= 100 || i < 2 ? Math.round(v) : v.toFixed(1)} ${u[i]}`; };
export const ago = (t) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  if (s < 172800) return 'yesterday'; if (s < 604800) return `${Math.floor(s / 86400)} days ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
};
export const docTitle = (n) => n.replace(/\.(html?|md|markdown|txt)$/i, '');

export function useClock() {
  const [t, set] = useState(new Date());
  useEffect(() => { let h; const tick = () => { set(new Date()); h = setTimeout(tick, 1000 - (Date.now() % 1000)); }; h = setTimeout(tick, 1000 - (Date.now() % 1000)); return () => clearTimeout(h); }, []);
  return t;
}
export function timeParts(d, h24) {
  const h = d.getHours();
  return { s: String(d.getSeconds()).padStart(2, '0'), h: h24 ? String(h).padStart(2, '0') : String(h % 12 || 12), m: String(d.getMinutes()).padStart(2, '0'), ap: h24 ? '' : h < 12 ? 'AM' : 'PM' };
}
export const longDate = (d) => d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

/** Load something and reload it whenever `deps` or the library change. */
export function useLoad(fn, deps, { library = true } = {}) {
  const [v, set] = useState(null);
  const latest = useRef(0);
  const load = useCallback(async () => { const n = ++latest.current; try { const r = await fn(); if (n === latest.current) set(r); } catch (e) { if (n === latest.current) set({ error: e.message }); } }, deps);
  useEffect(() => { load(); return library ? nx.on('library', load) : undefined; }, [load]);
  return [v, load];
}

/** The picture for a program icon: own image, the program's icon, or its initial. */
export function AppArt({ app, size = 56 }) {
  const src = app.icon || app.auto;
  const hue = [...(app.name || '?')].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <span className={'art' + (app.icon ? ' own' : '')} style={{ width: size, height: size, '--h': hue, ...(!src && { '--c': `hsl(${hue} 85% 62%)` }) }}>
      {src ? <img src={iconUrl(src)} alt="" draggable={false} style={app.zoom && app.zoom !== 1 ? { transform: `scale(${app.zoom})`, ...(app.zoom < 1 && { objectFit: 'contain' }) } : undefined} /> : <b style={{ fontSize: size * 0.42 }}>{(app.name || '?').trim()[0]?.toUpperCase()}</b>}
    </span>
  );
}

/** The atom. Its electrons travel along their own orbits while the pointer is over it, or over anything with .atom-on. */
export function Logo({ size = 30 }) {
  return (
    <svg className="atom" width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden>
      {[0, 60, 120].map((d, i) => <g key={d} transform={`rotate(${d} 20 20)`}><ellipse cx="20" cy="20" rx="17.5" ry="6.6" stroke={`var(--c${i + 1})`} strokeWidth="1.35" opacity=".75" /><circle className={'e e' + i} r="2.1" fill="#fff" /></g>)}
      <circle className="nucleus" cx="20" cy="20" r="4.3" fill="var(--accent)" />
    </svg>
  );
}
