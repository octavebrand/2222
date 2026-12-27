// Textes du plateau télé (levels/plateau.js), satellite de la planète : le studio où l'ancien peuple tournait
// ses émissions. On y lance les programmes du mode de tir en parlant au présentateur (PLATEAU.md).
// Assemblé par 2222/dialogues.js (les fichiers du jeu importent toujours depuis dialogues.js).
// PLACEHOLDER partout : premier jet du 24/12.

export const PLATEAU = {
  hostName: 'Présentateur',
  // Bulle au-dessus du présentateur, juste avant le départ d'une émission.
  announce: name => `Et maintenant… ${name.toUpperCase()} !`,

  // Le lobby des émissions : celui de la radio (minigames/islandShooter/lobby.js), avec ces textes à la place.
  lobby: {
    lobbyKicker: 'prime arena',
    lobbyTitle:  'Ce soir à l\'antenne',
    lobbyTicker: (mission, loot) => 'Bienvenue sur le plateau ! Restez avec nous, la suite après la pub.'
      + (loot ? ` Ce soir dans ${mission}, gagnez ${loot} !` : ''),
    freqLabel:   c => `chaîne ${c}`,
    locked:      'mire',
    lockedLine:  'Pas encore à la grille des programmes. Gagnez l\'émission d\'avant !',
    btnLaunch:   'lancer l\'émission',
    btnBack:     'plus tard',
    lobbyHelp:   '← → choisir · entrée lancer · échap retour',
  },
  // Une chaîne et une réplique du présentateur par programme (id de missions.js).
  programs: {
    8: { chan: '0', line: 'L\'échauffement ! Pas de public, pas de points, que du plaisir.' },
    2: { chan: '2', line: 'Ce soir, on vous aspire dans une cartouche. Neuf salles, un dragon. Ne regardez pas derrière vous !' },
    3: { chan: '3', line: 'Le sable bouge, chers téléspectateurs ! Nos totems sont d\'humeur sauteuse.' },
    4: { chan: '4', line: 'Le jeu préféré de nos droïdes ! Une soucoupe, un public, et vous au milieu.' },
    5: { chan: '5', line: 'Un voyage dans le temps offert par la production. Couvrez-vous, ça va souffler.' },
    6: { chan: '6', line: 'Cap au grand large ! Sous-marins, méduses géantes, et la reine qui vous attend.' },
  },

  // Visite guidée (cinematics/tour.js), après la plongée depuis le grill.
  visite: {
    host:     { name: 'Le présentateur',        line: 'L\'hôte de la Prime Arena. Parle-lui pour choisir une émission : chaque victoire ouvre la suivante.' },
    capsules: { name: 'La machine à capsules',  line: 'De la data contre une boule. Dedans, un objet de plus pour tes émissions.' },
    mecano:   { name: 'Le mécano',              line: 'Il a suivi le butin. Ce que tu gagnes aux émissions, il en fait des modules.' },
  },

  // Ce qui est écrit dans le décor.
  signs: {
    onAir:     'ON AIR',
    applause:  'APPLAUSE',
    prime:     'PRIME ARENA',
    capsules:  'CAPSULES',
    aloha:     'ALOHA',
    backdrop:  ['DÉCOR 04 · ÎLE', '↑ HAUT', 'NE PAS PLIER'],   // envers de la toile peinte
    palmBack:  ['↑ HAUT', 'FRAGILE', 'DÉCOR 04'],             // dos des palmiers en carton
    hutBack:   ['TIKI · DÉCOR 04', 'FAÇADE SEULE'],           // dos de la cabane
    live:      '● DIRECT',
    rehearsal: 'RÉPÉTITION',
    screens:   ['CAM 1', 'CAM 2', 'CAM 3', 'GRUE', 'PGM'],    // écrans de la régie et retours plateau
  },
};
