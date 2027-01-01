// How sharp, and how often, the background is drawn. Slow graphics get a coarser background first, then coarser rings, then fewer frames.
// Only real drawing counts for that. While someone goes from program to program, Windows lets Nexus draw about once a second,
// which says nothing about the graphics card. It used to look that way, and left the background blurred and jumping every few seconds.
const PAUSE = 250, SETTLE = 1500;

/** `weak` is a computer that draws without a graphics card: there every slow frame is a real one. */
export function quality({ best, least, weak = false }) {
  let slow = 0, count = 0, paused = 0, back = -1e9, calm = 0, rose = 0, wait = 4000;
  const q = { scale: best, fine: 1, gap: 0 }, fresh = () => { slow = count = 0; };
  const lower = (avg) => {
    if (q.gap) return;
    if (q.scale > least) q.scale = Math.max(least, q.scale * (avg > 90 ? .5 : .72)); else if (q.fine > .5) q.fine *= .7; else q.gap = Math.min(avg * 5, weak ? 4000 : 70);
  };
  /** Told about every frame: the time, how long it took, and whether Nexus is the program in use. */
  q.frame = (now, step, used) => {
    if (!weak) {
      if (!used) { back = now; paused = 0; return fresh(); }
      if (now - back < SETTLE) return fresh();
      if (step > PAUSE && ++paused < 8) return fresh(); // one long wait is Windows, many in a row are not
      if (step <= PAUSE) paused = 0;
    } else if (step >= 2500) return;
    slow += step; if (++count < 24 && (count < 5 || slow <= 900)) return;
    const avg = slow / count; fresh();
    if (avg > 26) { calm = 0; if (rose && now - rose < 9000) wait = Math.min(600000, wait * 3); rose = 0; lower(avg); }
    else if (avg < 22 && (q.gap || q.fine < 1 || q.scale < best)) {
      calm ||= now; if (now - calm < wait) return;
      // Everything comes back at once. If that was too early, it is lowered again and the next try waits longer.
      calm = 0; rose = now; q.gap = 0; q.fine = 1; q.scale = best;
    }
  };
  return q;
}
