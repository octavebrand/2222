// Ennemis marins du mode de tir : ils restent dans l'eau et tirent de loin.
//   Sous-marin — au large ; émerge, tire deux obus en cloche (ils tombent du ciel
//   sur le cercle), reste un moment en surface puis replonge et se déplace.
//   Intouchable sous l'eau.
//   Méduse géante — dérive dans le lagon en direction du joueur sans jamais
//   toucher le sable ; elle pulse, puis lâche un éventail de spores (des tirs lents
//   qu'on peut abattre en vol). Clin d'œil aux méduses du niveau océan.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene } from '../../world.js';
import { fireBolt, burst } from '../railshooter/shots.js';
import { playTone, playNoise } from '../../audio/sfx.js';
import { G, rr, seaSpot, tally, sayOnce } from './state.js';

const SUB_N = 6, MED_N = 6;
const SUB = { col: 0xFF6A00, hull: 4, value: 50 };
const MED = { col: 0xFF4FB0, hull: 3, value: 30 };
const SUB_UNDER  = [3, 4.5];
const SUB_UP     = 3.2;
const SUB_RISE   = 0.9;
const SHELL_ALT  = 26;
const SHELL_SPEED = 18;
const MED_FIRE   = [3.6, 4.8];
const MED_PULSE  = 0.7;
const MED_SPEED  = 1.6;
// Décharge (16/12) : la méduse s'allume, puis un anneau électrique court sur le sable jusqu'au joueur, à sauter.
// À la place d'un éventail de spores, une fois sur MED_ZAP_P, si le joueur est assez près pour qu'il l'atteigne.
const MED_ZAP    = 1.0;
const MED_ZAP_P  = 0.45;
const MED_ZAP_R  = 30;
const ZAP_SPEED  = 11;
const ZAP_COL    = 0x9FE8FF;
const SPORE_SPEED = 11;
const SPORE_FAN  = 0.45;   // demi-ouverture de l'éventail, en radians

let _subBody = null, _subMark = null, _medDome = null, _medBody = null;
const _subs = [], _meds = [];
const _dummy = new THREE.Object3D();
const _col   = new THREE.Color();
const _v     = new THREE.Vector3();
const _aim   = new THREE.Vector3();
const _from  = new THREE.Vector3();
const _zero  = new THREE.Vector3();

function _paint(g, col) {
  const c = new THREE.Color(col), n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (!g.index) return g;
  const flat = g.toNonIndexed();
  g.dispose();
  return flat;
}

function _im(geo, mat, n) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  for (let i = 0; i < n; i++) { _hide(m, i); m.setColorAt(i, _col.setHex(0xFFFFFF)); }
  scene.add(m);
  return m;
}
function _hide(m, i) {
  _dummy.position.set(0, -500, 0); _dummy.scale.setScalar(0.0001); _dummy.rotation.set(0, 0, 0);
  _dummy.updateMatrix(); m.setMatrixAt(i, _dummy.matrix);
}

// Sous-marin : coque en fuseau (face avant +Z), kiosque, périscope ; bande lumineuse à part.
function _subGeo() {
  const hull = new THREE.CylinderGeometry(0.9, 0.9, 5, 10); hull.rotateX(Math.PI / 2);
  const bow  = new THREE.SphereGeometry(0.9, 10, 6); bow.translate(0, 0, 2.5);
  const tail = new THREE.ConeGeometry(0.9, 1.6, 10); tail.rotateX(-Math.PI / 2); tail.translate(0, 0, -3.3);
  const sail = new THREE.BoxGeometry(0.6, 1.1, 1.6); sail.translate(0, 1.2, 0.4);
  const scope = new THREE.BoxGeometry(0.08, 0.9, 0.08); scope.translate(0, 2.1, 0.6);
  return mergeGeometries([_paint(hull, 0x2E3238), _paint(bow, 0x2E3238), _paint(tail, 0x23262B),
    _paint(sail, 0x3A3F46), _paint(scope, 0x1C1C1C)]);
}
function _subMarkGeo() {
  const band = new THREE.BoxGeometry(1.86, 0.12, 3.2); band.translate(0, 0.25, 0);
  const lamp = new THREE.BoxGeometry(0.64, 0.14, 0.14); lamp.translate(0, 1.6, 1.15);
  return mergeGeometries([band.toNonIndexed(), lamp.toNonIndexed()]);
}

// Méduse : dôme lumineux (à part, additif) et tentacules qui pendent sous l'eau.
function _medBodyGeo() {
  const parts = [];
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2;
    const t = new THREE.BoxGeometry(0.12, 2.6, 0.12); t.translate(Math.cos(a) * 1.1, -1.4, Math.sin(a) * 1.1);
    parts.push(_paint(t, 0xFFB0DA));
  }
  const core = new THREE.IcosahedronGeometry(0.6, 0); core.translate(0, 0.3, 0);
  parts.push(_paint(core, 0xFFFFFF));
  return mergeGeometries(parts);
}

export function initSea() {
  disposeSea();
  _subBody = _im(_subGeo(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), SUB_N);
  _subMark = _im(_subMarkGeo(), new THREE.MeshBasicMaterial(), SUB_N);
  _medDome = _im(new THREE.SphereGeometry(1.6, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }), MED_N);
  _medBody = _im(_medBodyGeo(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8 }), MED_N);
  for (let i = 0; i < SUB_N; i++) _subs.push({ i, alive: false, kind: 'sub', pos: new THREE.Vector3() });
  for (let i = 0; i < MED_N; i++) _meds.push({ i, alive: false, kind: 'medusa', pos: new THREE.Vector3() });
}

// kind : 'sub' | 'medusa'. Renvoie true si posé.
export function spawnSea(kind, p) {
  const sub = kind === 'sub';
  const pool = sub ? _subs : _meds;
  const e = pool.find(v => !v.alive);
  const spot = sub ? seaSpot(p, 30, 46, 3) : seaSpot(p, 16, 30, 1);
  if (!e || !spot) return false;
  const K = sub ? SUB : MED;
  Object.assign(e, { alive: true, col: K.col, hull: K.hull, value: K.value, immune: false, hidden: false,
    state: sub ? 'rise' : 'drift', st: sub ? SUB_RISE : 0, fireT: rr(1.5, 2.5), shells: 0, shellT: 0,
    pulse: 0, zap: 0, yaw: Math.atan2(p.x - spot.x, p.z - spot.z), bob: Math.random() * 6, flash: 0 });
  e.pos.set(spot.x, G.waterY - 3, spot.z);
  e.onHit  = () => { e.flash = 0.1; };
  e.onKill = () => { tally(e.kind); burst(e.pos, e.col, 40, 16); G.dropLoot?.(e.pos); };
  G.spawned++;
  burst(_v.set(spot.x, G.waterY + 0.3, spot.z), 0xBFEFFF, 20, 8);
  return true;
}

export function seaCount() {
  let n = 0;
  for (const e of _subs) if (e.alive) n++;
  for (const e of _meds) if (e.alive) n++;
  return n;
}

export function seaTargets(out) {
  for (const e of _subs) if (e.alive && !e.hidden) out.push(e);
  for (const e of _meds) if (e.alive) out.push(e);
}

export function clearSea() {
  for (const e of [..._subs, ..._meds]) if (e.alive) { e.alive = false; burst(e.pos, e.col, 20, 10); }
}

// Obus en cloche : il part du ciel au-dessus du point visé et tombe sur son cercle.
export function lobShell(p, col) {
  _aim.set(p.x + G.vel.x * 1.2 + rr(-2, 2), p.y, p.z + G.vel.z * 1.2 + rr(-2, 2));
  _from.set(_aim.x, _aim.y + SHELL_ALT, _aim.z);
  fireBolt(_from, _aim, _zero, col, null, true, SHELL_SPEED);
}

// Éventail de spores vers le joueur, depuis from.
export function sporeFan(from, p, col, n = 3) {
  const a0 = Math.atan2(p.x - from.x, p.z - from.z), d = Math.hypot(p.x - from.x, p.z - from.z);
  for (let k = 0; k < n; k++) {
    const a = a0 + (n > 1 ? (k / (n - 1) * 2 - 1) * SPORE_FAN : 0);
    _aim.set(from.x + Math.sin(a) * d, p.y, from.z + Math.cos(a) * d);
    fireBolt(from, _aim, _zero, col, null, false, SPORE_SPEED);
  }
}

export function updateSea(dt, p) {
  if (!_subBody) return;
  for (const e of _subs) {
    if (!e.alive) { _hide(_subBody, e.i); _hide(_subMark, e.i); continue; }
    e.flash = Math.max(0, e.flash - dt);
    e.st -= dt;
    let depth = 0;   // 0 = en surface, 1 = sous l'eau
    if (e.state === 'rise') {
      depth = Math.max(0, e.st / SUB_RISE);
      if (e.st <= 0) { e.state = 'up'; e.st = SUB_UP; e.fireT = 0.6; e.shells = 2; }
    } else if (e.state === 'up') {
      if (G.phase === 'play' && e.shells > 0 && (e.fireT -= dt) <= 0) {
        lobShell(p, e.col); e.shells--; e.fireT = 0.45;
        playTone(140, { dur: 0.3, vol: 0.12, type: 'square', to: 90, cutoff: 600 });
      }
      if (e.st <= 0) { e.state = 'dive'; e.st = SUB_RISE; }
    } else if (e.state === 'dive') {
      depth = 1 - Math.max(0, e.st / SUB_RISE);
      if (e.st <= 0) { e.state = 'under'; e.st = rr(...SUB_UNDER); }
    } else {
      depth = 1;
      // Sous l'eau, il se déplace vers un autre point du large.
      if (!e.dest) { const s = seaSpot(p, 30, 46, 3); e.dest = s; }
      if (e.dest) {
        _v.set(e.dest.x - e.pos.x, 0, e.dest.z - e.pos.z);
        const l = _v.length();
        if (l > 0.5) { e.pos.addScaledVector(_v.normalize(), Math.min(l, 8 * dt)); e.yaw = Math.atan2(_v.x, _v.z); }
      }
      if (e.st <= 0) { e.state = 'rise'; e.st = SUB_RISE; e.dest = null; e.yaw = Math.atan2(p.x - e.pos.x, p.z - e.pos.z); }
    }
    e.hidden = depth > 0.6;
    e.immune = depth > 0.25;
    e.pos.y = G.waterY - 0.3 - depth * 3 + Math.sin(G.t * 1.5 + e.bob) * 0.08;
    _dummy.position.copy(e.pos); _dummy.rotation.set(0, e.yaw, Math.sin(G.t + e.bob) * 0.04); _dummy.scale.setScalar(1);
    _dummy.updateMatrix(); _subBody.setMatrixAt(e.i, _dummy.matrix); _subMark.setMatrixAt(e.i, _dummy.matrix);
    _subBody.setColorAt(e.i, e.flash > 0 ? _col.setScalar(4) : _col.setHex(0xFFFFFF));
    const tele = e.state === 'up' && e.shells > 0 && e.fireT < 0.4 && Math.floor(G.t * 12) % 2 === 0;
    _subMark.setColorAt(e.i, tele ? _col.setHex(0xFFFFFF) : _col.setHex(e.col));
  }

  for (const e of _meds) {
    if (!e.alive) { _hide(_medDome, e.i); _hide(_medBody, e.i); continue; }
    e.flash = Math.max(0, e.flash - dt);
    // Dérive vers le joueur, sans quitter l'eau.
    _v.set(p.x - e.pos.x, 0, p.z - e.pos.z);
    const d = _v.length();
    if (d > 10) {
      _v.normalize();
      const nx = e.pos.x + _v.x * MED_SPEED * dt, nz = e.pos.z + _v.z * MED_SPEED * dt;
      if (G.H(nx, nz) < -1) { e.pos.x = nx; e.pos.z = nz; }
    }
    if (G.phase === 'play') {
      if (e.zap > 0) {
        // Condamnée (railshooter/combat.js), elle ne décharge plus.
        if ((e.zap -= dt) <= 0 && !e.doomed) {
          G.ring(e.pos.x, e.pos.z, ZAP_COL, ZAP_SPEED, d + 4, Math.max(G.waterY, G.H(p.x, p.z)) + 0.15);
          playNoise(3200, { dur: 0.5, vol: 0.12, to: 800, q: 2 });
        }
      } else if (e.pulse > 0) {
        if ((e.pulse -= dt) <= 0) sporeFan(_from.copy(e.pos).setY(e.pos.y + 1), p, e.col);
      } else if ((e.fireT -= dt) <= 0) {
        e.fireT = rr(...MED_FIRE);
        if (d < MED_ZAP_R && Math.random() < MED_ZAP_P) {
          e.zap = MED_ZAP;
          for (let k = 0; k < 8; k++) playNoise(4000 + Math.random() * 2000, { dur: 0.04, vol: 0.05, q: 2, delay: k * MED_ZAP / 8 });
          sayOnce('medusaTip');
        } else if (d < 40) e.pulse = MED_PULSE;
      }
    }
    const swell = e.zap > 0 ? 1 + 0.12 * Math.sin(G.t * 40)
      : e.pulse > 0 ? 1 + 0.25 * Math.sin((1 - e.pulse / MED_PULSE) * Math.PI) : 1 + Math.sin(G.t * 2 + e.bob) * 0.06;
    e.pos.y = G.waterY + 0.5 + Math.sin(G.t * 1.2 + e.bob) * 0.25;
    _dummy.position.copy(e.pos); _dummy.rotation.set(0, G.t * 0.3 + e.bob, 0);
    _dummy.scale.set(swell, 1 / swell, swell);
    _dummy.updateMatrix(); _medDome.setMatrixAt(e.i, _dummy.matrix); _medBody.setMatrixAt(e.i, _dummy.matrix);
    const zapLit = e.zap > 0 && Math.floor(G.t * 16) % 2 === 0;
    _medDome.setColorAt(e.i, e.flash > 0 || e.pulse > 0 ? _col.setHex(0xFFFFFF) : zapLit ? _col.setHex(ZAP_COL) : _col.setHex(e.col));
  }
  for (const m of [_subBody, _subMark, _medDome, _medBody]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}

export function disposeSea() {
  for (const m of [_subBody, _subMark, _medDome, _medBody]) {
    if (!m) continue;
    m.geometry.dispose(); m.material.dispose(); scene.remove(m);
  }
  _subBody = _subMark = _medDome = _medBody = null;
  _subs.length = 0; _meds.length = 0;
}
