// Ennemis écrits du rail : chaque groupe est posé sur un temps du morceau (liste
// `foes` du fichier de cues) et croise la sonde un nombre de temps plus tard,
// quelle que soit la vitesse du rail — sa position ne dépend que du temps du
// morceau, comme celle de la caméra. Un ennemi qu'on n'a pas abattu plonge sur
// la sonde au moment du croisement et la touche (décision du 02/11 ; le tonneau
// l'esquive). Les tireurs tirent sur des temps écrits, après avoir rougeoyé.
//
// Groupe : { bar, beat?, form, n?, meet?, stagger?, lat?, h?, w?, from?, look?, fire?, every?, hull?, col?, kind? }
//   form    — 'single' | 'pair' | 'line' | 'zigzag' | 'vee' | 'ring' | 'snake' | 'cross' | 'grid' | 'rows'
//   meet    — temps entre l'apparition d'un membre et son croisement avec la sonde (8)
//   stagger — temps entre deux membres (0 : tous ensemble ; serpent 0,5, damier 1 par rangée)
//   lat, h  — décalage latéral et hauteur au-dessus de la piste ; w : largeur (× la route)
//   from    — 'left' | 'right' | 'top' | 'back' : arrive vraiment de ce côté (coupe la route,
//             plonge d'en haut, rattrape la sonde) au lieu de venir de face
//   look    — le groupe attire le regard de la caméra (threatAngle) ; par défaut ceux de
//             gauche, de droite et de derrière
//   fire    — temps (après l'apparition du membre) où il tire ; every : un membre sur k tire
//   grid    — tourelles posées sur la piste, immobiles : on leur roule dessus
//   rows    — tourelles plantées des deux côtés de la piste, par rangées : elles ne plongent pas
//   kind    — circuit en fleurs (flora.js) : 'bud' (défaut, coque de 2) | 'dandelion' (lâche ses
//             graines) | 'sunflower' (défaut des rangées) | 'flytrap' | 'pollen' (sans danger) ;
//             circuit marin (fauna.js) : 'jelly' (défaut) | 'sardine' |
//             'manta' | 'nautilus' (défaut des rangées, ouvert sur les temps 2 et 4 : fermé, les missiles
//             ricochent) | 'angler' | 'plankton' (sans danger)
import * as THREE from 'three';
import { scene } from '../../world.js';
import { fireBolt, burst } from '../railshooter/shots.js';
import { playTone } from '../../audio/sfx.js';
import { killTarget } from '../railshooter/combat.js';
import { initFlora, disposeFlora, drawFlower, drawPollenGlow, commitFlora, clearFloraParts, floraSpeciesBurst, floraPop,
         FLORA_COL, BUD_COLS } from './flora.js';
import { drawCreature, faunaSpeciesBurst, nautilusOpen, FAUNA_COL, JELLY_COLS } from './fauna.js';

const FOE_N    = 64;
const AHEAD    = 150;     // distance d'apparition devant la sonde (le brouillard s'arrête à 150)
const BEHIND   = 70;      // distance d'apparition derrière, pour ceux qui rattrapent la sonde
const DIVE_T   = 0.4;     // s de plongée sur la sonde avant le croisement
const CHARGE_T = 0.45;    // rougeoiement avant un tir
const FIRE_MIN = 30;      // plus près, un tir serait inesquivable : il ne part pas
const BLINK_T  = 1.0;     // s avant le croisement où un ennemi encore là clignote
const NEAR_CAM = 6;       // plus près de la caméra, il s'efface (vue de face : il la traverse en plongeant)
const COLORS   = [0x33F0FF, 0xFF3FD0, 0xB8FF3A, 0xFFE14D];
const HOT      = new THREE.Color(0xFFFFFF);
// Départ selon le côté : [avance, latéral, hauteur] en plus de la place du membre.
const FROM     = { front: [AHEAD, 0, 0], left: [35, -60, 0], right: [35, 60, 0], top: [40, 0, 40], back: [-BEHIND, 0, 0] };
// Fleurs : celles de face éclosent dans le cadre, à mi-distance, au lieu d'arriver du fond du
// brouillard (planche du tracé, 03/11 : « sorties de nulle part, trop tard pour les viser »).
const FROM_FLORA = { ...FROM, front: [70, 0, 0] };
const POP_T      = 0.4;     // s d'éclosion
const LOOKS    = ['left', 'right', 'back'];
const DEFAULT_N = { single: 1, pair: 2, line: 4, zigzag: 6, vee: 5, ring: 6, snake: 6, cross: 5, grid: 8, rows: 6 };
const PLANTED   = ['grid', 'rows'];
const SEED_SPEED = 16;    // graines du pissenlit : lentes, on a le temps de les abattre

export const foes = [];
let _wireIM = null, _coreIM = null, _haloIM = null;
let _cols = COLORS;   // couleurs des prochains groupes (palette du décor)
let _skin = 'drone', _art = false;   // 'flora' | 'fauna' : dessin de flora.js / fauna.js (mêmes InstancedMesh) ; 'navette' : drone en aile delta (Espace)
const ART = {
  flora: { col: FLORA_COL, cols: BUD_COLS, def: 'bud', rows: 'sunflower', burst: floraSpeciesBurst },
  fauna: { col: FAUNA_COL, cols: JELLY_COLS, def: 'jelly', rows: 'nautilus', burst: faunaSpeciesBurst },
};
const HARMLESS = ['pollen', 'plankton'];
const _lastPlayer = new THREE.Vector3(), _lastVel = new THREE.Vector3();
let _path = null, _roadHalf = 8, _beatLen = 0.5, _distAt = null, _groupIdx = 0, _gid = 0;
// Étalement à l'écran (retour du 19/11 : « beaucoup trop au centre ») : la place d'un membre est agrandie en proportion
// de sa distance, si bien qu'il garde sa place à l'écran (bords, haut, lignes larges) pendant toute l'approche au lieu
// de se tasser au point de fuite ; il ne rejoint sa place près du rail qu'à l'arrivée. 1 : pas d'étalement.
let _spread = 1;
const SPREAD_H0 = 3;   // hauteur autour de laquelle on étale (le milieu de l'image, à peu près)
const _dummy = new THREE.Object3D();
const _col   = new THREE.Color();
const _p     = new THREE.Vector3();
const _a     = new THREE.Vector3();
const _UP    = new THREE.Vector3(0, 1, 0);
const _smooth = x => x * x * (3 - 2 * x);

// distAt : distance du rail au temps t du morceau (rail/index.js), pour les tourelles posées.
// skin : 'drone' | 'navette' (Espace) | 'flora' (Forêt) | 'fauna' (Océan). spread : étalement à l'écran à 150 u (1 : aucun).
export function initFoes(path, roadHalf, beatLen, distAt, skin = 'drone', spread = 1) {
  disposeFoes();
  _path = path; _roadHalf = roadHalf; _beatLen = beatLen; _distAt = distAt; _groupIdx = 0; _spread = spread;
  _skin = skin; _art = !!ART[skin];
  _cols = _art ? ART[skin].cols : COLORS;
  if (_art) initFlora(FOE_N);
  else _initDrones();
  for (let i = 0; i < FOE_N; i++) {
    const f = { kind: 'drone', i, alive: false, pend: false, pos: new THREE.Vector3(), prev: new THREE.Vector3(),
      vel: new THREE.Vector3(), col: 0xFFFFFF, t0: 0, tm: 0, form: '', k: 0, n: 1, a: 0, lat: 0, h: 0, from: FROM.front,
      gid: 0, look: false, ra: 0, rl: 0, D: 0, fire: [], fireI: 0, size: 1, spin: 0, hull: undefined, hull0: 1, value: undefined,
      sp: 'bud', q: new THREE.Quaternion(), plant: false, harmless: false, immune: false };
    f.onKill = () => _killed(f);
    f.onHit  = () => { if (f.sp === 'bud') floraPop(f); };
    foes.push(f);
  }
}

// Abattu (combat.js) : ses éclats ; le pissenlit lâche ses graines, qui sont des tirs.
function _killed(f) {
  if (!_art) return;
  ART[_skin].burst(f);
  if (f.sp !== 'dandelion' || Math.abs(f.ra) < FIRE_MIN * 0.6) return;
  // Trois graines en éventail : de côté par rapport à la ligne fleur → sonde.
  _p.copy(_lastPlayer).sub(f.pos).cross(_UP).normalize();
  for (const d of [-2.5, 0, 2.5]) fireBolt(f.pos, _a.copy(_lastPlayer).addScaledVector(_p, d), _lastVel, 0xFFFFFF, f.vel, false, SEED_SPEED);
}

// Navette de l'exode (la pub HORIZONS) : une aile delta et sa dérive, le nez vers +z, dessinée au trait.
function _navetteGeo(s) {
  const v = [[0, 0, 2.2], [-2, 0, -1.2], [2, 0, -1.2], [0, 0, -0.6], [0, 0.9, -1.1], [0, -0.3, -0.4], [0, 0, 0.6]];
  const tri = [[0, 1, 3], [0, 3, 2], [3, 4, 6], [0, 5, 1], [0, 2, 5]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat().flatMap(i => v[i].map(c => c * s)), 3));
  g.computeVertexNormals();
  return g;
}

function _initDrones() {
  const nav = _skin === 'navette';
  _wireIM = new THREE.InstancedMesh(nav ? _navetteGeo(1) : new THREE.IcosahedronGeometry(1.6, 0), new THREE.MeshBasicMaterial({ wireframe: true }), FOE_N);
  _coreIM = new THREE.InstancedMesh(nav ? _navetteGeo(0.96) : new THREE.OctahedronGeometry(0.75),
    new THREE.MeshBasicMaterial({ color: 0x0A0614, side: nav ? THREE.DoubleSide : THREE.FrontSide }), FOE_N);
  _haloIM = new THREE.InstancedMesh(new THREE.SphereGeometry(1.9, 10, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }), FOE_N);
  for (const m of [_wireIM, _coreIM, _haloIM]) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    scene.add(m);
  }
  for (let i = 0; i < FOE_N; i++) { _wireIM.setColorAt(i, _col.setHex(0xFFFFFF)); _haloIM.setColorAt(i, _col); }
}

// Place du membre k : [avance, latéral, hauteur]. L'avance se résorbe en arrivant.
function _slot(g, k, n, W) {
  const lat = g.lat ?? 0, h = g.h ?? 4;
  switch (g.form) {
    case 'pair':   return [0, (k ? 1 : -1) * (g.lat ?? W * 0.6), h];
    case 'line':   return [0, lat - W + k * 2 * W / Math.max(1, n - 1), h];
    case 'zigzag': return [0, lat + (k % 2 ? 1 : -1) * W * 0.55, h + (k % 2) * 1.5];
    case 'vee': { const s = k - (n - 1) / 2; return [Math.abs(s) * 6, lat + s * W / Math.max(1, (n - 1) / 2), h + Math.abs(s) * 0.8]; }
    case 'ring':   return [0, lat, g.h ?? 5.5];
    case 'cross':  return k < 3 ? [0, lat + (k - 1) * W / 1.6, g.h ?? 5] : [0, lat, (g.h ?? 5) + (k === 3 ? -4 : 4)];
    case 'grid': {   // damier : rangées de 3 puis de 2, en quinconce
      const r = Math.floor(k / 5) * 2 + (k % 5 >= 3 ? 1 : 0), c = k % 5 >= 3 ? k % 5 - 3 : k % 5;
      return [0, r % 2 ? (c ? 0.5 : -0.5) * W * 1.1 : (c - 1) * W * 1.1, g.h ?? 1.2];
    }
    case 'rows':   return [0, (k % 2 ? 1 : -1) * (_roadHalf + 3 + (g.lat ?? 0)), g.h ?? 4.5];   // une paire par rangée, hors de la piste
    default:       return [0, lat, h];
  }
}

// Rangée du damier (ou des rangées plantées), pour l'écart entre rangées.
const _back = u => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;   // éclot en débordant un peu
const _row = (form, k) => form === 'rows' ? Math.floor(k / 2) : Math.floor(k / 5) * 2 + (k % 5 >= 3 ? 1 : 0);

// t0 : temps exact du groupe (pas celui de l'image où on le lance). now : temps
// courant ; après un saut dans le morceau, les membres déjà passés sont sautés.
export function spawnFoes(g, t0, now = t0) {
  const n   = g.n ?? DEFAULT_N[g.form] ?? 1;
  const W   = _roadHalf * 0.8 * (g.w ?? 1);
  const st  = g.stagger ?? (g.form === 'snake' ? 0.5 : PLANTED.includes(g.form) ? 1 : 0);
  const sp  = g.kind ?? (_art ? ART[_skin][g.form === 'rows' ? 'rows' : 'def'] : 'bud');
  const col = g.col ?? (_art ? ART[_skin].col[sp] : undefined) ?? _cols[_groupIdx++ % _cols.length];   // `_art && …` donnait false : drones noirs
  const every = g.every ?? 1;
  const look  = g.look ?? LOOKS.includes(g.from);
  _gid++;
  for (let k = 0; k < n; k++) {
    const m0 = t0 + (PLANTED.includes(g.form) ? _row(g.form, k) : k) * st * _beatLen;
    const tm = m0 + (g.meet ?? 8) * _beatLen;
    if (tm - DIVE_T <= now) continue;
    const f = foes.find(v => !v.alive && !v.pend);
    if (!f) break;
    const [a, lat, h] = _slot(g, k, n, W);
    f.pend = true; f.alive = false;
    f.t0 = m0; f.tm = tm;
    f.form = g.form; f.k = k; f.n = n; f.a = a; f.lat = lat; f.h = h;
    f.from = (_art ? FROM_FLORA : FROM)[g.from ?? 'front'] ?? FROM.front;
    f.gid = _gid; f.look = look;
    f.D = PLANTED.includes(g.form) ? _distAt(f.tm) : 0;
    f.sp = sp; f.plant = g.form === 'rows'; f.harmless = _art && HARMLESS.includes(sp); f.immune = false;
    f.q.identity();
    f.fire = g.fire && k % every === 0 ? g.fire.map(b => f.t0 + b * _beatLen) : [];
    f.fireI = f.fire.filter(x => x < now).length;
    f.doomed = false; f.hull = g.hull; f.hull0 = g.hull ?? 1; f.value = g.hull ? g.hull * 10 : f.harmless ? 5 : undefined;
    f.size = !_art && g.hull ? Math.min(2.4, 1 + (g.hull - 1) * 0.3) : 1;
    f.col = col; f.spin = k * 0.9;
    if (!_art) { _wireIM.setColorAt(f.i, _col.setHex(col)); _haloIM.setColorAt(f.i, _col); }
  }
  if (!_art) { _wireIM.instanceColor.needsUpdate = true; _haloIM.instanceColor.needsUpdate = true; }
}

export function setFoeColors(cols) { _cols = cols ?? (_art ? ART[_skin].cols : COLORS); }

export function clearFoes() {
  for (const f of foes) f.alive = f.pend = false;
  if (_art) clearFloraParts();
}

// Direction (rad, depuis l'avant vers la droite) du dernier groupe qui attire le regard
// et qui est encore là, ou null. Les membres qui plongent déjà sur la sonde ne comptent pas.
export function threatAngle(t) {
  let gid = 0, sa = 0, sl = 0, n = 0;
  for (const f of foes) {
    if (!f.alive || !f.look || f.gid < gid || t > f.tm - DIVE_T - 0.3 || Math.abs(f.ra) + Math.abs(f.rl) < 8) continue;
    if (f.gid > gid) { gid = f.gid; sa = sl = n = 0; }
    sa += f.ra; sl += f.rl; n++;
  }
  return n ? Math.atan2(sl / n, sa / n) : null;
}

// Position du membre au temps t, avant la plongée.
function _place(f, t, playerDist) {
  const age = t - f.t0, u = Math.min(1, age / (f.tm - f.t0));
  const [a0, l0, h0] = f.from, w = (1 - u) * (1 - u);   // le latéral et la hauteur se résorbent d'abord
  const planted = PLANTED.includes(f.form);
  const ahead = planted ? f.D - playerDist : (a0 + Math.sign(a0) * f.a) * (1 - u);
  let lat = f.lat, h = f.h;
  if (f.form === 'ring') {
    const A = f.k / f.n * Math.PI * 2 + age * 1.3;
    lat += Math.cos(A) * 4.5; h += Math.sin(A) * 4.5;
  } else if (f.form === 'snake') lat += Math.sin(age * 1.6) * _roadHalf * 0.7;
  else if (!planted) h += Math.sin(age * 2.4 + f.k) * 0.6;
  f.ra = ahead; f.rl = lat + l0 * w;   // le regard (threatAngle) suit la place près du rail, pas l'étalement
  // Linéaire en distance : l'angle à l'écran reste à peu près le même jusqu'à l'arrivée.
  if (_spread > 1 && !planted) {
    const F = 1 + (_spread - 1) * Math.max(0, ahead) / AHEAD;
    lat *= F; h = SPREAD_H0 + (h - SPREAD_H0) * F;
  }
  lat += l0 * w; h += h0 * w;
  const { pos, right } = _path.getAt(playerDist + ahead);
  _p.set(pos.x + right.x * lat, pos.y + h, pos.z + right.z * lat);
  return ahead;
}

// Retourne true si un ennemi a atteint la sonde cette image. ph : temps écoulés depuis le premier
// temps du morceau (fractionnaire) ; camQ : orientation de la caméra (halos du pollen).
export function updateFoes(dt, t, playerPos, playerVel, playerDist, beat, camPos, ph = 0, camQ = null) {
  if (!_path) return false;
  _lastPlayer.copy(playerPos); _lastVel.copy(playerVel);
  let hit = false;
  for (const f of foes) {
    if (f.pend && t >= f.t0) { f.pend = false; f.alive = true; _place(f, t, playerDist); f.pos.copy(_p); f.prev.copy(_p); }
    let heat = 0;
    if (f.alive) {
      const ahead = _place(f, t, playerDist);
      const s = (t - (f.tm - DIVE_T)) / DIVE_T;
      if (s > 0 && !f.plant) _p.lerp(_a.set(playerPos.x, playerPos.y + 0.6, playerPos.z), _smooth(Math.min(1, s)));
      f.prev.copy(f.pos);
      f.pos.copy(_p);
      f.vel.copy(f.pos).sub(f.prev).divideScalar(Math.max(dt, 1e-3));
      f.spin += dt * 2.2;
      if (f.sp === 'nautilus') f.immune = !nautilusOpen(ph);
      if (f.plant && t > f.tm + 0.6) f.alive = false;   // dépassée
      // Condamné (la salve lâchée l'abattra) : il ne touche plus la sonde, il tombe là où il arrive.
      else if (s >= 1 && !f.plant && f.doomed) { f.pend = false; killTarget(f); }
      else if (s >= 1 && !f.plant) {
        f.alive = false;
        if (_art) ART[_skin].burst(f);
        if (f.harmless) burst(f.pos, f.col, 10, 8);
        else {
          hit = true;
          burst(f.pos, f.col, 34, 18);
          playTone(120, { dur: 0.32, vol: 0.12, type: 'sine', to: 32 });
        }
      } else {
        if (f.tm - t < BLINK_T && !f.plant && !f.harmless) heat = Math.sin(t * 30) > 0 ? 0.8 : 0;
        while (f.fireI < f.fire.length && t >= f.fire[f.fireI]) {
          if (Math.abs(ahead) > FIRE_MIN && !f.doomed) fireBolt(f.pos, playerPos, playerVel, f.col, f.vel);
          f.fireI++;
        }
        const next = f.fire[f.fireI];
        if (next !== undefined && next - t < CHARGE_T) heat = Math.max(heat, 1 - (next - t) / CHARGE_T);
      }
    }
    const pop = _art ? _back(Math.min(1, (t - f.t0) / POP_T)) : 1;
    const sc = f.alive ? pop * f.size * (1 + beat * 0.25) * (1 + heat * 0.5) * Math.min(1, f.pos.distanceTo(camPos) / NEAR_CAM) : 0.0001;
    if (_art) {
      if (f.alive && _skin === 'fauna') drawCreature(f, sc / (1 + beat * 0.25), heat, t, ph, beat, playerPos, camQ);
      else if (f.alive) {
        drawFlower(f, sc / (1 + beat * 0.25), heat, t, ph, beat, playerPos);
        if (f.sp === 'pollen' && camQ) drawPollenGlow(f.pos, sc, camQ);
      }
      continue;
    }
    if (f.alive) _dummy.position.copy(f.pos); else _dummy.position.set(0, -500, 0);
    if (_skin === 'navette' && f.alive && f.vel.lengthSq() > 1) {
      // Le nez dans le sens de la course, avec un léger roulis : une navette ne tourne pas sur elle-même.
      _dummy.lookAt(_a.copy(f.pos).add(f.vel));
      _dummy.rotateZ(Math.sin(f.spin * 0.8) * 0.35);
    } else _dummy.rotation.set(f.spin * 0.7, f.spin, 0);
    _dummy.scale.setScalar(sc); _dummy.updateMatrix();
    _wireIM.setMatrixAt(f.i, _dummy.matrix); _coreIM.setMatrixAt(f.i, _dummy.matrix);
    // Les tireurs se repèrent à leur halo ; la navette, plate, n'en a que pour un tir qui charge (sinon, en plongeant sur
    // la sonde, la sphère passait contre la caméra et voilait l'écran).
    const halo = _skin === 'navette' ? heat * 0.9 : (f.fire.length ? 1.5 : 1) * (1 + heat * 0.6);
    _dummy.scale.setScalar(sc * halo + 0.0001); _dummy.updateMatrix();
    _haloIM.setMatrixAt(f.i, _dummy.matrix);
    if (f.alive) {
      _col.setHex(f.col).lerp(HOT, heat);
      _wireIM.setColorAt(f.i, _col); _haloIM.setColorAt(f.i, _col);
    }
  }
  if (_art) { commitFlora(dt, t); return hit; }
  for (const m of [_wireIM, _coreIM, _haloIM]) m.instanceMatrix.needsUpdate = true;
  _wireIM.instanceColor.needsUpdate = true; _haloIM.instanceColor.needsUpdate = true;
  return hit;
}

export function disposeFoes() {
  for (const m of [_wireIM, _coreIM, _haloIM]) {
    if (!m) continue;
    m.geometry.dispose(); m.material.dispose();
    scene.remove(m);
  }
  _wireIM = _coreIM = _haloIM = null;
  disposeFlora();
  _skin = 'drone'; _art = false;
  foes.length = 0;
  _path = null; _distAt = null;
}
