// The parts added in 1.3, driven in the real app: xvfb-run -s "-screen 0 1920x1080x24" node tests/desk.e2e.js [screenshot folder]
const { _electron } = require('playwright-core');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const WIN = process.platform === 'win32', input = require('./input');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-desk-')), shots = process.argv[2] ? path.resolve(process.argv[2]) : path.join(dir, 'shots'); fs.mkdirSync(shots, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), at = (...f) => path.join(dir, ...f);
const until = async (fn, ms = 8000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out: ' + fn); await sleep(80); } };
const step = async (name, fn) => { try { await Promise.race([fn(), sleep(60000).then(() => { throw new Error('took over a minute'); })]); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '\n    ', String(e.stack).split('\n').slice(0, 14).join('\n     ')); process.exitCode = 1; } };
(async () => {
  execFileSync(WIN ? 'python' : 'python3', ['tests/fixtures.py', dir]);
  if (process.env.WM) require('child_process').spawn(process.env.WM, { stdio: 'ignore' });
  // Someone who already used 1.2: a Gallery folder, and things that point into it.
  for (const f of ['library/Gallery/Trip', 'library/Documents', 'library/Files', 'windows/Pictures', 'desktop/School', 'data']) fs.mkdirSync(at(f), { recursive: true });
  fs.copyFileSync(at('src/Harbor.jpg'), at('library/Gallery/Trip/one.jpg')); fs.copyFileSync(at('src/Harbor.jpg'), at('windows/Pictures/from windows.jpg')); fs.writeFileSync(at('desktop/Steam.lnk'), 'x'); fs.writeFileSync(at('desktop/Budget.xlsx'), 'x');
  fs.writeFileSync(at('data/nexus.json'), JSON.stringify({ version: 2, settings: { name: 'Sam', launchAtLogin: true }, pins: ['Gallery/Trip'], recents: [{ rel: 'Gallery/Trip/one.jpg', name: 'one.jpg', kind: 'image', at: 1 }], tabs: [{ id: 'trip', type: 'folder', name: 'Trip', target: at('library', 'Gallery', 'Trip') }], apps: [{ id: 'w1', name: 'Writer', target: at('src', 'Writer.exe'), args: '', page: '', icon: null, auto: null, color: null, launches: 0, last: 0 }] }));
  const errors = [], app = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', ...(WIN ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']), '.'], env: { ...process.env, NEXUS_TEST_DIR: dir, NODE_OPTIONS: '' } });
  app.on('window', (w) => { w.on('pageerror', (e) => errors.push(e.message)); w.on('console', (m) => m.type() === 'error' && errors.push(m.text())); });
  const win = (v) => until(() => app.windows().find((w) => w.url().includes('view=' + v)), 15000), p = await win('main'); p.setDefaultTimeout(7000);
  const call = (...a) => p.evaluate((x) => window.nexus.call(...x), a), shot = (n) => p.screenshot({ path: path.join(shots, n + '.png') }), t = (fn, a) => app.evaluate(fn, a);
  const nav = (l) => p.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: l, exact: true }).click(), entry = (x) => p.locator('.entry', { hasText: x }), branch = (x) => p.locator('.branch', { hasText: x }), saved = () => call('state');
  const section = (l) => p.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: l }).click();
  const seen = (v) => t(({ BrowserWindow }, x) => !!BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=' + x))?.isVisible(), v);
  // Files dragged in from outside, the way the browser engine receives them from Explorer.
  const cdp = await app.context().newCDPSession(p);
  const drag = async (files, to, hold = 0) => { const b = await to.boundingBox(), o = { x: b.x + b.width / 2, y: b.y + b.height / 2, data: { items: [], files, dragOperationsMask: 1 } }; await cdp.send('Input.dispatchDragEvent', { type: 'dragEnter', ...o }); await cdp.send('Input.dispatchDragEvent', { type: 'dragOver', ...o }); if (hold) await sleep(hold); return () => cdp.send('Input.dispatchDragEvent', { type: 'drop', ...o }); };
  await p.getByRole('textbox', { name: 'Search' }).waitFor(); await sleep(900);

  await step('Gallery became Pictures, and everything still points at it', async () => {
    const s = await saved(); assert.ok(fs.existsSync(at('library/Pictures/Trip/one.jpg')) && !fs.existsSync(at('library/Gallery'))); assert.deepEqual([s.pins[0], s.recents[0].rel, s.tabs.find((x) => x.id === 'trip').target], ['Pictures/Trip', 'Pictures/Trip/one.jpg', at('library', 'Pictures', 'Trip')]); await until(async () => (await saved()).version === 3);
  });
  await step('starting with Windows opens the sidebar', async () => {
    assert.deepEqual(await t(() => global.nexusTest.login), { openAtLogin: true, args: ['--sidebar'] }); await call('settings', { bootAs: 'dashboard' }); assert.deepEqual((await t(() => global.nexusTest.login)).args, ['--dashboard']); await call('settings', { bootAs: 'sidebar' });
  });
  await step('files dropped on a folder in the left pane land in that folder', async () => {
    await nav('Files'); await entry('Files').dblclick(); await call('mkdir', 'Documents', 'Letters'); await nav('Files'); await branch('Documents').waitFor();
    let drop = await drag([at('src', 'Harbor.jpg')], branch('Files')); await p.locator('.branch.target', { hasText: 'Files' }).waitFor(); assert.equal(await p.locator('.dropping').count(), 0); await shot('30-drop-left-pane'); await drop(); await until(() => fs.existsSync(at('library/Files/Harbor.jpg'))); assert.ok(fs.existsSync(at('src/Harbor.jpg')), 'the original stays');
    if (await branch('Letters').count() === 0) { drop = await drag([at('src', 'Harbor.jpg')], branch('Documents'), 900); await branch('Letters').waitFor(); } // holding over a closed folder opens it
    drop = await drag([at('src', 'Harbor.jpg'), at('src', 'broadsword concept.png')], branch('Letters')); await drop(); await until(() => fs.existsSync(at('library/Documents/Letters/broadsword concept.png')) && fs.existsSync(at('library/Documents/Letters/Harbor.jpg')));
    drop = await drag([at('src', 'Harbor.jpg')], entry('Pictures')); await p.locator('.entry.target').waitFor(); await drop(); await until(() => fs.existsSync(at('library/Pictures/Harbor.jpg'))); assert.equal(fs.readdirSync(at('library/Files')).length, 1, 'only one copy was made');
  });
  await step('a folder on live sync is the same in Nexus and Windows, and is marked', async () => {
    await entry('Pictures').click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Sync with Windows' }).click(); await p.getByText('They become one folder').waitFor(); await shot('31-sync'); await p.getByRole('button', { name: 'Start syncing' }).click(); await p.locator('.entry.synced', { hasText: 'Pictures' }).waitFor(); await p.locator('.branch.synced').waitFor(); assert.equal(await p.locator('.synced').count(), 2); await sleep(400); await shot('32-synced');
    assert.ok(fs.existsSync(at('windows/Pictures/Trip/one.jpg')) && fs.existsSync(at('windows/Pictures/Harbor.jpg'))); await entry('Pictures').dblclick(); await entry('from windows').waitFor(); await p.locator('.sync-chip').waitFor();
    fs.writeFileSync(at('windows/Pictures/made in windows.txt'), 'x'); await entry('made in windows').waitFor(); fs.rmSync(at('windows/Pictures/made in windows.txt')); await entry('made in windows').waitFor({ state: 'detached' }); await call('mkdir', 'Pictures', 'Made in Nexus'); assert.ok(fs.existsSync(at('windows/Pictures/Made in Nexus')));
    await entry('from windows').dblclick(); await p.locator('.viewer').waitFor(); await p.keyboard.press('Escape'); await nav('Pictures'); await p.getByRole('button', { name: /Trip/ }).last().waitFor();
    await assert.rejects(call('trash', ['Pictures']), /live sync/); assert.ok(fs.existsSync(at('windows/Pictures/Trip/one.jpg')));
  });
  await step('the library moves to a new place and keeps its synced folders', async () => {
    fs.mkdirSync(at('drive')); fs.writeFileSync(at('drive/something else.txt'), 'x'); await t((_, d) => { global.nexusTest.pick = d; }, at('drive'));
    await nav('Settings'); await section('Files and This PC'); await p.getByRole('switch', { name: 'Sync Pictures' }).waitFor(); await p.getByRole('button', { name: 'Change location' }).click(); await p.getByText('Move your files there').waitFor(); await shot('33-library'); await p.getByRole('button', { name: 'Move my files' }).click(); await p.locator('dialog').waitFor({ state: 'detached' });
    const to = at('drive', 'Nexus Library'); assert.equal((await call('info')).library, to); assert.ok(fs.existsSync(path.join(to, 'Files/Harbor.jpg')) && fs.existsSync(path.join(to, 'Documents/Letters/Harbor.jpg')) && !fs.existsSync(at('library/Files'))); assert.equal((await saved()).library, to); assert.ok((await call('list', 'Pictures')).some((e) => e.name === 'from windows.jpg'));
    await nav('Files'); await entry('Files').dblclick(); await entry('Harbor').waitFor(); fs.writeFileSync(path.join(to, 'Files/new here.txt'), 'x'); await entry('new here').waitFor(); await assert.rejects(call('setLibrary', path.join(to, 'Files', 'x'), true), /outside/);
    await nav('Settings'); await section('Files and This PC'); await p.getByRole('switch', { name: 'Sync Pictures' }).click(); await p.getByRole('button', { name: 'Stop syncing' }).click(); await until(async () => !(await saved()).links.length); assert.ok(fs.existsSync(at('windows/Pictures/Trip/one.jpg'))); assert.deepEqual(await call('list', 'Pictures'), []);
  });
  await step('the home page shows open windows, the desktop, quick controls and a note', async () => {
    await t((_, exe) => { global.nexusTest.windows = [{ id: '11', title: 'Chapter two', exe, front: true, min: false }, { id: '12', title: 'Inbox', exe: '', front: false, min: true }]; }, at('src', 'Writer.exe')); await nav('Home');
    if (WIN) { await call('windows'); } else { await p.locator('.launch .app.live', { hasText: 'Writer' }).waitFor(); await p.locator('.running .go', { hasText: 'Chapter two' }).click(); await until(async () => (await t(() => global.nexusTest.did))?.join() === '11,activate'); await p.locator('.running li', { hasText: 'Inbox' }).hover(); await p.getByRole('button', { name: 'Close Inbox' }).click(); await until(async () => (await t(() => global.nexusTest.did)).join() === '12,close'); }
    await p.locator('.desk-grid button', { hasText: 'Steam' }).waitFor(); fs.writeFileSync(at('desktop/Later.txt'), 'x'); await p.locator('.desk-grid button', { hasText: 'Later' }).waitFor(); await p.getByRole('button', { name: 'Add all' }).click(); await p.locator('.launch .app', { hasText: 'Steam' }).waitFor(); assert.equal(await call('adoptDesktop'), 0);
    if (!WIN) { await p.getByRole('button', { name: 'Next track' }).click(); await until(async () => (await t(() => global.nexusTest.media)) === 'next'); }
    await p.locator('.p-off').click(); assert.equal(await t(() => global.nexusTest.power), undefined); await p.getByRole('dialog').getByRole('button', { name: 'Shut down' }).click(); await until(async () => (await t(() => global.nexusTest.power)) === 'off'); await assert.rejects(call('power', 'constructor'), /Not allowed/);
    await p.getByLabel('Note', { exact: true }).fill('buy a lantern'); await until(async () => (await saved()).note === 'buy a lantern'); await sleep(2600); await shot('34-home');
    await nav('Make wide'); await p.locator('.rail.wide').waitFor(); await nav('Make narrow');
  });
  await step('the sidebar can be dragged, and shrinks to a circle that can sit anywhere', async () => {
    await call('sidebar'); const s = await win('sidebar'), box = () => t(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('sidebar')).getBounds()), set = async () => (await saved()).settings;
    const { width: W, height: H } = await t(({ screen }) => screen.getPrimaryDisplay().workArea), off = Math.round(W * .3), cx = Math.round(W * .36), cy = Math.round(H * .7);
    await until(() => seen('sidebar')); await sleep(900); assert.equal((await box()).x, 0);
    input.drag(50, 110, 50 + off, 300); await until(async () => (await set()).sidebarOffset > 0); let v = await set(), b = await box(); assert.equal(v.sidebarSide, 'left'); assert.ok(Math.abs(v.sidebarOffset - off) < 12 && b.x === v.sidebarOffset && b.y === 0, JSON.stringify([v.sidebarOffset, b])); assert.equal(await seen('main'), false, 'dragging is not a click');
    input.drag(b.x + 50, 110, W - 70, 110); await until(async () => (await set()).sidebarSide === 'right'); await sleep(300); b = await box(); assert.equal(b.x + b.width, W, 'settles against the other edge'); assert.equal((await set()).sidebarOffset, 0);
    input.move(Math.round(W * .45), Math.round(H * .6)); await sleep(500); await s.getByRole('button', { name: 'Shrink to a circle' }).click(); await s.locator('.orb').waitFor(); await sleep(500); b = await box(); assert.equal(b.width, 96); assert.ok(b.x > W - 170 && b.y < 60, JSON.stringify(b)); await s.screenshot({ path: path.join(shots, '35-circle.png'), omitBackground: true });
    input.drag(b.x + 48, b.y + 48, cx, cy); await until(async () => (await saved()).orb); await sleep(200); b = await box(); assert.ok(Math.abs(b.x + 48 - cx) < 12 && Math.abs(b.y + 48 - cy) < 12, JSON.stringify(b)); assert.equal((await set()).sidebarOrb, true, 'a drag does not open it');
    await call('dashboard'); await until(() => seen('main')); await call('sidebar'); await until(() => seen('sidebar')); await sleep(400); assert.deepEqual(await box(), b, 'it stays where it was put');
    input.drag(cx, cy); await s.locator('.dock').waitFor(); assert.equal((await set()).sidebarSide, 'left', 'opens at the side the circle is on'); assert.equal((await box()).width, 300);
    await call('settings', { sidebarAutoOrb: true }); input.move(40, 500); await sleep(500); input.move(Math.round(W * .7), 500); await s.locator('.orb').waitFor(); await call('settings', { sidebarAutoOrb: false, sidebarOrb: false }); await s.locator('.dock').waitFor(); await call('dashboard'); await until(() => seen('main'));
  });
  await step('the passcode enters itself, and freezing from the sidebar stays still', async () => {
    await call('setPin', '482193'); await call('settings', { freezeAuto: true }); await call('sidebar'); await until(() => seen('sidebar')); await sleep(600);
    let bar = await win('sidebar'); await bar.evaluate(() => window.nexus.call('freeze')); let f = await win('freeze'); await f.locator('.frost-core').waitFor(); await until(async () => !(await seen('sidebar')));
    await t(({ BrowserWindow }) => { global.jumps = 0; const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('freeze')); w.on('blur', () => global.jumps++); }); await sleep(3000); assert.equal(await seen('sidebar'), false); assert.equal(await t(() => global.jumps), 0);
    await f.keyboard.type('4821'); await sleep(500); assert.equal(await f.getByText('not right').count(), 0); assert.equal(await f.locator('.dots .on').count(), 4); await f.keyboard.type('93'); await until(() => !app.windows().includes(f)); await until(() => seen('sidebar')); assert.equal(await seen('main'), false, 'back to the sidebar');
    // A passcode from before 1.3 has no known length: four digits are tried, and a longer one can still be typed out.
    const file = at('data/nexus.json'); await sleep(400); assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).pin.len, 6);
    await call('setPin', '4821', '482193'); await call('freeze'); f = await win('freeze'); await f.locator('.frost-core').waitFor(); await sleep(400); await f.keyboard.type('1111'); await f.getByText('not right').waitFor(); await f.keyboard.type('4821'); await until(() => !app.windows().includes(f));
    await call('dashboard'); await until(() => seen('main'));
  });
  console.log(errors.length ? 'page errors:\n' + [...new Set(errors)].join('\n') : 'no page errors'); await Promise.race([app.close().catch(() => {}), sleep(4000)]); process.exit();
})();
