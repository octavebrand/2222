export let candies = 1000000000;

export function addCandies(n) {
  candies += n * activeMultiplier;
}

export function spendCandies(n) {
  if (candies < n) return false;
  candies -= n;
  return true;
}

export function getCandies() { return candies; }

// ── STEPS ─────────────────────────────────────────────────────────────────────
export let steps = 500;
export function addSteps(n) { steps += n; }
export function getSteps()  { return steps; }
export function spendSteps(n) {
  if (steps < n) return false;
  steps -= n;
  return true;
}

// ── ACTIVE MULTIPLIER (step buff) ─────────────────────────────────────────────
let activeMultiplier = 1;
let multiplierTimer  = 0;
export function getMultiplicateur()  { return activeMultiplier; }
export function getMultiplierTimer() { return multiplierTimer; }

// ── STEP BUFFS ────────────────────────────────────────────────────────────────
export const STEP_BUFFS = [
  { id: 'mult2',    label: '×2',     multi: 2,     duration: 30,  price: 250          },
  { id: 'mult10',   label: '×10',    multi: 10,    duration: 60,  price: 2000         },
  { id: 'mult50',   label: '×50',    multi: 50,    duration: 90,  price: 10000         },
  { id: 'mult250',  label: '×250',   multi: 250,   duration: 120, price: 100000        },
  { id: 'mult1500', label: '×1500',  multi: 1500,  duration: 180, price: 1000000       },
  { id: 'multMAX',  label: '×10000', multi: 10000, duration: 300, price: 999999999999 },
];

export function buyStepUpgrade(id) {
  const buff = STEP_BUFFS.find(b => b.id === id);
  if (!buff) return false;
  if (!spendSteps(buff.price)) return false;
  activeMultiplier = buff.multi;
  multiplierTimer  = buff.duration;
  showFlash(`${buff.label}  ·  ${buff.duration}s`, true);
  return true;
}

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
  cameraZoom:         0,   // niveaux débloqués (max 3)
  cameraZoomActive:   0,   // niveau actuellement actif (0..cameraZoom)
  fps:                0,   // 0=non acheté, 1=acheté+inactif, 2=acheté+actif
  wireframe:          0,   // 0=non acheté, 1=acheté+inactif, 2=acheté+actif
  upsideDown:         0,   // 0=non acheté, 1=acheté+inactif, 2=acheté+actif
};

const BASE_PRICES = {
  glide: 2500,
};

export function getUpgradePrice(id) {
  if (id === 'extraJumps')       return Math.round(50  * Math.pow(4,    upgrades.extraJumps));
  if (id === 'dashCooldown')     return Math.round(50  * Math.pow(4,    upgrades.dashCooldownLevel));
  if (id === 'jumpCube')         return Math.round(500  * Math.pow(1.15, upgrades.jumpCubes)  * Math.pow(2.5, upgrades.jumpCubeLevel));
  if (id === 'dashCube')         return Math.round(800  * Math.pow(1.15, upgrades.dashCubes)  * Math.pow(2.5, upgrades.dashCubeLevel));
  if (id === 'upgradeJumpCube')  return Math.round(800  * Math.pow(3,    upgrades.jumpCubeLevel));
  if (id === 'upgradeDashCube')  return Math.round(700  * Math.pow(3,    upgrades.dashCubeLevel));
  if (id === 'fps')        return 10000000;
  if (id === 'wireframe')  return 30000000;
  if (id === 'upsideDown') return 40000000;
  if (id === 'cameraZoom') return upgrades.cameraZoom >= 3 ? Infinity : Math.round(2500000 * Math.pow(10, upgrades.cameraZoom));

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
  if (id === 'cameraZoom' && upgrades.cameraZoom < 3) { upgrades.cameraZoom++; upgrades.cameraZoomActive = upgrades.cameraZoom; }
  if (id === 'fps')       { upgrades.fps = 2; }
  if (id === 'wireframe')  { upgrades.wireframe  = 2; }
  if (id === 'upsideDown') { upgrades.upsideDown = 2; }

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
const inputHistory = [];

export let currentPattern     = null;
export let discoveredPatterns = [];
let repetitions               = 0;
let patternPosition           = 0;

function findRepeatedPattern(keys) {
  const n = keys.length;
  for (let L = 8; L >= 6; L--) {
    if (n < L * 2) continue;
    const candidate = keys.slice(n - L);
    if (new Set(candidate).size < 2) continue;
    const preceding = keys.slice(n - L * 2, n - L);
    if (candidate.every((k, i) => k === preceding[i])) return candidate;
  }
  return null;
}

function activatePattern(pat) {
  currentPattern  = pat;
  repetitions     = 1;
  patternPosition = 0;
  addSteps(1);
  const pk = patternKey(pat);
  if (!discoveredPatterns.some(p => patternKey(p) === pk)) {
    discoveredPatterns.push(pat);
    showFlash(`✦ ${patternLabel(pat)} ✦  +1 step`, true);
  } else {
    showFlash(`${patternLabel(pat)}  +1 step`, false);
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
        patternPosition = 0;
        repetitions++;
        addSteps(repetitions);
        showFlash(`${patternLabel(currentPattern)}  +${repetitions} steps`, false);
      }
    } else {
      currentPattern  = null;
      repetitions     = 0;
      patternPosition = 0;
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
  if (multiplierTimer > 0) {
    multiplierTimer -= dt;
    if (multiplierTimer <= 0) { multiplierTimer = 0; activeMultiplier = 1; }
  }

  if (flashTimer > 0) {
    flashTimer -= dt;
    if (flashTimer <= 0) {
      comboFlashEl.style.opacity = '0';
    }
  }
}
