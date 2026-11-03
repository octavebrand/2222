// Épave du chalutier de l'océan (fond marin asséché, idée de l'utilisateur du 27/10) : posée dans
// le niveau jouable, vieillie et à moitié ensablée, et rejouée neuve par le flash du passé de la
// stèle (cinematics/monolithOcean.js), au même endroit et dans le même sens. L'océan n'a pas de
// graine : l'endroit est cherché à chaque chargement, à plat et dégagé, autour de la stèle.
import * as THREE from 'three';
import { scene, isFreeSpot, registerExclusionZone } from './world.js';
import { addBoxCollider } from './collision.js';

const UP = new THREE.Vector3(0, 1, 0);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Ligne de vue stèle → épave : le flash du passé se tourne vers elle depuis la stèle, un temple ou un
// portail en travers ruinerait le plan. Points de passage tous les 3 u, hors des 4 premiers (la stèle) et
// des 6 derniers (l'épave, déjà testée).
function sightClear(mono, x, z) {
  const len = Math.hypot(x - mono.x, z - mono.z);
  for (let s = 4; s < len - 6; s += 3) {
    if (!isFreeSpot(mono.x + (x - mono.x) * s / len, mono.z + (z - mono.z) * s / len, 2.2)) return false;
  }
  return true;
}

// Un endroit autour de la stèle : de l'autre côté de l'arrivée (`away`), de biais pour que la coque se
// présente de flanc, loin de l'origine. Écart de relief sous la coque (9 u × 3) minimal. Dégagement
// exigé autour de la coque : temples et colonnes du décor réel ; on desserre jusqu'à trouver une place.
export function findWreckSpot(mono, away, H) {
  for (const [clear, rMax] of [[12, 24], [10, 24], [8, 32]]) {
    let best = null;
    for (let a = -1.2; a <= 1.2; a += 0.15) for (let r = 14; r <= rMax; r += 2) {
      const v = away.clone().applyAxisAngle(UP, a);
      const x = mono.x + v.x * r, z = mono.z + v.z * r;
      if (Math.hypot(x, z) < 12 || !isFreeSpot(x, z, clear) || !sightClear(mono, x, z)) continue;
      const hdg = away.clone().applyAxisAngle(UP, a + 1.2);
      let lo = Infinity, hi = -Infinity;
      for (const [al, la] of [[0, 0], [4, 0], [-4, 0], [0, 1.6], [0, -1.6], [4, 1.2], [-4, -1.2]]) {
        const y = H(x + hdg.x * al - hdg.z * la, z + hdg.z * al + hdg.x * la);
        lo = Math.min(lo, y); hi = Math.max(hi, y);
      }
      const score = hi - lo + r * 0.03;   // à relief égal, plutôt près de la stèle
      if (!best || score < best.score) best = { x, z, hdg, range: hi - lo, score };
    }
    if (best) return best;
  }
  return { x: mono.x + away.x * 18, z: mono.z + away.z * 18, hdg: away.clone().applyAxisAngle(UP, 1.2), range: 0 };
}

// Quille enfoncée sous le point le plus haut du sable, flancs et pont dehors ; gîte sur le côté, étrave piquée.
export function poseBoat(g, spot, H) {
  const { x, z, hdg } = spot;
  const y = Math.max(H(x, z), H(x + hdg.x * 4, z + hdg.z * 4), H(x - hdg.x * 4, z - hdg.z * 4),
                     H(x - hdg.z * 1.6, z + hdg.x * 1.6), H(x + hdg.z * 1.6, z - hdg.x * 1.6)) + 0.35;
  g.position.set(x, y, z);
  g.rotation.order = 'YXZ';
  g.rotation.set(0.1, Math.atan2(hdg.x, hdg.z), 0.2);
  return y;
}

// Bourrelets de sable le long de la coque (ils cachent le contact avec le relief).
export function makeSandMounds(spot, H, color, n, size) {
  const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color, flatShading: true }), { x: sx, z: sz, hdg } = spot;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, l = Math.cos(a) * 4.4, w = Math.sin(a) * 1.8;
    const m = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), mat);
    const x = sx + hdg.x * l - hdg.z * w, z = sz + hdg.z * l + hdg.x * w;
    m.scale.set(1.3, 0.22, 1.3); m.position.set(x, H(x, z) + 0.02, z);
    g.add(m);
  }
  return g;
}

const _tex = (draw, w, h) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return new THREE.CanvasTexture(c);
};
const glowTex = () => _tex((x, w) => {
  const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, w, w);
}, 64, 64);

// Chalutier : coque pincée à l'étrave et relevée, fond en V, passerelle, mât, bigue, treuil, lanterne.
// Avant = +z local. Vertex colors : fond rouille, flancs bleu passé, liston blanc, pont de bois.
// `aged` : l'épave d'aujourd'hui — couleurs ternies et verdies, mât brisé, plus de bigue, lanterne morte.
export function makeFishingBoat({ aged = false } = {}) {
  const P = aged
    ? { low: 0x4A3A2A, mid: 0x4A5A52, up: 0x8E8A7C, deck: 0x5E5440, cabin: 0x8F8C80, roof: 0x5A3A2C, dark: 0x15191B, wood: 0x3A3026,
        bulb: 0x2A2420 }
    : { low: 0x7A3A2A, mid: 0x4F7188, up: 0xD3CFC2, deck: 0x6A5A46, cabin: 0xD8D3C4, roof: 0x8A4A32, dark: 0x20262A, wood: 0x5A4A38,
        bulb: 0xFFC070 };
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(3, 2, 9, 3, 2, 12);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = (z + 4.5) / 9, bow = smooth(0.55, 1, t);
    let sx = 1 - 0.94 * bow;
    if (y < 0) sx *= 0.6;
    sx *= 1 - 0.18 * (1 - smooth(0, 0.18, t));
    p.setXYZ(i, x * sx, y + 1.1 * bow * bow, z);
    c.setHex(y > 0.95 ? P.deck : y > 0.3 ? P.up : y > -0.5 ? P.mid : P.low);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
  const mesh = (geom, mat, x, y, z) => { const m = new THREE.Mesh(geom, mat); m.position.set(x, y, z); g.add(m); return m; };
  mesh(geo, lam(0xFFFFFF, { vertexColors: true }), 0, 0, 0);

  const cabin = lam(P.cabin), roof = lam(P.roof), dark = lam(P.dark), wood = lam(P.wood);
  mesh(new THREE.BoxGeometry(2.2, 1.7, 2.6), cabin, 0, 1.85, -2.3);                 // passerelle
  mesh(new THREE.BoxGeometry(2.55, 0.15, 3.0), roof, 0, 2.78, -2.3);                // toit
  for (const x of [-1.11, 1.11]) mesh(new THREE.BoxGeometry(0.04, 0.5, 1.6), dark, x, 2.0, -2.3); // hublots de flanc
  mesh(new THREE.BoxGeometry(1.5, 0.5, 0.04), dark, 0, 2.05, -1.0);                 // baie avant
  if (aged) {
    const mast = mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.8, 6), wood, 0, 2.4, 0.6);   // mât brisé net
    mast.rotation.z = 0.2;
  } else {
    const mast = mesh(new THREE.CylinderGeometry(0.07, 0.11, 6.5, 6), wood, 0, 4.2, 0.6);
    mast.rotation.z = 0.04;
    const boom = mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.8, 6), wood, 0.9, 4.4, 1.0);
    boom.rotation.z = -0.95; boom.rotation.y = 0.2;                                  // bigue de pêche, retombée
  }
  const drum = mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.9, 10), roof, 0, 1.45, 2.2);
  drum.rotation.z = Math.PI / 2;                                                     // treuil
  // Lanterne du toit : seule lumière encore allumée, avant. Pas de PointLight (le niveau en a déjà trop).
  mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6), dark, 0, 3.1, -2.3);
  const bulbMat = new THREE.MeshBasicMaterial({ color: P.bulb });
  const bulb = mesh(new THREE.SphereGeometry(0.26, 10, 8), bulbMat, 0, 3.55, -2.3);
  let halo = null;
  if (!aged) {
    halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xFFA850, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(4.4); halo.position.copy(bulb.position); g.add(halo);
  }
  return { g, bulb, bulbMat, halo, lantern: bulb.position.clone() };
}

function _dispose(o) {
  o.traverse(c => { c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose(); });
  scene.remove(o);
}

// L'épave d'aujourd'hui, dans le niveau : ensablée, qui fait obstacle (cinq boîtes le long de la coque :
// les colliders sont des AABB), et son terrain réservé aux semis du niveau. À libérer par dispose().
export function placeWreck(spot, H, mono) {
  const boat = makeFishingBoat({ aged: true });
  const y = poseBoat(boat.g, spot, H);
  const group = new THREE.Group();
  group.add(boat.g, makeSandMounds(spot, H, 0x2F2F38, 9, 1.7));
  scene.add(group);
  for (const l of [-3.6, -1.8, 0, 1.8, 3.4]) addBoxCollider(spot.x + spot.hdg.x * l, spot.z + spot.hdg.z * l, 1.3, 1.3);
  // Le terrain de l'épave, et un couloir de vue jusqu'à la stèle (le décor semé ensuite l'évite).
  const unregister = [registerExclusionZone(spot.x, spot.z, 10)];
  const len = Math.hypot(spot.x - mono.x, spot.z - mono.z);
  for (let s = 4; s < len - 6; s += 4) unregister.push(registerExclusionZone(mono.x + (spot.x - mono.x) * s / len, mono.z + (spot.z - mono.z) * s / len, 2.5));
  // Pour ce qui se place hors de isFreeSpot (les portails : position tirée une fois pour tous les niveaux,
  // `portalAllowed` du niveau) : trop près de l'épave ou du couloir de vue ?
  const tooClose = (x, z) => {
    if (Math.hypot(x - spot.x, z - spot.z) < 18) return true;
    const dx = spot.x - mono.x, dz = spot.z - mono.z;
    const u = Math.min(1, Math.max(0, ((x - mono.x) * dx + (z - mono.z) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - (mono.x + dx * u), z - (mono.z + dz * u)) < 7;
  };
  return { group, spot, y, tooClose, dispose() { _dispose(group); unregister.forEach(u => u()); } };
}
