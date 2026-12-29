// Real mouse and keyboard input for the tests, below the level of the app.
const { execFileSync } = require('child_process');
const win = process.platform === 'win32';
const x = (...a) => execFileSync('xdotool', a).toString();
const ps = (body) => execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -Namespace T -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);'; [void][T.U]::SetProcessDPIAware(); $z=[UIntPtr]::Zero; ${body}`]).toString();
const VK = { Escape: 0x1b, Return: 0x0d, Alt: 0x12, Tab: 0x09, Super: 0x5b };
const keys = (codes) => ps(codes.map((k) => `[T.U]::keybd_event(${k},0,0,$z);`).join('') + 'Start-Sleep -Milliseconds 60;' + [...codes].reverse().map((k) => `[T.U]::keybd_event(${k},0,2,$z);`).join('') + 'Start-Sleep -Milliseconds 60');
module.exports = {
  move: (a, b) => (win ? ps(`[void][T.U]::SetCursorPos(${a},${b}); [T.U]::mouse_event(1,1,0,0,$z)`) : x('mousemove', String(a), String(b))),
  nudge: (a, b) => (win ? ps(`[T.U]::mouse_event(1,${a},${b},0,$z)`) : x('mousemove_relative', '--', String(a), String(b))),
  key: (...names) => (win ? keys(names.map((n) => VK[n])) : x('key', names.join('+'))),
  type: (digits) => (win ? ps([...digits].map((d) => `[T.U]::keybd_event(${d.charCodeAt(0)},0,0,$z);[T.U]::keybd_event(${d.charCodeAt(0)},0,2,$z);Start-Sleep -Milliseconds 40;`).join('')) : x('type', digits)),
};
