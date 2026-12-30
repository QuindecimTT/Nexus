// Windows only: how Explorer itself arranges the Downloads folder, so Nexus can be compared with it.
const { execFileSync, spawn } = require('child_process'); const fs = require('fs'), os = require('os'), path = require('path'); const { grab } = require('./screen');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), ps = (s) => execFileSync('powershell', ['-NoProfile', '-Command', s], { timeout: 40000 }).toString().trim();
const dir = path.join(os.homedir(), 'Downloads'), DAY = 864e5;
/** Name, folder, and how many days ago it was changed. */
const THINGS = [['new.txt', 0, 0.01], ['Fresh folder', 1, 0.02], ['old picture.png', 0, 400], ['Old folder', 1, 500], ['week.txt', 0, 5], ['Week folder', 1, 6], ['yesterday.png', 0, 1], ['Month folder', 1, 20], ['month.txt', 0, 21]];
function fill() {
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
module.exports = { fill, order, shut, dir, THINGS };
if (require.main === module) (async () => {
  fill();
  for (const s of ['', 'prop:-System.DateModified;', 'prop:System.DateModified;', 'prop:-System.ItemNameDisplay;']) { try { console.log('---', s || 'as it comes'); console.log(await order(s)); grab('30-explorer' + (s ? s.length : '')); } catch (e) { console.log(e.message.slice(0, 500)); } shut(); await sleep(800); }
  try { console.log(ps(`$s=[Environment]::GetFolderPath('SendTo'); gci $s | % { $_.Name }; $l=(New-Object -ComObject WScript.Shell).CreateShortcut("$s\\Bluetooth File Transfer.LNK"); $l.TargetPath + ' | ' + $l.Arguments; Test-Path C:\\Windows\\System32\\fsquirt.exe`)); } catch (e) { console.log(e.message.slice(0, 300)); }
  try { const c = spawn('C:\\Windows\\System32\\fsquirt.exe', [path.join(dir, 'new.txt')], { stdio: 'ignore' }); c.on('error', (e) => console.log('fsquirt', e.message)); await sleep(3500); console.log(ps(`gps fsquirt | % { $_.MainWindowTitle }`)); grab('31-bluetooth'); c.kill(); } catch (e) { console.log(e.message.slice(0, 300)); }
  try { console.log(ps(`$b=[Text.Encoding]::Unicode.GetString([IO.File]::ReadAllBytes('C:\\Windows\\System32\\fsquirt.exe')); [regex]::Matches($b,'[\\x20-\\x7e]{5,}') | % { $_.Value } | ? { $_ -match '^[-/]|send|file|select' } | select -First 60`)); } catch (e) { console.log(e.message.slice(0, 300)); }
})();
