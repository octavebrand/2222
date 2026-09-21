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

let _nodes = []; // [{ x, z, occupied, marker }] — sur les deux anneaux de pose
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

export function disposeBoard() {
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
