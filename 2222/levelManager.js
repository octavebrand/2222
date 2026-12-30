import { scene, H, BOUND, setWireframe, setCurrentAtmosphere, clearStairColliders, seedRandom, setSpawnClear } from './world.js';
import { placeCreature, disposeCreature } from './mignon.js';
import { npcs, setLevelCallbacks, closeDialogue } from './npc.js';
import { clearColliders } from './collision.js';
import { upgrades } from './idle.js';
import { getPlayer, snapCamera, gameStarted } from './player.js';
import { setTravelBlocked } from './worldMap.js';
import { save } from './saveManager.js';
import { skipCinematic } from './cinematics/index.js';
import { audioManager } from './audio/AudioManager.js';
import { getCircuit, isRail } from './minigames/runner/circuits.js';
import { cueManager }   from './audio/CueManager.js';
import { LV, STORY_ORDER } from './levelIds.js';
import * as forest  from './levels/forest.js';
import * as ocean   from './levels/ocean.js';
import * as mountains from './levels/mountains.js';
import * as space   from './levels/space.js';
import * as desert  from './levels/desert.js';
import * as city    from './levels/city.js';
import * as island  from './levels/island.js';
import * as cave           from './levels/cave.js';
import * as levelAntenna   from './levels/levelAntenna.js';
import * as levelRestaurant from './levels/levelRestaurant.js';
import * as arena           from './levels/arena.js';
import * as testbed         from './levels/testbed.js';
import * as glacier         from './levels/glacier.js';
import * as dungeon         from './levels/dungeon.js';
import * as station         from './levels/station.js';
import * as plateau         from './levels/plateau.js';

// Glob plutôt qu'un import() à chemin variable : Vite n'embarque pas un import
// marqué @vite-ignore, les cues manquaient donc en prod (404 → HTML → plus de musique).
// Slug absent du glob → TypeError, avalée par les catch des sites d'appel.
export const CUE_MODULES = import.meta.glob('./audio/cues/*.js');
import * as runner        from './minigames/runner/index.js';
import * as rail          from './minigames/rail/index.js';
import { exitPhotoMode } from './minigames/photo.js';
import { beginLoadingScreen, endLoadingScreen } from './loadingScreen.js';

export let activeHeightFn = H;
function setHeightFn(fn) { activeHeightFn = fn ?? H; }

// Zone de déplacement du joueur, centrée sur boundCenter, de rayon/demi-côté `bound`.
// Par défaut : la grande carte partagée, carrée (BOUND). Un niveau peut exporter `bound`
// et `boundCenter` (ex. levelAntenna) pour restreindre le joueur à une zone décalée,
// et `boundShape: 'circle'` si sa géométrie visuelle est ronde plutôt que carrée
// (sinon le joueur peut marcher jusque dans les coins, hors du sol visible).
export let activeBoundCX    = 0;
export let activeBoundCZ    = 0;
export let activeBoundR     = BOUND;
export let activeBoundShape = 'square';

// Ordre = index de LV (levelIds.js) — les deux doivent rester alignés.
// Restaurant des droids : accès via porte dans city.js, hors du voyage (worldMap.js). Le "minijeu" vue de haut n'est pas un niveau
// à part : l'Hôte du restaurant recharge juste city.js avec la caméra basculée
// en mode GTA (cf city.js/enterGtaView).
const LEVELS = [forest, ocean, mountains, space, desert, city, island, runner, cave, levelAntenna, levelRestaurant, arena, glacier, dungeon, station, testbed, plateau];

setLevelCallbacks(
  () => loadLevel((currentLevel + 1) % LEVELS.length),
  () => loadLevel((currentLevel - 1 + LEVELS.length) % LEVELS.length)
);

// Audio — slug par level = nom du mp3 (public/audio/) et du fichier de cues
// (audio/cues/). null = pas de musique pour ce level. Exporté : le jukebox de
// chaque level s'en sert pour retrouver la piste "par défaut" sans dupliquer la table.
export function getAudioSlug(index) {
  const AUDIO_SLUG = [
    'forest',        // FOREST
    'ocean',         // OCEAN
    'mountains',     // MOUNTAINS
    'space',         // SPACE
    'desert',        // DESERT
    'city',          // CITY
    'island',        // ISLAND
    getCircuit(window._runnerCircuit ?? 0).audio,  // RUNNER
    null,            // CAVE
    'antenna',       // ANTENNA
    null,            // RESTAURANT (pas de musique pour l'instant)
    null,            // ARENA (le mode de tir lance sa propre musique)
    null,            // GLACIER (idem)
    null,            // DUNGEON (idem)
    null,            // STATION (idem)
    null,            // TESTBED (idem)
    null,            // PLATEAU (pas encore de morceau)
  ];
  return AUDIO_SLUG[index];
}

// Musique choisie au Dock (jukebox.js), par level : { mode: 'club' | slug d'inédit,
// slug }. Pour la session seulement — chaque démarrage depuis le menu principal
// (main.js/_startGame) remet toutes les musiques par défaut. Pas dans la save.
let _musicChoice = {};
export function getMusicChoice(index)          { return _musicChoice[index] ?? null; }
export function setMusicChoice(index, choice)  { if (choice) _musicChoice[index] = choice; else delete _musicChoice[index]; }
export function clearMusicChoices()            { _musicChoice = {}; _walkman = null; }

// Walkman (walkman.js, menu Tab) : un morceau qui remplace la musique des niveaux de
// l'histoire, Dock compris, jusqu'à ce qu'on l'arrête. Pour la session, comme le Dock.
let _walkman = null;
export const walkmanPlaysHere = index => STORY_ORDER.includes(index);
export function getWalkman()      { return _walkman; }
export function setWalkman(slug)  { _walkman = slug; }

// Musique d'un level : celle du Walkman, sinon celle choisie au Dock, sinon la sienne.
// Les cues chargés restent ceux du level (le Dock ne touche pas à cueManager).
// Piste choisie introuvable → choix oublié, retour à la musique par défaut.
export async function playLevelMusic(index) {
  const slug = getAudioSlug(index);
  if (!slug) return;
  try {
    const { track } = await CUE_MODULES[`./audio/cues/${slug}.js`]();
    cueManager.loadTrack(track);
    let music = track;
    const walk = _walkman && walkmanPlaysHere(index);
    const forget = () => { if (walk) _walkman = null; else delete _musicChoice[index]; };
    const choice = walk ? { slug: _walkman } : _musicChoice[index];
    if (choice) {
      try { music = (await CUE_MODULES[`./audio/cues/${choice.slug}.js`]()).track; }
      catch (e) { forget(); }
    }
    // Plafond de patience : load() avale ses propres erreurs, mais une
    // promesse qui ne se résout jamais (fetch suspendu, decode bloqué)
    // laisserait _loading à true et figerait le jeu dans ce niveau.
    let ok = await Promise.race([audioManager.load(music.playlist ?? music.file), wait(AUDIO_LOAD_TIMEOUT)]);
    if (!ok && music !== track) {
      forget();
      music = track;
      await Promise.race([audioManager.load(track.playlist ?? track.file), wait(AUDIO_LOAD_TIMEOUT)]);
    }
    audioManager.setVolume(music.volume ?? 1);
    audioManager.play();
  } catch (e) {
    // Fichier audio ou cues manquants — le jeu continue sans son
  }
}

export let currentLevel = 0;
let currentModule       = null;
let _loading            = false;
let _lastMainLevel      = LV.FOREST;  // dernier niveau de l'histoire visité — retour de la course
export function getLastMainLevel() { return _lastMainLevel; }
export function isLevelLoading()   { return _loading; }

const fadeEl = document.getElementById('fade-overlay');

function fadeIn()  { fadeEl.style.opacity = '1'; }
function fadeOut() { fadeEl.style.opacity = '0'; }
function wait(ms)  { return new Promise(r => setTimeout(r, ms)); }

// Les pistes font plus de 10 Mo : large, pour ne jamais couper une musique qui
// charge normalement. Ne sert qu'à débloquer un chargement réellement figé.
const AUDIO_LOAD_TIMEOUT = 20_000;

// Graines des niveaux (world.js seedRandom) : un niveau qui exporte defaultSeed est
// généré à l'identique à chaque chargement. Le joueur peut en tirer une autre
// (sauvegardée), et revenir à celle par défaut. Les autres niveaux restent au hasard.
let _levelSeeds = {};
export function getLevelSeed(index)       { return _levelSeeds[index] ?? LEVELS[index].defaultSeed ?? null; }
export function getDefaultLevelSeed(index) { return LEVELS[index].defaultSeed ?? null; }
export function getLevelTour(index)       { return LEVELS[index]?.tour ?? null; } // visite guidée (cinematics/tour.js)
export function setLevelSeed(index, seed) { if (seed === null) delete _levelSeeds[index]; else _levelSeeds[index] = seed; }
export function getLevelSeeds()           { return { ..._levelSeeds }; }
export function restoreLevelSeeds(s)      { _levelSeeds = { ...(s ?? {}) }; }

function applyAtmosphere(atm) {
  setCurrentAtmosphere(atm);
  scene.fog.color.setHex(atm.fogColor);
  scene.fog.near = atm.fogNear;
  scene.fog.far  = atm.fogFar;
}

export async function loadLevel(index) {
  if (_loading) return;
  _loading = true;
  // Avant le fondu : la fermeture auto d'un dialogue (Sphère rouge → race.start)
  // ou la fin d'une cinématique agiraient sinon sur le niveau suivant.
  closeDialogue();
  skipCinematic();
  try {
    audioManager.fadeOut(0.65);
    fadeIn();
    await wait(650);
    beginLoadingScreen();

    exitPhotoMode(); // vue FPS forcée : le runner et les autres caméras ne doivent pas en hériter
    if (currentModule) {
      if (STORY_ORDER.includes(currentLevel)) _lastMainLevel = currentLevel;
      disposeCreature();
      currentModule.unload(scene);
      npcs.length = 0;
      clearStairColliders();
      clearColliders();
    }
    setTravelBlocked(false); // un mini-jeu quitté sans sa propre fin (course, pacte…) laisserait le voyage bloqué

    currentLevel  = index;
    // Un circuit en mode 'rail' passe par le rail shooter, les autres restent sur le runner.
    currentModule = index === LV.RUNNER && isRail(window._runnerCircuit ?? 0) ? rail : LEVELS[index];

    setHeightFn(currentModule.heightFn);
    activeBoundCX    = currentModule.boundCenter?.x ?? 0;
    activeBoundCZ    = currentModule.boundCenter?.z ?? 0;
    activeBoundR     = currentModule.bound ?? BOUND;
    activeBoundShape = currentModule.boundShape ?? 'square';
    const sp = currentModule.spawnPoint ?? { x: 0, z: 0 };
    setSpawnClear(sp.x, sp.z, currentModule.spawnClearRadius ?? 0);
    seedRandom(getLevelSeed(index));
    try {
      currentModule.load(scene);
      placeCreature(index, activeHeightFn, sp, currentModule.creatureMinY);
    } finally { seedRandom(null); }
    applyAtmosphere(currentModule.atmosphere);
    if (upgrades.wireframe === 2) setWireframe(true);

    const player = getPlayer();
    // `arrival()` : entrée exceptionnelle (retour du restaurant en ville). À part de `sp`, qui place aussi la créature.
    const at = currentModule.arrival?.() ?? { x: sp.x, z: sp.z, yaw: currentModule.spawnFacing ?? 0 };
    player.position.set(at.x, activeHeightFn(at.x, at.z), at.z);
    snapCamera(at.yaw);

    audioManager.stop();
    await playLevelMusic(index);

    if (gameStarted) save(currentLevel);
  } catch (e) {
    console.error(e); // niveau dégradé plutôt qu'écran noir définitif
  } finally {
    await endLoadingScreen();
    fadeOut();
    _loading = false;
  }
}

export function nextLevel() { loadLevel((currentLevel + 1) % LEVELS.length); }
export function prevLevel() { loadLevel((currentLevel - 1 + LEVELS.length) % LEVELS.length); }
export function getSwapTrees() { return currentModule ? currentModule.swapTrees : () => {}; }
export function startAudio() { audioManager.play(); }
