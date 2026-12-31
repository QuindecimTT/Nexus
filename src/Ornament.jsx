// What a theme draws by hand around the clock: the brass dial, the blossoms, the frame over the city.
import { memo, useMemo } from 'react';
import nexus from './glimpse/nexus.jpg';
import eclipse from './glimpse/eclipse.jpg';
import lagoon from './glimpse/lagoon.jpg';
import moonrise from './glimpse/moonrise.jpg';
import astrolabe from './glimpse/astrolabe.jpg';
import skyline from './glimpse/skyline.jpg';
import steamworks from './glimpse/steamworks.jpg';

const SHOTS = { nexus, eclipse, lagoon, moonrise, astrolabe, skyline, steamworks };
export const Glimpse = ({ theme }) => <img src={SHOTS[theme]} alt="" draggable={false} />;

const at = (a, r) => { const t = (a - 90) * Math.PI / 180; return [r * Math.cos(t), r * Math.sin(t)]; };
const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
const gear = (n, a, b) => Array.from({ length: n }, (_, i) => { const s = 360 / n, p = (x, r) => at(i * s + x * s, r).map((v) => v.toFixed(2)).join(); return `${i ? 'L' : 'M'}${p(0, b)}L${p(.18, a)}L${p(.46, a)}L${p(.64, b)}`; }).join('') + 'Z';
const Ticks = ({ n, r, len, skip }) => <path d={Array.from({ length: n }, (_, i) => (skip && i % skip === 0 ? '' : `M${at(i * 360 / n, r).map((v) => v.toFixed(2))}L${at(i * 360 / n, r - len).map((v) => v.toFixed(2))}`)).join('')} />;

/** Drawn for a radius of 200, whatever the size on the screen. */
const Gear = ({ x, y, r, n, cls }) => <g transform={`translate(${x} ${y})`}><g className={'gear ' + cls}><path d={gear(n, r, r * .88)} className="metal" /><circle r={r * .7} className="hole" />{[0, 60, 120].map((a) => <path key={a} d={`M${at(a, r * .72)}L${at(a + 180, r * .72)}`} className="spoke" />)}<circle r={r * .2} className="metal" /><circle r={r * .08} className="hole" /></g></g>;
function Dial({ hour }) {
  const sun = at(hour * 15 + 180, 226), moon = at(hour * 15, 226);
  return <>
    <Gear x={-196} y={150} r={58} n={26} cls="slow" /><Gear x={-268} y={112} r={27} n={12} cls="fast" /><Gear x={204} y={-146} r={50} n={22} cls="slow back" /><Gear x={262} y={-104} r={22} n={10} cls="fast back" />
    <circle r={200} className="band" /><circle r={215} className="line hi" /><circle r={186} className="line hi" /><circle r={219} className="line" /><circle r={181} className="line" />
    <g className="turn60"><g className="fine"><Ticks n={360} r={214} len={3.5} skip={6} /></g><g className="bold"><Ticks n={60} r={214} len={6.5} skip={5} /></g></g>
    {ROMAN.map((t, i) => { const [x, y] = at(i * 30, 197); return <text key={t} transform={`translate(${x} ${y}) rotate(${i > 3 && i < 9 ? i * 30 + 180 : i * 30})`}>{t}</text>; })}
    {ROMAN.map((t, i) => { const [x, y] = at(i * 30 + 15, 197); return <path key={t} className="gem" d="M0-4.4L2.6 0 0 4.4-2.6 0Z" transform={`translate(${x} ${y}) rotate(${i * 30 + 15})`} />; })}
    <g className="turn90"><circle r={172} className="line dots" /><path className="arc" d={`M${at(20, 172)}A172 172 0 0 1 ${at(118, 172)}`} /><path className="arc" d={`M${at(200, 172)}A172 172 0 0 1 ${at(298, 172)}`} />{[20, 118, 200, 298].map((a) => <circle key={a} cx={at(a, 172)[0]} cy={at(a, 172)[1]} r={2.6} className="metal" />)}</g>
    <circle r={226} className="line" /><g transform={`translate(${sun})`}><g className="sun">{Array.from({ length: 12 }, (_, i) => <path key={i} d={i % 2 ? 'M-1.6-9L0-15 1.6-9Z' : 'M-2.2-9L0-19 2.2-9Z'} transform={`rotate(${i * 30})`} />)}<circle r={7.6} /></g></g><g transform={`translate(${moon})`} className="luna"><path d="M4-9A9.6 9.6 0 1 0 9 5A8 8 0 0 1 4-9Z" /></g>
  </>;
}

const PETAL = 'M0 0C-5.4-3.4-6.4-9.6-1.6-13L0-11.2 1.6-13C6.4-9.6 5.4-3.4 0 0Z';
const Bloom = ({ x, y, s, r = 0, bud }) => <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>{(bud ? [-22, 22] : [0, 72, 144, 216, 288]).map((a) => <path key={a} d={PETAL} className="petal" transform={`rotate(${a})`} />)}{!bud && <>{[0, 72, 144, 216, 288].map((a) => { const [u, v] = at(a + 36, 5.6); return <g key={a}><path d={`M0 0L${u} ${v}`} className="thread" /><circle cx={u} cy={v} r={.9} className="dust" /></g>; })}<circle r={1.7} className="eye" /></>}</g>;
const BLOOMS = [[-206, -96, 1.5, 10], [-190, -122, 1.15, 50], [-222, -66, 1.1, 80], [-168, -139, 1.55, 24], [-146, -160, 1.05, 66], [-122, -170, 1.5, 5], [-96, -190, 1.1, 40], [-70, -193, 1.35, 20], [-44, -206, .9, 60], [-20, -204, 1.1, 12], [-128, -142, .95, 33], [-84, -168, .85, 70], [-232, -34, 1.35, 30], [-216, -10, .9, 15], [-238, 14, 1, 48]];
const BUDS = [[8, -211, .9, 80], [26, -205, .75, 100], [-226, 40, .85, 190], [-108, -128, .7, 150], [-52, -178, .7, 160]];
function Branch() {
  return <g className="branch">
    <path className="wood" d="M-560-6C-470-8-400-22-340-38C-296-48-262-62-236-82C-206-106-186-134-150-150C-112-168-78-188-34-200C-14-206 8-210 28-206C8-206-14-201-32-194C-74-180-108-160-144-142C-178-124-198-98-228-72C-262-42-300-26-344-14C-404 2-470 16-560 20Z" />
    <path className="twig" d="M-232-78C-242-48-230-14-236 16S-230 38-226 44M-150-148C-138-144-122-136-108-126M-86-184C-72-180-60-178-50-176M-192-116C-200-112-214-84-222-66M-122-160C-116-172-106-184-96-190" />
    {BUDS.map((b, i) => <Bloom key={i} x={b[0]} y={b[1]} s={b[2]} r={b[3]} bud />)}{BLOOMS.map((b, i) => <Bloom key={i} x={b[0]} y={b[1]} s={b[2]} r={b[3]} />)}
  </g>;
}

function Frame() {
  const arc = (r, a, b) => `M${at(a, r)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${at(b, r)}`;
  return <><g className="turn60"><path d={arc(222, 12, 78)} className="neon a" /><path d={arc(222, 192, 258)} className="neon b" /><path d={arc(230, 20, 48)} className="neon thin b" /><path d={arc(230, 200, 228)} className="neon thin a" /></g>
    <g className="turn90"><g className="fine"><Ticks n={120} r={186} len={4} skip={10} /></g><g className="bold"><Ticks n={12} r={187} len={9} /></g></g></>;
}

/** Small moons in every phase, set around the black sun. */
const Phases = () => <g className="turn90 phases">{Array.from({ length: 12 }, (_, i) => { const [x, y] = at(i * 30 + 15, 178), k = Math.cos(i * Math.PI / 6), R = 5.2; return <g key={i} transform={`translate(${x} ${y})`}><circle r={R} className="dark" /><path d={`M0-${R}A${R} ${R} 0 0 ${i < 6 ? 1 : 0} 0 ${R}A${Math.abs(k) * R} ${R} 0 0 ${(k > 0) === (i < 6) ? 0 : 1} 0-${R}Z`} /></g>; })}<circle r={178} className="line dots" /></g>;

const DRAWN = { astrolabe: Dial, moonrise: Branch, skyline: Frame, eclipse: Phases };
export const Ornament = memo(function Ornament({ theme, x, y, r, hour }) {
  const D = DRAWN[theme], h = Math.round(hour * 12) / 12, inside = useMemo(() => D && <D hour={h} />, [D, h]);
  return D ? <svg className={'ornament of-' + theme} viewBox="-340 -240 680 480" style={{ left: x - r * 1.7, top: y - r * 1.2, width: r * 3.4, height: r * 2.4 }} aria-hidden><defs><linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff0c4" /><stop offset=".3" stopColor="#d9a650" /><stop offset=".55" stopColor="#7d5220" /><stop offset=".78" stopColor="#e4b765" /><stop offset="1" stopColor="#8f6228" /></linearGradient><radialGradient id="petal" cx="0" cy="0" r="13" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#ff5f9c" /><stop offset=".45" stopColor="#ffb3d0" /><stop offset="1" stopColor="#fff0f6" /></radialGradient></defs>{inside}</svg> : null;
}, (a, b) => a.theme === b.theme && a.x === b.x && a.y === b.y && a.r === b.r && Math.round(a.hour * 12) === Math.round(b.hour * 12));
