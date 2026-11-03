// La station météo de Madère (mission 7 du mode de tir, Pluie infinie, 30/10) : l'intérieur de la
// tour, étage par étage, comme le donjon salle par salle. On y entre par la porte au pied de la tour
// (mountains.js) et on ressort devant elle au bilan. Pas d'accès par portail.
//
// Un seul étage existe à la fois, rond, centré sur l'origine. Deux vagues par étage (missions.js :
// la vague i se joue à l'étage floor(i / 2), le Cœur au sommet) ; l'étage vidé, le monte-charge
// s'allume : on monte sur la plateforme, fondu au noir, étage suivant. Chaque étage a la couleur de
// l'élément qu'il présente (board de la station : chaufferie, chambre froide, humidificateurs,
// salle des bobines, sommet). Les techniciens entrent par quatre trappes de maintenance du mur.
// Glace au sol : hazards.js (surfaceAt), lue par la sonde (setSurfaceFn) et par les ennemis.
import * as THREE from 'three';
import { scene, renderer, terrainMesh_ } from '../world.js';
import { sun, ambLight, hemiLight, sunDisc, sunHalo, clouds, skyMat, starsMat } from '../sky.js';
import { addBoxCollider, clearColliders } from '../collision.js';
import { getPlayer, setSurfaceFn, snapCamera } from '../player.js';
import { playTone, playNoise } from '../audio/sfx.js';
import { burst, setBoltWalls } from '../minigames/railshooter/shots.js';
import { startIslandShooter, isIslandShooterActive, takePendingMission, disposeIslandShooter } from '../minigames/islandShooter/index.js';
import { surfaceAt } from '../minigames/islandShooter/hazards.js';
import { G } from '../minigames/islandShooter/state.js';
import { ISLAND_SHOOTER as T } from '../dialogues.js';
import { returnToStation } from './mountains.js';
import { LV } from '../levelIds.js';

const MISSION = 7;
const R = 27, WALL_H = 7;
const LIFT = { x: 0, z: 19 }, LIFT_R = 2.6, LIFT_HOLD = 0.5;
// Couleur de l'étage : celle de l'élément qu'il présente. floor : teinte des plaques ; acc : liserés et lumière.
const FLOORS = [
  { id: 'chaufferie',      floor: '#3B2C26', acc: 0xFF6A2A, sun: 0xFFD2B0, props: 'boilers' },
  { id: 'froide',          floor: '#24323E', acc: 0x8FE3FF, sun: 0xD8F2FF, props: 'crates' },
  { id: 'humidificateurs', floor: '#2E2A3C', acc: 0xC9C2E0, sun: 0xE6E0F4, props: 'tanks' },
  { id: 'bobines',         floor: '#302C1E', acc: 0xFFE14A, sun: 0xFFF2C8, props: 'coils' },
  { id: 'sommet',          floor: '#262A36', acc: 0xFF4D7A, sun: 0xE2E6FF, props: 'core' },
];
const floorOf = wave => Math.min(FLOORS.length - 1, Math.floor(wave / 2));

export const bound      = R - 1.2;
export const boundShape = 'circle';
export const spawnPoint = { x: LIFT.x, z: LIFT.z };
export const spawnFacing = 0;
export const atmosphere = { fogColor: 0x0C1018, fogNear: 50, fogFar: 140 };
export function swapTrees() {}
export function heightFn() { return 0; }

let _floor = null, _floorI = 0, _started = false, _liftOn = false, _liftT = 0, _moving = false, _t = 0;
let _fade = null, _light = null, _origTerrainMat = null, _liftSaid = false;
const _gates = [];
const _v = new THREE.Vector3();

// ── TEXTURES ─────────────────────────────────────────────────────────────────
function _tex(w, h, draw, repeat = null) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const _hex = n => '#' + n.toString(16).padStart(6, '0');
// Plaques rivetées, usées, un anneau peint à la couleur de l'étage autour du centre.
function _floorTex(F) {
  return _tex(1024, 1024, (x, W) => {
    x.fillStyle = F.floor; x.fillRect(0, 0, W, W);
    const n = 16, s = W / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      x.fillStyle = `rgba(255,255,255,${(0.02 + ((i * 7 + j * 13) % 5) * 0.012).toFixed(3)})`; x.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(i * s, j * s, s, 2); x.fillRect(i * s, j * s, 2, s);
      x.fillStyle = 'rgba(255,255,255,.18)';
      for (const [a, b] of [[6, 6], [s - 8, 6], [6, s - 8], [s - 8, s - 8]]) x.fillRect(i * s + a, j * s + b, 3, 3);
      if ((i * 31 + j * 17) % 9 === 0) { x.fillStyle = 'rgba(154,85,48,.35)'; x.beginPath(); x.arc(i * s + s * 0.6, j * s + s * 0.4, s * 0.22, 0, 6.3); x.fill(); }
    }
    x.strokeStyle = _hex(F.acc); x.globalAlpha = 0.55; x.lineWidth = 10;
    x.beginPath(); x.arc(W / 2, W / 2, W * 0.2, 0, 6.3); x.stroke();
    x.setLineDash([28, 22]); x.lineWidth = 6; x.beginPath(); x.arc(W / 2, W / 2, W * 0.44, 0, 6.3); x.stroke();
    x.globalAlpha = 1; x.setLineDash([]);
  });
}
function _wallTex(F) {
  return _tex(512, 128, (x, W, H) => {
    x.fillStyle = '#3A4250'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 8; i++) {
      x.fillStyle = i % 2 ? '#424B5A' : '#3C4452'; x.fillRect(i * 64 + 2, 4, 60, H - 8);
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(i * 64, 0, 2, H);
      x.fillStyle = 'rgba(154,85,48,.3)'; x.fillRect(i * 64 + 10 + (i * 13) % 30, H - 30, 14, 26);
    }
    x.fillStyle = _hex(F.acc); x.globalAlpha = 0.8; x.fillRect(0, 18, W, 3); x.globalAlpha = 1;
  }, [10, 1]);
}
// Plateforme du monte-charge : bandes jaunes et noires, chevrons vers le centre.
function _liftTex() {
  return _tex(256, 256, (x, W) => {
    x.fillStyle = '#2A2E38'; x.beginPath(); x.arc(W / 2, W / 2, W / 2, 0, 6.3); x.fill();
    for (let k = 0; k < 24; k++) {
      x.fillStyle = k % 2 ? '#F0BE2C' : '#1A1C22';
      x.beginPath(); x.moveTo(W / 2, W / 2); x.arc(W / 2, W / 2, W / 2, k / 24 * 6.283, (k + 1) / 24 * 6.283); x.fill();
    }
    x.fillStyle = '#323846'; x.beginPath(); x.arc(W / 2, W / 2, W * 0.4, 0, 6.3); x.fill();
    x.strokeStyle = '#F0BE2C'; x.lineWidth = 8;
    for (const dy of [-30, 0, 30]) { x.beginPath(); x.moveTo(W / 2 - 34, W / 2 + dy + 16); x.lineTo(W / 2, W / 2 + dy - 14); x.lineTo(W / 2 + 34, W / 2 + dy + 16); x.stroke(); }
  });
}

// ── UN ÉTAGE ─────────────────────────────────────────────────────────────────
// solids : blocs (colliders, tirs ennemis) ; ticks : animations ; lift : la plateforme et sa lueur.
function buildFloor(i) {
  const F = FLOORS[i], g = new THREE.Group(), solids = [], ticks = [];
  const lam = c => new THREE.MeshLambertMaterial({ color: c });
  const glow = (c, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: o >= 1 });
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  const solid = (x, z, hw, hd, h) => solids.push({ x, z, hw, hd, h });

  add(new THREE.CircleGeometry(R + 1, 64), new THREE.MeshLambertMaterial({ map: _floorTex(F) })).rotation.x = -Math.PI / 2;
  const wall = add(new THREE.CylinderGeometry(R + 0.4, R + 0.4, WALL_H, 64, 1, true), new THREE.MeshLambertMaterial({ map: _wallTex(F), side: THREE.BackSide }), 0, WALL_H / 2, 0);
  wall.renderOrder = 0;
  // Tuyaux qui font le tour du mur et liseré lumineux en haut.
  for (const [y, r] of [[1.1, 0.2], [1.6, 0.14], [4.6, 0.24]]) add(new THREE.TorusGeometry(R - 0.1, r, 6, 96), lam(0x5B6575), 0, y, 0).rotation.x = Math.PI / 2;
  add(new THREE.TorusGeometry(R - 0.05, 0.08, 6, 96), glow(F.acc), 0, WALL_H - 0.4, 0).rotation.x = Math.PI / 2;
  // Trappes de maintenance : entrée des techniciens, en diagonale (le monte-charge est au sud).
  const gates = [];
  for (const a of [Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4, -Math.PI / 4]) {
    const x = Math.sin(a) * (R - 0.1), z = Math.cos(a) * (R - 0.1);
    const hatch = add(new THREE.BoxGeometry(4, 3.4, 0.4), lam(0x1A1E26), x, 1.7, z); hatch.rotation.y = a;
    const frame = add(new THREE.BoxGeometry(4.6, 3.9, 0.3), glow(F.acc, 0.5), x * 1.003, 1.85, z * 1.003); frame.rotation.y = a;
    const ix = Math.sin(a) * (R - 3), iz = Math.cos(a) * (R - 3);
    gates.push({ x: ix, z: iz, open: () => {
      burst(_v.set(ix, 1.4, iz), F.acc, 26, 9);
      playNoise(420, { dur: 0.35, vol: 0.1, to: 1400, q: 0.8 });
      frame.material.opacity = 1; setTimeout(() => { frame.material.opacity = 0.5; }, 400);
    } });
  }
  // Décor de l'étage : de quoi se mettre à couvert, loin du monte-charge et du centre.
  const spots = n => Array.from({ length: n }, (_, k) => { const a = Math.PI + (k + 0.5) / n * Math.PI * 2; return [Math.sin(a) * 13, Math.cos(a) * 13]; })
    .filter(([x, z]) => Math.hypot(x - LIFT.x, z - LIFT.z) > 8);
  if (F.props === 'boilers') for (const [x, z] of spots(5)) {
    add(new THREE.CylinderGeometry(1.5, 1.6, 3.4, 18), lam(0x8A4A32), x, 1.7, z);
    add(new THREE.CylinderGeometry(1.55, 1.55, 0.25, 18), lam(0x5B6575), x, 2.6, z);
    add(new THREE.CylinderGeometry(0.22, 0.22, WALL_H - 3.4, 8), lam(0x5B6575), x, 3.4 + (WALL_H - 3.4) / 2, z);
    const fire = add(new THREE.CircleGeometry(0.5, 14), glow(0xFFB347), x, 0.9, z + 1.62);
    ticks.push(t => { fire.material.color.setHSL(0.07, 1, 0.5 + 0.15 * Math.sin(t * 9 + x)); });
    solid(x, z, 1.5, 1.5, 3.4);
  }
  if (F.props === 'crates') for (const [x, z] of spots(6)) {
    const c = add(new THREE.BoxGeometry(2.6, 2.2, 2.6), lam(0x6E8494), x, 1.1, z); c.rotation.y = x * 0.3;
    add(new THREE.BoxGeometry(2.7, 0.3, 2.7), lam(0xEAF8FF), x, 2.3, z).rotation.y = x * 0.3;
    solid(x, z, 1.5, 1.5, 2.4);
  }
  if (F.props === 'tanks') for (const [x, z] of spots(4)) {
    add(new THREE.CylinderGeometry(1.8, 1.8, 4.4, 20), lam(0x8F88A8), x, 2.2, z);
    add(new THREE.SphereGeometry(1.8, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), lam(0x8F88A8), x, 4.4, z);
    const vent = add(new THREE.SphereGeometry(0.7, 12, 10), new THREE.MeshBasicMaterial({ color: 0xE6E2F2, transparent: true, opacity: 0.5, depthWrite: false }), x, 6.4, z);
    ticks.push(t => { const k = (t * 0.4 + x) % 1; vent.position.y = 6 + k * 2; vent.scale.setScalar(0.6 + k * 1.6); vent.material.opacity = 0.5 * (1 - k); });
    solid(x, z, 1.7, 1.7, 5);
  }
  if (F.props === 'coils') for (const [x, z] of spots(4)) {
    add(new THREE.CylinderGeometry(0.9, 1.1, 0.6, 16), lam(0x2C3340), x, 0.3, z);
    add(new THREE.CylinderGeometry(0.35, 0.35, 3.6, 12), lam(0x5B6575), x, 2.1, z);
    for (let k = 0; k < 6; k++) add(new THREE.TorusGeometry(0.55, 0.11, 6, 16), lam(k % 2 ? 0xC69A2A : 0xB5562B), x, 1 + k * 0.42, z).rotation.x = Math.PI / 2;
    const top = add(new THREE.SphereGeometry(0.75, 16, 12), glow(0xFFE14A), x, 4.2, z);
    ticks.push(t => {
      const on = Math.sin(t * 5 + x) > 0.7;
      top.scale.setScalar(on ? 1.25 : 1);
      if (on && Math.random() < 0.25) burst(_v.set(x, 4.2, z), 0xFFF6B0, 4, 7);
    });
    solid(x, z, 1, 1, 4.5);
  }
  if (F.props === 'core') {
    // Le Cœur (bosses.js) sort du sol au centre ; sa trappe est déjà là.
    add(new THREE.RingGeometry(4.6, 5.2, 48), glow(F.acc, 0.6), 0, 0.03, 0).rotation.x = -Math.PI / 2;
    add(new THREE.CircleGeometry(4.6, 48), lam(0x161A22), 0, 0.02, 0).rotation.x = -Math.PI / 2;
    solid(0, 0, 3.9, 3.9, 9);
    for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2; solid(Math.sin(a) * 11, Math.cos(a) * 11, 0.6, 0.6, 7); }
  }
  // Monte-charge : la plateforme, et un anneau qui s'allume quand l'étage est vidé.
  const plate = add(new THREE.CylinderGeometry(LIFT_R, LIFT_R, 0.12, 40), new THREE.MeshLambertMaterial({ map: _liftTex() }), LIFT.x, 0.06, LIFT.z);
  plate.rotation.y = Math.PI;
  const ring = add(new THREE.RingGeometry(LIFT_R + 0.2, LIFT_R + 0.7, 48), new THREE.MeshBasicMaterial({ color: 0xF0BE2C, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }), LIFT.x, 0.08, LIFT.z);
  ring.rotation.x = -Math.PI / 2;
  const beam = add(new THREE.CylinderGeometry(LIFT_R, LIFT_R, WALL_H, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xF0BE2C, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), LIFT.x, WALL_H / 2, LIFT.z);
  scene.add(g);
  return { i, F, g, solids, ticks, gates, ring, beam };
}
function disposeFloor(S) {
  S.g.traverse(o => { o.geometry?.dispose(); [].concat(o.material ?? []).forEach(m => { m.map?.dispose(); m.dispose(); }); });
  scene.remove(S.g);
}

function _boltWall(x, y, z) {
  if (Math.hypot(x, z) > R) return true;
  for (const s of _floor?.solids ?? []) if (y < s.h && Math.abs(x - s.x) < s.hw && Math.abs(z - s.z) < s.hd) return true;
  return false;
}

function _enterFloor(i) {
  if (_floor) disposeFloor(_floor);
  _floorI = i;
  _floor = buildFloor(i);
  _gates.length = 0; _gates.push(..._floor.gates);
  _liftOn = false; _liftT = 0;
  clearColliders();
  for (const s of _floor.solids) addBoxCollider(s.x, s.z, s.hw, s.hd, s.h);
  sun.color.setHex(_floor.F.sun);
  if (_light) _light.color.setHex(_floor.F.sun);
}

// Fondu au noir, l'étage change, la sonde arrive sur la plateforme du monte-charge.
function _goToFloor(i, sound = true) {
  _moving = true;
  _fade.style.opacity = '1';
  if (sound) { playTone(90, { dur: 1.0, vol: 0.18, type: 'sawtooth', to: 180, cutoff: 600 }); playNoise(300, { dur: 0.9, vol: 0.08, to: 900, q: 0.7 }); }
  setTimeout(() => {
    _enterFloor(i);
    getPlayer().position.set(LIFT.x, 0, LIFT.z);
    snapCamera(0);
    _fade.style.opacity = '0';
    _moving = false;
  }, 420);
}

// ── CYCLE DU NIVEAU ──────────────────────────────────────────────────────────
export function load() {
  _started = false; _t = 0; _moving = false; _liftSaid = false;
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });
  // Exclu du cycle jour/nuit (main.js) : lumière de néons, ciel noir derrière le mur.
  sun.intensity = 1.4; sun.position.set(-6, 40, 8);
  ambLight.color.setHex(0x5A6478); ambLight.intensity = 0.9;
  hemiLight.color.setHex(0xB8C4E0); hemiLight.groundColor.setHex(0x141820); hemiLight.intensity = 1.2;
  skyMat.uniforms.topColor.value.setHex(0x05070C);
  skyMat.uniforms.midColor.value.setHex(0x0C1018);
  skyMat.uniforms.botColor.value.setHex(0x141A26);
  starsMat.opacity = 0;
  sunDisc.visible = false; sunHalo.visible = false;
  clouds.forEach(c => { c.visible = false; });
  renderer.setClearColor(0x05070C, 1);
  // La seule vraie lumière : froide, elle suit la sonde (comme au donjon).
  _light = new THREE.PointLight(0xE2E6FF, 26, 18, 1.6);
  scene.add(_light);
  _enterFloor(0);
  setBoltWalls(_boltWall);
  setSurfaceFn(surfaceAt);
  _fade = document.createElement('div');
  Object.assign(_fade.style, { position: 'fixed', inset: '0', background: '#05070C', opacity: '0', zIndex: '57', pointerEvents: 'none', transition: 'opacity .4s' });
  document.body.appendChild(_fade);
}

export function unload() {
  disposeIslandShooter(); // quitté sans passer par le bilan : le mode restait actif
  setBoltWalls(null);
  setSurfaceFn(null);
  if (_floor) disposeFloor(_floor);
  _floor = null; _gates.length = 0;
  if (_light) { scene.remove(_light); _light.dispose(); _light = null; }
  _fade?.remove(); _fade = null;
  clearColliders();
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  starsMat.opacity = 0.8;
  sunDisc.visible = true; sunHalo.visible = true;
  clouds.forEach(c => { c.visible = true; });
}

// main.js, chaque frame dans la station : l'étage, le monte-charge, et le lancement de la mission une
// fois le niveau chargé (la porte de la tour en a déposé l'ordre).
export function updateStation(dt) {
  _t += dt;
  if (!_floor) return;
  const p = getPlayer().position;
  _floor.ticks.forEach(f => f(_t));
  if (_light) _light.position.set(p.x, p.y + 2.5, p.z);
  const pulse = 0.5 + 0.5 * Math.sin(_t * 5);
  _floor.ring.material.opacity = _liftOn ? 0.35 + 0.5 * pulse : 0;
  _floor.beam.material.opacity = _liftOn ? 0.06 + 0.06 * pulse : 0;

  if (!_started) {
    _started = true;
    const mission = takePendingMission();
    if (mission != null) {
      startIslandShooter({ heightFn, waterY: -50, mission, away: true, bound: R - 1.5, gates: _gates, surface: surfaceAt,
        newLoop: () => _goToFloor(0, false),
        // Une vague s'ouvre quand on est à son étage.
        canOpenWave: i => floorOf(i) === _floorI && !_moving,
        floor: () => {},
        // Deux vagues franchies : l'étage est vidé, le monte-charge s'allume (sauf au sommet).
        waveCleared: n => {
          if (n % 2 || floorOf(n) === _floorI) return;
          _liftOn = true;
          playTone(440, { dur: 0.5, vol: 0.1, type: 'triangle', to: 880 });
          if (!_liftSaid && T.missions[MISSION].liftTip) { _liftSaid = true; G.say(T.missions[MISSION].liftTip, 4); }
        },
        onClose: () => returnToStation() });
    } else if (!isIslandShooterActive()) {
      // Arrivé ici sans mission (sauvegarde, touches de debug) : retour à Madère.
      window._loadLevel(LV.MOUNTAINS);
    }
    return;
  }
  if (!isIslandShooterActive() || !_liftOn || _moving) return;
  // Monte-charge : rester un instant sur la plateforme allumée.
  if (Math.hypot(p.x - LIFT.x, p.z - LIFT.z) < LIFT_R && p.y < 0.5) {
    if ((_liftT += dt) >= LIFT_HOLD) { _liftOn = false; burst(_v.set(LIFT.x, 0.5, LIFT.z), 0xF0BE2C, 30, 10); _goToFloor(_floorI + 1); }
  } else _liftT = 0;
}
