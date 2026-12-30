// Sending files over Bluetooth, with the window Windows has for it. The files are handed over the way "Send to" in
// Explorer does it, which opens that window at "Select where to send your files". Nothing is sent until a device is chosen there.
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');

const SCRIPT = `$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface NxItem { [PreserveSig] int BindToHandler(IntPtr c, ref Guid h, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[ComImport, Guid("b63ea76d-1f85-456f-a19c-48159efa858b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface NxItems { [PreserveSig] int BindToHandler(IntPtr c, ref Guid h, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[ComImport, Guid("00000122-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface NxDrop { [PreserveSig] int DragEnter([MarshalAs(UnmanagedType.IUnknown)] object d, uint k, long pt, ref uint e); [PreserveSig] int DragOver(uint k, long pt, ref uint e); [PreserveSig] int DragLeave(); [PreserveSig] int Drop([MarshalAs(UnmanagedType.IUnknown)] object d, uint k, long pt, ref uint e); }
public static class NxSend {
 [DllImport("shell32.dll", CharSet=CharSet.Unicode, PreserveSig=false)] static extern void SHCreateItemFromParsingName(string p, IntPtr c, ref Guid iid, out NxItem i);
 [DllImport("shell32.dll", CharSet=CharSet.Unicode, PreserveSig=false)] static extern void SHParseDisplayName(string p, IntPtr c, out IntPtr id, uint a, out uint b);
 [DllImport("shell32.dll", PreserveSig=false)] static extern void SHCreateShellItemArrayFromIDLists(uint n, IntPtr[] ids, out NxItems a);
 public static object Data; public static int Go(string link, string[] files) {
  Guid item=new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), ui=new Guid("3981e225-f559-11d3-8e3a-00c04f6837d5"), data=new Guid("b8c0bd9f-ed24-455c-83e6-d5390c4fe8c4"), drop=new Guid("00000122-0000-0000-C000-000000000046"), idata=new Guid("0000010e-0000-0000-C000-000000000046");
  NxItem l; SHCreateItemFromParsingName(link, IntPtr.Zero, ref item, out l); object t; Marshal.ThrowExceptionForHR(l.BindToHandler(IntPtr.Zero, ref ui, ref drop, out t));
  IntPtr[] ids=new IntPtr[files.Length]; for(int i=0;i<files.Length;i++){ uint b; SHParseDisplayName(files[i], IntPtr.Zero, out ids[i], 0, out b); }
  NxItems a; SHCreateShellItemArrayFromIDLists((uint)ids.Length, ids, out a); foreach(IntPtr p in ids) Marshal.FreeCoTaskMem(p);
  Marshal.ThrowExceptionForHR(a.BindToHandler(IntPtr.Zero, ref data, ref idata, out Data));
  uint e=5; Marshal.ThrowExceptionForHR(((NxDrop)t).DragEnter(Data,1,0,ref e)); if(e==0) return 0; Marshal.ThrowExceptionForHR(((NxDrop)t).Drop(Data,1,0,ref e)); return 1; } }
'@
$link=Join-Path ([Environment]::GetFolderPath('SendTo')) 'Bluetooth File Transfer.LNK'
if(-not (Test-Path -LiteralPath $link)){ 'missing'; exit }
$was=@(Get-Process fsquirt -ErrorAction SilentlyContinue | % { $_.Id })
if([NxSend]::Go($link, [string[]](ConvertFrom-Json $env:NEXUS_SEND)) -ne 1){ 'refused'; exit }
$p=$null; for($i=0;$i -lt 40 -and -not $p;$i++){ Start-Sleep -Milliseconds 150; $p=Get-Process fsquirt -ErrorAction SilentlyContinue | ? { $was -notcontains $_.Id } | select -First 1 }
'opened'
if($p){ $p.WaitForExit() }`;

/** Resolves once the window is open. `after` runs when it is closed again. */
exports.send = (files, after = () => {}) => new Promise((ok, no) => {
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const c = spawn(exe, ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], { windowsHide: true, env: { ...process.env, NEXUS_SEND: JSON.stringify(files) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '', done = false;
  const settle = (e) => { if (done) return; done = true; clearTimeout(late); e ? no(e) : ok(); };
  const late = setTimeout(() => { settle(new Error('Windows did not open its Bluetooth window.')); c.kill(); }, 30000);
  c.stdout.on('data', (d) => {
    out += d;
    if (/opened/.test(out)) settle(); else if (/missing/.test(out)) settle(new Error('The Bluetooth window of Windows is missing on this computer.')); else if (/refused/.test(out)) settle(new Error('Windows cannot send these over Bluetooth.'));
  });
  c.stderr.on('data', (d) => { err += d; });
  c.on('error', settle); c.on('close', () => { settle(new Error(/<S S="Error">([^<_]+)/.exec(err)?.[1]?.trim() || 'Windows did not open its Bluetooth window.')); after(); });
});
