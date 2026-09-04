import * as THREE from 'three';
import { scene, terrainMesh_, rr, occupiedPositions } from '../world.js';
import { npcs, openDialogueRaw, closeDialogue } from '../npc.js';
import { lockDayTime, unlockDayTime, CYCLE } from '../sky.js';
import { upgrades } from '../idle.js';
import { triggerMonologue, setAmbientPool, clearAmbientPool } from '../monologue.js';
import { openRunnerShop } from '../minigames/runner/shop.js';

const LOCK_T = 0.92 * CYCLE;  // nuit profonde
function H7() { return 0; }

export const atmosphere = {
  fogColor: 0x05080F,
  fogNear:  28,
  fogFar:   90,
};

let _origTerrainMat = null;
let _npcEntry       = null;
const _objects      = [];
const _lights       = [];

function disposeObj(o) {
  if (o.geometry) o.geometry.dispose();
  if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
}
function disposeGroup(obj) {
  obj.traverse(c => { if (c.isMesh) disposeObj(c); });
  scene.remove(obj);
}

// ── SOL BÉTON ─────────────────────────────────────────────────────────────────
function buildGround() {
  const concrete = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshPhongMaterial({ color: 0x0C0C1A, shininess: 6 })
  );
  concrete.rotation.x = -Math.PI / 2;
  concrete.position.y = -0.001;
  scene.add(concrete); _objects.push(concrete);

  const track = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 54),
    new THREE.MeshPhongMaterial({ color: 0x07070F, shininess: 28 })
  );
  track.rotation.x = -Math.PI / 2;
  track.position.set(0, 0.001, -4);
  scene.add(track); _objects.push(track);

  // Lignes de grille — cyan froid
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x00BBFF });
  for (let i = 0; i < 5; i++) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(24, 0.07), lineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.003, 6 - i * 4.5);
    scene.add(line); _objects.push(line);
  }

  // Ligne d'arrivée damier monochrome
  const CHESS_W = 6, CHESS_H = 2;
  const sqW = 24 / CHESS_W, sqH = 1.2 / CHESS_H;
  for (let bx = 0; bx < CHESS_W; bx++) {
    for (let by = 0; by < CHESS_H; by++) {
      if ((bx + by) % 2 === 0) continue;
      const sq = new THREE.Mesh(
        new THREE.PlaneGeometry(sqW - 0.02, sqH - 0.02),
        new THREE.MeshBasicMaterial({ color: 0xDDDDFF })
      );
      sq.rotation.x = -Math.PI / 2;
      sq.position.set(-12 + bx * sqW + sqW / 2, 0.004, 8.5 - by * sqH - sqH / 2);
      scene.add(sq); _objects.push(sq);
    }
  }

  // Trait de départ violet
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 0.22),
    new THREE.MeshBasicMaterial({ color: 0x7700EE })
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.005, 9.5);
  scene.add(startLine); _objects.push(startLine);
}

// ── NPC — L'OFFICIEL ──────────────────────────────────────────────────────────
function buildDirector() {
  const g = new THREE.Group();

  const suitMat  = new THREE.MeshPhongMaterial({ color: 0x090B1C, shininess: 55, flatShading: true });
  const metalMat = new THREE.MeshPhongMaterial({ color: 0x141428, shininess: 120, flatShading: true });
  const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x00EEFF });
  const vioGlow  = new THREE.MeshBasicMaterial({ color: 0x8800FF });
  // Outline trick : mesh légèrement agrandi + BackSide → contour néon sans shader
  const outlineCyan = new THREE.MeshBasicMaterial({ color: 0x00FFFF, side: THREE.BackSide });
  const outlineVio  = new THREE.MeshBasicMaterial({ color: 0xAA00FF, side: THREE.BackSide });

  function addOutline(geo, mat, pos, scl = 1.12) {
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(pos);
    m.scale.setScalar(scl);
    g.add(m);
  }

  // Jambes
  const legGeo = new THREE.BoxGeometry(0.24, 0.72, 0.22);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, suitMat);
    leg.position.set(s * 0.18, 0.36, 0);
    g.add(leg);
    addOutline(legGeo, outlineCyan, leg.position);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.50, 0.24), cyanGlow);
    stripe.position.set(s * 0.305, 0.44, 0);
    g.add(stripe);
  }

  // Chaussures
  for (const s of [-1, 1]) {
    const shoe = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.13, 0.36),
      new THREE.MeshPhongMaterial({ color: 0x060611, shininess: 140 })
    );
    shoe.position.set(s * 0.18, 0.065, 0.07);
    g.add(shoe);
  }

  // Torse
  const torsoGeo = new THREE.BoxGeometry(0.58, 0.70, 0.34);
  const torso    = new THREE.Mesh(torsoGeo, suitMat);
  torso.position.y = 1.05;
  g.add(torso);
  addOutline(torsoGeo, outlineVio, torso.position, 1.10);

  // Bande pectorale cyan
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.04, 0.36), cyanGlow);
  chest.position.y = 1.26;
  g.add(chest);

  // Badge violet
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.07, 0.025), vioGlow);
  badge.position.set(0.20, 1.12, 0.18);
  g.add(badge);

  // Épaules + bras
  const shGeo  = new THREE.BoxGeometry(0.25, 0.20, 0.38);
  const armGeo = new THREE.BoxGeometry(0.18, 0.50, 0.18);
  for (const s of [-1, 1]) {
    const sh = new THREE.Mesh(shGeo, metalMat);
    sh.position.set(s * 0.41, 1.36, 0);
    g.add(sh);
    addOutline(shGeo, outlineCyan, sh.position, 1.14);
    const arm = new THREE.Mesh(armGeo, suitMat);
    arm.position.set(s * 0.42, 1.00, 0);
    g.add(arm);
    addOutline(armGeo, outlineCyan, arm.position);
  }

  // Casque
  const helmetGeo = new THREE.BoxGeometry(0.50, 0.50, 0.46);
  const helmet    = new THREE.Mesh(helmetGeo, new THREE.MeshPhongMaterial({ color: 0x08091A, shininess: 160 }));
  helmet.position.y = 1.80;
  g.add(helmet);
  addOutline(helmetGeo, outlineCyan, helmet.position, 1.13);

  // Arête casque
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.48), metalMat);
  ridge.position.set(0, 2.06, 0);
  g.add(ridge);

  // Visière — fente lumineuse cyan
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.09, 0.025), cyanGlow);
  visor.position.set(0, 1.80, 0.24);
  g.add(visor);

  // Bâton
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 1.1, 5),
    new THREE.MeshPhongMaterial({ color: 0x1A1A30, shininess: 60 })
  );
  rod.position.set(0.52, 1.08, 0);
  rod.rotation.z = -0.18;
  g.add(rod);

  // Bout du bâton lumineux
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 4), cyanGlow);
  tip.position.set(0.72, 1.68, 0);
  g.add(tip);

  // NPC à z=-5, pas de rotation.y — local+Z pointe vers le joueur à z=0
  g.position.set(0, 0, -5);
  scene.add(g);
  return g;
}

// ── ARCHE ─────────────────────────────────────────────────────────────────────
function buildArch() {
  const ARCH_Z = -22;
  const dummy  = new THREE.Object3D();
  const metalMat = new THREE.MeshPhongMaterial({ color: 0x0C0C1C, shininess: 90 });

  // Piliers métal sombre
  const pillarGeo = new THREE.BoxGeometry(1.0, 13, 1.0);
  const imPillar  = new THREE.InstancedMesh(pillarGeo, metalMat, 2);
  [-11, 11].forEach((x, i) => {
    dummy.position.set(x, 6.5, ARCH_Z); dummy.rotation.set(0,0,0); dummy.scale.set(1,1,1);
    dummy.updateMatrix(); imPillar.setMatrixAt(i, dummy.matrix);
  });
  imPillar.instanceMatrix.needsUpdate = true;
  scene.add(imPillar); _objects.push(imPillar);

  // Traverse
  const bar = new THREE.Mesh(new THREE.BoxGeometry(23, 0.7, 0.7), metalMat);
  bar.position.set(0, 13.3, ARCH_Z);
  scene.add(bar); _objects.push(bar);

  // Tube néon cyan sur la traverse
  const neonCyan = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 21.5, 6),
    new THREE.MeshBasicMaterial({ color: 0x00FFFF })
  );
  neonCyan.rotation.z = Math.PI / 2;
  neonCyan.position.set(0, 13.1, ARCH_Z - 0.32);
  scene.add(neonCyan); _objects.push(neonCyan);

  // Tube néon violet en parallèle
  const neonVio = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.038, 21.5, 6),
    new THREE.MeshBasicMaterial({ color: 0x9900FF })
  );
  neonVio.rotation.z = Math.PI / 2;
  neonVio.position.set(0, 13.55, ARCH_Z - 0.32);
  scene.add(neonVio); _objects.push(neonVio);

  // Bandes néon verticales sur piliers (côté intérieur)
  const vStripeGeo = new THREE.BoxGeometry(0.04, 9, 0.08);
  const imVStripe  = new THREE.InstancedMesh(vStripeGeo, new THREE.MeshBasicMaterial({ color: 0x00FFFF }), 2);
  [-11, 11].forEach((x, i) => {
    const side = x < 0 ? 0.52 : -0.52;
    dummy.position.set(x + side, 6.5, ARCH_Z); dummy.rotation.set(0,0,0); dummy.scale.set(1,1,1);
    dummy.updateMatrix(); imVStripe.setMatrixAt(i, dummy.matrix);
  });
  imVStripe.instanceMatrix.needsUpdate = true;
  scene.add(imVStripe); _objects.push(imVStripe);

  // Lumières (2 PointLights : cyan + violet)
  const plCyan = new THREE.PointLight(0x00BBFF, 3.2, 22);
  plCyan.position.set(-7, 12, ARCH_Z);
  scene.add(plCyan); _lights.push(plCyan);

  const plVio = new THREE.PointLight(0x6600EE, 2.8, 22);
  plVio.position.set(7, 12, ARCH_Z);
  scene.add(plVio); _lights.push(plVio);
}

// ── BARRIÈRES ─────────────────────────────────────────────────────────────────
function buildBarriers() {
  const POSTS  = 18;
  const dummy  = new THREE.Object3D();
  const railMat = new THREE.MeshPhongMaterial({ color: 0x0B0B1A, shininess: 35, flatShading: true });

  for (const x of [-13, 13]) {
    const imRail = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.55, 3.15), railMat, POSTS);
    const neonCol = x < 0 ? 0x00CCFF : 0x8800FF;
    const imNeon  = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.025, 0.04, 3.10),
      new THREE.MeshBasicMaterial({ color: neonCol }), POSTS
    );
    for (let i = 0; i < POSTS; i++) {
      const z = -24 + i * 3.2;
      dummy.position.set(x, 0.27, z); dummy.rotation.set(0,0,0); dummy.scale.set(1,1,1);
      dummy.updateMatrix(); imRail.setMatrixAt(i, dummy.matrix);
      const side = x < 0 ? 0.07 : -0.07;
      dummy.position.set(x + side, 0.50, z);
      dummy.updateMatrix(); imNeon.setMatrixAt(i, dummy.matrix);
    }
    imRail.instanceMatrix.needsUpdate = true;
    imNeon.instanceMatrix.needsUpdate = true;
    scene.add(imRail); scene.add(imNeon);
    _objects.push(imRail, imNeon);
  }
}

// ── PYLÔNES ÉCLAIRAGE ─────────────────────────────────────────────────────────
function buildStreetlights() {
  const dummy    = new THREE.Object3D();
  const darkMat  = new THREE.MeshPhongMaterial({ color: 0x0C0C1C, shininess: 50, flatShading: true });
  const lampMat  = new THREE.MeshBasicMaterial({ color: 0xBBDDFF });

  const POLES = [
    [-16, -2], [16, -2], [-16, -12], [16, -12], [-16, -22], [16, -22],
  ];

  const poleGeo  = new THREE.CylinderGeometry(0.07, 0.10, 6, 5);
  const armGeo   = new THREE.CylinderGeometry(0.035, 0.035, 2.2, 4);
  const lampGeo  = new THREE.BoxGeometry(0.28, 0.10, 0.28);

  const imPole = new THREE.InstancedMesh(poleGeo, darkMat, POLES.length);
  const imArm  = new THREE.InstancedMesh(armGeo,  darkMat, POLES.length);
  const imLamp = new THREE.InstancedMesh(lampGeo, lampMat, POLES.length);

  POLES.forEach(([x, z], i) => {
    dummy.position.set(x, 3, z); dummy.rotation.set(0,0,0); dummy.scale.set(1,1,1);
    dummy.updateMatrix(); imPole.setMatrixAt(i, dummy.matrix);

    const dir = x < 0 ? 1 : -1;
    dummy.position.set(x + dir * 1.1, 6.1, z);
    dummy.rotation.set(0, 0, Math.PI / 2); dummy.scale.set(1,1,1);
    dummy.updateMatrix(); imArm.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x + dir * 2.2, 5.8, z);
    dummy.rotation.set(0,0,0); dummy.scale.set(1,1,1);
    dummy.updateMatrix(); imLamp.setMatrixAt(i, dummy.matrix);
  });

  imPole.instanceMatrix.needsUpdate = true;
  imArm.instanceMatrix.needsUpdate  = true;
  imLamp.instanceMatrix.needsUpdate = true;
  scene.add(imPole); scene.add(imArm); scene.add(imLamp);
  _objects.push(imPole, imArm, imLamp);
}

// ── BLOCS BÉTON (décor de fond) ───────────────────────────────────────────────
function buildIndustrial() {
  const dummy    = new THREE.Object3D();
  const concMat  = new THREE.MeshPhongMaterial({ color: 0x0A0A18, shininess: 12, flatShading: true });
  const BLOCKS   = [
    [-30,-38,3.5,5,3.2], [30,-38,3.5,5,3.2],
    [-24,-50,2.5,3,2.5], [24,-50,2.5,3,2.5],
    [-40,-18,4,8,4],     [40,-18,4,8,4],
    [-44,6,3,6,3.5],     [44,6,3,6,3.5],
    [-36,28,2.5,4,3],    [36,28,2.5,4,3],
  ];
  const geo    = new THREE.BoxGeometry(1, 1, 1);
  const imBloc = new THREE.InstancedMesh(geo, concMat, BLOCKS.length);
  BLOCKS.forEach(([x, z, w, h, d], i) => {
    dummy.position.set(x, h / 2, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, rr(-0.15, 0.15), 0);
    dummy.updateMatrix(); imBloc.setMatrixAt(i, dummy.matrix);
  });
  imBloc.instanceMatrix.needsUpdate = true;
  scene.add(imBloc); _objects.push(imBloc);
}

// ── HALOS NÉON (arche) ───────────────────────────────────────────────────────
// depthTest:false → toujours devant, même derrière les piliers.
// AdditiveBlending ajoute de la lumière aux pixels sous-jacents.
function buildNeonHalos() {
  const ARCH_Z = -22;
  const addMat = (color, opacity) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity,
    depthWrite: false, depthTest: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });

  // Halo large sur la traverse (cyan)
  const hCyan = new THREE.Mesh(new THREE.PlaneGeometry(26, 6), addMat(0x00FFFF, 0.28));
  hCyan.position.set(0, 13.3, ARCH_Z + 0.5);
  scene.add(hCyan); _objects.push(hCyan);

  // Halo violet
  const hVio = new THREE.Mesh(new THREE.PlaneGeometry(26, 4), addMat(0xAA00FF, 0.22));
  hVio.position.set(0, 13.5, ARCH_Z + 0.6);
  scene.add(hVio); _objects.push(hVio);

  // Halos verticaux sur les piliers
  const dummy = new THREE.Object3D();
  const pillarHalo = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2.2, 11),
    addMat(0x00FFFF, 0.18), 2
  );
  [-11, 11].forEach((x, i) => {
    dummy.position.set(x, 6.5, ARCH_Z + 0.5);
    dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
    dummy.updateMatrix(); pillarHalo.setMatrixAt(i, dummy.matrix);
  });
  pillarHalo.instanceMatrix.needsUpdate = true;
  scene.add(pillarHalo); _objects.push(pillarHalo);
}

// ── BRUME BASSE ───────────────────────────────────────────────────────────────
function buildMist() {
  // NormalBlending avec opacité modérée — plus lisible sur fond sombre qu'AdditiveBlending
  const mistMat = new THREE.MeshBasicMaterial({
    color: 0x0A1A3A,
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
  });
  const LAYERS = [
    [0,    0.10,  0,   80, 60],
    [0,    0.20, -16,  50, 35],
    [-20,  0.15,  5,   32, 24],
    [20,   0.15,  5,   32, 24],
    [0,    0.28, -34,  60, 20],
  ];
  LAYERS.forEach(([x, y, z, w, d]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mistMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    scene.add(m); _objects.push(m);
  });
}

// ── LUMIÈRE NPC ───────────────────────────────────────────────────────────────
// Les 2 lumières de l'arche sont dans buildArch.
// On ajoute uniquement un spot doux sur le NPC (≤ 3 PointLights en tout).
function buildLights() {
  const npcSpot = new THREE.PointLight(0x2244FF, 2.0, 10);
  npcSpot.position.set(0, 5, -2);
  scene.add(npcSpot); _lights.push(npcSpot);
}

// ── MENU ──────────────────────────────────────────────────────────────────────
const _BTN = `
  background:rgba(0,200,255,.07);border:1px solid rgba(0,200,255,.35);
  color:rgba(0,200,255,.9);font:8px 'Courier New',monospace;
  letter-spacing:.5em;text-transform:uppercase;padding:10px 24px;
  cursor:pointer;border-radius:2px;width:100%;transition:opacity .2s;
`;
const _BTN_VIO = _BTN.replace(/0,200,255/g, '160,80,255');
const _BTN_GHOST = `
  background:none;border:none;color:rgba(180,200,255,.25);
  font:7px 'Courier New',monospace;letter-spacing:.5em;
  text-transform:uppercase;padding:6px 16px;cursor:pointer;
`;
function _col(html) {
  return `<div style="display:flex;flex-direction:column;gap:9px;align-items:center;">${html}</div>`;
}
function _btn(id, style, label) { return `<button id="${id}" style="${style}">${label}</button>`; }
function _sub(text) {
  return `<div style="font:200 15px/1.8 'Helvetica Neue',sans-serif;color:rgba(180,220,255,.6);
    letter-spacing:.06em;margin-bottom:14px;">${text}</div>`;
}

function _openMain() {
  openDialogueRaw('DIRECTEUR DE COURSE', `
    ${_sub('Que veux-tu faire ?')}
    ${_col(
      _btn('m-circuits', _BTN,       'Circuits')       +
      _btn('m-upgrades', _BTN,       'Améliorations')  +
      _btn('m-records',  _BTN,       'Records')        +
      _btn('m-close',    _BTN_GHOST, 'Retour')
    )}
  `, null);
  document.getElementById('m-circuits').addEventListener('click', _openCircuits);
  document.getElementById('m-upgrades').addEventListener('click', _openUpgrades);
  document.getElementById('m-records').addEventListener('click',  _openRecords);
  document.getElementById('m-close').addEventListener('click',    closeDialogue);
}

function _openCircuits() {
  openDialogueRaw('DIRECTEUR DE COURSE', `
    ${_sub('Choisis un circuit.')}
    ${_col(
      _btn('c-neon',   _BTN,     '⬡ Circuit Neon')  +
      _btn('c-forest', _BTN_VIO, '⬡ Circuit Forêt') +
      _btn('c-back',   _BTN_GHOST, '← Retour')
    )}
  `, null);
  document.getElementById('c-neon').addEventListener('click', () => {
    closeDialogue(); window._runnerCircuit = 0; window._loadLevel?.(8);
  });
  document.getElementById('c-forest').addEventListener('click', () => {
    closeDialogue(); window._runnerCircuit = 1; window._loadLevel?.(8);
  });
  document.getElementById('c-back').addEventListener('click', _openMain);
}

function _openUpgrades() { closeDialogue(); openRunnerShop(); }

function _openRecords() {
  const r0 = parseFloat(localStorage.getItem('runner_record_0') || '0');
  const r1 = parseFloat(localStorage.getItem('runner_record_1') || '0');
  const fmt = n => n > 0 ? `${n.toFixed(2)} tours` : '—';
  openDialogueRaw('DIRECTEUR DE COURSE', `
    ${_sub('Tes meilleurs scores.')}
    <div style="font:300 12px/2.4 'Courier New',monospace;color:rgba(180,220,255,.8);
      letter-spacing:.06em;margin-bottom:16px;text-align:center;">
      <div style="color:rgba(0,200,255,.7)">CIRCUIT NEON</div>
      <div style="font-size:1.8em;color:#fff">${fmt(r0)}</div>
      <div style="color:rgba(160,80,255,.7);margin-top:8px">CIRCUIT FORÊT</div>
      <div style="font-size:1.8em;color:#fff">${fmt(r1)}</div>
    </div>
    ${_col(_btn('r-back', _BTN_GHOST, '← Retour'))}
  `, null);
  document.getElementById('r-back').addEventListener('click', _openMain);
}

// ── LOAD / UNLOAD ─────────────────────────────────────────────────────────────
export function load() {
  triggerMonologue('Installation de performance détectée. Entité organisatrice présente. Collecte de données cinétiques en cours.', 'l7_arrival');
  setAmbientPool([
  ]);
  lockDayTime(LOCK_T);
  _origTerrainMat       = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });

  buildGround();
  buildArch();
  buildBarriers();
  buildStreetlights();
  buildIndustrial();
  buildNeonHalos();
  buildMist();
  buildLights();

  const mesh = buildDirector();
  npcs.push({ mesh, name: 'DIRECTEUR DE COURSE', lines: [], lineIndex: 0, visible: true, customOpen: _openMain });
  _npcEntry = { mesh, npc: npcs[npcs.length - 1] };
}

export function unload() {
  clearAmbientPool();
  unlockDayTime();
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }

  _objects.forEach(o => { disposeObj(o); scene.remove(o); });
  _objects.length = 0;
  _lights.forEach(l => scene.remove(l));
  _lights.length = 0;
  occupiedPositions.length = 0;

  if (_npcEntry) {
    disposeGroup(_npcEntry.mesh);
    const i = npcs.indexOf(_npcEntry.npc);
    if (i >= 0) npcs.splice(i, 1);
    _npcEntry = null;
  }
}

export const heightFn = H7;
export function swapTrees() {}
