// Textes du niveau Océan (2e dans l'histoire) — tout ce que le joueur lit ou entend ici.
// Assemblé par 2222/dialogues.js (les fichiers du jeu importent toujours depuis
// dialogues.js : rien à toucher ailleurs quand on réécrit un texte).

// ── PNJ
export const DIALOGUES = {
  essaim: [ // makeSporeWisp — ocean
    'Atchoum, satané spore, et dire que je suis sorti sans mes antihistaminiques.',
    '...Tu sais que t\'en as respiré au moins douze depuis que t\'es là ?',
    'Les créatures du fond les cultivent. Enfin, elles essaient. C\'est compliqué avec ce climat allergène.',
  ],
};

// ── MONOLOGUES — voix off (triggerMonologue)
export const MONOLOGUES = {
  l4_arrival: 'Suite du processus de collecte. Sonar actif. Capteurs ok',
  // PLACEHOLDER — fin du prologue : perte du saut, de la vitesse et du planeur (powerLoss.js)
  prologue_loss: 'Anomalie au transfert. Modules de propulsion hors ligne. Saut, vitesse, planeur : perdus. Reprise du protocole en mode dégradé.',
};

// ── SONAR — nodes fixes (fixed), collectables (nodes), 9e node de fin de zone (completion)
export const SONAR = {
  fixed: [
    'Pression atmosphérique imprévue. Adaptation en cours.',
    'Les organismes bioluminescents émettent des patterns réguliers.',
    'Les spores se développent normalement. Bon signe pour la vie.',
    'Aucun référentiel architectural ici. Ce monde se construit autrement.',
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
  l4_sphere: '...',
};

// ── SPHÈRE ROUGE — course-poursuite (race.js)
export const SPHERE_ROUGE = ['Encore toi ? Suis moi si tu peux.'];
