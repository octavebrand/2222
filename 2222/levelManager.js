import { scene, H, setWireframe, setCurrentAtmosphere } from './world.js';
import { npcs, setLevelCallbacks } from './npc.js';
import { upgrades } from './idle.js';
import { getPlayer } from './player.js';
import { setActiveLevel, setPortalsVisible } from './portals.js';
import { setFactoriesLevel } from './factories.js';
import { save, isExplorationMode } from './saveManager.js';
import { audioManager } from './audio/AudioManager.js';
import { cueManager }   from './audio/CueManager.js';
import * as level1  from './levels/level1.js';
import * as level2  from './levels/level2.js';
import * as level3  from './levels/level3.js';
import * as level4  from './levels/level4.js';
import * as level5  from './levels/level5.js';
import * as level6  from './levels/level6.js';
import * as level7  from './levels/level7.js';
import * as level8        from './levels/level8.js';
import * as levelAntenna  from './levels/levelAntenna.js';
import * as runner        from './minigames/runner/index.js';

export let activeHeightFn = H;
function setHeightFn(fn) { activeHeightFn = fn ?? H; }

// level2↔level4 inversés (index 1=méduses, 3=espace) ; level5↔level6 inversés (index 4=piscine, 5=ville)
// index 9 = antenne (hub narratif)
const LEVELS = [level1, level4, level3, level2, level6, level5, level7, runner, level8, levelAntenna];

setLevelCallbacks(
  () => loadLevel((currentLevel + 1) % LEVELS.length),
  () => loadLevel((currentLevel - 1 + LEVELS.length) % LEVELS.length)
);

export let currentLevel = 0;
let currentModule       = null;
let _loading            = false;
let _lastMainLevel      = 0;  // dernier niveau principal (0-5) visité — pour le portail runner lobby
export function getLastMainLevel() { return _lastMainLevel; }

const fadeEl = document.getElementById('fade-overlay');

function fadeIn()  { fadeEl.style.opacity = '1'; }
function fadeOut() { fadeEl.style.opacity = '0'; }
function wait(ms)  { return new Promise(r => setTimeout(r, ms)); }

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
    }

    currentLevel  = index;
    currentModule = LEVELS[index];

    setHeightFn(currentModule.heightFn);
    currentModule.load(scene);
    applyAtmosphere(currentModule.atmosphere);
    if (upgrades.wireframe === 2) setWireframe(true);
    setPortalsVisible(index !== 7 && index !== 8 && index !== 9);
    setActiveLevel(currentLevel, _lastMainLevel);
    setFactoriesLevel(index);

    const player = getPlayer();
    player.position.set(0, activeHeightFn(0, 0), 0);

    // Audio — slug par level, indépendant de l'index (ajouter/réordonner les levels sans casser les noms)
    // null = pas de musique pour ce level
    const AUDIO_SLUG = [
      'level1',        // 0 — level1  forêt/lobby
      'level4',        // 1 — level4  méduses (swap)
      'level3',        // 2 — level3  Madère
      'level2',        // 3 — level2  espace (swap)
      'level6',        // 4 — level6  piscine (swap)
      'level5',        // 5 — level5  ville (swap)
      'level7',        // 6 — level7  lobby circuit
      window._runnerCircuit === 0 ? 'neon-circuit' : 'forest-circuit',  // 7 — runner
      null,            // 8 — level8  caverne d'Ali Baba
      null,            // 9 — antenne (pas de musique)
    ];
    audioManager.stop();
    const slug = AUDIO_SLUG[index];
    if (slug) {
      try {
        const { track } = await import(/* @vite-ignore */ `./audio/cues/${slug}.js`);
        cueManager.loadTrack(track);
        await audioManager.load(track.file);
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
