// Cosmétiques de la sonde (ECONOMIE.md, phase 8) : peintures, traînées, cœurs lumineux.
// Fabriqués chez le mécano (mecano.js), portés depuis l'onglet Sonde du menu Tab (tabMenu.js),
// visibles partout : la sonde du jeu (player.js) et celle du mode de tir (orb.js).
// Dessins et réglages repris tels quels de la board du mécano (étape 7, validée le 28/10).
// État (possédés, portés) : inventory.js. Noms : LOOKS (dialogues/common.js).
import * as THREE from 'three';
import { getLook } from './inventory.js';
import { makeTraitPass } from './avatar/trait.js';

export const LOOK_KINDS = ['paint', 'trail', 'core'];
export const LOOKS = {
  paint: [
    { id: 'ivoire',  col: 0xFFF5E4 },
    { id: 'pois',    col: 0xFFF5E4, rec: { bacterie: 6, macrospore: 6 }, data: 3000 },
    { id: 'rayures', col: 0xFFF5E4, rec: { bacterie: 8, pixel: 6 }, data: 5000 },
    { id: 'sunset',  col: 0xFF6FA8, rec: { macrospore: 8, bacterieComplexe: 4, carbone: 6 }, data: 6000 },
    { id: 'nuit',    col: 0x4A5290, rec: { bacterieComplexe: 4, neutrinos: 6 }, data: 5000 },
    { id: 'or',      col: 0xF2C14E, shine: 80, rec: { megabacterie: 2, ferraille: 12 }, data: 8000 },
    { id: 'nacre',   col: 0xF3E6F2, shine: 100, rec: { nacre: 10, bacterie: 6 }, data: 8000 },
    { id: 'pixel',   col: 0xC27BFF, rec: { pixel: 16, megabacterie: 2 }, data: 10000 },
    { id: 'lave',    col: 0x2A1A14, rec: { carbone: 10, ferraille: 8, megabacterie: 2 }, data: 12000 },
    { id: 'galaxie', col: 0x141A3A, rec: { neutrinos: 12, matiereNoire: 3, megabacterie: 2 }, data: 15000 },
    { id: 'irise',   col: 0xFFFFFF, rec: { antimatiere: 2, megabacterie: 4, nacre: 6 }, data: 25000 },
  ],
  trail: [
    { id: 'aucune' },
    { id: 'petales',    rec: { macrospore: 8, bacterie: 4 }, data: 2500 },
    { id: 'bulles',     rec: { bacterie: 6, nacre: 4 }, data: 3000 },
    { id: 'etincelles', rec: { carbone: 8, macrospore: 4 }, data: 3000 },
    { id: 'pixels',     rec: { pixel: 10, circuit: 4 }, data: 6000 },
    { id: 'spores',     rec: { megabacterie: 2, bacterieComplexe: 4 }, data: 6000 },
    { id: 'mignons' }, // sans recette : donnée à la libération des créatures (space.js)
  ],
  core: [
    { id: 'blanc',     col: 0xFFF8EE },
    { id: 'turquoise', col: 0x5FF2E0, rec: { neutrinos: 4 }, data: 1500 },
    { id: 'rose',      col: 0xFF7FB0, rec: { neutrinos: 4, macrospore: 4 }, data: 1500 },
    { id: 'ambre',     col: 0xFFB347, rec: { neutrinos: 4, carbone: 4 }, data: 2000 },
    { id: 'violet',    col: 0x7A3FE0, spiral: true, rec: { matiereNoire: 2, megabacterie: 1 }, data: 4000 },
  ],
};
export const lookOf = (kind, id) => LOOKS[kind].find(x => x.id === id) ?? LOOKS[kind][0];
export const wornLooks = () => ({ paint: getLook('paint'), trail: getLook('trail'), core: getLook('core') });

// ── PEINTURES ─────────────────────────────────────────────────────────────────
function canvasTex(draw, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Teintes « folles » (retour du 28/10 : plus qu'une simple couleur) : des motifs peints sur la coque.
// Dessinées à la première utilisation, gardées ensuite (partagées par toutes les sondes).
const DRAW = {
  pois: (x, s) => {
    x.fillStyle = '#FFF5E4'; x.fillRect(0, 0, s, s);
    const cs = ['#FF6FA8', '#5FF2E0', '#F2C14E', '#B489FF'];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = cs[(i + j) % 4]; x.beginPath(); x.arc((i + (j % 2) * 0.5) * s / 4 + s / 8, j * s / 4 + s / 8, s / 14, 0, Math.PI * 2); x.fill(); }
  },
  rayures: (x, s) => {
    x.fillStyle = '#FFF5E4'; x.fillRect(0, 0, s, s); x.fillStyle = '#FF6FA8';
    for (let i = -s; i < s * 2; i += s / 4) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + s / 8, 0); x.lineTo(i + s / 8 + s, s); x.lineTo(i + s, s); x.fill(); }
  },
  sunset: (x, s) => {
    const g = x.createLinearGradient(0, 0, 0, s); g.addColorStop(0, '#6B4FD8'); g.addColorStop(0.5, '#FF6FA8'); g.addColorStop(1, '#FFB347');
    x.fillStyle = g; x.fillRect(0, 0, s, s);
  },
  galaxie: [(x, s) => {
    x.fillStyle = '#141A3A'; x.fillRect(0, 0, s, s);
    [['#B489FF', 0.3, 0.4], ['#5FF2E0', 0.7, 0.7], ['#FF6FA8', 0.6, 0.25]].forEach(([c, u, w]) => {
      const g = x.createRadialGradient(u * s, w * s, 0, u * s, w * s, s * 0.3); g.addColorStop(0, c + '88'); g.addColorStop(1, c + '00');
      x.fillStyle = g; x.fillRect(0, 0, s, s);
    });
    x.fillStyle = '#fff';
    for (let i = 0; i < 70; i++) { x.globalAlpha = 0.3 + Math.random() * 0.7; x.fillRect(Math.random() * s, Math.random() * s, 1.6, 1.6); }
    x.globalAlpha = 1;
  }, 256],
  lave: [(x, s) => {
    x.fillStyle = '#2A1A14'; x.fillRect(0, 0, s, s); x.strokeStyle = '#FF7A2A'; x.lineWidth = 3; x.lineJoin = 'round';
    for (let k = 0; k < 9; k++) {
      let px = Math.random() * s, py = Math.random() * s; x.beginPath(); x.moveTo(px, py);
      for (let i = 0; i < 5; i++) { px += (Math.random() - 0.5) * s * 0.35; py += (Math.random() - 0.5) * s * 0.35; x.lineTo(px, py); }
      x.stroke();
    }
  }, 256],
  irise: (x, s) => {
    const g = x.createLinearGradient(0, 0, s, s);
    ['#FFB3D9', '#B3E5FF', '#C9FFB3', '#FFF1B3', '#E0B3FF', '#FFB3D9'].forEach((c, k, a) => g.addColorStop(k / (a.length - 1), c));
    x.fillStyle = g; x.fillRect(0, 0, s, s);
  },
};
const SCROLL = new Set(['galaxie', 'irise']);
const _tex = {};
export function paintTex(id) {
  if (!DRAW[id]) return null;
  if (!_tex[id]) {
    const [draw, size] = [].concat(DRAW[id]);
    _tex[id] = canvasTex(draw, size);
    if (SCROLL.has(id)) _tex[id].wrapS = THREE.RepeatWrapping;
  }
  return _tex[id];
}

// ── CŒURS ─────────────────────────────────────────────────────────────────────
// Le Violet spirale : la spirale à trois bras du leitmotiv, tournée vers la caméra (sprite),
// enfant du cœur. Tournée par l'hôte (material.rotation).
let _spiralTex = null;
export function makeCoreSpiral(size) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: coreSpiralTex(), depthWrite: false, opacity: 0.8 }));
  sp.scale.setScalar(size); sp.renderOrder = 2; sp.visible = false;
  return sp;
}
// Aussi peinte à plat sur le sac de la sonde (avatar/).
export function coreSpiralTex() {
  return _spiralTex ??= canvasTex((x, s) => {
    x.translate(s / 2, s / 2); x.strokeStyle = '#F6EEFF'; x.lineWidth = s / 11; x.lineCap = 'round';
    for (let a = 0; a < 3; a++) {
      x.save(); x.rotate(a * Math.PI * 2 / 3); x.beginPath();
      for (let i = 0; i <= 40; i++) {
        const t = i / 40, ang = t * Math.PI * 1.15, r = s * (0.06 + t * 0.36);
        i ? x.lineTo(Math.cos(ang) * r, Math.sin(ang) * r) : x.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
      }
      x.stroke(); x.restore();
    }
  });
}

// outer / inner : MeshPhongMaterial de la coque et du cœur (player.js, aperçu du menu Tab).
// spiral : le sprite de makeCoreSpiral, montré pour le cœur qui en porte une.
export function applyLook(outer, inner, look, spiral) {
  const P = lookOf('paint', look.paint), C = lookOf('core', look.core), tex = paintTex(P.id);
  outer.map = tex;
  outer.color.setHex(tex ? 0xFFFFFF : P.col);
  outer.emissiveMap = P.id === 'lave' ? tex : null;
  if (P.id === 'lave') outer.emissive.setHex(0xFF7A2A);
  else if (tex) outer.emissive.setHex(P.id === 'irise' ? 0x664477 : 0x222222);
  else outer.emissive.setHex(P.col).multiplyScalar(0.8);
  outer.emissiveIntensity = 0.55;
  outer.opacity = tex ? 0.95 : 0.82;
  outer.shininess = P.shine ?? 30; outer.specular.setHex(P.shine ? 0xFFFFFF : 0x111111);
  outer.needsUpdate = true;
  inner.color.setHex(C.col); inner.emissive.setHex(C.col);
  if (spiral) spiral.visible = !!C.spiral;
}
// Galaxie et Irisée défilent, la Lave pulse. base : intensité d'émission de repos (la sonde
// éteinte de la cinématique d'arrivée la baisse).
export function animLook(outer, paint, t, base = 0.55) {
  if (SCROLL.has(paint)) _tex[paint].offset.x = t * 0.03;
  if (paint === 'lave') outer.emissiveIntensity = base * (0.6 + Math.sin(t * 3) * 0.35) / 0.55;
}

// ── TRAÎNÉES ──────────────────────────────────────────────────────────────────
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const off = (rx, ry0, ry1) => new THREE.Vector3(rnd(-rx, rx), rnd(ry0, ry1), rnd(-rx, rx));
// o : centre de la sonde (rayon 0,55). Particules en coordonnées du monde, qui restent derrière elle.
const TRAIL_FX = {
  bulles:     { rate: 14, make: o => ({ p: o.clone().add(off(0.3, -0.2, 0.3)), v: new THREE.Vector3(rnd(-0.1, 0.1), rnd(0.4, 0.8), rnd(-0.1, 0.1)), life: 1.6, size: rnd(0.05, 0.11), col: pick([0xBFE9FF, 0xE6F7FF]) }) },
  etincelles: { rate: 40, make: o => ({ p: o.clone().add(new THREE.Vector3(0, -0.4, 0)), v: new THREE.Vector3(rnd(-1, 1), rnd(0.5, 1.6), rnd(-1, 1)), g: -4, life: 0.7, size: rnd(0.03, 0.05), col: pick([0xFFC24A, 0xFF7A2A, 0xFFF0B0]), shrink: true }) },
  petales:    { rate: 10, make: o => ({ p: o.clone().add(off(0.4, 0, 0.4)), v: new THREE.Vector3(rnd(-0.2, 0.2), rnd(-0.3, -0.1), rnd(-0.2, 0.2)), life: 2, size: rnd(0.07, 0.1), flat: true, spin: 2, col: pick([0xFF9AC0, 0xFFC4DA, 0xFFFFFF]) }) },
  pixels:     { rate: 18, make: o => ({ p: o.clone().add(off(0.35, -0.3, 0.3)), v: new THREE.Vector3(0, rnd(0, 0.2), 0), life: 1, size: rnd(0.07, 0.11), box: true, shrink: true, col: pick([0xC27BFF, 0x7FE3E0, 0xFF6FA8]) }) },
  // Les créatures libérées : petits corps pâles qui flottent et montent en ondulant, une joue rose de temps en temps.
  mignons:    { rate: 7, make: o => ({ p: o.clone().add(off(0.35, -0.1, 0.4)), v: new THREE.Vector3(rnd(-0.25, 0.25), rnd(0.25, 0.5), rnd(-0.25, 0.25)), life: 2, size: rnd(0.08, 0.13), col: pick([0xF0EEFF, 0xEEF4FF, 0xFFEEF5, 0xEEFFF8, 0xFFF5EE, 0xFF99AA]) }) },
  spores:     { rate: 10, make: o => ({ p: o.clone().add(off(0.4, -0.2, 0.4)), v: new THREE.Vector3(rnd(-0.1, 0.1), rnd(0.1, 0.3), rnd(-0.1, 0.1)), life: 2.2, size: rnd(0.04, 0.07), shrink: true, col: pick([0x6FE0B0, 0xFF88BB, 0xAA77FF, 0xFFDD00]) }) },
};
const TRAIL_N = 160, IDLE_RATE = 2.5;
// Deux InstancedMesh (boules, cubes) ajoutés à parent. update(dt, t, centre, id, emit, k, rateK, idle) :
// k = taille de la sonde (mini, géante) et grossissement des particules ; rateK = débit en plus
// (en course, une traînée au débit de la board s'égrenait en pointillés) ; idle = sonde à l'arrêt :
// quelques éléments seulement, qui s'envolent du haut de la coque (sans gravité, même les pétales et
// les étincelles : nées dessous, elles montaient cachées dans la coque).
export function makeTrail(parent) {
  const dummy = new THREE.Object3D(), col = new THREE.Color(), parts = [];
  const sph = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial(), TRAIL_N);
  const box = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), TRAIL_N);
  for (const im of [sph, box]) {
    // Couleurs posées d'avance : créées après le premier rendu, le shader ne les lirait pas.
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(TRAIL_N * 3), 3);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.frustumCulled = false;
    parent.add(im);
  }
  const at = new THREE.Vector3();
  let acc = 0;
  return {
    update(dt, t, center, id, emit, k = 1, rateK = 1, idle = false) {
      const fx = TRAIL_FX[id];
      if (fx && emit && dt > 0) {
        acc += dt * (idle ? IDLE_RATE : fx.rate * rateK);
        while (acc > 1) {
          acc -= 1;
          const p = fx.make(at.set(0, 0, 0));
          p.p.multiplyScalar(k).add(center); p.v.multiplyScalar(k); p.size *= k; p.max = p.life;
          if (p.g) p.g *= k;
          if (idle) { p.p.copy(center).add(off(0.3, 0.35, 0.55).multiplyScalar(k)); p.v.set(rnd(-0.15, 0.15), rnd(0.5, 0.9), rnd(-0.15, 0.15)).multiplyScalar(k); p.g = 0; p.max = p.life *= 1.6; }
          parts.push(p);
        }
      } else acc = 0;
      let ns = 0, nb = 0;
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        if ((p.life -= dt) <= 0 || !fx) { parts.splice(i, 1); continue; }
        p.v.y += (p.g ?? 0) * dt; p.p.addScaledVector(p.v, dt);
        const s = p.size * (p.shrink ? p.life / p.max : 1), im = p.box ? box : sph, idx = p.box ? nb++ : ns++;
        if (idx >= TRAIL_N) continue;
        dummy.position.copy(p.p); dummy.rotation.set(t * (p.spin ?? 0), t * (p.spin ?? 0) * 0.7, 0);
        dummy.scale.set(s, p.flat ? s * 0.3 : s, p.flat ? s * 0.7 : s); dummy.updateMatrix();
        im.setMatrixAt(idx, dummy.matrix); im.setColorAt(idx, col.setHex(p.col));
      }
      sph.count = Math.min(ns, TRAIL_N); box.count = Math.min(nb, TRAIL_N);
      for (const im of [sph, box]) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; }
    },
    dispose() {
      for (const im of [sph, box]) { parent.remove(im); im.geometry.dispose(); im.material.dispose(); im.dispose(); }
    },
  };
}

// ── ESSAYAGE (onglet Sonde du menu Tab) ───────────────────────────────────────
// La sonde court en rond pour montrer sa traînée ; getLookFn() est relu à chaque image.
// Son propre contexte WebGL, libéré par dispose() (le menu le crée à l'ouverture).
// avatar : { active(), make() } — la sonde de l'atelier (avatar/) quand ce n'est pas la Sonde v1, construite
// à la première image où elle l'est ; le menu la fournit pour éviter un import croisé.
export function startLookPreview(canvas, getLookFn, avatar = null) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(1); renderer.setSize(canvas.width, canvas.height, false); renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xFFFFFF, 0x8A93A6, 1.6));
  const sun = new THREE.DirectionalLight(0xFFFFFF, 1.9); sun.position.set(3, 6, 4); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);
  camera.position.set(0, 2.7, 4.1); camera.lookAt(0, 0.8, 0);
  const outer = new THREE.MeshPhongMaterial({ color: 0xFFF5E4, emissive: 0xFFEED0, emissiveIntensity: 0.55, transparent: true, opacity: 0.82 });
  outer.depthWrite = false;
  const inner = new THREE.MeshPhongMaterial({ color: 0xFFFFFF, emissive: 0xFFF8EE, emissiveIntensity: 1.1, transparent: true, opacity: 0.6, depthWrite: false });
  const body = new THREE.Group(), core = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 16), inner), spiral = makeCoreSpiral(0.5);
  core.renderOrder = 1; core.add(spiral);
  body.add(new THREE.Mesh(new THREE.SphereGeometry(0.55, 32, 24), outer), core);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25 }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(body, shadow);
  const trail = makeTrail(scene);
  let key = '', raf = 0, last = performance.now(), sc = null, scCore = null, dist = 0, tracer = null;
  const frame = now => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000, look = getLookFn();
    last = now;
    const scaphOn = !!avatar?.active();
    // Le cœur essayé change la couleur de la sonde (un cœur rare remplace celle de l'atelier) : on la refait.
    if (scaphOn && (!sc || scCore !== look.core)) { sc?.dispose(); sc = avatar.make(scene, renderer, camera, look.core); scCore = look.core; scene.add(sc.group); key = ''; }
    const k = look.paint + '|' + look.core;
    if (k !== key) { key = k; applyLook(outer, inner, look, spiral); sc?.applyLook(look); }
    animLook(outer, look.paint, t);
    spiral.material.rotation = -t * 2.5;
    const a = t * 1.1;
    body.position.set(Math.cos(a) * 0.75, 0.9 + Math.abs(Math.sin(t * 4)) * 0.06, Math.sin(a) * 0.75);
    body.visible = !scaphOn;
    if (sc) {
      sc.group.visible = scaphOn;
      if (sc.world) sc.world.visible = scaphOn;
      dist += 0.75 * 1.1 * dt;
      sc.group.position.set(body.position.x, 0, body.position.z);
      sc.group.rotation.y = -a;
      animLook(sc.suit, look.paint, t, 0.5);
      sc.update({ dt, t, beat: 0, speed: 0.83, sprintT: 0, onGround: true, vy: 0, jumped: 0, landed: 0,
        gliding: false, flying: false, turn: -1.1, accF: 0, dist, still: 0 });
    }
    shadow.position.set(body.position.x, 0.005, body.position.z);
    trail.update(dt, t, body.position, look.trail, true);
    renderer.render(scene, camera);
    if (sc?.trait && scaphOn) (tracer ??= makeTraitPass()).render(renderer, scene, camera, sc.trimHex, .1, t);
  };
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    sc?.dispose(); tracer?.dispose();
    trail.dispose();
    spiral.material.dispose();
    scene.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
