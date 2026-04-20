import * as THREE from 'three';
import { scene, H, rr, _dummy } from './world.js';
import { beatSin } from './beat.js';

// Références aux meshes pour l'animation beat
let _grassMesh = null;
let _stemMesh  = null;
let _petalMesh = null;

export function animateVegetation() {
  if (_grassMesh) {
    const wave = beatSin() * 0.004;
    _grassMesh.rotation.x = wave;
    _grassMesh.rotation.z = wave * 0.5;
  }
  if (_stemMesh) {
    const sway = -beatSin() * 0.012;
    _stemMesh.rotation.x = sway;
    _stemMesh.rotation.z = sway * 0.6;
  }
  if (_petalMesh) {
    _petalMesh.rotation.x = -beatSin() * 0.010;
  }
}

export function scatterGrass(count) {
  const BLADES    = count * 7;
  const geo       = new THREE.ConeGeometry(.04, 1, 3);
  const grassCols = [0x4A6B30, 0x5A7B3A, 0x3A5B28, 0x6A8B40, 0x304A20, 0x7A9B45];
  const mesh      = new THREE.InstancedMesh(geo,
    new THREE.MeshPhongMaterial({ flatShading: true }), BLADES);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  let idx = 0;
  for (let p = 0; p < count; p++) {
    const px = rr(-68, 68), pz = rr(-68, 68), py = H(px, pz);
    const n  = 5 + Math.floor(Math.random() * 10);
    for (let b = 0; b < n && idx < BLADES; b++) {
      const h = rr(.25, 1.15);
      _dummy.position.set(px + (Math.random()-.5)*1.2, py + h*.5, pz + (Math.random()-.5)*1.2);
      _dummy.rotation.set(0, Math.random()*Math.PI*2, (Math.random()-.5)*.55);
      _dummy.scale.set(1, h, 1);
      _dummy.updateMatrix();
      mesh.setMatrixAt(idx, _dummy.matrix);
      mesh.setColorAt(idx, new THREE.Color(grassCols[Math.floor(Math.random()*grassCols.length)]));
      idx++;
    }
  }
  mesh.count = idx;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  _grassMesh = mesh;
  return mesh;
}

export function scatterFerns(count) {
  const LEAVES   = count * 4;
  const geo      = new THREE.CircleGeometry(1, 7);
  const fernCols = [0x2A7A20, 0x3A8A28, 0x1A6018, 0x4A9A30, 0x228830, 0x3A7025];
  const mat      = new THREE.MeshPhongMaterial({ side: THREE.DoubleSide, flatShading: true });
  const ANGLES   = [0, Math.PI / 3, Math.PI * 2 / 3];
  const meshes   = ANGLES.map(() => new THREE.InstancedMesh(geo, mat, LEAVES));

  let idx = 0;
  for (let p = 0; p < count; p++) {
    const px = rr(-68, 68), pz = rr(-68, 68), py = H(px, pz);
    const n  = 3 + Math.floor(Math.random() * 6);
    for (let l = 0; l < n && idx < LEAVES; l++) {
      const lr  = rr(.5, 1.8) * 0.54;
      const ang = (l / n) * Math.PI * 2;
      const bx  = px + Math.cos(ang) * rr(.2, 1.0);
      const by  = py + rr(.1, .7);
      const bz  = pz + Math.sin(ang) * rr(.2, 1.0);
      const col = new THREE.Color(fernCols[Math.floor(Math.random() * fernCols.length)]);
      ANGLES.forEach((ry, mi) => {
        _dummy.position.set(bx, by, bz);
        _dummy.rotation.set(-0.3, ry, 0);
        _dummy.scale.setScalar(lr);
        _dummy.updateMatrix();
        meshes[mi].setMatrixAt(idx, _dummy.matrix);
        meshes[mi].setColorAt(idx, col);
      });
      idx++;
    }
  }
  meshes.forEach(m => {
    m.count = idx;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    scene.add(m);
  });
  return meshes;
}

export function scatterFlowers(count) {
  const stemMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(.025, .025, 1, 4),
    new THREE.MeshPhongMaterial({ color: 0x4A8030, flatShading: true }), count);
  const PETALS    = count * 6;
  const petalMesh = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 5),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), PETALS);
  const centreMesh = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 6),
    new THREE.MeshBasicMaterial({ color: 0xFFFFAA, side: THREE.DoubleSide }), count);
  const petalCols = [0xFF4422,0xFF7711,0xFFCC11,0xFF2277,0xFF99BB,
                     0xFFFF44,0xFF55AA,0xFF8844,0xFF3355,0xFFDD55,0xFFAAEE];
  let pi = 0;
  for (let f = 0; f < count; f++) {
    const fx = rr(-68, 68), fz = rr(-68, 68), fy = H(fx, fz);
    const h    = rr(.3, 1.1);
    const pCol = new THREE.Color(petalCols[Math.floor(Math.random()*petalCols.length)]);
    const pc   = 4 + Math.floor(Math.random() * 4);
    const pr   = rr(.08, .25);
    _dummy.position.set(fx, fy + h*.5, fz);
    _dummy.rotation.set(0,0,0); _dummy.scale.set(1, h, 1);
    _dummy.updateMatrix(); stemMesh.setMatrixAt(f, _dummy.matrix);
    for (let p = 0; p < pc && pi < PETALS; p++) {
      const a = (p / pc) * Math.PI * 2;
      _dummy.position.set(fx + Math.cos(a)*pr*.9, fy + h, fz + Math.sin(a)*pr*.9);
      _dummy.rotation.set(-.3, 0, 0); _dummy.scale.setScalar(pr);
      _dummy.updateMatrix();
      petalMesh.setMatrixAt(pi, _dummy.matrix);
      petalMesh.setColorAt(pi, pCol);
      pi++;
    }
    _dummy.position.set(fx, fy + h + .01, fz);
    _dummy.rotation.set(-Math.PI/2, 0, 0); _dummy.scale.setScalar(rr(.04, .12));
    _dummy.updateMatrix(); centreMesh.setMatrixAt(f, _dummy.matrix);
  }
  petalMesh.count = pi;
  [stemMesh, petalMesh, centreMesh].forEach(m => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    scene.add(m);
  });
  _stemMesh  = stemMesh;
  _petalMesh = petalMesh;
}

export function scatterRocks(count) {
  const PIECES   = count * 2;
  const geo      = new THREE.IcosahedronGeometry(1, 0);
  const rockCols = [0xC8B89A, 0xB8A885, 0xD0C0A5, 0xA89070];
  const mesh     = new THREE.InstancedMesh(geo,
    new THREE.MeshPhongMaterial({ flatShading: true }), PIECES);
  let idx = 0;
  for (let p = 0; p < count; p++) {
    const px = rr(-68, 68), pz = rr(-68, 68), py = H(px, pz);
    const n = 1 + Math.floor(Math.random() * 3);
    for (let r = 0; r < n && idx < PIECES; r++) {
      const rs = rr(.3, 1.8);
      _dummy.position.set(px+(Math.random()-.5)*1.5, py+rs*.65, pz+(Math.random()-.5)*1.5);
      _dummy.rotation.set(Math.random()*Math.PI, Math.random()*Math.PI, (Math.random()-.5)*.4);
      _dummy.scale.set(rs, rs*rr(.5,.9), rs*rr(.7,1.2));
      _dummy.updateMatrix();
      mesh.setMatrixAt(idx, _dummy.matrix);
      mesh.setColorAt(idx, new THREE.Color(rockCols[Math.floor(Math.random()*rockCols.length)]));
      idx++;
    }
  }
  mesh.count = idx;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  return mesh;
}