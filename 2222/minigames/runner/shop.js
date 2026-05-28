import { getCandies, getUpgradePrice, upgrades, buyUpgrade } from '../../idle.js';

const ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X'];
function fmt(n) { return n === Infinity ? '∞' : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

let _el = null;

const ITEMS = [
  // Mouvement
  { id: 'startSpeedLevel',  label: 'VITESSE DE DÉPART',  sub: '+25 km/h par niveau',       section: 'MOUVEMENT',   lvl: () => ROMAN[upgrades.startSpeedLevel] ?? upgrades.startSpeedLevel },
  { id: 'runnerSpeed',      label: 'VITESSE MAX',        sub: '+40 km/h par niveau',       section: '',            lvl: () => ROMAN[upgrades.runnerSpeed] ?? upgrades.runnerSpeed },
  { id: 'lateralSpeed',     label: 'VITESSE LATÉRALE',   sub: '+15 km/h par niveau',       section: '',            lvl: () => ROMAN[upgrades.lateralSpeed] ?? upgrades.lateralSpeed },
  // Consommables
  { id: 'shieldRun',        label: 'BOUCLIER',           sub: 'absorbe 1 collision',        section: 'CONSOMMABLES', lvl: () => upgrades.shieldRuns > 0 ? `×${upgrades.shieldRuns}` : '' },
  // Revenus
  { id: 'candyRateLevel',   label: 'TAUX CANDIES',       sub: '×1.5 sur base par niveau',   section: 'REVENUS',     lvl: () => ROMAN[upgrades.candyRateLevel] ?? upgrades.candyRateLevel },
  { id: 'bonusPerLapLevel', label: 'BONUS LAP',          sub: '×1.5 sur record par niveau', section: '',            lvl: () => ROMAN[upgrades.bonusPerLapLevel] ?? upgrades.bonusPerLapLevel },
];

function _makeEl() {
  const el = document.createElement('div');
  el.id = 'runner-shop';
  Object.assign(el.style, {
    display: 'none',
    position: 'fixed',
    inset: '0',
    background: 'rgba(0,0,0,0.82)',
    zIndex: '8000',
    fontFamily: "'Courier New', monospace",
    color: 'rgba(255,255,255,0.88)',
    overflowY: 'auto',
  });

  el.innerHTML = `
    <div style="max-width:560px;margin:0 auto;padding:40px 24px 80px">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:32px">
        <div style="font-size:0.6em;letter-spacing:0.4em;opacity:0.4">CIRCUIT SHOP</div>
        <div id="rshop-balance" style="font-size:0.75em;color:rgba(255,240,200,0.7)"></div>
      </div>
      <div id="rshop-grid" style="display:flex;flex-direction:column;gap:8px"></div>
      <div style="margin-top:48px;font-size:0.5em;opacity:0.2;letter-spacing:0.3em;text-align:center">[R] FERMER</div>
    </div>
  `;

  document.body.appendChild(el);
  return el;
}

function _refresh() {
  const c = getCandies();
  document.getElementById('rshop-balance').textContent = `${fmt(Math.floor(c))} candies`;
  document.querySelectorAll('.rshop-item').forEach(item => {
    const id = item.dataset.id;
    const price = getUpgradePrice(id);
    const priceEl = item.querySelector('.rshop-price');
    if (priceEl) priceEl.textContent = fmt(price);
    const lvlEl = item.querySelector('.rshop-lvl');
    const def = ITEMS.find(i => i.id === id);
    if (lvlEl && def) lvlEl.textContent = def.lvl();
    item.classList.toggle('rshop-item--disabled', c < price);
  });
}

function _buildGrid() {
  const grid = document.getElementById('rshop-grid');
  grid.innerHTML = '';
  let lastSection = null;

  ITEMS.forEach(({ id, label, sub, section }) => {
    if (section && section !== lastSection) {
      lastSection = section;
      const hdr = document.createElement('div');
      hdr.style.cssText = 'font-size:0.5em;letter-spacing:0.35em;opacity:0.35;margin-top:20px;margin-bottom:4px';
      hdr.textContent = section;
      grid.appendChild(hdr);
    }

    const item = document.createElement('div');
    item.className = 'rshop-item';
    item.dataset.id = id;
    Object.assign(item.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '12px 16px',
      border: '1px solid rgba(255,255,255,0.08)',
      borderRadius: '4px',
      cursor: 'pointer',
      transition: 'background 0.15s',
    });
    item.innerHTML = `
      <div>
        <div style="font-size:0.8em;letter-spacing:0.15em">${label} <span class="rshop-lvl" style="color:rgba(255,220,80,0.7);font-size:0.85em"></span></div>
        <div style="font-size:0.6em;opacity:0.4;margin-top:2px;letter-spacing:0.1em">${sub}</div>
      </div>
      <div class="rshop-price" style="font-size:0.75em;color:rgba(180,240,255,0.65);white-space:nowrap"></div>
    `;

    item.addEventListener('mouseenter', () => {
      if (!item.classList.contains('rshop-item--disabled')) item.style.background = 'rgba(255,255,255,0.06)';
    });
    item.addEventListener('mouseleave', () => { item.style.background = ''; });

    item.addEventListener('click', () => {
      if (item.classList.contains('rshop-item--disabled')) return;
      if (buyUpgrade(id)) _refresh();
    });

    grid.appendChild(item);
  });

  // Style for disabled state via class toggle
  const style = document.createElement('style');
  style.textContent = `.rshop-item--disabled { opacity: 0.35; cursor: default; }`;
  if (!document.getElementById('rshop-style')) {
    style.id = 'rshop-style';
    document.head.appendChild(style);
  }
}

export function initRunnerShop() {
  _el = _makeEl();
  _buildGrid();
}

export function openRunnerShop() {
  if (!_el) return;
  _refresh();
  _el.style.display = 'block';
}

export function closeRunnerShop() {
  if (!_el) return;
  _el.style.display = 'none';
}

export function isRunnerShopOpen() {
  return _el?.style.display === 'block';
}
