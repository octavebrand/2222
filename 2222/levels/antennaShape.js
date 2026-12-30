// Les formes de l'antenne liquide, sans matière ni monde : le niveau (antennaLook.js) les habille de shaders, la
// carte du voyage en fait un jouet (makeToyAntenna : vignette de worldDioramas.js, satellite de worldGlobe.js).
import * as THREE from 'three';

export const TAU = Math.PI * 2, V = (x, y, z) => new THREE.Vector3(x, y, z);
export const RD = 8, H = 2.7, JETS = 11, HEAD_Y = 8.6, FOCAL_Y = 7.45;
const ss = THREE.MathUtils.smoothstep;

// Grille (u, v) → point, avec uv et aK ; plusieurs grilles dans une seule géométrie.
export function grids(list) {
  const P = [], Q = [], K = [], I = [];
  for (const [f, nu, nv] of list) {
    const o = P.length / 3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const [p, q, w, k] = f(i / nu, j / nv); P.push(p.x, p.y, p.z); Q.push(q, w); K.push(k);
      if (i < nu && j < nv) { const a = o + i * (nv + 1) + j, b = a + nv + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(Q, 2)); g.setAttribute('aK', new THREE.Float32BufferAttribute(K, 1));
  g.setIndex(I); g.computeVertexNormals();
  const n = g.attributes.normal; let o = 0; // couture : mêmes normales au premier et au dernier méridien
  for (const [, nu, nv] of list) { for (let i = 0; i <= nu; i++) { const a = o + i * (nv + 1), b = a + nv, m = V().fromBufferAttribute(n, a).add(V().fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, m.x, m.y, m.z); n.setXYZ(b, m.x, m.y, m.z); } o += (nu + 1) * (nv + 1); }
  return g;
}

// ── PARABOLE : une seule peau fermée (dos, bourrelet, creux) + les jets à perle de la couronne ──
const warp = a => a + .10 * Math.sin(a * 2 + 1) + .06 * Math.sin(a * 3);
export const jetA = i => { let a = i / JETS * TAU; for (let k = 0; k < 12; k++) a -= (warp(a) - i / JETS * TAU) * .7; return a; };
const jetH = i => 1.05 + .75 * Math.abs(Math.sin(i * 2.4 + .6));
const crown = a => { const q = warp(a) / TAU * JETS, i = Math.round(q), d = q - i; return jetH(((i % JETS) + JETS) % JETS) * Math.pow(Math.cos(d * Math.PI), 6) + .12; };
const base = (q, a) => { const t = ss(q, .74, 1), c = crown(a) * t * t; return [RD * q + c * .5, H * q * q + c * 1.15]; };
function cupPoint(u, v) {
  const a = v * TAU, q = u < .45 ? u / .45 : u < .55 ? 1 : (1 - u) / .45, e = .004, [r, y] = base(q, a), [r0, y0] = base(Math.max(0, q - e), a), l = Math.hypot(r - r0, y - y0) || 1;
  const tr = q ? (r - r0) / l : 1, ty = q ? (y - y0) / l : 0, th = .2 + .32 * Math.pow(1 - q, 1.5) + .06 * ss(q, .9, 1), ph = u < .45 ? 0 : u > .55 ? Math.PI : (u - .45) / .1 * Math.PI;
  const n = -Math.cos(ph), s = Math.sin(ph) * th, x = Math.max(0, r - ty * th * n + tr * s), z = y + tr * th * n + ty * s;
  return [V(Math.cos(a) * x, z, Math.sin(a) * x), q, v, u < .5 ? 0 : 1];
}
function jet(i) {
  const a = jetA(i), [r, y] = base(1, a), out = V(Math.cos(a), 0, Math.sin(a)), L = 1.1 + 1.3 * Math.abs(Math.sin(i * 1.7 + 2)), side = V(-out.z, 0, out.x);
  const at = t => out.clone().multiplyScalar(r - .12 + .42 * L * t + .25 * t * t).setY(y - .25 + L * t * (1.15 - .15 * t)).addScaledVector(side, .3 * Math.sin(i * 3) * t * t);
  const rb = .19 + .06 * Math.abs(Math.sin(i * 5)), end = 1 - rb / L * .9;
  return (u, v) => { // col qui s'étrangle, puis une perle ronde
    const t = u, p = at(t), d = at(t + .02).sub(at(t - .02)).normalize(), b = V().crossVectors(d, side).normalize(), w = v * TAU, x = (t - end) * L / rb;
    const neck = .25 * Math.pow(1 - t, 2) + .085, bead = Math.abs(x) < 1 ? rb * Math.sqrt(1 - x * x) : 0, k = u === 1 ? 0 : Math.max(x > 0 ? 0 : neck, bead);
    return [p.addScaledVector(b, Math.cos(w) * k).addScaledVector(side, Math.sin(w) * k), 1 + t * .5, v, 0];
  };
}
export const cupGeo = (nu, nv, ju, jv) => grids([[cupPoint, nu, nv], ...Array.from({ length: JETS }, (_, i) => [jet(i), ju, jv])]);
// ── RÉCEPTEUR : trois filets d'eau, une goutte claire et son cœur ──
export const armGeo = (nu, nv) => grids([0, 1, 2].map(j => {
  const a = j / 3 * TAU + .52, k = Math.cos(a), s = Math.sin(a), x = V(-s, 0, k);
  const c = new THREE.CatmullRomCurve3([V(k * 6.5, 1.7, s * 6.5), V(k * 5.5, 3.3, s * 5.5), V(k * 3.2, 5.5, s * 3.2), V(k * .7, 7.0, s * .7)]);
  return [(u, v) => { const p = c.getPoint(u), d = c.getTangent(u), y = V().crossVectors(d, x), w = v * TAU, r = .11 + .95 * Math.pow(1 - u, 9) + .42 * Math.pow(u, 12); return [p.addScaledVector(x, Math.cos(w) * r).addScaledVector(y, Math.sin(w) * r), u, v + j, 0]; }, nu, nv];
}));
// ── JOUET DE LA CARTE ──
let _spiral = null; // partagée par la vignette et le satellite
function spiralTex() {
  if (_spiral) return _spiral;
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'), im = x.createImageData(n, n), a = new THREE.Color(), lo = new THREE.Color(0x5238DC), mid = new THREE.Color(0x6FC8E6), hi = new THREE.Color(0xE9F4FF);
  for (let i = 0; i < n * n; i++) {
    const px = (i % n) / n * 2 - 1, py = (i / n | 0) / n * 2 - 1, r = Math.hypot(px, py), w = .5 + .5 * Math.sin(Math.atan2(py, px) * 3 + 21 * Math.pow(r + .02, .6));
    a.copy(lo).lerp(mid, ss(r, .2, .85)).lerp(hi, ss(w, .45, .8) * .8 * (1 - ss(r, .8, .98))).convertLinearToSRGB();
    im.data.set([a.r * 255, a.g * 255, a.b * 255, 255], i * 4);
  }
  x.putImageData(im, 0, 0);
  _spiral = new THREE.CanvasTexture(c); _spiral.colorSpace = THREE.SRGBColorSpace;
  return _spiral;
}
// mk(options) → matière de l'hôte. Rend { g, head (à incliner), bowl (à faire tourner), drops }. Pied à l'origine.
export function makeToyAntenna(mk) {
  const g = new THREE.Group(), head = new THREE.Group(), side = THREE.DoubleSide, put = (p, geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const violet = mk({ color: 0x8470FA, side }), drop = mk({ color: 0x8672FF });
  const foot = [[7.4, 0], [4.8, .7], [2.7, 2.6], [1.7, 5.4], [1.4, 8.4], [1, 10.2]].map(p => new THREE.Vector2(...p));
  put(g, new THREE.LatheGeometry(new THREE.SplineCurve(foot).getPoints(30), 48), violet);
  head.position.y = 11; g.add(head); // plus haut que dans le niveau : en petit, le pied doit se voir
  const cup = cupGeo(48, 176, 12, 8), uv = cup.attributes.uv, col = [], c = new THREE.Color(), lo = new THREE.Color(0x4F38D6), hi = new THREE.Color(0x7FD6EA), wh = new THREE.Color(0xF2FAFF);
  for (let i = 0; i < uv.count; i++) { const q = uv.getX(i); c.copy(lo).lerp(hi, ss(q, .5, .95)).lerp(wh, ss(q, .95, 1.2) * .7); col.push(c.r, c.g, c.b); }
  cup.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  put(head, cup, mk({ color: 0xffffff, vertexColors: true, side }));
  const R = RD * .84, bg = new THREE.LatheGeometry(Array.from({ length: 17 }, (_, i) => new THREE.Vector2(R * i / 16, H * (R / RD * i / 16) ** 2 + .27 + .4 * (1 - i / 16) ** 1.5)), 48), p = bg.attributes.position;
  for (let i = 0; i < p.count; i++) bg.attributes.uv.setXY(i, .5 + p.getX(i) / R / 2, .5 + p.getZ(i) / R / 2);
  bg.index.array.reverse(); bg.computeVertexNormals(); // la face éclairée est le creux
  const bowl = put(head, bg, mk({ color: 0xffffff, map: spiralTex() })); bowl.castShadow = bowl.receiveShadow = false;
  put(head, armGeo(20, 8), drop);
  const core = put(head, new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xF4FFFC })); core.position.y = FOCAL_Y; core.castShadow = false;
  const drops = Array.from({ length: 9 }, (_, i) => { const o = put(head, new THREE.SphereGeometry(.42 + (i % 3) * .14, 14, 10), drop), a = jetA(i) + .2, r = 10 + (i % 3) * .5; o.position.set(Math.cos(a) * r, H + 3 + (i * 3 % 4) * .7, Math.sin(a) * r); o.userData.y = o.position.y; return o; });
  return { g, head, bowl, drops };
}
