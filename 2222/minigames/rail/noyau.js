// Le Noyau : le noyau filaire du ciel d'Espace, seul boss du morceau, qui revient
// (décision du 02/11). Il traverse le ciel à l'ouverture, hors d'atteinte ; descend
// avec ses électrons, qu'on abat un à un, puis remonte entamé ; revient au drop 2
// sans eux : ses coques tombent une à une, chacune tire des anneaux sur le
// temps ; ne reste que son cœur, petit et rapide, qui tourne autour de la piste ;
// il explose sur le premier temps de la fin, abattu ou non.
//
// Partition : liste `noyau` du fichier de cues, { bar, beat?, pose, dur? (temps), phase?, fire?, explode? }
//   pose   — 'pass' (traverse le ciel) | 'sky' (au fond du ciel) | 'fight' (devant la sonde) | 'orbit' (autour de la piste)
//   phase  — 'armor' (électrons) | 'shells' (coques) | 'heart' (cœur) : ce qu'on peut abattre jusqu'au repère suivant
//   fire   — un tir (une salve, un anneau) tous les `fire` temps pendant la phase
// Sa position ne dépend que du temps du morceau ; ce qu'on lui a arraché, de la partie.
import * as THREE from 'three';
import { scene } from '../../world.js';
import { fireBolt, burst } from '../railshooter/shots.js';
import { playTone } from '../../audio/sfx.js';

const SKY_OFF   = new THREE.Vector3(-60, 85, -150);   // là où le ciel d'Espace le montrait, depuis le joueur
const SKY_SCALE = 38;
const FIGHT_S   = 7;
const ELEC_HULL = 2, SHELL_HULL = 14, HEART_HULL = 12;
// Électrons : 3 orbites inclinées de 4, autour de la coque extérieure (rayon 1, repère du Noyau).
// En fil de fer comme le reste : des plaques pleines juraient dans le monde filaire (retour du 03/11).
const ORBITS = [[1.45, 0.0, 0.0, 1.1], [1.6, 1.05, 0.5, -0.8], [1.75, -1.05, -0.4, 0.65]];   // rayon, inclinaisons x / z, vitesse (rad/s)
const ELEC_PER = 4;
const TRAIL_N  = 14, TRAIL_A = 1.1;   // traînée : segments, arc couvert derrière l'électron (rad)
const SHELL_R   = [1.0, 0.8, 0.6];
const RING_N    = [5, 6, 7];      // tirs par anneau, coque par coque
const RING_R    = 4.5;
const COL_A = 0xFF2FC8, COL_B = 0x22DDFF, COL_ELEC = 0xBFF6FF, COL_HEART = 0xFFFFFF;

let _group = null, _shells = [], _heartMesh = null, _elecIM = null, _orbitLines = [], _trails = null, _path = null;
const _elecCol = new THREE.Color();
let _keys = [], _beatLen = 0.5, _exploded = false, _explodeT = Infinity;
let _orbitQ = [], _shellIdx = 0;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _prev = new THREE.Vector3(), _vel = new THREE.Vector3();
const _dummy = new THREE.Object3D();

// Cibles pour le combat (railshooter/combat.js) : vivantes seulement pendant leur phase.
export const noyauTargets = [];
let _elecs = [], _shellT = [], _heart = null;

const _ease = u => u * u * (3 - 2 * u);

function _target(hull, value, col) {
  const t = { kind: 'opp', alive: false, pos: new THREE.Vector3(), col, hull, hull0: hull, value };
  t.onKill = () => noyauKilled(t);
  noyauTargets.push(t);
  return t;
}

export function initNoyau(path, cues, toT, beatLen) {
  disposeNoyau();
  _path = path; _beatLen = beatLen;
  _keys = (cues ?? []).map(c => ({ ...c, t: toT(c.bar, c.beat) })).sort((x, y) => x.t - y.t);
  _keys.forEach((k, i) => { k.end = _keys[i + 1]?.t ?? Infinity; });
  _explodeT = _keys.find(k => k.explode)?.t ?? Infinity;

  _group = new THREE.Group();
  _shells = SHELL_R.map((r, i) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, i === 0 ? 1 : 0),
      new THREE.MeshBasicMaterial({ color: i % 2 ? COL_B : COL_A, wireframe: true, transparent: true, opacity: 0.85, fog: false }));
    _group.add(m);
    return m;
  });
  _heartMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.3),
    new THREE.MeshBasicMaterial({ color: COL_HEART, fog: false }));
  _group.add(_heartMesh);
  // Électrons et leurs orbites (tracées en traits fins).
  _orbitQ = ORBITS.map(([R, ax, az]) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(ax, 0, az));
    const pts = Array.from({ length: 64 }, (_, k) => new THREE.Vector3(Math.cos(k / 64 * Math.PI * 2) * R, 0, Math.sin(k / 64 * Math.PI * 2) * R).applyQuaternion(q));
    const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: COL_B, transparent: true, opacity: 0.22, fog: false }));
    _group.add(line); _orbitLines.push(line);
    return q;
  });
  // 42 faces : l'icosaèdre subdivisé en avait 80, trop chargé à cette taille (retour du 03/11).
  _elecIM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 7, 4),
    new THREE.MeshBasicMaterial({ color: COL_ELEC, wireframe: true, fog: false }), ORBITS.length * ELEC_PER);
  _elecIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _group.add(_elecIM);
  // Traînées : un arc d'orbite derrière chaque électron, qui s'éteint vers l'arrière (additif : noir = invisible).
  const n = ORBITS.length * ELEC_PER * TRAIL_N * 2;
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  _trails = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  _trails.frustumCulled = false;
  _group.add(_trails);
  scene.add(_group);

  _elecs = Array.from({ length: ORBITS.length * ELEC_PER }, () => _target(ELEC_HULL, 40, COL_ELEC));
  _shellT = SHELL_R.map((_, i) => _target(SHELL_HULL, 300, i % 2 ? COL_B : COL_A));
  _heart  = _target(HEART_HULL, 1000, COL_HEART);
  resetNoyau();
}

// Après un saut dans le morceau : tout ce qu'on lui avait arraché repousse.
export function resetNoyau() {
  _exploded = false; _shellIdx = 0;
  for (const t of noyauTargets) { t.alive = false; t.hull = t.hull0; }
  for (const p of _elecs) p.dead = false;
  for (const s of _shellT) s.dead = false;
  _heart.dead = false;
  _shells.forEach(m => { m.visible = true; });
  _heartMesh.visible = true;
  _group.visible = true;
  _fired = -1;
}
let _fired = -1;

// Position d'une pose au temps t, autour du repère de la sonde (dist).
function _poseAt(k, t, dist, playerPos, out) {
  switch (k.pose) {
    case 'pass': {
      const u = Math.min(1, (t - k.t) / Math.max(0.01, k.end - k.t));
      // Assez bas pour le plan large de l'ouverture, qui plonge sur la piste : plus haut, il passait au-dessus du cadre.
      const { pos, right } = _path.getAt(dist + 110);
      return [out.copy(pos).addScaledVector(right, -130 + 260 * u).setY(pos.y + 20), 14];
    }
    case 'fight': {
      const { pos, right } = _path.getAt(dist + 42);
      return [out.copy(pos).addScaledVector(right, Math.sin(t * 0.8) * 6).setY(pos.y + 10 + Math.sin(t * 1.3) * 2), FIGHT_S];
    }
    case 'orbit': {
      const a = t * 2.2, { pos, right } = _path.getAt(dist + 28);
      return [out.copy(pos).addScaledVector(right, Math.cos(a) * 14).setY(pos.y + 6 + Math.sin(a) * 8), FIGHT_S];
    }
    default: return [out.copy(playerPos).add(SKY_OFF), SKY_SCALE];
  }
}

// Phase en cours : celle du dernier repère qui en a une, jusqu'au repère suivant.
function _phase(t) {
  let k = null;
  for (const x of _keys) if (x.t <= t) k = x;
  return k && k.phase && t < k.end ? k : null;
}

// Les tirs passent par shots.js, les dégâts par combat.js.
export function updateNoyau(dt, t, dist, playerPos, playerVel, beat) {
  if (!_group) return;
  if (t >= _explodeT && !_exploded) _explode(true);
  if (_exploded) { for (const x of noyauTargets) x.alive = false; return; }

  let i = -1;
  while (i + 1 < _keys.length && _keys[i + 1].t <= t) i++;
  const k = _keys[Math.max(0, i)];
  const prevK = _keys[i - 1] ?? k;
  const [to, sTo] = _poseAt(k, t, dist, playerPos, _a);
  const [from, sFrom] = i <= 0 ? [_a, sTo] : _poseAt(prevK, t, dist, playerPos, _b);
  const e = i < 0 ? 1 : _ease(Math.min(1, k.dur ? (t - k.t) / (k.dur * _beatLen) : 1));
  _prev.copy(_group.position);
  _group.position.copy(from).lerp(to, e);
  _vel.copy(_group.position).sub(_prev).divideScalar(Math.max(dt, 1e-3));
  _group.scale.setScalar((sFrom + (sTo - sFrom) * e) * (1 + beat * 0.04));
  _group.rotation.set(t * 0.15, t * 0.4, 0);
  _group.updateMatrixWorld();

  // Électrons : en orbite tant qu'on ne les a pas abattus et qu'on n'est pas au drop 2. Pas de
  // pulsation sur le temps (elle les faisait sautiller sur leur orbite) ; leur couleur glisse
  // du cyan au magenta par le vert et l'or au fil du morceau.
  const ph = _phase(t), naked = _keys.some(x => x.phase === 'shells' && x.t <= t);
  const u = Math.min(1, t / (_explodeT < Infinity ? _explodeT : 200));
  _elecCol.setHSL(((0.52 - 0.67 * u) % 1 + 1) % 1, 0.9, 0.72);
  _elecIM.material.color.copy(_elecCol);
  const _elecHex = _elecCol.getHex();
  for (const l of _orbitLines) { l.visible = !naked; l.material.color.copy(_elecCol); }
  const tp = _trails.geometry.attributes.position.array, tc = _trails.geometry.attributes.color.array;
  for (let p = 0; p < _elecs.length; p++) {
    const o = Math.floor(p / ELEC_PER), [R, , , w] = ORBITS[o];
    const a = (p % ELEC_PER) / ELEC_PER * Math.PI * 2 + t * w;
    const on = !_elecs[p].dead && !naked;
    _dummy.position.set(Math.cos(a) * R, 0, Math.sin(a) * R).applyQuaternion(_orbitQ[o]);
    _dummy.rotation.set(t * 3, t * 2, 0);
    _dummy.scale.setScalar(on ? 1 : 0);
    _dummy.updateMatrix();
    _elecIM.setMatrixAt(p, _dummy.matrix);
    _elecs[p].pos.copy(_dummy.position).applyMatrix4(_group.matrixWorld);
    _elecs[p].alive = on && ph?.phase === 'armor' && e > 0.7;
    _elecs[p].col = _elecHex;
    for (let j = 0; j < TRAIL_N; j++) {
      for (let h = 0; h < 2; h++) {
        const b = a - Math.sign(w) * (j + h) / TRAIL_N * TRAIL_A, k = ((p * TRAIL_N + j) * 2 + h) * 3;
        _b.set(Math.cos(b) * R, 0, Math.sin(b) * R).applyQuaternion(_orbitQ[o]);
        const f = on ? (1 - (j + h) / TRAIL_N) ** 1.5 : 0;
        tp[k] = _b.x; tp[k + 1] = _b.y; tp[k + 2] = _b.z;
        tc[k] = _elecCol.r * f; tc[k + 1] = _elecCol.g * f; tc[k + 2] = _elecCol.b * f;
      }
    }
  }
  _elecIM.instanceMatrix.needsUpdate = true;
  _trails.geometry.attributes.position.needsUpdate = true;
  _trails.geometry.attributes.color.needsUpdate = true;

  // Coques puis cœur : une seule cible à la fois, au centre.
  const shellsOn = ph?.phase === 'shells' && e > 0.7;
  while (_shellIdx < _shellT.length && _shellT[_shellIdx].dead) _shellIdx++;
  _shellT.forEach((s, j) => {
    s.pos.copy(_group.position);
    s.alive = shellsOn && j === _shellIdx;
  });
  _heart.pos.copy(_group.position);
  _heart.alive = ph?.phase === 'heart' && !_heart.dead;
  // Au cœur nu, les coques restantes tombent sans rien rapporter.
  if (ph?.phase === 'heart') _shells.forEach(m => { m.visible = false; });

  if (ph?.fire) _fire(ph, t, playerPos, playerVel);
}

function _fire(ph, t, playerPos, playerVel) {
  const n = Math.floor((t - ph.t) / (ph.fire * _beatLen));
  if (n === _fired || t - ph.t < 2 * _beatLen) return;
  _fired = n;
  if (ph.phase === 'armor') {
    const alive = _elecs.filter(p => p.alive);
    if (!alive.length) return;
    fireBolt(alive[n % alive.length].pos, playerPos, playerVel, alive[0].col, _vel);
  } else if (ph.phase === 'shells') {
    if (!_shellT[_shellIdx]?.alive) return;
    const N = RING_N[_shellIdx];
    // Anneau autour de la sonde : rester au centre ou en sortir, selon la coque.
    for (let j = 0; j < N; j++) {
      const a = j / N * Math.PI * 2 + n * 0.4;
      _b.set(playerPos.x + Math.cos(a) * RING_R, playerPos.y + Math.sin(a) * RING_R, playerPos.z);
      fireBolt(_group.position, _b, playerVel, _shellT[_shellIdx].col, _vel);
    }
    if (_shellIdx > 0) fireBolt(_group.position, playerPos, playerVel, COL_HEART, _vel);
  } else if (ph.phase === 'heart' && _heart.alive) {
    fireBolt(_group.position, playerPos, playerVel, COL_HEART, _vel);
  }
}

// onKill des cibles (combat.js) : un électron abattu, une coque qui tombe, le cœur qui meurt.
function noyauKilled(tgt) {
  if (_elecs.includes(tgt)) { tgt.dead = true; return; }
  const j = _shellT.indexOf(tgt);
  if (j >= 0) {
    tgt.dead = true;
    _shells[j].visible = false;
    burst(_group.position, tgt.col, 90, 34);
    playTone(90, { dur: 0.6, vol: 0.18, type: 'sawtooth', to: 30, cutoff: 900 });
    return;
  }
  if (tgt === _heart) { tgt.dead = true; _explode(false); }
}

function _explode(timeout) {
  _exploded = true;
  _group.visible = false;
  burst(_group.position, COL_HEART, 160, 46);
  burst(_group.position, COL_A, 90, 30);
  playTone(60, { dur: 1.4, vol: 0.22, type: 'sawtooth', to: 20, cutoff: 700 });
  if (timeout) for (const x of noyauTargets) x.alive = false;
}

export function disposeNoyau() {
  if (_group) {
    scene.remove(_group);
    _group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  }
  _group = null; _shells = []; _heartMesh = null; _elecIM = null; _orbitLines = []; _trails = null; _path = null;
  noyauTargets.length = 0; _elecs = []; _shellT = []; _heart = null;
}
