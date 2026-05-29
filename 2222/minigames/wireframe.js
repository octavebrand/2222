// Mini-jeu : Wireframe — le monde passe en mode filaire, collecter des nœuds lumineux éparpillés dans le niveau.
import * as THREE from 'three';
import { scene, rr }    from '../world.js';
import { activeHeightFn } from '../levelManager.js';
import { setWireframe }   from '../world.js';
import { addTokens, showFlash } from '../idle.js';

const NODE_COUNT   = 10;
const CATCH_RADIUS = 2.2;
const REWARD       = 80000;
const FOG_RESTORE  = 0x223355;

let _nodes     = [];
let _active    = false;
let _collected = 0;

function _makeNodeMesh() {
  const g = new THREE.Group();

  const coreMat = new THREE.MeshPhongMaterial({
    color: 0x44FFFF, emissive: 0x44FFFF, emissiveIntensity: 2.5, flatShading: true,
  });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), coreMat);
  g.add(core);

  // 6 arêtes ±X ±Y ±Z — vertices pairs (origine, bout)
  const L = 0.9;
  const pts = new Float32Array([
    0,0,0,  L,0,0,   0,0,0, -L,0,0,
    0,0,0,  0,L,0,   0,0,0,  0,-L,0,
    0,0,0,  0,0,L,   0,0,0,  0,0,-L,
  ]);
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x44FFFF, transparent: true, opacity: 0.85 });
  g.add(new THREE.LineSegments(edgeGeo, edgeMat));

  return { group: g, core, coreMat, edgeGeo, edgeMat };
}

export function load() {
  for (const n of _nodes) _disposeNode(n);
  _nodes     = [];
  _collected = 0;
  _active    = true;
  setWireframe(true);

  for (let i = 0; i < NODE_COUNT; i++) {
    const x    = rr(-60, 60);
    const z    = rr(-60, 60);
    const y    = activeHeightFn(x, z) + 1.8;
    const node = _makeNodeMesh();
    node.group.position.set(x, y, z);
    node.baseY = y;
    node.phase = Math.random() * Math.PI * 2;
    scene.add(node.group);
    _nodes.push(node);
  }
}

export function update(dt, playerPos) {
  if (!_active) return;
  const now = performance.now() / 1000;

  for (let i = _nodes.length - 1; i >= 0; i--) {
    const n = _nodes[i];

    n.group.rotation.y += dt * 0.6;
    n.group.position.y  = n.baseY + Math.sin(now * 1.1 + n.phase) * 0.22;

    // Longueur des arêtes qui pulse
    const L   = (0.85 + Math.sin(now * 2.2 + n.phase) * 0.22) * 0.9;
    const pos = n.edgeGeo.attributes.position;
    pos.setXYZ(1,  L,  0,  0); pos.setXYZ(3, -L,  0,  0);
    pos.setXYZ(5,  0,  L,  0); pos.setXYZ(7,  0, -L,  0);
    pos.setXYZ(9,  0,  0,  L); pos.setXYZ(11, 0,  0, -L);
    pos.needsUpdate = true;

    const dx = playerPos.x - n.group.position.x;
    const dz = playerPos.z - n.group.position.z;
    if (Math.sqrt(dx * dx + dz * dz) < CATCH_RADIUS) _collect(i);
  }
}

function _collect(i) {
  const n = _nodes[i];
  _disposeNode(n);
  _nodes.splice(i, 1);
  _collected++;
  showFlash(`nœud ${_collected} / ${NODE_COUNT} ✦`, true);

  if (_collected >= NODE_COUNT) {
    _active = false;
    setWireframe(false, FOG_RESTORE);
    addTokens(REWARD);
    showFlash(`reconstruction complète !  +${REWARD}`, true);
  }
}

function _disposeNode(n) {
  scene.remove(n.group);
  n.core.geometry.dispose();
  n.coreMat.dispose();
  n.edgeGeo.dispose();
  n.edgeMat.dispose();
}

export function stop() {
  if (_active) setWireframe(false, FOG_RESTORE);
  _active = false;
  for (const n of _nodes) _disposeNode(n);
  _nodes = [];
}
