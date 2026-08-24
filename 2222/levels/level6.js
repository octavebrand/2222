import * as THREE from 'three';
import { scene, rr, occupiedPositions, enableShadows } from '../world.js';
import { terrainMesh_ } from '../world.js';
import { setDayTime, CYCLE, dayTime } from '../sky.js';
import { npcs, openDialogueRaw, closeDialogue } from '../npc.js';
import { addData, spendData, getData } from '../idle.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { initSonar, disposeSonar, addSonarTextNodes } from '../minigames/sonar.js';
import { makeBuriedSphere, removeVestige } from '../vestiges.js';

// ── TERRAIN ───────────────────────────────────────────────────────────────────
function _rawH(x, z) {
  const wx = x + Math.sin(z * 0.23 + 1.1) * 10.0 + Math.sin(x * 0.14 + z * 0.08) * 5.5;
  const wz = z + Math.sin(x * 0.18 + 0.7) *  9.0 + Math.sin(z * 0.11 - x * 0.06) * 4.0;
  const d1 = Math.pow(Math.abs(Math.sin(wx * 0.09 + wz * 0.04)), 0.65) * 5.5;
  const d2 = Math.pow(Math.abs(Math.sin(wz * 0.08 - wx * 0.05)), 0.65) * 3.8;
  const d3 = Math.sin(x * 0.05 + z * 0.04) * 3.5;
  const d4 = Math.sin(x * 0.17 + z * 0.12) * 1.2;
  return d1 + d2 + d3 + d4 - 4.5;
}

export function swapTrees() {}

export const atmosphere = {
  fogColor: 0xDDB060,
  fogNear:  28,
  fogFar:   90,
};

// Positions des oasis — fixes pour pouvoir y référencer palmiers + eau
const OASES = [
  { x:  7, z: -9 },
  { x: -13, z: 13 },
  { x:  17, z: 19 },
];

const OASIS_R       = 12.0;
const OASIS_INNER   =  6.5;
const RIAD          = { x: -28, z: -22 };
const RIAD_R        = 20.0;
const RIAD_INNER    =  8.5;
const MINARET       = { x: 42, z: -45 };
const MINARET_R     = 14.0;
const MINARET_INNER =  5.0;
const CAVE          = { x: 58, z: 62 };
const CAVE_R        =  9.0;
const CAVE_INNER    =  4.0;

function _flatBlend(d, inner, outer) {
  if (d >= outer)  return 0;
  if (d <= inner)  return 1;
  return (1 + Math.cos(Math.PI * (d - inner) / (outer - inner))) * 0.5;
}

export function heightFn(x, z) {
  let y = _rawH(x, z);
  for (const o of OASES) {
    const d = Math.hypot(x - o.x, z - o.z);
    const b = _flatBlend(d, OASIS_INNER, OASIS_R);
    if (b > 0) y = y * (1 - b) + _rawH(o.x, o.z) * b;
  }
  const dr = Math.hypot(x - RIAD.x, z - RIAD.z);
  const br = _flatBlend(dr, RIAD_INNER, RIAD_R);
  if (br > 0) y = y * (1 - br) + _rawH(RIAD.x, RIAD.z) * br;
  const dm = Math.hypot(x - MINARET.x, z - MINARET.z);
  const bm = _flatBlend(dm, MINARET_INNER, MINARET_R);
  if (bm > 0) y = y * (1 - bm) + _rawH(MINARET.x, MINARET.z) * bm;
  const dc = Math.hypot(x - CAVE.x, z - CAVE.z);
  const bc = _flatBlend(dc, CAVE_INNER, CAVE_R);
  if (bc > 0) y = y * (1 - bc) + _rawH(CAVE.x, CAVE.z) * bc;
  return y;
}

const _objects = [];
const _dummy   = new THREE.Object3D();
let   _origTerrainMat = null;
let   _moonMesh  = null;
let   _moonLight = null;
let   _riadNPC   = null;
let   _sphere1NPC = null;
let   _sphere3NPC = null;

// ── QUÊTE CAVERNE ─────────────────────────────────────────────────────────────
const _PASSWORDS = ['BARAKAH', 'MAKTOUB', 'TARIQAH', 'KHALIFA'];

// 4 pools de 7 phrases — chaque phrase commence et se termine par la lettre du voyageur
const _PHRASE_POOLS = [
  // BARAKAH (B-A-R-A-K-A-H)
  [
    'Brûlantes sont les heures du jour, mais la nuit apaise — jusqu\'au bout.',
    'Au fond de chaque dune dort un secret que seul l\'errant saisit à l\'aube.',
    'Rien n\'est fixé dans ce désert, pas même l\'horizon — tout regarde.',
    'Ainsi les étoiles comptent les pas de ceux qui se perdent dans l\'abîme.',
    'Ksar de lumière, ksar d\'ombre, ksar de vent — je suis le ksar.',
    'Au creux du silence le plus profond quelque chose attend... l\'argile.',
    'Hors du temps, hors du monde, je veille sur ce que le sable a avalé... l\'horizon.',
  ],
  // MAKTOUB (M-A-K-T-O-U-B)
  [
    'Ma trace disparaît avant que tu la lises, mais quelque chose demeure... muet.',
    'Ainsi va l\'errant : il croit fuir, mais chaque pas le ramène à l\'aube.',
    'Karavan après karavan, le désert avale les histoires sans jamais rien rendre... le khôl.',
    'Tout ce qui est écrit dans les nuages se retrouve gravé dans le tracé.',
    'On dit que l\'horizon recule toujours — j\'ai cessé de le poursuivre... l\'ombre.',
    'Une graine attend sous chaque dune le signal que nul ne pourra prévoir... l\'ultime.',
    'Bien que tu cherches partout, c\'est toi qui es trouvé — par quelque chose de brillant.',
  ],
  // TARIQAH (T-A-R-I-Q-A-H)
  [
    'Tout chemin qui s\'efface n\'a pas disparu — il a simplement changé de tracé.',
    'À celui qui marche sans savoir où, le désert donne la seule réponse : attendre.',
    'Revenir là où tu n\'as jamais été, c\'est ce que ce sable appelle... revenir.',
    'Ici et là-bas sont le même endroit pour celui dont le cœur est sans île.',
    'Quelque part entre deux dunes, le temps fait une pause... et questionne.',
    'Avant l\'aube, le désert retient son souffle comme s\'il savait tout de l\'abîme.',
    'Hors de toute carte tracée, la vérité attend ce que le vent lui apportera à l\'horizon.',
  ],
  // KHALIFA (K-H-A-L-I-F-A)
  [
    'Ksar après ksar, les murs tombent — seule la lumière entre sans khôl.',
    'Hier est une dune que le vent a effacée avant même que tu puisses y faire halte.',
    'Au bout de chaque errance se tient quelqu\'un qui accueille sans avoir attendu l\'aube.',
    'L\'ombre que tu fuis à midi te retrouvera au crépuscule, fidèle et lente.',
    'Il faut parfois se perdre avec intention pour que l\'essentiel daigne se révéler... l\'instant.',
    'Face au soleil couchant, les questions fondent plus vite que les réponses... le flou.',
    'Ainsi se referme le désert sur ceux qui ont tout cherché sans jamais rien demander à l\'abîme.',
  ],
];

const _VOYAGEUR_SPOTS = [
  { x: -50, z:   8, flee: 'run'  },
  { x:  38, z: -34, flee: 'fly'  },
  { x:   2, z:  52, flee: 'sink' },
  { x: -24, z:  46, flee: 'run'  },
  { x:  48, z:  18, flee: 'fly'  },
  { x: -58, z: -20, flee: 'sink' },
  { x:  16, z: -54, flee: 'run'  },
];

let _touaregNPC    = null;
let _questPhase    = 'none';   // 'none' | 'searching' | 'found_all' | 'cave_open'
let _foundCount    = 0;
let _nextToFind    = 0;
let _playerPos     = null;
let _voyageurNPCs  = [];
let _caveDoors     = null;
let _caveLight     = null;
let _caveNPC       = null;
let _activePool    = null;
let _activePassword = null;
let _caveTorches   = [];
let _portalHole    = null;
let _portalGlow    = null;
let _portalLight   = null;
let _portalPos     = null;
let _portalUsed    = false;

function _dispose(o) {
  o.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) [].concat(c.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
  });
}

// ── DUNES ─────────────────────────────────────────────────────────────────────
function buildTerrain() {
  const W = 160, S = 80;
  const geo = new THREE.PlaneGeometry(W, W, S, S);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, heightFn(pos.getX(i), pos.getZ(i)));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({
    color: 0xD4A848, shininess: 4, flatShading: true,
  }));
  mesh.receiveShadow = true;
  scene.add(mesh); _objects.push(mesh);
}

// ── ROCHERS OCRE ──────────────────────────────────────────────────────────────
function buildRocks() {
  const mat = new THREE.MeshPhongMaterial({ color: 0x9A6025, flatShading: true, shininess: 8 });
  const im  = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mat, 40);
  for (let i = 0; i < 40; i++) {
    let x, z;
    do {
      x = rr(-55, 55); z = rr(-55, 55);
    } while (
      (Math.abs(x) < 10 && Math.abs(z) < 10) ||
      OASES.some(o => Math.hypot(x - o.x, z - o.z) < 7) ||
      Math.hypot(x - RIAD.x, z - RIAD.z) < 20
    );
    const s = rr(0.7, 3.2);
    _dummy.position.set(x, heightFn(x, z) + rr(-0.4, 0.1), z);
    _dummy.rotation.set(rr(0, Math.PI), rr(0, Math.PI * 2), 0);
    _dummy.scale.set(s * rr(0.8, 1.4), s * rr(0.35, 0.85), s * rr(0.8, 1.4));
    _dummy.updateMatrix();
    im.setMatrixAt(i, _dummy.matrix);
  }
  im.instanceMatrix.needsUpdate = true;
  im.castShadow = true; im.receiveShadow = true;
  scene.add(im); _objects.push(im);
}

// ── CACTUS ────────────────────────────────────────────────────────────────────
function buildCacti() {
  const mat     = new THREE.MeshPhongMaterial({ color: 0x3A6828, flatShading: true, shininess: 6 });
  const COUNT   = 30;
  const bodyGeo = new THREE.CylinderGeometry(0.14, 0.20, 1, 7);
  const armGeo  = new THREE.CylinderGeometry(0.07, 0.10, 1, 6);

  const pts = [];
  while (pts.length < COUNT) {
    const x = rr(-52, 52), z = rr(-52, 52);
    if (OASES.some(o => Math.hypot(x - o.x, z - o.z) < 9)) continue;
    if (Math.abs(x) < 6 && Math.abs(z) < 6) continue;
    if (Math.hypot(x - RIAD.x, z - RIAD.z) < 20) continue;
    pts.push({ x, z });
  }

  const bodyIM = new THREE.InstancedMesh(bodyGeo, mat, COUNT);
  const armHIM = new THREE.InstancedMesh(armGeo, mat, COUNT * 2);
  const armVIM = new THREE.InstancedMesh(armGeo, mat, COUNT * 2);

  pts.forEach(({ x, z }, i) => {
    const h    = heightFn(x, z);
    const tall = rr(2.2, 5.0);
    const armL = rr(0.9, 1.8);
    const armVH = tall * rr(0.22, 0.4);
    const armY  = h + tall * rr(0.45, 0.65);

    _dummy.position.set(x, h + tall * 0.5, z);
    _dummy.rotation.set(0, rr(0, Math.PI * 2), 0);
    _dummy.scale.set(1, tall, 1);
    _dummy.updateMatrix();
    bodyIM.setMatrixAt(i, _dummy.matrix);

    for (const [s, idx] of [[-1, i * 2], [1, i * 2 + 1]]) {
      _dummy.position.set(x + s * armL * 0.5, armY, z);
      _dummy.rotation.set(0, 0, Math.PI / 2);
      _dummy.scale.set(1, armL, 1);
      _dummy.updateMatrix();
      armHIM.setMatrixAt(idx, _dummy.matrix);

      _dummy.position.set(x + s * armL, armY + armVH * 0.5, z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, armVH, 1);
      _dummy.updateMatrix();
      armVIM.setMatrixAt(idx, _dummy.matrix);
    }
  });

  bodyIM.instanceMatrix.needsUpdate = true;
  armHIM.instanceMatrix.needsUpdate = true;
  armVIM.instanceMatrix.needsUpdate = true;
  for (const m of [bodyIM, armHIM, armVIM]) { m.castShadow = true; m.receiveShadow = true; }
  scene.add(bodyIM); scene.add(armHIM); scene.add(armVIM);
  _objects.push(bodyIM, armHIM, armVIM);
}

// ── PALMIERS ──────────────────────────────────────────────────────────────────
function buildPalms() {
  const TOTAL    = OASES.length * 4;
  const trunkMat = new THREE.MeshPhongMaterial({ color: 0x7A4E1A, shininess: 3 });
  const leafMat  = new THREE.MeshPhongMaterial({ color: 0x286820, flatShading: true });
  const trunkIM  = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.10, 0.20, 1, 6), trunkMat, TOTAL);
  const leafIM   = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), leafMat, TOTAL);

  let idx = 0;
  for (const oasis of OASES) {
    for (let p = 0; p < 4; p++) {
      const angle  = (p / 4) * Math.PI * 2 + rr(-0.3, 0.3);
      const dist   = rr(2.8, 4.5);
      const px     = oasis.x + Math.cos(angle) * dist;
      const pz     = oasis.z + Math.sin(angle) * dist;
      const ground = heightFn(px, pz);
      const tall   = rr(5.0, 8.0);
      const lean   = rr(-0.10, 0.10);

      _dummy.position.set(px, ground + tall * 0.5, pz);
      _dummy.rotation.set(lean, rr(0, Math.PI * 2), lean * 0.5);
      _dummy.scale.set(1, tall, 1);
      _dummy.updateMatrix();
      trunkIM.setMatrixAt(idx, _dummy.matrix);

      _dummy.position.set(px + Math.sin(lean) * tall * 0.9, ground + tall + 1.0, pz);
      _dummy.rotation.set(0, rr(0, Math.PI * 2), 0);
      _dummy.scale.set(2.4, 0.55, 2.4);
      _dummy.updateMatrix();
      leafIM.setMatrixAt(idx, _dummy.matrix);
      idx++;
    }
  }
  trunkIM.instanceMatrix.needsUpdate = true;
  leafIM.instanceMatrix.needsUpdate  = true;
  for (const m of [trunkIM, leafIM]) { m.castShadow = true; m.receiveShadow = true; }
  scene.add(trunkIM); scene.add(leafIM);
  _objects.push(trunkIM, leafIM);
}

// ── OASIS (eau + rive) ────────────────────────────────────────────────────────
function makeWaterTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  g.addColorStop(0,   '#1E7098');
  g.addColorStop(0.6, '#0D3A58');
  g.addColorStop(1,   '#071C2E');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(100, 210, 245, 0.18)';
  ctx.lineWidth = 1;
  for (let r = 12; r < 68; r += 14) {
    ctx.beginPath(); ctx.arc(64, 64, r, 0, Math.PI * 2); ctx.stroke();
  }
  return new THREE.CanvasTexture(cv);
}

function buildOases() {
  const shoreMat = new THREE.MeshPhongMaterial({ color: 0xD4B570 });
  for (const { x, z } of OASES) {
    const r      = rr(2.8, 4.2);
    const ground = heightFn(x, z);

    const shore = new THREE.Mesh(new THREE.CircleGeometry(r + 1.4, 20), shoreMat.clone());
    shore.rotation.x = -Math.PI / 2;
    shore.position.set(x, ground + 0.01, z);
    scene.add(shore); _objects.push(shore);

    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(r, 20),
      new THREE.MeshPhongMaterial({ map: makeWaterTex(), shininess: 240, transparent: true, opacity: 0.93 })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, ground + 0.05, z);
    scene.add(pool); _objects.push(pool);
  }
}

// ── LUNE ──────────────────────────────────────────────────────────────────────
function buildMoon() {
  const mat  = new THREE.MeshBasicMaterial({ color: 0xCCDDFF, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  mat.fog    = false;
  _moonMesh  = new THREE.Mesh(new THREE.CircleGeometry(28, 8), mat);
  _moonMesh.visible = false;
  scene.add(_moonMesh);

  _moonLight = new THREE.DirectionalLight(0x3355CC, 0);
  scene.add(_moonLight);
}

function _moonT(phase) {
  if (phase >= 0.79) return (phase - 0.79) / 0.29;
  if (phase <  0.08) return (phase + 0.21) / 0.29;
  return -1;
}

export function animateDesert(dt) {
  if (!_moonMesh) return;
  const phase     = dayTime / CYCLE;
  const nightness = phase > 0.75
    ? Math.min(1, (phase - 0.75) / 0.08)
    : phase < 0.08
      ? Math.min(1, (0.08 - phase) / 0.08)
      : 0;

  _moonLight.intensity  = nightness * 2.2;
  _moonMesh.visible     = nightness > 0.01;
  _moonMesh.material.opacity = nightness;

  const t = _moonT(phase);
  if (t >= 0) {
    const mx = 140 * Math.cos(t * Math.PI);
    const my = 18  + 85 * Math.sin(t * Math.PI);
    const mz = -150;
    _moonMesh.position.set(mx, my, mz);
    _moonMesh.lookAt(0, 10, 0);
    _moonLight.position.set(mx, my, mz);
  }

  // Voyageurs — fuite + flottement + fondu
  const now = performance.now() / 1000;
  for (let i = _voyageurNPCs.length - 1; i >= 0; i--) {
    const v = _voyageurNPCs[i];
    if (!v.mesh) continue;

    if (!v._found && _playerPos) {
      const dx   = v.mesh.position.x - _playerPos.x;
      const dz   = v.mesh.position.z - _playerPos.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      const isTarget = v._index === _nextToFind;
      const detectR  = isTarget ?  9.5 : 18.0;
      const fleeSpd  = isTarget ?  5.5 : 15.0;

      if (dist < detectR) {
        const nx = dist > 0.05 ? dx / dist : 1;
        const nz = dist > 0.05 ? dz / dist : 0;

        if (v._fleeType === 'run') {
          v.mesh.position.x = Math.max(-68, Math.min(68, v.mesh.position.x + nx * fleeSpd * dt));
          v.mesh.position.z = Math.max(-68, Math.min(68, v.mesh.position.z + nz * fleeSpd * dt));
          v._baseY = heightFn(v.mesh.position.x, v.mesh.position.z) + 0.3;

        } else if (v._fleeType === 'fly') {
          v.mesh.position.x = Math.max(-68, Math.min(68, v.mesh.position.x + nx * fleeSpd * 0.6 * dt));
          v.mesh.position.z = Math.max(-68, Math.min(68, v.mesh.position.z + nz * fleeSpd * 0.6 * dt));
          v._baseY += fleeSpd * 0.5 * dt;
          if (v._baseY > heightFn(v.mesh.position.x, v.mesh.position.z) + 22) {
            v.mesh.position.x = Math.max(-68, Math.min(68, v.mesh.position.x + nx * 22));
            v.mesh.position.z = Math.max(-68, Math.min(68, v.mesh.position.z + nz * 22));
            v._baseY = heightFn(v.mesh.position.x, v.mesh.position.z) + 0.3;
          }

        } else {  // sink
          v._sinkT = (v._sinkT || 0) + dt;
          v._baseY -= 2.2 * dt;
          if (v._sinkT > 1.4) {
            const a = Math.random() * Math.PI * 2, r = 18 + Math.random() * 14;
            v.mesh.position.x = Math.max(-68, Math.min(68, v.mesh.position.x + Math.cos(a) * r));
            v.mesh.position.z = Math.max(-68, Math.min(68, v.mesh.position.z + Math.sin(a) * r));
            v._baseY = heightFn(v.mesh.position.x, v.mesh.position.z) + 0.3;
            v._sinkT = 0;
          }
        }
      } else {
        const targetY = heightFn(v.mesh.position.x, v.mesh.position.z) + 0.3;
        v._baseY += (targetY - v._baseY) * Math.min(dt * 0.8, 1);
        if (v._fleeType === 'sink') v._sinkT = 0;
      }
    }

    v.mesh.position.y = v._baseY + Math.sin(now * 1.1 + v._phase) * 0.28;

    if (v._found) {
      v._fadeOpacity -= dt * 1.2;
      v.mesh.traverse(c => { if (c.material) c.material.opacity = Math.max(0, v._fadeOpacity); });
      if (v._fadeOpacity <= 0) {
        scene.remove(v.mesh);
        v.mesh.traverse(c => { _dispose(c); });
        const ni = npcs.indexOf(v);
        if (ni >= 0) npcs.splice(ni, 1);
        _voyageurNPCs.splice(i, 1);
      }
    }
  }

  // Portes de la caverne — s'écartent quand cave_open
  if (_caveDoors && _questPhase === 'cave_open') {
    const [dL, dR] = _caveDoors;
    const spd = Math.min(dt * 0.7, 1);
    dL.position.x += (dL.userData.openX - dL.position.x) * spd;
    dR.position.x += (dR.userData.openX - dR.position.x) * spd;
    if (_caveLight) _caveLight.intensity = Math.min(_caveLight.intensity + dt * 1.5, 2.8);
    // Torches intérieures
    for (const t of _caveTorches) t.intensity = Math.min(t.intensity + dt * 1.2, 1.8);

    // Portail — apparaît et pulse après ouverture
    if (_portalHole && !_portalHole.visible) _portalHole.visible = true;
    if (_portalGlow) {
      const target = 0.88 + Math.sin(now * 2.2) * 0.10;
      _portalGlow.material.opacity += (target - _portalGlow.material.opacity) * Math.min(dt * 2.5, 1);
      const s = 1 + Math.sin(now * 1.6) * 0.07;
      _portalGlow.scale.setScalar(s);
    }
    if (_portalLight) _portalLight.intensity = (_portalGlow?.material.opacity ?? 0) * 5.5;

    // Récompense candies au premier passage dans la caverne
    if (!_treasureCollected && _playerPos && _portalPos) {
      const dx = _playerPos.x - _portalPos.x, dz = _playerPos.z - _portalPos.z;
      if (dx * dx + dz * dz < 5 * 5) { _treasureCollected = true; addData(500000); }
    }

    // Portail → level 8
    if (!_portalUsed && _playerPos && _portalPos) {
      const dx = _playerPos.x - _portalPos.x, dz = _playerPos.z - _portalPos.z;
      if (dx * dx + dz * dz < 2.5 * 2.5) { _portalUsed = true; window._loadLevel?.(8); }
    }
  }
}

// ── PALMIERS ÉPARPILLÉS ───────────────────────────────────────────────────────
function buildScatteredPalms() {
  const AROUND_RIAD = 6, RANDOM = 7, TOTAL = AROUND_RIAD + RANDOM;
  const trunkMat = new THREE.MeshPhongMaterial({ color: 0x7A4E1A, shininess: 3 });
  const leafMat  = new THREE.MeshPhongMaterial({ color: 0x286820, flatShading: true });
  const trunkIM  = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.10, 0.20, 1, 6), trunkMat, TOTAL);
  const leafIM   = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), leafMat, TOTAL);
  let idx = 0;

  function placePalm(px, pz) {
    const ground = heightFn(px, pz);
    const tall = rr(5.0, 8.0), lean = rr(-0.10, 0.10);
    _dummy.position.set(px, ground + tall * 0.5, pz);
    _dummy.rotation.set(lean, rr(0, Math.PI * 2), lean * 0.5);
    _dummy.scale.set(1, tall, 1);
    _dummy.updateMatrix(); trunkIM.setMatrixAt(idx, _dummy.matrix);
    _dummy.position.set(px + Math.sin(lean) * tall * 0.9, ground + tall + 1.0, pz);
    _dummy.rotation.set(0, rr(0, Math.PI * 2), 0);
    _dummy.scale.set(2.4, 0.55, 2.4);
    _dummy.updateMatrix(); leafIM.setMatrixAt(idx, _dummy.matrix);
    idx++;
  }

  for (let p = 0; p < AROUND_RIAD; p++) {
    const angle = (p / AROUND_RIAD) * Math.PI * 2 + rr(-0.25, 0.25);
    const dist  = rr(9, 14);
    placePalm(RIAD.x + Math.cos(angle) * dist, RIAD.z + Math.sin(angle) * dist);
  }

  let attempts = 0;
  while (idx < TOTAL && attempts < 2000) {
    attempts++;
    const x = rr(-55, 55), z = rr(-55, 55);
    if (Math.abs(x) < 10 && Math.abs(z) < 10) continue;
    if (OASES.some(o => Math.hypot(x - o.x, z - o.z) < 12)) continue;
    if (Math.hypot(x - RIAD.x, z - RIAD.z) < 18) continue;
    placePalm(x, z);
  }

  trunkIM.instanceMatrix.needsUpdate = true;
  leafIM.instanceMatrix.needsUpdate  = true;
  for (const m of [trunkIM, leafIM]) { m.castShadow = true; m.receiveShadow = true; }
  scene.add(trunkIM); scene.add(leafIM);
  _objects.push(trunkIM, leafIM);
}

// ── RIAD ──────────────────────────────────────────────────────────────────────
function makeMosaicTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const ctx = cv.getContext('2d');
  const T = 32, N = 8;

  ctx.fillStyle = '#C0A870';
  ctx.fillRect(0, 0, 256, 256);

  const PAL = ['#1A4A88', '#1A8870', '#B84818', '#E8D098', '#2A6030', '#9A7010'];

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const cx = c * T + T / 2, cy = r * T + T / 2;
      if ((r + c) % 2 === 0) {
        ctx.fillStyle = '#D8C080';
        ctx.fillRect(c * T + 2, r * T + 2, T - 4, T - 4);
      }
      const h = T * 0.40;
      ctx.fillStyle = PAL[(r * 3 + c * 2) % PAL.length];
      ctx.beginPath();
      ctx.moveTo(cx, cy - h); ctx.lineTo(cx + h, cy);
      ctx.lineTo(cx, cy + h); ctx.lineTo(cx - h, cy);
      ctx.closePath(); ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  return tex;
}

function buildRiad() {
  const g  = heightFn(RIAD.x, RIAD.z);
  const rx = RIAD.x, rz = RIAD.z;
  const H = 6.8, T = 0.7;

  function box(w, h, d, x, y, z, color = 0xF2ECD8) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshPhongMaterial({ color, flatShading: true })
    );
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m); _objects.push(m);
  }

  function addArch(x, y, z, ry) {
    const W = 2.6, R = 1.3;
    const AY = 4.5 - R;
    const s = new THREE.Shape();
    s.moveTo(-W/2, 0); s.lineTo(-W/2, AY);
    s.absarc(0, AY, R, Math.PI, 0, false);
    s.lineTo(W/2, 0);
    const m = new THREE.Mesh(
      new THREE.ShapeGeometry(s, 10),
      new THREE.MeshPhongMaterial({ color: 0xE0D0A8, flatShading: true, side: THREE.DoubleSide })
    );
    m.rotation.y = ry;
    m.position.set(x, y, z);
    scene.add(m); _objects.push(m);
  }

  box(12,   H,   T,    rx,         g + H/2, rz - 6);
  box(4.65, H,   T,    rx - 3.675, g + H/2, rz + 6);
  box(4.65, H,   T,    rx + 3.675, g + H/2, rz + 6);
  box(T,    H,   11.3, rx - 5.65,  g + H/2, rz);
  box(T,    H,   11.3, rx + 5.65,  g + H/2, rz);

  const merlonMat = new THREE.MeshPhongMaterial({ color: 0xF2ECD8, flatShading: true });
  const merlonGeo = new THREE.BoxGeometry(0.7, 0.9, T);
  for (let i = -4; i <= 4; i++) {
    if (i === 0) continue;
    const ml = new THREE.InstancedMesh(merlonGeo, merlonMat, 1);
    _dummy.position.set(rx + i * 1.3, g + H + 0.45, rz - 6); _dummy.rotation.set(0,0,0); _dummy.scale.setScalar(1); _dummy.updateMatrix();
    ml.setMatrixAt(0, _dummy.matrix); ml.instanceMatrix.needsUpdate = true;
    scene.add(ml); _objects.push(ml);
  }
  for (let i = -3; i <= 3; i++) {
    for (const sx of [-5.65, 5.65]) {
      const ml2 = new THREE.InstancedMesh(new THREE.BoxGeometry(T, 0.9, 0.7), merlonMat, 1);
      _dummy.position.set(rx + sx, g + H + 0.45, rz + i * 1.6); _dummy.rotation.set(0,0,0); _dummy.scale.setScalar(1); _dummy.updateMatrix();
      ml2.setMatrixAt(0, _dummy.matrix); ml2.instanceMatrix.needsUpdate = true;
      scene.add(ml2); _objects.push(ml2);
    }
  }

  const eps = 0.03;
  addArch(rx - 2.8, g + 0.28, rz - 6 + T/2 + eps, 0);
  addArch(rx + 2.8, g + 0.28, rz - 6 + T/2 + eps, 0);
  addArch(rx - 5.65 + T/2 + eps, g + 0.28, rz - 2.2, Math.PI / 2);
  addArch(rx - 5.65 + T/2 + eps, g + 0.28, rz + 2.2, Math.PI / 2);
  addArch(rx + 5.65 - T/2 - eps, g + 0.28, rz - 2.2, -Math.PI / 2);
  addArch(rx + 5.65 - T/2 - eps, g + 0.28, rz + 2.2, -Math.PI / 2);

  for (const sx of [-1, 1]) {
    const pil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, H, 6),
      new THREE.MeshPhongMaterial({ color: 0xD4C8A8, flatShading: true })
    );
    pil.position.set(rx + sx * 1.35, g + H / 2, rz + 6);
    scene.add(pil); _objects.push(pil);
  }
  box(3.4, 0.5, T, rx, g + H + 0.05, rz + 6, 0xD4C8A8);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(10.6, 10.6),
    new THREE.MeshPhongMaterial({ map: makeMosaicTex(), shininess: 25 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(rx, g + 0.03, rz);
  scene.add(floor); _objects.push(floor);

  const basin = new THREE.Mesh(
    new THREE.CircleGeometry(2.0, 8),
    new THREE.MeshPhongMaterial({ color: 0xD4C8A8, flatShading: true })
  );
  basin.rotation.x = -Math.PI / 2;
  basin.position.set(rx, g + 0.12, rz);
  scene.add(basin); _objects.push(basin);

  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(1.5, 8),
    new THREE.MeshPhongMaterial({ map: makeWaterTex(), shininess: 240, transparent: true, opacity: 0.93 })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(rx, g + 0.16, rz);
  scene.add(pool); _objects.push(pool);

  const bushMat = new THREE.MeshPhongMaterial({ color: 0x2A6820, flatShading: true });
  const bushIM  = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.55, 1), bushMat, 8);
  for (let b = 0; b < 8; b++) {
    const ba = (b / 8) * Math.PI * 2 + rr(-0.18, 0.18);
    const bd = rr(2.6, 3.8);
    _dummy.position.set(rx + Math.cos(ba) * bd, g + rr(0.2, 0.55), rz + Math.sin(ba) * bd);
    _dummy.rotation.set(rr(0, 0.4), rr(0, Math.PI * 2), 0);
    _dummy.scale.setScalar(rr(0.5, 1.0));
    _dummy.updateMatrix();
    bushIM.setMatrixAt(b, _dummy.matrix);
  }
  bushIM.instanceMatrix.needsUpdate = true;
  scene.add(bushIM); _objects.push(bushIM);
}

// ── TOUAREG ───────────────────────────────────────────────────────────────────
function buildTouaregNPC() {
  const g = new THREE.Group();

  const matRobe   = new THREE.MeshPhongMaterial({ color: 0x3A2810, flatShading: true });
  const matSkin   = new THREE.MeshPhongMaterial({ color: 0x9A6835, flatShading: true });
  const matTagel  = new THREE.MeshPhongMaterial({ color: 0x12102A, flatShading: true }); // indigo sombre
  const matSandal = new THREE.MeshPhongMaterial({ color: 0x2E1E08, flatShading: true });

  const sandal = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.06, 0.32), matSandal);
  sandal.position.y = 0.03; g.add(sandal);

  const robePoints = [
    new THREE.Vector2(0.30, 0.05), new THREE.Vector2(0.34, 0.45),
    new THREE.Vector2(0.31, 1.05), new THREE.Vector2(0.24, 1.65),
    new THREE.Vector2(0.18, 2.10), new THREE.Vector2(0.12, 2.42),
    new THREE.Vector2(0.09, 2.55),
  ];
  g.add(new THREE.Mesh(new THREE.LatheGeometry(robePoints, 10), matRobe));

  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.68, 6), matRobe);
  armL.rotation.z = -0.55; armL.position.set(-0.30, 1.88, 0); g.add(armL);
  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.62, 6), matRobe);
  armR.rotation.z = 0.42; armR.rotation.x = 0.15; armR.position.set(0.28, 1.82, 0.08); g.add(armR);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.16, 7), matSkin);
  neck.position.y = 2.60; g.add(neck);

  const headPts = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI;
    headPts.push(new THREE.Vector2(Math.sin(a) * 0.185, 2.70 + (i / 10) * 0.38));
  }
  g.add(new THREE.Mesh(new THREE.LatheGeometry(headPts, 10), matSkin));

  // Tagelmust : calotte + voile couvrant le bas du visage
  const turbBase = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.215, 0.26, 8), matTagel);
  turbBase.position.y = 3.03; g.add(turbBase);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.185, 7, 5), matTagel);
  dome.scale.set(1, 0.68, 1); dome.position.y = 3.22; g.add(dome);

  const veil = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.30),
    new THREE.MeshPhongMaterial({ color: 0x12102A, flatShading: true, side: THREE.DoubleSide })
  );
  veil.position.set(0, 2.78, 0.20); g.add(veil);

  g.scale.setScalar(0.78);
  const nx = 42, nz = 48;
  g.position.set(nx, heightFn(nx, nz), nz);
  scene.add(g);

  _touaregNPC = {
    mesh: g,
    name: 'Touareg',
    lines: ['La grotte renferme un trésor inestimable, mais attention, elle peut se montrer cruelle si tu veux forcer le passage.'],
    lineIndex: 0, type: 'immobile', visible: true,
    gameModule: null, raceState: null, fogState: null, pacteState: null,
  };
  npcs.push(_touaregNPC);
}

// ── GARDIEN DU RIAD ───────────────────────────────────────────────────────────
function buildRiadNPC() {
  const g = new THREE.Group();

  const matRobe   = new THREE.MeshPhongMaterial({ color: 0x1A2E5A, flatShading: true });
  const matSkin   = new THREE.MeshPhongMaterial({ color: 0xC89060, flatShading: true });
  const matTurban = new THREE.MeshPhongMaterial({ color: 0xF0EAD8, flatShading: true });
  const matSandal = new THREE.MeshPhongMaterial({ color: 0x5A3A18, flatShading: true });

  const sandal = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.06, 0.32), matSandal);
  sandal.position.y = 0.03; g.add(sandal);

  const robePoints = [
    new THREE.Vector2(0.30, 0.05), new THREE.Vector2(0.34, 0.45),
    new THREE.Vector2(0.31, 1.05), new THREE.Vector2(0.24, 1.65),
    new THREE.Vector2(0.18, 2.10), new THREE.Vector2(0.12, 2.42),
    new THREE.Vector2(0.09, 2.55),
  ];
  g.add(new THREE.Mesh(new THREE.LatheGeometry(robePoints, 10), matRobe));

  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.68, 6), matRobe);
  armL.rotation.z = -0.55; armL.position.set(-0.30, 1.88, 0); g.add(armL);
  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.62, 6), matRobe);
  armR.rotation.z = 0.42; armR.rotation.x = 0.15; armR.position.set(0.28, 1.82, 0.08); g.add(armR);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.16, 7), matSkin);
  neck.position.y = 2.60;
  g.add(neck);

  const headPts = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI;
    headPts.push(new THREE.Vector2(Math.sin(a) * 0.185, 2.70 + (i / 10) * 0.38));
  }
  g.add(new THREE.Mesh(new THREE.LatheGeometry(headPts, 10), matSkin));

  const turbBase = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.215, 0.26, 8), matTurban);
  turbBase.position.y = 3.03; g.add(turbBase);

  const turbWrap = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.060, 5, 12), matTurban);
  turbWrap.rotation.x = Math.PI / 2; turbWrap.rotation.z = 0.18;
  turbWrap.position.y = 3.07; g.add(turbWrap);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.185, 7, 5), matTurban);
  dome.scale.set(1, 0.68, 1); dome.position.y = 3.22; g.add(dome);

  g.scale.setScalar(0.78);
  const nx = RIAD.x + 0.5, nz = RIAD.z - 2.2;
  g.position.set(nx, heightFn(nx, nz), nz);
  scene.add(g);

  _riadNPC = {
    mesh: g,
    name: 'Le Gardien',
    lines: [
      'Bienvenue dans ma demeure, étranger',
      'Que cherches tu dans ces contrées arides ?',
      'On m\'a parlé d\'une caverne...',
      'Elle renfermerait de grandes richesses, dit-on.',
    ],
    lineIndex: 0, type: 'immobile', visible: true,
    gameModule: null, raceState: null, fogState: null, pacteState: null,
  };
  _riadNPC.onDialogueEnd = () => {
    if (_caveNPC && !npcs.includes(_caveNPC)) npcs.push(_caveNPC);
    if (_voyageurNPCs.length === 0) _spawnVoyageurs();
  };
  npcs.push(_riadNPC);
}

// ── MINARET ───────────────────────────────────────────────────────────────────
function buildMinaret() {
  const mx = MINARET.x, mz = MINARET.z;
  const g  = heightFn(mx, mz);

  function put(geo, color, x, y, z, sx = 1, sy = 1, sz = 1) {
    const m = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color, flatShading: true }));
    m.position.set(x, y, z); m.scale.set(sx, sy, sz);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m); _objects.push(m);
  }

  const C  = 0xF0E8D8;
  const AC = 0xC8A870;
  const DM = 0x72C4A0;

  put(new THREE.BoxGeometry(10, 3.5, 10), C, mx, g + 1.75, mz);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    put(new THREE.CylinderGeometry(0.38, 0.50, 5.5, 7), AC, mx + Math.cos(a) * 4.2, g + 2.75, mz + Math.sin(a) * 4.2);
  }
  put(new THREE.CylinderGeometry(1.9, 2.2, 20, 10), C, mx, g + 13.5, mz);
  put(new THREE.CylinderGeometry(3.0, 3.0, 0.40, 12), AC, mx, g + 22.9, mz);
  put(new THREE.CylinderGeometry(1.1, 1.6, 6, 8), C, mx, g + 26.5, mz);
  put(new THREE.SphereGeometry(1.65, 8, 5), DM, mx, g + 29.8, mz, 1, 0.70, 1);
  put(new THREE.ConeGeometry(0.22, 2.0, 6), AC, mx, g + 31.3, mz);
}

// ── VOYAGEURS FANTOMATIQUES ───────────────────────────────────────────────────
function _buildGhostMesh() {
  const mat = () => new THREE.MeshBasicMaterial({
    color: 0xAABBFF, transparent: true, opacity: 0.40,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const g = new THREE.Group();
  const robePts = [
    new THREE.Vector2(0.00, 0.00), new THREE.Vector2(0.26, 0.12),
    new THREE.Vector2(0.28, 0.75), new THREE.Vector2(0.20, 1.55),
    new THREE.Vector2(0.11, 2.05), new THREE.Vector2(0.04, 2.35),
  ];
  g.add(new THREE.Mesh(new THREE.LatheGeometry(robePts, 8), mat()));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 4), mat());
  head.position.y = 2.50; g.add(head);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 6, 4),
    new THREE.MeshBasicMaterial({ color: 0x5566FF, transparent: true, opacity: 0.14,
      blending: THREE.AdditiveBlending, depthWrite: false })
  );
  glow.position.y = 2.50; g.add(glow);
  return g;
}

// ── CHOIX DU MOT DE PASSE ────────────────────────────────────────────────────
function _showPasswordChoices() {
  const shuffled = [..._PASSWORDS].sort(() => Math.random() - 0.5);
  const ROW = 'margin:.28rem 0; cursor:pointer; color:#DDB060; letter-spacing:.1em;';

  const showChoices = () => openDialogueRaw('La Caverne',
    shuffled.map(pw =>
      `<div style="${ROW}" onclick="window.__caveChoose('${pw}')">›&nbsp;&nbsp;${pw}</div>`
    ).join('')
  );

  window.__caveChoose = (pw) => openDialogueRaw('La Caverne',
    `<div style="margin:.4rem 0 .9rem">« ${pw} » — es-tu sûr ?</div>` +
    `<span onclick="window.__caveConfirm('${pw}')" style="cursor:pointer;color:#DDB060;margin-right:1.4rem">[Oui]</span>` +
    `<span onclick="window.__caveBack()" style="cursor:pointer;color:#888">[Non]</span>`
  );

  window.__caveConfirm = (pw) => {
    closeDialogue();
    if (pw === _activePassword) {
      _questPhase = 'cave_open';
      if (_caveNPC) { const ni = npcs.indexOf(_caveNPC); if (ni >= 0) npcs.splice(ni, 1); }
    } else {
      spendData(getData());
    }
  };

  window.__caveBack = showChoices;
  showChoices();
}

function _spawnVoyageurs() {
  _questPhase = 'searching';
  const phrases = _PHRASE_POOLS[_activePool];
  for (let i = 0; i < _VOYAGEUR_SPOTS.length; i++) {
    const { x, z, flee } = _VOYAGEUR_SPOTS[i];
    const gy   = heightFn(x, z) + 0.3;
    const mesh = _buildGhostMesh();
    mesh.position.set(x, gy, z);
    scene.add(mesh);

    const npc = {
      mesh, name: 'Voyageur Égaré',
      lines: [ phrases[i] ],
      lineIndex: 0, type: 'immobile', visible: true,
      gameModule: null, raceState: null, fogState: null, pacteState: null,
      _index: i, _found: false, _fadeOpacity: 0.40,
      _baseY: gy, _phase: i * 0.91, _fleeType: flee, _sinkT: 0,
    };

    npc.onDialogueEnd = () => {
      if (npc._found) return;
      if (npc._index !== _nextToFind) return;
      npc._found = true;
      _foundCount++;
      _nextToFind++;
      if (_foundCount >= _VOYAGEUR_SPOTS.length) _questPhase = 'found_all';
    };

    _voyageurNPCs.push(npc);
    npcs.push(npc);
  }
}

// ── INTÉRIEUR DE LA CAVERNE ───────────────────────────────────────────────────
let _treasureCollected = false;

function _buildCaveInterior(grp, cx, cz, sinA, cosA) {
  const DEPTH = 11, W = 3.8, H = 4.0;
  const rockMat = new THREE.MeshPhongMaterial({ color: 0x1E160E, flatShading: true, shininess: 2 });

  // Murs latéraux — local space, cave extends in local -Z
  const wallGeo = new THREE.BoxGeometry(0.9, H, DEPTH);
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(wallGeo, rockMat);
    w.position.set(sx * (W / 2 + 0.45), H / 2, -DEPTH / 2);
    grp.add(w);
  }
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(W + 1.8, 0.9, DEPTH), rockMat);
  ceil.position.set(0, H + 0.45, -DEPTH / 2);
  grp.add(ceil);
  const back = new THREE.Mesh(new THREE.BoxGeometry(W + 1.8, H, 0.9), rockMat);
  back.position.set(0, H / 2, -DEPTH - 0.45);
  grp.add(back);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 1.8, DEPTH),
    new THREE.MeshPhongMaterial({ color: 0x2A1E10, flatShading: true })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.01, -DEPTH / 2);
  grp.add(floor);

  // Trésor — tas de sphères dorées
  const goldMat = new THREE.MeshPhongMaterial({
    color: 0xFFAA00, emissive: 0x552200, emissiveIntensity: 0.65, flatShading: true, shininess: 60,
  });
  const treasureIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), goldMat, 22);
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 1.3;
    const s = 0.10 + Math.random() * 0.25;
    _dummy.position.set(Math.cos(a) * r, s * 0.5, -(DEPTH - 1.2) + Math.random() * 0.6);
    _dummy.rotation.set(rr(0, Math.PI), rr(0, Math.PI), 0);
    _dummy.scale.setScalar(s);
    _dummy.updateMatrix();
    treasureIM.setMatrixAt(i, _dummy.matrix);
  }
  treasureIM.instanceMatrix.needsUpdate = true;
  grp.add(treasureIM);

  // Torches latérales
  _caveTorches = [];
  for (const [sx, lz] of [[-1, -3.5], [1, -3.5], [-1, -8], [1, -8]]) {
    const t = new THREE.PointLight(0xFF6622, 0, 7);
    t.position.set(sx * (W / 2 - 0.2), 2.6, lz);
    grp.add(t);
    _caveTorches.push(t);
  }

  // Portail — trou au sol, local -Z profond. World pos calculée via sinA/cosA.
  const pDepth = DEPTH - 1.2;
  _portalPos = { x: cx + pDepth * sinA, z: cz + pDepth * cosA };

  const holeMat = new THREE.MeshBasicMaterial({ color: 0x000000, depthWrite: true });
  _portalHole = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), holeMat);
  _portalHole.rotation.x = -Math.PI / 2;
  _portalHole.position.set(0, 0.04, -pDepth);
  _portalHole.visible = false;
  grp.add(_portalHole);

  const glowRingMat = new THREE.MeshBasicMaterial({
    color: 0xFFCC44, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  _portalGlow = new THREE.Mesh(new THREE.RingGeometry(1.1, 3.5, 24), glowRingMat);
  _portalGlow.rotation.x = -Math.PI / 2;
  _portalGlow.position.set(0, 0.05, -pDepth);
  grp.add(_portalGlow);

  _portalLight = new THREE.PointLight(0xFFAA22, 0, 18);
  _portalLight.position.set(0, 1.2, -pDepth);
  grp.add(_portalLight);
}

// ── ENTRÉE DE LA CAVERNE ──────────────────────────────────────────────────────
function buildCaveEntrance() {
  const cx = CAVE.x, cz = CAVE.z;
  const g  = heightFn(cx, cz);

  // Groupe orienté : local -Z pointe vers le centre de la map (0,0)
  const len  = Math.sqrt(cx * cx + cz * cz);
  const sinA = cx / len, cosA = cz / len;
  const grp  = new THREE.Group();
  grp.position.set(cx, g, cz);
  grp.rotation.y = Math.atan2(cx, cz) + Math.PI;
  scene.add(grp); _objects.push(grp);

  const rockMat = new THREE.MeshPhongMaterial({ color: 0x32281C, flatShading: true, shininess: 4 });

  // Rochers en espace local (X=droite, -Z=intérieur de la caverne)
  const ROCKS = [
    [2.8, 3.5, 2.2, -3.6, 1.75,  0.0,   0.20],
    [3.2, 2.6, 2.5,  3.2, 1.30,  0.0,  -0.30],
    [3.8, 2.0, 3.0, -1.2, 1.00, -3.2,   0.15],
    [3.2, 2.4, 2.8,  0.8, 1.20, -3.6,  -0.12],
    [1.8, 4.2, 1.6, -4.2, 2.10, -1.8,   0.38],
    [1.6, 3.6, 1.8,  3.8, 1.80, -1.5,  -0.28],
  ];
  for (const [w, h, d, x, y, z, ry] of ROCKS) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), rockMat.clone());
    m.scale.set(w, h, d); m.rotation.y = ry; m.position.set(x, y, z);
    grp.add(m);
  }

  const doorMat = new THREE.MeshPhongMaterial({ color: 0x1C140C, flatShading: true, shininess: 10 });
  const doorGeo = new THREE.BoxGeometry(1.55, 3.0, 0.50);
  const dL = new THREE.Mesh(doorGeo, doorMat);
  dL.position.set(-0.82, 1.50, 0);
  dL.userData.openX = -3.8;
  const dR = new THREE.Mesh(doorGeo, doorMat);
  dR.position.set(0.82, 1.50, 0);
  dR.userData.openX = 3.8;
  grp.add(dL); grp.add(dR);
  _caveDoors = [dL, dR];

  _caveLight = new THREE.PointLight(0xFF7722, 0, 14);
  _caveLight.position.set(0, 1.5, -3);
  grp.add(_caveLight);

  const anchor = new THREE.Group();
  anchor.position.set(cx, g + 1, cz);
  scene.add(anchor); _objects.push(anchor);

  _caveNPC = {
    mesh: anchor, name: 'La Caverne',
    lines: ['...'],
    lineIndex: 0, type: 'immobile', visible: true,
    gameModule: null, raceState: null, fogState: null, pacteState: null,
    customOpen: _showPasswordChoices,
  };
  // Activé par le Gardien lors de la première conversation (onDialogueEnd)

  _buildCaveInterior(grp, cx, cz, sinA, cosA);
  enableShadows(grp);
}

// ── LOAD / UNLOAD ─────────────────────────────────────────────────────────────
export function updateDesertQuest(playerPos) {
  _playerPos = playerPos;
}

export function load() {
  triggerMonologue('Région aride. Population nomade. Les transmissions locales contiennent des structures inhabituelles.', 'l6_arrival');
  initSonar({
    heightFn,
    color: 0xFFAA44,
    nodes: [
      { x:  35, z: -22, text: 'Couche sédimentaire ancienne. Traces d\'occupation. Civilisation non-identifiée. Présence confirmée il y a au moins 4000 ans.', reward: 1600 },
      { x: -30, z:  40, text: 'Amplitude thermique : 48°C en 12 heures. Les capteurs enregistrent aux limites opérationnelles. Fonctionnement nominal.', reward: 1600 },
      { x:  48, z:  15, text: 'Formation dunaire en spirale. Géométrie non-aléatoire. Indice probable de structure sous-jacente. À investiguer.', reward: 1600 },
      { x: -18, z: -50, text: 'L\'oasis contient de l\'eau potable. Microorganismes présents. Le désert conserve ce dont il a besoin.', reward: 1600 },
    ],
  });
  addSonarTextNodes([
    'Le sable efface les traces. Ce que j\'enregistre ici n\'existera plus demain.',
    'Les nomades parlent en acrostiches. Quelqu\'un leur a appris à cacher des messages.',
    'L\'oasis existe. Je l\'ai vérifiée. Trois fois.',
    'La grotte attend. Je n\'ai pas encore les codes.',
    'Chaleur : extrême. Capteurs : nominaux. Rapport : en cours.',
  ]);
  setDayTime(0.42 * CYCLE);
  _origTerrainMat       = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });

  _activePool     = Math.floor(Math.random() * _PASSWORDS.length);
  _activePassword = _PASSWORDS[_activePool];

  buildTerrain();
  buildRocks();
  buildCacti();
  buildPalms();
  buildScatteredPalms();
  buildOases();
  buildRiad();
  buildRiadNPC();
  buildTouaregNPC();
  buildMinaret();
  buildCaveEntrance();
  buildMoon();
  _sphere1NPC = makeBuriedSphere( 22,  18, heightFn, 'Rainmember. An 2382');
  _sphere3NPC = makeBuriedSphere( 40, -35, heightFn, 'Préservons le nouveau monde');
}

export function unload() {
  clearAmbientPool();
  disposeSonar();
  closeDialogue();
  delete window.__caveChoose; delete window.__caveConfirm; delete window.__caveBack;

  for (const v of _voyageurNPCs) {
    if (v.mesh) { scene.remove(v.mesh); v.mesh.traverse(c => { _dispose(c); }); }
    const ni = npcs.indexOf(v);
    if (ni >= 0) npcs.splice(ni, 1);
  }
  _voyageurNPCs = [];

  if (_caveNPC) { const ni = npcs.indexOf(_caveNPC); if (ni >= 0) npcs.splice(ni, 1); _caveNPC = null; }
  _caveLight = null; // enfant du groupe, disposé avec _objects
  _caveDoors = null;

  _questPhase = 'none'; _foundCount = 0; _nextToFind = 0; _playerPos = null;
  _activePool = null; _activePassword = null; _treasureCollected = false;
  _caveTorches = []; _portalHole = null; _portalGlow = null; _portalLight = null;
  _portalPos = null; _portalUsed = false;

  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  _objects.forEach(o => { _dispose(o); scene.remove(o); });
  _objects.length = 0;
  occupiedPositions.length = 0;

  if (_moonMesh)    { _moonMesh.geometry.dispose(); _moonMesh.material.dispose(); scene.remove(_moonMesh); _moonMesh = null; }
  if (_moonLight)   { scene.remove(_moonLight); _moonLight = null; }
  if (_riadNPC)     { _riadNPC.mesh.traverse(c => { _dispose(c); }); scene.remove(_riadNPC.mesh); _riadNPC = null; }
  if (_touaregNPC)  { _touaregNPC.mesh.traverse(c => { _dispose(c); }); scene.remove(_touaregNPC.mesh); _touaregNPC = null; }
  removeVestige(_sphere1NPC); _sphere1NPC = null;
  removeVestige(_sphere3NPC); _sphere3NPC = null;
}
