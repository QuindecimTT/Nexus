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
  assert.equal(r.rel, 'Gallery/Trip');
  const a = await lib.album(r.rel);
  assert.ok(a.numbered);
  assert.deepEqual(a.images.map((i) => [i.n, i.name]), [[1, 'photo_1.jpg'], [2, 'photo_2.jpg'], [3, 'photo_10.jpg'], [4, 'photo_33.jpg']]);
  assert.equal((await lib.unzip(z)).rel, 'Gallery/Trip (2)');
});

test('albums without numbers are not numbered', async () => {
  const d = tmp(), lib = new Library(d);
  for (const n of ['cat.png', 'dog.png']) fs.writeFileSync(path.join(d, 'Gallery', n), 'x');
  assert.equal((await lib.album('Gallery')).numbered, false);
});

test('a zip cannot write outside its folder, and a bad zip leaves nothing behind', async () => {
  const d = tmp(), lib = new Library(path.join(d, 'lib'));
  const z = zip(d, 'evil.zip', "z.writestr('ok.txt','x')\nz.writestr('../../escape.txt','x')");
  await lib.unzip(z).catch(() => {});
  assert.ok(!fs.existsSync(path.join(d, 'escape.txt')) && !fs.existsSync(path.join(d, 'lib', 'escape.txt')));
  fs.writeFileSync(path.join(d, 'bad.zip'), 'nope');
  await assert.rejects(lib.unzip(path.join(d, 'bad.zip')), /could not be read/);
  assert.ok(!fs.existsSync(path.join(d, 'lib', 'Gallery', 'bad')));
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
