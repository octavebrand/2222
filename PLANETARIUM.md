# PLANÉTARIUM — nouvel ordre de l'histoire et refonte du niveau espace

Programme décidé en brainstorm du 10 au 13/11/2026. Blocs A et B codés le 13/11 (non commités) ; voir l'état en bas.

Ce document suffit pour travailler : il dit quoi faire, où, dans quel ordre, et ce qui a été refusé.

---

## Mode d'emploi

« On lance le programme de PLANETARIUM.md » veut dire : exécuter les chantiers ci-dessous **dans l'ordre**, par blocs, en s'arrêtant à la fin de chaque bloc pour que l'utilisateur teste en jeu.

| Bloc | Chantiers | Arrêt |
|---|---|---|
| **A** | 1. Ordre de l'histoire · 2. Dégraissage · 3. Quête du Vicieux | Test en jeu |
| **B** | 4. La séance · 5. Lien avec l'antenne | L'utilisateur regarde la séance, puis compose son morceau |
| **C** | 6. ARIA à choix · 7. Textes du sonar | Décision sur ARIA après le premier jet |

À la fin de chaque chantier :

1. Cocher la case dans « État » en bas de ce document.
2. Dire à l'utilisateur ce qu'il doit tester en jeu (les listes « À tester » ci-dessous).
3. Lister les fichiers de `2222/dialogues/` touchés et les clés modifiées (il les édite en parallèle).
4. Mettre à jour RULES.md et CLAUDE.md si le chantier change une règle ou une description.

Les questions ouvertes ont toutes une **réponse par défaut** (section « Questions ouvertes »). On avance avec le défaut sans redemander, et on le signale dans le compte rendu.

### Règles de travail propres à ce programme

- **Textes** : tout texte nouveau va dans `2222/dialogues/<niveau>.js`, marqué `// PLACEHOLDER`. C'est un premier jet : l'utilisateur écrit les textes définitifs. Ne pas réécrire ses textes existants au-delà de ce que le chantier demande.
- **Jamais « Madère »** : code `mountains`, joueur et docs « Montagne » / « la montagne ».
- **Pas de planche jouable** pour ce programme (décision de l'utilisateur : trop coûteux pour du jetable). On code directement dans le jeu.
- **Vérifier la compilation sans toucher `dist/`** (c'est le dossier déployé sur Surge) : `npx vite build --outDir <dossier temporaire>`.
- **Pas de commit** sans demande. L'arbre de travail contient beaucoup de modifications en cours de l'utilisateur.
- Les numéros de ligne cités sont des repères du 13/11 : les revérifier avant d'éditer.

---

## Ce qui est décidé

### L'ordre

forêt → océan → montagne → planétarium (`space`) → île → désert → ville.

But : le meilleur mode du jeu, le shooter de l'île, arrive plus tard, et il faut que le joueur ait envie d'aller jusque-là. La station de la montagne reste ouverte dès le relevé fini : c'est l'avant-goût du shooter. Pas de « promesse » ni de signal de l'île ensuite.

### Le lieu

Le niveau `space` devient **le planétarium**, la salle des mondes : l'endroit où la civilisation a cherché où fuir, et où elle a vendu le départ à sa population. Mi-publicité, mi-spectacle. Le code garde le nom `space` ; le joueur lit « Planétarium ».

**Deux échelles :**

- **Les voisines.** Les 8 grosses planètes en orbite sous le dôme sont la maquette du système. Ce sont les mêmes que dans le ciel de l'antenne, où elles tournent vraiment. Dans le code c'est déjà le cas : les `SOURCES` de `observatory.js` (champ `body`) pointent sur les mêmes astres que les `makePlanet` de `space.js`, dans le même ordre. Inhabitables.
- **Les exoplanètes.** Les candidates lointaines, étudiées pour leur habitabilité, sont des points sur la voûte. Une seule a été retenue, très loin. C'est ce qui explique une sonde qui communique mal et des messages qui arrivent trop tard.

**Le décor actuel reste**, avec un sens :

| Aujourd'hui | Dans le planétarium |
|---|---|
| 8 planètes en orbite | La maquette du système |
| Champ d'étoiles | La carte des candidates, avec le monde retenu marqué |
| Sol hexagonal | Le plancher de projection |
| 200 boules de couleur | Les maquettes des mondes candidats, écartés un à un |
| 15 colonnes | Les piliers de la salle |
| L'Entité (icosaèdre bleu en fil de fer) | Le projecteur de la salle. Elle lance le wireframe, qui devient son recalage |
| Terminal d'ARIA | La machine de la salle, voix de la séance |
| Cage et créatures | La prison du Vicieux |

### La séance

> Refaite le 30/12 (pub télé classique, fissure avec le journal des transmissions) : la description à jour est dans RULES.md, « Planétarium — la séance ». Ce qui suit est le premier plan.

À la première arrivée, le planétarium joue sa séance : une présentation d'époque, sur le ton d'une publicité. **Pas de spectateurs.** Environ une minute. On peut la revoir en le demandant à ARIA.

Elle a **son propre morceau**, que l'utilisateur composera après avoir vu la cinématique. Elle est donc d'abord réglée au chrono, sans musique.

Déroulé :

1. Noir. Les dalles s'allument sous la sonde. ARIA : « Ah… quelqu'un. » (sa réplique d'ouverture, `ARIA.opening`).
2. **Acte 1, les voisines.** Les 8 planètes démarrent une à une. La publicité les écarte : trop chaude, gazeuse, sans eau. « Autour de nous, rien d'habitable. »
3. **Acte 2, plus loin.** La maquette recule, la voûte se remplit d'étoiles. Des centaines de candidates, une retenue : « notre nouvelle maison ».
4. **La fissure.** La sonde reconnaît les coordonnées du point retenu : c'est l'adresse de ses transmissions. « Coïncidence. Note ignorée. » Le joueur comprend avant elle. La vraie révélation reste au désert, avec la Sphère rouge.

### Le lien avec l'antenne

Il doit être explicite, puisqu'on tire des ressources de ces planètes. Les astres de l'Observatoire restent sans nom tant que la séance n'a pas été vue : le joueur ouvre l'Observatoire dès l'océan, utilise ce ciel sans le comprendre, et le planétarium le lui explique. La séance emploie les noms de l'Observatoire.

### La quête du Vicieux

Enchaînement : première apparition du fantôme à la montagne (à l'objectif), photo montrée au vieillard, traque en trois clichés à la cage du planétarium, libération des créatures.

Elle doit devenir lisible. Ce qui manque est **l'outil** : rien ne dit que seul l'appareil photo montre le Vicieux. Les créatures le diront en clair. Pas de compteur à l'écran.

**Récompense :** les créatures se dispersent dans le monde (on en retrouve une dans chaque niveau : le même PNJ, un dialogue par niveau), et une traînée cosmétique à leur image.

### ARIA

Le chat avec une IA en direct ne marche pas sur le jeu déployé (l'appel `/api/terminus-chat` n'existe que dans le serveur de dev) et ne se joue pas à la manette. ARIA devient un **dialogue à choix** dans le même écran de terminal :

- C'est le seul endroit où la sonde répond. Le joueur choisit entre la réponse de protocole et la réponse sincère. ARIA est son miroir : une machine laissée par les mêmes gens.
- L'attitude du joueur décide de la version. Traitée en machine, elle récite la publicité. Reconnue, elle raconte le départ tel qu'il s'est passé. La séance donne la version officielle, ARIA la vraie.
- Le score caché, la surchauffe au bout de 8 échanges et la victoire jamais expliquée restent.

L'intérêt dépend de l'écriture : la décision finale se prend après un premier jet.

### Refusé, ne pas reproposer

- Gravité faible dans le niveau.
- Des spectateurs dans la salle.
- Un compteur à l'écran pour la traque.
- Un signal ou une « promesse » de l'île à la fin du planétarium.
- Conditionner la porte de la station à la radio de l'île.
- Adoucir Pluie infinie (pas pour le moment).
- Remplacer le sonar du niveau par des bornes par planète.

---

## Chantier 1 — Ordre de l'histoire

**1.1 L'ordre.** `2222/levelIds.js:27` :
`STORY_ORDER = [LV.FOREST, LV.OCEAN, LV.MOUNTAINS, LV.SPACE, LV.ISLAND, LV.DESERT, LV.CITY]`.
Portails, déblocages (`unlockLevel(storyNext(...))`), guidage de la forêt et Walkman suivent seuls. Les saves aussi : `applyLoad` (`saveManager.js:75-79`) débloque tout niveau situé avant le dernier débloqué. Mettre son commentaire à jour.

**1.2 L'éveil de l'appareil photo passe à la montagne.**

- Aujourd'hui : `levels/island.js:604-611` joue `playOpticModule` 1,4 s après l'arrivée, puis `grantCamera()` et `save`. `stopOpticModule()` et le timer sont nettoyés au `unload`.
- Déplacer ce bloc dans `load()` de `levels/mountains.js`, avec la même condition (`!isPhotoUnlocked() && !isExplorationMode()`) et le même nettoyage au `unload`. Le retirer de l'île, avec ses imports devenus inutiles.
- Ajouter `needsCamera: true` à la zone photo de la montagne (`initPhotoZone`, vers `mountains.js:740`), pour que P ne marche pas avant la cinématique.
- Le monologue `l3_releve` (« Sonar inutile… Touche P : objectif. ») part aujourd'hui au chargement : le déclencher à la fin de la cinématique quand elle joue.
- La bulle `TUTORIAL.photo` passe de `dialogues/island.js` à `dialogues/mountains.js`, et l'assemblage de `dialogues.js:56` suit.
- La cinématique n'est pas sur le socle `cinematics/` (elle a sa propre boucle) : vérifier qu'elle tient sous la pluie permanente de la montagne.
- Pas de cas bloquant pour les anciennes saves : on ne peut atteindre l'île qu'en chargeant la montagne, et toute save qui a visité l'île a déjà l'appareil.

**1.3 La radio de l'île garde son introduction.** Le drapeau `_played` (`minigames/islandShooter/index.js:186`, mis à vrai à la fin de n'importe quelle mission) fait sauter le premier dialogue de la radio (`radio.js:82`). Avec le nouvel ordre, on aura joué Pluie infinie avant : la radio s'ouvrirait directement sur son lobby. Faire dépendre ce test des missions de la radio seulement (`RADIO_IDS`), pas de la mission 7.

**1.4 Le nom affiché.** `dialogues/common.js:211`, `WALKMAN.places.space` : « Planétarium ».

**1.5 En-têtes et commentaires.** Rang du niveau en tête de `dialogues/mountains.js` (3e), `space.js` (4e, « niveau Planétarium ») et `island.js` (5e) ; commentaire de `levels/city.js:666` ; en-tête de `minigames/opticModule.js`.

**1.6 Docs.** CLAUDE.md : ligne « Ordre de l'histoire », « island, 3e dans l'histoire », descriptions de `photo.js`, `opticModule.js` et `space.js`. RULES.md : paragraphe « Ordre de l'histoire ≠ index » (vers la ligne 40).

**Textes à signaler à l'utilisateur, sans les réécrire :**

- `SPHERE_ROUGE` de `space.js` (« on parlera au prochain niveau ») : le prochain est maintenant l'île.
- `MONOLOGUES.l9_ile` de `island.js` : retombe dans le protocole après deux niveaux qui montent en émotion.
- Le premier dialogue de la radio (`dialogues/island.js`) : il présente le shooter comme nouveau.

**À tester :** nouvelle partie jusqu'à la montagne (l'objectif s'éveille sous la pluie, P marche ensuite, le panorama ouvre le portail du planétarium) ; la porte de la station ; le sonar du planétarium ouvre l'île ; sur l'île, pas de cinématique d'objectif, et la radio fait son introduction même après une partie de Pluie infinie ; une ancienne save se charge.

---

## Chantier 2 — Dégraissage du planétarium

**2.1 Retirer Attrape et Mémoire.** Dans `levels/space.js` : imports (l. 10-11), `load` (l. 627-628), `stop` (l. 667-668), `update` (l. 749-750). Supprimer `minigames/catch.js` et `minigames/memory.js` (aucun autre fichier ne les importe). Nettoyer RULES.md.

**2.2 Retirer la course de la Sphère rouge dans ce niveau.** `npc.js:191` : `RACE_ENABLED_LEVELS = [LV.OCEAN]`. Mettre à jour le commentaire de `dialogues.js:45`. Sa réplique (`SPHERE_ROUGE` de `dialogues/space.js`) propose encore une course : le signaler.

**2.3 L'Entité devient le projecteur.** Son nom (`'L\'Entité'`, en dur dans `space.js:379`) passe dans `dialogues/space.js`. Ses répliques (`DIALOGUES.l2_entite`, `MONOLOGUES.l2_entity`) sont à réécrire par l'utilisateur ; l'actuelle (« le monde s'est fragmenté… retrouver les nœuds perdus ») colle presque. Le wireframe ne change pas.

**2.4 Instancier les boules.** `space.js:585-599` crée 200 `Mesh` séparés, chacun avec sa géométrie et sa matière. Les passer en un `InstancedMesh` (rayon par échelle, couleur par instance), **sauf les quatre nœuds du wireframe** (`_decoBalls[10]`, `[45]`, `[90]`, `[140]`), dont `wireframe.js` remplace la matière. Garder les mêmes tirages, dans le même ordre, et les `occupiedPositions`. L'émissif propre à chaque boule (12 %) ne passe pas par instance : le compenser, comparer l'image avant et après. Si l'image change, laisser tel quel et le signaler.

**À tester :** le niveau a le même aspect ; le wireframe se lance et se termine ; la Sphère rouge parle sans lancer de course ; la course marche toujours dans l'océan.

---

## Chantier 3 — Quête du Vicieux

**3.1 Les textes** (premiers jets `PLACEHOLDER`, à réécrire par l'utilisateur dans son style) :

| Fichier | Clé | Ce que le texte doit faire passer |
|---|---|---|
| `dialogues/mountains.js` | `DIALOGUES.l3_vieillard` | Personne n'a jamais vu le fantôme : il voudrait une preuve. La dernière réplique parle du « monde parallèle bizarre » : c'est le planétarium |
| `dialogues/mountains.js` | `DIALOGUES.l3_vieillard_photo` | La méthode : seul l'appareil le montre, une photo le fait fuir, plusieurs le font céder. Il est près des créatures |
| `dialogues/space.js` | `DIALOGUES.l2_fantomes` | Il est ici, autour de la cage ; on ne le voit pas à l'œil nu ; utilise ton appareil photo. Retirer « dans le niveau précédent », qui envoie à l'envers |

La traque marche déjà à la cage sans les deux premières étapes (`vicieux.js`, `makeHuntedVicieux`). On ne la verrouille pas.

**3.2 Les créatures se dispersent.** Une fois `vicieux:libere` acquis (`FREED_KEY`, `space.js:287`), une créature apparaît dans chaque niveau de l'histoire sauf le planétarium (où elles errent déjà).

- Le dessin vient de `makeGhostMesh` (`space.js:181`) : le sortir dans un fichier partagé (`2222/mignon.js`) qui pose la créature, crée son PNJ (`hitR`) et sait se retirer au `unload`.
- Placement par `isFreeSpot`, puis `occupiedPositions`. Dans les niveaux à graine (forêt, montagne) : `randStream('mignon')` avant le placement, en dernier, pour ne pas décaler la disposition par défaut.
- Répliques : une clé par niveau dans `dialogues/<niveau>.js` (forêt, océan, montagne, île, désert, ville), en `PLACEHOLDER`. Le nom du PNJ dans `dialogues/common.js`.
- Attention : `_freeCreatures` est aussi appelée au chargement en mode exploration. La récompense se donne dans le rappel `onFreed` de la traque, pas dans cette fonction.

**3.3 La traînée.** Nouvelle entrée sans recette dans la liste `trail` de `cosmetics.js`, dessinée dans `makeTrail` (`cosmetics.js:165`), donnée à la libération par `addLook('trail', …)` (`inventory.js:68`). Vérifier comment le mécano et le menu Tab affichent un cosmétique sans recette. Texte dans `LOOKS`.

**À tester :** la chaîne complète depuis la montagne ; l'arrivée directe à la cage ; après la libération, une créature dans chaque niveau et la traînée dans le menu Tab ; la disposition par défaut de la forêt et de la montagne n'a pas bougé.

**→ Fin du bloc A : arrêt, test en jeu.**

---

## Chantier 4 — La séance

**4.1 La cinématique.** Nouveau script `2222/cinematics/seance.js`, sur le socle (`queueCinematic`, une seule fois, Échap pour passer). Modèle à suivre : `cinematics/oceanDive.js`, une cinématique d'arrivée mise en file depuis le `load()` du niveau. Ajouter son entrée dans `devCinematics.js`.

- Mise en file au premier chargement de `space.js`, hors mode exploration. Le monologue d'arrivée `l2_arrival` passe après.
- Elle pose un drapeau (`cine:seance`) relu par le chantier 5 et par ARIA.

**4.2 Le déroulé au chrono** (à noter en tête du fichier, l'utilisateur compose dessus) :

| Temps | Ce qu'on voit |
|---|---|
| 0 à 10 s | Noir. Les dalles s'allument sous la sonde. Réplique d'ARIA |
| 10 à 35 s | Acte 1 : les 8 planètes démarrent une à une, environ 3 s chacune, avec son nom et pourquoi elle est écartée |
| 35 à 55 s | Acte 2 : la maquette recule, la voûte se remplit d'étoiles, un point est retenu |
| 55 à 62 s | La fissure : la sonde reconnaît les coordonnées |

**4.3 Avec ce qui existe.** Pas de nouveau décor : les planètes (`_planets`, animées dans `updateLevel2`) sont masquées puis révélées ; le champ d'étoiles (`makeStarfield`) monte en opacité ; le sol hexagonal s'allume. Seul ajout : le repère du monde retenu sur la voûte, qui reste dans le niveau ensuite. Aucun `PointLight` en plus (le niveau en a déjà, budget de 3).

**4.4 Les textes.** Nouvel export `SEANCE` dans `dialogues/space.js` (`PLACEHOLDER`), à ajouter à l'assemblage de `dialogues.js`. Les noms des 8 planètes viennent de `OBSERVATOIRE.sources` (`dialogues/antenna.js`), par le champ `body` des `SOURCES`.

**4.5 Le son.** Pour l'instant, la musique du niveau. Quand le morceau de l'utilisateur existera : slug `seance` (`public/audio/seance.mp3`, `audio/cues/seance.js`), et la cinématique sera recalée sur ses phrases.

**À tester :** première arrivée au planétarium ; Échap ; pas de rejeu à la deuxième visite ; le niveau est intact après la séance.

---

## Chantier 5 — Lien avec l'antenne

- `observatory.js:35`, `_name` : tant que `cine:seance` n'est pas acquis, afficher un libellé générique (nouvelle clé dans `OBSERVATOIRE`, `dialogues/antenna.js`). En mode exploration, les noms sont visibles.
- Cyclope (la lune) et l'Abîme (le trou noir, visible à la Parabole III) ne sont pas dans la maquette : les laisser comme aujourd'hui.

**À tester :** l'Observatoire avant et après la séance.

**→ Fin du bloc B : arrêt. L'utilisateur regarde la séance et compose son morceau.**

---

## Chantier 6 — ARIA à choix

**6.1 Premier jet d'abord.** Écrire dans `dialogues/space.js` (`ARIA`) une première version des échanges : à chaque tour, une réplique d'ARIA et trois réponses de la sonde (protocole, neutre, sincère), chacune avec son effet sur le score caché. **S'arrêter là et montrer le texte à l'utilisateur** : il décide si on continue.

**6.2 Si c'est validé.** Ajouter le mode à choix à `minigames/terminus.js` (l'écran du terminal ne change pas) : 8 échanges au plus, surchauffe, victoire au-delà du seuil (`_onAriaWin`, `space.js:476`). Jouable à la manette. Le chat libre reste accessible en dev seulement.

**6.3 Revoir la séance.** Une entrée « relancer la séance » au terminal, dès que la séance a été vue.

**6.4 Si ce n'est pas validé.** ARIA devient un PNJ classique : ses répliques, et l'entrée « relancer la séance ».

Mettre TERMINUS.md à jour. À signaler : le terminal est daté de 1986, alors que le lore parle de centaines de milliers d'années.

---

## Chantier 7 — Textes du sonar du planétarium

Le sonar reste la jauge du niveau, sans changement de mécanique. Premiers jets `PLACEHOLDER` dans `dialogues/space.js`, autour des mondes et de la salle : `SONAR.fixed`, `SONAR.nodes` (aujourd'hui « Prélèvement effectué » quatre fois), `SONAR.completion`, `MONOLOGUES.l2_arrival`.

**→ Fin du bloc C.**

---

## Questions ouvertes (et réponse par défaut)

| Question | Par défaut |
|---|---|
| La course de la Sphère rouge dans l'océan | Elle reste ; on ne la retire que du planétarium |
| Le nom « Circuit Espace » | Inchangé |
| Le nom des créatures (« Créatures » en jeu, « Mignons » dans LORE.md) | « Créatures » |
| La créature dispersée souffle-t-elle un indice sur la quête du niveau ? | Non pour l'instant : une réplique simple par niveau |
| Les voisines ont-elles été minées (ce qui explique les matériaux de l'Observatoire) ? | Oui, dit dans le texte de la séance, en `PLACEHOLDER` |
| Les transmissions visent-elles le monde retenu ailleurs que dans le texte ? | Non : seulement la réplique de la fissure |
| Pluie infinie trop dure en premier contact ? | On ne touche à rien ; à revoir si elle bloque en jeu |

## Hors programme

- Le circuit Espace en rail shooter (prévu, chantier à part, méthode des circuits Forêt et Océan).
- Le flash du passé des stèles du planétarium : le vrai jour du départ (« le 11 »), en contraste avec la publicité. Modèle : `cinematics/monolithOcean.js`.
- Le recalage des prix (ECONOMIE.md) : le butin de la radio arrive un niveau plus tard.

---

## État

- [x] Nettoyage de « Madère » : textes du joueur, commentaires, noms de fonctions, CLAUDE.md, RULES.md (13/11, non commité, non testé en jeu)
- [x] 1. Ordre de l'histoire
- [x] 2. Dégraissage du planétarium
- [x] 3. Quête du Vicieux

  Bloc A (13/11) : compilé, vérifié en headless (montagne : cinématique de l'objectif sous la pluie ; planétarium : boules instanciées, pas d'erreur de shader ; créature présente en forêt, océan, désert en exploration). En attente du test en jeu.
- [x] 4. La séance
- [x] 5. Lien avec l'antenne

  Bloc B (13/11) : séance codée au chrono, refaite le 14/11 en pub télé HORIZONS (premier jet jugé « facile, pas beau » ; direction validée sur images de référence : synthwave dosée + film d'accueil + film de mission), vérifiée en headless de bout en bout ; Observatoire sans noms avant la séance. Stèle « RADIOACTIVITÉ IMPORTANTE » retirée du planétarium (demande de l'utilisateur). En attente : l'utilisateur regarde la séance et compose son morceau.
- [ ] 6. ARIA à choix
- [ ] 7. Textes du sonar
