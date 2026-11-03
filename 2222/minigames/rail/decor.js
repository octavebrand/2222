// Palette du décor par section (liste `decor` du fichier de cues) : couleurs de la
// piste, du ciel, du brouillard, des traits de vitesse et des ennemis à venir.
// Rien n'est ajouté à la scène, on recolore ce qui existe, en fondu sur des temps :
// ça ne coûte rien à l'image. Comme la caméra, ne dépend que du temps du morceau.
//
// Palette : a, b (les deux néons : bords, arches, bandes de lumière), grid (grille de
// la piste, éclats), fog (brouillard et ciel), near, far (portée du brouillard),
// foes (couleurs des groupes d'ennemis lancés pendant la palette ; sinon les leurs),
// dens (finesse de la grille de la piste, 1), bands (vitesse des bandes de lumière, m/s, 70).
// Cue : { bar, beat?, palette?, dur? (temps, 4 ; 0 = coupe), build?, dissolve? }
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
};
const COLS = ['a', 'b', 'grid', 'fog'];
const NUMS = ['near', 'far', 'dens', 'bands'];
const FULL = 1e5;        // portée « toute la piste »
const REACH = 260;       // portée allumée au bout de l'allumage, au début de la dissolution

let _keys = [], _sig = null, _build = null, _dissolve = null, _beatLen = 0.5;
// Couleurs en linéaire (THREE.Color), lues par la piste, les traits et le ciel.
export const decor = { a: new THREE.Color(), b: new THREE.Color(), grid: new THREE.Color(), fog: new THREE.Color(),
  near: 40, far: 150, dens: 1, bands: 70, foes: null, changed: true, lit: FULL, solid: FULL };

const _conv = name => {
  const p = PALETTES[name] ?? PALETTES.neon, c = { near: p.near, far: p.far, dens: p.dens ?? 1, bands: p.bands ?? 70, foes: p.foes ?? null };
  for (const k of COLS) c[k] = new THREE.Color(p[k]);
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
  _keys = sorted.filter(({ c }) => c.palette).map(({ c, t }) => {
    const to = _conv(c.palette);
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
  return decor;
}
