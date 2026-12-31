// The programs that were used last, in Nexus or outside of it, for Start.
const { basename, extname } = require('path').win32;
const { windowOf } = require('./match');
const low = (p) => String(p || '').replace(/\//g, '\\').toLowerCase();
// Parts of Windows, and programs that only run once, such as setups. Nobody wants to go back to those.
const NOT = /\\(applicationframehost|shellexperiencehost|startmenuexperiencehost|searchhost|searchapp|shellhost|textinputhost|lockapp|logonui|consent|credentialuibroker|pickerhost|openwith|rundll32|dllhost|werfault|msiexec|conhost|screenclippinghost|systemsettingsadminflows|update|updater|[^\\]*(setup|install|unins)[^\\]*)\.exe$|\\(temp|\$recycle\.bin)\\/i;
const NICE = { explorer: 'File Explorer', systemsettings: 'Windows Settings', taskmgr: 'Task Manager', cmd: 'Command Prompt', powershell: 'PowerShell', msedge: 'Microsoft Edge', winword: 'Word', excel: 'Excel', powerpnt: 'PowerPoint', mspaint: 'Paint' };
const counts = (exe, self = '') => !!exe && !NOT.test(low(exe)) && low(exe) !== low(self);
const nameOf = (exe) => { const s = basename(low(exe), '.exe'), own = basename(String(exe).replace(/\//g, '\\'), extname(exe)); return NICE[s] || own.charAt(0).toUpperCase() + own.slice(1); };

/** Puts a program at the top of the list. */
const noted = (list, exe, at = Date.now()) => [{ exe, at }, ...list.filter((u) => low(u.exe) !== low(exe))].slice(0, 40);

/**
 * The list for Start, newest first. `apps` are the icons in Nexus, `used` what was noted, `off` what was taken off the list and when,
 * `windows` what is open, `starts` follows a shortcut, `programs` are the installed ones as a map of file to { name, path }.
 */
function recentApps({ apps, used, off = {}, windows, starts, programs = new Map(), max = 12 }) {
  const out = new Map(), put = (key, x) => { const was = out.get(key); if (!was || was.at < x.at) out.set(key, { ...was, ...x, key }); }, how = new Map(apps.map((a) => [a, starts(a)]));
  for (const a of apps) if (a.last) put(a.id, { app: a, name: a.name, at: a.last });
  for (const u of used) {
    const a = apps.find((x) => windowOf(how.get(x), [u]));
    if (a) put(a.id, { app: a, exe: u.exe, name: a.name, at: u.at }); else { const p = programs.get(low(u.exe)); put(low(u.exe), { app: null, exe: u.exe, path: p?.path || u.exe, name: p?.name || nameOf(u.exe), at: u.at }); }
  }
  return [...out.values()].filter((x) => x.at > (off[x.key] || 0)).sort((a, b) => b.at - a.at).slice(0, max)
    .map((x) => ({ ...x, open: windowOf(x.app ? how.get(x.app) : { exe: x.exe }, windows)?.id || null }));
}
// Where game stores keep their games.
const GAMES = /\\(steamapps\\common|xboxgames|epic games(?!\\launcher)|gog games|gog galaxy\\games|riot games(?!\\riot client)|ubisoft game launcher\\games|ea games|origin games|battle\.net games|roblox\\versions)\\/i;
const WATCHES = /\\(chrome|msedge|brave|firefox|opera|vivaldi|vlc|mpc-hc(64)?|mpv|potplayer\w*|explorer|nexus)\.exe$/i; // these fill the screen with a film or a page, not a game
/** Whether the program in use is a game: `full` is whether it covers a whole screen, `chosen` the programs somebody said are games. */
const isGame = (exe, full, chosen = []) => chosen.some((c) => low(c) === low(exe)) || (!!exe && GAMES.test(low(exe))) || (full && !WATCHES.test(low(exe)));
module.exports = { isGame, recentApps, noted, counts, nameOf, low };
