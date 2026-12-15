// Textes du niveau Ville (7e et dernière dans l'histoire) et son restaurant — tout ce que le joueur lit ou entend ici.
// Assemblé par 2222/dialogues.js (les fichiers du jeu importent toujours depuis
// dialogues.js : rien à toucher ailleurs quand on réécrit un texte).

// ── PNJ
export const DIALOGUES = {
  // PLACEHOLDER — la créature libérée qui s'est installée ici (mignon.js), après la traque du Vicieux au planétarium.
  creature_city: [
    'Je me suis perdue dans les rues. C\'est pas grave, j\'ai tout mon temps maintenant.',
  ],
  l5_frere_droide_1: [
    'Si tu le vois tu pourras aller dire à mon frère que la navette va bientôt partir ?',
  ],

  l5_frere_droide_2: [
    'Mon frère croit encore qu\'on va décoller pour le nouveau monde, il est resté bloqué sur cette idée depuis des centaines de millers d\'année. C\'est fou. On nous a oublié, c\'est tout.',
  ],

  // — levelRestaurant —
  lr_barman: [
    'Bienvenue à Surimi Dream. Nous sommes complets.',
    'Désolé. Complets, capische ?',
  ],

  lr_chef: [
    'Nos surimis de synthèse sont toujours aussi délicieux.',
    'Le surimi traditionel par excellence. La technique est authentique — tra-di-tio-nelle',
  ],

  lr_serveur: [
    'Un cocktail ?',
    'Vous désirez un dessert ?',
  ],
};

// ── MONOLOGUES — voix off (triggerMonologue)
export const MONOLOGUES = {
  l5_arrival: 'Je ressens la présence d\'intelligences identiques à la mienne dans cette zone. Sentiment étrange',
  // ex-island, joué ici juste après l5_arrival
  l9_arrival: 'Que m\'arrive-t-il ? Je me sens... différente, de ce que je dois être.',
  lr_arrival: 'Bon appétit.',
};

// ── SONAR — nodes fixes (fixed), collectables (nodes), 9e node de fin de zone (completion)
export const SONAR = {
  fixed: [
    'Les structures sont vides. Quelqu\'un les a construites. Personne ne s\'en souvient.',
    'Les pétales continuent de tomber. Il n\'y a plus d\'arbres.',
    'Les entités sont bloquées dans leur désaccord. Elles continuent quand même.',
    'Aucune activité économique. Aucun flux de données entrant. Je transmets dans le vide.',
  ],
  nodes: [
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
  ],
  completion: 'La ville existait avant moi. Elle existera peut-être après.',
};

// ── VESTIGES
export const VESTIGES = {
  l5_monolith_2: 'PROCHAINE NAVETTE — À QUAI',
};

// ── SPHÈRE ROUGE
export const SPHERE_ROUGE = ['Si ça se trouve t\'en as déja trop dit. Ils vont revenir... On est foutus...'];

// ── DIVERS
export const MISC = {
  waiterShout: 'ON NE SAUTE PAAAAAS DANS LE RESTAURANT !!!!!',
};
