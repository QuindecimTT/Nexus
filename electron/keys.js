// The Windows key and Alt+Tab, for as long as Nexus is the desktop. Windows asks this process about every key before it
// does anything with it, so it is kept apart: however busy Nexus is, typing never waits for it, and if it stops, Windows takes over again.
if (process.parentPort) {
  const koffi = require('koffi'), user32 = koffi.load('user32.dll'), kernel32 = koffi.load('kernel32.dll');
  koffi.struct('NX_K', { vk: 'uint32', scan: 'uint32', flags: 'uint32', time: 'uint32', extra: 'uintptr' });
  const Hook = koffi.proto('intptr __stdcall NX_KeyHook(int code, uintptr wParam, void *lParam)');
  const SetHook = user32.func('void * __stdcall SetWindowsHookExW(int id, NX_KeyHook *fn, void *mod, uint32 thread)'), Unhook = user32.func('bool __stdcall UnhookWindowsHookEx(void *hook)'), Next = user32.func('intptr __stdcall CallNextHookEx(void *hook, int code, uintptr wParam, void *lParam)');
  const Press = user32.func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr extra)'), Mod = kernel32.func('void * __stdcall GetModuleHandleW(void *name)');
  const Wait = user32.func('uint32 __stdcall MsgWaitForMultipleObjects(uint32 n, void *h, bool all, uint32 ms, uint32 mask)'), Peek = user32.func('bool __stdcall PeekMessageW(void *msg, intptr h, uint32 a, uint32 b, uint32 remove)'), Down = user32.func('int16 __stdcall GetAsyncKeyState(int vk)');
  const say = (what) => process.parentPort.postMessage(what), msg = Buffer.alloc(48);
  // A key nobody has, pressed before the Windows key or Alt comes up again. Windows then sees a combination, and does not open its own menu.
  const mask = () => { Press(0xe8, 0, 0, 0n); Press(0xe8, 0, 2, 0n); };
  let on = { win: false, tab: false }, alone = false, tabbing = false, alt = false, shift = false, hook = null;
  const fn = koffi.register((code, w, l) => {
    if (code >= 0) try {
      const k = koffi.decode(l, 'NX_K'), up = (k.flags & 128) !== 0;
      if (k.vk !== 0xe8) {
        if (k.vk === 0x5b || k.vk === 0x5c) {
          if (!up) { if (!alone) alone = 'yes'; } else { if (alone === 'yes' && on.win) { mask(); say('start'); } alone = false; }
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
  const install = () => { const old = hook; hook = SetHook(13, fn, Mod(null), 0); if (old) Unhook(old); };
  install(); setInterval(install, 60000); // Windows quietly drops a listener that was ever slow
  process.parentPort.on('message', ({ data }) => { on = data; });
  const loop = () => { Wait(0, null, false, 30, 0x4ff); while (Peek(msg, 0, 0, 0, 1)); setImmediate(loop); };
  loop(); say('ready');
} else {
  let child = null, want = null, falls = 0;
  module.exports = {
    /** `on` is { win, tab }. With both off nothing runs. */
    listen(on, say) {
      want = on.win || on.tab ? on : null;
      if (!want) { const c = child; child = null; c?.kill(); return; }
      if (!child && falls < 5) {
        const c = child = require('electron').utilityProcess.fork(__filename, [], { serviceName: 'Nexus keys', stdio: 'ignore' });
        c.on('message', (m) => { if (m === 'ready') c.postMessage(want || on); else if (child === c) say(m); });
        c.on('exit', () => { if (child !== c) return; child = null; falls++; setTimeout(() => want && module.exports.listen(want, say), 1500); });
      } else child?.postMessage(on);
    },
    stop() { want = null; const c = child; child = null; c?.kill(); },
  };
}
