import * as THREE from 'three';
import { scene, camera, renderer, H, BOUND, lerp } from './world.js';

// ── PLAYER MESH ───────────────────────────────────────────────────────────────
const player = new THREE.Group();

const body = new THREE.Mesh(
  new THREE.BoxGeometry(.5, .7, .3),
  new THREE.MeshPhongMaterial({ color: 0xEEDDBB, flatShading: true })
);
body.position.y = .75;
player.add(body);

const head = new THREE.Mesh(
  new THREE.BoxGeometry(.38, .38, .38),
  new THREE.MeshPhongMaterial({ color: 0xFFE8CC, flatShading: true })
);
head.position.y = 1.35;
player.add(head);

const shadow = new THREE.Mesh(
  new THREE.CircleGeometry(.38, 8),
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .16 })
);
shadow.rotation.x = -Math.PI / 2;
scene.add(shadow);

player.position.set(0, H(0, 0), 0);
scene.add(player);

// ── CAMERA ────────────────────────────────────────────────────────────────────
let camTheta = 0, camPhi = .28;
const CAM_DIST = 7;
const camPos   = new THREE.Vector3(0, H(0,0) + 2.2 + Math.sin(.28) * CAM_DIST, CAM_DIST);
const camLook  = new THREE.Vector3(0, H(0,0) + 1.1, 0);
const _camT    = new THREE.Vector3();
const _lookT   = new THREE.Vector3();
camera.position.copy(camPos);
camera.lookAt(camLook);

export function applyCamera() {
  const px = player.position.x, py = player.position.y, pz = player.position.z;
  _camT.set(
    px + Math.sin(camTheta) * Math.cos(camPhi) * CAM_DIST,
    py + 2.2 + Math.sin(camPhi) * CAM_DIST,
    pz + Math.cos(camTheta) * Math.cos(camPhi) * CAM_DIST
  );
  _camT.y = Math.max(_camT.y, H(_camT.x, _camT.z) + .5);
  camPos.lerp(_camT, .1);
  camera.position.copy(camPos);
  _lookT.set(px, py + 1.1, pz);
  camLook.lerp(_lookT, .12);
  camera.lookAt(camLook);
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
  camTheta -= (e.clientX - mX) * .004;
  camPhi = Math.max(-.05, Math.min(.65, camPhi - (e.clientY - mY) * .003));
  mX = e.clientX; mY = e.clientY;
});
window.addEventListener('mouseup', () => mDown = false);

const joyDot = document.getElementById('joy-dot');
const JOY_R  = 48;
let joyId = null, joyX = 0, joyY = 0, joyDX = 0, joyDY = 0;
export let camId = null;
let camTX = 0, camTY = 0;

renderer.domElement.addEventListener('touchstart', e => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.clientX < 160 && t.clientY > innerHeight - 160 && joyId === null) {
      joyId = t.identifier;
      const r = document.getElementById('joy').getBoundingClientRect();
      joyX = r.left + r.width / 2; joyY = r.top + r.height / 2;
    } else if (camId === null) {
      camId = t.identifier; camTX = t.clientX; camTY = t.clientY;
    }
  }
}, { passive: false });

renderer.domElement.addEventListener('touchmove', e => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === joyId) {
      const dx = t.clientX - joyX, dy = t.clientY - joyY;
      const len = Math.sqrt(dx*dx+dy*dy) || 1, cl = Math.min(len, JOY_R);
      joyDX = dx/len*cl/JOY_R; joyDY = dy/len*cl/JOY_R;
      joyDot.style.transform = `translate(calc(-50% + ${joyDX*JOY_R*.7}px),calc(-50% + ${joyDY*JOY_R*.7}px))`;
    } else if (t.identifier === camId) {
      camTheta -= (t.clientX - camTX) * .004;
      camPhi = Math.max(-.05, Math.min(.65, camPhi - (t.clientY - camTY) * .003));
      camTX = t.clientX; camTY = t.clientY;
    }
  }
}, { passive: false });

renderer.domElement.addEventListener('touchend', e => {
  for (const t of e.changedTouches) {
    if (t.identifier === joyId) { joyId = null; joyDX = 0; joyDY = 0; joyDot.style.transform = 'translate(-50%,-50%)'; }
    if (t.identifier === camId) camId = null;
  }
}, { passive: false });

// ── MOVEMENT ──────────────────────────────────────────────────────────────────
const SPEED = 5;
let facing  = 0;

export function movePlayer(dt) {
  let mx = 0, mz = 0;
  if (keys['KeyW'] || keys['ArrowUp'])    mz = -1;
  if (keys['KeyS'] || keys['ArrowDown'])  mz =  1;
  if (keys['KeyA'] || keys['ArrowLeft'])  mx = -1;
  if (keys['KeyD'] || keys['ArrowRight']) mx =  1;
  if (joyId !== null) { mx = joyDX; mz = joyDY; }

  if (Math.abs(mx) > .02 || Math.abs(mz) > .02) {
    const fX = -Math.sin(camTheta), fZ = -Math.cos(camTheta);
    const rX =  Math.cos(camTheta), rZ = -Math.sin(camTheta);
    let tX = fX * (-mz) + rX * mx;
    let tZ = fZ * (-mz) + rZ * mx;
    const len = Math.sqrt(tX*tX+tZ*tZ) || 1;
    tX /= len; tZ /= len;

    player.position.x = Math.max(-BOUND, Math.min(BOUND, player.position.x + tX * SPEED * dt));
    player.position.z = Math.max(-BOUND, Math.min(BOUND, player.position.z + tZ * SPEED * dt));
    player.position.y = H(player.position.x, player.position.z);
    shadow.position.set(player.position.x, player.position.y + .02, player.position.z);

    const tf = Math.atan2(tX, tZ);
    let df = tf - facing;
    while (df >  Math.PI) df -= Math.PI * 2;
    while (df < -Math.PI) df += Math.PI * 2;
    facing += df * .18;
    player.rotation.y = facing;
    if (!mDown && camId === null) nudgeCameraToFacing();
  }
}

// Getter pour que npc.js puisse lire la position sans import circulaire
export function getPlayer() { return player; }
