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
  idle.js          — data et signal (jauge), transmissions, upgrades (modules prêtés par le prologue, plus d'achat), addData() = signal, addDataFlat() = data
  inventory.js     — matériaux (MATERIALS : 13, trois familles) et leurs quantités : addMaterial, hasMaterials/spendMaterials (recette { id: n }), sauvegardés
  tabMenu.js       — menu Tab en exploration : onglets Sonde (modules installés, bascules Wireframe/Vortex/Parapluie, essayage des cosmétiques), Inventaire (matériaux, « sert à ») et Walkman ; textes INVENTORY (dialogues/common.js)
  cosmetics.js     — cosmétiques de la sonde (peintures, traînées, cœurs) : données et recettes, motifs, applyLook, traînée instanciée (makeTrail), essayage 3D du menu Tab ; possédés/portés dans inventory.js ; textes LOOKS
  scaphandre.js    — le Scaphandre, avatar du joueur par défaut (board du héros, 16/12) : casque à visière (cœur + spirale), bras attachés, bottes sans jambes posées au sol (phase indexée sur la distance), spirale du sac, jetpack (vol plané, double saut, vol en rail), fumée et poussière en un seul Points. Choix de silhouette Scaphandre / Sonde v1 (la boule, « vanilla ») en localStorage, bascule dans l'onglet Sonde du menu Tab ; player.js garde les deux dans le groupe joueur et anime le Scaphandre par animateAvatar (main.js, chaque image). Peinture sur la combinaison et la coque du casque, cœur sur la lumière du casque. Dans le mode de tir, c'est le casque seul qui part au combat (islandShooter/helmetLaunch.js) ; pose de rituel pilotée de l'extérieur (setRitual)
  walkman.js       — Walkman (outil du mécano, onglet du menu Tab) : morceaux débloqués au Dock, joués dans les niveaux de l'histoire ; choix de session dans levelManager (getWalkman), relu par playLevelMusic ; textes WALKMAN
  mecano.js        — le mécano (océan → ville) : MODULES (recettes, niveaux lus/écrits dans upgrades), écran de fabrication (Entrée installe, E ferme), makeMecano (stand placé au plus plat, collider retiré au dispose) ; textes MECANO
  mecanoMesh.js    — 3D du mécano A6 et de son comptoir A4 (board du mécano)
  observatory.js   — l'Observatoire (carte du menu de l'antenne, grisée avant le mécano) : SOURCES (astres du ciel de l'antenne → matériaux stellaires), délais en temps réel, pile de 3 réponses, état dans inventory.js ; la parabole suit l'astre (setAntennaAim, antenna.js) ; les 8 planètes (champ `body` = indice des `makePlanet` de space.js) restent « Astre I… VIII » tant que la séance du planétarium (`cine:seance`) n'a pas été vue ; textes OBSERVATOIRE (dialogues/antenna.js)
  gardenFx.js      — effets du jardin des spores (lucioles, pétales, arc-en-ciel, brume) ; minuteries activateGardenFx/hasGardenFx dans idle.js, gravité lunaire et taille de la sonde dans player.js ; jamais en mission
  npc.js           — npcs[], openDialogue(), openDialogueRaw(), closeDialogue(), TALK_DIST=4.5u
  jukebox.js       — dock de chaque niveau (borne) : onglets Musique / Paysage (graine du niveau), dans le panneau de shop.js (#shop, ex-boutique)
  raceLobby.js     — lobby des courses (ouvert par le Directeur) : tuiles de circuits, carte du lieu (vignette SVG par circuit), portrait 3D, records ; tuile TUTO (explication écrite des circuits en rail, railTutoHtml), sur laquelle le lobby s'ouvre à la première rencontre du Directeur (sauvegardée)
  vicieux.js       — fantôme du Vicieux (ex-prêtre), visible seulement en mode photo : apparitions furtives (mountains), traque en 3 clichés qui libère les créatures (space)
  mignon.js        — les créatures : dessin partagé (cage du planétarium) et, une fois libérées (`vicieux:libere`), une créature posée près du point d'apparition de chaque niveau de l'histoire sauf le planétarium (levelManager après `load()`, flux `randStream('mignon')`, `creatureMinY` facultatif ; réplique `creature_<niveau>` dans dialogues/<niveau>.js)
  worldHint.js     — bulle de texte ancrée sur un point du monde (tuto, « Touche P… », cinématiques)
  cinematics/      — socle des cinématiques (index.js : file, caméra pilotée, Échap, une seule fois) + scripts : portalGuide, arrival, monolithFlashback, sphereIntercept, oceanDive (plongée d'arrivée de l'océan, perte des 3 modules), monolithOcean (flash du passé de la stèle de l'océan : épave en pleine sécheresse), stationSun (première victoire de Pluie infinie : les nuages s'ouvrent, la pluie de la montagne s'arrête), monolithIsland (flash du passé de la stèle de l'île : île en feu, hélico d'évacuation), monolithMountains (flash du passé de la stèle de la montagne, planche du 14/11 : une source de montagne en plein cadre, rendue dans sa propre scène sur l'écran d'un panneau publicitaire géant — la pub d'eau industrielle s'écrit, l'image se déchire, long recul sur la montagne desséchée, un scaphandre passe avec un bidon vide ; source, calque de la pub, panneau, borne du jour du 15 et boue craquelée dans sourceAd.js ; panneau posé au déclenchement sur l'azimut le plus dégagé autour de la stèle, arbres gênants masqués le temps du flash ; setPast du niveau, pluie suspendue par suspendRain de rain.js ; textes SOURCE_PUB), seance (la séance du planétarium, première arrivée, ~62 s au chrono en attendant son morceau `seance` : le dôme devient un écran courbe — shader vidéo : couleurs décalées, lignes, grain, tracking, allumage et extinction en ligne — qui passe la pub HORIZONS dessinée dans un canvas par seanceAd.js (ouverture, voisines « exploitées » pendant que la maquette s'allume en frise au-dessus de l'écran, eldorado, destination, packshot), puis la fissure : image arrêtée, zoom sur les coordonnées des petites lignes, le repère du monde retenu s'allume sur la voûte ; décor fourni par space.js, salle assombrie image par image après le cycle jour/nuit ; musique public/audio/seance.mp3 joué à part, fondu enchaîné vers la musique du niveau à la fin ; voix off public/audio/voix/seance-<plan>-<n> (scripts/seance-voix.mjs : voix du Mac) ; textes SEANCE), stationReel (bobines d'archive muettes de la station de la montagne, une par montée du monte-charge : propre scène, propre canvas au-dessus du HUD, image propre aux couleurs des flashs du passé et grésillement des stèles aux collures ; hors de la file des cinématiques, qui ne tourne pas en mode de tir)
  dialogues.js     — point d'entrée des textes : assemble dialogues/ sous les noms importés partout (DIALOGUES, MONOLOGUES…)
  dialogues/       — TOUT le texte narratif, un fichier par niveau (forest, ocean, island, mountains, space, desert, city) + antenna.js + common.js (voir règle ci-dessous)
  objects.js       — makeTree(), makeColorBall(), makeColumn(), makeTemple(), …
  vegetation.js    — scatterGrass(), scatterFerns(), scatterFlowers(), scatterRocks() — font scene.add() en interne
  harbor.js        — port abandonné de l'océan, construit seulement pendant le flash du passé de la stèle (cinematics/monolithOcean.js) : mur de quai, grand ponton sur pilotis, ville portuaire, grues, phare (makeHarbor ; instancié)
  wreck.js         — épave du chalutier de l'océan : placeWreck() dans le niveau (vieillie, colliders), makeFishingBoat() neuf pour le flash du passé de la stèle (cinematics/monolithOcean.js)
  worldMap.js      — voyage entre les mondes (plus de portails, 16/12) : touche M / Select, constellation des mondes débloqués dans l'ordre de l'histoire + l'antenne, départ = plongeon dans l'étoile, voile de la couleur du monde pendant le chargement, arrivée en iris sur la sonde ; même constellation au choix du monde de l'écran d'accueil (makeConstellation) ; setTravelBlocked (mini-jeux), announceTravel (bulle quand un monde s'ouvre) ; textes TRAVEL
  levelManager.js  — LEVELS[], load/unload, npcs.length=0 au unload
  levels/
    forest.js      — lobby (forêt, herbe, temples, miroirs) — H() de world.js
    forestScenery.js — tableaux du circuit Forêt replantés dans les paysages tirés au dock (graines autres que celle par défaut) : formes `SHAPES` de rail/setpieces.js à l'échelle de la forêt, un flux de graine par tableau, zones évitées par les arbres et le décor (`inScenery`), animés sur le temps par `updateScenery` (main.js)
    ocean.js       — méduses, océan
    mountains.js      — montagne, moutons fluos, oiseaux — H3() locale ; station météo (tour, porte de Pluie infinie), pluie permanente tant qu'elle tourne (RAIN_STOPPED, calendar.js), puis dock météo (ex-pupitre, `_buildPupitre`) au pied de la tour : soleil/pluie/brume/orage (getMountainWeather, calendar.js ; orage dans rain.js, brume = mer de nuages au fond des vallées, applyMountainMist)
    space.js       — le planétarium (« Planétarium » pour le joueur, 4e dans l'histoire) : la salle des mondes, maquette des 8 planètes, cage du Vicieux
    desert.js      — désert
    city.js        — ville, pétales
    island.js      — île déserte, 5e dans l'histoire : mode de tir (radio), relevé en 4 clichés (îlot au large, raie, plante du cratère)
    cave.js        — caverne d'Ali Baba
    dungeon.js     — donjon du mode de tir (mission 2), vu de haut, salle par salle (HD-2D, spirale violette au sol) ; on y arrive aspiré dans une cartouche (minigames/islandShooter/cartridge.js)
    arena.js       — arène du mode de tir (mission 4), vue de haut comme le donjon : jeu télévisé, public de droïdes instancié, portes ; on y arrive enlevé par une soucoupe
    glacier.js     — montagne enneigée du mode de tir (mission 5, ère glaciaire) : neige profonde hors des sentiers, lac gelé qui se fend, blizzard par vague ; on y arrive par un voyage dans le temps
    station.js     — intérieur de la station météo de la montagne (mission 7, Pluie infinie) : étage par étage, monte-charge entre deux étages, le Cœur au sommet ; on y entre par la porte de la tour (mountains.js)
    testbed.js     — banc d'essai du mode de tir (mission 8, 23/12) : planète plate de la constellation en dev seulement (worldMap.js), vue de haut, quatre droïdes, vagues en boucle ; variantes de la visée sur les touches du panneau (`TEST_OPTS` d'islandShooter/index.js) ; ce qui y est validé passe aux missions (rechargement, 2 verrous, PV affichés, objet actif : RULES.md)
    levelAntenna.js / levelRestaurant.js
    level7.js      — ancien lobby course, hors LEVELS[] (code mort)
  minigames/
    opticModule.js — cinématique d'éveil du module optique de la sonde (mountains, première venue) → mode photo
    photo.js       — mode photo (touche P, vue FPS, Tab = album) + zones photo par niveau (initPhotoZone) : Relevé de mountains (clichés demandés à la place du sonar, planche de fin), sujets propres au niveau (update/onShot). Partout une fois l'objectif éveillé à la montagne
    runner/
      index.js     — boucle de course, physique, near-miss, shield, chrono (durée du morceau)
      circuits.js  — catalogue CIRCUITS (par, durée, slug audio) + records. Aucun import THREE
      hud.js       — chrono, vitesse, laps, combo, shield
      track.js     — Circuit 0 Neon
      track2.js    — Circuit 1 Forêt
      track7.js    — Circuit 5 Espace (mode 'shoot', façon Rez) : décor filaire, route en shader
      track8.js    — Circuit 6 Lagon (island) : plages de cocotiers, ponton, tunnel de verre sous le lagon (fog sous-marin via applyRaceAtmosphere, après updateDayNight)
      path.js      — path-based terrain
      camera.js    — caméra de course
      obstacles.js
    rail/          — rail shooter des circuits (décision du 02/11, remplace peu à peu runner/) : caméra écrite (camera.js, liste `camera` des cues : la musique pose la vue de chaque section — derrière, dessus, arrière, tunnel… — et les groupes d'ennemis venus de gauche, de droite ou de derrière tournent le regard vers eux, threatAngle), distance = intégrale de la courbe de vitesse du morceau (`railSpeed` dans audio/cues/{slug}.js : ne dépend que du temps du morceau), champ de vision et traits de vitesse (streaks.js) indexés sur la vitesse ; palette du décor par section (decor.js, liste `decor` des cues : recolore piste, arches, ciel, brouillard, traits et ennemis sans rien ajouter à la scène, règle la grille et les bandes de la piste, allumage et dissolution tronçon par tronçon — masque dans le shader de track7 ; objets géants par section, champ `set` : setpieces.js, une InstancedMesh par forme recyclée autour de la sonde ; le soleil HORIZONS, boss d'Espace (soleil.js, liste `soleil` des cues : phases approach / fight (m.69) / rise (m.77) / core, lames et nappes laser à esquiver en hauteur, gerbes de boules, cinq bandes puis le cœur à abattre, explosion à m.93 ; le Noyau, ancien boss, noyau.js, n'est plus branché) ; la fleur géante, boss de Forêt (fleur.js, liste `fleur`) ; boss d'un circuit déclaré dans TRACKS (index.js, champ `boss`) ; Forêt : bestiaire de fleurs (flora.js : bouton, pissenlit, tournesol, dionée, pollen, champ `kind` des groupes ; dessin instancié, éclats de pétales, lueur de nuit `setFloraGlow`), journée en guise de palettes (champ `day` des cues `decor` = heure du cycle de sky.js, `cycle: true` dans TRACKS : le ciel n'est plus recoloré, la lumière du circuit suit `light`) ; brouillard et ciel appliqués après updateDayNight par applyRailAtmosphere) ; ennemis écrits (foes.js, liste `foes` des cues : groupes posés sur un temps qui croisent la sonde `meet` temps plus tard, lancés par la boucle au temps du morceau et non par CueManager, qui ne tourne qu'avec l'audio ; un ennemi non abattu plonge sur la sonde et la touche) ; souris = réticule (sans capture), ZQSD = décalage de la sonde dans le sens de l'écran quelle que soit la vue (latéral, hauteur, avant/arrière), Maj = tonneau. Océan (planche du 06/11) : oceanRoute.js (plongée, longueurs tirées de `railSpeed` par `oceanDistAtBar` ; fond à caustiques, surface vue de dessous, lanternes de l'intro — méduses violettes qui s'allument sur les coups graves relevés dans le mp3, liste `lanterns` des cues, couloir et ondes alternées, géants entrevus —, épave du chalutier, lampe de la sonde ; les vestiges du drop 1 dans ruins.js : nef, grande salle, porte, révélés par un sonar sur les temps de la liste `sonar` des cues — anneau et mousse en pastilles qui reste, pierre en assises, shader `_reveal` —, où la Méduse poursuit la sonde (repères `chase`/`shot` de la liste `meduse` : caméra à reculons, boules à esquiver, PointLight rose) ; le tombant dans migration.js : falaise dont les coraux perdent leurs couleurs avec la profondeur, faune qui monte des profondeurs sur la sonde (liste `migration` des cues, cibles `migTargets`, contact rendu par l'`update` du tracé), caméra vers le bas ; le récif dans reef.js : coraux pâles qui s'allument sous les poissons abattus, projecteurs blancs qui éclatent sur les stabs (liste `stage` des cues), bancs de sardines sur des courbes (liste `shoals` des cues, cibles `reefTargets` via le champ `targets` de TRACKS), que la caméra suit en tournant et en levant les yeux (`reefSteer`, champ `steer` de TRACKS, à la place de threatAngle) ; `atmosphere` dans TRACKS baisse les lumières du ciel avec la profondeur), bestiaire marin (fauna.js, dans les InstancedMesh de flora.js, skin 'fauna' de foes.js ; nautile `immune` fermé), la Méduse boss (meduse.js, liste `meduse` : dans le noir de la fosse, elle tourne autour de la sonde, allumée = deux lobes à abattre, éteinte = boules à esquiver ; caméra qui la suit, `medusePose`, champ `pose` du boss dans TRACKS ; avant le drop 2 elle inspire puis expire une onde, repères `inhale`/`count`/`wave`, `meduseWave` allume le fond ; fond de la fosse aux couleurs du niveau Océan en exploration : fosse.js), palettes de profondeur (decor.js, champ `sky`). Circuits en mode 'rail' (circuits.js, isRail) aiguillés par levelManager et main.js. **Pas de tours** (03/11, RULES.md) : un tracé en aller simple qui dure le morceau, longueurs calées sur `railSpeed` (`buildPath(pts, false)`, path.js) ; Forêt : forestRoute.js (tracé en segments puis cercle et spirale autour de la fleur, `forestSite` ; sol en champ de hauteur, chemin qui change avec les lieux — terre peinte jonchée de feuilles, pas japonais, pierres qui luisent la nuit —, fleuve, disque du couchant et de la lune), jungle, rideaux de feuilles (m.21-24), bal des fleurs, allée de dionées sous arches, prairie, bords vivants du chemin et palmiers de nuit en formes de setpieces.js (champs `grow`/`near`/`shrink` des cues `decor` : la forêt pousse sur les temps, le bal éclot sur la coupe), la fleur géante plantée dans le monde (`site`, `lockRange`, `far` dans TRACKS), ennemis qui éclosent dans le cadre (foes.js, FROM_FLORA) ; Espace (refait le 18/11 sur neon-circuit.mp3, partition complète : https://claude.ai/artifact/Ny7sGSiZ6jbrNwgqk8ZvN1) : spaceRoute.js, le monde de la pub HORIZONS — aller simple presque droit, ondes en relief calculées dans le shader (rangées recyclées sous la caméra, jupes qui cachent), ciel en quatre couleurs lu dans les palettes `hz…` de decor.js (fog, grid, tint, sky), soleil à rayures (effacé pendant le combat, où soleil.js prend le relais) ; navettes en fil de fer (skin 'navette' de foes.js) ; seize sections, les décors s'y posent un par un (faits : le soleil ; la vitesse lumière, warp.js, traits dans le repère de la caméra ; la route des orbites, orbits.js : le système solaire dans un repère « orbite » recalé sur le rail à chaque image — l'arc parcouru égale la distance du rail —, les deux tunnels des anneaux concentriques de part et d'autre du saut d'orbite (sans ennemis, à tenir ; `TUNNELS` : le premier se serre, le second s'élargit ; virages et montées de la liste `tunnel` des cues par un monde qui pivote autour de la sonde, `tunnelSkyQ`, le rail restant droit ; `_buildGates`) ; les décollages qui tremblent (liste `rumble` des cues, rail/index.js) ; la station, station.js : coque en shader, un motif par phrase, portes tournantes, fente ; l'éclipse dans spaceRoute.js ; l'autoroute des affiches, affiches.js : affiches de la séance (seanceAd.js) à 120 u/s, sol plat → vallée exponentielle → tube, flou radial en passe à part (`renderRail`, appelé par main.js), puis la déchirure du ciel à m.124 (masque au pixel selon la direction regardée) sur deux soleils et du plasma ; le même masque à l'envers fait l'entrée : la lune de l'éclipse s'ouvre sur les affiches éteintes (m.114-116, `ENTRY`) ; la mer de chrome, chrome.js : ciel et reflets dans la même fonction, vagues dressées liste `crests` des cues, gouttes de mercure cibles `chromeTargets` — deux fois : au drop 2 (m.53-68, ciel du couchant et soleil du boss reflété, `soleilSky` de soleil.js, puis morphing en ondes m.67-68 par le relief `ondes` de spaceRoute.js) et à m.132 ; l'arrivée sur la planète). Le ciel de sky.js et ses étoiles sont masqués pendant le circuit : sa sphère de 210 u se dessinait par-dessus nos ciels. Chaque décor a son mode léger (isLite, quality.js). Dev : J / L = phrase précédente / suivante, K = boucler la phrase (AudioManager.seek, cueManager.seek), I = invincible. Convertis : Espace (refait sur neon-circuit.mp3 le 18/11), Forêt (nouveau morceau du 03/11), Océan (nouveau morceau du 06/11)
    sortie.js      — sortie du restaurant (city en vue de dessus) : créatures façon Isaac abattues au rail shooter, réticule à la souris, 3 cœurs
    islandShooter/ — mode de tir de l'île (FPS, déplacement libre, clin d'œil Far Cry) : 5 missions (missions.js) choisies au lobby de la radio, couches façon Rez qui font entrer les stems, ennemis au sol (index.js), drones et tératornis (air.js), mer (sea.js), rouleaux à sauter de la marée et du raz-de-marée (tide.js), boss (bosses.js), objets (items.js), butin pour le mécano (loot.js), machine à capsules qui débloque les objets (capsules.js, capsuleMachine.js), leurs effets (effects.js), leurs costumes sur la sonde (costumes.js) et l'offrande à l'écran (offerCards.js), soupçon de trackpad (trackpad.js), cinématiques de départ (abduction.js, timeTravel.js ; missions jouées sur l'île avec le Scaphandre : helmetLaunch.js, il dévisse son casque qui s'envole et finit à la place de l'orbe, le corps reste en veille près de la radio, le casque revient se visser au bilan ; la sonde du mode de tir prend alors la forme du casque, dress(ids, helmet) dans costumes.js), dangers au sol des techniciens de la station (hazards.js : feu, glace, brouillard, éclair, anneaux pointillés du Cœur)
    railshooter/   — rail shooter commun (verrouillage, salves sur le beat) : réutilisable hors du runner
      combat.js    — la règle : salves, points × salve × chaîne, surcharge, bouclier ; l'hôte fournit caméra/origine/cibles/réticule
      lockon.js    — réticule (position fournie par l'hôte), verrous, marqueurs, textes flottants (DOM)
      shots.js     — missiles, tirs ennemis, éclats ; cibles génériques { kind, pos, alive, hull?, onHit?, onKill? }
      drones.js    — vagues de drones le long d'un tracé (circuits)
  audio/
    cues/{slug}.js      — time cues par track (optionnels, catch silencieux si absent)
```

**Ordre de l'histoire :** `STORY_ORDER` (levelIds.js) — forêt, océan, mountains, space (planétarium), island, désert, ville — distinct des index. Le fil de la carte du voyage (worldMap.js) et `unlockLevel(storyNext(LV.X))` le suivent ; ne jamais coder « niveau suivant = index + 1 ».

**Indices LEVELS[] :** toujours passer par les constantes `LV` de `2222/levelIds.js` (`LV.FOREST`, `LV.OCEAN`…), jamais un index numérique en dur. Ordre : FOREST, OCEAN, MOUNTAINS, SPACE, DESERT, CITY, ISLAND, RUNNER, CAVE, ANTENNA, RESTAURANT, ARENA, GLACIER, DUNGEON, STATION, TESTBED. `LEVELS[]` et `AUDIO_SLUG[]` (levelManager.js) doivent rester alignés sur `LV`.

---

## Règles d'ingénierie

**Instancing d'abord.** Tout objet répété (arbres, barrières, herbe, ballons) → `InstancedMesh`. Pas de `makeTree` en boucle pour des dizaines d'instances.

**Pas de sur-abstraction.** Pas de helpers génériques, pas de classes, pas de systèmes pour des cas hypothétiques. Trois lignes similaires sont mieux qu'une abstraction prématurée.

**Pas de commentaires évidents.** Seulement les WHY non-obvieux (contrainte cachée, gotcha, workaround de bug spécifique).

**Pas de récapitulatif en fin de réponse.**

**Aucun texte narratif en dur.** Tout texte qu'un joueur peut lire ou entendre — réplique NPC (`npc.lines`), monologue voix off (`triggerMonologue`), node sonar (`addSonarTextNodes` ou `initSonar({ nodes })`), texte de stèle (`makeMonolith`), transmission d'antenne, prompt/réponse ARIA — va dans `2222/dialogues/<niveau>.js` (texte propre à un niveau, ses PNJ, sa stèle, son sonar, sa réplique de Sphère rouge, ses cinématiques…), `antenna.js` (transmissions, Observatoire) ou `common.js` (interface, monologues génériques), jamais en chaîne inline dans un fichier de niveau/NPC/mini-jeu. Chaque fichier de niveau suit les mêmes exports (`DIALOGUES`, `MONOLOGUES`, `SONAR`, `VESTIGES`, `SPHERE_ROUGE`…) ; `2222/dialogues.js` les assemble — le code continue d'importer depuis `dialogues.js` (`DIALOGUES`, `MONOLOGUES`, `SONAR_FIXED`…). Un nouvel export doit être ajouté à l'assemblage. But : un fichier par niveau à ouvrir pour tout réécrire. Seule exception : les menus HTML de `director.js` (texte trop entrelacé avec la logique des boutons pour être extrait proprement).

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
- **Clairière du spawn** : un niveau qui exporte `spawnClearRadius` interdit tout placement aléatoire à moins de N u de son `spawnPoint` (island : 12). `levelManager` pose la zone avant `load()` (`setSpawnClear`, world.js) ; `isFreeSpot` la respecte (+ `minDist`) et les `scatter*` de vegetation.js aussi (`inSpawnClear`). Opt-in : sur un niveau à graine (forest, mountains) les rejets décaleraient les tirages et changeraient la disposition par défaut.
- `occupiedPositions.length = 0` dans `unload()` — les zones d'exclusion sont nettoyées par leur propre callback, pas par ce reset.

### Graines des niveaux (seedRandom)
Un niveau qui exporte `defaultSeed` est généré à l'identique à chaque chargement : `levelManager` pose la graine (`seedRandom`, world.js) le temps de `load()`. Dans ces niveaux et dans `objects.js`/`vegetation.js`/`vestiges.js`, **tout tirage de placement passe par `rand()`/`rr()`/`rp()`, jamais `Math.random`** (hors chargement, ils retombent sur `Math.random`). `randStream('nom')` avant chaque bloc de placement : un bloc dont le nombre de tirages dépend de la progression ne décale pas les autres. Graine choisie par niveau sauvegardée (`levelSeeds`). Dev : N = nouvelle graine, Maj+N = retour au défaut (affichée en bas à droite). Convertis : forest, mountains. Forêt : hors graine par défaut, `_rollBiome()` tire aussi dosages et feuillage, plafonnés en meshes (`TREE_MESHES_MAX`/`DECOR_MESHES_MAX` = coût de la graine par défaut) — à remesurer si la forêt par défaut change. Relief : `H` de forest.js (export `heightFn`) = `H` de world.js pour la graine par défaut, tiré sinon, et `terrainMesh_` est remodelé (restauré au `unload`) ; tout code joué en forêt doit lire la hauteur via `activeHeightFn`/le `heightFn` reçu, pas le `H` de world.js. Le relief de la forêt inclut aussi le cratère de la sonde au point d'apparition (`CRATER`, `formCrater()`), creusé à l'impact pendant la cinématique d'arrivée, sinon dès le chargement ; l'herbe et les fleurs du fond sont écrasées après coup (les éviter au tirage décalerait la graine par défaut).

### Collisions (collision.js / player.js)
`levelManager` vide les colliders (boîtes et troncs) à chaque déchargement. Troncs, colonnes et rochers (`addCircleCollider` : `makeTree`, `scatterPalms`, palmiers du désert, `makeColumn`, fûts debout de `makeTemple`, colonnes et arches de l'océan, `scatterRocks` à partir de 0,5 de taille) sont des cercles pour la sonde seule (`resolveCircles`), pas pour les ennemis du mode de tir ; traversables si leur objet est caché ou retiré de la scène. Le socle ovale des temples est praticable via trois rectangles `registerStairway` inscrits (`makeTemple`) ; les escaliers prennent aussi un `obj` facultatif (même règle de visibilité). `resolvePosition` sort un centre entré dans une boîte par la face la plus proche, et le joueur avance par pas de 0,3 u au plus, chacun résolu : en courant avec un objet de vitesse sur une image longue (dt jusqu'à 50 ms), un seul pas traversait les murs fins et les piliers (25/10). Le joueur court ~90 % du temps : tout ce qui touche au déplacement doit tenir à pleine vitesse.

### npcs[]
Array global dans npc.js. Vidé dans levelManager : `npcs.length = 0`.

**Hitbox** : tout PNJ physique porte `hitR` (cercle) ou `hitBox: [demi-largeur, demi-profondeur]` (orientée par `mesh.rotation.y`), résolus autour de `mesh.position` à chaque pas de la sonde (`resolveNPCs`, npc.js) — suit les PNJ qui bougent. Sans l'un ni l'autre : traversable (capteurs invisibles, portes, entrée du restaurant). `hitR + 0,62` doit rester sous `TALK_DIST` (4,5).

---

## Planétarium et ordre de l'histoire

Programme en cours : **PLANETARIUM.md** (racine) est le plan et la référence. Nouvel ordre (forêt, océan, montagne, planétarium, île, désert, ville) et refonte du niveau `space` en planétarium. Sept chantiers en trois blocs ; sa section « État » dit où on en est. Le lire en entier avant d'y toucher.

## Économie

Refonte en cours : **ECONOMIE.md** (racine) est le plan et la référence (mécano, matériaux, capsules du shooter). Phase 0 (nettoyage) faite le 28/10.

- **Signal** = la jauge. `addData(n)` (le nom est resté) la remplit ; seuls le sonar et le relevé photo l'appellent.
- **Data** = l'argent. `addDataFlat(n)` la crédite. Une transmission verse exactement le signal envoyé.
- Gain des mini-jeux = `perf × BASE_DATA_RATE` (× combo pour la course, × 1,5 si mission du shooter gagnée), `perf = score / par`, plafonnée à 2. **Jamais indexé sur la fortune ni sur les transmissions.**
- Plus de shop principal, d'améliorations d'antenne, de taux de data, de boîte cadeau ni de récolte hors ligne : ne pas les réintroduire.
- Save v4 : les saves d'avant la refonte sont effacées au lancement (`saveManager.js`).

## NPC Directeur (level7)

- Position z=-5, face au joueur (z=0) → **pas de `g.rotation.y`**. Local +Z pointe naturellement vers +Z global = vers le joueur.
- Menu : le lobby des courses (raceLobby.js). Les améliorations de course sont parties au mécano (en attente)
- `npc.customOpen` utilisé pour ouvrir le menu principal directement

## Audio

- `AudioManager` : load/play/stop ; `loadStems(urls)` + `setStemLevel(n)` pour un morceau en stems (boucles de même durée, lancées ensemble)
- `CueManager` : time cues par track, en secondes `{ t }` ou en mesures `{ bar, beat? }` (`barToTime`, d'après les bpmBeats, 4/4)
- Un slug par piste = nom du mp3 (`public/audio/{slug}.mp3`) = nom du fichier de cues (`audio/cues/{slug}.js`), importé avec catch silencieux dans levelManager. Niveaux : nom du niveau (`ocean`) ; circuits : `{nom}-circuit`
