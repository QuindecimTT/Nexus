// What Windows itself knows: every installed program, also those from the Microsoft Store that have no file to point at,
// their pictures, and the search index of Windows. A hidden PowerShell answers for as long as somebody searches.
const { make } = require('./helper');

const CODE = String.raw`
using System; using System.Collections.Generic; using System.Data.OleDb; using System.Drawing; using System.Drawing.Imaging; using System.IO; using System.Linq; using System.Runtime.InteropServices;
public static class NxFind {
  [StructLayout(LayoutKind.Sequential)] struct SIZE { public int w, h; }
  [StructLayout(LayoutKind.Sequential)] struct DIB { public int type, width, height, stride; public short planes, bits; public IntPtr data; public int size, biWidth, biHeight; }
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IPicture { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr bitmap); }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHCreateItemFromParsingName(string path, IntPtr bind, [MarshalAs(UnmanagedType.LPStruct)] Guid id, [MarshalAs(UnmanagedType.Interface)] out IPicture item);
  [DllImport("gdi32.dll", EntryPoint = "GetObjectW")] static extern int GetObject(IntPtr h, int size, ref DIB dib); [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
  static object Apps() {
    dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")); var list = new List<object>();
    foreach (dynamic i in shell.NameSpace("shell:AppsFolder").Items()) { try { list.Add(new { name = (string)i.Name, id = (string)i.Path }); } catch { } }
    return list;
  }
  static object Icon(string path, string file) {
    IPicture item; SHCreateItemFromParsingName(path, IntPtr.Zero, typeof(IPicture).GUID, out item); IntPtr h; int bad = item.GetImage(new SIZE { w = 256, h = 256 }, 4, out h); if (bad != 0) Marshal.ThrowExceptionForHR(bad);
    try {
      var d = new DIB(); if (GetObject(h, Marshal.SizeOf(typeof(DIB)), ref d) == 0 || d.data == IntPtr.Zero || d.bits != 32) return false;
      using (var b = new Bitmap(d.width, d.height, d.stride, PixelFormat.Format32bppPArgb, d.data)) using (var c = new Bitmap(b)) { if (d.biHeight > 0) c.RotateFlip(RotateFlipType.RotateNoneFlipY); c.Save(file, ImageFormat.Png); } return true;
    } finally { DeleteObject(h); }
  }
  static string Word(string w) { return w.Replace("\"", "").Replace("'", "''"); }
  static void Ask(OleDbConnection c, string where, int top, bool inside, Dictionary<string, object> to) {
    using (var q = new OleDbCommand("SELECT TOP " + top + " System.ItemNameDisplay, System.ItemPathDisplay, System.ItemType FROM SystemIndex WHERE SCOPE='file:' AND " + where + " ORDER BY System.Search.Rank DESC, System.DateModified DESC", c)) { q.CommandTimeout = 6;
      using (var r = q.ExecuteReader()) while (r.Read()) { var p = r[1] as string; if (p != null && !to.ContainsKey(p)) to[p] = new { name = r[0] as string, path = p, folder = (r[2] as string) == "Directory", inside = inside }; } }
  }
  static object Find(string text) {
    var words = text.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries).Select(Word).Where(w => w.Length > 0).Take(8).ToArray(); var to = new Dictionary<string, object>(); if (words.Length == 0) return to.Values;
    using (var c = new OleDbConnection("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';")) { c.Open();
      Ask(c, string.Join(" AND ", words.Select(w => "(CONTAINS(System.FileName, '\"" + w + "*\"') OR System.FileName LIKE '%" + w.Replace("[", "[[]").Replace("%", "[%]").Replace("_", "[_]") + "%')")), 30, false, to);
      if (text.Length > 2) Ask(c, "CONTAINS(*, '" + string.Join(" AND ", words.Select(w => "\"" + w + "*\"")) + "')", 16, true, to); }
    return to.Values;
  }
  public static void Run() {
    var js = new System.Web.Script.Serialization.JavaScriptSerializer { MaxJsonLength = 20000000 }; var o = new StreamWriter(Console.OpenStandardOutput(), new System.Text.UTF8Encoding(false)); o.AutoFlush = true; var i = new StreamReader(Console.OpenStandardInput(), new System.Text.UTF8Encoding(false)); o.WriteLine("ready");
    string line; while ((line = i.ReadLine()) != null) {
      var a = line.Split('\t'); object r;
      try { r = new { id = int.Parse(a[0]), value = a[1] == "apps" ? Apps() : a[1] == "icon" ? Icon(a[2], a[3]) : a[1] == "find" ? Find(a[2]) : null }; } catch (Exception e) { while (e.InnerException != null) e = e.InnerException; r = new { id = int.Parse(a[0]), error = e.Message }; }
      o.WriteLine(js.Serialize(r));
    }
  }
}`;
const SCRIPT = () => `$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue';
Add-Type -TypeDefinition ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:NEXUS_HELP))) -ReferencedAssemblies System.Core,System.Data,System.Drawing,System.Web.Extensions,Microsoft.CSharp;
[NxFind]::Run()`;
const helper = make(CODE, SCRIPT, '-STA');

const DOCS = /uninstall|readme|release notes/i, FILES = /\.(chm|html?|txt|pdf|url|rtf|md)$|^https?:/i;
/** What Windows calls all of its programs, without the ones that already have a shortcut. */
const storeApps = (list, have) => { const seen = new Set(have.map((n) => n.toLowerCase())); return list.filter((a) => a.name && a.id && !DOCS.test(a.name) && !FILES.test(a.id) && !seen.has(a.name.toLowerCase()) && seen.add(a.name.toLowerCase())).map((a) => ({ name: a.name, path: 'shell:AppsFolder\\' + a.id, kind: 'app', source: 'programs', low: a.name.toLowerCase() })); };
const isShell = (t) => /^shell:AppsFolder\\[^"\r\n\t]+$/i.test(t);
/** The name a program of the Store has for Windows, out of the folder its file is in, such as Microsoft.WindowsNotepad_8wekyb3d8bbwe. */
const familyOf = (exe) => { const m = /\\WindowsApps\\([^\\_]+)_[^\\]*__([a-z0-9]+)\\/i.exec(exe); return m ? `${m[1]}_${m[2]}`.toLowerCase() : null; };
module.exports = { ask: helper.ask, stop: helper.stop, storeApps, isShell, familyOf, CODE };
