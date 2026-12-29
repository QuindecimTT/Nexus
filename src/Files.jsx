import { useEffect, useRef, useState } from 'react';
import { ArrowDownAZ, ChevronRight, ExternalLink, FilePlus2, Folder, FolderOpen, FolderPlus, FolderInput, HardDriveUpload, Images, LayoutGrid, List, PackageOpen, Pencil, Pin, PinOff, Trash2, Upload } from 'lucide-react';
import { KIND, KindIcon, ago, bytes, call, thumb, useLoad, useNexus } from './lib.jsx';
import { Ask, Btn, Empty, MenuAt, Seg, useDrop } from './ui.jsx';

const SORTS = { name: ['Name', null], new: ['Newest', (a, b) => b.mtime - a.mtime], size: ['Largest', (a, b) => b.size - a.size], kind: ['Type', (a, b) => a.kind.localeCompare(b.kind)] };

export default function Files({ route }) {
  const { state, go, run, toast, confirm, openEntry, newDoc } = useNexus();
  const rel = route.rel || '';
  const [items, reload] = useLoad(() => call('list', rel), [rel]);
  const [view, setView] = useState(() => localStorage.view || 'grid');
  const [sort, setSort] = useState('name');
  const [sel, setSel] = useState(new Set());
  const [menu, setMenu] = useState(null);
  const [ask, setAsk] = useState(null);
  const [target, setTarget] = useState(null);
  const last = useRef();
  useEffect(() => { setSel(new Set()); }, [rel]);

  const add = (paths) => run(async () => { toast('Copying…'); const n = await call('import', paths, rel || 'Files'); toast(`${n.length} ${n.length === 1 ? 'item' : 'items'} added.`); if (!rel) go({ page: 'files', rel: 'Files' }); });
  const [over, drop] = useDrop(add);
  if (items?.error) return <div className="page"><Empty icon={Folder} title="This folder is gone" actions={<Btn onClick={() => go({ page: 'files' })}>Back to the library</Btn>}>{items.error}</Empty></div>;

  const cmp = SORTS[sort][1];
  const list = items ? (cmp ? [...items].sort((a, b) => b.dir - a.dir || cmp(a, b)) : items) : [];
  const crumbs = rel ? rel.split('/') : [];
  const click = (e, it, i) => {
    last.current ??= 0;
    if (e.ctrlKey) setSel((s) => { const n = new Set(s); n.has(it.rel) ? n.delete(it.rel) : n.add(it.rel); return n; });
    else if (e.shiftKey) { const [a, b] = [last.current, i].sort((x, y) => x - y); setSel(new Set(list.slice(a, b + 1).map((x) => x.rel))); return; }
    else setSel(new Set([it.rel]));
    last.current = i;
  };
  const trash = (rels) => { const locked = !rel && rels.some((r) => ['Documents', 'Gallery', 'Files'].includes(r)); confirm({ title: rels.length > 1 ? `Delete ${rels.length} items?` : `Delete “${rels[0].split('/').pop()}”?`, text: locked ? 'This is one of the main library folders and everything in it will go too. You can restore it from the Recycle Bin.' : 'You can restore it from the Recycle Bin.', ok: 'Move to Recycle Bin', onDone: () => run(async () => { await call('trash', rels); setSel(new Set()); toast('Moved to the Recycle Bin.'); reload(); }) }); };
  const move = (rels, dest) => run(async () => { await call('move', rels, dest); setSel(new Set()); toast(`Moved to ${dest.split('/').pop() || 'Library'}.`); reload(); });
  const rename = (it) => setAsk({ title: 'Rename', label: 'New name', value: it.name, onDone: (v) => run(async () => { await call('rename', it.rel, v); reload(); }) });
  const ctx = (e, it) => {
    e.preventDefault(); e.stopPropagation();
    const many = it && sel.has(it.rel) && sel.size > 1 ? [...sel] : null;
    if (it && !many) setSel(new Set([it.rel]));
    const items = !it ? [['New folder', FolderPlus, mk], ['Add files', Upload, pick], ['Open in Explorer', ExternalLink, () => run(() => call('openLibrary', rel))]]
      : many ? [[`Delete ${many.length} items`, Trash2, () => trash(many), true]]
        : [['Open', FolderOpen, () => openEntry(it)],
          ...(/\.zip$/i.test(it.name) ? [['Unpack to gallery', Images, () => unzip(it, 'Gallery')], ['Unpack here', PackageOpen, () => unzip(it, rel)]] : []),
          ...(it.dir ? [['View as photo album', Images, () => go({ page: 'gallery', album: it.rel })]] : []),
          [state.pins.includes(it.rel) ? 'Unpin from home' : 'Pin to home', state.pins.includes(it.rel) ? PinOff : Pin, () => run(() => call('togglePin', it.rel))],
          ['Rename', Pencil, () => rename(it)], ['Show in Explorer', ExternalLink, () => run(() => call('reveal', it.rel))], null, ['Delete', Trash2, () => trash([it.rel]), true]];
    setMenu({ x: e.clientX, y: e.clientY, items });
  };
  const mk = () => setAsk({ title: 'New folder', label: 'Folder name', value: 'New folder', ok: 'Create', onDone: (v) => run(async () => { await call('mkdir', rel, v); reload(); }) });
  const pick = () => run(async () => { const p = await call('pickFiles'); if (p.length) add(p); });
  const unzip = (it, dest) => run(async () => { const r = await call('unzipHere', it.rel, dest); toast('Unpacked.'); if (dest === 'Gallery') go({ page: 'gallery', album: r }); else reload(); });
  const key = (e) => {
    if (e.target.closest('input,dialog')) return;
    if (e.key === 'Delete' && sel.size) trash([...sel]);
    if (e.key === 'F2' && sel.size === 1) rename(list.find((x) => sel.has(x.rel)));
    if (e.key === 'Backspace' && rel) go({ page: 'files', rel: crumbs.slice(0, -1).join('/') });
    if (e.ctrlKey && e.key === 'a') { e.preventDefault(); setSel(new Set(list.map((x) => x.rel))); }
  };
  const dropOn = (dest) => ({
    onDragOver: (e) => { if (e.dataTransfer.types.includes('nexus/files')) { e.preventDefault(); e.stopPropagation(); setTarget(dest); } },
    onDragLeave: () => setTarget(null),
    onDrop: (e) => { const d = e.dataTransfer.getData('nexus/files'); if (d) { e.preventDefault(); e.stopPropagation(); setTarget(null); const r = JSON.parse(d).filter((x) => x !== dest); if (r.length) move(r, dest); } },
  });

  return (
    <div className={'page files' + (over ? ' dropping' : '')} {...drop} onKeyDown={key} tabIndex={-1} onContextMenu={(e) => ctx(e)} onClick={(e) => e.target === e.currentTarget && setSel(new Set())}>
      <header className="page-head"><div><h1>Files</h1>
        <nav className="crumbs" aria-label="Folder path"><button className={target === '' ? 'target' : ''} {...dropOn('')} onClick={() => go({ page: 'files' })}>Library</button>{crumbs.map((c, i) => { const p = crumbs.slice(0, i + 1).join('/'); return <span key={p}><ChevronRight size={14} aria-hidden /><button className={target === p ? 'target' : ''} {...dropOn(p)} onClick={() => go({ page: 'files', rel: p })}>{c}</button></span>; })}</nav></div>
        <div className="row">
          <label className="select"><ArrowDownAZ size={16} aria-hidden /><select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">{Object.entries(SORTS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <Seg label="View" value={view} onChange={(v) => { setView(v); localStorage.view = v; }} options={[['grid', <LayoutGrid key="g" size={16} aria-label="Grid" />], ['list', <List key="l" size={16} aria-label="List" />]]} />
          <Btn icon={FolderPlus} onClick={mk}>New folder</Btn>
          <Btn icon={FolderInput} onClick={() => run(async () => { const p = await call('pickFolder'); if (p.length) add(p); })}>Add folder</Btn>
          <Btn icon={Upload} kind="primary" onClick={pick}>Add files</Btn>
        </div></header>
      {items && !list.length ? <Empty icon={HardDriveUpload} title="This folder is empty" actions={<><Btn icon={Upload} onClick={pick}>Add files</Btn><Btn icon={FilePlus2} onClick={newDoc}>New document</Btn></>}>Drag anything here from Explorer. Nexus keeps its own copy and leaves your original alone.</Empty>
        : <div className={'entries ' + view}>
          {list.map((it, i) => (
            <div key={it.rel} role="button" tabIndex={0} className={'entry' + (sel.has(it.rel) ? ' sel' : '') + (target === it.rel ? ' target' : '')} draggable title={it.name}
              onDragStart={(e) => { const r = sel.has(it.rel) ? [...sel] : [it.rel]; e.dataTransfer.setData('nexus/files', JSON.stringify(r)); e.dataTransfer.effectAllowed = 'move'; }}
              {...(it.dir ? dropOn(it.rel) : {})} onClick={(e) => click(e, it, i)} onDoubleClick={() => openEntry(it)} onKeyDown={(e) => { if (e.key === 'Enter') openEntry(it); }} onContextMenu={(e) => ctx(e, it)}>
              <span className={'pic k-' + it.kind}>{it.kind === 'image' ? <img src={thumb(it)} alt="" loading="lazy" draggable={false} /> : <KindIcon kind={it.kind} size={view === 'grid' ? 38 : 20} />}</span>
              <b>{it.name}</b><small>{it.dir ? `${it.count} ${it.count === 1 ? 'item' : 'items'}` : bytes(it.size)}</small>
              {view === 'list' && <><small>{KIND[it.kind]?.[1]}</small><small>{ago(it.mtime)}</small></>}
              {state.pins.includes(it.rel) && <Pin className="pinned" size={13} aria-label="Pinned" />}
            </div>
          ))}
        </div>}
      {sel.size > 1 && <div className="selbar">{sel.size} selected<Btn icon={Trash2} kind="danger" onClick={() => trash([...sel])}>Delete</Btn><Btn onClick={() => setSel(new Set())}>Clear</Btn></div>}
      {menu && <MenuAt {...menu} onClose={() => setMenu(null)} />}{ask && <Ask {...ask} onClose={() => setAsk(null)} />}
    </div>
  );
}
