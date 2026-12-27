// Textes du niveau Île (5e dans l'histoire) — tout ce que le joueur lit ou entend ici.
// Assemblé par 2222/dialogues.js (les fichiers du jeu importent toujours depuis
// dialogues.js : rien à toucher ailleurs quand on réécrit un texte).

// ── PNJ
export const DIALOGUES = {
  // PLACEHOLDER — la créature libérée qui s'est installée ici (mignon.js), après la traque du Vicieux au planétarium.
  creature_island: [
    'Une île ! Avec du sable ! Le Vicieux nous montrait jamais rien.',
    'Merci, merci, merci.',
  ],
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
  // PLACEHOLDER — flash du passé de la stèle (cinematics/monolithIsland.js), comme ceux de la forêt et de l'océan
  l9_archive_debut: 'Archive. Lecture forcée',
  l9_archive_fin:   '',
};

// ── STÈLE — plage (makeMonolith) ; sa lecture lance le flash du passé
export const VESTIGES = {
  l9_monolith: 'EVACUATION DEFINITIVE - DERNIERS DEPARTS LE 13',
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

// ── SPHÈRE ROUGE
export const SPHERE_ROUGE = ['Tu sais pourquoi t\'es là ? Moi oui.'];

// Victime préférée du bilan : [singulier, pluriel] par famille d'ennemi (state.js, tally — le look du
// mercenaire, ou drone / bird / sub / medusa).
const VICTIMS = {
  human: ['mercenaire', 'mercenaires'], slime: ['gelée', 'gelées'], skeleton: ['squelette', 'squelettes'],
  mage: ['mage', 'mages'], mushroom: ['champignon', 'champignons'], armor: ['armure', 'armures'],
  tiki: ['tiki', 'tikis'], tikiHead: ['tête de tiki', 'têtes de tiki'], tikiBody: ['corps sans tête', 'corps sans tête'],
  droid: ['droïde', 'droïdes'], wolf: ['loup', 'loups'], smilodon: ['smilodon', 'smilodons'],
  megaceros: ['mégacéros', 'mégacéros'], glypto: ['glyptodon', 'glyptodons'], rhino: ['rhinocéros', 'rhinocéros'],
  bear: ['ours', 'ours'], wire: ['filaire', 'filaires'],
  techCle: ['technicien', 'techniciens'], techFeu: ['technicien du feu', 'techniciens du feu'],
  techGlace: ['technicien du givre', 'techniciens du givre'], techBrouillard: ['souffleur', 'souffleurs'],
  techEclair: ['technicien de la foudre', 'techniciens de la foudre'],
  drone: ['drone', 'drones'], bird: ['tératornis', 'tératornis'], sub: ['sous-marin', 'sous-marins'], medusa: ['méduse', 'méduses'],
};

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
  btnStart: 'Ecouter',
  btnLater: 'Laisser',

  // Pendant la partie : la radio parle en bas de l'écran. Textes propres à chaque mission : missions (plus bas).
  boatSeen: 'Bateau en approche.',
  // Objets façon Isaac (items.js) : après une vague, de zéro à trois socles devant soi ; on s'approche pour lire, E pour prendre.
  offering:  pad => `Une offrande. Approche-toi pour lire, ${pad ? 'B' : 'E'} pour prendre.`,
  offerNone: 'Rien cette fois. On continue.',
  offerTake: pad => (pad ? 'B · prendre' : 'E · prendre'),
  offerRed:  { name: 'Cœur rouge', desc: 'soigne un cœur' },
  offerBlue: { name: 'Cœur bleu', desc: 'un bouclier de plus' },
  // PLACEHOLDER — noms et phrases des objets (offrandes) et des fioles (lâchées par les ennemis, effet de 20 s).
  items: {
    lava:      { name: 'Masque de lave',   desc: 'tes missiles frappent deux fois plus fort' },
    hawk:      { name: 'Œil de faucon',    desc: 'rechargement −25 % · réticule plus large' },
    owl:       { name: 'Œil de chouette',  desc: 'rechargement −15 %' },
    teeth:     { name: 'Collier de dents', desc: '+2 verrous par salve' },
    splash:    { name: 'Gerbe de sable',   desc: 'chaque impact éclabousse autour' },
    chain:     { name: 'Ricochet',         desc: 'un ennemi abattu relance souvent un missile' },
    buddy:     { name: 'Petit totem',      desc: 'il tire pour toi' },
    heart:     { name: 'Cœur de bois',     desc: '+1 cœur' },
    shield2:   { name: 'Double bouclier',  desc: 'deux boucliers en réserve, un tout de suite' },
    feather:   { name: 'Plume de vent',    desc: 'tu cours plus vite' },
    overdrive: { name: 'Surcharge',        desc: 'l\'objet actif se recharge deux fois plus vite' },
    scope:     { name: 'Longue-vue',       desc: 'rechargement −20 %' },
    sap:       { name: 'Sève',             desc: 'un cœur tous les 25 abattus' },
    top:       { name: 'Toupie',           desc: 'chaque salve pleine lance 8 petits missiles autour de toi' },
    pearl:     { name: 'Perle de Rez',     desc: 'chaîne jusqu\'à ×6, un coup ne la casse plus' },
    glass:     { name: 'Masque de verre',  desc: 'dégâts ×2, un seul cœur rouge… et 3 cœurs bleus' },
    stone:     { name: 'Cœur de pierre',   desc: '+2 cœurs, mais tu es plus lent' },
    // PLACEHOLDER — objets du 22/10.
    fin:       { name: 'Dent de requin',   desc: '+1 verrou par salve' },
    twin:      { name: 'Double tranchant', desc: '+1 verrou par salve' },
    fixed:     { name: 'Œil fixe',         desc: 'garde le réticule sur une cible verrouillée : elle se charge' },
    hydra:     { name: 'Hydre',            desc: 'à l\'impact, le missile se divise vers deux voisins' },
    cyclops:   { name: 'Œil du cyclope',   desc: 'un seul verrou par salve, mais ×5 et il traverse' },
    flint:     { name: 'Silex',            desc: 'dégâts +20 %' },
    bone:      { name: 'Pointe d\'os',     desc: 'dégâts +40 %, mais rechargement +30 %' },
    venom:     { name: 'Venin',            desc: 'l\'impact empoisonne : 1 dégât par seconde pendant 5 s' },
    coco:      { name: 'Noix de coco',     desc: 'les missiles retombent en cloche et explosent autour' },
    harpoon:   { name: 'Harpon',           desc: 'le missile traverse sa cible et continue' },
    boomerang: { name: 'Boomerang',        desc: 'le missile revient, et frappe tout sur son chemin' },
    frost:     { name: 'Givre',            desc: 'l\'impact gèle 2 s ; un gelé abattu éclate sur ses voisins' },
    spore:     { name: 'Spore',            desc: 'l\'impact laisse un nuage qui blesse' },
    hole:      { name: 'Trou noir',        desc: 'une salve pleine ouvre un trou qui aspire les ennemis et broie ceux du centre' },
    reflect:   { name: 'Renvoi',           desc: 'un tir ennemi qui te frôle repart frapper son tireur ×2' },
    thorns:    { name: 'Hérisson',         desc: 'un cœur perdu lance douze missiles' },
    snowball:  { name: 'Boule de neige',   desc: 'salves pleines d\'affilée : +1 verrou à chaque fois (jusqu\'à +4)' },
    trail:     { name: 'Sillage de lave',  desc: 'en te déplaçant, tu laisses une traînée de lave' },
    drum:      { name: 'Tambour de guerre', desc: 'une salve pleine sonne les ennemis proches : dégâts ×2' },
    frenzy:    { name: 'Frénésie',         desc: '3 salves pleines d\'affilée : dégâts ×2 pendant 5 s' },
    flowers:   { name: 'Collier de fleurs', desc: 'un ennemi touché passe parfois de ton côté 10 s' },
    shadow:    { name: 'Ombre',            desc: 'un double rejoue ta salve, avec moitié moins de verrous' },
    glitch:    { name: 'Glitch',           desc: 'à chaque vague franchie, un de tes objets change' },
    // 24/10 : verrous, orage, objets en plusieurs pièces (sets : voir plus bas).
    octopus:   { name: 'Pieuvre',          desc: '+3 verrous par salve, mais rechargement +30 %' },
    swarm:     { name: 'Essaim',           desc: '+1 verrou tous les 8 abattus de la vague (jusqu’à +4) ; repart de zéro à chaque vague' },
    web:       { name: 'Toile d’araignée', desc: 'le réticule verrouille deux cibles à la fois, et +1 verrou par salve' },
    storm:     { name: 'Nuage d’orage',    desc: 'toutes les 3 s, un éclair frappe l’ennemi le plus proche du réticule ; trois sur une salve pleine' },
    sun:       { name: 'Moitié de soleil', desc: 'dégâts +10 % · pièce de l’Éclipse (1/2)' },
    moon:      { name: 'Moitié de lune',   desc: 'rechargement −10 % · pièce de l’Éclipse (1/2)' },
    scaleRed:  { name: 'Écaille de braise', desc: '+1 verrou par salve · pièce du Dragon (1/3)' },
    scaleGold: { name: 'Écaille d’or',     desc: '+1 verrou par salve · pièce du Dragon (1/3)' },
    scaleJade: { name: 'Écaille de jade',  desc: '+1 verrou par salve · pièce du Dragon (1/3)' },
    // 26/10 : proposés sur la board des objets.
    periscope: { name: 'Périscope',          desc: 'rechargement −15 % · +1 cœur' },
    laser:     { name: 'Visée laser',        desc: 'un laser sans limite de portée verrouille tout ce qu\'il traverse' },
    shell:     { name: 'Coquillage chantant', desc: '+1 verrou par salve · rechargement −10 %' },
    // 02/11 : phase 6 (ECONOMIE.md), costumes validés sur la board.
    crab:        { name: 'Griffe de crabe',      desc: '+1 verrou par salve · +1 cœur bleu' },
    centipede:   { name: 'Mille-pattes',         desc: '+2 verrous par salve, mais tu cours 10 % moins vite' },
    walrus:      { name: 'Dent de morse',        desc: '+1 verrou par salve · dégâts +10 %' },
    urchin:      { name: 'Oursin',               desc: '+1 verrou par salve · dégâts +10 %' },
    starfish:    { name: 'Étoile de mer',        desc: '+1 verrou par salve par cœur manquant' },
    hermit:      { name: 'Bernard-l’ermite',     desc: '+1 verrou par vague finie sans coup reçu (jusqu’à +3) ; un coup les fait perdre' },
    bigfish:     { name: 'Gros poisson',         desc: 'à chaque vague, l\'ennemi le plus solide (hors boss) tombe à 10 PV' },
    trident:     { name: 'Trident',              desc: '+2 verrous par salve · rechargement −25 %' },
    hammerhead:  { name: 'Requin-marteau',       desc: 'chaque ennemi abattu raccourcit le rechargement en cours de 0,5 s' },
    albatross:   { name: 'Plume d’albatros',     desc: 'rechargement −15 % · tu cours 15 % plus vite' },
    spyglass:    { name: 'Lunette de pirate',    desc: 'rechargement −25 %, mais dégâts −10 %' },
    hummingbird: { name: 'Colibri',              desc: '+1 verrou par salve · tu cours 10 % plus vite · +1 cœur bleu' },
    binoculars:  { name: 'Jumelles',             desc: 'rechargement −25 % · +1 verrou par salve' },
    radar:       { name: 'Radar',                desc: 'rechargement −20 %, −40 % tant que tes cœurs sont pleins' },
    lighthouse:  { name: 'Phare',                desc: 'rechargement −30 % · réticule plus large' },
    chili:       { name: 'Piment',               desc: 'dégâts +30 %' },
    obsidian:    { name: 'Obsidienne',           desc: 'dégâts +50 %, mais rechargement +20 %' },
    tortoise:    { name: 'Carapace de tortue',   desc: '+1 cœur · +1 cœur bleu' },
    buoy:        { name: 'Bouée',                desc: 'au dernier cœur, 3 cœurs bleus d’un coup (une fois par mission)' },
    compass:     { name: 'Boussole',             desc: 'le réticule glisse vers l’ennemi le plus proche' },
    piggy:       { name: 'Tir de couverture',    desc: 'pendant le rechargement, un petit missile par seconde (5 dégâts) sur l\'ennemi le plus proche' },
    jelly:       { name: 'Méduse',               desc: 'un ennemi verrouillé avance deux fois moins vite jusqu’à l’impact' },
    turtleEgg:   { name: 'Œuf de tortue',        desc: 'éclot au bout de 3 vagues : un objet rare, parfois légendaire' },
    net:         { name: 'Filet de pêche',       desc: 'chaque verrou laissé vide dans une salve raccourcit le rechargement de 25 %' },
    fireflies:   { name: 'Lucioles',             desc: 'à chaque salve, deux lucioles tirent chacune sur l’ennemi le plus proche' },
    sonar:       { name: 'Sonar',                desc: 'chaque coup reçu lance une onde qui tire sur tout ce qu’elle touche' },
    crabCrown:   { name: 'Couronne du roi crabe', desc: '+3 verrous par salve · rechargement −25 %' },
    phoenix:     { name: 'Plume de phénix',      desc: 'la première fois à zéro cœur, tu renais avec tous tes cœurs (une fois par mission)' },
    hourglass:   { name: 'Sablier',              desc: 'chaque salve pleine ralentit tout le reste 3 s ; toi, non' },
    whale:       { name: 'Baleine',              desc: 'toutes les 30 s, une baleine traverse le terrain et engloutit les ennemis sur son passage' },
    goldMask:    { name: 'Masque d’or',          desc: 'les effets de tes objets communs comptent double' },
    // Maudits : seulement sur la carte voilée.
    fog:       { name: 'Brume',            desc: 'rechargement +30 %' },
    lead:      { name: 'Semelles de plomb', desc: 'tu cours plus lentement' },
    cracked:   { name: 'Cœur fêlé',        desc: 'dégâts +60 %, mais un cœur en moins' },
    jinx:      { name: 'Mauvais œil',      desc: '−1 verrou par salve' },
  },
  // Troisième carte d'une offrande : voilée (objet inconnu, rare ou maudit) ou pacte (rare, un cœur en moins).
  veiledName: '???',
  veiledDesc: 'objet inconnu · parfois très bon, parfois pire',
  pactCost:   '− 1 cœur maximum',
  glitchKicker: 'GLITCH',
  glitchSwap:   (a, b) => `${a} → ${b}`,
  frenzy:       'FRÉNÉSIE',
  swarm:        (n, max) => `ESSAIM ${n}/${max}`,
  snowball:     (n, max) => `BOULE DE NEIGE ${n}/${max}`,
  eclipse:      'ÉCLIPSE',
  // Phase 6 : déclenchements des objets (flashJudge, au-dessus du réticule).
  hermit:       (n, max) => `BERNARD ${n}/${max}`,
  hermitLost:   'BERNARD RENTRE',
  eggHatch:     'ÉCLOSION',
  buoy:         'BOUÉE',
  phoenix:      'RENAISSANCE',
  sonar:        'SONAR',
  hourglass:    'SABLIER',
  whale:        'BALEINE',
  // Ensembles : paliers de pièces possédées (SETS, items.js) ; bandeau quand un palier est atteint.
  setKicker: 'ENSEMBLE',
  sets: {
    eclipse2: { name: 'Éclipse',     desc: '+2 verrous ; une salve pleine plonge l’arène dans le noir 2 s : missiles ×3, les ennemis ne tirent plus' },
    dragon2:  { name: 'Dragon · 2/3', desc: 'tes missiles enflamment : 1 dégât par seconde pendant 3 s' },
    dragon3:  { name: 'Dragon',      desc: 'transformation : chaque salve crache un souffle de feu devant toi' },
  },
  // Synergies : deux objets précis ensemble (SYNERGIES, items.js) ; bandeau à la découverte.
  synergyKicker: 'SYNERGIE',
  synergies: {
    sandChain:  { name: 'Ricochet de sable', desc: 'éclaboussures plus fortes, ricochets bien plus fréquents' },
    predator:   { name: 'Regard de prédateur', desc: 'rechargement encore −20 %' },
    twinMasks:  { name: 'Masques jumeaux',   desc: 'dégâts ×3' },
    hungry:     { name: 'Totem affamé',      desc: 'le petit totem tire deux fois plus' },
    resonance:  { name: 'Résonance',         desc: 'l\'objet actif se recharge encore plus vite' },
    glassArmor: { name: 'Armure de verre',   desc: 'un cœur bleu de plus' },
  },
  // HUD : progression vers le prochain cœur bleu (bouclier), et forme de l'évolution.
  shieldProgress: (n, max) => `◆ ${n}/${max}`,
  evolution:      n => `FORME ${n}`,
  chainLabel:     n => `CHAÎNE ×${n}`,
  vials: {
    swift:    { name: 'Fiole vive',      desc: 'vitesse ×2 · 20 s' },
    focus:    { name: 'Fiole claire',    desc: 'rechargement −40 % · 20 s' },
    ghost:    { name: 'Fiole fantôme',   desc: 'intouchable · 6 s' },
    heal:     { name: 'Fiole de sève',   desc: 'tous tes cœurs' },
    inverted: { name: 'Fiole tordue',    desc: 'commandes inversées · 20 s' },
    heavy:    { name: 'Fiole lourde',    desc: 'tu te traînes · 20 s' },
    shaky:    { name: 'Fiole trouble',   desc: 'réticule rétréci · 20 s' },
    jam:      { name: 'Fiole poisseuse', desc: 'rechargement +50 % · 20 s' },
    storm:    { name: 'Fiole d\'orage',   desc: 'un éclair par seconde · 10 s' },
    slip:     { name: 'Fiole glissante', desc: 'tu glisses comme sur la glace · 20 s' },
    mist:     { name: 'Fiole de brume',  desc: 'le brouillard tombe · 20 s' },
  },

  wave:     (n, total) => `VAGUE ${n}/${total}`,
  // Transition entre deux vagues (waveFx.js) : au-dessus du nom du boss.
  bossKicker:  'alerte',
  hintMouse: ['souris — viser', 'clic maintenu — verrouiller · relâcher — tirer', 'zqsd — se déplacer · a — objet actif · tab — pause'],
  hintPad:   ['stick droit — viser', 'RT maintenu — verrouiller · relâcher — tirer', 'LT — objet actif · start — pause'],
  // Touche de l'objet actif (coin de son encart, au HUD) ; pad : une manette est branchée.
  superKey:   pad => (pad ? 'LT' : 'A'),
  // Banc d'essai : le panneau des variantes de la visée (touches 1 à 4) et la vague sans total.
  test: {
    title:    'banc d\'essai',
    opts:     { hp: 'PV', cap: 'plafond de verrous', dmg: 'dégâts à l\'impact',
                reload: 'rechargement entre deux salves' },
    on:       'oui',
    off:      'non',
    seconds:  s => `${s.toFixed(1).replace('.', ',')} s`,
    reloadKeys: '6 / 7 · rechargement plus court / plus long',
    locks:    n => `8 / 9 · verrous par salve : ${n}`,
    wave:     n => `VAGUE ${n}`,
    restart:  'Entrée : relancer · M : voyager',
  },
  // Objet actif (à la place de la surcharge depuis le 23/12) : son nom (encart du HUD), et la radio la première fois
  // qu'il est prêt.
  activeNames: { cloche: 'Cloche de plongée' },
  activeReady: (name, pad) => `${name} prête : ${pad ? 'LT' : 'A'}.`,
  // PV des ennemis (réglages du lobby, touche 1 au banc d'essai).
  hpLabel:     mode => `PV des ennemis : ${({ bar: 'barre', num: 'chiffre' })[mode] ?? 'aucun'}`,
  // Passage en première personne à la souris : le navigateur ne rend la souris qu'à un clic.
  clickToAim: 'clic — reprendre la visée',
  pauseTitle: 'pause',
  btnResume:  'reprendre',
  btnQuit:    'quitter la mission',

  // Bilan, façon écran d'Area de Rez (libellés laissés en anglais : c'est le clin d'œil).
  endTitle:    name => `area — ${name.toLowerCase()}`,
  endWin:      'succès',
  endLost:     'signal perdu',
  endQuit:     'transmission coupée',
  analyzation: 'analyzation',
  endKilled:   'ennemis abattus',
  endChain:    'chaîne max · salve max',
  endChainVal: (chain, salvo) => `×${chain} · ${salvo ? `${salvo} missile${salvo > 1 ? 's' : ''}` : '—'}`,
  endHonor:    'titre',
  endVictim:   'victime préférée',
  endLoot:     'butin',          // matériau de la mission ramassé (loot.js), pour le mécano
  endVictimVal: (n, kind) => { const [one, many] = VICTIMS[kind] ?? []; return one ? `${n} ${n > 1 ? many : one}` : null; },
  // PLACEHOLDER — titre honorifique : le premier qui s'applique (index.js, _honor).
  honors: {
    untouchable: 'Intouchable',          // aucun coup reçu
    marathon:    'Marathonien de l\'île', // boucle 3 gagnée
    bomber:      'Artificier',            // objet actif utilisé trois fois ou plus
    edge:        'Sur le fil',            // gagné avec un seul cœur
    chain:       'Maître de la chaîne',
    salvo:       'Pluie battante',        // une salve au maximum de verrous
    tourist:     'Vacancier',
    lost:        'Tombé avec panache',
  },
  points:      n => `${n} pts`,
  gain:        n => `+${n} data`,
  newRecord:   'nouveau record',
  btnEnd:      'Continuer',
  // PLACEHOLDER — boucles : une mission gagnée se rejoue aussitôt, plus dure, avec le build ; la data
  // de toute la partie est versée en encaissant (ou à la défaite).
  loopLabel:   n => `boucle ${n}`,
  btnLoop:     n => `boucle ${n} ▸`,
  btnCashOut:  'encaisser',
  loopHint:    'même mission, plus dure · tu gardes tes objets et tes cœurs',
  runGain:     n => `partie : ${n} data`,
  loopStart:   n => `Boucle ${n}. Ils sont plus nombreux… et certains brillent d'or.`,

  // Lobby de la radio — remplace le dialogue une fois la première mission jouée.
  // Une fréquence par mission. Ton de l'île au couchant, pas militaire (retour du 16/10).
  lobbyKicker: 'radio shooter',
  lobbyTitle:  'lessgo',
  // Bandeau déroulant : il annonce le butin de la mission sélectionnée (loot.js), sinon le message d'accueil seul.
  lobbyTicker: (mission, loot) => 'Bienvenue au shooter de l\'île. Venez vous éclater au shooter de l\'île.'
    + (loot ? ` Gagnez ${loot} en abattant vos ennemis dans la mission ${mission} !` : ''),
  lobbyLoot: { ferraille: 'des ferrailles', pixel: 'des pixels', circuit: 'des circuits', ivoire: 'de l\'ivoire', nacre: 'de la nacre', spores: 'des spores' },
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
      // Dits la première fois : un rouleau monte de la mer (missions.js : tide), l'hélico largue ses barils.
      tideTip:   'La marée monte. Saute la vague quand elle arrive.',
      barrelTip: 'Il largue des barils ! Saute-les, ou fais-les sauter.',
      intercepts: [
        '…ici patrouille deux, on a un naufragé sur la plage…',
        '…il a une radio. Qui lui parle ?…',
        '…tu sais ce que c\'est, la folie ?…',
        '…c\'est faire exactement la même chose, encore et encore…',
        '…en espérant que ça change…',
        '…envoyez l\'hélico.',
      ],
    },
    // Le donjon (24/10) : vu de haut, salle par salle. On y est aspiré par la radio (cartridge.js).
    // patternTips : dits la première fois que le dragon lance chacune de ses attaques.
    2: {
      freq: '90.1', name: 'Le donjon', format: '9 salles · le dragon',
      line: '…bip… bip-bip… Le dragon est reveillé, et il est en colère...',
      start:   'Bienvenue. Vide la salle et les portes s\'ouvriront.',
      boss:    'Le dragon est sous la dernière salle. Plus maintenant.',
      bossHud: 'DRAGON',
      bossTip: 'Il plonge sous les dalles. Attends qu\'il ressorte.',
      patternTips: {
        breath: 'Le sol rougit devant lui : sors du cône !',
        fan:    'Des boules de feu en éventail. Faufile-toi entre elles.',
        summon: 'Il appelle sa garde par les portes.',
      },
      roomTip: 'La porte est ouverte. Passe dans la salle suivante.',
      intercepts: [
        '…une salle de plus…',
        '…ça sent le soufre…',
        '…tu entends battre la pierre ?…',
        '…la dernière porte.',
      ],
    },
    // PLACEHOLDER — missions 3 à 5.
    3: {
      freq: '91.7', name: 'Les totems', format: '9 vagues · un totem géant',
      line: '…kssh… le sable bouge. Les totems se réveillent. Saute quand le sol tremble.',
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
    4: {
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
        extinction: 'Coupez les projecteurs ! On joue dans le noir !',
        spirale:    'La spirale s\'ouvre ! Ne vous laissez pas aspirer, cher candidat !',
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
    5: {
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
    // 6e : 5e depuis l'arrivée de L'ère glaciaire, puis le donjon s'est glissé en 2e.
    6: {
      freq: '103.9', name: 'Le grand large', format: '9 vagues · la méduse reine',
      line: '…kssh… quelque chose remonte du large. Garde un œil sur l\'eau.',
      start:   'Ils tirent depuis l\'eau. Abats-les quand ils font surface.',
      boss:    'La reine remonte. C\'est elle qui les appelle.',
      bossHud: 'MÉDUSE REINE',
      bossTip: 'Elle plonge… et la mer se soulève. Saute la vague !',
      // Dits la première fois : une méduse électrise le sable, un gros filaire réapparaît dans une onde.
      medusaTip: 'La méduse s\'allume… elle va électrifier le sable. Saute !',
      glitchTip: 'Le gros filaire fait trembler le sol en réapparaissant. Saute l\'onde.',
      intercepts: [
        '…bloup…',
        '…le grand large répond…',
        '…la reine s\'éveille.',
      ],
    },
    // Banc d'essai (levels/testbed.js) : pas de boss, vagues en boucle.
    8: {
      freq: '00.0', name: 'Banc d\'essai', format: 'vagues en boucle',
      line: '',
      start:   'Banc d\'essai. Ils arrivent par les portes.',
      boss:    '',
      bossHud: '',
      // Dits la première fois : le soigneur (blanc) soigne, le violet grossit.
      healTip: 'Le blanc soigne les autres. Commence par lui.',
      growTip: 'Le violet grossit tant qu\'il vit. Ne le laisse pas traîner.',
    },
  },
  lockedLine:  '…kssh… rien sur cette fréquence. Pour l\'instant.',
  locked:      'silence',
  rowFormat:   'déroulé',
  rowRecord:   'record',
  rowAnalyz:   'analyzation',
  rowShot:     'shot down',
  rowLoops:    'boucles',
  btnLaunch:   'écouter',
  btnControls: 'réglages',
  btnBack:     'retour',
  lobbyHelp:   '← → choisir · entrée écouter · échap retour',
  settingsTitle: 'réglages',
  controlsTitle: 'commandes',
  sensTitle:     'sensibilité du curseur',
  sensMouse:     'souris',
  sensPad:       'manette',
  controls: [
    ['viser',        'souris · stick droit'],
    ['verrouiller',  'clic maintenu · RT / RB'],
    ['tirer',        'relâcher'],
    ['se déplacer',  'ZQSD · stick gauche'],
    ['sauter',       'espace · A (première personne)'],
    ['objet actif',  'touche a · LT / Y'],
    ['pause',        'tab · start'],
  ],
  invertY:     on => `stick vertical : ${on ? 'inversé' : 'normal'}`,
  controlsNote: 'souris ou manette conseillées : au trackpad, garder le clic enfoncé en visant est très difficile',
  // Bandeau quand on soupçonne un trackpad (trackpad.js) : défilement à petits pas, ou clics tapés au lieu de maintenus.
  trackpadTitle: 'TRACKPAD ?',
  trackpadWarn:  'Tu joues avec un trackpad ?! Ce mode se joue à la souris ou à la manette : si tu joues avec un trackpad tu es nul. Nul. Nuuuul.',
};

// ── MACHINE À CAPSULES — plage de l'île, à côté de la radio (minigames/islandShooter/capsules.js) ─
// PLACEHOLDER — à réécrire. Board des capsules : claude.ai/artifact/RkacqQoMMqBMwE3F98rtJC.
export const CAPSULES = {
  name:       'Machine à capsules',
  title:      'Capsules',
  banner:     'Bannière de la semaine',
  bannerHint: 'poids ×2',
  machine:    (n, total) => `machine ${n}/${total} boules`,
  collection: (n, total) => `collection ${n}/${total}`,
  tier:       { l: 'Légendaire', r: 'Rare', u: 'Peu commun', c: 'Commun' },
  tiers:      { l: 'Légendaires', r: 'Rares', u: 'Peu communs', c: 'Communs', start: 'Départ' },
  pull1:      price => `tirer ×1 · ${price}`,
  pull10:     price => `tirer ×10 · ${price}`,
  pullLast:   (n, price) => `les ${n} dernières · ${price}`,
  empty:      'Tire une capsule : elle s\'ouvre ici.',
  isNew:      'nouveau',
  isSet:      'ensemble',
  setOf:      n => `ensemble de ${n} pièces`,
  full:       'Machine vide · collection complète',
  unknown:    '???',
  inMachine:  'encore dans la machine',
  data:       n => `${n} DATA`,
  help:       '[Entrée] tirer · [E] fermer',
  lobbyBtn:   'collection',
  // Petite fenêtre qui s'ouvre d'abord devant la machine (le grand écran vient avec « collection »).
  pullOne:    price => `tirer une boule · ${price}`,
  open:       'collection',
  back:       'retour',
  smallHelp:  '[Entrée] tirer · [E] fermer',
  smallLead:  'Une boule, un objet de plus pour le mode de tir.',
};
