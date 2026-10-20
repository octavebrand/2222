import * as THREE from 'three';
import { scene, camera, terrainMesh_, setWireframe, currentAtmosphere } from '../../world.js';
import { getPlayer } from '../../player.js';
import { upgrades, addDataFlat, getMultiplicateur, getTransmissionCount } from '../../idle.js';
import { triggerMonologue } from '../../monologue.js';
import { MONOLOGUES } from '../../dialogues.js';
import { setPortalsBlocked, setPortalsVisible } from '../../portals.js';
import { setDayTime, lockDayTime, unlockDayTime, CYCLE } from '../../sky.js';
import { initTrack,  disposeTrack,  circuitPath,  ROAD_HALF, updateTrackEdges  } from './track.js';
import { initTrack2, disposeTrack2, circuitPath2, ROAD_HALF2, updateTrack2Beat } from './track2.js';
import { initTrack4, disposeTrack4, circuitPath4, ROAD_HALF4, updateOceanCreature, updateOceanHazards,
         getInkK, touchesJelly, geyserLaunch, oceanGeysers } from './track4.js';
import { initTrack5, disposeTrack5, circuitPath5, ROAD_HALF5, checkRampLaunch, getWindPush, updateSandDrift, setDesertHeat, setOasisFraction } from './track5.js';
import { initTrack6, disposeTrack6, circuitPath6, ROAD_HALF6, checkCrestLaunch, checkPuddle, getPuddleDir, updateTrack6, updateSheep, checkSheep, crestK } from './track6.js';
import { initTrack7, disposeTrack7, circuitPath7, ROAD_HALF7, updateTrack7 } from './track7.js';
import { initTrack8, disposeTrack8, circuitPath8, ROAD_HALF8, updateTrack8, applyIslandAtmosphere } from './track8.js';
import { initCombat, disposeCombat, combatStats, pressFire, releaseFire, updateCombat, absorbShield,
         combatPlayerHit, chargeSuper, enemyBolts, SHIELD_KILLS } from '../railshooter/combat.js';
import { flashJudge } from '../railshooter/lockon.js';
import { fireBolt, dropMine } from '../railshooter/shots.js';
import { initDrones, disposeDrones, spawnWave, setWaveLevel, updateDrones, waveDrones } from '../railshooter/drones.js';
import { setRainFogControl, setRainDensity } from '../../rain.js';
import { initRaceCamera, updateRaceCamera, disposeRaceCamera } from './camera.js';
import { initRaceHUD, updateRaceHUD, disposeRaceHUD, flashHit, flashNearMiss, flashBoost,
         flashSteal, flashPickup, showRaceResult, setInkVeil, setShootHint, setSuperGauge, showCountdown,
         setAceBars, setPlayerHP, setBoostKey } from './hud.js';
import { playSfx, playTone, startSfxLoop, stopSfxLoop, setSfxLoopRate,
         startSfxLoopInstance, setSfxLoopVolume } from '../../audio/sfx.js';
import { registerCueHandler, unregisterCueHandler, cueManager } from '../../audio/CueManager.js';
import { initObstacles, updateObstacles, checkCollision, getNearObstacle, checkBoostMark, disposeObstacles, flashPalette, setObstacleDensity } from './obstacles.js';
import { getCircuit, submitRecord } from './circuits.js';
import { initChargers, updateChargers, disposeChargers } from './boost.js';
import { initOceanSpores, updateOceanSpores, disposeOceanSpores, scatterSpores,
         setOpponentCount, getMySpores, getOppCounts, getRank,
         keepAllowance, showSporeResult, stealFromOpponent, stealFromPlayer,
         getLeaderOpp, dropFromOpponent, setSporeHaloFog } from './oceanSpores.js';
import { audioManager } from '../../audio/AudioManager.js';

export const atmosphere = { fogColor: 0x050508, fogNear: 14, fogFar: 48 };
export function heightFn() { return 0; }
export function swapTrees() {}

const BASE_DATA_RATE = 5000;   // gain d'une course pile au niveau du par, sans upgrade
const RATE_PER_TX    = 0.35;   // +35% de gain par transmission déjà faite (plafonnées à 10)
const PERF_CAP       = 2.0;    // borne haute de la performance normalisée
const DUR_GRACE      = 3;      // délai max d'attente du décodage audio avant de retomber sur le repli
// Mode tir : les quatre rivaux sont des « as » ennemis. Ils tiennent la route
// devant le joueur et l'attaquent chacun à leur façon, toujours de face (une
// menace venue de derrière est invisible depuis la caméra de course). Abattus,
// ils ne reviennent pas : les abattre tous, c'est gagner (choix du 14/10 — avant,
// ils réapparaissaient et faisaient une course à part : 3e après en avoir
// détruit chacun 8 fois).
const ACE_HP         = 32;     // ~4 salves pleines : 8 verrous max sur une même cible
const ACE_VALUE      = 300;    // points de l'impact qui l'abat (× salve × chaîne)
const ACE_LEADS      = [48, 56, 40, 70];   // distance tenue devant le joueur
const ACE_CD         = [4.5, 3.2, 9.0, 3.0];   // rouge rafale, bleu mine, vert charge, jaune tir
const ACE_FIRE_MIN   = 25;     // plus près, ils ne tirent pas : le tir arriverait trop vite
const ACE_HURT       = 0.6;    // sous la moitié de leur vie, ils attaquent plus souvent (cd × 0.6)
const GREEN_WARN     = 1.2;    // le vert clignote avant de se rabattre sur le joueur…
const GREEN_CHARGE   = 2.0;    // …puis freine et vise sa voie pendant ce temps
const YELLOW_SHIELD  = [7, 2.5];   // le jaune lève un bouclier toutes les 7 s, pour 2,5 s
const PLAYER_HP      = 8;
const SHOOT_HIT_SLOW = 0.6;    // vitesse conservée après un coup (la coque est déjà la vraie sanction)
const VICTORY_MULT   = [1.5, 2.0];   // points × 1.5 à 2 selon le temps restant au moment de la victoire
// Décompte de départ, tous circuits : 3, 2, 1, GO (s après le chargement — la
// 1re marche laisse passer le fondu d'entrée). Appuyer sur accélérer à ±120 ms
// du GO = départ parfait, en boost.
const COUNT_STEPS    = [0.8, 1.6, 2.4, 3.2];
const COUNT_END      = COUNT_STEPS[COUNT_STEPS.length - 1];
const START_WIN      = 0.12;
// Départ parfait : élan + surchauffe brève, pas le boost complet (2,6 s à 128 %),
// jugé trop fort le 14/10.
const START_SPEED_K  = 0.7;    // × vitesse max
const START_OVER     = 1.5;    // s de surchauffe (plafond 110 %)
// Tonique des notes d'impact, par circuit (analyse des morceaux du 14/10) :
// forest-circuit en sol mineur, desert-circuit en do mineur, space-circuit en mi mineur.
const SALVO_ROOT     = { 1: 392.0, 3: 261.63, 5: 329.63 };
const KILL_BOOST     = 0.05;   // circuit aux tours avec drones : 20 drones = une jauge de boost (à 10, le boost tombait toutes les 5 s et faisait les tours)
const PROJ_SLOW      = 0.40;   // vitesse conservée après un tir encaissé
const JELLY_STUN     = 0.5;    // secondes sans contrôle après une méduse
const JELLY_SLOW     = 0.5;    // vitesse conservée après une méduse
const JELLY_DROP     = 2;
const GEYSER_FORCE   = 14;     // apex ≈ 4.5u, la hauteur de l'appât
const GEYSER_KICK    = 16;     // éjection latérale (u/s) quand on le prend sur le bord
const CHARGE_PER_PAD = 0.20;   // 5 chargeurs pour une jauge pleine
const BOOST_TIME     = 2.6;    // durée du boost déclenché
const BOOST_CHARGES  = 3;      // jauge triple : elle continue de charger tant qu'on n'utilise pas le boost (14/10)
const BOOST_OVER     = 1.28;   // plafond de vitesse pendant le boost
const SPEED_START     = 8;    // plancher absolu — l'upgrade startSpeedLevel s'ajoute par-dessus
const SPEED_MAX       = 42;   // vitesse de base (sans upgrades)
const SPEED_K_BOOST   = 0.22;  // accélération avec Z/↑ (asymptotique)
const BRAKE_FORCE     = 28;
const FRICTION        = 12;    // décélération sans input (u/s²)
const TURN_RATE     = 3.2;   // rad/s de rotation (vitesse basse)
const TURN_SPEED_K  = 0.022; // réduction du turn rate avec la vitesse
const BORDER_SLOW   = 14.4;  // perte de vitesse/s au bord (était 16, -10% — trop punitif)
const SPEED_MIN_BRAKE = SPEED_START;
const DASH_FRICTION = 9;     // retour à zéro du latéral quand on relâche
// Tonneau d'esquive (circuits avec tir, Shift / B manette) : bond latéral + invulnérabilité.
// Un coup qui tombe pendant le tonneau est une esquive parfaite : il charge la surcharge.
const ROLL_SPEED    = 40;    // u/s de latéral au départ (≈ 4 u parcourus, DASH_FRICTION fait le reste)
const ROLL_T        = 0.35;  // s d'invulnérabilité
const ROLL_CD       = 1.0;
const DODGE_SUPER   = 0.1;   // surcharge gagnée par esquive parfaite
const OPP_COLORS    = [0xFF2200, 0x0066FF, 0x00FF99, 0xFFAA00];
// Nettement sous la vitesse max du joueur : en mode spores il quitte la ligne
// en permanence, un adversaire à 90% était imbattable.
const OPP_SPEEDS    = [0.62, 0.68, 0.74, 0.80];
const JUMP_FORCE    = 8;
const RAMP_FORCE    = 13;    // lancement auto sur une crête de dune (circuit Désert)
const CREST_FORCE   = 7;     // lancement auto sur une bosse de crête (circuit Madère) — pas de boost, juste l'air
const SLOPE_UP_K    = 24;    // u/s² perdus par unité de pente en montée (Madère) — 5% de pente ≈ -5 u/s à l'équilibre
const SLOPE_DOWN_K  = 38;    // u/s² gagnés par unité de pente en descente
const DESCENT_OVER  = 1.07;  // plafond de vitesse en descente, × dynMax
const AQUA_TIME     = 1.1;   // durée de l'aquaplaning après une flaque
const AQUA_KICK     = 10;    // poussée latérale initiale (u/s)
const ENGINE_RATE_MIN = 0.6; // pitch moteur au ralenti (run-engine.mp3 = pitch "moyen", donné à 1.0)
const ENGINE_RATE_MAX = 1.6; // pitch moteur à la vitesse max du run (dynMax, upgrades incluses)
const ENGINE_OPP_VOL  = 0.045; // volume max d'un adversaire (était 0.12 — 4 adversaires
                                // simultanés proches noyaient la musique, cf retour 27/09)
const ENGINE_OPP_NEAR = 3;    // en dessous : volume plein
const ENGINE_OPP_FAR  = 40;   // au-delà : inaudible
const BEAT_BOUNCE     = 1.3; // saut vertical de la bille joueur/adversaires sur chaque kick réel (était 0.22 puis 0.65)
const SLOWMO_FACTOR   = 0.35; // one-off 7 : facteur appliqué au dt de jeu pendant le wind-up avant un drop
const SHOCKWAVE_LIFE  = 0.6;  // one-off 5 : durée de vie de l'anneau, secondes

// Arc lisse pour le saut sur le beat — sin(phase*PI) monte et redescend en
// douceur (dérivée nulle aux deux bords, comme une vraie trajectoire de
// saut), contrairement à beatPulse (pow(1-phase,3)) qui pique sec puis
// retombe : bon pour un flash/FOV, pas pour un mouvement qu'on veut "smooth"
// (retour utilisateur 28/09).
function _beatBounce() {
  return cueManager.isBeatCalibrated() ? Math.sin(cueManager.getBeatPhase() * Math.PI) : 0;
}
const JUMP_CEIL     = 5.0;   // plafond invisible — évite de s'élever indéfiniment avec multi-sauts
const GRAVITY_NORM  = -22;
const GRAVITY_GLIDE = -4;
const GLIDE_MAX     = -1.2;

export let isRaceOver = false;

let _speed        = 0;
let _playerDist   = 0;   // distance projetée sur le path (score / laps)
let _px = 0, _pz = 0;   // position world libre du joueur
let _pYaw         = 0;   // cap du joueur (radians)
let _dashVX       = 0;

let _vehicleY     = 0;   // absolute world Y of the vehicle
let _vehicleVY    = 0;   // vertical velocity
let _onGround     = true;
let _jumpsLeft    = 1;
let _aquaT        = 0;   // aquaplaning restant (Madère) : direction peu mordante, latéral qui persiste
let _slopeDown    = false; // en descente sur la frame précédente (Madère) : autorise de dépasser dynMax
let _hitCooldown      = 0;
let _nearMissCooldown = 0;
let _lastNearObs = null; // un near-miss par obstacle : longer un cube en farmait un toutes les 0,4 s
let _nearMissFlash    = 0;
let _boostFlash       = 0;
let _boostOverclock   = 0;  // timer overclock (+10% speed pendant 2s après boost pad à vitesse max)
let _elapsed          = 0;
let _comboCount       = 0;  // near-miss consécutifs sans collision
let _shieldActive     = false;
let _lapCount         = 0;
let _prevLapIdx   = 0;
let _raceDur      = 0;   // durée de la course = durée du morceau du circuit
let _durResolved  = false;
let _audioClock   = false;
let _raceT        = 0;   // temps de course, aligné sur le morceau
let _timeLeft     = 0;
let _lapStartT    = 0;   // _raceT au passage de la ligne, pour le chrono au tour
let _bestLap      = 0;
let _sporeMode    = false;
let _sporeCount   = 0;
const _vel        = { x: 0, z: 0 };
let _circuit      = 0;
let _path         = null;
let _roadHalf     = ROAD_HALF;
let _playerLight  = null;
let _opponents    = [];
let _shake        = 0;
let _wireframeLocked = false; // true une fois le vrai drop wireframe passé — les
                               // teasers ('wireframeBlink') ne doivent plus l'éteindre après ça
let _beatBounceOn    = false; // le saut sur le beat ne démarre qu'au 1er drop, pas dès le départ de la course
// Amplitude du saut : fond d'un plein (au drop) vers un plancher au fil du
// temps jusqu'au prochain drop — cf cue.bounceFadeTo/bounceFadeDur dans
// _onImpactCue. Si cue.bouncePeak est fourni, forme "vallée" plutôt que
// fondu simple : plein → plancher sur la 1re moitié du temps, PUIS plancher
// → peak (généralement plus haut que le plein normal) sur la 2e moitié, pour
// arriver déjà haut à l'approche du prochain drop plutôt que de retomber au
// plancher jusqu'au bout. bouncePeak absent (`null`) = ancien comportement,
// fondu simple sur toute la durée (cf drop2→drop3 de neon-circuit.js, pas de
// vallée demandée là).
let _bounceAmpStart  = BEAT_BOUNCE;
let _bounceAmpFloor  = BEAT_BOUNCE;
let _bounceAmpDur    = 0;
let _bounceAmpT0     = 0;
let _bounceAmpPeak   = null;
let _slowmoT     = 0;   // one-off 7 : temps réel restant de wind-up, décompté en dt réel (pas ralenti)
let _shockwaves  = [];  // one-off 5 : { mesh, t, life }

// Désert : le morceau pilote ciel, tempête, teinte du décor, densité de
// cactus/plots et nombre d'oasis via des cues 'desertPhase' — chaque clé glisse
// de sa valeur courante vers la cible en `duration` s (0 = saut immédiat).
const DESERT_START = { sky: 0.18, storm: 0.15, heat: 0, cactus: 0.6, boost: 0.5, oasis: 0.4 };
let _ph            = {};
let _windCalmUntil = 0;  // 'desertCalm' : le vent tombe à zéro jusqu'à ce temps de course
let _windGate      = 1;

function _currentBounceAmp() {
  if (_bounceAmpDur <= 0) return _bounceAmpStart;
  const elapsed = _raceT - _bounceAmpT0;
  if (_bounceAmpPeak == null) {
    const p = Math.min(1, Math.max(0, elapsed / _bounceAmpDur));
    return _bounceAmpStart + (_bounceAmpFloor - _bounceAmpStart) * p;
  }
  const half = _bounceAmpDur / 2;
  if (elapsed <= half) {
    const p = Math.min(1, Math.max(0, elapsed / half));
    return _bounceAmpStart + (_bounceAmpFloor - _bounceAmpStart) * p;
  }
  const p = Math.min(1, Math.max(0, (elapsed - half) / half));
  return _bounceAmpFloor + (_bounceAmpPeak - _bounceAmpFloor) * p;
}
let _shootMode    = false;
let _combatOn     = false;   // rail shooter actif : circuit de tir, ou drones sur un circuit aux tours
let _rollT = 0, _rollCd = 0, _rollDir = 1, _lastTurn = 1;
let _goRaceT      = 0;       // temps du morceau au GO : chrono des courses aux tours contre la montre
let _hp           = PLAYER_HP;
let _acesDown     = 0;
let _victoryT     = -1;   // > 0 : victoire acquise, la course s'arrête à 0 (le temps de voir l'explosion)
let _playerLat    = 0;    // décalage latéral du joueur sur la route (pour la charge du vert)
const _minePos    = new THREE.Vector3();
let _countT       = 0;
let _countStep    = -1;
let _goAt         = 0;   // performance.now() au GO
let _accelPressAt = -1e9;
let _startJudged  = false;
let _targets      = [];  // rivaux + drones + tirs ennemis, mêmes objets que dans leurs modules
let _endLaps      = 0;   // > 0 : la course s'arrête à ce nombre de tours
let _leading      = false;
let _leaderOpp    = -1;  // adversaire qui mène (circuit Océan), -1 = le joueur
let _stunT        = 0;   // paralysie méduse : plus aucun contrôle
let _jellyCd      = 0;
let _inkOn        = false;
let _boostGauge   = 0;   // 0 → BOOST_CHARGES : chaque unité pleine = un boost en réserve
let _boostTime    = 0;   // temps de boost restant
const _tmpCol     = new THREE.Color();

const _keys = { left: false, right: false, up: false, down: false, space: false };
let _gpAWas = false, _gpStWas = false, _gpXWas = false, _gpRTWas = false, _gpLTWas = false, _gpDismissWas = false;
let _raceEnded = false;

function _onKey(e) {
  const down = e.type === 'keydown';
  if (e.code === 'ArrowLeft'  || e.code === 'KeyA') _keys.left  = down;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') _keys.right = down;
  if (e.code === 'ArrowUp'   || e.code === 'KeyW') {
    if (down && !_keys.up) _accelPressAt = performance.now();
    _keys.up = down;
  }
  if (e.code === 'ArrowDown' || e.code === 'KeyS') _keys.down = down;
  // Tout au clavier (14/10, après l'essai souris/trackpad, refusé : trop
  // contre-intuitif). Circuits avec tir : Espace maintenu verrouille, relâché
  // tire ; Shift = tonneau d'esquive ; A = boost. Ailleurs : Espace = saut,
  // Shift ou A = boost. A = position physique KeyQ (le KeyA physique est le Q
  // de direction en AZERTY).
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && down && !e.repeat) {
    if (_combatOn) _tryRoll(); else _tryBoost();
  }
  if (e.code === 'KeyQ' && down && !e.repeat) _tryBoost();
  if (e.code === 'Space') {
    if (_combatOn) { if (down && !e.repeat) _startLock(); else if (!down) _fireLocks(); }
    else {
      _keys.space = down;
      if (down && _jumpsLeft > 0 && _countT >= COUNT_END) { _vehicleVY = JUMP_FORCE; _onGround = false; _jumpsLeft--; }
    }
  }
  if (e.code === 'Escape' && down) _endRace(true);
}

// Un circuit Espace ralenti (× 0.88) pour laisser le temps de lire a été essayé
// et retiré le 14/10 : la baisse de vitesse se sentait trop.
function _dynMax() {
  return SPEED_MAX + upgrades.runnerSpeed * 4;
}

function _tryRoll() {
  if (_rollCd > 0 || _countT < COUNT_END || _raceEnded) return;
  const steer = (_keys.right ? 1 : 0) - (_keys.left ? 1 : 0);
  _rollDir = steer || _lastTurn;
  _dashVX  = _rollDir * ROLL_SPEED;
  _rollT   = ROLL_T;
  _rollCd  = ROLL_CD;
  playTone(300, { dur: 0.3, vol: 0.1, type: 'sawtooth', to: 900, cutoff: 1500 });
}

function _tryBoost() {
  if (_boostGauge < 1 || _boostTime > 0) return;
  _boostGauge -= 1;
  _boostTime  = BOOST_TIME;
  flashBoost();
  _shake = 0.6;
}

function _startLock() { if (!_raceEnded) pressFire(); }
function _fireLocks() { if (!_raceEnded) releaseFire(_raceT); }

// Tir ennemi ou kamikaze : même sanction que la créature de l'Océan. Le
// bouclier gagné en course passe avant celui acheté au shop.
// Couche rail shooter : drones, salves, tirs ennemis — circuit de tir comme
// circuit aux tours avec drones. _hitCooldown est décompté par la branche de
// collision du circuit, avant cet appel.
function _updateCombatLayer(dt, player) {
  // Phase du temps sur l'horloge de course (= celle du morceau quand il joue) :
  // getBeatPhase lit l'audio et resterait figé tant que le circuit n'a pas de mp3.
  // Pas de pulsation sans grille calibrée (Désert, tempo changeant) : un pulse
  // sur le 120 BPM de repli serait pire que rien.
  const ph   = (_raceT - cueManager.getBeatOrigin()) * cueManager.getBPM() / 60;
  const beat = cueManager.isBeatCalibrated() ? Math.pow(1 - (ph - Math.floor(ph)), 3) : 0;
  if (_circuit === 5) updateTrack7(dt, player.position, beat);
  const droneHit = updateDrones(dt, _raceT, player.position, _vel, _playerDist, beat, _speed);
  // Toujours mis à jour (les projectiles avancent), même pendant l'invulnérabilité.
  const shotMe = updateCombat(dt, { now: _raceT, camera, origin: player.position, yaw: _pYaw, targets: _targets, beat });
  if (shotMe === 'near') {
    _shake = Math.max(_shake, 0.35);
    flashNearMiss();
    playTone(420, { dur: 0.25, vol: 0.12, type: 'sawtooth', to: 70, cutoff: 900 });
  }
  if (_hitCooldown <= 0 && (shotMe === 'hit' || droneHit)) _hitPlayer();
}

function _hitPlayer() {
  if (_rollT > 0) {
    chargeSuper(DODGE_SUPER);
    flashJudge('ESQUIVE', '#9FF4FF');
    playTone(1200, { dur: 0.2, vol: 0.1, type: 'triangle', to: 1800 });
    return;
  }
  _hitCooldown = 1.5;
  const earned = absorbShield();
  if (earned || _shieldActive) {
    if (!earned) { _shieldActive = false; upgrades.shieldRuns = Math.max(0, upgrades.shieldRuns - 1); }
    flashNearMiss();
    playSfx('run-shield');
    return;
  }
  _speed = Math.max(SPEED_START, _speed * SHOOT_HIT_SLOW);
  _dashVX = 0;
  combatPlayerHit(getPlayer().position);
  if (!_shootMode) _comboCount = 0;   // circuit aux tours : un tir encaissé casse le combo near-miss
  else if (--_hp <= 0) { flashHit(); playSfx('run-hit'); _endRace(); return; }
  flashHit();
  playSfx('run-hit');
  _shake = 1.0;
}

function _projectOnPath(px, pz) {
  const STEP = 1.5, BACK = 12, FWD = 50;
  let best = _playerDist, bestD2 = Infinity;
  for (let off = -BACK; off <= FWD; off += STEP) {
    const { pos } = _path.getAt(_playerDist + off);
    const dx = px - pos.x, dz = pz - pos.z;
    const d2 = dx*dx + dz*dz;
    if (d2 < bestD2) { bestD2 = d2; best = _playerDist + off; }
  }
  return best;
}

function _initOpponents() {
  _disposeOpponents();
  const dynMax = _dynMax();
  for (let i = 0; i < OPP_COLORS.length; i++) {
    const col  = OPP_COLORS[i];
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.8, 12, 10),
      new THREE.MeshBasicMaterial({ color: col })
    );
    // Halo additif plutôt qu'un PointLight par adversaire : quatre lumières de
    // plus feraient ramer (cf. CLAUDE.md), et de loin seul le halo se voit.
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(1.9, 10, 8),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.26,
        depthWrite: false, blending: THREE.AdditiveBlending })
    );
    mesh.add(halo);
    scene.add(mesh);
    // dist=0 : même ligne de départ que le joueur ; side = offset latéral pour les espacer
    // kind/pos/alive/hull/onHit/onKill : interface de cible du rail shooter (railshooter/combat.js).
    const side = (i - (OPP_COLORS.length - 1) / 2) * 2.6;
    const opp = { dist: 0, speed: SPEED_START, baseSpeed: dynMax * OPP_SPEEDS[i],
      side, mesh, halo, col, bumpCd: 0, flash: 0, jellyCd: 0,
      kind: 'opp', pos: mesh.position, alive: true, hull: ACE_HP, value: ACE_VALUE,
      // as (mode tir) : voie mouvante, attaques, bouclier du jaune
      sideNow: side, wave: 0, groundY: 0, atk: ACE_CD[i] + i * 0.7, burst: 0, burstT: 0,
      warn: 0, charge: 0, immune: false, shieldT: 0, shieldCd: 4 };
    opp.onHit  = () => flashOpponent(i);
    opp.onKill = () => {
      mesh.visible = false;
      setSfxLoopVolume(`run-engine-opp${i}`, 0);
      _spawnShockwave(mesh.position, col);
      flashBoost();
      playSfx('obs-mort', 0.8);
      _slowmoT = 0.35;
      _acesDown++;
      showCountdown(`AS ABATTU · ${_acesDown}/${_opponents.length}`, true);
      if (_acesDown === _opponents.length) _victoryT = 1.4;
    };
    _opponents.push(opp);
    // Volume à 0 : la 1re frame de _updateOpponents calera le vrai niveau
    // selon la distance, pas besoin d'un blip audible avant ça.
    startSfxLoopInstance(`run-engine-opp${i}`, 'run-engine', 0);
  }
}

export function flashOpponent(i) {
  if (_opponents[i]) _opponents[i].flash = 0.35;
}

// As (mode tir) : tient sa distance devant le joueur et zigzague sur la route ;
// en charge, le vert se laisse rattraper et vise la voie du joueur.
function _paceAce(opp, i, dt, dynMax) {
  const ahead = opp.dist - _playerDist;
  const lead  = opp.charge > 0 ? -8 : ACE_LEADS[i];
  const want  = Math.max(4, Math.min(dynMax * 1.25, _speed + (lead - ahead) * 0.9));
  opp.speed  += (want - opp.speed) * Math.min(1, dt * 2);
  opp.wave   += dt;
  const target = opp.charge > 0 ? -_playerLat : opp.side + Math.sin(opp.wave * 0.6 + i * 1.7) * _roadHalf * 0.45;
  opp.sideNow += (target - opp.sideNow) * Math.min(1, dt * (opp.charge > 0 ? 3 : 1.2));
}

const _aceV = { x: 0, z: 0 };
function _aceVel(opp) {
  const { tan } = _path.getAt(opp.dist);
  _aceV.x = tan.x * opp.speed; _aceV.z = tan.z * opp.speed;
  return _aceV;
}

// Une attaque par as, toujours lancée de devant le joueur.
function _aceAttack(opp, i, dt) {
  const p     = getPlayer().position;
  const hurt  = opp.hull < ACE_HP / 2 ? ACE_HURT : 1;
  const front = opp.dist - _playerDist > ACE_FIRE_MIN;
  opp.atk -= dt;
  if (i === 0) {                         // rouge : rafales de trois
    if (opp.burst > 0) {
      opp.burstT -= dt;
      if (opp.burstT <= 0) { opp.burst--; opp.burstT = 0.22; fireBolt(opp.pos, p, _vel, opp.col, _aceVel(opp), true); }
    } else if (opp.atk <= 0 && front) { opp.atk = ACE_CD[0] * hurt; opp.burst = 3; opp.burstT = 0; }
  } else if (i === 1) {                  // bleu : mines posées sur la route
    if (opp.atk <= 0 && front) {
      opp.atk = ACE_CD[1] * hurt;
      dropMine(_minePos.set(opp.pos.x, opp.groundY + 0.9, opp.pos.z), opp.col);
    }
  } else if (i === 2) {                  // vert : clignote, puis se rabat pour percuter
    if (opp.charge > 0) {
      opp.charge -= dt;
      if (opp.charge <= 0) opp.atk = ACE_CD[2] * hurt;
    } else if (opp.warn > 0) {
      opp.warn -= dt;
      opp.flash = 0.35 * (Math.sin(opp.warn * 40) > 0 ? 1 : 0.3);
      if (opp.warn <= 0) opp.charge = GREEN_CHARGE;
    } else if (opp.atk <= 0 && front) {
      opp.warn = GREEN_WARN;
      playTone(880, { dur: 0.5, vol: 0.08, type: 'square', to: 220, cutoff: 2000 });
    }
  } else {                               // jaune : tir simple + bouclier (les missiles ricochent)
    if (opp.immune) {
      opp.shieldT -= dt;
      if (opp.shieldT <= 0) { opp.immune = false; opp.halo.scale.setScalar(1); opp.halo.material.color.setHex(opp.col); }
    } else if ((opp.shieldCd -= dt) <= 0) {
      opp.immune = true; opp.shieldT = YELLOW_SHIELD[1]; opp.shieldCd = YELLOW_SHIELD[0] * hurt;
      opp.halo.scale.setScalar(1.7); opp.halo.material.color.setHex(0xFFFFFF);
    }
    if (opp.atk <= 0 && front) { opp.atk = ACE_CD[3] * hurt; fireBolt(opp.pos, p, _vel, opp.col, _aceVel(opp), true); }
  }
}

function _updateOpponents(dt) {
  if (!_path) return;
  const player = getPlayer();
  const dynMax = _dynMax();
  for (let i = 0; i < _opponents.length; i++) {
    const opp = _opponents[i];
    if (!opp.alive) continue;   // un as abattu ne revient pas ; hors mode tir personne n'est abattu
    opp.bumpCd = Math.max(0, opp.bumpCd - dt);

    if (_shootMode) _paceAce(opp, i, dt, dynMax);
    else {
      // Élastique symétrique : ils ralentissent aussi quand ils mènent, pour que le
      // peloton reste autour du joueur. Sans ça il n'y a jamais de contact.
      const gap = _playerDist - opp.dist;
      const rb  = Math.tanh(gap / 150) * 0.60;
      opp.speed += (opp.baseSpeed * (1 + rb) - opp.speed) * Math.min(1, dt * 0.5);
    }
    opp.dist += opp.speed * dt;

    const { pos, right } = _path.getAt(opp.dist);
    opp.groundY = pos.y;
    opp.mesh.position.copy(pos).addScaledVector(right, -(_shootMode ? opp.sideNow : opp.side));
    opp.mesh.position.y += 0.6 + (_beatBounceOn ? _beatBounce() * _currentBounceAmp() : 0);

    // Moteur positionné : volume selon la distance au joueur, pitch selon la
    // vitesse propre de l'adversaire — même mapping que le moteur du joueur.
    const dEngine = opp.mesh.position.distanceTo(player.position);
    const volT    = Math.max(0, Math.min(1, (dEngine - ENGINE_OPP_NEAR) / (ENGINE_OPP_FAR - ENGINE_OPP_NEAR)));
    setSfxLoopVolume(`run-engine-opp${i}`, ENGINE_OPP_VOL * (1 - volT));
    const oppT = Math.max(0, Math.min(1, (opp.speed - SPEED_START) / (dynMax - SPEED_START)));
    setSfxLoopRate(`run-engine-opp${i}`, ENGINE_RATE_MIN + oppT * (ENGINE_RATE_MAX - ENGINE_RATE_MIN));

    if (_shootMode && dt > 0) _aceAttack(opp, i, dt);

    if (opp.flash > 0) {
      opp.flash -= dt;
      const t = Math.max(0, opp.flash / 0.35);
      opp.mesh.material.color.setHex(0xFFFFFF).lerp(_tmpCol.setHex(opp.col), 1 - t);
      opp.mesh.scale.setScalar(1 + t * 0.7);
    } else if (opp.mesh.scale.x !== 1) {
      opp.mesh.material.color.setHex(opp.col);
      opp.mesh.scale.setScalar(1);
    }

    // dt = 0 pendant le décompte : côte à côte sur la ligne, ils se « percutaient » avant le départ.
    if (dt === 0 || opp.bumpCd > 0 || opp.mesh.position.distanceTo(player.position) > 3.4) continue;
    opp.bumpCd = 0.8;
    // Mode tir : percuter un as (la charge du vert), c'est encaisser un coup.
    if (_shootMode) { if (_hitCooldown <= 0) _hitPlayer(); continue; }
    // Le dash, ou arriver plus vite que lui, gagne le contact. C'est ce qui donne
    // enfin un rôle au dash et une raison de chasser les adversaires.
    // Le boost gagne toujours le contact : c'est ce qui en fait un outil de vol
    // et pas juste un accélérateur, sur un circuit où le score est en spores.
    const iWin = _boostTime > 0 || Math.abs(_dashVX) > 8 || _speed > opp.speed + 3;
    if (_sporeMode) {
      if (iWin) { if (stealFromOpponent(i, _boostTime > 0 ? 5 : 3) > 0) { flashOpponent(i); flashBoost(); _shake = 0.5; } }
      else      { if (stealFromPlayer(i, 2)   > 0) { flashSteal(); _shake = 0.7; } }
    }
    if (iWin) { opp.speed = Math.max(0, opp.speed - 8); }
    else      { _speed = Math.max(0, _speed - 6); flashHit(); }
  }
}

function _disposeOpponents() {
  _opponents.forEach((o, i) => {
    o.mesh.geometry.dispose(); o.mesh.material.dispose();
    o.halo.geometry.dispose(); o.halo.material.dispose();
    scene.remove(o.mesh);
    stopSfxLoop(`run-engine-opp${i}`);
  });
  _opponents = [];
}

// Décompte : la boucle tourne avec dt = 0 (animateRunner), donc tout se place
// — rivaux sur la ligne, décor, fond — sans que rien bouge. Sauter la boucle
// laissait les rivaux et les drones empilés à l'origine du monde (retour 14/10).
// Le morceau, lui, tourne déjà : la course reste calée sur sa durée.
function _countdown(dt) {
  _countT += dt;
  const step = COUNT_STEPS.findLastIndex(t => _countT >= t);
  if (step !== _countStep) {
    _countStep = step;
    const go = step === COUNT_STEPS.length - 1;
    if (step >= 0) {
      showCountdown(go ? 'GO !' : String(COUNT_STEPS.length - 1 - step), go);
      playTone(go ? 880 : 440, { dur: go ? 0.5 : 0.16, vol: 0.18, type: 'square', cutoff: 3000 });
    }
    if (go) {
      _goAt = performance.now();
      _speed = SPEED_START + upgrades.startSpeedLevel * 2.5;
      _goRaceT = _lapStartT = _raceT;   // le chrono et le 1er tour partent au GO, pas au chargement
    }
  }
}

function _getComboMultiplier(n) {
  if (n >= 10) return 3.0;
  if (n >= 6)  return 2.0;
  if (n >= 3)  return 1.5;
  return 1.0;
}

function _endRace(abandon = false) {
  if (isRaceOver || _raceEnded) return;
  _raceEnded = true;
  // Sinon les moteurs tournent sous l'écran de résultat jusqu'au déchargement
  stopSfxLoop('run-engine');
  _opponents.forEach((_, i) => setSfxLoopVolume(`run-engine-opp${i}`, 0));
  const laps  = _playerDist / (_path?.totalLen ?? 1);
  // Mode tir : victoire (les 4 as abattus), défaite (coque à 0, aucun gain) ou
  // fin du morceau (les points, sans bonus).
  const cs      = _shootMode ? combatStats() : null;
  // Abandon (Échap/Start) = défaite : sinon fuir à 1 PV encaissait les points et le record.
  const outcome = !_shootMode ? null : _victoryT >= 0 ? 'victory' : (_hp <= 0 || abandon) ? 'defeat' : 'timeout';
  const winMult = outcome === 'victory'
    ? VICTORY_MULT[0] + (VICTORY_MULT[1] - VICTORY_MULT[0]) * Math.max(0, _timeLeft) / _raceDur : 1;
  // Contre la montre (circuit aux tours avec endLaps) : score = temps total,
  // 0 si la course est abandonnée avant le dernier tour.
  const timeTrial = !_sporeMode && !_shootMode && _endLaps > 0;
  const raceTime  = Math.max(0, _raceT - _goRaceT);
  const finished  = _lapCount >= _endLaps;
  const score = _sporeMode ? getMySpores().length : _shootMode ? Math.round(cs.points * winMult)
              : timeTrial ? (finished ? raceTime : 0) : laps;
  // Performance normalisée par le par du circuit : rend comparables des circuits
  // de longueurs et de modes différents, et borne le gain quelle que soit la course.
  // Contre la montre : par = temps visé ; abandon = moitié de la part de tours faite.
  const par  = getCircuit(_circuit).par;
  const perf = outcome === 'defeat' ? 0
             : timeTrial ? (finished ? Math.min(PERF_CAP, par / Math.max(1, raceTime)) : 0.5 * _lapCount / _endLaps)
             : Math.min(PERF_CAP, score / par);
  const { newScore, newBestLap } = outcome === 'defeat' ? {} : submitRecord(_circuit, score, _bestLap);
  if (newScore || newBestLap) playSfx('run-record');
  // En mode tir la série est déjà comptée dans chaque touche : pas de second multiplicateur.
  const mult = (_sporeMode || _shootMode) ? 1 : _getComboMultiplier(_comboCount);
  // Indexé sur la progression réelle (upgrade + transmissions), jamais sur la
  // fortune : un gain proportionnel au stock se réalimente lui-même sans fin.
  const rate = BASE_DATA_RATE * Math.pow(1.5, upgrades.dataRateLevel)
                              * (1 + RATE_PER_TX * getTransmissionCount());
  // Gain direct en data : la course ne passe pas par la jauge de signal, sinon
  // le plafond de jauge écrête le gain et toute performance se vaut une fois riche.
  const gain = Math.round(perf * mult * rate * getMultiplicateur());
  addDataFlat(gain);
  triggerMonologue(MONOLOGUES.runner_perf);

  if (_sporeMode) {
    const rank = getRank();
    showSporeResult({
      mine: getMySpores(), oppCounts: getOppCounts(), rank,
      keep: keepAllowance(rank, perf), perf, gain, newScore,
    }, () => { isRaceOver = true; });
  } else {
    showRaceResult({ laps, bestLap: _bestLap, perf, newScore, newBestLap, gain, mult,
                     time: timeTrial ? score : null, endLaps: _endLaps,
                     points: _shootMode ? score : null,
                     title: outcome === 'victory' ? 'V I C T O I R E' : outcome === 'defeat' ? 'D É T R U I T' : undefined,
                     detail: cs && [
                       outcome === 'victory' ? `LES ${_opponents.length} AS ABATTUS · POINTS ×${winMult.toFixed(2)}`
                       : outcome === 'defeat' ? `AS ${_acesDown}/${_opponents.length} · AUCUN GAIN`
                       : `LES AS S'ÉCHAPPENT · ${_acesDown}/${_opponents.length} ABATTUS`,
                       `DRONES ${cs.kills.drone} · TIRS ABATTUS ${cs.kills.bolt}`,
                       `SALVES PLEINES ${cs.fullSalvos} · CHAÎNE MAX ×${cs.bestChain} · SURCHARGES ${cs.supers}`] },
                   () => { isRaceOver = true; });
  }
}

// Cue musical 'impact' (drop du morceau, cf audio/cues/<slug>.js) — kick
// gratuit + flash HUD + secousse caméra, + bascule wireframe optionnelle
// (cue.wireframe). Pas de sfx ici : le drop du morceau lui-même EST le son,
// on ne veut pas le doubler d'un run-boost par-dessus.
function _onImpactCue(cue) {
  if (isRaceOver || _raceEnded) return;
  _beatBounceOn = true; // 1er drop : démarre le saut sur le beat (pas avant, demande explicite)
  // Amplitude du saut remise à plein à CE drop, puis fond vers bounceFadeTo
  // (plancher) sur bounceFadeDur secondes — jusqu'au prochain drop, qui la
  // remet à plein à son tour. Pas de fade (reste à plein) si omis, ex. le
  // tout dernier drop d'un morceau, qui n'a pas de "prochain drop" auquel se référer.
  _bounceAmpStart = BEAT_BOUNCE;
  _bounceAmpFloor = cue.bounceFadeTo  ?? BEAT_BOUNCE;
  _bounceAmpDur   = cue.bounceFadeDur ?? 0;
  _bounceAmpPeak  = cue.bouncePeak ?? null; // vallée (cf _currentBounceAmp) si fourni, sinon fondu simple
  _bounceAmpT0    = _raceT;
  const dynMax       = _dynMax();
  const overclockMax = dynMax * 1.10;
  _shake          = Math.max(_shake, cue.shake ?? 1.3);
  _boostOverclock = Math.max(_boostOverclock, 2.0);
  _speed          = Math.min(overclockMax, _speed + (cue.boost ?? 14));
  // Coup de vitesse RELATIF en plus du boost fixe — "20% speed up" demandé
  // spécifiquement pour le drop wireframe. Plafond plus généreux que
  // l'overclock normal (celui du gros boost manuel, BOOST_OVER) : un +20%
  // multiplicatif clampé au même plafond que le boost fixe se ferait souvent
  // écraser sans effet si on était déjà proche du plafond normal.
  if (cue.speedMult) _speed = Math.min(dynMax * BOOST_OVER, _speed * cue.speedMult);
  flashBoost();
  if (cue.wireframe) { setWireframe(true); _wireframeLocked = true; }
  // One-off 6 : tous les cubes néon snappent sur une couleur puis reviennent.
  if (cue.paletteFlash) flashPalette(cue.paletteFlash === true ? 0xFFFFFF : cue.paletteFlash);
  // One-off 5 : anneau qui explose depuis la position du joueur.
  if (cue.shockwave) _spawnShockwave(getPlayer().position, cue.shockwave === true ? 0xFFFFFF : cue.shockwave);
  // Drop sur un circuit avec drones : une vague en anneau arrive avec lui.
  if (_combatOn) spawnWave(_playerDist, 'ring', 0.2);
}

// Cue musicale 'slowmoWindup' (one-off 7) — dt de jeu ralenti pendant
// cue.duration secondes RÉELLES avant de reprendre normalement. Posée à
// (timestamp du drop - duration) dans le fichier de cues, donc le ralenti se
// termine pile au moment du drop. _raceT (l'horloge des cues) suit
// audioManager.getCurrentTime(), pas le dt de jeu — ralentir dt ici ne
// désynchronise donc JAMAIS le timing des cues suivantes, seul le monde
// (vitesse/position/décomptes HUD) ralentit.
function _onSlowmoWindupCue(cue) {
  if (isRaceOver || _raceEnded) return;
  _slowmoT = cue.duration ?? 0.22;
}

function _phVal(k) {
  const tr = _ph[k];
  const p  = tr.dur > 0 ? Math.min(1, Math.max(0, (_raceT - tr.t0) / tr.dur)) : 1;
  return tr.from + (tr.to - tr.from) * p * p * (3 - 2 * p);
}

function _onDesertPhaseCue(cue) {
  if (isRaceOver || _raceEnded || _circuit !== 3) return;
  for (const k of Object.keys(DESERT_START)) {
    if (cue[k] == null) continue;
    _ph[k] = { from: _phVal(k), to: cue[k], t0: _raceT, dur: cue.duration ?? 0 };
  }
}

function _onDesertCalmCue(cue) {
  if (isRaceOver || _raceEnded) return;
  _windCalmUntil = _raceT + (cue.duration ?? 1);
}

function _spawnShockwave(pos, color = 0xFFFFFF) {
  const geo = new THREE.RingGeometry(0.5, 0.75, 24);
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(pos); mesh.position.y += 0.3;
  mesh.rotation.x = -Math.PI / 2; // à plat, au sol
  scene.add(mesh);
  _shockwaves.push({ mesh, t: 0, life: SHOCKWAVE_LIFE });
}

function _updateShockwaves(dt) {
  for (let i = _shockwaves.length - 1; i >= 0; i--) {
    const s = _shockwaves[i];
    s.t += dt;
    const p = Math.min(1, s.t / s.life);
    s.mesh.scale.setScalar(1 + p * 18);
    s.mesh.material.opacity = 0.8 * (1 - p);
    if (p >= 1) {
      s.mesh.geometry.dispose(); s.mesh.material.dispose();
      scene.remove(s.mesh);
      _shockwaves.splice(i, 1);
    }
  }
}

function _disposeShockwaves() {
  for (const s of _shockwaves) {
    s.mesh.geometry.dispose(); s.mesh.material.dispose();
    scene.remove(s.mesh);
  }
  _shockwaves = [];
}

// Cue musicale 'wireframeBlink' — teaser bref avant le vrai passage en
// wireframe (cue 'impact' avec wireframe:true) : donne un ou deux aperçus
// avant le drop pour que le grand bascule se lise comme un aboutissement,
// pas une surprise sans rapport avec le morceau (retour utilisateur 28/09).
// setTimeout plutôt qu'un état dt-driven : un clignotement cosmétique de
// ~150-250ms n'a pas besoin de la précision de la boucle de jeu, et le
// pattern existe déjà dans ce fichier (cf sfx.js playSfxAtDelayed).
function _onWireframeBlinkCue(cue) {
  if (isRaceOver || _raceEnded || _wireframeLocked) return;
  setWireframe(true);
  const durMs = (cue.duration ?? 0.18) * 1000;
  setTimeout(() => {
    // _path est remis à null dans unload() — sert ici à vérifier qu'on est
    // toujours dans CETTE course avant de toucher au wireframe global.
    if (!_path || _wireframeLocked) return;
    setWireframe(false, currentAtmosphere?.fogColor);
  }, durMs);
}

export function load() {
  _circuit  = window._runnerCircuit ?? 0;
  isRaceOver = false;
  _speed = 0;   // départ arrêté : la vitesse de départ (upgrade comprise) est donnée au GO
  _playerDist = 0; _px = 0; _pz = 0; _pYaw = 0;
  _dashVX = 0;
  _vehicleY = 0; _vehicleVY = 0; _onGround = true;
  _jumpsLeft = 1 + upgrades.extraJumps;
  _aquaT = 0; _slopeDown = false;
  _hitCooldown = 0; _nearMissCooldown = 0; _lastNearObs = null; _nearMissFlash = 0; _boostFlash = 0; _boostOverclock = 0; _elapsed = 0;
  _comboCount = 0; _shieldActive = upgrades.shieldRuns > 0; _lapCount = 0; _prevLapIdx = 0;
  _raceDur = getCircuit(_circuit).duration; _durResolved = false; _audioClock = false;
  _raceT = 0; _timeLeft = _raceDur; _lapStartT = 0; _bestLap = 0;
  _sporeMode = getCircuit(_circuit).mode === 'spores'; _sporeCount = 0;
  _endLaps   = getCircuit(_circuit).endLaps ?? 0; _leading = false; _leaderOpp = -1;
  _stunT = 0; _jellyCd = 0; _inkOn = false;
  _boostGauge = 0; _boostTime = 0;
  _keys.left = _keys.right = _keys.up = _keys.down = _keys.space = false;
  _raceEnded = false; _gpDismissWas = false; _shake = 0;
  _shootMode = getCircuit(_circuit).mode === 'shoot';
  _combatOn  = _shootMode || !!getCircuit(_circuit).drones;
  _rollT = 0; _rollCd = 0; _lastTurn = 1; _goRaceT = 0;
  _hp = PLAYER_HP; _acesDown = 0; _victoryT = -1; _playerLat = 0;
  _countT = 0; _countStep = -1; _goAt = 0; _accelPressAt = -1e9; _startJudged = false;

  if (_circuit === 1) {
    setDayTime(0.0 * CYCLE);
    atmosphere.fogColor = 0xCC8844; atmosphere.fogNear = 22; atmosphere.fogFar = 95;
    _roadHalf = ROAD_HALF2;
    initTrack2();
    _path = circuitPath2;
  } else if (_circuit === 2) {
    lockDayTime(0.92 * CYCLE);
    atmosphere.fogColor = 0x030A28; atmosphere.fogNear = 28; atmosphere.fogFar = 90;
    _roadHalf = ROAD_HALF4;
    initTrack4();
    _path = circuitPath4;
  } else if (_circuit === 3) {
    lockDayTime(0.18 * CYCLE);
    atmosphere.fogColor = 0xDDB060; atmosphere.fogNear = 24; atmosphere.fogFar = 100;
    _roadHalf = ROAD_HALF5;
    initTrack5();
    _path = circuitPath5;
  } else if (_circuit === 4) {
    lockDayTime(0.66 * CYCLE);
    atmosphere.fogColor = 0x5C6E86; atmosphere.fogNear = 16; atmosphere.fogFar = 100;
    _roadHalf = ROAD_HALF6;
    setRainFogControl(false);
    initTrack6();
    _path = circuitPath6;
  } else if (_circuit === 5) {
    lockDayTime(0.92 * CYCLE);
    atmosphere.fogColor = 0x07041A; atmosphere.fogNear = 50; atmosphere.fogFar = 175;
    _roadHalf = ROAD_HALF7;
    initTrack7();
    _path = circuitPath7;
  } else if (_circuit === 6) {
    lockDayTime(0.38 * CYCLE);
    atmosphere.fogColor = 0xA8D8E8; atmosphere.fogNear = 40; atmosphere.fogFar = 200;
    _roadHalf = ROAD_HALF8;
    initTrack8();
    _path = circuitPath8;
  } else {
    lockDayTime(0.92 * CYCLE);
    atmosphere.fogColor = 0x050508; atmosphere.fogNear = 14; atmosphere.fogFar = 48;
    _roadHalf = ROAD_HALF;
    initTrack();
    _path = circuitPath;
  }

  // Position player at path start
  const { pos: pos0, tan: tan0 } = _path.getAt(0);
  _vehicleY = pos0.y;
  _px = pos0.x; _pz = pos0.z;
  _pYaw = Math.atan2(tan0.x, tan0.z);
  const player = getPlayer();
  player.position.set(_px, _vehicleY, _pz); player.rotation.set(0, 0, 0);

  if (terrainMesh_) terrainMesh_.visible = false;
  setPortalsBlocked(true); setPortalsVisible(false);

  if (_circuit === 3) {
    setObstacleDensity(DESERT_START.cactus, DESERT_START.boost);
    setDesertHeat(DESERT_START.heat);
    setOasisFraction(DESERT_START.oasis);
  }
  // Espace : pas d'obstacles (le danger vient des drones), des chargeurs à la place des plots de boost.
  if (_circuit !== 2 && _circuit !== 5) initObstacles(_circuit, _path);
  initRaceCamera(camera, _circuit);
  initRaceHUD();
  setShootHint(_combatOn, 'ESPACE — VERROUILLER / TIRER · SHIFT — ESQUIVE');
  setBoostKey(_combatOn ? 'A' : 'SHIFT · A');
  _initOpponents();
  if (_combatOn) {
    initCombat({
      root:       SALVO_ROOT[_circuit],
      showPoints: _shootMode,
      onSuper:    () => { _spawnShockwave(getPlayer().position, 0xFFE14D); flashBoost(); _shake = Math.max(_shake, 1.0); },
      onImpact:   () => { _shake = Math.max(_shake, 0.25); },
      // Circuit aux tours : abattre rapporte du boost (les points n'y comptent pas).
      onKill:     _shootMode ? null : () => { _boostGauge = Math.min(BOOST_CHARGES, _boostGauge + KILL_BOOST); flashPickup(); },
    });
    // Mode tir : les vagues partent tout de suite ; ailleurs, seules les cues du morceau les lancent.
    initDrones(_path, _roadHalf, _shootMode ? null : -1);
    // Les rivaux ne sont des cibles que sur le circuit de tir (les as) ; ailleurs ils font la course.
    _targets = [...(_shootMode ? _opponents : []), ...waveDrones, ...enemyBolts];
  }
  if (_sporeMode) { initOceanSpores(_path, _roadHalf, _circuit === 2 ? oceanGeysers : []); setOpponentCount(_opponents.length); }
  if (_circuit === 2 || _circuit === 5) initChargers(_path, _roadHalf);

  // Lumière joueur : imperceptible en plein jour, éclaire l'environnement proche la nuit/aube
  _playerLight = new THREE.PointLight(0xFFEE88, 2.8, 32);
  scene.add(_playerLight);

  startSfxLoop('run-engine', 0.1);
  _wireframeLocked = false;
  _beatBounceOn    = false;
  _bounceAmpStart  = BEAT_BOUNCE; _bounceAmpFloor = BEAT_BOUNCE; _bounceAmpDur = 0; _bounceAmpT0 = 0; _bounceAmpPeak = null;
  _slowmoT = 0;
  _shockwaves = [];
  _windCalmUntil = 0; _windGate = 1;
  for (const k of Object.keys(DESERT_START)) _ph[k] = { from: DESERT_START[k], to: DESERT_START[k], t0: 0, dur: 0 };
  registerCueHandler('desertPhase', _onDesertPhaseCue);
  registerCueHandler('desertCalm', _onDesertCalmCue);
  registerCueHandler('impact', _onImpactCue);
  // Vague de drones posée dans le fichier de cues : { type: 'wave', t, formation, shooters }.
  registerCueHandler('wave', cue => { if (_combatOn && !_raceEnded) spawnWave(_playerDist, cue.formation ?? 'vee', cue.shooters ?? 0.3); });
  // Densité des vagues par section du morceau : { type: 'waveIntensity', t, level } (0-3, -1 = plus de vagues).
  registerCueHandler('waveIntensity', cue => { if (_combatOn) setWaveLevel(cue.level); });
  registerCueHandler('wireframeBlink', _onWireframeBlinkCue);
  registerCueHandler('slowmoWindup', _onSlowmoWindupCue);

  window.addEventListener('keydown', _onKey);
  window.addEventListener('keyup',   _onKey);
}

// main.js, après updateDayNight : le passage sous l'eau du Lagon retouche le
// fog que le cycle jour/nuit vient de réécrire.
export function applyRaceAtmosphere() {
  if (_path && _circuit === 6) applyIslandAtmosphere(camera);
}

export function unload() {
  window.removeEventListener('keydown', _onKey);
  window.removeEventListener('keyup',   _onKey);

  const player = getPlayer();
  player.rotation.set(0, 0, 0);
  if (terrainMesh_) terrainMesh_.visible = true;
  setPortalsBlocked(false); setPortalsVisible(true);

  unlockDayTime();
  stopSfxLoop('run-wind-gust');
  stopSfxLoop('run-engine');
  unregisterCueHandler('impact');
  unregisterCueHandler('wireframeBlink');
  unregisterCueHandler('slowmoWindup');
  unregisterCueHandler('desertPhase');
  unregisterCueHandler('desertCalm');
  _disposeShockwaves();
  // La cue 'impact' peut avoir basculé le wireframe — le laisser tel quel
  // si c'est un choix cosmétique permanent du joueur (upgrades.wireframe===2),
  // sinon le désactiver pour ne pas fuir sur le niveau suivant.
  if (upgrades.wireframe !== 2) setWireframe(false, currentAtmosphere?.fogColor);
  if (_circuit !== 2 && _circuit !== 5) disposeObstacles();
  disposeOceanSpores();
  disposeCombat();
  disposeDrones();
  unregisterCueHandler('wave');
  unregisterCueHandler('waveIntensity');
  _targets = [];
  disposeChargers();
  if (_circuit === 1) disposeTrack2();
  else if (_circuit === 2) disposeTrack4();
  else if (_circuit === 3) disposeTrack5();
  else if (_circuit === 4) { disposeTrack6(); setRainFogControl(true); setRainDensity(1); }
  else if (_circuit === 5) disposeTrack7();
  else if (_circuit === 6) disposeTrack8();
  else disposeTrack();
  disposeRaceCamera(camera);
  disposeRaceHUD();
  if (_playerLight) { scene.remove(_playerLight); _playerLight = null; }
  _disposeOpponents();
  _path = null;
}

export function animateRunner(dt) {
  if (isRaceOver || !_path) return;

  if (_raceEnded) {
    const gp  = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null;
    const any = gp ? gp.buttons.some(b => b?.pressed) : false;
    if (any && !_gpDismissWas) document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
    _gpDismissWas = any;
    return;
  }

  const frozen = _countT < COUNT_END;
  if (frozen) { _countdown(dt); dt = 0; }
  if (!frozen && !_startJudged && performance.now() > _goAt + START_WIN * 1000) {
    _startJudged = true;
    if (Math.abs(_accelPressAt - _goAt) <= START_WIN * 1000) {
      _speed          = _dynMax() * START_SPEED_K;
      _boostOverclock = START_OVER;
      _shake          = 0.4;
      flashBoost();
      playSfx('run-boost');
      showCountdown('DÉPART PARFAIT', true);
    }
  }

  if (_slowmoT > 0) {
    _slowmoT -= dt; // dt réel : la durée du wind-up doit coller au vrai temps du morceau
    dt *= SLOWMO_FACTOR;
  }
  _updateShockwaves(dt);
  if (_circuit === 1) updateTrack2Beat();

  _elapsed += dt;
  // L'audio est chargé après load() du niveau : on résout la durée dès que le
  // morceau tourne, sinon on retombe sur le repli du circuit passé le délai.
  // isPlaying() est indispensable — sans lui un chargement raté laisserait le
  // buffer du niveau précédent et on prendrait sa durée.
  if (!_durResolved) {
    if (audioManager.isPlaying() && audioManager.getDuration() > 0) {
      _raceDur = audioManager.getDuration(); _audioClock = true; _durResolved = true;
    } else if (_elapsed > DUR_GRACE) {
      _durResolved = true;
    }
  }
  // Le morceau fait foi : dt est clampé à 50ms par frame, donc _elapsed décroche
  // du temps réel dès qu'une frame traîne ou que l'onglet passe en arrière-plan.
  _raceT    = _audioClock ? audioManager.getCurrentTime() : _elapsed;
  _timeLeft = Math.max(0, _raceDur - _raceT);
  // La durée du morceau reste un garde-fou : un circuit au tour s'arrête avant.
  if (_timeLeft <= 0) { _endRace(); return; }
  if (_endLaps > 0 && _lapCount >= _endLaps) { _endRace(); return; }
  if (_victoryT > 0 && (_victoryT -= dt) <= 0) { _victoryT = 0; _endRace(); return; }
  _shake  = Math.max(0, _shake - dt * 2.5);
  if (_circuit === 0) updateTrackEdges(_elapsed);
  else if (_circuit === 6) updateTrack8(dt);

  const dynMax      = _dynMax();
  const overclockMax = dynMax * 1.10;
  // Pitch moteur calé sur la vitesse — run-engine.mp3 est un pitch "moyen"
  // (rate 1.0), tourné vers ENGINE_RATE_MIN au ralenti et ENGINE_RATE_MAX à
  // dynMax (upgrades incluses, donc toujours "à fond" au vrai plafond du run).
  const engineT = Math.max(0, Math.min(1, (_speed - SPEED_START) / (dynMax - SPEED_START)));
  setSfxLoopRate('run-engine', ENGINE_RATE_MIN + engineT * (ENGINE_RATE_MAX - ENGINE_RATE_MIN));
  _boostTime = Math.max(0, _boostTime - dt);
  const descentMax   = _slopeDown ? dynMax * DESCENT_OVER : dynMax;
  const effectiveMax = _boostTime > 0 ? dynMax * BOOST_OVER
                     : _boostOverclock > 0 ? overclockMax : descentMax;
  _boostOverclock = Math.max(0, _boostOverclock - dt);
  // Le boost pousse tout seul : on ne veut pas avoir à garder l'accélérateur
  if (_boostTime > 0) _speed = Math.min(effectiveMax, _speed + 34 * dt);

  const gp    = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null;
  const gpLX  = gp ? (Math.abs(gp.axes[0]) > 0.15 ? gp.axes[0] : 0) : 0;
  const gpLY  = gp ? (Math.abs(gp.axes[1]) > 0.15 ? gp.axes[1] : 0) : 0;
  // Manette (schéma choisi le 15/10, noms Xbox) : A = accélérer, stick gauche =
  // diriger (vers le bas = freiner), X = tonneau (saut sur les circuits sans tir),
  // RT maintenu = verrouiller / relâché = tirer, LT = boost, Start = abandon.
  // LB / RB restent libres (armes secondaires, objets…).
  const gpA  = !!(gp?.buttons[0]?.pressed);
  const gpX  = !!(gp?.buttons[2]?.pressed);
  const gpRT = (gp?.buttons[7]?.value ?? 0) > 0.5;   // gâchettes analogiques : seuil à mi-course
  const gpLT = (gp?.buttons[6]?.value ?? 0) > 0.5;
  if (gpA && !_gpAWas) _accelPressAt = performance.now();   // départ parfait
  if (_combatOn) {
    if (gpRT && !_gpRTWas) _startLock();
    if (!gpRT && _gpRTWas) _fireLocks();
    if (gpX && !_gpXWas) _tryRoll();
  } else if (gpX && !_gpXWas && _jumpsLeft > 0 && !frozen) { _vehicleVY = JUMP_FORCE; _onGround = false; _jumpsLeft--; }
  if (gpLT && !_gpLTWas) _tryBoost();
  _gpAWas = gpA; _gpXWas = gpX; _gpRTWas = gpRT; _gpLTWas = gpLT;
  const gpSt = !!(gp?.buttons[9]?.pressed);
  if (gpSt && !_gpStWas) _endRace(true);
  _gpStWas = gpSt;

  _stunT = Math.max(0, _stunT - dt);
  const stunned  = _stunT > 0;
  const braking  = !stunned && (_keys.down || gpLY > 0.5);
  const boosting = !stunned && (_keys.up   || gpA);
  if (braking) {
    _speed = Math.max(0, _speed - BRAKE_FORCE * dt);
  } else if (boosting) {
    _speed = Math.min(effectiveMax, _speed + SPEED_K_BOOST * (effectiveMax - _speed) * dt);
    if (_boostOverclock <= 0 && _speed > descentMax) _speed = Math.max(descentMax, _speed - 10 * dt);
  } else {
    _speed = Math.max(0, _speed - FRICTION * dt);
  }

  // Le latéral (_dashVX) ne vient plus que d'événements — tonneau, flaque,
  // geyser — et retombe tout seul : la translation au Shift a été retirée le 14/10.
  const turnDir  = stunned ? 0 : gpLX || ((_keys.right ? 1 : 0) - (_keys.left ? 1 : 0));
  if (turnDir) _lastTurn = Math.sign(turnDir);
  // Aquaplaning (Madère) : le latéral ne retombe presque plus et le volant mord à peine.
  const aqua = _aquaT > 0;
  _aquaT = Math.max(0, _aquaT - dt);
  _dashVX *= Math.max(0, 1 - DASH_FRICTION * (aqua ? 0.15 : 1) * dt);
  _pYaw   -= turnDir * (TURN_RATE / (1 + _speed * TURN_SPEED_K)) * (aqua ? 0.4 : 1) * dt;
  _rollT  = Math.max(0, _rollT - dt);
  _rollCd = Math.max(0, _rollCd - dt);

  // Relief (Madère, plongée du Lagon) : la montée freine, la descente pousse au-delà de dynMax.
  _slopeDown = false;
  if (_circuit === 4 || _circuit === 6) {
    const y1 = _path.getAt(_playerDist + 4).pos.y;
    const y0 = _path.getAt(_playerDist).pos.y;
    const slope = (y1 - y0) / 4;
    if (slope > 0.01) {
      _speed = Math.max(SPEED_START, _speed - SLOPE_UP_K * slope * dt);
    } else if (slope < -0.02) {
      _slopeDown = true;
      const cap = dynMax * DESCENT_OVER;
      if (_speed < cap) _speed = Math.min(cap, _speed - SLOPE_DOWN_K * slope * dt);
    }
  }

  // Avance dans la direction du cap
  _px += Math.sin(_pYaw) * _speed * dt;
  _pz += Math.cos(_pYaw) * _speed * dt;

  // Composante latérale, perpendiculaire au cap
  _px -= Math.cos(_pYaw) * _dashVX * dt;
  _pz += Math.sin(_pYaw) * _dashVX * dt;

  // Vent de tempête (circuit Désert) : même formule que le dash, pilotée par
  // le tracé plutôt que par l'input joueur.
  let stormK = 0;
  if (_circuit === 3) {
    lockDayTime(_phVal('sky') * CYCLE);
    stormK = _phVal('storm');
    setDesertHeat(_phVal('heat'));
    setOasisFraction(_phVal('oasis'));
    setObstacleDensity(_phVal('cactus'), _phVal('boost'));
    _windGate += ((_raceT < _windCalmUntil ? 0 : 1) - _windGate) * Math.min(1, dt * 5);
  }
  const windPush = _circuit === 3 ? getWindPush(_playerDist, _raceT) * _windGate : 0;
  if (windPush) {
    _px -= Math.cos(_pYaw) * windPush * dt;
    _pz += Math.sin(_pYaw) * windPush * dt;
  }

  // Projection sur le path : scoring, hauteur, bords
  const _prevPlayerDist = _playerDist;
  const proj = _projectOnPath(_px, _pz);
  _playerDist = Math.max(_playerDist, proj);
  const { pos, tan, right } = _path.getAt(_playerDist);
  const groundY = pos.y;

  // Offset latéral depuis le centre du path → détection bord
  const offX = _px - pos.x, offZ = _pz - pos.z;
  const _currentX = offX * right.x + offZ * right.z;
  _playerLat = _currentX;
  // Le ralentissement de bord s'annule pendant un boost, quelle que soit sa
  // source (plot au sol, boost manuel '=', rampe, cue musicale — tous
  // partagent _boostOverclock/_boostTime, une seule mécanique de boost dans
  // tout le jeu) — demande explicite : l'accélération doit primer sur la
  // sortie de piste, pas l'inverse.
  if (Math.abs(_currentX) > _roadHalf && _hitCooldown <= 0 && _boostOverclock <= 0 && _boostTime <= 0) {
    _speed = Math.max(SPEED_MIN_BRAKE, _speed - BORDER_SLOW * dt);
  }

  // Lap detection
  const lapIdx = Math.floor(_playerDist / _path.totalLen);
  if (lapIdx > _prevLapIdx) {
    const lapTime = _raceT - _lapStartT;
    if (_bestLap === 0 || lapTime < _bestLap) _bestLap = lapTime;
    _lapStartT = _raceT;
    _lapCount++; _prevLapIdx = lapIdx;
    playSfx('run-lap');
  }

  // Rampe de dune (circuit Désert) : lancement auto, seulement depuis le sol —
  // un saut joueur déclenché juste avant ne doit pas se faire "voler" sa portée.
  // Accélère aussi, sur la même jauge que les plots de boost — une seule
  // mécanique de boost dans tout le jeu (cf checkBoostMark plus bas).
  if (_circuit === 3 && _onGround && checkRampLaunch(_prevPlayerDist, _playerDist)) {
    _vehicleVY      = RAMP_FORCE; _onGround = false;
    _boostOverclock = 2.0;
    _speed          = Math.min(overclockMax, _speed + 8);
    _boostFlash     = 0.22;
    _boostGauge     = Math.min(BOOST_CHARGES, _boostGauge + CHARGE_PER_PAD);
    flashBoost();
    playSfx('run-ramp', 0.3);
  }

  // Bosse de crête (Madère) : décolle sans boost, c'est le relief qui joue.
  if (_circuit === 4 && _onGround && checkCrestLaunch(_prevPlayerDist, _playerDist)) {
    _vehicleVY = CREST_FORCE; _onGround = false;
    playSfx('run-ramp', 0.2);
  }

  // Geyser (Océan) : lancement auto depuis le sol, éjecté sur le côté si on le
  // prend sur le bord. dashVX est dans le repère du cap, pas du tracé : `s`
  // donne son signe le long de `right`.
  if (_circuit === 2 && _onGround) {
    const off = geyserLaunch(_px, _pz);
    if (off !== null) {
      _vehicleVY = GEYSER_FORCE; _onGround = false;
      const s = -Math.cos(_pYaw) * right.x + Math.sin(_pYaw) * right.z;
      _dashVX += Math.sign(s) * off * GEYSER_KICK;
      _shake = Math.max(_shake, 0.3);
      playSfx('run-geyser', 0.4);
    }
  }

  // Vertical physics (vehicleY = absolute world Y)
  if (!_onGround) {
    const gliding = upgrades.glide && (_keys.space || gpX) && _vehicleVY < 0;
    _vehicleVY += (gliding ? GRAVITY_GLIDE : GRAVITY_NORM) * dt;
    if (gliding) _vehicleVY = Math.max(_vehicleVY, GLIDE_MAX);
    _vehicleY += _vehicleVY * dt;
    if (_vehicleY >= groundY + JUMP_CEIL) {
      _vehicleY = groundY + JUMP_CEIL; _vehicleVY = Math.min(0, _vehicleVY);
    }
    if (_vehicleY <= groundY) {
      _vehicleY = groundY; _vehicleVY = 0; _onGround = true;
      _jumpsLeft = 1 + upgrades.extraJumps;
    }
  } else {
    _vehicleY = groundY;
  }

  const vehicleAboveGround = _vehicleY - groundY;

  // Vitesse monde du joueur — sert à la visée prédictive de la créature
  _vel.x = Math.sin(_pYaw) * _speed;
  _vel.z = Math.cos(_pYaw) * _speed;

  // Pulse calé sur le vrai beat du morceau — pour la lumière uniquement (le
  // saut, lui, utilise _beatBounce(), une courbe plus douce, cf plus haut).
  // Silencieux si le morceau n'a pas de bpmBeats réels (isBeatCalibrated).
  const beatPulse = cueManager.isBeatCalibrated() ? Math.pow(1 - cueManager.getBeatPhase(), 3) : 0;

  // Player world position
  const player = getPlayer();
  player.position.set(_px, _vehicleY, _pz);
  if (_beatBounceOn) player.position.y += _beatBounce() * _currentBounceAmp(); // saut sur le beat — purement visuel, _vehicleY (la vraie
                                                  // hauteur physique) n'en garde aucune trace d'une frame à l'autre
  player.rotation.y = _pYaw;
  // Le vent penche le véhicule dans sa direction, en plus du roulis du dash —
  // c'est ce qui donne l'impression d'être emporté plutôt qu'un simple décalage
  // de position (cf demande : pas d'icône HUD, un effet physique lisible).
  player.rotation.z = -_dashVX * 0.018 - windPush * 0.020
                    - (_rollT > 0 ? _rollDir * Math.PI * 2 * (1 - _rollT / ROLL_T) : 0);   // tonneau

  // Lumière joueur suit la position, change couleur sur événements
  if (_playerLight) {
    _playerLight.position.copy(player.position);
    _playerLight.position.y += 2.5;
    if (_nearMissFlash > 0) {
      _nearMissFlash -= dt;
      _playerLight.color.setHex(0x88DDFF);
      _playerLight.intensity = 6;
    } else if (_boostFlash > 0) {
      _boostFlash -= dt;
      _playerLight.color.setHex(0xFF8800);
      _playerLight.intensity = 9;
    } else {
      _playerLight.color.setHex(0xFFEE88);
      // Même pulse que le saut de la bille (calculé plus haut) — en plus du
      // flash sur événement, c'est ce qui fait lire les gros moments (cue
      // 'impact') comme la suite d'un rythme déjà là, pas un événement isolé
      // (retour 28/09).
      _playerLight.intensity = 2.8 + beatPulse * 2.4;
    }
  }

  // Collision + near-miss + boost marks
  if (_circuit === 2) {
    const leader = _leaderOpp >= 0 ? _opponents[_leaderOpp] : null;
    const hits   = updateOceanCreature(dt, player.position, _vel, _leading, _playerDist, leader);
    if (hits.opp && leader) {
      dropFromOpponent(_leaderOpp, leader);
      leader.speed *= PROJ_SLOW;
      flashOpponent(_leaderOpp);
    }
    if (_hitCooldown > 0) {
      _hitCooldown -= dt;
    } else {
      if (hits.player) {
        if (_shieldActive) {
          _shieldActive = false;
          upgrades.shieldRuns = Math.max(0, upgrades.shieldRuns - 1);
          _hitCooldown = 1.5; flashNearMiss();
          playSfx('run-shield');
        } else {
          // Le tir coûte une part de la récolte ET la vitesse : sans le coup de
          // frein, se faire toucher ne se sentait pas manette en main.
          _hitCooldown = 1.5;
          _speed = Math.max(SPEED_START, _speed * PROJ_SLOW);
          _dashVX = 0;
          scatterSpores(player.position, _playerDist);
          flashHit();
          playSfx('run-hit');
          _shake = 1.0;
        }
      }
    }

    // Méduses : même règle pour tout le monde, c'est ce qui rend les adversaires faillibles.
    updateOceanHazards(dt);
    _jellyCd = Math.max(0, _jellyCd - dt);
    if (_jellyCd <= 0 && touchesJelly(_px, _pz, vehicleAboveGround)) {
      _jellyCd = 1.2;
      if (_shieldActive) {
        _shieldActive = false;
        upgrades.shieldRuns = Math.max(0, upgrades.shieldRuns - 1);
        flashNearMiss();
        playSfx('run-shield');
      } else {
        _stunT  = JELLY_STUN;
        _speed *= JELLY_SLOW;
        _dashVX = 0;
        scatterSpores(player.position, _playerDist, JELLY_DROP);
        flashHit();
        playSfx('run-jelly');
        _shake = 0.8;
      }
    }
    for (let i = 0; i < _opponents.length; i++) {
      const o = _opponents[i];
      o.jellyCd = Math.max(0, o.jellyCd - dt);
      if (o.jellyCd > 0 || !touchesJelly(o.mesh.position.x, o.mesh.position.z)) continue;
      o.jellyCd = 1.2;
      o.speed  *= JELLY_SLOW;
      dropFromOpponent(i, o, JELLY_DROP);
      flashOpponent(i);
    }

    // Encre : seuls les halos (spores, méduses, geysers) traversent le brouillard
    const ink = getInkK();
    if ((ink > 0) !== _inkOn) { _inkOn = ink > 0; setSporeHaloFog(!_inkOn); }
    setInkVeil(ink);
  } else if (_circuit === 5) {
    if (_hitCooldown > 0) _hitCooldown -= dt;
    _updateCombatLayer(dt, player);
  } else {
    updateObstacles(dt, _speed, _playerDist);
    if (_nearMissCooldown > 0) _nearMissCooldown -= dt;

    if (_hitCooldown > 0) {
      _hitCooldown -= dt;
    } else {
      let coll = checkCollision(player.position.x, player.position.z, vehicleAboveGround);
      const nearObs = getNearObstacle();
      // Moutons de Madère : même branche que les obstacles (bouclier, combo, vitesse).
      if (_circuit === 4 && coll !== 'hit') {
        const sc = checkSheep(player.position.x, player.position.z, vehicleAboveGround);
        if (sc === 'hit' || (sc === 'near' && !coll)) coll = sc;
      }
      if (coll === 'hit') {
        if (_shieldActive) {
          _shieldActive = false;
          upgrades.shieldRuns = Math.max(0, upgrades.shieldRuns - 1);
          _hitCooldown = 1.5;
          flashNearMiss();
          playSfx('run-shield');
        } else {
          _hitCooldown = 1.5;
          _speed       = SPEED_START + upgrades.startSpeedLevel * 2.5;
          _comboCount  = 0;
          flashHit();
          playSfx('run-hit');
        }
      } else if (coll === 'near' && _nearMissCooldown <= 0 && (!nearObs || nearObs !== _lastNearObs)) {
        _nearMissCooldown = 0.4;
        if (nearObs) _lastNearObs = nearObs;
        _comboCount++;
        _speed         = Math.min(dynMax, _speed + 4);
        _nearMissFlash = 0.15;
        flashNearMiss();
        playSfx('run-near-miss');
      }
    }

    if (checkBoostMark(player.position.x, player.position.z)) {
      _boostOverclock = 2.0;
      _speed          = Math.min(overclockMax, _speed + 5);
      _boostFlash     = 0.22;
      // Les plots des circuits aux tours alimentent la même jauge : une seule
      // mécanique de boost dans tout le jeu, pas deux systèmes concurrents.
      _boostGauge     = Math.min(BOOST_CHARGES, _boostGauge + CHARGE_PER_PAD);
      flashBoost();
      playSfx('run-boost');
    }
  }

  if (_combatOn && !_shootMode) _updateCombatLayer(dt, player);

  // Flaques (Madère) : au sol → aquaplaning ; sauté par-dessus → near-miss.
  // Un boost prime sur le dérapage, comme sur la sortie de piste.
  if (_circuit === 4) {
    const pr = checkPuddle(_px, _pz, vehicleAboveGround);
    if (pr === 1 && _aquaT <= 0 && _boostOverclock <= 0 && _boostTime <= 0) {
      _aquaT = AQUA_TIME;
      _dashVX += getPuddleDir() * AQUA_KICK;
      _shake = Math.max(_shake, 0.3);
      playSfx('run-splash');
    } else if (pr === 2 && _nearMissCooldown <= 0) {
      _nearMissCooldown = 0.8;
      _comboCount++;
      _speed         = Math.min(dynMax, _speed + 4);
      _nearMissFlash = 0.15;
      flashNearMiss();
      playSfx('run-near-miss');
    }
    setRainDensity(1 - crestK(_vehicleY));
    updateTrack6(_px, _pz, dt);
    if (updateSheep(dt, _playerDist, _px, _pz, _speed)) playSfx('run-sheep-land', 0.5);
  }

  _updateOpponents(dt);

  if (updateChargers(dt, _px, _pz)) {
    _boostGauge = Math.min(BOOST_CHARGES, _boostGauge + CHARGE_PER_PAD);
    flashPickup();
    playSfx('run-boost');
  }

  let alt = null;
  if (_sporeMode) {
    if (updateOceanSpores(dt, player.position, _playerDist, _opponents) >= 0) {
      _nearMissFlash = 0.12;
      flashPickup();
      playSfx('run-spore-1');
    }
    _sporeCount = getMySpores().length;
    const rank  = getRank();
    _leading    = rank === 1;
    _leaderOpp  = getLeaderOpp();
    // Sur un circuit au tour, le décompte du morceau n'est qu'un garde-fou :
    // afficher 3 minutes restantes pour une course d'une minute induit en erreur.
    alt = { score: _sporeCount, rank,
            lapText:  `TOUR ${Math.min(_endLaps, _lapCount + 1)} / ${_endLaps}`,
            timeText: _raceT };
  }
  if (!_sporeMode && !_shootMode && _endLaps > 0) {
    // Contre la montre : tour courant sur le total, chrono qui monte depuis le GO.
    alt = { lapText: `TOUR ${Math.min(_endLaps, _lapCount + 1)} / ${_endLaps}`, timeText: Math.max(0, _raceT - _goRaceT) };
  }
  if (_combatOn) setSuperGauge(combatStats().super);
  if (_shootMode) {
    const cs = combatStats();
    setAceBars(_opponents.map(o => ({ col: o.col, k: o.alive ? o.hull / ACE_HP : 0 })));
    setPlayerHP(_hp, PLAYER_HP);
    alt = { score: cs.points, label: `POINTS · AS ${_acesDown}/${_opponents.length}`, comboLabel: 'CHAÎNE',
            shieldText: (_shieldActive || cs.shield) ? '◈ BOUCLIER' : `◇ BOUCLIER ${cs.shieldKills}/${SHIELD_KILLS}`, lapText: `TOUR ${_lapCount + 1}`, timeText: _timeLeft };
  }

  // Dernier tour (Madère) : le brouillard se resserre en 4 s au passage de la
  // ligne du dernier tour (avant endLaps, il se déduisait du temps restant).
  const finalFog = _circuit === 4
    ? (_lapCount >= _endLaps - 1 ? Math.min(1, (_raceT - _lapStartT) / 4) : 0)
    : _circuit === 2 ? getInkK() : _circuit === 3 ? stormK : 0;
  updateRaceCamera(camera, dt, _speed, player.position, _pYaw, vehicleAboveGround, _shake, windPush, finalFog);
  // Continuous 4 : réservé à Forêt, cf commentaire dans hud.js.
  const hudBeatPulse = (_circuit === 1 && cueManager.isBeatCalibrated())
    ? Math.pow(1 - cueManager.getBeatPhase(), 3) : 0;
  updateRaceHUD(dt, _speed, _lapCount, _shootMode ? combatStats().chain : _getComboMultiplier(_comboCount),
                _shieldActive || (_combatOn && combatStats().shield), _timeLeft, alt,
                _boostGauge, _boostTime > 0, hudBeatPulse);

  // Rafale de vent en boucle (désert) : démarre/arrête sur le front, pas
  // rejouée à chaque frame — cf startSfxLoop/stopSfxLoop.
  if (_circuit === 3) {
    updateSandDrift(dt, windPush);
    if (Math.abs(windPush) > 1.5) startSfxLoop('run-wind-gust', 0.35);
    else stopSfxLoop('run-wind-gust');
  }
}
