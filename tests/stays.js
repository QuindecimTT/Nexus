// Part of desktop.js, so Windows only: the sidebar stays when a program is closed or minimized, and leaves once Nexus is really used.
// It begins, and ends, with Nexus used as the desktop, behind an open Notepad.
const input = require('./input'), { grab } = require('./screen'), { spawn } = require('child_process'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
module.exports = async ({ app, p, call, ok }) => {
  // The mouse has to rest on the sidebar for this, because everywhere else it lets the mouse through to what is behind it.
  const now = async () => { input.move(50, 384); await sleep(500); return look(); }, look = () => app.evaluate(({ BrowserWindow }) => { const w = (v) => BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('view=' + v)), n = global.nexusTest.win32, b = w('sidebar').getBounds(); return { bar: w('sidebar').isVisible(), onTop: n.showsAt(w('sidebar'), { x: b.x + 50, y: Math.round(b.height / 2) }), main: n.inFront(w('main')) }; });
  const does = (what, id) => app.evaluate((_, [k, i]) => global.nexusTest.win32[k](i), [what, id]), open = async () => (await call('windows')).filter((w) => !w.min), say = (s) => JSON.stringify(s);
  // Every program is put away, one after another, the way its own button does it. After the last one Windows has only Nexus left.
  const all = await open(); let s;
  for (const w of all) { await does('activate', w.id); await sleep(500); await does('minimize', w.id); await sleep(900); s = await now(); ok('the sidebar stays when a program is minimized', s.bar && s.onTop, say([w.title, s])); }
  // Whatever Windows chose, the dashboard now gets the keyboard the way it does after the last window.
  const note = all.find((w) => /notepad/i.test(w.exe)); await does('activate', note.id); await sleep(700); await app.evaluate(({ BrowserWindow }, id) => { const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('view=main')); global.nexusTest.win32.minimize(id); global.nexusTest.win32.raise(w); }, note.id); await sleep(900); s = await now(); ok('also when Windows hands the keyboard to the dashboard', s.bar && s.onTop && s.main, say(s)); grab('9b-stays');
  const at = await p.locator('.open-bar h2').boundingBox(); input.drag(Math.round(at.x + at.width / 2), Math.round(at.y + at.height / 2)); await sleep(900); s = await now(); ok('and leaves once the dashboard is clicked', !s.bar && s.main, say(s));
  // The same for closing.
  const had = new Set((await call('windows')).map((w) => w.id)); await does('activate', note.id); await sleep(900); s = await now(); ok('a program in use brings the sidebar', s.bar && s.onTop, say(s));
  spawn('regedit.exe', { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); await sleep(2500); const reg = (await call('windows')).find((w) => !had.has(w.id)); if (reg) { await does('activate', reg.id); await sleep(700); await does('close', reg.id); await sleep(1200); s = await now(); ok('the sidebar stays when a program is closed', s.bar && s.onTop, say([reg.title, s])); } else console.log('nothing opened that could be closed');
  // Asked to stay always, it also stays while the dashboard is used.
  await call('settings', { sidebarAlways: true }); await call('dashboard'); await sleep(1200); s = await now(); ok('the sidebar can stay beside the dashboard too', s.bar && s.onTop && s.main, say(s)); grab('9c-always');
  const at2 = await p.locator('.open-bar h2').boundingBox(); input.drag(Math.round(at2.x + at2.width / 2), Math.round(at2.y + at2.height / 2)); await sleep(900); s = await now(); ok('and a click on the dashboard changes nothing', s.bar && s.onTop && s.main, say(s));
  await call('settings', { sidebarAlways: false }); await sleep(600); s = await look(); ok('until that is turned off', !s.bar, say(s));
  await does('activate', note.id); await sleep(900);
};
