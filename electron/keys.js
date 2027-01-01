// The Windows key and Alt+Tab, for as long as Nexus is the desktop. Windows asks this process about every key before it
// does anything with it, so it is kept apart: however busy Nexus is, typing never waits for it, and if it stops, Windows takes over again.
const LATE = 1500, TAKEN = 8000; // how long Nexus may take to answer the Windows key, and then to open its menu
if (process.parentPort) {
  const koffi = require('koffi'), user32 = koffi.load('user32.dll'), kernel32 = koffi.load('kernel32.dll');
  koffi.struct('NX_K', { vk: 'uint32', scan: 'uint32', flags: 'uint32', time: 'uint32', extra: 'uintptr' });
  const Hook = koffi.proto('intptr __stdcall NX_KeyHook(int code, uintptr wParam, void *lParam)');
  const SetHook = user32.func('void * __stdcall SetWindowsHookExW(int id, NX_KeyHook *fn, void *mod, uint32 thread)'), Unhook = user32.func('bool __stdcall UnhookWindowsHookEx(void *hook)'), Next = user32.func('intptr __stdcall CallNextHookEx(void *hook, int code, uintptr wParam, void *lParam)');
  const Press = user32.func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr extra)'), Mod = kernel32.func('void * __stdcall GetModuleHandleW(void *name)');
  const Wait = user32.func('uint32 __stdcall MsgWaitForMultipleObjects(uint32 n, void *h, bool all, uint32 ms, uint32 mask)'), Peek = user32.func('bool __stdcall PeekMessageW(void *msg, intptr h, uint32 a, uint32 b, uint32 remove)'), Down = user32.func('int16 __stdcall GetAsyncKeyState(int vk)');
  const say = (what) => process.parentPort.postMessage(what), msg = Buffer.alloc(48);
  // A key nobody has, pressed before the Windows key or Alt comes up again. Windows then sees a combination, and does not open its own menu.
  const OURS = 0x4e58; // marks the key Nexus lets go of itself
  let variant = '', seen = [], held = false;
  const mask = () => { if (variant === 'nomask') return; const v = variant === 'ctrl' ? 0x11 : 0xe8; Press(v, 0, 0, 0n); Press(v, 0, 2, 0n); };
  // Nexus has to answer that Start is there. If it is stuck, the key press goes to Windows, so a menu opens either way.
  let asked = 0, wait = LATE, pressed = false;
  const askStart = () => { asked = Date.now(); wait = LATE; say({ start: asked }); };
  const unanswered = () => { if (!asked || Date.now() - asked < wait) return; asked = 0; Press(0x11, 0, 0, 0n); Press(0x1b, 0, 0, 0n); Press(0x1b, 0, 2, 0n); Press(0x11, 0, 2, 0n); say('late'); };
  let on = { win: false, tab: false }, alone = false, tabbing = false, alt = false, shift = false, hook = null;
  const fn = koffi.register((code, w, l) => {
    if (code >= 0) try {
      const k = koffi.decode(l, 'NX_K'), up = (k.flags & 128) !== 0;
      if (variant) seen.push([k.vk.toString(16), up ? 'up' : 'dn', k.flags, String(k.extra), Date.now()]);
      if (variant === 'swallow' && k.vk !== 0xe8 && Number(k.extra) !== OURS) {
        if (k.vk === 0x5b || k.vk === 0x5c) { if (!up) { if (alone !== 'used') { held = true; return 1; } } else if (held) { held = false; askStart(); return 1; } else alone = false; }
        else if (held && !up) { held = false; alone = 'used'; Press(0x5b, 0, 1, BigInt(OURS)); }
        return Next(null, code, w, l);
      }
      if (k.vk !== 0xe8 && Number(k.extra) !== OURS) {
        // The Windows key coming up can be missed, such as after Windows+L. It does not repeat after another key, so a new press always counts.
        if (alone && k.vk !== 0x5b && k.vk !== 0x5c && Down(0x5b) >= 0 && Down(0x5c) >= 0) alone = false;
        if (k.vk === 0x5b || k.vk === 0x5c) {
          // A key pressed from here while the Windows key comes up would only arrive after it, too late to keep the Start of Windows closed.
          // So this one is held back, and let go of again behind the other key.
          if (!up) { if (!alone && on.win) pressed = true; alone = 'yes'; } else { const lone = alone === 'yes' && on.win; alone = false; if (lone) { mask(); Press(k.vk, 0, 3, BigInt(OURS)); askStart(); return 1; } }
        } else if (alone && !up) alone = 'used';
        if (k.vk === 0xa0 || k.vk === 0xa1) shift = !up;
        if (k.vk === 0xa4 || k.vk === 0x12) { alt = !up; if (up && tabbing) { tabbing = false; mask(); say('tabend'); } }
        // Alt coming up can be missed, such as when a program run as administrator has the keyboard. Ask again, or Shift+Tab would look like Alt+Shift+Tab.
        if (k.vk === 9 && alt && !(k.flags & 32) && Down(0x12) >= 0) { alt = false; tabbing = false; }
        if (k.vk === 9 && on.tab && (alt || k.flags & 32) && !alone) { if (!up) { tabbing = true; say(shift ? 'tabback' : 'tab'); } return 1; }
        if (k.vk === 27 && tabbing) { if (!up) { tabbing = false; mask(); say('tabcancel'); } return 1; }
      }
    } catch {}
    return Next(null, code, w, l);
  }, koffi.pointer(Hook));
  // While a game has every key, nothing is listened to at all, but this process stays, so that it is back at once.
  const install = () => { const old = hook; hook = on.win || on.tab ? SetHook(13, fn, Mod(null), 0) : null; if (old) Unhook(old); };
  setInterval(install, 15000); // Windows quietly drops a listener that was ever slow
  process.parentPort.on('message', ({ data }) => { if (data === 'ping') say('pong'); else if (data === 'dump') { say({ dump: seen }); seen = []; } else if (data.variant) { variant = data.variant; seen = []; } else if (data === 'done') asked = 0; else if (data === 'taken') wait = TAKEN; else { const was = on.win || on.tab; on = data; if (was !== (on.win || on.tab)) { alone = tabbing = alt = shift = pressed = false; install(); } } });
  const loop = () => { Wait(0, null, false, 30, 0x4ff); while (Peek(msg, 0, 0, 0, 1)); if (pressed) { pressed = false; mask(); } unanswered(); setImmediate(loop); };
  loop(); say('ready');
} else {
  let child = null, want = null, falls = 0, silent = 0, note = () => {};
  // A listener that no longer answers is replaced. Until the new one is there, Windows handles its keys itself.
  setInterval(() => { if (!child) return; if (++silent > 3) { note('the key listener stopped answering'); child.kill(); } else child.postMessage('ping'); }, 4000).unref?.();
  module.exports = {
    /** `on` is { win, tab }. With both off nothing runs, unless it only `rests` for a game. */
    listen(on, say, rests) {
      want = on.win || on.tab || rests ? on : null;
      if (!want) { const c = child; child = null; c?.kill(); return; }
      if (!child) {
        silent = 0; const born = Date.now();
        const c = child = require('electron').utilityProcess.fork(__filename, [], { serviceName: 'Nexus keys', stdio: 'ignore' });
        c.on('message', (m) => { silent = 0; if (m === 'pong') return; if (m.dump) { module.exports.dumped = m.dump; return; } if (m === 'ready') return c.postMessage(want || on); if (child !== c) return; if (m === 'late') return note('Nexus was busy, so Windows opened its own Start');
          if (m.start) { if (Date.now() - m.start > LATE - 200) return; c.postMessage('taken'); if (say('start') !== false) c.postMessage('done'); } else say(m); });
        c.on('exit', () => { if (child !== c) return; child = null; falls = Date.now() - born > 60000 ? 0 : falls + 1; note('the key listener ended and starts again'); setTimeout(() => want && module.exports.listen(want, say, true), Math.min(30000, 400 * 2 ** falls)); });
      } else child?.postMessage(on);
    },
    /** After sleep or the lock screen a listener can be dead without knowing it. */
    renew(say) { if (!want || !child) return; const c = child; child = null; c.kill(); this.listen(want, say, true); },
    onTrouble(fn) { note = fn; },
    child: () => child,
    stop() { want = null; const c = child; child = null; c?.kill(); },
  };
}
