// Quick look: Space on a file shows it large, without opening anything. The arrows go on to the next one.
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import { KIND, KindIcon, bytes, call, docTitle, full, isVeiled, look, thumb, useNexus } from './lib.jsx';
import { Btn } from './ui.jsx';

function Inside({ e }) {
  const [text, set] = useState(null), [big, setBig] = useState(''), [kids, setKids] = useState(null), hidden = isVeiled(e);
  const reads = !e.dir && !hidden && (['doc', 'code'].includes(e.kind) || /\.(txt|md|csv|log|ini|json|xml|yml|yaml)$/i.test(e.name));
  useEffect(() => { let live = true; if (reads) call('glimpse', e.rel).then((t) => live && set(t), () => live && set({ none: true })); if (e.dir) call('list', e.rel).then((l) => live && setKids(l), () => live && setKids([])); return () => { live = false; }; }, []);
  if (hidden) return e.kind === 'image' || e.kind === 'video' ? <img src={thumb(e)} alt="" /> : <KindIcon kind={e.kind} size={150} />;
  if (e.kind === 'image') return <img src={full(e)} alt={e.name} />;
  if (e.kind === 'video' && /\.(mp4|webm|m4v)$/i.test(e.name)) return <video src={full(e)} controls autoPlay />;
  if (e.kind === 'audio') return <div className="pk-icon"><KindIcon kind="audio" size={120} /><audio src={full(e)} controls autoPlay /></div>;
  if (text?.html !== undefined) return <iframe sandbox="" title={e.name} srcDoc={`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src nexus: data:; style-src 'unsafe-inline'"><style>body{font:16px/1.65 'Segoe UI',sans-serif;max-width:780px;margin:44px auto;padding:0 34px;color:#1c1f26;background:#fff}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:5px 9px}</style>${text.html}`} />;
  if (text?.text !== undefined) return <pre>{text.text || 'This file is empty.'}</pre>;
  if (e.dir) return <div className="pk-dir"><KindIcon kind="folder" size={88} />{kids && <><b>{kids.length} {kids.length === 1 ? 'item' : 'items'}</b><ul>{kids.filter((k) => !k.hidden).slice(0, 24).map((k) => <li key={k.rel}><KindIcon kind={k.kind} size={16} />{k.name}</li>)}</ul></>}</div>;
  // Windows draws the first page of a PDF, a Word file and many others.
  return <><img className={big === 'yes' ? 'pk-page' : 'pk-wait'} src={look(e) + '&big'} alt="" onLoad={(x) => setBig(x.currentTarget.naturalWidth > 1 ? 'yes' : 'no')} onError={() => setBig('no')} />{big !== 'yes' && <div className="pk-icon"><KindIcon kind={e.kind} size={150} /></div>}</>;
}

export function Peek({ items, start, onMove, onClose }) {
  const { openEntry } = useNexus(), [i, set] = useState(start), box = useRef(), e = items[i];
  useEffect(() => { const was = document.activeElement; box.current.focus(); return () => was?.focus?.({ preventScroll: true }); }, []);
  const step = (d) => { const n = Math.max(0, Math.min(items.length - 1, i + d)); if (n !== i) { set(n); onMove?.(items[n]); } };
  const key = (x) => { x.stopPropagation(); if ([' ', 'Escape'].includes(x.key) && !x.target.closest('button')) { x.preventDefault(); onClose(); } if (['ArrowRight', 'ArrowDown'].includes(x.key)) { x.preventDefault(); step(1); } if (['ArrowLeft', 'ArrowUp'].includes(x.key)) { x.preventDefault(); step(-1); } if (x.key === 'Enter' && !x.target.closest('button')) { onClose(); openEntry(e); } };
  if (!e) return null;
  return <div className="peek" ref={box} tabIndex={-1} role="dialog" aria-label={`Quick look at ${e.name}`} onKeyDown={key} onMouseDown={(x) => x.target === box.current && onClose()}>
    <div className="pk-in"><header><KindIcon kind={e.kind} /><div><b>{e.kind === 'doc' ? docTitle(e.name) : e.name}</b><small>{(KIND[e.kind] || KIND.file)[1]}{e.dir ? '' : `, ${bytes(e.size)}`}, {new Date(e.mtime).toLocaleDateString(undefined, { dateStyle: 'medium' })}</small></div><span className="grow" />{items.length > 1 && <small>{i + 1} of {items.length}</small>}<Btn icon={ArrowUpRight} onClick={() => { onClose(); openEntry(e); }}>Open</Btn><Btn icon={X} kind="ghost" aria-label="Close" onClick={onClose} /></header>
      <div className={'pk-body k-' + e.kind} key={e.rel}><Inside e={e} /></div></div></div>;
}
