// Les six missions du mode de tir (une fréquence chacune dans le lobby) : leurs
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
//   glitch — se téléporte par petits sauts, intouchable pendant le saut ; avec ring, il réapparaît dans une
//            onde à sauter (ring : sa portée)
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
// soucoupe, abduction.js), 'glacier' (levels/glacier.js, par le voyage dans le temps, timeTravel.js)
// ou 'dungeon' (levels/dungeon.js, vu de haut, aspiré dans la cartouche, cartridge.js).
// tide : { from, every } — des rouleaux montent de la mer à partir de la vague from (indice), un toutes
// les every s, à sauter (tide.js).
// floors : sol (arène) ou météo (glacier : 'calme' | 'blizzard') de chaque vague, boss compris.
// airLook : 'bird' — les formations sont des tératornis au lieu des drones (air.js).
// aliveMax : ennemis au sol en même temps au plus (16 par défaut). squadGap : écart
// entre les escouades d'une vague (6 s par défaut) ; une offrande d'objets suit chaque vague (items.js,
// plus de liste `offerings` depuis le 22/10). droneShooters : part de tireurs dans
// les formations de drones (0,35 par défaut).
const MAGENTA = 0xFF00AA, CYAN = 0x00FFDD, ORANGE = 0xFF6A00;
const RED = 0xD8352B, YELLOW = 0xF0BE2C, BLUE = 0x2F68DC;
const NEVER = [999, 999];

export const MISSIONS = {
  // Marée haute : les mercenaires débarquent, l'hélico arrive à la fin. Des rouleaux montent de la mer à partir
  // de la 3e vague (tide.js), boss compris ; l'hélico largue des barils (bosses.js).
  1: {
    delivery: 'boat', boss: 'heli', tide: { from: 2, every: [11, 16] },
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

  // Le donjon (24/10, inséré en 2e : les missions suivantes ont pris +1, cf setIslandShooterSave) :
  // vu de haut, salle par salle — une vague par salle, le dragon dans la dernière. Monstres en
  // voxels, entrent par les portes de la salle. Ni volants ni ondes (illisibles vus de haut).
  2: {
    level: 'dungeon', delivery: 'gate', boss: 'dragon', aliveMax: 18, squadGap: 5,
    kinds: {
      slime:    { col: MAGENTA, n: 22, looks: ['slime'],    hull: 2, value: 20, speed: 3.4, scale: 1.4,  range: [0, 1],   fire: NEVER,      ability: 'zigzag', split: ['slimeS', 'slimeS'] },
      slimeS:   { col: MAGENTA, n: 30, looks: ['slime'],    hull: 1, value: 8,  speed: 4.6, scale: 0.85, range: [0, 1],   fire: NEVER,      ability: 'zigzag' },
      skeleton: { col: MAGENTA, n: 12, looks: ['skeleton'], hull: 3, value: 35, speed: 3.0, scale: 1.3,  range: [10, 18], fire: [3.2, 4.4], tele: 0.9, ability: 'ram' },
      mage:     { col: CYAN,    n: 10, looks: ['mage'],     hull: 2, value: 30, speed: 2.6, scale: 1.3,  range: [12, 20], fire: [2.4, 3.4], bolt: 16, burst: 2, ability: 'glitch' },
      mushroom: { col: CYAN,    n: 8,  looks: ['mushroom'], hull: 3, value: 35, speed: 1.4, scale: 1.4,  range: [12, 24], fire: [3.0, 4.0], bolt: 16, burst: 2, mark: true, ability: 'mortar' },
      armor:    { col: ORANGE,  n: 6,  looks: ['armor'],    hull: 6, value: 60, speed: 2.0, scale: 1.35, range: [8, 14],  fire: [3.4, 4.4], bolt: 15, burst: 3, ability: 'shield', drop: true },
    },
    waves: [
      [[['slime', 3]], [['slime', 2]]],
      [[['slime', 3]], [['skeleton', 1], ['slime', 2]]],
      [[['mage', 1], ['slime', 3]], [['skeleton', 2]]],
      [[['mushroom', 2], ['slime', 2]], [['mage', 2], ['skeleton', 1]]],
      [[['armor', 1], ['skeleton', 2]], [['slime', 4], ['mage', 1]]],
      [[['mushroom', 2], ['mage', 2]], [['armor', 1], ['slime', 4]], [['skeleton', 2]]],
      [[['armor', 1], ['mage', 2], ['slime', 3]], [['skeleton', 3], ['mushroom', 1]]],
      [[['slime', 5], ['mage', 2]], [['armor', 2], ['skeleton', 2]], [['mushroom', 2], ['mage', 2], ['slime', 3]]],
    ],
  },

  // Les totems : que des totems (les mous juraient avec, retour du 16/10). Ils surgissent
  // du sable ; le marcheur abattu se sépare en une tête volante et un corps qui fonce.
  3: {
    // Plus dense depuis le 17/10 (gagnée du premier coup sans objet) ; offrandes après les vagues 2, 4 et 6.
    delivery: 'sand', boss: 'totem', aliveMax: 20,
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
  // l'arme) ; ils entrent par les portes du mur.
  4: {
    // Durcie le 17/10 (« beaucoup trop facile ») : droïdes plus solides et plus vifs, vagues
    // plus fournies, escouades toutes les 4 s, plus de tireurs parmi les drones.
    level: 'arena', delivery: 'gate', boss: 'saucer', aliveMax: 24, squadGap: 4,
    // Sol de chaque vague (levels/arena.js) ; la vague du boss revient au sol normal. Les plateaux
    // (hexagones mobiles) sont retirés depuis le passage en vue de haut (25/10) ; la spirale (tourbillon)
    // les remplace, en vue de haut seulement.
    floors: ['normal', 'spirale', 'manege', 'extinction', 'spirale', 'manege', 'extinction', 'manege', 'normal'],
    kinds: {
      droidR: { col: MAGENTA, paint: RED,    n: 16, looks: ['droid'], hull: 4, value: 30, speed: 3.2, scale: 1.1, range: [7, 13],  fire: [2.0, 2.8], bolt: 20, burst: 3 },
      droidY: { col: ORANGE,  paint: YELLOW, n: 8,  looks: ['droid'], hull: 4, value: 35, speed: 2.4, scale: 1.1, range: [16, 26], fire: [2.8, 3.6], bolt: 18, burst: 2, mark: true, ability: 'mortar' },
      droidB: { col: CYAN,    paint: BLUE,   n: 6,  looks: ['droid'], hull: 6, value: 50, speed: 2.2, scale: 1.2, range: [10, 16], fire: [3.2, 4.2], bolt: 18, burst: 2, ability: 'shield', drop: true },
    },
    // Drones retirés le 25/10 « pour l'instant » (vue de haut) : leurs escouades sont devenues des droïdes.
    waves: [
      [[['droidR', 3]], [['droidR', 2]], [['droidR', 2]]],
      [[['droidR', 3]], [['droidR', 2], ['droidY', 1]], [['droidR', 3]]],
      [[['droidR', 3], ['droidY', 1]], [['droidR', 2]], [['droidR', 3], ['droidY', 1]]],
      [[['droidB', 1], ['droidR', 3]], [['droidR', 2], ['droidY', 1]], [['droidY', 1], ['droidR', 3]]],
      [[['droidR', 4], ['droidY', 1]], [['droidR', 4], ['droidB', 1]], [['droidY', 3]], [['droidR', 3]]],
      [[['droidR', 4]], [['droidY', 2], ['droidB', 1], ['droidR', 3]], [['droidR', 5]], [['droidY', 1]]],
      [[['droidR', 2], ['droidY', 1]], [['droidB', 1], ['droidR', 4]], [['droidY', 2], ['droidR', 3]], [['droidB', 1], ['droidR', 2]]],
      [[['droidR', 4], ['droidY', 2]], [['droidR', 5], ['droidY', 1]], [['droidB', 2], ['droidR', 4], ['droidY', 1]], [['droidR', 4], ['droidY', 1]]],
    ],
  },

  // L'ère glaciaire : voyage dans le temps vers une montagne enneigée (levels/glacier.js).
  // Les bêtes arrivent de l'horizon ; neige profonde hors des sentiers, lac gelé qui se fend,
  // blizzard à certaines vagues. Tératornis en l'air (gyres qui piquent, V qui tirent).
  5: {
    level: 'glacier', delivery: 'ridge', boss: 'mammoth', aliveMax: 18, airLook: 'bird', droneShooters: 0.3,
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
  // 6e : 5e depuis le 17/10 (L'ère glaciaire a pris sa place), puis le donjon s'est glissé en 2e (24/10).
  6: {
    delivery: 'boat', boss: 'queen',
    kinds: {
      wire:  { col: CYAN,   n: 16, looks: ['wire'], hull: 2, value: 25, speed: 3.2, scale: 1,    range: [9, 16], fire: [2.8, 3.8], bolt: 20, burst: 1, ability: 'glitch' },
      wireH: { col: ORANGE, n: 4,  looks: ['wire'], hull: 4, value: 60, speed: 2.2, scale: 1.35, range: [8, 14], fire: [3.6, 4.6], bolt: 16, burst: 3, ability: 'glitch', drop: true, ring: 15 },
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

  // Pluie infinie (30/10) : la station météo de la montagne, lancée depuis sa porte (door : absente de
  // la radio). On monte la tour étage par étage (levels/station.js), deux vagues par étage, vue
  // de haut ; chaque étage présente un élément puis le mélange aux précédents. Techniciens,
  // cousins du mécano ; leurs dangers au sol sont dans hazards.js (lob : boule ou obus en cloche,
  // element = feu | glace ; fog : nuage autour de lui ; zap : ligne foudroyée). Butin : des spores
  // (loot.js), spores = celles que l'ennemi peut lâcher. Quantités provisoires, comme ailleurs.
  // music : slug du morceau (audio/cues/), à la place de celui du mode de tir.
  7: {
    level: 'station', door: true, music: 'pluie-infinie', delivery: 'gate', boss: 'coeur', aliveMax: 18, squadGap: 5,
    floors: ['chaufferie', 'chaufferie', 'froide', 'froide', 'humidificateurs', 'humidificateurs', 'bobines', 'bobines', 'sommet'],
    kinds: {
      cle:        { col: MAGENTA, n: 30, looks: ['techCle'],        hull: 3, value: 15, speed: 5.2, scale: 1,   range: [0, 1],   fire: NEVER,      ability: 'zigzag', spores: [3, 5] },
      feu:        { col: MAGENTA, n: 10, looks: ['techFeu'],        hull: 3, value: 30, speed: 3.0, scale: 1,   range: [7, 12],  fire: [2.6, 3.6], burst: 1, ability: 'lob', element: 'feu', spores: [2, 11] },
      glace:      { col: CYAN,    n: 10, looks: ['techGlace'],      hull: 3, value: 30, speed: 2.4, scale: 1,   range: [14, 22], fire: [3.0, 4.0], burst: 1, ability: 'lob', element: 'glace', spores: [6, 7] },
      brouillard: { col: CYAN,    n: 6,  looks: ['techBrouillard'], hull: 4, value: 40, speed: 2.2, scale: 1,   range: [9, 15],  fire: NEVER,      ability: 'fog', spores: [1, 4, 9] },
      eclair:     { col: ORANGE,  n: 4,  looks: ['techEclair'],     hull: 6, value: 60, speed: 2.0, scale: 1.2, range: [10, 18], fire: [3.2, 4.2], burst: 0, tele: 0.7, ability: 'zap', drop: true, spores: [0, 8] },
    },
    waves: [
      [[['cle', 4]], [['cle', 3]]],
      [[['feu', 2], ['cle', 3]], [['cle', 4]]],
      [[['glace', 2], ['cle', 3]], [['feu', 1], ['cle', 3]]],
      [[['glace', 2], ['feu', 2]], [['cle', 5]]],
      [[['brouillard', 1], ['glace', 2], ['cle', 3]], [['feu', 2], ['cle', 2]]],
      [[['brouillard', 2], ['feu', 2]], [['glace', 2], ['cle', 4]]],
      [[['eclair', 1], ['cle', 4]], [['brouillard', 1], ['glace', 2]]],
      [[['eclair', 2], ['feu', 2], ['cle', 3]], [['brouillard', 2], ['glace', 2]], [['cle', 5]]],
    ],
  },

  // Banc d'essai (23/12) : une planète plate (levels/testbed.js), vue de haut, pour régler la visée avant tout le reste.
  // Des droïdes, un rôle chacun, des PV lisibles ; vagues en boucle sans boss, sans gain (index.js : test) ; trois socles
  // d'offrande après chaque vague, tirés dans tout le pool (items.js : G.allItems, G.offerN).
  // Les variantes de la visée se basculent en jouant (touches du panneau).
  // medic (soigneur, heal) et blob (grossit, grow) : les deux à abattre en premier (index.js : _support).
  // PV ×10 depuis le 23/12, missiles à 10 (index.js : TEST_DMG) : les bonus de dégâts comptent par petits pas.
  8: {
    level: 'testbed', door: true, test: true, delivery: 'gate', aliveMax: 18, squadGap: 5,
    kinds: {
      runner:  { col: MAGENTA, paint: RED,      n: 24, looks: ['droid'], hull: 10, value: 10, speed: 5.2, scale: 0.9, range: [0, 1],   fire: NEVER,      ability: 'charge' },
      soldier: { col: MAGENTA, paint: YELLOW,   n: 12, looks: ['droid'], hull: 30, value: 30, speed: 3.0, scale: 1.1, range: [8, 13],  fire: [2.4, 3.4], bolt: 18, burst: 1 },
      heavy:   { col: ORANGE,  paint: BLUE,     n: 6,  looks: ['droid'], hull: 60, value: 60, speed: 1.6, scale: 1.5, range: [6, 10],  fire: [3.6, 4.6], bolt: 14, burst: 3 },
      sniper:  { col: CYAN,    paint: 0x3FBF5A, n: 8,  looks: ['droid'], hull: 20, value: 35, speed: 2.4, scale: 1.0, range: [18, 26], fire: [3.2, 4.2], bolt: 26, burst: 1, mark: true },
      medic:   { col: 0x7CFF8A, paint: 0xF4F4F4, n: 6, looks: ['droid'], hull: 20, value: 40, speed: 2.6, scale: 1.0, range: [12, 18], fire: NEVER,      ability: 'heal', heal: 10 },
      blob:    { col: MAGENTA, paint: 0x9A5ACF, n: 6,  looks: ['droid'], hull: 10, value: 20, speed: 2.0, scale: 0.8, range: [7, 12],  fire: [3.0, 4.0], bolt: 16, burst: 1, ability: 'grow', growHp: 10 },
    },
    waves: [
      [[['runner', 4]], [['soldier', 2]]],
      [[['soldier', 2], ['runner', 3]], [['blob', 1], ['sniper', 1]]],
      [[['heavy', 1], ['medic', 1], ['runner', 3]], [['soldier', 2], ['sniper', 1]]],
      [[['runner', 6], ['blob', 1]], [['heavy', 1], ['soldier', 2], ['medic', 1]]],
      [[['sniper', 2], ['soldier', 2], ['blob', 2]], [['runner', 5], ['heavy', 1], ['medic', 1]]],
      [[['heavy', 2], ['medic', 1], ['runner', 4]], [['soldier', 3], ['sniper', 2], ['blob', 1]], [['runner', 6], ['medic', 1]]],
    ],
  },
};

// La radio de l'île ne lance plus que Marée haute (PLATEAU.md) : les autres sont les programmes du plateau télé
// (levels/plateau.js), dans l'ordre où ils s'ouvrent. Le banc d'essai y est la première borne, en dev seulement.
export const RADIO_IDS = [1];
export const PLATEAU_IDS = [...(import.meta.env.DEV ? [8] : []), 2, 3, 4, 5, 6];
