# SOFTBODY — Règles & Principes

## Concept

Album-jeu : chaque morceau de musique correspond à un niveau.
La vibe musicale dicte le type de gameplay :

| Vibe musicale | Type de niveau |
|---|---|
| Techno / trance / drum and bass | Mini-jeu actif (course, collecte) |
| Ambient / lofi / house | Exploration idle |

Objectif à terme : **50 % exploration, 50 % mini-jeux actifs.**

---

## Structure des niveaux

Chaque niveau est un module dans `2222/levels/` ou `2222/minigames/`.  
Le tableau `LEVELS[]` dans `levelManager.js` détermine l'ordre et l'index.

| Index | Fichier | Univers |
|---|---|---|
| 0 | level1.js | Forêt / lobby principal |
| 1 | level4.js | Océan / méduses |
| 2 | level3.js | Île de Madère |
| 3 | level2.js | Espace |
| 4 | level6.js | Désert |
| 5 | level5.js | Ville futuriste |
| 6 | level9.js | Île déserte (volcan, jungle, lagon) |
| 7 | runner/index.js | Mini-jeu de course |
| 8 | level8.js | Caverne d'Ali Baba |
| 9 | levelAntenna.js | Antenne (hub narratif) |
| 10 | levelRestaurant.js | Restaurant des droids (accès via level5) |

Les indices dans `LEVELS[]` (`levelManager.js`) ne correspondent pas toujours au numéro dans le nom du fichier — l'ordre a été réarrangé plusieurs fois (swaps level2↔level4, level5↔level6, insertion de level9 à l'index 6) sans renommer les fichiers, pour ne pas casser les slugs audio (`audio/cues/level{N}.js`) qui suivent le nom de fichier, pas l'index.

### Ce qu'exporte obligatoirement un niveau

```js
export function load()   { }   // construit la scène
export function unload() { }   // nettoie la scène (dispose geometry/material, scene.remove)
export function heightFn(x, z) { return 0; }  // terrain height pour les portails et le joueur
export const atmosphere = { fogColor, fogNear, fogFar };
export function swapTrees() { }  // peut être vide
```

### Ajouter un nouveau niveau

1. Créer le fichier dans `levels/` avec les 4 exports ci-dessus.
2. L'ajouter dans `LEVELS[]` dans `levelManager.js`.
3. Ajouter un slug audio dans `AUDIO_SLUG[]` au même index (`null` si pas de musique).
4. Ajouter un portail dans `PORTAL_CONFIG[]` dans `portals.js` (optionnel si accès via NPC).

---

## Économie (Data)

- **Data** : monnaie de dépense, affichée en haut à gauche. Alimentée par la **jauge de signal** (`gauge`, 0 → `gaugeMax`), remplie en jeu puis convertie en data via une **transmission**.
- `addData(n)` / `addDataPassive(n)` (idle.js) : **toujours passer par ces fonctions** pour remplir la jauge, jamais modifier `gauge` directement. Appliquent `activeMultiplier`, le buff spore et l'upgrade d'antenne "Réception" (`antSignalLevel`).
- `addDataFlat(n)` : ajoute directement à la data dépensable (transmission, boîte cadeau, gains ponctuels de mini-jeu).
- `spendData(n)` : seul point de dépense, échoue si insuffisant. Ne jamais modifier `data` directement depuis un niveau.

### Jauge de signal et transmission
- `transmit()` : convertit la jauge pleine en data (bonus antenne "Transmission", `antTxLevel`, +10 %/niveau), incrémente `transmissionCount` (plafond 10, **narratif** — une stèle par transmission dans la Veillée du niveau antenne, pas un prix en data), et fait grandir `gaugeMax` (×1.5 par transmission).
- Sources de jauge : indices sonar (lore), mini-jeu spores. **Pas les courses** — elles paient en data via `addDataFlat`, sinon le plafond de jauge écrête le gain et toute performance se vaut une fois riche.

### Boîte cadeau (idle.js)
- Système de pity : à chaque ouverture du shop principal (throttlé à un tirage / 5 min réelles), une offre peut apparaître — chance = `compteur / 10` (garantie à 10), compteur remis à 0 dès qu'une offre sort.
- Coût de l'offre : % uniforme 1-100 % de la data au moment du tirage, figé. Une offre non acceptée disparaît à la fermeture du shop.
- Acceptée → 24h **réelles** d'attente (indépendant du cycle jour/nuit) → ouverture, rendement pondéré ×0.3 à ×5 (espérance ≈ ×1.13).

### Shop principal
- Ouvert via l'antenne (level antenne → carte "Shop") ou Tab en jeu. Capacités (sauts, dash, glide), cosmétiques/collectors (fps, wireframe, vortexFloor, cameraZoom), boîte cadeau.
- Prix remisables par l'upgrade d'antenne "Négociation" (jusqu'à -50 %). La boîte cadeau et les upgrades d'antenne elles-mêmes n'en profitent pas.

### Améliorations d'antenne (antenne → carte "Améliorations")
- **Transmission** (+10 % de data par transmission), **Réception** (+10 % de jauge par niveau), **Négociation** (-5 % sur le shop principal par niveau, plafond -50 %, 10 niveaux max), **Veille** (plafond de récolte hors ligne, +10 %/niveau, 10 niveaux max).
- Prix : `base × 1.6^niveau`. Réception et Transmission sans plafond ; Négociation et Veille plafonnées à 10 niveaux.

### Récolte hors ligne
- Au retour (`applyLoad` dans saveManager.js) : 20 % de jauge récupérée par heure d'absence, plafonné par l'upgrade d'antenne "Veille".

### Shop runner
- Accessible via n'importe quel NPC Directeur → "Améliorations". Économie séparée des upgrades ci-dessus, indexée sur `peakData`.
- Deux upgrades ont été **supprimées** et ne doivent pas revenir : `bonusPerLapLevel` (le bonus passif post-course n'existe plus) et `lateralSpeed` (remplacée par un ratio de la vitesse max). Les deux étaient vendues sans effet réel ou sans contrepartie lisible.

---

## Portails

> ⚠️ Cette section est susceptible d'évoluer prochainement (refonte du comportement des portails prévue).

- Les portails sont **spawned une seule fois** au démarrage (`main.js`), pas au chargement de chaque niveau.
- Chaque portail pointe vers un `levelIndex` et a une couleur distinctive.
- `setPortalsVisible(false)` cache tous les portails (utilisé en level 8 et pendant la course).
- `setPortalsBlocked(true)` empêche les transitions sans cacher visuellement.
- Un niveau peut ne pas avoir de portail global (accès via NPC ou sortie automatique après mini-jeu).

---

## Mini-jeux

### Règles de design

- Un mini-jeu actif doit rester **lisible en 5 secondes** : un objectif, une contrainte.
- La récompense est en **candies** et/ou en **steps** selon le contexte (voir Économie). Elle doit scaler avec la progression du joueur — pas de montant fixe.
- La sortie du mini-jeu est **automatique** — pas de menu "Quitter". Le joueur est renvoyé vers le niveau précédent.

### Mini-jeux existants

**Runner** (levels techno — index 7)
- Course sur circuit. Un circuit par level à terme, dans l'esprit du level. Le near-miss et son combo n'existent que sur les circuits en mode `'laps'`.
- **Durée = durée du morceau du circuit.** Le chrono est lu sur l'horloge audio (`audioManager.getCurrentTime()`), jamais sur un `dt` accumulé : `dt` est clampé à 50 ms par frame dans main.js et décroche du morceau. Repli sur `duration` du circuit si l'audio ne démarre pas.
- Accès via NPC Directeur, pas de portail direct. Présent sur level1, level5, level7 et level4 ; prévu au levelAntenna avec tous les circuits découverts.

**Ajouter un circuit** — tout passe par `minigames/runner/circuits.js` (aucun import THREE, pour que director/levelManager/saveManager l'importent à bas coût) :
1. Une entrée dans `CIRCUITS` : `id`, `name`, `audio` (slug de `audio/cues/`), `mode` (`'laps'` ou `'spores'`), `par`, `duration` de repli, et `endLaps` si la course se termine à un nombre de tours.
2. Le morceau : un `audio/cues/<slug>.js` qui pointe vers `/audio/<nom>.mp3`, et le mp3 dans `public/audio/`. Sans lui la course tourne en silence et retombe sur `duration`.
3. Une entrée dans `LEVEL_CIRCUIT` (director.js) : index LEVELS[] → id de circuit.
4. Un `initTrackN`/`disposeTrackN` + son branchement dans `load()`/`unload()` de runner/index.js.
5. Un `makeDirector(<id>)` dans le level concerné.
Le menu du Directeur, les records et la sauvegarde suivent tout seuls.

> ⚠️ **`LEVEL_CIRCUIT` est actuellement faux.** Les niveaux ne sont pas rangés dans l'ordre de leur nom (`LEVELS = [level1, level4, level3, level2, level6, level5, level9, runner, …]`). Le circuit Océan est enregistré sur l'index 3 (level2, espace) au lieu de l'index 1 (level4, méduses) où vit réellement son Directeur. Conséquence : visiter le niveau des méduses ne débloque pas le circuit Océan dans la liste du levelAntenna. À corriger avant d'ajouter une ligne à cette table — et à revoir entièrement quand les index de niveaux passeront en constantes nommées.

**Modes de course** — champ `mode` dans `CIRCUITS` :
- `'laps'` — score = tours accomplis. Obstacles, near-miss, combo. Circuits Neon et Forêt.
- `'spores'` — score = spores ramassées, disputées avec les adversaires IA (`oceanSpores.js`). Circuit Océan.

**Course aux spores (circuit Océan)**
- Même distribution de rareté que le champ du level4 : `pickRandomSporeType()` exporté par `minigames/spores.js`. Ce qui est rare là-bas reste rare ici.
- La rareté détermine la distance à la trajectoire idéale et la hauteur (`TIER_LAT`/`TIER_Y`) : les légendaires demandent de sortir de la route ou de sauter. **Le placement encode la difficulté, pas des obstacles.**
- Spawn continu avec plafond (`MAX_ACTIVE`), **réparti sur tout le tracé et jamais calé devant le joueur**. Faire apparaître les spores devant lui donnait toute la récolte fraîche à celui qui mène : prendre la tête suffisait à tout rafler.
- **La créature chasse celui qui mène** (`FIRE_LEAD_K`) et vire au rouge quand elle te cible. Mener doit avoir un coût, sinon la course est jouée dès le premier dépassement.
- **Cinq tours, pas la durée du morceau** (`endLaps: 5`). Trois minutes à tourner sans que rien ne monte, c'est ce qui rendait le circuit interminable. La durée du morceau reste un garde-fou.
- Quatre adversaires, **sans PointLight** — un halo additif en `MeshBasicMaterial` à la place. Quatre lumières de plus feraient ramer (cf. CLAUDE.md). Élastique symétrique : ils ralentissent aussi quand ils mènent, pour que le peloton reste autour du joueur et que le contact arrive.
- **Le contact vole des spores.** Se mettre en travers sur un adversaire, ou arriver plus vite que lui, lui en prend ; sinon c'est lui qui prend.

**Pilotage** — `Shift` maintenu bascule en translation latérale : gauche/droite déplacent sans toucher au cap, et relâcher rend le virage normal. Ce n'est plus un dash ponctuel à cooldown. La vitesse de translation est un ratio de la vitesse max du joueur (`STRAFE_RATIO`), donc l'upgrade de vitesse générale élargit aussi le déplacement de côté. L'ancienne upgrade `lateralSpeed` a été supprimée : elle était vendue dans le shop sans être branchée nulle part, et faire dépendre le latéral de la vitesse générale la rendait redondante. Boost sur `=`, tir sur `ù` : on teste `e.key` avant `e.code`, car sur clavier français Apple le `=` n'est pas sur la touche physique que le standard appelle `Equal`.
- **Tir du joueur** (`ù`, bouton X manette) : touche un adversaire et lui fait lâcher des spores au sol, rattrapables par tout le monde. Le tir ne vole pas directement, il ouvre une opportunité.
- Les adversaires ramassent aussi, avec un rayon plus petit que celui du joueur.
- Un tir de la créature éparpille une part de la récolte derrière le joueur, rattrapable quelques secondes. Il ne coûte pas de vitesse — le score n'est pas en tours.
- La créature **plane devant le joueur** en calant sa vitesse sur la sienne. En orbite lointaine on ne la voyait jamais et les tirs semblaient venir de nulle part. Visée prédictive + cercle d'impact au sol.
- Retour visuel obligatoire sur tout transfert de spores : flash de l'adversaire, secousse caméra, flash du HUD. Sans ça le vol est invisible.
- **Récompense : le classement décide combien de spores on emporte, le joueur décide lesquelles.** Sans ce plafond une course rapporterait bien plus de spores que le champ, qui en donne ~2/minute. Les IA ne gardent rien, c'est purement de la course.

**Jauge de boost** (`boost.js`, tous circuits)
- Se remplit par paliers (`CHARGE_PER_PAD`) ; pleine, `=` (ou RT manette) déclenche un boost de quelques secondes qui pousse tout seul.
- **Une seule mécanique dans tout le jeu** : sur Neon et Forêt ce sont les plots de boost existants qui alimentent la jauge ; seul l'Océan reçoit des chargeurs dédiés (pastilles au sol, blanc-cyan, volontairement loin du langage visuel des spores et des tirs).
- **Le boost gagne tout contact** et vole plus de spores. C'est ce qui en fait un outil de jeu et pas juste un accélérateur : sans ça il n'aurait aucun sens sur un circuit dont le score est en spores.

**HUD de course** (`runner/hud.js`)
- **Ne passe pas par `createHudSlot`**, contrairement aux autres mini-jeux : il crée son propre calque plein écran sur `document.body`. Le conteneur partagé `#minigame-hud` est une colonne centrée en haut, or une course a besoin des quatre coins ; et son `transform` CSS fait qu'un `position:fixed` enfant s'ancre sur lui au lieu du viewport, donc on ne peut pas en sortir depuis l'intérieur.
- Disposition : tour + chrono en haut à droite, score en spores en haut au centre, vitesse en bas à droite, jauge de boost et rappels de touches en bas à gauche.
- Chaque groupe est posé sur un panneau sombre translucide avec ombre portée. Obligatoire : le texte doit rester lisible sur un ciel de coucher de soleil comme sur le fond bleu nuit de l'océan.
- Les flashs d'événement (choc, boost, ramassage) sont un **voile plein écran**, pas un fond de bloc : en pilotant, le regard est sur la piste, pas dans un coin du HUD.

**Score et récompense d'une course**
- Score natif dans l'unité du mode (tours ou spores) + meilleur tour. Records stockés par circuit dans un blob unique (`runner_records`), lus/écrits via `circuits.js`.
- **Performance normalisée** = `score natif / par` du circuit, plafonnée à `PERF_CAP`. Seule cette valeur alimente l'économie — elle rend comparables des tracés de longueurs très différentes (Neon 378 u, Océan 538 u, Forêt 1206 u) et borne le gain.
- Gain = `perf × combo × BASE_DATA_RATE × 1.5^dataRateLevel × (1 + RATE_PER_TX × transmissionCount)`. Indexé sur la progression réelle, **jamais sur la fortune** : un gain proportionnel au stock se réalimente lui-même sans fin.
- `par` est le seul bouton à tourner pour équilibrer un circuit.

**Caverne** (level drum and bass orientale — index 8)
- Collecte de gemmes pendant 60 secondes.
- 9 gemmes actives en permanence, 4 types (diamant 4pts → saphir 1pt).
- Reward : `score × candies × 0.015` — plus t'as de candies, plus la grotte rapporte.
- Entrée par portail depuis le désert (level 5), sortie automatique vers le désert.

**Sphère Rouge — NPC transverse (npc.js/makeRedBall)**
- Sonde de reconnaissance envoyée avant la reviabilisation du monde ; mise hors service depuis, elle erre de niveau en niveau. Clé de compréhension du scénario, disséminée à travers les niveaux.
- Présente sur level1, level4, level3, level2, level6, level5, level9, level7 (indices LEVELS[] 0,1,2,3,4,5,6,7 — voir levelManager.js). Pas encore sur levelAntenna (plateforme trop petite, bound=23 — race.js clampe ses cibles à ±60 indépendamment du bound actif) ni sur runner/level8 cave/levelRestaurant (arènes de mini-jeu fermées).
- Mini-jeu de course-poursuite (`minigames/race.js`, dialogue `E` → rester dans le cercle qui se déplace/accélère, sinon échec) : ne se déclenche que sur **level4 et level2** (`RACE_ENABLED_LEVELS = [1, 3]`, npc.js). Sur les autres niveaux elle parle mais ne lance rien. Réussite → passage au niveau de difficulté suivant + récompense candies.
- Réplique affichée par niveau : `SPHERE_ROUGE_LINES[levelIndex]` (dialogues.js) — passer `levelIndex` à `makeRedBall(x, z, levelIndex)`. Actuellement placeholder partout sauf level1/level4/level3/level2 ; la progression narrative (ce qu'elle raconte niveau après niveau) reste à écrire.
- `idle.js` : `markSphereLoreSeen(idx)` / `getSphereLoreStage()` trackent quels niveaux ont déjà été "racontés" (persisté dans la sauvegarde), pour gater du contenu futur (ex. révélation finale).
- **level6 (index 4) fait exception** : un morceau important du lore y est révélé, donc le dialogue linéaire habituel est remplacé par un vrai échange avec prompt (`npc.customOpen`, assigné dans level6.js) plutôt que le comportement par défaut d'`openDialogue()`. Logique de rendu dans `sphereRouge.js` (menu à boutons façon director.js) : affiche le texte de `SPHERE_ROUGE_LINES[4]` (dialogues.js), puis un choix Oui/Non — les deux mènent à la même réplique ("On en reparle."), c'est la question qui compte, pas la réponse du joueur.

**Observatoire** (levelAntenna — index 9) — tower defense. Nom joueur "Observatoire" ; le code (dossier `minigames/veillee/`, fonctions `isVeilleeMode`/`enterVeillee`/etc., objet `VEILLEE` dans dialogues.js) garde son nom d'origine "Veillée", non renommé pour éviter de toucher des dizaines de fichiers. Design complet dans `VEILLEE.md`, à lire avant d'y toucher.
- Code dans `2222/minigames/veillee/` : `index.js` (état de partie), `board.js` (nœuds), `enemies.js`, `towers.js`, `hud.js`. Textes joueur dans `dialogues.js` → `VEILLEE`.
- **Se joue en vue normale, personnage à pied.** Achat au menu de l'antenne, marche jusqu'à un nœud, pose avec E, amélioration avec E à côté de la tourelle. Jamais de caméra figée, jamais de clic.
- Le mode Veillée (`isVeilleeMode()`) est un état persistant : il affiche les nœuds et **remplace le menu de l'antenne** par un second menu (`#veillee-overlay`, antenna.js) qui contient les items du mini-jeu. Tab quitte la partie, les tourelles ne survivent pas.
- **Un menu ouvert met la vague en pause** (`isAntennaOverlayOpen()` / `isShopOpen`) — rien ne doit avancer dans le dos du joueur.
- Monnaie de partie : le **signal**, jamais la data. La data ne sert qu'à débloquer des types de tourelles. La difficulté suit le rang de Veillée (persisté dans la save), jamais les transmissions ni la fortune.
- **Tous les chiffres vivent dans `defs.js`**, module sans aucun import — comme `circuits.js` pour le runner. C'est ce qui permet au simulateur et à saveManager.js de le charger sans WebGL. Le tirage d'itinéraires (`routes.js`) suit la même règle.
- Les imports entre `veillee/index.js`, `antenna.js` et `levelAntenna.js` sont **circulaires** : ne jamais lire un binding importé au chargement du module (zone morte du `const`), seulement dans un corps de fonction.
- Les nombres lisibles par le simulateur (loot, rayon de révélation) vivent dans `defs.js`, pas dans les modules qui importent THREE : sans ça le simulateur mesure autre chose que le jeu.
- Une tourelle de soutien (Brouilleur, Torpilleur, Amplificateur, Capteur) achetée en 3e position coûte 15 à 20 points de victoire, la même en 6e revient à parité. Ce sont des achats tardifs, pas des tourelles faibles : ne pas « corriger » leurs prix sur cette base.
- **Ne jamais retoucher `defs.js` sans relancer `node scripts/veillee-sim.mjs`.** Le simulateur modélise le temps de trajet du personnage et compare trois compositions ; il a déjà rattrapé deux courbes cassées (budget qui ne suivait pas l'ajout d'un itinéraire, revenu par ennemi qui s'emballait avec les PV) et montré que les tourelles de soutien sont inutiles tant qu'il n'existe qu'un type d'ennemi.
- `towerStats()` dans `defs.js` est la **seule** source des statistiques effectives d'une tourelle (niveau + voie). Ne jamais recalculer des dégâts ou une portée ailleurs : l'affichage, le tir et l'équilibrage doivent lire la même fonction.
- Priorité de tir : l'ennemi **le plus avancé** à portée, pas le plus proche de la tourelle.
- Commandes propres au mode : **C maintenue** = vue d'ensemble (sans figer le personnage, elle réutilise les surcharges caméra de la vue de ville et restaure l'angle exact au relâchement), **Q** = sonar qui ne révèle que les tronçons déjà empruntés et proches, **E** = poser/améliorer, **espace** = lancer ou appeler la vague, **Tab** = quitter.
- `frustumCulled = false` sur l'InstancedMesh des ennemis : son culling se base sur la géométrie de base centrée à l'origine et ignore les positions d'instances, ce qui faisait disparaître toute la vague dès que la caméra bougeait.

**Memory** (level2 — Espace) : séquence à reproduire.
**Libérer les petits êtres captifs** (level2 — Espace) : interaction/collecte dans le niveau.
- Ces mini-jeux sont intégrés à l'exploration — pas de déclenchement explicite, pas d'écran de résultat séparé.

> D'autres mini-jeux d'exploration existent ou sont à venir dans d'autres niveaux. Ce fichier doit être mis à jour à chaque ajout.

---

## Règles techniques

### Instancing d'abord
Tout objet répété (arbres, barrières, herbe, gemmes décoratives) → `InstancedMesh`.  
Ne jamais faire `makeTree()` en boucle pour des dizaines d'arbres.

### PointLights — maximum 3 par niveau
Chaque `PointLight` calcule Phong sur tous les fragments dans son rayon, dans toutes les directions (pas de frustum culling). 5 PointLights dans un niveau = lag constaté. Grouper les objets pour partager une lumière.

### unload() — ne rien oublier
Tout ce qui est ajouté dans `load()` doit être nettoyé dans `unload()` :
```js
mesh.geometry.dispose();
mesh.material.dispose();
scene.remove(mesh);
occupiedPositions.length = 0;  // si le niveau en a utilisé
```
Pour les `Group` (ex: coffres), utiliser `group.traverse(c => { c.geometry?.dispose(); ... })`.

### Espaces fermés (caves, intérieurs)
Le skyMesh (sphère radius 210) est toujours visible à travers les murs. Pour un intérieur, zeroing complet dans `load()` :
```js
sun.intensity = 0; ambLight.intensity = 0; hemiLight.intensity = 0;
skyMesh.visible = false; sunDisc.visible = false; sunHalo.visible = false;
renderer.setClearColor(0x050200, 1);
```
Et guards dans `main.js` pour les systèmes qui tournent chaque frame (ex: `updateDayNight`).

### Imports dynamiques audio
```js
await import(/* @vite-ignore */ `./audio/cues/${slug}.js`);
```
Le commentaire `/* @vite-ignore */` est obligatoire — sans lui Vite tente d'analyser l'expression et génère des warnings.

### Pas de sur-abstraction
Trois lignes similaires valent mieux qu'un helper générique. Pas de classes, pas de systèmes pour des cas hypothétiques. Si un pattern n'est utilisé que dans un seul niveau, il reste dans ce niveau.

---

## Conventions de code

- **Pas de commentaires évidents** — seulement les WHY non-obvieux (contrainte cachée, workaround de bug).
- **Noms de variables courts** dans les loops locales (`a`, `r`, `s`, `i`) — c'est du Three.js géométrique, c'est la norme.
- **`rr(min, max)`** : random dans un range (importé de world.js).
- **`_dummy`** : Object3D partagé pour construire les matrices InstancedMesh — ne pas en créer un nouveau par niveau, importer celui de world.js.
