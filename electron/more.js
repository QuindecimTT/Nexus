// What came with 2.0: the panels that open over everything (launcher, Start, window switcher, clipboard, notifications),
// spaces, hot corners, what is playing, weather, timers and the storage map. `n` is what main.js lends it.
const { app, BrowserWindow, screen, desktopCapturer, Notification, net, shell, powerMonitor } = require('electron');
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const { spawn } = require('child_process');
const win32 = require('./win32'), keys = require('./keys'), helper = require('./helper'), sizes = require('./sizes');
const { Clips } = require('./clips'), used = require('./used'), { Spotify } = require('./spotify'), { familyOf } = require('./winsearch');
const { LOOK, lookOf } = require('./store');

module.exports = (n) => {
  const { TEST, dataDir, id, broadcast, send, shownIcon } = n, S = () => n.store.data.settings, test = () => global.nexusTest || {};
  /** What Windows says is playing. When it says nothing, or takes long, the window of Spotify still carries the name of its song. */
  let asking = null, mediaFault = ''; const diary = require('./alive').diary(dataDir('media.log'));
  async function heard() {
    asking ||= (win32 ? helper.ask('media') : Promise.resolve(null)).then((m) => ({ m }), (e) => ({ e })).then((r) => { asking = null; const t = r.e?.message || ''; if (t !== mediaFault) { mediaFault = t; diary(t || 'Windows answers again.'); } return r; });
    const { m, e } = await Promise.race([asking, new Promise((ok) => setTimeout(ok, 3000, {}))]);
    if (m?.playing) return m;
    const w = n.openWindows().find((x) => /\\spotify\.exe$/i.test(x.exe) && / - /.test(x.title)); // it is only called Spotify while it is paused
    if (w) { const i = w.title.indexOf(' - '); return { app: 'Spotify.exe', title: w.title.slice(i + 3), artist: w.title.slice(0, i), album: '', art: null, playing: true, pos: 0, len: 0, age: 0, next: true, prev: true, seek: false }; }
    if (e) throw e;
    return m || null;
  }
  const MODES = ['launcher', 'start', 'switcher', 'clips', 'notices'];
  let over, mode = null, before = null, sw = null, soon = null, clips, busy = { covered: false, game: false }, away = 0, shown = null, up = 0, late = null, took = 0, fromGame = false;

  // ───────────── the window that opens over everything
  function create() {
    over = new BrowserWindow({ width: 800, height: 600, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, show: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, thickFrame: false, roundedCorners: false, icon: n.ICON, title: 'Nexus panels', webPreferences: { ...n.webPreferences, backgroundThrottling: false } });
    n.guard(over); over.loadURL(n.page('over'));
    over.webContents.on('did-finish-load', () => over.webContents.setZoomFactor(S().textSize));
    over.webContents.on('before-input-event', (e, i) => { if (i.key === 'Escape' && Date.now() < notOurs) e.preventDefault(); });
    over.webContents.on('render-process-gone', () => { mode = null; over.hide(); over.reload(); });
    const me = over, lost = () => {
      if (me !== over || !mode || me.isDestroyed() || me.isFocused() || !win32 || win32.inFront(me) || n.dialogs()) return;
      // Something else took the keyboard right as the panel opened. Take it back once, unless it was a click.
      // With Start that can happen a few times in a row: a full-screen game that steps aside pushes another window forward.
      if ((mode === 'start' ? took < 6 && Date.now() - shown.at < 2000 : !took && Date.now() - shown.at < 900) && !win32.mouseDown()) { took++; win32.raise(me); me.focus(); return setTimeout(lost, 150); }
      hide(false);
    };
    over.on('blur', () => setTimeout(lost, 90));
    over.on('close', (e) => { if (!n.quitting()) { e.preventDefault(); hide(); } });
  }
  const visible = () => !!mode;
  /** What went wrong with the keys, without anything that was typed, in case it has to be looked up. */
  function trouble(text) { try { const f = dataDir('keys.log'); if (fs.existsSync(f) && fs.statSync(f).size > 40000) fs.rmSync(f); fs.appendFileSync(f, `${new Date().toISOString()} ${text}\n`); } catch {} if (TEST) (test().trouble ||= []).push(text); }
  function renewOver() { const old = over; mode = null; create(); if (old && !old.isDestroyed()) old.destroy(); }
  /** The page says when a panel is really there. If it does not, the window is made again, and after that Windows opens its own Start. */
  function certain(what, extra, again, waited) {
    clearTimeout(late); const at = shown.at;
    late = setTimeout(async () => {
      if (!mode || shown.at !== at || up === at) return;
      // A game can leave so little for the rest of the computer that the answer is only late. Ask the page itself before giving up on it.
      const there = await Promise.race([over.webContents.executeJavaScript("!!document.querySelector('.over')").catch(() => false), new Promise((ok) => setTimeout(ok, 900, null))]);
      if (!mode || shown.at !== at || up === at) return;
      if (there) { up = at; return; }
      if (there === false && !waited) return certain(what, extra, again, true); // it listens, and is only not finished
      trouble(`${what} did not show${again ? ' again' : ''}`);
      if (!again) { renewOver(); show(what, extra, true); } else { hide(); if (what === 'start') n.api().panel('start'); }
    }, again ? 4000 : 1500);
  }
  function show(what, extra = {}, again = false) {
    if (n.freeze.on) return;
    if (!over || over.isDestroyed()) create();
    clearTimeout(soon);
    if (!mode) { before = win32 && !win32.startInFront() ? win32.frontId() : null; // going back to the Start of Windows would open it again
       fromGame = rest; }
    mode = what;
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    over.setBounds(d.bounds); over.webContents.setZoomFactor(S().textSize);
    over.showInactive(); win32?.topmost(over); over.focus(); win32?.raise(over); win32?.topmost(over);
    took = 0; shown = { mode: what, at: Date.now(), ...extra }; send(over, 'over', shown); certain(what, extra, again);
  }
  /** `back` gives the keyboard to the window that had it before. */
  function hide(back = true) {
    clearTimeout(soon); if (!mode) return; mode = null; sw = null; away = Date.now();
    send(over, 'over', { mode: null });
    setTimeout(() => { if (!mode && !over.isDestroyed()) over.hide(); }, S().motion === 'off' ? 0 : 130);
    if (back && before) { if (fromGame) win32?.activate(before); else win32?.focus(before); } // a full-screen game minimized itself, so it is opened again
  }
  const toggle = (what) => (mode === what ? hide() : what === 'switcher' ? openSwitcher() : show(what));

  // ───────────── switching windows
  async function windowList() {
    const list = await n.api().windows(), me = { id: 'nexus', title: 'Nexus', name: 'Your desktop', nexus: true, exe: '', icon: null };
    if (!n.desktop()) return list;
    return n.inUse(n.mainWin()) || (win32 && before === null && win32.inFront(n.mainWin())) ? [me, ...list] : [...list, me];
  }
  async function openSwitcher(step = 0, hold = false) {
    const list = await windowList(); if (!list.length) return hold ? undefined : show('switcher', { list: [], index: 0 });
    // Held with Alt+Tab, a quick press only goes to the window before, without showing anything.
    const start = (((list[0].front || list[0].nexus ? 0 : -1) + step) % list.length + list.length) % list.length;
    sw = { list, at: start, hold };
    clearTimeout(soon); soon = setTimeout(() => sw && show('switcher', { list: sw.list, index: sw.at, hold }), hold && !S().tabStays ? 130 : 0);
  }
  function stepSwitcher(d) {
    if (!sw) return opening ? (pending += d) : void openTab(d);
    sw.at = (sw.at + d + sw.list.length) % sw.list.length; send(over, 'overAt', sw.at);
  }
  let opening = false, pending = 0, ended = false;
  async function openTab(d) { opening = true; pending = 0; ended = false; letGo = false; try { await openSwitcher(d, true); } finally { opening = false; } if (letGo && sw) sw.hold = false; if (pending) stepSwitcher(pending); if (ended) commit(); }
  function commit() { if (opening) { ended = true; return; } if (!sw) return; const w = sw.list[sw.at]; hide(!w); sw = null; clearTimeout(soon); if (w) goTo(w.id); }
  function goTo(wid) { if (TEST) test().went = wid; if (wid === 'nexus') return n.showMain(); n.lower(); n.api().windowDo(wid, 'activate'); }

  // ───────────── keys and corners, while Nexus is the desktop
  let shutTab = false, letGo = false; // letGo: Alt came up before the switcher was there
  function startKey() {
    try {
      if (mode === 'start' && over && !over.isDestroyed() && over.isVisible() && up === shown.at) return hide(); // it is really there, so the same key closes it
      if (Date.now() - away > 120) { show('start'); onlyOurs(); }
    } catch (e) { trouble('Start: ' + e.message); mode = null; n.api().panel('start'); }
  }
  /** Should the Start of Windows come up as well, taking the keyboard from it closes it again. */
  let notOurs = 0; // until then an Escape is meant for the Start of Windows
  function onlyOurs(tries = 20, asked = 0) {
    if (!win32 || mode !== 'start' || !over || over.isDestroyed() || !tries) return;
    if (over.isVisible() && win32.startInFront() && !win32.mouseDown()) {
      if (asked % 4 === 1) { notOurs = Date.now() + 250; win32.closeStart(); } // asking for the keyboard was not enough, and while it is still opening it does not hear the key
      win32.raise(over); over.focus(); win32.topmost(over); asked++;
      if (asked < 3 || tries === 1) trouble(`Windows opened its Start too, so it was closed (${asked}${win32.startInFront() ? ', still there' : ''})`);
    }
    setTimeout(onlyOurs, 75, tries - 1, asked);
  }
  function onKey(k) {
    if (n.freeze.on) return;
    if (k === 'start') return startKey();
    if (k === 'tab' || k === 'tabback') {
      if (shutTab) return; // still the same press, repeated by the keyboard
      if (sw && !sw.hold && S().tabStays) { shutTab = true; return hide(); } // it was left open, so the same keys close it
      stepSwitcher(k === 'tab' ? 1 : -1);
    }
    if (k === 'tabend') { shutTab = false; if (!S().tabStays) commit(); else if (sw) sw.hold = false; else if (opening) letGo = true; }
    if (k === 'tabcancel') { shutTab = false; sw = null; hide(); }
  }
  function listen() { const s = S(), on = n.desktop() && !!win32; keys.listen({ win: on && s.winKey && (!rest || s.gameStart), tab: on && s.altTab && !rest }, onKey, on && rest); }
  let rested = 0, lastCorner = '';
  function corners() {
    const s = S(); if (!n.desktop() || n.freeze.on || busy.game || !Object.values(s.hot).some(Boolean)) return;
    const p = screen.getCursorScreenPoint(), b = screen.getDisplayNearestPoint(p).bounds, x = p.x <= b.x + 1 ? 'l' : p.x >= b.x + b.width - 2 ? 'r' : '', y = p.y <= b.y + 1 ? 't' : p.y >= b.y + b.height - 2 ? 'b' : '', at = x && y ? y + x : '';
    if (!at) { lastCorner = ''; rested = 0; return; }
    if (at === lastCorner || (win32 && win32.mouseDown())) return; // once per visit, and never while dragging something
    if (++rested < 3) return;
    lastCorner = at; rested = 0; const what = s.hot[at]; if (what) corner(what);
  }
  function corner(what) { if (TEST) test().corner = what; if (what === 'desktop') return n.api().showDesktop(); if (what === 'space') return api.nextSpace(1); if (what === 'nexus') return n.showMain(); if (what === 'freeze') return n.api().freeze(); if (MODES.includes(what)) toggle(what); }
  /** Moving backgrounds rest while something covers them, and a game gets the keyboard and the corners to itself. */
  let told = null; // a window made anew has to hear it again
  function look() {
    const m = n.mainWin(); if (!win32 || !m || m.isDestroyed()) return;
    const f = win32.fullScreen(), d = screen.getDisplayMatching(m.getBounds()), px = (r) => screen.dipToScreenRect(null, r), holds = (r) => { const o = px(r); return f && f.l <= o.x + 9 && f.t <= o.y + 9 && f.r >= o.x + o.width - 9 && f.b >= o.y + o.height - 9; };
    const now = { covered: n.freeze.on || !!holds(d.workArea), game: !!f && !f.max && screen.getAllDisplays().some((x) => holds(x.bounds)) };
    if (now.covered !== busy.covered || told !== m) send(m, 'covered', now.covered); told = m; busy = now;
  }

  // ───────────── keys rest while a game is in front, so every key reaches it
  let rest = false;
  function checkGame(now) {
    const s = S(); if (n.freeze.on) return;
    let f = TEST && test().inFront, full = f?.full;
    if (!f && win32) { f = win32.fullScreen(); full = !!f && !f.max && screen.getAllDisplays().some((d) => { const o = screen.dipToScreenRect(null, d.bounds); return f.l <= o.x + 2 && f.t <= o.y + 2 && f.r >= o.x + o.width - 2 && f.b >= o.y + o.height - 2; }); }
    // Halfway through an Alt+Tab of Windows, its own switcher is in front. Wait until Alt is up before taking the keys back.
    const next = !!s.keysRest && !!f && used.isGame(f.exe, full, s.gameApps); if (next === rest || (!next && !now && win32?.altDown())) return;
    rest = next; n.registerKeys(); listen();
  }

  const spotify = new Spotify({ n, win32 });

  // ───────────── the programs used last
  let front = null, frontExe = '';
  /** Asks Windows which program is in use, and only looks further when that changed. */
  function noteUse() {
    if (n.freeze.on) return;
    if (win32) { const id = win32.frontId(); if (id === front) return; front = id; }
    const exe = n.openWindows().find((w) => w.front)?.exe || '', now = [frontExe, exe].filter((x, i, l) => x && l.indexOf(x) === i); if (exe === frontExe) return; frontExe = exe;
    if (now.length) n.store.quietly((d) => { for (const x of now) if (used.counts(x, process.execPath)) d.usedApps = used.noted(d.usedApps, x); });
  }
  const files = new Map(), colors = new Map(), tick = () => new Promise(setImmediate);
  /** Which file each installed program starts. Reading them takes a moment, so it is done in small steps and once. */
  async function installed() {
    const map = new Map(); let i = 0;
    for (const p of n.api().programs()) {
      if (!files.has(p.path)) { if (++i % 12 === 0) await tick(); files.set(p.path, n.starts({ target: p.path, args: '' })); }
      const fam = /^shell:AppsFolder\\([^!]+)!/i.exec(p.path)?.[1].toLowerCase(); if (fam && !map.has(fam)) map.set(fam, p);
      const s = files.get(p.path), k = used.low(s.exe); if (/\.exe$/.test(k) && !s.args.trim() && !map.has(k)) map.set(k, p);
    }
    const get = map.get.bind(map); map.get = (k) => get(k) || get(familyOf(k)); return map;
  }
  async function recentList(max = 12) {
    const d = n.store.data;
    return used.recentApps({ apps: d.apps, used: d.usedApps.filter((u) => fs.existsSync(u.exe)), off: d.usedOff, windows: n.openWindows(), starts: n.starts, programs: await installed(), max });
  }

  // ───────────── timers
  const alarms = new Map();
  function arm() { for (const t of alarms.values()) clearTimeout(t); alarms.clear(); for (const t of n.store.data.timers) alarms.set(t.id, setTimeout(() => ring(t), Math.max(0, Math.min(2 ** 31 - 1, t.end - Date.now())))); }
  function ring(t) {
    if (t.end - Date.now() > 1000) return arm();
    n.store.update((d) => { d.timers = d.timers.filter((x) => x.id !== t.id); }); alarms.delete(t.id); broadcast('ring', t);
    if (TEST) test().rang = t; else if (Notification.isSupported()) { const x = new Notification({ title: t.label || 'Time is up', body: t.label ? 'Time is up.' : `Your ${Math.round(t.len / 60) || 1} minute timer has ended.`, icon: n.ICON }); x.on('click', () => n.showMain({ page: 'home' })); x.show(); }
  }

  // ───────────── weather, from Open-Meteo, which needs no account
  const skies = new Map();
  async function json(url) { const r = await net.fetch(url, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error('The weather service did not answer.'); return r.json(); }
  const host = (k) => (TEST && process.env.NEXUS_TEST_WEATHER) || `https://${k}.open-meteo.com`;

  const api = {
    // panels
    over: (what) => { if (!MODES.includes(what)) throw new Error('Not allowed.'); toggle(what); },
    closeOver: (back) => hide(back !== false),
    overAt: (i) => { if (sw && sw.list[i]) sw.at = i; },
    switchTo: (wid) => { hide(false); goTo(String(wid)); },
    windowList,
    /** Small pictures of the open windows, by their id. */
    shots: async () => {
      if (TEST && test().shots) return test().shots;
      const l = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 900, height: 600 }, fetchWindowIcons: false }).catch(() => []);
      return Object.fromEntries(l.filter((s) => !s.thumbnail.isEmpty()).map((s) => [s.id.split(':')[1], `data:image/jpeg;base64,${s.thumbnail.toJPEG(82).toString('base64')}`]));
    },
    screens: () => { const main = screen.getPrimaryDisplay().id; return screen.getAllDisplays().map((d, i) => ({ id: String(d.id), name: `Screen ${i + 1}`, main: d.id === main, w: d.workArea.width, h: d.workArea.height })); },
    /** Put a window on a part of a screen. `z` is in parts of that screen: { x, y, w, h } from 0 to 1. */
    placeWindow: (wid, sid, z) => {
      const d = screen.getAllDisplays().find((x) => String(x.id) === String(sid)) || screen.getDisplayMatching(n.mainWin().getBounds()), a = d.workArea, c = (v) => Math.max(0, Math.min(1, +v || 0));
      const l = Math.round(a.x + a.width * c(z.x)), t = Math.round(a.y + a.height * c(z.y)), r = { x: l, y: t, width: Math.round(a.x + a.width * c(z.x + z.w)) - l, height: Math.round(a.y + a.height * c(z.y + z.h)) - t };
      if (r.width < 60 || r.height < 60) throw new Error('That place is too small.');
      if (TEST) test().placed = [wid, r];
      if (!win32) return; if (c(z.w) === 1 && c(z.h) === 1) { win32.place(wid, screen.dipToScreenRect(null, { ...r, width: Math.round(r.width * .7), height: Math.round(r.height * .7) })); win32.maximize(wid); } else win32.place(wid, screen.dipToScreenRect(null, r));
    },
    /** The same for the window that was in use before the panel opened. */
    placeLast: (z) => { const w = before, l = w && (TEST && !win32 ? [{ id: w }] : win32.windows()).find((x) => x.id === w); if (!l) throw new Error('No window was in use.'); const c = win32 ? win32.bounds(w) : { x: 0, y: 0, width: 9, height: 9 }, d = win32 ? screen.getDisplayMatching(screen.screenToDipRect(null, c)) : screen.getPrimaryDisplay(); hide(false); api.placeWindow(w, d.id, z); win32?.focus(w); },
    /** Open something found by a search, from a panel. */
    openFound: async (h) => {
      hide(false);
      if (h.source === 'shortcut') return n.api().launch(h.id);
      if (h.source === 'task') return n.showMain({ page: 'home' });
      if (h.path && h.kind !== 'app') { const rel = n.lib().rel(h.path); if (rel !== null && ['folder', 'doc', 'image', 'video', 'audio'].includes(h.kind)) return n.showMain({ hit: { ...h, rel } }); }
      n.lower(); return n.api().openExternalPath(h.path);
    },
    recentApps: async () => Promise.all((await recentList()).map(async ({ app, exe = n.starts(app).exe, path: p, ...x }) => {
      const auto = app ? app.auto : await n.shownIcon(exe).catch(() => null), pic = app?.icon || auto;
      if (pic && !colors.has(pic)) colors.set(pic, n.iconColor(pic));
      return { ...x, exe, icon: app?.icon || null, auto, zoom: app?.zoom || 1, color: app?.color || colors.get(pic) || null };
    })),
    /** Goes to the program when it is open, and starts it otherwise. */
    openRecent: async (key) => {
      const r = (await recentList(60)).find((x) => x.key === key); if (!r) throw new Error('That program is no longer there.');
      hide(false); if (r.app) return n.api().launch(r.app.id);
      if (r.open) return goTo(r.open);
      if (/^shell:/i.test(r.path)) { n.lower(); return n.api().openExternalPath(r.path); }
      n.lower(); await shell.openPath(r.path).then((bad) => { if (bad) throw new Error(bad); });
    },
    /** Takes one program off the list, or all of them. The programs themselves stay. */
    forgetApp: async (key) => {
      const l = (await recentList(60)).filter((x) => !key || x.key === key), at = Date.now();
      n.store.quietly((d) => { if (!key) d.usedApps = []; const gone = new Set(l.map((x) => x.key)); d.usedOff = Object.fromEntries([...Object.entries(d.usedOff), ...[...gone].map((k) => [k, at])].slice(-80)); });
    },
    overUp: (at) => { up = at; },
    /** A page that was just made may have missed what to show. */
    overReady: () => { if (mode) send(over, 'over', shown); },
    openPage: (route) => { hide(false); n.showMain(route); },
    programIcon: (p) => shownIcon(String(p)).catch(() => null),

    // what was copied
    clips: () => clips.list.map(({ text, ...c }) => ({ ...c, ...(text !== undefined && { text: text.slice(0, 1500), length: text.length }) })),
    clipTake: async (cid, paste) => {
      await clips.take(String(cid), (files) => (win32 ? n.ps(`Set-Clipboard -LiteralPath (ConvertFrom-Json $env:NEXUS_CLIP)`, { NEXUS_CLIP: JSON.stringify(files) }) : Promise.resolve(void (test().files = files))));
      clips.count = win32?.copies() ?? null; if (TEST) test().pasted = paste ? cid : null;
      hide(true); if (paste && win32) setTimeout(() => win32.chord([0x11, 0x56]), 260);
    },
    clipPin: (cid) => clips.pin(String(cid)), clipRemove: (cid) => clips.remove([String(cid)]), clipClear: () => clips.clear(),

    // what is playing
    playing: async () => { const m = TEST && 'playing' in test() ? test().playing : await heard(); return m && { ...m, like: spotify.about(m) }; },
    playLike: (m) => spotify.like(m),
    spotifyConnect: (client) => spotify.connect(client),
    spotifyLeave: () => n.store.update((d) => { d.spotify = null; }),
    /** Hands what was typed to the search of Windows. */
    windowsSearch: async (q) => { const text = String(q).slice(0, 100); hide(false); if (TEST) test().handed = text; await n.api().panel('search'); if (win32) { await new Promise((ok) => setTimeout(ok, 750)); if (win32.inUseBeside(n.mainWin()) === 'panel') win32.write(text); } },
    playDo: async (what, arg = '') => { if (!['play', 'next', 'prev', 'seek'].includes(what)) throw new Error('Not allowed.'); if (TEST && test().playing) { test().played = [what, arg]; if (what === 'play') test().playing.playing = !test().playing.playing; return; } if (!(await helper.ask('do', what, arg).catch(() => false)) && what !== 'seek') return n.api().media(what); },
    /** Bring the program that is playing to the front. */
    playShow: async (aumid) => { const key = String(aumid).toLowerCase().replace(/\.exe$/, ''), w = (await n.api().windows()).find((x) => x.name && (key.includes(x.name.toLowerCase()) || x.name.toLowerCase().includes(key))); if (w) goTo(w.id); else throw new Error('That program has no window open.'); },

    // notifications
    notices: (ask) => (TEST && test().notices ? test().notices : win32 ? helper.ask('notices', ask ? 'ask' : 'look') : { may: 'Denied', list: [] }),
    clearNotice: (nid) => { if (TEST && test().notices) { test().notices.list = nid === 'all' ? [] : test().notices.list.filter((x) => x.id !== nid); return; } return helper.ask('clear', nid === 'all' ? 'all' : String(+nid)); },
    openNotice: (aumid) => { hide(false); n.lower(); if (TEST) { test().noticed = aumid; return; } if (/^[\w.!\-{}\\ ()+]+$/.test(aumid)) spawn('explorer.exe', ['shell:AppsFolder\\' + aumid], { detached: true, stdio: 'ignore' }).unref(); },
    noticeSettings: () => shell.openExternal('ms-settings:privacy-notifications'),

    // spaces: each remembers a look, a home page and which programs it shows
    useSpace: (sid) => {
      const d = n.store.data, to = d.spaces.find((x) => x.id === sid); if (!to || d.space === sid) return;
      n.store.update(() => { const from = d.spaces.find((x) => x.id === d.space); if (from) from.look = lookOf(d.settings); Object.assign(d.settings, structuredClone({ ...lookOf(d.settings), ...to.look })); d.space = sid; });
    },
    nextSpace: (by) => { const { spaces: l, space } = n.store.data; if (l.length > 1) api.useSpace(l[(l.findIndex((x) => x.id === space) + (by < 0 ? -1 : 1) + l.length) % l.length].id); },
    saveSpace: (s) => {
      const name = String(s.name || '').trim().slice(0, 24); if (!name) throw new Error('Give the space a name.');
      const d = n.store.data, was = d.spaces.find((x) => x.id === s.id), apps = Array.isArray(s.apps) ? s.apps.map(String) : null;
      if (!was && d.spaces.length >= 9) throw new Error('Nine spaces is the most. Remove one first.');
      const item = { id: was?.id || id(), name, glyph: String(s.glyph || 'star'), apps, look: was?.look || { ...structuredClone(lookOf(d.settings)), ...(s.look && Object.fromEntries(Object.entries(s.look).filter(([k]) => LOOK.includes(k)))) } };
      n.store.update(() => { if (was) Object.assign(was, item); else d.spaces.push(item); }); return item.id;
    },
    removeSpace: (sid) => { const d = n.store.data; if (d.spaces.length < 2) throw new Error('This is the only space.'); if (d.space === sid) api.useSpace(d.spaces.find((x) => x.id !== sid).id); n.store.update(() => { d.spaces = d.spaces.filter((x) => x.id !== sid); }); },

    /** Change one added widget, in whichever space it lives. */
    widgetSet: (wid, patch) => n.store.update((d) => { for (const h of [d.settings.home, ...d.spaces.map((s) => s.look.home)]) { const i = h.extra?.findIndex((x) => x.id === wid) ?? -1; if (i >= 0) h.extra = h.extra.map((x, k) => (k === i ? { ...x, ...patch, id: x.id, type: x.type } : x)); } }),

    // timers and weather
    addTimer: (len, label) => { len = Math.round(+len); if (!(len >= 1 && len <= 86400)) throw new Error('A timer can run for up to 24 hours.'); n.store.update((d) => { d.timers = [...d.timers, { id: id(), len, label: String(label || '').slice(0, 60), end: Date.now() + len * 1000 }].slice(-20); }); arm(); },
    stopTimer: (tid) => { n.store.update((d) => { d.timers = d.timers.filter((t) => t.id !== tid); }); arm(); },
    findCity: async (q) => ((await json(`${host('geocoding-api')}/v1/search?count=6&language=en&format=json&name=${encodeURIComponent(String(q).slice(0, 80))}`)).results || []).map((r) => ({ name: r.name, area: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude, us: r.country_code === 'US' })),
    weather: async (lat, lon) => {
      const key = `${(+lat).toFixed(2)},${(+lon).toFixed(2)}`, had = skies.get(key); if (had && Date.now() - had.at < 15 * 60000) return had;
      const w = await json(`${host('api')}/v1/forecast?latitude=${(+lat).toFixed(2)}&longitude=${(+lon).toFixed(2)}&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m&hourly=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=6`);
      const from = Math.max(0, w.hourly.time.findIndex((t) => t >= w.current.time.slice(0, 13)));
      const out = { at: Date.now(), now: { t: w.current.temperature_2m, feels: w.current.apparent_temperature, code: w.current.weather_code, day: !!w.current.is_day, wind: w.current.wind_speed_10m, wet: w.current.relative_humidity_2m }, hours: Array.from({ length: 13 }, (_, i) => i + from).filter((i) => w.hourly.time[i]).map((i) => ({ time: w.hourly.time[i], t: w.hourly.temperature_2m[i], code: w.hourly.weather_code[i], day: !!w.hourly.is_day[i] })), days: w.daily.time.map((d, i) => ({ date: d, code: w.daily.weather_code[i], hi: w.daily.temperature_2m_max[i], lo: w.daily.temperature_2m_min[i] })) };
      skies.set(key, out); return out;
    },

    // storage map
    sizesOf: (root) => { const r = path.resolve(String(root)); if (!fs.statSync(r).isDirectory()) throw new Error('That is not a folder.'); sizes.scan(r, (m) => send(n.mainWin(), 'sizes', m)); return r; },
    sizesStop: () => sizes.stop(),
    sizesAt: (root, p) => sizes.view(String(root), String(p)),
    /** Only to the Recycle Bin, and never a folder that Windows or Nexus needs. */
    sizesTrash: async (root, p) => {
      p = path.resolve(String(p)); const rel = n.lib().rel(p);
      if (rel !== null) await n.api().trash([rel]); else { if (n.lib().isProtected(p) || (process.platform === 'win32' && /^[a-z]:\\(windows|program files( \(x86\))?|programdata|users(\\[^\\]+)?|recovery|\$[^\\]*|[^\\]+\.sys)$/i.test(p)) || /^[a-z]:\\windows\\/i.test(p) || app.getPath('userData').startsWith(p)) throw new Error('Windows or Nexus needs that, so it stays.'); await shell.trashItem(p); }
      await sizes.gone(String(root), p);
    },
  };
  return {
    api, show, hide, toggle, visible, listen, corners, window: () => over,
    start() {
      for (const f of fs.readdirSync(dataDir('icons'))) if (f.startsWith('play-')) fs.rmSync(dataDir('icons', f), { force: true });
      helper.setup(dataDir('icons'));
      clips = new Clips({ dir: dataDir('clips'), pinned: n.store.data.clipPins, onChange: () => send(over, 'clips'), onPins: (l) => n.store.update((d) => { d.clipPins = l; }) });
      if (TEST) test().clips = clips; clips.tidy(); if (S().clips) clips.start();
      create(); arm(); keys.onTrouble(trouble); listen(); for (const e of ['resume', 'unlock-screen']) powerMonitor.on(e, () => keys.renew(onKey)); setInterval(corners, 90); setInterval(look, 1000); setInterval(noteUse, 1000); setInterval(checkGame, 150);
      if (TEST) Object.assign(test(), { onKey, corner, keys, page: () => over, note: (exe) => n.store.quietly((d) => { d.usedApps = used.noted(d.usedApps, exe); }), over: () => ({ mode, on: over.isVisible(), at: sw?.at }) });
    },
    renew: () => { hide(false); renewOver(); },
    resting: () => rest, checkGame,
    clipsOn: (on) => (on ? clips.start() : clips.stop()),
    stop() { keys.stop(); helper.stop(); clips?.stop(); clips?.list.filter((c) => !c.pin && c.kind === 'image').forEach((c) => { for (const x of ['.png', '-s.png']) fs.rmSync(path.join(clips.dir, c.key + x), { force: true }); }); },
  };
};
