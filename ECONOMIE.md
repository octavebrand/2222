# ÉCONOMIE — signal, data, mécano, capsules

Refonte décidée le 28/10/2026. L'argent avait perdu son sens depuis l'époque du cookie-clicker. Le jeu glisse vers un **RPG d'exploration sans combats (hors mini-jeux), avec des mini-jeux** : on récolte des matériaux, le mécano en fabrique des modules, et la data paie l'installation des modules et les capsules du shooter.

Les deux boards validées font référence pour les visuels et le détail :
- **Mécano** : claude.ai/artifact/7J5V95PN44xBdwNPGPM5pM. Matériaux, recettes, modules, jardin, PNJ, comptoir, écran, menu Tab, icônes, butin en 3D et cosmétiques. Les constructeurs three.js y sont réutilisables tels quels.
- **Capsules** : claude.ai/artifact/RkacqQoMMqBMwE3F98rtJC. Le gacha du shooter : règles, les 82 objets, la machine A, l'écran et les vignettes de costumes.

Les avis de l'utilisateur sont dans le db de chaque board (collection `avis`, lisible avec ArtifactData).

État : **phases 0 à 8 faites** : nettoyage, inventaire et menu Tab le 28/10, mécano, jardin, butin et capsules le 29/10, Observatoire le 30/10, nouveaux objets et cosmétiques le 02/11. Reste à recaler les prix en jouant.

---

## Vocabulaire (définitif)

- **Signal** : la jauge. Seuls le **sonar** et le **relevé photo** des montagnes la remplissent. C'est du lore pur.
- **Transmission** : envoie le signal. Elle joue une scène de l'histoire (T1 à T10) et verse en data ce qui a été recueilli.
- **Data** : l'argent. Les mini-jeux et les transmissions en donnent ; elle ne touche jamais le signal.
- **Matériaux** : trois familles, rangées dans l'inventaire.
  - **Organiques**, venus du jardin des spores (océan).
  - **Stellaires**, venus de l'Observatoire (antenne).
  - **Butin**, venu des mini-jeux (course et shooter).
- **Modules** : ce que fabrique le mécano. Ils se cumulent tous et **ne se voient pas sur la sonde**.
- **Cosmétiques** : peintures, traînées, cœurs. Fabriqués eux aussi chez le mécano, ce sont les seuls à se voir.
- **Capsules** : le gacha du shooter. Une capsule débloque un objet dans le pool des offrandes.

Ces mots s'emploient partout : textes, code, boards.

---

## Décisions verrouillées

À ne pas réintroduire :

- **Pas de shop principal.** Sont supprimés : les améliorations de l'antenne, le taux de data des courses, les multiplicateurs de data du jardin, le bonus de +35 % par transmission (`RATE_PER_TX`) et la boîte cadeau. Le concept de la boîte pourra servir ailleurs.
- **Les gains ne sont jamais indexés sur la fortune** ni sur le nombre de transmissions.
- **Seul le sonar (et le relevé photo) remplit le signal.** Ne donnent plus rien pour l'instant, ni signal ni data :
  - sauts et dashs ;
  - course-poursuite (race.js) ;
  - mini-jeux de l'espace ;
  - trésor du désert ;
  - récolte hors ligne ;
  - PNJ voleur des montagnes.
- **Pas de fouille du décor.** Les ressources viennent de lieux identifiés (jardin, Observatoire) ou d'activités (mini-jeux).
- **Quêtes et XP** : plus interdites depuis le 27/12 (« je n'aime pas les règles strictes »). Il n'y a pas d'XP pour l'instant ; les quêtes des PNJ sont prévues (PLATEAU.md). L'épinglage d'une recette a été essayé puis retiré (29/10, « ne me plaît pas tellement »).
- **Un seul mécano**, le même PNJ dans chaque niveau **à partir de l'océan**, avec son comptoir.
- **Butin ramassé à la main** (on l'abat, comme les fioles et les cœurs bleus), **gardé à la défaite**.
- **Capsules : la machine se vide.** Une boule tirée quitte la machine, donc **ni doublons ni pity**.
- **Le pacte (casino) reste tel quel.** Une roulette améliorée est prévue plus tard.
- **Les saves peuvent être rasées.**

---

## Ce que vaut la data

Chiffres une fois la phase 0 faite, sans améliorations de taux ni bonus de transmission. On estime une mission à environ 4 minutes, offrandes comprises.

| Source ou dépense | Data | En missions gagnées |
|---|---|---|
| Mission du shooter gagnée au par (`3 000 × perf × 1,5`) | 4 500 | 1 |
| Mission jouée très bien (perf plafonnée à 2) | 9 000 | 2 |
| Course au par (sans combo) | 5 000 | ≈ 1 |
| Sortie du restaurant au par | 3 000 | ⅔ |
| Toutes les transmissions du jeu | 20 000 à 30 000 | 5 à 7, une seule fois |
| **Machine à capsules entière** | **441 000** | **≈ 98 (6 h 30)** |
| **Mécano entier** (modules 505 400 + cosmétiques 126 500) | **632 000** | **≈ 140** |

Les transmissions rapportent peu au total. Chaque transmission demande ×1,5 de signal ; avec ≈ 27 000 de signal sur tous les sonars, on n'en fait que 4 ou 5. La data vient donc surtout des mini-jeux, et les deux grandes dépenses se répondent : la machine pour le shooter, le mécano pour l'exploration. Tous les prix sont **à recaler en jeu** (« ça changera peut-être en fonction de mon expérience »).

---

## Ordre de chantier

| Phase | Contenu | Dépend de |
|---|---|---|
| 0 | Nettoyage : supprimer les vieilles boucles, renommer la Veillée, réinitialiser l'économie des saves | — |
| 1 | Inventaire et matériaux : état, save, menu Tab (onglet Inventaire) | 0 |
| 2 | Mécano : PNJ, comptoir, écran, recettes, modules | 1 |
| 3 | Jardin : les combos donnent des matériaux, accélérateurs, effets | 1 |
| 4 | Butin : objets lâchés dans le shooter, carbone des courses | 1 |
| 5 | Capsules : machine, pool débloquable, onglet Collection | 0 |
| 6 | Les 31 nouveaux objets du shooter et leurs costumes | 5 (costumes : board d'abord) |
| 7 | Observatoire : récolte des matériaux stellaires | 1, et sa board |
| 8 | Cosmétiques, onglets Sonde et Walkman du menu Tab | 2 |

Les phases 3, 4 et 5 sont indépendantes une fois la 1 faite.

---

## Phase 0 — Nettoyage ✅ (28/10)

Faite, et testée en navigateur : nouvelle partie, dock (Musique, Paysage), menu de l'antenne (Transmission seule), effacement d'une save v3. Écarts avec le plan ci-dessous :
- **Vue FPS achetée** retirée (option `fps`, réticule `#crosshair`), puisque l'appareil photo et le shooter ont déjà la leur. **Zoom caméra** mis de côté : `cameraZoom` reste dans `upgrades`, mais plus rien ne le règle.
- **Danse** : un peu de data seulement (`DATA_PER_NOTE` 15 → 5, environ 500 à 800 par morceau), plus son inédit.
- **Save v4** : on efface tout, sans migration. Une save d'une autre version est supprimée au lancement.
- `shop.js` reste comme panneau du dock (onglets Musique et Paysage). `isShopOpen` garde son nom ; il signale « un panneau est ouvert » (dock ou table du jardin).
- **Jardin** : les combos `tokensMult` et `tokensGain` (et l'ancien repli « +50 % DATA ») ne donnent plus rien en attendant la phase 3. Leurs libellés sont vides à la table.
- **Voleur des montagnes** : le PNJ et ses répliques restent, mais le vol est retiré.
- **Tab** ne fait plus rien en exploration jusqu'à la phase 1 (menu Tab). Les bascules Wireframe, Vortex et Parapluie n'ont plus de bouton ; personne ne les possède avant le mécano.
- Textes retirés de `dialogues/common.js` : `dock.tabShop`, `offlineHarvest`, `giftBoxOpened`. Renommés dans `dialogues/antenna.js` (bloc `VEILLEE`) : `menuTitle`, `quitHint`, `endWin`, `lootFragment`.

**À supprimer**
- **Shop principal** :
  - `shop.js` (ouvert avec Tab) ;
  - l'onglet boutique du dock (`jukebox.js`) ;
  - les cartes Boutique et Améliorations de `antenna.js` ;
  - `getUpgradePrice`, `buyUpgrade`, `BASE_PRICES` et `antShopDiscountLevel` dans `idle.js`.
- **Améliorations de l'antenne** : `antTxLevel` (dans `transmit()`), `antSignalLevel` (dans `addData`/`addDataPassive`), `offlineCapLevel` et `applyOfflineHarvest` (avec leur appel dans `saveManager.js`).
- **Taux de data** : `dataRateLevel` et `RATE_PER_TX` dans :
  - `minigames/runner/index.js` ;
  - `minigames/islandShooter/index.js` ;
  - `minigames/sortie.js` ;
  - `levels/cave.js` ;
  - `minigames/dance.js`.
- **Jardin** :
  - les récompenses `tokensMult` et `tokensGain` de `COMBOS` (`minigames/spores.js`), remplacées en phase 3 ;
  - `_sporeMult` et `activeMultiplier`/`getMultiplicateur` (le multiplicateur temporaire du jardin), qui tombent avec elles.
- **Boîte cadeau** : `GIFT_*`, `rollGiftOffer`, `openGiftBox` et le reste dans `idle.js`, plus son état dans `saveManager.js` et ses textes dans `dialogues/common.js`.
- **Directeur de course** : l'entrée Améliorations (`director.js`, `onShop` vers `openRunnerShop`) et `minigames/runner/shop.js`.
  - Les upgrades de course (`startSpeedLevel`, `runnerSpeed`, `shieldRuns`) restent à 0 : leurs modules (Démarreur, Turbine, Bouclier) sont **en attente** avec le développement de la course.
- **Sources de signal hors sonar** :
  - `player.js` (`addData(1)` aux sauts et aux dashs) ;
  - `minigames/race.js`, `wireframe.js`, `avoid.js` (`catch.js` et `memory.js` supprimés le 13/11, PLANETARIUM.md) ;
  - `levels/space.js` (bonbons) ;
  - `levels/mountains.js` (+300 et le voleur qui prend 25 %) ;
  - `levels/desert.js` (trésor).
  - **On garde** `sonar.js` et `photo.js`.

**À garder, obtenu autrement ensuite**
- `extraJumps`, `dashCooldownLevel` et `glide` (repris par les modules Jump, Speed et Planeur), `wireframe`, `vortexFloor`, `timeWatch` et `rainUmbrella`.
- Le prologue (saut et vitesse au niveau 10 et planeur prêtés, perdus à la plongée de l'océan) reste tel quel. Les modules les font regagner.
- Tant que le mécano n'existe pas, ces champs restent à 0, comme après la plongée.

**Renommer la Veillée**
- L'ancien tower defense s'appelait « Observatoire » côté joueur. Il redevient **« Veillée »** pour libérer le nom.
- Les textes sont dans `dialogues/antenna.js` (bloc `VEILLEE` : `menuTitle`, `endWin`, `quitHint`, `lootFragment`…). L'utilisateur édite ses fichiers de dialogues en parallèle : **lui signaler les clés touchées**.
- Le titre « Observatoire » écrit en dur dans `antenna.js` (`#veillee-title`) part dans les dialogues.
- Le titre de VEILLEE.md change aussi.
- Le code `minigames/veillee/` ne change pas et reste de côté (sans doute coupé plus tard).

**Save**
- Réinitialiser l'économie (data, upgrades, boîte cadeau, jauge si besoin) en gardant la progression de l'histoire : niveaux, lore, sonars, records.
- Un numéro de version de save suffit.

**Docs**
- Mettre à jour la section Économie de CLAUDE.md (la formule de gain cite encore `dataRateLevel` et les transmissions), RULES.md et la mémoire `economy_redesign` (en partie caduque).

**Test** : partie neuve et save existante. Ni Tab-boutique, ni carte Améliorations, ni boîte cadeau. Une transmission paie exactement la jauge. Une mission du shooter gagnée au par paie 4 500.

---

## Phase 1 — Inventaire et matériaux ✅ (28/10)

Faite, et testée en navigateur : le menu s'ouvre et se ferme avec Tab, les matériaux sont rangés par famille avec leur provenance au clic, l'inventaire est sauvegardé, et la spirale libère son contexte WebGL à chaque fermeture.
- **Code** : `inventory.js` (`MATERIALS`, `getMaterial`, `addMaterial`, `hasMaterials`/`spendMaterials` sur une recette `{ id: n }`, save) et `tabMenu.js` (menu, icônes de la board, `materialIcon`). Textes : `INVENTORY` dans `dialogues/common.js`.
- **Tab** ouvre le menu en exploration, sauf en course, pendant une cinématique, une danse, un dialogue ou quand un autre menu du registre de la manette est ouvert (`isAnyMenuOpen`, player.js). Le bouton Start de la manette envoie Tab.
- **Un seul onglet pour l'instant** (Inventaire) : Sonde et Walkman arrivent en phase 8.
- **Repoussé en phase 2**, parce que les recettes n'existent pas encore : la recette épinglée, la ligne « sert à… » des matériaux, et les ingrédients de départ donnés par le mécano et la Sphère rouge.
- **Dev** : un bouton « + matériaux » remplit l'inventaire au hasard.
- Les matériaux viennent du jardin (phase 3), du butin du shooter (phase 4) et de l'Observatoire (phase 7).


**Les 13 matériaux.** Les ids de la board (`resine`, `fibre`, `huile`…) sont d'anciens noms de travail : ne pas les reprendre.

| id (proposé) | Nom | Famille | Rareté | D'où |
|---|---|---|---|---|
| `macrospore` | Macrospore | organique | commune | combos de spores communes (Éther, Ombre, Braise, Mousse), pousse en quelques minutes |
| `bacterie` | Bactérie simple | organique | peu commune | combos avec Rosée ou Verdure |
| `bacterieComplexe` | Bactérie complexe | organique | rare | combos avec Cristal ou Abyssal |
| `megabacterie` | Megabactérie | organique | très rare | combos avec Aurore, Néant, Éden ou Abîme (pousses d'une heure) |
| `neutrinos` | Neutrinos | stellaire | commune | sources proches, ≈ 1 h |
| `matiereNoire` | Matière noire | stellaire | peu commune | mi-distance, quelques heures |
| `antimatiere` | Antimatière | stellaire | rare | sources lointaines, 24 h |
| `carbone` | Carbone | butin | — | courses, selon la performance à l'arrivée |
| `ferraille` | Ferraille | butin | — | shooter, Marée haute (l'hélico en lâche beaucoup) |
| `pixel` | Pixel | butin | — | shooter, Le donjon (le dragon) |
| `circuit` | Circuit | butin | — | shooter, Le grand show (la soucoupe) |
| `ivoire` | Ivoire | butin | — | shooter, L'ère glaciaire (le mammouth) |
| `nacre` | Nacre | butin | — | shooter, Le grand large (la méduse reine) |

**Icônes** (board du mécano, planche d'icônes) :
- les organiques vont **du froid au chaud** pour marquer la puissance : Macrospore bleu, Bactérie simple vert d'eau, Bactérie complexe ambre, Megabactérie rouge ;
- l'Antimatière est un atome à deux orbites ;
- l'Ivoire est une dent.

**État et save**
- Un module `inventory.js` (compteurs par matériau, add/spend/has) et sa clé dans `saveManager.js`.
- Une seule recette épinglée (retirée le 29/10).

**Menu Tab**
- Tab ouvre le menu en exploration (le shop principal ne prend plus la touche). Il a trois onglets : **Sonde**, **Inventaire**, **Walkman**. Maquette validée sur la board du mécano.
- **Inventaire** : les matériaux groupés par famille, la recette épinglée en tête.
- **Sonde** et **Walkman** arrivent en phase 8.
- Dans les mini-jeux, Tab garde son rôle actuel (quitter, etc.).

**Départ** : la première rencontre du mécano donne quelques petits ingrédients et le Jump module I. La Sphère rouge en donne aussi. Rien n'est bloquant : le jardin pousse vite, et l'antenne est accessible pour l'Observatoire.

**Textes** : noms des matériaux, libellés du menu, répliques du mécano, dans `dialogues/` (common.js pour l'interface, `<niveau>.js` pour le mécano). En placeholder, l'utilisateur réécrit.

---

## Phase 2 — Mécano ✅ (29/10)

Faite, et testée en navigateur dans les six niveaux :
- **Code** : `mecano.js`, `mecanoMesh.js`, textes `MECANO` dans `dialogues/common.js` (placeholders).
- **Rencontre** : stand placé dans océan, île, montagnes (`randStream('mecano')`), espace, désert et ville, au plus plat des emplacements libres. Sur l'île, il évite le sable mouillé et les rochers ; la seule jungle n'avait pas de replat.
- **Collision** : une boîte alignée sur les axes (le comptoir est tourné au quart de tour près vers le spawn), retirée au déchargement (`removeCollider`, ajouté à collision.js).
- **Première rencontre** : Jump module I installé, 6 Macrospore et 4 Bactérie simple. **Sphère rouge** : 3 Macrospore et 2 Bactérie simple à la première conversation dans chaque niveau.
- **Écran** : onglets Modules / Outils / Cosmétiques. Entrée installe, ← → changent d'onglet, **E ferme** (comme il a ouvert, retour du 29/10), Tab et Échap aussi ; le clavier est capturé tant qu'il est ouvert. Il est fermé pendant le mode de tir.
- **Pas encore de recette** (cartes « recette à venir ») : Lampe, Walkman, Objectifs, Filtres, Peintures, Traînées, Cœur (phase 8).
- **Planeur +** codé dans player.js (`upgrades.glidePlus`) : en planant, l'élan remonte pendant 2 s, une fois par saut. Il demande le Planeur.
- **Bascules** dans l'onglet Sonde du menu Tab : Wireframe et Vortex (ON/OFF), Parapluie (INVERSER, ferme le menu). Installer Wireframe ou Vortex les allume.
- **Recette épinglée** : faite, puis **retirée le 29/10** à la demande de l'utilisateur (bouton, touche P, HUD et bloc de l'inventaire).
- L'Horloge (T) est coupée pendant le mode de tir.


**PNJ et comptoir**
- **Mécano `mecanoA6`** : bidon jaune sur roue, tête crème avec antenne, yeux plats dans un tour de lunettes complet, spirale sur le corps.
- **Comptoir `standA4`** : comptoir crème, enseigne spirale violette, auvent violet à la spirale, bandes lumineuses turquoise, bazar sur le comptoir.
- Constructeurs à porter depuis la board.
- **Présent dans chaque niveau à partir de l'océan, dans l'ordre de l'histoire** : océan, île, montagnes, espace, désert, ville.
  - Placement par `isFreeSpot` puis `occupiedPositions`.
  - Dans les niveaux à graine, un `randStream('mecano')` dédié.

**Écran**
- Mise en page du dock, police Press Start 2P (`main.js` force `font-press` partout), spirale du lobby du shooter en fond (shader d'`introVortex.js`, réglages du lobby).
- Onglets **Modules / Outils / Cosmétiques**.
- Chaque recette montre ce qu'on possède et ce qu'il faut, avec la source de chaque matériau. Un bouton épingle la recette.
- Fabriquer consomme les matériaux et la data d'installation.

**Modules** (recette + data d'installation)

| Module | Niveaux | Effet | Statut |
|---|---|---|---|
| Jump module | I à X | +1 saut par niveau | existe (`extraJumps`) |
| Speed module | I à X | sprint et dash qui recharge plus vite | existe (`dashCooldownLevel`) |
| Planeur | un seul | planer en maintenant le saut | existe (`glide`) |
| Planeur + | un seul | en planant, reprendre de l'altitude 2 s | à coder |
| Horloge | un seul | T maintenue : le temps file ×5 ; coupée en mission | existe (`timeWatch`) |
| Parapluie | un seul | inverse la pluie du niveau | existe (`rainUmbrella`) |
| Wireframe | un seul | le monde en fil de fer, à basculer | existe |
| Vortex | un seul | la spirale violette au sol, à basculer | existe (`vortexFloor`) |
| Parabole | I à III | portée de l'Observatoire : sources plus lointaines, matériaux plus rares | fait (30/10) |
| Démarreur, Turbine, Bouclier de course | — | modules de course | **en attente** |

Les modules de mouvement comptent aussi dans le shooter (déjà le cas pour `extraJumps`, `dashCooldownLevel` et `glide`).

| Niveau | Jump module | Speed module | Data |
|---|---|---|---|
| I | Macrospore 4 (offert à la rencontre) | Macrospore 3, Bactérie simple 3 | 600 |
| II | Macrospore 6 | Bactérie simple 5 | 1 200 |
| III | Macrospore 8, Bactérie simple 2 | Bactérie simple 6, Macrospore 4 | 2 000 |
| IV | Macrospore 8, Ivoire 4 | Bactérie complexe 3, Carbone 6 | 3 500 |
| V | Macrospore 10, Ivoire 6 | Bactérie complexe 4, Carbone 8 | 5 000 |
| VI | Bactérie complexe 3, Ivoire 8 | Bactérie complexe 5, Carbone 6, Ferraille 6 | 7 000 |
| VII | Macrospore 12, Ivoire 10, Neutrinos 4 | Bactérie complexe 6, Ferraille 12, Neutrinos 4 | 10 000 |
| VIII | Bactérie complexe 5, Ivoire 12, Neutrinos 6 | Bactérie complexe 7, Ferraille 14, Neutrinos 6 | 14 000 |
| IX | Megabactérie 2, Ivoire 14, Matière noire 3 | Megabactérie 2, Ferraille 16, Matière noire 3 | 19 000 |
| X | Megabactérie 4, Ivoire 18, Matière noire 4, Antimatière 1 | Megabactérie 4, Ferraille 20, Matière noire 4, Antimatière 1 | 25 000 |

| Module | Recette | Data |
|---|---|---|
| Planeur | Bactérie simple 6 | 800 |
| Planeur + | Bactérie simple 8, Nacre 8, Neutrinos 6 | 12 000 |
| Horloge | Megabactérie 3, Pixel 12, Antimatière 2 | 30 000 |
| Parapluie | Bactérie simple 12, Nacre 12, Matière noire 2 | 25 000 |
| Wireframe | Pixel 40, Circuit 30, Antimatière 3 | 120 000 |
| Vortex | Neutrinos 30, Megabactérie 6, Matière noire 6, Antimatière 3 | 120 000 |
| Parabole I / II / III | Neutrinos 6 / Matière noire 4, Circuit 6 / Antimatière 2, Circuit 10, Megabactérie 3 | 2 000 / 6 000 / 15 000 |

Les **bascules** (Wireframe, Vortex, Parapluie) se règlent dans l'onglet Sonde du menu Tab, plus dans un shop.

**L'utilisateur veut plus de choses à fabriquer**, une carotte pour farmer. Les cosmétiques (phase 8) en sont la première série. Idées retenues pour plus tard :
- objectifs et filtres photo ;
- une lampe (halo autour de la sonde, qui compte dans les 3 lumières par niveau) ;
- une balise de retour ;
- le Walkman, qui passe dans le menu Tab.

---

## Phase 3 — Jardin des spores ✅ (29/10)

Faite, et testée en navigateur (culture, mûrissement, récolte, effets) :
- **Matières** : les 72 combos qui donnaient data ou signal donnent des matières, et les combos non listés aussi. Chaque spore du combo donne la matière de sa rareté : communes → Macrospore, Rosée/Verdure → Bactérie simple, Cristal/Abyssal → Bactérie complexe (2 unités chacune), très rares et légendaires → Megabactérie (1). Calculé à la plantation (`_matterFor`), affiché sur la culture.
- **Accélérateurs** : trois combos (`'0,0'` 25 %, `'1,2,3'` 40 %, `'0,7,8'` 100 %) font gagner aux autres cultures en cours cette part de ce qu'il leur reste. Le bouton d'accélération existant (5 communes, −20 %) reste.
- **Effets** (`gardenFx.js`, minuteries `activateGardenFx` dans idle.js, textes `GARDEN` dans dialogues/ocean.js) :
  - gravité lunaire `'0,1,4'` 5 min et `'4,10'` 15 min (gravité ×0,35) ;
  - mini-sonde `'1,2,5'` et sonde géante `'3,4,5'` (taille ×0,5 / ×2, la physique ne change pas ; elles s'excluent) ;
  - lucioles `'0,3,4'`, arc-en-ciel `'0,4,5'` (le brouillard change de teinte), pluie de pétales `'1,5,6'` ;
  - spores ×2 `'0,2,6'`, ×3 `'4,5,6'`, ×5 `'8,9'` (plus de spores flottantes, plus vite).
- **Exploration seulement** : vitesse, saut, gravité et taille sont ignorés en mission (`_shooterView`, player.js) ; lucioles, pétales et teintes sont coupés pendant le mode de tir et en course. Les effets en cours s'affichent sous la jauge avec leur minuterie.
- **Brume colorée** (`worldFx`, déjà là) : le ciel réécrivait le brouillard à chaque image, l'effet ne se voyait pas. Elle passe désormais par gardenFx, après le ciel.
- **Bonus de signal** : retiré (le plan l'avait écarté).
- **Retours de la board du jardin** (claude.ai/artifact/NELDPykq6VFFpLqQt4eVUj, 29/10) : matières, quantités (« à voir en jeu »), accélérateurs, effets, spores rares et emplacements validés. **Vitesse et saut réduits à 3 combos chacun** (Braise = vitesse, Mousse = saut) : les 11 combos bon marché deviennent des matières à récolte doublée (`mult: 2`), les 10 combos rares des effets en double et 4 accélérateurs. Il reste 69 combos de matières, 16 d'effets, 7 accélérateurs.
- **Idée à faire après les phases 4 et 5 : des indices.** L'utilisateur veut aider le joueur à trouver les combos (« certains PNJ qui donnent des recettes »). Proposé : chaque créature-hôte souffle une recette non découverte par jour réel, affichée avec un « ? » dans les découvertes jusqu'à la plantation, les combos rares d'abord.


Le jardin reste et garde beaucoup de combinaisons. Dans `COMBOS` (`minigames/spores.js`), on remplace `tokensMult` et `tokensGain` par :

- **Matières** : des organiques selon la rareté des spores du combo (table de la phase 1). Les combos rares en donnent plusieurs.
- **Accélérateurs de pousse** : une récolte qui fait mûrir plus vite les autres plants.
- **Spores rares** (`sporeRare`) : une spore d'un rang supérieur, pour tenter les combos rares. Existe déjà.
- **Effets**, **en exploration seulement**, jamais en mission :
  - déjà là : vitesse (`speedBuff`), saut (`jumpBuff`), brouillard coloré (`worldFx`) ;
  - nouveaux : **gravité lunaire**, **mini-sonde**, **sonde géante**, **lucioles**, **arc-en-ciel** (le brouillard change de couleur en boucle), **pluie de pétales**, **spores ×2 / ×3 / ×5** dans l'océan (×5 le plus rare).
- **Refusés** : rebond, patinoire, ralenti, tempo, nuit éclair, écho. Le bonus de signal est retiré.

---

## Phase 4 — Butin ✅ (29/10)

Faite, et testée en navigateur (Marée haute : chute, affichage, ramassage, inventaire) :
- **Shooter** (`minigames/islandShooter/loot.js`) : Marée haute → Ferraille, Le donjon → Pixel, Le grand show → Circuit, L'ère glaciaire → Ivoire, Le grand large → Nacre. **Les Totems (mission 3) n'ont pas de matériau**, et les futures missions n'en auront pas forcément (décision du 29/10). Plus tard : trouver de nouveaux matériaux, et surtout à quoi ils servent.
- Tout ennemi abattu (au sol, drones et oiseaux, sous-marins et méduses) a **10 %** de chances d'en lâcher un ; un boss en lâche **de 3 à 6**, éparpillés (retour du 29/10, 20 % et 8 au départ). Le butin flotte 14 s (il clignote les 3 dernières), on l'abat pour le ramasser (l'Aimant, qui l'attirait, a été retiré le 09/11). Crédité tout de suite, donc gardé à la défaite. Ligne « butin » au bilan.
- Modèles de la board (écrou, cubes, puce, dent, coquillage strié recto verso), en orange de famille, fusionnés par couleur : deux appels de dessin.
- **Cœurs rouges et bleus** en vrais cœurs (`units.js`), qui tournent sur eux-mêmes.
- **Courses** : `perf × 6` Carbone à l'arrivée (6 au par, 12 au plafond, rien en cas de défaite), affiché sur l'écran de résultat. Pas encore sur l'écran de la course aux spores de l'océan, mais crédité.
- Le Filet de pêche (butin ×2) viendra avec les nouveaux objets (phase 6).


**Shooter**
- Chaque mission a son matériau (table de la phase 1).
- Les ennemis le lâchent comme les fioles et les cœurs bleus : il flotte au-dessus du sol et on l'abat pour le ramasser. Les boss en lâchent beaucoup.
- Gardé à la défaite.
- **Modèles 3D** validés sur la board du mécano, en orange de famille :
  - un écrou pour la ferraille ;
  - des cubes pour le pixel ;
  - une puce pour le circuit ;
  - une dent pour l'ivoire ;
  - un coquillage strié recto verso pour la nacre.
- Par la même occasion, le **cœur bleu en forme de vrai cœur** (aujourd'hui un octaèdre, `units.js`).
- L'objet **Filet de pêche** double le butin.

**Course** : du carbone à l'arrivée, selon la performance.

---

## Phase 5 — Machine à capsules ✅ (29/10)

Faite, et testée en navigateur (machine sur la plage, écran, tirage ×10, déblocage aux offrandes, fermeture avec E) :
- **Code** : `minigames/islandShooter/capsules.js` (boules, tirage, prix, bannière, écran, vignettes), `capsuleMachine.js` (3D de la machine A, capsules instanciées), textes `CAPSULES` dans `dialogues/island.js`. Boules tirées sauvegardées avec l'inventaire (`drawn`).
- **Déblocage** : `_allowed` (items.js) laisse passer le pool de départ, les boules tirées et les maudits (carte voilée). En mode Exploration, tout est débloqué.
- **Rangs revus** : Ombre et Visée laser légendaires (w 0,5), Glitch maudit, Double tranchant peu commun (w 2), Longue-vue à +25 %.
- **Pour l'instant 35 boules** (les objets existants) ; les 31 nouveaux de la phase 6 les porteront à 63. Le prix se calcule sur le nombre total de boules : 2 000 la première, 12 000 la dernière.
- **Écran** : bannière de la semaine réelle (une rare, deux peu communes, tirées d'une graine de la semaine, barrées une fois tirées), chances de chaque rareté pour la prochaine boule, ×1 et ×10, résultats, collection par rareté avec le costume de chaque objet (silhouette s'il est encore dans la machine), **bulle au survol** près du curseur (nom, rareté, texte complet). **Entrée tire, E ferme** (comme le mécano), Tab et Échap aussi.
- **Lobby de la radio** : un bouton « collection » ouvre l'écran, qui ramène au lobby en se fermant.
- **Retours du 29/10** : machine posée à la place choisie en jeu (`x -4,7 ; z 83,2`, cap 2,33, levels/island.js), agrandie ×1,5 (×1,8 au total) ; bulle de verre plus présente (teinte, liseré, deux reflets) ; **petite fenêtre d'abord** devant la machine (tirer une boule avec son prix, collection, retour ; la boule tirée s'y ouvre), le grand écran ne vient qu'avec « collection » et ramène à la petite fenêtre en se fermant.
- **PNJ le plus proche** : la touche E visait le premier PNJ à portée de la liste, donc la radio avant la machine (3,2 u d'écart) ; elle vise désormais le plus proche (npc.js).


**Règles**
- **Pool de départ (16 objets)** : owl, heart, shield2, feather, overdrive, scope, sap, magnet, stone, fin, flint, bone, periscope, et les nouveaux crab, walrus, albatross. Tout le reste sort de la machine.
- **Une boule par objet**, et **une seule boule (rare) par ensemble**, qui débloque toutes ses pièces : Éclipse = sun et moon, Dragon = les trois écailles. **63 boules** quand les 31 nouveaux objets existent.
- **Tirage sans remise, pondéré** : commun 6, peu commun 4, rare 2, légendaire 1. Avec 7 légendaires, on en tire un dans les dix premières capsules environ une fois sur trois ; le premier arrive en moyenne vers la 18e capsule.
- **Prix qui monte avec le nombre de boules tirées** : `2 000 + 10 000 × k / (N − 1)`, arrondi à 100 (2 000 la première, 12 000 la dernière, 441 000 en tout). Par dix : le prix des dix suivantes, moins 10 %. S'il en reste moins de dix, « les n dernières » sans remise.
- **Bannière** :
  - trois boules restantes (une rare, deux peu communes), avec un poids ×2 ;
  - elle change chaque **semaine réelle**, tirée d'une graine de la semaine ;
  - une boule de la bannière déjà tirée reste barrée jusqu'à la semaine suivante.
- **Machine vide** : rien de prévu (« on verra »). Afficher « collection complète ».

**Branchement**
- `items.js` filtre déjà le pool par `_allowed(id)` (pour `G.banItems`). Il suffit d'y ajouter « débloqué ».
- Ce qui ne change pas :
  - la carte voilée et le pacte ne tirent que parmi les objets débloqués ;
  - les objets maudits restent toujours possibles sur la carte voilée ;
  - les synergies se découvrent en partie.
- La rareté est aussi le poids aux offrandes : commun 3, peu commun 2, rare 1, **légendaire 0,5** (nouveau).

**Lieu et écran**
- La machine est posée sur la plage de l'île, à côté de la radio (`levels/island.js`, `makeRadio`) ; E pour l'ouvrir. Le lobby de la radio (`lobby.js`) gagne un onglet **Collection**.
- **Machine A** de la board (gachapon : socle violet à la spirale, façade crème, manivelle, bulle de verre pleine de capsules), **agrandie ×1,2**.
- **Écran**, comme la maquette validée :
  - Press Start 2P, spirale du lobby en fond ;
  - boutons ×1 et ×10 avec le prix courant ;
  - bannière ;
  - « machine n/63 boules » et chance de chaque rareté pour la prochaine boule ;
  - résultats, puis collection rangée par rareté.
- **Chaque objet est dessiné par son costume** : `dress([id])` de `costumes.js`, rendu une fois en vignette. Un objet encore dans la machine apparaît en silhouette.
- **La description de l'objet s'affiche au survol** (dernière note de l'utilisateur). Dans la maquette, le bandeau était trop loin de la collection : en jeu, une bulle à côté du curseur.
- Save : la liste des boules tirées.

---

## Phase 6 — Les objets du shooter (82)

**Changements sur les objets existants** (`items.js`, textes dans `dialogues/island.js`)

| Objet | Changement |
|---|---|
| Ombre (`shadow`) | devient légendaire (w 0,5) |
| Visée laser (`laser`) | légendaire (w 0,5) |
| Glitch (`glitch`) | devient **maudit** (`veiled`), carte voilée seulement |
| Trou noir (`hole`), Œil du cyclope (`cyclops`) | restent rares (étaient prévus légendaires) ; texte du cyclope à clarifier : un seul verrou par salve, mais ce missile frappe ×5 et traverse tout ce qui est derrière |
| Double tranchant (`twin`) | rare → peu commun (w 2) |
| Longue-vue (`scope`) | portée +60 % → **+25 %** (`range: 1.25`) |

**31 nouveaux objets**, tous validés. Rareté entre parenthèses : c = commun, u = peu commun, r = rare, l = légendaire.

- **Verrous**
  - Griffe de crabe (c, départ) : +1 verrou par salve, +1 cœur bleu.
  - Mille-pattes (c) : +2 verrous par salve, mais tu cours 10 % moins vite.
  - Dent de morse (c, départ) : +1 verrou sur un même ennemi, dégâts +10 %.
  - Oursin (u) : +1 verrou par salve, +1 sur un même ennemi.
  - Étoile de mer (u) : +1 verrou par salve par cœur manquant.
  - Bernard-l'ermite (u) : +1 verrou par vague finie sans coup reçu (jusqu'à +3) ; un coup les fait perdre.
  - Gros poisson (u) : les gros ennemis prennent +4 verrous.
  - Trident (r) : +2 verrous par salve, portée +30 %.
  - Requin-marteau (r) : +2 verrous sur un même ennemi, verrouillage 20 % plus rapide.
- **Portée et vitesse**
  - Plume d'albatros (c, départ) : portée +15 %, tu cours 15 % plus vite.
  - Lunette de pirate (c) : portée +30 %, mais verrouillage 10 % plus lent.
  - Colibri (c) : verrouillage 25 % plus rapide, tu cours 10 % plus vite, +1 cœur bleu.
  - Jumelles (u) : portée +30 %, +1 verrou par salve.
  - Radar (u, ex-Mât de vigie, renommé sur la board le 02/11) : portée +25 %, doublée tant que les cœurs sont pleins.
  - Phare (r) : portée +40 %, réticule plus large.
- **Dégâts et cœurs**
  - Piment (c) : dégâts +30 %.
  - Obsidienne (u) : dégâts +50 %, mais portée −20 %.
  - Carapace de tortue (u) : +1 cœur, +1 cœur bleu.
  - Bouée (u) : au dernier cœur, 3 cœurs bleus d'un coup (une fois par mission) ; son costume disparaît une fois l'effet joué.
- **Originaux**
  - Boussole (c) : le réticule glisse vers l'ennemi le plus proche.
  - Tirelire (c) : data de fin de mission +25 %.
  - Méduse (u) : un ennemi verrouillé avance deux fois moins vite jusqu'à l'impact.
  - Œuf de tortue (u) : éclot au bout de 3 vagues en objet rare (80 %) ou légendaire (20 %).
  - Filet de pêche (u) : butin en double.
  - Lucioles (r) : deux lucioles verrouillent chacune l'ennemi le plus proche à chaque salve.
  - Sonar (r) : chaque coup reçu lance une onde qui verrouille tout ce qu'elle touche (salve offerte).
- **Légendaires**
  - Couronne du roi crabe : +3 verrous par salve, +2 sur un même ennemi, portée +30 %.
  - Plume de phénix : la première fois à zéro cœur, renaissance avec tous ses cœurs (une fois par mission).
  - Sablier : chaque salve pleine ralentit tout le reste **3 s** ; la sonde garde sa vitesse.
  - Baleine : toutes les 30 s, traverse le terrain et engloutit les ennemis sur son passage.
  - Masque d'or : les effets des objets communs comptent double.

**Refusés** : Cassette, Métronome.

**Costumes**
- Chaque nouvel objet a besoin du sien : d'abord sur la board des costumes (claude.ai/artifact/4ESePruvYBUnC1ATfrQUH9), puis dans `COST` (`costumes.js`).
- Style : simples, ronds, façon jouet.
- 02/11 : les 31 costumes sont validés sur la board (Radar, Phare réduit à sa lumière, Carapace en petit dôme, Boussole, Trident et Méduse redimensionnés). Les objets en orbite ont chacun leur couloir (hauteur et inclinaison selon leur rang, `dress`) pour ne pas se traverser : à reporter dans `costumes.js`.

**Fait le 02/11** (`items.js`, `effects.js`, `combat.js`, `lockon.js`, `index.js`, `loot.js`, `costumes.js`, textes dans `dialogues/island.js`) :
- Les 31 objets sont en jeu avec leur costume ; Griffe de crabe, Dent de morse et Plume d'albatros sont dans le pool de départ (`capsules.js`), les autres sortent de la machine à capsules.
- Choix faits en codant :
  - Radar : la portée passe de +25 % à +50 % tant que les cœurs sont pleins.
  - Gros ennemis (Gros poisson, Baleine) : les lourds (coque d'au moins 4), les champions coriaces, les bateaux, les boss.
  - La Baleine avale tout ce qu'elle croise, sauf le boss qui prend six missiles de dégâts. Elle traverse le regard de côté, à travers les ennemis qu'on a devant soi.
  - Masque d'or : il double les effets des objets communs, malus compris (Mille-pattes : vitesse 0,9 × 0,9). Il ne double pas les cœurs ni les cœurs bleus donnés au ramassage.
  - Lucioles et Sonar tirent des missiles (« verrouillent » dans le plan) : deux sur les plus proches à chaque salve ; un sur chaque ennemi à 18 u ou moins quand on est touché (12 au plus).
  - Bouée : ses 3 cœurs bleus peuvent dépasser le stock (`grantShields`). Son costume et celui de la Plume de phénix disparaissent une fois joués (`wornItems`).
- Vérifié en partie : Bouée, Plume de phénix, Baleine, Boussole, Filet (butin ×2), costumes.
- Pas encore vu en jeu : Sablier, Lucioles, Méduse, Œuf, Bernard-l'ermite (à essayer à la main).

**Points à vérifier en codant**
- La Baleine et le Mât de vigie dans les missions vues de haut (donjon, arène).
- Le Masque d'or avec les objets à malus (Mille-pattes : son malus double-t-il aussi ?).

---

## Phase 7 — Observatoire ✅ (30/10)

Faite d'après sa board (claude.ai/artifact/9VgMAALEPbxe2FVPpBmV9F), et testée en navigateur. Code : `observatory.js` ; état dans `inventory.js` (`obs`, sauvegardé avec l'inventaire) ; textes `OBSERVATOIRE` (dialogues/antenna.js).

- **Lieu** : une carte « Observatoire » à côté de Transmission dans le menu de l'antenne. **Grisée tant qu'on n'a pas rencontré le mécano.** La parabole de l'antenne quitte son balayage et suit l'astre visé sur son orbite, avec un faisceau de points. Une impulsion dorée redescend à chaque réponse. La coupole à part a été refusée.
- **Écran** : carte du ciel (l'antenne au centre, la portée en anneaux), liste des astres, détail, état de la visée.
- **Règles** :
  - délais en **temps réel** (`Date.now`), jeu fermé compris, comme le jardin, et non avec `worldClock`, qui ralentit hors ligne ;
  - l'Horloge (T) n'accélère pas les délais ;
  - une source à la fois ; en changer crédite la pile et abandonne le cycle en cours ;
  - **pile de 3 réponses** : pleine, la parabole attend ;
  - pointer est gratuit ;
  - une ligne en bas de l'écran, dans tous les niveaux, à chaque réponse (et au chargement s'il y en a en attente) ;
  - l'onglet Inventaire du menu Tab montre l'astre visé et le temps restant.
- **Parabole I à III** au mécano (`upgrades.parabole`). Avec la III, le trou noir (l'Abîme) reste affiché dans le ciel de l'antenne.

**Suite du 30/10** (board 4b, claude.ai/artifact/SAwRJXfaH8DDjU3Hyga6Dc) : fond étoilé ; le détail montre le globe de l'astre qui tourne et son délai seulement (ce qu'il renvoie reste une surprise) ; l'Inventaire ne nomme plus les astres. Refusés : l'émission (payer pour interroger), l'écho rythmique, les réponses brouillées, le carnet. **Rien de ce qui suit n'est expliqué au joueur :**

- **L'Accroche** : pointer ouvre un calage, à la place de la carte. L'astre chante dans la tonalité du morceau de l'antenne (do mineur, la 440, mesuré le 30/10) : un do 4 (molette 1) et sa tierce mineure ou sa quinte (molette 2, tirée à chaque fois) ; chaque astre garde son timbre (forme d'onde). Chaque molette couvre une octave décalée au hasard (pas de piège d'octave, pas de position à retenir). L'oscilloscope montre le mélange des deux notes (on ne voit pas quelle molette est fausse) ; son défilement repart à chaque cycle du mélange, sinon l'écart de quelques cents s'accumulait et une onde juste à l'oreille ne l'était plus à l'écran (02/11). On règle deux molettes (← → / glisser / molette de la souris, Maj = fin ; à la manette, les deux sticks) pour caler ses deux ondes, à l'oreille (battements) et sur l'oscilloscope. Musique baissée pendant le calage. Si le jukebox joue un autre morceau, l'astre reste en do. Jamais d'échec, pas de jauge : la netteté `q` (0 à 1, écart en cents) est gardée avec la visée.
- **Butin variable** : chaque réponse est petite (n/2), normale (n), grosse (2n) ou rare (2n + 1 du matériau d'au-dessus, 3n pour l'Antimatière). Chances de 35/45/17/3 % à q = 0 jusqu'à 5/35/40/20 % à q = 1.
- **Conjonctions** : accrocher pendant qu'un autre astre est aligné avec l'antenne sur la carte double la première récolte. Seul signe : le trait de visée qui flashe en or et deux notes.

| Astre (noms de l'utilisateur) | Astre du ciel | Portée | Réponse (n) | Délai |
|---|---|---|---|---|
| Cyclope | la Lune | sans Parabole | 2 Neutrinos | 30 min |
| Diamant | petite blanche | sans Parabole | 3 Neutrinos | 1 h |
| Ophir | dorée | sans Parabole | 5 Neutrinos | 2 h |
| Phénix | petite orange | I | 8 Neutrinos | 3 h |
| Vesper | rouille | I | 1 Matière noire | 2 h |
| Ys | violette à anneau | I | 2 Matière noire | 4 h |
| Poséidon | bleue à anneau | II | 4 Matière noire | 8 h |
| La Dormeuse | géante cyan | II | 1 Antimatière | 24 h |
| Babylone | verte | III | 1 Antimatière | 12 h |
| L'Abîme | trou noir | III | 3 Antimatière | 24 h |

Quantités et délais à caler en jouant. D'autres fonctions de l'Observatoire viendront plus tard.

---

## Phase 8 — Cosmétiques et menu Tab ✅ (02/11)

Faite le 02/11, d'après la board du mécano (étapes 4 et 7, déjà validées) :
- **Code** : `cosmetics.js` (données, motifs, traînées, essayage), `walkman.js`, état dans `inventory.js` (possédés, portés, sauvegardés), textes `LOOKS` et `WALKMAN` dans `dialogues/common.js`.
- **Mécano** : une carte par cosmétique dans l'onglet Cosmétiques (« Peinture · Pois »). Fabriqué = porté aussitôt.
- **Onglet Sonde** : la sonde en 3D court en rond avec sa traînée. Les flèches font défiler tout ; ce qui est fabriqué est porté, le reste est seulement essayé (« aperçu · à fabriquer »).
- **Partout** : peinture et cœur sur la sonde en exploration et sur l'orbe du mode de tir (vue de haut comprise). Le cœur teinte aussi la lumière de la sonde. La traînée n'apparaît qu'en se déplaçant, sonde visible : rien en vue FPS ni dans le mode de tir. En course, son débit monte avec la vitesse.
- **Walkman** : outil du mécano, recette **provisoire** (6 Macrospore, 6 Bactérie simple, 2 Neutrinos, 3 000 data). Liste : la musique des lieux visités, celle des circuits terminés (record), les inédits découverts ; le reste en une ligne « ??? ». Il ne joue que dans les niveaux de l'histoire, passe devant le choix du Dock, et reprend après une danse ou une mission du mode de tir. Choisir une piste au Dock l'arrête. Pour la session, comme le Dock.
- Vérifié en navigateur : fabrication, essayage, port, Walkman (y compris après un changement de niveau), sonde en jeu et orbe du mode de tir. Pas d'erreur.

**Onglet Sonde** : essayage en 3D, bascules (Wireframe, Vortex, Parapluie). Les cosmétiques se voient partout, shooter compris.

**Peintures**

| Peinture | Recette | Data |
|---|---|---|
| Ivoire | de base | — |
| Pois | Bactérie simple 6, Macrospore 6 | 3 000 |
| Rayures sucre d'orge | Bactérie simple 8, Pixel 6 | 5 000 |
| Coucher de soleil | Macrospore 8, Bactérie complexe 4, Carbone 6 | 6 000 |
| Nuit | Bactérie complexe 4, Neutrinos 6 | 5 000 |
| Or | Megabactérie 2, Ferraille 12 | 8 000 |
| Nacrée | Nacre 10, Bactérie simple 6 | 8 000 |
| Pixel | Pixel 16, Megabactérie 2 | 10 000 |
| Lave (pulse) | Carbone 10, Ferraille 8, Megabactérie 2 | 12 000 |
| Galaxie (défile) | Neutrinos 12, Matière noire 3, Megabactérie 2 | 15 000 |
| Irisée (défile) | Antimatière 2, Megabactérie 4, Nacre 6 | 25 000 |

**Traînées**

| Traînée | Recette | Data |
|---|---|---|
| Aucune | de base | — |
| Bulles | Bactérie simple 6, Nacre 4 | 3 000 |
| Étincelles | Carbone 8, Macrospore 4 | 3 000 |
| Pétales | Macrospore 8, Bactérie simple 4 | 2 500 |
| Pixels | Pixel 10, Circuit 4 | 6 000 |
| Spores | Megabactérie 2, Bactérie complexe 4 | 6 000 |

**Cœurs**

| Cœur | Recette | Data |
|---|---|---|
| Blanc | de base | — |
| Turquoise | Neutrinos 4 | 1 500 |
| Rose | Neutrinos 4, Macrospore 4 | 1 500 |
| Ambre | Neutrinos 4, Carbone 4 | 2 000 |
| Violet spirale | Matière noire 2, Megabactérie 1 | 4 000 |

**Walkman** : écouter n'importe quel morceau débloqué au jukebox, inédits compris, dans n'importe quel niveau. Il remplace la musique du niveau jusqu'à ce qu'on l'arrête.

---

## Questions ouvertes

Tranchées le 28/10 :
- **Vue FPS** retirée. **Zoom caméra** mis de côté.
- **Danse** : un peu de data et son inédit.
- **Saves** : tout effacer.
- **Caverne** : elle paie comme les autres mini-jeux, sans taux ni bonus, en attendant de savoir si elle reste.

Encore ouvertes :
1. **Machine vide** : à décider en jeu.
2. **Prix** : machine, modules et cosmétiques sont à recaler après les premières parties. La durée d'une mission (≈ 4 min) est une estimation.
