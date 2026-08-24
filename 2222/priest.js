import * as THREE from 'three';
import { scene, rr, isFreeSpot, occupiedPositions } from './world.js';
import { npcs } from './npc.js';

const LINES = [
  'Tu as vu mes jardins ?',
  'On avait dit qu\'on reviendrait.',
  'Le jardin était encore vert quand on est partis.',
  'J\'attendais que quelqu\'un ferme la porte derrière nous.',
  'Ils ont voulu repartir. Je suis resté. Je ne me souviens plus pourquoi.',
  'Ce n\'était pas une décision. C\'est arrivé comme ça arrive toujours.',
  'Laisse-les. Ils ont besoin de temps.',
  'La lumière ici ne ressemble à rien de ce qu\'on avait gardé.',
];

const _usedLines    = new Set();
const _spawnedLevels = new Set();

function _nextLine() {
  const available = LINES.reduce((acc, l, i) => { if (!_usedLines.has(i)) acc.push({ l, i }); return acc; }, []);
  if (!available.length) return null;
  const pick = available[Math.floor(Math.random() * available.length)];
  _usedLines.add(pick.i);
  return pick.l;
}

// Fragments : [x, y, z, largeur, hauteur] — silhouette humanoïde approximative
const _FRAGMENTS = [
  // tête
  [0,     2.55,  0,    0.42, 0.42],
  [0.04,  2.50,  0.06, 0.34, 0.34],
  // cou
  [0,     2.18,  0,    0.18, 0.22],
  // torse
  [0,     1.78,  0,    0.82, 0.68],
  [0.08,  1.62,  0.04, 0.66, 0.48],
  [-0.05, 1.92, -0.04, 0.58, 0.38],
  [0.02,  1.72,  0.07, 0.50, 0.30],
  // bras gauche
  [-0.58, 1.62,  0,    0.24, 0.62],
  [-0.63, 1.30,  0,    0.16, 0.40],
  // bras droit
  [ 0.58, 1.58,  0,    0.24, 0.62],
  [ 0.62, 1.28,  0,    0.16, 0.40],
  // jambes
  [-0.20, 0.72,  0,    0.22, 0.82],
  [ 0.20, 0.68,  0,    0.22, 0.82],
  [-0.18, 0.22,  0,    0.18, 0.44],
  [ 0.20, 0.20,  0,    0.18, 0.44],
];

function _buildMesh() {
  const g    = new THREE.Group();
  const mats = [];

  for (const [bx, by, bz, bw, bh] of _FRAGMENTS) {
    const op  = 0.12 + Math.random() * 0.42;
    const mat = new THREE.MeshBasicMaterial({
      color: 0xDDEEFF,
      transparent: true,
      opacity: op,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    mats.push(mat);

    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), mat);
    mesh.position.set(
      bx + (Math.random() - 0.5) * 0.10,
      by + (Math.random() - 0.5) * 0.10,
      bz + (Math.random() - 0.5) * 0.10,
    );
    mesh.rotation.set(
      (Math.random() - 0.5) * 0.55,
      Math.random() * Math.PI * 2,
      (Math.random() - 0.5) * 0.45,
    );
    g.add(mesh);
  }

  const glow = new THREE.PointLight(0xAABBDD, 0.35, 6);
  glow.position.y = 1.5;
  g.add(glow);

  return { g, mats, glow };
}

function _startFade(npc, mats, glow) {
  const dir = Math.random() * Math.PI * 2;
  const spd = 0.012;

  function tick() {
    mats.forEach(m => { m.opacity -= 0.006; });
    glow.intensity = Math.max(0, glow.intensity - 0.008);
    npc.mesh.position.x += Math.sin(dir) * spd;
    npc.mesh.position.z += Math.cos(dir) * spd;
    npc.mesh.position.y += 0.004;

    if (mats[0].opacity > 0) {
      requestAnimationFrame(tick);
    } else {
      npc.visible = false;
      scene.remove(npc.mesh);
      npc.mesh.traverse(c => {
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
      });
      const i = npcs.indexOf(npc);
      if (i >= 0) npcs.splice(i, 1);
    }
  }
  requestAnimationFrame(tick);
}

// Légère lévitation permanente
function _startBob(mesh) {
  let phase = Math.random() * Math.PI * 2;
  const baseY = mesh.position.y;
  let alive = true;

  function tick() {
    if (!alive) return;
    phase += 0.018;
    mesh.position.y = baseY + Math.sin(phase) * 0.12;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  return () => { alive = false; };
}

// ── API publique ──────────────────────────────────────────────────────────────

export function spawnPriest(levelIndex, heightFn, cx = 0, cz = 0, range = 30) {
  if (_spawnedLevels.has(levelIndex)) return null;
  const line = _nextLine();
  if (!line) return null;

  _spawnedLevels.add(levelIndex);

  let x, z;
  let tries = 0;
  do {
    x = cx + rr(-range, range);
    z = cz + rr(-range, range);
    tries++;
  } while (!isFreeSpot(x, z, 6) && tries < 40);
  occupiedPositions.push({ x, z });

  const { g, mats, glow } = _buildMesh();
  g.position.set(x, heightFn(x, z), z);
  scene.add(g);

  let stopBob = _startBob(g);

  const npc = {
    mesh: g,
    name: 'Le Prêtre',
    lines: [line],
    lineIndex: 0,
    type: 'immobile',
    visible: true,
    gameModule: null, raceState: null, fogState: null, pacteState: null,
  };

  npc.onDialogueEnd = () => {
    stopBob();
    _startFade(npc, mats, glow);
  };

  npcs.push(npc);
  return npc;
}

export function removePriest(npc) {
  if (!npc) return;
  npc.visible = false;
  scene.remove(npc.mesh);
  npc.mesh.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) c.material.dispose();
  });
  const i = npcs.indexOf(npc);
  if (i >= 0) npcs.splice(i, 1);
}
