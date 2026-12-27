// Banc d'essai (23/12) : une planète plate, atteinte depuis la constellation (en dev seulement, worldMap.js), où le
// mode de tir démarre tout de suite, vu de haut (missions.js : mission 8). Sert à régler la visée sur un bestiaire
// simple avant d'y toucher ailleurs. Rien à récolter, aucun décor qui gêne la lecture : un disque, une grille,
// six portes au sol par où entrent les droïdes. Bilan refermé : Entrée relance, M pour partir ; lancé depuis le
// plateau télé (première borne, en dev), on y retourne.
import * as THREE from 'three';
import { scene, renderer, terrainMesh_ } from '../world.js';
import { sun, ambLight, hemiLight, sunDisc, sunHalo, clouds, skyMat, starsMat } from '../sky.js';
import { playTone } from '../audio/sfx.js';
import { makeWorldHint } from '../worldHint.js';
import { startIslandShooter, isIslandShooterActive, disposeIslandShooter, takePendingMission } from '../minigames/islandShooter/index.js';
import { returnToPlateau } from './plateau.js';
import { ISLAND_SHOOTER as T } from '../dialogues.js';

const R = 34, GATE_N = 6, MISSION = 8;
export const bound       = R - 1.5;
export const boundShape  = 'circle';
export const spawnFacing = 0;
export const atmosphere  = { fogColor: 0x120A26, fogNear: 70, fogFar: 170 };
export function heightFn() { return 0; }
export function swapTrees() {}

const CYAN = 0x33F0FF, PINK = 0xFF4FA0;
let _decor = [], _gates = [], _origTerrainMat = null, _hint = null, _wait = 0, _fromPlateau = false;
const glow = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
function add(o) { scene.add(o); _decor.push(o); return o; }

function _floor() {
  const f = add(new THREE.Mesh(new THREE.CircleGeometry(R + 1, 72), new THREE.MeshLambertMaterial({ color: 0x1E1838 })));
  f.rotation.x = -Math.PI / 2;
  const pts = [];
  for (let v = -R; v <= R; v += 4) {
    const h = Math.sqrt(Math.max(0, R * R - v * v));
    pts.push(v, 0.02, -h, v, 0.02, h, -h, 0.02, v, h, 0.02, v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: CYAN, transparent: true, opacity: 0.22 })));
  const edge = add(new THREE.Mesh(new THREE.RingGeometry(R - 0.15, R + 0.15, 128), glow(PINK)));
  edge.rotation.x = -Math.PI / 2; edge.position.y = 0.03;
}

// Une porte = un anneau au sol qui s'allume quand une escouade en sort.
function _buildGates() {
  for (let k = 0; k < GATE_N; k++) {
    const a = (k + 0.5) / GATE_N * Math.PI * 2, x = Math.sin(a) * (R - 3), z = Math.cos(a) * (R - 3);
    const ring = add(new THREE.Mesh(new THREE.RingGeometry(1.5, 1.9, 40), glow(PINK, { transparent: true, opacity: 0.4 })));
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.04, z);
    _gates.push({ k, a, x, z, ring, openT: 0, open() { this.openT = 1.5; playTone(240, { dur: 0.3, vol: 0.06, type: 'triangle', to: 480 }); } });
  }
}

function _start() {
  _hint?.hide();
  startIslandShooter({ heightFn, waterY: -50, mission: MISSION, away: true, bound: bound - 1, gates: _gates, topDown: true, topDist: 32,
    // Lancé depuis la borne du plateau : on y retourne au bilan. Depuis la planète (dev) : Entrée relance.
    onClose: () => {
      if (_fromPlateau) { returnToPlateau(); return; }
      _wait = 0.6; _hint ??= makeWorldHint(); _hint.setText(T.test.restart); _hint.show();
    } });
}

function _onKey(e) {
  if (e.code === 'Enter' && !e.repeat && _wait <= 0 && !isIslandShooterActive()) _start();
}

export function load() {
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });
  // Exclu du cycle jour/nuit (main.js), comme l'arène.
  sun.color.setHex(0xFFF6EE); sun.intensity = 2.4; sun.position.set(10, 40, 6);
  ambLight.color.setHex(0x54487A); ambLight.intensity = 1.4;
  hemiLight.color.setHex(0x9080FF); hemiLight.groundColor.setHex(0x201830); hemiLight.intensity = 1.1;
  skyMat.uniforms.topColor.value.setHex(0x07040F);
  skyMat.uniforms.midColor.value.setHex(0x120A26);
  skyMat.uniforms.botColor.value.setHex(0x24164A);
  starsMat.opacity = 0.8;
  sunDisc.visible = false; sunHalo.visible = false;
  clouds.forEach(c => { c.visible = false; });
  renderer.setClearColor(0x120A26, 1);
  _floor(); _buildGates();
  _fromPlateau = takePendingMission() === MISSION;
  _wait = -1;   // -1 : la partie part à la première image, une fois le niveau chargé
  window.addEventListener('keydown', _onKey);
}

export function unload() {
  disposeIslandShooter();
  window.removeEventListener('keydown', _onKey);
  _hint?.dispose(); _hint = null;
  for (const o of _decor) {
    o.geometry?.dispose(); o.material?.dispose();
    scene.remove(o);
  }
  _decor = []; _gates = [];
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  sunDisc.visible = true; sunHalo.visible = true;
  clouds.forEach(c => { c.visible = true; });
}

// main.js, chaque image sur la planète.
export function updateTestbed(dt) {
  for (const g of _gates) {
    g.openT = Math.max(0, g.openT - dt);
    g.ring.material.opacity = 0.4 + 0.6 * Math.min(1, g.openT * 2);
  }
  if (_wait === -1) { _wait = 0; _start(); return; }
  if (_wait > 0) _wait -= dt;
}
