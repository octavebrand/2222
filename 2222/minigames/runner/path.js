import * as THREE from 'three';

// Build a sampled closed-loop path from an array of THREE.Vector3.
// Returns { totalLen, getAt(dist) → {pos, tan, right} }
export function buildPath(pts) {
  const n   = pts.length;
  const ext = [...pts, pts[0]];
  const cum = new Float32Array(n + 1);
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + ext[i].distanceTo(ext[i + 1]);
  const totalLen = cum[n];

  // Cached vectors — safe as long as callers don't store references across frames.
  const _pos   = new THREE.Vector3();
  const _tan   = new THREE.Vector3();
  const _right = new THREE.Vector3();

  function getAt(d) {
    d = ((d % totalLen) + totalLen) % totalLen;
    let lo = 0, hi = n;
    while (lo < hi - 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const t = (d - cum[lo]) / (cum[lo + 1] - cum[lo] || 1);
    _pos.lerpVectors(ext[lo], ext[lo + 1], t);
    _tan.subVectors(ext[lo + 1], ext[lo]).normalize();
    // right = cross(tan, Y) = (-tan.z, 0, tan.x)
    _right.set(-_tan.z, 0, _tan.x).normalize();
    return { pos: _pos, tan: _tan, right: _right };
  }

  return { totalLen, getAt, pts };
}

// Analytical oval: two straights of length L connected by two semicircles of radius R.
export function buildOvalPts(L = 120, R = 22, res = 4) {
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
