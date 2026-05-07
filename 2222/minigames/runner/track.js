import * as THREE from 'three';
import { scene } from '../../world.js';
import { buildPath, buildOvalPts } from './path.js';

export const ROAD_W    = 12;
export const ROAD_HALF = ROAD_W / 2 - 0.7;
export let   circuitPath = null;

const _objs = [];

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
}

export function disposeTrack() {
  for (const o of _objs) {
    if (o.isLight) { scene.remove(o); continue; }
    o.geometry?.dispose();
    [].concat(o.material).forEach(m => { m.map?.dispose(); m.dispose(); });
    scene.remove(o);
  }
  _objs.length = 0;
  circuitPath  = null;
}
