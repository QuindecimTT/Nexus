import { useEffect, useState } from 'react';
import { Bluetooth, X, Wallpaper } from 'lucide-react';
import { KindIcon, bytes, call, useLoad, useNexus } from './lib.jsx';
import { Btn, Modal } from './ui.jsx';

/** The row for right-click menus. */
export const bluetoothRow = (rels, send) => ['Send via Bluetooth', Bluetooth, () => send(rels)];

/** What is about to be sent. The device is chosen afterwards, every time, so nothing leaves by accident. */
export function SendDialog({ rels, onClose }) {
  const { run, toast } = useNexus();
  const [left, setLeft] = useState(rels), [busy, setBusy] = useState(false), [bt, setBt] = useState(null);
  const [list] = useLoad(() => call('sendList', rels), [], { library: false });
  const look = () => call('bluetooth').then(setBt, () => setBt({ has: true, on: true })); // when Windows does not say, its own window will
  useEffect(() => { look(); }, []);
  const items = Array.isArray(list) ? list.filter((x) => left.includes(x.rel)) : [], total = items.reduce((a, x) => a + x.size, 0), folders = items.some((x) => x.dir);
  const go = () => run(async () => { setBusy(true); try { await call('bluetoothSend', items.map((x) => x.rel)); onClose(); toast('Now choose the device in the Bluetooth window.'); } finally { setBusy(false); } });
  const on = () => run(async () => { setBusy(true); try { await call('radio', 'Bluetooth', true); await look(); } finally { setBusy(false); } });
  return (
    <Modal title="Send via Bluetooth" onClose={onClose} width={500}>
      <p className="modal-text">{items.length === 1 ? 'This will be sent.' : 'These will be sent.'} In the next step you choose the device, and nothing is sent before that.</p>
      {list?.error ? <p className="err">{list.error}</p> : <ul className="send-list" aria-label="What will be sent">{items.map((x) => <li key={x.rel}><KindIcon kind={x.kind} size={20} /><b title={x.path}>{x.name}</b><small>{x.dir ? 'Folder, ' : ''}{bytes(x.size)}</small>{items.length > 1 && <button className="icon-btn" aria-label={`Leave out ${x.name}`} title="Leave out" onClick={() => setLeft(left.filter((r) => r !== x.rel))}><X size={14} /></button>}</li>)}</ul>}
      {folders && <p className="modal-text">Bluetooth can only send files, so each folder is sent as a .zip.</p>}
      {total > 5e7 && <p className="modal-text">{bytes(total)} is a lot for Bluetooth. This can take a long time.</p>}
      {bt && !bt.has && <p className="err">Windows does not find Bluetooth on this computer.</p>}
      {bt?.has && !bt.on && <p className="err">Bluetooth is off.</p>}
      <footer><Btn onClick={onClose}>Cancel</Btn>{bt?.has && !bt.on ? <Btn kind="primary" icon={Bluetooth} disabled={busy} onClick={on}>Turn on Bluetooth</Btn> : <Btn kind="primary" icon={Bluetooth} disabled={busy || !items.length || !bt?.has} onClick={go}>{busy ? 'One moment…' : 'Choose the device'}</Btn>}</footer>
    </Modal>
  );
}

export const backgroundRow = (rel, { run, toast }) => ['Use as background', Wallpaper, () => run(async () => { await call('wallpaperFrom', rel); toast('That is your background now, in this space.'); })];
