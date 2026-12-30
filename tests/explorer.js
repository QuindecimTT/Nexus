// Windows only: how Explorer itself arranges the Downloads folder, so Nexus can be compared with it.
const { execFileSync, spawn } = require('child_process'); const fs = require('fs'), os = require('os'), path = require('path'); const { grab } = require('./screen');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), ps = (s) => execFileSync('powershell', ['-NoProfile', '-Command', s], { timeout: 40000 }).toString().trim();
const DL = path.join(os.homedir(), 'Downloads'), dir = DL, DAY = 864e5;
/** Name, folder, and how many days ago it was changed. */
const THINGS = [['new.txt', 0, 0.002], ['Newest folder', 1, 0.001], ['old picture.png', 0, 400], ['Old folder', 1, 500], ['week.txt', 0, 5], ['Week folder', 1, 6], ['yesterday.png', 0, 1], ['Month folder', 1, 20], ['month.txt', 0, 21]];
function fill(dir = DL) {
  fs.mkdirSync(dir, { recursive: true });
  for (const [n, folder, days] of THINGS) { const p = path.join(dir, n); if (folder) { fs.mkdirSync(p, { recursive: true }); fs.writeFileSync(path.join(p, 'in.txt'), 'x'); } else fs.writeFileSync(p, 'x'); const t = new Date(Date.now() - days * DAY); fs.utimesSync(p, t, t); }
}
/** The names in an Explorer window, from top to bottom, and how it says it sorts them. */
async function order(sort) {
  spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore' }).unref(); await sleep(5000);
  const out = ps(`$w=(New-Object -ComObject Shell.Application).Windows() | ? { $_.LocationURL -like '*Downloads' } | select -First 1; $v=$w.Document; ${sort ? `$v.SortColumns='${sort}'; Start-Sleep 2;` : ''} 'sort ' + $v.SortColumns + ' group ' + $v.GroupBy;
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes; $a=[Windows.Automation.AutomationElement]; $e=$a::FromHandle([IntPtr]$w.HWND); $c=New-Object Windows.Automation.OrCondition((New-Object Windows.Automation.PropertyCondition($a::ControlTypeProperty,[Windows.Automation.ControlType]::ListItem)),(New-Object Windows.Automation.PropertyCondition($a::ControlTypeProperty,[Windows.Automation.ControlType]::Group)));
$e.FindAll('Descendants',$c) | % { $_.Current } | ? { $_.ClassName -in 'UIItem','UIGroupItem' } | % { $_.ClassName + '|' + $_.Name + '|' + [int]$_.BoundingRectangle.Y }`);
  return out;
}
const shut = () => { try { ps(`(New-Object -ComObject Shell.Application).Windows() | ? { $_.LocationURL -like '*Downloads' } | % { $_.Quit() }`); } catch {} };
module.exports = async ({ app, p, call, ok }) => {
  try {
    fill(); const made = path.join(DL, 'With pictures'); fs.mkdirSync(made, { recursive: true });
    const pic = await app.evaluate(({ nativeImage }) => { const b = Buffer.alloc(600 * 400 * 4); for (let i = 0; i < b.length; i += 4) { b[i] = 40; b[i + 1] = (i / 2400) % 255; b[i + 2] = 220; b[i + 3] = 255; } return nativeImage.createFromBitmap(b, { width: 600, height: 400 }).toJPEG(90).toString('base64'); });
    for (const n of ['one.jpg', 'two.jpg']) fs.writeFileSync(path.join(made, n), Buffer.from(pic, 'base64')); fs.copyFileSync('C:\\Windows\\regedit.exe', path.join(DL, 'program.exe'));
    // The same folder, side by side with Explorer.
    let theirs = []; try { const out = await order(''); console.log(out.split(/\r?\n/)[0]); theirs = out.split(/\r?\n/).filter((l) => l.startsWith('UIItem|')).map((l) => l.split('|')[1]); grab('30-explorer'); } finally { shut(); }
    await call('dashboard'); await call('syncFolders', [DL]); await call('settings', { files: { view: 'medium' } }); const rel = await call('relOf', DL); await p.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'This PC', exact: true }).click(); await p.locator('.drive', { hasText: 'Downloads' }).last().click(); await p.locator('.entry', { hasText: 'old picture' }).waitFor(); await sleep(6000); grab('33-nexus-downloads');
    // Explorer only names the rows that fit in its window.
    const bare = (n) => n.replace(/\.\w+$/, ''), mine = (await p.locator('.entry b').allTextContents()).map(bare); theirs = theirs.map(bare); ok('Downloads is in the same order as in Explorer', theirs.length > 8 && mine.slice(0, theirs.length).join() === theirs.join(), JSON.stringify([mine, theirs]));
    const look = (n) => p.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); return i.naturalWidth; }, `nexus://look/${encodeURIComponent(rel)}/${encodeURIComponent(n)}?t=1`);
    for (const n of ['program.exe', 'With pictures', 'new.txt']) { const w = await look(n); ok('Windows gives a picture for ' + n, w > 30, String(w)); }
    console.log('empty folder', await look('Old folder'));
    const f = await call('fonts'); ok('the fonts of Windows are listed', f.includes('Arial') && f.length > 20, String(f.length)); console.log('bluetooth', JSON.stringify(await call('bluetooth').catch((e) => e.message)));
    // Opened by Nexus with two files and a folder. There is no device here, so it ends at the choice.
    await call('bluetoothSend', [rel + '/new.txt', rel + '/week.txt', rel + '/With pictures']); await sleep(2000); grab('34-bluetooth');
    const said = ps(`Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes; $q=Get-Process fsquirt | select -First 1; $a=[Windows.Automation.AutomationElement]; $e=$a::FromHandle($q.MainWindowHandle); $e.FindAll('Descendants',[Windows.Automation.Condition]::TrueCondition) | % { $_.Current.Name }`); ok('Bluetooth asks where to send it', /where to send/i.test(said), said.replace(/\s+/g, ' ').slice(0, 200)); const front = (await call('windows')).find((w) => w.front)?.exe || ''; ok('and its window is in front', /fsquirt/i.test(front), front);
    ps('Get-Process fsquirt | Stop-Process'); await sleep(1500); ok('the .zip made for it is gone afterwards', !fs.readdirSync(os.tmpdir()).some((n) => n.startsWith('nexus-send-')));
  } catch (e) { ok('Explorer, thumbnails and Bluetooth', false, String(e.stack).slice(0, 900)); }
};
Object.assign(module.exports, { fill, order, shut, dir, THINGS });
