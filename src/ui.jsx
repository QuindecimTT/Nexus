import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

export function Btn({ icon: I, children, kind = '', ...p }) {
  return <button type="button" className={`btn ${kind}${children ? '' : ' only'}`} {...p}>{I && <I size={16} strokeWidth={1.8} aria-hidden />}{children}</button>;
}

export function Modal({ title, onClose, children, width = 480 }) {
  const ref = useRef();
  useEffect(() => { const d = ref.current; if (!d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} className="modal" style={{ width }} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => e.target === ref.current && onClose()}>
      <div className="modal-in">
        <header><h2>{title}</h2><Btn icon={X} kind="ghost" aria-label="Close" onClick={onClose} /></header>
        {children}
      </div>
    </dialog>
  );
}

/** Ask for one line of text. */
export function Ask({ title, label, value = '', ok = 'Save', onDone, onClose }) {
  const [v, set] = useState(value);
  const ref = useRef();
  useEffect(() => { const i = ref.current; i.focus(); const dot = value.lastIndexOf('.'); i.setSelectionRange(0, dot > 0 ? dot : value.length); }, []);
  return (
    <Modal title={title} onClose={onClose} width={420}>
      <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onDone(v.trim()); onClose(); } }}>
        <label className="field"><span>{label}</span><input ref={ref} value={v} onChange={(e) => set(e.target.value)} /></label>
        <footer><Btn onClick={onClose}>Cancel</Btn><button className="btn primary" disabled={!v.trim()}>{ok}</button></footer>
      </form>
    </Modal>
  );
}

export function Confirm({ title, text, ok, onDone, onClose }) {
  return (
    <Modal title={title} onClose={onClose} width={420}>
      <p className="modal-text">{text}</p>
      <footer><Btn onClick={onClose}>Cancel</Btn><Btn kind="danger" autoFocus onClick={() => { onDone(); onClose(); }}>{ok}</Btn></footer>
    </Modal>
  );
}

/** Right-click menu. items: [label, Icon, action, danger?] or null for a divider. */
export function MenuAt({ x, y, items, onClose }) {
  const ref = useRef();
  const [pos, set] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const r = ref.current.getBoundingClientRect();
    set({ left: Math.min(x, innerWidth - r.width - 8), top: Math.min(y, innerHeight - r.height - 8) });
    ref.current.querySelector('button')?.focus();
  }, [x, y]);
  useEffect(() => {
    const out = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const b = [...ref.current.querySelectorAll('button')]; b[(b.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length]?.focus(); }
    };
    addEventListener('mousedown', out, true); addEventListener('keydown', key, true); addEventListener('blur', onClose);
    return () => { removeEventListener('mousedown', out, true); removeEventListener('keydown', key, true); removeEventListener('blur', onClose); };
  }, []);
  return (
    <div className="menu" ref={ref} style={pos} role="menu">
      {items.map((it, i) => it ? <button key={i} role="menuitem" className={it[3] ? 'danger' : ''} onClick={() => { onClose(); it[2](); }}>{(() => { const I = it[1]; return <I size={15} strokeWidth={1.8} aria-hidden />; })()}{it[0]}</button> : <hr key={i} />)}
    </div>
  );
}

export function Seg({ value, options, onChange, label }) {
  return <div className="seg" role="radiogroup" aria-label={label}>{options.map(([v, t]) => <button key={String(v)} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{t}</button>)}</div>;
}
export function Switch({ on, onChange, label }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}><i /></button>;
}

export function Empty({ icon: I, title, children, actions }) {
  return <div className="empty"><span className="halo"><I size={26} strokeWidth={1.5} aria-hidden /></span><h3>{title}</h3><p>{children}</p>{actions && <div className="row">{actions}</div>}</div>;
}

/** Accept files dragged in from Explorer. */
export function useDrop(onPaths) {
  const [over, set] = useState(false);
  const depth = useRef(0);
  const has = (e) => [...e.dataTransfer.types].includes('Files');
  return [over, {
    onDragEnter: (e) => { if (has(e)) { e.preventDefault(); depth.current++; set(true); } },
    onDragOver: (e) => { if (has(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } },
    onDragLeave: (e) => { if (has(e) && --depth.current <= 0) { depth.current = 0; set(false); } },
    onDrop: (e) => { if (!has(e)) return; e.preventDefault(); depth.current = 0; set(false); const p = [...e.dataTransfer.files].map((f) => window.nexus.pathOf(f)).filter(Boolean); if (p.length) onPaths(p); },
  }];
}
