import * as THREE from 'three';
import { scene, camera, renderer, lerp, stairHeightAt } from './world.js';
import { activeHeightFn, activeBoundCX, activeBoundCZ, activeBoundR, activeBoundShape } from './levelManager.js';
import { beatImpulse } from './beat.js';
import { addData, upgrades, isShopOpen, isObservatoryOpen, getSpeedBuff, getJumpBuff } from './idle.js';
import { getSonarSpeedMult, getSonarJumpMult } from './minigames/sonar.js';
import { resolvePosition } from './collision.js';

export let gameStarted = false;
export function setGameStarted() { gameStarted = true; }

// ── PLAYER MESH — deux formes emboîtées ivoire chaud ─────────────────────────
const player = new THREE.Group();

// Forme extérieure — icosaèdre plus grand, wireframe-like flatShading
const outerMat = new THREE.MeshPhongMaterial({
  color: 0xFFF5E4,
  emissive: 0xFFEED0,
  emissiveIntensity: .55,
  transparent: true,
  opacity: .82,
});
const outerForm = new THREE.Mesh(new THREE.SphereGeometry(.55, 32, 24), outerMat);
outerForm.position.y = .9;
player.add(outerForm);

// Forme intérieure — octaèdre plus petit, plus lumineux
const innerMat = new THREE.MeshPhongMaterial({
  color: 0xFFFFFF,
  emissive: 0xFFF8EE,
  emissiveIntensity: 1.1,
});
const innerForm = new THREE.Mesh(new THREE.SphereGeometry(.28, 24, 16), innerMat);
innerForm.position.y = .9;
player.add(innerForm);

// Lumière ponctuelle émanante
const playerLight = new THREE.PointLight(0xFFEECC, 1.2, 6);
playerLight.position.y = .9;
player.add(playerLight);

// Ombre au sol
const shadow = new THREE.Mesh(
  new THREE.CircleGeometry(.32, 8),
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .13 })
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
// fixe (ex. vue quasi-plongeante façon GTA1/2, cf level5.js/enterGtaView) —
// null = comportement normal. À remettre à null dans unload(), sinon ça fuit
// sur le niveau suivant.
let phiRangeOverride = null;
export function setPhiRangeOverride(range) { phiRangeOverride = range; }
let camDistOverride = null;
export function setCamDistOverride(v) { camDistOverride = v; }
export function setCamPhi(v) { camPhi = v; }
// Contrairement à setPhiRangeOverride(null)/setCamDistOverride(null), qui ne
// font qu'arrêter de CONTRAINDRE camPhi, celui-ci a besoin d'être remis
// explicitement à sa valeur par défaut : sinon il reste bloqué là où
// setCamPhi() l'a laissé (ex. vue de dessus) même une fois la contrainte levée.
export function resetCamPhi() { camPhi = DEFAULT_CAM_PHI; }
const camPos   = new THREE.Vector3(0, activeHeightFn(0,0) + 2.2 + Math.sin(.28) * 7, 7);
const camLook  = new THREE.Vector3(0, activeHeightFn(0,0) + 1.1, 0);
const _camT    = new THREE.Vector3();
const _lookT   = new THREE.Vector3();
camera.position.copy(camPos);
camera.lookAt(camLook);

// ── OBSERVATOIRE — dérive libre à travers le champ de planètes ────────────────
// La souris influence le cap plutôt que de le fixer directement (interpolation
// lente vers camTheta/camPhi) : on est emmené, on ne pilote pas franchement —
// l'effet "Futuroscope" plutôt qu'un simple regard libre immobile.
const _obsPos     = new THREE.Vector3();
const _obsCenter  = new THREE.Vector3();
const _obsDir     = new THREE.Vector3();
const _obsLook    = new THREE.Vector3();
let _obsHeadTheta = 0, _obsHeadPhi = 0;
const DRIFT_SPEED = 3.2;
const DRIFT_MAX_R = 280;

export function resetObservatoryCamera(cx, cy, cz) {
  _obsPos.set(player.position.x, player.position.y + 2, player.position.z);
  _obsCenter.set(cx, cy, cz);
  _obsHeadTheta = camTheta;
  _obsHeadPhi   = camPhi;
}

function _updateObservatoryDrift(dt) {
  const k = Math.min(1, dt * 0.6);
  _obsHeadTheta += (camTheta - _obsHeadTheta) * k;
  _obsHeadPhi   += (camPhi   - _obsHeadPhi)   * k;

  _obsDir.set(
    -Math.sin(_obsHeadTheta) * Math.cos(_obsHeadPhi),
    Math.sin(_obsHeadPhi),
    -Math.cos(_obsHeadTheta) * Math.cos(_obsHeadPhi)
  );
  _obsPos.addScaledVector(_obsDir, DRIFT_SPEED * dt);

  // Ne jamais dériver hors de la zone où vivent les planètes
  const fromCenter = _obsPos.clone().sub(_obsCenter);
  if (fromCenter.length() > DRIFT_MAX_R) {
    fromCenter.setLength(DRIFT_MAX_R);
    _obsPos.copy(_obsCenter).add(fromCenter);
  }

  camera.position.copy(_obsPos);
  _obsLook.copy(_obsPos).add(_obsDir);
  camera.lookAt(_obsLook);
}

export function applyCamera(dt = 0.016) {
  const isFPS = upgrades.fps === 2;
  outerForm.visible = !isFPS && !isObservatoryOpen;
  innerForm.visible = !isFPS && !isObservatoryOpen;
  camera.up.set(0, 1, 0);

  if (isObservatoryOpen) { _updateObservatoryDrift(dt); return; }

  const px = player.position.x, py = player.position.y, pz = player.position.z;

  if (isFPS) {
    camera.position.set(px, py + 0.85, pz);
    camera.lookAt(
      px - Math.sin(camTheta) * Math.cos(camPhi) * 10,
      py + 0.85 - Math.sin(camPhi) * 10,
      pz - Math.cos(camTheta) * Math.cos(camPhi) * 10
    );
  } else {
    const CAM_DIST = camDistOverride ?? (CAM_DIST_LEVELS[upgrades.cameraZoomActive] ?? 7);
    _camT.set(
      px + Math.sin(camTheta) * Math.cos(camPhi) * CAM_DIST,
      py + 2.2 + Math.sin(camPhi) * CAM_DIST,
      pz + Math.cos(camTheta) * Math.cos(camPhi) * CAM_DIST
    );
    _camT.y = Math.max(_camT.y, activeHeightFn(_camT.x, _camT.z) + .5);
    camPos.lerp(_camT, .1);
    camera.position.copy(camPos);
    _lookT.set(px, py + 1.1, pz);
    camLook.lerp(_lookT, .12);
    camera.lookAt(camLook);
  }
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

export let mDown = false;
let mX = 0, mY = 0;
renderer.domElement.addEventListener('mousedown', e => { mDown = true; mX = e.clientX; mY = e.clientY; });
window.addEventListener('mousemove', e => {
  if (!mDown) return;
  const _wideLook = upgrades.fps === 2 || isObservatoryOpen;
  const [phiMin, phiMax] = phiRangeOverride ?? (_wideLook ? [-1.2, 1.2] : [-.05, .65]);
  camTheta -= (e.clientX - mX) * .004;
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
        const _wideLook = upgrades.fps === 2 || isObservatoryOpen;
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
const SPEED   = 5;
let facing    = 0;
let lastMoveX = 0, lastMoveZ = -1;

// ── JUMP ──────────────────────────────────────────────────────────────────────
let velocityY    = 0;
let isOnGround   = true;
let jumpsLeft    = 1;
let squashTimer  = 0;
const SQUASH_DUR = 0.15;
let spaceWasDown = false;

// Un niveau peut interdire le saut (ex. le restaurant) et se faire prévenir de
// chaque tentative plutôt que de la laisser simplement échouer en silence.
let jumpBlocked     = false;
let _onJumpBlocked  = null;
export function setJumpBlocked(v) { jumpBlocked = v; }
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
    addData(1);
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
  if (keys['KeyA'] || keys['ArrowLeft'])  mx = -1;
  if (keys['KeyD'] || keys['ArrowRight']) mx =  1;
  if (joyId !== null)                       { mx = joyDX; mz = joyDY; }
  else if (!_gpMenuActive && (gpLX || gpLY)) { mx = gpLX;  mz = gpLY;  }

  // En FPS : A/D tournent la caméra au lieu de strafer
  if (upgrades.fps === 2 && mx !== 0) {
    camTheta -= mx * 2.0 * dt;
    mx = 0;
  }

  // Stick droit → caméra
  if (gpRX || gpRY) {
    const _wideLook = upgrades.fps === 2 || isObservatoryOpen;
    camTheta -= gpRX * 2.5 * dt;
    camPhi = Math.max(_wideLook ? -1.2 : -.05, Math.min(_wideLook ? 1.2 : .65, camPhi - gpRY * 1.5 * dt));
  }

  // Direction caméra-relative
  const fX = -Math.sin(camTheta), fZ = -Math.cos(camTheta);
  const rX =  Math.cos(camTheta), rZ = -Math.sin(camTheta);
  let tX = fX * (-mz) + rX * mx;
  let tZ = fZ * (-mz) + rZ * mx;
  const rawLen = Math.sqrt(tX*tX + tZ*tZ);
  if (rawLen > 0.02) { tX /= rawLen; tZ /= rawLen; lastMoveX = tX; lastMoveZ = tZ; }
  else               { tX = lastMoveX; tZ = lastMoveZ; }

  if (gpB  && !_gpBWas)     document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
  if (gpY  && !_gpYWas)     document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
  if (gpSt && !_gpStartWas) document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab',  bubbles: true }));
  _gpBWas = gpB; _gpYWas = gpY; _gpStartWas = gpSt;
  _gpAWas = gpA;

  if (isShopOpen)        { spaceWasDown = true; shiftWasDown = true; _gpXWas = gpX; return; }
  if (isObservatoryOpen) { spaceWasDown = true; shiftWasDown = true; _gpXWas = gpX; return; }
  if (_gpMenuActive)     { spaceWasDown = true; shiftWasDown = true; _gpXWas = gpX; return; }

  // ── JUMP ────────────────────────────────────────────────────────────────────
  const spaceDown = !!keys['Space'] || (gpA && !_gpMenuActive);
  if ((spaceDown && !spaceWasDown) || touchJump) {
    if (touchJump) { touchJump = false; touchJumpActive = true; }
    if (jumpBlocked) {
      if (_onJumpBlocked) _onJumpBlocked();
    } else if (jumpsLeft > 0) {
      velocityY  = 8 * getSonarJumpMult();
      isOnGround = false;
      jumpsLeft--;
      addData(1);
    }
  }
  spaceWasDown = spaceDown;

  // Planer tactile : vrai tant que le doigt droit est maintenu après un saut tactile
  touchGlide = touchJumpActive && rightId !== null;

  // ── DASH / SPRINT ────────────────────────────────────────────────────────────
  const shiftDown = !!(keys['ShiftLeft'] || keys['ShiftRight']);

  if (HOLD_SPRINT) {
    const sprinting = shiftDown || (gpX && !_gpMenuActive);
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
  if (HOLD_SPRINT) {
    if (rawLen > 0.02) {
      const sprintMult = 1 + (SPRINT_BASE - 1 + upgrades.dashCooldownLevel * SPRINT_PER_LVL) * _sprintT;
      const nx = player.position.x + tX * SPEED * getSpeedBuff() * getSonarSpeedMult() * sprintMult * dt;
      const nz = player.position.z + tZ * SPEED * getSpeedBuff() * getSonarSpeedMult() * sprintMult * dt;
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
    const nx = player.position.x + tX * SPEED * getSpeedBuff() * getSonarSpeedMult() * dt;
    const nz = player.position.z + tZ * SPEED * getSpeedBuff() * getSonarSpeedMult() * dt;
    ({ x: player.position.x, z: player.position.z } = clampXZ(nx, nz));
  }

  // ── COLLISION BÂTIMENTS ─────────────────────────────────────────────────────
  const { x: rcx, z: rcz } = resolvePosition(player.position.x, player.position.z, 0.62, player.position.y);
  ({ x: player.position.x, z: player.position.z } = clampXZ(rcx, rcz));

  // Rotation caméra — active même pendant un dash
  if (rawLen > 0.02 && mz <= 0.1) {
    const tf = Math.atan2(tX, tZ);
    let df = tf - facing;
    while (df >  Math.PI) df -= Math.PI * 2;
    while (df < -Math.PI) df += Math.PI * 2;
    facing += df * .32;
    player.rotation.y = facing;
    if (!mDown && camId === null && upgrades.fps !== 2) nudgeCameraToFacing();
  }

  // ── PHYSIQUE VERTICALE ──────────────────────────────────────────────────────
  const stairY  = stairHeightAt(player.position.x, player.position.z);
  const groundY = stairY !== null
    ? Math.max(stairY, activeHeightFn(player.position.x, player.position.z))
    : activeHeightFn(player.position.x, player.position.z);
  if (!isOnGround) {
    if (upgrades.glide && (spaceDown || touchGlide) && velocityY < 0) {
      velocityY = Math.max(velocityY - 4 * dt, -1.2);
    } else {
      velocityY -= 22 * dt;
    }
    player.position.y += velocityY * dt;
    if (player.position.y <= groundY) {
      player.position.y = groundY;
      velocityY      = 0;
      isOnGround     = true;
      jumpsLeft      = 1 + upgrades.extraJumps + getJumpBuff();
      squashTimer    = SQUASH_DUR;
      lightFlash     = 4.0;
      touchJumpActive = false;
    }
  } else {
    player.position.y = groundY;
    jumpsLeft = 1 + upgrades.extraJumps;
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
}

// Getter pour que npc.js puisse lire la position sans import circulaire
export function getPlayer() { return player; }
export function setVelocityY(v) { velocityY = v; }

// yaw : cap de spawn (0 = vue par défaut). Un niveau peut vouloir démarrer
// tourné (ex. level9 : vue sur la plage plutôt que sur le volcan) — passer
// Math.PI pour un demi-tour.
export function snapCamera(yaw = 0) {
  camTheta  = yaw;
  facing    = Math.PI + yaw;
  lastMoveX = Math.sin(yaw);
  lastMoveZ = -Math.cos(yaw);
  const px = player.position.x, py = player.position.y, pz = player.position.z;
  const CAM_DIST = CAM_DIST_LEVELS[upgrades.cameraZoomActive] ?? 7;
  camPos.set(px + Math.sin(yaw) * CAM_DIST, py + 2.2 + Math.sin(camPhi) * CAM_DIST, pz + Math.cos(yaw) * CAM_DIST);
  camLook.set(px, py + 1.1, pz);
}

// ── GAMEPAD MENU NAV ──────────────────────────────────────────────────────────

const _introVisible = () => document.getElementById('intro-screen')?.style.display !== 'none';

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
    items:  () => [...document.querySelectorAll('.level-dot, #btn-back')],
    close:  () => document.getElementById('btn-back')?.click(),
  },
  {
    id:     'dialogue',
    isOpen: () => !!document.getElementById('dialogue')?.classList.contains('visible'),
    items:  () => [...document.querySelectorAll('#dialogue-text button')],
    close:  () => document.getElementById('dialogue-close')?.click(),
  },
  {
    id:     'rshop',
    isOpen: () => document.getElementById('runner-shop')?.style.display === 'block',
    items:  () => [...document.querySelectorAll('.rshop-item:not(.rshop-item--disabled)')],
    close:  () => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', bubbles: true })),
  },
  {
    id:     'shop',
    isOpen: () => document.getElementById('shop')?.style.display === 'block',
    items:  () => [...document.querySelectorAll('.shop-item:not(.shop-item--disabled):not(.shop-item--bought)')],
    close:  () => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', bubbles: true })),
  },
  {
    id:     'farmtable',
    isOpen: () => document.getElementById('farm-table')?.style.display === 'flex',
    items:  () => [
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

document.addEventListener('mouseover', e => {
  if (!_gpActiveId) return;
  const menu = _GP_MENUS.find(m => m.id === _gpActiveId);
  if (!menu) return;
  const items = menu.items();
  const idx = items.findIndex(el => el === e.target || el.contains(e.target));
  if (idx >= 0) { _gpMenuIdx = idx; _setFocus(items, idx); }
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
    const score = (dx !== 0 ? Math.abs(rx) : Math.abs(ry)) + (dx !== 0 ? Math.abs(ry) : Math.abs(rx)) * 0.3;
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

export function updateGamepadMenuNav(dt) {
  const gp   = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null;
  const menu = _GP_MENUS.find(m => m.isOpen()) ?? null;

  if (!menu) {
    if (_gpActiveId !== null) {
      _GP_MENUS.forEach(m => m.items().forEach(el => {
        el.style.outline = ''; el.style.boxShadow = '';
      }));
      _gpActiveId = null;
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

  const lx   = gp ? (Math.abs(gp.axes[0]) > 0.2  ? gp.axes[0] : 0) : 0;
  const ly   = gp ? (Math.abs(gp.axes[1]) > 0.2  ? gp.axes[1] : 0) : 0;
  const ry   = gp ? (Math.abs(gp.axes[3]) > 0.22 ? gp.axes[3] : 0) : 0;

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
    if (next >= 0 && next !== _gpMenuIdx) { _gpMenuIdx = next; _gpNavTimer = 0.18; }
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

  if (gpA && !_gpNavAWas) items[_gpMenuIdx]?.click();
  if (gpB && !_gpNavBWas) menu.close();
  _gpNavAWas = gpA; _gpNavBWas = gpB;
}

// ── ANIMATION ─────────────────────────────────────────────────────────────────
// Vitesse de rotation de base — les deux formes tournent en sens opposés
const BASE_SPEED_OUTER = 0.4;
const BASE_SPEED_INNER = 0.7;

export function animatePlayerBob(dt) {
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
  playerLight.position.y = .9 + bob;
  playerLight.intensity = lightFlash + beatImpulse() * 0.8;
}

