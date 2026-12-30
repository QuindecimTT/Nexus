// Drives the real app: xvfb-run -s "-screen 0 1920x1080x24" node tests/app.e2e.js [screenshot folder]
const { _electron } = require('playwright-core');
const assert = require('node:assert/strict');
const input = require('./input');
const { execFileSync, spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const http = require('http'), crypto = require('crypto');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-e2e-'));
const shots = process.argv[2] ? path.resolve(process.argv[2]) : path.join(dir, 'shots'); fs.mkdirSync(shots, { recursive: true });
const WIN = process.platform === 'win32';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const src = (f) => path.join(dir, 'src', f), lib = (f) => path.join(dir, 'library', f);
// On Windows, Terminal.exe is a copy of node.exe, so launching it proves a real .exe starts with its options.
const TERMINAL_ARGS = WIN ? `"${path.join(__dirname, 'echo.js')}" "${path.join(dir, 'launched')}" -w "two words"` : '-w "two words"';
let app, errors = [];
// A pretend GitHub: `release` is what the newest release looks like, or null for none.
let release = null; const setup = crypto.randomBytes(300000);
const gh = http.createServer((q, r) => { if (q.url.endsWith('.exe')) return r.end(setup); r.statusCode = release ? 200 : 404; r.end(JSON.stringify(release || {})); }).listen(0, '127.0.0.1');
const step = async (name, fn) => { try { await Promise.race([fn(), sleep(60000).then(() => { throw new Error('took over a minute'); })]); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '\n    ', String(e.stack).split('\n').slice(0, 18).join('\n     ')); process.exitCode = 1; } };
const until = async (fn, ms = 6000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out: ' + fn); await sleep(80); } };
async function launch() {
  app = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', ...(WIN ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']), '.'], env: { ...process.env, NEXUS_TEST_DIR: dir, NEXUS_TEST_UPDATES: 'http://127.0.0.1:' + gh.address().port, NODE_OPTIONS: '' } });
  app.on('window', (w) => { w.on('pageerror', (e) => errors.push(e.message)); w.on('console', (m) => m.type() === 'error' && errors.push(m.text())); });
  const w = await win('main'); w.setDefaultTimeout(7000); return w;
}
const win = (view) => until(() => app.windows().find((w) => w.url().includes('view=' + view)), 15000);

(async () => {
  execFileSync(WIN ? 'python' : 'python3', ['tests/fixtures.py', dir]);
  await until(() => gh.address());
  if (process.env.WM) spawn(process.env.WM, { stdio: 'ignore' });
  let p = await launch();
  const call = (...a) => require('./awake')(app, p)(...a);
  const nav = (l) => p.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: l }).click();
  const shot = (n, page = p) => page.screenshot({ path: path.join(shots, n + '.png') });
  await p.getByRole('textbox', { name: 'Search' }).waitFor();
  await sleep(900);

  await step('empty home renders', () => shot('00-empty'));
  await step('add an icon with a name and image through the form', async () => {
    await p.getByRole('button', { name: 'Add an icon' }).first().click();
    await p.getByLabel('Opens').fill(src('Sketchpad.exe')); await p.getByLabel('Opens').blur();
    await until(async () => (await p.getByLabel('Name', { exact: true }).inputValue()) === 'Sketchpad');
    await p.getByLabel('Name', { exact: true }).fill('My Sketchpad');
    await p.getByRole('dialog').getByRole('button', { name: 'Add icon' }).click();
    await p.locator('.launch .app', { hasText: 'My Sketchpad' }).waitFor();
    for (const n of ['Studio', 'Voxel', 'Orbit', 'Ember']) await call('saveApp', { name: n, target: src(n + '.exe'), icon: await call('iconFromPath', src(`icons/${n}.png`)) });
    const [a] = (await call('state')).apps; await call('saveApp', { ...a, icon: await call('iconFromPath', src('icons/Sketchpad.png')) });
    for (const n of ['Writer', 'Mixer', 'Terminal']) await call('saveApp', { name: n, target: src(n + '.exe'), args: n === 'Terminal' ? TERMINAL_ARGS : '' });
    await call('saveApp', { name: 'Reddit', target: 'https://www.reddit.com' });
    await assert.rejects(call('saveApp', { name: 'x', target: '/nope.exe' }), /Nothing was found/);
  });
  await step('launch options reach the program', async () => {
    const t = (await call('state')).apps.find((a) => a.name === 'Terminal'); await call('launch', t.id);
    await until(() => fs.existsSync(path.join(dir, 'launched'))); assert.match(fs.readFileSync(path.join(dir, 'launched'), 'utf8'), /Terminal\.exe.* -w two words/);
  });
  await step('zip becomes a numbered album in name order', async () => {
    await call('import', [src('broadsword concept.png'), src('Harbor.jpg')], 'Pictures/Concepts');
    assert.equal(await call('importPhotos', [src('Mountain trip.zip')], null), 'Pictures/Mountain trip');
    assert.ok(fs.existsSync(lib('Files/Zip archives/Mountain trip.zip')));
    await nav('Pictures'); await p.getByText('12 images').waitFor(); await sleep(700); await shot('05-gallery');
    await p.getByRole('button', { name: /Mountain trip/ }).click(); await p.locator('.photos-grid button').nth(11).waitFor();
    assert.deepEqual(await p.locator('.photos-grid button').evaluateAll((b) => b.map((x) => x.querySelector('.num').textContent + ':' + x.title)), Array.from({ length: 12 }, (_, i) => `${i + 1}:view_${i + 1}.jpg`));
    await sleep(700); await shot('06-album');
    await p.locator('.photos-grid button').nth(1).click(); await p.keyboard.press('ArrowRight'); await p.locator('.viewer .num', { hasText: '3' }).waitFor(); await sleep(500); await shot('07-viewer');
    await p.keyboard.press('Escape'); assert.equal(await p.locator('.viewer').count(), 0);
  });
  await step('files: new folder, rename, move, pin', async () => {
    await call('mkdir', 'Files', 'Sword designs'); await call('mkdir', 'Files', 'Receipts');
    fs.writeFileSync(lib('Files/budget.xlsx'), 'x'.repeat(48000)); fs.writeFileSync(lib('Files/manual.pdf'), 'x'.repeat(910000)); fs.writeFileSync(lib('Files/theme.mp3'), 'x'.repeat(3200000)); fs.writeFileSync(lib('Files/notes.txt'), 'remember\nthe milk');
    await call('togglePin', 'Files/manual.pdf'); await call('move', ['Files/manual.pdf'], 'Files/Receipts'); await call('rename', 'Files/Receipts/manual.pdf', 'Camera manual.pdf');
    assert.deepEqual((await call('state')).pins, ['Files/Receipts/Camera manual.pdf']);
    await call('import', [src('Harbor.jpg')], 'Files');
    await nav('Files'); await p.locator('.entry', { hasText: 'Files' }).dblclick(); await p.locator('.entry', { hasText: 'budget.xlsx' }).waitFor(); await sleep(500); await shot('04-files');
    await p.locator('.entry', { hasText: 'notes.txt' }).dragTo(p.locator('.entry', { hasText: 'Receipts' })); await until(() => fs.existsSync(lib('Files/Receipts/notes.txt')));
    await p.locator('.entry', { hasText: 'budget.xlsx' }).click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Rename' }).waitFor(); await p.keyboard.press('Escape');
  });
  await step('document editor formats, saves and exports', async () => {
    await p.keyboard.press('Control+n'); const ed = p.locator('.ProseMirror'); await ed.waitFor(); await ed.click();
    const type = (t) => p.keyboard.type(t);
    await type('# The sword in the snow\n'); await type('Everyone in the valley knew the story, but only '); await p.getByLabel('Bold (Ctrl+B)').click(); await type('Mara'); await p.getByLabel('Bold (Ctrl+B)').click(); await type(' knew where the blade was buried.\n');
    await type('## Chapter list\n'); await type('1. The frozen pass\nThe lantern keeper\n\n'); await type('> Winter keeps what it is given.\n\n'); await type('[ ] Draft the ending\nCheck the map\n\n');
    await p.getByLabel('Table', { exact: true }).click(); await p.getByText('3 columns, 3 rows').click(); await p.waitForFunction(() => { const n = getSelection().anchorNode, e = n?.closest ? n : n?.parentElement; return document.activeElement?.closest('.ProseMirror') && e?.closest('th'); }); await sleep(150); await type('Character'); await p.keyboard.press('Tab'); await type('Role'); await p.keyboard.press('Tab'); await type('Fate'); await p.keyboard.press('Tab'); await type('Mara'); await p.keyboard.press('Tab'); await type('Pathfinder');
    await p.locator('.ProseMirror blockquote p').click({ clickCount: 3 }); await p.getByRole('button', { name: 'Font', exact: true }).click(); await p.getByLabel('Find a font').fill('georg'); await p.getByRole('option', { name: 'Georgia', exact: true }).click(); await p.getByLabel('Font size').selectOption('20'); await p.getByLabel('Text color').click(); await p.getByLabel('#3b7ddd').click(); await p.getByLabel('Align center').click();
    await p.getByLabel('Highlight').click(); await p.getByLabel('#fff0a3').click();
    await p.locator('.ProseMirror li input').first().click();
    await p.locator('.ProseMirror p').first().click(); await p.keyboard.press('End'); await sleep(150); await p.getByLabel('Document title').fill('The sword in the snow'); await p.keyboard.press('Enter'); await p.getByText('Saved', { exact: true }).waitFor();
    const f = lib('Documents/The sword in the snow.html'); await until(() => fs.existsSync(f)); await sleep(200); await type(' '); await sleep(1100);
    const html = fs.readFileSync(f, 'utf8');
    for (const re of [/<h1[^>]*>The sword in the snow/, /<strong>Mara<\/strong>/, /<ol/, /<blockquote>.*center/, /Winter keeps/, />Character</, /Georgia/, /font-size: 20px/, /data-color="#fff0a3"/, /<table/, /Pathfinder/, /data-checked="true"/]) assert.match(html, re);
    await shot('03-document');
    for (const x of ['docx', 'pdf', 'md']) { await p.getByLabel('Export').click(); await p.getByRole('button', { name: { docx: /Word/, pdf: 'PDF', md: /Markdown/ }[x] }).click(); await until(() => fs.existsSync(path.join(dir, 'export.' + x)) && fs.statSync(path.join(dir, 'export.' + x)).size > 100, 15000); }
    assert.match(fs.readFileSync(path.join(dir, 'export.md'), 'utf8'), /# The sword in the snow[\s\S]*\*\*Mara\*\*[\s\S]*- \[x\] Draft/); assert.equal(fs.readFileSync(path.join(dir, 'export.pdf')).subarray(0, 4).toString(), '%PDF'); assert.equal(fs.readFileSync(path.join(dir, 'export.docx')).subarray(0, 2).toString(), 'PK');
    await p.keyboard.press('Control+f'); await p.getByLabel('Find', { exact: true }).fill('mara'); await p.getByText('1 of 2').waitFor(); await p.getByLabel('Replace with').fill('Ysolde'); await p.getByRole('button', { name: 'Replace all' }).click(); await until(async () => (await ed.innerText()).match(/Ysolde/g)?.length === 2); await p.keyboard.press('Escape');
    await p.getByLabel('White page').click(); await sleep(300); await shot('03b-document-light'); await p.getByLabel('Dark page').click();
  });
  await step('markdown and text files survive an edit', async () => {
    fs.writeFileSync(lib('Documents/list.md'), '# Hi\n\n- a\n- b\n\n**bold** [x](https://a.b)\n'); await p.locator('.doc-list button', { hasText: 'list' }).click(); await p.locator('.ProseMirror h1', { hasText: 'Hi' }).waitFor(); assert.equal(await p.locator('.ProseMirror li').count(), 2);
    await p.locator('.ProseMirror h1').click(); await p.keyboard.press('End'); await sleep(150); await p.keyboard.type('!'); await sleep(1100); assert.match(fs.readFileSync(lib('Documents/list.md'), 'utf8'), /^# Hi!\n\n- a\n- b\n\n\*\*bold\*\* \[x\]\(https:\/\/a\.b\)/);
    await p.locator('.doc-list button', { hasText: 'notes' }).click(); await until(async () => (await p.locator('.ProseMirror').innerText()).includes('milk')); await p.locator('.ProseMirror:focus').waitFor(); await sleep(100); await p.keyboard.type('* '); await sleep(1100); assert.equal(fs.readFileSync(lib('Files/Receipts/notes.txt'), 'utf8'), '* remember\nthe milk');
  });
  await step('home and search for "sword"', async () => {
    await call('settings', { name: 'Sam' }); await call('tasks', [{ text: 'Back up the photo drive' }, { text: 'Finish chapter two' }, { text: 'Update graphics driver', done: true }]);
    await sleep(3200); await nav('Home'); await sleep(1200); await shot('01-home');
    await p.keyboard.press('Control+k'); await p.keyboard.type('sword'); await p.locator('.hit').nth(3).waitFor(); await sleep(300);
    const names = await p.locator('.hit:not(.web) b').allInnerTexts(); for (const n of ['Sword designs', 'broadsword concept.png', 'The sword in the snow', 'Sword of Ages']) assert.ok(names.includes(n), n + ' missing from ' + names);
    await shot('02-search'); await p.locator('.hit', { hasText: 'The sword in the snow' }).click(); await p.locator('.ProseMirror h1', { hasText: 'sword' }).waitFor();
  });
  await step('programs, installed list, settings', async () => {
    await nav('Programs'); await sleep(400); await shot('08-programs'); await p.getByRole('button', { name: 'Installed programs' }).click(); await p.getByText('Calculator').waitFor(); assert.equal(await p.getByText('Uninstall Junk').count(), 0); await p.getByRole('button', { name: 'Done' }).click();
    await nav('Settings'); await sleep(400); await shot('09-settings');
  });
  await step('search for updates finds, checks and downloads a release', async () => {
    await p.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Updates' }).click();
    const btn = p.getByRole('button', { name: 'Search for updates' }), url = `http://127.0.0.1:${gh.address().port}/Nexus-Setup-9.1.0.exe`;
    const rel = (v, sha) => ({ tag_name: v, body: 'Faster search\nNew glow colors', assets: [{ name: 'Nexus-Setup-9.1.0.exe', size: setup.length, browser_download_url: url, digest: 'sha256:' + sha }] });
    const good = crypto.createHash('sha256').update(setup).digest('hex');
    await btn.click(); await p.getByText('No versions have been published').waitFor();
    release = rel('v0.9.0', good); await btn.click(); await p.getByText('You have the newest version').waitFor();
    release = rel('v9.1.0', 'a'.repeat(64)); await btn.click(); await p.getByText('Version 9.1.0 is ready').waitFor(); await p.locator('.notes').scrollIntoViewIfNeeded(); await sleep(300); await shot('16-updates');
    await p.getByRole('button', { name: 'Download and install' }).click(); await p.getByText('did not match').waitFor(); assert.ok(!fs.existsSync(path.join(dir, 'data/update/Nexus-Setup-9.1.0.exe')));
    release = rel('v9.1.0', good); await call('checkUpdates'); assert.ok(fs.readFileSync(await call('installUpdate')).equals(setup)); const had = fs.statSync(path.join(dir, 'data/update/Nexus-Setup-9.1.0.exe')).mtimeMs; await call('checkUpdates'); await call('installUpdate'); assert.equal(fs.statSync(path.join(dir, 'data/update/Nexus-Setup-9.1.0.exe')).mtimeMs, had, 'a second try does not download again');
  });
  await step('smaller screens fit', async () => {
    for (let i = 0; i < 7; i++) await call('saveApp', { name: 'Extra ' + i, target: src('Writer.exe') });
    await nav('Home');
    // The Deck: no card may cover another, or stick out of the page, at any size.
    const size = (w, h) => app.evaluate(({ BrowserWindow }, [W, H]) => { const x = BrowserWindow.getAllWindows().find((v) => v.webContents.getURL().includes('main')); x.setResizable(true); x.setSize(W, H); }, [w, h]);
    for (const [w, h] of [[1920, 1080], [1600, 900], [1366, 768], [1280, 720], [1024, 768]]) for (const wide of [false, true]) {
      await size(w, h); await call('settings', { railWide: wide }); await sleep(600);
      assert.deepEqual(await p.evaluate(() => { const c = [...document.querySelectorAll('.deck .card')].map((e) => [e.className, e.getBoundingClientRect()]), out = []; c.forEach(([n, a], i) => { if (a.right > innerWidth || a.width < 120 || a.height < 120) out.push(n + ' does not fit'); c.slice(i + 1).forEach(([m, b]) => { if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(n + ' on ' + m); }); }); if (c.length < 10) out.push('only ' + c.length + ' cards'); for (const e of document.querySelectorAll('.deck .controls, .deck .calendar, .deck .hero-main')) if (e.scrollHeight > e.clientHeight + 2) out.push(e.className + ' is cut off'); return out; }), [], `${w}x${h} ${wide}`);
    }
    await call('settings', { railWide: false }); await size(1280, 720); await sleep(500); await shot('10b-deck-1280'); await size(1920, 1080);
    await call('settings', { home: { layout: 'orbit' } }); await sleep(500); await shot('01b-home-orbit');
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('main')); w.setResizable(true); w.setSize(1280, 720); }); await sleep(1500); await shot('10-home-1280');
    const clash = await p.evaluate(() => { const r = (e) => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; const s = [...document.querySelectorAll('.sat')].map((e) => [e.innerText, r(e)]), bar = r(document.querySelector('.core .search-bar')), out = []; s.forEach(([n, a], i) => { if (hit(a, bar)) out.push(n + ' on search'); s.slice(i + 1).forEach(([m, b]) => hit(a, b) && out.push(n + ' on ' + m)); }); return out; });
    assert.deepEqual(clash, []); await call('settings', { home: { layout: 'deck' } });
  });
  await step('shrinks to a sidebar and back', async () => {
    await nav('Shrink to sidebar'); const s = await win('sidebar'); const vis = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => [w.webContents.getURL().split('view=')[1], w.isVisible()]));
    await until(async () => JSON.stringify(await vis()).includes('["sidebar",true]') && JSON.stringify(await vis()).includes('["main",false]')); await sleep(900);
    await s.screenshot({ path: path.join(shots, '11-sidebar.png'), omitBackground: true });
    input.move(40, 400); await s.locator('.dock.wide').waitFor(); await sleep(600); await s.screenshot({ path: path.join(shots, '12-sidebar-wide.png'), omitBackground: true });
    input.move(900, 400); await s.locator('.dock:not(.wide)').waitFor(); input.move(40, 400); await s.locator('.dock.wide').waitFor();
    await s.getByRole('button', { name: 'Pictures', exact: true }).click(); await p.locator('h1', { hasText: 'Pictures' }).waitFor(); await until(async () => JSON.stringify(await vis()).includes('["sidebar",false]'));
  });
  await step('freeze locks mouse and keys, needs the passcode', async () => {
    await assert.rejects(call('setPin', '12'), /4 to 12/); await call('setPin', '4821'); await assert.rejects(call('setPin', '0000', '1111'), /not right/);
    input.move(600, 500); await call('freeze'); const f = await win('freeze'); await f.locator('.frost-core').waitFor(); await sleep(1500);
    const locked = await f.evaluate(() => ({ pointer: !!document.pointerLockElement, full: !!document.fullscreenElement, keys: !!window.__keys })); console.log('     lock state', JSON.stringify(locked)); assert.ok(locked.pointer, 'pointer lock');
    const pos = () => app.evaluate(({ screen }) => JSON.stringify(screen.getCursorScreenPoint())); const a = await pos(); input.nudge(220, -130); await sleep(250); input.nudge(90, 40); await sleep(300); console.log('     mouse', a, '->', await pos());
    await shot('13-freeze', f);
    for (const k of ['Escape', 'Alt+F4', 'F11', 'Control+w', 'Control+r']) await f.keyboard.press(k).catch(() => {}); input.key('Escape'); await sleep(900);
    assert.ok(await f.evaluate(() => !!document.pointerLockElement), 'pointer lock back after Escape');
    if (WIN) { input.key('Super'); input.key('Alt', 'Tab'); await sleep(900); assert.ok(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.webContents.getURL().includes('freeze')), 'still in front after the Windows key and Alt+Tab'); assert.ok(await f.evaluate(() => !!document.pointerLockElement), 'pointer still locked'); }
    assert.equal(await call('sidebar').then(() => 'ran', (e) => /frozen/.test(e.message) && 'blocked'), 'blocked');
    await app.evaluate(({ app: a }) => a.quit()); await sleep(300); assert.ok(app.windows().includes(f));
    input.type('1111'); input.key('Return'); await f.getByText('not right').waitFor();
    input.type('4821'); await sleep(150); await shot('14-freeze-pin', f); input.key('Return'); await until(() => !app.windows().includes(f)); await sleep(300);
    const b = await pos(); console.log('     mouse after', b); if (WIN) { const [q, r] = [JSON.parse(a), JSON.parse(b)]; assert.ok(Math.abs(q.x - r.x) < 3 && Math.abs(q.y - r.y) < 3, 'mouse is back where it was'); }
  });
  await step('five wrong tries make it wait', async () => {
    await call('settings', { freezeStyle: 'desktop' }); await call('freeze'); const f = await win('freeze'); await f.locator('.still').waitFor(); await sleep(500); await shot('15-freeze-desktop', f); for (let i = 0; i < 5; i++) await call('unfreeze', '0'); assert.equal((await call('unfreeze', '4821')).ok, false);
  });
  await step('killing Nexus while frozen starts it unfrozen, with everything kept', async () => {
    process.kill(await app.evaluate(() => process.pid), 'SIGKILL'); await sleep(1500); p = await launch(); await p.getByRole('textbox', { name: 'Search' }).waitFor(); await sleep(1200);
    assert.ok(!app.windows().some((w) => w.url().includes('freeze'))); const s = await call('state'); assert.equal(s.apps.length, 16); assert.ok(s.hasPin); assert.ok(!JSON.stringify(s).includes('hash'));
  });
  await step('closing right after typing still saves', async () => {
    await call('settings', { docType: 'txt' }); await p.keyboard.press('Control+n'); await p.locator('.ProseMirror').click(); await p.keyboard.type('last words'); await p.getByRole('button', { name: 'Close Nexus' }).click(); await until(() => fs.readFileSync(lib('Documents/Untitled.txt'), 'utf8') === 'last words');
  });
  console.log(errors.length ? 'page errors:\n' + [...new Set(errors)].join('\n') : 'no page errors'); console.log('shots in', shots);
  await Promise.race([app.close().catch(() => {}), sleep(5000)]); process.exit();
})();
