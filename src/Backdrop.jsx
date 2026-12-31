import { useEffect, useRef, useState } from 'react';
import { sceneOf, themeOf } from './theme.js';
import { WORLDS } from './worlds.js';

/**
 * What the rest of the page tells the background. `ring` is where the neon rings go: { x, y, r } in page pixels, or null for none.
 * `tint` is four colors that take over for a while, such as those of an album cover. `burst` sends a wave of light outwards.
 */
export const stage = { ring: null, tint: null, at: -1e9, burst: () => { stage.at = performance.now(); }, covered: false };
const mouse = { x: 0, y: 0 };
addEventListener('pointermove', (e) => { mouse.x = e.clientX / innerWidth - .5; mouse.y = e.clientY / innerHeight - .5; }, { passive: true });

const FRAG = `precision highp float;
uniform vec2 R; uniform float T, G; uniform vec3 C[4]; uniform vec4 O; uniform vec2 M; uniform float B;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float f(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return v; }
vec3 wheel(float a) { a = fract(a) * 4.; vec3 c = mix(C[0], C[1], smoothstep(0., 1., a)); c = mix(c, C[2], smoothstep(1., 2., a)); c = mix(c, C[3], smoothstep(2., 3., a)); return mix(c, C[0], smoothstep(3., 4., a)); }
void main() {
  vec2 o = (gl_FragCoord.xy - .5 * R) / R.y, p = o + M * .045, m = vec2(M.x * R.x / R.y, M.y);
  p *= 1. - .22 * B * smoothstep(0., .7, length(o));
  vec2 s = mat2(.86, .51, -.51, .86) * p;
  float t = T * .035;
  vec2 q = vec2(f(p * 1.4 + t), f(p * 1.4 - t + 7.));
  vec3 c = vec3(0.);
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    float y = s.y * 1.15 + (k - 1.5) * .46 + (f(vec2(s.x * .85 + k * 3.1 + t * (1. + k * .3), t * .7 + k * 5.)) - .5) * 1.5;
    float w = .07 + .2 * n(vec2(s.x * 1.2 - t * 2. + k * 9., k));
    float band = exp(-y * y / (w * w)), silk = .35 + .65 * n(vec2(s.x * 1.8 + q.x * 3., s.y * 15. + q.y * 6. + k * 4.));
    float edge = exp(-abs(y - w * .7) * 34.) * .55;
    float mask = smoothstep(.22, .8, n(s * .95 + vec2(t * 1.5 + k * 11., k * 2.3)));
    c += C[i] * (band * silk * .55 + edge) * mask;
  }
  c *= .3 + .7 * smoothstep(.15, .95, length(p * vec2(.8, 1.15)));
  c += wheel(T * .015) * .075 * exp(-length(o - m) * 4.2);
  // Dust at three depths. What is closer moves further with the mouse.
  for (int i = 0; i < 3; i++) {
    float k = float(i) + 1.; vec2 g = o * (25. - k * 5.) + M * k * 1.5 + vec2(T * .03 * k, T * .018 + k * 7.), id = floor(g);
    float z = h(id + k * 17.); if (z > .8) { vec2 at = vec2(h(id + 3.1), h(id + 9.7)) * .7 + .15; float d = length(fract(g) - at), tw = .5 + .5 * sin(T * (.5 + z) + z * 90.); c += mix(vec3(1.), C[i], .55) * tw * (.05 + .05 * k) * smoothstep(.045 + .02 * k, 0., d); }
  }
  if (B > .001) { float w = length(o) - (1. - B) * 1.5; c += wheel(atan(o.y, o.x) / 6.2832 + T * .05) * B * (.9 * exp(-abs(w) * 16.) + .25 * exp(-abs(w) * 4.)); }
  if (O.w > .001) c *= 1. - .72 * O.w * smoothstep(1.12, .55, length((gl_FragCoord.xy - O.xy) / O.z));
  c = 1. - exp(-c * 1.35 * G);
  c += vec3(.014, .018, .028) + (h(gl_FragCoord.xy + fract(T)) - .5) / 160.;
  gl_FragColor = vec4(c, 1.);
}`;
// The soft background is drawn small and stretched. The rings are thin, so they are added at every pixel the screen has.
// Adding light the way a screen blend does gives the same colors as drawing both at once.
const RINGS = `precision highp float;
uniform sampler2D S; uniform vec2 R; uniform float T, G; uniform vec3 C[4]; uniform vec4 O;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 wheel(float a) { a = fract(a) * 4.; vec3 c = mix(C[0], C[1], smoothstep(0., 1., a)); c = mix(c, C[2], smoothstep(1., 2., a)); c = mix(c, C[3], smoothstep(2., 3., a)); return mix(c, C[0], smoothstep(3., 4., a)); }
void main() {
  vec3 b = texture2D(S, gl_FragCoord.xy / R).rgb, c = vec3(0.);
  vec2 d = (gl_FragCoord.xy - O.xy) / O.z; float r = length(d);
  if (O.w > .001 && r < 1.8) {
    float a = atan(d.y, d.x);
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      float e = 1. + .028 * sin(a * (2. + k) + T * (.42 + k * .13) + k * 2.1) + .016 * sin(a * (5. - k) - T * .5 + k);
      float g = abs(r - e), pulse = .55 + .45 * sin(a * 1. + T * (.5 + k * .22) + k * 2.);
      c += wheel(a / 6.2832 + T * .02 + k * .3) * O.w * pulse * (.0042 / (g + .0042) * .95 + .2 * exp(-g * 11.)) * smoothstep(1.8, 1.4, r);
    }
  }
  c = 1. - (1. - b) * exp(-c * 1.35 * G);
  gl_FragColor = vec4(c + (h(gl_FragCoord.xy + fract(T)) - .5) / 200., 1.);
}`;

function start(canvas, get, world) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const make = (frag, names) => {
    const pr = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0, 1); }'], [gl.FRAGMENT_SHADER, frag]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(pr, s); }
    gl.bindAttribLocation(pr, 0, 'a'); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.error('background: ' + gl.getAttachedShaders(pr).map((s) => gl.getShaderInfoLog(s)).join(' ')); return null; }
    return { pr, u: Object.fromEntries(names.map((k) => [k, gl.getUniformLocation(pr, k)])) };
  };
  const [place, neon] = WORLDS[world] || [FRAG, 1], soft = make(place, ['R', 'T', 'G', 'C', 'O', 'M', 'B']), sharp = soft && make(RINGS, ['S', 'R', 'T', 'G', 'C', 'O']);
  if (!sharp) return null;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture(), small = gl.createFramebuffer(); let sw = 0, sh = 0;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const best = world ? Math.min(1.3, devicePixelRatio) : .7, least = world ? .45 : .3; let calm = 0, rose = 0, wait = 6000;
  let raf, last = 0, drawn = 0, time = 40 + Math.random() * 200, scale = best, fine = 1, slow = 0, count = 0, ring = [0, 0, 1, 0], gap = 0, shown = null, mix = null, look = [0, 0];
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    if (stage.covered) { last = now; return; }
    const { colors, motion, glow, depth } = get(), still = motion === 'off';
    const step = now - last; last = now;
    // Slow graphics get a coarser background first, then coarser rings, then fewer frames.
    // A slow moment passes, for example while a game loads. The quality then comes back, and each time that turns out to be too early it waits longer.
    if (!still && step < 2500) { slow += step; if (++count >= 24 || (count >= 5 && slow > 900)) { const avg = slow / count; slow = count = 0;
      if (avg > 26) { calm = 0; if (rose && now - rose < 9000) wait = Math.min(600000, wait * 3); rose = 0; if (!gap) { if (scale > least) scale = Math.max(least, scale * (avg > 90 ? .5 : .72)); else if (fine > .5) fine *= .7; else gap = avg * 5; } }
      else if (avg < 20 && (gap || fine < 1 || scale < best)) { calm ||= now; if (now - calm > wait) { calm = now; rose = now; if (gap) gap = 0; else if (fine < 1) fine = Math.min(1, fine / .7); else scale = Math.min(best, scale / .72); } } } }
    if (now - drawn < (gap || (motion === 'calm' ? 40 : world ? 28 : 15))) return;
    const dt = Math.min(.1, (now - drawn) / 1000); drawn = now;
    const W = innerWidth, H = innerHeight, w = Math.round(W * scale), h = Math.round(H * scale), px = devicePixelRatio * fine, fw = Math.round(W * px), fh = Math.round(H * px), to = stage.ring;
    if (to) { if (ring[3] < .02) ring = [to.x, to.y, to.r, ring[3]]; for (const [i, v] of [to.x, to.y, to.r].entries()) ring[i] += (v - ring[i]) * Math.min(1, dt * 9); }
    ring[3] = still ? +!!to : ring[3] + ((to ? 1 : 0) - ring[3]) * Math.min(1, dt * 4);
    const want = (stage.tint || colors).flatMap((c) => [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 1.4)), k = still || !mix ? 1 : Math.min(1, dt * 2.6);
    mix = mix ? mix.map((v, i) => v + (want[i] - v) * k) : want;
    for (const [i, v] of [mouse.x, -mouse.y].entries()) look[i] += ((still || !depth ? 0 : v) - look[i]) * Math.min(1, dt * 3.5);
    const wave = still ? 0 : Math.max(0, 1 - (now - stage.at) / 1500) ** 1.6;
    const sig = [w, h, fw, fh, mix, glow, ring.map((v) => v.toFixed(2))].join();
    if (still && sig === shown) return;
    shown = sig;
    if (canvas.width !== fw || canvas.height !== fh) { canvas.width = fw; canvas.height = fh; }
    if (sw !== w || sh !== h) { sw = w; sh = h; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, small); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); }
    if (!still) time += dt * (motion === 'calm' ? .4 : 1);
    const draw = ({ pr, u }, into, w, h, k) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.viewport(0, 0, w, h); gl.useProgram(pr);
      gl.uniform2f(u.R, w, h); gl.uniform1f(u.T, time); gl.uniform1f(u.G, glow); gl.uniform3fv(u.C, mix);
      gl.uniform4f(u.O, ring[0] * k, h - ring[1] * k, ring[2] * k, u.S && !neon ? 0 : ring[3]);
      if (u.M) { gl.uniform2f(u.M, look[0], look[1]); gl.uniform1f(u.B, wave); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    draw(soft, small, w, h, scale); draw(sharp, null, fw, fh, px);
  };
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
}

/** A picture or a video of the person's own. It leans a little away from the mouse, which gives it depth. */
function Wall({ s, still }) {
  const ref = useRef(), src = `nexus://icon/${s.wallpaper}`, film = /\.(mp4|webm|m4v)$/i.test(s.wallpaper);
  useEffect(() => {
    if (still || !s.depth) { ref.current.style.transform = ''; return; }
    let raf, x = 0, y = 0; const go = () => { raf = requestAnimationFrame(go); if (stage.covered) return; const dx = -mouse.x - x, dy = -mouse.y - y; if (Math.abs(dx) + Math.abs(dy) < .0008) return; x += dx * .06; y += dy * .06; if (ref.current) ref.current.style.transform = `translate3d(${(x * 3.4).toFixed(3)}%, ${(y * 3.4).toFixed(3)}%, 0)`; };
    go(); return () => cancelAnimationFrame(raf);
  }, [still, s.depth, s.wallpaper]);
  useEffect(() => { const v = ref.current.querySelector('video'); if (!v) return; const f = () => { if (stage.covered || document.hidden || still) v.pause(); else v.play().catch(() => {}); }; f(); addEventListener('nexus-covered', f); document.addEventListener('visibilitychange', f); return () => { removeEventListener('nexus-covered', f); document.removeEventListener('visibilitychange', f); }; }, [src, still]);
  return <div className="wall" key={src}><div className={s.depth && !still ? 'deep' : ''} ref={ref}>{film ? <video src={src} muted loop playsInline preload="auto" crossOrigin="anonymous" /> : <img src={src} alt="" draggable={false} />}</div><i style={{ opacity: s.dim }} /></div>;
}

export function Backdrop({ settings: s }) {
  const ref = useRef(), now = useRef();
  const [plain, setPlain] = useState(false), [turn, setTurn] = useState(0), theme = themeOf(s);
  const motion = s.motion === 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : s.motion;
  now.current = { colors: sceneOf(s), motion, glow: s.glow, depth: s.depth };
  useEffect(() => { if (s.wallpaper || plain) return; const c = ref.current, stop = start(c, () => now.current, WORLDS[theme] && theme); if (!stop) { setPlain(true); return; }
    // The graphics card can forget everything, for example after a driver restarts. A new canvas then takes over.
    let t; const lost = () => { stop(); t = setTimeout(() => (turn < 8 ? setTurn(turn + 1) : setPlain(true)), 800); };
    c.addEventListener('webglcontextlost', lost, { once: true });
    return () => { clearTimeout(t); c.removeEventListener('webglcontextlost', lost); stop(); }; }, [!!s.wallpaper, plain, turn, theme]);
  if (s.wallpaper) return <Wall s={s} still={motion === 'off'} />;
  return plain ? <div className="aurora"><i /><i /><i /><i /></div> : <canvas className="scene" key={theme + turn} ref={ref} aria-hidden />;
}
