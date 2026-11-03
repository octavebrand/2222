// Walkman (ECONOMIE.md, phase 8) : fabriqué par le mécano, il s'utilise dans l'onglet Walkman du
// menu Tab. Tout morceau débloqué au Dock (jukebox.js) s'écoute dans n'importe quel niveau de
// l'histoire : la musique d'un lieu visité, celle d'un circuit terminé, les inédits découverts.
// Le choix vit dans levelManager (getWalkman), relu à chaque chargement de niveau.
import { currentLevel, getAudioSlug, getMusicChoice, getWalkman, setWalkman, walkmanPlaysHere } from './levelManager.js';
import { getVisitedLevels, getDiscoveredInedits } from './idle.js';
import { playSlug, INEDITS } from './jukebox.js';
import { LEVEL_CIRCUIT } from './director.js';
import { getCircuit, hasRecord } from './minigames/runner/circuits.js';
import { STORY_ORDER } from './levelIds.js';
import { WALKMAN as W, MISC } from './dialogues.js';

// { slug, name } ; name null = pas encore débloqué (ligne « ??? »).
export function walkmanTracks() {
  const visited = new Set(getVisitedLevels()), found = getDiscoveredInedits();
  const places = STORY_ORDER.map(lv => ({ slug: getAudioSlug(lv), name: visited.has(lv) ? W.places[getAudioSlug(lv)] : null }));
  const clubs = STORY_ORDER.filter(lv => LEVEL_CIRCUIT[lv] >= 0).map(lv => {
    const c = getCircuit(LEVEL_CIRCUIT[lv]);
    return { slug: c.audio, name: hasRecord(c.id) ? c.name : null };
  });
  const inedits = [...new Set([...Object.values(INEDITS).flat(), ...found])]
    .map(slug => ({ slug, name: found.includes(slug) ? MISC.inedits[slug] ?? slug : null }));
  return [...places, ...clubs, ...inedits];
}

export const walkmanHere = () => walkmanPlaysHere(currentLevel);

// slug null = arrêter : le lieu reprend sa musique (celle du Dock s'il y en a une).
export async function playWalkman(slug) {
  setWalkman(slug);
  if (!walkmanHere()) return;
  const back = getMusicChoice(currentLevel)?.slug ?? getAudioSlug(currentLevel);
  if (await playSlug(slug ?? back)) return;
  if (getWalkman() === slug) setWalkman(null);
  playSlug(back);
}
