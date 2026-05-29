import { getTokens, getUpgradePrice, upgrades,
         buyUpgrade, getBits, buyBitUpgrade,
         STEP_BUFFS, setShopOpen } from './idle.js';
import { spawnFactory, getCubeCountsByLevel, getSynergyMultiplier, getSynergyLevelCount } from './factories.js';
import { currentLevel } from './levelManager.js';
import { setWireframe } from './world.js';
import { currentAtmosphere } from './world.js';

const shopEl         = document.getElementById('shop');
const shopGridEl     = document.getElementById('shop-grid');
const stepShopViewEl = document.getElementById('step-shop-view');
const stepShopGridEl = document.getElementById('step-shop-grid');
const stepBalanceEl  = document.getElementById('step-shop-balance');

const ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X'];

function formatPrice(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

function refreshShop() {
  const c  = getTokens();
  const lc = (getCubeCountsByLevel()[currentLevel] ?? { jump: 0, dash: 0 });

  // Synergie
  const synEl = document.getElementById('synergy-display');
  if (synEl) {
    const n = getSynergyLevelCount();
    const m = getSynergyMultiplier();
    synEl.textContent  = n >= 2 ? `synergie ×${m.toFixed(1)}  ·  ${n} niveaux` : '';
    synEl.style.display = n >= 2 ? '' : 'none';
  }

  document.querySelectorAll('.shop-item[data-buy]').forEach(item => {
    const id    = item.dataset.buy;
    const price = getUpgradePrice(id, lc);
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

    if (id === 'upsideDown') {
      const badge = document.getElementById('badge-upsideDown');
      if (badge) badge.textContent = upgrades.upsideDown === 2 ? 'on' : '';
      const priceEl = item.querySelector('[data-price]');
      if (priceEl) priceEl.textContent = upgrades.upsideDown > 0 ? '∞' : formatPrice(getUpgradePrice('upsideDown'));
    }

    const already   = (id === 'glide' && upgrades.glide);
    const isCamZoom   = (id === 'cameraZoom');
    const isFPS       = (id === 'fps');
    const isWireframe  = (id === 'wireframe');
    const isUpsideDown = (id === 'upsideDown');
    const jumpCapped = id === 'jumpCube' && upgrades.jumpCubes >= (upgrades.jumpCubeLevel + 1) * 5;
    const dashCapped = id === 'dashCube' && upgrades.dashCubes >= (upgrades.dashCubeLevel + 1) * 5;
    const locked  = (id === 'upgradeJumpCube' && upgrades.jumpCubes === 0)
                 || (id === 'upgradeDashCube'  && upgrades.dashCubes  === 0)
                 || jumpCapped || dashCapped;
    item.classList.toggle('shop-item--bought', already);
    const camDisabled  = isCamZoom    && upgrades.cameraZoom === 0 && c < price;
    const fpsDisabled  = isFPS        && upgrades.fps         === 0 && c < price;
    const wireDisabled = isWireframe  && upgrades.wireframe   === 0 && c < price;
    const udDisabled   = isUpsideDown && upgrades.upsideDown  === 0 && c < price;
    item.classList.toggle('shop-item--disabled', !already && (
      isCamZoom ? camDisabled : isFPS ? fpsDisabled : isWireframe ? wireDisabled
      : isUpsideDown ? udDisabled : (locked || c < price)
    ));
  });
}

function refreshStepShop() {
  const s = getBits();
  stepBalanceEl.textContent = `${formatPrice(s)} bits`;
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
  document.querySelectorAll('.shop-item[data-buy]:not([data-buy="cameraZoom"]):not([data-buy="fps"]):not([data-buy="wireframe"]):not([data-buy="upsideDown"])').forEach(item => {
    item.addEventListener('click', () => {
      const id = item.dataset.buy;
      if (item.classList.contains('shop-item--disabled') || item.classList.contains('shop-item--bought')) return;
      const lc2 = getCubeCountsByLevel()[currentLevel] ?? { jump: 0, dash: 0 };
      if (buyUpgrade(id, lc2)) {
        if (id === 'jumpCube') spawnFactory('jump', currentLevel);
        if (id === 'dashCube') spawnFactory('dash', currentLevel);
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

  // Monde à l'envers : achat puis toggle on/off
  const udItem = document.querySelector('.shop-item[data-buy="upsideDown"]');
  udItem.addEventListener('click', () => {
    if (udItem.classList.contains('shop-item--disabled')) return;
    if (upgrades.upsideDown === 0) {
      if (!buyUpgrade('upsideDown')) return;
    } else {
      upgrades.upsideDown = upgrades.upsideDown === 2 ? 1 : 2;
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
      <div class="shop-item-price" style="color:rgba(180,240,255,0.65)">${formatPrice(buff.price)} bits</div>
    `;
    item.addEventListener('click', () => {
      if (item.classList.contains('shop-item--disabled')) return;
      if (buyBitUpgrade(buff.id)) refreshStepShop();
    });
    stepShopGridEl.appendChild(item);
  });
}
