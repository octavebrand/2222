import * as THREE from 'three';
import { scene } from '../../world.js';
import { upgrades } from '../../idle.js';
import { cueManager } from '../../audio/CueManager.js';
import { crestK } from './track6.js';

const FOV_BASE  = 68;
const FOV_MAX   = 102;
const SPEED_MIN = 8;
const BEAT_FOV_PULSE = 2.5; // amplitude du "souffle" FOV sur chaque kick réel du morceau

const STREAK_COUNT    = 80;
const WIND_LINE_COUNT = 26;   // traits dédiés au vent (thème 3) — distincts des streaks de vitesse

let _savedFov   = 75;
let _currentFov = FOV_BASE;
let _streaks    = null;
let _streakData = [];
let _windLines     = null;
let _windLineData  = [];
let _theme      = 0;
let _elapsed    = 0;   // horloge locale — pilote la respiration de la tempête (thème 3)
let _bankRoll   = 0;   // inclinaison caméra sous le vent (thème 3) — lissée, pas un snap

const _fogSandA = new THREE.Color(0xDDB060);
const _fogSandB = new THREE.Color(0xB8860B);
const _fogTmp   = new THREE.Color();

// Reusable vectors to avoid per-frame allocation
const _camPos    = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _fwdDir    = new THREE.Vector3();
const _Y_AXIS    = new THREE.Vector3(0, 1, 0);
const _dummy     = new THREE.Object3D();   // traits de vent (InstancedMesh)

function _randomStreak() {
  const side = Math.random() < 0.5 ? -1 : 1;
  return {
    x:     side * (3 + Math.random() * 10),
    y:     0.2 + Math.random() * 2.5,
    along: -5  - Math.random() * 30,
    speed: 0.4 + Math.random() * 0.6,
    len:   0.8 + Math.random() * 2.2,
  };
}

// Vitesse latérale relative des grains de sable propre à chaque brin — sans
// ça toute la nappe dérive comme un seul bloc et le vent a l'air rigide.
function _driftOf(d) { return 0.7 + (Math.abs(d.along * 13 + d.len * 7) % 10) / 10 * 0.6; }

function _initStreaks() {
  const positions = new Float32Array(STREAK_COUNT * 6);
  const colors    = new Float32Array(STREAK_COUNT * 6);
  _streakData     = [];
  for (let i = 0; i < STREAK_COUNT; i++) _streakData.push(_randomStreak());
  _writeStreaks(positions, colors);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color',    new THREE.BufferAttribute(colors,    3));
  _streaks = new THREE.LineSegments(
    geo,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55 })
  );
  _streaks.renderOrder = 2;
  scene.add(_streaks);
}

function _writeStreaks(pos, col) {
  for (let i = 0; i < STREAK_COUNT; i++) {
    const d = _streakData[i];
    const b = i * 6;
    // Streaks are in camera-local space (along Z axis); world transform applied in updateStreaks
    pos[b]   = d.x; pos[b+1] = d.y; pos[b+2] = d.along;
    pos[b+3] = d.x; pos[b+4] = d.y; pos[b+5] = d.along + d.len;
    const t = d.y / 3;
    if (_theme === 0) {
      col[b] = t;   col[b+1] = 0.7+t*0.3; col[b+2] = 1;
      col[b+3] = t; col[b+4] = 0.7+t*0.3; col[b+5] = 1;
    } else if (_theme === 2) {
      col[b] = 0.5+t*0.3; col[b+1] = 0; col[b+2] = 1;
      col[b+3] = 0.5+t*0.3; col[b+4] = 0; col[b+5] = 1;
    } else if (_theme === 3) {
      col[b] = 0.95;   col[b+1] = 0.80+t*0.15; col[b+2] = 0.45+t*0.2;
      col[b+3] = 0.95; col[b+4] = 0.80+t*0.15; col[b+5] = 0.45+t*0.2;
    } else if (_theme === 6) {
      col[b] = 0.80+t*0.2; col[b+1] = 1; col[b+2] = 0.95;
      col[b+3] = 0.80+t*0.2; col[b+4] = 1; col[b+5] = 0.95;
    } else if (_theme === 4) {
      col[b] = 0.70+t*0.2; col[b+1] = 0.82+t*0.1; col[b+2] = 1;
      col[b+3] = 0.70+t*0.2; col[b+4] = 0.82+t*0.1; col[b+5] = 1;
    } else {
      col[b] = 1;   col[b+1] = 0.65+t*0.2; col[b+2] = 0.1+t*0.15;
      col[b+3] = 1; col[b+4] = 0.65+t*0.2; col[b+5] = 0.1+t*0.15;
    }
  }
}

function _updateStreaks(camera, dt, speed, windPush = 0) {
  if (!_streaks) return;
  const t   = Math.max(0, Math.min(1, (speed - SPEED_MIN) / (42 + upgrades.runnerSpeed * 4 - SPEED_MIN)));
  const vel = t * t * 80;
  // Continuous 1 (30/09) : les streaks scintillent sur le beat réel — Neon
  // uniquement, un flicker n'aurait pas de sens sur un morceau non calé.
  // Reste entre 70% et 100% (pas 0→100%) pour ne pas disparaître entre deux
  // beats, juste respirer.
  const streakBeat = (_theme === 0 && cueManager.isBeatCalibrated())
    ? 0.7 + 0.3 * Math.pow(1 - cueManager.getBeatPhase(), 3) : 1;
  _streaks.material.opacity = t * 0.65 * streakBeat;

  // Attach streaks to camera orientation
  _streaks.position.copy(camera.position);
  _streaks.quaternion.copy(camera.quaternion);

  const pos = _streaks.geometry.attributes.position.array;
  for (let i = 0; i < STREAK_COUNT; i++) {
    const d = _streakData[i];
    d.along += vel * dt;
    // Le sable dérive latéralement avec le vent — c'est ce qui rend la
    // poussée lisible sans regarder le HUD (thème 3 uniquement).
    if (_theme === 3 && windPush) d.x += windPush * _driftOf(d) * dt;
    if (d.along > 2 || Math.abs(d.x) > 22) Object.assign(d, _randomStreak());
    const b      = i * 6;
    const extra  = t * 4;
    pos[b]    = d.x;
    pos[b+2]  = d.along - extra;
    pos[b+3]  = d.x;
    pos[b+5]  = d.along + d.len;
  }
  _streaks.geometry.attributes.position.needsUpdate = true;
}

// ── TRAITS DE VENT (thème 3) ─────────────────────────────────────────────────
// Distincts des streaks de vitesse ci-dessus : ceux-ci balaient l'écran
// latéralement dans le sens de la poussée plutôt que de défiler en profondeur —
// c'est ce qui les rend lisibles comme "du vent" plutôt que "de la vitesse".
// v1 en LineSegments (LineBasicMaterial) : les navigateurs/ANGLE ignorent
// quasi toujours `linewidth` > 1px, donc des traits d'un pixel — invisibles à
// l'usage malgré un rendu "correct" en capture. v2 : un plan fin (largeur
// réelle en unités monde, pas en pixels de ligne) via InstancedMesh, plus
// proche de la caméra et plus opaque.
function _randomWindLine(fromSign = 0) {
  const sign = fromSign || (Math.random() < 0.5 ? -1 : 1);
  return {
    x:     -sign * (11 + Math.random() * 4),   // entre côté opposé à la poussée
    y:      0.4 + Math.random() * 3.6,
    z:     -4 - Math.random() * 13,            // plus proche qu'avant (était -6..-26)
    len:    1.5 + Math.random() * 2.6,         // un peu plus courts (était 1.8-5.0)
    thick:  0.055 + Math.random() * 0.06,      // un peu plus fins (était 0.10-0.20)
    speed:  0.8 + Math.random() * 0.8,
  };
}

function _initWindLines() {
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xFFF6E2, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
  });
  _windLines = new THREE.InstancedMesh(geo, mat, WIND_LINE_COUNT);
  _windLines.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _windLineData = [];
  for (let i = 0; i < WIND_LINE_COUNT; i++) _windLineData.push(_randomWindLine());
  _windLines.renderOrder = 2;
  scene.add(_windLines);
}

function _updateWindLines(camera, dt, windPush) {
  if (!_windLines) return;
  // Racine plutôt que linéaire : monte vite en visibilité dès une rafale
  // modeste au lieu de rester quasi invisible tant que |windPush| n'est pas
  // proche du max — c'était la 2e raison pour laquelle "on ne les voyait pas".
  const mag = Math.pow(Math.min(1, Math.abs(windPush) / 6.5), 0.55);
  _windLines.material.opacity = _theme === 3 ? mag * 0.85 : 0;
  if (_theme !== 3 || mag <= 0.02) return;

  const sign = windPush < 0 ? -1 : 1;
  _windLines.position.copy(camera.position);
  _windLines.quaternion.copy(camera.quaternion);

  for (let i = 0; i < WIND_LINE_COUNT; i++) {
    const d = _windLineData[i];
    d.x += sign * d.speed * (6 + mag * 12) * dt;
    if (sign > 0 ? d.x > 15 : d.x < -15) Object.assign(d, _randomWindLine(sign));
    _dummy.position.set(d.x, d.y, d.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(d.len, d.thick, 1);
    _dummy.updateMatrix();
    _windLines.setMatrixAt(i, _dummy.matrix);
  }
  _windLines.instanceMatrix.needsUpdate = true;
}

export function initRaceCamera(camera, theme = 0) {
  _theme      = theme;
  _elapsed    = 0;
  _bankRoll   = 0;
  camera.up.set(0, 1, 0);
  _savedFov   = camera.fov;
  _currentFov = FOV_BASE;
  camera.fov  = FOV_BASE;
  camera.updateProjectionMatrix();
  _initStreaks();
  _initWindLines();
}

// playerPos   : THREE.Vector3 of player world position
// facingYaw   : player heading angle in radians (world space)
// vehicleAboveGround : height of player above ground (for camera lift during jumps)
// windPush    : poussée latérale courante (thème 3 seulement) — anime le sable et la tempête
// fogExtra    : 0→1, brouillard épais — dernier tour (thème 4), encre de la créature (thème 2), tempête (thème 3)
export function updateRaceCamera(camera, dt, speed, playerPos, facingYaw, vehicleAboveGround = 0, shake = 0, windPush = 0, fogExtra = 0) {
  _elapsed += dt;
  const dynMax = 42 + upgrades.runnerSpeed * 4;
  const t = Math.max(0, Math.min(1, (speed - SPEED_MIN) / (dynMax - SPEED_MIN)));

  _fwdDir.set(Math.sin(facingYaw), 0, Math.cos(facingYaw));

  _camPos.copy(playerPos).addScaledVector(_fwdDir, -9.0);
  _camPos.y += 3.2 + vehicleAboveGround * 0.4;

  _targetPos.copy(playerPos).addScaledVector(_fwdDir, 18);
  _targetPos.y += 1.0 + vehicleAboveGround * 0.5;

  camera.position.copy(_camPos);
  if (shake > 0) {
    const a = shake * shake * 1.1;
    camera.position.x += (Math.random() - 0.5) * a;
    camera.position.y += (Math.random() - 0.5) * a;
    camera.position.z += (Math.random() - 0.5) * a;
  }

  // La caméra gîte sous le vent plutôt qu'une icône HUD — donne le sentiment
  // d'être emporté. Lissé (pas un snap) pour rester lisible pendant qu'on pilote.
  const targetRoll = _theme === 3 ? -windPush * 0.05 : 0;
  _bankRoll += (targetRoll - _bankRoll) * Math.min(1, dt * 3);
  camera.up.set(Math.sin(_bankRoll), Math.cos(_bankRoll), 0);
  camera.lookAt(_targetPos);

  // Souffle continu calé sur le vrai beat du morceau (bpmBeats calibrés,
  // cf audio/CueManager.js) — sans lui, le kick/wireframe d'un cue ponctuel
  // ne se lit pas comme causé par la musique, juste comme un événement isolé
  // (retour utilisateur 28/09 : "on dirait pas lié à la musique"). Gardé au
  // silence si le morceau n'a pas de bpmBeats réels (Désert, tempo changeant) :
  // un pulse calé sur le repli 120 BPM par défaut serait pire que rien.
  const beatPulse = cueManager.isBeatCalibrated() ? Math.pow(1 - cueManager.getBeatPhase(), 3) : 0;

  // Le coup de FOV sur un choc se lit mieux que la secousse seule
  const tgtFov = FOV_BASE + t * (FOV_MAX - FOV_BASE) + shake * 7 + beatPulse * BEAT_FOV_PULSE;
  _currentFov += (tgtFov - _currentFov) * Math.min(dt * 4, 1);
  camera.fov   = _currentFov;
  camera.updateProjectionMatrix();

  _updateStreaks(camera, dt, speed, windPush);
  _updateWindLines(camera, dt, windPush);

  if (_theme === 0) {
    scene.fog.near = 30 - t * 18;
    scene.fog.far  = 80 - t * 38;
  } else if (_theme === 2) {
    // Encre de la créature : planchers pour garder ~0.5 s de visibilité à pleine vitesse.
    scene.fog.near = Math.max(2,  (28 - t * 6)  * (1 - 0.9 * fogExtra));
    scene.fog.far  = Math.max(20, (90 - t * 28) * (1 - 0.8 * fogExtra));
  } else if (_theme === 3) {
    // Tempête qui respire : rafales lentes, plus fréquentes et intenses vers la
    // fin du morceau — comme si le mur de sable se rapprochait sans jamais
    // changer le mode de score (on reste en tours). Planchers stricts : la
    // 1re version pouvait tomber à far=5 (t=1, pulse=1) et noyait toute la
    // piste — la tempête doit se voir, pas rendre le jeu injouable.
    // fogExtra = intensité de tempête 0→1, pilotée par le morceau (cue
    // desertPhase) : monte pendant le buildup, retombe au drop 2.
    const wave  = Math.sin(_elapsed * 0.15) * 0.5 + 0.5;
    const pulse = Math.pow(wave, 2) * (0.15 + 0.75 * fogExtra);
    _fogTmp.copy(_fogSandA).lerp(_fogSandB, pulse * 0.6);
    scene.fog.color.copy(_fogTmp);
    scene.fog.near = Math.max(16, (26 - t * 6) - pulse * 8);
    scene.fog.far  = Math.max(65, (115 - t * 30) - pulse * 30 - fogExtra * 20);
  } else if (_theme === 4) {
    // Montagne : fog dense et pluvieux en vallée, qui s'ouvre au-dessus des
    // nuages (crestK). Dernier tour : on resserre fort, planchers stricts
    // pour que les cailloux restent visibles ~1 s avant l'impact à 42 u/s.
    const a    = crestK(playerPos.y);
    const near = (16 + a * 26) - t * 6;
    const far  = (100 + a * 90) - t * 26;
    scene.fog.near = Math.max(8,  near * (1 - 0.6 * fogExtra));
    scene.fog.far  = Math.max(48, far  * (1 - 0.55 * fogExtra));
  } else if (_theme === 6) {
    // Lagon : air limpide, on voit le volcan depuis la plage. far reste sous
    // le rayon du dôme du ciel (210), sinon le décor y est coupé net. Sous
    // l'eau, track8.js (applyIslandAtmosphere) resserre à partir de ces valeurs.
    scene.fog.near = 40 - t * 10;
    scene.fog.far  = 200 - t * 40;
  } else if (_theme === 5) {
    // Espace : on doit voir une tourelle rougeoyer ~1,5 s avant de l'atteindre.
    scene.fog.near = 50 - t * 12;
    scene.fog.far  = 175 - t * 25;
  } else {
    scene.fog.near = 22 - t * 9;
    scene.fog.far  = 95 - t * 42;
  }
}

export function disposeRaceCamera(camera) {
  camera.fov = _savedFov;
  camera.updateProjectionMatrix();
  camera.up.set(0, 1, 0);
  scene.fog.near = 14; scene.fog.far = 48;
  if (_streaks) {
    _streaks.geometry.dispose(); _streaks.material.dispose();
    scene.remove(_streaks); _streaks = null; _streakData = [];
  }
  if (_windLines) {
    _windLines.geometry.dispose(); _windLines.material.dispose();
    scene.remove(_windLines); _windLines = null; _windLineData = [];
  }
}
