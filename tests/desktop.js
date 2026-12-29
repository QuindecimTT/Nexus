// Windows only: checks how Nexus sits on the real desktop, next to the taskbar and other windows.
const { _electron } = require('playwright-core'); const input = require('./input'), { grab } = require('./screen');
const fs = require('fs'), os = require('os'), path = require('path'); const { spawn } = require('child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-desk-')); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  spawn('notepad.exe', { detached: true, stdio: 'ignore' }).unref(); await sleep(1500); grab('0-desktop');
  const app = await _electron.launch({ executablePath: require('electron'), args: ['.'], env: { ...process.env, NEXUS_TEST_DIR: dir } });
  const win = async (v) => { for (let i = 0; i < 100; i++) { const w = app.windows().find((x) => x.url().includes('view=' + v)); if (w) return w; await sleep(100); } throw new Error('no ' + v); };
  const info = async (n) => console.log(n, JSON.stringify(await app.evaluate(({ BrowserWindow, screen }) => ({ d: screen.getPrimaryDisplay().bounds, wa: screen.getPrimaryDisplay().workArea, w: BrowserWindow.getAllWindows().map((w) => [w.webContents.getURL().split('view=')[1], w.isVisible(), w.isFullScreen(), w.isKiosk(), w.isAlwaysOnTop(), w.getBounds(), w.getContentBounds()]) }))));
  let bad = 0; const ok = (name, v, extra = '') => { console.log(v ? 'ok  ' : 'FAIL', name, extra); if (!v) bad++; };
  const p = await win('main'); await sleep(3000); const call = (...a) => p.evaluate((x) => window.nexus.call(...x), a);
  const size = () => app.evaluate(({ BrowserWindow, screen }) => { const d = screen.getPrimaryDisplay().bounds; return JSON.stringify(BrowserWindow.getAllWindows().filter((w) => w.isVisible()).map((w) => { const b = w.getBounds(); return b.x === d.x && b.y === d.y && b.width === d.width && b.height === d.height; })); });
  /** Is the pixel at x,y ours? Compares the desktop with the color the page says it drew there. */
  const front = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.webContents.getURL().split('view=')[1] || 'another program');
  await info('main'); grab('1-main'); ok('dashboard covers the screen', (await size()) === '[true]');
  const before = await p.evaluate(() => innerHeight); input.key('Super'); await sleep(900); await info('main+win'); grab('2-main-winkey'); ok('Windows key does not resize the dashboard', (await p.evaluate(() => innerHeight)) === before && (await size()) === '[true]'); input.key('Escape'); await sleep(500);
  await call('sidebar'); await sleep(1800); spawn('notepad.exe', { detached: true, stdio: 'ignore' }).unref(); await sleep(1800); await info('bar'); grab('3-sidebar');
  ok('sidebar is always on top', await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible() && w.isAlwaysOnTop() && w.webContents.getURL().includes('sidebar'))));
  await call('dashboard'); await sleep(800); await call('setPin', '4821'); await call('freeze'); const f = await win('freeze'); await sleep(2500); await info('freeze'); grab('4-freeze');
  const at = await app.evaluate(({ screen }) => screen.getCursorScreenPoint());
  input.key('Super'); await sleep(700); input.key('Alt', 'Tab'); await sleep(700); input.nudge(150, -80); input.nudge(-20, 60); await sleep(700); await info('freeze+win'); grab('5-freeze-winkey');
  ok('Windows key and Alt+Tab do nothing while frozen', (await front()).startsWith('freeze'), await front());
  ok('freeze covers the whole screen', await app.evaluate(({ BrowserWindow, screen }) => { const d = screen.getPrimaryDisplay().bounds, b = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('freeze')).getBounds(); return b.width === d.width && b.height === d.height && b.x === 0 && b.y === 0; }));
  const now = await app.evaluate(({ screen }) => screen.getCursorScreenPoint()); ok('mouse did not move while frozen', now.x === at.x && now.y === at.y, JSON.stringify([at, now]));
  ok('input is blocked by Windows itself', await app.evaluate(() => global.nexusTest.win32.active));
  input.type('4821'); await sleep(300); console.log('typed', await f.evaluate(() => document.querySelectorAll('.dots .on').length)); input.key('Return'); await sleep(1500); ok('passcode still works', !app.windows().includes(f)); input.nudge(30, 30); await sleep(300);
  const after = await app.evaluate(({ screen }) => screen.getCursorScreenPoint()); ok('mouse works again afterwards', after.x !== now.x, JSON.stringify(after)); grab('6-unfrozen');
  process.kill(await app.evaluate(() => process.pid)); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
