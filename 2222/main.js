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

const ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X'];

function refreshShop() {
  const c = getCandies();
  document.querySelectorAll('.shop-item[data-buy]').forEach(item => {
    const id    = item.dataset.buy;
    const price = getUpgradePrice(id);
    const priceEl = item.querySelector('[data-price]');
    if (priceEl) priceEl.textContent = `${formatPrice(price)}`;

    // Mise à jour des indicateurs de niveau dans les SVG
    if (id === 'extraJumps') {
      const el = document.getElementById('jump-level-svg');
      if (el) el.textContent = String(2 + upgrades.extraJumps);
    }
    if (id === 'dashCooldown') {
      const el = document.getElementById('dash-level-svg');
      if (el) el.textContent = ROMAN[upgrades.dashCooldownLevel] ?? String(upgrades.dashCooldownLevel + 1);
    }
    if (id === 'comboCooldown') {
      const el = document.getElementById('combo-cooldown-level-svg');
      if (el) el.textContent = ROMAN[upgrades.comboCooldownLevel] ?? String(upgrades.comboCooldownLevel + 1);
    }

    const already = id === 'glide' && upgrades.glide;
    const locked  = (id === 'upgradeJumpCube' && upgrades.jumpCubes === 0)
                 || (id === 'upgradeDashCube'  && upgrades.dashCubes  === 0);

    item.classList.toggle('shop-item--bought',    already);
    item.classList.toggle('shop-item--disabled',  !already && (locked || c < price));
  });
}

const shopHint = document.getElementById('shop-hint');

document.querySelectorAll('.shop-item[data-buy]').forEach(item => {
  // item.addEventListener('mouseenter', () => {
  //   const id    = item.dataset.buy;
  //   const price = getUpgradePrice(id);
  //   const hint  = item.dataset.hint || id;
  //   shopHint.textContent = `${hint} — ${formatPrice(price)} candies`;
  // });
  // item.addEventListener('mouseleave', () => { shopHint.textContent = ''; });

  item.addEventListener('click', () => {
    const id = item.dataset.buy;
    if (item.classList.contains('shop-item--disabled') || item.classList.contains('shop-item--bought')) return;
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
