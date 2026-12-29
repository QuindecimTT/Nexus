// The few Windows calls Electron does not offer. Everything here is optional: if it cannot
// load, `win32` is null and Nexus falls back to what the browser engine can do.
let api = null;
if (process.platform === 'win32') {
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll'), kernel32 = koffi.load('kernel32.dll');
    const POINT = koffi.struct('NX_POINT', { x: 'int32', y: 'int32' });
    const KBD = koffi.struct('NX_KBD', { vk: 'uint32', scan: 'uint32', flags: 'uint32', time: 'uint32', extra: 'uintptr' });
    const Hook = koffi.proto('intptr __stdcall NX_Hook(int code, uintptr wParam, void *lParam)');
    const SetHook = user32.func('void * __stdcall SetWindowsHookExW(int id, NX_Hook *fn, void *mod, uint32 thread)');
    const Unhook = user32.func('bool __stdcall UnhookWindowsHookEx(void *hook)');
    const Next = user32.func('intptr __stdcall CallNextHookEx(void *hook, int code, uintptr wParam, void *lParam)');
    const GetModule = kernel32.func('void * __stdcall GetModuleHandleW(void *name)');
    const SetPos = user32.func('bool __stdcall SetWindowPos(intptr hwnd, intptr after, int x, int y, int w, int h, uint32 flags)');
    const GetCursor = user32.func('bool __stdcall GetCursorPos(_Out_ NX_POINT *p)');
    const SetCursor = user32.func('bool __stdcall SetCursorPos(int x, int y)');
    const Press = user32.func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr extra)');
    const hwnd = (win) => { const b = win.getNativeWindowHandle(); return b.length === 8 ? b.readBigInt64LE() : BigInt(b.readInt32LE()); };

    // While frozen only digits, Enter and Backspace do anything, and the mouse does nothing at all.
    const allowed = (vk) => (vk >= 0x30 && vk <= 0x39) || (vk >= 0x60 && vk <= 0x69) || vk === 0x0d || vk === 0x08;
    const WM_KEYDOWN = 0x100, WM_SYSKEYDOWN = 0x104;
    const PROBE = 0xe8, eaten = new Set(); // 0xE8 is a key code Windows leaves unassigned
    let hooks = [], onKeys = null, onMouse = null, proven = false, send = () => {};
    const name = (vk) => (vk === 0x0d ? 'Enter' : vk === 0x08 ? 'Backspace' : String((vk - 0x30) % 0x30));
    const install = () => {
      const mod = GetModule(null), old = hooks;
      hooks = [SetHook(13, onKeys, mod, 0), SetHook(14, onMouse, mod, 0)];
      old.forEach((h) => h && Unhook(h));
      return hooks.every(Boolean);
    };
    api = {
      topmost(win) { if (!win.isDestroyed()) SetPos(hwnd(win), -1n, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0200); },
      cursor() { const p = {}; return GetCursor(p) ? p : null; },
      moveCursor(p) { SetCursor(p.x, p.y); },
      /** Swallow input. Windows drops these by itself if Nexus ever closes or crashes. */
      block(onKey) {
        send = onKey;
        eaten.clear();
        onKeys ??= koffi.register((code, w, l) => {
          if (code >= 0) {
            const { vk } = koffi.decode(l, KBD), down = Number(w) === WM_KEYDOWN || Number(w) === WM_SYSKEYDOWN;
            if (vk === PROBE) { proven = true; return 1; }
            // A key-up is swallowed only if its key-down was, so keys already held when the freeze began are not left stuck.
            // The passcode goes straight to the freeze screen, so it works even if another window took the keyboard.
            if (down) { eaten.add(vk); if (allowed(vk)) { const k = name(vk); setImmediate(() => send(k)); } return 1; }
            if (eaten.delete(vk)) return 1;
          }
          return Next(null, code, w, l);
        }, koffi.pointer(Hook));
        onMouse ??= koffi.register((code, w, l) => (code >= 0 ? 1 : Next(null, code, w, l)), koffi.pointer(Hook));
        proven = false;
        const ok = install();
        // Prove that keys are read correctly by pressing one no keyboard has. If not, let everything through
        // rather than risk a freeze that cannot be typed out of.
        Press(PROBE, 0, 0, 0n); Press(PROBE, 0, 2, 0n);
        setTimeout(() => { if (!proven) { console.error('Key check failed, using the simpler freeze'); api.unblock(); } }, 1000);
        return ok;
      },
      /** Windows silently removes a hook that was ever too slow, so put them back now and then. */
      get active() { return hooks.length > 0; },
      renew() { if (hooks.length) install(); },
      unblock() { hooks.forEach((h) => h && Unhook(h)); hooks = []; },
    };
  } catch (e) { console.error('Windows helpers are not available:', e.message); }
}
module.exports = api;
