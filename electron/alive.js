// Makes sure a window that should be on the screen is really being drawn. After the monitor slept, the computer was
// locked or the graphics driver restarted, a window can stay black although the page inside it works as before.
const { app, powerMonitor, screen } = require('electron');
const fs = require('fs');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms, or) => Promise.race([Promise.resolve(p).catch(() => or), wait(ms).then(() => or)]);

/** 'ok', or what is wrong: 'gone', 'asleep' (no pictures are made), 'empty' (nothing on the page) or 'black'. */
async function health(win, { look = false, ms = 1500 } = {}) {
  if (win.isDestroyed()) return 'ok';
  const wc = win.webContents;
  if (wc.isCrashed()) return 'gone';
  if (wc.isLoading()) return 'ok'; // judged another time
  const drawn = await within(wc.executeJavaScript(`new Promise((ok) => { setTimeout(() => ok('asleep'), ${ms}); requestAnimationFrame(() => requestAnimationFrame(() => ok(document.getElementById('root')?.childElementCount ? 'ok' : 'empty'))); })`), ms + 1000, 'asleep');
  if (drawn !== 'ok' || !look || win.isDestroyed()) return drawn;
  const im = await within(wc.capturePage(), 3000, null);
  if (!im || im.isEmpty()) return 'ok'; // no picture to judge by
  const px = im.getBitmap();
  for (let i = 0; i + 2 < px.length; i += 28) if (Math.max(px[i], px[i + 1], px[i + 2]) > 90) return 'ok';
  return 'black';
}

/** `parts` are the windows: { name, win(), look, wake(), rebuild() }. */
function alive({ parts, log }) {
  const busy = new Set(), made = new Map();
  let doubt = false, timer;
  const shown = (p) => { const w = p.win(); return w && !w.isDestroyed() && w.isVisible() && !w.isMinimized() ? w : null; };
  /** Three times in a minute is enough: if that does not help, making it once more will not either. */
  async function rebuild(p, why) {
    const t = (made.get(p) || []).filter((x) => Date.now() - x < 60000); if (t.length >= 3) return log(`${p.name}: ${why}, gave up for now`);
    made.set(p, [...t, Date.now()]); log(`${p.name}: ${why}, made again`); await p.rebuild();
  }
  async function check(p, look) {
    if (busy.has(p) || !shown(p)) return; busy.add(p);
    try {
      const w = shown(p), judge = () => health(w, { look: look && p.look });
      let is = await judge(); if (is === 'ok' || shown(p) !== w) return;
      if (p.wake && is !== 'gone' && is !== 'empty') { log(`${p.name}: ${is}, woken`); p.wake(); await wait(400); if (shown(p) !== w) return; is = await judge(); }
      if (is !== 'ok' && shown(p) === w) await rebuild(p, is);
    } catch (e) { log(`${p.name}: ${e.message}`); } finally { busy.delete(p); }
  }
  /** Something happened that windows do not always survive. Several of these come together, so it waits for the last. */
  function shaken(why, ms = 1500) { doubt = true; log(why); clearTimeout(timer); timer = setTimeout(() => { for (const p of parts) check(p, true); }, ms); }
  for (const e of ['resume', 'unlock-screen']) powerMonitor.on(e, () => shaken(e, 2500));
  for (const e of ['display-added', 'display-removed']) screen.on(e, () => shaken(e, 2500));
  app.on('child-process-gone', (_e, d) => { if (d.type === 'GPU' && d.reason !== 'clean-exit') shaken(`graphics stopped (${d.reason})`, 2500); });
  return {
    check: (name) => { const p = parts.find((x) => x.name === name); check(p, doubt); if (name === 'dashboard') doubt = false; },
    rebuild: (name, why) => rebuild(parts.find((x) => x.name === name), why), shaken,
  };
}

/** A small diary of such moments, without anything personal, in case it has to be looked up. */
const diary = (file) => (text) => { try { if (fs.existsSync(file) && fs.statSync(file).size > 40000) fs.rmSync(file); fs.appendFileSync(file, `${new Date().toISOString()} ${text}\n`); } catch {} };

module.exports = { alive, diary, health };
