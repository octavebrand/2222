// Textes du niveau Océan (2e dans l'histoire) — tout ce que le joueur lit ou entend ici.
// Assemblé par 2222/dialogues.js (les fichiers du jeu importent toujours depuis
// dialogues.js : rien à toucher ailleurs quand on réécrit un texte).

// ── PNJ
export const DIALOGUES = {
  // PLACEHOLDER — la créature libérée qui s'est installée ici (mignon.js), après la traque du Vicieux au planétarium.
  creature_ocean: [
    'Blub. On respire sous l\'eau, nous, tu savais ? Moi non plus.',
    'Merci pour la cage. Enfin, pour l\'avoir ouverte.',
  ],
  essaim: [ // makeSporeWisp — ocean
    'Atchoum, satané spore, et dire que je suis sorti sans mes antihistaminiques.',
    '...Tu sais que t\'en as respiré au moins douze depuis que t\'es là ?',
    'Les créatures du fond les cultivent. Enfin, elles essaient. C\'est compliqué avec ce climat allergène.',
  ],
};

// ── LE RABATTEUR — droïde du public du plateau télé venu faire de la réclame (PLATEAU.md, chantier 5), près de l'arrivée (rabatteur.js)
// PLACEHOLDER — premier jet du 27/12.
export const RABATTEUR = {
  name:  'Droïde du public',
  call:  'Eh ! Toi !',                          // bulle au-dessus de lui tant qu'on ne lui a pas parlé
  sign:  ['PRIME ARENA', 'LE PLATEAU · EN ORBITE'], // sa pancarte
  // Une réplique par fois qu'on lui parle, dans l'ordre.
  lines: [
    'Eh ! Il faut que tu essaies les combats du plateau télé ! C\'est là-haut, en orbite : ouvre ta carte du voyage, tu ne peux pas rater la télé.',
    'Des donjons, des soucoupes, des mammouths… Et du butin pour ton mécano ! Le présentateur t\'attend, il adore les nouvelles têtes.',
    'Moi ? Je suis du public. J\'applaudis très fort. C\'est un métier.',
  ],
  // Une fois venu au plateau.
  after: [
    'Alors, la Prime Arena ? Je te l\'avais dit ! Reviens-y, il y a une nouvelle émission chaque fois que tu gagnes.',
    'Je t\'ai vu à l\'écran ! Enfin, je crois. Tu ressembles à beaucoup de monde, vu d\'ici.',
  ],
};

// ── VISITE GUIDÉE — un arrêt par lieu ou PNJ utile (cinematics/tour.js), après la plongée. PLACEHOLDER, 27/12.
export const VISITE = {
  mecano:    { name: 'Le mécano',             line: 'Il répare ce que la plongée t\'a cassé. Apporte-lui des matériaux, il te fabrique des modules.' },
  jardin:    { name: 'Le jardin des spores',  line: 'Ramasse les spores qui flottent, combine-les à la table : elles poussent en matériaux pour le mécano.' },
  stele:     { name: 'La stèle',              line: 'Celle-ci aussi a de la mémoire. Va voir ce que l\'océan était avant.' },
  directeur: { name: 'Le Directeur de course', line: 'Encore lui. Nouveau circuit, sous l\'eau cette fois.' },
  dock:      { name: 'Le dock',               line: 'Musique et paysage du coin, comme dans la forêt.' },
};

// ── MONOLOGUES — voix off (triggerMonologue)
export const MONOLOGUES = {
  l4_arrival: 'Suite du processus de collecte. Sonar actif. Capteurs ok',
  // PLACEHOLDER — plongée d'arrivée (cinematics/oceanDive.js) : une ligne par module éjecté,
  // puis la reprise. La cause de la panne reste non identifiée, voulu. Lignes courtes : chacune
  // doit s'écrire et s'effacer en ~3,5 s, le temps entre deux pannes.
  l4_perte_saut:    'Module de saut : hors ligne.',
  l4_perte_vitesse: 'Module de propulsion : hors ligne.',
  l4_perte_planeur: 'Module de vol plané : hors ligne.',
  l4_perte_fin:     'Reprise du protocole en mode dégradé.',
  // PLACEHOLDER — flash du passé au monolithe (cinematics/monolithOcean.js), comme celui de la forêt
  l4_archive_debut: 'Archive. Lecture forcée',
  l4_archive_fin:   '',
};

// ── SONAR — nodes fixes (fixed), collectables (nodes), 9e node de fin de zone (completion)
export const SONAR = {
  fixed: [
    'Espèce autoluminescente identifiée.',
    'Les organismes émettent des patterns réguliers.',
    'Les spores se développent normalement. Bon signe pour la vie.',
    'Pattern spirale antérieure ressentie.',
  ],
  nodes: [
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué. Je crois que je devrais étudier ces prélèvements. J\'ai comme le sentiment que ma mission pourrait être plus réelle que je ne le pensais. Dans le sens où je ne suis pas censé penser.',
  ],
  completion: 'Zone terminée, elle a beaucoup changé si je la compare aux prévisions qu\'on m\'a fournies.',
};

// ── VESTIGES
export const VESTIGES = {
  l4_monolith: 'ALERTE SECHERESSE — NIVEAU -6M', // PLACEHOLDER
};

// ── SPHÈRE ROUGE — course-poursuite (race.js)
export const SPHERE_ROUGE = ['Encore toi ? Suis moi si tu peux.'];

// ── JARDIN DES SPORES — récoltes (minigames/spores.js) et effets (gardenFx.js) ─
// PLACEHOLDER — à réécrire. Les effets jouent partout en exploration, jamais en mission.
export const GARDEN = {
  fx: {
    moon:      'Gravité lunaire',
    mini:      'Mini-sonde',
    giant:     'Sonde géante',
    fireflies: 'Lucioles',
    rainbow:   'Arc-en-ciel',
    petals:    'Pluie de pétales',
    spores2:   'Spores ×2',
    spores3:   'Spores ×3',
    spores5:   'Spores ×5',
    fog:       'Brume colorée',
  },
  fxDesc:  (name, dur) => `${name} · ${dur}`,
  matter:  list => list,
  accel:   pct => pct >= 1 ? 'fait mûrir les autres cultures' : `les autres cultures mûrissent de ${Math.round(pct * 100)} %`,
  accelDone: 'Les autres cultures grandissent d\'un coup.',
  // PLACEHOLDER — la quête du mécano (symbiose.js). call, growing, ripe : bulles du jardin ; table : la table guidée.
  quest: {
    call:    'Des spores ? Par ici !',
    growing: s => `Ça pousse · ${s} s`,
    ripe:    'C\'est mûr !',
    table: {
      first:  'Voilà tes spores. Prends l\'Éther.',
      second: 'Et la Mousse avec. Deux spores différentes, ou trois : chaque mélange donne autre chose.',
      plant:  'Le mélange est prêt. Plante-le.',
      grow:   'Ça pousse dans le jardin, et tu vois déjà ce que ça donnera. Va le récolter quand c\'est mûr.',
      next:   'J\'Y VAIS',
      help:   '[E] suite · [Échap] fermer',
    },
  },
  harvestHint: desc => desc ? `${desc} · [E] récolter` : '[E] récolter',
};
