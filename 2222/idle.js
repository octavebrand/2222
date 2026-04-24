export let candies    = 0;
let comboStreak       = 1;
let comboStreakTimer  = 0;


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
  extraJumps:         0,
  dashCooldownLevel:  0,
  jumpCubes:          0,
  dashCubes:          0,
  jumpCubeLevel:      0,
  dashCubeLevel:      0,
  glide:              false,
  comboCooldownLevel: 0,
};

const BASE_PRICES = {
  glide: 2500,
};

export function getUpgradePrice(id) {
  if (id === 'extraJumps')       return Math.round(50  * Math.pow(3,   upgrades.extraJumps));
  if (id === 'dashCooldown')     return Math.round(50  * Math.pow(2.5, upgrades.dashCooldownLevel));
  if (id === 'jumpCube')         return Math.round(250  * Math.pow(1.15, upgrades.jumpCubes)  * Math.pow(2.5, upgrades.jumpCubeLevel));
  if (id === 'dashCube')         return Math.round(300  * Math.pow(1.15, upgrades.dashCubes)  * Math.pow(2.5, upgrades.dashCubeLevel));
  if (id === 'upgradeJumpCube')  return Math.round(800  * Math.pow(3,   upgrades.jumpCubeLevel));
  if (id === 'upgradeDashCube')  return Math.round(700  * Math.pow(3,   upgrades.dashCubeLevel));
  if (id === 'comboCooldown') return Math.round(1000 * Math.pow(4, upgrades.comboCooldownLevel));
  return BASE_PRICES[id] ?? Infinity;
}

export function buyUpgrade(id) {
  const price = getUpgradePrice(id);
  if (!spendCandies(price)) return false;
  if (id === 'extraJumps')      { upgrades.extraJumps++; }
  if (id === 'dashCooldown')    { upgrades.dashCooldownLevel++; }
  if (id === 'jumpCube')        { upgrades.jumpCubes++; }
  if (id === 'dashCube')        { upgrades.dashCubes++; }
  if (id === 'upgradeJumpCube') { upgrades.jumpCubeLevel++; }
  if (id === 'upgradeDashCube') { upgrades.dashCubeLevel++; }
  if (id === 'glide')           { upgrades.glide = true; }
  if (id === 'comboCooldown')   { upgrades.comboCooldownLevel++; }
  return true;
}

// ── COMBO FLASH UI ────────────────────────────────────────────────────────────
const comboFlashEl = document.getElementById('combo-flash');
let flashTimer = 0;

export function showFlash(text, gold) {
  comboFlashEl.textContent = text;
  comboFlashEl.style.color = gold ? 'rgba(255, 220, 80, 0.95)' : 'rgba(255,255,255,0.85)';
  comboFlashEl.style.opacity = '1';
  flashTimer = 2.2;
}

function keyGlyph(k) { return k === 'SPACE' ? '↑' : '→'; }
function patternLabel(pat) { return pat.map(keyGlyph).join(' '); }
function patternKey(pat) { return pat.join(','); }

// ── PATTERN DETECTION ─────────────────────────────────────────────────────────
const MAX_HISTORY = 40;
const TIME_LIMIT  = 15.0;
const inputHistory = []; // { key, time }

export let currentPattern     = null;
export let discoveredPatterns = [];
let repetitions               = 0;
let patternPosition           = 0; // position dans le motif en cours

function findRepeatedPattern(keys) {
  const n = keys.length;
  for (let L = 8; L >= 6; L--) {
    if (n < L * 2) continue;
    const candidate = keys.slice(n - L);
    if (new Set(candidate).size < 2) continue; // pas de combo sur une seule touche répétée
    const preceding = keys.slice(n - L * 2, n - L);
    if (candidate.every((k, i) => k === preceding[i])) return candidate;
  }
  return null;
}

function activatePattern(pat) {
  currentPattern  = pat;
  repetitions     = 1;
  patternPosition = 0;
  comboStreak     = Math.min(20, 2 + Math.floor(Math.log2(repetitions)));
  const pk = patternKey(pat);
  if (!discoveredPatterns.some(p => patternKey(p) === pk)) {
    discoveredPatterns.push(pat);
    showFlash(`✦ ${patternLabel(pat)} ✦`, true);
  } else {
    showFlash(`${patternLabel(pat)}  ×${comboStreak.toFixed(1)}`, false);
  }
}

export function recordKey(key, now) {
  inputHistory.push({ key, time: now });
  while (inputHistory.length > 0 && now - inputHistory[0].time > TIME_LIMIT) inputHistory.shift();
  if (inputHistory.length > MAX_HISTORY) inputHistory.shift();

  if (currentPattern) {
    if (key === currentPattern[patternPosition]) {
      patternPosition++;
      if (patternPosition === currentPattern.length) {
        // Répétition complète !
        patternPosition = 0;
        repetitions++;
        comboStreak = Math.min(20, 2 + Math.floor(Math.log2(repetitions)));
        comboStreakTimer = 20 * Math.pow(1.5, upgrades.comboCooldownLevel);
        showFlash(`${patternLabel(currentPattern)}  ×${comboStreak.toFixed(1)}`, false);
      }
    } else {
      // Mauvaise touche — tente de détecter un nouveau motif
      currentPattern  = null;
      repetitions     = 0;
      patternPosition = 0;
      comboStreak     = 1;
      const keys = inputHistory.map(e => e.key);
      const pat  = findRepeatedPattern(keys);
      if (pat) activatePattern(pat);
    }
    return;
  }

  const keys = inputHistory.map(e => e.key);
  const pat  = findRepeatedPattern(keys);
  if (pat) activatePattern(pat);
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
