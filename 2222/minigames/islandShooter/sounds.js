// Sons synthétisés des missions, comme le reste du mode ; plus bas, les bêtes de L'ère glaciaire.
// Sons de bois des totems (mission Les totems) :
// tambour quand ils sortent du sable, souffle de sable quand ils s'y enfoncent, « toc »
// de bois au tir, sifflet pour les têtes volantes, craquement quand un marcheur se
// sépare, impact sourd sous les ondes du totem géant. d : distance au joueur (atténuation).
import { playTone, playNoise } from '../../audio/sfx.js';

const near = d => Math.max(0.3, Math.min(1, 1 - (d - 8) / 60));

// Tom de bois : une note grave qui tombe, attaque claquée.
function _tom(f, v, delay = 0) {
  setTimeout(() => {
    playTone(f, { dur: 0.32, vol: 0.3 * v, type: 'sine', to: f * 0.55 });
    playTone(f * 4.2, { dur: 0.05, vol: 0.08 * v, type: 'triangle', to: f * 3 });
  }, delay * 1000);
}

export function sfxEmerge(d) {
  const v = near(d);
  _tom(130, v); _tom(98, v, 0.14);
  playNoise(500, { dur: 0.45, vol: 0.12 * v, to: 1400, q: 0.7 });
}

export function sfxSink(d) {
  playNoise(1500, { dur: 0.5, vol: 0.1 * near(d), to: 300, q: 0.8 });
}

export function sfxWoodShot(d) {
  const v = near(d);
  playTone(900, { dur: 0.05, vol: 0.12 * v, type: 'triangle', to: 650 });
  playTone(240, { dur: 0.12, vol: 0.14 * v, type: 'sine', to: 140 });
}

// Sifflet de bois : une flûte qui monte, un peu de souffle dedans.
export function sfxWhistle(d) {
  const v = near(d);
  playTone(1100, { dur: 0.28, vol: 0.06 * v, type: 'sine', to: 1650 });
  playNoise(2400, { dur: 0.25, vol: 0.04 * v, q: 4 });
}

export function sfxSplit(d) {
  const v = near(d);
  playNoise(3000, { dur: 0.09, vol: 0.18 * v, type: 'highpass' });
  playTone(320, { dur: 0.12, vol: 0.14 * v, type: 'square', to: 90, cutoff: 1200 });
  setTimeout(() => sfxWhistle(d), 120);
}

// Le totem géant frappe le sol : un coup très grave et un grondement.
export function sfxQuake(d) {
  const v = near(d);
  playTone(52, { dur: 0.9, vol: 0.5 * v, type: 'sine', to: 28 });
  playNoise(140, { dur: 0.7, vol: 0.3 * v, type: 'lowpass', q: 0.5 });
}

// Le totem géant sort du sable : trois coups de tambour qui descendent.
export function sfxBossEmerge(d) {
  const v = near(d);
  _tom(110, v * 1.4); _tom(88, v * 1.4, 0.2); _tom(66, v * 1.6, 0.4);
  playNoise(400, { dur: 1.0, vol: 0.16 * v, to: 1200, q: 0.6 });
}

// Obus de la pluie : un sifflement qui descend pendant sa chute.
export function sfxShellFall() {
  playTone(1900, { dur: 1.1, vol: 0.04, type: 'sine', to: 500 });
}

// ── ÈRE GLACIAIRE (mission 4) ────────────────────────────────────────────────
const _later = (s, fn) => setTimeout(fn, s * 1000);

// Une meute arrive : deux hurlements qui se répondent.
export function sfxHowl(d) {
  const v = near(d);
  playTone(380, { dur: 1.3, vol: 0.07 * v, type: 'sine', to: 640 });
  _later(0.45, () => playTone(520, { dur: 1.1, vol: 0.05 * v, type: 'triangle', to: 380 }));
}

// Grondement du smilodon avant de bondir, de plus en plus fort de près : le seul indice dans le dos.
export function sfxGrowl(d) {
  const v = Math.max(0.5, near(d));
  playTone(70, { dur: 0.7, vol: 0.22 * v, type: 'sawtooth', to: 95, cutoff: 380 });
  playNoise(260, { dur: 0.6, vol: 0.12 * v, q: 2 });
}

// Bond (loup, smilodon) : un souffle bref.
export function sfxPounce(d) {
  playNoise(900, { dur: 0.25, vol: 0.1 * near(d), to: 300, q: 1 });
}

// Rhinocéros qui gratte le sol puis s'ébroue.
export function sfxSnort(d) {
  const v = near(d);
  playNoise(700, { dur: 0.35, vol: 0.14 * v, to: 250, q: 0.8 });
  _later(0.4, () => playNoise(600, { dur: 0.3, vol: 0.12 * v, to: 200, q: 0.8 }));
}

// Choc contre un rocher : un coup sourd, puis des étoiles (petites notes qui tournent).
export function sfxCrash(d) {
  const v = near(d);
  playTone(60, { dur: 0.6, vol: 0.4 * v, type: 'sine', to: 30 });
  playNoise(300, { dur: 0.4, vol: 0.2 * v, type: 'lowpass', q: 0.6 });
  [0, 4, 7, 4].forEach((k, i) => _later(0.25 + i * 0.12, () => playTone(1320 * Math.pow(2, k / 12), { dur: 0.12, vol: 0.05 * v, type: 'triangle' })));
}

// L'ours se cabre : un rugissement grave.
export function sfxRoar(d) {
  const v = near(d);
  playTone(110, { dur: 0.8, vol: 0.2 * v, type: 'sawtooth', to: 70, cutoff: 600 });
  playNoise(400, { dur: 0.7, vol: 0.12 * v, to: 200, q: 1.2 });
}

// Barrissement du mamouth : trois dents de scie en accord qui montent, filtrées comme une trompe.
export function sfxTrumpet(d) {
  const v = Math.max(0.6, near(d));
  for (const [f, k] of [[330, 1], [415, 0.7], [494, 0.5]]) playTone(f, { dur: 1.3, vol: 0.12 * v * k, type: 'sawtooth', to: f * 1.5, cutoff: 1800 });
  playNoise(1200, { dur: 1.2, vol: 0.06 * v, to: 2400, q: 3 });
}

// Pas du mamouth.
export function sfxStomp(d) {
  const v = near(d);
  playTone(45, { dur: 0.35, vol: 0.3 * v, type: 'sine', to: 30 });
}

// Glace qui se fend (craquements secs qui se suivent), puis qui cède (eau).
export function sfxIceCrack(d) {
  const v = Math.max(0.4, near(d));
  for (let i = 0; i < 5; i++) playNoise(3500 + Math.random() * 2500, { dur: 0.04, vol: 0.16 * v, q: 4, delay: i * 0.09 + Math.random() * 0.05, type: 'highpass' });
  playTone(1900, { dur: 0.5, vol: 0.04 * v, type: 'sine', to: 600 });
}
export function sfxIceBreak(d) {
  const v = Math.max(0.4, near(d));
  playNoise(2500, { dur: 0.3, vol: 0.2 * v, type: 'highpass', q: 1 });
  playNoise(500, { dur: 0.6, vol: 0.12 * v, to: 180, q: 0.7 });
}

// Une bête engloutie par un trou dans la glace : plongeon et bulles.
export function sfxSplash(d) {
  const v = Math.max(0.4, near(d));
  playNoise(900, { dur: 0.5, vol: 0.18 * v, to: 300, q: 0.7 });
  for (let i = 0; i < 4; i++) playTone(500 + Math.random() * 400, { dur: 0.08, vol: 0.05 * v, type: 'sine', to: 900 + Math.random() * 400 });
}
