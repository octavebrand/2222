import * as THREE from 'three';

// Build a sampled closed-loop path from an array of THREE.Vector3.
// Returns { totalLen, getAt(dist) → {pos, tan, right} }
// closed = false : tracé ouvert (rail, aller simple) ; au-delà des bouts, getAt prolonge la
// dernière tangente au lieu de boucler (ennemis et décor posés devant l'arrivée).
export function buildPath(pts, closed = true) {
  const ext = closed ? [...pts, pts[0]] : pts;
  const n   = ext.length - 1;
  const cum = new Float32Array(n + 1);
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + ext[i].distanceTo(ext[i + 1]);
  const totalLen = cum[n];

  // Cached vectors — safe as long as callers don't store references across frames.
  const _pos   = new THREE.Vector3();
  const _tan   = new THREE.Vector3();
  const _right = new THREE.Vector3();

  function getAt(d) {
    let over = 0;
    if (closed) d = ((d % totalLen) + totalLen) % totalLen;
    else if (d < 0 || d > totalLen) { over = d < 0 ? d : d - totalLen; d = d < 0 ? 0 : totalLen; }
    let lo = 0, hi = n;
    while (lo < hi - 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const t = (d - cum[lo]) / (cum[lo + 1] - cum[lo] || 1);
    _pos.lerpVectors(ext[lo], ext[lo + 1], t);
    _tan.subVectors(ext[lo + 1], ext[lo]).normalize();
    // right = cross(tan, Y) = (-tan.z, 0, tan.x)
    _right.set(-_tan.z, 0, _tan.x).normalize();
    if (over) _pos.addScaledVector(_tan, over);
    return { pos: _pos, tan: _tan, right: _right };
  }

  return { totalLen, getAt, pts };
}

// Analytical oval: two straights of length L connected by two semicircles of radius R.
// R=27 (était 22, 30/09) : à R=22 le taux de virage max du joueur
// (TURN_RATE/(1+speed*TURN_SPEED_K) dans runner/index.js) devenait
// mathématiquement insuffisant pour suivre la courbure dès ~38 u/s — sous
// SPEED_MAX de base (42), donc TOUJOURS obligé de ralentir en virage même en
// jouant bien. R=27 repousse ce seuil à ~44 u/s, au-dessus du plafond de
// base. Cf ROAD_W élargi en parallèle dans track.js pour la marge restante.
export function buildOvalPts(L = 120, R = 27, res = 4) {
  const pts = [];
  const nS  = Math.round(L * res);
  const nT  = Math.round(Math.PI * R * res);

  // Left straight: (-R,0,0) → (-R,0,-L)
  for (let i = 0; i < nS; i++) pts.push(new THREE.Vector3(-R, 0, -(i / nS) * L));
  // Far semicircle: center (0,0,-L), θ: π → 2π
  for (let i = 0; i < nT; i++) {
    const θ = Math.PI + (i / nT) * Math.PI;
    pts.push(new THREE.Vector3(R * Math.cos(θ), 0, -L + R * Math.sin(θ)));
  }
  // Right straight: (R,0,-L) → (R,0,0)
  for (let i = 0; i < nS; i++) pts.push(new THREE.Vector3(R, 0, -L + (i / nS) * L));
  // Near semicircle: center (0,0,0), θ: 0 → π  (passes through +Z)
  for (let i = 0; i < nT; i++) {
    const θ = (i / nT) * Math.PI;
    pts.push(new THREE.Vector3(R * Math.cos(θ), 0, R * Math.sin(θ)));
  }
  return pts;
}

// Submerged city circuit — weaves through ocean floor ruins.
export function buildOceanPts() {
  const y = 2.0;
  const raw = [
    [  50, y, -148],  // start/finish — fond sableux est
    [  58, y,  -80],  // virage est vers nord
    [  50, y,  -15],  // nord-est ruines
    [  22, y,   34],  // nord algues
    [ -12, y,   52],  // nord-ouest temples
    [ -45, y,   22],  // virage nord-ouest
    [ -60, y,  -22],  // ouest profond colonnes
    [ -52, y,  -88],  // fond ouest
    [ -28, y, -142],  // virage sud-ouest
    [  14, y, -162],  // fond sud
    [  42, y, -155],  // remontée vers start
  ];
  const ctrl = raw.map(([x, yv, z]) => new THREE.Vector3(x, yv, z));
  return new THREE.CatmullRomCurve3(ctrl, true, 'centripetal').getPoints(1200);
}

// Twisty forest circuit via CatmullRom.
export function buildForestPts() {
  // Start/finish placé sur la grande droite rive droite — direction NNO stable des deux côtés,
  // closure centripète sans cusp ni croisement de ribbon.
  const raw = [
    [ 110,  2, -272],  // start/finish — grande droite rive droite
    [  92,  1, -198],  // fin droite, approche technique
    [  64,  1, -150],  // ruines : kink gauche
    [  38,  1, -120],  // ruines : kink droit
    [  58,  1,  -90],  // ruines : kink gauche
    [  28,  0,  -55],  // grand balayage gauche retour
    [   8,  0,  -22],  // alignement
    [   0,  0,    0],  // dernier point avant montée forêt
    [ -22,  0,  -65],  // léger gauche, entrée forêt
    [ -52,  1, -135],  // balayage gauche
    [ -80,  2, -205],  // forêt dense, virage continu
    [ -65,  2, -268],  // légère droite
    [ -28,  2, -298],  // chicane : apex droit
    [ -56,  3, -332],  // chicane : sortie gauche
    [ -88,  5, -388],  // début montée, forêt plus haute
    [ -76,  8, -445],  // montée soutenue
    [ -42, 10, -482],  // approche col
    [ -16, 11, -496],  // entrée épingle
    [  14, 11, -504],  // fond épingle
    [  44, 10, -488],  // sortie épingle
    [  52,  9, -472],  // départ descente
    [  90,  7, -422],  // descente rapide, large courbe droite
    [ 115,  4, -348],  // grand balayage droit
  ];
  const ctrl = raw.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  return new THREE.CatmullRomCurve3(ctrl, true, 'centripetal').getPoints(3000);
}

// Circuit désert : boucle de dunes, 3 crêtes servent de rampe de lancement
// automatique (cf RAMP_FRACS dans track5.js — mêmes fractions de tracé).
export function buildDesertPts() {
  const raw = [
    [  90, 0, -150],  // start/finish
    [  55, 2, -195],
    [   5, 9, -210],  // crête dune 1
    [ -35, 2, -185],
    [ -75, 0, -135],
    [-100, 1,  -75],
    [ -85, 8,  -15],  // crête dune 2
    [ -45, 2,   30],
    [   5, 0,   48],
    [  55, 2,   30],
    [  95, 9,  -15],  // crête dune 3
    [ 115, 3,  -70],
    [ 108, 0, -120],
  ];
  const ctrl = raw.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  return new THREE.CatmullRomCurve3(ctrl, true, 'centripetal').getPoints(1400);
}

// circuit Montagne : col de montagne en lacets. Segments droits + arcs de rayon
// exact (≥ 27 partout, cf buildOvalPts) plutôt qu'une spline : un Catmull-Rom
// rogne les épingles et ferait descendre le rayon sous le seuil suivable à
// SPEED_MAX. Convention de cap θ : direction = (sin θ, cos θ) en (x, z) ;
// virage à gauche = θ croissant.
// Pseudo-segments : ['mark', nom] note l'abscisse courante (repère pour le
// profil d'altitude et le décor), ['crest', hauteur] pose une bosse de crête
// (le moteur y déclenche un lancement, cf checkCrestLaunch dans track6.js).
// Double S de ±40° à R27 : 139 m de corde, ±12,6 m d'amplitude, cap et
// décalage latéral rendus à zéro — remplace une droite de 140 m sans toucher
// à la géométrie des lacets autour.
const _dS = (a, R) => [['a', a, R], ['a', -2 * a, R], ['a', a, R], ['a', -a, R], ['a', 2 * a, R], ['a', -a, R]];
const _MAD_SEGS = [
  ['mark', 'start'], ['s', 60],
  ['a', 90, 30],
  ['mark', 'zig1'], ['s', 0.6], ..._dS(40, 27), ['s', 0.6],
  ['a', -180, 30],
  ['mark', 'zig2'], ['s', 140],
  // Épingle qui se referme : R55 puis R27. Le décalage latéral (68 m) fixe
  // l'écart entre zig2 et zig3.
  ['mark', 'hp2'], ['a', 60, 55], ['a', 120, 27],
  ['mark', 'zig3'], ['s', 0.6], ..._dS(-40, 27), ['s', 0.6],
  ['a', -180, 30],
  // Crête aveugle 48 m avant un virage à R27 : on retombe dedans.
  ['mark', 'zig4'], ['s', 202], ['crest', 2.6], ['s', 48],
  ['mark', 'desc'], ['a', -90, 27], ['s', 20],
  ['a', -60, 35], ['a', 120, 35], ['crest', 1.6], ['a', -120, 35], ['crest', 1.6], ['a', 120, 35], ['a', -60, 35],
  ['mark', 'approach'],
];
// Retour au départ : la fin de la descente (cap sud) fixe la longueur des deux
// droites finales pour que la boucle se referme exactement.
const _MAD_START = [70, 20, Math.PI];
// [repère, décalage (m), altitude (m)] — interpolé linéairement puis lissé.
const _MAD_PROFILE = [
  ['start', 0, 0], ['zig1', 0, 0], ['zig2', 0, 15], ['hp2', 0, 24], ['zig3', 0, 28],
  ['zig4', 0, 40], ['zig4', 202, 46], ['desc', 0, 45.2], ['desc', 25, 44.8],
  ['approach', 0, 6], ['approach', 85, 0],
];

function _madWalk(segs, st) {
  let [x, z, th] = st, s = 0;
  const xz = [], marks = {}, crests = [];
  for (const g of segs) {
    if (g[0] === 'mark') { marks[g[1]] = s; continue; }
    if (g[0] === 'crest') { crests.push({ s, h: g[1] }); continue; }
    if (g[0] === 's') {
      const n = Math.max(1, Math.round(g[1]));
      for (let i = 0; i < n; i++) { xz.push([x, z]); x += Math.sin(th) * g[1] / n; z += Math.cos(th) * g[1] / n; }
      s += g[1];
    } else {
      const R = g[2], d = g[1] * Math.PI / 180, k = Math.sign(d) / R;
      const n = Math.max(2, Math.round(Math.abs(d) * R));
      const x0 = x, z0 = z, t0 = th;
      for (let i = 0; i < n; i++) {
        const t = t0 + d * i / n;
        xz.push([x0 + (Math.cos(t0) - Math.cos(t)) / k, z0 + (Math.sin(t) - Math.sin(t0)) / k]);
      }
      th = t0 + d;
      x = x0 + (Math.cos(t0) - Math.cos(th)) / k;
      z = z0 + (Math.sin(th) - Math.sin(t0)) / k;
      s += Math.abs(d) * R;
    }
  }
  return { xz, marks, crests, end: [x, z, th], s };
}

export function buildMountainsPts() {
  const main = _madWalk(_MAD_SEGS, _MAD_START);
  const [xe, ze] = main.end;
  const tail = [['a', -90, 30], ['s', xe - 130], ['a', -90, 30], ['s', ze - 20]];
  const rest = _madWalk(tail, main.end);
  const xz = main.xz.concat(rest.xz);
  const marks = main.marks, crests = main.crests;

  const N = xz.length;
  // Abscisse planaire réelle de chaque point (les segments ne tombent pas
  // tous sur un pas de 1 m exact).
  const s = new Float32Array(N);
  for (let i = 1; i < N; i++) s[i] = s[i - 1] + Math.hypot(xz[i][0] - xz[i - 1][0], xz[i][1] - xz[i - 1][1]);

  const prof = _MAD_PROFILE.map(([m, off, y]) => [marks[m] + off, y]);
  const interp = (q) => {
    for (let k = 1; k < prof.length; k++) {
      if (q <= prof[k][0] || k === prof.length - 1) {
        const [a, ya] = prof[k - 1], [b, yb] = prof[k];
        return ya + (yb - ya) * Math.min(1, Math.max(0, (q - a) / (b - a)));
      }
    }
    return 0;
  };
  let y = Float32Array.from(s, interp);
  // Deux passes de moyenne glissante (±40 m, bords bouclés) : arrondit les
  // cassures de pente sans écraser la hauteur du col.
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let acc = 0;
      for (let o = -40; o <= 40; o++) acc += y[(i + o + N) % N];
      out[i] = acc / 81;
    }
    y = out;
  }
  const crestIdx = [];
  for (const c of crests) {
    let best = 0;
    for (let i = 1; i < N; i++) if (Math.abs(s[i] - c.s) < Math.abs(s[best] - c.s)) best = i;
    crestIdx.push(best);
    for (let i = 0; i < N; i++) {
      const dd = s[i] - s[best];
      y[i] += c.h * Math.exp(-(dd * dd) / (2 * 8 * 8));
    }
  }
  const planarLen = s[N - 1] + Math.hypot(xz[0][0] - xz[N - 1][0], xz[0][1] - xz[N - 1][1]);
  return { pts: xz.map(([px, pz], i) => new THREE.Vector3(px, y[i], pz)), crestIdx, marks, planarLen };
}

// Circuit Lagon (island) : la terre est à l'ouest (x < côte, cf _coastX dans
// track8.js), la mer à l'est. Plage de départ, crochet par le village, ponton,
// puis plongée dans le tunnel de verre sous le lagon (y < 0) et remontée par
// un banc de sable au sud. Vérifié hors jeu : rayon mini ≈ 31, ≥ 98u entre deux
// tronçons non voisins, pente max ~21 % (la plongée, qui pousse : cf index.js).
export function buildIslandPts() {
  const raw = [
    [ -20,   1,  105],  // start/finish — plage, cap nord
    [ -22,   1,   58],
    [ -38, 2.5,   22],  // crochet par le village
    [ -60,   5,  -12],
    [ -62,   5,  -52],
    [ -36, 2.5,  -90],
    [ -18,   1, -125],
    [   2, 1.2, -162],
    [  38, 1.6, -176],  // ponton
    [  74, 1.6, -172],
    [ 104,  -4, -155],  // plongée
    [ 126, -12, -118],
    [ 134, -14,  -60],  // tunnel : S sous le lagon
    [ 120, -14,   -8],
    [ 134, -14,   45],
    [ 128, -12,  100],
    [ 110,  -7,  142],  // remontée
    [  78,-2.5,  168],  // banc de sable
    [  40, 0.5,  180],
    [   4,   1,  172],
    [ -16,   1,  146],
  ];
  const ctrl = raw.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  return new THREE.CatmullRomCurve3(ctrl, true, 'centripetal').getPoints(1600);
}

// Circuit Espace : boucle flottante, deux longues lignes droites pour viser.
// Vérifié hors jeu : rayon mini ≈ 32 (> 27, cf buildOvalPts), ≥ 74u entre deux
// tronçons non voisins. Altitude en deux houles par tour — sans effet sur la
// vitesse (la pente ne joue que sur la montagne), c'est la caméra qui la fait sentir.
export function buildSpacePts() {
  const raw = [
    [-117, -117], [-117,   65], [-104,  169], [ -52,  234], [  39,  247],
    [ 104,  195], [ 111,  104], [  65,   39], [  91,  -52], [ 143, -117],
    [ 130, -208], [  52, -247], [ -39, -234],
  ];
  const ctrl = raw.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const pts  = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal').getPoints(1600);
  const n    = pts.length;
  pts.forEach((p, i) => { p.y = 7 - 6 * Math.cos(i / n * Math.PI * 4); });
  return pts;
}
