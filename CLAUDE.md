# SOFTBODY — CLAUDE.md

Album-jeu : chaque morceau = un niveau. Techno/trance → circuits de course (runner). Ambient/lofi/house → exploration idle. Objectif 50/50.

---

## Architecture des fichiers

```
2222/
  main.js          — boucle principale, clavier, import de tout
  world.js         — renderer, scene, camera, fog, H(), mat(), rr(), rp(), enableShadows(), occupiedPositions, isFreeSpot(), registerExclusionZone(), BOUND=72
  sky.js           — cycle jour/nuit VISUEL (dayTime, lockDayTime/setDayTime = mise en scène par niveau), CYCLE, sun (DirectionalLight, castShadow=true)
  worldClock.js    — horloge globale (worldTime), jamais figée par lockDayTime, base du futur calendrier déterministe. tickWorldClock() en boucle, restoreWorldTime() avance pendant l'absence (1h réelle = 1 jour de jeu)
  idle.js          — économie data/gauge, upgrades, buyUpgrade(), addData(), shop Tab
  npc.js           — npcs[], openDialogue(), openDialogueRaw(), closeDialogue(), TALK_DIST=4.5u
  dialogues.js     — TOUT le texte narratif du jeu (voir règle ci-dessous)
  objects.js       — makeTree(), makeColorBall(), makeColumn(), makeTemple(), …
  vegetation.js    — scatterGrass(), scatterFerns(), scatterFlowers(), scatterRocks() — font scene.add() en interne
  portals.js       — liens entre niveaux, setPortalsBlocked(), setPortalsVisible()
  levelManager.js  — LEVELS[], load/unload, npcs.length=0 au unload
  levels/
    level1.js      — lobby (forêt, herbe, temples, miroirs) — H() de world.js
    level2.js
    level3.js      — île Madère, moutons fluos, oiseaux — H3() locale
    level4.js      — méduses, océan
    level5.js      — ville, pétales
    level6.js      — piscine
    level7.js      — lobby course, NPC Directeur, décor Mario-kart coloré
  minigames/
    runner/
      index.js     — boucle de course, physique, near-miss, shield, chrono (durée du morceau)
      circuits.js  — catalogue CIRCUITS (par, durée, slug audio) + records. Aucun import THREE
      hud.js       — chrono, vitesse, laps, combo, shield
      shop.js      — overlay shop runner (ouvert via NPC, Tab pour fermer)
      track.js     — Circuit 0 Neon
      track2.js    — Circuit 1 Forêt
      path.js      — path-based terrain
      camera.js    — caméra de course
      obstacles.js
  audio/
    cues/level{n+1}.js  — time cues par track (optionnels, catch silencieux si absent)
```

**Indices LEVELS[] :** 0=level1, 1=level4, 2=level3, 3=level2, 4=level6, 5=level5, 6=level9, 7=runner/index.js, 8=level8, 9=levelAntenna, 10=levelRestaurant. `level7.js` existe encore sur le disque mais n'est plus dans `LEVELS[]`. `AUDIO_SLUG[]` (levelManager.js) doit rester aligné index par index sur ce tableau.

---

## Règles d'ingénierie

**Instancing d'abord.** Tout objet répété (arbres, barrières, herbe, ballons) → `InstancedMesh`. Pas de `makeTree` en boucle pour des dizaines d'instances.

**Pas de sur-abstraction.** Pas de helpers génériques, pas de classes, pas de systèmes pour des cas hypothétiques. Trois lignes similaires sont mieux qu'une abstraction prématurée.

**Pas de commentaires évidents.** Seulement les WHY non-obvieux (contrainte cachée, gotcha, workaround de bug spécifique).

**Pas de récapitulatif en fin de réponse.**

**Aucun texte narratif en dur.** Tout texte qu'un joueur peut lire ou entendre — réplique NPC (`npc.lines`), monologue voix off (`triggerMonologue`), node sonar (`addSonarTextNodes` ou `initSonar({ nodes })`), texte de stèle/capsule (`makeMonolith`/`makeBuriedSphere`), transmission d'antenne, prompt/réponse ARIA — va dans `2222/dialogues.js`, jamais en chaîne inline dans un fichier de niveau/NPC/mini-jeu. Ajouter la chaîne dans l'export approprié (`DIALOGUES`, `MONOLOGUES`, `SONAR_NODES`/`SONAR_FIXED`, `VESTIGES`, `ANTENNA_TRANSMISSIONS`, `ARIA`, `MISC`) et importer/référencer depuis le site d'appel. But : un seul fichier à ouvrir pour tout réécrire. Seule exception : les menus HTML de `director.js` (texte trop entrelacé avec la logique des boutons pour être extrait proprement).

---

## Gotchas techniques

### shadowMap global
`renderer.shadowMap.enabled = true` (PCFShadowMap) est actif en permanence. `sun.castShadow = true` (DirectionalLight dans sky.js) est confirmé. **N'importe quel mesh avec `castShadow = true` participe aux passes d'ombre.**

Conséquence : `makeTree` appelle `enableShadows(g)` → chaque blob/leaf du Group a `castShadow = true` → ~10-14 objets shadow-eligible par arbre. OK pour 150 arbres (level1 ne lag pas). Problématique si combiné avec de nombreux `PointLight`.

### PointLights — coût élevé
Chaque `PointLight` déclenche des calculs Phong sur **tous les fragments** dans son rayon, dans toutes les directions (pas de frustum culling). 5 PointLights dans level7 = lag. Garder ≤ 3 PointLights par niveau.

### scatterGrass / scatterFerns / scatterFlowers / scatterRocks
Font `scene.add()` en interne. Retournent le(s) mesh(es). Stocker et faire `scene.remove()` + `geometry.dispose()` dans `unload()`.

### makeTree — putA() interne
`makeTree` appelle `putA()` qui fait `scene.add(g)` + `occupiedPositions.push()`. Pas besoin de scene.add manuel. `unload()` doit traverser le Group pour disposer (voir `disposeGroup` dans level1/level3).

### InstancedMesh dans swapTrees (level1)
`_treeObjects.forEach(o => scene.remove(o))` fonctionne identiquement avec des InstancedMesh — pas de traversal enfant nécessaire.

### occupiedPositions + isFreeSpot + registerExclusionZone
Tous trois dans world.js. Convention à respecter partout :

- **Tout placement aléatoire** (NPC, décor, portail, spawn) doit appeler `isFreeSpot(x, z, minDist)` avant de placer, et pousser `{ x, z }` dans `occupiedPositions` après.
- `isFreeSpot(x, z, minDist = 4)` vérifie à la fois les `occupiedPositions` (points) ET les `_exclusionZones` (zones circulaires). Le paramètre `minDist` représente la marge souhaitée autour du candidat.
- **Pour réserver une zone circulaire** (ex : champ de spores, arène de mini-jeu) : appeler `registerExclusionZone(x, z, radius)` dans `init/load()`. Ça retourne une fonction de nettoyage à appeler dans `dispose/unload()` :
  ```js
  _unregisterZone = registerExclusionZone(cx, cz, radius);
  // … dans dispose :
  if (_unregisterZone) { _unregisterZone(); _unregisterZone = null; }
  ```
- `occupiedPositions.length = 0` dans `unload()` — les zones d'exclusion sont nettoyées par leur propre callback, pas par ce reset.

### npcs[]
Array global dans npc.js. Vidé dans levelManager : `npcs.length = 0`.

---

## Économie / Upgrades

- `addData(n)` remplit la **jauge** ; `addDataFlat(n)` crédite directement la **data**
- Les courses paient en data (`addDataFlat`), pas en jauge — le plafond de jauge écrêterait le gain
- Gain de course = `perf × combo × BASE_DATA_RATE × 1.5^dataRateLevel × (1 + 0.35 × transmissionCount)`
  où `perf = tours / par du circuit`, plafonnée. Jamais indexé sur la fortune
- Consommables (shieldRun, startBoost) : prix = max(plancher, data × %)
- Pas de bonus passif post-course — supprimé, ainsi que l'upgrade Bonus Lap

## NPC Directeur (level7)

- Position z=-5, face au joueur (z=0) → **pas de `g.rotation.y`**. Local +Z pointe naturellement vers +Z global = vers le joueur.
- Menu : _openMain → circuits / améliorations / records
- "Améliorations" → `closeDialogue(); openRunnerShop()`
- `npc.customOpen` utilisé pour ouvrir le menu principal directement

## Audio

- `AudioManager` : load/play/stop
- `CueManager` : time cues par track
- Cues dans `audio/cues/level{n+1}.js`, importés avec catch silencieux dans levelManager
