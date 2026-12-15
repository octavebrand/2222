// Palette du décor par section (liste `decor` du fichier de cues) : couleurs de la
// piste, du ciel, du brouillard, des traits de vitesse et des ennemis à venir.
// Rien n'est ajouté à la scène, on recolore ce qui existe, en fondu sur des temps :
// ça ne coûte rien à l'image. Comme la caméra, ne dépend que du temps du morceau.
//
// Palette : a, b (les deux néons : bords, arches, bandes de lumière), grid (grille de
// la piste, éclats), fog (brouillard et ciel), near, far (portée du brouillard),
// foes (couleurs des groupes d'ennemis lancés pendant la palette ; sinon les leurs),
// dens (finesse de la grille de la piste, 1), bands (vitesse des bandes de lumière, m/s, 70),
// light (lumières propres au circuit, 1 ; la nuit de Forêt les éteint presque ; l'Océan y baisse aussi
// celles du ciel), sky (haut du ciel, à la place du brouillard assombri : l'eau claire
// vue d'en dessous).
// Circuit qui suit le cycle du ciel (Forêt) : fog et grid ne servent pas, c'est l'heure
// du jour qui colore le ciel et le brouillard (sky.js) ; seule la portée vient de la palette,
// et tint / tintK (0 → 1) teintent ce ciel (l'aube du cycle est rouge, celle de Forêt bleue).
// Cue : { bar, beat?, palette?, day?, dur? (temps, 4 ; 0 = coupe), build?, dissolve? }
//   day      — heure du jour (fraction du cycle de sky.js, qui peut dépasser 1 pour enchaîner
//              les jours sans revenir en arrière) ; garde celle d'avant si absente
//   build    — la piste, éteinte jusque-là, s'allume tronçon par tronçon sur ce nombre de temps
//   dissolve — elle s'éteint et disparaît tronçon par tronçon sur ce nombre de temps
//   set      — jeu d'objets géants à partir de ce temps (setpieces.js : SHAPES), null = aucun
import * as THREE from 'three';

export const PALETTES = {
  neon:     { a: 0x22EEFF, b: 0xFF33CC, grid: 0xB399FF, fog: 0x07041A, near: 40, far: 150, bands: 90 },
  abyss:    { a: 0x6A4DFF, b: 0xA02BFF, grid: 0x3A2A99, fog: 0x04020C, near: 25, far: 100, bands: 40 },
  riser:    { a: 0xFF66DD, b: 0xFF2E88, grid: 0xD07BFF, fog: 0x14041A, near: 40, far: 150, dens: 2, bands: 120 },
  blackout: { a: 0x1A1826, b: 0x1A1826, grid: 0x0C0B12, fog: 0x000000, near: 10, far: 70, bands: 0 },
  red:      { a: 0xFF3344, b: 0xFF7A22, grid: 0xFF4D66, fog: 0x1A0306, near: 35, far: 140, dens: 0.5, bands: 60 },
  circuit:  { a: 0x33FFAA, b: 0x22EEFF, grid: 0x33FFAA, fog: 0x02100C, near: 50, far: 170, dens: 1.5, bands: 120 },
  gold:     { a: 0xFFD54D, b: 0xFF9F1C, grid: 0xFFC34D, fog: 0x140C02, near: 40, far: 150, bands: 90, foes: [0xFFE14D, 0xFFB84D, 0xFFF3B0] },
  white:    { a: 0xFFFFFF, b: 0xBFEFFF, grid: 0xD8D8FF, fog: 0x1C1C2E, near: 50, far: 180, dens: 3, bands: 200 },
  bare:     { a: 0x9A94C8, b: 0x6C6699, grid: 0x34304F, fog: 0x050409, near: 30, far: 120, dens: 0.5, bands: 30 },
  fade:     { a: 0x3A3550, b: 0x2A2640, grid: 0x15131F, fog: 0x000000, near: 15, far: 80, bands: 10 },
  // Forêt : a, b = traits de vitesse ; foes = couleurs des boutons.
  aube:      { a: 0xBFD8FF, b: 0xFFB3C8, near: 40, far: 150, light: 0.5,  tint: 0x22306A, tintK: 0.75, foes: [0xFF77BB, 0xAA33FF, 0x22BBEE] },
  matin:     { a: 0xFFF4C8, b: 0xB8FF8A, near: 40, far: 150, light: 1,    foes: [0xFF2277, 0xFF5511, 0xAA33FF, 0x22BBEE] },
  clairiere: { a: 0xFFE27A, b: 0xFFFFFF, near: 55, far: 175, light: 1.2,  foes: [0xFFCC22, 0xFF77BB] },
  soir:      { a: 0xFFB070, b: 0xFF6A88, near: 120, far: 700, light: 0.65, foes: [0xFF5511, 0xEE3333, 0xFF2277] },
  nuit:      { a: 0x8C7CFF, b: 0x4DE0FF, near: 40, far: 150, light: 0.22, foes: [0x22BBEE, 0xAA33FF, 0xFF77BB, 0xB8FF3A] },
  aurore:    { a: 0xFFD27A, b: 0xFF94BE, near: 45, far: 165, light: 1,    foes: [0xFF2277, 0xFF5511, 0xFFCC22] },
  rose:      { a: 0xFFB0D0, b: 0xFF6FA8, near: 40, far: 240, light: 1,    tint: 0xFF8FC0, tintK: 0.55, foes: [0xFF2277, 0xAA33FF, 0xFFCC22] },   // le combat contre la fleur
  brume:     { a: 0xFFFFFF, b: 0xE8F0EC, near: 6,  far: 60,  light: 0.8,  foes: null },
  // Océan : la profondeur en guise de journée. a, b = traits (neige marine) ; foes = couleurs des méduses.
  lanternes:  { a: 0x6A4FB0, b: 0x3A2E70, fog: 0x06071A, sky: 0x373B70, near: 4,  far: 75,  light: 0.05, foes: [0x5FE6FF, 0x8FF4FF, 0x5FE6FF] },   // le noir de l'intro : les méduses violettes sont l'éclairage (oceanRoute.js)
  // (sky bien plus clair que fog : le ciel de sky.js n'encode pas en sRGB, et l'horizon y mêle 40 % de fog ; 0x373B70
  // y rend à l'horizon le 0x06071A du brouillard, sans ligne)
  ruines:     { a: 0x3FE3B6, b: 0x8FF0FF, fog: 0x081428, sky: 0x3A5280, near: 8,  far: 150, light: 0.05 },   // la nef : le sonar et la mousse éclairent (ruins.js)
  porte:      { a: 0x8FF0FF, b: 0xDFFBFF, fog: 0x0C2A44, sky: 0x4F86B0, near: 8,  far: 150, light: 0.1 },   // le break : la lumière de la porte
  lagon:      { a: 0xDFFBFF, b: 0xFFFFFF, fog: 0x2FA7C2, sky: 0x9FEAF2, near: 8,  far: 140, light: 1,    foes: [0xFF8FC8, 0xFF77BB, 0xC8A0FF, 0xFFB070] },
  crepuscule: { a: 0xB48CFF, b: 0x7CFFE0, fog: 0x0A1530, near: 5,  far: 95,  light: 0.2,  foes: [0xB48CFF, 0x5EE6F0, 0xFF8FC8] },
  fosse:      { a: 0x6A8AB0, b: 0x9FB8D8, fog: 0x010408, near: 4,  far: 70,  light: 0.04 },
  lueur:      { a: 0xFF8FC8, b: 0xFFD6E6, fog: 0x10040C, near: 6,  far: 260, light: 0.06 },
  meduse:     { a: 0xFF8FC8, b: 0x7CFFE0, fog: 0x04030C, near: 6,  far: 170, light: 0.05 },   // le noir : elle seule l'éclaire (meduse.js, oceanRoute.js)
  remontee:   { a: 0x7CFFE0, b: 0xFF8FC8, fog: 0x0B2A44, sky: 0x1E5A80, near: 10, far: 150, light: 0.35 },
  clair:      { a: 0xDFFBFF, b: 0xFFFFFF, fog: 0x1E86A8, sky: 0x8FE0F0, near: 14, far: 170, light: 0.85 },
  surface:    { a: 0xFFFFFF, b: 0xFFF4C8, fog: 0x3AA8C4, sky: 0xB8F0F6, near: 14, far: 190, light: 1 },
  // Espace (spaceRoute.js) : a, b = les deux couleurs des ondes ; le ciel en quatre couleurs, de l'horizon au zénith :
  // fog, grid, tint, sky (le sol des ondes = sky assombri). foes = couleurs des navettes.
  hzCrepuscule: { a: 0x8A6CFF, b: 0x3A7BD5, fog: 0xB0587A, grid: 0x5A2A6A, tint: 0x2A1450, sky: 0x0D0820, near: 60, far: 420, foes: [0xFF4FB8, 0x3FE6FF, 0xFFE9A8] },   // l'intro avant la première bouffée d'aigus (m.1-4) : le couchant s'allume à m.5
  hzCouchant: { a: 0xFF4FB8, b: 0x3FE6FF, fog: 0xFFA85C, grid: 0xE2457A, tint: 0x6B1F7A, sky: 0x1B0B3A, near: 60, far: 420, foes: [0xFF4FB8, 0x3FE6FF, 0xFFE9A8] },
  hzWarp:     { a: 0x8A7CFF, b: 0xFF4FB8, fog: 0x2A1050, grid: 0x1A0838, tint: 0x0E0420, sky: 0x05020C, near: 60, far: 420 },
  hzOrbites:  { a: 0xFFC857, b: 0xFF4FB8, fog: 0x2A0F4A, grid: 0x170830, tint: 0x0B0420, sky: 0x04020A, near: 60, far: 420, foes: [0xFFC857, 0xFF4FB8, 0x3FE6FF] },   // l'espace, entre les voisines (orbits.js)
  hzCourant:  { a: 0x3FE6FF, b: 0xFF4FB8, fog: 0x16123E, grid: 0x0C0A2A, tint: 0x060518, sky: 0x020208, near: 60, far: 420, foes: [0x3FE6FF, 0xFF4FB8, 0xFFE9A8] },
  hzSoleil:   { a: 0xFF4FB8, b: 0xFFC857, fog: 0xFF7A4A, grid: 0xD2306A, tint: 0x5A1260, sky: 0x16061F, near: 60, far: 420, foes: [0xFFC857, 0xFF4FB8, 0xFFE9A8] },
  hzLaser:    { a: 0x4BFF7A, b: 0x3FE6FF, fog: 0x2A0F40, grid: 0x14082A, tint: 0x0A0414, sky: 0x05020A, near: 60, far: 420, foes: [0x4BFF7A, 0x3FE6FF, 0xFF4FB8] },
  hzStation:  { a: 0x3FE6FF, b: 0xB48CFF, fog: 0x120A2A, grid: 0x0A0618, tint: 0x05030F, sky: 0x020108, near: 60, far: 420, foes: [0x3FE6FF, 0xB48CFF, 0xFFC857] },   // le noir de l'espace (station.js)
  hzEclipse:  { a: 0x5A2A7A, b: 0x3A2A6A, fog: 0x4A2A7A, grid: 0x1C0D44, tint: 0x0C0726, sky: 0x04020B, near: 60, far: 420 },
  hzEclipseLoin: { a: 0x5A2A7A, b: 0x3A2A6A, fog: 0x4A2A7A, grid: 0x1C0D44, tint: 0x0C0726, sky: 0x04020B, near: 260, far: 1150 },   // la même, brouillard au loin : les affiches éteintes vues par la lune qui s'ouvre (m.114)
  hzAffiches: { a: 0xFF4FB8, b: 0x3FE6FF, fog: 0x2A0F3A, grid: 0x1A0838, tint: 0x0E0420, sky: 0x05020C, near: 260, far: 1150, foes: [0xFF4FB8, 0x3FE6FF, 0xFFC857] },   // la pub HORIZONS, puis l'espace (affiches.js : son sol, son ciel)
  hzChrome:   { a: 0xD67AC8, b: 0xFFC4DE, fog: 0xFFC4DE, grid: 0xD67AC8, tint: 0x4A2E92, sky: 0x0B0A2E, near: 60, far: 420, foes: [0xFFC4DE, 0xD67AC8, 0x3FE6FF] },
  hzAube:     { a: 0x3FE6C8, b: 0xFF4FB8, fog: 0xFFF0D8, grid: 0xFFB8C8, tint: 0x7EC8F2, sky: 0x2A3A7A, near: 60, far: 420, foes: [0x3FE6C8, 0xFF4FB8, 0xFFC857] },
};
const COLS = ['a', 'b', 'grid', 'fog', 'tint', 'sky'];
const NUMS = ['near', 'far', 'dens', 'bands', 'light', 'day', 'tintK', 'skyK'];
const FULL = 1e5;        // portée « toute la piste »
const REACH = 260;       // portée allumée au bout de l'allumage, au début de la dissolution

let _keys = [], _sig = null, _build = null, _dissolve = null, _beatLen = 0.5;
// Couleurs en linéaire (THREE.Color), lues par la piste, les traits et le ciel.
export const decor = { a: new THREE.Color(), b: new THREE.Color(), grid: new THREE.Color(), fog: new THREE.Color(), tint: new THREE.Color(),
  sky: new THREE.Color(), near: 40, far: 150, dens: 1, bands: 70, light: 1, day: 0, tintK: 0, skyK: 0, foes: null, changed: true, lit: FULL, solid: FULL };

const _conv = (name, day = 0) => {
  const p = PALETTES[name] ?? PALETTES.neon, c = { name, near: p.near, far: p.far, dens: p.dens ?? 1, bands: p.bands ?? 70,
    light: p.light ?? 1, day, tintK: p.tintK ?? 0, skyK: p.sky === undefined ? 0 : 1, foes: p.foes ?? null };
  for (const k of COLS) c[k] = new THREE.Color(p[k] ?? p.fog ?? 0);
  return c;
};

const _NEON = _conv('neon');

// cues : liste `decor` du fichier de cues ; toT(bar, beat) → s.
export function initDecor(cues, toT, beatLen) {
  const sorted = (cues ?? []).map(c => ({ c, t: toT(c.bar, c.beat) })).sort((x, y) => x.t - y.t);
  _beatLen = beatLen;
  const b = sorted.find(x => x.c.build), d = sorted.find(x => x.c.dissolve);
  _build    = b ? [b.t, b.c.build] : null;
  _dissolve = d ? [d.t, d.c.dissolve] : null;
  let prev = _NEON;
  _keys = sorted.filter(({ c }) => c.palette || c.day !== undefined).map(({ c, t }) => {
    const to = _conv(c.palette ?? prev.name, c.day ?? prev.day);
    const k = { t, dur: (c.dur ?? 4) * beatLen, from: prev, to };
    prev = to;
    return k;
  });
  _sig = null;
}

// Portée depuis t0, sur le temps : une poussée rapide sur chaque temps, qui retombe avant le suivant.
function _steps(t, [t0, beats]) {
  const f = (t - t0) / _beatLen, k = Math.floor(f), e = 1 - (1 - Math.min(1, (f - k) / 0.35)) ** 3;
  return Math.min(1, (k + e) / beats);
}

// Met à jour `decor` au temps t ; decor.changed dit s'il faut recolorer la scène.
export function decorAt(t) {
  decor.lit = decor.solid = FULL;
  // Pendant l'allumage, la piste n'existe que là où elle est allumée : éteinte, le brouillard en faisait un pavé bleu nuit.
  if (_build && t < _build[0] + _build[1] * _beatLen) decor.lit = decor.solid = t < _build[0] ? 0 : REACH * _steps(t, _build);
  if (_dissolve && t >= _dissolve[0]) decor.lit = decor.solid = REACH * (1 - _steps(t, _dissolve));
  let i = _keys.length - 1;
  while (i >= 0 && _keys[i].t > t) i--;
  const k = _keys[Math.max(0, i)];
  const u = !k || i < 0 ? 0 : k.dur > 0 ? Math.min(1, (t - k.t) / k.dur) : 1;
  const sig = i + u;
  decor.changed = sig !== _sig;
  if (!decor.changed) return decor;
  _sig = sig;
  const from = k?.from ?? _NEON, to = k?.to ?? _NEON;
  const e = u * u * (3 - 2 * u);
  for (const c of COLS) decor[c].copy(from[c]).lerp(to[c], e);
  for (const n of NUMS) decor[n] = from[n] + (to[n] - from[n]) * e;
  decor.foes = e < 0.5 ? from.foes : to.foes;
  decor.name = to.name;   // dès le début du fondu (le disque du couchant de Forêt)
  return decor;
}
