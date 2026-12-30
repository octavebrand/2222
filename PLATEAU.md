# PLATEAU — le plateau télé, le Protocole et les PNJ

Programme décidé en brainstorm le 23 et le 24/12/2026. Point de départ : un nouveau joueur se perd. Le lore, le farming, la data, le shooter et les courses vivent chacun de leur côté. Le shooter, qui est la partie combat du jeu, passe pour un mini-jeu accessible par une radio du 5e monde.

Ce document dit quoi faire, où et dans quel ordre. Le lire en entier avant d'y toucher.

---

## Mode d'emploi

« On lance le programme de PLATEAU.md » veut dire : exécuter les chantiers ci-dessous **dans l'ordre**, par blocs, en s'arrêtant à la fin de chaque bloc pour que l'utilisateur teste.

| Bloc | Chantiers | Arrêt |
|---|---|---|
| **A** | 1. Planche du plateau | L'utilisateur valide la planche |
| **B** | 2. Le niveau plateau · 3. Les programmes · 4. L'île | Test en jeu |
| **C** | 5. Le rabatteur · 6. Les visites guidées · le fil de la forêt | Test en jeu |
| **D** | 7. La fiche du menu Tab · 8. Les rôles et les quêtes des PNJ | Test en jeu |
| **E** | 9. Le journal du Protocole et le « Précédemment… » | Brainstorm des ordres d'abord, puis test |

À la fin de chaque chantier :

1. Cocher la case dans « État » en bas.
2. Dire à l'utilisateur quoi tester en jeu.
3. Lister les fichiers de `2222/dialogues/` touchés et les clés modifiées (il les édite en parallèle).
4. Mettre à jour RULES.md et CLAUDE.md si le chantier change une règle ou une description.

Les questions ouvertes ont une **réponse par défaut** : on avance avec, sans redemander, et on le signale.

### Règles de travail

- **Textes** : tout texte nouveau va dans `2222/dialogues/`, marqué `// PLACEHOLDER`. Un niveau nouveau a son fichier (`dialogues/plateau.js`), ajouté à l'assemblage de `dialogues.js`.
- **Planche jouable avant le code** pour le plateau (chantier 1) : c'est un lieu où le joueur passe beaucoup de temps, il doit être validé à l'œil.
- **Vérifier la compilation sans toucher `dist/`** : `npx vite build --outDir <dossier temporaire>`.
- **Pas de commit** sans demande.

---

## Ce qui est décidé

### Le shooter est un divertissement de l'ancien peuple

Pendant qu'il épuisait son monde, l'ancien peuple jouait à la guerre, aux donjons et aux jeux télévisés. Ces programmes tournent encore. Les missions du mode de tir sont ces programmes.

Ce cadre explique ce qui paraissait arbitraire : la cartouche du donjon, la soucoupe, le voyage dans le temps, les mammouths, le public de droïdes. Ce sont des émissions, pas des événements.

### Deux sortes de combats

- **Les programmes, au plateau** : des jeux. On les rejoue, on y gagne du butin et des records.
- **Les missions uniques, dans le monde** : réelles. Une par lieu, sa victoire change le lieu.
  - **Pluie infinie** (montagne, porte de la tour) : déjà fait, c'est le modèle.
  - **Marée haute** (île) : reste sur l'île, lancée par la radio. La radio ne lance plus qu'elle.

### Le plateau télé

- **Un satellite de la planète**, comme l'antenne : `SATELLITES` de `worldMap.js` et son orbite dans `ORBITS` de `worldGlobe.js`, joignable avec M depuis n'importe quel monde.
- **Accessible dès le début du jeu.** Les satellites le sont déjà par construction (`_reachable`).
- **La machine à capsules y est**, plus sur l'île.
- **Un design plus fun que l'Observatoire** (l'antenne), et **pas celui de l'arène**. Un vrai plateau télé : faux décors de style exotique, quelques droïdes qui y travaillent, les éléments d'un plateau (projecteurs, caméras, perches, câbles, régie, panneaux lumineux, gradins). De l'arène, on ne reprend que la technique (public instancié, aucune PointLight).
- On y lance les programmes depuis le plateau, pas depuis une radio.

### Le rabatteur

Déplacé à l'océan le 27/12 (la forêt en montrait trop d'un coup, voir « Le fil de la forêt »). Un PNJ lance au joueur : *« Eh ! Il faut que tu essaies les combats du plateau télé ! »* C'est un droïde du public du plateau (même modèle que dans l'arène), venu faire de la réclame. Il donne le lieu et l'envie. Le joueur sait qu'il existe un endroit où se battre et comment y aller.

### L'onglet Protocole

Un onglet du menu Tab : les ordres de mission de la sonde, monde par monde (« Analyser le sol », « Localiser une source d'eau », « Transmettre »…). Il dit au joueur **quoi** faire. C'est aussi le journal où l'on retrouve où on en est, quand on est perdu ou qu'on revient après une absence. Le jeu n'a pas à cacher le chemin par principe (FFX, linéaire, où l'on sait toujours quoi faire, est une inspiration parmi d'autres).

Il porte le lore : ce sont les ordres des expéditeurs. Ils deviennent suspects au fil du jeu, le joueur peut refuser de les remplir après la révélation, et le Protocole s'éteint pendant le silence (phase 3 de LORE.md). Les textes existants l'annoncent déjà (« Début du protocole de collecte », « zone 13 terminée. Passons à la zone suivante »).

### Guider le joueur qui débute

Décidé le 27/12, après avoir vu un nouveau joueur se perdre. Il doit comprendre quelles sont les ressources, comment les collecter, qui sont les personnages récurrents, et toujours retrouver ce qu'il doit faire. Trois outils, plus les quêtes :

- **Les visites guidées** (idée tirée du village Waddle Dee de Kirby) : à la première arrivée dans un lieu clé, la caméra se pose sur chaque endroit ou PNJ utile, avec son nom et une ligne sur ce qu'il fait, puis rend la main. Revoir sur demande. Elles reposent sur le socle des cinématiques (`cinematics/index.js`).
- **La fiche du menu Tab** : une page « Personnages » qui se remplit au fil des rencontres (qui, où, à quoi il sert), et pour chaque matériau le « comment » en plus du « d'où » qu'affiche déjà l'onglet Inventaire.
- **Le journal du Protocole** (voir plus haut), avec un **« Précédemment… »** au retour après une absence : une carte courte, dernier lieu, dernier événement, ordre en cours (l'absence est déjà mesurée, `restoreWorldTime` de worldClock.js).
- **Les quêtes des PNJ** : permises depuis le 27/12. Chaque quête apprend une mécanique en la faisant faire (le mécano qui a besoin de nacre, une créature qui a perdu quelque chose).

Pas de règle stricte là-dedans (« je n'aime pas les règles strictes ») : des outils à doser en jouant.

### Le fil de la forêt

Décidé le 27/12, après avoir joué le bloc C : rabatteur, visite, tuto et les choses à faire du premier niveau se chevauchaient, « trop d'un coup ». La forêt devient un fil, une nouveauté à la fois, chacune ouverte par la précédente :

1. Arrivée : le tuto ne garde que le déplacement (bouger, sauter, planer, courir).
2. Le sonar : la consigne du sonar jusqu'au premier ping, puis « Début du protocole de collecte » (30/12 : jamais les deux textes à la fois ; le regard sur la sonde, « Toi », est retiré, il ne servait à rien).
3. Au 2e indice, la Sphère rouge vient à la sonde, une fois l'indice lu par la voix (l'interception, avancée ; loin de la jauge pleine, qui tombe vers le 4e). Si on lui a déjà parlé, elle ne vient pas.
4. À l'avant-dernier indice, quelques secondes après, un texte rappelle la stèle si on ne l'a pas lue (30/12 : le regard de caméra est retiré). Lisible à tout moment avant, « E pour lire » à portée. Depuis le 30/12 elle est sur les bords du niveau, hors de la vue d'arrivée : devant le point d'apparition, on y allait droit pendant le tuto.
   Entre-temps, jauge pleine : l'antenne ; la première transmission envoyée, une bulle dit comment repartir (« Touche M pour revenir à la carte et retourner à la forêt »).
5. Zone finie : l'océan s'ouvre ; après la voix off, la Sphère rouge revient dire où aller (la carte, touche M), puis la bulle « Océan · touche M ». Rien d'autre (30/12 : l'arrivée du Directeur tombait en plein départ).
6. Au retour, une fois l'océan visité : le Directeur (regard sur lui) et le dock ; le rabatteur est à l'océan.

La forêt est ouverte et touffue : le **regard** (`queueGlance` de `cinematics/tour.js`, un arrêt de visite montré une fois quand il devient utile) dit où le fil continue sans imposer de chemin. Un repère d'objectif (losange et distance) a été essayé puis retiré le 27/12. La visite de la forêt ne part plus d'elle-même ; elle reste dans le menu Tab. Écarté : ouvrir des allées dans la forêt (changerait la forêt par défaut, cadrage de l'arrivée compris).

### L'arrivée à l'océan

Décidé le 30/12, pour étaler les choses et apprendre le mécano en le faisant :

1. Après la plongée et ses voix off, le mécano appelle (« Hey ! Hey ! », bulle comme celle du rabatteur, retenue au bord de l'écran) tant qu'on ne l'a pas rencontré. Une bulle qui y emmenait la sonde a été essayée puis retirée le jour même.
2. Quand on lui parle, son écran s'ouvre sur un tuto : une carte, sa recette, l'installation du Speed module I (ou, sans data, d'où elle vient), puis le jardin.
3. L'écran fermé, un regard sur le jardin des spores, puis « Repasse quand tu veux ! » pendant 4 s (à chaque fermeture). La visite de l'océan ne part plus d'elle-même ; elle reste dans le menu Tab.
4. **Sa quête, le tuto de la symbiose** (30/12, `symbiose.js`) : il donne deux spores (Éther, Mousse). Une créature du jardin appelle (« Des spores ? Par ici ! ») ; sa table est guidée, une chose entourée à la fois ; la pousse mûrit en 20 s au lieu de 4 min, une bulle compte les secondes puis dit « C'est mûr ! ». Récolte faite, le mécano appelle (« Alors, cette récolte ? ») et donne six bactéries, la recette du Planeur. Objectif « Symbiose » dans la fiche de l'océan.
5. Le rabatteur n'est là qu'au retour de la deuxième transmission.

**Un texte à la fois** (30/12) : tout ce qui s'affiche de soi-même demande d'abord à `isScreenFree()` (`screenText.js`).

### Les PNJ, dans l'ordre

Presque tous existent : il leur manque des rôles, pas des personnages. Premier jet à valider au chantier 8.

| # | Où | Qui | Existe | Ce qu'il fait comprendre |
|---|---|---|---|---|
| 1 | Forêt | La sonde et son Protocole | voix oui, onglet non | Le but, le sonar |
| 2 | Forêt | La stèle | oui | Le passé, les indices |
| 3 | Océan | Le rabatteur | oui (27/12, déplacé de la forêt) | Le plateau télé, les combats |
| 4 | Forêt | La Sphère rouge | oui | « Tu n'es pas la première » ; le voyage (M) à la fin du scan (30/12) |
| 5 | Forêt | Le Directeur | oui | Les courses en rail |
| 6 | Océan | Le mécano | oui | Il répare ce que la plongée a cassé, envoie au jardin, explique matériaux et modules |
| 7 | Montagne | Le Vieillard | oui | La mémoire des habitants, le Vicieux, la tour |
| 8 | Montagne | Le mécano | **rôle à ajouter** | « Mes cousins bossent là-haut » : la station |
| 9 | Planétarium | ARIA | oui | HORIZONS, l'adresse des transmissions |
| 10 | Planétarium | Le Vicieux | oui | La quête des créatures |
| 11 | Antenne | HÉLICE | oui | Signal et data, l'Observatoire |
| 12 | Plateau | Le présentateur | oui (plateau, 24/12) | **rôle à élargir** : l'hôte du plateau, présente chaque programme |
| 13 | Île | La radio | oui | Marée haute, seule |
| 14 | Désert | La Sphère rouge | prévu | La révélation |
| 15 | Ville | Barman, chef, droïdes | oui | **À définir** : la fin, le silence ? |

---

## Questions ouvertes (avec défaut)

| Question | Défaut |
|---|---|
| Nom affiché du satellite | « Le plateau » |
| Comment on lance une émission | On parle au présentateur, devant la table de la Prime Arena ; il ouvre le choix des émissions, comme le Directeur ouvre le lobby des courses |
| Le grand show : un programme parmi d'autres, ou le plateau lui-même ? | Un programme : le plateau est le hall, le grand show se joue sur la scène centrale |
| Décor des Totems et du Grand large, qui se jouent aujourd'hui sur le terrain de l'île | Le terrain de l'île, présenté comme le décor du programme |
| Ordre de déblocage des programmes | L'ordre actuel du lobby de la radio |
| Le banc d'essai (`testbed.js`) | La première borne du plateau, l'entraînement |
| Le Scaphandre au plateau | Le corps s'assoit devant la borne, le casque se dévisse et entre dans l'écran (`helmetLaunch.js`) |
| Le mécano au plateau | Oui, comme dans tous les niveaux à partir de l'océan |
| Le voyage (M) est-il ouvert dès la forêt ? | À vérifier dans le code au chantier 2 ; sinon l'ouvrir au plus tard à la fin du tuto |

### Pistes non décidées

À ne pas coder sans décision :

- **La Phase 2** (transmission T6) comme réveil des machines de l'ancien peuple : piste pour la fin du jeu, plus pour le shooter.
- **Les totems au désert, le Grand large à l'océan**, plus tard, comme missions uniques.

### Ce qui est abandonné

- **La radio comme hub du shooter.** Elle ne lance plus que Marée haute.
- **La data réservée aux transmissions** (proposée le 23/12) : refusée. La data se gagne un peu partout, il faut seulement que ce soit cohérent. Elle se dépense à quatre endroits, qu'on garde : la machine à capsules, l'installation des modules chez le mécano, les paysages du dock, le Pacte.
- **Le shooter tardif.** PLANETARIUM.md voulait que le shooter arrive après le planétarium pour donner envie d'aller jusque-là. Il est désormais accessible dès la forêt.

---

## Chantiers

### 1. Planche du plateau

Planche jouable (three.js) : le hall du plateau, ses bornes ou ses portes, la machine à capsules, le présentateur, le public. Plus fun que l'antenne : couleurs, mouvement, droïdes qui réagissent. Valider l'allure et la circulation avant le code.

Demandé le 24/12 : un **décor exotique** (faux, en carton) et la **Prime Arena** (estrade surélevée, lumières de plateau, grande table et chaises ; le nom affiché est « PRIME ARENA », pas « prime time »). On arrive par la vue d'ensemble au-dessus du grill, puis la caméra plonge et se pose derrière la sonde. Le plateau passe tout seul, au hasard, de l'antenne à la répétition, et change de palette à chaque retour à l'antenne. Premier jet : https://claude.ai/artifact/Ehg9LVFxHduKvEMiTQhmgJ. Ses constructeurs (`buildExotic`, `buildPrime`, `buildGear`, `buildDroid`…) sont écrits avec les mêmes outils que `capsuleMachine.js`, pour passer tels quels dans `levels/plateau.js`. Les bornes des émissions n'y sont pas encore.

### 2. Le niveau plateau

- Nouvelle constante `LV.PLATEAU` (`levelIds.js`), entrée dans `LEVELS[]` et `AUDIO_SLUG[]` (`levelManager.js`), alignées sur `LV`.
- `levels/plateau.js`, bâti sur la planche validée et sur ce qu'`arena.js` sait déjà faire (public instancié, présentateur, aucune PointLight).
- Ajout à `SATELLITES` de `worldMap.js`, avec sa couleur, et son orbite dans `ORBITS` de `worldGlobe.js` (modèle 3D : la télé du banc d'essai, `makeTv`).
- Machine à capsules déplacée de l'île (`levels/island.js`, `makeCapsuleMachine`) vers le plateau.

### 3. Les programmes

- Une borne ou une porte par programme, à la place des fréquences du lobby de la radio (`minigames/islandShooter/radio.js`).
- Retour au plateau après le bilan, au lieu de `returnToRadio`.
- Entrées des programmes (cartouche, soucoupe, voyage dans le temps) jouées comme des génériques d'émission, annoncés par le présentateur.
- Le banc d'essai en première borne.

### 4. L'île

- La radio ne lance plus que Marée haute, comme la porte de la tour lance Pluie infinie.
- Ses textes (`dialogues/island.js`, `ISLAND_SHOOTER`) recentrés sur cette seule mission.

### 5. Le rabatteur de la forêt

PNJ placé près du chemin du début (`isFreeSpot`, graine de la forêt : `randStream` à part), avec hitbox. Réplique dans `dialogues/forest.js`.

### 6. Les visites guidées

Une visite par lieu clé, à la première arrivée, rejouable sur demande. D'abord la forêt (la stèle, la Sphère rouge, le Directeur, le sonar), l'océan (le mécano, le jardin des spores) et le plateau (le présentateur, la machine à capsules) ; les autres lieux ensuite. Sur le socle des cinématiques : caméra pilotée, une étiquette par arrêt (nom + ce qu'il fait), Échap passe. Textes dans `dialogues/<niveau>.js`. Brainstorm court avec l'utilisateur sur le rythme (durée par arrêt, ton des étiquettes) avant de coder.

### 7. La fiche du menu Tab

Une page « Personnages » dans `tabMenu.js` : chaque personnage récurrent rencontré (portrait, nom, lieu, à quoi il sert), grisé tant qu'on ne l'a pas vu. Dans l'onglet Inventaire, le « comment le collecter » de chaque matériau à côté du « d'où il vient ». Textes dans `dialogues/common.js`.

### 8. Les rôles et les quêtes des PNJ

Écrire les répliques manquantes du tableau des PNJ (Sphère rouge et voyage, mécano et station, présentateur), en PLACEHOLDER. Puis proposer à l'utilisateur une première liste de quêtes, une par mécanique à apprendre, avant d'en coder une.

### 9. Le journal du Protocole et le « Précédemment… »

D'abord un brainstorm avec l'utilisateur : les ordres de chaque monde, comment un ordre se coche, comment ils dérivent. Ensuite l'onglet dans `tabMenu.js`, puis la carte « Précédemment… » au retour après une absence. Textes dans `dialogues/`.

---

## État

- [x] 1. Planche du plateau (24/12, validée : décor exotique, Prime Arena, présentateur à tête de télé, cadreur)
- [x] 2. Le niveau plateau (24/12) : `levels/plateau.js`, `LV.PLATEAU` = 16, satellite du globe (orbite, télé), machine à capsules déplacée, mécano contre le mur de gauche une fois rencontré à l'océan. Pas encore de musique (`AUDIO_SLUG` à null).
- [x] 3. Les programmes (24/12) : le présentateur ouvre le lobby de la radio avec ses textes et son portrait (`PLATEAU_IDS`), annonce l'émission dans une bulle, puis la cartouche, la soucoupe ou le voyage dans le temps part comme avant. Les totems et Le grand large se jouent sur l'île (`updateIslandProgram`). Retour au plateau au bilan (`returnToPlateau`, qui remplace `returnToRadio`). Le banc d'essai est la première borne en dev seulement (son panneau de réglages est un outil de dev). Le « générique d'émission » se limite pour l'instant à l'annonce du présentateur.
- [x] 4. L'île (24/12) : la radio ne lance plus que Marée haute. Textes de `ISLAND_SHOOTER` pas réécrits : les `freq` et `line` des missions 2 à 6 ne s'affichent plus (le plateau a ses chaînes et ses répliques dans `PLATEAU.programs`), le reste sert toujours en partie.
- [x] 5. Le rabatteur (27/12) : droïde rose du public (`buildDroid` de `levels/plateau.js`), pancarte PRIME ARENA levée, `rabatteur.js`. D'abord au bord de l'allée de la stèle, déplacé le jour même **à l'océan**, devant l'arrivée. Bulle « Eh ! Toi ! » tant qu'on ne lui a pas parlé (drapeau `rabatteur`) ; la première fois, le plateau s'annonce au voyage (`announceTravel`, bulle « touche M »). Répliques qui changent une fois venu au plateau. Textes : `RABATTEUR` de `dialogues/ocean.js`.
- [x] 6. Les visites guidées (27/12) : `cinematics/tour.js` sur le socle des cinématiques (`done()` ajouté pour les scripts sans durée). Au rythme du joueur (E / Rond / Entrée / clic : arrêt suivant, Échap : tout passer), un cadre en bas d'écran (nom + ligne), caméra qui cherche un angle sans feuillage devant l'arrêt. Arrêts fournis par le niveau (`tour()`) : forêt (stèle, Directeur et dock une fois arrivés, Sphère rouge, la sonde et son sonar), seulement depuis le menu Tab depuis le fil de la forêt ; océan (mécano, jardin des spores, stèle, Directeur, dock) après la plongée ; plateau (présentateur, machine à capsules, mécano une fois rencontré) après la plongée depuis le grill. Revoir : « Visite du lieu » dans l'onglet Sonde du menu Tab. Textes : `VISITE` de `dialogues/forest.js` et `ocean.js`, `PLATEAU.visite`, `VISITE_UI` de `common.js`. Les autres lieux : à faire.
- [x] Le fil de la forêt (27/12) : voir la section du même nom. `updateForest` (forest.js) déduit l'étape de la sauvegarde (stèle lue, `cine:fil-*`, `fil:sonar`, `fil:directeur`, océan ouvert) ; rien en exploration.
- [ ] 7. La fiche du menu Tab
- [ ] 8. Les rôles et les quêtes des PNJ, dans l'ordre de l'histoire. Faits le 30/12 : la Sphère rouge de la forêt, la quête du mécano à l'océan (tuto de la symbiose).
- [ ] 9. Le journal du Protocole et le « Précédemment… »
