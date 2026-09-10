import * as THREE from 'three';
import { scene } from '../../world.js';
import { buildPath, buildOceanPts } from './path.js';

export const ROAD_W4    = 11;
export const ROAD_HALF4 = ROAD_W4 / 2 - 0.7;
export let   circuitPath4 = null;

const PROJ_COUNT   = 7;
const PROJ_FALL    = 6;       // u/s chute verticale
const PROJ_HIT_R   = 3.5;    // rayon de collision
const FIRE_MIN     = 3.5;
const FIRE_MAX     = 6.5;
const ORBIT_R      = 56;
const ORBIT_CX     =  0;
const ORBIT_CZ     = -55;
const ORBIT_Y      = 24;
const ORBIT_SPEED  = 0.12;   // rad/s

const _objs   = [];
const _groups = [];
const _dummy  = new THREE.Object3D();
let _inScene  = false;

let _creatureGroup = null;
let _bodyMesh      = null;
let _projMesh      = null;
let _creatureAngle = 0;
let _fireTimer     = 3;
const _projData    = [];

// ── TERRAIN HEIGHT (ocean floor) ─────────────────────────────────────────────
function _h(x, z) {
  return 0.8 * Math.sin(x * 0.08 + 0.5) * Math.cos(z * 0.07 + 1.0)
       + 0.4 * Math.sin(x * 0.15) * Math.cos(z * 0.12)
       + 0.2 * Math.sin(x * 0.25 + 2.0) * Math.cos(z * 0.22 + 0.5);
}

// ── RIBBON ───────────────────────────────────────────────────────────────────
function _buildRibbon(path, w, mat) {
  const N = path.pts.length;
  const pos = [], uvs = [], idx = [];
  for (let i = 0; i < N; i++) {
    const d = path.totalLen * i / N;
    const { pos: p, right } = path.getAt(d);
    pos.push(p.x + right.x * w/2, p.y, p.z + right.z * w/2,
             p.x - right.x * w/2, p.y, p.z - right.z * w/2);
    uvs.push(0, d / path.totalLen, 1, d / path.totalLen);
    if (i > 0) {
      const a = (i-1)*2, b = i*2;
      idx.push(a, b, a+1,  b, b+1, a+1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv',       new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh); _objs.push(mesh);
}

// ── TERRAIN ───────────────────────────────────────────────────────────────────
function _buildTerrain() {
  const geo = new THREE.PlaneGeometry(400, 420, 48, 48);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -55);

  const pos    = geo.attributes.position;
  const colBuf = new Float32Array(pos.count * 3);
  const cAbyss = new THREE.Color(0x03050D);
  const cSand  = new THREE.Color(0x0A0E22);
  const cRise  = new THREE.Color(0x111828);
  const _c     = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const h = _h(pos.getX(i), pos.getZ(i));
    pos.setY(i, h);
    const t = Math.max(0, Math.min(1, (h + 1.4) / 2.8));
    _c.lerpColors(cAbyss, t > 0.6 ? cRise : cSand, t);
    colBuf[i*3] = _c.r; colBuf[i*3+1] = _c.g; colBuf[i*3+2] = _c.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colBuf, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 1 }));
  scene.add(mesh); _objs.push(mesh);
}

// ── COLONNES INSTANCIÉES ─────────────────────────────────────────────────────
function _buildColumns(path) {
  const COUNT = 28;
  const mat   = new THREE.MeshPhongMaterial({ color: 0xC0B8A8, flatShading: true });
  const geo   = new THREE.CylinderGeometry(0.9, 1.05, 1, 7);
  const mesh  = new THREE.InstancedMesh(geo, mat, COUNT);
  const L     = path.totalLen;
  let idx     = 0;
  for (let i = 0; idx < COUNT && i < COUNT * 4; i++) {
    const d    = Math.random() * L;
    const { pos, right } = path.getAt(d);
    const side = i % 2 === 0 ? 1 : -1;
    const lat  = (ROAD_W4 / 2 + 1.5 + Math.random() * 20) * side;
    const tx   = pos.x + right.x * lat;
    const tz   = pos.z + right.z * lat;
    const visH = 1.5 + Math.random() * 5.5;
    const gy   = _h(tx, tz);
    _dummy.position.set(tx, gy + visH * 0.5, tz);
    _dummy.rotation.set(0, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.12);
    _dummy.scale.set(0.6 + Math.random() * 0.5, visH, 0.6 + Math.random() * 0.5);
    _dummy.updateMatrix();
    mesh.setMatrixAt(idx++, _dummy.matrix);
  }
  mesh.count = idx;
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh); _objs.push(mesh);
}

// ── ORBES BIOLUMINESCENTS ─────────────────────────────────────────────────────
function _buildBioOrbs(path) {
  const COUNT = 40;
  const geo   = new THREE.SphereGeometry(0.22, 6, 4);
  const mat   = new THREE.MeshBasicMaterial({ color: 0xFFFFFF });
  const mesh  = new THREE.InstancedMesh(geo, mat, COUNT);
  const _col  = new THREE.Color();
  const L     = path.totalLen;
  const COLS  = [0x00AAFF, 0x00DDFF, 0x6600FF, 0x8800DD, 0x00FFCC];
  let idx     = 0;
  for (let i = 0; idx < COUNT && i < COUNT * 3; i++) {
    const d    = Math.random() * L;
    const { pos, right } = path.getAt(d);
    const side = i % 2 === 0 ? 1 : -1;
    const lat  = (ROAD_W4 / 2 + 0.8 + Math.random() * 22) * side;
    const tx   = pos.x + right.x * lat;
    const tz   = pos.z + right.z * lat;
    const gy   = _h(tx, tz) + 0.2 + Math.random() * 3;
    _dummy.position.set(tx, gy, tz);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(0.5 + Math.random() * 2.0);
    _dummy.updateMatrix();
    mesh.setMatrixAt(idx, _dummy.matrix);
    _col.setHex(COLS[Math.floor(Math.random() * COLS.length)]);
    mesh.setColorAt(idx, _col);
    idx++;
  }
  mesh.count = idx;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh); _objs.push(mesh);
}

// ── FILAMENTS BIOLUMINESCENTS ────────────────────────────────────────────────
function _buildFilaments(path) {
  const L = path.totalLen;

  // Grands filaments (kelp) — fins, hauts, légèrement inclinés
  {
    const COUNT = 80;
    const geo   = new THREE.CylinderGeometry(0.035, 0.065, 1, 4);
    const COLS  = [0x00FFAA, 0x00DDFF, 0x44FFCC, 0x00BBFF];
    for (const hex of COLS) {
      const mat  = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.75 });
      const n    = Math.floor(COUNT / COLS.length);
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      let idx    = 0;
      for (let i = 0; idx < n && i < n * 4; i++) {
        const d    = Math.random() * L;
        const { pos, right } = path.getAt(d);
        const side = i % 2 === 0 ? 1 : -1;
        const lat  = (ROAD_W4 / 2 + 1.2 + Math.random() * 28) * side;
        const tx   = pos.x + right.x * lat;
        const tz   = pos.z + right.z * lat;
        const h    = 3 + Math.random() * 7;
        const tiltA = (Math.random() - 0.5) * 0.35;
        const tiltB = (Math.random() - 0.5) * 0.35;
        _dummy.position.set(tx, _h(tx, tz) + h / 2, tz);
        _dummy.rotation.set(tiltA, Math.random() * Math.PI * 2, tiltB);
        _dummy.scale.set(1, h, 1);
        _dummy.updateMatrix();
        mesh.setMatrixAt(idx++, _dummy.matrix);
      }
      mesh.count = idx;
      mesh.instanceMatrix.needsUpdate = true;
      scene.add(mesh); _objs.push(mesh);
    }
  }

  // Touffes courtes — plus denses, regroupées près de la route
  {
    const COUNT = 100;
    const geo   = new THREE.CylinderGeometry(0.025, 0.05, 1, 3);
    const COLS  = [0x00FFDD, 0x88FFBB, 0x00AAFF];
    for (const hex of COLS) {
      const mat  = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.6 });
      const n    = Math.floor(COUNT / COLS.length);
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      let idx    = 0;
      for (let i = 0; idx < n && i < n * 4; i++) {
        const d    = Math.random() * L;
        const { pos, right } = path.getAt(d);
        const side = i % 2 === 0 ? 1 : -1;
        const lat  = (ROAD_W4 / 2 + 0.5 + Math.random() * 12) * side;
        const tx   = pos.x + right.x * lat;
        const tz   = pos.z + right.z * lat;
        const h    = 1 + Math.random() * 2.5;
        _dummy.position.set(tx, _h(tx, tz) + h / 2, tz);
        _dummy.rotation.set((Math.random() - 0.5) * 0.5, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.5);
        _dummy.scale.set(1, h, 1);
        _dummy.updateMatrix();
        mesh.setMatrixAt(idx++, _dummy.matrix);
      }
      mesh.count = idx;
      mesh.instanceMatrix.needsUpdate = true;
      scene.add(mesh); _objs.push(mesh);
    }
  }
}

// ── CRÉATURE ─────────────────────────────────────────────────────────────────
function _buildCreature() {
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshPhongMaterial({
    color: 0x1A0030, emissive: 0x5500AA, emissiveIntensity: 1.4,
    transparent: true, opacity: 0.92, shininess: 50,
  });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(4.5, 2), bodyMat);
  g.add(body);
  _bodyMesh = body;

  // Anneaux de pulsation concentriques
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x8800FF, transparent: true, opacity: 0.4, side: THREE.DoubleSide });
  for (let r = 0; r < 3; r++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(5 + r * 2.2, 5.4 + r * 2.2, 24), ringMat.clone());
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -1 - r * 0.5;
    g.add(ring);
  }

  const tentMat = new THREE.MeshPhongMaterial({
    color: 0x110022, emissive: 0x440066, emissiveIntensity: 0.9,
    transparent: true, opacity: 0.75,
  });
  for (let i = 0; i < 12; i++) {
    const a    = (i / 12) * Math.PI * 2;
    const tLen = 9 + Math.random() * 10;
    const t    = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.02, tLen, 4), tentMat);
    t.position.set(Math.cos(a) * 3.8, -tLen / 2 - 3.2, Math.sin(a) * 3.8);
    g.add(t);
  }

  scene.add(g); _groups.push(g);
  return g;
}

// ── PROJECTILES ───────────────────────────────────────────────────────────────
function _buildProjectiles() {
  const geo = new THREE.SphereGeometry(0.7, 8, 6);
  const mat = new THREE.MeshPhongMaterial({
    color: 0x440066, emissive: 0xBB00EE, emissiveIntensity: 1.6,
    transparent: true, opacity: 0.92,
  });
  _projMesh = new THREE.InstancedMesh(geo, mat, PROJ_COUNT);
  _projMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(_projMesh); _objs.push(_projMesh);
  _projData.length = 0;
  for (let i = 0; i < PROJ_COUNT; i++) {
    _projData.push({ active: false, x: 0, y: -500, z: 0, vx: 0, vz: 0 });
    _dummy.position.set(0, -500, 0); _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(1);
    _dummy.updateMatrix(); _projMesh.setMatrixAt(i, _dummy.matrix);
  }
  _projMesh.instanceMatrix.needsUpdate = true;
}

function _fire(playerPos) {
  const slot = _projData.findIndex(p => !p.active);
  if (slot < 0 || !_creatureGroup) return;
  const p   = _projData[slot];
  const cx  = _creatureGroup.position.x;
  const cy  = _creatureGroup.position.y - 5;
  const cz  = _creatureGroup.position.z;
  p.active  = true;
  p.x = cx; p.y = cy; p.z = cz;
  const tx  = playerPos.x + (Math.random() - 0.5) * 14;
  const tz  = playerPos.z + (Math.random() - 0.5) * 14;
  const tFall = Math.max(0.5, (cy - 2.0) / PROJ_FALL);
  p.vx = (tx - cx) / tFall;
  p.vz = (tz - cz) / tFall;
}

function _resetState() {
  _creatureAngle = 0;
  _fireTimer     = 3;
  for (const p of _projData) { p.active = false; p.y = -500; }
}

// ── INIT / DISPOSE ────────────────────────────────────────────────────────────
export function initTrack4() {
  if (_inScene) {
    for (const o of _objs)   scene.add(o);
    for (const g of _groups) scene.add(g);
    _resetState();
    return;
  }
  _objs.length = 0; _groups.length = 0; _projData.length = 0;

  const pts = buildOceanPts();
  circuitPath4 = buildPath(pts);

  // Routes — fond sombre + bordure violette + filet lumineux central
  _buildRibbon(circuitPath4, ROAD_W4,
    new THREE.MeshPhongMaterial({ color: 0x0A0030, emissive: 0x2200AA, emissiveIntensity: 0.9, shininess: 18 }));
  _buildRibbon(circuitPath4, ROAD_W4 + 1.8,
    new THREE.MeshBasicMaterial({ color: 0x3300AA, side: THREE.BackSide }));
  _buildRibbon(circuitPath4, 1.4,
    new THREE.MeshBasicMaterial({ color: 0x7700FF }));

  _buildTerrain();

  const amb = new THREE.AmbientLight(0x102858, 2.2); scene.add(amb); _objs.push(amb);
  const sun = new THREE.DirectionalLight(0x2060CC, 0.9); sun.position.set(0, 10, 30);
  scene.add(sun); _objs.push(sun);

  _buildColumns(circuitPath4);
  _buildBioOrbs(circuitPath4);
  _buildFilaments(circuitPath4);
  _creatureGroup = _buildCreature();
  _buildProjectiles();

  _resetState();
  _inScene = true;
}

export function disposeTrack4() {
  for (const o of _objs)   scene.remove(o);
  for (const g of _groups) scene.remove(g);
  _inScene = false;
}

// ── UPDATE (appelé chaque frame par animateRunner) ────────────────────────────
// Retourne true si un projectile touche le joueur.
export function updateOceanCreature(dt, playerPos) {
  if (!_creatureGroup || !_projMesh) return false;

  // Orbite lente
  _creatureAngle += ORBIT_SPEED * dt;
  _creatureGroup.position.set(
    ORBIT_CX + ORBIT_R * Math.cos(_creatureAngle),
    ORBIT_Y,
    ORBIT_CZ + ORBIT_R * Math.sin(_creatureAngle)
  );
  _creatureGroup.rotation.y = -_creatureAngle + Math.PI;

  // Pulsation du corps
  if (_bodyMesh) {
    _bodyMesh.material.emissiveIntensity = 1.0 + 0.5 * Math.sin(Date.now() * 0.0025);
  }

  // Tir
  _fireTimer -= dt;
  if (_fireTimer <= 0) {
    _fireTimer = FIRE_MIN + Math.random() * (FIRE_MAX - FIRE_MIN);
    _fire(playerPos);
  }

  // Projectiles
  let hit = false;
  for (let i = 0; i < PROJ_COUNT; i++) {
    const p = _projData[i];
    if (!p.active) {
      _dummy.position.set(0, -500, 0); _dummy.scale.setScalar(1); _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix(); _projMesh.setMatrixAt(i, _dummy.matrix);
      continue;
    }
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.y -= PROJ_FALL * dt;
    if (p.y < 2.1) { p.active = false; }

    const dx = p.x - playerPos.x, dy = p.y - playerPos.y, dz = p.z - playerPos.z;
    if (dx*dx + dy*dy + dz*dz < PROJ_HIT_R * PROJ_HIT_R) { p.active = false; hit = true; }

    _dummy.position.set(p.x, p.y, p.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix(); _projMesh.setMatrixAt(i, _dummy.matrix);
  }
  _projMesh.instanceMatrix.needsUpdate = true;

  return hit;
}
