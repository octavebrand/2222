// Dioramas des lieux, en tête de fiche sur la carte du voyage (worldMap.js) : un morceau de la planète en
// pâte molle (terrasses, côte crème, ombrage en trois tons) avec quelques jouets posés dessus.
// Remplacent les vignettes SVG (worldVignettes.js), dont les aplats n'avaient rien de la matière du globe.
// Un seul contexte WebGL par fiche ; la boucle s'arrête quand la fiche est cachée.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { isLite } from './quality.js';

const CREAM = '#FFEBCF', SEA = '#6A50F0', DEEP = '#3A22B0', INK = '#3A2650', WHITE = '#FFF6F0';

const _grad = new THREE.DataTexture(new Uint8Array([120, 190, 255]), 3, 1, THREE.RedFormat);
_grad.minFilter = _grad.magFilter = THREE.NearestFilter;
_grad.needsUpdate = true;
const _mats = new Map();
const _mat = c => {
  if (!_mats.has(c)) {
    // Teintes assourdies, comme les régions du globe : vives, elles font plastique.
    const m = new THREE.MeshToonMaterial({ color: c, gradientMap: _grad }), hsl = m.color.getHSL({});
    m.color.setHSL(hsl.h, hsl.s * 0.68, hsl.l * 0.94);
    _mats.set(c, m);
  }
  return _mats.get(c);
};
const _glow = c => new THREE.MeshBasicMaterial({ color: c });

function _mesh(geo, c, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, typeof c === 'string' ? _mat(c) : c);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
const ball = (r, c, x, y, z) => _mesh(new THREE.SphereGeometry(r, 28, 20), c, x, y, z);
const cyl  = (r0, r1, h, c, x, y, z) => _mesh(new THREE.CylinderGeometry(r0, r1, h, 28), c, x, y + h / 2, z);
const box  = (w, h, d, c, x, y, z, r = 0.05) => _mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), c, x, y + h / 2, z);
function group(x, y, z, ...kids) {
  const g = new THREE.Group();
  for (const k of kids) g.add(k);
  g.position.set(x, y, z);
  return g;
}

// Une terrasse : galet aux bords ronds, contour irrégulier fixe (k), posé à la hauteur y.
function slab(r, h, c, y, k = 0, x = 0, z = 0) {
  const pts = Array.from({ length: 14 }, (_, i) => {
    const a = i / 14 * Math.PI * 2, rr = r * (1 + 0.07 * Math.sin(a * 3 + k) + 0.05 * Math.sin(a * 2 + k * 2.3));
    return new THREE.Vector2(Math.cos(a) * rr, Math.sin(a) * rr);
  });
  const s = new THREE.Shape();
  s.setFromPoints(new THREE.SplineCurve([...pts, pts[0]]).getPoints(90));
  const b = Math.min(0.05, h * 0.4);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelSize: b, bevelThickness: b, bevelSegments: 4, curveSegments: 4 });
  g.rotateX(-Math.PI / 2);
  return _mesh(g, c, x, y + b, z);
}
// Le socle : une carotte prélevée dans la planète. Strates fines sous une côte crème, puis des courbes de
// niveau serrées, de c1 au bord à c2 au centre, comme sur le globe. Le dessus est à y ≈ 0.
const STRATA = ['#4A4468', '#6F6684', '#5B5378', '#93869A', '#6A6088', '#B5A5A8'];
const strata = (k = 0, r = 1.5) => STRATA.map((c, i) => slab(r - 0.3 + 0.27 * Math.sin((i + 1) / 7 * Math.PI * 0.62), 0.085, c, -0.72 + i * 0.075, k + i * 0.16));
function contours(c1, c2, k = 0, r = 1.42, n = 7) {
  const a = new THREE.Color(c1), b = new THREE.Color(c2), out = [];
  for (let i = 0; i < n; i++) {
    const c = '#' + a.clone().lerp(b, i / (n - 1)).multiplyScalar(i % 2 ? 0.93 : 1).getHexString();
    out.push(slab(r * (1 - i * 0.115), 0.045, c, -0.115 + i * 0.022, k + i * 0.33));
  }
  return out;
}
const ground = (c1, c2, k = 0) => [...strata(k), slab(1.49, 0.12, CREAM, -0.24, k), ...contours(c1, c2, k)];

const tree = (x, z, s, c) => {
  const g = group(x, 0, z, cyl(0.06, 0.08, 0.4, '#8A5A48', 0, 0, 0), ball(0.32, c, 0, 0.62, 0), ball(0.22, c, -0.22, 0.48, 0.05), ball(0.24, c, 0.2, 0.5, -0.04));
  g.scale.setScalar(s);
  return g;
};
function palm(x, z, h, lean) {
  const g = group(x, 0, z);
  for (let i = 0; i < 6; i++) g.add(cyl(0.05, 0.065, h / 6 + 0.02, '#B9805A', lean * (i / 6) ** 2, h * i / 6, 0));
  const top = group(lean, h, 0, ball(0.08, '#8A5A48', 0, 0, 0));
  for (let i = 0; i < 6; i++) {
    const leaf = ball(0.3, '#3FBF7F', 0.27, 0, 0);
    leaf.scale.set(1, 0.16, 0.36); leaf.rotation.z = -0.35;
    const arm = group(0, 0.04, 0, leaf);
    arm.rotation.y = i / 6 * Math.PI * 2;
    top.add(arm);
  }
  g.add(top);
  return g;
}
function cloud(x, y, z, s, c = WHITE) {
  const g = group(x, y, z, ball(0.3, c, 0, 0, 0), ball(0.22, c, -0.3, -0.04, 0.03), ball(0.24, c, 0.29, -0.03, -0.02), ball(0.17, c, 0.08, -0.08, 0.22));
  g.scale.setScalar(s);
  return g;
}
const ringed = (r, c, ring) => {
  const t = _mesh(new THREE.TorusGeometry(r * 1.65, r * 0.16, 10, 48), ring);
  t.scale.z = 0.3; t.rotation.x = 1.25;
  return group(0, 0, 0, ball(r, c, 0, 0, 0), t);
};
const droid = (x, y, z, c) => group(x, y, z, box(0.2, 0.24, 0.17, INK, 0, 0, 0, 0.07), box(0.15, 0.05, 0.03, _glow(c), 0, 0.12, 0.08, 0.02));

const BUILD = {
  // La clairière du départ : pins parasols et cyprès, les colonnes en ruine, l'herbe et les fleurs.
  forest() {
    const g = group(0, 0, 0, ...ground('#7C9A46', '#A3B65A'));
    const flat = (r, c, x, y, z, k = 0.34) => { const b = ball(r, c, x, y, z); b.scale.y = k; return b; };
    const pine = (x, z, h, lean, s = 1) => {
      const t = cyl(0.035, 0.06, h, '#7A4E36', 0, 0, 0);
      t.position.x = lean / 2; t.rotation.z = -Math.atan2(lean, h);
      const p = group(x, 0, z, t, flat(0.42, '#3F8048', lean, h + 0.02, 0), flat(0.27, '#549656', lean - 0.26, h - 0.05, 0.12), flat(0.28, '#4A8C4E', lean + 0.25, h - 0.02, -0.06), flat(0.25, '#5FA45E', lean + 0.04, h + 0.12, 0.05));
      p.scale.setScalar(s);
      return p;
    };
    g.add(pine(-0.62, -0.62, 1.1, 0.1), pine(0.18, -0.92, 0.95, -0.12, 0.9), pine(1.0, 0.18, 0.78, 0.14, 0.85));
    for (const [x, z, h] of [[-1.12, -0.12, 1.2], [-0.95, 0.24, 0.85], [0.62, -0.88, 1.05]]) {
      const c = ball(0.13, '#2F6B40', x, h * 0.52, z); c.scale.y = h / 0.26;
      g.add(c, cyl(0.03, 0.035, 0.12, '#7A4E36', x, 0, z));
    }
    const STONE = '#DCCFB4', ruin = group(0.52, 0.04, -0.3, cyl(0.46, 0.48, 0.05, STONE, 0, 0, 0), cyl(0.4, 0.42, 0.05, STONE, 0, 0.05, 0));
    [[-0.26, -0.12, 0.72], [-0.02, -0.18, 0.4], [0.24, -0.1, 0.78], [-0.2, 0.17, 0.22], [0.2, 0.18, 0.55]].forEach(([x, z, h]) => {
      ruin.add(cyl(0.045, 0.052, h, STONE, x, 0.1, z));
      if (h > 0.6) ruin.add(cyl(0.07, 0.055, 0.04, STONE, x, 0.1 + h, z));
    });
    const fallen = cyl(0.045, 0.045, 0.42, STONE, 0, 0, 0);
    fallen.rotation.set(Math.PI / 2, 0, 1.0); fallen.position.set(0.02, 0.15, 0.1);
    ruin.add(fallen);
    g.add(ruin);
    const petal = new THREE.SphereGeometry(0.032, 10, 8);
    [[-0.95, 0.68, '#FF5E92'], [0.32, 1.02, '#FFC93A'], [1.08, 0.62, '#FF5E92'], [-0.5, 1.08, '#FF8A3A'], [-1.22, 0.42, '#FFC93A'], [0.92, -0.32, '#FF8A3A'], [0.1, -0.3, '#FF5E92'], [-0.2, 0.55, '#FFC93A'], [0.42, 0.5, '#FF8A3A'], [-0.55, 0.28, '#FF5E92']].forEach(([x, z, c]) => {
      const f = group(x, 0.13, z, ball(0.024, '#FFE9A0', 0, 0.01, 0));
      for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2, m = _mesh(petal, c, Math.cos(a) * 0.045, 0, Math.sin(a) * 0.045); m.scale.y = 0.4; f.add(m); }
      f.rotation.x = 0.35;
      g.add(f, cyl(0.008, 0.008, 0.13, '#3F8048', x, 0, z));
    });
    const blade = new THREE.ConeGeometry(0.014, 0.13, 5), tufts = new THREE.InstancedMesh(blade, _mat('#567F38'), 90), o = new THREE.Object3D();
    let n = 0;
    for (let k = 0; n < 90 && k < 400; k++) {
      const a = k * 2.39996, r = 0.25 + 1.02 * Math.sqrt((k * 0.618) % 1), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot(x - 0.52, z + 0.3) < 0.5) continue;
      o.position.set(x, 0.05, z); o.rotation.set(Math.sin(k) * 0.35, k, Math.cos(k * 1.7) * 0.35); o.updateMatrix();
      tufts.setMatrixAt(n++, o.matrix);
    }
    tufts.receiveShadow = true;
    g.add(tufts);
    return { g };
  },
  ocean() {
    const g = group(0, 0, 0, ...strata(1), slab(1.49, 0.12, DEEP, -0.24, 1), ...contours(SEA, '#3A2AA8', 1));
    const arch = _mesh(new THREE.TorusGeometry(0.38, 0.1, 14, 30, Math.PI), CREAM, -0.75, 0.25, -0.45);
    arch.rotation.y = 0.5;
    g.add(arch, cyl(0.11, 0.13, 0.3, CREAM, -1.08, -0.05, -0.27), cyl(0.11, 0.13, 0.3, CREAM, -0.42, -0.05, -0.63));
    const hull = ball(0.4, '#FF8E6B', 0, 0, 0);
    hull.scale.set(1.3, 0.55, 0.6);
    const wreck = group(0.72, 0.1, 0.35, hull, box(0.3, 0.24, 0.28, WHITE, -0.12, 0.16, 0), cyl(0.025, 0.03, 0.55, INK, 0.2, 0.15, 0));
    wreck.rotation.set(0.12, -0.5, 0.24);
    g.add(wreck);
    [[-0.95, 0.55, '#FF7AB8'], [-0.72, 0.72, '#FFB84A'], [0.95, -0.6, '#FF7AB8'], [0.1, 0.95, '#4FE0C0']]
      .forEach(([x, z, c], i) => { for (let k = -1; k <= 1; k++) { const s = cyl(0.03, 0.045, 0.24 + (i + k + 1) % 3 * 0.07, c, x + k * 0.09, 0, z); s.rotation.z = -k * 0.25; g.add(s); } });
    const jellies = [[0, 1.05, -0.1, 1.1, '#FFA3E4'], [0.85, 1.35, -0.4, 0.65, '#C9A6FF'], [-0.85, 1.3, 0.1, 0.55, '#C9A6FF']].map(([x, y, z, s, c]) => {
      const j = group(x, y, z, _mesh(new THREE.SphereGeometry(0.34, 28, 14, 0, Math.PI * 2, 0, Math.PI / 1.75), c));
      j.children[0].material.side = THREE.DoubleSide;
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; j.add(cyl(0.022, 0.012, 0.42, c, Math.cos(a) * 0.19, -0.46, Math.sin(a) * 0.19)); }
      j.scale.setScalar(s);
      g.add(j);
      return { j, y, s };
    });
    return { g, anim: t => jellies.forEach(({ j, y, s }, i) => { const p = Math.sin(t * 1.6 + i * 2); j.position.y = y + p * 0.07; j.scale.set(s * (1 - p * 0.05), s * (1 + p * 0.07), s * (1 - p * 0.05)); }) };
  },
  mountains() {
    const g = group(0, 0, 0, ...ground('#6FDC9C', '#8FE8B2', 2));
    for (let i = 0; i < 15; i++) {
      const u = i / 14;
      g.add(slab(0.1 + 0.74 * (1 - u) ** 1.35, 0.085, i > 10 ? WHITE : ['#5CC98A', '#69D096', '#7ADAA4', '#96E6B8'][Math.min(3, i / 3 | 0)], 0.03 + i * 0.07, 1 + i * 0.12, -0.36 - u * 0.08, -0.42));
    }
    g.add(cyl(0.13, 0.18, 1.15, WHITE, 0.62, 0, -0.1), cyl(0.2, 0.2, 0.08, '#FF8E6B', 0.62, 1.12, -0.1), box(0.1, 0.18, 0.05, INK, 0.62, 0.02, 0.07));
    const cl = cloud(0.62, 1.42, -0.1, 1.05, '#C9D3EA');
    g.add(cl);
    const drops = Array.from({ length: 14 }, (_, i) => {
      const d = _mesh(new THREE.CapsuleGeometry(0.014, 0.09, 3, 6), _glow('#A9DDFF'));
      d.castShadow = false;
      const a = i * 2.4, r = 0.22 + (i % 4) * 0.08;
      d.position.set(0.62 + Math.cos(a) * r, 0, -0.1 + Math.sin(a) * r * 0.8);
      g.add(d);
      return { d, o: i / 14 };
    });
    [[-0.5, 0.65, '#FF9BD8', 0.4], [0.05, 0.85, '#FFE27A', -0.5], [-0.95, 0.45, '#8FD8FF', 1]].forEach(([x, z, c, r]) => {
      const s = group(x, 0, z, ball(0.13, c, 0, 0.16, 0), ball(0.1, c, -0.1, 0.17, 0.03), ball(0.1, c, 0.09, 0.18, 0), ball(0.065, INK, 0.2, 0.18, 0));
      for (const [lx, lz] of [[-0.07, 0.05], [0.07, 0.05], [-0.07, -0.05], [0.07, -0.05]]) s.add(cyl(0.018, 0.018, 0.09, INK, lx, 0, lz));
      s.rotation.y = r;
      g.add(s);
    });
    return { g, anim: t => { cl.position.x = 0.62 + Math.sin(t * 0.6) * 0.05; drops.forEach(({ d, o }) => { d.position.y = 1.2 - ((t * 0.9 + o) % 1) * 1.12; }); } };
  },
  space() {
    const g = group(0, 0, 0, ...ground('#7FDDF5', '#A9ECFA', 3));
    g.add(cyl(0.95, 1.0, 0.12, WHITE, 0, 0.04, 0), cyl(0.78, 0.78, 0.03, '#2C2470', 0, 0.15, 0));
    // Coupole ouverte devant : on voit la maquette du système tourner dedans.
    const dome = _mesh(new THREE.SphereGeometry(0.98, 40, 20, Math.PI * 0.95, Math.PI * 1.1, 0, Math.PI / 2), new THREE.MeshToonMaterial({ color: '#4338A8', gradientMap: _grad, side: THREE.DoubleSide }), 0, 0.14, 0);
    dome.castShadow = false;
    g.add(dome);
    for (let i = 0; i < 16; i++) {
      const a = Math.PI * (1.03 + (i * 0.618 % 1) * 0.94), e = 0.25 + (i * 0.37 % 1) * 0.95;
      const s = _mesh(new THREE.SphereGeometry(0.014 + (i % 3) * 0.006, 8, 6), _glow('#FFF3C8'), Math.cos(a) * Math.cos(e) * 0.93, 0.14 + Math.sin(e) * 0.93, Math.sin(a) * Math.cos(e) * 0.93);
      s.castShadow = false;
      g.add(s);
    }
    g.add(cyl(0.025, 0.04, 0.42, CREAM, 0, 0.17, 0), ball(0.17, _glow('#FFD76A'), 0, 0.68, 0));
    const orb = [[0.36, ball(0.065, '#FF8E6B'), 1], [0.55, ringed(0.1, '#B98AFF', '#FFD0EE'), 0.62], [0.76, ball(0.085, '#5CC98A'), 0.4]].map(([r, m, w], i) => {
      const line = _mesh(new THREE.TorusGeometry(r, 0.006, 6, 60), _glow('#9FD8FF'), 0, 0.68, 0);
      line.rotation.x = Math.PI / 2; line.castShadow = false;
      g.add(line, m);
      return { r, m, w, a: i * 2.2 + 0.6 };
    });
    [[-1.2, 0.35, '#FFB84A'], [1.2, 0.3, '#FF7AB8'], [-0.95, 0.85, '#B98AFF'], [1.0, 0.8, '#FFE27A']].forEach(([x, z, c]) => g.add(ball(0.11, c, x, 0.1, z)));
    return { g, anim: t => orb.forEach(({ r, m, w, a }) => m.position.set(Math.cos(a + t * w) * r, 0.68, Math.sin(a + t * w) * r)) };
  },
  island() {
    const g = group(0, 0, 0, ...strata(1), slab(1.49, 0.12, SEA, -0.24, 1), ...contours('#4A62E0', '#4FE0C8', 1, 1.44, 4), slab(1.02, 0.1, CREAM, -0.06, 2), slab(0.84, 0.05, '#7FDDB4', 0.03, 2.4, 0.06, -0.1), slab(0.7, 0.05, '#5CD0A0', 0.06, 2.7, 0.08, -0.14));
    g.add(_mesh(new THREE.CylinderGeometry(0.14, 0.52, 0.72, 24), '#A8627A', 0.3, 0.46, -0.32), _mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.06, 24), _glow('#FF8A4A'), 0.3, 0.81, -0.32));
    g.add(palm(-0.55, -0.15, 0.95, -0.22), palm(-0.25, 0.32, 0.7, 0.2));
    const radio = group(0.48, 0.02, 0.62, box(0.34, 0.24, 0.16, '#FF8E6B', 0, 0, 0, 0.06), cyl(0.06, 0.06, 0.02, CREAM, 0, 0.12, 0.08), cyl(0.01, 0.01, 0.3, INK, 0.12, 0.23, 0));
    radio.children[1].rotation.x = Math.PI / 2;
    radio.rotation.y = -0.35;
    g.add(radio);
    const smoke = cloud(0.3, 1.1, -0.32, 0.45, '#FFD9E6');
    g.add(smoke);
    return { g, anim: t => { smoke.position.y = 1.12 + Math.sin(t * 0.8) * 0.05; smoke.rotation.y = t * 0.2; } };
  },
  desert() {
    const g = group(0, 0, 0, ...ground('#FFD25E', '#FFDF86', 4));
    [[-0.8, -0.55, 0.62, 0.42, '#FFC23E'], [0.75, -0.7, 0.55, 0.32, '#FFCB52'], [-0.95, 0.35, 0.36, 0.2, '#FFCB52']].forEach(([x, z, r, h, c]) => {
      const d = ball(r, c, x, 0, z); d.scale.y = h / r; g.add(d);
    });
    g.add(slab(0.5, 0.08, CREAM, 0.03, 1, 0.2, 0.42), slab(0.4, 0.06, '#4FD0E8', 0.07, 1.4, 0.2, 0.42));
    for (const [x, z, h] of [[-0.3, 0.1, 0.85], [0.72, 0.15, 0.68]]) {
      const top = ball(0.36, '#3FAE78', x, h, z), t2 = ball(0.22, '#5CC98A', x + 0.2, h - 0.14, z + 0.08);
      top.scale.y = t2.scale.y = 0.28;
      g.add(cyl(0.035, 0.06, h, '#8A5A48', x, 0, z), top, t2);
    }
    g.add(cyl(0.09, 0.14, 1.2, WHITE, 0.35, 0, -0.72), cyl(0.15, 0.15, 0.06, '#FF8E6B', 0.35, 1.2, -0.72), ball(0.1, '#FF8E6B', 0.35, 1.3, -0.72));
    const c = '#4CBF86';
    g.add(cyl(0.065, 0.075, 0.42, c, -0.72, 0, 0.72), ball(0.065, c, -0.72, 0.42, 0.72), cyl(0.045, 0.045, 0.16, c, -0.88, 0.2, 0.72), ball(0.045, c, -0.88, 0.36, 0.72), box(0.16, 0.08, 0.08, c, -0.81, 0.16, 0.72));
    return { g };
  },
  city() {
    const g = group(0, 0, 0, ...ground('#9A5BE8', '#6A3CB8', 5));
    [[-0.75, -0.45, 0.42, 1.25, '#FF9A6B'], [-0.25, -0.75, 0.4, 1.6, '#C95BD8'], [0.28, -0.68, 0.38, 1.05, '#FF7AB8'], [0.78, -0.42, 0.42, 1.4, '#FF9A6B']].forEach(([x, z, w, h, c], i) => {
      g.add(box(w, h, w, c, x, 0, z, 0.08));
      for (let y = 0.2; y < h - 0.12; y += 0.19) for (const dx of [-0.1, 0.1]) if ((i * 3 + Math.round(y * 10) + (dx > 0)) % 3) g.add(box(0.1, 0.08, 0.02, _glow('#FFE9A0'), x + dx, y, z + w / 2, 0.01));
    });
    g.add(box(0.12, 0.5, 0.06, _glow('#5AF0FF'), -0.42, 0.75, -0.2, 0.03), box(0.12, 0.38, 0.06, _glow('#FF5FC8'), 1.03, 0.65, -0.2, 0.03));
    g.add(group(0.05, 0.05, 0.15, box(0.72, 0.38, 0.46, INK, 0, 0, 0), box(0.92, 0.1, 0.64, '#FFB347', 0, 0.38, 0), box(0.62, 0.09, 0.42, '#FFB347', 0, 0.47, 0), box(0.18, 0.28, 0.03, _glow('#FFD98A'), 0, 0, 0.23, 0.02),
      ball(0.06, _glow('#FF6A5A'), -0.36, 0.28, 0.3), ball(0.06, _glow('#FF6A5A'), 0.36, 0.28, 0.3)));
    g.add(tree(-0.85, 0.45, 0.85, '#FFB3D6'), tree(0.95, 0.42, 0.72, '#FFC8E2'));
    return { g };
  },
  antenna() {
    const g = group(0, 0, 0, ...strata(0), slab(1.49, 0.12, '#8FA6DC', -0.24, 0), ...contours('#B8CCEC', WHITE, 0));
    g.add(cyl(0.2, 0.32, 0.38, '#8FA6DC', 0, 0.04, 0), ball(0.17, '#8FA6DC', 0, 0.46, 0));
    const bowl = _mesh(new THREE.SphereGeometry(0.98, 44, 16, 0, Math.PI * 2, 0, 0.92), new THREE.MeshToonMaterial({ color: WHITE, gradientMap: _grad, side: THREE.DoubleSide }));
    bowl.rotation.x = Math.PI; bowl.position.y = 0.98;
    const tip = ball(0.075, _glow('#FF8E6B'), 0, 0.78, 0);
    const head = group(0, 0.56, 0, bowl, cyl(0.02, 0.02, 0.76, INK, 0, 0, 0), tip);
    const waves = [0, 1, 2].map(() => {
      const w = _mesh(new THREE.TorusGeometry(0.2, 0.02, 8, 40), new THREE.MeshBasicMaterial({ color: '#AAEEFF', transparent: true }));
      w.rotation.x = Math.PI / 2; w.castShadow = false;
      head.add(w);
      return w;
    });
    head.rotation.set(0.5, 0, -0.32);
    g.add(head);
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + 0.2; g.add(cyl(0.03, 0.04, 0.26, INK, Math.cos(a) * 1.2, -0.04, Math.sin(a) * 1.2), ball(0.055, _glow('#7FE3FF'), Math.cos(a) * 1.2, 0.26, Math.sin(a) * 1.2)); }
    return { g, anim: t => { head.rotation.z = -0.32 + Math.sin(t * 0.5) * 0.12; waves.forEach((w, i) => { const u = (t * 0.45 + i / 3) % 1; w.position.y = 0.8 + u * 0.75; w.scale.setScalar(0.5 + u * 1.6); w.material.opacity = 1 - u; }); } };
  },
  // Le hangar : l'île en carton à gauche, la Prime Arena à droite, le grill au-dessus, les gradins rouges devant.
  plateau() {
    const DARK = '#2A2838', g = group(0, 0, 0, ...strata(2), slab(1.49, 0.12, '#5A5670', -0.24, 2), ...contours('#3A384C', '#474560', 2, 1.42, 3));
    // Toile peinte courbe : couchant, volcan, soleil, mer.
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 300;
    const x = cv.getContext('2d'), sky = x.createLinearGradient(0, 0, 0, 200);
    sky.addColorStop(0, '#7A2A9A'); sky.addColorStop(0.5, '#F0468A'); sky.addColorStop(1, '#FFB040');
    x.fillStyle = sky; x.fillRect(0, 0, 512, 300);
    x.fillStyle = '#FFE070'; x.beginPath(); x.arc(345, 165, 62, 0, 7); x.fill();
    x.fillStyle = '#F98A50'; for (let k = 0; k < 4; k++) x.fillRect(275, 150 + k * 15, 140, 3 + k);
    x.fillStyle = '#4A2A78'; x.beginPath(); x.moveTo(40, 210); x.lineTo(140, 78); x.lineTo(180, 78); x.lineTo(285, 210); x.fill();
    x.fillStyle = '#FF6A3A'; x.beginPath(); x.moveTo(140, 78); x.lineTo(180, 78); x.lineTo(172, 100); x.lineTo(160, 88); x.lineTo(150, 104); x.fill();
    x.fillStyle = '#2FC4C4'; x.fillRect(0, 200, 512, 100);
    x.fillStyle = '#7FE6DC'; for (let k = 0; k < 16; k++) x.fillRect(k * 83 % 480, 214 + k % 5 * 16, 38, 4);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping; tex.repeat.x = -1;   // vue par l'intérieur du cylindre
    const arc = [Math.PI - 0.62, 1.24], cloth = _mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.86, 30, 1, true, ...arc), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide }), 0, 0.5, 0.55);
    const back = _mesh(new THREE.CylinderGeometry(1.01, 1.01, 0.88, 30, 1, true, ...arc), '#C8A070', 0, 0.5, 0.55);
    const strip = (z, y) => { const w = group(0, y, z); for (let k = -5; k <= 5; k++) { const b = cyl(0.062, 0.062, 0.02, k & 1 ? '#7FE6DC' : '#2FC4C4', 0, 0, 0); b.rotation.x = Math.PI / 2; b.position.set(k * 0.105, 0, -Math.abs(k) * 0.012); w.add(b); } return w; };
    const pole = (px, pz) => group(px, 0.06, pz, ball(0.07, '#D8527A', 0, 0.09, 0), ball(0.075, '#E8944A', 0, 0.21, 0), ball(0.07, '#8A5AC8', 0, 0.33, 0), ball(0.06, '#4CBF86', 0, 0.43, 0));
    const hut = group(-0.3, 0.06, -0.12, cyl(0.17, 0.17, 0.24, '#E8B85A', 0, 0, 0), _mesh(new THREE.ConeGeometry(0.27, 0.26, 20), '#D89A3A', 0, 0.36, 0), box(0.12, 0.17, 0.03, DARK, 0.02, 0, 0.165, 0.02));
    const pool = _mesh(new THREE.TorusGeometry(0.12, 0.035, 10, 26), '#F4F1EA', 0.2, 0.1, 0.3); pool.rotation.x = Math.PI / 2;
    const neck = _mesh(new THREE.TorusGeometry(0.045, 0.013, 8, 16, 4), '#FF7AB8', 0.22, 0.2, 0.3);
    const p1 = palm(-0.56, 0.02, 0.62, -0.08), p2 = palm(0.55, -0.12, 0.62, 0.08);
    p1.scale.setScalar(0.62); p2.scale.setScalar(0.62);
    const set = group(-0.66, 0, -0.16, slab(0.62, 0.07, '#E4BC78', 0.0, 1), cloth, back, hut, pole(0.24, -0.1), pool, cyl(0.1, 0.1, 0.02, '#2FA8D8', 0.2, 0.07, 0.3), ball(0.055, '#FF7AB8', 0.19, 0.13, 0.3), neck, p1, p2, strip(0.68, 0.06), strip(0.74, 0.04));
    cloth.position.z = back.position.z = 0.5;
    set.rotation.y = 0.3; set.scale.setScalar(0.95);
    g.add(set);
    // La Prime Arena : estrade au liseré rose, mur de LED, colonnes cyan, table en arc, présentateur.
    const rim = _mesh(new THREE.TorusGeometry(0.5, 0.014, 8, 50), _glow('#FF4F9A'), 0, 0.19, 0); rim.rotation.x = Math.PI / 2; rim.castShadow = false;
    const wall = box(0.86, 0.56, 0.05, '#3A3458', 0, 0.2, -0.42, 0.02), leds = new THREE.InstancedMesh(new THREE.CircleGeometry(0.014, 8), new THREE.MeshBasicMaterial(), 18 * 11), m4 = new THREE.Matrix4(), col = new THREE.Color();
    const table = _mesh(new THREE.TorusGeometry(0.32, 0.075, 4, 30, Math.PI * 0.8), '#F4EEE6', 0, 0.3, -0.14); table.rotation.set(Math.PI / 2, 0, Math.PI * 0.1); table.scale.z = 1.5;
    const front = _mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.13, 30, 1, true, -Math.PI * 0.38, Math.PI * 0.76), new THREE.MeshBasicMaterial({ color: '#FF9A4A', side: THREE.DoubleSide }), 0, 0.27, -0.14);
    const host = group(0, 0.27, -0.16, box(0.13, 0.2, 0.09, '#1C1A28', 0, 0, 0, 0.04), box(0.2, 0.16, 0.13, '#3A3648', 0, 0.21, 0, 0.035), box(0.15, 0.11, 0.02, _glow('#7FE3FF'), 0, 0.235, 0.065, 0.02), ball(0.011, '#17141F', -0.035, 0.3, 0.078), ball(0.011, '#17141F', 0.035, 0.3, 0.078));
    const arena = group(0.68, 0, -0.2, cyl(0.54, 0.6, 0.1, '#23213A', 0, 0.03, 0), cyl(0.48, 0.5, 0.06, '#2E2B4C', 0, 0.13, 0), rim, wall, leds, table, front, host);
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) arena.add(box(0.065, 0.085, 0.06, _glow(k % 2 ? '#2FD0C8' : '#7FF0E4'), s * 0.49, 0.16 + k * 0.1, -0.4, 0.015));
    leds.position.set(0, 0.49, -0.39);
    for (let k = 0; k < 198; k++) leds.setMatrixAt(k, m4.makeTranslation((k % 18 - 8.5) * 0.046, ((k / 18 | 0) - 5) * 0.046, 0));
    arena.rotation.y = -0.3;
    g.add(arena);
    // Le grill et ses projecteurs ; deux faisceaux qui balaient.
    for (const [px, pz] of [[-1.18, -0.55], [1.18, -0.55], [-1.12, 0.45], [1.12, 0.45]]) g.add(cyl(0.018, 0.018, 1.3, '#5A5670', px, 0, pz));
    for (const pz of [-0.55, 0.45]) g.add(box(2.4, 0.035, 0.035, '#5A5670', 0, 1.29, pz, 0.01));
    for (const px of [-0.75, 0, 0.75]) g.add(box(0.03, 0.03, 1.02, '#5A5670', px, 1.29, -0.05, 0.01), cyl(0.05, 0.032, 0.07, '#5A5670', px, 1.2, 0.45), ball(0.03, _glow('#FFF0C0'), px, 1.2, 0.45));
    const beams = [[-0.75, '#FFC060'], [0.75, '#FF6AB0']].map(([px, c]) => {
      const b = _mesh(new THREE.ConeGeometry(0.24, 1.12, 28, 1, true).translate(0, -0.56, 0), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), px, 1.2, 0.42);
      b.castShadow = b.receiveShadow = false; b.rotation.x = 0.36; g.add(b);
      return b;
    });
    // Gradins et caméra.
    const seat = new RoundedBoxGeometry(0.095, 0.09, 0.08, 2, 0.02), seats = new THREE.InstancedMesh(seat, _mat('#D8304A'), 28), sb = new THREE.InstancedMesh(new RoundedBoxGeometry(0.095, 0.12, 0.025, 2, 0.01), _mat('#B0203A'), 28);
    for (let k = 0; k < 28; k++) {
      const c = k % 14, r = k / 14 | 0, sx = (c - 6.5) * 0.105 + (c > 6 ? 0.08 : -0.08), sz = 0.94 + r * 0.15;
      seats.setMatrixAt(k, m4.makeTranslation(sx, 0.09 + r * 0.05, sz)); sb.setMatrixAt(k, m4.makeTranslation(sx, 0.17 + r * 0.05, sz + 0.045));
    }
    seats.castShadow = sb.castShadow = true;
    g.add(seats, sb);
    const tv = group(0.02, 0.03, 0.42, cyl(0.02, 0.085, 0.26, '#17141F', 0, 0, 0), box(0.13, 0.14, 0.22, '#4A4660', 0, 0.25, 0, 0.03), box(0.08, 0.08, 0.1, '#17141F', 0, 0.28, -0.15, 0.02), ball(0.02, _glow('#FF3A3A'), 0, 0.41, 0.03));
    tv.rotation.y = 0.75;
    g.add(tv);
    return { g, anim: t => {
      beams.forEach((b, i) => { b.rotation.z = Math.sin(t * 0.9 + i * 2) * 0.3; });
      for (let k = 0; k < 198; k++) { const u = 0.5 + 0.5 * Math.sin(k % 18 * 0.5 + t * 2 - (k / 18 | 0) * 0.7); leds.setColorAt(k, col.setRGB(0.35 + u * 0.65, 0.25 + u * 0.35, 0.95)); }
      leds.instanceColor.needsUpdate = true;
    } };
  },
  testbed() {
    const g = group(0, 0, 0, ...strata(3), slab(1.49, 0.12, CREAM, -0.24, 3), ...contours('#FF8AB8', '#FFC0D8', 3));
    ['#FF5A5A', '#FFE27A', '#6A9AFF', '#6AE08A'].forEach((c, i) => { const d = droid((i - 1.5) * 0.48, 0.03, i % 2 * 0.3 - 0.1, c); d.scale.setScalar(1.7); g.add(d); });
    return { g };
  },
};

// canvas : placé par la fiche. show(slug) change de diorama et relance la boucle.
export function makeDiorama(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = !isLite();
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(28.5, 1, 0.1, 30);
  cam.position.set(0, 3.6, 7.6);
  cam.lookAt(0, 0.36, 0);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.5);
  sun.position.set(-3, 5.5, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 1, far: 14 });
  sun.shadow.normalBias = 0.03;
  scene.add(sun, new THREE.HemisphereLight(0xfff0ff, 0xb8a0e0, 1.5));

  const built = new Map();
  let cur = null, raf = 0, t0 = 0;
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(isLite() ? 1 : Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }
  new ResizeObserver(size).observe(canvas);
  function frame(now) {
    if (!canvas.offsetParent && !canvas.getClientRects().length) { raf = 0; return; }
    const t = now / 1000, u = Math.min(1, (now - t0) / 380);
    // Arrivée : le diorama gonfle, dépasse un peu et se pose.
    cur.g.scale.setScalar(isLite() ? 1 : 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2);
    cur.g.rotation.y = isLite() ? -0.25 : -0.2 + Math.sin(t * 0.35) * 0.3;
    cur.anim?.(t);
    renderer.render(scene, cam);
    raf = requestAnimationFrame(frame);
  }
  return {
    show(slug) {
      if (!BUILD[slug]) return;
      if (!built.has(slug)) { const d = BUILD[slug](); built.set(slug, d); scene.add(d.g); }
      const next = built.get(slug);
      if (next !== cur) { if (cur) cur.g.visible = false; cur = next; cur.g.visible = true; t0 = performance.now(); }
      size();
      if (!raf) raf = requestAnimationFrame(frame);
    },
  };
}
