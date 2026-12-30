import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  ArrowDownAZ, ArrowLeft, ArrowRight, ArrowUp, ChevronRight, ClipboardPaste, Copy, ExternalLink, Eye, EyeOff, FileArchive, FilePlus2, Folder, FolderInput, FolderOpen, FolderPlus, FolderSync, HardDrive, HardDriveUpload, Images, Info, Link2, Monitor, PackageOpen, PanelLeft, PanelRight, Pencil, Pin, PinOff, Plus, RefreshCw, Scissors, Search, SlidersHorizontal, SquareTerminal, Trash2, Unplug, Upload, X, AppWindow, ChartPie } from 'lucide-react';
import { isVeiled, KIND, KindIcon, ago, bytes, call, full, nx, thumb, useLoad, useNexus } from './lib.jsx';
import { Art, Look, Still } from './Moving.jsx';
import { useLasso } from './Lasso.jsx';
import { backgroundRow, bluetoothRow } from './Send.jsx';
import { Ask, Btn, Empty, MenuAt, Modal, Seg, Switch, useDrop } from './ui.jsx';
import { SyncMark, stopSync } from './Sync.jsx';
import { tabName } from './Tabs.jsx';

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;
const ext = (e) => (e.dir ? '' : (/\.([^.]+)$/.exec(e.name)?.[1] || '').toLowerCase());
const typeName = (e) => (e.dir ? 'Folder' : ['file', 'code', 'office'].includes(e.kind) && ext(e) ? `${ext(e).toUpperCase()} file` : KIND[e.kind]?.[1] || 'File');
export const SORTS = { name: ['Name', (a, b) => byName(a.name, b.name)], modified: ['Date modified', (a, b) => a.mtime - b.mtime], created: ['Date created', (a, b) => a.ctime - b.ctime], type: ['Type', (a, b) => typeName(a).localeCompare(typeName(b))], size: ['Size', (a, b) => a.size - b.size] };
export const VIEWS = { large: 'Large icons', medium: 'Medium icons', small: 'Small icons', tiles: 'Tiles', list: 'List', details: 'Details' };
/** The same names and borders as in Explorer, where a week starts on Sunday. */
const DATES = ['Today', 'Yesterday', 'Earlier this week', 'Last week', 'Earlier this month', 'Last month', 'Earlier this year', 'A long time ago'];
function dateGroup(t) {
  const n = new Date(), day = (y, m, d) => new Date(y, m, d).getTime(), [y, m, d, w] = [n.getFullYear(), n.getMonth(), n.getDate(), n.getDay()];
  const from = [day(y, m, d), day(y, m, d - 1), day(y, m, d - w), day(y, m, d - w - 7), day(y, m, 1), day(y, m - 1, 1), day(y, 0, 1)], i = from.findIndex((x) => t >= x);
  return DATES[i < 0 ? 7 : i];
}
const SIZES = ['Huge, over 1 GB', 'Large, under 1 GB', 'Medium, under 100 MB', 'Small, under 10 MB', 'Tiny, under 100 KB', 'Folders'];
export const GROUPS = {
  none: ['None'], type: ['Type', typeName], letter: ['First letter', (e) => (/\p{L}/u.test(e.name[0]) ? e.name[0].toUpperCase() : '0-9 and symbols')],
  date: ['Date modified', (e) => dateGroup(e.mtime), DATES, 'modified'],
  size: ['Size', (e) => (e.dir ? 'Folders' : e.size < 1e5 ? 'Tiny, under 100 KB' : e.size < 1e6 * 10 ? 'Small, under 10 MB' : e.size < 1e8 ? 'Medium, under 100 MB' : e.size < 1e9 ? 'Large, under 1 GB' : 'Huge, over 1 GB'), SIZES, 'size'],
};
const when = (t) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const parentOf = (rel) => rel.split('/').slice(0, -1).join('/');
export const clip = { cut: false, rels: [] }; // what was cut or copied, shared by Files and This PC

/** Downloads keeps an order of its own, so changing it there leaves every other folder alone. */
const Own = createContext(false), OWN = { sort: 'dlSort', desc: 'dlDesc', group: 'dlGroup' };
const ownOptions = (f, own) => (own ? { ...f, sort: f.dlSort, desc: f.dlDesc, group: f.dlGroup } : f), ownPatch = (p, own) => (own ? Object.fromEntries(Object.entries(p).map(([k, v]) => [OWN[k] || k, v])) : p);
const useOptions = () => { const { state, run } = useNexus(), own = useContext(Own); return [ownOptions(state.settings.files, own), (p) => run(() => call('settings', { files: ownPatch(p, own) }))]; };
function OptPick({ k, label, options }) { const [f, save] = useOptions(); return <label className="opt"><span>{label}</span><select value={f[k]} onChange={(e) => save({ [k]: e.target.value })}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>; }
function OptFlip({ k, label }) { const [f, save] = useOptions(); return <div className="opt"><span>{label}</span><Switch label={label} on={f[k]} onChange={(v) => save({ [k]: v })} /></div>; }

/** The options menu, also shown as a section in Settings. */
export function FileOptions() {
  const [f, save] = useOptions(), own = useContext(Own);
  return <>
    {own && <p className="none">Downloads keeps its own order. Other folders do not change.</p>}
    <OptPick k="view" label="View" options={Object.entries(VIEWS)} /><OptPick k="sort" label="Sort by" options={Object.entries(SORTS).map(([k, v]) => [k, v[0]])} />
    <div className="opt"><span>Order</span><Seg label="Order" value={f.desc} onChange={(v) => save({ desc: v })} options={[[false, 'Ascending'], [true, 'Descending']]} /></div>
    <OptPick k="group" label="Group by" options={Object.entries(GROUPS).map(([k, v]) => [k, v[0]])} />
    <OptPick k="folders" label="Folders" options={[['windows', 'Like Windows'], ['first', 'Always first'], ['mixed', 'Between the files']]} /><OptFlip k="ext" label="File name extensions" /><OptFlip k="hidden" label="Hidden items" /><OptFlip k="thumbs" label="Thumbnails" /><OptFlip k="autoplay" label="Play GIFs and videos" />
    <OptFlip k="singleClick" label="Open with a single click" /><OptFlip k="tree" label="Folder tree" /><OptFlip k="preview" label="Preview pane" />
    <OptPick k="docsIn" label="Open documents in" options={[['nexus', 'Nexus editor'], ['windows', 'Their usual program']]} />
  </>;
}

function Branch({ rel, name, faint, icon: I = Folder, depth, at, go, drop, start, aim, sync }) {
  const [open, setOpen] = useState(!!start);
  const [all, setKids] = useState(null), [{ hidden: shown }] = useOptions();
  const kids = all && all.filter((e) => shown || !e.hidden || at === e.rel || at.startsWith(e.rel + '/'));
  // Holding files over a closed folder opens it, the way Explorer does.
  useEffect(() => { if (aim !== rel || open) return; const t = setTimeout(() => setOpen(true), 650); return () => clearTimeout(t); }, [aim, open]);
  const inside = at === rel || at.startsWith(rel + '/') || (rel === '' && !at.startsWith('@'));
  useEffect(() => { if (inside && at !== rel) setOpen(true); }, [at]);
  useEffect(() => { if (!open) return; let live = true; const load = () => call('list', rel).then((l) => live && setKids(l.filter((e) => e.dir).sort((a, b) => byName(a.name, b.name))), () => live && setKids([])); load(); const off = nx.on('library', load); return () => { live = false; off(); }; }, [open, at]);
  return (
    <li><div className={'branch' + (aim === rel ? ' target' : '') + (sync === 'on' ? ' synced' : '') + (faint ? ' faint' : '')} aria-current={at === rel} style={{ paddingLeft: 6 + depth * 14 }} {...drop(rel)}><button className="twist" aria-label={(open ? 'Close ' : 'Open ') + name} aria-expanded={open} onClick={() => setOpen(!open)}>{(!kids || kids.length > 0) && <ChevronRight size={13} />}</button><button className="leaf" onClick={() => go(rel)}><I size={16} strokeWidth={1.7} /><span>{name}</span></button>{(sync === 'on' || sync === 'lost') && <SyncMark size={11} lost={sync === 'lost'} />}</div>
      {open && kids?.length > 0 && <ul>{kids.map((k) => <Branch key={k.rel} rel={k.rel} name={k.name} faint={k.hidden} icon={k.sync === 'on' ? FolderSync : Folder} sync={k.sync} depth={depth + 1} at={at} go={go} drop={drop} aim={aim} />)}</ul>}</li>
  );
}

function Properties({ rel, onClose }) {
  const [p] = useLoad(() => call('properties', rel), [rel], { library: false });
  const Row = ({ t, children }) => <div><dt>{t}</dt><dd>{children}</dd></div>;
  return (
    <Modal title={p?.name || 'Properties'} onClose={onClose} width={500}>
      {!p ? <p className="none">Adding it up…</p> : p.error ? <p className="err">{p.error}</p> : <dl className="props">
        <Row t="Location">{p.path}</Row><Row t="Size">{p.partial ? 'More than ' : ''}{bytes(p.size)} ({p.size.toLocaleString()} bytes)</Row>{p.dir && <Row t="Contains">{p.files.toLocaleString()} files, {p.folders.toLocaleString()} folders</Row>}
        <Row t="Created">{when(p.created)}</Row><Row t="Modified">{when(p.modified)}</Row><Row t="Opened">{when(p.opened)}</Row></dl>}
      <footer><Btn icon={Copy} onClick={() => p?.path && navigator.clipboard.writeText(p.path)}>Copy path</Btn><Btn kind="primary" onClick={onClose}>Close</Btn></footer>
    </Modal>
  );
}

function Preview({ item, count }) {
  const play = useNexus().state.settings.files.autoplay;
  const [text, setText] = useState(null);
  const readable = item && !item.dir && (item.kind === 'code' || /\.(txt|md|csv|log|ini|json|xml|yml|yaml)$/i.test(item.name)) && item.size < 5e6;
  useEffect(() => { setText(null); if (!readable) return; let live = true; call('peek', item.rel).then((t) => live && setText(t), () => {}); return () => { live = false; }; }, [item?.rel, item?.mtime]);
  if (!item) return <aside className="preview"><p className="none">{count > 1 ? `${count} items selected` : 'Select a file to see it here.'}</p></aside>;
  return (
    <aside className="preview" aria-label="Preview">
      <div className={'pv k-' + item.kind}>{item.kind === 'image' ? (/\.(gif|webp)$/i.test(item.rel) && !isVeiled(item.rel) && !play ? <Still key={item.rel} src={full(item)} max={900} /> : <img src={(isVeiled(item.rel) ? thumb : full)(item)} alt="" />) : item.kind === 'video' ? <video key={item.rel} src={full(item)} controls preload="metadata" /> : item.kind === 'audio' ? <><KindIcon kind="audio" size={54} /><audio key={item.rel} src={full(item)} controls preload="metadata" /></> : text ? <pre>{text}</pre> : <Look e={item} size={64} />}</div>
      <b>{item.name}</b><dl className="props"><div><dt>Type</dt><dd>{typeName(item)}</dd></div>{!item.dir && <div><dt>Size</dt><dd>{bytes(item.size)}</dd></div>}<div><dt>Modified</dt><dd>{when(item.mtime)}</dd></div>{item.ctime > 0 && <div><dt>Created</dt><dd>{when(item.ctime)}</dd></div>}</dl>
    </aside>
  );
}

function Explorer({ route, home }) {
  const nexus = useNexus(), { state, go: goTo, run, toast, confirm, openEntry, newDoc, syncFolder } = nexus;
  const rel = route.rel || '', pc = home === 'pc';
  const [downloads] = useLoad(() => call('isDownloads', rel), [rel], { library: false }), own = downloads === true, opt = useMemo(() => ownOptions(state.settings.files, own), [state.settings.files, own]);
  const [items, reload] = useLoad(() => call('list', rel), [rel]);
  const [sel, setSel] = useState(new Set());
  const [menu, setMenu] = useState(null);
  const [ask, setAsk] = useState(null);
  const [props, setProps] = useState(null);
  const [target, setTarget] = useState(null);
  const [find, setFind] = useState('');
  const [typing, setTyping] = useState(null);
  const [options, setOptions] = useState(false);
  const [limit, setLimit] = useState(300);
  const [, redraw] = useReducer((n) => n + 1, 0);
  const last = useRef(0), box = useRef(), body = useRef(), trail = useRef(pc ? { list: ['', rel], at: 1 } : { list: [rel], at: 0 }), jump = useRef({ text: '', t: 0 });
  const root = pc ? state.synced.find((s) => rel === '@' + s.id || rel.startsWith(`@${s.id}/`)) : null;
  const go = useCallback((r) => goTo({ page: r.startsWith('@') || (pc && !r) ? 'pc' : 'files', rel: r, ...(route.tab && { tab: route.tab }) }), [pc, route.tab]);

  useEffect(() => {
    setSel(new Set()); setFind(''); setTyping(null); setLimit(300); last.current = 0; body.current?.scrollTo(0, 0);
    const t = trail.current; if (t.list[t.at] !== rel) { t.list = [...t.list.slice(0, t.at + 1), rel]; t.at++; redraw(); }
    call('watchView', rel); box.current?.focus({ preventScroll: true });
    return () => { call('watchView', ''); };
  }, [rel]);
  useEffect(() => { if (!options) return; const f = (e) => { if (!e.target.closest('.opts')) setOptions(false); }; addEventListener('mousedown', f); return () => removeEventListener('mousedown', f); }, [options]);
  const step = (d) => { const t = trail.current, n = t.at + d; if (n < 0 || n >= t.list.length) return; t.at = n; go(t.list[n]); };

  const groups = useMemo(() => {
    if (!Array.isArray(items)) return [];
    const cmp = SORTS[opt.sort][1], [, g, order, goesWith] = GROUPS[opt.group], q = find.trim().toLowerCase();
    const folders = opt.folders === 'mixed' ? 0 : opt.folders === 'windows' && opt.desc ? -1 : 1; // Explorer turns the whole list around, folders too
    const list = items.filter((e) => (opt.hidden || !e.hidden) && (!q || e.name.toLowerCase().includes(q)))
      .sort((a, b) => folders * (b.dir - a.dir) || (opt.desc ? -1 : 1) * cmp(a, b) || byName(a.name, b.name));
    if (!g) return [['', list]];
    const m = new Map(); for (const e of list) { const k = g(e); m.has(k) ? m.get(k).push(e) : m.set(k, [e]); }
    if (order) { const back = opt.sort === goesWith && !opt.desc ? -1 : 1; return [...m].sort((a, b) => back * (order.indexOf(a[0]) - order.indexOf(b[0]))); }
    return opt.group === 'letter' || opt.group === 'type' ? [...m].sort((a, b) => byName(a[0], b[0])) : [...m];
  }, [items, opt, find]);
  const list = useMemo(() => groups.flatMap((g) => g[1]), [groups]);
  // More is added while scrolling. When everything so far fits on a large screen there is nothing to scroll, so it is added here.
  useEffect(() => { const b = body.current; if (b && limit < list.length && b.scrollHeight <= b.clientHeight + 700) setLimit((l) => l + 300); }, [list, limit, opt.view]);
  // A box starts in the empty space, also beside a name. A picture, a name or anything selected is dragged itself.
  const [press, lasso] = useLasso(body, { sel, onSel: setSel, can: (e) => { const it = e.target.closest('.entry'); return it ? !it.classList.contains('sel') && !e.target.closest('.pic, b') : !e.target.closest('button'); } });
  if (items?.error) return <div className="page"><Empty icon={Folder} title="This folder cannot be opened" actions={<><Btn onClick={() => step(-1)}>Go back</Btn><Btn onClick={() => go('')}>{pc ? 'This PC' : 'Back to the library'}</Btn></>}>{items.error}</Empty></div>;

  const known = Array.isArray(items) ? items : [];
  const link = pc ? null : state.links.filter((l) => rel === l.rel || rel.startsWith(l.rel + '/')).sort((a, b) => b.rel.length - a.rel.length)[0];
  const parts = rel ? rel.split('/') : [];
  const crumbs = parts.map((c, i) => [i === 0 && root ? root.name : c, parts.slice(0, i + 1).join('/')]);
  const picked = [...sel], one = sel.size === 1 ? known.find((x) => sel.has(x.rel)) : null;
  const add = (paths) => run(async () => { toast('Copying…'); const n = await call('import', paths, rel || 'Files'); toast(`${n.length} ${n.length === 1 ? 'item' : 'items'} added.`); if (!rel) go('Files'); else reload(); });
  const click = (e, it, i) => {
    if (e.ctrlKey) setSel((s) => { const n = new Set(s); n.has(it.rel) ? n.delete(it.rel) : n.add(it.rel); return n; });
    else if (e.shiftKey) { const [a, b] = [last.current, i].sort((x, y) => x - y); setSel(new Set(list.slice(a, b + 1).map((x) => x.rel))); return; }
    else { setSel(new Set([it.rel])); if (opt.singleClick) openEntry(it); }
    last.current = i;
  };
  const trash = (rels) => { const locked = !rel && rels.some((r) => ['Documents', 'Pictures', 'Files'].includes(r)); confirm({ trash: !locked, title: rels.length > 1 ? `Delete ${rels.length} items?` : `Delete “${rels[0].split('/').pop()}”?`, text: locked ? 'This is one of the main library folders and everything in it will go too. You can restore it from the Recycle Bin.' : rel.startsWith('@') ? 'This is the real file on your computer. You can restore it from the Recycle Bin.' : 'You can restore it from the Recycle Bin.', ok: 'Move to Recycle Bin', onDone: () => run(async () => { await call('trash', rels); setSel(new Set()); toast('Moved to the Recycle Bin.'); reload(); }) }); };
  const add2 = (paths, dest) => run(async () => { toast('Copying…'); const n = await call('import', paths, dest || 'Files'), to = known.find((x) => x.rel === dest)?.name || (dest.startsWith('@') && !dest.includes('/') ? state.synced.find((s) => '@' + s.id === dest)?.name : (dest || 'Files').split('/').pop()); toast(`${n.length} ${n.length === 1 ? 'item' : 'items'} copied to ${to}.`); reload(); });
  const move = (rels, dest) => run(async () => { await call('move', rels, dest); setSel(new Set()); toast(`Moved to ${dest.startsWith('@') && !dest.includes('/') ? state.synced.find((s) => '@' + s.id === dest)?.name : dest.split('/').pop() || 'Library'}.`); reload(); });
  const rename = (it) => setAsk({ title: 'Rename', label: 'New name', value: it.name, onDone: (v) => run(async () => { await call('rename', it.rel, v); reload(); }) });
  const take = (rels, cut) => { clip.cut = cut; clip.rels = rels; redraw(); toast(`${rels.length} ${rels.length === 1 ? 'item' : 'items'} ${cut ? 'cut' : 'copied'}. Paste in any folder.`); };
  const paste = (into = rel) => run(async () => { if (!clip.rels.length) return; if (clip.cut) { await call('move', clip.rels.filter((r) => parentOf(r) !== into), into); clip.rels = []; } else await call('copy', clip.rels, into); redraw(); reload(); });
  const copyPath = (rels) => run(async () => { await navigator.clipboard.writeText((await Promise.all(rels.map((r) => call('realPath', r)))).join('\n')); toast('Path copied.'); });
  const zip = (rels) => run(async () => { toast('Zipping…'); await call('zip', rels, rel); reload(); toast('The .zip is ready.'); });
  const mk = () => setAsk({ title: 'New folder', label: 'Folder name', value: 'New folder', ok: 'Create', onDone: (v) => run(async () => { await call('mkdir', rel, v); reload(); }) });
  const mkFile = () => setAsk({ title: 'New text file', label: 'File name', value: 'New file.txt', ok: 'Create', onDone: (v) => run(async () => { await call('newFile', rel, /\.\w+$/.test(v) ? v : v + '.txt'); reload(); }) });
  const pick = () => run(async () => { const p = await call('pickFiles'); if (p.length) add(p); });
  const unzip = (it, dest) => run(async () => { const r = await call('unzipHere', it.rel, dest); toast('Unpacked.'); if (dest === 'Pictures') goTo({ page: 'gallery', album: r }); else reload(); });
  const ctx = (e, it) => {
    e.preventDefault(); e.stopPropagation();
    const many = it && sel.has(it.rel) && sel.size > 1 ? picked : null, these = many || (it ? [it.rel] : []);
    if (it && !many) setSel(new Set([it.rel]));
    const edit = [['Cut', Scissors, () => take(these, true)], ['Copy', Copy, () => take(these, false)]];
    const pasteRow = (into) => (clip.rels.length ? [['Paste', ClipboardPaste, () => paste(into)]] : []);
    setMenu({ x: e.clientX, y: e.clientY, items: !it ? [['New folder', FolderPlus, mk], ['New text file', FilePlus2, mkFile], ['Add files', Upload, pick], ...pasteRow(rel), null, ['Refresh', RefreshCw, reload], ['Copy path', Link2, () => copyPath([rel])], ['Open terminal here', SquareTerminal, () => run(() => call('terminal', rel))], ['Open in Explorer', ExternalLink, () => run(() => call('openLibrary', rel))], null, ['Properties', Info, () => setProps(rel)]]
      : many ? [...edit, ['Compress to .zip', FileArchive, () => zip(many)], ['Copy paths', Link2, () => copyPath(many)], bluetoothRow(many, nexus.send), null, [`Delete ${many.length} items`, Trash2, () => trash(many), true]]
        : [['Open', FolderOpen, () => openEntry(it)], ['Quick look (Space)', Eye, () => nexus.peek({ items: list, start: list.findIndex((x) => x.rel === it.rel) })], ...(it.dir ? [] : [['Open in its usual program', AppWindow, () => run(() => call('openFile', it.rel))], ['Open with…', ExternalLink, () => run(() => call('openWith', it.rel))]]),
          ...(['image', 'video'].includes(it.kind) ? [backgroundRow(it.rel, nexus)] : []), ...(/\.zip$/i.test(it.name) ? [['Unpack to Pictures', Images, () => unzip(it, 'Pictures')], ['Unpack here', PackageOpen, () => unzip(it, rel)]] : []),
          ...(it.dir ? [['View as photo album', Images, () => goTo({ page: 'gallery', album: it.rel })], ...(pc ? [] : it.sync === 'on' || it.sync === 'lost' ? [['Stop syncing', Unplug, () => stopSync(state.links.find((l) => l.rel === it.rel), nexus)]] : it.sync ? [] : [['Sync with Windows', FolderSync, () => syncFolder(it.rel)]])] : []), null, ...edit, ...(it.dir ? pasteRow(it.rel) : []), ['Rename', Pencil, () => rename(it)], ['Compress to .zip', FileArchive, () => zip([it.rel])], ['Copy path', Link2, () => copyPath([it.rel])], bluetoothRow([it.rel], nexus.send), null,
          [state.pins.includes(it.rel) ? 'Unpin from home' : 'Pin to home', state.pins.includes(it.rel) ? PinOff : Pin, () => run(() => call('togglePin', it.rel))], ['Show in Explorer', ExternalLink, () => run(() => call('reveal', it.rel))], ['Properties', Info, () => setProps(it.rel)], null, ['Delete', Trash2, () => trash([it.rel]), true]] });
  };
  const land = (i, extend) => { i = Math.max(0, Math.min(list.length - 1, i)); if (!list[i]) return; if (i >= limit) setLimit(i + 200); if (extend) setSel((s) => new Set([...s, list[i].rel])); else setSel(new Set([list[i].rel])); last.current = i; requestAnimationFrame(() => body.current?.querySelectorAll('.entry')[i]?.scrollIntoView({ block: 'nearest' })); };
  const columns = () => { const e = [...(body.current?.querySelectorAll('.entry') || [])], y = e[0]?.offsetTop; const n = e.findIndex((x) => x.offsetTop !== y); return n < 1 ? Math.max(1, e.length) : n; };
  const key = (e) => {
    if (e.target.closest('input,select,dialog,.menu')) return;
    const k = e.key, c = e.ctrlKey && !e.shiftKey && !e.altKey, was = last.current, some = sel.size > 0;
    const done = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.altKey && k === 'ArrowLeft') { done(); step(-1); } else if (e.altKey && k === 'ArrowRight') { done(); step(1); }
    else if ((e.altKey && k === 'ArrowUp') || k === 'Backspace') { if (rel) { done(); go(parentOf(rel)); } }
    else if (e.altKey && k === 'Enter') { if (one) { done(); setProps(one.rel); } }
    else if (k === 'Delete' && some) trash(picked);
    else if (k === 'F2' && one) rename(one);
    else if (k === 'F5') { done(); reload(); }
    else if (k === 'Enter' && one) { done(); openEntry(one); }
    else if (k === ' ' && some) { done(); const from = Math.max(0, list.findIndex((x) => x.rel === (sel.has(list[was]?.rel) ? list[was].rel : picked[0]))); nexus.peek({ items: list, start: from, onMove: (x) => land(list.indexOf(x)) }); }
    else if (k === 'Escape') setSel(new Set());
    else if (c && k === 'a') { done(); setSel(new Set(list.map((x) => x.rel))); }
    else if (c && k === 'c' && some) { done(); take(picked, false); } else if (c && k === 'x' && some) { done(); take(picked, true); } else if (c && k === 'v') { done(); paste(); }
    else if (c && k === 'l') { done(); address(); }
    else if (e.ctrlKey && e.shiftKey && k.toLowerCase() === 'n') { done(); mk(); }
    else if (/^Arrow/.test(k)) { done(); const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns(), ArrowDown: columns() }[k]; land(some ? was + d : 0, e.shiftKey); }
    else if (k === 'Home') { done(); land(0); } else if (k === 'End') { done(); land(list.length - 1); }
    else if (k.length === 1 && k !== ' ' && !e.ctrlKey && !e.altKey) { const j = jump.current; j.text = Date.now() - j.t > 900 ? k : j.text + k; j.t = Date.now(); const i = list.findIndex((x) => x.name.toLowerCase().startsWith(j.text.toLowerCase())); if (i >= 0) land(i); }
  };
  const address = () => run(async () => setTyping(await call('realPath', rel)));
  const travel = (e) => { e.preventDefault(); run(async () => { let to = await call('relOf', typing); if (to === null) { await call('syncFolders', [typing]); to = await call('relOf', typing); } setTyping(null); go(to); }); };
  const dropOn = (dest) => ({
    onDragOver: (e) => { const t = e.dataTransfer.types; if (t.includes('nexus/files') || t.includes('Files')) { e.preventDefault(); if (t.includes('Files')) e.dataTransfer.dropEffect = 'copy'; if (target !== dest) setTarget(dest); } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setTarget(null); },
    onDrop: (e) => { const d = e.dataTransfer.getData('nexus/files'); setTarget(null); e.preventDefault();
      if (!d) { e.nativeEvent.taken = true; const p = [...e.dataTransfer.files].map((f) => window.nexus.pathOf(f)).filter(Boolean); if (p.length) add2(p, dest); return; }
      e.stopPropagation(); const r = JSON.parse(d).filter((x) => x !== dest && parentOf(x) !== dest); if (!r.length) return; if (e.ctrlKey) run(async () => { await call('copy', r, dest); reload(); }); else move(r, dest); },
  });
  const save = (p) => run(() => call('settings', { files: ownPatch(p, own) }));
  const show = (it) => (opt.ext || it.dir ? it.name : it.name.replace(/\.[^.]+$/, '') || it.name);
  const big = ['large', 'medium', 'small'].includes(opt.view), pic = { large: 58, medium: 38, small: 24, tiles: 26, list: 18, details: 18 }[opt.view];
  const Entry = (it, i) => (
    <div key={it.rel} role="button" tabIndex={-1} className={'entry' + (sel.has(it.rel) ? ' sel' : '') + (target === it.rel ? ' target' : '') + (it.sync === 'on' ? ' synced' : '') + (it.hidden ? ' faint' : '') + (clip.cut && clip.rels.includes(it.rel) ? ' faint' : '')} draggable title={it.name} data-rel={it.rel}
      onDragStart={(e) => { if (lasso.current) { e.preventDefault(); return; } const r = sel.has(it.rel) ? picked : [it.rel]; e.dataTransfer.setData('nexus/files', JSON.stringify(r)); e.dataTransfer.effectAllowed = 'copyMove'; }}
      {...(it.dir ? dropOn(it.rel) : {})} onClick={(e) => click(e, it, i)} onDoubleClick={() => !opt.singleClick && openEntry(it)} onContextMenu={(e) => ctx(e, it)}>
      <span className={'pic k-' + it.kind}>{!opt.thumbs || it.cloud || it.locked ? <KindIcon kind={it.kind} size={pic} /> : it.kind === 'image' || it.kind === 'video' ? <Art e={it} play={opt.autoplay} /> : <Look e={it} size={pic} />}{(it.sync === 'on' || it.sync === 'lost') && <SyncMark size={big ? 14 : 9} lost={it.sync === 'lost'} />}</span>
      <b>{show(it)}</b>
      {opt.view === 'details' ? <><small>{when(it.mtime)}</small><small>{typeName(it)}</small><small className="n">{it.dir ? '' : bytes(it.size)}</small></>
        : opt.view !== 'list' && <small>{it.sync === 'on' ? 'Live sync' : it.sync === 'lost' ? 'Not found' : it.dir ? (it.count === undefined ? 'Folder' : `${it.count} ${it.count === 1 ? 'item' : 'items'}`) : opt.view === 'tiles' ? `${typeName(it)}, ${bytes(it.size)}` : bytes(it.size)}</small>}{big && opt.view !== 'small' && ['modified', 'created'].includes(opt.sort) && <small title={when(opt.sort === 'modified' ? it.mtime : it.ctime)}>{ago(opt.sort === 'modified' ? it.mtime : it.ctime)}</small>}
      {state.pins.includes(it.rel) && <Pin className="pinned" size={13} aria-label="Pinned" />}
    </div>
  );
  let n = 0;
  return (
    <Own.Provider value={own}><div className="page files" onKeyDown={key} tabIndex={-1} ref={box} onMouseDown={(e) => { if (e.button === 3) step(-1); if (e.button === 4) step(1); }}>
      <header className="ex-head">
        <div className="row tight"><Btn icon={ArrowLeft} kind="ghost" aria-label="Back" title="Back (Alt+Left)" disabled={trail.current.at === 0} onClick={() => step(-1)} /><Btn icon={ArrowRight} kind="ghost" aria-label="Forward" title="Forward (Alt+Right)" disabled={trail.current.at >= trail.current.list.length - 1} onClick={() => step(1)} /><Btn icon={ArrowUp} kind="ghost" aria-label="Up one folder" title="Up one folder (Alt+Up)" disabled={!rel} onClick={() => go(parentOf(rel))} /></div>
        {typing !== null ? <form className="address" onSubmit={travel}><input autoFocus value={typing} onChange={(e) => setTyping(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => setTyping(null)} onKeyDown={(e) => { if (e.key === 'Escape') setTyping(null); }} aria-label="Address" spellCheck={false} /></form>
          : <div className="address" onClick={(e) => e.target.closest('button') || address()} title="Click to type an address"><nav className="crumbs" aria-label="Folder path"><button className={!pc && target === '' ? 'target' : ''} {...(pc ? {} : dropOn(''))} onClick={() => go('')}>{pc ? <Monitor size={15} /> : <HardDriveUpload size={15} />}{pc ? 'This PC' : 'Library'}</button>{crumbs.map(([c, p]) => <span key={p}><ChevronRight size={14} aria-hidden /><button className={target === p ? 'target' : ''} {...dropOn(p)} onClick={() => go(p)}>{c}</button></span>)}</nav></div>}
        <label className="search-bar small"><Search size={15} aria-hidden /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Filter this folder" aria-label="Filter this folder" />{find && <button className="icon-btn" aria-label="Clear filter" onClick={() => setFind('')}><X size={14} /></button>}</label>
      </header>
      <div className="ex-bar">
        <Btn icon={FolderPlus} onClick={mk}>New folder</Btn><Btn icon={Upload} onClick={pick}>Add files</Btn><Btn icon={FolderInput} onClick={() => run(async () => { const p = await call('pickFolder'); if (p.length) add(p); })}>Add folder</Btn>
        <i className="sep" /><Btn icon={Scissors} kind="ghost" aria-label="Cut" title="Cut (Ctrl+X)" disabled={!sel.size} onClick={() => take(picked, true)} /><Btn icon={Copy} kind="ghost" aria-label="Copy" title="Copy (Ctrl+C)" disabled={!sel.size} onClick={() => take(picked, false)} /><Btn icon={ClipboardPaste} kind="ghost" aria-label="Paste" title="Paste (Ctrl+V)" disabled={!clip.rels.length} onClick={() => paste()} /><Btn icon={Pencil} kind="ghost" aria-label="Rename" title="Rename (F2)" disabled={!one} onClick={() => rename(one)} /><Btn icon={Trash2} kind="ghost" aria-label="Delete" title="Delete (Del)" disabled={!sel.size} onClick={() => trash(picked)} />
        <span className="grow" />
        {link ? <button className="sync-chip" title={`One folder with ${link.path}. Click to stop.`} onClick={() => stopSync(link, nexus)}><SyncMark size={12} />Live sync</button> : !pc && rel && <Btn icon={FolderSync} kind="ghost" title="Keep this folder the same as one in Windows" onClick={() => syncFolder(rel)}>Sync with Windows</Btn>}
        <label className="select"><ArrowDownAZ size={16} aria-hidden /><select value={opt.sort} onChange={(e) => save({ sort: e.target.value })} aria-label="Sort by">{Object.entries(SORTS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label className="select"><select value={opt.view} onChange={(e) => save({ view: e.target.value })} aria-label="View">{Object.entries(VIEWS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <Btn icon={PanelLeft} kind="ghost" aria-label="Folder tree" title="Folder tree" aria-pressed={opt.tree} onClick={() => save({ tree: !opt.tree })} /><Btn icon={PanelRight} kind="ghost" aria-label="Preview pane" title="Preview pane" aria-pressed={opt.preview} onClick={() => save({ preview: !opt.preview })} />
        <span className="opts"><Btn icon={SlidersHorizontal} aria-expanded={options} onClick={() => setOptions(!options)}>Options</Btn>{options && <div className="opts-body"><FileOptions /></div>}</span>
      </div>
      <div className="ex-body">
        {opt.tree && <aside className="tree" aria-label="Folder tree"><ul>{pc ? state.synced.map((s) => <Branch key={s.id} rel={'@' + s.id} name={s.name} icon={HardDrive} depth={0} at={rel} go={go} drop={dropOn} aim={target} start={root?.id === s.id} />) : <Branch rel="" name="Library" icon={HardDriveUpload} depth={0} at={rel} go={go} drop={dropOn} aim={target} start />}</ul></aside>}
        <Pane {...{ add, ctx, setSel, body, press }} aim={target !== null} onMore={() => setLimit((l) => (l < list.length ? l + 300 : l))}>
          {opt.view === 'details' && list.length > 0 && <div className="cols">{[['name', 'Name'], ['modified', 'Date modified'], ['type', 'Type'], ['size', 'Size']].map(([k, t]) => <button key={k} aria-pressed={opt.sort === k} onClick={() => save(opt.sort === k ? { desc: !opt.desc } : { sort: k, desc: false })}>{t}{opt.sort === k && <ArrowUp size={12} style={{ rotate: opt.desc ? '180deg' : 'none' }} />}</button>)}</div>}
          {items && !list.length ? <Empty icon={find ? Search : HardDriveUpload} title={find ? 'Nothing matches' : 'This folder is empty'} actions={!find && <><Btn icon={Upload} onClick={pick}>Add files</Btn>{!pc && <Btn icon={FilePlus2} onClick={newDoc}>New document</Btn>}</>}>{find ? `No name in this folder contains “${find}”.` : 'Drag anything here from Explorer. It is copied, and your original stays where it was.'}</Empty>
            : groups.map(([name, part]) => { const from = n; n += part.length; const vis = part.slice(0, Math.max(0, limit - from)); return vis.length > 0 && <section key={name}>{name && <h3 className="grp-head">{name}<i>{part.length}</i></h3>}<div className={`entries ${big ? 'grid ' : ''}v-${opt.view}`}>{vis.map((it, i) => Entry(it, from + i))}</div></section>; })}
        </Pane>
        {opt.preview && <Preview item={one} count={sel.size} />}
      </div>
      <footer className="ex-foot"><span>{list.length} {list.length === 1 ? 'item' : 'items'}</span>{sel.size > 0 && <span>{sel.size} selected{picked.length ? `, ${bytes(known.filter((x) => sel.has(x.rel)).reduce((a, x) => a + x.size, 0))}` : ''}</span>}{known.some((x) => x.hidden) && <button className="hid" title="Files and folders that Windows marks as hidden" onClick={() => save({ hidden: !opt.hidden })}>{opt.hidden ? <EyeOff size={14} /> : <Eye size={14} />}{opt.hidden ? 'Leave out' : 'Show'} {known.filter((x) => x.hidden).length} hidden {known.filter((x) => x.hidden).length === 1 ? 'item' : 'items'}</button>}</footer>
      {menu && <MenuAt {...menu} onClose={() => setMenu(null)} />}{ask && <Ask {...ask} onClose={() => setAsk(null)} />}{props !== null && <Properties rel={props} onClose={() => setProps(null)} />}
    </div></Own.Provider>
  );
}

function Pane({ add, ctx, setSel, body, press, aim, onMore, children }) {
  const [over, drop] = useDrop(add);
  return <div className={'ex-pane' + (over && !aim ? ' dropping' : '')} ref={body} {...drop} onMouseDown={press} onContextMenu={(e) => ctx(e)} onClick={(e) => { if (!e.target.closest('.entry,button')) setSel(new Set()); }} onScroll={(e) => { const t = e.currentTarget; if (t.scrollTop + t.clientHeight > t.scrollHeight - 700) onMore(); }}>{children}</div>;
}

export default function Files({ route }) { return <Explorer route={route} home="files" />; }

/** This PC: the real folders of the computer that were chosen to show here. */
export function Computer({ route }) {
  const { state, go, run, toast, confirm } = useNexus();
  const [places] = useLoad(() => call('places'), [], { library: false });
  const [menu, setMenu] = useState(null);
  const [ask, setAsk] = useState(null);
  if (route.rel) return <Explorer route={route} home="pc" />;
  const has = (p) => state.synced.find((s) => s.path.toLowerCase() === p.toLowerCase());
  const open = (s) => go({ page: 'pc', rel: '@' + s.id });
  const sync = (paths) => run(async () => { const n = await call('syncFolders', paths); if (n) toast(n === 1 ? 'Folder added. Changes show up on both sides.' : `${n} folders added.`); });
  const ctx = (e, s) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, items: [['Open', FolderOpen, () => open(s)], ['Change its name in Nexus', Pencil, () => setAsk({ title: 'Name in Nexus', label: 'Name', value: s.name, onDone: (v) => run(() => call('renameSynced', s.id, v)) })], ['Show in Explorer', ExternalLink, () => run(() => call('openLibrary', '@' + s.id))], null, ['Stop showing here', Unplug, () => drop(s)]] }); };
  const drop = (s) => confirm({ title: `Stop showing ${s.name}?`, text: 'It only disappears from Nexus. The folder and everything in it stay on your computer.', ok: 'Stop showing', onDone: () => run(() => call('unsyncFolder', s.id)) });
  const free = places?.folders?.filter((f) => !has(f.path)) || [];
  return (
    <div className="page pc"><header className="page-head"><div><h1>{tabName(state.tabs.find((t) => t.id === 'pc'))}</h1><p>Your real folders, live. Anything you change here changes on your computer, and the other way around.</p></div><Btn icon={FolderPlus} kind="primary" onClick={() => sync()}>Choose folders</Btn></header>
      <h2 className="sub">Drives</h2>
      <div className="drives">{places?.drives?.map((d) => { const s = has(d.path), used = d.total ? 1 - d.free / d.total : 0; return <button key={d.path} className="drive" onClick={() => (s ? open(s) : sync([d.path]))}><span className="drive-pic"><HardDrive size={30} strokeWidth={1.4} /></span><div><b>{d.name}</b>{d.total > 0 && <><i className="bar"><b style={{ width: `${used * 100}%` }} className={used > .9 ? 'hot' : ''} /></i><small>{bytes(d.free)} free of {bytes(d.total)}</small></>}</div><span className="pillow">{s ? 'Open' : 'Add'}</span></button>; })}<button className="drive" onClick={() => go({ page: 'sizes' })}><span className="drive-pic"><ChartPie size={30} strokeWidth={1.4} /></span><div><b>Storage map</b><small>See what fills your disks, and clean up</small></div><span className="pillow">Open</span></button></div>
      <h2 className="sub">Your folders</h2>
      {state.synced.length ? <div className="drives">{state.synced.map((s) => <div key={s.id} className="drive folder" onContextMenu={(e) => ctx(e, s)}><button className="cover" aria-label={`Open ${s.name}`} onClick={() => open(s)} /><span className="drive-pic"><Folder size={30} strokeWidth={1.4} /></span><div><b>{s.name}</b><small title={s.path}>{s.path}</small></div><button className="icon-btn" aria-label={`Stop showing ${s.name}`} title="Stop showing here" onClick={() => drop(s)}><X size={15} /></button></div>)}</div>
        : <p className="none">Nothing chosen yet. Add a whole drive above, one of the folders below, or press Choose folders to pick any others.</p>}
      {free.length > 0 && <><h2 className="sub">Quick add</h2><div className="row">{free.map((f) => <Btn key={f.path} icon={Plus} title={f.path} onClick={() => sync([f.path])}>{f.name}</Btn>)}</div></>}
      {menu && <MenuAt {...menu} onClose={() => setMenu(null)} />}{ask && <Ask {...ask} onClose={() => setAsk(null)} />}
    </div>
  );
}
