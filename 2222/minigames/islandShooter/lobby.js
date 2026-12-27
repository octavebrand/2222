// Lobby de la radio de l'île, sur le modèle de celui des courses (raceLobby.js) :
// une fréquence par mission, carte postale du lieu de la mission (l'île au couchant, le donjon,
// l'arène, le glacier : THEMES), la radio en portrait 3D qui grésille, record de la mission choisie. Ambiance du jeu, pas
// militaire (retour du 16/10 : le premier jet orange façon radar l'était trop). Ouvert à la place du dialogue une fois la
// première mission jouée. « Réglages » rappelle les touches, règle la sensibilité de la visée
// et l'axe vertical du stick (player.js).
//
// Navigation : flèches / Q-D, Entrée ou Espace = lancer, Échap = retour, souris.
// Manette : gauche/droite (croix ou stick) choisissent la mission, lues ici ; les
// boutons passent par le registre de menus de player.js (id 'radio-lobby').
import * as THREE from 'three';
import { setPlayerFrozen, isPadInvertY, setPadInvertY, getMouseSens, setMouseSens, getPadSens, setPadSens } from '../../player.js';
import { playHoverClick, playValidateClick } from '../../audio/sfx.js';
import { ISLAND_SHOOTER as T, CAPSULES } from '../../dialogues.js';
import { openCapsules } from './capsules.js';
import { getIslandShooterRecord, isMissionOpen, getHpDisplay, cycleHpDisplay } from './index.js';
import { MISSIONS as MISSION_DATA, RADIO_IDS } from './missions.js';
import { MISSION_LOOT } from './loot.js';
import { buildRadioMesh } from './radio.js';
import { fmtNumber } from '../index.js';
import { startIntroVortex } from '../../introVortex.js';
import { isLite } from '../../quality.js';

// Une fréquence par mission ; une mission s'ouvre en gagnant la précédente (isMissionOpen).
// La porte de la station de la montagne ouvre le même écran sur sa seule mission (openRadioLobby, opts).
let MISSIONS = RADIO_IDS, _isOpen = isMissionOpen, _T = T;
// Palette de l'île au couchant (pas l'orange radar du bilan) : rose, turquoise du lagon, crème.
const ACCENT   = '#FF6FA8';
const TEAL     = '#7FE3E0';
const CREAM    = 'rgba(255,244,230,.92)';
const DIM      = 'rgba(255,244,230,.55)';

let _el = null, _sel = 0, _onLaunch = null, _stopPortrait = null, _controls = false, _portraitFn = null;
let _stopVortex = null, _vortex = null;   // spirale de fond : sa couleur suit l'accent de la mission choisie
const VORTEX_ALPHA = 0.36;                // légère : elle se pose sur le fond de la mission, sans le couvrir
let _padDir = 0, _padT = 0;
// Sensibilité de la visée (player.js) : des crans plutôt qu'un curseur glissant, pour que la manette la règle aussi.
const SENS_STEPS = [0.4, 0.5, 0.6, 0.7, 0.85, 1, 1.2, 1.4, 1.7, 2, 2.5, 3];
// Enveloppés : lobby.js se charge au milieu de player.js (player → levelManager → mountains → lobby),
// ses exports ne sont pas encore initialisés à ce moment-là.
const SENS = { mouse: { get: () => getMouseSens(), set: v => setMouseSens(v) }, pad: { get: () => getPadSens(), set: v => setPadSens(v) } };
const _fmtSens = v => `×${v.toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}`;

const _count = () => MISSIONS.length;
const _open  = i => _isOpen(MISSIONS[i]);

function _injectStyle() {
  if (document.getElementById('radio-lobby-style')) return;
  const st = document.createElement('style');
  st.id = 'radio-lobby-style';
  st.textContent = `
    @keyframes il-wave { to { transform: translateX(-20px); } }
    @keyframes il-ping { 0% { r: 1.5; opacity: .9; } 100% { r: 16; opacity: 0; } }
    @keyframes il-snow { from { transform: translate(0, -12px); } to { transform: translate(-6px, 112px); } }
    @keyframes il-blink { 50% { opacity: .25; } }
    @keyframes il-beam { 50% { opacity: .45; } }
    @keyframes il-sway { from { transform: rotate(-7deg); } to { transform: rotate(7deg); } }
    @keyframes il-spin { to { transform: rotate(360deg); } }
    @keyframes il-ticker { to { transform: translateX(-50%); } }
    @keyframes il-rain { from { transform: translate(0, -20px); } to { transform: translate(-8px, 110px); } }
    @keyframes il-aurora { from { transform: translate(-6px, 0); opacity: .35; } to { transform: translate(6px, -3px); opacity: .8; } }
    #radio-lobby .il-tile { flex:1 1 0; min-width:0; aspect-ratio:1; padding:12px; border-radius:18px; cursor:pointer;
      background:rgba(255,255,255,.07); border:1px solid rgba(255,244,230,.2); color:${DIM};
      font:inherit; font-size:10px; letter-spacing:.06em; display:flex; text-align:center; flex-direction:column;
      align-items:center; justify-content:space-between; transition:transform .2s, border-color .2s, background .2s; }
    #radio-lobby .il-tile:hover { transform:translateY(-3px); background:rgba(255,255,255,.12); }
    #radio-lobby .il-tile.locked { background:rgba(255,255,255,.03); color:rgba(255,244,230,.3); border-style:dashed; }
    #radio-lobby .il-btn { background:rgba(255,255,255,.08); color:${CREAM}; border:1px solid rgba(255,244,230,.28);
      padding:11px 18px; font:inherit; font-size:14px; letter-spacing:.14em; cursor:pointer; border-radius:999px; }
    #radio-lobby .il-btn:hover { background:rgba(255,244,230,.16); }
    #radio-lobby .il-btn.go { border-color:var(--il-acc); background:color-mix(in srgb, var(--il-acc) 22%, transparent); }
    #radio-lobby .il-btn:disabled { opacity:.3; cursor:default; }
    #radio-lobby .il-row { display:flex; justify-content:space-between; gap:12px; font-size:12px; letter-spacing:.08em; margin:8px 0; }
    #radio-lobby .il-row b { color:${CREAM}; font-weight:normal; text-align:right; }
    #radio-lobby .il-row.small { font-size:10px; letter-spacing:.04em; margin:6px 0; }
  `;
  document.head.appendChild(st);
}

// Petite onde sinusoïdale qui défile (tuiles et scène).
function _waveSvg(col, amp, w = 100, y = 10) {
  let d = '';
  for (let x = 0; x <= w + 20; x += 2) d += `${x ? 'L' : 'M'}${x} ${(y + Math.sin(x / 20 * Math.PI * 2) * amp).toFixed(2)}`;
  return `<path d="${d}" fill="none" stroke="${col}" stroke-width="1" style="animation:il-wave 2.4s linear infinite"/>`;
}

// Carte postale de l'île au couchant : soleil, lagon qui ondule, volcan et palmier,
// et la radio qui émet ses ondes.
function _postcardSvg() {
  const sea = [62, 70, 78, 86].map((y, i) => `<g transform="translate(0 ${y})" opacity="${0.7 - i * 0.12}">${_waveSvg(TEAL, 1.2 + i * 0.4, 120, 0)}</g>`).join('');
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" style="position:absolute;inset:0;width:100%;height:100%;border-radius:22px">
    <defs>
      <radialGradient id="il-sun"><stop offset="0" stop-color="#FFE7B0"/><stop offset=".6" stop-color="#FFB27A"/><stop offset="1" stop-color="#FF8A7A" stop-opacity="0"/></radialGradient>
      <linearGradient id="il-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3C8FA6" stop-opacity=".55"/><stop offset="1" stop-color="#1B3A5A" stop-opacity=".2"/></linearGradient>
    </defs>
    <circle cx="66" cy="50" r="22" fill="url(#il-sun)"/>
    <rect x="0" y="56" width="100" height="44" fill="url(#il-sea)"/>
    ${sea}
    <path d="M14 58 Q24 46 34 50 L44 33 L48 31 L52 33 L62 50 Q72 47 80 58 Z" fill="#2A1B3A" opacity=".85"/>
    <path d="M27 52 Q26 42 29 36" stroke="#2A1B3A" stroke-width="1.2" fill="none"/>
    <path d="M29 36 q-6 -1 -9 3 M29 36 q5 -3 9 0 M29 36 q-2 -5 -7 -6 M29 36 q3 -5 8 -4" stroke="#2A1B3A" stroke-width="1" fill="none"/>
    <circle cx="40" cy="52" r="1.3" fill="${ACCENT}"/>
    ${[0, 0.8, 1.6].map(d => `<circle cx="40" cy="52" r="2" fill="none" stroke="${ACCENT}" stroke-width=".5"
        style="animation:il-ping 2.4s ease-out ${d}s infinite"/>`).join('')}
  </svg>`;
}

// Cartes des missions jouées ailleurs que sur l'île, en affiche : silhouettes, lumière et
// profondeur plutôt que des objets détaillés (premier jet trop clip-art, retour du 23/10).
// viewBox 200×100 : la scène est environ deux fois plus large que haute.
const _svg = (body, defs) => `<svg viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice"
  style="position:absolute;inset:0;width:100%;height:100%;border-radius:22px">
  <defs>
    <filter id="il-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.1" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="il-soft" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.6"/></filter>
    <radialGradient id="il-vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
    <linearGradient id="il-foot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050614" stop-opacity="0"/><stop offset="1" stop-color="#050614" stop-opacity=".7"/></linearGradient>
    ${defs}
  </defs>
  ${body}
  <rect y="68" width="200" height="32" fill="url(#il-foot)"/>
  <rect width="200" height="100" fill="url(#il-vig)"/>
</svg>`;

// Points sur une ellipse (gradins, rangées de lumières).
const _ring = (cx, cy, rx, ry, n, from, to) => Array.from({ length: n }, (_, i) => {
  const a = from + (to - from) * i / (n - 1);
  return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
});

// L'arène (mission 4) : la cuvette du stade dessinée par les lumières du public, le sol en
// grille néon, deux portes (cyan, or) au bord de la piste, et la soucoupe dont le rayon tombe
// au centre. Les projecteurs balaient.
function _arenaSvg() {
  const COLS = ['#33F0FF', '#FF4FA0', '#FFE14D'];
  const groups = [[], [], []];
  for (let r = 0; r < 7; r++) {
    const rx = 84 + r * 5.5, ry = 22 + r * 4.6, n = 46 + r * 4;
    _ring(100, 74, rx, ry, n, Math.PI * 1.02, Math.PI * 1.98).forEach(([x, y], i) => {
      const k = (i * 7 + r * 3) % 11;
      groups[k % 3].push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.35 + r * 0.05).toFixed(2)}" fill="${COLS[(i + r) % 3]}" opacity="${(0.35 + (k / 11) * 0.6).toFixed(2)}"/>`);
    });
  }
  const crowd = groups.map((g, i) => `<g style="animation:il-blink ${1.4 + i * 0.5}s ease-in-out ${i * 0.4}s infinite">${g.join('')}</g>`).join('');
  let grid = '';
  for (let k = 1; k <= 9; k++) { const y = 54 + 42 * Math.pow(k / 9, 1.7); grid += `<line x1="0" y1="${y.toFixed(1)}" x2="200" y2="${y.toFixed(1)}"/>`; }
  for (let i = -10; i <= 10; i++) grid += `<line x1="100" y1="44" x2="${100 + i * 22}" y2="100"/>`;
  const gate = (x, c) => `<g filter="url(#il-glow)"><rect x="${x - 4}" y="49" width="8" height="11" rx="4" fill="${c}" fill-opacity=".18" stroke="${c}" stroke-width=".7"/>
    <ellipse cx="${x}" cy="60.5" rx="6" ry="1.2" fill="${c}" opacity=".35"/></g>`;
  return _svg(`
    <rect width="200" height="100" fill="url(#ia-bg)"/>
    <ellipse cx="100" cy="74" rx="124" ry="56" fill="url(#ia-bowl)"/>
    <ellipse cx="100" cy="74" rx="122" ry="54" fill="none" stroke="#E8ECF4" stroke-opacity=".25" stroke-width=".4"/>
    ${crowd}
    <ellipse cx="100" cy="74" rx="80" ry="20" fill="#0A0B26"/>
    <g clip-path="url(#ia-pit)" stroke="#33F0FF" stroke-width=".25" opacity=".55">${grid}</g>
    <ellipse cx="100" cy="74" rx="80" ry="20" fill="none" stroke="#33F0FF" stroke-width=".6" filter="url(#il-glow)"/>
    ${gate(46, '#33F0FF')}${gate(154, '#FFE14D')}
    <g style="mix-blend-mode:screen">
      <path d="M-6 0 L10 0 L86 82 L58 82 Z" fill="url(#ia-spot)" style="transform-origin:2px 0;animation:il-sway 7s ease-in-out infinite alternate"/>
      <path d="M206 0 L190 0 L114 82 L142 82 Z" fill="url(#ia-spot)" style="transform-origin:198px 0;animation:il-sway 6s ease-in-out -3s infinite alternate-reverse"/>
      <path d="M95 22 L105 22 L124 79 L76 79 Z" fill="url(#ia-beam)" style="animation:il-beam 1.8s ease-in-out infinite"/>
      <ellipse cx="100" cy="79" rx="24" ry="5" fill="url(#ia-pool)"/>
    </g>
    <ellipse cx="100" cy="16.5" rx="5" ry="4" fill="url(#ia-dome)"/>
    <path d="M82 20.5 Q100 12.5 118 20.5 Q100 25.5 82 20.5 Z" fill="url(#ia-hull)"/>
    <path d="M82 20.5 Q100 24.6 118 20.5" fill="none" stroke="#9FF6FF" stroke-width=".5" filter="url(#il-glow)"/>
    <g fill="#FF4FA0" filter="url(#il-glow)" style="animation:il-blink .9s steps(2) infinite">
      ${[88, 94, 100, 106, 112].map(x => `<circle cx="${x}" cy="${(20.9 + (1 - Math.abs(x - 100) / 18) * 1.6).toFixed(1)}" r=".55"/>`).join('')}</g>`, `
    <radialGradient id="ia-bg" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#2B1C66"/><stop offset=".6" stop-color="#0E0D2E"/><stop offset="1" stop-color="#05060F"/></radialGradient>
    <radialGradient id="ia-bowl" cx=".5" cy=".55" r=".5"><stop offset=".55" stop-color="#1A1846"/><stop offset="1" stop-color="#0B0B22"/></radialGradient>
    <clipPath id="ia-pit"><ellipse cx="100" cy="74" rx="80" ry="20"/></clipPath>
    <linearGradient id="ia-spot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".22"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>
    <linearGradient id="ia-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9FF6FF" stop-opacity=".7"/><stop offset="1" stop-color="#33F0FF" stop-opacity=".08"/></linearGradient>
    <radialGradient id="ia-pool"><stop offset="0" stop-color="#9FF6FF" stop-opacity=".6"/><stop offset="1" stop-color="#33F0FF" stop-opacity="0"/></radialGradient>
    <linearGradient id="ia-hull" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F2F5FB"/><stop offset=".55" stop-color="#9AA3BC"/><stop offset="1" stop-color="#3A3F5C"/></linearGradient>
    <radialGradient id="ia-dome" cx=".4" cy=".35"><stop offset="0" stop-color="#E6FDFF"/><stop offset="1" stop-color="#33C8E0"/></radialGradient>`);
}

// Le donjon (mission 2) : jaquette de cartouche (choisie le 25/10 parmi trois, « parfait ») — le dragon
// 8 bits, à gauche, crache son feu sur la sonde, devant la spirale violette qui tourne à droite (dragon
// retourné et réduit le 25/10 : il recouvrait la spirale). Pixel art net (crispEdges), sans lueur ni flou.
const _pxRows = (rows, x0, y0, p, pal) => {
  let s = '';
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length;) {
      const c = row[i];
      if (!pal[c]) { i++; continue; }
      let k = i; while (k < row.length && row[k] === c) k++;
      s += `<rect x="${+(x0 + i * p).toFixed(2)}" y="${+(y0 + j * p).toFixed(2)}" width="${+((k - i) * p).toFixed(2)}" height="${p}" fill="${pal[c]}"/>`;
      i = k;
    }
  });
  return s;
};
const _crisp = s => `<g shape-rendering="crispEdges">${s}</g>`;
// Spirale à trois bras échantillonnée sur une grille de pixels (cellule c), centre (cx, cy), rayon r.
function _spiralPx(cx, cy, r, c) {
  let core = '', edge = '';
  for (let y = cy - r; y < cy + r; y += c) for (let x = cx - r; x < cx + r; x += c) {
    const dx = x + c / 2 - cx, dy = y + c / 2 - cy, d = Math.hypot(dx, dy);
    if (d < r * 0.08 || d > r) continue;
    const a = Math.atan2(dy, dx);
    for (let k = 0; k < 3; k++) {
      let ph = (a - k * Math.PI * 2 / 3 - d / (r * 0.17)) % (Math.PI * 2); if (ph < 0) ph += Math.PI * 2;
      const w = 0.55 + 0.35 * (1 - d / r);
      if (ph < w) { const px = `<rect x="${x}" y="${y}" width="${c}" height="${c}"/>`; if (ph < w * 0.35) edge += px; else core += px; break; }
    }
  }
  return `<g fill="#7A22C8">${core}</g><g fill="#B860FF">${edge}</g>`;
}
const PROBE_PX = ['.WWW.', 'WWhWW', 'WhWWW', 'WWWWs', '.Wss.'];
const DRAGON_PX = [
  '..............HH....HH.....',
  '..............HH....HH.....',
  '.............RRRRRRRRRR....',
  '...........RRRRRRRRRRRRR...',
  '.........RRRRRYYRRRRRRRRR..',
  '.......RRRRRRRYkRRRRRRRRRR.',
  '.....RRRRRRRRRRRRRRRRRRRRRR',
  '...RRRRRRRRRRRRRRRRRRRRRRRR',
  '.RRRRRRRRRRRRRRRRRRRRRRRRRR',
  'RRWRRWRRWRRRRRRRRRRRRRRRRRR',
  'R.................dRRRRRRRR',
  'R..................RRRRRRRR',
  'RRWRRWRRWRRRRRRRRRRRRRRRRRR',
  '.bbbbbbbbbbbbbbbbRRRRRRRRRR',
  '...........bbbbbbbRRRRRRRRR',
  '.................bbRRRRRRRR',
  '..................bRRRRRRRR',
  '...................RRRRRRRR',
  '...................RRRRRRRR',
  '...................RRRRRRRR',
  '...................RRRRRRRR',
];
function _dungeonSvg() {
  let rays = '';
  for (let i = 0; i < 16; i++) {
    const a0 = i / 16 * Math.PI * 2, a1 = (i + 0.5) / 16 * Math.PI * 2;
    rays += `<path d="M150 44 L${(150 + Math.cos(a0) * 260).toFixed(1)} ${(44 + Math.sin(a0) * 260).toFixed(1)} L${(150 + Math.cos(a1) * 260).toFixed(1)} ${(44 + Math.sin(a1) * 260).toFixed(1)} Z"/>`;
  }
  let stars = '';
  for (let i = 0; i < 22; i++) stars += `<rect x="${(i * 53) % 196}" y="${(i * 31) % 60}" width="${i % 5 ? 1 : 2}" height="${i % 5 ? 1 : 2}" fill="#E8DCFF" opacity="${(0.3 + (i % 4) * 0.15).toFixed(2)}"/>`;
  let floor = '';
  for (let r = 0; r < 4; r++) for (let x = -(r % 2) * 5; x < 200; x += 10) floor += `<rect x="${x}" y="${82 + r * 5}" width="9" height="4" fill="${(x + r) % 30 === 0 ? '#5B2FA8' : '#431E80'}"/>`;
  // Deux tirages du souffle qui alternent : le feu crépite. Il part de la gueule (x ≈ 70) vers la sonde.
  const fire = seed => {
    let s = '';
    for (let i = 0; i < 26; i++) {
      const t = i / 26, w = 3 + t * 5, x = 70 + t * 80 - w + ((i * seed) % 5), y = 52 + Math.sin(i * 1.7 + seed) * (2 + t * 9);
      s += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="${w.toFixed(0)}" fill="${t < 0.3 ? '#FFF4C8' : t < 0.65 ? '#FFB45A' : '#E2461A'}"/>`;
    }
    return s;
  };
  return `<svg viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice" style="position:absolute;inset:0;width:100%;height:100%;border-radius:22px">
    <defs>
      <linearGradient id="id-foot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050614" stop-opacity="0"/><stop offset="1" stop-color="#050614" stop-opacity=".6"/></linearGradient>
      <linearGradient id="id-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1D0F8C"/><stop offset=".38" stop-color="#7A1FD6"/><stop offset=".72" stop-color="#E2349F"/><stop offset="1" stop-color="#FF8A5C"/></linearGradient>
      <radialGradient id="id-halo" cx="150" cy="44" r="70" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFD6F5" stop-opacity=".95"/><stop offset=".45" stop-color="#FF7AD9" stop-opacity=".55"/><stop offset="1" stop-color="#FF7AD9" stop-opacity="0"/></radialGradient>
      <linearGradient id="id-glow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#33E8FF" stop-opacity="0"/><stop offset="1" stop-color="#33E8FF" stop-opacity=".45"/></linearGradient>
    </defs>
    <rect width="200" height="100" fill="url(#id-bg)"/>
    <g fill="#FFFFFF" opacity=".13" style="transform-origin:150px 44px;animation:il-spin 40s linear infinite">${rays}</g>
    <circle cx="150" cy="44" r="70" fill="url(#id-halo)"/>
    <rect y="50" width="200" height="30" fill="url(#id-glow)"/>
    <g style="animation:il-beam 1.8s ease-in-out infinite">${_crisp(_spiralPx(150, 44, 44, 3))}</g>
    ${_crisp(stars)}
    ${_crisp(`<rect y="80" width="200" height="20" fill="#2A1258"/>${floor}<rect y="80" width="200" height="2" fill="#33E8FF"/>`)}
    <g style="animation:il-blink .24s steps(1) infinite">${_crisp(fire(3))}</g>
    <g style="animation:il-blink .24s steps(1) .12s infinite">${_crisp(fire(7))}</g>
    ${_crisp(_pxRows(DRAGON_PX.map(r => [...r].reverse().join('')), 6, 30, 2.4, { R: '#F83800', H: '#FCFCFC', Y: '#F8B800', k: '#140B24', W: '#FCFCFC', d: '#881400', b: '#FCA044' }))}
    ${_crisp('<rect x="166" y="76" width="12" height="3" fill="#0B0616" opacity=".7"/>' + _pxRows(PROBE_PX, 166, 58, 2.4, { W: '#F2F0FA', h: '#FFFFFF', s: '#B8B4CC' }))}
    ${_crisp('<rect x="162" y="54" width="20" height="1" fill="#9FF4FF"/><rect x="162" y="54" width="1" height="5" fill="#9FF4FF"/><rect x="181" y="54" width="1" height="5" fill="#9FF4FF"/>')}
    <rect y="68" width="200" height="32" fill="url(#id-foot)"/>
  </svg>`;
}

// Le glacier (mission 5) : crépuscule de l'ère glaciaire, aurore qui ondule, pics à facettes
// (versant éclairé, versant à l'ombre), brume à l'horizon, lac gelé qui reflète les pics, et la
// silhouette d'un mamouth sur la rive (bosse aux épaules, dos qui tombe : sinon il passe pour un éléphant). Neige en deux plans (proche floue, lointaine nette).
function _glacierSvg() {
  const stars = Array.from({ length: 26 }, (_, i) => `<circle cx="${(i * 73 % 200).toFixed(0)}" cy="${(2 + (i * 29 % 30)).toFixed(0)}" r="${i % 4 ? 0.25 : 0.4}" fill="#fff" opacity="${(0.3 + (i % 5) * 0.12).toFixed(2)}"/>`).join('');
  const flakes = (n, r, op, dur, seed) => Array.from({ length: n }, (_, i) => {
    const x = (i * 47 + seed) % 210 - 5, d = dur + (i * 13 % 7) * 0.5;
    return `<circle cx="${x}" cy="0" r="${r}" fill="#fff" opacity="${op}" style="animation:il-snow ${d.toFixed(1)}s linear -${(i * 0.61 % d).toFixed(2)}s infinite"/>`;
  }).join('');
  const peaks = `
    <path d="M-5 66 L18 50 L34 56 L52 42 L74 58 L92 47 L112 57 L134 44 L160 56 L184 46 L205 58 L205 66 Z" fill="url(#ig-far)"/>
    <path d="M22 66 L66 26 L61 40 L65 52 L60 66 Z" fill="url(#ig-lit)"/>
    <path d="M66 26 L61 40 L65 52 L60 66 L112 66 Z" fill="url(#ig-shade)"/>
    <path d="M92 66 L138 17 L133 32 L139 46 L134 66 Z" fill="url(#ig-lit)"/>
    <path d="M138 17 L133 32 L139 46 L134 66 L196 66 Z" fill="url(#ig-shade)"/>
    <path d="M160 66 L184 40 L182 52 L185 66 Z" fill="url(#ig-lit)"/>
    <path d="M184 40 L182 52 L185 66 L212 66 Z" fill="url(#ig-shade)"/>`;
  const pine = (x, y, s) => `<path d="M${x} ${y - 9 * s} L${x + 2.6 * s} ${y} L${x - 2.6 * s} ${y} Z"/>`;
  return _svg(`
    <rect width="200" height="67" fill="url(#ig-sky)"/>
    ${stars}
    <g filter="url(#il-soft)" style="mix-blend-mode:screen">
      <path d="M-10 30 C30 8, 70 38, 110 18 S170 6, 215 24" fill="none" stroke="url(#ig-aur)" stroke-width="7" opacity=".7" style="animation:il-aurora 9s ease-in-out infinite alternate"/>
      <path d="M-10 40 C40 22, 90 44, 130 28 S185 22, 215 34" fill="none" stroke="url(#ig-aur)" stroke-width="4" opacity=".45" style="animation:il-aurora 7s ease-in-out -4s infinite alternate-reverse"/>
    </g>
    <g id="ig-peaks">${peaks}</g>
    <rect y="56" width="200" height="12" fill="url(#ig-mist)"/>
    <rect y="66" width="200" height="34" fill="url(#ig-lake)"/>
    <use href="#ig-peaks" transform="translate(0 132) scale(1 -1)" opacity=".4" filter="url(#il-glow)"/>
    <g stroke="#CFF4FF" stroke-width=".25" fill="none" opacity=".35">
      <path d="M20 80 L44 78 L58 82 L80 79 M44 78 L47 74 M58 82 L61 88"/>
      <path d="M0 71 H200 M30 75 H90 M110 73 H170" opacity=".5"/>
    </g>
    <g fill="#060B18">
      <path d="M118 100 L126 86 L140 79 L158 76 L176 73 L200 71 L200 100 Z"/>
      <path d="M0 84 L14 80 L26 82 L34 86 L40 100 L0 100 Z"/>
      ${pine(185, 72, 1.3)}${pine(193, 71.5, 1.6)}${pine(178, 73.5, 0.9)}${pine(8, 81, 0.9)}${pine(14, 80.5, 1.1)}
      <g transform="translate(160 76.2)">
        <path d="M8 -4 Q10.5 -7 8.5 -10 Q4 -13.5 -1 -14 Q-3 -16.5 -6 -15.5 Q-9 -14.5 -9 -11 L-9.5 -8 Q-7 -5.5 -5 -4.5 Z"/>
        <rect x="-5" y="-5" width="2.4" height="5" rx=".6"/><rect x="-1.8" y="-5" width="2.4" height="5" rx=".6"/>
        <rect x="3.4" y="-5" width="2.4" height="5" rx=".6"/><rect x="6" y="-5" width="2.4" height="5" rx=".6"/>
        <path d="M-9.2 -9 Q-11 -4 -9.5 -0.8" stroke="#060B18" stroke-width="1.6" fill="none" stroke-linecap="round"/>
        <path d="M-8 -7.5 Q-12.5 -5 -11.8 -9" stroke="#EAF2FB" stroke-width=".8" fill="none" stroke-linecap="round"/>
        <path d="M8.5 -10 Q4 -13.5 -1 -14 Q-3 -16.5 -6 -15.5" stroke="#F2C9D8" stroke-width=".35" fill="none" opacity=".8"/>
      </g>
    </g>
    ${flakes(28, 0.35, 0.8, 5, 3)}
    <g filter="url(#il-soft)">${flakes(9, 1.4, 0.45, 3, 17)}</g>`, `
    <linearGradient id="ig-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#08112A"/><stop offset=".5" stop-color="#21407A"/><stop offset=".85" stop-color="#7BA0D2"/><stop offset="1" stop-color="#F0C4D4"/></linearGradient>
    <linearGradient id="ig-aur" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#58FFC9" stop-opacity="0"/><stop offset=".3" stop-color="#58FFC9"/><stop offset=".65" stop-color="#6FD6FF"/><stop offset=".9" stop-color="#B48CFF"/><stop offset="1" stop-color="#B48CFF" stop-opacity="0"/></linearGradient>
    <linearGradient id="ig-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5674A8"/><stop offset="1" stop-color="#B9B3D3"/></linearGradient>
    <linearGradient id="ig-lit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#C6D6EE"/></linearGradient>
    <linearGradient id="ig-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7C96C4"/><stop offset="1" stop-color="#4B6496"/></linearGradient>
    <linearGradient id="ig-mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6DCE6" stop-opacity="0"/><stop offset=".7" stop-color="#F6DCE6" stop-opacity=".55"/><stop offset="1" stop-color="#F6DCE6" stop-opacity="0"/></linearGradient>
    <linearGradient id="ig-lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3A5E96"/><stop offset=".4" stop-color="#1A3060"/><stop offset="1" stop-color="#091226"/></linearGradient>`);
}

// La station de la montagne (mission 7, porte de la tour), telle qu'on la voit dans le niveau : contre-plongée
// sur la tour (anneaux rouille et ardoise), son sommet pris dans un champignon de nuages low-poly, les
// collines olive et les monts lavande de l'île, la pluie. Facettes à plat comme le rendu du jeu.
function _stationSvg() {
  const rain = Array.from({ length: 46 }, (_, i) => {
    const x = (i * 37 % 214) - 4, d = 0.7 + (i * 7 % 5) * 0.12;
    return `<line x1="${x}" y1="0" x2="${x - 1.5}" y2="7" stroke="#C9D2FF" stroke-width=".35" opacity="${(0.25 + (i % 4) * 0.1).toFixed(2)}"
      style="animation:il-rain ${d.toFixed(2)}s linear -${(i * 0.137 % d).toFixed(2)}s infinite"/>`;
  }).join('');
  // Tour : x = 138, pied à y = 84, haut du fût à y = 30 ; demi-largeur 6,4 → 4,8 (évasée comme le cylindre).
  const X = 138, Y0 = 84, Y1 = 30, hw = y => 4.8 + 1.6 * (y - Y1) / (Y0 - Y1);
  const ring = (y, c) => `<path d="M${X - hw(y)} ${y} Q${X} ${y + 1.6} ${X + hw(y)} ${y}" stroke="${c}" stroke-width="1.1" fill="none"/>`;
  const rings = [1, 2, 3, 4, 5].map(k => ring(Y0 - k * (Y0 - Y1) / 6, k % 2 ? '#A0582E' : '#3A4252')).join('');
  const lit = [[72, -2], [61, 2.5], [50, -1], [40, 3]].map(([y, dx], i) => `<rect x="${X + dx}" y="${y}" width="1.1" height="1.8" fill="#FFE14A"
    style="animation:il-blink ${1.8 + i * 0.7}s steps(1) ${i * 0.5}s infinite"/>`).join('');
  // Nuage low-poly : un octogone irrégulier ombré, une facette claire décalée vers le haut à gauche.
  const puff = (cx, cy, r, k) => {
    const pts = (rr, ox, oy) => Array.from({ length: 8 }, (_, n) => {
      const a = n / 8 * Math.PI * 2 + k, q = rr * (0.86 + ((n * 7 + k * 3) % 5) * 0.05);
      return `${(cx + ox + Math.cos(a) * q).toFixed(1)},${(cy + oy + Math.sin(a) * q * 0.72).toFixed(1)}`;
    }).join(' ');
    return `<polygon points="${pts(r, 0, 0)}" fill="#7C80A6"/><polygon points="${pts(r * 0.74, -r * 0.16, -r * 0.18)}" fill="#9A9EC0"/>`;
  };
  const cloud = `<g opacity=".93">${[[120, 26, 9, 1], [157, 25, 9.5, 2], [130, 20, 11, 3], [149, 19, 11, 4], [139, 17, 10, 5], [139, 31, 7, 8]]
    .map(([x, y, r, k]) => puff(x, y, r, k)).join('')}</g>`;
  // Moutons fluo de l'île, en boules.
  const sheep = [[119, 84, '#FF5FD2'], [127, 89, '#7CFFB2'], [170, 80, '#FFE14A'], [186, 86, '#6FD6FF']]
    .map(([x, y, c]) => `<ellipse cx="${x}" cy="${y}" rx="2.4" ry="1.7" fill="${c}"/><circle cx="${x + 2.4}" cy="${y - 0.6}" r="0.9" fill="#2A2A3A"/>`).join('');
  const bush = (x, y, r) => `<polygon points="${x - r},${y} ${x - r * 0.6},${y - r * 0.8} ${x + r * 0.2},${y - r} ${x + r},${y - r * 0.4} ${x + r * 0.9},${y}" fill="#1E4A16"/>
    <polygon points="${x - r * 0.6},${y - r * 0.8} ${x + r * 0.2},${y - r} ${x},${y - r * 0.3}" fill="#2E6A1E"/>`;
  return _svg(`
    <rect width="200" height="100" fill="url(#is-sky)"/>
    <polygon points="12,0 52,0 78,64 64,64" fill="#9EA6FF" opacity=".12"/>
    <polygon points="60,0 74,0 92,50 84,50" fill="#9EA6FF" opacity=".08"/>
    <polygon points="0,66 18,58 34,64 50,52 66,60 84,50 104,58 120,48 140,56 162,50 180,58 200,52 200,80 0,80" fill="#A7A6CC"/>
    <polygon points="50,52 66,60 58,80 40,80" fill="#8E8DB8"/><polygon points="120,48 140,56 132,80 112,80" fill="#8E8DB8"/>
    <polygon points="162,50 180,58 176,80 158,80" fill="#8E8DB8"/>
    <polygon points="0,74 30,66 62,72 88,66 116,74 150,68 178,72 200,66 200,100 0,100" fill="#4C5824"/>
    <polygon points="30,66 62,72 50,100 20,100" fill="#5C6A2C"/><polygon points="150,68 178,72 186,100 160,100" fill="#5C6A2C"/>
    <polygon points="96,100 118,86 130,82 146,82 160,86 186,100" fill="#66742E"/>
    <polygon points="118,86 130,82 138,100 108,100" fill="#55622A"/>
    <polygon points="0,90 22,84 46,88 70,82 92,92 104,100 0,100" fill="#3A4A1A"/>
    ${sheep}
    ${bush(16, 88, 6)}${bush(84, 88, 5)}${bush(176, 92, 7)}${bush(160, 84, 3.5)}${bush(116, 88, 3)}
    <polygon points="${X - hw(Y0)},${Y0} ${X - hw(Y1)},${Y1} ${X + hw(Y1)},${Y1} ${X + hw(Y0)},${Y0}" fill="url(#is-shaft)"/>
    ${rings}${lit}
    <rect x="${X - 2.2}" y="${Y0 - 5.6}" width="4.4" height="5.6" fill="#1C2028"/>
    <rect x="${X - 1.6}" y="${Y0 - 4.6}" width="3.2" height="0.4" fill="#F0BE2C"/>
    <circle cx="${X}" cy="${Y0 - 6.6}" r=".7" fill="#8FE3FF" filter="url(#il-glow)" style="animation:il-blink 1.1s steps(1) infinite"/>
    <polygon points="${X - 7},${Y1 - 2} ${X + 7},${Y1 - 2} ${X + 5.6},${Y1 + 1} ${X - 5.6},${Y1 + 1}" fill="#56657A"/>
    <rect x="${X - 6.4}" y="${Y1 - 5}" width="12.8" height="3" fill="#8FE3FF" filter="url(#il-glow)"/>
    ${cloud}
    <path d="M58 30 l2.2 -1.8 l2.2 1.8 M70 38 l1.6 -1.3 l1.6 1.3" stroke="#FFA21F" stroke-width=".9" fill="none" stroke-linejoin="round"/>
    <path d="M176 40 l1.3 -1 l1.3 1" stroke="#6FD6FF" stroke-width=".7" fill="none"/>
    ${rain}`, `
    <linearGradient id="is-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14157A"/><stop offset=".6" stop-color="#2E33A8"/><stop offset="1" stop-color="#5A5EC4"/></linearGradient>
    <linearGradient id="is-shaft" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2A2F3A"/><stop offset=".35" stop-color="#4E5866"/><stop offset=".6" stop-color="#3C4450"/><stop offset="1" stop-color="#22262E"/></linearGradient>`);
}

// Le décor du lobby suit le niveau où se joue la mission sélectionnée (missions.js, level).
// ink : couleur du nom sur la carte (le glacier est trop clair pour le crème).
const THEMES = {
  island:  { acc: ACCENT, card: _postcardSvg, ink: CREAM, shadow: 'rgba(40,10,40,.6)',
             bg: 'linear-gradient(180deg, rgba(36,22,66,.95) 0%, rgba(110,52,104,.93) 58%, rgba(232,128,96,.92) 100%)' },
  arena:   { acc: '#33F0FF', card: _arenaSvg, ink: CREAM, shadow: 'rgba(5,7,28,.8)',
             bg: 'linear-gradient(180deg, rgba(5,6,15,.97) 0%, rgba(20,18,58,.95) 60%, rgba(52,28,98,.93) 100%)' },
  dungeon: { acc: '#C27BFF', card: _dungeonSvg, ink: CREAM, shadow: 'rgba(7,5,14,.85)',
             bg: 'linear-gradient(180deg, rgba(24,10,84,.96) 0%, rgba(92,32,160,.94) 60%, rgba(196,52,140,.92) 100%)' },
  glacier: { acc: '#6FF2D0', card: _glacierSvg, ink: CREAM, shadow: 'rgba(6,11,24,.8)',
             bg: 'linear-gradient(180deg, rgba(8,17,42,.96) 0%, rgba(33,64,122,.94) 60%, rgba(120,110,160,.92) 100%)' },
  station: { acc: '#8FE3FF', card: _stationSvg, ink: CREAM, shadow: 'rgba(6,8,20,.85)',
             bg: 'linear-gradient(180deg, rgba(10,14,34,.96) 0%, rgba(30,44,86,.94) 60%, rgba(22,70,64,.92) 100%)' },
};
// Une fréquence fermée garde le décor de l'île : pas de quoi deviner où elle mène.
const _theme = i => _open(i) ? THEMES[MISSION_DATA[MISSIONS[i]].level] ?? THEMES.island : THEMES.island;

// Portrait : la radio qui grésille (pas de portrait à la porte de la station : la colonne remonte).
function _radioPortrait() {
  const { g, led, dial } = buildRadioMesh();
  return { g, tick: t => {
    led.visible = Math.floor(t * 1.6) % 2 === 0;
    dial.material.color.setHex(Math.random() < 0.15 ? 0xFFD07A : 0xFFAA44);
  } };
}

function _startPortrait(canvas) {
  const w = canvas.clientWidth || 260, h = canvas.clientHeight || 260;
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  r.setPixelRatio(Math.min(2, devicePixelRatio));
  r.setSize(w, h, false);
  const sc  = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 40);
  cam.position.set(0, 3.4, 13);   // poste et antenne entiers dans le cercle
  cam.lookAt(0, 3.0, 0);
  sc.add(new THREE.AmbientLight(0xffffff, 1.3));
  const key = new THREE.DirectionalLight(0xffd9a0, 2.2); key.position.set(1.4, 3, 2.2); sc.add(key);
  const rim = new THREE.DirectionalLight(0x66ccff, 1.4); rim.position.set(-2, 2, -1.5); sc.add(rim);
  const { g, tick } = _portraitFn();
  sc.add(g);
  let raf = 0;
  const t0 = performance.now();
  const loop = () => {
    const t = (performance.now() - t0) / 1000;
    _pollPad();
    g.rotation.y = Math.sin(t * 0.55) * 0.45;
    tick?.(t);
    r.render(sc, cam);
    raf = requestAnimationFrame(loop);
  };
  loop();
  return () => {
    cancelAnimationFrame(raf);
    g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    r.dispose();
    r.forceContextLoss();
  };
}

const _pct = v => v != null ? `${(v * 100).toFixed(2)} %` : '—';
const _freq = id => _T.missions[id].freq;

function _render() {
  const open = _open(_sel), id = MISSIONS[_sel], M = open ? _T.missions[id] : null, th = _theme(_sel);
  _el.style.background = th.bg;
  _el.style.setProperty('--il-acc', th.acc);
  // Le bandeau annonce le butin de la mission choisie ; il ne change que si le texte change, pour ne pas
  // relancer le défilement à chaque rendu.
  const tick = _T.lobbyTicker(M?.name, open ? _T.lobbyLoot[MISSION_LOOT[id]] : null), tk = _el.querySelector('#il-ticker');
  if (tk && tk.dataset.text !== tick) {
    tk.dataset.text = tick;
    tk.innerHTML = `<span style="padding:0 1.6em">${tick}<span style="padding-left:3.2em;color:var(--il-acc)">✦</span></span>`.repeat(4);
    tk.style.animationDuration = `${Math.round(tick.length * 0.115)}s`; // même vitesse de défilement quelle que soit la longueur
  }
  if (_vortex) {
    const rgb = [1, 3, 5].map(i => parseInt(th.acc.slice(i, i + 2), 16) / 255);
    _vortex.glow = [...rgb, VORTEX_ALPHA];
    _vortex.base = [...rgb.map(c => c * 0.5), 0];
  }
  _el.querySelectorAll('.il-tile').forEach((t, i) => {
    const sel = i === _sel, acc = _theme(i).acc;
    t.style.borderColor = sel ? (_open(i) ? acc : 'rgba(255,240,200,.5)') : '';
    t.style.boxShadow   = sel && _open(i) ? `0 0 22px ${acc}66` : '';
    t.style.color       = sel && _open(i) ? CREAM : '';
  });
  _el.querySelector('#il-stage').innerHTML = open
    ? `${th.card()}<div style="position:absolute;left:24px;bottom:18px;color:${th.ink};text-shadow:0 2px 12px ${th.shadow}">
         <div style="font-size:12px;letter-spacing:.2em;opacity:.65">${_T.freqLabel(_freq(id))}</div>
         <div style="font-size:28px;letter-spacing:.06em;margin-top:4px">${M.name}</div></div>`
    : `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
         font-size:20px;letter-spacing:.3em;color:rgba(255,244,230,.35)">${_T.locked}</div>`;
  _el.querySelector('#il-say').textContent = open ? M.line : _T.lockedLine;

  const info = _el.querySelector('#il-info');
  if (_controls) {
    const head = t => `<div style="font-size:12px;letter-spacing:.2em;color:${DIM};margin:16px 0 4px">${t}</div>`;
    const sens = (k, label) => `<div class="il-row"><span style="align-self:center">${label}</span><span style="display:flex;align-items:center;gap:8px">
        <button class="il-btn il-nav il-step" data-k="${k}" data-d="-1" style="padding:6px 14px">−</button>
        <b id="il-sens-${k}" style="min-width:44px;text-align:center">${_fmtSens(SENS[k].get())}</b>
        <button class="il-btn il-nav il-step" data-k="${k}" data-d="1" style="padding:6px 14px">+</button></span></div>`;
    info.innerHTML = `<div style="font-size:16px;letter-spacing:.06em;color:${CREAM}">${_T.settingsTitle}</div>
      ${head(_T.controlsTitle)}
      ${_T.controls.map(([a, b]) => `<div class="il-row small"><span>${a}</span><b>${b}</b></div>`).join('')}
      <div class="il-row small" style="color:#FFB347;display:block;margin-top:10px">${_T.controlsNote}</div>
      ${head(_T.sensTitle)}
      ${sens('mouse', _T.sensMouse)}
      ${sens('pad', _T.sensPad)}
      <button id="il-invert" class="il-btn il-nav" style="width:100%;margin-top:12px">${_T.invertY(isPadInvertY())}</button>
      <button id="il-hp" class="il-btn il-nav" style="width:100%;margin-top:8px">${T.hpLabel(getHpDisplay())}</button>`;
    info.querySelector('#il-invert').addEventListener('click', () => { setPadInvertY(!isPadInvertY()); playValidateClick(); _render(); });
    info.querySelector('#il-hp').addEventListener('click', e => { e.currentTarget.textContent = T.hpLabel(cycleHpDisplay()); playHoverClick(); });
    // Pas de _render ici : il referait les boutons, et la manette perdrait celui qu'elle a sous le doigt.
    info.querySelectorAll('.il-step').forEach(b => b.addEventListener('click', () => {
      const s = SENS[b.dataset.k];
      const i = SENS_STEPS.reduce((best, v, j) => Math.abs(v - s.get()) < Math.abs(SENS_STEPS[best] - s.get()) ? j : best, 0);
      s.set(SENS_STEPS[Math.max(0, Math.min(SENS_STEPS.length - 1, i + +b.dataset.d))]);
      info.querySelector(`#il-sens-${b.dataset.k}`).textContent = _fmtSens(s.get());
      playHoverClick();
    }));
  } else {
    const rec = open ? getIslandShooterRecord(id) : null;
    info.innerHTML = open ? `
      <div class="il-row"><span>${_T.rowFormat}</span><b>${M.format}</b></div>
      <div class="il-row"><span>${_T.rowRecord}</span><b>${rec?.pts ? _T.points(fmtNumber(rec.pts)) : '—'}</b></div>
      <div class="il-row"><span>${_T.rowAnalyz}</span><b>${_pct(rec?.analyz)}</b></div>
      <div class="il-row"><span>${_T.rowShot}</span><b>${_pct(rec?.shot)}</b></div>
      <div class="il-row"><span>${_T.rowLoops}</span><b>${rec?.loops ?? (rec?.won ? 1 : '—')}</b></div>` : '';
  }
  _el.querySelector('#il-go').disabled = !open;
}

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
  const next = (i + _count()) % _count();
  if (next === _sel) return;
  _sel = next;
  playHoverClick();
  _render();
}

function _launch() {
  if (!_open(_sel)) return;
  playValidateClick();
  const cb = _onLaunch, id = MISSIONS[_sel];
  closeRadioLobby();
  cb(id);
}

function _onKey(e) {
  if (!_el) return;
  const k = e.code;
  if (k === 'ArrowLeft' || k === 'KeyA')        _select(_sel - 1);
  else if (k === 'ArrowRight' || k === 'KeyD')  _select(_sel + 1);
  else if (k === 'Enter' || k === 'Space')      _launch();
  else if (k === 'Escape' || k === 'Backspace') closeRadioLobby();
  else return;
  e.preventDefault();
  e.stopPropagation();
}

// onLaunch(id) : lance la mission (le clic ou la touche est le geste qui autorise la capture de la souris).
// opts (la porte de la station, le plateau télé) : ids (les missions proposées), isOpen (id → ouverte ?), portrait
// (false : pas de radio ; une fonction () => { g, tick } : un autre portrait, le présentateur du plateau),
// texts (remplacent ceux de la radio : titre, bandeau, bouton…).
export function openRadioLobby(onLaunch, opts = {}) {
  if (_el) return;
  MISSIONS = opts.ids ?? RADIO_IDS; _isOpen = opts.isOpen ?? isMissionOpen;
  const portrait = opts.portrait !== false;
  _portraitFn = typeof opts.portrait === 'function' ? opts.portrait : _radioPortrait;
  _T = opts.texts ? { ...T, ...opts.texts } : T;
  // Présélection : la dernière fréquence ouverte, celle qu'on a probablement envie de jouer.
  _onLaunch = onLaunch; _sel = Math.max(0, MISSIONS.findLastIndex(id => _isOpen(id))); _controls = false;
  _injectStyle();
  _el = document.createElement('div');
  _el.id = 'radio-lobby';
  Object.assign(_el.style, {
    position: 'fixed', inset: '0', zIndex: '8000', overflow: 'hidden',
    backdropFilter: 'blur(6px)',
    fontFamily: "'Helvetica Neue', sans-serif", fontWeight: '300', color: CREAM,
  });
  const tiles = Array.from({ length: _count() }, (_, i) => _open(i)
    ? `<button class="il-tile" data-i="${i}"><span style="font-size:20px;letter-spacing:.02em;margin-top:14%;color:${CREAM}">
         ${_freq(MISSIONS[i])}</span><svg viewBox="0 0 100 20" style="width:80%;overflow:hidden">${_waveSvg(_theme(i).acc, 5)}</svg>
         <span>${_T.missions[MISSIONS[i]].name}</span></button>`
    : `<button class="il-tile locked" data-i="${i}"><svg viewBox="0 0 100 20" style="width:70%;margin:auto">
         <path d="M0 10H100" stroke="currentColor" stroke-dasharray="2 4"/></svg></button>`).join('');
  // Le fond (th.bg) est celui de _el ; la spirale se pose dessus, le contenu défile par-dessus elle.
  _el.innerHTML = `
    <canvas id="il-vortex" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"></canvas>
    <div style="position:relative;height:100%;overflow:auto">
    <div style="max-width:1180px;margin:0 auto;padding:6vh 40px 4vh;display:grid;grid-template-columns:1fr 340px;gap:34px">
      <div style="min-width:0">
        <div style="font-size:12px;letter-spacing:.3em;color:${DIM}">${_T.lobbyKicker}</div>
        <div style="font-size:30px;letter-spacing:.04em;margin-top:8px">${_T.lobbyTitle}</div>
        ${_count() > 1 ? `<div style="display:flex;gap:10px;margin:26px 0 22px;max-width:680px">${tiles}</div>` : '<div style="height:24px"></div>'}
        <div id="il-stage" style="position:relative;height:42vh;min-height:260px;border:1px solid rgba(255,244,230,.22);
             border-radius:22px;background:rgba(20,10,40,.25);overflow:hidden"></div>
        <div style="margin-top:14px;overflow:hidden;white-space:nowrap;border-radius:999px;padding:9px 0;
             border:1px solid color-mix(in srgb, var(--il-acc) 55%, transparent);background:color-mix(in srgb, var(--il-acc) 14%, transparent);
             font-size:13px;letter-spacing:.24em;text-transform:uppercase;color:${CREAM}">
          <div id="il-ticker" style="display:inline-block;animation:il-ticker 32s linear infinite"></div>
        </div>
      </div>
      <div>
        ${portrait ? `<div style="position:relative;width:260px;height:260px;margin:4px auto 0">
          <div style="position:absolute;inset:18px;border-radius:50%;border:1px solid rgba(255,244,230,.25);
               background:radial-gradient(circle,color-mix(in srgb, var(--il-acc) 35%, transparent),transparent 70%)"></div>
          <canvas id="il-portrait" style="position:absolute;inset:0;width:260px;height:260px"></canvas>
        </div>` : ''}
        <div id="il-say" style="min-height:64px;font-size:14px;line-height:1.6;margin:${portrait ? 6 : 74}px 0 18px;padding:14px 16px;
             border-radius:14px;background:rgba(255,255,255,.08);font-style:italic"></div>
        <div id="il-info" style="color:${DIM}"></div>
        <div style="display:flex;flex-direction:column;gap:9px;margin-top:22px">
          <button id="il-go"       class="il-btn il-nav go">${_T.btnLaunch}</button>
          <button id="il-controls" class="il-btn il-nav">${_T.btnControls}</button>
          <button id="il-collection" class="il-btn il-nav">${CAPSULES.lobbyBtn}</button>
          <button id="il-back"     class="il-btn il-nav" style="opacity:.6">${_T.btnBack}</button>
        </div>
        <div style="margin-top:16px;font-size:10px;letter-spacing:.15em;color:rgba(255,244,230,.4);text-align:center">${_T.lobbyHelp}</div>
      </div>
    </div>
    </div>`;
  document.body.appendChild(_el);

  // Une tuile déjà sélectionnée se lance au second clic.
  _el.querySelectorAll('.il-tile').forEach(t => t.addEventListener('click', () => {
    const i = +t.dataset.i;
    if (i === _sel) _launch(); else _select(i);
  }));
  _el.querySelector('#il-go').addEventListener('click', _launch);
  _el.querySelector('#il-back').addEventListener('click', closeRadioLobby);
  _el.querySelector('#il-controls').addEventListener('click', () => { _controls = !_controls; _render(); });
  // Collection : l'écran de la machine à capsules, qui ramène au lobby en se fermant.
  _el.querySelector('#il-collection').addEventListener('click', () => { closeRadioLobby(); openCapsules(() => openRadioLobby(onLaunch, opts)); });
  window.addEventListener('keydown', _onKey, true);
  setPlayerFrozen(true);
  if (portrait) _stopPortrait = _startPortrait(_el.querySelector('#il-portrait'));
  if (!isLite()) _vortex = { hole: 0, dpr: 1 };
  _render();
  if (_vortex) _stopVortex = startIntroVortex(_el.querySelector('#il-vortex'), { value: 0.45 }, _vortex);
}

export function closeRadioLobby() {
  if (!_el) return;
  window.removeEventListener('keydown', _onKey, true);
  _stopPortrait?.(); _stopPortrait = null;
  if (_stopVortex) {
    _stopVortex(); _stopVortex = null;
    // Un contexte WebGL de plus à chaque ouverture : on rend celui-ci tout de suite (comme le portrait).
    _el.querySelector('#il-vortex').getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  _vortex = null;
  _el.remove(); _el = null;
  setPlayerFrozen(false);
}
