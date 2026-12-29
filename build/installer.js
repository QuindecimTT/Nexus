// Wraps release/win-unpacked in the installer, named after the version in package.json.
const { execFileSync } = require('child_process');
const fs = require('fs');
const { version } = require('../package.json');
const installed = 'C:\\Program Files (x86)\\NSIS\\makensis.exe';
execFileSync(fs.existsSync(installed) ? installed : 'makensis', ['-NOCD', '-V2', `-DVERSION=${version}`, 'build/installer.nsi'], { stdio: 'inherit' });
