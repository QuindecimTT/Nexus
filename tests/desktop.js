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
  const p = await win('main'); await sleep(3000); const call = require('./awake')(app, p);
  const size = () => app.evaluate(({ BrowserWindow, screen }) => { const d = screen.getPrimaryDisplay().bounds; return JSON.stringify(BrowserWindow.getAllWindows().filter((w) => w.isVisible()).map((w) => { const b = w.getBounds(); return b.x === d.x && b.y === d.y && b.width === d.width && b.height === d.height; })); });
  /** Is the pixel at x,y ours? Compares the desktop with the color the page says it drew there. */
  const front = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.webContents.getURL().split('view=')[1] || 'another program');
  await info('main'); grab('1-main'); ok('dashboard covers the screen', (await size()) === '[true]');
  const before = await p.evaluate(() => innerHeight); input.key('Super'); await sleep(900); await info('main+win'); grab('2-main-winkey'); ok('Windows key does not resize the dashboard', (await p.evaluate(() => innerHeight)) === before && (await size()) === '[true]'); input.key('Escape'); await sleep(500);
  await call('sidebar'); await sleep(1800); spawn('notepad.exe', { detached: true, stdio: 'ignore' }).unref(); await sleep(1800); await info('bar'); grab('3-sidebar');
  ok('sidebar is always on top', await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible() && w.isAlwaysOnTop() && w.webContents.getURL().includes('sidebar'))));
  await call('dashboard'); await sleep(800); await call('setPin', '4821'); await call('freeze'); const f = await win('freeze'); await sleep(2500); await info('freeze'); grab('4-freeze');
  ok('sidebar steps aside while frozen', await app.evaluate(({ BrowserWindow }) => !BrowserWindow.getAllWindows().some((w) => w.isVisible() && w.webContents.getURL().includes('sidebar'))));
  const at = await app.evaluate(({ screen }) => screen.getCursorScreenPoint());
  input.key('Super'); await sleep(700); input.key('Alt', 'Tab'); await sleep(700); input.nudge(150, -80); input.nudge(-20, 60); await sleep(700); await info('freeze+win'); grab('5-freeze-winkey');
  ok('Windows key and Alt+Tab do nothing while frozen', (await front()).startsWith('freeze'), await front());
  ok('freeze covers the whole screen', await app.evaluate(({ BrowserWindow, screen }) => { const d = screen.getPrimaryDisplay().bounds, b = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('freeze')).getBounds(); return b.width === d.width && b.height === d.height && b.x === 0 && b.y === 0; }));
  const now = await app.evaluate(({ screen }) => screen.getCursorScreenPoint()); ok('mouse did not move while frozen', now.x === at.x && now.y === at.y, JSON.stringify([at, now]));
  ok('input is blocked by Windows itself', await app.evaluate(() => global.nexusTest.win32.active));
  input.type('4821'); await sleep(300); console.log('typed', await f.evaluate(() => document.querySelectorAll('.dots .on').length)); input.key('Return'); await sleep(1500); ok('passcode still works', !app.windows().includes(f)); input.nudge(30, 30); await sleep(300);
  const after = await app.evaluate(({ screen }) => screen.getCursorScreenPoint()); ok('mouse works again afterwards', after.x !== now.x, JSON.stringify(after)); grab('6-unfrozen');
  // Freezing from the sidebar used to flash, because both windows kept climbing over each other.
  await call('sidebar'); await sleep(1500); const bar = await win('sidebar'); await bar.evaluate(() => window.nexus.call('freeze')); await win('freeze'); await sleep(1500);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('freeze')); global.jumps = 0; w.on('blur', () => global.jumps++); });
  let bars = 0; for (let i = 0; i < 40; i++) { bars += await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible() && w.webContents.getURL().includes('sidebar')).length); await sleep(80); }
  grab('7-freeze-from-sidebar'); ok('freeze from the sidebar holds still', !bars && !(await app.evaluate(() => global.jumps)) && (await front()).startsWith('freeze'), `${bars} ${await app.evaluate(() => global.jumps)} ${await front()}`);
  input.type('4821\r'); await sleep(2000); ok('and goes back to the sidebar', await app.evaluate(({ BrowserWindow }) => { const v = (n) => BrowserWindow.getAllWindows().some((w) => w.isVisible() && w.webContents.getURL().includes('view=' + n)); return v('sidebar') && !v('main') && !v('freeze'); }));
  // What is behind the sidebar can be reached once it is a circle, or was dragged away.
  const behind = async () => (await call('windows')).find((w) => w.front)?.exe || ''; const pads = (await call('windows')).filter((w) => /notepad/i.test(w.exe)); for (const w of pads) await app.evaluate((_, id) => global.nexusTest.win32.place(id, { x: 300, y: 120, width: 600, height: 420 }), w.id); await sleep(400); // Windows puts them anywhere, also where the sidebar is
  input.drag(600, 300); await sleep(500); ok('Notepad is in use', /notepad/i.test(await behind()), await behind());
  await call('orb', true); await sleep(900); grab('9-circle'); input.drag(45, 400); await sleep(700); ok('a click where the sidebar was reaches the window behind it', !/notepad/i.test(await behind()) && (await front()) === 'another program', `${await behind()} ${await front()}`); // a window or the bare desktop, but not Nexus
  input.drag(600, 300, 900, 600); await sleep(700); grab('10-circle-moved'); const orb = (await call('state')).orb; ok('the circle can be dragged', orb && Math.abs(orb.x - 900) < 15 && Math.abs(orb.y - 600) < 15, JSON.stringify(orb));
  input.drag(900, 600); await sleep(900); ok('a click on the circle opens the sidebar', !(await call('state')).settings.sidebarOrb); await call('settings', { sidebarSide: 'left' }); await sleep(500);
  input.drag(50, 105, 420, 105); await sleep(700); ok('the sidebar can be dragged', Math.abs((await call('state')).settings.sidebarOffset - 370) < 15, String((await call('state')).settings.sidebarOffset)); grab('11-sidebar-moved'); await call('settings', { sidebarSide: 'left' });
  // Open windows, like the taskbar shows them.
  const list = await call('windows'); console.log('windows', JSON.stringify(list.map((w) => [w.title, w.exe, w.icon, w.min]))); const pad = list.find((w) => /notepad/i.test(w.exe + w.title)); ok('Notepad is listed as open, with its icon', !!pad?.icon); ok('Nexus does not list itself', !list.some((w) => /Nexus sidebar|Nexus is frozen/.test(w.title)));
  if (pad) { const np = await call('saveApp', { name: 'Notepad', target: 'C:\\Windows\\System32\\notepad.exe' }), had = (await call('windows')).length; await call('windowDo', pad.id, 'minimize'); await sleep(700); const how = await call('launch', np.id); await sleep(1500); const now = await call('windows'); ok('a program icon goes to the window that is already open', how === 'switched' && now.length === had && /notepad/i.test(now.find((w) => w.front)?.exe || ''), JSON.stringify([how, had, now.length, now.find((w) => w.front)?.exe]));
    await call('launch', np.id, true); await sleep(2000); ok('and a new one opens when asked', (await call('windows')).length === had + 1); }
  if (pad) { await call('windowDo', pad.id, 'minimize'); await sleep(900); ok('a window can be minimized', (await call('windows')).find((w) => w.id === pad.id)?.min === true); await call('windowDo', pad.id, 'activate'); await sleep(900); ok('and brought back', (await call('windows')).find((w) => w.id === pad.id)?.min === false); const n = (await call('windows')).length; await call('windowDo', pad.id, 'close'); await sleep(1500); ok('and closed', (await call('windows')).length === n - 1); }
  // Icons out of real programs.
  const px = async (exe) => { const n = await call('autoIcon', exe); return n ? app.evaluate(({ nativeImage }, f) => { const i = nativeImage.createFromPath(f), b = i.toBitmap(); let seen = 0; for (let k = 3; k < b.length; k += 4) seen += b[k] > 20; return { w: i.getSize().width, filled: seen / (b.length / 4) }; }, path.join(dir, 'data/icons', n)) : null; };
  for (const exe of [process.execPath, require('electron'), 'C:\\Windows\\explorer.exe', 'C:\\Windows\\regedit.exe', 'C:\\Program Files\\Git\\git-bash.exe']) if (fs.existsSync(exe)) { const r = await px(exe); ok('icon of ' + path.basename(exe), r && r.w >= 48 && r.filled > .1, JSON.stringify(r)); }
  // Standing in for the desktop.
  const bar0 = await app.evaluate(() => global.nexusTest.win32.taskbar()); await call('settings', { hideTaskbar: true }); await sleep(900); ok('taskbar can slide away', (await app.evaluate(() => global.nexusTest.win32.taskbar())) & 1); await call('settings', { hideTaskbar: false }); await sleep(900); ok('and comes back as it was', (await app.evaluate(() => global.nexusTest.win32.taskbar())) === bar0);
  await call('dashboard'); await call('settings', { desktopMode: true }); await sleep(600); await call('openExternalPath', 'C:\\Windows\\System32\\notepad.exe'); await sleep(2500); grab('8-desktop'); const vis = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible()).map((w) => w.webContents.getURL().split('view=')[1]).sort().join()); ok('as the desktop, Nexus stays behind and the sidebar appears', vis === 'main,sidebar' && await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('view=main')); return !global.nexusTest.win32.inFront(w); }), vis);
  await require('./stays')({ app, p, call, ok });
  await require('./taskbar')({ app, p, win, call, ok });
  await require('./explorer')({ app, p, call, ok });
  ok('the Recycle Bin can be counted', (await call('bin')) !== null, JSON.stringify(await call('bin')));
  process.kill(await app.evaluate(() => process.pid)); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
