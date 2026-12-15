// Ennemis aériens du mode de tir : les drones du runner (railshooter/drones.js),
// même allure — icosaèdre filaire, noyau sombre, halo additif — et mêmes
// formations géométriques. Sur l'île, une formation passe au-dessus du joueur,
// fait demi-tour au loin et repasse, jusqu'à ce qu'elle soit abattue. Une part
// de tireurs (halo plus gros) tire en rougeoyant ; les kamikazes (orange)
// quittent la formation et plongent sur le joueur.
//
// Ère glaciaire : mêmes formations, mais des tératornis (vautours géants, units.js) qui
// battent des ailes (initAir('bird')). Leur formation à eux, la gyre, tournoie au-dessus
// du joueur ; un oiseau à la fois clignote puis pique. Un oiseau qui a piqué (touché ou
// manqué) remonte reprendre sa place : il ne s'écrase pas comme un drone.
import * as THREE from 'three';
import { scene } from '../../world.js';
import { fireBolt, burst } from '../railshooter/shots.js';
import { playTone, playNoise } from '../../audio/sfx.js';
import { birdGeos } from './units.js';
import { G, rr, tally } from './state.js';

const DRONE_N    = 48;
const SPEED      = 10;
const TURN_AT    = 60;       // au-delà de cette distance après le passage, demi-tour
const ALT        = [12, 17];
// Vue de haut (l'arène) : plus bas et demi-tour plus tôt, sinon les formations passaient presque
// tout leur temps hors de l'écran ; elles ne tirent qu'à portée de vue.
// Ils passent aussi plus près de la caméra : réduits de TOP_SCALE pour rester à l'échelle des droïdes.
const ALT_TOP = [6, 9], TURN_AT_TOP = 16, FIRE_RANGE_TOP = [6, 26], TOP_SCALE = 0.6;
const FIRE_RANGE = [12, 48]; // sous la portée de verrouillage (50) : un drone qui tire peut être abattu
const FIRE_EVERY = [1.4, 2.2];
const CHARGE_T   = 0.45;
const BOLT_SPEED = 20;
const DART_ARM   = 45;
const DART_SPEED = 28;
const DART_LIFE  = 3;
const DART_HIT_R = 2.0;
const DART_COL   = 0xFF5522;
const COLORS     = [0x33F0FF, 0xFF3FD0, 0xB8FF3A, 0xFFE14D];
export const FORMATION_N = { line: 5, vee: 7, ring: 8, snake: 7, cross: 9, darts: 3, gyre: 6 };
// Gyre : rayon, altitude au-dessus du joueur, un piqué toutes les GYRE_DIVE s après GYRE_ARM s de clignotement.
const GYRE_R = 10, GYRE_ALT = 13, GYRE_DIVE = [2.2, 3.2], GYRE_ARM = 0.7, CLIMB_T = 1.6;
const BIRD_COLS = { gyre: 0xFF3FD0, other: 0x33F0FF };

let _wire = null, _core = null, _halo = null, _colIdx = 0;
let _bird = false, _bBody = null, _bWing = null, _bGlow = null;
const _drones = [], _forms = [];
const _dummy = new THREE.Object3D();
const _col   = new THREE.Color();
const _v     = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up    = new THREE.Vector3(0, 1, 0);

function _im(geo, mat, n = DRONE_N) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  for (let i = 0; i < n; i++) { _hide(m, i); m.setColorAt(i, _col.setHex(0xFFFFFF)); }
  scene.add(m);
  return m;
}
function _hide(m, i) {
  _dummy.position.set(0, -500, 0); _dummy.scale.setScalar(0.0001); _dummy.updateMatrix(); m.setMatrixAt(i, _dummy.matrix);
}

// look : 'drone' (par défaut) ou 'bird' (tératornis de l'ère glaciaire).
export function initAir(look = 'drone') {
  disposeAir();
  _bird = look === 'bird';
  if (_bird) {
    const g = birdGeos(), lit = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    _bBody = _im(g.body, lit());
    _bWing = _im(g.wing, lit(), DRONE_N * 2);
    _bGlow = _im(g.glow, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), DRONE_N * 2);
  } else {
    _wire = _im(new THREE.IcosahedronGeometry(1.6, 0), new THREE.MeshBasicMaterial({ wireframe: true }));
    _core = _im(new THREE.OctahedronGeometry(0.75), new THREE.MeshBasicMaterial({ color: 0x0A0614 }));
    _halo = _im(new THREE.SphereGeometry(1.9, 10, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.12,
      depthWrite: false, blending: THREE.AdditiveBlending }));
  }
  for (let i = 0; i < DRONE_N; i++) _drones.push({ i, alive: false, pos: new THREE.Vector3(), prev: new THREE.Vector3(), kind: _bird ? 'bird' : 'drone' });
}

// Décalages dans le repère de la formation : [devant, côté, haut].
function _slots(shape) {
  const s = [];
  if (shape === 'line')  for (let k = 0; k < 5; k++) s.push([0, (k - 2) * 4, 0]);
  if (shape === 'vee')   for (let k = 0; k < 7; k++) { const j = k - 3; s.push([-Math.abs(j) * 3, j * 3, Math.abs(j) * 0.5]); }
  if (shape === 'snake') for (let k = 0; k < 7; k++) s.push([-k * 4, 0, 0]);
  if (shape === 'cross') for (let k = 0; k < 9; k++) s.push(k < 5 ? [0, (k - 2) * 3.5, 0] : [(k - 6.5) * 3.5, 0, 0]);
  if (shape === 'ring')  for (let k = 0; k < 8; k++) s.push([0, 0, 0]);
  if (shape === 'darts') for (let k = 0; k < 3; k++) s.push([-k * 5, (k - 1) * 5, 1]);
  if (shape === 'gyre')  for (let k = 0; k < 6; k++) s.push([0, 0, 0]);
  return s;
}

// p : joueur. origin : point de départ (sinon au loin, d'un côté au hasard).
// escort : boss que la formation protège (bosses.js). Renvoie le nombre de drones posés.
export function spawnFormation(shape, p, { shooterK = 0.35, origin = null, escort = null } = {}) {
  const dart = shape === 'darts';
  const col  = _bird ? (shape === 'gyre' ? BIRD_COLS.gyre : BIRD_COLS.other) : dart ? DART_COL : COLORS[_colIdx++ % COLORS.length];
  const a = Math.random() * Math.PI * 2;
  const start = origin ? origin.clone() : new THREE.Vector3(p.x - Math.sin(a) * 70, 0, p.z - Math.cos(a) * 70);
  if (!origin) start.y = Math.max(G.H(start.x, start.z), G.waterY) + rr(...(G.top ? ALT_TOP : ALT));
  const f = { shape, center: start, dir: new THREE.Vector3(p.x - start.x, 0, p.z - start.z).normalize(),
    t: 0, spin: 0, members: [], alt: start.y - Math.max(G.H(start.x, start.z), G.waterY), escort, diveT: rr(...GYRE_DIVE) };
  _slots(shape).forEach((slot, k) => {
    const d = _drones.find(v => !v.alive);
    if (!d) return;
    const gyre = shape === 'gyre';
    Object.assign(d, { alive: true, doomed: false, form: f, slot, k, col, dart, diving: false, armed: false, hull: 1,
      value: dart || gyre ? 15 : 10, shooter: !dart && !gyre && Math.random() < shooterK, fireT: rr(...FIRE_EVERY), charge: 0,
      spinPh: Math.random() * 6, life: 0, dv: new THREE.Vector3(), escort, armT: 0, climb: 0 });
    d.onKill = () => { tally(d.kind); G.dropLoot?.(d.pos); };
    d.pos.copy(start); d.prev.copy(start);
    f.members.push(d);
    if (!_bird) { _wire.setColorAt(d.i, _col.setHex(col)); _halo.setColorAt(d.i, _col); }
    G.spawned++;
  });
  if (!_bird) { _wire.instanceColor.needsUpdate = true; _halo.instanceColor.needsUpdate = true; }
  else playNoise(1800, { dur: 0.6, vol: 0.05, to: 900, q: 3 });
  if (dart) playTone(300, { dur: 0.5, vol: 0.06, type: 'sawtooth', to: 900, cutoff: 2000 });
  _forms.push(f);
  return f.members.length;
}

function _inFireRange(dist) { const r = G.top ? FIRE_RANGE_TOP : FIRE_RANGE; return dist > r[0] && dist < r[1]; }

export function airCount(escort = undefined) {
  let n = 0;
  for (const d of _drones) if (d.alive && (escort === undefined || d.escort === escort)) n++;
  return n;
}

export function airTargets(out) { for (const d of _drones) if (d.alive) out.push(d); }

// Fin de partie gagnée : les drones restants explosent (sans compter comme abattus).
export function clearAir() {
  for (const d of _drones) if (d.alive) { d.alive = false; burst(d.pos, d.col, 16, 12); }
}

export function updateAir(dt, p) {
  if (!_wire && !_bBody) return;
  // Les formations avancent, font demi-tour au loin, et se placent toujours au-dessus du relief.
  // Un drone qui plonge quitte la formation pour de bon ; un oiseau, lui, revient à sa place.
  for (let i = _forms.length - 1; i >= 0; i--) {
    const f = _forms[i];
    f.members = f.members.filter(d => d.alive && d.form === f && (_bird || !d.diving)); // form : drone recyclé par une autre escouade
    if (!f.members.length) { _forms.splice(i, 1); continue; }
    f.t += dt; f.spin += dt * 1.2;
    if (f.shape === 'gyre') { _gyre(f, dt, p); continue; }
    _v.set(p.x - f.center.x, 0, p.z - f.center.z);
    if (-_v.dot(f.dir) > (G.top ? TURN_AT_TOP : TURN_AT)) f.turning = true;
    if (f.turning) {
      f.dir.lerp(_v.normalize(), Math.min(1, dt * 0.9)).normalize();
      if (f.dir.dot(_v) > 0.95) f.turning = false;
    }
    f.center.addScaledVector(f.dir, SPEED * dt);
    const ground = Math.max(G.H(f.center.x, f.center.z), G.waterY);
    f.center.y += (ground + f.alt - f.center.y) * Math.min(1, dt * 1.5);
    _right.crossVectors(f.dir, _up).normalize();
    for (const d of f.members) {
      if (d.diving || d.climb > 0) continue;
      let [fw, side, up] = d.slot;
      // L'anneau est vertical ; vu de haut, il se couche (on n'en verrait qu'un trait).
      if (f.shape === 'ring') { const a = f.spin + d.k / 8 * Math.PI * 2; side = Math.cos(a) * 5; if (G.top) fw = Math.sin(a) * 5; else up = Math.sin(a) * 5; }
      if (f.shape === 'snake') side = Math.sin(f.t * 2 + d.k * 0.7) * 4;
      d.pos.copy(f.center).addScaledVector(f.dir, fw).addScaledVector(_right, side);
      d.pos.y += up;
    }
  }

  if (_bird) { _updateBirds(dt, p); return; }
  for (const d of _drones) {
    if (!d.alive) { _hide(_wire, d.i); _hide(_core, d.i); _hide(_halo, d.i); continue; }
    const dist = d.pos.distanceTo(p);
    // Kamikaze : rougeoie, puis plonge vers là où le joueur sera.
    if (d.dart && !d.diving && G.phase === 'play' && dist < DART_ARM) {
      d.diving = true; d.life = DART_LIFE;
      d.dv.set(p.x + G.vel.x * 0.8 - d.pos.x, p.y + 0.8 - d.pos.y, p.z + G.vel.z * 0.8 - d.pos.z).setLength(DART_SPEED);
      playTone(900, { dur: 0.4, vol: 0.07, type: 'square', to: 300 });
    }
    if (d.diving) {
      d.pos.addScaledVector(d.dv, dt);
      d.life -= dt;
      if (dist < DART_HIT_R && G.phase === 'play' && !d.doomed) { d.alive = false; burst(d.pos, d.col, 30, 16); G.hurt(); continue; }
      if (d.life <= 0 || d.pos.y < G.H(d.pos.x, d.pos.z) + 0.3) { d.alive = false; burst(d.pos, d.col, 30, 16); continue; }
    }
    if (d.shooter && G.phase === 'play' && !d.doomed) {
      if (d.charge > 0) {
        if ((d.charge -= dt) <= 0) fireBolt(d.pos, p, G.vel, d.col, null, false, BOLT_SPEED);
      } else if ((d.fireT -= dt) <= 0) {
        d.fireT = rr(...FIRE_EVERY);
        if (_inFireRange(dist)) d.charge = CHARGE_T;
      }
    }
    const hot = d.charge > 0 || (d.dart && !d.diving && dist < DART_ARM + 15 && Math.floor(G.t * 10) % 2 === 0);
    _dummy.position.copy(d.pos);
    _dummy.rotation.set(G.t * 1.3 + d.spinPh, G.t * 0.9 + d.spinPh, 0);
    const sc = G.top ? TOP_SCALE : 1;
    _dummy.scale.setScalar((d.dart ? 0.8 : 1) * sc);
    _dummy.updateMatrix();
    _wire.setMatrixAt(d.i, _dummy.matrix); _core.setMatrixAt(d.i, _dummy.matrix);
    _dummy.scale.setScalar((d.shooter ? 1.5 : 1) * sc); _dummy.updateMatrix(); _halo.setMatrixAt(d.i, _dummy.matrix);
    _wire.setColorAt(d.i, hot ? _col.setHex(0xFFFFFF) : _col.setHex(d.col));
  }
  for (const m of [_wire, _core, _halo]) m.instanceMatrix.needsUpdate = true;
  _wire.instanceColor.needsUpdate = true;
}

// Gyre : le centre suit le joueur en hauteur, les oiseaux tournent autour ; un à la fois
// clignote (armT) puis pique là où sera le joueur.
function _gyre(f, dt, p) {
  const k = Math.min(1, dt * 0.8);
  f.center.x += (p.x - f.center.x) * k; f.center.z += (p.z - f.center.z) * k;
  f.center.y += (Math.max(G.H(f.center.x, f.center.z), G.waterY) + GYRE_ALT - f.center.y) * Math.min(1, dt * 1.5);
  const n = f.members.length;
  f.members.forEach((d, j) => {
    if (d.diving || d.climb > 0) return;
    const a = f.spin * 0.7 + j / n * Math.PI * 2;
    _v.set(f.center.x + Math.cos(a) * GYRE_R, f.center.y + Math.sin(f.t * 1.3 + j) * 0.8, f.center.z + Math.sin(a) * GYRE_R);
    d.pos.lerp(_v, Math.min(1, dt * 2.5));
  });
  if (G.phase !== 'play' || f.members.some(d => d.diving || d.armT > 0)) return;
  if ((f.diveT -= dt) > 0) return;
  f.diveT = rr(...GYRE_DIVE);
  const idle = f.members.filter(d => d.climb <= 0);
  if (idle.length) idle[Math.floor(Math.random() * idle.length)].armT = GYRE_ARM;
}

function _dive(d, p) {
  d.diving = true; d.life = DART_LIFE;
  d.dv.set(p.x + G.vel.x * 0.8 - d.pos.x, p.y + 0.8 - d.pos.y, p.z + G.vel.z * 0.8 - d.pos.z).setLength(DART_SPEED);
  // Cri du vautour : un glissando aigu, un souffle.
  playTone(1400, { dur: 0.45, vol: 0.07, type: 'sawtooth', to: 700, cutoff: 2400 });
  playNoise(2500, { dur: 0.4, vol: 0.05, q: 2 });
}

function _updateBirds(dt, p) {
  for (const d of _drones) {
    if (!d.alive) { _hide(_bBody, d.i); _hide(_bWing, d.i * 2); _hide(_bWing, d.i * 2 + 1); _hide(_bGlow, d.i * 2); _hide(_bGlow, d.i * 2 + 1); continue; }
    const dist = d.pos.distanceTo(p);
    if (d.armT > 0 && (d.armT -= dt) <= 0 && G.phase === 'play') _dive(d, p);
    if (d.diving) {
      d.pos.addScaledVector(d.dv, dt);
      d.life -= dt;
      const hit = dist < DART_HIT_R && G.phase === 'play' && !d.doomed;
      if (hit) { G.hurt(); burst(d.pos, d.col, 16, 10); }
      if (hit || d.life <= 0 || d.pos.y < G.H(d.pos.x, d.pos.z) + 0.6) { d.diving = false; d.climb = CLIMB_T; d.dv.y = Math.abs(d.dv.y); }
    } else if (d.climb > 0) {
      // Il remonte en ressource, dans l'élan de son piqué.
      d.climb -= dt;
      d.dv.y += 30 * dt;
      d.dv.multiplyScalar(1 - Math.min(1, dt * 0.8));
      d.pos.addScaledVector(d.dv, dt);
    }
    if (d.shooter && G.phase === 'play' && !d.diving && !d.doomed) {
      if (d.charge > 0) {
        if ((d.charge -= dt) <= 0) fireBolt(d.pos, p, G.vel, d.col, null, false, BOLT_SPEED);
      } else if ((d.fireT -= dt) <= 0) {
        d.fireT = rr(...FIRE_EVERY);
        if (_inFireRange(dist)) d.charge = CHARGE_T;
      }
    }
    // Orientation : le sens du déplacement ; ailes repliées en piqué, planées dans la gyre.
    _v.subVectors(d.pos, d.prev); d.prev.copy(d.pos);
    const h = Math.hypot(_v.x, _v.z);
    if (h > 1e-4) d.yaw = Math.atan2(_v.x, _v.z);
    const pitch = h > 1e-4 || Math.abs(_v.y) > 1e-4 ? -Math.atan2(_v.y, h) * 0.8 : 0;
    const gyre = d.form?.shape === 'gyre';
    const flap = d.diving ? -0.5 : gyre && d.climb <= 0 ? 0.12 + Math.sin(G.t * 2 + d.spinPh) * 0.1 : Math.sin(G.t * 7 + d.spinPh) * 0.55;
    const hot = d.charge > 0 || (d.armT > 0 && Math.floor(G.t * 14) % 2 === 0);
    _dummy.position.copy(d.pos); _dummy.rotation.set(pitch, d.yaw ?? 0, 0, 'YXZ'); _dummy.scale.setScalar(1);
    _dummy.updateMatrix(); _bBody.setMatrixAt(d.i, _dummy.matrix);
    // L'aile gauche est la droite tournée d'un demi-tour : sa bascule s'inverse, pas son battement.
    for (const side of [0, 1]) {
      _dummy.rotation.set(side ? -pitch : pitch, (d.yaw ?? 0) + side * Math.PI, flap, 'YXZ');
      _dummy.scale.set(d.diving ? 0.55 : 1, 1, 1);
      _dummy.updateMatrix();
      _bWing.setMatrixAt(d.i * 2 + side, _dummy.matrix); _bGlow.setMatrixAt(d.i * 2 + side, _dummy.matrix);
      _bGlow.setColorAt(d.i * 2 + side, hot ? _col.setHex(0xFFFFFF) : _col.setHex(d.col));
    }
  }
  for (const m of [_bBody, _bWing, _bGlow]) m.instanceMatrix.needsUpdate = true;
  _bGlow.instanceColor.needsUpdate = true;
}

export function disposeAir() {
  for (const m of [_wire, _core, _halo, _bBody, _bWing, _bGlow]) {
    if (!m) continue;
    m.geometry.dispose(); m.material.dispose(); scene.remove(m);
  }
  _wire = _core = _halo = _bBody = _bWing = _bGlow = null;
  _drones.length = 0; _forms.length = 0;
}
