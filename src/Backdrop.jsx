import { useEffect, useRef, useState } from 'react';
import { sceneOf } from './theme.js';

/** The home page sets where the neon rings go: { x, y, r } in page pixels, or null for none. */
export const stage = { ring: null };

const FRAG = `precision highp float;
uniform vec2 R; uniform float T, G; uniform vec3 C[4]; uniform vec4 O;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float f(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return v; }
vec3 wheel(float a) { a = fract(a) * 4.; vec3 c = mix(C[0], C[1], smoothstep(0., 1., a)); c = mix(c, C[2], smoothstep(1., 2., a)); c = mix(c, C[3], smoothstep(2., 3., a)); return mix(c, C[0], smoothstep(3., 4., a)); }
void main() {
  vec2 p = (gl_FragCoord.xy - .5 * R) / R.y, s = mat2(.86, .51, -.51, .86) * p;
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
  c *= .34 + .66 * smoothstep(.15, .95, length(p * vec2(.8, 1.15)));
  if (O.w > .001) {
    vec2 d = (gl_FragCoord.xy - O.xy) / O.z; float r = length(d), a = atan(d.y, d.x);
    c *= 1. - .72 * O.w * smoothstep(1.12, .55, r);
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      float e = 1. + .028 * sin(a * (2. + k) + T * (.42 + k * .13) + k * 2.1) + .016 * sin(a * (5. - k) - T * .5 + k);
      float g = abs(r - e), pulse = .55 + .45 * sin(a * 1. + T * (.5 + k * .22) + k * 2.);
      c += wheel(a / 6.2832 + T * .02 + k * .3) * O.w * pulse * (.0042 / (g + .0042) * .95 + .2 * exp(-g * 11.));
    }
  }
  c = 1. - exp(-c * 1.35 * G);
  c += vec3(.014, .018, .028) + (h(gl_FragCoord.xy + fract(T)) - .5) / 160.;
  gl_FragColor = vec4(c, 1.);
}`;

function start(canvas, get) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const pr = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0, 1); }'], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(pr, s); }
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.error('background: ' + gl.getAttachedShaders(pr).map((s) => gl.getShaderInfoLog(s)).join(' ')); return null; }
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['R', 'T', 'G', 'C', 'O'].map((k) => [k, gl.getUniformLocation(pr, k)]));
  let raf, last = 0, drawn = 0, time = 40 + Math.random() * 200, scale = .7, slow = 0, count = 0, ring = [0, 0, 1, 0], gap = 0, shown = null;
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const { colors, motion, glow } = get(), still = motion === 'off';
    const step = now - last; last = now;
    // Slow graphics get a coarser picture first, then fewer frames.
    if (!still && step < 1000) { slow += step; if (++count === 24) { const avg = slow / count; slow = count = 0; if (avg > 26 && !gap) { if (scale > .3) scale *= .72; else gap = avg * 5; } } }
    if (now - drawn < (gap || (motion === 'calm' ? 40 : 15))) return;
    const dt = Math.min(.1, (now - drawn) / 1000); drawn = now;
    const W = innerWidth, H = innerHeight, w = Math.round(W * scale), h = Math.round(H * scale), to = stage.ring;
    if (to) { if (ring[3] < .02) ring = [to.x, to.y, to.r, ring[3]]; for (const [i, v] of [to.x, to.y, to.r].entries()) ring[i] += (v - ring[i]) * Math.min(1, dt * 9); }
    ring[3] = still ? +!!to : ring[3] + ((to ? 1 : 0) - ring[3]) * Math.min(1, dt * 4);
    const sig = [w, h, colors, glow, ring.map((v) => v.toFixed(2))].join();
    if (still && sig === shown) return;
    shown = sig;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    if (!still) time += dt * (motion === 'calm' ? .4 : 1);
    gl.uniform2f(u.R, w, h); gl.uniform1f(u.T, time); gl.uniform1f(u.G, glow);
    gl.uniform3fv(u.C, colors.flatMap((c) => [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 1.4)));
    gl.uniform4f(u.O, ring[0] * scale, h - ring[1] * scale, ring[2] * scale, ring[3]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
}

export function Backdrop({ settings: s }) {
  const ref = useRef(), now = useRef();
  const [plain, setPlain] = useState(false);
  now.current = { colors: sceneOf(s), motion: s.motion === 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : s.motion, glow: s.glow };
  useEffect(() => { if (s.wallpaper || plain) return; const stop = start(ref.current, () => now.current); if (!stop) setPlain(true); return stop || undefined; }, [!!s.wallpaper, plain]);
  if (s.wallpaper) return <div className="wall" style={{ backgroundImage: `linear-gradient(rgb(4 6 10 / ${s.dim}), rgb(4 6 10 / ${s.dim})), url("nexus://icon/${s.wallpaper}")` }} />;
  return plain ? <div className="aurora"><i /><i /><i /><i /></div> : <canvas className="scene" ref={ref} aria-hidden />;
}
