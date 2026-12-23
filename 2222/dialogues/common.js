// Textes communs à tous les niveaux : interface, cinématiques de guidage,
// monologues génériques (jauge, sonar, course…), lobby des courses.
// Assemblé par 2222/dialogues.js.

// ── MONOLOGUES génériques
export const MONOLOGUES = {
  l7_arrival: 'Zone de performance.',
  race_topo_complete: 'Analyse topographique complète. Rapport transmis.',
  runner_perf:        'Performance locomotrice optimale enregistrée. Données de vitesse archivées.',
  pacte_win:          'Protocole d\'échange conclu avec entité non-classifiée. Type : inconnu. Résultat : données obtenues.',
  gauge_full: 'Jauge de signal saturée. Transmettre depuis l\'antenne.',
  sonar_gauge_full: 'Mémoire de collecte saturée. Sonar inopérant. Transmettre les données à l\'antenne.',
  sonar_zone_done: 'Zone terminée.',
};

// ── RELEVÉ — interface du mode photo (minigames/photo.js)
export const RELEVE_UI = {
    hint:       'P : quitter · clic : déclencher · Tab : album',
    altitude:   pct => `altitude ${pct} %`,
    albumTitle: 'Clichés',
    albumEmpty: 'Aucun cliché.',
    sheetTitle: 'RELEVÉ COMPLET',
    send:       'Archiver',
    done:       'Relevé archivé. Mémoire pleine : transmettre à l\'antenne.',
    unlocked:   'Relevé archivé. Mémoire pleine : transmettre à l\'antenne. Je garde l\'objectif. Touche P, où que je sois.',
};

// ── DIVERS ────────────────────────────────────────────────────────────────────
export const MISC = {
  // Jukebox — titres des morceaux « Inédits » (jukebox.js/INEDITS), par slug
  inedits: {},
  // Dock — la borne de chaque niveau (jukebox.js) : onglets Musique et Paysage (panneau de shop.js).
  dock: {
    name:        'DOCK',
    tabMusic:    'Musique',
    tabLand:     'Paysage',
    musicLead:   'Quelle ambiance ?',
    musicDefault: 'Par défaut',
    musicDefaultSub: 'La musique du lieu.',
    musicClub:   'Mode Club',
    musicClubSub: 'La piste du circuit, en fond.',
    musicClubLocked: 'Termine le circuit pour la débloquer.',
    musicClubSoon: 'Pas encore de circuit ici.',
    musicInedit: 'Inédit',
    musicIneditsSoon: 'Inédits',
    musicIneditsSoonSub: 'Bientôt.',
    landLead:    'Le lieu tel que tu le parcours',
    landTag:     'paysage n°',
    landOrigin:  'paysage d\'origine',
    landOther:   'paysage retiré',
    landText:    'Arbres, ruines, rochers : tout se recompose autour d\'un nouveau tirage. Les stèles et le chemin de l\'histoire ne bougent pas.',
    landNew:     'Nouveau paysage',
    landNewSub:  'Le lieu se recompose, et tu reviens à son entrée.',
    landBack:    'Paysage d\'origine',
    landBackSub: 'Retrouver le lieu tel qu\'il était.',
    landFree:    'gratuit',
    landNone:    'Ce lieu n\'a qu\'un seul visage pour l\'instant.',
  },
  umbrellaCleared:  'Le ciel s\'éclaircit.',
  umbrellaSummoned: 'Les nuages s\'assemblent.',
  umbrellaUseless:  'Rien à faire ici.',

  // Course aux spores — circuit Océan
  raceRank:        (n, total) => `${n}${n === 1 ? 'er' : 'e'} sur ${total}`,
  raceKeepChoose:  'Choisis ce que tu emportes',
  raceKeepEmpty:   'Rien à emporter cette fois.',
  raceKeepConfirm: 'EMPORTER',
};

// ── LOBBY DES COURSES — le Directeur de course (raceLobby.js) ────────────────
// PLACEHOLDER — répliques à réécrire. Une par circuit (clé = id de CIRCUITS),
// dites dans le lobby quand le circuit est sélectionné.
export const RACE_LOBBY = {
  lines: {
    0: 'Le Neon, c\'est un ovale et de la vitesse pure. Frôle les blocs, enchaîne les combos.',
    1: 'Jungle fever, to the flower.',
    2: 'Une plongée dans les abysses ?',
    3: 'Le vent te poussera, les dunes te lanceront. Au premier drop, le ciel se remplit.',
    4: 'Deux tours de col sous la pluie. La montée coûte, la descente rend.',
    5: 'Atomic circuit',
    6: 'Les plages, le ponton, puis on plonge sous le lagon. La descente lance, la remontée se mérite.',
  },
  locked: 'Pas encore. Ce circuit t\'attend ailleurs.',
  // Première rencontre (director.js) : le lobby s'ouvre sur l'explication (tuto), le Directeur dit ça.
  welcome:  'Hey, c\'est ta première fois ?! Je vais t\'expliquer deux trois trucs.',
  // Explication des circuits en rail (raceLobby.js, railTutoHtml) : à la première rencontre et dans
  // la tuile TUTO du lobby. steps : [touche, texte] ; la touche est lue dans keys ou pad selon qu'une
  // manette est branchée (null = pas de touche) ; keys.move est lu sur la disposition du clavier.
  tuto: {
    tile:  'TUTO',
    title: 'comment ça marche',
    say:   'Tu l\'as ratée ? Je te la refais.',
    btnOk: 'COMPRIS',   // à la place de LANCER sur la tuile : passe au circuit du lieu
    intro: 'Pas de volant : la piste te porte, au rythme du morceau. Toi, tu vises et tu tires.',
    steps: [
      ['aim',   'viser'],
      ['lock',  'maintiens et passe le réticule sur les cibles : chacune se verrouille, 8 au plus'],
      ['fire',  'relâche : chaque verrou part en missile'],
      [null,    '8 verrous d\'un coup : salve pleine, la chaîne de points monte. Elle retombe quand tu es touché'],
      ['move',  'te décaler'],
      ['roll',  'tonneau : rien ne te touche pendant'],
      ['pause', 'pause'],
    ],
    outro: 'Un ennemi que tu n\'abats pas fonce sur toi. Tous les 20 abattus, un bouclier ; tous les 30, une surcharge : ton relâché suivant frappe tout ce qui est en vue.',
    keys:  { aim: 'SOURIS', lock: 'CLIC', fire: 'RELÂCHE', roll: 'MAJ', pause: 'ÉCHAP' },
    pad:   { aim: 'STICK D.', lock: 'RT', fire: 'RELÂCHE', move: 'STICK G.', roll: 'L1', pause: 'START' },
  },
};

// ── RAIL SHOOTER — circuits en mode 'rail' (minigames/rail/) ─────────────────
export const RAIL = {
  hint:        'CLIC MAINTENU — VERROUILLER · RELÂCHER — TIRER · ZQSD — SE DÉCALER · MAJ — TONNEAU',
  points:      'POINTS',
  chain:       'CHAÎNE',
  surcharge:   'SURCHARGE',
  superReady:  'SURCHARGE PRÊTE · RELÂCHE',
  shield:      '◈ BOUCLIER',
  shieldNext:  (n, max) => `◇ BOUCLIER ${n}/${max}`,
  dodge:       'ESQUIVE',
  rings:       'ANNEAUX · PASSE PAR LES TROUS',   // attaque de la fleur géante (rail/fleur.js)
  pauseTitle:  'pause',
  btnResume:   'reprendre',
  btnQuit:     'quitter la course',
  shotSound:   s => `son du tir : ${s === 'classic' ? 'classique' : 'horizons'}`,   // bascule du menu pause (audio/sfx.js)
  result: {
    done:      'F I N   D U   M O R C E A U',
    defeat:    'D É T R U I T',
    noGain:    'AUCUN GAIN',
    kills:     (drones, bolts) => `DRONES ${drones} · TIRS ABATTUS ${bolts}`,
    salvos:    (full, chain, supers) => `SALVES PLEINES ${full} · CHAÎNE MAX ×${chain} · SURCHARGES ${supers}`,
    perf:      p => `PERFORMANCE ${p}%`,
    record:    'RECORD DE POINTS',
    noRecord:  'pas de nouveau record',
    dismiss:   'APPUIE SUR UNE TOUCHE',
  },
};

// ── INVENTAIRE — menu Tab (tabMenu.js), matériaux d'inventory.js ──────────────
// PLACEHOLDER — noms choisis par l'utilisateur sur la board du mécano ; provenances
// à réécrire. Plan complet : ECONOMIE.md.
export const INVENTORY = {
  title:    'Menu',
  tabs:     { sonde: 'Sonde', inventaire: 'Inventaire', walkman: 'Walkman' },
  families: {
    org: { name: 'Organique', where: 'Jardin des spores' },
    ste: { name: 'Stellaire', where: 'Observatoire' },
    but: { name: 'Butin',     where: 'Mini-jeux' },
  },
  materials: {
    macrospore:       { name: 'Macrospore',        where: 'jardin', src: 'Combos de spores communes (Éther, Ombre, Braise, Mousse). Pousse en quelques minutes.' },
    bacterie:         { name: 'Bactérie simple',   where: 'jardin', src: 'Combos avec Rosée ou Verdure.' },
    bacterieComplexe: { name: 'Bactérie complexe', where: 'jardin', src: 'Combos avec Cristal ou Abyssal.' },
    megabacterie:     { name: 'Megabactérie',      where: 'jardin', src: 'Combos avec Aurore, Néant, Éden ou Abîme. Les pousses d\'une heure.' },
    neutrinos:        { name: 'Neutrinos',         where: 'Observatoire', src: 'Le ciel de l\'antenne : les astres proches.' },
    matiereNoire:     { name: 'Matière noire',     where: 'Observatoire', src: 'Le ciel de l\'antenne, plus loin (Parabole I et II).' },
    antimatiere:      { name: 'Antimatière',       where: 'Observatoire', src: 'Les confins du ciel de l\'antenne (Parabole II et III).' },
    carbone:          { name: 'Carbone',           where: 'courses', src: 'Courses, selon la performance à l\'arrivée.' },
    ferraille:        { name: 'Ferraille',         where: 'Marée haute', src: 'Mode de tir · Marée haute. L\'hélico en lâche beaucoup.' },
    pixel:            { name: 'Pixel',             where: 'Le donjon', src: 'Mode de tir · Le donjon. Le dragon en lâche beaucoup.' },
    circuit:          { name: 'Circuit',           where: 'Le grand show', src: 'Mode de tir · Le grand show. La soucoupe en lâche beaucoup.' },
    ivoire:           { name: 'Ivoire',            where: 'L\'ère glaciaire', src: 'Mode de tir · L\'ère glaciaire. Le mammouth en lâche beaucoup.' },
    nacre:            { name: 'Nacre',             where: 'Le grand large', src: 'Mode de tir · Le grand large. La méduse reine en lâche beaucoup.' },
  },
  pick:     'Choisis un matériau pour voir d\'où il vient.',
  uses:     list => `sert à : ${list}`,
  usesNone: 'sert à : rien pour l\'instant',
  // Onglet Sonde : modules installés et bascules.
  sondeModules: 'Modules',
  sondeToggles: 'Bascules',
  sondeNone:    'Aucun module installé. Le mécano en fabrique, à partir de l\'océan.',
  installed:    'installé',
  on: 'ON', off: 'OFF', invert: 'INVERSER',
  watchHint:    'touche T',
  // Apparence : les flèches font défiler tout, même ce qui n'est pas encore fabriqué (essayage).
  sondeLooks:   'Apparence',
  // Silhouette : le Scaphandre, ou la boule d'origine (scaphandre.js).
  avatar:       'Silhouette',
  avatars:      { scaph: 'Scaphandre', sonde: 'Sonde v1' },
  tryOn:        'aperçu · à fabriquer',
  sphereGift:   list => `La Sphère rouge te glisse : ${list}`,
  data:     n => `${n} DATA`,
  help:     '[Tab] fermer',
};

// ── COSMÉTIQUES — fabriqués chez le mécano, portés depuis le menu Tab (cosmetics.js) ──
// PLACEHOLDER — noms de la board du mécano (étape 7). Carte du mécano : « Peinture · Pois ».
export const LOOKS = {
  kinds: { paint: 'Peinture', trail: 'Traînée', core: 'Cœur' },
  fx: {
    paint: 'La couleur et la matière de la coque. À porter depuis le menu Tab, onglet Sonde.',
    trail: 'Ce que la sonde laisse derrière elle en courant. À porter depuis le menu Tab, onglet Sonde.',
    core:  'La couleur de sa lumière intérieure. À porter depuis le menu Tab, onglet Sonde.',
  },
  freed: 'Nouvelle traînée : les Créatures. Menu Tab, onglet Sonde.', // PLACEHOLDER — à la libération (space.js)
  names: {
    paint: { ivoire: 'Ivoire', pois: 'Pois', rayures: 'Rayures sucre d\'orge', sunset: 'Coucher de soleil', nuit: 'Nuit',
             or: 'Or', nacre: 'Nacrée', pixel: 'Pixel', lave: 'Lave', galaxie: 'Galaxie', irise: 'Irisée' },
    trail: { aucune: 'Aucune', petales: 'Pétales', bulles: 'Bulles', etincelles: 'Étincelles', pixels: 'Pixels', spores: 'Spores', mignons: 'Créatures' },
    core:  { blanc: 'Blanc', turquoise: 'Turquoise', rose: 'Rose', ambre: 'Ambre', violet: 'Violet spirale' },
  },
};

// ── WALKMAN — onglet du menu Tab (walkman.js) ─────────────────────────────────
// PLACEHOLDER. Les circuits gardent leur nom du lobby des courses (circuits.js).
export const WALKMAN = {
  places:    { forest: 'Forêt', ocean: 'Océan', island: 'Île', mountains: 'Montagne', space: 'Planétarium', desert: 'Désert', city: 'Ville' },
  now:       name => `En lecture · ${name}`,
  idle:      'La musique du lieu',
  listen:    'écouter',
  playing:   'en cours',
  stop:      'Arrêter',
  locked:    n => `??? · ${n} à découvrir`,
  none:      'Pas encore de Walkman. Le mécano en fabrique un.',
  elsewhere: 'Ici, le lieu garde sa musique. Le Walkman joue dans les niveaux de l\'histoire.',
};

// ── VOYAGE — la constellation des mondes (worldMap.js), touche M / Select ──────
// PLACEHOLDER. Les mondes gardent les noms du Walkman.
export const TRAVEL = {
  title:    'Voyage',
  places:   { ...WALKMAN.places, antenna: 'Antenne', testbed: 'Banc d\'essai' },
  here:     'ici',
  fresh:    'nouveau',
  home:     'Accueil',
  keys:     pad => pad ? 'Croix : partir · Rond : fermer' : 'Clic : partir · M : fermer',
  unlocked: (name, pad) => `${name} · ${pad ? 'Select' : 'touche M'}`, // bulle : un monde s'ouvre
};

// ── MÉCANO — le même PNJ dans chaque niveau à partir de l'océan (mecano.js) ───
// PLACEHOLDER — noms des modules choisis sur la board ; répliques et effets à réécrire.
export const MECANO = {
  name:  'Mécano',
  title: 'Mécano',
  tabs:  { modules: 'Modules', outils: 'Outils', cosmetiques: 'Cosmétiques' },
  items: {
    jump:      { name: 'Jump module',     fx: 'Des sauts en plus' },
    speed:     { name: 'Speed module',    fx: 'Course plus rapide, dash qui recharge plus vite.' },
    glide:     { name: 'Planeur',         fx: 'Planer en maintenant le saut.' },
    glidePlus: { name: 'Planeur +',       fx: 'En planant, reprendre de l\'altitude pendant deux secondes.' },
    parabole:  { name: 'Parabole',        fx: 'Portée de l\'Observatoire : des sources plus lointaines, des matériaux plus rares.' },
    watch:     { name: 'Horloge',         fx: 'Touche T : le temps file ×5 tant qu\'on la tient. Coupée en mission.' },
    umbrella:  { name: 'Parapluie',       fx: 'Inverse la pluie du niveau.' },
    lamp:      { name: 'Lampe',           fx: 'Éclaire la nuit autour de la sonde.' },
    walkman:   { name: 'Walkman',         fx: 'Écouter tout morceau débloqué au Dock, dans n\'importe quel niveau. Dans le menu Tab.' },
    lenses:    { name: 'Objectifs photo', fx: 'Zoom, grand angle, fish-eye.' },
    filters:   { name: 'Filtres photo',   fx: 'Noir et blanc, sépia, infrarouge…' },
    wireframe: { name: 'Wireframe',       fx: 'Le monde en fil de fer, à basculer.' },
    vortex:    { name: 'Vortex',          fx: 'La spirale violette au sol, à basculer.' },
  },
  // Effet d'un niveau : Jump module (+n sauts) ; le dernier niveau rend celui du prologue.
  tierFx: (id, n, last) => [
    id === 'jump' ? `+${n} saut${n > 1 ? 's' : ''}` : '',
    id === 'parabole' ? ['', 'Phénix, Vesper, Ys : la Matière noire', 'Poséidon, la Dormeuse : l\'Antimatière', 'Babylone et l\'Abîme'][n] : '',
    last && id !== 'parabole' ? 'le niveau du prologue' : ''].filter(Boolean).join(' · '),
  soon:      'recette à venir',
  soonNote:  'Recette à venir.',
  max:       lv => `${lv} · au maximum`,
  installed: 'installé',
  ready:     'prêt à installer',
  todo:      'à installer',
  doneNote:  'Installé. Rien de plus à monter.',
  level:     lv => `Niveau ${lv}`,
  setup:     'Installation',
  install:   'INSTALLER',
  data:      n => `${n} DATA`,
  help:      '[Entrée] installer · [E] fermer',
  done:      name => `${name} installé`,
  // Première rencontre : il remonte le Jump module I et donne quelques spores.
  hello:     'Te voilà ! La plongée t\'a coûté tes modules, hein ? Tiens, je te remonte des sauts, et voilà de quoi commencer.',
  lines: [
    'Qu\'est-ce que je te monte aujourd\'hui ?',
    'Apporte-moi des matériaux, je fais le reste.',
    'Une sonde bien équipée, c\'est une sonde qui revient.',
  ],
};

// ── CHARGEMENT — phrases sur la spirale pendant qu'un niveau charge (loadingScreen.js)
// PLACEHOLDER — tirées au hasard dans les deux listes, une toutes les quelques secondes.
export const LOADING = {
  lore: [
    'Softbody. Anybody.',
    'Helice protocol. The signal future.',
    'La nature a repris ses droits a une vitesse folle.',
    'Quelque part, helice est seule depuis des millénaires.',
    'Ils ont prévu de revenir.',
  ],
  tips: [
    'Tab : la sonde, l\'inventaire et le Walkman.',
    'Le mécano transforme les matériaux en modules.',
    'En course, Maj fait un looping.',
    'Au dock : une autre musique pour le niveau, parfois un autre paysage.',
  ],
};

// ── NOMS DES PNJ — ceux qui ne sont pas en dur dans leur niveau (assemblés avec ceux des niveaux)
export const NAMES = {
  creature: 'Créature', // PLACEHOLDER — une créature libérée, installée dans chaque niveau (mignon.js)
};
