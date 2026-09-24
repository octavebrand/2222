import { renderer, scene, camera, H, rr, isFreeSpot, occupiedPositions } from './world.js';
import { updateDayNight, clouds, ambLight }      from './sky.js';
import { movePlayer, applyCamera,
         animatePlayerBob, getPlayer,
         setGameStarted, setVelocityY, gameStarted,
         updateGamepadMenuNav }                  from './player.js';
import { triggerMonologue, updateMonologue, initSeenMonologues } from './monologue.js';
import { updateNPCProximity, updateNPCs,
         danceMode,
         openDialogueRaw, closeDialogue, scheduleAutoClose } from './npc.js';
import { updateStreaks }                          from './streaks.js';
import { loadLevel, nextLevel, prevLevel, currentLevel, getLastMainLevel } from './levelManager.js';
import { spawnAllPortals, updatePortals, setActiveLevel as _setActiveLevel } from './portals.js';
import { updateLevel2 }                                  from './levels/level2.js';
import { animateBirds, animateMoutons }                  from './levels/level3.js';
import { animateMedusas, animateFilaments,
         animateOceanFloor }                             from './levels/level4.js';
import { updateSpores, FARM_POS }                        from './minigames/spores.js';
import { updateSporeRain }                               from './minigames/sporeRain.js';
import { animateCity, animatePetals, updateRestaurantDoor } from './levels/level5.js';
import { animateDesert, updateDesertQuest }              from './levels/level6.js';
import { animateIsland, isUnderwater }                   from './levels/level9.js';
import { animateRunner, isRaceOver }                     from './minigames/runner/index.js';
import { animateCave8 }                                  from './levels/level8.js';
import { animate as animateAntenna }   from './levels/levelAntenna.js';
import { exitVeillee }                 from './minigames/veillee/index.js';
import { animate as animateRestaurant }                  from './levels/levelRestaurant.js';
import { triggerPulse, updateSonar }                     from './minigames/sonar.js';
import { updateBeat, beatSin }                   from './beat.js';
import { cueManager }                            from './audio/CueManager.js';
import { playHoverClick, playValidateClick, playConfirmClick } from './audio/sfx.js';
import { animateVegetation }                     from './vegetation.js';
import { getData, getMultiplicateur, getMultiplierTimer, updateIdle,
         upgrades, resetGame, initUnlockedLevels,
         getSporeMultiplier, getSporeMultTimer,
         getSpeedBuff, getSpeedBuffTimer,
         getJumpBuff, getJumpBuffTimer,
         markLevelVisited, getVisitedLevels,
         getGauge, getGaugeMax, getTransmissionCount, isShopOpen, showFlash, addDataFlat }  from './idle.js';
import { initShop, openShop, closeShop }             from './shop.js';
import { initRunnerShop, closeRunnerShop, isRunnerShopOpen } from './minigames/runner/shop.js';
import { hasSave, loadSave, applyLoad, save, deleteSave,
         setExplorationMode, isExplorationMode }       from './saveManager.js';
import { MISC, MONOLOGUES } from './dialogues.js';
import { tickWorldClock, resetWorldTime, setWatchActive } from './worldClock.js';
import { startIntroVortex } from './introVortex.js';
import { updateRain, updateRainAtmosphere, startRain, stopRain, isRaining,
         getRainOverride, clearRainOverride } from './rain.js';
import { isEventActive, getRainEventForLevel, hasPermanentRain } from './calendar.js';

window._renderer  = renderer;
window._loadLevel = loadLevel;

// ── PORTAIL VERROUILLÉ — déblocage narratif (scan sonar de la zone), pas de prix ─
function _onLockedPortal() {
  openDialogueRaw('portail', MISC.portalLockedHint);
  scheduleAutoClose(2200);
}

// ── ÉCRAN D'ACCUEIL ───────────────────────────────────────────────────────────
const introEl   = document.getElementById('intro-screen');
const menuView  = document.getElementById('menu-view');
const levelView = document.getElementById('level-view');
const settingsView   = document.getElementById('settings-view');

let _stopIntroVortex = startIntroVortex(document.getElementById('intro-vortex-bg'));

// Hover sur les boutons du menu principal / sélection de niveau / paramètres —
// un seul point de branchement, les trois vues vivent sous #intro-screen.
let _lastHoverMenuEl = null;
introEl.addEventListener('mouseover', e => {
  const el = e.target.closest('button, .level-dot');
  if (el && el !== _lastHoverMenuEl) playHoverClick();
  _lastHoverMenuEl = el;
});
introEl.addEventListener('mouseleave', () => { _lastHoverMenuEl = null; });
introEl.addEventListener('click', e => {
  // .level-dot exclu : son propre listener joue playConfirmClick() dans _startGame().
  if (e.target.closest('button')) playValidateClick();
});
const btnContinue    = document.getElementById('btn-continue');
const btnNewGame     = document.getElementById('btn-new-game');
const btnExploration = document.getElementById('btn-exploration');
const btnBack        = document.getElementById('btn-back');
const btnSettings    = document.getElementById('btn-settings');
const btnSettingsBack = document.getElementById('btn-settings-back');
const btnCRT         = document.getElementById('btn-crt');

const _saved = hasSave() ? loadSave() : null;
let _pendingMode = 'new'; // 'new' | 'continue' | 'exploration'

function _showLevelView() {
  menuView.style.display  = 'none';
  levelView.style.display = 'flex';
  _updateLevelDots();
}

function _updateLevelDots() {
  document.querySelectorAll('.level-dot').forEach(dot => {
    const level = parseInt(dot.dataset.level);
    let clickable = false;
    if (_pendingMode === 'exploration') {
      clickable = true;
    } else if (_pendingMode === 'new') {
      clickable = level === 0 || level === 9;
    } else if (_pendingMode === 'continue' && _saved) {
      const visited  = _saved.visitedLevels  ?? _saved.unlockedLevels ?? [0];
      clickable = visited.includes(level) || level === 0;
    }
    dot.style.opacity      = clickable ? '1' : '0.22';
    dot.style.cursor       = clickable ? 'pointer' : 'default';
    dot.style.pointerEvents = clickable ? 'all' : 'none';
  });
}
function _showMenuView() {
  levelView.style.display   = 'none';
  settingsView.style.display = 'none';
  menuView.style.display    = 'flex';
}
function _showSettingsView() {
  menuView.style.display    = 'none';
  settingsView.style.display = 'flex';
}

// ── POLICE ────────────────────────────────────────────────────────────────────
document.body.classList.add('font-press');

// ── MODE CRT 240p ─────────────────────────────────────────────────────────────
let _crtMode = localStorage.getItem('crt') === '1';

function _updateCRTBtn() {
  if (btnCRT) btnCRT.textContent = _crtMode ? '240p · activé' : '240p · désactivé';
}

function _updateFilter() {
  renderer.domElement.style.filter = (_crtMode && currentLevel === 5)
    ? 'contrast(0.95) saturate(1.1) brightness(1.45)'
    : 'contrast(1.10) saturate(1.0)';
}

function _applyCRT(on) {
  _crtMode = on;
  localStorage.setItem('crt', on ? '1' : '0');
  if (on) {
    renderer.setPixelRatio(1);
    renderer.setSize(320, 240);
    camera.aspect = 320 / 240;
    document.body.classList.add('crt-mode');
  } else {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    document.body.classList.remove('crt-mode');
  }
  _updateFilter();
  camera.updateProjectionMatrix();
  _updateCRTBtn();
}

if (_crtMode) _applyCRT(true);
_updateCRTBtn();

function _startGame(levelIndex) {
  playConfirmClick();
  introEl.style.display = 'none';
  if (_stopIntroVortex) { _stopIntroVortex(); _stopIntroVortex = null; }
  setGameStarted();
  markLevelVisited(levelIndex);
  loadLevel(levelIndex).then(() => {
    // Pré-enregistre TOUS les NPC connus (tous levels) pour que les portails les évitent,
    // quelle que soit le level de départ. isFreeSpot(x,z,10) garantit 10u d'exclusion.
    const _NPC_POSITIONS = [
      // Level 2
      { x: -20, z: -22 },  // WireMind
      { x:   8, z:   6 },  // Cage (CAGE_CX, CAGE_CZ)
      { x: -38, z:  38 },  // RedBall
      // Level 3
      { x:  18, z:  12 },  // Vieillard
      // Level 4 — farm creatures
      ...FARM_POS.map(([x, z]) => ({ x, z })),
      { x: -30, z: -24 },  // Parieur (pacte)
      // Level 5
      { x: -18, z: -20 },  // Droid
      { x:  10, z: -26 },  // Restaurant (bâtiment-vitrine)
      // Level 6
      { x: -28, z: -22 },  // Riad NPC (RIAD)
      { x:  58, z:  62 },  // Cave NPC (CAVE) — hors portée portails mais on l'ajoute
      { x: -50, z:   8 },  // Voyageur 1
      { x:  38, z: -34 },  // Voyageur 2
      { x:   2, z:  52 },  // Voyageur 3
      { x: -24, z:  46 },  // Voyageur 4
      { x:  48, z:  18 },  // Voyageur 5
      { x: -58, z: -20 },  // Voyageur 6
      { x:  16, z: -54 },  // Voyageur 7
      // Level 7
      { x:   0, z:  -5 },  // Directeur de course
    ];
    _NPC_POSITIONS.forEach(p => occupiedPositions.push(p));
    spawnAllPortals(scene, H, rr, isFreeSpot, occupiedPositions);
    _setActiveLevel(currentLevel, getLastMainLevel());  // applique couleurs/locks après spawn
  });
}

function _applyExplorationPreset() {
  upgrades.extraJumps        = 12;
  upgrades.dashCooldownLevel = 12;
  upgrades.glide             = true;
  document.getElementById('hud').style.display = 'none';
  initUnlockedLevels([0, 1, 2, 3, 4, 5, 6, 7]);  // tous les portails ouverts en exploration
}

if (_saved && btnContinue) btnContinue.style.display = 'block';

btnContinue?.addEventListener('click', () => {
  _pendingMode = 'continue';
  _showLevelView();
});

btnNewGame?.addEventListener('click', () => {
  _pendingMode = 'new';
  _showLevelView();
});

btnExploration?.addEventListener('click', () => {
  _pendingMode = 'exploration';
  _showLevelView();
});

btnBack?.addEventListener('click', _showMenuView);
btnSettings?.addEventListener('click', _showSettingsView);
btnSettingsBack?.addEventListener('click', _showMenuView);
btnCRT?.addEventListener('click', () => _applyCRT(!_crtMode));

document.querySelectorAll('.level-dot').forEach(dot => {
  dot.addEventListener('click', () => {
    const index = parseInt(dot.dataset.level);
    if (_pendingMode === 'continue') {
      const harvest = _saved ? applyLoad(_saved) : null;
      _startGame(index);
      if (harvest?.pct > 0) showFlash(MISC.offlineHarvest(harvest.pct, harvest.capPct), true);
    } else if (_pendingMode === 'exploration') {
      setExplorationMode(true);
      resetGame();
      resetWorldTime();
      initSeenMonologues([]);
      _startGame(index);
      _applyExplorationPreset();
    } else {
      deleteSave();
      resetGame();
      resetWorldTime();
      initSeenMonologues([]);
      _startGame(index);
      // DEV TEMPORAIRE — à retirer avant mise en prod : évite de reprogresser à chaque test
      upgrades.extraJumps        = 10;
      upgrades.dashCooldownLevel = 10;
      upgrades.glide             = true;
      addDataFlat(10000);
    }
  });
});

// ── SHOP ──────────────────────────────────────────────────────────────────────
initShop();
initRunnerShop();

window.addEventListener('keydown', e => {
  if (e.code === 'KeyF' && e.metaKey) {
    e.preventDefault();
    if (!document.fullscreenElement) document.documentElement.requestFullscreen();
    else document.exitFullscreen();
  }

  if (e.code === 'Tab') {
    e.preventDefault();
    if (isRunnerShopOpen()) { closeRunnerShop(); return; }
    if (isShopOpen)         { closeShop(); return; }
    exitVeillee(); // no-op si aucune partie en cours (cf minigames/veillee/)
    // Le shop n'est normalement accessible que via l'antenne — sauf une fois
    // qu'on possède un objet "switchable" (vortex, parapluie) qu'on doit
    // pouvoir réactiver sans faire l'aller-retour à chaque fois.
    if (upgrades.vortexFloor > 0 || upgrades.rainUmbrella) openShop();
  }

  if (e.code === 'BracketLeft')  prevLevel();
  if (e.code === 'BracketRight') nextLevel();

  if (e.code === 'KeyQ' && !e.repeat) {
    const p = getPlayer().position;
    triggerPulse(p.x, p.z);
  }

  // Montre accélératrice : maintenue, avance le temps ×5 (worldClock.js) —
  // pas d'action dans le shop, l'overlay masquerait le ciel qu'on veut voir bouger.
  if (e.code === 'KeyT' && upgrades.timeWatch && gameStarted && !isShopOpen) {
    setWatchActive(true);
  }
});

window.addEventListener('keyup', e => {
  if (e.code === 'KeyT') setWatchActive(false);
});

// Perte de focus (changement d'onglet, alt-tab) sans relâcher T : aucun keyup
// n'arrive dans ce cas, la montre resterait activée pour toujours sans ce filet.
window.addEventListener('blur', () => setWatchActive(false));

const _fmtI = n => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

let prevT         = 0;
let prevDanceMode = false;
let _prevLevel    = -1;
let _gpSelectWas  = false;
let _gaugeFullSince = null; // horloge (s) à laquelle la jauge est passée à 100% — délai avant le hint pour laisser le monologue du node en cours se terminer

// gameStarted : sans ce garde, une session laissée sur le menu d'accueil
// écrasait la save avec l'état vide de démarrage.
function _autoSave() { if (gameStarted && !isExplorationMode()) save(currentLevel); }
setInterval(_autoSave, 30_000);
window.addEventListener('beforeunload', _autoSave);
document.addEventListener('visibilitychange', () => { if (document.hidden) _autoSave(); });

function loop(t) {
  requestAnimationFrame(loop);
  const dt  = Math.min((t - prevT) / 1000, .05);
  const now = t / 1000;
  prevT = t;

  if (currentLevel !== _prevLevel) { _prevLevel = currentLevel; _updateFilter(); clearRainOverride(); }

  updateIdle(dt);
  // dt de JEU (normal, ou accéléré pendant un déroulé de la montre) — seul
  // updateDayNight() plus bas doit l'utiliser : tout le reste (idle, joueur,
  // buffs) continue sur le vrai dt, sinon un déroulé de 3s ferait aussi
  // tourner les timers de buffs 100x plus vite.
  const timeDt = tickWorldClock(dt);
  updateMonologue(dt);
  updateBeat(dt);
  cueManager.update(dt);

  updateGamepadMenuNav(dt);
  if (currentLevel !== 7) movePlayer(dt);

  const _gp    = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null;
  const gpSel  = !!(_gp?.buttons[8]?.pressed);
  if (gpSel && !_gpSelectWas && introEl.style.display === 'none') {
    if (!isExplorationMode()) save(currentLevel);
    introEl.style.display = 'flex';
    if (!_stopIntroVortex) _stopIntroVortex = startIntroVortex(document.getElementById('intro-vortex-bg'));
  }
  _gpSelectWas = gpSel;

  // Animations beat — seulement en danceMode
  if (danceMode) {
    animatePlayerBob(dt);
    animateVegetation();
    scene.fog.far  = 140 + beatSin() * 18;
    scene.fog.near = 40  + beatSin() * 6;
    ambLight.color.setHex(0xFF8844);
  } else if (prevDanceMode) {
    // Retour au fog stable — seulement à la transition
    scene.fog.far  = 140;
    scene.fog.near = 40;
  }
  prevDanceMode = danceMode;

  const playerPos = getPlayer().position;
  // Dérivé de isRaining() plutôt que d'un drapeau local : level3 (Madère) pilote
  // sa propre pluie permanente dans load()/unload(), donc l'état réel de rain.js
  // peut changer sans passer par ici — un drapeau local se désynchroniserait.
  // gameStarted : sans ce garde, currentLevel vaut 0 (level1) dès le chargement
  // de la page, boucle comprise — une averse active au démarrage se lançait
  // (son inclus) derrière l'écran-titre, avant même que le joueur ait cliqué.
  if (gameStarted) {
    const rainEvent = getRainEventForLevel(currentLevel);
    const override  = getRainOverride();
    if (rainEvent) {
      // Le parapluie (rainUmbrella) prime sur le calendrier tant qu'il est posé
      // — effacé au changement de niveau (cf plus haut), pas une réécriture
      // permanente de la météo.
      let shouldRain = override ? override === 'on' : isEventActive(rainEvent);
      // level9 (île déserte) a un lagon : sous l'eau, la pluie n'a pas de sens
      // visuel et écrirait sur le même scene.fog que l'effet sous-marin
      // (animateIsland) — couper la pluie plutôt que fusionner les deux.
      if (currentLevel === 6 && isUnderwater()) shouldRain = false;
      if (shouldRain && !isRaining()) startRain();
      else if (!shouldRain && isRaining()) stopRain();
    } else if (override && hasPermanentRain(currentLevel)) {
      // Madère : sa pluie permanente vient de load()/unload() (level3.js), le
      // calendrier n'y touche jamais — seul le parapluie peut la suspendre.
      const shouldRain = override === 'on';
      if (shouldRain && !isRaining()) startRain();
      else if (!shouldRain && isRaining()) stopRain();
    }
  }
  updateRain(dt, playerPos);
  updatePortals(playerPos, currentLevel, (levelIndex) => { markLevelVisited(levelIndex); loadLevel(levelIndex); }, _onLockedPortal, dt);
  // Indices 1 et 3 inversés après swap level2/level4 :
  if (currentLevel === 1) { animateMedusas(now); animateFilaments(); animateOceanFloor(now); updateSpores(dt, playerPos); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); }  // level4.js à l'index 1
  if (currentLevel === 3) { updateLevel2(dt, playerPos); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); }  // level2.js à l'index 3
  if (currentLevel === 2) { animateBirds(dt); animateMoutons(dt, now); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); }
  // Indices 4 et 5 inversés après swap level5/level6 :
  if (currentLevel === 4) { animateDesert(dt); updateDesertQuest(playerPos); updateSporeRain(dt, playerPos); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); }  // level6.js (désert) à l'index 4
  if (currentLevel === 5) { animateCity(dt, now); animatePetals(dt, now); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); updateRestaurantDoor(dt, playerPos); }          // level5.js (ville) à l'index 5
  updateNPCs(dt, now, playerPos);
  updateNPCProximity();

  if (currentLevel === 0) updateSonar(dt, playerPos.x, playerPos.z, playerPos.y);
  if (currentLevel === 7) { animateRunner(dt, now); if (isRaceOver) loadLevel(getLastMainLevel()); }
  if (currentLevel === 8) animateCave8(getPlayer(), setVelocityY, dt);
  if (currentLevel === 9) animateAntenna(dt);
  if (currentLevel === 10) animateRestaurant(dt, now);

  if (currentLevel !== 8 && currentLevel !== 9 && currentLevel !== 10) {
    updateDayNight(timeDt);
    ambLight.intensity *= 0.65;
  }
  // animateIsland() (level9, île déserte) réécrit aussi scene.fog sans condition
  // (effet sous-marin) — updateRainAtmosphere() doit passer APRÈS pour avoir le
  // dernier mot sur ce niveau quand il pleut, sinon la pluie n'y change jamais rien.
  if (currentLevel === 6) animateIsland();
  updateRainAtmosphere(dt);

  clouds.forEach(c => {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > 150) c.position.x = -150;
  });

  document.getElementById('tokens-count').textContent = _fmtI(getData());
  const _g  = getGauge();
  const _gm = getGaugeMax();
  const _tc = getTransmissionCount();
  document.getElementById('gauge-fill-bar').style.width = `${Math.min(100, (_g / _gm) * 100).toFixed(1)}%`;
  document.getElementById('gauge-label').textContent    = _tc >= 10 ? '✓' : '';
  if (_g >= _gm) {
    if (_gaugeFullSince === null) _gaugeFullSince = now;
    if (now - _gaugeFullSince >= 3 && currentLevel !== 9) triggerMonologue(MONOLOGUES.gauge_full, 'gauge_full');
  } else {
    _gaugeFullSince = null;
  }
  const multi   = getMultiplicateur();
  const mtime   = getMultiplierTimer();
  const multiEl = document.getElementById('multi-display');
  if (multi > 1) { multiEl.textContent = `×${multi}  ·  ${Math.ceil(mtime)}s`; multiEl.style.display = ''; }
  else           { multiEl.style.display = 'none'; }
  const _fmtBuff = s => s >= 3600 ? `${Math.floor(s/3600)}h${Math.floor((s%3600)/60)}m`
                      : s >= 60   ? `${Math.floor(s/60)}m${Math.ceil(s%60)}s`
                      :             `${Math.ceil(s)}s`;
  const sporeBufEl = document.getElementById('spore-buff-display');
  const buffParts  = [];
  const sm = getSporeMultiplier(), st = getSporeMultTimer();
  if (sm > 1) buffParts.push(`⚗ ×${sm}  ·  ${_fmtBuff(st)}`);
  const sp = getSpeedBuff(), spt = getSpeedBuffTimer();
  if (sp > 1) buffParts.push(`⚡ ×${sp.toFixed(1)}  ·  ${_fmtBuff(spt)}`);
  if (getJumpBuff()) buffParts.push(`↑↑  ·  ${_fmtBuff(getJumpBuffTimer())}`);
  if (buffParts.length) { sporeBufEl.textContent = buffParts.join('   '); sporeBufEl.style.display = ''; }
  else                  { sporeBufEl.style.display = 'none'; }

  updateStreaks(dt);
  document.getElementById('crosshair').style.display = upgrades.fps === 2 ? 'block' : 'none';
  if (currentLevel !== 7) applyCamera(dt);
  renderer.render(scene, camera);
}

requestAnimationFrame(loop);
