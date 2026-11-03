// La machine à capsules (machine A de la board des capsules, agrandie ×1,8) : socle violet à la
// spirale, façade crème, manivelle, bulle de verre pleine de capsules aux couleurs des raretés.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const L = c => new THREE.MeshLambertMaterial({ color: c });
const GLOW = c => new THREE.MeshBasicMaterial({ color: c });
function M(geo, mat, x = 0, y = 0, z = 0, r = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(r.x ?? 0, r.y ?? 0, r.z ?? 0);
  return m;
}
function canvasTex(draw, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let _tex = null;
function _textures() {
  return _tex ??= {
    spiral: canvasTex((x, s) => {
      x.translate(s / 2, s / 2); x.strokeStyle = '#EDE3C8'; x.lineWidth = s * 0.07; x.lineCap = 'round';
      for (let a = 0; a < 3; a++) {
        x.save(); x.rotate(a * Math.PI * 2 / 3); x.beginPath();
        for (let i = 0; i <= 40; i++) { const t = i / 40, ang = t * Math.PI * 1.15, r = s * (0.05 + t * 0.38); i ? x.lineTo(Math.cos(ang) * r, Math.sin(ang) * r) : x.moveTo(Math.cos(ang) * r, Math.sin(ang) * r); }
        x.stroke(); x.restore();
      }
    }),
    shadow: canvasTex((x, s) => { const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgba(0,0,0,.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); }),
  };
}

const DARK = 0x3A3F4A, CREAM = 0xEDE3C8, VIOLET = 0x7A56C9, EYE = 0x5FF2E0, ORANGE = 0xE07B39;
const CAPS = [0xBFE3FF, 0xBFE3FF, 0xBFE3FF, 0x7CFF8A, 0x7CFF8A, 0xB67CFF, 0xF2C14E];

// Les capsules de la bulle : trois InstancedMesh (moitié colorée, moitié crème, jonc), placées
// en rangées serrées dans la sphère de verre.
function _capsules(g) {
  const spots = [];
  for (let layer = 0; spots.length < 30 && layer < 12; layer++) for (let i = 0; i < 9 && spots.length < 30; i++) {
    const a = i * 2.4 + layer * 0.9, r = 0.1 + (i % 3) * 0.13, p = [Math.cos(a) * r, 1.24 + layer * 0.2, Math.sin(a) * r];
    if (p[0] * p[0] + (p[1] - 1.6) ** 2 + p[2] * p[2] < 0.46 * 0.46 && p[1] < 1.72) spots.push({ p, a, col: CAPS[(spots.length * 5 + layer) % CAPS.length] });
  }
  const n = spots.length, d = new THREE.Object3D(), col = new THREE.Color();
  const top = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), L(0xFFFFFF), n);
  const bot = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), L(0xF3EEDD), n);
  const ring = new THREE.InstancedMesh(new THREE.TorusGeometry(0.12, 0.012, 6, 24).rotateX(Math.PI / 2), L(DARK), n);
  spots.forEach((s, i) => {
    d.position.set(...s.p); d.rotation.set(s.a, s.a * 0.7, 0); d.updateMatrix();
    for (const im of [top, bot, ring]) im.setMatrixAt(i, d.matrix);
    top.setColorAt(i, col.setHex(s.col));
  });
  g.add(top, bot, ring);
}

export function buildCapsuleMachine() {
  const g = new THREE.Group(), V = L(VIOLET), C = L(CREAM), D = L(DARK), T = _textures();
  g.add(M(new RoundedBoxGeometry(1.1, 1.05, 1.0, 3, 0.12), V, 0, 0.525, 0));
  g.add(M(new RoundedBoxGeometry(0.8, 0.72, 0.04, 2, 0.02), C, 0, 0.56, 0.5));
  g.add(M(new THREE.CircleGeometry(0.13, 32), new THREE.MeshBasicMaterial({ map: T.spiral, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 0, 0.78, 0.525));
  g.add(M(new RoundedBoxGeometry(0.16, 0.04, 0.04, 1, 0.015), D, -0.22, 0.44, 0.53));
  const crank = new THREE.Group(); crank.position.set(0.2, 0.44, 0.54); g.add(crank);
  crank.add(M(new THREE.TorusGeometry(0.1, 0.032, 10, 24), D));
  const arm = M(new THREE.CapsuleGeometry(0.022, 0.09, 6, 12), D, 0, -0.06, 0.04, { x: -0.32 }); crank.add(arm);
  crank.add(M(new THREE.SphereGeometry(0.045, 10, 8), L(ORANGE), 0, -0.14, 0.07));
  g.add(M(new RoundedBoxGeometry(0.3, 0.17, 0.06, 2, 0.04), D, 0, 0.18, 0.51));
  g.add(M(new THREE.CylinderGeometry(0.5, 0.55, 0.12, 32), C, 0, 1.11, 0));
  g.add(M(new THREE.TorusGeometry(0.53, 0.02, 8, 48), GLOW(EYE), 0, 1.11, 0, { x: Math.PI / 2 }));
  _capsules(g);
  // Bulle de verre : trop transparente au premier jet (29/10). Teinte plus présente, liseré clair sur
  // le contour (sphère retournée, additive) et deux reflets blancs, pour qu'elle se lise comme du verre.
  g.add(M(new THREE.SphereGeometry(0.62, 32, 20), new THREE.MeshPhongMaterial({ color: 0xCFEFFF, transparent: true, opacity: 0.38, shininess: 120, specular: 0xFFFFFF, depthWrite: false }), 0, 1.6, 0));
  g.add(M(new THREE.SphereGeometry(0.64, 32, 20), new THREE.MeshBasicMaterial({ color: 0xBFEFFF, transparent: true, opacity: 0.22, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 1.6, 0));
  const shine = new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.8, depthWrite: false });
  const hl = M(new THREE.SphereGeometry(0.13, 14, 10), shine, -0.3, 1.91, 0.46, { z: 0.7 }); hl.scale.set(1, 0.45, 0.25); g.add(hl);
  const hl2 = M(new THREE.SphereGeometry(0.05, 10, 8), shine, -0.12, 1.98, 0.5); hl2.scale.set(1, 0.6, 0.3); g.add(hl2);
  g.add(M(new THREE.CylinderGeometry(0.12, 0.17, 0.12, 20), C, 0, 2.24, 0));
  g.add(M(new THREE.SphereGeometry(0.06, 12, 10), GLOW(EYE), 0, 2.34, 0));
  g.add(M(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: T.shadow, transparent: true, depthWrite: false }), 0, 0.005, 0, { x: -Math.PI / 2 }));
  g.scale.setScalar(1.8);   // ×1,2 sur la board, puis ×1,5 en jeu (29/10) : trop petite à côté de la sonde
  return { g, anim: t => { crank.rotation.z = Math.sin(t * 1.5) * 1.2; } };
}
