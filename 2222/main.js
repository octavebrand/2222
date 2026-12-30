import { renderer, scene, camera } from './world.js';
import { isLite, setLite, pixelRatio } from './quality.js';
import { updateDayNight, clouds, ambLight }      from './sky.js';
import { movePlayer, applyCamera, updateProbeLook,
         animatePlayerBob, animateAvatar, getPlayer,
         setGameStarted, setVelocityY, gameStarted, getCamTheta,
         updateGamepadMenuNav, isAnyMenuOpen, getTraitAvatar } from './player.js';
import { openCreator }                            from './creator.js';
import { makeTraitPass }                          from './avatar/trait.js';
import { triggerMonologue, updateMonologue, initSeenMonologues } from './monologue.js';
import { updateNPCProximity, updateNPCs,
         danceMode,
         closeDialogue } from './npc.js';
import { updateStreaks }                          from './streaks.js';
import { loadLevel, nextLevel, prevLevel, currentLevel, getLastMainLevel, isLevelLoading, getLevelSeed, setLevelSeed,
         getMusicChoice, clearMusicChoices } from './levelManager.js';
import { openWorldMap, closeWorldMap, isWorldMapOpen, canTravelFrom, announceTransmit, updateTravelHint,
         makeConstellation, startStarSky } from './worldMap.js';

import { LV, STORY_ORDER }                               from './levelIds.js';
import { updateLevel2 }                                  from './levels/space.js';
import { updateCreature }                                from './mignon.js';
import { animateBirds, animateMoutons, animateStation, applyMountainMist } from './levels/mountains.js';
import { animateFilaments, animateOceanFloor }           from './levels/ocean.js';
import { updateOceanLook }                               from './levels/oceanLook.js';
import { updateMountainsLook }                           from './levels/mountainsLook.js';
import { updateSpaceLook }                               from './levels/spaceLook.js';
import { updateDesertLook }                              from './levels/desertLook.js';
import { updateSpores, resetSpores }                     from './minigames/spores.js';
import { updateSporeRain }                               from './minigames/sporeRain.js';
import { animateCity, animatePetals, updateRestaurantDoor } from './levels/city.js';
import { updateCityLook, renderCityMirror } from './levels/cityLook.js';
import { animateDesert, updateDesertQuest }              from './levels/desert.js';
import { updateDesertWind }                              from './minigames/desertWind.js';
import { animateIsland, finishIsland, isUnderwater, updateIslandProgram } from './levels/island.js';
import { updateIslandShooter, isIslandShooterActive, islandShooterTab, afterCameraIslandShooter, afterRenderIslandShooter } from './minigames/islandShooter/index.js';
import { cartridgeBeforeRender } from './minigames/islandShooter/cartridge.js';
import { updateRadio }                                    from './minigames/islandShooter/radio.js';
import { updateArena }                                    from './levels/arena.js';
import { updateGlacier }                                  from './levels/glacier.js';
import { updateDungeon }                                  from './levels/dungeon.js';
import { updateStation }                                  from './levels/station.js';
import { updateTestbed }                                  from './levels/testbed.js';
import { updatePlateau }                                  from './levels/plateau.js';
import { animateRunner, isRaceOver, applyRaceAtmosphere } from './minigames/runner/index.js';
import { animateRail, isRailOver, applyRailAtmosphere, renderRail } from './minigames/rail/index.js';
import { animateCave8 }                                  from './levels/cave.js';
import { animate as animateAntenna }   from './levels/levelAntenna.js';
import { exitVeillee, isVeilleeMode }  from './minigames/veillee/index.js';
import { togglePhotoMode, isPhotoMode, toggleAlbum, updatePhoto, afterRenderPhoto, clearAlbum } from './minigames/photo.js';
import { updateCinematics, isCinematicPlaying } from './cinematics/index.js';
import { updateVestiges } from './vestiges.js';
import { queueArrival, updateArrivalAftermath } from './cinematics/arrival.js';
import { animate as animateRestaurant }                  from './levels/levelRestaurant.js';
import { triggerPulse, updateSonar, getHardcorePhase, hasSonar, devCompleteSonar } from './minigames/sonar.js';
import { updateBeat, beatSin }                   from './beat.js';
import { updateScenery } from './levels/forestScenery.js';
import { updateForest } from './levels/forest.js';
import { updateForestLook, finishForestLook } from './levels/forestLook.js';
import { updateBarker } from './rabatteur.js';
import { updateMecanoHint } from './mecano.js';
import { cueManager }                            from './audio/CueManager.js';
import { playHoverClick, playValidateClick, playConfirmClick } from './audio/sfx.js';
import { animateVegetation }                     from './vegetation.js';
import { getData, updateIdle,
         upgrades, resetGame, initUnlockedLevels,
         getSpeedBuff, getSpeedBuffTimer,
         getJumpBuff, getJumpBuffTimer, getGardenFx,
         markLevelVisited, getVisitedLevels,
         getGauge, getGaugeMax, getTransmissionCount, isShopOpen, showFlash,
         startPrologue, setInfiniteData, addDataFlat }  from './idle.js';
import { initShop, closeShop }                       from './shop.js';
import { openTabMenu, closeTabMenu, isTabMenuOpen }  from './tabMenu.js';
import { updateObservatory } from './observatory.js';
import { addMaterial, MATERIALS }                    from './inventory.js';
import { toastMaterials }                           from './materialToast.js';
import { updateGardenFx, applyGardenAtmosphere }   from './gardenFx.js';
import { hasSave, loadSave, applyLoad, save, deleteSave,
         setExplorationMode, isExplorationMode }       from './saveManager.js';
import { MONOLOGUES, GARDEN, TRAVEL } from './dialogues.js';
import { tickWorldClock, resetWorldTime, setWatchActive } from './worldClock.js';
import { startIntroVortex } from './introVortex.js';
import { startTutorial, updateTutorial } from './tutorial.js';
import { isScreenFree } from './screenText.js';
import { updateRain, updateRainAtmosphere, startRain, stopRain, isRaining, setDrizzle, setStorm,
         getRainOverride, clearRainOverride } from './rain.js';
import { isEventActive, getRainEventForLevel, getMusicRainTrack, getMountainWeather, mountainRains } from './calendar.js';
import { audioManager } from './audio/AudioManager.js';
import { getCircuit, isRail } from './minigames/runner/circuits.js';

window._renderer  = renderer;
window._loadLevel = loadLevel;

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
  const el = e.target.closest('button:not(.wm-star)'); // les étoiles jouent leur propre son
  if (el && el !== _lastHoverMenuEl) playHoverClick();
  _lastHoverMenuEl = el;
});
introEl.addEventListener('mouseleave', () => { _lastHoverMenuEl = null; });
introEl.addEventListener('click', e => {
  // Étoiles exclues : _startGame() joue playConfirmClick().
  if (e.target.closest('button:not(.wm-star)')) playValidateClick();
});
const btnContinue    = document.getElementById('btn-continue');
const btnNewGame     = document.getElementById('btn-new-game');
const btnExploration = document.getElementById('btn-exploration');
const btnBack        = document.getElementById('btn-back');
const btnSettings    = document.getElementById('btn-settings');
const btnSettingsBack = document.getElementById('btn-settings-back');
const btnCRT         = document.getElementById('btn-crt');
const btnLite        = document.getElementById('btn-lite');

const _saved = hasSave() ? loadSave() : null;
let _pendingMode = 'continue'; // 'continue' | 'exploration' (nouvelle partie : pas de choix du niveau)

// Choix du monde : la constellation de la carte du voyage (worldMap.js). En « continuer », les mondes
// déjà visités ; en exploration, tous.
const _homeOpen = lv => _pendingMode === 'exploration'
  || lv === LV.FOREST || lv === LV.TESTBED || lv === LV.PLATEAU || (_saved?.visitedLevels ?? _saved?.unlockedLevels ?? [0]).includes(lv);
let _picked = false;
const _homeMap = makeConstellation(document.getElementById('level-select'), {
  reachable: _homeOpen,
  onPick: _pickLevel,
  clock: false,
});

const _levelSky = document.getElementById('level-sky');
let _stopLevelSky = null;
function _setLevelSky(on) {
  _stopLevelSky?.();
  _stopLevelSky = on ? startStarSky(_levelSky.querySelector('canvas')) : null;
  _levelSky.style.opacity = on ? '1' : '0';
}

function _showLevelView() {
  menuView.style.display  = 'none';
  levelView.style.display = 'flex';
  _setLevelSky(true);
  _homeMap.refresh();
  _homeMap.focus(LV.FOREST);
}

function _showMenuView() {
  _setLevelSky(false);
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
  renderer.domElement.style.filter = (_crtMode && currentLevel === LV.CITY)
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
    renderer.setPixelRatio(pixelRatio());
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

// ── MODE LÉGER ────────────────────────────────────────────────────────────────
// Pour les machines modestes (quality.js) : résolution à 1 pixel par point, pas d'ombres,
// moins de particules, public de l'arène réduit (au prochain chargement de l'arène).
function _updateLiteBtn() {
  if (btnLite) btnLite.textContent = isLite() ? 'mode léger · activé' : 'mode léger · désactivé';
}
function _applyLite(on) {
  setLite(on);
  if (!_crtMode) { renderer.setPixelRatio(pixelRatio()); renderer.setSize(innerWidth, innerHeight); }
  renderer.shadowMap.enabled = !on;
  // Les matériaux déjà compilés doivent l'être à nouveau pour prendre ou perdre les ombres.
  scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  _updateLiteBtn();
}
_updateLiteBtn();

function _startGame(levelIndex) {
  playConfirmClick();
  introEl.style.display = 'none';
  if (_stopIntroVortex) { _stopIntroVortex(); _stopIntroVortex = null; }
  setGameStarted();
  clearMusicChoices(); // chaque démarrage depuis le menu principal remet les musiques par défaut
  markLevelVisited(levelIndex);
  loadLevel(levelIndex);
}

function _applyExplorationPreset() {
  upgrades.extraJumps        = 12;
  upgrades.dashCooldownLevel = 12;
  upgrades.glide             = true;
  setInfiniteData(true);
  MATERIALS.forEach(m => addMaterial(m.id, 1000));
  document.getElementById('hud').style.display = 'none';
  initUnlockedLevels([LV.FOREST, LV.OCEAN, LV.MOUNTAINS, LV.SPACE, LV.DESERT, LV.CITY, LV.ISLAND, LV.RUNNER]);  // tous les mondes ouverts en exploration
}

if (_saved && btnContinue) btnContinue.style.display = 'block';

btnContinue?.addEventListener('click', () => {
  _pendingMode = 'continue';
  _showLevelView();
});

// Nouvelle partie : droit à la cinématique d'arrivée, sans passer par le choix du niveau.
btnNewGame?.addEventListener('click', _startNewGame);

btnExploration?.addEventListener('click', () => {
  _pendingMode = 'exploration';
  _showLevelView();
});

btnBack?.addEventListener('click', _showMenuView);
btnSettings?.addEventListener('click', _showSettingsView);
btnSettingsBack?.addEventListener('click', _showMenuView);
btnCRT?.addEventListener('click', () => _applyCRT(!_crtMode));
btnLite?.addEventListener('click', () => _applyLite(!isLite()));

// L'étoile s'allume un instant avant le départ.
function _pickLevel(index) {
  if (_picked || !_homeOpen(index)) return;
  _picked = true;
  _homeMap.stage.querySelector(`.wm-star[data-lv="${index}"]`).classList.add('lit');
  setTimeout(() => {
    _setLevelSky(false);
    if (_pendingMode === 'continue') {
      if (_saved) applyLoad(_saved);
      _startGame(index);
    } else {
      setExplorationMode(true);
      resetGame();
      resetWorldTime();
      initSeenMonologues([]);
      _startGame(index);
      _applyExplorationPreset();
    }
  }, 350);
}

// L'atelier de la sonde d'abord (creator.js), puis l'arrivée en forêt.
function _startNewGame() {
  openCreator({ mode: 'new', onDone: () => {
    deleteSave();
    clearAlbum();
    resetSpores();
    resetGame();
    resetWorldTime();
    initSeenMonologues([]);
    // Avant le chargement : forest.load() voit l'arrivée en file et lui laisse le monologue.
    queueArrival();
    _startGame(LV.FOREST);
    startPrologue();
    startTutorial();
  } });
}

// ── SHOP ──────────────────────────────────────────────────────────────────────
initShop();

window.addEventListener('keydown', e => {
  if (e.code === 'KeyF' && e.metaKey) {
    e.preventDefault();
    if (!document.fullscreenElement) document.documentElement.requestFullscreen();
    else document.exitFullscreen();
  }

  if (e.code === 'Tab') {
    e.preventDefault();
    if (isPhotoMode()) { toggleAlbum(); return; }
    if (islandShooterTab()) return;
    if (isTabMenuOpen())    { closeTabMenu(); return; }
    if (isWorldMapOpen())   { closeWorldMap(); return; }
    if (isShopOpen)         { closeShop(); return; }
    if (isVeilleeMode())    { exitVeillee(); return; } // no-op si aucune partie en cours (cf minigames/veillee/)
    if (gameStarted && currentLevel !== LV.RUNNER && !isLevelLoading() && !isCinematicPlaying()
        && !isAnyMenuOpen() && !document.getElementById('dialogue')?.classList.contains('visible')) openTabMenu();
  }

  // La lettre et non la position : sur un AZERTY, KeyM est la touche « , ».
  if (e.key?.toLowerCase() === 'm' && !e.repeat) { if (isWorldMapOpen()) closeWorldMap(); else if (_canOpenWorldMap()) openWorldMap(); }

  if (e.code === 'KeyP' && !e.repeat && gameStarted && !isExplorationMode() && currentLevel !== LV.RUNNER && !isVeilleeMode() && !isCinematicPlaying() && !isIslandShooterActive()
      && !isShopOpen && !document.getElementById('dialogue')?.classList.contains('visible')) {
    togglePhotoMode();
  }

  if (import.meta.env.DEV && gameStarted && !e.repeat) {
    if (e.code === 'BracketLeft')  prevLevel();
    if (e.code === 'BracketRight') nextLevel();
    // N : nouvelle graine pour ce niveau (affichée en bas à droite, clic pour copier) ;
    // Maj+N : retour à sa defaultSeed. Seulement les niveaux qui en exportent une.
    if (e.code === 'KeyN' && getLevelSeed(currentLevel) !== null && !isLevelLoading()) {
      setLevelSeed(currentLevel, e.shiftKey ? null : Math.floor(Math.random() * 1e6));
      loadLevel(currentLevel);
    }
  }

  // En mode de tir, la touche sonar est la surcharge
  if (e.code === 'KeyQ' && !e.repeat && !isIslandShooterActive()) {
    const p = getPlayer().position;
    triggerPulse(p.x, p.z);
  }

  // Montre accélératrice : maintenue, avance le temps ×5 (worldClock.js) —
  // pas d'action dans le shop, l'overlay masquerait le ciel qu'on veut voir bouger.
  if (e.code === 'KeyT' && upgrades.timeWatch && gameStarted && !isShopOpen && !isIslandShooterActive()) {
    setWatchActive(true);
  }
});

window.addEventListener('keyup', e => {
  if (e.code === 'KeyT') setWatchActive(false);
});

// Perte de focus (changement d'onglet, alt-tab) sans relâcher T : aucun keyup
// n'arrive dans ce cas, la montre resterait activée pour toujours sans ce filet.
window.addEventListener('blur', () => setWatchActive(false));

function _canOpenWorldMap() {
  return gameStarted && canTravelFrom(currentLevel) && !isCinematicPlaying() && !isPhotoMode()
    && !isIslandShooterActive() && !isVeilleeMode() && !isShopOpen && !isAnyMenuOpen()
    && !document.getElementById('dialogue')?.classList.contains('visible');
}

const _fmtI = n => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

// Style « Un seul trait » de la sonde (avatar/trait.js) : sa silhouette, tracée après la scène.
const _traitPass = makeTraitPass();
let prevT         = 0;
let prevDanceMode = false;
let _prevLevel    = -1;
let _gpSelectWas  = false;
const MUSIC_RAIN_EDGE = 20; // s de bruine au début et à la fin du morceau de pluie
let _gaugeAnnounced = false;
let _gaugeFullSince = null; // horloge (s) à laquelle la jauge est passée à 100% — délai avant le hint pour laisser le monologue du node en cours se terminer

// gameStarted : sans ce garde, une session laissée sur le menu d'accueil
// écrasait la save avec l'état vide de démarrage.
function _autoSave() { if (gameStarted && !isExplorationMode()) save(currentLevel); }
setInterval(_autoSave, 30_000);
window.addEventListener('beforeunload', _autoSave);
document.addEventListener('visibilitychange', () => { if (document.hidden) _autoSave(); });

// Coordonnées en bas à droite, en dev seulement (import.meta.env.DEV : retiré du
// build de prod) — pour noter une position (spawnPoint, décor) et son orientation
// (θ = spawnFacing). Clic = copie dans le presse-papiers.
const _devPos = import.meta.env.DEV ? document.createElement('div') : null;
if (_devPos) {
  Object.assign(_devPos.style, { position: 'fixed', right: '6px', bottom: '4px', zIndex: '9999', cursor: 'copy',
    font: '11px monospace', color: 'rgba(255,255,255,.75)', background: 'rgba(0,0,0,.45)', padding: '2px 6px',
    borderRadius: '3px', userSelect: 'none' });
  _devPos.title = 'clic : copier';
  _devPos.addEventListener('click', () => navigator.clipboard?.writeText(_devPos.dataset.copy ?? ''));
  document.body.appendChild(_devPos);
}
// Boutons dev empilés au-dessus des coordonnées. Des div, pas des <button> : un bouton focalisé
// se redéclencherait à chaque Espace/saut.
function _devButton(label, bottom, onClick) {
  const el = document.createElement('div');
  Object.assign(el.style, { position: 'fixed', right: '6px', bottom: `${bottom}px`, zIndex: '9999', cursor: 'pointer',
    font: '11px monospace', color: 'rgba(140,255,210,.9)', background: 'rgba(0,0,0,.45)', padding: '2px 6px',
    borderRadius: '3px', userSelect: 'none' });
  el.textContent = label;
  el.addEventListener('click', onClick);
  document.body.appendChild(el);
  return el;
}
// Ramasse tous les indices sonar de la zone, complétion comprise (masqué hors des niveaux à sonar).
const _devSonar = import.meta.env.DEV ? _devButton('✔ compléter le sonar', 28, devCompleteSonar) : null;
if (_devSonar) _devSonar.style.display = 'none';
// Crédite de la data (la monnaie du shop, pas la jauge de signal : elle est plafonnée à 800 au départ).
if (import.meta.env.DEV) _devButton('+1500 data', 52, () => addDataFlat(1500));
// Remplit l'inventaire pour tester le menu Tab et, plus tard, le mécano (ECONOMIE.md).
if (import.meta.env.DEV) _devButton('+ matériaux', 100, () => MATERIALS.forEach(m => { const n = 1 + Math.floor(Math.random() * 12); addMaterial(m.id, n); toastMaterials({ [m.id]: n }); }));
// Rejouer une cinématique sans nouvelle partie (import dynamique : absent du build de prod).
if (import.meta.env.DEV) _devButton('▶ cinématiques', 76, () => import('./devCinematics.js').then(m => m.toggleDevCinematics()));
let _devPosT = 0;
function _updateDevPos(dt) {
  if (!_devPos || (_devPosT -= dt) > 0) return;
  _devPosT = 0.1;
  _devSonar.style.display = hasSonar() ? '' : 'none';
  const p = getPlayer().position;
  const th = ((getCamTheta() + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; // camTheta s'accumule au fil des tours
  const lv = Object.keys(LV).find(k => LV[k] === currentLevel) ?? currentLevel;
  const seed = getLevelSeed(currentLevel);
  _devPos.textContent = `${lv}  x ${p.x.toFixed(1)}  y ${p.y.toFixed(1)}  z ${p.z.toFixed(1)}  θ ${th.toFixed(2)}${seed !== null ? `  seed ${seed}` : ''}`;
  _devPos.dataset.copy = `${lv} { x: ${p.x.toFixed(1)}, z: ${p.z.toFixed(1)} } θ ${th.toFixed(2)}${seed !== null ? ` seed ${seed}` : ''}`;
}

function loop(t) {
  requestAnimationFrame(loop);
  const dt  = Math.min((t - prevT) / 1000, .05);
  const now = t / 1000;
  prevT = t;

  if (currentLevel !== _prevLevel) { _prevLevel = currentLevel; _updateFilter(); clearRainOverride(); }

  updateIdle(dt);
  updateGardenFx(dt);
  updateObservatory(dt);
  // dt de JEU (normal, ou accéléré pendant un déroulé de la montre) — seul
  // updateDayNight() plus bas doit l'utiliser : tout le reste (idle, joueur,
  // buffs) continue sur le vrai dt, sinon un déroulé de 3s ferait aussi
  // tourner les timers de buffs 100x plus vite.
  const timeDt = tickWorldClock(dt);
  updateMonologue(dt, isScreenFree);
  updateTutorial(dt);
  // Le morceau du spam de sonar passe par-dessus la musique du niveau (qui tourne en sourdine)
  updateBeat(dt, getHardcorePhase() ?? (cueManager.isBeatCalibrated() ? cueManager.getBeatPhase() : null));
  cueManager.update(dt);

  updateGamepadMenuNav(dt);
  if (currentLevel !== LV.RUNNER) { movePlayer(dt); updateProbeLook(dt); }
  updatePhoto(dt);
  updateVestiges(dt, getPlayer().position);
  updateCinematics();
  _updateDevPos(dt);

  // Select (ou le pavé tactile, bouton 17) = la carte du voyage, comme M. L'accueil est dedans.
  const _gp    = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null;
  const gpSel  = !!(_gp?.buttons[8]?.pressed || _gp?.buttons[17]?.pressed);
  if (gpSel && !_gpSelectWas) {
    if (isWorldMapOpen()) closeWorldMap();
    else if (_canOpenWorldMap()) openWorldMap();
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
  // Dérivé de isRaining() plutôt que d'un drapeau local : mountains pilote
  // sa propre pluie permanente dans load()/unload(), donc l'état réel de rain.js
  // peut changer sans passer par ici — un drapeau local se désynchroniserait.
  // gameStarted : sans ce garde, currentLevel vaut 0 (forest) dès le chargement
  // de la page, boucle comprise — une averse active au démarrage se lançait
  // (son inclus) derrière l'écran-titre, avant même que le joueur ait cliqué.
  if (gameStarted) {
    // Musique changée au Dock : la pluie musicale (forêt) cède la place au calendrier
    const customMusic = getMusicChoice(currentLevel) !== null;
    const rainEvent = getRainEventForLevel(currentLevel, customMusic);
    const override  = getRainOverride();
    // Un `shouldRain` explicite pour CHAQUE niveau, jamais un silence qui
    // laisserait l'état précédent coller tel quel : sans ce `else` final, la
    // pluie de la ville continuait de tomber une fois entré dans le
    // restaurant (aucune des deux branches ci-dessus ne le concerne) — et le
    // même trou existait pour n'importe quel niveau atteint en voyage
    // depuis un niveau pluvieux (espace, caverne, antenne, runner...).
    const rainTrack = customMusic ? null : getMusicRainTrack(currentLevel);
    let shouldRain;
    let drizzling = false;
    if (rainTrack) {
      // Pluie portée par la musique (forêt) : bruine en entrée et en sortie de
      // morceau, averse entre les deux. Parapluie forcé à 'on' = vraie averse.
      const onTrack = audioManager.getTrackUrl() === rainTrack;
      const t = audioManager.getCurrentTime(), left = audioManager.getDuration() - t;
      drizzling  = onTrack && !override && (t < MUSIC_RAIN_EDGE || left < MUSIC_RAIN_EDGE);
      shouldRain = override ? override === 'on' : onTrack;
    } else if (rainEvent) {
      // Le parapluie (rainUmbrella) prime sur le calendrier tant qu'il est posé
      // — effacé au changement de niveau (cf plus haut), pas une réécriture
      // permanente de la météo.
      shouldRain = override ? override === 'on' : isEventActive(rainEvent);
      // island (île déserte) a un lagon : sous l'eau, la pluie n'a pas de sens
      // visuel et écrirait sur le même scene.fog que l'effet sous-marin
      // (animateIsland) — couper la pluie plutôt que fusionner les deux.
      if (currentLevel === LV.ISLAND && isUnderwater()) shouldRain = false;
    } else if (currentLevel === LV.RUNNER && getCircuit(window._runnerCircuit ?? 0).rain) {
      shouldRain = true; // circuit de course pluvieux (mountains)
    } else if (currentLevel === LV.MOUNTAINS) {
      // Montagne : pluie permanente tant que la station météo tourne (Pluie infinie), puis le temps
      // choisi au pupitre ; le calendrier n'y touche jamais. Le parapluie inverse, le temps d'une visite.
      shouldRain = override ? override === 'on' : mountainRains();
    } else {
      shouldRain = false; // aucun rapport à la pluie ici — jamais actif
    }
    if (isCinematicPlaying() && currentLevel !== LV.MOUNTAINS) shouldRain = false; // Montagne : sa pluie fait partie du décor
    setDrizzle(drizzling);
    setStorm(currentLevel === LV.MOUNTAINS && !override && getMountainWeather() === 'orage');
    if (shouldRain && !isRaining()) startRain();
    else if (!shouldRain && isRaining()) stopRain();
  }
  updateRain(dt, playerPos);
  updateTravelHint(dt);
  if (currentLevel === LV.OCEAN) { animateFilaments(); animateOceanFloor(now); updateSpores(dt, playerPos); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); }
  updateCreature(dt);
  updateBarker(dt, playerPos);
  updateMecanoHint(dt, playerPos);
  if (currentLevel === LV.SPACE) { updateLevel2(dt, playerPos); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); }
  if (currentLevel === LV.MOUNTAINS) { animateBirds(dt); animateMoutons(dt, now); animateStation(dt, now); }
  if (currentLevel === LV.DESERT) { animateDesert(dt); updateDesertQuest(playerPos); updateSporeRain(dt, playerPos); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); updateDesertWind(dt); }
  if (currentLevel === LV.ISLAND) { updateIslandShooter(dt); updateRadio(dt, playerPos); updateIslandProgram(); }
  if (currentLevel === LV.ARENA) { updateArena(dt); updateIslandShooter(dt); }
  if (currentLevel === LV.GLACIER) { updateGlacier(dt); updateIslandShooter(dt); }
  if (currentLevel === LV.DUNGEON) { updateDungeon(dt); updateIslandShooter(dt); }
  if (currentLevel === LV.STATION) { updateStation(dt); updateIslandShooter(dt); }
  if (currentLevel === LV.TESTBED) { updateTestbed(dt); updateIslandShooter(dt); }
  if (currentLevel === LV.PLATEAU) updatePlateau(dt);
  if (currentLevel === LV.CITY) { animateCity(dt, now); animatePetals(dt, now); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); updateRestaurantDoor(dt, playerPos); }
  updateNPCs(dt, now, playerPos);
  updateNPCProximity();

  if (currentLevel === LV.FOREST) { updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); updateScenery(dt, playerPos); updateForest(dt, playerPos); }
  // Pas pendant le chargement : le décompte se jouait sous l'écran noir, avant la musique.
  if (currentLevel === LV.RUNNER && !isLevelLoading()) {
    if (isRail(window._runnerCircuit ?? 0)) { animateRail(dt); if (isRailOver) loadLevel(getLastMainLevel()); }
    else { animateRunner(dt, now); if (isRaceOver) loadLevel(getLastMainLevel()); }
  }
  if (currentLevel === LV.CAVE) animateCave8(getPlayer(), setVelocityY, dt);
  if (currentLevel === LV.ANTENNA) animateAntenna(dt);
  if (currentLevel === LV.RESTAURANT) animateRestaurant(dt, now);

  if (currentLevel !== LV.CAVE && currentLevel !== LV.ANTENNA && currentLevel !== LV.RESTAURANT && currentLevel !== LV.ARENA && currentLevel !== LV.GLACIER && currentLevel !== LV.DUNGEON && currentLevel !== LV.STATION && currentLevel !== LV.TESTBED && currentLevel !== LV.PLATEAU) {
    updateDayNight(timeDt);
    ambLight.intensity *= 0.65;
  }
  if (currentLevel === LV.FOREST) updateForestLook(dt);
  if (currentLevel === LV.OCEAN) updateOceanLook(dt);
  if (currentLevel === LV.MOUNTAINS) updateMountainsLook(dt);
  if (currentLevel === LV.SPACE) updateSpaceLook(dt);
  if (currentLevel === LV.DESERT) updateDesertLook(dt);
  if (currentLevel === LV.CITY) updateCityLook(dt);
  // animateIsland() (island, île déserte) réécrit aussi scene.fog sans condition
  // (effet sous-marin) — updateRainAtmosphere() doit passer APRÈS pour avoir le
  // dernier mot sur ce niveau quand il pleut, sinon la pluie n'y change jamais rien.
  if (currentLevel === LV.ISLAND) animateIsland(dt);
  if (currentLevel === LV.RUNNER) isRail(window._runnerCircuit ?? 0) ? applyRailAtmosphere() : applyRaceAtmosphere();
  updateRainAtmosphere(dt, playerPos);
  if (currentLevel === LV.FOREST) finishForestLook(dt);
  if (currentLevel === LV.MOUNTAINS) applyMountainMist(dt);
  applyGardenAtmosphere();
  if (currentLevel === LV.ISLAND) finishIsland();
  updateArrivalAftermath(dt); // brume et fumée qui retombent après la cinématique d'arrivée

  clouds.forEach(c => {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > 150) c.position.x = -150;
  });

  document.getElementById('tokens-count').textContent = _fmtI(getData());
  const _g  = getGauge();
  const _gm = getGaugeMax();
  const _tc = getTransmissionCount();
  document.getElementById('gauge-fill-bar').style.width = `${Math.min(100, (_g / _gm) * 100).toFixed(1)}%`;
  const _full = _g >= _gm && _tc < 10 && currentLevel !== LV.ANTENNA;
  document.getElementById('hud').classList.toggle('gauge-full', _full);
  document.getElementById('gauge-label').textContent = _tc >= 10 ? '✓' : _full ? TRAVEL.gaugeFull(!!navigator.getGamepads?.().some(Boolean)) : '';
  if (_g >= _gm) {
    if (_gaugeFullSince === null) _gaugeFullSince = now;
    if (now - _gaugeFullSince >= 3 && currentLevel !== LV.ANTENNA) {
      triggerMonologue(MONOLOGUES.gauge_full, 'gauge_full');
      // À chaque remplissage, une fois par séjour plein : la bulle dit où aller et comment.
      if (!_gaugeAnnounced && STORY_ORDER.includes(currentLevel)) { _gaugeAnnounced = true; announceTransmit(); }
    }
  } else {
    _gaugeFullSince = null;
    _gaugeAnnounced = false;
  }
  const _fmtBuff = s => s >= 3600 ? `${Math.floor(s/3600)}h${Math.floor((s%3600)/60)}m`
                      : s >= 60   ? `${Math.floor(s/60)}m${Math.ceil(s%60)}s`
                      :             `${Math.ceil(s)}s`;
  const sporeBufEl = document.getElementById('spore-buff-display');
  const buffParts  = [];
  const sp = getSpeedBuff(), spt = getSpeedBuffTimer();
  if (sp > 1) buffParts.push(`⚡ ×${sp.toFixed(1)}  ·  ${_fmtBuff(spt)}`);
  if (getJumpBuff()) buffParts.push(`↑↑  ·  ${_fmtBuff(getJumpBuffTimer())}`);
  for (const [id, t] of Object.entries(getGardenFx())) buffParts.push(`${GARDEN.fx[id]}  ·  ${_fmtBuff(t)}`);
  if (buffParts.length) { sporeBufEl.textContent = buffParts.join('   '); sporeBufEl.style.display = ''; }
  else                  { sporeBufEl.style.display = 'none'; }

  updateStreaks(dt);
  animateAvatar(dt, currentLevel === LV.RUNNER);
  if (currentLevel !== LV.RUNNER) applyCamera(dt);
  if (currentLevel === LV.ISLAND || currentLevel === LV.ARENA || currentLevel === LV.GLACIER || currentLevel === LV.DUNGEON || currentLevel === LV.STATION || currentLevel === LV.TESTBED) afterCameraIslandShooter(dt);
  cartridgeBeforeRender();
  if (currentLevel === LV.CITY) renderCityMirror();
  if (!(currentLevel === LV.RUNNER && renderRail())) renderer.render(scene, camera);
  const _trait = getTraitAvatar();
  if (_trait) _traitPass.render(renderer, scene, camera, _trait.hex, _trait.speedN, now);
  if (currentLevel === LV.ISLAND || currentLevel === LV.ARENA || currentLevel === LV.GLACIER || currentLevel === LV.DUNGEON || currentLevel === LV.STATION || currentLevel === LV.TESTBED) afterRenderIslandShooter(renderer);
  afterRenderPhoto();
}

requestAnimationFrame(loop);
