import { setShopOpen } from './idle.js';
import { playHoverClick, playValidateClick } from './audio/sfx.js';
import { setWatchActive } from './worldClock.js';

// Panneau du dock (jukebox.js) : ses onglets Musique et Paysage. Le fichier et le
// panneau #shop portent encore le nom de la boutique, supprimée le 28/10 (ECONOMIE.md).
const shopEl  = document.getElementById('shop');
const panelEl = document.getElementById('shop-panel');
const tabsEl  = document.getElementById('shop-tabs');

let _lastHoverItem = null;
panelEl.addEventListener('mouseover', e => {
  const hovered = e.target.closest('.dock-card:not(:disabled)');
  if (hovered && hovered !== _lastHoverItem) playHoverClick();
  _lastHoverItem = hovered;
});
shopEl.addEventListener('click', e => {
  if (e.target.closest('.dock-card:not(:disabled), .shop-tab, #shop-close')) playValidateClick();
});

// Callback optionnel — ramène vers le menu appelant au lieu de fermer sur le jeu.
// Fixé par openShop(), consommé une fois par closeShop().
let _onClose = null;

// Onglets : { id, label, render(el, rerender) }.
let _tabs = [];

function _showTab(id) {
  for (const b of tabsEl.children) b.classList.toggle('active', b.dataset.tab === id);
  const tab = _tabs.find(t => t.id === id) ?? _tabs[0];
  panelEl.replaceChildren();
  tab.render(panelEl, () => _showTab(tab.id));
}

export function closeShop() {
  shopEl.style.display = 'none';
  panelEl.replaceChildren();
  _tabs = [];
  setShopOpen(false);
  const cb = _onClose;
  _onClose = null;
  if (cb) cb();
}

// start : onglet ouvert d'abord.
export function openShop(onClose = null, { tabs, start = tabs[0].id }) {
  _onClose = onClose;
  _tabs = tabs;
  tabsEl.replaceChildren(...tabs.map(t => {
    const b = document.createElement('button');
    b.className = 'shop-tab'; b.dataset.tab = t.id; b.textContent = t.label;
    b.addEventListener('click', () => _showTab(t.id));
    return b;
  }));
  shopEl.style.display = 'block';
  setShopOpen(true);
  setWatchActive(false); // au cas où T était tenue en ouvrant le dock
  _showTab(start);
  const closeLabel = document.getElementById('shop-close');
  if (closeLabel) closeLabel.textContent = onClose ? '← retour' : '· fermer (Tab) ·';
}

export function initShop() {
  document.getElementById('shop-close').addEventListener('click', closeShop);
}
