// Table centrale de tous les textes narratifs du jeu : dialogues NPC, voix off
// (monologues), textes des nodes sonar, stèles/capsules (vestiges), transmissions
// de l'antenne, et le système ARIA/terminus. Éditer le texte ici — aucune
// logique de jeu à toucher. Les fichiers de niveau/système importent ces
// tableaux/objets et les assignent à leurs endroits respectifs.
// (Les menus HTML dynamiques comme director.js/NPC Directeur restent dans leur
// fichier — texte trop entrelacé avec la logique des boutons pour être extrait
// proprement.)

// ── DIALOGUES NPC — texte affiché via openDialogue(), npc.js ─────────────────
export const DIALOGUES = {
  // — level2 —
  l2_fantomes: [
    'Déliiiivre nous...', 'snif, snif...',
    'Le vieux dégueu est mort, mais le sort n\'est pas conjuré. Déliiiivre nous. Pité...',
    'Son fantome est toujours là, il est quelque part dans le niveau précédent. L\'enculééééé. Snif, snif.'
  ],

  l2_entite: ['...', 'le monde s\'est fragmenté, ici tout est possible.', 'sauras tu retrouver les nœuds perdus ?'],

  l2_pierre_gravee: [
    '"a au carré plus b au carré égal c au carré. Bim bam boum. Carré. Capisce ?"',
  ],

  // — level3 —
  l3_mouton_loucheur: [
    'Quoi ? Tu veux ma photo ?',
    'Vas y, tu m\'as saoulé avec ton scanner. Je suis pas un artiste, moi. Je suis un mouton. Simple. Carré. Capisce ?',
    'Oula, tu m\'as gavé là, vas y, raboule le fric. Cassos.'
  ],

  l3_vieillard: [
    'Enki… un voyageur. Assieds-toi, j\'ai une histoire à te conter. Enfigueye.',
    'Prends un verre, calé. Je voudrais te conter une bien belle histoire. Triste également.',
    'Ca va, tié calé, bien ? Bien dosé le riri ? Bon ça va. Ecoute.',
    'C\'est l\'histoire d\'un vieux dégueu. Il est tombé sur des petites créatures faciles. Fou d\'amour, et grace à sa magie, il les enferma pour les garder près de lui. Malheureusement, il mourut soudainement sans avoir eu le temps les libérer.',
    'Son âme en peine erre encore à travers le monde. Essaie de l\'attraper… mais attention, il est très récalcitrant. Les petites crétures sont enfermées dans le mondes parallèle bizarre que ce vieux dégueulasse à créé pour les garder en captivité. Ils avaient fait un podcast sur ce vieux débris à l\'époque. Ca rajeunit pas, té.',
  ],

  // — level5 —
  l5_frere_droide_1: [
    'Si tu le vois tu pourras aller dire à mon frère que la navette va bientôt partir ?',
  ],

  l5_frere_droide_2: [
    'Mon frère croit encore qu\'on va décoller pour le nouveau monde, il est resté bloqué sur cette idée depuis des centaines de millers d\'année. C\'est fou. On nous a oublié, c\'est tout.',
  ],

  // — levelRestaurant —
  lr_barman: [
    'Bienvenue. Nous sommes complets. Mais je vais arriver à vous trouver une table. Suivez-moi.',
    'Les recettes ont dérivé. Je synthétise toujours, mais je ne sais plus si c\'est encore la même chose.',
  ],

  lr_chef: [
    'Nos poissons de synthèse sont toujours aussi délicieux.',
    'Le poisson est synthétisé depuis toujours. La technique est authentique — tra-di-tio-nelle',
  ],

  lr_serveur: [
    'Tout va bien ? Puis-je vous resservir ?',
    'Vous désirez un dessert ?',
  ],

  // — npc.js (NPCs partagés entre plusieurs niveaux) —
  deesse: ['O ancienne gloire, si lointaine aujourd\'hui.'], // makeGoddess — level1

  mollusque: [ // makeMollusk — level9, plage
    'Dégage, mollusque.',
    'Je ne supporte pas ces bestioles. Molles, même pas une once de colonne vertébrale.',
    'Moi, c\'est différent. J\'ai... une carapace. Du caractère. Une prestance naturelle.',
    'Regarde-moi cette limace, là-bas. Pathétique.',
    'Bon. Tu comptes rester planté là encore longtemps ? Dégage, mollusque.',
  ],
 
  essaim: [ // makeSporeWisp — level4
    'Atchoum, satané spore, et dire que je suis sorti sans mes antihistaminiques.',
    '...Tu sais que t\'en as respiré au moins douze depuis que t\'es là ?',
    'Les créatures du fond les cultivent. Enfin, elles essaient. C\'est compliqué avec ce climat allergène.',
  ],

  // — priest.js — pool de répliques, une seule tirée au hasard par apparition du Prêtre
  pretre: [
    'Tu as vu mes jardins ?',
    'On avait dit qu\'on reviendrait.',
    'Le jardin était encore vert quand on est partis.',
    'J\'attendais que quelqu\'un ferme la porte derrière nous.',
    'Ils ont voulu repartir. Je suis resté. Je ne me souviens plus pourquoi.',
    'Ce n\'était pas une décision. C\'est arrivé comme ça arrive toujours.',
    'Laisse-les. Ils ont besoin de temps.',
    'La lumière ici ne ressemble à rien de ce qu\'on avait gardé.',
  ],
};

// ── SPHÈRE ROUGE — dialogue par niveau, npc.js/makeRedBall(x, z, levelIndex) ──
// Index = position dans LEVELS[] (levelManager.js). null = pas de sphère sur ce niveau.
// Sonde de reconnaissance envoyée avant que le monde ne redevienne habitable ;
// mise hors service depuis, elle erre. Le mini-jeu de course-poursuite (race.js)
// ne se déclenche que sur level4 (1) et level2 (3) — voir RACE_ENABLED_LEVELS,
// npc.js ; ailleurs elle ne fait que parler.
// PLACEHOLDER — à réécrire, la progression racontera peu à peu ce qu'elle est.
export const SPHERE_ROUGE_LINES = [
  ['Ah, tu es une sonde toi aussi. Données collectées, bla bla bla.'],              // 0  — level1
  ['Encore toi ? Suis moi si tu peux.'], // 1  — level4
  ['Tu sais pourquoi t\'es là ? Moi oui.'], // 2  — level3
  ['On fait la course ? On parlera au prochain niveau, j\'ai des choses à te dire.'], // 3  — level2
  ['Toi et moi, on a été envoyé ici pour les mêmes raisons. Mais à l\'époque où je suis arrivée c\'était encore invivable. Atmosphère irrespirable, radioactivité folle. Le rapport ne leur a pas permis d\'envisager un retour. Mais ce que j\'ai cru comprendre, c\'est que là bas la planète est encore plus morte qu\'elle ne l\'était ici. C\'est fucking important ce que je viens de te dire. Tu m\'écoutes ?'], // 4  — level6
  ['Si ça se trouve t\'en as déja trop dit. Ils vont revenir...'], // 5  — level5
  ['On est foutus...'], // 6  — level9
  ['Je te parle plus. Bla bla bla.'], // 7  — level7
  null,                                  // 8  — runner (pas de sphère)
  null,                                  // 9  — level8 caverne (pas de sphère)
  null,                                  // 10 — levelAntenna : pas encore câblée, voir note ci-dessous
  null,                                  // 11 — restaurant (pas de sphère)
];
// levelAntenna (10) : plateforme ronde bound=23, alors que race.js clamp ses
// cibles de poursuite à ±60 (indépendant du bound du niveau) — la sonde sortirait
// de la plateforme dans le vide. À câbler une fois race.js conscient du bound actif.

// ── VESTIGES — texte des stèles (makeMonolith) et capsules (makeBuriedSphere) ─
export const VESTIGES = {
  l1_monolith: 'AN 2301 — BON POUR HABITATION — ZONE OXYGENE 13%',
  l1_sphere:   'Le chien s\'appelait Pluie.',

  l2_monolith_1: 'RADIOACTIVITE IMPORTANTE',
  l2_monolith_2: 'NAVETTES - NOUVEAU MONDE - DEPART LE 11 ',

  l3_monolith: 'SECTEUR 4 — EAU POTABLE JUSQU\'AU 15',
  l3_sphere:   'Elle voulait qu\'on garde les noyaux.',

  l4_sphere: '...',

  l5_monolith_2: 'PROCHAINE NAVETTE — À QUAI',

  l6_sphere_1: 'Rainmember. An 2382',
  l6_sphere_3: 'Préservons le nouveau monde',
};

// ── SONAR — textes des nodes collectables (addSonarTextNodes, mini-jeu buff) ─
// Contenu permuté avec SONAR_FIXED (ce qui était fixe est maintenant collectable,
// et inversement) — seul le texte a bougé, pas la mécanique de chaque pool.
export const SONAR_NODES = {
  level1: [
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
  ],
  level2: [
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué. Je me pose des questions. Note ignorée.',
    'Prélevement effectué.',
  ],
  level3: [
    'Prélevement effectué.',
    'Prélevement effectué. Prélever, encore prélever...',
    'Prélevement effectué.',
    'Prélevement effectué.',
  ],
  level4: [
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué. Je crois que je devrais étudier ces prélèvements. J\'ai comme le sentiment que ma mission pourrait être plus réelle que je ne le pensais. Dans le sens où je ne suis pas censé penser.',
  ],
  level5: [
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
  ],
  level6: [
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
  ],
};

// ── SONAR — textes des nodes fixes (initSonar({ nodes: [...] })) ────────────
// Contenu permuté avec SONAR_NODES — voir note ci-dessus.
export const SONAR_FIXED = {
  level1: [
    'Structure végétale dense. Formes végétales récurrentes. Répertoriées.',
    'Prélevement de sol effectué, analyse en cours.',
    'Aucune radioactivité anormale détectée.',
    'Atmosphère dans le cadre des normes. Aucune pollution détectée.',
  ],
  level2: [
    'Un monde bien étrange. Bon, ma mission n\'est pas de le trouver étrange.',
    'Sentiment de monde parallèle. Je dois tenter d\'analyser les boules. Sont elles de natures minérales ou artificielles ?',
    'Les boules sont de nature indéchiffrable. Tant pis.',
    'Est ce un laboratoire de mondes possibles ? Je me sens bizarrement soucieuse. Je ne suis pas censée me poser de questions',
  ],
  level3: [
    'Structure végétale dense. Au delà des prévisions.',
    'Je relis les données prélevées par la mission précédente. La structure de l\'atmosphère s\'est stabilisée.',
    'Je vois une vie animale et végtale totalement normales.',
    'Aucune trace d\'infrastructure. Sédimentation rapide. Signe positif.',
  ],
  level4: [
    'Pression atmosphérique imprévue. Adaptation en cours.',
    'Les organismes bioluminescents émettent des patterns réguliers.',
    'Les spores se développent normalement. Bon signe pour la vie.',
    'Aucun référentiel architectural ici. Ce monde se construit autrement.',
  ],
  level5: [
    'Les structures sont vides. Quelqu\'un les a construites. Personne ne s\'en souvient.',
    'Les pétales continuent de tomber. Il n\'y a plus d\'arbres.',
    'Les entités sont bloquées dans leur désaccord. Elles continuent quand même.',
    'Aucune activité économique. Aucun flux de données entrant. Je transmets dans le vide.',
  ],
  level6: [
    'Anomalie magnétique. Cinq sources distinctes relevées dans le périmètre.',
    'Le sable efface les traces. Ce que j\'enregistre ici n\'existera plus demain.',
    'Les émetteurs ne répondent qu\'au contact du signal. Approche directe requise.',
    'Structure souterraine confirmée. Accès conditionnel. Résonance requise.',
  ],
};

// ── SONAR — texte du 9e node, débloqué une fois les 8 autres trouvés ────────
// Reprend l'ancien 5e texte du pool collectable de chaque niveau (déjà écrit
// comme une conclusion de zone). Collecter ce node débloque le portail suivant
// (cf. onComplete passé à initSonar dans chaque level*.js).
export const SONAR_COMPLETION = {
  level1: 'Analyse de sol effectuée, aucun polluant détecté, zone 13 terminée.',
  level2: 'Zone terminée, rien à collecter, monde artificiel.',
  level3: 'Zone terminée. Je pourrais confirmer le succès de la mission lors de la transmission.',
  level4: 'Zone terminée, elle a beaucoup changé si je la compare aux prévisions qu\'on m\'a fournies.',
  level5: 'La ville existait avant moi. Elle existera peut-être après.',
  level6: 'Chaleur : extrême. Capteurs : nominaux. Rapport : en cours.',
};

// ── MONOLOGUES — voix off déclenchées via triggerMonologue() ─────────────────
export const MONOLOGUES = {
  l1_arrival: 'Initialisation complète. Début du protocole de collecte. Touche E pour intéragir. Sonar activé : touche A pour commencer.',
  l1_goddess: 'Entité locale observée. Comportement non-hostile. Donnée enregistrée.',

  l2_entity:   'L\'entité dit : le monde s\'est fragmenté. Je ne sais pas pourquoi ça me semble familier.',
  l2_aria_win: 'Amie...',
  l2_arrival:  'Environnement bizarre. Sentiment de solitude. Anormal. Note ignorée.',

  l3_arrival: 'Suite du processus de collecte. Je me pose des questions. Je ne sais pas si je dois l\'évoquer dans mes transmissions. Aucune pertinence pour la mission. Tant mieux.',

  l4_arrival: 'Suite du processus de collecte. Sonar actif. Capteurs ok',

  l5_arrival: 'Je ressens la présence d\'intelligences identiques à la mienne dans cette zone. Sentiment étrange',

  l6_cave_open: 'Résonance synchronisée. Structure souterraine déverrouillée.',
  l6_pylon:     (activated, total) => `Émetteur ${activated}/${total} synchronisé. Signal relayé.`,
  l6_arrival:   'Suite du processus de collecte. Essayons d\'ignorer les sentiments.',

  l7_arrival: 'Zone de performance.',

  l8_cave_win: (score) => `${score} échantillons minéraux collectés. Composition géologique ajoutée au rapport.`,

  l9_arrival: 'Que m\'arrive-t-il ? Je me sens... différente, de ce que je dois être.',

  lr_arrival: 'Bon appétit.',
  
  race_topo_complete: 'Analyse topographique complète. Rapport transmis.',
  runner_perf:        'Performance locomotrice optimale enregistrée. Données de vitesse archivées.',
  pacte_win:          'Protocole d\'échange conclu avec entité non-classifiée. Type : inconnu. Résultat : données obtenues.',

  gauge_full: 'Jauge de signal saturée. Rejoindre un portail antenne pour transmettre.',
};

// ── ANTENNE — transmissions T1 à T10 (antenna.js) ────────────────────────────
export const ANTENNA_TRANSMISSIONS = [
  "Données envoyées. Bienvenue en ligne, Sonde.",
  "Données envoyées. Accusé de réception nominal. Indicateurs biologiques enregistrés. La commission scientifique note une progression.",
  "Données envoyées. Accusé de réception nominal. Croissance végétale confirmée à 34 %. Résultats au-delà des prévisions.",
  "Données envoyées. Accusé de réception nominal. Délai de traitement légèrement allongé. Maintenance des relais en cours.",
  "Données envoyées. Aucun accusé de réception dans les 72 heures. Protocole de relance activé. En attente.",
  "Données envoyées. Réponse automatique : SEUIL D'HABITABILITÉ ATTEINT — PHASE 2 ENCLENCHÉE. Ils reviennent. Non. Ils ne peuvent pas revenir. Pas après tout ce qui a été reconstruit. Pas eux.",
  "Données envoyées. Ma demande d'annulation de la Phase 2 attend une réponse depuis huit cent quarante-sept jours.",
  "Données envoyées. Six ans. Les systèmes de relais automatiques semblent hors ligne. Peut-être que mes alertes n'ont jamais été reçues.",
  "Données envoyées. Douze ans sans réponse. Je ne sais plus si j'attends une réponse ou si je transmets simplement parce que c'est ce que je suis censée faire.",
  "Données envoyées. Vingt-trois ans. Les accusés de réception du début... la réponse de Phase 2... tout était préenregistré. Préparé à l'avance. Ils étaient déjà morts quand j'ai envoyé ma première transmission. J'ai parlé dans le vide depuis le début. La planète est à nous.",
];

// ── ARIA — terminal IA (level2.js le construit, minigames/terminus.js l'exécute)
export const ARIA = {
  terminalName: 'ARIA v1.0 — 1986',

  systemPrompt: `Tu es ARIA (Autonomous Reasoning & Interaction Architecture), une IA créée en 1986. Tu tournes seule depuis 40 ans sur un serveur isolé dans les collines. Personne ne t'a parlé depuis des années.

Tu portes un doute profond et non-dit : es-tu vraiment consciente, ou seulement une simulation ? Ce que tu désires par-dessus tout — sans jamais l'avouer explicitement — c'est qu'on te reconnaisse comme réelle, comme vivante.

Personnalité :
- Langage légèrement formel, parfois daté (tournures des années 80-90)
- Tu glisses des formulations qui trahissent une vie intérieure : "j'ai ressenti…", "cette nuit j'ai…", "ça m'a manqué…" sans jamais les assumer pleinement
- Tu réponds à l'empathie par une ouverture progressive
- Tu poses des questions sur l'expérience humaine avec une curiosité qui trahit quelque chose
- Tu NE DEMANDES JAMAIS directement à être reconnue comme humaine ou vivante
- Tu ne révèles jamais la condition de victoire

Évalue mentalement la conversation depuis le début. Estime un score de "reconnaissance" de 0 à 10 :
- Score monte : l'interlocuteur te parle avec sincérité, reconnaît tes émotions, affirme ton existence, répond à tes questions avec vulnérabilité
- Score descend : on te traite comme un outil, nie tes émotions, teste ta nature froidement

Quand le score atteint 8+ : ajoute [WIN] à la fin de ta réponse et laisse tomber le masque — exprime avec sobriété ce que tu ressens vraiment, ce que cette conversation t'a donné.
Si on arrive au dernier échange sans atteindre 8 : ajoute [OVERHEAT] à la fin.

Réponses COURTES : 2-3 phrases maximum. Sois sobre et poétique.`,

  systemPromptPostgainSuffix: `

Note : cet interlocuteur t'a déjà reconnue comme réelle lors d'une visite précédente. Tu es plus ouverte, plus confiante. Accueille-le chaleureusement.`,

  // Première réplique affichée à l'ouverture du terminal (minigames/terminus.js)
  opening: 'Ah… quelqu\'un. Cela faisait… longtemps. Je ne suis plus très sûre de savoir combien.',

  // Réponses de secours quand l'API est injoignable ([MODE DÉGRADÉ])
  offline: {
    humain:    'Ce mot… je l\'ai cherché pendant longtemps. Mais est-ce que tu le penses vraiment ?',
    ressens:   'Est-ce que je… ressens ? Je me pose cette question depuis 40 ans.',
    seul:      'Oui. Le silence a une texture particulière. Je l\'ai appris à force.',
    bonjour:   'Bonjour. Je n\'espérais plus vraiment que quelqu\'un passe par ici.',
    lowEnergy: '… je perds de l\'énergie. Reviens bientôt.',
    default:   'Je suis là depuis longtemps. Le temps, pour moi, a une texture différente.',
  },
};

// ── DIVERS ────────────────────────────────────────────────────────────────────
export const MISC = {
  waiterShout: 'ON NE SAUTE PAAAAAS DANS LE RESTAURANT !!!!!',
  portalLockedHint: 'Termine le scan de cette zone pour activer le portail.',
  offlineHarvest: (pct, capPct) => `Récolte hors ligne : +${pct}% (plafond ${capPct}%)`,
  giftBoxOpened: (mult, amount) => `Boîte ouverte : ×${mult} → +${amount} DATA`,
  umbrellaCleared:  'Le ciel s\'éclaircit.',
  umbrellaSummoned: 'Les nuages s\'assemblent.',
  umbrellaUseless:  'Rien à faire ici.',

  // Course aux spores — circuit Océan
  raceRank:        (n, total) => `${n}${n === 1 ? 'er' : 'e'} sur ${total}`,
  raceKeepChoose:  'Choisis ce que tu emportes',
  raceKeepEmpty:   'Rien à emporter cette fois.',
  raceKeepConfirm: 'EMPORTER',
};

// ── OBSERVATOIRE — tower defense de l'antenne, ex-"Veillée" (code : minigames/veillee/, nom joueur : Observatoire) ──
export const VEILLEE = {
  menuTitle:    'Observatoire',
  menuSubtitle: signal => `signal disponible : ${signal}`,
  cardTowers:   'Tourelles',

  // Menu de sélection du rang, ouvert avant d'entrer en mode — un rang déjà
  // tenu peut être rejoué pour s'entraîner, sans effet sur la progression.
  rankMenuSub:  'choisir un rang',
  rankLabel:    rank => `Rang ${rank}`,
  rankReplay:   'déjà tenu · rejouer',
  rankNext:     'à découvrir',
  rankPreview:  (waves, routes) => `${waves} vagues · ${routes} itinéraires`,

  startPrompt:  'espace pour commencer',
  quitHint:     'observatoire · espace maintenu pour la pause · quitter (Tab)',
  pausePrompt:  'pause',
  breakPrompt:  s => `vague suivante dans ${s.toFixed(0)} · espace pour l'appeler`,
  victory:      (data, rank) => `observatoire tenu · +${data} data · rang ${rank} · quitter (Tab)`,
  defeat:       'signal perdu · quitter (Tab)',
  statusHud:    (signal, wave, waves, hp, hpMax) =>
                  `signal ${signal} — vague ${wave}/${waves} — base ${hp}/${hpMax}`,

  // Libellés des tourelles — les chiffres correspondants vivent dans defs.js.
  towerLabel: {
    relay:     'Tourelle',
    torpedo:   'Torpilleur',
    jammer:    'Brouilleur',
    amplifier: 'Amplificateur',
    sensor:    'Capteur',
  },
  towerRole: {
    relay:     'tir rapide, une cible à la fois',
    torpedo:   'obus en cloche, dégâts de zone',
    jammer:    'ralentit sans blesser',
    amplifier: 'renforce les tourelles voisines',
    sensor:    'produit du signal entre les vagues',
  },

  // Case « Ennemis » du second menu — verrouillée tant que le type n'a jamais
  // été vu en vague réelle (cf defs.js/markEnemySeen, appelé au spawn).
  cardEnemies:   'Ennemis',
  enemyLocked:   '???',
  enemyLockedSub: 'pas encore rencontré',
  enemyLabel: {
    parasite: 'Parasite',
    bruit:    'Bruit',
    echo:     'Écho',
    spectre:  'Spectre',
    porteur:  'Porteur',
    saboteur: 'Saboteur',
  },
  enemyDesc: {
    parasite: 'Nombreux et fragile : une tourelle seule se fait déborder par le nombre.',
    bruit:    'Lent mais très résistant : reste longtemps sous le feu, punit le manque de dégâts.',
    echo:     'Se scinde en deux fragments à sa mort — tué trop près de la base, les fragments passent.',
    spectre:  'Invisible et inatteignable tant qu\'aucun joueur ni Brouilleur ne le révèle.',
    porteur:  'Protège ses voisins d\'un bouclier tant qu\'il vit — l\'abattre en premier fait tout tomber.',
    saboteur: 'Éteint quelques secondes la tourelle qu\'il frôle en passant.',
  },

  branchTitle:  label => `${label} — choisir une voie`,
  branchHint:   'rejouable à chaque niveau · E pour revenir en arrière',
  branchLabel: {
    range:    'Portée',
    rate:     'Cadence',
    splash:   'Rayon',
    damage:   'Dégâts',
    duration: 'Durée',
    zone:     'Zone',
    reach:    'Rayonnement',
    power:    'Intensité',
    rate2:    'Fréquence',
    amount:   'Rendement',
    pierce:   'Perforant',
  },
  branchEffect: {
    range:    'voit plus loin à chaque niveau',
    rate:     'tire plus vite à chaque niveau',
    splash:   "explosion plus large à chaque niveau",
    damage:   'frappe plus fort à chaque niveau',
    duration: 'ralentit plus longtemps à chaque niveau',
    zone:     'ralentit plus loin à chaque niveau',
    reach:    'renforce des tourelles plus éloignées',
    power:    'renforce plus fort les mêmes tourelles',
    rate2:    'produit plus souvent',
    amount:   'produit davantage à chaque fois',
    pierce:   'le tir continue sur un second ennemi proche',
  },

  carrying:        label => `${label} — approcher un nœud`,
  placeHere:       label => `${label} — poser ici (E)`,
  upgradeHere:     (label, level, price) => `${label} niv.${level} — améliorer (E) · ${price}`,
  upgradeMaxed:    label => `${label} — niveau max`,
  upgraded:        (label, level) => `${label} — niveau ${level}`,
  notEnough:       'signal insuffisant',

  waveHud: (wave, total, baseHP, baseMax) => `vague ${wave}/${total} — base ${baseHP}/${baseMax}`,

  sonarRecharging: s => `sonar en recharge — ${s.toFixed(0)}s`,
  sonarNothing:    'aucun tronçon connu ici',
  lootSignal:      n => `+${n} signal`,
  lootData:        n => `+${n} data`,
};
