// Port abandonné de l'océan (idée de l'utilisateur, 27/10) : le fond marin est à sec, et au bord du
// monde, juste après les limites jouables, un quai en béton dresse son mur, un grand ponton sur pilotis
// s'avance au-dessus du sable et s'arrête quelques unités hors de portée, et derrière le quai s'étend
// la ville portuaire : immeubles, grues, conteneurs, cuves, phare. Rien n'est accessible, tout se lit
// de loin dans la brume (le brouillard de l'océan coupe vers 95 u).
// Côté : celui où la ligne stèle → épave rencontre le bord du terrain, le ponton dans l'axe (vu de la
// stèle, il est derrière l'épave : le travelling du flash du passé l'a en arrière-plan). L'océan n'a pas
// de graine : tout est tiré à chaque chargement. Tout est instancié (une dizaine d'objets à dessiner),
// sans lumière. setPast(on) : au passé le port est le même, plus clair, ses feux allumés.
import * as THREE from 'three';
import { scene, BOUND } from './world.js';

const WALL = 108;                    // |coordonnée| du mur de quai (le terrain de l'océan s'arrête à 100)
const DECK = 9;                      // hauteur du quai et du pont du ponton
const PIER_W = 9, PIER_L = WALL - (BOUND + 4);   // la pointe s'arrête 4 u après la limite jouable

const _tex = (draw, w, h) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
const facadeTex = () => _tex((x, w, h) => {
  x.fillStyle = '#CFCABE'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#20272D';
  for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) x.fillRect(8 + c * 30, 10 + r * 20, 18, 12);
}, 128, 128);
const stripeTex = () => _tex((x, w, h) => {
  for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? '#D8D2C4' : '#A8402E'; x.fillRect(0, i * h / 4, w, h / 4); }
}, 8, 64);
const glowTex = () => _tex((x, w) => {
  const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, w, w);
}, 64, 64);

// `from` → `to` : stèle et épave (Vector3). H : relief du niveau.
export function makeHarbor({ from, to, H }) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const axisX = Math.abs(dx) > Math.abs(dz), dir = Math.sign(axisX ? dx : dz);
  const c = dir * WALL;
  const s = (c - (axisX ? from.x : from.z)) / (axisX ? dx : dz);
  const hit = Math.max(-50, Math.min(50, (axisX ? from.z : from.x) + (axisX ? dz : dx) * s));

  // Repère local : z vers l'intérieur du niveau (0 = face du quai, négatif = la ville), x le long du quai.
  const root = new THREE.Group();
  const inward = axisX ? new THREE.Vector3(-dir, 0, 0) : new THREE.Vector3(0, 0, -dir);
  root.position.set(axisX ? c : 0, 0, axisX ? 0 : c);
  root.rotation.y = Math.atan2(inward.x, inward.z);
  scene.add(root);
  root.updateMatrixWorld(true);
  const px = root.worldToLocal(new THREE.Vector3(axisX ? c : hit, 0, axisX ? hit : c)).x;   // le ponton, dans l'axe
  const _v = new THREE.Vector3();
  const Hl = (x, z) => { root.localToWorld(_v.set(x, 0, z)); return H(_v.x, _v.z); };

  const tint = [];     // matériaux éclaircis au passé : [matériau, couleur du présent]
  const lam = (color, extra = {}) => {
    const m = new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
    tint.push([m, new THREE.Color(color)]);
    return m;
  };
  const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); root.add(m); return m; };
  const instanced = (geo, mat, list) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    list.forEach((o, i) => {
      m4.compose(new THREE.Vector3(o.x, o.y, o.z), q.setFromEuler(new THREE.Euler(0, o.ry ?? 0, 0)), new THREE.Vector3(o.w ?? 1, o.h ?? 1, o.d ?? 1));
      im.setMatrixAt(i, m4);
      if (o.color !== undefined) im.setColorAt(i, col.set(o.color));
    });
    im.frustumCulled = false;
    root.add(im);
    return im;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const baseBox = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);   // pose au sol
  const baseCyl = (r0, r1, h, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n).translate(0, h / 2, 0);

  // Quai : mur de béton (assez profond pour couvrir les creux du relief), plateau, et un « tablier » qui
  // comble le vide entre le bord du terrain (100) et le mur (108).
  const concrete = lam(0x5C5A57), ground = lam(0x403E3B), soil = lam(0x2A2A32);
  mesh(box(340, 26, 6), concrete, 0, DECK - 13, -3);
  mesh(box(340, 1.2, 140), ground, 0, DECK - 0.6, -76);
  mesh(new THREE.PlaneGeometry(340, 18).rotateX(-Math.PI / 2), soil, 0, -1.8, 9);

  // Ponton : tablier, pilotis (hauteur adaptée au relief sous chacun), traverses, garde-corps, bollards, lampadaires.
  const deckMat = lam(0x6A6762), steel = lam(0x2E3236);
  mesh(box(PIER_W, 1.4, PIER_L), deckMat, px, DECK - 0.7, PIER_L / 2);
  const pillars = [], beams = [];
  for (const z of [5, 13, 21, 29]) {
    for (const x of [px - 3.3, px + 3.3]) { const b = Hl(x, z) - 1.5; pillars.push({ x, y: b, z, h: DECK - 1.4 - b }); }
    beams.push({ x: px, y: DECK - 3, z, w: 7.2 });
  }
  for (const x of [px - 1.8, px + 1.8]) { const b = Hl(x, PIER_L + 2.5) - 1.5; pillars.push({ x, y: b, z: PIER_L + 2.5, h: DECK - 1.4 - b + 1.2 }); }  // duc d'Albe
  instanced(baseCyl(0.62, 0.72, 1, 8), lam(0x57554F), pillars);
  instanced(box(1, 0.5, 0.5), lam(0x57554F), beams);
  const posts = [], bollards = [], lamps = [];
  for (const side of [-1, 1]) {
    for (let z = 1; z <= 31; z += 3) posts.push({ x: px + side * (PIER_W / 2 - 0.3), y: DECK + 0.55, z });
    for (const z of [3, 17, 29]) bollards.push({ x: px + side * (PIER_W / 2 - 0.7), y: DECK + 0.35, z });
    for (const z of [8, 20, 31]) lamps.push({ x: px + side * (PIER_W / 2 - 0.3), y: DECK + 3.5, z });
    mesh(box(0.1, 0.1, PIER_L), steel, px + side * (PIER_W / 2 - 0.3), DECK + 1.05, PIER_L / 2);
  }
  instanced(box(0.14, 1.1, 0.14), steel, posts);
  instanced(box(0.7, 0.7, 0.7).scale(0.5, 1, 0.5), steel, bollards);
  instanced(new THREE.CylinderGeometry(0.1, 0.12, 7, 6), steel, lamps);
  instanced(box(0.9, 0.3, 0.5), steel, lamps.map(l => ({ ...l, y: l.y + 3.6 })));

  // Ville : blocs derrière le quai, quelques tours, des trous pour les rues. Façades à fenêtres mortes
  // (une seule texture, teintée par bâtiment).
  const palette = [0xB8B0A0, 0x9C968C, 0xA89C86, 0x8E9498, 0xB0A090, 0x948A7E];
  const blocks = [];
  for (let r = 0; r < 5; r++) for (let cc = -8; cc <= 8; cc++) {
    if (Math.random() < 0.18) continue;                                           // une rue
    const tall = Math.random() < 0.12;
    blocks.push({ x: px + cc * 17 + (Math.random() - 0.5) * 4, y: DECK, z: -30 - r * 20 + (Math.random() - 0.5) * 4,
      w: 8 + Math.random() * 6, d: 9 + Math.random() * 6, h: tall ? 26 + Math.random() * 16 : 6 + Math.random() * 12,
      color: palette[Math.floor(Math.random() * palette.length)] });
  }
  const facade = facadeTex();
  const townMat = lam(0xFFFFFF, { map: facade });
  instanced(baseBox(1, 1, 1), townMat, blocks);

  // Cuves, cheminées.
  instanced(baseCyl(8, 8, 11, 14), lam(0x7A766E), [-84, -62, 62, 84].map(o => ({ x: px + o, y: DECK, z: -14 })));
  instanced(baseCyl(1.6, 2.2, 38, 8), lam(0x6A5E56), [{ x: px - 100, y: DECK, z: -40 }, { x: px + 104, y: DECK, z: -52 }]);

  // Conteneurs : deux parcs de part et d'autre de la racine du ponton, empilés sur 1 à 3.
  const boxes = [], tints = [0xA8402E, 0x3E6E8E, 0x5E7A4E, 0xC89A3A, 0x8A8A86, 0x6E3E3A];
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
    const n = 1 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) boxes.push({ x: px + side * (16 + i * 6.8), y: DECK + k * 2.6, z: -8 - j * 3.4, ry: (Math.random() - 0.5) * 0.06,
      color: tints[Math.floor(Math.random() * tints.length)] });
  }
  instanced(baseBox(6.2, 2.6, 2.4), lam(0xFFFFFF), boxes);

  // Grues portiques sur le bord du quai : deux pieds, un portique, une flèche tendue au-dessus de l'eau.
  const rust = lam(0x7E4430);
  for (const o of [-40, 30, 66]) {
    const crane = new THREE.Group();
    for (const x of [-4.5, 4.5]) { const leg = new THREE.Mesh(baseBox(1.2, 20, 1.2), rust); leg.position.set(x, 0, 0); crane.add(leg); }
    const top = new THREE.Mesh(box(11, 1.4, 2.4), rust); top.position.set(0, 20, 0); crane.add(top);
    const boom = new THREE.Mesh(box(1.3, 1.3, 30), rust); boom.position.set(0, 22, 9); boom.rotation.x = -0.1; crane.add(boom);
    const cab = new THREE.Mesh(box(2.4, 2.2, 2.4), rust); cab.position.set(0, 21.5, 0); crane.add(cab);
    crane.position.set(px + o, DECK, -4);
    root.add(crane);
  }

  // Phare au bout du quai : fût rayé, galerie, lanterne (éteinte au présent, allumée au passé).
  const lx = px + 88;
  const stripes = lam(0xFFFFFF, { map: stripeTex() });
  mesh(baseCyl(3.4, 2.4, 24, 12), stripes, lx, DECK, -4);
  mesh(baseCyl(3.4, 3.4, 0.6, 12), concrete, lx, DECK + 24, -4);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x2A2420 });
  mesh(baseCyl(1.7, 1.7, 3, 10), lampMat, lx, DECK + 24.6, -4);
  mesh(new THREE.ConeGeometry(2.2, 2.4, 10).translate(0, 1.2, 0), lam(0x5A3A2C), lx, DECK + 27.6, -4);
  const glow = glowTex();
  const mkBeacon = (x, y, z, scale) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xFFB060, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.setScalar(scale); sp.position.set(x, y, z); sp.visible = false; root.add(sp);
    return sp;
  };
  const beacons = [mkBeacon(lx, DECK + 26, -4, 16), mkBeacon(px, DECK + 3.2, PIER_L - 0.5, 5)];   // phare, bout du ponton

  function setPast(on) {
    for (const [m, base] of tint) m.color.copy(base).multiplyScalar(on ? 1.45 : 1);
    lampMat.color.setHex(on ? 0xFFC070 : 0x2A2420);
    for (const b of beacons) b.visible = on;
  }
  setPast(false);

  return {
    group: root,
    // Point le plus avancé du ponton, en coordonnées monde (pour les essais et le cadrage).
    tip: root.localToWorld(new THREE.Vector3(px, DECK, PIER_L)),
    setPast,
    dispose() {
      root.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
      scene.remove(root);
    },
  };
}
