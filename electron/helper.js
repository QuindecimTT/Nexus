// What is playing, and the notifications of Windows. Both are only offered to .NET, so a hidden PowerShell answers questions
// for as long as something on the screen wants to know, and is closed a little later.
const { spawn } = require('child_process');
const path = require('path');

const CODE = String.raw`
using System; using System.Collections.Generic; using System.IO; using System.Linq; using System.Security.Cryptography;
using Windows.Foundation; using Windows.Media.Control; using Windows.Storage.Streams; using Windows.UI.Notifications; using Windows.UI.Notifications.Management;
public static class NxHelp {
  static string dir; static GlobalSystemMediaTransportControlsSessionManager man; static Dictionary<string,string> logos = new Dictionary<string,string>();
  static string lastSong = "", art = null; static DateTime songAt;
  static T Get<T>(IAsyncOperation<T> op) { for (int i = 0; op.Status == AsyncStatus.Started; i++) { if (i > 800) throw new Exception("Windows did not answer."); System.Threading.Thread.Sleep(5); } return op.GetResults(); }
  static string Save(IRandomAccessStreamReference r) {
    if (r == null) return null;
    var s = Get(r.OpenReadAsync()); if (s.Size < 60 || s.Size > 20000000) return null;
    var d = new DataReader(s.GetInputStreamAt(0)); uint n = Get(d.LoadAsync((uint)s.Size)); var b = new byte[n]; d.ReadBytes(b); if (n < 60) return null;
    string name; using (var h = SHA1.Create()) name = "play-" + BitConverter.ToString(h.ComputeHash(b)).Replace("-", "").Substring(0, 20).ToLower() + (b[0] == 0x89 ? ".png" : ".jpg");
    var f = Path.Combine(dir, name); if (!File.Exists(f)) File.WriteAllBytes(f, b); return name;
  }
  static bool Runs(GlobalSystemMediaTransportControlsSession s) { try { var i = s.GetPlaybackInfo(); return i != null && i.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing; } catch { return false; } }
  /** Every program that says it has something to play, the most likely one first. The connection is made anew when Windows dropped it. */
  static List<GlobalSystemMediaTransportControlsSession> All() {
    for (int again = 0; ; again++) {
      try {
        if (man == null) man = Get(GlobalSystemMediaTransportControlsSessionManager.RequestAsync());
        var l = man.GetSessions().ToList(); GlobalSystemMediaTransportControlsSession cur = null; try { cur = man.GetCurrentSession(); } catch { }
        if (cur != null) l.Insert(0, cur);
        return l.OrderBy(x => Runs(x) ? 0 : 1).ToList();
      } catch { man = null; if (again > 0) throw; }
    }
  }
  /** The first one that has a name to show. One that is closing down, or has nothing to tell, does not stand in the way of the others. */
  static GlobalSystemMediaTransportControlsSession Now(out GlobalSystemMediaTransportControlsSessionMediaProperties p) {
    foreach (var x in All()) { try { p = Get(x.TryGetMediaPropertiesAsync()); if (p != null && (!string.IsNullOrEmpty(p.Title) || !string.IsNullOrEmpty(p.Artist))) return x; } catch { } }
    p = null; return null;
  }
  static object Media() {
    GlobalSystemMediaTransportControlsSessionMediaProperties p; var s = Now(out p); if (s == null) return null;
    var i = s.GetPlaybackInfo(); var t = s.GetTimelineProperties();
    var song = s.SourceAppUserModelId + "|" + p.Title + "|" + p.Artist + "|" + p.AlbumTitle;
    if (song != lastSong) { lastSong = song; songAt = DateTime.Now; art = null; }
    if (art == null || (DateTime.Now - songAt).TotalSeconds < 7) { try { art = Save(p.Thumbnail) ?? art; } catch { } } // covers often arrive later than the name
    return new { app = s.SourceAppUserModelId, title = p.Title, artist = p.Artist, album = p.AlbumTitle, art = art, playing = i.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing,
      pos = t.Position.TotalSeconds, len = (t.EndTime - t.StartTime).TotalSeconds, age = t.LastUpdatedTime.Year < 2000 ? 0 : (DateTimeOffset.Now - t.LastUpdatedTime).TotalSeconds, next = i.Controls.IsNextEnabled, prev = i.Controls.IsPreviousEnabled, seek = i.Controls.IsPlaybackPositionEnabled };
  }
  static object Do(string what, string arg) {
    GlobalSystemMediaTransportControlsSessionMediaProperties p; var s = Now(out p); if (s == null) return false;
    if (what == "play") return Get(s.TryTogglePlayPauseAsync()); if (what == "next") return Get(s.TrySkipNextAsync()); if (what == "prev") return Get(s.TrySkipPreviousAsync());
    if (what == "seek") return Get(s.TryChangePlaybackPositionAsync((long)(double.Parse(arg, System.Globalization.CultureInfo.InvariantCulture) * 1e7)));
    return false;
  }
  static object Notices(bool ask) {
    var l = UserNotificationListener.Current; var may = l.GetAccessStatus();
    if (may != UserNotificationListenerAccessStatus.Allowed && ask) may = Get(l.RequestAccessAsync());
    if (may != UserNotificationListenerAccessStatus.Allowed) return new { may = may.ToString(), list = new object[0] };
    var list = new List<object>();
    foreach (var n in Get(l.GetNotificationsAsync(NotificationKinds.Toast)).OrderByDescending(x => x.CreationTime).Take(80)) {
      try {
        string app = "", id = "", logo = null; try { app = n.AppInfo.DisplayInfo.DisplayName; id = n.AppInfo.AppUserModelId; } catch { }
        if (id != "" && !logos.TryGetValue(id, out logo)) { try { logo = Save(n.AppInfo.DisplayInfo.GetLogo(new Size(48, 48))); } catch { } logos[id] = logo; }
        var b = n.Notification.Visual.GetBinding(KnownNotificationBindings.ToastGeneric); var text = b == null ? new string[0] : b.GetTextElements().Select(x => x.Text).ToArray();
        list.Add(new { id = n.Id, app = app, aumid = id, logo = logo, at = n.CreationTime.ToUnixTimeMilliseconds(), text = text });
      } catch { }
    }
    return new { may = "Allowed", list = list };
  }
  static object Answer(string[] a) {
    switch (a[1]) {
      case "media": return Media(); case "do": return Do(a[2], a.Length > 3 ? a[3] : "");
      case "notices": return Notices(a.Length > 2 && a[2] == "ask");
      case "clear": if (a[2] == "all") UserNotificationListener.Current.ClearNotifications(); else UserNotificationListener.Current.RemoveNotification(uint.Parse(a[2])); return true;
    } return null;
  }
  public static void Run(string folder) {
    dir = folder; var js = new System.Web.Script.Serialization.JavaScriptSerializer(); var o = new StreamWriter(Console.OpenStandardOutput(), new System.Text.UTF8Encoding(false)); o.AutoFlush = true; o.WriteLine("ready");
    string line; while ((line = Console.In.ReadLine()) != null) {
      var a = line.Split('\t'); object r;
      try { r = new { id = int.Parse(a[0]), value = Answer(a) }; } catch (Exception e) { while (e.InnerException != null) e = e.InnerException; r = new { id = int.Parse(a[0]), error = e.Message }; }
      o.WriteLine(js.Serialize(r));
    }
  }
}`;
const SCRIPT = (dir) => `$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue';
$m=Join-Path $env:SystemRoot 'System32\\WinMetadata'; $n=[Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory();
Add-Type -AssemblyName System.Runtime.WindowsRuntime, System.Web.Extensions;
$r=@('Media','UI','Foundation','Storage','ApplicationModel','Data','Globalization','Graphics','System') | % { Join-Path $m "Windows.$_.winmd" } | ? { Test-Path $_ };
$r+=@('System.dll','System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll','System.Threading.Tasks.dll','System.Web.Extensions.dll','System.Core.dll','System.IO.dll','System.ObjectModel.dll','System.Collections.dll') | % { $p=Join-Path $n $_; if(Test-Path $p){$p} };
$code=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:NEXUS_HELP));
$o=New-Object CodeDom.Compiler.CompilerParameters; $o.GenerateInMemory=$true; $o.ReferencedAssemblies.AddRange([string[]]$r);
$x=(New-Object Microsoft.CSharp.CSharpCodeProvider).CompileAssemblyFromSource($o,$code);
if($x.Errors.HasErrors){ throw (($x.Errors | ? { -not $_.IsWarning } | select -First 6 | % { "line $($_.Line): $($_.ErrorText)" }) -join ' / ') };
[void]$x.CompiledAssembly.GetType('NxHelp').GetMethod('Run').Invoke($null,[object[]]@('${dir.replace(/'/g, "''")}'))`;

/** Keeps one hidden PowerShell with this code in it, and passes questions and answers. */
function make(code, script, mode) {
let child = null, asked = new Map(), next = 0, falls = 0, fell = 0, rest, folder = '';
function start() {
  if (child) return child;
  // After three failures it is tried once a minute: a busy start of Windows, or waking up from sleep, is not a reason to stop for good.
  if (falls >= 3 && Date.now() - fell < 60000) throw new Error('Windows does not offer this here.');
  const c = child = spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', mode, '-EncodedCommand', Buffer.from(script(folder), 'utf16le').toString('base64')],
    { windowsHide: true, env: { ...process.env, NEXUS_HELP: Buffer.from(code).toString('base64') }, stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '', err = ''; c.stdin.on('error', () => {});
  c.stdout.setEncoding('utf8').on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l === 'ready') { falls = 0; continue; } try { const m = JSON.parse(l); asked.get(m.id)?.(m); asked.delete(m.id); } catch {} } });
  c.stderr.on('data', (d) => { if (err.length < 6000) err += d; });
  const over = () => { if (child !== c) return; child = null; falls++; fell = Date.now(); if (err) console.error('helper:', err.replace(/<[^>]+>|_x000D__x000A_/g, ' ').slice(0, 900)); for (const [k, f] of [...asked]) { asked.delete(k); f({ error: 'Windows did not answer.' }); } };
  c.on('error', over); c.on('exit', over);
  return c;
}
return {
  /** Where album covers and logos are put. */
  setup(dir) { folder = dir; },
  ask: (...words) => new Promise((ok, no) => {
    let c; try { c = start(); } catch (e) { return no(e); }
    const id = ++next, late = setTimeout(() => { asked.delete(id); no(new Error('Windows did not answer.')); if (child === c) c.kill(); }, 25000); // the first answer includes starting up
    asked.set(id, (m) => { clearTimeout(late); m.error ? no(new Error(m.error)) : ok(m.value); });
    c.stdin.write([id, ...words.map((w) => String(w).replace(/[\t\r\n]/g, ' '))].join('\t') + '\n');
    clearTimeout(rest); rest = setTimeout(() => { const k = child; child = null; k?.kill(); }, 120000);
  }),
  stop: () => { const c = child; child = null; c?.kill(); },
};
}
module.exports = { ...make(CODE, SCRIPT, '-MTA'), make };
