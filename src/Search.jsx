import { useEffect, useRef, useState } from 'react';
import { Search as SearchIcon, FolderOpen, Globe, X } from 'lucide-react';
import { AppArt, KIND, KindIcon, call, docTitle, useNexus } from './lib.jsx';

const FILTERS = [['all', 'All'], ['app', 'Programs'], ['doc', 'Documents'], ['image', 'Images'], ['folder', 'Folders'], ['other', 'Other']];
const inFilter = (h, f) => f === 'all' || (f === 'other' ? !['app', 'doc', 'image', 'folder'].includes(h.kind) : h.kind === f);

function Mark({ text, q }) {
  const words = q.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return text;
  return text.split(new RegExp(`(${words.join('|')})`, 'ig')).map((s, i) => (i % 2 ? <mark key={i}>{s}</mark> : s));
}

export function Search({ autoFocus, onDone, inputRef }) {
  const { openHit, run } = useNexus();
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [filter, setFilter] = useState('all');
  const [at, setAt] = useState(0);
  const box = useRef(), own = useRef();
  const input = inputRef || own;

  useEffect(() => { if (autoFocus) input.current.focus(); }, []);
  useEffect(() => {
    if (!q.trim()) { setRes(null); return; }
    let live = true;
    const t = setTimeout(() => call('search', q).then((r) => { if (live) { setRes(r); setAt(0); } }), 90);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  useEffect(() => { box.current?.querySelector('[data-on=true]')?.scrollIntoView({ block: 'nearest' }); }, [at]);

  const hits = res ? res.hits.filter((h) => inFilter(h, filter)) : [];
  const close = () => { setQ(''); setRes(null); setFilter('all'); input.current?.blur(); onDone?.(); };
  const go = (h) => { if (!h) run(() => call('webSearch', q)); else openHit(h); close(); };
  const key = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (!res) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(a + 1, hits.length)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)); }
    if (e.key === 'Enter') { e.preventDefault(); go(hits[at]); }
  };

  return (
    <div className={'search' + (res ? ' open' : '')} onKeyDown={key}>
      <label className="search-bar">
        <SearchIcon size={20} strokeWidth={1.8} aria-hidden />
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search programs, files, folders and documents" aria-label="Search" spellCheck={false} />
        {q ? <button type="button" className="icon-btn" aria-label="Clear search" onClick={() => { setQ(''); input.current.focus(); }}><X size={16} /></button> : <kbd>Ctrl K</kbd>}
      </label>
      {res && (
        <div className="results" ref={box} onMouseDown={(e) => e.preventDefault()}>
          <div className="chips">{FILTERS.map(([k, t]) => { const n = res.hits.filter((h) => inFilter(h, k)).length; return (k === 'all' || n > 0) && <button key={k} type="button" aria-pressed={filter === k} onClick={() => { setFilter(k); setAt(0); }}>{t}<i>{n}</i></button>; })}</div>
          <div className="hits">
            {!hits.length && <p className="none">{res.building ? 'Still reading your folders. Try again in a moment.' : `Nothing on this computer matches “${q}”.`}</p>}
            {hits.map((h, i) => (
              <div key={(h.path || '') + h.id + i} className="hit" data-on={i === at} onMouseMove={() => at !== i && setAt(i)} onClick={() => go(h)}>
                {h.source === 'shortcut' ? <AppArt app={{ name: h.name, icon: h.icon }} size={34} /> : <span className="kind"><KindIcon kind={h.kind} /></span>}
                <div><b><Mark text={h.kind === 'doc' ? docTitle(h.name) : h.name} q={q} /></b><small>{h.snippet ? <Mark text={h.snippet} q={q} /> : h.path || 'On your task list'}</small></div>
                <em>{h.source === 'shortcut' ? 'Your icon' : KIND[h.kind]?.[1] || 'File'}</em>
                {h.path && !/^\w+:\/\//.test(h.path) && <button type="button" className="icon-btn" title="Show in Explorer" aria-label="Show in Explorer" onClick={(e) => { e.stopPropagation(); run(() => call('reveal', h.path)); }}><FolderOpen size={16} /></button>}
              </div>
            ))}
            <div className="hit web" data-on={at === hits.length} onMouseMove={() => setAt(hits.length)} onClick={() => go(null)}><span className="kind"><Globe size={18} strokeWidth={1.7} /></span><div><b>Search the web for “{q}”</b></div></div>
          </div>
        </div>
      )}
    </div>
  );
}
