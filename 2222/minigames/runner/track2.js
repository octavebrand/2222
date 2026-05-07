import * as THREE from 'three';
import { scene, occupiedPositions } from '../../world.js';
import { makeTree, makeColumn } from '../../objects.js';
import { buildPath, buildForestPts } from './path.js';

export const ROAD_W2    = 12;
export const ROAD_HALF2 = ROAD_W2 / 2 - 0.7;
export let   circuitPath2 = null;

const _objs = [];
let   _savedOccupiedLen = 0;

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
    const v = d / path.totalLen;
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

function _makeDirtTex(totalLen) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#3D2410'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 280; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = 2 + Math.random() * 9;
    const d = Math.floor((Math.random() - 0.5) * 28);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${40+d},${22+d},${10+d},0.35)`; ctx.fill();
  }
  ctx.strokeStyle = 'rgba(15,8,3,0.28)'; ctx.lineWidth = 9;
  for (const u of [512 * 0.3, 512 * 0.7]) {
    ctx.beginPath(); ctx.moveTo(u, 0); ctx.lineTo(u, 512); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, Math.round(totalLen / 6));
  return tex;
}

export function initTrack2() {
  const pts    = buildForestPts();
  circuitPath2 = buildPath(pts);
  const L      = circuitPath2.totalLen;

  _buildRibbon(circuitPath2, ROAD_W2,
    new THREE.MeshPhongMaterial({ map: _makeDirtTex(L), color: 0xDDAA80, shininess: 4 }));
  _buildRibbon(circuitPath2, ROAD_W2 + 1.0,
    new THREE.MeshBasicMaterial({ color: 0xA09080, side: THREE.BackSide }));

  // Sol herbe (centré sur la boucle, assez grand)
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 600),
    new THREE.MeshPhongMaterial({ color: 0x1A2E0E })
  );
  grass.rotation.x = -Math.PI / 2; grass.position.set(25, -0.3, -105);
  scene.add(grass); _objs.push(grass);

  const ambient = new THREE.AmbientLight(0x3A2808, 1.4);
  scene.add(ambient); _objs.push(ambient);
  const sun = new THREE.DirectionalLight(0xFFCC66, 1.6);
  sun.position.set(8, 12, -20); scene.add(sun); _objs.push(sun);

  // Arbres et colonnes via objects.js — même code que les levels habituels
  _savedOccupiedLen = occupiedPositions.length;

  const DECO_COUNT = 22;
  const step       = L / DECO_COUNT;
  for (let i = 0; i < DECO_COUNT; i++) {
    const d        = i * step + (Math.random() - 0.5) * step * 0.5;
    const { pos, right } = circuitPath2.getAt(d);
    const groundY  = pos.y;
    const side     = i % 2 === 0 ? 1 : -1;
    const lateral  = (ROAD_W2 / 2 + 2 + Math.random() * 7) * side;
    const tx = pos.x + right.x * lateral;
    const tz = pos.z + right.z * lateral;
    const hFn = () => groundY;

    if (i % 5 === 0) {
      // Groupe de 2 colonnes (ruine)
      const c1 = makeColumn(tx,       tz,       hFn);
      const c2 = makeColumn(tx + 2.5, tz + 0.5, hFn);
      _objs.push(c1, c2);
    } else {
      _objs.push(makeTree(tx, tz, hFn));
    }
  }
}

export function disposeTrack2() {
  for (const o of _objs) {
    if (o.isLight) { scene.remove(o); continue; }
    o.traverse(c => {
      if (!c.isMesh) return;
      c.geometry?.dispose();
      [].concat(c.material).forEach(m => { m.map?.dispose(); m.dispose(); });
    });
    scene.remove(o);
  }
  _objs.length = 0;
  // Nettoie les entrées occupiedPositions ajoutées par makeTree/makeColumn
  occupiedPositions.splice(_savedOccupiedLen);
  circuitPath2 = null;
}
