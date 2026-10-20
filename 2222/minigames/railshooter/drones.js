// Vagues de drones le long d'un tracé (circuits) : formations filaires qui apparaissent loin
// devant et avancent sur le tracé moins vite que le joueur, qui les rattrape —
// on les voit venir plusieurs secondes, le temps de balayer le réticule.
// Elles tirent de face, donc visiblement (cf. shots.js) : un tireur rougeoie
// avant chaque tir. Un drone qu'on n'a pas abattu explose en croisant le
// joueur — purement visuel, choix du 14/10 : ça ne le touche pas. Les kamikazes (orange) quittent le tracé et plongent sur
// le joueur — à abattre ou à esquiver au strafe.
import * as THREE from 'three';
import { scene } from '../../world.js';
import { fireBolt, burst } from './shots.js';
import { playTone } from '../../audio/sfx.js';

const DRONE_N     = 48;
const SPAWN_AHEAD = 165;
const DRONE_SPEED = 22;       // u/s le long du tracé ; le joueur en fait ~42…
// …mais jamais moins de MIN_CLOSE plus lent que lui : touché, le joueur tombe
// à ~17 u/s, ne dépassait plus les drones, les vagues s'empilaient devant lui
// et tiraient toutes — spirale sans issue (retour du 14/10).
const MIN_CLOSE   = 16;
const BLINK_AHEAD = 22;       // un drone pas abattu clignote en arrivant sur le joueur…
const BLOW_AHEAD  = 4;        // …et explose au moment de le croiser
const MAX_ALIVE   = 12;       // au-delà, la vague suivante attend
const FIRE_RANGE  = [40, 120];
const FIRE_EVERY  = [1.0, 1.8];   // un tireur tire tant qu'il est à portée, pas une seule fois
const CHARGE_T    = 0.45;         // rougeoiement avant le tir
const DART_ARM    = 120;          // un kamikaze commence à rougeoyer à cette distance…
const DART_DIVE   = 75;           // …et plonge à celle-ci, vers là où le joueur sera
const DART_SPEED  = 60;
const DART_LIFE   = 2.5;
const DART_HIT_R  = 2.0;
const DART_COL    = 0xFF5522;
const COLORS      = [0x33F0FF, 0xFF3FD0, 0xB8FF3A, 0xFFE14D];
const HOT         = new THREE.Color(0xFFFFFF);

// Densité des vagues par niveau : [écart entre vagues (s), formations possibles,
// part de tireurs]. Le niveau suit la structure du morceau via les cues
// 'waveIntensity' (setWaveLevel, -1 = plus de vagues) ; sans elles, il monte
// avec le temps de course (WAVE_RAMP), sauf si l'hôte fixe un niveau de départ.
const WAVE_LEVELS = [
  [3.6, ['line', 'vee'],                          0.35],
  [3.2, ['vee', 'ring', 'snake', 'darts'],        0.45],
  [2.8, ['ring', 'snake', 'cross', 'darts'],      0.5],
  [2.4, ['ring', 'cross', 'vee', 'darts', 'darts'], 0.6],
];
const WAVE_RAMP = [0, 40, 100, 170];

export const waveDrones = [];
let _wireIM = null, _coreIM = null, _haloIM = null;
let _path = null, _roadHalf = 8, _nextWave = 0, _waveIdx = 0, _level = null;

export function setWaveLevel(level) { _level = level; }
const _dummy = new THREE.Object3D();
const _col   = new THREE.Color();

// startLevel : niveau de départ (-1 = aucune vague tant qu'une cue n'en décide pas).
export function initDrones(path, roadHalf, startLevel = null) {
  disposeDrones();
  _path = path; _roadHalf = roadHalf;
  _nextWave = 2.5; _waveIdx = 0; _level = startLevel;
  // Filaire + noyau sombre + halo additif : lisible sur le noir, sans lumière.
  _wireIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.6, 0),
    new THREE.MeshBasicMaterial({ wireframe: true }), DRONE_N);
  _coreIM = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.75),
    new THREE.MeshBasicMaterial({ color: 0x0A0614 }), DRONE_N);
  // Halo discret : à 2.7 / 0.18, une vague au centre faisait une tache grise
  // qui masquait les tirs (retour du 14/10 : « manque de visibilité »).
  _haloIM = new THREE.InstancedMesh(new THREE.SphereGeometry(1.9, 10, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.12, depthWrite: false,
      blending: THREE.AdditiveBlending }), DRONE_N);
  for (const m of [_wireIM, _coreIM, _haloIM]) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    scene.add(m);
  }
  for (let i = 0; i < DRONE_N; i++) {
    waveDrones.push({ kind: 'drone', i, alive: false, pos: new THREE.Vector3(), col: 0xFFFFFF,
      dist: 0, lat: 0, h: 0, ph: 0, spin: 0, ringR: 0, ringA: 0, snake: false, shooter: false,
      fireT: 0, charge: 0, dart: false, diving: false, dv: new THREE.Vector3(), life: 0, speed: 0, vel: new THREE.Vector3() });
    _wireIM.setColorAt(i, _col.setHex(0xFFFFFF)); _haloIM.setColorAt(i, _col);
  }
}

// formation : 'line' | 'vee' | 'ring' | 'snake' | 'cross' | 'darts'
export function spawnWave(playerDist, formation, shooterK = 0.25) {
  const dart = formation === 'darts';
  const col  = dart ? DART_COL : COLORS[_waveIdx++ % COLORS.length];
  const base = playerDist + SPAWN_AHEAD;
  const W    = _roadHalf * 0.8;
  const slots = [];   // [avance le long du tracé, latéral, hauteur]
  if (formation === 'line')  for (let k = 0; k < 5; k++) slots.push([0, -W + k * W / 2, 3.5]);
  if (formation === 'vee')   for (let k = 0; k < 7; k++) { const s = k - 3; slots.push([Math.abs(s) * 6, s * W / 3, 3 + Math.abs(s) * 0.8]); }
  if (formation === 'snake') for (let k = 0; k < 7; k++) slots.push([k * 7, 0, 4]);
  if (dart) for (let k = 0; k < 3; k++) slots.push([k * 10, (k - 1) * W * 0.6, 6]);
  if (formation === 'cross') for (let k = 0; k < 9; k++) slots.push(k < 5 ? [0, (k - 2) * W / 2.2, 5] : [(k - 6.5) * 8, 0, 5]);
  const ring = formation === 'ring';
  if (ring) for (let k = 0; k < 8; k++) slots.push([0, 0, 5.5]);

  slots.forEach(([ahead, lat, h], k) => {
    const d = waveDrones.find(v => !v.alive);
    if (!d) return;
    d.alive = true; d.dart = dart; d.diving = false; d.charge = 0;
    d.col = col; d.dist = base + ahead; d.lat = lat; d.h = h;
    d.ph = k * 0.7; d.spin = Math.random() * 6;
    d.snake = formation === 'snake';
    d.ringR = ring ? 4.5 : 0; d.ringA = ring ? k / 8 * Math.PI * 2 : 0;
    d.shooter = !dart && Math.random() < shooterK;
    d.fireT   = Math.random() * FIRE_EVERY[0];
    _wireIM.setColorAt(d.i, _col.setHex(col)); _haloIM.setColorAt(d.i, _col);
  });
  _wireIM.instanceColor.needsUpdate = true; _haloIM.instanceColor.needsUpdate = true;
}

// Retourne true si un kamikaze a percuté le joueur cette frame.
export function updateDrones(dt, raceT, playerPos, playerVel, playerDist, beat, playerSpeed) {
  if (!_wireIM) return false;
  let hit = false;
  const lv = _level ?? WAVE_RAMP.findLastIndex(t => raceT >= t);
  _nextWave -= dt;
  if (lv >= 0 && _nextWave <= 0) {
    if (waveDrones.filter(d => d.alive).length >= MAX_ALIVE) _nextWave = 0.5;
    else {
      const [gap, forms, shooters] = WAVE_LEVELS[Math.min(lv, WAVE_LEVELS.length - 1)];
      spawnWave(playerDist, forms[Math.floor(Math.random() * forms.length)], shooters);
      _nextWave = gap;
    }
  }
  for (const d of waveDrones) {
    let heat = 0;
    if (d.alive && d.diving) {
      d.pos.addScaledVector(d.dv, dt);
      d.life -= dt; d.spin += dt * 9;
      heat = 1;
      if (d.pos.distanceTo(playerPos) < DART_HIT_R) { d.alive = false; hit = true; burst(d.pos, DART_COL, 40, 20); }
      else if (d.life <= 0) d.alive = false;
    } else if (d.alive) {
      d.speed = Math.min(DRONE_SPEED, playerSpeed - MIN_CLOSE);
      d.dist += d.speed * dt;
      d.ph   += dt; d.spin += dt * 2.2;
      const ahead = d.dist - playerDist;
      if (ahead < BLOW_AHEAD) {
        d.alive = false;
        burst(d.pos, d.col, 34, 18);
        playTone(120, { dur: 0.32, vol: 0.12, type: 'sine', to: 32 });
      } else {
        if (ahead < BLINK_AHEAD) heat = Math.max(heat, Math.sin(d.ph * 30) > 0 ? 1 : 0);
        const { pos, right, tan } = _path.getAt(d.dist);
        d.vel.set(tan.x * d.speed, 0, tan.z * d.speed);
        let lat = d.lat, h = d.h;
        if (d.snake) lat += Math.sin(d.ph * 1.6) * _roadHalf * 0.7;
        else if (d.ringR) { d.ringA += dt * 1.3; lat += Math.cos(d.ringA) * d.ringR; h += Math.sin(d.ringA) * d.ringR; }
        else h += Math.sin(d.ph * 2.4) * 0.6;
        d.pos.set(pos.x + right.x * lat, pos.y + h, pos.z + right.z * lat);
        if (d.dart && ahead < DART_ARM) {
          heat = Math.min(1, (DART_ARM - ahead) / (DART_ARM - DART_DIVE));
          if (ahead < DART_DIVE) {
            const t = d.pos.distanceTo(playerPos) / (DART_SPEED + Math.hypot(playerVel.x, playerVel.z));
            d.dv.set(playerPos.x + playerVel.x * t, playerPos.y + 0.6, playerPos.z + playerVel.z * t)
              .sub(d.pos).setLength(DART_SPEED);
            d.diving = true; d.life = DART_LIFE;
          }
        } else if (d.shooter) {
          d.fireT -= dt;
          if (d.charge > 0) {
            d.charge += dt;
            heat = d.charge / CHARGE_T;
            if (d.charge >= CHARGE_T) {
              d.charge = 0;
              d.fireT  = FIRE_EVERY[0] + Math.random() * (FIRE_EVERY[1] - FIRE_EVERY[0]);
              fireBolt(d.pos, playerPos, playerVel, d.col, d.vel);
            }
          } else if (d.fireT <= 0 && ahead > FIRE_RANGE[0] && ahead < FIRE_RANGE[1]) d.charge = 0.0001;
        }
      }
    }
    const s = d.alive ? (1 + beat * 0.25) * (1 + heat * 0.5) : 0.0001;
    if (d.alive) _dummy.position.copy(d.pos); else _dummy.position.set(0, -500, 0);
    _dummy.rotation.set(d.spin * 0.7, d.spin, 0);
    _dummy.scale.setScalar(s); _dummy.updateMatrix();
    _wireIM.setMatrixAt(d.i, _dummy.matrix); _coreIM.setMatrixAt(d.i, _dummy.matrix);
    _dummy.scale.setScalar(s * (d.shooter ? 1.5 : 1) * (1 + heat * 0.6)); _dummy.updateMatrix();   // les tireurs se repèrent
    _haloIM.setMatrixAt(d.i, _dummy.matrix);
    if (d.alive) {
      _col.setHex(d.col).lerp(HOT, heat);
      _wireIM.setColorAt(d.i, _col); _haloIM.setColorAt(d.i, _col);
    }
  }
  for (const m of [_wireIM, _coreIM, _haloIM]) m.instanceMatrix.needsUpdate = true;
  _wireIM.instanceColor.needsUpdate = true; _haloIM.instanceColor.needsUpdate = true;
  return hit;
}

export function disposeDrones() {
  for (const m of [_wireIM, _coreIM, _haloIM]) {
    if (!m) continue;
    m.geometry.dispose(); m.material.dispose();
    scene.remove(m);
  }
  _wireIM = _coreIM = _haloIM = null;
  waveDrones.length = 0;
  _path = null;
}
