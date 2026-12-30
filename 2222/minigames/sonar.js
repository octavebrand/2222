import * as THREE from 'three';
import { scene, camera, isFreeSpot, occupiedPositions, BOUND } from '../world.js';
import { triggerMonologue, isMonologueShowing } from '../monologue.js';
import { MONOLOGUES, SONAR_FIXED, SONAR_NODES } from '../dialogues.js';
import { addData, getGauge, getGaugeMax, markSonarCollected, isSonarCollected } from '../idle.js';
import { currentLevel } from '../levelManager.js';
import { audioManager } from '../audio/AudioManager.js';
import { track as HARDCORE } from '../audio/cues/sonar-hardcore.js';

// ── SON ───────────────────────────────────────────────────────────────────────
let _audioCtx    = null;
let _pingBuffers = [];
// Demi-tons par sample (ping-1/2/3) : les samples ne sont pas sur la même note
// (ping-1/2 ≈ F#4 −30 cents, ping-3 ≈ A#3), un décalage unique ne peut pas tous les caler.
let _pitch       = [0, 0, 0];
let _pingBus     = null;

// ── HARDCORE — spam de la touche sonar ────────────────────────────────────────
// Sans cooldown, les pings (7 s chacun) saturent quand on martèle : au-delà d'un
// certain rythme, le morceau hardcore remplace les pings et coupe la musique du niveau.
const SPAM_GAP         = 1 / 3; // s — écart moyen max entre appuis pour basculer (3 appuis/s)
const SPAM_PRESSES     = 4;    // appuis sur lesquels on mesure le rythme
const HARDCORE_RELEASE = 1.2;  // s sans appui → retour pings + musique
let _hardcoreBuf  = null;
const _hardcoreCache = new Map(); // url → AudioBuffer | null (null = fichier absent, pas de re-fetch)
let _hardcoreSrc  = null;
let _hardcoreOn   = false; // séquence de spam en cours — reste vrai après la fin du morceau, jusqu'au relâchement
let _hardcoreGain = null;
let _hardcoreAt   = 0;    // currentTime du contexte au départ du morceau
let _hardcoreBeats = null; // bpmBeats du fichier chargé — null si on n'a pas sa grille (fichier propre au niveau)
let _onHardcore   = null; // (jouant) => … — un niveau y branche son danceMode
let _pressTimes   = [];

async function _loadPingSound(hardcoreSlug) {
  try {
    if (!_audioCtx) _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    _pingBuffers = await Promise.all(
      [1, 2, 3].map(async n => {
        const res  = await fetch(`/audio/sfx/sonar-ping-${n}.mp3`);
        const data = await res.arrayBuffer();
        return _audioCtx.decodeAudioData(data);
      })
    );
  } catch (_) {
    _pingBuffers = [];
  }
  let file = `/audio/${hardcoreSlug}.mp3`;
  _hardcoreBuf = await _loadHardcore(file);
  if (!_hardcoreBuf) { file = HARDCORE.file; _hardcoreBuf = await _loadHardcore(file); }
  _hardcoreBeats = file === HARDCORE.file ? HARDCORE.bpmBeats : null;
}

async function _loadHardcore(url) {
  if (_hardcoreCache.has(url)) return _hardcoreCache.get(url);
  let buf = null;
  try {
    const res = await fetch(url);
    buf = await _audioCtx.decodeAudioData(await res.arrayBuffer());
  } catch (_) {} // Vite renvoie index.html pour un fichier absent → decode échoue
  _hardcoreCache.set(url, buf);
  return buf;
}

function _isSpamming() {
  const now = performance.now() / 1000;
  _pressTimes.push(now);
  if (_pressTimes.length > SPAM_PRESSES) _pressTimes.shift();
  if (_pressTimes.length < SPAM_PRESSES) return false;
  const gap = (now - _pressTimes[0]) / (SPAM_PRESSES - 1);
  return gap < SPAM_GAP;
}

function _startHardcore() {
  if (_hardcoreOn || !_hardcoreBuf) return;
  _hardcoreOn = true;
  const t = _audioCtx.currentTime;
  // On lâche le bus des pings en cours (fondu) ; les prochains pings en recréent un.
  if (_pingBus) {
    _pingBus.gain.setValueAtTime(_pingBus.gain.value, t);
    _pingBus.gain.linearRampToValueAtTime(0, t + 0.15);
    _pingBus = null;
  }
  audioManager.fadeOut(0.3);
  _hardcoreGain = _audioCtx.createGain();
  _hardcoreGain.connect(_audioCtx.destination);
  const src = _hardcoreSrc = _audioCtx.createBufferSource();
  src.buffer = _hardcoreBuf;
  src.connect(_hardcoreGain);
  src.onended = () => { if (_hardcoreSrc === src) { _hardcoreSrc = null; _hardcoreGain = null; _onHardcore?.(false); } };
  src.start();
  _hardcoreAt = _audioCtx.currentTime;
  _onHardcore?.(true);
}

// Phase du beat (0 → 1) du morceau tel qu'on l'ENTEND (latence de sortie retranchée,
// comme le mini-jeu de danse) ; null s'il ne joue pas ou si sa grille est inconnue.
export function getHardcorePhase() {
  const b = _hardcoreBeats;
  if (!_hardcoreSrc || !b) return null;
  const t = _audioCtx.currentTime - (_audioCtx.outputLatency || _audioCtx.baseLatency || 0) - _hardcoreAt - b[0];
  return t < 0 ? 0 : (t / ((b[3] - b[0]) / 3)) % 1;
}

function _stopHardcore(restoreMusic) {
  _pressTimes.length = 0;
  if (!_hardcoreOn) return;
  _hardcoreOn = false;
  if (_hardcoreSrc) {
    _onHardcore?.(false);
    const t = _audioCtx.currentTime;
    _hardcoreGain.gain.setValueAtTime(_hardcoreGain.gain.value, t);
    _hardcoreGain.gain.linearRampToValueAtTime(0, t + 0.6);
    _hardcoreSrc.stop(t + 0.6);
    _hardcoreSrc  = null;
    _hardcoreGain = null;
  }
  if (restoreMusic) audioManager.fadeIn(1.5);
}

function _playPing() {
  if (_pingBuffers.length && _audioCtx) {
    if (_audioCtx.state === 'suspended') _audioCtx.resume();
    const i    = Math.floor(Math.random() * _pingBuffers.length);
    const buf  = _pingBuffers[i];
    const src  = _audioCtx.createBufferSource();
    src.buffer = buf;
    src.detune.value = (_pitch[i] ?? 0) * 100;
    const gain = _audioCtx.createGain();
    gain.gain.value = 0.7;
    if (!_pingBus) {
      _pingBus = _audioCtx.createGain();
      _pingBus.connect(_audioCtx.destination);
    }
    src.connect(gain);
    gain.connect(_pingBus);
    src.start();
    return;
  }
  if (!_audioCtx) _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const ctx  = _audioCtx;
  const osc  = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.type = 'sine';
  osc.detune.value = _pitch[0] * 100;
  osc.frequency.setValueAtTime(720, ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(160, ctx.currentTime + 0.40);
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(0.16, ctx.currentTime + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.65);
  osc.start(ctx.currentTime);
  osc.stop(ctx.currentTime + 0.66);
}

// ── STATE ─────────────────────────────────────────────────────────────────────
let _nodes     = [];
let _rings     = [];
let _pings     = [];
let _heightFn  = null;
let _color     = 0x44FFCC;
const BEAM_H = 40, BEAM_T = 1.6;
let _total     = 0;
let _collected = 0;

const MAX_R    = 64;
const RING_SPD = 22;
const COLL_R   = 2.5;
const PING_SPD = 10;
const PING_MAX = 9;
const RING_N   = 80;

// ── NODE DE COMPLÉTION — le 9e node, apparaît une fois les 8 autres trouvés ────
let _completion        = null; // { text, reward } | null
let _onComplete        = null;
let _completionSpawned = false;
// Multiplicateur global des gains de jauge du sonar (rewards par niveau inchangés)
const SONAR_GAIN = 1.3;

// ── LUEUR DES NODES ───────────────────────────────────────────────────────────
// Une PointLight coûte sur chaque pixel du niveau même à intensité 0 : trois lampes en tout,
// prêtées à chaque image aux nodes allumés les plus proches, ceux à l'écran d'abord. Leur nombre
// ne change pas en cours de niveau (sinon tous les shaders se recompilent).
const LAMPS_MAX = 3;
const _lamps = [];
const _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4(), _ball = new THREE.Sphere();

function _makeGlow(color, distance) {
  if (_lamps.length < LAMPS_MAX) {
    const lamp = new THREE.PointLight(color, 0, distance);
    scene.add(lamp);
    _lamps.push(lamp);
  }
  return { color, distance, intensity: 0 };
}

function _syncLamps() {
  const lit = _nodes.filter(n => n.glow.intensity > 0);
  if (lit.length > _lamps.length) {
    _frustum.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const n of lit) {
      _ball.center.copy(n.group.position);
      _ball.radius = n.glow.distance + 2; // marge : la caméra bouge encore dans l'image
      n.glow.rank = n.group.position.distanceTo(camera.position) + (_frustum.intersectsSphere(_ball) ? 0 : 1e4);
    }
    lit.sort((a, b) => a.glow.rank - b.glow.rank);
  }
  _lamps.forEach((lamp, i) => {
    const n = lit[i];
    lamp.intensity = n ? n.glow.intensity : 0;
    if (!n) return;
    lamp.color.setHex(n.glow.color);
    lamp.distance = n.glow.distance;
    lamp.position.copy(n.group.position);
    lamp.position.y += 0.9 * n.group.scale.y;
  });
}

// Emplacements imposés par le niveau (initSonar({ spots })) — consommés avant
// tout tirage aléatoire. Pas de push dans occupiedPositions : le niveau les a
// déjà réservés en zone d'exclusion (ex. clairières de la forêt).
let _spots = [];

function _randomFreePos(minDist = 5, maxTries = 60) {
  if (_spots.length) return _spots.shift();
  for (let i = 0; i < maxTries; i++) {
    const x = (Math.random() * 2 - 1) * BOUND;
    const z = (Math.random() * 2 - 1) * BOUND;
    if (isFreeSpot(x, z, minDist)) {
      occupiedPositions.push({ x, z });
      return { x, z };
    }
  }
  return { x: (Math.random() * 2 - 1) * BOUND, z: (Math.random() * 2 - 1) * BOUND };
}

// ── HUD ───────────────────────────────────────────────────────────────────────
let _hudEl    = null;
let _dotEl    = null;
let _wasReady = true;

function _injectHud() {
  if (_hudEl) return;
  const style = document.createElement('style');
  style.textContent = `
    #sonar-hud {
      position: fixed;
      top: 58px;
      right: 18px;
      font-family: 'Courier New', monospace;
      font-size: 12px;
      letter-spacing: 0.08em;
      color: rgba(140, 255, 210, 0.85);
      text-shadow: 0 0 8px rgba(80, 255, 180, 0.35);
      pointer-events: none;
      z-index: 9050;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 4px;
    }
    #sonar-row {
      display: flex;
      align-items: center;
      gap: 7px;
    }
    #sonar-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: rgba(80, 255, 180, 0.85);
      box-shadow: 0 0 7px rgba(80, 255, 180, 0.9);
      transition: background 0.3s, box-shadow 0.3s;
      flex-shrink: 0;
    }
    #sonar-dot.charging {
      background: rgba(80, 255, 180, 0.18);
      box-shadow: none;
    }
  `;
  document.head.appendChild(style);
  _hudEl = document.createElement('div');
  _hudEl.id = 'sonar-hud';

  const row = document.createElement('div');
  row.id = 'sonar-row';
  _dotEl = document.createElement('div');
  _dotEl.id = 'sonar-dot';
  const label = document.createElement('span');
  label.id = 'sonar-label';
  row.appendChild(_dotEl);
  row.appendChild(label);
  _hudEl.appendChild(row);

  document.body.appendChild(_hudEl);
  _refreshHud(true);
}

function _refreshHud(force) {
  if (!_hudEl) return;
  const ready = !isMonologueShowing();
  if (force || ready !== _wasReady) {
    _dotEl.className = ready ? '' : 'charging';
    _wasReady = ready;
  }
  document.getElementById('sonar-label').textContent = `⬡ ${_collected}/${_total}`;
}

function _removeHud() {
  _hudEl?.remove();
  _hudEl = null;
  _dotEl = null;
  _wasReady = true;
}

// ── NODES ─────────────────────────────────────────────────────────────────────
// Clé de sauvegarde d'un indice : son texte, sauf s'il sert plusieurs fois (« Prélevement effectué. », dans un
// même niveau et d'un niveau à l'autre) : sans son rang, un seul ramassé les donnait tous au chargement suivant.
const _texts = [SONAR_FIXED, SONAR_NODES].flatMap(Object.values).flat();
const _keyOf = text => _texts.indexOf(text) === _texts.lastIndexOf(text) ? text : `${text}#${currentLevel}.${_total}`;
const _isFound = key => isSonarCollected(key) || (!!_completion && isSonarCollected(_completion.text)); // zone finie = tout trouvé

// Rai vers le ciel, un instant à chaque passage de l'onde : se voit par-dessus la canopée
// (fog: false) sans rester allumé, pour qu'on ne soit jamais bloqué sans rendre la recherche nulle.
function _buildBeam(g, color) {
  const beamMat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.45, BEAM_H, 10, 1, true), beamMat);
  beam.position.y = BEAM_H / 2;
  beam.visible = false;
  g.add(beam);
  return { beam, beamMat, beamT: 0 };
}

function _fadeBeam(node, dt) {
  if (node.beamT <= 0) return;
  node.beamT = Math.max(0, node.beamT - dt);
  const k = node.beamT / BEAM_T;
  node.beamMat.opacity = 0.75 * k * k;
  node.beam.scale.set(0.6 + 0.4 * k, 1, 0.6 + 0.4 * k);
  node.beam.visible = node.beamT > 0;
}

function _buildNode(x, z, y) {
  const g = new THREE.Group();

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xCCFFEE,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.30, 0), coreMat);
  core.position.y = 1.1;
  g.add(core);

  const torusMat = new THREE.MeshBasicMaterial({
    color: 0x44FFCC,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const torus = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.035, 8, 36), torusMat);
  torus.rotation.x = Math.PI / 2;
  torus.position.y = 0.18;
  g.add(torus);

  const glow = _makeGlow(0x44FFCC, 5.5);

  g.position.set(x, y, z);
  scene.add(g);

  return { group: g, core, coreMat, torus, torusMat, glow, ..._buildBeam(g, _color) };
}

// ── TARGET NODE (plus grand, couleur distincte) ───────────────────────────────
function _buildTargetNode(x, z, y) {
  const color = 0xFFD700;
  const g = new THREE.Group();

  const coreMat = new THREE.MeshBasicMaterial({ color: 0xFFFFEE, transparent: true, opacity: 0, depthWrite: false });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), coreMat);
  core.position.y = 1.1;
  g.add(core);

  const torusMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const torus = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.055, 8, 36), torusMat);
  torus.rotation.x = Math.PI / 2;
  torus.position.y = 0.18;
  g.add(torus);

  const glow = _makeGlow(color, 10);

  g.position.set(x, y, z);
  scene.add(g);

  return { group: g, core, coreMat, torus, torusMat, glow, ..._buildBeam(g, color) };
}

// ── RINGS — LineLoop terrain-following ───────────────────────────────────────
function _emitRings(px, pz) {
  for (let i = 0; i < 3; i++) {
    setTimeout(() => {
      const baseOp = 1.0 - i * 0.15;
      const lines  = [];
      const geos   = [];
      const offsets = [0.18, 0.32];
      for (const yOff of offsets) {
        const positions = new Float32Array(RING_N * 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mat  = new THREE.LineBasicMaterial({ color: _color, transparent: true, opacity: baseOp * (yOff === offsets[0] ? 1.0 : 0.55), depthWrite: false });
        const line = new THREE.LineLoop(geo, mat);
        scene.add(line);
        lines.push({ line, geo, mat, yOff });
        geos.push(geo);
      }
      _rings.push({ lines, radius: 0.5, baseOp, px, pz });
    }, i * 115);
  }
}

// ── PINGS ─────────────────────────────────────────────────────────────────────
function _emitPing(x, y, z) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xFFFFBB,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.45, 52), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y + 0.12, z);
  scene.add(mesh);
  _pings.push({ mesh, mat, radius: 0.45 });
}

// ── COMPLÉTION — spawn le 9e node une fois les 8 autres (fixes+collectables) trouvés
function _spawnCompletion() {
  _completionSpawned = true;
  let x = 0, z = 0;
  if (_spots.length) ({ x, z } = _spots.shift());
  else for (let i = 0; i < 40; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r     = 15 + Math.random() * 20;
    x = Math.cos(angle) * r;
    z = Math.sin(angle) * r;
    if (isFreeSpot(x, z, 4)) break;
  }
  const y     = _heightFn ? _heightFn(x, z) : 0;
  const built = _buildTargetNode(x, z, y);
  _nodes.push({
    ...built, x, z, y,
    text: _completion.text, reward: _completion.reward,
    collected: false, pingCooldown: 0,
    revealed: true, revealTimer: 999,
    isTarget: true, isCompletion: true,
    beamT: BEAM_T, // et un premier rai à son apparition
  });
}

function _maybeSpawnCompletion() {
  if (!_completion || _completionSpawned) return;
  if (_collected < _total - 1) return;
  _spawnCompletion();
}

// ── COLLECT ───────────────────────────────────────────────────────────────────
function _collect(node, text, reward, isTarget, silent = false) {
  node.collected = true;

  if (isTarget) {
    _collected++;
    _refreshHud(true);
    if (text) { markSonarCollected(text); if (!silent) triggerMonologue(text); }
    addData(reward * SONAR_GAIN);
  } else {
    markSonarCollected(node.key);
    if (!silent) triggerMonologue(node.text);
    addData(node.reward * SONAR_GAIN);
    _collected++;
    _refreshHud(true);
  }

  if (node.isCompletion) { if (_onComplete) _onComplete(); }
  else                   { _maybeSpawnCompletion(); }

  node.glow.intensity = isTarget ? 5.5 : 3.5;
  let t = 0;
  function tick() {
    t += 0.035;
    node.group.position.y += 0.045;
    node.group.rotation.y += 0.14;
    const s = Math.max(0, 1 - t);
    node.group.scale.setScalar(s);
    node.coreMat.opacity  = Math.max(0, (isTarget ? 0.80 : 0.90) * (1 - t));
    node.torusMat.opacity = Math.max(0, (isTarget ? 0.55 : 0.50) * (1 - t));
    node.glow.intensity   = Math.max(0, (isTarget ? 5.5 : 3.5) * (1 - t));
    _syncLamps();
    if (t < 1) {
      requestAnimationFrame(tick);
    } else {
      scene.remove(node.group);
      node.group.traverse(c => {
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
      });
    }
  }
  requestAnimationFrame(tick);
}

// ── API ───────────────────────────────────────────────────────────────────────
// completion : { text, reward } optionnel — un 9e node qui n'apparaît qu'une fois
// tous les autres (nodes + addSonarTextNodes) trouvés. onComplete : callback
// appelée à sa collecte (ex : débloquer le monde suivant).
export function initSonar({ nodes, heightFn, color = 0x44FFCC, completion = null, onComplete = null, spots = [], pitch = 0, hardcore = 'sonar-hardcore', onHardcore = null }) {
  _onHardcore = onHardcore;
  _pitch     = Array.isArray(pitch) ? pitch : [pitch, pitch, pitch];
  _spots     = [...spots];
  _heightFn  = heightFn;
  _color     = color;
  _collected = 0;
  _total     = 0;
  _completion = completion;

  for (const n of nodes) {
    const key = _keyOf(n.text);
    _total++;
    if (_isFound(key)) { _collected++; continue; }
    const { x, z } = _randomFreePos();
    const y = heightFn(x, z);
    _nodes.push({
      ..._buildNode(x, z, y),
      x, z, y,
      text: n.text, key,
      reward: n.reward ?? 600,
      collected: false,
      pingCooldown: 0,
      revealed: false,
      revealTimer: 0,
      isTarget: false,
    });
  }

  _onComplete        = onComplete;
  _completionSpawned = false;
  if (_completion) {
    _total++;
    if (isSonarCollected(_completion.text)) { _collected++; _completionSpawned = true; }
  }

  _hardcoreBuf = null;
  _loadPingSound(hardcore);
  _injectHud();
}

function _isUiOpen() {
  if (document.getElementById('dialogue')?.classList.contains('visible')) return true;
  if (document.getElementById('terminus-overlay')) return true;
  if (document.getElementById('shop')?.style.display === 'block') return true;
  return false;
}

// Sans clé : répétable à chaque appui, mais espacé pour ne pas empiler la file
// de monologues si le joueur martèle la touche.
const FULL_MSG_GAP = 6000;
let _lastFullMsg = -Infinity;

function _blockedMsg(text) {
  const now = performance.now();
  if (now - _lastFullMsg > FULL_MSG_GAP) { _lastFullMsg = now; triggerMonologue(text); }
}

export function triggerPulse(px, pz) {
  if (!_heightFn || _isUiOpen() || isMonologueShowing()) return;
  if (_total > 0 && _collected >= _total) { _blockedMsg(MONOLOGUES.sonar_zone_done); return; }
  if (getGauge() >= getGaugeMax()) { _blockedMsg(MONOLOGUES.sonar_gauge_full); return; }
  if (_isSpamming()) {
    if (!_hardcoreBuf) return; // morceau hardcore pas encore livré : le spam est simplement ignoré
    _startHardcore();
  }
  if (_hardcoreOn && !_hardcoreSrc) return; // morceau terminé : rien tant que le spam continue
  if (!_hardcoreSrc) _playPing();
  _emitRings(px, pz);
  _refreshHud(true);
}

export function updateSonar(dt, px, pz, py = 0) {
  if (!_heightFn) return;
  // Le spawn n'était déclenché qu'à la collecte du 8e node : un rechargement du niveau
  // à 8/9 (course, voyage, refresh) laissait la complétion introuvable. Vérifié ici
  // plutôt que dans initSonar, où addSonarTextNodes n'a pas encore complété _total.
  _maybeSpawnCompletion();
  if (_hardcoreOn && performance.now() / 1000 - _pressTimes[_pressTimes.length - 1] > HARDCORE_RELEASE) _stopHardcore(true);
  if (isMonologueShowing() === _wasReady) _refreshHud(true);

  // Rings
  for (let i = _rings.length - 1; i >= 0; i--) {
    const r = _rings[i];
    r.radius += RING_SPD * dt;

    const fade = r.baseOp * Math.max(0, 1 - r.radius / MAX_R);
    for (const { line: _l, geo, mat, yOff } of r.lines) {
      const pos = geo.attributes.position.array;
      for (let j = 0; j < RING_N; j++) {
        const a = (j / RING_N) * Math.PI * 2;
        const x = r.px + Math.cos(a) * r.radius;
        const z = r.pz + Math.sin(a) * r.radius;
        pos[j * 3]     = x;
        pos[j * 3 + 1] = _heightFn(x, z) + yOff;
        pos[j * 3 + 2] = z;
      }
      geo.attributes.position.needsUpdate = true;
      mat.opacity = fade * (yOff === r.lines[0].yOff ? 1.0 : 0.55);
    }

    for (const node of _nodes) {
      if (node.collected || node.pingCooldown > 0) continue;
      const dx   = node.x - r.px;
      const dz   = node.z - r.pz;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (Math.abs(dist - r.radius) < 2.2) {
        node.pingCooldown  = 1.8;
        node.beamT         = BEAM_T;
        if (node.isTarget) continue; // toujours visible : l'onde ne lui rend que son rai
        node.revealed      = true;
        node.revealTimer   = 3.0;
        node.glow.intensity = 3.5;
        _emitPing(node.x, node.y, node.z);
      }
    }

    if (r.radius > MAX_R) {
      for (const { line, geo, mat } of r.lines) { scene.remove(line); geo.dispose(); mat.dispose(); }
      _rings.splice(i, 1);
    }
  }

  // Pings
  for (let i = _pings.length - 1; i >= 0; i--) {
    const p = _pings[i];
    p.radius += PING_SPD * dt;
    p.mesh.scale.setScalar(p.radius);
    p.mat.opacity = 0.85 * Math.max(0, 1 - p.radius / PING_MAX);
    if (p.radius > PING_MAX) {
      scene.remove(p.mesh);
      p.mat.dispose();
      p.mesh.geometry.dispose();
      _pings.splice(i, 1);
    }
  }

  // Nodes
  const now = performance.now() * 0.001;
  for (const node of _nodes) {
    if (node.collected) continue;
    node.pingCooldown = Math.max(0, node.pingCooldown - dt);
    _fadeBeam(node, dt);

    if (node.isTarget) {
      // Target toujours visible — animation urgente
      node.coreMat.opacity  = Math.min(0.80, node.coreMat.opacity  + 5 * dt);
      node.torusMat.opacity = Math.min(0.55, node.torusMat.opacity + 5 * dt);
      const pulse = 0.55 + Math.abs(Math.sin(now * 1.2)) * 0.45;
      node.glow.intensity = 4 + pulse * 4;
      node.core.rotation.y  += 1.4 * dt;
      node.core.rotation.x  += 0.7 * dt;
      node.torus.rotation.z += 3.0 * dt;
      node.group.position.y  = node.y + Math.sin(now * 2.2) * 0.18;
      // Collecte en 3D (nécessaire pour le node saut en hauteur)
      const dx = px - node.x, dz = pz - node.z, dy = py - node.y;
      if (dx * dx + dz * dz + dy * dy < COLL_R * COLL_R) {
        _collect(node, node.text, node.reward, true);
      }
      continue;
    }

    if (!node.revealed) {
      node.coreMat.opacity  = Math.max(0, node.coreMat.opacity  - 3.5 * dt);
      node.torusMat.opacity = Math.max(0, node.torusMat.opacity - 3.5 * dt);
      node.glow.intensity   = Math.max(0, node.glow.intensity   - 3.5 * dt);
      continue;
    }

    node.revealTimer -= dt;
    if (node.revealTimer <= 0) {
      node.revealed     = false;
      node.revealTimer  = 0;
      node.pingCooldown = 0;
      continue;
    }

    node.coreMat.opacity  = Math.min(0.90, node.coreMat.opacity  + 5 * dt);
    node.torusMat.opacity = Math.min(0.50, node.torusMat.opacity + 5 * dt);

    if (node.glow.intensity > 1.2) node.glow.intensity -= 5 * dt;
    else node.glow.intensity = Math.min(1.2, node.glow.intensity + 5 * dt);

    const urgency = 1 - node.revealTimer / 3.0;
    node.core.rotation.y  += 0.55 * dt;
    node.core.rotation.x  += 0.28 * dt;
    node.torus.rotation.z += (0.4 + urgency * 2.8) * dt;
    node.group.position.y  = node.y + Math.sin(now * 1.1 + node.x * 0.3) * 0.09;

    const dx = px - node.x, dz = pz - node.z;
    if (dx * dx + dz * dz < COLL_R * COLL_R) {
      _collect(node, node.text, node.reward, false);
    }
  }
  _syncLamps();
}

// addSonarTextNodes — accepte des strings ou des objets { text, reward }
export function addSonarTextNodes(textsOrEntries, defaultReward = 300) {
  if (!_heightFn || !textsOrEntries.length) return;

  textsOrEntries.forEach(entry => {
    const isStr  = typeof entry === 'string';
    const text   = isStr ? entry : entry.text;
    const reward = isStr ? defaultReward : (entry.reward ?? defaultReward);

    const key = _keyOf(text);
    _total++;
    if (_isFound(key)) { _collected++; return; }

    const { x, z } = _randomFreePos();
    const y         = _heightFn(x, z);
    const built = _buildNode(x, z, y);

    _nodes.push({
      ...built, x, z, y, text, key, reward,
      collected: false, pingCooldown: 0, revealed: false, revealTimer: 0,
      isTarget: false,
    });
  });
  _refreshHud(true);
}

// Dev (bouton de main.js) : ramasse tout ce qui reste, complétion comprise — le niveau déclenche
// alors ce qu'il branche sur onComplete (monde suivant, cinématiques…). Sans voix off : neuf
// lignes d'affilée empileraient la file des monologues.
export function hasSonar() { return _heightFn !== null; }
export const getSonarCollected = () => _collected; // fil de la forêt (levels/forest.js)
export const getSonarLeft = () => _total - _collected;
export function devCompleteSonar() {
  if (!_heightFn) return;
  for (const n of [..._nodes]) if (!n.collected && !n.isCompletion) _collect(n, n.text, n.reward, false, true);
  _maybeSpawnCompletion();
  const c = _nodes.find(n => n.isCompletion && !n.collected);
  if (c) _collect(c, c.text, c.reward, true, true);
}

export function getSonarRings() {
  return _rings.map(r => ({ radius: r.radius, px: r.px, pz: r.pz }));
}

export function disposeSonar() {
  _stopHardcore(false); // le levelManager gère déjà le fondu de la musique au changement de niveau
  _onHardcore = null;
  for (const r of _rings) {
    for (const { line, geo, mat } of r.lines) { scene.remove(line); geo.dispose(); mat.dispose(); }
  }
  for (const p of _pings) {
    scene.remove(p.mesh);
    p.mat.dispose();
    p.mesh.geometry.dispose();
  }
  for (const node of _nodes) {
    if (!node.collected) {
      scene.remove(node.group);
      node.group.traverse(c => {
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
      });
    }
  }
  for (const lamp of _lamps) scene.remove(lamp);
  _lamps.length = 0;
  _rings.length = 0;
  _pings.length = 0;
  _nodes.length = 0;
  _heightFn  = null;
  _collected = 0;
  _total     = 0;
  _completion        = null;
  _onComplete        = null;
  _completionSpawned = false;
  _spots             = [];
  _removeHud();
}
