// Dangers au sol de la station de la montagne (mission 7, Pluie infinie) : ce que les techniciens
// laissent derrière eux, lisible de haut comme en première personne (board de la station,
// claude.ai/artifact/RxmgFkqhwkTFg95CEJ7rXZ).
//   feu        — la boule tombe en cloche ; cercle de flammes 3 s, il brûle au sol (on le saute)
//   glace      — l'obus tombe en cloche ; plaque glissante 7 s (surfaceAt → 'ice', comme le lac du glacier)
//   brouillard — nuage qui suit le souffleur : les ennemis dedans ne se verrouillent pas, lui si
//   éclair     — ligne au sol qui clignote 0,7 s, puis la foudre tombe dessus (retour du 30/10 :
//                à peine une seconde, sinon trop facile à esquiver) ; sauter ne protège pas
//   anneaux    — l'attaque du Cœur (03/11) : cercles pointillés qui s'élargissent depuis lui ; on passe
//                par un trou entre deux tirets. Les anneaux d'une même salve ont leurs trous décalés :
//                il faut se déplacer entre deux passages. Sauter ne protège pas non plus.
// Tout est instancié : un appel de rendu par sorte de pièce, quel que soit le nombre de dangers.
import * as THREE from 'three';
import { scene, camera } from '../../world.js';
import { burst } from '../railshooter/shots.js';
import { playTone, playNoise } from '../../audio/sfx.js';
import { addCameraShake } from '../../player.js';
import { G, rr } from './state.js';

export const ELEMENT_COL = { feu: 0xFF6A2A, glace: 0x8FE3FF, brouillard: 0xC9C2E0, eclair: 0xFFE14A };
const FIRE_N = 10, FIRE_R = 2.2, FIRE_T = 3, FLAMES = 12;
const ICE_N = 10, ICE_R = 3.4, ICE_T = 7;
const GLOB_N = 16, GLOB_ALT = 5;
const FLIGHT = { feu: 0.75, glace: 1.15 };
const SPLASH = 1.4;          // l'obus qui tombe sur le joueur le touche
const GROUNDED = 0.35;
const FOG_N = 6, FOG_R = 7.5, PUFFS = 22, FOG_IN = 1.5, FOG_OUT = 2;
const ZAP_N = 18, ZAP_W = 2.2, ZAP_STRIKE = 0.3, BOLTS = 3, SEGS = 5, SKY = 16;

let _on = false, _meshes = [], _tex = [];
const RING_N = 8, DASHES = 10, DASH_K = 0.55, RING_H = 1.3, RING_W = 0.45, RING_V = 6.5, RING_MAX = 30;
let _globIM, _globMark, _scorch, _fireGlow, _flameO, _flameI, _iceIM, _fogIM, _zapIM, _boltIM, _dashIM, _dashGlow;
const _globs = [], _fires = [], _ices = [], _fogs = [], _zaps = [], _rings = [];
const _d = new THREE.Object3D(), _c = new THREE.Color(), _c2 = new THREE.Color(), _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function _canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  _tex.push(t);
  return t;
}
const _radial = stops => _canvasTex(128, (x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g; x.fillRect(0, 0, s, s);
});
// Plaque de givre : disque pâle, bord net, fêlures qui partent du centre.
const _iceTex = () => _canvasTex(256, (x, s) => {
  const h = s / 2;
  const g = x.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0, 'rgba(200,245,255,.55)'); g.addColorStop(0.85, 'rgba(150,225,255,.4)'); g.addColorStop(0.97, 'rgba(230,252,255,.9)'); g.addColorStop(1, 'rgba(230,252,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 2.5;
  for (let k = 0; k < 9; k++) {
    let a = k / 9 * Math.PI * 2 + Math.random() * 0.4, r = 6, px = h, py = h;
    x.beginPath(); x.moveTo(px, py);
    while (r < h * 0.92) { r += 14 + Math.random() * 16; a += (Math.random() - 0.5) * 0.5; px = h + Math.cos(a) * r; py = h + Math.sin(a) * r; x.lineTo(px, py); }
    x.stroke();
  }
});

function _im(geo, mat, n) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  _d.position.set(0, -500, 0); _d.scale.setScalar(0.0001); _d.updateMatrix();
  for (let k = 0; k < n; k++) { m.setMatrixAt(k, _d.matrix); m.setColorAt(k, _c.setHex(0xFFFFFF)); }
  scene.add(m); _meshes.push(m);
  return m;
}
function _hide(m, k) { _d.position.set(0, -500, 0); _d.rotation.set(0, 0, 0); _d.scale.setScalar(0.0001); _d.updateMatrix(); m.setMatrixAt(k, _d.matrix); }
const _add = THREE.AdditiveBlending;
const _basic = (o = {}) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...o });

export function initHazards() {
  disposeHazards();
  _on = true;
  _globIM = _im(new THREE.IcosahedronGeometry(0.34, 1), new THREE.MeshBasicMaterial(), GLOB_N);
  const ring = new THREE.RingGeometry(0.85, 1, 32); ring.rotateX(-Math.PI / 2);
  _globMark = _im(ring, _basic({ blending: _add, opacity: 0.8, side: THREE.DoubleSide }), GLOB_N);
  const disc = new THREE.CircleGeometry(1, 28); disc.rotateX(-Math.PI / 2);
  _scorch = _im(disc, _basic({ color: 0x1A0C06, opacity: 0.75 }), FIRE_N);
  const glowGeo = new THREE.PlaneGeometry(2, 2); glowGeo.rotateX(-Math.PI / 2);
  _fireGlow = _im(glowGeo, _basic({ blending: _add, map: _radial([[0, 'rgba(255,170,80,1)'], [0.45, 'rgba(255,90,30,.5)'], [1, 'rgba(255,60,20,0)']]) }), FIRE_N);
  const cone = (r, h) => { const g = new THREE.ConeGeometry(r, h, 7); g.translate(0, h / 2, 0); return g; };
  _flameO = _im(cone(0.3, 1), _basic({ color: 0xFF5A1F, blending: _add, opacity: 0.9 }), FIRE_N * FLAMES);
  _flameI = _im(cone(0.16, 0.6), _basic({ color: 0xFFE07A, blending: _add }), FIRE_N * FLAMES);
  const iceGeo = new THREE.PlaneGeometry(2, 2); iceGeo.rotateX(-Math.PI / 2);
  _iceIM = _im(iceGeo, _basic({ map: _iceTex(), blending: _add }), ICE_N);
  _fogIM = _im(new THREE.PlaneGeometry(1, 1), _basic({ color: 0xD8D2EC, opacity: 0.55,
    map: _radial([[0, 'rgba(255,255,255,.95)'], [0.5, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]) }), FOG_N * PUFFS);
  const lane = new THREE.PlaneGeometry(1, 1); lane.rotateX(-Math.PI / 2); lane.translate(0, 0, 0.5);
  _zapIM = _im(lane, _basic({ blending: _add, opacity: 0.6, side: THREE.DoubleSide, depthTest: false }), ZAP_N);
  _zapIM.renderOrder = 5;
  const seg = new THREE.BoxGeometry(0.16, 1, 0.16); seg.translate(0, 0.5, 0);
  _boltIM = _im(seg, new THREE.MeshBasicMaterial({ color: 0xFFFBD0 }), ZAP_N * BOLTS * SEGS);
  const dash = new THREE.BoxGeometry(1, 1, 1); dash.translate(0, 0.5, 0);
  _dashIM = _im(dash, new THREE.MeshBasicMaterial(), RING_N * DASHES);
  const dashGlow = new THREE.PlaneGeometry(1, 1); dashGlow.rotateX(-Math.PI / 2);
  _dashGlow = _im(dashGlow, _basic({ blending: _add, opacity: 0.7, map: _radial([[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]) }), RING_N * DASHES);
  for (const [arr, n] of [[_globs, GLOB_N], [_fires, FIRE_N], [_ices, ICE_N], [_fogs, FOG_N], [_zaps, ZAP_N], [_rings, RING_N]])
    for (let i = 0; i < n; i++) arr.push({ on: false, i });
}

export function clearHazards() {
  if (!_on) return;
  for (const arr of [_globs, _fires, _ices, _fogs, _zaps, _rings]) for (const h of arr) h.on = false;
  _draw(0);
}

export function disposeHazards() {
  for (const m of _meshes) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
  for (const t of _tex) t.dispose();
  _meshes = []; _tex = [];
  _globs.length = _fires.length = _ices.length = _fogs.length = _zaps.length = _rings.length = 0;
  _on = false;
}

const _free = arr => arr.find(h => !h.on);

// Boule de feu ou obus de givre, en cloche, vers là où sera le joueur ; son point de chute est cerclé.
export function lob(from, p, element, spread = 2) {
  const g = _on && _free(_globs);
  if (!g) return;
  const T = FLIGHT[element];
  Object.assign(g, { on: true, element, t: 0, T,
    fx: from.x, fy: from.y, fz: from.z,
    tx: p.x + G.vel.x * T + rr(-spread, spread), tz: p.z + G.vel.z * T + rr(-spread, spread) });
  g.ty = G.H(g.tx, g.tz);
  playTone(element === 'feu' ? 220 : 520, { dur: 0.25, vol: 0.09, type: element === 'feu' ? 'sawtooth' : 'triangle', to: element === 'feu' ? 120 : 900, cutoff: 1400 });
}

function _land(g, p) {
  const col = ELEMENT_COL[g.element];
  burst(_v.set(g.tx, g.ty + 0.4, g.tz), col, 18, 9);
  if (Math.hypot(p.x - g.tx, p.z - g.tz) < SPLASH && p.y - G.H(p.x, p.z) < 1.2) G.hurt();
  if (g.element === 'feu') {
    const f = _free(_fires) ?? _fires.reduce((a, b) => (a.age > b.age ? a : b));
    Object.assign(f, { on: true, x: g.tx, z: g.tz, y: g.ty, age: 0, seed: Math.random() * 10 });
    playNoise(500, { dur: 0.5, vol: 0.12, to: 160, q: 0.8 });
  } else {
    const c = _free(_ices) ?? _ices.reduce((a, b) => (a.age > b.age ? a : b));
    Object.assign(c, { on: true, x: g.tx, z: g.tz, y: g.ty, age: 0, rot: Math.random() * 6.28 });
    playTone(1400, { dur: 0.35, vol: 0.08, type: 'triangle', to: 2400 });
  }
}

// Ligne au sol de (x, z) vers yaw, sur len ; la foudre tombe après tele secondes. quiet : une ligne
// d'un éventail, le son est porté par celle du milieu.
export function zap(x, z, yaw, len, tele = 0.7, quiet = false) {
  const l = _on && _free(_zaps);
  if (!l) return;
  Object.assign(l, { on: true, x, z, yaw, len, tele, t: 0, struck: false, quiet });
  if (!quiet) playTone(1800, { dur: tele, vol: 0.05, type: 'square', to: 2600 });
}

// Anneau pointillé qui part de (x, z) au rayon r0 et s'élargit ; rot : décalage des tirets (radians).
export function ring(x, z, r0, rot, col = 0xFF4D7A) {
  const g = _on && _free(_rings);
  if (!g) return;
  Object.assign(g, { on: true, x, z, r: r0, rot, col, hit: false });
  playTone(330, { dur: 0.35, vol: 0.1, type: 'triangle', to: 160, cutoff: 1200 });
}

// Nuage qui suit src (un ennemi : tant qu'il vit) ou posé en (x, z) pour life secondes (le Cœur).
export function addFog(src, life = Infinity) {
  const f = _on && _free(_fogs);
  if (!f) return;
  Object.assign(f, { on: true, src, x: src.pos?.x ?? src.x, z: src.pos?.z ?? src.z, life, k: 0, seed: Math.random() * 10 });
}

// Dans un nuage ? except : le souffleur lui-même, qui reste verrouillable.
export function inFog(x, z, except = null) {
  if (!_on) return false;
  for (const f of _fogs) if (f.on && f.src !== except && f.k > 0.5 && Math.hypot(x - f.x, z - f.z) < FOG_R * f.k) return true;
  return false;
}

// Sol glissant (player.js setSurfaceFn, et les ennemis via G.surface).
export function surfaceAt(x, z) {
  if (!_on) return null;
  for (const c of _ices) if (c.on && Math.hypot(x - c.x, z - c.z) < ICE_R * 0.92) return 'ice';
  return null;
}

export function updateHazards(dt, p) {
  if (!_on) return;
  const play = G.phase === 'play', grounded = p.y - G.H(p.x, p.z) < GROUNDED;
  for (const g of _globs) {
    if (!g.on) continue;
    g.t += dt;
    if (g.t >= g.T) { g.on = false; if (play) _land(g, p); }
  }
  for (const f of _fires) {
    if (!f.on) continue;
    f.age += dt;
    if (f.age > FIRE_T) { f.on = false; continue; }
    if (play && grounded && Math.hypot(p.x - f.x, p.z - f.z) < FIRE_R * 0.85) G.hurt();
  }
  for (const c of _ices) if (c.on && (c.age += dt) > ICE_T) c.on = false;
  for (const f of _fogs) {
    if (!f.on) continue;
    const src = 'alive' in f.src ? f.src : null;
    const alive = src ? src.alive : (f.life -= dt) > 0;
    f.k = alive ? Math.min(1, f.k + dt / FOG_IN) : f.k - dt / FOG_OUT;
    if (f.k <= 0) { f.on = false; continue; }
    if (src) { f.x += (src.pos.x - f.x) * Math.min(1, dt * 3); f.z += (src.pos.z - f.z) * Math.min(1, dt * 3); }
  }
  for (const l of _zaps) {
    if (!l.on) continue;
    l.t += dt;
    if (!l.struck && l.t >= l.tele) {
      l.struck = true;
      const sx = Math.sin(l.yaw), sz = Math.cos(l.yaw), dx = p.x - l.x, dz = p.z - l.z;
      const along = dx * sx + dz * sz, side = Math.abs(dx * sz - dz * sx);
      if (play && along > -0.5 && along < l.len + 0.5 && side < ZAP_W / 2 + 0.3) G.hurt();
      for (let k = 0; k <= 6; k++) burst(_v.set(l.x + sx * l.len * k / 6, G.H(l.x, l.z) + 0.3, l.z + sz * l.len * k / 6), k % 2 ? 0xFFE14A : 0xFFFFFF, 8, 9);
      if (!l.quiet) {
        playNoise(3200, { dur: 0.35, vol: 0.22, to: 300, q: 0.6 });
        playTone(70, { dur: 0.4, vol: 0.2, type: 'sawtooth', to: 40, cutoff: 500 });
        if (Math.hypot(dx, dz) < 20) addCameraShake(0.25);
      }
    }
    if (l.t > l.tele + ZAP_STRIKE) l.on = false;
  }
  for (const g of _rings) {
    if (!g.on) continue;
    g.r += RING_V * dt;
    if (g.r > RING_MAX) { g.on = false; continue; }
    // Touché si le bord passe sur la sonde ailleurs que dans un trou (une fois par anneau).
    const dx = p.x - g.x, dz = p.z - g.z;
    if (!play || g.hit || Math.abs(Math.hypot(dx, dz) - g.r) > RING_W / 2 + 0.45) continue;
    const slot = Math.PI * 2 / DASHES, u = ((Math.atan2(dx, dz) - g.rot) / slot % 1 + 1) % 1;
    if (Math.abs(u - 0.5) < DASH_K / 2 + 0.3 / g.r / slot) { g.hit = true; G.hurt(); }
  }
  _draw(G.t);
}

function _draw(t) {
  if (!_meshes.length) return;
  for (const g of _globs) {
    if (!g.on) { _hide(_globIM, g.i); _hide(_globMark, g.i); continue; }
    const u = g.t / g.T;
    _d.position.set(g.fx + (g.tx - g.fx) * u, g.fy + (g.ty - g.fy) * u + 4 * GLOB_ALT * u * (1 - u), g.fz + (g.tz - g.fz) * u);
    _d.rotation.set(t * 5, t * 7, 0); _d.scale.setScalar(1); _d.updateMatrix();
    _globIM.setMatrixAt(g.i, _d.matrix); _globIM.setColorAt(g.i, _c.setHex(g.element === 'feu' ? 0xFFB347 : 0xDDF8FF));
    // Le cercle se resserre à mesure que la boule descend.
    _d.position.set(g.tx, g.ty + 0.08, g.tz); _d.rotation.set(0, 0, 0); _d.scale.setScalar(SPLASH * (1.6 - 0.6 * u)); _d.updateMatrix();
    _globMark.setMatrixAt(g.i, _d.matrix); _globMark.setColorAt(g.i, _c.setHex(ELEMENT_COL[g.element]).multiplyScalar(0.5 + 0.5 * (Math.floor(u * 10) % 2)));
  }
  for (const f of _fires) {
    if (!f.on) {
      _hide(_scorch, f.i); _hide(_fireGlow, f.i);
      for (let k = 0; k < FLAMES; k++) { _hide(_flameO, f.i * FLAMES + k); _hide(_flameI, f.i * FLAMES + k); }
      continue;
    }
    // Les flammes montent vite, vacillent, et retombent la dernière demi-seconde.
    const grow = Math.min(1, f.age / 0.25) * Math.min(1, (FIRE_T - f.age) / 0.5);
    _d.rotation.set(0, 0, 0);
    _d.position.set(f.x, f.y + 0.03, f.z); _d.scale.setScalar(FIRE_R * 1.15); _d.updateMatrix(); _scorch.setMatrixAt(f.i, _d.matrix);
    _d.position.y = f.y + 0.05; _d.scale.setScalar(FIRE_R * 1.6 * (0.6 + 0.4 * grow)); _d.updateMatrix(); _fireGlow.setMatrixAt(f.i, _d.matrix);
    for (let k = 0; k < FLAMES; k++) {
      const a = k / FLAMES * Math.PI * 2 + f.seed, r = FIRE_R * (k % 3 === 0 ? 0.25 : k % 2 ? 0.55 : 0.85);
      const flick = 0.75 + 0.25 * Math.sin(t * (13 + k) + f.seed * 3) * Math.sin(t * 7.3 + k);
      const h = (k % 3 === 0 ? 1.7 : 1.15) * grow * flick;
      _d.position.set(f.x + Math.cos(a) * r, f.y, f.z + Math.sin(a) * r);
      _d.rotation.set(Math.sin(t * 9 + k) * 0.12, 0, Math.cos(t * 8 + k) * 0.12);
      _d.scale.set(1, Math.max(0.0001, h), 1); _d.updateMatrix(); _flameO.setMatrixAt(f.i * FLAMES + k, _d.matrix);
      _d.scale.set(1, Math.max(0.0001, h * 0.9), 1); _d.updateMatrix(); _flameI.setMatrixAt(f.i * FLAMES + k, _d.matrix);
    }
  }
  for (const c of _ices) {
    if (!c.on) { _hide(_iceIM, c.i); continue; }
    const k = Math.min(1, c.age / 0.2) * Math.min(1, (ICE_T - c.age) / 1);
    _d.position.set(c.x, c.y + 0.04, c.z); _d.rotation.set(0, c.rot, 0); _d.scale.setScalar(ICE_R * (0.85 + 0.15 * k)); _d.updateMatrix();
    _iceIM.setMatrixAt(c.i, _d.matrix); _iceIM.setColorAt(c.i, _c.setScalar(k));
  }
  for (const f of _fogs) {
    for (let k = 0; k < PUFFS; k++) {
      const idx = f.i * PUFFS + k;
      if (!f.on) { _hide(_fogIM, idx); continue; }
      // Bouffées en couronnes qui tournent lentement ; elles rapetissent quand le nuage se dissipe.
      const ring = k % 4, a = k * 2.4 + f.seed + t * (0.25 + ring * 0.05) * (k % 2 ? 1 : -1);
      const r = (0.8 + ring * 1.9) * f.k;
      _d.position.set(f.x + Math.cos(a) * r, G.H(f.x, f.z) + 0.7 + (k % 3) * 0.8 + Math.sin(t * 0.8 + k) * 0.2, f.z + Math.sin(a) * r);
      _d.quaternion.copy(camera.quaternion);
      _d.scale.setScalar((2.6 + (k % 3) * 1.1) * f.k); _d.updateMatrix();
      _fogIM.setMatrixAt(idx, _d.matrix);
      _d.rotation.set(0, 0, 0);
    }
  }
  for (const l of _zaps) {
    for (let b = 0; b < BOLTS * SEGS; b++) _hide(_boltIM, l.i * BOLTS * SEGS + b);
    if (!l.on) { _hide(_zapIM, l.i); continue; }
    const y = G.H(l.x, l.z) + 0.06;
    let k;
    if (!l.struck) k = 0.35 + 0.65 * (Math.floor(l.t * (l.t > l.tele * 0.5 ? 18 : 9)) % 2);
    else k = 1 - (l.t - l.tele) / ZAP_STRIKE;
    _d.position.set(l.x, y, l.z); _d.rotation.set(0, l.yaw, 0); _d.scale.set(ZAP_W * (l.struck ? 1.3 : 1), 1, l.len); _d.updateMatrix();
    _zapIM.setMatrixAt(l.i, _d.matrix); _zapIM.setColorAt(l.i, _c.setHex(l.struck ? 0xFFFFFF : 0xFFE14A).multiplyScalar(Math.max(0, k)));
    if (!l.struck) continue;
    // La foudre : trois éclairs en zigzag, du ciel jusqu'à la ligne.
    const sx = Math.sin(l.yaw), sz = Math.cos(l.yaw);
    for (let b = 0; b < BOLTS; b++) {
      const u = (b + 0.5) / BOLTS;
      _a.set(l.x + sx * l.len * u, y + SKY, l.z + sz * l.len * u);
      for (let s = 0; s < SEGS; s++) {
        const last = s === SEGS - 1;
        _b.set(last ? l.x + sx * l.len * u : _a.x + rr(-1.2, 1.2), last ? y : _a.y - SKY / SEGS, last ? l.z + sz * l.len * u : _a.z + rr(-1.2, 1.2));
        _v.subVectors(_a, _b);
        _d.position.copy(_b); _d.quaternion.setFromUnitVectors(_up, _v.clone().normalize()); _d.scale.set(1, _v.length(), 1); _d.updateMatrix();
        _boltIM.setMatrixAt(l.i * BOLTS * SEGS + b * SEGS + s, _d.matrix);
        _a.copy(_b);
      }
    }
    _d.rotation.set(0, 0, 0);
  }
  // Tirets : chacun centré sur le milieu de sa part d'anneau, tangent au cercle ; une lueur au sol dessous.
  const slot = Math.PI * 2 / DASHES;
  for (const g of _rings) for (let k = 0; k < DASHES; k++) {
    const idx = g.i * DASHES + k;
    if (!g.on) { _hide(_dashIM, idx); _hide(_dashGlow, idx); continue; }
    const a = g.rot + (k + 0.5) * slot, len = g.r * slot * DASH_K, fade = Math.min(1, (RING_MAX - g.r) / 4);
    _d.position.set(g.x + Math.sin(a) * g.r, G.H(g.x, g.z), g.z + Math.cos(a) * g.r);
    _d.rotation.set(0, a, 0);   // l'axe x local devient la tangente au cercle
    _d.scale.set(len, RING_H * fade, RING_W); _d.updateMatrix();
    _dashIM.setMatrixAt(idx, _d.matrix); _dashIM.setColorAt(idx, _c.setHex(g.col).lerp(_c2.setHex(0xFFFFFF), 0.25 + 0.2 * Math.sin(t * 20 + k)));
    _d.position.y += 0.05; _d.scale.set(len * 1.3, 1, 2.4); _d.updateMatrix();
    _dashGlow.setMatrixAt(idx, _d.matrix); _dashGlow.setColorAt(idx, _c.setHex(g.col).multiplyScalar(fade));
  }
  _d.rotation.set(0, 0, 0);
  for (const m of _meshes) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
}
