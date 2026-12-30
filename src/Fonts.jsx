import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { call } from './lib.jsx';

/** Always offered. The first two come with Nexus. */
const USUAL = ['Figtree Variable', 'Lora Variable', 'Calibri', 'Arial', 'Segoe UI', 'Verdana', 'Georgia', 'Times New Roman', 'Cambria', 'Garamond', 'Comic Sans MS', 'Courier New', 'Consolas'];
const label = (f) => f.replace(/ Variable$/, ''), quoted = (f) => `'${f}'`;
/** Made of pictures instead of letters, so their own name could not be read in them. */
const SIGNS = /symbol|wingdings|webdings|marlett|mdl2|fluent icons|emoji|barcode|dingbats|\bicons?\b|bookshelf|ms outlook|ms reference specialty|\bmt extra\b/i;
const nameOf = (v) => String(v || '').split(',')[0].replace(/["']/g, '').trim();
let known = null; // asked once, because installed fonts rarely change

/** A list of every font on this computer, each name written in the font itself. */
export function FontPick({ value, onPick, usual = 'Default', width = 128 }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [all, setAll] = useState([]), ref = useRef(), list = useRef(), now = nameOf(value);
  useEffect(() => {
    if (!open) return; setQ('');
    let live = true; (known ||= call('fonts').catch(() => { known = null; return []; })).then((f) => live && setAll(f));
    const out = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); }; addEventListener('mousedown', out);
    return () => { live = false; removeEventListener('mousedown', out); };
  }, [open]);
  useEffect(() => { if (open) list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'center' }); }, [open, all]);
  const [first, rest] = useMemo(() => { const has = (f) => label(f).toLowerCase().includes(q.trim().toLowerCase()), low = new Set(USUAL.map((f) => f.toLowerCase())); return [USUAL.filter(has), all.filter((f) => !low.has(f.toLowerCase()) && has(f))]; }, [q, all]);
  const pick = (f) => { setOpen(false); onPick(f ? quoted(f) : ''); };
  const Row = (f) => <button key={f} type="button" role="option" aria-selected={f.toLowerCase() === now.toLowerCase()} title={label(f)} style={SIGNS.test(f) ? undefined : { fontFamily: `${quoted(f)}, var(--ui)` }} onClick={() => pick(f)}>{label(f)}</button>;
  const key = (e) => {
    if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); }
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); const f = first[0] || rest[0]; if (f) pick(f); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const b = [...list.current.querySelectorAll('button')], i = b.indexOf(document.activeElement); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length]?.focus(); }
  };
  return (
    <span className="font-pick" ref={ref} onKeyDown={open ? key : undefined}>
      <button type="button" className="font-now" aria-label="Font" aria-haspopup="listbox" aria-expanded={open} title={now ? label(now) : usual} style={{ width, fontFamily: now && !SIGNS.test(now) ? `${quoted(now)}, var(--ui)` : undefined }} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(!open)}><span>{now ? label(now) : usual}</span><ChevronDown size={13} aria-hidden /></button>
      {open && <div className="font-list"><label className="search-bar small"><Search size={14} aria-hidden /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a font" aria-label="Find a font" /></label>
        <div role="listbox" aria-label="Fonts" ref={list}>{!q && <button type="button" role="option" aria-selected={!now} onClick={() => pick('')}>{usual}</button>}{first.map(Row)}{rest.length > 0 && <h4>On this computer ({rest.length})</h4>}{rest.map(Row)}{!first.length && !rest.length && <p className="none">No font has that name.</p>}</div></div>}
    </span>
  );
}
