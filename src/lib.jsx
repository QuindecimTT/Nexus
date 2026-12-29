import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { AppWindow, File, FileText, Folder, Image, Film, Music, Archive, FileType, FileSpreadsheet, Code2, CheckSquare } from 'lucide-react';

export const nx = window.nexus;
export const call = nx.call;
export const Ctx = createContext(null);
export const useNexus = () => useContext(Ctx);

export const ACCENTS = {
  ice: ['Ice', '#5cc8ff'], iris: ['Iris', '#9a8cff'], rose: ['Rose', '#ff74c2'], coral: ['Coral', '#ff7468'],
  sun: ['Sun', '#ffc956'], mint: ['Mint', '#45e3aa'], moon: ['Moon', '#e6ebf4'],
};
export const applyAccent = (a) => document.documentElement.style.setProperty('--accent', (ACCENTS[a] || ACCENTS.ice)[1]);

const enc = (rel) => rel.split('/').map(encodeURIComponent).join('/');
export const thumb = (e) => `nexus://thumb/${enc(e.rel)}?v=${Math.round(e.mtime || 0)}`;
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
  return { h: h24 ? String(h).padStart(2, '0') : String(h % 12 || 12), m: String(d.getMinutes()).padStart(2, '0'), ap: h24 ? '' : h < 12 ? 'AM' : 'PM' };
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
    <span className={'art' + (app.icon ? ' own' : '')} style={{ width: size, height: size, '--h': hue }}>
      {src ? <img src={iconUrl(src)} alt="" draggable={false} /> : <b style={{ fontSize: size * 0.42 }}>{(app.name || '?').trim()[0]?.toUpperCase()}</b>}
    </span>
  );
}

export function Logo({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <ellipse cx="16" cy="16" rx="14" ry="6.4" stroke="currentColor" strokeWidth="1.5" opacity=".45" transform="rotate(-32 16 16)" />
      <ellipse cx="16" cy="16" rx="14" ry="6.4" stroke="currentColor" strokeWidth="1.5" opacity=".45" transform="rotate(32 16 16)" />
      <circle cx="16" cy="16" r="4.2" fill="var(--accent)" />
      <circle cx="27.9" cy="8.6" r="2.1" fill="currentColor" /><circle cx="4.1" cy="8.6" r="2.1" fill="currentColor" />
    </svg>
  );
}
