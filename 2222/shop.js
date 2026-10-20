import { getData, getUpgradePrice, upgrades,
         buyUpgrade, setShopOpen, showFlash,
         getGiftBox, isGiftBoxReady, getGiftBoxRemainingMs,
         getGiftOffer, rollGiftOffer, clearGiftOffer,
         acceptGiftOffer, openGiftBox, isLentByPrologue } from './idle.js';
import { setWireframe } from './world.js';
import { currentAtmosphere } from './world.js';
import { MISC } from './dialogues.js';
import { playHoverClick, playValidateClick } from './audio/sfx.js';
import { isUmbrellaEligible } from './calendar.js';
import { isRaining, toggleRainOverride } from './rain.js';
import { currentLevel } from './levelManager.js';
import { setWatchActive } from './worldClock.js';

const shopEl     = document.getElementById('shop');
const shopGridEl = document.getElementById('shop-grid');
const shopDescEl = document.getElementById('shop-desc');
const panelEl    = document.getElementById('shop-panel');
const tabsEl     = document.getElementById('shop-tabs');

let _lastHoverItem = null;
shopGridEl.addEventListener('mouseover', e => {
  const item = e.target.closest('.shop-item[data-desc]');
  shopDescEl.textContent = item?.dataset.desc ?? '';

  const hovered = e.target.closest('.shop-item');
  if (hovered && hovered !== _lastHoverItem) playHoverClick();
  _lastHoverItem = hovered;
});
shopGridEl.addEventListener('mouseleave', () => { shopDescEl.textContent = ''; _lastHoverItem = null; });
panelEl.addEventListener('mouseover', e => {
  const hovered = e.target.closest('.dock-card:not(:disabled)');
  if (hovered && hovered !== _lastHoverItem) playHoverClick();
  _lastHoverItem = hovered;
});
shopEl.addEventListener('click', e => {
  const item = e.target.closest('.shop-item:not(.shop-item--disabled):not(.shop-item--bought), .dock-card:not(:disabled), .shop-tab, #shop-close');
  if (item) playValidateClick();
});

const ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X'];

function formatPrice(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

function refreshShop() {
  const c  = getData();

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

    if (id === 'vortexFloor') {
      const badge = document.getElementById('badge-vortexFloor');
      if (badge) badge.textContent = upgrades.vortexFloor === 2 ? 'on' : '';
      const priceEl = item.querySelector('[data-price]');
      if (priceEl) priceEl.textContent = upgrades.vortexFloor > 0 ? '∞' : formatPrice(getUpgradePrice('vortexFloor'));
    }

    let umbrellaUseless = false;
    if (id === 'rainUmbrella') {
      if (priceEl) priceEl.textContent = upgrades.rainUmbrella ? '∞' : formatPrice(price);
      if (upgrades.rainUmbrella && !isUmbrellaEligible(currentLevel)) umbrellaUseless = true;
    }

    let giftDisabled = false;
    if (id === 'giftBox') {
      const badge = document.getElementById('badge-giftBox');
      const box   = getGiftBox();
      if (box) {
        if (isGiftBoxReady()) {
          if (badge)   badge.textContent   = 'prête';
          if (priceEl) priceEl.textContent = 'ouvrir';
        } else {
          const ms = getGiftBoxRemainingMs();
          const h  = Math.floor(ms / 3_600_000);
          const m  = Math.floor((ms % 3_600_000) / 60_000);
          if (badge)   badge.textContent   = `${h}h${String(m).padStart(2, '0')}`;
          if (priceEl) priceEl.textContent = 'en cours';
          giftDisabled = true;
        }
      } else {
        const offer = getGiftOffer();
        if (offer) {
          if (badge)   badge.textContent   = `${offer.pct}%`;
          if (priceEl) priceEl.textContent = formatPrice(offer.amount);
        } else {
          if (badge)   badge.textContent   = '';
          if (priceEl) priceEl.textContent = '—';
          giftDisabled = true;
        }
      }
    }

    // timeWatch : achat unique comme glide (l'usage se fait ensuite par la
    // touche T en jeu, cf main.js — plus d'action à faire dans le shop).
    // Prologue : saut/vitesse/planeur sont prêtés, pas achetables (cf isLentByPrologue).
    const lent         = isLentByPrologue(id);
    if (lent && priceEl) priceEl.textContent = '—';
    const already      = lent || (id === 'glide' && upgrades.glide) || (id === 'timeWatch' && upgrades.timeWatch);
    const isCamZoom    = (id === 'cameraZoom');
    const isFPS        = (id === 'fps');
    const isWireframe  = (id === 'wireframe');
    const isVortex     = (id === 'vortexFloor');
    const isGiftBox    = (id === 'giftBox');
    const isUmbrella   = (id === 'rainUmbrella');
    item.classList.toggle('shop-item--bought', already);
    const camDisabled  = isCamZoom   && upgrades.cameraZoom === 0 && c < price;
    const fpsDisabled  = isFPS       && upgrades.fps         === 0 && c < price;
    const wireDisabled = isWireframe && upgrades.wireframe   === 0 && c < price;
    const vortexDisabled = isVortex  && upgrades.vortexFloor === 0 && c < price;
    // Une fois possédé, rainUmbrella ne redevient jamais "trop cher" (prix
    // affiché '∞') — il se grise seulement hors d'un niveau à météo
    // (umbrellaUseless), pour éviter un clic inutile.
    const umbrellaDisabled = isUmbrella && (upgrades.rainUmbrella ? umbrellaUseless : c < price);
    item.classList.toggle('shop-item--disabled', !already && (
      isCamZoom ? camDisabled : isFPS ? fpsDisabled : isWireframe ? wireDisabled : isVortex ? vortexDisabled
        : isGiftBox ? giftDisabled : isUmbrella ? umbrellaDisabled : (c < price)
    ));
  });
}

// Callback optionnel — ramène vers le menu appelant (ex. le menu de l'antenne)
// au lieu de fermer sur le jeu. Fixé par openShop(), consommé une fois par closeShop().
let _onClose = null;

// Onglets en plus de la boutique, quand elle s'ouvre depuis un dock (jukebox.js) :
// { id, label, render(el, rerender) }.
let _tabs = [];

function _showTab(id) {
  for (const b of tabsEl.children) b.classList.toggle('active', b.dataset.tab === id);
  const tab = _tabs.find(t => t.id === id);
  shopGridEl.style.display = tab ? 'none' : 'grid';
  panelEl.style.display    = tab ? 'block' : 'none';
  shopDescEl.textContent   = '';
  if (!tab) { refreshShop(); return; }
  panelEl.replaceChildren();
  tab.render(panelEl, () => _showTab(id));
}

export function closeShop() {
  shopEl.style.display     = 'none';
  shopGridEl.style.display = 'grid';
  panelEl.style.display    = 'none';
  panelEl.replaceChildren();
  _tabs = [];
  setShopOpen(false);
  clearGiftOffer(); // une offre non acceptée ne survit pas à la fermeture du shop
  const cb = _onClose;
  _onClose = null;
  if (cb) cb();
}

// tabs : onglets du dock, avant celui de la boutique ; start : onglet ouvert d'abord.
export function openShop(onClose = null, { tabs = [], start = 'shop' } = {}) {
  _onClose = onClose;
  _tabs = tabs;
  tabsEl.replaceChildren(...(tabs.length ? [...tabs, { id: 'shop', label: MISC.dock.tabShop }] : []).map(t => {
    const b = document.createElement('button');
    b.className = 'shop-tab'; b.dataset.tab = t.id; b.textContent = t.label;
    b.addEventListener('click', () => _showTab(t.id));
    return b;
  }));
  shopEl.style.display = 'block';
  setShopOpen(true);
  setWatchActive(false); // au cas où T était tenue en ouvrant le shop (ici, ou via l'antenne)
  rollGiftOffer();
  _showTab(start);
  const closeLabel = document.getElementById('shop-close');
  if (closeLabel) closeLabel.textContent = onClose ? '← retour' : '· fermer (Tab) ·';
}

export function initShop() {
  // Items du shop principal (handlers séparés pour cameraZoom, fps, wireframe, vortexFloor, giftBox, rainUmbrella)
  document.querySelectorAll('.shop-item[data-buy]:not([data-buy="cameraZoom"]):not([data-buy="fps"]):not([data-buy="wireframe"]):not([data-buy="vortexFloor"]):not([data-buy="giftBox"]):not([data-buy="rainUmbrella"])').forEach(item => {
    item.addEventListener('click', () => {
      const id = item.dataset.buy;
      if (item.classList.contains('shop-item--disabled') || item.classList.contains('shop-item--bought')) return;
      if (buyUpgrade(id)) refreshShop();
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

  // Sol vortex : achat puis toggle on/off — l'effet lui-même est appliqué par
  // city.js (lit upgrades.vortexFloor directement, pas de callback ici).
  const vortexItem = document.querySelector('.shop-item[data-buy="vortexFloor"]');
  vortexItem.addEventListener('click', () => {
    if (vortexItem.classList.contains('shop-item--disabled')) return;
    if (upgrades.vortexFloor === 0) {
      if (!buyUpgrade('vortexFloor')) return;
    } else {
      upgrades.vortexFloor = upgrades.vortexFloor === 2 ? 1 : 2;
    }
    refreshShop();
  });

  // Boîte cadeau : offre de pity à l'ouverture du shop → accepter → attente 24h → ouvrir
  const giftItem = document.querySelector('.shop-item[data-buy="giftBox"]');
  giftItem.addEventListener('click', () => {
    if (giftItem.classList.contains('shop-item--disabled')) return;
    if (getGiftBox()) {
      const result = openGiftBox();
      if (result) showFlash(MISC.giftBoxOpened(result.mult, formatPrice(result.amount)), true);
    } else if (getGiftOffer()) {
      acceptGiftOffer();
    }
    refreshShop();
  });

  // Parapluie magique : achat unique, puis chaque clic inverse la pluie du
  // niveau courant (calendaire ou permanente à Madère) — sans effet ailleurs.
  const umbrellaItem = document.querySelector('.shop-item[data-buy="rainUmbrella"]');
  umbrellaItem.addEventListener('click', () => {
    if (umbrellaItem.classList.contains('shop-item--disabled')) return;
    if (!upgrades.rainUmbrella) {
      if (buyUpgrade('rainUmbrella')) refreshShop();
      return;
    }
    if (!isUmbrellaEligible(currentLevel)) { showFlash(MISC.umbrellaUseless, false); return; }
    const wasRaining = isRaining();
    toggleRainOverride();
    showFlash(wasRaining ? MISC.umbrellaCleared : MISC.umbrellaSummoned, true);
    closeShop(); // pour voir l'effet tout de suite — resté ouvert, l'overlay masquerait la pluie qui démarre/s'arrête
  });

  document.getElementById('shop-close').addEventListener('click', closeShop);
}
