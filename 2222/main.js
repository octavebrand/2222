import * as THREE from 'three';
import { renderer, scene, camera, terrainMesh_ } from './world.js';
import { updateDayNight, clouds, ambLight }      from './sky.js';
import { movePlayer, applyCamera,
         animatePlayerBob, getPlayer }           from './player.js';
import { updateNPCProximity, updateNPCs,
         danceMode, ballMode, whiteFloorMode }   from './npc.js';
import { updateStreaks }                          from './streaks.js';
import { populateWorld, swapTrees }              from './scatter.js';
import { updateBeat, beatSin }                   from './beat.js';
import { animateVegetation }                     from './vegetation.js';
import { getCandies, getMultiplicateur, updateIdle,
         buyUpgrade, getUpgradePrice, upgrades,
         isShopOpen, setShopOpen }                  from './idle.js';
import { spawnFactory, updateFactories }             from './factories.js';

populateWorld();

// ── SHOP ──────────────────────────────────────────────────────────────────────
const shopEl = document.getElementById('shop');

function formatPrice(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

function refreshShop() {
  const c = getCandies();
  document.querySelectorAll('[data-buy]').forEach(btn => {
    const id    = btn.dataset.buy;
    const price = getUpgradePrice(id);
    const priceEl = btn.closest('.shop-item').querySelector('[data-price]');
    if (priceEl) priceEl.textContent = `${formatPrice(price)} candies`;

    const already = id === 'glide' && upgrades.glide;

    if (id === 'extraJumps') {
      const nameEl = document.getElementById('jump-item-name');
      if (nameEl) nameEl.textContent = `${2 + upgrades.extraJumps} sauts`;
    }
    if (id === 'dashCooldown') {
      const nameEl = document.getElementById('dash-cooldown-name');
      if (nameEl) nameEl.textContent = `Dash rapide ×${upgrades.dashCooldownLevel + 1}`;
    }
    if (id === 'upgradeJumpCube') {
      const nameEl = document.getElementById('upgrade-jump-cube-name');
      if (nameEl) nameEl.textContent = `Jump Cube niv.${upgrades.jumpCubeLevel + 1}`;
      btn.disabled = upgrades.jumpCubes === 0 || c < price;
      btn.textContent = 'Acheter';
      return;
    }
    if (id === 'upgradeDashCube') {
      const nameEl = document.getElementById('upgrade-dash-cube-name');
      if (nameEl) nameEl.textContent = `Dash Cube niv.${upgrades.dashCubeLevel + 1}`;
      btn.disabled = upgrades.dashCubes === 0 || c < price;
      btn.textContent = 'Acheter';
      return;
    }

    btn.disabled = already || c < price;
    btn.textContent = already ? 'Acheté' : 'Acheter';
  });
}

document.querySelectorAll('[data-buy]').forEach(btn => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.buy;
    if (buyUpgrade(id)) {
      if (id === 'jumpCube') spawnFactory('jump');
      if (id === 'dashCube') spawnFactory('dash');
      refreshShop();
    }
  });
});

document.getElementById('shop-close').addEventListener('click', () => {
  shopEl.style.display = 'none'; setShopOpen(false);
});

window.addEventListener('keydown', e => {
  if (e.code === 'Tab') {
    e.preventDefault();
    const open = shopEl.style.display !== 'none';
    shopEl.style.display = open ? 'none' : 'block';
    setShopOpen(!open);
    if (!open) refreshShop();
  }
});

// Couleur ambiante de base — sauvegardée pour le danceMode
const _ambientBase = ambLight.color.clone();

let prevT              = 0;
let prevBallMode       = false;
let prevWhiteFloorMode = false;
const _origTerrainMat  = terrainMesh_.material;
const _whiteMat        = new THREE.MeshPhongMaterial({ color: 0xBBCCFF, emissive: 0x6688FF, emissiveIntensity: 0.12, flatShading: true });

function loop(t) {
  requestAnimationFrame(loop);
  const dt  = Math.min((t - prevT) / 1000, .05);
  const now = t / 1000;
  prevT = t;

  if (ballMode !== prevBallMode) {
    prevBallMode = ballMode;
    swapTrees(ballMode ? 'balls' : 'normal');
  }

  if (whiteFloorMode !== prevWhiteFloorMode) {
    prevWhiteFloorMode = whiteFloorMode;
    terrainMesh_.material = whiteFloorMode ? _whiteMat : _origTerrainMat;
  }

  updateIdle(dt);
  updateFactories(dt, now);
  updateBeat(dt);

  movePlayer(dt);

  // Animations beat — seulement en danceMode
  if (danceMode) {
    animatePlayerBob(dt);
    animateVegetation();
    // Fog qui pulse au BPM — léger changement de distance
    scene.fog.far  = 140 + beatSin() * 18;
    scene.fog.near = 40  + beatSin() * 6;
    // Lumière ambiante plus chaude et orange
    ambLight.color.setHex(0xFF8844);
  } else {
    // Fog stable
    scene.fog.far  = 140;
    scene.fog.near = 40;
    // Lumière ambiante normale (gérée par le cycle jour/nuit)
  }

  const playerPos = getPlayer().position;
  updateNPCs(dt, now, playerPos);
  updateNPCProximity();

  updateDayNight(dt);

  clouds.forEach(c => {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > 150) c.position.x = -150;
  });

  const multi = getMultiplicateur();
  document.getElementById('candies-count').textContent =
    String(Math.floor(getCandies())).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const multiEl = document.getElementById('multi-display');
  if (multi > 1) { multiEl.textContent = `x${multi}`; multiEl.style.display = ''; }
  else           { multiEl.style.display = 'none'; }

  updateStreaks(dt);
  applyCamera();
  renderer.render(scene, camera);
}

requestAnimationFrame(loop);
