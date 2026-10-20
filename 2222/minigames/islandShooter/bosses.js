// Les boss du mode de tir, un par mission — la dernière vague. Chacun a une
// phase où il est intouchable (les missiles ricochent sur ce qui est verrouillé),
// qu'on apprend à attendre ou à défaire :
//   heli  — Marée haute : tourne autour du joueur, rafales marquées au sol, leurres.
//   totem — Les totems : un tiki géant qui surgit du sable avec une attaque parmi trois
//           (pluie d'obus, séisme à sauter, nuée de têtes), puis s'enfouit et ressort ailleurs.
//   hive  — gardé pour une future mission L'escadrille (drones seuls) : un drone-mère géant ;
//           tant que son escorte de drones vit, il est sous bouclier. Rafales marquées,
//           nouvelle escorte régulièrement. Aucune mission ne l'utilise pour l'instant.
//   saucer — L'arène : la soucoupe qui a enlevé le joueur ; trois attaques (rayon qui frappe
//           un cercle à quitter, livraison de droïdes, barrage marqué au sol) séparées par de
//           courtes téléportations où elle est intouchable.
//   mammoth — L'ère glaciaire : arrive de l'horizon ; charge, piétinement, barrissement, et
//           entre deux attaques une armure de givre en plaques à briser.
//   queen — Le grand large : méduse reine au large ; pulse et lâche des éventails de
//           spores, appelle des méduses, plonge et refait surface ailleurs.
import * as THREE from 'three';
import { scene } from '../../world.js';
import { fireBolt, burst } from '../railshooter/shots.js';
import { flashJudge } from '../railshooter/lockon.js';
import { playTone, playNoise } from '../../audio/sfx.js';
import { addCameraShake } from '../../player.js';
import { drawHeli, hideHeli, heliMuzzle, makeLookGroup, makeSaucer, animateSaucer, drawLane, hideLane, LANE_N } from './units.js';
import { lobShell, sporeFan } from './sea.js';
import { spawnFormation, airCount } from './air.js';
import { sfxBossEmerge, sfxQuake, sfxShellFall, sfxWhistle, sfxTrumpet, sfxStomp, sfxSnort, sfxCrash, sfxIceBreak } from './sounds.js';
import { G, rr, seaSpot, landSpot } from './state.js';

const _v = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _zero = new THREE.Vector3();

// say : textes de la mission (dialogues.js) — bossTip est dit la première fois que la parade apparaît.
export function spawnBoss(type, p, texts) {
  const B = {
    kind: 'boss', alive: true, immune: false, hidden: false, flash: 0, tipSaid: false, texts,
    pos: new THREE.Vector3(),
  };
  B.onHit = () => { B.flash = 0.1; };
  B.onKill = () => {
    G.killed++;
    for (let k = 0; k < 3; k++) burst(B.pos, k ? 0xFFAA33 : B.col, 70, 26);
    playTone(120, { dur: 1.4, vol: 0.3, type: 'sawtooth', to: 30, cutoff: 900 });
    addCameraShake(1.2);
    B.dispose();
  };
  B.tip = () => { if (!B.tipSaid && texts.bossTip) { B.tipSaid = true; G.say(texts.bossTip, 3.5); } };
  G.spawned++;
  ({ heli: _heli, totem: _totem, hive: _hive, queen: _queen, saucer: _saucer, mammoth: _mammoth })[type](B, p);
  B.maxHull = B.hull;
  return B;
}

// Tir de boss : télégraphe (tele), puis rafale de n tirs espacés.
function _volley(B, dt, fire) {
  if (B.shots > 0) {
    if ((B.shotT -= dt) <= 0) { fire(); B.shots--; B.shotT = 0.22; }
    return;
  }
  if (B.tele > 0) { if ((B.tele -= dt) <= 0) { B.shots = B.burstN; B.shotT = 0; } return; }
  if ((B.fireT -= dt) <= 0) {
    B.fireT = B.hull <= B.maxHull / 2 ? B.fireEvery[1] : B.fireEvery[0];
    B.tele = 0.6;
    playTone(1200, { dur: 0.5, vol: 0.06, type: 'square', to: 1800 });
  }
}

// Orbite autour du joueur à rayon qui respire ; on rejoint le point d'orbite en douceur.
function _orbit(B, dt, p, rad, alt, speed) {
  B.ang += dt * speed;
  B.rad = rad[0] + (rad[1] - rad[0]) * (0.5 + 0.5 * Math.sin(G.t * 0.4));
  const tx = p.x + Math.sin(B.ang) * B.rad, tz = p.z + Math.cos(B.ang) * B.rad;
  const ty = Math.max(G.H(tx, tz), G.waterY) + alt + Math.sin(G.t * 0.9) * 1.5;
  const k = Math.min(1, dt * 0.9);
  _v.copy(B.pos);
  B.pos.x += (tx - B.pos.x) * k; B.pos.y += (ty - B.pos.y) * k; B.pos.z += (tz - B.pos.z) * k;
  return _v.subVectors(B.pos, _v).divideScalar(Math.max(dt, 1e-4));
}

// ── HÉLICO ───────────────────────────────────────────────────────────────────
// 64 points de coque : à 32, il tombait en 5 s au pilote auto (l'orbite le garde dans le réticule).
function _heli(B, p) {
  const a = Math.atan2(p.x, p.z);
  Object.assign(B, { col: 0xFF2244, hull: 64, value: 600, ang: a, rad: 30, yaw: 0, bank: 0, rot: 0,
    fireT: 4, fireEvery: [3.4, 2.3], tele: 0, shots: 0, shotT: 0, burstN: 3, reinfT: 6, flareT: rr(7, 10), flare: 0 });
  B.pos.set(Math.sin(a) * 170, 30, Math.cos(a) * 170);
  B.update = (dt, p) => {
    B.flash = Math.max(0, B.flash - dt);
    const vel = _orbit(B, dt, p, [22, 30], 14, B.hull <= B.maxHull / 2 ? 0.32 : 0.22);
    const sp = Math.hypot(vel.x, vel.z);
    // Il regarde le joueur pour tirer, sinon le sens de la marche.
    const look = B.tele > 0 || B.shots > 0 ? Math.atan2(p.x - B.pos.x, p.z - B.pos.z) : sp > 0.5 ? Math.atan2(vel.x, vel.z) : B.yaw;
    let dy = look - B.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    B.yaw += dy * Math.min(1, dt * 2.5);
    B.bank += (-dy * 0.6 - B.bank) * Math.min(1, dt * 3);
    B.rot += dt * 28;
    drawHeli(B.pos, B.yaw, B.bank, Math.min(0.25, sp * 0.012), B.rot, B.flash > 0 || (B.tele > 0 && Math.floor(B.tele * 12) % 2 === 0));
    if (G.phase !== 'play') return;
    // Leurres : intouchable un moment, il faut garder ses verrous.
    if (B.immune) {
      B.flare -= dt;
      if (Math.floor(B.flare * 8) !== Math.floor((B.flare + dt) * 8)) burst(B.pos, 0xFFFFEE, 6, 14);
      if (B.flare <= 0) { B.immune = false; B.flareT = rr(7, 10); }
    } else if ((B.flareT -= dt) <= 0) {
      B.immune = true; B.flare = 2;
      playTone(2200, { dur: 0.35, vol: 0.08, type: 'square', to: 600 });
      B.tip();
    }
    _volley(B, dt, () => fireBolt(heliMuzzle(_muzzle), p, G.vel, B.col, null, true, 22));
    if ((B.reinfT -= dt) <= 0) { B.reinfT = 14; G.queueSquad([['grunt', 3]], 8); }
  };
  B.dispose = () => hideHeli();
}

// ── TOTEM GÉANT ──────────────────────────────────────────────────────────────
// Trois attaques, une par sortie du sable, dans un ordre tiré au hasard ; il est
// touchable pendant toute l'attaque (~7 s). Il ne s'enfouit qu'entre deux
// attaques, le temps de changer de place. La première version n'avait qu'une
// attaque (une gerbe d'obus) et s'enfouissait aussitôt : « pénible », fenêtre de
// tir trop courte (retour du 16/10).
//   rain  — pluie d'obus : gerbes de 4 obus en cloche autour du joueur.
//   quake — séisme : il bondit et frappe le sol ; chaque impact envoie une onde
//           qu'on franchit en sautant (3 frappes).
//   swarm — nuée : il crache cinq têtes volantes, puis tire des éventails depuis ses yeux.
// Des sbires arrivent pendant tout le combat (marcheurs et têtes volantes en alternance).
const TOTEM_UP = 7.5, TOTEM_MOVE = 1.2, TOTEM_UNDER = 1.0, TOTEM_SCALE = 4;
const PATTERNS = ['rain', 'quake', 'swarm'];

function _totem(B, p) {
  const { g, body, mark } = makeLookGroup('tiki');
  g.scale.setScalar(TOTEM_SCALE);
  scene.add(g);
  // 96 : à 72 avec les longues fenêtres de tir, il tombait avant d'avoir montré ses trois attaques.
  Object.assign(B, { col: 0xFF6A00, hull: 96, value: 700, state: 'rise', st: TOTEM_MOVE, immune: true, hidden: true,
    order: [...PATTERNS].sort(() => Math.random() - 0.5), pi: 0, pattern: null, said: {}, reinfT: 5, reinfK: 0,
    fireT: 1.2, fireEvery: [2.2, 1.6], tele: 0, shots: 0, shotT: 0, burstN: 4, slams: 0, slamT: 0, lift: 0, spat: 0 });
  mark.material.color.setHex(B.col);
  const spot = landSpot(p, 22, 28) ?? { x: p.x + 24, z: p.z };
  B.pos.set(spot.x, 0, spot.z);
  burst(_v.set(spot.x, G.H(spot.x, spot.z) + 1, spot.z), 0xE8D29A, 60, 14);
  sfxBossEmerge(Math.hypot(spot.x - p.x, spot.z - p.z));

  const begin = () => {
    B.pattern = B.order[B.pi++ % B.order.length];
    if (B.pi % B.order.length === 0) B.order.sort(() => Math.random() - 0.5);
    B.state = 'up'; B.st = TOTEM_UP; B.immune = false; B.hidden = false;
    B.fireT = 1.0; B.tele = 0; B.shots = 0; B.slams = 3; B.slamT = 1.2; B.spat = 0;
    B.burstN = B.pattern === 'rain' ? 4 : 1;
    // La radio annonce chaque attaque la première fois qu'elle sort.
    const tip = B.texts.patternTips?.[B.pattern];
    if (tip && !B.said[B.pattern]) { B.said[B.pattern] = true; G.say(tip, 3.5); }
  };

  B.update = (dt, p) => {
    B.flash = Math.max(0, B.flash - dt);
    B.st -= dt;
    const ground = G.H(B.pos.x, B.pos.z);
    let sink = 0;   // 0 = debout, 1 = sous le sable
    if (B.state === 'rise') {
      sink = Math.max(0, B.st / TOTEM_MOVE);
      if (B.st <= 0) begin();
    } else if (B.state === 'up') {
      if (G.phase === 'play') _totemAttack(B, dt, p);
      if (B.st <= 0 && B.tele <= 0 && B.shots <= 0 && B.lift <= 0) {
        B.state = 'sink'; B.st = TOTEM_MOVE; B.immune = true; B.tip();
        burst(_v.set(B.pos.x, ground + 1, B.pos.z), 0xE8D29A, 40, 12);
      }
    } else if (B.state === 'sink') {
      sink = 1 - Math.max(0, B.st / TOTEM_MOVE);
      if (B.st <= 0) { B.state = 'under'; B.st = TOTEM_UNDER; B.hidden = true; }
    } else {
      sink = 1;
      if (B.st <= 0) {
        const s = landSpot(p, 18, 28);
        if (s) B.pos.set(s.x, 0, s.z);
        burst(_v.set(B.pos.x, G.H(B.pos.x, B.pos.z) + 1, B.pos.z), 0xE8D29A, 60, 14);
        addCameraShake(0.4);
        sfxBossEmerge(B.pos.distanceTo(p));
        B.state = 'rise'; B.st = TOTEM_MOVE;
      }
    }
    // Sbires pendant tout le combat, en alternance marcheurs / têtes volantes (retour du 17/10 : trop facile).
    if (G.phase === 'play' && (B.reinfT -= dt) <= 0) {
      B.reinfT = 9;
      G.queueSquad(B.reinfK++ % 2 ? [['head', 3]] : [['walker', 2]], 10);
    }
    const gy = G.H(B.pos.x, B.pos.z);
    const shake = B.state === 'rise' || B.state === 'sink' ? Math.sin(G.t * 40) * 0.08 : 0;
    g.position.set(B.pos.x, gy - sink * 12 + B.lift + shake, B.pos.z);
    g.rotation.y = Math.atan2(p.x - B.pos.x, p.z - B.pos.z);
    B.pos.y = g.position.y + 6.4;   // le buste, sous le masque
    body.material.emissive.setHex(B.flash > 0 ? 0xFFFFFF : 0x000000);
    mark.material.color.setHex(B.tele > 0 && Math.floor(B.tele * 12) % 2 === 0 ? 0xFFFFFF : B.col);
  };
  B.dispose = () => {
    g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    scene.remove(g);
  };
}

function _totemAttack(B, dt, p) {
  if (B.pattern === 'rain') { _volley(B, dt, () => { lobShell(p, B.col); if (B.shots === B.burstN) sfxShellFall(); }); return; }

  if (B.pattern === 'quake') {
    // Bond : il s'élève 0,5 s puis retombe ; à l'impact, une onde large et rapide.
    if (B.lift > 0 || B.slamT < 0) {
      B.slamT -= dt;
      const u = Math.min(1, -B.slamT / 0.7);
      B.lift = Math.sin(u * Math.PI) * 3;
      if (u >= 1) {
        B.lift = 0; B.slamT = 1.6; B.slams--;
        G.ring(B.pos.x, B.pos.z, B.col, 11, 40);
        burst(_v.set(B.pos.x, G.H(B.pos.x, B.pos.z) + 0.5, B.pos.z), 0xE8D29A, 50, 18);
        addCameraShake(0.7);
        sfxQuake(B.pos.distanceTo(p));
      }
      return;
    }
    if (B.slams > 0) {
      B.slamT -= dt;
      B.tele = B.slamT < 0.5 && B.slamT > 0 ? B.slamT : 0;   // les yeux clignotent avant le bond
      if (B.slamT <= 0) B.slamT = -1e-4;
    }
    return;
  }

  // swarm : cinq têtes au début, puis des éventails de tirs depuis les yeux.
  if (B.spat < 5 && B.st < TOTEM_UP - 0.6 - B.spat * 0.4) {
    const a = Math.random() * Math.PI * 2;
    G.spawnMerc('head', B.pos.x + Math.sin(a) * 2, B.pos.z + Math.cos(a) * 2, B.pos.y + 2);
    B.spat++;
    sfxWhistle(B.pos.distanceTo(p));
  }
  _volley(B, dt, () => {
    const from = _muzzle.set(B.pos.x, B.pos.y + 2, B.pos.z);
    const a0 = Math.atan2(p.x - from.x, p.z - from.z), d = Math.hypot(p.x - from.x, p.z - from.z);
    for (const da of [-0.35, 0, 0.35]) {
      _v.set(from.x + Math.sin(a0 + da) * d, p.y, from.z + Math.cos(a0 + da) * d);
      fireBolt(from, _v, _zero, B.col, null, false, 20);
    }
  });
}

// ── DRONE-MÈRE ───────────────────────────────────────────────────────────────
function _hive(B, p) {
  const g = new THREE.Group();
  const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(4.2, 1), new THREE.MeshBasicMaterial({ wireframe: true, color: 0xB67CFF }));
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.8), new THREE.MeshBasicMaterial({ color: 0x0A0614 }));
  const halo = new THREE.Mesh(new THREE.SphereGeometry(5.2, 16, 12), new THREE.MeshBasicMaterial({ color: 0xB67CFF,
    transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }));
  g.add(wire, core, halo);
  scene.add(g);
  const a = Math.atan2(p.x, p.z);
  Object.assign(B, { col: 0xB67CFF, hull: 64, value: 650, ang: a, rad: 34, fireT: 3, fireEvery: [3.2, 2.2],
    tele: 0, shots: 0, shotT: 0, burstN: 3, escortT: 1 });
  B.pos.set(Math.sin(a) * 160, 35, Math.cos(a) * 160);
  B.update = (dt, p) => {
    B.flash = Math.max(0, B.flash - dt);
    _orbit(B, dt, p, [26, 34], 18, 0.16);
    // Bouclier tant qu'au moins trois drones de son escorte volent.
    const shielded = airCount(B) >= 3;
    if (shielded && !B.immune) B.tip();
    B.immune = shielded;
    if (G.phase === 'play') {
      _volley(B, dt, () => fireBolt(B.pos, p, G.vel, B.col, null, true, 21));
      if ((B.escortT -= dt) <= 0 && airCount(B) < 3) {
        B.escortT = 12;
        spawnFormation(Math.random() < 0.5 ? 'ring' : 'vee', p, { origin: B.pos, escort: B, shooterK: 0.3 });
      }
    }
    g.position.copy(B.pos);
    g.rotation.set(G.t * 0.4, G.t * 0.6, 0);
    wire.material.color.setHex(B.flash > 0 ? 0xFFFFFF : B.col);
    halo.scale.setScalar(shielded ? 1.35 + Math.sin(G.t * 6) * 0.05 : 1);
    halo.material.opacity = shielded ? 0.22 : 0.12;
    core.material.color.setHex(B.tele > 0 && Math.floor(B.tele * 12) % 2 === 0 ? 0xFFFFFF : shielded ? 0x0A0614 : 0x5A2A90);
  };
  B.dispose = () => {
    g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    scene.remove(g);
  };
}

// ── MÉDUSE REINE ─────────────────────────────────────────────────────────────
function _queen(B, p) {
  const g = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xFF4FB0, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 1), new THREE.MeshBasicMaterial({ color: 0xFFFFFF }));
  core.position.y = 1;
  g.add(dome, core);
  const tentMat = new THREE.MeshBasicMaterial({ color: 0xFFB0DA, transparent: true, opacity: 0.7 });
  const tents = [];
  for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2;
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.25, 7, 0.25), tentMat);
    t.position.set(Math.cos(a) * 3.2, -3.5, Math.sin(a) * 3.2);
    tents.push(t); g.add(t);
  }
  scene.add(g);
  const spot = seaSpot(p, 26, 36, 3) ?? { x: p.x, z: p.z + 30 };
  Object.assign(B, { col: 0xFF4FB0, hull: 64, value: 650, state: 'rise', st: 1.4, fireT: 1.5, fireEvery: [2.2, 1.6],
    tele: 0, shots: 0, shotT: 0, burstN: 2, called: false, immune: true, hidden: true });
  B.pos.set(spot.x, G.waterY - 6, spot.z);
  B.update = (dt, p) => {
    B.flash = Math.max(0, B.flash - dt);
    B.st -= dt;
    let depth = 0;
    if (B.state === 'rise') {
      depth = Math.max(0, B.st / 1.4);
      if (B.st <= 0) { B.state = 'up'; B.st = 7; B.called = false; B.immune = false; B.hidden = false; }
    } else if (B.state === 'up') {
      if (G.phase === 'play') {
        _volley(B, dt, () => sporeFan(_muzzle.copy(B.pos).setY(B.pos.y + 1.5), p, B.col, 3));
        if (!B.called && B.st < 4) { B.called = true; G.queueSquad([['medusa', 1]], 6); }
      }
      if (B.st <= 0) { B.state = 'dive'; B.st = 1.2; B.immune = true; B.tip(); }
    } else if (B.state === 'dive') {
      depth = 1 - Math.max(0, B.st / 1.2);
      if (B.st <= 0) { B.state = 'under'; B.st = 2; B.hidden = true; }
    } else {
      depth = 1;
      if (B.st <= 0) {
        const s = seaSpot(p, 24, 36, 3);
        if (s) B.pos.set(s.x, B.pos.y, s.z);
        burst(_v.set(B.pos.x, G.waterY + 0.5, B.pos.z), 0xBFEFFF, 50, 12);
        B.state = 'rise'; B.st = 1.4;
      }
    }
    const swell = B.tele > 0 ? 1 + 0.2 * Math.sin(G.t * 20) : 1 + Math.sin(G.t * 1.6) * 0.05;
    B.pos.y = G.waterY + 1.2 - depth * 9 + Math.sin(G.t * 1.1) * 0.3;
    g.position.copy(B.pos);
    g.scale.set(swell, 1 / swell, swell);
    tents.forEach((t, k) => { t.rotation.set(Math.sin(G.t * 1.4 + k) * 0.25, 0, Math.cos(G.t * 1.2 + k) * 0.25); });
    dome.material.color.setHex(B.flash > 0 ? 0xFFFFFF : B.col);
    core.material.color.setHex(B.tele > 0 && Math.floor(B.tele * 12) % 2 === 0 ? 0xFF4FB0 : 0xFFFFFF);
  };
  B.dispose = () => {
    g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    scene.remove(g);
  };
}

// ── SOUCOUPE ─────────────────────────────────────────────────────────────────
const SAUCER_PATTERNS = ['beam', 'drop', 'barrage'];
const WARP_T = 1.6, SAUCER_UP = 7.5, SAUCER_ALT = 12, BEAM_R = 3.2, BEAM_TELE = 1.3, BEAM_HIT = 0.5;

function _saucer(B, p) {
  const sc = makeSaucer();
  scene.add(sc.g);
  // Cercle de visée du rayon, au sol : il suit le joueur avec du retard, puis le rayon frappe.
  const mark = new THREE.Mesh(new THREE.RingGeometry(BEAM_R - 0.25, BEAM_R, 48), new THREE.MeshBasicMaterial({ color: 0xFF4FA0,
    transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  mark.rotation.x = -Math.PI / 2; mark.visible = false;
  scene.add(mark);
  Object.assign(B, { col: 0x7FE3E0, hull: 110, value: 800, state: 'warp', st: WARP_T, immune: true,
    order: [...SAUCER_PATTERNS].sort(() => Math.random() - 0.5), pi: 0, pattern: null, said: {},
    fireT: 1, fireEvery: [2.0, 1.4], tele: 0, shots: 0, shotT: 0, burstN: 3, ang: Math.random() * 6.28, rad: 20,
    tx: p.x, tz: p.z, mx: p.x, mz: p.z, beamT: 0, strikeT: 0, drops: 0, dropT: 0, reinfT: 8, reinfK: 0 });
  B.pos.set(p.x + 30, 40, p.z + 30);

  const begin = () => {
    B.pattern = B.order[B.pi++ % B.order.length];
    if (B.pi % B.order.length === 0) B.order.sort(() => Math.random() - 0.5);
    B.state = 'up'; B.st = SAUCER_UP; B.immune = false;
    B.fireT = 1; B.tele = 0; B.shots = 0; B.strikeT = BEAM_TELE + 0.4; B.beamT = 0; B.drops = 0; B.dropT = 0.8;
    B.mx = p.x; B.mz = p.z;
    // Livraison : elle part se poser au-dessus d'un point du terrain, à l'écart du joueur.
    const a = Math.random() * Math.PI * 2, r = Math.min(G.bound - 6, 18);
    B.tx = Math.sin(a) * r; B.tz = Math.cos(a) * r;
    const tip = B.texts.patternTips?.[B.pattern];
    if (tip && !B.said[B.pattern]) { B.said[B.pattern] = true; G.say(tip, 3.5); }
  };

  B.update = (dt, p) => {
    B.flash = Math.max(0, B.flash - dt);
    B.st -= dt;
    let tx, ty, tz, speed = 1.6;
    if (B.state === 'warp') {
      // Téléportation : elle file en hauteur vers sa prochaine position, intouchable.
      const a = B.ang += dt * 2.5;
      tx = p.x + Math.sin(a) * 22; tz = p.z + Math.cos(a) * 22; ty = SAUCER_ALT + 10; speed = 3;
      if (B.st <= 0) begin();
    } else {
      if (B.pattern === 'beam') {
        // Le cercle rattrape le joueur avec retard ; la soucoupe se place au-dessus.
        const k = Math.min(1, dt * 1.1);
        B.mx += (p.x - B.mx) * k; B.mz += (p.z - B.mz) * k;
        tx = B.mx; tz = B.mz; ty = SAUCER_ALT;
      } else if (B.pattern === 'drop') {
        tx = B.tx; tz = B.tz; ty = SAUCER_ALT - 2;
      } else {
        B.ang += dt * 0.35;
        tx = p.x + Math.sin(B.ang) * 20; tz = p.z + Math.cos(B.ang) * 20; ty = SAUCER_ALT + 2;
      }
      if (G.phase === 'play') _saucerAttack(B, sc, mark, dt, p);
      if (B.st <= 0 && B.beamT <= 0 && B.shots <= 0) {
        B.state = 'warp'; B.st = WARP_T; B.immune = true; B.tip();
        sc.beam.visible = false; mark.visible = false;
        playTone(300, { dur: 0.6, vol: 0.1, type: 'sine', to: 2400 });
      }
    }
    const k = Math.min(1, dt * speed);
    B.pos.x += (tx - B.pos.x) * k; B.pos.y += (ty - B.pos.y) * k; B.pos.z += (tz - B.pos.z) * k;
    sc.g.position.copy(B.pos);
    animateSaucer(sc, G.t * (B.state === 'warp' ? 4 : 1), B.state === 'warp' || B.tele > 0);
    sc.lens.material.emissive.setHex(B.flash > 0 ? 0xFFFFFF : 0x000000);
    if (sc.beam.visible) {
      sc.beam.scale.set(1, Math.max(0.1, B.pos.y - 1), 1);
      sc.beam.material.opacity = 0.3 + Math.sin(G.t * 18) * 0.08;
    }
  };
  B.dispose = () => {
    for (const o of [sc.g, mark]) {
      o.traverse(c => { if (c.isMesh) { c.geometry.dispose(); c.material.dispose(); } });
      scene.remove(o);
    }
  };
}

function _saucerAttack(B, sc, mark, dt, p) {
  // Renforts pendant tout le combat : droïdes et drones en alternance.
  if ((B.reinfT -= dt) <= 0) {
    B.reinfT = 9;
    G.queueSquad(B.reinfK++ % 2 ? [['air:vee', 1], ['droidY', 1]] : [['droidR', 3]], 12);
  }

  if (B.pattern === 'beam') {
    mark.visible = true;
    mark.position.set(B.mx, G.H(B.mx, B.mz) + 0.08, B.mz);
    if (B.beamT > 0) {
      // Le rayon frappe : touché si on est resté dans le cercle.
      B.beamT -= dt;
      if (!B.hitDone && Math.hypot(p.x - B.mx, p.z - B.mz) < BEAM_R) { B.hitDone = true; G.hurt(); }
      if (B.beamT <= 0) { sc.beam.visible = false; B.strikeT = BEAM_TELE + 0.6; }
      return;
    }
    B.strikeT -= dt;
    B.tele = B.strikeT < BEAM_TELE ? B.strikeT : 0;
    const blink = B.tele > 0 && Math.floor(B.tele * (B.tele < 0.4 ? 16 : 6)) % 2 === 0;
    mark.material.color.setHex(blink ? 0xFFFFFF : 0xFF4FA0);
    mark.scale.setScalar(B.tele > 0 ? 0.8 + 0.2 * (B.tele / BEAM_TELE) : 1);
    if (B.strikeT <= 0 && B.st > 0.8) {
      B.beamT = BEAM_HIT; B.hitDone = false; B.tele = 0;
      sc.beam.visible = true;
      playTone(1800, { dur: 0.5, vol: 0.14, type: 'sawtooth', to: 200, cutoff: 3000 });
      playNoise(800, { dur: 0.5, vol: 0.18, q: 1 });
      addCameraShake(0.3);
    }
    return;
  }
  mark.visible = false;

  if (B.pattern === 'drop') {
    // Livraison : le rayon descend et dépose deux droïdes, deux fois.
    if (B.drops < 2 && (B.dropT -= dt) <= 0) {
      B.drops++; B.dropT = 3;
      sc.beam.visible = true;
      for (const [kind, dx] of [['droidR', -1.5], ['droidB', 1.5]]) G.spawnMerc(kind, B.tx + dx, B.tz, null);
      burst(_v.set(B.tx, 1, B.tz), 0xBFF8FF, 40, 10);
      playTone(400, { dur: 0.7, vol: 0.12, type: 'sine', to: 120 });
      setTimeout(() => { sc.beam.visible = false; }, 900);
    }
    return;
  }

  _volley(B, dt, () => fireBolt(_muzzle.copy(B.pos).setY(B.pos.y - 1.2), p, G.vel, B.col, null, true, 22));
}

// ── MAMOUTH ──────────────────────────────────────────────────────────────────
// Il arrive de l'horizon (la crête de la cuvette) et ne s'enfouit ni ne se téléporte :
// sa phase intouchable est une armure de givre. Trois attaques, dans un ordre tiré au
// hasard, touchable pendant chacune :
//   charge  — trop près, il recule d'abord pour prendre de l'élan ; il gratte le sol (couloir
//             marqué au sol), puis fonce ; s'il finit dans la pente de la cuvette, il reste
//             sonné (dégâts ×2) ; s'il passe sur un trou du lac gelé, il passe au travers de la
//             glace et reste pris deux fois plus longtemps. Deux charges par attaque.
//   stomp   — il se cabre trois fois ; chaque coup envoie une onde à sauter et fend le lac.
//   trumpet — il barrit (une meute ou un rhinocéros accourt), puis souffle trois éventails
//             d'éclats de glace depuis sa trompe.
// Après chaque attaque, six plaques de givre poussent sur son dos et sa tête : des cibles à
// part (3 coups chacune). Tant qu'il en reste une, lui est intouchable ; brisées, il chancelle (×2).
const MAM_SCALE = 3, MAM_WALK = 3.4, MAM_RUN = 22, MAM_HIT_R = 4.5, MAM_PATTERNS = ['charge', 'stomp', 'trumpet'];
const MAM_AIM = 1.5, MAM_BACK = 22, STUN_T = 3.2, ICE_STUN_T = 6.5, STAGGER_T = 2.8, FROST_GROW = 1.6, PLATE_HULL = 3;
const PLATES = [[0.5, 3.3, 0.2], [-0.5, 3.3, 0.2], [0, 3.55, -0.6], [0.55, 3.0, -1.0], [-0.55, 3.0, -1.0], [0, 3.85, 1.25]];
const TRUNK_TIP = new THREE.Vector3(0, 0.55, 2.55);
const LANE_BOSS = LANE_N - 1;   // les rhinocéros prennent les autres couloirs

function _mammoth(B, p) {
  const { g, body, mark, legs } = makeLookGroup('mammoth');
  g.scale.setScalar(MAM_SCALE);
  g.rotation.order = 'YXZ';
  scene.add(g);
  const plateGeo = new THREE.IcosahedronGeometry(0.42, 0);
  const plates = PLATES.map(([x, y, z]) => {
    const mesh = new THREE.Mesh(plateGeo, new THREE.MeshLambertMaterial({ color: 0xCFF4FF, emissive: 0x2A6A88, flatShading: true,
      transparent: true, opacity: 0.92 }));
    mesh.position.set(x, y, z); mesh.visible = false;
    g.add(mesh);
    const pl = { kind: 'plate', col: 0x9FE8FF, hull: PLATE_HULL, value: 40, alive: false, pos: new THREE.Vector3(), mesh, flash: 0 };
    pl.onHit = () => { pl.flash = 0.1; };
    pl.onKill = () => { mesh.visible = false; burst(pl.pos, 0xCFF4FF, 26, 12); sfxIceBreak(10); };
    return pl;
  });
  // Il entre par la crête d'en face (vu du joueur, de l'autre côté de la cuvette).
  const a = (Math.hypot(p.x, p.z) > 5 ? Math.atan2(-p.x, -p.z) : Math.random() * 6.28) + rr(-0.5, 0.5);
  Object.assign(B, { col: 0xFF6A00, hull: 140, value: 900, state: 'arrive', st: 9, immune: false, weak: 1,
    order: [...MAM_PATTERNS].sort(() => Math.random() - 0.5), pi: 0, pattern: null, said: {}, stunSaid: false,
    yaw: a + Math.PI, walk: 0, step: 0, stride: 0, rear: 0, tele: 0, fireT: 3, reinfT: 8, reinfK: 0,
    sub: null, subT: 0, n: 0, hitDone: false, laneYaw: 0, runD: 0, crackT: 0, puffT: 0 });
  B.pos.set(Math.sin(a) * (G.bound + 10), 0, Math.cos(a) * (G.bound + 10));
  B.ground = new THREE.Vector3().copy(B.pos);
  B.g = g;
  sfxTrumpet(40);
  B.targets = out => { for (const pl of plates) if (pl.alive) out.push(pl); };

  const begin = () => {
    B.pattern = B.order[B.pi++ % B.order.length];
    if (B.pi % B.order.length === 0) B.order.sort(() => Math.random() - 0.5);
    B.state = 'attack'; B.immune = false; B.weak = 1;
    B.sub = B.pattern === 'charge' ? 'back' : 'wait'; B.subT = B.pattern === 'charge' ? 3 : 0.8;
    B.n = B.pattern === 'charge' ? 2 : 3; B.hitDone = false;
    if (B.pattern === 'charge') sfxSnort(B.ground.distanceTo(p));
    const tip = B.texts.patternTips?.[B.pattern];
    if (tip && !B.said[B.pattern]) { B.said[B.pattern] = true; G.say(tip, 3.5); }
  };
  const frost = () => {
    B.state = 'frost'; B.st = FROST_GROW; B.immune = true; B.weak = 1;
    for (const pl of plates) { pl.alive = true; pl.hull = PLATE_HULL; pl.mesh.visible = true; pl.mesh.scale.setScalar(0.01); }
    playTone(2600, { dur: 1.2, vol: 0.06, type: 'sine', to: 900 });
    playNoise(5000, { dur: 1.2, vol: 0.06, to: 2000, q: 2 });
    B.tip();
  };

  B.update = (dt, p) => {
    B.flash = Math.max(0, B.flash - dt);
    B.st -= dt;
    const gx = B.ground.x, gz = B.ground.z, toP = Math.atan2(p.x - gx, p.z - gz), d = Math.hypot(p.x - gx, p.z - gz);
    let speed = 0, face = toP, rear = 0;
    if (B.state !== 'attack') B.tele = 0;

    if (B.state === 'arrive') {
      speed = MAM_WALK * 1.5;
      if (d < 26 || B.st <= 0) begin();
    } else if (B.state === 'attack') {
      ({ speed, face, rear } = _mammothAttack(B, dt, p, d, toP));
      if (B.sub === 'done') frost();
    } else if (B.state === 'frost') {
      const u = 1 - Math.max(0, B.st / FROST_GROW);
      for (const pl of plates) if (pl.alive) pl.mesh.scale.setScalar(u);
      if (B.st <= 0) B.state = 'armored';
    } else if (B.state === 'armored') {
      // Il garde ses distances et tire un éclat de sa trompe de temps en temps.
      speed = d > 26 ? MAM_WALK : d < 16 ? -MAM_WALK * 0.6 : 0;
      if (G.phase === 'play' && (B.fireT -= dt) <= 0) { B.fireT = 2.6; fireBolt(_trunk(g), p, G.vel, B.col, null, true, 20); }
      if (!plates.some(pl => pl.alive)) {
        B.state = 'stagger'; B.st = STAGGER_T; B.immune = false; B.weak = 2;
        flashJudge(B.texts.armorBroken, '#9FE8FF');
        addCameraShake(0.4);
      }
    } else if (B.state === 'stagger') {
      rear = -0.15 + Math.sin(G.t * 5) * 0.05;
      if (B.st <= 0) begin();
    }

    // Renforts pendant tout le combat : une meute, puis des tératornis.
    if (G.phase === 'play' && B.state !== 'arrive' && (B.reinfT -= dt) <= 0) {
      B.reinfT = 11;
      G.queueSquad(B.reinfK++ % 2 ? [['air:gyre', 1]] : [['wolf', 3]], 10);
    }

    // Déplacement : il tourne vers face, avance (ou recule) dans son axe, reste dans la cuvette
    // sauf pendant l'arrivée et la charge (qui peut finir dans la pente).
    let dy = face - B.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    B.yaw += dy * Math.min(1, dt * (B.sub === 'run' ? 0 : 2));
    B.ground.x += Math.sin(B.yaw) * speed * dt; B.ground.z += Math.cos(B.yaw) * speed * dt;
    const r = Math.hypot(B.ground.x, B.ground.z), lim = G.bound - 4;
    // Revenu de la pente après une charge : il redescend dans la cuvette sans à-coup.
    if (r > lim && B.state !== 'arrive' && B.sub !== 'run' && B.sub !== 'stun') { const k = Math.max(lim / r, 1 - 6 * dt / r); B.ground.x *= k; B.ground.z *= k; }
    B.rear += (rear - B.rear) * Math.min(1, dt * 8);
    B.stride += ((Math.abs(speed) > 0.1 ? 1 : 0) - B.stride) * Math.min(1, dt * 5);
    B.walk += dt * Math.abs(speed) * 0.8;
    if (Math.floor(B.walk / Math.PI) !== B.step) {
      B.step = Math.floor(B.walk / Math.PI);
      sfxStomp(d);
      if (d < 18) addCameraShake(0.08);
    }
    legs.forEach(l => { l.rotation.x = Math.sin(B.walk + l.userData.gait) * 0.35 * B.stride; });
    B.ground.y = G.H(B.ground.x, B.ground.z);
    g.position.set(B.ground.x, B.ground.y + Math.max(0, -B.rear) * 1.5 - (B.icy ? 1.6 : 0), B.ground.z);
    g.rotation.set(B.rear * 0.5, B.yaw, Math.sin(G.t * 1.3) * 0.02);
    g.updateMatrixWorld();
    g.localToWorld(B.pos.set(0, 2.3, 0));
    for (const pl of plates) {
      pl.flash = Math.max(0, pl.flash - dt);
      pl.mesh.getWorldPosition(pl.pos);
      pl.mesh.material.emissive.setHex(pl.flash > 0 ? 0xFFFFFF : 0x2A6A88);
    }
    const hot = B.tele > 0 && Math.floor(B.tele * 12) % 2 === 0;
    body.material.emissive.setHex(B.flash > 0 ? 0xFFFFFF : 0x000000);
    // Givre : le pelage blanchit tant que l'armure tient ; sonné ou chancelant, ses défenses clignotent en or.
    body.material.color.setHex(B.immune ? 0xC8E4F4 : 0xFFFFFF);
    mark.material.color.setHex(hot ? 0xFFFFFF : B.weak > 1 && Math.floor(G.t * 8) % 2 === 0 ? 0xFFE14D : 0xFFB347);
  };
  B.dispose = () => {
    hideLane(LANE_BOSS);
    g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    scene.remove(g);
  };
}

const _trunkV = new THREE.Vector3();
function _trunk(g) { return g.localToWorld(_trunkV.copy(TRUNK_TIP)); }

// Une attaque du mamouth ; renvoie ce que fait son corps (vitesse, cap visé, cabrage).
function _mammothAttack(B, dt, p, d, toP) {
  const out = { speed: 0, face: toP, rear: 0 };
  B.subT -= dt;
  B.tele = 0;
  if (G.phase !== 'play') { hideLane(LANE_BOSS); return out; }

  if (B.pattern === 'charge') {
    if (B.sub === 'back') {
      // À reculons, face au joueur, jusqu'à avoir de la place (au plus 3 s).
      out.speed = d < MAM_BACK ? -MAM_WALK * 1.6 : 0;
      if (d >= MAM_BACK || B.subT <= 0) { B.sub = 'aim'; B.subT = MAM_AIM; }
    } else if (B.sub === 'aim') {
      // Il gratte le sol face au joueur ; le couloir se fige la dernière demi-seconde.
      if (B.subT > 0.5) B.laneYaw = toP;
      out.face = B.laneYaw;
      B.tele = B.subT;
      const k = 0.35 + 0.65 * (Math.floor(B.subT * (B.subT < 0.5 ? 14 : 5)) % 2);
      drawLane(LANE_BOSS, B.ground.x, B.ground.y + 0.1, B.ground.z, B.laneYaw, 70, 7, B.col, k);
      if ((B.puffT -= dt) <= 0) { B.puffT = 0.3; burst(_v.set(B.ground.x, B.ground.y + 0.4, B.ground.z), 0xF4F8FF, 10, 6); }
      if (B.subT <= 0) { B.sub = 'run'; B.runD = 0; B.hitDone = false; B.yaw = B.laneYaw; hideLane(LANE_BOSS); playTone(80, { dur: 0.8, vol: 0.2, type: 'sawtooth', to: 50, cutoff: 500 }); }
    } else if (B.sub === 'run') {
      out.face = B.yaw; out.speed = MAM_RUN;
      B.runD += MAM_RUN * dt;
      if (!B.hitDone && Math.hypot(p.x - B.ground.x, p.z - B.ground.z) < MAM_HIT_R) { B.hitDone = true; G.hurt(); }
      if ((B.crackT -= dt) <= 0) { B.crackT = 0.25; G.impact?.(B.ground.x, B.ground.z, 1); }
      if (G.hole?.(B.ground.x, B.ground.z)) {
        // Il passe au travers de la glace : pris dans l'eau jusqu'au ventre.
        B.sub = 'stun'; B.subT = ICE_STUN_T; B.weak = 2; B.icy = true;
        burst(_v.set(B.ground.x, 0.5, B.ground.z), 0xBFE4F0, 70, 16);
        sfxIceBreak(d); sfxCrash(d); addCameraShake(0.6);
        flashJudge(B.texts.stunned, '#9FE8FF');
        if (!B.iceSaid && B.texts.iceTip) { B.iceSaid = true; G.say(B.texts.iceTip, 3.5); }
      } else if (Math.hypot(B.ground.x, B.ground.z) > G.bound + 2) {
        // Il finit dans la pente : choc, sonné.
        B.sub = 'stun'; B.subT = STUN_T; B.weak = 2;
        burst(_v.set(B.ground.x, B.ground.y + 3, B.ground.z), 0xF4F8FF, 60, 16);
        sfxCrash(d); addCameraShake(0.6);
        flashJudge(B.texts.stunned, '#FFE14D');
        if (!B.stunSaid && B.texts.stunTip) { B.stunSaid = true; G.say(B.texts.stunTip, 3); }
      } else if (B.runD > 80) { B.sub = 'stun'; B.subT = 0.8; }
    } else if (B.sub === 'stun') {
      out.face = B.yaw;
      out.rear = -0.12 + Math.sin(G.t * 6) * 0.05;
      if (B.subT <= 0) {
        B.weak = 1; B.icy = false;
        if (--B.n > 0) { B.sub = 'back'; B.subT = 3; sfxSnort(d); } else B.sub = 'done';
      }
    }
    return out;
  }

  if (B.pattern === 'stomp') {
    // Il avance doucement, se cabre (0,7 s), retombe : onde large et rapide, le lac se fend.
    if (B.sub === 'wait') {
      out.speed = d > 14 ? MAM_WALK * 0.6 : 0;
      B.tele = B.subT < 0.5 ? B.subT : 0;
      if (B.subT <= 0) { B.sub = 'rear'; B.subT = 0.7; playTone(140, { dur: 0.6, vol: 0.12, type: 'sawtooth', to: 220, cutoff: 900 }); }
    } else if (B.sub === 'rear') {
      out.rear = -Math.sin((1 - B.subT / 0.7) * Math.PI * 0.5) * 0.9;
      if (B.subT <= 0) {
        const fx = B.ground.x + Math.sin(B.yaw) * 5, fz = B.ground.z + Math.cos(B.yaw) * 5;
        G.ring(fx, fz, B.col, 12, 42);
        G.impact?.(fx, fz, 2);
        burst(_v.set(fx, G.H(fx, fz) + 0.5, fz), 0xF4F8FF, 60, 18);
        addCameraShake(0.7);
        sfxQuake(d);
        B.sub = --B.n > 0 ? 'wait' : 'done'; B.subT = 1.6;
      }
    }
    return out;
  }

  // trumpet : trompe levée, barrissement et renforts, puis trois éventails d'éclats de glace.
  if (B.sub === 'wait') {
    out.rear = -0.25; B.tele = B.subT;
    if (B.subT <= 0) {
      sfxTrumpet(d);
      G.queueSquad(B.reinfK % 2 ? [['rhino', 1]] : [['wolf', 3]], 12);
      B.sub = 'fan'; B.subT = 0.6;
    }
  } else if (B.sub === 'fan') {
    out.rear = -0.1;
    if (B.subT <= 0) {
      const from = _trunk(B.g), a0 = Math.atan2(p.x - from.x, p.z - from.z), dd = Math.hypot(p.x - from.x, p.z - from.z);
      for (const da of [-0.5, -0.25, 0, 0.25, 0.5]) {
        _v.set(from.x + Math.sin(a0 + da) * dd, p.y, from.z + Math.cos(a0 + da) * dd);
        fireBolt(from, _v, _zero, 0x9FE8FF, null, false, 19);
      }
      playNoise(4500, { dur: 0.35, vol: 0.1, to: 1500, q: 2 });
      B.sub = --B.n > 0 ? 'fan' : 'done'; B.subT = 0.9;
    }
  }
  return out;
}
