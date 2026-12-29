// Windows only: checks how Nexus sits on the real desktop, next to the taskbar and other windows.
const { _electron } = require('playwright-core'); const input = require('./input'), { grab } = require('./screen');
const fs = require('fs'), os = require('os'), path = require('path'); const { spawn } = require('child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-desk-')); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  spawn('notepad.exe', { detached: true, stdio: 'ignore' }).unref(); await sleep(1500); grab('0-desktop');
  const app = await _electron.launch({ executablePath: require('electron'), args: ['.'], env: { ...process.env, NEXUS_TEST_DIR: dir } });
  const win = async (v) => { for (let i = 0; i < 100; i++) { const w = app.windows().find((x) => x.url().includes('view=' + v)); if (w) return w; await sleep(100); } throw new Error('no ' + v); };
  const info = async (n) => console.log(n, JSON.stringify(await app.evaluate(({ BrowserWindow, screen }) => ({ d: screen.getPrimaryDisplay().bounds, wa: screen.getPrimaryDisplay().workArea, w: BrowserWindow.getAllWindows().map((w) => [w.webContents.getURL().split('view=')[1], w.isVisible(), w.isFullScreen(), w.isKiosk(), w.isAlwaysOnTop(), w.getBounds(), w.getContentBounds()]) }))));
  const p = await win('main'); await sleep(3000); const call = (...a) => p.evaluate((x) => window.nexus.call(...x), a);
  await info('main'); grab('1-main'); input.key('Super'); await sleep(900); await info('main+win'); console.log(await p.evaluate(() => [innerWidth, innerHeight, screenY, scrollY, document.documentElement.scrollTop])); grab('2-main-winkey'); input.key('Escape'); await sleep(500);
  await call('sidebar'); await sleep(2000); await info('bar'); grab('3-sidebar');
  await call('dashboard'); await sleep(800); await call('setPin', '4821'); await call('freeze'); await win('freeze'); await sleep(2500); await info('freeze'); grab('4-freeze'); input.key('Super'); await sleep(900); await info('freeze+win'); grab('5-freeze-winkey');
  await call('unfreeze', '4821'); await sleep(900); process.kill(await app.evaluate(() => process.pid)); process.exit();
})().catch((e) => { console.error(e); process.exit(1); });
