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

// Twisty forest circuit via CatmullRom.
export function buildForestPts() {
  const raw = [
    [  0, 0,    0],
    [-22, 1,  -55],
    [-48, 3, -105],
    [-32, 5, -155],
    [  0, 4, -195],
    [ 38, 2, -210],
    [ 68, 1, -180],
    [ 78, 3, -130],
    [ 56, 4,  -80],
    [ 24, 2,  -42],
    [  8, 0,  -12],
  ];
  const ctrl = raw.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  return new THREE.CatmullRomCurve3(ctrl, true, 'catmullrom', 0.5).getPoints(2000);
}
