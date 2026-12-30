// What the right end of the Windows taskbar does: sound, network, brightness and battery, and Windows's own panels.
const { spawn, execFile } = require('child_process');
const os = require('os'), path = require('path');
const win32 = require('./win32');

// ───────────────────────── sound, kept in a process of its own (sound.js)
let child = null, asked = new Map(), next = 0, falls = 0, rest;
function mixer() {
  if (child) return child;
  if (falls >= 3) throw new Error('The volume mixer keeps failing on this computer. The volume keys and the Windows mixer still work.');
  const c = child = require('electron').utilityProcess.fork(path.join(__dirname, 'sound.js'), [], { serviceName: 'Nexus sound', stdio: 'ignore' });
  c.on('message', (m) => { asked.get(m.id)?.(m); asked.delete(m.id); });
  c.on('exit', (code) => { if (child === c) child = null; if (code) falls++; for (const [k, done] of asked) if (done.of === c) { asked.delete(k); done({ error: 'Windows sound did not answer.' }); } });
  return c;
}
function sound(op, ...args) {
  if (!win32) return Promise.reject(new Error('This only works on Windows.'));
  return new Promise((ok, no) => {
    const c = mixer(), id = ++next, late = setTimeout(() => { asked.delete(id); no(new Error('Windows sound did not answer.')); if (child === c) c.kill(); }, 5000);
    const done = (m) => { clearTimeout(late); m.error ? no(new Error(m.error)) : ok(m.value); }; done.of = c;
    asked.set(id, done); c.postMessage({ id, op, args });
    clearTimeout(rest); rest = setTimeout(() => { child?.kill(); child = null; }, 90000); // no reason to stay around when nobody looks
  });
}

// ───────────────────────── network, Bluetooth and brightness, asked of Windows through its own PowerShell
const START = `$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8;`;
const RADIO = `Add-Type -AssemblyName System.Runtime.WindowsRuntime;
$as=([System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'})[0];
function Wait-For($op,$type){$t=$as.MakeGenericMethod($type).Invoke($null,@($op)); if(-not $t.Wait(5000)){throw 'late'}; $t.Result};
$null=[Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime];
$null=Wait-For ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]);
$radios=Wait-For ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]);`;
const ps = (script, env) => new Promise((ok, no) => execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', (START + script).replace(/\s*\n/g, ' ')], { windowsHide: true, timeout: 15000, env: { ...process.env, ...env } }, (e, out, err) => (e ? no(new Error(String(err || e.message).trim().split('\n')[0].slice(0, 200))) : ok(String(out).trim()))));

/** A quick look without asking Windows for anything slow: is there a connection, and by cable or through the air? */
function online() {
  const on = Object.entries(os.networkInterfaces()).filter(([n, a]) => !/^(vEthernet|VirtualBox|VMware|Loopback|Bluetooth)/i.test(n) && a.some((x) => !x.internal && x.family === 'IPv4' && !x.address.startsWith('169.254.')));
  return { on: on.length > 0, wifi: on.length > 0 && on.every(([n]) => /wi-?fi|wlan|wireless/i.test(n)) };
}
async function network() {
  if (!win32) throw new Error('This only works on Windows.');
  const [net, radios] = await Promise.allSettled([
    ps(`$null=[Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]; $p=[Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile(); if($p){@{name=$p.ProfileName;wifi=$p.IsWlanConnectionProfile;bars=[int]$p.GetSignalBars();internet=([int]$p.GetNetworkConnectivityLevel() -eq 3)}|ConvertTo-Json -Compress}`),
    ps(RADIO + `ConvertTo-Json -Compress @($radios|%{@{kind=[string]$_.Kind;on=([string]$_.State -eq 'On')}})`),
  ]);
  const read = (r) => { try { return JSON.parse(r.value); } catch { return null; } };
  return { ...online(), ...read(net), radios: (read(radios) || []).filter((r) => ['WiFi', 'Bluetooth'].includes(r.kind)) };
}
/** Whether there is Bluetooth, and whether it is on. Fails when Windows will not say. */
async function bluetooth() { const r = JSON.parse(await ps(RADIO + `ConvertTo-Json -Compress @($radios|?{[string]$_.Kind -eq 'Bluetooth'}|%{[string]$_.State})`) || '[]'); return { has: r.length > 0, on: r.includes('On') }; }
async function radio(kind, on) {
  if (!['WiFi', 'Bluetooth'].includes(kind)) throw new Error('Not allowed.');
  const r = await ps(RADIO + `$n=0; foreach($r in $radios){if([string]$r.Kind -eq '${kind}'){$s=Wait-For ($r.SetStateAsync('${on ? 'On' : 'Off'}')) ([Windows.Devices.Radios.RadioAccessStatus]); if([string]$s -eq 'Allowed'){$n++}}}; $n`);
  if (!+r) throw new Error('Windows did not allow that. You can change it in Windows settings.');
}
const brightness = async () => { const v = await ps(`(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness`).catch(() => ''); return v === '' || Number.isNaN(+v) ? null : +v; };
const setBrightness = (v) => ps(`Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{Timeout=[uint32]1;Brightness=[byte]${Math.max(0, Math.min(100, Math.round(+v) || 0))}} | Out-Null`);

// ───────────────────────── Windows's own panels: a shortcut Windows listens to, or an address it opens
const WIN = 0x5b, SHIFT = 0x10;
const PANELS = {
  start: [0x11, 0x1b], quick: [WIN, 0x41], notifications: [WIN, 0x4e], taskview: [WIN, 0x09], search: [WIN, 0x53], clipboard: [WIN, 0x56], snip: [WIN, SHIFT, 0x53], cast: [WIN, 0x4b], project: [WIN, 0x50], run: [WIN, 0x52], widgets: [WIN, 0x57], powermenu: [WIN, 0x58], tray: [WIN, 0x42],
  networks: 'ms-availablenetworks:', wifi: 'ms-settings:network-wifi', network: 'ms-settings:network-status', bluetooth: 'ms-settings:bluetooth', sound: 'ms-settings:sound', mixer: 'ms-settings:apps-volume', battery: 'ms-settings:powersleep', display: 'ms-settings:display', nightlight: 'ms-settings:nightlight', airplane: 'ms-settings:network-airplanemode', focus: 'ms-settings:quiethours', clock: 'ms-settings:dateandtime', updates: 'ms-settings:windowsupdate',
  eject: () => spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe'), ['shell32.dll,Control_RunDLL', 'hotplug.dll'], { detached: true, stdio: 'ignore' }).unref(),
};
const HIDDEN = `Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes; $a=[Windows.Automation.AutomationElement]; $c=[Windows.Automation.PropertyCondition];
$t=$a::RootElement.FindFirst('Children',(New-Object $c($a::ClassNameProperty,'Shell_TrayWnd')));
$b=$t.FindFirst('Descendants',(New-Object Windows.Automation.AndCondition((New-Object $c($a::ClassNameProperty,'SystemTray.NormalButton')),(New-Object $c($a::AutomationIdProperty,'SystemTrayIcon')))));
if($b){$p=$null; if($b.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$p)){$p.Invoke()}else{$b.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern).Toggle()}; 'open'}`;
async function panel(what) {
  const p = PANELS[what];
  if (typeof p === 'function') return p();
  if (typeof p === 'string') return require('electron').shell.openExternal(p);
  win32.chord(p);
  // Win+B brings the taskbar up, also when it slides away. The arrow itself is then pressed the way a screen reader would.
  if (what === 'tray' && (await ps(HIDDEN)) !== 'open') throw new Error('Windows has no hidden icons right now.');
}

/** The names of every font installed here. */
async function fonts() {
  const out = win32 ? await ps(`Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | % { $_.Name }`) : await new Promise((ok) => execFile('fc-list', [':', 'family'], (_e, o) => ok(String(o || '').replace(/,.*$/gm, ''))));
  return [...new Set(out.split(/\r?\n/).map((f) => f.trim()).filter((f) => f && !/^[@.]|["'\\;{}<>]/.test(f)))].sort((a, b) => a.localeCompare(b));
}

module.exports = { ps, fonts, sound, online, network, bluetooth, radio, brightness, setBrightness, panel, PANELS, stop: () => child?.kill() };
