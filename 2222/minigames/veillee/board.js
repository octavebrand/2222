import * as THREE from 'three';
import { scene } from '../../world.js';
import { vertexPos, SPOKE_COUNT, TOWER_RINGS, GATE_RING } from './routes.js';

// Rayon d'interaction, du même ordre que TALK_DIST (npc.js) : sert autant à la
// pose qu'à l'amélioration, pour que les deux gestes aient la même portée.
export const NODE_REACH = 3.2;

const MARKER_OCCUPIED = 0x335566; // état « occupé » neutre, indépendant de la zone

const GATE_IDLE  = 0.22; // présente mais discrète tant que la porte dort
const GATE_LIT   = 0.90; // pic du clignotement d'annonce
const GATE_PULSE = 6.0;  // vitesse du clignotement (rad/s)

// Teinte des nœuds libres et des portes — mutable : une zone de l'Observatoire
// (cf defs.js/ZONES) la change entre deux parties, cf setBoardColor ci-dessous.
let _freeColor = 0x55CCEE;
let _gateColor = 0x66E0FF;

let _nodes = []; // [{ x, z, occupied, marker }] — sur les trois anneaux de pose
let _gates = []; // [{ spoke, x, z, mesh, mat, announcing }] — un par rayon
let _hub   = { x: 0, z: 0 };
let _pulse = 0;

export function buildBoard(cx, cz) {
  _hub = { x: cx, z: cz };

  TOWER_RINGS.forEach(ring => {
    for (let spoke = 0; spoke < SPOKE_COUNT; spoke++) {
      const { x, z } = vertexPos(_hub, spoke, ring);
      const marker = new THREE.Mesh(
        new THREE.RingGeometry(0.7, 0.95, 24),
        new THREE.MeshBasicMaterial({ color: _freeColor, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
      );
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(x, 0.02, z);
      marker.visible = false; // seulement en mode Veillée
      scene.add(marker);
      _nodes.push({ x, z, occupied: false, marker });
    }
  });

  // Portes : un faisceau vertical planté au pied de chaque stèle. Il dort en
  // permanence et pulse quelques secondes avant que sa porte lâche un ennemi —
  // l'annonce est toujours loyale, on a le temps de courir se placer.
  for (let spoke = 0; spoke < SPOKE_COUNT; spoke++) {
    const { x, z } = vertexPos(_hub, spoke, GATE_RING);
    const mat  = new THREE.MeshBasicMaterial({ color: _gateColor, transparent: true, opacity: GATE_IDLE });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 7, 6), mat);
    mesh.position.set(x, 3.5, z);
    mesh.visible = false;
    scene.add(mesh);
    _gates.push({ spoke, x, z, mesh, mat, announcing: false });
  }
}

// Appliqué par index.js/enterVeillee selon la zone du rang joué. Les nœuds déjà
// occupés gardent leur teinte « occupé » — seuls les libres et les portes,
// dont la couleur EST l'identité de la zone, sont retintés.
export function setBoardColor(seamHex, gateHex = seamHex) {
  _freeColor = seamHex;
  _gateColor = gateHex;
  _nodes.forEach(n => { if (!n.occupied) n.marker.material.color.setHex(seamHex); });
  _gates.forEach(g => g.mat.color.setHex(gateHex));
}

// ── PV DE LA BASE ────────────────────────────────────────────────────────────
// Un anneau de segments autour du socle de l'antenne : un segment par PV. On
// voit la santé de la base de partout sur la plaza, sans lire la barre de
// statut. Un segment perdu s'éteint (rouge sombre) ; à un tiers de vie, ce
// qui reste bat comme une alarme ; un impact fait blanchir tout l'anneau.
// UN SEUL InstancedMesh (un arc réutilisé, tourné de i × arc) : un Mesh par
// segment coûtait 15 appels de rendu pour un simple indicateur. La teinte est
// portée par la couleur d'instance — d'où « éteint » = sombre, pas transparent.
const BASE_RING_R  = [4.45, 4.95];
let _baseRing  = null; // { mesh, max }
let _baseHP    = 0;
let _baseFlash = 0;
let _baseClock = 0;
let _baseDirty = true;
const _bm = new THREE.Matrix4(), _bq = new THREE.Quaternion(), _bp = new THREE.Vector3(), _bs = new THREE.Vector3(1, 1, 1);
const _bc = new THREE.Color();
const _AXIS_Y = new THREE.Vector3(0, 1, 0);

export function buildBaseRing(max) {
  disposeBaseRing();
  const gap = 0.16, arc = (Math.PI * 2) / max;
  const geo = new THREE.RingGeometry(BASE_RING_R[0], BASE_RING_R[1], 6, 1, gap / 2, arc - gap);
  geo.rotateX(-Math.PI / 2); // à plat ; tourner autour de Y déplace l'arc le long de l'anneau
  const mat  = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false;
  for (let i = 0; i < max; i++) {
    _bq.setFromAxisAngle(_AXIS_Y, i * arc);
    _bp.set(_hub.x, 0.035, _hub.z);
    _bm.compose(_bp, _bq, _bs);
    mesh.setMatrixAt(i, _bm);
  }
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh);
  _baseRing = { mesh, max };
  _baseHP = max; _baseFlash = 0; _baseDirty = true;
}

export function setBaseHP(hp) { if (hp !== _baseHP) { _baseHP = hp; _baseDirty = true; } }
export function flashBase()   { _baseFlash = 0.35; }

export function updateBaseRing(dt) {
  if (!_baseRing) return;
  _baseClock += dt;
  const flashing = _baseFlash > 0;
  _baseFlash = Math.max(0, _baseFlash - dt);
  const low = _baseHP / _baseRing.max <= 0.34;
  // On ne réécrit les couleurs que quand quelque chose bouge : santé qui change,
  // flash en cours, ou pulsation d'alarme. Le reste du temps, zéro travail.
  if (!(_baseDirty || flashing || low)) return;
  const pulse = 0.55 + 0.45 * Math.sin(_baseClock * 7);
  for (let i = 0; i < _baseRing.max; i++) {
    if (i >= _baseHP)      _bc.setHex(0x4A1E22);
    else if (flashing)     _bc.setHex(0xFFFFFF);
    else if (low)          _bc.setHex(0xFF6B5A).multiplyScalar(0.4 + 0.6 * pulse);
    else                   _bc.setHex(_freeColor);
    _baseRing.mesh.setColorAt(i, _bc);
  }
  _baseRing.mesh.instanceColor.needsUpdate = true;
  _baseDirty = flashing; // le dernier passage après le flash remet la couleur normale
}

export function setBaseRingVisible(v) { if (_baseRing) _baseRing.mesh.visible = v; }

export function disposeBaseRing() {
  if (!_baseRing) return;
  scene.remove(_baseRing.mesh);
  _baseRing.mesh.geometry.dispose();
  _baseRing.mesh.material.dispose();
  _baseRing.mesh.dispose();
  _baseRing = null;
}

export function disposeBoard() {
  disposeBaseRing();
  _nodes.forEach(n => {
    scene.remove(n.marker);
    n.marker.geometry.dispose();
    n.marker.material.dispose();
  });
  _nodes.length = 0;
  _gates.forEach(g => {
    scene.remove(g.mesh);
    g.mesh.geometry.dispose();
    g.mat.dispose();
  });
  _gates.length = 0;
}

export function getHub()   { return _hub; }
export function getNodes() { return _nodes; }

export function setBoardVisible(v) {
  _nodes.forEach(n => { n.marker.visible = v; });
  _gates.forEach(g => { g.mesh.visible = v; });
  if (!v) clearGateAnnounces();
}

// Purement visuel : appelée à CHAQUE frame tant que le préavis court (cf
// index.js/update), qui appelle clearGateAnnounces() juste avant à chaque
// frame aussi — un « if (!g.announcing) » ici serait donc toujours vrai et ne
// filtrerait rien. Le son, lui, se décide côté index.js par entrée de
// calendrier (une seule fois par apparition), pas ici par porte.
export function announceGate(spoke) {
  const g = _gates.find(g => g.spoke === spoke);
  if (g) g.announcing = true;
}

// Pour le son d'annonce (déclenché une fois par index.js, pas ici) : il lui
// faut une position, la porte ne l'expose sinon nulle part.
export function getGatePos(spoke) {
  const g = _gates.find(g => g.spoke === spoke);
  return g ? { x: g.x, z: g.z } : null;
}

export function clearGateAnnounces() {
  _gates.forEach(g => { g.announcing = false; g.mat.opacity = GATE_IDLE; });
}

export function updateGates(dt) {
  _pulse += dt * GATE_PULSE;
  const lit = GATE_IDLE + (GATE_LIT - GATE_IDLE) * (0.5 + 0.5 * Math.sin(_pulse));
  _gates.forEach(g => { g.mat.opacity = g.announcing ? lit : GATE_IDLE; });
}

export function freeNodeNear(pos) {
  for (const node of _nodes) {
    if (node.occupied) continue;
    const dx = pos.x - node.x, dz = pos.z - node.z;
    if (dx * dx + dz * dz < NODE_REACH * NODE_REACH) return node;
  }
  return null;
}

export function occupyNode(node) {
  node.occupied = true;
  node.marker.material.opacity = 0.18;
  node.marker.material.color.setHex(MARKER_OCCUPIED);
}

// Fin de partie : les tourelles disparaissent, donc tous les nœuds redeviennent libres.
export function releaseNodes() {
  _nodes.forEach(n => {
    n.occupied = false;
    n.marker.material.opacity = 0.55;
    n.marker.material.color.setHex(_freeColor);
  });
}
