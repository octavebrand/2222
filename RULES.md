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
| 1 | level2.js | Espace |
| 2 | level3.js | Île de Madère |
| 3 | level4.js | Océan / méduses |
| 4 | level5.js | Ville futuriste |
| 5 | level6.js | Désert |
| 6 | level9.js | Île déserte (volcan, jungle, lagon) |
| 7 | level7.js | Lobby circuit (accès runner) |
| 8 | runner/index.js | Mini-jeu de course |
| 9 | level8.js | Caverne d'Ali Baba |
| 10 | levelAntenna.js | Antenne (hub narratif) |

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

## Économie (Candies)

- **Candies** : monnaie unique, affichée en haut à gauche.
- `addCandies(n)` : **toujours passer par cette fonction**. Elle applique automatiquement `activeMultiplier × (1 + runnerBonus)`.
- Ne jamais modifier directement `_candies` depuis un niveau.

### Sources de candies

| Source | Formule |
|---|---|
| Idle (passif) | `BASE_CANDY_RATE × 1.5^candyRateLevel × combo` |
| Runner (course) | Basé sur tours complétés + near-miss + vitesse |
| Caverne (collecte) | `score × getCandies() × 0.015` |

### Multiplicateurs
- `activeMultiplier` : multiplié en temps réel, affiché à l'écran.
- `runnerBonus` : calculé à partir des records de course, plafonné à +200%.
- Les deux s'appliquent via `addCandies()` — pas besoin de les gérer manuellement.

### Shop
- **Tab** : ouvre le shop principal (upgrades idle — sauts, dash, cubes, cosmétiques).
- Shop runner : accessible via le NPC Directeur en level7 → "Améliorations".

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
- Course sur circuit, plusieurs tours, near-miss combo.
- Revenus passifs calculés d'après les records.
- Accès via NPC Directeur (level 6), pas de portail direct.

**Caverne** (level drum and bass orientale — index 8)
- Collecte de gemmes pendant 60 secondes.
- 9 gemmes actives en permanence, 4 types (diamant 4pts → saphir 1pt).
- Reward : `score × candies × 0.015` — plus t'as de candies, plus la grotte rapporte.
- Entrée par portail depuis le désert (level 5), sortie automatique vers le désert.

**Sphère Rouge — course-poursuite (`minigames/race.js`, NPC transverse)**
- Sonde de reconnaissance envoyée avant la reviabilisation du monde ; mise hors service depuis, elle erre de niveau en niveau. Clé de compréhension du scénario, disséminée à travers les niveaux.
- Présente sur level1, level4, level3, level2, level6, level5, level9, level7 (indices LEVELS[] 0,1,2,3,4,5,6,7 — voir levelManager.js). Pas encore sur levelAntenna (plateforme trop petite, bound=23 — race.js clampe ses cibles à ±60 indépendamment du bound actif) ni sur runner/level8 cave/levelRestaurant (arènes de mini-jeu fermées).
- Dialogue (`E`) → mini-jeu : rester dans le cercle qui se déplace/accélère, sinon échec. Réussite → passage au niveau de difficulté suivant + récompense candies.
- Réplique affichée par niveau : `SPHERE_ROUGE_LINES[levelIndex]` (dialogues.js) — passer `levelIndex` à `makeRedBall(x, z, levelIndex)`. Actuellement placeholder partout sauf level1 ; la progression narrative (ce qu'elle raconte niveau après niveau) reste à écrire.
- `idle.js` : `markSphereLoreSeen(idx)` / `getSphereLoreStage()` trackent quels niveaux ont déjà été "racontés" (persisté dans la sauvegarde), pour gater du contenu futur (ex. révélation finale).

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
