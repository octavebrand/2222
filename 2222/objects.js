import * as THREE from 'three';
import { scene, rand, rr, rp, mat, enableShadows, occupiedPositions, registerStairway } from './world.js';
import { addCircleCollider } from './collision.js';

function putA(obj, x, z, dy, hFn) {
  obj.position.set(x, hFn(x, z) + (dy || 0), z);
  scene.add(obj);
  occupiedPositions.push({ x, z });
}

// ── DOUANIER ROUSSEAU TREES ───────────────────────────────────────────────────
// pal : feuillage { blob, leaf } (paysages de la forêt tirés d'une graine) ; vert par défaut.
export const TREE_GREEN = {
  blob: [0x2A6B20, 0x1E5A18, 0x3A7A28, 0x285A1A, 0x4A8A30, 0x1A4D14, 0x336622],
  leaf: [0x3A8A20, 0x2A7018, 0x4A9A28, 0x228830, 0x5AAA30],
};
export function makeTree(x, z, heightFn, pal = TREE_GREEN) {
  const g   = new THREE.Group();
  const tH  = rr(4, 10);
  const tR  = rr(.18, .40);
  const col = rp(pal.blob);

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(tR * .65, tR * 1.15, tH, 7), mat(0x5A3A18));
  trunk.position.y = tH * .5;
  g.add(trunk);

  const blobCount = 4 + Math.floor(rand() * 5);
  for (let i = 0; i < blobCount; i++) {
    const br   = rr(1.3, 3.0);
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(br, 1), mat(col));
    blob.position.set(
      (rand() - .5) * tH * .5,
      tH * (.65 + rand() * .45),
      (rand() - .5) * tH * .5
    );
    blob.rotation.set(rand() * Math.PI, rand() * Math.PI, 0);
    blob.scale.set(1, rr(.65, 1.05), rr(.75, 1.2));
    g.add(blob);
  }

  const leafCount = 2 + Math.floor(rand() * 4);
  for (let i = 0; i < leafCount; i++) {
    const lr   = rr(.9, 2.4);
    const leaf = new THREE.Mesh(
      new THREE.CircleGeometry(lr, 5),
      new THREE.MeshPhongMaterial({ color: rp(pal.leaf),
        side: THREE.DoubleSide, flatShading: true })
    );
    const angle = (i / leafCount) * Math.PI * 2;
    leaf.position.set(
      Math.cos(angle) * rr(.4, tH * .35),
      tH * (.50 + rand() * .40),
      Math.sin(angle) * rr(.4, tH * .35)
    );
    leaf.rotation.set(rr(-.8, .3), rand() * Math.PI * 2, rr(-.4, .4));
    g.add(leaf);
  }

  putA(g, x, z, 0, heightFn);
  enableShadows(g);
  addCircleCollider(x, z, tR, g.position.y + tH, g);
  return g;
}

// ── COLOR BALL ────────────────────────────────────────────────────────────────
export function makeColorBall(x, z, heightFn) {
  const g      = new THREE.Group();
  const radius = rr(0.4, 2.2);
  const col    = rp([0xFFEE44, 0x44DDFF, 0xFF88AA, 0x88FF44, 0xAA44FF, 0xFFAA22, 0x44FFCC, 0xFFFFAA]);
  const ball   = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 24, 16),
    new THREE.MeshPhongMaterial({ color: col, flatShading: true })
  );
  g.add(ball);
  putA(g, x, z, radius + rr(0, 18), heightFn);
  return g;
}

// ── COLUMNS ───────────────────────────────────────────────────────────────────
export function makeColumn(x, z, heightFn) {
  const g      = new THREE.Group();
  const h      = rr(3, 9), r = rr(.22, .55);
  const broken = rand() > .45;
  const realH  = broken ? h * rr(.25, .75) : h;
  const colMat = mat(rp([0xD8D0C0, 0xC8C0B0, 0xE0D8C8]));

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r * .88, r, realH, 8), colMat);
  shaft.position.y = realH * .5;
  g.add(shaft);

  if (!broken) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.25, r * 1.05, r * .55, 8), mat(0xD0C8B8));
    cap.position.y = realH + r * .25;
    g.add(cap);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.2, r * 1.3, r * .4, 8), mat(0xCCC4B4));
    base.position.y = r * .2;
    g.add(base);
  }
  g.rotation.y = rand() * Math.PI * 2;
  putA(g, x, z, 0, heightFn);
  enableShadows(g);
  addCircleCollider(x, z, broken ? r : r * 1.2, g.position.y + realH, g);
  return g;
}

// ── TURRELL PORTALS ───────────────────────────────────────────────────────────
export function makePortal(x, z, color, heightFn) {
  const g   = new THREE.Group();
  const W   = rr(2.8, 5), H2 = rr(4, 7.5);
  const col = color !== undefined ? color : rp([0x1A3A9A, 0xFF6611, 0x22AA66, 0xFF2255, 0x7733CC, 0xFFBB11, 0x33CCFF]);
  const sm  = mat(0xDDD5C5);

  [-W/2, W/2].forEach(px => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(.18, .22, H2 + .3, 8), sm.clone());
    p.position.set(px, H2 / 2, 0);
    g.add(p);
  });
  const lintel = new THREE.Mesh(new THREE.CylinderGeometry(.15, .15, W + .3, 8), sm.clone());
  lintel.rotation.z = Math.PI / 2;
  lintel.position.set(0, H2, 0);
  g.add(lintel);
  const slab = new THREE.Mesh(new THREE.CylinderGeometry(W * .65, W * .7, .18, 8), sm.clone());
  slab.position.y = .09;
  g.add(slab);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(W - .1, H2 - .05),
    new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })
  );
  plane.position.set(0, H2 / 2, .05);
  g.add(plane);
  const pl = new THREE.PointLight(col, 3, 26);
  pl.position.set(0, H2 / 2, 1.8);
  g.add(pl);

  g.rotation.y = rand() * Math.PI * 2;
  putA(g, x, z, 0, heightFn);
  enableShadows(g);
  return { group: g, plane, pl };
}

// ── RUINED TEMPLES ────────────────────────────────────────────────────────────
export function makeTemple(cx, cz, heightFn) {
  const g       = new THREE.Group();
  const cols    = 4 + Math.floor(rand() * 3);
  const rows    = 2;
  const spacing = 2.8 + rand() * 1.2;
  const colH    = rr(5, 9);
  const colR    = rr(.28, .48);
  const stoneMat = () => mat(rp([0xD8D0C0, 0xC8C0B0, 0xDDD5C5, 0xC5BDB0]));
  const shafts   = [];

  for (let s = 0; s < 3; s++) {
    const sw   = (cols * spacing * .5 + .8) + s * .35;
    const sd   = (rows * spacing * .5 + .8) + s * .35;
    const slab = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.max(sw, sd) * .85, Math.max(sw, sd) * .88, .22, 12),
      stoneMat()
    );
    slab.scale.set(sw / Math.max(sw, sd), 1, sd / Math.max(sw, sd));
    slab.position.y = s * .22;
    g.add(slab);
  }
  const baseY = 3 * .22;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rand() < .15) continue;
      const px = (c - (cols - 1) / 2) * spacing;
      const pz = (r - (rows - 1) / 2) * spacing;
      const broken = rand() < .45;
      const h = broken ? colH * rr(.25, .75) : colH;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(colR * .88, colR, h, 8), stoneMat());
      shaft.position.set(px, baseY + h * .5, pz);
      g.add(shaft);
      shafts.push({ px, pz, h });
      if (!broken) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(colR * 1.3, colR * 1.05, colR * .5, 8), stoneMat());
        cap.position.set(px, baseY + h + colR * .22, pz);
        g.add(cap);
      }
      if (rand() < .25) {
        const fallen = new THREE.Mesh(
          new THREE.CylinderGeometry(colR * .85, colR * .85, colH * rr(.4, .9), 8), stoneMat()
        );
        fallen.rotation.z = Math.PI / 2 + (rand() - .5) * .3;
        fallen.rotation.y = rand() * Math.PI * 2;
        fallen.position.set(px + rr(-2, 2), baseY + colR * .8, pz + rr(-2, 2));
        g.add(fallen);
      }
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols - 1; c++) {
      if (rand() < .4) continue;
      const px = (c - (cols - 1) / 2) * spacing + spacing / 2;
      const pz = (r - (rows - 1) / 2) * spacing;
      const lintel = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, spacing + .1, 7), stoneMat());
      lintel.rotation.z = Math.PI / 2;
      lintel.position.set(px, baseY + colH + colR * .55, pz);
      g.add(lintel);
    }
  }

  for (let i = 0; i < 6 + Math.floor(rand() * 8); i++) {
    const r2 = rr(.15, .9);
    const d  = new THREE.Mesh(new THREE.IcosahedronGeometry(r2, 0), stoneMat());
    d.position.set(rr(-cols * spacing * .7, cols * spacing * .7), r2 * .5, rr(-spacing * 2, spacing * 2));
    d.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI * .4);
    d.scale.y = rr(.3, .7);
    g.add(d);
  }

  g.rotation.y = rand() * Math.PI * 2;
  g.position.set(cx, heightFn(cx, cz), cz);
  scene.add(g);
  enableShadows(g);
  // Fûts debout seulement : les fûts couchés et les débris se franchissent.
  const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
  for (const { px, pz, h } of shafts)
    addCircleCollider(cx + px * c + pz * s, cz - px * s + pz * c, colR, g.position.y + baseY + h, g);
  // Socle praticable : la dalle du dessus (la plus large, dessus à .55) est un ovale, les escaliers
  // ne connaissent que des rectangles → trois rectangles inscrits (en long, en large, carré).
  // stairHeightAt déborde de .4 de chaque côté : retiré ici pour ne pas flotter hors de la dalle.
  const A = (cols * spacing * .5 + 1.5) * .85, B = (rows * spacing * .5 + 1.5) * .85;
  for (const [fa, fb] of [[.92, .38], [.38, .92], [.72, .69]])
    registerStairway(cx, cz, g.rotation.y, 2 * (fa * A - .4), 2 * (fb * B - .4), .55, 1, g.position.y, g);
  return g;
}

// ── SPIRAL PLANT ──────────────────────────────────────────────────────────────
export function makeSpiralPlant(x, z, heightFn) {
  const g     = new THREE.Group();
  const turns = 3 + Math.floor(rand() * 3);
  const col   = rp([0x2A7A30, 0x3A8A20, 0x1A6A25, 0x4A9A30]);
  for (let i = 0; i < turns * 8; i++) {
    const t    = i / (turns * 8);
    const ang  = t * Math.PI * 2 * turns;
    const rad  = t * 1.8;
    const h    = t * 3.5;
    const size = rr(.12, .3);
    const leaf = new THREE.Mesh(
      new THREE.CircleGeometry(size, 5),
      new THREE.MeshPhongMaterial({ color: col, side: THREE.DoubleSide, flatShading: true })
    );
    leaf.position.set(Math.cos(ang) * rad, h, Math.sin(ang) * rad);
    leaf.rotation.set(-.3, ang, -.2);
    g.add(leaf);
  }
  putA(g, x, z, 0, heightFn);
  return g;
}

// ── MIRROR ────────────────────────────────────────────────────────────────────
export function makeMirror(x, z, heightFn) {
  const g    = new THREE.Group();
  const aged = rand() > .5;
  const W    = rr(1.2, 2.2), H2 = rr(1.8, 3.2);
  const frameMat = new THREE.MeshPhongMaterial({
    color: aged ? rp([0x8B7355, 0x6B5535, 0x9B8365]) : rp([0xCCBB99, 0xDDCCAA, 0xC8B890]),
    flatShading: true
  });
  [[0, H2/2, W/2+.06, .12, H2+.12, .12],
   [0, H2/2, -W/2-.06, .12, H2+.12, .12],
   [0, H2+.06, 0, W+.24, .12, .12],
   [0, -.06, 0, W+.24, .12, .12]
  ].forEach(([px, py, pz, fw, fh, fd]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fd), frameMat);
    m.position.set(px, py, pz);
    g.add(m);
  });
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(W, H2),
    new THREE.MeshPhongMaterial({
      color: aged ? 0x8899AA : 0xCCDDEE, emissive: aged ? 0x112233 : 0x334455,
      emissiveIntensity: .3, transparent: true, opacity: aged ? .65 : .82, side: THREE.DoubleSide
    })
  );
  glass.position.y = H2 / 2;
  g.add(glass);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(.06, .09, .4, 5), frameMat.clone());
  leg.position.y = -.2;
  g.add(leg);
  if (aged) {
    for (let i = 0; i < 5; i++) {
      const lf = new THREE.Mesh(
        new THREE.CircleGeometry(rr(.1, .25), 5),
        new THREE.MeshPhongMaterial({ color: 0x2A6A20, side: THREE.DoubleSide, flatShading: true })
      );
      lf.position.set((rand()-.5)*W*.8, rand()*H2*.9, .07);
      lf.rotation.set((rand()-.5)*.5, 0, rand()*Math.PI*2);
      g.add(lf);
    }
  }
  g.rotation.y = rand() * Math.PI * 2;
  putA(g, x, z, 0, heightFn);
  return g;
}

// ── STAIRWAY ──────────────────────────────────────────────────────────────────
export function makeStairway(x, z, heightFn) {
  const g      = new THREE.Group();
  const steps  = 6 + Math.floor(rand() * 8);
  const sw     = rr(2, 4), sh = rr(.22, .38), sd = rr(.45, .7);
  const aged   = rand() > .4;
  const smat   = () => new THREE.MeshPhongMaterial({
    color: aged ? rp([0xB8A888, 0xA89878, 0xC8B898]) : rp([0xD8D0C0, 0xCCC4B4, 0xE0D8C8]),
    flatShading: true
  });
  for (let i = 0; i < steps; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sd), smat());
    step.position.set(0, sh * .5 + i * sh, i * sd);
    g.add(step);
    if (aged && rand() < .3) {
      const chip = new THREE.Mesh(new THREE.IcosahedronGeometry(rr(.08, .22), 0), smat());
      chip.position.set((rand()-.5)*sw*.7, sh*.5+i*sh+.1, i*sd+(rand()-.5)*sd*.4);
      g.add(chip);
    }
  }
  if (aged) {
    for (let i = 0; i < 4; i++) {
      const s    = Math.floor(rand() * steps);
      const fern = new THREE.Mesh(
        new THREE.CircleGeometry(rr(.2, .5), 5),
        new THREE.MeshPhongMaterial({ color: rp([0x2A7A20, 0x3A8A28]), side: THREE.DoubleSide, flatShading: true })
      );
      fern.position.set((rand()-.5)*sw*.6, sh*.5+s*sh+.15, s*sd+(rand()-.5)*sd*.3);
      fern.rotation.set(rr(-.4,.1), rand()*Math.PI*2, 0);
      g.add(fern);
    }
  }
  const rotY = rand() * Math.PI * 2;
  g.rotation.y = rotY;
  g.rotation.x = rr(-.05, .05);
  putA(g, x, z, 0, heightFn);
  registerStairway(x, z, rotY, sw, sd, sh, steps, heightFn(x, z), g);
  return g;
}

// ── LEVEL 4 EXCLUSIVES ────────────────────────────────────────────────────────

export function makeBuriedArch(x, z, heightFn) {
  const g       = new THREE.Group();
  const archMat = () => new THREE.MeshPhongMaterial({
    color: rp([0x3A3530, 0x2A2520, 0x4A4035]), flatShading: true
  });
  const spacing = rr(1.8, 3.2);

  // Deux demi-colonnes qui sortent du sol
  [-spacing / 2, spacing / 2].forEach(ox => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.35, 2, 8), archMat());
    col.position.set(ox, 1, 0);
    g.add(col);
  });

  // Arc simulé par 8 cylindres en demi-cercle
  const arcR = spacing / 2;
  for (let i = 0; i < 8; i++) {
    const a   = (i / 7) * Math.PI;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.6, 6), archMat());
    seg.position.set(Math.cos(a) * arcR, 2 + Math.sin(a) * arcR, 0);
    seg.rotation.z = a - Math.PI / 2;
    g.add(seg);
  }

  g.rotation.y = rand() * Math.PI * 2;
  g.position.set(x, heightFn(x, z) - 1.5, z);
  scene.add(g);
  return g;
}

export function makeMedusa(x, z, heightFn) {
  const g     = new THREE.Group();
  const bodyR = rr(0.8, 1.8);
  const body  = new THREE.Mesh(
    new THREE.IcosahedronGeometry(bodyR, 1),
    new THREE.MeshPhongMaterial({
      color: 0x8844CC, emissive: 0x6622AA, emissiveIntensity: 0.6,
      transparent: true, opacity: 0.65, flatShading: true
    })
  );
  g.add(body);

  for (let i = 0; i < 6; i++) {
    const tLen = rr(1.5, 3.5);
    const t    = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.01, tLen, 4),
      new THREE.MeshPhongMaterial({ color: 0x6622AA, flatShading: true })
    );
    const a = (i / 6) * Math.PI * 2;
    t.position.set(Math.cos(a) * bodyR * 0.5, -bodyR - tLen * 0.5, Math.sin(a) * bodyR * 0.5);
    t.rotation.x = rr(-0.3, 0.3);
    t.rotation.z = rr(-0.3, 0.3);
    g.add(t);
  }

  const baseY = heightFn(x, z) + rr(2, 6);
  g.position.set(x, baseY, z);
  g.userData.floatPhase = rand() * Math.PI * 2;
  g.userData.floatSpeed = rr(0.3, 0.7);
  g.userData.floatAmp   = rr(0.3, 0.8);
  g.userData.baseY      = baseY;
  scene.add(g);
  return g;
}

export function makeCoral(x, z, heightFn) {
  const g     = new THREE.Group();
  const cols  = [0xCC3355, 0xDD4444, 0xBB2244, 0xCC5533];
  const cMat  = () => new THREE.MeshPhongMaterial({ color: rp(cols), flatShading: true });
  const stemH = rr(1.5, 3.5);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, stemH, 5), cMat());
  stem.position.y = stemH * 0.5;
  g.add(stem);

  const branchCount = 4 + Math.floor(rand() * 2);
  for (let i = 0; i < branchCount; i++) {
    const bLen   = rr(0.7, 1.6);
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, bLen, 5), cMat());
    const a  = (i / branchCount) * Math.PI * 2;
    const bY = stemH * rr(0.35, 0.85);
    branch.rotation.z = Math.PI / 4;
    branch.rotation.y = a;
    branch.position.set(Math.cos(a) * bLen * 0.35, bY + bLen * 0.35, Math.sin(a) * bLen * 0.35);
    g.add(branch);
  }

  putA(g, x, z, 0, heightFn);
  return g;
}

export function makeAnemone(x, z, heightFn) {
  const g        = new THREE.Group();
  const cols     = [0xFF6633, 0xFFAA22, 0xFF4422];
  const petalCount = 8 + Math.floor(rand() * 3);
  const radius   = rr(0.5, 1.4);

  for (let i = 0; i < petalCount; i++) {
    const a     = (i / petalCount) * Math.PI * 2;
    const petal = new THREE.Mesh(
      new THREE.ConeGeometry(radius * 0.35, radius, 6),
      new THREE.MeshPhongMaterial({ color: rp(cols), flatShading: true })
    );
    petal.position.set(Math.cos(a) * radius * 0.45, radius * 0.5, Math.sin(a) * radius * 0.45);
    petal.rotation.z = 0.5;
    petal.rotation.y = a;
    g.add(petal);
  }

  // Disque central
  const centre = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.25, radius * 0.3, 0.2, 6),
    new THREE.MeshPhongMaterial({ color: 0xFF8833, flatShading: true })
  );
  centre.position.y = 0.1;
  g.add(centre);

  putA(g, x, z, 0, heightFn);
  return g;
}

// ── SCREEN ────────────────────────────────────────────────────────────────────
export function makeScreen(x, z, heightFn) {
  const g    = new THREE.Group();
  const aged = rand() > .5;
  const W    = rr(.8, 2.2), H2 = rr(.6, 1.6), d = rr(.15, .35);
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(W, H2, d),
    new THREE.MeshPhongMaterial({ color: aged ? 0x3A3530 : 0x222222, flatShading: true })
  );
  body.position.y = H2 * .5;
  g.add(body);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(W * .88, H2 * .85),
    new THREE.MeshPhongMaterial({
      color: aged ? rp([0x112233, 0x111122, 0x221133]) : 0x080810,
      emissive: aged ? 0x000000 : rp([0x001122, 0x110022, 0x002211]),
      emissiveIntensity: aged ? 0 : .08,
    })
  );
  screen.position.set(0, H2 * .5, d * .51);
  g.add(screen);
  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(.04, .08, rr(.4, 1.2), 5),
    new THREE.MeshPhongMaterial({ color: 0x2A2A28, flatShading: true })
  );
  stand.position.y = stand.geometry.parameters.height * -.5 - .05;
  g.add(stand);
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(.25, .28, .06, 6),
    new THREE.MeshPhongMaterial({ color: 0x222220, flatShading: true })
  );
  base.position.y = -stand.geometry.parameters.height - .08;
  g.add(base);
  if (aged) {
    for (let i = 0; i < 4; i++) {
      const lf = new THREE.Mesh(
        new THREE.CircleGeometry(rr(.12, .3), 5),
        new THREE.MeshPhongMaterial({ color: rp([0x2A7A20, 0x3A8A28, 0x1A5A18]), side: THREE.DoubleSide, flatShading: true })
      );
      lf.position.set((rand()-.5)*W, H2*(rand()*.9+.05), d*.5+.02);
      lf.rotation.set(rr(-.3,.3), 0, rand()*Math.PI*2);
      g.add(lf);
    }
  }
  g.rotation.y = rand() * Math.PI * 2;
  putA(g, x, z, 0, heightFn);
  return g;
}
