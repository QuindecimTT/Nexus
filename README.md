# Nexus

A personal Windows dashboard: programs, files, photos, documents, search, a sidebar and a screen freeze.

- `npm install`, then `npx install-electron` once, then `npm start` to run it.
- `npm test` checks the file, zip, search and storage logic. `npm run test:app` drives the whole app (needs Python with Pillow; on Linux also Xvfb, openbox and xdotool).
- `npm run dist` builds the Windows installer (needs NSIS).

Your files live in `Nexus Library` in your user folder. Icons and settings live in `%APPDATA%\Nexus Dashboard`.
The frozen state only exists in memory (`freeze` in `electron/main.js`), so a restart is always unfrozen.

## Updates

Settings has a **Search for updates** button. It looks at the newest [release](https://github.com/QuindecimTT/Nexus/releases) and offers it when its version is higher than the one installed. To publish one, [create a release](https://github.com/QuindecimTT/Nexus/releases/new) with a new tag such as `v1.2.0`. GitHub Actions tests Nexus on Windows, builds the setup with that version and attaches it to the release, which takes several minutes. If a test fails, nothing is attached.

Nexus checks the download against the checksum GitHub publishes for the file before opening it.
