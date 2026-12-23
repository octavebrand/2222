// Projectiles et explosions des circuits en mode 'shoot'. Ne connaît ni les
// adversaires ni les drones : une cible est n'importe quel objet { pos, alive }.
//
// Joueur : salve à verrouillage, façon Rez. Les missiles arrivent un par un sur
// les doubles-croches qui suivent le relâché : l'impact tombe dans la musique.
// Ennemis : trait tendu, toujours tiré de devant le joueur, et verrouillable
// comme une cible (on peut l'abattre en vol, comme dans Rez). La 1re version
// avait un mortier tiré de derrière : invisible depuis la caméra de course,
// on se faisait ralentir sans comprendre pourquoi.
import * as THREE from 'three';
import { scene } from '../../world.js';
import { playTone } from '../../audio/sfx.js';
import { isLite } from '../../quality.js';

const MISSILE_N  = 40;    // une super attaque (24) + deux salves pleines peuvent se chevaucher
const TRAIL_N    = 8;
const MIN_FLIGHT = 0.28;  // le 1er missile ne peut pas arriver avant ça
// Missiles plus rapides (vol ÷ speed) et plus gros (× size) : l'hôte et ses objets les règlent
// (mode de tir de l'île). 1 / 1 par défaut, runner et sortie inchangés.
let _mSpeed = 1, _mSize = 1;
export function setMissileMods({ speed = 1, size = 1, tint = 0xFFFFFF } = {}) { _mSpeed = speed; _mSize = size; _mTint = tint; }
let _mTint = 0xFFFFFF;   // couleur des missiles du joueur : les objets du mode de tir de l'île la changent
const LOB_DELAY = 0.3;   // un missile en cloche arrive un peu plus tard
const BOLT_N     = 24;
const BOLT_SPEED = 34;
const BOLT_LIFE  = 3.5;
const BOLT_HIT_R = 1.8;
const BOLT_NEAR_R = 5;
const BOLT_LIVE   = 6;    // tirs ennemis en vol au maximum (mines comprises) : au-delà on ne peut plus tout esquiver
const MINE_LIFE   = 9;
const BLAST_R     = 30;   // un coup encaissé souffle les tirs ennemis dans ce rayon…
const CEASEFIRE   = 1.5;  // …et les ennemis se taisent le temps de l'invulnérabilité    // frôlé : souffle + secousse, sinon un tir raté ne se ressent pas
const SPARK_N    = 600;

let _missiles = [], _sparks = [];
export const enemyBolts = [];   // { kind: 'bolt', pos, alive } : même interface de cible que le reste
let _missileMesh = null, _trailMesh = null, _boltMesh = null, _boltGlow = null, _markMesh = null, _sparkMesh = null;
let _sparkHead = 0;
let _ceasefire = 0;
// Solides qui arrêtent les tirs ennemis, fournis par le niveau (blocs de l'arène
// du grand show) : fn(x, y, z) → vrai dans un solide. Pas remis à zéro par
// initShots/disposeShots : il appartient au niveau, pas à la partie.
let _boltWall = null;
export function setBoltWalls(fn) { _boltWall = fn; }
const _impacts = [];
const _dummy  = new THREE.Object3D();
const _v      = new THREE.Vector3();
// Caméra qui écoute les tirs ennemis (setBoltEar, posée par combat.js à chaque frame).
let _ear = null;
const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _back = new THREE.Vector3();
export function setBoltEar(camera) { _ear = camera; }
const _p0     = new THREE.Vector3();
const _c      = new THREE.Vector3();
const _col    = new THREE.Color();

function _hide(mesh, k) {
  _dummy.position.set(0, -500, 0); _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(0.0001);
  _dummy.updateMatrix(); mesh.setMatrixAt(k, _dummy.matrix);
}

function _im(geo, mat, n) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  for (let k = 0; k < n; k++) _hide(m, k);
  scene.add(m);
  return m;
}

const _additive = (opts = {}) => new THREE.MeshBasicMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...opts });

export function initShots() {
  disposeShots();
  _mSpeed = 1; _mSize = 1;
  _missiles = Array.from({ length: MISSILE_N }, () => ({ active: false, tgt: null, last: new THREE.Vector3(), p0: new THREE.Vector3(), c: new THREE.Vector3(), u: 0,
    t0: 0, t1: 0, side: 0, lift: 0, k: 0, n: 1, mul: 1, gen: 0, lob: false, trail: new Float32Array(TRAIL_N * 3), th: 0, tc: 0 }));
  enemyBolts.length = 0;
  for (let i = 0; i < BOLT_N; i++) enemyBolts.push({ kind: 'bolt', alive: false, col: 0xFF3355, pos: new THREE.Vector3(),
    vx: 0, vy: 0, vz: 0, life: 0, tx: 0, ty: 0, tz: 0, eta: 0, age: 0, mark: false });
  _sparks = Array.from({ length: SPARK_N }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1 }));
  _sparkHead = 0;

  _missileMesh = _im(new THREE.OctahedronGeometry(0.42), new THREE.MeshBasicMaterial({ color: 0xFFFFFF }), MISSILE_N);
  for (let k = 0; k < MISSILE_N; k++) _missileMesh.setColorAt(k, _col.setHex(0xFFFFFF));   // l'attribut doit exister dès le départ (sinon recompilation en pleine partie)
  _trailMesh   = _im(new THREE.SphereGeometry(0.3, 6, 4), _additive({ color: 0x66EEFF, opacity: 0.55 }), MISSILE_N * TRAIL_N);
  // Matériaux blancs : la couleur vient de l'instance, celle du tireur.
  _boltMesh    = _im(new THREE.CapsuleGeometry(0.45, 2.2, 4, 8), new THREE.MeshBasicMaterial(), BOLT_N);
  _boltGlow    = _im(new THREE.SphereGeometry(2.0, 10, 8), _additive({ opacity: 0.45 }), BOLT_N);
  // Cercle d'impact : là où le tir va toucher, à la couleur du tireur. Dessiné
  // par-dessus le décor (le relief de la route ne doit pas le cacher). Réservé
  // aux tirs marqués (mark) : pour tous, l'esquive devenait trop facile (14/10).
  const ringGeo = new THREE.RingGeometry(1.45, 1.8, 32);
  ringGeo.rotateX(-Math.PI / 2);
  _markMesh = _im(ringGeo, _additive({ opacity: 0.85, side: THREE.DoubleSide, depthTest: false }), BOLT_N);
  _markMesh.renderOrder = 5;
  for (let k = 0; k < BOLT_N; k++) {
    _boltMesh.setColorAt(k, _col.setHex(0xFF3355)); _boltGlow.setColorAt(k, _col); _markMesh.setColorAt(k, _col);
  }
  _sparkMesh   = _im(new THREE.TetrahedronGeometry(0.35), _additive({ opacity: 0.95 }), SPARK_N);
  _sparkMesh.setColorAt(0, _col.setHex(0xFFFFFF));
}

// ── SALVE DU JOUEUR ──────────────────────────────────────────────────────────
// s16 / origin : durée d'une double-croche et 1er temps du morceau, pour caler
// chaque impact sur la grille rythmique. origin null : pas de grille (morceau à
// tempo changeant), les impacts s'égrènent tous les s16 à partir du vol minimal.
// opts (mode de tir de l'île) : muls — dégâts × de chaque missile (verrou chargé) ; gen — 0 pour une
// salve du joueur, 1 pour un missile dérivé (ricochet, hydre, hérisson…, qui n'en déclenche pas
// d'autres) ; lob — missiles en cloche (Noix de coco).
// opts.quick : son « horizons » (audio/sfx.js), le premier impact tombe sur la double croche qui suit ; les missiles en
// traînées 2D (setFlatMissiles) n'ont pas besoin du temps de vol minimal des missiles 3D.
export function fireVolley(targets, now, s16, origin, opts = {}) {
  const flight = (opts.quick ? 0.04 : MIN_FLIGHT / _mSpeed) + (opts.lob ? LOB_DELAY : 0);
  const first = origin == null ? now + flight : origin + Math.ceil((now + flight - origin) / s16) * s16;
  const n = targets.length;
  targets.forEach((tgt, k) => {
    const i = _missiles.findIndex(v => !v.active);
    if (i < 0) return;
    const m = _missiles[i];
    m.active = true; m.tgt = tgt; m.last.copy(tgt.pos);
    tgt.inbound = (tgt.inbound ?? 0) + 1;   // missiles en vol vers elle (lockon.js : waitImpact)
    m.t0 = now; m.t1 = first + k * s16;
    m.side = (k % 2 ? 1 : -1) * (3 + (k >> 1) * 1.6) * (opts.lob ? 0.4 : 1);
    m.lift = opts.lob ? 14 + (k % 3) * 1.5 : 4 + (k % 3) * 1.5;
    m.k = k; m.n = n; m.th = 0; m.tc = 0;
    m.mul = opts.muls?.[k] ?? 1; m.gen = opts.gen ?? 0; m.lob = !!opts.lob;
    _missileMesh.setColorAt(i, _col.setHex(m.gen ? 0xFFFFFF : _mTint));
    _missileMesh.instanceColor.needsUpdate = true;
  });
}

// Retourne les impacts de la frame : [{ tgt, k, n }] — tgt peut être mort entre-temps.
// raise : hauteur du départ au-dessus de from (0 quand l'hôte fournit déjà le point de tir).
export function updateMissiles(now, from, yaw, raise = 0.8) {
  _impacts.length = 0;
  if (!_missileMesh) return _impacts;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  for (let i = 0; i < _missiles.length; i++) {
    const m = _missiles[i];
    if (m.active) {
      if (m.tgt.alive) m.last.copy(m.tgt.pos);
      const u = Math.min(1, Math.max(0, (now - m.t0) / (m.t1 - m.t0)));
      // Bézier quadratique : part du joueur, s'écarte en éventail, plonge sur la cible.
      _p0.set(from.x, from.y + raise, from.z);
      _c.set(from.x + fx * 8 + fz * m.side, from.y + m.lift, from.z + fz * 8 - fx * m.side);
      const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
      _v.set(a * _p0.x + b * _c.x + c * m.last.x, a * _p0.y + b * _c.y + c * m.last.y, a * _p0.z + b * _c.z + c * m.last.z);
      m.p0.copy(_p0); m.c.copy(_c); m.u = u;   // la courbe en cours, pour les traînées 2D (lockon.js)
      _v.toArray(m.trail, m.th * 3);
      m.th = (m.th + 1) % TRAIL_N; m.tc = Math.min(TRAIL_N, m.tc + 1);
      _dummy.position.copy(_v); _dummy.rotation.set(now * 9, now * 7, 0); _dummy.scale.setScalar(_mSize);
      _dummy.updateMatrix(); _missileMesh.setMatrixAt(i, _dummy.matrix);
      if (u >= 1) { m.active = false; m.tgt.inbound--; _impacts.push({ tgt: m.tgt, k: m.k, n: m.n, mul: m.mul, gen: m.gen }); }
    }
    if (!m.active) { _hide(_missileMesh, i); m.tc = Math.max(0, m.tc - 2); }
    // Traînée : j = 0 est le point le plus récent ; elle se résorbe par la queue.
    for (let j = 0; j < TRAIL_N; j++) {
      const idx = i * TRAIL_N + j;
      if (j >= m.tc) { _hide(_trailMesh, idx); continue; }
      _dummy.position.fromArray(m.trail, ((m.th - 1 - j + TRAIL_N * 2) % TRAIL_N) * 3);
      _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar((1 - j / TRAIL_N) * _mSize);
      _dummy.updateMatrix(); _trailMesh.setMatrixAt(idx, _dummy.matrix);
    }
  }
  _missileMesh.instanceMatrix.needsUpdate = true;
  _trailMesh.instanceMatrix.needsUpdate = true;
  return _impacts;
}

// Missiles dessinés en traînées 2D par lockon.js (ressenti « horizons » des circuits) : les missiles 3D se cachent.
let _flat = false;
export function setFlatMissiles(on) { _flat = on; if (_missileMesh) _missileMesh.visible = _trailMesh.visible = !on; }
// Les missiles en vol : { p0, c, last } la courbe (départ, contrôle, cible), u l'avancée, k le rang dans la salve.
export const activeMissiles = () => _flat ? _missiles.filter(m => m.active) : [];

// ── TIRS ENNEMIS ─────────────────────────────────────────────────────────────
// Visée prédictive sur une itération : aller tout droit est puni, un écart suffit.
// Un tir prend la couleur de son tireur : on sait d'un coup d'œil d'où il vient.
function _takeBolt(col) {
  if (_ceasefire > 0 || enemyBolts.filter(v => v.alive).length >= BOLT_LIVE) return null;
  const k = enemyBolts.findIndex(v => !v.alive);
  if (k < 0) return null;
  const s = enemyBolts[k];
  s.alive = true; s.near = false; s.col = col; s.doomed = false;
  _boltMesh.setColorAt(k, _col.setHex(col)); _boltGlow.setColorAt(k, _col); _markMesh.setColorAt(k, _col);
  _boltMesh.instanceColor.needsUpdate = true; _boltGlow.instanceColor.needsUpdate = true; _markMesh.instanceColor.needsUpdate = true;
  s.age = 0;
  s.fx = 0; s.fy = 0; s.fz = 0;
  return s;
}

// Sol clair (le glacier) : en additif, un cercle coloré disparaît sur la neige blanche.
export function setBrightGround(on) {
  if (!_markMesh) return;
  _markMesh.material.blending = on ? THREE.NormalBlending : THREE.AdditiveBlending;
  _markMesh.material.needsUpdate = true;
}

// carrier : vitesse { x, z } du tireur, que le tir hérite. Sans elle, un as qui
// roule devant le joueur et tire vers l'arrière envoyait un tir qui se
// rapprochait à 34 + 42 u/s : 0,4 s pour réagir, inesquivable (mesuré le 14/10).
// mark : affiche le cercle d'impact (menaces majeures seulement — les as).
// speed : à pied, vue de haut, 34 u/s laissait 0,3 s pour réagir.
export function fireBolt(from, playerPos, playerVel, col = 0xFF3355, carrier = null, mark = false, speed = BOLT_SPEED) {
  const s = _takeBolt(col);
  if (!s) return;
  s.mark = mark;
  s.fx = from.x; s.fy = from.y; s.fz = from.z;   // d'où il part (Renvoi : il repart frapper son tireur)
  const cx = carrier?.x ?? 0, cz = carrier?.z ?? 0;
  // Visée dans le repère du tireur : le joueur s'y déplace à sa vitesse relative.
  const rx = playerVel.x - cx, rz = playerVel.z - cz;
  const d = from.distanceTo(playerPos);
  const t = d / (speed + Math.hypot(rx, rz));
  _v.set(playerPos.x + rx * t - from.x, playerPos.y + 0.6 - from.y, playerPos.z + rz * t - from.z)
    .setLength(speed);
  s.life = BOLT_LIFE;
  s.pos.copy(from);
  // Point de rencontre visé, pour le cercle d'impact.
  s.tx = playerPos.x + playerVel.x * t; s.ty = playerPos.y; s.tz = playerPos.z + playerVel.z * t;
  s.eta = t;
  s.vx = _v.x + cx; s.vy = _v.y; s.vz = _v.z + cz;
  // Placé dans la stéréo d'après la caméra, et étouffé quand le tireur est derrière : on entend d'où ça vient
  // (16/12 ; le volume seul suivait la distance).
  let pan = 0, cutoff = 1800;
  if (_ear) {
    _ear.matrixWorld.extractBasis(_right, _up, _back);
    _v.subVectors(from, _ear.position).normalize();
    pan = _v.dot(_right) * 0.9;
    if (_v.dot(_back) > 0.2) cutoff = 700;
  }
  playTone(620, { dur: 0.14, vol: 0.09 * Math.max(0.15, 1 - d / 130), type: 'square', to: 240, cutoff, pan });
}

// Mine immobile posée sur la route : à contourner ou à abattre (c'est une cible comme un tir).
export function dropMine(pos, col) {
  const s = _takeBolt(col);
  if (!s) return;
  s.life = MINE_LIFE;
  s.pos.copy(pos);
  s.tx = pos.x; s.ty = pos.y - 0.85; s.tz = pos.z;
  s.eta = Infinity;   // mine : immobile, elle se voit d'elle-même
  s.mark = false;
  s.vx = s.vy = s.vz = 0;
  playTone(300, { dur: 0.2, vol: 0.07, type: 'triangle', to: 180 });
}

// Répit après un coup : sans lui, les tirs déjà en route arrivaient juste après
// l'invulnérabilité, et un coup en appelait un autre.
// Les ennemis se taisent pendant sec secondes (Éclipse, mode de tir de l'île).
export function holdFire(sec) { _ceasefire = Math.max(_ceasefire, sec); }

export function blastBolts(center) {
  _ceasefire = CEASEFIRE;
  for (const b of enemyBolts) if (b.alive && b.pos.distanceTo(center) < BLAST_R) killBolt(b);
}

function killBolt(b) {
  b.alive = false;
  burst(b.pos, b.col, 12, 10);
}

// Frôlement (Renvoi, mode de tir de l'île) : fn(tir) quand un tir arrive près du joueur sur une
// trajectoire qui le manque ; si fn renvoie true, le tir est renvoyé (il disparaît ici).
let _onGraze = null;
export function setBoltGraze(fn) { _onGraze = fn; }
// Distance à laquelle la trajectoire du tir passera du joueur (supposé immobile) ; w : du tir au joueur.
function _missDist(s, wx, wy, wz) {
  const v2 = s.vx * s.vx + s.vy * s.vy + s.vz * s.vz, u = (wx * s.vx + wy * s.vy + wz * s.vz) / (v2 || 1);
  return u <= 0 ? Math.hypot(wx, wy, wz) : Math.hypot(wx - s.vx * u, wy - s.vy * u, wz - s.vz * u);
}

// 'hit' si le joueur est touché cette frame, 'near' s'il est frôlé, sinon null.
export function updateBolts(dt, playerPos) {
  if (!_boltMesh) return null;
  _ceasefire = Math.max(0, _ceasefire - dt);
  let hit = null;
  const py = playerPos.y + 0.6;
  for (let k = 0; k < enemyBolts.length; k++) {
    const s = enemyBolts[k], p = s.pos;
    if (s.alive) {
      p.x += s.vx * dt; p.y += s.vy * dt; p.z += s.vz * dt;
      s.life -= dt; s.age += dt;
      const dx = playerPos.x - p.x, dy = py - p.y, dz = playerPos.z - p.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const moving = s.vx || s.vy || s.vz;
      // Point d'arrivée et mi-parcours : à 20 u/s et faible fps, un pas franchissait un bloc de 2,4 u.
      if (_boltWall && moving && (_boltWall(p.x, p.y, p.z)
          || _boltWall(p.x - s.vx * dt * 0.5, p.y - s.vy * dt * 0.5, p.z - s.vz * dt * 0.5))) {
        s.alive = false;
        burst(p, s.col, 10, 8);
        playTone(160, { dur: 0.08, vol: 0.05, type: 'square', to: 80, cutoff: 900 });
      } else if (s.doomed) {
        // Verrouillé et salve lâchée : il traverse sans toucher, le missile l'abattra.
      } else if (d2 < BOLT_HIT_R * BOLT_HIT_R) {
        s.alive = false; hit = 'hit';
        burst(p, s.col, 14, 10);
      } else if (!s.near && d2 < BOLT_NEAR_R * BOLT_NEAR_R) {
        s.near = true;
        if (_onGraze && moving && _missDist(s, dx, dy, dz) > BOLT_HIT_R && _onGraze(s)) s.alive = false;
        else hit ??= 'near';
      } else if (s.life <= 0) s.alive = false;
    }
    if (s.alive) {
      _dummy.position.copy(p); _dummy.scale.setScalar(1);
      if (s.vx || s.vy || s.vz) {
        _dummy.lookAt(p.x + s.vx, p.y + s.vy, p.z + s.vz);
        _dummy.rotateX(Math.PI / 2);   // la capsule est dans l'axe Y, lookAt aligne Z
      } else {
        _dummy.rotation.set(Math.PI / 2, s.life * 3, 0);   // mine : couchée, qui tourne
        _dummy.scale.setScalar(1.3);
      }
      _dummy.updateMatrix();
      _boltMesh.setMatrixAt(k, _dummy.matrix); _boltGlow.setMatrixAt(k, _dummy.matrix);
    } else { _hide(_boltMesh, k); _hide(_boltGlow, k); }
    // Cercle : se resserre jusqu'à l'instant prévu de l'impact, puis disparaît.
    if (s.alive && s.mark && s.age < s.eta + 0.3) {
      _dummy.position.set(s.tx, s.ty + 0.15, s.tz); _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(s.eta === Infinity ? 1.2 : 1 + 0.8 * Math.max(0, 1 - s.age / s.eta));
      _dummy.updateMatrix(); _markMesh.setMatrixAt(k, _dummy.matrix);
    } else _hide(_markMesh, k);
  }
  _boltMesh.instanceMatrix.needsUpdate = true;
  _boltGlow.instanceMatrix.needsUpdate = true;
  _markMesh.instanceMatrix.needsUpdate = true;
  return hit;
}

// ── ÉCLATS ───────────────────────────────────────────────────────────────────
export function burst(pos, color, n = 28, speed = 20) {
  if (!_sparkMesh) return;
  if (isLite()) n = Math.ceil(n * 0.5);   // mode léger : moitié moins d'éclats
  _col.setHex(color);
  for (let i = 0; i < n; i++) {
    const k = _sparkHead; _sparkHead = (_sparkHead + 1) % SPARK_N;
    const s = _sparks[k];
    _v.randomDirection().multiplyScalar(speed * (0.35 + Math.random() * 0.65));
    s.x = pos.x; s.y = pos.y; s.z = pos.z;
    s.vx = _v.x; s.vy = _v.y; s.vz = _v.z;
    s.max = s.life = 0.45 + Math.random() * 0.5;
    s.s = 0.6 + Math.random() * 1.1;
    _sparkMesh.setColorAt(k, _col);
  }
  _sparkMesh.instanceColor.needsUpdate = true;
}

export function updateSparks(dt) {
  if (!_sparkMesh) return;
  const drag = Math.max(0, 1 - 2.2 * dt);
  for (let k = 0; k < SPARK_N; k++) {
    const s = _sparks[k];
    if (s.life <= 0) { _hide(_sparkMesh, k); continue; }
    s.life -= dt;
    s.vx *= drag; s.vy *= drag; s.vz *= drag;
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    _dummy.position.set(s.x, s.y, s.z);
    _dummy.rotation.set(s.life * 11, s.life * 7, 0);
    _dummy.scale.setScalar(Math.max(0.0001, s.s * s.life / s.max));
    _dummy.updateMatrix(); _sparkMesh.setMatrixAt(k, _dummy.matrix);
  }
  _sparkMesh.instanceMatrix.needsUpdate = true;
}

export function disposeShots() {
  for (const m of [_missileMesh, _trailMesh, _boltMesh, _boltGlow, _markMesh, _sparkMesh]) {
    if (!m) continue;
    m.geometry.dispose(); m.material.dispose();
    scene.remove(m);
  }
  _missileMesh = _trailMesh = _boltMesh = _boltGlow = _markMesh = _sparkMesh = null;
  _missiles = []; _sparks = []; _ceasefire = 0;
  enemyBolts.length = 0;
}
