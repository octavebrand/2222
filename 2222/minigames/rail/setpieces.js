// Objets géants du décor, un jeu par section (champ `set` de la liste `decor` des
// cues, une forme ou une liste de formes) : anneaux que la piste traverse, cubes,
// pylônes, pistes et pastilles de circuit imprimé, gemmes, tunnel d'arches. Une InstancedMesh par forme, recyclée autour de la sonde :
// chaque objet est posé à une distance fixe du tracé (multiple de son écart), donc il
// défile naturellement et revient au même endroit après un saut dans le morceau.
// Un jeu n'apparaît qu'au bout du brouillard : ses objets commencent à
// distAt(début) + APPEAR et s'arrêtent à distAt(fin) + APPEAR.
import * as THREE from 'three';
import { scene } from '../../world.js';

const APPEAR = 160;   // au-delà du brouillard le plus long
const BEHIND = 40;
const MAX    = 32;

// sp : écart le long du tracé ; place(i, r) → [latéral, hauteur, échelle, longueur?, avance?]
// (r : hasard stable du rang i) ; spin : rotation propre (rad/s) ; face : aligné sur le tracé
// (anneaux, arches, pistes) ; pulse : sur le temps ; solid : plein et additif au lieu du fil de fer ;
// wave : saute et s'allume au passage d'une vague qui part de la route à chaque temps (circuit).
const SHAPES = {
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
};

let _ims = {}, _sets = [], _path = null;
const _dummy = new THREE.Object3D();
const _col = new THREE.Color();
const _WHITE = new THREE.Color(0xFFFFFF);
const _rnd = i => { const x = Math.sin(i * 91.7 + 13.3) * 43758.5453; return x - Math.floor(x); };
const _side = i => (Math.floor(i / 3) % 2 ? 1 : -1);   // par paquets de trois : des faisceaux, pas une alternance
const _len  = r => 0.4 + (r * 7.13 % 1) * 1.4;

// cues : liste `decor` ; toT(bar, beat) → s ; distAt(t) → distance du rail.
export function initSetpieces(path, cues, toT, distAt) {
  disposeSetpieces();
  _path = path;
  const marks = (cues ?? []).filter(c => 'set' in c).map(c => ({ t: toT(c.bar, c.beat), set: c.set })).sort((a, b) => a.t - b.t);
  _sets = marks.flatMap((m, i) => [].concat(m.set ?? []).map(shape =>
    ({ shape, from: distAt(m.t) + APPEAR, to: i + 1 < marks.length ? distAt(marks[i + 1].t) + APPEAR : Infinity })))
    .filter(s => SHAPES[s.shape]);
  for (const name of new Set(_sets.map(s => s.shape))) {
    const mat = SHAPES[name].solid
      ? new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })
      : new THREE.MeshBasicMaterial({ wireframe: true, transparent: true, opacity: 0.8 });
    const im = new THREE.InstancedMesh(SHAPES[name].geo(), mat, MAX);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.count = 0; im.visible = false;
    im.setColorAt(0, _col.setHex(0xFFFFFF));
    scene.add(im);
    _ims[name] = im;
  }
}

// a, b : couleurs de la palette ; t : temps du morceau (rotations, couleurs du tunnel) ;
// ph : temps écoulés depuis le premier temps du morceau (fractionnaire), pour les vagues du circuit.
export function updateSetpieces(dist, t, beat, a, b, ph = 0) {
  for (const name in _ims) _ims[name].count = 0;
  const lo = dist - BEHIND, hi = dist + APPEAR;
  for (const s of _sets) {
    if (s.to <= lo || s.from >= hi) continue;
    const S = SHAPES[s.shape], im = _ims[s.shape];
    for (let i = Math.ceil(Math.max(lo, s.from) / S.sp); i * S.sp < Math.min(hi, s.to) && im.count < MAX; i++) {
      const r = _rnd(i);
      let [lat, h, sc, len = 1, along = 0] = S.place(i, r);
      // Circuit : à chaque temps, une vague part de la route vers l'extérieur, voie après voie ;
      // pistes et pastilles sautent et s'allument à son passage.
      const wave = S.wave ? Math.pow(1 - (((ph - Math.floor(r * 5) * 0.12) % 1) + 1) % 1, 3) : 0;
      h += wave * 1.6;
      const { pos, right, tan } = _path.getAt(i * S.sp + along);
      _dummy.position.set(pos.x + right.x * lat, pos.y + h, pos.z + right.z * lat);
      if (S.face) _dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      else _dummy.rotation.set(r * 6 + t * (S.spin ?? 0), r * 9 + t * (S.spin ?? 0) * 0.7, 0);
      const p = 1 + (S.pulse ?? 0) * beat;
      if (s.shape === 'pylons') _dummy.scale.set(sc, sc * p, sc);
      else _dummy.scale.set(sc * p * (1 + wave), sc * p * (1 + wave * 3), sc * p * len);
      _dummy.updateMatrix();
      im.setMatrixAt(im.count, _dummy.matrix);
      // Tunnel : la couleur file le long des arches ; ailleurs, un objet sur deux.
      if (s.shape === 'arches') _col.copy(a).lerp(b, 0.5 + 0.5 * Math.sin(i * 0.6 - t * 7));
      else _col.copy(i % 2 ? a : b).lerp(_WHITE, wave * 0.7);
      im.setColorAt(im.count++, _col);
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
  _ims = {}; _sets = []; _path = null;
}
