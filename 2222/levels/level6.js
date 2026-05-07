import * as THREE from 'three';
import { rr, rp, occupiedPositions, scene, renderer, terrainMesh_, _dummy } from '../world.js';
import { npcs } from '../npc.js';
import { lockDayTime, unlockDayTime, CYCLE } from '../sky.js';

// ── DIMENSIONS ────────────────────────────────────────────────────────────────
const POOL_W = 26, POOL_L = 12, POOL_DEPTH = 2.2;
const PW2 = POOL_W * 0.5, PL2 = POOL_L * 0.5;
const WATER_Y = -0.05;
const SWIM_Y  = -0.9;   // hauteur sol du bassin pour le joueur

const LOCK_T = 0.26 * CYCLE;

// Terrain : plat sauf à l'intérieur du bassin
function H6(x, z) {
  if (Math.abs(x) < PW2 - 0.3 && Math.abs(z) < PL2 - 0.3) return SWIM_Y;
  return 0;
}

export const atmosphere = {
  fogColor:     0x8AAABB,
  fogNear:      22,
  fogFar:       75,
  dayTimeStart: LOCK_T,
  skyPreset:    'default',
};

// ── STATE ─────────────────────────────────────────────────────────────────────
let _origTerrainMat  = null;
let _waterMesh       = null;
let _poolBlend       = 0;   // 0 = hors bassin, 1 = dans le bassin — lerp pour transition douce
const _objects       = [];
const _ambientLights = [];
let _guardNPC        = null;

function track(o) { _objects.push(o); return o; }

function disposeObject(o) {
  if (o.geometry) o.geometry.dispose();
  if (o.material) {
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
  }
}
function disposeGroup(o) {
  o.traverse(c => { if (c.isMesh) disposeObject(c); });
  scene.remove(o);
}

// ── TEXTURE CARRELAGE ART DÉCO ────────────────────────────────────────────────
function makeDecoTile() {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#B0A898'; ctx.fillRect(0, 0, S, S);
  const T = S / 8;
  for (let tx = 0; tx < 8; tx++) {
    for (let ty = 0; ty < 8; ty++) {
      const x0 = tx * T, y0 = ty * T;
      const dark = (tx + ty) % 2 === 0;
      ctx.fillStyle = dark ? '#141008' : '#EAE2D0';
      ctx.fillRect(x0 + 1.5, y0 + 1.5, T - 3, T - 3);
      if (!dark) {
        ctx.strokeStyle = '#C4A248'; ctx.lineWidth = 1.6;
        const cx = x0 + T / 2, cy = y0 + T / 2, r = T * 0.26;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy);
        ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy);
        ctx.closePath(); ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// ── SOL EN 4 PANNEAUX (trou pour le bassin) ───────────────────────────────────
function buildDeck() {
  const baseTex = makeDecoTile();
  const TILE_M = 11.44;
  const g = new THREE.Group();

  const addPanel = (cx, cz, w, h) => {
    const tex = baseTex.clone();
    tex.repeat.set(w / TILE_M, h / TILE_M);
    const geo = new THREE.PlaneGeometry(w, h, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({
      map: tex, shininess: 42, specular: 0x5588AA,
    }));
    mesh.position.set(cx, 0.005, cz);
    g.add(mesh);
  };

  const EXT = 28, SIDE = 27;
  addPanel(0,              -(PL2 + EXT * 0.5), 80, EXT);
  addPanel(0,               (PL2 + EXT * 0.5), 80, EXT);
  addPanel(-(PW2 + SIDE * 0.5), 0,             SIDE, POOL_L);
  addPanel( (PW2 + SIDE * 0.5), 0,             SIDE, POOL_L);

  scene.add(g);
  return g;
}

// ── BASSIN ────────────────────────────────────────────────────────────────────
function buildPool() {
  const g = new THREE.Group();
  const t = 0.28;
  const poolMat = () => new THREE.MeshPhongMaterial({ color: 0xA0C0CC, shininess: 110, specular: 0x336688 });
  const edgeMat = () => new THREE.MeshPhongMaterial({ color: 0xCBC3AF, flatShading: true });

  const floor = new THREE.Mesh(new THREE.BoxGeometry(POOL_W - t * 2, t, POOL_L - t * 2), poolMat());
  floor.position.y = -(POOL_DEPTH - t * 0.5);
  g.add(floor);

  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(POOL_W + t * 2, POOL_DEPTH, t), poolMat());
    w.position.set(0, -POOL_DEPTH * 0.5, s * (PL2 + t * 0.5));
    g.add(w);
  }
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(t, POOL_DEPTH, POOL_L + t * 2), poolMat());
    w.position.set(s * (PW2 + t * 0.5), -POOL_DEPTH * 0.5, 0);
    g.add(w);
  }
  // Rebord
  const EW = 0.48, EH = 0.16;
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.BoxGeometry(POOL_W + EW * 2, EH, EW), edgeMat());
    e.position.set(0, -EH * 0.1, s * (PL2 + EW * 0.5)); g.add(e);
  }
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.BoxGeometry(EW, EH, POOL_L + EW * 2), edgeMat());
    e.position.set(s * (PW2 + EW * 0.5), -EH * 0.1, 0); g.add(e);
  }
  scene.add(g);
  return g;
}

// ── SURFACE DE L'EAU ─────────────────────────────────────────────────────────
function buildWater() {
  const geo = new THREE.PlaneGeometry(POOL_W - 0.65, POOL_L - 0.65, 48, 24);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({
    color: 0x1A6080, transparent: true, opacity: 0.78,
    shininess: 320, specular: 0xCCEEFF,
    side: THREE.DoubleSide,
  }));
  mesh.position.set(0, WATER_Y, 0);
  scene.add(mesh);
  return mesh;
}

// ── CABINES VESTIAIRES ────────────────────────────────────────────────────────
function buildCabins(sideZ, count = 9) {
  const g = new THREE.Group();
  const CW = 1.85, CD = 1.90, CH = 2.65, GAP = 0.10;
  const total = count * CW + (count - 1) * GAP;

  for (let i = 0; i < count; i++) {
    const x = -total * 0.5 + i * (CW + GAP) + CW * 0.5;

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(CW, CH, CD),
      new THREE.MeshPhongMaterial({ color: 0xC4BAA6, flatShading: true })
    );
    body.position.set(x, CH * 0.5, 0);
    g.add(body);

    const isOpen = Math.random() < 0.32;
    const faceZ  = sideZ > 0 ? -CD * 0.5 : CD * 0.5;
    const door   = new THREE.Mesh(
      new THREE.BoxGeometry(CW * 0.60, CH * 0.76, 0.07),
      new THREE.MeshPhongMaterial({ color: rp([0x2A4A40, 0x3A5A50, 0x1E302A]) })
    );
    if (isOpen) {
      door.position.set(x + CW * 0.5, CH * 0.42, faceZ * 0.5 - sideZ * CW * 0.32);
      door.rotation.y = sideZ > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
    } else {
      door.position.set(x, CH * 0.42, faceZ + (sideZ > 0 ? -0.04 : 0.04));
    }
    g.add(door);
  }
  g.position.set(0, 0, sideZ * (PL2 + 8.5));
  scene.add(g);
  return g;
}

// ── PLONGEOIR ─────────────────────────────────────────────────────────────────
function buildDivingBoard() {
  const g = new THREE.Group();
  const conc = new THREE.MeshPhongMaterial({ color: 0xCEC7B4, flatShading: true });
  const met  = new THREE.MeshPhongMaterial({ color: 0x887766, flatShading: true });

  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.25, 6.0, 6), conc);
  col.position.y = 3.0; g.add(col);

  const plat = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.15, 1.45), conc.clone());
  plat.position.y = 6.08; g.add(plat);

  const board = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.07, 0.50),
    new THREE.MeshPhongMaterial({ color: 0xF0ECD4, shininess: 14 }));
  board.position.set(1.65, 6.19, 0); g.add(board);

  for (let i = 0; i < 8; i++) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.78, 4), met.clone());
    rung.rotation.z = Math.PI * 0.5;
    rung.position.set(0.34, 0.48 + i * 0.72, 0);
    g.add(rung);
  }
  g.position.set(-PW2 * 0.36, 0, 0);
  scene.add(g);
  return g;
}

// ── PILASTRES ─────────────────────────────────────────────────────────────────
function buildPilasters() {
  const g = new THREE.Group();
  const H_P = 5.0;
  const pts = [];
  for (let i = 0; i < 5; i++) {
    const x = -PW2 + (i / 4) * POOL_W;
    for (const s of [-1, 1]) pts.push({ x, z: s * (PL2 + 5.6) });
  }
  for (let i = 0; i < 3; i++) {
    const z = -PL2 + (i / 2) * POOL_L;
    for (const s of [-1, 1]) pts.push({ x: s * (PW2 + 5.6), z });
  }
  for (const p of pts) {
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.50, H_P, 0.50),
      new THREE.MeshPhongMaterial({ color: 0xCBC2AC, flatShading: true }));
    shaft.position.set(p.x, H_P * 0.5, p.z); g.add(shaft);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.28, 0.78),
      new THREE.MeshPhongMaterial({ color: 0xDDD4BE }));
    cap.position.set(p.x, H_P + 0.14, p.z); g.add(cap);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.68),
      new THREE.MeshPhongMaterial({ color: 0xBFB8A4 }));
    base.position.set(p.x, 0.09, p.z); g.add(base);
  }
  scene.add(g); return g;
}

// ── HORLOGE — bloquée à 3:47 ─────────────────────────────────────────────────
function buildClock(x, y, z, ry) {
  const g = new THREE.Group();

  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.07, y, 5),
    new THREE.MeshPhongMaterial({ color: 0x887766, shininess: 40 })
  );
  post.position.y = -y * 0.5; g.add(post);

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.28),
    new THREE.MeshPhongMaterial({ color: 0x887766 }));
  base.position.y = -y + 0.06; g.add(base);

  const face = new THREE.Mesh(
    new THREE.CylinderGeometry(0.50, 0.50, 0.055, 28),
    new THREE.MeshPhongMaterial({ color: 0xEEE8D8, shininess: 12 })
  );
  face.rotation.x = Math.PI * 0.5; g.add(face);

  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.50, 0.055, 5, 28),
    new THREE.MeshPhongMaterial({ color: 0x887755, shininess: 55 }));
  g.add(frame);

  const handMat = new THREE.MeshBasicMaterial({ color: 0x0E0C0A });
  const makeHand = (len, w, angle) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.022), handMat.clone());
    h.position.set(0, len * 0.5 - 0.055, 0.048);
    const grp = new THREE.Group(); grp.add(h);
    grp.rotation.z = angle;
    return grp;
  };
  g.add(makeHand(0.32, 0.046, -((3 + 47 / 60) / 12) * Math.PI * 2));
  g.add(makeHand(0.44, 0.030, -(47 / 60) * Math.PI * 2));

  g.position.set(x, y, z);
  g.rotation.y = ry;
  scene.add(g);
  return g;
}

// ── BANCS ─────────────────────────────────────────────────────────────────────
function buildBenches() {
  const g = new THREE.Group();
  const seatM = new THREE.MeshPhongMaterial({ color: 0x8A6545, flatShading: true });
  const legM  = new THREE.MeshPhongMaterial({ color: 0x887766, flatShading: true });
  for (const p of [
    { x: -10, z: -10 }, { x: 0, z: -10 }, { x: 10, z: -10 },
    { x: -10, z:  10 }, { x: 0, z:  10 }, { x: 10, z:  10 },
  ]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.09, 0.50), seatM.clone());
    seat.position.set(p.x, 0.49, p.z); g.add(seat);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.47, 0.42), legM.clone());
      leg.position.set(p.x + s * 0.98, 0.235, p.z); g.add(leg);
    }
  }
  scene.add(g); return g;
}

// ── NPC MAÎTRE-NAGEUR — redesign ─────────────────────────────────────────────
function buildGuard() {
  const g = new THREE.Group();

  // Jambes
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.10, 0.10, 0.60, 6),
      new THREE.MeshPhongMaterial({ color: 0xFF6600 })
    );
    leg.position.set(s * 0.13, 0.30, 0); g.add(leg);
  }

  // Torse
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.26, 1.05, 8),
    new THREE.MeshPhongMaterial({ color: 0xFF6600 })
  );
  torso.position.y = 0.90; g.add(torso);

  // Bras
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.80, 5),
      new THREE.MeshPhongMaterial({ color: 0xFF6600 })
    );
    arm.rotation.z = s * Math.PI * 0.18;
    arm.position.set(s * 0.34, 0.92, 0); g.add(arm);
  }

  // Tête
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.215, 8, 6),
    new THREE.MeshPhongMaterial({ color: 0xDDB890 })
  );
  head.position.y = 1.55; g.add(head);

  // Bonnet — boîte rouge plate, légèrement penchée
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.12, 0.48),
    new THREE.MeshPhongMaterial({ color: 0xDD1111 })
  );
  cap.position.set(0, 1.70, -0.02);
  cap.rotation.x = 0.08; g.add(cap);

  // Visière (dépasse vers l'avant)
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.40, 0.05, 0.18),
    new THREE.MeshPhongMaterial({ color: 0xBB0000 })
  );
  visor.position.set(0, 1.64, 0.21); g.add(visor);

  // Lunettes de piscine — deux rectangles sombres
  for (const s of [-1, 1]) {
    const lens = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.088, 0.05),
      new THREE.MeshPhongMaterial({ color: 0x0A2233, transparent: true, opacity: 0.92 })
    );
    lens.position.set(s * 0.115, 1.55, 0.205); g.add(lens);
  }
  const bridge = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.035, 0.05),
    new THREE.MeshPhongMaterial({ color: 0x776655 })
  );
  bridge.position.set(0, 1.55, 0.205); g.add(bridge);

  // Sifflet au bout d'un lacet
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 0.28, 4),
    new THREE.MeshPhongMaterial({ color: 0x444444 })
  );
  cord.rotation.z = 0.55;
  cord.position.set(0.14, 1.34, 0.14); g.add(cord);

  const whistle = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.04, 0.04),
    new THREE.MeshPhongMaterial({ color: 0xDDAA00, shininess: 60 })
  );
  whistle.position.set(0.22, 1.22, 0.17); g.add(whistle);

  g.position.set(PW2 * 0.36, 0, -PL2 - 1.3);
  g.rotation.y = Math.PI;
  scene.add(g);

  const npc = {
    mesh: g,
    name: 'MAÎTRE-NAGEUR',
    lines: [
      'Bienvenue à la Piscine Municipale.',
      'Horaires : 7h à 19h. Nous sommes fermés depuis 1987.',
      'Les nageurs ne peuvent pas être dérangés.',
      "L'eau est à 20°. Elle a toujours été à 20°.",
    ],
    lineIndex: 0,
    visible: true,
  };
  npcs.push(npc);
  return { mesh: g, npc };
}

// ── LUMIÈRES ──────────────────────────────────────────────────────────────────
function buildLights() {
  for (const p of [
    { x: -12, z: -10, c: 0xAABBCC, i: 1.3 },
    { x:  12, z: -10, c: 0xAABBCC, i: 1.3 },
    { x: -12, z:  10, c: 0x99AACC, i: 1.2 },
    { x:  12, z:  10, c: 0x99AACC, i: 1.2 },
    { x:   0, z:   0, c: 0x88AACC, i: 1.7 },
  ]) {
    const pl = new THREE.PointLight(p.c, p.i, 32);
    pl.position.set(p.x, 5.5, p.z);
    scene.add(pl);
    _ambientLights.push(pl);
  }
}

// ── LOAD ──────────────────────────────────────────────────────────────────────
export function load(_scene) {
  lockDayTime(LOCK_T);
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });

  track(buildDeck());
  track(buildPool());
  _waterMesh = buildWater();
  track(buildCabins(-1, 9));
  track(buildCabins( 1, 9));
  track(buildDivingBoard());
  track(buildPilasters());
  track(buildBenches());
  track(buildClock(-PW2 - 1.2, 3.8, 0,  Math.PI * 0.5));
  track(buildClock( PW2 + 1.2, 3.8, 0, -Math.PI * 0.5));

  _guardNPC = buildGuard();
  buildLights();

  // Bloquer les portails dans et autour du bassin
  for (let x = -PW2 - 4; x <= PW2 + 4; x += 3) {
    for (let z = -PL2 - 4; z <= PL2 + 4; z += 3) {
      occupiedPositions.push({ x, z });
    }
  }
}

// ── UNLOAD ────────────────────────────────────────────────────────────────────
export function unload(_scene) {
  _poolBlend = 0;
  unlockDayTime();
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  if (_waterMesh) { disposeObject(_waterMesh); scene.remove(_waterMesh); _waterMesh = null; }
  _objects.forEach(disposeGroup);
  _objects.length = 0;
  _ambientLights.forEach(l => scene.remove(l));
  _ambientLights.length = 0;
  if (_guardNPC) {
    disposeGroup(_guardNPC.mesh);
    const i = npcs.indexOf(_guardNPC.npc);
    if (i >= 0) npcs.splice(i, 1);
    _guardNPC = null;
  }
  occupiedPositions.length = 0;
}

// ── HELPERS COULEUR ───────────────────────────────────────────────────────────
function lerpColor(hexA, hexB, t) {
  const ra = (hexA >> 16) & 0xFF, ga = (hexA >> 8) & 0xFF, ba = hexA & 0xFF;
  const rb = (hexB >> 16) & 0xFF, gb = (hexB >> 8) & 0xFF, bb = hexB & 0xFF;
  return ((ra + (rb - ra) * t) << 16 | (ga + (gb - ga) * t) << 8 | (ba + (bb - ba) * t)) >>> 0;
}

// ── ANIMATE ───────────────────────────────────────────────────────────────────
export function animatePool(now, playerPos, dt = 0.016) {
  const inPool = !!playerPos
    && Math.abs(playerPos.x) < PW2 - 0.3
    && Math.abs(playerPos.z) < PL2 - 0.3;

  // Transition douce : lerp vers 1 quand dans l'eau, vers 0 hors de l'eau
  _poolBlend += ((inPool ? 1 : 0) - _poolBlend) * Math.min(dt * 3.5, 1);

  // Ondulation de l'eau + ride depuis le joueur quand il nage
  if (_waterMesh) {
    const pos = _waterMesh.geometry.attributes.position.array;
    const rpx = playerPos ? playerPos.x : 0;
    const rpz = playerPos ? playerPos.z : 0;
    for (let i = 0; i < pos.length / 3; i++) {
      const vx = pos[i * 3], vz = pos[i * 3 + 2];
      // vagues de fond
      let y = Math.sin(now * 0.38 + vx * 0.22 + vz * 0.18) * 0.030
            + Math.sin(now * 0.21 + vx * 0.35 - vz * 0.14) * 0.018
            + Math.sin(now * 0.55 - vx * 0.15 + vz * 0.28) * 0.010;
      // rides du nageur, amplifiées
      if (_poolBlend > 0.01) {
        const dx = vx - rpx, dz = vz - rpz;
        const dist = Math.sqrt(dx * dx + dz * dz);
        y += Math.sin(dist * 3.0 - now * 5.0) * 0.10 * Math.exp(-dist * 0.32) * _poolBlend;
      }
      pos[i * 3 + 1] = y;
    }
    _waterMesh.geometry.attributes.position.needsUpdate = true;
    _waterMesh.geometry.computeVertexNormals();
  }

  // Légère teinte aquatique — très subtile, on est EN SURFACE pas au fond
  // Le fog in-pool est presque identique à l'atmosphère normale, juste un poil plus cyan
  const FOG_IN = 0x4A8899;
  const blendedColor = lerpColor(atmosphere.fogColor, FOG_IN, _poolBlend * 0.35);
  const blendedNear  = atmosphere.fogNear + (atmosphere.fogNear - 4)  * _poolBlend * (-0.15);
  const blendedFar   = atmosphere.fogFar  + (atmosphere.fogFar  - 55) * _poolBlend * (-0.20);
  scene.fog.color.setHex(blendedColor);
  scene.fog.near = blendedNear;
  scene.fog.far  = blendedFar;
  renderer.setClearColor(blendedColor);
}

export function swapTrees() {}
export const heightFn = H6;
