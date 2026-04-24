import * as THREE from 'three';
import { rr, isFreeSpot, occupiedPositions, scene, terrainMesh_, lerp } from '../world.js';
import { makeTree } from '../objects.js';
import { scatterGrass, scatterFerns, scatterRocks } from '../vegetation.js';

// ── HAUTEUR LOCALE — île de Madère ────────────────────────────────────────────
function H3(x, z) {
  const hills = Math.sin(x * .04) * Math.cos(z * .035) * 18
              + Math.sin(x * .09 + 1.2) * Math.cos(z * .08 + 0.8) * 10
              + Math.sin(x * .18 + 2.1) * Math.cos(z * .15 + 1.5) * 5;
  const detail = Math.sin(x * .35) * Math.cos(z * .32) * 1.5;
  const dist = Math.sqrt(x*x + z*z);
  const edge = Math.max(0, (dist - 45) / 30);
  return (hills + detail) * Math.max(0, 1 - edge * 1.8) - edge * 12;
}

function slope3(x, z) {
  const e = 0.5;
  const dx = (H3(x+e, z) - H3(x-e, z)) / (2*e);
  const dz = (H3(x, z+e) - H3(x, z-e)) / (2*e);
  return Math.min(1, Math.sqrt(dx*dx + dz*dz) * 0.45);
}

export const atmosphere = {
  fogColor:     0x2255AA,
  fogNear:      35,
  fogFar:       160,
  dayTimeStart: 120,
  skyPreset:    'default',
};

// ── STATE ─────────────────────────────────────────────────────────────────────
let _terrainMesh    = null;
let _origTerrainMat = null;
const _treeObjects  = [];
let _grassMesh      = null;
let _fernsMeshes    = [];
let _rocksMesh      = null;
const _birds        = [];
const _mountainRings = [];

const _BIRD_COLS = [0xFF4422, 0xFFAA00, 0x44DDFF, 0xFF44AA, 0xAAFF44, 0xFF8833, 0xCC44FF, 0xFFFF44];

// ── TERRAIN LOCAL ─────────────────────────────────────────────────────────────
function buildTerrain() {
  const geo  = new THREE.PlaneGeometry(240, 240, 130, 130);
  geo.rotateX(-Math.PI / 2);
  const pos  = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = H3(x, z);
    pos.setY(i, h);

    const ht    = Math.max(0, Math.min(1, (h + 5) / 30));
    const sl    = slope3(x, z);
    const noise = (Math.random() - .5) * 0.04;

    // Bas des vallées → crêtes
    let r = lerp(0.22, 0.32, ht);
    let g = lerp(0.42, 0.55, ht);
    let b = lerp(0.14, 0.20, ht);

    // Falaises pentues → terre brune
    r = lerp(r, 0.38, sl * 0.8);
    g = lerp(g, 0.28, sl * 0.8);
    b = lerp(b, 0.16, sl * 0.8);

    cols[i*3]   = Math.max(0, Math.min(1, r + noise));
    cols[i*3+1] = Math.max(0, Math.min(1, g + noise * .7));
    cols[i*3+2] = Math.max(0, Math.min(1, b + noise * .4));
  }

  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const mesh = new THREE.Mesh(geo,
    new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 3 })
  );
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// ── HORIZON MONTAGNEUX ────────────────────────────────────────────────────────
function buildMountainRing(R, lean, colHex, heightFn) {
  const SEGS  = 90;
  const verts = [];
  const idx   = [];

  for (let i = 0; i <= SEGS; i++) {
    const a  = (i / SEGS) * Math.PI * 2;
    const xO = Math.cos(a) * R,          zO = Math.sin(a) * R;
    const xI = Math.cos(a) * (R - lean), zI = Math.sin(a) * (R - lean);
    verts.push(xO, -18, zO);
    verts.push(xI, heightFn(a), zI);
  }

  for (let i = 0; i < SEGS; i++) {
    const b = i * 2;
    idx.push(b, b + 2, b + 1);
    idx.push(b + 1, b + 2, b + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo,
    new THREE.MeshPhongMaterial({ color: colHex, flatShading: true, side: THREE.DoubleSide })
  );
  scene.add(mesh);
  return mesh;
}

// Silhouette arrière — grand massif, 3-4 pics larges et majestueux
function _hBack(a) {
  return Math.max(0,
      8
    + Math.sin(a * 3  + 0.4) * 18
    + Math.sin(a * 5  + 1.1) *  9
    + Math.sin(a * 11 + 2.7) *  3
  );
}
// Silhouette milieu — crêtes dentées, fréquences moyennes
function _hMid(a) {
  return Math.max(0,
      6
    + Math.sin(a * 6  + 2.3) * 10
    + Math.sin(a * 13 + 0.8) *  6
    + Math.sin(a * 22 + 3.9) *  2.5
    + Math.sin(a * 37 + 1.5) *  1
  );
}
// Silhouette avant — collines basses et irrégulières, premier plan
function _hFront(a) {
  return Math.max(0,
      4
    + Math.sin(a * 8  + 1.6) *  7
    + Math.sin(a * 19 + 4.2) *  4
    + Math.sin(a * 31 + 0.3) *  2
    + Math.sin(a * 47 + 2.8) *  1
  );
}

// ── OISEAUX ───────────────────────────────────────────────────────────────────
function makeBird(color) {
  const g   = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  const geo = new THREE.PlaneGeometry(1.2, 0.4);

  const wingL = new THREE.Mesh(geo, mat);
  wingL.rotation.z =  0.4;
  wingL.position.x = -0.6;
  g.add(wingL);

  const wingR = new THREE.Mesh(geo, mat);
  wingR.rotation.z = -0.4;
  wingR.position.x =  0.6;
  g.add(wingR);

  return { group: g, wingL, wingR };
}

// ── DISPOSE ───────────────────────────────────────────────────────────────────
function disposeObject(obj) {
  if (obj.geometry) obj.geometry.dispose();
  if (obj.material) {
    if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
    else obj.material.dispose();
  }
}

function disposeGroup(obj) {
  obj.traverse(child => { if (child.isMesh) disposeObject(child); });
  scene.remove(obj);
}

// ── LOAD ──────────────────────────────────────────────────────────────────────
export function load(_scene) {
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });
  _terrainMesh = buildTerrain();

  // Arbres — fond des vallées uniquement (H3 < 3)
  let treesPlaced = 0;
  for (let attempt = 0; attempt < 400 && treesPlaced < 80; attempt++) {
    const x = rr(-55, 55), z = rr(-55, 55);
    if (H3(x, z) >= 3) continue;
    _treeObjects.push(makeTree(x, z, H3));
    treesPlaced++;
  }

  // Végétation
  _grassMesh   = scatterGrass(900, H3);
  _fernsMeshes = scatterFerns(350, H3);
  _rocksMesh   = scatterRocks(20, H3);

  // Horizon montagneux — trois couches, chacune avec sa propre silhouette
  _mountainRings.push(buildMountainRing(148, 18, 0x3A5228, _hBack));   // arrière — grand massif
  _mountainRings.push(buildMountainRing(118, 14, 0x2A3E18, _hMid));    // milieu  — crêtes dentées
  _mountainRings.push(buildMountainRing(108, 12, 0x1A2C10, _hFront));  // avant   — collines basses

  // Oiseaux
  for (let i = 0; i < 25; i++) {
    const color = _BIRD_COLS[Math.floor(Math.random() * _BIRD_COLS.length)];
    const { group, wingL, wingR } = makeBird(color);
    const cx = rr(-50, 50), cz = rr(-50, 50);
    const angle = Math.random() * Math.PI * 2;
    group.userData = {
      angle,
      radius:    rr(8, 35),
      cx, cz,
      height:    H3(cx, cz) + rr(8, 22),
      speed:     rr(0.2, 0.6),
      wingTimer: Math.random() * Math.PI * 2,
      wingPhase: Math.random() * Math.PI * 2,
    };
    group.position.set(
      cx + Math.cos(angle) * group.userData.radius,
      group.userData.height,
      cz + Math.sin(angle) * group.userData.radius
    );
    scene.add(group);
    _birds.push({ group, wingL, wingR });
  }
}

// ── ANIMATE BIRDS ─────────────────────────────────────────────────────────────
export function animateBirds(dt) {
  for (const b of _birds) {
    const d = b.group.userData;
    d.angle     += d.speed * dt;
    d.wingTimer += dt;
    b.group.position.set(
      d.cx + Math.cos(d.angle) * d.radius,
      d.height,
      d.cz + Math.sin(d.angle) * d.radius
    );
    b.group.rotation.y = -d.angle + Math.PI / 2;
    const flap = 0.4 + Math.sin(d.wingTimer * 3 + d.wingPhase) * 0.25;
    b.wingL.rotation.z =  flap;
    b.wingR.rotation.z = -flap;
  }
}

// ── UNLOAD ────────────────────────────────────────────────────────────────────
export function unload(_scene) {
  if (_origTerrainMat) {
    terrainMesh_.material = _origTerrainMat;
    _origTerrainMat = null;
  }

  if (_terrainMesh) { disposeObject(_terrainMesh); scene.remove(_terrainMesh); _terrainMesh = null; }

  _treeObjects.forEach(o => disposeGroup(o));

  if (_rocksMesh) { disposeObject(_rocksMesh); scene.remove(_rocksMesh); }
  _fernsMeshes.forEach(m => { disposeObject(m); scene.remove(m); });
  if (_grassMesh) { disposeObject(_grassMesh); scene.remove(_grassMesh); }

  for (const b of _birds) {
    b.wingL.geometry.dispose(); b.wingL.material.dispose();
    b.wingR.geometry.dispose(); b.wingR.material.dispose();
    scene.remove(b.group);
  }

  _mountainRings.forEach(m => { disposeObject(m); scene.remove(m); });
  _mountainRings.length = 0;

  _treeObjects.length = 0;
  _rocksMesh          = null;
  _fernsMeshes        = [];
  _grassMesh          = null;
  _birds.length       = 0;

  occupiedPositions.length = 0;
}

export function swapTrees() {}
export { H3 as heightFn };
