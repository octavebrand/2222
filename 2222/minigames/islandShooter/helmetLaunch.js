// Décrochage et retour du casque (missions du mode de tir jouées sur l'île), validés sur planche le
// 16/12 (https://claude.ai/artifact/N4FieiE8bZWFZrJcwjF2y1). Au clic de la radio, le Scaphandre
// dévisse son casque, qui part au combat : c'est lui, la sonde du mode de tir (orb.js). Le corps
// disparaît pendant la mission (on ne garde que sa place) ; au bilan, il y réapparaît affaissé, le casque
// revient se visser et le corps se rallume. Seulement avec la silhouette Scaphandre. Échap passe.
// La radio est masquée pendant les deux séquences : on lui fait face, elle cachait le Scaphandre.
// La séquence finit à la place et à la taille de l'orbe sous le réticule : le mode de tir prend le relais sans coupe.
import * as THREE from 'three';
import { camera, renderer } from '../../world.js';
import { getPlayer, getScaph, setPlayerFrozen, setCameraDirector, getCamTheta, snapCamera } from '../../player.js';
import { getAvatar } from '../../scaphandre.js';
import { playTone, playNoise } from '../../audio/sfx.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const Y = new THREE.Vector3(0, 1, 0);

// L'orbe (orb.js) : rayon 0,06 à 1,4 u devant la caméra, 0,48 sous son axe. Le casque (0,4) aurait
// la même taille à 9,3 u ; il finit plus près, rétréci d'autant.
const ORB_DIST = 3.2, ORB_SCALE = ORB_DIST * .06 / (1.4 * .4), ORB_DROP = ORB_DIST * .48 / 1.4;
const EYE = 1.5;   // œil de la vue de tir (player.js applyCamera)
const D_END = 4.0, R_END = 3.4;

// Décrochage : écoute → mains au casque → dévissage (deux clacs) → le casque saute (2,0) et s'envole → vue de tir.
function poseD(t) {
  return {
    listen: sstep(.1, .35, t) * (1 - sstep(.5, .8, t)),
    armUp: sstep(.6, 1.2, t) * (1 - sstep(2.25, 2.7, t)),
    armLift: sstep(2.0, 2.2, t) * (1 - sstep(2.2, 2.5, t)),
    twist: -(Math.PI / 4) * sstep(1.35, 1.55, t) - (Math.PI / 4) * sstep(1.65, 1.85, t),
    lift: sstep(2.0, 2.25, t) * .32,
    fly: sstep(2.35, 3.6, t),
    slump: sstep(2.7, 3.5, t),
    flame: Math.max(sstep(1.97, 2.02, t) * (1 - sstep(2.05, 2.3, t)) * 1.3, sstep(2.3, 2.5, t) * .85),
    fps: sstep(2.9, 3.9, t),
    wake: 0,
  };
}
// Retour : il revient (→ 1,4), se pose (1,6), revissé en deux clacs (→ 2,25), le corps se rallume.
function poseR(t) {
  return {
    listen: 0,
    fly: 1 - sstep(.2, 1.4, t),
    fps: 1 - sstep(0, 1.0, t),
    slump: 1 - sstep(1.1, 1.7, t),
    armUp: sstep(1.0, 1.45, t) * (1 - sstep(2.3, 2.7, t)),
    armLift: 0,
    lift: .32 * (1 - sstep(1.4, 1.62, t)),
    twist: -Math.PI / 2 + (Math.PI / 4) * sstep(1.75, 1.95, t) + (Math.PI / 4) * sstep(2.05, 2.25, t),
    flame: .85 * (1 - sstep(1.45, 1.62, t)),
    wake: sstep(2.3, 2.4, t) * (1 - sstep(2.5, 3.2, t)),
  };
}
const SFX = {
  bip: () => playTone(1250, { dur: .09, vol: .05, type: 'square' }),
  clac: () => { playNoise(2500, { dur: .05, vol: .35, type: 'highpass' }); playTone(180, { dur: .06, vol: .2, type: 'triangle' }); },
  pop: r => {
    playNoise(300, { dur: .5, vol: .3, to: 2400 }); playTone(420, { dur: .18, vol: .12, type: 'sine', to: 900 });
    playNoise(500, { dur: 1.6, vol: .05, type: 'lowpass' });
    r.pop = true;
  },
  jet: () => playNoise(500, { dur: 1.5, vol: .05, type: 'lowpass' }),
  land: () => { playNoise(900, { dur: .12, vol: .3, type: 'lowpass' }); playTone(140, { dur: .12, vol: .2, type: 'sine' }); },
  wake: () => { playTone(300, { dur: .35, vol: .16, type: 'sine', to: 950 }); playTone(1400, { dur: .08, vol: .04, type: 'square' }); },
};
const D_EVENTS = [[.12, 'bip'], [.32, 'bip'], [1.55, 'clac'], [1.85, 'clac'], [2.0, 'pop']];
const R_EVENTS = [[0, 'jet'], [1.6, 'land'], [1.95, 'clac'], [2.25, 'clac'], [2.35, 'wake']];

let _run = null, _standby = null;   // _standby : { pos, yaw } du corps pendant la mission
const _cp = new THREE.Vector3(), _cl = new THREE.Vector3(), _hp = new THREE.Vector3(), _q = new THREE.Quaternion();

// Poses de caméra et trajet du casque autour du corps posé en body, tourné de yaw (cap du joueur).
function _stage(body, yaw, aimDir) {
  const front = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  return {
    body, yaw,
    side: { pos: body.clone().addScaledVector(front, 3.1).addScaledVector(right, 1.5).add(new THREE.Vector3(0, 1.5, 0)),
            look: body.clone().add(new THREE.Vector3(0, .95, 0)) },
    apex: body.clone().add(new THREE.Vector3(0, 2.4, 0)).addScaledVector(aimDir, .6),
    aimQ: new THREE.Quaternion().setFromAxisAngle(Y, Math.atan2(aimDir.x, aimDir.z)),
  };
}

function _start(kind, stage, from, target, onDone, hide) {
  const sc = getScaph();
  _run = {
    kind, t: 0, fired: new Set(), onDone, stage, from, target, hidden: hide.filter(o => o?.visible),
    r: { listen: 0, armUp: 0, armLift: 0, twist: 0, lift: 0, slump: 0, flame: 0, wake: 0, pop: false,
         head: { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: ORB_SCALE, w: 0 } },
  };
  _run.hidden.forEach(o => { o.visible = false; });
  _apply(0);
  sc.setRitual(_run.r);
  setPlayerFrozen(true);
  setCameraDirector(_direct);
  addEventListener('keydown', _onKey);
}

function _onKey(e) { if (e.code === 'Escape' && _run) _run.t = Math.max(_run.t, (_run.kind === 'D' ? D_END : R_END) - 1e-3); }

// Pose du rituel et du casque au temps t ; renvoie la pose (fps, fly) pour la caméra.
function _apply(t) {
  const R = _run, S = R.stage, p = R.kind === 'D' ? poseD(t) : poseR(t);
  for (const k of ['listen', 'armUp', 'armLift', 'twist', 'lift', 'slump', 'flame', 'wake']) R.r[k] = p[k];
  const fe = p.fly * p.fly * (3 - 2 * p.fly), now = performance.now() / 1000;
  R.r.head.w = fe;
  R.r.head.pos.copy(S.apex).lerp(R.target, fe);
  R.r.head.pos.y += Math.sin(now * 2) * .05 * p.fps;
  _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.sin(p.fly * Math.PI) * .3);
  R.r.head.quat.copy(S.aimQ).multiply(_q);
  return p;
}

function _direct(dt) {
  const R = _run;
  if (!R) return;
  R.t += dt;
  (R.kind === 'D' ? D_EVENTS : R_EVENTS).forEach(([at, name], i) => { if (R.t >= at && !R.fired.has(i)) { R.fired.add(i); SFX[name](R.r); } });
  const p = _apply(R.t), S = R.stage;

  // Caméra : de là où elle était vers le trois-quarts face ; elle lève les yeux sur le décollage,
  // puis rejoint la vue de tir derrière le casque (et inversement au retour).
  const enter = R.kind === 'D' ? sstep(0, .7, R.t) : 1;
  _cp.copy(R.from.pos).lerp(S.side.pos, enter);
  _cl.copy(R.from.look).lerp(S.side.look, enter);
  _hp.copy(S.body).add(new THREE.Vector3(0, 1.24, 0)).lerp(R.r.head.pos, R.r.head.w);
  _cl.lerp(_hp, sstep(.15, 1, p.fly) * (1 - p.fps) * .7);
  _cp.lerp(R.fps.pos, p.fps); _cl.lerp(R.fps.look, p.fps);
  camera.position.copy(_cp);
  camera.lookAt(_cl);

  if (R.t >= (R.kind === 'D' ? D_END : R_END)) _finish();
}

function _finish() {
  const R = _run, sc = getScaph();
  _run = null;
  removeEventListener('keydown', _onKey);
  R.hidden.forEach(o => { o.visible = true; });
  if (R.kind === 'D') {
    _standby = { pos: R.stage.body.clone(), yaw: R.stage.yaw };
    // La vue de tir s'ouvre là où le casque est parti.
    snapCamera(Math.atan2(-R.aim.x, -R.aim.z));
  } else snapCamera(R.stage.yaw - Math.PI);
  sc.setRitual(null);
  setCameraDirector(null);
  setPlayerFrozen(false);
  R.onDone?.();
}

// Au clic de la radio (onDone lance la mission). Sans Scaphandre, la mission part aussitôt.
// awayFrom : la radio. On lui fait face en lançant la mission ; le casque part dans l'autre sens,
// vers le large, au lieu de foncer dedans. hide : masqués le temps de la séquence.
export function playDecrochage(onDone, awayFrom = null, hide = []) {
  if (_run || getAvatar() !== 'scaph' || !getScaph()) { onDone(); return; }
  // Le clic est le seul geste où le navigateur accepte de capturer la souris : on la prend maintenant,
  // pour la vue de tir qui suit (comme la soucoupe, abduction.js).
  if (![...(navigator.getGamepads?.() ?? [])].some(g => g?.connected)) {
    try { renderer.domElement.requestPointerLock()?.catch?.(() => {}); } catch {}
  }
  const pl = getPlayer(), theta = getCamTheta();
  const aim = new THREE.Vector3(-Math.sin(theta), 0, -Math.cos(theta));
  if (awayFrom) {
    const d = new THREE.Vector3(pl.position.x - awayFrom.x, 0, pl.position.z - awayFrom.z);
    if (d.lengthSq() > 1e-4) aim.copy(d.normalize());
  }
  const body = pl.position.clone(), eye = body.clone().add(new THREE.Vector3(0, EYE, 0));
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const from = { pos: camera.position.clone(), look: camera.position.clone().addScaledVector(dir, 5) };
  const target = eye.clone().addScaledVector(aim, ORB_DIST).add(new THREE.Vector3(0, -ORB_DROP, 0));
  _start('D', _stage(body, pl.rotation.y, aim), from, target, onDone, hide);
  _run.fps = { pos: eye, look: eye.clone().addScaledVector(aim, 10) };
  _run.aim = aim;
}

// À la fermeture du bilan : le casque revient du point où l'on a fini la mission vers le corps resté
// près de la radio ; le joueur y est replacé.
export function playRetour(onDone, hide = []) {
  if (!_standby) { onDone(); return; }
  const sb = _standby;
  _standby = null;
  const pl = getPlayer(), sc = getScaph();
  if (_run || getAvatar() !== 'scaph' || !sc) { pl.position.copy(sb.pos); onDone(); return; }
  const dir = camera.getWorldDirection(new THREE.Vector3()); dir.y = 0;
  if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
  dir.normalize();
  const from = { pos: camera.position.clone(), look: camera.position.clone().addScaledVector(dir, 10) };
  const target = camera.position.clone().addScaledVector(dir, ORB_DIST).add(new THREE.Vector3(0, -ORB_DROP, 0));
  pl.position.copy(sb.pos);
  pl.rotation.y = sb.yaw;
  _start('R', _stage(pl.position.clone(), sb.yaw, dir), from, target, onDone, hide);
  _run.fps = from;
}

// Déchargement de l'île : plus de corps en veille, ni de séquence en cours.
export function disposeHelmetLaunch() {
  if (_run) {
    removeEventListener('keydown', _onKey);
    _run.hidden.forEach(o => { o.visible = true; });
    getScaph()?.setRitual(null);
    setCameraDirector(null);
    setPlayerFrozen(false);
    _run = null;
  }
  _standby = null;
}
