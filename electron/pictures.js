// The pictures Explorer shows for files and folders, asked of Windows itself. Whoever made a file type can add
// their own code to this, so it runs in a process of its own: if one of those fails or hangs, Nexus carries on.
if (process.parentPort) {
  const koffi = require('koffi');
  const ole = koffi.load('ole32.dll'), sh = koffi.load('shell32.dll'), gdi = koffi.load('gdi32.dll'), user = koffi.load('user32.dll');
  const Init = ole.func('int32 __stdcall CoInitializeEx(void *r, uint32 how)'), Item = sh.func('int32 __stdcall SHCreateItemFromParsingName(str16 path, void *ctx, void *iid, void *out)');
  const Info = gdi.func('int32 __stdcall GetObjectW(intptr h, int32 n, void *out)'), Bits = gdi.func('int32 __stdcall GetDIBits(intptr dc, intptr bmp, uint32 from, uint32 lines, void *bits, void *head, uint32 use)'), Del = gdi.func('bool __stdcall DeleteObject(intptr h)');
  const GetDC = user.func('intptr __stdcall GetDC(intptr w)'), DropDC = user.func('int32 __stdcall ReleaseDC(intptr w, intptr dc)');
  // SIZE is two 32-bit numbers handed over together, which is the same as one 64-bit number.
  const GetImage = koffi.proto('int32 __stdcall NX_GetImage(void *self, int64 size, int32 flags, void *out)'), Release = koffi.proto('uint32 __stdcall NX_Release(void *self)');
  const FACTORY = Buffer.from('798bc1bc16ba2f4480c48a59c30c463b', 'hex'); FACTORY.subarray(0, 4).reverse(); FACTORY.subarray(4, 6).reverse(); FACTORY.subarray(6, 8).reverse();
  const at = (p) => BigInt(koffi.decode(p, 'uintptr')), method = (obj, slot) => at(at(obj) + BigInt(slot * 8));

  /** `real` is a true preview of what is inside, otherwise the icon of its kind. */
  function picture(file, size, iconToo) {
    const out = Buffer.alloc(8);
    if (Item(file, null, FACTORY, out) < 0) return null;
    const obj = out.readBigUInt64LE();
    try {
      for (const [flags, real] of [[8, true], ...(iconToo ? [[4, false]] : [])]) { // 8: only a thumbnail, 4: only an icon
        const h = Buffer.alloc(8);
        if (koffi.call(method(obj, 3), GetImage, obj, (BigInt(size) << 32n) | BigInt(size), flags, h) < 0) continue;
        const bmp = h.readBigInt64LE(), about = Buffer.alloc(32), dc = GetDC(0);
        try {
          if (!bmp || !Info(bmp, 32, about)) continue;
          const w = about.readInt32LE(4), hi = Math.abs(about.readInt32LE(8)), head = Buffer.alloc(40), bgra = Buffer.alloc(w * hi * 4);
          head.writeUInt32LE(40, 0); head.writeInt32LE(w, 4); head.writeInt32LE(-hi, 8); head.writeUInt16LE(1, 12); head.writeUInt16LE(32, 14);
          if (!Bits(dc, bmp, 0, hi, bgra, head, 0)) continue;
          let clear = true; for (let i = 3; i < bgra.length; i += 4) if (bgra[i]) { clear = false; break; }
          if (clear) for (let i = 3; i < bgra.length; i += 4) bgra[i] = 255; // made without see-through parts
          return { w, h: hi, bgra, real };
        } finally { DropDC(0, dc); if (bmp) Del(bmp); }
      }
      return null;
    } finally { koffi.call(method(obj, 2), Release, obj); }
  }
  Init(null, 2);
  process.parentPort.on('message', ({ data: { file, size, iconToo } }) => { let r = null; try { r = picture(file, size, iconToo); } catch {} process.parentPort.postMessage(r); });
} else {
  const path = require('path');
  let child = null, busy = null, falls = 0, rest; const queue = [];
  function next() {
    if (busy || !queue.length) return;
    if (falls > 12) { for (const q of queue.splice(0)) q.done(null); return; } // something on this computer keeps failing, so the plain icons do
    const job = busy = queue.shift();
    if (!child) {
      const c = child = require('electron').utilityProcess.fork(__filename, [], { serviceName: 'Nexus pictures', stdio: 'ignore' });
      c.on('message', (r) => { if (child === c) { falls = 0; end(r); } });
      c.on('exit', () => { if (child !== c) return; child = null; if (busy) { falls++; end(null); } });
    }
    job.late = setTimeout(() => { const c = child; child = null; falls++; c?.kill(); end(null); }, 9000);
    clearTimeout(rest);
    child.postMessage(job.ask);
  }
  function end(r) { const job = busy; if (!job) return; busy = null; clearTimeout(job.late); job.done(r); clearTimeout(rest); rest = setTimeout(() => { const c = child; child = null; c?.kill(); }, 60000); next(); }
  module.exports = { picture: (file, size = 256, iconToo = true) => new Promise((done) => { queue.push({ ask: { file: path.resolve(file), size, iconToo }, done }); next(); }), stop: () => child?.kill() };
}
