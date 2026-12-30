// ── SFX UI ────────────────────────────────────────────────────────────────────
// Effets sonores courts (hover, clic). Décodés une fois via AudioContext puis
// rejoués en buffer — même pattern que monologue.js / minigames/sonar.js.
let _ctx = null;
const _buffers = {};

// Limiteur en sortie de tous les sons : une salve pleine empile 8 notes, plus les tirs et
// les impacts ; sans lui, la somme dépassait 1 et saturait (retour du 17/10 : distorsion).
let _limiter = null;
function _out() {
  if (!_limiter) {
    _limiter = _ctx.createDynamicsCompressor();
    _limiter.threshold.value = -6; _limiter.knee.value = 4; _limiter.ratio.value = 12;
    _limiter.attack.value = 0.003; _limiter.release.value = 0.15;
    _limiter.connect(_ctx.destination);
  }
  return _limiter;
}

// Son nommé de cinématique : public/audio/sfx/<name>.mp3 s'il existe (l'utilisateur
// les dépose au fur et à mesure), sinon le placeholder synthétisé `fallback`.
const _missing = new Set();
export async function playSfxOr(name, fallback, volume = 1) {
  if (_missing.has(name)) { fallback?.(); return; }
  try {
    const buf = await loadBuffer(name);
    if (_ctx.state === 'suspended') _ctx.resume();
    const src = _ctx.createBufferSource(), gain = _ctx.createGain();
    gain.gain.value = volume;
    src.buffer = buf;
    src.connect(gain).connect(_out());
    src.start();
  } catch (_) {
    _missing.add(name); // Vite renvoie index.html pour un fichier absent : le décodage échoue
    fallback?.();
  }
}

// Un son absent est retenu dans _missing : sans ça, chaque déclenchement (ou chaque
// frame pour une boucle) relançait un fetch + un décodage voué à l'échec.
const _pending = {};
function loadBuffer(name) {
  if (_buffers[name]) return Promise.resolve(_buffers[name]);
  if (_missing.has(name)) return Promise.reject(new Error(`sfx absent : ${name}`));
  return _pending[name] ??= (async () => {
    try {
      if (!_ctx) _ctx = new (window.AudioContext || window.webkitAudioContext)();
      const res  = await fetch(`/audio/sfx/${name}.mp3`);
      if (!res.ok) throw new Error(`sfx absent : ${name}`);
      const buf  = await _ctx.decodeAudioData(await res.arrayBuffer());
      _buffers[name] = buf;
      return buf;
    } catch (e) {
      _missing.add(name);
      throw e;
    } finally {
      delete _pending[name];
    }
  })();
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
    // Un contexte créé avant tout geste utilisateur reste suspendu indéfiniment.
    if (_ctx.state === 'suspended') _ctx.resume();
    const src  = _ctx.createBufferSource();
    const gain = _ctx.createGain();
    gain.gain.value = volume;
    src.buffer = buf;
    src.connect(gain).connect(_out());
    src.start();
  } catch (_) {
    // fichier sfx manquant — silencieux
  }
}

// Contexte partagé pour les sons synthétisés en continu (grésillement de la radio de l'île).
export function getSfxContext() {
  if (!_ctx) _ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (_ctx.state === 'suspended') _ctx.resume();
  return _ctx;
}

// Son synthétisé, sans fichier : notes des impacts et tir du circuit Espace.
// to : fréquence d'arrivée (glissando exponentiel) ; cutoff : passe-bas, pour
// adoucir une dent de scie.
// Gain global des sons synthétisés : le mode de tir de l'île les monte (retour du 17/10 :
// trop discrets), et le remet à 1 en sortant.
let _toneGain = 1;
export function setToneGain(k) { _toneGain = k; }

// pan : place dans la stéréo (-1 gauche, 1 droite), comme playPluck.
export function playTone(freq, { dur = 0.14, vol = 0.18, type = 'triangle', to = 0, cutoff = 0, pan = 0 } = {}) {
  if (!_ctx) _ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (_ctx.state === 'suspended') _ctx.resume();
  const t    = _ctx.currentTime;
  const osc  = _ctx.createOscillator();
  const gain = _ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  gain.gain.setValueAtTime(vol * _toneGain, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let out = osc;
  if (cutoff) {
    const f = _ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = cutoff;
    out = osc.connect(f);
  }
  out = out.connect(gain);
  if (pan && _ctx.createStereoPanner) { const p = _ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); out = out.connect(p); }
  out.connect(_out());
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

// Note pincée des impacts façon planche « Circuit Horizons » (18/11) : une triangle et une carrée discrète à l'octave
// (un peu désaccordée), dans un filtre qui se ferme très vite ; attaque sèche, decay court. Entendue des centaines de
// fois par morceau (retour du 21/11, « usant ») : carrée à mi-volume, filtre plus bas, et chaque note varie un peu en
// volume et en brillance pour ne pas sonner en mitraillette ; pan : place dans la stéréo (-1 gauche, 1 droite).
export function playPluck(freq, vol = 0.155, pan = 0) {
  if (!_ctx) _ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (_ctx.state === 'suspended') _ctx.resume();
  const t = _ctx.currentTime, h = 0.85 + Math.random() * 0.3;
  const o = _ctx.createOscillator(), o2 = _ctx.createOscillator(), g2 = _ctx.createGain(), fl = _ctx.createBiquadFilter(), g = _ctx.createGain();
  o.type = 'triangle'; o2.type = 'square'; o.frequency.value = freq; o2.frequency.value = freq * 2.003; g2.gain.value = 0.45;
  fl.type = 'lowpass'; fl.frequency.setValueAtTime(4200 * h, t); fl.frequency.exponentialRampToValueAtTime(500, t + 0.05);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * h * _toneGain, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
  o.connect(fl); o2.connect(g2).connect(fl); fl.connect(g);
  if (pan && _ctx.createStereoPanner) { const p = _ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(_out()); }
  else g.connect(_out());
  o.start(t); o2.start(t); o.stop(t + 0.1); o2.stop(t + 0.1);
}

// Blip du verrou (son « horizons ») : sinus + triangle qui tombe d'une quinte sur sa note, très court ; delay (s)
// le pose sur la grille du morceau.
export function playBlip(freq, delay = 0, vol = 0.1) {
  if (!_ctx) _ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (_ctx.state === 'suspended') _ctx.resume();
  const t = _ctx.currentTime + delay;
  const o = _ctx.createOscillator(), o2 = _ctx.createOscillator(), g = _ctx.createGain();
  o.type = 'sine'; o2.type = 'triangle';
  o.frequency.setValueAtTime(freq * 1.5, t); o.frequency.exponentialRampToValueAtTime(freq, t + 0.018);
  o2.frequency.setValueAtTime(freq * 3, t); o2.frequency.exponentialRampToValueAtTime(freq * 2, t + 0.018);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * _toneGain, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  const g2 = _ctx.createGain(); g2.gain.value = 0.35;
  o.connect(g); o2.connect(g2).connect(g); g.connect(_out());
  o.start(t); o2.start(t); o.stop(t + 0.1); o2.stop(t + 0.1);
}

// Mélodie du son « horizons » : un motif de degrés de la pentatonique mineure, tiré à chaque verrouillage (jamais
// deux fois de suite le même), départ décalé de ±2 degrés, parfois à l'envers. Les verrous la jouent, les impacts la rejouent.
const PENTA  = [0, 3, 5, 7, 10];
const MOTIFS = [
  [0, 1, 2, 3, 4, 5, 6, 7],   // montée
  [0, 2, 1, 3, 2, 4, 3, 5],   // tierces
  [0, 4, 1, 5, 2, 6, 3, 7],   // sauts
  [0, 1, 2, 1, 3, 2, 4, 3],   // vague
  [2, 1, 3, 0, 4, 1, 5, 2],   // autour
  [0, 0, 2, 1, 4, 3, 5, 7],   // appel
  [4, 2, 3, 1, 2, 0, 1, 5],   // retombée
];
let _lastMotif = -1;
export function pickMelody() {
  let i; do i = Math.floor(Math.random() * MOTIFS.length); while (i === _lastMotif);
  _lastMotif = i;
  const m = Math.random() < 0.35 ? [...MOTIFS[i]].reverse() : MOTIFS[i];
  return { m, s: Math.floor(Math.random() * 5) - 2 };
}
// Au-delà de 8 notes (super attaque), le motif reprend une octave plus haut.
export function melodyFreq(root, mel, k) {
  const d = mel.s + mel.m[k % 8] + 5 * Math.floor(k / 8);
  return root * Math.pow(2, (PENTA[((d % 5) + 5) % 5] + 12 * Math.floor(d / 5)) / 12);
}

// Son du tir des circuits et du mode de tir : 'horizons' (note pincée en pentatonique mineure sur la tonique, impacts et verrous
// sur les doubles croches, blip de verrou, une mélodie tirée par verrouillage, rien au relâché) ou 'classic' (l'ancien, par défaut). Choisi dans le menu pause du rail, gardé d'une partie à l'autre.
let _shotSound = 'classic';
try { _shotSound = localStorage.getItem('shotSound') === 'horizons' ? 'horizons' : 'classic'; } catch {}
export const getShotSound = () => _shotSound;
export function setShotSound(v) { _shotSound = v; try { localStorage.setItem('shotSound', v); } catch {} }

// Bruit filtré, sans fichier : souffle de sable, sifflement, impact sourd. freq : centre du
// filtre (passe-bande par défaut) ; to : où il glisse pendant dur ; q : sa résonance.
let _noiseBuf = null;
export function playNoise(freq, { dur = 0.2, vol = 0.15, to = 0, q = 1, type = 'bandpass', delay = 0 } = {}) {
  if (!_ctx) _ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (_ctx.state === 'suspended') _ctx.resume();
  if (!_noiseBuf) {
    _noiseBuf = _ctx.createBuffer(1, _ctx.sampleRate, _ctx.sampleRate);
    const d = _noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = _ctx.currentTime + delay;
  const src = _ctx.createBufferSource(), f = _ctx.createBiquadFilter(), gain = _ctx.createGain();
  src.buffer = _noiseBuf; src.loop = true;
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol * _toneGain, t + Math.min(0.01, dur / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(gain).connect(_out());
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

// Droïde qui grommelle (le serveur du restaurant) : une dent de scie grave, hachée à 34 Hz, passée dans deux filtres qui
// bougent comme une bouche. syl : [début, durée, hauteur, ouverture 0-1].
export function playGrumble() {
  const c = getSfxContext(), t0 = c.currentTime + 0.01, osc = c.createOscillator(), sub = c.createOscillator(), chop = c.createOscillator();
  const depth = c.createGain(), ring = c.createGain(), env = c.createGain(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), g2 = c.createGain();
  osc.type = 'sawtooth'; sub.type = 'square'; chop.type = 'square'; chop.frequency.value = 34;
  depth.gain.value = 0.32; ring.gain.value = 0.62; env.gain.value = 0;
  f1.type = f2.type = 'bandpass'; f1.Q.value = 4; f2.Q.value = 7; g2.gain.value = 0.7;
  chop.connect(depth).connect(ring.gain);
  osc.connect(ring); sub.connect(ring);
  ring.connect(f1).connect(env); ring.connect(f2).connect(g2).connect(env);
  env.connect(_out());
  const up = 0.92 + Math.random() * 0.18;
  for (const [at, dur, hz, open] of [[0, 0.16, 150, 0.9], [0.19, 0.1, 118, 0.3], [0.31, 0.13, 132, 0.7], [0.47, 0.09, 104, 0.2], [0.58, 0.12, 122, 0.6], [0.73, 0.4, 96, 0.45]]) {
    const t = t0 + at, end = t + dur, h = hz * up;
    for (const [o, k] of [[osc, 1], [sub, 0.5]]) { o.frequency.setValueAtTime(h * k * 1.12, t); o.frequency.exponentialRampToValueAtTime(h * k * 0.84, end); }
    f1.frequency.setValueAtTime(260 + 180 * open, t); f1.frequency.linearRampToValueAtTime(300 + 620 * open, t + dur * 0.4); f1.frequency.linearRampToValueAtTime(260, end);
    f2.frequency.setValueAtTime(900, t); f2.frequency.linearRampToValueAtTime(1000 + 1300 * open, t + dur * 0.5); f2.frequency.linearRampToValueAtTime(820, end);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.9, t + 0.015); env.gain.setValueAtTime(0.9, end - 0.05); env.gain.linearRampToValueAtTime(0, end);
  }
  for (const o of [osc, sub, chop]) { o.start(t0); o.stop(t0 + 1.2); }
}

export function playHoverClick()    { playSfx('hooverclic', 0.144); }
export function playValidateClick() { playSfx('valiclic',   0.18); }
export function playConfirmClick()  { playSfx('ok90',       0.18); }

// Pioche une variante au hasard parmi <base><sep>1.mp3 .. <base><sep>N.mp3 —
// pour les sons rejoués très souvent (ramassage de spores…), où la même prise
// en boucle s'entend vite. sep par défaut '-' (ex. run-spore-1..4) ; certains
// jeux de fichiers n'ont pas de séparateur (ex. spore1..spore5) — passer ''.
// throttle/duck (cf _throttled) restent par nom exact de variante, donc deux
// tirages différents ne s'écrasent jamais l'un l'autre.
export function playSfxVariant(base, count, volume = 1, sep = '-') {
  const n = 1 + Math.floor(Math.random() * count);
  playSfx(`${base}${sep}${n}`, volume);
}

// ── SONS POSITIONNÉS ─────────────────────────────────────────────────────────
// Volume qui décroît avec la distance à l'auditeur (le joueur) — pour les sons
// qui ont une source dans le monde (un tir, une mort, une porte qui s'ouvre).
// Les sons d'état/UI (victoire, refus, entrée en mode…) restent sur playSfx :
// ils concernent le joueur lui-même, pas un point du décor, donc toujours à
// plein volume quoi qu'il arrive — c'est un choix, pas un oubli.
//
// ⚠ Le plateau de la Veillée tient dans un rayon d'environ 22 unités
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

// AudioBufferSourceNode.loop = true recolle la fin au début sans transition —
// un raccord qui n'a pas été exporté pile en phase s'entend (clic/à-coup),
// perceptible sur run-engine. On ne peut pas vraiment faire chevaucher deux
// lectures d'un SEUL playhead en boucle (contrairement à startAmbientLoop plus
// bas, qui a deux sources et peut se le permettre) ; à la place on reconstruit
// la tête du buffer en la mélangeant avec sa fin (crossfade à énergie
// constante, sin/cos) — le raccord "voit" alors du signal qui lui ressemble
// déjà des deux côtés au lieu d'un bord franc. Calculé une fois par son,
// caché séparément du buffer brut (playSfx un coup ne doit pas hériter d'une
// tête modifiée).
const _loopBuffers = {};
const LOOP_XFADE_SEC = 0.03; // léger — assez pour tuer le clic, pas pour s'entendre comme un fondu

function _crossfadeLoopHead(buf, fadeSec = LOOP_XFADE_SEC) {
  const fadeN = Math.min(buf.length >> 1, Math.round(fadeSec * buf.sampleRate));
  if (fadeN <= 0) return buf;
  const out = _ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const src = buf.getChannelData(ch);
    const dst = out.getChannelData(ch);
    dst.set(src);
    for (let i = 0; i < fadeN; i++) {
      const t     = i / fadeN;
      const wHead = Math.sin(t * Math.PI / 2);
      const wTail = Math.cos(t * Math.PI / 2);
      dst[i] = src[i] * wHead + src[src.length - fadeN + i] * wTail;
    }
  }
  return out;
}

async function _loadLoopBuffer(name) {
  if (_loopBuffers[name]) return _loopBuffers[name];
  const buf = await loadBuffer(name);
  const out = _crossfadeLoopHead(buf);
  _loopBuffers[name] = out;
  return out;
}

// ⚠ startSfxLoop(Instance) est appelée à CHAQUE FRAME tant que la condition
// tient (pas seulement sur le front montant) : son idempotence tient
// entièrement à la réservation ci-dessous. Sans elle, les dizaines d'appels
// qui s'exécutent avant que le premier `await loadBuffer` ne se résolve
// passeraient tous le test `if (_loops[key])` (encore vide) et lanceraient
// autant de fetches et de sources en parallèle — repéré en testant : ~90
// requêtes pour un seul son.
//
// key vs fileName séparés : plusieurs boucles simultanées du MÊME fichier
// (ex. moteur du joueur + moteur de chaque adversaire du runner) ont besoin
// d'instances/gains indépendants mais partagent le buffer décodé+crossfadé
// (caché par fileName dans _loadLoopBuffer, décodé une seule fois).
export async function startSfxLoopInstance(key, fileName, volume = 1) {
  if (_loops[key]) return; // déjà en cours, ou déjà réservée par un appel précédent
  const handle = { src: null, gain: null, cancelled: false };
  _loops[key] = handle; // réservation synchrone, avant tout await
  try {
    const buf = await _loadLoopBuffer(fileName);
    if (handle.cancelled) return; // stopSfxLoop est arrivée pendant le chargement
    const src  = _ctx.createBufferSource();
    const gain = _ctx.createGain();
    gain.gain.value = volume;
    src.buffer = buf;
    src.loop   = true;
    src.connect(gain).connect(_out());
    src.start();
    handle.src = src; handle.gain = gain;
  } catch (_) {
    delete _loops[key]; // fichier manquant — libère la réservation, silencieux
  }
}

export function startSfxLoop(name, volume = 1) { return startSfxLoopInstance(name, name, volume); }

export function stopSfxLoop(name) {
  const handle = _loops[name];
  if (!handle) return;
  handle.cancelled = true;
  if (handle.src) { try { handle.src.stop(); } catch (_) { /* déjà arrêtée */ } }
  delete _loops[name];
}

// Pitch-shift d'une boucle déjà lancée (ex. moteur du runner, calé sur la
// vitesse) — playbackRate change aussi la vitesse de lecture, mais pour une
// boucle courte pitchée en continu ce n'est pas perceptible en soi, seul le
// pitch se remarque. No-op tant que le buffer n'a pas fini de charger (source
// pas encore créée) — appelable sans risque à chaque frame dès le
// startSfxLoop, pas besoin d'attendre.
export function setSfxLoopRate(name, rate) {
  const handle = _loops[name];
  if (handle?.src) handle.src.playbackRate.value = rate;
}

// Volume d'une boucle déjà lancée — pour un son positionné (moteur d'un
// adversaire) dont le volume suit la distance au joueur frame par frame.
// Même no-op tant que le gain n'existe pas encore que setSfxLoopRate.
export function setSfxLoopVolume(name, volume) {
  const handle = _loops[name];
  if (handle?.gain) handle.gain.gain.value = volume;
}

// ── BOUCLES AMBIANTES CROSSFADÉES ────────────────────────────────────────────
// Un MP3 boucle rarement sans accroc via `AudioBufferSourceNode.loop = true` :
// délai d'encodeur / frame de padding en bord de fichier → clic ou "buzz"
// audible à chaque retour au début, même si le sample a été exporté pour
// boucler. Ici, deux lectures du même buffer se chevauchent et se fondent
// l'une dans l'autre à chaque tour — le raccord n'est jamais entendu brut.
const _ambientLoops = {};
const XFADE = 0.35; // secondes de recouvrement entre deux tours

export async function startAmbientLoop(name, volume = 1) {
  if (_ambientLoops[name]) return; // même garde-fou qu'startSfxLoop (cf commentaire ci-dessus)
  const handle = { cancelled: false, timer: null, gain: null };
  _ambientLoops[name] = handle;
  try {
    const buf = await loadBuffer(name);
    if (handle.cancelled) return;
    const gain = _ctx.createGain();
    gain.gain.value = handle.vol ?? volume;
    gain.connect(_out());
    handle.gain = gain;

    const dur   = buf.duration;
    const xfade = Math.min(XFADE, dur / 4);

    const scheduleAt = (when) => {
      if (handle.cancelled) return;
      const src = _ctx.createBufferSource();
      const g   = _ctx.createGain();
      src.buffer = buf;
      src.connect(g).connect(gain);
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(1, when + xfade);
      g.gain.setValueAtTime(1, when + dur - xfade);
      g.gain.linearRampToValueAtTime(0, when + dur);
      src.start(when);
      src.stop(when + dur + 0.05);
      // Programmé (Web Audio, horloge exacte) bien avant l'échéance : le
      // setTimeout ne fait que réveiller le JS, sa précision importe peu.
      const leadMs = Math.max(0, (when - _ctx.currentTime) + dur - xfade - 0.5) * 1000;
      handle.timer = setTimeout(() => scheduleAt(when + dur - xfade), leadMs);
    };
    scheduleAt(_ctx.currentTime + 0.05);
  } catch (_) {
    delete _ambientLoops[name]; // fichier manquant — silencieux
  }
}

// Volume d'une boucle en cours, lissé (pas de clic). Avant que le fichier soit chargé : retenu pour le départ.
export function setAmbientLoopVolume(name, volume) {
  const handle = _ambientLoops[name];
  if (!handle) return;
  handle.vol = volume;
  handle.gain?.gain.setTargetAtTime(volume, _ctx.currentTime, 0.05);
}

// fade (s) : la boucle s'éteint en fondu au lieu d'être coupée net. Elle quitte la liste tout de
// suite : une relance pendant le fondu repart sur une nouvelle lecture.
export function stopAmbientLoop(name, fade = 0) {
  const handle = _ambientLoops[name];
  if (!handle) return;
  handle.cancelled = true;
  if (handle.timer) clearTimeout(handle.timer);
  const cut = () => { try { handle.gain.disconnect(); } catch (_) { /* déjà déconnecté */ } };
  if (handle.gain && fade > 0) {
    const g = handle.gain.gain, now = _ctx.currentTime;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + fade);
    setTimeout(cut, fade * 1000 + 50);
  } else if (handle.gain) cut();
  delete _ambientLoops[name];
}
