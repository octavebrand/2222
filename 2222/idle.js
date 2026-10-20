import { clearRecords } from './minigames/runner/circuits.js';

export let data  = 0;
let _peakData    = 0;

// ── JAUGE DE SIGNAL ───────────────────────────────────────────────────────────
export let gauge          = 0;
let _gaugeMax             = 2400;
let _transmissionCount    = 0;

// ── NODES SONAR COLLECTÉS (persistance cross-level) ───────────────────────────
let _sonarCollected = new Set();
export function markSonarCollected(text) { if (text) _sonarCollected.add(text); }
export function isSonarCollected(text)   { return !!text && _sonarCollected.has(text); }
export function getSonarCollected()      { return [..._sonarCollected]; }
export function initSonarCollected(arr)  { _sonarCollected = new Set(arr ?? []); }

// ── SPHÈRE ROUGE — niveaux (index LEVELS[]) où son dialogue a déjà été vu ──────
// getSphereLoreStage() = nombre de niveaux vus, utilisable pour gater du contenu
// futur (ex : révélation finale une fois tous les niveaux racontés).
let _sphereLoreSeen = new Set();
export function markSphereLoreSeen(idx)  { if (idx != null) _sphereLoreSeen.add(idx); }
export function isSphereLoreSeen(idx)    { return _sphereLoreSeen.has(idx); }
export function getSphereLoreSeen()      { return [..._sphereLoreSeen]; }
export function getSphereLoreStage()     { return _sphereLoreSeen.size; }
export function initSphereLoreSeen(arr)  { _sphereLoreSeen = new Set(arr ?? []); }

export function getGauge()             { return gauge; }
export function getGaugeMax()          { return _gaugeMax; }
export function getTransmissionCount() { return _transmissionCount; }
export function canTransmit()          { return _transmissionCount < 10 && gauge >= _gaugeMax; }

export function transmit() {
  if (!canTransmit()) return 0;
  addDataFlat(Math.round(gauge * (1 + upgrades.antTxLevel * 0.10)));
  gauge = 0;
  _transmissionCount++;
  _gaugeMax = Math.round(2400 * Math.pow(1.5, _transmissionCount));
  return _transmissionCount;
}

// ── BOÎTE CADEAU ──────────────────────────────────────────────────────────────
// Offre de pity : chaque ouverture du shop (throttlée) tente un tirage dont la
// chance grandit avec un compteur (0/10 → 0%, 10/10 → garanti), remis à zéro
// dès qu'une offre sort. Le coût de l'offre est un % uniforme 1-100% de la
// data au moment du tirage, figé. L'offre disparaît si le shop se ferme sans
// achat — revenir plus tard retire un nouveau tirage, pas la même offre.
// Une fois acceptée, la boîte s'ouvre 24h réelles plus tard avec un rendement
// pondéré (espérance ≈ ×1.13, entre ×0.3 et ×5). Une boîte à la fois.
const GIFT_OFFER_COOLDOWN_MS = 5 * 60 * 1000;
const GIFT_OFFER_MAX_COUNTER = 10;
const GIFT_DELAY_MS    = 24 * 3600 * 1000;
const GIFT_RARE_CHANCE = 0.05; // tirage rare réservé au futur système de cosmétiques (pas d'effet pour l'instant)
const GIFT_OUTCOMES = [
  { mult: 0.3, w: 20 },
  { mult: 0.6, w: 25 },
  { mult: 0.9, w: 20 },
  { mult: 1.2, w: 15 },
  { mult: 1.8, w: 10 },
  { mult: 3.0, w: 6  },
  { mult: 5.0, w: 4  },
];
const GIFT_TOTAL_W = GIFT_OUTCOMES.reduce((s, o) => s + o.w, 0);

let _giftBox           = null; // { stake, readyAt } | null
let _giftOffer         = null; // { pct, amount } | null — non persisté, meurt à la fermeture du shop
let _giftOfferCounter  = 0;
let _giftOfferLastRoll = 0;
let _pendingCosmetics  = 0;

export function getGiftBox()            { return _giftBox; }
export function isGiftBoxReady()        { return !!_giftBox && Date.now() >= _giftBox.readyAt; }
export function getGiftBoxRemainingMs() { return _giftBox ? Math.max(0, _giftBox.readyAt - Date.now()) : 0; }
export function getGiftOffer()          { return _giftOffer; }
export function clearGiftOffer()        { _giftOffer = null; }
export function getGiftOfferCounter()   { return _giftOfferCounter; }
export function getGiftOfferLastRoll()  { return _giftOfferLastRoll; }
export function getPendingCosmetics()   { return _pendingCosmetics; }
export function initGiftBoxState(box, pending, offerCounter, offerLastRoll) {
  _giftBox           = box ?? null;
  _pendingCosmetics  = pending ?? 0;
  _giftOfferCounter  = offerCounter ?? 0;
  _giftOfferLastRoll = offerLastRoll ?? 0;
}

// Appelé à chaque ouverture du shop — tente un tirage d'offre (no-op si une
// boîte est déjà en cours, ou si le dernier tirage date de moins de 5 min).
export function rollGiftOffer() {
  _giftOffer = null;
  if (_giftBox) return null;
  const now = Date.now();
  if (now - _giftOfferLastRoll < GIFT_OFFER_COOLDOWN_MS) return null;
  _giftOfferLastRoll = now;
  const chance = _giftOfferCounter / GIFT_OFFER_MAX_COUNTER;
  if (Math.random() < chance) {
    _giftOfferCounter = 0;
    const pct    = Math.ceil(Math.random() * 100); // uniforme 1-100%
    const amount = Math.max(1, Math.round(data * pct / 100));
    _giftOffer = { pct, amount };
  } else {
    _giftOfferCounter = Math.min(GIFT_OFFER_MAX_COUNTER, _giftOfferCounter + 1);
  }
  return _giftOffer;
}

export function acceptGiftOffer() {
  if (!_giftOffer || _giftBox) return false;
  const stake = _giftOffer.amount;
  if (stake <= 0 || !spendData(stake)) return false;
  _giftBox   = { stake, readyAt: Date.now() + GIFT_DELAY_MS };
  _giftOffer = null;
  return true;
}

export function openGiftBox() {
  if (!isGiftBoxReady()) return null;
  const stake = _giftBox.stake;
  _giftBox = null;
  let r = Math.random() * GIFT_TOTAL_W;
  let mult = GIFT_OUTCOMES[0].mult;
  for (const o of GIFT_OUTCOMES) { r -= o.w; if (r <= 0) { mult = o.mult; break; } }
  const amount = Math.round(stake * mult);
  addDataFlat(amount);
  const rare = Math.random() < GIFT_RARE_CHANCE;
  if (rare) _pendingCosmetics++;
  return { stake, mult, amount, rare };
}

// ── RÉCOLTE HORS LIGNE ────────────────────────────────────────────────────────
// Taux fixe ; le plafond (upgrades.offlineCapLevel, +10%/niveau) limite le %
// de jauge récupérable par retour, indépendamment de la durée de l'absence.
const OFFLINE_RATE_PER_HOUR = 0.20;

export function applyOfflineHarvest(elapsedRealSec) {
  const capPct = Math.min(1, upgrades.offlineCapLevel * 0.10);
  if (capPct <= 0 || !elapsedRealSec || elapsedRealSec <= 0) return { pct: 0, capPct: Math.round(capPct * 100) };
  const hours  = elapsedRealSec / 3600;
  const pct    = Math.min(hours * OFFLINE_RATE_PER_HOUR, capPct);
  gauge = Math.max(0, Math.min(_gaugeMax, gauge + pct * _gaugeMax));
  return { pct: Math.round(pct * 100), capPct: Math.round(capPct * 100) };
}

// ── DÉBLOCAGE PORTAILS ────────────────────────────────────────────────────────
// Déblocage narratif (complétion du scan sonar de la zone), pas par coût en
// DATA — l'ancien système à tokens a été abandonné (cf. mémoire portal-progression).
let _unlockedLevels = new Set([0]);
let _visitedLevels  = new Set([0]);

export function isLevelUnlocked(idx)      { return _unlockedLevels.has(idx); }
export function getUnlockedLevels()       { return [..._unlockedLevels]; }
export function initUnlockedLevels(arr)   { _unlockedLevels = new Set(arr ?? [0]); }
export function getVisitedLevels()        { return [..._visitedLevels]; }
export function markLevelVisited(idx)     { _visitedLevels.add(idx); }
export function initVisitedLevels(arr)    { _visitedLevels = new Set(arr ?? [0]); }

export function unlockLevel(idx) {
  if (idx === undefined) return false; // storyNext() du dernier niveau de l'histoire
  if (_unlockedLevels.has(idx)) return true;
  _unlockedLevels.add(idx);
  return true;
}

export function addData(n) {
  const amount = n * activeMultiplier * _sporeMult * (1 + upgrades.antSignalLevel * 0.10);
  gauge = Math.max(0, Math.min(_gaugeMax, gauge + amount));
}

export function addDataPassive(n) {
  const amount = n * Math.sqrt(_sporeMult) * (1 + upgrades.antSignalLevel * 0.10);
  gauge = Math.max(0, Math.min(_gaugeMax, gauge + amount));
}

export function spendData(n) {
  if (data < n) return false;
  data -= n;
  return true;
}

export function addDataFlat(n) {
  data += n;
  if (data > _peakData) _peakData = data;
}

export function getData()     { return data; }
export function getPeakData() { return _peakData; }

// ── ACTIVE MULTIPLIER (step buff) ─────────────────────────────────────────────
let activeMultiplier = 1;
let multiplierTimer  = 0;
export function getMultiplicateur()  { return activeMultiplier; }
export function getMultiplierTimer() { return multiplierTimer; }

// ── SHOP STATE ────────────────────────────────────────────────────────────────
export let isShopOpen = false;
export function setShopOpen(v) { isShopOpen = v; }

// ── UPGRADES ──────────────────────────────────────────────────────────────────
export const upgrades = {
  extraJumps:         0,
  dashCooldownLevel:  0,
  glide:              false,
  cameraZoom:         0,
  cameraZoomActive:   0,
  fps:                0,
  wireframe:          0,
  startSpeedLevel:    0,
  runnerSpeed:        0,
  dataRateLevel:      0,
  shieldRuns:         0,
  vortexFloor:        0, // 0 = pas acheté, 1 = acheté/off, 2 = acheté/on (cf wireframe)
  offlineCapLevel:        0, // plafond de récolte hors ligne, +10%/niveau jusqu'à 10 (100%)
  antTxLevel:             0, // +10% de data par transmission, par niveau
  antShopDiscountLevel:   0, // -5% sur les prix du shop principal, par niveau, jusqu'à 10 (-50%)
  antSignalLevel:         0, // +10% sur tout gain de jauge (addData/addDataPassive), par niveau
  timeWatch:              false, // débloque la touche T : maintenue, avance le temps ×5 (worldClock.js)
  rainUmbrella:           false, // inverse la pluie du niveau courant — événement calendaire ou pluie permanente (Madère)
};

const BASE_PRICES = {
  glide: 2500,
};

// ── PROLOGUE — saut/vitesse niveau 10 + planeur prêtés à la nouvelle partie,
// perdus à la première arrivée dans l'océan (cf ocean.js/powerLoss.js).
// Défaut true : une save d'avant le prologue n'a pas le champ et ne doit rien perdre.
const PROLOGUE_LEVEL = 10;
const PROLOGUE_IDS   = new Set(['extraJumps', 'dashCooldown', 'glide']);
let _prologueOver = true;
export function isPrologueOver() { return _prologueOver; }

// Meilleurs scores de danse (forêt, minigames/dance.js), un par version du morceau.
let _danceRecords = {};
export function getDanceRecord(version)        { return _danceRecords[version] ?? 0; }
export function setDanceRecord(version, score) { _danceRecords[version] = score; }
export function getDanceRecords()              { return { ..._danceRecords }; }
export function startPrologue() {
  _prologueOver = false;
  upgrades.extraJumps        = PROLOGUE_LEVEL;
  upgrades.dashCooldownLevel = PROLOGUE_LEVEL;
  upgrades.glide             = true;
}
export function endPrologue() {
  _prologueOver = true;
  upgrades.extraJumps        = 0;
  upgrades.dashCooldownLevel = 0;
  upgrades.glide             = false;
}
export function isLentByPrologue(id) { return !_prologueOver && PROLOGUE_IDS.has(id); }

export function resetGame() {
  data = 0;
  _peakData = 0;
  gauge = 0;
  _gaugeMax = 2400;
  _transmissionCount = 0;
  _sonarCollected = new Set();
  _sphereLoreSeen = new Set();
  _unlockedLevels = new Set([0]);
  _visitedLevels  = new Set([0]);
  _giftBox = null;
  _giftOffer = null;
  _giftOfferCounter = 0;
  _giftOfferLastRoll = 0;
  _pendingCosmetics = 0;
  _prologueOver = true;
  Object.assign(upgrades, {
    extraJumps: 0, dashCooldownLevel: 0,
    glide: false, cameraZoom: 0, cameraZoomActive: 0,
    fps: 0, wireframe: 0,
    startSpeedLevel: 0, runnerSpeed: 0,
    dataRateLevel: 0, shieldRuns: 0,
    vortexFloor: 0, offlineCapLevel: 0,
    antTxLevel: 0, antShopDiscountLevel: 0, antSignalLevel: 0,
    timeWatch: false, rainUmbrella: false,
  });
  clearRecords();
  _danceRecords = {};
}

export function _restoreFromSave(save) {
  resetGame(); // un champ absent d'une vieille save ne doit pas garder la valeur de la session
  // support anciens saves avec clé "tokens"
  if (save.data    != null) data      = save.data;
  else if (save.tokens != null) data  = save.tokens;
  if (save.peakData    != null) _peakData    = save.peakData;
  else if (save.peakTokens != null) _peakData = save.peakTokens;
  if (save.gauge             != null) gauge             = save.gauge;
  if (save.gaugeMax          != null) _gaugeMax         = save.gaugeMax;
  if (save.sonarCollected)            initSonarCollected(save.sonarCollected);
  if (save.sphereLoreSeen)            initSphereLoreSeen(save.sphereLoreSeen);
  if (save.transmissionCount != null) _transmissionCount = save.transmissionCount;
  _prologueOver = save.prologueOver ?? true;
  _danceRecords = { ...(save.danceRecords ?? {}) };
  initGiftBoxState(save.giftBox, save.pendingCosmetics, save.giftOfferCounter, save.giftOfferLastRoll);
  if (save.upgrades) {
    // compat: ancien nom candyRateLevel → dataRateLevel
    if (save.upgrades.candyRateLevel != null && save.upgrades.dataRateLevel == null)
      save.upgrades.dataRateLevel = save.upgrades.candyRateLevel;
    Object.assign(upgrades, save.upgrades);
  }
  initUnlockedLevels(save.unlockedLevels ?? [0]);
  initVisitedLevels(save.visitedLevels ?? save.unlockedLevels ?? [0]);
}

// ── SPORE BUFFS ───────────────────────────────────────────────────────────────
let _sporeMult = 1, _sporeMultTimer = 0;
let _speedBuff = 1, _speedBuffTimer = 0;
let _jumpBuff  = false, _jumpBuffTimer  = 0;
export function activateDataMult(m, d) { _sporeMult = m; _sporeMultTimer = d; }
export function activateSpeedBuff(m, d)  { _speedBuff = m; _speedBuffTimer = d; }
export function activateJumpBuff(d)      { _jumpBuff  = true; _jumpBuffTimer  = d; }
export function getSporeMultiplier()     { return _sporeMult; }
export function getSporeMultTimer()      { return _sporeMultTimer; }
export function getSpeedBuff()           { return _speedBuff; }
export function getSpeedBuffTimer()      { return _speedBuffTimer; }
export function getJumpBuff()            { return _jumpBuff ? 1 : 0; }
export function getJumpBuffTimer()       { return _jumpBuffTimer; }

// Items du shop principal (Tab/antenne) remisables par "Négociation" (antShopDiscountLevel).
// Les items de l'antenne elle-même, du shop runner et la boîte cadeau n'en font pas partie.
const SHOP_DISCOUNTABLE = new Set(['extraJumps', 'dashCooldown', 'glide', 'cameraZoom', 'fps', 'wireframe', 'vortexFloor']);

function _rawUpgradePrice(id) {
  if (id === 'extraJumps')       return Math.round(300 * Math.pow(2.5,  upgrades.extraJumps));
  if (id === 'dashCooldown')     return Math.round(300 * Math.pow(2.5,  upgrades.dashCooldownLevel));
  if (id === 'startSpeedLevel')  return Math.round(Math.max(200, _peakData * 0.287 * Math.pow(1.149, upgrades.startSpeedLevel)));
  if (id === 'runnerSpeed')      return Math.round(Math.max(200, _peakData * 0.287 * Math.pow(1.149, upgrades.runnerSpeed)));
  if (id === 'dataRateLevel')    return Math.round(5000  * Math.pow(4, upgrades.dataRateLevel));
  if (id === 'shieldRun')    return Math.max(2000,  Math.floor(data * 0.08));
  if (id === 'fps')        return 10000000;
  if (id === 'wireframe')  return 30000000;
  if (id === 'vortexFloor') return 1000000;
  if (id === 'cameraZoom') return upgrades.cameraZoom >= 3 ? Infinity : Math.round(2500000 * Math.pow(10, upgrades.cameraZoom));
  if (id === 'offlineCapLevel')      return upgrades.offlineCapLevel >= 10      ? Infinity : Math.round(3000 * Math.pow(1.6, upgrades.offlineCapLevel));
  if (id === 'antTxLevel')           return Math.round(5000 * Math.pow(1.6, upgrades.antTxLevel));
  if (id === 'antShopDiscountLevel') return upgrades.antShopDiscountLevel >= 10 ? Infinity : Math.round(3000 * Math.pow(1.6, upgrades.antShopDiscountLevel));
  if (id === 'antSignalLevel')       return Math.round(4000 * Math.pow(1.6, upgrades.antSignalLevel));
  if (id === 'timeWatch')    return 50000;
  if (id === 'rainUmbrella') return 50000;

  return BASE_PRICES[id] ?? Infinity;
}

export function getUpgradePrice(id) {
  const price = _rawUpgradePrice(id);
  if (SHOP_DISCOUNTABLE.has(id) && Number.isFinite(price)) {
    const discount = Math.min(0.5, upgrades.antShopDiscountLevel * 0.05);
    return Math.round(price * (1 - discount));
  }
  return price;
}

export function buyUpgrade(id) {
  if (isLentByPrologue(id)) return false; // un achat serait effacé par endPrologue()
  const price = getUpgradePrice(id);
  if (!spendData(price)) return false;
  if (id === 'extraJumps')      { upgrades.extraJumps++; }
  if (id === 'dashCooldown')    { upgrades.dashCooldownLevel++; }
  if (id === 'glide')           { upgrades.glide = true; }
  if (id === 'startSpeedLevel')  { upgrades.startSpeedLevel++; }
  if (id === 'runnerSpeed')      { upgrades.runnerSpeed++; }
  if (id === 'dataRateLevel')    { upgrades.dataRateLevel++; }
  if (id === 'shieldRun')        { upgrades.shieldRuns++; }
  if (id === 'offlineCapLevel' && upgrades.offlineCapLevel < 10) { upgrades.offlineCapLevel++; }
  if (id === 'antTxLevel')           { upgrades.antTxLevel++; }
  if (id === 'antShopDiscountLevel' && upgrades.antShopDiscountLevel < 10) { upgrades.antShopDiscountLevel++; }
  if (id === 'antSignalLevel')       { upgrades.antSignalLevel++; }
  if (id === 'cameraZoom' && upgrades.cameraZoom < 3) { upgrades.cameraZoom++; upgrades.cameraZoomActive = upgrades.cameraZoom; }
  if (id === 'fps')       { upgrades.fps = 2; }
  if (id === 'wireframe')  { upgrades.wireframe  = 2; }
  if (id === 'vortexFloor') { upgrades.vortexFloor = 2; }
  if (id === 'timeWatch')    { upgrades.timeWatch = true; }
  if (id === 'rainUmbrella') { upgrades.rainUmbrella = true; }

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

  if (_sporeMultTimer   > 0) { _sporeMultTimer   -= dt; if (_sporeMultTimer   <= 0) _sporeMult = 1; }
  if (_speedBuffTimer   > 0) { _speedBuffTimer   -= dt; if (_speedBuffTimer   <= 0) _speedBuff = 1; }
  if (_jumpBuffTimer    > 0) { _jumpBuffTimer    -= dt; if (_jumpBuffTimer    <= 0) _jumpBuff  = false; }
}
