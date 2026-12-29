// Which open window belongs to a program icon, so clicking it goes there instead of starting another one.
const { basename, dirname } = require('path').win32;
const low = (p) => String(p || '').replace(/\//g, '\\').toLowerCase(), stem = (p) => basename(low(p)).replace(/\.exe$/, '');
// Names many different programs share. For these only the very same file counts.
const COMMON = /^(launcher|update|updater|setup|install|start|run|app|game|main|client|java|javaw|python\w*|node|electron|cmd|powershell|pwsh|explorer|rundll32|mshta|wscript)$/;

/** What starts: { exe, args } of an icon, after following a Windows shortcut. Returns the window or undefined. The list is in order of last use. */
function windowOf({ exe, args = '' }, windows) {
  if (!/\.exe$/i.test(exe)) return;
  // A web app installed from a browser shares the browser's file, and a script shares its runner's.
  if (/--app(-id)?=/i.test(args) || (/^(java|javaw|python\w*|node|electron|cmd|powershell|pwsh|rundll32|mshta|wscript)$/.test(stem(exe)) && args.trim())) return;
  // Discord, Slack and others start through Update.exe, which names the real program.
  const real = /--processStart[= ]"?([^"\s]+)/i.exec(args)?.[1];
  const file = low(exe), dir = dirname(file) + '\\', name = stem(real || exe), open = windows.filter((w) => w.exe);
  if (real) return open.find((w) => stem(w.exe) === name && low(w.exe).startsWith(dir));
  return open.find((w) => low(w.exe) === file)
    || (!COMMON.test(name) && (open.find((w) => stem(w.exe) === name) || (name.length > 3 && open.find((w) => low(w.exe).startsWith(dir) && stem(w.exe).startsWith(name)))))
    || undefined;
}
module.exports = { windowOf };
