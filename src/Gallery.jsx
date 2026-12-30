import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Bluetooth, Copy, Eye, EyeOff, RotateCcw, ChevronLeft, ChevronRight, ExternalLink, FolderMinus, FolderOpen, Images, ImagePlus, Pause, Pencil, Play, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { bytes, call, full, isVeiled, nx, useLoad, useNexus } from './lib.jsx';
import { Art, MoveMark, Still, isVideo } from './Moving.jsx';
import { tabName } from './Tabs.jsx';
import { AllFolders } from './AllFolders.jsx';
import { clip } from './Files.jsx';
import { useLasso } from './Lasso.jsx';
import { backgroundRow, bluetoothRow } from './Send.jsx';
import { Ask, Btn, Empty, MenuAt, Seg, Switch, useDrop } from './ui.jsx';

/** `quiet`: nothing plays until Play is pressed, not even what was opened. `auto`: everything plays, also when stepping through. */
export function Viewer({ items, start, numbered, quiet, auto, onClose }) {
  const { state } = useNexus();
  const [i, setI] = useState(start);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState([0, 0]);
  const [play, setPlay] = useState(false);
  const it = items[i];
  const [going, setGoing] = useState(quiet ? '' : items[start]?.rel), [moves, setMoves] = useState(false);
  const on = (auto && !quiet) || going === it?.rel;
  useEffect(() => { let live = true; setMoves(/\.gif$/i.test(it?.rel)); if (it?.kind === 'image') call('moves', it.rel).then((v) => live && setMoves(v), () => {}); return () => { live = false; }; }, [it?.rel]);
  const strip = useRef(), box = useRef();
  const step = useCallback((d) => { setI((x) => (x + d + items.length) % items.length); setZoom(1); setPan([0, 0]); }, [items.length]);
  useEffect(() => { box.current.focus(); }, []);
  useEffect(() => { strip.current?.children[i]?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); if (items.length > 1) for (const d of [1, -1]) { const n = items[(i + d + items.length) % items.length]; if (n.kind === 'image') new Image().src = full(n); } }, [i]);
  useEffect(() => { if (!play) return; const t = setInterval(() => step(1), state.settings.slideSeconds * 1000); return () => clearInterval(t); }, [play, step]);
  const z = (d) => setZoom((v) => { const n = Math.min(8, Math.max(1, v * d)); if (n === 1) setPan([0, 0]); return n; });
  const key = (e) => { e.stopPropagation(); if (e.key === 'Escape') return onClose(); if (items.length > 1 && e.key === 'ArrowRight') step(1); if (items.length > 1 && e.key === 'ArrowLeft') step(-1); if (e.key === '+' || e.key === '=') z(1.4); if (e.key === '-') z(1 / 1.4); };
  if (!it) return null;
  return (
    <div className="viewer" ref={box} tabIndex={-1} onKeyDown={key} role="dialog" aria-label={it.name}>
      <header>{numbered && <span className="num big">{it.n}</span>}<b>{it.name}</b><small>{items.length > 1 ? `${i + 1} of ${items.length}` : bytes(it.size)}</small><span className="grow" />
        {it.kind === 'image' && <><Btn icon={ZoomOut} kind="ghost" aria-label="Zoom out" onClick={() => z(1 / 1.4)} /><Btn icon={ZoomIn} kind="ghost" aria-label="Zoom in" onClick={() => z(1.4)} /></>}
        {items.length > 1 && <Btn icon={play ? Pause : Play} kind="ghost" onClick={() => setPlay(!play)}>{play ? 'Pause' : 'Slideshow'}</Btn>}
        <Btn icon={ExternalLink} kind="ghost" aria-label="Show in Explorer" title="Show in Explorer" onClick={() => call('reveal', it.rel)} /><Btn icon={X} kind="ghost" aria-label="Close" onClick={onClose} /></header>
      <div className="stage" onClick={(e) => e.target === e.currentTarget && onClose()} onWheel={(e) => it.kind === 'image' && z(e.deltaY < 0 ? 1.15 : 1 / 1.15)}>
        {it.kind === 'image' && !on && /\.(gif|webp)$/i.test(it.rel) ? <><Still key={it.rel} src={full(it)} max={1800} />{moves && <button className="play-big" aria-label="Play" onClick={() => { setGoing(it.rel); box.current.focus(); }}><Play size={34} fill="currentColor" /></button>}</>
          : it.kind === 'image' ? <img key={it.rel} src={full(it)} alt={it.name} draggable={false} style={{ transform: `translate(${pan[0]}px,${pan[1]}px) scale(${zoom})`, cursor: zoom > 1 ? 'grab' : 'default' }}
          onPointerDown={(e) => { if (zoom > 1) e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (zoom > 1 && e.buttons) setPan(([x, y]) => [x + e.movementX, y + e.movementY]); }} onDoubleClick={() => (zoom > 1 ? z(0) : z(2.5))} />
          : it.kind === 'video' ? <video key={it.rel} src={full(it)} controls autoPlay={on} /> : <audio key={it.rel} src={full(it)} controls autoPlay={on} />}
        {items.length > 1 && <><button className="nav l" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft size={28} /></button><button className="nav r" aria-label="Next" onClick={() => step(1)}><ChevronRight size={28} /></button></>}
      </div>
      {items.length > 1 && <div className="strip" ref={strip}>{items.map((x, k) => <button key={x.rel} aria-label={x.name} aria-current={k === i} onClick={() => { setI(k); setZoom(1); setPan([0, 0]); }}><Art e={x} /></button>)}</div>}
    </div>
  );
}

export default function Gallery({ route }) {
  const { state, go, run, toast, confirm, send } = useNexus();
  const inAlbum = route.album !== undefined;
  const [albums] = useLoad(() => call('albums'), [state.leftOut.join('|')]);
  const [album, reload] = useLoad(() => (inAlbum ? call('album', route.album) : Promise.resolve(null)), [route.album, state.settings.numbering]);
  const everything = !inAlbum && state.settings.pictures === 'all', [limit, setLimit] = useState(300);
  const [found, again] = useLoad(() => (everything ? call('photos') : Promise.resolve(null)), [everything, state.leftOut.join('|'), state.notInAll.join('|')]);
  // Pictures out of hidden folders are blurred in All pictures as well, until somebody asks to see them. One that is hidden by itself stays blurred.
  const inHidden = everything && !!found?.some?.((x) => state.veiled.some((v) => x.rel.startsWith(v + '/'))), see = state.settings.seeHidden;
  const all = useMemo(() => (everything && see && Array.isArray(found) ? found.map((x) => ({ ...x, clear: true })) : found), [found, see, everything]);
  const [sel, setSel] = useState(new Set()), page = useRef();
  // A box can start anywhere here, also on a picture. A press without moving still opens it.
  const [press] = useLasso(page, { sel, onSel: setSel, can: (e) => !e.target.closest('header, .viewer, .pick-bar, .more-row, .empty') });
  useEffect(() => { setSel(new Set()); }, [route.album, everything]);
  const [open, setOpen] = useState(null);
  const [menu, setMenu] = useState(null);
  const [ask, setAsk] = useState(null);
  const [prog, setProg] = useState(null);
  useEffect(() => nx.on('unzip', (p) => setProg(p.n === p.of ? null : p)), []);
  useEffect(() => { if (route.photo && album?.images) { const i = album.images.findIndex((x) => x.rel === route.photo); if (i >= 0) setOpen(i); } }, [route.photo, album?.rel]);
  const add = (paths) => run(async () => {
    toast(paths.some((p) => /\.zip$/i.test(p)) ? 'Unpacking…' : 'Adding photos…');
    try { const rel = await call('importPhotos', paths, inAlbum ? route.album : null); toast('Added to your pictures.'); if (rel != null && !inAlbum) go({ page: 'gallery', album: rel }); else reload(); } finally { setProg(null); }
  });
  const [over, drop] = useDrop(add);
  const pick = () => run(async () => { const p = await call('pickFiles', 'photos'); if (p.length) add(p); });
  const del = (x, isAlbum) => confirm({ title: `Delete “${x.name}”?`, trash: true, text: isAlbum ? `The whole folder goes to the Recycle Bin, with its ${x.count} images and anything else in it.` : 'You can restore it from the Recycle Bin.', ok: 'Move to Recycle Bin', onDone: () => run(async () => { await call('trash', [x.rel]); toast('Moved to the Recycle Bin.'); reload(); again(); }) });
  /** Blur the thumbnail, or choose another one. The same for a picture and a folder. */
  const veiledAlbum = inAlbum && isVeiled(route.album), clear = veiledAlbum && !state.blurInside.includes(route.album);
  const looks = (rel) => {
    const parent = !clear && state.veiled.find((v) => rel.startsWith(v + '/')), on = state.veiled.includes(rel);
    return [
      ...(parent ? [] : [[on ? 'Show again' : 'Hide', on ? Eye : EyeOff, () => run(() => call('veil', rel, !on))]]),
      ['Choose thumbnail', ImagePlus, () => run(async () => { if (await call('setCover', rel)) toast('Thumbnail changed.'); })],
      ...(state.covers[rel] ? [['Use the default thumbnail', RotateCcw, () => run(() => call('setCover', rel, false))]] : []),
    ];
  };
  const skip = (rel) => { const on = state.notInAll.includes(rel); return [on ? 'Show in All pictures again' : 'Leave out of All pictures', on ? Images : FolderMinus, () => run(async () => { await call('skipInAll', rel, !on); if (!on) toast('Left out of All pictures. It is still here, under Folders.'); })]; };
  const leave = (rel) => ['Leave this folder out of Pictures', FolderMinus, () => run(async () => { await call('leaveOut', rel, true); toast('Left out. Bring it back in Settings > Pictures.'); if (inAlbum) go({ page: 'gallery' }); })];
  const save = (p) => run(() => call('settings', p)), numbersOn = inAlbum ? !!album?.numbered : state.settings.numbering === 'always';
  const tops = (numbers) => <span className="top-flips">{inHidden && <label title="Shows the pictures that are inside folders you have hidden"><span>See hidden</span><Switch label="See hidden" on={see} onChange={(v) => save({ seeHidden: v })} /></label>}{veiledAlbum && <label title="The folder itself stays blurred"><span>Blur pictures</span><Switch label="Blur pictures" on={!clear} onChange={(v) => run(() => call('blurInside', route.album, v))} /></label>}{numbers && <label><span>Numbers</span><Switch label="Numbers" on={numbersOn} onChange={(v) => save({ numbering: v ? 'always' : 'never' })} /></label>}<label title="Off: GIFs and videos stand still until you click them"><span>Play GIFs and videos</span><Switch label="Play GIFs and videos" on={state.settings.animate} onChange={(v) => save({ animate: v })} /></label></span>;
  const count = (n, videos) => `${n} ${videos ? (n === 1 ? 'item' : 'items') : n === 1 ? 'image' : 'images'}`;
  const addBtn = <Btn icon={ImagePlus} kind="primary" onClick={pick}>Add photos or .zip</Btn>;
  const progress = prog && <div className="progress" role="status">Unpacking {prog.name}<i><b style={{ width: `${prog.n / prog.of * 100}%` }} /></i>{prog.n} of {prog.of}</div>;

  const shown = inAlbum ? album?.images || [] : everything ? (all?.length ? all.slice(0, limit) : []) : albums?.length ? albums : [], chosen = shown.filter((x) => x.rel && sel.has(x.rel)).map((x) => x.rel);
  const toggle = (rel) => setSel((s) => { const n = new Set(s); n.has(rel) ? n.delete(rel) : n.add(rel); return n; });
  /** While things are selected, a click adds or takes away one more. */
  const tap = (e, rel, open) => (rel && (e.ctrlKey || e.shiftKey || chosen.length) ? toggle(rel) : open());
  const some = (n) => `${n} ${inAlbum || everything ? (n === 1 ? 'item' : 'items') : n === 1 ? 'folder' : 'folders'}`, allOff = chosen.every((r) => state.veiled.includes(r));
  const many = {
    copy: () => { clip.cut = false; clip.rels = chosen; toast(`${some(chosen.length)} copied. Paste in any folder in Files.`); },
    hide: () => run(async () => { for (const r of chosen) await call('veil', r, !allOff); }),
    trash: () => { if (chosen.includes('Pictures')) return toast('Pictures itself is one of the main folders. Take it out of the selection first.', true); confirm({ title: `Delete ${some(chosen.length)}?`, trash: true, text: inAlbum || everything ? 'You can restore them from the Recycle Bin.' : 'The whole folders go to the Recycle Bin, with everything in them.', ok: 'Move to Recycle Bin', onDone: () => run(async () => { await call('trash', chosen); setSel(new Set()); toast('Moved to the Recycle Bin.'); reload(); again(); }) }); },
  };
  const manyMenu = (e) => setMenu({ x: e.clientX, y: e.clientY, items: [['Copy', Copy, many.copy], bluetoothRow(chosen, send), [allOff ? 'Show again' : 'Hide', allOff ? Eye : EyeOff, many.hide], null, [`Delete ${some(chosen.length)}`, Trash2, many.trash, true]] });
  const keys = (e) => {
    if (open !== null || e.target.closest('input,select,dialog,.menu,.viewer')) return;
    if (e.key === 'Escape' && chosen.length) { e.stopPropagation(); setSel(new Set()); } else if (e.key === 'Delete' && chosen.length) many.trash();
    else if (e.ctrlKey && e.key.toLowerCase() === 'a' && shown.length) { e.preventDefault(); setSel(new Set(shown.map((x) => x.rel).filter(Boolean))); } else if (e.ctrlKey && e.key.toLowerCase() === 'c' && chosen.length) many.copy();
  };
  const folderOf = (im) => im.rel.split('/').slice(0, -1).join('/');
  const photos = (imgs, numbered) => <div className="photos-grid">{imgs.map((im, i) => <button key={im.rel} data-rel={im.rel} aria-pressed={chosen.length ? sel.has(im.rel) : undefined} className={(isVeiled(im) ? 'veiled' : '') + (sel.has(im.rel) ? ' picked' : '')} onClick={(e) => tap(e, im.rel, () => setOpen(i))} title={im.name} onContextMenu={(e) => { e.preventDefault(); if (chosen.length > 1 && sel.has(im.rel)) return manyMenu(e); setMenu({ x: e.clientX, y: e.clientY, items: [['Show in Explorer', ExternalLink, () => run(() => call('reveal', im.rel))], ['Rename', Pencil, () => setAsk({ title: 'Rename', label: 'New name', value: im.name, onDone: (v) => run(async () => { await call('rename', im.rel, v); reload(); again(); }) })], backgroundRow(im.rel, { run, toast }), ...looks(im.rel), ...(folderOf(im) ? [['Use as folder thumbnail', Images, () => run(async () => { await call('setCover', folderOf(im), im.rel); toast('Thumbnail changed.'); })]] : []), bluetoothRow([im.rel], send), null, ['Delete', Trash2, () => del(im), true]] }); }}><Art e={im} alt={im.name} play={state.settings.animate} /><MoveMark e={im} />{numbered && <span className="num">{im.n ?? i + 1}</span>}<em>{im.name}</em></button>)}</div>;

  let body;
  if (inAlbum) {
    const imgs = (album?.images || []).map((x) => (clear ? { ...x, clear: true } : x));
    body = <>
      <header className="page-head"><div><button className="link back" onClick={() => go({ page: 'gallery' })}><ArrowLeft size={15} />All albums</button><h1>{album?.name || ''}</h1><p>{count(imgs.length, imgs.some(isVideo))}{album?.numbered ? ', numbered in file name order' : ''}</p></div>
        <div className="row">{tops(true)}{imgs.length > 0 && <Btn icon={Play} onClick={() => setOpen(0)}>View from the start</Btn>}<Btn icon={FolderOpen} onClick={() => go({ page: String(route.album).startsWith('@') ? 'pc' : 'files', rel: route.album })}>Open in Files</Btn>{addBtn}</div></header>
      {album?.error || (album && !imgs.length) ? <Empty icon={Images} title="No images here" actions={addBtn}>{album.error || 'This folder has no images directly inside it.'}</Empty>
        : photos(imgs, album?.numbered)}
      {open !== null && imgs[open] && <Viewer items={imgs} start={open} numbered={album.numbered} auto={state.settings.animate} quiet={!!route.photo && route.quiet} onClose={() => { setOpen(null); if (route.photo) go({ page: 'gallery', album: route.album }); }} />}
    </>;
  } else {
    body = <>
      <header className="page-head"><div><h1>{tabName(state.tabs.find((t) => t.id === 'gallery'))}</h1><p>{everything ? `All ${all?.length ?? ''} pictures and videos in your library, the newest first.` : 'Every folder in your library that has images in it shows up here.'}</p></div><div className="row">{tops(everything)}{everything && <AllFolders />}<Seg label="Show" value={everything ? 'all' : 'folders'} onChange={(v) => { setOpen(null); run(() => call('settings', { pictures: v })); }} options={[['folders', 'Folders'], ['all', 'All pictures']]} />{addBtn}</div></header>
      {everything && all?.length > 0 && <>{photos(all.slice(0, limit), numbersOn)}{all.length > limit && <div className="more-row"><Btn onClick={() => setLimit(limit + 300)}>Show more</Btn></div>}{open !== null && all[open] && <Viewer items={all} start={open} auto={state.settings.animate} onClose={() => setOpen(null)} />}</>}
      {everything && all?.length ? null : albums?.length && !everything ? <div className="albums">{albums.map((a) => <button key={a.rel} data-rel={a.rel || undefined} aria-pressed={chosen.length ? sel.has(a.rel) : undefined} className={sel.has(a.rel) ? 'picked' : ''} onClick={(e) => tap(e, a.rel, () => go({ page: 'gallery', album: a.rel }))} onContextMenu={(e) => { e.preventDefault(); if (chosen.length > 1 && sel.has(a.rel)) return manyMenu(e); if (a.rel) setMenu({ x: e.clientX, y: e.clientY, items: [['Open in Files', FolderOpen, () => go({ page: 'files', rel: a.rel })], ['Rename', Pencil, () => setAsk({ title: 'Rename album', label: 'Album name', value: a.name, onDone: (v) => run(() => call('rename', a.rel, v)) })], ...looks(a.rel), ...(a.rel === 'Pictures' ? [] : [skip(a.rel), leave(a.rel)]), bluetoothRow([a.rel], send), null, ['Delete album', Trash2, () => del(a, true), true]] }); }}>
        <span className={'stack c' + (state.covers[a.rel] ? 1 : a.covers.length) + (isVeiled(a.rel) ? ' veiled' : '')}>{(state.covers[a.rel] ? [a] : a.covers).map((c) => <Art key={c.rel} e={c} play={state.settings.animate} />)}</span><b>{a.name}</b><small>{count(a.count, a.videos)}{a.parent ? ` in ${a.parent}` : ''}</small></button>)}</div>
        : (everything ? all : albums) && <Empty icon={Images} title="No pictures yet" actions={addBtn}>Drop images or a .zip here. A .zip is unpacked into its own album, and numbered images are put in the right order.</Empty>}
    </>;
  }
  return <div className={'page gallery' + (over ? ' dropping' : '')} tabIndex={-1} ref={page} onMouseDown={press} onKeyDown={keys} onClick={(e) => { if (chosen.length && !e.target.closest('button,header,.pick-bar,label')) setSel(new Set()); }} {...drop}>{body}{progress}{chosen.length > 0 && <div className="pick-bar" role="toolbar" aria-label="Selected pictures"><b>{chosen.length} selected</b><Btn icon={Copy} onClick={many.copy}>Copy</Btn><Btn icon={Bluetooth} onClick={() => send(chosen)}>Send via Bluetooth</Btn><Btn icon={allOff ? Eye : EyeOff} onClick={many.hide}>{allOff ? 'Show again' : 'Hide'}</Btn><Btn icon={Trash2} onClick={many.trash}>Delete</Btn><Btn icon={X} kind="ghost" aria-label="Clear the selection" title="Clear the selection (Esc)" onClick={() => setSel(new Set())} /></div>}{menu && <MenuAt {...menu} onClose={() => setMenu(null)} />}{ask && <Ask {...ask} onClose={() => setAsk(null)} />}</div>;
}
