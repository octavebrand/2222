import * as THREE from 'three';
import { scene, rand, rr, _dummy, inSpawnClear } from './world.js';
import { beatSin } from './beat.js';
import { addCircleCollider } from './collision.js';

const placeable = (avoidFn, x, z) => !inSpawnClear(x, z) && (!avoidFn || avoidFn(x, z));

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

export function scatterGrass(count, heightFn, avoidFn = null,
                             grassCols = [0x4A6B30, 0x5A7B3A, 0x3A5B28, 0x6A8B40, 0x304A20, 0x7A9B45]) {
  const BLADES    = count * 7;
  const geo       = new THREE.ConeGeometry(.04, 1, 3);
  const mesh      = new THREE.InstancedMesh(geo,
    new THREE.MeshPhongMaterial({ flatShading: true }), BLADES);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  let idx = 0;
  for (let p = 0; p < count; p++) {
    const px = rr(-68, 68), pz = rr(-68, 68);
    if (!placeable(avoidFn, px, pz)) continue;
    const py = heightFn(px, pz);
    const n  = 5 + Math.floor(rand() * 10);
    for (let b = 0; b < n && idx < BLADES; b++) {
      const h = rr(.25, 1.15);
      _dummy.position.set(px + (rand()-.5)*1.2, py + h*.5, pz + (rand()-.5)*1.2);
      _dummy.rotation.set(0, rand()*Math.PI*2, (rand()-.5)*.55);
      _dummy.scale.set(1, h, 1);
      _dummy.updateMatrix();
      mesh.setMatrixAt(idx, _dummy.matrix);
      mesh.setColorAt(idx, new THREE.Color(grassCols[Math.floor(rand()*grassCols.length)]));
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

// cols / sides / size : feuillage des paysages tirés d'une graine (forêt) ; défauts = d'origine.
export function scatterFerns(count, heightFn, avoidFn = null,
                             { cols: fernCols = [0x2A7A20, 0x3A8A28, 0x1A6018, 0x4A9A30, 0x228830, 0x3A7025], sides = 7, size = 1 } = {}) {
  const LEAVES   = count * 4;
  const geo      = new THREE.CircleGeometry(1, sides);
  const mat      = new THREE.MeshPhongMaterial({ side: THREE.DoubleSide, flatShading: true });
  const ANGLES   = [0, Math.PI / 3, Math.PI * 2 / 3];
  const meshes   = ANGLES.map(() => new THREE.InstancedMesh(geo, mat, LEAVES));

  let idx = 0;
  for (let p = 0; p < count; p++) {
    const px = rr(-68, 68), pz = rr(-68, 68);
    if (!placeable(avoidFn, px, pz)) continue;
    const py = heightFn(px, pz);
    const n  = 3 + Math.floor(rand() * 6);
    for (let l = 0; l < n && idx < LEAVES; l++) {
      const lr  = rr(.5, 1.8) * 0.54 * size;
      const ang = (l / n) * Math.PI * 2;
      const bx  = px + Math.cos(ang) * rr(.2, 1.0);
      const by  = py + rr(.1, .7);
      const bz  = pz + Math.sin(ang) * rr(.2, 1.0);
      const col = new THREE.Color(fernCols[Math.floor(rand() * fernCols.length)]);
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

// Sortes de fleurs (style de scatterFlowers). h : hauteur de tige, petals : nombre, r : rayon
// d'un pétale, ring : distance du cœur où commence la couronne, tilt : inclinaison de la tête
// (0 = à plat, toutes du même côté sinon), petalRot : angle propre des pétales (sinon dans le
// plan de la tête), stemR : épaisseur de tige.
export const FLOWERS_MEADOW = {
  h: [.3, 1.1], petals: [4, 8], r: [.08, .25], ring: 0, tilt: 0, petalRot: -.3, stemR: .025,
  cols: [0xFF4422, 0xFF7711, 0xFFCC11, 0xFF2277, 0xFF99BB, 0xFFFF44, 0xFF55AA, 0xFF8844, 0xFF3355, 0xFFDD55, 0xFFAAEE],
  centre: 0xFFFFAA, centreR: [.04, .12], stem: 0x4A8030, animate: true,
};
export const FLOWERS_SUNFLOWER = {
  h: [1.8, 3.4], petals: [11, 14], r: [.16, .24], ring: .22, tilt: 1.1, stemR: .05,
  cols: [0xFFC814, 0xFFB000, 0xFFD84A, 0xF5A700], centre: 0x4A2E10, centreR: [.24, .34], stem: 0x3E7A28, animate: false,
};
// pick : tireur de position [x, z] (champs de tournesols) ; sinon au hasard sur toute la carte.
export function scatterFlowers(count, heightFn, avoidFn = null, style = FLOWERS_MEADOW, pick = null) {
  const S = style;
  const stemMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(S.stemR, S.stemR, 1, 4),
    new THREE.MeshPhongMaterial({ color: S.stem, flatShading: true }), count);
  const PETALS    = count * (S.petals[1] - 2);
  const petalMesh = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 5),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), PETALS);
  const centreMesh = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 6),
    new THREE.MeshBasicMaterial({ color: S.centre, side: THREE.DoubleSide }), count);
  const petalCols = S.cols;
  // Tête inclinée d'un angle tilt autour de X : la couronne suit le plan de la tête.
  const ct = Math.cos(S.tilt), st = Math.sin(S.tilt);
  let pi = 0, fi = 0;
  for (let f = 0; f < count; f++) {
    const [fx, fz] = pick ? pick() : [rr(-68, 68), rr(-68, 68)];
    if (!placeable(avoidFn, fx, fz)) continue;
    const fy = heightFn(fx, fz);
    const h    = rr(S.h[0], S.h[1]);
    const pCol = new THREE.Color(petalCols[Math.floor(rand()*petalCols.length)]);
    const pc   = S.petals[0] + Math.floor(rand() * (S.petals[1] - S.petals[0]));
    const pr   = rr(S.r[0], S.r[1]);
    _dummy.position.set(fx, fy + h*.5, fz);
    _dummy.rotation.set(0,0,0); _dummy.scale.set(1, h, 1);
    _dummy.updateMatrix(); stemMesh.setMatrixAt(fi, _dummy.matrix);
    for (let p = 0; p < pc && pi < PETALS; p++) {
      const a = (p / pc) * Math.PI * 2, R = S.ring + pr * .9;
      const u = Math.cos(a) * R, v = Math.sin(a) * R;
      _dummy.position.set(fx + u, fy + h - st * v, fz + ct * v);
      _dummy.rotation.set(S.petalRot ?? (-Math.PI / 2 + S.tilt), 0, 0); _dummy.scale.setScalar(pr);
      _dummy.updateMatrix();
      petalMesh.setMatrixAt(pi, _dummy.matrix);
      petalMesh.setColorAt(pi, pCol);
      pi++;
    }
    _dummy.position.set(fx, fy + h + .01 * ct, fz + .01 * st);
    _dummy.rotation.set(-Math.PI/2 + S.tilt, 0, 0); _dummy.scale.setScalar(rr(S.centreR[0], S.centreR[1]));
    _dummy.updateMatrix(); centreMesh.setMatrixAt(fi, _dummy.matrix);
    fi++;
  }
  // Index compact (fi) : une fleur rejetée par avoidFn laissait sinon sa tige et
  // son cœur en matrice identité, empilés à l'origine.
  stemMesh.count = centreMesh.count = fi;
  petalMesh.count = pi;
  [stemMesh, petalMesh, centreMesh].forEach(m => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    scene.add(m);
  });
  if (S.animate) { _stemMesh = stemMesh; _petalMesh = petalMesh; }
  return [stemMesh, petalMesh, centreMesh];
}

// Fleurs géantes, à la manière des arbres « Douanier Rousseau » : tige effilée et deux feuilles,
// double couronne de pétales en goutte disposés en coupe (les grands ouverts, les petits dressés,
// plus clairs), cœur en dôme cerné d'étamines, tête penchée au hasard. Pétales non éclairés
// (vifs, comme les autres fleurs ; en Phong ils viraient au terne), ombrés à la main : chacun
// plus ou moins clair selon son orientation.
const _GIANT_COLS = [0xFF2277, 0xFF5511, 0xAA33FF, 0xFFCC22, 0x22BBEE, 0xFF77BB, 0xEE3333];
function _petalGeometry() {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.bezierCurveTo(0.55, 0.22, 0.5, 0.82, 0, 1);
  sh.bezierCurveTo(-0.5, 0.82, -0.55, 0.22, 0, 0);
  return new THREE.ShapeGeometry(sh, 5);
}
export function scatterGiantFlowers(count, heightFn, avoidFn = null) {
  const lit = c => new THREE.MeshPhongMaterial({ color: c, flatShading: true, side: THREE.DoubleSide });
  const petalGeo = _petalGeometry();
  const stems   = new THREE.InstancedMesh(new THREE.CylinderGeometry(.06, .11, 1, 6), lit(0x2F6A24), count);
  const leaves  = new THREE.InstancedMesh(petalGeo, lit(0x3A8A2C), count * 2);
  const flat    = () => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const outer   = new THREE.InstancedMesh(petalGeo, flat(), count * 9);
  const inner   = new THREE.InstancedMesh(petalGeo, flat(), count * 7);
  const hearts  = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), lit(0xFFE27A), count);
  const stamens = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), lit(0xFFF4C8), count * 8);
  const n = { leaves: 0, outer: 0, inner: 0, stamens: 0 };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), head = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), r = new THREE.Vector3(), c = new THREE.Color(), tone = new THREE.Color();
  // Pétale (forme dans le plan XY, base à l'origine, pointe en +Y) : pointe vers d = cos(cup)·r + sin(cup)·haut.
  const place = (mesh, idx, base, a, cup, len, wid, hq) => {
    r.set(Math.cos(a), 0, Math.sin(a));
    Y.copy(r).multiplyScalar(Math.cos(cup)).addScaledVector(up, Math.sin(cup)).applyQuaternion(hq);
    X.set(-Math.sin(a), 0, Math.cos(a)).applyQuaternion(hq);
    Z.crossVectors(X, Y);
    m.makeBasis(X.multiplyScalar(wid), Y.multiplyScalar(len), Z).setPosition(base);
    mesh.setMatrixAt(idx, m);
  };
  let fi = 0;
  for (let f = 0; f < count; f++) {
    const fx = rr(-68, 68), fz = rr(-68, 68);
    if (!placeable(avoidFn, fx, fz)) continue;
    const fy = heightFn(fx, fz), h = rr(2.2, 4.5);
    const tiltAxis = rand() * Math.PI * 2;
    q.setFromAxisAngle(new THREE.Vector3(Math.cos(tiltAxis), 0, Math.sin(tiltAxis)), rr(.1, .45));
    _dummy.position.set(fx, fy + h / 2, fz); _dummy.rotation.set(0, 0, 0); _dummy.scale.set(1, h, 1);
    _dummy.updateMatrix(); stems.setMatrixAt(fi, _dummy.matrix);
    const id = new THREE.Quaternion(), la = rand() * Math.PI * 2;
    for (let k = 0; k < 2; k++) place(leaves, n.leaves++, head.set(fx, fy + h * (k ? .55 : .3), fz), la + k * Math.PI, rr(.35, .6), rr(.9, 1.4), rr(.45, .6), id);

    head.set(fx, fy + h, fz);
    const col = c.setHex(_GIANT_COLS[Math.floor(rand() * _GIANT_COLS.length)]).clone();
    const light = col.clone().lerp(new THREE.Color(0xFFFFFF), .45);
    const po = 6 + Math.floor(rand() * 4), lo = rr(1.2, 1.9), cupO = rr(.25, .6), a0 = rand() * Math.PI;
    const shade = (base, a) => tone.copy(base).multiplyScalar(.72 + .28 * (.5 + .5 * Math.cos(a - 0.8)));
    for (let k = 0; k < po; k++) { const a = a0 + k / po * Math.PI * 2; place(outer, n.outer, head, a, cupO, lo, lo * .62, q); outer.setColorAt(n.outer++, shade(col, a)); }
    const pin = 5 + Math.floor(rand() * 3), li = lo * rr(.5, .65);
    for (let k = 0; k < pin; k++) { const a = a0 + (k + .5) / pin * Math.PI * 2; place(inner, n.inner, head, a, rr(.9, 1.15), li, li * .6, q); inner.setColorAt(n.inner++, shade(light, a)); }

    const hr = rr(.26, .38);
    _dummy.position.copy(head).addScaledVector(Y.copy(up).applyQuaternion(q), hr * .25);
    _dummy.quaternion.copy(q); _dummy.scale.set(hr, hr * .6, hr);
    _dummy.updateMatrix(); hearts.setMatrixAt(fi, _dummy.matrix);
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2;
      _dummy.position.set(Math.cos(a) * hr * 1.25, hr * .55, Math.sin(a) * hr * 1.25).applyQuaternion(q).add(head);
      _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(.045);
      _dummy.updateMatrix(); stamens.setMatrixAt(n.stamens++, _dummy.matrix);
    }
    fi++;
  }
  stems.count = hearts.count = fi;
  leaves.count = n.leaves; outer.count = n.outer; inner.count = n.inner; stamens.count = n.stamens;
  const all = [stems, leaves, outer, inner, hearts, stamens];
  all.forEach(mesh => {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
  });
  stems.name = 'fleurs-geantes';
  return all;
}

export function scatterSeaweed(count, heightFn, avoidFn = null, range = 68) {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0); // pivot en bas pour le balancement
  const cols = [0x1A5A3A, 0x0F4A2A, 0x2A6A4A, 0x0A4030, 0x156040, 0x0D3528];
  const mat  = new THREE.MeshPhongMaterial({ side: THREE.DoubleSide, flatShading: true });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const data = [];
  let idx = 0;

  for (let i = 0; i < count; i++) {
    const px = rr(-range, range), pz = rr(-range, range);
    if (!placeable(avoidFn, px, pz)) continue;
    const py = heightFn(px, pz);
    const h  = rr(0.5, 2.8);
    const w  = rr(0.10, 0.42);
    const ry = rand() * Math.PI * 2;
    data.push({ px, py, pz, h, w, ry, speed: rr(0.3, 1.1), phase: rand() * Math.PI * 2 });
    const col = new THREE.Color(cols[Math.floor(rand() * cols.length)]);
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

// Herbier dense et court — "tapisse" le fond marin (contrairement à
// scatterSeaweed, plus haut et clairsemé). Lames plates (pas des cônes fins
// façon herbe terrestre — trop "piquant", pas assez aquatique), couleurs
// vives + une pointe d'émissif pour que ça reste lumineux/vivant même noyé
// dans le brouillard sous-marin.
// Balancement calculé au vertex shader (onBeforeCompile), pas en JS par
// instance : les matrices d'instance sont posées UNE FOIS à la création, donc
// aucune boucle CPU ni ré-upload GPU par frame — seul un uniform (uTime) est
// mis à jour, coût nul quel que soit le nombre de brins (des dizaines de
// milliers tiennent dans un seul InstancedMesh sans problème).
export function scatterSeagrass(count, heightFn, avoidFn = null, range = 68) {
  const BLADES = count * 10;
  const geo    = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0); // pivot en bas — le sway (pondéré par position.y) plie surtout la pointe
  const phaseArr = new Float32Array(BLADES);
  const speedArr = new Float32Array(BLADES);
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phaseArr, 1));
  geo.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(speedArr, 1));

  const cols = [0x2ECC61, 0x27C765, 0x3ADB7A, 0x1FA855, 0x45E585, 0x22B863];
  const mat  = new THREE.MeshPhongMaterial({
    side: THREE.DoubleSide, flatShading: true,
    emissive: 0x0F5A2A, emissiveIntensity: .35,
  });
  const swayUniforms = { uTime: { value: 0 } };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = swayUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        attribute float aPhase;
        attribute float aSpeed;
        uniform float uTime;
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float sway = sin(uTime * aSpeed + aPhase) * 0.3 * position.y;
        transformed.x += sway;
        transformed.z += sway * 0.6;
      `);
  };

  const mesh = new THREE.InstancedMesh(geo, mat, BLADES);
  let idx = 0;

  for (let p = 0; p < count; p++) {
    const px = rr(-range, range), pz = rr(-range, range);
    if (!placeable(avoidFn, px, pz)) continue;
    const py = heightFn(px, pz);
    const n  = 7 + Math.floor(rand() * 9); // touffe dense
    for (let b = 0; b < n && idx < BLADES; b++) {
      const bx = px + (rand() - .5) * 1.3;
      const bz = pz + (rand() - .5) * 1.3;
      const h  = rr(.22, .55);
      const w  = rr(.10, .20);
      const ry = rand() * Math.PI * 2;
      phaseArr[idx] = rand() * Math.PI * 2;
      speedArr[idx] = rr(.5, 1.4);
      const col = new THREE.Color(cols[Math.floor(rand() * cols.length)]);
      _dummy.position.set(bx, py, bz);
      _dummy.rotation.set(0, ry, 0);
      _dummy.scale.set(w, h, 1);
      _dummy.updateMatrix();
      mesh.setMatrixAt(idx, _dummy.matrix);
      mesh.setColorAt(idx, col);
      idx++;
    }
  }

  mesh.count = idx;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  return { mesh, swayUniforms };
}

export function scatterBubbles(spotCount, heightFn, avoidFn = null, range = 65) {
  const TOTAL = spotCount * 10;
  const geo   = new THREE.IcosahedronGeometry(1, 0);
  const mat   = new THREE.MeshBasicMaterial({ color: 0xCCEEFF, transparent: true, opacity: 0.32 });
  const mesh  = new THREE.InstancedMesh(geo, mat, TOTAL);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const data  = [];

  for (let s = 0; s < spotCount && data.length < TOTAL; s++) {
    const sx = rr(-range, range), sz = rr(-range, range);
    if (!placeable(avoidFn, sx, sz)) continue;
    const sy = heightFn(sx, sz);
    const n  = 7 + Math.floor(rand() * 5);
    for (let b = 0; b < n && data.length < TOTAL; b++) {
      data.push({
        sx:    sx + (rand() - 0.5) * 0.9,
        sz:    sz + (rand() - 0.5) * 0.9,
        sy,
        speed: rr(0.03, 0.12),
        riseH: rr(3, 10),
        phase: rand(),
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

export function scatterPlankton(count, heightFn, avoidFn = null, range = 70) {
  const positions = new Float32Array(count * 3);
  const baseY     = new Float32Array(count);
  const phases    = new Float32Array(count);
  const speeds    = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    let px, pz, tries = 0;
    do {
      px = rr(-range, range); pz = rr(-range, range);
      tries++;
    } while (avoidFn && !avoidFn(px, pz) && tries < 20);
    // Plafonné à la profondeur locale — sinon en eau peu profonde l'offset
    // fixe (jusqu'à +14) ressort au-dessus de la surface.
    const depth = -heightFn(px, pz);
    const py = heightFn(px, pz) + Math.min(rr(0.5, 14), Math.max(0.3, depth * 0.85));
    positions[i * 3]     = px;
    positions[i * 3 + 1] = py;
    positions[i * 3 + 2] = pz;
    baseY[i]  = py;
    phases[i] = rand() * Math.PI * 2;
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
    if (!placeable(avoidFn, px, pz)) continue;
    const py    = heightFn(px, pz);
    const scale = rr(0.5, 1.2);
    const col   = new THREE.Color(stoneCols[Math.floor(rand() * stoneCols.length)]);
    const roll  = rand();

    if (roll < 0.28) {
      // Couchée sur le côté
      _dummy.position.set(px, py + scale * 0.18, pz);
      _dummy.rotation.set(Math.PI / 2 + rr(-0.4, 0.4), rand() * Math.PI * 2, 0);
    } else if (roll < 0.58) {
      // Très enfouie — seul le col dépasse
      _dummy.position.set(px, py - scale * rr(0.50, 0.70), pz);
      _dummy.rotation.set(rr(-0.30, 0.30), rand() * Math.PI * 2, rr(-0.30, 0.30));
    } else {
      // Partiellement dressée, bien inclinée
      _dummy.position.set(px, py - scale * rr(0.15, 0.40), pz);
      _dummy.rotation.set(rr(-0.40, 0.40), rand() * Math.PI * 2, rr(-0.40, 0.40));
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
    if (!placeable(avoidFn, cx, cz)) continue;
    const cy  = heightFn(cx, cz);
    const n   = 5 + Math.floor(rand() * 5);
    const mi  = Math.floor(rand() * PALETTE.length); // couleur du cluster

    for (let f = 0; f < n && counts[mi] < PER; f++) {
      const h      = rand() < 0.25 ? rr(2.5, 6.0) : rr(0.3, 1.8);
      const spread = 0.8 + h * 0.15;
      const ox     = (rand() - 0.5) * spread * 2;
      const oz     = (rand() - 0.5) * spread * 2;
      _dummy.position.set(cx + ox, cy + h * 0.5, cz + oz);
      _dummy.rotation.set(rr(-0.20, 0.20), rand() * Math.PI * 2, rr(-0.20, 0.20));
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

export function scatterCorals(count, heightFn, avoidFn = null, range = 65) {
  const stemGeo    = new THREE.CylinderGeometry(0.12, 0.18, 1, 5);
  const branchGeo  = new THREE.CylinderGeometry(0.05, 0.09, 1, 5);
  const coralCols  = [0xCC3355, 0xDD4444, 0xBB2244, 0xCC5533, 0xDD3366];
  const mat        = new THREE.MeshPhongMaterial({ flatShading: true });
  const MAX_BR     = count * 6;
  const stemMesh   = new THREE.InstancedMesh(stemGeo, mat, count);
  const branchMesh = new THREE.InstancedMesh(branchGeo, mat, MAX_BR);

  let si = 0, bi = 0;
  for (let i = 0; i < count; i++) {
    const px = rr(-range, range), pz = rr(-range, range);
    if (!placeable(avoidFn, px, pz)) continue;
    const py     = heightFn(px, pz);
    const stemH  = rr(1.5, 3.5);
    const col    = new THREE.Color(coralCols[Math.floor(rand() * coralCols.length)]);

    _dummy.position.set(px, py + stemH * 0.5, pz);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, stemH, 1);
    _dummy.updateMatrix();
    stemMesh.setMatrixAt(si, _dummy.matrix);
    stemMesh.setColorAt(si, col);
    si++;

    const branchCount = 4 + Math.floor(rand() * 3);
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

  stemMesh.count   = si;
  branchMesh.count = bi;
  [stemMesh, branchMesh].forEach(m => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    scene.add(m);
  });
  return [stemMesh, branchMesh];
}

export function scatterAnemones(count, heightFn, avoidFn = null, range = 65) {
  const petalGeo   = new THREE.ConeGeometry(0.35, 1, 6);
  const centreGeo  = new THREE.CylinderGeometry(0.25, 0.3, 0.2, 6);
  const anemCols   = [0xFF6633, 0xFFAA22, 0xFF4422, 0xFF7744];
  const petalMat   = new THREE.MeshPhongMaterial({ flatShading: true });
  const centreMat  = new THREE.MeshPhongMaterial({ color: 0xFF8833, flatShading: true });
  const MAX_PT     = count * 11;
  const petalMesh  = new THREE.InstancedMesh(petalGeo, petalMat, MAX_PT);
  const centreMesh = new THREE.InstancedMesh(centreGeo, centreMat, count);

  let pi = 0, ci = 0;
  for (let i = 0; i < count; i++) {
    const px = rr(-range, range), pz = rr(-range, range);
    if (!placeable(avoidFn, px, pz)) continue;
    const py         = heightFn(px, pz);
    const radius     = rr(0.5, 1.4);
    const petalCount = 8 + Math.floor(rand() * 3);
    const col        = new THREE.Color(anemCols[Math.floor(rand() * anemCols.length)]);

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
    centreMesh.setMatrixAt(ci, _dummy.matrix);
    ci++;
  }

  petalMesh.count   = pi;
  centreMesh.count  = ci;
  [petalMesh, centreMesh].forEach(m => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    scene.add(m);
  });
  return [petalMesh, centreMesh];
}

// Poissons multicolores — bancs qui orbitent autour d'un centre par banc.
// Position ET orientation de nage (orbite + battement de queue) sont
// calculées entièrement au vertex shader à partir d'un seul uniform de temps
// (même principe que le sway du herbier ci-dessus, poussé plus loin : ici
// c'est toute la position/rotation qui est dynamique, pas juste un petit
// décalage). La instanceMatrix de chaque poisson reste l'IDENTITÉ — tout le
// placement passe par des attributs d'instance custom (aCenter/aRadius/…),
// donc aucune boucle CPU ni ré-upload GPU par frame quel que soit le nombre
// de poissons : seul uTime est mis à jour (cf animateIsland).
export function scatterFish(schoolCount, heightFn, avoidFn = null, range = 65) {
  const PER_SCHOOL_MAX = 16;
  const TOTAL = schoolCount * PER_SCHOOL_MAX;

  const bodyGeo = new THREE.IcosahedronGeometry(1, 0);
  bodyGeo.scale(0.45, 0.4, 0.9); // profil poisson : aplati, élancé vers l'avant (+Z)

  const tailGeo = new THREE.ConeGeometry(0.32, 0.55, 3);
  tailGeo.rotateX(Math.PI / 2);  // pointe (attache) vers +Z, base évasée vers -Z
  tailGeo.scale(1, 0.45, 1);     // aplatie façon nageoire
  tailGeo.translate(0, 0, -1.0); // reculée derrière le corps

  const aCenter    = new Float32Array(TOTAL * 3); // cx, cy (profondeur du banc), cz
  const aRadius    = new Float32Array(TOTAL);
  const aBaseAngle = new Float32Array(TOTAL);
  const aSpeed     = new Float32Array(TOTAL);
  const aBobPhase  = new Float32Array(TOTAL);
  const aBobAmp    = new Float32Array(TOTAL);
  const aFlapPhase = new Float32Array(TOTAL);
  const aScale     = new Float32Array(TOTAL);

  const attach = (geo) => {
    geo.setAttribute('aCenter',    new THREE.InstancedBufferAttribute(aCenter, 3));
    geo.setAttribute('aRadius',    new THREE.InstancedBufferAttribute(aRadius, 1));
    geo.setAttribute('aBaseAngle', new THREE.InstancedBufferAttribute(aBaseAngle, 1));
    geo.setAttribute('aSpeed',     new THREE.InstancedBufferAttribute(aSpeed, 1));
    geo.setAttribute('aBobPhase',  new THREE.InstancedBufferAttribute(aBobPhase, 1));
    geo.setAttribute('aBobAmp',    new THREE.InstancedBufferAttribute(aBobAmp, 1));
    geo.setAttribute('aFlapPhase', new THREE.InstancedBufferAttribute(aFlapPhase, 1));
    geo.setAttribute('aScale',     new THREE.InstancedBufferAttribute(aScale, 1));
  };
  attach(bodyGeo);
  attach(tailGeo);

  const swimUniforms = { uTime: { value: 0 } };
  // Intensité de la lueur nocturne (0 le jour) — pilotée depuis animateIsland
  // avec la même formule "night" que les moutons fluos de mountains. La couleur
  // de la lueur est prise directement sur la couleur d'instance (vColor,
  // disponible en fragment dès qu'on utilise setColorAt) : chaque poisson
  // brille dans SA propre couleur plutôt qu'une teinte uniforme plaquée dessus.
  const glowUniforms = { uNightGlow: { value: 0 } };
  const ATTR_DECL = `
    #include <common>
    attribute vec3  aCenter;
    attribute float aRadius;
    attribute float aBaseAngle;
    attribute float aSpeed;
    attribute float aBobPhase;
    attribute float aBobAmp;
    attribute float aFlapPhase;
    attribute float aScale;
    uniform float uTime;
  `;
  // withFlap : ajoute un angle de battement (queue) par-dessus l'orientation
  // de nage — inutile sur le corps, qui ne doit pas frétiller en entier.
  const swimMat = (withFlap, opts) => {
    const mat = new THREE.MeshPhongMaterial(opts);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime      = swimUniforms.uTime;
      shader.uniforms.uNightGlow = glowUniforms.uNightGlow;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', ATTR_DECL)
        .replace('#include <begin_vertex>', `
          #include <begin_vertex>
          float angle  = aBaseAngle + uTime * aSpeed;
          float dir    = aSpeed >= 0.0 ? 1.0 : -1.0;
          float facing = angle + dir * 1.5707963${withFlap ? ' + sin(uTime * 6.0 + aFlapPhase) * 0.5' : ''};
          float cs = cos(facing), sn = sin(facing);
          vec3 scaled  = transformed * aScale;
          vec3 rotated = vec3(scaled.x * cs + scaled.z * sn, scaled.y, -scaled.x * sn + scaled.z * cs);
          float fx = aCenter.x + cos(angle) * aRadius;
          float fz = aCenter.z + sin(angle) * aRadius;
          float fy = aCenter.y + sin(uTime * 0.8 + aBobPhase) * aBobAmp;
          transformed = rotated + vec3(fx, fy, fz);
        `);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `
          #include <common>
          uniform float uNightGlow;
        `)
        .replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          totalEmissiveRadiance += vColor.rgb * uNightGlow;
        `);
    };
    return mat;
  };

  const bodyMesh = new THREE.InstancedMesh(bodyGeo, swimMat(false, { flatShading: true }), TOTAL);
  const tailMesh = new THREE.InstancedMesh(tailGeo, swimMat(true,  { flatShading: true, side: THREE.DoubleSide }), TOTAL);
  // instanceMatrix = identité partout : une vraie matrice viendrait
  // re-transformer une position déjà finale calculée dans le shader ci-dessus.
  const _id = new THREE.Matrix4();
  for (let i = 0; i < TOTAL; i++) { bodyMesh.setMatrixAt(i, _id); tailMesh.setMatrixAt(i, _id); }
  // instanceMatrix identité partout => Three.js calcule les bounds de culling
  // comme si tous les poissons étaient à l'origine (le vrai placement vient du
  // shader, invisible pour ce calcul) : sans ceci, tout le banc disparaît dès
  // que cette position fantôme sort du frustum, même si les poissons réels
  // sont bien à l'écran.
  bodyMesh.frustumCulled = false;
  tailMesh.frustumCulled = false;

  const cols = [0xFF5533, 0xFFAA22, 0xFFEE33, 0x33AAFF, 0x3366FF,
                0xAA44FF, 0xFF44AA, 0x33DD88, 0x22CCCC, 0xFFFFFF];

  let idx = 0;
  // Centres des bancs : le placement réel est dans le shader, seul moyen côté CPU
  // de savoir où ils sont (mode photo d'island : « un banc de poissons »).
  const schools = [];
  for (let s = 0; s < schoolCount; s++) {
    const cx = rr(-range, range), cz = rr(-range, range);
    if (!placeable(avoidFn, cx, cz)) continue;
    const seafloorY = heightFn(cx, cz);
    // Plafonné à une fraction de la profondeur d'eau : en eau peu profonde
    // (bord du lagon), un offset fixe pousserait le banc au-dessus de la
    // surface — proche du fond, l'offset doit rester proportionnellement petit.
    const cy  = seafloorY + Math.min(rr(1.5, 5), -seafloorY * 0.6);
    const n = 8 + Math.floor(rand() * 9); // deux fois plus de poissons par banc
    // Même logique de plafond pour le battement vertical : sinon un banc posé
    // en eau peu profonde ressort quand même de la surface à mi-oscillation.
    const bobCap = Math.max(0.05, -cy * 0.3);
    if (idx < TOTAL) schools.push(new THREE.Vector3(cx, cy, cz));
    for (let f = 0; f < n && idx < TOTAL; f++) {
      aCenter[idx * 3]     = cx;
      aCenter[idx * 3 + 1] = cy;
      aCenter[idx * 3 + 2] = cz;
      aRadius[idx]    = rr(2.4, 8); // banc moins serré (distance doublée)
      aBaseAngle[idx] = rand() * Math.PI * 2;
      aSpeed[idx]     = rr(.35, .85) * (rand() < .5 ? 1 : -1);
      aBobPhase[idx]  = rand() * Math.PI * 2;
      aBobAmp[idx]    = Math.min(rr(.15, .5), bobCap);
      aFlapPhase[idx] = rand() * Math.PI * 2;
      aScale[idx]     = rr(.4, .8);
      // Couleur tirée par poisson (pas par banc) — un banc mélange plusieurs
      // couleurs au lieu d'être uniforme.
      const col = new THREE.Color(cols[Math.floor(rand() * cols.length)]);
      bodyMesh.setColorAt(idx, col);
      tailMesh.setColorAt(idx, col);
      idx++;
    }
  }

  bodyMesh.count = idx;
  tailMesh.count = idx;
  bodyMesh.instanceMatrix.needsUpdate = true;
  tailMesh.instanceMatrix.needsUpdate = true;
  if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
  if (tailMesh.instanceColor) tailMesh.instanceColor.needsUpdate = true;
  scene.add(bodyMesh);
  scene.add(tailMesh);
  return { bodyMesh, tailMesh, swimUniforms, glowUniforms, schools };
}

export function scatterPalms(count, heightFn, avoidFn = null) {
  const trunkGeo  = new THREE.CylinderGeometry(.10, .19, 1, 6);
  // BoxGeometry plutôt qu'un plan plat (CircleGeometry) : un plan d'épaisseur
  // nulle disparaît complètement vu par la tranche (fronde "invisible" selon
  // l'angle de caméra) ; une palme épaisse garde toujours une face éclairée.
  const frondGeo  = new THREE.BoxGeometry(1, 1, .16);
  frondGeo.translate(0, .5, 0); // pivot à la base, s'étend vers +Y
  const nutGeo    = new THREE.IcosahedronGeometry(1, 0);
  const trunkMesh = new THREE.InstancedMesh(trunkGeo,
    new THREE.MeshPhongMaterial({ color: 0x8A6A42, flatShading: true }), count);
  const FRONDS    = count * 10;
  const frondMesh = new THREE.InstancedMesh(frondGeo,
    new THREE.MeshPhongMaterial({ flatShading: true }), FRONDS);
  const NUTS      = count * 4;
  const nutMesh   = new THREE.InstancedMesh(nutGeo,
    new THREE.MeshPhongMaterial({ color: 0x5A3A22, flatShading: true }), NUTS);
  const frondCols = [0x2A8A30, 0x3A9A38, 0x1E7A28, 0x4AAA40];
  let idx = 0, fi = 0, ni = 0;

  // La fronde pointe vers +Y avant rotation — donc pile sur l'axe Y. Avec
  // rotation.set(droop, a, 0) et l'ordre Euler par défaut 'XYZ', Y (a) est
  // appliqué AVANT X (droop) : tourner un point posé sur l'axe Y autour de Y
  // ne fait rien, donc `a` n'avait aucun effet sur la direction de la fronde
  // (seule sa largeur tournait) — toute la palmeraie pointait dans la même
  // direction (celle de `droop` seul), quel que soit `treeRot`. On compose la
  // rotation nous-mêmes (droop d'abord, puis a) via quaternions pour forcer
  // le bon ordre sans dépendre de l'ordre Euler du `_dummy` partagé.
  const _qDroop = new THREE.Quaternion();
  const _qFan   = new THREE.Quaternion();
  const _axisX  = new THREE.Vector3(1, 0, 0);
  const _axisY  = new THREE.Vector3(0, 1, 0);

  for (let p = 0; p < count; p++) {
    const px = rr(-68, 68), pz = rr(-68, 68);
    if (!placeable(avoidFn, px, pz)) continue;
    const py      = heightFn(px, pz);
    const th      = rr(4, 13);
    const leanDir = rand() * Math.PI * 2;
    const lean    = rr(.10, .28);

    _dummy.position.set(px, py + th * .5, pz);
    _dummy.rotation.set(Math.sin(leanDir) * lean, 0, Math.cos(leanDir) * lean);
    _dummy.scale.set(1, th, 1);
    _dummy.updateMatrix();
    trunkMesh.setMatrixAt(idx, _dummy.matrix);
    // Le pied, pas le milieu du tronc : penché, le palmier a le pied décalé jusqu'à ~1,8 u.
    const base = new THREE.Vector3(0, .6 / th - .5, 0).applyMatrix4(_dummy.matrix);
    addCircleCollider(base.x, base.z, .19, py + th, trunkMesh);
    idx++;

    // Couronne proportionnée au tronc — sinon les palmes sont noyées à cette
    // échelle et le tronc se lit comme un mât nu.
    const topX  = px + Math.sin(leanDir) * lean * th * .9;
    const topZ  = pz + Math.cos(leanDir) * lean * th * .9;
    const topY  = py + th;
    const crown = th * rr(.42, .55);
    // Décalage angulaire propre à chaque palmier — sans lui, la fronde n°0 de
    // chaque arbre démarre au même angle absolu et toute la palmeraie semble
    // "soufflée" dans la même direction vue d'un angle de caméra donné.
    const treeRot = rand() * Math.PI * 2;
    const frondCount = 6 + Math.floor(rand() * 3);
    const col   = new THREE.Color(frondCols[Math.floor(rand() * frondCols.length)]);
    for (let f = 0; f < frondCount && fi < FRONDS; f++) {
      const a = treeRot + (f / frondCount) * Math.PI * 2 + rr(-.28, .28); // écartement moins régulier
      // Jeune pousse (1 sur 5) : plus courte, plus dressée — sinon toutes les
      // palmes retombent avec le même angle et la couronne a l'air trop
      // "peignée"/uniforme au lieu d'un vrai bouquet de tailles/angles.
      const isShoot = rand() < .2;
      const fr      = isShoot ? crown * rr(.35, .55) : crown * rr(.65, 1.3);
      const droop   = isShoot ? rr(-.55, -.2) : -1.15 + rr(-.35, .85);
      const hJitter = rr(-.15, .15) * th;
      _dummy.position.set(topX + Math.cos(a) * fr * .3, topY + hJitter, topZ + Math.sin(a) * fr * .3);
      _qDroop.setFromAxisAngle(_axisX, droop);
      _qFan.setFromAxisAngle(_axisY, a);
      _dummy.quaternion.multiplyQuaternions(_qFan, _qDroop); // droop d'abord, puis a
      _dummy.scale.set(fr * .26, fr, 1);
      _dummy.updateMatrix();
      frondMesh.setMatrixAt(fi, _dummy.matrix);
      frondMesh.setColorAt(fi, col);
      fi++;
    }

    const nutCount = 2 + Math.floor(rand() * 3);
    for (let n = 0; n < nutCount && ni < NUTS; n++) {
      const a = rand() * Math.PI * 2;
      _dummy.position.set(topX + Math.cos(a) * .3, topY - .3, topZ + Math.sin(a) * .3);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(rr(.16, .26));
      _dummy.updateMatrix();
      nutMesh.setMatrixAt(ni, _dummy.matrix);
      ni++;
    }
  }

  trunkMesh.count = idx;
  frondMesh.count = fi;
  nutMesh.count   = ni;
  [trunkMesh, frondMesh, nutMesh].forEach(m => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    scene.add(m);
  });
  return [trunkMesh, frondMesh, nutMesh];
}

export function scatterRocks(count, heightFn, avoidFn = null, range = 68) {
  const PIECES   = count * 2;
  const geo      = new THREE.IcosahedronGeometry(1, 0);
  const rockCols = [0xC8B89A, 0xB8A885, 0xD0C0A5, 0xA89070];
  const mesh     = new THREE.InstancedMesh(geo,
    new THREE.MeshPhongMaterial({ flatShading: true }), PIECES);
  let idx = 0;
  for (let p = 0; p < count; p++) {
    const px = rr(-range, range), pz = rr(-range, range);
    if (!placeable(avoidFn, px, pz)) continue;
    const py = heightFn(px, pz);
    const n = 1 + Math.floor(rand() * 3);
    for (let r = 0; r < n && idx < PIECES; r++) {
      const rs = rr(.3, 1.8);
      _dummy.position.set(px+(rand()-.5)*1.5, py+rs*.65, pz+(rand()-.5)*1.5);
      _dummy.rotation.set(rand()*Math.PI, rand()*Math.PI, (rand()-.5)*.4);
      _dummy.scale.set(rs, rs*rr(.5,.9), rs*rr(.7,1.2));
      _dummy.updateMatrix();
      mesh.setMatrixAt(idx, _dummy.matrix);
      mesh.setColorAt(idx, new THREE.Color(rockCols[Math.floor(rand()*rockCols.length)]));
      if (rs >= .5) addCircleCollider(_dummy.position.x, _dummy.position.z, rs * .8, _dummy.position.y + rs * .6, mesh);
      idx++;
    }
  }
  mesh.count = idx;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  return mesh;
}