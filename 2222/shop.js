import { getData, getUpgradePrice, upgrades,
         buyUpgrade, setShopOpen } from './idle.js';
import { getSporeInventory, SPORE_TYPES, getCatalogue, rewardDesc } from './minigames/spores.js';
import { spawnFactory, getCubeCountsByLevel, getSynergyMultiplier, getSynergyLevelCount } from './factories.js';
import { currentLevel } from './levelManager.js';
import { setWireframe } from './world.js';
import { currentAtmosphere } from './world.js';

const shopEl          = document.getElementById('shop');
const shopGridEl      = document.getElementById('shop-grid');
const shopDescEl      = document.getElementById('shop-desc');
const sporeShopViewEl = document.getElementById('spore-shop-view');

shopGridEl.addEventListener('mouseover', e => {
  const item = e.target.closest('.shop-item[data-desc]');
  shopDescEl.textContent = item?.dataset.desc ?? '';
});
shopGridEl.addEventListener('mouseleave', () => { shopDescEl.textContent = ''; });

const ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X'];

function formatPrice(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

function refreshShop() {
  const c  = getData();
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

    const already      = (id === 'glide' && upgrades.glide);
    const isCamZoom    = (id === 'cameraZoom');
    const isFPS        = (id === 'fps');
    const isWireframe  = (id === 'wireframe');
    const jumpCapped   = id === 'jumpCube' && upgrades.jumpCubes >= (upgrades.jumpCubeLevel + 1) * 5;
    const dashCapped   = id === 'dashCube' && upgrades.dashCubes >= (upgrades.dashCubeLevel + 1) * 5;
    const locked  = (id === 'upgradeJumpCube' && upgrades.jumpCubes === 0)
                 || (id === 'upgradeDashCube'  && upgrades.dashCubes  === 0)
                 || jumpCapped || dashCapped;
    item.classList.toggle('shop-item--bought', already);
    const camDisabled  = isCamZoom   && upgrades.cameraZoom === 0 && c < price;
    const fpsDisabled  = isFPS       && upgrades.fps         === 0 && c < price;
    const wireDisabled = isWireframe && upgrades.wireframe   === 0 && c < price;
    item.classList.toggle('shop-item--disabled', !already && (
      isCamZoom ? camDisabled : isFPS ? fpsDisabled : isWireframe ? wireDisabled : (locked || c < price)
    ));
  });
}

export function closeShop() {
  shopEl.style.display          = 'none';
  sporeShopViewEl.style.display = 'none';
  shopGridEl.style.display      = 'grid';
  setShopOpen(false);
}

export function openShop() {
  shopEl.style.display = 'block';
  setShopOpen(true);
  refreshShop();
}

export function initShop() {
  // Items du shop principal (handlers séparés pour cameraZoom, fps, wireframe)
  document.querySelectorAll('.shop-item[data-buy]:not([data-buy="cameraZoom"]):not([data-buy="fps"]):not([data-buy="wireframe"])').forEach(item => {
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

  // Navigation spore inventory
  document.querySelector('.shop-item[data-action="openSporeShop"]').addEventListener('click', () => {
    shopGridEl.style.display      = 'none';
    sporeShopViewEl.style.display = 'block';
    _refreshSporeShop();
  });
  document.getElementById('spore-shop-back').addEventListener('click', () => {
    sporeShopViewEl.style.display = 'none';
    shopGridEl.style.display      = 'grid';
  });

}

function _refreshSporeShop() {
  const inv  = getSporeInventory();
  const list = document.getElementById('spore-shop-list');
  if (!list) return;
  const invHtml = SPORE_TYPES.map(t => {
    const cnt = inv[t.id] || 0;
    const dot = `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#${t.color.toString(16).padStart(6,'0')};margin-right:8px;flex-shrink:0"></span>`;
    return `<div style="display:flex;align-items:center;padding:7px 0;border-bottom:1px solid rgba(80,200,180,0.1);opacity:${cnt === 0 ? '0.3' : '1'}">
      ${dot}
      <span style="flex:1;font:200 13px 'Courier New',monospace;color:rgba(200,240,230,0.75);letter-spacing:.08em">${t.name}</span>
      <span style="font:12px 'Courier New',monospace;color:rgba(200,240,230,0.5)">${cnt}</span>
    </div>`;
  }).join('');
  const cat     = getCatalogue();
  const entries = Object.values(cat).sort((a, b) => b.ts - a.ts);
  const catHtml = entries.length === 0
    ? `<div style="opacity:.3;font:11px 'Courier New',monospace;letter-spacing:.1em;margin-top:6px">aucune découverte</div>`
    : entries.map(e => {
        const dots = e.combo.map(id =>
          `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#${SPORE_TYPES[id].color.toString(16).padStart(6,'0')};margin-right:3px"></span>`
        ).join('');
        return `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid rgba(80,200,180,0.07)">
          <span style="display:flex;align-items:center;flex-shrink:0">${dots}</span>
          <span style="flex:1;font:200 11px 'Courier New',monospace;color:rgba(200,240,230,0.55);letter-spacing:.06em">${rewardDesc(e.reward)}</span>
        </div>`;
      }).join('');
  list.innerHTML = invHtml
    + `<div style="font:7px 'Courier New',monospace;letter-spacing:.4em;text-transform:uppercase;opacity:.3;margin:16px 0 8px">découvertes (${entries.length})</div>`
    + catHtml;
}
