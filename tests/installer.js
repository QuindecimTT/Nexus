// Windows only: installs the real setup, opens the installed app, installs over it, then uninstalls.
const { _electron } = require('playwright-core'); const assert = require('node:assert/strict');
const { execFileSync } = require('child_process'); const fs = require('fs'), path = require('path');
const { version } = require('../package.json');
const setup = path.resolve(`release/Nexus-Setup-${version}.exe`), dir = path.join(process.env.LOCALAPPDATA, 'Programs', 'Nexus Dashboard'), exe = path.join(dir, 'Nexus.exe');
const library = path.join(process.env.USERPROFILE, 'Nexus Library');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (fs.existsSync(dir) || fs.existsSync(library)) throw new Error('Nexus is already installed here. This test is for a clean machine.');
async function open() {
  const app = await _electron.launch({ executablePath: exe }); let p;
  for (let i = 0; !(p = app.windows().find((w) => w.url().includes('view=main'))); i++) { if (i > 200) throw new Error('No window'); await sleep(100); }
  await p.getByRole('textbox', { name: 'Search' }).waitFor(); return [app, p];
}
(async () => {
  execFileSync(setup, ['/S']); assert.ok(fs.existsSync(exe)); console.log('ok   installs');
  const links = [path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Nexus.lnk')]; for (const l of links) assert.ok(fs.existsSync(l), l);
  let [app, p] = await open(); const call = (...a) => p.evaluate((x) => window.nexus.call(...x), a);
  assert.equal((await call('info')).version, version);
  const np = await call('saveApp', { name: 'Notepad', target: 'C:\\Windows\\System32\\notepad.exe' }); assert.ok(np.auto, 'program icon was read');
  for (let i = 0; !(await call('info')).indexed; i++) { if (i > 100) throw new Error('Nothing indexed'); await sleep(200); }
  assert.ok((await call('programs')).length > 0); console.log('ok   opens, reads icons and installed programs');
  await sleep(800); await app.close();
  execFileSync(setup, ['/S']); [app, p] = await open(); assert.equal((await call('state')).apps[0].name, 'Notepad'); console.log('ok   installing again keeps icons');
  // The way the app updates itself: the setup is opened first, and Nexus closes a few seconds later.
  const old = path.join(dir, 'resources', 'old.txt'); fs.writeFileSync(old, 'x'); const t0 = Date.now(); await require('../electron/updates').openSetup(setup, '/S'); assert.ok(Date.now() - t0 < 3000, 'does not wait for the setup');
  await sleep(4000); assert.ok(fs.existsSync(old), 'the setup waits while Nexus is open'); await app.close();
  for (let i = 0; fs.existsSync(old); i++) { if (i > 200) throw new Error('The update never went in'); await sleep(200); }
  for (let i = 0; ; i++) { try { if (!/Nexus-Setup/i.test(execFileSync('tasklist', ['/fo', 'csv']).toString())) break; } catch {} if (i > 200) throw new Error('The setup never finished'); await sleep(300); }
  [app, p] = await open(); assert.equal((await call('state')).apps[0].name, 'Notepad'); await app.close(); console.log('ok   an update from inside Nexus waits for it to close, then goes in');
  await sleep(1500); execFileSync(path.join(dir, 'Uninstall Nexus.exe'), ['/S']);
  for (let i = 0; fs.existsSync(dir); i++) { if (i > 150) throw new Error('Still installed: ' + fs.readdirSync(dir)); await sleep(200); } // it works from a temporary copy of itself
  assert.ok(fs.existsSync(library)); for (const l of links) assert.ok(!fs.existsSync(l)); console.log('ok   uninstalls and leaves the library alone');
  process.exit();
})().catch((e) => { console.error(e); process.exit(1); });
