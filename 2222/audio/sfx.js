// ── SFX UI ────────────────────────────────────────────────────────────────────
// Effets sonores courts (hover, clic). Décodés une fois via AudioContext puis
// rejoués en buffer — même pattern que monologue.js / minigames/sonar.js.
let _ctx = null;
const _buffers = {};

async function loadBuffer(name) {
  if (_buffers[name]) return _buffers[name];
  if (!_ctx) _ctx = new (window.AudioContext || window.webkitAudioContext)();
  const res  = await fetch(`/audio/sfx/${name}.mp3`);
  const data = await res.arrayBuffer();
  const buf  = await _ctx.decodeAudioData(data);
  _buffers[name] = buf;
  return buf;
}

// ── LIMITEUR DE RAFALES ──────────────────────────────────────────────────────
// Plusieurs événements identiques la même frame (dégâts de zone qui tuent trois
// ennemis, une vague qui lâche cinq apparitions en une seconde) rejouaient
// autant de fois le même son : un mur de bruit plutôt que des événements
// distincts. Deux mécanismes, tous deux évalués ici pour ne s'appliquer qu'une
// fois, quel que soit le point d'appel :
//  1. throttle par nom — au plus un déclenchement toutes les THROTTLE_MS.
//  2. fenêtre de silence après un son « important » (vague-appel, victoire…),
//     pour que la fanfare ne soit pas aussitôt noyée par ce qu'elle déclenche —
//     demandé explicitement : ~1 s entre le début de vague et le premier spawn.
const THROTTLE_MS = 110;
const DUCK_MS     = 900;
const _lastPlayed = {};
let _quietUntil   = 0;

const IMPORTANT = new Set([
  'obs-entree', 'obs-vague-appel', 'obs-victoire', 'obs-defaite',
  'obs-base-touchee', 'obs-refus', 'obs-upgrade-ok', 'obs-upgrade-max',
  'obs-tour-achat', 'obs-tour-pose', 'obs-sonar-emission',
]);

function _throttled(name) {
  const now = performance.now();
  if (IMPORTANT.has(name)) { _quietUntil = now + DUCK_MS; return false; } // jamais throttlés eux-mêmes
  if (now < _quietUntil) return true;
  if (_lastPlayed[name] && now - _lastPlayed[name] < THROTTLE_MS) return true;
  _lastPlayed[name] = now;
  return false;
}

export async function playSfx(name, volume = 1) {
  if (_throttled(name)) return;
  try {
    const buf = await loadBuffer(name);
    const src  = _ctx.createBufferSource();
    const gain = _ctx.createGain();
    gain.gain.value = volume;
    src.buffer = buf;
    src.connect(gain).connect(_ctx.destination);
    src.start();
  } catch (_) {
    // fichier sfx manquant — silencieux
  }
}

export function playHoverClick()    { playSfx('hooverclic', 0.144); }
export function playValidateClick() { playSfx('valiclic',   0.18); }
export function playConfirmClick()  { playSfx('ok90',       0.18); }

// ── SONS POSITIONNÉS ─────────────────────────────────────────────────────────
// Volume qui décroît avec la distance à l'auditeur (le joueur) — pour les sons
// qui ont une source dans le monde (un tir, une mort, une porte qui s'ouvre).
// Les sons d'état/UI (victoire, refus, entrée en mode…) restent sur playSfx :
// ils concernent le joueur lui-même, pas un point du décor, donc toujours à
// plein volume quoi qu'il arrive — c'est un choix, pas un oubli.
//
// ⚠ Le plateau de l'Observatoire tient dans un rayon d'environ 22 unités
// (dernier anneau à 21,75, cf routes.js/RING_RADII). Deux réglages testés et
// rejetés avant celui-ci : un rayon lointain à 40 (quasi plat sur tout le
// plateau, aucune différence perçue) puis une courbe au carré jusqu'à 24
// (trop dure — silence total dès qu'on s'écarte un peu, plus aucun repère audio
// de loin). Courbe linéaire, plus large, et un plancher : jamais totalement
// coupé, juste très en retrait — on entend encore qu'il se passe quelque chose.
const NEAR_RADIUS = 4;    // en dessous : plein volume
const FAR_RADIUS  = 28;   // au-delà : le plancher, pas le silence
const MIN_VOLUME  = 0.15; // jamais moins que ça, même très loin
let _listenerX = 0, _listenerZ = 0;

export function setListenerPosition(x, z) { _listenerX = x; _listenerZ = z; }

function _falloff(x, z) {
  const dx = x - _listenerX, dz = z - _listenerZ;
  const dist = Math.sqrt(dx * dx + dz * dz);
  if (dist <= NEAR_RADIUS) return 1;
  if (dist >= FAR_RADIUS) return MIN_VOLUME;
  const lin = 1 - (dist - NEAR_RADIUS) / (FAR_RADIUS - NEAR_RADIUS);
  return MIN_VOLUME + (1 - MIN_VOLUME) * lin; // linéaire, jamais sous le plancher
}

export function playSfxAt(name, x, z, volume = 1) {
  // _falloff ne retombe plus jamais à 0 depuis le plancher MIN_VOLUME — il n'y
  // a donc plus de cas « inaudible » à court-circuiter ici.
  playSfx(name, volume * _falloff(x, z));
}

// Version décalée : sert à espacer dans le temps deux sons qui accompagnent le
// MÊME instant de jeu (la mort d'un ennemi et le loot qui tombe au même endroit
// à la même frame) — sans ça les deux partent ensemble et se brouillent en un
// seul bruit informe plutôt que de se lire comme deux événements distincts.
export function playSfxAtDelayed(name, x, z, delayMs, volume = 1) {
  setTimeout(() => playSfxAt(name, x, z, volume), delayMs);
}

// ── BOUCLES ───────────────────────────────────────────────────────────────────
// Ambiances qui durent tant qu'une condition tient (bourdon de l'Amplificateur,
// futur bouclier du Porteur) : une seule instance par nom, démarrée/arrêtée sur
// les fronts montant/descendant de cette condition — jamais rejouée en boucle
// interne pendant qu'elle tourne déjà.
const _loops = {};

// ⚠ startSfxLoop est appelée à CHAQUE FRAME tant que la condition tient (pas
// seulement sur le front montant) : son idempotence tient entièrement à la
// réservation ci-dessous. Sans elle, les dizaines d'appels qui s'exécutent
// avant que le premier `await loadBuffer` ne se résolve passeraient tous le
// test `if (_loops[name])` (encore vide) et lanceraient autant de fetches et
// de sources en parallèle — repéré en testant : ~90 requêtes pour un seul son.
export async function startSfxLoop(name, volume = 1) {
  if (_loops[name]) return; // déjà en cours, ou déjà réservée par un appel précédent
  const handle = { src: null, cancelled: false };
  _loops[name] = handle; // réservation synchrone, avant tout await
  try {
    const buf = await loadBuffer(name);
    if (handle.cancelled) return; // stopSfxLoop est arrivée pendant le chargement
    const src  = _ctx.createBufferSource();
    const gain = _ctx.createGain();
    gain.gain.value = volume;
    src.buffer = buf;
    src.loop   = true;
    src.connect(gain).connect(_ctx.destination);
    src.start();
    handle.src = src;
  } catch (_) {
    delete _loops[name]; // fichier manquant — libère la réservation, silencieux
  }
}

export function stopSfxLoop(name) {
  const handle = _loops[name];
  if (!handle) return;
  handle.cancelled = true;
  if (handle.src) { try { handle.src.stop(); } catch (_) { /* déjà arrêtée */ } }
  delete _loops[name];
}
