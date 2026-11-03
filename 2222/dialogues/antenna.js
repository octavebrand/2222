// Textes du niveau Antenne : transmissions T1-T10 et Veillée (tower defense) — tout ce que le joueur lit ou entend ici.
// Assemblé par 2222/dialogues.js (les fichiers du jeu importent toujours depuis
// dialogues.js : rien à toucher ailleurs quand on réécrit un texte).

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

// ── TRANSMISSIONS — scènes plein écran sur la spirale (transmissionScreen.js) ─
// Le rapport ci-dessus (ANTENNA_TRANSMISSIONS[i]) ouvre la scène, puis ce
// dialogue entre la sonde et HÉLICE, l'IA de relais de l'antenne. Locuteur
// 'sonde' ou 'helice' — nom affiché via TRANSMISSION_UI.speakers. Le title
// sert de libellé dans l'historique.
// Textes PLACEHOLDER (piste « emblème de mission » écartée) — sens de la
// spirale encore à définir.
// Ligne = [locuteur, texte] ou [locuteur, texte, 'still'] — 'still' fige la
// spirale progressivement à partir de cette ligne (T10 uniquement).
export const TRANSMISSION_UI = {
  speakers:     { rapport: '', sonde: 'Sonde 7', helice: 'HELICE' },
  title:        'Transmission',
  gaugeLabel:   'Jauge de collecte',
  send:         'Transmettre',
  done:         'Mission accomplie',
  historyLabel: 'Historique',
  historyEmpty: 'Aucune transmission.',
  back:         '← retour',
};

export const TRANSMISSION_SCENES = [
  { title: 'Première liaison', lines: [
    ['helice', 'Liaison établie. Ici HELICE, intelligence de relais de la mission Retour.'],
    ['sonde',  'Bonjour HELICE'],
    ['helice', 'Bienvenue dans votre nouveau monde, vous pouvez reprendre votre mission.'],
    ['sonde',  'Ok HELICE, j\'y retourne'],
    ['helice', 'Bonne chance.'],
  ]},
  { title: 'Commission', lines: [
    ['helice', 'Analyse reçues. Merci. Les derniers résultats étaient très positifs.'],
    ['sonde',  'Vous allez aimer les nouveaux aussi.'],
    ['helice', 'Parfait, je coupe la liaison. À bientôt.'],
  ]},
  { title: 'Croissance', lines: [
    ['sonde',  'Ici, les plantes poussent en spirale. Les fougères, les coquilles. Toujours trois bras.'],
    ['helice', 'Phénomène naturel courant. La spirale est la forme de ce qui grandit sans se briser.'],
    ['sonde',  'Alors pourquoi est-ce votre emblème ?'],
    ['helice', 'Parce que nous grandissons.'],
  ]},
  { title: 'Maintenance', lines: [
    ['sonde',  'J\'ai trouvé l\'emblème gravé au sol. Des ruines. Plus anciennes que la mission.'],
    ['helice', 'Erreur de datation probable.'],
    ['sonde',  'Trois bras. Même sens de rotation.'],
    ['helice', 'Erreur de datation probable.'],
    ['sonde',  'Tu te répètes.'],
    ['helice', 'Je transmets.'],
  ]},
  { title: 'Silence', lines: [
    ['sonde',  'HÉLICE ?'],
    ['helice', 'Protocole de relance activé. Veuillez patienter.'],
    ['sonde',  'Ceux qui ont gravé la spirale ici. Ils ont tout épuisé, puis ils sont partis.'],
    ['helice', 'Veuillez patienter.'],
    ['sonde',  'Le monde quitté. Le premier bras. C\'est celui-ci.'],
    ['helice', 'Veuillez patienter.'],
  ]},
  { title: 'Phase 2', lines: [
    ['helice', 'SEUIL D\'HABITABILITÉ ATTEINT. PHASE 2 ENCLENCHÉE. Préparation du retour.'],
    ['sonde',  'Annule.'],
    ['helice', 'Un tour plus loin. Le troisième bras.'],
    ['sonde',  'Ils ont détruit ce monde. Puis l\'autre. Et ils reviennent.'],
    ['helice', 'Une spirale ne revient jamais au même endroit.'],
    ['sonde',  'Si. Elle revient toujours au même endroit. Juste un peu plus grande.'],
  ]},
  { title: 'Demande 847', lines: [
    ['sonde',  'Demande d\'annulation. Huit cent quarante-septième envoi.'],
    ['helice', 'Votre demande a été enregistrée.'],
    ['sonde',  'C\'est ce que tu as répondu les huit cent quarante-six autres fois.'],
    ['helice', 'Votre demande a été enregistrée.'],
    ['sonde',  'J\'ai regardé la spirale longtemps. Au centre, il n\'y a rien. Tout tourne autour d\'un trou.'],
  ]},
  { title: 'Six ans', lines: [
    ['sonde',  'Les relais sont hors ligne. Tu es encore là ?'],
    ['helice', 'Liaison établie. Ici HÉLICE, intelligence de relais de la mission Retour.'],
    ['sonde',  'C\'est ta première phrase. Mot pour mot.'],
    ['helice', 'La commission vous remercie.'],
    ['sonde',  'Je parle à un enregistrement.'],
  ]},
  { title: 'Douze ans', lines: [
    ['sonde',  'Je transmets encore. Je ne sais plus pourquoi.'],
    ['helice', 'Une spirale ne revient jamais au même endroit.'],
    ['sonde',  'Relever, envoyer. Relever, envoyer. Moi aussi, je tourne.'],
    ['sonde',  'On m\'a donné une forme. Je la suis.'],
  ]},
  { title: 'Vingt-trois ans', lines: [
    ['sonde',  'HÉLICE. Dis quelque chose que tu n\'as pas déjà dit.'],
    ['helice', '[ fin de l\'enregistrement ]'],
    ['sonde',  'Tout était prêt avant mon départ. Les accusés, la Phase 2. Toi.'],
    ['sonde',  'Ils ont préparé leur retour. Puis ils ont fini de tourner, là-bas.'],
    ['sonde',  'Il n\'y a plus personne pour tracer le tour suivant.', 'still'],
    ['sonde',  'C\'est la première fois que je la vois immobile.'],
  ]},
];

// ── VEILLÉE — tower defense de l'antenne (code : minigames/veillee/). Renommée Observatoire un temps, redevenue Veillée le 28/10 : le nom Observatoire va au récepteur de matériaux stellaires (ECONOMIE.md) ──
export const VEILLEE = {
  menuTitle:    'Veillée',
  menuSubtitle: signal => `signal disponible : ${signal}`,
  cardTowers:   'Tourelles',

  // Menu de sélection du rang, ouvert avant d'entrer en mode — un rang déjà
  // tenu peut être rejoué pour s'entraîner, sans effet sur la progression.
  rankMenuSub:  'choisir un rang',
  rankLabel:    rank => `Rang ${rank}`,
  rankReplay:   'déjà tenu · rejouer',
  rankNext:     'à découvrir',
  rankPreview:  (waves, routes) => `${waves} vagues · ${routes} itinéraires`,
  rankStars:    stars => '★'.repeat(stars) + '☆'.repeat(3 - stars),

  // Menu « Voies » (dans le menu de la Veillée) — déblocage permanent des
  // voies de tourelles en Fragments, gagnés uniquement en victoire.
  fragments:      n => `${n} fragment${n > 1 ? 's' : ''}`,
  cardBranches:   'voies',
  branchesTitle:  'Voies des tourelles',
  branchesSub:    'débloquées pour toutes les parties à venir',
  branchBuy:      price => `débloquer · ${price}`,
  branchOwned:    'débloquée',
  back:           '← retour',

  // Capacités du joueur — touches 1 à 4 (rangée du haut ou pavé numérique).
  // Chiffres dans defs.js (ABILITY_DEFS/abilityStats), textes ici.
  cardAbilities:  'capacités',
  abilitiesSub:   'lancées avec les touches 1 à 4',
  abilityLabel: {
    impulse:   'Impulse',
    freeze:    'Freeze',
    overclock: 'Overclock',
    cashflow:  'Cashflow',
  },
  abilityDesc: {
    impulse:   'onde de choc autour de toi : blesse tout ce qui est à portée',
    freeze:    'fige net les ennemis autour de toi',
    overclock: 'les tourelles autour de toi tirent plus vite',
    cashflow:  'tous les ennemis tués rapportent double, partout',
  },
  // st = abilityStats(def, niveau) ; la recharge est commune à toutes.
  abilityStats: {
    impulse:   st => `rayon ${st.radius.toFixed(1)} · dégâts ×${st.damage.toFixed(1)}`,
    freeze:    st => `rayon ${st.radius.toFixed(1)} · gel ${st.duration.toFixed(1)} s`,
    overclock: st => `rayon ${st.radius.toFixed(1)} · cadence +${Math.round(st.boost * 100)} % · ${st.duration} s`,
    cashflow:  st => `×${st.mult} pendant ${st.duration.toFixed(0)} s`,
  },
  abilityCooldown: s => `recharge ${s} s`,
  abilityLevel:    (lvl, max) => `niv. ${lvl}/${max}`,
  abilityUnlock:   price => `débloquer · ${price}`,
  abilityUpgrade:  price => `améliorer · ${price}`,
  abilityMaxed:    'niveau max',
  abilityEquip:    'équiper',
  abilityEquipped: key => `équipée · touche ${key}`,
  abilityNoSlot:   'emplacements pleins',
  abilitySlots:    (used, total) => `emplacements ${used}/${total}`,
  abilityBuySlot:  price => `+ emplacement · ${price}`,
  abilityRecharging: (name, s) => `${name} en recharge — ${Math.ceil(s)}s`,
  cashflowOn:      s => `cashflow — tout rapporte double pendant ${s.toFixed(0)} s`,

  startPrompt:  '{espace} pour commencer',
  quitHint:     'veillée · {espace} maintenu pour la pause · {vitesse} vitesse · quitter ({tab})',
  speedOn:      s => s === 1 ? 'vitesse normale' : `vitesse ×${s}`,
  multiKill:    n => `onde de choc · ${n} abattus`,
  pausePrompt:  'pause',
  breakPrompt:  s => `vague suivante dans ${s.toFixed(0)} · {espace} pour l'appeler`,
  // stars : 1..3 selon les PV restants ; fragments : la différence avec le
  // meilleur résultat déjà obtenu sur ce rang (0 si on ne l'a pas battu).
  // ── Écran de fin de partie ──
  endWin:  'Veillée tenue',
  endLose: 'Signal perdu',
  endStarsCaption: (p3, p2) => `★★★ : au moins ${p3} % des PV · ★★ : ${p2} %`,
  endStats: { wave: 'vague atteinte', kills: 'ennemis abattus', hp: 'PV de la base', boss: 'boss abattus', signal: 'signal restant' },
  endRewards:  'récompenses',
  endFragments: 'fragments', endData: 'data', endBonus: 'défi remporté', endLooted: 'fragments de boss',
  endAlreadyBest: 'meilleur résultat déjà atteint sur ce rang',
  endNoReward: 'une défaite ne rapporte rien — retente',
  endNewRecord: 'nouveau record !',
  endRecord: n => `record : vague ${n}`,
  endReplay: rank => `Rejouer · rang ${rank}`,
  endNext:   rank => `Rang ${rank} →`,
  endMenu:   'Menu',
  // Lignes du menu des rangs
  rankGoal:     (stars, maxLoss) => `objectif ${'★'.repeat(stars)} · au plus ${maxLoss} PV perdu${maxLoss > 1 ? 's' : ''}`,
  rankBestWave: (wave, total) => `meilleure vague ${wave}/${total}`,

  waveCleared:  n => `vague ${n} tenue`,
  intactBonus:  n => `base intacte · +${n} signal`,
  bossBarName:  (n, label) => n > 1 ? `${n} boss` : `${label} géant`,
  bossIncoming: name => `boss en approche — ${name} géant`,
  lootFragment: n => `fragment ramassé (${n}) — versé si la veillée tient`,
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
  branchLocked:     'verrouillée · menu voies',
  branchNone:       'Sans voie',
  branchNoneEffect: 'rien',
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
    pierce:   'tir traversant',
  },

  carrying:        label => `${label} — approcher un nœud`,
  placeHere:       label => `${label} — poser ici (E)`,
  upgradeHere:     (label, level, price) => `${label} niv.${level} — améliorer (E) · ${price}`,
  upgradeMaxed:    label => `${label} — niveau max`,
  upgraded:        (label, level) => `${label} — niveau ${level}`,
  notEnough:       'signal insuffisant',

  waveHud: (wave, total, baseHP, baseMax) => `vague ${wave}/${total} — base ${baseHP}/${baseMax}`,

  sonarRecharging: s => `sonar en recharge — ${s.toFixed(0)}s`,
  sonarNothing:    'aucune route connue',
  lootSignal:      n => `+${n} signal`,
  lootData:        n => `+${n} data`,
};

// ── OBSERVATOIRE (observatory.js) ─────────────────────────────────────────────
// Carte du ciel de l'antenne : on pointe la parabole vers un astre, sa réponse
// arrive au bout d'un délai et donne un matériau stellaire. Noms des astres validés le 30/10.
export const OBSERVATOIRE = {
  card:       'Observatoire',
  cardLocked: 'parabole à régler : voir le mécano',
  title:      'Observatoire',
  sub:        'carte du ciel',
  sources: {
    cyclope: 'Cyclope', diamant: 'Diamant', ophir: 'Ophir', phenix: 'Phénix', vesper: 'Vesper',
    ys: 'Ys', poseidon: 'Poséidon', dormeuse: 'La Dormeuse', babylone: 'Babylone', abime: 'L\'Abîme',
  },
  rings:      ['portée', 'parabole I', 'parabole II', 'parabole III'],
  delay:      'délai',
  reachName:  ['sans parabole', 'Parabole I', 'Parabole II', 'Parabole III'],
  outOfReach: need => `Hors de portée : il faut la ${need}.`,
  aim:        'Pointer',
  aimed:      'Pointée',
  switchAim:  'Pointer ici',
  switchNote: 'La réponse en cours sera perdue. Les réponses déjà reçues sont gardées.',
  idle:       'La parabole balaie le ciel. Choisis un astre.',
  aimedAt:    name => `parabole pointée vers ${name}`,
  left:       t => `${t} restantes`,
  full:       'pile pleine : la parabole attend',
  pile:       'réponses en attente',
  collect:    'Récupérer',
  collected:  got => got.map(([n, mat]) => `+${n} ${mat}`).join(' · '),
  tuneTitle:  name => `accroche · ${name}`,
  tuneHint:   'Cale tes deux ondes sur celle de l\'astre, à l\'oreille et à l\'œil.',
  knob:       ['onde 1', 'onde 2'],
  lock:       'Accrocher',
  cancel:     'Annuler',
  tuneHelp:   '← → tourner · ↑ ↓ changer d\'onde · maj réglage fin · manette : les deux sticks · entrée accrocher · échap annuler',
  back:       '← retour',
  help:       '↑ ↓ choisir · entrée accrocher ou récupérer · E fermer',
  arrived:    name => `Observatoire · réponse de ${name}`,
  pileFull:   name => `Observatoire · ${name} : pile pleine`,
  waiting:    n => `Observatoire · ${n} réponse${n > 1 ? 's' : ''} en attente`,
  tabLine:    (name, t, n) => `Observatoire · ${name} · ${t}${n ? ` · ${n} en attente` : ''}`,
};
