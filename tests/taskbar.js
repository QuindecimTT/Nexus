// Part of desktop.js, so Windows only: the buttons that stand in for the taskbar, and whether Nexus comes in front when it should.
// It begins with Nexus used as the desktop, behind an open Notepad.
const input = require('./input'), { grab } = require('./screen'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
module.exports = async ({ app, p, win, call, ok }) => {
  /** Whether Nexus is what can be seen at a place, whether it has the keyboard, and what is in use beside it. */
  const seen = (x = 512, y = 384) => app.evaluate(({ BrowserWindow }, [x, y]) => { const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('view=main')), n = global.nexusTest.win32; return [n.showsAt(w, { x, y }), n.inFront(w), n.inUseBeside(w)]; }, [x, y]);
  const safely = async (name, fn) => { try { await fn(); } catch (e) { ok(name, false, e.message); } };
  let s = await seen(); ok('a program covers the dashboard', !s[0] && s[2] === 'here', JSON.stringify(s));
  // The real button in the sidebar, with the real mouse.
  const bar = await win('sidebar'); input.move(50, 400); await sleep(1200); const r = await bar.getByRole('button', { name: 'Open dashboard' }).boundingBox(); input.drag(Math.round(r.x + 24), Math.round(r.y + r.height / 2)); await sleep(1500); s = await seen(); ok('Open dashboard brings it in front of the program', s[0] && s[1], JSON.stringify(s)); grab('21-in-front');
  await sleep(2000); s = await seen(); ok('and it stays there', s[0] && s[1], JSON.stringify(s));
  const note = (await call('windows')).find((w) => /notepad/i.test(w.exe)), pad = () => call('windowDo', note.id, 'activate').then(() => sleep(1300)); await pad(); s = await seen(); ok('switching to a program puts it in front again', !s[0], JSON.stringify(s));
  // Like the Windows desktop: a click between windows leaves them where they are.
  const gap = await app.evaluate(({ BrowserWindow, screen }) => { const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('view=main')), a = screen.getPrimaryDisplay().workArea; for (let y = 8; y < a.height; y += 12) for (let x = a.width - 200; x > 320; x -= 12) if (global.nexusTest.win32.showsAt(w, { x, y })) return [x, y]; return null; });
  if (gap) { input.drag(...gap); await sleep(1200); s = await seen(); ok('a click between windows leaves them in front', !s[0], JSON.stringify([gap, s])); await pad(); await call('settings', { clickRaises: true }); input.drag(...gap); await sleep(1200); s = await seen(); ok('unless that was asked for', s[0], JSON.stringify(s)); await call('settings', { clickRaises: false }); } else console.log('no gap to click');
  // Looked at in many places, because these computers sometimes show a message of Windows itself in the middle.
  const shown = () => app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('view=main')), out = []; for (let y = 60; y < 700; y += 40) for (let x = 330; x < 1000; x += 40) out.push(global.nexusTest.win32.showsAt(w, { x, y })); return out; });
  await pad(); const before = await shown(); ok('Show desktop', (await call('showDesktop')) === 'cleared'); await sleep(1500); const after = await shown(), was = before.flatMap((v, i) => (v ? [] : [after[i]])), free = was.filter(Boolean).length; s = [free, was.length]; const all = await call('windows'); ok('puts every window away', was.length > 20 && free > was.length / 2 && all.every((w) => w.min), JSON.stringify([s, all.map((w) => w.min)])); grab('22-desktop');
  ok('and brings them back', (await call('showDesktop')) === 'back'); await sleep(1500); ok('all of them', (await call('windows')).some((w) => /notepad/i.test(w.exe) && !w.min));

  await safely('sound', async () => {
    const v = await call('sound'); console.log('sound', JSON.stringify(v)); ok('Windows answers about sound, also without speakers', Array.isArray(v.outs) && Array.isArray(v.apps));
    if (!v.out) return console.log('no speakers on this computer, so volumes were not tried');
    await call('setSound', 'out', '', .31); ok('the volume can be set', Math.abs((await call('sound')).out.vol - .31) < .02); await call('setSound', 'out', '', true); ok('and muted', (await call('sound')).out.mute); await call('setSound', 'out', '', false);
  });
  await safely('network', async () => { const n = await call('network'); console.log('network', JSON.stringify(n)); ok('the network is described', n.on && !!n.name && Array.isArray(n.radios)); });
  await safely('tray', async () => { const n = await call('tray'); console.log('tray', JSON.stringify(n), 'brightness', await call('brightness')); ok('a computer without a battery has none', n.battery === null && n.net.on); });

  // What the right end of the taskbar is made of here, in case a new Windows arranges it differently.
  try { console.log(require('child_process').execFileSync('powershell', ['-NoProfile', '-Command', "Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes; $a=[Windows.Automation.AutomationElement]; $t=$a::RootElement.FindFirst('Children',(New-Object Windows.Automation.PropertyCondition($a::ClassNameProperty,'Shell_TrayWnd'))); $t.FindAll('Descendants',[Windows.Automation.Condition]::TrueCondition) | % { $_.Current } | ? { $_.ClassName -like 'SystemTray*' } | % { $_.ClassName + ' | ' + $_.AutomationId + ' | ' + $_.Name.Split([char]10)[0] + ' | ' + (($_.ControlType).ProgrammaticName) }"]).toString()); } catch (e) { console.log(e.message.slice(0, 300)); }
  await call('dashboard'); await sleep(1200);
  for (const k of ['start', 'notifications', 'quick', 'tray', 'taskview']) await safely(k, async () => { await call('panel', k); await sleep(1800); console.log('panel', k, JSON.stringify(await seen(20, 20))); grab('24-' + k); input.key('Escape'); await sleep(900); });
  await call('dashboard'); await sleep(900); s = await seen(); ok('Nexus is in front after all of that', s[0] && s[1], JSON.stringify(s));
};
