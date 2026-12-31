import { accentFrom } from './palette.js';
// Scenes are the colors of the moving background. The accent is the color of lights and buttons.
export const ACCENTS = {
  ice: ['Ice', '#5cc8ff'], iris: ['Iris', '#9a8cff'], rose: ['Rose', '#ff74c2'], coral: ['Coral', '#ff7468'],
  sun: ['Sun', '#ffc956'], mint: ['Mint', '#45e3aa'], lime: ['Lime', '#b8f04a'], moon: ['Moon', '#e6ebf4'],
};
export const SCENES = {
  prism: ['Prism', ['#ff2d55', '#00cfc4', '#ff8a1f', '#7b3cff'], 'ice'], aurora: ['Aurora', ['#19f0a0', '#1fb6ff', '#7a5cff', '#0affd0'], 'mint'],
  synth: ['Synth', ['#ff2bd6', '#5b2bff', '#19d3ff', '#ff5c8a'], 'rose'], reactor: ['Reactor', ['#39ff6a', '#ff7a18', '#0fd47a', '#d8ff3a'], 'lime'],
  ember: ['Ember', ['#ff3b1f', '#ff9a1f', '#c2164a', '#ffcf4a'], 'coral'], solar: ['Solar', ['#ffc21f', '#ff7a1f', '#ffe27a', '#ff4a2a'], 'sun'],
  abyss: ['Abyss', ['#1f5bff', '#12c8ff', '#4b2fff', '#0aa0b8'], 'ice'], mono: ['Mono', ['#8d97ab', '#c9d2e2', '#5a6478', '#eef2f8'], 'moon'],
  eclipse: ['Eclipse', ['#ff7a2f', '#ffcf7a', '#ff3d6e', '#6a3cff'], 'sun'], lagoon: ['Lagoon', ['#19e0d0', '#2f8bff', '#ff7fb0', '#8a6bff'], 'mint'],
  moonrise: ['Moonrise', ['#ff8fbc', '#8f8bff', '#ffd0a8', '#5f7bff'], 'rose'], astrolabe: ['Astrolabe', ['#e2b566', '#4f86d8', '#f0dca8', '#2fa3a0'], 'sun'],
  skyline: ['Skyline', ['#ff2fa0', '#19d3ff', '#8b4dff', '#ffb347'], 'rose'], steamworks: ['Steamworks', ['#ff8a2b', '#3fe0a8', '#ffd27a', '#b06cff'], 'sun'],
};
/** A theme is a place, with its own shapes, letters and colors: name, what it is, the scene it starts with, and its light. */
export const THEMES = {
  nexus: ['Nexus', 'Ribbons of light and neon rings. The look since the first version.'],
  eclipse: ['Eclipse', 'A black sun with a streaming corona. Your programs are its moons.', 'eclipse', '#ffc27a'],
  lagoon: ['Lagoon', 'Deep water, drifting jellyfish, and your programs in soap bubbles.', 'lagoon', '#6ff0e0'],
  moonrise: ['Moonrise', 'A lake under a large moon, with blossoms and petals on the wind.', 'moonrise', '#ffb0d0'],
  astrolabe: ['Astrolabe', 'A chart of the stars with a brass dial that turns with the hours.', 'astrolabe', '#ecc57e'],
  skyline: ['Skyline', 'A neon city in the rain, mirrored in the wet street.', 'skyline', '#ff6ac6'],
  steamworks: ['Steamworks', 'A working engine of brass and copper. Crank it, stoke it, open the valves.', 'steamworks', '#ffb25a'],
};
export const themeOf = (s) => (THEMES[s.theme] ? s.theme : 'nexus');
/** What to save to change to a theme. The colors somebody had without one come back when they return. */
export function toTheme(s, key) {
  if (key === themeOf(s)) return {};
  const [, , scene, light] = THEMES[key], plain = themeOf(s) === 'nexus' ? [s.scene, s.accent, s.accentCustom].join() : s.plainLook;
  if (scene) return { theme: key, plainLook: plain, scene, accentCustom: light };
  const [a, b, c] = (plain || 'prism,ice,').split(','); return { theme: key, plainLook: '', scene: SCENES[a] ? a : 'prism', accent: ACCENTS[b] ? b : 'ice', accentCustom: c || '' };
}
/** With a picture of your own as the background, the lights take their colors from it. */
const taken = (s) => (s.wallpaper && s.autoColor && /^(#[0-9a-f]{6},){3}#[0-9a-f]{6}$/i.test(s.palette) ? s.palette.split(',') : null);
export const accentOf = (s) => (taken(s) ? accentFrom(taken(s)[0]) : /^#[0-9a-f]{6}$/i.test(s.accentCustom) ? s.accentCustom : (ACCENTS[s.accent] || ACCENTS.ice)[1]);
export const sceneOf = (s) => taken(s) || (SCENES[s.scene] || SCENES.prism)[1];

export function applyLook(s, tint) {
  const e = document.documentElement, set = (k, v) => e.style.setProperty(k, v);
  set('--accent', accentOf(s)); (tint || sceneOf(s)).forEach((c, i) => set('--c' + (i + 1), c));
  set('--glow', s.glow); set('--tile', s.tileSize + 'px'); set('--bar-alpha', s.sidebarOpacity);
  set('--doc-font', s.docFont || "'Figtree Variable'"); set('--doc-size', s.docSize + 'px'); set('--doc-width', (s.pageFill ? 'none' : s.pageWidth + 'px'));
  Object.assign(e.dataset, { theme: themeOf(s), motion: s.motion, corners: s.corners, glass: s.glass ? 'on' : 'off', wall: s.wallpaper ? 'on' : 'off' });
}
