// Butin du mode de tir (ECONOMIE.md, phase 4) : chaque mission lâche son matériau pour le
// mécano. Les ennemis en lâchent parfois, les boss beaucoup ; il flotte comme les cœurs et les
// fioles, et on l'abat pour le ramasser. Crédité tout de suite : gardé même en cas de défaite.
// Modèles : les icônes de l'inventaire en 3D, dans l'orange de la famille (board du mécano).
// Pluie infinie (mission 7) lâche des spores à la place (stock du jardin, spores.js) : chaque type
// d'ennemi a sa liste (missions.js, spores), tirée selon les poids du jardin ; le Cœur en lâche de
// rares à légendaires. Ce sont les seules sources d'Éden de la mission (board de la station).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { scene } from '../../world.js';
import { burst } from '../railshooter/shots.js';
import { addMaterial } from '../../inventory.js';
import { SPORE_TYPES, grantSpore } from '../spores.js';
import { INVENTORY } from '../../dialogues.js';
import { G, rr } from './state.js';

// Les Totems (mission 3) n'ont pas de matériau, et les futures missions n'en auront pas forcément
// (29/10) : une mission absente de cette table ne lâche rien.
export const MISSION_LOOT = { 1: 'ferraille', 2: 'pixel', 4: 'circuit', 5: 'ivoire', 6: 'nacre', 7: 'spores' };
const SPORE_P     = 0.15;                  // chance qu'un technicien lâche une spore de sa liste
const BOSS_SPORES = [6, 7, 8, 9, 10, 11];  // rares, très rares, légendaires
const LOOT_P    = 0.1;   // chance qu'un ennemi abattu en lâche un (0,2 jusqu'au 29/10, « on redescend un peu »)
const BOSS_LOOT = [3, 6]; // ce que lâche un boss, au hasard entre les deux, éparpillé autour de lui
const LOOT_N    = 24;    // pool d'instances
const LOOT_LIFE = 14;
const SCALE     = 1.25;
const COL = 0xC8701A, COL_L = 0xF0A14E;

// Pièces du modèle : [géométrie, clair ?]. Fusionnées par couleur : deux appels de dessin.
function _parts(kind) {
  const out = [], put = (geo, light, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    out.push([geo.applyMatrix4(m), light]);
  };
  const limb = (a, b, r, light) => {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), len = d.length();
    const geo = new THREE.CapsuleGeometry(r, Math.max(0.01, len - r * 2), 4, 8);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    out.push([geo.applyMatrix4(new THREE.Matrix4().compose(A.addScaledVector(d, 0.5), q, new THREE.Vector3(1, 1, 1))), light]);
  };
  if (kind === 'ferraille') {
    const s = new THREE.Shape();
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 0.45, Math.sin(a) * 0.45); }
    s.closePath();
    const hole = new THREE.Path(); hole.absarc(0, 0, 0.18, 0, Math.PI * 2, true); s.holes.push(hole);
    put(new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 }).center(), false);
  }
  if (kind === 'pixel') [[-1, 1, false], [1, 1, true], [-1, -1, true], [1, -1, false]].forEach(([x, y, l]) => put(new RoundedBoxGeometry(0.36, 0.36, 0.36, 2, 0.04), l, x * 0.2, y * 0.2));
  if (kind === 'circuit') {
    put(new RoundedBoxGeometry(0.6, 0.6, 0.14, 2, 0.04), false);
    put(new RoundedBoxGeometry(0.26, 0.26, 0.05, 1, 0.02), true, 0, 0, 0.08);
    for (const s of [-1, 1]) for (const k of [-1, 1]) {
      put(new RoundedBoxGeometry(0.06, 0.2, 0.05, 1, 0.02), false, k * 0.15, s * 0.38);
      put(new RoundedBoxGeometry(0.2, 0.06, 0.05, 1, 0.02), false, s * 0.38, k * 0.15);
    }
  }
  if (kind === 'ivoire') {
    put(new THREE.SphereGeometry(0.3, 20, 14), false, 0, 0.12, 0, 0, 0, 0, 1.25, 0.85, 0.9);
    for (const s of [-1, 1]) limb([s * 0.17, 0.05, 0], [s * 0.21, -0.42, 0], 0.11, false);
    put(new THREE.SphereGeometry(0.06, 10, 8), true, -0.16, 0.26, 0.22);
  }
  if (kind === 'nacre') {
    const s = new THREE.Shape(); s.moveTo(0, -0.38); s.lineTo(-0.42, 0.1); s.quadraticCurveTo(0, 0.55, 0.42, 0.1); s.closePath();
    put(new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3 }), false, 0, 0, -0.05);
    // Stries des deux côtés de la coquille.
    for (const z of [0.1, -0.1]) for (const a of [-0.62, 0, 0.62]) limb([0, -0.3, z], [Math.sin(a) * 0.38, -0.3 + Math.cos(a) * 0.62, z], 0.02, true);
  }
  return out;
}

let _mat = null, _meshes = [], _free = [], _loot = [], _picked = 0, _spores = {};
const _d = new THREE.Object3D();

// mission : id de MISSIONS. Sans matériau pour cette mission, rien n'est construit.
export function initLoot(mission) {
  disposeLoot();
  _mat = MISSION_LOOT[mission] ?? null;
  _picked = 0; _spores = {};
  if (!_mat) return;
  _free = Array.from({ length: LOOT_N }, (_, i) => LOOT_N - 1 - i);
  if (_mat === 'spores') {
    // Une perle de la couleur de la spore, par instance.
    const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.36, 1), new THREE.MeshBasicMaterial(), LOOT_N);
    im.frustumCulled = false;
    _d.position.set(0, -1000, 0); _d.updateMatrix();
    for (let i = 0; i < LOOT_N; i++) { im.setMatrixAt(i, _d.matrix); im.setColorAt(i, new THREE.Color(0xFFFFFF)); }
    scene.add(im);
    _meshes.push(im);
    return;
  }
  const parts = _parts(_mat);
  for (const light of [false, true]) {
    const geos = parts.filter(p => p[1] === light).map(p => { const g = p[0].index ? p[0].toNonIndexed() : p[0]; g.deleteAttribute('uv'); return g; });
    if (!geos.length) continue;
    const c = light ? COL_L : COL;
    const im = new THREE.InstancedMesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.35 }), LOOT_N);
    im.frustumCulled = false;
    im.count = LOOT_N;
    _d.position.set(0, -1000, 0); _d.updateMatrix();
    for (let i = 0; i < LOOT_N; i++) im.setMatrixAt(i, _d.matrix);
    scene.add(im);
    _meshes.push(im);
  }
}

// spore : id de SPORE_TYPES (mission à spores), sinon le matériau de la mission.
function _spawn(pos, spore = null) {
  if (!_free.length) return;
  const x = pos.x + rr(-1.2, 1.2), z = pos.z + rr(-1.2, 1.2);
  const col = spore != null ? SPORE_TYPES[spore].color : COL_L;
  const it = { kind: 'item', col, hull: 1, value: 5, alive: true, slot: _free.pop(), life: LOOT_LIFE,
    pos: new THREE.Vector3(x, Math.max(G.H(x, z), G.waterY) + 1.4, z), baseY: 0 };
  it.baseY = it.pos.y;
  const css = '#' + col.toString(16).padStart(6, '0');
  if (spore != null) {
    _meshes[0].setColorAt(it.slot, new THREE.Color(col)); _meshes[0].instanceColor.needsUpdate = true;
    it.onKill = () => {
      const n = G.lootMul ?? 1;   // Filet de pêche
      for (let k = 0; k < n; k++) grantSpore(spore);
      _picked += n; _spores[spore] = (_spores[spore] ?? 0) + n; G.lootPicked?.(SPORE_TYPES[spore].name, css);
    };
  } else it.onKill = () => { const n = G.lootMul ?? 1; addMaterial(_mat, n); _picked += n; G.lootPicked?.(INVENTORY.materials[_mat].name, '#F0A14E'); };
  _loot.push(it);
}

// Tirage selon les poids du jardin, parmi ids.
function _pickSpore(ids) {
  let r = Math.random() * ids.reduce((s, id) => s + SPORE_TYPES[id].weight, 0);
  for (const id of ids) if ((r -= SPORE_TYPES[id].weight) <= 0) return id;
  return ids[0];
}

// Un ennemi tombe : parfois du butin. Un boss : de 3 à 6 pièces. spores : ce que cet ennemi peut
// lâcher (mission à spores) ; sans liste, il ne lâche rien.
export function dropLoot(pos, boss = false, spores = null) {
  if (!_mat) return;
  const n = boss ? BOSS_LOOT[0] + Math.floor(Math.random() * (BOSS_LOOT[1] - BOSS_LOOT[0] + 1)) : 0;
  if (_mat === 'spores') {
    if (boss) for (let i = 0; i < n; i++) _spawn(pos, _pickSpore(BOSS_SPORES));
    else if (spores?.length && Math.random() < SPORE_P) _spawn(pos, _pickSpore(spores));
    return;
  }
  if (boss) for (let i = 0; i < n; i++) _spawn(pos);
  else if (Math.random() < LOOT_P) _spawn(pos);
}

export function lootTargets(out) { for (const it of _loot) out.push(it); }
export function lootPicked() { return _picked; }
// Ligne du bilan : « +3 ferrailles », ou les spores une à une (« Braise ×2 · Éden »).
export function lootSummary() {
  if (_mat !== 'spores') return `+${_picked} ${INVENTORY.materials[_mat].name}`;
  return Object.entries(_spores).sort((a, b) => a[0] - b[0]).map(([id, n]) => `${SPORE_TYPES[id].name}${n > 1 ? ` ×${n}` : ''}`).join(' · ');
}

// magnet : l'objet Aimant attire aussi le butin, comme les ravitaillements.
export function updateLoot(dt, t, player, magnet) {
  for (let i = _loot.length - 1; i >= 0; i--) {
    const it = _loot[i];
    it.life -= dt;
    if (!it.alive || it.life <= 0) {
      if (it.alive) { it.alive = false; burst(it.pos, it.col, 8, 5); }
      _d.position.set(0, -1000, 0); _d.scale.setScalar(1); _d.updateMatrix();
      for (const im of _meshes) im.setMatrixAt(it.slot, _d.matrix);
      _free.push(it.slot); _loot.splice(i, 1);
      continue;
    }
    if (magnet && player) {
      const d = Math.hypot(player.x - it.pos.x, player.z - it.pos.z);
      if (d < 1.2) { it.alive = false; it.onKill(); continue; }
      if (d < 14) { const k = Math.min(1, dt * 3); it.pos.x += (player.x - it.pos.x) * k; it.pos.z += (player.z - it.pos.z) * k; it.baseY += (player.y + 1 - it.baseY) * k; }
    }
    it.pos.y = it.baseY + Math.sin(t * 2 + it.slot) * 0.25;
    // Clignote les 3 dernières secondes, comme les ravitaillements.
    const show = it.life > 3 || Math.floor(it.life * 6) % 2 === 0;
    _d.position.copy(it.pos); if (!show) _d.position.y -= 1000;
    _d.rotation.set(0, t * 2 + it.slot, 0); _d.scale.setScalar(SCALE); _d.updateMatrix();
    for (const im of _meshes) im.setMatrixAt(it.slot, _d.matrix);
  }
  for (const im of _meshes) im.instanceMatrix.needsUpdate = true;
}

export function disposeLoot() {
  for (const im of _meshes) { scene.remove(im); im.geometry.dispose(); im.material.dispose(); }
  _meshes = []; _loot = []; _free = [];
}
