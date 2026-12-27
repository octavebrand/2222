// Le plateau télé (PLATEAU.md) : un satellite de la planète, ouvert dès la forêt. Le studio où l'ancien peuple
// tournait ses émissions ; ses programmes sont les missions du mode de tir. On en lance un en parlant au
// présentateur, devant la table de la Prime Arena : il ouvre le lobby des émissions (celui de la radio, lobby.js,
// avec ses textes et son portrait), annonce le programme, puis la cartouche, la soucoupe ou le voyage dans le
// temps emmène la sonde sur son décor. Le bilan ramène ici, lobby rouvert.
//
// Planche validée le 24/12 (https://claude.ai/artifact/Ehg9LVFxHduKvEMiTQhmgJ) : un hangar sombre, un faux décor
// d'île en carton (beau de face, des tasseaux et du scotch derrière), la Prime Arena sur son estrade, la régie
// vitrée, des droïdes au travail, la machine à capsules près de l'entrée. On arrive par la vue d'ensemble au-dessus
// du grill, la caméra plonge et se pose derrière la sonde. Le plateau passe tout seul de l'antenne à la répétition
// et change d'ambiance à chaque retour à l'antenne. Aucune PointLight : faisceaux et flaques de lumière sont des
// aplats additifs. Exclu du cycle jour/nuit (main.js).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, renderer, camera, terrainMesh_ } from '../world.js';
import { sun, ambLight, hemiLight, sunDisc, sunHalo, clouds, skyMat, starsMat } from '../sky.js';
import { npcs } from '../npc.js';
import { addBoxCollider, addCircleCollider } from '../collision.js';
import { getPlayer, snapCamera, snapCameraRestPose, setCameraDirector, setPlayerFrozen } from '../player.js';
import { isLevelLoading } from '../levelManager.js';
import { setPendingMission, isMissionOpen } from '../minigames/islandShooter/index.js';
import { MISSIONS, PLATEAU_IDS } from '../minigames/islandShooter/missions.js';
import { openRadioLobby, closeRadioLobby } from '../minigames/islandShooter/lobby.js';
import { playAbduction } from '../minigames/islandShooter/abduction.js';
import { playTimeTravel } from '../minigames/islandShooter/timeTravel.js';
import { playCartridge } from '../minigames/islandShooter/cartridge.js';
import { makeCapsuleMachine, disposeCapsuleMachine } from '../minigames/islandShooter/capsules.js';
import { makeMecano } from '../mecano.js';
import { hasMetMecano } from '../inventory.js';
import { makeWorldHint } from '../worldHint.js';
import { playNoise } from '../audio/sfx.js';
import { isLite } from '../quality.js';
import { LV } from '../levelIds.js';
import { PLATEAU as T, ISLAND_SHOOTER as IS } from '../dialogues.js';
import { queueTour } from '../cinematics/tour.js';

// Les enseignes sont dessinées dans des canevas : la police doit être là avant l'arrivée.
document.fonts?.load('40px Bungee').catch(() => {});

const HX = 32, HZ = 24;                     // hangar de 64 × 48
export const spawnPoint  = { x: 0, z: 7 };  // au milieu du studio, face aux deux décors
export const spawnFacing = 0;
export const bound       = HX - 1;          // carré ; les murs du fond et de devant sont des colliders
export const atmosphere  = { fogColor: 0x07060B, fogNear: 50, fogFar: 130 };
export function swapTrees() {}

// ── Relief : l'estrade et ses marches, le sable du décor, les gradins ─────────
const PT = new THREE.Vector3(13, 0, -7), SH = 1.2;
export function heightFn(x, z) {
  const lx = x - PT.x, lz = z - PT.z;
  if (Math.abs(lx) < 7 && Math.abs(lz) < 4.5) return SH;
  if (Math.abs(lx) < 2.5 && lz >= 4.5 && lz < 5.1) return 0.8;
  if (Math.abs(lx) < 2.5 && lz >= 5.1 && lz < 5.7) return 0.4;
  if (((x + 13) / 9) ** 2 + ((z + 6) / 5.85) ** 2 < 1) return 0.35;
  if (Math.abs(x) < 12 && z >= 12.4 && z < 17.9) return (Math.floor((z - 12.4) / 1.1) + 1) * 0.45;
  return 0;
}

// ── Outils (les mêmes que capsuleMachine.js) ──────────────────────────────────
const L = c => new THREE.MeshLambertMaterial({ color: c });
const B = c => new THREE.MeshBasicMaterial({ color: c });
function M(geo, mat, x = 0, y = 0, z = 0, r = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(r.x ?? 0, r.y ?? 0, r.z ?? 0);
  return m;
}
function tex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const FONT = s => `${s}px Bungee, "Arial Black", sans-serif`;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const _o = new THREE.Object3D();
function setM(im, i, p, s, q) { _o.position.copy(p); _o.scale.copy(s); if (q) _o.quaternion.copy(q); else _o.quaternion.identity(); _o.updateMatrix(); im.setMatrixAt(i, _o.matrix); }
// Colliders ronds (pour la sonde seule, collision.js) : rattachés au décor, retirés avec lui.
const circ = (x, z, r, maxY = Infinity) => addCircleCollider(x, z, r, maxY, _root);
// Une poutre d'un point à un autre (boîte unité étirée) : étais, contreventements.
const beamQ = (a, b) => new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize());
// Tirages du décor : graine fixe, le plateau est le même à chaque visite.
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rnd = mulberry(2222);

// Faisceau de projecteur : cône ouvert, sommet à l'origine, plus clair près de la source.
const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
function beamMat(col) {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(col) }, uI: { value: 1 } }, vertexShader: VS,
    fragmentShader: `uniform vec3 uCol; uniform float uI; varying vec2 vUv;
      void main(){ float a = uI * pow(vUv.y, 1.7) * .3; gl_FragColor = vec4(uCol, a);
      #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
}
function poolMat(col) {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(col) }, uI: { value: 1 } }, vertexShader: VS,
    fragmentShader: `uniform vec3 uCol; uniform float uI; varying vec2 vUv;
      void main(){ float d = length(vUv - .5) * 2.; float a = uI * (1. - smoothstep(.2, 1., d)) * .55; gl_FragColor = vec4(uCol, a);
      #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}
const BEAM_GEO = len => new THREE.ConeGeometry(len * 0.18, len, 24, 1, true).translate(0, -len / 2, 0);
const POOL_GEO = () => new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);

function roundedRectShape(w, d, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -d / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// ── État du niveau ────────────────────────────────────────────────────────────
let _root = null, _anims = [], _airHooks = [];
let _air = 1, _airTarget = 1, _nextFlip = 9, _t = 0;
let _host = null, _hint = null, _mecano = null, _origTerrainMat = null;
let _intro = null, _fromProgram = false, _arrived = false, _launch = null;
const CREAM = 0xF4F1EA, DARK = 0x2B2F3A;

function _setAir(on) {
  if ((_airTarget > 0.5) === on) return;
  _airTarget = on ? 1 : 0;
  if (!on) return;
  _airHooks.forEach(h => h());
  // Le public enregistré : quelques claquements en guise d'applaudissements.
  for (let k = 0; k < 16; k++) playNoise(2500 + Math.random() * 2000, { dur: 0.03, vol: 0.025, q: 1.5, delay: Math.random() * 1.1 });
}

// ── Droïdes ───────────────────────────────────────────────────────────────────
// Même gabarit que le public de l'arène (corps 0,7 × 0,9, tête 0,5), arrondis, avec jambes et bras.
// Aussi le rabatteur de la forêt (levels/forest.js).
export function buildDroid(paint, visorCol) {
  const g = new THREE.Group(), P = L(paint), D = L(DARK);
  const legs = new THREE.Group(); g.add(legs);
  for (const s of [-1, 1]) {
    legs.add(M(new THREE.CapsuleGeometry(0.1, 0.18, 4, 10), D, s * 0.17, 0.22, 0));
    legs.add(M(new RoundedBoxGeometry(0.22, 0.1, 0.32, 2, 0.04), D, s * 0.17, 0.05, 0.04));
  }
  g.add(M(new RoundedBoxGeometry(0.7, 0.9, 0.45, 3, 0.14), P, 0, 0.8, 0));
  g.add(M(new RoundedBoxGeometry(0.4, 0.3, 0.05, 2, 0.02), L(CREAM), 0, 0.78, 0.23));
  const head = new THREE.Group(); head.position.set(0, 1.5, 0); g.add(head);
  head.add(M(new RoundedBoxGeometry(0.5, 0.42, 0.44, 3, 0.12), P));
  head.add(M(new RoundedBoxGeometry(0.38, 0.1, 0.06, 1, 0.02), B(visorCol), 0, 0.02, 0.22));
  head.add(M(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 6), D, 0.12, 0.31, 0));
  head.add(M(new THREE.SphereGeometry(0.045, 10, 8), B(visorCol), 0.12, 0.44, 0));
  const arm = s => {
    const a = new THREE.Group(); a.position.set(s * 0.42, 1.12, 0);
    a.add(M(new THREE.CapsuleGeometry(0.085, 0.34, 4, 10), P, 0, -0.24, 0));
    a.add(M(new THREE.SphereGeometry(0.1, 12, 10), D, 0, -0.48, 0));
    g.add(a); return a;
  };
  return { g, head, legs, armL: arm(1), armR: arm(-1) };
}

// Le présentateur : un showman à tête de téléviseur. L'écran fait son visage (sourire, clin d'œil, parole).
function faceTex(mode) {
  return tex(256, 192, (x, w, h) => {
    const gr = x.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.7); gr.addColorStop(0, '#1F6F7A'); gr.addColorStop(1, '#0A1E2A');
    x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(255,128,170,.35)'; for (const cx of [62, 194]) { x.beginPath(); x.ellipse(cx, 116, 20, 11, 0, 0, Math.PI * 2); x.fill(); }
    x.strokeStyle = x.fillStyle = '#BFFCFF'; x.lineWidth = 12; x.lineCap = 'round'; x.shadowColor = '#5FF2E0'; x.shadowBlur = 14;
    const eye = (cx, closed) => { x.beginPath(); if (closed) { x.moveTo(cx - 20, 74); x.lineTo(cx + 20, 74); } else x.arc(cx, 82, 20, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); };
    eye(88, false); eye(168, mode === 'wink');
    if (mode === 'talkA') { x.beginPath(); x.ellipse(128, 134, 32, 26, 0, 0, Math.PI * 2); x.fill(); }
    else if (mode === 'talkB') { x.beginPath(); x.ellipse(128, 130, 40, 12, 0, 0, Math.PI * 2); x.fill(); }
    else { x.beginPath(); x.moveTo(80, 118); x.quadraticCurveTo(128, 180, 176, 118); x.closePath(); x.fill(); }
    x.shadowBlur = 0; x.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < h; y += 4) x.fillRect(0, y, w, 2);
  });
}
const chrome = () => new THREE.MeshPhongMaterial({ color: 0xD8DDE6, shininess: 150, specular: 0xFFFFFF });
const gold   = () => new THREE.MeshPhongMaterial({ color: 0xFFC53D, shininess: 90, specular: 0xFFF2C0 });
function buildHost() {
  const g = new THREE.Group(), NAVY = L(0x1E2147), WHITE = L(0xFFFFFF), GOLD = gold();
  const shoe = new THREE.MeshPhongMaterial({ color: 0x111116, shininess: 120, specular: 0xAAAAAA });
  for (const s of [-1, 1]) {
    g.add(M(new RoundedBoxGeometry(0.24, 0.12, 0.42, 2, 0.05), shoe, s * 0.15, 0.06, 0.05));
    g.add(M(new THREE.CapsuleGeometry(0.1, 0.42, 4, 10), NAVY, s * 0.15, 0.4, 0));
  }
  g.add(M(new RoundedBoxGeometry(0.66, 0.85, 0.42, 3, 0.16), NAVY, 0, 1.04, 0));
  g.add(M(new RoundedBoxGeometry(0.26, 0.62, 0.04, 2, 0.02), WHITE, 0, 1.12, 0.2));
  for (const s of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.06, 0.5, 0.03), GOLD, s * 0.16, 1.18, 0.215, { z: s * 0.28 }));
  for (const y of [0.98, 1.1]) g.add(M(new THREE.SphereGeometry(0.03, 8, 6), L(0x111116), 0, y, 0.225));
  for (const s of [-1, 1]) g.add(M(new THREE.ConeGeometry(0.08, 0.15, 8), GOLD, s * 0.075, 1.36, 0.23, { z: s * Math.PI / 2 }));
  g.add(M(new THREE.SphereGeometry(0.04, 8, 6), GOLD, 0, 1.36, 0.24));
  g.add(M(new THREE.ConeGeometry(0.06, 0.1, 3), L(0xFF4F8B), -0.21, 1.3, 0.22));
  g.add(M(new THREE.CylinderGeometry(0.09, 0.11, 0.12, 12), L(DARK), 0, 1.52, 0));
  const head = new THREE.Group(); head.position.set(0, 1.86, 0); g.add(head);
  head.add(M(new RoundedBoxGeometry(0.74, 0.56, 0.5, 3, 0.12), L(0xF1E6CC)));
  head.add(M(new RoundedBoxGeometry(0.56, 0.44, 0.04, 2, 0.06), L(DARK), -0.05, 0, 0.245));
  const faces = { smile: faceTex('smile'), wink: faceTex('wink'), talkA: faceTex('talkA'), talkB: faceTex('talkB') };
  const screenMat = new THREE.MeshBasicMaterial({ map: faces.smile });
  head.add(M(new THREE.PlaneGeometry(0.5, 0.38), screenMat, -0.05, 0, 0.27));
  for (const y of [0.1, -0.08]) head.add(M(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 12), GOLD, 0.3, y, 0.255, { x: Math.PI / 2 }));
  for (const s of [-1, 1]) {
    head.add(M(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6), L(0x8A90A0), s * 0.13, 0.48, 0, { z: -s * 0.45 }));
    head.add(M(new THREE.SphereGeometry(0.05, 10, 8), B(0xFF4F8B), s * 0.24, 0.7, 0));
  }
  const hair = new THREE.MeshPhongMaterial({ color: 0x15131C, shininess: 140, specular: 0x8888AA });
  const pomp = M(new THREE.SphereGeometry(0.22, 18, 12), hair, 0, 0.3, 0.08); pomp.scale.set(1.3, 0.55, 1.15); head.add(pomp);
  head.add(M(new THREE.TorusGeometry(0.08, 0.035, 8, 16, Math.PI * 1.4), hair, 0, 0.36, 0.3, { y: Math.PI / 2 }));
  const arm = s => {
    const a = new THREE.Group(); a.position.set(s * 0.4, 1.36, 0);
    a.add(M(new THREE.CapsuleGeometry(0.08, 0.34, 4, 10), NAVY, 0, -0.22, 0));
    a.add(M(new THREE.TorusGeometry(0.08, 0.03, 8, 16), WHITE, 0, -0.42, 0, { x: Math.PI / 2 }));
    a.add(M(new THREE.SphereGeometry(0.13, 14, 10), WHITE, 0, -0.52, 0));
    g.add(a); return a;
  };
  const armL = arm(1), armR = arm(-1);
  armL.rotation.z = -0.3;
  const mic = new THREE.Group(); mic.position.set(0, -0.56, 0.05); armR.add(mic);
  const CH = chrome();
  mic.add(M(new THREE.CylinderGeometry(0.03, 0.022, 0.26, 10), CH, 0, -0.1, 0));
  mic.add(M(new THREE.CapsuleGeometry(0.075, 0.08, 6, 12), CH, 0, -0.3, 0));
  mic.add(M(new THREE.TorusGeometry(0.078, 0.012, 6, 18), GOLD, 0, -0.3, 0, { x: Math.PI / 2 }));
  // live : 0 répétition (il sourit), 1 antenne (il parle, se dandine, salue).
  const pose = (t, live) => {
    screenMat.map = live ? (Math.sin(t * 0.9) > 0.88 ? faces.wink : Math.floor(t * 7) % 2 ? faces.talkA : faces.talkB)
                         : (Math.sin(t * 0.5) > 0.9 ? faces.wink : faces.smile);
    armR.rotation.x = -1.9 + Math.sin(t * 2.6) * 0.12 * (live ? 1.5 : 0.5);
    armL.rotation.x = live ? -2.6 + Math.sin(t * 3) * 0.4 : -0.3;
    head.rotation.y = Math.sin(t * 0.7) * 0.35; head.rotation.z = live ? Math.sin(t * 4.2) * 0.06 : 0;
  };
  return { g, head, armR, pose };
}

// Le cadreur : tête ronde à l'œil d'objectif, casquette à l'envers, casque audio, gilet à poches.
function buildCameraman() {
  const g = new THREE.Group(), TEAL = L(0x2FA8A0), KHAKI = L(0xC2A46E), POCKET = L(0xA88A55), D = L(DARK), OR = L(0xFF8A3D);
  for (const s of [-1, 1]) {
    g.add(M(new RoundedBoxGeometry(0.26, 0.14, 0.38, 2, 0.06), L(0xFFFFFF), s * 0.17, 0.07, 0.04));
    g.add(M(new THREE.BoxGeometry(0.27, 0.04, 0.2), OR, s * 0.17, 0.1, 0));
    g.add(M(new THREE.CapsuleGeometry(0.11, 0.2, 4, 10), L(0x5A5F6E), s * 0.17, 0.3, 0));
  }
  g.add(M(new RoundedBoxGeometry(0.72, 0.8, 0.48, 3, 0.18), TEAL, 0, 0.82, 0));
  for (const s of [-1, 1]) {
    g.add(M(new RoundedBoxGeometry(0.26, 0.62, 0.06, 2, 0.03), KHAKI, s * 0.19, 0.86, 0.23));
    for (const y of [0.72, 0.98]) g.add(M(new RoundedBoxGeometry(0.16, 0.13, 0.05, 1, 0.02), POCKET, s * 0.19, y, 0.27));
  }
  g.add(M(new RoundedBoxGeometry(0.62, 0.5, 0.06, 2, 0.03), KHAKI, 0, 0.92, -0.24));
  g.add(M(new THREE.BoxGeometry(0.74, 0.08, 0.5), D, 0, 0.5, 0));
  g.add(M(new THREE.TorusGeometry(0.09, 0.045, 8, 16), L(0x9AA0AA), 0.39, 0.5, 0.1, { y: Math.PI / 2 }));
  const head = new THREE.Group(); head.position.set(0, 1.5, 0); g.add(head);
  head.add(M(new THREE.SphereGeometry(0.32, 22, 16), TEAL));
  head.add(M(new THREE.CylinderGeometry(0.16, 0.18, 0.14, 20), D, 0, 0.02, 0.28, { x: Math.PI / 2 }));
  head.add(M(new THREE.CircleGeometry(0.13, 20), new THREE.MeshPhongMaterial({ color: 0x14204A, shininess: 150, specular: 0xFFFFFF }), 0, 0.02, 0.352));
  const iris = M(new THREE.RingGeometry(0.05, 0.085, 20), B(0xFF8A3D), 0, 0.02, 0.355); head.add(iris);
  head.add(M(new THREE.SphereGeometry(0.025, 8, 6), B(0xFFFFFF), 0.045, 0.065, 0.36));
  const rec = M(new THREE.SphereGeometry(0.03, 8, 6), B(0xFF3B3B), 0.16, 0.2, 0.25); head.add(rec);
  head.add(M(new THREE.SphereGeometry(0.335, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), OR, 0, 0.04, 0));
  head.add(M(new RoundedBoxGeometry(0.3, 0.03, 0.2, 1, 0.01), OR, 0, 0.1, -0.38));
  head.add(M(new THREE.SphereGeometry(0.04, 8, 6), OR, 0, 0.38, 0));
  head.add(M(new THREE.TorusGeometry(0.355, 0.028, 8, 24, Math.PI), D, 0, 0.02, 0));
  for (const s of [-1, 1]) {
    head.add(M(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 16), D, s * 0.35, 0.02, 0, { z: Math.PI / 2 }));
    head.add(M(new THREE.CircleGeometry(0.07, 14), B(0xFF8A3D), s * 0.395, 0.02, 0, { y: s * Math.PI / 2 }));
  }
  head.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.37, 0, 0), V(0.32, -0.16, 0.18), V(0.12, -0.2, 0.3)]), 12, 0.012, 5), D));
  head.add(M(new THREE.SphereGeometry(0.03, 8, 6), D, 0.12, -0.2, 0.3));
  const arm = s => {
    const a = new THREE.Group(); a.position.set(s * 0.43, 1.08, 0);
    a.add(M(new THREE.CapsuleGeometry(0.085, 0.32, 4, 10), TEAL, 0, -0.22, 0));
    a.add(M(new THREE.SphereGeometry(0.11, 12, 10), L(0x5A5F6E), 0, -0.46, 0));
    g.add(a); return a;
  };
  return { g, head, iris, rec, armL: arm(1), armR: arm(-1) };
}

// ── Le hangar ─────────────────────────────────────────────────────────────────
// Sol en béton avec le scotch des repères, murs en panneaux acoustiques, grill au plafond.
function buildHangar() {
  const g = new THREE.Group();
  const floorTex = tex(1024, 768, (x, w, h) => {
    x.fillStyle = '#26242D'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) { x.fillStyle = `rgba(255,255,255,${rnd() * 0.035})`; x.fillRect(rnd() * w, rnd() * h, 2, 2); }
    x.strokeStyle = 'rgba(0,0,0,.4)'; x.lineWidth = 2;
    for (let u = 0; u <= 64; u += 4) { x.beginPath(); x.moveTo(u * 16, 0); x.lineTo(u * 16, h); x.stroke(); }
    for (let v = 0; v <= 48; v += 4) { x.beginPath(); x.moveTo(0, v * 16); x.lineTo(w, v * 16); x.stroke(); }
    const P = (X, Z) => [(X + HX) * 16, (Z + HZ) * 16];
    const cross = (X, Z, c) => { const [px, py] = P(X, Z); x.fillStyle = c; x.fillRect(px - 10, py - 2, 20, 4); x.fillRect(px - 2, py - 10, 4, 20); };
    const tee = (X, Z, c) => { const [px, py] = P(X, Z); x.fillStyle = c; x.fillRect(px - 9, py - 2, 18, 4); x.fillRect(px - 2, py, 4, 12); };
    [[-15, 1.5], [-11, 2], [-13, 3.4]].forEach(([a, b], i) => cross(a, b, ['#FFD23F', '#FF4F8B', '#2FD0C8'][i]));
    [[8, 5.2], [18, 5.2], [-12, 4.7]].forEach(([a, b]) => tee(a, b, '#F7EFE4'));
    x.strokeStyle = 'rgba(255,210,63,.55)'; x.lineWidth = 5; x.setLineDash([18, 12]);
    const [a1, b1] = P(5, -12.5), [a2, b2] = P(21, 0.2); x.strokeRect(a1, b1, a2 - a1, b2 - b1); x.setLineDash([]);
  });
  g.add(M(new THREE.PlaneGeometry(HX * 2, HZ * 2), new THREE.MeshLambertMaterial({ map: floorTex }), 0, 0, 0, { x: -Math.PI / 2 }));

  // Murs : des plans tournés vers l'intérieur, invisibles de dehors (l'arrivée passe à travers).
  const wall = (w, px, pz, ry) => {
    const t = tex(512, 256, (x, tw, th) => {
      x.fillStyle = '#16151D'; x.fillRect(0, 0, tw, th);
      for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#1C1B24' : '#131219'; x.fillRect(i * 32, 0, 30, th); }
      x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(0, th * 0.86, tw, 3);
    });
    t.wrapS = THREE.RepeatWrapping; t.repeat.set(w / 16, 1);
    g.add(M(new THREE.PlaneGeometry(w, 16), new THREE.MeshLambertMaterial({ map: t }), px, 8, pz, { y: ry }));
  };
  wall(HX * 2, 0, -HZ, 0); wall(HX * 2, 0, HZ, Math.PI); wall(HZ * 2, -HX, 0, Math.PI / 2); wall(HZ * 2, HX, 0, -Math.PI / 2);

  // Grill : poutres croisées à 13,5 u, une lampe de service à chaque croisement.
  const zs = [-20, -12, -4, 4, 12, 20], xs = [-28, -20, -12, -4, 4, 12, 20, 28];
  const grill = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), L(0x3A3D48), zs.length + xs.length);
  zs.forEach((z, i) => setM(grill, i, V(0, 13.5, z), V(HX * 2, 0.45, 0.45)));
  xs.forEach((x, i) => setM(grill, zs.length + i, V(x, 13.5, 0), V(0.45, 0.45, HZ * 2)));
  g.add(grill);
  const lampMat = B(0xFFE9C0);
  const lamps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.25, 0.4, 12), lampMat, zs.length * xs.length);
  let k = 0; for (const z of zs) for (const x of xs) setM(lamps, k++, V(x, 12.95, z), V(1, 1, 1));
  g.add(lamps);

  // La porte du studio.
  g.add(M(new THREE.BoxGeometry(0.4, 5.4, 4.6), L(0x2B2B33), -HX + 0.2, 2.7, 18));
  g.add(M(new THREE.BoxGeometry(0.2, 4.8, 3.8), L(0x4A4F5C), -HX + 0.35, 2.4, 18));
  const doorLamp = M(new THREE.SphereGeometry(0.22, 12, 10), B(0xFF3B3B), -HX + 0.5, 5.8, 18); g.add(doorLamp);

  const cOn = new THREE.Color(0xFFE9C0), cOff = new THREE.Color(0x3A3226);
  _anims.push(t => {
    lampMat.color.lerpColors(cOn, cOff, _air);
    doorLamp.visible = _air > 0.5 && Math.sin(t * 4) > 0;
  });
  addBoxCollider(0, -HZ - 0.6, HX + 1, 0.6);
  addBoxCollider(0, HZ + 0.6, HX + 1, 0.6);
  return g;
}

// ── Le décor exotique ─────────────────────────────────────────────────────────
// Une île en carton : toile peinte courbe, palmiers découpés, cabane tiki en façade, totem, flamant gonflable
// dans une piscine d'enfant, transat et parasol, vagues de théâtre. Vu de côté ou de derrière : des tasseaux,
// des étais et des sacs de sable.
function drawBackdrop(x, w, h) {
  const hz = h * 0.6;
  const sky = x.createLinearGradient(0, 0, 0, hz);
  sky.addColorStop(0, '#2E1A66'); sky.addColorStop(0.5, '#D9407A'); sky.addColorStop(1, '#FFB04A');
  x.fillStyle = sky; x.fillRect(0, 0, w, hz);
  for (let i = 0; i < 140; i++) { const yy = rnd() * hz * 0.35; x.globalAlpha = 1 - yy / (hz * 0.35); x.fillStyle = '#FFF0DC'; x.fillRect(rnd() * w, yy, 3, 3); }
  x.globalAlpha = 1;
  const sx = w * 0.55, sy = hz * 0.8, sr = h * 0.2;
  x.save(); x.beginPath(); x.arc(sx, sy, sr, 0, Math.PI * 2); x.clip();
  const sg = x.createLinearGradient(0, sy - sr, 0, sy + sr); sg.addColorStop(0, '#FFF48A'); sg.addColorStop(1, '#FF6A3D');
  x.fillStyle = sg; x.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  x.fillStyle = sky; for (let i = 0; i < 7; i++) x.fillRect(sx - sr, sy + sr * (0.05 + i * 0.14), sr * 2, sr * (0.025 + i * 0.013));
  x.restore();
  const cloud = (cx, cy, s) => {
    x.fillStyle = '#FF9BC0';
    [[0, 0, 1], [0.9, 0.15, 0.8], [-0.9, 0.2, 0.75], [0.3, -0.35, 0.7]].forEach(([a, b, r]) => { x.beginPath(); x.arc(cx + a * s, cy + b * s, r * s, 0, Math.PI * 2); x.fill(); });
    x.fillStyle = '#FFD0E0'; x.beginPath(); x.arc(cx - 0.2 * s, cy - 0.3 * s, 0.45 * s, 0, Math.PI * 2); x.fill();
  };
  cloud(w * 0.18, hz * 0.32, 42); cloud(w * 0.76, hz * 0.22, 58); cloud(w * 0.42, hz * 0.14, 30); cloud(w * 0.62, hz * 0.4, 26);
  // Volcan, sa lave et sa fumée
  x.fillStyle = '#55236E'; x.beginPath(); x.moveTo(w * 0.02, hz); x.quadraticCurveTo(w * 0.14, hz * 0.55, w * 0.19, hz * 0.36);
  x.lineTo(w * 0.24, hz * 0.37); x.quadraticCurveTo(w * 0.3, hz * 0.6, w * 0.44, hz); x.fill();
  x.fillStyle = '#FF5A2E'; x.beginPath(); x.moveTo(w * 0.19, hz * 0.36); x.lineTo(w * 0.24, hz * 0.37); x.lineTo(w * 0.236, hz * 0.47);
  x.lineTo(w * 0.223, hz * 0.41); x.lineTo(w * 0.207, hz * 0.52); x.lineTo(w * 0.199, hz * 0.42); x.fill();
  x.fillStyle = 'rgba(130,80,140,.9)';
  [[0.215, 0.3, 26], [0.232, 0.22, 34], [0.206, 0.14, 40], [0.226, 0.05, 46]].forEach(([a, b, r]) => { x.beginPath(); x.arc(w * a, hz * b, r, 0, Math.PI * 2); x.fill(); });
  // Îlot et ses palmiers peints
  x.fillStyle = '#1E7F5C'; x.beginPath(); x.ellipse(w * 0.8, hz, w * 0.09, hz * 0.09, 0, Math.PI, 0); x.fill();
  x.strokeStyle = '#174A44'; x.lineWidth = 7; x.lineCap = 'round';
  for (const [px, ph] of [[0.77, 0.2], [0.81, 0.26], [0.84, 0.17]]) {
    const bx = w * px, by = hz * 0.97, tx = bx + 18, ty = by - hz * ph;
    x.beginPath(); x.moveTo(bx, by); x.quadraticCurveTo(bx - 10, (by + ty) / 2, tx, ty); x.stroke();
    for (let k = 0; k < 6; k++) { const a = -Math.PI - 0.3 + k * (Math.PI + 0.6) / 5; x.beginPath(); x.moveTo(tx, ty); x.quadraticCurveTo(tx + Math.cos(a) * 30, ty + Math.sin(a) * 30 - 10, tx + Math.cos(a) * 55, ty + Math.sin(a) * 55 + 18); x.stroke(); }
  }
  // Mer, reflet du soleil, vagues, oiseaux
  const sea = x.createLinearGradient(0, hz, 0, h); sea.addColorStop(0, '#38D6C9'); sea.addColorStop(1, '#0A6585');
  x.fillStyle = sea; x.fillRect(0, hz, w, h - hz);
  x.fillStyle = 'rgba(255,220,120,.6)'; for (let i = 0; i < 10; i++) { const ww = sr * (1.3 - i * 0.1); x.fillRect(sx - ww / 2 + (i % 2) * 14, hz + 10 + i * 26, ww, 7); }
  x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 5;
  for (let i = 0; i < 46; i++) { const px = rnd() * w, py = hz + 40 + rnd() * (h - hz - 50); x.beginPath(); x.arc(px, py, 14, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); }
  x.strokeStyle = '#3A1F55'; x.lineWidth = 4;
  for (let i = 0; i < 9; i++) { const px = w * (0.3 + rnd() * 0.5), py = hz * (0.15 + rnd() * 0.35), s = 10 + rnd() * 8; x.beginPath(); x.moveTo(px - s, py - s * 0.5); x.quadraticCurveTo(px - s * 0.4, py - s * 0.6, px, py); x.quadraticCurveTo(px + s * 0.4, py - s * 0.6, px + s, py - s * 0.5); x.stroke(); }
  // Touches de pinceau : c'est peint à la main
  for (let i = 0; i < 320; i++) { x.save(); x.fillStyle = `rgba(255,255,255,${rnd() * 0.05})`; x.translate(rnd() * w, rnd() * h); x.rotate(rnd() * 3); x.fillRect(-30, -3, 60, 6); x.restore(); }
  // Pas fini : toile brute et quadrillage au crayon, là où le droïde peintre est sur son escabeau.
  const ux = w * 0.91;
  x.fillStyle = '#D8CBAE'; x.beginPath(); x.moveTo(ux, 0);
  for (let yy = 0; yy <= h; yy += 40) x.lineTo(ux + Math.sin(yy * 0.05) * 18 + rnd() * 10, yy);
  x.lineTo(w, h); x.lineTo(w, 0); x.fill();
  x.strokeStyle = 'rgba(90,80,70,.45)'; x.lineWidth = 2;
  for (let gx = ux + 40; gx < w; gx += 60) { x.beginPath(); x.moveTo(gx, 0); x.lineTo(gx, h); x.stroke(); }
  for (let gy = 30; gy < h; gy += 60) { x.beginPath(); x.moveTo(ux + 24, gy); x.lineTo(w, gy); x.stroke(); }
  x.beginPath(); x.arc(w * 0.97, hz * 0.6, 60, 0, Math.PI * 2); x.stroke();
}

function palmShapes(x, w, h, trunk, ring, leaf, rib, nut) {
  const p = t => [w * (0.48 + 0.06 * Math.sin(t * 1.8)), h * (1 - 0.62 * t)];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, [px, py] = p(t), r = w * (0.07 - 0.028 * t);
    x.fillStyle = trunk; x.beginPath(); x.ellipse(px, py - h * 0.02, r, h * 0.03, 0, 0, Math.PI * 2); x.fill();
    if (ring) { x.strokeStyle = ring; x.lineWidth = 5; x.beginPath(); x.ellipse(px, py - h * 0.02, r, h * 0.03, 0, Math.PI * 0.1, Math.PI * 0.9); x.stroke(); }
  }
  const [tx, ty] = p(1), Lf = w * 0.36;
  for (let k = 0; k < 7; k++) {
    const a = -Math.PI - 0.25 + k * (Math.PI + 0.5) / 6, ex = tx + Math.cos(a) * Lf, ey = ty + Math.sin(a) * Lf + Lf * 0.3;
    const mx = (tx + ex) / 2, my = (ty + ey) / 2 - Lf * 0.12, nx = -Math.sin(a) * w * 0.07, ny = Math.cos(a) * w * 0.07;
    x.fillStyle = leaf; x.beginPath(); x.moveTo(tx, ty); x.quadraticCurveTo(mx + nx, my + ny, ex, ey); x.quadraticCurveTo(mx - nx, my - ny, tx, ty); x.fill();
    if (rib) { x.strokeStyle = rib; x.lineWidth = 4; x.beginPath(); x.moveTo(tx, ty); x.quadraticCurveTo(mx, my, ex, ey); x.stroke(); }
  }
  x.fillStyle = nut; for (const [dx, dy] of [[-16, 14], [12, 16], [-2, 28]]) { x.beginPath(); x.arc(tx + dx, ty + dy, 15, 0, Math.PI * 2); x.fill(); }
}
// Le dos d'une découpe : même silhouette en miroir (le plan est retourné), en carton, tamponnée.
function cardboardBack(drawShape, stamps) {
  return (x, w, h) => {
    x.save(); x.translate(w, 0); x.scale(-1, 1); drawShape(x, w, h); x.restore();
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = 'rgba(255,255,255,.08)'; for (let yy = 0; yy < h; yy += 14) x.fillRect(0, yy, w, 3);
    x.fillStyle = 'rgba(230,210,150,.75)'; x.fillRect(0, h * 0.62, w, 34);
    x.fillStyle = '#7A4E2E'; x.textAlign = 'center';
    stamps.forEach(([s, fy, size]) => { x.font = FONT(size); x.fillText(s, w / 2, h * fy); });
    x.globalCompositeOperation = 'source-over';
  };
}

function drawHut(x, w, h, flat) {
  const C = a => flat ?? a;
  x.fillStyle = C('#C9A04A'); x.fillRect(w * 0.12, h * 0.45, w * 0.76, h * 0.55);
  if (!flat) {
    for (let i = 0; i < 14; i++) {
      const px = w * 0.12 + i * w * 0.76 / 14;
      x.fillStyle = i % 2 ? '#B98E3C' : '#D7B05A'; x.fillRect(px, h * 0.45, w * 0.76 / 14 - 3, h * 0.55);
      x.fillStyle = 'rgba(90,60,20,.5)'; for (let j = 0; j < 4; j++) x.fillRect(px, h * (0.55 + j * 0.12), w * 0.76 / 14 - 3, 5);
    }
  }
  x.fillStyle = C('#E3B556'); x.beginPath(); x.moveTo(w * 0.02, h * 0.5); x.lineTo(w * 0.5, h * 0.04); x.lineTo(w * 0.98, h * 0.5);
  for (let i = 0; i <= 18; i++) x.lineTo(w * (0.98 - i * 0.96 / 18), h * (0.5 + (i % 2 ? 0.05 : 0.01)));
  x.fill();
  if (flat) return;
  x.strokeStyle = 'rgba(140,90,30,.55)'; x.lineWidth = 3;
  for (let i = 0; i < 40; i++) { const t = rnd(); x.beginPath(); x.moveTo(w * 0.5, h * 0.06); x.lineTo(w * (0.04 + t * 0.92), h * 0.5); x.stroke(); }
  x.fillStyle = '#2A1A10'; x.beginPath(); x.moveTo(w * 0.4, h); x.lineTo(w * 0.4, h * 0.68); x.quadraticCurveTo(w * 0.5, h * 0.58, w * 0.6, h * 0.68); x.lineTo(w * 0.6, h); x.fill();
  x.fillStyle = '#2FD0C8'; x.save(); x.translate(w * 0.5, h * 0.4); x.rotate(-0.06); x.fillRect(-w * 0.2, -h * 0.05, w * 0.4, h * 0.1);
  x.fillStyle = '#FF4F8B'; x.font = FONT(58); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(T.signs.aloha, 0, 4); x.restore();
  for (const [fx, fy] of [[0.2, 0.62], [0.78, 0.7], [0.26, 0.86]]) {
    x.fillStyle = '#FF3D6E'; for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5; x.beginPath(); x.arc(w * fx + Math.cos(a) * 18, h * fy + Math.sin(a) * 18, 16, 0, Math.PI * 2); x.fill(); }
    x.fillStyle = '#FFD23F'; x.beginPath(); x.arc(w * fx, h * fy, 9, 0, Math.PI * 2); x.fill();
  }
}

const EX = new THREE.Vector3(-13, 0, -6);
function buildExotic() {
  const g = new THREE.Group(); g.position.copy(EX);
  const wood = L(0xA8794A), sandbag = L(0x8C7A5A);
  const at = (lx, lz) => [EX.x + lx, EX.z + lz];
  const sand = M(new THREE.CylinderGeometry(9, 9.3, 0.35, 56), L(0xE9B964), 0, 0.175, 0); sand.scale.z = 0.65; g.add(sand);

  // Toile peinte : un morceau de cylindre vu de l'intérieur ; la texture est retournée (vue de l'intérieur, elle
  // serait en miroir).
  const R = 11, A = 1.7, CZ = 4, H = 9;
  const paint = tex(2048, 1024, drawBackdrop); paint.wrapS = THREE.RepeatWrapping; paint.repeat.x = -1;
  g.add(M(new THREE.CylinderGeometry(R, R, H, 64, 1, true, Math.PI - A / 2, A), new THREE.MeshBasicMaterial({ map: paint, side: THREE.BackSide }), 0, H / 2 + 0.1, CZ));
  const raw = tex(1024, 512, (x, w, h) => {
    x.fillStyle = '#CDBF9F'; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(0,0,0,.08)'; for (let i = 0; i < w; i += 128) x.fillRect(i, 0, 3, h);
    x.fillStyle = '#7A6A50'; x.font = FONT(36); x.textAlign = 'center';
    const [a, b, c] = T.signs.backdrop;
    x.fillText(a, w * 0.3, h * 0.45); x.fillText(b, w * 0.72, h * 0.3); x.fillText(c, w * 0.7, h * 0.75);
  });
  raw.wrapS = THREE.RepeatWrapping; raw.repeat.x = 2;
  g.add(M(new THREE.CylinderGeometry(R + 0.05, R + 0.05, H, 64, 1, true, Math.PI - A / 2, A), new THREE.MeshLambertMaterial({ map: raw }), 0, H / 2 + 0.1, CZ));
  for (let i = 0; i <= 16; i++) {
    const th = Math.PI - A / 2 + i * A / 16;
    circ(...at(Math.sin(th) * (R + 0.1), CZ + Math.cos(th) * (R + 0.1)), 0.6, H);
  }

  // Tasseaux et contreventements derrière la toile, sacs de sable au pied.
  const N = 9, struts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wood, N * 2), bags = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), sandbag, N * 2);
  for (let i = 0; i < N; i++) {
    const th = Math.PI - A / 2 + 0.06 + i * (A - 0.12) / (N - 1), sx = Math.sin(th), cz = Math.cos(th);
    setM(struts, i * 2, V(sx * (R + 0.25), H / 2, CZ + cz * (R + 0.25)), V(0.22, H, 0.22), new THREE.Quaternion().setFromAxisAngle(UP, th));
    const top = V(sx * (R + 0.3), H * 0.66, CZ + cz * (R + 0.3)), foot = V(sx * (R + 3.6), 0.1, CZ + cz * (R + 3.6));
    setM(struts, i * 2 + 1, top.clone().add(foot).multiplyScalar(0.5), V(0.18, top.distanceTo(foot), 0.18), beamQ(foot, top));
    setM(bags, i * 2, foot.clone().setY(0.2), V(0.6, 0.25, 0.42));
    setM(bags, i * 2 + 1, V(sx * (R + 0.6), 0.2, CZ + cz * (R + 0.6)), V(0.55, 0.24, 0.4));
  }
  g.add(struts, bags);

  // Palmiers en carton : deux plans dos à dos, un étai, un sac de sable.
  const palmF = tex(512, 1024, (x, w, h) => palmShapes(x, w, h, '#8B5A2B', '#6B4220', '#3FBF5A', '#2A8A40', '#6B3F1F'));
  const [s1, s2, s3] = T.signs.palmBack;
  const palmB = tex(512, 1024, cardboardBack((x, w, h) => palmShapes(x, w, h, '#C49A6C', null, '#C49A6C', null, '#C49A6C'), [[s1, 0.5, 34], [s2, 0.66, 30], [s3, 0.8, 26]]));
  const pf = new THREE.MeshBasicMaterial({ map: palmF, alphaTest: 0.5, color: 0xEEEEEE }), pb = new THREE.MeshLambertMaterial({ map: palmB, alphaTest: 0.5 });
  for (const [px, pz, ph, ry] of [[-8, -1.6, 6.6, 0.25], [-6.8, 1.3, 4.4, -0.1], [7.6, -1.1, 7, -0.3], [6.1, 1.9, 4.2, 0.15], [0.6, -4.4, 5.6, 0], [-2.2, -3.8, 3.8, 0.12]]) {
    const p = new THREE.Group(); p.position.set(px, 0.35, pz); p.rotation.y = ry; g.add(p);
    const geo = new THREE.PlaneGeometry(ph * 0.5, ph);
    p.add(M(geo, pf, 0, ph / 2, 0.01)); p.add(M(geo, pb, 0, ph / 2, -0.01, { y: Math.PI }));
    const a = V(0, ph * 0.45, -0.05), b = V(0, 0, -ph * 0.32);
    const brace = M(new THREE.BoxGeometry(0.12, a.distanceTo(b), 0.12), wood); brace.position.copy(a.clone().add(b).multiplyScalar(0.5)); brace.quaternion.copy(beamQ(b, a)); p.add(brace);
    const bag = M(new THREE.SphereGeometry(1, 10, 8), sandbag, 0, 0.15, -ph * 0.32); bag.scale.set(0.45, 0.2, 0.32); p.add(bag);
    circ(...at(px, pz), 0.35, ph);
  }

  // Cabane tiki : une façade et rien derrière, sauf deux étais.
  const [hb1, hb2] = T.signs.hutBack;
  const hutF = tex(1024, 1024, (x, w, h) => drawHut(x, w, h, null));
  const hutB = tex(1024, 1024, cardboardBack((x, w, h) => drawHut(x, w, h, '#B08A5A'), [[hb1, 0.7, 44], [hb2, 0.84, 36]]));
  const HUT = [-4.4, -3.3, 0.32];
  const hut = new THREE.Group(); hut.position.set(HUT[0], 0.35, HUT[1]); hut.rotation.y = HUT[2]; g.add(hut);
  const hg = new THREE.PlaneGeometry(6, 6);
  hut.add(M(hg, new THREE.MeshBasicMaterial({ map: hutF, alphaTest: 0.5, color: 0xEEEEEE }), 0, 3, 0.01));
  hut.add(M(hg, new THREE.MeshLambertMaterial({ map: hutB, alphaTest: 0.5 }), 0, 3, -0.01, { y: Math.PI }));
  for (const sx of [-2.2, 2.2]) { const a = V(sx, 3.4, -0.06), b = V(sx, 0, -2.2); const br = M(new THREE.BoxGeometry(0.14, a.distanceTo(b), 0.14), wood); br.position.copy(a.clone().add(b).multiplyScalar(0.5)); br.quaternion.copy(beamQ(b, a)); hut.add(br); }
  for (const dx of [-2.25, -0.75, 0.75, 2.25]) circ(...at(HUT[0] + Math.cos(HUT[2]) * dx, HUT[1] - Math.sin(HUT[2]) * dx), 0.5, 6);

  // Totem rond, façon jouet
  const totem = new THREE.Group(); totem.position.set(4.6, 0.35, -2.4); g.add(totem);
  [['#FF8A3D', '#FFD23F'], ['#2FB8B0', '#FF4F8B'], ['#FF4F8B', '#FFF0DC']].forEach(([bg, acc], i) => {
    const face = tex(512, 256, (x, w, h) => {
      x.fillStyle = bg; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(0, h - 14, w, 14);
      const cx = w / 2;
      for (const s of [-1, 1]) {
        x.fillStyle = '#FFFFFF'; x.beginPath(); x.arc(cx + s * 52, h * 0.38, 34, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#2B2F3A'; x.beginPath(); x.arc(cx + s * 52 + 6, h * 0.4, 16, 0, Math.PI * 2); x.fill();
        x.fillStyle = acc; x.fillRect(cx + s * 52 - 34, h * 0.14, 68, 12);
      }
      x.fillStyle = '#2B2F3A'; x.beginPath(); x.ellipse(cx, h * 0.72, 70, 34, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#FFFFFF'; for (let k = -3; k <= 3; k++) x.fillRect(cx + k * 18 - 7, h * 0.72 - 32, 14, 16);
    });
    totem.add(M(new THREE.CylinderGeometry(0.75, 0.8, 1.15, 28), new THREE.MeshLambertMaterial({ map: face }), 0, 0.6 + i * 1.2, 0, { y: Math.PI }));
    totem.add(M(new THREE.TorusGeometry(0.78, 0.08, 8, 28), L(DARK), 0, 1.18 + i * 1.2, 0, { x: Math.PI / 2 }));
  });
  totem.add(M(new THREE.ConeGeometry(0.9, 1.1, 7), new THREE.MeshLambertMaterial({ color: 0x3FBF5A, flatShading: true }), 0, 4.15, 0));
  for (let i = 0; i < 5; i++) { const lf = M(new THREE.SphereGeometry(0.5, 10, 8), L(0x2FA84E), Math.cos(i * 1.26) * 0.7, 3.85, Math.sin(i * 1.26) * 0.7); lf.scale.set(1, 0.3, 0.6); lf.rotation.y = -i * 1.26; totem.add(lf); }
  circ(...at(4.6, -2.4), 0.95, 5);

  // Piscine d'enfant et flamant gonflable
  const pool = new THREE.Group(); pool.position.set(3.6, 0.35, 1.9); g.add(pool);
  const stripes = tex(256, 32, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#FFFFFF' : '#3FA9F5'; x.fillRect(i * w / 8, 0, w / 8, h); } });
  stripes.wrapS = THREE.RepeatWrapping; stripes.repeat.x = 2;
  pool.add(M(new THREE.TorusGeometry(1.5, 0.32, 12, 40), new THREE.MeshLambertMaterial({ map: stripes }), 0, 0.3, 0, { x: Math.PI / 2 }));
  pool.add(M(new THREE.CircleGeometry(1.5, 32), new THREE.MeshPhongMaterial({ color: 0x5EE6F0, shininess: 120, specular: 0xFFFFFF }), 0, 0.42, 0, { x: -Math.PI / 2 }));
  const flam = new THREE.Group(); flam.rotation.y = -0.6; pool.add(flam);
  const pink = L(0xFF7FB0);
  const fb = M(new THREE.SphereGeometry(0.5, 20, 14), pink, 0, 0.7, 0); fb.scale.set(1.25, 0.7, 0.85); flam.add(fb);
  flam.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.45, 0.8, 0), V(0.7, 1.2, 0), V(0.55, 1.6, 0), V(0.75, 1.85, 0)]), 20, 0.11, 10), pink));
  flam.add(M(new THREE.SphereGeometry(0.2, 14, 10), pink, 0.8, 1.92, 0));
  flam.add(M(new THREE.ConeGeometry(0.08, 0.3, 10), L(DARK), 1.02, 1.86, 0, { z: -1.9 }));
  for (const s of [-1, 1]) flam.add(M(new THREE.SphereGeometry(0.035, 8, 6), B(DARK), 0.86, 1.97, s * 0.14));
  circ(...at(3.6, 1.9), 1.85, 1);

  // Transat et parasol
  const beach = new THREE.Group(); beach.position.set(-4.3, 0.35, 2.3); beach.rotation.y = 0.5; g.add(beach);
  const umb = tex(256, 64, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#FFF0DC' : '#FF4F8B'; x.fillRect(i * w / 8, 0, w / 8, h); } });
  beach.add(M(new THREE.CylinderGeometry(0.05, 0.05, 3, 8), L(CREAM), 1.4, 1.5, -0.4, { z: 0.08 }));
  beach.add(M(new THREE.ConeGeometry(1.9, 0.7, 16, 1, true), new THREE.MeshLambertMaterial({ map: umb, side: THREE.DoubleSide }), 1.28, 3.0, -0.4, { z: 0.08 }));
  const cloth = tex(64, 256, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#FFF0DC' : '#2FB8B0'; x.fillRect(0, i * h / 8, w, h / 8); } });
  const clothMat = new THREE.MeshLambertMaterial({ map: cloth, side: THREE.DoubleSide });
  beach.add(M(new THREE.PlaneGeometry(0.8, 1.3), clothMat, 0, 0.42, 0.25, { x: -Math.PI / 2 }));
  beach.add(M(new THREE.PlaneGeometry(0.8, 0.9), clothMat, 0, 0.75, -0.75, { x: -0.6 }));
  for (const s of [-1, 1]) beach.add(M(new THREE.BoxGeometry(0.06, 0.06, 2.1), wood, s * 0.42, 0.38, -0.1));
  circ(...at(-4.3 + Math.cos(0.5) * 1.4 + Math.sin(0.5) * -0.4, 2.3 - Math.sin(0.5) * 1.4 + Math.cos(0.5) * -0.4), 0.3, 3);

  // Rochers en polystyrène
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x9A8FB5, flatShading: true });
  for (const [rx, rz, rs] of [[-1, 3.2, 0.7], [1.6, -2.6, 1], [-6.8, -0.2, 0.8], [8.2, 0.8, 0.6]]) {
    const r = M(new THREE.DodecahedronGeometry(rs, 0), rockMat, rx, 0.35 + rs * 0.5, rz); r.scale.y = 0.7; r.rotation.y = rx; g.add(r);
    circ(...at(rx, rz), rs * 0.9, rs + 0.4);
  }

  // Vagues de théâtre : deux rangées qui glissent l'une contre l'autre (en carton : on passe au travers).
  const waveTex = tex(1024, 128, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3EE0D2'); gr.addColorStop(1, '#0E7894'); x.fillStyle = gr;
    x.beginPath(); x.moveTo(0, h);
    for (let i = 0; i < 16; i++) { const cx = i * w / 16; x.lineTo(cx, h * 0.5); x.quadraticCurveTo(cx + w / 32, h * 0.02, cx + w / 16, h * 0.5); }
    x.lineTo(w, h); x.fill();
    x.strokeStyle = '#FFFFFF'; x.lineWidth = 7; x.lineCap = 'round';
    for (let i = 0; i < 16; i++) { x.beginPath(); x.arc(i * w / 16 + w / 32 + 6, h * 0.34, 13, Math.PI * 1.05, Math.PI * 1.9); x.stroke(); }
  });
  const waveMat = new THREE.MeshBasicMaterial({ map: waveTex, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xE6E6E6 });
  const waves = [4.7, 5.4].map((z, i) => {
    const wv = new THREE.Group(); wv.position.set(0, 0, z); g.add(wv);
    wv.add(M(new THREE.PlaneGeometry(17, 1.1 - i * 0.2), waveMat, 0, (1.1 - i * 0.2) / 2, 0));
    wv.add(M(new THREE.BoxGeometry(17, 0.08, 0.08), wood, 0, 0.04, -0.06));
    return wv;
  });

  // Le peintre sur son escabeau, devant la partie pas finie de la toile.
  const th = Math.PI - A / 2 + 0.09;
  const lad = new THREE.Group(); lad.position.set(Math.sin(th) * (R - 1.5), 0, CZ + Math.cos(th) * (R - 1.5)); lad.rotation.y = th; g.add(lad);
  const tilt = Math.atan2(1.4, 5), len = Math.hypot(1.4, 5), alu = L(0xC9CED8);
  for (const s of [-1, 1]) lad.add(M(new THREE.BoxGeometry(0.08, len, 0.08), alu, s * 0.3, len / 2 * Math.cos(tilt), len / 2 * Math.sin(tilt), { x: tilt }));
  for (let i = 1; i < 11; i++) { const y = i * 0.45; lad.add(M(new THREE.BoxGeometry(0.6, 0.05, 0.1), alu, 0, y, y * 1.4 / 5)); }
  const painter = buildDroid(0xFFD23F, 0x2FD0C8); painter.g.position.set(0, 2.2, 2.25 * 1.4 / 5 - 0.05); lad.add(painter.g);
  const roller = new THREE.Group(); roller.position.set(0, -0.48, 0); painter.armR.add(roller);
  roller.add(M(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6), L(DARK), 0, -0.6, 0));
  roller.add(M(new THREE.CylinderGeometry(0.11, 0.11, 0.55, 12), L(0xFF4F8B), 0, -1.2, 0, { z: Math.PI / 2 }));
  painter.armL.rotation.x = -0.4;
  g.add(M(new THREE.CylinderGeometry(0.28, 0.24, 0.42, 16), L(CREAM), lad.position.x - 0.7, 0.21, lad.position.z + 0.3));
  g.add(M(new THREE.CircleGeometry(0.26, 16), B(0xFF4F8B), lad.position.x - 0.7, 0.43, lad.position.z + 0.3, { x: -Math.PI / 2 }));
  g.add(M(new THREE.PlaneGeometry(3, 2.4), L(0xD8CBAE), lad.position.x, 0.02, lad.position.z + 0.5, { x: -Math.PI / 2, z: th }));
  circ(...at(lad.position.x, lad.position.z), 0.9, 5);

  // Projecteurs sur pied, de part et d'autre du décor.
  const standBeams = [];
  for (const [sx, sz, ry] of [[-6, 9.5, 0.45], [5.5, 9.8, -0.45]]) {
    const st = new THREE.Group(); st.position.set(sx, 0, sz); st.rotation.y = ry; g.add(st);
    for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3; st.add(M(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6), L(DARK), Math.cos(a) * 0.35, 0.6, Math.sin(a) * 0.35, { x: Math.sin(a) * 0.5, z: -Math.cos(a) * 0.5 })); }
    st.add(M(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), L(DARK), 0, 2, 0));
    const head = new THREE.Group(); head.position.set(0, 3.3, 0); head.rotation.x = -0.35; st.add(head);
    head.add(M(new RoundedBoxGeometry(0.9, 0.7, 0.5, 2, 0.06), L(0x3A3F4A)));
    head.add(M(new THREE.PlaneGeometry(0.75, 0.55), B(0xFFE6B0), 0, 0, -0.26, { y: Math.PI }));
    if (!isLite()) { const bm = M(BEAM_GEO(9), beamMat(0xFFE2A8), 0, 0, -0.3, { x: Math.PI / 2 }); head.add(bm); standBeams.push(bm); }
    circ(...at(sx, sz), 0.45, 4);
  }

  _anims.push(t => {
    waves[0].position.x = Math.sin(t * 0.9) * 0.7;
    waves[1].position.x = Math.sin(t * 0.9 + 2.4) * 0.7;
    flam.position.y = Math.sin(t * 1.6) * 0.05; flam.rotation.z = Math.sin(t * 1.1) * 0.06;
    painter.armR.rotation.x = -2.35 + Math.sin(t * 2.2) * 0.35;
    painter.head.rotation.x = -0.25 + Math.sin(t * 2.2) * 0.08;
    for (const b of standBeams) b.material.uniforms.uI.value = 0.35 + _air * 0.65;
  });
  return g;
}

// ── La Prime Arena ────────────────────────────────────────────────────────────
// Estrade surélevée à liseré lumineux, grande table en arc et ses chaises, mur de LED, arche d'ampoules,
// lyres qui balaient, panneau APPLAUSE. Le présentateur est posé à part (un PNJ se lit en coordonnées du monde).
const PALETTES = [[0xFF3A8C, 0xFFA833, 0x2ED8FF], [0x7CFF8A, 0x2FD0C8, 0xFFF27A], [0xB67CFF, 0xFF4F8B, 0xFFD23F], [0xFF5A2E, 0xFFE14D, 0xFF3B9A]];
function signTex(text, col, on) {
  return tex(512, 128, (x, w, h) => {
    x.fillStyle = on ? '#2A0A10' : '#141218'; x.fillRect(0, 0, w, h);
    x.strokeStyle = on ? col : '#3A3540'; x.lineWidth = 8; x.strokeRect(10, 10, w - 20, h - 20);
    x.font = FONT(64); x.textAlign = 'center'; x.textBaseline = 'middle';
    if (on) { x.shadowColor = col; x.shadowBlur = 24; }
    x.fillStyle = on ? '#FFF4F0' : '#4A4450'; x.fillText(text, w / 2, h / 2 + 4);
  });
}
function buildSign(text, col, w = 4.4) {
  const on = signTex(text, col, true), off = signTex(text, col, false);
  const face = new THREE.MeshBasicMaterial({ map: on }), side = L(0x1A1A22);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, w / 4, 0.3), [side, side, side, side, face, side]);
  // La texture éteinte n'est portée par aucun matériau : elle part avec le niveau par ce biais.
  m.userData.extraTex = [on, off];
  return { m, set: lit => { face.map = lit ? on : off; } };
}

function buildChair(col, tall) {
  const g = new THREE.Group(), D = L(DARK), C = L(col);
  for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5; g.add(M(new THREE.BoxGeometry(0.08, 0.06, 0.45), D, Math.sin(a) * 0.2, 0.05, Math.cos(a) * 0.2, { y: a })); }
  g.add(M(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), D, 0, 0.3, 0));
  g.add(M(new RoundedBoxGeometry(0.7, 0.16, 0.66, 2, 0.06), C, 0, 0.6, 0));
  const bh = tall ? 1.35 : 0.85;
  g.add(M(new RoundedBoxGeometry(0.7, bh, 0.14, 2, 0.06), C, 0, 0.6 + bh / 2, -0.32));
  if (tall) g.add(M(new THREE.TorusGeometry(0.2, 0.04, 8, 20), B(0xFFD23F), 0, 1.75, -0.24));
  return g;
}

function buildPrime() {
  const g = new THREE.Group(); g.position.copy(PT);
  const W = 14, D = 9;
  const shape = roundedRectShape(W, D, 2.2);
  const top = new THREE.MeshPhongMaterial({ color: 0x1A1F3D, shininess: 90, specular: 0x555577 }), side = L(0x0F1226);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: SH, bevelEnabled: false, curveSegments: 10 }); geo.rotateX(-Math.PI / 2);
  g.add(new THREE.Mesh(geo, [top, side]));
  // Liseré lumineux en haut et au pied de l'estrade
  const pts = shape.getSpacedPoints(160); pts.pop();
  const strip = (y, s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(p.x * s, y, -p.y * s)), true), 260, 0.06, 6, true);
  const ledMat = B(0xFF4F8B);
  g.add(new THREE.Mesh(strip(SH + 0.03, 1.003), ledMat), new THREE.Mesh(strip(0.05, 1.012), ledMat));
  [[0.8, 4.8], [0.4, 5.4]].forEach(([hh, z]) => {
    g.add(M(new THREE.BoxGeometry(5, hh, 0.6), [side, side, top, side, side, side], 0, hh / 2, z));
    g.add(M(new THREE.BoxGeometry(5, 0.05, 0.05), ledMat, 0, hh, z + 0.3));
  });

  // Mur de LED : une grille de pastilles dessinée dans le shader.
  const wallMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uAir: { value: 1 }, uA: { value: new THREE.Color(PALETTES[0][0]) }, uB: { value: new THREE.Color(PALETTES[0][1]) }, uC: { value: new THREE.Color(PALETTES[0][2]) } },
    vertexShader: VS,
    fragmentShader: `uniform float uT, uAir; uniform vec3 uA, uB, uC; varying vec2 vUv;
      void main(){
        vec2 gc = vUv * vec2(84., 36.); vec2 c = fract(gc) - .5; vec2 id = floor(gc);
        float dotm = smoothstep(.44, .3, length(c));
        float w = sin(id.x * .17 + uT * 1.6) + sin(id.y * .33 - uT * 1.1) + sin((id.x + id.y) * .11 + uT * .7);
        vec3 col = mix(mix(uA, uB, .5 + .5 * sin(w)), uC, .5 + .5 * sin(w * 1.3 + uT));
        float ring = abs(length((vUv - .5) * vec2(2.3, 1.)) - .32 - .03 * sin(uT * 2.));
        col += vec3(1., .9, .7) * smoothstep(.05, .0, ring) * .8;
        vec3 idle = mix(vec3(.06, .08, .2), vec3(.22, .1, .3), vUv.y) * 1.6;
        col = mix(idle, col, uAir);
        gl_FragColor = vec4(col * dotm + vec3(.02, .02, .035) * (1. - dotm), 1.);
        #include <colorspace_fragment>
      }`,
    fog: false,
  });
  g.add(M(new THREE.PlaneGeometry(15, 6.5), wallMat, 0, SH + 3.6, -4.85));
  g.add(M(new THREE.BoxGeometry(15.4, 6.9, 0.2), L(0x0C0C12), 0, SH + 3.6, -4.98));
  // Arche d'ampoules autour du mur
  const bulbsPos = [], bw = 15.8, bh = 7.3, by = SH + 3.6;
  for (let s = 0; s < bw; s += 0.5) bulbsPos.push(V(-bw / 2 + s, by + bh / 2, -4.8));
  for (let s = 0; s < bh; s += 0.5) { bulbsPos.push(V(bw / 2, by + bh / 2 - s, -4.8)); bulbsPos.push(V(-bw / 2, by + bh / 2 - s, -4.8)); }
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 10, 8), B(0xFFFFFF), bulbsPos.length);
  bulbsPos.forEach((p, i) => setM(bulbs, i, p, V(1, 1, 1)));
  bulbs.setColorAt(0, new THREE.Color());
  g.add(bulbs);
  // Tours lumineuses
  const towerTex = tex(64, 512, (x, w, h) => { x.fillStyle = '#0C0C12'; x.fillRect(0, 0, w, h); for (let i = 0; i < 16; i++) { x.fillStyle = '#FFFFFF'; x.fillRect(8, i * 32 + 6, w - 16, 18); } });
  const towerMat = new THREE.MeshBasicMaterial({ map: towerTex, color: 0x2FD0C8 });
  for (const s of [-1, 1]) {
    g.add(M(new THREE.BoxGeometry(0.7, 8.4, 0.7), towerMat, s * 8.6, SH + 4.2, -4.4));
    circ(PT.x + s * 8.6, PT.z - 4.4, 0.5);
  }
  addBoxCollider(PT.x, PT.z - 4.95, 7.8, 0.25);

  const applause = buildSign(T.signs.applause, '#FF3B3B'); applause.m.position.set(0, SH + 8.2, -4.7); g.add(applause.m);

  // Grande table en arc, ses chaises, micros et tasses
  const R = 5.2, CZ = -3.2, N = 14, A0 = -0.95, A1 = 0.95, da = (A1 - A0) / N;
  const deskTop = new THREE.MeshPhongMaterial({ color: CREAM, shininess: 60, specular: 0x444444 }), deskLine = B(0x2FD0C8);
  const cA = new THREE.Color(0xFF4F8B), cB = new THREE.Color(0xFFB347);
  for (let i = 0; i < N; i++) {
    const a = A0 + (i + 0.5) * da, sw = 2 * R * Math.sin(da / 2) * 1.06;
    const seg = new THREE.Group(); seg.position.set(Math.sin(a) * R, SH, CZ + Math.cos(a) * R); seg.rotation.y = a; g.add(seg);
    seg.add(M(new THREE.BoxGeometry(sw, 0.1, 1.2), deskTop, 0, 1.02, 0));
    seg.add(M(new THREE.BoxGeometry(sw * 0.98, 0.92, 0.08), new THREE.MeshBasicMaterial({ color: new THREE.Color().lerpColors(cA, cB, Math.abs(i - (N - 1) / 2) / ((N - 1) / 2)) }), 0, 0.5, 0.5));
    seg.add(M(new THREE.BoxGeometry(sw, 0.05, 0.06), deskLine, 0, 0.96, 0.6));
    if (i % 2 === 0) circ(PT.x + Math.sin(a) * R, PT.z + CZ + Math.cos(a) * R, 0.75, SH + 1.1);
  }
  const logo = tex(1024, 256, (x, w, h) => {
    x.fillStyle = '#1E0F2E'; x.beginPath(); x.roundRect(8, 8, w - 16, h - 16, 110); x.fill();
    x.lineWidth = 10; x.strokeStyle = '#FFD23F'; x.stroke();
    const gr = x.createLinearGradient(0, 40, 0, h - 40); gr.addColorStop(0, '#FFF27A'); gr.addColorStop(1, '#FF4F8B');
    x.font = FONT(104); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = gr; x.fillText(T.signs.prime, w / 2, h / 2 + 8);
    x.fillStyle = '#FFFFFF';
    for (const [sx, sy, r] of [[70, 60, 10], [w - 80, 70, 8], [w - 120, h - 60, 6]]) {
      x.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, rr = k % 2 ? r * 0.35 : r * 1.6; x.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); } x.fill();
    }
  });
  g.add(M(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ map: logo, transparent: true }), 0, SH + 0.55, CZ + R + 0.56));
  [-0.6, -0.3, 0, 0.3, 0.6].forEach((a, i) => {
    const ch = buildChair(i === 2 ? 0xE2453B : CREAM, i === 2); ch.position.set(Math.sin(a) * 4.1, SH, CZ + Math.cos(a) * 4.1); ch.rotation.y = a; g.add(ch);
    const mx = Math.sin(a) * 4.9, mz = CZ + Math.cos(a) * 4.9;
    g.add(M(new THREE.CylinderGeometry(0.02, 0.06, 0.32, 8), L(DARK), mx + 0.15, SH + 1.23, mz));
    g.add(M(new THREE.SphereGeometry(0.07, 10, 8), L(0x555A66), mx + 0.15, SH + 1.42, mz));
    g.add(M(new THREE.CylinderGeometry(0.09, 0.08, 0.2, 12), L([0xFF4F8B, 0x2FD0C8, 0xFFD23F][i % 3]), mx - 0.25, SH + 1.17, mz));
    g.add(M(new THREE.PlaneGeometry(0.42, 0.3), L(0xFFFFFF), mx - 0.05, SH + 1.08, mz - 0.25, { x: -Math.PI / 2, z: a + 0.2 }));
  });
  // Étoile dorée : le repère du présentateur.
  const star = new THREE.Shape();
  for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, r = k % 2 ? 0.28 : 0.65; k ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.add(M(new THREE.ShapeGeometry(star), gold(), 0, SH + 0.015, 3.1, { x: -Math.PI / 2 }));

  // Pont au-dessus de l'estrade et ses lyres
  const truss = L(0x4A4E5C), TY = 10.4;
  g.add(M(new THREE.BoxGeometry(14.5, 0.4, 0.4), truss, 0, TY, 3.4), M(new THREE.BoxGeometry(14.5, 0.4, 0.4), truss, 0, TY, -3.8));
  for (const s of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.4, 0.4, 7.6), truss, s * 7.1, TY, -0.2));
  for (const s of [-1, 1]) g.add(M(new THREE.CylinderGeometry(0.03, 0.03, 13.5 - TY, 4), L(0x666666), s * 7.1, TY + (13.5 - TY) / 2, -0.2));
  const heads = [], COLS = [0xFF4F8B, 0x2FD0C8, 0xFFB347];
  [[-5.25, 3.4, 0.38], [-1.75, 3.4, 0.38], [1.75, 3.4, 0.38], [5.25, 3.4, 0.38], [-4, -3.8, -0.32], [4, -3.8, -0.32]].forEach(([hx, hz, rx0], i) => {
    const yoke = new THREE.Group(); yoke.position.set(hx, TY - 0.25, hz); g.add(yoke);
    yoke.add(M(new THREE.BoxGeometry(0.55, 0.08, 0.2), L(DARK)));
    const piv = new THREE.Group(); piv.position.y = -0.35; yoke.add(piv);
    piv.add(M(new THREE.CylinderGeometry(0.22, 0.28, 0.55, 14), L(0x30333C), 0, -0.1, 0));
    piv.add(M(new THREE.CircleGeometry(0.22, 14), B(COLS[i % 3]), 0, -0.38, 0, { x: Math.PI / 2 }));
    let bm = null;
    if (!isLite()) { bm = new THREE.Mesh(BEAM_GEO(10), beamMat(COLS[i % 3])); bm.position.y = -0.38; piv.add(bm); }
    const pool = new THREE.Mesh(POOL_GEO(), poolMat(COLS[i % 3])); pool.scale.setScalar(1.3); g.add(pool);
    heads.push({ piv, bm, pool, rx0, i });
  });

  // Chaque retour à l'antenne tire une palette pour le mur et une façon de clignoter pour l'arche.
  let bulbMode = 0;
  _airHooks.push(() => {
    const p = PALETTES[Math.floor(Math.random() * PALETTES.length)];
    wallMat.uniforms.uA.value.setHex(p[0]); wallMat.uniforms.uB.value.setHex(p[1]); wallMat.uniforms.uC.value.setHex(p[2]);
    bulbMode = Math.floor(Math.random() * 3);
  });
  const bulbOn = (i, t) => bulbMode === 0 ? (i + Math.floor(t * 12)) % 5 < 2
    : bulbMode === 1 ? i % 2 === Math.floor(t * 4) % 2
    : Math.abs(Math.sin(i * 12.9898 + Math.floor(t * 8) * 78.233) * 43758.5453) % 1 > 0.55;

  const tmp = V(0, 0, 0), dir = V(0, 0, 0), hit = V(0, 0, 0), cIdle = new THREE.Color(0x7A2A50), col = new THREE.Color();
  _anims.push(t => {
    const live = _air > 0.5;
    wallMat.uniforms.uT.value = t; wallMat.uniforms.uAir.value = _air;
    ledMat.color.copy(live ? col.setHSL((t * 0.08) % 1, 0.9, 0.6) : cIdle);
    towerMat.color.setHSL(live ? (t * 0.08 + 0.5) % 1 : 0.5, 0.8, 0.25 + _air * 0.35);
    for (let i = 0; i < bulbsPos.length; i++) bulbs.setColorAt(i, col.setHex(live ? (bulbOn(i, t) ? 0xFFE7A8 : 0x3A2E1E) : 0x8A7550));
    bulbs.instanceColor.needsUpdate = true;
    applause.set(live && Math.sin(t * 5) > -0.2);
    for (const h of heads) {
      h.piv.rotation.x = h.rx0 + _air * Math.sin(t * 0.8 + h.i) * 0.45;
      h.piv.rotation.z = _air * Math.sin(t * 0.6 + h.i * 1.7) * 0.55;
      const I = 0.15 + _air * 0.85;
      if (h.bm) h.bm.material.uniforms.uI.value = I;
      h.pool.material.uniforms.uI.value = I;
      h.piv.updateWorldMatrix(true, false);
      h.piv.getWorldPosition(tmp); dir.set(0, -1, 0).transformDirection(h.piv.matrixWorld);
      hit.copy(tmp).addScaledVector(dir, (SH + 0.02 - tmp.y) / dir.y);
      if (Math.abs(hit.x - PT.x) > 7 || Math.abs(hit.z - PT.z) > 4.5) hit.copy(tmp).addScaledVector(dir, (0.02 - tmp.y) / dir.y);
      h.pool.position.copy(g.worldToLocal(hit));
    }
  });
  return g;
}

// ── Le matériel et les gens du plateau ────────────────────────────────────────
function colorBars() {
  return tex(256, 160, (x, w, h) => {
    ['#C0C0C0', '#C0C000', '#00C0C0', '#00C000', '#C000C0', '#C00000', '#0000C0'].forEach((c, i) => { x.fillStyle = c; x.fillRect(i * w / 7, 0, w / 7 + 1, h * 0.7); });
    ['#0000C0', '#131313', '#C000C0', '#131313', '#00C0C0', '#131313', '#C0C0C0'].forEach((c, i) => { x.fillStyle = c; x.fillRect(i * w / 7, h * 0.7, w / 7 + 1, h * 0.08); });
    x.fillStyle = '#0A0A0A'; x.fillRect(0, h * 0.78, w, h * 0.22); x.fillStyle = '#FFFFFF'; x.fillRect(w * 0.12, h * 0.8, w * 0.18, h * 0.18);
  });
}
function camScreen(label, a, b) {
  return tex(256, 160, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, a); gr.addColorStop(1, b); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 2; x.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8);
    x.fillStyle = '#FFFFFF'; x.font = FONT(26); x.fillText(label, 14, h - 16);
    x.fillStyle = '#FF3B3B'; x.beginPath(); x.arc(w - 22, 22, 8, 0, Math.PI * 2); x.fill();
  });
}

function buildTVCamera() {
  const g = new THREE.Group(), D = L(DARK), G = L(0x3A3F4A);
  g.add(M(new THREE.CylinderGeometry(0.55, 0.6, 0.22, 20), D, 0, 0.22, 0));
  for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3; g.add(M(new THREE.SphereGeometry(0.1, 10, 8), D, Math.sin(a) * 0.55, 0.1, Math.cos(a) * 0.55)); }
  g.add(M(new THREE.CylinderGeometry(0.11, 0.13, 1.3, 12), L(0x8A90A0), 0, 0.95, 0));
  const head = new THREE.Group(); head.position.y = 1.7; g.add(head);
  head.add(M(new RoundedBoxGeometry(0.5, 0.48, 0.95, 2, 0.08), G));
  head.add(M(new THREE.CylinderGeometry(0.17, 0.2, 0.5, 18), D, 0, 0, 0.7, { x: Math.PI / 2 }));
  head.add(M(new THREE.CircleGeometry(0.15, 18), new THREE.MeshPhongMaterial({ color: 0x1A2A5A, shininess: 140, specular: 0xFFFFFF }), 0, 0, 0.96));
  head.add(M(new RoundedBoxGeometry(0.34, 0.26, 0.2, 2, 0.04), D, 0.1, 0.36, -0.3));
  head.add(M(new THREE.PlaneGeometry(0.26, 0.18), new THREE.MeshBasicMaterial({ map: colorBars() }), 0.1, 0.36, -0.41, { y: Math.PI }));
  for (const s of [-1, 1]) head.add(M(new THREE.CapsuleGeometry(0.03, 0.7, 4, 8), D, s * 0.3, -0.1, -0.75, { x: 1.2, z: s * 0.2 }));
  const tally = M(new THREE.SphereGeometry(0.06, 10, 8), B(0xFF3B3B), 0, 0.3, 0.42); head.add(tally);
  head.add(M(new THREE.BoxGeometry(0.02, 0.1, 0.5), B(0xFFD23F), 0.26, 0.1, 0.1));
  return { g, head, tally };
}

function buildGear() {
  const g = new THREE.Group();
  const aim = (obj, from, to) => { obj.rotation.y = Math.atan2(to.x - from.x, to.z - from.z); };

  // Trois caméras : deux sur la Prime Arena, une sur l'île ; un cadreur derrière la première.
  const cams = [];
  let op = null;
  [[V(8, 0, 4), V(11, 2.5, -9)], [V(18, 0, 4), V(14, 2.5, -9)], [V(-12, 0, 3.5), V(-13, 2, -6)]].forEach(([p, target], i) => {
    const c = buildTVCamera(); c.g.position.copy(p); aim(c.g, p, target); g.add(c.g); cams.push(c);
    circ(p.x, p.z, 0.75, 2.4);
    if (i) return;
    c.head.position.y = 1.58;
    op = buildCameraman(); op.g.position.set(0, 0, -1.2); c.g.add(op.g);
    op.armL.rotation.x = op.armR.rotation.x = -1.2; op.armL.rotation.z = -0.2; op.armR.rotation.z = 0.2;
    const back = V(Math.sin(c.g.rotation.y), 0, Math.cos(c.g.rotation.y)).multiplyScalar(-1.2).add(p);
    circ(back.x, back.z, 0.5, 2.2);
  });

  // La grue : bras qui balaie lentement le plateau.
  const jib = new THREE.Group(); jib.position.set(2.5, 0, -2.5); g.add(jib);
  for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3; jib.add(M(new THREE.BoxGeometry(0.12, 0.12, 1.6), L(DARK), Math.sin(a) * 0.7, 0.1, Math.cos(a) * 0.7, { y: a })); }
  jib.add(M(new THREE.CylinderGeometry(0.16, 0.22, 2.6, 12), L(0x8A90A0), 0, 1.3, 0));
  const arm = new THREE.Group(); arm.position.y = 2.7; jib.add(arm);
  arm.add(M(new THREE.BoxGeometry(0.22, 0.22, 9.5), L(0xFFD23F), 0, 0, 2.2));
  arm.add(M(new THREE.BoxGeometry(0.7, 0.7, 0.9), L(DARK), 0, -0.2, -2.6));
  const jc = buildTVCamera(); jc.g.children.slice(0, 5).forEach(o => { o.visible = false; }); jc.g.position.set(0, -1.85, 6.9); arm.add(jc.g);
  cams.push(jc);
  circ(2.5, -2.5, 1, 2.6);

  // Câbles au sol, de chaque caméra jusqu'au boîtier de scène.
  g.add(M(new RoundedBoxGeometry(1.2, 0.7, 0.8, 2, 0.08), L(0x2A2D36), 1, 0.35, 10));
  addBoxCollider(1, 10, 0.6, 0.4, 0.7);
  const cable = L(0x101014), to = V(1, 0.05, 10);
  for (const from of [V(8, 0, 4), V(18, 0, 4), V(-12, 0, 3.5), V(2.5, 0, -2.5)]) {
    const pts = [from.clone().setY(0.05)];
    for (let k = 1; k < 4; k++) { const p = from.clone().lerp(to, k / 4); p.x += (rnd() - 0.5) * 3; p.z += (rnd() - 0.5) * 2; p.y = 0.05; pts.push(p); }
    pts.push(to.clone());
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.045, 5), cable));
  }

  // Gradins vides et un spectateur solitaire (son popcorn).
  const ROWS = 5, Z0 = 12.4, DZ = 1.1, RISE = 0.45, seatsX = [];
  for (let k = 0; k < 22; k++) if (k !== 10 && k !== 11) seatsX.push(-10.5 + k);
  for (let i = 0; i < ROWS; i++) g.add(M(new THREE.BoxGeometry(24, (i + 1) * RISE, DZ), L(0x2A2632), 0, (i + 1) * RISE / 2, Z0 + i * DZ + DZ / 2));
  const seatParts = [new THREE.BoxGeometry(0.7, 0.18, 0.6).translate(0, 0.42, 0), new THREE.BoxGeometry(0.7, 0.75, 0.12).translate(0, 0.75, 0.3)];
  const seats = new THREE.InstancedMesh(mergeGeometries(seatParts), L(0xB8263C), ROWS * seatsX.length);
  seatParts.forEach(p => p.dispose());
  let n = 0; for (let i = 0; i < ROWS; i++) for (const sx of seatsX) setM(seats, n++, V(sx, (i + 1) * RISE, Z0 + i * DZ + DZ / 2), V(1, 1, 1));
  g.add(seats);
  const fan = buildDroid(0xFF8A3D, 0xFFD23F); fan.legs.visible = false; fan.g.position.set(4.5, 3 * RISE + 0.15, Z0 + 2 * DZ + DZ / 2 - 0.05); fan.g.rotation.y = Math.PI; g.add(fan.g);
  const popTex = tex(64, 64, (x, w, h) => { for (let i = 0; i < 6; i++) { x.fillStyle = i % 2 ? '#FFFFFF' : '#E2453B'; x.fillRect(i * w / 6, 0, w / 6, h); } });
  const pop = new THREE.Group(); pop.position.set(0, -0.5, 0.1); fan.armL.add(pop);
  pop.add(M(new THREE.CylinderGeometry(0.16, 0.12, 0.32, 12), new THREE.MeshLambertMaterial({ map: popTex })));
  for (let k = 0; k < 7; k++) pop.add(M(new THREE.SphereGeometry(0.06, 6, 5), L(0xFFF3C4), (rnd() - 0.5) * 0.2, 0.18 + rnd() * 0.05, (rnd() - 0.5) * 0.2));
  fan.armL.rotation.x = -0.9;

  // La régie, vitrée, en hauteur contre le mur : la réalisatrice de dos devant son mur d'écrans.
  const reg = new THREE.Group(); reg.position.set(27.5, 0, 7); g.add(reg);
  const RY = 4.5, frame = L(0x2A2D36);
  reg.add(M(new THREE.BoxGeometry(7, 0.35, 8), frame, 0, RY, 0));
  for (const [lx, lz] of [[-3.3, -3.8], [-3.3, 3.8], [3.3, -3.8], [3.3, 3.8]]) {
    reg.add(M(new THREE.CylinderGeometry(0.15, 0.15, RY, 8), L(0x4A4E5C), lx, RY / 2, lz));
    circ(27.5 + lx, 7 + lz, 0.3);
  }
  for (const s of [-1, 1]) reg.add(M(new THREE.BoxGeometry(7, 3.4, 0.2), frame, 0, RY + 1.85, s * 3.95));
  reg.add(M(new THREE.BoxGeometry(7, 0.3, 8.1), frame, 0, RY + 3.6, 0));
  reg.add(M(new THREE.BoxGeometry(0.2, 0.9, 8), frame, -3.45, RY + 0.6, 0));
  reg.add(M(new THREE.PlaneGeometry(8, 2.4), new THREE.MeshPhongMaterial({ color: 0x8FD8FF, transparent: true, opacity: 0.22, shininess: 140, specular: 0xFFFFFF, side: THREE.DoubleSide, depthWrite: false }), -3.45, RY + 2.25, 0, { y: -Math.PI / 2 }));
  for (let k = -2; k <= 2; k++) reg.add(M(new THREE.BoxGeometry(0.15, 2.5, 0.12), frame, -3.45, RY + 2.25, k * 2));
  reg.add(M(new THREE.BoxGeometry(1.2, 0.9, 6), L(0x3A3F4A), 0.6, RY + 0.62, 0));
  const btn = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.04, 0.09), B(0xFFFFFF), 60);
  const BTN_COLS = [0xFF3B3B, 0x2FD0C8, 0xFFD23F, 0x7CFF8A, 0xFFFFFF].map(c => new THREE.Color(c));
  for (let i = 0; i < 60; i++) { setM(btn, i, V(0.27 + (i % 4) * 0.22, RY + 1.08, -2.7 + Math.floor(i / 4) * 0.36), V(1, 1, 1)); btn.setColorAt(i, BTN_COLS[Math.floor(rnd() * 5)]); }
  reg.add(btn);
  // Mur d'écrans : mire, caméras, et l'horloge du direct
  const clock = tex(256, 160, () => {});
  const drawClock = s => {
    const x = clock.image.getContext('2d'), w = 256, h = 160;
    x.fillStyle = '#05060A'; x.fillRect(0, 0, w, h);
    x.fillStyle = _air > 0.5 ? '#FF3B3B' : '#7CFF8A'; x.font = FONT(22); x.textAlign = 'center';
    x.fillText(_air > 0.5 ? T.signs.live : T.signs.rehearsal, w / 2, 42);
    x.font = '600 38px ui-monospace, Menlo, monospace'; x.fillStyle = '#FFFFFF'; x.fillText(s, w / 2, 104);
    clock.needsUpdate = true;
  };
  const [sc1, sc2, sc3, scJib, scPgm] = T.signs.screens;
  [colorBars(), camScreen(sc1, '#FF4F8B', '#FFB347'), camScreen(sc2, '#3B2A7A', '#FF4F8B'), camScreen(sc3, '#2FD0C8', '#FFD23F'), clock, camScreen(scJib, '#1A1F3D', '#2FD0C8')].forEach((t, i) => {
    const sx = (i % 3 - 1) * 1.6, sy = RY + 2.9 - Math.floor(i / 3) * 1.05;
    reg.add(M(new THREE.BoxGeometry(0.12, 0.98, 1.5), L(0x111116), 1.95, sy, sx));
    reg.add(M(new THREE.PlaneGeometry(1.38, 0.86), new THREE.MeshBasicMaterial({ map: t }), 1.88, sy, sx, { y: -Math.PI / 2 }));
  });
  const realiz = buildDroid(0x7A56C9, 0x5FF2E0); realiz.legs.visible = false; realiz.g.position.set(-0.9, RY + 0.05, 0.6); realiz.g.rotation.y = Math.PI / 2; reg.add(realiz.g);
  realiz.armL.rotation.x = realiz.armR.rotation.x = -1.1;
  reg.add(M(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 12), L(DARK), -0.9, RY + 0.42, 0.6));
  for (let k = 0; k < 9; k++) { const hh = (k + 1) * 0.5; reg.add(M(new THREE.BoxGeometry(0.62, hh, 1.2), L(0x34363F), -3 + k * 0.6, hh / 2, 4.7)); }
  addBoxCollider(26.9, 11.7, 2.75, 0.62);
  const onAir = buildSign(T.signs.onAir, '#FF3B3B', 2.8); onAir.m.position.set(-3.62, RY + 4.25, 0); onAir.m.rotation.y = -Math.PI / 2; reg.add(onAir.m);

  // Retours plateau sur pieds, devant l'estrade
  for (const [mx, mz, ry] of [[5.2, -1.2, 2.6], [20.8, -1.2, -2.6]]) {
    const m = new THREE.Group(); m.position.set(mx, 0, mz); m.rotation.y = ry; g.add(m);
    m.add(M(new THREE.CylinderGeometry(0.4, 0.45, 0.1, 14), L(DARK), 0, 0.05, 0));
    m.add(M(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 8), L(0x8A90A0), 0, 0.65, 0));
    m.add(M(new RoundedBoxGeometry(1.5, 1, 0.25, 2, 0.06), L(0x111116), 0, 1.6, 0));
    m.add(M(new THREE.PlaneGeometry(1.36, 0.86), new THREE.MeshBasicMaterial({ map: camScreen(scPgm, '#FF4F8B', '#2FD0C8') }), 0, 1.6, 0.13));
    circ(mx, mz, 0.5, 2.2);
  }

  // L'envers du décor : caisses de transport, nuages en carton en attente.
  const CASES = [[-24, 0.6, -20, 2, 1.2, 1.2], [-24, 1.6, -20, 1.6, 0.8, 1], [-20.5, 0.5, -21.5, 1.4, 1, 1], [-6, 0.45, -21, 1.8, 0.9, 1.1], [-3.8, 0.45, -21, 1.8, 0.9, 1.1],
    [29, 0.5, -18, 1.6, 1, 1.2], [29, 0.5, -15.8, 1.6, 1, 1.2], [29, 1.4, -17, 1.4, 0.8, 1], [-29, 0.5, 4, 1.4, 1, 2], [24, 0.45, 18, 2, 0.9, 1.2]];
  const cases = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.06), L(0x1C1D24), CASES.length);
  CASES.forEach(([x, y, z, w, h, d], i) => { setM(cases, i, V(x, y, z), V(w, h, d)); if (y - h / 2 < 0.1) addBoxCollider(x, z, w / 2, d / 2, y + h / 2 + 0.6); });
  g.add(cases);
  const cloudTex = tex(512, 256, (x, w, h) => { x.fillStyle = '#FF9BC0'; [[0.5, 0.6, 0.3], [0.28, 0.66, 0.2], [0.72, 0.64, 0.22], [0.42, 0.42, 0.2], [0.6, 0.4, 0.17]].forEach(([a, b, r]) => { x.beginPath(); x.arc(w * a, h * b, h * r * 1.4, 0, Math.PI * 2); x.fill(); }); });
  const cloudMat = new THREE.MeshBasicMaterial({ map: cloudTex, alphaTest: 0.5, color: 0xCCCCCC, side: THREE.DoubleSide });
  for (const [cx, cz, s] of [[-17, -22.6, 4], [-12, -23, 3]]) g.add(M(new THREE.PlaneGeometry(s * 2, s), cloudMat, cx, s / 2 + 0.2, cz, { x: -0.12 }));

  // Le balayeur, qui fait le tour entre les deux décors.
  const sweeper = buildDroid(0x3FA9F5, 0xFFD23F); g.add(sweeper.g);
  const broom = new THREE.Group(); broom.position.set(0.15, 0.95, 0.35); broom.rotation.x = -0.5; sweeper.g.add(broom);
  broom.add(M(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), L(0xA8794A), 0, -0.5, 0));
  broom.add(M(new THREE.BoxGeometry(0.6, 0.14, 0.16), L(0xE3B556), 0, -1.05, 0));
  sweeper.armL.rotation.x = sweeper.armR.rotation.x = -0.75;

  // Le perchiste, sur l'estrade, la perche au-dessus de la table.
  const boomer = buildDroid(CREAM, 0xFF3B3B); boomer.g.position.set(PT.x + 6.2, SH, PT.z + 0.8); boomer.g.rotation.y = Math.atan2(-3.8, -2.3); g.add(boomer.g);
  boomer.armL.rotation.x = boomer.armR.rotation.x = -2.2;
  const pole = new THREE.Group(); pole.position.set(0, 2.1, 0.25); pole.rotation.x = -0.4; boomer.g.add(pole);
  pole.add(M(new THREE.CylinderGeometry(0.03, 0.03, 4.4, 6), L(0x8A90A0), 0, 0, 2.0, { x: Math.PI / 2 }));
  pole.add(M(new THREE.CapsuleGeometry(0.15, 0.4, 6, 12), L(0x6F6A78), 0, -0.15, 4.25, { x: Math.PI / 2 }));
  circ(PT.x + 6.2, PT.z + 0.8, 0.45, SH + 2);

  let clockAcc = 0, frames = 0, secs = 0;
  drawClock('20:58:00:00');
  _anims.push((t, dt) => {
    const on = _air > 0.5;
    cams.forEach((c, i) => { c.tally.visible = on && (i !== 2 || Math.sin(t * 0.7) > 0); });
    cams[0].head.rotation.y = Math.sin(t * 0.4) * 0.08; cams[1].head.rotation.y = Math.sin(t * 0.33 + 1) * 0.1;
    op.head.rotation.y = Math.sin(t * 0.4) * 0.08;
    op.head.position.y = 1.5 + Math.abs(Math.sin(t * (on ? 4.2 : 2))) * 0.035;
    op.iris.scale.setScalar(1 + Math.sin(t * 3) * 0.18); op.rec.visible = on && Math.sin(t * 4) > 0;
    arm.rotation.y = -0.9 + Math.sin(t * 0.22) * 0.75; arm.rotation.x = Math.sin(t * 0.31) * 0.12;
    jc.g.rotation.x = -arm.rotation.x;
    onAir.set(on);
    const s = t * 0.18;
    sweeper.g.position.set(-1 + Math.cos(s) * 7, Math.abs(Math.sin(t * 6)) * 0.04, 6.5 + Math.sin(s) * 2.2);
    sweeper.g.rotation.y = Math.atan2(-Math.sin(s) * 7, Math.cos(s) * 2.2);
    broom.rotation.z = Math.sin(t * 4) * 0.35;
    fan.armR.rotation.x = -1.9 + Math.sin(t * 1.7) * 0.35; fan.head.rotation.x = 0.1 + Math.sin(t * 1.7) * 0.05;
    realiz.head.rotation.y = Math.sin(t * 0.6) * 0.5;
    pole.rotation.y = Math.sin(t * 0.5) * 0.12;
    clockAcc += dt;
    if (clockAcc > 0.1) {
      clockAcc = 0; frames = (frames + 3) % 25; if (frames < 3) secs++;
      drawClock(`20:${String((58 + Math.floor(secs / 60)) % 60).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}:${String(frames).padStart(2, '0')}`);
    }
  });
  return g;
}

// Le coin de la machine à capsules, près de la porte : un tapis à la spirale, une enseigne, sa lumière rose.
const CAPS = [-25, 13];
function buildCapsuleCorner() {
  const g = new THREE.Group(); g.position.set(CAPS[0], 0, CAPS[1]);
  const rug = tex(512, 512, (x, w) => {
    x.translate(w / 2, w / 2); x.fillStyle = '#2A1840'; x.beginPath(); x.arc(0, 0, w / 2, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#7A56C9'; x.lineWidth = 22; x.lineCap = 'round';
    for (let a = 0; a < 3; a++) {
      x.save(); x.rotate(a * Math.PI * 2 / 3); x.beginPath();
      for (let i = 0; i <= 60; i++) { const t = i / 60, ang = t * Math.PI * 1.3, r = w * (0.04 + t * 0.42); i ? x.lineTo(Math.cos(ang) * r, Math.sin(ang) * r) : x.moveTo(Math.cos(ang) * r, Math.sin(ang) * r); }
      x.stroke(); x.restore();
    }
    x.strokeStyle = '#FF4F8B'; x.lineWidth = 10; x.beginPath(); x.arc(0, 0, w / 2 - 10, 0, Math.PI * 2); x.stroke();
  });
  g.add(M(new THREE.CircleGeometry(2.6, 40), new THREE.MeshLambertMaterial({ map: rug }), 0, 0.015, 0, { x: -Math.PI / 2 }));
  const sign = new THREE.Group(); sign.position.set(2.2, 0, -1.4); sign.rotation.y = 1.2; g.add(sign);
  sign.add(M(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 8), L(DARK), 0, 1.6, 0));
  const st = tex(512, 160, (x, w, h) => {
    x.fillStyle = '#1E0F2E'; x.beginPath(); x.roundRect(6, 6, w - 12, h - 12, 40); x.fill(); x.strokeStyle = '#5FF2E0'; x.lineWidth = 8; x.stroke();
    x.font = FONT(64); x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = '#FF4F8B'; x.shadowBlur = 20; x.fillStyle = '#FFE3F0'; x.fillText(T.signs.capsules, w / 2, h / 2 + 4);
  });
  sign.add(M(new THREE.PlaneGeometry(2.4, 0.75), new THREE.MeshBasicMaterial({ map: st, transparent: true, side: THREE.DoubleSide }), 0, 3.4, 0));
  circ(CAPS[0] + 2.2, CAPS[1] - 1.4, 0.2, 3.5);
  if (!isLite()) g.add(M(BEAM_GEO(12.5), beamMat(0xFF7FD0), 0, 13, 0));
  const pool = new THREE.Mesh(POOL_GEO(), poolMat(0xFF7FD0)); pool.position.y = 0.025; pool.scale.setScalar(2.4); pool.material.uniforms.uI.value = 0.8; g.add(pool);
  return g;
}

// ── Le présentateur et les émissions ──────────────────────────────────────────
const HOST_POS = new THREE.Vector3(13, SH, -3.9);
let _launchT = 0, _launchId = null;

function _lobbyTexts() {
  const missions = { ...IS.missions };
  for (const id of PLATEAU_IDS) missions[id] = { ...IS.missions[id], freq: T.programs[id].chan, line: T.programs[id].line };
  return { ...T.lobby, missions };
}
// Portrait du lobby : le présentateur en grand, qui parle, le micro à la poitrine (vu de face, il cachait l'écran).
function _hostPortrait() {
  const h = buildHost();
  h.g.scale.setScalar(2.5);
  return { g: h.g, tick: t => { h.pose(t, true); h.armR.rotation.x = -1.15 + Math.sin(t * 2.6) * 0.08; } };
}
function _openLobby() {
  openRadioLobby(_announce, { ids: PLATEAU_IDS, isOpen: isMissionOpen, portrait: _hostPortrait, texts: _lobbyTexts() });
}

// Le présentateur annonce l'émission (le plateau passe à l'antenne), puis on part sur son décor.
function _announce(id) {
  if (_launchId != null) return;
  _launchId = id; _launchT = 1.9;
  _setAir(true); _nextFlip = 30;
  setPlayerFrozen(true);
  _hint ??= makeWorldHint(() => HOST_POS.clone().setY(SH + 3.2));
  _hint.setText(T.announce(IS.missions[id].name)); _hint.show();
}
function _go(id) {
  const level = MISSIONS[id].level, to = lv => { setPendingMission(id); window._loadLevel(lv); };
  if (level === 'arena') playAbduction(() => to(LV.ARENA));
  else if (level === 'glacier') playTimeTravel(() => to(LV.GLACIER));
  else if (level === 'dungeon') playCartridge(() => to(LV.DUNGEON));
  else if (level === 'testbed') to(LV.TESTBED);
  else to(LV.ISLAND);   // Les totems, Le grand large : sur le terrain de l'île (levels/island.js, updateIslandProgram)
}

// Fin d'une émission (arène, glacier, donjon, île, banc d'essai) : retour devant le présentateur, lobby rouvert.
export function returnToPlateau() {
  _fromProgram = true;
  return window._loadLevel(LV.PLATEAU);
}

// ── Arrivée : la vue d'ensemble au-dessus du grill, puis la caméra plonge derrière la sonde ──
const INTRO_HOLD = 1.6, INTRO_DUR = 4.4;
const I_A = new THREE.Vector3(0, 34, 46), I_TA = new THREE.Vector3(0, 1, -4), _look = new THREE.Vector3();
function _hurry() { if (_intro && _intro.t > 0.4) _intro.fast = true; }
function _startIntro() {
  const rest = snapCameraRestPose();
  const c = I_A.clone().lerp(rest.pos, 0.5).setY(21);
  _intro = { t: 0, fast: false, rest, c };
  setPlayerFrozen(true);
  window.addEventListener('keydown', _hurry);
  window.addEventListener('pointerdown', _hurry);
  setCameraDirector(dt => {
    if (!isLevelLoading()) _intro.t += dt * (_intro.fast ? 4 : 1);
    const k = Math.min(1, Math.max(0, (_intro.t - INTRO_HOLD) / INTRO_DUR));
    const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2, u = 1 - e;
    camera.position.set(0, 0, 0).addScaledVector(I_A, u * u).addScaledVector(_intro.c, 2 * u * e).addScaledVector(_intro.rest.pos, e * e);
    camera.lookAt(_look.lerpVectors(I_TA, _intro.rest.look, e));
    if (k >= 1) { _endIntro(); queueTour(LV.PLATEAU); }
  });
}
function _endIntro() {
  if (!_intro) return;
  _intro = null;
  window.removeEventListener('keydown', _hurry);
  window.removeEventListener('pointerdown', _hurry);
  setCameraDirector(null);
  setPlayerFrozen(false);
}

// ── Cycle du niveau ───────────────────────────────────────────────────────────
export function load() {
  rnd = mulberry(2222);
  _anims = []; _airHooks = []; _air = _airTarget = 1; _nextFlip = 9; _t = 0;
  _arrived = false; _launchId = null;
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });
  // Un intérieur : pas de soleil ni de nuages, un ciel presque noir au-dessus du grill.
  sun.color.setHex(0xFFF0DC); sun.position.set(-10, 30, 20);
  ambLight.color.setHex(0x6A6488); hemiLight.color.setHex(0x9AA3C8); hemiLight.groundColor.setHex(0x2A2018);
  skyMat.uniforms.topColor.value.setHex(0x030206);
  skyMat.uniforms.midColor.value.setHex(0x07060B);
  skyMat.uniforms.botColor.value.setHex(0x0B0A12);
  starsMat.opacity = 0;
  sunDisc.visible = false; sunHalo.visible = false;
  clouds.forEach(c => { c.visible = false; });
  renderer.setClearColor(0x07060B, 1);

  _root = new THREE.Group();
  _root.add(buildHangar(), buildExotic(), buildPrime(), buildGear(), buildCapsuleCorner());
  _host = buildHost(); _host.g.scale.setScalar(1.1); _host.g.position.copy(HOST_POS); _root.add(_host.g);
  scene.add(_root);
  npcs.push({ mesh: _host.g, name: T.hostName, who: 'presentateur', lines: [], lineIndex: 0, type: 'static', visible: true, hitR: 0.7,
    gameModule: null, raceState: null, pacteState: null, customOpen: _openLobby });
  makeCapsuleMachine(CAPS[0], CAPS[1], 0, 1.6);
  // Le mécano n'apparaît qu'une fois rencontré à l'océan, où il entre dans l'histoire.
  if (hasMetMecano()) _mecano = makeMecano({ cx: 0, cz: 5, minR: 25.2, maxR: 26.2, allowed: (x, z) => x < -23 && z > 1 && z < 9 });
}

// Visite guidée (cinematics/tour.js), à la fin de la plongée d'arrivée.
export function tour() {
  const V = T.visite;
  return [
    _host   && { obj: _host.g, h: 2, d: 9, ...V.host },
    { at: new THREE.Vector3(CAPS[0], 0, CAPS[1]), h: 1.4, d: 7, ...V.capsules },
    _mecano && { obj: _mecano.npc.mesh, h: 1.4, ...V.mecano },
  ].filter(Boolean);
}

export function unload() {
  _endIntro();
  closeRadioLobby();
  if (_launchId != null) setPlayerFrozen(false);
  _launchId = null;
  _hint?.dispose(); _hint = null;
  disposeCapsuleMachine();
  if (_mecano) { _mecano.dispose(); _mecano = null; }
  if (_root) {
    _root.traverse(o => {
      o.geometry?.dispose();
      for (const m of [].concat(o.material ?? [])) { m.map?.dispose(); m.dispose(); }
      o.userData.extraTex?.forEach(t => t.dispose());
    });
    scene.remove(_root); _root = null;
  }
  _host = null; _anims = []; _airHooks = [];
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  sunDisc.visible = true; sunHalo.visible = true;
  clouds.forEach(c => { c.visible = true; });
}

// main.js, chaque image sur le plateau.
export function updatePlateau(dt) {
  if (!_root) return;
  _t += dt;
  if (!_arrived) {
    _arrived = true;
    if (_fromProgram) {
      // Retour d'une émission : devant le présentateur, sur les marches de l'estrade.
      const x = HOST_POS.x, z = PT.z + 5.4;
      getPlayer().position.set(x, heightFn(x, z), z);
      snapCamera(0);
    } else _startIntro();
  }
  if (_fromProgram && !isLevelLoading()) { _fromProgram = false; _openLobby(); }

  // Antenne ou répétition : le plateau bascule tout seul, au hasard.
  if (_launchId == null && (_nextFlip -= dt) <= 0) {
    _setAir(_airTarget < 0.5);
    _nextFlip = _airTarget > 0.5 ? 10 + Math.random() * 12 : 5 + Math.random() * 6;
  }
  _air += (_airTarget - _air) * Math.min(1, dt * 3);
  hemiLight.intensity = 0.95 - _air * 0.5; sun.intensity = 0.8 - _air * 0.45; ambLight.intensity = 0.15;

  _host.pose(_t, _air > 0.5);
  _host.g.rotation.y = Math.sin(_t * 0.4) * 0.15;
  _host.g.position.y = SH + (_air > 0.5 ? Math.abs(Math.sin(_t * 4.2)) * 0.05 : 0);
  for (const a of _anims) a(_t, dt);

  if (_launchId > 0 && (_launchT -= dt) <= 0) {
    const id = _launchId;
    _hint?.hide();
    setPlayerFrozen(false);
    _launchId = -1;   // ni rebascule ni seconde annonce pendant la cinématique de départ
    _go(id);
  }
}
