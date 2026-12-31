# Nexus

A personal Windows dashboard: programs, files, photos, documents, search, a sidebar (or a small circle) you can put anywhere, and a screen freeze.

- `npm install`, then `npx install-electron` once, then `npm start` to run it.
- `npm test` checks the file, zip, search and storage logic. `npm run test:app` and `node tests/features.e2e.js` drive the whole app (needs Python with Pillow; on Linux also Xvfb, openbox and xdotool).
- `npm run dist` builds the Windows installer (needs NSIS).

Your files live in `Nexus Library` in your user folder. Icons and settings live in `%APPDATA%\Nexus Dashboard`.
The frozen state only exists in memory (`freeze` in `electron/main.js`), so a restart is always unfrozen.

Using it instead of the Windows desktop and taskbar is explained in the [guide](docs/GUIDE.md), which is also in Settings.

## Where things are

- `electron/`: `main.js` (windows, sidebar, freeze, everything the pages can ask for), `library.js` (files; an address like `@id/sub` is a real folder shown under This PC, and a library folder on live sync is the Windows folder itself, not a copy), `icons.js` (icons out of `.exe` and `.ico` files), `win32.js` (staying on top and blocking input, open windows on Windows), `web.js` (search engines and browsers), `store.js` (all settings and their defaults), `taskbar.js` (network, brightness and Windows's own panels) and `sound.js` (the volume mixer, in a process of its own).
- `src/`: one file per page, `Tabs.jsx` (tabs and the sliding light), `Backdrop.jsx` (the moving background), `theme.js` (themes, scenes and colors), `worlds.js` (the places the themes are set in), `Steam.jsx` (the machine of the Steamworks theme), `Ornament.jsx` and `themes.css` (what they look like).

A new setting needs a default in `store.js` and a row in `Settings.jsx`.

## Updates

Settings has a **Search for updates** button. It looks at the newest [release](https://github.com/QuindecimTT/Nexus/releases) and offers it when its version is higher than the one installed. To publish one, [create a release](https://github.com/QuindecimTT/Nexus/releases/new) with a new tag such as `v1.2.0`. GitHub Actions tests Nexus on Windows, builds the setup with that version and attaches it to the release, which takes several minutes. If a test fails, nothing is attached.

Nexus checks the download against the checksum GitHub publishes for the file before opening it.
