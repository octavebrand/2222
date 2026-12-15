// Le soleil HORIZONS, boss du drop 2 d'Espace (partition du 18/11, planche « Circuit Horizons ») : le soleil à
// rayures de la pub. Il approche du break (m.49) à la fin de la mer de chrome (chrome.js, qui le reflète), se bat
// posé sur l'horizon des ondes (m.69 : ses cinq bandes sont des cibles, ses rayures partent en lames qui balaient la
// largeur), se lève (m.77 : gerbes de boules ; lames et lever deux fois plus courts depuis le 22/11), ouvre son
// cœur (m.85 : le spectacle laser, faisceaux et nappes sur les temps) et éclate au premier temps de m.93, abattu
// ou non. Sa position ne dépend que du temps du morceau ; ce qu'on lui a arraché, de la partie.
//
// Partition : liste `soleil` du fichier de cues.
//   { bar, phase }   — 'approach' | 'fight' | 'rise' | 'core' : début de chaque phase
//   { bar, explode } — il éclate
//   { bar, beat?, type: 'blade' | 'nappe', h } — lame (une rayure, partie 2 mesures avant) ou nappe laser (1 mesure
//                      avant) qui passe sur la sonde à ce temps, à la hauteur h : s'en écarter en montant ou en descendant
//   { bar, beat?, type: 'orbs', n } — gerbe de n boules tirées vers la sonde (des tirs : verrouillables)
// Le soleil du décor (spaceRoute.js) s'efface pendant le combat : c'est celui-ci qu'on voit.
import * as THREE from 'three';
import { scene, camera } from '../../world.js';
import { fireBolt, burst } from '../railshooter/shots.js';
import { playTone } from '../../audio/sfx.js';

// Bandes du disque (en y, rayon 1), séparées par les rayures ; la première, au-dessus de la première rayure, est la plus grosse.
const BANDS     = [[0.25, 1], [-0.05, 0.2], [-0.35, -0.12], [-0.62, -0.44], [-1, -0.73]];
const BAND_HULL = [8, 5, 5, 5, 5];
const CORE_HULL = 16;
const BAND_PTS = 300, CORE_PTS = 1500;
const D_FAR = 1800, D_NEAR = 520;        // distance du soleil : celle du décor, puis celle du combat
const BLADE_W = 120, BLADE_N = 8;
const HIT_BLADE = 0.85, HIT_NAPPE = 0.6;  // demi-épaisseur touchante, en hauteur
const ORB_FROM = 110;                     // les boules naissent à cette distance, dans la direction du soleil
const BEAM_N = 12;
const COL_BAND = 0xFFC857, COL_CORE = 0xFFFFFF;

export const soleilTargets = [];
// Direction du disque vu de la caméra et son rayon apparent (rad) : la mer de chrome le dessine dans son ciel pour le refléter.
export const soleilSky = { dir: new THREE.Vector3(0, 0, -1), r: 0, on: false };
let _bands = [], _core = null;
let _path = null, _beatLen = 0.5, _bar = 2;
let _ph = {}, _explodeT = Infinity, _events = [], _evIdx = 0, _sync = true;
let _group = null, _disc = null, _halo = null, _beams = null, _flashEl = null;
let _blades = [], _exploded = false, _flash = 0;
const _c = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _a = new THREE.Vector3(), _from = new THREE.Vector3(), _to = new THREE.Vector3();
const _ease = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };

const DISC_U = { uAlive: { value: [1, 1, 1, 1, 1] }, uFlash: { value: [0, 0, 0, 0, 0] }, uCore: { value: 0 }, uCoreFlash: { value: 0 }, uPulse: { value: 0 } };
function _discMat() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, uniforms: DISC_U, extensions: { derivatives: true },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uAlive[5]; uniform float uFlash[5]; uniform float uCore, uCoreFlash, uPulse; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float d = length(p), w = fwidth(d);
        vec3 col = mix(vec3(1.0, 0.31, 0.545), vec3(1.0, 0.659, 0.361), smoothstep(-1.0, 0.1, p.y));
        col = mix(col, vec3(1.0, 0.914, 0.659), smoothstep(0.1, 1.0, p.y));
        float a = 0.0, fl = 0.0;
        ${BANDS.map(([lo, hi], i) => `if (p.y >= ${lo.toFixed(2)} && p.y <= ${hi.toFixed(2)}) { a = uAlive[${i}]; fl = uFlash[${i}]; }`).join('\n        ')}
        a *= 1.0 - smoothstep(1.0 - w, 1.0, d);
        col = mix(col, vec3(1.0), fl * 0.8);
        float core = (1.0 - smoothstep(0.16, 0.22, d)) * uCore;
        float ring = smoothstep(0.24, 0.26, d) * (1.0 - smoothstep(0.29, 0.33 + uPulse * 0.05, d)) * uCore;
        col = mix(col, mix(vec3(1.0, 0.97, 0.9), vec3(1.0), uCoreFlash), max(core, ring * 0.9));
        col += vec3(0.25, 0.9, 1.0) * ring * 0.5;
        a = max(a, max(core, ring));
        if (a < 0.01) discard;
        gl_FragColor = vec4(pow(col, vec3(2.2)), a);   // couleurs de la pub, écrites en sRGB
        #include <colorspace_fragment>
      }`,
  });
}

function _glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,150,120,.55)'); gr.addColorStop(0.45, 'rgba(255,90,140,.18)'); gr.addColorStop(1, 'rgba(255,90,140,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function _target(hull, value, col) {
  const t = { kind: 'opp', alive: false, pos: new THREE.Vector3(), col, hull, hull0: hull, value, dead: false };
  t.onKill = () => _killed(t);
  t.onHit = () => { const i = _bands.indexOf(t); if (i >= 0) DISC_U.uFlash.value[i] = 1; else DISC_U.uCoreFlash.value = 1; };
  soleilTargets.push(t);
  return t;
}

// Lame (rayure du soleil, crème) ou nappe laser (verte) : une barre qui balaie toute la largeur, au-dessus du relief.
function _bladeMesh() {
  const m = new THREE.Mesh(new THREE.BoxGeometry(BLADE_W, 0.9, 0.5), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, fog: false, depthTest: false }));
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(BLADE_W, 7), new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false, map: _glowTex() }));
  m.renderOrder = 5; gl.renderOrder = 4; m.add(gl); m.visible = false;
  scene.add(m);
  return { m, gl, on: false, tHit: 0, lead: 0, h: 0, kind: 'blade', checked: false };
}

export function initSoleil(path, cues, toT, beatLen) {
  disposeSoleil();
  _path = path; _beatLen = beatLen; _bar = beatLen * 4;
  _ph = {}; _events = [];
  for (const c of cues ?? []) {
    const t = toT(c.bar, c.beat);
    if (c.phase) _ph[c.phase] = t;
    else if (c.explode) _explodeT = t;
    else if (c.type === 'orbs') _events.push({ ...c, tHit: t, t });
    else _events.push({ ...c, tHit: t, t: t - (c.type === 'nappe' ? 1 : 2) * _bar });
  }
  _events.sort((x, y) => x.t - y.t);

  _group = new THREE.Group();
  _disc = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), _discMat());
  _halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: _glowTex(), fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
  _halo.scale.set(5.4, 5.4, 1);
  _disc.renderOrder = -1; _halo.renderOrder = -1;
  _group.add(_halo, _disc);
  // Le spectacle laser : des faisceaux partis du cœur, qui s'ouvrent et se referment sur les temps.
  _beams = new THREE.Group();
  const cols = [0x4BFF7A, 0x3FE6FF, 0x4BFF7A, 0xFF4FB8];
  for (let i = 0; i < BEAM_N; i++) {
    const b = new THREE.Group();
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 1), new THREE.MeshBasicMaterial({ color: cols[i % 4], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    const halo = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 1), new THREE.MeshBasicMaterial({ color: cols[i % 4], transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    core.position.z = halo.position.z = 0.5;
    b.add(core, halo); _beams.add(b);
  }
  _beams.visible = false;
  scene.add(_group, _beams);
  _blades = Array.from({ length: BLADE_N }, _bladeMesh);
  _flashEl = document.createElement('div');
  _flashEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:#FFF5E6;opacity:0;z-index:20';
  document.body.appendChild(_flashEl);

  _bands = BAND_HULL.map(h => _target(h, BAND_PTS, COL_BAND));
  _core = _target(CORE_HULL, CORE_PTS, COL_CORE);
  resetSoleil();
}

// Après un saut dans le morceau : tout ce qu'on lui avait arraché repousse.
export function resetSoleil() {
  _exploded = false; _flash = 0; _sync = true;
  for (const t of soleilTargets) { t.alive = false; t.dead = false; t.hull = t.hull0; }
  DISC_U.uAlive.value = [1, 1, 1, 1, 1];
  for (const b of _blades) { b.on = false; b.m.visible = false; }
  if (_group) _group.visible = true;
}

// Un saut dans le morceau ne relance pas les lames passées.
function _syncEvents(t) {
  _evIdx = 0;
  while (_evIdx < _events.length && _events[_evIdx].t < t - 0.3) _evIdx++;
  _sync = false;
}

function _spawn(ev, t, playerPos, playerVel) {
  if (ev.type === 'orbs') {
    _a.copy(_c).sub(playerPos).normalize();
    for (let i = 0; i < ev.n; i++) {
      const s = i - (ev.n - 1) / 2;
      _from.copy(playerPos).addScaledVector(_a, ORB_FROM).addScaledVector(_r, s * 7).addScaledVector(_u, -2 + Math.abs(s));
      fireBolt(_from, _to.set(playerPos.x + s * 1.6, playerPos.y, playerPos.z), playerVel, 0xFF4FB8);
    }
    return;
  }
  const b = _blades.find(x => !x.on);
  if (!b) return;
  Object.assign(b, { on: true, tHit: ev.tHit, lead: ev.tHit - ev.t, h: ev.h, kind: ev.type, checked: false });
  const nappe = ev.type === 'nappe';
  b.m.material.color.setHex(nappe ? 0x7CFFB0 : 0xFFE2B8);
  b.gl.material.color.setHex(nappe ? 0x4BFF7A : 0xFF7A9A);
  b.m.scale.y = nappe ? 0.45 : 1;
  // La rayure d'où part la lame s'allume : la plus haute pour une lame haute.
  if (!nappe) DISC_U.uFlash.value[Math.min(4, Math.max(0, Math.floor((1 - ev.h / 6) * 5)))] = 0.8;
}

// Retourne true si une lame ou une nappe a touché la sonde.
export function updateSoleil(dt, t, dist, playerPos, playerVel, beat) {
  if (!_group) return false;
  _flash = Math.max(0, _flash - dt * 0.9);
  _flashEl.style.opacity = _flash.toFixed(3);
  const tA = _ph.approach ?? Infinity;
  soleilSky.on = false;
  if (t < tA || _exploded) {
    _group.visible = false; _beams.visible = false;
    for (const x of soleilTargets) x.alive = false;
    for (const b of _blades) { b.on = false; b.m.visible = false; }
    return false;
  }
  if (t >= _explodeT) { _explode(true); return false; }
  if (_sync) _syncEvents(t);

  const near = _ease((t - tA) / ((_ph.fight ?? tA + 4 * _bar) - tA));
  const rise = _ease((t - (_ph.rise ?? Infinity)) / (2 * _bar));
  const D = D_FAR + (D_NEAR - D_FAR) * near, R = D * (0.115 + 0.085 * near);
  const Y = 70 + (4.4 - 70) * near + 125 * rise;
  const kickBeat = beat * (t >= (_ph.fight ?? Infinity) ? 1 : 0.4);
  _c.set(_path.getAt(dist).pos.x, Y, camera.position.z - D);
  _r.setFromMatrixColumn(camera.matrixWorld, 0); _u.setFromMatrixColumn(camera.matrixWorld, 1);
  _group.visible = true;
  _group.position.copy(_c);
  soleilSky.dir.copy(_c).sub(camera.position);
  soleilSky.r = Math.atan(R / soleilSky.dir.length()); soleilSky.dir.normalize(); soleilSky.on = true;
  _group.quaternion.copy(camera.quaternion);
  _group.scale.setScalar(R * (1 + 0.035 * kickBeat));
  DISC_U.uPulse.value = kickBeat;

  const fight = t >= (_ph.fight ?? Infinity);
  _bands.forEach((bd, i) => {
    const my = (BANDS[i][0] + BANDS[i][1]) / 2;
    bd.pos.copy(_c).addScaledVector(_u, my * R);
    // Sous l'horizon, cachée par les ondes : pas verrouillable.
    bd.alive = fight && !bd.dead && bd.pos.y > 1.5;
    const a = DISC_U.uAlive.value;
    a[i] += ((bd.dead ? 0 : 1) - a[i]) * Math.min(1, dt * 4);
    DISC_U.uFlash.value[i] = Math.max(0, DISC_U.uFlash.value[i] - dt * 3);
  });
  const coreOpen = t >= (_ph.core ?? Infinity) || (fight && _bands.every(b => b.dead));
  _core.pos.copy(_c);
  _core.alive = coreOpen && !_core.dead && _c.y > 2;
  DISC_U.uCore.value += ((coreOpen ? 1 : 0) - DISC_U.uCore.value) * Math.min(1, dt * 3);
  DISC_U.uCoreFlash.value = Math.max(0, DISC_U.uCoreFlash.value - dt * 4);
  _halo.material.opacity = 0.45 + 0.55 * _bands.filter(b => !b.dead).length / 5;

  // Les faisceaux du cœur : vers la piste, en éventail qui s'ouvre et se referme sur les temps.
  const laser = t >= (_ph.core ?? Infinity);
  _beams.visible = laser;
  if (laser) {
    const ph = (t - (_ph.core ?? 0)) / _beatLen, spread = 0.18 + 0.35 * Math.abs(Math.sin(ph * Math.PI / 4));
    _beams.position.copy(_c);
    _beams.lookAt(playerPos);
    _beams.children.forEach((b, i) => {
      const k = i / (BEAM_N - 1) - 0.5;
      b.rotation.set(-0.05 - 0.12 * (0.5 + 0.5 * Math.sin(ph * 0.5 + i)), k * spread * 2, 0);
      b.scale.set(1, 1, D * 1.1);
      b.children[0].material.opacity = 0.6 + 0.4 * beat;
    });
  }

  while (_evIdx < _events.length && _events[_evIdx].t <= t) _spawn(_events[_evIdx++], t, playerPos, playerVel);
  let hit = false;
  for (const b of _blades) {
    if (!b.on) continue;
    const back = (b.tHit - t) / b.lead;
    if (back < -0.4) { b.on = false; b.m.visible = false; continue; }
    // Du soleil à la sonde, puis derrière elle.
    const ahead = back > 0 ? back * (D - 20) : back * 220;
    b.m.position.set(_path.getAt(dist).pos.x, b.h, playerPos.z - ahead);
    b.m.visible = back < 1;
    b.gl.material.opacity = 0.7 + 0.3 * beat;
    if (back <= 0 && !b.checked) {
      b.checked = true;
      if (Math.abs(playerPos.y - b.h) < (b.kind === 'nappe' ? HIT_NAPPE : HIT_BLADE)) hit = true;
      else playTone(b.kind === 'nappe' ? 1400 : 900, { dur: 0.12, vol: 0.06, type: 'triangle', to: b.kind === 'nappe' ? 2200 : 1300 });
    }
  }
  return hit;
}

// onKill des cibles (combat.js) : une bande qui tombe, le cœur qui fait éclater le soleil.
function _killed(tgt) {
  tgt.dead = true;
  if (tgt === _core) { _explode(false); return; }
  burst(tgt.pos, 0xFFE9A8, 90, 40);
  burst(tgt.pos, 0xFF4F8B, 50, 30);
  playTone(90, { dur: 0.6, vol: 0.18, type: 'sawtooth', to: 30, cutoff: 900 });
}

function _explode(timeout) {
  if (_exploded) return;
  _exploded = true;
  _group.visible = false; _beams.visible = false;
  for (const x of soleilTargets) { x.alive = false; x.dead = true; }
  for (const b of _blades) { b.on = false; b.m.visible = false; }
  burst(_c, 0xFFFFFF, 160, 60);
  burst(_c, 0xFFA85C, 120, 50);
  playTone(60, { dur: 1.6, vol: 0.24, type: 'sawtooth', to: 20, cutoff: 700 });
  _flash = timeout ? 0.85 : 1;
}

export function disposeSoleil() {
  for (const o of [_group, _beams, ..._blades.map(b => b.m)]) {
    if (!o) continue;
    scene.remove(o);
    o.traverse(c => { c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose(); });
  }
  _flashEl?.remove();
  _group = _disc = _halo = _beams = _flashEl = null; _blades = []; _path = null;
  soleilTargets.length = 0; _bands = []; _core = null; _explodeT = Infinity;
}
