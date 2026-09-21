import * as THREE from 'three';
import { scene } from '../../world.js';
import { buildPath, buildOceanPts } from './path.js';

export const ROAD_W4    = 19;
export const ROAD_HALF4 = ROAD_W4 / 2 - 0.7;
export let   circuitPath4 = null;

const PROJ_COUNT   = 7;
const PROJ_FALL    = 16;      // u/s chute verticale — ~1.4s de vol, visable
const PROJ_HIT_R   = 3.6;    // rayon de collision
const FIRE_MIN     = 3.2;
const FIRE_MAX     = 5.0;
const FIRE_LEAD_K  = 0.45;   // cadence quand le joueur mène — mener doit coûter
const MARK_R       = 3.4;    // rayon du cercle d'impact au sol
const LEAD_DIST    = 34;     // distance devant le joueur
const LEAD_Y       = 15;     // hauteur au-dessus de lui
const LEAD_LERP    = 1.6;    // souplesse du suivi — elle traîne un peu, on la sème en virage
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
let _markMesh      = null;
let _projGlow      = null;
let _projTrail     = null;
let _creatureAngle = 0;
let _leadSnap      = true;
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
  const geo = new THREE.SphereGeometry(1.05, 10, 8);
  const mat = new THREE.MeshBasicMaterial({ color: 0xFF66FF });
  _projMesh = new THREE.InstancedMesh(geo, mat, PROJ_COUNT);
  _projMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _projMesh.frustumCulled = false;
  scene.add(_projMesh); _objs.push(_projMesh);

  _projGlow = new THREE.InstancedMesh(
    new THREE.SphereGeometry(2.4, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xEE00FF, transparent: true, opacity: 0.3,
      depthWrite: false, blending: THREE.AdditiveBlending }), PROJ_COUNT);
  _projGlow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _projGlow.frustumCulled = false;
  scene.add(_projGlow); _objs.push(_projGlow);

  // Traînée verticale : relie visuellement le tir à la créature et à son point
  // de chute, ce qui rend la menace lisible d'un coup d'œil.
  _projTrail = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.22, 0.05, 1, 6),
    new THREE.MeshBasicMaterial({ color: 0xFF88FF, transparent: true, opacity: 0.42,
      depthWrite: false, blending: THREE.AdditiveBlending }), PROJ_COUNT);
  _projTrail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _projTrail.frustumCulled = false;
  scene.add(_projTrail); _objs.push(_projTrail);

  // Cercle d'impact : sans lui un tir qui vient de 20u au-dessus est invisible
  // depuis la caméra de course, et se faire toucher paraît arbitraire.
  const markGeo = new THREE.RingGeometry(0.82, 1, 28);
  markGeo.rotateX(-Math.PI / 2);
  _markMesh = new THREE.InstancedMesh(markGeo, new THREE.MeshBasicMaterial({
    color: 0xFF44CC, transparent: true, opacity: 0.85,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  }), PROJ_COUNT);
  _markMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _markMesh.frustumCulled = false;
  scene.add(_markMesh); _objs.push(_markMesh);
  _projData.length = 0;
  for (let i = 0; i < PROJ_COUNT; i++) {
    _projData.push({ active: false, x: 0, y: -500, z: 0, vx: 0, vz: 0, tx: 0, tz: 0 });
    _dummy.position.set(0, -500, 0); _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(1);
    _dummy.updateMatrix(); _projMesh.setMatrixAt(i, _dummy.matrix);
  }
  _projMesh.instanceMatrix.needsUpdate = true;
}

// Visée prédictive : la créature tire là où le joueur sera à l'impact, pas là où
// il est. Sans ça un projectile qui met plus d'une seconde à tomber ne touche
// jamais personne et la menace ne se lit pas.
function _fire(playerPos, playerVel, playerDist) {
  const slot = _projData.findIndex(p => !p.active);
  if (slot < 0 || !_creatureGroup) return;
  const p   = _projData[slot];
  const cx  = _creatureGroup.position.x;
  const cy  = _creatureGroup.position.y - 5;
  const cz  = _creatureGroup.position.z;
  const tFall = Math.max(0.5, (cy - 2.0) / PROJ_FALL);
  const sp    = Math.hypot(playerVel.x, playerVel.z);

  // Prédiction le long du tracé, pas en ligne droite. Extrapoler la vitesse tout
  // droit sur 0.6s envoie la visée hors piste dans chaque virage : c'est ce qui
  // faisait rater la créature en permanence. On suppose que le joueur garde son
  // écart latéral au centre de la piste, ce qui est vrai la plupart du temps.
  let tx, tz;
  if (circuitPath4 && playerDist != null) {
    const a = circuitPath4.getAt(playerDist);
    // getAt renvoie des vecteurs mutualisés : on extrait avant le second appel.
    const ax = a.pos.x, az = a.pos.z, arx = a.right.x, arz = a.right.z;
    const lat = (playerPos.x - ax) * arx + (playerPos.z - az) * arz;
    const b = circuitPath4.getAt(playerDist + sp * tFall);
    tx = b.pos.x + b.right.x * lat;
    tz = b.pos.z + b.right.z * lat;
  } else {
    tx = playerPos.x + playerVel.x * tFall;
    tz = playerPos.z + playerVel.z * tFall;
  }
  tx += (Math.random() - 0.5) * 2.5;
  tz += (Math.random() - 0.5) * 2.5;

  p.active  = true;
  p.x = cx; p.y = cy; p.z = cz;
  p.tx = tx; p.tz = tz;
  p.vx = (tx - cx) / tFall;
  p.vz = (tz - cz) / tFall;
}

function _resetState() {
  _leadSnap      = true;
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
export function updateOceanCreature(dt, playerPos, playerVel = { x: 0, z: 0 }, leading = false, playerDist = null) {
  if (!_creatureGroup || !_projMesh) return false;

  // Elle plane devant le joueur, dans le cadre de la caméra, en calant sa vitesse
  // sur la sienne. En orbite lointaine on ne la voyait jamais et les tirs
  // semblaient venir de nulle part.
  const sp  = Math.hypot(playerVel.x, playerVel.z);
  const dir = sp > 0.5 ? { x: playerVel.x / sp, z: playerVel.z / sp } : { x: 0, z: 1 };
  const tx  = playerPos.x + dir.x * LEAD_DIST;
  const tz  = playerPos.z + dir.z * LEAD_DIST;
  const ty  = playerPos.y + LEAD_Y;
  const k   = _leadSnap ? 1 : Math.min(1, dt * LEAD_LERP);
  _leadSnap = false;
  _creatureGroup.position.x += (tx - _creatureGroup.position.x) * k;
  _creatureGroup.position.y += (ty - _creatureGroup.position.y) * k;
  _creatureGroup.position.z += (tz - _creatureGroup.position.z) * k;
  _creatureGroup.rotation.y = Math.atan2(-dir.x, -dir.z);
  _creatureAngle += dt;
  _creatureGroup.position.y += Math.sin(_creatureAngle * 1.3) * 0.5;

  // Pulsation du corps
  if (_bodyMesh) {
    const pulse = leading ? 0.0045 : 0.0025;
    _bodyMesh.material.emissiveIntensity = (leading ? 2.0 : 1.0) + 0.5 * Math.sin(Date.now() * pulse);
    _bodyMesh.material.emissive.setHex(leading ? 0xCC0044 : 0x5500AA);
  }

  // Tir
  _fireTimer -= dt;
  if (_fireTimer <= 0) {
    const k = leading ? FIRE_LEAD_K : 1;
    _fireTimer = (FIRE_MIN + Math.random() * (FIRE_MAX - FIRE_MIN)) * k;
    _fire(playerPos, playerVel, playerDist);
  }

  // Projectiles
  let hit = false;
  const startY = _creatureGroup.position.y - 5;
  for (let i = 0; i < PROJ_COUNT; i++) {
    const p = _projData[i];
    if (!p.active) {
      _dummy.position.set(0, -500, 0); _dummy.scale.setScalar(0.0001); _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      _projMesh.setMatrixAt(i, _dummy.matrix);
      _markMesh.setMatrixAt(i, _dummy.matrix);
      _projGlow.setMatrixAt(i, _dummy.matrix);
      _projTrail.setMatrixAt(i, _dummy.matrix);
      continue;
    }
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.y -= PROJ_FALL * dt;
    if (p.y < 2.1) { p.active = false; }

    const dx = p.x - playerPos.x, dy = p.y - playerPos.y, dz = p.z - playerPos.z;
    if (dx*dx + dy*dy + dz*dz < PROJ_HIT_R * PROJ_HIT_R) { p.active = false; hit = true; }

    const t = Math.max(0, Math.min(1, (p.y - 2.1) / Math.max(1, startY - 2.1)));

    _dummy.position.set(p.x, p.y, p.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1.5, 1);   // étiré dans l'axe de chute
    _dummy.updateMatrix(); _projMesh.setMatrixAt(i, _dummy.matrix);

    _dummy.scale.setScalar(0.6 + (1 - t) * 0.5);   // le halo enfle en approchant
    _dummy.updateMatrix(); _projGlow.setMatrixAt(i, _dummy.matrix);

    // Traînée : du tir jusqu'au point de chute, longueur = distance restante
    const fall = Math.max(0.5, p.y - (_h(p.tx, p.tz) + 2.1));
    _dummy.position.set(p.x, p.y - fall * 0.5, p.z);
    _dummy.scale.set(1, fall, 1);
    _dummy.updateMatrix(); _projTrail.setMatrixAt(i, _dummy.matrix);

    // Le cercle se resserre et s'allume à mesure que le tir approche du sol
    _dummy.position.set(p.tx, _h(p.tx, p.tz) + 2.15, p.tz);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(MARK_R * (0.5 + 0.9 * t));
    _dummy.updateMatrix(); _markMesh.setMatrixAt(i, _dummy.matrix);
  }
  _markMesh.material.opacity = 0.55 + 0.45 * Math.abs(Math.sin(Date.now() * 0.012));
  _projMesh.instanceMatrix.needsUpdate  = true;
  _markMesh.instanceMatrix.needsUpdate  = true;
  _projGlow.instanceMatrix.needsUpdate  = true;
  _projTrail.instanceMatrix.needsUpdate = true;

  return hit;
}
