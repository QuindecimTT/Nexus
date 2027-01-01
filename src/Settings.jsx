import { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, ArrowDown, ArrowUp, Database, Download, ExternalLink, Eye, EyeOff, FileText, Folder, FolderOpen, FolderPlus, House, ImagePlus, Images, KeyRound, Keyboard, Palette, PanelLeft, Pencil, Plus, RefreshCw, RotateCcw, Search, SlidersHorizontal, Snowflake, Trash2, Upload, X } from 'lucide-react';
import guide from '../docs/GUIDE.md?raw';
import { AppArt, KIND, bytes, call, nx, useLoad, useNexus } from './lib.jsx';
import { ACCENTS, SCENES, THEMES, accentOf, themeOf, toTheme } from './theme.js';
import { Glimpse } from './Ornament.jsx';
import { LightNav, TabArt, removeTab, tabName } from './Tabs.jsx';
import { LibraryDialog, SyncMark, stopSync } from './Sync.jsx';
import { FileOptions } from './Files.jsx';
import { FontPick } from './Fonts.jsx';
import { SpaceBar } from './Spaces.jsx';
import { PhotosFrom } from './Home.jsx';
import { Btn, Modal, Pick, Seg, Slider, Switch } from './ui.jsx';

export function PinDialog({ onClose, thenFreeze }) {
  const { state, toast, run } = useNexus();
  const [v, set] = useState({ cur: '', a: '', b: '' });
  const [err, setErr] = useState('');
  const field = (k, label, auto) => <label className="field"><span>{label}</span><input type="password" inputMode="numeric" autoFocus={auto} value={v[k]} maxLength={12} onChange={(e) => { set({ ...v, [k]: e.target.value.replace(/\D/g, '') }); setErr(''); }} /></label>;
  const save = async (e) => {
    e.preventDefault();
    if (v.a.length < 4) return setErr('Use at least 4 digits.');
    if (v.a !== v.b) return setErr('The two passcodes do not match.');
    try { await call('setPin', v.a, v.cur); toast('Passcode saved.'); onClose(); if (thenFreeze) run(() => call('freeze')); } catch (x) { setErr(x.message); }
  };
  return (
    <Modal title={state.hasPin ? 'Change freeze passcode' : 'Choose a freeze passcode'} onClose={onClose} width={420}>
      <form onSubmit={save}>
        <p className="modal-text">You will type these numbers to unfreeze your screen. If you forget them, press Ctrl+Alt+Delete and sign out or restart. Nexus always starts unfrozen.</p>
        {state.hasPin && field('cur', 'Current passcode', true)}{field('a', 'New passcode, 4 to 12 digits', !state.hasPin)}{field('b', 'Type it again')}
        {err && <p className="err" role="alert">{err}</p>}
        <footer><Btn onClick={onClose}>Cancel</Btn><button className="btn primary">{thenFreeze ? 'Save and freeze' : 'Save passcode'}</button></footer>
      </form>
    </Modal>
  );
}

const Row = ({ title, note, children }) => <div className="set-row"><div><b>{title}</b>{note && <small>{note}</small>}</div>{children}</div>;
const Group = ({ title, children }) => <section className="card set"><h2>{title}</h2>{children}</section>;

const useSave = () => { const { state, run } = useNexus(); return [state.settings, (p) => run(() => call('settings', p))]; };
function Flip({ k, title, note, of }) { const [s, save] = useSave(); return <Row title={title} note={note}><Switch label={title} on={of ? s[of][k] : s[k]} onChange={(v) => save(of ? { [of]: { [k]: v } } : { [k]: v })} /></Row>; }
function Choice({ k, title, note, options, of }) { const [s, save] = useSave(); return <Row title={title} note={note}><Seg label={title} value={of ? s[of][k] : s[k]} onChange={(v) => save(of ? { [of]: { [k]: v } } : { [k]: v })} options={options} /></Row>; }

/** docs/GUIDE.md, so what is written in the project and in Nexus is always the same. */
function Guide() {
  const bold = (t) => t.split('**').map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));
  return <div className="guide">{guide.split(/^## /m).slice(1).map((part) => { const [title, ...rest] = part.trim().split(/\r?\n/); return <Group key={title} title={title}>{rest.filter(Boolean).map((l) => (l.startsWith('- ') ? <p key={l} className="point">{bold(l.slice(2))}</p> : <p key={l}>{bold(l)}</p>))}</Group>; })}</div>;
}

/** Folders that stay out of Pictures and off the home page. */
function LeftOut() {
  const { state, run } = useNexus(), [folders] = useLoad(() => call('pictureFolders'), [state.leftOut.join('|')]);
  const name = (rel) => rel.replace(/^Pictures\//, '');
  return (
    <Group title="Folders left out">
      <Row title="Leave out a folder" note="It and everything inside it stay out of Pictures and off the home page. The files are not touched, and Files still shows them."><Pick label="Leave out a folder" value="" onChange={(v) => v && run(() => call('leaveOut', v, true))} options={[['', folders?.length ? 'Choose a folder' : 'No folders with pictures'], ...(Array.isArray(folders) ? folders : []).map((f) => [f.rel, `${name(f.rel)} (${f.count})`])]} /></Row>
      <ul className="paths">{state.leftOut.map((f) => <li key={f}><span>{name(f)}</span><button className="icon-btn" aria-label={`Show ${name(f)} in Pictures again`} title="Show in Pictures again" onClick={() => run(() => call('leaveOut', f, false))}><X size={15} /></button></li>)}</ul>
    </Group>
  );
}

/** Press a key combination to set a shortcut. */
function Hotkey({ value, onChange, label }) {
  const [on, set] = useState(false);
  const show = (v) => v.replace('Control', 'Ctrl').split('+').map((k) => <kbd key={k}>{k}</kbd>);
  const key = (e) => {
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') return set(false);
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
    const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean), k = e.code === 'Space' ? 'Space' : /^Key|^Digit/.test(e.code) ? e.code.slice(-1) : /^F\d+$/.test(e.key) || /^(Home|End|Insert|PageUp|PageDown)$/.test(e.key) ? e.key : null;
    if (!k || (!mods.some((m) => m !== 'Shift') && !/^F\d+$/.test(k))) return;
    set(false); onChange([...mods, k].join('+'));
  };
  return <div className="row tight"><button type="button" className={'hotkey' + (on ? ' on' : '')} aria-label={`${label}, ${value || 'off'}`} onClick={() => set(true)} onBlur={() => set(false)} onKeyDown={on ? key : undefined}>{on ? 'Press the keys' : value ? show(value) : 'Off'}</button>{value && <button className="icon-btn" aria-label={`Turn off: ${label}`} title="Turn off" onClick={() => onChange('')}><X size={14} /></button>}</div>;
}

function Text({ value, onSave, label, ...p }) {
  const [v, set] = useState(value);
  useEffect(() => { set(value); }, [value]);
  return <input className="inp" value={v} onChange={(e) => set(e.target.value)} onBlur={() => v.trim() !== value && onSave(v.trim())} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} aria-label={label} spellCheck={false} {...p} />;
}

function Storage() {
  const { run, toast } = useNexus();
  const [s, load] = useLoad(() => call('storage'), []);
  if (!s || s.error) return <p className="none">Adding it up…</p>;
  const kinds = Object.entries(s.kinds).sort((a, b) => b[1].size - a[1].size), sum = kinds.reduce((a, [, k]) => a + k.size, 0);
  return <><Row title={`Your library uses ${bytes(sum)}`} note={kinds.length ? undefined : 'Nothing in it yet.'} />
    {sum > 0 && <><div className="usage" aria-hidden>{kinds.map(([k, v]) => <i key={k} style={{ flex: v.size, background: (KIND[k] || KIND.file)[2] }} />)}</div><ul className="legend">{kinds.map(([k, v]) => <li key={k}><i style={{ background: (KIND[k] || KIND.file)[2] }} />{(KIND[k] || KIND.file)[1]}<em>{bytes(v.size)}</em></li>)}</ul></>}
    <Row title="Thumbnails" note={`${bytes(s.cache)} of small previews. They are made again when needed.`}><Btn onClick={() => run(async () => { await call('clearCache'); toast('Thumbnails cleared.'); load(); })}>Clear</Btn></Row></>;
}

function Updates({ version }) {
  const { run } = useNexus();
  const [u, set] = useState({ status: 'idle' });
  useEffect(() => { call('updateState').then(set); return nx.on('update', set); }, []);
  const note = {
    idle: 'Looks for a newer version on GitHub.', checking: 'Searching…', current: 'You have the newest version.',
    none: 'No versions have been published on GitHub yet.', error: u.message, available: `Version ${u.version} is ready${u.size ? `, ${bytes(u.size)}` : ''}.`,
    downloading: `Downloading version ${u.version}, ${Math.round((u.done || 0) * 100)}%${u.speed > 0 ? `, ${(u.speed / 1e6).toFixed(u.speed < 1e7 ? 1 : 0)} MB a second` : ''}`, ready: 'Nexus closes now and the setup opens. Windows may check the file first, so give it a minute.',
  }[u.status];
  const has = ['available', 'downloading', 'ready'].includes(u.status);
  return (
    <Group title="Updates">
      <div className="set-row"><div role="status"><b>Nexus {version}</b><small className={u.status === 'error' ? 'err' : ''}>{note}</small></div>
        <div className="row">{has ? <><Btn icon={ExternalLink} onClick={() => run(() => call('updatePage'))}>View on GitHub</Btn>{u.canInstall && <Btn icon={Download} kind="primary" disabled={u.status !== 'available'} onClick={() => run(() => call('installUpdate'))}>Download and install</Btn>}</>
          : <Btn icon={RefreshCw} disabled={u.status === 'checking'} onClick={() => run(() => call('checkUpdates'))}>Search for updates</Btn>}</div></div>
      {u.status === 'downloading' && <div className="bar-line"><b style={{ width: `${(u.done || 0) * 100}%` }} /></div>}
      {has && u.notes && <pre className="notes">{u.notes}</pre>}
    </Group>
  );
}

const SECTIONS = [
  ['general', 'General', SlidersHorizontal, 'name location program install open start windows boot desktop taskbar close launch delete confirm greeting windows key alt tab hot corners clipboard copy notifications bell launcher start menu switcher spotify like heart music connect'], ['look', 'Appearance', Palette, 'theme scene colors accent glow motion animation glass corners text size wallpaper background picture video music depth'],
  ['home', 'Home page', House, 'clock seconds 24-hour calendar photos latest pictures thumbnails tasks week icons float greeting cards layout deck orbit desktop note widgets weather spaces timer music playing fahrenheit celsius'], ['sidebar', 'Sidebar and tabs', PanelLeft, 'side screen monitor above wide circle drag move programs windows media music opacity rename image add tab order hide'],
  ['search', 'Search and web', Search, 'google brave browser prefix address engine folders text inside'], ['files', 'Files and This PC', Folder, 'view sort group hidden extensions click preview tree sync live library location directory folder drive zip gif video play'],
  ['gallery', 'Pictures', Images, 'exclude leave out folders screenshots thumbnail size slideshow number numbers gif video play animation'], ['docs', 'Documents', FileText, 'font size page width fill spelling dark white paper txt text html format save list'],
  ['freeze', 'Freeze and security', Snowflake, 'passcode lock pin idle auto enter away message screen saver'], ['keys', 'Shortcuts', Keyboard, 'keys hotkey keyboard launcher clipboard switcher space'],
  ['updates', 'Updates', RefreshCw, 'version github check'], ['guide', 'Guide', BookOpen, 'help how taskbar tray desktop sound network bluetooth notifications hidden folders front behind explain'], ['data', 'Storage and backup', Database, 'export import restore reset library cache thumbnails space'],
];

const CORNERS = [['', 'Nothing'], ['switcher', 'Window switcher'], ['start', 'Start'], ['launcher', 'Launcher'], ['clips', 'Clipboard'], ['notices', 'Notifications'], ['space', 'Next space'], ['desktop', 'Show the desktop']];

/** The heart on the music card works without this. Connected, it also knows which songs were liked before. */
function SpotifyLink() {
  const { state, run, toast } = useNexus(), on = state.spotify?.on, [open, setOpen] = useState(false), [id, setId] = useState(state.spotify?.client || ''), [busy, setBusy] = useState(false), back = 'http://127.0.0.1:8888/callback';
  const go = (e) => { e.preventDefault(); setBusy(true); run(async () => { await call('spotifyConnect', id); toast('Spotify is connected.'); setOpen(false); }).finally(() => setBusy(false)); };
  return <Group title="Spotify"><Row title={on ? 'Spotify is connected' : 'Connect Spotify'} note={on ? 'The heart on the music card shows what is in your Liked Songs, and changes it.' : 'The heart on the music card already works: it presses Like in the window of Spotify, which comes forward for a moment. Connected, it does so quietly, and also knows which songs you liked before. It takes a few minutes and Spotify Premium.'}>{on ? <Btn onClick={() => run(() => call('spotifyLeave'))}>Disconnect</Btn> : !open && <Btn onClick={() => setOpen(true)}>Set it up</Btn>}</Row>
    {!on && open && <form className="sp-steps" onSubmit={go}>
      <p><b>1</b><span>Open the page for developers, sign in and choose <em>Create app</em>. Any name and description will do.</span><Btn icon={ExternalLink} onClick={() => run(() => call('openHit', 'https://developer.spotify.com/dashboard'))}>Open it</Btn></p>
      <p><b>2</b><span>Put this under <em>Redirect URIs</em>, choose <em>Web API</em>, and save: <code>{back}</code></span><Btn onClick={() => run(async () => { await navigator.clipboard.writeText(back); toast('Copied.'); })}>Copy</Btn></p>
      <p><b>3</b><span>Copy the <em>Client ID</em> of your app to here. It is no password.</span></p>
      <div className="row"><input aria-label="Client ID" value={id} onChange={(e) => setId(e.target.value.trim())} placeholder="Client ID" spellCheck={false} /><button className="btn primary" disabled={busy || !id}>{busy ? 'Waiting for Spotify…' : 'Connect'}</button></div></form>}</Group>;
}

/** Which programs get every key to themselves. */
function Games() {
  const [s, save] = useSave(), [apps, set] = useState([]), low = (p) => p.toLowerCase(), on = (x) => s.gameApps.some((g) => low(g) === low(x));
  useEffect(() => { call('recentApps').then((l) => set(l.filter((a) => /\.exe$/i.test(a.exe))), () => {}); }, []);
  const all = [...s.gameApps.filter((g) => !apps.some((a) => low(a.exe) === low(g))).map((g) => ({ key: g, exe: g, name: g.split(/[\\/]/).pop().replace(/\.exe$/i, '') })), ...apps];
  return <Group title="While you play"><Flip k="keysRest" title="Let games have every key" note="While a game is in front, Nexus lets go of its shortcuts and Alt+Tab. They work again as soon as you leave the game. Full-screen games and games from Steam, Epic and other stores are noticed by themselves." />
    {s.keysRest && s.desktopMode && s.winKey && <Flip k="gameStart" title="But the Windows key opens the Nexus menu" note="With this off, it opens the menu of Windows while you play." />}
    {s.keysRest && all.length > 0 && <Row title="Also count these as games" note="For games that run in a window, or any program that needs its own keys. Programs you used lately are listed here." />}
    {s.keysRest && all.length > 0 && <div className="game-list">{all.map((a) => <button key={a.key} aria-pressed={on(a.exe)} onClick={() => save({ gameApps: on(a.exe) ? s.gameApps.filter((g) => low(g) !== low(a.exe)) : [...s.gameApps, a.exe] })}><AppArt app={a} size={26} />{a.name}{on(a.exe) && <Check size={15} />}</button>)}</div>}</Group>;
}

export default function Settings({ route }) {
  const nexus = useNexus(), { state, run, toast, confirm, editTab, go } = nexus;
  const s = state.settings, h = s.home;
  const [at, setAt] = useState(route.ask === 'pin' ? 'freeze' : route.section || 'general');
  const [q, setQ] = useState('');
  const [pin, setPin] = useState(route.ask === 'pin' ? 'freeze' : null);
  const [info, setInfo] = useState(null);
  const [moving, setMoving] = useState(null);
  const [folders, reloadFolders] = useLoad(async () => (await call('list', '')).filter((e) => e.dir), [state.links]);
  const [screens, setScreens] = useState([]);
  const pane = useRef();
  useEffect(() => { const f = () => call('info').then(setInfo); f(); call('displays').then(setScreens); return nx.on('indexed', f); }, []);
  useEffect(() => { if (route.ask === 'pin') { setAt('freeze'); setPin('freeze'); } }, [route]);
  useEffect(() => { pane.current?.scrollTo(0, 0); }, [at]);
  const save = (p) => run(() => call('settings', p));
  const found = SECTIONS.filter(([, t, , words]) => !q.trim() || q.toLowerCase().trim().split(/\s+/).every((w) => (t + ' ' + words).toLowerCase().includes(w)));
  useEffect(() => { if (q.trim() && found.length && !found.some((f) => f[0] === at)) setAt(found[0][0]); }, [q]);
  const shift = (t, d) => { const a = state.tabs.map((x) => x.id), i = a.indexOf(t.id); a.splice(i, 1); a.splice(i + d, 0, t.id); run(() => call('orderTabs', a)); };
  const browserNow = info && (s.browser === 'auto' ? (info.browsers.some((b) => b.id === 'brave') ? 'Brave was found, so it is used.' : 'Brave was not found, so your Windows default is used.') : undefined);

  const body = {
    general: () => <><Group title="You"><Row title="Your name" note="Used in the greeting on the home page."><Text label="Your name" value={s.name} maxLength={40} onSave={(v) => save({ name: v })} /></Row></Group>
      <Group title="Starting up"><Flip k="launchAtLogin" title="Start Nexus with Windows" />{s.launchAtLogin && <Choice k="bootAs" title="When Windows starts, open as" options={[['sidebar', 'Sidebar'], ['dashboard', 'Dashboard']]} />}<Choice k="startIn" title="When you open it yourself, open as" options={[['dashboard', 'Dashboard'], ['sidebar', 'Sidebar']]} /><Row title="First page"><Pick label="First page" value={s.startPage} onChange={(v) => save({ startPage: v })} options={state.tabs.filter((t) => t.type === 'page' && !t.hidden).map((t) => [t.id, tabName(t)])} /></Row></Group>
      <Group title="Instead of the Windows desktop"><Flip k="desktopMode" title="Use Nexus as my desktop" note="The dashboard stays behind your other windows, where the wallpaper normally is. The sidebar appears by itself while you use another program." />{s.desktopMode && <Flip k="clickRaises" title="A click brings Nexus to the front" note="When off, clicking the part of Nexus that shows leaves your windows where they are, like the Windows desktop. Open dashboard, your shortcut, Alt+Tab and its taskbar button always bring it to the front." />}<Flip k="hideTaskbar" title="Hide the Windows taskbar" note="It slides away and comes back when the mouse touches that edge. Closing Nexus puts it back as it was." /><Row title="Desktop icons" note="Adds the program shortcuts on your Windows desktop to Programs."><Btn icon={Plus} onClick={() => run(async () => { const n = await call('adoptDesktop'); toast(n ? `${n} ${n === 1 ? 'icon' : 'icons'} added.` : 'Everything on your desktop is already here.'); })}>Bring them in</Btn></Row></Group>
      <Group title="Panels over your programs"><p className="lead">The launcher, Start, the window switcher, the clipboard and the notifications open over whatever you are doing. Their keys are under Shortcuts.</p>{!s.desktopMode && <p className="lead">The first two and the corners work while Nexus is your desktop, which is turned off above.</p>}
        <Flip k="winKey" title="The Windows key opens Start in Nexus" note="Windows key combinations such as Windows+E keep working as they are." /><Flip k="altTab" title="Alt+Tab shows the switcher of Nexus" />{s.altTab && <Flip k="tabStays" title="Alt+Tab stays open" note="Press it once to open the switcher and again to close it, without holding Alt. When off, letting go of Alt goes to the window you picked." />}<Flip k="ownNotices" title="The bell opens notifications in Nexus" note="Windows may ask once whether Nexus may read them. When it does not allow that, its own panel is one click away." /><Flip k="clips" title="Keep what I copy" note="The last 60 things, only until Nexus closes. What you pin stays. Passwords copied from a password manager are never kept." /></Group>
      <SpotifyLink />
      <Group title="Hot corners"><p className="lead">Push the mouse into a corner of the screen for a moment.</p>{[['tl', 'Top left'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['br', 'Bottom right']].map(([k, t]) => <Row key={k} title={t}><Pick label={t + ' corner'} value={s.hot[k]} onChange={(v) => save({ hot: { [k]: v } })} options={CORNERS} /></Row>)}</Group>
      <Group title="Behavior"><Choice k="onClose" title="The close button" note="The tray icon near the Windows clock always has a real Quit." options={[['quit', 'Quits'], ['sidebar', 'Shrinks'], ['tray', 'Hides']]} /><Choice k="afterLaunch" title="After opening a program" options={[['stay', 'Stay open'], ['sidebar', 'Shrink'], ['minimize', 'Minimize']]} /><Flip k="confirmDelete" title="Ask before deleting" note="Deleted files always go to the Recycle Bin." /></Group>
      <Group title="Where Nexus is"><Row title="Program" note={info?.program}><Btn icon={FolderOpen} onClick={() => run(() => call('openPlace', 'program'))}>Open file location</Btn></Row><Row title="Library" note={info?.library}><Btn icon={FolderOpen} onClick={() => run(() => call('openLibrary'))}>Open library folder</Btn></Row><Row title="Settings and icons" note={info?.data}><Btn icon={FolderOpen} onClick={() => run(() => call('openPlace', 'data'))}>Open settings folder</Btn></Row></Group></>,
    look: () => <><Group title="Theme"><p className="lead">Each one is a place of its own, with its own shapes, letters and colors. Every space keeps its own theme.</p><div className="themes" role="radiogroup" aria-label="Theme">{Object.entries(THEMES).map(([k, [t, note]]) => <button key={k} role="radio" aria-checked={themeOf(s) === k} onClick={() => save(toTheme(s, k))}><Glimpse theme={k} /><b>{t}</b><small>{note}</small></button>)}</div>{s.wallpaper && <p className="lead">Your own picture is shown behind the theme. Remove it below to see the place itself.</p>}</Group>
      <Group title="Scene"><p className="lead">The colors of the lights, in any theme.</p><div className="scenes">{Object.entries(SCENES).map(([k, [t, c, a]]) => <button key={k} aria-pressed={s.scene === k} onClick={() => save({ scene: k, accent: a, accentCustom: '' })}><i style={{ background: `radial-gradient(60% 90% at 15% 20%, ${c[0]}, transparent 70%), radial-gradient(60% 90% at 85% 25%, ${c[1]}, transparent 70%), radial-gradient(70% 80% at 70% 95%, ${c[2]}, transparent 70%), radial-gradient(60% 80% at 20% 95%, ${c[3]}, transparent 70%), #05070b` }} /><b>{t}</b></button>)}</div>
        <Row title="Light color" note="For the sliding light, buttons and highlights."><div className="swatches">{Object.entries(ACCENTS).map(([k, [t, c]]) => <button key={k} style={{ '--c': c }} aria-pressed={!s.accentCustom && s.accent === k} aria-label={t} title={t} onClick={() => save({ accent: k, accentCustom: '' })} />)}<label className="custom" title="Your own color" style={{ '--c': s.accentCustom || '#888' }} data-on={!!s.accentCustom}><input type="color" aria-label="Your own color" value={accentOf(s)} onChange={(e) => save({ accentCustom: e.target.value })} /></label></div></Row></Group>
      <Group title="Background"><Choice k="motion" title="Movement" note="Off also saves battery." options={[['full', 'Full'], ['calm', 'Calm'], ['off', 'Off']]} /><Row title="Brightness of the lights"><Slider label="Brightness of the lights" min={.3} max={1.6} step={.1} value={s.glow} onChange={(v) => save({ glow: v })} show={(v) => `${Math.round(v * 100)}%`} /></Row>
        <Flip k="musicGlow" title="Glow with the music" note="While a song plays, the lights take the colors of its cover." /><Row title="Your own picture or video" note="Shown instead of the moving lights, in this space. A video plays silently in a loop, and rests while a program or game covers it."><div className="row">{s.wallpaper && <Btn onClick={() => run(() => call('setWallpaper', true))}>Remove</Btn>}<Btn icon={ImagePlus} onClick={() => run(() => call('setWallpaper'))}>Choose picture or video</Btn></div></Row>{s.wallpaper && <><Flip k="autoColor" title="Take the colors from it" note="Panels, lights and highlights match your picture." /><Flip k="depth" title="Depth" note="The picture moves a little with your mouse." /></>}{s.wallpaper && <Row title="Darken the picture"><Slider label="Darken the picture" min={0} max={.9} step={.05} value={s.dim} onChange={(v) => save({ dim: v })} show={(v) => `${Math.round(v * 100)}%`} /></Row>}</Group>
      <Group title="Panels and text"><Flip k="glass" title="Glass panels" note="Lets the background shine through. Turn it off on a slow computer." /><Choice k="corners" title="Corners" options={[['round', 'Round'], ['soft', 'Soft'], ['sharp', 'Sharp']]} /><Choice k="textSize" title="Size of everything" options={[[.9, 'Small'], [1, 'Normal'], [1.1, 'Large'], [1.25, 'Largest']]} /></Group></>,
    home: () => <><Group title="Clock"><Choice k="clock24" title="Time" options={[[false, '12-hour'], [true, '24-hour']]} /><Flip k="seconds" title="Show seconds" /><Flip of="home" k="greeting" title="Greeting" /></Group>
      <Group title="Layout"><Choice k="layout" of="home" title="Arrange the home page as" options={[['deck', 'Deck'], ['orbit', 'Orbit']]} /></Group>
      <Group title="Spaces"><p className="lead">Each space has its own background, colors, home page and programs. They are at the top of the home page.</p><div className="row"><SpaceBar /></div></Group>
      <Group title="Widgets"><Choice k="units" title="Weather in" options={[['auto', 'Automatic'], ['f', '°F'], ['c', '°C']]} /><Row title="Widgets on the home page" note="Drag a widget by its top to move it, and by its corner to change its size."><Btn icon={House} onClick={() => go({ page: 'home' })}>Go to the home page</Btn></Row></Group>
      <Group title="Icons"><Row title="Icon size"><Slider label="Icon size" min={.8} max={1.3} step={.1} value={h.iconSize} onChange={(v) => save({ home: { iconSize: v } })} show={(v) => `${Math.round(v * 100)}%`} /></Row><Flip of="home" k="float" title="Icons float gently" note="In the Orbit layout." /></Group>
      <Group title="Pictures card"><Choice k="photosAs" of="home" title="Show as" options={[['grid', 'Thumbnails'], ['one', 'One large picture']]} />{h.photosAs !== 'one' && <Choice k="photosCount" of="home" title="How many at a time" options={[5, 10, 15, 20, 30].map((n) => [n, String(n)])} />}<Row title="Folder" note="Also on the card itself."><PhotosFrom /></Row></Group>
      <Group title="Cards">{[['openBar', 'Open programs', 'A bar with every window you have open, like the taskbar.'], ['tray', 'Taskbar buttons', 'Start, network, sound, battery, notifications, Show desktop and more, at both ends of that bar.'], ...(h.layout === 'deck' ? [['launch', 'Launch', 'Your program icons.'], ['desk', 'Your desktop', 'What is on the Windows desktop.'], ['controls', 'Quick controls', 'Music, volume, lock and shut down.'], ['note', 'Note']] : []), ['system', 'Your computer'], ['week', 'Your week', 'How many things you opened from Nexus each day. Only kept on this computer.'], ['tasks', 'Tasks'], ['calendar', 'Calendar'], ['playing', 'Now playing', 'The song or video that is playing, with its cover.'], ['spotlight', 'Pictures', 'Random pictures from your library.'], ['recent', 'Pick up again']].map(([k, t, n]) => <Flip key={k} of="home" k={k} title={t} note={n} />)}</Group></>,
    sidebar: () => <><Group title="Tabs"><p className="lead">These are in both the full and the shrunken sidebar. Right-click a tab in the sidebar for the same choices.</p><ul className="tab-list">{state.tabs.map((t, i) => <li key={t.id} className={t.hidden ? 'faint' : ''}><span className="kind"><TabArt tab={t} size={18} /></span><b>{tabName(t)}</b><small>{{ page: 'Built in', board: 'Page of icons', folder: t.target, link: t.target, program: t.target }[t.type]}</small>
        <button className="icon-btn" aria-label={`Move ${tabName(t)} up`} disabled={!i} onClick={() => shift(t, -1)}><ArrowUp size={15} /></button><button className="icon-btn" aria-label={`Move ${tabName(t)} down`} disabled={i === state.tabs.length - 1} onClick={() => shift(t, 1)}><ArrowDown size={15} /></button><button className="icon-btn" aria-label={`Edit ${tabName(t)}`} title="Rename or change image" onClick={() => editTab(t)}><Pencil size={15} /></button><button className="icon-btn" aria-label={`${t.hidden ? 'Show' : 'Hide'} ${tabName(t)}`} title={t.hidden ? 'Show' : 'Hide'} onClick={() => run(() => call('saveTab', { ...t, hidden: !t.hidden }))}>{t.hidden ? <EyeOff size={15} /> : <Eye size={15} />}</button>{t.type !== 'page' && <button className="icon-btn" aria-label={`Remove ${tabName(t)}`} title="Remove" onClick={() => removeTab(t, { ...nexus, go: () => {} })}><Trash2 size={15} /></button>}</li>)}</ul><Row title="Add your own"><Btn icon={Plus} kind="primary" onClick={() => editTab({})}>Add a tab</Btn></Row></Group>
      <Group title="Dashboard sidebar"><Flip k="railWide" title="Wide, with names" /><Flip k="railApps" title="Show your program icons" /></Group>
      <Group title="Shrunken sidebar"><Choice k="sidebarOrb" title="Show it as" note="The circle is small and can be dragged anywhere. Click it to open the sidebar." options={[[false, 'Sidebar'], [true, 'Circle']]} /><Flip k="sidebarAutoOrb" title="Turn back into the circle by itself" note="A moment after the mouse leaves the sidebar." />{s.sidebarOffset > 0 && <Row title="Place" note="You dragged the sidebar away from the edge."><Btn onClick={() => save({ sidebarOffset: 0 })}>Back to the edge</Btn></Row>}<Choice k="sidebarSide" title="Side of the screen" options={[['left', 'Left'], ['right', 'Right']]} />{screens.length > 1 && <Row title="Screen"><Pick label="Screen" value={s.sidebarDisplay} onChange={(v) => save({ sidebarDisplay: v })} options={[['primary', 'Main screen'], ...screens.map((d) => [d.id, d.name])]} /></Row>}<Flip k="sidebarAlways" title="Always show the sidebar" note="It stays where it is, also while you use the dashboard. Only the freeze screen covers it." /><Flip k="sidebarOnTop" title="Stay above other windows" note="A game in exclusive fullscreen still covers it. Borderless fullscreen works." /><Flip k="sidebarHover" title="Open wide when the mouse is over it" /><Row title="Solidness"><Slider label="Solidness" min={.4} max={1} step={.05} value={s.sidebarOpacity} onChange={(v) => save({ sidebarOpacity: v })} show={(v) => `${Math.round(v * 100)}%`} /></Row><Flip k="sidebarClock" title="Show the clock" /><Flip k="sidebarNav" title="Show the tabs" /><Flip k="sidebarApps" title="Show your program icons" /><Flip k="sidebarOpen" title="Show open windows" note="Like the taskbar. Click one to go to it." /><Flip k="sidebarMedia" title="Show music and volume buttons" /><Flip k="sidebarPulse" title="Show how busy the computer is" /></Group></>,
    search: () => <><Group title="Web search"><Row title="Search with"><Pick label="Search with" value={s.engine} onChange={(v) => save({ engine: v })} options={[...Object.entries(info?.engines || { google: 'Google' }), ['custom', 'My own address']]} /></Row>
        {s.engine === 'custom' && <Row title="Address" note="What you type is added to the end, or put where you write %s."><Text label="Search address" value={s.engineUrl} placeholder="https://www.google.com/search?q=" onSave={(v) => save({ engineUrl: v })} /></Row>}
        <Row title="Open in" note={browserNow}><div className="row"><Pick label="Open in" value={['auto', 'default'].includes(s.browser) || info?.browsers.some((b) => b.id === s.browser) ? s.browser : 'own'} onChange={(v) => (v === 'own' ? run(() => call('pickBrowser')) : save({ browser: v }))} options={[['auto', 'Brave if installed'], ['default', 'Windows default'], ...(info?.browsers || []).map((b) => [b.id, b.name]), ['own', 'Another program…']]} /></div></Row>
        <Choice k="searchMode" title="The search bar starts on" note="Ctrl+Enter always searches the web." options={[['nexus', 'This computer'], ['web', 'The web']]} /></Group>
      <Group title="Searching this computer"><Flip k="searchContent" title="Look inside text files and documents" /><Row title="Folders to search" note={`Your library, This PC folders and programs are always included.${info ? ` ${info.indexed.toLocaleString()} items are searchable now.` : ''}`}><Btn icon={FolderPlus} onClick={() => run(() => call('addSearchFolder'))}>Add folder</Btn></Row>
        <ul className="paths">{s.searchFolders.map((f) => <li key={f}><span>{f}</span><button className="icon-btn" aria-label={`Stop searching ${f}`} onClick={() => run(() => call('removeSearchFolder', f))}><X size={15} /></button></li>)}</ul></Group></>,
    files: () => <><Group title="How folders look"><p className="lead">The same choices are under Options on every folder.</p><div className="opt-grid"><FileOptions /></div></Group>
      <Group title="Library"><Row title="Library folder" note={info?.libraryLost ? `${info.libraryLost} cannot be found right now, so Nexus is using ${info.library} until it is back.` : info?.library}><div className="row"><Btn icon={FolderOpen} onClick={() => run(() => call('openLibrary'))}>Open</Btn><Btn icon={Pencil} kind="primary" onClick={() => run(async () => { const p = await call('pickLibrary'); if (p?.same) toast('The library is already there.'); else if (p) setMoving(p); })}>Change location</Btn></div></Row><Flip of="files" k="autoplay" title="Play GIFs and videos in Files" note="When off, nothing plays by itself, not in thumbnails, the preview or when a file is opened. Press Play to start it." /><Flip k="keepZips" title="Keep the original .zip after unpacking" note="A copy is stored in Files, under Zip archives." /></Group>
      <Group title="Live sync"><p className="lead">A synced folder is the same folder in Nexus and in Windows. It is marked with <SyncMark size={11} /> everywhere.</p>{Array.isArray(folders) && folders.map((f) => { const l = state.links.find((x) => x.rel === f.rel); return <Row key={f.rel} title={f.name} note={l ? `Synced with ${l.path}${f.sync === 'lost' ? ', which cannot be found right now' : ''}` : 'Only in Nexus'}><Switch label={`Sync ${f.name}`} on={!!l} onChange={() => (l ? stopSync(l, nexus) : nexus.syncFolder(f.rel))} /></Row>; })}</Group>
      <Group title="This PC"><Row title="Folders shown in Nexus" note="Your real folders. Removing one here never deletes anything."><Btn icon={FolderPlus} onClick={() => run(() => call('syncFolders'))}>Add folder</Btn></Row><ul className="paths">{state.synced.map((f) => <li key={f.id}><span>{f.path}</span><button className="icon-btn" aria-label={`Stop showing ${f.path}`} onClick={() => run(() => call('unsyncFolder', f.id))}><X size={15} /></button></li>)}</ul></Group></>,
    gallery: () => <><Group title="Pictures"><Choice k="pictures" title="Show" options={[['folders', 'Folders'], ['all', 'All pictures']]} /><Row title="Photo size"><Slider label="Photo size" min={120} max={340} step={10} value={s.tileSize} onChange={(v) => save({ tileSize: v })} show={(v) => `${v} px`} /></Row><Choice k="numbering" title="Numbers on pictures" note="Automatic shows them when the file names are numbered. There is also a switch at the top of Pictures." options={[['auto', 'Automatic'], ['always', 'On'], ['never', 'Off']]} /><Flip k="animate" title="Play GIFs and videos" note="When off, they stand still until you click them. Also at the top of Pictures." /><Row title="Slideshow speed"><Slider label="Slideshow speed" min={2} max={20} value={s.slideSeconds} onChange={(v) => save({ slideSeconds: v })} show={(v) => `${v} sec`} /></Row></Group><LeftOut /></>,
    docs: () => <Group title="Documents"><Choice k="docType" title="Save new documents as" note="Formatted documents are .html files, which keep fonts, colors, tables and pictures. Plain text keeps only the words. Documents you already have stay as they are." options={[['html', 'Formatted (.html)'], ['txt', 'Text (.txt)']]} /><Choice k="pageFill" title="Page size" options={[[true, 'Fill the window'], [false, 'Set width']]} /><Flip k="docList" title="Show the list of documents beside the page" /><Choice k="paper" title="Page color" options={[['dark', 'Dark'], ['light', 'White']]} /><Row title="Normal font"><FontPick value={s.docFont} usual="Figtree" width={190} onPick={(v) => save({ docFont: v })} /></Row><Row title="Normal text size"><Slider label="Normal text size" min={12} max={24} value={s.docSize} onChange={(v) => save({ docSize: v })} show={(v) => `${v} px`} /></Row>{!s.pageFill && <Row title="Page width"><Slider label="Page width" min={600} max={1400} step={20} value={s.pageWidth} onChange={(v) => save({ pageWidth: v })} show={(v) => `${v} px`} /></Row>}<Flip k="spellcheck" title="Underline spelling mistakes" note="Applies to documents you open from now on." /></Group>,
    freeze: () => <><Group title="Passcode"><Row title="Passcode" note={state.hasPin ? 'Set. The passcode itself is never stored, only a scrambled check of it.' : 'Needed before you can freeze the screen.'}><Btn icon={KeyRound} onClick={() => setPin('set')}>{state.hasPin ? 'Change passcode' : 'Set passcode'}</Btn></Row><Flip k="freezeAuto" title="Enter the passcode by itself" note="Unfreezes as soon as the last number is typed, with no need to press Enter. For a four-digit passcode that is after the fourth." /><Row title="Freeze now" note={s.keys.freeze ? `${s.keys.freeze.replace('Control', 'Ctrl')} does the same from anywhere.` : undefined}><Btn icon={Snowflake} onClick={() => run(() => call('freeze'))}>Freeze screen</Btn></Row>
        <Row title="Freeze by itself" note={state.hasPin ? 'When the mouse and keyboard have not been touched.' : 'Set a passcode first.'}><Pick label="Freeze by itself" value={String(s.freezeIdle)} onChange={(v) => save({ freezeIdle: +v })} options={[['0', 'Never'], ...[2, 5, 10, 15, 30, 60].map((n) => [String(n), `After ${n} minutes`])]} /></Row></Group>
      <Group title="While frozen"><Choice k="freezeStyle" title="Show" options={[['aurora', 'Moving lights'], ['desktop', 'My desktop, held still']]} /><Flip k="freezeClock" title="Show the time" /><Row title="Message" note="For example: Back in ten minutes."><Text label="Message" value={s.freezeText} maxLength={80} onSave={(v) => save({ freezeText: v })} /></Row></Group></>,
    keys: () => <><Group title="From anywhere in Windows"><Row title="Switch between dashboard and sidebar"><Hotkey label="Switch between dashboard and sidebar" value={s.keys.toggle} onChange={(v) => save({ keys: { toggle: v } })} /></Row><Row title="Freeze the screen"><Hotkey label="Freeze the screen" value={s.keys.freeze} onChange={(v) => save({ keys: { freeze: v } })} /></Row>{[['launcher', 'Launcher'], ['clips', 'Clipboard'], ['switcher', 'Window switcher'], ['space', 'Next space']].map(([k, t]) => <Row key={k} title={t}><Hotkey label={t} value={s.keys[k]} onChange={(v) => save({ keys: { [k]: v } })} /></Row>)}</Group>
      <Games />
      <Group title="Inside Nexus"><dl className="keys">{[['Ctrl+K', 'Search'], ['Ctrl+Enter', 'In the search bar: search the web'], ['Ctrl+N', 'New document'], ['F11', 'Fullscreen on or off'], ['Alt+Left, Alt+Right', 'In folders: back and forward'], ['Alt+Up', 'In folders: up one folder'], ['Ctrl+L', 'In folders: type an address'], ['Ctrl+Shift+N', 'In folders: new folder'], ['F2', 'In folders: rename'], ['Ctrl+X, Ctrl+C, Ctrl+V', 'In folders: cut, copy, paste'], ['Alt+Enter', 'In folders: properties']].map(([k, t]) => <div key={k}><dt>{k.split(', ').map((x) => <kbd key={x}>{x}</kbd>)}</dt><dd>{t}</dd></div>)}</dl></Group></>,
    guide: () => <Guide />,
    updates: () => <><Updates version={info?.version} /><Group title="Automatic"><Flip k="updateOnStart" title="Look for updates when Nexus starts" note="Only looks. Nothing is installed until you say so." /></Group></>,
    data: () => <><Group title="Storage"><Storage /></Group>
      <Group title="Backup"><Row title="Save a backup" note="Settings, icons, tabs, tasks and pins in one file. Your library files and passcode are not in it."><Btn icon={Download} onClick={() => run(async () => { const f = await call('backup'); if (f) toast('Backup saved to ' + f); })}>Save backup</Btn></Row><Row title="Restore a backup" note="Replaces your current settings, icons, tabs and tasks."><Btn icon={Upload} onClick={() => run(async () => { if (await call('restore')) toast('Backup restored.'); })}>Choose file</Btn></Row></Group>
      <Group title="Start over"><Row title="Reset settings" note="Your icons, tabs, files and passcode stay."><Btn kind="danger" icon={RotateCcw} onClick={() => confirm({ title: 'Reset all settings?', text: 'Colors, home page, sidebar, search and shortcuts go back to how they started. Your icons, tabs, files and passcode stay.', ok: 'Reset settings', onDone: () => run(async () => { await call('resetSettings'); toast('Settings are back to how they started.'); }) })}>Reset</Btn></Row></Group></>,
  }[at];
  return (
    <div className="page settings">
      <aside><h1>Settings</h1><label className="search-bar small"><Search size={15} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a setting" aria-label="Find a setting" /></label>
        <LightNav active={at} className="set-nav" aria-label="Settings sections">{found.map(([k, t, I]) => <button key={k} data-tab={k} className={at === k ? 'on' : ''} aria-current={at === k ? 'page' : undefined} onClick={() => setAt(k)}><I size={17} strokeWidth={1.7} />{t}</button>)}{!found.length && <p className="none">No setting matches.</p>}</LightNav></aside>
      <div className="set-pane" ref={pane}>{body()}</div>
      {moving && <LibraryDialog from={info?.library} plan={moving} onClose={() => setMoving(null)} onDone={() => { call('info').then(setInfo); reloadFolders(); }} />}
      {pin && <PinDialog thenFreeze={pin === 'freeze'} onClose={() => setPin(null)} />}
    </div>
  );
}
