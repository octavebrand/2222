import * as THREE from 'three';
import { scene, terrainMesh_, occupiedPositions, rr, isFreeSpot } from '../world.js';
import { lockDayTime, unlockDayTime, CYCLE } from '../sky.js';
import { triggerMonologue, setAmbientPool, clearAmbientPool } from '../monologue.js';
import { makeDirector } from '../director.js';
import { npcs, makeRedBall } from '../npc.js';
import * as race from '../minigames/race.js';
import { MONOLOGUES } from '../dialogues.js';

const LOCK_T = 0.92 * CYCLE;
function H7() { return 0; }

export const atmosphere = {
  fogColor: 0x05080F,
  fogNear:  28,
  fogFar:   90,
};

let _origTerrainMat = null;
let _director       = null;
let _redBallNPC     = null;
const _objects      = [];
const _lights       = [];
const _planets      = [];

function disposeObj(o) {
  if (o.geometry) o.geometry.dispose();
  if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
}

// ── SOL NOIR + GRILLE ─────────────────────────────────────────────────────────
function buildGround() {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(800, 800),
    new THREE.MeshPhongMaterial({ color: 0x060609 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.08;
  scene.add(floor); _objects.push(floor);

  const gridMat = new THREE.MeshBasicMaterial({ color: 0x002233 });
  const HALF = 11, STEP = 7;
  for (let i = -HALF; i <= HALF; i++) {
    const lh = new THREE.Mesh(new THREE.PlaneGeometry(HALF * STEP * 2, 0.05), gridMat);
    lh.rotation.x = -Math.PI / 2; lh.position.set(0, 0.005, i * STEP);
    scene.add(lh); _objects.push(lh);
    const lv = new THREE.Mesh(new THREE.PlaneGeometry(0.05, HALF * STEP * 2), gridMat);
    lv.rotation.x = -Math.PI / 2; lv.position.set(i * STEP, 0.005, 0);
    scene.add(lv); _objects.push(lv);
  }
}

// ── ÉTOILES ────────────────────────────────────────────────────────────────────
function buildStars() {
  const N = 700, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    const r  = 160 + Math.random() * 50;
    pos[i*3]   = r * Math.sin(ph) * Math.cos(th);
    pos[i*3+1] = Math.abs(r * Math.cos(ph)) + 8;
    pos[i*3+2] = r * Math.sin(ph) * Math.sin(th);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xCCDDFF, size: 0.85, sizeAttenuation: true, transparent: true, opacity: 0.85 });
  mat.fog = false;
  const stars = new THREE.Points(geo, mat);
  scene.add(stars); _objects.push(stars);
}

// ── PLANÈTES EN ORBITE ────────────────────────────────────────────────────────
function _orbitPos(angle, r, tilt, axisA) {
  const xi = r * Math.cos(angle);
  const yi = r * Math.sin(angle) * Math.sin(tilt);
  const zi = r * Math.sin(angle) * Math.cos(tilt);
  const c = Math.cos(axisA), s = Math.sin(axisA);
  return { x: xi * c + zi * s, y: yi + 60, z: -xi * s + zi * c };
}

const PLANET_DEFS = [
  { r: 38, col: 0x6600EE, emv: 0x220055, atm: 0xAA44FF, ring: 0x7722FF, rTilt:  0.45, oR: 240, oTilt: 0.22, oSpd: 0.007, oPh: 0.15, axA: 0 },
  { r: 24, col: 0x00EEDD, emv: 0x003333, atm: 0x44FFEE,                               oR: 195, oTilt: 0.30, oSpd: 0.013, oPh: 0.55, axA: Math.PI * 0.6 },
  { r: 48, col: 0xFF0066, emv: 0x440011, atm: 0xFF44AA, ring: 0xFF2288, rTilt: -0.38, oR: 265, oTilt: 0.18, oSpd: 0.005, oPh: 0.80, axA: Math.PI * 1.2 },
];

function buildPlanets() {
  for (const d of PLANET_DEFS) {
    const g    = new THREE.Group();
    const sMat = new THREE.MeshPhongMaterial({ color: d.col, emissive: d.emv, emissiveIntensity: 0.12, shininess: 14 });
    sMat.fog   = false;
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(d.r, 32, 24), sMat);
    g.add(sphere);
    const gMat = new THREE.MeshBasicMaterial({ color: d.atm, transparent: true, opacity: 0.22, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending });
    gMat.fog = false;
    g.add(new THREE.Mesh(new THREE.SphereGeometry(d.r * 1.12, 20, 16), gMat));
    if (d.ring) {
      const rMat = new THREE.MeshBasicMaterial({ color: d.ring, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
      rMat.fog = false;
      const ring = new THREE.Mesh(new THREE.RingGeometry(d.r * 1.45, d.r * 2.2, 64), rMat);
      ring.rotation.x = d.rTilt; g.add(ring);
    }
    const p0 = _orbitPos(d.oPh, d.oR, d.oTilt, d.axA);
    g.position.set(p0.x, p0.y, p0.z);
    scene.add(g); _objects.push(g);
    _planets.push({ group: g, sphere, ...d });
  }
}

// ── STRUCTURES NÉON ───────────────────────────────────────────────────────────
function buildNeonStructures() {
  // Bandes de sol type piste
  for (const [z, col] of [[0, 0xFF2288], [15, 0x00FFFF], [-15, 0xAA00FF]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(400, 0.06), new THREE.MeshBasicMaterial({ color: col }));
    m.rotation.x = -Math.PI / 2; m.position.set(0, 0.01, z);
    scene.add(m); _objects.push(m);
  }

  // Anneaux flottants
  const RINGS = [
    [  0, 8, -20, 6, 0x00FFFF ],
    [-18, 6, -10, 4, 0xFF2288 ],
    [ 20,10, -15, 5, 0xAA00FF ],
    [ 10, 5,  12, 3.5, 0x00EEDD ],
    [-25,12, -32, 7, 0x6600EE ],
  ];
  for (const [x, y, z, r, col] of RINGS) {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(r, 0.08, 8, 48),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })
    );
    mesh.position.set(x, y, z); mesh.rotation.x = Math.PI / 2;
    scene.add(mesh); _objects.push(mesh);
  }

  // Piliers sombres avec bande néon
  const pillarMat = new THREE.MeshPhongMaterial({ color: 0x0A0A1A, shininess: 80 });
  const dummy     = new THREE.Object3D();
  const imPillar  = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 12, 6), pillarMat, 4);
  const POS = [[-22, -26], [22, -26], [-22, 22], [22, 22]];
  POS.forEach(([px, pz], i) => {
    dummy.position.set(px, 6, pz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
    dummy.updateMatrix(); imPillar.setMatrixAt(i, dummy.matrix);
    const col = i % 2 === 0 ? 0x00FFFF : 0xFF2288;
    const stripe = new THREE.Mesh(
      new THREE.TorusGeometry(0.35, 0.06, 6, 12),
      new THREE.MeshBasicMaterial({ color: col })
    );
    stripe.position.set(px, 4 + i * 1.5, pz);
    scene.add(stripe); _objects.push(stripe);
  });
  imPillar.instanceMatrix.needsUpdate = true;
  scene.add(imPillar); _objects.push(imPillar);

  // Halos additifs au sol
  const addMat = col => new THREE.MeshBasicMaterial({
    color: col, transparent: true, opacity: 0.14,
    depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  for (const [x, z, r, col] of [[0, -20, 18, 0x00FFFF], [-18, 10, 12, 0xFF2288], [20, -10, 14, 0xAA00FF]]) {
    const h = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), addMat(col));
    h.rotation.x = -Math.PI / 2; h.position.set(x, 0.02, z);
    scene.add(h); _objects.push(h);
  }
}

// ── LUMIÈRES ──────────────────────────────────────────────────────────────────
function buildLights() {
  const amb = new THREE.AmbientLight(0x110022, 1.2);
  scene.add(amb); _lights.push(amb);

  // Max 3 PointLights
  [[0x22CCFF, 0, 5, -20], [0xFF2288, -15, 5, 10], [0xAA22FF, 20, 5, -10]].forEach(([col, x, y, z]) => {
    const pl = new THREE.PointLight(col, 3.5, 55);
    pl.position.set(x, y, z);
    scene.add(pl); _lights.push(pl);
  });
}

// ── ANIMATION (planètes + anneaux) ────────────────────────────────────────────
export function animate(dt) {
  const now = performance.now() / 1000;
  for (const p of _planets) {
    const pos = _orbitPos(now * p.oSpd + p.oPh, p.oR, p.oTilt, p.axA);
    p.group.position.set(pos.x, pos.y, pos.z);
    p.sphere.rotation.y += dt * 0.04;
  }
}

// ── LOAD / UNLOAD ─────────────────────────────────────────────────────────────
export function load() {
  triggerMonologue(MONOLOGUES.l7_arrival, 'l7_arrival');
  setAmbientPool([]);
  lockDayTime(LOCK_T);
  _origTerrainMat       = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });

  buildGround();
  buildStars();
  buildPlanets();
  buildNeonStructures();
  buildLights();
  _director = makeDirector(0); // circuit Neon

  let rbx, rbz;
  do { rbx = rr(-35, 35); rbz = rr(-35, 35); } while (!isFreeSpot(rbx, rbz, 8));
  _redBallNPC = makeRedBall(rbx, rbz, 7);
}

export function unload() {
  clearAmbientPool();
  unlockDayTime();
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }

  _objects.forEach(o => { disposeObj(o); scene.remove(o); });
  _objects.length = 0;
  _lights.forEach(l => scene.remove(l));
  _lights.length = 0;
  _planets.length = 0;
  if (_director) { _director.dispose(); _director = null; }
  if (_redBallNPC) {
    race.dispose(_redBallNPC);
    _redBallNPC.mesh.traverse(child => { if (child.isMesh) disposeObj(child); });
    scene.remove(_redBallNPC.mesh);
    const i = npcs.indexOf(_redBallNPC); if (i >= 0) npcs.splice(i, 1);
    _redBallNPC = null;
  }
  occupiedPositions.length = 0;
}

export const heightFn = H7;
export function swapTrees() {}
