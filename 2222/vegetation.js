import * as THREE from 'three';
import { scene, rr, _dummy } from './world.js';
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

export function scatterGrass(count, heightFn, avoidFn = null) {
  const BLADES    = count * 7;
  const geo       = new THREE.ConeGeometry(.04, 1, 3);
  const grassCols = [0x4A6B30, 0x5A7B3A, 0x3A5B28, 0x6A8B40, 0x304A20, 0x7A9B45];
  const mesh      = new THREE.InstancedMesh(geo,
    new THREE.MeshPhongMaterial({ flatShading: true }), BLADES);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  let idx = 0;
  for (let p = 0; p < count; p++) {
    const px = rr(-68, 68), pz = rr(-68, 68);
    if (avoidFn && !avoidFn(px, pz)) continue;
    const py = heightFn(px, pz);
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

export function scatterFerns(count, heightFn) {
  const LEAVES   = count * 4;
  const geo      = new THREE.CircleGeometry(1, 7);
  const fernCols = [0x2A7A20, 0x3A8A28, 0x1A6018, 0x4A9A30, 0x228830, 0x3A7025];
  const mat      = new THREE.MeshPhongMaterial({ side: THREE.DoubleSide, flatShading: true });
  const ANGLES   = [0, Math.PI / 3, Math.PI * 2 / 3];
  const meshes   = ANGLES.map(() => new THREE.InstancedMesh(geo, mat, LEAVES));

  let idx = 0;
  for (let p = 0; p < count; p++) {
    const px = rr(-68, 68), pz = rr(-68, 68), py = heightFn(px, pz);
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

export function scatterFlowers(count, heightFn) {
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
    const fx = rr(-68, 68), fz = rr(-68, 68), fy = heightFn(fx, fz);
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
  return [stemMesh, petalMesh, centreMesh];
}

export function scatterSeaweed(count, heightFn, avoidFn = null) {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0); // pivot en bas pour le balancement
  const cols = [0x1A5A3A, 0x0F4A2A, 0x2A6A4A, 0x0A4030, 0x156040, 0x0D3528];
  const mat  = new THREE.MeshPhongMaterial({ side: THREE.DoubleSide, flatShading: true });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const data = [];
  let idx = 0;

  for (let i = 0; i < count; i++) {
    const px = rr(-68, 68), pz = rr(-68, 68);
    if (avoidFn && !avoidFn(px, pz)) continue;
    const py = heightFn(px, pz);
    const h  = rr(0.5, 2.8);
    const w  = rr(0.10, 0.42);
    const ry = Math.random() * Math.PI * 2;
    data.push({ px, py, pz, h, w, ry, speed: rr(0.3, 1.1), phase: Math.random() * Math.PI * 2 });
    const col = new THREE.Color(cols[Math.floor(Math.random() * cols.length)]);
    _dummy.position.set(px, py, pz);
    _dummy.rotation.set(0, ry, 0);
    _dummy.scale.set(w, h, 1);
    _dummy.updateMatrix();
    mesh.setMatrixAt(idx, _dummy.matrix);
    mesh.setColorAt(idx, col);
    idx++;
  }

  mesh.count = idx;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  return { mesh, data };
}

export function scatterBubbles(spotCount, heightFn) {
  const TOTAL = spotCount * 10;
  const geo   = new THREE.IcosahedronGeometry(1, 0);
  const mat   = new THREE.MeshBasicMaterial({ color: 0xCCEEFF, transparent: true, opacity: 0.32 });
  const mesh  = new THREE.InstancedMesh(geo, mat, TOTAL);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const data  = [];

  for (let s = 0; s < spotCount && data.length < TOTAL; s++) {
    const sx = rr(-65, 65), sz = rr(-65, 65);
    const sy = heightFn(sx, sz);
    const n  = 7 + Math.floor(Math.random() * 5);
    for (let b = 0; b < n && data.length < TOTAL; b++) {
      data.push({
        sx:    sx + (Math.random() - 0.5) * 0.9,
        sz:    sz + (Math.random() - 0.5) * 0.9,
        sy,
        speed: rr(0.03, 0.12),
        riseH: rr(3, 10),
        phase: Math.random(),
        size:  rr(0.025, 0.09)
      });
    }
  }

  mesh.count = data.length;
  for (let i = 0; i < data.length; i++) {
    _dummy.position.set(data[i].sx, data[i].sy, data[i].sz);
    _dummy.scale.setScalar(data[i].size);
    _dummy.updateMatrix();
    mesh.setMatrixAt(i, _dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh);
  return { mesh, data };
}

export function scatterPlankton(count, heightFn) {
  const positions = new Float32Array(count * 3);
  const baseY     = new Float32Array(count);
  const phases    = new Float32Array(count);
  const speeds    = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const px = rr(-70, 70), pz = rr(-70, 70);
    const py = heightFn(px, pz) + rr(0.5, 14);
    positions[i * 3]     = px;
    positions[i * 3 + 1] = py;
    positions[i * 3 + 2] = pz;
    baseY[i]  = py;
    phases[i] = Math.random() * Math.PI * 2;
    speeds[i] = rr(0.07, 0.32);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  const mat    = new THREE.PointsMaterial({ color: 0xAADDFF, size: 0.055, transparent: true, opacity: 0.45, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat);
  scene.add(points);
  return { points, positions, baseY, phases, speeds };
}

export function scatterAmphoras(count, heightFn, avoidFn = null) {
  // Forme ovale allongée — plus haute que large
  const points = [
    new THREE.Vector2(0.03, 0.00),
    new THREE.Vector2(0.06, 0.04),
    new THREE.Vector2(0.16, 0.14),
    new THREE.Vector2(0.26, 0.30),
    new THREE.Vector2(0.27, 0.48),
    new THREE.Vector2(0.22, 0.62),
    new THREE.Vector2(0.12, 0.74),
    new THREE.Vector2(0.09, 0.86),
    new THREE.Vector2(0.13, 0.94),
    new THREE.Vector2(0.13, 1.00),
  ];
  const geo       = new THREE.LatheGeometry(points, 8);
  const stoneCols = [0xB0A090, 0x9A8878, 0xC0B0A0, 0xA89888, 0x907060];
  const mat       = new THREE.MeshPhongMaterial({ flatShading: true });
  const mesh      = new THREE.InstancedMesh(geo, mat, count);
  let idx = 0;

  for (let i = 0; i < count; i++) {
    const px    = rr(-65, 65), pz = rr(-65, 65);
    if (avoidFn && !avoidFn(px, pz)) continue;
    const py    = heightFn(px, pz);
    const scale = rr(0.5, 1.2);
    const col   = new THREE.Color(stoneCols[Math.floor(Math.random() * stoneCols.length)]);
    const roll  = Math.random();

    if (roll < 0.28) {
      // Couchée sur le côté
      _dummy.position.set(px, py + scale * 0.18, pz);
      _dummy.rotation.set(Math.PI / 2 + rr(-0.4, 0.4), Math.random() * Math.PI * 2, 0);
    } else if (roll < 0.58) {
      // Très enfouie — seul le col dépasse
      _dummy.position.set(px, py - scale * rr(0.50, 0.70), pz);
      _dummy.rotation.set(rr(-0.30, 0.30), Math.random() * Math.PI * 2, rr(-0.30, 0.30));
    } else {
      // Partiellement dressée, bien inclinée
      _dummy.position.set(px, py - scale * rr(0.15, 0.40), pz);
      _dummy.rotation.set(rr(-0.40, 0.40), Math.random() * Math.PI * 2, rr(-0.40, 0.40));
    }
    _dummy.scale.setScalar(scale);
    _dummy.updateMatrix();
    mesh.setMatrixAt(idx, _dummy.matrix);
    mesh.setColorAt(idx, col);
    idx++;
  }

  mesh.count = idx;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  return [mesh];
}

export function scatterFilaments(clusterCount, heightFn, avoidFn = null) {
  const PALETTE = [
    { color: 0x00FFAA, emissive: 0x00FFAA }, // cyan-vert
    { color: 0x44AAFF, emissive: 0x2288FF }, // bleu
    { color: 0xCC66FF, emissive: 0xAA44EE }, // violet
  ];
  const geo     = new THREE.CylinderGeometry(0.014, 0.050, 1, 5);
  const PER     = Math.ceil(clusterCount * 9 / PALETTE.length);
  const meshes  = PALETTE.map(p => new THREE.InstancedMesh(
    geo,
    new THREE.MeshPhongMaterial({ color: p.color, emissive: p.emissive, emissiveIntensity: 0.05, flatShading: true }),
    PER
  ));
  const counts  = meshes.map(() => 0);

  for (let c = 0; c < clusterCount; c++) {
    const cx  = rr(-65, 65), cz = rr(-65, 65);
    if (avoidFn && !avoidFn(cx, cz)) continue;
    const cy  = heightFn(cx, cz);
    const n   = 5 + Math.floor(Math.random() * 5);
    const mi  = Math.floor(Math.random() * PALETTE.length); // couleur du cluster

    for (let f = 0; f < n && counts[mi] < PER; f++) {
      const h      = Math.random() < 0.25 ? rr(2.5, 6.0) : rr(0.3, 1.8);
      const spread = 0.8 + h * 0.15;
      const ox     = (Math.random() - 0.5) * spread * 2;
      const oz     = (Math.random() - 0.5) * spread * 2;
      _dummy.position.set(cx + ox, cy + h * 0.5, cz + oz);
      _dummy.rotation.set(rr(-0.20, 0.20), Math.random() * Math.PI * 2, rr(-0.20, 0.20));
      _dummy.scale.set(rr(0.6, 1.5), h, rr(0.6, 1.5));
      _dummy.updateMatrix();
      meshes[mi].setMatrixAt(counts[mi], _dummy.matrix);
      counts[mi]++;
    }
  }

  meshes.forEach((m, i) => {
    m.count = counts[i];
    m.instanceMatrix.needsUpdate = true;
    scene.add(m);
  });
  return meshes;
}

export function scatterCorals(count, heightFn) {
  const stemGeo    = new THREE.CylinderGeometry(0.12, 0.18, 1, 5);
  const branchGeo  = new THREE.CylinderGeometry(0.05, 0.09, 1, 5);
  const coralCols  = [0xCC3355, 0xDD4444, 0xBB2244, 0xCC5533, 0xDD3366];
  const mat        = new THREE.MeshPhongMaterial({ flatShading: true });
  const MAX_BR     = count * 6;
  const stemMesh   = new THREE.InstancedMesh(stemGeo, mat, count);
  const branchMesh = new THREE.InstancedMesh(branchGeo, mat, MAX_BR);

  let bi = 0;
  for (let i = 0; i < count; i++) {
    const px = rr(-65, 65), pz = rr(-65, 65);
    const py     = heightFn(px, pz);
    const stemH  = rr(1.5, 3.5);
    const col    = new THREE.Color(coralCols[Math.floor(Math.random() * coralCols.length)]);

    _dummy.position.set(px, py + stemH * 0.5, pz);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, stemH, 1);
    _dummy.updateMatrix();
    stemMesh.setMatrixAt(i, _dummy.matrix);
    stemMesh.setColorAt(i, col);

    const branchCount = 4 + Math.floor(Math.random() * 3);
    for (let b = 0; b < branchCount && bi < MAX_BR; b++) {
      const bLen = rr(0.7, 1.6);
      const a    = (b / branchCount) * Math.PI * 2;
      const bY   = stemH * rr(0.35, 0.85);
      _dummy.position.set(
        px + Math.cos(a) * bLen * 0.35,
        py + bY + bLen * 0.35,
        pz + Math.sin(a) * bLen * 0.35
      );
      _dummy.rotation.set(0, a, Math.PI / 4);
      _dummy.scale.set(1, bLen, 1);
      _dummy.updateMatrix();
      branchMesh.setMatrixAt(bi, _dummy.matrix);
      branchMesh.setColorAt(bi, col);
      bi++;
    }
  }

  stemMesh.count   = count;
  branchMesh.count = bi;
  [stemMesh, branchMesh].forEach(m => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    scene.add(m);
  });
  return [stemMesh, branchMesh];
}

export function scatterAnemones(count, heightFn) {
  const petalGeo   = new THREE.ConeGeometry(0.35, 1, 6);
  const centreGeo  = new THREE.CylinderGeometry(0.25, 0.3, 0.2, 6);
  const anemCols   = [0xFF6633, 0xFFAA22, 0xFF4422, 0xFF7744];
  const petalMat   = new THREE.MeshPhongMaterial({ flatShading: true });
  const centreMat  = new THREE.MeshPhongMaterial({ color: 0xFF8833, flatShading: true });
  const MAX_PT     = count * 11;
  const petalMesh  = new THREE.InstancedMesh(petalGeo, petalMat, MAX_PT);
  const centreMesh = new THREE.InstancedMesh(centreGeo, centreMat, count);

  let pi = 0;
  for (let i = 0; i < count; i++) {
    const px = rr(-65, 65), pz = rr(-65, 65);
    const py         = heightFn(px, pz);
    const radius     = rr(0.5, 1.4);
    const petalCount = 8 + Math.floor(Math.random() * 3);
    const col        = new THREE.Color(anemCols[Math.floor(Math.random() * anemCols.length)]);

    for (let p = 0; p < petalCount && pi < MAX_PT; p++) {
      const a = (p / petalCount) * Math.PI * 2;
      _dummy.position.set(
        px + Math.cos(a) * radius * 0.45,
        py + radius * 0.5,
        pz + Math.sin(a) * radius * 0.45
      );
      _dummy.rotation.set(0, a, 0.5);
      _dummy.scale.setScalar(radius);
      _dummy.updateMatrix();
      petalMesh.setMatrixAt(pi, _dummy.matrix);
      petalMesh.setColorAt(pi, col);
      pi++;
    }

    _dummy.position.set(px, py + 0.1, pz);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(radius, 1, radius);
    _dummy.updateMatrix();
    centreMesh.setMatrixAt(i, _dummy.matrix);
  }

  petalMesh.count   = pi;
  centreMesh.count  = count;
  [petalMesh, centreMesh].forEach(m => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    scene.add(m);
  });
  return [petalMesh, centreMesh];
}

export function scatterRocks(count, heightFn, avoidFn = null) {
  const PIECES   = count * 2;
  const geo      = new THREE.IcosahedronGeometry(1, 0);
  const rockCols = [0xC8B89A, 0xB8A885, 0xD0C0A5, 0xA89070];
  const mesh     = new THREE.InstancedMesh(geo,
    new THREE.MeshPhongMaterial({ flatShading: true }), PIECES);
  let idx = 0;
  for (let p = 0; p < count; p++) {
    const px = rr(-68, 68), pz = rr(-68, 68);
    if (avoidFn && !avoidFn(px, pz)) continue;
    const py = heightFn(px, pz);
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