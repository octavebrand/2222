import { scene, H, BOUND, setWireframe, setCurrentAtmosphere, clearStairColliders } from './world.js';
import { npcs, setLevelCallbacks } from './npc.js';
import { upgrades } from './idle.js';
import { getPlayer, snapCamera } from './player.js';
import { setActiveLevel, setPortalsVisible } from './portals.js';
import { save, isExplorationMode } from './saveManager.js';
import { audioManager } from './audio/AudioManager.js';
import { getCircuit } from './minigames/runner/circuits.js';
import { cueManager }   from './audio/CueManager.js';
import * as level1  from './levels/level1.js';
import * as level2  from './levels/level2.js';
import * as level3  from './levels/level3.js';
import * as level4  from './levels/level4.js';
import * as level5  from './levels/level5.js';
import * as level6  from './levels/level6.js';
import * as level8         from './levels/level8.js';
import * as level9         from './levels/level9.js';
import * as levelAntenna   from './levels/levelAntenna.js';
import * as levelRestaurant from './levels/levelRestaurant.js';
import * as runner        from './minigames/runner/index.js';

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

// level2↔level4 inversés (index 1=méduses, 3=espace) ; level5↔level6 inversés (index 4=piscine, 5=ville)
// index 6 = level9 (île déserte) ; index 9 = antenne (hub narratif)
// index 10 = restaurant des droids (accès via porte dans level5) — pas de
// portail dans la chaîne principale (cf portals.js). Le "minijeu" vue de haut
// n'est pas un niveau à part : l'Hôte du restaurant recharge juste level5
// (index 5) avec la caméra basculée en mode GTA (cf level5.js/enterGtaView).
const LEVELS = [level1, level4, level3, level2, level6, level5, level9, runner, level8, levelAntenna, levelRestaurant];

setLevelCallbacks(
  () => loadLevel((currentLevel + 1) % LEVELS.length),
  () => loadLevel((currentLevel - 1 + LEVELS.length) % LEVELS.length)
);

// Audio — slug par level, indépendant de l'index (ajouter/réordonner les levels sans casser les noms)
// null = pas de musique pour ce level. Exporté : le jukebox de chaque level s'en
// sert pour retrouver la piste "par défaut" sans dupliquer la table.
export function getAudioSlug(index) {
  const AUDIO_SLUG = [
    'level1',        // 0 — level1  forêt/lobby
    'level4',        // 1 — level4  méduses (swap)
    'level3',        // 2 — level3  Madère
    'level2',        // 3 — level2  espace (swap)
    'level6',        // 4 — level6  piscine (swap)
    'level5',        // 5 — level5  ville (swap)
    'level9',        // 6 — level9  île déserte
    getCircuit(window._runnerCircuit ?? 0).audio,  // 7 — runner
    null,            // 8 — level8  caverne d'Ali Baba
    'levelAntenna',  // 9 — antenne
    null,            // 10 — restaurant des droids (pas de musique pour l'instant)
  ];
  return AUDIO_SLUG[index];
}

export let currentLevel = 0;
let currentModule       = null;
let _loading            = false;
let _lastMainLevel      = 0;  // dernier niveau principal (0-5) visité — pour le portail runner lobby
export function getLastMainLevel() { return _lastMainLevel; }

const fadeEl = document.getElementById('fade-overlay');

function fadeIn()  { fadeEl.style.opacity = '1'; }
function fadeOut() { fadeEl.style.opacity = '0'; }
function wait(ms)  { return new Promise(r => setTimeout(r, ms)); }

// Les pistes font plus de 10 Mo : large, pour ne jamais couper une musique qui
// charge normalement. Ne sert qu'à débloquer un chargement réellement figé.
const AUDIO_LOAD_TIMEOUT = 20_000;

function applyAtmosphere(atm) {
  setCurrentAtmosphere(atm);
  scene.fog.color.setHex(atm.fogColor);
  scene.fog.near = atm.fogNear;
  scene.fog.far  = atm.fogFar;
}

export async function loadLevel(index) {
  if (_loading) return;
  _loading = true;
  try {
    audioManager.fadeOut(0.65);
    fadeIn();
    await wait(650);

    if (currentModule) {
      if (currentLevel <= 6) _lastMainLevel = currentLevel;
      currentModule.unload(scene);
      npcs.length = 0;
      clearStairColliders();
    }

    currentLevel  = index;
    currentModule = LEVELS[index];

    setHeightFn(currentModule.heightFn);
    activeBoundCX    = currentModule.boundCenter?.x ?? 0;
    activeBoundCZ    = currentModule.boundCenter?.z ?? 0;
    activeBoundR     = currentModule.bound ?? BOUND;
    activeBoundShape = currentModule.boundShape ?? 'square';
    currentModule.load(scene);
    applyAtmosphere(currentModule.atmosphere);
    if (upgrades.wireframe === 2) setWireframe(true);
    setPortalsVisible(index !== 7 && index !== 8 && index !== 9 && index !== 10);
    setActiveLevel(currentLevel, _lastMainLevel);

    const player = getPlayer();
    player.position.set(0, activeHeightFn(0, 0), 0);
    snapCamera(currentModule.spawnFacing ?? 0);

    audioManager.stop();
    const slug = getAudioSlug(index);
    if (slug) {
      try {
        const { track } = await import(/* @vite-ignore */ `./audio/cues/${slug}.js`);
        cueManager.loadTrack(track);
        // Plafond de patience : load() avale ses propres erreurs, mais une
        // promesse qui ne se résout jamais (fetch suspendu, decode bloqué)
        // laisserait _loading à true et figerait le jeu dans ce niveau.
        await Promise.race([audioManager.load(track.file), wait(AUDIO_LOAD_TIMEOUT)]);
        audioManager.play();
      } catch (e) {
        // Fichier audio ou cues manquants — le jeu continue sans son
      }
    }

    if (!isExplorationMode()) save(currentLevel);
    fadeOut();
  } finally {
    _loading = false;
  }
}

export function nextLevel() { loadLevel((currentLevel + 1) % LEVELS.length); }
export function prevLevel() { loadLevel((currentLevel - 1 + LEVELS.length) % LEVELS.length); }
export function getSwapTrees() { return currentModule ? currentModule.swapTrees : () => {}; }
export function startAudio() { audioManager.play(); }
