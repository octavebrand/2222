import * as THREE from 'three';
import { scene } from '../../world.js';
import { buildPath, buildOvalPts } from './path.js';

export const ROAD_W    = 12;
export const ROAD_HALF = ROAD_W / 2 - 0.7;
export let   circuitPath = null;

const _objs       = [];
const _envObjects = [];
const _envPlanets = [];
let _edgeMatL = null, _edgeMatR = null;

function _orbitPos(angle, r, tilt, axisA) {
  const xi = r * Math.cos(angle);
  const yi = r * Math.sin(angle) * Math.sin(tilt);
  const zi = r * Math.sin(angle) * Math.cos(tilt);
  const c = Math.cos(axisA), s = Math.sin(axisA);
  return { x: xi * c + zi * s, y: yi + 60, z: -xi * s + zi * c };
}

function _initEnv() {
  // Champ d'étoiles propre au circuit — fog:false pour percer le brouillard serré
  const N = 700, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    const r  = 160 + Math.random() * 50;
    pos[i*3]   = r * Math.sin(ph) * Math.cos(th);
    pos[i*3+1] = Math.abs(r * Math.cos(ph)) + 8;
    pos[i*3+2] = r * Math.sin(ph) * Math.sin(th);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xCCDDFF, size: 0.85, sizeAttenuation: true, transparent: true, opacity: 0.85 });
  starMat.fog = false;
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars); _envObjects.push(stars);

  // 3 planètes neon
  const DEFS = [
    { r: 38, col: 0x6600EE, emv: 0x220055, atm: 0xAA44FF, ring: 0x7722FF, rTilt:  0.45, oR: 240, oTilt: 0.22, oSpd: 0.007, oPh: 0.15, axA: 0 },
    { r: 24, col: 0x00EEDD, emv: 0x003333, atm: 0x44FFEE,                               oR: 195, oTilt: 0.30, oSpd: 0.013, oPh: 0.55, axA: Math.PI * 0.6 },
    { r: 48, col: 0xFF0066, emv: 0x440011, atm: 0xFF44AA, ring: 0xFF2288, rTilt: -0.38, oR: 265, oTilt: 0.18, oSpd: 0.005, oPh: 0.80, axA: Math.PI * 1.2 },
  ];

  for (const d of DEFS) {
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
      ring.rotation.x = d.rTilt;
      g.add(ring);
    }

    const p0 = _orbitPos(d.oPh, d.oR, d.oTilt, d.axA);
    g.position.set(p0.x, p0.y, p0.z);
    scene.add(g); _envObjects.push(g);
    _envPlanets.push({ group: g, sphere, ...d });
  }
}

function _buildEdgeStrip(path, offset, w, mat) {
  const pts = path.pts;
  const N   = pts.length;
  const pos = [], idx = [];
  for (let i = 0; i < N; i++) {
    const d = path.totalLen * i / N;
    const { pos: p, right } = path.getAt(d);
    const L = p.clone().addScaledVector(right, offset + w / 2);
    const R = p.clone().addScaledVector(right, offset - w / 2);
    L.y += 0.03; R.y += 0.03;
    pos.push(L.x, L.y, L.z, R.x, R.y, R.z);
    if (i > 0) {
      const a = (i - 1) * 2, b = i * 2;
      idx.push(a, b, a + 1,  b, b + 1, a + 1);
    }
  }
  const a = (N - 1) * 2;
  idx.push(a, 0, a + 1,  0, 1, a + 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh); _objs.push(mesh);
}

function _buildRibbon(path, w, mat) {
  const pts = path.pts;
  const N   = pts.length;
  const pos = [], uvs = [], idx = [];

  for (let i = 0; i < N; i++) {
    const d = path.totalLen * i / N;
    const { pos: p, right } = path.getAt(d);
    const L = p.clone().addScaledVector(right,  w / 2);
    const R = p.clone().addScaledVector(right, -w / 2);
    pos.push(L.x, L.y, L.z, R.x, R.y, R.z);
    const v = d / path.totalLen;  // 0→1 around full loop
    uvs.push(0, v, 1, v);
    if (i > 0) {
      const a = (i - 1) * 2, b = i * 2;
      idx.push(a, b, a + 1,  b, b + 1, a + 1);
    }
  }
  const a = (N - 1) * 2;
  idx.push(a, 0, a + 1,  0, 1, a + 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv',       new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh); _objs.push(mesh);
}

function _makeRoadTex(totalLen) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0C0C14'; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(255,34,136,0.25)'; ctx.lineWidth = 2;
  for (const x of [42, 85, 170, 213]) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1.5;
  ctx.setLineDash([24, 24]);
  ctx.beginPath(); ctx.moveTo(128, 0); ctx.lineTo(128, 256); ctx.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, totalLen / 8);
  return tex;
}

export function initTrack() {
  const pts   = buildOvalPts();
  circuitPath = buildPath(pts);
  const L     = circuitPath.totalLen;

  _buildRibbon(circuitPath, ROAD_W,
    new THREE.MeshPhongMaterial({ map: _makeRoadTex(L), color: 0xAAAAAA, shininess: 60 }));
  _buildRibbon(circuitPath, ROAD_W + 1.0,
    new THREE.MeshBasicMaterial({ color: 0xFF2288, side: THREE.BackSide }));

  const EDGE = ROAD_W / 2;
  _edgeMatL = new THREE.MeshBasicMaterial({ color: 0x00FFFF });
  _edgeMatR = new THREE.MeshBasicMaterial({ color: 0xAA00FF });
  _buildEdgeStrip(circuitPath,  EDGE - 0.12, 0.28, _edgeMatL);
  _buildEdgeStrip(circuitPath, -EDGE + 0.12, 0.28, _edgeMatR);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(800, 800),
    new THREE.MeshPhongMaterial({ color: 0x060609 })
  );
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.08;
  scene.add(floor); _objs.push(floor);

  // Quelques lumières aux positions clés (turns + milieu des lignes droites)
  for (let i = 0; i < 6; i++) {
    const { pos } = circuitPath.getAt(L * i / 6);
    const col     = [0xFF2288, 0x22CCFF, 0xAA22FF][i % 3];
    const pl      = new THREE.PointLight(col, 3.5, 55);
    pl.position.set(pos.x, pos.y + 4, pos.z);
    scene.add(pl); _objs.push(pl);
  }
  // Lumière ambiante néon
  const amb = new THREE.AmbientLight(0x110022, 1.2);
  scene.add(amb); _objs.push(amb);

  _initEnv();
}

export function updateTrackEdges(elapsed) {
  if (!_edgeMatL) return;
  const hue = (elapsed * 0.1) % 1;
  _edgeMatL.color.setHSL(hue, 1.0, 0.55);
  _edgeMatR.color.setHSL((hue + 0.5) % 1, 1.0, 0.55);

  const now = performance.now() / 1000;
  for (const p of _envPlanets) {
    const pos = _orbitPos(now * p.oSpd + p.oPh, p.oR, p.oTilt, p.axA);
    p.group.position.set(pos.x, pos.y, pos.z);
    p.sphere.rotation.y = elapsed * 0.04;
  }
}

export function disposeTrack() {
  for (const o of _objs) {
    if (o.isLight) { scene.remove(o); continue; }
    o.geometry?.dispose();
    [].concat(o.material).forEach(m => { m.map?.dispose(); m.dispose(); });
    scene.remove(o);
  }
  for (const o of _envObjects) {
    o.traverse(c => {
      if (c.geometry) c.geometry.dispose();
      if (c.material) [].concat(c.material).forEach(m => m.dispose());
    });
    scene.remove(o);
  }
  _objs.length       = 0;
  _envObjects.length = 0;
  _envPlanets.length = 0;
  circuitPath  = null;
  _edgeMatL = _edgeMatR = null;
}
