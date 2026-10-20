// Vent du niveau désert (desert) — portage du système inventé pour le circuit
// Désert du runner (minigames/runner/track5.js + camera.js), adapté à un
// monde ouvert : pas de tracé, donc pas de zones par fraction de parcours.
// Pas de vent en continu non plus (retiré le 26 sept., cf _phase) : de longs
// calmes, coupés de rafales fortes et courtes qui tournent dans tous les sens
// — pas une brise constante. Le nuage de sable (Points) a aussi été retiré,
// jugé pas convaincant en jeu ; il ne reste que les traits camera-space + la
// gîte caméra. Inactif tant que initDesertWind() n'a pas été appelé (cf
// pattern getSonarSpeedMult() : sans ça, du code importé par player.js —
// partagé par tous les niveaux — s'appliquerait hors du désert).
import * as THREE from 'three';
import { scene } from '../world.js';

const WIND_MAX = 3.0;   // poussée en pleine rafale, u/s — devant SPEED=5 du joueur

// Calme la plupart du temps, rafale d'une dizaine de secondes toutes les
// ~45-75s (variance pour ne pas être un métronome). Params "à confirmer en
// jeu" (demande explicite) — ce sont les seuls chiffres à retoucher.
const GUST_INTERVAL_MIN = 45;
const GUST_INTERVAL_MAX = 75;
const GUST_DURATION     = 10;
const GUST_FADE         = 1.2;   // fondu entrée/sortie, secondes
const GUST_DIR_PERIOD   = [0.8, 1.5];  // nouvelle direction toutes les 0.8-1.5s pendant la rafale
const GUST_DIR_TURN     = 2.2;   // vitesse de rotation vers la nouvelle direction (rad-ish/s)

const WIND_LINE_COUNT = 24;

let _active  = false;
let _phase   = 'calm';   // 'calm' | 'gust'
let _phaseT  = 0;
let _nextGustIn = 0;
let _curDir  = 0, _targetDir = 0, _dirChangeT = 0;
let _push    = { x: 0, z: 0 };
const _ZERO  = { x: 0, z: 0 };

let _windLinesIM  = null;
let _windLineData = [];
let _bankRoll = 0;

const _dummy = new THREE.Object3D();
const _fwd   = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up    = new THREE.Vector3(0, 1, 0);

function _rand(min, max) { return min + Math.random() * (max - min); }

function _randomWindLine(fromSign = 0) {
  const sign = fromSign || (Math.random() < 0.5 ? -1 : 1);
  return {
    x:     -sign * (11 + Math.random() * 4),
    y:      0.4 + Math.random() * 3.6,
    z:     -4 - Math.random() * 13,
    len:    1.5 + Math.random() * 2.6,
    thick:  0.055 + Math.random() * 0.06,
    speed:  0.8 + Math.random() * 0.8,
  };
}

export function initDesertWind() {
  disposeDesertWind();
  _active = true;
  _phase = 'calm'; _phaseT = 0; _nextGustIn = _rand(GUST_INTERVAL_MIN, GUST_INTERVAL_MAX);
  _curDir = 0; _targetDir = 0; _dirChangeT = 0;
  _push = { x: 0, z: 0 }; _bankRoll = 0;

  const wgeo = new THREE.PlaneGeometry(1, 1);
  const wmat = new THREE.MeshBasicMaterial({
    color: 0xFFF6E2, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
  });
  _windLinesIM = new THREE.InstancedMesh(wgeo, wmat, WIND_LINE_COUNT);
  _windLinesIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _windLinesIM.renderOrder = 2;
  _windLineData = [];
  for (let i = 0; i < WIND_LINE_COUNT; i++) _windLineData.push(_randomWindLine());
  scene.add(_windLinesIM);
}

export function disposeDesertWind() {
  _active = false;
  _push = { x: 0, z: 0 };
  if (_windLinesIM) {
    _windLinesIM.geometry.dispose(); _windLinesIM.material.dispose();
    scene.remove(_windLinesIM); _windLinesIM = null;
  }
  _windLineData = [];
}

// Poussée courante, en u/s monde (x,z). {0,0} tant que le niveau désert n'a
// pas appelé initDesertWind() — sûr à importer/appeler depuis player.js quel
// que soit le niveau courant, même pattern que getSonarSpeedMult().
export function getDesertWindPush() { return _active ? _push : _ZERO; }

// Appelé depuis animateDesert() (desert.js), via main.js.
export function updateDesertWind(dt) {
  if (!_active) return;
  _phaseT += dt;

  if (_phase === 'calm') {
    if (_phaseT >= _nextGustIn) { _phase = 'gust'; _phaseT = 0; }
  } else if (_phaseT >= GUST_DURATION) {
    _phase = 'calm'; _phaseT = 0;
    _nextGustIn = _rand(GUST_INTERVAL_MIN, GUST_INTERVAL_MAX);
  }

  if (_phase !== 'gust') { _push.x = 0; _push.z = 0; return; }

  // Direction qui change par à-coups pendant la rafale ("dans tous les
  // sens") — pas un simple drift, une vraie turbulence.
  _dirChangeT -= dt;
  if (_dirChangeT <= 0) {
    _targetDir  = Math.random() * Math.PI * 2;
    _dirChangeT = _rand(GUST_DIR_PERIOD[0], GUST_DIR_PERIOD[1]);
  }
  let dd = _targetDir - _curDir;
  while (dd >  Math.PI) dd -= Math.PI * 2;
  while (dd < -Math.PI) dd += Math.PI * 2;
  _curDir += dd * Math.min(1, dt * GUST_DIR_TURN);

  // Fondu entrée/sortie plutôt qu'un on/off sec.
  const envelope = Math.max(0, Math.min(1, _phaseT / GUST_FADE, (GUST_DURATION - _phaseT) / GUST_FADE));
  const mag = envelope * WIND_MAX;
  _push.x = Math.cos(_curDir) * mag;
  _push.z = Math.sin(_curDir) * mag;
}

// Appelé depuis applyCamera() (player.js), après avoir positionné la caméra —
// gîte + traits de vent, no-op si le désert n'est pas actif ou en calme.
// camera.up est remis à (0,1,0) juste avant dans applyCamera ; on le retouche
// ici seulement si le vent souffle vraiment.
export function updateDesertWindCamera(camera, dt) {
  if (!_windLinesIM) return;
  if (!_active) { _windLinesIM.material.opacity = 0; return; }

  const magRaw = Math.hypot(_push.x, _push.z) / WIND_MAX;
  const mag    = Math.pow(Math.min(1, magRaw), 0.55);

  // Signe de la poussée relatif à l'écran : projection sur le vecteur "droite"
  // de la caméra courante, pas de dépendance à un yaw interne de player.js.
  camera.getWorldDirection(_fwd);
  _right.crossVectors(_fwd, _up).normalize();
  const screenPush = _push.x * _right.x + _push.z * _right.z;
  const sign = screenPush < 0 ? -1 : 1;

  const targetRoll = -screenPush * 0.045;
  _bankRoll += (targetRoll - _bankRoll) * Math.min(1, dt * 2.5);
  camera.up.set(Math.sin(_bankRoll), Math.cos(_bankRoll), 0);

  _windLinesIM.material.opacity = mag * 0.75;
  if (mag <= 0.02) return;

  _windLinesIM.position.copy(camera.position);
  _windLinesIM.quaternion.copy(camera.quaternion);
  for (let i = 0; i < WIND_LINE_COUNT; i++) {
    const d = _windLineData[i];
    d.x += sign * d.speed * (5 + mag * 10) * dt;
    if (sign > 0 ? d.x > 15 : d.x < -15) Object.assign(d, _randomWindLine(sign));
    _dummy.position.set(d.x, d.y, d.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(d.len, d.thick, 1);
    _dummy.updateMatrix();
    _windLinesIM.setMatrixAt(i, _dummy.matrix);
  }
  _windLinesIM.instanceMatrix.needsUpdate = true;
}
