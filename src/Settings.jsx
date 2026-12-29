import { useEffect, useState } from 'react';
import { Download, ExternalLink, FolderOpen, FolderPlus, KeyRound, RefreshCw, Snowflake, X } from 'lucide-react';
import { ACCENTS, bytes, call, nx, useNexus } from './lib.jsx';
import { Btn, Modal, Seg, Switch } from './ui.jsx';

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

function Updates({ version }) {
  const { run } = useNexus();
  const [u, set] = useState({ status: 'idle' });
  useEffect(() => { call('updateState').then(set); return nx.on('update', set); }, []);
  const note = {
    idle: 'Looks for a newer version on GitHub. Nexus only checks when you ask.', checking: 'Searching…', current: 'You have the newest version.',
    none: 'No versions have been published on GitHub yet.', error: u.message, available: `Version ${u.version} is ready${u.size ? `, ${bytes(u.size)}` : ''}.`,
    downloading: `Downloading version ${u.version}, ${Math.round((u.done || 0) * 100)}%`, ready: 'Opening the installer. Nexus will close.',
  }[u.status];
  const has = ['available', 'downloading', 'ready'].includes(u.status);
  return (
    <section><h2>Updates</h2>
      <div className="set-row"><div role="status"><b>Nexus {version}</b><small className={u.status === 'error' ? 'err' : ''}>{note}</small></div>
        <div className="row">{has ? <><Btn icon={ExternalLink} onClick={() => run(() => call('updatePage'))}>View on GitHub</Btn>{u.canInstall && <Btn icon={Download} kind="primary" disabled={u.status !== 'available'} onClick={() => run(() => call('installUpdate'))}>Download and install</Btn>}</>
          : <Btn icon={RefreshCw} disabled={u.status === 'checking'} onClick={() => run(() => call('checkUpdates'))}>Search for updates</Btn>}</div></div>
      {u.status === 'downloading' && <div className="bar-line"><b style={{ width: `${(u.done || 0) * 100}%` }} /></div>}
      {has && u.notes && <pre className="notes">{u.notes}</pre>}
    </section>
  );
}

export default function Settings({ route }) {
  const { state, run } = useNexus();
  const s = state.settings;
  const [pin, setPin] = useState(route.ask === 'pin' ? 'freeze' : null);
  const [name, setName] = useState(s.name);
  const [info, setInfo] = useState(null);
  useEffect(() => { const f = () => call('info').then(setInfo); f(); return nx.on('indexed', f); }, []);
  useEffect(() => { if (route.ask === 'pin') setPin('freeze'); }, [route]);
  const save = (p) => run(() => call('settings', p));
  return (
    <div className="page settings"><header className="page-head"><div><h1>Settings</h1></div></header>
      <section><h2>Look</h2>
        <Row title="Your name" note="Used in the greeting on the home page."><input className="inp" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== s.name && save({ name: name.trim() })} aria-label="Your name" /></Row>
        <Row title="Glow color"><div className="swatches">{Object.entries(ACCENTS).map(([k, [t, c]]) => <button key={k} style={{ '--c': c }} aria-pressed={s.accent === k} aria-label={t} title={t} onClick={() => save({ accent: k })} />)}</div></Row>
        <Row title="Clock"><Seg label="Clock" value={s.clock24} onChange={(v) => save({ clock24: v })} options={[[false, '12-hour'], [true, '24-hour']]} /></Row></section>
      <section><h2>Freeze</h2>
        <Row title="Passcode" note={state.hasPin ? 'Set. The passcode itself is never stored, only a scrambled check of it.' : 'Needed before you can freeze the screen.'}><Btn icon={KeyRound} onClick={() => setPin('set')}>{state.hasPin ? 'Change passcode' : 'Set passcode'}</Btn></Row>
        <Row title="While frozen, show"><Seg label="While frozen, show" value={s.freezeStyle} onChange={(v) => save({ freezeStyle: v })} options={[['aurora', 'Screen saver'], ['desktop', 'My desktop, held still']]} /></Row>
        <Row title="Freeze now" note="Ctrl+Alt+L does the same from anywhere."><Btn icon={Snowflake} onClick={() => run(() => call('freeze'))}>Freeze screen</Btn></Row></section>
      <section><h2>Sidebar and start-up</h2>
        <Row title="Sidebar side"><Seg label="Sidebar side" value={s.sidebarSide} onChange={(v) => save({ sidebarSide: v })} options={[['left', 'Left'], ['right', 'Right']]} /></Row>
        <Row title="Keep the sidebar above other windows"><Switch label="Keep the sidebar above other windows" on={s.sidebarOnTop} onChange={(v) => save({ sidebarOnTop: v })} /></Row>
        <Row title="Start Nexus with Windows"><Switch label="Start Nexus with Windows" on={s.launchAtLogin} onChange={(v) => save({ launchAtLogin: v })} /></Row>
        <Row title="Open as"><Seg label="Open as" value={s.startIn} onChange={(v) => save({ startIn: v })} options={[['dashboard', 'Dashboard'], ['sidebar', 'Sidebar']]} /></Row></section>
      <section><h2>Search and storage</h2>
        <Row title="Folders to search" note={`Your library and installed programs are always included.${info ? ` ${info.indexed.toLocaleString()} items are searchable now.` : ''}`}><Btn icon={FolderPlus} onClick={() => run(() => call('addSearchFolder'))}>Add folder</Btn></Row>
        <ul className="paths">{s.searchFolders.map((f) => <li key={f}><span>{f}</span><button className="icon-btn" aria-label={`Stop searching ${f}`} onClick={() => run(() => call('removeSearchFolder', f))}><X size={15} /></button></li>)}</ul>
        <Row title="Keep the original .zip after unpacking" note="A copy is stored in Files, under Zip archives."><Switch label="Keep the original .zip after unpacking" on={s.keepZips} onChange={(v) => save({ keepZips: v })} /></Row>
        <Row title="Library folder" note={info?.library}><Btn icon={FolderOpen} onClick={() => run(() => call('openLibrary'))}>Open in Explorer</Btn></Row></section>
      <Updates version={info?.version} />
      <section><h2>Shortcuts</h2><dl className="keys">{[['Ctrl+Alt+Space', 'Switch between dashboard and sidebar, from anywhere'], ['Ctrl+Alt+L', 'Freeze the screen, from anywhere'], ['Ctrl+K', 'Search'], ['Ctrl+N', 'New document'], ['F11', 'Fullscreen on or off']].map(([k, t]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{t}</dd></div>)}</dl></section>
      {pin && <PinDialog thenFreeze={pin === 'freeze'} onClose={() => setPin(null)} />}
    </div>
  );
}
