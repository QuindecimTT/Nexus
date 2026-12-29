// Wraps release/win-unpacked in the installer, named after the version in package.json.
const { execFileSync } = require('child_process');
const { version } = require('../package.json');
execFileSync('makensis', ['-NOCD', '-V2', `-DVERSION=${version}`, 'build/installer.nsi'], { stdio: 'inherit' });
