// Spaces: each has its own background, colors, programs and home page. Orbit turns from one to the next.
import { useState } from 'react';
import { Pencil, Plus, Settings2, Trash2 } from 'lucide-react';
import { AppArt, call, useNexus } from './lib.jsx';
import { SCENES } from './theme.js';
import { GLYPHS } from './Tabs.jsx';
import { stage } from './Backdrop.jsx';
import { Btn, MenuAt, Modal, Seg } from './ui.jsx';

export const spaceNow = (state) => state.spaces.find((s) => s.id === state.space) || state.spaces[0];
/** The icons this space shows. */
export const spaceApps = (state) => { const only = spaceNow(state)?.apps, l = state.apps.filter((a) => !a.page); return only ? l.filter((a) => only.includes(a.id)) : l; };
export const Glyph = ({ name, size = 17 }) => { const I = GLYPHS[name] || GLYPHS.star; return <I size={size} strokeWidth={1.8} aria-hidden />; };
const colorsOfSpace = (s, state) => { const l = s.id === state.space ? state.settings : s.look; return (l.wallpaper && l.autoColor && l.palette ? l.palette.split(',') : (SCENES[l.scene] || SCENES.prism)[1]); };

export function SpaceBar() {
  const { state, run, confirm } = useNexus(), [menu, setMenu] = useState(null), [edit, setEdit] = useState(null);
  const go = (s) => run(() => call('useSpace', s.id)), step = (e) => { if (Math.abs(e.deltaY) > 20) run(() => call('nextSpace', e.deltaY > 0 ? 1 : -1)); };
  const remove = (s) => confirm({ title: `Remove the space “${s.name}”?`, text: 'Its colors and the arrangement of its home page go. Your programs and files stay.', ok: 'Remove', onDone: () => run(() => call('removeSpace', s.id)) });
  return (
    <><div className="spaces" role="tablist" aria-label="Spaces" onWheel={step}>
      {state.spaces.map((s) => { const c = colorsOfSpace(s, state), on = s.id === state.space; return <button key={s.id} role="tab" aria-selected={on} title={on ? `${s.name}. Click to change it` : `Go to ${s.name}`} style={{ '--a': c[0], '--b': c[1], '--d': c[3] }} onClick={() => (on ? setEdit(s) : go(s))} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, items: [['Change it', Pencil, () => setEdit(s)], ...(state.spaces.length > 1 ? [null, ['Remove', Trash2, () => remove(s), true]] : [])] }); }}><Glyph name={s.glyph} /><b>{s.name}</b></button>; })}
      {state.spaces.length < 9 && <button className="new" aria-label="Add a space" title="Add a space" onClick={() => setEdit({})}><Plus size={15} /></button>}
    </div>{menu && <MenuAt {...menu} onClose={() => setMenu(null)} />}{edit && <SpaceEditor space={edit} onClose={() => setEdit(null)} onRemove={state.spaces.length > 1 && edit.id ? () => { setEdit(null); remove(edit); } : null} />}</>
  );
}

export function SpaceEditor({ space, onClose, onRemove }) {
  const { state, run, go } = useNexus(), icons = state.apps.filter((a) => !a.page);
  const [v, set] = useState({ name: space.name || '', glyph: space.glyph || 'sparkles', apps: space.apps || null, scene: 'aurora' }), put = (p) => set({ ...v, ...p });
  const flip = (id) => put({ apps: v.apps.includes(id) ? v.apps.filter((x) => x !== id) : [...v.apps, id] });
  const save = (e) => { e.preventDefault(); run(async () => { const id = await call('saveSpace', { ...space, name: v.name, glyph: v.glyph, apps: v.apps, ...(!space.id && { look: { scene: v.scene, accent: SCENES[v.scene][2], accentCustom: '', wallpaper: '', palette: '' } }) }); onClose(); if (!space.id) await call('useSpace', id); }); };
  return (
    <Modal title={space.id ? `Change ${space.name}` : 'Add a space'} onClose={onClose} width={620}>
      <form onSubmit={save}>
        <label className="field"><span>Name</span><input autoFocus value={v.name} maxLength={24} onChange={(e) => put({ name: e.target.value })} placeholder="Study, Editing, Late night…" /></label>
        <div className="field"><span>Symbol</span><div className="glyphs">{Object.keys(GLYPHS).map((g) => <button key={g} type="button" aria-label={g} aria-pressed={v.glyph === g} onClick={() => put({ glyph: g })}><Glyph name={g} size={18} /></button>)}</div></div>
        {!space.id && <div className="field"><span>Colors</span><div className="scenes tiny">{Object.entries(SCENES).map(([k, [t, c]]) => <button key={k} type="button" aria-pressed={v.scene === k} onClick={() => put({ scene: k })}><i style={{ background: `linear-gradient(120deg, ${c.join(', ')})` }} /><b>{t}</b></button>)}</div></div>}
        <div className="field"><span>Programs around the clock</span><Seg label="Programs around the clock" value={!!v.apps} onChange={(some) => put({ apps: some ? icons.map((a) => a.id) : null })} options={[[false, 'All of them'], [true, 'Only these']]} />
          {v.apps && <div className="space-apps">{icons.map((a) => <button key={a.id} type="button" aria-pressed={v.apps.includes(a.id)} onClick={() => flip(a.id)}><AppArt app={a} size={34} /><b>{a.name}</b></button>)}{!icons.length && <p className="none">Add some programs first.</p>}</div>}</div>
        {space.id && space.id === state.space && <p className="modal-text">The background, colors, layout and widgets you choose while you are in this space belong to it.</p>}
        <footer>{onRemove && <Btn icon={Trash2} kind="danger" onClick={onRemove}>Remove</Btn>}<span className="grow" />{space.id === state.space && <Btn icon={Settings2} onClick={() => { onClose(); go({ page: 'settings', section: 'look' }); }}>Background and colors</Btn>}<Btn onClick={onClose}>Cancel</Btn><button className="btn primary" disabled={!v.name.trim()}>{space.id ? 'Save' : 'Add space'}</button></footer>
      </form>
    </Modal>
  );
}
export const burst = () => stage.burst();
