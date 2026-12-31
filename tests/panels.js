// Windows only: the panels, the Windows key, Alt+Tab, placing windows, the clipboard, what is playing and notifications. Called from desktop.js.
const input = require('./input'), { grab } = require('./screen'); const { execFileSync, spawn } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
module.exports = async ({ dir, app, p, win, call, ok }) => {
  const step = async (name, fn) => { try { await fn(); } catch (e) { ok(name, false, String(e.stack).split('\n').slice(0, 4).join(' | ')); } };
  const T = (f, a) => app.evaluate(f, a), over = () => T(() => global.nexusTest.over()), until = async (f, ms = 6000) => { const t = Date.now(); for (;;) { const v = await f(); if (v || Date.now() - t > ms) return v; await sleep(100); } };
  await step('playing', async () => { const m = await call('playing'); ok('Windows answers what is playing', m === null || typeof m.title === 'string', JSON.stringify(m)); });
  await step('playing something', async () => {
    // A little song played by Nexus's own page, the way a browser would.
const rate = 8000, n = rate * 12, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); for (let i = 0; i < n; i++) b[44 + i] = 128 + 20 * Math.sin(i / 4);
    require('fs').writeFileSync(require('path').join((await call('info')).library, 'Files', 'song.wav'), b);
    await p.evaluate(async () => { const a = window.__a = new Audio('nexus://file/Files/song.wav'); a.loop = true; const cv = document.createElement('canvas'); cv.width = cv.height = 96; const x = cv.getContext('2d'); x.fillStyle = '#e0306a'; x.fillRect(0, 0, 96, 96); navigator.mediaSession.metadata = new MediaMetadata({ title: 'Night drive', artist: 'The Testers', album: 'Windows', artwork: [{ src: cv.toDataURL(), sizes: '96x96', type: 'image/png' }] }); await a.play().catch((e) => { window.__err = e.message; }); });
    const m = await until(async () => { const m = await call('playing').catch((e) => ({ error: e.message })); return m?.title === 'Night drive' && m.art ? m : null; }, 9000); const last = m || await call('playing').catch((e) => e.message);
    console.log(m ? 'ok  ' : 'info', 'a song is seen, with its cover', JSON.stringify(last), await p.evaluate(() => window.__err)); if (m) { await call('playDo', 'play'); ok('and can be paused', await until(() => p.evaluate(() => window.__a.paused))); }
    await p.evaluate(() => { window.__a.pause(); window.__a.remove(); });
  });
  await step('notifications', async () => { const n = await call('notices', true); console.log('info notifications', JSON.stringify(n).slice(0, 600)); ok('Windows answers about notifications', !!n.may); });
  await step('clipboard', async () => {
    execFileSync('powershell', ['-NoProfile', '-Command', "Set-Clipboard -Value 'hello from outside'"]); ok('copied text shows up', await until(async () => (await call('clips'))[0]?.text === 'hello from outside'));
    execFileSync('powershell', ['-NoProfile', '-Command', "Set-Clipboard -LiteralPath C:\\Windows\\win.ini"]); ok('copied files show up', await until(async () => (await call('clips'))[0]?.files?.[0] === 'C:\\Windows\\win.ini'), JSON.stringify((await call('clips'))[0]));
    execFileSync('powershell', ['-NoProfile', '-STA', '-Command', "Add-Type -AssemblyName System.Windows.Forms; $d=New-Object Windows.Forms.DataObject; $d.SetText('hunter2'); $d.SetData('ExcludeClipboardContentFromMonitorProcessing',[byte[]](1,0,0,0)); [Windows.Forms.Clipboard]::SetDataObject($d,$true)"]); await sleep(1600); ok('a password is left out', !(await call('clips')).some((c) => c.text === 'hunter2'));
    const f = (await call('clips')).find((c) => c.files); await call('clipTake', f.id); ok('files can be put back', /win\.ini/i.test(execFileSync('powershell', ['-NoProfile', '-Command', '(Get-Clipboard -Format FileDropList).FullName']).toString()));
  });
  await call('settings', { desktopMode: true, hot: { tl: 'switcher', tr: '', bl: '', br: '' } }); spawn('notepad.exe', { detached: true, stdio: 'ignore' }).unref(); await sleep(3000);
  await step('Windows key', async () => {
    input.key('Super'); const o = await until(async () => { const o = await over(); return o.mode === 'start' && o.on; }); await sleep(900); grab('40-start'); ok('the Windows key opens the Start of Nexus', o, JSON.stringify(await over()));
    ok('and it has the keyboard', await T(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.webContents.getURL().includes('view=over'))); input.key('Super'); await sleep(700); ok('and closes it', !(await over()).mode);
    input.key('Super', 'D'); await sleep(1200); ok('Windows key and D still belongs to Windows', !(await over()).mode); input.key('Super', 'D'); await sleep(1000);
  });
  await step('Windows key, whatever happens', async () => {
    const start = () => until(async () => { const o = await over(); return o.mode === 'start' && o.on; }), away = async () => { await call('closeOver'); await sleep(700); };
    // A window that fills the screen but is no game, such as a film.
    const w = (await call('windows')).find((x) => /notepad/i.test(x.exe)); await call('settings', { keysRest: false }); await call('windowDo', w.id, 'activate'); await T(({ screen }, id) => { const { width, height } = screen.getPrimaryDisplay().size, f = screen.getPrimaryDisplay().scaleFactor; global.nexusTest.win32.place(id, { x: 0, y: 0, width: Math.round(width * f), height: Math.round(height * f) }); }, w.id); await sleep(2500);
    input.key('Super'); ok('the Windows key works over a window that fills the screen', await start()); await away(); await T((_, id) => global.nexusTest.win32.place(id, { x: 80, y: 80, width: 700, height: 500 }), w.id); await call('settings', { keysRest: true }); await sleep(600);
    await T(() => { global.nexusTest.keys.child().kill(); }); await sleep(3000); input.key('Super'); ok('and after its listener ended', await start()); await away();
    // The page of the panels is stuck.
    await T(() => { global.nexusTest.page().webContents.executeJavaScript('for(;;);').catch(() => {}); }); await sleep(300); const old = await T(() => global.nexusTest.page().id); input.key('Super'); await sleep(5000); ok('and with a stuck page, which is made again', await start() && (await T(() => global.nexusTest.page().id)) !== old, JSON.stringify(await T(() => global.nexusTest.trouble))); grab('48-start-again'); await away();
    // All of Nexus is stuck. Windows opens its own Start.
    const busy = T(() => { const t = Date.now(); while (Date.now() - t < 9000); }); await sleep(300); input.key('Super'); await sleep(2500); grab('49-windows-start'); await busy; await sleep(800); const said = await T(() => global.nexusTest.trouble || []); ok('and with Nexus stuck, Windows opens its own', said.some((x) => /own Start/.test(x)) && !(await over()).mode, JSON.stringify([said, await over(), await T(() => global.nexusTest.win32.inUseBeside(global.nexusTest.page()))]));
    input.key('Escape'); await sleep(700); input.key('Super'); ok('and it works again afterwards', await start()); await away();
  });
  await step('Alt+Tab', async () => {
    const list = await call('windowList'); console.log('info windows', JSON.stringify(list.map((w) => [w.title, w.front]))); await T(() => { global.nexusTest.went = null; }); input.key('Alt', 'Tab'); await sleep(1200); ok('Alt+Tab opens the switcher, and it stays', (await over()).mode === 'switcher' && (await over()).on); grab('47-alttab-open'); input.key('Alt', 'Tab'); await sleep(600); ok('and the same keys close it', !(await over()).mode);
    input.key('Alt', 'Tab'); await sleep(1000); input.key('Return'); await sleep(700); ok('Enter goes to the window', !!(await T(() => global.nexusTest.went)) && !(await over()).mode, await T(() => global.nexusTest.went)); await T(() => { global.nexusTest.went = null; });
    await call('settings', { tabStays: false }); input.key('Alt', 'Tab'); await sleep(900); ok('or letting go of Alt does, when chosen', !!(await T(() => global.nexusTest.went)) && !(await over()).mode, await T(() => global.nexusTest.went)); await call('settings', { tabStays: true }); grab('41-alttab-after');
    await call('over', 'switcher'); await until(async () => (await over()).on); await sleep(2500); grab('42-switcher'); const shots = await call('shots'); ok('open windows have pictures', Object.keys(shots).length > 0, Object.keys(shots).length); await call('closeOver'); await sleep(500);
  });
  await step('placing', async () => {
    const w = (await call('windows')).find((x) => /notepad/i.test(x.exe) && !x.min) || (await call('windows'))[0], s = (await call('screens'))[0]; await call('placeWindow', w.id, s.id, { x: .5, y: 0, w: .5, h: 1 }); await sleep(900);
    const [b, a] = await T(({ screen }, id) => [global.nexusTest.win32.bounds(id), screen.dipToScreenRect(null, screen.getPrimaryDisplay().workArea)], w.id); ok('a window fills the right half', Math.abs(b.x - a.width / 2) < 4 && Math.abs(b.width - a.width / 2) < 6 && Math.abs(b.height - a.height) < 6, JSON.stringify([b, a])); grab('43-placed');
  });
  await step('launcher and paste', async () => {
    const w = (await call('windows')).find((x) => /notepad/i.test(x.exe)); await call('windowDo', w.id, 'activate'); await sleep(600); input.key('Alt', 'Space'); ok('Alt+Space opens the launcher', await until(async () => (await over()).mode === 'launcher')); await sleep(700); input.type('NOTEPAD'); await sleep(900); grab('44-launcher'); input.key('Escape'); await sleep(500); ok('Escape closes it and gives the keyboard back', !(await over()).mode && (await call('windows')).find((x) => x.front)?.id === w.id);
    execFileSync('powershell', ['-NoProfile', '-Command', "Set-Clipboard -Value 'second'; Start-Sleep 1; Set-Clipboard -Value 'third'"]); await until(async () => (await call('clips'))[0]?.text === 'third'); input.key('Control', 'Alt', 'V'); await until(async () => (await over()).mode === 'clips'); await sleep(700); grab('45-clips');
    const c = (await call('clips')).find((x) => x.text === 'second'); await call('clipTake', c.id, true); await sleep(1000); grab('46-pasted'); ok('what was picked is on the clipboard', execFileSync('powershell', ['-NoProfile', '-Command', 'Get-Clipboard']).toString().trim() === 'second');
  });
  await step('keys in a game', async () => {
    const w = (await call('windows')).find((x) => /notepad/i.test(x.exe)), held = () => T(({ globalShortcut }) => globalShortcut.isRegistered('Alt+Space')); await call('windowDo', w.id, 'activate'); await sleep(600);
    ok('a program used outside Nexus is a recent app', await until(async () => (await call('recentApps')).some((a) => /notepad/i.test(a.exe) && a.open)), JSON.stringify((await call('recentApps')).map((a) => [a.name, a.exe])));
    input.key('Shift', 'Tab'); await sleep(600); ok('Shift+Tab is left alone', !(await over()).mode);
    await call('settings', { gameApps: [w.exe] }); ok('keys rest while a game is in front', await until(async () => !(await held()))); input.key('Alt', 'Space'); await sleep(900); ok('Alt+Space goes to the game', !(await over()).mode); input.key('Escape'); input.key('Shift', 'Tab'); await sleep(500); ok('and so does Shift+Tab', !(await over()).mode);
    await call('settings', { gameApps: [] }); ok('and they come back', await until(held)); await sleep(1200); input.key('Super'); ok('with the Windows key', await until(async () => (await over()).mode === 'start')); await call('closeOver'); await sleep(500);
  });
  await step('what Windows finds', async () => {
    const l = await until(async () => { await call('refreshPrograms'); await sleep(700); const l = (await call('programs')).filter((x) => /^shell:/.test(x.path) && !/PocketPaint/.test(x.path)); return l.length > 0 && l; }, 45000); ok('programs without a shortcut are listed too', l && l.length > 0, JSON.stringify(l && l.slice(0, 12))); if (!l) return;
    let got = 0; for (const x of l.slice(0, 5)) if (await call('programIcon', x.path)) got++; ok('with their pictures', got > 0, got); const a = await call('saveApp', { name: l[0].name, target: l[0].path }); ok('and can be added to Nexus', /^shell:/.test(a.target), JSON.stringify(a)); await call('removeApp', a.id);
    // The index is switched off on this machine, so start it, and give it something to find.
    const sv = execFileSync('powershell', ['-NoProfile', '-Command', "try { Set-Service WSearch -StartupType Manual; Start-Service WSearch } catch { $_.Exception.Message }; (Get-Service WSearch).Status; 'the harbor lights' | Set-Content (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'zebra lantern.txt')"]).toString().trim(); let hits, said; await until(async () => { hits = await call('searchWindows', "lantern zeb").catch((e) => { said = e.message; return null; }); return hits?.length; }, 40000);
    console.log('info Windows index', sv, said, JSON.stringify(hits).slice(0, 500)); if (/Running/.test(sv)) ok('the index of Windows answers', Array.isArray(hits)); if (hits?.length) ok('and finds a file by parts of its name', /zebra lantern/.test(hits[0].name)); if (hits) console.log('info inside', JSON.stringify(await call('searchWindows', "o'harbor lights").catch((e) => e.message)).slice(0, 300), JSON.stringify(await call('searchWindows', 'harbor lights').catch((e) => e.message)).slice(0, 300));
    const calc = l.find((x) => /settings|terminal|store|notepad/i.test(x.name)) || l[0]; await call('openExternalPath', calc.path); await sleep(4000); grab('50-store-program'); console.log('info opened', calc.name, JSON.stringify((await call('windows')).map((w) => [w.title, w.front])));
  });
  await step('the heart', async () => {
    // A small window under the name of Spotify that writes down the keys it gets.
    const fake = require('path').join(dir, 'Spotify.exe'), heard = require('path').join(dir, 'heard.txt');
    execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -OutputType WindowsApplication -OutputAssembly '${fake}' -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition 'using System.Windows.Forms; public class F : Form { [System.STAThread] public static void Main(string[] a) { var f = new F { Text = "Neon Harbor", KeyPreview = true, WindowState = FormWindowState.Minimized }; f.KeyDown += (s, e) => System.IO.File.AppendAllText(a[0], e.KeyData + ";"); Application.Run(f); } }'`]); const c = spawn(fake, [heard], { stdio: 'ignore' }); const w = await until(async () => (await call('windows')).find((x) => /spotify\.exe$/i.test(x.exe)), 9000); if (!w) return ok('a window to try the heart with', false);
    const other = (await call('windows')).find((x) => /\\notepad\.exe$/i.test(x.exe)); await call('windowDo', other.id, 'activate'); await sleep(700); const r = await call('playLike', { app: 'Spotify.exe', title: 'A', artist: 'B' }); await sleep(400);
    const keys = require('fs').existsSync(heard) ? require('fs').readFileSync(heard, 'utf8') : ''; ok('the heart presses Like in the window of Spotify, minimized, and goes back', r.on === true && /B, Shift, Alt/.test(keys) && (await call('windows')).find((x) => x.id === w.id)?.min && (await call('windows')).find((x) => x.front)?.id === other.id, JSON.stringify([r, keys, (await call('windows')).map((x) => [x.exe, x.front])])); c.kill();
  });
  await step('corner', async () => { await call('closeOver'); await T(({ screen }) => { const b = screen.getPrimaryDisplay().bounds; global.nexusTest.win32.moveCursor({ x: b.x + 300, y: b.y + 300 }); }); await sleep(400); await T(() => global.nexusTest.win32.moveCursor({ x: 0, y: 0 })); ok('the corner of the screen opens the switcher', await until(async () => (await over()).mode === 'switcher')); await call('closeOver'); await T(() => global.nexusTest.win32.moveCursor({ x: 500, y: 400 })); });
  await call('settings', { desktopMode: false }); await sleep(600);
};
