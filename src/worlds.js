// The places the themes are set in, drawn live. O is the middle of the home page: where it is, how large, and how much of it shows.
const HEAD = `precision highp float;
uniform vec2 R; uniform float T, G; uniform vec3 C[4]; uniform vec4 O; uniform vec2 M; uniform float B;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float f(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return v; }
float stars(vec2 p, float k) { vec2 g = floor(p * k), q = fract(p * k) - .5; float z = h(g + 3.7); vec2 at = (vec2(h(g + 1.3), h(g + 8.1)) - .5) * .7; float d = length(q - at); return step(.72, z) * (.35 + .65 * z) * (.6 + .4 * sin(T * (.4 + z) + z * 80.)) * (smoothstep(.09, 0., d) + .25 * smoothstep(.3, 0., d) * step(.96, z)); }
`, TAIL = (dark) => `
  if (B > .001) { float w = length(o) - (1. - B) * 1.5; c += mix(C[0], C[1], .5 + .5 * sin(atan(o.y, o.x) * 2.)) * B * (.8 * exp(-abs(w) * 16.) + .2 * exp(-abs(w) * 4.)); }
  c = 1. - exp(-c * 1.25 * mix(1., G, .8));
  c += ${dark} + (h(gl_FragCoord.xy + fract(T)) - .5) / 170.;
  gl_FragColor = vec4(c, 1.);
}`, MAIN = `void main() {
  vec2 o = (gl_FragCoord.xy - .5 * R) / R.y, d = (gl_FragCoord.xy - O.xy) / O.z; float r = length(d), W = O.w; vec3 c = vec3(0.);
`;

/** A black sun. Its corona streams outwards, and a bead of light travels around the edge. */
const eclipse = HEAD + MAIN + `
  vec2 p = o + M * .04; float t = T * .02, m = f(p * 1.5 + vec2(t, 0.) + f(p * 2.1 - t) * 1.4), k = f(p * 1.1 + 9. - t);
  c += C[3] * .34 * pow(m, 2.6) + C[0] * .3 * pow(k, 3.) + C[2] * .3 * pow(f(p * 2.3 + 20.), 4.);
  c += vec3(1., .93, .84) * (stars(o + M * .06, 26.) * .7 + stars(o + M * .1 + 4., 13.));
  if (W > .001) {
    vec2 u = d / max(r, .001); float x = max(r - 1., 0.);
    float s = f(u * 3.2 + vec2(0., r * .35 - T * .025)), fine = n(u * 17. + vec2(r * .8, -T * .06)), ray = pow(s * 1.45, 3.) * (.6 + .7 * fine);
    float side = .72 + .28 * cos(atan(d.y, d.x) * 2.);
    vec3 cor = mix(vec3(1., .9, .74), mix(C[1], C[0], .55), smoothstep(0., .34, x)); cor = mix(cor, mix(C[2], C[3], smoothstep(.3, 1.1, x)), smoothstep(.16, .9, x));
    float out1 = smoothstep(.985, 1.004, r);
    c *= mix(1., .3, W * smoothstep(1.02, .96, r));
    c += cor * W * out1 * (exp(-x * 9.) * .62 + ray * exp(-x * (1.9 / side)) * 1.25 + exp(-x * 34.) * .8);
    float a = T * .045 + .75; vec2 b = vec2(cos(a), sin(a)); float l = length(d - b), near = .5 + .5 * dot(u, b);
    c += vec3(1., .86, .7) * W * (.0035 / (abs(r - 1.) + .0045)) * (.25 + .9 * pow(near, 5.));
    float flame = f(u * 7. + T * .05); c += C[2] * W * exp(-abs(r - 1.012 - .05 * pow(flame, 3.)) * 60.) * smoothstep(.5, .8, flame);
    c += vec3(1., .95, .86) * W * (.0022 / (l * l + .0016) + .012 / (abs(d.y - b.y) * 26. + .06) * exp(-abs(d.x - b.x) * 3.4) * .6);
    c += C[3] * .07 * W * smoothstep(1., .2, r);
  }` + TAIL('vec3(.016, .010, .016)');

/** Under water: shafts of light, drifting jellyfish, and a bubble in the middle. */
const lagoon = HEAD + `
float ca(vec2 p) { p = mod(p * 6.2832, 6.2832) - 250.; vec2 i = p; float v = 1., t = T * .32; for (int k = 0; k < 5; k++) { float z = t * (1. - 3. / float(k + 2)); i = p + vec2(cos(z - i.x) + sin(z + i.y), sin(z - i.y) + cos(z + i.x)); v += 1. / length(vec2(p.x / (sin(i.x + z) / .005), p.y / (cos(i.y + z) / .005))); } v = 1.17 - pow(v / 5., 1.4); return min(pow(abs(v), 8.), 1.6); }
vec3 jelly(vec2 q, vec3 a, vec3 b, float k) { float beat = sin(T * .9 + k * 2.); q.x *= 1. + .09 * beat; vec2 e = vec2(q.x, q.y * 1.22 + .12 * q.x * q.x); float l = length(e), up = smoothstep(-.16, .04, q.y); vec3 c = a * up * (exp(-abs(l - 1.) * 15.) * .85 + smoothstep(1., .2, l) * .2 + smoothstep(1., .75, l) * pow(abs(sin(atan(q.x, q.y + .5) * 9.)), 6.) * .28);
  c += b * up * exp(-length(q - vec2(0., .32)) * 4.5) * .75; float dn = smoothstep(.06, -.1, q.y); for (int j = 0; j < 7; j++) { float g = float(j) - 3., y = -q.y, x = g * .27 * (1. - .08 * y) + sin(y * 2.4 - T * 1.1 + g * 1.7 + k) * .13 * y * .6; c += mix(a, b, abs(g) / 3.) * dn * exp(-abs(q.x - x) * (24. + 10. * abs(g))) * exp(-y * (.62 + .12 * abs(g))) * .7; } return c; }
` + MAIN + `
  vec2 p = o + M * .05; float up = smoothstep(-.62, .62, p.y);
  c = mix(vec3(.004, .016, .05), mix(vec3(0., .10, .16), C[0] * .24, .5), up * up) + C[1] * .05 * (1. - up);
  float s = (p.x + .22) / (1.5 - p.y), sh = pow(n(vec2(s * 9. + T * .06, T * .05)), 3.) + .6 * pow(n(vec2(s * 21. - T * .05, 4.)), 4.);
  c += mix(C[0], vec3(.8, 1., 1.), .35) * sh * .42 * up * up;
  c += mix(C[0], vec3(1.), .3) * ca(vec2(p.x * 1.2, p.y * 2.4)) * .17 * smoothstep(-.05, .55, p.y);
  c += jelly((p - vec2(-.47 + .03 * sin(T * .07), -.10 + .05 * sin(T * .11))) / .115, C[2], C[3], 0.) * .8;
  c += jelly((p - vec2(.50 + .03 * sin(T * .06 + 2.), .22 + .04 * sin(T * .13 + 1.))) / .075, C[3], C[1], 1.) * .65;
  c += jelly((p - vec2(.33 + .02 * sin(T * .08), -.37 + .03 * sin(T * .1 + 3.))) / .05, C[2], C[0], 2.) * .5;
  for (int i = 0; i < 3; i++) { float k = float(i) + 1.; vec2 g = o * (17. - k * 3.5) + M * k * 1.5 + vec2(sin(T * .1 + k) * .6, -T * .05 * k), id = floor(g); float z = h(id + k * 17.); if (z > .74) { vec2 at = vec2(h(id + 3.1), h(id + 9.7)) * .6 + .2; float l = length(fract(g) - at), tw = .5 + .5 * sin(T * (.6 + z) + z * 90.); c += mix(C[0], z > .88 ? C[2] : vec3(1.), .4) * tw * (smoothstep(.06, 0., l) * .8 + smoothstep(.2, 0., l) * .16); } }
  if (W > .001) {
    float a = atan(d.y, d.x), e = 1. + .012 * sin(a * 3. + T * .7) + .008 * sin(a * 5. - T * .9), q = r / e, in1 = smoothstep(1.004, .99, q), th = q * q * 6. + a + f(d * 1.6 + T * .05) * 5. + T * .12;
    vec3 film = .5 + .5 * cos(vec3(0., 2.1, 4.2) + th); film = mix(film, mix(C[0], C[2], .5 + .5 * sin(th + 1.)), .5);
    c *= mix(1., .42 + .5 * smoothstep(.72, 1., q), W * in1);
    c += film * W * in1 * (pow(q, 9.) * .75 + pow(q, 26.) * .8); c += film * W * exp(-abs(q - 1.) * 70.) * .8 + C[0] * W * (1. - in1) * exp(-(q - 1.) * 5.5) * .17;
    vec2 u = d / max(r, .001); c += vec3(1.) * W * (exp(-abs(q - .91) * 60.) * smoothstep(.86, .99, dot(u, normalize(vec2(-.75, .66)))) * .85 + exp(-abs(q - .93) * 80.) * smoothstep(.955, 1., dot(u, normalize(vec2(.7, -.7)))) * .5);
  }` + TAIL('vec3(.004, .012, .022)');

/** A lake between mountains, with the moon behind the clock and petals on the wind. */
const moonrise = HEAD + `
float ridge(float x, float k) { return f(vec2(x * (1.3 + k * .55) + k * 13.7, k * 5.1)) * .34 + .05 * n(vec2(x * 9. + k * 31., 2.)); }
vec3 sky(vec2 p) { float y = p.y; vec3 c = mix(mix(C[0], C[2], .45) * .42, C[3] * .13 + vec3(.012, .012, .045), smoothstep(-.28, .34, y)); c = mix(c, vec3(.010, .010, .036), smoothstep(.1, .75, y) * .8);
  float cl = f(vec2(p.x * 1.5 + T * .008, y * 5.) + f(p * 2.) * 1.2); c += mix(C[0], C[1], .5 + y) * smoothstep(.5, .85, cl) * .17 * smoothstep(-.3, .1, y); return c; }
vec3 land(vec2 p, vec3 c, vec3 mist) { for (int i = 0; i < 4; i++) { float k = float(i), x = p.x + M.x * .02 * k + k * 3., top = ridge(x, k) - .235 - k * .06, e = .0022; float on = smoothstep(top + e, top - e, p.y); vec3 g = mix(mix(C[1], C[0], .4) * .2, vec3(.012, .010, .035), .34 + k * .21); g += mist * .5 * exp(-max(top - p.y, 0.) * 40.) * (.5 - k * .1); g = mix(g, mist * .55, smoothstep(.02, .2, top - p.y) * (.5 - .11 * k)); c = mix(c, g, on); } return c; }
` + MAIN + `
  vec2 p = o + M * .025; float shore = -.33; vec3 mist = mix(C[0], C[2], .3) * .5; vec2 q = p; float water = smoothstep(shore + .001, shore - .001, p.y);
  if (p.y < shore) { q.y = 2. * shore - p.y; float dp = shore - p.y; q.x += (n(vec2(p.x * 18., p.y * 130. + T * .7)) - .5) * .05 * (.25 + dp * 5.); q.y += (n(vec2(p.x * 9., p.y * 170. - T * .5)) - .5) * .04; }
  c = sky(q); if (p.y > shore) c += vec3(.9, .92, 1.) * (stars(o + M * .03, 30.) * .8 + stars(o + 5., 15.)) * smoothstep(-.12, .3, p.y);
  if (W > .001) { vec2 mc = (O.xy - .5 * R) / R.y; vec2 u = (q - M * .025 - mc) / (O.z / R.y); float l = length(u), disc = smoothstep(1.004, .994, l), mare = f(u * 1.7 + 3.) * .65 + f(u * 5.) * .35;
    float sh = pow(clamp(dot(vec3(u, sqrt(max(0., 1. - l * l))), normalize(vec3(-.6, .62, .28))), 0., 1.), 1.2);
    vec3 mo = mix(mix(C[1], C[0], .5) * .17, mix(vec3(1., .9, .92), C[2], .45) * .95 + C[0] * .1, sh * .9) * (.6 + .7 * mare); mo = mix(mo, vec3(.03, .025, .08), smoothstep(.98, .25, l) * .5);
    c = mix(c, mo, disc * W); c += mix(C[2], vec3(1., .92, .86), .4) * W * (exp(-abs(l - 1.) * 55.) * (.12 + .5 * smoothstep(-.4, 1., dot(u, vec2(-.68, .73)))) + (1. - disc) * exp(-(l - 1.) * 4.) * .24);
    float veil = smoothstep(.52, .8, f(vec2(q.x * 2.2 - T * .012, q.y * 11.) + 7.)); c = mix(c, mix(C[0], C[1], .5) * .3, veil * .4 * W * smoothstep(1.3, .4, l)); }
  c = land(q, c, mist); if (p.y < shore) { c = c * .62 + C[3] * .02; c += mix(C[2], vec3(1.), .4) * pow(n(vec2(p.x * 34., p.y * 240. + T * .9)), 9.) * .8 * exp(-abs(p.x - (O.x / R.x - .5) * R.x / R.y) * 3.6) * W; } c += mist * exp(-abs(p.y - shore) * 26.) * .34;
  for (int i = 0; i < 3; i++) { float k = float(i) + 1.; vec2 g = o * (13. - k * 2.8) + M * k + vec2(-T * .13 * k * .5 + sin(T * .3 + o.y * 4.) * .2, T * .10 * k * .6), id = floor(g); float z = h(id + k * 11.); if (z > .8) { vec2 at = vec2(h(id + 3.1), h(id + 9.7)) * .5 + .25, l = fract(g) - at; float a = T * (.5 + z) + z * 40.; l = mat2(cos(a), -sin(a), sin(a), cos(a)) * l; l.y *= 2. + sin(T * 1.3 + z * 60.); float b = smoothstep(.062, .045, length(l) + .02 * step(0., l.x) * l.x * 9.); c = mix(c, mix(C[0], vec3(1., .9, .93), .45) * (.55 + .1 * k), b * .9); } }` + TAIL('vec3(.008, .008, .018)');

/** A chart of the night sky, with its lines and its constellations. */
const astrolabe = HEAD + `
vec2 pt(vec2 i) { return i + .5 + (vec2(h(i + 2.7), h(i + 6.3)) - .5) * .8; }
float seg(vec2 p, vec2 a, vec2 b) { vec2 u = p - a, v = b - a; return length(u - v * clamp(dot(u, v) / dot(v, v), 0., 1.)); }
` + MAIN + `
  vec2 p = o + M * .03, s = mat2(.8, .6, -.6, .8) * p; float way = f(vec2(s.x * 1.4 + T * .003, s.y * 3.) + f(p * 3.) * .8), band = exp(-s.y * s.y * 7.);
  c = vec3(.006, .014, .036) + C[1] * .10 * f(p * 1.3 + 4.) + mix(C[1], C[3], .4) * band * pow(way, 2.) * .6 + C[0] * band * pow(f(p * 4. + 11.), 4.) * .9;
  c *= 1. - .55 * smoothstep(.45, .7, f(p * 5. + 3.)) * band;
  c += vec3(1., .95, .85) * (stars(p, 34.) * .55 + stars(p + 7., 60.) * .3 * (1. + 2. * band));
  float px = 1.1 / R.y; vec2 g = p * 4.6 + 20., id = floor(g); float ln = 1e3, sp = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 i = id + vec2(x, y), a = pt(i); float z = h(i + .5), l = length(g - a); sp += (.0016 / (l * l + .0012) * .8 + .05 * exp(-l * 9.)) * step(.25, z); if (z > .42) ln = min(ln, max(seg(g, a, pt(i + vec2(1, 0))), .0) + step(h(i + vec2(1, 0) + .5), .25) * 9.); if (z > .25 && z < .72) ln = min(ln, seg(g, a, pt(i + vec2(0, 1))) + step(h(i + vec2(0, 1) + .5), .25) * 9.); }
  c += mix(C[2], vec3(1.), .4) * min(sp, 1.6) * .6 + C[0] * smoothstep(px * 4.6 * 1.6, 0., ln) * .32;
  vec2 q = W > .001 ? d : o * 2.4; float l = length(q), a = atan(q.y, q.x) + T * .004, e = 1.6 / (O.z > 2. && W > .001 ? O.z : R.y * .42);
  float far = smoothstep(1.2, 1.5, l), arcs = smoothstep(e, 0., abs(fract(l * 1.9) - .5) / 1.9) , rad = smoothstep(e / max(l, .3), 0., abs(fract(a / 6.2832 * 24.) - .5) / 24. * 6.2832); c += C[0] * (arcs * .16 + rad * .13) * far;
  vec2 q2 = q - vec2(.5, .34); c += C[0] * smoothstep(e, 0., abs(length(q2) - 1.75)) * .2 * far;
  if (W > .001) { c = mix(c, vec3(.008, .016, .04) + C[1] * .05 * (1. - r) + c * .16, W * smoothstep(1.0, .97, r)); c += C[0] * W * exp(-abs(r - 1.) * 9.) * .13; }` + TAIL('vec3(.006, .009, .018)');

/** A city at night in the rain, seen over wet ground. */
const skyline = HEAD + `
vec3 city(vec2 p) { float y = p.y; vec3 glow = mix(C[0], C[3], .3), c = mix(glow * .5, C[2] * .10 + vec3(.012, .008, .035), smoothstep(-.3, .2, y)); c = mix(c, vec3(.010, .008, .028), smoothstep(.12, .6, y)); c += mix(C[0], C[1], .5 + .5 * sin(p.x * 2.)) * .16 * pow(f(vec2(p.x * 1.6 + T * .012, y * 3.)), 2.) * smoothstep(.55, -.1, y);
  for (int i = 0; i < 4; i++) { float k = float(i), sc = 17. - k * 3.4, x = p.x * sc + k * 7.3 + M.x * (.3 + k * .5), id = floor(x), u = fract(x), z = h(vec2(id, k)), z2 = h(vec2(id, k + 40.)); float top = -.20 + z * (.24 + .05 * k) * (.55 + .45 * smoothstep(.1, .7, abs(id - k * 7.3) / sc)) + .09 * smoothstep(.75, 1., z) - k * .035; float st = step(.5, z2) * .025 * step(abs(u - .5), .24), gap = .03 + .07 * z2; float in1 = step(gap, u) * step(u, 1. - gap) * step(y, top + st) + step(abs(u - .5), .012 * sc * .1) * step(.6, z2) * step(y, top + .07);
    in1 = min(in1, 1.); vec3 b = mix(glow * .16 + C[2] * .06, vec3(.010, .009, .028), .3 + k * .22); b += glow * .22 * exp(-(y + .33) * 13.) * (1. - k * .2);
    vec2 w = vec2(u * (5. + floor(z * 4.)), y * (95. - k * 9.)), wi = floor(w), wf = fract(w); float on = step(.62 + .16 * z2, h(wi + id * 3.1 + k)) * step(.2, wf.x) * step(wf.x, .8) * step(.25, wf.y) * step(wf.y, .78); on *= .55 + .45 * step(.03, fract(h(wi + 9.) + T * .013)); vec3 wc = mix(vec3(1., .8, .52), h(vec2(id, 5. + k)) > .55 ? C[1] : C[0], step(.45, h(wi * 1.7 + id)) * .8); b += wc * on * (.24 + .16 * k);
    float sign = step(.8, z2) * step(abs(u - .82), .045) * step(y, top - .03) * step(top - .15, y); b += (z > .5 ? C[0] : C[1]) * sign * (.8 + .2 * sin(T * 3. + z * 40.)); b += (z > .5 ? C[0] : C[1]) * step(.8, z2) * exp(-abs(u - .82) * 7.) * smoothstep(top - .2, top - .08, y) * .28 * step(y, top); c = mix(c, b, in1); if (z > .85) c += C[0] * exp(-length(vec2((u - .5) / sc, y - top - .07)) * 190.) * (.5 + .5 * sin(T * 2. + z * 50.)) * 1.3; }
  return c; }
` + MAIN + `
  vec2 p = o + M * .02, q = p; float shore = -.33; if (p.y < shore) { float dp = shore - p.y; q.y = shore + dp * 1.25; q.x += (f(vec2(p.x * 7., p.y * 34. + T * .25)) - .5) * .13 * (.3 + dp * 5.); q.y += (n(vec2(p.x * 26., p.y * 90. - T * .4)) - .5) * .05; }
  c = city(q); if (p.y < shore) { c = c * .72; float pud = f(vec2(p.x * 3., p.y * 13.)); c *= .45 + .95 * smoothstep(.3, .65, pud); }
  c += mix(C[0], C[3], .3) * exp(-abs(p.y - shore) * 30.) * .4;
  for (int i = 0; i < 3; i++) { float k = float(i), y = .02 + k * .075, sp = (.045 + .02 * k) * (k == 1. ? -1. : 1.), x = fract(p.x * .8 + T * sp * .5 + k * .37), l = length(vec2((x - .5) * 1.25, p.y - y - .01 * sin(p.x * 5. + k))); c += (k == 1. ? C[1] : C[3]) * (.00006 / (l * l + .00005) + exp(-abs(p.y - y - .01 * sin(p.x * 5. + k)) * 480.) * smoothstep(.22, 0., abs(x - .5 + (sp > 0. ? -.11 : .11)) * 2.) * .35); }
  for (int i = 0; i < 2; i++) { float k = float(i); vec2 g = vec2(o.x * (70. - k * 30.) + o.y * 7., o.y * (3.2 - k) + T * (2.6 + k)); float z = h(floor(g) + k * 9.); c += mix(vec3(.7, .8, 1.), C[1], .3) * step(.86, z) * smoothstep(.12, 0., abs(fract(g.x) - .5)) * smoothstep(0., .6, fract(g.y)) * smoothstep(1., .7, fract(g.y)) * .10; }
  if (W > .001) { c *= 1. - .74 * W * smoothstep(1.1, .6, r); }` + TAIL('vec3(.008, .007, .020)');

/** An engine hall: riveted plates, great wheels turning in the dark, light from the furnaces, and steam. */
const steamworks = HEAD + `
float cog(vec2 p, float r, float n, float a) { float l = length(p), t = atan(p.y, p.x) + a, e = r + r * .055 * smoothstep(-.35, .35, sin(t * n)); float body = smoothstep(.004, -.004, l - e), hole = smoothstep(.004, -.004, abs(l - r * .56) - r * .22) * smoothstep(.0, .06, abs(sin(t * 3.)) - .22); return body * (1. - hole) * smoothstep(-.004, .004, l - r * .09); }
` + MAIN + `
  vec2 p = o + M * .02, q = p * vec2(4.2, 3.4) + vec2(0., 20.); q.x += mod(floor(q.y), 2.) * .5; vec2 id = floor(q), w = fract(q); float z = h(id), grain = f(p * vec2(9., 3.)) , rust = f(p * 4.2 + 8.);
  vec3 iron = mix(vec3(.040, .032, .030), vec3(.085, .055, .038), z * .5 + rust * .5) * (.55 + .8 * grain); float seam = min(min(w.x, 1. - w.x) / 4.2, min(w.y, 1. - w.y) / 3.4); iron *= .35 + .65 * smoothstep(0., .006, seam); iron += vec3(.09, .06, .035) * smoothstep(.0035, .006, seam) * smoothstep(.010, .007, seam) * .7;
  vec2 rv = vec2(fract(w.x * 7.) - .5, 0.), e1 = vec2(rv.x / 29.4, (min(w.y, 1. - w.y) - .075) / 3.4), e2 = vec2((min(w.x, 1. - w.x) - .06) / 4.2, (fract(w.y * 6.) - .5) / 20.4); float l1 = length(e1), l2 = length(e2), rr = min(l1, l2); iron += vec3(.20, .13, .075) * smoothstep(.0052, .0025, rr) * .7; iron *= 1. - .5 * smoothstep(.0085, .0055, rr) * smoothstep(.0045, .0058, rr);
  c = iron; float lampy = .5 + .5 * sin(T * .23); vec2 a1 = vec2(-.72, .30), a2 = vec2(.74, .18);
  vec3 warm = mix(C[0], C[2], .35); c *= .35 + 2.6 * exp(-length(p - a1) * 2.6) + 2.2 * exp(-length(p - a2) * 2.8) + 1.6 * exp(-length(p - vec2(0., -.5)) * 2.2); c += warm * .05 * (exp(-length(p - a1) * 3.2) + exp(-length(p - a2) * 3.4));
  float g1 = cog(p + M * .02 - vec2(-.60, -.16), .34, 30., T * .05), g2 = cog(p + M * .02 - vec2(.66, -.22), .29, 26., -T * .058), g3 = cog(p + M * .03 - vec2(.42, .40), .20, 18., T * .083), g4 = cog(p + M * .03 - vec2(-.34, .44), .17, 16., -T * .094);
  float gs = max(max(g1, g2), max(g3, g4)); vec3 bronze = mix(vec3(.030, .021, .017), vec3(.12, .072, .034), .5 * grain + .5 * exp(-length(p - vec2(0., -.3)) * 1.6)); c = mix(c * (1. - .35 * gs), bronze, gs * .82);
  c += warm * exp(-(p.y + .52) * 6.) * (.26 + .06 * sin(T * 2.1) + .05 * n(vec2(T * 3., 1.)));
  float sm = f(vec2(p.x * 1.7 + T * .02, p.y * 1.5 - T * .055) + f(p * 2.2 - T * .03) * 1.2); c = mix(c, mix(vec3(.30, .22, .16), warm * .3, .35), smoothstep(.45, .95, sm) * .34); c += C[1] * .035 * smoothstep(.5, .9, f(p * 1.6 + vec2(T * .02, 30.))) + C[3] * .03 * smoothstep(.5, .9, f(p * 1.4 - vec2(T * .02, 50.)));
  for (int i = 0; i < 3; i++) { float k = float(i) + 1.; vec2 g = o * (15. - k * 3.) + vec2(sin(T * .3 + o.y * 6. + k) * .3, -T * .22 * k), id2 = floor(g); float y = h(id2 + k * 13.); if (y > .84) { vec2 at = vec2(h(id2 + 3.1), h(id2 + 9.7)) * .6 + .2; float l = length(fract(g) - at); c += mix(vec3(1., .42, .10), vec3(1., .8, .4), h(id2)) * (.5 + .5 * sin(T * (2. + y * 3.) + y * 60.)) * (smoothstep(.045, 0., l) + .22 * smoothstep(.17, 0., l)) * smoothstep(.55, -.4, o.y); } }
  if (W > .001) c *= 1. - .6 * W * smoothstep(1.12, .9, r);` + TAIL('vec3(.010, .007, .006)');

/** The shader of each world, and whether the neon rings belong in it. */
export const WORLDS = { eclipse: [eclipse, 0], lagoon: [lagoon, 0], moonrise: [moonrise, 0], astrolabe: [astrolabe, 0], skyline: [skyline, 1], steamworks: [steamworks, 0] };
