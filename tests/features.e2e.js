// The parts added in 1.2, driven in the real app: xvfb-run -s "-screen 0 1920x1080x24" node tests/features.e2e.js [screenshot folder]
const { _electron } = require('playwright-core');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const WIN = process.platform === 'win32';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-feat-')), shots = process.argv[2] ? path.resolve(process.argv[2]) : path.join(dir, 'shots'); fs.mkdirSync(shots, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), pc = path.join(dir, 'pc'), at = (...f) => path.join(pc, ...f);
const until = async (fn, ms = 7000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out: ' + fn); await sleep(80); } };
const step = async (name, fn) => { try { await Promise.race([fn(), sleep(60000).then(() => { throw new Error('took over a minute'); })]); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '\n    ', String(e.stack).split('\n').slice(0, 14).join('\n     ')); process.exitCode = 1; } };
(async () => {
  execFileSync(WIN ? 'python' : 'python3', ['tests/fixtures.py', dir]);
  fs.mkdirSync(at('Projects', 'deep'), { recursive: true }); for (const [n, s] of [['b10.txt', 30], ['b2.txt', 200000], ['notes.md', 12], ['photo.jpg', 0]]) fs.writeFileSync(at(n), 'x'.repeat(s)); fs.copyFileSync(path.join(dir, 'src', 'Harbor.jpg'), at('photo.jpg')); fs.writeFileSync(at('hidden.dat'), 'x'); if (WIN) execFileSync('attrib', ['+h', at('hidden.dat')]); else fs.renameSync(at('hidden.dat'), at('.hidden.dat'));
  const errors = [], app = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', ...(WIN ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']), '.'], env: { ...process.env, NEXUS_TEST_DIR: dir, NODE_OPTIONS: '' } });
  app.on('window', (w) => { w.on('pageerror', (e) => errors.push(e.message)); w.on('console', (m) => m.type() === 'error' && errors.push(m.text())); });
  const p = await until(() => app.windows().find((w) => w.url().includes('view=main')), 15000); p.setDefaultTimeout(7000);
  const call = (...a) => p.evaluate((x) => window.nexus.call(...x), a), shot = (n) => p.screenshot({ path: path.join(shots, n + '.png') });
  const rail = p.getByRole('navigation', { name: 'Main' }), nav = (l) => rail.getByRole('button', { name: l, exact: true }).click(), section = (l) => p.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: l }).click();
  const entry = (t) => p.locator('.entry', { hasText: t }), names = () => p.locator('.entry b').allTextContents(), saved = async () => (await call('state')).settings;
  await p.getByRole('textbox', { name: 'Search' }).waitFor(); await sleep(800);

  await step('the light slides to the tab that was clicked, and the atom only spins while hovered', async () => {
    const spin = () => p.evaluate(() => getComputedStyle(document.querySelector('.rail .e')).animationPlayState); await p.mouse.move(900, 900); assert.equal(await spin(), 'paused'); await p.locator('.rail-logo').hover(); assert.equal(await spin(), 'running');
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.rail-logo')).rotate), 'none'); // the emblem itself stays still
    const beam = () => p.locator('.rail .beam').evaluate((e) => { const r = e.getBoundingClientRect(); return { y: r.top, h: r.height }; }); const a = await beam();
    // Hold the slide at points along its way instead of racing it, so a slow computer gives the same answer.
    const mid = await p.evaluate(async () => { document.querySelector('.rail [data-tab=docs]').click(); const el = document.querySelector('.rail .beam'); let an; for (let i = 0; i < 60 && !an; i++) { await new Promise(requestAnimationFrame); [an] = el.getAnimations(); } if (!an) return 0; an.pause(); const h = [60, 120, 180, 240, 300].map((t) => { an.currentTime = t; return el.getBoundingClientRect().height; }); an.finish(); return Math.max(...h); });
    await sleep(200);
    const b = await beam(), to = await rail.getByRole('button', { name: 'Documents' }).boundingBox(); assert.ok(b.y > a.y + 100 && Math.abs(b.y - to.y) < 1.5, JSON.stringify([a, b, to])); assert.ok(mid > a.h + 40, 'light stretched on the way: ' + mid);
    await rail.getByRole('button', { name: 'Pictures', exact: true }).hover(); await until(() => p.locator('.rail .soft').evaluate((e) => +getComputedStyle(e).opacity > .9)); assert.equal(await p.locator('.rail .tip').innerText(), 'Pictures');
  });
  await step('add, rename, move, hide and remove tabs', async () => {
    await nav('Add a tab'); await p.getByLabel('Name', { exact: true }).fill('Games'); await p.getByRole('button', { name: 'game', exact: true }).click(); await shot('20-add-tab'); await p.getByRole('button', { name: 'Add tab', exact: true }).click(); await p.locator('h1', { hasText: 'Games' }).waitFor();
    await p.locator('.page').getByRole('button', { name: 'Add an icon' }).first().click().catch(() => p.getByRole('button', { name: 'Add an .exe, folder or link' }).click()); await p.getByLabel('Opens').fill(path.join(dir, 'src', 'Voxel.exe')); await p.getByLabel('Opens').blur(); await until(async () => (await p.getByLabel('Name', { exact: true }).inputValue()) === 'Voxel'); await p.getByRole('dialog').getByRole('button', { name: 'Add icon' }).click(); await p.locator('.tile', { hasText: 'Voxel' }).waitFor();
    await nav('Programs'); await sleep(200); assert.equal(await p.locator('.tile', { hasText: 'Voxel' }).count(), 0);
    await rail.getByRole('button', { name: 'Documents' }).click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Rename or change image' }).click(); await p.getByLabel('Name', { exact: true }).fill('Writing'); await p.getByRole('button', { name: 'book', exact: true }).click(); await p.getByRole('button', { name: 'Save changes' }).click(); await rail.getByRole('button', { name: 'Writing' }).waitFor();
    await rail.getByRole('button', { name: 'Games' }).click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Move up' }).click(); await until(async () => { const t = (await call('state')).tabs.map((x) => x.name || x.id); return t.indexOf('Games') < t.indexOf('Writing'); });
    await assert.rejects(call('saveTab', { type: 'link', name: 'Bad', target: 'javascript:1' }), /https/); await assert.rejects(call('saveTab', { type: 'board', name: ' ' }), /name/);
    const link = await call('saveTab', { type: 'link', name: 'Tube', target: 'https://www.youtube.com' }); await nav('Tube'); assert.equal((await app.evaluate(() => global.nexusTest.opened)).url, 'https://www.youtube.com');
    await call('saveTab', { ...link, hidden: true }); await rail.getByRole('button', { name: 'Tube' }).waitFor({ state: 'detached' }); await call('removeTab', link.id); await call('removeTab', 'home'); const t = (await call('state')).tabs; assert.ok(t.some((x) => x.id === 'home') && !t.some((x) => x.id === link.id));
  });
  await step('This PC shows chosen folders live, with Explorer options', async () => {
    await nav('This PC'); await p.locator('.drive').first().waitFor(); assert.equal(await call('syncFolders', [pc]), 1); assert.equal(await call('syncFolders', [pc]), 0); await sleep(300); await shot('21-this-pc'); await p.getByRole('button', { name: 'Open pc' }).click(); await entry('b10.txt').waitFor();
    assert.deepEqual(await names(), ['Projects', 'b2.txt', 'b10.txt', 'notes.md', 'photo.jpg']);
    fs.writeFileSync(at('made outside.txt'), 'x'); await entry('made outside').waitFor(); fs.rmSync(at('made outside.txt')); await entry('made outside').waitFor({ state: 'detached' });
    await p.getByRole('button', { name: 'Options' }).click(); await sleep(250); await shot('22-options'); await p.getByRole('switch', { name: 'Hidden items' }).click(); await entry('hidden.dat').waitFor(); await p.getByRole('switch', { name: 'File name extensions' }).click(); await until(async () => (await names()).includes('b2')); await p.getByRole('switch', { name: 'File name extensions' }).click(); await p.getByRole('switch', { name: 'Hidden items' }).click(); await entry('hidden.dat').waitFor({ state: 'detached' });
    await p.getByLabel('Group by').selectOption('type'); await p.locator('.grp-head').first().waitFor(); await p.getByLabel('Group by').selectOption('none'); await p.mouse.click(700, 900);
    for (const v of ['large', 'small', 'tiles', 'list', 'medium', 'details']) { await p.getByLabel('View', { exact: true }).selectOption(v); await p.locator('.entries.v-' + v).waitFor(); }
    await p.locator('.cols').getByRole('button', { name: 'Size' }).click(); await until(async () => (await names()).join() === 'Projects,notes.md,b10.txt,photo.jpg,b2.txt'); await p.locator('.cols').getByRole('button', { name: 'Size' }).click(); await until(async () => (await names())[1] === 'b2.txt'); await p.getByLabel('Sort by').first().selectOption('name'); await call('settings', { files: { desc: false } });
    await p.getByRole('button', { name: 'Preview pane' }).click(); await entry('photo.jpg').click(); await p.locator('.pv img').waitFor(); await sleep(500); await shot('23-details');
    await entry('b2.txt').click(); await p.keyboard.press('Control+c'); await entry('Projects').dblclick(); await entry('deep').waitFor(); await p.keyboard.press('Control+v'); await until(() => fs.existsSync(at('Projects', 'b2.txt'))); assert.ok(fs.existsSync(at('b2.txt')));
    await p.keyboard.press('Alt+ArrowLeft'); await entry('notes.md').waitFor(); await entry('b10.txt').click(); await p.keyboard.press('Control+x'); await p.keyboard.press('Alt+ArrowRight'); await entry('deep').waitFor(); await p.keyboard.press('Control+v'); await until(() => fs.existsSync(at('Projects', 'b10.txt')) && !fs.existsSync(at('b10.txt')));
    await p.keyboard.press('Alt+ArrowUp'); await entry('notes.md').waitFor(); await entry('notes.md').click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Properties' }).click(); await p.getByText('12 bytes').waitFor(); await p.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click(); await p.locator('.files:focus').waitFor(); // the folder gets the keyboard back
    await p.keyboard.press('Control+l'); await p.getByLabel('Address').fill(at('Projects', 'deep')); await p.keyboard.press('Enter'); await p.locator('.crumbs button', { hasText: 'deep' }).waitFor(); await p.locator('.crumbs button', { hasText: /^pc$/ }).click(); await entry('notes.md').waitFor();
    await p.getByLabel('Filter this folder').fill('note'); await until(async () => (await names()).length === 1); await p.getByLabel('Clear filter').click();
    const id = (await call('state')).synced[0].id; await assert.rejects(call('rename', '@' + id, 'zzz'), /will not change/); await assert.rejects(call('trash', ['@' + id]), /will not change/);
    if (WIN) { await call('zip', [`@${id}/Projects`, `@${id}/notes.md`], '@' + id); assert.ok(fs.statSync(at('pc.zip')).size > 200); assert.ok((await call('places')).drives.some((d) => d.path === 'C:\\' && d.total > 0)); }
    await nav('Files'); await entry('Pictures').waitFor(); assert.equal(await entry('notes.md').count(), 0); // the in-app library stays separate
    await call('unsyncFolder', id); assert.ok(fs.existsSync(at('notes.md'))); await assert.rejects(call('list', '@' + id), /no longer connected/);
  });
  await step('search Google from the search bar, in the chosen browser', async () => {
    const opened = () => app.evaluate(() => global.nexusTest.opened);
    await nav('Home'); await p.getByRole('radio', { name: 'Search Google' }).click(); await p.keyboard.type('sword designs'); await p.getByText('Search Google for “sword designs”').waitFor(); await sleep(200); await shot('24-web-search'); await p.keyboard.press('Enter'); await until(async () => /google\.com\/search\?q=sword%20designs$/.test((await opened()).url));
    await p.getByRole('radio', { name: 'Search this computer' }).click(); await p.keyboard.type('harbor'); await p.keyboard.press('Control+Enter'); await until(async () => /q=harbor$/.test((await opened()).url));
    await call('settings', { engine: 'custom', engineUrl: 'https://example.com/find?x=%s&y=1' }); await call('webSearch', 'a b'); assert.equal((await opened()).url, 'https://example.com/find?x=a%20b&y=1'); await call('settings', { engine: 'google' });
  });
  await step('settings: every section opens, and changes take effect', async () => {
    await nav('Settings'); const all = await p.getByRole('navigation', { name: 'Settings sections' }).getByRole('button').allInnerTexts(); assert.equal(all.length, 12); let rows = 0;
    for (const s of all) { await section(s.trim()); await sleep(60); rows += await p.locator('.set-row, .opt').count(); if (['Appearance', 'Sidebar and tabs', 'Search and web'].includes(s.trim())) { await sleep(500); await shot('25-settings-' + s.trim().split(' ')[0].toLowerCase()); } } console.log('     ', rows, 'settings'); assert.ok(rows > 55);
    await section('Appearance'); await p.getByRole('button', { name: 'Ember' }).click(); await until(async () => (await p.evaluate(() => document.documentElement.style.getPropertyValue('--c1'))) === '#ff3b1f'); await p.getByRole('radio', { name: 'Off' }).click(); await until(async () => (await p.evaluate(() => document.documentElement.dataset.motion)) === 'off'); await p.getByRole('radio', { name: 'Full' }).click();
    await p.getByRole('radio', { name: 'Large', exact: true }).click(); await until(async () => (await p.evaluate(() => innerWidth)) < 1800); await p.getByRole('radio', { name: 'Normal' }).click(); await until(async () => (await p.evaluate(() => innerWidth)) >= 1000);
    await p.getByLabel('Find a setting').fill('brave'); await p.getByText('Search with').waitFor(); await p.getByLabel('Find a setting').fill('');
    await section('Home page'); await p.getByRole('switch', { name: 'Calendar' }).click(); await nav('Home'); await p.locator('.reactor').waitFor(); assert.equal(await p.locator('.calendar').count(), 0);
    await nav('Settings'); await section('Shortcuts'); await p.getByRole('button', { name: /^Freeze the screen/ }).click(); await p.keyboard.press('Control+Alt+J'); await until(async () => (await saved()).keys.freeze === 'Control+Alt+J'); assert.ok(await app.evaluate(({ globalShortcut }) => globalShortcut.isRegistered('Control+Alt+J') && !globalShortcut.isRegistered('Control+Alt+L')));
    await call('settings', { onClose: 'nonsense', files: { sort: 5, desc: true } }); const s = await saved(); assert.equal(s.files.sort, 'name'); assert.equal(s.files.desc, true);
  });
  await step('a backup brings icons, tabs and settings back', async () => {
    const before = await call('state'); await call('backup'); assert.ok(!fs.readFileSync(path.join(dir, 'backup.json'), 'utf8').includes('hash')); await call('removeApp', before.apps[0].id); await call('removeTab', before.tabs.find((t) => t.name === 'Games').id); await call('resetSettings'); assert.equal((await saved()).scene, 'prism');
    assert.ok(await call('restore')); const s = await call('state'); assert.deepEqual([s.apps.length, s.settings.scene, s.tabs.map((t) => t.id)], [before.apps.length, 'ember', before.tabs.map((t) => t.id)]); fs.writeFileSync(path.join(dir, 'backup.json'), '{"a":1}'); await assert.rejects(call('restore'), /not a Nexus backup/);
  });
  await step('the moving background is drawn', async () => { await nav('Home'); console.log('     ', await p.evaluate(() => (document.querySelector('canvas.scene') ? 'drawn by the graphics card' : 'simple version, no graphics card here'))); assert.ok(await p.locator('canvas.scene, .aurora').count()); });
  console.log(errors.length ? 'page errors:\n' + [...new Set(errors)].join('\n') : 'no page errors'); await Promise.race([app.close().catch(() => {}), sleep(4000)]); process.exit();
})();
