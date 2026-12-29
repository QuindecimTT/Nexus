// Runs the packaged app.asar (not the source) to prove everything it needs is inside.
const { _electron } = require('playwright-core'); const fs = require('fs'), os = require('os'), path = require('path');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-pkg-')), work = path.join(dir, 'app'); fs.mkdirSync(work); fs.copyFileSync('release/win-unpacked/resources/app.asar', path.join(work, 'app.asar'));
  const app = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', path.join(work, 'app.asar')], cwd: work, env: { ...process.env, NEXUS_TEST_DIR: dir, NODE_OPTIONS: '' } });
  let p; while (!(p = app.windows().find((w) => w.url().includes('view=main')))) await new Promise((r) => setTimeout(r, 100));
  await p.getByRole('textbox', { name: 'Search' }).waitFor();
  for (const f of ['docx', 'pdf']) await p.evaluate((x) => window.nexus.call('exportDoc', 'T', x, '<h1>Hi</h1><ul data-type="taskList"><li data-checked="true"><label><input type="checkbox"></label><div><p>Done</p></div></li></ul>'), f);
  console.log('packaged app runs; docx', fs.statSync(path.join(dir, 'export.docx')).size, 'pdf', fs.statSync(path.join(dir, 'export.pdf')).size); app.process().kill(); process.exit();
})();
