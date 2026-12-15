// Rail shooter (décision du 02/11) : les circuits ne se conduisent plus, on tire.
// La caméra avance seule sur le tracé, à une distance donnée par le temps du
// morceau : même instant du morceau = même endroit de la piste, c'est la base
// de la chorégraphie à venir (cues de caméra, d'ennemis, de décor). La vitesse
// suit le morceau (railSpeed, dans le fichier de cues) ; le champ de vision et
// les traits de vitesse (streaks.js) suivent la vitesse.
//
// La caméra est écrite elle aussi (camera.js, liste `camera` des cues).
//
// Commandes : la souris place le réticule (sans capture, comme un curseur),
// clic maintenu = verrouiller, relâché = tirer (Espace aussi, pour le trackpad) ;
// ZQSD décale la sonde dans une petite zone autour du rail, dans le sens de
// l'écran quelle que soit la vue (de côté, droite = vers l'avant), Maj = tonneau
// dans la direction tenue. Manette, comme le mode de tir de l'île : stick gauche = décalage, stick droit =
// réticule, RT ou RB maintenu = verrouiller, L1 (ou Carré) = tonneau. Start ou Échap = pause (reprendre / quitter) :
// le contexte audio est suspendu, donc le temps du morceau, et avec lui tout le rail, s'arrête.
//
// Combat et tirs ennemis : railshooter/ ; ennemis écrits sur le morceau : foes.js
// (liste `foes` du fichier de cues). Tracé : un aller simple qui dure le morceau (RULES.md),
// propre au rail pour Forêt (forestRoute.js), l'Océan (oceanRoute.js) et Espace (spaceRoute.js, refait sur
// neon-circuit.mp3 le 18/11).
import * as THREE from 'three';
import { scene, camera, renderer, terrainMesh_ } from '../../world.js';
import { getPlayer } from '../../player.js';
import { setBeatAmp } from '../../beat.js';
import { addDataFlat } from '../../idle.js';
import { addMaterial } from '../../inventory.js';
import { setPortalsBlocked, setPortalsVisible } from '../../portals.js';
import { lockDayTime, unlockDayTime, CYCLE, skyMat } from '../../sky.js';
import { audioManager } from '../../audio/AudioManager.js';
import { cueManager, registerCueHandler, unregisterCueHandler, barToTime } from '../../audio/CueManager.js';
import { playSfx, playTone } from '../../audio/sfx.js';
import { RAIL as T } from '../../dialogues.js';
import { initCombat, disposeCombat, combatStats, pressFire, releaseFire, updateCombat, absorbShield,
         combatPlayerHit, chargeSuper, killTarget, enemyBolts, SHIELD_KILLS } from '../railshooter/combat.js';
import { flashJudge, padMoveReticle, hideReticle } from '../railshooter/lockon.js';
import { getCircuit, submitRecord } from '../runner/circuits.js';
import { initStreaks, updateStreaks, disposeStreaks, setStreakColors } from './streaks.js';
import { initDecor, decorAt, decor } from './decor.js';
import { initSetpieces, updateSetpieces, disposeSetpieces } from './setpieces.js';
import { initFleur, updateFleur, resetFleur, disposeFleur, fleurTargets, fleurDodgeView } from './fleur.js';
import { setFloraGlow } from './flora.js';
import { initForestRoute, disposeForestRoute, forestPath, ROAD_HALF_F, updateForestRoute, paletteForestRoute, forestSite } from './forestRoute.js';
import { renderAffiches } from './affiches.js';
import { chromeTargets } from './chrome.js';
import { initSoleil, updateSoleil, resetSoleil, disposeSoleil, soleilTargets } from './soleil.js';
import { initSpaceRoute, disposeSpaceRoute, resetSpaceRoute, spacePath, ROAD_HALF_S, updateSpaceRoute, paletteSpaceRoute } from './spaceRoute.js';
import { initOceanRoute, disposeOceanRoute, oceanPath, ROAD_HALF_O, updateOceanRoute, paletteOceanRoute, atmosphereOceanRoute, oceanDistAtBar } from './oceanRoute.js';
import { reefTargets, reefSteer } from './reef.js';
import { migTargets } from './migration.js';
import { initMeduse, updateMeduse, resetMeduse, disposeMeduse, meduseTargets, medusePose, meduseDodging } from './meduse.js';
import { initRailCam, railCamAt, POSES } from './camera.js';
import { initFoes, disposeFoes, spawnFoes, clearFoes, updateFoes, threatAngle, setFoeColors, foes } from './foes.js';
import { track as SPACE_CUES } from '../../audio/cues/space-circuit.js';
import { track as FOREST_CUES } from '../../audio/cues/forest-circuit.js';
import { track as OCEAN_CUES } from '../../audio/cues/ocean-circuit.js';
import { initRailHUD, updateRailHUD, disposeRailHUD, showRailPause, flashRailHit, flashRailNear, flashRailBoost, flashRailDrop, hideRailHint, showRailResult } from './hud.js';

export const atmosphere = { fogColor: 0x07041A, fogNear: 40, fogFar: 150 };
export function heightFn() { return 0; }
export function swapTrees() {}
export let isRailOver = false;

const BASE_DATA_RATE  = 5000;   // mêmes gains que la course (ECONOMIE.md)
const CARBONE_PER_PAR = 6;
const PERF_CAP        = 2.0;
const DUR_GRACE       = 3;
const RAIL_SPEED  = 40;   // sans railSpeed dans les cues
const SPEED_LO    = 32;     // plage de vitesse sur laquelle s'étalent le champ de vision…
const SPEED_HI    = 66;     // …et les traits de vitesse
const FOV_LO      = 70;
const FOV_HI      = 98;
const RIDE_H      = 1.2;
const OFF_X       = 6;      // la sonde se décale de ±OFF_X u…
const OFF_Y       = 4.5;    // …monte jusqu'à OFF_Y u au-dessus de sa ligne…
const OFF_Z       = 5;      // …et avance ou recule de ±OFF_Z u (vues de côté et de dessus)
const OFF_SPEED   = 16;
const OFF_ACCEL   = 10;
const CAM_LOOK    = 26;     // point regardé de la vue de poursuite : le glissement vers le réticule y est plein
const CAM_FOLLOW  = 0.55;   // part du décalage que la caméra suit : le reste se lit à l'écran
const AIM_PAN     = [4, 2.5];   // la caméra glisse vers le réticule (u, au point regardé)
const D2R         = Math.PI / 180;
const STEER_K     = 0.75;   // part de l'angle du groupe que le regard rattrape (1 : face à lui, la route sort du cadre)
const STEER_RATE  = 2.5;    // vitesse à laquelle le regard tourne vers lui, puis revient
const PLAYER_HP   = 8;
const HIT_CD      = 1.5;
const ROLL_SPEED  = 26;
const ROLL_T      = 0.35;   // s d'invulnérabilité ; un coup encaissé pendant = esquive parfaite
const ROLL_CD     = 1.0;
const ROLL_FRIC   = 9;
const DODGE_SUPER = 0.1;
const HINT_T      = 8;
const DANCE_FADE  = 30;    // s : la sonde et le réticule cessent de danser sur la fin du morceau
const POSE_KEYS   = ['yaw', 'pitch', 'dist', 'look', 'lookUp', 'roll', 'fov', 'shift'];
const PAD_DEAD    = 0.15;
const PAD_AIM_MUL = 1.4;    // 04/11 : 0,8 (trop vif) ; 22/11 : trop lent, relevé
const PAD_CURVE   = 1.5;    // décalage : courbe du stick gauche, précis au centre

// Circuits convertis. root : tonique des notes d'impact (space-circuit et forest-circuit
// en sol mineur) ; cues : le fichier de cues du morceau (railSpeed, grille) ; streaks : couleurs des
// traits de vitesse ; skin : dessin des ennemis (foes.js) ; cycle : le ciel suit l'heure du jour des
// palettes (decor.js) au lieu de prendre la couleur du brouillard ; boss : son module et sa liste de cues (view : part de
// la caméra ramenée derrière la sonde pour une esquive ; pose : pose de caméra propre au boss et sa part sur celle des cues, et ses secousses (kick) ;
// dodge : esquive seule) ; site : où et à quelle taille le boss est posé dans le monde ; lockRange : portée du verrou (le boss de Forêt est loin) ;
// far : portée de la caméra (Forêt : la fleur et le soleil couchant se voient de la crête, à 1,4 et 1,9 km) ;
// atmosphere : retouche du ciel et des lumières après le brouillard (l'Océan s'enfonce dans le noir) ; glow : les
// ennemis et le décor qui fleurissent luisent quand la lumière baisse (la nuit de Forêt, le fond de l'Océan) ;
// spread : étalement des ennemis à l'écran (foes.js) ; reset : après un saut dans le morceau (dev), ce que le tracé doit recaler ; targets : listes de cibles propres au tracé (les bancs du récif, la migration du tombant) ; update rend true si le
// tracé a touché la sonde (la migration) ; steer : ce que suit la caméra à la place du groupe qui
// arrive par un côté, { yaw, up } en rad (les bancs du récif, qu'elle suit aussi vers le haut).
const FLEUR = { key: 'fleur', init: initFleur, update: updateFleur, reset: resetFleur, dispose: disposeFleur, targets: fleurTargets, view: fleurDodgeView };
const SOLEIL = { key: 'soleil', init: initSoleil, update: updateSoleil, reset: resetSoleil, dispose: disposeSoleil, targets: soleilTargets };
const MEDUSE = { key: 'meduse', init: initMeduse, update: updateMeduse, reset: resetMeduse, dispose: disposeMeduse, targets: meduseTargets, pose: medusePose, dodge: meduseDodging };
const TRACKS = {
  1: { init: initForestRoute, dispose: disposeForestRoute, path: () => forestPath, roadHalf: ROAD_HALF_F, update: updateForestRoute, palette: paletteForestRoute,
       day: 0.97, fog: [0x110A22, 40, 150], root: 392.00, cues: FOREST_CUES, streaks: [0xFFF4C8, 0xFFFFFF, 0xB8FF8A],
       skin: 'flora', cycle: true, glow: true, boss: FLEUR, site: () => ({ pos: forestSite, scale: 24 }), lockRange: [10, 280], far: 3000 },
  // ré mineur
  2: { init: initOceanRoute, dispose: disposeOceanRoute, path: () => oceanPath, roadHalf: ROAD_HALF_O, update: updateOceanRoute, palette: paletteOceanRoute,
       day: 0.47, fog: [0x06071A, 4, 75], root: 293.66, cues: OCEAN_CUES, streaks: [0xFFFFFF, 0xDFFBFF, 0xC8B8FF],
       atmosphere: atmosphereOceanRoute, skin: 'fauna', glow: true, boss: MEDUSE, targets: [reefTargets, migTargets], steer: reefSteer, site: () => ({ scale: 19.5, distAtBar: oceanDistAtBar }), lockRange: [10, 260], far: 1600 },
  // sol phrygien ; navettes en fil de fer (foes.js) ; le soleil HORIZONS, boss du drop 2, se bat à 520 u (soleil.js)
  5: { init: initSpaceRoute, dispose: disposeSpaceRoute, reset: resetSpaceRoute, path: () => spacePath, roadHalf: ROAD_HALF_S, update: updateSpaceRoute, palette: paletteSpaceRoute,
       day: 0.92, fog: [0xFFA85C, 60, 420], root: 392.00, cues: SPACE_CUES, streaks: [0xFF4FB8, 0x3FE6FF, 0xFFFFFF], skin: 'navette', far: 5000,
       boss: SOLEIL, lockRange: [10, 700], targets: [chromeTargets], spread: 14 },
};

let _circuit = 0, _track = null, _path = null;
let _dist = 0, _raceT = 0, _elapsed = 0, _raceDur = 0, _timeLeft = 0, _durResolved = false, _audioClock = false;
let _hp = PLAYER_HP, _hitCd = 0, _shake = 0, _joltA = 0, _joltT = 0, _ended = false, _hintOff = false, _paused = false;
let _rollT = 0, _rollCd = 0, _rollV = 0, _rollDir = 1, _lastDir = 1;
let _hold = 0;   // sources qui verrouillent : 1 souris, 2 Espace, 4 manette
let _gpRollWas = false, _gpStartWas = false, _gpDismissWas = false;
let _savedFar = 250, _savedFov = 75, _fov = FOV_LO, _speed = RAIL_SPEED, _targets = [];
let _foeCues = [], _foeIdx = 0;
let _danceT = 0;   // premier drop : la sonde et le réticule battent la mesure de plus en plus fort jusque-là   // groupes d'ennemis du morceau, triés par temps, et le prochain à lancer
let _noKick = null;   // [t0, t1] des passages sans kick (liste `noKick` des cues) : rien n'y bat sur le temps
let _rumble = [];     // [t0, t1, a0, a1] : la caméra tremble de plus en plus (liste `rumble` des cues, les décollages)
// Courbe de vitesse : points [t, u/s] et distance parcourue à chacun (vitesse linéaire entre deux).
let _kf = [[0, RAIL_SPEED]], _cum = [0];
const _keys   = { left: false, right: false, up: false, down: false };
const _off    = new THREE.Vector3();   // décalage dans le repère du rail : x latéral, y hauteur, z le long
const _offV   = new THREE.Vector3();
const _rollAx = new THREE.Vector3();   // axe du tonneau, même repère : l'horizontale de l'écran
const _ret    = { x: 0, y: 0.1 };
const _center = new THREE.Vector3();
const _fwd    = new THREE.Vector3(0, 0, 1);
const _fwdTo  = new THREE.Vector3();
const _right  = new THREE.Vector3();
const _vel    = new THREE.Vector3();
const _cam    = new THREE.Vector3();
const _look   = new THREE.Vector3();
const _anchor = new THREE.Vector3();
const _h      = new THREE.Vector3();
const _upRef  = new THREE.Vector3();
const _view   = new THREE.Vector3();
const _cR     = new THREE.Vector3();
const _cU     = new THREE.Vector3();
const _motion = new THREE.Vector3();
const _vh     = new THREE.Vector3();
const _a2     = new THREE.Vector2();
const _invQ   = new THREE.Quaternion();
const UP      = new THREE.Vector3(0, 1, 0);
const _WHITE  = new THREE.Color(0xFFFFFF);
let _inX = 0;
const _steer = new THREE.Vector2(1, 0);   // regard tourné vers la menace : (cos, sin) de l'angle, lissé en vecteur
let _steerUp = 0;                         // et levé vers elle (rad), quand le tracé le demande (steer)
let _dodging = false;                     // esquive seule (boss.view ou boss.dodge) : pas de tir
const _a      = new THREE.Vector3();

const _clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const _pad   = () => [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null;
const _dz    = v => Math.abs(v) > PAD_DEAD ? Math.sign(v) * ((Math.abs(v) - PAD_DEAD) / (1 - PAD_DEAD)) ** PAD_CURVE : 0;

// ── VITESSE ──────────────────────────────────────────────────────────────────
function _setCurve(track) {
  const kf = (track.railSpeed ?? []).map(p => [barToTime(track, p.bar, p.beat), p.v]);
  _kf = kf.length ? kf : [[0, RAIL_SPEED]];
  if (_kf[0][0] > 0) _kf = [[0, _kf[0][1]], ..._kf];
  _cum = [0];
  for (let i = 1; i < _kf.length; i++) _cum.push(_cum[i - 1] + (_kf[i - 1][1] + _kf[i][1]) / 2 * (_kf[i][0] - _kf[i - 1][0]));
}

function _seg(t) {
  let i = 0;
  while (i < _kf.length - 1 && t >= _kf[i + 1][0]) i++;
  return i;
}

function _speedAt(t) {
  const i = _seg(t), [t0, v0] = _kf[i], next = _kf[i + 1];
  return next ? v0 + (next[1] - v0) * (t - t0) / (next[0] - t0) : v0;
}

// Intégrale exacte de la vitesse : la distance ne dépend que du temps du morceau.
function _distAt(t) {
  const i = _seg(t), [t0, v0] = _kf[i];
  return _cum[i] + (v0 + _speedAt(t)) / 2 * (t - t0);
}

// ── DEV : SAUT DANS LE MORCEAU ───────────────────────────────────────────────
// J / L : phrase précédente / suivante, K : boucler la phrase en cours (ou arrêter),
// I : invincible (regarder la chorégraphie sans mourir).
// Position, vitesse et cues se recalent d'eux-mêmes sur le temps du morceau ;
// les ennemis et les tirs en vol sont effacés.
const PHRASE = 8;
let _loop = null;   // [début, fin] de la phrase bouclée
let _god = false;
const _barAt   = t => { const b = _track.cues.bpmBeats; return 1 + (t - b[0]) / ((b[3] - b[0]) / 3) / 4; };
const _phraseT = p => barToTime(_track.cues, 1 + p * PHRASE);
const _beatLen = () => { const b = _track.cues.bpmBeats; return (b[3] - b[0]) / 3; };

function _seek(t) {
  t = _clamp(t, 0, _raceDur - 1);
  audioManager.seek(t);
  cueManager.seek(t);
  if (!_audioClock) _elapsed = t;
  clearFoes();
  if (_track.boss?.targets.length) _track.boss.reset();
  _track.reset?.();
  for (const b of enemyBolts) b.alive = false;
  _foeIdx = 0;   // la boucle relance les groupes encore en vol à t (spawnFoes saute les membres passés)
  flashJudge(`m.${Math.floor(_barAt(t) + 1e-6)}`, '#FFE14D');
}

function _devKey(code) {
  const p = Math.max(0, Math.floor((_barAt(_raceT) - 1) / PHRASE));
  if (code === 'KeyJ') _seek(_phraseT(Math.max(0, p - 1)));
  if (code === 'KeyL') _seek(_phraseT(p + 1));
  if (code === 'KeyK') {
    _loop = _loop ? null : [_phraseT(p), _phraseT(p + 1)];
    flashJudge(_loop ? `BOUCLE m.${1 + p * PHRASE}–${(p + 1) * PHRASE}` : 'BOUCLE COUPÉE', '#FFE14D');
  }
  if (code === 'KeyI') { _god = !_god; flashJudge(_god ? 'INVINCIBLE' : 'VULNÉRABLE', '#FFE14D'); }
}

// ── ENTRÉES ──────────────────────────────────────────────────────────────────
function _setHold(bit, on) {
  const was = _hold;
  _hold = on ? _hold | bit : _hold & ~bit;
  if (_ended || _dodging) return;
  if (!was && _hold) pressFire();
  else if (was && !_hold) releaseFire(_raceT);
}

function _onKey(e) {
  const down = e.type === 'keydown';
  if (e.code === 'ArrowLeft'  || e.code === 'KeyA') _keys.left  = down;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') _keys.right = down;
  if (e.code === 'ArrowUp'    || e.code === 'KeyW') _keys.up    = down;
  if (e.code === 'ArrowDown'  || e.code === 'KeyS') _keys.down  = down;
  if (_ended || e.repeat) return;
  if (e.code === 'Escape' && down) { _setPaused(!_paused); return; }
  if (_paused) return;
  if (import.meta.env.DEV && down && ['KeyI', 'KeyJ', 'KeyK', 'KeyL'].includes(e.code)) _devKey(e.code);
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && down) _tryRoll();
  if (e.code === 'Space') _setHold(2, down);
}

function _onMouseMove(e) {
  _ret.x = _clamp(e.clientX / innerWidth * 2 - 1, -0.97, 0.97);
  _ret.y = _clamp(1 - e.clientY / innerHeight * 2, -0.95, 0.95);
}
function _onMouseDown(e) { if (e.button === 0 && !_paused) _setHold(1, true); }
function _onMouseUp(e)   { if (e.button === 0) _setHold(1, false); }
function _setPaused(on) {
  if (_ended || _paused === on) return;
  _paused = on;
  if (on) audioManager.pause(); else audioManager.resume();
  for (const k in _keys) _keys[k] = false;
  _setHold(7, false);
  renderer.domElement.style.cursor = on ? '' : 'none';
  showRailPause(on, () => _setPaused(false), () => { _setPaused(false); _end(true); });
}

function _onBlur() {
  for (const k in _keys) _keys[k] = false;
  _setHold(7, false);
}

function _tryRoll() {
  if (_rollCd > 0 || _ended) return;
  _rollDir = Math.sign(_inX) || _lastDir;
  _rollV   = _rollDir * ROLL_SPEED;
  _cR.setFromMatrixColumn(camera.matrixWorld, 0);
  _rollAx.set(_cR.dot(_right), _cR.y, _cR.dot(_fwd)).normalize();
  _rollT   = ROLL_T;
  _rollCd  = ROLL_CD;
  playTone(300, { dur: 0.3, vol: 0.1, type: 'sawtooth', to: 900, cutoff: 1500 });
}

function _readPad(gp, dt) {
  padMoveReticle(_ret, gp.axes[2] ?? 0, gp.axes[3] ?? 0, dt, PAD_AIM_MUL);
  _setHold(4, !!(gp.buttons[7]?.pressed || gp.buttons[5]?.pressed));
  const roll = !!(gp.buttons[4]?.pressed || gp.buttons[2]?.pressed);
  if (roll && !_gpRollWas) _tryRoll();
  _gpRollWas = roll;
}

// ── PARTIE ───────────────────────────────────────────────────────────────────
function _hit() {
  if (_god) return;
  if (_rollT > 0) {
    chargeSuper(DODGE_SUPER);
    flashJudge(T.dodge, '#9FF4FF');
    playTone(1200, { dur: 0.2, vol: 0.1, type: 'triangle', to: 1800 });
    return;
  }
  _hitCd = HIT_CD;
  if (absorbShield()) { flashRailNear(); playSfx('run-shield'); return; }
  combatPlayerHit(getPlayer().position);
  flashRailHit();
  playSfx('run-hit');
  _shake = 1.0;
  if (--_hp <= 0) _end();
}

// Drop du morceau (cue 'impact') : secousse et voile.
function _onImpactCue(cue) {
  if (_ended) return;
  _shake = Math.max(_shake, cue.shake ?? 1.3);
  if (cue.jolt) { _joltA = cue.jolt; _joltT = 0; }
  if (cue.flash) flashRailDrop(cue.flash); else flashRailBoost();
}

function _end(abandon = false) {
  if (_ended) return;
  _hold = 0;   // pas de salve au moment où le bilan s'ouvre
  _ended = true;
  const s      = combatStats();
  const defeat = abandon || _hp <= 0;   // abandon = défaite : fuir à 1 PV n'encaisse rien
  const perf   = defeat ? 0 : Math.min(PERF_CAP, s.points / getCircuit(_circuit).par);
  const { newScore } = defeat ? {} : submitRecord(_circuit, s.points, 0);
  if (newScore) playSfx('run-record');
  const gain    = Math.round(perf * BASE_DATA_RATE);
  const carbone = Math.round(perf * CARBONE_PER_PAR);
  addDataFlat(gain);
  if (carbone > 0) addMaterial('carbone', carbone);
  renderer.domElement.style.cursor = '';
  showRailResult({ defeat, points: s.points, s, perf, newScore, gain, carbone }, () => { isRailOver = true; });
}

// ── CHARGEMENT ───────────────────────────────────────────────────────────────
export function load() {
  _circuit = window._runnerCircuit ?? 0;
  _track   = TRACKS[_circuit];
  _track.init();
  _path    = _track.path();
  [atmosphere.fogColor, atmosphere.fogNear, atmosphere.fogFar] = _track.fog;
  _setCurve(_track.cues);
  initRailCam(_track.cues.camera, (bar, beat) => barToTime(_track.cues, bar, beat), _beatLen());
  initDecor(_track.cues.decor, (bar, beat) => barToTime(_track.cues, bar, beat), _beatLen());
  _loop = null; _god = false;
  lockDayTime(_track.day * CYCLE);

  isRailOver = false; _ended = false; _hintOff = false; _paused = false;
  _dist = 0; _raceT = 0; _elapsed = 0; _raceDur = getCircuit(_circuit).duration; _timeLeft = _raceDur;
  _durResolved = false; _audioClock = false;
  _hp = PLAYER_HP; _hitCd = 0; _shake = 0; _joltA = 0;
  _rollT = _rollCd = _rollV = 0; _rollDir = _lastDir = 1;
  _hold = 0; _gpRollWas = _gpStartWas = _gpDismissWas = false;
  for (const k in _keys) _keys[k] = false;
  _off.set(0, 0, 0); _offV.set(0, 0, 0); _rollAx.set(1, 0, 0); _inX = 0; _steer.set(1, 0); _steerUp = 0; _dodging = false;
  _ret.x = 0; _ret.y = 0.1;
  _a.copy(_path.getAt(8).pos);
  _fwd.copy(_a).sub(_path.getAt(-4).pos).setY(0).normalize();

  if (terrainMesh_) terrainMesh_.visible = false;
  setPortalsBlocked(true); setPortalsVisible(false);
  _savedFov = camera.fov; _savedFar = camera.far;
  camera.far = _track.far ?? camera.far;
  _speed = _speedAt(0);
  _fov = FOV_LO;
  initStreaks(_track.streaks);

  initCombat({
    root:     _track.root,
    lockRange: _track.lockRange,
    feel:     'horizons',   // le visuel de tir de la planche « Circuit Horizons » sur tous les circuits (19/11)
    onSuper:  () => { _shake = Math.max(_shake, 1.0); flashRailBoost(); },
    onImpact: () => { _shake = Math.max(_shake, 0.25); },
  });
  initFoes(_path, _track.roadHalf, _beatLen(), _distAt, _track.skin, _track.spread);
  initSetpieces(_path, _track.cues.decor, (bar, beat) => barToTime(_track.cues, bar, beat), _distAt, _beatLen());
  const boss = _track.boss;
  if (boss && _track.cues[boss.key]) {
    _track.hideCore?.();
    boss.init(_path, _track.cues[boss.key], (bar, beat) => barToTime(_track.cues, bar, beat), _beatLen(), _track.site?.());
  }
  _targets = [...foes, ...enemyBolts, ...(boss?.targets ?? []), ...(_track.targets ?? []).flat()];
  // Lancés au temps du morceau par la boucle, pas par CueManager : il ne tourne qu'avec l'audio.
  _foeCues = (_track.cues.foes ?? []).map(g => ({ ...g, t: barToTime(_track.cues, g.bar, g.beat) })).sort((x, y) => x.t - y.t);
  _foeIdx  = 0;
  const drop = _track.cues.cues.find(c => c.type === 'impact');
  _danceT = drop ? (drop.t ?? barToTime(_track.cues, drop.bar, drop.beat)) : 0;
  _noKick = _track.cues.noKick?.map(([a, z]) => [barToTime(_track.cues, a), barToTime(_track.cues, z)]) ?? null;
  _rumble = (_track.cues.rumble ?? []).map(([a, z, a0, a1]) => [barToTime(_track.cues, a), barToTime(_track.cues, z), a0, a1]);
  registerCueHandler('impact', _onImpactCue);
  initRailHUD();

  window.addEventListener('keydown', _onKey);
  window.addEventListener('keyup', _onKey);
  window.addEventListener('mousemove', _onMouseMove);
  window.addEventListener('mousedown', _onMouseDown);
  window.addEventListener('mouseup', _onMouseUp);
  window.addEventListener('blur', _onBlur);
  renderer.domElement.style.cursor = 'none';
}

export function unload() {
  window.removeEventListener('keydown', _onKey);
  window.removeEventListener('keyup', _onKey);
  window.removeEventListener('mousemove', _onMouseMove);
  window.removeEventListener('mousedown', _onMouseDown);
  window.removeEventListener('mouseup', _onMouseUp);
  window.removeEventListener('blur', _onBlur);
  renderer.domElement.style.cursor = '';
  if (_paused) { audioManager.resume(); _paused = false; }

  getPlayer().rotation.set(0, 0, 0);
  if (terrainMesh_) terrainMesh_.visible = true;
  setPortalsBlocked(false); setPortalsVisible(true);
  unlockDayTime();
  unregisterCueHandler('impact');
  disposeCombat();
  disposeFoes();
  disposeSetpieces();
  _track?.boss?.dispose();
  setBeatAmp(1);
  _targets = []; _foeCues = [];
  _track?.dispose();
  disposeRailHUD();
  disposeStreaks();
  camera.fov = _savedFov; camera.far = _savedFar;
  camera.up.set(0, 1, 0);
  camera.updateProjectionMatrix();
  _path = null; _track = null;
}

// Brouillard et ciel de la palette du décor : après updateDayNight (main.js), qui les réécrit à chaque image.
export function applyRailAtmosphere() {
  if (!_path) return;
  scene.fog.near = decor.near; scene.fog.far = decor.far;
  if (_track.cycle) {
    if (decor.tintK <= 0) return;
    scene.fog.color.lerp(decor.tint, decor.tintK);
    renderer.setClearColor(scene.fog.color);
    for (const k of ['botColor', 'midColor', 'topColor']) skyMat.uniforms[k].value.lerp(decor.tint, decor.tintK);
    return;
  }
  scene.fog.color.copy(decor.fog);
  scene.fog.near = decor.near; scene.fog.far = decor.far;
  renderer.setClearColor(decor.fog);
  skyMat.uniforms.botColor.value.copy(decor.fog);
  skyMat.uniforms.midColor.value.copy(decor.fog).multiplyScalar(0.5);
  skyMat.uniforms.topColor.value.copy(decor.fog).multiplyScalar(0.2);
  if (decor.skyK > 0) {
    skyMat.uniforms.midColor.value.lerp(_skyMid.copy(decor.fog).lerp(decor.sky, 0.6), decor.skyK);
    skyMat.uniforms.topColor.value.lerp(decor.sky, decor.skyK);
  }
  _track.atmosphere?.(decor);
}
const _skyMid = new THREE.Color();

// Rendu de l'image (main.js) : true si le rail l'a fait lui-même (le flou radial de l'autoroute des affiches d'Espace).
export function renderRail() { return !!_path && _circuit === 5 && renderAffiches(); }

// ── BOUCLE ───────────────────────────────────────────────────────────────────
export function animateRail(dt) {
  if (isRailOver || !_path) return;
  if (_ended) {
    const gp  = _pad();
    const any = gp ? gp.buttons.some(b => b?.pressed) : false;
    if (any && !_gpDismissWas) document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
    _gpDismissWas = any;
    return;
  }

  // L'audio se charge après load() : la durée vient du morceau dès qu'il tourne,
  // sinon du repli du circuit passé le délai (isPlaying : pas la durée du niveau précédent).
  // Start : pause, lue avant tout le reste (en pause, rien d'autre ne tourne).
  const gpS = !!_pad()?.buttons[9]?.pressed;
  if (gpS && !_gpStartWas) _setPaused(!_paused);
  _gpStartWas = gpS;
  if (_paused) return;
  _elapsed += dt;
  if (!_durResolved) {
    if (audioManager.isPlaying() && audioManager.getDuration() > 0) {
      _raceDur = audioManager.getDuration(); _audioClock = true; _durResolved = true;
    } else if (_elapsed > DUR_GRACE) _durResolved = true;
  }
  _raceT    = _audioClock ? audioManager.getCurrentTime() : _elapsed;
  if (_loop && _raceT >= _loop[1]) { _seek(_loop[0]); _raceT = _loop[0]; }
  _timeLeft = Math.max(0, _raceDur - _raceT);
  if (_timeLeft <= 0) { _end(); return; }
  // Au temps du morceau, pas au dt : une image lente ou un onglet en arrière-plan ne décale rien.
  _raceT = Math.max(0, _raceT);
  _speed = _speedAt(_raceT);
  _dist  = _distAt(_raceT);
  if (!_hintOff && _elapsed > HINT_T) { _hintOff = true; hideRailHint(); }

  // Décalage dans le cadre
  const gp = _pad();
  if (gp) _readPad(gp, dt);
  const ix = (gp ? _dz(gp.axes[0]) : 0) || (_keys.right - _keys.left);
  const iy = (gp ? -_dz(gp.axes[1]) : 0) || (_keys.up - _keys.down);
  _inX = ix;
  if (ix) _lastDir = Math.sign(ix);
  // Les axes de l'écran (image précédente) ramenés au repère du rail.
  _cR.setFromMatrixColumn(camera.matrixWorld, 0);
  _cU.setFromMatrixColumn(camera.matrixWorld, 1);
  _a.copy(_cR).multiplyScalar(ix).addScaledVector(_cU, iy);
  // Rien dans la profondeur de l'écran quand la caméra est presque à l'horizontale : en vue de côté, haut tenu
  // (le haut de l'écran penche de la plongée) faisait glisser la sonde en travers du rail sans qu'on le voie.
  // Les vues plongeantes (dessus) gardent haut = vers l'avant.
  _vh.setFromMatrixColumn(camera.matrixWorld, 2).setY(0);
  const hl = _vh.length(), kd = _clamp((hl - 0.8) / 0.15, 0, 1);
  if (kd > 0) { _vh.divideScalar(hl); _a.addScaledVector(_vh, -_a.dot(_vh) * kd); }
  const k = Math.min(1, dt * OFF_ACCEL);
  _offV.x += (_a.dot(_right) * OFF_SPEED - _offV.x) * k;
  _offV.y += (_a.y * OFF_SPEED - _offV.y) * k;
  _offV.z += (_a.dot(_fwd) * OFF_SPEED - _offV.z) * k;
  _rollV  *= Math.max(0, 1 - ROLL_FRIC * dt);
  _off.x = _clamp(_off.x + (_offV.x + _rollV * _rollAx.x) * dt, -OFF_X, OFF_X);
  _off.y = _clamp(_off.y + (_offV.y + _rollV * _rollAx.y) * dt, 0, OFF_Y);
  _off.z = _clamp(_off.z + (_offV.z + _rollV * _rollAx.z) * dt, -OFF_Z, OFF_Z);
  _rollT  = Math.max(0, _rollT - dt);
  _rollCd = Math.max(0, _rollCd - dt);
  _hitCd  = Math.max(0, _hitCd - dt);
  _shake  = Math.max(0, _shake - dt * 2.5);
  _joltT += dt;
  for (const [t0, t1, a0, a1] of _rumble) if (_raceT >= t0 && _raceT < t1) _shake = Math.max(_shake, a0 + (a1 - a0) * (_raceT - t0) / (t1 - t0));

  // Repère du rail. getAt renvoie des vecteurs partagés : copier avant le prochain appel.
  // Cap pris sur une corde (12 u) puis lissé : la tangente brute saute à chaque point du tracé.
  _center.copy(_path.getAt(_dist).pos);
  _a.copy(_path.getAt(_dist + 8).pos);
  _fwdTo.copy(_a).sub(_path.getAt(_dist - 4).pos).setY(0).normalize();
  _fwd.lerp(_fwdTo, Math.min(1, dt * 5)).normalize();
  _right.set(-_fwd.z, 0, _fwd.x);
  const yaw = Math.atan2(_fwd.x, _fwd.z);

  const player = getPlayer();
  player.position.copy(_center).addScaledVector(_right, _off.x).addScaledVector(_fwd, _off.z);
  player.position.y += RIDE_H + _off.y;
  player.rotation.set(-_offV.y * 0.025, yaw,
    -_offV.x * 0.03 - (_rollT > 0 ? _rollDir * Math.PI * 2 * (1 - _rollT / ROLL_T) : 0));
  _vel.copy(_fwd).multiplyScalar(_speed + _offV.z + _rollV * _rollAx.z).addScaledVector(_right, _offV.x + _rollV * _rollAx.x);
  _vel.y = _offV.y + _rollV * _rollAx.y;

  // Caméra : pose écrite autour de la sonde ; elle suit une part du décalage et glisse vers le réticule.
  const P = railCamAt(_raceT);
  // Esquive du boss : la caméra revient derrière la sonde, face à ce qui arrive (boss.view : 0 → 1).
  const dv = _track.boss?.view?.(_raceT) ?? 0;
  if (dv > 0) for (const k of POSE_KEYS) P[k] += ((POSES.behind[k] ?? 0) - P[k]) * dv;
  // Pose du boss (la Méduse, que la caméra suit) : son angle ramené à moins d'un demi-tour de celui des cues.
  const bp = _track.boss?.pose?.(_raceT, dt);
  if (bp?.w > 0) {
    bp.yaw += Math.round((P.yaw - bp.yaw) / 360) * 360;
    for (const k of POSE_KEYS) P[k] += (bp[k] - P[k]) * bp.w;
    if (bp.kick) _shake = Math.max(_shake, bp.kick);
  }
  // Rien à abattre pendant l'esquive : le réticule s'efface (retour du 08/11, plutôt qu'un message).
  _dodging = dv > 0 || !!_track.boss?.dodge?.();
  hideReticle(_dodging);
  // Vers la menace : lissé en vecteur, un groupe qui passe d'un côté à l'autre derrière
  // la sonde fait tourner le regard par l'arrière au lieu de lui faire faire le tour.
  // Seulement sur les poses de face : la vue arrière regarde déjà la meute.
  const sv = _track.steer?.() ?? null;
  const th = sv ? sv.yaw : threatAngle(_raceT), st = th === null ? 0 : -th * (sv ? 1 : STEER_K);
  _steer.lerp(_a2.set(Math.cos(st), Math.sin(st)), Math.min(1, dt * STEER_RATE));
  // Levé vers le haut : la caméra descend un peu et le point regardé monte d'autant.
  _steerUp += ((sv?.up ?? 0) - _steerUp) * Math.min(1, dt * STEER_RATE);
  if (_steerUp) { P.pitch -= _steerUp / D2R * 0.35; P.lookUp += Math.tan(_steerUp) * (P.look + P.dist); }
  const pt = P.pitch * D2R;
  const yw = P.yaw * D2R + Math.atan2(_steer.y, _steer.x) * _clamp(1 - Math.abs(P.yaw) / 90, 0, 1);
  _anchor.copy(_center).addScaledVector(_right, _off.x * CAM_FOLLOW).addScaledVector(_fwd, _off.z * CAM_FOLLOW);
  _anchor.y += RIDE_H + _off.y * CAM_FOLLOW;
  _h.copy(_fwd).multiplyScalar(Math.cos(yw)).addScaledVector(_right, -Math.sin(yw));   // horizontale, de la caméra vers la sonde
  _anchor.addScaledVector(_h, P.shift);
  _cam.copy(_anchor).addScaledVector(_h, -Math.cos(pt) * P.dist).addScaledVector(UP, Math.sin(pt) * P.dist);
  _look.copy(_anchor).addScaledVector(_h, P.look).addScaledVector(UP, P.lookUp);
  // Haut de l'image : penché vers l'avant quand la caméra plonge (vue de dessus sans à-coup).
  _upRef.copy(UP).multiplyScalar(Math.cos(pt)).addScaledVector(_h, Math.sin(pt));
  _view.copy(_look).sub(_cam).normalize();
  if (P.roll) _upRef.applyAxisAngle(_view, P.roll * D2R);
  _cR.crossVectors(_view, _upRef).normalize();
  _cU.crossVectors(_cR, _view);
  const pan = _clamp(Math.abs(P.look) / CAM_LOOK, 0.25, 1);
  _look.addScaledVector(_cR, _ret.x * AIM_PAN[0] * pan).addScaledVector(_cU, _ret.y * AIM_PAN[1] * pan);
  camera.position.copy(_cam);
  if (_shake > 0) {
    const s = _shake * _shake * 1.1;
    camera.position.x += (Math.random() - 0.5) * s;
    camera.position.y += (Math.random() - 0.5) * s;
    camera.position.z += (Math.random() - 0.5) * s;
  }
  // Secousse de sortie (champ `jolt` des cues impact) : oscillation amortie, assez lente pour
  // se voir quand le blanc du décollage s'efface (le tremblement de _shake meurt dessous).
  const jolt = _joltA * Math.exp(-_joltT * 1.4);
  if (jolt > 0.01) camera.position.addScaledVector(_cU, Math.sin(_joltT * 65) * jolt * 0.35);
  camera.up.copy(_upRef);
  camera.lookAt(_look);
  if (jolt > 0.01) camera.rotateZ(Math.sin(_joltT * 48 + 1) * jolt * 0.038);
  const ph   = Math.max(0, (_raceT - cueManager.getBeatOrigin()) * cueManager.getBPM() / 60);
  const kick = _noKick ? (_noKick.some(([a, z]) => _raceT >= a && _raceT < z) ? 0 : 1) : 1;
  const beat = cueManager.isBeatCalibrated() ? Math.pow(1 - (ph - Math.floor(ph)), 3) * kick : 0;
  const dance = _noKick ? kick : (_danceT > 0 ? _clamp(_raceT / _danceT, 0, 1) : 1) * _clamp((_raceDur - _raceT) / DANCE_FADE, 0, 1);
  setBeatAmp(dance);
  const sk = _clamp((_speed - SPEED_LO) / (SPEED_HI - SPEED_LO), 0, 1);
  _fov += (FOV_LO + (FOV_HI - FOV_LO) * sk - _fov) * Math.min(1, dt * 4);
  camera.fov = _fov + P.fov + beat * 2 + _shake * 6;
  camera.updateProjectionMatrix();
  // Le verrouillage projette les cibles avec cette caméra : sa matrice doit être celle de l'image.
  camera.updateMatrixWorld();
  _motion.copy(_fwd).negate().applyQuaternion(_invQ.copy(camera.quaternion).invert());   // le décor défile, vu de la caméra
  updateStreaks(camera, dt, sk, _motion);

  const routeHit = _track.update(dt, player.position, beat, _raceT, _dist);
  decorAt(_raceT);
  _track.road?.(_dist, decor.lit, decor.solid, decor.dens, decor.bands);
  if (_track.cycle) lockDayTime((((decor.day % 1) + 1) % 1) * CYCLE);
  if (_track.glow) setFloraGlow(_clamp(1 - decor.light, 0, 1));
  updateSetpieces(_dist, _raceT, beat, decor.a, decor.b, ph, _clamp(0.5 - _view.dot(_fwd), 0, 1));
  if (decor.changed) {
    _track.palette(decor);
    setStreakColors([decor.a, decor.b, _WHITE]);
    setFoeColors(decor.foes);
  }
  while (_foeIdx < _foeCues.length && _foeCues[_foeIdx].t <= _raceT) {
    const g = _foeCues[_foeIdx++];
    if (g.form !== 'clear') spawnFoes(g, g.t, _raceT);
    else if (_raceT - g.t < 0.5) for (const f of foes) { f.pend = false; killTarget(f); }   // pas au rattrapage d'un saut
  }
  const foeHit = updateFoes(dt, _raceT, player.position, _vel, _dist, beat, camera.position, ph, camera.quaternion);
  const bossHit = _track.boss?.targets.length ? _track.boss.update(dt, _raceT, _dist, player.position, _vel, beat) : false;
  const shot = updateCombat(dt, { now: _raceT, camera, origin: player.position, yaw, targets: _targets, beat: beat * dance, reticle: _ret });
  if (shot === 'near') {
    _shake = Math.max(_shake, 0.35);
    flashRailNear();
    playTone(420, { dur: 0.25, vol: 0.12, type: 'sawtooth', to: 70, cutoff: 900 });
  }
  if (_hitCd <= 0 && (shot === 'hit' || foeHit || bossHit || routeHit)) _hit();
  if (_ended) return;

  updateRailHUD(dt, { hp: _hp, hpMax: PLAYER_HP, timeLeft: _timeLeft, s: combatStats(), shieldKills: SHIELD_KILLS });
}
