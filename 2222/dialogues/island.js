// Textes du niveau Île (3e dans l'histoire) — tout ce que le joueur lit ou entend ici.
// Assemblé par 2222/dialogues.js (les fichiers du jeu importent toujours depuis
// dialogues.js : rien à toucher ailleurs quand on réécrit un texte).

// ── PNJ
export const DIALOGUES = {
  mollusque: [ // makeMollusk — island, plage
    'Dégage, mollusque.',
    'Je ne supporte pas ces bestioles. Molles, même pas une once de colonne vertébrale.',
    'Moi, c\'est différent. J\'ai... une carapace. Du caractère. Une prestance naturelle.',
    'Regarde-moi cette limace, là-bas. Pathétique.',
    'Bon. Tu comptes rester planté là encore longtemps ? Dégage, mollusque.',
  ],
};

// ── MONOLOGUES — voix off (triggerMonologue)
export const MONOLOGUES = {
  // island — PLACEHOLDER
  l9_ile:      'Suite du processus de collecte. Une île. Le protocole demande des clichés.',
};

// ── RELEVÉ D'ISLAND — clichés demandés après l'éveil du module optique (cf. RELEVE dans mountains.js)
export const RELEVE = {
  ile: {
    consigne:  'L\'île entière',
    sonde:     'L\'île tient dans un seul cadre. Vue d\'ici, elle a l\'air plus petite.',
    protocole: 'Terres émergées — surface exploitable estimée : 34 km²',
  },
  banc: {
    consigne:  'Un banc de poissons',
    sonde:     'Un banc. Ils tournent ensemble sans jamais se toucher.',
    protocole: 'Ressource halieutique — stock abondant',
  },
  espece: {
    consigne:  'Une espèce sous-marine inconnue',
    sonde:     'Une forme que je ne trouve dans aucune base. Elle ne fuit pas.',
    protocole: 'Espèce non répertoriée — comestibilité à déterminer',
  },
  plante: {
    consigne:  'Une plante inconnue',
    sonde:     'Une plante au fond du cratère. Elle éclaire.',
    protocole: 'Végétal non répertorié — potentiel pharmaceutique',
  },
};

// ── BULLE — fin de la cinématique du module optique (minigames/opticModule.js)
export const TUTORIAL = {
  photo:  'Touche P pour utiliser le module photo', // fin de la cinématique du module optique (island)
};

// ── SPHÈRE ROUGE
export const SPHERE_ROUGE = ['Tu sais pourquoi t\'es là ? Moi oui.'];

// ── RADIO DE L'ÎLE — mode de tir FPS (minigames/islandShooter/) ──────────────
// PLACEHOLDER — clin d'œil à Far Cry : la radio échouée qui guide le naufragé,
// les mercenaires qui débarquent, et la « définition de la folie ».
export const ISLAND_SHOOTER = {
  radioName: 'Radio',
  // Une au hasard à chaque fois qu'on l'allume.
  radioLines: [
    '…krrsh… tu m\'entends ? Bien. Ne pose pas de questions. Ils débarquent sur la plage. Fais-moi confiance.',
    '…kssh… tu n\'es pas le premier à t\'échouer ici. Le dernier portait une chemise à fleurs. On ne l\'a jamais revu.',
    '…krr… ils viennent par la mer, puis par la jungle. Garde la radio allumée, je te guide. Fais-moi confiance.',
  ],
  btnStart: 'Répondre',
  btnLater: 'Laisser grésiller',

  // Pendant la partie : la radio parle en bas de l'écran. Textes propres à chaque mission : missions (plus bas).
  boatSeen: 'Bateau en approche.',
  // Objets façon Isaac (items.js) : une offrande entre certaines vagues, on marche sur celui qu'on veut.
  offering: 'Une offrande. Avance sur celle que tu veux.',
  // PLACEHOLDER — noms et phrases des objets (offrandes) et des fioles (lâchées par les ennemis, effet de 20 s).
  items: {
    lava:      { name: 'Masque de lave',   desc: 'tes missiles frappent deux fois plus fort' },
    hawk:      { name: 'Œil de faucon',    desc: 'réticule plus large, verrouillage deux fois plus rapide' },
    owl:       { name: 'Œil de chouette',  desc: 'verrouillage 1,5 fois plus rapide' },
    teeth:     { name: 'Collier de dents', desc: '+2 verrous par salve' },
    splash:    { name: 'Gerbe de sable',   desc: 'parfois, un impact éclabousse autour' },
    chain:     { name: 'Ricochet',         desc: 'un ennemi abattu relance souvent un missile' },
    buddy:     { name: 'Petit totem',      desc: 'il tire pour toi' },
    heart:     { name: 'Cœur de bois',     desc: '+1 cœur' },
    shield2:   { name: 'Double bouclier',  desc: 'deux boucliers en réserve, un tout de suite' },
    feather:   { name: 'Plume de vent',    desc: 'tu cours plus vite' },
    overdrive: { name: 'Surcharge',        desc: 'la surcharge se remplit deux fois plus vite' },
    scope:     { name: 'Longue-vue',       desc: 'tu verrouilles de plus loin' },
    sap:       { name: 'Sève',             desc: 'un cœur tous les 25 abattus' },
    magnet:    { name: 'Aimant',           desc: 'les ravitaillements viennent à toi' },
    pearl:     { name: 'Perle de Rez',     desc: 'chaîne jusqu\'à ×6, un coup ne la casse plus' },
    glass:     { name: 'Masque de verre',  desc: 'dégâts ×2, un seul cœur rouge… et 3 cœurs bleus' },
    stone:     { name: 'Cœur de pierre',   desc: '+2 cœurs, mais tu es plus lent' },
  },
  // Synergies : deux objets précis ensemble (SYNERGIES, items.js) ; bandeau à la découverte.
  synergyKicker: 'SYNERGIE',
  synergies: {
    sandChain:  { name: 'Ricochet de sable', desc: 'ricochets et éclaboussures bien plus fréquents' },
    predator:   { name: 'Regard de prédateur', desc: 'le verrouillage devient fulgurant' },
    twinMasks:  { name: 'Masques jumeaux',   desc: 'dégâts ×3' },
    hungry:     { name: 'Totem affamé',      desc: 'le petit totem tire deux fois plus' },
    resonance:  { name: 'Résonance',         desc: 'la surcharge se remplit encore plus vite' },
    glassArmor: { name: 'Armure de verre',   desc: 'un cœur bleu de plus' },
  },
  // HUD : progression vers le prochain cœur bleu (bouclier), et forme de l'évolution.
  shieldProgress: (n, max) => `◆ ${n}/${max}`,
  evolution:      n => `FORME ${n}`,
  chainLabel:     n => `CHAÎNE ×${n}`,
  vials: {
    swift:    { name: 'Fiole vive',      desc: 'vitesse ×2 · 20 s' },
    focus:    { name: 'Fiole claire',    desc: 'verrouillage éclair · 20 s' },
    ghost:    { name: 'Fiole fantôme',   desc: 'intouchable · 6 s' },
    heal:     { name: 'Fiole de sève',   desc: 'tous tes cœurs' },
    inverted: { name: 'Fiole tordue',    desc: 'commandes inversées · 20 s' },
    heavy:    { name: 'Fiole lourde',    desc: 'tu te traînes · 20 s' },
    shaky:    { name: 'Fiole trouble',   desc: 'réticule rétréci · 20 s' },
    jam:      { name: 'Fiole poisseuse', desc: 'verrouillage ralenti · 20 s' },
  },

  wave:     (n, total) => `VAGUE ${n}/${total}`,
  // Transition entre deux vagues (waveFx.js) : au-dessus du nom du boss.
  bossKicker:  'alerte',
  hintMouse: ['souris — viser', 'clic maintenu — verrouiller · relâcher — tirer', 'zqsd — se déplacer · tab — pause'],
  hintPad:   ['stick droit — viser', 'RT maintenu — verrouiller · relâcher — tirer', 'start — pause'],
  pauseTitle: 'pause',
  btnResume:  'reprendre',
  btnQuit:    'quitter la mission',

  // Bilan, façon écran d'Area de Rez (libellés laissés en anglais : c'est le clin d'œil).
  endTitle:    name => `area — ${name.toLowerCase()}`,
  endWin:      'zone libérée',
  endLost:     'signal perdu',
  endQuit:     'transmission coupée',
  analyzation: 'analyzation',
  shotDown:    'shot down',
  support:     'support item',
  points:      n => `${n} pts`,
  gain:        n => `+${n} data`,
  newRecord:   'nouveau record',
  btnEnd:      'Continuer',

  // Lobby de la radio — remplace le dialogue une fois la première mission jouée.
  // Une fréquence par mission. Ton de l'île au couchant, pas militaire (retour du 16/10).
  lobbyKicker: 'radio shooter',
  lobbyTitle:  'lessgo',
  freqLabel:   f => `${f} MHz`,
  missions: {
    // start : au départ · boss / bossHud : arrivée et nom du boss · bossTip : dit la première
    // fois qu'il devient intouchable · intercepts : une par vague franchie, la dernière juste avant le boss.
    1: {
      freq: '88.2', name: 'Marée haute', format: '9 vagues · un hélico',
      line: '…krr… ils reviennent avec la marée. Tu connais la chanson. Fais-moi confiance.',
      start:   'Les voilà. Abats-les avant qu\'ils touchent le sable.',
      boss:    'Hélico en approche. Celui-là, c\'est leur chef.',
      bossHud: 'HÉLICO',
      bossTip: 'Il lâche des leurres. Garde tes verrous, attends qu\'il ait fini.',
      intercepts: [
        '…ici patrouille deux, on a un naufragé sur la plage…',
        '…il a une radio. Qui lui parle ?…',
        '…tu sais ce que c\'est, la folie ?…',
        '…c\'est faire exactement la même chose, encore et encore…',
        '…en espérant que ça change…',
        '…envoyez l\'hélico.',
      ],
    },
    // PLACEHOLDER — missions 2 à 4.
    2: {
      freq: '91.7', name: 'Les totems', format: '9 vagues · un totem géant',
      line: '…kssh… le sable bouge. Les vieux totems se réveillent. Saute quand le sol tremble.',
      start:   'Ça vient d\'en dessous. Abats un marcheur et sa tête s\'envole : garde un œil en l\'air.',
      boss:    'Le grand totem sort du sable.',
      bossHud: 'TOTEM',
      bossTip: 'Il s\'enfouit. Attends qu\'il ressorte.',
      // Dit la première fois que le totem géant lance chacune de ses trois attaques.
      patternTips: {
        rain:  'Il appelle la pluie. Ne reste pas sous les cercles.',
        quake: 'Il frappe le sol. Saute par-dessus les ondes.',
        swarm: 'Il crache des têtes. Abats-les en vol.',
      },
      intercepts: [
        '…tum… tum… tum…',
        '…le sable chante…',
        '…il se lève.',
      ],
    },
    // La mission de l'arène : enlevé par une soucoupe, on joue dans un jeu télévisé devant des
    // droïdes. speaker : le présentateur parle à la place de la radio.
    3: {
      freq: '96.4', name: 'Le grand show', format: '9 vagues · la soucoupe', speaker: '🎙',
      line: '…krr… une lumière dans le ciel. Elle vient pour toi. Ne lutte pas.',
      start:   'Mesdames et messieurs les droïdes… notre candidat est arrivé ! Applaudissez !',
      boss:    'Et maintenant… le clou du spectacle : la soucoupe !',
      bossHud: 'SOUCOUPE',
      bossTip: 'Elle se téléporte ! Patience, cher candidat.',
      patternTips: {
        beam:    'Le rayon ! Sortez du cercle, sortez du cercle !',
        drop:    'Une livraison spéciale pour notre candidat !',
        barrage: 'Feu à volonté !',
      },
      // Annoncé la première fois que l'arène change de sol (levels/arena.js).
      floorTips: {
        manege:     'Et que ça tourne ! Accrochez-vous, cher candidat !',
        plateaux:   'Le plateau se transforme ! Prenez de la hauteur !',
        extinction: 'Coupez les projecteurs ! On joue dans le noir !',
      },
      intercepts: [
        '…quel tir ! Le public est en délire !',
        '…on m\'informe que les paris sont ouverts…',
        '…notre candidat tient toujours debout, incroyable…',
        '…la soucoupe s\'impatiente, mesdames et messieurs…',
      ],
    },
    // PLACEHOLDER — L'ère glaciaire : on y part par un voyage dans le temps (montagne enneigée,
    // levels/glacier.js). floorTips : dits la première fois que la météo change. stunned /
    // armorBroken : bandeaux (rhinocéros ou mamouth sonné, armure de givre brisée).
    4: {
      freq: '99.1', name: 'L\'ère glaciaire', format: '9 vagues · un mamouth',
      line: '…krr… cette fréquence n\'existe pas encore. Ou plus. Tiens-toi prêt, ça va secouer.',
      start:   'Bienvenue il y a très longtemps. Reste sur les sentiers, la poudreuse te ralentit.',
      boss:    'Le sol tremble… le grand mamouth descend de la crête.',
      bossHud: 'MAMOUTH',
      bossTip: 'Il se couvre de givre. Brise les plaques une à une.',
      stunTip: 'Il s\'est assommé. Vas-y, maintenant !',
      stunned: 'SONNÉ',
      armorBroken: 'GIVRE BRISÉ',
      // Lac gelé : lakeTip la première fois qu'une bête met la patte sur la glace, engulfed en
      // bandeau quand un trou en engloutit une, iceTip quand le mamouth passe au travers.
      lakeTip: 'Ils glissent sur le lac. Tire sur les fêlures quand ils sont dessus.',
      engulfed: 'ENGLOUTI',
      iceTip: 'La glace a cédé sous lui ! Profites-en !',
      patternTips: {
        charge:  'Il gratte le sol. Sors du couloir !',
        stomp:   'Il se cabre. Saute par-dessus les ondes.',
        trumpet: 'Il appelle la meute. Et gare aux éclats de glace.',
      },
      floorTips: {
        blizzard: 'Le blizzard se lève. Fie-toi au radar.',
      },
      intercepts: [
        '…tu entends les loups ?…',
        '…la glace craque sous leurs pas…',
        '…quelque chose de très grand approche…',
        '…il arrive.',
      ],
    },
    // 5e depuis l'arrivée de L'ère glaciaire en 4e.
    5: {
      freq: '103.9', name: 'Le grand large', format: '9 vagues · la méduse reine',
      line: '…kssh… quelque chose remonte du large. Garde un œil sur l\'eau.',
      start:   'Ils tirent depuis l\'eau. Abats-les quand ils font surface.',
      boss:    'La reine remonte. C\'est elle qui les appelle.',
      bossHud: 'MÉDUSE REINE',
      bossTip: 'Elle plonge. Attends qu\'elle refasse surface.',
      intercepts: [
        '…bloup…',
        '…le grand large répond…',
        '…la reine s\'éveille.',
      ],
    },
  },
  lockedLine:  '…kssh… rien sur cette fréquence. Pour l\'instant.',
  locked:      'silence',
  rowFormat:   'déroulé',
  rowRecord:   'record',
  rowAnalyz:   'analyzation',
  rowShot:     'shot down',
  btnLaunch:   'écouter',
  btnControls: 'commandes',
  btnBack:     'retour',
  lobbyHelp:   '← → choisir · entrée écouter · échap retour',
  controlsTitle: 'commandes',
  controls: [
    ['viser',        'souris · stick droit'],
    ['verrouiller',  'clic maintenu · RT / RB'],
    ['tirer',        'relâcher'],
    ['se déplacer',  'ZQSD · stick gauche'],
    ['sauter',       'espace · A'],
    ['pause',        'tab · start'],
  ],
  invertY:     on => `stick vertical : ${on ? 'inversé' : 'normal'}`,
};
