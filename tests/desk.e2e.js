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
  const call = require('./awake')(app, p), shot = (n) => p.screenshot({ path: path.join(shots, n + '.png') }), t = (fn, a) => app.evaluate(fn, a);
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
    // A right click on a program: the menu is whole, on top, and the programs stay where they are.
    const icon = p.locator('.launch .app', { hasText: 'Writer' }); await icon.scrollIntoViewIfNeeded(); await sleep(300); const was = await icon.boundingBox(); await icon.click({ button: 'right' }); await p.locator('.menu').waitFor(); await sleep(300); await shot('36-menu'); assert.deepEqual(await icon.boundingBox(), was);
    assert.ok(await p.evaluate(() => [...document.querySelectorAll('.menu button')].every((b) => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })), 'every line can be seen');
    // The picture on a program can be made bigger or smaller, and the card shows it.
    await p.getByRole('menuitem', { name: /Edit name/ }).click(); await p.getByLabel('Image size').fill('1.5'); await sleep(200); await shot('38-image-size'); await p.getByRole('button', { name: 'Save changes' }).click(); await until(async () => (await saved()).apps.find((x) => x.name === 'Writer').zoom === 1.5); await until(async () => /1\.5/.test(await icon.locator('img').getAttribute('style')));
    await p.locator('.p-off').click(); assert.equal(await t(() => global.nexusTest.power), undefined); await p.getByRole('dialog').getByRole('button', { name: 'Shut down' }).click(); await until(async () => (await t(() => global.nexusTest.power)) === 'off'); await assert.rejects(call('power', 'constructor'), /Not allowed/);
    await p.getByLabel('Note', { exact: true }).fill('buy a lantern'); await until(async () => (await saved()).note === 'buy a lantern'); await sleep(2600); await shot('34-home'); await call('settings', { home: { layout: 'orbit' } }); await p.locator('.orbit').waitFor(); if (!WIN) await p.locator('.open-bar li', { hasText: 'Inbox' }).waitFor(); await sleep(700); await shot('49-orbit'); await call('settings', { home: { layout: 'deck' } }); await p.locator('.deck').waitFor();
    await nav('Make wide'); await p.locator('.rail.wide').waitFor(); await nav('Make narrow');
  });
  await step('pictures can be hidden, and thumbnails chosen', async () => {
    await call('import', [at('src', 'Harbor.jpg')], 'Pictures/Trip'); await nav('Pictures'); const card = p.locator('.albums button', { hasText: 'Trip' }).first(), src = () => card.locator('img').first().getAttribute('src'); await card.waitFor(); const plain = await src();
    const menu = async (el, name) => { await el.click({ button: 'right' }); await p.getByRole('menuitem', { name, exact: true }).click(); };
    const bytes = (el) => el.locator('img').first().evaluate(async (e) => { await e.decode(); return [e.src, e.naturalWidth]; });
    await menu(card, 'Hide'); await until(async () => /veil=1/.test(await src())); await sleep(500); assert.ok((await bytes(card))[1] > 0); await shot('39-hidden'); assert.ok(!(await call('somePhotos', 50)).some((x) => x.rel.startsWith('Pictures/Trip')), 'not on the home page either');
    await card.click(); const pic = p.locator('.photos-grid button').first(); await pic.waitFor(); assert.match((await bytes(pic))[0], /clear=1/, 'clear inside'); await p.getByRole('switch', { name: 'Blur pictures' }).click(); await until(async () => /veil=1/.test((await bytes(pic))[0])); await p.getByRole('switch', { name: 'Blur pictures' }).click(); await menu(pic, 'Use as folder thumbnail'); await until(async () => (await saved()).covers['Pictures/Trip']);
    await call('rename', 'Pictures/Trip', 'Journey'); await until(async () => (await saved()).veiled.includes('Pictures/Journey') && (await saved()).covers['Pictures/Journey']); await call('rename', 'Pictures/Journey', 'Trip');
    await nav('Home'); await nav('Pictures'); await menu(card, 'Show again'); await until(async () => /icon\/own/.test(await src()) && !/veil/.test(await src())); await menu(card, 'Use the default thumbnail'); await until(async () => (await src()) === plain);
  });
  await step('latest pictures: thumbnails or one, from any folder, and Pictures can show everything', async () => {
    fs.copyFileSync(at('src/Harbor.jpg'), at('src/Loose.jpg')); await call('importPhotos', [at('src/Loose.jpg')]); await nav('Home'); await p.locator('.spot-grid button[title="Loose.jpg"]').waitFor(); 
    const names = async (n, seed) => (await call('somePhotos', n, '*', seed)).map((x) => x.name).join(); assert.equal(await names(20, 'a'), await names(20, 'a'), 'they stay put until asked'); assert.equal((await call('somePhotos', 2)).length, 2);
    // Enough pictures to overflow the card: they used to slide over each other.
    const heap = path.join((await call('info')).library, 'Pictures/Screenshots/old'); fs.mkdirSync(heap, { recursive: true }); for (let i = 0; i < 40; i++) fs.copyFileSync(at('src/Harbor.jpg'), path.join(heap, `s${i}.jpg`)); await call('import', [at('src/Harbor.jpg')], 'Pictures/Screenshots/old'); await nav('Pictures'); await nav('Home');
    const tiles = p.locator('.spot-grid button'); await until(async () => (await tiles.count()) === 20);
    const gap = await tiles.evaluateAll((b) => { const r = b.map((x) => x.getBoundingClientRect()); let g = 1e9; r.forEach((a, i) => r.slice(i + 1).forEach((c) => { g = Math.min(g, Math.max(Math.max(a.left, c.left) - Math.min(a.right, c.right), Math.max(a.top, c.top) - Math.min(a.bottom, c.bottom))); })); return g; }); assert.ok(gap >= 6, 'gap ' + gap);
    const before = await tiles.evaluateAll((b) => b.map((x) => x.title).join()); await p.getByRole('button', { name: 'Show other pictures' }).click(); await until(async () => (await tiles.evaluateAll((b) => b.map((x) => x.title).join())) !== before);
    await call('settings', { home: { photosCount: 10 } }); await until(async () => (await tiles.count()) === 10); await call('settings', { home: { photosCount: 20 } });
    await shot('40-latest-grid');
    await p.locator('.spot-card select').selectOption({ label: 'Trip' }); await until(async () => (await saved()).settings.home.photosFrom === 'Pictures/Trip'); await until(async () => (await p.locator('.spot-grid button').count()) === 1);
    await call('settings', { home: { photosFrom: '*', photosAs: 'one' } }); await p.locator('.spotlight .spot img').first().waitFor(); await p.locator('.spotlight').hover(); await sleep(400); await shot('41-latest-one'); await call('settings', { home: { photosAs: 'grid' } });
    await nav('Pictures'); await p.getByRole('radio', { name: 'All pictures' }).click(); await p.locator('.photos-grid button[title="Loose.jpg"]').waitFor(); assert.equal(await p.locator('.photos-grid button').count(), (await call('photos')).length); await sleep(500); await shot('42-all-pictures');
    await p.locator('.photos-grid button[title="Loose.jpg"]').click(); await p.getByRole('dialog', { name: 'Loose.jpg' }).waitFor(); await p.keyboard.press('Escape'); await p.getByRole('radio', { name: 'Folders' }).click(); await p.locator('.albums').waitFor();
  });
  await step('folders can be left out of Pictures, and brought back', async () => {
    await nav('Pictures'); const card = p.locator('.albums button', { hasText: 'old' }); await card.click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Leave this folder out of Pictures' }).click(); await until(async () => !(await card.count()));
    assert.ok(!(await call('photos')).some((x) => x.rel.includes('Screenshots')) && !(await call('somePhotos', 99)).some((x) => x.rel.includes('Screenshots'))); assert.ok(fs.existsSync(path.join((await call('info')).library, 'Pictures/Screenshots/old/s1.jpg')), 'the files stay');
    await nav('Settings'); await section('Pictures'); await p.getByText('Screenshots/old').first().waitFor(); await p.getByRole('button', { name: /Show Screenshots\/old in Pictures again/ }).click(); await p.getByLabel('Leave out a folder').selectOption('Pictures/Screenshots'); await until(async () => (await saved()).leftOut.join() === 'Pictures/Screenshots');
    await sleep(300); await shot('50-left-out'); assert.ok(!(await call('albums')).some((x) => x.rel.includes('Screenshots')), 'and everything inside');
  });
  await step('GIFs and videos stand still until asked, and pictures can be numbered', async () => {
    fs.copyFileSync('tests/media/moving.gif', at('src/moving.gif')); fs.copyFileSync('tests/media/clip.webm', at('src/clip.webm')); await call('import', [at('src/moving.gif'), at('src/clip.webm'), at('src/Harbor.jpg')], 'Pictures/Moving');
    await nav('Pictures'); await p.locator('.albums button', { hasText: 'Moving' }).click(); const g = p.locator('.photos-grid'), tile = (n) => g.locator(`button[title="${n}"]`); await tile('clip.webm').waitFor(); await tile('moving.gif').locator('canvas').waitFor(); await sleep(900);
    assert.equal(await g.locator('video[autoplay]').count(), 0); await shot('43-still'); assert.equal(await g.locator('.num').count(), 0); await p.getByRole('switch', { name: 'Numbers' }).click(); await until(async () => (await g.locator('.num').count()) === 3); assert.equal((await saved()).settings.numbering, 'always');
    await p.getByRole('switch', { name: 'Play GIFs and videos' }).click(); await until(() => g.locator('video').evaluate((v) => !v.paused && v.currentTime > 0)); await tile('moving.gif').locator('img').waitFor(); await shot('44-playing'); await p.getByRole('switch', { name: 'Play GIFs and videos' }).click(); await until(async () => (await g.locator('video[autoplay]').count()) === 0); await p.getByRole('switch', { name: 'Numbers' }).click(); await until(async () => (await g.locator('.num').count()) === 0);
    await tile('clip.webm').click(); await until(() => p.locator('.stage video').evaluate((v) => !v.paused)); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.locator('.play-big').waitFor(); await p.locator('.play-big').click(); await p.locator('.stage > img').waitFor(); await p.keyboard.press('Escape'); await p.locator('.viewer').waitFor({ state: 'detached' });
    // Files: nothing plays, not even what was opened, until Play is pressed.
    await p.getByRole('button', { name: 'Open in Files' }).click(); const e = (n) => p.locator('.entry', { hasText: n }); await e('moving').locator('canvas').waitFor(); await sleep(600); assert.equal(await p.locator('.files video[autoplay], .ex-body video[autoplay]').count(), 0); await shot('45-files');
    await e('clip').dblclick(); await p.locator('.stage video').waitFor(); await sleep(700); assert.equal(await p.locator('.stage video').evaluate((v) => v.paused), true); await p.keyboard.press('Escape'); await e('moving').dblclick(); await p.locator('.play-big').waitFor(); await p.keyboard.press('Escape');
  });
  await step('documents keep their formatting, or are .txt when asked, on a page that fills the window', async () => {
    assert.match(await call('newDoc', 'Kept', '<p><strong>bold</strong></p>'), /Kept\.html$/, 'formatted unless asked'); await call('settings', { docType: 'txt' });
    await p.keyboard.press('Control+n'); await p.locator('.ProseMirror').click(); await p.keyboard.type('First line'); await p.keyboard.press('Enter'); await p.keyboard.type('Second line'); const file = async () => path.join((await call('info')).library, 'Documents', 'Untitled.txt'); await until(async () => fs.existsSync(await file()) && fs.readFileSync(await file(), 'utf8') === 'First line\nSecond line');
    const wide = () => p.evaluate(() => document.querySelector('.sheet').getBoundingClientRect().width / document.querySelector('.editor').getBoundingClientRect().width); assert.ok((await wide()) > .95, String(await wide())); await shot('46-document'); await p.getByRole('button', { name: 'Hide the list of documents' }).click(); await until(async () => !(await p.locator('.doc-list').count())); await shot('47-document-alone'); await p.getByRole('button', { name: 'Show the list of documents' }).click();
    await p.getByRole('button', { name: 'Add formatting' }).click(); await p.getByLabel('Bold (Ctrl+B)').waitFor(); await until(async () => (await p.locator('.ProseMirror').innerText()).includes('Second line')); assert.ok(!fs.existsSync(await file())); await shot('48-formatted');
    await p.getByRole('button', { name: 'Export' }).click(); await p.getByRole('button', { name: 'Save a .txt copy in Documents' }).click(); await until(async () => fs.existsSync(await file())); assert.equal(fs.readFileSync(await file(), 'utf8'), 'First line\nSecond line');
  });
  await step('the sidebar can be dragged, and shrinks to a circle that can sit anywhere', async () => {
    await call('sidebar'); const s = await win('sidebar'), box = () => t(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('sidebar')).getBounds()), set = async () => (await saved()).settings;
    const { width: W, height: H } = await t(({ screen }) => screen.getPrimaryDisplay().workArea), off = Math.round(W * .3), cx = Math.round(W * .36), cy = Math.round(H * .7);
    await until(() => seen('sidebar')); await sleep(900); assert.equal((await box()).x, 0);
    await call('saveApp', { name: 'A program with quite a long name that never fits', target: at('src', 'Writer.exe') }); const long = s.locator('.s-apps .glide', { hasText: 'quite a long' }); input.move(40, Math.round(H * .5)); await s.locator('.dock.wide').waitFor(); await long.waitFor({ state: 'attached' }); await long.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(500);
    const x = () => long.locator('i').evaluate((e) => e.getBoundingClientRect().x), x0 = await x(); await sleep(4500); assert.ok(await x() < x0 - 5, 'long names glide'); await s.screenshot({ path: path.join(shots, '37-glide.png') }); input.move(Math.round(W * .7), Math.round(H * .5)); await s.locator('.dock:not(.wide)').waitFor(); await sleep(500);
    input.drag(50, 110, 50 + off, 300); await until(async () => (await set()).sidebarOffset > 0); let v = await set(), b = await box(); assert.equal(v.sidebarSide, 'left'); assert.ok(Math.abs(v.sidebarOffset - off) < 12 && b.x === v.sidebarOffset && b.y === 0, JSON.stringify([v.sidebarOffset, b])); assert.equal(await seen('main'), false, 'dragging is not a click');
    input.drag(b.x + 50, 110, W - 70, 110); await until(async () => (await set()).sidebarSide === 'right'); await sleep(300); b = await box(); assert.equal(b.x + b.width, W, 'settles against the other edge'); assert.equal((await set()).sidebarOffset, 0);
    input.move(Math.round(W * .45), Math.round(H * .6)); await sleep(500); await s.getByRole('button', { name: 'Shrink to a circle' }).click(); await s.locator('.orb').waitFor(); await sleep(500); b = await box(); assert.equal(b.width, 140); assert.ok(Math.abs(b.x + 70 - W * .45) < 3 && Math.abs(b.y + 70 - H * .6) < 3, 'right at the mouse ' + JSON.stringify(b)); await call('orb', true); await until(() => s.locator('.orb.on').count()); await sleep(400); await s.screenshot({ path: path.join(shots, '35-circle.png'), omitBackground: true });
    // The glow has to fade out before the window ends, or it looks cut off.
    const edge = await s.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }), g = c.getContext('2d'); g.drawImage(i, 0, 0); const px = g.getImageData(0, 0, i.width, i.height).data; let m = 0; for (let x = 0; x < i.width; x++) for (const y of [0, i.height - 1]) m = Math.max(m, px[(y * i.width + x) * 4 + 3], px[(x * i.width + y) * 4 + 3]); return m; }, 'data:image/png;base64,' + fs.readFileSync(path.join(shots, '35-circle.png')).toString('base64')); assert.ok(edge <= 2, 'glow at the edge ' + edge);
    input.drag(b.x + 70, b.y + 70, cx, cy); await until(async () => (await saved()).orb); await sleep(200); b = await box(); assert.ok(Math.abs(b.x + 70 - cx) < 12 && Math.abs(b.y + 70 - cy) < 12, JSON.stringify(b)); assert.equal((await set()).sidebarOrb, true, 'a drag does not open it');
    await call('dashboard'); await until(() => seen('main')); await call('sidebar'); await until(() => seen('sidebar')); await sleep(400); assert.deepEqual(await box(), b, 'it stays where it was put');
    input.drag(cx, cy); await s.locator('.dock').waitFor(); assert.equal((await set()).sidebarSide, 'left', 'opens at the side the circle is on'); assert.equal((await box()).width, 300);
    if (!WIN) { const w = (await saved()).apps.find((x) => x.name === 'Writer').id; assert.equal(await call('launch', w), 'switched'); assert.equal((await t(() => global.nexusTest.did)).join(), '11,activate'); }
    await call('settings', { sidebarAutoOrb: true }); input.move(40, 500); await sleep(500); input.move(Math.round(W * .7), 500); await s.locator('.orb').waitFor(); await call('settings', { sidebarAutoOrb: false, sidebarOrb: false }); await s.locator('.dock').waitFor(); await call('dashboard'); await until(() => seen('main'));
  });
  await step('hidden folders can be shown, long folders are whole, and a picture leads back to its folder', async () => {
    const pc = at('plenty'); fs.mkdirSync(path.join(pc, '.kept out', 'in'), { recursive: true }); for (let i = 0; i < 640; i++) fs.mkdirSync(path.join(pc, 'f' + i)); for (const n of ['one', 'two']) fs.copyFileSync(at('src/Harbor.jpg'), path.join(pc, '.kept out', n + '.jpg'));
    await call('syncFolders', [pc]); await nav('This PC'); await call('settings', { files: { view: 'medium', hidden: false } }); await p.getByRole('button', { name: /plenty/ }).first().click(); await entry('f12').first().waitFor();
    // On a screen so large that nothing needs to scroll, the rest still has to come.
    const css = await p.addStyleTag({ content: '.v-list { columns: 60px; } .v-list .entry { height: 4px; min-height: 0; padding: 0 !important; overflow: hidden; }' }); await call('settings', { files: { view: 'list' } }); await until(async () => (await p.locator('.entry').count()) === 640); await css.evaluate((e) => e.remove());
    assert.equal(await entry('kept out').count(), 0); await p.getByRole('button', { name: 'Show 1 hidden item' }).click(); await entry('kept out').waitFor(); await p.locator('.branch.faint', { hasText: 'kept out' }).waitFor(); await shot('52-hidden');
    await entry('kept out').dblclick(); await entry('one').dblclick(); await p.locator('.viewer').waitFor(); await p.keyboard.press('ArrowRight'); await p.getByRole('dialog', { name: 'two.jpg' }).waitFor(); await p.keyboard.press('Escape'); await p.locator('.viewer').waitFor({ state: 'detached' }); await entry('one').waitFor(); await call('settings', { files: { hidden: false, view: 'medium' } });
  });
  await step('the buttons of the taskbar are on the home page', async () => {
    await t(() => { Object.assign(global.nexusTest, { tray: { net: { on: true, wifi: true }, battery: { level: .64, plugged: false, minutes: 143 } }, network: { on: true, wifi: true, name: 'Home 5G', bars: 4, internet: true, radios: [{ kind: 'WiFi', on: true }, { kind: 'Bluetooth', on: false }] },
      sound: { out: { id: 'a', name: 'Speakers', vol: .62, mute: false }, outs: [{ id: 'a', name: 'Speakers' }, { id: 'b', name: 'Headphones' }], mic: { id: 'm', name: 'USB microphone', vol: 1, mute: false }, apps: [{ key: 'system', exe: '', playing: false, vol: 1, mute: false }, { key: 'C:\\p\\chat.exe', exe: 'C:\\p\\chat.exe', playing: true, vol: .8, mute: false }] } }); });
    const g = (k) => t((_, x) => global.nexusTest[x], k), b = (name) => p.getByRole('button', { name, exact: true }), is = (k, v) => until(async () => JSON.stringify(await g(k)) === JSON.stringify(v));
    for (const layout of ['orbit', 'deck']) {
      await call('settings', { home: { layout } }); await nav('Home'); await b('Sound').click(); const box = p.getByRole('dialog', { name: 'Sound' }); await box.getByText('Chat').waitFor(); await sleep(300); await shot('53-sound-' + layout);
      const r = await box.boundingBox(), size = await p.evaluate(() => [innerWidth, innerHeight]); assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= size[0] && r.y + r.height <= size[1], 'the panel is whole');
      await box.getByLabel('Volume of Chat').fill('0.25'); await is('set', ['app', 'C:\\p\\chat.exe', .25]); await b('Mute Everything').click(); await is('set', ['out', '', true]); await box.getByLabel('Play sound on').selectOption('b'); await is('set', ['device', 'b', null]); await p.keyboard.press('Escape'); assert.equal(await box.count(), 0);
    }
    await b('Network and Bluetooth').click(); await p.getByText('Home 5G').waitFor(); await sleep(200); await shot('54-network'); await p.getByRole('switch', { name: 'Bluetooth' }).click(); await is('radio', ['Bluetooth', true]); await p.keyboard.press('Escape');
    await b('Battery').click(); await p.getByText('About 2 h 23 min left').waitFor(); await p.keyboard.press('Escape');
    // On Windows these open the real panels, which tests/taskbar.js looks at.
    if (!WIN) {
      await b('Battery').click(); await p.getByLabel('Screen brightness').fill('35'); await is('bright', 35); await b('Notifications').click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Notifications of Windows' }).click(); await is('panel', 'notifications'); await b('Start').click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Windows Start menu' }).click(); await is('panel', 'start');
      await b('More Windows buttons').click(); await p.getByRole('menuitem', { name: 'Night light' }).click(); await is('panel', 'nightlight'); await b('Show desktop').click(); await is('cleared', ['11']);
    }
    await call('settings', { home: { tray: false } }); await until(async () => !(await p.locator('.tray').count())); await call('settings', { home: { tray: true, openBar: false } }); await b('Show desktop').waitFor(); await call('settings', { home: { openBar: true } }); await assert.rejects(call('panel', 'constructor'), /Not allowed/);
  });
  await step('things can be taken off Pick up again, and the guide is there', async () => {
    await call('forget'); for (const n of ['a.jpg', 'b.jpg', 'c.jpg']) await call('remember', 'Files/' + n, 'image'); await nav('Home'); const li = p.locator('.recent li'); await until(async () => (await li.count()) === 3);
    await li.filter({ hasText: 'b.jpg' }).hover(); await p.getByRole('button', { name: 'Remove b.jpg' }).click(); await until(async () => (await li.count()) === 2); assert.deepEqual((await saved()).recents.map((r) => r.name), ['c.jpg', 'a.jpg']); await li.first().hover(); await sleep(300); await shot('55-pick-up');
    await li.first().click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Clear the list' }).click(); await until(async () => !(await li.count()));
    await nav('Settings'); await section('Guide'); await p.getByText('What still belongs to Windows').waitFor(); await sleep(300); await shot('56-guide');
  });
  await step('with two screens, the circle appears on the one in use', async () => {
    // One real screen, told apart as two halves.
    await t(({ screen }) => {
      const d = screen.getPrimaryDisplay(), w = d.bounds.width / 2, half = (id, x) => { const b = { x, y: 0, width: w, height: d.bounds.height }; return { ...d, id, bounds: b, workArea: b, workAreaSize: b, size: b }; }, all = [half(1, 0), half(2, w)];
      global.realScreen = Object.fromEntries(['getAllDisplays', 'getPrimaryDisplay', 'getDisplayNearestPoint', 'getDisplayMatching'].map((k) => [k, screen[k].bind(screen)]));
      screen.getAllDisplays = () => all; screen.getPrimaryDisplay = () => all[0]; screen.getDisplayNearestPoint = (p) => all[p.x < w ? 0 : 1]; screen.getDisplayMatching = (r) => all[r.x + r.width / 2 < w ? 0 : 1];
    });
    const { width: W, height: H } = await t(({ screen }) => screen.getPrimaryDisplay().bounds), s = await win('sidebar'), at = () => t(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('sidebar')).getBounds(); return [b.x + b.width / 2, b.y + b.height / 2, b.width]; });
    const orb = s.locator('.orb'), dock = s.locator('.dock'), near = (a, x, y) => assert.ok(Math.abs(a[0] - x) < 4 && Math.abs(a[1] - y) < 4 && a[2] === 140, JSON.stringify([a, x, y])), off = async () => { await sleep(600); await call('orb', false); await dock.waitFor(); await sleep(300); };
    // Last left in the middle of the left screen, while the sidebar is on the right one.
    await call('sidebar'); await until(() => seen('sidebar')); input.move(W / 2, H / 2); await sleep(200); await call('orb', true); await orb.waitFor(); await off(); await call('settings', { sidebarDisplay: '2', sidebarSide: 'left' }); await sleep(300); assert.equal((await at())[0], W + 150);
    // The real button, with the real mouse, twice in a row.
    input.move(W + 50, H / 2); await sleep(700); const b = await s.getByRole('button', { name: 'Shrink to a circle' }).boundingBox(), [x, y] = [Math.round(W + b.x + b.width / 2), Math.round(b.y + b.height / 2)];
    input.drag(x, y); await orb.waitFor(); await sleep(300); near(await at(), x, Math.min(y, H - 40)); await off(); assert.equal((await saved()).settings.sidebarDisplay, '2', 'and opens on that screen');
    // Shrinking without the mouse keeps to the same screen too.
    input.move(W / 2, H / 2); await sleep(200); await call('orb', true); await orb.waitFor(); await off(); await call('settings', { sidebarDisplay: '2' }); await call('settings', { sidebarOrb: true }); await orb.waitFor(); await sleep(300); assert.ok((await at())[0] > W, 'not on the other screen');
    await call('settings', { sidebarOrb: false, sidebarDisplay: 'primary', sidebarSide: 'left' }); await t(({ screen }) => { Object.assign(screen, global.realScreen); }); await call('dashboard'); await until(() => seen('main'));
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
  await step('closing with the sidebar showing raises no errors', async () => {
    const seen = await t(async ({ BrowserWindow, screen }) => {
      const seen = [], wait = (ms) => new Promise((ok) => setTimeout(ok, ms)); process.on('uncaughtException', (e) => seen.push(e.message));
      const b = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=sidebar')); b.show(); await wait(300); b.destroy(); await wait(1200);
      // Giving the taskbar back changes the screen while the windows are going away.
      BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=main')).destroy();
      for (const ev of ['display-metrics-changed', 'display-removed']) try { screen.emit(ev, {}, {}, []); } catch (e) { seen.push(e.message); }
      return seen;
    });
    assert.deepEqual(seen, []);
  });
  console.log(errors.length ? 'page errors:\n' + [...new Set(errors)].join('\n') : 'no page errors'); await Promise.race([app.close().catch(() => {}), sleep(4000)]); process.exit();
})();
