export let candies    = 100000;
let comboStreak       = 1;
let comboStreakTimer  = 0;
const COMBO_STREAK_CD = 20;

export function addCandies(n) {
  candies += n * comboStreak;
}

export function spendCandies(n) {
  if (candies < n) return false;
  candies -= n;
  return true;
}

export function getCandies()        { return candies; }
export function getMultiplicateur() { return comboStreak; }

// ── SHOP STATE ────────────────────────────────────────────────────────────────
export let isShopOpen = false;
export function setShopOpen(v) { isShopOpen = v; }

// ── UPGRADES ──────────────────────────────────────────────────────────────────
export const upgrades = {
  extraJumps:    0,
  dashDuration:  1,
  infiniteDash:  false,
  jumpFactories: 0,
  dashFactories: 0,
};

const BASE_PRICES = {
  dashDuration2: 300,
  dashDuration3: 1000,
  infiniteDash:  5000,
  jumpFactory:   500,
  dashFactory:   800,
};

export function getUpgradePrice(id) {
  if (id === 'extraJumps')  return Math.round(200 * Math.pow(3, upgrades.extraJumps));
  if (id === 'jumpFactory') return Math.round(BASE_PRICES.jumpFactory * Math.pow(1.5, upgrades.jumpFactories));
  if (id === 'dashFactory') return Math.round(BASE_PRICES.dashFactory  * Math.pow(1.5, upgrades.dashFactories));
  return BASE_PRICES[id] ?? Infinity;
}

export function buyUpgrade(id) {
  const price = getUpgradePrice(id);
  if (!spendCandies(price)) return false;
  if (id === 'extraJumps')    { upgrades.extraJumps++; }
  if (id === 'dashDuration2') { upgrades.dashDuration = Math.max(upgrades.dashDuration, 2); }
  if (id === 'dashDuration3') { upgrades.dashDuration = Math.max(upgrades.dashDuration, 3); }
  if (id === 'infiniteDash')  { upgrades.infiniteDash = true; }
  if (id === 'jumpFactory')   { upgrades.jumpFactories++; }
  if (id === 'dashFactory')   { upgrades.dashFactories++; }
  return true;
}

// ── COMBO FLASH UI ────────────────────────────────────────────────────────────
const comboFlashEl = document.getElementById('combo-flash');
let flashTimer = 0;

function showFlash(text, gold) {
  comboFlashEl.textContent = text;
  comboFlashEl.style.color = gold ? 'rgba(255, 220, 80, 0.95)' : 'rgba(255,255,255,0.85)';
  comboFlashEl.style.opacity = '1';
  flashTimer = 2.2;
}

// ── SECRET COMBOS ─────────────────────────────────────────────────────────────
const SECRET_COMBOS = [
  {
    id: 'triple_envol',
    sequence: ['SPACE', 'SPACE', 'SHIFT'],
    name: 'triple envol',
    reward: () => {},
    discovered: false,
    maxStreak: 3,
  },
  {
    id: 'triple_elan',
    sequence: ['SHIFT', 'SHIFT', 'SPACE'],
    name: 'triple élan',
    reward: () => {},
    discovered: false,
    maxStreak: 3,
  },
  {
    id: 'danse_contraires',
    sequence: ['SPACE', 'SHIFT', 'SHIFT', 'SPACE'],
    name: 'danse des contraires',
    reward: () => {},
    discovered: false,
    maxStreak: 5,
  },
  {
    id: 'sequence_lunaire',
    sequence: ['SPACE', 'SPACE', 'SHIFT', 'SPACE', 'SPACE'],
    name: 'séquence lunaire',
    reward: () => {},
    discovered: false,
    maxStreak: 7,
  },
  {
    id: 'envol_reveur',
    sequence: ['SPACE', 'SPACE', 'SPACE', 'SHIFT', 'SPACE', 'SPACE', 'SHIFT', 'SPACE'],
    name: "l'envol du rêveur",
    reward: () => {},
    discovered: false,
    maxStreak: 15,
  },
];

export const discoveredCombos = SECRET_COMBOS.filter(c => c.discovered);
export function getComboCount() { return discoveredCombos.length; }

let activeComboId = null;

// ── INPUT HISTORY ─────────────────────────────────────────────────────────────
const MAX_SEQ    = 5;
const TIME_LIMIT = 2.0;
const history    = []; // { key, time }

export function recordKey(key, now) {
  history.push({ key, time: now });
  // Purge les entrées trop vieilles
  while (history.length > 0 && now - history[0].time > TIME_LIMIT) history.shift();
  if (history.length > MAX_SEQ) history.shift();

  // Vérification des combos non-découverts
  for (const combo of SECRET_COMBOS) {
    if (combo.discovered) continue;
    const seq = combo.sequence;
    if (history.length < seq.length) continue;
    const slice = history.slice(-seq.length);
    // Toutes les touches dans la fenêtre de temps ?
    if (now - slice[0].time > TIME_LIMIT) continue;
    if (slice.every((e, i) => e.key === seq[i])) {
      combo.discovered = true;
      discoveredCombos.push(combo);
      combo.reward();
      showFlash(`✦ ${combo.name} ✦`, true);
      return;
    }
  }

  // Vérification des combos déjà découverts → comboStreak
  for (const combo of discoveredCombos) {
    const seq = combo.sequence;
    if (history.length < seq.length) continue;
    const slice = history.slice(-seq.length);
    if (now - slice[0].time > TIME_LIMIT) continue;
    if (slice.every((e, i) => e.key === seq[i])) {
      if (activeComboId !== combo.id) { comboStreak = 1; activeComboId = combo.id; }
      comboStreak = Math.min(combo.maxStreak, comboStreak + 0.5);
      comboStreakTimer = COMBO_STREAK_CD;
      showFlash(`combo ×${comboStreak.toFixed(1)}`, false);
      return;
    }
  }
}

// ── UPDATE ────────────────────────────────────────────────────────────────────
export function updateIdle(dt) {
  if (comboStreakTimer > 0) {
    comboStreakTimer -= dt;
    if (comboStreakTimer <= 0) { comboStreakTimer = 0; comboStreak = 1; }
  }

  if (flashTimer > 0) {
    flashTimer -= dt;
    if (flashTimer <= 0) {
      comboFlashEl.style.opacity = '0';
    }
  }
}
