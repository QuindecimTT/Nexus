const { app, BrowserWindow, ipcMain, protocol, net, shell, dialog, screen, globalShortcut, powerMonitor, Tray, Menu, nativeImage, desktopCapturer, session } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { Readable } = require('stream');
const { Store, DEFAULTS, mergeSettings, mergeTabs } = require('./store');
const web = require('./web');
const { Library, kindOf, extOf, safeName, uniquePath, docHtml } = require('./library');
const { SearchIndex } = require('./search');
const { windowOf } = require('./match'), winsearch = require('./winsearch'), { isShell } = winsearch;
const { alive, diary } = require('./alive');
const { Updater, openSetup, PAGE } = require('./updates');
const win32 = require('./win32');
const bar = require('./taskbar');
const pictures = require('./pictures');
const icons = require('./icons');
let more; // the panels, spaces and the rest of 2.0, see more.js

const TEST = !app.isPackaged && process.env.NEXUS_TEST_DIR;
if (TEST) global.nexusTest = { win32, sidebar: () => showSidebar() };
app.setPath('userData', TEST ? path.join(TEST, 'data') : path.join(app.getPath('appData'), 'Nexus Dashboard'));
app.setAppUserModelId('com.nexus.dashboard');
const DIST = path.join(__dirname, '..', 'dist');
const ICON = path.join(DIST, 'icon.png');

// Windows tells Chromium when a window cannot be seen, and it then stops drawing. After the monitor slept that sometimes
// stayed so, which left the dashboard black. Nexus rests its moving background by itself instead.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(start);

protocol.registerSchemesAsPrivileged([{ scheme: 'nexus', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);

let tabNow = 'home', onFlushed = null, updater, reallyQuit = false;
const quitNexus = () => { reallyQuit = true; if (mainWin && !mainWin.isDestroyed()) mainWin.close(); else app.quit(); };

// Without this, Electron opens an error window for every mistake, and a repeating timer opens one after another.
const told = new Set();
process.on('uncaughtException', (e) => {
  console.error(e);
  if (quitting) { try { if (store?.timer) store.flush(); } catch {} return app.exit(); } // nothing may hold up closing, least of all an update
  if (told.has(e.message)) return;
  told.add(e.message);
  if (!TEST) dialog.showErrorBox('Something went wrong in Nexus', String(e.stack || e));
});
let store, lib, tray, mainWin, barWin, quitting = false;
const index = new SearchIndex();
const dataDir = (...p) => path.join(app.getPath('userData'), ...p);
const id = () => crypto.randomBytes(6).toString('hex');

// ───────────────────────── start-up

async function start() {
  store = new Store(dataDir('nexus.json'));
  fs.mkdirSync(dataDir('icons'), { recursive: true });
  fs.mkdirSync(dataDir('thumbs'), { recursive: true });
  const place = store.data.library || usualLibrary();
  if (fs.existsSync(place)) galleryToPictures(place, store.data);
  try { lib = new Library(place); } catch { libraryLost = place; lib = new Library(usualLibrary()); } // its drive is not connected right now
  lib.synced = store.data.synced;
  lib.links = store.data.links;
  lib.discard = (p) => shell.trashItem(p);
  if (!store.data.settings.searchFolders) {
    const dirs = TEST ? [] : ['desktop', 'documents', 'downloads', 'pictures'].map((d) => { try { return app.getPath(d); } catch { return null; } });
    store.data.settings.searchFolders = [...new Set(dirs.filter(Boolean))];
  }
  store.onChange = () => broadcast('state', store.view());

  // Requests of one session share a single connection to GitHub, however many there are. So each piece of a download gets a session of its own.
  const fake = TEST && process.env.NEXUS_TEST_UPDATES; // a pretend GitHub, for the tests only
  updater = new Updater({ version: app.getVersion(), dir: dataDir('update'), fetch: (u, o, lane) => (lane ? session.fromPartition('update-' + lane) : net).fetch(u, o), onChange: (s) => broadcast('update', s), ...(fake && { api: fake, downloads: fake }) });

  protocol.handle('nexus', serve);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['pointerLock', 'keyboardLock', 'fullscreen', 'clipboard-sanitized-write'].includes(perm)));
  Menu.setApplicationMenu(null);

  const hidden = process.argv.includes('--sidebar') || (store.data.settings.startIn === 'sidebar' && !process.argv.includes('--dashboard'));
  loginItem();
  createMain(!hidden);
  createSidebar();
  more.start();
  watchOver();
  if (hidden) showSidebar(); else if (always()) barWin.webContents.once('did-finish-load', () => { if (!barWin.isVisible()) leave(); });
  createTray();

  registerKeys();
  taskbar();
  colorIcons();
  if (store.data.version < 3) betterIcons().finally(() => store.update((d) => { d.version = 3; }));
  watchDesktop();
  setInterval(freezeWhenIdle, 15000);
  setInterval(behind, 700);
  if (store.data.settings.updateOnStart && !TEST) setTimeout(() => updater.check(), 8000);

  watchLibrary();
  reindex();
  setInterval(reindex, 10 * 60 * 1000);
  screen.on('display-metrics-changed', () => { placeSidebar(); if (full && !mainWin.isDestroyed() && mainWin.isVisible()) setFull(true); });
  screen.on('display-removed', placeSidebar);
}

const usualLibrary = () => (TEST ? path.join(TEST, 'library') : path.join(app.getPath('home'), 'Nexus Library'));
let libraryLost = '';

/** Before 1.3 the Pictures folder was called Gallery. Renames it once, along with everything that pointed at it. */
function galleryToPictures(root, d) {
  const from = path.join(root, 'Gallery'), to = path.join(root, 'Pictures');
  if (fs.existsSync(from) && !fs.existsSync(to)) { try { fs.renameSync(from, to); } catch { return; } }
  if (fs.existsSync(from)) return; // both exist, so this Gallery is a folder of the person's own
  pointAtPictures(d, from, to);
}
function pointAtPictures(d, from, to) {
  const rel = (r) => (typeof r === 'string' ? r.replace(/^Gallery(?=\/|$)/, 'Pictures') : r), abs = (p) => (p === from || p?.startsWith(from + path.sep) ? to + p.slice(from.length) : p);
  d.pins = d.pins.map(rel);
  d.recents = (d.recents || []).map((r) => (r.rel ? { ...r, rel: rel(r.rel) } : r));
  for (const t of [...d.tabs, ...d.apps]) t.target = abs(t.target);
}

/** Tells Windows whether to start Nexus, and that it should then open as the sidebar. */
function loginItem() {
  const s = store.data.settings, item = { openAtLogin: s.launchAtLogin, args: [s.bootAs === 'sidebar' ? '--sidebar' : '--dashboard'] };
  if (TEST) global.nexusTest.login = item;
  else if (app.isPackaged && process.platform === 'win32') app.setLoginItemSettings(item);
}

/** Lets the Windows taskbar slide away while Nexus takes its place, and puts it back as it was afterwards. */
function taskbar(leaving) {
  if (!win32) return;
  const want = store.data.settings.hideTaskbar && !leaving, was = store.data.taskbarWas;
  try {
    if (want) { const now = win32.taskbar(); if (was === null) store.update((d) => { d.taskbarWas = now; }); if (!(now & 1)) win32.taskbar(now | 1); }
    else if (was !== null) { win32.taskbar(was); store.update((d) => { d.taskbarWas = null; }); }
  } catch (e) { console.error('The taskbar did not listen', e.message); }
}

const KEY_ACTIONS = {
  toggle: () => (mainWin.isVisible() && mainWin.isFocused() && !handed ? showSidebar() : showMain()),
  freeze: () => requestFreeze(),
  launcher: () => more.toggle('launcher'), clips: () => more.toggle('clips'), switcher: () => more.toggle('switcher'), space: () => api.nextSpace(1),
};
/** Returns the shortcuts Windows refused because another program has them. */
function registerKeys() {
  globalShortcut.unregisterAll();
  const failed = [];
  if (more?.resting()) return failed; // a game has every key to itself
  for (const [name, fn] of Object.entries(KEY_ACTIONS)) {
    const accel = store.data.settings.keys[name];
    if (!accel) continue;
    let ok = false;
    try { ok = globalShortcut.register(accel, () => { if (!freeze.on) fn(); }); } catch {}
    if (!ok) failed.push(name);
  }
  return failed;
}

function freezeWhenIdle() {
  const min = store.data.settings.freezeIdle;
  if (min && store.data.pin && !freeze.on && powerMonitor.getSystemIdleTime() >= min * 60) requestFreeze();
}

app.on('second-instance', () => { if (!freeze.on && mainWin && !mainWin.isDestroyed()) showMain(); });
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { more?.stop(); winsearch.stop(); bar.stop(); pictures.stop(); globalShortcut.unregisterAll(); if (store) taskbar(true); if (store?.timer) store.flush(); });
app.on('before-quit', (e) => { if (freeze.on && !freeze.sessionEnding) e.preventDefault(); else quitting = true; });

const webPreferences = { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false };

function guard(win) {
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}
const page = (view) => `nexus://app/index.html?view=${view}`;
const broadcast = (name, payload) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('nexus:event', name, payload); };
const send = (win, name, payload) => { if (win && !win.isDestroyed()) win.webContents.send('nexus:event', name, payload); };

function createMain(show) {
  const { workArea } = screen.getPrimaryDisplay();
  const w = Math.min(1440, workArea.width - 80), h = Math.min(900, workArea.height - 80);
  const me = mainWin = new BrowserWindow({
    width: w, height: h, minWidth: 980, minHeight: 620, center: true, frame: false, show: false,
    backgroundColor: '#07090d', icon: ICON, title: 'Nexus', webPreferences,
  });
  guard(mainWin);
  mainWin.loadURL(page('main'));
  if (show !== null) mainWin.once('ready-to-show', () => { setFull(true); if (show) mainWin.show(); });
  mainWin.webContents.on('render-process-gone', (_e, d) => { if (me === mainWin && !quitting && d.reason !== 'clean-exit') health.rebuild('dashboard', d.reason); });
  let flushed = false;
  mainWin.webContents.on('did-finish-load', () => mainWin.webContents.setZoomFactor(store.data.settings.textSize));
  mainWin.on('close', (e) => {
    if (freeze.on && !freeze.sessionEnding) return e.preventDefault();
    const how = store.data.settings.onClose;
    if (how !== 'quit' && !quitting && !reallyQuit) { e.preventDefault(); return how === 'sidebar' ? showSidebar() : hideMain(); }
    if (flushed || (tidy && !mainWin.isVisible()) || mainWin.webContents.isCrashed()) return;
    // Let the editor save its last words before the window goes away.
    e.preventDefault();
    const done = () => { if (!flushed) { flushed = true; mainWin.close(); } };
    onFlushed = done;
    send(mainWin, 'flush');
    setTimeout(done, 2500);
  });
  mainWin.on('focus', () => { if (!given()) used(); });
  mainWin.on('blur', () => { handed = false; });
  // Once Windows has given it the keyboard, a click or a letter is what shows that it is really being used.
  mainWin.webContents.on('input-event', (_e, i) => { if (!handed || !['mouseDown', 'char', 'touchStart', 'gestureTap'].includes(i.type)) return; handed = false; if (!raised && store.data.settings.clickRaises) { raised = true; win32?.raise(mainWin); } if (desktop() && barWin?.isVisible()) leave(); });
  const used = () => {
    // A click on the part that shows between other windows leaves them where they are, like the Windows desktop does.
    // Switching to Nexus, with Alt+Tab or its taskbar button, brings it in front.
    if (desktop() && !raised) { if (win32?.pressedOn(mainWin) && !store.data.settings.clickRaises) win32.bottom(mainWin); else raised = true; }
    if (desktop() && barWin?.isVisible()) leave();
  };
  mainWin.on('blur', () => setTimeout(behind, 120));
  mainWin.on('closed', () => { if (me !== mainWin) return; quitting = true; app.quit(); });
}

// ───────────────────────── a window that stays black is noticed and repaired
let health;
/** Taken off the screen and put back, which makes Windows and Chromium start drawing it anew. */
function wakeMain() {
  const front = raised && inUse(mainWin);
  mainWin.hide();
  if (front) { mainWin.show(); mainWin.focus(); win32?.raise(mainWin); } else { mainWin.showInactive(); if (desktop() && !raised) win32?.bottom(mainWin); }
  mainWin.webContents.invalidate();
}
/** A new window in the same place. What was being typed is saved first, if the old one still listens. */
async function rebuildMain() {
  const old = mainWin;
  if (quitting || old.isDestroyed()) return;
  if (!old.webContents.isCrashed()) await new Promise((ok) => { const done = () => { if (onFlushed === done) onFlushed = null; ok(); }; onFlushed = done; send(old, 'flush'); setTimeout(done, 1500); });
  if (quitting || old.isDestroyed() || mainWin !== old) return;
  const at = old.getBounds(), front = raised && inUse(old), was = full;
  createMain(null);
  const me = mainWin;
  if (was) { me.setResizable(false); me.setMovable(false); }
  me.setBounds(at);
  await Promise.race([new Promise((ok) => me.webContents.once('did-finish-load', ok)), new Promise((ok) => setTimeout(ok, 6000))]);
  if (quitting || me.isDestroyed()) return;
  send(me, 'window', { full });
  if (!old.isDestroyed() && old.isVisible()) {
    if (front && !freeze.on) { me.show(); me.focus(); win32?.raise(me); } else { me.showInactive(); if (desktop()) win32?.bottom(me); }
  }
  if (!old.isDestroyed()) old.destroy();
}
async function rebuildBar() {
  if (barGone() || quitting) return;
  const seen = barWin.isVisible();
  barWin.destroy(); createSidebar();
  if (seen) barWin.webContents.once('did-finish-load', () => { if (!freeze.on) showSidebar(true); });
}
function watchOver() {
  const write = diary(dataDir('display.log')), log = (t) => { write(t); if (TEST) (global.nexusTest.display ||= []).push(t); };
  if (TEST) Object.assign(global.nexusTest, { freeze, redraw, main: () => mainWin, bar: () => barWin, shaken: (t) => health.shaken(t, 100) });
  health = alive({ log, parts: [
    { name: 'dashboard', win: () => (freeze.on ? null : mainWin), look: true, wake: wakeMain, rebuild: rebuildMain },
    { name: 'sidebar', win: () => barWin, rebuild: rebuildBar },
    { name: 'freeze', win: () => (freeze.on ? freeze.wins.find((w) => w.__primary) : null), rebuild: recover },
  ] });
}
/** From the tray, for when something still looks wrong. */
function redraw() { health.rebuild('dashboard', 'asked for'); health.rebuild('sidebar', 'asked for'); more.renew(); }

// Used as the desktop, the dashboard stays behind every other window, and the sidebar appears while something else is in use.
let raised = false, dialogs = 0;
// When a program is closed or minimized, Windows gives the keyboard to the next window, which can be the dashboard. Nobody chose it,
// so the sidebar stays. `last` is the window that was in use before, and `chosen` is when Nexus was last opened on purpose.
let handed = false, last = '', chosen = 0;
function given() {
  handed = !!(win32 && desktop() && !freeze.on && !barGone() && barWin.isVisible() && last && Date.now() - chosen > 700 && win32.gone(last));
  if (handed && !raised) win32.bottom(mainWin);
  return handed;
}
const desktop = () => store.data.settings.desktopMode;
const inUse = (w) => (win32 ? win32.inFront(w) : BrowserWindow.getFocusedWindow() === w);
function behind() {
  if (!desktop() || freeze.on || dialogs || more.visible() || quitting || mainWin.isDestroyed() || barGone() || !mainWin.isVisible() || mainWin.isMinimized()) return;
  if (inUse(mainWin)) { if (barWin.isVisible() ? !handed : always()) leave(); return; }
  // Nexus in front stays there while something on another screen, or a panel such as Start, is in use.
  const beside = win32 ? win32.inUseBeside(mainWin) : 'here';
  if (raised && beside === 'ours') return;
  if (raised && beside !== 'here') { if (beside === 'elsewhere' && !barWin.isVisible() && barDisplay().id !== screen.getDisplayMatching(mainWin.getBounds()).id) showSidebar(true); return; }
  if (barWin.isVisible() && !raised) return;
  raised = false;
  win32?.bottom(mainWin);
  showSidebar();
}

// Windows shrinks a native fullscreen window by a pixel whenever it loses focus, which made the
// dashboard jump when the Windows key was pressed. Covering the screen as a plain window does not.
let full = false, windowed = null;
function setFull(on) {
  if (on) {
    if (!full) windowed = mainWin.getBounds();
    const at = screen.getDisplayMatching(mainWin.getBounds()), bounds = desktop() ? at.workArea : at.bounds;
    full = true;
    mainWin.setResizable(false);
    mainWin.setMovable(false);
    mainWin.setBounds(bounds);
  } else {
    full = false;
    mainWin.setResizable(true);
    mainWin.setMovable(true);
    if (windowed) mainWin.setBounds(windowed);
  }
  send(mainWin, 'window', { full });
}

/**
 * Everything typed is saved before the dashboard is hidden, because a hidden page can fall asleep until it is shown again.
 * `tidy` says that worked, so quitting from the sidebar has nothing left to wait for.
 */
let tidy = false, hiding = null;
function hideMain() {
  if (hiding || !mainWin.isVisible()) return;
  const me = hiding = {}; tidy = false;
  const go = () => { if (hiding !== me) return; hiding = null; if (onFlushed === saved) onFlushed = null; if (!mainWin.isDestroyed()) mainWin.hide(); };
  const saved = () => { if (hiding === me) tidy = true; go(); };
  onFlushed = saved;
  send(mainWin, 'flush');
  setTimeout(go, 600);
}

function showMain(route) {
  more.hide(false);
  hiding = null; tidy = false; chosen = Date.now(); handed = false;
  if (full) setFull(true); // the screen may have changed size since
  raised = true;
  mainWin.show();
  mainWin.focus();
  win32?.raise(mainWin);
  leave(); // only now: hiding the window in use first would hand the keyboard to some other program
  if (route) send(mainWin, 'route', route);
  send(mainWin, 'shown');
  setTimeout(() => health?.check('dashboard'), 500);
}

// ───────────────────────── sidebar
// A transparent strip at the screen edge. It is wider than the visible bar, and only
// the part covered by the bar takes the mouse, so whatever is behind stays usable.

const BAR = { slim: 76, wide: 256, margin: 12, win: 300 };
const ORB = { size: 140, r: 36 }; // the window leaves room around the circle for its glow
let barPoll, barHover = false, barPinned = false, barHold = false, barDrag = null, restAt = 0;
const orbOn = () => store.data.settings.sidebarOrb;

function createSidebar() {
  barWin = new BrowserWindow({
    width: BAR.win, height: 600, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, show: false,
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
    alwaysOnTop: true, thickFrame: false, roundedCorners: false, icon: ICON, title: 'Nexus sidebar', webPreferences,
  });
  guard(barWin);
  barWin.loadURL(page('sidebar'));
  const me = barWin;
  barWin.webContents.on('render-process-gone', (_e, d) => { if (TEST) (global.nexusTest.display ||= []).push(`sidebar page ended: ${d.reason}`); if (me !== barWin || quitting || me.isDestroyed()) return; if (d.reason !== 'clean-exit') health.rebuild('sidebar', d.reason); else setTimeout(() => health.check('sidebar'), 500); });
  barWin.on('close', (e) => { if (!quitting) { e.preventDefault(); if (!freeze.on) quitNexus(); } });
  barWin.on('show', () => { clearInterval(barPoll); barPoll = setInterval(pollBar, 60); });
  barWin.on('hide', () => { clearInterval(barPoll); barHover = false; dropBar(); send(barWin, 'hover', false); });
  // Closing does not count as hiding, so what follows the mouse is stopped here too.
  barWin.on('closed', () => { clearInterval(barPoll); clearInterval(barDrag?.timer); barDrag = null; });
}
const barGone = () => !barWin || barWin.isDestroyed();

function placeSidebar() {
  if (barGone()) return;
  const a = barDisplay().workArea;
  const { sidebarSide, sidebarOffset } = store.data.settings, off = Math.max(0, Math.min(sidebarOffset, a.width - BAR.win));
  if (orbOn()) {
    // The first time, the circle appears where the emblem of the sidebar was. After that it stays where it was put.
    const p = store.data.orb || { x: sidebarSide === 'right' ? a.x + a.width - off - 50 : a.x + off + 50, y: a.y + 60 }, d = screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) }).workArea;
    const fit = (v, from, len) => Math.round(Math.max(from + ORB.r, Math.min(from + len - ORB.r, v)) - ORB.size / 2);
    barWin.setBounds({ x: fit(p.x, d.x, d.width), y: fit(p.y, d.y, d.height), width: ORB.size, height: ORB.size });
  } else barWin.setBounds({ x: sidebarSide === 'right' ? a.x + a.width - BAR.win - off : a.x + off, y: a.y, width: BAR.win, height: a.height });
  tellRoom();
  raiseSidebar();
}

const barDisplay = () => screen.getAllDisplays().find((d) => String(d.id) === String(store.data.settings.sidebarDisplay)) || screen.getPrimaryDisplay();
/** Where the circle was last time only counts on the screen the sidebar is on now, or it would seem to disappear. */
const strayOrb = () => { const p = store.data.orb; return !!p && screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) }).id !== barDisplay().id; };
/** Switch between the sidebar and the small circle. `at` is where the circle should appear; without it, it goes back to its last place. */
let shrunkAt = 0;
function setOrb(on, at) {
  if (on === orbOn()) return;
  if (on) { shrunkAt = Date.now(); if (at || strayOrb()) store.data.orb = at || null; }
  dropBar(); barPinned = barHold = false; pollBar.applied = false; restAt = 0;
  const patch = { sidebarOrb: on };
  if (!on && store.data.orb) {
    // The sidebar opens at the side of the screen where the circle is, unless it already lives there.
    const { x, y } = store.data.orb, d = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }), side = x > d.workArea.x + d.workArea.width / 2 ? 'right' : 'left', at = displayName(d), s = store.data.settings;
    if (side !== s.sidebarSide || at !== s.sidebarDisplay) Object.assign(patch, { sidebarSide: side, sidebarDisplay: at, sidebarOffset: 0 });
  }
  store.update((d) => { Object.assign(d.settings, patch); });
  placeSidebar();
}
const displayName = (d) => (d.id === screen.getPrimaryDisplay().id ? 'primary' : String(d.id));

/** Let the sidebar or the circle follow the mouse until it is let go. dx, dy is the pressed spot inside its window, which stays under the mouse. */
function dragBar(dx, dy) {
  if (barDrag || freeze.on || !barWin.isVisible()) return;
  barDrag = { dx, dy, wide: barPinned || (barHover && store.data.settings.sidebarHover) };
  barDrag.follow = () => {
    const p = screen.getCursorScreenPoint(), a = screen.getDisplayNearestPoint(p).workArea, x = Math.round(p.x - dx), y = Math.round(p.y - dy);
    barWin.setBounds(orbOn() ? { x, y, width: ORB.size, height: ORB.size } : { x, y: a.y, width: BAR.win, height: a.height });
  };
  barDrag.timer = setInterval(barDrag.follow, 12);
}
function dropBar() {
  if (!barDrag) return;
  clearInterval(barDrag.timer); barDrag.follow();
  const { wide } = barDrag, b = barWin.getBounds(); barDrag = null; pollBar.applied = false;
  if (orbOn()) store.update((d) => { d.orb = { x: b.x + ORB.size / 2, y: b.y + ORB.size / 2 }; });
  else {
    const width = wide ? BAR.wide : BAR.slim, left = store.data.settings.sidebarSide === 'right' ? b.x + BAR.win - BAR.margin - width : b.x + BAR.margin;
    const d = screen.getDisplayNearestPoint({ x: Math.round(left + width / 2), y: Math.round(b.y + b.height / 2) }), a = d.workArea, side = left + width / 2 > a.x + a.width / 2 ? 'right' : 'left';
    const off = Math.round(side === 'left' ? left - BAR.margin - a.x : a.x + a.width - BAR.margin - width - left);
    store.update((s) => { Object.assign(s.settings, { sidebarSide: side, sidebarDisplay: displayName(d), sidebarOffset: off < 40 ? 0 : off }); }); // near the edge it settles against it
  }
  placeSidebar();
}

/** Keep the bar above whatever else is open, including windows that are themselves always on top. */
function raiseSidebar() {
  if (freeze.on || barGone()) return; // the freeze screen has to stay above it
  const top = store.data.settings.sidebarOnTop;
  if (barWin.isAlwaysOnTop() !== top) barWin.setAlwaysOnTop(top, 'screen-saver');
  if (top && barWin.isVisible()) { if (win32) win32.topmost(barWin); else barWin.moveTop(); }
}

function pollBar() {
  if (freeze.on || barGone()) return;
  // Straight away when something else comes in front, and now and then for windows that put themselves on top.
  const now = win32 && !win32.inFront(mainWin) ? win32.frontId() : last, moved = now !== '0' && now !== last;
  if (now !== '0') { last = now; pollBar.none = 0; } else if (++pollBar.none > 10) last = '';
  if (moved || ++pollBar.n % 5 === 0) raiseSidebar();
  if (barDrag) return;
  const c = screen.getCursorScreenPoint(), b = barWin.getBounds(), orb = orbOn();
  const w = ((barHover && store.data.settings.sidebarHover) || barPinned ? BAR.wide : BAR.slim) + BAR.margin;
  const x = store.data.settings.sidebarSide === 'right' ? b.x + b.width - c.x : c.x - b.x;
  const over = orb ? Math.hypot(c.x - b.x - ORB.size / 2, c.y - b.y - ORB.size / 2) <= ORB.r : (x >= 0 && x <= w && c.y >= b.y && c.y <= b.y + b.height) || barHold;
  if (store.data.settings.sidebarAutoOrb && !orb) {
    // Once the mouse has been and gone, or never came, it becomes the circle again.
    if (over || barPinned) restAt = Date.now() + 1200; else if (!restAt) restAt = Date.now() + 5000; else if (Date.now() > restAt) return setOrb(true);
  }
  if (over === barHover && pollBar.applied) return;
  pollBar.applied = true;
  barHover = over;
  barWin.setIgnoreMouseEvents(!(over || false));
  send(barWin, 'hover', over);
}

pollBar.n = pollBar.none = 0;

const always = () => store.data.settings.sidebarAlways;
/** The dashboard is in use, so the sidebar goes, unless it was asked to stay always. */
function leave() {
  if (barGone() || freeze.on) return;
  if (!always()) { if (barWin.isVisible()) barWin.hide(); return tellRoom(); }
  if (!barWin.isVisible()) { restAt = 0; pollBar.applied = false; placeSidebar(); barWin.showInactive(); send(barWin, 'shown'); }
  placeSidebar();
}
/** The side of the dashboard where the sidebar always stands, so that nothing ends up behind it. */
const barRoom = () => (always() && !orbOn() && !store.data.settings.sidebarOffset && barDisplay().id === screen.getDisplayMatching(mainWin.getBounds()).id ? store.data.settings.sidebarSide : '');
const tellRoom = () => { if (!quitting && !mainWin.isDestroyed()) send(mainWin, 'room', barRoom()); };

function showSidebar(only) {
  if (freeze.on) return;
  restAt = 0;
  placeSidebar();
  pollBar.applied = false;
  barWin.showInactive();
  placeSidebar();
  send(barWin, 'shown');
  if (only === true) return; // beside a dashboard that stays in front, on another screen
  if (!desktop()) hideMain(); else { raised = false; win32?.bottom(mainWin); }
}

// ───────────────────────── tray

function createTray() {
  try {
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  } catch { return; }
  tray.setToolTip('Nexus');
  const unless = (fn) => () => { if (!freeze.on) fn(); };
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open dashboard', click: unless(() => showMain()) },
    { label: 'Shrink to sidebar', click: unless(showSidebar) },
    { label: 'Shrink to a circle', click: unless(() => { setOrb(true); showSidebar(); }) },
    { label: 'Freeze screen', click: unless(requestFreeze) },
    { label: 'Redraw Nexus', click: unless(redraw) },
    { type: 'separator' },
    { label: 'Quit Nexus', click: unless(quitNexus) },
  ]));
  tray.on('click', unless(() => showMain()));
}

// ───────────────────────── freeze
// Lives only in this object. Closing or restarting Nexus always starts unfrozen.

const freeze = { on: false, wins: [], old: [], fails: 0, until: 0, sessionEnding: false };
const FREEZE_KEYS = ['Escape', 'Alt+Tab', 'Alt+Shift+Tab', 'Alt+F4', 'Alt+Escape', 'Alt+Space', 'Control+Escape', 'Control+Shift+Escape',
  'Super+D', 'Super+E', 'Super+M', 'Super+R', 'Super+S', 'Super+Tab', 'Super+X', 'Super+I', 'F11', 'PrintScreen'];

const hashPin = (pin, salt) => crypto.scryptSync(pin, salt, 32).toString('hex');
const pinOk = (pin) => {
  const p = store.data.pin;
  return !!p && crypto.timingSafeEqual(Buffer.from(hashPin(String(pin), p.salt), 'hex'), Buffer.from(p.hash, 'hex'));
};

function requestFreeze() {
  if (!store.data.pin) return showMain({ page: 'settings', ask: 'pin' });
  startFreeze().catch((e) => { console.error(e); endFreeze(); });
}

async function startFreeze() {
  if (freeze.on) return;
  freeze.on = true; freeze.since = Date.now(); freeze.typed = ''; freeze.queue = null;
  freeze.heard = []; freeze.fails = 0; freeze.until = 0; freeze.guesses = 0;
  freeze.back = barWin.isVisible() ? 'bar' : 'main';
  freeze.shots = {};
  if (store.data.settings.freezeStyle === 'desktop') {
    try {
      for (const d of screen.getAllDisplays()) {
        const size = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
        const src = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
        const s = src.find((x) => String(x.display_id) === String(d.id)) || (screen.getAllDisplays().length === 1 && src[0]);
        if (s) freeze.shots[d.id] = 'data:image/jpeg;base64,' + s.thumbnail.toJPEG(88).toString('base64');
      }
    } catch (e) { console.error('Could not capture the desktop', e); }
  }
  for (const k of FREEZE_KEYS) { try { globalShortcut.register(k, () => {}); } catch {} }
  freeze.cursor = win32?.cursor();
  coverScreens();
  freeze.timer = setInterval(holdFreeze, 250);
  // Give the cover a moment to appear and hide the pointer, then stop all input reaching Windows.
  setTimeout(() => { if (!freeze.on || !win32) return; if (freeze.cursor) win32.moveCursor(freeze.cursor); win32.block((key) => { freeze.heard.push({ key, at: Date.now() }); typeKey(key); }); }, 700);
  freeze.renew = setInterval(() => win32?.renew(), 5000);
}

let checked = 0;
const typeKey = (key) => {
  if (!freeze.on) return;
  if (freeze.queue) return freeze.queue.push(key); // a new cover is still loading
  send(freeze.wins.find((x) => x.__primary), 'key', key);
  seeCover();
};
/** Someone types, so what they type has to show. */
function seeCover() { if (Date.now() - checked > 4000) { checked = Date.now(); health.check('freeze'); } }
/** The cover does not draw any more. Another takes its place, and what was typed so far goes along. */
async function recover() {
  const w = freeze.wins.find((x) => x.__primary); if (!freeze.on) return;
  freeze.queue = [];
  const typed = !w || w.isDestroyed() || w.webContents.isCrashed() ? '' : await Promise.race([w.webContents.executeJavaScript('window.__typed || ""').catch(() => ''), new Promise((ok) => setTimeout(ok, 500, ''))]);
  if (!freeze.on) return;
  freeze.typed = typed; coverScreens();
  setTimeout(letKeysIn, 5000);
}
function letKeysIn() { const q = freeze.queue; freeze.queue = null; for (const k of q || []) typeKey(k); }
/**
 * On a very busy computer Windows can lose patience with the input block and hand a key to the page as well.
 * It must count once: either the block heard it, a little earlier or later, or the page passes it on.
 */
function strayKey(key) {
  const mine = () => { const i = freeze.heard.findIndex((h) => h.key === key && Date.now() - h.at < 1500); if (i >= 0) freeze.heard.splice(i, 1); return i >= 0; };
  if (!mine()) setTimeout(() => { if (!mine()) typeKey(key); }, 400);
}

function coverScreens() {
  const old = freeze.wins;
  const primary = screen.getPrimaryDisplay().id;
  freeze.wins = screen.getAllDisplays().map((d) => {
    const main = d.id === primary;
    const w = new BrowserWindow({
      ...d.bounds, frame: false, show: false, movable: false, resizable: false, minimizable: false, maximizable: false,
      skipTaskbar: true, focusable: main, alwaysOnTop: true, thickFrame: false, fullscreenable: false, backgroundColor: '#05070b', roundedCorners: false, title: 'Nexus is frozen',
      // The page still asks for fullscreen, which the keyboard lock needs, but the window must keep its size.
      webPreferences: { ...webPreferences, disableHtmlFullscreenWindowResize: true },
    });
    guard(w);
    w.__primary = main; w.__display = d.id;
    w.setAlwaysOnTop(true, 'screen-saver');
    w.on('close', (e) => { if (freeze.on && !w.__retired && !freeze.sessionEnding) e.preventDefault(); });
    w.on('query-session-end', () => { freeze.sessionEnding = true; });
    w.on('session-end', () => { freeze.sessionEnding = true; });
    // Only digits and corrections get through to the page.
    w.webContents.on('before-input-event', (e, k) => { if (!/^([0-9]|Backspace|Enter)$/.test(k.key) || k.control || k.alt || k.meta) return e.preventDefault();
      if (win32?.active) { e.preventDefault(); if (k.type === 'keyDown' && !k.isAutoRepeat) strayKey(k.key); }
      else if (freeze.queue) { e.preventDefault(); if (k.type === 'keyDown') freeze.queue.push(k.key); } else seeCover(); });
    w.webContents.on('render-process-gone', () => { if (freeze.on && !w.__retired) setTimeout(() => freeze.on && !w.__retired && coverScreens(), 300); });
    w.loadURL(page('freeze') + (main ? '&primary=1' : ''));
    w.once('ready-to-show', () => { if (!freeze.on) return; w.setBounds(d.bounds); if (main) { w.show(); w.focus(); lockInput(w); barWin.hide(); } else w.showInactive(); w.setBounds(d.bounds); onTop(w); });
    return w;
  });
  // The old covers stay until the new ones are there, so nothing shows in between.
  for (const w of old) w.__retired = true;
  const drop = () => { for (const w of old) if (!w.isDestroyed()) w.destroy(); };
  freeze.old.push(...old);
  if (old.length) { freeze.wins.find((w) => w.__primary)?.once('show', () => setTimeout(drop, 200)); setTimeout(drop, 3000); }
}

const lockInput = (w) => w.webContents.executeJavaScript('window.__lock && window.__lock()', true).catch(() => {});

function onTop(w) {
  if (!w.isAlwaysOnTop()) w.setAlwaysOnTop(true, 'screen-saver');
  if (win32) win32.topmost(w); else w.moveTop();
}

/** Keep every screen fully covered: the right size, above both taskbars, and with the keyboard. */
function holdFreeze() {
  if (!freeze.on) return;
  for (const w of freeze.wins) {
    if (w.isDestroyed() || !w.isVisible()) continue;
    const d = screen.getAllDisplays().find((x) => x.id === w.__display), b = w.getBounds();
    if (d && ['x', 'y', 'width', 'height'].some((k) => d.bounds[k] !== b[k])) w.setBounds(d.bounds);
    onTop(w);
    if (w.__primary) { if (!w.isFocused()) { app.focus({ steal: true }); w.focus(); } lockInput(w); }
  }
}

function endFreeze() {
  freeze.on = false;
  clearInterval(freeze.timer); clearInterval(freeze.renew);
  win32?.unblock();
  for (const k of FREEZE_KEYS) { try { globalShortcut.unregister(k); } catch {} }
  registerKeys(); // one of those can be a shortcut of Nexus
  // After a long time the monitor has probably slept. The dashboard is woken while the cover still hides it.
  if (Date.now() - freeze.since > 120000 && freeze.back !== 'bar' && mainWin.isVisible()) wakeMain();
  for (const w of [...freeze.wins, ...freeze.old]) if (!w.isDestroyed()) w.destroy();
  freeze.wins = []; freeze.old = []; freeze.queue = null; freeze.typed = ''; freeze.shots = {};
  if (freeze.cursor) { const at = freeze.cursor; setTimeout(() => win32.moveCursor(at), 60); freeze.cursor = null; }
  if (freeze.back === 'bar') showSidebar(); else if (mainWin.isVisible()) { mainWin.focus(); if (always()) leave(); }
  health.shaken('freeze ended', 600);
}

app.whenReady().then(() => {
  for (const ev of ['display-added', 'display-removed']) screen.on(ev, () => { if (freeze.on) setTimeout(() => freeze.on && coverScreens(), 400); });
});

// ───────────────────────── nexus:// files for the interface

const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', woff2: 'font/woff2', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', opus: 'audio/ogg' };
const inside = (root, p) => { const r = path.resolve(root, p); if (r !== root && !r.startsWith(root + path.sep)) throw new Error('outside'); return r; };

async function serve(req) {
  try {
    const u = new URL(req.url);
    const rel = decodeURIComponent(u.pathname.slice(1));
    if (u.host === 'app') {
      const f = inside(DIST, rel);
      return new Response(await fsp.readFile(f), { headers: { 'content-type': MIME[extOf(f)] || 'application/octet-stream' } });
    }
    if (u.host === 'icon') { const f = inside(dataDir('icons'), rel); return u.searchParams.has('veil') ? blurred(f) : sendFile(f, req); }
    if (u.host === 'clip') return sendFile(inside(dataDir('clips'), rel), req);
    if (u.host === 'look') return asWindows(rel, u.searchParams.has('big'));
    // The library can hold anything, so only media is ever served from it, never pages or scripts.
    const abs = lib.abs(rel);
    if (!/^(image|video|audio)\//.test(MIME[extOf(abs)] || '')) return new Response('', { status: 415 });
    // Inside a blurred folder the pictures themselves can be clear, unless one was hidden by itself.
    if (u.host === 'thumb') return (u.searchParams.has('clear') ? store.data.veiled.includes(rel) : veiled(rel)) ? blurred(await thumb(abs).catch(() => '')) : sendFile(await thumb(abs), req);
    if (u.host === 'file') return sendFile(abs, req);
  } catch {}
  return new Response('', { status: 404 });
}

async function sendFile(file, req) {
  const { size } = await fsp.stat(file);
  const headers = { 'content-type': MIME[extOf(file)] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'max-age=31536000', 'access-control-allow-origin': 'nexus://app' }; // so colors can be read from a picture
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  let start = 0, end = size - 1, status = 200;
  if (m && (m[1] || m[2]) && size) {
    if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(+m[2], end); } else start = Math.max(0, size - +m[2]);
    if (start > end) return new Response('', { status: 416, headers: { 'content-range': `bytes */${size}` } });
    headers['content-range'] = `bytes ${start}-${end}/${size}`; status = 206;
  }
  headers['content-length'] = String(Math.max(0, end - start + 1));
  return new Response(size ? Readable.toWeb(fs.createReadStream(file, { start, end })) : '', { status, headers });
}

const leftOut = (rel) => store.data.leftOut.some((v) => rel === v || rel.startsWith(v + '/'));
const veiled = (rel) => store.data.veiled.some((v) => rel === v || rel.startsWith(v + '/'));
/** Only a handful of pixels are left, so there is nothing to make out however closely someone looks. */
async function blurred(file) {
  let img = nativeImage.createFromPath(file);
  if (img.isEmpty()) img = await nativeImage.createThumbnailFromPath(file, { width: 64, height: 64 }).catch(() => img);
  if (img.isEmpty()) return new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><rect width="4" height="3" fill="#2a3040"/></svg>', { headers: { 'content-type': 'image/svg+xml' } });
  const tiny = img.resize({ width: 7, quality: 'best' }), size = tiny.getSize();
  // Drawn large and soft again, because a stretched tiny picture looks like squares.
  return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="${size.width * 60}" height="${size.height * 60}" viewBox="0 0 ${size.width} ${size.height}"><filter id="b" x="0" y="0" width="1" height="1"><feGaussianBlur stdDeviation=".7" edgeMode="duplicate"/></filter><image width="100%" height="100%" preserveAspectRatio="none" filter="url(#b)" href="${tiny.toDataURL()}"/></svg>`, { headers: { 'content-type': 'image/svg+xml' } });
}

/** What Explorer shows for something: a preview of what is in it, or the icon of its kind. A single dot means that Nexus should draw its own. */
const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), noLook = new Map();
async function asWindows(rel, big) {
  const png = (b) => new Response(b, { headers: { 'content-type': 'image/png', 'cache-control': b === DOT ? 'no-store' : 'max-age=31536000' } });
  // A folder preview shows what is inside, so there is none for anything blurred, or for a folder that holds something blurred.
  if (!win32 || veiled(rel) || store.data.veiled.some((v) => v.startsWith(rel + '/'))) return png(DOT);
  const abs = lib.abs(rel), st = await fsp.stat(abs), dir = st.isDirectory(), key = crypto.createHash('sha1').update((big ? 'large' : 'look') + abs + st.mtimeMs + st.size).digest('hex'), file = dataDir('thumbs', key + '.png');
  if (fs.existsSync(file)) return png(await fsp.readFile(file));
  if (st.size > 1024 && st.blocks === 0) return png(DOT); // still in the cloud, and looking inside would download it
  if (Date.now() - (noLook.get(key) || 0) < 6e4) return png(DOT);
  const p = await pictures.picture(abs, big ? 1400 : 256, !dir), img = p && nativeImage.createFromBitmap(Buffer.from(p.bgra), { width: p.w, height: p.h });
  if (!img || img.isEmpty()) { noLook.set(key, Date.now()); return png(DOT); }
  const out = img.toPNG(); await fsp.writeFile(file, out).catch(() => {});
  return png(out);
}

let thumbSlots = 4; const thumbQueue = [];
async function thumb(abs) {
  const ext = extOf(abs);
  if (['svg', 'gif', 'ico'].includes(ext) || MIME[ext].startsWith('audio/')) return abs;
  const video = MIME[ext].startsWith('video/');
  const st = await fsp.stat(abs);
  if (st.size < 120e3 && !video) return abs;
  const out = dataDir('thumbs', crypto.createHash('sha1').update(abs + st.mtimeMs + st.size).digest('hex') + (ext === 'png' ? '.png' : '.jpg'));
  if (fs.existsSync(out)) return out;
  if (!thumbSlots) await new Promise((r) => thumbQueue.push(r)); else thumbSlots--;
  try {
    const img = await nativeImage.createThumbnailFromPath(abs, { width: 480, height: 480 });
    if (img.isEmpty()) { if (video) throw new Error('no picture'); return abs; }
    await fsp.writeFile(out, ext === 'png' ? img.toPNG() : img.toJPEG(84));
    return out;
  } catch (e) { if (video) throw e; return abs; } finally { const n = thumbQueue.shift(); if (n) n(); else thumbSlots++; }
}

// ───────────────────────── library watching and search index

// The folder being looked at under This PC is watched, so changes made in Explorer show up at once.
let viewWatch = null;
function watchView(rel) {
  viewWatch?.close(); viewWatch = null;
  if (!String(rel).startsWith('@')) return;
  let t;
  try { viewWatch = fs.watch(lib.abs(rel), () => { clearTimeout(t); t = setTimeout(() => broadcast('library'), 250); }).on('error', () => {}); } catch {}
}

let watchTimer, indexTimer, watchers = [];
function libraryChanged(wait = 2500) {
  lib.fresh();
  clearTimeout(watchTimer);
  watchTimer = setTimeout(() => broadcast('library'), 250);
  clearTimeout(indexTimer);
  indexTimer = setTimeout(reindex, wait);
}
function watchLibrary() {
  unwatchLibrary();
  const watch = (dir, wait) => { try { watchers.push(fs.watch(dir, { recursive: true }, (_e, name) => { if (!/\.saving$/.test(name || '')) libraryChanged(wait); }).on('error', () => {})); } catch {} };
  watch(lib.root, 2500);
  for (const l of lib.links) watch(l.path, 15000); // other programs write here too, so search catches up less eagerly
}
function unwatchLibrary() { watchers.forEach((w) => w.close()); watchers = []; }

/** The desktop folders of Windows: the person's own and the shared one. */
const desktopDirs = () => (TEST ? [path.join(TEST, 'desktop')] : [app.getPath('desktop'), process.platform === 'win32' && path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop')]).filter((d) => d && fs.existsSync(d));
function watchDesktop() { let t; for (const d of desktopDirs()) { try { fs.watch(d, () => { clearTimeout(t); t = setTimeout(() => broadcast('desktop'), 400); }).on('error', () => {}); } catch {} } }
function startMenus() {
  if (TEST) return [path.join(TEST, 'programs')];
  if (process.platform !== 'win32') return [];
  return [path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs'), path.join(app.getPath('appData'), 'Microsoft\\Windows\\Start Menu\\Programs')];
}
const programs = new SearchIndex(); let readAt = 0;
/** Every installed program. Windows is asked again when Start opens, so something new is there without a restart. */
async function readPrograms(late = 0) {
  if (Date.now() - readAt < late) return; readAt = Date.now(); const was = programs.entries.length ? programs.entries.map((e) => e.path).join() : '', store = programs.entries.filter((e) => isShell(e.path));
  const fresh = new SearchIndex(); if (!(await fresh.build(startMenus().map((root) => ({ root, source: 'programs' })), { content: false }))) return;
  const own = fresh.entries, set = (more) => { programs.entries = [...own, ...more]; if (programs.entries.map((e) => e.path).join() !== was) broadcast('programs'); }; if (!programs.entries.length) set(store);
  const all = TEST && global.nexusTest.store ? global.nexusTest.store : win32 ? await winsearch.ask('apps').catch((e) => { console.error('programs:', e.message); return null; }) : [];
  set(all ? winsearch.storeApps(all, own.map((e) => e.name)) : store);
}
function reindex() {
  readPrograms().catch(console.error);
  index.build([
    { root: lib.root, source: 'library' },
    ...store.data.settings.searchFolders.map((root) => ({ root, source: 'computer' })),
    ...store.data.links.map((l) => ({ root: l.path, source: 'computer' })),
    ...store.data.synced.map((s) => ({ root: s.path, source: 'computer' })),
  ], { content: store.data.settings.searchContent }).then((done) => done && broadcast('indexed', index.entries.length)).catch(console.error);
}

// ───────────────────────── programs

const isUrl = (t) => /^[a-z][a-z0-9+.-]+:\/\//i.test(t) && !/^file:/i.test(t);

/** An icon taken out of a file, as a picture Electron can save. */
const toImage = (p) => (!p ? null : p.png ? nativeImage.createFromBuffer(p.png) : nativeImage.createFromBitmap(p.bgra, { width: p.w, height: p.h }));

async function findIcon(target) {
  if (isUrl(target)) return null;
  if (isShell(target)) { if (!win32) return null; const f = path.join(app.getPath('temp'), `nexus-icon-${id()}.png`); try { return (await winsearch.ask('icon', target, f)) ? nativeImage.createFromBuffer(await fsp.readFile(f)) : null; } catch (e) { console.error('icon:', e.message); return null; } finally { fsp.rm(f, { force: true }).catch(() => {}); } }
  let src = target, img = null;
  if (process.platform === 'win32' && /\.lnk$/i.test(target)) {
    try {
      const l = shell.readShortcutLink(target); src = l.target || target;
      if (/\.(ico|png)$/i.test(l.icon || '')) img = toImage(await icons.readPicture(l.icon));
      else if (l.icon && /\.(exe|dll)$/i.test(l.icon)) img = toImage(await icons.fromExe(l.icon, l.iconIndex));
    } catch {}
  }
  if ((!img || img.isEmpty()) && /\.exe$/i.test(src) && fs.existsSync(src)) { try { img = toImage(await icons.iconFor(src)); } catch {} }
  if (img && !img.isEmpty()) return img;
  if (!fs.existsSync(src)) src = target;
  if (/\.(exe)$/i.test(src)) { try { img = await nativeImage.createThumbnailFromPath(src, { width: 256, height: 256 }); } catch {} }
  if (!img || img.isEmpty()) { try { img = await app.getFileIcon(src, { size: 'large' }); } catch {} }
  if (!img || img.isEmpty()) return null;
  return img;
}

async function autoIcon(target) {
  const img = await findIcon(target);
  if (!img) return null;
  const name = `auto-${id()}.png`;
  await fsp.writeFile(dataDir('icons', name), img.toPNG());
  return name;
}

/** The icon of something that is only shown, such as an open window. Found once and then remembered. */
const shownIcons = new Map();
function shownIcon(target, stamp = 0) {
  const key = crypto.createHash('sha1').update(target.toLowerCase() + stamp).digest('hex').slice(0, 20), name = `seen-${key}.png`;
  if (!shownIcons.has(key)) shownIcons.set(key, (async () => {
    if (fs.existsSync(dataDir('icons', name))) return name;
    const img = await findIcon(target).catch(() => null);
    if (!img) return null;
    await fsp.writeFile(dataDir('icons', name), img.toPNG());
    return name;
  })());
  return shownIcons.get(key);
}

/** Icons added before 1.3 get the sharper picture that newer ones do. */
async function betterIcons() {
  for (const a of store.data.apps.filter((x) => !x.icon && /\.(exe|lnk)$/i.test(x.target))) {
    const auto = await autoIcon(a.target).catch(() => null);
    if (auto) store.update(() => { a.auto = auto; a.color = iconColor(auto); });
  }
}

/** The strongest color in an icon, so its glow can match. */
function iconColor(name) {
  try {
    const img = nativeImage.createFromPath(dataDir('icons', name));
    if (img.isEmpty()) return null;
    const px = img.resize({ width: 24, height: 24 }).toBitmap();
    let R = 0, G = 0, B = 0, W = 0;
    for (let i = 0; i < px.length; i += 4) {
      const [b, g, r, a] = [px[i], px[i + 1], px[i + 2], px[i + 3]], hi = Math.max(r, g, b), w = ((hi - Math.min(r, g, b)) / 255) ** 2 * (a / 255);
      R += r * w; G += g * w; B += b * w; W += w;
    }
    if (W < 4) return null; // a grey or white icon has no color of its own
    const top = Math.max(R, G, B) / 245;
    return '#' + [R, G, B].map((v) => Math.min(255, Math.round(v / top)).toString(16).padStart(2, '0')).join('');
  } catch { return null; }
}
function colorIcons() {
  const todo = store.data.apps.filter((a) => a.color === undefined);
  if (todo.length) store.update(() => todo.forEach((a) => { a.color = (a.icon || a.auto) ? iconColor(a.icon || a.auto) : null; }));
}

async function takeIcon(src) {
  if (!src || kindOf(src) !== 'image') throw new Error('Choose an image file for the icon.');
  const name = `own-${id()}.${extOf(src)}`;
  await fsp.copyFile(src, dataDir('icons', name));
  return name;
}

let putAway = []; // windows minimized by Show desktop
const openWindows = () => (win32 ? win32.windows() : TEST ? global.nexusTest.windows || [] : []);
/** What an icon really starts. Shortcuts are read once and then remembered. */
const shortcuts = new Map();
function starts(a) {
  if (!/\.lnk$/i.test(a.target)) return { exe: a.target, args: a.args };
  if (!shortcuts.has(a.target)) { let l = {}; try { l = shell.readShortcutLink(a.target); } catch {} shortcuts.set(a.target, { exe: l.target || '', args: l.args || '' }); }
  const l = shortcuts.get(a.target);
  return { exe: l.exe, args: `${l.args} ${a.args || ''}` };
}

/** Split a typed argument string the way a Windows shortcut would. */
const splitArgs = (s) => (s.match(/"[^"]*"|\S+/g) || []).map((a) => a.replace(/"/g, ''));

async function open(target, args = '') {
  if (desktop() && raised) { raised = false; win32?.bottom(mainWin); } // what opens belongs in front, even if it is slow to ask for the keyboard
  if (/^https?:\/\//i.test(target)) return openWeb(target);
  if (isUrl(target)) return shell.openExternal(target);
  if (isShell(target)) { if (TEST) global.nexusTest.started = target; if (win32) spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), [target], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); return; }
  if (!fs.existsSync(target)) throw new Error('That file is no longer where it was: ' + target);
  if (args.trim() && /\.exe$/i.test(target)) {
    return new Promise((ok, no) => {
      const p = spawn(target, splitArgs(args), { cwd: path.dirname(target), detached: true, stdio: 'ignore' });
      p.once('spawn', () => { p.unref(); ok(); });
      p.once('error', (e) => no(new Error(e.code === 'EACCES' ? 'Windows wants administrator approval for this program. Remove its launch options, or add a shortcut to it instead.' : 'Could not start it: ' + e.message)));
    });
  }
  const err = await shell.openPath(target);
  if (err) throw new Error(err);
}

/** Open a web address in the chosen browser. */
async function openWeb(url) {
  if (!/^https?:\/\//i.test(url)) throw new Error('That is not a web address.');
  const exe = web.pickBrowser(store.data.settings.browser, web.browsers());
  if (TEST) { global.nexusTest.opened = { url, exe }; return; }
  if (exe && fs.existsSync(exe)) { spawn(exe, [url], { detached: true, stdio: 'ignore' }).on('error', () => shell.openExternal(url)).unref(); return; }
  await shell.openExternal(url);
}

function countDay() {
  const d = new Date(), key = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  store.update((s) => { s.days[key] = (s.days[key] || 0) + 1; for (const k of Object.keys(s.days).sort().slice(0, -60)) delete s.days[k]; });
}

function remember(item) {
  countDay();
  store.update((d) => { d.recents = [{ ...item, at: Date.now() }, ...d.recents.filter((r) => (r.rel ?? r.path) !== (item.rel ?? item.path))].slice(0, 30); });
}
/** Keep pins and recents pointing at things that were renamed or moved. */
function repoint(from, to) {
  if (from === to) return;
  const fix = (r) => (r === from ? to : r?.startsWith(from + '/') ? to + r.slice(from.length) : r);
  store.update((d) => {
    d.settings.home.photosFrom = fix(d.settings.home.photosFrom);
    d.pins = d.pins.map(fix); d.veiled = d.veiled.map(fix); d.leftOut = d.leftOut.map(fix); d.notInAll = d.notInAll.map(fix); d.blurInside = d.blurInside.map(fix); d.covers = Object.fromEntries(Object.entries(d.covers).map(([k, v]) => [fix(k), v]));
    d.recents = d.recents.map((r) => (r.rel ? { ...r, rel: fix(r.rel), name: path.posix.basename(fix(r.rel)) } : r));
  });
}

/** Keep tabs and icons that open something in the library working after it moved. */
function repath(from, to) {
  const fix = (p) => (p === from || p?.startsWith(from + path.sep) ? to + p.slice(from.length) : p);
  store.update((d) => { for (const t of [...d.tabs, ...d.apps]) t.target = fix(t.target); });
}

/** The Windows folder that belongs with a library folder: the one of the same name, or a new one in the home folder. */
function windowsTwin(rel) {
  const name = path.posix.basename(rel), key = name.toLowerCase();
  if (TEST) return path.join(TEST, 'windows', name);
  if (['documents', 'pictures', 'music', 'videos', 'downloads', 'desktop'].includes(key)) { try { return app.getPath(key); } catch {} }
  return path.join(app.getPath('home'), name);
}

/** Where a library would go if this folder is chosen: in it when it is empty or already a library, otherwise in a folder of its own. */
async function libraryPlace(dir) {
  const items = async (d) => (await fsp.readdir(d).catch(() => [])).filter((n) => !/^desktop\.ini$/i.test(n));
  const isLibrary = async (d) => { const l = await items(d); return l.includes('Files') && l.includes('Documents') && (l.includes('Pictures') || l.includes('Gallery')); };
  let to = path.resolve(dir);
  if (to !== lib.root && (await items(to)).length && !(await isLibrary(to))) to = path.join(to, 'Nexus Library');
  return { to, same: to === lib.root, library: to !== lib.root && await isLibrary(to) };
}

/** Windows ships a tar that writes .zip files. */
const zipTo = (out, dir, names) => new Promise((ok, no) => execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', out, ...names.map((n) => './' + n)], { cwd: dir, windowsHide: true, maxBuffer: 1e7 }, (e) => (e ? no(new Error('Windows could not make the .zip.')) : ok())));

const saveDialog = (opts) => { dialogs++; return dialog.showSaveDialog(mainWin, opts).finally(() => setTimeout(() => dialogs--, 300)); };
async function pick(opts) {
  const win = BrowserWindow.getFocusedWindow() || mainWin;
  dialogs++;
  const r = await dialog.showOpenDialog(win, opts).finally(() => setTimeout(() => dialogs--, 300));
  return r.canceled ? [] : r.filePaths;
}

// CPU load between two readings.
let lastCpu = os.cpus();
function cpuLoad() {
  const now = os.cpus();
  let idle = 0, total = 0;
  now.forEach((c, i) => { const b = lastCpu[i]?.times || c.times; for (const k in c.times) { const d = c.times[k] - b[k]; total += d; if (k === 'idle') idle += d; } });
  lastCpu = now;
  return total ? 1 - idle / total : 0;
}

// ───────────────────────── what the interface can ask for

const api = {
  state: () => store.view(),
  atPage: (p) => { tabNow = String(p); send(barWin, 'page', tabNow); },
  peek: async (rel) => { const f = await fsp.open(lib.abs(rel)); try { const b = Buffer.alloc(6000); const { bytesRead } = await f.read(b, 0, 6000, 0); const t = b.subarray(0, bytesRead); return t.includes(0) ? null : t.toString('utf8'); } finally { await f.close(); } },
  /** Enough of a document or a text file to look at, without opening it. */
  glimpse: async (rel) => { const f = await fsp.open(lib.abs(rel)); try { const b = Buffer.alloc(400000), { bytesRead } = await f.read(b, 0, b.length, 0), t = b.subarray(0, bytesRead); if (t.includes(0)) return { none: true }; const s = t.toString('utf8'); return /\.html?$/i.test(rel) ? { html: s.replace(/<(script|iframe|object|embed|link|meta|base)[\s\S]*?>/gi, '') } : { text: s }; } finally { await f.close(); } },
  info: () => ({ page: tabNow, engines: Object.fromEntries(Object.entries(web.ENGINES).map(([k, v]) => [k, v[0]])), browsers: web.browsers(), library: lib.root, program: process.execPath, data: app.getPath('userData'), libraryLost, version: app.getVersion(), indexed: index.entries.length, user: os.userInfo().username, full, windows: process.platform === 'win32' }),
  system: async () => {
    const d = await fsp.statfs(lib.root);
    return { cpu: cpuLoad(), mem: 1 - os.freemem() / os.totalmem(), memTotal: os.totalmem(), disk: 1 - d.bavail / d.blocks, diskFree: d.bavail * d.bsize, up: os.uptime() };
  },

  // windows
  sidebar: () => showSidebar(),
  barRoom,
  dashboard: (route) => showMain(route),
  minimize: () => mainWin.minimize(),
  toggleFull: () => setFull(!full),
  quit: () => mainWin.close(),
  flushed: () => { onFlushed?.(); },
  pinBar: (v) => { barPinned = !!v; },
  // The circle lands under the mouse, so the second half of a double-click must not open it again.
  orb: (v) => { if (v) setOrb(true, screen.getCursorScreenPoint()); else if (Date.now() - shrunkAt > 500) setOrb(false); },
  dragBar: (v) => (v ? dragBar(+v.dx || 0, +v.dy || 0) : dropBar()),
  orbMenu: () => Menu.buildFromTemplate([{ label: 'Open the sidebar', click: () => setOrb(false) }, { label: 'Open dashboard', click: () => showMain() }, { label: 'Freeze screen', click: () => requestFreeze() }, { type: 'separator' }, { label: 'Quit Nexus', click: quitNexus }]).popup({ window: barWin }),
  holdBar: (v) => { barHold = !!v; },

  // settings
  settings: (patch) => {
    const before = store.data.settings, clean = {};
    for (const [k, v] of Object.entries(patch)) {
      const base = DEFAULTS.settings[k];
      if (!(k in DEFAULTS.settings) || k === 'searchFolders' || typeof v !== typeof base || Array.isArray(v) !== Array.isArray(base)) continue;
      clean[k] = base && typeof base === 'object' && !Array.isArray(base) ? { ...before[k], ...Object.fromEntries(Object.entries(v).filter(([n, x]) => n in base && typeof x === typeof base[n])) } : v;
    }
    store.update((d) => { d.settings = { ...d.settings, ...clean }; });
    const now = store.data.settings, has = (...ks) => ks.some((k) => k in clean);
    if (has('launchAtLogin', 'bootAs')) loginItem();
    if (has('hideTaskbar')) taskbar();
    if (has('desktopMode')) { raised = true; if (full) setFull(true); }
    if (has('desktopMode', 'winKey', 'altTab')) more.listen();
    if (has('keysRest', 'gameApps')) more.checkGame(true); if (has('gameStart')) more.listen();
    if (has('clips')) more.clipsOn(now.clips);
    if (has('sidebarSide', 'sidebarDisplay')) store.data.settings.sidebarOffset = 0; // chosen from a list, so back to the edge
    if (has('sidebarOrb') && orbOn() && strayOrb()) store.data.orb = null;
    if (has('sidebarSide', 'sidebarOnTop', 'sidebarDisplay', 'sidebarOffset', 'sidebarOrb')) { pollBar.applied = false; placeSidebar(); }
    if (has('sidebarAlways')) { if (always() || inUse(mainWin) || (!desktop() && mainWin.isVisible())) leave(); else tellRoom(); }
    if (has('textSize')) mainWin.webContents.setZoomFactor(now.textSize);
    if (has('searchContent')) reindex();
    if (has('keys')) {
      const failed = registerKeys().filter((k) => now.keys[k] !== before.keys[k]); // one that was already taken by something else is no reason to refuse another
      if (failed.length) { store.update((d) => { d.settings.keys = before.keys; }); registerKeys(); throw new Error('Another program already uses that shortcut, or Windows does not allow it. Try a different one.'); }
    }
  },
  displays: () => { const main = screen.getPrimaryDisplay().id; return screen.getAllDisplays().map((d, i) => ({ id: String(d.id), name: `${d.label || 'Screen ' + (i + 1)}${d.id === main ? ' (main)' : ''}` })); },
  setWallpaper: async (clear) => {
    if (clear) return store.update((d) => { d.settings.wallpaper = ''; });
    const [f] = await pick({ properties: ['openFile'], title: 'Choose a picture or a video', filters: [{ name: 'Pictures and videos', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp', 'mp4', 'webm', 'm4v'] }] });
    if (f) await api.wallpaperFrom(f);
  },
  /** A copy is kept, so it stays when the file itself is moved. `from` is a full path, or an address in the library. */
  wallpaperFrom: async (from) => {
    const src = path.isAbsolute(from) ? from : lib.abs(from), ext = extOf(src);
    if (!['png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif', 'avif', 'bmp', 'mp4', 'webm', 'm4v'].includes(ext)) throw new Error('Choose a picture, or a video in .mp4 or .webm.');
    const name = `own-${id()}.${ext}`; await fsp.copyFile(src, dataDir('icons', name));
    store.update((d) => { Object.assign(d.settings, { wallpaper: name, palette: '' }); });
  },
  storage: async () => {
    const kinds = {};
    for (const f of await lib.walk()) { const k = kinds[f.kind] ||= { size: 0, count: 0 }; k.size += f.size; k.count++; }
    const cache = (await Promise.all((await fsp.readdir(dataDir('thumbs'))).map((n) => fsp.stat(dataDir('thumbs', n)).then((x) => x.size, () => 0)))).reduce((a, b) => a + b, 0);
    return { kinds, cache };
  },
  clearCache: async () => { shownIcons.clear(); for (const n of await fsp.readdir(dataDir('icons'))) if (n.startsWith('seen-')) await fsp.rm(dataDir('icons', n), { force: true }); for (const n of await fsp.readdir(dataDir('thumbs'))) await fsp.rm(dataDir('thumbs', n), { force: true }); },
  backup: async () => {
    const { pin, recents, usedApps, usedOff, liked, spotify, orb, library, taskbarWas, clipPins, timers, ...rest } = store.data;
    const icons = {};
    for (const n of new Set([...rest.apps.flatMap((a) => [a.icon, a.auto]), ...rest.tabs.map((t) => t.icon), ...Object.values(rest.covers), rest.settings.wallpaper, ...rest.spaces.map((s) => s.look.wallpaper)].filter(Boolean))) { const big = await fsp.stat(dataDir('icons', n)).then((x) => x.size > 40e6, () => true); if (!big) icons[n] = await fsp.readFile(dataDir('icons', n), 'base64').catch(() => ''); }
    const file = TEST ? path.join(TEST, 'backup.json') : (await saveDialog( { defaultPath: path.join(app.getPath('documents'), 'Nexus backup.json'), filters: [{ name: 'Nexus backup', extensions: ['json'] }] })).filePath;
    if (!file) return null;
    await fsp.writeFile(file, JSON.stringify({ nexusBackup: 1, ...rest, icons }));
    return file;
  },
  restore: async () => {
    const [file] = TEST ? [path.join(TEST, 'backup.json')] : await pick({ properties: ['openFile'], filters: [{ name: 'Nexus backup', extensions: ['json'] }] });
    if (!file) return false;
    let b; try { b = JSON.parse(await fsp.readFile(file, 'utf8')); } catch {}
    if (b?.nexusBackup !== 1) throw new Error('That is not a Nexus backup.');
    for (const [n, data] of Object.entries(b.icons || {})) if (/^(auto|own)-[a-f0-9]+\.\w+$/.test(n) && data) await fsp.writeFile(dataDir('icons', n), Buffer.from(data, 'base64'));
    const list = (v) => (Array.isArray(v) ? v : []);
    store.update((d) => { d.settings = mergeSettings(b.settings); d.tabs = mergeTabs(list(b.tabs)); for (const k of ['apps', 'synced', 'links', 'pins', 'veiled', 'leftOut', 'notInAll', 'blurInside', 'tasks']) d[k] = list(b[k]); if (list(b.spaces).length) { d.spaces = b.spaces.filter((x) => x?.id && x.look); d.space = d.spaces.some((x) => x.id === b.space) ? b.space : d.spaces[0]?.id || ''; } d.covers = Object.fromEntries(Object.entries(b.covers || {}).filter(([, v]) => typeof v === 'string' && fs.existsSync(dataDir('icons', path.basename(v))))); if (typeof b.note === 'string') d.note = b.note; if (!(b.version >= 3)) pointAtPictures(d, path.join(lib.root, 'Gallery'), path.join(lib.root, 'Pictures')); });
    lib.synced = store.data.synced; lib.links = store.data.links; lib.fresh();
    watchLibrary(); loginItem(); taskbar();
    registerKeys(); placeSidebar(); reindex(); more.listen();
    return true;
  },
  resetSettings: () => { store.update((d) => { d.settings = { ...structuredClone(DEFAULTS.settings), name: d.settings.name, searchFolders: d.settings.searchFolders }; }); registerKeys(); loginItem(); taskbar(); placeSidebar(); more.listen(); mainWin.webContents.setZoomFactor(1); },

  // sidebar tabs
  saveTab: (t) => {
    const prev = store.data.tabs.find((x) => x.id === t.id), type = prev?.type || t.type;
    if (!['page', 'board', 'folder', 'link', 'program'].includes(type)) throw new Error('Choose what the tab should open.');
    const name = String(t.name || '').trim().slice(0, 40), target = String(t.target || '').trim();
    if (type !== 'page' && !name) throw new Error('Give the tab a name.');
    if (['folder', 'link', 'program'].includes(type) && !target) throw new Error('Choose what the tab should open.');
    if (type === 'link' && !/^https?:\/\//i.test(target)) throw new Error('A web address has to start with https://.');
    const item = { id: prev?.id || id(), type, name, glyph: String(t.glyph || ''), icon: t.icon || '', target, hidden: !!t.hidden };
    store.update((d) => { const i = d.tabs.findIndex((x) => x.id === item.id); if (i >= 0) d.tabs[i] = item; else d.tabs.push(item); });
    return item;
  },
  removeTab: (tabId) => store.update((d) => {
    d.tabs = d.tabs.filter((x) => x.id !== tabId || x.type === 'page');
    d.apps.forEach((a) => { if (a.page === tabId) a.page = ''; }); // icons on a removed page go back to Programs
  }),
  orderTabs: (ids) => store.update((d) => { d.tabs.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); }),
  openTab: async (tabId) => { const t = store.data.tabs.find((x) => x.id === tabId); if (t.type === 'link') return openWeb(t.target); await open(t.target); countDay(); },

  addSearchFolder: async () => {
    const [dir] = await pick({ properties: ['openDirectory'], title: 'Choose a folder to include in search' });
    if (dir) { store.update((d) => { d.settings.searchFolders = [...new Set([...d.settings.searchFolders, dir])]; }); reindex(); }
  },
  // where the library lives, and which of its folders are on live sync
  pickLibrary: async () => { const [dir] = TEST ? [global.nexusTest.pick] : await pick({ properties: ['openDirectory', 'createDirectory'], title: 'Choose where the Nexus library lives' }); return dir ? libraryPlace(dir) : null; },
  usualLibrary: () => libraryPlace(usualLibrary()),
  setLibrary: async (to, move) => {
    const old = lib.root, target = path.resolve(to);
    if (target === old) return;
    if (lib.isProtected(target)) throw new Error('Windows needs that folder. Choose another one.');
    if (target.startsWith(old + path.sep)) throw new Error('Choose a folder outside the current library.');
    if (lib.links.some((l) => (target + path.sep).startsWith(path.resolve(l.path) + path.sep))) throw new Error('That is inside a folder on live sync. Choose another place.');
    await fsp.mkdir(target, { recursive: true });
    try { const probe = path.join(target, `.nexus-${id()}`); await fsp.writeFile(probe, ''); await fsp.rm(probe); } catch { throw new Error('Nexus is not allowed to save in that folder. Choose another one.'); }
    unwatchLibrary(); watchView(''); // Windows will not move a folder that is being watched
    try {
      if (move) await lib.relocate(target);
      else {
        galleryToPictures(target, { pins: [], recents: [], tabs: [], apps: [] });
        const next = new Library(target); next.synced = lib.synced; next.links = lib.links; next.discard = lib.discard;
        for (const l of lib.links) await fsp.mkdir(path.join(target, l.rel), { recursive: true });
        lib = next;
      }
      libraryLost = '';
      store.update((d) => { d.library = target === usualLibrary() ? '' : target; });
      if (move) repath(old, target);
    } finally { watchLibrary(); libraryChanged(200); }
  },
  syncPlan: async (rel) => { const to = windowsTwin(rel); return { to, exists: fs.existsSync(to), count: (await fsp.readdir(lib.abs(rel))).length, library: lib.root }; },
  pickSync: async () => (await pick({ properties: ['openDirectory', 'createDirectory'], title: 'Choose the Windows folder to sync with' }))[0] || null,
  syncOn: async (rel, target) => {
    const to = path.resolve(target);
    if (process.platform === 'win32' && /^[a-z]:\\(windows|program files|programdata)/i.test(to)) throw new Error('Windows needs that folder. Choose another one.');
    await fsp.mkdir(to, { recursive: true });
    unwatchLibrary(); watchView('');
    try { const moved = await lib.sync(rel, to); store.update((d) => { d.links = lib.links; }); store.flush(); return moved; } finally { watchLibrary(); libraryChanged(200); }
  },
  syncOff: (rel) => { lib.links = lib.links.filter((l) => l.rel !== rel); store.update((d) => { d.links = lib.links; }); fs.mkdirSync(path.join(lib.root, rel), { recursive: true }); watchLibrary(); libraryChanged(200); },

  // standing in for the Windows desktop and taskbar
  windows: async () => {
    const list = openWindows(), owner = new Map();
    for (const a of store.data.apps) { const w = windowOf(starts(a), list); for (const x of w ? list : []) if (x.exe === w.exe && !owner.has(x.id)) owner.set(x.id, a); }
    return Promise.all(list.map(async (w) => { const mine = owner.get(w.id); return { ...w, icon: mine?.icon || mine?.auto || (w.exe ? await shownIcon(w.exe).catch(() => null) : null), color: mine?.color || null, app: mine?.id || null, name: w.exe ? path.win32.parse(w.exe).name : '' }; }));
  },
  windowDo: (wid, what) => { if (!['activate', 'minimize', 'close'].includes(what)) throw new Error('Not allowed.'); if (TEST) global.nexusTest.did = [wid, what]; if (!win32) return; if (what === 'activate' && !desktop() && mainWin.isVisible()) showSidebar(); win32[what](wid); },
  /** Put every window away, or bring back the ones that were put away. */
  showDesktop: () => {
    const open = openWindows().filter((w) => !w.min).map((w) => w.id);
    if (TEST) global.nexusTest.cleared = open;
    if (open.length) { putAway = open; chosen = Date.now(); win32?.hideAll(open); return 'cleared'; }
    const back = putAway; putAway = []; win32?.bringBack(back); return back.length ? 'back' : 'none';
  },
  // sending over Bluetooth
  sendList: (rels) => Promise.all(rels.slice(0, 200).map(async (rel) => { const p = await lib.properties(rel); return { rel, name: p.name, path: p.path, dir: p.dir, kind: p.dir ? 'folder' : kindOf(p.name), size: p.size }; })),
  bluetooth: () => (TEST && !win32 ? global.nexusTest.bluetooth || { has: true, on: true } : bar.bluetooth()),
  /** Opens the Bluetooth window of Windows with these files in it. The person chooses the device there, every time. */
  bluetoothSend: async (rels) => {
    if (!rels.length) throw new Error('Choose something to send first.');
    const tmp = path.join(app.getPath('temp'), 'nexus-send-' + id()), files = [];
    const tidy = () => fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); // only the .zip files made here
    try {
      for (const r of rels) {
        const abs = lib.abs(r);
        if (!(await fsp.stat(abs)).isDirectory()) { files.push(abs); continue; }
        await fsp.mkdir(tmp, { recursive: true });
        const out = await uniquePath(path.join(tmp, safeName(path.basename(abs)) + '.zip'));
        if (win32) await zipTo(out, path.dirname(abs), [path.basename(abs)]);
        files.push(out);
      }
      if (TEST) global.nexusTest.sent = files;
      if (win32) await require('./bluetooth').send(files, tidy);
    } catch (e) { tidy(); throw e; }
    if (win32) { const w = openWindows().find((x) => /\\fsquirt\.exe$/i.test(x.exe)); if (w) { if (desktop() && raised) { raised = false; win32.bottom(mainWin); } win32.activate(w.id); } }
  },
  // the right end of the taskbar
  tray: () => (TEST && global.nexusTest.tray) || { net: bar.online(), battery: win32?.battery() || null },
  sound: async () => {
    const s = TEST && global.nexusTest.sound ? structuredClone(global.nexusTest.sound) : await bar.sound('state'), own = process.execPath.toLowerCase();
    s.apps = await Promise.all(s.apps.map(async (a) => ({ ...a, name: a.key === 'system' ? 'System sounds' : a.exe.toLowerCase() === own ? 'Nexus' : path.win32.parse(a.exe).name.replace(/^./, (c) => c.toUpperCase()), icon: a.exe ? await shownIcon(a.exe).catch(() => null) : null })));
    s.apps.sort((a, b) => (a.key === 'system') - (b.key === 'system') || b.playing - a.playing || a.name.localeCompare(b.name));
    return s;
  },
  setSound: (what, key, value) => { if (!['out', 'mic', 'app', 'device'].includes(what)) throw new Error('Not allowed.'); if (TEST && global.nexusTest.sound) { global.nexusTest.set = [what, key, value]; return; } return bar.sound('set', what, String(key || ''), value); },
  network: () => (TEST && global.nexusTest.network) || bar.network(),
  radio: (kind, on) => { if (TEST && global.nexusTest.network) { global.nexusTest.radio = [kind, on]; return; } return bar.radio(kind, !!on); },
  brightness: () => (TEST && !win32 ? 60 : bar.brightness()),
  setBrightness: (v) => (TEST && !win32 ? void (global.nexusTest.bright = v) : bar.setBrightness(v)),
  panel: (what) => { if (!Object.hasOwn(bar.PANELS, what)) throw new Error('Not allowed.'); if (TEST) global.nexusTest.panel = what; if (win32) return bar.panel(what); },
  media: (what) => { const vk = { play: 0xb3, next: 0xb0, prev: 0xb1, mute: 0xad, down: 0xae, up: 0xaf }[what]; if (!vk) throw new Error('Not allowed.'); if (TEST) global.nexusTest.media = what; win32?.tap(vk); },
  desktop: async () => {
    const all = await Promise.all(desktopDirs().map(async (dir) => Promise.all((await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])).filter((d) => !/^(desktop\.ini|thumbs\.db|\..*|~\$.*)$/i.test(d.name)).slice(0, 200).map(async (d) => {
      const p = path.join(dir, d.name), st = await fsp.stat(p).catch(() => null); if (!st) return null;
      const link = /\.(lnk|url|exe|appref-ms)$/i.test(d.name), folder = st.isDirectory();
      return { name: link ? path.parse(d.name).name : d.name, path: p, kind: folder ? 'folder' : link ? 'app' : kindOf(d.name), mtime: st.mtimeMs, icon: link ? await shownIcon(p, st.mtimeMs) : null };
    }))));
    return all.flat().filter(Boolean).sort((a, b) => (b.kind === 'folder') - (a.kind === 'folder') || (b.kind === 'app') - (a.kind === 'app') || a.name.localeCompare(b.name, undefined, { numeric: true }));
  },
  openDesktop: () => shell.openPath(desktopDirs()[0]).then(() => {}),
  /** Put every program shortcut of the desktop on the Programs page, once each. */
  adoptDesktop: async () => {
    const known = new Set(store.data.apps.map((a) => a.target.toLowerCase())), items = (await api.desktop()).filter((d) => d.kind === 'app' && !known.has(d.path.toLowerCase()) && !store.data.apps.some((a) => a.name.toLowerCase() === d.name.toLowerCase()));
    for (const d of items) await api.saveApp({ name: d.name, target: d.path });
    return items.length;
  },
  bin: () => (win32 ? win32.bin() : null),
  emptyBin: () => win32?.emptyBin(),
  power: (what) => {
    const sys = (exe) => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', exe), go = (exe, ...a) => spawn(sys(exe), a, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    const does = { lock: () => go('rundll32.exe', 'user32.dll,LockWorkStation'), sleep: () => win32.sleep(), signout: () => go('shutdown.exe', '/l'), restart: () => go('shutdown.exe', '/r', '/t', '0'), off: () => go('shutdown.exe', '/s', '/t', '0') };
    if (!Object.hasOwn(does, what)) throw new Error('Not allowed.');
    if (TEST) { global.nexusTest.power = what; return; }
    if (!win32) throw new Error('This only works on Windows.');
    send(mainWin, 'flush'); store.flush();
    setTimeout(does[what], 500); // time for an open document to be saved
  },
  windowsTool: (what) => {
    const tools = { settings: () => shell.openExternal('ms-settings:'), taskmgr: () => shell.openPath(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'Taskmgr.exe')), explorer: () => shell.openPath(app.getPath('home')), bin: () => spawn('explorer.exe', ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' }).unref(), start: () => win32.tap(0x5b) };
    if (!Object.hasOwn(tools, what)) throw new Error('Not allowed.');
    if (TEST) { global.nexusTest.tool = what; return; }
    if (process.platform === 'win32') return Promise.resolve(tools[what]()).then(() => {});
  },
  note: (text) => store.update((d) => { d.note = String(text).slice(0, 20000); }),

  // folders of this computer
  places: async () => {
    const known = ['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos'].map((k) => { try { return { name: k[0].toUpperCase() + k.slice(1), path: app.getPath(k) }; } catch { return null; } });
    const drives = process.platform !== 'win32' ? [{ name: 'Computer', path: '/' }] : (await Promise.all([...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => Promise.race([
      fsp.statfs(l + ':\\').then((s) => ({ name: `${l}: drive`, path: l + ':\\', free: s.bavail * s.bsize, total: s.blocks * s.bsize }), () => null), new Promise((ok) => setTimeout(ok, 700, null))])))).filter((d) => d && d.total);
    return { drives, folders: known.filter((k) => k && fs.existsSync(k.path)) };
  },
  syncFolders: async (paths) => {
    const list = paths || await pick({ properties: ['openDirectory', 'multiSelections'], title: 'Choose folders to show in Nexus' });
    const add = list.map((p) => path.resolve(p)).filter((p) => fs.statSync(p).isDirectory() && !store.data.synced.some((x) => path.resolve(x.path).toLowerCase() === p.toLowerCase()));
    store.update((d) => { for (const p of add) d.synced.push({ id: id(), name: path.basename(p) || `${p.replace(/[\\/]+$/, '') || 'Computer'} drive`, path: p }); });
    lib.synced = store.data.synced;
    if (add.length) reindex();
    return add.length;
  },
  unsyncFolder: (sid) => { store.update((d) => { d.synced = d.synced.filter((x) => x.id !== sid); d.pins = d.pins.filter((x) => !x.startsWith('@' + sid)); d.recents = d.recents.filter((x) => !x.rel?.startsWith('@' + sid)); }); lib.synced = store.data.synced; reindex(); },
  renameSynced: (sid, name) => store.update((d) => { const s = d.synced.find((x) => x.id === sid); if (s && name.trim()) s.name = name.trim().slice(0, 60); }),
  watchView: (rel) => watchView(rel),
  /** Downloads keeps an order of its own, the way Explorer does it. */
  isDownloads: (rel) => { const p = lib.abs(rel).toLowerCase(); return p === path.resolve(TEST && !win32 ? path.join(TEST, 'Downloads') : app.getPath('downloads')).toLowerCase(); },
  copy: async (rels, dest) => lib.copy(rels, dest),
  newFile: (rel, name) => lib.newFile(rel, name),
  properties: (rel) => lib.properties(rel),
  realPath: (rel) => lib.abs(rel),
  openWith: (rel) => { if (process.platform === 'win32') spawn('rundll32.exe', ['shell32.dll,OpenAs_RunDLL', lib.abs(rel)], { detached: true, stdio: 'ignore' }).unref(); },
  terminal: (rel) => { if (process.platform === 'win32') spawn('cmd.exe', ['/c', 'start', 'cmd.exe'], { cwd: lib.abs(rel), detached: true, stdio: 'ignore', windowsHide: true }).unref(); },
  zip: async (rels, dest) => {
    const dir = path.dirname(lib.abs(rels[0]));
    if (rels.some((r) => path.dirname(lib.abs(r)) !== dir)) throw new Error('Select things from one folder to zip them together.');
    const out = await uniquePath(path.join(lib.abs(dest), (rels.length === 1 ? path.parse(lib.abs(rels[0])).name : path.basename(dir) || 'Archive') + '.zip'));
    await zipTo(out, dir, rels.map((r) => path.basename(lib.abs(r))));
    return lib.rel(out);
  },

  removeSearchFolder: (dir) => { store.update((d) => { d.settings.searchFolders = d.settings.searchFolders.filter((x) => x !== dir); }); reindex(); },

  // updates
  updateState: () => updater.state,
  checkUpdates: () => updater.check(),
  updatePage: () => shell.openExternal(PAGE),
  installUpdate: async () => {
    const file = await updater.download();
    if (TEST) return file;
    await openSetup(file);
    setTimeout(quitNexus, 900);
  },

  // freeze
  setPin: (pin, current) => {
    if (!/^\d{4,12}$/.test(pin)) throw new Error('Use 4 to 12 digits.');
    if (store.data.pin && !pinOk(current)) throw new Error('The current passcode is not right.');
    const salt = crypto.randomBytes(16).toString('hex');
    store.update((d) => { d.pin = { salt, hash: hashPin(pin, salt), len: pin.length }; });
    store.flush();
  },
  freeze: () => requestFreeze(),
  freezeInfo: (_ev) => {
    const w = BrowserWindow.fromWebContents(_ev.sender);
    if (w?.__primary && freeze.queue) setTimeout(letKeysIn, 200);
    return { shot: freeze.shots?.[w?.__display] || null, until: freeze.until, len: store.data.pin?.len || 4, typed: (w?.__primary && freeze.typed) || '' };
  },
  /** A page could not draw itself. Without `why`, the person asks to try again. */
  pageFailed: (_ev, view, why) => {
    if (!why) return _ev.sender.reload();
    const name = { main: 'dashboard', sidebar: 'sidebar', freeze: 'freeze' }[view]; if (view === 'over') more.renew();
    if (name) health.rebuild(name, String(why).slice(0, 600));
  },
  /** `auto` means the page sent it by itself. With a passcode whose length is not known yet that may be too early, which is forgiven a few times. */
  unfreeze: (pin, auto) => {
    if (!freeze.on) return { ok: true };
    if (Date.now() < freeze.until) return { ok: false, until: freeze.until };
    if (auto && !store.data.pin.len && freeze.guesses >= 3) return { ok: false, more: true, until: freeze.until };
    if (pinOk(pin)) { if (!store.data.pin.len) store.update((d) => { d.pin.len = String(pin).length; }); setTimeout(endFreeze, 450); return { ok: true }; }
    if (auto && !store.data.pin.len) { freeze.guesses++; return { ok: false, more: true, until: freeze.until }; }
    if (++freeze.fails % 5 === 0) freeze.until = Date.now() + 30000;
    return { ok: false, until: freeze.until };
  },

  // programs
  pickTarget: async (folder) => (await pick(folder ? { properties: ['openDirectory'] } : { properties: ['openFile', 'dontAddToRecent'], filters: [{ name: 'Programs and shortcuts', extensions: ['exe', 'lnk', 'url', 'bat', 'cmd', 'appref-ms'] }, { name: 'All files', extensions: ['*'] }] }))[0] || null,
  pickIcon: async () => { const [f] = await pick({ properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ico', 'bmp', 'avif'] }] }); return f ? takeIcon(f) : null; },
  iconFromPath: (p) => takeIcon(p),
  autoIcon: (t) => autoIcon(t),
  programs: () => programs.entries.map(({ name, path }) => ({ name, path })).sort((a, b) => a.name.localeCompare(b.name)).filter((e, i, a) => !i || a[i - 1].name !== e.name),
  saveApp: async (a) => {
    const name = String(a.name || '').trim(), target = String(a.target || '').trim().replace(/^"(.*)"$/, '$1');
    if (!name) throw new Error('Give it a name.');
    if (!target) throw new Error('Choose what it should open.');
    if (!isUrl(target) && !isShell(target) && !fs.existsSync(target)) throw new Error('Nothing was found at that location.');
    const prev = store.data.apps.find((x) => x.id === a.id);
    const auto = prev && prev.target === target && prev.auto ? prev.auto : a.auto || await autoIcon(target);
    const item = { id: prev?.id || id(), name, target, args: String(a.args || ''), page: a.page || prev?.page || '', icon: a.icon || null, auto, zoom: Math.min(2.5, Math.max(.3, +a.zoom || 1)), color: (a.icon || auto) ? iconColor(a.icon || auto) : null, launches: prev?.launches || 0, last: prev?.last || 0 };
    store.update((d) => { const i = d.apps.findIndex((x) => x.id === item.id); if (i >= 0) d.apps[i] = item; else d.apps.push(item); });
    return item;
  },
  removeApp: (appId) => store.update((d) => { d.apps = d.apps.filter((x) => x.id !== appId); }),
  // Only the icons that were named change places, so sorting one page leaves the others alone.
  orderApps: (ids) => store.update((d) => { const next = ids.map((x) => d.apps.find((a) => a.id === x)).filter(Boolean); d.apps = d.apps.map((a) => (ids.includes(a.id) ? next.shift() : a)); }),
  /** Goes to the program's open window if it has one. `fresh` always starts a new one. */
  launch: async (appId, fresh) => {
    const a = store.data.apps.find((x) => x.id === appId);
    if (!a) throw new Error('That icon no longer exists.');
    const there = !fresh && windowOf(starts(a), openWindows());
    if (there) { if (desktop() && raised) { raised = false; win32?.bottom(mainWin); } if (TEST) global.nexusTest.did = [there.id, 'activate']; win32?.activate(there.id); }
    else await open(a.target, a.args);
    store.update(() => { a.launches++; a.last = Date.now(); });
    countDay();
    const then = store.data.settings.afterLaunch;
    if (then !== 'stay' && mainWin.isVisible()) setTimeout(() => (then === 'sidebar' ? showSidebar() : mainWin.minimize()), 500);
    return there ? 'switched' : 'opened';
  },

  // files
  list: (rel) => lib.list(rel),
  mkdir: (rel, name) => lib.mkdir(rel, name),
  rename: async (rel, name) => { const to = await lib.rename(rel, name); repoint(rel, to); return to; },
  move: async (rels, dest) => { const out = []; for (const r of rels) { const to = await lib.move(r, dest); repoint(r, to); out.push(to); } return out; },
  trash: async (rels) => {
    const all = rels.map((r) => lib.own(r));
    for (const p of all) await shell.trashItem(p);
    lib.fresh();
    const gone = (x) => x && rels.some((r) => x === r || x.startsWith(r + '/'));
    store.update((d) => { d.pins = d.pins.filter((x) => !gone(x)); d.veiled = d.veiled.filter((x) => !gone(x)); d.leftOut = d.leftOut.filter((x) => !gone(x)); d.notInAll = d.notInAll.filter((x) => !gone(x)); d.blurInside = d.blurInside.filter((x) => !gone(x)); d.covers = Object.fromEntries(Object.entries(d.covers).filter(([k]) => !gone(k))); d.recents = d.recents.filter((x) => !gone(x.rel)); });
  },
  reveal: (p) => shell.showItemInFolder(path.isAbsolute(p) ? p : lib.abs(p)),
  /** Shows where Nexus itself is: the program, or the folder with its settings. */
  openPlace: (what) => {
    if (!['program', 'data'].includes(what)) throw new Error('Not allowed.');
    if (TEST) { global.nexusTest.place = what; return; }
    if (what === 'program') return shell.showItemInFolder(process.execPath);
    return shell.openPath(app.getPath('userData')).then(() => {});
  },
  openLibrary: (rel) => shell.openPath(lib.abs(rel || '')).then(() => {}),
  openFile: async (rel) => { await open(lib.abs(rel)); remember({ rel, name: path.posix.basename(rel), kind: kindOf(rel) }); },
  openExternalPath: async (p) => { await open(p); if (!isShell(p)) remember({ path: p, name: path.basename(p), kind: fs.statSync(p).isDirectory() ? 'folder' : kindOf(p) }); },
  /** Take one thing off the list of recent things, or everything. The file itself stays. */
  forget: (key) => store.update((d) => { d.recents = key ? d.recents.filter((r) => (r.rel ?? r.path) !== key) : []; }),
  remember: (rel, kind) => remember({ rel, name: path.posix.basename(rel), kind }),
  relOf: (abs) => lib.rel(abs),
  togglePin: (rel) => store.update((d) => { d.pins = d.pins.includes(rel) ? d.pins.filter((x) => x !== rel) : [rel, ...d.pins]; }),
  pinned: async () => (await Promise.all(store.data.pins.map((r) => lib.entry(lib.abs(r), r).catch(() => null)))).filter(Boolean),
  pickFiles: (kind) => pick({ properties: ['openFile', 'multiSelections'], filters: kind === 'photos' ? [{ name: 'Images, videos and .zip', extensions: ['zip', 'mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'avif', 'svg', 'jfif'] }] : [] }),
  pickFolder: () => pick({ properties: ['openDirectory', 'multiSelections'] }),
  import: (paths, dest) => lib.importPaths(paths, dest),

  // gallery
  albums: async () => (await lib.albums()).filter((a) => !leftOut(a.rel)),
  /** Leave a folder, and everything in it, out of Pictures. The files stay where they are. */
  leaveOut: (rel, on) => {
    if (!rel) return;
    store.update((d) => {
      d.leftOut = d.leftOut.filter((x) => x !== rel); if (on) d.leftOut.push(String(rel));
      const from = d.settings.home.photosFrom; if (on && (from === rel || from.startsWith(rel + '/'))) d.settings.home.photosFrom = '*';
    });
  },
  /** Every folder with pictures somewhere inside it, for choosing which to leave out. */
  pictureFolders: async () => {
    const n = new Map();
    for (const f of await lib.walk()) if (f.kind === 'image' || f.kind === 'video') for (let d = path.posix.dirname(f.rel); d !== '.'; d = path.posix.dirname(d)) n.set(d, (n.get(d) || 0) + 1);
    return [...n].filter(([rel]) => rel !== 'Pictures' && !leftOut(rel)).map(([rel, count]) => ({ rel, count })).sort((a, b) => a.rel.localeCompare(b.rel));
  },
  /** Keep a folder out of "All pictures", and so off the home page, while it stays under Folders. */
  skipInAll: (rel, on) => store.update((d) => { d.notInAll = rel === null ? [] : d.notInAll.filter((x) => x !== rel); if (rel && on) d.notInAll.push(String(rel)); }),
  /** Whether the pictures inside a blurred folder are blurred too. */
  blurInside: (rel, on) => store.update((d) => { d.blurInside = d.blurInside.filter((x) => x !== rel); if (on) d.blurInside.push(String(rel)); }),
  veil: (rel, on) => store.update((d) => { d.veiled = d.veiled.filter((x) => x !== rel); if (on) d.veiled.push(String(rel)); }),
  /** A thumbnail of the person's own: `from` is a picture in the library, null asks for a file, and false goes back to the usual one. */
  setCover: async (rel, from = null) => {
    const icon = from === false ? null : from ? await takeIcon(lib.abs(from)) : await api.pickIcon();
    if (!icon && from !== false) return false;
    const old = store.data.covers[rel];
    store.update((d) => { const { [rel]: _, ...rest } = d.covers; d.covers = icon ? { ...rest, [rel]: icon } : rest; });
    if (old) fsp.rm(dataDir('icons', old), { force: true }).catch(() => {});
    return true;
  },
  album: (rel) => lib.album(rel, store.data.settings.numbering),
  /** Every picture in the library, the newest here first. A copied picture keeps its old date, so when it arrived counts too. */
  photos: async () => { const at = (f) => Math.max(f.mtime, f.ctime || 0); return (await lib.walk()).filter((f) => (f.kind === 'image' || f.kind === 'video') && !leftOut(f.rel) && !store.data.notInAll.some((v) => f.rel.startsWith(v + '/'))).sort((a, b) => at(b) - at(a)); },
  /** Random pictures. The same seed gives the same ones, so they stay put while files come and go. */
  somePhotos: async (n, from = '*', seed = '') => (await api.photos()).filter((f) => f.kind === 'image' && !f.cloud && !veiled(f.rel) && (from === '*' || path.posix.dirname(f.rel) === (from || '.') || (from && f.rel.startsWith(from + '/'))))
    .map((f) => [crypto.createHash('md5').update(seed + f.rel).digest('hex'), f]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([, f]) => f),
  importPhotos: async (paths, dest) => {
    const zips = paths.filter((p) => /\.zip$/i.test(p)), rest = paths.filter((p) => !/\.zip$/i.test(p));
    let last = null;
    for (const z of zips) {
      const r = await lib.unzip(z, 'Pictures', (n, of) => { if (n % 10 === 0 || n === of) broadcast('unzip', { name: path.basename(z), n, of }); });
      last = r.rel;
      if (store.data.settings.keepZips && !lib.contains(z)) await lib.importPaths([z], 'Files/Zip archives');
    }
    if (rest.length) { await lib.importPaths(rest, dest || 'Pictures/Loose photos'); last ??= dest || 'Pictures/Loose photos'; }
    return last;
  },
  unzipHere: async (rel, dest) => (await lib.unzip(lib.abs(rel), dest, (n, of) => broadcast('unzip', { name: path.posix.basename(rel), n, of }))).rel,

  // documents
  docs: () => lib.docs(),
  fonts: () => bar.fonts(),
  docFolders: () => lib.docFolders(),
  newDoc: (name, body, as, where) => lib.createDoc(name, body, (as || store.data.settings.docType) === 'txt' ? 'txt' : 'html', where || 'Documents'),
  /** From plain text to a document with formatting. Nothing is lost that way, so the text file goes to the Recycle Bin. */
  formatDoc: async (rel, html) => {
    const old = lib.own(rel), to = await lib.createDoc(path.parse(old).name, html, 'html', path.posix.dirname(rel));
    await shell.trashItem(old); repoint(rel, to); lib.fresh();
    return to;
  },
  /** Whether a picture moves. A GIF counts as moving; a .webp says so at its start. */
  moves: async (rel) => {
    if (extOf(rel) !== 'webp') return extOf(rel) === 'gif';
    const f = await fsp.open(lib.abs(rel)); try { const b = Buffer.alloc(21); await f.read(b, 0, 21, 0); return b.toString('latin1', 12, 16) === 'VP8X' && !!(b[20] & 2); } finally { await f.close(); }
  },
  readDoc: async (rel) => { const d = await lib.readDoc(rel); if (d.type !== 'external') remember({ rel, name: path.posix.basename(rel), kind: 'doc' }); return d; },
  writeDoc: (rel, type, body, crlf) => lib.writeDoc(rel, type, body, crlf),
  exportDoc: async (name, format, body) => {
    const label = { pdf: 'PDF', docx: 'Word document', md: 'Markdown', html: 'Web page', txt: 'Plain text' }[format];
    if (!label) throw new Error('Unknown format.');
    const file = TEST ? path.join(TEST, `export.${format}`) : (await saveDialog( { defaultPath: path.join(app.getPath('documents'), `${safeName(name)}.${format}`), filters: [{ name: label, extensions: [format] }] })).filePath;
    if (!file) return null;
    let out = body;
    if (format === 'html') out = docHtml(name, body);
    if (format === 'docx') {
      const { HTMLtoDOCX } = await import('@turbodocx/html-to-docx').then((m) => ({ HTMLtoDOCX: m.default?.default || m.default || m }));
      const marked = body.replace(/<li[^>]*data-checked="(true|false)"[^>]*>\s*<label>[\s\S]*?<\/label>\s*<div>\s*<p>/g, (_, c) => `<li><p>${c === 'true' ? '☑' : '☐'} `).replace(/<\/p>\s*<\/div>\s*<\/li>/g, '</p></li>');
      out = Buffer.from(await HTMLtoDOCX(marked, null, { title: name, font: 'Calibri', table: { row: { cantSplit: true } } }));
    }
    if (format === 'pdf') {
      const tmp = path.join(app.getPath('temp'), `nexus-${id()}.html`);
      await fsp.writeFile(tmp, docHtml(name, body));
      const w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
      try { await w.loadFile(tmp); out = await w.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, margins: { top: 0.8, bottom: 0.8, left: 0.8, right: 0.8 } }); }
      finally { w.destroy(); await fsp.unlink(tmp).catch(() => {}); }
    }
    await fsp.writeFile(file, out);
    return file;
  },

  // search and tasks
  search: (q) => {
    const apps = store.data.apps.map((a) => ({ id: a.id, name: a.name, path: a.target, kind: 'app', source: 'shortcut', icon: a.icon || a.auto }));
    const tasks = store.data.tasks.map((t) => ({ id: t.id, name: t.text, path: '', kind: 'task', source: 'task' }));
    return { hits: index.query(String(q), [...apps, ...tasks, ...programs.entries]), building: index.building };
  },
  refreshPrograms: () => { readPrograms(20000).catch(console.error); },
  /** What the search of Windows itself finds: files anywhere it looks, by name and by what is in them. */
  searchWindows: async (q) => {
    const list = TEST && global.nexusTest.indexed ? global.nexusTest.indexed : win32 ? await winsearch.ask('find', String(q).slice(0, 200)) : [], words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
    return list.filter((f) => !/\\Start Menu\\/i.test(f.path)).map((f) => { const low = (f.name || '').toLowerCase(), kind = f.folder ? 'folder' : kindOf(f.path); return { name: f.name || path.basename(f.path), path: f.path, kind, source: 'windows', score: f.inside ? 28 : low.startsWith(words.join(' ')) ? 68 : words.every((w) => low.includes(w)) ? 52 : 40 }; });
  },
  winSetting: (uri) => { if (!/^ms-settings:[\w-]*$/.test(uri)) throw new Error('Not allowed.'); if (TEST) { global.nexusTest.setting = uri; return; } return shell.openExternal(uri); },
  openHit: async (p) => { await open(p); },
  webSearch: (q, engine) => { countDay(); return openWeb(web.searchUrl(store.data.settings, q, engine)); },
  pickBrowser: async () => { const [f] = await pick({ properties: ['openFile'], filters: [{ name: 'Programs', extensions: ['exe'] }] }); if (f) store.update((d) => { d.settings.browser = f; }); },
  tasks: (tasks) => store.update((d) => { d.tasks = tasks.slice(0, 500).map((t) => ({ id: t.id || id(), text: String(t.text).slice(0, 500), done: !!t.done })); }),
};

more = require('./more')({
  openWeb: (u) => openWeb(u), openWindows, starts, iconColor, registerKeys: () => registerKeys(),
  TEST, ICON, dataDir, id, broadcast, send, shownIcon, guard, page, webPreferences, showMain, inUse, desktop, ps: bar.ps,
  get store() { return store; }, get freeze() { return freeze; }, lib: () => lib, api: () => api, mainWin: () => mainWin, quitting: () => quitting, dialogs: () => dialogs,
  lower: () => { if (desktop() && raised) { raised = false; win32?.bottom(mainWin); } },
});
Object.assign(api, more.api);

const WANTS_EVENT = new Set(['freezeInfo', 'pageFailed']);
const FROZEN_OK = new Set(['pageFailed', 'state', 'flushed', 'freezeInfo', 'unfreeze', 'info', 'writeDoc', 'system']);
ipcMain.handle('nexus', async (ev, name, args) => {
  try {
    if (!ev.senderFrame?.url.startsWith('nexus://app/') || !Object.hasOwn(api, name)) throw new Error('Not allowed.');
    if (freeze.on && !FROZEN_OK.has(name)) throw new Error('The screen is frozen.');
    return { value: await (WANTS_EVENT.has(name) ? api[name](ev, ...args) : api[name](...args)) };
  } catch (e) {
    const nice = { ENOENT: 'That file or folder no longer exists.', EBUSY: 'Another program is using that file.', EPERM: 'Windows did not allow that. The file may be open in another program.', ENOSPC: 'The disk is full.' };
    return { error: nice[e.code] || e.message };
  }
});
