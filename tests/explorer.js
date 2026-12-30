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
  // What "Send to > Bluetooth" really starts.
  const cs = path.join(os.tmpdir(), 'send.ps1');
  fs.writeFileSync(cs, `Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Runtime.InteropServices.ComTypes;
[ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IItem { [PreserveSig] int BindToHandler(IntPtr bc, ref Guid h, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[ComImport, Guid("00000122-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IDrop { [PreserveSig] int DragEnter([MarshalAs(UnmanagedType.IUnknown)] object d, uint k, long pt, ref uint e); [PreserveSig] int DragOver(uint k, long pt, ref uint e); [PreserveSig] int DragLeave(); [PreserveSig] int Drop([MarshalAs(UnmanagedType.IUnknown)] object d, uint k, long pt, ref uint e); }
public static class S { [DllImport("shell32.dll", CharSet=CharSet.Unicode, PreserveSig=false)] static extern void SHCreateItemFromParsingName(string p, IntPtr bc, ref Guid iid, out IItem i);
 public static string Go(string lnk, string file) { var ii=new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"); IItem a,b; SHCreateItemFromParsingName(lnk, IntPtr.Zero, ref ii, out a); SHCreateItemFromParsingName(file, IntPtr.Zero, ref ii, out b);
  var ui=new Guid("3981e225-f559-11d3-8e3a-00c04f6837d5"); var dob=new Guid("b8c0bd9f-ed24-455c-83e6-d5390c4fe8c4"); var id=new Guid("00000122-0000-0000-C000-000000000046"); var idd=new Guid("0000010e-0000-0000-C000-000000000046"); object t,d;
  int r1=a.BindToHandler(IntPtr.Zero, ref ui, ref id, out t), r2=b.BindToHandler(IntPtr.Zero, ref dob, ref idd, out d); if(r1<0||r2<0) return "bind "+r1.ToString("x")+" "+r2.ToString("x"); uint e=7; var dt=(IDrop)t; int r3=dt.DragEnter(d,1,0,ref e); uint e2=e; int r4=dt.Drop(d,1,0,ref e2); return "enter "+r3.ToString("x")+" effect "+e+" drop "+r4.ToString("x"); } }
'@
$l=[Environment]::GetFolderPath('SendTo')+'\\Bluetooth File Transfer.LNK'
[S]::Go($l, '${path.join(dir, 'new.txt')}')
Start-Sleep 4
Get-CimInstance Win32_Process -Filter "Name='fsquirt.exe'" | % { 'command ' + $_.CommandLine }`);
  try { console.log(execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', cs], { timeout: 40000 }).toString()); } catch (e) { console.log(String(e.stderr || e.message).slice(0, 600)); } grab('31-sendto'); try { ps('gps fsquirt | spps'); } catch {}
  for (const a of [['-send', path.join(dir, 'new.txt')], ['-send']]) try { const c = spawn('C:\\Windows\\System32\\fsquirt.exe', a, { stdio: 'ignore' }); c.on('error', (e) => console.log('fsquirt', e.message)); await sleep(2500); grab('32-send' + a.length); c.kill(); } catch (e) { console.log(e.message.slice(0, 300)); }
  try { const b = fs.readFileSync('C:\\Windows\\System32\\fsquirt.exe'), t = [...b.toString('utf16le').matchAll(/[\x20-\x7e]{4,}/g), ...b.subarray(1).toString('utf16le').matchAll(/[\x20-\x7e]{4,}/g), ...b.toString('latin1').matchAll(/[\x20-\x7e]{5,}/g)].map((m) => m[0]); console.log([...new Set(t.filter((x) => x.length < 90 && /^[-/]\w|usage|drop|clsid|\{[0-9A-F]{8}-|SendTo|DragQuery|CommandLine/i.test(x)))].slice(0, 80).join('\n')); } catch (e) { console.log(e.message); }
})();
