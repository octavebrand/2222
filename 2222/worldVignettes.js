// Vignettes des lieux pour la fiche de la carte du voyage (worldMap.js), choisies sur la planche du 25/12 :
// même style que les cartes des lobbies (raceLobby.js, islandShooter/lobby.js) — silhouettes, lumière, un peu de
// mouvement. viewBox 200 × 125. Une à la fois à l'écran : les ids des dégradés (wm-…) ne se croisent pas.
import { TRAVEL } from './dialogues.js';

const S = TRAVEL.signs;
const _svg = (body, defs = '') => `<svg viewBox="0 0 200 125" preserveAspectRatio="xMidYMid slice"
  style="position:absolute;inset:0;width:100%;height:100%">
  <defs>
    <filter id="wm-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.1" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="wm-soft" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.6"/></filter>
    <radialGradient id="wm-vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
    <linearGradient id="wm-foot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05030C" stop-opacity="0"/><stop offset="1" stop-color="#05030C" stop-opacity=".7"/></linearGradient>
    ${defs}
  </defs>
  ${body}
  <rect y="88" width="200" height="37" fill="url(#wm-foot)"/>
  <rect width="200" height="125" fill="url(#wm-vig)"/>
</svg>`;
const _grad = (id, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${
  stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const _rnd = i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const _a = (anim, origin = 'center') => `style="transform-box:fill-box;transform-origin:${origin};animation:${anim}"`;
const _f = v => v.toFixed(1);
const _stars = (n, h, seed = 0) => Array.from({ length: n }, (_, i) =>
  `<circle cx="${_f(_rnd(i + seed) * 200)}" cy="${_f(_rnd(i + seed + 90) * h)}" r="${(0.25 + _rnd(i + seed + 40) * 0.5).toFixed(2)}" fill="#fff"
    ${i % 3 ? '' : _a(`wm-twinkle ${(1.5 + _rnd(i) * 3).toFixed(1)}s ease-in-out ${-_rnd(i + 3) * 3}s infinite`)}/>`).join('');
// Arbre rond de la forêt : un tronc, trois boules.
const _tree = (x, y, s, c, d = 0) => `<g transform="translate(${x} ${y}) scale(${s})"><g ${_a(`wm-sway ${5 + d}s ease-in-out ${-d}s infinite alternate`, '50% 100%')}>
  <rect x="-1.2" y="-14" width="2.4" height="14" fill="#2A1A22"/>
  <circle cx="0" cy="-20" r="8" fill="${c}"/><circle cx="-6" cy="-15" r="5.5" fill="${c}"/><circle cx="6" cy="-16" r="6" fill="${c}"/></g></g>`;
const _palm = (x, y, h, lean, c = '#1F5A40') => {
  const tx = x + lean, ty = y - h;
  return `<path d="M${x} ${y} Q${x + lean * 0.2} ${y - h * 0.6} ${tx} ${ty}" stroke="#3A2630" stroke-width="1.6" fill="none"/>
    <g ${_a('wm-sway 4s ease-in-out infinite alternate', '50% 50%')}>${[[-10, 3], [-7, -3], [0, -6], [7, -3], [10, 3]].map(([dx, dy]) =>
      `<path d="M${tx} ${ty} q${dx * 0.5} ${dy - 3} ${dx} ${dy}" stroke="${c}" stroke-width="1.5" fill="none"/>`).join('')}</g>`;
};

// Forêt : le couchant, les arbres ronds, le temple aux colonnes, les fleurs et les lucioles.
function forest() {
  const flowers = Array.from({ length: 26 }, (_, i) =>
    `<circle cx="${_f(_rnd(i + 5) * 200)}" cy="${_f(96 + _rnd(i + 25) * 26)}" r="${(0.8 + _rnd(i + 45) * 1).toFixed(2)}"
      fill="${['#FF6FA8', '#FFD23F', '#FF9A4A', '#FFFFFF'][i % 4]}"/>`).join('');
  const flies = Array.from({ length: 14 }, (_, i) =>
    `<circle cx="${_f(10 + _rnd(i) * 180)}" cy="${_f(60 + _rnd(i + 20) * 50)}" r=".7" fill="#FFF3A0" filter="url(#wm-glow)"
      ${_a(`wm-rise ${(4 + _rnd(i) * 4).toFixed(1)}s linear ${-_rnd(i + 9) * 8}s infinite`)}/>`).join('');
  const cols = [0, 1, 2, 3, 4].map(k => `<rect x="${108 + k * 9}" y="58" width="3.4" height="30" fill="#F2E2C4"/>`).join('');
  return _svg(`
    <rect width="200" height="125" fill="url(#wm-fsky)"/>
    <circle cx="70" cy="62" r="17" fill="#FFD9A0" opacity=".9" filter="url(#wm-glow)"/>
    <path d="M0 74 Q40 62 80 72 T160 66 T200 70 V125 H0Z" fill="#4A2E58"/>
    <path d="M104 58 L127 48 L150 58Z" fill="#F2E2C4"/><rect x="104" y="57" width="46" height="2.4" fill="#E2CDA8"/>
    ${cols}<rect x="102" y="87" width="50" height="3" fill="#E2CDA8"/>
    <rect x="84" y="66" width="7" height="22" rx="1" fill="#2A1A30"/><rect x="85.2" y="67.2" width="4.6" height="19.6" fill="url(#wm-mirror)" ${_a('wm-twinkle 4s ease-in-out infinite')}/>
    <path d="M0 92 Q50 80 100 90 T200 86 V125 H0Z" fill="#2E5A34"/>
    ${_tree(22, 92, 1.6, '#3E8A44', 0)}${_tree(48, 90, 1.1, '#4A9B4E', 1)}${_tree(178, 92, 1.7, '#3E8A44', .5)}${_tree(160, 90, 1, '#4A9B4E', 1.5)}
    <path d="M0 108 Q60 98 120 106 T200 104 V125 H0Z" fill="#1F4426"/>
    ${flowers}${flies}`,
    _grad('wm-fsky', [[0, '#2A1650'], [0.55, '#9A4A86'], [0.72, '#FFB27A']]) +
    _grad('wm-mirror', [[0, '#CFF6FF'], [1, '#6A8AFF']]));
}

// Océan : sous la surface, rais de lumière, méduses violettes, arches englouties et l'épave.
function ocean() {
  const rays = [16, 62, 108, 150].map((x, i) => `<polygon points="${x},0 ${x + 10},0 ${x + 36},125 ${x + 16},125" fill="#B8C8FF"
    opacity=".08" ${_a(`wm-beam ${4 + i}s ease-in-out ${i * 0.7}s infinite`)}/>`).join('');
  const jelly = (x, y, s, d, c) => `<g transform="translate(${x} ${y}) scale(${s})"><g ${_a(`wm-bob 4s ease-in-out ${d}s infinite`)}>
    <path d="M-6 0 Q-6 -8 0 -8 Q6 -8 6 0 Q3 1.6 0 0 Q-3 1.6 -6 0Z" fill="${c}" opacity=".85" filter="url(#wm-glow)"/>
    <path d="${[-4, -2, 0, 2, 4].map(k => `M${k} .5 q1.5 4 0 8 q-1.5 4 0 8`).join('')}" stroke="${c}" stroke-width=".5" fill="none" opacity=".6"/></g></g>`;
  const motes = Array.from({ length: 18 }, (_, i) =>
    `<circle cx="${_f(8 + _rnd(i + 3) * 184)}" cy="${_f(20 + _rnd(i + 30) * 80)}" r="${(0.5 + _rnd(i + 60) * 0.8).toFixed(2)}" fill="#C8B8FF"
      filter="url(#wm-glow)" ${_a(`wm-twinkle ${(2 + _rnd(i) * 3).toFixed(1)}s ease-in-out ${-_rnd(i + 7) * 4}s infinite`)}/>`).join('');
  const weed = [10, 20, 166, 182, 194].map((x, i) => `<path d="M${x} 125 q-3 -7 0 -14 q3 -7 0 -14 q-3 -6 0 -11" stroke="#1A1A5A"
    stroke-width="1.8" fill="none" ${_a(`wm-sway ${3 + i * 0.4}s ease-in-out infinite alternate`, '50% 100%')}/>`).join('');
  return _svg(`
    <rect width="200" height="125" fill="url(#wm-osky)"/>
    ${rays}
    <path d="M26 104 V78 Q38 62 50 78 V104 h-3.5 V80 Q38 69 29.5 80 V104Z M140 102 V70 Q154 52 168 70 V102 h-4 V72 Q154 60 144 72 V102Z" fill="#14125A" opacity=".85"/>
    <g opacity=".9"><path d="M74 100 L84 90 H126 L120 100Z" fill="#100A3A"/><rect x="98" y="66" width="2" height="25" fill="#100A3A" transform="rotate(12 99 90)"/>
      <path d="M100 70 L114 84" stroke="#100A3A" stroke-width=".8"/></g>
    ${motes}
    ${jelly(60, 40, 1.6, 0, '#C77BFF')}${jelly(118, 26, 1.1, 1.3, '#E08CFF')}${jelly(166, 48, 1.3, 2.1, '#A86BFF')}${jelly(30, 58, .8, .6, '#E08CFF')}
    <path d="M0 104 Q30 96 60 104 T120 100 T200 104 V125 H0Z" fill="#0A0830"/>
    ${weed}`,
    _grad('wm-osky', [[0, '#4A3AE0'], [0.55, '#24189A'], [1, '#0C0840']]));
}

// Montagne : Pluie infinie. La station météo se dresse dans la vallée, son nuage noué au sommet verse
// la pluie sur tout le paysage ; des éclairs dans le nuage, la brume entre les crêtes, les moutons fluo
// sur l'alpage, les oiseaux de couleur, le phare de la tour qui balaie.
function mountains() {
  const rain = Array.from({ length: 60 }, (_, i) =>
    `<line x1="${_f(_rnd(i) * 220)}" y1="${_f(_rnd(i + 70) * 125)}" x2="${_f(_rnd(i) * 220 - 2)}" y2="${_f(_rnd(i + 70) * 125 + 7)}" stroke="#DDEBF0"
      stroke-width="${i % 3 ? .3 : .5}" opacity="${i % 3 ? .4 : .6}" style="animation:wm-rain ${(0.6 + _rnd(i + 4) * 0.4).toFixed(2)}s linear ${-_rnd(i + 9)}s infinite"/>`).join('');
  const sheep = [[34, 100, '#FF7AD0'], [46, 103, '#7AFFB0'], [57, 99, '#FFE07A'], [150, 104, '#7AD8FF'], [163, 101, '#FF7AD0']].map(([x, y, c], i) =>
    `<g ${_a(`wm-bob ${2.4 + i * .3}s ease-in-out ${i * .5}s infinite`)}>
      <circle cx="${x - 1.6}" cy="${y}" r="2.2" fill="${c}" filter="url(#wm-glow)"/><circle cx="${x + 1.6}" cy="${y - .4}" r="2.4" fill="${c}" filter="url(#wm-glow)"/>
      <circle cx="${x + 4.2}" cy="${y - .8}" r="1.3" fill="#2A2030"/><path d="M${x - 2} ${y + 2} v2 M${x + 2} ${y + 2} v2" stroke="#2A2030" stroke-width=".7"/></g>`).join('');
  const birds = [[44, 40, '#7AFFB0', 0], [56, 34, '#FF7AD0', .8], [150, 46, '#FFE07A', 1.6], [162, 40, '#7AD8FF', 2.2]].map(([x, y, c, d]) =>
    `<path d="M${x - 3} ${y} q1.5 -1.8 3 0 q1.5 -1.8 3 0" stroke="${c}" stroke-width=".9" fill="none" ${_a(`wm-bob 2.6s ease-in-out ${d}s infinite`)}/>`).join('');
  const puff = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
  return _svg(`
    <rect width="200" height="125" fill="url(#wm-m2sky)"/>
    <path d="M0 62 L22 40 L40 52 L62 26 L84 46 L100 34 L118 50 L140 24 L164 44 L184 30 L200 40 V125 H0Z" fill="#4A6478"/>
    <path d="M57 31 L62 26 L67 31 L64.5 30 L62 32 L59.5 30Z M134 30 L140 24 L146 30 L143 29 L140 31 L137 29Z" fill="#E6EEF2"/>
    <ellipse cx="60" cy="58" rx="46" ry="4" fill="#C8D8E0" opacity=".45" filter="url(#wm-soft)" ${_a('wm-drift 10s ease-in-out infinite alternate')}/>
    <path d="M0 80 L30 58 L56 70 L84 52 L100 60 L124 50 L150 66 L178 54 L200 62 V125 H0Z" fill="#2E5A4A"/>
    <polygon points="100,22 160,60 160,70" fill="#FFF3C8" opacity=".1" ${_a('wm-sway 4s ease-in-out infinite alternate', '0 0')}/>
    <rect x="96" y="24" width="8" height="66" fill="#B8C8D4"/><rect x="96" y="24" width="3" height="66" fill="#D8E4EC"/>
    <rect x="93" y="86" width="14" height="5" fill="#8A9AA8"/><rect x="98.5" y="80" width="3" height="6" rx="1.5" fill="#2A3440"/>
    ${[40, 56, 72].map(y => `<rect x="97" y="${y}" width="6" height="1" fill="#8A9AA8"/>`).join('')}
    <circle cx="100" cy="22" r="1.6" fill="#FFF3C8" filter="url(#wm-glow)"/>
    <g ${_a('wm-drift 8s ease-in-out infinite alternate')}>
      ${puff(84, 16, 9, '#5A6478')}${puff(98, 10, 12, '#6A7488')}${puff(114, 13, 10, '#5A6478')}${puff(126, 18, 7, '#4E586C')}${puff(72, 20, 6, '#4E586C')}
      ${puff(96, 18, 9, '#7A849A')}${puff(108, 19, 8, '#6A7488')}
      <path d="M100 12 l-3 6 h3 l-2 6" stroke="#FFF7C8" stroke-width=".9" fill="none" filter="url(#wm-glow)" style="animation:wm-flash 5s steps(1) infinite"/>
      <path d="M116 14 l2 5 h-3 l2 5" stroke="#FFF7C8" stroke-width=".8" fill="none" filter="url(#wm-glow)" style="animation:wm-flash 5s steps(1) 2.3s infinite"/>
    </g>
    ${birds}
    <ellipse cx="140" cy="84" rx="54" ry="5" fill="#DDE6E2" opacity=".4" filter="url(#wm-soft)" ${_a('wm-drift 12s ease-in-out infinite alternate-reverse')}/>
    <path d="M0 98 Q50 86 100 96 T200 92 V125 H0Z" fill="#3A7A50"/>
    <path d="M0 112 Q60 102 120 110 T200 108 V125 H0Z" fill="#245638"/>
    ${sheep}
    ${rain}`,
    _grad('wm-m2sky', [[0, '#2A3450'], [0.5, '#5A6E88'], [1, '#9AB0B8']]));
}

// Planétarium : la séance. Le dôme devient écran et passe la pub HORIZONS (soleil rayé, mer
// quadrillée) ; devant, le projecteur (l'Entité, icosaèdre filaire) et la maquette en silhouette.
function space() {
  let grid = '';
  for (let k = 1; k <= 6; k++) grid += `M20 ${_f(70 + k * k * .7)}H180`;
  for (let k = -8; k <= 8; k++) grid += `M${100 + k * 4} 70L${100 + k * 16} 96`;
  const ico = `<g transform="translate(100 98)"><g ${_a('wm-spin 9s linear infinite')}>
    <path d="M0 -9 L8 -3 L5 7 L-5 7 L-8 -3Z M0 -9 L0 0 M8 -3 L0 0 M5 7 L0 0 M-5 7 L0 0 M-8 -3 L0 0" fill="none" stroke="#5AD8FF" stroke-width=".7" filter="url(#wm-glow)"/></g></g>`;
  return _svg(`
    <rect width="200" height="125" fill="#07061A"/>
    <path d="M6 106 Q6 10 100 10 Q194 10 194 106Z" fill="url(#wm-hsky)"/>
    <g clip-path="url(#wm-dome)">
      <circle cx="100" cy="58" r="22" fill="url(#wm-hsun)"/>
      ${[50, 56, 61, 65, 68].map((y, i) => `<rect x="70" y="${y}" width="60" height="${1 + i * .5}" fill="#3A1450"/>`).join('')}
      <rect x="0" y="70" width="200" height="40" fill="#1A0A30"/>
      <path d="${grid}" stroke="#FF5FC8" stroke-width=".35" opacity=".6"/>
      <text x="100" y="30" text-anchor="middle" font-size="10" letter-spacing="3" fill="#FFF0C8" font-family="'Press Start 2P', monospace" filter="url(#wm-glow)"
        ${_a('wm-twinkle 6s ease-in-out infinite')}>${S.horizons}</text>
      <rect width="200" height="125" fill="url(#wm-scan)" opacity=".25"/>
    </g>
    <path d="M6 106 Q6 10 100 10 Q194 10 194 106" fill="none" stroke="#2A2050" stroke-width="3"/>
    <polygon points="100,96 40,24 160,24" fill="#BFEFFF" opacity=".06" ${_a('wm-beam 5s ease-in-out infinite')}/>
    <rect x="0" y="104" width="200" height="21" fill="#0C0A22"/>
    ${[18, 46, 154, 182].map(x => `<rect x="${x - 3}" y="62" width="6" height="44" fill="#14102E"/>`).join('')}
    ${[[34, 100, 6, '#BB5522'], [64, 104, 4, '#44AA66'], [140, 102, 5, '#AA66FF'], [168, 99, 7, '#4466BB']].map(([x, y, r, c], i) =>
      `<g ${_a(`wm-bob ${3 + i * .4}s ease-in-out ${i * .5}s infinite`)}><circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity=".85"/></g>`).join('')}
    ${ico}`,
    _grad('wm-hsky', [[0, '#2A0A4A'], [0.55, '#C83A8A'], [0.78, '#FFB27A']]) +
    `<radialGradient id="wm-hsun"><stop offset="0" stop-color="#FFF3B0"/><stop offset=".6" stop-color="#FFC24A"/><stop offset="1" stop-color="#FF5FA0"/></radialGradient>
     <clipPath id="wm-dome"><path d="M6 106 Q6 10 100 10 Q194 10 194 106Z"/></clipPath>
     <pattern id="wm-scan" width="4" height="2" patternUnits="userSpaceOnUse"><rect width="4" height="1" fill="#000"/></pattern>`);
}

// Île : le couchant sur le lagon, le volcan, les cocotiers, la radio qui émet.
function island() {
  let sea = '';
  for (let k = 0; k < 4; k++) {
    let d = '';
    for (let x = 0; x <= 240; x += 2) d += `${x ? 'L' : 'M'}${x} ${(Math.sin(x / 20 * Math.PI * 2) * 0.8).toFixed(2)}`;
    sea += `<g transform="translate(0 ${84 + k * 8})" opacity="${.7 - k * .14}"><path d="${d}" fill="none" stroke="#9FFFF0" stroke-width=".6"
      style="animation:wm-wave ${2 + k * .5}s linear infinite"/></g>`;
  }
  return _svg(`
    <rect width="200" height="125" fill="url(#wm-isky)"/>
    <circle cx="140" cy="66" r="20" fill="url(#wm-isun)"/>
    <path d="M60 78 L84 50 L90 48 L96 50 L120 78Z" fill="#3A2448"/>
    <path d="M88 49 q-3 -8 2 -14 q4 -6 1 -12" stroke="#C8B8D0" stroke-width="2" fill="none" opacity=".35" filter="url(#wm-soft)" ${_a('wm-drift 7s ease-in-out infinite alternate')}/>
    <rect y="78" width="200" height="47" fill="url(#wm-isea)"/>
    ${sea}
    <path d="M0 82 Q30 70 70 78 L84 84 H0Z" fill="#F2DCA0"/>
    ${_palm(18, 80, 26, 6)}${_palm(40, 82, 20, -4)}
    <rect x="58" y="74" width="3" height="6" fill="#3A2630"/><circle cx="59.5" cy="73" r="1.3" fill="#22DDBB"/>
    ${[0, .8, 1.6].map(d => `<circle cx="59.5" cy="73" r="2" fill="none" stroke="#22DDBB" stroke-width=".5" style="animation:wm-ping 2.4s ease-out ${d}s infinite;transform-box:fill-box;transform-origin:center"/>`).join('')}
    <path d="M150 104 q6 -5 12 0 q-6 3 -12 0z" fill="#0E4A5A" ${_a('wm-drift 6s ease-in-out infinite alternate')}/>`,
    _grad('wm-isky', [[0, '#3A2A6A'], [0.5, '#C86A8A'], [1, '#FFC88A']]) + _grad('wm-isea', [[0, '#2FC8C0'], [1, '#0A4A6A']]) +
    `<radialGradient id="wm-isun"><stop offset="0" stop-color="#FFF0C0"/><stop offset=".6" stop-color="#FFB27A"/><stop offset="1" stop-color="#FF8A7A" stop-opacity="0"/></radialGradient>`);
}

// Désert : soleil blanc, dunes, l'oasis et ses acacias, la tour au loin, le vent.
function desert() {
  const wind = Array.from({ length: 14 }, (_, i) => {
    const y = 60 + _rnd(i + 5) * 55, x = 90 + _rnd(i + 15) * 20;
    return `<line x1="${_f(x)}" y1="${_f(y)}" x2="${_f(x + 10 + _rnd(i) * 10)}" y2="${_f(y)}" stroke="#FFF1D0" stroke-width=".5" opacity=".55"
      style="animation:wm-wind ${(1.6 + _rnd(i + 2) * 1.4).toFixed(1)}s linear ${-_rnd(i + 8) * 3}s infinite"/>`;
  }).join('');
  const acacia = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0 Q1 -10 -2 -20 M0 -10 Q4 -14 8 -18" stroke="#3A2418" stroke-width="1.3" fill="none"/>
    <ellipse cx="-2" cy="-21" rx="11" ry="2.6" fill="#2E6A3A"/><ellipse cx="8" cy="-19" rx="7" ry="2" fill="#2E6A3A"/></g>`;
  return _svg(`
    <rect width="200" height="125" fill="url(#wm-dsky)"/>
    <circle cx="48" cy="36" r="13" fill="#FFF6DA" filter="url(#wm-glow)"/>
    <rect x="150" y="34" width="5" height="40" fill="#D8E6F2" opacity=".75"/><path d="M149 34 h7 l-1.5 -6 h-4z" fill="#D8E6F2" opacity=".75"/>
    <circle cx="152.5" cy="27" r="1.2" fill="#FFF" filter="url(#wm-glow)" ${_a('wm-twinkle 2s steps(1) infinite')}/>
    <path d="M0 76 Q40 64 80 72 T160 68 T240 74 V125 H0Z" fill="#E8A05A"/>
    <ellipse cx="100" cy="94" rx="30" ry="6" fill="#E8D8A0"/><ellipse cx="100" cy="94" rx="24" ry="4.4" fill="#3FB8C8"/>
    <ellipse cx="96" cy="93" rx="10" ry="1" fill="#BFF4FF" opacity=".6" ${_a('wm-twinkle 3s ease-in-out infinite')}/>
    ${acacia(80, 92, 1.3)}${acacia(122, 90, 1)}
    <path d="M30 92 v-10 M30 86 h-4 v-4 M30 84 h4 v-5" stroke="#2E6A3A" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M0 102 Q60 90 120 100 T240 98 V125 H0Z" fill="#C97A40"/>
    <path d="M0 114 Q50 104 100 112 T200 110 V125 H0Z" fill="#9A5230"/>
    ${wind}`,
    _grad('wm-dsky', [[0, '#3A7AD8'], [0.55, '#9AC8F0'], [0.7, '#FFE6B0']]));
}

// Ville : la nuit, les tours orange, les néons, les cerisiers, la porte du restaurant.
function city() {
  let towers = '';
  for (let x = -4, i = 0; x < 204; i++) {
    const w = 12 + _rnd(i) * 16, h = 40 + _rnd(i + 20) * 50 * (0.5 + Math.abs(x + w / 2 - 100) / 140);
    towers += `<rect x="${_f(x)}" y="${_f(92 - h)}" width="${_f(w)}" height="${_f(h)}" fill="${i % 2 ? '#B85A2A' : '#9A4A24'}"/>`;
    x += w - 1;
  }
  const neon = (x, y, txt, c, d) => `<text x="${x}" y="${y}" font-size="9" fill="${c}" filter="url(#wm-glow)" font-family="sans-serif" writing-mode="tb"
    ${_a(`wm-twinkle ${2 + d}s steps(2) ${d}s infinite`)}>${txt}</text>`;
  const blossom = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-.8" y="-6" width="1.6" height="10" fill="#2A1A22"/>
    <circle cx="0" cy="-10" r="6" fill="#FFB8D8"/><circle cx="-5" cy="-7" r="4" fill="#FFC8E0"/><circle cx="5" cy="-8" r="4.5" fill="#FFA8D0"/></g>`;
  const petals = Array.from({ length: 12 }, (_, i) =>
    `<ellipse cx="${_f(20 + _rnd(i + 4) * 160)}" cy="${_f(40 + _rnd(i + 14) * 30)}" rx="1" ry=".6" fill="#FFC8E0"
      style="animation:wm-rain ${(3 + _rnd(i) * 2).toFixed(1)}s linear ${-_rnd(i + 6) * 4}s infinite"/>`).join('');
  return _svg(`
    <rect width="200" height="125" fill="url(#wm-csky)"/>
    ${towers}
    ${neon(30, 30, S.neon[0], '#FF5FD0', 0)}${neon(168, 26, S.neon[1], '#FF5FD0', 1.1)}${neon(150, 40, S.neon[2], '#3FF0FF', .6)}
    <rect x="76" y="66" width="48" height="26" fill="#140A10"/><path d="M70 66 h60 l-4 -5 h-52z" fill="#FFB347"/>
    <rect x="96" y="76" width="8" height="16" fill="#FFC86A" filter="url(#wm-glow)" ${_a('wm-twinkle 5s ease-in-out infinite')}/>
    <text x="100" y="73" font-size="6" fill="#FFC86A" text-anchor="middle" font-family="sans-serif">${S.sushi}</text>
    ${blossom(40, 94, 1.5)}${blossom(160, 94, 1.3)}${blossom(176, 96, .9)}
    <rect y="92" width="200" height="33" fill="#120610"/>
    <path d="M100 92 V125 M100 104 L20 125 M100 104 L180 125 M0 106 H200" stroke="#8A3AFF" stroke-width=".8" filter="url(#wm-glow)" opacity=".8"/>
    ${petals}`,
    _grad('wm-csky', [[0, '#1A0A1A'], [0.6, '#5A2418'], [1, '#C8642A']]));
}

// Antenne : le signal. La parabole en contre-plongée, l'onde qui monte par paquets vers
// une géante à anneaux, la plaza en bas avec ses poteaux.
function antenna() {
  const pulses = [0, 1, 2, 3].map(d => `<rect x="-1.2" y="0" width="2.4" height="7" rx="1.2" fill="#AAEEFF" filter="url(#wm-glow)"
    style="animation:wm-up 2.4s linear ${d * .6}s infinite"/>`).join('');
  return _svg(`
    <rect width="200" height="125" fill="url(#wm-a1sky)"/>
    ${_stars(70, 110, 13)}
    <circle cx="150" cy="30" r="24" fill="url(#wm-a1pl)"/>
    <ellipse cx="150" cy="30" rx="44" ry="9" fill="none" stroke="#C88AFF" stroke-width="3" opacity=".7" transform="rotate(-14 150 30)"/>
    <path d="M150 30 m-24 0 a24 24 0 0 0 48 0" fill="url(#wm-a1pl)"/>
    <g transform="translate(86 74) rotate(-28)">
      <polygon points="-3,0 3,0 1.2,-70 -1.2,-70" fill="#AAEEFF" opacity=".08"/>
      <g transform="translate(0 -12)">${pulses}</g>
    </g>
    <path d="M60 120 L80 84 L92 84 L112 120Z" fill="#1A2048"/>
    <g transform="translate(86 80) rotate(-28)">
      <path d="M-26 0 Q0 30 26 0 Q0 9 -26 0Z" fill="#8AA0D8"/><path d="M-26 0 Q0 9 26 0" stroke="#DCEBFF" stroke-width="1" fill="none"/>
      <path d="M0 6 V-14" stroke="#DCEBFF" stroke-width="1"/><circle cx="0" cy="-15" r="1.8" fill="#FFF" filter="url(#wm-glow)"/>
    </g>
    <path d="M0 114 Q100 102 200 114 V125 H0Z" fill="#0C1238"/>
    ${[14, 40, 160, 186].map((x, i) => `<rect x="${x - 1}" y="${100 + (i % 2) * 4}" width="2" height="14" fill="#2A3470"/>
      <circle cx="${x}" cy="${99 + (i % 2) * 4}" r="1.4" fill="#5AD8FF" filter="url(#wm-glow)" ${_a(`wm-twinkle 2s ease-in-out ${i * .4}s infinite`)}/>`).join('')}`,
    _grad('wm-a1sky', [[0, '#020210'], [1, '#141A4A']]) +
    `<radialGradient id="wm-a1pl" cx=".35" cy=".35"><stop offset="0" stop-color="#8A9AFF"/><stop offset="1" stop-color="#2A2A8A"/></radialGradient>`);
}

// Plateau : la Prime Arena devant le décor exotique en carton. La toile peinte (volcan, soleil rayé, lagon)
// au fond, les palmiers en carton sur leurs tasseaux, l'enseigne et les projecteurs du grill, l'estrade et sa
// table, la caméra au voyant rouge au premier plan, le public de droïdes.
function plateau() {
  const palm = (x, s, flip) => `<g transform="translate(${x} 80) scale(${flip ? -s : s} ${s})"><g ${_a('wm-sway 6s ease-in-out infinite alternate', '50% 100%')}>
    <path d="M-1.5 0 L-1 -30 L1 -30 L1.5 0Z" fill="#C8884A"/>
    ${[[-14, 4], [-9, -6], [0, -10], [9, -6], [14, 4]].map(([dx, dy]) => `<path d="M0 -30 q${dx * .5} ${dy - 4} ${dx} ${dy} q${-dx * .3} -2 ${-dx} ${-dy}" fill="#3AAA5A"/>`).join('')}</g>
    <path d="M1.5 -2 L8 0 M1 -14 L8 0" stroke="#8A6A4A" stroke-width=".8"/></g>`;
  const spots = [[30, '#FFB347', 0], [76, '#FF5FA0', .9], [124, '#7AE0FF', .4], [170, '#FFB347', 1.3]].map(([x, c, d]) =>
    `<g ${_a(`wm-sway 3.6s ease-in-out ${d}s infinite alternate`, '50% 0')}><polygon points="${x - 2},10 ${x + 2},10 ${x + 22},84 ${x - 22},84" fill="${c}" opacity=".26" style="mix-blend-mode:screen"/>
      <rect x="${x - 3}" y="6" width="6" height="5" rx="1" fill="#2A2238"/><circle cx="${x}" cy="11" r="1.6" fill="${c}" filter="url(#wm-glow)"/></g>`).join('');
  const crowd = Array.from({ length: 24 }, (_, i) => {
    const x = 2 + i * 8.4, y = 113 - (i % 2) * 5;
    return `<g ${_a(`wm-bob ${(1 + _rnd(i) * .8).toFixed(1)}s ease-in-out ${-_rnd(i) * 2}s infinite`)}><rect x="${_f(x)}" y="${y}" width="6" height="8" rx="2" fill="#1E1630"/>
      <rect x="${_f(x + 1.4)}" y="${y + 2}" width="3.2" height="1.2" rx=".6" fill="${['#7AE0FF', '#FFB347', '#FF5FA0'][i % 3]}"/></g>`;
  }).join('');
  return _svg(`
    <rect width="200" height="125" fill="#140E1E"/>
    <rect x="10" y="14" width="180" height="72" fill="url(#wm-p3bg)"/>
    <circle cx="150" cy="46" r="13" fill="#FFE07A"/>
    ${[42, 47, 52].map((y, i) => `<rect x="136" y="${y}" width="28" height="${1 + i * .5}" fill="#FF8A5A"/>`).join('')}
    <path d="M70 86 L100 52 L108 50 L116 52 L146 86Z" fill="#8A4A6A"/><path d="M100 52 L108 50 L116 52 L112 59 L104 59Z" fill="#E86A4A"/>
    <path d="M10 86 Q60 76 100 84 T190 80 V86Z" fill="#2ABAB0"/>
    ${palm(26, 1.15)}${palm(178, 1.05, true)}
    <path d="M0 4 H200" stroke="#3A3050" stroke-width="2"/>
    ${spots}
    <rect x="52" y="20" width="96" height="14" rx="2" fill="#140C24" stroke="#FFB347" stroke-width="1"/>
    <text x="100" y="30.4" text-anchor="middle" font-size="6.6" letter-spacing="1.4" fill="#FFD27A" font-family="'Press Start 2P', monospace" filter="url(#wm-glow)">${S.prime}</text>
    ${Array.from({ length: 12 }, (_, i) => `<circle cx="${56 + i * 8}" cy="20" r=".9" fill="#FFE07A" ${_a(`wm-twinkle 1s steps(2) ${i % 2 * .5}s infinite`)}/>`).join('')}
    <path d="M38 92 L50 80 H150 L162 92Z" fill="#3A2A5A"/><rect x="38" y="92" width="124" height="6" fill="#2A1E44"/>
    <path d="M38 92 H162" stroke="#FF5FA0" stroke-width=".8" filter="url(#wm-glow)" opacity=".8"/>
    <path d="M66 80 Q100 71 134 80 V83 Q100 75 66 83Z" fill="#E8E0F4"/>
    ${[74, 90, 110, 126].map(x => `<rect x="${x - 3}" y="71" width="6" height="8" rx="1.5" fill="#6A4A9A"/>`).join('')}
    <rect y="99" width="200" height="26" fill="#100A18"/>
    ${crowd}
    <g transform="translate(184 124)">
      <path d="M0 0 L-5 -18 M0 0 L5 -18" stroke="#1A1424" stroke-width="2.4"/>
      <rect x="-14" y="-32" width="22" height="14" rx="2" fill="#1A1424"/><rect x="-24" y="-29" width="11" height="8" rx="1" fill="#241C34"/>
      <circle cx="4" cy="-35" r="1.8" fill="#FF3A3A" filter="url(#wm-glow)" ${_a('wm-twinkle 1.4s steps(1) infinite')}/>
    </g>`,
    _grad('wm-p3bg', [[0, '#FF8AB8'], [0.6, '#FFC88A'], [1, '#FFE0A8']]));
}

// Par slug du lieu (getAudioSlug, ou 'antenna' / 'plateau').
export const VIGNETTES = { forest, ocean, mountains, space, island, desert, city, antenna, plateau };

// Activités de la fiche (« On y fait ») : viewBox 16, trait à la couleur du lieu.
const ICONS = {"explore": "<circle cx=\"8\" cy=\"8\" r=\"6\"/><path d=\"M10.5 5.5 9 9l-3.5 1.5L7 7z\"/>", "sonar": "<path d=\"M2.5 12.5a8 8 0 0 1 11 0M5 10a4.5 4.5 0 0 1 6 0\"/><circle cx=\"8\" cy=\"12.5\" r=\"1\"/>", "stele": "<path d=\"M4.5 14V6.5a3.5 3.5 0 0 1 7 0V14zM3 14h10M6.5 8h3M6.5 10.5h3\"/>", "course": "<path d=\"M4 14.5V2M4 3h8.5l-2 3 2 3H4\"/>", "photo": "<rect x=\"2\" y=\"5\" width=\"12\" height=\"8.5\" rx=\"1.5\"/><circle cx=\"8\" cy=\"9.2\" r=\"2.4\"/><path d=\"M5.5 5l1-2h3l1 2\"/>", "combat": "<circle cx=\"8\" cy=\"8\" r=\"5\"/><path d=\"M8 1v4M8 11v4M1 8h4M11 8h4\"/>", "seance": "<path d=\"M2 12a6 6 0 0 1 12 0zM1 14h14M8 6V3\"/>", "spores": "<circle cx=\"5\" cy=\"6\" r=\"2\"/><circle cx=\"11\" cy=\"5\" r=\"1.5\"/><circle cx=\"9\" cy=\"11\" r=\"2.5\"/>", "terminal": "<rect x=\"2\" y=\"3\" width=\"12\" height=\"9\" rx=\"1\"/><path d=\"M4.5 6l2 1.5-2 1.5M8 9.5h3M6 14h4\"/>", "dock": "<path d=\"M6 12.5V3.5l7-1.5v9\"/><circle cx=\"4.5\" cy=\"12.5\" r=\"1.8\"/><circle cx=\"11.5\" cy=\"11\" r=\"1.8\"/>", "dish": "<path d=\"M2.5 9.5a6 6 0 0 0 7-7zM6 6l5-5M5 14l1.5-3M10 14l-1.5-3M4 14h7\"/>", "waves": "<path d=\"M8 15V9M5.2 6.8a4 4 0 0 1 5.6 0M2.8 4.4a7.4 7.4 0 0 1 10.4 0\"/><circle cx=\"8\" cy=\"9\" r=\"1\"/>", "veillee": "<path d=\"M8 1.5l5.5 2v4.5c0 3.2-2.3 5.4-5.5 6.5C4.8 13.4 2.5 11.2 2.5 8V3.5z\"/>", "capsule": "<path d=\"M4.4 11.6l7.2-7.2a2.3 2.3 0 0 1 3.2 3.2l-7.2 7.2a2.3 2.3 0 0 1-3.2-3.2zM8 8l3.2 3.2\"/>"};
export const actIcon = id => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[id] ?? ''}</svg>`;

export const VIGNETTE_CSS = `
  @keyframes wm-pulse { 50% { transform: scale(1.3); box-shadow: 0 0 34px var(--c), 0 0 8px var(--c); } }
  @keyframes wm-spin { to { transform: rotate(360deg); } }
  @keyframes wm-flash { 0%, 100% { opacity: 0; } 2%, 5% { opacity: 1; } 3% { opacity: .2; } }
  @keyframes wm-up { from { transform: translateY(0); opacity: 0; } 15% { opacity: 1; } to { transform: translateY(-62px); opacity: 0; } }
  @keyframes wm-flow { to { stroke-dashoffset: -60; } }
  @keyframes wm-wave { to { transform: translateX(-20px); } }
  @keyframes wm-twinkle { 50% { opacity: .2; } }
  @keyframes wm-beam { 50% { opacity: .02; } }
  @keyframes wm-bob { 50% { transform: translateY(-3px); } }
  @keyframes wm-spin { to { transform: rotate(360deg); } }
  @keyframes wm-sway { from { transform: rotate(-5deg); } to { transform: rotate(5deg); } }
  @keyframes wm-drift { from { transform: translateX(-8px); } to { transform: translateX(8px); } }
  @keyframes wm-pulse { 50% { transform: scale(1.15); } }
  @keyframes wm-ping { from { transform: scale(1); opacity: .8; } to { transform: scale(4); opacity: 0; } }
  @keyframes wm-rise { from { transform: translate(0, 0); opacity: 0; } 20% { opacity: 1; } to { transform: translate(5px, -40px); opacity: 0; } }
  @keyframes wm-wind { from { transform: translateX(110px); opacity: 0; } 15%, 85% { opacity: 1; } to { transform: translateX(-120px); opacity: 0; } }
  @keyframes wm-rain { from { transform: translate(0, -20px); } to { transform: translate(-8px, 130px); } }
`;
