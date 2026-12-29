import * as THREE from 'three';
import { rand, randStream, rr, isFreeSpot, occupiedPositions, scene, camera, terrainMesh_, lerp, registerExclusionZone, enableShadows } from '../world.js';
import { isLite } from '../quality.js';
import { makeTree } from '../objects.js';
import { scatterGrass, scatterFerns, scatterRocks } from '../vegetation.js';
import { dayTime, CYCLE, skyMat, sun, sunSpriteMat, haloSpriteMat, starsMat } from '../sky.js';
import { npcs, makeRedBall, openDialogueRaw, closeDialogue, scheduleAutoClose } from '../npc.js';
import { addData, unlockLevel, isSonarCollected, markSonarCollected } from '../idle.js';
import { addCircleCollider } from '../collision.js';
import { announceTravel } from '../worldMap.js';
import { currentLevel, getLevelSeed } from '../levelManager.js';
import { save, isExplorationMode } from '../saveManager.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { initPhotoZone, disposePhotoZone, countInFrame, viewPitch, isPhotoUnlocked, grantCamera } from '../minigames/photo.js';
import { playOpticModule, stopOpticModule } from '../minigames/opticModule.js';
import { makeWanderingVicieux } from '../vicieux.js';
import { getPlayer, snapCamera, setPlayerFrozen } from '../player.js';
import { makeMonolith, removeVestige, readStele, setSteleHidden } from '../vestiges.js';
import { makeDirector } from '../director.js';
import { makeJukebox } from '../jukebox.js';
import { makeMecano } from '../mecano.js';
import { startRain, stopRain, isRaining, suspendRain } from '../rain.js';
import { setMeteo } from '../inventory.js';
import { mountainRains, getMountainWeather, RAIN_STOPPED } from '../calendar.js';
import { setPendingMission, getIslandShooterRecord } from '../minigames/islandShooter/index.js';
import { openRadioLobby } from '../minigames/islandShooter/lobby.js';
import { queueStationSun } from '../cinematics/stationSun.js';
import { hollowTree } from './forestLook.js';
import { dressMountains, undressMountains, setMountainsLookPast, walkHeight, findSpawn, matchRainSky, finishMountainsLook } from './mountainsLook.js';
import { queueMountainsMonolith } from '../cinematics/monolithMountains.js';
import { makeCrackTexture } from '../cinematics/sourceAd.js';
import * as race from '../minigames/race.js';
import { DIALOGUES, MONOLOGUES, VESTIGES, RELEVE, STATION } from '../dialogues.js';
import { LV, storyNext } from '../levelIds.js';

// Relevé terminé (panorama) → débloque le niveau suivant de l'histoire (STORY_ORDER), et la
// sonde remarque la station dans les nuages : sa porte s'allume.
function _onReleveComplete() {
  unlockLevel(storyNext(LV.MOUNTAINS));
  announceTravel(storyNext(LV.MOUNTAINS));
  triggerMonologue(MONOLOGUES.l3_station, 'l3_station');
  _refreshDoor();
  _refreshElder();
  save(currentLevel);
}

// Vieillard : il raconte le Vicieux ; la porte de la station allumée, il parle de la pluie ; le
// fantôme photographié, il le reconnaît ; la pluie arrêtée, il n'en revient pas. Les répliques
// tournent en boucle.
function _refreshElder() {
  if (!_elderNPC) return;
  const lines = isSonarCollected(RAIN_STOPPED) ? DIALOGUES.l3_vieillard_soleil
    : isSonarCollected('releve:fantome') ? DIALOGUES.l3_vieillard_photo
    : _doorActive() ? DIALOGUES.l3_vieillard_station : null;
  if (!lines || _elderNPC.lines === lines) return;
  _elderNPC.lines = lines;
  _elderNPC.lineIndex = 0;
}

// ── STATION MÉTÉO — Pluie infinie (mission 7 du mode de tir) ──────────────────
// La tour qui ensemence les nuages de spores depuis la sécheresse : c'est elle qui fait pleuvoir
// sur la montagne. Sa porte s'allume au cliché panorama du relevé (en exploration : tout de suite) et
// ouvre un panneau façon lobby de la radio, une seule tuile ; la mission se joue à l'intérieur
// (levels/station.js) et on ressort ici au bilan. Première victoire : cinématique, la pluie
// s'arrête pour de bon (RAIN_STOPPED), le Parapluie apparaît chez le mécano.
const STATION_MISSION = 7;
const TOWER_H = 40, SHAFT_R = 4.4;
const _doorActive = () => isSonarCollected('releve:panorama') || isExplorationMode();

// Le pied de la tour : sur les hauteurs (là où il ne pousse pas d'arbre), le plus plat possible,
// loin des arbres, des vestiges et du vieillard. Balayage fixe, sans tirage : la graine du niveau
// ne bouge pas.
function _stationSpot() {
  let best = null;
  for (let r = 22; r <= 42; r += 2) for (let k = 0; k < 36; k++) {
    const a = k / 36 * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (!isFreeSpot(x, z, 9) || Math.hypot(x - 18, z - 12) < 10) continue;
    if (_treeObjects.some(o => Math.hypot(o.position.x - x, o.position.z - z) < 7)) continue;
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < 12; j++) {
      const h = H3(x + Math.sin(j / 12 * Math.PI * 2) * 6, z + Math.cos(j / 12 * Math.PI * 2) * 6);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    const score = Math.min(lo, 4) - 2 * (hi - lo);
    if (!best || score > best.score) best = { x, z, y: lo, score };
  }
  return best ?? { x: 0, z: -30, y: H3(0, -30) };
}

// Tour usée, bandes de rouille, quelques fenêtres allumées ; au sommet, la turbine du Cœur (même
// dessin que le boss) prise dans un col de nuages. done : la station est arrêtée (plus de nuages,
// turbine immobile, hublot éteint). La porte regarde le centre de l'île.
function _buildStation(spot, done) {
  const g = new THREE.Group(), lam = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  add(new THREE.CylinderGeometry(6, 6.6, 2.4, 24), lam(0x7A7F86), 0, -0.95, 0);
  add(new THREE.CylinderGeometry(3.3, SHAFT_R, TOWER_H, 24), lam(0x6E7E8C), 0, TOWER_H / 2, 0);
  for (let k = 1; k <= 5; k++) {
    const y = k * TOWER_H / 6, r = SHAFT_R - (SHAFT_R - 3.3) * y / TOWER_H;
    add(new THREE.TorusGeometry(r + 0.05, 0.22, 6, 32), lam(k % 2 ? 0x9A5530 : 0x56657A), 0, y, 0).rotation.x = Math.PI / 2;
  }
  const lit = new THREE.MeshBasicMaterial({ color: 0xFFE14A });
  for (const [y, a] of [[9, 0.3], [15, -0.5], [22, 0.9], [28, 0.1], [33, -0.8]]) {
    const r = SHAFT_R - (SHAFT_R - 3.3) * y / TOWER_H + 0.02;
    add(new THREE.BoxGeometry(0.7, 1.1, 0.1), lit, Math.sin(a) * r, y, Math.cos(a) * r).rotation.y = a;
  }
  const top = TOWER_H;
  add(new THREE.CylinderGeometry(4.6, 3.6, 3, 24), lam(0x56657A), 0, top + 1.5, 0);
  const glass = add(new THREE.CylinderGeometry(4.2, 4.2, 1.8, 32, 1, true), new THREE.MeshBasicMaterial({ color: done ? 0x3A4250 : 0x8FE3FF, side: THREE.DoubleSide }), 0, top + 3.9, 0);
  add(new THREE.CylinderGeometry(4.4, 4.4, 1.2, 24), lam(0x56657A), 0, top + 5.4, 0);
  add(new THREE.TorusGeometry(4.1, 0.3, 8, 32), lam(0x8E96A3), 0, top + 6.1, 0).rotation.x = Math.PI / 2;
  const blades = new THREE.Group(); blades.position.y = top + 6.1; g.add(blades);
  for (let k = 0; k < 9; k++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 3.4), lam(0x8E96A3));
    const a = k / 9 * Math.PI * 2;
    b.position.set(Math.sin(a) * 1.9, 0, Math.cos(a) * 1.9); b.rotation.set(0.35, a, 0); blades.add(b);
  }
  // Col de nuages autour du sommet : la tour « dans les nuages » ; ils s'écartent à la première victoire,
  // puis suivent le temps choisi au pupitre.
  const puffs = [];
  for (let k = 0; k < 11; k++) {
    const a = k / 11 * Math.PI * 2 + (k % 2) * 0.3, r = 6 + (k % 3) * 2.2, y = top - 4 + (k % 4) * 2.6;
    const m = add(new THREE.IcosahedronGeometry(4 + (k % 3) * 1.6, 1), new THREE.MeshLambertMaterial({ color: 0xC4CAD6, transparent: true, opacity: 0.88, flatShading: true }),
      Math.sin(a) * r, y, Math.cos(a) * r);
    m.scale.y = 0.6;
    puffs.push({ m, a, r, y });
  }
  // Porte : face au centre de l'île, voyant au-dessus (rouge éteint tant qu'elle est fermée).
  const yaw = Math.atan2(-spot.x, -spot.z);
  const door = new THREE.Group(); door.position.set(Math.sin(yaw) * (SHAFT_R - 0.15), 0, Math.cos(yaw) * (SHAFT_R - 0.15)); door.rotation.y = yaw; g.add(door);
  const part = (geo, mat, y, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(0, y, z); door.add(m); return m; };
  part(new THREE.BoxGeometry(3.4, 4.4, 0.7), lam(0x2C3340), 2.2);
  part(new THREE.BoxGeometry(2.5, 3.5, 0.2), lam(0x3E4A5C), 1.75, 0.3);
  part(new THREE.BoxGeometry(2.5, 0.12, 0.05), lam(0xF0BE2C), 2.6, 0.42);
  const lamp = part(new THREE.SphereGeometry(0.32, 14, 10), new THREE.MeshBasicMaterial({ color: 0x5A2A2A }), 4.75, 0.25);
  g.position.set(spot.x, spot.y, spot.z);
  enableShadows(g);
  scene.add(g);
  let spin = 1, cover = 0;
  const T = {
    g, door, base: new THREE.Vector3(spot.x, spot.y, spot.z), height: TOWER_H + 6,
    front: { x: spot.x + Math.sin(yaw) * (SHAFT_R + 3.2), z: spot.z + Math.cos(yaw) * (SHAFT_R + 3.2) }, yaw,
    openClouds(u) {
      cover = u;
      spin = 1 - u;
      glass.material.color.setHex(0x8FE3FF).lerp(new THREE.Color(0x3A4250), u);
      for (const p of puffs) {
        p.m.position.set(Math.sin(p.a) * p.r * (1 + u * 3), p.y + u * 6, Math.cos(p.a) * p.r * (1 + u * 3));
        p.m.material.opacity = 0.88 * (1 - u);
        p.m.visible = u < 1;
      }
    },
    // w : temps choisi au pupitre (null tant que le Cœur tourne) ; le col de nuages s'y règle en douceur.
    tick(dt, t, active, w) {
      if (w) {
        const to = w === 'soleil' ? 1 : w === 'brume' ? 0.55 : 0;
        if (cover !== to) T.openClouds(to > cover ? Math.min(to, cover + dt * 0.2) : Math.max(to, cover - dt * 0.2));
      }
      blades.rotation.y += dt * 3 * spin * (w === 'orage' ? 2.5 : 1);
      lamp.material.color.setHex(active ? (Math.sin(t * 4) > 0 ? 0x8FE3FF : 0x3A8AA8) : 0x5A2A2A);
    },
  };
  T.openClouds(done ? 1 : 0);
  return T;
}

function _refreshDoor() {
  if (!_doorNPC) return;
  _doorNPC.customOpen = _doorActive() ? _openStationLobby : null;
  if (_pupitre) _pupitre.npc.customOpen = isSonarCollected(RAIN_STOPPED) ? _openPupitre : null;
}

// ── DOCK MÉTÉO (ex-pupitre) ──────────────────────────────────────────────────
// À côté de la porte, tourné vers l'extérieur : verrouillé tant que le Cœur tourne (écran rouge),
// puis on y choisit le temps de la montagne (calendar.js, getMountainWeather). Un bouton par temps, celui
// en cours allumé ; l'anémomètre tourne avec le vent.
const METEO_COL = { soleil: 0xFFD23F, pluie: 0x4FA3F7, brume: 0xD8E0E8, orage: 0xA070FF };
const _SUB   = `font:200 15px/1.8 'Helvetica Neue',sans-serif;color:rgba(255,255,255,.5);letter-spacing:.06em;margin-bottom:14px;text-align:center`;
const _BTN   = `background:rgba(255,255,255,.05);color:rgba(255,248,235,.85);border:1px solid rgba(255,255,255,.18);padding:9px 20px;cursor:pointer;font:200 17px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em;border-radius:1px`;
const _GHOST = `background:none;border:none;color:rgba(255,255,255,.3);padding:6px 16px;cursor:pointer;font:200 14px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em`;

function _buildPupitre(spot, yaw) {
  // Côté de la porte où il n'y a pas d'arbre.
  let at = null;
  for (const off of [0.85, -0.85, 1.25, -1.25, 1.7, -1.7]) {
    const a = yaw + off, x = spot.x + Math.sin(a) * 7.6, z = spot.z + Math.cos(a) * 7.6;
    if (_treeObjects.some(o => Math.hypot(o.position.x - x, o.position.z - z) < 2.6)) continue;
    at = { x, z, a }; break;
  }
  at ??= { x: spot.x + Math.sin(yaw + 0.85) * 7.6, z: spot.z + Math.cos(yaw + 0.85) * 7.6, a: yaw + 0.85 };
  const g = new THREE.Group(), lam = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
  const add = (geo, mat, x, y, z, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  add(new THREE.BoxGeometry(1.4, 0.2, 1.0), lam(0x56657A), 0, 0.1, 0);
  add(new THREE.BoxGeometry(0.9, 1.0, 0.6), lam(0x2C3340), 0, 0.7, -0.05);
  // Plateau incliné vers le joueur (local +Z) : écran au fond, boutons devant.
  const desk = new THREE.Group(); desk.position.set(0, 1.25, 0); desk.rotation.x = 0.5; g.add(desk);
  add(new THREE.BoxGeometry(1.6, 0.14, 1.0), lam(0x56657A), 0, 0, 0, desk);
  add(new THREE.BoxGeometry(1.6, 0.06, 0.08), lam(0xF0BE2C), 0, 0.08, 0.46, desk);
  const screen = add(new THREE.PlaneGeometry(1.0, 0.42), new THREE.MeshBasicMaterial({ color: 0x5A2A2A }), 0, 0.075, -0.2, desk);
  screen.rotation.x = -Math.PI / 2;
  const keys = {};
  Object.keys(METEO_COL).forEach((w, i) => {
    keys[w] = add(new THREE.CylinderGeometry(0.11, 0.12, 0.08, 14), new THREE.MeshBasicMaterial({ color: METEO_COL[w] }), -0.45 + i * 0.3, 0.1, 0.22, desk);
  });
  // Anémomètre : mât à l'arrière, trois coupelles.
  add(new THREE.CylinderGeometry(0.04, 0.05, 1.5, 6), lam(0x8E96A3), 0.55, 1.95, -0.3);
  const rotor = new THREE.Group(); rotor.position.set(0.55, 2.72, -0.3); g.add(rotor);
  for (let k = 0; k < 3; k++) {
    const a = k / 3 * Math.PI * 2, arm = new THREE.Group(); arm.rotation.y = a; rotor.add(arm);
    add(new THREE.BoxGeometry(0.04, 0.04, 0.42), lam(0x8E96A3), 0, 0, 0.21, arm);
    add(new THREE.SphereGeometry(0.1, 8, 6, 0, Math.PI), lam(0xF0BE2C), 0.06, 0, 0.42, arm).rotation.y = Math.PI / 2;
  }
  g.position.set(at.x, H3(at.x, at.z), at.z);
  g.rotation.y = at.a;   // local +Z vers l'extérieur de la tour
  enableShadows(g);
  scene.add(g);
  const P = STATION.pupitre;
  const npc = { mesh: g, name: P.name, lines: P.locked, lineIndex: 0, visible: true, hitBox: [0.75, 0.55] };
  npcs.push(npc);
  const dim = new THREE.Color();
  return {
    g, npc,
    tick(dt, t, w) {
      const wind = w === 'orage' ? 9 : w === 'pluie' ? 4 : w === 'brume' ? 0.6 : w ? 1.6 : 4;
      rotor.rotation.y += dt * wind;
      if (!w) { screen.material.color.setHex(Math.sin(t * 2) > 0 ? 0xB0303A : 0x5A2A2A); return; }
      screen.material.color.setHex(METEO_COL[w]).multiplyScalar(0.55 + 0.1 * Math.sin(t * 3));
      for (const k in keys) {
        keys[k].material.color.setHex(METEO_COL[k]);
        if (k !== w) keys[k].material.color.lerp(dim.setHex(0x1A1E26), 0.75);
        keys[k].position.y = k === w ? 0.06 : 0.1;
      }
    },
  };
}

function _openPupitre() {
  const P = STATION.pupitre, w = getMountainWeather();
  const sel = `;border-color:rgba(255,255,255,.7);background:rgba(255,255,255,.14)`;
  openDialogueRaw(P.name.toUpperCase(), `
    <div style="${_SUB}">${P.intro}<br>${P.current(P.weathers[w])}</div>
    <div style="display:flex;flex-wrap:wrap;gap:9px;justify-content:center;">
      ${Object.keys(P.weathers).map(k => `<button data-meteo="${k}" style="${_BTN}${k === w ? sel : ''}">${P.weathers[k]}</button>`).join('')}
    </div>
    <div style="display:flex;justify-content:center;margin-top:10px;"><button id="pupitre-close" style="${_GHOST}">${P.close}</button></div>`, null);
  document.querySelectorAll('#dialogue-text [data-meteo]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.meteo;
    setMeteo(k);
    save(currentLevel);
    openDialogueRaw(P.name.toUpperCase(), `<div style="${_SUB}">${P.done[k]}</div>`, null);
    scheduleAutoClose(2200);
  }));
  document.getElementById('pupitre-close').addEventListener('click', closeDialogue);
}

// Brume choisie au dock météo : mer de nuages au fond des vallées, d'où sortent les sommets (et la
// tour, et l'anneau de montagnes de l'horizon). Nappes horizontales empilées autour de la caméra,
// bosselées par un bruit qui dérive ; leur pied s'efface au contact du sol, que le shader recalcule
// (même formule que H3, mêmes phases) : sans ça chaque nappe tranche les pentes d'un trait net.
// Caméra au-dessus : air clair, horizon voilé. Caméra dedans : on est dans le nuage (brouillard
// serré, ciel blanc, soleil voilé). Après updateDayNight (main.js), qui réécrit brouillard et ciel à
// chaque image ; _mist monte et retombe en douceur.
let _mist = 0, _mistSea = null, _mistLevel = 0;
const MIST_WHITE = new THREE.Color(0xF4F6F9), _mistSky = new THREE.Color(), _mistCol = new THREE.Color();
const MIST_BELOW = 6, MIST_ABOVE = 2.5;   // épaisseur de la mer sous / au-dessus de son niveau moyen

function _buildMistSea(deskY) {
  // Niveau moyen calé sur le dock : la mer s'arrête quelques u sous lui, on la voit d'en haut en
  // choisissant la brume.
  _mistLevel = deskY - 4;
  const N = isLite() ? 6 : 10;
  const uniforms = {
    uTime: { value: 0 }, uAlpha: { value: 0 },
    uCol: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uFog: { value: new THREE.Color() },
    uCam: { value: new THREE.Vector3() },
    uP: { value: new THREE.Vector4(_p1, _p2, _p3, _p4) }, uA: { value: new THREE.Vector2(_a1, _a2) },
  };
  const geo = new THREE.CircleGeometry(205, 48).rotateX(-Math.PI / 2);
  const g = new THREE.Group();
  for (let i = 0; i < N; i++) {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uLayer: { value: i / (N - 1) } },   // uniformes partagés, sauf la hauteur de la nappe
      vertexShader: `
        varying vec3 vW;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        uniform float uTime, uAlpha, uLayer;
        uniform vec3 uCol, uSun, uFog, uCam;
        uniform vec4 uP; uniform vec2 uA;
        varying vec3 vW;
        float h3(vec2 p) {
          float hills = sin(p.x * .04 + uP.x) * cos(p.y * .035 + uP.y) * uA.x
                      + sin(p.x * .09 + uP.z) * cos(p.y * .08  + uP.w) * uA.y
                      + sin(p.x * .18 + uP.x * .7) * cos(p.y * .15 + uP.y * .5) * 5.0;
          float detail = sin(p.x * .35 + uP.z) * cos(p.y * .32 + uP.w) * 1.5;
          float edge = max(0.0, (length(p) - 45.0) / 30.0);
          return (hills + detail) * max(0.0, 1.0 - edge * 1.8) - edge * 12.0;
        }
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) { return noise(p) * .55 + noise(p * 2.1 + 7.3) * .3 + noise(p * 4.3 + 1.7) * .15; }
        void main() {
          vec2 p = vW.xz;
          float n = fbm(p * .028 + vec2(uTime * .012, uTime * .007)) * .7 + fbm(p * .07 - vec2(uTime * .02, -uTime * .01)) * .3;
          n = smoothstep(.22, .78, n);
          // Surface bosselée : les nappes basses couvrent tout, les hautes ne restent qu'aux bosses.
          float top = .22 + n * .95;
          float a = 1.0 - smoothstep(top - .25, top, uLayer);
          a *= mix(.5, .3, uLayer);
          a *= smoothstep(0.0, 2.5, vW.y - h3(p));
          float d = distance(vW, uCam);
          a *= smoothstep(2.0, 9.0, d) * (1.0 - smoothstep(150.0, 200.0, length(p - uCam.xz)));
          vec3 col = uCol * (.74 + .26 * uLayer) * (.88 + .22 * n) + uSun * uLayer * n * 1.2;
          col = mix(col, uFog, smoothstep(50.0, 190.0, d) * .55);
          gl_FragColor = vec4(col, a * uAlpha);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    }));
    m.position.y = _mistLevel - MIST_BELOW + (MIST_BELOW + MIST_ABOVE) * i / (N - 1);
    m.frustumCulled = false;
    g.add(m);
  }
  g.visible = false;
  scene.add(g);
  return { g, uniforms };
}

// main.js, chaque image, une fois la pluie passée (rain.js) : ciel accordé à la pluie, brume, puis l'habillage, qui lit
// le ciel et le brouillard définitifs (mountainsLook.js).
export function applyMountainMist(dt) {
  matchRainSky();
  finishMountainsLook(dt, _applyMist(dt));
}
function _applyMist(dt) {
  const target = getMountainWeather() === 'brume' ? 1 : 0;
  if (_mistSea) _mistSea.g.visible = _mist > 0;
  if (!target && !_mist) return 0;
  _mist = target ? Math.min(1, _mist + dt * 0.3) : Math.max(0, _mist - dt * 0.3);
  const k = _mist * _mist * (3 - 2 * _mist);
  const cy = camera.position.y;
  const inside = k * THREE.MathUtils.smoothstep(_mistLevel + 1.5 - cy, 0, 4);
  // Nuages : blancs le jour, teintés par le soleil bas, gris bleuté la nuit.
  const day = THREE.MathUtils.clamp(sun.intensity / 2.1, 0.15, 1);
  _mistCol.copy(scene.fog.color).lerp(MIST_WHITE, 0.7).multiplyScalar(0.25 + 0.75 * day);
  if (_mistSea) {
    const u = _mistSea.uniforms;
    u.uTime.value += dt;
    u.uAlpha.value = k * (1 - 0.8 * inside);
    u.uCol.value.copy(_mistCol);
    u.uSun.value.copy(sun.color).multiplyScalar(0.22 * day);
    u.uCam.value.copy(camera.position);
    _mistSea.g.position.set(camera.position.x, 0, camera.position.z);
    // Nappes transparentes au même centre : ordre de dessin du plus loin au plus proche de la caméra.
    const ch = _mistSea.g.children, above = cy > _mistLevel;
    ch.forEach((m, i) => { m.renderOrder = above ? i : ch.length - i; });
  }
  const n0 = isRaining() ? scene.fog.near : atmosphere.fogNear, f0 = isRaining() ? scene.fog.far : atmosphere.fogFar;
  scene.fog.near = lerp(n0, 1, inside);
  scene.fog.far  = lerp(f0, 24, inside);
  scene.fog.color.lerp(_mistCol, 0.25 * k + 0.6 * inside);
  // Le shader du ciel n'encode pas sa sortie en sRGB : à couleur égale il paraît plus sombre que le
  // brouillard, d'où la conversion pour que le voile se raccorde aux montagnes. Au-dessus de la mer,
  // seul l'horizon blanchit ; dedans, tout le ciel.
  const sky = skyMat.uniforms;
  _mistSky.copy(_mistCol).convertLinearToSRGB();
  sky.botColor.value.lerp(_mistSky, 0.75 * k + 0.25 * inside);
  sky.midColor.value.lerp(_mistSky, 0.25 * k + 0.7 * inside);
  sky.topColor.value.lerp(_mistSky, 0.8 * inside);
  if (_mistSea) _mistSea.uniforms.uFog.value.copy(sky.botColor.value).convertSRGBToLinear();
  const veil = 1 - 0.75 * inside;
  sunSpriteMat.opacity *= veil; haloSpriteMat.opacity *= veil; starsMat.opacity *= 1 - 0.85 * inside;
  return inside;
}

function _openStationLobby() {
  openRadioLobby(id => { setPendingMission(id); window._loadLevel(LV.STATION); }, {
    ids: [STATION_MISSION], isOpen: () => true, texts: STATION.lobby, portrait: false,
  });
}

// Bilan de la mission refermé (levels/station.js) : retour devant la porte. Première victoire :
// load() met en file la cinématique du soleil.
export async function returnToStation() {
  await window._loadLevel(LV.MOUNTAINS);
  if (!_tower) return;
  const { x, z } = _tower.front;
  getPlayer().position.set(x, H3(x, z), z);
  snapCamera(_tower.yaw);   // caméra côté vallée, la tour devant
}

function _stopRainForGood() {
  markSonarCollected(RAIN_STOPPED);
  _refreshElder();
  _refreshDoor();
  save(currentLevel);
}

function _onShotVicieux() {
  if (!_vicieux.shoot()) return null;
  if (!isSonarCollected('releve:fantome')) {
    markSonarCollected('releve:fantome');
    triggerMonologue(RELEVE.fantome.sonde);
    addData(300);
    _refreshElder();
  }
  return 'fantome';
}

// ── HAUTEUR LOCALE — montagne ────────────────────────────────────────────
let _p1 = 0, _p2 = 0, _p3 = 0, _p4 = 0;
let _a1 = 18, _a2 = 10;

function _reseedTerrain() {
  _p1 = rand() * Math.PI * 2;
  _p2 = rand() * Math.PI * 2;
  _p3 = rand() * Math.PI * 2;
  _p4 = rand() * Math.PI * 2;
  _a1 = 14 + rand() * 10;  // 14–24
  _a2 =  7 + rand() *  7;  //  7–14
}

function H3(x, z) {
  const hills = Math.sin(x * .04 + _p1) * Math.cos(z * .035 + _p2) * _a1
              + Math.sin(x * .09 + _p3) * Math.cos(z * .08  + _p4) * _a2
              + Math.sin(x * .18 + _p1 * .7) * Math.cos(z * .15 + _p2 * .5) * 5;
  const detail = Math.sin(x * .35 + _p3) * Math.cos(z * .32 + _p4) * 1.5;
  const dist = Math.sqrt(x * x + z * z);
  const edge = Math.max(0, (dist - 45) / 30);
  return (hills + detail) * Math.max(0, 1 - edge * 1.8) - edge * 12;
}

function slope3(x, z) {
  const e = 0.5;
  const dx = (H3(x+e, z) - H3(x-e, z)) / (2*e);
  const dz = (H3(x, z+e) - H3(x, z-e)) / (2*e);
  return Math.min(1, Math.sqrt(dx*dx + dz*dz) * 0.45);
}

// Graine du niveau (world.js seedRandom) : relief et placements identiques à chaque chargement.
// L'anneau de montagnes à l'horizon (_hBack/_hMid/_hFront) est fixe dans tous les cas.
export const defaultSeed = 1;

// Arrivée en hauteur, face à la tour (planche du 28/12 ; avant : (0, 0), au fond du creux). levelManager les relit après
// load(), qui les recalcule pour un paysage tiré au dock.
const HOME_SPAWN = { x: 18, z: 34, yaw: -0.4 };
export const spawnPoint = { x: HOME_SPAWN.x, z: HOME_SPAWN.z };
export let spawnFacing = HOME_SPAWN.yaw;

export const atmosphere = {
  fogColor:     0x2255AA,
  fogNear:      35,
  fogFar:       160,
  dayTimeStart: 120,
  skyPreset:    'default',
};

// ── STATE ─────────────────────────────────────────────────────────────────────
let _terrainMesh    = null;
let _origTerrainMat = null;
let _director   = null;
let _mecano = null;
let _jukebox    = null;
let _monolithNPC = null;
let _redBallNPC  = null;
let _tower = null, _doorNPC = null, _unregTower = null, _pupitre = null;
let _peakY       = 0;
let _elderNPC    = null;
let _vicieux     = null;
let _introTimer  = null;
const _treeObjects  = [];
let _grassMesh      = null;
let _fernsMeshes    = [];
let _rocksMesh      = null;
const _birds        = [];
const _mountainRings = [];
const _moutonsFluos  = [];
const _flockLights   = [];

let _bIM_w = null, _bIM_b = null;
let _hIM_w = null, _hIM_b = null;
let _lIM   = null;
let _eIM_s = null, _eIM_p = null; // sclère blanche + pupille noire
let _smIM  = null;                // sourires
let _matWhiteBody = null, _matBlackBody = null;
let _matWhiteFace = null, _matBlackFace = null;
let _matLeg = null, _matEyeS = null, _matEyeP = null, _matSmile = null;
let _crossNPC = null, _crossSensor = null;

const _BIRD_COLS = [0xFF4422, 0xFFAA00, 0x44DDFF, 0xFF44AA, 0xAAFF44, 0xFF8833, 0xCC44FF, 0xFFFF44];

// ── PRÉ-ALLOCATION MATHS (zéro GC dans le hot loop) ──────────────────────────
const _pM = new THREE.Matrix4();
const _lM = new THREE.Matrix4();
const _mM = new THREE.Matrix4();
const _legOffs = [
  new THREE.Vector3(-0.22, 0.28,  0.24), // avant-gauche
  new THREE.Vector3( 0.22, 0.28,  0.24), // avant-droit
  new THREE.Vector3(-0.22, 0.28, -0.24), // arrière-gauche
  new THREE.Vector3( 0.22, 0.28, -0.24), // arrière-droit
];
// Sclères en espace local mouton
const _eyeNL = new THREE.Vector3(-0.155, 1.09, 0.85);
const _eyeNR = new THREE.Vector3( 0.155, 1.09, 0.85);
const _eyeCL = new THREE.Vector3(-0.07,  1.11, 0.87); // loucheur : yeux rapprochés
const _eyeCR = new THREE.Vector3( 0.07,  1.11, 0.87);
// Pupilles : légèrement devant la sclère ; loucheur : pupilles vers le centre
const _pupNL = new THREE.Vector3(-0.155, 1.09, 0.895);
const _pupNR = new THREE.Vector3( 0.155, 1.09, 0.895);
const _pupCL = new THREE.Vector3(-0.04,  1.11, 0.915); // pupille vers l'intérieur
const _pupCR = new THREE.Vector3( 0.04,  1.11, 0.915);
// Sourire : demi-anneau plat (RingGeometry) collé à la sphère de tête
const _smileP = new THREE.Vector3(0, 0.89, 0.851);

// ── INIT INSTANCED MESHES ─────────────────────────────────────────────────────
function _initSheepIM() {
  _matWhiteBody = new THREE.MeshPhongMaterial({ color: 0xDDDDBB, emissive: 0x88FFCC, emissiveIntensity: 0, flatShading: true });
  _matBlackBody = new THREE.MeshPhongMaterial({ color: 0x221100, emissive: 0xFF2266, emissiveIntensity: 0, flatShading: true });
  _matWhiteFace = new THREE.MeshPhongMaterial({ color: 0xBBAA99, emissive: 0x55DDBB, emissiveIntensity: 0, flatShading: true });
  _matBlackFace = new THREE.MeshPhongMaterial({ color: 0x110800, emissive: 0xFF2266, emissiveIntensity: 0, flatShading: true });
  _matLeg   = new THREE.MeshPhongMaterial({ color: 0x998877, flatShading: true });
  _matEyeS  = new THREE.MeshPhongMaterial({ color: 0xFFFFFF, emissive: 0x888888, emissiveIntensity: 0.15 });
  _matEyeP  = new THREE.MeshPhongMaterial({ color: 0x111111 });
  _matSmile = new THREE.MeshBasicMaterial({ color: 0x1A0A06, side: THREE.DoubleSide });

  // 4 troupeaux × 6 moutons = 24 | 20 blancs + 4 noirs
  _bIM_w  = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.50, 1), _matWhiteBody, 20);
  _bIM_b  = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.50, 1), _matBlackBody,  4);
  _hIM_w  = new THREE.InstancedMesh(new THREE.SphereGeometry(0.33, 7, 6),  _matWhiteFace, 20);
  _hIM_b  = new THREE.InstancedMesh(new THREE.SphereGeometry(0.33, 7, 6),  _matBlackFace,  4);
  _lIM    = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.058, 0.072, 0.48, 4), _matLeg, 96);
  _eIM_s  = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 5, 4), _matEyeS,      48);
  _eIM_p  = new THREE.InstancedMesh(new THREE.SphereGeometry(0.038, 4, 3), _matEyeP,      48);
  // RingGeometry 2D plate (aucune épaisseur Z → colle à la sphère, pas de flottement)
  // thetaStart=0, thetaLength=π → demi-anneau supérieur (∩), retourné en Z → sourire (∪)
  _smIM   = new THREE.InstancedMesh(new THREE.RingGeometry(0.068, 0.092, 10, 1, 0, Math.PI), _matSmile, 24);

  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  [_bIM_w, _bIM_b, _hIM_w, _hIM_b, _lIM, _eIM_s, _eIM_p, _smIM].forEach(im => {
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    for (let i = 0; i < im.count; i++) im.setMatrixAt(i, zero);
    im.instanceMatrix.needsUpdate = true;
    scene.add(im);
  });
}

// ── SPAWN TROUPEAUX ───────────────────────────────────────────────────────────
function _spawnFlocks() {
  let wIdx = 0, bIdx = 0, gi = 0, flocksPlaced = 0;

  for (let attempt = 0; attempt < 200 && flocksPlaced < 4; attempt++) {
    const fx = rr(-45, 45), fz = rr(-45, 45);
    if (H3(fx, fz) >= 4) continue;

    const pl = new THREE.PointLight(0xAAFFCC, 0, 26);
    pl.position.set(fx, H3(fx, fz) + 2.2, fz);
    scene.add(pl);
    _flockLights.push(pl);

    for (let j = 0; j < 6; j++) {
      const isBlack = (j === 0);
      const isCross = (gi === 0); // premier mouton noir du premier troupeau
      const ox = rr(-3.5, 3.5), oz = rr(-3.5, 3.5);
      const sx = fx + ox, sz = fz + oz;

      const s = {
        fcx: fx, fcz: fz,
        x: sx, z: sz,
        tx: fx + rr(-4, 4), tz: fz + rr(-4, 4),
        speed: rr(0.5, 1.0),
        legPhase: rand() * Math.PI * 2,
        waitTimer: rr(0.5, 4),
        isBlack, isCross, moving: false,
        rotY: rand() * Math.PI * 2,
        gi,
        bi: isBlack ? bIdx : wIdx,
        hi: isBlack ? bIdx : wIdx,
      };

      if (isBlack) bIdx++; else wIdx++;
      _moutonsFluos.push(s);

      if (isCross) {
        _crossSensor = new THREE.Object3D();
        scene.add(_crossSensor);
        const npc = {
          mesh: _crossSensor,
          name: 'Mouton loucheur', who: 'moutonLoucheur',
          hitR: 0.6,
          lines: DIALOGUES.l3_mouton_loucheur,
          lineIndex: 0,
          visible: true,
        };
        _crossNPC = npc;
        npcs.push(npc);
      }

      gi++;
    }
    flocksPlaced++;
  }
}

// ── TERRAIN LOCAL ─────────────────────────────────────────────────────────────
function buildTerrain() {
  const geo  = new THREE.PlaneGeometry(240, 240, 130, 130);
  geo.rotateX(-Math.PI / 2);
  const pos  = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = H3(x, z);
    pos.setY(i, h);

    const ht    = Math.max(0, Math.min(1, (h + 5) / 30));
    const sl    = slope3(x, z);
    const noise = (rand() - .5) * 0.04;

    let r = lerp(0.22, 0.32, ht);
    let g = lerp(0.42, 0.55, ht);
    let b = lerp(0.14, 0.20, ht);

    r = lerp(r, 0.38, sl * 0.8);
    g = lerp(g, 0.28, sl * 0.8);
    b = lerp(b, 0.16, sl * 0.8);

    cols[i*3]   = Math.max(0, Math.min(1, r + noise));
    cols[i*3+1] = Math.max(0, Math.min(1, g + noise * .7));
    cols[i*3+2] = Math.max(0, Math.min(1, b + noise * .4));
  }

  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  // shininess/specular élevés — sol façon "mouillé", cohérent avec la pluie
  // permanente de ce niveau (cf startRain() dans load()).
  const mesh = new THREE.Mesh(geo,
    new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 18, specular: 0x5A6E80 })
  );
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// ── HORIZON MONTAGNEUX ────────────────────────────────────────────────────────
function buildMountainRing(R, lean, colHex, heightFn) {
  const SEGS  = 90;
  const verts = [];
  const idx   = [];

  for (let i = 0; i <= SEGS; i++) {
    const a  = (i / SEGS) * Math.PI * 2;
    const xO = Math.cos(a) * R,          zO = Math.sin(a) * R;
    const xI = Math.cos(a) * (R - lean), zI = Math.sin(a) * (R - lean);
    verts.push(xO, -18, zO);
    verts.push(xI, heightFn(a), zI);
  }

  for (let i = 0; i < SEGS; i++) {
    const b = i * 2;
    idx.push(b, b + 2, b + 1);
    idx.push(b + 1, b + 2, b + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo,
    new THREE.MeshPhongMaterial({ color: colHex, flatShading: true, side: THREE.DoubleSide })
  );
  scene.add(mesh);
  return mesh;
}

function _hBack(a) {
  return Math.max(0,
      8
    + Math.sin(a * 3  + 0.4) * 18
    + Math.sin(a * 5  + 1.1) *  9
    + Math.sin(a * 11 + 2.7) *  3
  );
}
function _hMid(a) {
  return Math.max(0,
      6
    + Math.sin(a * 6  + 2.3) * 10
    + Math.sin(a * 13 + 0.8) *  6
    + Math.sin(a * 22 + 3.9) *  2.5
    + Math.sin(a * 37 + 1.5) *  1
  );
}
function _hFront(a) {
  return Math.max(0,
      4
    + Math.sin(a * 8  + 1.6) *  7
    + Math.sin(a * 19 + 4.2) *  4
    + Math.sin(a * 31 + 0.3) *  2
    + Math.sin(a * 47 + 2.8) *  1
  );
}

// ── OISEAUX ───────────────────────────────────────────────────────────────────
function makeBird(color) {
  const g   = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  const geo = new THREE.PlaneGeometry(1.2, 0.4);

  const wingL = new THREE.Mesh(geo, mat);
  wingL.rotation.z =  0.4;
  wingL.position.x = -0.6;
  g.add(wingL);

  const wingR = new THREE.Mesh(geo, mat);
  wingR.rotation.z = -0.4;
  wingR.position.x =  0.6;
  g.add(wingR);

  return { group: g, wingL, wingR };
}

// ── DISPOSE ───────────────────────────────────────────────────────────────────
function disposeObject(obj) {
  if (obj.geometry) obj.geometry.dispose();
  if (obj.material) {
    if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
    else obj.material.dispose();
  }
}

function disposeGroup(obj) {
  obj.traverse(child => { if (child.isMesh) disposeObject(child); });
  scene.remove(obj);
}

// ── FLASH DU PASSÉ DE LA STÈLE (cinematics/monolithMountains.js) ───────────────
// La montagne desséchée : terrain repeint en ocre et craquelé (couleurs gardées pour revenir), arbres morts à
// la place des arbres, horizon ocre ; herbe, fougères, oiseaux, moutons, station et PNJ masqués, pluie
// suspendue. Le panneau, le passant et la borne allumée sont à la cinématique.
let _pastNow = false, _pastCols = null, _pastMat = null, _deadTrees = null, _ringCols = null;
const _RING_PAST = [0xB09470, 0xA4886A, 0x9A7E60];
function _buildDeadTrees() {
  const n = _treeObjects.length, mat = new THREE.MeshPhongMaterial({ color: 0x6A5A48, flatShading: true });
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.22, 3.2, 5).translate(0, 1.6, 0), mat, n);
  const branch = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.09, 1.6, 4).translate(0, 0.8, 0), mat, n * 2);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  _treeObjects.forEach((o, i) => {
    const a = (Math.sin(i * 12.9898) * 43758.5453) % 1, k = 1 + Math.abs(a) * 0.8;
    p.set(o.position.x, H3(o.position.x, o.position.z) - 0.2, o.position.z);
    trunk.setMatrixAt(i, m.compose(p, q.setFromEuler(e.set(0.06 * a, a * 6, 0.08 * a)), sc.setScalar(k)));
    for (let b = 0; b < 2; b++) {
      p.y = H3(o.position.x, o.position.z) - 0.2 + k * (1.6 + b * 0.8);
      branch.setMatrixAt(i * 2 + b, m.compose(p, q.setFromEuler(e.set(0, a * 6 + b * 2.4, b ? -0.9 : 0.8)), sc.setScalar(k)));
    }
  });
  const g = new THREE.Group(); g.add(trunk, branch); g.visible = false; scene.add(g);
  return g;
}
function _setPast(on) {
  _pastNow = on;
  setMountainsLookPast(on);
  const tc = _terrainMesh.geometry.attributes.color, tp = _terrainMesh.geometry.attributes.position;
  if (on) {
    _pastCols ??= tc.array.slice();
    // valeurs pensées en sRGB (planche), remises en linéaire pour les couleurs de sommets
    const lin = v => Math.pow(Math.max(0, v), 2.2);
    for (let i = 0; i < tc.count; i++) {
      const x = tp.getX(i), z = tp.getZ(i), ht = Math.max(0, Math.min(1, (tp.getY(i) + 2) / 32)), sl = slope3(x, z) * 0.8;
      const n = ((Math.abs(Math.sin(i * 78.233) * 43758.5453) % 1) - 0.5) * 0.05;
      tc.setXYZ(i, lin(lerp(lerp(0.76, 0.68, ht), 0.56, sl) + n), lin(lerp(lerp(0.64, 0.55, ht), 0.43, sl) + n), lin(lerp(lerp(0.46, 0.41, ht), 0.31, sl) + n));
    }
    _pastMat ??= new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 2, map: makeCrackTexture(32) });
    _pastMat.userData.present ??= _terrainMesh.material;
    _terrainMesh.material = _pastMat;
  } else if (_pastCols) {
    tc.array.set(_pastCols);
    if (_pastMat?.userData.present) _terrainMesh.material = _pastMat.userData.present;
  }
  tc.needsUpdate = true;
  _ringCols ??= _mountainRings.map(r => r.material.color.getHex());
  _mountainRings.forEach((r, i) => r.material.color.setHex(on ? _RING_PAST[i] : _ringCols[i]));
  _deadTrees ??= _buildDeadTrees();
  _deadTrees.visible = on;
  _treeObjects.forEach(o => { o.visible = !on; });
  for (const o of [_grassMesh, ..._fernsMeshes, _tower?.g, _pupitre?.g, _mistSea?.g, _bIM_w, _bIM_b, _hIM_w, _hIM_b, _lIM, _eIM_s, _eIM_p, _smIM, ..._birds.map(b => b.group)]) if (o) o.visible = !on;
  for (const n of npcs) {
    if (n === _monolithNPC) continue;
    n.mesh.traverse(c => {
      if (c.isLight) {
        if (on) { c.userData.pastI = c.intensity; c.intensity = 0; }
        else if (c.userData.pastI !== undefined) { c.intensity = c.userData.pastI; delete c.userData.pastI; }
      } else if (c.isMesh || c.isPoints || c.isSprite || c.isLine) c.visible = !on;
    });
  }
  setSteleHidden(_monolithNPC, on);
  suspendRain(on);
}

// ── LOAD ──────────────────────────────────────────────────────────────────────
export function load(_scene) {
  // Avant tout placement : les vestiges et la sphère rouge lisent H3 — reseedé
  // après eux, ils se posaient sur le relief de la visite précédente (monolithe qui flottait).
  randStream('relief');
  _reseedTerrain();
  triggerMonologue(MONOLOGUES.l3_arrival, 'l3_arrival');
  // Première venue : la sonde se découvre un module optique (cinématique), une
  // fois le fondu d'arrivée passé et le joueur posé à son point d'apparition.
  // Le monologue du Relevé (« Touche P ») attend la fin de la cinématique.
  if (!isPhotoUnlocked() && !isExplorationMode()) {
    _introTimer = setTimeout(() => {
      _introTimer = null;
      playOpticModule(() => {
        grantCamera(); save(currentLevel);
        triggerMonologue(MONOLOGUES.l3_releve, 'l3_releve');
      });
    }, 1400);
  } else if (!isExplorationMode()) triggerMonologue(MONOLOGUES.l3_releve, 'l3_releve');
  _peakY = -Infinity;
  for (let x = -60; x <= 60; x += 2) for (let z = -60; z <= 60; z += 2) _peakY = Math.max(_peakY, H3(x, z));
  if (!isExplorationMode()) { // pas de mission en exploration : ni Relevé ni Vicieux (visible seulement en mode photo)
    randStream('vicieux');
    _vicieux = makeWanderingVicieux(H3);
    initPhotoZone({
      heightFn: H3,
      needsCamera: true,
      endLine: RELEVE.ui.done,
      update: (dt, lensOn) => _vicieux.update(dt, lensOn),
      onShot: _onShotVicieux,
      targets: [
        { id: 'foret',    check: () => countInFrame(_treeObjects.map(o => o.position.clone().setY(o.position.y + 2)), 35) >= 4 },
        { id: 'ciel',     check: () => viewPitch() > 0.25 && countInFrame(_birds.map(b => b.group.position), 60) >= 2 },
        { id: 'troupeau', check: () => countInFrame(_moutonsFluos.map(m => new THREE.Vector3(m.x, H3(m.x, m.z) + 0.8, m.z)), 22) >= 3 },
      ],
      // N'importe quel cadrage, pourvu qu'on soit assez haut : 70 % de l'altitude du sommet.
      final: {
        id: 'panorama',
        check:    () => getPlayer().position.y >= _peakY * 0.7,
        progress: () => getPlayer().position.y / (_peakY * 0.7),
      },
      onComplete: _onReleveComplete,
    });
  }
  randStream('vestiges');
  _monolithNPC = makeMonolith(20, -22, H3, VESTIGES.l3_monolith);
  // Chaque lecture : flash du passé, une fois la stèle refermée (même mécanique que les autres stèles).
  _monolithNPC.customOpen = () => {
    readStele(_monolithNPC);
    setPlayerFrozen(true);
    queueMountainsMonolith({ monolith: _monolithNPC.mesh, setPast: _setPast, heightFn: H3,
      obstacles: [..._treeObjects.map(o => ({ x: o.position.x, z: o.position.z, r: 3, obj: o })),
                  ...(_tower ? [{ x: _tower.base.x, z: _tower.base.z, r: 8 }] : [])] });
    setTimeout(closeDialogue, VESTIGES.l3_monolith.length * 38 + 1200);
  };

  randStream('sphere');
  let rbx, rbz;
  do { rbx = rr(-50, 50); rbz = rr(-50, 50); } while (!isFreeSpot(rbx, rbz, 8));
  _redBallNPC = makeRedBall(rbx, rbz, 2);
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });
  randStream('sol');
  _terrainMesh = buildTerrain();

  randStream('arbres');
  let treesPlaced = 0;
  for (let attempt = 0; attempt < 400 && treesPlaced < 80; attempt++) {
    const x = rr(-55, 55), z = rr(-55, 55);
    if (H3(x, z) >= 3) continue;
    const tree = makeTree(x, z, H3);
    hollowTree(tree); // vidé : dessiné par mountainsLook.js, il garde place, collision et visibilité
    _treeObjects.push(tree);
    treesPlaced++;
  }

  randStream('vegetation');
  _grassMesh   = scatterGrass(900, H3);
  _fernsMeshes = scatterFerns(350, H3);
  _rocksMesh   = scatterRocks(20, H3);

  _mountainRings.push(buildMountainRing(148, 18, 0x3A5228, _hBack));
  _mountainRings.push(buildMountainRing(118, 14, 0x2A3E18, _hMid));
  _mountainRings.push(buildMountainRing(108, 12, 0x1A2C10, _hFront));

  _initSheepIM();
  randStream('troupeaux');
  _spawnFlocks();

  // Vieillard — raconte l'histoire des petites créatures qu'il enferma, encore prisonnières plus loin sous l'eau (ocean)
  const elderX = 18, elderZ = 12;
  const elderY = H3(elderX, elderZ);
  const elderGroup = new THREE.Group();

  const robeMat = new THREE.MeshPhongMaterial({ color: 0x8A4A2E, flatShading: true });
  const skinMat = new THREE.MeshPhongMaterial({ color: 0xDDAA88, flatShading: true });
  const hairMat = new THREE.MeshPhongMaterial({ color: 0xF2F2E8, flatShading: true });

  // Corps — robe large
  const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 1.0, 6), robeMat);
  robe.position.y = 0.5;
  elderGroup.add(robe);

  // Tête
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 7, 5), skinMat);
  head.position.y = 1.22;
  elderGroup.add(head);

  // Cheveux/barbe blancs
  const beard = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), hairMat);
  beard.scale.set(1, 0.55, 1);
  beard.position.set(0, 1.06, 0.08);
  elderGroup.add(beard);

  // Bâton
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1.4, 4),
    new THREE.MeshPhongMaterial({ color: 0x6B4226, flatShading: true })
  );
  stick.position.set(0.38, 0.7, 0);
  stick.rotation.z = 0.15;
  elderGroup.add(stick);

  elderGroup.position.set(elderX, elderY, elderZ);
  elderGroup.rotation.y = Math.PI * 1.1;
  elderGroup.scale.setScalar(1.45); // plus grand — à peine visible face aux autres PNJ sinon
  scene.add(elderGroup);

  _elderNPC = {
    mesh: elderGroup,
    name: 'Vieillard', who: 'vieillard',
    lines: DIALOGUES.l3_vieillard,
    lineIndex: 0,
    visible: true,
    hitR: 0.55,
  };
  npcs.push(_elderNPC);
  _refreshElder();

  randStream('oiseaux');
  for (let i = 0; i < 25; i++) {
    const color = _BIRD_COLS[Math.floor(rand() * _BIRD_COLS.length)];
    const { group, wingL, wingR } = makeBird(color);
    const cx = rr(-50, 50), cz = rr(-50, 50);
    const angle = rand() * Math.PI * 2;
    group.userData = {
      angle,
      radius:    rr(8, 35),
      cx, cz,
      height:    H3(cx, cz) + rr(8, 22),
      speed:     rr(0.2, 0.6),
      wingTimer: rand() * Math.PI * 2,
      wingPhase: rand() * Math.PI * 2,
    };
    group.position.set(
      cx + Math.cos(angle) * group.userData.radius,
      group.userData.height,
      cz + Math.sin(angle) * group.userData.radius
    );
    scene.add(group);
    _birds.push({ group, wingL, wingR });
  }
  // La station météo, avant les PNJ placés au hasard : ils évitent son pied.
  const spot = _stationSpot();
  _tower = _buildStation(spot, isSonarCollected(RAIN_STOPPED));
  _unregTower = registerExclusionZone(spot.x, spot.z, 9);
  addCircleCollider(spot.x, spot.z, SHAFT_R + 0.3, Infinity, _tower.g);
  // La porte est dans le groupe de la tour : le PNJ a son propre repère, en coordonnées du monde.
  const doorAt = new THREE.Object3D();
  _tower.door.getWorldPosition(doorAt.position);
  scene.add(doorAt);
  _doorNPC = { mesh: doorAt, name: STATION.doorName, lines: STATION.doorLocked, lineIndex: 0, visible: true };
  npcs.push(_doorNPC);
  _pupitre = _buildPupitre(spot, _tower.yaw);
  _mistSea = _buildMistSea(_pupitre.g.position.y);
  _mist = getMountainWeather() === 'brume' ? 1 : 0;
  _refreshDoor();
  _refreshElder();
  // Gagnée mais la pluie pas encore arrêtée : la cinématique (une seule fois ; déjà vue, interrompue
  // par un rechargement, on arrête la pluie directement).
  if (getIslandShooterRecord(STATION_MISSION)?.won && !isSonarCollected(RAIN_STOPPED)) {
    if (isSonarCollected('cine:station-sun')) _stopRainForGood();
    else queueStationSun(_tower, MONOLOGUES.l3_soleil, _stopRainForGood);
  }

  randStream('pnj');
  _director = makeDirector(4, { near: true }); // circuit Montagne
  _jukebox  = makeJukebox(2, { far: true });
  randStream('mecano');
  _mecano   = makeMecano();
  if (mountainRains()) startRain();

  const home = getLevelSeed(LV.MOUNTAINS) === defaultSeed;
  const at = home ? HOME_SPAWN : findSpawn(H3, { x: spot.x, z: spot.z, y: spot.y }, _peakY, isFreeSpot) ?? { x: 0, z: 0, yaw: 0 };
  spawnPoint.x = at.x; spawnPoint.z = at.z; spawnFacing = at.yaw;
  dressMountains({
    heightFn: H3, phases: [_p1, _p2, _p3, _p4], amps: [_a1, _a2], home, terrain: _terrainMesh, rings: _mountainRings,
    trees: _treeObjects, grass: _grassMesh, ferns: _fernsMeshes, spawn: spawnPoint,
    avoid: [...npcs.map(n => ({ x: n.mesh.position.x, z: n.mesh.position.z, r: n === _doorNPC ? 5 : 0 })), ...(home ? [] : [{ ...spawnPoint, r: 2 }])],
  });
}

// main.js, chaque frame à la montagne : la turbine de la station et le voyant de sa porte.
export function animateStation(dt, now) {
  const w = isSonarCollected(RAIN_STOPPED) ? getMountainWeather() : null;
  _tower?.tick(dt, now, _doorActive(), w);
  _pupitre?.tick(dt, now, w);
}

// ── ANIMATE BIRDS ─────────────────────────────────────────────────────────────
export function animateBirds(dt) {
  for (const b of _birds) {
    const d = b.group.userData;
    d.angle     += d.speed * dt;
    d.wingTimer += dt;
    b.group.position.set(
      d.cx + Math.cos(d.angle) * d.radius,
      d.height,
      d.cz + Math.sin(d.angle) * d.radius
    );
    b.group.rotation.y = -d.angle + Math.PI / 2;
    const flap = 0.4 + Math.sin(d.wingTimer * 3 + d.wingPhase) * 0.25;
    b.wingL.rotation.z =  flap;
    b.wingR.rotation.z = -flap;
  }
}

// ── ANIMATE MOUTONS (InstancedMesh) ───────────────────────────────────────────
export function animateMoutons(dt, now) {
  if (!_moutonsFluos.length || !_bIM_w || !_smIM) return;

  // Intensité nocturne — même formule que ocean
  const phase = dayTime / CYCLE;
  let night;
  if      (phase >= 0.28 && phase <= 0.58) night = 0;
  else if (phase >= 0.84 || phase <= 0.08) night = 1;
  else if (phase > 0.08 && phase < 0.28)  night = 1 - (phase - 0.08) / 0.20;
  else                                      night = (phase - 0.58) / 0.26;
  night = Math.max(0, Math.min(1, night));

  _matWhiteBody.emissiveIntensity = night * 3.5;
  _matWhiteFace.emissiveIntensity = night * 2.5;
  _matBlackBody.emissiveIntensity = night * 6.0;
  _matBlackFace.emissiveIntensity = night * 4.5;
  _flockLights.forEach(pl => { pl.intensity = _pastNow ? 0 : night * 32; });

  for (const s of _moutonsFluos) {
    const dx = s.tx - s.x, dz = s.tz - s.z;
    const dist = Math.sqrt(dx * dx + dz * dz);

    if (dist < 0.25) {
      s.moving = false;
      s.waitTimer -= dt;
      if (s.waitTimer <= 0) {
        s.tx = s.fcx + rr(-5, 5);
        s.tz = s.fcz + rr(-5, 5);
        s.waitTimer = rr(1.5, 5);
      }
    } else {
      s.x += (dx / dist) * s.speed * dt;
      s.z += (dz / dist) * s.speed * dt;
      s.rotY = Math.atan2(dx, dz); // modèle face +Z → correct
      s.moving = true;
    }

    if (s.moving) s.legPhase += dt * s.speed * 7;
    const swing = s.moving ? Math.sin(s.legPhase) * 0.35 : 0;

    const groundY = heightFn(s.x, s.z);

    // Matrice parente : T(pos) * R_Y(rotY)
    _pM.makeRotationY(s.rotY);
    _pM.setPosition(s.x, groundY, s.z);

    // Corps : IcosahedronGeometry × scale (1.35, 0.80, 0.92) à (0, 0.70, 0)
    _lM.makeScale(1.35, 0.80, 0.92);
    _lM.setPosition(0, 0.70, 0);
    _mM.multiplyMatrices(_pM, _lM);
    (s.isBlack ? _bIM_b : _bIM_w).setMatrixAt(s.bi, _mM);

    // Tête : SphereGeometry à (0, 0.96, 0.52) — face +Z
    _lM.identity();
    _lM.setPosition(0, 0.96, 0.52);
    _mM.multiplyMatrices(_pM, _lM);
    (s.isBlack ? _hIM_b : _hIM_w).setMatrixAt(s.hi, _mM);

    // Pattes : 4 cylindres avec animation de marche
    // Paire A (avant-gauche + arrière-droit) avance ensemble
    for (let li = 0; li < 4; li++) {
      const off = _legOffs[li];
      const la  = (li === 0 || li === 3) ? swing : -swing;
      _lM.makeRotationX(la);
      _lM.setPosition(off.x, off.y, off.z);
      _mM.multiplyMatrices(_pM, _lM);
      _lIM.setMatrixAt(s.gi * 4 + li, _mM);
    }

    // Sclères (blanc) + pupilles (noir) — normaux ou loucheurs
    const eL = s.isCross ? _eyeCL : _eyeNL;
    const eR = s.isCross ? _eyeCR : _eyeNR;
    const pL = s.isCross ? _pupCL : _pupNL;
    const pR = s.isCross ? _pupCR : _pupNR;

    _lM.identity();
    _lM.setPosition(eL.x, eL.y, eL.z);
    _mM.multiplyMatrices(_pM, _lM);
    _eIM_s.setMatrixAt(s.gi * 2, _mM);
    _lM.setPosition(eR.x, eR.y, eR.z);
    _mM.multiplyMatrices(_pM, _lM);
    _eIM_s.setMatrixAt(s.gi * 2 + 1, _mM);

    _lM.setPosition(pL.x, pL.y, pL.z);
    _mM.multiplyMatrices(_pM, _lM);
    _eIM_p.setMatrixAt(s.gi * 2, _mM);
    _lM.setPosition(pR.x, pR.y, pR.z);
    _mM.multiplyMatrices(_pM, _lM);
    _eIM_p.setMatrixAt(s.gi * 2 + 1, _mM);

    // Sourire : ∩ → ∪, puis Y aplati × 0.38 pour coller à la courbure de la sphère
    _lM.makeRotationZ(Math.PI);
    _lM.elements[5] *= 0.38;
    _lM.setPosition(_smileP.x, _smileP.y, _smileP.z);
    _mM.multiplyMatrices(_pM, _lM);
    _smIM.setMatrixAt(s.gi, _mM);

    // Capteur NPC loucheur suit le mouton
    if (s.isCross && _crossSensor) {
      _crossSensor.position.set(s.x, groundY + 1.0, s.z);
    }
  }

  _bIM_w.instanceMatrix.needsUpdate  = true;
  _bIM_b.instanceMatrix.needsUpdate  = true;
  _hIM_w.instanceMatrix.needsUpdate  = true;
  _hIM_b.instanceMatrix.needsUpdate  = true;
  _lIM.instanceMatrix.needsUpdate    = true;
  _eIM_s.instanceMatrix.needsUpdate  = true;
  _eIM_p.instanceMatrix.needsUpdate  = true;
  _smIM.instanceMatrix.needsUpdate   = true;
}

// ── UNLOAD ────────────────────────────────────────────────────────────────────
export function unload(_scene) {
  if (_pastNow) _setPast(false);
  undressMountains();
  clearTimeout(_introTimer); _introTimer = null;
  stopOpticModule();
  stopRain();
  clearAmbientPool();
  disposePhotoZone();
  _vicieux?.dispose(); _vicieux = null;
  if (_elderNPC) { disposeGroup(_elderNPC.mesh); _elderNPC = null; }
  if (_redBallNPC) {
    race.dispose(_redBallNPC);
    disposeGroup(_redBallNPC.mesh);
    _redBallNPC = null;
  }
  if (_origTerrainMat) {
    terrainMesh_.material = _origTerrainMat;
    _origTerrainMat = null;
  }

  if (_terrainMesh) { disposeObject(_terrainMesh); scene.remove(_terrainMesh); _terrainMesh = null; }

  _treeObjects.forEach(o => disposeGroup(o));

  if (_rocksMesh) { disposeObject(_rocksMesh); scene.remove(_rocksMesh); }
  _fernsMeshes.forEach(m => { disposeObject(m); scene.remove(m); });
  if (_grassMesh) { disposeObject(_grassMesh); scene.remove(_grassMesh); }

  for (const b of _birds) {
    b.wingL.geometry.dispose(); b.wingL.material.dispose();
    b.wingR.geometry.dispose(); b.wingR.material.dispose();
    scene.remove(b.group);
  }

  _mountainRings.forEach(m => { disposeObject(m); scene.remove(m); });
  _mountainRings.length = 0;

  // Moutons — InstancedMesh
  [_bIM_w, _bIM_b, _hIM_w, _hIM_b, _lIM, _eIM_s, _eIM_p, _smIM].forEach(im => {
    if (im) { scene.remove(im); im.geometry.dispose(); }
  });
  _bIM_w = _bIM_b = _hIM_w = _hIM_b = _lIM = _eIM_s = _eIM_p = _smIM = null;

  [_matWhiteBody, _matBlackBody, _matWhiteFace, _matBlackFace, _matLeg, _matEyeS, _matEyeP, _matSmile].forEach(m => { if (m) m.dispose(); });
  _matWhiteBody = _matBlackBody = _matWhiteFace = _matBlackFace = _matLeg = _matEyeS = _matEyeP = _matSmile = null;

  _flockLights.forEach(pl => scene.remove(pl));
  _flockLights.length = 0;
  _moutonsFluos.length = 0;

  // NPC loucheur
  if (_crossNPC) {
    const idx = npcs.indexOf(_crossNPC);
    if (idx !== -1) npcs.splice(idx, 1);
    _crossNPC = null;
  }
  if (_crossSensor) { scene.remove(_crossSensor); _crossSensor = null; }
  if (_deadTrees) { _deadTrees.children.forEach(m => m.geometry.dispose()); _deadTrees.children[0].material.dispose(); scene.remove(_deadTrees); _deadTrees = null; }
  if (_pastMat) { _pastMat.map.dispose(); _pastMat.dispose(); _pastMat = null; }
  _pastCols = null; _ringCols = null;
  removeVestige(_monolithNPC); _monolithNPC = null;
  if (_tower) { disposeGroup(_tower.g); _tower = null; }
  _unregTower?.(); _unregTower = null;
  if (_doorNPC) { scene.remove(_doorNPC.mesh); _doorNPC = null; }   // npcs vidé par levelManager
  if (_pupitre) { disposeGroup(_pupitre.g); _pupitre = null; }
  if (_mistSea) { _mistSea.g.children[0].geometry.dispose(); _mistSea.g.children.forEach(m => m.material.dispose()); scene.remove(_mistSea.g); _mistSea = null; }
  _mist = 0;

  _treeObjects.length = 0;
  _rocksMesh          = null;
  _fernsMeshes        = [];
  _grassMesh          = null;
  _birds.length       = 0;

  if (_director) { _director.dispose(); _director = null; }
  if (_jukebox)  { _jukebox.dispose();  _jukebox  = null; }
  if (_mecano)   { _mecano.dispose();   _mecano   = null; }
  occupiedPositions.length = 0;
}

export function swapTrees() {}
// Ce que foulent la sonde et les moutons : le relief, plus le sentier du canal. Le décor, lui, se pose sur H3.
export function heightFn(x, z) { return walkHeight(H3(x, z), x, z); }
