import { useEffect, useState } from 'react';
import { ArrowRight, Folder, FolderOpen, HardDriveUpload, RefreshCw } from 'lucide-react';
import { bytes, call, useNexus } from './lib.jsx';
import { Btn, Modal } from './ui.jsx';

/** Marks a folder that is on live sync. */
export const SyncMark = ({ size = 12, lost }) => <span className={'sync-mark' + (lost ? ' lost' : '')} title={lost ? 'The synced folder cannot be found right now' : 'Live sync with a Windows folder'}><RefreshCw size={size} strokeWidth={2.4} aria-label={lost ? 'Synced folder missing' : 'Live sync'} /></span>;

/** Choose the Windows folder a library folder becomes one with. */
export function SyncDialog({ rel, onClose }) {
  const { run, toast } = useNexus();
  const [p, set] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const name = rel.split('/').pop();
  useEffect(() => { call('syncPlan', rel).then(set, (e) => setErr(e.message)); }, [rel]);
  const start = async () => { setBusy(true); try { await call('syncOn', rel, p.to); toast(`${name} is on live sync.`); onClose(); } catch (e) { setErr(e.message); setBusy(false); } };
  return (
    <Modal title={`Sync ${name} with Windows`} onClose={onClose} width={620}>
      <div className="pair"><span><Folder size={26} strokeWidth={1.5} /><b>{name}</b><small>in Nexus</small></span><SyncMark size={20} /><span><Folder size={26} strokeWidth={1.5} /><b>{p?.to.split(/[\\/]/).filter(Boolean).pop() || '…'}</b><small title={p?.to}>{p?.to}</small></span></div>
      <p className="modal-text">They become one folder. Anything you add, change or delete in Nexus happens in Windows right away, and the other way around.{p?.count > 0 && ` The ${p.count === 1 ? 'item' : p.count + ' items'} in ${name} now will move into the Windows folder. Nothing is overwritten: a name that is taken gets a number.`}{p && !p.exists && ' That Windows folder does not exist yet, so Nexus will make it.'}</p>
      {err && <p className="err" role="alert">{err}</p>}
      <footer><Btn icon={FolderOpen} onClick={() => run(async () => { const to = await call('pickSync'); if (to) { set((x) => ({ ...x, to, exists: true })); setErr(''); } })}>Choose another folder</Btn><span className="grow" /><Btn onClick={onClose}>Cancel</Btn><Btn icon={RefreshCw} kind="primary" disabled={!p || busy} onClick={start}>{busy ? 'Starting…' : 'Start syncing'}</Btn></footer>
    </Modal>
  );
}

export const stopSync = (link, { confirm, run, toast }) => confirm({ title: `Stop syncing ${link.rel.split('/').pop()}?`, text: `Everything stays in ${link.path}. The folder in Nexus becomes an empty folder of its own, and no files are deleted.`, ok: 'Stop syncing', onDone: () => run(async () => { await call('syncOff', link.rel); toast('Live sync is off.'); }) });

/** Move the library, or start using one that is somewhere else. */
export function LibraryDialog({ from, plan, onClose, onDone }) {
  const { toast } = useNexus();
  const [busy, setBusy] = useState(''), [err, setErr] = useState(''), [size, setSize] = useState(null);
  useEffect(() => { call('storage').then((s) => setSize(Object.values(s.kinds).reduce((a, k) => a + k.size, 0)), () => {}); }, []);
  const go = async (move) => { setBusy(move ? 'move' : 'use'); setErr(''); try { await call('setLibrary', plan.to, move); toast('Your library has a new home.'); onDone(); onClose(); } catch (e) { setErr(e.message); setBusy(''); } };
  return (
    <Modal title="Change where the library lives" onClose={busy ? () => {} : onClose} width={620}>
      <div className="pair"><span><HardDriveUpload size={26} strokeWidth={1.5} /><b>Now</b><small title={from}>{from}</small></span><ArrowRight size={20} /><span><HardDriveUpload size={26} strokeWidth={1.5} /><b>New</b><small title={plan.to}>{plan.to}</small></span></div>
      <p className="modal-text">{plan.library ? 'There is already a Nexus library in that place. You can use it as it is, or move your files in with it.' : `Move your files there${size ? ` (${bytes(size)} in all)` : ''}, or start with an empty library and leave the old files where they are.`} Synced folders keep working either way.</p>
      {busy === 'move' && <p className="none" role="status">Moving your files. Going to another drive can take a while.</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <footer><Btn disabled={!!busy} onClick={onClose}>Cancel</Btn><span className="grow" /><Btn disabled={!!busy} onClick={() => go(false)}>{plan.library ? 'Use it as it is' : 'Start empty'}</Btn><Btn kind="primary" disabled={!!busy} onClick={() => go(true)}>Move my files</Btn></footer>
    </Modal>
  );
}
