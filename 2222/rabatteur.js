// Le rabatteur (PLATEAU.md) : un droïde du public du plateau télé venu faire de la réclame, pancarte levée.
// À l'océan, près de l'arrivée (déplacé de la forêt le 27/12 : le premier niveau en montrait trop d'un coup).
// Il appelle tant qu'on ne lui a pas parlé ; la première fois, le plateau s'annonce au voyage (bulle « touche M »).
import * as THREE from 'three';
import { scene, enableShadows } from './world.js';
import { npcs, openDialogue } from './npc.js';
import { buildDroid } from './levels/plateau.js';
import { makeWorldHint } from './worldHint.js';
import { getVisitedLevels, isSonarCollected, markSonarCollected } from './idle.js';
import { isCinematicPlaying } from './cinematics/index.js';
import { announceTravel } from './worldMap.js';
import { currentLevel, isLevelLoading } from './levelManager.js';
import { save } from './saveManager.js';
import { LV } from './levelIds.js';
import { RABATTEUR } from './dialogues.js';

const KEY = 'rabatteur';
let _b = null; // { d, g, npc, hint, t, H }
const _hintPos = new THREE.Vector3();

function _signTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 300;
  const x = c.getContext('2d'), [big, small] = RABATTEUR.sign;
  x.fillStyle = '#FFD23F'; x.fillRect(0, 0, 512, 300);
  x.strokeStyle = '#FF4F8B'; x.lineWidth = 18; x.strokeRect(14, 14, 484, 272);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#FF4F8B'; x.font = '76px Bungee, "Arial Black", sans-serif'; x.fillText(big, 256, 128, 450);
  x.fillStyle = '#2B2F3A'; x.font = '30px Bungee, "Arial Black", sans-serif'; x.fillText(small, 256, 214, 450);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// Le niveau choisit la place (isFreeSpot, occupiedPositions) ; tourné vers (lookX, lookZ).
export function placeBarker(H, x, z, lookX = 0, lookZ = 0) {
  disposeBarker();
  const d = buildDroid(0xFF4F8B, 0xFFD23F), g = d.g;
  g.position.set(x, H(x, z), z);
  g.rotation.y = Math.atan2(lookX - x, lookZ - z);
  // Pancarte au bout du bras droit levé ; montée dans le repère du bras, retournée pour être droite.
  d.armR.rotation.x = -Math.PI + 0.2;
  const sign = new THREE.Group(); sign.position.set(0, -0.48, 0); sign.rotation.x = Math.PI - 0.2; d.armR.add(sign);
  const wood = new THREE.MeshLambertMaterial({ color: 0xA8794A });
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 6), wood); stick.position.y = 0.65; sign.add(stick);
  const card = new THREE.MeshLambertMaterial({ color: 0xC9A574 }), face = new THREE.MeshBasicMaterial({ map: _signTex() });
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.88, 0.05), [card, card, card, card, face, card]);
  board.position.set(0, 1.7, 0.05); sign.add(board);
  scene.add(g);
  enableShadows(g);

  const npc = { mesh: g, name: RABATTEUR.name, who: 'rabatteur', lines: RABATTEUR.lines, lineIndex: 0, type: 'static', visible: true, hitR: 0.5 };
  npc.customOpen = () => {
    const lines = getVisitedLevels().includes(LV.PLATEAU) ? RABATTEUR.after : RABATTEUR.lines;
    if (npc.lines !== lines) { npc.lines = lines; npc.lineIndex = 0; }
    openDialogue(npc);
    if (!isSonarCollected(KEY)) { markSonarCollected(KEY); announceTravel(LV.PLATEAU); save(currentLevel); }
  };
  npcs.push(npc);
  const hint = makeWorldHint(() => _hintPos.set(g.position.x, g.position.y + 3.6, g.position.z));
  hint.setText(RABATTEUR.call);
  _b = { d, g, npc, hint, t: 0, H };
  return g;
}

// main.js, chaque image.
export function updateBarker(dt, p) {
  if (!_b) return;
  const { d, g } = _b;
  _b.t += dt;
  const dx = p.x - g.position.x, dz = p.z - g.position.z, dist = Math.hypot(dx, dz);
  const calling = !isSonarCollected(KEY) && dist < 18;
  if (calling && !isCinematicPlaying() && !isLevelLoading() && !document.getElementById('dialogue')?.classList.contains('visible')) _b.hint.show();
  else _b.hint.hide();
  if (dist < 16) {
    let df = Math.atan2(dx, dz) - g.rotation.y;
    while (df >  Math.PI) df -= Math.PI * 2;
    while (df < -Math.PI) df += Math.PI * 2;
    g.rotation.y += df * Math.min(1, dt * 2.5);
  }
  // Il appelle : il sautille et fait de grands signes. Sinon, il agite sa pancarte tranquillement.
  const k = calling ? 1 : 0.35;
  g.position.y = _b.H(g.position.x, g.position.z) + Math.abs(Math.sin(_b.t * 5)) * 0.08 * k;
  d.armR.rotation.z = Math.sin(_b.t * 3) * 0.22 * k;
  d.armL.rotation.z = calling ? 2.4 + Math.sin(_b.t * 9) * 0.35 : 0.15;
  d.head.rotation.z = Math.sin(_b.t * 2.2) * 0.08;
}

export function disposeBarker() {
  if (!_b) return;
  _b.hint.dispose();
  _b.g.traverse(c => {
    if (!c.isMesh) return;
    c.geometry.dispose();
    [].concat(c.material).forEach(m => { m.map?.dispose(); m.dispose(); });
  });
  scene.remove(_b.g);
  _b = null;
}
