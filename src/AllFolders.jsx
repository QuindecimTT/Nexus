import { useEffect, useState } from 'react';
import { ChevronDown, FolderMinus } from 'lucide-react';
import { call, useLoad, useNexus } from './lib.jsx';
import { Btn } from './ui.jsx';

/** Which folders take part in "All pictures". The others are still under Folders. */
export function AllFolders() {
  const { state, run } = useNexus(), [open, setOpen] = useState(false), out = state.notInAll;
  const [folders] = useLoad(() => call('pictureFolders'), [state.leftOut.join('|')]), list = Array.isArray(folders) ? folders : [];
  useEffect(() => { if (!open) return; const f = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !e.target.closest('.all-folders')) setOpen(false); }; addEventListener('mousedown', f); addEventListener('keydown', f); return () => { removeEventListener('mousedown', f); removeEventListener('keydown', f); }; }, [open]);
  const above = (rel) => list.filter((f) => rel.startsWith(f.rel + '/'));
  return (
    <span className="opts all-folders"><Btn icon={FolderMinus} aria-expanded={open} onClick={() => setOpen(!open)}>{out.length ? `${out.length} ${out.length === 1 ? 'folder' : 'folders'} left out` : 'Choose folders'}<ChevronDown size={14} aria-hidden /></Btn>
      {open && <div className="opts-body" role="group" aria-label="Folders in All pictures"><p className="none">Only the checked folders show up in All pictures. The others stay under Folders.</p>
        <ul>{list.map((f) => { const up = above(f.rel), gone = up.some((a) => out.includes(a.rel)); return <li key={f.rel} style={{ paddingLeft: up.length * 20 }}><label className={gone ? 'off' : ''}><input type="checkbox" checked={!gone && !out.includes(f.rel)} disabled={gone} onChange={(e) => { const on = e.target.checked; run(() => call('skipInAll', f.rel, !on)); }} /><span title={f.rel}>{up.length ? f.rel.split('/').pop() : f.rel.replace(/^Pictures\//, '')}</span><small>{f.count.toLocaleString()}</small></label></li>; })}</ul>
        {out.length > 0 && <Btn onClick={() => run(() => call('skipInAll', null))}>Show every folder</Btn>}</div>}</span>
  );
}
