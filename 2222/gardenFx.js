// Effets du jardin des spores (ECONOMIE.md, phase 3) joués dans tous les niveaux d'exploration,
// jamais pendant le mode de tir ni en course. Minuteries : activateGardenFx (idle.js).
// Gravité lunaire et taille de la sonde : player.js ; spores ×2/×3/×5 : spores.js.
import * as THREE from 'three';
import { scene, renderer } from './world.js';
import { hasGardenFx } from './idle.js';
import { getPlayer } from './player.js';
import { currentLevel } from './levelManager.js';
import { isIslandShooterActive } from './minigames/islandShooter/index.js';
import { LV } from './levelIds.js';

const FIREFLY_N = 24, PETAL_N = 140, PETAL_BOX = 12, PETAL_H = 10;
const _d = new THREE.Object3D();
const _col = new THREE.Color();
let _flies = null, _petals = null, _petalData = null, _fogTint = null;

const _active = () => !isIslandShooterActive() && currentLevel !== LV.RUNNER;

// Couleur du brouillard voulue par l'effet « brume » d'un combo (worldFx de spores.js).
export function setGardenFogTint(hex) { _fogTint = new THREE.Color(hex); }

function _buildFlies() {
  _flies = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 6, 4),
    new THREE.MeshBasicMaterial({ color: 0xE8FF60, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }), FIREFLY_N);
  _flies.frustumCulled = false;
  _flies.userData.seeds = Array.from({ length: FIREFLY_N }, () => ({ r: 0.9 + Math.random() * 1.6, h: 0.4 + Math.random() * 1.8, s: 0.4 + Math.random() * 0.8, p: Math.random() * 6.28 }));
  scene.add(_flies);
}
function _buildPetals() {
  _petals = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.22),
    new THREE.MeshBasicMaterial({ color: 0xFFBBCE, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false }), PETAL_N);
  _petals.frustumCulled = false;
  _petalData = Array.from({ length: PETAL_N }, () => ({ x: (Math.random() - .5) * 2 * PETAL_BOX, y: Math.random() * PETAL_H, z: (Math.random() - .5) * 2 * PETAL_BOX,
    vy: 0.6 + Math.random() * 0.6, sw: Math.random() * 6.28, rx: Math.random() * 6.28, rz: Math.random() * 6.28 }));
  scene.add(_petals);
}

export function updateGardenFx(dt) {
  const on = _active(), p = getPlayer().position, t = performance.now() / 1000;
  const flies = on && hasGardenFx('fireflies');
  if (flies && !_flies) _buildFlies();
  if (_flies) {
    _flies.visible = flies;
    if (flies) {
      _flies.userData.seeds.forEach((s, i) => {
        const a = t * s.s + s.p;
        _d.position.set(p.x + Math.cos(a) * s.r, p.y + s.h + Math.sin(t * 2 + s.p) * 0.25, p.z + Math.sin(a * 1.3) * s.r);
        _d.scale.setScalar(0.6 + 0.4 * Math.sin(t * 5 + s.p * 3));
        _d.updateMatrix(); _flies.setMatrixAt(i, _d.matrix);
      });
      _flies.instanceMatrix.needsUpdate = true;
    }
  }
  const petals = on && hasGardenFx('petals');
  if (petals && !_petals) _buildPetals();
  if (_petals) {
    _petals.visible = petals;
    if (petals) {
      _petalData.forEach((q, i) => {
        q.y -= q.vy * dt;
        if (q.y < -1) { q.y = PETAL_H; q.x = (Math.random() - .5) * 2 * PETAL_BOX; q.z = (Math.random() - .5) * 2 * PETAL_BOX; }
        q.rx += dt * 1.2; q.rz += dt * 0.8;
        _d.position.set(p.x + q.x + Math.sin(t + q.sw) * 0.6, p.y + q.y, p.z + q.z);
        _d.rotation.set(q.rx, q.sw, q.rz); _d.scale.setScalar(1);
        _d.updateMatrix(); _petals.setMatrixAt(i, _d.matrix);
      });
      _petals.instanceMatrix.needsUpdate = true;
    }
  }
}

// Après le ciel (sky.js réécrit le brouillard à chaque image), comme la pluie et la danse.
export function applyGardenAtmosphere() {
  if (!_active() || !scene.fog) return;
  let tinted = false;
  if (hasGardenFx('rainbow')) {
    _col.setHSL((performance.now() / 1000 * 0.05) % 1, 0.55, 0.55);
    scene.fog.color.lerp(_col, 0.6); tinted = true;
  } else if (hasGardenFx('fog') && _fogTint) {
    scene.fog.color.lerp(_fogTint, 0.7); tinted = true;
  }
  if (tinted) renderer.setClearColor(scene.fog.color);
}
