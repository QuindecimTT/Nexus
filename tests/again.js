// Windows only: sidebar, dashboard, freeze and passcode, over and over. If anything stops answering it says what.
// node tests/again.js [times]
const { _electron } = require('playwright-core'); const input = require('./input'), { grab } = require('./screen');
const fs = require('fs'), os = require('os'), path = require('path'); const { spawn, execFileSync } = require('child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-again-')), times = +process.argv[2] || 10, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let doing = '', app, p;
const within = (what, v, ms = 15000) => { doing = what; let t; return Promise.race([v, new Promise((_, no) => { t = setTimeout(() => no(new Error('no answer: ' + what)), ms); })]).finally(() => clearTimeout(t)); };
const alive = async (f) => { const t = Date.now(); try { await Promise.race([f(), sleep(5000).then(() => { throw new Error('silent for 5 s'); })]); return `answers in ${Date.now() - t} ms`; } catch (e) { return e.message.split('\n')[0]; } };
(async () => {
  app = await _electron.launch({ executablePath: require('electron'), args: ['.'], env: { ...process.env, NEXUS_TEST_DIR: dir } });
  app.process().stderr.on('data', (d) => /Key check|Error|error/.test(d) && console.log('app:', String(d).trim().slice(0, 300)));
  const main = (f) => app.evaluate(f), shown = () => main(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible()).map((w) => w.webContents.getURL().split('view=')[1].split('&')[0]).sort().join());
  const until = async (what, f, ms = 15000) => { const t = Date.now(); while (!(await within(what, f()))) { if (Date.now() - t > ms) throw new Error('never happened: ' + what); await sleep(60); } };
  await until('window', async () => (p = app.windows().find((w) => w.url().includes('view=main')))); await sleep(2500); const call = (...a) => p.evaluate((x) => window.nexus.call(...x), a);
  await within('setPin', call('setPin', '4821'));
  for (let i = 1; i <= times; i++) {
    const t = Date.now();
    await within('sidebar', call('sidebar')); await until('sidebar shows', async () => (await shown()) === 'sidebar'); await sleep(300);
    const pad = spawn('notepad.exe', { stdio: 'ignore' }); await sleep(i % 2 ? 900 : 150);
    await within('dashboard', call('dashboard')); await sleep(i % 3 * 300);
    await within('freeze', call('freeze')); await until('freeze shows', async () => (await shown()).startsWith('freeze')); await sleep(1500);
    if (!(await within('is input blocked', main(() => global.nexusTest.win32.active)))) throw new Error('input is not blocked');
    input.type('4821\r'); await until('passcode opens it', async () => !(await shown()).includes('freeze')); pad.kill();
    console.log('ok  ', i, Date.now() - t, 'ms');
  }
  process.kill(app.process().pid); process.exit(0);
})().catch(async (e) => {
  console.log('FAIL', e.message, '| last step:', doing);
  if (app) { console.log('main process:', await alive(() => app.evaluate(() => 1))); for (const w of app.windows()) console.log(w.url().split('view=')[1], await alive(() => w.evaluate(() => 1))); }
  try { console.log(execFileSync('powershell', ['-NoProfile', '-Command', 'Get-Process electron,notepad -ErrorAction SilentlyContinue | Format-Table Id,ProcessName,Responding,CPU,MainWindowTitle -AutoSize | Out-String -Width 160'], { timeout: 20000 }).toString()); grab('again'); } catch (x) { console.log(x.message.slice(0, 200)); }
  if (app) process.kill(app.process().pid); process.exit(1);
});
