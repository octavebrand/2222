// Costumes de la sonde (orb.js), façon Isaac : chaque objet possédé l'habille, on
// finit la partie en voyant son build. Validés sur une board le 24/10 (claude.ai/
// artifact/4ESePruvYBUnC1ATfrQUH9), dont ce code est repris tel quel ; les 31 de la phase 6 le 02/11.
//
// Repère : rayon de la coque = 1 (orb.js met le tout à l'échelle), -Z = vers où l'on
// vise, +Z = côté joueur (on voit la sonde de dos, d'un peu au-dessus), +Y = haut.
// Un costume est rangé dans une zone ; plusieurs costumes d'une même zone se répartissent
// (dress), sauf coque et cœur où le dernier ramassé remplace le précédent. Les pièces
// d'un ensemble lisent les autres (has) : soleil + lune font l'éclipse, trois écailles le Dragon.
// Pièces répétées : un InstancedMesh par costume (instanced), une passe de dessin chacun.
import * as THREE from 'three';
import { swarmLocks, snowLocks } from './effects.js';

const T = THREE;
const IVORY = 0xFFF5E4;
const V = (x, y, z) => new T.Vector3(x, y, z);
const M = (g, m) => new T.Mesh(g, m);
const G = (...c) => { const g = new T.Group(); c.forEach(x => g.add(x)); return g; };
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const mat = {
  b: (c, o = {}) => new T.MeshBasicMaterial({ color: c, ...o }),
  l: (c, o = {}) => new T.MeshLambertMaterial({ color: c, flatShading: true, ...o }),
  glass: (c, op) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false }),
  add: (c, op = .8, o = {}) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: T.AdditiveBlending, depthWrite: false, ...o }),
};
// Segment conique entre deux points.
function seg(a, b, r0, r1, m) {
  const d = new T.Vector3().subVectors(b, a), len = d.length();
  const mesh = M(new T.CylinderGeometry(r1, r0, len, 8), m);
  mesh.position.copy(a).addScaledVector(d, .5);
  mesh.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return mesh;
}
function taper(pts, r0, r1, m) {
  const g = new T.Group(), n = pts.length - 1;
  for (let k = 0; k < n; k++) {
    const ra = r0 + (r1 - r0) * k / n, rb = r0 + (r1 - r0) * (k + 1) / n;
    g.add(seg(pts[k], pts[k + 1], ra, rb, m));
    g.add(at(M(new T.SphereGeometry(rb, 8, 6), m), pts[k + 1].x, pts[k + 1].y, pts[k + 1].z));
  }
  return g;
}
// Bosselage stable : un même sommet (dupliqué entre faces) reçoit le même décalage.
function jitter(geo, amt, seed = 1) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h = Math.sin(x * 12.9898 * seed + y * 78.233 + z * 37.719) * 43758.5453;
    const f = 1 + amt * ((h - Math.floor(h)) - .5) * 2;
    p.setXYZ(i, x * f, y * f, z * f);
  }
  geo.computeVertexNormals();
  return geo;
}
// Œil : iris tourné vers dir. Vu de dos et d'au-dessus (19°), un iris tourné vers l'avant
// est caché : par défaut il regarde presque vers le haut, à peine vers l'avant.
function eye(r, iris, dir = [0, 1, -.1], sclera = 0xFFFFFF) {
  const g = G(M(new T.SphereGeometry(r, 20, 14), mat.l(sclera)));
  const holder = new T.Group();
  holder.add(at(M(new T.CircleGeometry(r * .56, 20), mat.b(iris)), 0, 0, r * 1.002));
  holder.add(at(M(new T.CircleGeometry(r * .25, 16), mat.b(0x0A0A12)), 0, 0, r * 1.006));
  holder.quaternion.setFromUnitVectors(V(0, 0, 1), V(...dir).normalize());
  g.add(holder);
  return g;
}
// Calotte sphérique posée sur la coque (rayon r, demi-angle ang), centrée sur dir.
// phi : [début, longueur] pour n'en garder qu'une part (paupière).
function cap(r, ang, col, dir, phi = [0, Math.PI * 2]) {
  const m = M(new T.SphereGeometry(r, 28, 8, phi[0], phi[1], 0, ang), mat.b(col));
  m.quaternion.setFromUnitVectors(V(0, 1, 0), V(...dir).normalize());
  return m;
}
// Œil peint à fleur de coque, sur le haut du dos : une « boule posée sur la tête » ne
// se lisait pas comme un regard (retour du 24/10).
function flushEye(dir, size, sclera, iris, irisK = .55, pupilK = .25) {
  const d = V(...dir).normalize(), gleam = d.clone().add(V(-.07, .07, 0)).normalize();
  return G(cap(1.012, size, sclera, dir), cap(1.018, size * irisK, iris, dir), cap(1.024, size * pupilK, 0x0A0A12, dir),
    cap(1.03, size * .12, 0xFFFFFF, gleam.toArray()));
}

// Boule de couleur dans la sonde, dessinée après la coque : sinon l'ivoire la délave
// (la boule noire sortait grise).
function innerBall(col) { const h = M(new T.SphereGeometry(.55, 20, 14), mat.b(col, { transparent: true })); h.renderOrder = 1; return h; }

// Pièces répétées d'un costume en un seul InstancedMesh : place(i, obj) positionne la i-ème.
function instanced(geo, m, n, place) {
  const im = new T.InstancedMesh(geo, m, n), d = new T.Object3D();
  for (let i = 0; i < n; i++) { d.position.set(0, 0, 0); d.quaternion.identity(); d.scale.setScalar(1); place(i, d); d.updateMatrix(); im.setMatrixAt(i, d.matrix); }
  return im;
}
// Éclipse (soleil + lune) : disque noir et couronne dorée derrière la sonde, centrés sur l'axe
// de la caméra (elle est vue d'environ 19° au-dessus) et tournés vers elle.
function eclipse(P) {
  const disk = M(new T.CircleGeometry(1.15, 40), mat.b(0x05040A));
  const corona = at(M(new T.RingGeometry(1.15, 1.6, 48), mat.add(0xFFC23A, .7, { side: T.DoubleSide })), 0, 0, -.02);
  const g = G(disk, corona); g.position.set(0, -.22, -.65); g.rotation.x = -.33; P.g.add(g);
  return { o: G(), tick: (t, b) => { corona.scale.setScalar(1 + .06 * Math.sin(t * 3) + .08 * b); } };
}
// Une bande d'écailles entre deux angles depuis le pôle. top : celle qui porte la transformation
// quand les trois écailles du Dragon sont réunies (cornes, lueur sur le tempo).
function scaleBand(has, [th0, th1], col, top = false) {
  const dragon = has('scaleRed') && has('scaleGold') && has('scaleJade');
  const spots = [];
  for (let th = th0 + .14; th < th1; th += .28) {
    const n = Math.max(5, Math.round(Math.PI * 2 * Math.sin(th) / .3));
    for (let k = 0; k < n; k++) spots.push([th, (k + (Math.round(th / .28) % 2) * .5) / n * Math.PI * 2]);
  }
  const m = mat.l(col, { emissive: 0x000000 });
  const g = G(instanced(new T.SphereGeometry(.17, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), m, spots.length, (i, d) => {
    const [th, ph] = spots[i], out = V(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
    d.position.copy(out).multiplyScalar(.98); d.quaternion.setFromUnitVectors(V(0, 1, 0), out); d.scale.set(1, .4, 1.25);
  }));
  if (dragon && top) {
    const horn = mat.l(0x2A1A10);
    [-1, 1].forEach(s => g.add(taper([V(s * .45, .8, .1), V(s * .6, 1.15, .25), V(s * .62, 1.45, .55), V(s * .55, 1.6, .85)], .14, .03, horn)));
  }
  return { o: g, tick: dragon ? (t, b) => m.emissive.setRGB(.35 * b + .1, .05 * b, 0) : null };
}

// ── LES COSTUMES ─────────────────────────────────────────────────────────────
// Repère de la sonde : rayon 1, -Z = vers où l'on vise, +Z = côté joueur (on la voit de dos), +Y = haut.
export const COST = {
  // Coque
  lava: { zone: 'coque', look: 'Coque de basalte sombre, fissures orange qui rougeoient au rythme.', build() {
    const s = M(jitter(new T.IcosahedronGeometry(1, 2), .06, 1), mat.l(0x2A1612));
    const cr = new T.LineSegments(new T.EdgesGeometry(jitter(new T.IcosahedronGeometry(1.015, 1), .06, 1)), new T.LineBasicMaterial({ color: 0xFF5522 }));
    return { o: G(s, cr), tick: (t, b) => cr.material.color.setHSL(.04, 1, .42 + .22 * b) };
  } },
  glass: { zone: 'coque', look: 'Coque de verre presque invisible avec un reflet ; le noyau devient bleuté.', build({ P }) {
    const g = G(M(new T.SphereGeometry(1, 28, 18), mat.glass(0xBFEFFF, .16)),
      M(new T.SphereGeometry(1.06, 28, 18), new T.MeshBasicMaterial({ color: 0x9FE8FF, transparent: true, opacity: .2, side: T.BackSide, blending: T.AdditiveBlending, depthWrite: false })));
    const hl = at(M(new T.SphereGeometry(.22, 12, 8), mat.glass(0xFFFFFF, .85)), -.42, .5, .74);
    hl.scale.set(1, .55, .3); hl.rotation.z = .6; g.add(hl);
    P.core.material.color.set(0xBFEFFF);
    return { o: g };
  } },
  stone: { zone: 'coque', look: 'Coque de pierre grise taillée à grandes facettes, opaque et lourde.', build() {
    return { o: M(jitter(new T.IcosahedronGeometry(1.04, 0), .12, 3), mat.l(0x8A8A8A)) };
  } },
  coco: { zone: 'coque', look: 'La sonde devient une noix de coco : coque brune et fibres hirsutes.', build() {
    const pts = [];
    for (let k = 0; k < 260; k++) {
      const v = new T.Vector3().randomDirection();
      const b = v.clone().multiplyScalar(1.12 + Math.random() * .12).add(new T.Vector3().randomDirection().multiplyScalar(.06));
      pts.push(v.x, v.y, v.z, b.x, b.y, b.z);
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    return { o: G(M(new T.SphereGeometry(1, 20, 14), mat.l(0x6B4423)), new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0xA0703F }))) };
  } },
  frost: { zone: 'coque', look: 'Coque givrée bleu pâle, hérissée de cristaux de glace.', build() {
    const g = G(M(new T.SphereGeometry(1, 24, 16), mat.glass(0xDFF4FF, .55)));
    [[0, 1, 0], [.8, .5, .3], [-.7, .6, -.2], [.3, .2, .95], [-.5, -.3, .8], [.9, -.4, -.3], [-.9, -.2, -.5], [.2, -.9, .4], [0, .4, -.95]].forEach(d => {
      const v = V(...d).normalize();
      const c = M(new T.OctahedronGeometry(.3, 0), mat.l(0xBFE4FF, { emissive: 0x335577 }));
      c.scale.set(.45, 1.4, .45); c.position.copy(v).multiplyScalar(1.05); c.quaternion.setFromUnitVectors(V(0, 1, 0), v);
      g.add(c);
    });
    return { o: g };
  } },
  venom: { zone: 'coque', look: 'Coque verte translucide, un liquide qui ballotte dedans ; des gouttes tombent.', build() {
    const liq = M(new T.SphereGeometry(.82, 20, 14), mat.glass(0x2FBF55, .75));
    const shell = M(new T.SphereGeometry(1, 24, 16), mat.glass(0x7CFF8A, .35));
    const drops = [0, 1, 2].map(() => M(new T.SphereGeometry(.09, 8, 6), mat.b(0x7CFF8A, { transparent: true })));
    return { o: G(liq, shell, ...drops), tick: t => {
      liq.scale.set(1 + .05 * Math.sin(t * 3), 1 - .06 * Math.sin(t * 3), 1 + .04 * Math.cos(t * 2.3));
      drops.forEach((d, k) => { const u = (t * .7 + k / 3) % 1; d.position.set((k - 1) * .3, -.95 - u * 1.3, .1); d.scale.set(1, 1 + u, 1); d.material.opacity = 1 - u; });
    } };
  } },
  // Cœur
  heart: { zone: 'coeur', look: 'Une boule rose à l’intérieur de la sonde, qui bat au tempo.', build() {
    const h = innerBall(0xFF7FB0);
    return { o: h, tick: (t, b) => h.scale.setScalar(1 + .16 * b) };
  } },
  cracked: { zone: 'coeur', cursed: true, look: 'Une boule noire à l’intérieur de la sonde, au battement irrégulier.', build() {
    const h = innerBall(0x0E0A12);
    return { o: h, tick: t => h.scale.setScalar(1 + .14 * Math.pow(Math.max(0, Math.sin(t * 5.3) * Math.sin(t * 1.7)), 4)) };
  } },
  pearl: { zone: 'coeur', look: 'Noyau de perle irisée, et une coque filaire façon Rez qui tourne autour.', build() {
    const p = M(new T.SphereGeometry(.5, 24, 16), mat.b(0xF6E7FF));
    const w = new T.LineSegments(new T.EdgesGeometry(new T.IcosahedronGeometry(1.3, 0)), new T.LineBasicMaterial({ color: 0xD9B8FF }));
    return { o: G(p, w), tick: t => { p.material.color.setHSL((t * .15) % 1, .6, .86); w.rotation.set(t * .4, t * .6, 0); } };
  } },
  // Yeux
  owl: { zone: 'yeux', look: 'Deux grands yeux de chouette, iris ambre cerclés de brun, à fleur de coque.', build() {
    return { o: G(...[-1, 1].map(s => flushEye([s * .42, .7, .58], .36, 0x5A4020, 0xF2A93B, .78, .38))) };
  } },
  cyclops: { zone: 'yeux', look: 'Un grand œil unique, iris rouge, ouvert sur le haut du dos.', build() {
    return { o: flushEye([0, .75, .66], .55, 0xFFFFFF, 0xE03030) };
  } },
  jinx: { zone: 'yeux', cursed: true, look: 'Un œil violet sombre à demi fermé sur le haut du dos, d’où monte une fumée.', build() {
    const dir = [0, .72, .69];
    const g = G(flushEye(dir, .42, 0x3A1F4A, 0xB8FF3A, .5, .2), cap(1.034, .45, 0x24102E, dir, [Math.PI, Math.PI]));
    const smoke = [0, 1, 2, 3].map(() => { const s = M(new T.SphereGeometry(.16, 8, 6), mat.glass(0x5A3A6A, .35)); g.add(s); return s; });
    return { o: g, tick: t => smoke.forEach((s, k) => { const u = (t * .4 + k / 4) % 1; s.position.set(Math.cos(k * 1.7) * .35, .9 + u * .9, .4 + Math.sin(k * 1.7) * .3); s.scale.setScalar(.6 + u); s.material.opacity = .4 * (1 - u); }) };
  } },
  // Dessus
  fin: { zone: 'dessus', look: 'Un aileron de requin dressé sur le dessus, pointe vers l’arrière.', build() {
    const s = new T.Shape(); s.moveTo(-.55, 0); s.quadraticCurveTo(-.05, .45, .45, 1.05); s.quadraticCurveTo(.25, .45, .55, 0); s.lineTo(-.55, 0);
    const geo = new T.ExtrudeGeometry(s, { depth: .08, bevelEnabled: true, bevelSize: .025, bevelThickness: .025, bevelSegments: 1 }); geo.translate(0, 0, -.04);
    const m = M(geo, mat.l(0xB7C9D6)); m.rotation.y = -Math.PI / 2; m.position.y = .8;
    return { o: m };
  } },
  sap: { zone: 'dessus', look: 'Une jeune pousse à deux feuilles sort du sommet et se balance.', build() {
    const m = mat.l(0x6FCF5A);
    const g = G(taper([V(0, .85, 0), V(.02, 1.15, 0), V(.06, 1.4, .03)], .07, .04, m));
    [1, -1].forEach(s => { const l = M(new T.SphereGeometry(.3, 12, 8), m); l.scale.set(1, .12, .42); l.position.set(.06 + s * .26, 1.42, .03); l.rotation.z = s * .45; g.add(l); });
    return { o: g, tick: t => { g.rotation.z = Math.sin(t * 1.6) * .12; } };
  } },
  spore: { zone: 'dessus', look: 'Un chapeau de champignon vert pâle à pois ; des spores s’en échappent.', build() {
    const cap = M(new T.SphereGeometry(.75, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat.l(0x9AE86B)); cap.scale.set(1, .6, 1); cap.position.y = .82;
    const under = M(new T.CircleGeometry(.75, 24), mat.l(0xE8F5D0, { side: T.DoubleSide })); under.rotation.x = Math.PI / 2; under.position.y = .82;
    const g = G(cap, under);
    [[.5, .4], [.9, 1.9], [.7, 3.3], [1.1, 4.6], [.3, 5.5], [1.15, .9]].forEach(([th, ph]) =>
      g.add(at(M(new T.SphereGeometry(.08, 8, 6), mat.b(0xFFFFFF)), Math.sin(th) * Math.cos(ph) * .75, Math.cos(th) * .45 + .82, Math.sin(th) * Math.sin(ph) * .75)));
    const sp = [0, 1, 2, 3, 4].map(() => { const s = M(new T.SphereGeometry(.05, 6, 4), mat.b(0xD8FFB8, { transparent: true })); g.add(s); return s; });
    return { o: g, tick: t => sp.forEach((s, k) => { const u = (t * .35 + k / 5) % 1; s.position.set(Math.cos(k * 1.3) * .45, 1.15 + u * 1.1, Math.sin(k * 1.3) * .4); s.material.opacity = 1 - u; }) };
  } },
  hawk: { zone: 'dessus', look: 'Un œil turquoise au bout d’une tige, qui regarde là où tu vises.', build() {
    const g = G(taper([V(0, .85, 0), V(0, 1.2, .05), V(0, 1.5, -.05)], .06, .045, mat.l(0x5FA8A6)));
    const e = eye(.24, 0x7FE3E0); e.position.set(0, 1.68, -.1); g.add(e);
    return { o: g, tick: t => { e.rotation.y = Math.sin(t * .8) * .25; } };
  } },
  bone: { zone: 'dessus', look: 'Une corne d’os recourbée vers l’arrière.', build() {
    return { o: taper([V(0, .8, 0), V(0, 1.2, .08), V(0, 1.5, .3), V(0, 1.65, .6)], .2, .04, mat.l(0xF2EEDD)) };
  } },
  flint: { zone: 'dessus', look: 'Une crête de trois éclats de silex taillé.', build() {
    const g = G();
    [-.35, 0, .35].forEach((z, k) => {
      const s = M(jitter(new T.OctahedronGeometry(.3, 0), .2, k + 2), mat.l(0xD9D2C0));
      s.scale.set(.35, 1.2 - .25 * Math.abs(k - 1), 1); s.position.set(0, .95 + (k === 1 ? .1 : 0), z); s.rotation.x = .25; g.add(s);
    });
    return { o: g };
  } },
  hydra: { zone: 'dessus', look: 'Trois petits cous de serpent roses qui ondulent.', build() {
    const m = mat.l(0xFF4FB0), g = G();
    const necks = [-1, 0, 1].map(i => {
      const balls = []; for (let k = 0; k < 7; k++) { const b = M(new T.SphereGeometry(.09 - .004 * k, 10, 8), m); g.add(b); balls.push(b); }
      const head = M(new T.SphereGeometry(.14, 12, 8), m); head.scale.set(1, .8, 1.3); g.add(head);
      return { i, balls, head };
    });
    return { o: g, tick: t => necks.forEach(({ i, balls, head }) => {
      let p; balls.forEach((b, k) => { const u = k / 6; b.position.set(i * .32 + Math.sin(t * 2.2 + k * .7 + i) * .14 * u, .85 + k * .13, Math.cos(t * 1.8 + k * .6 + i * 2) * .1 * u); p = b.position; });
      head.position.set(p.x, p.y + .12, p.z - .06);
    }) };
  } },
  buddy: { zone: 'dessus', look: 'Un petit totem tiki planté au sommet, qui te regarde.', build() {
    const g = G(at(M(new T.BoxGeometry(.42, .6, .36), mat.l(0x8A5A3A)), 0, 1.15, 0),
      at(M(new T.BoxGeometry(.46, .1, .4), mat.l(0xFF6FA8)), 0, 1.0, 0),
      at(M(new T.BoxGeometry(.5, .08, .42), mat.l(0x6A4028)), 0, 1.47, 0),
      at(M(new T.BoxGeometry(.22, .05, .02), mat.b(0x1A0E08)), 0, 1.08, .19));
    [-1, 1].forEach(s => g.add(at(M(new T.BoxGeometry(.1, .1, .02), mat.b(0xFFFFFF)), s * .1, 1.24, .19)));
    return { o: g };
  } },
  // Côtés
  feather: { zone: 'cotes', look: 'Deux ailes de plumes blanches qui battent doucement.', build() {
    const m = mat.l(0xFFFFFF), g = G();
    const wings = [-1, 1].map(s => {
      const p = new T.Group(); p.position.set(s * .85, .1, .1);
      for (let k = 0; k < 4; k++) { const f = M(new T.SphereGeometry(1, 10, 6), m); f.scale.set(.6 - .06 * k, .05, .15); f.position.set(s * (.5 + .05 * k), .1 - .13 * k, .05 * k); f.rotation.z = s * (.35 - .22 * k); p.add(f); }
      g.add(p); return { p, s };
    });
    return { o: g, tick: t => wings.forEach(({ p, s }) => { p.rotation.z = s * (.15 + .2 * Math.sin(t * 3)); }) };
  } },
  shield2: { zone: 'cotes', look: 'Deux plaques de bouclier hexagonales flottent de chaque côté.', build() {
    const g = G();
    const plates = [-1, 1].map(s => {
      const hex = M(new T.CylinderGeometry(.42, .42, .06, 6), mat.glass(0x88DDFF, .55));
      const p = G(hex, new T.LineSegments(new T.EdgesGeometry(hex.geometry), new T.LineBasicMaterial({ color: 0xDDF6FF })));
      p.rotation.z = Math.PI / 2; p.position.set(s * 1.55, 0, 0); g.add(p); return p;
    });
    return { o: g, tick: t => plates.forEach((p, k) => { p.position.y = Math.sin(t * 1.5 + k * 2) * .12; }) };
  } },
  // Dos
  twin: { zone: 'dos', look: 'Deux petites lames roses croisées dans le dos, côté joueur.', build() {
    const g = G();
    [-1, 1].forEach(s => {
      const b = G(M(new T.BoxGeometry(.08, .95, .025), mat.b(0xFF9ACD)), at(M(new T.BoxGeometry(.02, .95, .03), mat.b(0xFFFFFF)), .03, 0, 0),
        at(M(new T.BoxGeometry(.2, .05, .04), mat.l(0x6A3A50)), 0, -.38, 0));
      b.rotation.z = s * .75; b.position.set(0, .15, .99); g.add(b);
    });
    return { o: g };
  } },
  harpoon: { zone: 'dos', look: 'Un harpon traverse la sonde de part en part ; la corde pend à l’arrière.', build() {
    const g = G(), d = V(0, .35, -1).normalize();
    const a = d.clone().multiplyScalar(-1.7), b = d.clone().multiplyScalar(1.75);
    g.add(seg(a, b, .045, .045, mat.l(0x8A6440)));
    const head = M(new T.ConeGeometry(.12, .42, 6), mat.l(0x9FB4FF)); head.position.copy(b).addScaledVector(d, .2); head.quaternion.setFromUnitVectors(V(0, 1, 0), d); g.add(head);
    const rope = new T.CatmullRomCurve3([a, a.clone().add(V(.1, -.3, .25)), a.clone().add(V(-.1, -.8, .45)), a.clone().add(V(.05, -1.3, .5))]);
    g.add(new T.Line(new T.BufferGeometry().setFromPoints(rope.getPoints(24)), new T.LineBasicMaterial({ color: 0xD8C090 })));
    return { o: g };
  } },
  // Ceinture
  teeth: { zone: 'ceinture', look: 'Un collier de dents blanches autour de la sonde.', build() {
    const cord = M(new T.TorusGeometry(1.03, .03, 6, 40), mat.l(0x3A2A1A)); cord.rotation.x = Math.PI / 2;
    return { o: G(cord, instanced(new T.ConeGeometry(.07, .3, 6), mat.l(0xF2EEDD), 14, (k, d) => {
      const a = k / 14 * Math.PI * 2, out = V(Math.cos(a), 0, Math.sin(a));
      d.position.copy(out).multiplyScalar(1.1).add(V(0, -.08, 0)); d.quaternion.setFromUnitVectors(V(0, 1, 0), out.clone().add(V(0, -.9, 0)).normalize());
    })) };
  } },
  flowers: { zone: 'ceinture', look: 'Un collier hawaïen de fleurs colorées.', build() {
    const cols = [0xFF6FA8, 0xFFFFFF, 0xFFB347, 0xC9A0FF], N = 16, f = new T.Object3D();
    const flower = k => { const a = k / N * Math.PI * 2, out = V(Math.cos(a), 0, Math.sin(a)); f.position.copy(out).multiplyScalar(1.07); f.lookAt(out.multiplyScalar(3)); f.updateMatrix(); return f.matrix; };
    const hearts = instanced(new T.SphereGeometry(.06, 8, 6), mat.b(0xFFE14D), N, (k, d) => d.applyMatrix4(flower(k)));
    const petals = instanced(new T.SphereGeometry(.075, 8, 6), mat.l(0xFFFFFF), N * 5, (i, d) => {
      const pa = (i % 5) / 5 * Math.PI * 2;
      d.position.set(Math.cos(pa) * .1, Math.sin(pa) * .1, 0); d.applyMatrix4(flower(Math.floor(i / 5)));
    });
    for (let i = 0; i < N * 5; i++) petals.setColorAt(i, new T.Color(cols[Math.floor(i / 5) % 4]));
    return { o: G(hearts, petals) };
  } },
  splash: { zone: 'ceinture', look: 'Une ceinture de grains de sable qui tourbillonne.', build() {
    const n = 70, im = new T.InstancedMesh(new T.BoxGeometry(.06, .06, .06), mat.l(0xE8D29A), n);
    const seeds = [...Array(n)].map(() => [Math.random() * 6.28, 1.15 + Math.random() * .25, Math.random() * 6.28]);
    const d = new T.Object3D();
    return { o: im, tick: t => {
      seeds.forEach(([a, r, p], k) => { const aa = a + t * 1.3; d.position.set(Math.cos(aa) * r, Math.sin(t * 2 + p) * .18, Math.sin(aa) * r); d.rotation.set(t + p, t * 2, 0); d.updateMatrix(); im.setMatrixAt(k, d.matrix); });
      im.instanceMatrix.needsUpdate = true;
    } };
  } },
  // Orbite
  fixed: { zone: 'orbite', look: 'Un œil jaune en orbite lente, qui fixe toujours devant.', build({ i = 0 }) {
    const e = eye(.22, 0xFFE14D);
    return { o: G(e), tick: t => { const a = t * .5 + i * 2.1; e.position.set(Math.cos(a) * 1.65, .35 + Math.sin(t) * .1, Math.sin(a) * 1.0); } };
  } },
  chain: { zone: 'orbite', look: 'Deux billes vert citron qui ricochent autour de la sonde.', build({ i = 0 }) {
    const m = mat.b(0xB8FF3A), a = M(new T.SphereGeometry(.14, 12, 8), m), b = M(new T.SphereGeometry(.14, 12, 8), m);
    return { o: G(a, b), tick: t => { const ang = t * 1.6 + i * 2.1, r = 1.45 + .35 * Math.abs(Math.sin(t * 5));
      a.position.set(Math.cos(ang) * r, .2 * Math.sin(t * 3), Math.sin(ang) * r); b.position.set(-Math.cos(ang) * r, -.2 * Math.sin(t * 3), -Math.sin(ang) * r); } };
  } },
  boomerang: { zone: 'orbite', look: 'Un boomerang orange qui tourne en orbite inclinée.', build({ i = 0 }) {
    const m = mat.l(0xFFB347);
    const arm = () => at(M(new T.BoxGeometry(.6, .05, .14), m), .28, 0, 0);
    const p2 = G(arm()); p2.rotation.y = 1.9;
    const bm = G(arm(), p2), holder = G(bm); holder.rotation.x = .45;
    return { o: holder, tick: t => { const ang = t * 1.2 + i * 2.1; bm.position.set(Math.cos(ang) * 1.8, 0, Math.sin(ang) * 1.2); bm.rotation.y = t * 9; } };
  } },
  reflect: { zone: 'orbite', look: 'Un anneau-miroir chromé qui tourne sur deux axes.', build() {
    const r = M(new T.TorusGeometry(1.45, .035, 8, 64), mat.b(0xE6F6FF)), r2 = M(new T.TorusGeometry(1.5, .012, 6, 64), mat.b(0x88AACC));
    const g = G(r, r2);
    return { o: g, tick: t => { g.rotation.set(1.1 + Math.sin(t * .6) * .3, t * .7, 0); r.material.color.setHSL(.55, .4, .8 + .15 * Math.sin(t * 4)); } };
  } },
  hole: { zone: 'orbite', look: 'Un petit trou noir et son disque violet en orbite.', build({ i = 0 }) {
    const disk = M(new T.RingGeometry(.26, .52, 32), mat.add(0xB67CFF, .85, { side: T.DoubleSide })); disk.rotation.x = 1.2;
    const h = G(M(new T.SphereGeometry(.2, 14, 10), mat.b(0x050008)), disk);
    return { o: G(h), tick: t => { const a = t * .45 + i * 2.1 + 1; h.position.set(Math.cos(a) * 1.75, .5, Math.sin(a) * 1.2); disk.rotation.z = t * 2; } };
  } },
  shadow: { zone: 'orbite', look: 'Un double sombre de la sonde qui la suit avec un temps de retard.', build() {
    const g = G(M(new T.SphereGeometry(.85, 20, 14), mat.glass(0x2A1A48, .6)), M(new T.SphereGeometry(.4, 14, 10), mat.glass(0x140C28, .8)));
    return { o: g, tick: t => { g.position.set(-1.35 + Math.sin(t * .9 - .8) * .15, -.25 + Math.sin(t * 1.3 - .8) * .12, .55); } };
  } },
  // Dessous
  top: { zone: 'dessous', look: 'Une toupie à rayures rose et jaune sous la sonde, qui tourne à toute allure.', build() {
    const pink = mat.l(0xFF7FB0), yellow = mat.l(0xFFD24A);
    const spin = G(at(M(new T.CylinderGeometry(.42, .42, .14, 20), pink), 0, 0, 0), at(M(new T.ConeGeometry(.42, .45, 20), yellow), 0, -.3, 0),
      at(M(new T.CylinderGeometry(.06, .06, .22, 10), yellow), 0, .18, 0));
    spin.children[1].rotation.x = Math.PI;
    spin.position.y = -1.3; spin.rotation.z = .12;
    return { o: spin, tick: t => { spin.rotation.y = t * 14; spin.position.x = Math.sin(t * 2) * .06; } };
  } },
  drum: { zone: 'dessous', look: 'Un petit tambour sous la sonde ; une onde part à chaque temps.', build() {
    const rim = M(new T.TorusGeometry(.4, .04, 6, 24), mat.l(0xC0392B)); rim.rotation.x = Math.PI / 2; rim.position.y = -1.09;
    const rim2 = rim.clone(); rim2.position.y = -1.41;
    const ring = M(new T.RingGeometry(.8, .9, 40), mat.add(0xFFB347, .8, { side: T.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = -1.25;
    const g = G(at(M(new T.CylinderGeometry(.4, .4, .32, 18), mat.l(0xE8C690)), 0, -1.25, 0), rim, rim2, ring);
    return { o: g, tick: t => { const u = (t * 2) % 1; ring.scale.setScalar(.6 + u * 1.8); ring.material.opacity = .8 * (1 - u); } };
  } },
  // Une boule de neige sous la sonde, plus grosse à chaque salve pleine d'affilée (effects.js, snowLocks).
  snowball: { zone: 'dessous', look: 'Une boule de neige toute ronde sous la sonde ; elle grossit à chaque salve pleine d’affilée.', build() {
    const ball = M(new T.SphereGeometry(.3, 18, 12), mat.l(0xF4FAFF));
    const shine = at(M(new T.SphereGeometry(.08, 10, 8), mat.b(0xFFFFFF)), -.12, .12, .22);
    const g = G(ball, shine); g.position.y = -1.25;
    let k = 1;
    return { o: g, tick: (t, b) => {
      k += (1 + snowLocks() * .28 - k) * .08;
      g.scale.setScalar(k * (1 + .05 * b)); g.position.y = -1.05 - .3 * k; g.rotation.y = t * .6;
    } };
  } },
  trail: { zone: 'dessous', look: 'Des flammes de lave coulent sous la sonde.', build() {
    const g = G();
    const fl = [...Array(6)].map((_, k) => {
      const c = M(new T.ConeGeometry(.13 + .03 * (k % 3), .6 + .12 * (k % 3), 8), mat.add(k % 2 ? 0xFF6A2A : 0xFFC23A, .85));
      c.rotation.x = Math.PI + .5; c.position.set((k - 2.5) * .14, -.95 - .05 * (k % 2), .25); g.add(c); return c;
    });
    return { o: g, tick: t => fl.forEach((c, k) => c.scale.set(1, .8 + .4 * Math.abs(Math.sin(t * 9 + k * 1.3)), 1)) };
  } },
  lead: { zone: 'dessous', cursed: true, look: 'Deux poids de plomb pendent sous la sonde et se balancent.', build() {
    const g = G();
    const sw = [-1, 1].map(s => {
      const p = new T.Group(); p.position.set(s * .35, -.9, 0);
      p.add(new T.Line(new T.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, -.6, 0)]), new T.LineBasicMaterial({ color: 0x9A9AA0 })));
      p.add(at(M(new T.CylinderGeometry(.2, .25, .32, 10), mat.l(0x6A6A70)), 0, -.76, 0));
      g.add(p); return { p, s };
    });
    return { o: g, tick: t => sw.forEach(({ p, s }) => { p.rotation.z = Math.sin(t * 1.8 + s) * .18; }) };
  } },
  // Aura
  overdrive: { zone: 'aura', look: 'Des éclairs jaunes jaillissent du noyau par intermittence.', build() {
    const lines = [0, 1, 2].map(() => { const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(21), 3)); return new T.Line(geo, new T.LineBasicMaterial({ color: 0xFFE14D })); });
    let next = 0;
    return { o: G(...lines), tick: t => {
      if (t < next && t > next - 1) return;
      next = t + .1 + Math.random() * .15;
      lines.forEach(l => {
        l.visible = Math.random() < .7; if (!l.visible) return;
        const dir = new T.Vector3().randomDirection(), p = l.geometry.attributes.position;
        for (let k = 0; k < 7; k++) { const v = dir.clone().multiplyScalar(.5 + k * .24).add(new T.Vector3().randomDirection().multiplyScalar(k ? .12 : 0)); p.setXYZ(k, v.x, v.y, v.z); }
        p.needsUpdate = true; l.geometry.computeBoundingSphere();
      });
    } };
  } },
  frenzy: { zone: 'aura', look: 'Une couronne de pointes rouges qui vibre, nerveuse.', build() {
    const outs = [...Array(18)].map((_, k) => { const a = k / 18 * Math.PI * 2; return V(Math.cos(a), .15 * Math.sin(k * 2.3), Math.sin(a)).normalize(); });
    const place = (s = () => 1) => (k, d) => { d.position.copy(outs[k]).multiplyScalar(1.2); d.quaternion.setFromUnitVectors(V(0, 1, 0), outs[k]); d.scale.set(1, s(k), 1); };
    const im = instanced(new T.ConeGeometry(.06, .5, 5), mat.add(0xFF3355, .9), 18, place());
    const d = new T.Object3D();
    return { o: im, tick: t => {
      for (let k = 0; k < 18; k++) { d.position.set(0, 0, 0); place(() => .7 + .6 * Math.abs(Math.sin(t * 17 + k * 2.1)))(k, d); d.updateMatrix(); im.setMatrixAt(k, d.matrix); }
      im.instanceMatrix.needsUpdate = true;
    } };
  } },
  thorns: { zone: 'aura', look: 'La sonde se hérisse d’épines orange, comme un hérisson.', build() {
    const n = 42;
    return { o: instanced(new T.ConeGeometry(.06, .45, 5), mat.l(0xFF8A3D), n, (k, d) => {
      const y = 1 - 2 * (k + .5) / n, r = Math.sqrt(1 - y * y), a = k * 2.39996, out = V(Math.cos(a) * r, y, Math.sin(a) * r);
      d.position.copy(out).multiplyScalar(1.12); d.quaternion.setFromUnitVectors(V(0, 1, 0), out);
    }) };
  } },
  glitch: { zone: 'aura', look: 'Des doubles rouge et cyan décalés tressautent, comme une image qui saute.', build() {
    const mk = c => M(new T.SphereGeometry(1.02, 20, 14), mat.add(c, .45));
    const r = mk(0xFF2255), c = mk(0x33F0FF);
    const px = [...Array(6)].map(() => M(new T.PlaneGeometry(.18, .18), mat.b(0x33F0FF, { side: T.DoubleSide })));
    return { o: G(r, c, ...px), tick: t => {
      const on = (t % .9) < .14; r.position.x = on ? -.16 : 0; c.position.x = on ? .16 : 0; r.visible = c.visible = on;
      px.forEach(p => { p.visible = on && Math.random() < .7; p.position.set((Math.random() - .5) * 2.4, (Math.random() - .5) * 2.2, 1.05); });
    } };
  } },
  scope: { zone: 'aura', look: 'Un cercle de visée bleu et ses quatre repères tournent lentement autour de la sonde.', build() {
    const m = mat.glass(0x9FB4FF, .85);
    const g = G(M(new T.RingGeometry(1.5, 1.56, 72), m));
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, tk = M(new T.PlaneGeometry(.06, .32), m); tk.position.set(Math.cos(a) * 1.4, Math.sin(a) * 1.4, 0); tk.rotation.z = a + Math.PI / 2; g.add(tk); }
    return { o: g, tick: t => { g.rotation.z = t * .3; } };
  } },
  // ── 24/10 : verrous, orage, objets en plusieurs pièces ──
  octopus: { zone: 'dessous', look: 'Cinq tentacules violets pendent sous la sonde et s’enroulent.', build() {
    const im = instanced(new T.SphereGeometry(.11, 10, 8), mat.l(0xC05AE0), 35, () => {});
    const d = new T.Object3D();
    return { o: im, tick: t => {
      for (let i = 0; i < 35; i++) {
        const a = Math.floor(i / 7) / 5 * Math.PI * 2, k = i % 7, u = k / 6, curl = Math.sin(t * 2 + a * 3) * .7 * u, r = .45 + .25 * u;
        d.position.set(Math.cos(a + curl) * r * .9, -.85 - k * .17 + Math.abs(Math.sin(t * 1.5 + a)) * .08 * u, Math.sin(a + curl) * r * .9);
        d.scale.setScalar(1 - .11 * k); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
    } };
  } },
  // Une abeille, plus une par palier atteint dans la vague (effects.js, swarmLocks).
  swarm: { zone: 'orbite', look: 'Des abeilles bourdonnent autour de la sonde, une de plus à chaque palier de la vague.', build({ i = 0 }) {
    const N = 5;
    const body = new T.InstancedMesh(new T.SphereGeometry(.13, 10, 8), mat.l(0xFFC21A), N);
    const stripe = new T.InstancedMesh(new T.CylinderGeometry(.133, .133, .04, 12), mat.l(0x1A1208), N * 2);
    const wing = new T.InstancedMesh(new T.PlaneGeometry(.2, .11), mat.glass(0xFFFFFF, .75), N * 2); wing.material.side = T.DoubleSide;
    const bee = new T.Object3D(), part = new T.Object3D(), mtx = new T.Matrix4();
    const put = (im, k, x, y, z, rx, ry, sz = 1) => { part.position.set(x, y, z); part.rotation.set(rx, ry, 0); part.scale.set(1, 1, sz); part.updateMatrix(); im.setMatrixAt(k, mtx.multiplyMatrices(bee.matrix, part.matrix)); };
    return { o: G(body, stripe, wing), tick: t => {
      const n = 1 + swarmLocks();
      body.count = n; stripe.count = wing.count = n * 2;
      for (let k = 0; k < n; k++) {
        const a = t * (1.4 + k * .2) + k * 1.26 + i;
        bee.position.set(Math.cos(a) * 1.6 + Math.sin(t * 9 + k) * .05, .3 + Math.sin(t * 2 + k * 2) * .35, Math.sin(a) * 1.3);
        bee.rotation.set(0, -a, 0); bee.updateMatrix();
        put(body, k, 0, 0, 0, 0, 0, 1.5);
        put(stripe, k * 2, 0, 0, .04, Math.PI / 2, 0); put(stripe, k * 2 + 1, 0, 0, -.07, Math.PI / 2, 0);
        [-1, 1].forEach((s, j) => put(wing, k * 2 + j, s * .11, .11, 0, -Math.PI / 2, s * Math.sin(t * 40) * .6));
      }
      for (const im of [body, stripe, wing]) im.instanceMatrix.needsUpdate = true;
    } };
  } },
  // Toile tendue sur le haut du dos (côté joueur, pour qu'on la voie), fils en surface de la coque.
  web: { zone: 'dessus', look: 'Une toile d’araignée tendue sur le haut de la sonde ; une petite araignée pend au bout de son fil.', build() {
    const R = 1.05, SP = 10, RINGS = [.2, .38, .56, .74, .92];
    const P = (th, ph) => V(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)).multiplyScalar(R);
    const pts = [], seg = (a, b) => pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    for (let s = 0; s < SP; s++) { const ph = s / SP * Math.PI * 2; let prev = P(0, 0); for (const th of RINGS) { const q = P(th, ph); seg(prev, q); prev = q; } }
    // Spirale : chaque fil entre deux rayons fléchit un peu vers le centre.
    RINGS.forEach(th => { for (let s = 0; s < SP; s++) { const a = s / SP * Math.PI * 2, b = (s + 1) / SP * Math.PI * 2, mid = P(th - .05, (a + b) / 2); seg(P(th, a), mid); seg(mid, P(th, b)); } });
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    const web = new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0xE8ECF4, transparent: true, opacity: .9 }));
    web.quaternion.setFromUnitVectors(V(0, 1, 0), V(0, .7, .7).normalize());
    const black = mat.l(0x15121A);
    const spider = G(M(new T.SphereGeometry(.09, 10, 8), black), at(M(new T.SphereGeometry(.13, 10, 8), black), 0, .14, 0));
    const legs = [];
    [-1, 1].forEach(s => [-.08, -.03, .03, .08].forEach(z => legs.push(0, 0, z, s * .16, .06, z * 2, s * .16, .06, z * 2, s * .22, -.08, z * 2.6)));
    const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(legs, 3));
    spider.add(new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x15121A })));
    const thread = new T.Line(new T.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, -1, 0)]), new T.LineBasicMaterial({ color: 0xE8ECF4 }));
    const hang = G(thread, spider); hang.position.set(.55, .05, .85);
    return { o: G(web, hang), tick: t => {
      const len = .95 + Math.sin(t * 1.3) * .12;
      thread.scale.y = len; spider.position.y = -len - .12; hang.rotation.z = Math.sin(t * .9) * .08;
    } };
  } },
  storm: { zone: 'dessus', look: 'Un petit nuage d’orage flotte au-dessus de la sonde ; un éclair la frappe par moments.', build() {
    const m = mat.l(0x4A4F66), g = G();
    [[0, 0, 0, .36], [.32, -.05, .05, .27], [-.32, -.04, 0, .29], [.13, .17, -.1, .25], [-.15, .15, .1, .24]].forEach(([x, y, z, r]) => g.add(at(M(new T.SphereGeometry(r, 12, 8), m), x, y + 1.6, z)));
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(15), 3));
    const bolt = new T.Line(geo, new T.LineBasicMaterial({ color: 0xFFF27A })); g.add(bolt);
    let next = 0;
    return { o: g, tick: t => {
      const on = (t % 1.7) < .12;
      bolt.visible = on; m.emissive.setHex(on ? 0x8888AA : 0x000000);
      if (on && t > next) { next = t + .3; const p = geo.attributes.position; for (let k = 0; k < 5; k++) p.setXYZ(k, k && k < 4 ? (Math.random() - .5) * .25 : 0, 1.4 - k * .11, 0); p.needsUpdate = true; geo.computeBoundingSphere(); }
    } };
  } },
  // Éclipse : chaque moitié sur son flanc ; les deux ensemble, elles se rejoignent derrière la sonde.
  sun: { zone: 'cotes', look: 'Une moitié de soleil doré flotte sur le flanc gauche.', build({ P, has }) {
    if (has('moon')) return eclipse(P);
    const g = G(M(new T.CircleGeometry(.45, 24, Math.PI / 2, Math.PI), mat.b(0xFFC23A, { side: T.DoubleSide })));
    for (let k = 0; k < 5; k++) { const a = Math.PI / 2 + (k + .5) / 5 * Math.PI, ray = M(new T.ConeGeometry(.06, .22, 4), mat.b(0xFFE14D)); ray.position.set(Math.cos(a) * .58, Math.sin(a) * .58, 0); ray.rotation.z = a - Math.PI / 2; g.add(ray); }
    g.position.set(-1.45, .15, 0);
    return { o: g, tick: t => { g.rotation.z = Math.sin(t) * .08; } };
  } },
  moon: { zone: 'cotes', look: 'Une moitié de lune argentée flotte sur le flanc droit.', build({ has }) {
    if (has('sun')) return { o: G() };
    const g = G(M(new T.CircleGeometry(.45, 24, -Math.PI / 2, Math.PI), mat.b(0xD8DCF0, { side: T.DoubleSide })));
    [[.16, .12, .07], [.26, -.14, .05], [.1, -.25, .04]].forEach(([x, y, r]) => g.add(at(M(new T.CircleGeometry(r, 12), mat.b(0xA8AEC8)), x, y, .002)));
    g.position.set(1.45, .15, 0);
    return { o: g, tick: t => { g.rotation.z = -Math.sin(t) * .08; } };
  } },
  // Dragon : chaque écaille recouvre une bande de la coque ; les trois ensemble, la sonde se transforme.
  scaleRed: { zone: 'ecailles', look: 'Des écailles rouge braise recouvrent le bas de la coque.', build({ has }) { return scaleBand(has, [1.95, 2.75], 0xD8402A); } },
  scaleGold: { zone: 'ecailles', look: 'Des écailles d’or recouvrent le milieu de la coque.', build({ has }) { return scaleBand(has, [1.15, 1.95], 0xE8B83A); } },
  scaleJade: { zone: 'ecailles', look: 'Des écailles de jade recouvrent le haut de la coque.', build({ has }) { return scaleBand(has, [0, 1.15], 0x2E9E6A, true); } },
  fog: { zone: 'aura', cursed: true, look: 'Un voile de brume grise flotte autour de la sonde.', build() {
    const g = G();
    const puffs = [...Array(7)].map((_, k) => { const s = M(new T.SphereGeometry(.6 + .1 * (k % 3), 12, 8), mat.glass(0x8A8A9A, .14)); g.add(s); return s; });
    return { o: g, tick: t => puffs.forEach((s, k) => { const a = t * .3 + k * .9; s.position.set(Math.cos(a) * 1.2, Math.sin(t * .5 + k) * .4, Math.sin(a) * 1.0); }) };
  } },
  // ── 26/10 : objets proposés par l'utilisateur sur la board (« Tes objets ») ──
  // Dessins simples et ronds, façon jouet (retour du 26/10 : « trop détaillé, je préfère un peu plus enfantin »).
  periscope: { zone: 'dessus', look: 'Un gros périscope jouet, jaune et tout rond, avec un grand œil bleu qui regarde devant.', build() {
    const yellow = mat.l(0xFFD24A);
    const head = M(new T.CylinderGeometry(.17, .17, .34, 16), yellow); head.rotation.x = Math.PI / 2; head.position.set(0, 1.45, -.17);
    const lens = at(M(new T.CircleGeometry(.13, 20), mat.b(0x7FE3E0)), 0, 1.45, -.341); lens.rotation.y = Math.PI;
    const band = M(new T.TorusGeometry(.175, .035, 8, 20), mat.l(0xFF5A5A)); band.rotation.x = Math.PI / 2; band.position.y = 1.08;
    const g = G(at(M(new T.CylinderGeometry(.17, .17, .55, 16), yellow), 0, 1.15, 0), at(M(new T.SphereGeometry(.17, 16, 12), yellow), 0, 1.45, 0), head, lens, band);
    return { o: g, tick: t => { g.rotation.y = Math.sin(t * .7) * .4; g.position.y = Math.abs(Math.sin(t * 1.4)) * .05; } };
  } },
  laser: { zone: 'cotes', look: 'Un viseur laser noir fixé sur le flanc droit ; un fin trait rouge part devant.', build() {
    const lens = at(M(new T.CircleGeometry(.07, 14), mat.b(0xFF3344)), 1.08, .05, -.326); lens.rotation.y = Math.PI;
    const led = at(M(new T.SphereGeometry(.035, 8, 6), mat.b(0xFF3344)), 1.08, .17, .1);
    const beam = M(new T.CylinderGeometry(.012, .012, 2.6, 6), mat.add(0xFF2244, .85)); beam.rotation.x = Math.PI / 2; beam.position.set(1.08, .05, -1.63);
    const g = G(at(M(new T.BoxGeometry(.2, .2, .55), mat.l(0x22232A)), 1.08, .05, -.05), at(M(new T.BoxGeometry(.06, .1, .4), mat.l(0x3A3B44)), .96, .05, -.05), lens, led, beam);
    return { o: g, tick: (t, b) => { beam.material.opacity = .55 + .35 * b; led.visible = (t * 2) % 1 < .6; } };
  } },
  shell: { zone: 'dos', look: 'Un coquillage tout rond, rose bonbon, en tortillon ; une grosse note de musique en sort.', build() {
    const pink = mat.l(0xFF9EC0);
    // Tortillon : trois anneaux de plus en plus petits et une bille au bout, comme une glace à l'italienne.
    const swirl = G(...[[.28, .1, 0], [.2, .085, .14], [.12, .07, .26]].map(([r, tube, y]) => { const t = M(new T.TorusGeometry(r, tube, 10, 24), pink); t.rotation.x = Math.PI / 2; t.position.y = y; return t; }),
      at(M(new T.SphereGeometry(.09, 12, 8), pink), 0, .36, 0), at(M(new T.SphereGeometry(.24, 14, 10), mat.l(0xFFE0EA)), 0, -.02, 0));
    swirl.rotation.set(.45, 0, .75); swirl.position.set(-.35, .35, .95);
    const note = G(at(M(new T.SphereGeometry(.1, 12, 8), mat.l(0xFF5FA0)), 0, 0, 0), at(M(new T.CylinderGeometry(.025, .025, .3, 8), mat.l(0xFF5FA0)), .08, .15, 0),
      at(M(new T.BoxGeometry(.14, .05, .04), mat.l(0xFF5FA0)), .14, .29, 0));
    return { o: G(swirl, note), tick: t => {
      const u = (t * .45) % 1;
      note.position.set(-.35 + Math.sin(u * 5) * .1, .5 + u * .9, 1.12); note.scale.setScalar(u < .15 ? u / .15 : 1 - Math.max(0, u - .8) / .2);
    } };
  } },
  // ── 02/11 : phase 6, les 31 objets validés du plan (ECONOMIE.md). Simples, ronds, façon jouet. ──
  // Verrous
  crab: { zone: 'cotes', look: 'Une grosse pince de crabe rouge levée sur le flanc droit ; elle claque au tempo.', build() {
    const red = mat.l(0xE8452C);
    const palm = M(new T.SphereGeometry(.3, 14, 10), red); palm.scale.set(.85, 1.1, .7);
    const low = taper([V(.08, .15, 0), V(.17, .45, 0), V(.1, .68, 0)], .12, .045, red);
    const top = G(taper([V(0, 0, 0), V(-.13, .26, 0), V(-.07, .5, 0)], .12, .045, red)); top.position.set(-.08, .18, 0);
    const claw = G(palm, low, top); claw.position.set(1.62, .5, .05); claw.rotation.z = -.25;
    const arm = taper([V(.85, .05, 0), V(1.3, .08, .05), V(1.6, .3, .05)], .12, .14, red);
    return { o: G(arm, claw), tick: (t, b) => { top.rotation.z = .6 * b; } };
  } },
  centipede: { zone: 'dessous', look: 'Une couronne de petites pattes orange sous la sonde, qui avancent en vague comme un mille-pattes.', build() {
    const N = 16, geo = new T.CylinderGeometry(.035, .045, .42, 6); geo.translate(0, -.21, 0);
    const legs = instanced(geo, mat.l(0xD2702E), N, () => {}), feet = instanced(new T.SphereGeometry(.065, 8, 6), mat.l(0x6A3416), N, () => {});
    const d = new T.Object3D(), down = V(0, -1, 0), dir = V(0, 0, 0);
    return { o: G(legs, feet), tick: t => {
      for (let k = 0; k < N; k++) {
        const a = k / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), ph = t * 7 - k * 1.2, lift = Math.max(0, Math.sin(ph));
        dir.set(c * .7 - s * Math.cos(ph) * .35, -1 + lift * .45, s * .7 + c * Math.cos(ph) * .35).normalize();
        d.position.set(c * .6, -.8, s * .6); d.quaternion.setFromUnitVectors(down, dir); d.updateMatrix(); legs.setMatrixAt(k, d.matrix);
        d.position.addScaledVector(dir, .42); d.updateMatrix(); feet.setMatrixAt(k, d.matrix);
      }
      legs.instanceMatrix.needsUpdate = feet.instanceMatrix.needsUpdate = true;
    } };
  } },
  walrus: { zone: 'dessous', look: 'Deux longues défenses de morse, ivoire, qui pendent sous l’avant de la sonde.', build() {
    const m = mat.l(0xF4EBD0);
    return { o: G(...[-1, 1].map(s => taper([V(s * .28, -.55, -.7), V(s * .34, -1.05, -.62), V(s * .36, -1.5, -.42), V(s * .3, -1.8, -.15)], .14, .04, m))) };
  } },
  urchin: { zone: 'orbite', look: 'Un petit oursin violet tout rond, hérissé de piquants courts, qui roule en orbite.', build({ i = 0 }) {
    const n = 34, spikes = instanced(new T.ConeGeometry(.035, .2, 5), mat.l(0xC79BFF), n, (k, d) => {
      const y = 1 - 2 * (k + .5) / n, r = Math.sqrt(1 - y * y), a = k * 2.39996, out = V(Math.cos(a) * r, y, Math.sin(a) * r);
      d.position.copy(out).multiplyScalar(.24); d.quaternion.setFromUnitVectors(V(0, 1, 0), out);
    });
    const u = G(M(new T.SphereGeometry(.2, 14, 10), mat.l(0x4A2266)), spikes);
    return { o: G(u), tick: t => { const a = t * .7 + i * 2.1 + 2; u.position.set(Math.cos(a) * 1.7, -.1 + Math.sin(t * 1.4) * .1, Math.sin(a) * 1.15); u.rotation.set(t * 1.3, t, 0); } };
  } },
  starfish: { zone: 'dos', look: 'Une étoile de mer orange toute dodue, collée dans le dos face au joueur ; elle se dandine.', build() {
    const s = new T.Shape();
    for (let k = 0; k < 10; k++) { const a = Math.PI / 2 + k / 10 * Math.PI * 2, r = k % 2 ? .2 : .48; k ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const star = M(new T.ExtrudeGeometry(s, { depth: .04, bevelEnabled: true, bevelSize: .08, bevelThickness: .08, bevelSegments: 3 }), mat.l(0xFF6A1E));
    const dots = instanced(new T.SphereGeometry(.04, 8, 6), mat.l(0xFFE0B0), 11, (k, d) => {
      const a = Math.PI / 2 + Math.floor(k / 2) / 5 * Math.PI * 2, r = k === 10 ? 0 : .13 + (k % 2) * .15; d.position.set(Math.cos(a) * r, Math.sin(a) * r, .13);
    });
    const g = G(star, dots); g.position.set(0, .2, .98); g.rotation.x = -.33;
    return { o: g, tick: t => { g.rotation.z = Math.sin(t * 1.2) * .14; g.scale.setScalar(1 + .04 * Math.sin(t * 2.4)); } };
  } },
  hermit: { zone: 'dessus', look: 'Un bernard-l’ermite dans sa coquille beige rayée, perché sur le sommet ; ses yeux sortent et rentrent.', build() {
    const beige = mat.l(0xF2C98A), stripe = mat.l(0xC8743A), red = mat.l(0xE8452C), black = mat.b(0x0A0A12);
    const shell = G(...[[.3, .13, 0, beige], [.22, .11, .17, stripe], [.15, .09, .31, beige], [.08, .07, .42, stripe]].map(([r, tube, y, m]) => {
      const t = M(new T.TorusGeometry(r, tube, 10, 24), m); t.rotation.x = Math.PI / 2; t.position.y = y; return t;
    }), at(M(new T.SphereGeometry(.07, 10, 8), beige), 0, .5, 0), M(new T.SphereGeometry(.3, 14, 10), beige));
    shell.rotation.x = .5; shell.position.set(0, 1.1, .1);
    const claws = [-1, 1].map(s => { const c = at(M(new T.SphereGeometry(.12, 10, 8), red), s * .3, .98, -.24); c.scale.set(1, .75, 1.3); return c; });
    const eyes = G();
    [-1, 1].forEach(s => { eyes.add(seg(V(s * .06, 0, 0), V(s * .11, .42, 0), .024, .02, red)); eyes.add(at(M(new T.SphereGeometry(.06, 10, 8), black), s * .11, .46, 0)); });
    return { o: G(shell, at(M(new T.SphereGeometry(.18, 12, 8), red), 0, 1.0, -.28), ...claws, eyes), tick: t => {
      const u = (t * .45) % 1, hide = u > .7 ? Math.sin((u - .7) / .3 * Math.PI) : 0;
      eyes.position.set(0, 1.12 - .38 * hide, -.3);
    } };
  } },
  bigfish: { zone: 'orbite', look: 'Un gros poisson bleu tout rond qui nage autour de la sonde en ouvrant la bouche.', build({ i = 0 }) {
    const blue = mat.l(0x3D8BFF);
    const body = M(new T.SphereGeometry(.3, 16, 12), blue); body.scale.set(.85, 1, 1.15);
    const tail = M(new T.ConeGeometry(.22, .3, 4), blue); tail.scale.set(.25, 1, 1); tail.rotation.x = -Math.PI / 2; tail.position.z = .15;
    const wag = G(tail); wag.position.z = .3;
    const fin = M(new T.ConeGeometry(.1, .2, 4), blue); fin.scale.set(.3, 1, 1); fin.position.set(0, .34, .05);
    const eyes = [-1, 1].map(s => at(G(M(new T.SphereGeometry(.08, 10, 8), mat.b(0xFFFFFF)), at(M(new T.SphereGeometry(.045, 8, 6), mat.b(0x0A0A12)), s * .045, .01, -.02)), s * .21, .09, -.17));
    const mouth = at(M(new T.SphereGeometry(.07, 10, 8), mat.b(0x12224A)), 0, -.05, -.32);
    const fish = G(body, wag, fin, mouth, ...eyes);
    return { o: G(fish), tick: t => {
      const a = t * .55 + i * 2.1 + 3.5;
      fish.position.set(Math.cos(a) * 1.8, .1 + Math.sin(t * 1.1) * .12, Math.sin(a) * 1.25); fish.rotation.y = Math.PI - a;
      wag.rotation.y = Math.sin(t * 8) * .4; mouth.scale.setScalar(.6 + .5 * Math.abs(Math.sin(t * 2.5)));
    } };
  } },
  trident: { zone: 'dos', look: 'Un trident doré planté dans le dos, ses trois pointes au-dessus de la sonde.', build() {
    const gold = mat.l(0xFFC23A);
    const g = G(seg(V(0, -1.1, 0), V(0, 1.3, 0), .05, .05, gold), at(M(new T.SphereGeometry(.09, 10, 8), gold), 0, -1.12, 0), at(M(new T.BoxGeometry(.62, .09, .09), gold), 0, 1.3, 0));
    [-1, 0, 1].forEach(k => { const h = k ? .36 : .5; g.add(seg(V(k * .27, 1.3, 0), V(k * .27, 1.3 + h, 0), .045, .045, gold)); g.add(at(M(new T.ConeGeometry(.09, .2, 8), gold), k * .27, 1.4 + h, 0)); });
    g.position.set(0, 0, 1.05); g.rotation.z = .22; g.scale.setScalar(.65);
    return { o: g };
  } },
  hammerhead: { zone: 'coque', look: 'La sonde devient un requin-marteau : dos gris-bleu, ventre blanc, une tête en marteau avec un œil à chaque bout, une queue derrière.', build() {
    const grey = mat.l(0x4E6478);
    const back = M(new T.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * .58), grey);
    const belly = M(new T.SphereGeometry(.99, 24, 14, 0, Math.PI * 2, Math.PI * .5, Math.PI * .5), mat.l(0xF2F4F6));
    const bar = M(new T.SphereGeometry(1, 20, 12), grey); bar.scale.set(1.6, .26, .36); bar.position.set(0, .35, -.45);
    const eyes = [-1, 1].map(s => at(G(M(new T.SphereGeometry(.17, 12, 8), mat.b(0xFFFFFF)), at(M(new T.SphereGeometry(.09, 8, 6), mat.b(0x0A0A12)), s * .04, .1, .04)), s * 1.55, .45, -.45));
    const tail = G(...[[.3, .55, .45], [.2, .35, -.55]].map(([r, h, tilt]) => { const c = M(new T.ConeGeometry(r, h, 4), grey); c.scale.set(.45, 1, 1); c.position.y = Math.sign(tilt) * h / 2; c.rotation.x = tilt; return c; }));
    tail.position.set(0, 0, 1.05);
    return { o: G(back, belly, bar, ...eyes, tail), tick: t => { tail.rotation.y = Math.sin(t * 3) * .3; } };
  } },
  // Portée et vitesse
  albatross: { zone: 'dessus', look: 'Une grande plume blanche au bout noir, plantée sur le sommet comme un plumet ; elle ondule au vent.', build() {
    const vane = M(new T.SphereGeometry(1, 16, 10), mat.l(0xF4F6FA)); vane.scale.set(.2, .7, .05); vane.position.y = .75;
    const tip = M(new T.SphereGeometry(1, 14, 8), mat.l(0x2A2C34)); tip.scale.set(.15, .22, .055); tip.position.y = 1.3;
    const plume = G(seg(V(0, 0, 0), V(0, 1.35, 0), .025, .015, mat.l(0xD8D0B8)), vane, tip); plume.position.y = .85; plume.scale.setScalar(.9);
    return { o: plume, tick: t => { plume.rotation.set(.55 + Math.sin(t * 1.7) * .12, 0, Math.sin(t * 1.1) * .08); } };
  } },
  spyglass: { zone: 'cotes', look: 'Une longue-vue de pirate en laiton, dépliée sur le flanc gauche et pointée devant.', build() {
    const brass = mat.l(0xD9A441), dark = mat.l(0x6A4028), g = G();
    [[.16, .5, .35], [.13, .45, -.1], [.1, .4, -.5]].forEach(([r, len, z]) => {
      const c = M(new T.CylinderGeometry(r, r, len, 14), brass); c.rotation.x = Math.PI / 2; c.position.z = z; g.add(c);
      g.add(at(M(new T.TorusGeometry(r + .01, .03, 6, 16), dark), 0, 0, z + len / 2));
    });
    g.add(at(M(new T.CircleGeometry(.12, 16), mat.b(0x9FE8FF)), 0, 0, .605));
    g.position.set(-1.3, .2, 0); g.rotation.x = .12;
    return { o: g, tick: t => { g.rotation.y = Math.sin(t * .8) * .1; } };
  } },
  hummingbird: { zone: 'orbite', look: 'Un colibri vert irisé fait du sur-place autour de la sonde, les ailes en un flou rapide.', build({ i = 0 }) {
    const green = mat.l(0x2ED48A);
    const body = M(new T.SphereGeometry(.12, 12, 8), green); body.scale.set(.9, .9, 1.5);
    const beak = M(new T.ConeGeometry(.018, .22, 6), mat.l(0x1A1A1A)); beak.rotation.x = -Math.PI / 2; beak.position.set(0, .08, -.36);
    const wings = [-1, 1].map(s => { const w = M(new T.SphereGeometry(1, 10, 6), mat.glass(0xDFFFF0, .6)); w.scale.set(.2, .02, .08); w.position.x = s * .2; const p = G(w); p.position.set(s * .04, .08, 0); return p; });
    const bird = G(body, at(M(new T.SphereGeometry(.09, 12, 8), green), 0, .08, -.17), at(M(new T.SphereGeometry(.06, 10, 8), mat.l(0xFF3F7A)), 0, .02, -.21), beak, ...wings);
    return { o: G(bird), tick: t => {
      const a = i * 2.1 + 5 + t * .6 + .5 * Math.sin(t * 1.5);
      bird.position.set(Math.cos(a) * 1.6, .5 + Math.sin(t * 3) * .05, Math.sin(a) * 1.1); bird.rotation.y = Math.PI - a;
      wings.forEach((p, s) => { p.rotation.z = (s ? 1 : -1) * Math.sin(t * 60) * .8; });
      green.color.setHSL(.33 + .05 * Math.sin(t * 2), .75, .42);
    } };
  } },
  binoculars: { zone: 'ceinture', look: 'Une sangle autour de la sonde et des jumelles noires qui pendent dans le dos, verres tournés vers toi.', build() {
    const strap = M(new T.TorusGeometry(1.03, .03, 6, 40), mat.l(0x6A4028)); strap.rotation.x = Math.PI / 2;
    const black = mat.l(0x22232A), g = G(at(M(new T.BoxGeometry(.2, .08, .2), black), 0, .04, 0));
    [-1, 1].forEach(s => {
      const c = M(new T.CylinderGeometry(.14, .16, .38, 14), black); c.rotation.x = Math.PI / 2; c.position.x = s * .17; g.add(c);
      g.add(at(M(new T.CircleGeometry(.11, 16), mat.b(0x6FD8FF)), s * .17, 0, .192), at(M(new T.CircleGeometry(.03, 8), mat.b(0xFFFFFF)), s * .17 - .04, .04, .194));
    });
    g.position.set(0, -.15, 1.22);
    return { o: G(strap, g), tick: t => { g.rotation.x = Math.sin(t * 1.6) * .08; } };
  } },
  radar: { zone: 'dessus', look: 'Une petite antenne radar sur le sommet : une parabole ronde qui tourne, une lampe rouge qui clignote.', build() {
    const grey = mat.l(0xD0D4DC);
    const dish = M(new T.SphereGeometry(.4, 18, 8, 0, Math.PI * 2, 0, Math.PI * .3), mat.l(0xAEB6C4, { side: T.DoubleSide }));
    const rim = at(M(new T.TorusGeometry(.4 * Math.sin(Math.PI * .3), .03, 6, 24), mat.l(0x3A4050)), 0, .4 * Math.cos(Math.PI * .3), 0); rim.rotation.x = Math.PI / 2; dish.add(rim);
    dish.rotation.x = -Math.PI / 2 - .5; dish.position.z = .3;
    const feed = seg(V(0, 0, .1), V(0, .1, -.22), .025, .025, mat.l(0x3A4050));
    const tip = at(M(new T.SphereGeometry(.045, 8, 6), mat.l(0x33F0FF)), 0, .1, -.22);
    const head = G(dish, feed, tip, at(M(new T.SphereGeometry(.07, 10, 8), grey), 0, 0, .05)); head.position.y = 1.32;
    const led = at(M(new T.SphereGeometry(.05, 8, 6), mat.b(0xFF3344)), 0, 1.2, .08);
    return { o: G(seg(V(0, .85, 0), V(0, 1.3, 0), .07, .05, grey), at(M(new T.CylinderGeometry(.16, .2, .08, 14), grey), 0, .92, 0), head, led),
      tick: t => { head.rotation.y = t * 1.8; led.visible = (t * 1.5) % 1 < .5; } };
  } },
  lighthouse: { zone: 'aura', look: 'Seulement la lumière d’un phare : deux faisceaux jaunes partent de la sonde et tournent autour d’elle.', build() {
    const geo = new T.ConeGeometry(.28, 2.4, 16, 1, true); geo.translate(0, -1.2, 0);
    const sweep = G(...[1, -1].map(s => { const b = M(geo, mat.add(0xFFF2A0, .16, { side: T.DoubleSide })); b.rotation.z = s * Math.PI / 2; return b; }));
    const glow = M(new T.SphereGeometry(1.12, 20, 14), mat.add(0xFFF2A0, .1));
    return { o: G(sweep, glow), tick: (t, b) => { sweep.rotation.y = t * 1.4; glow.material.opacity = .06 + .1 * b; } };
  } },
  // Dégâts et cœurs
  chili: { zone: 'coeur', look: 'Un piment rouge dans la sonde, qui rougeoie au tempo.', build() {
    const red = mat.b(0xE8261E, { transparent: true }), green = mat.b(0x3FA34D, { transparent: true });
    const g = G(at(M(new T.SphereGeometry(.2, 14, 10), red), -.05, .32, 0), taper([V(-.05, .32, 0), V(.08, .05, 0), V(.05, -.25, 0), V(-.12, -.45, 0)], .2, .05, red),
      at(M(new T.SphereGeometry(.13, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), green), -.05, .4, 0), taper([V(-.05, .42, 0), V(-.04, .52, 0), V(.06, .6, 0)], .05, .03, green));
    g.traverse(o => { o.renderOrder = 1; }); g.rotation.z = -.3;
    return { o: g, tick: (t, b) => { g.scale.setScalar(1 + .12 * b); red.color.setRGB(.91, .15 + .3 * b, .12); } };
  } },
  obsidian: { zone: 'coque', look: 'Coque d’obsidienne noire et vitreuse, taillée à grandes facettes, aux reflets violets.', build() {
    const geo = jitter(new T.IcosahedronGeometry(1.04, 1), .08, 5);
    const edges = new T.LineSegments(new T.EdgesGeometry(geo), new T.LineBasicMaterial({ color: 0x8A5ACF, transparent: true, opacity: .5 }));
    return { o: G(M(geo, new T.MeshPhongMaterial({ color: 0x14101C, specular: 0xB48CFF, shininess: 60, flatShading: true })), edges),
      tick: t => { edges.material.opacity = .3 + .25 * Math.sin(t * 1.5); } };
  } },
  tortoise: { zone: 'coque', look: 'Une petite carapace de tortue verte posée sur le haut de la sonde, de grosses écailles hexagonales, une petite queue.', build({ P }) {
    P.shell.visible = true;
    const TH = 1.1, spots = [[0, 0]];
    for (let k = 0; k < 6; k++) spots.push([.62, k / 6 * Math.PI * 2]);
    const plates = instanced(new T.CylinderGeometry(.24, .27, .07, 6), mat.l(0x7BC46A), spots.length, (k, d) => {
      const [th, ph] = spots[k], out = V(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
      d.position.copy(out).multiplyScalar(1.03); d.quaternion.setFromUnitVectors(V(0, 1, 0), out);
    });
    const rim = M(new T.TorusGeometry(Math.sin(TH) * 1.03, .06, 6, 36), mat.l(0x2E6A38)); rim.rotation.x = Math.PI / 2; rim.position.y = Math.cos(TH) * 1.03;
    const tail = M(new T.ConeGeometry(.08, .22, 8), mat.l(0x9CC86A)); tail.rotation.x = Math.PI / 2; tail.position.set(0, .35, 1.0);
    return { o: G(M(new T.SphereGeometry(1.03, 24, 10, 0, Math.PI * 2, 0, TH), mat.l(0x3E8E4A)), plates, rim, tail), tick: t => { tail.rotation.y = Math.sin(t * 2) * .3; } };
  } },
  buoy: { zone: 'ceinture', look: 'Une bouée rouge et blanche autour de la sonde, qui flotte en dodelinant.', build() {
    const ring = G();
    for (let k = 0; k < 8; k++) { const a = M(new T.TorusGeometry(1.12, .17, 10, 8, Math.PI / 4), mat.l(k % 2 ? 0xFFFFFF : 0xE83A3A)); a.rotation.z = k * Math.PI / 4; ring.add(a); }
    ring.rotation.x = Math.PI / 2;
    const g = G(ring);
    return { o: g, tick: t => { g.rotation.set(Math.sin(t * 1.3) * .07, 0, Math.cos(t * 1.1) * .07); g.position.y = Math.sin(t * 2) * .04; } };
  } },
  // Originaux
  compass: { zone: 'dos', look: 'Une boussole ronde en laiton dans le dos, face au joueur ; l’aiguille rouge cherche sa cible.', build() {
    const brass = mat.l(0xD9A441);
    const body = M(new T.CylinderGeometry(.4, .4, .12, 24), brass); body.rotation.x = Math.PI / 2;
    const ticks = instanced(new T.BoxGeometry(.04, .09, .01), mat.b(0x3A2A1A), 4, (k, d) => { const a = k * Math.PI / 2; d.position.set(Math.cos(a) * .26, Math.sin(a) * .26, .07); d.rotation.z = a + Math.PI / 2; });
    const south = at(M(new T.ConeGeometry(.06, .25, 4), mat.b(0xDDDDDD)), 0, -.125, 0); south.rotation.z = Math.PI;
    const needle = G(at(M(new T.ConeGeometry(.06, .25, 4), mat.b(0xE83A3A)), 0, .125, 0), south); needle.position.z = .08;
    const loop = at(M(new T.TorusGeometry(.07, .025, 6, 12), brass), 0, .46, 0);
    const g = G(body, at(M(new T.CircleGeometry(.33, 24), mat.b(0xFFF8E8)), 0, 0, .065), ticks, needle, at(M(new T.SphereGeometry(.05, 8, 6), brass), 0, 0, .09), loop);
    g.position.set(0, .2, 1.02); g.rotation.x = -.33; g.scale.setScalar(.6);
    return { o: g, tick: t => { needle.rotation.z = 1.2 * Math.sin(t * .7) + .3 * Math.sin(t * 3.1); } };
  } },
  piggy: { zone: 'dessus', look: 'Deux oreilles de cochon roses et une fente sur le dessus : une pièce d’or y tombe de temps en temps ; une queue en tire-bouchon derrière.', build() {
    const pink = mat.l(0xFF6FA8);
    const ears = [-1, 1].map(s => { const e = M(new T.ConeGeometry(.2, .32, 3), pink); e.scale.set(1, 1, .4); e.position.set(s * .42, .98, .1); e.rotation.z = -s * .35; return e; });
    const coin = M(new T.CylinderGeometry(.14, .14, .035, 20), mat.l(0xFFC23A)); coin.rotation.x = Math.PI / 2;
    const pts = []; for (let k = 0; k <= 30; k++) { const u = k / 30; pts.push(V(Math.cos(u * Math.PI * 4) * .07, Math.sin(u * Math.PI * 4) * .07, u * .32)); }
    const tail = M(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 40, .028, 6), pink); tail.position.set(0, -.15, .98);
    return { o: G(...ears, at(M(new T.BoxGeometry(.34, .05, .09), mat.b(0x2A1A20)), 0, 1.0, 0), coin, tail), tick: t => {
      const u = (t * .4) % 1, f = Math.min(1, u / .3);
      coin.visible = u < .3; coin.position.set(0, 1.75 - f * f * .75, 0);
      const w = u > .3 && u < .55 ? Math.sin((u - .3) * 60) * .3 * (1 - (u - .3) / .25) : 0;
      ears.forEach((e, k) => { e.rotation.x = w * (k ? 1 : -1); });
    } };
  } },
  jelly: { zone: 'orbite', look: 'Une petite méduse rose translucide qui pulse et flotte autour de la sonde, ses filaments derrière elle.', build({ i = 0 }) {
    const bell = M(new T.SphereGeometry(.26, 16, 10, 0, Math.PI * 2, 0, Math.PI * .55), mat.glass(0xFF8AD0, .55));
    const lines = [...Array(5)].map(() => {
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(18), 3));
      const l = new T.Line(geo, new T.LineBasicMaterial({ color: 0xFFB0E0, transparent: true, opacity: .8 })); l.frustumCulled = false; return l;
    });
    const j = G(bell, at(M(new T.SphereGeometry(.12, 10, 8), mat.b(0xFFC8EC)), 0, .06, 0), ...lines); j.scale.setScalar(1.45);
    return { o: G(j), tick: t => {
      const p = Math.sin(t * 3.2), a = t * .35 + i * 2.1 + 4.5;
      bell.scale.set(1 + .12 * p, 1 - .15 * p, 1 + .12 * p);
      j.position.set(Math.cos(a) * 1.75, .55 + Math.sin(t * 1.6) * .15, Math.sin(a) * 1.2);
      lines.forEach((l, k) => { const pos = l.geometry.attributes.position, c = Math.cos(k * 1.26) * .13, s = Math.sin(k * 1.26) * .13;
        for (let m = 0; m < 6; m++) pos.setXYZ(m, c + Math.sin(t * 2 + m * .8 + k) * .03 * m, -.02 - m * .09, s + Math.cos(t * 2.3 + m * .7 + k) * .03 * m);
        pos.needsUpdate = true; });
    } };
  } },
  turtleEgg: { zone: 'dessous', look: 'Un œuf tacheté dans un nid de brindilles sous la sonde ; il se fêle peu à peu et tremble avant d’éclore.', build() {
    const nest = M(new T.TorusGeometry(.32, .11, 8, 18), mat.l(0x8A6440)); nest.rotation.x = Math.PI / 2; nest.position.y = -1.22;
    const spots = instanced(new T.SphereGeometry(.05, 8, 6), mat.l(0x9A8A5A), 7, (k, d) => {
      const th = .5 + (k % 3) * .5, ph = k * 2.2, out = V(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
      d.position.copy(out).multiplyScalar(.255); d.quaternion.setFromUnitVectors(V(0, 1, 0), out); d.scale.set(1, .3, 1);
    });
    const cracks = [0, 1, 2].map(k => {
      const pts = []; let x = -.1 + k * .09, y = .14 - k * .07;
      for (let m = 0; m < 5; m++) { pts.push(V(x, y, Math.sqrt(Math.max(0, .068 - x * x - y * y)))); x += m % 2 ? .045 : -.045; y -= .04; }
      return new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0x3A2A1A }));
    });
    const egg = G(M(new T.SphereGeometry(.25, 16, 12), mat.l(0xF4EEDC)), spots, ...cracks); egg.scale.set(1, 1.3, 1); egg.position.y = -1.02;
    return { o: G(nest, egg), tick: t => {
      const stage = Math.floor((t / 1.5) % 4);
      cracks.forEach((c, k) => { c.visible = stage > k; });
      egg.rotation.z = stage === 3 ? Math.sin(t * 25) * .12 : Math.sin(t * 1.5) * .03;
    } };
  } },
  net: { zone: 'dessous', look: 'Un filet de pêche enveloppe le bas de la sonde, noué dessous ; deux flotteurs pendent sur les côtés.', build() {
    const R = 1.06, N = 14, STEPS = 8, pts = [];
    const P = (th, ph) => V(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)).multiplyScalar(R);
    for (let k = 0; k < N; k++) for (const dir of [1, -1]) for (let m = 0; m < STEPS; m++) {
      const th = u => Math.PI * (.45 + .5 * u), ph = u => (k + dir * u * 2) / N * Math.PI * 2, u0 = m / STEPS, u1 = (m + 1) / STEPS;
      const a = P(th(u0), ph(u0)), b = P(th(u1), ph(u1)); pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    const rope = M(new T.TorusGeometry(R * Math.sin(Math.PI * .45), .035, 6, 40), mat.l(0xC8A870)); rope.rotation.x = Math.PI / 2; rope.position.y = R * Math.cos(Math.PI * .45);
    const floats = [-1, 1].map(s => at(M(new T.CylinderGeometry(.09, .09, .2, 12), mat.l(0xFF6A3D)), s * 1.08, -.12, .1));
    const g = G(new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0xD8C090 })), rope, ...floats, at(M(new T.SphereGeometry(.08, 8, 6), mat.l(0xC8A870)), 0, -1.1, 0));
    return { o: g, tick: t => floats.forEach((f, k) => { f.rotation.z = Math.sin(t * 1.7 + k * 2) * .25; }) };
  } },
  fireflies: { zone: 'orbite', look: 'Deux lucioles volettent autour de la sonde en clignotant, chacune sa lueur jaune-vert.', build({ i = 0 }) {
    const flies = [0, 1].map(() => {
      const halo = M(new T.SphereGeometry(.22, 12, 8), mat.add(0xC8FF4A, .35));
      return { f: G(M(new T.SphereGeometry(.07, 10, 8), mat.b(0xEFFF7A)), halo, at(M(new T.SphereGeometry(.045, 8, 6), mat.l(0x2A2A20)), 0, .07, -.03)), halo };
    });
    return { o: G(...flies.map(x => x.f)), tick: t => flies.forEach(({ f, halo }, k) => {
      const a = t * (.9 + k * .3) + k * 3 + i * 2.1;
      f.position.set(Math.cos(a) * (1.5 + .25 * Math.sin(t * 2.3 + k)), .3 + Math.sin(t * 1.7 + k * 2) * .45, Math.sin(a) * 1.1);
      halo.material.opacity = .12 + .4 * Math.pow(.5 + .5 * Math.sin(t * 4 + k * 1.7), 3);
    }) };
  } },
  sonar: { zone: 'aura', look: 'Des anneaux verts partent de la sonde comme un écho de sonar, l’un après l’autre.', build() {
    const rings = [0, 1, 2].map(() => { const r = M(new T.RingGeometry(.96, 1.04, 64), mat.add(0x5CFFB0, .7, { side: T.DoubleSide })); r.rotation.x = -Math.PI / 2; return r; });
    return { o: G(...rings), tick: t => rings.forEach((r, k) => { const u = (t * .6 + k / 3) % 1; r.scale.setScalar(1 + u * 1.8); r.material.opacity = .7 * (1 - u); }) };
  } },
  // Légendaires
  crabCrown: { zone: 'dessus', look: 'Une couronne d’or à cinq pointes sur le sommet, sertie de gemmes, deux pinces rouges dressées de chaque côté.', build() {
    const gold = mat.l(0xFFC23A), red = mat.l(0xE8452C);
    const around = (k, d, r, y) => { const a = k / 5 * Math.PI * 2 + Math.PI / 2; d.position.set(Math.cos(a) * r, y, Math.sin(a) * r); };
    const g = G(at(M(new T.CylinderGeometry(.42, .38, .26, 20, 1, true), mat.l(0xFFC23A, { side: T.DoubleSide })), 0, .98, 0),
      instanced(new T.ConeGeometry(.09, .22, 8), gold, 5, (k, d) => around(k, d, .4, 1.2)),
      instanced(new T.SphereGeometry(.05, 8, 6), gold, 5, (k, d) => around(k, d, .4, 1.33)),
      instanced(new T.SphereGeometry(.06, 8, 6), mat.l(0xFF3355), 5, (k, d) => around(k, d, .42, .98)));
    const fingers = [];
    [-1, 1].forEach(s => {
      const palm = at(M(new T.SphereGeometry(.15, 12, 8), red), s * .62, 1.05, 0); palm.scale.set(.85, 1.1, .7);
      const f = [-1, 1].map(side => { const c = M(new T.ConeGeometry(.06, .24, 8), red); c.position.y = .12; const p = G(c); p.position.set(s * .62 + side * .05, 1.18, 0); return { p, side }; });
      g.add(palm, ...f.map(x => x.p)); fingers.push(...f);
    });
    return { o: g, tick: (t, b) => fingers.forEach(({ p, side }) => { p.rotation.z = -side * (.15 + .4 * b); }) };
  } },
  phoenix: { zone: 'dos', look: 'Trois longues plumes de feu en éventail dans le dos, qui ondulent comme des flammes ; des braises s’en échappent.', build() {
    const outerM = mat.l(0xFF5A1E, { emissive: 0x802000 }), innerM = mat.l(0xFFD23A, { emissive: 0x806000 });
    const plumes = [-1, 0, 1].map(k => {
      const o = M(new T.SphereGeometry(1, 14, 8), outerM); o.scale.set(.17, .75, .05); o.position.y = .75;
      const n = M(new T.SphereGeometry(1, 12, 8), innerM); n.scale.set(.09, .5, .06); n.position.y = .7;
      const p = G(o, n); p.position.set(0, -.1, .95); return { p, k };
    });
    const embers = [...Array(5)].map(() => M(new T.SphereGeometry(.04, 6, 4), mat.add(0xFFB03A, .9)));
    return { o: G(...plumes.map(x => x.p), ...embers), tick: (t, b) => {
      plumes.forEach(({ p, k }) => { p.rotation.set(.35, 0, k * .5 + Math.sin(t * 3 + k) * .08); p.scale.set(1, 1 + .06 * Math.sin(t * 6 + k * 2), 1); });
      outerM.emissive.setRGB(.5 + .3 * b, .12, 0);
      embers.forEach((e, k) => { const u = (t * .5 + k / 5) % 1; e.position.set(Math.sin(k * 2.4) * .5 + Math.sin(t * 3 + k) * .05, .6 + u * 1.3, 1.2 + u * .2); e.material.opacity = .9 * (1 - u); });
    } };
  } },
  hourglass: { zone: 'cotes', look: 'Un sablier de bois et de verre flotte sur le flanc droit ; le sable coule, puis il se retourne.', build() {
    const wood = mat.l(0x9A6A3A), sand = mat.l(0xF2C14E), glass = mat.glass(0xDDF6FF, .3);
    const bulb = s => { const c = M(new T.ConeGeometry(.22, .36, 14), glass); c.position.y = s * .19; if (s > 0) c.rotation.x = Math.PI; return c; };
    const topGeo = new T.ConeGeometry(.18, .3, 14); topGeo.translate(0, -.15, 0);
    const pileGeo = new T.ConeGeometry(.18, .3, 14); pileGeo.translate(0, .15, 0);
    const top = M(topGeo, sand); top.rotation.x = Math.PI; top.position.y = .02;
    const pile = at(M(pileGeo, sand), 0, -.35, 0);
    const stream = at(M(new T.CylinderGeometry(.015, .015, .34, 6), sand), 0, -.17, 0);
    const holder = G(bulb(1), bulb(-1), top, pile, stream, at(M(new T.CylinderGeometry(.27, .27, .06, 16), wood), 0, .4, 0), at(M(new T.CylinderGeometry(.27, .27, .06, 16), wood), 0, -.4, 0),
      instanced(new T.CylinderGeometry(.025, .025, .8, 6), wood, 3, (k, d) => { const a = k / 3 * Math.PI * 2; d.position.set(Math.cos(a) * .23, 0, Math.sin(a) * .23); }));
    holder.position.set(1.5, .15, 0);
    return { o: holder, tick: t => {
      const c = t % 4, u = Math.min(1, c / 3.4);
      top.scale.setScalar(Math.max(.001, Math.cbrt(1 - u))); pile.scale.setScalar(Math.max(.001, Math.cbrt(u))); stream.visible = c < 3.4;
      holder.rotation.z = c > 3.4 ? (c - 3.4) / .6 * Math.PI : 0;
    } };
  } },
  whale: { zone: 'orbite', look: 'Une petite baleine bleue fait le tour de la sonde en nageant lentement ; de temps en temps elle souffle un jet d’eau.', build({ i = 0 }) {
    const blue = mat.l(0x3F6FD8);
    const body = M(new T.SphereGeometry(.32, 16, 12), blue); body.scale.set(.8, .7, 1.4);
    const belly = M(new T.SphereGeometry(.315, 16, 12, 0, Math.PI * 2, Math.PI * .55, Math.PI * .45), mat.l(0xDCE8FF)); belly.scale.copy(body.scale);
    const tail = G(...[-1, 1].map(s => { const f = at(M(new T.SphereGeometry(1, 10, 6), blue), s * .14, 0, .1); f.scale.set(.18, .03, .09); f.rotation.y = s * .4; return f; }));
    tail.position.z = .42;
    const eyes = [-1, 1].map(s => at(M(new T.SphereGeometry(.035, 8, 6), mat.b(0x0A0A12)), s * .22, .02, -.25));
    const spout = [...Array(4)].map(() => M(new T.SphereGeometry(.05, 8, 6), mat.b(0xBFEFFF, { transparent: true })));
    const w = G(body, belly, tail, ...eyes, ...spout);
    return { o: G(w), tick: t => {
      const a = t * .3 + i * 2.1 + 1.5, u = (t * .33) % 1;
      w.position.set(Math.cos(a) * 2.05, -.35 + Math.sin(t * .9) * .08, Math.sin(a) * 1.4); w.rotation.y = Math.PI - a;
      tail.rotation.x = Math.sin(t * 2.5) * .3;
      spout.forEach((s, k) => { s.visible = u < .25; const v = u * 4; s.position.set((k - 1.5) * .05 * v, .22 + v * .35 - Math.abs(k - 1.5) * .05 * v * v, -.1); s.material.opacity = 1 - v * .6; });
    } };
  } },
  goldMask: { zone: 'coque', look: 'Coque d’or avec un visage de masque tourné vers le joueur : grands yeux, sourire, gemme au front ; des étincelles scintillent.', build() {
    const shell = M(new T.SphereGeometry(1, 28, 18), new T.MeshPhongMaterial({ color: 0xE8B83A, specular: 0xFFF2B0, shininess: 40, flatShading: true }));
    const smile = instanced(new T.SphereGeometry(.05, 8, 6), mat.b(0x3A2208), 9, (k, d) => {
      const a = k / 8 * Math.PI, x = -Math.cos(a) * .3, y = -.12 - Math.sin(a) * .15; d.position.set(x, y, Math.sqrt(1 - x * x - y * y) * 1.01);
    });
    const sparks = [0, 1, 2].map(() => M(new T.OctahedronGeometry(.07, 0), mat.add(0xFFFFFF, .9)));
    return { o: G(shell, ...[-1, 1].map(s => cap(1.012, .17, 0x3A2208, [s * .33, .22, .92])), cap(1.015, .1, 0xFF3355, [0, .58, .81]), smile, ...sparks), tick: t => {
      sparks.forEach((s, k) => { const u = (t * .8 + k / 3) % 1, ph = k * 2.1 + Math.floor(t * .8 + k / 3) * 1.3;
        s.position.set(Math.cos(ph) * .75, .45 + .3 * Math.sin(ph * 1.7), .75); s.scale.set(1 - Math.abs(u * 2 - 1), 2 * (1 - Math.abs(u * 2 - 1)), 1); });
    } };
  } },
};


// ── SONDE ET HABILLAGE ───────────────────────────────────────────────────────
// Halo, coque et noyau : la sonde nue (mêmes proportions qu'avant les costumes).
function makeProbe() {
  const halo = M(new T.SphereGeometry(1.8, 20, 14), mat.add(IVORY, .08));
  const shell = M(new T.SphereGeometry(1, 28, 18), mat.glass(IVORY, .6));
  const core = M(new T.SphereGeometry(.5, 18, 12), mat.b(0xFFFFFF));
  return { g: G(halo, shell, core), shell, core, halo };
}
// Avec le Casque de l'atelier (avatar/heads.js), la sonde est ce casque, parti au combat (helmetLaunch.js) :
// la même sphère, plus les écouteurs, l'antenne, le liseré de la visière (vers la visée) et la tuyère
// dessous. Proportions du Casque (avatar/heads.js) ramenées au rayon 1.
function helmetParts() {
  const orange = mat.l(0xFF7A3D), dark = mat.l(0x5B566A);
  const ears = G(...[-1, 1].map(s => { const m = at(M(new T.CylinderGeometry(.22, .22, .2, 18), orange), s * .98, 0, 0); m.rotation.z = Math.PI / 2; return m; }));
  const ant = G(at(M(new T.CylinderGeometry(.035, .035, 1, 6), dark), 0, .5, 0), at(M(new T.SphereGeometry(.14, 12, 10), mat.b(0xFF9A5A)), 0, 1.05, 0));
  ant.position.set(.4, .82, .3); ant.rotation.z = -.2;
  const visor = G(at(M(new T.TorusGeometry(.79, .08, 10, 36), orange), 0, 0, -.61), cap(1.008, .92, 0x1B2140, [0, 0, -1]));
  const ring = at(M(new T.TorusGeometry(.32, .07, 8, 24), dark), 0, -.9, 0); ring.rotation.x = Math.PI / 2;
  const flame = at(M(new T.ConeGeometry(.24, 1.1, 14, 1, true), mat.add(0xFF8A3D, .7)), 0, -1.5, 0); flame.rotation.x = Math.PI;
  const core = at(M(new T.ConeGeometry(.12, .7, 10, 1, true), mat.add(0xFFF0B0, .85)), 0, -1.3, 0); core.rotation.x = Math.PI;
  const jet = G(ring, flame, core);
  return { ears, ant, visor, jet, tick: t => { const k = .85 + .2 * Math.sin(t * 47); flame.scale.set(1, k, 1); core.scale.set(1, k, 1); } };
}
// ids dans l'ordre de ramassage (ownedItems). Renvoie le groupe, ses pièces de base et
// tick(t, beat) qui anime les costumes. helmet : la sonde en casque du Scaphandre ; une pièce du
// casque cède la place au costume de sa zone (écouteurs / côtés, antenne / dessus, tuyère / dessous).
export function dress(ids, helmet = false) {
  const P = makeProbe(), by = {}, ticks = [];
  ids.forEach(id => { if (COST[id]) (by[COST[id].zone] ??= []).push(id); });
  if (helmet) {
    const H = helmetParts();
    P.shell.material.opacity = .78;
    if (!by.coque) P.g.add(H.visor);
    if (!by.coque && !by.cotes) P.g.add(H.ears);
    if (!by.dessus) P.g.add(H.ant);
    if (!by.dessous) { P.g.add(H.jet); ticks.push(H.tick); }
  }
  const has = x => ids.includes(x);
  const use = (id, parent, ctx) => { const r = COST[id].build({ P, has, ...ctx }); parent.add(r.o); if (r.tick) ticks.push(r.tick); };
  if (by.coque) { P.shell.visible = false; use(by.coque.at(-1), P.g, {}); }
  if (by.coeur) { P.core.visible = false; if (P.shell.visible) P.shell.material.opacity = .38; use(by.coeur.at(-1), P.g, {}); }
  for (const z of ['ecailles', 'yeux', 'dessus', 'cotes', 'dos', 'ceinture', 'orbite', 'dessous', 'aura']) {
    const list = by[z]; if (!list) continue;
    const n = list.length;
    list.forEach((id, i) => {
      const pv = new T.Group();
      if (z === 'yeux') pv.rotation.y = (i - (n - 1) / 2) * .75;
      else if (z === 'dessus') pv.rotation.z = (i - (n - 1) / 2) * (n > 1 ? Math.min(.55, 2.1 / (n - 1)) : 0);
      else if (z === 'cotes') { pv.position.y = [0, -.6, .6, -1.1][i % 4]; pv.scale.setScalar(Math.pow(.88, i)); }
      else if (z === 'dos') pv.rotation.z = (i - (n - 1) / 2) * .9;
      else if (z === 'ceinture') { pv.rotation.x = [.25, -.3, .55][i % 3]; pv.scale.setScalar(1 + i * .12); }
      // Orbites : chaque objet sur son couloir (hauteur et inclinaison) : à des rayons voisins, deux
      // objets en orbite se traversaient (retour de la board du 02/11).
      else if (z === 'orbite') { pv.position.y = [0, .55, -.55, .95, -.95][i % 5]; pv.rotation.z = [0, .18, -.18, .3, -.3][i % 5]; }
      else if (z === 'dessous') { const o = [[0, 0], [.6, -.15], [-.6, -.15], [0, -.55], [.6, -.7]][i % 5]; pv.position.set(o[0], o[1], 0); pv.scale.setScalar(i ? .85 : 1); }
      P.g.add(pv); use(id, pv, { i, n });
    });
  }
  return { ...P, tick: (t, b) => ticks.forEach(f => f(t, b)) };
}
export function disposeTree(o) { o.traverse(c => { c.geometry?.dispose(); [].concat(c.material ?? []).forEach(m => m.dispose()); }); }
