// Les boss du mode de tir, un par mission — la dernière vague. Coques baissées d'un tiers le 17/12 (posées pour
// l'ancien verrouillage à 8 verrous ; à 2 verrous par cible, un combat durait des dizaines de salves identiques),
// compensées par la densité : tirs plus serrés, renforts plus fréquents, moins de temps morts. Chacun a une
// phase où il est intouchable (les missiles ricochent sur ce qui est verrouillé),
// qu'on apprend à attendre ou à défaire :
//   heli  — Marée haute : tourne autour du joueur, rafales marquées au sol, leurres, barils qui dévalent la plage.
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
//           spores, appelle des méduses, plonge (un raz-de-marée déferle, à sauter) et refait surface ailleurs.
//   dragon — Le donjon (vu de haut) : dragon 8 bits en voxels, au centre de sa salle ; souffle
//           de feu en cône annoncé au sol, éventail de boules de feu, squelettes appelés par
//           les portes. Sous la moitié de sa vie, il plonge dans le sol entre deux attaques
//           (intouchable) et ressort ailleurs dans la salle. Il ne vole pas.
//   coeur — Pluie infinie (station de la montagne) : la tour-turbine au sommet, un orage enfermé derrière
//           son hublot. Quatre antennes l'alimentent, une par élément ; tant qu'une est debout il est
//           intouchable et lance, à tour de rôle, l'attaque des antennes encore debout. On choisit
//           l'ordre dans lequel on les abat ; les quatre à terre, le hublot vire au rouge. Le Cœur a
//           sa propre attaque dans le tour (anneaux pointillés qui s'élargissent : on passe par un
//           trou) ; à la moitié de sa vie, les quatre antennes se relèvent (retours du 03/11).
import * as THREE from 'three';
import { scene } from '../../world.js';
import { fireBolt, burst } from '../railshooter/shots.js';
import { flashJudge } from '../railshooter/lockon.js';
import { playTone, playNoise } from '../../audio/sfx.js';
import { addCameraShake } from '../../player.js';
import { drawHeli, hideHeli, heliMuzzle, makeLookGroup, makeSaucer, animateSaucer, drawLane, hideLane, LANE_N } from './units.js';
import { lobShell, sporeFan } from './sea.js';
import { spawnFormation, airCount } from './air.js';
import { sfxBossEmerge, sfxQuake, sfxShellFall, sfxWhistle, sfxTrumpet, sfxStomp, sfxSnort, sfxCrash, sfxIceBreak, sfxRoar, sfxSink } from './sounds.js';
import { lob, zap, ring, addFog, ELEMENT_COL } from './hazards.js';
import { G, rr, seaSpot, landSpot, sayOnce } from './state.js';
import { spawnTide } from './tide.js';

// PV des boss et de leurs parties ÷5 depuis le 23/12 (provisoire, à affiner en jouant) : le rechargement entre deux salves
// et les 2 verrous par salve (index.js) divisent les dégâts par seconde par ~10 ; sans ça, 1 à 3 min de tir par boss.
// Les valeurs écrites plus bas restent celles d'avant.
export const BOSS_HULL_K = 0.2;
const _v = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _d = new THREE.Object3D(), _barrelCol = new THREE.Color();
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
    G.dropLoot?.(B.pos, true);
    for (let k = 0; k < 3; k++) burst(B.pos, k ? 0xFFAA33 : B.col, 70, 26);
    playTone(120, { dur: 1.4, vol: 0.3, type: 'sawtooth', to: 30, cutoff: 900 });
    addCameraShake(1.2);
    B.dispose();
  };
  B.tip = () => { if (!B.tipSaid && texts.bossTip) { B.tipSaid = true; G.say(texts.bossTip, 3.5); } };
  G.spawned++;
  ({ heli: _heli, totem: _totem, hive: _hive, queen: _queen, saucer: _saucer, mammoth: _mammoth, dragon: _dragon, coeur: _coeur })[type](B, p);
  B.hull = Math.ceil(B.hull * BOSS_HULL_K);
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
// 42 points de coque (64 jusqu'au 17/12 ; à 32, il tombait en 5 s au pilote auto avec l'ancien verrouillage).
// Barils (16/12) : il en largue deux, qui tombent entre lui et le joueur puis dévalent vers lui. On les saute,
// ou on les abat (une touche). Condamné, un baril ne blesse plus.
const BARREL_N = 4, BARREL_EVERY = [8, 11], BARREL_FALL = 0.8, BARREL_SPEED = 11, BARREL_T = 3.2;
const BARREL_R = 1.3, BARREL_AIR = 0.8;   // contact ; au-dessus de BARREL_AIR, le joueur saute par-dessus

function _heli(B, p) {
  const a = Math.atan2(p.x, p.z);
  Object.assign(B, { col: 0xFF2244, hull: 42, value: 600, ang: a, rad: 30, yaw: 0, bank: 0, rot: 0,
    fireT: 4, fireEvery: [2.8, 1.9], tele: 0, shots: 0, shotT: 0, burstN: 3, reinfT: 6, flareT: rr(7, 10), flare: 0,
    barrelT: rr(4, 6) });
  const geo = new THREE.CylinderGeometry(0.55, 0.55, 1.2, 12).rotateZ(Math.PI / 2);
  const barrelMesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xFFFFFF }), BARREL_N);
  barrelMesh.frustumCulled = false;
  scene.add(barrelMesh);
  const barrels = Array.from({ length: BARREL_N }, (_, i) => {
    const b = { kind: 'drone', pos: new THREE.Vector3(), alive: false, col: 0xFF6A00, hull: 1, value: 15,
      i, state: 'fall', t: 0, dist: 20, fx: 0, fz: 0, fy: 0, tx: 0, tz: 0, dx: 0, dz: 0, spin: 0 };
    b.onKill = () => { burst(b.pos, 0xFFB347, 30, 14); sfxCrash(b.dist); };
    return b;
  });
  const _boom = b => { b.alive = false; burst(b.pos, 0xFF6A00, 24, 12); };
  const _drop = p => {
    const toHeli = Math.atan2(B.pos.x - p.x, B.pos.z - p.z);
    for (const side of [-1, 1]) {
      const b = barrels.find(b => !b.alive);
      const s = landSpot(p, 13, 17, toHeli + side * 0.35);
      if (!b || !s) continue;
      Object.assign(b, { alive: true, hull: 1, doomed: false, inbound: 0, state: 'fall', t: 0, spin: 0,
        fx: B.pos.x, fy: B.pos.y - 1.5, fz: B.pos.z, tx: s.x, tz: s.z });
      b.pos.set(b.fx, b.fy, b.fz);
    }
    sfxShellFall();
    sayOnce('barrelTip');
  };
  const _updateBarrels = (dt, p) => {
    for (const b of barrels) {
      if (!b.alive) { _d.position.set(0, -999, 0); _d.scale.setScalar(0.001); _d.updateMatrix(); barrelMesh.setMatrixAt(b.i, _d.matrix); continue; }
      b.t += dt;
      b.dist = b.pos.distanceTo(p);
      if (b.state === 'fall') {
        const u = Math.min(1, b.t / BARREL_FALL);
        b.pos.set(b.fx + (b.tx - b.fx) * u, 0, b.fz + (b.tz - b.fz) * u);
        b.pos.y = b.fy + (G.H(b.pos.x, b.pos.z) + 0.55 - b.fy) * u * u;
        if (u >= 1) {
          // Il vise où sera le joueur, comme la boule du glyptodonte.
          const tx = p.x + G.vel.x * 0.5 - b.pos.x, tz = p.z + G.vel.z * 0.5 - b.pos.z, l = Math.hypot(tx, tz) || 1;
          b.dx = tx / l; b.dz = tz / l; b.state = 'roll'; b.t = 0;
          G.impact?.(b.pos.x, b.pos.z, 1);
          playNoise(240, { dur: BARREL_T, vol: 0.07, q: 0.8, to: 160 });
        }
      } else {
        const nx = b.pos.x + b.dx * BARREL_SPEED * dt, nz = b.pos.z + b.dz * BARREL_SPEED * dt;
        if (b.t > BARREL_T || G.H(nx, nz) < G.waterY - 0.3) { _boom(b); continue; }
        b.pos.set(nx, G.H(nx, nz) + 0.55, nz);
        b.spin += BARREL_SPEED * dt / 0.55;
        const airborne = p.y - G.H(p.x, p.z) > BARREL_AIR;
        if (G.phase === 'play' && !b.doomed && !airborne && Math.hypot(p.x - b.pos.x, p.z - b.pos.z) < BARREL_R) {
          G.hurt(); _boom(b); sfxCrash(0);
          continue;
        }
      }
      _d.position.copy(b.pos);
      _d.rotation.set(b.spin, Math.atan2(b.dx, b.dz), 0, 'YXZ');
      _d.scale.setScalar(1);
      _d.updateMatrix();
      barrelMesh.setMatrixAt(b.i, _d.matrix);
      barrelMesh.setColorAt(b.i, _barrelCol.setHex(b.state === 'fall' || Math.floor(b.t * 8) % 2 ? 0xFF6A00 : 0xFFD24A));
    }
    barrelMesh.instanceMatrix.needsUpdate = true;
    if (barrelMesh.instanceColor) barrelMesh.instanceColor.needsUpdate = true;
  };
  B.targets = out => { for (const b of barrels) if (b.alive) out.push(b); };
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
    if ((B.reinfT -= dt) <= 0) { B.reinfT = 11; G.queueSquad([['grunt', 3]], 8); }
    if ((B.barrelT -= dt) <= 0) { B.barrelT = rr(...BARREL_EVERY); _drop(p); }
  };
  // Abattu, l'hélico emporte ses barils (B.dispose, appelé par onKill).
  const update = B.update;
  B.update = (dt, p) => { update(dt, p); _updateBarrels(dt, p); };
  B.dispose = () => {
    hideHeli();
    scene.remove(barrelMesh); barrelMesh.geometry.dispose(); barrelMesh.material.dispose();
  };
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
  Object.assign(B, { col: 0xFF6A00, hull: 62, value: 700, state: 'rise', st: TOTEM_MOVE, immune: true, hidden: true,
    order: [...PATTERNS].sort(() => Math.random() - 0.5), pi: 0, pattern: null, said: {}, reinfT: 5, reinfK: 0,
    fireT: 1.2, fireEvery: [1.9, 1.3], tele: 0, shots: 0, shotT: 0, burstN: 4, slams: 0, slamT: 0, lift: 0, spat: 0 });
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
      B.reinfT = 7;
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
  Object.assign(B, { col: 0xFF4FB0, hull: 42, value: 650, state: 'rise', st: 1.4, fireT: 1.5, fireEvery: [1.9, 1.3],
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
        if (!B.called && B.st < 5) { B.called = true; G.queueSquad([['medusa', 1]], 6); }
      }
      if (B.st <= 0) { B.state = 'dive'; B.st = 1.2; B.immune = true; B.tip(); }
    } else if (B.state === 'dive') {
      depth = 1 - Math.max(0, B.st / 1.2);
      if (B.st <= 0) {
        B.state = 'under'; B.st = 2; B.hidden = true;
        // Raz-de-marée (16/12) : sa plongée soulève la mer, un rouleau déferle sur la plage pendant qu'elle est intouchable.
        if (G.phase === 'play') spawnTide(B.pos.x, B.pos.z, p, true);
      }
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
// Vue de haut (l'arène depuis le 25/10) : plus basse, plus près, et la téléportation ne monte pas jusqu'à la
// caméra (28 u) ; au-dessus du joueur pendant le rayon, elle devient translucide pour laisser voir le cercle.
const TOP_ALT = 9, TOP_WARP_UP = 4, TOP_RAD = 13, TOP_SEE_THROUGH = 0.3;

function _saucer(B, p) {
  const sc = makeSaucer();
  scene.add(sc.g);
  // Cercle de visée du rayon, au sol : il suit le joueur avec du retard, puis le rayon frappe.
  const mark = new THREE.Mesh(new THREE.RingGeometry(BEAM_R - 0.25, BEAM_R, 48), new THREE.MeshBasicMaterial({ color: 0xFF4FA0,
    transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  mark.rotation.x = -Math.PI / 2; mark.visible = false;
  scene.add(mark);
  Object.assign(B, { col: 0x7FE3E0, hull: 72, value: 800, state: 'warp', st: WARP_T, immune: true,
    order: [...SAUCER_PATTERNS].sort(() => Math.random() - 0.5), pi: 0, pattern: null, said: {},
    fireT: 1, fireEvery: [1.7, 1.2], tele: 0, shots: 0, shotT: 0, burstN: 3, ang: Math.random() * 6.28, rad: 20,
    tx: p.x, tz: p.z, mx: p.x, mz: p.z, beamT: 0, strikeT: 0, drops: 0, dropT: 0, reinfT: 8, reinfK: 0 });
  B.pos.set(p.x + 30, G.top ? 16 : 40, p.z + 30);
  const alt = G.top ? TOP_ALT : SAUCER_ALT, rad = G.top ? TOP_RAD : 20;
  const hull = [];
  if (G.top) sc.g.traverse(o => { if (o.isMesh && o !== sc.beam) { o.material.transparent = true; hull.push(o.material); } });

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
      tx = p.x + Math.sin(a) * (rad + 2); tz = p.z + Math.cos(a) * (rad + 2); ty = alt + (G.top ? TOP_WARP_UP : 10); speed = 3;
      if (B.st <= 0) begin();
    } else {
      if (B.pattern === 'beam') {
        // Le cercle rattrape le joueur avec retard ; la soucoupe se place au-dessus.
        const k = Math.min(1, dt * 1.1);
        B.mx += (p.x - B.mx) * k; B.mz += (p.z - B.mz) * k;
        tx = B.mx; tz = B.mz; ty = alt;
      } else if (B.pattern === 'drop') {
        tx = B.tx; tz = B.tz; ty = alt - 2;
      } else {
        B.ang += dt * 0.35;
        tx = p.x + Math.sin(B.ang) * rad; tz = p.z + Math.cos(B.ang) * rad; ty = alt + 2;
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
    if (hull.length) {
      const o = B.state !== 'warp' && B.pattern === 'beam' ? TOP_SEE_THROUGH : 1;
      for (const m of hull) m.opacity += (o - m.opacity) * Math.min(1, dt * 6);
    }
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
  // Renforts pendant tout le combat (des drones aussi jusqu'au 25/10, retirés pour l'instant).
  if ((B.reinfT -= dt) <= 0) {
    B.reinfT = 7;
    G.queueSquad(B.reinfK++ % 2 ? [['droidR', 2], ['droidY', 1]] : [['droidR', 3]], 12);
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
// MAM_PACE : tempo de toutes ses attaques (retour du 12/11, il était trop lent) — délais, pas,
// charge, onde et éclats ; l'armure de givre et son chancellement gardent leur durée.
const MAM_PACE = 1.5;
const MAM_AIM = 1.5, MAM_BACK = 22, STUN_T = 3.2, ICE_STUN_T = 6.5, STAGGER_T = 2.8, FROST_GROW = 1.6, PLATE_HULL = Math.ceil(3 * BOSS_HULL_K);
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
  Object.assign(B, { col: 0xFF6A00, hull: 90, value: 900, state: 'arrive', st: 9, immune: false, weak: 1,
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
      ({ speed, face, rear } = _mammothAttack(B, dt * MAM_PACE, p, d, toP));
      speed *= MAM_PACE;
      if (B.sub === 'done') frost();
    } else if (B.state === 'frost') {
      const u = 1 - Math.max(0, B.st / FROST_GROW);
      for (const pl of plates) if (pl.alive) pl.mesh.scale.setScalar(u);
      if (B.st <= 0) B.state = 'armored';
    } else if (B.state === 'armored') {
      // Il garde ses distances et tire un éclat de sa trompe de temps en temps.
      speed = d > 26 ? MAM_WALK : d < 16 ? -MAM_WALK * 0.6 : 0;
      if (G.phase === 'play' && (B.fireT -= dt) <= 0) { B.fireT = 2.1 / MAM_PACE; fireBolt(_trunk(g), p, G.vel, B.col, null, true, 20 * MAM_PACE); }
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
      B.reinfT = 9;
      G.queueSquad(B.reinfK++ % 2 ? [['air:gyre', 1]] : [['wolf', 3]], 10);
    }

    // Déplacement : il tourne vers face, avance (ou recule) dans son axe, reste dans la cuvette
    // sauf pendant l'arrivée et la charge (qui peut finir dans la pente).
    let dy = face - B.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    B.yaw += dy * Math.min(1, dt * (B.sub === 'run' ? 0 : B.state === 'attack' ? 2 * MAM_PACE : 2));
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
        G.ring(fx, fz, B.col, 12 * MAM_PACE, 42);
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
        fireBolt(from, _v, _zero, 0x9FE8FF, null, false, 19 * MAM_PACE);
      }
      playNoise(4500, { dur: 0.35, vol: 0.1, to: 1500, q: 2 });
      B.sub = --B.n > 0 ? 'fan' : 'done'; B.subT = 0.9;
    }
  }
  return out;
}

// ── DRAGON (le donjon) ───────────────────────────────────────────────────────
const DRAGON_SCALE = 1.6, DRAGON_PATTERNS = ['breath', 'fan', 'summon'];
const BREATH_TELE = 1.3, BREATH_LEN = 24, BREATH_ANGLE = 0.42, BREATH_T = 0.9;
const DIVE_T = 1.4, UNDER_T = 1.1, DRAGON_REST = 1.6;
// Le dragon en voxels (le même que sur la board) : corps, cou et tête qui suivent le joueur, ailes repliées.
function _dragonModel() {
  const box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: c, flatShading: true, emissive: 0x000000 })); m.position.set(x, y, z); return m; };
  const RED = 0xF83800, BELLY = 0xFCA044, HORN = 0xFCFCFC, WING = 0x881400;
  const head = new THREE.Group();
  head.add(box(1.9, 1.3, 2.2, RED, 0, 0, 0), box(1.5, 0.4, 1, BELLY, 0, -0.55, 0.7), box(0.3, 0.38, 0.06, 0xF8B800, -0.55, 0.3, 1.11),
    box(0.3, 0.38, 0.06, 0xF8B800, 0.55, 0.3, 1.11), box(0.25, 0.8, 0.25, HORN, -0.6, 0.9, -0.5), box(0.25, 0.8, 0.25, HORN, 0.6, 0.9, -0.5),
    box(1.2, 0.25, 0.6, 0x881400, 0, -0.3, 1.3));
  const neck = new THREE.Group(); neck.add(box(1.2, 1.2, 1.4, RED, 0, 0, 0), head); head.position.set(0, 0.4, 1.5); neck.position.set(0, 3.2, 2.2);
  const wings = [-1, 1].map(s => { const w = new THREE.Group(); w.add(box(3.2, 0.2, 2.2, WING, s * 1.6, 0, 0), box(0.25, 0.3, 2.4, RED, s * 3.2, 0, 0)); w.position.set(s * 1.6, 3.4, -0.4); return w; });
  const tail = new THREE.Group(); tail.add(box(1.4, 1, 2, RED, 0, 0, 0), box(1, 0.8, 1.8, RED, 0, -0.1, -1.8), box(0.6, 0.6, 1.6, RED, 0, -0.2, -3.4), box(0.9, 0.3, 0.6, HORN, 0, 0, -4.4));
  tail.position.set(0, 1.4, -3);
  const g = new THREE.Group();
  g.add(box(4, 2.4, 3.6, RED, 0, 2.2, 0), box(3.2, 0.8, 3, BELLY, 0, 1.2, 0.2), neck, tail, ...wings,
    ...[[-1.4, 1.2], [1.4, 1.2], [-1.4, -1.2], [1.4, -1.2]].map(([x, z]) => box(0.9, 1.2, 0.9, RED, x, 0.6, z)));
  g.scale.setScalar(DRAGON_SCALE);
  return { g, neck, head, wings, tail };
}
function _dragon(B, p) {
  const D = _dragonModel();
  scene.add(D.g);
  // Cône du souffle, dessiné au sol (clignote avant de cracher).
  const coneGeo = new THREE.CircleGeometry(BREATH_LEN, 24, Math.PI / 2 - BREATH_ANGLE, BREATH_ANGLE * 2); coneGeo.rotateX(-Math.PI / 2);
  const cone = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0xFF3A1A, transparent: true, opacity: 0, depthWrite: false, depthTest: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  cone.renderOrder = 5; scene.add(cone);
  Object.assign(B, { col: 0xF83800, hull: 72, value: 800, state: 'rest', st: 1.5, immune: false, hidden: false,
    order: [...DRAGON_PATTERNS].sort(() => Math.random() - 0.5), pi: 0, pattern: null, said: {},
    fireT: 1, fireEvery: [1.7, 1.2], tele: 0, shots: 0, shotT: 0, burstN: 2, breathYaw: 0, sink: 0 });
  B.pos.set(0, 0, -6);
  sfxBossEmerge(B.pos.distanceTo(p));
  const face = (p, k) => { const a = Math.atan2(p.x - B.pos.x, p.z - B.pos.z); let d = a - D.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); D.g.rotation.y += d * k; };
  const begin = () => {
    B.pattern = B.order[B.pi++ % B.order.length];
    if (B.pi % B.order.length === 0) B.order.sort(() => Math.random() - 0.5);
    B.state = 'attack'; B.tele = 0; B.shots = 0; B.fireT = 0.6; B.burstN = B.pattern === 'fan' ? 3 : 1;
    B.st = B.pattern === 'breath' ? BREATH_TELE + BREATH_T + 0.4 : B.pattern === 'fan' ? 4.2 : 1.6;
    if (B.pattern === 'summon') { G.queueSquad([['skeleton', 2], ['slime', 2]], 14); sfxTrumpet(B.pos.distanceTo(p)); }
    const tip = B.texts.patternTips?.[B.pattern];
    if (tip && !B.said[B.pattern]) { B.said[B.pattern] = true; G.say(tip, 3.5); }
  };
  B.update = (dt, p) => {
    B.flash = Math.max(0, B.flash - dt);
    B.st -= dt;
    const t = G.t;
    if (B.state === 'rest') {
      face(p, Math.min(1, dt * 2));
      if (B.st <= 0 && G.phase === 'play') begin();
    } else if (B.state === 'attack') {
      if (B.pattern === 'breath') {
        // Le cône suit le joueur pendant l'annonce, puis se fige ; le souffle part.
        const elapsed = BREATH_TELE + BREATH_T + 0.4 - B.st;
        if (elapsed < BREATH_TELE * 0.7) { face(p, Math.min(1, dt * 3)); B.breathYaw = D.g.rotation.y; }
        cone.position.set(B.pos.x + Math.sin(B.breathYaw) * 3, 0.06, B.pos.z + Math.cos(B.breathYaw) * 3);
        cone.rotation.y = B.breathYaw;
        if (elapsed < BREATH_TELE) cone.material.opacity = 0.18 + 0.3 * (Math.floor(elapsed * (elapsed > BREATH_TELE * 0.7 ? 16 : 6)) % 2);
        else if (elapsed < BREATH_TELE + BREATH_T) {
          cone.material.opacity = 0.55;
          if (!B.breathed) {
            B.breathed = true; sfxRoar(0); addCameraShake(0.6);
            for (let k = 1; k <= 8; k++) for (const da of [-0.25, 0, 0.25]) burst(_v.set(cone.position.x + Math.sin(B.breathYaw + da * BREATH_ANGLE * 2) * k * 2.8, 1, cone.position.z + Math.cos(B.breathYaw + da * BREATH_ANGLE * 2) * k * 2.8), k % 2 ? 0xFF6A2A : 0xFFC24A, 8 + k, 6 + k);
          }
          const dx = p.x - cone.position.x, dz = p.z - cone.position.z, d = Math.hypot(dx, dz);
          let da = Math.atan2(dx, dz) - B.breathYaw; da = Math.atan2(Math.sin(da), Math.cos(da));
          if (d < BREATH_LEN && Math.abs(da) < BREATH_ANGLE && p.y < 2) G.hurt();
        } else cone.material.opacity = 0;
      } else if (B.pattern === 'fan') {
        face(p, Math.min(1, dt * 2));
        // Éventail de sept boules de feu, depuis la gueule.
        _volley(B, dt, () => {
          const from = D.head.getWorldPosition(_muzzle);
          const a0 = Math.atan2(p.x - from.x, p.z - from.z), d = Math.max(8, Math.hypot(p.x - from.x, p.z - from.z));
          for (let k = -3; k <= 3; k++) fireBolt(from, _v.set(from.x + Math.sin(a0 + k * 0.2) * d, p.y, from.z + Math.cos(a0 + k * 0.2) * d), _zero, 0xFF6A2A, null, false, 15);
          playNoise(700, { dur: 0.25, vol: 0.12, to: 200, q: 1 });
        });
      }
      if (B.st <= 0 && B.shots <= 0) {
        B.breathed = false; cone.material.opacity = 0;
        // Sous la moitié de sa vie : il plonge entre deux attaques.
        if (B.hull <= B.maxHull / 2) { B.state = 'dive'; B.st = DIVE_T; B.immune = true; B.tip(); burst(_v.set(B.pos.x, 1, B.pos.z), 0xFF6A2A, 50, 14); sfxSink(0); }
        else { B.state = 'rest'; B.st = DRAGON_REST; }
      }
    } else if (B.state === 'dive') {
      B.sink = 1 - Math.max(0, B.st / DIVE_T);
      if (B.st <= 0) { B.state = 'under'; B.st = UNDER_T; B.hidden = true; }
    } else if (B.state === 'under') {
      B.sink = 1;
      if (B.st <= 0) {
        // Ressort ailleurs dans la salle, à distance du joueur.
        for (let k = 0; k < 12; k++) {
          const x = rr(-30, 30), z = rr(-16, 16);
          if (Math.hypot(x - p.x, z - p.z) > 16) { B.pos.set(x, 0, z); break; }
        }
        burst(_v.set(B.pos.x, 1, B.pos.z), 0xFF6A2A, 70, 16); addCameraShake(0.5); sfxBossEmerge(B.pos.distanceTo(p));
        B.state = 'rise'; B.st = DIVE_T; B.hidden = false;
      }
    } else if (B.state === 'rise') {
      B.sink = Math.max(0, B.st / DIVE_T);
      face(p, Math.min(1, dt * 3));
      if (B.st <= 0) { B.state = 'rest'; B.st = 0.8; B.immune = false; }
    }
    D.g.position.set(B.pos.x, -B.sink * 8 * DRAGON_SCALE, B.pos.z);
    B.pos.y = D.g.position.y + 2.4 * DRAGON_SCALE;
    D.neck.rotation.x = Math.sin(t * 1.3) * 0.08; D.head.rotation.x = B.pattern === 'breath' && B.state === 'attack' ? -0.35 : Math.sin(t * 1.7) * 0.1;
    D.wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * (0.25 + 0.15 * Math.sin(t * 2.2)); });
    D.tail.rotation.y = Math.sin(t * 1.4) * 0.4;
    const hot = B.flash > 0 ? 0xFFFFFF : B.tele > 0 && Math.floor(B.tele * 12) % 2 === 0 ? 0x552200 : 0x000000;
    D.g.traverse(o => { if (o.isMesh) o.material.emissive.setHex(hot); });
  };
  B.dispose = () => {
    D.g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    scene.remove(D.g);
    cone.geometry.dispose(); cone.material.dispose(); scene.remove(cone);
  };
}

// ── LE CŒUR (Pluie infinie) ──────────────────────────────────────────────────
// Tour-turbine de la board v2 (la « tente » refusée le 30/10) : socle, tambour, hublot de verre où
// tourne l'orage, barreaux, prise d'air et hélice sur le dessus. Il sort du sol de la salle du
// sommet (levels/station.js pose son collider). Antennes autour, reliées par un câble lumineux ; une
// antenne abattue bascule vers l'extérieur et son câble s'éteint.
const CORE_SCALE = 1.9, CORE_RISE = 2.2, ANT_R = 11, ANT_H = 7, ANT_HULL = Math.ceil(10 * BOSS_HULL_K), ANT_TELE = 0.9;
// NAKED_EVERY : à nu, la pause entre deux attaques, une fenêtre pour le frapper (retour du 03/11 : il
// attaquait en continu). Elle compte après le dernier anneau émis.
const CORE_REST = [2.1, 1.4], NAKED_EVERY = [4.8, 4.2], SUMMON_EVERY = 7;
const RINGS = 3, RING_GAP = 0.9, RING_FROM = 2.4 * CORE_SCALE, ANT_RISE = 1.2;
const ANT_ELEMENTS = ['feu', 'glace', 'brouillard', 'eclair'];
function _coreModel() {
  const g = new THREE.Group(), mats = [];
  const lam = c => { const m = new THREE.MeshLambertMaterial({ color: c, emissive: 0x000000 }); mats.push(m); return m; };
  const add = (geo, mat, y = 0, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.rotation.x = rx; g.add(m); return m; };
  const DRUM = lam(0x56657A), DARK = lam(0x2C3340), RIM = lam(0x8E96A3);
  add(new THREE.CylinderGeometry(2.25, 2.45, 0.45, 32), DARK, 0.22);
  add(new THREE.CylinderGeometry(1.8, 2.0, 1.2, 32), DRUM, 1.05);
  const glassMat = new THREE.MeshBasicMaterial({ color: 0x8FE3FF, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  const glass = add(new THREE.CylinderGeometry(1.5, 1.5, 2.0, 40, 1, true), glassMat, 2.65);
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2, bar = add(new THREE.BoxGeometry(0.14, 2.0, 0.14), RIM, 2.65);
    bar.position.x = Math.sin(a) * 1.55; bar.position.z = Math.cos(a) * 1.55;
  }
  // L'orage enfermé : un nuage qui tourne, un éclair qui le traverse par moments.
  const storm = new THREE.Group(); storm.position.y = 2.85; g.add(storm);
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xC9D2E8 });
  [[0, 0, 0, 0.55], [0.5, -0.1, 0.2, 0.42], [-0.5, -0.05, -0.1, 0.45], [0.1, 0.25, -0.35, 0.38], [-0.15, 0.1, 0.45, 0.36]].forEach(([x, y, z, r]) => {
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), cloudMat); c.position.set(x, y, z); storm.add(c);
  });
  const boltMat = new THREE.MeshBasicMaterial({ color: 0xFFF6B0 });
  const bolt = new THREE.Group(); storm.add(bolt);
  [[0, -0.3, 0.1, 0.35], [0.12, -0.62, -0.25, 0.3], [-0.02, -0.95, 0.25, 0.3]].forEach(([x, y, rz, h]) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, h, 0.07), boltMat); b.position.set(x, y, 0); b.rotation.z = rz; bolt.add(b);
  });
  add(new THREE.CylinderGeometry(1.7, 1.8, 0.7, 32), DRUM, 4.0);
  add(new THREE.TorusGeometry(1.5, 0.12, 10, 40), RIM, 4.4, Math.PI / 2);
  add(new THREE.CircleGeometry(1.45, 32), new THREE.MeshBasicMaterial({ color: 0x0B0E16 }), 4.37, -Math.PI / 2);
  const blades = new THREE.Group(); blades.position.y = 4.45; g.add(blades);
  for (let k = 0; k < 9; k++) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 1.3), RIM);
    bl.position.set(Math.sin(k / 9 * Math.PI * 2) * 0.7, 0, Math.cos(k / 9 * Math.PI * 2) * 0.7);
    bl.rotation.set(0.35, k / 9 * Math.PI * 2, 0); blades.add(bl);
  }
  blades.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.18, 16), lam(0x6A3FB0)));
  g.scale.setScalar(CORE_SCALE);
  return { g, mats, glass, storm, bolt, blades };
}
function _antennaModel(el) {
  const pivot = new THREE.Group(), col = ELEMENT_COL[el];
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, ANT_H, 10), new THREE.MeshLambertMaterial({ color: 0x3A3F4A }));
  mast.position.y = ANT_H / 2; pivot.add(mast);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 1.1), new THREE.MeshLambertMaterial({ color: 0x2C3340 }));
  foot.position.y = 0.25; pivot.add(foot);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), new THREE.MeshBasicMaterial({ color: col }));
  head.position.y = ANT_H + 0.2; pivot.add(head);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.07, 8, 28), new THREE.MeshBasicMaterial({ color: col }));
  ring.position.y = ANT_H - 0.4; ring.rotation.x = Math.PI / 2; pivot.add(ring);
  return { pivot, head, ring };
}
function _coeur(B, p) {
  const C = _coreModel();
  scene.add(C.g);
  const axis = new THREE.Vector3();
  const ants = ANT_ELEMENTS.map((el, k) => {
    const a = Math.PI / 4 + k * Math.PI / 2, x = Math.sin(a) * ANT_R, z = Math.cos(a) * ANT_R;
    const m = _antennaModel(el);
    m.pivot.position.set(x, -ANT_H - 1, z); scene.add(m.pivot);
    // Câble au sol, du socle du Cœur au pied de l'antenne.
    const len = ANT_R - 2.3 * CORE_SCALE;
    const cable = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, len), new THREE.MeshBasicMaterial({ color: ELEMENT_COL[el], transparent: true, opacity: 0.8 }));
    cable.position.set(Math.sin(a) * (ANT_R - len / 2), 0.05, Math.cos(a) * (ANT_R - len / 2)); cable.rotation.y = a; scene.add(cable);
    const A = { kind: 'antenna', el, a, col: ELEMENT_COL[el], hull: ANT_HULL, value: 150, alive: true, immune: false, ...m, cable, fall: 0, flash: 0,
      pos: new THREE.Vector3(x, ANT_H, z), top: new THREE.Vector3(x, ANT_H + 0.2, z) };
    A.onHit = () => { A.flash = 0.12; };
    A.onKill = () => {
      burst(A.top, A.col, 60, 18); burst(A.top, 0xFFFFFF, 24, 12);
      playNoise(900, { dur: 0.6, vol: 0.18, to: 120, q: 0.8 }); playTone(180, { dur: 0.8, vol: 0.2, type: 'sawtooth', to: 50, cutoff: 900 });
      addCameraShake(0.4);
      cable.material.color.setHex(0x3A3F4A);
      flashJudge(B.texts.antennaDown ?? '', '#' + A.col.toString(16).padStart(6, '0'));
      if (!ants.some(o => o.alive)) {
        B.immune = false; glassCol = NAKED;
        G.say(B.texts.coreOpen ?? '', 3.5);
      }
    };
    return A;
  });
  const NAKED = 0xFF4D7A, CORE = { core: true };
  let glassCol = 0x8FE3FF;
  Object.assign(B, { col: 0x8FE3FF, hull: 78, value: 900, state: 'rise', st: CORE_RISE, immune: true, hidden: false,
    turn: 0, next: null, said: {}, summonT: SUMMON_EVERY, sink: 1, tipT: 5, ringsLeft: 0, ringT: 0, ringRot: 0, nakedK: 0, reborn: false });
  B.pos.set(0, 2.65 * CORE_SCALE, 0);
  sfxBossEmerge(B.pos.distanceTo(p));
  addCameraShake(0.5);
  B.targets = out => { if (B.state !== 'rise') for (const A of ants) if (A.alive && A.fall === 0) out.push(A); };
  const say = key => { const tip = B.texts.patternTips?.[key]; if (tip && !B.said[key]) { B.said[key] = true; G.say(tip, 3.5); } };
  // Salve d'anneaux : leurs trous sont décalés d'un demi-tiret, on se déplace entre deux passages.
  const rings = () => { say('rings'); B.ringsLeft = RINGS; B.ringT = 0; B.ringRot = rr(0, Math.PI * 2); };
  const attack = (A, p) => {
    if (A === CORE) { rings(); return; }
    say(A.el);
    if (A.el === 'feu') for (let k = 0; k < 3; k++) lob(A.top, p, 'feu', 3);
    else if (A.el === 'glace') for (let k = 0; k < 2; k++) lob(A.top, p, 'glace', 4);
    else if (A.el === 'brouillard') {
      const u = rr(0.35, 0.6);
      addFog({ x: p.x * u, z: p.z * u }, 7);
      G.queueSquad([['cle', 3]], 12);
    } else {
      const a0 = Math.atan2(p.x, p.z);
      for (const da of [-0.4, 0, 0.4]) zap(Math.sin(a0 + da) * 4, Math.cos(a0 + da) * 4, a0 + da, 30, 0.7);
    }
  };
  B.update = (dt, p) => {
    B.flash = Math.max(0, B.flash - dt);
    B.st -= dt;
    const t = G.t;
    if (B.state === 'rise') {
      B.sink = Math.max(0, B.st / CORE_RISE);
      if (B.st <= 0) { B.state = 'rest'; B.st = 1.2; B.sink = 0; }
    } else if ((B.tipT -= dt) <= 0 && B.immune) { B.tip(); B.tipT = Infinity; }
    if (B.state === 'rest' && B.st <= 0 && G.phase === 'play') {
      const standing = ants.filter(A => A.alive && A.fall === 0);
      if (standing.length) {
        // À tour de rôle parmi les antennes debout, puis le Cœur lui-même ; elle clignote avant de frapper.
        const turns = [...standing, CORE];
        B.next = turns[B.turn++ % turns.length];
        B.state = 'tele'; B.st = ANT_TELE;
        playTone(B.next === CORE ? 500 : 1200, { dur: ANT_TELE, vol: 0.06, type: 'square', to: B.next === CORE ? 250 : 1800 });
      } else if (!B.immune && B.nakedK++ % 2) {
        rings();
        B.st = (RINGS - 1) * RING_GAP + (B.hull <= B.maxHull / 2 ? NAKED_EVERY[1] : NAKED_EVERY[0]);
      } else if (!B.immune) {
        say('naked');
        const from = _muzzle.copy(B.pos);
        for (let k = 0; k < 10; k++) {
          const a = k / 10 * Math.PI * 2 + t;
          fireBolt(from, _v.set(from.x + Math.sin(a) * 12, p.y, from.z + Math.cos(a) * 12), _zero, 0xFF4D7A, null, false, 13);
        }
        playNoise(600, { dur: 0.3, vol: 0.12, to: 200, q: 1 });
        B.st = B.hull <= B.maxHull / 2 ? NAKED_EVERY[1] : NAKED_EVERY[0];
      }
    } else if (B.state === 'tele' && B.st <= 0) {
      if (B.next === CORE || B.next.alive) attack(B.next, p);
      B.state = 'rest'; B.st = B.hull <= B.maxHull / 2 ? CORE_REST[1] : CORE_REST[0];
    }
    if (B.ringsLeft > 0 && G.phase === 'play' && (B.ringT -= dt) <= 0) {
      ring(B.pos.x, B.pos.z, RING_FROM, B.ringRot + (RINGS - B.ringsLeft) * Math.PI / 10, glassCol);
      B.ringsLeft--; B.ringT = RING_GAP;
    }
    // À la moitié de sa vie, les quatre antennes se relèvent et le protègent de nouveau.
    if (!B.reborn && !B.immune && B.hull <= B.maxHull / 2 && B.state !== 'rise') {
      B.reborn = true; B.immune = true; glassCol = 0x8FE3FF;
      for (const A of ants) { A.alive = true; A.hull = ANT_HULL; A.cable.material.color.setHex(A.col); }
      G.say(B.texts.antennasBack ?? '', 3.5);
      sfxBossEmerge(B.pos.distanceTo(p));
      addCameraShake(0.5);
    }
    // Les quatre antennes à terre : il appelle des techniciens de temps en temps.
    if (!B.immune && G.phase === 'play' && (B.summonT -= dt) <= 0) { B.summonT = SUMMON_EVERY; G.queueSquad([['cle', 2], ['feu', 1]], 10); }
    C.g.position.y = -B.sink * 5 * CORE_SCALE;
    // La turbine ralentit pendant la fenêtre : il reprend son souffle, c'est le moment.
    C.blades.rotation.y += dt * (B.immune ? 4 : B.ringsLeft === 0 && B.st > 1 ? 1.5 : 9);
    C.storm.rotation.y += dt * 0.8;
    C.bolt.visible = Math.sin(t * 7) * Math.sin(t * 2.3) > 0.45;
    C.glass.material.color.setHex(B.state === 'tele' && B.next === CORE && Math.floor(B.st * 14) % 2 === 0 ? 0xFFFFFF : glassCol);
    const hot = B.flash > 0 ? 0xFFFFFF : 0x000000;
    for (const m of C.mats) m.emissive.setHex(hot);
    for (const A of ants) {
      A.flash = Math.max(0, A.flash - dt);
      // Elles sortent du sol avec le Cœur ; une antenne abattue bascule vers l'extérieur.
      A.pivot.position.y = -B.sink * (ANT_H + 1);
      if (!A.alive && A.fall < 1) A.fall = Math.min(1, A.fall + dt / 0.9);
      else if (A.alive && A.fall > 0) A.fall = Math.max(0, A.fall - dt / ANT_RISE);
      const e = A.fall * A.fall * (3 - 2 * A.fall);
      A.pivot.quaternion.setFromAxisAngle(axis.set(Math.cos(A.a), 0, -Math.sin(A.a)), e * 1.45);
      const pulse = B.state === 'tele' && B.next === A && Math.floor(B.st * 14) % 2 === 0;
      A.head.scale.setScalar(A.alive ? (pulse ? 1.6 : 1) * (1 + A.flash * 3) : 0.6);
      A.head.material.color.setHex(A.alive ? (pulse ? 0xFFFFFF : A.col) : 0x3A3F4A);
      A.ring.rotation.z += dt * 2;
    }
  };
  B.dispose = () => {
    C.g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    scene.remove(C.g);
    for (const A of ants) {
      A.pivot.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      scene.remove(A.pivot, A.cable);
      A.cable.geometry.dispose(); A.cable.material.dispose();
    }
  };
}
