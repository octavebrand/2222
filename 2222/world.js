import * as THREE from 'three';

export const lerp = (a, b, t) => a + (b - a) * t;
export const rr   = (a, b)    => a + Math.random() * (b - a);
export const rp   = a         => a[Math.floor(Math.random() * a.length)];

export function mat(color) {
  return new THREE.MeshPhongMaterial({ color, flatShading: true });
}

export function enableShadows(obj) {
  obj.traverse(child => {
    if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; }
  });
}

// ── RENDERER — antialias natif, pas de post-processing ────────────────────────
export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0xFF9977);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type    = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

export const scene  = new THREE.Scene();
scene.fog = new THREE.Fog(0xFF9977, 40, 140);
export const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 250);

export function H(x, z) {
  return Math.sin(x * .07)  * Math.cos(z * .06)  * 3.5
       + Math.sin(x * .18 + 2.1) * Math.cos(z * .15 + 1.3) * 1.4
       + Math.sin(x * .38 + 0.7) * Math.cos(z * .32 + 2.8) * .5;
}

function slope(x, z) {
  const e  = 0.5;
  const dx = (H(x+e, z) - H(x-e, z)) / (2*e);
  const dz = (H(x, z+e) - H(x, z-e)) / (2*e);
  return Math.min(1, Math.sqrt(dx*dx + dz*dz) * 1.0);
}

export const BOUND = 72;

export const occupiedPositions = [];

export function isFreeSpot(x, z, minDist) {
  for (const p of occupiedPositions) {
    const dx = x - p.x, dz = z - p.z;
    if (Math.sqrt(dx*dx + dz*dz) < minDist) return false;
  }
  return true;
}

export function put(obj, x, z, dy) {
  obj.position.set(x, H(x, z) + (dy || 0), z);
  scene.add(obj);
  occupiedPositions.push({ x, z });
}

export const _dummy = new THREE.Object3D();

export let terrainMesh_ = null;

{
  const geo  = new THREE.PlaneGeometry(200, 200, 110, 110);
  geo.rotateX(-Math.PI / 2);
  const pos  = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = H(x, z);
    pos.setY(i, h);

    const ht    = Math.max(0, Math.min(1, (h + 4) / 8));
    const sl    = slope(x, z);
    const noise = (Math.random() - .5) * 0.05;

    let r = lerp(.55, .45, ht);
    let g = lerp(.78, .65, ht);
    let b = lerp(.35, .28, ht);

    r = lerp(r, r * .82, sl * .35);
    g = lerp(g, g * .88 + .02, sl * .28);
    b = lerp(b, b * .84, sl * .22);

    cols[i*3]   = Math.max(0, Math.min(1, r + noise));
    cols[i*3+1] = Math.max(0, Math.min(1, g + noise * .7));
    cols[i*3+2] = Math.max(0, Math.min(1, b + noise * .4));
  }

  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const terrainMesh = new THREE.Mesh(geo,
    new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 5 })
  );
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);
  terrainMesh_ = terrainMesh;
}

// ── TERRAIN VIVANT ────────────────────────────────────────────────────────────
let _terrainBaseY  = null;
let _terrainT      = 0;
let _terrainFrame  = 0;

{
  const pos = terrainMesh_.geometry.attributes.position;
  _terrainBaseY = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) _terrainBaseY[i] = pos.getY(i);
}

export function terrainWave(x, z) {
  return Math.sin(x * 0.14 + _terrainT * 0.6) * Math.cos(z * 0.11 + _terrainT * 0.45) * 2.0
       + Math.sin(x * 0.07 - z * 0.09 + _terrainT * 0.35) * 1.0;
}

export function animateTerrain(t) {
  _terrainT = t;
  const geo = terrainMesh_.geometry;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, _terrainBaseY[i] + terrainWave(x, z));
  }
  pos.needsUpdate = true;
  _terrainFrame++;
  if (_terrainFrame % 2 === 0) geo.computeVertexNormals();
}

export function resetTerrain() {
  const geo = terrainMesh_.geometry;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, _terrainBaseY[i]);
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const WIRE_BG = 0x080820;

export function setWireframe(enabled, restoreFogColor) {
  scene.traverse(obj => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach(m => { if ('wireframe' in m) m.wireframe = enabled; });
  });
  const bg = enabled ? WIRE_BG : (restoreFogColor ?? 0xFF9977);
  renderer.setClearColor(bg);
  scene.fog.color.setHex(bg);
  document.body.style.background = '#' + bg.toString(16).padStart(6, '0');
}