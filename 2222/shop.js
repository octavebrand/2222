import { getCandies, getUpgradePrice, upgrades,
         buyUpgrade, getSteps, buyStepUpgrade,
         STEP_BUFFS, setShopOpen } from './idle.js';
import { spawnFactory } from './factories.js';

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

    const already = id === 'glide' && upgrades.glide;
    const locked  = (id === 'upgradeJumpCube' && upgrades.jumpCubes === 0)
                 || (id === 'upgradeDashCube'  && upgrades.dashCubes  === 0);
    item.classList.toggle('shop-item--bought',   already);
    item.classList.toggle('shop-item--disabled', !already && (locked || c < price));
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
  // Items du shop principal
  document.querySelectorAll('.shop-item[data-buy]').forEach(item => {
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
