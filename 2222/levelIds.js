// Index de chaque niveau dans LEVELS[] (levelManager.js). Les saves stockent ces
// index (unlockedLevels, visitedLevels, dernier niveau…) et plusieurs tables sont
// indexées dessus (voyage, sphère rouge, circuits, jukebox) : ne jamais les
// renuméroter sans migration (cf VERSION dans saveManager.js).
// Module sans import pour pouvoir être importé de partout sans cycle.
export const LV = {
  FOREST:     0,  // levels/forest.js — lobby
  OCEAN:      1,  // levels/ocean.js — méduses, ville engloutie
  MOUNTAINS:  2,  // levels/mountains.js
  SPACE:      3,  // levels/space.js
  DESERT:     4,  // levels/desert.js
  CITY:       5,  // levels/city.js
  ISLAND:     6,  // levels/island.js — île déserte
  RUNNER:     7,  // minigames/runner/index.js
  CAVE:       8,  // levels/cave.js — caverne d'Ali Baba
  ANTENNA:    9,  // levels/levelAntenna.js
  RESTAURANT: 10, // levels/levelRestaurant.js
  ARENA:      11, // levels/arena.js — arène du mode de tir (mission 4), accès par la soucoupe
  GLACIER:    12, // levels/glacier.js — montagne enneigée du mode de tir (mission 5), accès par le voyage dans le temps
  DUNGEON:    13, // levels/dungeon.js — donjon vu de haut du mode de tir (mission 2), accès par la cartouche
  STATION:    14, // levels/station.js — intérieur de la station météo de la montagne (mission 7), accès par la porte de la tour
  TESTBED:    15, // levels/testbed.js — banc d'essai du mode de tir (mission 8), planète de la constellation en dev
  PLATEAU:    16, // levels/plateau.js — le plateau télé, satellite : on y lance les programmes du mode de tir
};

// Ordre de l'histoire — distinct des index ci-dessus, qui ne bougent jamais (saves,
// tables). Le fil de la carte du voyage (worldMap.js) et le déblocage du niveau
// suivant suivent cet ordre : réordonner l'histoire = changer cette ligne seulement.
export const STORY_ORDER = [LV.FOREST, LV.OCEAN, LV.MOUNTAINS, LV.SPACE, LV.ISLAND, LV.DESERT, LV.CITY];
export const storyNext = lv => STORY_ORDER[STORY_ORDER.indexOf(lv) + 1];
export const storyPrev = lv => STORY_ORDER[STORY_ORDER.indexOf(lv) - 1];
