// Le tombant de l'Océan, sur la fin du thème principal (m.45-56 ; planche « La migration » du 08/11,
// https://claude.ai/artifact/EipZsJWaXM3ib3wnNSJJDr) : au bout du récif le sol s'arrête net, le rail passe le bord et
// descend le long de la falaise (à droite), la caméra regarde vers le fond. Les coraux de la paroi perdent leurs
// couleurs avec la profondeur, dans l'ordre où l'eau les avale : le rouge, puis le jaune, puis le vert. Toute la faune
// des profondeurs monte vers la surface, comme chaque nuit : tout en bas des milliers de points de lumière, et les
// plus proches passent sur la sonde (liste `migration` des cues) — poissons-lanternes en désordre, nuages de krill,
// chaînes de salpes ; des méduses Atolla, rouges, qu'on ne peut pas abattre : lentes, elles montent comme des mines
// dans la zone de la sonde, on les voit venir de loin et on passe entre elles ; et des baudroies chasseuses, un leurre
// blanc pendu devant une masse sombre, qui montent se poster devant la sonde, la guettent une mesure puis foncent sur
// elle (deux coups pour les abattre, le temps de la guette pour le faire). Rouge : on évite ; leurre blanc : on abat.
// Elles montent toutes droit ; ce qui passe sur la sonde la touche, on l'abat ou on s'écarte. Chaque bête abattue éclate en lumière et éclaire l'eau un instant
// (migrationFlash, lu par oceanRoute.js). La falaise continue dans la chute.
//
// Groupe : { bar, beat?, kind, form, n?, lat?, a?, W?, A?, R?, center? }
//   bar, beat — moment où le groupe croise la hauteur de la sonde
//   kind      — 'lantern' | 'krill' | 'salp' | 'atolla' | 'angler' | 'siph' (le siphonophore géant, décor, qui monte dans le vide)
//   form      — 'scatter' (en désordre dans ±W côté, ±A devant ; center : la première monte sur la sonde),
//               'cloud' (boule de rayon R), 'chain' (l'une après l'autre, en ondulant), 'aim' (un point au hasard de
//               la zone de la sonde, graine fixe), 'hunt' (baudroie : monte se poster sous lat, a, guette HOLD_B temps en
//               suivant la sonde du regard, puis fonce là où était la sonde au départ de la charge ; bar, beat : l'arrivée)
//   lat, a    — place dans le repère du rail (côté, devant ; vue vers le bas : gauche/droite, haut/bas de l'écran)
// Un saut en arrière dans le morceau (rail/index.js, touches de dev) ranime les bêtes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, camera } from '../../world.js';
import { fishGeometry } from './setpieces.js';
import { floraBurst } from './flora.js';
import { branchCoral, fanCoral } from './reef.js';

const RIDE = 1.2, FLOOR_H = 3.5;          // la sonde au-dessus du rail (rail/index.js, RIDE_H) ; le fond du récif sous le rail
const WALL = 48, WALL_DOWN = 170;          // la falaise, à droite du rail ; jusqu'où elle plonge sous lui
// Montée (u/s) ; elles sortent du noir RISE_T s avant de croiser la sonde (vues de plus loin, elles se tassaient toutes au
// centre de l'écran, mesuré le 08/11), en s'allumant sur FADE_T s ; sortie par le bas de la caméra ; contact. Une espèce
// peut avoir sa montée (vr) et sa vue (rise).
const VR = 34, RISE_T = 2.8, FADE_T = 0.8, PAST_T = 0.12, HIT_R = 1.7;
const OFF_X = 6, OFF_Z = 5;               // zone de la sonde (rail/index.js)
// Baudroies (retour du 08/11 : « elles arrivent beaucoup trop vite, on ne peut pas les avoir ») : montée vers leur poste
// (s), guette (temps), charge (s), poste sous la hauteur de la sonde et d'où elles montent (u), coups pour les abattre.
const APPROACH = 1.4, HOLD_B = 4, CHARGE = 0.55, HOVER_H = -8, HOVER_DROP = 60, HUNT_HULL = 2;
const FLASH_KILL = 0.07, FLASH_DECAY = 1.6;
const SIPH_N = 120, SIPH_VR = 16, SIPH_AHEAD = 70, SIPH_LAT = -48;
const DEEP_N = 2200, DEEP_X = 260, DEEP_Y = 260, DEEP_Z = 320;
const STREAK_N = 700, ST_X = 70, ST_Y = 80, ST_Z = 90, ST_RISE = 7;
const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
// Lumières des bêtes : chacune sa couleur, tirée dans la palette de son espèce (retour du 08/11 : « plus colorés »).
const BIO = { blanc: 0xF0FFFF, cyan: 0x5FF0FF, bleu: 0x6F8CFF, magenta: 0xFF5FD0, vert: 0x7FFF9A, jaune: 0xFFE070, violet: 0xB07FFF, rouge: 0xFF3050 };
const DEEP_PAL = ['cyan', 'bleu', 'magenta', 'vert', 'jaune', 'violet'];
const POP = [0xFF5A3C, 0xFF9020, 0xFF4F8B, 0xC060FF, 0xFFE040, 0x3FD08A, 0xFF7070].map(h => new THREE.Color(h));
const KINDS = {
  lantern: { s: 3.0, gs: 5.5, glow: ['cyan', 'bleu', 'vert', 'jaune'],
             geo: fishGeometry, mat: () => new THREE.MeshLambertMaterial({ color: 0x51627A, emissive: 0x2A4060 }) },
  krill:   { s: 1.6, gs: 3.2, glow: ['bleu', 'magenta', 'violet', 'cyan'],
             geo: () => new THREE.OctahedronGeometry(0.5).scale(0.3, 0.3, 1.1), mat: () => new THREE.MeshBasicMaterial({ color: 0xFF8C6E }) },
  salp:    { s: 2.2, gs: 4.5, glow: ['vert', 'cyan', 'jaune'],
             geo: () => new THREE.CylinderGeometry(0.55, 0.45, 1.3, 10, 1, true).rotateX(Math.PI / 2),
             mat: () => new THREE.MeshBasicMaterial({ color: 0x8FF8E8, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }) },
  angler:  { s: 2.6, gs: 6, glow: ['blanc'], hunt: true,
             geo: () => fishGeometry().scale(1.8, 1.7, 1.1), mat: () => new THREE.MeshLambertMaterial({ color: 0x262A36, emissive: 0x080A10 }) },
  atolla:  { s: 1.9, gs: 7, glow: ['rouge'], ring: true, dodge: true, vr: 9, rise: 7,   // on ne peut pas les abattre : on les évite (08/11)
             geo: () => _atolla(), mat: () => new THREE.MeshLambertMaterial({ color: 0x7A0E22, emissive: 0x3A0410, side: THREE.DoubleSide }) },
};
const CORALS = [
  { geo: branchCoral, n: 1300, s: [0.7, 1.4] },
  { geo: fanCoral, n: 600, s: [0.45, 0.9], side: THREE.DoubleSide },
  { geo: () => new THREE.SphereGeometry(1.6, 10, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.72, 1), n: 800, s: [0.5, 1.1] },
];

export const migTargets = [];
export let migrationFlash = 0;
let _path = null, _on = [0, 0], _fall = 0, _lastT = -1, _objs = [], _risers = [], _siph = null, _glowTex = null;
let _deep = null, _deepBase = null, _streaks = null, _stBase = null;
const _lastCam = new THREE.Vector3(), _camVel = new THREE.Vector3(), _rel = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _a = new THREE.Vector3(), _f = new THREE.Vector3(), _fwd = new THREE.Vector3(), _dir = new THREE.Vector3(), _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3();
const _wrap = (v, n) => ((v % n) + n) % n;
const _bump = (d, y) => 2.5 * (Math.sin(d * 0.19 + Math.sin(y * 0.1) * 2) * Math.cos(y * 0.14 + d * 0.03) + 0.5 * Math.sin(d * 0.55 + y * 0.42))
  + 1.2 * Math.sin(d * 1.3 + y * 1.1) * Math.cos(y * 0.9 - d * 0.7);

// at : { d0 (bord du récif), d1 (fin de la falaise, au bout de la chute), groups (liste des cues), toT(bar, beat),
// distAtT(t), on: [t0, t1], fall (début de la chute : la neige en traits s'arrête, les traits de vitesse du rail suffisent) }.
export function buildMigration(path, at) {
  disposeMigration();
  _path = path; _on = at.on; _fall = at.fall;
  let seed = 31; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  _glowTex = _makeGlow();

  // La falaise : de la roche bosselée, du niveau du récif jusque sous le rail, de plus en plus sombre.
  const top = path.getAt(at.d0).pos.y - FLOOR_H, d0 = at.d0 - 30, nd = Math.ceil((at.d1 - d0) / 4), ny = 64;
  const ps = [], cs = [], idx = [];
  for (let i = 0; i <= nd; i++) {
    const d = d0 + i * 4, { pos, right } = path.getAt(d), bot = Math.min(top - 40, pos.y - WALL_DOWN);
    for (let j = 0; j <= ny; j++) {
      const y = top + (bot - top) * j / ny, w = WALL - _bump(d, y) - 1.5 * Math.min(1, j / 3);
      ps.push(pos.x + right.x * w, y, pos.z + right.z * w);
      const k = 0.12 + 0.88 * Math.exp(-(top - y) / 70);
      cs.push(0.55 * k, 0.56 * k, 0.6 * k);
    }
  }
  for (let i = 0; i < nd; i++) for (let j = 0; j < ny; j++) {
    const a = i * (ny + 1) + j, b = a + ny + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); wg.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
  wg.setIndex(idx); wg.computeVertexNormals();
  _add(new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));

  // Ses coraux, autour de la hauteur où passe le rail : l'eau leur prend le rouge, puis le jaune, puis le vert.
  for (const C of CORALS) {
    const im = new THREE.InstancedMesh(C.geo(), new THREE.MeshLambertMaterial({ emissive: 0x0A1214, side: C.side ?? THREE.FrontSide }), C.n);
    for (let i = 0; i < C.n; i++) {
      const d = at.d0 - 20 + rnd() * (at.d1 - at.d0), { pos, right } = path.getAt(d);
      const y = Math.min(top - 0.5, Math.max(pos.y - WALL_DOWN + 5, pos.y + RIDE + (rnd() - 0.4) * 110)), dep = top - y;
      const w = WALL - _bump(d, y) - 0.3;
      _f.copy(right).negate();
      _q.setFromUnitVectors(UP, _f); _q2.setFromAxisAngle(_f, rnd() * TAU);
      im.setMatrixAt(i, _m.compose(_a.set(pos.x + right.x * w, y, pos.z + right.z * w), _q2.multiply(_q), _s.setScalar(C.s[0] + rnd() * (C.s[1] - C.s[0]))));
      const p = POP[Math.floor(rnd() * POP.length)], k = 0.15 + 0.85 * Math.exp(-dep / 90);
      im.setColorAt(i, _c.setRGB(p.r * Math.exp(-dep / 30), p.g * Math.exp(-dep / 85), p.b * Math.exp(-dep / 240) + 0.04 * (1 - Math.exp(-dep / 60))).multiplyScalar(k));
    }
    _add(im);
  }

  // Les bêtes : chacune posée à l'endroit où elle croise la hauteur de la sonde, puis elle monte droit.
  const beatLen = at.toT(1, 2) - at.toT(1, 1), barLen = beatLen * 4;
  const put = (kind, t, lat, a) => {
    const K = KINDS[kind], g = path.getAt(at.distAtT(t));
    _f.copy(g.tan).setY(0).normalize();
    const tgt = { kind: 'drone', pos: new THREE.Vector3(), alive: false, dead: false, col: BIO[K.glow[Math.floor(rnd() * K.glow.length)]], hull: K.hunt ? HUNT_HULL : undefined };
    tgt.onKill = () => _killed(tgt);
    if (!K.dodge) migTargets.push(tgt);
    _risers.push({ kind, tgt, t, lat, a, aim: K.hunt ? new THREE.Vector3() : null,
      rise: K.hunt ? APPROACH + HOLD_B * beatLen + CHARGE : K.rise ?? RISE_T, vr: K.vr ?? VR, base: g.pos.clone().addScaledVector(g.right, lat).addScaledVector(_f, a).add(_a.set(0, RIDE, 0)),
      col: new THREE.Color(tgt.col), ph: rnd() * TAU, sw: 0.6 + rnd() * 0.8 });
  };
  for (const g of at.groups ?? []) {
    const t = at.toT(g.bar, g.beat), n = g.n ?? 1;
    if (g.kind === 'siph') { _siphBuild(path.getAt(at.distAtT(t)), t); continue; }
    for (let i = 0; i < n; i++) {
      if (g.form === 'scatter') {
        if (g.center && i === 0) put(g.kind, t, 0, 0);
        else put(g.kind, t + (rnd() - 0.5) * 0.5 * barLen, (g.lat ?? 0) + (rnd() * 2 - 1) * g.W, (g.a ?? 0) + (rnd() * 2 - 1) * g.A);
      } else if (g.form === 'cloud') {
        const u = rnd() * TAU, v = Math.acos(2 * rnd() - 1), r = g.R * Math.cbrt(rnd());
        put(g.kind, t + r * Math.cos(v) / VR, g.lat + r * Math.sin(v) * Math.cos(u), g.a + r * Math.sin(v) * Math.sin(u));
      } else if (g.form === 'chain') {
        put(g.kind, t + i * 0.07 * barLen, g.lat + i * 0.5 + 2 * Math.sin(i * 0.9) + (rnd() - 0.5), g.a - i * 0.3 + 1.5 * Math.cos(i * 0.7));
      } else if (g.form === 'aim') put(g.kind, t, (rnd() * 2 - 1) * OFF_X, (rnd() * 2 - 1) * OFF_Z);
      else if (g.form === 'hunt') put(g.kind, t, g.lat, g.a);
    }
  }
  for (const name in KINDS) {
    const K = KINDS[name], n = Math.max(1, _risers.filter(r => r.kind === name).length);
    K.im = new THREE.InstancedMesh(K.geo(), K.mat(), n);
    K.im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); K.im.frustumCulled = false; K.im.count = 0;
    K.im.setColorAt(0, _c.setHex(0xFFFFFF));
    K.gpos = new Float32Array(n * 3); K.gcol = new Float32Array(n * 3);
    K.glow = _points(K.gpos, K.gcol, K.gs);
    _add(K.im, K.glow);
    if (K.ring) {
      K.ringIM = new THREE.InstancedMesh(new THREE.TorusGeometry(1.05, 0.16, 6, 20), new THREE.MeshBasicMaterial({ color: 0xFF2244, fog: false }), n);
      K.ringIM.frustumCulled = false; K.ringIM.count = 0;
      _add(K.ringIM);
    }
  }

  // Tout en bas, le gros de la migration ; autour de la caméra, la neige marine qui monte en traits.
  _deepBase = new Float32Array(DEEP_N * 3);
  const dcol = new Float32Array(DEEP_N * 3);
  for (let i = 0; i < DEEP_N; i++) {
    _deepBase.set([rnd() * DEEP_X, rnd() * DEEP_Y, rnd() * DEEP_Z], i * 3);
    _c.setHex(BIO[DEEP_PAL[Math.floor(rnd() * DEEP_PAL.length)]]).toArray(dcol, i * 3);
  }
  _deep = _points(new Float32Array(DEEP_N * 3), dcol, 2.3);
  _stBase = new Float32Array(STREAK_N * 3);
  for (let i = 0; i < STREAK_N * 3; i += 3) _stBase.set([rnd() * ST_X, rnd() * ST_Y, rnd() * ST_Z], i);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAK_N * 6), 3));
  _streaks = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0xCFE8FF, transparent: true, opacity: 0.3, depthWrite: false }));
  _streaks.frustumCulled = false;
  _add(_deep, _streaks);
}

// Distance de l'origine (la sonde) au segment [a, b].
function _segDist(a, b) {
  _a.copy(b).sub(a);
  const l2 = _a.lengthSq(), u = l2 ? Math.min(1, Math.max(0, -a.dot(_a) / l2)) : 0;
  return _a.multiplyScalar(u).add(a).length();
}
function _add(...o) { for (const x of o) { scene.add(x); _objs.push(x); } }
function _points(pos, col, size) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ map: _glowTex, vertexColors: true, size, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  p.frustumCulled = false;
  return p;
}
function _makeGlow() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
// Atolla : une ombrelle basse et un cône de tentacules, l'axe sur +Z (le nez des bêtes, vers le haut quand elles montent) ;
// son anneau (TorusGeometry, dans le plan XY) prend la même matrice et ceint l'ombrelle.
function _atolla() {
  const dome = new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.45, 1).toNonIndexed();
  const cone = new THREE.ConeGeometry(0.8, 1.6, 10, 1, true).rotateX(Math.PI).translate(0, -0.8, 0).toNonIndexed();
  return mergeGeometries([dome, cone]).rotateX(Math.PI / 2);
}
// Le siphonophore géant : une chaîne de perles lumineuses de 250 u qui monte lentement dans le vide, à gauche.
function _siphBuild(g, t) {
  _f.copy(g.tan).setY(0).normalize();
  const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.6, 10, 6), new THREE.MeshBasicMaterial({ color: 0xBFB4FF, fog: false }), SIPH_N);
  im.frustumCulled = false;
  const gp = new Float32Array(SIPH_N * 3), gc = new Float32Array(SIPH_N * 3);
  for (let i = 0; i < SIPH_N; i++) _c.setHex(0x8F7FFF).toArray(gc, i * 3);
  const glow = _points(gp, gc, 6);
  _siph = { im, glow, gp, t, base: g.pos.clone().addScaledVector(g.right, SIPH_LAT).addScaledVector(_f, SIPH_AHEAD) };
  _add(im, glow);
}

// Abattue (combat.js) : elle éclate en lumière, et l'eau s'éclaire un instant.
function _killed(tgt) {
  tgt.dead = true;
  floraBurst(tgt.pos, [tgt.col, 0xFFFFFF], { n: 14, speed: 9, petals: false, dust: true });
  migrationFlash = Math.min(1, migrationFlash + FLASH_KILL);
}

// Retourne true si une bête est passée sur la sonde cette image.
export function updateMigration(dt, t, dist, playerPos, beat) {
  if (!_path) return false;
  if (t < _lastT - 0.5) for (const r of _risers) { r.tgt.dead = false; if (r.aim) r.tgt.hull = HUNT_HULL; }
  _lastT = t;
  migrationFlash = Math.max(0, migrationFlash - dt * FLASH_DECAY);
  const on = t > _on[0] && t < _on[1];
  for (const o of _objs) o.visible = on;
  if (!on) { for (const r of _risers) r.tgt.alive = false; return false; }

  let hit = false;
  const g = _path.getAt(dist);
  _fwd.copy(g.tan).setY(0).normalize();
  for (const name in KINDS) KINDS[name].n = 0;
  for (const r of _risers) {
    const u = t - r.t, T = r.tgt;
    if (T.dead || u <= -r.rise || u > PAST_T + 0.5) { T.alive = false; r.pr = null; continue; }
    if (r.aim) {
      // La baudroie : son poste suit la sonde ; elle y monte du fond, guette en regardant la sonde, puis fonce en
      // accélérant là où était la sonde au départ de la charge, et file au-delà.
      _a.copy(g.right).multiplyScalar(r.lat).addScaledVector(_fwd, r.a); _a.y += RIDE + HOVER_H;
      const uc = u + CHARGE;
      if (uc < 0) {
        r.aim.copy(playerPos).sub(g.pos);
        _a.y += Math.sin(t * 2 + r.ph) * 0.6 - HOVER_DROP * (1 - Math.min(1, (u + r.rise) / APPROACH)) ** 2;
        _dir.copy(r.aim).sub(_a);
        T.pos.copy(g.pos).add(_a);
      } else {
        _dir.copy(r.aim).sub(_a);
        const len = _dir.length(), k = Math.min(1, uc / CHARGE);
        T.pos.copy(g.pos).add(_a.lerp(r.aim, k * k)).addScaledVector(_dir, u > 0 ? 2 * u / CHARGE : 0);
        _dir.divideScalar(len || 1);
      }
    } else {
      T.pos.copy(r.base); T.pos.y += r.vr * u;
      T.pos.x += Math.sin(t * r.sw * 2 + r.ph) * 0.6; T.pos.z += Math.cos(t * r.sw * 1.7 + r.ph) * 0.6;
    }
    // Contact balayé entre deux images, testé encore l'image où elle sort : elle croise la sonde à ~45 u/s, une image
    // longue la ferait passer au travers.
    const K = KINDS[r.kind];
    _f.copy(T.pos).sub(playerPos);
    const near = r.pr ? _segDist(r.pr, _f) : _f.length();
    (r.pr ??= new THREE.Vector3()).copy(_f);
    if (near < HIT_R + K.s * 0.4) {
      T.dead = true; T.alive = false; r.pr = null; hit = true;
      floraBurst(T.pos, [0xFF4060, 0xFFFFFF], { n: 20, speed: 10, petals: false, dust: true });
      continue;
    }
    T.alive = u < PAST_T;
    if (!T.alive) continue;
    const i = K.n++;
    // Le nez vers le haut (le sens de la nage), un peu penché par l'ondulation ; la baudroie, vers la sonde.
    if (r.aim) _Z.copy(_dir.normalize());
    else _Z.set(Math.cos(t * r.sw * 2 + r.ph) * 0.25, 1, -Math.sin(t * r.sw * 1.7 + r.ph) * 0.25).normalize();
    _X.set(1, 0, 0).cross(_Z).normalize(); _Y.crossVectors(_Z, _X);
    const fade = Math.min(1, (u + r.rise) / FADE_T), s = K.s * fade * (r.kind === 'atolla' ? 1 + 0.12 * Math.sin(t * 5 + r.ph) : 1);
    K.im.setMatrixAt(i, _m.makeBasis(_X.multiplyScalar(s), _Y.multiplyScalar(s), _Z.multiplyScalar(s)).setPosition(T.pos));
    if (K.ring) K.ringIM.setMatrixAt(i, _m);
    T.pos.toArray(K.gpos, i * 3); _c.copy(r.col).multiplyScalar(fade).toArray(K.gcol, i * 3);
    if (r.aim) {   // le leurre, pendu devant la tête : il palpite pendant la guette, clignote pendant la charge
      _a.copy(T.pos).addScaledVector(_dir, 1.4 * s).y += 0.6 * s;
      _a.toArray(K.gpos, i * 3);
      _c.multiplyScalar(u + CHARGE > 0 ? (Math.sin(t * 40) > 0 ? 1 : 0.25) : 0.65 + 0.35 * Math.sin(t * 6 + r.ph)).toArray(K.gcol, i * 3);
    }
  }
  for (const name in KINDS) {
    const K = KINDS[name];
    K.im.count = K.n; K.im.instanceMatrix.needsUpdate = true;
    K.glow.geometry.setDrawRange(0, K.n);
    K.glow.geometry.attributes.position.needsUpdate = K.glow.geometry.attributes.color.needsUpdate = true;
    if (K.ring) {   // l'alarme des Atolla : l'anneau et la lueur rouges battent le temps
      K.ringIM.count = K.n; K.ringIM.instanceMatrix.needsUpdate = true;
      K.ringIM.material.color.setRGB(0.5 + 0.5 * beat, 0.08, 0.15);
      K.glow.material.opacity = 0.45 + 0.55 * beat;
    }
  }

  if (_siph) {
    const su = t - _siph.t, vis = su > -14 && su < 8;
    _siph.im.visible = _siph.glow.visible = vis;
    if (vis) {
      for (let i = 0; i < SIPH_N; i++) {
        _a.copy(_siph.base); _a.y += SIPH_VR * su - i * 2.1;
        _a.x += Math.sin(t * 0.8 - i * 0.12) * (2 + i * 0.05); _a.z += Math.cos(t * 0.6 - i * 0.1) * (1 + i * 0.03);
        _siph.im.setMatrixAt(i, _m.compose(_a, _q.identity(), _s.setScalar(i < 3 ? 2.2 - i * 0.4 : 0.8 + 0.3 * Math.sin(i * 1.7))));
        _a.toArray(_siph.gp, i * 3);
      }
      _siph.im.instanceMatrix.needsUpdate = true; _siph.glow.geometry.attributes.position.needsUpdate = true;
      _siph.glow.material.opacity = 0.6 + 0.4 * Math.sin(t * 3);
    }
  }

  // Le gros de la migration, sous la sonde et à l'écart de la falaise ; la neige suit sa vitesse vue de la caméra.
  const cp = camera.position, { pos, right } = g;
  if (dt > 0) _camVel.lerp(_rel.copy(cp).sub(_lastCam).divideScalar(dt), Math.min(1, dt * 8));
  _lastCam.copy(cp);
  const dp = _deep.geometry.attributes.position.array;
  for (let i = 0; i < DEEP_N * 3; i += 3) {
    dp[i] = playerPos.x - DEEP_X / 2 + _wrap(_deepBase[i] - playerPos.x, DEEP_X);
    dp[i + 1] = playerPos.y - 40 - _wrap(_deepBase[i + 1] - playerPos.y - t * 5, DEEP_Y);
    dp[i + 2] = playerPos.z - DEEP_Z / 2 + _wrap(_deepBase[i + 2] - playerPos.z, DEEP_Z);
    if ((dp[i] - pos.x) * right.x + (dp[i + 2] - pos.z) * right.z > WALL - 3) dp[i + 1] = -1e5;
  }
  _deep.geometry.attributes.position.needsUpdate = true;
  _streaks.visible = t < _fall;
  _rel.set(0, ST_RISE, 0).sub(_camVel).multiplyScalar(0.03);
  const sp = _streaks.geometry.attributes.position.array;
  for (let i = 0, o = 0; i < STREAK_N * 3; i += 3, o += 6) {
    const x = cp.x - ST_X / 2 + _wrap(_stBase[i] - cp.x, ST_X);
    const y = cp.y - ST_Y / 2 + _wrap(_stBase[i + 1] - cp.y + t * ST_RISE, ST_Y);
    const z = cp.z - ST_Z / 2 + _wrap(_stBase[i + 2] - cp.z, ST_Z);
    sp[o] = x; sp[o + 1] = y; sp[o + 2] = z; sp[o + 3] = x - _rel.x; sp[o + 4] = y - _rel.y; sp[o + 5] = z - _rel.z;
  }
  _streaks.geometry.attributes.position.needsUpdate = true;
  return hit;
}

export function disposeMigration() {
  for (const o of _objs) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
  _glowTex?.dispose();
  _objs = []; _risers = []; _siph = null; _deep = _deepBase = _streaks = _stBase = null; _glowTex = null;
  migTargets.length = 0; _path = null; _lastT = -1; migrationFlash = 0;
}
