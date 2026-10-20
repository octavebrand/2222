# SOFTBODY — CLAUDE.md

Album-jeu : chaque morceau = un niveau. Techno/trance → circuits de course (runner). Ambient/lofi/house → exploration idle. Objectif 50/50.

---

## Architecture des fichiers

```
2222/
  main.js          — boucle principale, clavier, import de tout
  quality.js       — mode léger (paramètres) : résolution à 1 px/point, pas d'ombres, moins de particules, public de l'arène réduit ; localStorage
  world.js         — renderer, scene, camera, fog, H(), mat(), rr(), rp(), enableShadows(), occupiedPositions, isFreeSpot(), registerExclusionZone(), BOUND=72
  sky.js           — cycle jour/nuit VISUEL (dayTime, lockDayTime/setDayTime = mise en scène par niveau), CYCLE, sun (DirectionalLight, castShadow=true)
  worldClock.js    — horloge globale (worldTime), jamais figée par lockDayTime, base du futur calendrier déterministe. tickWorldClock() en boucle, restoreWorldTime() avance pendant l'absence (1h réelle = 1 jour de jeu)
  snow.js          — neige qui tombe autour du joueur (glacier), sur le modèle de rain.js : startSnow/setSnow (densité, vent, chute)/updateSnow/stopSnow
  idle.js          — économie data/gauge, upgrades, buyUpgrade(), addData(), shop Tab
  npc.js           — npcs[], openDialogue(), openDialogueRaw(), closeDialogue(), TALK_DIST=4.5u
  jukebox.js       — dock de chaque niveau (borne) : onglets Musique / Paysage (graine du niveau) + la boutique (shop.js, même panneau #shop)
  raceLobby.js     — lobby des courses (ouvert par le Directeur) : tuiles de circuits, tracé animé, portrait 3D, records
  vicieux.js       — fantôme du Vicieux (ex-prêtre), visible seulement en mode photo : apparitions furtives (mountains), traque en 3 clichés qui libère les créatures (space)
  worldHint.js     — bulle de texte ancrée sur un point du monde (tuto, « Touche P… », cinématiques)
  cinematics/      — socle des cinématiques (index.js : file, caméra pilotée, Échap, une seule fois) + scripts : portalGuide, arrival, monolithFlashback, sphereIntercept
  dialogues.js     — point d'entrée des textes : assemble dialogues/ sous les noms importés partout (DIALOGUES, MONOLOGUES…)
  dialogues/       — TOUT le texte narratif, un fichier par niveau (forest, ocean, island, mountains, space, desert, city) + antenna.js + common.js (voir règle ci-dessous)
  objects.js       — makeTree(), makeColorBall(), makeColumn(), makeTemple(), …
  vegetation.js    — scatterGrass(), scatterFerns(), scatterFlowers(), scatterRocks() — font scene.add() en interne
  portals.js       — liens entre niveaux, setPortalsBlocked(), setPortalsVisible()
  levelManager.js  — LEVELS[], load/unload, npcs.length=0 au unload
  levels/
    forest.js      — lobby (forêt, herbe, temples, miroirs) — H() de world.js
    ocean.js       — méduses, océan
    mountains.js      — île Madère, moutons fluos, oiseaux — H3() locale
    space.js       — espace
    desert.js      — désert
    city.js        — ville, pétales
    island.js      — île déserte, 3e dans l'histoire : mode de tir (radio), découverte de l'appareil photo + relevé en 4 clichés (îlot au large, raie, plante du cratère)
    cave.js        — caverne d'Ali Baba
    arena.js       — arène du mode de tir (mission 3) : jeu télévisé, public de droïdes instancié, portes ; on y arrive enlevé par une soucoupe
    glacier.js     — montagne enneigée du mode de tir (mission 4, ère glaciaire) : neige profonde hors des sentiers, lac gelé qui se fend, blizzard par vague ; on y arrive par un voyage dans le temps
    levelAntenna.js / levelRestaurant.js
    level7.js      — ancien lobby course, hors LEVELS[] (code mort)
  minigames/
    opticModule.js — cinématique d'éveil du module optique de la sonde (island, première venue) → mode photo
    photo.js       — mode photo (touche P, vue FPS, Tab = album) + zones photo par niveau (initPhotoZone) : Relevé de mountains (clichés demandés à la place du sonar, planche de fin), sujets propres au niveau (update/onShot). Partout une fois l'appareil trouvé sur island
    dance.js       — Danseur de la forêt : danse en rythme (saut/dash, timeline en bas d'écran + picto sur le joueur), partition générée depuis bpmBeats/danceLevels (forest-dance-1/-2), paie en addDataFlat
    runner/
      index.js     — boucle de course, physique, near-miss, shield, chrono (durée du morceau)
      circuits.js  — catalogue CIRCUITS (par, durée, slug audio) + records. Aucun import THREE
      hud.js       — chrono, vitesse, laps, combo, shield
      shop.js      — overlay shop runner (ouvert via NPC, Tab pour fermer)
      track.js     — Circuit 0 Neon
      track2.js    — Circuit 1 Forêt
      track7.js    — Circuit 5 Espace (mode 'shoot', façon Rez) : décor filaire, route en shader
      track8.js    — Circuit 6 Lagon (island) : plages de cocotiers, ponton, tunnel de verre sous le lagon (fog sous-marin via applyRaceAtmosphere, après updateDayNight)
      path.js      — path-based terrain
      camera.js    — caméra de course
      obstacles.js
    sortie.js      — sortie du restaurant (city en vue de dessus) : créatures façon Isaac abattues au rail shooter, réticule à la souris, 3 cœurs
    islandShooter/ — mode de tir de l'île (FPS, déplacement libre, clin d'œil Far Cry) : 5 missions (missions.js) choisies au lobby de la radio, couches façon Rez qui font entrer les stems, ennemis au sol (index.js), drones et tératornis (air.js), mer (sea.js), boss (bosses.js), cinématiques de départ (abduction.js, timeTravel.js)
    railshooter/   — rail shooter commun (verrouillage, salves sur le beat) : réutilisable hors du runner
      combat.js    — la règle : salves, points × salve × chaîne, surcharge, bouclier ; l'hôte fournit caméra/origine/cibles/réticule
      lockon.js    — réticule (position fournie par l'hôte), verrous, marqueurs, textes flottants (DOM)
      shots.js     — missiles, tirs ennemis, éclats ; cibles génériques { kind, pos, alive, hull?, onHit?, onKill? }
      drones.js    — vagues de drones le long d'un tracé (circuits)
  audio/
    cues/{slug}.js      — time cues par track (optionnels, catch silencieux si absent)
```

**Ordre de l'histoire :** `STORY_ORDER` (levelIds.js) — forêt, océan, island, mountains, space, désert, ville — distinct des index. Portails et `unlockLevel(storyNext(LV.X))` le suivent ; ne jamais coder « niveau suivant = index + 1 ».

**Indices LEVELS[] :** toujours passer par les constantes `LV` de `2222/levelIds.js` (`LV.FOREST`, `LV.OCEAN`…), jamais un index numérique en dur. Ordre : FOREST, OCEAN, MOUNTAINS, SPACE, DESERT, CITY, ISLAND, RUNNER, CAVE, ANTENNA, RESTAURANT, ARENA, GLACIER. `LEVELS[]` et `AUDIO_SLUG[]` (levelManager.js) doivent rester alignés sur `LV`.

---

## Règles d'ingénierie

**Instancing d'abord.** Tout objet répété (arbres, barrières, herbe, ballons) → `InstancedMesh`. Pas de `makeTree` en boucle pour des dizaines d'instances.

**Pas de sur-abstraction.** Pas de helpers génériques, pas de classes, pas de systèmes pour des cas hypothétiques. Trois lignes similaires sont mieux qu'une abstraction prématurée.

**Pas de commentaires évidents.** Seulement les WHY non-obvieux (contrainte cachée, gotcha, workaround de bug spécifique).

**Pas de récapitulatif en fin de réponse.**

**Aucun texte narratif en dur.** Tout texte qu'un joueur peut lire ou entendre — réplique NPC (`npc.lines`), monologue voix off (`triggerMonologue`), node sonar (`addSonarTextNodes` ou `initSonar({ nodes })`), texte de stèle/capsule (`makeMonolith`/`makeBuriedSphere`), transmission d'antenne, prompt/réponse ARIA — va dans `2222/dialogues/<niveau>.js` (texte propre à un niveau, ses PNJ, sa stèle, son sonar, sa réplique de Sphère rouge, ses cinématiques…), `antenna.js` (transmissions, Observatoire) ou `common.js` (interface, monologues génériques), jamais en chaîne inline dans un fichier de niveau/NPC/mini-jeu. Chaque fichier de niveau suit les mêmes exports (`DIALOGUES`, `MONOLOGUES`, `SONAR`, `VESTIGES`, `SPHERE_ROUGE`…) ; `2222/dialogues.js` les assemble — le code continue d'importer depuis `dialogues.js` (`DIALOGUES`, `MONOLOGUES`, `SONAR_FIXED`…). Un nouvel export doit être ajouté à l'assemblage. But : un fichier par niveau à ouvrir pour tout réécrire. Seule exception : les menus HTML de `director.js` (texte trop entrelacé avec la logique des boutons pour être extrait proprement).

---

## Gotchas techniques

### shadowMap global
`renderer.shadowMap.enabled = true` (PCFShadowMap) est actif en permanence. `sun.castShadow = true` (DirectionalLight dans sky.js) est confirmé. **N'importe quel mesh avec `castShadow = true` participe aux passes d'ombre.**

Conséquence : `makeTree` appelle `enableShadows(g)` → chaque blob/leaf du Group a `castShadow = true` → ~10-14 objets shadow-eligible par arbre. OK pour 150 arbres (forest ne lag pas). Problématique si combiné avec de nombreux `PointLight`.

### PointLights — coût élevé
Chaque `PointLight` déclenche des calculs Phong sur **tous les fragments** dans son rayon, dans toutes les directions (pas de frustum culling). 5 PointLights dans level7 = lag. Garder ≤ 3 PointLights par niveau.

### scatterGrass / scatterFerns / scatterFlowers / scatterRocks
Font `scene.add()` en interne. Retournent le(s) mesh(es). Stocker et faire `scene.remove()` + `geometry.dispose()` dans `unload()`.

### makeTree — putA() interne
`makeTree` appelle `putA()` qui fait `scene.add(g)` + `occupiedPositions.push()`. Pas besoin de scene.add manuel. `unload()` doit traverser le Group pour disposer (voir `disposeGroup` dans forest/mountains).

### InstancedMesh dans swapTrees (forest)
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

### Graines des niveaux (seedRandom)
Un niveau qui exporte `defaultSeed` est généré à l'identique à chaque chargement : `levelManager` pose la graine (`seedRandom`, world.js) le temps de `load()`. Dans ces niveaux et dans `objects.js`/`vegetation.js`/`vestiges.js`, **tout tirage de placement passe par `rand()`/`rr()`/`rp()`, jamais `Math.random`** (hors chargement, ils retombent sur `Math.random`). `randStream('nom')` avant chaque bloc de placement : un bloc dont le nombre de tirages dépend de la progression ne décale pas les autres. Graine choisie par niveau sauvegardée (`levelSeeds`). Dev : N = nouvelle graine, Maj+N = retour au défaut (affichée en bas à droite). Convertis : forest, mountains.

### npcs[]
Array global dans npc.js. Vidé dans levelManager : `npcs.length = 0`.

---

## Économie / Upgrades

- `addData(n)` remplit la **jauge** ; `addDataFlat(n)` crédite directement la **data**
- Les courses paient en data (`addDataFlat`), pas en jauge — le plafond de jauge écrêterait le gain
- Gain de course = `perf × combo × BASE_DATA_RATE × 1.5^dataRateLevel × (1 + 0.35 × transmissionCount)`
  où `perf = score / par du circuit` (contre la montre : `par / temps`), plafonnée. Jamais indexé sur la fortune
- Consommables (shieldRun, startBoost) : prix = max(plancher, data × %)
- Pas de bonus passif post-course — supprimé, ainsi que l'upgrade Bonus Lap

## NPC Directeur (level7)

- Position z=-5, face au joueur (z=0) → **pas de `g.rotation.y`**. Local +Z pointe naturellement vers +Z global = vers le joueur.
- Menu : _openMain → circuits / améliorations / records
- "Améliorations" → `closeDialogue(); openRunnerShop()`
- `npc.customOpen` utilisé pour ouvrir le menu principal directement

## Audio

- `AudioManager` : load/play/stop ; `loadStems(urls)` + `setStemLevel(n)` pour un morceau en stems (boucles de même durée, lancées ensemble)
- `CueManager` : time cues par track
- Un slug par piste = nom du mp3 (`public/audio/{slug}.mp3`) = nom du fichier de cues (`audio/cues/{slug}.js`), importé avec catch silencieux dans levelManager. Niveaux : nom du niveau (`ocean`) ; circuits : `{nom}-circuit`
