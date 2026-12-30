import * as THREE from 'three';
import { scene, camera, renderer, lerp, stairHeightAt } from './world.js';
import { activeHeightFn, activeBoundCX, activeBoundCZ, activeBoundR, activeBoundShape } from './levelManager.js';
import { beatImpulse } from './beat.js';
import { upgrades, isShopOpen, getSpeedBuff as _speedBuff, getJumpBuff as _jumpBuff, hasGardenFx } from './idle.js';
import { getDesertWindPush, updateDesertWindCamera } from './minigames/desertWind.js';
import { resolvePosition, resolveCircles } from './collision.js';
import { resolveNPCs } from './npc.js';
import { playHoverClick } from './audio/sfx.js';
import { wornLooks, applyLook, animLook, lookOf, makeTrail, makeCoreSpiral } from './cosmetics.js';
import { makeAvatar, getSonde } from './avatar/index.js';
import { isLite } from './quality.js';

export let gameStarted = false;
export function setGameStarted() { gameStarted = true; }

// ── PLAYER MESH ───────────────────────────────────────────────────────────────
// Deux avatars dans le même groupe : la sonde composée dans l'atelier (avatar/, creator.js ; le Scaphandre
// par défaut) et la sonde v1, deux formes emboîtées ivoire chaud (« vanilla », le style Sonde v1 de l'atelier).
// La sonde est refaite quand on la retouche, ou qu'un cœur rare du mécano change sa couleur.
const player = new THREE.Group();
const ballAvatar = new THREE.Group();
player.add(ballAvatar);
let scaph = null, _sondeKey = '', _dim = 0;
function _sondeSync(look) {
  const cfg = getSonde(), key = JSON.stringify(cfg) + '|' + look.core;
  if (key === _sondeKey) return false;
  _sondeKey = key;
  scaph?.dispose();
  scaph = makeAvatar(cfg, { parent: scene, renderer, camera, core: look.core, lite: isLite() });
  scaph.setDim(_dim);
  player.add(scaph.group);
  return true;
}
_sondeSync(wornLooks());

// Forme extérieure — icosaèdre plus grand, wireframe-like flatShading
const outerMat = new THREE.MeshPhongMaterial({
  color: 0xFFF5E4,
  emissive: 0xFFEED0,
  emissiveIntensity: .55,
  transparent: true,
  opacity: .82,
  depthWrite: false,
});
const outerForm = new THREE.Mesh(new THREE.SphereGeometry(.55, 32, 24), outerMat);
outerForm.position.y = .9;
ballAvatar.add(outerForm);

// Forme intérieure — octaèdre plus petit, plus lumineux
const innerMat = new THREE.MeshPhongMaterial({
  color: 0xFFFFFF,
  emissive: 0xFFF8EE,
  emissiveIntensity: 1.1,
  transparent: true,
  opacity: .6,
  depthWrite: false,
});
// Dessiné après la coque (renderOrder) : derrière elle, un cœur de couleur ne passait qu'à 18 %.
const innerForm = new THREE.Mesh(new THREE.SphereGeometry(.28, 24, 16), innerMat);
innerForm.renderOrder = 1;
const _spiral = makeCoreSpiral(.5);
innerForm.add(_spiral);
innerForm.position.y = .9;
ballAvatar.add(innerForm);

// Lumière ponctuelle émanante
const playerLight = new THREE.PointLight(0xFFEECC, 1.2, 6);
playerLight.position.y = .9;
player.add(playerLight);

// Ombre au sol
const shadow = new THREE.Mesh(
  new THREE.CircleGeometry(.32, 8),
  // depthWrite: false — sinon un sol transparent (planétarium) ne se dessine pas dessous et le ciel se voit à travers.
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .13, depthWrite: false })
);
shadow.rotation.x = -Math.PI / 2;
scene.add(shadow);

player.position.set(0, activeHeightFn(0, 0), 0);
scene.add(player);


// ── CAMERA ────────────────────────────────────────────────────────────────────
const DEFAULT_CAM_PHI = .28;
let camTheta = 0, camPhi = DEFAULT_CAM_PHI;
const CAM_DIST_LEVELS = [7, 11, 16, 22];

// Un niveau peut resserrer la plage de camPhi et forcer une distance de caméra
// fixe (ex. vue quasi-plongeante façon GTA1/2, cf city.js/enterGtaView) —
// null = comportement normal. À remettre à null dans unload(), sinon ça fuit
// sur le niveau suivant.
let phiRangeOverride = null;
export function setPhiRangeOverride(range) { phiRangeOverride = range; }
let camDistOverride = null;
export function setCamDistOverride(v) { camDistOverride = v; }
// Regard relevé au-dessus de la sonde (antenne : elle est basse dans l'image, le ciel est dégagé). 0 dans unload().
let camLift = 0;
export function setCamLift(v) { camLift = v; }
export function setCamPhi(v) { camPhi = v; }
// Permet à un appelant de rendre au joueur l'angle qu'il avait choisi après une
// surcharge temporaire (cf. la vue d'ensemble de la Veillée), plutôt que de le
// replaquer à la valeur par défaut.
export function getCamPhi() { return camPhi; }
export function getCamTheta() { return camTheta; } // même angle que spawnFacing / snapCamera()
// Contrairement à setPhiRangeOverride(null)/setCamDistOverride(null), qui ne
// font qu'arrêter de CONTRAINDRE camPhi, celui-ci a besoin d'être remis
// explicitement à sa valeur par défaut : sinon il reste bloqué là où
// setCamPhi() l'a laissé (ex. vue de dessus) même une fois la contrainte levée.
export function resetCamPhi() { camPhi = DEFAULT_CAM_PHI; }
// Cap de caméra figé (ni recentrage derrière le joueur, ni glisser-souris) :
// en vue de dessus avec visée souris, une caméra qui tourne fait dériver
// la visée et les touches de direction (cf minigames/sortie.js).
let _yawLocked = false;
export function setCamYawLocked(v) { _yawLocked = v; }
// Cadrage d'arrivée d'un niveau ({ phi, dist, lift : regard relevé }), tenu tant que la sonde reste à son point
// d'apparition, puis rendu en douceur à la caméra normale. À poser dans load() (avant snapCamera), null dans unload().
let _arrivalView = null;
export function setArrivalView(v) { _arrivalView = v && { ...v, k: 1, x: null, z: 0 }; }
function _camPose(theta, pos, look) {
  const p = player.position, a = _arrivalView, k = a ? a.k * a.k * (3 - 2 * a.k) : 0;
  let phi = camPhi, dist = camDistOverride ?? (CAM_DIST_LEVELS[upgrades.cameraZoomActive] ?? 7);
  if (a) { phi += (a.phi - DEFAULT_CAM_PHI) * k; dist += (a.dist - dist) * k; }
  pos.set(p.x + Math.sin(theta) * Math.cos(phi) * dist, p.y + 2.2 + Math.sin(phi) * dist, p.z + Math.cos(theta) * Math.cos(phi) * dist);
  look.set(p.x, p.y + 1.1 + camLift + (a ? a.lift * k : 0), p.z);
}
const camPos   = new THREE.Vector3(0, activeHeightFn(0,0) + 2.2 + Math.sin(.28) * 7, 7);
const camLook  = new THREE.Vector3(0, activeHeightFn(0,0) + 1.1, 0);
const _camT    = new THREE.Vector3();
const _lookT   = new THREE.Vector3();
camera.position.copy(camPos);
camera.lookAt(camLook);

// Secousse de caméra : décroît toute seule (facteur exponentiel), et se
// cumule au plus jusqu'à 1,4 — un boss qui touche la base ne doit pas rendre
// l'écran illisible. Décalage appliqué à la position finale seulement : camPos
// (celle qu'on lisse) reste propre, la secousse ne s'accumule donc pas.
let _shake = 0;
export function addCameraShake(strength) { _shake = Math.min(1.4, _shake + strength); }

// Cinématique (cinematics/index.js) : elle place la caméra elle-même. camPos
// (le suivi lissé) n'est pas touché, la caméra le retrouve tel quel à la fin.
let _camDirector = null;
export function setCameraDirector(fn) { _camDirector = fn; }
export function getCameraRestPose() { return { pos: camPos.clone(), look: camLook.clone() }; }
// Pose de repos recalculée à partir du joueur (snapCamera) : après un chargement,
// camPos peut encore être en train de rattraper le joueur.
export function snapCameraRestPose() { snapCamera(camTheta); return getCameraRestPose(); }
// Cinématique d'arrivée : sonde éteinte (k = 1) puis rallumée (k = 0) ; boost =
// éclat de sa lumière (battements qui éclairent la poussière de l'intérieur).
let _outerI = .55, _lightI = 1.2, _lightD = 6; // valeurs de setProbeDim, que setProbeHeat ne fait que rehausser
export function setProbeDim(k, boost = 0) {
  innerForm.material.emissiveIntensity = 1.1 * (1 - k);
  innerForm.scale.setScalar(1 - 0.6 * k);
  _spiral.material.opacity = 0.8 * (1 - k);
  outerMat.emissiveIntensity = _outerI = 0.55 * (1 - k);
  playerLight.intensity = _lightI = 1.2 * (1 - k) + boost;
  playerLight.distance  = _lightD = boost > 0 ? 14 : 6;
  scaph.setDim(_dim = k);
}

// Sonde incandescente après sa chute (cinématique d'arrivée) : k = 1 blanc brûlant → orange →
// rouge sombre, puis fondu vers ses couleurs à l'approche de 0. Sa lumière rougeoie le cratère.
const _OUTER_COL = new THREE.Color(0xFFF5E4), _OUTER_EM = new THREE.Color(0xFFEED0), _LIGHT_COL = new THREE.Color(0xFFEECC);
const _HOT = [0xB8301A, 0xFF6A1A, 0xFFC060, 0xFFF0D0].map(c => new THREE.Color(c));
const _hot = new THREE.Color();
// Cosmétiques portés (cosmetics.js) : la peinture et le cœur deviennent les couleurs de repos de la
// sonde, celles vers lesquelles setProbeHeat revient. Le cœur teinte aussi sa lumière.
const _trail = makeTrail(scene), _center = new THREE.Vector3(), _lastPos = new THREE.Vector3();
const _LIGHT_BASE = new THREE.Color(0xFFEECC);
let _lookKey = '';
export function updateProbeLook(dt) {
  const look = wornLooks(), t = performance.now() / 1000;
  if (_sondeSync(look)) _lookKey = '';
  const key = look.paint + '|' + look.core;
  if (key !== _lookKey) {
    _lookKey = key;
    applyLook(outerMat, innerMat, look, _spiral);
    scaph.applyLook(look);
    outerMat.emissiveIntensity = _outerI;
    _OUTER_COL.copy(outerMat.color); _OUTER_EM.copy(outerMat.emissive);
    _LIGHT_COL.copy(_LIGHT_BASE);
    if (look.core !== 'blanc') _LIGHT_COL.lerp(new THREE.Color(lookOf('core', look.core).col), 0.6);
    playerLight.color.copy(_LIGHT_COL);
  }
  animLook(outerMat, look.paint, t, _outerI);
  animLook(scaph.suit, look.paint, t, .5);
  _spiral.material.rotation = -t * 2.5;
  // La traînée, sonde visible (pas en vue FPS ni en vue de haut) : à l'arrêt, quelques éléments qui s'envolent.
  const speed = dt > 0 ? Math.hypot(player.position.x - _lastPos.x, player.position.z - _lastPos.z) / dt : 0;
  _lastPos.copy(player.position);
  _center.copy(player.position).y += 0.9 * _probeScale;
  _trail.update(dt, t, _center, look.trail, _avatarShown() && speed < 80, 1.4 * _probeScale, Math.min(3, Math.max(1, speed / 8)), speed <= 2);
}

export function setProbeHeat(k) {
  const w = Math.min(1, Math.max(0, k) / 0.12), s = Math.min(2.999, Math.max(0, k) * 3), i = Math.floor(s);
  _hot.copy(_HOT[i]).lerp(_HOT[i + 1], s - i);
  outerMat.color.copy(_OUTER_COL).lerp(_hot, w);
  outerMat.emissive.copy(_OUTER_EM).lerp(_hot, w);
  outerMat.emissiveIntensity = Math.max(_outerI, 1.1 * w);
  playerLight.color.copy(_LIGHT_COL).lerp(_hot, w);
  playerLight.intensity = Math.max(_lightI, 2.4 * w);
  playerLight.distance  = Math.max(_lightD, 9 * w);
  scaph.setHeat(w, _hot);
}

// Avatar masqué : un niveau qui dessine son propre personnage à la place (la sonde habillée
// du donjon vu de haut, minigames/islandShooter/orb.js).
let _avatarHidden = false;
export function setAvatarHidden(v) { _avatarHidden = v; }
const _avatarShown = () => !isFPSView() && !_avatarHidden;
// La lumière sort du cœur : à 0,9 dans la boule, dans le casque pour le Scaphandre.
let _lightY = .9;
function _syncAvatar() {
  const shown = _avatarShown(), isScaph = !scaph.ball;
  ballAvatar.visible = shown && !isScaph;
  scaph.group.visible = shown && isScaph;
  if (scaph.world) scaph.world.visible = scaph.group.visible;
  _lightY = isScaph ? scaph.lightY : .9;
  playerLight.position.y = _lightY;
}

export function applyCamera(dt = 0.016) {
  const isFPS = isFPSView();
  _syncAvatar();
  camera.up.set(0, 1, 0);
  if (_camDirector) { _camDirector(dt); return; }

  const px = player.position.x, py = player.position.y, pz = player.position.z;

  if (isFPS) {
    // Mode photo : œil plus haut, l'herbe bouchait l'objectif à 0.85
    const eye = _photoView || _shooterView ? 1.5 : 0.85;
    camera.position.set(px, py + eye, pz);
    camera.lookAt(
      px - Math.sin(camTheta) * Math.cos(camPhi) * 10,
      py + eye - Math.sin(camPhi) * 10,
      pz - Math.cos(camTheta) * Math.cos(camPhi) * 10
    );
    // Secousse plus faible qu'en 3e personne : à l'œil, la même amplitude donne le mal de mer.
    if (_shake > 0.005) {
      camera.position.x += (Math.random() - 0.5) * _shake * 0.25;
      camera.position.y += (Math.random() - 0.5) * _shake * 0.2;
      _shake *= Math.exp(-dt * 9);
    } else _shake = 0;
  } else {
    if (_arrivalView) {
      const a = _arrivalView;
      if (a.x === null) { a.x = px; a.z = pz; }
      if (a.k < 1 || Math.hypot(px - a.x, pz - a.z) > .5) a.k -= dt / 3;
      if (a.k <= 0) _arrivalView = null;
    }
    _camPose(camTheta, _camT, _lookT);
    _camT.y = Math.max(_camT.y, activeHeightFn(_camT.x, _camT.z) + .5);
    camPos.lerp(_camT, .1);
    camera.position.copy(camPos);
    if (_shake > 0.005) {
      camera.position.x += (Math.random() - 0.5) * _shake;
      camera.position.y += (Math.random() - 0.5) * _shake * 0.6;
      camera.position.z += (Math.random() - 0.5) * _shake;
      _shake *= Math.exp(-dt * 7);
    } else _shake = 0;
    camLook.lerp(_lookT, .12);
    camera.lookAt(camLook);
  }

  // Gîte + traits de vent (désert) — après avoir positionné/orienté la
  // caméra ; no-op si le niveau désert n'est pas actif.
  updateDesertWindCamera(camera, dt);
}

function nudgeCameraToFacing() {
  const target = facing + Math.PI;
  let df = target - camTheta;
  while (df >  Math.PI) df -= Math.PI * 2;
  while (df < -Math.PI) df += Math.PI * 2;
  camTheta += df * 0.04;
}

// ── INPUT ─────────────────────────────────────────────────────────────────────
const keys = {};
window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
});
window.addEventListener('keyup', e => keys[e.code] = false);
// keyup relâché hors de la fenêtre (alt-tab) : jamais reçu, la touche resterait enfoncée
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

export let mDown = false;
let mX = 0, mY = 0;
renderer.domElement.addEventListener('mousedown', e => { mDown = true; mX = e.clientX; mY = e.clientY; });
window.addEventListener('mousemove', e => {
  // Souris capturée (mode photo) : visée FPS directe, sans clic maintenu.
  if (document.pointerLockElement === renderer.domElement) {
    const [phiMin, phiMax] = phiRangeOverride ?? [-1.2, 1.2];
    const k = .0025 * _mouseSens;
    camTheta -= e.movementX * k;
    camPhi = Math.max(phiMin, Math.min(phiMax, camPhi + e.movementY * k));
    return;
  }
  if (!mDown) return;
  const _wideLook = isFPSView();
  const [phiMin, phiMax] = phiRangeOverride ?? (_wideLook ? [-1.2, 1.2] : [-.05, .65]);
  if (!_yawLocked) camTheta -= (e.clientX - mX) * .004;
  camPhi = Math.max(phiMin, Math.min(phiMax, camPhi - (e.clientY - mY) * .003));
  mX = e.clientX; mY = e.clientY;
});
window.addEventListener('mouseup', () => mDown = false);

const joyEl  = document.getElementById('joy');
const joyDot = document.getElementById('joy-dot');
const JOY_R  = 48;

let joyId = null, joyX = 0, joyY = 0, joyDX = 0, joyDY = 0;
export let camId = null;
let camTX = 0, camTY = 0;

// Gesture state (côté droit)
let rightId          = null;
let rightStartY      = 0, rightStartTime = 0;
let rightLastTap     = 0;
let swipeDashed      = false;   // swipe rapide → dash déjà déclenché
let touchJump        = false;   // double-tap → saut (consommé dans movePlayer)
let touchJumpActive  = false;   // vrai de la détection du saut jusqu'à l'atterrissage
let touchGlide       = false;   // calculé chaque frame (touchJumpActive && doigt maintenu)

const SWIPE_PX = 38;   // px vers le haut pour déclencher un dash
const SWIPE_MS = 220;  // fenêtre temporelle du swipe

renderer.domElement.addEventListener('touchstart', e => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.clientX < innerWidth * 0.5 && joyId === null) {
      // ── Joystick flottant (gauche) ───────────────────────────────────────────
      joyId = t.identifier;
      joyX  = t.clientX;
      joyY  = t.clientY;
      joyEl.style.left    = (joyX - JOY_R) + 'px';
      joyEl.style.top     = (joyY - JOY_R) + 'px';
      joyEl.style.display = 'block';
      joyDX = 0; joyDY = 0;
      joyDot.style.transform = 'translate(-50%,-50%)';
    } else if (t.clientX >= innerWidth * 0.5 && rightId === null) {
      // ── Gestes (droite) ──────────────────────────────────────────────────────
      const now = performance.now();
      // Double-tap → saut
      if (now - rightLastTap < 280) { touchJump = true; rightLastTap = 0; }
      else { rightLastTap = now; }
      rightId        = t.identifier;
      camId          = t.identifier;
      rightStartY    = t.clientY;
      rightStartTime = now;
      camTX          = t.clientX;
      camTY          = t.clientY;
      swipeDashed    = false;
    }
  }
}, { passive: false });

renderer.domElement.addEventListener('touchmove', e => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === joyId) {
      const dx = t.clientX - joyX, dy = t.clientY - joyY;
      const len = Math.sqrt(dx*dx + dy*dy) || 1, cl = Math.min(len, JOY_R);
      joyDX = dx/len*cl/JOY_R; joyDY = dy/len*cl/JOY_R;
      joyDot.style.transform = `translate(calc(-50% + ${joyDX*JOY_R*.7}px),calc(-50% + ${joyDY*JOY_R*.7}px))`;
    } else if (t.identifier === rightId) {
      const dy_up  = rightStartY - t.clientY;
      const elapsed = performance.now() - rightStartTime;
      if (!swipeDashed && dy_up > SWIPE_PX && elapsed < SWIPE_MS) {
        // Swipe rapide vers le haut → dash
        swipeDashed = true;
        triggerDash();
      }
      if (!swipeDashed) {
        // Glissement lent → caméra
        const _wideLook = isFPSView();
        const [phiMin, phiMax] = phiRangeOverride ?? (_wideLook ? [-1.2, 1.2] : [-.05, .65]);
        camTheta -= (t.clientX - camTX) * .004;
        camPhi = Math.max(phiMin, Math.min(phiMax, camPhi - (t.clientY - camTY) * .003));
      }
      camTX = t.clientX; camTY = t.clientY;
    }
  }
}, { passive: false });

renderer.domElement.addEventListener('touchend', e => {
  for (const t of e.changedTouches) {
    if (t.identifier === joyId) {
      joyId = null; joyDX = 0; joyDY = 0;
      joyEl.style.display    = 'none';
      joyDot.style.transform = 'translate(-50%,-50%)';
    }
    if (t.identifier === rightId) {
      rightId     = null;
      camId       = null;
      swipeDashed = false;
    }
  }
}, { passive: false });

// ── BOUTONS TACTILES ─────────────────────────────────────────────────────────
const touchEBtn   = document.getElementById('touch-e');
const touchMenuBtn = document.getElementById('touch-menu');
touchEBtn?.addEventListener('touchstart', e => {
  e.preventDefault();
  // Un seul bouton tactile — pas de place pour une 2e touche dédiée au sonar,
  // donc on reproduit ici l'ancien comportement contextuel E/sonar (desktop et
  // manette utilisent désormais deux touches séparées, cf. main.js/KeyQ).
  const nearNPC = document.getElementById('proximity-hint')?.classList.contains('visible');
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
  if (!nearNPC) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
}, { passive: false });
touchMenuBtn?.addEventListener('touchstart', e => {
  e.preventDefault();
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', bubbles: true }));
}, { passive: false });

// ── MOVEMENT ──────────────────────────────────────────────────────────────────
const BASE_SPEED = 5;
let   SPEED   = BASE_SPEED;
// Vitesse de jeu de la Veillée (x2, x3, x5) : le personnage court d'autant, sinon
// un répit raccourci laisserait trop peu de temps pour aller poser une tourelle.
// Ne touche QUE la locomotion — la rotation de caméra au stick, elle, reste réelle.
export function setPlayerTimeScale(v) { SPEED = BASE_SPEED * v; }

// Flèches gauche/droite réservées à la vitesse de jeu (Veillée) : elles ne
// font plus avancer le personnage. Haut/bas et ZQSD/WASD restent inchangés.
let _arrowsReserved = false;
export function setArrowsReserved(v) { _arrowsReserved = v; }
let facing    = 0;
let lastMoveX = 0, lastMoveZ = -1;

// ── JUMP ──────────────────────────────────────────────────────────────────────
let velocityY    = 0;
let isOnGround   = true;
let jumpsLeft    = 1;
let squashTimer  = 0;
const SQUASH_DUR = 0.15;
// Lus puis remis à zéro par animateAvatar : 1 = saut depuis le sol, 2 = saut en l'air ; force de l'atterrissage.
let _jumpEvt = 0, _landEvt = 0;
let spaceWasDown = false;

// Un niveau peut interdire le saut (ex. le restaurant) et se faire prévenir de
// chaque tentative plutôt que de la laisser simplement échouer en silence.
let jumpBlocked     = false;
let _onJumpBlocked  = null;
export function setJumpBlocked(v) { jumpBlocked = v; }

// Gel complet du personnage, comme quand le shop est ouvert. Utilisé par la
// pause de la Veillée : sans ça les ennemis s'arrêtent mais le joueur continue
// de marcher, et le temps de trajet — sa vraie ressource — devient gratuit.
let _frozen = false;
export function setPlayerFrozen(v) { _frozen = v; }
// Vue FPS : seulement le mode photo (minigames/photo.js) et le mode de tir.
let _photoView = false;
export function setPhotoView(v) { _photoView = v; }
// Mode de tir de l'île (minigames/islandShooter/) : FPS forcé, et Q/D
// déplacent de côté au lieu de tourner — la souris ou le stick droit visent.
let _shooterView = false;
// Effets du jardin : exploration seulement, jamais en mission (ECONOMIE.md).
const getSpeedBuff = () => (_shooterView ? 1 : _speedBuff());
const getJumpBuff  = () => (_shooterView ? 0 : _jumpBuff());
let _probeScale = 1;
export function setShooterView(v) { _shooterView = v; }
// Axe vertical du stick droit en mode de tir : normal par défaut (pousser = regarder
// en haut), inversé au choix dans le menu « réglages » du lobby de la radio.
// Réglage de l'appareil, pas de la partie : localStorage, comme le mode CRT.
let _padInvertY = false;
try { _padInvertY = localStorage.getItem('padInvertY') === '1'; } catch {}
export function isPadInvertY() { return _padInvertY; }
// Sensibilité de la visée, même menu, même stockage : multiplicateurs de la souris capturée (première personne,
// mode photo) et du stick droit (première personne ici, réticule des vues de haut dans railshooter/lockon.js).
// La caméra d'exploration n'en dépend pas. Le curseur des vues de haut est celui du système : réglé par l'OS.
let _mouseSens = 1, _padSens = 1;
try { _mouseSens = +localStorage.getItem('mouseSens') || 1; _padSens = +localStorage.getItem('padSens') || 1; } catch {}
export const getMouseSens = () => _mouseSens;
export const getPadSens   = () => _padSens;
export function setMouseSens(v) { _mouseSens = v; try { localStorage.setItem('mouseSens', v); } catch {} }
export function setPadSens(v)   { _padSens = v;   try { localStorage.setItem('padSens', v); } catch {} }
// Objets et fioles du mode de tir (islandShooter/items.js) : vitesse ×, directions inversées,
// glisse (Fiole glissante : partout comme sur le lac gelé du glacier).
let _moveMul = 1, _moveInvert = false, _moveSlip = false;
export function setMoveMods({ speed = 1, invert = false, slip = false } = {}) { _moveMul = speed; _moveInvert = invert; _moveSlip = slip; }
// Sol du glacier (levels/glacier.js) : fn(x, z) → 'ice' (le lac gelé : on glisse — la vitesse
// rattrape lentement la direction voulue — et on y avance moins vite), 'deep' (neige profonde :
// on avance moins vite) ou null.
const ICE_GRIP = 1.4, ICE_SLOW = 0.75, DEEP_SNOW = 0.62;
let _surfaceFn = null, _slideX = 0, _slideZ = 0;
export function setSurfaceFn(fn) { _surfaceFn = fn; _slideX = _slideZ = 0; }
export function setPadInvertY(v) {
  _padInvertY = v;
  try { localStorage.setItem('padInvertY', v ? '1' : '0'); } catch {}
}
export function isFPSView() { return _photoView || _shooterView; }
export function setOnJumpBlocked(fn) { _onJumpBlocked = fn; }

// ── DASH / SPRINT ─────────────────────────────────────────────────────────────
const HOLD_SPRINT    = true;   // false → ancien dash impulsionnel
const SPRINT_BASE    = 1.8;    // multiplicateur de vitesse à vide (niveau 0)
const SPRINT_PER_LVL = 0.3;    // gain par niveau d'upgrade dashCooldown

const DASH_DUR   = 0.32;
let dashCooldown = 0;
let dashTimer    = 0;
let isDashing    = false;
let dashDirX     = 0, dashDirZ = -1;
let shiftWasDown = false;
let _gpAWas = false, _gpBWas = false, _gpXWas = false, _gpYWas = false, _gpStartWas = false;
let _sprintT     = 0;   // 0 = inactif → 1 = pleine vitesse (rampe)
let _gliding     = false;
// Planeur + (module du mécano) : en planant, l'élan remonte pendant GLIDE_LIFT_T s, une fois par saut.
const GLIDE_LIFT_T = 2;
let _glideLift   = GLIDE_LIFT_T;
export function isSprinting() { return _sprintT > 0.8; }
// Course retenue (mode de tir de l'île : endurance à sec) : Maj / L1 ne font plus courir.
let _sprintBlocked = false;
export function setSprintBlocked(v) { _sprintBlocked = v; }

export function isGliding()   { return _gliding; }

// ── SCALE / LIGHT STATE ───────────────────────────────────────────────────────
let _scaleY    = 1;
let _scaleZ    = 1;
let lightFlash = 1.2;

function triggerDash() {
  if (dashCooldown <= 0) {
    isDashing    = true;
    dashTimer    = 0;
    dashCooldown = 0.45 * Math.pow(0.8, upgrades.dashCooldownLevel);
    dashDirX     = lastMoveX;
    dashDirZ     = lastMoveZ;
  }
}

// Clampe (x,z) ensemble — un clamp par axe indépendant laisserait le joueur
// atteindre les coins d'un carré même quand la zone jouable (bound) est ronde.
function clampXZ(x, z) {
  if (activeBoundShape === 'circle') {
    const dx = x - activeBoundCX, dz = z - activeBoundCZ;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > activeBoundR) {
      const k = activeBoundR / dist;
      return { x: activeBoundCX + dx * k, z: activeBoundCZ + dz * k };
    }
    return { x, z };
  }
  return {
    x: Math.max(activeBoundCX - activeBoundR, Math.min(activeBoundCX + activeBoundR, x)),
    z: Math.max(activeBoundCZ - activeBoundR, Math.min(activeBoundCZ + activeBoundR, z)),
  };
}

export function movePlayer(dt) {
  if (!gameStarted) return;
  const gp   = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null;
  const gpLX = gp ? (Math.abs(gp.axes[0]) > 0.15 ? gp.axes[0] : 0) : 0;
  const gpLY = gp ? (Math.abs(gp.axes[1]) > 0.15 ? gp.axes[1] : 0) : 0;
  const gpRX = gp ? (Math.abs(gp.axes[2]) > 0.22 ? gp.axes[2] : 0) : 0;
  const gpRY = gp ? (Math.abs(gp.axes[3]) > 0.22 ? gp.axes[3] : 0) : 0;
  const gpA  = !!(gp?.buttons[0]?.pressed);                            // Croix — saut
  const gpB  = !!(gp?.buttons[1]?.pressed);                            // Rond — parler
  const gpX  = !!(gp?.buttons[2]?.pressed || gp?.buttons[4]?.pressed); // Carré (+L1) — aller vite
  const gpY  = !!(gp?.buttons[3]?.pressed);                            // Triangle — sonar
  const gpSt = !!(gp?.buttons[9]?.pressed);

  let mx = 0, mz = 0;
  if (keys['KeyW'] || keys['ArrowUp'])    mz = -1;
  if (keys['KeyS'] || keys['ArrowDown'])  mz =  1;
  if (keys['KeyA'] || (!_arrowsReserved && keys['ArrowLeft']))  mx = -1;
  if (keys['KeyD'] || (!_arrowsReserved && keys['ArrowRight'])) mx =  1;
  if (joyId !== null)                       { mx = joyDX; mz = joyDY; }
  else if (!_gpMenuActive && (gpLX || gpLY)) { mx = gpLX;  mz = gpLY;  }
  if (_moveInvert) { mx = -mx; mz = -mz; }

  // En FPS : A/D tournent la caméra au lieu de strafer
  if (isFPSView() && !_shooterView && mx !== 0) {
    camTheta -= mx * 2.0 * dt;
    mx = 0;
  }

  // Stick droit → caméra (cap figé : il sert à viser, cf minigames/sortie.js)
  if ((gpRX || gpRY) && !_yawLocked) {
    const _wideLook = isFPSView();
    const sens = _wideLook ? _padSens : 1;
    camTheta -= gpRX * 2.5 * sens * dt;
    const ySign = _shooterView && !_padInvertY ? 1 : -1;
    camPhi = Math.max(_wideLook ? -1.2 : -.05, Math.min(_wideLook ? 1.2 : .65, camPhi + ySign * gpRY * 1.5 * sens * dt));
  }

  // Direction caméra-relative
  const fX = -Math.sin(camTheta), fZ = -Math.cos(camTheta);
  const rX =  Math.cos(camTheta), rZ = -Math.sin(camTheta);
  let tX = fX * (-mz) + rX * mx;
  let tZ = fZ * (-mz) + rZ * mx;
  const rawLen = Math.sqrt(tX*tX + tZ*tZ);
  if (rawLen > 0.02) { tX /= rawLen; tZ /= rawLen; lastMoveX = tX; lastMoveZ = tZ; }
  else               { tX = lastMoveX; tZ = lastMoveZ; }

  // Pas quand un menu manette est ouvert : Rond y sert déjà à revenir/fermer
  // (updateGamepadMenuNav), et le « E » en plus rouvrait aussitôt le menu de
  // l'antenne qu'on venait de fermer (E à côté d'un PNJ = l'ouvrir).
  if (gpB  && !_gpBWas && !_gpMenuActive) document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
  if (gpY  && !_gpYWas)     document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
  if (gpSt && !_gpStartWas) document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab',  bubbles: true }));
  _gpBWas = gpB; _gpYWas = gpY; _gpStartWas = gpSt;
  _gpAWas = gpA;

  if (isShopOpen || _frozen) { spaceWasDown = true; shiftWasDown = true; _gpXWas = gpX; return; }
  if (_gpMenuActive)     { spaceWasDown = true; shiftWasDown = true; _gpXWas = gpX; return; }

  // ── JUMP ────────────────────────────────────────────────────────────────────
  const spaceDown = !!keys['Space'] || (gpA && !_gpMenuActive);
  if ((spaceDown && !spaceWasDown) || touchJump) {
    if (touchJump) { touchJump = false; touchJumpActive = true; }
    if (jumpBlocked) {
      if (_onJumpBlocked) _onJumpBlocked();
    } else if (jumpsLeft > 0) {
      velocityY  = 8;
      _jumpEvt   = isOnGround ? 1 : 2;
      isOnGround = false;
      jumpsLeft--;
    }
  }
  spaceWasDown = spaceDown;

  // Planer tactile : vrai tant que le doigt droit est maintenu après un saut tactile
  touchGlide = touchJumpActive && rightId !== null;

  // ── DASH / SPRINT ────────────────────────────────────────────────────────────
  const shiftDown = !!(keys['ShiftLeft'] || keys['ShiftRight']);

  if (HOLD_SPRINT) {
    const sprinting = !_sprintBlocked && (shiftDown || (gpX && !_gpMenuActive));
    _sprintT = sprinting
      ? Math.min(1, _sprintT + dt / 0.35)
      : Math.max(0, _sprintT - dt / 0.20);
  } else {
    dashCooldown = Math.max(0, dashCooldown - dt);
    if (shiftDown && !shiftWasDown) triggerDash();
    if (gpX && !_gpXWas && !_gpMenuActive) triggerDash();
  }
  shiftWasDown = shiftDown;
  _gpXWas = gpX;

  // ── DÉPLACEMENT HORIZONTAL ──────────────────────────────────────────────────
  const x0 = player.position.x, z0 = player.position.z;
  if (HOLD_SPRINT && !isDashing && (_surfaceFn || _moveSlip)) {
    const surf = _moveSlip ? 'ice' : _surfaceFn(player.position.x, player.position.z);
    const sprintMult = 1 + (SPRINT_BASE - 1 + upgrades.dashCooldownLevel * SPRINT_PER_LVL) * _sprintT;
    const sp = rawLen > 0.02 ? SPEED * _moveMul * getSpeedBuff() * sprintMult * (surf === 'deep' ? DEEP_SNOW : surf === 'ice' ? ICE_SLOW : 1) : 0;
    const k = surf === 'ice' ? Math.min(1, dt * ICE_GRIP) : 1;
    _slideX += (tX * sp - _slideX) * k; _slideZ += (tZ * sp - _slideZ) * k;
    ({ x: player.position.x, z: player.position.z } = clampXZ(player.position.x + _slideX * dt, player.position.z + _slideZ * dt));
  } else if (HOLD_SPRINT && !isDashing) {
    if (rawLen > 0.02) {
      const sprintMult = 1 + (SPRINT_BASE - 1 + upgrades.dashCooldownLevel * SPRINT_PER_LVL) * _sprintT;
      const nx = player.position.x + tX * SPEED * _moveMul * getSpeedBuff() * sprintMult * dt;
      const nz = player.position.z + tZ * SPEED * _moveMul * getSpeedBuff() * sprintMult * dt;
      ({ x: player.position.x, z: player.position.z } = clampXZ(nx, nz));
    }
  } else if (isDashing) {
    dashTimer += dt;
    const progress = Math.min(1, dashTimer / DASH_DUR);
    if (progress >= 1) {
      isDashing = false;
    } else {
      const easing = Math.pow(1 - progress, 2);
      const nx = player.position.x + dashDirX * SPEED * 8 * easing * dt;
      const nz = player.position.z + dashDirZ * SPEED * 8 * easing * dt;
      ({ x: player.position.x, z: player.position.z } = clampXZ(nx, nz));
    }
  } else if (rawLen > 0.02) {
    const nx = player.position.x + tX * SPEED * getSpeedBuff() * dt;
    const nz = player.position.z + tZ * SPEED * getSpeedBuff() * dt;
    ({ x: player.position.x, z: player.position.z } = clampXZ(nx, nz));
  }

  // ── VENT (désert) ───────────────────────────────────────────────────────────
  // S'applique même à l'arrêt — sinon on ne sent jamais le vent sans bouger.
  // {0,0} hors du niveau désert (cf getDesertWindPush).
  const wind = getDesertWindPush();
  if (wind.x || wind.z) {
    const nwx = player.position.x + wind.x * dt;
    const nwz = player.position.z + wind.z * dt;
    ({ x: player.position.x, z: player.position.z } = clampXZ(nwx, nwz));
  }

  // ── COLLISION BÂTIMENTS ─────────────────────────────────────────────────────
  // Par pas de 0,3 u au plus : en courant avec un objet de vitesse sur un frame long, un seul pas
  // dépassait le rayon de la sonde et traversait un mur fin ou un pilier (retour du 25/10).
  const mdx = player.position.x - x0, mdz = player.position.z - z0, steps = Math.max(1, Math.ceil(Math.hypot(mdx, mdz) / 0.3));
  let rcx = x0, rcz = z0;
  for (let i = 0; i < steps; i++) {
    ({ x: rcx, z: rcz } = resolvePosition(rcx + mdx / steps, rcz + mdz / steps, 0.62, player.position.y));
    ({ x: rcx, z: rcz } = resolveCircles(rcx, rcz, 0.62, player.position.y));
    ({ x: rcx, z: rcz } = resolveNPCs(rcx, rcz, 0.62));
  }
  ({ x: player.position.x, z: player.position.z } = clampXZ(rcx, rcz));

  // Cap — actif même pendant un dash. Le Scaphandre a un devant : il se retourne aussi en reculant
  // (S), pour venir vers la caméra. Elle, ne se recale derrière lui qu'en avançant ou de côté :
  // en reculant, elle tournerait sans fin à sa poursuite.
  if (rawLen > 0.02) {
    const tf = Math.atan2(tX, tZ);
    let df = tf - facing;
    while (df >  Math.PI) df -= Math.PI * 2;
    while (df < -Math.PI) df += Math.PI * 2;
    facing += df * .32;
    player.rotation.y = facing;
    if (mz <= 0.1 && !mDown && camId === null && !isFPSView() && !_yawLocked) nudgeCameraToFacing();
  }

  // ── PHYSIQUE VERTICALE ──────────────────────────────────────────────────────
  const stairY  = stairHeightAt(player.position.x, player.position.z);
  const groundY = stairY !== null
    ? Math.max(stairY, activeHeightFn(player.position.x, player.position.z))
    : activeHeightFn(player.position.x, player.position.z);
  const wasGliding = _gliding;
  _gliding = false;
  if (!isOnGround) {
    const lift = upgrades.glidePlus && _glideLift > 0;
    if (upgrades.glide && (spaceDown || touchGlide) && (velocityY < 0 || (lift && wasGliding))) {
      _gliding  = true;
      if (lift) { _glideLift -= dt; velocityY = Math.min(velocityY + 6 * dt, 2); }
      else velocityY = Math.max(velocityY - 4 * dt, -1.2);
    } else {
      velocityY -= 22 * dt * (!_shooterView && hasGardenFx('moon') ? 0.35 : 1); // gravité lunaire
    }
    player.position.y += velocityY * dt;
    if (player.position.y <= groundY) {
      player.position.y = groundY;
      _landEvt       = Math.min(1, -velocityY / 14);
      velocityY      = 0;
      isOnGround     = true;
      _glideLift     = GLIDE_LIFT_T;
      jumpsLeft      = 1 + upgrades.extraJumps + getJumpBuff();
      squashTimer    = SQUASH_DUR;
      lightFlash     = 4.0;
      touchJumpActive = false;
    }
  } else {
    player.position.y = groundY;
    jumpsLeft = 1 + upgrades.extraJumps + getJumpBuff();
  }

  // ── SHADOW ──────────────────────────────────────────────────────────────────
  const heightAbove = Math.max(0, player.position.y - groundY);
  shadow.position.set(player.position.x, groundY + .02, player.position.z);
  shadow.scale.setScalar(1 + heightAbove * 0.25);

  // ── SCALE EFFETS ────────────────────────────────────────────────────────────
  if (!isOnGround) {
    _scaleY = 1 + velocityY * 0.015;
  } else if (squashTimer > 0) {
    _scaleY = lerp(1, 0.7, squashTimer / SQUASH_DUR);
    squashTimer = Math.max(0, squashTimer - dt);
  } else {
    _scaleY = 1;
  }
  _scaleY = Math.max(0.5, _scaleY);

  _scaleZ = HOLD_SPRINT
    ? lerp(_scaleZ, 1 + _sprintT * 1.0, Math.min(1, dt * 10))
    : isDashing
      ? lerp(_scaleZ, 2.2, Math.min(1, dt * 20))
      : lerp(_scaleZ, 1,   Math.min(1, dt * 8));

  // ── LIGHT FLASH ─────────────────────────────────────────────────────────────
  lightFlash = lerp(lightFlash, 1.2, Math.min(1, dt * 6));
  playerLight.intensity = lightFlash;

  outerForm.scale.set(1, _scaleY, _scaleZ);
  innerForm.scale.set(1, _scaleY, 1);
  // Mini-sonde et sonde géante : la sonde change de taille, pas sa physique.
  const scaleTo = _shooterView ? 1 : hasGardenFx('mini') ? 0.5 : hasGardenFx('giant') ? 2 : 1;
  _probeScale = lerp(_probeScale, scaleTo, Math.min(1, dt * 3));
  player.scale.setScalar(_probeScale);
}

// Getter pour que npc.js puisse lire la position sans import circulaire
export function getPlayer() { return player; }
// La sonde de l'atelier (avatar/), pour le décrochage du casque (islandShooter/helmetLaunch.js).
export function getScaph() { return scaph; }
// Style « Un seul trait » (avatar/trait.js) : main.js trace la silhouette après le rendu de la scène.
export function getTraitAvatar() { return scaph.trait && scaph.group.visible ? { hex: scaph.trimHex, speedN: _avSpeed / 9 } : null; }
export function setVelocityY(v) { velocityY = v; }
// Propulsé en l'air (trampolines de l'arène) : sans isOnGround à false, la vitesse serait
// ignorée et le joueur recollé au sol à la frame suivante.
export function launchPlayer(vy) { velocityY = vy; isOnGround = false; }

// yaw : cap de spawn (0 = vue par défaut). Un niveau peut vouloir démarrer
// tourné (ex. island : vue sur la plage plutôt que sur le volcan) — passer
// Math.PI pour un demi-tour.
export function snapCamera(yaw = 0) {
  camTheta  = yaw;
  facing    = Math.PI + yaw;
  lastMoveX = Math.sin(yaw);
  lastMoveZ = -Math.cos(yaw);
  // Même pose qu'applyCamera (distance imposée comprise) : sans ça, un téléporteur de l'arène vue
  // de haut posait la caméra à 7 u et elle remontait à 28 en zoomant.
  _camPose(yaw, camPos, camLook);
}

// ── GAMEPAD MENU NAV ──────────────────────────────────────────────────────────

const _introVisible = () => document.getElementById('intro-screen')?.style.display !== 'none';

// Menus à plusieurs vues dans un même overlay (antenne, Veillée) : on ne
// garde que les éléments réellement affichés, la vue active se déduit seule.
const _shown = el => el.getClientRects().length > 0;
const _itemsIn = (rootId, sel) => [...(document.getElementById(rootId)?.querySelectorAll(sel) ?? [])].filter(_shown);
// Rond : revenir d'un cran (premier « retour » visible), sinon fermer.
const _backOrClose = (...ids) => {
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el && _shown(el)) { el.click(); return; }
  }
};

const _GP_MENUS = [
  {
    id:     'intro-menu',
    isOpen: () => _introVisible() && document.getElementById('menu-view')?.style.display !== 'none',
    items:  () => [...document.querySelectorAll('#menu-view button')].filter(el => el.style.display !== 'none'),
    close:  () => {},
  },
  {
    id:     'intro-settings',
    isOpen: () => _introVisible() && document.getElementById('settings-view')?.style.display === 'flex',
    items:  () => [...document.querySelectorAll('#settings-view button')],
    close:  () => document.getElementById('btn-settings-back')?.click(),
  },
  {
    id:     'intro-levels',
    isOpen: () => _introVisible() && document.getElementById('level-view')?.style.display === 'flex',
    items:  () => [...document.querySelectorAll('#level-select .wm-star:not(.locked)'), document.getElementById('btn-back')],
    close:  () => document.getElementById('btn-back')?.click(),
  },
  {
    // Voyage (worldMap.js) : l'étoile actuelle en premier, sélectionnée à l'ouverture. Lu dans le DOM :
    // importer worldMap.js ici ferme une boucle d'imports (levelManager → lobby.js → player.js).
    id:     'world-map',
    isOpen: () => document.getElementById('world-map')?.style.display === 'flex',
    items:  () => [...document.querySelectorAll('#world-map .wm-star.here, #world-map .wm-star:not(.locked):not(.here), #world-map .wm-home')]
      .sort((a, b) => b.classList.contains('here') - a.classList.contains('here')),
    close:  () => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true })),
  },
  {
    id:     'dialogue',
    isOpen: () => !!document.getElementById('dialogue')?.classList.contains('visible'),
    items:  () => [...document.querySelectorAll('#dialogue-text button')],
    close:  () => document.getElementById('dialogue-close')?.click(),
  },
  {
    // Lobby des courses (raceLobby.js) : ses trois boutons seulement (haut/bas +
    // A) ; gauche/droite pour choisir le circuit sont lus par le lobby. Rond = retour.
    id:     'race-lobby',
    isOpen: () => !!document.getElementById('race-lobby'),
    items:  () => [...document.querySelectorAll('#race-lobby .rl-nav')],
    close:  () => document.getElementById('rl-back')?.click(),
  },
  {
    // Pause du rail (minigames/rail/) : reprendre / quitter. Rond = reprendre.
    id:     'rail-pause',
    isOpen: () => document.getElementById('rail-pause')?.style.display === 'flex',
    items:  () => [...document.querySelectorAll('#rail-pause .rp-nav')],
    close:  () => document.getElementById('rp-resume')?.click(),
  },
  {
    // Pause du mode de tir de l'île : reprendre / quitter. Rond = reprendre.
    id:     'shooter-pause',
    isOpen: () => document.getElementById('shooter-pause')?.style.display === 'flex',
    items:  () => [...document.querySelectorAll('#shooter-pause .sp-nav')],
    close:  () => document.getElementById('sp-resume')?.click(),
  },
  {
    // Bilan du mode de tir (minigames/islandShooter/index.js) : Rond encaisse et ferme, comme E ou Échap.
    id:     'shooter-end',
    isOpen: () => !!document.getElementById('shooter-end'),
    items:  () => [...document.querySelectorAll('#shooter-end button')],
    close:  () => document.getElementById('is-end-btn')?.click(),
  },
  {
    // Lobby de la radio (minigames/islandShooter/lobby.js) : mêmes règles que celui des courses.
    id:     'radio-lobby',
    isOpen: () => !!document.getElementById('radio-lobby'),
    items:  () => [...document.querySelectorAll('#radio-lobby .il-nav')],
    close:  () => document.getElementById('il-back')?.click(),
  },
  {
    // Écran du mécano (mecano.js) : il capture lui-même Tab et Échap pour se fermer.
    id:     'mecano',
    isOpen: () => document.getElementById('mecano-screen')?.style.display === 'block',
    items:  () => [...document.querySelectorAll(document.querySelector('#mecano-screen .gs-go') // tuto : le seul bouton utile
      ? '#mecano-screen .gs-go' : '#mecano-screen .gs-tab, #mecano-screen .gs-card, #mecano-screen .gs-btn:not(:disabled)')],
    close:  () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab' })),
  },
  {
    // Observatoire (observatory.js) : il capture lui-même E, Tab et Échap (Échap annule d'abord le
    // calage). Pendant le calage, les deux sticks sont les molettes : ils ne naviguent plus.
    id:     'observatory',
    isOpen: () => document.getElementById('obs-screen')?.style.display === 'block',
    items:  () => [...document.querySelectorAll(document.querySelector('#obs-screen [data-knob]')
      ? '#obs-screen .ob-tune .ob-btn' : '#obs-screen .ob-src, #obs-screen .ob-btn:not(:disabled), #obs-screen .ob-back')],
    noSticks: () => !!document.querySelector('#obs-screen [data-knob]'),
    close:  () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })),
  },
  {
    // Petite fenêtre de la machine à capsules (islandShooter/capsules.js).
    id:     'capsules-small',
    isOpen: () => document.getElementById('capsules-small')?.style.display === 'flex',
    items:  () => [...document.querySelectorAll('#capsules-small button:not(:disabled)')],
    close:  () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab' })),
  },
  {
    // Machine à capsules (islandShooter/capsules.js) : elle capture elle-même Tab et Échap.
    id:     'capsules',
    isOpen: () => document.getElementById('capsules-screen')?.style.display === 'block',
    items:  () => [...document.querySelectorAll('#capsules-screen .cp-btn:not(:disabled), #capsules-screen .cp-cell')],
    close:  () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab' })),
  },
  {
    // Menu Tab (tabMenu.js).
    id:     'tab-menu',
    isOpen: () => document.getElementById('tab-menu')?.style.display === 'block',
    items:  () => [...document.querySelectorAll('#tab-menu .tm-tab, #tab-menu .tm-pill, #tab-menu .tm-cell')],
    close:  () => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', bubbles: true })),
  },
  {
    // Panneau du dock (shop.js, jukebox.js).
    id:     'shop',
    isOpen: () => document.getElementById('shop')?.style.display === 'block',
    items:  () => [...document.querySelectorAll('#shop .shop-tab, #shop .dock-card:not(:disabled)')],
    close:  () => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', bubbles: true })),
  },
  // ── Antenne et Veillée ──
  {
    id:     'antenna',
    isOpen: () => document.getElementById('antenna-overlay')?.style.display === 'flex',
    items:  () => _itemsIn('antenna-overlay', '.a-card:not(.a-card--disabled), #antenna-close'),
    close:  () => _backOrClose('antenna-close'),
  },
  {
    id:     'transmission',
    isOpen: () => { const el = document.getElementById('tx-screen');
                    return el?.style.display === 'block' && !el.classList.contains('in-scene'); },
    items:  () => _itemsIn('tx-screen', '#tx-send:not(:disabled), .tx-row, #tx-back'),
    close:  () => document.getElementById('tx-back')?.click(),
  },
  {
    id:     'veillee-menu',
    isOpen: () => document.getElementById('veillee-overlay')?.style.display === 'flex',
    items:  () => _itemsIn('veillee-overlay',
      '.a-card:not(.a-card--disabled), .au-row:not(.au-row--disabled):not(.au-row--maxed), #veillee-towers-back, #veillee-enemies-back, #veillee-close'),
    close:  () => _backOrClose('veillee-towers-back', 'veillee-enemies-back', 'veillee-close'),
  },
  {
    id:     'veillee-rank',
    isOpen: () => document.getElementById('veillee-rank-overlay')?.style.display === 'flex',
    items:  () => _itemsIn('veillee-rank-overlay',
      '.au-row:not(.au-row--disabled):not(.vr-row--owned):not(.vr-ab-row), .vr-menu-btn, ' +
      '.vr-ab-btn:not(.vr-ab-btn--off), #vr-branches-back, #vr-abilities-back, #veillee-rank-close'),
    close:  () => _backOrClose('vr-branches-back', 'vr-abilities-back', 'veillee-rank-close'),
  },
  {
    // Écran de fin de la Veillée : croix/stick gauche-droite pour choisir
    // entre Rejouer, Rang suivant et Menu ; Rond = Menu.
    id:     'veillee-end',
    isOpen: () => document.getElementById('veillee-end')?.style.display === 'flex',
    items:  () => [...document.querySelectorAll('#veillee-end .ve-btn')],
    close:  () => document.getElementById('ve-menu')?.click(),
  },
  {
    // Choix de voie en partie : Rond = annuler, comme E ou Échap au clavier.
    id:     'veillee-branch',
    isOpen: () => document.getElementById('veillee-branch')?.style.display === 'flex',
    items:  () => [...document.querySelectorAll('#veillee-branch-rows .vb-opt:not(.vb-opt--locked)')],
    close:  () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })),
  },
  {
    // Récolte de fin de course océan : Rond = valider, comme le bouton du bas.
    id:     'sp-result',
    isOpen: () => !!document.getElementById('sp-result'),
    items:  () => [...document.querySelectorAll('#sp-grid > div, #sp-ok')],
    close:  () => document.getElementById('sp-ok')?.click(),
  },
  {
    id:     'farmtable',
    isOpen: () => document.getElementById('farm-table')?.style.display === 'flex',
    items:  () => document.querySelector('#farm-table .fts-go') ? [document.querySelector('#farm-table .fts-go')] : [ // table guidée : la seule chose utile
      ...document.querySelectorAll('#farm-table-panel .fts-spore:not(.fts-empty)'),
      ...document.querySelectorAll('#farm-table-panel button.fts-btn:not([disabled])'),
    ],
    close:  () => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true })),
  },
];

let _gpNavTimer = 0, _gpMenuIdx = 0, _gpLastItemCount = 0, _gpActiveId = null;
let _gpDUWas = false, _gpDDWas = false, _gpDLWas = false, _gpDRWas = false;
let _gpNavAWas = false, _gpNavBWas = false;
let _gpMenuActive = false;
// Item qui a reçu le dernier 'gp-focus' : un menu qui affiche quelque chose au survol (bulle,
// carte choisie) l'écoute, la manette ne déclenchant aucun événement souris.
let _gpFocusEl = null;

document.addEventListener('mouseover', e => {
  if (!_gpActiveId) return;
  const menu = _GP_MENUS.find(m => m.id === _gpActiveId);
  if (!menu) return;
  const items = menu.items();
  const idx = items.findIndex(el => el === e.target || el.contains(e.target));
  if (idx >= 0) { _gpMenuIdx = idx; _gpFocusEl = items[idx]; _setFocus(items, idx); }
});

function _setFocus(items, idx) {
  items.forEach((el, i) => {
    el.style.outline   = i === idx ? '2px solid rgba(255,210,130,.9)' : '';
    el.style.boxShadow = i === idx ? '0 0 10px rgba(255,210,130,.3)'  : '';
  });
}

// Trouve l'item le plus proche dans la direction (dx, dy) selon positions DOM.
function _nearest(items, idx, dx, dy) {
  const c  = items[idx].getBoundingClientRect();
  const cx = (c.left + c.right) / 2, cy = (c.top + c.bottom) / 2;
  let best = -1, bestScore = Infinity;
  items.forEach((el, i) => {
    if (i === idx) return;
    const r = el.getBoundingClientRect();
    const rx = (r.left + r.right) / 2 - cx, ry = (r.top + r.bottom) / 2 - cy;
    if (dx !== 0 && Math.sign(rx) !== Math.sign(dx)) return;
    if (dy !== 0 && Math.sign(ry) !== Math.sign(dy)) return;
    // Écart perpendiculaire compté plein (distance « en L ») et pas au tiers :
    // sinon, dans la grille 2×2 de l'antenne, « gauche » depuis la carte du bas
    // à droite filait sur le lien « fermer » (pleine largeur, donc centré plus
    // à gauche) au lieu de la carte voisine sur la même rangée. Le poids ne
    // départage que plusieurs candidats : un seul item dans la direction reste
    // toujours atteignable (ex. « retour » sous la rangée des niveaux).
    const score = Math.abs(rx) + Math.abs(ry);
    if (score < bestScore) { bestScore = score; best = i; }
  });
  return best;
}

// Détecte la disposition : 'v' colonne, 'h' ligne, 'grid' 2D.
function _layout(items) {
  if (items.length < 2) return 'v';
  const rs  = items.map(el => el.getBoundingClientRect());
  const dxs = Math.max(...rs.map(r => r.left)) - Math.min(...rs.map(r => r.left));
  const dys = Math.max(...rs.map(r => r.top))  - Math.min(...rs.map(r => r.top));
  if (dxs < 20) return 'v';
  if (dys < 20) return 'h';
  return 'grid';
}

// Vrai pendant la frame où un menu manette est ouvert, y compris celle où un
// appui le ferme — permet à un mini-jeu d'ignorer un bouton déjà consommé par
// le menu (cf minigames/veillee/index.js, Croix = espace).
export function isGamepadMenuActive() { return _gpMenuActive; }
// Un overlay du registre est ouvert (menus, lobbys, antenne…) : main.js n'ouvre pas le menu Tab par-dessus.
export function isAnyMenuOpen() { return _GP_MENUS.some(m => m.isOpen()); }

export function updateGamepadMenuNav(dt) {
  const gp   = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null;
  const menu = _GP_MENUS.find(m => m.isOpen()) ?? null;

  if (!menu) {
    if (_gpActiveId !== null) {
      _GP_MENUS.forEach(m => m.items().forEach(el => {
        el.style.outline = ''; el.style.boxShadow = '';
      }));
      _gpActiveId = null;
      _gpFocusEl = null;
    }
    _gpMenuActive = false;
    _gpNavAWas = !!(gp?.buttons[0]?.pressed); _gpNavBWas = !!(gp?.buttons[1]?.pressed);
    _gpDUWas = !!(gp?.buttons[12]?.pressed);  _gpDDWas = !!(gp?.buttons[13]?.pressed);
    _gpDLWas = !!(gp?.buttons[14]?.pressed);  _gpDRWas = !!(gp?.buttons[15]?.pressed);
    return;
  }

  const items = menu.items();
  _gpMenuActive = items.length > 0;

  if (menu.id !== _gpActiveId || items.length !== _gpLastItemCount) {
    _gpMenuIdx = 0; _gpNavTimer = 0;
    _gpActiveId = menu.id; _gpLastItemCount = items.length;
  }

  if (items.length === 0) return;
  if (_gpMenuIdx >= items.length) _gpMenuIdx = 0;

  const sticks = gp && !menu.noSticks?.();
  const lx   = sticks ? (Math.abs(gp.axes[0]) > 0.2  ? gp.axes[0] : 0) : 0;
  const ly   = sticks ? (Math.abs(gp.axes[1]) > 0.2  ? gp.axes[1] : 0) : 0;
  const ry   = sticks ? (Math.abs(gp.axes[3]) > 0.22 ? gp.axes[3] : 0) : 0;

  if (ry) {
    let scrollTarget = items[_gpMenuIdx]?.parentElement;
    while (scrollTarget && scrollTarget !== document.body) {
      if (scrollTarget.scrollHeight > scrollTarget.clientHeight &&
          getComputedStyle(scrollTarget).overflowY !== 'visible') {
        scrollTarget.scrollTop += ry * 420 * dt;
        break;
      }
      scrollTarget = scrollTarget.parentElement;
    }
  }

  const gpDU = !!(gp?.buttons[12]?.pressed), gpDD = !!(gp?.buttons[13]?.pressed);
  const gpDL = !!(gp?.buttons[14]?.pressed), gpDR = !!(gp?.buttons[15]?.pressed);
  const gpA  = !!(gp?.buttons[0]?.pressed),  gpB  = !!(gp?.buttons[1]?.pressed);
  const can  = _gpNavTimer <= 0;

  const tryNav = (dx, dy) => {
    let next = _nearest(items, _gpMenuIdx, dx, dy);
    if (next < 0) {
      // Wrap uniquement pour les listes 1D dans leur axe naturel
      const lay = _layout(items);
      if ((lay === 'v' && dy !== 0) || (lay === 'h' && dx !== 0)) {
        next = dy > 0 || dx > 0
          ? (_gpMenuIdx + 1) % items.length
          : (_gpMenuIdx - 1 + items.length) % items.length;
      }
    }
    // Les sons de survol des menus écoutent mouseover, que la nav manette ne déclenche pas.
    if (next >= 0 && next !== _gpMenuIdx) { _gpMenuIdx = next; _gpNavTimer = 0.18; playHoverClick(); }
  };

  // Axe dominant pour le stick — évite les doubles déclenchements sur un stick diagonal
  const ax = Math.abs(lx), ay = Math.abs(ly);
  if ((gpDU && !_gpDUWas) || (ay >= ax && ly < -0.5 && can)) tryNav( 0, -1);
  if ((gpDD && !_gpDDWas) || (ay >= ax && ly >  0.5 && can)) tryNav( 0,  1);
  if ((gpDL && !_gpDLWas) || (ax >  ay && lx < -0.5 && can)) tryNav(-1,  0);
  if ((gpDR && !_gpDRWas) || (ax >  ay && lx >  0.5 && can)) tryNav( 1,  0);

  _gpNavTimer = Math.max(0, _gpNavTimer - dt);
  _gpDUWas = gpDU; _gpDDWas = gpDD; _gpDLWas = gpDL; _gpDRWas = gpDR;

  _setFocus(items, _gpMenuIdx);
  if (items[_gpMenuIdx] !== _gpFocusEl) {
    _gpFocusEl = items[_gpMenuIdx];
    _gpFocusEl.dispatchEvent(new CustomEvent('gp-focus', { bubbles: true }));
  }

  if (gpA && !_gpNavAWas) items[_gpMenuIdx]?.click();
  if (gpB && !_gpNavBWas) menu.close();
  _gpNavAWas = gpA; _gpNavBWas = gpB;
}

// ── ANIMATION ─────────────────────────────────────────────────────────────────
// Vitesse de rotation de base — les deux formes tournent en sens opposés
const BASE_SPEED_OUTER = 0.4;
const BASE_SPEED_INNER = 0.7;

// Le Scaphandre, à chaque image (main.js), rail compris : flying = le groupe joueur y sert de vaisseau.
// Tout se lit sur ce que movePlayer a fait du groupe : distance parcourue, cap, vitesse.
let _avDist = 0, _avStill = 0, _avTurn = 0, _avAcc = 0, _avSpeed = 0, _avFacing = 0, _danceAt = -1e9;
const _avLast = new THREE.Vector3();
export function animateAvatar(dt, flying = false) {
  _syncAvatar();
  const jumped = _jumpEvt, landed = _landEvt;
  _jumpEvt = 0; _landEvt = 0;
  const dx = player.position.x - _avLast.x, dz = player.position.z - _avLast.z;
  _avLast.copy(player.position);
  if (!scaph.group.visible || dt <= 0) return;
  // Au-delà de 3 u en une image, c'est une téléportation (chargement, portail), pas une foulée.
  const d = Math.hypot(dx, dz), step = d > 3 && !flying ? 0 : d;
  _avDist += step;
  const speed = lerp(_avSpeed, step / dt, Math.min(1, dt * 12));
  _avAcc = lerp(_avAcc, (speed - _avSpeed) / dt, Math.min(1, dt * 10));
  _avSpeed = speed;
  let df = player.rotation.y - _avFacing;
  while (df >  Math.PI) df -= Math.PI * 2;
  while (df < -Math.PI) df += Math.PI * 2;
  _avFacing = player.rotation.y;
  _avTurn = lerp(_avTurn, df / dt, Math.min(1, dt * 8));
  _avStill = speed < .3 && isOnGround ? _avStill + dt : 0;
  const now = performance.now();
  scaph.update({
    dt, t: now / 1000,
    // Le cœur ne bat sur le temps qu'en mode danse (animatePlayerBob), comme la boule.
    beat: now - _danceAt < 100 ? beatImpulse() : 0,
    speed, sprintT: _sprintT, onGround: isOnGround, vy: velocityY, jumped, landed,
    gliding: _gliding, flying, turn: _avTurn, accF: _avAcc, dist: _avDist, still: _avStill,
  });
}

export function animatePlayerBob(dt) {
  _danceAt = performance.now();
  const pulse = 1 + beatImpulse() * 0.22;
  const bob   = beatImpulse() * 0.10;

  // Rotation continue — axe différent pour chaque forme
  outerForm.rotation.y += dt * BASE_SPEED_OUTER;
  outerForm.rotation.x += dt * BASE_SPEED_OUTER * 0.6;
  innerForm.rotation.y -= dt * BASE_SPEED_INNER;
  innerForm.rotation.z += dt * BASE_SPEED_INNER * 0.5;

  // Pulse au beat — combine avec les effets saut/dash
  outerForm.scale.set(pulse, _scaleY * pulse, _scaleZ * pulse);
  innerForm.scale.set(pulse * 0.85, _scaleY * pulse * 0.85, pulse * 0.85);

  // Bob vertical léger
  outerForm.position.y = .9 + bob;
  innerForm.position.y = .9 + bob;
  playerLight.position.y = _lightY + bob;
  playerLight.intensity = lightFlash + beatImpulse() * 0.8;
}

