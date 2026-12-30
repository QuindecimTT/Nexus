import { useCallback, useEffect, useRef } from 'react';

/**
 * Drag a box around things to select them. The things carry their address in data-rel.
 * `can` says whether a press may start a box, `sel` is what is selected now, and `onSel` gets the new selection.
 * Holding Ctrl or Shift keeps what was selected before.
 */
export function useLasso(ref, { can, sel, onSel }) {
  const now = useRef(); now.current = { can, sel, onSel };
  const busy = useRef(false), stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);
  const onMouseDown = useCallback((e) => {
    const el = ref.current, r0 = el?.getBoundingClientRect();
    if (e.button !== 0 || !el || e.clientX > r0.left + el.clientWidth || e.clientY > r0.top + el.clientHeight || e.target.closest('input,select,dialog,.menu') || !now.current.can(e)) return;
    const keep = e.ctrlKey || e.shiftKey ? new Set(now.current.sel) : new Set(), flip = e.ctrlKey;
    const from = { x: e.clientX - r0.left + el.scrollLeft, y: e.clientY - r0.top + el.scrollTop };
    let at = { x: e.clientX, y: e.clientY }, box = null, timer = 0, was = '';
    busy.current = true;
    const draw = () => {
      box.style.display = 'none'; const r = el.getBoundingClientRect(), wide = el.scrollWidth, high = el.scrollHeight; box.style.display = ''; // measured without the box, which must never make the page longer
      const x = Math.max(0, Math.min(wide - 2, at.x - r.left + el.scrollLeft)), y = Math.max(0, Math.min(high - 2, at.y - r.top + el.scrollTop));
      const a = { left: Math.min(x, from.x), top: Math.min(y, from.y), right: Math.max(x, from.x), bottom: Math.max(y, from.y) };
      Object.assign(box.style, { left: a.left + 'px', top: a.top + 'px', width: a.right - a.left + 'px', height: a.bottom - a.top + 'px' });
      const out = new Set(keep), dx = r.left - el.scrollLeft, dy = r.top - el.scrollTop;
      for (const n of el.querySelectorAll('[data-rel]')) {
        const b = n.getBoundingClientRect();
        if (b.right - dx < a.left || b.left - dx > a.right || b.bottom - dy < a.top || b.top - dy > a.bottom) continue;
        if (flip && keep.has(n.dataset.rel)) out.delete(n.dataset.rel); else out.add(n.dataset.rel);
      }
      const key = [...out].join('\n'); if (key !== was) { was = key; now.current.onSel(out); }
    };
    const move = (ev) => {
      at = { x: ev.clientX, y: ev.clientY };
      if (!box) {
        if (Math.hypot(at.x - e.clientX, at.y - e.clientY) < 6) return;
        box = document.createElement('div'); box.className = 'lasso'; el.append(box); was = '-';
        // Near the top or bottom edge the page scrolls along.
        timer = setInterval(() => { const r = el.getBoundingClientRect(), d = at.y < r.top + 36 ? at.y - r.top - 36 : at.y > r.bottom - 36 ? at.y - r.bottom + 36 : 0; if (d) { el.scrollTop += Math.max(-26, Math.min(26, d / 2)); draw(); } }, 16);
      }
      draw();
    };
    const end = () => {
      removeEventListener('mousemove', move); removeEventListener('mouseup', end); removeEventListener('blur', end); clearInterval(timer); stop.current = null;
      if (box) { box.remove(); const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 0); }
      setTimeout(() => { busy.current = false; }, 0);
    };
    stop.current = end;
    addEventListener('mousemove', move); addEventListener('mouseup', end); addEventListener('blur', end);
  }, []);
  return [onMouseDown, busy];
}
