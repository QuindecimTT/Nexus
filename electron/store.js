// Small JSON store with atomic writes. The frozen state is deliberately never part of it.
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  version: 1,
  settings: {
    name: '', accent: 'ice', clock24: false,
    sidebarSide: 'left', sidebarOnTop: true, startIn: 'dashboard', launchAtLogin: false,
    keepZips: true, freezeStyle: 'aurora', paper: 'dark',
    searchFolders: null, // null = "not chosen yet", main.js fills in the usual folders
  },
  pin: null, // { salt, hash } of the freeze passcode
  apps: [],
  pins: [], // library-relative paths
  recents: [], // { path, rel, name, kind, at }
  tasks: [],
};

class Store {
  constructor(file) {
    this.file = file;
    this.data = structuredClone(DEFAULTS);
    for (const f of [file, file + '.bak']) {
      try {
        const saved = JSON.parse(fs.readFileSync(f, 'utf8'));
        this.data = { ...this.data, ...saved, settings: { ...this.data.settings, ...saved.settings } };
        break;
      } catch (e) {
        // Keep an unreadable file for rescue instead of overwriting it.
        if (e.code !== 'ENOENT') { try { fs.copyFileSync(f, f + '.damaged'); } catch {} }
      }
    }
    delete this.data.frozen;
  }

  update(fn) {
    fn(this.data);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 150);
    this.onChange?.();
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
    const { pin, ...rest } = this.data;
    return { ...rest, hasPin: !!pin };
  }
}

module.exports = { Store };
