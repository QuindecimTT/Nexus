// A window that stopped drawing is noticed and repaired: WM=openbox xvfb-run -a -s "-screen 0 1920x1080x24" node tests/alive.e2e.js
const { _electron } = require('playwright-core');
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const WIN = process.platform === 'win32', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-alive-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await Promise.resolve(fn()).catch(() => null); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out: ' + fn); await sleep(80); } };
let bad = 0;
(async () => {
  if (process.env.WM) spawn(process.env.WM, { stdio: 'ignore' });
  const app = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', ...(WIN ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']), '.'], env: { ...process.env, NEXUS_TEST_DIR: dir } });
  const T = (f, a) => app.evaluate(f, a), log = () => T(() => (global.nexusTest.display || []).join('\n')), clear = () => T(() => { global.nexusTest.display = []; });
  const id = (w = 'main') => T((_, w) => global.nexusTest[w]().webContents.id, w), js = (code, w = 'main') => T((_, [c, w]) => global.nexusTest[w]().webContents.executeJavaScript(c), [code, w]);
  const fine = () => until(() => js(`!!document.querySelector('.rail') && new Promise((ok) => requestAnimationFrame(() => ok(true)))`).then(async (v) => v && await T(() => global.nexusTest.main().isVisible())));
  const other = (was, w) => until(async () => (await id(w)) !== was), call = (...a) => js(`window.nexus.call(...${JSON.stringify(a)})`);
  const step = async (name, fn) => { try { await clear(); await Promise.race([fn(), sleep(60000).then(() => { throw new Error('took over a minute'); })]); console.log('ok  ', name); } catch (e) { bad++; console.log('FAIL', name, String(e.message).slice(0, 500), '\n' + await log().catch(() => '')); } };
  const deaf = 'window.requestAnimationFrame = () => 0; 1';
  await until(() => T(() => !!global.nexusTest.main)); await fine(); await sleep(1500);

  await step('a healthy dashboard is left alone', async () => { const was = await id(); await T(() => global.nexusTest.shaken('test')); await sleep(2500); assert.equal(await id(), was); assert.equal(await log(), 'test'); });
  await step('a dashboard that makes no pictures is made again', async () => { const was = await id(); await js(deaf); await call('dashboard'); await other(was); await fine(); assert.match(await log(), /dashboard: asleep, woken[^]*made again/); await sleep(800); });
  await step('and so is a black one', async () => { const was = await id(); await js(`document.documentElement.style.background = '#000'; document.body.style.visibility = 'hidden'; 1`); await sleep(300); await T(() => global.nexusTest.shaken('test')); await other(was); await fine(); assert.match(await log(), /dashboard: black/); await sleep(800); });
  await step('a page that fails to draw comes back', async () => { const was = await id(); await T(() => global.nexusTest.main().webContents.send('nexus:event', 'state', { settings: {} })); await other(was); await fine(); await sleep(800); });
  await step('a new background follows when the graphics forget the old one', async () => { await js(`window.__c = document.querySelector('canvas.scene'); __c.getContext('webgl').getExtension('WEBGL_lose_context').loseContext(); 1`); await until(() => js(`document.querySelector('canvas.scene') !== window.__c && !document.querySelector('canvas.scene').getContext('webgl').isContextLost()`)); });
  await step('the sidebar comes back after a crash', async () => { const was = await id('bar'); await T(() => global.nexusTest.bar().webContents.forcefullyCrashRenderer()); await other(was, 'bar'); await until(() => js(`document.getElementById('root').childElementCount > 0`, 'bar')); });

  await call('setPin', '4821'); const cover = (code) => T((_, c) => global.nexusTest.freeze.wins.find((w) => w.__primary).webContents.executeJavaScript(c), code), dots = () => cover(`document.querySelectorAll('.dots .on').length`);
  const press = (keys) => T(async (_, keys) => { for (const k of keys) { const w = global.nexusTest.freeze.wins.find((x) => x.__primary).webContents; for (const type of ['keyDown', ...(k.length === 1 ? ['char'] : []), 'keyUp']) w.sendInputEvent({ type, keyCode: k }); await new Promise((r) => setTimeout(r, 120)); } }, keys);
  await step('a freeze screen that does not draw is replaced, and keeps what was typed', async () => {
    await call('freeze'); await until(() => cover(`!!document.querySelector('.dots')`)); await sleep(1500); const at = () => T(() => global.nexusTest.freeze.wins.find((w) => w.__primary).id), was = await at();
    await cover(deaf); await press(['4', '8']); await until(async () => (await at()) !== was); await press(['2']); await until(async () => (await dots()) === 3); assert.match(await log(), /freeze: asleep/);
    await until(() => T(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('freeze')).length === 1)); assert.ok(await T(() => global.nexusTest.freeze.on));
  });
  await step('after a long freeze the dashboard is there', async () => {
    const was = await id(); await T(() => { global.nexusTest.freeze.since -= 30 * 60000; }); await press(['1', 'Enter']); await until(() => T(() => !global.nexusTest.freeze.on)); await fine(); await sleep(2500); assert.equal(await id(), was); assert.doesNotMatch(await log(), /dashboard/);
  });
  await step('the graphics stop and start again', async () => {
    const pid = await T(({ app: a }) => a.getAppMetrics().find((m) => m.type === 'GPU')?.pid); assert.ok(pid); process.kill(pid); await until(async () => /graphics stopped/.test(await log())); await sleep(4500); await fine();
    assert.ok(await T(async () => { const b = (await global.nexusTest.main().webContents.capturePage()).getBitmap(); for (let i = 0; i < b.length; i += 28) if (b[i] > 90) return true; }), 'the dashboard is not black'); console.log('     ', (await log()).replace(/\n/g, ' | '));
  });
  await step('a crashed dashboard comes back, and can be redrawn by hand', async () => {
    await T(() => { const n = Date.now; Date.now = () => n() + 90000; }); let was = await id(); await T(() => global.nexusTest.main().webContents.forcefullyCrashRenderer()); await other(was); await fine(); await sleep(600);
    was = await id(); await T(() => global.nexusTest.redraw()); await other(was); await fine();
  });
  await Promise.race([app.close().catch(() => {}), sleep(4000)]); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
