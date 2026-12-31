import { useEffect, useMemo, useState } from 'react';
import { AppWindow, FolderOpen, ImagePlus, Link, Pencil, Play, Plus, RotateCcw, Search, Trash2, ListPlus } from 'lucide-react';
import { AppArt, ago, call, nx, useNexus } from './lib.jsx';
import { tabName } from './Tabs.jsx';
import { Btn, Confirm, Empty, MenuAt, Modal, Slider, useDrop } from './ui.jsx';

const nameFrom = (t) => t.split(/[\\/]/).filter(Boolean).pop()?.replace(/\.(exe|lnk|url|bat|cmd|appref-ms)$/i, '') || '';

export function AppEditor({ app, onClose }) {
  const { state, run, toast } = useNexus();
  const boards = state.tabs.filter((t) => t.type === 'board');
  const [a, set] = useState({ name: '', target: '', args: '', icon: null, auto: null, ...app });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const patch = (p) => { set((x) => ({ ...x, ...p })); setErr(''); };
  const setTarget = async (t) => { if (!t) return; patch({ target: t, auto: null }); set((x) => ({ ...x, name: x.name || nameFrom(t) })); const auto = await call('autoIcon', t).catch(() => null); set((x) => (x.target === t ? { ...x, auto } : x)); };
  useEffect(() => { if (app.target && !app.id) setTarget(app.target); }, []);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await call('saveApp', a); toast(app.id ? 'Icon updated.' : `${a.name} was added.`); onClose(); } catch (x) { setErr(x.message); setBusy(false); }
  };
  const [over, drop] = useDrop(async ([p]) => { try { patch({ icon: await call('iconFromPath', p) }); } catch (x) { setErr(x.message); } });
  return (
    <Modal title={app.id ? 'Edit icon' : 'Add an icon'} onClose={onClose} width={560}>
      <form onSubmit={save} className="app-form">
        <div className={'art-pick' + (over ? ' over' : '')} {...drop}>
          <AppArt app={a} size={124} />
          <Btn icon={ImagePlus} onClick={() => run(async () => { const i = await call('pickIcon'); if (i) patch({ icon: i }); })}>Choose image</Btn>
          {(a.icon || a.auto) && <div className="art-size"><span>Image size</span><Slider label="Image size" min={.3} max={2.5} step={.05} value={a.zoom || 1} onChange={(v) => patch({ zoom: v })} show={(v) => Math.round(v * 100) + '%'} /></div>}
          {a.icon && <Btn icon={RotateCcw} kind="ghost" onClick={() => patch({ icon: null })}>Use default</Btn>}
        </div>
        <div className="fields">
          <label className="field"><span>Name</span><input value={a.name} onChange={(e) => patch({ name: e.target.value })} autoFocus placeholder="What to call it" /></label>
          <label className="field"><span>Opens</span><input value={a.target} onChange={(e) => patch({ target: e.target.value })} onBlur={(e) => e.target.value && e.target.value !== app.target && setTarget(e.target.value)} placeholder="A program, file, folder or web address" spellCheck={false} /></label>
          <div className="row"><Btn icon={AppWindow} onClick={() => run(async () => setTarget(await call('pickTarget', false)))}>Browse for .exe</Btn><Btn icon={FolderOpen} onClick={() => run(async () => setTarget(await call('pickTarget', true)))}>Browse for folder</Btn></div>
          {/\.exe"?$/i.test(a.target) && <label className="field"><span>Launch options (optional)</span><input value={a.args} onChange={(e) => patch({ args: e.target.value })} spellCheck={false} placeholder="For example: -windowed" /></label>}
          {boards.length > 0 && <label className="field"><span>Show on</span><select className="inp wide" value={a.page || ''} onChange={(e) => patch({ page: e.target.value })}><option value="">Programs and home</option>{boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
          {err && <p className="err" role="alert">{err}</p>}
        </div>
        <footer><Btn onClick={onClose}>Cancel</Btn><button className="btn primary" disabled={busy}>{app.id ? 'Save changes' : 'Add icon'}</button></footer>
      </form>
    </Modal>
  );
}

function Installed({ onClose, onPick, board }) {
  const { state, toast } = useNexus();
  const [all, set] = useState(null);
  const [q, setQ] = useState('');
  const [added, setAdded] = useState(new Set());
  useEffect(() => { const read = () => call('programs').then(set); read(); call('refreshPrograms'); return nx.on('programs', read); }, []);
  const have = new Set(state.apps.map((a) => a.target.toLowerCase()));
  const list = (all || []).filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
  const add = async (p) => { try { await call('saveApp', { name: p.name, target: p.path, page: board }); setAdded((s) => new Set(s).add(p.path)); } catch (e) { toast(e.message, true); } };
  return (
    <Modal title="Installed programs" onClose={onClose} width={560}>
      <label className="search-bar small"><Search size={17} aria-hidden /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter programs" aria-label="Filter programs" /></label>
      <div className="installed">
        {all && !all.length && <p className="none">No Start menu programs were found yet. You can still add any .exe with “Add an icon”.</p>}
        {list.map((p) => { const on = added.has(p.path) || have.has(p.path.toLowerCase()); return <div key={p.path}><AppWindow size={17} strokeWidth={1.6} aria-hidden /><span title={p.path}>{p.name}</span><Btn disabled={on} onClick={() => add(p)}>{on ? 'Added' : 'Add'}</Btn></div>; })}
      </div>
      <footer><Btn onClick={onPick}>It is not listed</Btn><Btn kind="primary" onClick={onClose}>Done</Btn></footer>
    </Modal>
  );
}

export function useAppMenu() {
  const { launch, editApp, run, toast, confirm } = useNexus();
  const [menu, set] = useState(null);
  const open = (e, app) => { e.preventDefault(); e.stopPropagation(); set({ x: e.clientX, y: e.clientY, app }); };
  const node = menu && <MenuAt {...menu} onClose={() => set(null)} items={[
    ['Open', Play, () => launch(menu.app)], ['Open a new window', AppWindow, () => launch(menu.app, true)], ['Edit name, image or target', Pencil, () => editApp(menu.app)],
    ...(/^(\w[\w+.-]+:\/\/|shell:)/i.test(menu.app.target) ? [] : [['Show in Explorer', FolderOpen, () => run(() => call('reveal', menu.app.target))]]), null,
    ['Remove icon', Trash2, () => confirm({ title: `Remove ${menu.app.name}?`, text: 'Only the icon is removed. The program itself is not touched.', ok: 'Remove icon', onDone: () => run(async () => { await call('removeApp', menu.app.id); toast('Icon removed.'); }) }), true],
  ]} />;
  return [open, node];
}

export default function Apps({ route }) {
  const { state, launch, editApp, run } = useNexus();
  const [installed, setInstalled] = useState(false);
  const [openMenu, menu] = useAppMenu();
  const [drag, setDrag] = useState(null);
  const [order, setOrder] = useState(null);
  const board = route.tab || '', tab = state.tabs.find((t) => t.id === board);
  const mine = useMemo(() => state.apps.filter((a) => (a.page || '') === board), [state.apps, board]);
  const [over, drop] = useDrop(([p]) => editApp({ target: p, page: board }));
  const apps = useMemo(() => order ? order.map((id) => mine.find((a) => a.id === id)).filter(Boolean) : mine, [mine, order]);
  const hover = (id) => { if (!drag || drag === id) return; const ids = apps.map((a) => a.id); ids.splice(ids.indexOf(id), 0, ids.splice(ids.indexOf(drag), 1)[0]); setOrder(ids); };
  return (
    <div className={'page' + (over ? ' dropping' : '')} {...drop}>
      <header className="page-head"><div><h1>{tab ? tab.name : tabName(state.tabs.find((t) => t.id === 'apps'))}</h1><p>{mine.length ? 'Click to open. Drag to reorder. Right-click to edit.' : 'Your launch pad for everything you use.'}</p></div>
        <div className="row"><Btn icon={ListPlus} onClick={() => setInstalled(true)}>Installed programs</Btn><Btn icon={Plus} kind="primary" onClick={() => editApp({ page: board })}>Add an icon</Btn></div></header>
      {apps.length ? (
        <div className="tiles">
          {apps.map((a) => (
            <button key={a.id} className={'tile' + (drag === a.id ? ' dragging' : '')} style={{ '--c': a.color || 'var(--accent)' }} draggable onDragStart={(e) => { e.dataTransfer.setData('nexus/app', a.id); e.dataTransfer.effectAllowed = 'move'; setDrag(a.id); }} onDragOver={(e) => { if (drag) { e.preventDefault(); hover(a.id); } }}
              onDragEnd={() => { if (order) run(() => call('orderApps', order)).then(() => setOrder(null)); setDrag(null); }} onClick={() => launch(a)} onContextMenu={(e) => openMenu(e, a)}>
              <AppArt app={a} size={84} /><b>{a.name}</b><small>{a.last ? `Opened ${ago(a.last)}` : 'Not opened yet'}</small>
            </button>
          ))}
          <button className="tile add" onClick={() => editApp({ page: board })}><span className="art"><Plus size={30} strokeWidth={1.4} /></span><b>Add an icon</b></button>
        </div>
      ) : <Empty icon={AppWindow} title="No icons yet" actions={<><Btn icon={ListPlus} onClick={() => setInstalled(true)}>Pick from installed programs</Btn><Btn icon={Link} onClick={() => editApp({ page: board })}>Add an .exe, folder or link</Btn></>}>Pick from what is already installed, or drag an .exe or shortcut onto this page.</Empty>}
      {menu}{installed && <Installed board={board} onClose={() => setInstalled(false)} onPick={() => { setInstalled(false); editApp({ page: board }); }} />}
    </div>
  );
}
