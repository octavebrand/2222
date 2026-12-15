// Le mécano (A6) et son comptoir à auvent (A4), validés sur la board du mécano
// (claude.ai/artifact/7J5V95PN44xBdwNPGPM5pM) dont ce code est repris. Repère : le
// comptoir fait face à +Z, le mécano se tient derrière (z = -0,75). Échelle du jeu :
// la sonde fait 0,55 de rayon, comme sur la board.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const L = c => new THREE.MeshLambertMaterial({ color: c });
const GLOW = c => new THREE.MeshBasicMaterial({ color: c });
function M(geo, mat, x = 0, y = 0, z = 0, r = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(r.x ?? 0, r.y ?? 0, r.z ?? 0);
  if (r.s) m.scale.set(...r.s);
  return m;
}
const _up = new THREE.Vector3(0, 1, 0);
function limb(a, b, rad, mat) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), len = d.length();
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(rad, Math.max(0.01, len - rad * 2), 6, 12), mat);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(_up, d.normalize());
  return m;
}
// Spirale à trois bras (leitmotiv violet), dessinée sur un canevas.
function spiralCanvas(w, h, bg, stroke, lw, r0, r1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); }
  x.translate(w / 2, h / 2); x.strokeStyle = stroke; x.lineWidth = lw; x.lineCap = 'round';
  for (let a = 0; a < 3; a++) {
    x.save(); x.rotate(a * Math.PI * 2 / 3); x.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, ang = t * Math.PI * 1.15, r = r0 + t * r1;
      i ? x.lineTo(Math.cos(ang) * r, Math.sin(ang) * r) : x.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
    }
    x.stroke(); x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Textures partagées entre les niveaux, créées une fois (le dispose des matériaux ne les touche pas).
let _tex = null;
function _textures() {
  if (_tex) return _tex;
  const shadow = document.createElement('canvas'); shadow.width = shadow.height = 128;
  const sx = shadow.getContext('2d'), g = sx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,.3)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  sx.fillStyle = g; sx.fillRect(0, 0, 128, 128);
  const st = new THREE.CanvasTexture(shadow); st.colorSpace = THREE.SRGBColorSpace;
  const glow = document.createElement('canvas'); glow.width = glow.height = 128;
  const gx = glow.getContext('2d'), gg = gx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gg.addColorStop(0, 'rgba(255,255,255,1)'); gg.addColorStop(0.35, 'rgba(255,255,255,.45)'); gg.addColorStop(1, 'rgba(255,255,255,0)');
  gx.fillStyle = gg; gx.fillRect(0, 0, 128, 128);
  const gt = new THREE.CanvasTexture(glow); gt.colorSpace = THREE.SRGBColorSpace;
  _tex = {
    spiral: spiralCanvas(128, 128, null, '#8A4FE0', 128 * 0.07, 128 * 0.05, 128 * 0.38),
    awning: spiralCanvas(270, 160, '#7A56C9', '#EDE3C8', 9, 4, 58),
    shadow: st,
    glow: gt,
  };
  return _tex;
}
const decal = (r, x, y, z, rot = {}) => M(new THREE.CircleGeometry(r, 32),
  new THREE.MeshBasicMaterial({ map: _textures().spiral, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), x, y, z, rot);
const shadow = (r, x = 0, z = 0) => M(new THREE.PlaneGeometry(r * 2, r * 2),
  new THREE.MeshBasicMaterial({ map: _textures().shadow, transparent: true, depthWrite: false }), x, 0.005, z, { x: -Math.PI / 2 });

const YELLOW = 0xE8B33A, DARK = 0x3A3F4A, CREAM = 0xEDE3C8, EYE = 0x5FF2E0, WOOD = 0xC08A52, ORANGE = 0xE07B39, VIOLET = 0x7A56C9;

// Le comptoir : crème, enseigne spirale, auvent violet à la spirale, bandes lumineuses turquoise, et le bazar.
function _stand() {
  const g = new THREE.Group(), D = L(DARK), C = L(CREAM), V = L(VIOLET), strip = GLOW(EYE), T = _textures();
  g.add(M(new RoundedBoxGeometry(2.4, 0.92, 0.75, 3, 0.08), C, 0, 0.46, 0));
  g.add(M(new RoundedBoxGeometry(2.56, 0.1, 0.86, 2, 0.04), L(0xD6CAAA), 0, 0.96, 0));
  g.add(M(new RoundedBoxGeometry(2.3, 0.04, 0.04, 1, 0.015), strip, 0, 0.84, 0.385));
  g.add(M(new THREE.CircleGeometry(0.26, 32), new THREE.MeshBasicMaterial({ map: T.spiral, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 0, 0.45, 0.381));
  g.add(M(new THREE.TorusGeometry(0.27, 0.025, 8, 32), V, 0, 0.45, 0.381));
  // Auvent à 2,8 u : plus bas, ses festons cachaient la tête du mécano.
  for (const s of [-1, 1]) g.add(M(new THREE.CylinderGeometry(0.05, 0.05, 3.05, 10), C, s * 1.2, 1.525, -1.0));
  g.add(M(new THREE.BoxGeometry(2.7, 0.06, 1.6), [V, V, new THREE.MeshLambertMaterial({ map: T.awning }), V, V, V], 0, 2.8, -0.3, { x: 0.22 }));
  g.add(M(new RoundedBoxGeometry(2.7, 0.05, 0.05, 1, 0.02), strip, 0, 2.6, 0.5, { x: 0.22 }));
  g.add(M(new THREE.CylinderGeometry(0.14, 0.14, 0.32, 20), new THREE.MeshLambertMaterial({ color: 0xBFEFDF, transparent: true, opacity: 0.45 }), 0.75, 1.17, 0.05));
  [[0x6FE0B0, 0.7, 1.1], [0xFF88BB, 0.8, 1.18], [0xAA77FF, 0.74, 1.26]].forEach(([c, x, y]) => g.add(M(new THREE.SphereGeometry(0.045, 10, 8), GLOW(c), x, y, 0.05)));
  for (let i = 0; i < 2; i++) g.add(M(new THREE.TorusGeometry(0.13, 0.05, 8, 20), L(ORANGE), -0.75, 1.04 + i * 0.1, 0, { x: Math.PI / 2 }));
  g.add(limb([0.6, 2.75, -0.35], [0.6, 2.45, -0.35], 0.012, D));
  g.add(M(new THREE.SphereGeometry(0.07, 12, 10), GLOW(0xFFD27A), 0.6, 2.4, -0.35));
  // Bazar : burette, clé, écrous, bobine, caisse de spores, tournevis, plan roulé, ampoule.
  const O = L(ORANGE), top = 1.01;
  g.add(M(new THREE.CylinderGeometry(0.085, 0.085, 0.16, 18), L(0xD9534F), -0.35, top + 0.08, 0.12));
  g.add(M(new THREE.ConeGeometry(0.085, 0.08, 18), L(0xD9534F), -0.35, top + 0.2, 0.12));
  g.add(limb([-0.31, top + 0.18, 0.12], [-0.17, top + 0.3, 0.12], 0.014, D));
  g.add(limb([0.1, top + 0.025, 0.27], [0.4, top + 0.025, 0.14], 0.025, O));
  g.add(M(new THREE.TorusGeometry(0.05, 0.022, 8, 18, Math.PI * 1.4), O, 0.44, top + 0.025, 0.12, { x: Math.PI / 2, z: 0.6 }));
  [[0.2, -0.1], [0.3, 0.02], [-0.1, 0.3], [0.55, 0.3], [-0.58, 0.28]].forEach(([x, z], i) =>
    g.add(M(new THREE.CylinderGeometry(0.035, 0.035, 0.025, 6), D, x, top + 0.013, z, { y: i * 0.7 })));
  g.add(M(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 16), L(0x5FBFB0), 1.02, top + 0.1, -0.12, { z: Math.PI / 2 }));
  for (const dx of [-0.085, 0.085]) g.add(M(new THREE.CylinderGeometry(0.1, 0.1, 0.025, 20), D, 1.02 + dx, top + 0.1, -0.12, { z: Math.PI / 2 }));
  g.add(M(new RoundedBoxGeometry(0.32, 0.2, 0.24, 2, 0.03), L(WOOD), -1.05, top + 0.1, -0.22));
  [[0x6FE0B0, -1.1], [0xFF88BB, -0.99]].forEach(([c, x]) => g.add(M(new THREE.SphereGeometry(0.05, 10, 8), GLOW(c), x, top + 0.21, -0.22)));
  g.add(limb([0.64, top + 0.03, 0.33], [0.8, top + 0.03, 0.29], 0.03, L(YELLOW)));
  g.add(limb([0.8, top + 0.03, 0.29], [0.98, top + 0.03, 0.24], 0.01, D));
  g.add(M(new THREE.CylinderGeometry(0.035, 0.035, 0.42, 14), L(0x9CC7E8), -0.72, top + 0.035, 0.31, { y: 0.35, z: Math.PI / 2 }));
  g.add(M(new THREE.SphereGeometry(0.05, 12, 10), L(0xFFF2C8), 0.33, top + 0.06, -0.25));
  g.add(M(new THREE.CylinderGeometry(0.025, 0.025, 0.05, 10), D, 0.33, top + 0.025, -0.25));
  return g;
}

// Le mécano A6 : bidon jaune sur roue, tête crème avec antenne, yeux plats dans un tour de lunettes.
// Chaque œil est orienté selon la normale de la tête (ellipsoïde 0,3 × 0,258 × 0,3) là où il se pose.
function _mecano() {
  const g = new THREE.Group(), Y = L(YELLOW), D = L(DARK), C = L(CREAM), eyeM = GLOW(EYE), shine = GLOW(0xFFFFFF);
  const wheel = new THREE.Group(); wheel.position.y = 0.32; wheel.rotation.y = Math.PI / 2; g.add(wheel);
  const spin = new THREE.Group(); wheel.add(spin);
  spin.add(M(new THREE.TorusGeometry(0.22, 0.1, 12, 28), D));
  spin.add(M(new RoundedBoxGeometry(0.36, 0.06, 0.06, 2, 0.02), C));
  spin.add(M(new THREE.CylinderGeometry(0.08, 0.08, 0.24, 14), C, 0, 0, 0, { x: Math.PI / 2 }));
  const body = new THREE.Group(); g.add(body);
  body.add(M(new THREE.SphereGeometry(0.46, 32, 24), Y, 0, 1.15, 0, { s: [1, 1.12, 1] }));
  body.add(M(new THREE.TorusGeometry(0.455, 0.045, 8, 40), D, 0, 1.05, 0, { x: Math.PI / 2 }));
  body.add(M(new RoundedBoxGeometry(0.2, 0.15, 0.05, 2, 0.02), L(0xB5562B), 0.3, 1.35, 0.31, { y: 0.75, z: 0.25 }));
  body.add(decal(0.11, 0, 1.25, 0.456));
  body.add(M(new THREE.CylinderGeometry(0.08, 0.1, 0.12, 12), D, 0, 1.71, 0));
  const head = new THREE.Group(); head.position.y = 2.0; body.add(head);
  const HA = 0.3, HB = 0.258;
  head.add(M(new THREE.SphereGeometry(HA, 28, 20), C, 0, 0, 0, { s: [1, HB / HA, 1] }));
  head.add(limb([0, 0.22, 0], [0.07, 0.5, -0.03], 0.015, D));
  const ball = M(new THREE.SphereGeometry(0.05, 10, 8), eyeM, 0.07, 0.52, -0.03); head.add(ball);
  const eyes = [], zAxis = new THREE.Vector3(0, 0, 1);
  for (const s of [-1, 1]) {
    const x = s * 0.13, y = 0.02, z = HA * Math.sqrt(1 - (x * x) / (HA * HA) - (y * y) / (HB * HB));
    const n = new THREE.Vector3(x / (HA * HA), y / (HB * HB), z / (HA * HA)).normalize();
    const eye = new THREE.Group(); eye.position.set(x, y, z).addScaledVector(n, 0.006); eye.quaternion.setFromUnitVectors(zAxis, n); head.add(eye);
    const disc = M(new THREE.CircleGeometry(0.095, 32), eyeM); eye.add(disc); eyes.push(disc);
    disc.add(M(new THREE.CircleGeometry(0.026, 16), shine, -0.035, 0.04, 0.002));
    eye.add(M(new THREE.TorusGeometry(0.1, 0.026, 10, 32), D, 0, 0, 0.012));
  }
  const armL = new THREE.Group(); armL.position.set(-0.47, 1.28, 0); body.add(armL);
  armL.add(limb([0, 0, 0], [-0.18, -0.45, 0.2], 0.05, D));
  armL.add(M(new THREE.SphereGeometry(0.11, 14, 10), C, -0.2, -0.5, 0.22));
  const armR = new THREE.Group(); armR.position.set(0.47, 1.28, 0); body.add(armR);
  armR.add(limb([0, 0, 0], [0.18, -0.4, 0.25], 0.05, D));
  armR.add(M(new THREE.TorusGeometry(0.1, 0.04, 8, 20, Math.PI * 1.45), Y, 0.21, -0.5, 0.28, { z: Math.PI * 0.27 }));
  g.add(shadow(0.6));
  const anim = t => {
    body.position.y = Math.sin(t * 2) * 0.025;
    spin.rotation.z = Math.sin(t * 1.3) * 0.6;
    head.rotation.y = Math.sin(t * 0.7) * 0.35;
    const blink = (t % 3.4) < 0.12 ? 0.15 : 1;
    eyes.forEach(e => e.scale.set(1, blink, 1));
    ball.scale.setScalar(1 + Math.sin(t * 3) * 0.12);
    armR.rotation.x = Math.sin(t * 2.2) * 0.25;
  };
  return { g, anim };
}

// La nuit, l'ampoule de l'auvent éclaire : halo, flaque chaude au sol, stand en emissive.
// Pas de PointLight : océan, ville, espace et la montagne en ont déjà, le budget est de 3.
const WARM = new THREE.Color(0xFFD9A0);
function _nightLight(g) {
  const T = _textures();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: 0xFFC872, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.position.set(0.6, 2.4, -0.35); halo.scale.setScalar(1.6); halo.visible = false;
  g.add(halo);
  // Géométrie posée dans le plan XZ du stand, anneaux concentriques pour épouser le relief (makeMecano).
  const poolGeo = new THREE.RingGeometry(0.01, 3.8, 40, 8).rotateX(-Math.PI / 2);
  const pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({ map: T.glow, color: 0xFFB45A, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  // Le RingGeometry a des UV en coordonnées du plan : recentrés sur la texture radiale.
  const uv = poolGeo.attributes.uv, pos = poolGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / 7.6, 0.5 - pos.getZ(i) / 7.6);
  pool.position.set(0.3, 0, 0.2); pool.visible = false;
  g.add(pool);
  const lit = new Set();
  g.traverse(o => { if (o.material?.isMeshLambertMaterial && !o.material.transparent) lit.add(o.material); });
  lit.forEach(m => { if (m.map) m.emissiveMap = m.map; });
  let last = -1;
  const setNight = n => {
    if (Math.abs(n - last) < 0.01) return;
    last = n;
    halo.visible = pool.visible = n > 0;
    halo.material.opacity = n * 0.8;
    pool.material.opacity = n * 0.5;
    lit.forEach(m => m.emissive.copy(m.map ? WARM : m.color).multiply(WARM).multiplyScalar(n * 0.4));
  };
  return { pool, setNight };
}

// Le stand complet. anim(t) à appeler chaque frame tant qu'il est visible, setNight(0..1) aussi.
export function buildMecanoStand() {
  const g = _stand();
  const m = _mecano();
  m.g.position.z = -0.75;
  g.add(m.g);
  const { pool, setNight } = _nightLight(g);
  return { g, anim: m.anim, pool, setNight };
}
