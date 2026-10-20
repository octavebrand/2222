// Les cinq missions du mode de tir (une fréquence chacune dans le lobby) : leurs
// ennemis au sol, leurs vagues, leur boss. Données seulement ; textes dans
// dialogues.js (ISLAND_SHOOTER.missions).
//
// Ennemi au sol : col (lumière du rôle : magenta assaut, cyan distance/soutien,
// orange lourd), n (en jeu au plus), looks (silhouettes, units.js), paint (teinte
// des droïdes), hull, value, speed, scale, range (distance gardée), fire
// (intervalle entre deux tirs), bolt (vitesse du tir), burst (tirs par rafale),
// mark (cercle au sol), drop (lâche un ravitaillement), split (abattu, il laisse
// place à ces types), alt (altitude des volants), ability :
//   zigzag — approche en zigzag            orbit (défaut) — tourne autour du joueur
//   charge — fonce droit sur le joueur      fly — vole à alt au-dessus du sol, tourne et tire
//   hop    — avance par bonds ; son « tir » est un grand saut qui envoie une onde au sol, à sauter
//            (les mous ; plus utilisés depuis que Les totems n'ont que des totems)
//   burrow — planté ; s'enfonce dans le sable (intouchable) et resurgit ailleurs
//   glitch — se téléporte par petits sauts, intouchable pendant le saut
//   mortar — obus en cloche : il tombe du ciel sur le cercle
//   shield — protège les alliés proches (les missiles ricochent) tant qu'il vit
//   pack   — (loups) tournent autour du joueur ; un seul de la meute à la fois bondit sur lui ;
//            dernier d'une meute d'au moins 3, il s'enfuit vers la crête
//   stalk  — (smilodon) contourne pour se placer dans le dos du joueur, gronde, puis bondit
//   roll   — (glyptodonte) se roule en boule (intouchable) et dévale vers le joueur ; on le saute
//   ram    — (rhinocéros) couloir marqué au sol, puis charge droit ; sonné (×2) contre un rocher
//   stomp  — (ours) se cabre et retombe : onde au sol (ring : rayon max), à sauter
// tele : durée du télégraphe avant l'attaque (0,5 s par défaut).
//
// Une escouade : [[type, n], …]. Type 'air:<formation>' = n formations de drones
// (air.js : line, vee, ring, snake, cross, darts) ; 'sub' / 'medusa' = en mer (sea.js).
// delivery : comment arrivent les escouades au sol — 'boat' (bateau si le rivage est
// proche, sinon jungle), 'jungle' (sur les flancs du regard), 'sand' (surgissent du sable),
// 'gate' (par les portes du mur de l'arène), 'ridge' (de l'horizon, sur la crête du glacier).
// level : la mission se joue hors de l'île — 'arena' (levels/arena.js, on y est emmené par la
// soucoupe, abduction.js) ou 'glacier' (levels/glacier.js, par le voyage dans le temps, timeTravel.js).
// floors : sol (arène) ou météo (glacier : 'calme' | 'blizzard') de chaque vague, boss compris.
// airLook : 'bird' — les formations sont des tératornis au lieu des drones (air.js).
// aliveMax : ennemis au sol en même temps au plus (16 par défaut). offerings : vagues
// franchies après lesquelles une offrande d'objets apparaît (items.js). squadGap : écart
// entre les escouades d'une vague (6 s par défaut). droneShooters : part de tireurs dans
// les formations de drones (0,35 par défaut).
const MAGENTA = 0xFF00AA, CYAN = 0x00FFDD, ORANGE = 0xFF6A00;
const RED = 0xD8352B, YELLOW = 0xF0BE2C, BLUE = 0x2F68DC;
const NEVER = [999, 999];

export const MISSIONS = {
  // Marée haute : les mercenaires débarquent, l'hélico arrive à la fin.
  1: {
    delivery: 'boat', boss: 'heli',
    kinds: {
      grunt:  { col: MAGENTA, n: 24, looks: ['human'], hull: 1, value: 10, speed: 4.2, scale: 1,   range: [6, 11],  fire: [2.6, 3.8], bolt: 17, burst: 1, ability: 'zigzag' },
      gunner: { col: CYAN,    n: 10, looks: ['human'], hull: 2, value: 25, speed: 3.0, scale: 1,   range: [16, 24], fire: [3.0, 4.2], bolt: 21, burst: 1, mark: true },
      heavy:  { col: ORANGE,  n: 6,  looks: ['human'], hull: 4, value: 60, speed: 2.0, scale: 1.3, range: [8, 13],  fire: [4.0, 5.0], bolt: 15, burst: 3, drop: true },
    },
    waves: [
      [[['grunt', 3]]],
      [[['grunt', 4]], [['grunt', 3]]],
      [[['grunt', 4], ['gunner', 1]], [['grunt', 3]]],
      [[['grunt', 5]], [['gunner', 2], ['grunt', 2]]],
      [[['heavy', 1], ['grunt', 3]], [['grunt', 4], ['gunner', 1]]],
      [[['grunt', 6]], [['gunner', 2], ['grunt', 3]], [['heavy', 1], ['grunt', 2]]],
      [[['heavy', 2], ['grunt', 3]], [['gunner', 3], ['grunt', 4]]],
      [[['grunt', 6], ['gunner', 2]], [['heavy', 2], ['grunt', 4]], [['gunner', 2], ['grunt', 4]]],
    ],
  },

  // Les totems : que des totems (les mous juraient avec, retour du 16/10). Ils surgissent
  // du sable ; le marcheur abattu se sépare en une tête volante et un corps qui fonce.
  2: {
    // Plus dense depuis le 17/10 (gagnée du premier coup sans objet) ; offrandes après les vagues 2, 4 et 6.
    delivery: 'sand', boss: 'totem', aliveMax: 20, offerings: [2, 4, 6],
    kinds: {
      walker:   { col: MAGENTA, n: 14, looks: ['tiki'],     hull: 2, value: 20, speed: 3.0, scale: 1,    range: [7, 12],  fire: [2.6, 3.6], bolt: 17, burst: 1, ability: 'zigzag', split: ['head', 'headless'] },
      head:     { col: MAGENTA, n: 26, looks: ['tikiHead'], hull: 1, value: 15, speed: 5.0, scale: 1,    range: [8, 14],  fire: [2.2, 3.2], bolt: 18, burst: 1, ability: 'fly', alt: [5, 9] },
      headless: { col: MAGENTA, n: 14, looks: ['tikiBody'], hull: 1, value: 10, speed: 5.5, scale: 1,    range: [0, 1],   fire: NEVER,      ability: 'charge' },
      tiki:     { col: CYAN,    n: 10, looks: ['tiki'],     hull: 2, value: 25, speed: 0,   scale: 1,    range: [12, 22], fire: [2.4, 3.2], bolt: 20, burst: 2, mark: true, ability: 'burrow' },
      bigtiki:  { col: ORANGE,  n: 4,  looks: ['tiki'],     hull: 4, value: 60, speed: 0,   scale: 1.45, range: [10, 18], fire: [3.2, 4.2], bolt: 16, burst: 3, mark: true, ability: 'burrow', drop: true },
    },
    waves: [
      [[['walker', 3]], [['head', 2]]],
      [[['walker', 3]], [['tiki', 1], ['head', 3]]],
      [[['tiki', 2], ['walker', 2]], [['walker', 3], ['head', 2]]],
      [[['head', 5]], [['walker', 3], ['tiki', 1]], [['head', 3]]],
      [[['bigtiki', 1], ['walker', 3]], [['head', 4], ['tiki', 2]]],
      [[['walker', 5]], [['tiki', 2], ['head', 4]], [['bigtiki', 1], ['walker', 2]]],
      [[['bigtiki', 1], ['tiki', 2], ['head', 2]], [['head', 6]], [['walker', 4], ['tiki', 1]]],
      [[['walker', 5], ['tiki', 2]], [['bigtiki', 2], ['head', 4]], [['tiki', 2], ['head', 5]], [['walker', 4]]],
    ],
  },

  // Le grand show : enlevé par une soucoupe depuis la radio, on se bat dans l'arène
  // (levels/arena.js) devant un public de droïdes. Droïdes au sol (la peinture dit
  // l'arme), drones du runner en renfort aérien ; ils entrent par les portes du mur.
  3: {
    // Durcie le 17/10 (« beaucoup trop facile ») : droïdes plus solides et plus vifs, vagues
    // plus fournies, escouades toutes les 4 s, plus de tireurs parmi les drones.
    level: 'arena', delivery: 'gate', boss: 'saucer', aliveMax: 24, offerings: [2, 4, 6], squadGap: 4, droneShooters: 0.55,
    // Sol de chaque vague (levels/arena.js) ; la vague du boss revient au sol normal.
    floors: ['normal', 'manege', 'plateaux', 'extinction', 'manege', 'plateaux', 'extinction', 'plateaux', 'normal'],
    kinds: {
      droidR: { col: MAGENTA, paint: RED,    n: 16, looks: ['droid'], hull: 4, value: 30, speed: 3.2, scale: 1.1, range: [7, 13],  fire: [2.0, 2.8], bolt: 20, burst: 3 },
      droidY: { col: ORANGE,  paint: YELLOW, n: 8,  looks: ['droid'], hull: 4, value: 35, speed: 2.4, scale: 1.1, range: [16, 26], fire: [2.8, 3.6], bolt: 18, burst: 2, mark: true, ability: 'mortar' },
      droidB: { col: CYAN,    paint: BLUE,   n: 6,  looks: ['droid'], hull: 6, value: 50, speed: 2.2, scale: 1.2, range: [10, 16], fire: [3.2, 4.2], bolt: 18, burst: 2, ability: 'shield', drop: true },
    },
    waves: [
      [[['droidR', 3]], [['air:line', 1]], [['droidR', 2]]],
      [[['droidR', 3]], [['air:vee', 1], ['droidY', 1]], [['droidR', 3]]],
      [[['droidR', 3], ['droidY', 1]], [['air:snake', 1]], [['droidR', 3], ['droidY', 1]]],
      [[['droidB', 1], ['droidR', 3]], [['air:ring', 1], ['droidY', 1]], [['air:darts', 1], ['droidR', 3]]],
      [[['droidR', 4], ['droidY', 1]], [['air:vee', 1], ['droidB', 1], ['droidR', 2]], [['air:darts', 1], ['droidY', 2]], [['droidR', 3]]],
      [[['air:cross', 1], ['droidR', 2]], [['droidY', 2], ['droidB', 1], ['droidR', 3]], [['air:snake', 1], ['droidR', 3]], [['air:darts', 1]]],
      [[['air:ring', 1], ['air:darts', 1]], [['droidB', 1], ['droidR', 4]], [['droidY', 2], ['droidR', 3]], [['droidB', 1], ['air:vee', 1]]],
      [[['air:cross', 1], ['droidY', 2], ['droidR', 2]], [['air:vee', 1], ['air:darts', 1], ['droidR', 3]], [['droidB', 2], ['droidR', 4], ['droidY', 1]], [['droidR', 4], ['air:darts', 1]]],
    ],
  },

  // L'ère glaciaire : voyage dans le temps vers une montagne enneigée (levels/glacier.js).
  // Les bêtes arrivent de l'horizon ; neige profonde hors des sentiers, lac gelé qui se fend,
  // blizzard à certaines vagues. Tératornis en l'air (gyres qui piquent, V qui tirent).
  4: {
    level: 'glacier', delivery: 'ridge', boss: 'mammoth', aliveMax: 18, offerings: [2, 4, 6], airLook: 'bird', droneShooters: 0.3,
    floors: ['calme', 'calme', 'blizzard', 'calme', 'blizzard', 'calme', 'blizzard', 'blizzard', 'calme'],
    kinds: {
      wolf:      { col: MAGENTA, n: 18, looks: ['wolf'],      hull: 1, value: 15, speed: 5.5, scale: 1,    range: [8, 11],  fire: [1.6, 2.6], ability: 'pack' },
      smilodon:  { col: MAGENTA, n: 6,  looks: ['smilodon'],  hull: 3, value: 45, speed: 6.5, scale: 1.1,  range: [9, 13],  fire: [2.0, 3.0], tele: 0.8, ability: 'stalk' },
      megaceros: { col: CYAN,    n: 8,  looks: ['megaceros'], hull: 3, value: 35, speed: 2.6, scale: 1.2,  range: [18, 28], fire: [3.0, 4.0], bolt: 18, burst: 2, mark: true, ability: 'mortar' },
      glypto:    { col: CYAN,    n: 6,  looks: ['glypto'],    hull: 3, value: 35, speed: 2.2, scale: 1.1,  range: [10, 16], fire: NEVER, ability: 'roll' },
      rhino:     { col: ORANGE,  n: 5,  looks: ['rhino'],     hull: 6, value: 60, speed: 2.4, scale: 1.25, range: [14, 22], fire: [3.5, 4.8], tele: 1.1, ability: 'ram' },
      bear:      { col: ORANGE,  n: 4,  looks: ['bear'],      hull: 8, value: 70, speed: 2.8, scale: 1.4,  range: [5, 9],   fire: [3.2, 4.2], tele: 0.7, ring: 13, ability: 'stomp', drop: true },
    },
    waves: [
      [[['wolf', 4]], [['wolf', 3]]],
      [[['wolf', 4]], [['megaceros', 1], ['wolf', 2]], [['air:vee', 1]]],
      [[['wolf', 4]], [['smilodon', 1], ['wolf', 3]], [['megaceros', 2]]],
      [[['glypto', 2], ['wolf', 3]], [['air:gyre', 1]], [['rhino', 1], ['megaceros', 1]]],
      [[['smilodon', 2], ['wolf', 3]], [['rhino', 1], ['glypto', 2]], [['air:vee', 1], ['wolf', 4]]],
      [[['bear', 1], ['wolf', 3]], [['megaceros', 2], ['glypto', 1]], [['air:gyre', 1], ['smilodon', 1]]],
      [[['rhino', 1], ['wolf', 4]], [['bear', 1], ['megaceros', 2]], [['smilodon', 2], ['air:vee', 1]], [['glypto', 2]]],
      [[['wolf', 5], ['megaceros', 2]], [['bear', 1], ['rhino', 1], ['wolf', 3]], [['air:gyre', 1], ['smilodon', 2]], [['glypto', 2], ['wolf', 4]]],
    ],
  },

  // Le grand large : sous-marins et méduses géantes tirent depuis l'eau, les filaires débarquent et glitchent.
  // 5e depuis le 17/10 (L'ère glaciaire a pris sa place).
  5: {
    delivery: 'boat', boss: 'queen',
    kinds: {
      wire:  { col: CYAN,   n: 16, looks: ['wire'], hull: 2, value: 25, speed: 3.2, scale: 1,    range: [9, 16], fire: [2.8, 3.8], bolt: 20, burst: 1, ability: 'glitch' },
      wireH: { col: ORANGE, n: 4,  looks: ['wire'], hull: 4, value: 60, speed: 2.2, scale: 1.35, range: [8, 14], fire: [3.6, 4.6], bolt: 16, burst: 3, ability: 'glitch', drop: true },
    },
    waves: [
      [[['wire', 3]]],
      [[['medusa', 1]], [['wire', 3]]],
      [[['sub', 1]], [['wire', 3], ['medusa', 1]]],
      [[['wire', 4]], [['sub', 1], ['medusa', 1]]],
      [[['wireH', 1], ['wire', 2]], [['sub', 2]]],
      [[['medusa', 2]], [['wire', 4]], [['wireH', 1], ['sub', 1]]],
      [[['sub', 2], ['medusa', 1]], [['wire', 3], ['wireH', 1]]],
      [[['wire', 4], ['sub', 1]], [['medusa', 2], ['wireH', 1]], [['sub', 2], ['wire', 3]]],
    ],
  },
};

export const MISSION_IDS = Object.keys(MISSIONS).map(Number);
