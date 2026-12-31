import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AppWindow, ArrowDown, ArrowUp, Bell, BookOpen, Bot, Box, Brush, Briefcase, Calendar, Camera, Car, Clapperboard, Cloud, Code2, Coffee, Crown, Dumbbell, ExternalLink, EyeOff, FileText, Flame, FlaskConical, Folder, Gamepad2, Globe, GraduationCap, HardDrive,
  Headphones, Heart, House, ImagePlus, Images, Joystick, Lightbulb, Mail, Map as MapIcon, MessageCircle, Mic, Monitor, Music, Palette, Pencil, PiggyBank, Plane, Plus, Rocket, RotateCcw, Shield, ShoppingCart, Sparkles, Star, Swords, Terminal, Trash2, Tv, Users, Wrench, Zap,
} from 'lucide-react';
import { call, iconUrl, useNexus } from './lib.jsx';
import { Btn, MenuAt, Modal } from './ui.jsx';

export const GLYPHS = { house: House, apps: AppWindow, folder: Folder, drive: HardDrive, images: Images, doc: FileText, star: Star, heart: Heart, game: Gamepad2, joystick: Joystick, swords: Swords, rocket: Rocket, flame: Flame, zap: Zap, sparkles: Sparkles, crown: Crown, globe: Globe, mail: Mail, chat: MessageCircle, users: Users, bell: Bell, music: Music, headphones: Headphones, mic: Mic, movie: Clapperboard, tv: Tv, camera: Camera, brush: Brush, palette: Palette, book: BookOpen, school: GraduationCap, work: Briefcase, calendar: Calendar, idea: Lightbulb, code: Code2, terminal: Terminal, bot: Bot, lab: FlaskConical, tools: Wrench, shield: Shield, box: Box, cloud: Cloud, monitor: Monitor, map: MapIcon, plane: Plane, car: Car, coffee: Coffee, gym: Dumbbell, shop: ShoppingCart, money: PiggyBank };
export const BUILT_IN = { home: ['Home', 'house'], apps: ['Programs', 'apps'], files: ['Files', 'folder'], pc: ['This PC', 'drive'], gallery: ['Pictures', 'images'], docs: ['Documents', 'doc'] };
const TYPES = [['board', 'Page of icons', 'Its own page to fill with programs, folders and links', 'star'], ['folder', 'Folder', 'Opens a folder of this computer inside Nexus', 'folder'], ['link', 'Website', 'Opens a web page in your browser', 'globe'], ['program', 'Program or file', 'Opens it straight away', 'rocket']];

export const tabName = (t) => t.name || BUILT_IN[t.id]?.[0] || 'Tab';
export function TabArt({ tab, size = 21 }) {
  if (tab.icon) return <img className="tab-img" src={iconUrl(tab.icon)} alt="" draggable={false} style={{ width: size + 7, height: size + 7 }} />;
  const I = GLYPHS[tab.glyph] || GLYPHS[BUILT_IN[tab.id]?.[1]] || GLYPHS[TYPES.find((x) => x[0] === tab.type)?.[3]] || Star;
  return <I size={size} strokeWidth={1.7} aria-hidden />;
}

/**
 * A strip of tabs with one light that slides to whichever tab is active, and a softer one that follows the mouse.
 * Anything inside with data-tab takes part. data-tip is the label shown beside it.
 */
export function LightNav({ active, className, tips, children, ...rest }) {
  const nav = useRef(), beam = useRef(), soft = useRef(), was = useRef(null);
  const [tip, setTip] = useState(null);
  const spot = (el) => {
    const g = el.closest('[data-scroll]'), y = el.offsetTop - (g ? g.scrollTop : 0);
    return { left: el.offsetLeft, top: y, width: el.offsetWidth, height: el.offsetHeight, out: g && (y + el.offsetHeight < g.offsetTop + 8 || y > g.offsetTop + g.clientHeight - 8) };
  };
  const put = (el, s) => { for (const k of ['left', 'top', 'width', 'height']) el.style[k] = s[k] + 'px'; el.style.opacity = s.out ? 0 : 1; };
  const place = (slide) => {
    if (!nav.current) return; // a last scroll or resize can arrive after it is gone
    const el = [...nav.current.querySelectorAll('[data-tab]')].find((x) => x.dataset.tab === active);
    if (!el) { beam.current.style.opacity = 0; was.current = null; return; }
    const to = spot(el), from = was.current;
    put(beam.current, to); was.current = to;
    if (!slide || !from || from.top === to.top || document.documentElement.dataset.motion === 'off') return;
    // The light stretches across the gap, then gathers itself on the new tab.
    const top = Math.min(from.top, to.top), px = (t, h) => ({ top: t + 'px', height: h + 'px' });
    beam.current.animate([px(from.top, from.height), { ...px(top, Math.max(from.top, to.top) - top + to.height), offset: .42 }, px(to.top, to.height)], { duration: 460, easing: 'cubic-bezier(.45,.05,.2,1)' });
  };
  useLayoutEffect(() => { place(true); }, [active]);
  useLayoutEffect(() => { place(false); });
  useEffect(() => { const o = new ResizeObserver(() => place(false)); o.observe(nav.current); return () => o.disconnect(); }, [active]);
  const over = (e) => { const el = e.target.closest?.('[data-tab]'); if (!el) return leave(); const s = spot(el); put(soft.current, s); setTip(tips && el.dataset.tip ? { text: el.dataset.tip, top: s.top + s.height / 2 } : null); };
  const leave = () => { if (!soft.current) return; soft.current.style.opacity = 0; setTip(null); };
  return (
    <nav ref={nav} className={'skin ' + className} onMouseOver={over} onMouseLeave={leave} onFocus={over} onBlur={leave} onScrollCapture={() => { place(false); leave(); }} {...rest}>
      <i className="skin-edge" aria-hidden /><i className="skin-light" aria-hidden><b /><b /><b /></i><i className="skin-comet" aria-hidden /><i className="soft" ref={soft} aria-hidden /><i className="beam" ref={beam} aria-hidden />
      {children}
      {tips && tip && <span className="tip" style={{ top: tip.top }}>{tip.text}</span>}
    </nav>
  );
}

export function useTabMenu() {
  const { state, run, editTab, confirm, go } = useNexus();
  const [menu, set] = useState(null);
  const ids = state.tabs.map((t) => t.id);
  const shift = (t, d) => { const a = [...ids], i = a.indexOf(t.id); a.splice(i, 1); a.splice(i + d, 0, t.id); run(() => call('orderTabs', a)); };
  const open = (e, tab) => { e.preventDefault(); e.stopPropagation(); set({ x: e.clientX, y: e.clientY, tab }); };
  const t = menu?.tab;
  const node = menu && <MenuAt x={menu.x} y={menu.y} onClose={() => set(null)} items={[
    ['Rename or change image', Pencil, () => editTab(t)],
    ...(ids.indexOf(t.id) > 0 ? [['Move up', ArrowUp, () => shift(t, -1)]] : []), ...(ids.indexOf(t.id) < ids.length - 1 ? [['Move down', ArrowDown, () => shift(t, 1)]] : []),
    ['Hide', EyeOff, () => run(() => call('saveTab', { ...t, hidden: true }))], ['Add a tab', Plus, () => editTab({})],
    ...(t.type === 'page' ? [] : [null, ['Remove tab', Trash2, () => removeTab(t, { confirm, run, go }), true]]),
  ]} />;
  return [open, node];
}
export const removeTab = (t, { confirm, run, go }) => confirm({ title: `Remove the ${tabName(t)} tab?`, text: t.type === 'board' ? 'Its icons move to Programs, so nothing is lost.' : 'Only the tab is removed. What it opens is not touched.', ok: 'Remove tab', onDone: () => run(async () => { await call('removeTab', t.id); go({ page: 'home' }); }) });

export function TabEditor({ tab, onClose }) {
  const { run, toast, openTab } = useNexus();
  const [t, set] = useState({ type: 'board', name: '', glyph: '', icon: '', target: '', ...tab, ...(tab.id && { name: tabName(tab) }) });
  const [err, setErr] = useState('');
  const patch = (p) => { set((x) => ({ ...x, ...p })); setErr(''); };
  const fresh = !tab.id, needs = ['folder', 'link', 'program'].includes(t.type);
  const browse = () => run(async () => { const p = await call('pickTarget', t.type === 'folder'); if (p) patch({ target: p, name: t.name || p.split(/[\\/]/).filter(Boolean).pop().replace(/\.\w{2,4}$/, '') }); });
  const save = async (e) => { e.preventDefault(); try { const made = await call('saveTab', { ...t, name: t.type === 'page' && t.name.trim() === BUILT_IN[t.id][0] ? '' : t.name }); toast(fresh ? `${made.name} was added to the sidebar.` : 'Tab updated.'); onClose(); if (fresh && t.type === 'board') openTab(made); } catch (x) { setErr(x.message); } };
  return (
    <Modal title={fresh ? 'Add a tab' : 'Edit tab'} onClose={onClose} width={600}>
      <form onSubmit={save}>
        {fresh && <div className="kinds" role="radiogroup" aria-label="What the tab opens">{TYPES.map(([k, name, note, g]) => { const I = GLYPHS[g]; return <button key={k} type="button" role="radio" aria-checked={t.type === k} onClick={() => patch({ type: k, target: '' })}><I size={20} strokeWidth={1.7} /><b>{name}</b><small>{note}</small></button>; })}</div>}
        <label className="field"><span>Name</span><input autoFocus value={t.name} maxLength={40} onChange={(e) => patch({ name: e.target.value })} placeholder={{ board: 'For example: Games', link: 'For example: YouTube' }[t.type] || 'What to call it'} /></label>
        {needs && <label className="field"><span>{t.type === 'link' ? 'Web address' : 'Opens'}</span><div className="row tight"><input value={t.target} onChange={(e) => patch({ target: e.target.value })} spellCheck={false} placeholder={t.type === 'link' ? 'https://' : t.type === 'folder' ? 'C:\\Projects' : 'C:\\Games\\game.exe'} />{t.type !== 'link' && <Btn onClick={browse}>Browse</Btn>}</div></label>}
        <div className="field"><span>Image</span><div className="glyphs">
          <button type="button" className="own" aria-label="Use your own image" title="Use your own image" aria-pressed={!!t.icon} onClick={() => run(async () => { const i = await call('pickIcon'); if (i) patch({ icon: i }); })}>{t.icon ? <TabArt tab={t} size={19} /> : <ImagePlus size={18} />}</button>
          {Object.entries(GLYPHS).map(([k, I]) => <button key={k} type="button" aria-label={k} title={k} aria-pressed={!t.icon && t.glyph === k} onClick={() => patch({ glyph: k, icon: '' })}><I size={18} strokeWidth={1.7} /></button>)}</div>
          {(t.icon || t.glyph) && <div><Btn icon={RotateCcw} kind="ghost" onClick={() => patch({ icon: '', glyph: '' })}>Use default image</Btn></div>}</div>
        {err && <p className="err" role="alert">{err}</p>}
        <footer><Btn onClick={onClose}>Cancel</Btn><button className="btn primary">{fresh ? 'Add tab' : 'Save changes'}</button></footer>
      </form>
    </Modal>
  );
}
