import { getCandies, getUpgradePrice, upgrades,
         buyUpgrade, getSteps, buyStepUpgrade,
         STEP_BUFFS, setShopOpen } from './idle.js';
import { spawnFactory } from './factories.js';
import { setWireframe, resetTerrain } from './world.js';
import { currentAtmosphere } from './levelManager.js';

const shopEl         = document.getElementById('shop');
const shopGridEl     = document.getElementById('shop-grid');
const stepShopViewEl = document.getElementById('step-shop-view');
const stepShopGridEl = document.getElementById('step-shop-grid');
const stepBalanceEl  = document.getElementById('step-shop-balance');

const ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X'];

function formatPrice(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

function refreshShop() {
  const c = getCandies();
  document.querySelectorAll('.shop-item[data-buy]').forEach(item => {
    const id    = item.dataset.buy;
    const price = getUpgradePrice(id);
    const priceEl = item.querySelector('[data-price]');
    if (priceEl) priceEl.textContent = formatPrice(price);

    if (id === 'extraJumps') {
      const el = document.getElementById('jump-level-svg');
      if (el) el.textContent = String(2 + upgrades.extraJumps);
    }
    if (id === 'dashCooldown') {
      const el = document.getElementById('dash-level-svg');
      if (el) el.textContent = ROMAN[upgrades.dashCooldownLevel] ?? String(upgrades.dashCooldownLevel + 1);
    }
    document.getElementById('badge-jumpCube').textContent        = upgrades.jumpCubes     || '';
    document.getElementById('badge-dashCube').textContent        = upgrades.dashCubes     || '';
    document.getElementById('badge-upgradeJumpCube').textContent = upgrades.jumpCubeLevel || '';
    document.getElementById('badge-upgradeDashCube').textContent = upgrades.dashCubeLevel || '';

    if (id === 'cameraZoom') {
      const badge = document.getElementById('badge-cameraZoom');
      const { cameraZoom: mx, cameraZoomActive: ac } = upgrades;
      if (badge) badge.textContent = mx > 0 ? `${ac}/${mx}` : '';
      const priceEl = item.querySelector('[data-price]');
      if (priceEl) priceEl.textContent = mx >= 3 ? '∞' : formatPrice(getUpgradePrice('cameraZoom'));
    }

    if (id === 'fps') {
      const badge = document.getElementById('badge-fps');
      if (badge) badge.textContent = upgrades.fps === 2 ? 'on' : '';
      const priceEl = item.querySelector('[data-price]');
      if (priceEl) priceEl.textContent = upgrades.fps > 0 ? '∞' : formatPrice(getUpgradePrice('fps'));
    }

    if (id === 'wireframe') {
      const badge = document.getElementById('badge-wireframe');
      if (badge) badge.textContent = upgrades.wireframe === 2 ? 'on' : '';
      const priceEl = item.querySelector('[data-price]');
      if (priceEl) priceEl.textContent = upgrades.wireframe > 0 ? '∞' : formatPrice(getUpgradePrice('wireframe'));
    }

    if (id === 'terrain') {
      const badge = document.getElementById('badge-terrain');
      if (badge) badge.textContent = upgrades.terrain === 2 ? 'on' : '';
      const priceEl = item.querySelector('[data-price]');
      if (priceEl) priceEl.textContent = upgrades.terrain > 0 ? '∞' : formatPrice(getUpgradePrice('terrain'));
    }

    const already   = (id === 'glide' && upgrades.glide);
    const isCamZoom   = (id === 'cameraZoom');
    const isFPS       = (id === 'fps');
    const isWireframe = (id === 'wireframe');
    const isTerrain   = (id === 'terrain');
    const locked  = (id === 'upgradeJumpCube' && upgrades.jumpCubes === 0)
                 || (id === 'upgradeDashCube'  && upgrades.dashCubes  === 0);
    item.classList.toggle('shop-item--bought', already);
    const camDisabled     = isCamZoom   && upgrades.cameraZoom === 0 && c < price;
    const fpsDisabled     = isFPS       && upgrades.fps         === 0 && c < price;
    const wireDisabled    = isWireframe && upgrades.wireframe   === 0 && c < price;
    const terrainDisabled = isTerrain   && upgrades.terrain     === 0 && c < price;
    item.classList.toggle('shop-item--disabled', !already && (
      isCamZoom ? camDisabled : isFPS ? fpsDisabled : isWireframe ? wireDisabled : isTerrain ? terrainDisabled : (locked || c < price)
    ));
  });
}

function refreshStepShop() {
  const s = getSteps();
  stepBalanceEl.textContent = `${formatPrice(s)} steps`;
  document.querySelectorAll('.shop-item[data-step-buy]').forEach(item => {
    const buff = STEP_BUFFS.find(b => b.id === item.dataset.stepBuy);
    if (buff) item.classList.toggle('shop-item--disabled', s < buff.price);
  });
}

export function closeShop() {
  shopEl.style.display         = 'none';
  stepShopViewEl.style.display = 'none';
  shopGridEl.style.display     = 'grid';
  setShopOpen(false);
}

export function openShop() {
  shopEl.style.display = 'block';
  setShopOpen(true);
  refreshShop();
}

export function initShop() {
  // Items du shop principal (handlers séparés pour cameraZoom, fps, wireframe)
  document.querySelectorAll('.shop-item[data-buy]:not([data-buy="cameraZoom"]):not([data-buy="fps"]):not([data-buy="wireframe"]):not([data-buy="terrain"])').forEach(item => {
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

  // Caméra éloignée : cycle entre niveaux débloqués, ou achète le suivant
  document.querySelector('.shop-item[data-buy="cameraZoom"]').addEventListener('click', () => {
    const { cameraZoom: maxOwned, cameraZoomActive: active } = upgrades;
    if (active < maxOwned) {
      upgrades.cameraZoomActive++;
    } else {
      // Au max possédé : tenter d'acheter le suivant, sinon cycler à 0
      const bought = maxOwned < 3 ? buyUpgrade('cameraZoom') : false;
      if (!bought) upgrades.cameraZoomActive = 0;
    }
    refreshShop();
  });

  // Mode FPS : achat puis toggle on/off
  const fpsItem = document.querySelector('.shop-item[data-buy="fps"]');
  fpsItem.addEventListener('click', () => {
    if (fpsItem.classList.contains('shop-item--disabled')) return;
    if (upgrades.fps === 0) {
      if (!buyUpgrade('fps')) return;
    } else {
      upgrades.fps = upgrades.fps === 2 ? 1 : 2;
    }
    refreshShop();
  });

  // Terrain vivant : achat puis toggle on/off
  const terrainItem = document.querySelector('.shop-item[data-buy="terrain"]');
  terrainItem.addEventListener('click', () => {
    if (terrainItem.classList.contains('shop-item--disabled')) return;
    if (upgrades.terrain === 0) {
      if (!buyUpgrade('terrain')) return;
    } else {
      upgrades.terrain = upgrades.terrain === 2 ? 1 : 2;
      if (upgrades.terrain === 1) resetTerrain();
    }
    refreshShop();
  });

  // Mode wireframe : achat puis toggle on/off
  const wireItem = document.querySelector('.shop-item[data-buy="wireframe"]');
  wireItem.addEventListener('click', () => {
    if (wireItem.classList.contains('shop-item--disabled')) return;
    if (upgrades.wireframe === 0) {
      if (!buyUpgrade('wireframe')) return;
    } else {
      upgrades.wireframe = upgrades.wireframe === 2 ? 1 : 2;
    }
    const on = upgrades.wireframe === 2;
    setWireframe(on, on ? null : currentAtmosphere?.fogColor);
    refreshShop();
  });

  document.getElementById('shop-close').addEventListener('click', closeShop);

  // Navigation vers le step shop
  document.querySelector('.shop-item[data-action="openStepShop"]').addEventListener('click', () => {
    shopGridEl.style.display     = 'none';
    stepShopViewEl.style.display = 'block';
    refreshStepShop();
  });

  document.getElementById('step-shop-back').addEventListener('click', () => {
    stepShopViewEl.style.display = 'none';
    shopGridEl.style.display     = 'grid';
  });

  // Construction dynamique des items du step shop
  STEP_BUFFS.forEach(buff => {
    const item = document.createElement('div');
    item.className = 'shop-item';
    item.dataset.stepBuy = buff.id;
    item.innerHTML = `
      <div style="font:26px 'Courier New',monospace;color:rgba(255,240,200,0.9)">${buff.label}</div>
      <div style="font:9px 'Courier New',monospace;color:rgba(255,240,200,0.4);letter-spacing:.15em">${buff.duration}s</div>
      <div class="shop-item-price" style="color:rgba(180,240,255,0.65)">${formatPrice(buff.price)} steps</div>
    `;
    item.addEventListener('click', () => {
      if (item.classList.contains('shop-item--disabled')) return;
      if (buyStepUpgrade(buff.id)) refreshStepShop();
    });
    stepShopGridEl.appendChild(item);
  });
}
