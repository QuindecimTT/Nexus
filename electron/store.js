// Small JSON store with atomic writes. The frozen state is deliberately never part of it.
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  version: 3,
  settings: {
    // general
    name: '', clock24: false, seconds: false, startIn: 'dashboard', startPage: 'home', launchAtLogin: false, bootAs: 'sidebar', desktopMode: false, clickRaises: false, hideTaskbar: false,
    onClose: 'quit', afterLaunch: 'stay', confirmDelete: true,
    // look
    theme: 'nexus', plainLook: '', scene: 'prism', accent: 'ice', accentCustom: '', motion: 'full', glow: 1, glass: true, corners: 'round', textSize: 1, wallpaper: '', dim: 0.45, palette: '', autoColor: true, musicGlow: true, depth: true,
    // instead of Windows, while Nexus is the desktop
    winKey: true, altTab: true, tabStays: true, ownNotices: true, clips: true, hot: { tl: 'switcher', tr: '', bl: 'start', br: 'desktop' }, units: 'auto',
    // home page
    home: { layout: 'deck', launch: true, openBar: true, tray: true, desk: true, controls: true, note: true, system: true, tasks: true, calendar: true, spotlight: true, photosFrom: '*', photosAs: 'grid', photosCount: 20, recent: true, week: true, greeting: true, float: true, iconSize: 1, playing: true, places: {}, extra: [] },
    // sidebar
    sidebarSide: 'left', sidebarOffset: 0, sidebarOrb: false, sidebarAutoOrb: false, sidebarDisplay: 'primary', sidebarOnTop: true, sidebarAlways: false, sidebarHover: true, sidebarOpacity: 1, sidebarClock: true, sidebarApps: true, sidebarNav: true, sidebarOpen: true, sidebarPulse: true, sidebarMedia: true, railWide: false, railApps: true,
    // search and web
    searchFolders: null, // null = "not chosen yet", main.js fills in the usual folders
    searchContent: true, engine: 'google', engineUrl: '', browser: 'auto', searchMode: 'nexus',
    // files, gallery, documents
    files: { view: 'medium', sort: 'name', desc: false, group: 'none', hidden: false, ext: true, singleClick: false, thumbs: true, preview: false, folders: 'windows', dlSort: 'modified', dlDesc: true, dlGroup: 'date', tree: true, docsIn: 'nexus', autoplay: false },
    keepZips: true, pictures: 'folders', animate: false, seeHidden: false, tileSize: 190, numbering: 'auto', slideSeconds: 4,
    paper: 'dark', docFont: '', docSize: 16, spellcheck: true, pageWidth: 860, pageFill: true, docList: true, docType: 'html',
    // freeze
    freezeStyle: 'aurora', freezeText: '', freezeClock: true, freezeIdle: 0, freezeAuto: false,
    // shortcuts and updates
    keys: { toggle: 'Control+Alt+Space', freeze: 'Control+Alt+L', launcher: 'Alt+Space', clips: 'Control+Alt+V', switcher: '', space: 'Control+Alt+S' }, keysRest: true, gameStart: true, gameApps: [], updateOnStart: false,
  },
  pin: null, // { salt, hash } of the freeze passcode
  apps: [], // `page` is the id of the custom tab an icon lives on, or empty for Programs
  tabs: [], // sidebar tabs: { id, type, name, glyph, icon, target, hidden }
  links: [], // library folders on live sync with a real one: { rel, path }
  library: '', // where the library is, or empty for the usual place
  taskbarWas: null, // how the taskbar was before Nexus changed it
  note: '',
  spaces: [], // { id, name, glyph, apps, look }: apps are the icons it shows, or null for all; look is what LOOK lists. The one in use lives in settings
  space: '', // the one in use
  timers: [], // { id, len, label, end }
  clipPins: [], // copied things somebody wants to keep
  orb: null, // the middle of the circle on the screen: { x, y }
  synced: [], // folders of this computer shown under This PC: { id, name, path }
  pins: [], // library paths, or @id/... for synced folders
  veiled: [], // pictures and folders of pictures whose thumbnails are blurred
  blurInside: [], // blurred folders whose pictures are blurred as well once the folder is open
  notInAll: [], // folders that stay out of All pictures, but are still under Folders
  leftOut: [], // folders that never show up in Pictures or on the home page
  covers: {}, // thumbnails somebody chose: library path to file name in icons
  usedApps: [], // programs used last, in Nexus or outside of it: { exe, at }
  spotify: null, // { client, token }: the token only opens on this computer and for this person
  liked: [], // songs liked from here, for the heart
  usedOff: {}, // programs taken off that list, and when
  recents: [], // { path, rel, name, kind, at }
  tasks: [],
  days: {}, // how many things were opened per day, for the weekly chart
};

/** What a space remembers. */
const LOOK = ['theme', 'plainLook', 'scene', 'accent', 'accentCustom', 'wallpaper', 'dim', 'palette', 'autoColor', 'glow', 'home'];
const lookOf = (s) => structuredClone(Object.fromEntries(LOOK.map((k) => [k, s[k]])));
/** The spaces to begin with. The first is how Nexus looks now, and the others only differ in color. */
function firstSpaces(settings) {
  const make = (id, name, glyph, look) => ({ id, name, glyph, apps: null, look: { ...lookOf(settings), ...look } }), fresh = { wallpaper: '', palette: '', accentCustom: '' };
  return [make('main', 'Main', 'house', {}), make('work', 'Work', 'briefcase', { ...fresh, scene: 'abyss', accent: 'ice' }), make('gaming', 'Gaming', 'game', { ...fresh, scene: 'synth', accent: 'rose' }), make('relax', 'Relax', 'coffee', { ...fresh, scene: 'ember', accent: 'sun' })];
}

const PAGES = ['home', 'apps', 'files', 'pc', 'gallery', 'docs'];

/** Fill in anything a saved file does not have yet, one level into grouped settings. */
function mergeSettings(saved = {}) {
  const out = structuredClone(DEFAULTS.settings);
  for (const [k, v] of Object.entries(saved)) {
    if (!(k in out) || v === undefined) continue;
    if (k === 'files' && v.foldersFirst === false && !v.folders) out.files.folders = 'mixed'; // how it was called before 1.8
    if (out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = { ...out[k], ...v };
    else out[k] = v;
  }
  return out;
}

/** Built-in tabs are always there; they can only be renamed, moved or hidden. */
function mergeTabs(tabs = []) {
  const list = tabs.filter((t) => t && t.id);
  PAGES.forEach((id, i) => { if (!list.some((t) => t.id === id)) list.splice(i, 0, { id, type: 'page', name: '', glyph: '', icon: '', target: '', hidden: false }); });
  return list;
}

class Store {
  constructor(file) {
    this.file = file;
    this.data = structuredClone(DEFAULTS);
    for (const f of [file, file + '.bak']) {
      try {
        const saved = JSON.parse(fs.readFileSync(f, 'utf8'));
        this.data = { ...this.data, ...saved, settings: mergeSettings(saved.settings) };
        break;
      } catch (e) {
        // Keep an unreadable file for rescue instead of overwriting it.
        if (e.code !== 'ENOENT') { try { fs.copyFileSync(f, f + '.damaged'); } catch {} }
      }
    }
    delete this.data.frozen;
    this.data.tabs = mergeTabs(this.data.tabs);
    if (!this.data.spaces.length) { this.data.spaces = firstSpaces(this.data.settings); this.data.space = 'main'; }
  }

  update(fn) {
    fn(this.data);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 150);
    this.onChange?.();
  }

  /** Keeps something the interface does not show all the time, so nothing is drawn again. */
  quietly(fn) {
    fn(this.data);
    this.timer ||= setTimeout(() => this.flush(), 2000);
  }

  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    try { fs.copyFileSync(this.file, this.file + '.bak'); } catch {}
    fs.renameSync(tmp, this.file);
  }

  /** What the interface may see: everything except the passcode hash. */
  view() {
    const { pin, clipPins, usedApps, usedOff, liked, spotify, ...rest } = this.data;
    return { ...rest, spotify: spotify ? { on: !!spotify.token, client: spotify.client } : null, hasPin: !!pin };
  }
}

module.exports = { LOOK, lookOf, Store, DEFAULTS, mergeSettings, mergeTabs };
