// Lobby des courses, ouvert par le Directeur de course à la place de l'ancien
// menu en dialogue (15/10 — inspiré de l'écran « choose a sub-system » de Rez,
// adapté au jeu) : circuits en tuiles avec leur tracé en fil, carte du lieu du
// circuit sélectionné, Directeur en portrait 3D qui commente, record et performance.
//
// Navigation : flèches / Q-D, Entrée ou Espace = lancer, Échap = retour, souris.
// Après les circuits, la tuile TUTO : l'explication de la première rencontre (railTutoHtml), à relire.
// Manette : gauche/droite (croix ou stick) choisissent le circuit, lues ici ; les
// trois boutons passent par le registre de menus de player.js (id 'race-lobby'),
// haut/bas + A. Les tuiles n'y sont pas : le focus générique s'y posait à côté
// du circuit sélectionné.
import * as THREE from 'three';
import { getRecord, fmtRecord, fmtLapTime, isTimeTrial } from './minigames/runner/circuits.js';
import { buildOvalPts, buildDesertPts, buildMountainsPts, buildIslandPts } from './minigames/runner/path.js';
import { forestRoutePts } from './minigames/rail/forestRoute.js';
import { oceanRoutePts } from './minigames/rail/oceanRoute.js';
import { spaceRoutePts } from './minigames/rail/spaceRoute.js';
import { setPlayerFrozen } from './player.js';
import { keyLabels } from './tutorial.js';
import { playHoverClick, playValidateClick } from './audio/sfx.js';
import { RACE_LOBBY } from './dialogues.js';

const TRACKS = {
  0: () => buildOvalPts(), 1: forestRoutePts, 2: oceanRoutePts,
  3: buildDesertPts, 4: () => buildMountainsPts().pts, 5: spaceRoutePts, 6: buildIslandPts,
};
const OPEN   = new Set([1, 2, 5]);   // tracés en aller simple (rail) : pas refermés
const ACCENT = { 0: '#FF3FA4', 1: '#8BE07A', 2: '#3FB4FF', 3: '#FFB347', 4: '#9FD8C0', 5: '#B67CFF', 6: '#3FE8C8' };
const CREAM  = 'rgba(255,240,200,.88)';
const DIM    = 'rgba(255,240,200,.42)';

let _el = null, _opts = null, _sel = 0, _stopPortrait = null, _firstIdx = 0, _welcome = false;
let _met = false;   // première rencontre du Directeur (director.js) faite, sauvegardée

export function hasMetDirector()  { return _met; }
export function markDirectorMet() { _met = true; }
export function getDirectorSave() { return { met: _met }; }
export function setDirectorSave(d) { _met = !!d?.met; }

// Explication des circuits en rail (04/11 : plus claire qu'un tuto pendant la course), touches du
// clavier ou de la manette selon ce qui est branché. Dans le dialogue de la première rencontre et
// sur la scène du lobby (tuile TUTO).
export function railTutoHtml() {
  _injectStyle();
  const T = RACE_LOBBY.tuto;
  const k = navigator.getGamepads?.().some(Boolean) ? T.pad : { ...T.keys, move: keyLabels().move };
  return `<div class="rl-tuto">
    <p>${T.intro}</p>
    ${T.steps.map(([id, text]) => `<div class="rl-step"><kbd>${id ? k[id] ?? '' : ''}</kbd><span>${text}</span></div>`).join('')}
    <p>${T.outro}</p>
  </div>`;
}
const _svgCache = {};

// Tracé vu de dessus, normalisé dans une boîte 100 × 100 (proportions gardées).
function _trackPath(id) {
  if (_svgCache[id]) return _svgCache[id];
  const pts  = (TRACKS[id]?.() ?? []).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 220)) === 0);
  if (!pts.length) return (_svgCache[id] = '');
  const xs = pts.map(p => p.x), zs = pts.map(p => p.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const k = 84 / Math.max(maxX - minX, maxZ - minZ);
  const ox = 50 - (minX + maxX) / 2 * k, oz = 50 - (minZ + maxZ) / 2 * k;
  return (_svgCache[id] = pts.map((p, i) => `${i ? 'L' : 'M'}${(p.x * k + ox).toFixed(1)} ${(p.z * k + oz).toFixed(1)}`).join('') + (OPEN.has(id) ? '' : 'Z'));
}

// ── VIGNETTES ────────────────────────────────────────────────────────────────
// Carte du lieu de chaque circuit dans la scène, à la place du tracé animé (04/11 : le tracé
// vu de dessus ne disait plus rien d'un rail shooter) — même principe que les cartes du lobby
// de la radio : silhouettes, lumière, un peu de mouvement. viewBox 200 × 100.
const _svg = (body, defs = '') => `<svg viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice"
  style="position:absolute;inset:0;width:100%;height:100%">
  <defs>
    <filter id="rl-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.1" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="rl-soft" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.6"/></filter>
    <radialGradient id="rl-vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
    <linearGradient id="rl-foot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05030C" stop-opacity="0"/><stop offset="1" stop-color="#05030C" stop-opacity=".75"/></linearGradient>
    ${defs}
  </defs>
  ${body}
  <rect y="66" width="200" height="34" fill="url(#rl-foot)"/>
  <rect width="200" height="100" fill="url(#rl-vig)"/>
</svg>`;
const _grad = (id, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${
  stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
// Pseudo-hasard fixe : la carte est la même à chaque ouverture.
const _rnd = i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const _a   = (anim, origin = 'center') => `style="transform-box:fill-box;transform-origin:${origin};animation:${anim}"`;
const _f   = v => v.toFixed(1);

// Neon (ville) : skyline aux fenêtres qui clignotent, soleil rayé, route qui file vers l'horizon.
function _neonSvg() {
  const P = '#FF3FA4', C = '#3FF0FF';
  let city = 'M0 58', win = '';
  for (let x = 0, i = 0; x < 200; i++) {
    const w = 7 + _rnd(i) * 10, h = 8 + _rnd(i + 50) * 24 * (1 - Math.abs(x + w / 2 - 100) / 170);
    city += `V${_f(58 - h)}H${_f(x + w)}`;
    for (let k = 0; k < 4; k++) if (_rnd(i * 9 + k) > 0.5) {
      const wx = x + 1.5 + _rnd(i * 7 + k) * (w - 3), wy = 58 - h + 2 + _rnd(i * 5 + k) * (h - 5);
      win += `<rect x="${_f(wx)}" y="${_f(wy)}" width="1.2" height="1.6" fill="${k % 2 ? P : C}" opacity=".8"
        ${k === 3 ? _a(`rl-twinkle ${(2 + _rnd(i) * 3).toFixed(1)}s ease-in-out ${-_rnd(i + 3) * 3}s infinite`) : ''}/>`;
    }
    x += w;
  }
  let grid = '';
  for (let k = 1; k <= 7; k++) grid += `M0 ${_f(58 + k * k * 0.85)}H200`;
  for (let k = -10; k <= 10; k++) grid += `M${100 + k * 3} 58L${100 + k * 26} 100`;
  return _svg(`
    <rect width="200" height="100" fill="url(#rl-nsky)"/>
    <circle cx="100" cy="42" r="19" fill="url(#rl-nsun)" filter="url(#rl-glow)"/>
    ${[[45, 1], [49, 1.5], [53, 2.2]].map(([y, h]) => `<rect x="78" y="${y}" width="44" height="${h}" fill="#4A0E4E"/>`).join('')}
    <path d="${city}V58Z" fill="#12061F"/>${win}
    <rect y="58" width="200" height="42" fill="#0A0418"/>
    <path d="${grid}" stroke="${P}" stroke-width=".35" opacity=".45"/>
    <polygon points="94,58 106,58 152,100 48,100" fill="#14071F"/>
    <path d="M94 58L48 100M106 58L152 100" stroke="${P}" stroke-width=".9" filter="url(#rl-glow)"/>
    <path d="M100 58V100" stroke="#fff" stroke-width=".8" stroke-dasharray="3 5" opacity=".7" style="animation:rl-flow 1.2s linear infinite"/>
    <rect x="96" y="66" width="3" height="2" fill="${C}" filter="url(#rl-glow)"/>
    <rect x="104" y="77" width="5" height="3" fill="${P}" filter="url(#rl-glow)"/>`,
    _grad('rl-nsky', [[0, '#07031A'], [0.45, '#2A0838'], [0.58, '#6A1050']]) +
    _grad('rl-nsun', [[0, '#FFE14D'], [0.7, '#FF3FA4']]));
}

// Forêt : le couchant, la jungle en rideau, le chemin aux pierres qui luisent et la fleur géante au bout.
function _forestSvg() {
  const petals = Array.from({ length: 10 }, (_, i) =>
    `<ellipse cy="-9" rx="3.6" ry="8" transform="rotate(${i * 36})" fill="${i % 2 ? '#FF8FC0' : '#FF5FA0'}"/>`).join('');
  const pollen = Array.from({ length: 16 }, (_, i) =>
    `<circle cx="${_f(10 + _rnd(i) * 180)}" cy="${_f(50 + _rnd(i + 20) * 45)}" r="${(0.5 + _rnd(i + 40) * 0.7).toFixed(2)}" fill="#FFF3A0"
      filter="url(#rl-glow)" ${_a(`rl-rise ${(4 + _rnd(i) * 4).toFixed(1)}s linear ${-_rnd(i + 9) * 8}s infinite`)}/>`).join('');
  const leaf = (x, y, l, r, c) => `<ellipse cx="${x}" cy="${y}" rx="${l}" ry="${_f(l * 0.3)}" transform="rotate(${r} ${x} ${y})" fill="${c}"/>`;
  const stones = [[100, 94, 2.4], [109, 85, 1.9], [114, 77, 1.5], [121, 71, 1.1], [126, 67, .8]]
    .map(([x, y, r], i) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${_f(r * 0.45)}" fill="#8BE07A" filter="url(#rl-glow)"
      ${_a(`rl-twinkle 3s ease-in-out ${i * 0.4}s infinite`)}/>`).join('');
  return _svg(`
    <rect width="200" height="100" fill="url(#rl-fsky)"/>
    <circle cx="58" cy="58" r="15" fill="#FFD9A0" opacity=".9" filter="url(#rl-glow)"/>
    <path d="M0 62 Q30 52 60 61 T120 59 T200 57 V100 H0Z" fill="#3A2448"/>
    <path d="M0 72 Q50 62 100 70 T200 68 V100 H0Z" fill="#1A2A22"/>
    <path d="M84 100 C96 86 112 78 125 66 L130 66 C120 80 112 90 118 100 Z" fill="#C9A070" opacity=".6"/>
    ${stones}
    <path d="M131 100 C124 82 138 60 132 40" stroke="#2E6B3A" stroke-width="4" fill="none"/>
    ${leaf(126, 70, 9, -30, '#2E6B3A')}${leaf(138, 58, 8, 25, '#2E6B3A')}
    <g transform="translate(132 32) scale(1.5)"><g ${_a('rl-spin 40s linear infinite')}>${petals}</g>
      <circle r="5.2" fill="#FFD23F" filter="url(#rl-glow)"/><circle r="2.2" fill="#FF8A2A"/></g>
    <g ${_a('rl-sway 5s ease-in-out infinite alternate', '0 0')}>
      ${leaf(6, 4, 22, 60, '#0E2416')}${leaf(22, 0, 18, 80, '#13301C')}${leaf(-4, 30, 20, 30, '#0E2416')}</g>
    <g ${_a('rl-sway 6s ease-in-out infinite alternate-reverse', '100% 0')}>
      ${leaf(190, 2, 22, 110, '#0E2416')}${leaf(176, -2, 16, 95, '#13301C')}${leaf(204, 26, 20, 150, '#0E2416')}</g>
    ${leaf(8, 96, 26, -50, '#081810')}${leaf(26, 100, 20, -75, '#0C2014')}${leaf(192, 96, 26, -130, '#081810')}${leaf(172, 102, 18, -105, '#0C2014')}
    ${pollen}`,
    _grad('rl-fsky', [[0, '#1E1040'], [0.5, '#8A3A7A'], [0.66, '#FFB27A']]));
}

// Océan : rais de lumière, méduses qui battent, spores qui luisent, arches englouties.
function _oceanSvg() {
  const rays = [20, 64, 110, 150].map((x, i) => `<polygon points="${x},0 ${x + 9},0 ${x + 34},100 ${x + 16},100" fill="#8FE3FF"
    opacity=".09" ${_a(`rl-beam ${4 + i}s ease-in-out ${i * 0.7}s infinite`)}/>`).join('');
  const jelly = (x, y, s, d) => `<g transform="translate(${x} ${y}) scale(${s})"><g ${_a(`rl-bob 4s ease-in-out ${d}s infinite`)}>
    <path d="M-6 0 Q-6 -8 0 -8 Q6 -8 6 0 Q3 1.6 0 0 Q-3 1.6 -6 0Z" fill="#FF8FE0" opacity=".8" filter="url(#rl-glow)"/>
    <path d="${[-4, -2, 0, 2, 4].map(k => `M${k} .5 q1.5 4 0 8 q-1.5 4 0 8`).join('')}" stroke="#FFB0F0" stroke-width=".5" fill="none" opacity=".6"/></g></g>`;
  const spores = Array.from({ length: 18 }, (_, i) =>
    `<circle cx="${_f(8 + _rnd(i + 3) * 184)}" cy="${_f(20 + _rnd(i + 30) * 62)}" r="${(0.5 + _rnd(i + 60) * 0.9).toFixed(2)}" fill="#9FF8FF"
      filter="url(#rl-glow)" ${_a(`rl-twinkle ${(2 + _rnd(i) * 3).toFixed(1)}s ease-in-out ${-_rnd(i + 7) * 4}s infinite`)}/>`).join('');
  const weed = [12, 22, 160, 176, 190].map((x, i) => `<path d="M${x} 100 q-3 -7 0 -14 q3 -7 0 -14 q-3 -6 0 -11" stroke="#0E3A40"
    stroke-width="1.8" fill="none" ${_a(`rl-sway ${3 + i * 0.4}s ease-in-out infinite alternate`, '50% 100%')}/>`).join('');
  return _svg(`
    <rect width="200" height="100" fill="url(#rl-osky)"/>
    ${rays}
    <path d="M40 86 V64 Q51 50 62 64 V86 h-3.5 V65 Q51 56 43.5 65 V86Z M126 84 V58 Q140 42 154 58 V84 h-4 V60 Q140 49 130 60 V84Z" fill="#0A3150" opacity=".85"/>
    ${spores}
    ${jelly(70, 34, 1.5, 0)}${jelly(118, 22, 1, 1.3)}${jelly(164, 44, 1.2, 2.1)}
    <path d="M0 84 Q30 76 60 84 T120 80 T200 84 V100 H0Z" fill="#021426"/>
    ${weed}`,
    _grad('rl-osky', [[0, '#0B4A7A'], [0.6, '#06284E'], [1, '#03122A']]));
}

// Désert : soleil blanc, trois rangs de dunes, le vent qui pousse le sable, drones au loin.
function _desertSvg() {
  const wind = Array.from({ length: 14 }, (_, i) => {
    const y = 40 + _rnd(i + 5) * 55, x = 90 + _rnd(i + 15) * 20;
    return `<line x1="${_f(x)}" y1="${_f(y)}" x2="${_f(x + 10 + _rnd(i) * 10)}" y2="${_f(y)}" stroke="#FFF1D0" stroke-width=".5" opacity=".55"
      style="animation:rl-wind ${(1.6 + _rnd(i + 2) * 1.4).toFixed(1)}s linear ${-_rnd(i + 8) * 3}s infinite"/>`;
  }).join('');
  const drones = [[44, 22, 0], [62, 30, 0.8], [168, 18, 1.6]].map(([x, y, d]) =>
    `<path d="M${x - 3} ${y} L${x} ${y + 1.6} L${x + 3} ${y}" stroke="#5A2A3A" stroke-width=".9" fill="none" ${_a(`rl-bob 3s ease-in-out ${d}s infinite`)}/>`).join('');
  return _svg(`
    <rect width="200" height="100" fill="url(#rl-dsky)"/>
    <circle cx="142" cy="32" r="13" fill="#FFF6DA" filter="url(#rl-glow)"/>
    <path d="M0 58 H18 V50 H34 V58 H120 L126 52 H146 L150 58 H200 V64 H0Z" fill="#D9866A" opacity=".55"/>
    ${drones}
    <path d="M0 62 Q40 52 80 60 T160 56 T240 62 V100 H0Z" fill="#E8A05A"/>
    <path d="M0 74 Q50 62 100 72 T200 68 V100 H0Z" fill="#C97A40"/>
    <path d="M0 88 Q60 76 120 86 T240 84 V100 H0Z" fill="#9A5230"/>
    ${wind}`,
    _grad('rl-dsky', [[0, '#F28A4A'], [0.5, '#FFC07A'], [0.64, '#FFE6B0']]));
}

// Montagne : pics verts sous la pluie, nuages qui traînent, le col en lacets, la station météo.
function _mountainsSvg() {
  const rain = Array.from({ length: 40 }, (_, i) =>
    `<line x1="${_f(_rnd(i) * 210)}" y1="${_f(_rnd(i + 70) * 100)}" x2="${_f(_rnd(i) * 210 - 1.6)}" y2="${_f(_rnd(i + 70) * 100 + 6)}" stroke="#DDEBE6"
      stroke-width=".3" opacity=".5" style="animation:rl-rain ${(0.7 + _rnd(i + 4) * 0.4).toFixed(2)}s linear ${-_rnd(i + 9)}s infinite"/>`).join('');
  return _svg(`
    <rect width="200" height="100" fill="url(#rl-msky)"/>
    <path d="M0 60 L30 38 L52 52 L80 26 L104 48 L130 30 L160 50 L200 36 V100 H0Z" fill="#4E6E66" opacity=".85"/>
    <ellipse cx="60" cy="40" rx="40" ry="5" fill="#DDE6E2" opacity=".45" filter="url(#rl-soft)" ${_a('rl-drift 9s ease-in-out infinite alternate')}/>
    <path d="M0 78 L40 50 L70 64 L110 40 L150 66 L200 52 V100 H0Z" fill="#2A4A3C"/>
    <polyline points="72,100 122,88 84,80 116,70 96,62 110,46" stroke="#E8E0C0" stroke-width="1.2" fill="none" opacity=".55" stroke-linejoin="round"/>
    <polyline points="72,100 122,88 84,80 116,70 96,62 110,46" stroke="#9FD8C0" stroke-width=".6" fill="none" stroke-dasharray="2 6"
      filter="url(#rl-glow)" style="animation:rl-flow 3s linear infinite"/>
    <rect x="108.6" y="24" width="2.8" height="17" fill="#1C2A26"/>
    <path d="M106 26 h8 M107 30 h6" stroke="#1C2A26" stroke-width=".8"/>
    <circle cx="110" cy="22.6" r="1.1" fill="#FF5A4A" filter="url(#rl-glow)" ${_a('rl-twinkle 1.4s steps(1) infinite')}/>
    <ellipse cx="150" cy="56" rx="46" ry="5" fill="#DDE6E2" opacity=".35" filter="url(#rl-soft)" ${_a('rl-drift 12s ease-in-out infinite alternate-reverse')}/>
    ${rain}`,
    _grad('rl-msky', [[0, '#34464E'], [0.6, '#6E8A8E'], [1, '#A8BDB4']]));
}

// Espace : le Noyau et ses électrons, la piste filaire, les étoiles.
function _spaceSvg() {
  const V = '#B67CFF';
  const stars = Array.from({ length: 46 }, (_, i) =>
    `<circle cx="${_f(_rnd(i) * 200)}" cy="${_f(_rnd(i + 90) * 62)}" r="${(0.25 + _rnd(i + 40) * 0.5).toFixed(2)}" fill="#fff"
      ${i % 3 ? '' : _a(`rl-twinkle ${(1.5 + _rnd(i) * 3).toFixed(1)}s ease-in-out ${-_rnd(i + 3) * 3}s infinite`)}/>`).join('');
  let grid = '';
  for (let k = 1; k <= 6; k++) grid += `M0 ${_f(64 + k * k)}H200`;
  for (let k = -9; k <= 9; k++) grid += `M${100 + k * 4} 64L${100 + k * 30} 100`;
  const orbit = 'M22 0 A22 7 0 1 1 -22 0 A22 7 0 1 1 22 0';
  const orbits = [0, 60, 120].map((r, i) => `<g transform="rotate(${r})"><path d="${orbit}" fill="none" stroke="${V}" stroke-width=".5" opacity=".7"/>
    <circle r="1.3" fill="#fff" filter="url(#rl-glow)"><animateMotion dur="${2.4 + i * 0.7}s" repeatCount="indefinite" path="${orbit}"/></circle></g>`).join('');
  const shards = [[44, 30, 0], [160, 22, 1.1], [150, 50, 2]].map(([x, y, d]) =>
    `<path d="M${x} ${y - 3} L${x + 2.4} ${y} L${x} ${y + 3} L${x - 2.4} ${y}Z" fill="none" stroke="#7FE3FF" stroke-width=".5" ${_a(`rl-bob 3.5s ease-in-out ${d}s infinite`)}/>`).join('');
  return _svg(`
    <rect width="200" height="100" fill="url(#rl-ssky)"/>
    ${stars}
    <path d="${grid}" stroke="${V}" stroke-width=".3" opacity=".45"/>
    <path d="M97 64L70 100M103 64L130 100" stroke="${V}" stroke-width=".9" filter="url(#rl-glow)"/>
    <path d="M100 64V100" stroke="#fff" stroke-width=".6" stroke-dasharray="2 6" opacity=".6" style="animation:rl-flow 1s linear infinite"/>
    <g transform="translate(100 34)"><g ${_a('rl-spin 30s linear infinite')}>${orbits}</g>
      <circle r="6.5" fill="url(#rl-core)" filter="url(#rl-glow)" ${_a('rl-pulse 2s ease-in-out infinite')}/></g>
    ${shards}`,
    _grad('rl-ssky', [[0, '#05030F'], [0.6, '#120830'], [1, '#2A0F55']]) +
    `<radialGradient id="rl-core"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#E0C8FF"/><stop offset="1" stop-color="${V}"/></radialGradient>`);
}

// Lagon : plage et cocotiers, le ponton, et sous la surface le tunnel de verre.
function _lagonSvg() {
  const palm = (x, y, h, lean) => {
    const tx = x + lean, ty = y - h;
    return `<path d="M${x} ${y} Q${x + lean * 0.2} ${y - h * 0.6} ${tx} ${ty}" stroke="#5A3A2A" stroke-width="1.4" fill="none"/>
      <g ${_a('rl-sway 4s ease-in-out infinite alternate', '50% 50%')}>${[[-9, 2], [-6, -3], [0, -5], [6, -3], [9, 2]].map(([dx, dy]) =>
        `<path d="M${tx} ${ty} q${dx * 0.5} ${dy - 3} ${dx} ${dy}" stroke="#1F6A4A" stroke-width="1.3" fill="none"/>`).join('')}</g>`;
  };
  const ribs = Array.from({ length: 9 }, (_, i) => {
    const a = Math.PI * (0.1 + i * 0.1), x = 100 - Math.cos(a) * 70, y = 100 - Math.sin(a) * 30;
    const xi = 100 - Math.cos(a) * 62, yi = 100 - Math.sin(a) * 24;
    return `M${_f(x)} ${_f(y)}L${_f(xi)} ${_f(yi)}`;
  }).join('');
  const fish = [[60, 76, 0], [140, 82, 1.5], [96, 90, 3]].map(([x, y, d]) =>
    `<g ${_a(`rl-drift ${5 + d}s ease-in-out ${-d}s infinite alternate`)}><ellipse cx="${x}" cy="${y}" rx="2.4" ry="1" fill="#FFD27A"/>
      <path d="M${x + 2} ${y} l2 -1.2 v2.4Z" fill="#FFD27A"/></g>`).join('');
  return _svg(`
    <rect width="200" height="60" fill="url(#rl-lsky)"/>
    <circle cx="160" cy="18" r="9" fill="#FFFBE6" filter="url(#rl-glow)"/>
    <rect y="50" width="200" height="10" fill="#2FD0C0"/>
    <path d="M0 60 Q20 46 50 54 L62 60Z" fill="#F2DCA0"/>
    ${palm(16, 54, 18, 4)}${palm(32, 55, 14, -3)}
    <rect x="58" y="55.4" width="74" height="1.6" fill="#8A5A3A"/>
    <path d="${Array.from({ length: 8 }, (_, i) => `M${62 + i * 10} 57V61`).join('')}" stroke="#5A3A2A" stroke-width=".8"/>
    <rect y="60" width="200" height="40" fill="url(#rl-lsea)"/>
    <g transform="translate(0 60)" opacity=".7">${_waveSvg('#E8FFFF')}</g>
    ${fish}
    <path d="M30 100 A70 30 0 0 1 170 100" stroke="#E8FFFF" stroke-width="1.2" fill="none" opacity=".6" filter="url(#rl-glow)"/>
    <path d="M38 100 A62 24 0 0 1 162 100" stroke="#E8FFFF" stroke-width=".6" fill="none" opacity=".3"/>
    <path d="${ribs}" stroke="#E8FFFF" stroke-width=".5" opacity=".35"/>
    <path d="M34 100 A66 27 0 0 1 166 100" stroke="#3FE8C8" stroke-width=".8" fill="none" stroke-dasharray="3 9"
      filter="url(#rl-glow)" style="animation:rl-flow 2s linear infinite"/>`,
    _grad('rl-lsky', [[0, '#3FA8E0'], [1, '#CDF3F2']]) + _grad('rl-lsea', [[0, '#20B8C0'], [1, '#06506A']]));
}

// Vague qui défile (surface du lagon).
function _waveSvg(col) {
  let d = '';
  for (let x = 0; x <= 240; x += 2) d += `${x ? 'L' : 'M'}${x} ${(Math.sin(x / 20 * Math.PI * 2) * 0.8).toFixed(2)}`;
  return `<path d="${d}" fill="none" stroke="${col}" stroke-width=".6" style="animation:rl-wave 2.4s linear infinite"/>`;
}

const CARDS = { 0: _neonSvg, 1: _forestSvg, 2: _oceanSvg, 3: _desertSvg, 4: _mountainsSvg, 5: _spaceSvg, 6: _lagonSvg };

function _format(c) {
  const drones = c.drones ? ' · DRONES' : '';
  if (c.mode === 'shoot')  return 'TIR · 4 AS À ABATTRE';
  if (c.mode === 'rail')   return 'RAIL SHOOTER';
  if (c.mode === 'spores') return `SPORES · ${c.endLaps} TOURS`;
  return (c.endLaps ? `${c.endLaps} TOURS · CONTRE LA MONTRE` : 'TOURS') + drones;
}

// Performance du record, rapportée au par (même calcul que la récompense).
function _recordPerf(c) {
  const r = getRecord(c.id);
  if (isTimeTrial(c.id)) return r.time > 0 ? c.par / r.time : 0;
  return r.score > 0 ? r.score / c.par : 0;
}

function _injectStyle() {
  if (document.getElementById('race-lobby-style')) return;
  const st = document.createElement('style');
  st.id = 'race-lobby-style';
  st.textContent = `
    @keyframes rl-flow { to { stroke-dashoffset: -60; } }
    @keyframes rl-wave { to { transform: translateX(-20px); } }
    @keyframes rl-twinkle { 50% { opacity: .2; } }
    @keyframes rl-beam { 50% { opacity: .02; } }
    @keyframes rl-bob { 50% { transform: translateY(-3px); } }
    @keyframes rl-spin { to { transform: rotate(360deg); } }
    @keyframes rl-sway { from { transform: rotate(-5deg); } to { transform: rotate(5deg); } }
    @keyframes rl-drift { from { transform: translateX(-8px); } to { transform: translateX(8px); } }
    @keyframes rl-pulse { 50% { transform: scale(1.15); } }
    @keyframes rl-rise { from { transform: translate(0, 0); opacity: 0; } 20% { opacity: 1; } to { transform: translate(5px, -40px); opacity: 0; } }
    @keyframes rl-wind { from { transform: translateX(110px); opacity: 0; } 15%, 85% { opacity: 1; } to { transform: translateX(-120px); opacity: 0; } }
    @keyframes rl-rain { from { transform: translate(0, -20px); } to { transform: translate(-8px, 110px); } }
    #race-lobby .rl-tile { flex:1 1 0; min-width:0; aspect-ratio:1; padding:8px; border-radius:6px; cursor:pointer;
      background:rgba(255,255,255,.035); border:1px solid rgba(255,240,200,.16); color:${DIM};
      font:inherit; font-size:10px; letter-spacing:.18em; display:flex; flex-direction:column;
      align-items:center; justify-content:space-between; transition:transform .15s, border-color .15s, background .15s; }
    #race-lobby .rl-tile:hover { transform:translateY(-2px); }
    #race-lobby .rl-tile.locked { background:repeating-linear-gradient(135deg,rgba(255,255,255,.03) 0 6px,rgba(0,0,0,.25) 6px 12px);
      color:rgba(255,240,200,.25); }
    #race-lobby .rl-btn { background:rgba(255,255,255,.04); color:${CREAM}; border:1px solid rgba(255,240,200,.22);
      padding:10px 18px; font:inherit; font-size:12px; letter-spacing:.25em; cursor:pointer; border-radius:3px; }
    #race-lobby .rl-btn:hover { background:rgba(255,240,200,.1); }
    #race-lobby .rl-btn.go { border-color:currentColor; }
    #race-lobby .rl-btn:disabled { opacity:.3; cursor:default; }
    #race-lobby .rl-row { display:flex; justify-content:space-between; gap:12px; font-size:11px; letter-spacing:.12em; margin:8px 0; }
    #race-lobby .rl-row span { flex:none; }
    #race-lobby .rl-row b { color:${CREAM}; font-weight:normal; text-align:right; }
    .rl-tuto { font:13px/1.5 'Courier New', monospace; color:${CREAM}; text-align:left; letter-spacing:.03em; }
    .rl-tuto p { margin:0 0 12px; color:${DIM}; }
    .rl-tuto p:last-child { margin:12px 0 0; }
    .rl-step { display:flex; align-items:baseline; gap:12px; margin:6px 0; }
    .rl-step kbd { flex:none; width:84px; text-align:center; font:inherit; font-size:10px; letter-spacing:.15em;
      padding:3px 0; border:1px solid rgba(255,240,200,.3); border-radius:3px; background:rgba(255,255,255,.05); }
    .rl-step kbd:empty { border-color:transparent; background:none; }
  `;
  document.head.appendChild(st);
}

// Portrait : le vrai modèle du Directeur, rendu dans un petit canvas à part.
function _startPortrait(canvas, buildMesh) {
  const w = canvas.clientWidth || 260, h = canvas.clientHeight || 260;
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  r.setPixelRatio(Math.min(2, devicePixelRatio));
  r.setSize(w, h, false);
  const sc  = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 20);
  cam.position.set(0, 1.5, 3.4);   // buste + casque entiers dans le cercle
  cam.lookAt(0, 1.45, 0);
  sc.add(new THREE.AmbientLight(0xffffff, 1.3));
  const key = new THREE.DirectionalLight(0xffd9a0, 2.2); key.position.set(1.4, 3, 2.2); sc.add(key);
  const rim = new THREE.DirectionalLight(0x66ccff, 1.4); rim.position.set(-2, 2, -1.5); sc.add(rim);
  const g = buildMesh();
  sc.add(g);
  let raf = 0;
  const t0 = performance.now();
  const loop = () => {
    const t = (performance.now() - t0) / 1000;
    _pollPad();
    g.rotation.y = Math.sin(t * 0.55) * 0.4;
    g.position.y = Math.sin(t * 1.3) * 0.015;
    r.render(sc, cam);
    raf = requestAnimationFrame(loop);
  };
  loop();
  return () => {
    cancelAnimationFrame(raf);
    g.traverse(o => {
      if (!o.isMesh) return;
      o.geometry?.dispose();
      [].concat(o.material).forEach(m => m?.dispose());
    });
    r.dispose();
    r.forceContextLoss();
  };
}

function _render() {
  const { circuits, unlocked } = _opts;
  const c    = circuits[_sel];
  _el.querySelectorAll('.rl-tile').forEach((t, i) => {
    const sel = i === _sel, on = i === circuits.length || unlocked.has(circuits[i].id);
    const ac  = i === circuits.length ? CREAM : ACCENT[circuits[i].id];
    t.style.borderColor = sel ? (on ? ac : 'rgba(255,240,200,.5)') : '';
    t.style.boxShadow   = sel && on ? `0 0 18px ${i === circuits.length ? 'rgba(255,240,200,.3)' : ac + '55'}` : '';
    t.style.color       = sel && on ? CREAM : '';
  });
  const go = _el.querySelector('#rl-go');
  const stage = _el.querySelector('#rl-stage');
  stage.style.height = c ? '42vh' : 'auto';   // l'explication entière, sans ascenseur
  if (!c) {   // la tuile TUTO
    stage.innerHTML = `<div style="padding:22px 26px">
      <div style="font-size:11px;letter-spacing:.4em;color:${DIM};margin-bottom:14px">${RACE_LOBBY.tuto.title.toUpperCase()}</div>${railTutoHtml()}</div>`;
    _el.querySelector('#rl-say').textContent = _welcome ? RACE_LOBBY.welcome : RACE_LOBBY.tuto.say;
    _el.querySelector('#rl-info').innerHTML = '';
    go.disabled = false; go.style.color = CREAM; go.textContent = RACE_LOBBY.tuto.btnOk;
    return;
  }
  go.textContent = 'LANCER';
  const open = unlocked.has(c.id);
  const col  = open ? ACCENT[c.id] : 'rgba(255,240,200,.3)';

  stage.innerHTML = open ? `${CARDS[c.id]?.() ?? ''}
    <div style="position:absolute;left:22px;bottom:16px;font-size:26px;letter-spacing:.18em;color:${col};
         text-shadow:0 0 14px ${col}88, 0 2px 10px rgba(0,0,0,.8)">${c.name.replace('Circuit ', '').toUpperCase()}</div>`
    : `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
         font-size:22px;letter-spacing:.5em;color:rgba(255,240,200,.25)">VERROUILLÉ</div>`;

  const r    = getRecord(c.id);
  const perf = open ? _recordPerf(c) : 0;
  _el.querySelector('#rl-say').textContent = open ? (RACE_LOBBY.lines[c.id] ?? '') : RACE_LOBBY.locked;
  _el.querySelector('#rl-info').innerHTML = open ? `
    <div class="rl-row"><span>FORMAT</span><b>${_format(c)}</b></div>
    <div class="rl-row"><span>RECORD</span><b>${fmtRecord(c.id, r)}</b></div>
    ${c.mode === 'laps' ? `<div class="rl-row"><span>MEILLEUR TOUR</span><b>${fmtLapTime(r.bestLap)}</b></div>` : ''}
    <div class="rl-row"><span>PERFORMANCE</span><b>${perf > 0 ? Math.round(perf * 100) + ' %' : '—'}</b></div>
    <div style="height:5px;background:rgba(255,255,255,.08);border-radius:2px;overflow:hidden;margin-top:4px">
      <div style="height:100%;width:${Math.min(100, perf * 50)}%;background:${col};box-shadow:0 0 8px ${col}"></div>
    </div>
    <div class="rl-row" style="margin-top:14px;opacity:.7"><span>MORCEAU</span><b>${c.audio}</b></div>` : '';
  go.disabled = !open;
  go.style.color = open ? col : '';
}

let _padDir = 0, _padT = 0;
function _pollPad() {
  const gp = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected);
  if (!gp) return;
  const lx  = Math.abs(gp.axes[0]) > 0.5 ? Math.sign(gp.axes[0]) : 0;
  const dir = gp.buttons[14]?.pressed ? -1 : gp.buttons[15]?.pressed ? 1 : lx;
  const now = performance.now();
  if (dir && (dir !== _padDir || now - _padT > 260)) { _select(_sel + dir); _padT = now; }
  _padDir = dir;
}

function _select(i) {
  const n = _opts.circuits.length + 1;   // + la tuile TUTO
  const next = (i + n) % n;
  if (next === _sel) return;
  _sel = next;
  _welcome = false;
  playHoverClick();
  _render();
}

function _launch() {
  const c = _opts.circuits[_sel];
  if (!c) { _select(_firstIdx); return; }   // COMPRIS, sur la tuile TUTO
  if (!_opts.unlocked.has(c.id)) return;
  playValidateClick();
  const onLaunch = _opts.onLaunch;
  closeRaceLobby();
  onLaunch(c);
}

function _onKey(e) {
  if (!_el) return;
  const k = e.code;
  if (k === 'ArrowLeft' || k === 'KeyA')        _select(_sel - 1);
  else if (k === 'ArrowRight' || k === 'KeyD')  _select(_sel + 1);
  else if (k === 'Enter' || k === 'Space')      _launch();
  else if (k === 'Escape' || k === 'Backspace') closeRaceLobby();
  else return;
  e.preventDefault();
  e.stopPropagation();
}

// opts : { circuits, unlocked (Set d'ids), first (id à présélectionner), tuto (ouvrir sur la tuile TUTO :
//          la première rencontre), buildPortrait, onLaunch(c) }
export function openRaceLobby(opts) {
  if (_el) return;
  _opts = opts;
  const firstIdx = opts.circuits.findIndex(c => c.id === opts.first);
  _firstIdx = firstIdx >= 0 ? firstIdx : Math.max(0, opts.circuits.findIndex(c => opts.unlocked.has(c.id)));
  _welcome = !!opts.tuto;
  _sel = _welcome ? opts.circuits.length : _firstIdx;
  _injectStyle();

  _el = document.createElement('div');
  _el.id = 'race-lobby';
  Object.assign(_el.style, {
    position: 'fixed', inset: '0', zIndex: '8000', overflow: 'auto',
    background: 'radial-gradient(ellipse at 70% 30%, rgba(40,26,60,.9), rgba(4,3,10,.96) 70%)',
    backdropFilter: 'blur(6px)',
    fontFamily: "'Courier New', monospace", color: CREAM,
  });
  _el.innerHTML = `
    <div style="max-width:1180px;margin:0 auto;padding:6vh 40px 4vh;display:grid;grid-template-columns:1fr 340px;gap:34px">
      <div>
        <div style="font-size:11px;letter-spacing:.45em;color:${DIM}">DIRECTEUR DE COURSE</div>
        <div style="font-size:24px;letter-spacing:.12em;margin-top:8px">choisis un circuit</div>
        <div id="rl-tiles" style="display:flex;gap:10px;margin:26px 0 22px">
          ${opts.circuits.map((c, i) => opts.unlocked.has(c.id)
            ? `<button class="rl-tile" data-i="${i}">
                 <svg viewBox="0 0 100 100" style="width:66%;height:66%"><path d="${_trackPath(c.id)}" fill="none"
                   stroke="${ACCENT[c.id]}" stroke-width="3" stroke-linejoin="round"/></svg>
                 <span>${c.name.replace('Circuit ', '').toUpperCase()}</span></button>`
            : `<button class="rl-tile locked" data-i="${i}" title="verrouillé"><span style="margin:auto;font-size:26px">?</span></button>`).join('')}
          <button class="rl-tile" data-i="${opts.circuits.length}">
            <svg viewBox="0 0 100 100" style="width:66%;height:66%" fill="none" stroke="${CREAM}" stroke-width="3">
              <circle cx="50" cy="50" r="26"/><circle cx="50" cy="50" r="4" fill="${CREAM}"/><path d="M50 12V32M50 68V88M12 50H32M68 50H88"/></svg>
            <span>${RACE_LOBBY.tuto.tile}</span></button>
        </div>
        <div id="rl-stage" style="position:relative;height:42vh;min-height:260px;border:1px solid rgba(255,240,200,.14);
             border-radius:16px;background:rgba(0,0,0,.35);overflow:hidden"></div>
      </div>
      <div>
        <div style="position:relative;width:260px;height:260px;margin:4px auto 0">
          <div style="position:absolute;inset:18px;border-radius:50%;border:1px solid rgba(255,240,200,.18);
               background:radial-gradient(circle,rgba(120,80,200,.25),rgba(0,0,0,0) 70%)"></div>
          <canvas id="rl-portrait" style="position:absolute;inset:0;width:260px;height:260px"></canvas>
        </div>
        <div id="rl-say" style="min-height:64px;font-size:13px;line-height:1.55;margin:6px 0 18px;padding:12px 14px;
             border-left:2px solid rgba(255,240,200,.3);background:rgba(255,255,255,.03)"></div>
        <div id="rl-info" style="color:${DIM}"></div>
        <div style="display:flex;flex-direction:column;gap:9px;margin-top:22px">
          <button id="rl-go"   class="rl-btn rl-nav go">LANCER</button>
          <button id="rl-back" class="rl-btn rl-nav" style="opacity:.6">RETOUR</button>
        </div>
        <div style="margin-top:16px;font-size:9px;letter-spacing:.25em;color:rgba(255,240,200,.25);text-align:center">
          ← → CHOISIR · ENTRÉE LANCER · ÉCHAP RETOUR</div>
      </div>
    </div>`;
  document.body.appendChild(_el);

  // Une tuile déjà sélectionnée se lance au second clic (A deux fois à la manette).
  _el.querySelectorAll('.rl-tile').forEach(t => t.addEventListener('click', () => {
    const i = +t.dataset.i;
    if (i === _sel) _launch(); else _select(i);
  }));
  _el.querySelector('#rl-go').addEventListener('click', _launch);
  _el.querySelector('#rl-back').addEventListener('click', closeRaceLobby);
  window.addEventListener('keydown', _onKey, true);
  setPlayerFrozen(true);

  _stopPortrait = _startPortrait(_el.querySelector('#rl-portrait'), opts.buildPortrait);
  _render();
}

export function closeRaceLobby() {
  if (!_el) return;
  window.removeEventListener('keydown', _onKey, true);
  _stopPortrait?.(); _stopPortrait = null;
  _el.remove(); _el = null;
  setPlayerFrozen(false);
}

export function isRaceLobbyOpen() { return !!_el; }
