const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { Library, safeName } = require('../electron/library');
const { SearchIndex } = require('../electron/search');
const { Store } = require('../electron/store');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-'));

function zip(dir, out, py) {
  execFileSync('python3', ['-I', '-c', `import zipfile,sys\nz=zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED)\n${py}\nz.close()`, path.join(dir, out)]);
  return path.join(dir, out);
}

test('zip photos come out in number order', async () => {
  const d = tmp(), lib = new Library(path.join(d, 'lib'));
  const z = zip(d, 'Trip.zip', "for n in ['10','2','1','33']: z.writestr('Trip/photo_%s.jpg'%n,'x')\nz.writestr('__MACOSX/junk','x')");
  const r = await lib.unzip(z);
  assert.equal(r.rel, 'Pictures/Trip');
  const a = await lib.album(r.rel);
  assert.ok(a.numbered);
  assert.deepEqual(a.images.map((i) => [i.n, i.name]), [[1, 'photo_1.jpg'], [2, 'photo_2.jpg'], [3, 'photo_10.jpg'], [4, 'photo_33.jpg']]);
  assert.equal((await lib.unzip(z)).rel, 'Pictures/Trip (2)');
});

test('albums without numbers are not numbered', async () => {
  const d = tmp(), lib = new Library(d);
  for (const n of ['cat.png', 'dog.png']) fs.writeFileSync(path.join(d, 'Pictures', n), 'x');
  assert.equal((await lib.album('Pictures')).numbered, false);
});

test('a zip cannot write outside its folder, and a bad zip leaves nothing behind', async () => {
  const d = tmp(), lib = new Library(path.join(d, 'lib'));
  const z = zip(d, 'evil.zip', "z.writestr('ok.txt','x')\nz.writestr('../../escape.txt','x')");
  await lib.unzip(z).catch(() => {});
  assert.ok(!fs.existsSync(path.join(d, 'escape.txt')) && !fs.existsSync(path.join(d, 'lib', 'escape.txt')));
  fs.writeFileSync(path.join(d, 'bad.zip'), 'nope');
  await assert.rejects(lib.unzip(path.join(d, 'bad.zip')), /could not be read/);
  assert.ok(!fs.existsSync(path.join(d, 'lib', 'Pictures', 'bad')));
});

test('library paths stay inside the library', async () => {
  const lib = new Library(tmp());
  assert.throws(() => lib.abs('../x'));
  assert.throws(() => lib.abs('/etc/passwd'));
  assert.equal(safeName('a<b>:c?.txt'), 'a_b__c_.txt');
  assert.equal(safeName('CON.txt'), '_CON.txt');
  await assert.rejects(lib.move('Files', 'Files'), /itself/);
});

test('import keeps the original and never overwrites', async () => {
  const d = tmp(), lib = new Library(path.join(d, 'lib')), f = path.join(d, 'a.txt');
  fs.writeFileSync(f, 'one');
  await lib.importPaths([f]); fs.writeFileSync(f, 'two');
  assert.deepEqual(await lib.importPaths([f]), ['Files/a (2).txt']);
  assert.equal(fs.readFileSync(lib.abs('Files/a.txt'), 'utf8'), 'one');
  assert.ok(fs.existsSync(f));
});

test('documents round-trip, and foreign web pages are not editable', async () => {
  const lib = new Library(tmp());
  const rel = await lib.createDoc('My <story>', '<p>hi</p>');
  await lib.writeDoc(rel, 'rich', '<h1>Bye</h1>');
  assert.deepEqual(await lib.readDoc(rel), { type: 'rich', body: '<h1>Bye</h1>' });
  fs.writeFileSync(lib.abs('Files/page.html'), '<html><body>x</body></html>');
  assert.equal((await lib.readDoc('Files/page.html')).type, 'external');
  assert.equal((await lib.docs()).length, 1);
  fs.writeFileSync(lib.abs('Files/w.txt'), 'a\r\nb');
  const t = await lib.readDoc('Files/w.txt');
  await lib.writeDoc('Files/w.txt', t.type, t.body, t.crlf);
  assert.equal(fs.readFileSync(lib.abs('Files/w.txt'), 'utf8'), 'a\r\nb');
});

test('searching "sword" finds names, folders, contents and programs', async () => {
  const d = tmp(), lib = new Library(d);
  fs.mkdirSync(lib.abs('Files/Sword designs'));
  fs.writeFileSync(lib.abs('Files/broadsword.png'), 'x');
  await lib.createDoc('Chapter one', '<p>She drew her <b>sword</b> slowly.</p>');
  await lib.createDoc('Shopping', '<p>milk</p>');
  const s = new SearchIndex();
  await s.build([{ root: d, source: 'library' }]);
  const hits = s.query('Sword', [{ name: 'Sword Game', kind: 'app', source: 'shortcut', id: '1' }]);
  assert.deepEqual(hits.map((h) => h.name).sort(), ['Chapter one.html', 'Sword Game', 'Sword designs', 'broadsword.png'].sort());
  assert.match(hits.find((h) => h.name === 'Chapter one.html').snippet, /drew her sword/);
  assert.equal(hits[0].name, 'Sword Game');
});

test('the frozen state is never stored and a damaged store is rescued', () => {
  const f = path.join(tmp(), 'nexus.json');
  fs.writeFileSync(f, JSON.stringify({ frozen: true, tasks: [{ id: 1 }] }));
  const s = new Store(f);
  assert.equal(s.data.frozen, undefined);
  s.update((x) => { x.pin = { hash: 'h' }; }); s.flush();
  assert.equal(s.view().pin, undefined);
  assert.equal(s.view().hasPin, true);
  fs.writeFileSync(f, '{broken');
  assert.equal(new Store(f).data.tasks.length, 1);
  assert.ok(fs.existsSync(f + '.damaged'));
});

test('versions compare as numbers, and unverifiable downloads are never offered', async () => {
  const { Updater, isNewer } = require('../electron/updates');
  assert.ok(isNewer('v1.10.0', '1.9.3') && isNewer('2.0', '1.9.9'));
  assert.ok(!isNewer('1.1.0', '1.1.0') && !isNewer('v1.0.9', '1.1.0') && !isNewer('nonsense', '1.0.0'));
  const asset = (o) => ({ tag_name: 'v2.0.0', assets: [{ name: 'Nexus-Setup-2.0.0.exe', size: 1, browser_download_url: 'https://github.com/QuindecimTT/Nexus/releases/download/v2.0.0/Nexus-Setup-2.0.0.exe', digest: 'sha256:' + 'b'.repeat(64), ...o }] });
  const run = (body) => new Updater({ version: '1.1.0', dir: tmp(), fetch: async () => new Response(JSON.stringify(body)) }).check();
  assert.equal((await run(asset({}))).canInstall, true);
  assert.equal((await run(asset({ digest: null }))).canInstall, false);
  assert.equal((await run(asset({ browser_download_url: 'https://example.com/Nexus-Setup-2.0.0.exe' }))).canInstall, false);
  const off = await new Updater({ version: '1.1.0', dir: tmp(), fetch: async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); } }).check();
  assert.match(off.message, /could not reach GitHub/);
});

test('synced folders have their own addresses and important folders are protected', async () => {
  const d = tmp(), lib = new Library(path.join(d, 'lib')), pc = path.join(d, 'pc');
  fs.mkdirSync(path.join(pc, 'sub'), { recursive: true }); fs.writeFileSync(path.join(pc, 'a.txt'), 'x'); fs.writeFileSync(path.join(pc, '.secret'), 'x');
  lib.synced = [{ id: 'k1', name: 'pc', path: pc }];
  const list = await lib.list('@k1');
  assert.deepEqual(list.map((e) => [e.rel, !!e.hidden]), [['@k1/sub', false], ['@k1/.secret', true], ['@k1/a.txt', false]]);
  if (process.platform !== 'win32') { fs.symlinkSync('/nowhere/at/all', path.join(pc, 'gone')); const gone = (await lib.list('@k1')).find((e) => e.name === 'gone'); assert.ok(gone?.locked, 'what cannot be read is still listed'); fs.rmSync(path.join(pc, 'gone')); }
  assert.throws(() => lib.abs('@k1/../lib')); assert.throws(() => lib.abs('@nope/a'), /no longer connected/);
  assert.equal(lib.rel(path.join(pc, 'sub')), '@k1/sub'); assert.equal(lib.rel('/elsewhere'), null);
  await assert.rejects(lib.rename('@k1', 'x'), /will not change/); await assert.rejects(lib.move('@k1', 'Files'), /will not change/);
  assert.ok(lib.isProtected('/') && lib.isProtected(os.homedir()));
  assert.deepEqual(await lib.copy(['@k1/a.txt'], 'Files'), ['Files/a.txt']); assert.equal(await lib.move('@k1/a.txt', '@k1/sub'), '@k1/sub/a.txt');
  assert.deepEqual(await lib.copy(['@k1/sub/a.txt'], '@k1/sub'), ['@k1/sub/a (2).txt']);
  const p = await lib.properties('@k1'); assert.deepEqual([p.files, p.folders, p.size], [3, 1, 3]);
});

test('web searches use the chosen address and Brave when it is there', () => {
  const web = require('../electron/web');
  assert.equal(web.searchUrl({ engine: 'google' }, 'sword designs & more'), 'https://www.google.com/search?q=sword%20designs%20%26%20more');
  assert.equal(web.searchUrl({ engine: 'custom', engineUrl: 'https://a.b/?x=%s&y=1' }, 'hi'), 'https://a.b/?x=hi&y=1');
  assert.throws(() => web.searchUrl({ engine: 'custom', engineUrl: 'file:///c:/x' }, 'hi'), /https/);
  const found = web.browsers({ ProgramFiles: '/pf', LOCALAPPDATA: '/la' }, (p) => /brave|msedge/.test(p));
  assert.deepEqual(found.map((b) => b.id), ['brave', 'edge']);
  assert.match(web.pickBrowser('auto', found), /brave\.exe$/); assert.equal(web.pickBrowser('auto', []), null); assert.equal(web.pickBrowser('default', found), null);
});

test('saved settings from an older version keep their values and gain the new ones', () => {
  const { mergeSettings, mergeTabs } = require('../electron/store');
  const s = mergeSettings({ name: 'Sam', files: { view: 'list' }, junk: 1 });
  assert.equal(s.name, 'Sam'); assert.equal(s.files.view, 'list'); assert.equal(s.files.ext, true); assert.equal(s.junk, undefined);
  assert.deepEqual(mergeTabs([{ id: 'zz', type: 'board' }]).map((t) => t.id), ['home', 'apps', 'files', 'pc', 'gallery', 'docs', 'zz']);
});

test('a synced folder is one folder in both places, and nothing is lost when it starts', async () => {
  const d = tmp(), lib = new Library(path.join(d, 'lib')), win = path.join(d, 'win', 'Documents');
  fs.mkdirSync(path.join(win, 'Letters'), { recursive: true }); fs.writeFileSync(path.join(win, 'same.txt'), 'windows'); fs.writeFileSync(path.join(win, 'Letters', 'a.txt'), '1');
  fs.writeFileSync(lib.abs('Documents/same.txt'), 'nexus'); fs.mkdirSync(lib.abs('Documents/Letters')); fs.writeFileSync(lib.abs('Documents/Letters/b.txt'), '2');
  assert.equal(await lib.sync('Documents', win), 2);
  assert.deepEqual((await lib.list('Documents')).map((e) => e.name + ' ' + e.sync).sort(), ['Letters in', 'same (2).txt in', 'same.txt in']);
  assert.equal(fs.readFileSync(path.join(win, 'same.txt'), 'utf8'), 'windows'); assert.equal(fs.readFileSync(path.join(win, 'same (2).txt'), 'utf8'), 'nexus');
  assert.deepEqual(fs.readdirSync(path.join(win, 'Letters')).sort(), ['a.txt', 'b.txt']);
  assert.equal((await lib.list('')).find((e) => e.name === 'Documents').sync, 'on');
  assert.equal(lib.rel(path.join(win, 'Letters', 'a.txt')), 'Documents/Letters/a.txt'); assert.ok((await lib.walk()).some((e) => e.rel === 'Documents/Letters/a.txt'));
  assert.equal(await lib.move('Documents/Letters/a.txt', 'Files'), 'Files/a.txt'); assert.ok(!fs.existsSync(path.join(win, 'Letters', 'a.txt')));
  assert.equal(await lib.rename('Documents/same.txt', 'other.txt'), 'Documents/other.txt'); assert.ok(fs.existsSync(path.join(win, 'other.txt')));
  await assert.rejects(lib.rename('Documents', 'x'), /live sync/); await assert.rejects(lib.move('Documents', 'Files'), /live sync/); assert.throws(() => lib.own('Documents'), /live sync/);
  await assert.rejects(lib.sync('Files', win), /already synced/); await assert.rejects(lib.sync('Files', path.join(d, 'lib', 'x')), /outside/); assert.throws(() => lib.abs('Documents/../../..'), /outside/);
  assert.ok(lib.isProtected(win) && lib.isProtected(path.join(d, 'win')));
  fs.rmSync(win, { recursive: true }); assert.equal((await lib.list('')).find((e) => e.name === 'Documents').sync, 'lost');
});

test('the library can move, and comes back whole when that fails', async () => {
  const d = tmp(), lib = new Library(path.join(d, 'old')), to = path.join(d, 'new');
  fs.writeFileSync(lib.abs('Files/a.txt'), 'a'); fs.mkdirSync(lib.abs('Files/deep')); fs.writeFileSync(lib.abs('Files/deep/b.txt'), 'b');
  fs.mkdirSync(path.join(to, 'Files'), { recursive: true }); fs.writeFileSync(path.join(to, 'Files', 'a.txt'), 'already here');
  const shift = lib.shift; let n = 0; lib.shift = function (...a) { if (++n === 2) throw new Error('disk trouble'); return shift.apply(this, a); };
  await assert.rejects(lib.relocate(to), /disk trouble/); lib.shift = shift;
  assert.equal(fs.readFileSync(path.join(d, 'old/Files/a.txt'), 'utf8'), 'a'); assert.equal(fs.readFileSync(path.join(d, 'old/Files/deep/b.txt'), 'utf8'), 'b'); assert.deepEqual(fs.readdirSync(path.join(to, 'Files')), ['a.txt']); assert.equal(lib.root, path.join(d, 'old'));
  await assert.rejects(lib.relocate(path.join(d, 'old', 'inside')), /outside/);
  await lib.relocate(to); assert.equal(lib.root, to); assert.ok(!fs.existsSync(path.join(d, 'old')));
  assert.deepEqual(['a.txt', 'a (2).txt', 'deep/b.txt'].map((f) => fs.readFileSync(lib.abs('Files/' + f), 'utf8')), ['already here', 'a', 'b']);
});

test('icons are read out of .ico and .exe files, and found next to a launcher', async () => {
  const icons = require('../electron/icons'), d = tmp();
  // A 2x2 picture: 32-bit with alpha, then 4-bit with a palette and a mask.
  const dib = (bpp, pal, rows, mask) => { const h = Buffer.alloc(40); h.writeUInt32LE(40, 0); h.writeInt32LE(2, 4); h.writeInt32LE(4, 8); h.writeUInt16LE(1, 12); h.writeUInt16LE(bpp, 14); if (pal.length) h.writeUInt32LE(pal.length / 4, 32); return Buffer.concat([h, Buffer.from(pal), Buffer.from(rows), Buffer.from(mask)]); };
  const deep = dib(32, [], [0, 0, 255, 255, 0, 255, 0, 128, 255, 0, 0, 255, 9, 9, 9, 0], [0, 0, 0, 0, 0, 0, 0, 0]), old = dib(4, [0, 0, 0, 0, 10, 20, 30, 0], [0x11, 0, 0, 0, 0x10, 0, 0, 0], [0, 0, 0, 0, 0x40, 0, 0, 0]);
  const dir = (w, bpp, len, last) => { const b = Buffer.alloc(typeof last === 'object' ? 14 : 16); b[0] = b[1] = w; b.writeUInt16LE(1, 4); b.writeUInt16LE(bpp, 6); b.writeUInt32LE(len, 8); if (b.length === 16) b.writeUInt32LE(last, 12); else b.writeUInt16LE(last.id, 12); return b; };
  const ico = Buffer.concat([Buffer.from([0, 0, 1, 0, 2, 0]), dir(1, 4, old.length, 38), dir(2, 32, deep.length, 38 + old.length), old, deep]);
  const a = icons.fromIco(ico); assert.equal(a.size, 2); assert.deepEqual([...a.bgra], [255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 255, 255, 0, 128, 0, 128]);
  assert.deepEqual([...icons.fromIco(Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0]), dir(2, 4, old.length, 22), old])).bgra].filter((_, i) => i % 4 === 3), [255, 0, 255, 255]);
  // The smallest .exe that holds an icon.
  const exe = Buffer.alloc(0x600 + 200), rva = 0x1000, raw = 0x200, res = exe.subarray(raw); exe.write('MZ'); exe.writeUInt32LE(0x40, 60); const pe = exe.subarray(0x40); pe.write('PE'); pe.writeUInt16LE(1, 6); pe.writeUInt16LE(240, 20); pe.writeUInt16LE(0x20b, 24); pe.writeUInt32LE(rva, 24 + 112 + 16);
  const sec = exe.subarray(0x40 + 24 + 240); sec.writeUInt32LE(0x400, 8); sec.writeUInt32LE(rva, 12); sec.writeUInt32LE(0x400, 16); sec.writeUInt32LE(raw, 20);
  const table = (at, rows) => { res.writeUInt16LE(rows.length, at + 14); rows.forEach(([id, off, sub], i) => { res.writeUInt32LE(id, at + 16 + i * 8); res.writeUInt32LE(sub ? (off | 0x80000000) >>> 0 : off, at + 20 + i * 8); }); }, data = (at, to, len) => { res.writeUInt32LE(rva + to, at); res.writeUInt32LE(len, at + 4); };
  table(0, [[3, 64, 1], [14, 96, 1]]); table(64, [[7, 128, 1]]); table(96, [[1, 160, 1]]); table(128, [[1033, 192]]); table(160, [[1033, 208]]); data(192, 256, deep.length); data(208, 400, 20); deep.copy(res, 256); Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0]), dir(2, 32, deep.length, { id: 7 })]).copy(res, 400);
  const app = path.join(d, 'Discord', 'app-1.0.9'); fs.mkdirSync(app, { recursive: true }); fs.writeFileSync(path.join(app, 'Discord.exe'), exe);
  assert.equal(Buffer.compare((await icons.fromExe(path.join(app, 'Discord.exe'))).bgra, a.bgra), 0);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(8), Buffer.from([0, 0, 1, 0, 0, 0, 1, 0, 8, 6, 0, 0])]); fs.writeFileSync(path.join(d, 'Discord', 'app.png'), png); fs.writeFileSync(path.join(d, 'Discord', 'uninstall icon.png'), png); fs.writeFileSync(path.join(d, 'Discord', 'Update.exe'), 'not really a program');
  assert.ok((await icons.iconFor(path.join(d, 'Discord', 'Update.exe'))).png); assert.equal((await icons.iconFor(path.join(app, 'Discord.exe'))).size, 256); assert.equal((await icons.besideExe(path.join(d, 'Discord', 'Update.exe'))).p, path.join(d, 'Discord', 'app.png'));
  fs.writeFileSync(path.join(d, 'plain.exe'), 'MZ'); assert.equal(await icons.iconFor(path.join(d, 'plain.exe')), null);
});

test('an icon finds the window its program already has', () => {
  const { windowOf } = require('../electron/match'), w = (id, exe) => ({ id, exe }), id = (a, list) => windowOf(a, list)?.id;
  const brave = 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', open = [w(1, 'C:\\x\\other.exe'), w(2, brave), w(3, brave)];
  assert.equal(id({ exe: brave.toUpperCase() }, open), 2, 'the one used last'); assert.equal(id({ exe: brave, args: '--profile-directory="Default"' }, open), 2);
  assert.equal(id({ exe: brave, args: '--app-id=abc' }, open), undefined, 'a web app is not the browser'); assert.equal(id({ exe: brave }, [w(1, 'C:\\x\\other.exe')]), undefined);
  assert.equal(id({ exe: 'C:\\U\\Discord\\Update.exe', args: '--processStart Discord.exe' }, [w(1, 'C:\\U\\Slack\\Update.exe'), w(2, 'C:\\U\\Discord\\app-1.0.9\\Discord.exe')]), 2);
  assert.equal(id({ exe: 'C:\\Steam\\steam.exe' }, [w(1, 'C:\\Steam\\bin\\cef\\steamwebhelper.exe')]), 1); assert.equal(id({ exe: 'C:\\Windows\\System32\\notepad.exe' }, [w(1, 'C:\\Program Files\\WindowsApps\\N\\Notepad\\Notepad.exe')]), 1);
  assert.equal(id({ exe: 'C:\\A\\launcher.exe' }, [w(1, 'C:\\B\\launcher.exe')]), undefined); assert.equal(id({ exe: 'C:\\O\\WINWORD.EXE' }, [w(1, 'C:\\O\\EXCEL.EXE')]), undefined); assert.equal(id({ exe: 'steam://run/1' }, open), undefined);
});

test('an update downloads in pieces, carries on after a break, and copes with a server that has no pieces', async () => {
  const { Updater } = require('../electron/updates'), http = require('http'), crypto = require('crypto');
  const data = crypto.randomBytes(9e6), sha = crypto.createHash('sha256').update(data).digest('hex'); let ranges = 0, broken = 0, plain = false, stuck = 0;
  const srv = http.createServer((q, r) => {
    const m = !plain && /bytes=(\d+)-(\d+)/.exec(q.headers.range || ''), b = m ? data.subarray(+m[1], +m[2] + 1) : data; if (m) ranges++;
    r.writeHead(m ? 206 : 200, { 'content-length': b.length });
    if (m && ranges === 3) { broken++; r.write(b.subarray(0, 5000)); return setTimeout(() => r.destroy(), 30); }
    if (m && ranges === 4) { stuck++; return r.write(b.subarray(0, 5000)); }
    r.end(b);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const make = (s) => { const dir = path.join(tmp(), 'update'), u = new Updater({ version: '1.0.0', dir, fetch }); u.patience = 700; u.chunk = 1.5e6; u.file = { name: 'a.exe', url: `http://127.0.0.1:${srv.address().port}/a.exe`, size: data.length, sha: s }; u.state = { status: 'available' }; return u; };
  assert.ok(fs.readFileSync(await make(sha).download()).equals(data)); assert.ok(ranges >= 8 && broken === 1 && stuck === 1, String([ranges, broken, stuck]));
  await assert.rejects(make('0'.repeat(64)).download(), /did not match/);
  plain = true; assert.ok(fs.readFileSync(await make(sha).download()).equals(data)); srv.closeAllConnections(); srv.close();
});

test('a slow connection is swapped for another one while an update downloads', async () => {
  const { Updater } = require('../electron/updates'), crypto = require('crypto'), data = crypto.randomBytes(12e6), sha = crypto.createHash('sha256').update(data).digest('hex'), lanes = new Set();
  // Every third connection crawls, like a bad route to GitHub does. The rest gets 4 MB a second.
  const fetch = async (_u, o, lane) => { lanes.add(lane); const [a, b] = /(\d+)-(\d+)/.exec(o.headers.range).slice(1).map(Number), step = lane % 3 ? 2e5 : 2e3;
    return { status: 206, url: '', body: (async function* () { for (let at = a; at <= b; at += step) { await new Promise((ok) => setTimeout(ok, 50)); if (o.signal.aborted) throw o.signal.reason; yield data.subarray(at, Math.min(b + 1, at + step)); } })() }; };
  const u = new Updater({ version: '1.0.0', dir: path.join(tmp(), 'update'), fetch }), t = Date.now(); u.pace = 300; u.chunk = 1e6; u.file = { name: 'a.exe', url: 'https://x/a.exe', size: data.length, sha }; u.state = { status: 'available' };
  assert.ok(fs.readFileSync(await u.download()).equals(data)); assert.ok(lanes.size > 6 && Date.now() - t < 6000, `${lanes.size} connections, ${Date.now() - t} ms`); // one crawling piece alone would take 25 seconds
});

test('the folder order chosen before 1.8 is kept', () => {
  const { mergeSettings } = require('../electron/store');
  assert.equal(mergeSettings({ files: { foldersFirst: false } }).files.folders, 'mixed'); assert.equal(mergeSettings({ files: { foldersFirst: true } }).files.folders, 'windows');
  assert.equal(mergeSettings({ files: { foldersFirst: false, folders: 'first' } }).files.folders, 'first');
});

test('the launcher calculates, converts and reads timers', async () => {
  const { answer, timerOf } = await import('../src/calc.js');
  const v = (q) => answer(q)?.value; assert.equal(v('18% of 240'), '43.2'); assert.equal(v('(2+3)*4^2'), '80'); assert.equal(v('6 ft in cm'), '182.88'); assert.equal(v('2026'), undefined); assert.equal(v('process.exit()'), undefined); assert.equal(v('1/0'), undefined);
  assert.deepEqual(timerOf('timer 10 min tea'), { len: 600, label: 'tea' }); assert.equal(timerOf('tea'), null);
});

test('spaces begin with how Nexus looks now', () => {
  const s = new Store(path.join(tmp(), 'x.json')); assert.equal(s.data.spaces.length, 4); assert.equal(s.data.spaces[0].id, s.data.space); assert.equal(s.data.spaces[1].look.scene !== s.data.settings.scene, true);
});

test('recent apps join what was opened in Nexus with what was used outside of it', () => {
  const { recentApps, noted, counts } = require('../electron/used'), starts = (a) => ({ exe: a.target, args: '' });
  const apps = [{ id: 'a', name: 'My Browser', target: 'C:\\B\\brave.exe', last: 10 }, { id: 'b', name: 'Never', target: 'C:\\N\\never.exe', last: 0 }];
  let used = noted([], 'C:\\B\\brave.exe', 50); used = noted(used, 'C:\\P\\paint.exe', 40); used = noted(used, 'c:\\p\\PAINT.exe', 60); assert.equal(used.length, 2);
  const programs = new Map([['c:\\p\\paint.exe', { name: 'Paint Studio', path: 'C:\\Paint.lnk' }]]), list = (off) => recentApps({ apps, used, off, starts, programs, windows: [{ id: '7', exe: 'C:\\B\\brave.exe' }] });
  assert.deepEqual(list().map((x) => [x.name, x.at, x.open]), [['Paint Studio', 60, null], ['My Browser', 50, '7']]);
  assert.deepEqual(list({ a: 50 }).map((x) => x.name), ['Paint Studio']);
  assert.ok(counts('C:\\Windows\\explorer.exe')); for (const x of ['C:\\Windows\\System32\\ApplicationFrameHost.exe', 'C:\\Users\\x\\Nexus-Setup-2.0.0.exe', 'C:\\Users\\x\\AppData\\Local\\Temp\\a.exe', 'C:\\Nexus\\Nexus.exe']) assert.ok(!counts(x, 'C:\\Nexus\\Nexus.exe'), x);
});

test('games get every key, films and pages do not', () => {
  const { isGame } = require('../electron/used');
  for (const [exe, full, chosen] of [['D:\\SteamLibrary\\steamapps\\common\\Quest\\q.exe', false], ['C:\\Any\\thing.exe', true], ['C:\\Java\\javaw.exe', false, ['c:\\java\\JAVAW.exe']], ['', true]]) assert.ok(isGame(exe, full, chosen), exe);
  for (const [exe, full] of [['C:\\B\\brave.exe', true], ['C:\\Word\\word.exe', false], ['C:\\Program Files (x86)\\Steam\\steam.exe', false], ['C:\\Windows\\explorer.exe', true], ['C:\\Program Files\\Epic Games\\Launcher\\Portal\\l.exe', false]]) assert.ok(!isGame(exe, full), exe);
});

test('programs of the Store join the others once', () => {
  const Module = require('module'), load = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? {} : load.call(this, r, ...a); };
  const { storeApps, isShell, familyOf } = require('../electron/winsearch'); Module._load = load;
  const l = storeApps([{ name: 'Calculator', id: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' }, { name: 'Brave', id: 'Brave' }, { name: 'Python Manuals', id: 'C:\\Python\\doc.chm' }, { name: 'Uninstall X', id: 'x' }, { name: 'calculator', id: 'again' }], ['brave']);
  assert.deepEqual(l.map((x) => x.path), ['shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App']); assert.ok(isShell(l[0].path)); assert.ok(!isShell('shell:startup')); assert.ok(!isShell('shell:AppsFolder\\a" b'));
  assert.equal(familyOf('C:\\Program Files\\WindowsApps\\Microsoft.WindowsNotepad_11.2_x64__8wekyb3d8bbwe\\Notepad\\Notepad.exe'), 'microsoft.windowsnotepad_8wekyb3d8bbwe'); assert.equal(familyOf('C:\\a.exe'), null);
});

test('the background stays sharp while programs are switched, and comes back after a slow moment', async () => {
  const { quality } = await import('../src/quality.js'), best = 1.3, least = .45;
  const run = (q, t, ms, step, used) => { for (const end = t + ms; t < end;) { t += step; q.frame(t, step, used); } return t; }, sharp = (q) => q.scale === best && q.fine === 1 && !q.gap;
  // Back and forth between programs for two minutes: Windows draws about once a second, with and without Nexus in use.
  let q = quality({ best, least }), t = 0; for (let i = 0; i < 20; i++) { t = run(q, t, 3000, 800, false); t = run(q, t, 1600, 800, true); t = run(q, t, 1400, 16.7, true); } assert.ok(sharp(q), JSON.stringify(q));
  // A graphics card that really is busy gets less to do, never with long waits, and all of it comes back.
  t = run(q, t, 20000, 60, true); assert.equal(q.scale, least); assert.ok(q.gap <= 70); t = run(q, t, 7000, 16.7, true); assert.ok(sharp(q), JSON.stringify(q));
  // Also on a screen that shows 50 pictures a second.
  q = quality({ best, least }); t = run(q, 0, 9000, 60, true); assert.ok(!sharp(q)); run(q, t, 8000, 20, true); assert.ok(sharp(q));
  // One that can never do it is not asked again and again.
  q = quality({ best, least }); t = 0; let tries = 0; for (let i = 0; i < 4000; i++) { const was = sharp(q); t = run(q, t, 150, sharp(q) ? 40 : 16.7, true); if (!was && sharp(q)) tries++; } assert.ok(tries <= 6, String(tries));
  // Without a graphics card, every slow frame counts.
  q = quality({ best, least, weak: true }); run(q, 0, 30000, 600, false); assert.ok(q.scale === least && q.gap > 500);
});
