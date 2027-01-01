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
    const At = user32.func('intptr __stdcall WindowFromPoint(NX_POINT p)'), Whole = user32.func('intptr __stdcall GetAncestor(intptr h, uint32 how)');
    const ScreenOf = user32.func('intptr __stdcall MonitorFromWindow(intptr h, uint32 how)'), Key = user32.func('int16 __stdcall GetAsyncKeyState(int vk)'), Letter = user32.func('int16 __stdcall VkKeyScanW(uint16 c)'), ShowLater = user32.func('bool __stdcall ShowWindowAsync(intptr h, int cmd)');
    const PowerNow = kernel32.func('bool __stdcall GetSystemPowerStatus(void *s)');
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
    // The open windows, the way the taskbar sees them.
    const Enum = koffi.proto('bool __stdcall NX_Enum(intptr hwnd, intptr l)');
    const EachWindow = user32.func('bool __stdcall EnumWindows(NX_Enum *fn, intptr l)'), Visible = user32.func('bool __stdcall IsWindowVisible(intptr h)'), Iconic = user32.func('bool __stdcall IsIconic(intptr h)');
    const Title = user32.func('int __stdcall GetWindowTextW(intptr h, void *buf, int n)'), Class = user32.func('int __stdcall GetClassNameW(intptr h, void *buf, int n)'), Style = user32.func('intptr __stdcall GetWindowLongPtrW(intptr h, int i)'), Owner = user32.func('intptr __stdcall GetWindow(intptr h, uint32 cmd)');
    const Pid = user32.func('uint32 __stdcall GetWindowThreadProcessId(intptr h, void *pid)'), Front = user32.func('intptr __stdcall GetForegroundWindow()'), ToFront = user32.func('bool __stdcall SetForegroundWindow(intptr h)'), Show = user32.func('bool __stdcall ShowWindow(intptr h, int cmd)'), Post = user32.func('bool __stdcall PostMessageW(intptr h, uint32 msg, uintptr w, intptr l)');
    const Attr = koffi.load('dwmapi.dll').func('int32 __stdcall DwmGetWindowAttribute(intptr h, uint32 a, void *out, uint32 n)');
    const OpenProc = kernel32.func('intptr __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)'), ImageName = kernel32.func('bool __stdcall QueryFullProcessImageNameW(intptr p, uint32 flags, void *buf, void *n)'), CloseH = kernel32.func('bool __stdcall CloseHandle(intptr h)');
    koffi.struct('NX_BAR', { size: 'uint32', hwnd: 'intptr', msg: 'uint32', edge: 'uint32', l: 'int32', t: 'int32', r: 'int32', b: 'int32', param: 'intptr' });
    const BarMessage = koffi.load('shell32.dll').func('uintptr __stdcall SHAppBarMessage(uint32 msg, _Inout_ NX_BAR *data)');
    const BinInfo = koffi.load('shell32.dll').func('int32 __stdcall SHQueryRecycleBinW(void *root, void *info)'), BinEmpty = koffi.load('shell32.dll').func('int32 __stdcall SHEmptyRecycleBinW(intptr h, void *root, uint32 flags)');
    koffi.struct('NX_RECT', { l: 'int32', t: 'int32', r: 'int32', b: 'int32' });
    const Rect = user32.func('bool __stdcall GetWindowRect(intptr h, _Out_ NX_RECT *r)'), Zoomed = user32.func('bool __stdcall IsZoomed(intptr h)'), Alive = user32.func('bool __stdcall IsWindow(intptr h)');
    const ClipCount = user32.func('uint32 __stdcall GetClipboardSequenceNumber()'), HasFormat = user32.func('bool __stdcall IsClipboardFormatAvailable(uint32 f)'), FormatOf = user32.func('uint32 __stdcall RegisterClipboardFormatW(str16 name)');
    const OpenClip = user32.func('bool __stdcall OpenClipboard(intptr h)'), CloseClip = user32.func('bool __stdcall CloseClipboard()'), GetClip = user32.func('intptr __stdcall GetClipboardData(uint32 f)'), DragFile = koffi.load('shell32.dll').func('uint32 __stdcall DragQueryFileW(intptr h, uint32 i, void *buf, uint32 n)');
    const Lock = kernel32.func('void * __stdcall GlobalLock(intptr h)'), Unlock = kernel32.func('bool __stdcall GlobalUnlock(intptr h)');
    const SECRET = ['ExcludeClipboardContentFromMonitorProcessing', 'Clipboard Viewer Ignore'].map((n) => FormatOf(n)), KEEP = FormatOf('CanIncludeInClipboardHistory');
    const wide = (fn) => { const b = Buffer.alloc(2048), n = fn(b, 1023); return b.toString('utf16le', 0, n * 2); };
    const exes = new Map();
    const exeOf = (pid) => {
      if (exes.has(pid)) return exes.get(pid);
      const p = OpenProc(0x1000, false, pid); if (!p) return '';
      const b = Buffer.alloc(2048), n = Buffer.alloc(4); n.writeUInt32LE(1023);
      const path = ImageName(p, 0, b, n) ? b.toString('utf16le', 0, n.readUInt32LE() * 2) : ''; CloseH(p);
      if (exes.size > 400) exes.clear(); exes.set(pid, path);
      return path;
    };
    /** Windows only lets a program come to the front right after it was used, so press a key that no keyboard has first. */
    const front = (h) => { if (ToFront(h) && BigInt(Front()) === BigInt(h)) return; Press(0xe8, 0, 0, 0n); Press(0xe8, 0, 2, 0n); ToFront(h); };
    // Windows's own panels, such as Start, the taskbar and the notifications. They are not programs that were switched to.
    const PANEL = /\\(ShellExperienceHost|StartMenuExperienceHost|SearchHost|SearchApp|ShellHost|TextInputHost|LockApp|SnippingTool|ScreenClippingHost)\.exe$/i;
    const SHELL = new Set(['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'Windows.UI.Core.CoreWindow']);

    api = {
      windows() {
        const out = [], front = BigInt(Front()), four = Buffer.alloc(4);
        EachWindow((h) => {
          try {
            if (!Visible(h)) return true;
            const ex = Number(BigInt.asUintN(32, BigInt(Style(h, -20))));
            if (BigInt(Owner(h, 4)) && !(ex & 0x40000)) return true; // belongs to another window, unless it asks for its own place on the taskbar
            if (ex & 0x80 || ex & 0x08000000) return true; // tool windows and ones that never take focus
            four.writeUInt32LE(0); if (!Attr(h, 14, four, 4) && four.readUInt32LE()) return true; // kept hidden by Windows, such as suspended Store apps
            const title = wide((b, n) => Title(h, b, n)); if (!title || SHELL.has(wide((b, n) => Class(h, b, n)))) return true;
            Pid(h, four); const pid = four.readUInt32LE(); if (pid === process.pid) return true;
            out.push({ id: String(h), title, exe: exeOf(pid), front: BigInt(h) === front, min: Iconic(h) });
          } catch {}
          return true;
        }, 0);
        return out;
      },
      /** Whether this window is the one in use, asked of Windows because the browser engine can be behind on it. */
      inFront(win) { return !win.isDestroyed() && BigInt(Front()) === BigInt(hwnd(win)); },
      /** What is in use now, next to a window of Nexus: ours, a panel of Windows, or a program on the same screen or another one. */
      inUseBeside(win) {
        const h = BigInt(Front()); if (!h) return 'panel';
        const four = Buffer.alloc(4); Pid(h, four); const pid = four.readUInt32LE(); if (pid === process.pid) return 'ours';
        const exe = exeOf(pid); if (PANEL.test(exe) || (/\\explorer\.exe$/i.test(exe) && wide((b, n) => Class(h, b, n)) !== 'CabinetWClass')) return 'panel';
        return BigInt(ScreenOf(h, 2)) === BigInt(ScreenOf(hwnd(win), 2)) ? 'here' : 'elsewhere';
      },
      /** Put a window of Nexus in front of everything and give it the keyboard. */
      raise(win) { if (win.isDestroyed()) return; const h = hwnd(win); SetPos(h, 0n, 0, 0, 0, 0, 0x0001 | 0x0002); front(h); },
      /** Whether a mouse button is down on this window right now, so it was clicked and not switched to. */
      pressedOn(win) { if (win.isDestroyed() || !(Key(1) < 0 || Key(2) < 0)) return false; const p = {}; return GetCursor(p) && api.showsAt(win, p); },
      /** Whether this window is the one that can be seen at a place on the screen. */
      showsAt(win, p) { return BigInt(Whole(At(p), 2)) === BigInt(hwnd(win)); },
      activate(id) { const h = BigInt(id); if (Iconic(h)) Show(h, 9); front(h); },
      hideAll(ids) { for (const id of ids) ShowLater(BigInt(id), 7); },
      bringBack(ids) { for (const id of [...ids].reverse()) if (Iconic(BigInt(id))) ShowLater(BigInt(id), 9); },
      /** Press keys together, such as the Windows key and A. */
      chord(keys) { const ext = (k) => (k === 0x5b ? 1 : 0); for (const k of keys) Press(k, 0, ext(k), 0n); for (const k of [...keys].reverse()) Press(k, 0, ext(k) | 2, 0n); },
      /** null without a battery. */
      battery() { const b = Buffer.alloc(12); if (!PowerNow(b) || b[1] & 128 || b[2] > 100) return null; const left = b.readUInt32LE(4); return { level: b[2] / 100, plugged: b[0] === 1, minutes: left < 0xffffffff ? Math.round(left / 60) : null }; },
      mouseDown: () => Key(1) < 0 || Key(2) < 0,
      /** Types text the way a keyboard would, for as far as this keyboard has the letters. */
      write(text) { for (const c of text) { const k = Letter(c.charCodeAt(0)); if (k === -1) continue; const vk = k & 0xff, with_ = [[1, 0x10], [2, 0x11], [4, 0x12]].filter(([b]) => (k >> 8) & b).map(([, v]) => v); api.chord([...with_, vk]); } },
      altDown: () => Key(0x12) < 0,
      frontSays() { const h = BigInt(Front()), four = Buffer.alloc(4); if (!h) return 'none'; Pid(h, four); const exe = exeOf(four.readUInt32LE()).split('\\').pop(), c = Buffer.alloc(4); Attr(h, 14, c, 4); return `${exe}/${wide((b, n) => Class(h, b, n))}/${wide((b, n) => Title(h, b, n))}/${Visible(h) ? 'v' : 'h'}${c.readUInt32LE() ? 'c' : ''}`; },
      frontId() { return String(Front()); },
      focus(id) { const h = BigInt(id); if (Alive(h)) front(h); },
      /** Whether the window in use covers a whole screen by itself, such as a game or a video. */
      fullScreen() {
        const h = BigInt(Front()), r = {}, four = Buffer.alloc(4); if (!h || SHELL.has(wide((b, n) => Class(h, b, n)))) return null; Pid(h, four); if (four.readUInt32LE() === process.pid) return null;
        return Rect(h, r) ? { ...r, max: Zoomed(h), exe: exeOf(four.readUInt32LE()) } : null;
      },
      /** Put a window at a place on the screen, in real pixels. The frame Windows draws has see-through edges, which are allowed for. */
      place(id, to) {
        const h = BigInt(id); if (Iconic(h) || Zoomed(h)) Show(h, 9);
        for (let i = 0; i < 2; i++) { // twice, because moving to a screen of another sharpness changes the size of its edges
          const r = {}, f = Buffer.alloc(16); let [l, t, x, b] = [0, 0, 0, 0];
          if (Rect(h, r) && Attr(h, 9, f, 16) === 0) { l = f.readInt32LE(0) - r.l; t = f.readInt32LE(4) - r.t; x = r.r - f.readInt32LE(8); b = r.b - f.readInt32LE(12); }
          SetPos(h, 0n, to.x - l, to.y - t, to.width + l + x, to.height + t + b, 0x0004 | 0x0010);
        }
      },
      bounds(id) { const r = {}, f = Buffer.alloc(16); return Attr(BigInt(id), 9, f, 16) === 0 ? { x: f.readInt32LE(0), y: f.readInt32LE(4), width: f.readInt32LE(8) - f.readInt32LE(0), height: f.readInt32LE(12) - f.readInt32LE(4) } : r; },
      maximize(id) { Show(BigInt(id), 3); },
      /** Goes up by one whenever something is copied. */
      copies: () => ClipCount(),
      /** Whether what was copied asks not to be kept, the way password managers do. */
      secret() {
        if (SECRET.some((f) => HasFormat(f))) return true;
        if (!HasFormat(KEEP) || !OpenClip(0)) return false; // "may be kept": a number that is 0 for no
        try { const g = GetClip(KEEP), p = g && Lock(g); if (!p) return false; const n = koffi.decode(p, 'uint32'); Unlock(g); return n === 0; } finally { CloseClip(); }
      },
      /** The files that were copied in Explorer. */
      copied() {
        if (!HasFormat(15) || !OpenClip(0)) return [];
        try { const g = GetClip(15); if (!g) return []; return Array.from({ length: Math.min(100, DragFile(g, 0xffffffff, null, 0)) }, (_, i) => { const b = Buffer.alloc(65536), n = DragFile(g, i, b, 32767); return b.toString('utf16le', 0, n * 2); }); } finally { CloseClip(); }
      },
      /** Whether the Start menu of Windows, or its search, has the keyboard. */
      /** Closes the Start of Windows while it has the keyboard. */
      closeStart() { if (this.startInFront()) { Press(0x1b, 0, 0, 0n); Press(0x1b, 0, 2, 0n); } },
      startInFront() { const h = BigInt(Front()), four = Buffer.alloc(4); if (!h) return false; Pid(h, four); return /\\(StartMenuExperienceHost|SearchHost|SearchApp)\.exe$/i.test(exeOf(four.readUInt32LE())); },
      /** Whether a window was closed, put away or minimized. */
      gone(id) { const h = BigInt(id), four = Buffer.alloc(4); return !Alive(h) || !Visible(h) || Iconic(h) || (Attr(h, 14, four, 4) === 0 && four.readUInt32LE() !== 0); },
      minimize(id) { Show(BigInt(id), 6); },
      close(id) { Post(BigInt(id), 0x10, 0, 0); },
      sleep() { koffi.load('powrprof.dll').func('uint8 __stdcall SetSuspendState(uint8 hibernate, uint8 force, uint8 noWake)')(0, 0, 0); },
      /** How much is in the Recycle Bin. */
      bin() { const b = Buffer.alloc(24); b.writeUInt32LE(24); return BinInfo(null, b) ? null : { size: Number(b.readBigInt64LE(8)), count: Number(b.readBigInt64LE(16)) }; },
      emptyBin() { BinEmpty(0, null, 1); }, // the person has already been asked by Nexus
      tap(vk) { Press(vk, 0, 0, 0n); Press(vk, 0, 2, 0n); },
      bottom(win) { if (!win.isDestroyed()) SetPos(hwnd(win), 1n, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0200); },
      /** Read or set whether the taskbar slides away by itself. */
      taskbar(state) { const d = { size: koffi.sizeof('NX_BAR'), hwnd: 0, msg: 0, edge: 0, l: 0, t: 0, r: 0, b: 0, param: state ?? 0 }; if (state === undefined) return Number(BarMessage(4, d)); BarMessage(10, d); },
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
