import * as THREE from 'three';
import { scene, camera, renderer } from '../../world.js';

// Retours visuels de l'Observatoire : tirs, impacts, morts, ondes de choc, pose
// et amélioration, capacités. Cinq couches, CHACUNE un seul InstancedMesh (règle
// d'instancing — jamais un Mesh ni une géométrie par tir) :
//   particules  éclats qui retombent          rayons   traits lumineux (tirs, piliers)
//   anneaux     ondes de choc au sol           flashs   sphères de lumière qui gonflent
// Les quatre dernières sont ADDITIVES : sur fond sombre, « fondre » = tendre vers
// le noir, donc pas de transparence à trier et un rendu lumineux. Tout est créé à
// l'entrée en partie (warm) — créer un mesh à la volée recompile un shader en
// pleine vague, et c'est exactement ce qui saccadait.
const MAX_PART = 260, MAX_BEAM = 100, MAX_RING = 60, MAX_FLASH = 120;
const GRAVITY  = 9;

const _tmp = new THREE.Vector3(), _tmp2 = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _scale = new THREE.Vector3();
const _col = new THREE.Color();
const _Z = new THREE.Vector3(0, 0, 1);
const _ID = new THREE.Quaternion();

// À grande vitesse de jeu, les effets vivent moins longtemps : cinq fois plus
// d'événements par seconde réelle sinon, et les couches saturent.
let _speed = 1;
export function setFxSpeed(s) { _speed = Math.max(1, Math.min(s, 3)); }
const L = life => life / _speed;

let _parts = null, _beams = null, _rings = null, _flashes = null;
let _pi = [], _bi = [], _ri = [], _fi = [];

function _layer(geo, max, additive) {
  const mat = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, opacity: additive ? 1 : 0.95,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; // les instances bougent, la boîte englobante d'origine ne dit rien
  mesh.setColorAt(0, _col.setHex(0xFFFFFF)); // l'attribut existe dès le départ : pas de recompilation à la 1re utilisation
  mesh.count = 0;
  scene.add(mesh);
  return mesh;
}

function _build() {
  if (_parts) return;
  _parts   = _layer(new THREE.OctahedronGeometry(1, 0), MAX_PART, true);
  _beams   = _layer(new THREE.BoxGeometry(1, 1, 1), MAX_BEAM, true);
  _rings   = _layer(new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2), MAX_RING, true);
  _flashes = _layer(new THREE.IcosahedronGeometry(1, 1), MAX_FLASH, true);
}

// Construit tout de suite (appelé à l'entrée en partie) ET précompile les
// shaders : sinon le premier tir de la première vague les compile en pleine
// action — la seule image lente qu'on mesurait (~150 ms) en début de partie.
export function warm() {
  _build();
  renderer.compile(scene, camera);
}

function _put(mesh, i, pos, quat, scl, color, k) {
  _m.compose(pos, quat, scl);
  mesh.setMatrixAt(i, _m);
  mesh.setColorAt(i, _col.setHex(color).multiplyScalar(k));
}

// ── PRIMITIVES ───────────────────────────────────────────────────────────────

// Gerbe d'éclats. opts : up (élan vertical), gravity, y0 (hauteur de départ).
export function burst(x, z, color, count = 7, speed = 4, size = 0.13, life = 0.55, opts = {}) {
  _build();
  const { up = 1, gravity = GRAVITY, y0 = 0.7 } = opts;
  for (let i = 0; i < count && _pi.length < MAX_PART; i++) {
    const a = Math.random() * Math.PI * 2, r = 0.4 + Math.random() * 0.6;
    _pi.push({
      x, y: y0 + Math.random() * 0.4, z,
      vx: Math.cos(a) * speed * r, vy: (2 + Math.random() * speed * 0.6) * up, vz: Math.sin(a) * speed * r,
      g: gravity, life: L(life), max: L(life) * (0.7 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.8), color,
    });
  }
}

// Trait lumineux de a à b ({x,y,z}). Il se rétrécit et s'éteint sur `life`.
export function beam(a, b, color, width = 0.16, life = 0.16) {
  _build();
  if (_bi.length >= MAX_BEAM) _bi.shift();
  _bi.push({ a: { x: a.x, y: a.y, z: a.z }, b: { x: b.x, y: b.y, z: b.z }, color, w: width, life: L(life), max: L(life) });
}

// Onde de choc au sol : un anneau qui s'élargit de r0 à r1 en ralentissant.
export function ring(x, z, color, r0, r1, life = 0.4, y = 0.09) {
  _build();
  if (_ri.length >= MAX_RING) _ri.shift();
  _ri.push({ x, y, z, r0, r1, color, life: L(life), max: L(life) });
}

// Sphère de lumière : gonfle vite puis s'éteint (flash de tir, d'impact, de mort).
export function flash(x, y, z, color, size = 1, life = 0.22) {
  _build();
  if (_fi.length >= MAX_FLASH) _fi.shift();
  _fi.push({ x, y, z, color, size, life: L(life), max: L(life) });
}

// Colonne de lumière verticale (pose, amélioration).
export function pillar(x, z, color, height = 7, width = 0.7, life = 0.5) {
  beam({ x, y: 0, z }, { x, y: height, z }, color, width, life);
}

// ── ÉVÉNEMENTS COMPOSÉS ──────────────────────────────────────────────────────
// Un tir : bouche (flash + étincelles), trait en deux couches (halo coloré + cœur
// blanc), impact (flash + éclats). `big` pour un obus.
export function shot(from, to, color, big = false) {
  const a = { x: from.x, y: 1.55, z: from.z }, b = { x: to.x, y: 0.7, z: to.z };
  beam(a, b, color, big ? 0.34 : 0.2, big ? 0.22 : 0.15);
  beam(a, b, 0xFFFFFF, big ? 0.13 : 0.07, big ? 0.16 : 0.1);
  flash(a.x, a.y, a.z, color, big ? 0.9 : 0.55, 0.12);
  flash(b.x, b.y, b.z, 0xFFFFFF, big ? 0.7 : 0.4, 0.1);
  burst(b.x, b.z, color, big ? 6 : 3, big ? 4.5 : 3, 0.1, 0.35);
}

// Explosion d'un obus de zone : onde jusqu'au rayon réel + éclats + flash.
export function blast(x, z, color, radius) {
  ring(x, z, color, 0.4, radius, 0.38);
  ring(x, z, 0xFFFFFF, 0.2, radius * 0.6, 0.22);
  flash(x, 0.8, z, color, radius * 0.45, 0.28);
  burst(x, z, color, 10, 5.5, 0.14, 0.5);
}

// Pouls d'un Brouilleur : onde lente qui couvre toute sa portée.
export function pulse(x, z, color, radius) {
  ring(x, z, color, 0.6, radius, 0.7);
  flash(x, 1.1, z, color, 0.7, 0.2);
}

// Une tourelle touche le sol (pose).
export function landing(x, z, color) {
  ring(x, z, color, 0.5, 3.4, 0.45);
  ring(x, z, 0xFFFFFF, 0.3, 2.0, 0.28);
  pillar(x, z, color, 5, 0.9, 0.35);
  flash(x, 0.5, z, color, 1.5, 0.25);
  burst(x, z, color, 14, 5, 0.12, 0.6, { y0: 0.2 });
}

// Amélioration : colonne dorée, onde, étincelles qui montent.
export function levelUp(x, z, color) {
  pillar(x, z, 0xFFD98A, 9, 0.8, 0.6);
  ring(x, z, 0xFFD98A, 0.4, 3.0, 0.5);
  ring(x, z, color, 0.4, 2.0, 0.4);
  flash(x, 1.2, z, 0xFFE9B0, 1.7, 0.3);
  burst(x, z, 0xFFD98A, 16, 2.6, 0.11, 0.9, { up: 2.2, gravity: 3 });
}

// Un ennemi sort d'une porte.
export function spawnPop(x, z, color) {
  ring(x, z, color, 0.3, 2.4, 0.42);
  flash(x, 0.9, z, color, 1.0, 0.25);
}

// Mort d'un ennemi. Les gros éclatent en grand ; un boss, en très grand.
export function deathPop(x, z, color, scale = 1, boss = false) {
  flash(x, 0.7 * scale, z, color, 1.25 * scale, boss ? 0.5 : 0.24);
  flash(x, 0.7 * scale, z, 0xFFFFFF, 0.7 * scale, 0.12);
  ring(x, z, color, 0.2, (boss ? 7 : 1.9) * Math.max(0.8, scale), boss ? 0.7 : 0.36);
  burst(x, z, color, boss ? 40 : 6 + Math.round(scale * 4), boss ? 8 : 4.2, boss ? 0.3 : 0.13, boss ? 1 : 0.55);
  if (boss) { ring(x, z, 0xFFFFFF, 0.5, 11, 0.9); pillar(x, z, color, 14, 2, 0.8); }
}

// Fin de vague tenue : onde dorée qui part de la base et balaye toute la plaza.
export function waveClear(x, z) {
  ring(x, z, 0xFFD98A, 2, 34, 1.0);
  ring(x, z, 0xFFFFFF, 2, 26, 0.7);
  flash(x, 1.5, z, 0xFFE9B0, 3, 0.5);
  burst(x, z, 0xFFD98A, 30, 7, 0.14, 1.1, { up: 1.6, gravity: 4, y0: 1.5 });
}

// Partie gagnée : fontaine d'éclats dorés et d'ondes, en trois temps.
export function victory(x, z) {
  waveClear(x, z);
  setTimeout(() => { ring(x, z, 0xFFD98A, 2, 40, 1.2); burst(x, z, 0xFFFFFF, 40, 9, 0.16, 1.4, { up: 2, gravity: 3, y0: 2 }); }, 260);
  setTimeout(() => { ring(x, z, 0x9FE8FF, 2, 36, 1.0); burst(x, z, 0xFFD98A, 40, 8, 0.15, 1.4, { up: 2.4, gravity: 3, y0: 2 }); }, 560);
}

// Partie perdue : la base éclate en rouge.
export function defeat(x, z) {
  ring(x, z, 0xFF5A48, 2, 38, 1.1);
  ring(x, z, 0xFFFFFF, 2, 22, 0.5);
  flash(x, 2, z, 0xFF6B5A, 5, 0.7);
  burst(x, z, 0xFF6B5A, 50, 10, 0.2, 1.2, { up: 1.8, gravity: 5, y0: 1.5 });
}

// Capacités du joueur : chacune a sa signature, à l'échelle de son rayon.
export function abilityCast(id, x, z, color, radius) {
  if (id === 'impulse') {
    ring(x, z, color, 0.5, radius * 1.05, 0.4);
    ring(x, z, 0xFFFFFF, 0.5, radius * 0.7, 0.26);
    flash(x, 1, z, color, 2.2, 0.3);
    burst(x, z, color, 28, radius * 1.5, 0.16, 0.5, { up: 0.5, gravity: 7 });
  } else if (id === 'freeze') {
    ring(x, z, color, 0.5, radius, 0.7);
    ring(x, z, 0xFFFFFF, 0.5, radius * 0.6, 0.45);
    flash(x, 1, z, color, 2, 0.4);
    burst(x, z, 0xE6FAFF, 26, radius * 0.9, 0.12, 1.1, { up: 1.2, gravity: 1.2 });
  } else if (id === 'overclock') {
    ring(x, z, color, 0.5, radius, 0.6);
    flash(x, 1, z, color, 1.6, 0.3);
  } else if (id === 'cashflow') {
    flash(x, 1.2, z, color, 2, 0.4);
    ring(x, z, color, 0.5, 4.5, 0.6);
    // Pluie de pièces : elles naissent en hauteur et retombent.
    burst(x, z, 0xFFD27A, 34, 3.2, 0.13, 1.3, { up: -0.2, gravity: 4, y0: 6 });
  }
}

// Étincelles autour d'une tourelle surcadencée.
export function overclockSpark(x, z, color) {
  ring(x, z, color, 0.4, 2.4, 0.5);
  burst(x, z, color, 9, 2.4, 0.1, 0.8, { up: 2, gravity: 3 });
}

// ── MISE À JOUR ──────────────────────────────────────────────────────────────
// Écrit une couche : retire les éléments expirés, puis pose matrice et couleur.
function _run(mesh, list, dt, place) {
  let n = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    list[i].life -= dt;
    if (list[i].life <= 0) { list[i] = list[list.length - 1]; list.pop(); }
  }
  for (const it of list) { place(it, n++); }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

export function updateFx(dt) {
  if (!_parts) return;

  _run(_parts, _pi, dt, (p, n) => {
    p.vy -= p.g * dt;
    p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt;
    if (p.y <= 0.05) { p.vx *= 0.6; p.vz *= 0.6; p.vy = 0; } // se pose et glisse
    // Rétrécit jusqu'à disparaître.
    _scale.setScalar(p.size * Math.min(1, p.life / p.max));
    _put(_parts, n, _tmp.set(p.x, p.y, p.z), _ID, _scale, p.color, 1);
  });

  _run(_beams, _bi, dt, (b, n) => {
    const k = Math.max(0, b.life / b.max);
    _tmp.set(b.b.x - b.a.x, b.b.y - b.a.y, b.b.z - b.a.z);
    const len = _tmp.length();
    _q.setFromUnitVectors(_Z, _tmp.normalize());
    _scale.set(b.w * (0.3 + 0.7 * k), b.w * (0.3 + 0.7 * k), len);
    _tmp2.set((b.a.x + b.b.x) / 2, (b.a.y + b.b.y) / 2, (b.a.z + b.b.z) / 2);
    _put(_beams, n, _tmp2, _q, _scale, b.color, k);
  });

  _run(_rings, _ri, dt, (r, n) => {
    const p = 1 - r.life / r.max, e = 1 - Math.pow(1 - p, 3);
    _scale.setScalar(Math.max(0.01, r.r0 + (r.r1 - r.r0) * e));
    _put(_rings, n, _tmp.set(r.x, r.y, r.z), _ID, _scale, r.color, Math.pow(1 - p, 1.3));
  });

  _run(_flashes, _fi, dt, (f, n) => {
    const p = 1 - f.life / f.max, e = 1 - Math.pow(1 - p, 2);
    _scale.setScalar(f.size * (0.3 + 0.7 * e));
    _put(_flashes, n, _tmp.set(f.x, f.y, f.z), _ID, _scale, f.color, Math.pow(1 - p, 1.6));
  });
}

export function clearFx() {
  _pi.length = _bi.length = _ri.length = _fi.length = 0;
  for (const m of [_parts, _beams, _rings, _flashes]) if (m) m.count = 0;
}

export function disposeFx() {
  for (const m of [_parts, _beams, _rings, _flashes]) {
    if (!m) continue;
    scene.remove(m); m.geometry.dispose(); m.material.dispose(); m.dispose();
  }
  _parts = _beams = _rings = _flashes = null;
  _pi.length = _bi.length = _ri.length = _fi.length = 0;
}

// Position écran (pixels) d'un point du monde, pour un chiffre flottant.
// visible = faux si le point est derrière la caméra ou hors de l'écran.
export function screenPos(x, y, z) {
  _tmp.set(x, y, z).project(camera);
  return {
    x: (_tmp.x * 0.5 + 0.5) * innerWidth,
    y: (-_tmp.y * 0.5 + 0.5) * innerHeight,
    visible: _tmp.z < 1 && Math.abs(_tmp.x) < 1.05 && Math.abs(_tmp.y) < 1.05,
  };
}
