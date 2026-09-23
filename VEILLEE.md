# OBSERVATOIRE — Tower defense de l'antenne

> Nom joueur : **Observatoire**. Nom de code interne (dossier, fonctions, variables) : `veillee` / "Veillée" — conservé tel quel pour ne pas répercuter le renommage sur des dizaines de fichiers. Ce document utilise "Observatoire" pour tout ce qui est visible du joueur, "Veillée" seulement pour désigner le code.

Mini-jeu de `levelAntenna` (index 9). Le joueur défend le mât contre des vagues qui remontent la plaza depuis le cercle extérieur. Tout se joue **en vue normale, personnage à pied** : on achète au menu de l'antenne, on marche jusqu'à un nœud, on pose avec E.

Code : `2222/minigames/veillee/` — `index.js` (état de partie, boucle), `routes.js` (géométrie + tirage d'itinéraires), `board.js` (nœuds + portes), `enemies.js` (pool + déplacement), `towers.js` (catalogue + tir), `hud.js` (DOM). Textes joueur dans `dialogues.js` → `VEILLEE`.

`routes.js` n'importe **rien** — ni THREE, ni world.js. C'est volontaire : le tirage d'itinéraires est du calcul pur, donc testable directement en Node sans contexte WebGL. board.js vient y chercher sa géométrie.

---

## Décisions verrouillées

Elles ont été tranchées en R&D et ne doivent pas être réintroduites autrement :

- **Pas de vue de dessus figée.** Une version antérieure bloquait la caméra et les déplacements : abandonnée. Une touche **maintenue** donnera une vue d'ensemble temporaire, sans figer le personnage.
- **Pas d'achat en data.** La monnaie de partie est le **signal**, interne à la Veillée. La data globale ne sert qu'à débloquer des types de tourelles.
- **Pas de carte des routes affichée.** Le joueur mémorise les itinéraires. Rien ne s'allume en permanence.
- **Pas d'amélioration au clic.** Tout se fait à pied avec E, comme le reste du jeu.
- **Difficulté interne au mini-jeu.** Elle suit le rang de Veillée (monte à chaque victoire), jamais les transmissions ni la fortune du joueur.

---

## Plateau

La plaza est un réseau : 10 rayons × 4 anneaux. Les ennemis suivent les lignes, jamais la ligne droite.

| Anneau | Rayon | Rôle |
|---|---|---|
| extérieur | 21,75 | portes de spawn (stèles, à retravailler en portes) |
| intermédiaire haut | 15,75 | nœuds de pose |
| intermédiaire bas | 10,75 | nœuds de pose |
| intérieur | 5,75 | réservé, collé au socle du mât |

20 nœuds au total, 10 par anneau de pose. Centre = la base à défendre.

**Itinéraires** : tirés au début de chaque partie, fixes ensuite. Un itinéraire part d'une porte, descend son rayon, peut faire un détour d'un ou deux segments le long d'un anneau, puis reprend un rayon vers le centre. 2 à 4 par partie. Deux itinéraires ne partagent jamais le même tronçon final, sinon un unique carrefour intérieur couvre tout et la décision disparaît.

**Annonce** : la porte qui va s'ouvrir clignote quelques secondes avant le spawn. Toujours loyal, jamais de surprise punitive.

**Vague 1 = reconnaissance** : faible, lente, emprunte tous les itinéraires de la partie. C'est le tour d'observation qui rend la mémorisation jouable.

---

## Tourelles

| Nom | Rôle | Prix | Branches (niveau 2, choix définitif) | État |
|---|---|---|---|---|
| Tourelle | tir rapide mono-cible | 100 | portée / cadence | ✅ |
| Torpilleur | dégâts de zone, obus en cloche | 150 | rayon / dégâts | ✅ |
| Brouilleur | ralentit, ne blesse pas | 90 | durée / zone | ✅ |
| Amplificateur | booste les voisines | — | nombre de voisins / intensité | à faire |
| Capteur | génère du signal entre les vagues | — | rendement / intervalle | à faire |

Le choix de voie s'ouvre au passage du **niveau 2** et met la partie en pause. Une tourelle spécialisée se reconnaît à ses anneaux de socle passés au blanc. `towerStats()` dans `defs.js` est la **seule** source des statistiques effectives : les chiffres affichés, ceux qui tirent et ceux que le simulateur équilibre ne peuvent pas diverger.

**Priorité de tir** : l'ennemi le **plus avancé** à portée, pas le plus proche de la tourelle. C'est la seule priorité qui rende cohérents le ralentissement et les ennemis qui se scindent.

Amélioration : se placer à côté et appuyer sur E. Le niveau se lit à des anneaux empilés sur le socle, la branche teinte le socle.

---

## Ennemis

| Ennemi | Vitesse | PV (×vague) | Dégâts base | Comportement | Réponse | État |
|---|---|---|---|---|---|---|
| Parasite | 2,5 | ×0,45 | 1 | essaim serré, tremble | Torpilleur | ✅ |
| Bruit | 0,85 | ×3,4 | 3 | lent, roule, absorbe | cadence + Brouilleur | ✅ |
| Écho | 1,5 | ×1,1 | 1/fragment | se scinde en deux à la mort | tuer tôt | ✅ |
| Spectre | moyen | faible | 2 | ciblable seulement près du joueur ou dans un Brouilleur | escorte à pied | à faire |
| Porteur | moyen | moyen | 2 | protège ses voisins, lâche un loot | à tuer en priorité | à faire |
| Saboteur | moyen | faible | 1 | éteint une tourelle quelques secondes | redondance | à faire |

Le Nerveux (accélère à chaque coup reçu) est en réserve pour les rangs élevés.

Les PV d'un type valent `waveEnemyHP(rang, vague) × hpMul` : la difficulté ne monte que d'un seul endroit. Un nouveau type apparaît toujours **seul dans sa vague d'introduction** (Parasite vague 1, Bruit vague 2, Écho vague 3) avant d'être mélangé — jamais deux nouveautés à la fois. Les fragments d'Écho repartent du point où le parent est tombé, avec 40 % de ses PV, et ne se scindent plus.

Chaque type a son pool `InstancedMesh` : les formes diffèrent, une seule ne peut pas les porter.

---

## Économie (signal)

Toutes les valeurs vivent dans `defs.js`, un module **sans aucun import** — c'est ce qui permet au simulateur et à saveManager.js de le charger sans WebGL.

| Poste | Valeur |
|---|---|
| Budget initial | 250, +100 par itinéraire au-delà de deux |
| Tourelle | 100 |
| Passage de niveau | 60 % du prix × niveau courant |
| Signal par ennemi | 2 + 0,6 × PV |
| Bonus base intacte | 10 % du signal de la vague |
| Appel anticipé | 5 par seconde économisée |
| Répit entre vagues | 10 s |

Deux réglages sortent directement du simulateur et ne doivent pas être défaits sans le relancer :

- **Le budget de départ suit le nombre d'itinéraires.** Un front de plus à couvrir sans dotation correspondante faisait chuter le taux de victoire de 77 % à 31 % au passage à trois routes.
- **Le signal par ennemi est presque plat** (0,6 × PV, pas 1,4). Indexé trop fort sur les PV, le revenu s'emballait avec la difficulté : le rang 5 devenait plus facile que le rang 3, avec un plateau noyé sous 17 tourelles.

Fin de partie : le signal restant se convertit en data via `addDataFlat`, comme la course. Défaite : retour au levelAntenna, die and retry. Les tourelles ne survivent jamais à une partie.

---

## Difficulté

| Rang | Vagues | Itinéraires | Types disponibles |
|---|---|---|---|
| 1 | 5 | 2 | Parasite, Bruit |
| 2 | 6 | 2 | + Écho |
| 3 | 7 | 3 | + Porteur |
| 4 | 8 | 3 | + Spectre |
| 5+ | +1/rang, max 12 | 4 | tous |

PV de la base : 10 fixes, +1 par rang gagné, plafonné à 15. **Jamais achetables en data** — sinon un joueur avancé démarre avec un avantage écrasant sur un joueur qui découvre le mini-jeu.

Entre deux vagues : compte à rebours, plus espace pour l'anticiper contre bonus.

---

## Le personnage sur le terrain

Trois affordances qui ne coûtent rien à un TD classique mais que SOFTBODY peut offrir, parce qu'on joue un personnage et pas un curseur.

- **Vue d'ensemble — touche C maintenue.** La caméra s'élève le temps qu'on la tient, **sans figer le personnage** : on peut marcher en regardant de haut. Elle réutilise les surcharges de `player.js` (`setCamPhi` / `setPhiRangeOverride` / `setCamDistOverride`), les mêmes que la vue de ville, et rend au joueur l'angle exact qu'il avait au relâchement grâce à `getCamPhi()`. Sans elle, l'annonce des portes ne sert à rien : au sol on ne voit qu'un secteur de la plaza.
- **Sonar — touche Q.** Révèle 3,5 s les tronçons **déjà empruntés** par un ennemi, et seulement ceux à moins de 16 unités du joueur. Jamais ce qui va venir : c'est un rattrapage pour qui a oublié, pas un remplacement de la mémoire. Recharge de 22 s, **non consommée si rien n'est révélé** — un tir dans le vide ne punit pas.
- **Loot.** 16 % des ennemis tués laissent une gemme dorée : du signal (fréquent) ou de la data (rare). Elle clignote de plus en plus vite et disparaît au bout de 8 s. Comme les ennemis meurent le long des itinéraires, ramasser oblige à circuler ; camper au mât coûte du signal.

## Design visuel

Sans assets, l'identité tient à trois choses : silhouette, couleur, mouvement. Chaque type doit être reconnaissable **en niveaux de gris** (forme), **en flou** (couleur) et **de très loin** (mouvement).

Deux familles qui ne se croisent jamais : **tourelles froides et lumineuses** (corps sombre, accent émissif clair, socle cylindrique commun), **ennemis sombres et mats à cœur chaud**. L'or est réservé au Porteur et au loot.

| Tourelle | Silhouette | Accent |
|---|---|---|
| Tourelle | pointe fine sur socle | cyan |
| Torpilleur | cylindre large, canon incliné | or |
| Brouilleur | tore horizontal, disque de portée visible | violet |
| Amplificateur | mât fin, sphères en orbite | vert |
| Capteur | coupelle ouverte vers le ciel | blanc |

| Ennemi | Silhouette | Cœur |
|---|---|---|
| Parasite | tétraèdre minuscule | rouge |
| Bruit | dodécaèdre massif | orange sombre |
| Écho | sphère lisse qui respire | rose |
| Spectre | icosaèdre fil de fer | aucun tant qu'il est caché |
| Porteur | octaèdre, anneau doré en orbite | or |
| Saboteur | losange plat qui glisse | blanc froid |

La taille suit la menace. Les lignes de la plaza changent de teinte par acte (cyan → blanc → or pâle) et **ne prennent jamais une couleur d'ennemi** : un Parasite sur une ligne rouge disparaît.

---

## Musique

Trois paliers, le code de déclenchement des vagues est identique pour les trois :

1. **Chrono pur** — vagues au timer, zéro travail audio.
2. **Cadré sur la durée** — les vagues se répartissent sur la longueur du morceau, la dernière tombe sur la fin. Une seule donnée par piste.
3. **Cues par section** — 5 à 8 marqueurs par morceau, optionnel et progressif.

---

## Plan d'implémentation

| Étape | Contenu | État |
|---|---|---|
| 0 | Fondations : module `minigames/veillee/`, textes dans dialogues.js, amélioration à E, priorité de tir | ✅ fait |
| 1 | Réseau de routes : graphe, tirage d'itinéraires, ennemis qui suivent les lignes, portes qui annoncent | ✅ fait |
| 2 | Économie du signal, vagues multiples, compte à rebours, appel anticipé, rang persisté | ✅ fait |
| 3 | Tourelle / Torpilleur / Brouilleur + branches niveau 2 | ✅ fait |
| 4 | Parasite / Bruit / Écho + composition de vagues | ✅ fait |
| 5 | Personnage : vue d'ensemble maintenue, sonar révélateur, loot au sol | ✅ fait |
| 6 | Roster complet, Amplificateur, Capteur, rangs 3-5, couleurs par acte | ✅ fait |
| 7 | Musique palier 2 | à faire |
| 8 | Habillage : portes, palette finale, sfx, boss éventuel | à faire |
| — | Passe d'équilibrage | ✅ faite |

**Simulateur** : `node scripts/veillee-sim.mjs [parties]`. Il charge les vraies données (`defs.js`) et le vrai tirage (`routes.js`), modélise le temps de trajet du personnage, et joue des centaines de parties selon deux stratégies. **Toute modification de `defs.js` doit être re-testée avec lui.** Il reproduit la logique de combat de `enemies.js`/`towers.js` sans la partager : les deux doivent rester synchronisés à la main.

Courbe obtenue après réglage :

| Rang | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Stratégie de couverture | 74 % | 72 % | 55 % | 48 % | 43 % |
| Placement au hasard | 30 % | 27 % | 40 % | 28 % | 35 % |

**Question ouverte à chaque étape** : après l'étape 1, mémoriser les routes est-il amusant ou frustrant ? Tout le reste en dépend.

---

## Journal des étapes

**Étape 1 — constat de terrain.** Le tirage tient : 2000 itinéraires générés en test, toutes les invariantes vérifiées (départ sur l'anneau extérieur, anneaux jamais remontés, arrivée à la base, jamais deux routes sur le même rayon final), 80 % avec détour, longueurs 21,7 à 54,5 unités pour une médiane de 35.

Deux observations qui pèsent sur la suite :

- **Au niveau du sol, on ne voit qu'un secteur de la plaza.** La plupart des portes sont hors champ ou masquées par la parabole : l'annonce lumineuse ne sert à rien si on regarde ailleurs. Ça rend la **vue d'ensemble maintenue (étape 5) nettement plus urgente** que prévu — c'est elle qui rend l'annonce des portes utile.
- Une route médiane de 35 unités à 1,6 u/s dure ~22 s, contre ~14 s pour l'ancienne ligne droite. Les ennemis passent donc bien plus longtemps sous le feu : les prix et les PV du tableau d'économie devront être revus à la hausse en conséquence, ce que le simulateur de l'étape 2 tranchera.

**Étape 3 — le simulateur dit que les tourelles de soutien ne servent à rien.** Comparaison à 200 parties par rang, même stratégie de placement, seule la composition change :

| Rang | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Tourelles seules | 81 % | 78 % | 54 % | 48 % | 57 % |
| Composition mixte | 78 % | 76 % | 38 % | 33 % | 51 % |

Acheter un Torpilleur ou un Brouilleur est donc actuellement une **erreur** aux rangs intermédiaires, malgré un premier réglage à la hausse de leurs valeurs. L'explication est structurelle et non chiffrée : **il n'existe qu'un seul type d'ennemi**, uniforme et régulièrement espacé. Les dégâts de zone n'ont pas de groupe sur quoi mordre, et le ralentissement n'a pas d'ennemi coriace à retenir. C'est exactement la situation où le tir mono-cible est optimal.

Ne pas re-régler ces deux tourelles à l'aveugle avant l'étape 4 : c'est l'arrivée du Parasite en essaim et du Bruit massif qui fera le vrai test. Si l'écart persiste une fois le bestiaire en place, alors seulement il faudra toucher aux chiffres.

**Étape 4 — le bestiaire a refermé l'écart, comme prévu.** Même mesure après l'arrivée du Parasite, du Bruit et de l'Écho :

| Rang | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Tourelles seules | 75 % | 71 % | 45 % | 34 % | 40 % |
| Composition mixte | 74 % | 77 % | 43 % | 27 % | 39 % |

L'écart de 16 points au rang 3 est tombé dans le bruit statistique : acheter un Torpilleur ou un Brouilleur n'est plus une erreur. La composition est redevenue un vrai choix plutôt qu'un piège. Elles ne sont pas encore *meilleures* que le tout-Tourelle : c'est l'objet de la passe d'équilibrage à venir, maintenant qu'il y a de quoi mesurer.

**Pour cette passe d'équilibrage — observation de rythme.** Le Bruit avance à 0,85 u/s sur un itinéraire médian de 35 unités, soit plus de 40 secondes de traversée. Une vague qui en contient traîne donc beaucoup, répit de 10 s compris. Deux leviers possibles : accélérer le Bruit, ou raccourcir les itinéraires. L'appel anticipé de la vague suivante existe déjà pour compenser, mais il ne devrait pas être obligatoire pour que le rythme tienne.

Deux pièges rencontrés à l'étape 3, à ne pas refaire :

- **Fermer un panneau avant d'appeler son callback le perd.** `hideBranchChoice()` remettait `_onPick` à null juste avant l'appel : le choix de voie s'ouvrait, se fermait, et ne faisait rien. Capturer le callback avant de fermer.
- **Les tests en navigateur headless doivent détecter le verrou de chargement.** L'audio ne se charge jamais sans périphérique et part au bout de son délai de garde (20 s) ; pendant ce temps `loadLevel()` retourne immédiatement sans rien faire. Un appel avalé se reconnaît à sa durée : moins de 0,65 s est impossible pour un vrai chargement. Voir `gotoAntenna()` dans le helper de test.

**Étape 6 — le bestiaire et l'arsenal complets, mesurés.** Six types d'ennemis, cinq tourelles. Le simulateur a été aligné sur les nouveaux comportements (bouclier du Porteur, sabotage, amplification, revenu des Capteurs, Spectre non ciblable tant qu'il n'est pas révélé) et remesuré sur 250 parties par rang :

| Rang | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Tourelles seules | 78 % | 71 % | 50 % | 4 % | 0 % |
| Composition mixte | 73 % | 76 % | 27 % | 8 % | 3 % |
| Placement au hasard | 36 % | 24 % | 14 % | 0 % | 0 % |

La courbe est cassée à partir du rang 3, et il ne faut pas l'attribuer aux trois nouveaux ennemis. En les neutralisant un par un dans le simulateur, aucun ne rend le rang 4 jouable : sans sabotage 9 %, tous les Spectres révélés 19 %, sans bouclier 12 %. C'est la progression elle-même qui décroche.

**La cause est mesurée, pas supposée : c'est le signal qui manque, pas le temps.** Sur 200 parties, 99 % des répits se terminent faute de pouvoir payer quoi que ce soit, et il reste en moyenne 7,3 s inutilisées sur les 10 s de répit, pour 32 de signal en poche. La passe d'équilibrage doit donc porter sur les revenus (récompense par ennemi, dotation de départ, bonus de vague intacte), pas sur la durée du répit ni sur la vitesse de déplacement du personnage.

Deux limites du simulateur à garder en tête pour cette passe : il **ne modélise pas le loot** (donc il sous-estime les revenus réels), et il approxime la présence du personnage par une chance fixe de 55 % de révéler un Spectre.

Deux pièges rencontrés à l'étape 6 :

- **Un import circulaire ne supporte aucune lecture au chargement du module.** `index.js` lisait `PLAZA_SEAM_BASE` (importé de `levelAntenna.js`) dans un `const` de haut niveau : selon l'ordre d'évaluation, ça tombe dans la zone morte du `const` et tout le niveau meurt au chargement. Les imports circulaires du mini-jeu ne sont sûrs que si les bindings importés ne sont lus **que dans des corps de fonction**.
- **Vite sert les modules modifiés avec un suffixe `?t=…`.** Un test qui fait `import('/2222/minigames/veillee/enemies.js')` obtient alors une **seconde instance**, vide, sans aucun lien avec la partie en cours — les vérifications passent en testant du vide. Il faut retrouver l'URL réellement chargée (`performance.getEntriesByType('resource')`) avant d'importer ; voir `realModule()` dans le helper de test.

**Passe d'équilibrage — la courbe de menace était le défaut, pas les revenus.** L'effectif et les PV d'une vague montaient tous les deux, de 18 % et 12 % : leur produit, qui est la vraie menace, grimpait de 32 % par vague. À la vague 8 une vague pesait cinq fois la vague 2, alors qu'un répit ne paie qu'une tourelle ou deux. Rien ne pouvait suivre, et c'est ce qui donnait 4 % de victoires au rang 4.

Quatre nombres ont changé dans `defs.js`, rien d'autre :

| | avant | après |
|---|---|---|
| Dotation de départ | 250 | 300 |
| Signal par ennemi | 2 + 0,6 × PV | (2 + 0,4 × PV) × (1 + 0,15 par itinéraire au-delà de deux) |
| Croissance de l'effectif par vague | × 1,18 | × 1,12 |
| Croissance des PV | × 1,12 par vague, × 1,15 par rang | × 1,05 par vague, × 1,12 par rang |

**Le coefficient de PV du revenu doit rester bas.** Le revenu d'une vague vaut effectif × (2 + k·PV) et la menace effectif × PV : leur rapport tend vers 1/k. Un k élevé fait converger les deux et aplatit la difficulté — mesuré, à k = 1,8 le rang 6 se gagnait plus souvent que le rang 3. C'est la même erreur que celle corrigée à l'étape 2, sous une autre forme.

**La dotation de départ est discontinue** : une Tourelle coûte 100, donc 280 n'en paie que deux et 300 en paie trois. Le rang 1 passe de 73 % à 91 % de victoires pour 20 de signal.

Courbe obtenue, 300 parties par rang :

| Rang | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| Tourelles seules | 90 % | 91 % | 67 % | 52 % | 54 % | 44 % | 31 % |
| Composition mixte | 89 % | 86 % | 56 % | 55 % | 48 % | 38 % | 26 % |
| Placement au hasard | 46 % | 46 % | 47 % | 18 % | 36 % | 25 % | 10 % |

Le rang ne monte qu'en gagnant : un joueur progresse donc jusqu'à plafonner là où sa défense ne suit plus, vers le rang 5 ou 6. L'écart entre le placement réfléchi et le placement au hasard reste large à tous les rangs, ce qui veut dire que la mémorisation des itinéraires paie — c'était la question ouverte du départ.

**Les tourelles de soutien ne sont pas faibles : elles sont tardives.** Mesuré une par une, en remplaçant exactement une Tourelle : achetée en 3e position, chacune coûte 15 à 20 points de victoire ; la même achetée en 6e revient à parité. Un soutien ne remplace pas une source de dégâts, il ne vaut que par-dessus une défense qui tient déjà. **Aucun prix n'a donc été touché** — c'est une information à donner au joueur, pas un nombre à corriger. À prévoir pour l'étape 8 : que le menu Veillée dise à quel moment chaque rôle devient rentable.

**Le simulateur a été corrigé sur quatre points avant de servir à régler quoi que ce soit** — chacun le rendait faux dans un sens différent :

- Il ignorait le **loot**, donc sous-estimait les revenus. Les nombres de `loot.js` vivent maintenant dans `defs.js`, et le simulateur compte l'espérance de gain par mort avec une part ramassée de 60 %.
- Il approximait le personnage par « 55 % de chances de révéler un Spectre ». Il le place maintenant au **barycentre de ses tourelles** et applique la vraie règle de révélation, zones de Brouilleur comprises. À lui seul ce correctif faisait passer le rang 4 de 7 % à 18 %.
- Il n'autorisait les achats que **pendant les répits**, alors que rien n'empêche d'acheter et de poser pendant une vague. Le budget de déplacement est maintenant le répit plus un quart de la vague précédente, plafonné à 15 s.
- Il posait l'**Amplificateur** au meilleur nœud de couverture, donc loin de tout ce qu'il pouvait amplifier, ce qui le condamnait d'office. Il le pose maintenant près des tourelles.

**Durées mesurées, utiles pour l'étape 7** : une partie gagnée dure 2,8 min au rang 1, 5,2 min au rang 5, 7,8 min au rang 7. La vague la plus longue d'une partie tient entre 50 et 66 s.

**Question laissée ouverte pour ta session d'essai.** La menace d'une vague monte maintenant surtout par l'effectif (× 1,12) et très peu par les PV (× 1,05) : au rang 3, une vague passe de 6 à 11 ennemis pendant qu'ils gardent 4 PV. Le produit des deux est ce qui compte pour l'équilibre, mais sa répartition entre « plus nombreux » et « plus coriaces » change le ressenti, et ça ne se mesure pas au simulateur. Si les vagues tardives te paraissent molles malgré le nombre, on redistribue à menace constante — par exemple 1,06 d'effectif et 1,11 de PV, pratiquement le même produit.

---

## Bruitages (à créer)

Aucun de ces sons n'est câblé — c'est une liste de composition, pas un état d'avancement.

**Comment lire ce tableau.** La colonne « Repère dans le code » indique OÙ le son doit se déclencher plus tard — un nom de fonction ou un événement de jeu, pour qu'un dev sache où brancher l'appel. **Ce n'est pas un nom de fichier.** Le nom de fichier réel est celui de la colonne « Fichier », choisi arbitrairement (comme `hooverclic`, `valiclic`, `ok90` existants) : c'est celui-là qu'il faut donner à l'export, sans extension, en minuscules, sans accent ni espace.

Format court, décodé une fois puis rejoué en buffer (voir `2222/audio/sfx.js`, même mécanisme que `hooverclic`/`valiclic`/`ok90`). Une fois un fichier `xxx.mp3` déposé dans `public/audio/sfx/`, il se joue avec `playSfx('xxx')` — le reste (câblage dans le code du jeu) sera fait après coup, pas à toi de t'en soucier maintenant.

**Menus (réutilisent l'existant, rien à créer)** : `playHoverClick`/`playValidateClick`/`playConfirmClick` couvrent déjà la navigation du menu antenne et du second menu Observatoire.

### Déroulé de la partie
| Son | Repère dans le code | Fichier | Note |
|---|---|---|---|
| Entrée en mode | `enterVeillee()` | `obs-entree` ✅ câblé | Bref, l'antenne "s'arme" — matériel qui s'active |
| Appel de vague | espace bref en `armed`/`break` | `obs-vague-appel` ✅ câblé | Un seul son, que la vague parte à l'heure ou en avance |
| Compte à rebours | dernières secondes du répit (`breakPrompt`) | `obs-decompte` | Optionnel, un tick discret par seconde sur les 3 dernières |
| Pause (maintien espace) | entrée en pause | `obs-pause-in` | Étouffement bref du mix, pas juste couper — cf `_setHoldPause` |
| Sortie de pause | relâchement espace | `obs-pause-out` | Symétrique de l'entrée |
| Victoire | `VEILLEE.victory` | `obs-victoire` ✅ câblé | Résolution, pas triomphale — l'antenne a tenu, rien de plus |
| Défaite | `VEILLEE.defeat` | `obs-defaite` ✅ câblé | Sec, coupure nette — pas de long fade |
| Base touchée | un ennemi atteint le mât (`_waveLeaks`) | `obs-base-touchee` ✅ câblé | Impact sourd, distinct par sa gravité du son de mort d'ennemi |

### Tourelles
| Son | Repère dans le code | Fichier | Note |
|---|---|---|---|
| Prise en main | `tryBuyTower` | `obs-tour-achat` ✅ câblé | Le joueur "porte" la tourelle — clic mécanique léger |
| Pose | E sur un nœud libre | `obs-tour-pose` ✅ câblé | Métallique, ancrage — différent du hover de menu |
| Tir Tourelle (relay) | chaque tir mono-cible | `obs-tir-relais` ✅ câblé | Court, cadencé — c'est le son qu'on entend le plus, doit rester supportable en boucle |
| Tir Torpilleur | lancement en cloche | `obs-tir-torpille` ✅ câblé | Départ du projectile, distinct de son impact |
| Impact Torpilleur | explosion à l'impact (dégâts de zone) | `obs-impact-torpille` ✅ câblé | Boum sourd, zone — le deuxième son de la paire ci-dessus |
| Pulse Brouilleur | tir de ralentissement | `obs-pulse-brouilleur` ✅ câblé | Pas un impact — une onde, quelque chose qui "englue" plutôt que blesse |
| Bourdon Amplificateur | en continu tant qu'il boost au moins une tourelle | `obs-bourdon-ampli` ✅ câblé (vraie boucle, via `startSfxLoop`/`stopSfxLoop`) | Boucle discrète, présente seulement quand `t.boosted > 0` |
| Tic Capteur | un tic par seconde tant qu'un Capteur rapporte pendant le répit | `obs-tic-capteur` ✅ câblé | Très discret, presque un fond — c'est un son qu'on entend 10 secondes par vague |
| Amélioration réussie | `VEILLEE.upgraded` | `obs-upgrade-ok` ✅ câblé | Montée, satisfaisante — c'est la récompense principale du farming |
| Palier maximal | `VEILLEE.upgradeMaxed` | `obs-upgrade-max` ✅ câblé | Signal différent de l'amélioration normale — "il n'y a plus rien à faire ici" |
| Fonds insuffisants | `VEILLEE.notEnough` | `obs-refus` ✅ câblé | Refus bref, pas punitif |
| Ouverture du choix de voie | passage au niveau 2 | `obs-choix-voie` | Un temps suspendu — c'est un choix définitif pour la partie |
| Sabotage : extinction | un Saboteur atteint une tourelle | `obs-sabotage-on` ✅ câblé | Grésillement électrique, cohérent avec le clignotement visuel |
| Sabotage : remise en marche | fin du sabotage | `obs-sabotage-off` | Redémarrage, écho du son de pose |

### Ennemis
| Son | Repère dans le code | Fichier | Note |
|---|---|---|---|
| Annonce de porte | `announceGate`, ~1,6 s avant l'apparition | `obs-porte-annonce` ✅ câblé | Le seul avertissement du joueur — doit porter loin, être identifiable même hors champ |
| Apparition | spawn effectif à la porte | `obs-spawn` ✅ câblé | Un seul fichier suffit ; des variantes par famille (`obs-spawn-parasite`, `obs-spawn-bruit`…) sont un bonus, pas un prérequis |
| Mort — générique | tout ennemi tué | `obs-mort` ✅ câblé | Base commune, avec une variante par silhouette si le temps le permet |
| Scission de l'Écho | mort d'un Écho non-fragment | `obs-echo-scission` ✅ câblé (en plus du son de mort, pas à sa place) | Doit sonner comme une division, pas comme une mort normale |
| Révélation du Spectre | passe de caché à visible | `obs-spectre-revele` ✅ câblé | Un "dévoilement" — c'est la récompense d'être allé sur le terrain |
| Dissimulation du Spectre | passe de visible à caché | `obs-spectre-cache` ✅ câblé | Symétrique, plus sourd |
| Bouclier du Porteur (ambiance) | tant qu'il vit, en boucle discrète | `obs-bouclier-boucle` ✅ câblé (vraie boucle) | Présent seulement pendant que `porteur.alive`, s'arrête net à sa mort |
| Chute du bouclier | mort du Porteur qui protégeait des voisins | `obs-bouclier-chute` ✅ câblé (en plus du son de mort) | Le bouclier "casse" — distinct du son de mort générique |
| Pulse du Saboteur | il désactive une tourelle | — | Réutilise `obs-sabotage-on` côté source, rien à créer en plus |

### Loot & sonar
| Son | Repère dans le code | Fichier | Note |
|---|---|---|---|
| Chute de loot | `maybeDrop` réussi | `obs-loot-drop` ✅ câblé | Léger, au sol — ne doit pas couvrir le bruit du combat |
| Ramassage signal | `VEILLEE.lootSignal` | `obs-loot-signal` ✅ câblé | Clair, monnaie de jeu |
| Ramassage data | `VEILLEE.lootData` | `obs-loot-data` | Distinct du signal — c'est la monnaie qui compte hors partie |
| Expiration imminente | loot qui clignote vite avant de disparaître | `obs-loot-urgence` | Optionnel, un tic pressant |
| Sonar : activation | touche Q | `obs-sonar-emission` ✅ câblé | Une impulsion qui part du joueur |
| Sonar : révélation | tronçons déjà empruntés éclairés | `obs-sonar-revele` | Le retour de l'impulsion — jamais s'il n'y a rien à révéler |
| Sonar : rien à montrer | `VEILLEE.sonarNothing` | `obs-sonar-vide` | Un retour "vide", pas un échec |
| Sonar : en recharge | `VEILLEE.sonarRecharging` | `obs-refus` ✅ câblé | Réutilise le refus des tourelles, même famille de sens |
| Vue d'ensemble (C) | maintien/relâchement de la touche | `obs-vue-ensemble` | Un whoosh d'entrée/sortie de la vue surélevée |

---

## Volume par distance

Ajouté dans `audio/sfx.js` : `playSfxAt(name, x, z, volume)` calcule le volume selon la distance entre `(x, z)` et le joueur (mis à jour chaque frame via `setListenerPosition`, dans `update(dt)`). Plein volume en dessous de 8 unités, silence au-delà de 40, dégradé linéaire entre les deux.

**Choix faits sans demander, à corriger si besoin :**
- `obs-base-touchee` reste sur `playSfx` (toujours à plein volume), pas `playSfxAt` : c'est justement le genre de son qu'il faut entendre quoi qu'il arrive, la base peut être touchée loin du joueur en train de poser une tourelle.
- `obs-entree`, `obs-vague-appel`, `obs-victoire`, `obs-defaite`, `obs-tour-achat`, `obs-tour-pose`, `obs-upgrade-ok`, `obs-upgrade-max`, `obs-refus`, `obs-sonar-emission` restent aussi sur `playSfx` : ce sont des retours sur l'état du joueur ou sur son propre geste, pas des événements ayant une source ailleurs sur le plateau.
- Les deux boucles (`obs-bourdon-ampli`, `obs-bouclier-boucle`) restent à volume fixe, pas encore distance-dépendantes — techniquement possible (recalculer le gain chaque frame plutôt qu'à l'allumage) mais pas fait, pour rester dans un temps raisonnable. À signaler si ça manque en jouant.

## Notes en vrac

- Un fichier `obs-tic-capteur.mp3.asd` traîne dans `public/audio/sfx/` — c'est un fichier annexe de ton éditeur (projet/autosave), pas un export. Je ne l'ai pas supprimé ; à nettoyer de ton côté si c'est bien ça.
- `obs-loot-data` (ramassage de data, distinct du signal) n'a pas encore été exporté — le ramassage de data reste silencieux pour l'instant.

## Correctifs après premiers essais (audio + visuel)

**Volume par distance imperceptible → recalé à l'échelle réelle du plateau.** Le premier réglage (plein volume sous 8, silence au-delà de 40) était quasiment plat sur toute la surface jouable : le plateau tient dans un rayon d'environ 22 unités, donc presque tout restait dans la portion la plus douce du dégradé. Nouveaux réglages : plein volume sous 3, silence au-delà de 24, et la courbe est maintenant au carré (pas linéaire) pour que la baisse se sente dès qu'on s'éloigne plutôt qu'en fin de course seulement.

**Sons qui se superposaient → deux mécanismes génériques, pas des correctifs au cas par cas.**
1. **Limiteur de rafales** (`THROTTLE_MS = 110`) : un même son ne peut pas se rejouer moins de 110 ms après lui-même. Corrige les dégâts de zone qui tuent plusieurs ennemis d'un coup, ou une vague qui lâche plusieurs apparitions rapprochées — sans lui, chacun rejouait le son en entier, empilés.
2. **Fenêtre de silence après un son important** (`DUCK_MS = 900`) : après `obs-entree`, `obs-vague-appel`, `obs-victoire`, `obs-defaite`, `obs-base-touchee`, `obs-refus`, `obs-upgrade-ok`, `obs-upgrade-max`, `obs-tour-achat`, `obs-tour-pose` ou `obs-sonar-emission`, tout autre son est coupé pendant ~0,9 s. Directement ce qui était demandé : le début de vague a la place de se faire entendre avant que les premiers spawns n'arrivent par-dessus.
3. **Décalage volontaire pour les sons qui accompagnent le même instant** : la mort d'un ennemi, la scission de l'Écho, la chute du bouclier et la chute de loot se déclenchent tous au même tick JS (un seul `onKill`). `playSfxAtDelayed` retarde les trois derniers de 120-160 ms après le son de mort, pour qu'ils se lisent comme une petite suite plutôt qu'un bruit confus.

Les deux mécanismes vivent dans `audio/sfx.js`, appliqués une seule fois à l'intérieur de `playSfx` — tout ce qui passe par `playSfx`/`playSfxAt`/`playSfxAtDelayed` en profite automatiquement, aucun appelant n'a à s'en soucier.

**Lignes au sol trop épaisses → réduites de moitié.** `levelAntenna.js` : largeur des anneaux lumineux 0,09 → 0,045, largeur des câbles rayonnants 0,16 → 0,08.

## Lisibilité du texte (après premiers essais)

Le statut (`signal / vague / base`) et l'action contextuelle héritaient de `.mg-label`, une classe partagée par tous les mini-jeux pensée pour une légende de deux mots sous un gros chrono (cave, course) : 8px, lettres espacées d'un demi-caractère, 38 % d'opacité, couleur pêche qui ne correspond même pas à l'identité cyan de l'Observatoire. Illisible pour une phrase entière lue en continu pendant la partie.

Corrigé dans `hud.js`, scopé à `#mg-veillee-status`/`#mg-veillee-action` uniquement — les autres mini-jeux gardent `.mg-label` intact : taille 12px, espacement réduit à .1em, couleur cyan à 88 % d'opacité, ombre portée pour le contraste contre le décor 3D. Le rappel du bas et le message central ont reçu le même traitement (tailles et espacements resserrés, opacité relevée).

## Le vrai bug du volume par distance (trouvé après plusieurs tentatives)

Toutes les vérifications précédentes portaient sur `playSfxAt`/`_falloff` eux-mêmes, qui fonctionnaient correctement — le vrai problème n'était pas là. **Les quatre sons de tir des tourelles** (`obs-tir-relais`, `obs-tir-torpille`, `obs-impact-torpille`, `obs-pulse-brouilleur`) appelaient encore `playSfx` (volume fixe) au lieu de `playSfxAt` (volume par distance), un reste de leur premier câblage avant que le système de distance n'existe. Exactement les sons que le joueur écoutait pour tester la distance. Corrigé dans `towers.js`, avec la position de la tourelle comme source — sauf l'impact du Torpilleur, positionné à l'endroit réel de l'explosion plutôt qu'à la tourelle.

**Deuxième bug trouvé au passage, sans lien avec le premier** : l'annonce de porte (`obs-porte-annonce`) se rejouait à *chaque frame* pendant tout le préavis (1,6 s), pas une fois — plus de 150 déclenchements mesurés sur une seule vague. La protection contre les doublons vivait dans `board.js`, mais `clearGateAnnounces()` (appelée juste avant, chaque frame) remettait le drapeau à zéro avant que la protection ne puisse le voir comme "déjà en cours". Déplacé côté `index.js`, où chaque entrée du calendrier de vague porte maintenant son propre drapeau `announced`, résilient à ce genre de remise à zéro par ailleurs légitime (le clignotement visuel, lui, doit se recalculer chaque frame).

Vérifié en conditions réelles : sur une même partie, les gains appliqués sont passés de valeurs figées à 1 à une vraie distribution (0.02, 0.38, 0.51, 0.57, 0.71, 0.94, 1…) selon la distance réelle au moment du tir, et le nombre d'événements sonores sur 12 secondes de vague est passé de plus de 200 à 16.

## Deuxième passe sur le volume et la lisibilité

**Courbe de distance adoucie.** La version précédente (linéaire au carré, silence total au-delà de 24) coupait trop sec : plus rien du tout dès qu'on s'éloignait un peu. Remplacée par une courbe linéaire avec un **plancher** : `NEAR_RADIUS=4`, `FAR_RADIUS=28`, `MIN_VOLUME=0.15` — jamais de silence complet, juste un volume très réduit qui garde un repère sonore de loin. Vérifié précisément : d=0→1, d=10→0,79, d=16→0,58, d=22→0,36, d=28+→0,15 (plancher).

**Fond derrière le statut permanent.** Le texte `signal/vague/base`, toujours affiché, gagne maintenant un fond semi-opaque (`rgba(6,14,24,0.5)`, léger flou, bordure fine cyan) pour rester lisible sur un fond de décor clair — l'ombre portée seule ne suffisait pas dans certaines scènes (planètes lumineuses, ciel étoilé clair). Scopé à `#mg-veillee-status`/`#mg-veillee-action`, sans toucher aux autres mini-jeux.

## Arbre d'évolution élargi + menu de sélection de rang

**Plus de voies au niveau 2, surtout pour la Tourelle.** Avant : deux voies par tourelle, toujours. Après :
- **Tourelle** (relay) — 4 voies : Portée, Cadence, Dégâts (nouveau, réutilise le multiplicateur déjà existant pour le Torpilleur), et **Perforant** (nouveau, vraie mécanique) — le tir continue sur un second ennemi trouvé près de la cible, à dégâts réduits (42 % du tir principal, cette part grandit avec le niveau, plafonnée à 100 %). Situationnel plutôt que strictement supérieur : mesuré au simulateur, plus faible que Portée en usage par défaut (15 % contre 31 % de victoires au rang 7), utile seulement contre des groupes serrés (essaims de Parasites).
- **Torpilleur** — 3 voies : Rayon, Dégâts, + Cadence (nouveau, réutilise le multiplicateur existant).
- **Brouilleur** — 3 voies : Durée, Zone, + Cadence (nouveau, réutilise le multiplicateur existant — permet de rattraper plus vite les ennemis qui entrent dans la zone).
- **Amplificateur** et **Capteur** restent à 2 voies chacun : rien à ajouter sans inventer une mécanique de plus, et ce n'est pas ce qui était demandé en priorité.

`towerStats()` porte maintenant `pierceRange`/`pierceDamage`, et le tir mono-cible (`towers.js`) applique les dégâts via une petite liste `{ e, mult }` au lieu d'une liste plate — c'est ce qui permet au second ennemi perforé d'encaisser moins que la cible principale, sans dupliquer la boucle de dégâts.

**Menu de sélection de rang.** Cliquer sur la carte Observatoire du menu normal de l'antenne n'arme plus directement une partie : il ouvre d'abord un menu listant tous les rangs de 1 jusqu'au rang courant, chacun avec son nombre de vagues et d'itinéraires. Les rangs déjà tenus sont marqués « déjà tenu · rejouer », le rang courant « à découvrir » (mis en évidence). Cliquer un rang lance la partie à ce rang précis.

**Rejouer un rang ne touche pas la progression.** `enterVeillee(rank)` accepte maintenant le rang à jouer (par défaut le rang courant, comme avant) — mais `_endParty` ne fait avancer la progression que si le rang battu est exactement le rang courant (`_rank === getVeilleeRank()`). Gagner un rang déjà tenu ne fait ni avancer ni reculer la difficulté : c'est de l'entraînement gratuit. Vérifié en jeu : rejouer le rang 1 avec une frontière à 3 charge bien le calendrier du rang 1 (5 vagues, 300 signal, 10 PV de base), pas celui du rang 3.

## Bestiaire + zones visuelles

**Case « Ennemis ».** Ajoutée dans le second menu, à côté de Tourelles. Chaque type est verrouillé (« ??? · pas encore rencontré ») tant qu'il n'a jamais été vu en vague réelle — marqué au moment précis du spawn (`markEnemySeen`, `defs.js`), persisté dans la sauvegarde comme le rang. Une fois rencontré, la fiche montre une icône reprenant sa forme et sa couleur réelles (silhouette 2D, pas un rendu 3D) et une description de son comportement, adaptée des commentaires déjà présents dans `ENEMY_DEFS`.

**Zones visuelles par palier de rang.** Trois zones définies dans `defs.js` (`ZONES`) : Antenne (rangs 1-5, cyan, inchangée), Matrice (rangs 6-10, vert sur fond quasi noir), Éclipse (rang 11+, orange sur violet sombre). `enterVeillee(rank)` applique la zone du rang **joué** (donc rejouer un vieux rang dans une zone antérieure re-décore la partie pour sa durée) ; `exitVeillee()` revient à la zone de la **frontière** (la progression réelle), pas à un cyan fixe.

Une seule fonction, `_applyZone()`, retinte les quatre surfaces concernées d'un coup : les lignes de la plaza (`setPlazaSeamColor`), sa pierre (`setPlazaGroundColor`, nouveau), les nœuds et portes (`board.setBoardColor`, nouveau), et le texte du HUD (`hud.setHudTheme`, nouveau — refactor des couleurs de `hud.js` en variable CSS `--obs-rgb` plutôt qu'en dur, pour ne pas avoir à toucher chaque règle à chaque nouvelle zone). Les trois actes de tension au sein d'une partie (repos → blanc → or) restent universels : seul l'acte 1 (repos) porte la couleur de la zone, les deux autres gardent leur sens quelle que soit la zone.

Vérifié en jeu : rang 1 → `170,238,255` (cyan), rang 7 → `110,255,140` (vert), rang 12 → `255,190,120` (orange), avec les lignes au sol et le texte du prompt visiblement verts en capture d'écran au rang 7.

## Zones, suite : sol de la plaza, ciel étoilé et trou noir

**Le sol restait bleu foncé en Matrice malgré `setPlazaGroundColor`.** La plaza a deux surfaces distinctes empilées : les fins anneaux décoratifs de `_buildPlaza` (`_groundMat`, déjà retintés) et le grand cylindre `_floor` posé dessous (`topMat`/`sideMat`), qui est la surface réellement dominante à l'écran et n'était jamais touchée. `setPlazaGroundColor` retinte maintenant les trois matériaux d'un coup (`_groundMat`, `_floorTopMat`, `_floorSideMat`, ces deux derniers désormais conservés en variables de module comme `_floor` l'est déjà).

**Sol « vertex » en zone Éclipse.** Nouvelle fonction `setPlazaWireframe(on)`, qui bascule `.wireframe` sur ces trois mêmes matériaux — volontairement distincte du wireframe global de `world.js` (`setWireframe`, qui recolore toute la scène) et du shader spirale de `level5.js` (`vortexFloor`) : ici seul le sol de la plaza Observatoire passe en fil de fer, rien d'autre dans la scène.

**Ciel et étoiles reteintables par zone.** `setStarsColor(hex)` retinte le nuage de points du champ d'étoiles. `setSkyOverride(hex)` remplace les trois couleurs du dégradé de ciel (`skyMat.uniforms.topColor/midColor/botColor`) par une teinte plate quand `hex` n'est pas `null`, et restaure le dégradé d'origine sinon — c'est ce qui donne à la Matrice son ciel noir uni plutôt que le dégradé bleu nuit habituel.

**Trou noir en zone Éclipse.** Plutôt que de simplement cacher les huit planètes orbitales (`setPlanetsVisible(false)`) en laissant un vide, un neuvième objet orbital les remplace : `_buildBlackHole`, qui réutilise `_makePlanet` avec une sphère et une atmosphère noires (invisibles sur le fond spatial) et un anneau orange — visuellement, seul l'anneau lumineux reste perceptible, ce qui se lit bien comme un trou noir avec disque d'accrétion plutôt que comme un bug de rendu. Sa visibilité est pilotée indépendamment (`setBlackHoleVisible`), pour ne jamais être visible en dehors de la zone Éclipse.

`_applyZone()` pilote maintenant huit surfaces au lieu de quatre : lignes, sol de plaza (pierre + fil de fer), nœuds/portes, HUD, étoiles, ciel, planètes, trou noir — toujours en un seul appel depuis `index.js`.

Vérifié en jeu par inspection directe des matériaux (pas seulement visuelle, un rendu fil de fer sur une géométrie à faible subdivision est difficile à distinguer à l'œil des anneaux décoratifs déjà présents) : rang 1 → aucun wireframe, planètes visibles, trou noir caché, sol `#2e3a58` (Antenne, inchangé) ; rang 7 → sol et ciel `#000000`, planètes cachées, trou noir caché (Matrice) ; rang 12 → wireframe actif sur les trois matériaux du sol, trou noir visible, planètes cachées, sol `#2a1040` (Éclipse).

## Zones, suite : vrai vortex violet, antenne en fil de fer teinté, menu en colonnes

**Le sol Éclipse n'était pas le vortex du shop.** La première version de la zone Éclipse se contentait de passer `.wireframe = true` sur les matériaux du sol déjà en place (teinte orange) — pas le vrai shader spirale violet de l'item du shop (`upgrades.vortexFloor`, cf `level5.js/_makeVortexMaterial`). Or c'est explicitement ce qui avait été demandé (« exactement comme l'item du shop qui modifie le sol »). Corrigé en dupliquant ce shader dans `levelAntenna.js` (aucune dépendance commune entre les deux niveaux à créer pour si peu) et en l'appliquant réellement en échangeant le matériau du dessus de la grande plateforme (`_floor.material[1]`), plutôt qu'en le teintant : `setPlazaVortex(on)` remplace `setPlazaWireframe(on)`. Le champ correspondant dans `ZONES` (`defs.js`) est renommé `wireframe` → `vortex` pour éviter toute confusion — la zone Matrice ne l'active pas, seule Éclipse.

**L'antenne elle-même passe en fil de fer teinté par zone.** Nouvelle fonction `setAntennaWireframe(on, hex)` dans `antenna.js`, qui traverse le groupe 3D de l'antenne et bascule `.wireframe` sur chaque matériau, en mémorisant sa couleur d'origine (`userData._origColor`, écrite une seule fois) pour pouvoir revenir en mode normal sans reconstruire la structure. Piloté par un nouveau champ `antennaWire` dans `ZONES` (`false` en Antenne, `true` en Matrice et Éclipse), toujours avec `z.seam` comme couleur — vert en Matrice, orange en Éclipse, cohérent avec le reste du décor de la zone. `_applyZone()` en `index.js` l'appelle en dernier, après les sept autres surfaces déjà pilotées.

**Menu de sélection de rang réorganisé en colonnes.** Une colonne par zone visuelle (`ZONES`, dans `antenna.js`), teintée de la couleur de sa zone (`--vr-col-color`, dérivée de `seam`) — chaque colonne ne liste que les rangs de cette zone déjà atteints (`min(zone.maxRank, frontier)`), donc une zone pas encore ouverte ne produit simplement aucune colonne plutôt qu'une colonne vide. Les lignes de rang (`.au-row`) passent en layout vertical à l'intérieur des colonnes (nom + aperçu, puis l'étiquette « déjà tenu / à découvrir » en dessous) : les colonnes plus étroites que l'ancienne liste à une seule colonne auraient coupé le texte de l'étiquette en layout horizontal.

Vérifié en jeu (Playwright, inspection directe des matériaux + captures d'écran) : rang 1 → antenne solide (pas de fil de fer), pas de vortex, planètes visibles, cyan inchangé ; rang 7 → antenne en fil de fer vert, sol toujours pierre unie noire (pas de vortex en Matrice) ; rang 12 → antenne en fil de fer orange, sol de la grande plateforme en spirale violette animée (identique au shader du shop). Menu de sélection : 3 colonnes Antenne/Matrice/Éclipse avec 5/5/2 rangs respectivement à la frontière 12, chacune titrée et bordée dans la couleur de sa zone.

**Centre de la spirale recalé sur le hub.** Le shader vortex de `level5.js` calcule `r`/`a` directement à partir des coordonnées monde, en supposant implicitement un centre à l'origine (0,0) — vrai pour ce niveau-là, faux pour l'Observatoire dont la plaza est décalée en `(HUB_X, HUB_Z) = (0, -20)`. Le cœur de la spirale tombait donc hors de la plateforme, visible seulement sur un bord. Ajout d'un uniform `uCenter` (fixé à `HUB_X, HUB_Z` à la création du matériau) soustrait des coordonnées avant de calculer `r`/`a` — le cœur de la spirale est maintenant sous l'antenne, comme le reste du décor centré sur elle.

## Zones, suite : les planètes reviennent en Éclipse, en fil de fer

La première version de la zone Éclipse cachait les planètes pour les remplacer par le trou noir. Demande de les remettre, mais en fil de fer — cohabitant avec le trou noir plutôt qu'échangées contre lui. `ZONES.Éclipse.planets` repasse à `true` ; nouvelle fonction `setPlanetsWireframe(on, hex)` (`levelAntenna.js`), appelée dans `_applyZone()` avec le même couple `(z.antennaWire, z.seam)` que l'antenne — les deux basculent ensemble, dans la même couleur, sans champ dédié supplémentaire dans `ZONES`.

**Petit refactor au passage.** `setAntennaWireframe` et `setPlanetsWireframe` faisaient exactement la même chose (traverser un groupe, teinter+wireframer chaque matériau, mémoriser la couleur d'origine dans `userData` pour pouvoir revenir en arrière). Extrait en `setGroupWireframe(group, on, hex)` dans `world.js`, à côté du `setWireframe` global existant — les deux fonctions n'en sont plus que des appels d'une ligne. Contrairement à `setWireframe` (global, scène entière, cf item du shop), celui-ci est scopé à un sous-arbre précis.

Vérifié en jeu : rang 7 (Matrice) inchangé, planètes toujours cachées ; rang 12 (Éclipse) — les huit planètes réapparaissent en fil de fer orange, aux côtés du trou noir et de l'antenne, elle aussi en fil de fer orange, sur le sol en spirale violette.

## Brainstorm stratégie : pourquoi « toujours pareil »

Retour terrain après avoir joué plusieurs parties : peu importe le tirage aléatoire des itinéraires, la pose de tourelles converge toujours vers la même solution.

**Cause identifiée, chiffres à l'appui.** Les anneaux de pose sont espacés d'environ 5 unités (`RING_RADII = [5.75, 10.75, 15.75, 21.75]`), mais la portée de base des tourelles valait 8 à 9 (`relay: 9`, `torpedo: 8`, `jammer: 8.5`) — largement plus que cet espacement. Une seule tourelle sur l'anneau intérieur (r=10.75) couvrait de r≈1,75 (quasi la base) à r≈19,75 (quasi la porte) : la quasi-totalité du plateau, quel que soit l'itinéraire réellement tiré. N'importe lequel des 20 emplacements donnait une couverture proche du total — la seule vraie décision qui restait était de répartir assez de tourelles pour couvrir les 10 rayons, un problème qui a toujours la même solution (les répartir uniformément).

**Piste retenue pour un premier essai : réduire la portée sous l'espacement des anneaux.** `relay`/`torpedo` : 9/8 → **7**. `jammer` : 8,5 → **7,5**. Avec range=7, une tourelle sur l'anneau intérieur (r=10,75) couvre r=3,75 à r=17,75 : elle n'atteint plus ni la base (manque 3,75) ni la porte (manque 4). Une tourelle sur l'anneau extérieur (r=15,75) couvre r=8,75 à r=22,75 : l'inverse, elle intercepte près de la porte mais ne peut plus finir le travail près de la base. Ce sont deux rôles radiaux réellement différents désormais, pas une différence cosmétique.

**Coût mesuré au simulateur — net, sans enjolivure.** Le taux de victoire chute nettement plus vite qu'avant à partir du rang 4 (mixte, 200 parties/rang) :

| rang | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| avant (range 8-9) | 87-91% | 83-86% | 57-65% | 52-55% | 45-54% | 47-54% | 30-33% |
| après (range 7-7,5) | 81-85% | 79-83% | 47-52% | 23-36% | 17-24% | 10-13% | 1-6% |

Moins de redondance entre tourelles voisines veut dire moins de fenêtres de tir cumulées sur un même ennemi — un vrai durcissement, pas juste un artefact.

**Réserve sur la mesure elle-même.** L'heuristique de pose du simulateur (`pickNode`, mode « couverture ») score chaque nœud au nombre brut de points de chemin dans sa portée, SANS déduire ce qu'une tourelle déjà posée couvre déjà. À grande portée cette approximation compte peu (tout est de toute façon sur-couvert) ; à portée réduite, où la redondance devient un vrai choix à faire, cette heuristique gréedy risque de sous-estimer ce qu'un joueur humain qui voit le plateau en entier peut obtenir en espaçant mieux ses tourelles. Le vrai test est donc en jeu, pas au simulateur — ce tableau donne un ordre de grandeur, pas un verdict.

**Non touché pour l'instant** : l'économie (`ECONOMY`, `enemyReward`, `waveEnemyHP`…) et la portée de l'Amplificateur (7, inchangée — c'est un mécanisme de clustering entre tourelles, pas de couverture de chemin, pas concerné par ce levier). Si le ressenti en jeu confirme que c'est trop dur à partir du rang 4, la compensation ira du côté du budget de signal ou du temps de répit plutôt que remonter la portée, pour garder l'effet structurel obtenu.

## Retours de partie : arbre à chaque niveau, et durcissement du début de partie

**Voie rejouable à chaque amélioration, pas seulement au niveau 2.** Avant : le choix de voie n'apparaissait qu'au passage niveau 1→2, figé pour le reste de la partie (`BRANCH_LEVEL`). Demande explicite de plus de liberté — `needsBranchChoice(t)` devient simplement `t.level < TOWER_MAX_LEVEL` : les quatre montées de niveau (1→2 jusqu'à 4→5) rouvrent chacune le choix. Rechoisir une voie DIFFÉRENTE de la précédente ne cumule pas les deux — le multiplicateur de voie porte sur le niveau courant, pas sur le nombre de fois qu'une voie a été prise (cf `towerStats`, inchangé) — donc changer d'avis en cours de partie ne fait perdre ni gagner de puissance brute, ça permet juste de se réorienter (une Tourelle montée en Portée peut finir en Perforant si les Parasites arrivent en essaim serré). `BRANCH_LEVEL` retiré de `defs.js` (plus aucun site d'appel). Le texte du panneau (`dialogues.js/branchHint`) ne dit plus « définitif pour la partie ». Aucun impact sur l'équilibrage : le simulateur ne rechoisit jamais de voie (`pickBranch` = toujours `branches[0]`), un cas particulier déjà couvert par le nouveau système, donc pas de repassage nécessaire.

**Portée de l'Amplificateur : 7, inchangée** — c'est un mécanisme de clustering entre tourelles (bonus aux voisines dans son rayon), pas de couverture de chemin, donc pas concerné par la réduction de portée des tourelles offensives (cf section précédente).

**Retour : le début de partie est devenu le vrai point dur.** Confirmé par le joueur après avoir testé la réduction de portée — une fois le board construit, la défense devient nettement plus forte (accumulation des niveaux + du nombre de tourelles), mais les toutes premières vagues, avec 2-3 tourelles non montées en niveau, sont nettement plus tendues qu'avant. Cohérent avec la cause structurelle (moins de redondance entre tourelles proches) : elle pèse proportionnellement plus quand on a PEU de tourelles qu'une fois le board dense.

**Ajustement : `ECONOMY.baseSignal` 300 → 340.** Une dotation de départ plus large finance soit une quatrième pose partielle, soit une première amélioration dès la vague 1 — exactement le levier qui compte le plus tôt dans la partie, puisque le budget de départ pèse proportionnellement moins à mesure que le rang (et sa dotation par itinéraire) grossit. Mesuré au simulateur (mixte, 200 parties/rang) : rang 1 quasi inchangé (80→83 %, le prix des tourelles rend la dotation discontinue), rang 2-3 nettement adouci (79→89 %, 47→56-69 %), rang 5-7 quasiment pas affecté (22-28 % contre 22-28 % avant) — l'ajustement cible bien le début sans re-buffer la fin de partie déjà jugée assez forte.

## Débloquage temporaire pour test

`saveManager.js` force actuellement `setVeilleeRank(12)` au chargement (commentaire `⚠️ TEMPORAIRE`), pour permettre de tester les trois zones sans les regagner une par une manuellement. À retirer une fois les zones validées, pour repartir proprement du rang 1.
