// The volume mixer. Windows only offers this through COM, whose functions are reached by their place in a table,
// so it runs in a process of its own: if a sound driver ever makes it fail, Nexus itself carries on.
const koffi = require('koffi');
const ole = koffi.load('ole32.dll'), k32 = koffi.load('kernel32.dll');
const Init = ole.func('int32 __stdcall CoInitializeEx(void *r, uint32 how)'), Create = ole.func('int32 __stdcall CoCreateInstance(void *cls, void *outer, uint32 ctx, void *iid, void *out)');
const Free = ole.func('void __stdcall CoTaskMemFree(void *p)'), Clear = ole.func('int32 __stdcall PropVariantClear(void *p)');
const OpenProc = k32.func('intptr __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)'), Image = k32.func('bool __stdcall QueryFullProcessImageNameW(intptr p, uint32 flags, void *buf, void *n)'), CloseH = k32.func('bool __stdcall CloseHandle(intptr h)');

const guid = (s) => { const h = s.replace(/-/g, ''), b = Buffer.from(h, 'hex'); b.subarray(0, 4).reverse(); b.subarray(4, 6).reverse(); b.subarray(6, 8).reverse(); return b; };
const ID = {
  devices: guid('BCDE0395-E52F-467C-8E3D-C4579291692E'), IDevices: guid('A95664D2-9614-4F35-A746-DE8DB63617E6'), IVolume: guid('5CDF2C82-841E-4546-9722-0CF74078229A'), ISessions: guid('77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F'),
  IControl: guid('BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D'), ISimple: guid('87CE5498-68D6-44E5-9215-6DA47EF883D8'), policy: guid('870AF99C-171D-4F9E-AF0D-E63DF40C2BC9'), IPolicy: guid('F8679F50-850A-41CF-9C72-430F290290C8'),
};
const NAME = Buffer.concat([guid('A45C254E-DF1C-4EFD-8020-67D146A850E0'), Buffer.from([14, 0, 0, 0])]);

// The shapes of the functions used below. The first argument is always the object itself.
const F = Object.fromEntries(Object.entries({
  p: 'void *a', pp: 'void *a, void *b', i: 'int32 a', ip: 'int32 a, void *b', iip: 'int32 a, int32 b, void *c', pipp: 'void *a, uint32 b, void *c, void *d', fp: 'float a, void *b', pi: 'void *a, int32 b', none: '',
}).map(([k, a]) => [k, koffi.proto(`int32 __stdcall NX_${k}(void *self${a ? ', ' + a : ''})`)]));
const at = (p) => BigInt(koffi.decode(p, 'uintptr'));
const raw = (obj, slot, shape, ...a) => koffi.call(at(at(obj) + BigInt(slot * 8)), F[shape], obj, ...a);
const call = (...a) => { const r = raw(...a); if (r < 0) throw Object.assign(new Error('Windows refused (' + (r >>> 0).toString(16) + ').'), { code: r >>> 0 }); return r; };

/** Objects handed out by Windows while answering one question, all given back at the end. */
let held = [];
const got = (fn) => { const b = Buffer.alloc(8); fn(b); const p = b.readBigUInt64LE(); if (!p) throw new Error('Windows gave nothing back.'); held.push(p); return p; };
const drop = () => { for (const p of held.reverse()) try { raw(p, 2, 'none'); } catch {} held = []; };
const text = (fn) => { const b = Buffer.alloc(8); fn(b); const p = b.readBigUInt64LE(); if (!p) return ''; const s = koffi.decode.string16(p); Free(p); return s; };
const float = (fn) => { const b = Buffer.alloc(4); fn(b); return b.readFloatLE(); }, int = (fn) => { const b = Buffer.alloc(4); fn(b); return b.readInt32LE(); };

const make = (cls, iid) => got((o) => { const r = Create(cls, null, 23, iid, o); if (r < 0) throw new Error('Windows sound is not available.'); });
const OUT = 0, IN = 1;
const main = (all, flow) => { const b = Buffer.alloc(8); if (raw(all, 4, 'iip', flow, 1, b) < 0) return null; const p = b.readBigUInt64LE(); held.push(p); return p; };
const part = (dev, iid) => got((o) => call(dev, 3, 'pipp', iid, 23, null, o));
const idOf = (dev) => text((o) => call(dev, 5, 'p', o));
const nameOf = (dev) => { const ps = got((o) => call(dev, 4, 'ip', 0, o)), v = Buffer.alloc(24); call(ps, 5, 'pp', NAME, v); const s = v.readUInt16LE(0) === 31 ? koffi.decode.string16(v.readBigUInt64LE(8)) : ''; Clear(v); return s; };
const list = (all, flow) => { const c = got((o) => call(all, 3, 'iip', flow, 1, o)), n = int((o) => call(c, 3, 'p', o)); return Array.from({ length: n }, (_, i) => got((o) => call(c, 4, 'ip', i, o))); };
const volume = (dev) => { const v = part(dev, ID.IVolume); return { get: () => ({ vol: float((o) => call(v, 9, 'p', o)), mute: !!int((o) => call(v, 15, 'p', o)) }), vol: (x) => call(v, 7, 'fp', x, null), mute: (x) => call(v, 14, 'ip', x ? 1 : 0, null) }; };
const cast = (obj, iid) => got((o) => call(obj, 0, 'pp', iid, o));

function exeOf(pid) {
  const p = OpenProc(0x1000, false, pid); if (!p) return '';
  const b = Buffer.alloc(2048), n = Buffer.alloc(4); n.writeUInt32LE(1023);
  try { return Image(p, 0, b, n) ? b.toString('utf16le', 0, n.readUInt32LE() * 2) : ''; } finally { CloseH(p); }
}
/** Every program that is using the sound device now. A program can have several streams, which are kept together. */
function sessions(dev) {
  const each = got((o) => call(part(dev, ID.ISessions), 5, 'p', o)), n = int((o) => call(each, 3, 'p', o)), out = [];
  for (let i = 0; i < n; i++) {
    try {
      const c = cast(got((o) => call(each, 4, 'ip', i, o)), ID.IControl), state = int((o) => call(c, 3, 'p', o));
      if (state === 2) continue; // already over
      const system = raw(c, 15, 'none') === 0, pid = system ? 0 : int((o) => call(c, 14, 'p', o)), exe = system ? '' : exeOf(pid);
      if (!system && !exe) continue;
      const v = cast(c, ID.ISimple);
      out.push({ key: system ? 'system' : exe, exe, playing: state === 1, vol: float((o) => call(v, 4, 'p', o)), mute: !!int((o) => call(v, 6, 'p', o)), v });
    } catch {}
  }
  return out;
}

const does = {
  state() {
    const all = make(ID.devices, ID.IDevices), out = main(all, OUT), mic = main(all, IN), apps = new Map();
    if (out) for (const { v, ...s } of sessions(out)) { const was = apps.get(s.key); if (!was) apps.set(s.key, s); else { was.playing ||= s.playing; was.mute &&= s.mute; was.vol = Math.max(was.vol, s.vol); } }
    const pick = (dev) => { try { return { id: idOf(dev), name: nameOf(dev) || 'Speakers' }; } catch { return null; } };
    let input = null; try { input = mic && { ...pick(mic), ...volume(mic).get() }; } catch {}
    return { out: out && { ...pick(out), ...volume(out).get() }, outs: list(all, OUT).map(pick).filter(Boolean), mic: input, apps: [...apps.values()] };
  },
  set(what, key, value) {
    const all = make(ID.devices, ID.IDevices), dev = main(all, what === 'mic' ? IN : OUT);
    if (what === 'device') { const p = make(ID.policy, ID.IPolicy), s = Buffer.from(key + '\0', 'utf16le'); for (const role of [0, 1, 2]) call(p, 13, 'pi', s, role); return; }
    if (!dev) throw new Error('No sound device was found.');
    const vol = typeof value === 'number' ? Math.max(0, Math.min(1, value)) : null;
    if (what !== 'app') { const v = volume(dev); if (vol === null) v.mute(value); else v.vol(vol); return; }
    for (const s of sessions(dev)) if (s.key === key) { if (vol === null) call(s.v, 5, 'ip', value ? 1 : 0, null); else call(s.v, 3, 'fp', vol, null); }
  },
};

Init(null, 0);
process.parentPort.on('message', ({ data: { id, op, args } }) => {
  let r; try { r = { id, value: does[op](...args) }; } catch (e) { r = { id, error: e.message }; } finally { drop(); }
  process.parentPort.postMessage(r);
});
