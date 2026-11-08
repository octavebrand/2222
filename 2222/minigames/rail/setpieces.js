// Objets géants du décor, un jeu par section (champ `set` de la liste `decor` des
// cues, une forme ou une liste de formes) : anneaux que la piste traverse, cubes,
// pylônes, pistes et pastilles de circuit imprimé, gemmes, tunnel d'arches. Une InstancedMesh par forme, recyclée autour de la sonde :
// chaque objet est posé à une distance fixe du tracé (multiple de son écart), donc il
// défile naturellement et revient au même endroit après un saut dans le morceau.
// Un jeu n'apparaît qu'au bout du brouillard : ses objets commencent à
// distAt(début) + APPEAR et s'arrêtent à distAt(fin) + APPEAR.
// Champs du cue en plus de `set`, valables jusqu'au cue de jeu suivant : grow (tant qu'il dure,
// les objets sortent de terre sur un temps quand la sonde arrive à GROW_AHEAD d'eux : la forêt
// pousse devant soi), shrink (ils rentrent sous terre de même, avant qu'on les atteigne), near
// (le jeu commence à distAt(début) et ses nouvelles formes éclosent toutes d'un coup autour de
// la sonde : le bal des fleurs sur la coupe du drop). Avec grow ou near, le jeu d'avant s'arrête
// lui aussi à distAt(début).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene } from '../../world.js';
import { floraMat, petalGeometry, petalMatrix, floraBurst } from './flora.js';

const APPEAR = 160;   // au-delà du brouillard le plus long
const BEHIND = 40;
const MAX    = 32;
const GROW_AHEAD = 110, GROW_STEP = 6, SHRINK_AHEAD = 70, GROW_T = 0.35;   // u, u par temps, u, s
const PI = Math.PI;

// sp : écart le long du tracé ; place(i, r) → [latéral, hauteur, échelle, longueur?, avance?]
// (r : hasard stable du rang i) ; spin : rotation propre (rad/s) ; face : aligné sur le tracé
// (anneaux, arches, pistes) ; pulse : sur le temps ; solid : plein et additif au lieu du fil de fer ;
// wave : saute et s'allume au passage d'une vague qui part de la route à chaque temps (circuit).
// Forêt : lit (éclairé, et qui luit la nuit comme les fleurs), cols (couleurs propres, pas celles
// de la palette, tirées au hasard du rang), up (debout, sans rotation propre), bob (flotte sur place),
// plain (éclairé, sans la lueur de nuit des fleurs : l'herbe reste sombre), out (debout, son +X tourné vers l'extérieur de la route), inward (son +X vers la route), part (rideau :
// s'ouvre vers l'avant en battant de porte quand la sonde arrive dessus), end (un seul objet, au bout du jeu), vcol (couleurs de sommets), sil (silhouette
// noire), dance (saute sur le temps), snare (s'ouvre sur les temps 2 et 4), clap (mâchoire de dionée :
// +1 haut, -1 bas, s'ouvre et claque sur les temps 2 et 4), fall (pétales qui tombent, de cette hauteur).
// Océan : rise (bulles qui montent, sur cette hauteur), alpha (opacité d'un objet solid, 0,75), sway (se
// balance sur place, comme dans le courant).
export const SHAPES = {
  rings:  { geo: () => new THREE.TorusGeometry(26, 0.3, 6, 56), sp: 70, face: true, pulse: 0.06,
            place: () => [0, 2, 1] },
  arches: { geo: () => new THREE.TorusGeometry(12, 0.22, 6, 36, Math.PI), sp: 7, face: true, pulse: 0.12,
            place: () => [0, 0, 1] },
  cubes:  { geo: () => new THREE.BoxGeometry(14, 14, 14), sp: 40, spin: 0.4,
            place: (i, r) => [(i % 2 ? 1 : -1) * (30 + r * 30), -10 + r * 35, 0.6 + r * 0.8] },
  pylons: { geo: () => new THREE.BoxGeometry(1.4, 46, 1.4), sp: 22, pulse: 0.35,
            place: (i, r) => [(i % 2 ? 1 : -1) * (16 + r * 14), -6 + r * 6, 1] },
  // Circuit imprimé : pistes de cuivre parallèles à la route, sur 5 voies de chaque côté, une pastille au bout.
  // Pleines : en fil de fer, des plaques flottaient sans rien évoquer (retour du 03/11).
  traces: { geo: () => new THREE.BoxGeometry(0.7, 0.1, 18), sp: 9, face: true, solid: true, wave: true,
            place: (i, r) => [_side(i) * (12 + Math.floor(r * 5) * 3.4), -0.4, 1, _len(r)] },
  pads:   { geo: () => new THREE.CylinderGeometry(1.1, 1.1, 0.12, 8), sp: 9, face: true, solid: true, wave: true,
            place: (i, r) => [_side(i) * (12 + Math.floor(r * 5) * 3.4), -0.4, 1, 1, 9 * _len(r)] },
  gems:   { geo: () => new THREE.IcosahedronGeometry(9, 0), sp: 48, spin: 0.7,
            place: (i, r) => [(i % 2 ? 1 : -1) * (26 + r * 26), 6 + r * 26, 0.7 + r * 0.7] },
  // Tunnel de branches : l'équivalent forêt du tunnel d'arches (deux formes, mêmes places).
  boughs:  { geo: () => new THREE.TorusGeometry(9.5, 0.55, 6, 18, Math.PI), sp: 6, max: 48, face: true, lit: true, pulse: 0.04,
             cols: [0x5A3A1E, 0x6B4526], place: () => [0, -0.6, 1] },
  foliage: { geo: () => new THREE.TorusGeometry(10.2, 1.7, 5, 14, Math.PI), sp: 6, max: 48, face: true, lit: true, pulse: 0.08,
             cols: [0x2F7A2A, 0x3A8A2C, 0x4FA83A], place: () => [0, -0.6, 1] },
  // Fleurs géantes « Douanier Rousseau » des bas-côtés (tige, couronnes, cœur : trois formes, mêmes places).
  gstems:  { geo: () => new THREE.CylinderGeometry(0.15, 0.28, 9, 6).translate(0, 4.5, 0), sp: 11, up: true, lit: true,
             cols: [0x2F6A24], place: _gflower },
  gpetals: { geo: _gflowerHead, sp: 11, up: true, lit: true, pulse: 0.05,
             cols: [0xFF2277, 0xFF5511, 0xAA33FF, 0xFFCC22, 0x22BBEE, 0xFF77BB], place: _gflower },
  ghearts: { geo: () => new THREE.IcosahedronGeometry(0.7, 1).scale(1, 0.6, 1).translate(0, 9.2, 0), sp: 11, up: true, lit: true,
             cols: [0xFFE27A], place: _gflower },
  // Jungle « Douanier Rousseau » : feuilles géantes en aplats de verts, troncs et canopée, bananiers au
  // bord de la route qui lui tournent le dos (ils encadrent l'image sans couvrir la route).
  jplants: { geo: () => _leaves(6, [0.75, 1.15], 6, 2.4), sp: 0.8, max: 340, up: true, lit: true,
             cols: [0x0E3B24, 0x14512C, 0x1E6B34, 0x2F7F3A, 0x4C9A3E, 0x6FB244, 0x24603F, 0x3E7F5A],
             place: (i, r) => { const l = 7 + r * 38; return [_alt(i) * l, -0.3, 0.6 + l / 30 + (r * 7.7 % 1) * 0.6]; } },
  jbanana: { geo: () => _fronds(), sp: 2.4, max: 110, out: true, lit: true,
             cols: [0x2F7F3A, 0x4C9A3E, 0x6FB244, 0x9BC84E],
             place: (i, r) => [_alt(i) * (6.6 + r * 3), -0.3, 0.9 + r * 0.6] },
  jtrunks: { geo: _trunk, sp: 3, max: 90, up: true, lit: true,
             cols: [0x4A3422, 0x5A3E26, 0x3A2A1C], place: _jtree },
  jcrowns: { geo: _crown, sp: 3, max: 90, up: true, lit: true,
             cols: [0x0E3B24, 0x14512C, 0x1E6B34, 0x24603F], place: _jtree },
  // Lisière : la forêt qui reste en vue autour des clairières et derrière la haie de dionées.
  etrunks: { geo: _trunk, sp: 4, max: 70, up: true, lit: true, cols: [0x4A3422, 0x5A3E26, 0x3A2A1C], place: _jedge },
  ecrowns: { geo: _crown, sp: 4, max: 70, up: true, lit: true, cols: [0x0E3B24, 0x14512C, 0x1E6B34, 0x24603F], place: _jedge },
  // Rideau de pétales en travers de la route, au bout de son jeu : il s'écarte en deux battants et éclate
  // en pétales au passage de la sonde, sur le drop (en feuilles, c'était une tache verte, 04/11).
  curtainL: { geo: _petalCurtain, sp: 9, max: 2, end: true, inward: true, part: true, burst: true, lit: true, vcol: true,
              cols: [0xFFFFFF], place: () => [-ROAD_SIDE, -0.3, 1] },
  curtainR: { geo: _petalCurtain, sp: 9, max: 2, end: true, inward: true, part: true, lit: true, vcol: true,
              cols: [0xFFFFFF], place: () => [ROAD_SIDE, -0.3, 1] },
  // Allée des dionées : arches de lianes fleuries au-dessus de la haie.
  varch:    { geo: () => new THREE.TorusGeometry(11.5, 0.6, 6, 24, PI), sp: 9, face: true, lit: true, pulse: 0.05,
              cols: [0x2F6A24, 0x3A7A2A], place: () => [0, -0.3, 1] },
  varchf:   { geo: _archFlowers, sp: 9, face: true, lit: true, pulse: 0.12, snare: 0.15,
              cols: [0xFF77BB, 0xFFF4C8, 0xFFCC22, 0xFF5A9E], place: () => [0, -0.3, 1] },
  // Bords vivants du chemin (retour du 04/11) : herbes hautes et petites fleurs qui débordent dessus,
  // le chemin n'a plus de bord droit. Les fleurs luisent la nuit le long du chemin.
  verge:    { geo: _tuft, sp: 0.3, max: 760, up: true, plain: true, cols: [0x4C9A3E, 0x6FB244, 0x9BC84E, 0x3E7F5A, 0x2F7F3A],
              place: (i, r) => [_alt(i) * (4.4 + r * 3.6), -0.1, 0.7 + (r * 5.7 % 1) * 0.9] },
  vergef:   { geo: () => _leaves(5, [0.35, 0.6], 0.5, 0.38, 0.55), sp: 0.8, max: 280, up: true, lit: true,
              cols: [0xFF77BB, 0xFFCC22, 0xFFFFFF, 0xFF5511, 0xAA33FF], place: (i, r) => [_alt(i) * (4.6 + r * 3.4), -0.1, 0.9 + r * 0.8] },
  // Boutons fermés qui luisent dans le feuillage : ils attendent le drop.
  jbuds:   { geo: () => new THREE.SphereGeometry(0.5, 8, 6).scale(0.65, 1, 0.65), sp: 5, max: 40, solid: true, pulse: 0.3,
             cols: [0xFF5A9E, 0xFF77BB, 0xE8457A], place: (i, r) => [_alt(i) * (7 + r * 20), 1.5 + (r * 3.3 % 1) * 7, 1 + r] },
  // Le bal des fleurs (m.25-40) : fleurs géantes qui sautent sur le kick et s'ouvrent sur la caisse claire.
  bstems:  { geo: () => new THREE.CylinderGeometry(0.15, 0.28, 9, 6).translate(0, 4.5, 0), sp: 7, up: true, lit: true, dance: 1,
             cols: [0x2F6A24], place: _bflower },
  bpetals: { geo: _gflowerHead, sp: 7, up: true, lit: true, dance: 1, snare: 0.35,
             cols: [0xE0402E, 0xFF2277, 0xAA33FF, 0xFFB020, 0x22BBEE, 0xFF5511, 0xFF77BB], place: _bflower },
  bhearts: { geo: () => new THREE.IcosahedronGeometry(0.7, 1).scale(1, 0.6, 1).translate(0, 9.2, 0), sp: 7, up: true, lit: true, dance: 1,
             cols: [0xFFE27A], place: _bflower },
  // Prairie : un tapis de petites fleurs, plus grandes au loin.
  meadow:  { geo: () => _leaves(6, [0.5, 0.75], 0.6, 0.42, 0.45), sp: 0.5, max: 520, up: true, lit: true,
             cols: [0xFF77BB, 0xFFCC22, 0xFFFFFF, 0xFF5511, 0xAA33FF, 0xFF2277],
             place: (i, r) => { const l = 5.8 + r * 55; return [_alt(i) * l, 0, 1 + l / 18]; } },
  // Haie de dionées (m.49-52) : tige et deux mâchoires qui claquent toutes ensemble.
  hstems:  { geo: () => new THREE.CylinderGeometry(0.12, 0.2, 3.2, 6).translate(0, 1.6, 0), sp: 4.5, max: 64, up: true, lit: true,
             cols: [0x2F6A24], place: _hedge },
  htop:    { geo: () => _jaw(false), sp: 4.5, max: 64, out: true, lit: true, vcol: true, clap: 1, cols: [0xFFFFFF], place: _jaws },
  hbot:    { geo: () => _jaw(true), sp: 4.5, max: 64, out: true, lit: true, vcol: true, clap: -1, cols: [0xFFFFFF], place: _jaws },
  // Nuit de la charmeuse : palmiers en silhouettes noires sur le ciel.
  // Toute la nuit est une forêt : noire, elle ne se lit que sur le ciel, et laisse briller les fleurs.
  ntrees:  { geo: _palm, sp: 3.5, max: 90, up: true, sil: true, place: (i, r) => [_alt(i) * (14 + r * 55), -0.3, 0.8 + (r * 5.1 % 1) * 0.7] },
  nplants: { geo: () => _leaves(6, [0.75, 1.15], 6, 2.4), sp: 1.6, max: 170, up: true, sil: true,
             place: (i, r) => { const l = 12 + r * 40; return [_alt(i) * l, -0.3, 0.8 + l / 30]; } },
  // Pétales en suspens autour du rail pendant le combat contre la fleur, surtout de son côté (à gauche).
  drift:   { geo: () => petalGeometry().scale(0.8, 1.1, 1), sp: 1.4, max: 220, lit: true, bob: true, spin: 0.9,
             cols: [0xFF94BE, 0xFF5A9E, 0xFFB0D0, 0xFF2277, 0xFFE27A],
             place: (i, r) => [20 - r * 130, (r * 7.3 % 1) * 55 - 22, 1.2 + (r * 3.1 % 1) * 1.6] },
  // Pluie de pétales (m.97-104).
  fpetals: { geo: () => petalGeometry().scale(0.7, 1, 1), sp: 1.1, max: 240, lit: true, fall: 26, spin: 1.6,
             cols: [0xE0402E, 0xF07A2E, 0xF6C445, 0xFF77BB, 0xFF2277], place: (i, r) => [(r - 0.5) * 60, 0, 0.8 + r * 0.8] },
  // Lucioles : la nuit, elles sont presque seules à éclairer.
  flies:   { geo: () => new THREE.IcosahedronGeometry(0.14, 0), sp: 2.2, max: 120, solid: true, bob: true, pulse: 0.5,
             cols: [0xD8FF7A, 0xFFF4A0, 0xB8FF3A], place: (i, r) => [(i % 2 ? 1 : -1) * (7 + r * 22), 0.6 + (r * 3.7 % 1) * 6, 1] },

  // ── Océan (planche du 05/11) ── Le fond est 3,5 u sous le rail au récif, 2,5 u dans la zone crépusculaire (oceanRoute.js).
  // Récif : les coraux sont dans reef.js (pâles, ils s'allument sous les poissons abattus) ; ici les rochers et le petit peuple.
  reefrock:{ geo: () => new THREE.DodecahedronGeometry(3, 0).scale(1.5, 0.75, 1.2), sp: 8, max: 44, up: true, plain: true,
             cols: [0x8A6A7A, 0x6A5A6A, 0x9A7A6A], place: (i, r) => [_alt(i) * (9 + r * 40), -4.2, 0.8 + r * 1.2] },
  fishes:  { geo: fishGeometry, sp: 4, max: 70, face: true, lit: true, bob: true, cols: [0xFFD040, 0x9AD8FF, 0xFF8A40, 0xFFFFFF],
             place: (i, r) => [(i % 2 ? 1 : -1) * (8 + r * 26), 1 + (r * 3.7 % 1) * 10, 0.8 + r * 0.6] },
  bubbles: { geo: () => new THREE.SphereGeometry(0.2, 6, 4), sp: 0.9, max: 220, solid: true, alpha: 0.45, rise: 32,
             cols: [0xDFF8FF, 0xFFFFFF], place: (i, r) => [(r - 0.5) * 50, -8, 0.6 + r * 1.4] },
  // Rais de soleil : des cônes ouverts, pâles et additifs, larges en bas.
  rays:    { geo: () => new THREE.CylinderGeometry(1.4, 6, 80, 10, 1, true).translate(0, 40, 0), sp: 9, max: 36, up: true, solid: true, alpha: 0.1,
             cols: [0xFFFFE0, 0xDFFFF8], place: (i, r) => [(i % 2 ? 1 : -1) * (5 + r * 42), -6, 0.6 + r * 0.8] },
  // Neige marine : partout sous l'eau, de plus en plus visible quand la lumière baisse.
  snow:    { geo: () => new THREE.IcosahedronGeometry(0.08, 0), sp: 0.45, max: 320, solid: true, alpha: 0.7, bob: true,
             cols: [0xE8F4FF], place: (i, r) => [(r - 0.5) * 40, (r * 7.3 % 1) * 18 - 6, 1] },
  // Siphonophores, autour de la lueur de la Méduse.
  siph:    { geo: _siph, sp: 13, max: 22, up: true, solid: true, bob: true, sway: true, cols: [0xB48CFF, 0x7CFFE0, 0xFF8FC8],
             place: (i, r) => [(i % 2 ? 1 : -1) * (14 + r * 30), 3 + (r * 3.3 % 1) * 18, 1 + r * 0.6] },
  // Plancton lumineux : au fond de la fosse, puis celui de la Méduse dans la remontée.
  glowp:   { geo: () => new THREE.IcosahedronGeometry(0.13, 0), sp: 0.6, max: 280, solid: true, bob: true, pulse: 0.6,
             cols: [0xFF8FC8, 0x7CFFE0, 0xFFD27A], place: (i, r) => [(r - 0.5) * 70, (r * 5.9 % 1) * 40 - 12, 1] },
};

// Poisson du décor, et des bancs du récif (reef.js).
export function fishGeometry() {
  const body = new THREE.SphereGeometry(0.5, 8, 6).scale(0.32, 0.45, 1.1).toNonIndexed();
  const tail = petalGeometry().scale(0.5, 0.55, 1).rotateX(-PI / 2).rotateZ(PI / 2).translate(0, 0, -0.5).toNonIndexed();
  [body, tail].forEach(g => g.deleteAttribute('uv'));
  return mergeGeometries([body, tail]);
}
// Siphonophore : une chaîne de perles lumineuses qui serpente.
function _siph() {
  const parts = [];
  for (let k = 0; k < 16; k++) parts.push(new THREE.IcosahedronGeometry(0.28 - k * 0.008, 0).translate(Math.sin(k * 0.5) * 1.2, -k * 0.9, Math.cos(k * 0.4) * 0.6));
  return mergeGeometries(parts);
}

function _gflower(i, r) { return [(i % 2 ? 1 : -1) * (11 + r * 16), -0.5, 0.7 + (r * 5.3 % 1) * 0.7]; }
function _bflower(i, r) { return [(i % 2 ? 1 : -1) * (12 + r * 14), -0.5, 1.5 + (r * 5.3 % 1) * 1.0]; }
function _jtree(i, r)   { return [_alt(i) * (11 + r * 34), -0.3, 0.8 + (r * 3.9 % 1) * 0.6]; }
const ROAD_SIDE = 6.4;   // les battants des rideaux, au bord de la route
// Battant de rideau de pétales : des guirlandes qui pendent d'une liane, de la charnière (origine) vers +X,
// face à la route (plan en travers du tracé) ; on voit à travers, entre les guirlandes.
const CURTAIN_COLS = [0xFF77BB, 0xFFFFFF, 0xFFCC22, 0xFF5A9E, 0xFF5511, 0xFFF4C8];
function _petalCurtain() {
  const parts = [], c = new THREE.Color();
  const paint = (g, hex) => {
    c.setHex(hex);
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  };
  parts.push(paint(new THREE.CylinderGeometry(0.12, 0.12, 7.6, 5).rotateZ(PI / 2).translate(3.8, 13, 0), 0x2F6A24));
  for (let x = 0.4, k = 0; x < 7.6; x += 0.75) {
    for (let y = 12.4 - (k % 3) * 0.3; y > 0.8; y -= 0.95, k++) {
      const j = Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1;
      parts.push(paint(petalGeometry().scale(0.5 + j * 0.3, 0.75 + j * 0.3, 1).rotateZ(PI + (j - 0.5) * 0.9)
        .translate(x + (j - 0.5) * 0.2, y, (j - 0.5) * 0.5), CURTAIN_COLS[k % CURTAIN_COLS.length]));
    }
  }
  return mergeGeometries(parts);
}
// Fleurs le long d'une arche (même demi-cercle que varch, dans le plan XY).
function _archFlowers() {
  const base = petalGeometry(), m = new THREE.Matrix4(), parts = [];
  for (let k = 1; k < 14; k++) {
    const a = k / 14 * PI, c = new THREE.Vector3(Math.cos(a) * 11.5, Math.sin(a) * 11.5, 0);
    for (let p = 0; p < 5; p++)
      parts.push(base.clone().applyMatrix4(petalMatrix(m, p / 5 * PI * 2, 0.4, 0.9, 0.6)).rotateX(PI / 2).translate(c.x, c.y, c.z + 0.6));
  }
  return mergeGeometries(parts);
}
// Touffe d'herbe : des brins fins et droits.
function _tuft() {
  const base = petalGeometry(), m = new THREE.Matrix4(), parts = [];
  for (let k = 0; k < 7; k++) parts.push(base.clone().applyMatrix4(petalMatrix(m, k / 7 * PI * 2 + k, 1.15 + (k % 3) * 0.12, 1.3 + (k % 4) * 0.35, 0.16, 0, 0.1)));
  return mergeGeometries(parts);
}
function _jedge(i, r)   { return [_alt(i) * (45 + r * 50), -0.3, 1.0 + (r * 3.9 % 1) * 0.6]; }
function _trunk()       { return new THREE.CylinderGeometry(0.5, 0.95, 30, 7).translate(0, 15, 0); }
function _crown()       { return _leaves(8, [-0.35, 0.15], 9, 3.2, 29); }
function _hedge(i)      { return [(i % 2 ? 1 : -1) * 10, 0, 1.4]; }
function _jaws(i)       { return [(i % 2 ? 1 : -1) * 10, 4.5, 1.4]; }

// Bouquet de n feuilles (pétales allongés) autour du +Y, ouvertes entre cup[0] et cup[1], à la hauteur y.
function _leaves(n, cup, len, wid, y = 0) {
  const base = petalGeometry(), m = new THREE.Matrix4(), parts = [];
  for (let k = 0; k < n; k++) {
    const u = (Math.sin(k * 12.9898) * 43758.5453) % 1, j = Math.abs(u);
    parts.push(base.clone().applyMatrix4(petalMatrix(m, k / n * PI * 2 + j, cup[0] + (cup[1] - cup[0]) * j, len * (0.75 + 0.5 * j), wid, y)));
  }
  return mergeGeometries(parts);
}
// Bananier : cinq grandes palmes vers +X (l'extérieur de la route), sur une courte tige.
function _fronds() {
  const base = petalGeometry(), m = new THREE.Matrix4(), parts = [new THREE.CylinderGeometry(0.18, 0.3, 2.2, 6).translate(0, 1.1, 0).toNonIndexed()];
  for (let k = 0; k < 5; k++) parts.push(base.clone().applyMatrix4(petalMatrix(m, (k - 2) * 0.55, 0.35 + 0.25 * (k % 2), 7.5 - Math.abs(k - 2), 2.2, 2)).toNonIndexed());
  parts.forEach(g => g.deleteAttribute('uv'));
  return mergeGeometries(parts);
}
// Mâchoire de dionée : demi-coque dont la charnière est l'axe Z, bouche vers +X ; verte, rouge au bord, dents blanches.
function _jaw(bottom) {
  const shell = new THREE.SphereGeometry(1.6, 12, 6, 0, PI * 2, 0, PI / 2).scale(1, 0.45, 0.8).translate(1.6, 0, 0);
  const parts = [shell.toNonIndexed()];
  for (let k = 0; k < 9; k++) {
    const a = (k / 8 - 0.5) * 2.4;
    parts.push(new THREE.ConeGeometry(0.12, 0.45, 4).rotateX(PI).translate(1.6 + Math.cos(a) * 1.55, -0.2, Math.sin(a) * 1.25).toNonIndexed());
  }
  parts.forEach(g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); });
  const geo = mergeGeometries(parts), p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  const shellN = parts[0].attributes.position.count;
  for (let i = 0; i < p.count; i++) {
    if (i >= shellN) c.setHex(0xFFF4C8);
    else c.setHex(0x6FAE3A).lerp(_RED, (1 - THREE.MathUtils.smoothstep(Math.abs(p.getY(i)), 0, 0.3)) * 0.9);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (bottom) geo.rotateX(PI);
  geo.computeVertexNormals();
  return geo;
}
// Palmier en silhouette : fût fin et éventail de palmes.
function _palm() {
  const base = petalGeometry(), m = new THREE.Matrix4(), parts = [new THREE.CylinderGeometry(0.35, 0.6, 24, 6).translate(0, 12, 0).toNonIndexed()];
  for (let k = 0; k < 9; k++) parts.push(base.clone().applyMatrix4(petalMatrix(m, k / 9 * PI * 2, -0.3 + 0.5 * (k % 3) / 2, 8, 1.3, 24)).toNonIndexed());
  parts.forEach(g => g.deleteAttribute('uv'));
  return mergeGeometries(parts);
}

// Tête d'une fleur géante : deux couronnes de pétales en coupe, penchée.
function _gflowerHead() {
  const base = petalGeometry(), m = new THREE.Matrix4(), parts = [];
  for (let k = 0; k < 8; k++) parts.push(base.clone().applyMatrix4(petalMatrix(m, k / 8 * Math.PI * 2, 0.4, 2.6, 1.6)));
  for (let k = 0; k < 6; k++) parts.push(base.clone().applyMatrix4(petalMatrix(m, (k + 0.5) / 6 * Math.PI * 2, 1.0, 1.5, 0.95)));
  return mergeGeometries(parts).rotateX(0.35).translate(0, 9, 0);
}

let _ims = {}, _sets = [], _path = null;
const _dummy = new THREE.Object3D(), _a = new THREE.Vector3();
const _col = new THREE.Color();
const _WHITE = new THREE.Color(0xFFFFFF);
const _rnd = i => { const x = Math.sin(i * 91.7 + 13.3) * 43758.5453; return x - Math.floor(x); };
const _side = i => (Math.floor(i / 3) % 2 ? 1 : -1);   // par paquets de trois : des faisceaux, pas une alternance
const _alt  = i => (i % 2 ? 1 : -1);
const _RED  = new THREE.Color(0xD2334A);
const _back = u => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;   // sort de terre en débordant un peu
let _distAt = null, _beatLen = 0.5, _modes = [];
const _len  = r => 0.4 + (r * 7.13 % 1) * 1.4;

// cues : liste `decor` ; toT(bar, beat) → s ; distAt(t) → distance du rail.
export function initSetpieces(path, cues, toT, distAt, beatLen = 0.5) {
  disposeSetpieces();
  _path = path; _distAt = distAt; _beatLen = beatLen;
  const marks = (cues ?? []).filter(c => 'set' in c).map(c => ({ ...c, t: toT(c.bar, c.beat), shapes: [].concat(c.set ?? []) }))
    .sort((a, b) => a.t - b.t);
  const start = m => distAt(m.t) + (m.grow || m.near ? 0 : APPEAR);
  // Des jeux qui poussent à la suite gardent le front de pousse du premier (sinon, il repartirait de la sonde et
  // tout ce qui avait poussé devant disparaîtrait).
  _modes = [];
  for (const m of marks) {
    const prev = _modes.at(-1);
    _modes.push({ t: m.t, t0: m.grow && prev?.grow ? prev.t0 : m.t, grow: !!m.grow, shrink: !!m.shrink });
  }
  _sets = marks.flatMap((m, i) => m.shapes.map(shape =>
    ({ shape, from: start(m), to: i + 1 < marks.length ? start(marks[i + 1]) : Infinity,
       pop: m.near && !marks[i - 1]?.shapes.includes(shape) ? m.t : null })))
    .filter(s => SHAPES[s.shape]);
  for (const name of new Set(_sets.map(s => s.shape))) {
    const mat = SHAPES[name].sil ? new THREE.MeshBasicMaterial({ color: 0x040907, fog: false, side: THREE.DoubleSide })   // noires sur le ciel, même au loin
      : SHAPES[name].plain ? new THREE.MeshLambertMaterial({ flatShading: true, side: THREE.DoubleSide })
      : SHAPES[name].lit ? floraMat()
      : SHAPES[name].solid ? new THREE.MeshBasicMaterial({ transparent: true, opacity: SHAPES[name].alpha ?? 0.75, blending: THREE.AdditiveBlending, depthWrite: false })
      : new THREE.MeshBasicMaterial({ wireframe: true, transparent: true, opacity: 0.8 });
    if (SHAPES[name].vcol) mat.vertexColors = true;
    const im = new THREE.InstancedMesh(SHAPES[name].geo(), mat, SHAPES[name].max ?? MAX);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.count = 0; im.visible = false;
    im.setColorAt(0, _col.setHex(0xFFFFFF));
    scene.add(im);
    _ims[name] = im;
  }
}

// a, b : couleurs de la palette ; t : temps du morceau (rotations, couleurs du tunnel) ;
// ph : temps écoulés depuis le premier temps du morceau (fractionnaire), pour les vagues du circuit ;
// back : 0 la caméra regarde devant, 0,5 de côté, 1 derrière : la fenêtre des objets suit le regard
// (même budget d'instances : on ne pose que ce qui peut se voir).
export function updateSetpieces(dist, t, beat, a, b, ph = 0, back = 0) {
  for (const name in _ims) _ims[name].count = 0;
  const lo = dist - BEHIND - (APPEAR - BEHIND) * back;
  const hi = dist + APPEAR - (APPEAR - BEHIND) * Math.max(0, back * 2 - 1);
  const tb = t - (ph - Math.floor(ph)) * _beatLen;   // dernier temps
  // Dionées : bouche ouverte, qui claque sur les temps 2 et 4 (comme celles du bestiaire, flora.js).
  const u2 = (((ph + 1) % 2) + 2) % 2 / 2, clap = u2 < 0.06 ? 0.06 : 0.06 + 0.62 * Math.min(1, (u2 - 0.06) / 0.45);
  const snare = Math.pow(Math.max(0, 1 - 2 * u2), 2);
  let mode = null;
  for (const m of _modes) if (m.t <= t) mode = m;
  const grow = mode?.grow, shrink = mode?.shrink;
  // Pousse sur les temps : jusqu'où le front atteint au dernier temps et à celui d'avant. Au début
  // du mode, il part de la sonde et s'étend de GROW_STEP par temps : on part d'un sol nu.
  const reach = tx => _distAt(tx) + (grow ? Math.min(GROW_AHEAD, Math.max(0, (tx - mode.t0) / _beatLen + 1) * GROW_STEP) : SHRINK_AHEAD);
  const rB = grow || shrink ? reach(tb) : 0, rP = grow || shrink ? reach(tb - _beatLen) : 0;
  for (const s of _sets) {
    if (s.to <= lo || s.from >= hi) continue;
    const S = SHAPES[s.shape], im = _ims[s.shape];
    const i0 = S.end ? 0 : Math.ceil(Math.max(lo, s.from) / S.sp);
    for (let i = i0; (S.end ? i === 0 && s.to >= lo && s.to < hi : i * S.sp < Math.min(hi, s.to)) && im.count < (S.max ?? MAX); i++) {
      const D = S.end ? s.to : i * S.sp;
      const r = _rnd(i);
      let [lat, h, sc, len = 1, along = 0] = S.place(i, r);
      if (grow || shrink) {
        const at = D + r * 20;   // pas tous sur le même temps ; au départ, rien autour de la sonde
        const g = rB < at ? 0 : rP < at ? Math.min(1, (t - tb) / GROW_T) : 1;   // atteint sur ce temps : il pousse
        const k = grow ? (g < 1 ? _back(g) : 1) : 1 - g * g;
        if (k <= 0.001) continue;
        sc *= k;
      }
      if (s.pop !== null && t - s.pop < GROW_T) sc *= _back(Math.max(0, (t - s.pop) / GROW_T));
      if (S.dance) h += beat * 1.2 * sc;
      if (S.fall) h = S.fall - ((t * 3 + r * S.fall * 7) % S.fall);
      if (S.rise) h += (t * 3 + r * S.rise * 7) % S.rise;
      // Circuit : à chaque temps, une vague part de la route vers l'extérieur, voie après voie ;
      // pistes et pastilles sautent et s'allument à son passage.
      const wave = S.wave ? Math.pow(1 - (((ph - Math.floor(r * 5) * 0.12) % 1) + 1) % 1, 3) : 0;
      h += wave * 1.6;
      if (S.bob) { h += Math.sin(t * 1.7 + i * 2.1) * 0.6; lat += Math.sin(t * 0.9 + i) * 0.8; }
      const { pos, right, tan } = _path.getAt(D + along);
      // Éclate une fois au passage de la sonde ; se recharge si on revient en arrière (saut dans le morceau).
      if (S.burst) {
        if (dist < D - 5) s.burst = false;
        else if (!s.burst && dist >= D) { s.burst = true; floraBurst(_a.set(pos.x, pos.y + 5, pos.z), CURTAIN_COLS, { n: 90, speed: 10, size: 1.3 }); }
      }
      _dummy.position.set(pos.x + right.x * lat, pos.y + h, pos.z + right.z * lat);
      // Le +X local d'une pose `face` pointe à gauche de la route.
      // Dionées : la bouche (+X) vers la route ; la mâchoire tourne autour de sa charnière (Z), puis le lacet.
      if (S.inward) {
        // Rideau : il bat vers l'avant quand la sonde arrive dessus (repère de la pose face : +X à gauche).
        const part = S.part ? 1 - THREE.MathUtils.smoothstep(D - dist, 2, 14) : 0;
        _dummy.rotation.set(0, Math.atan2(tan.x, tan.z) + (lat < 0 ? PI : 0) + part * 1.25 * (lat < 0 ? 1 : -1) + beat * 0.04, 0);
      } else if (S.out) _dummy.rotation.set(0, Math.atan2(tan.x, tan.z) + (lat > 0 ? PI : 0) + (S.clap ? PI : 0),
        S.clap ? (S.clap > 0 ? clap : -clap * 0.55) : 0, 'YZX');
      else if (S.face) _dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      else if (S.up) _dummy.rotation.set(S.sway ? Math.sin(t * 0.8 + i * 1.7) * 0.12 : 0, r * 6.28, S.sway ? Math.cos(t * 0.6 + i) * 0.12 : 0);
      else _dummy.rotation.set(r * 6 + t * (S.spin ?? 0), r * 9 + t * (S.spin ?? 0) * 0.7, 0);
      const p = 1 + (S.pulse ?? 0) * beat;
      if (s.shape === 'pylons') _dummy.scale.set(sc, sc * p, sc);
      else if (S.snare) _dummy.scale.set(sc * (1 + S.snare * snare), sc, sc * (1 + S.snare * snare));
      else _dummy.scale.set(sc * p * (1 + wave), sc * p * (1 + wave * 3), sc * p * len);
      _dummy.updateMatrix();
      im.setMatrixAt(im.count, _dummy.matrix);
      // Tunnel : la couleur file le long des arches ; ailleurs, un objet sur deux.
      if (S.cols) _col.setHex(S.cols[Math.floor((r * 13.7 % 1) * S.cols.length)]);
      else if (s.shape === 'arches') _col.copy(a).lerp(b, 0.5 + 0.5 * Math.sin(i * 0.6 - t * 7));
      else _col.copy(i % 2 ? a : b).lerp(_WHITE, wave * 0.7);
      im.setColorAt(im.count++, _col);
      _dummy.rotation.order = 'XYZ';
    }
  }
  for (const name in _ims) {
    const im = _ims[name];
    im.visible = im.count > 0;
    if (!im.visible) continue;
    im.instanceMatrix.needsUpdate = true;
    im.instanceColor.needsUpdate = true;
  }
}

export function disposeSetpieces() {
  for (const name in _ims) {
    const im = _ims[name];
    scene.remove(im);
    im.geometry.dispose(); im.material.dispose();
  }
  _ims = {}; _sets = []; _modes = []; _path = null; _distAt = null;
}
