// La séance du planétarium (PLANETARIUM.md, chantier 4) : à la première arrivée, le dôme s'allume
// comme un écran et passe la pub HORIZONS, celle qui a vendu le départ à la population (dessin :
// seancePub.js, refaite le 30/12 sur planche). Pas de spectateurs. Coupes calées sur le morceau (slug `seance`) :
//
//    0 –  5,5 s  Noir. Le plancher s'allume en cercle autour de la sonde. ARIA : « Ah… quelqu'un. »
//                L'écran s'ouvre (ligne qui s'élargit, neige).
//    5,5 – 14 s  Le jardin : une famille déjeune dehors, au bord de l'eau.
//   14 – 26 s    Le nouveau monde, vierge puis bâti, en accéléré ; le nom HORIZONS.
//   26 – 36 s    La ville : c'était une affiche. Poussière, fontaine à sec, guichet.
//   36 – 44 s    Le départ, vu du sol derrière ceux qui restent.
//   44 – 54,5 s  L'arrivée : la planète, le billet aller simple, les petites lignes qui défilent.
//   54,5 – 68,4  La fissure, le moment capital : image arrêtée, zoom sur l'adresse des petites lignes, et on y RESTE.
//                Dessous s'écrit le journal de la sonde : ses transmissions, toutes à la même adresse ; un cadre les
//                réunit. L'image s'éteint, l'adresse en dernier.
//   68,2 – 72 s  La salle revient, les huit voisines s'allument une à une, le repère sur la voûte.
//
// Musique : public/audio/seance.mp3, joué à part sur le contexte de l'AudioManager, la musique du niveau
// retenue dès le chargement ; fondu enchaîné vers elle quand la salle se rallume (le morceau est plus long
// que la séance). Sans le fichier, la musique du niveau joue pendant la séance.
// Voix off : public/audio/voix/seance-<plan>-<n>.(mp3|m4a|wav), une par réplique de SEANCE.voice, lancée
// avec son sous-titre (scripts/seance-voix.mjs les fait dire par une voix du Mac) ; la musique baisse
// pendant qu'elle parle. Réplique sans fichier : sous-titre seul.
//
// La salle est assombrie image par image après le cycle jour/nuit (le script tourne dans applyCamera) :
// le cycle la rallume seul à la fin. Aucune lumière ajoutée ; la pub éclaire la salle par l'ambiante.
import * as THREE from 'three';
import { scene, camera, renderer } from '../world.js';
import { skyMat, sun, ambLight, hemiLight, starsMat, sunSpriteMat, haloSpriteMat, clouds } from '../sky.js';
import { getPlayer } from '../player.js';
import { playTone, playNoise } from '../audio/sfx.js';
import { audioManager } from '../audio/AudioManager.js';
import { isLevelLoading } from '../levelManager.js';
import { triggerMonologue } from '../monologue.js';
import { getTransmissionCount } from '../idle.js';
import { isLite } from '../quality.js';
import { SEANCE as T, ARIA, MONOLOGUES } from '../dialogues.js';
import { LV } from '../levelIds.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';
import { makeSeancePub } from './seancePub.js';

const END = 72;
const POWER = [3.2, 4.4], SNOW_END = 5.5, FREEZE = 54.5;
const SHOTS = [['terrasse', 5.5, 14], ['vallee', 14, 26], ['ville', 26, 36], ['depart', 36, 44], ['arrivee', 44, FREEZE]];
// L'heure de chaque réplique de la pub (SEANCE.voice).
const LINES = [['terrasse-1', 7.2], ['terrasse-2', 11], ['vallee-1', 14.15], ['vallee-2', 20], ['ville-1', 29.5], ['ville-2', 31.6],
  ['depart-1', 36.3], ['arrivee-1', 48.6]].map(([id, at]) => { const [shot, n] = id.split('-'); return { id, at, text: [].concat(T.voice[shot])[n - 1] }; });
// La fissure : le journal s'écrit ligne par ligne, puis le cadre réunit toutes les adresses. SAYS : l'heure des trois
// phrases de la sonde (chacune reste ~3,8 s, le temps de monologue.js).
const ZOOM = [FREEZE, FREEZE + 1.3], LOG = 57.6, ROWS = [58.3, 58.95, 59.6, 60.25], SAME = 61.1, SAYS = [55.9, 61.4, 65.3];
const OFF = [67.3, 68.4], LIGHTS = [68.2, END];
// Cadre du zoom, en fraction de sa largeur (FW) et de sa hauteur (FH = FW / 1,92) : où tombent les coordonnées.
const FX = 0.365, FWID = 0.595, FY = 0.25, ASPECT = 1.92;
// Ce que la pub renvoie sur la salle, plan par plan (couleur de l'ambiante).
const SPILL = { terrasse: 0x73D9D9, vallee: 0x9999BF, ville: 0xD9804D, depart: 0xD98C59, arrivee: 0x4D8CBF };
const DARK = 0.04, DIM = 0.14;
// Écran : portion de cylindre vue de l'intérieur, centrée sur l'œil de la caméra et tournée vers lui
// (pas de trapèze quand on lève les yeux), dans la direction du repère du monde retenu.
const R = 34, HGT = 26, ARC = HGT * (860 / 400) / R, LIFT = 16, BACK = 6, PUSH = 1.5, EYE = 2.2;

const SCREEN_VS = `
  uniform float uFlat; uniform vec3 uAimP, uAimX, uAimY; uniform vec2 uAim; // déplié à plat devant la caméra pendant la fissure
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    w.xyz = mix(w.xyz, uAimP + uAimX * ((1.0 - uv.x - uAim.x) * ${(ARC * R).toFixed(4)}) + uAimY * (position.y - uAim.y), uFlat);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
// Bande vidéo : couleurs décalées, lignes, grain, bande de tracking qui roule, vignette ; uOn ouvre
// l'image depuis une ligne (allumage), uSnow la noie dans la neige (coupes, allumage).
const SCREEN_FS = `
  uniform sampler2D map; uniform float uTime, uOn, uSnow, uPause, uFade, uOff, uRow;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec2 uv = vec2(1.0 - vUv.x, vUv.y);
    float h = max(uOn, 0.006);
    if (abs(uv.y - 0.5) > h * 0.5) discard;
    uv.y = 0.5 + (uv.y - 0.5) / h;
    float bandY = fract(-uTime * 0.06) * 1.3 - 0.15;
    float band = 1.0 - smoothstep(0.0, 0.035 + uPause * 0.03, abs(uv.y - bandY));
    float line = floor(uv.y * 240.0);
    uv.x += (hash(vec2(line, floor(uTime * 24.0))) - 0.5) * (0.0008 + band * (0.006 - uPause * 0.004));
    vec3 col = vec3(texture2D(map, uv + vec2(0.0011, 0.0)).r, texture2D(map, uv).g, texture2D(map, uv - vec2(0.0007, 0.0)).b);
    col *= 0.965 + 0.035 * sin(uv.y * 600.0 * 3.14159);
    float n = hash(uv * vec2(1032.0, 480.0) + fract(uTime) * 91.0);
    col += (n - 0.5) * (0.005 + 0.014 * dot(col, vec3(0.33))) + band * 0.02; // grain plus léger dans les noirs (sortie en sRGB)
    col = mix(col, vec3(n), uSnow);
    col *= 1.0 - 0.18 * pow(length(uv - 0.5) * 1.25, 2.0);
    col = mix(col, vec3(1.0, 0.95, 1.0), smoothstep(0.08, 0.0, uOn));
    float lit = 1.0 - smoothstep(0.0, 1.0, uOff * 2.0 - step(uv.y, uRow * 2.0)); // extinction : l'image, puis les petites lignes
    gl_FragColor = vec4(col, uFade * lit);
    #include <colorspace_fragment>
  }`;

const XFADE = 6; // s, fondu enchaîné vers la musique du niveau, à partir de LIGHTS[0]
const DUCK = 0.55; // volume de la musique sous la voix off
const HUSH = 0.33; // et pendant la fissure

const GREEN = '#7DFFC0', HOT = '#8FF6FF';
// Le journal de la sonde, dessiné dans un canvas qui couvre exactement le cadre du zoom : l'adresse de chaque ligne
// tombe sous celle de la pub.
function _drawJournal(g, W, H, t, first) {
  g.clearRect(0, 0, W, H);
  const x = W * FX, w = W * FWID, y0 = H * FY, out = 1 - easeInOut(phase(t, OFF[0], OFF[0] + 0.3));
  g.textBaseline = 'middle'; g.font = '100px VT323, monospace';
  const fs = 100 * w / g.measureText(T.ad.coords).width, lh = Math.min(H * 0.098, fs * 1.18), top = y0 + H * 0.215;
  const same = easeInOut(phase(t, SAME, SAME + 0.35)), blink = t > SAME && t < SAME + 0.9 ? 0.55 + 0.45 * Math.cos((t - SAME) * 21) : 1;
  const say = (s, px, py, c, size, a = 1, al = 'left') => {
    g.font = `${size}px VT323, monospace`; g.textAlign = al; g.globalAlpha = a * out;
    g.fillStyle = g.shadowColor = c; g.shadowBlur = size * 0.3; g.fillText(s, px, py); g.shadowBlur = 0;
  };
  if (t > LOG) say(T.journal.title.slice(0, Math.floor((t - LOG) * 60)), W * 0.06, top - lh * 1.02, GREEN, fs * 0.66, 0.8);
  ROWS.forEach((r, i) => {
    if (t < r) return;
    const n = Math.floor((t - r) * 90), a = 1 - 0.45 * same, y = top + i * lh;
    say(T.journal.row(first + i).slice(0, n), W * 0.06, y, GREEN, fs * 0.8, a);
    if (n > 10) say('→', x - W * 0.02, y, GREEN, fs * 0.8, a, 'right');
    say(T.ad.coords.slice(0, Math.max(0, n - 6)), x, y, same > 0.5 ? HOT : GREEN, fs, blink);
  });
  // Le cadre naît sur l'adresse de la pub, puis descend jusqu'à la dernière transmission.
  const c0 = easeInOut(phase(t, SAYS[0] - 0.2, SAYS[0] + 0.2));
  if (c0 > 0) {
    const pad = fs * 0.22, y1 = y0 - fs * 0.62, h0 = fs * 1.24, h1 = top + (ROWS.length - 1) * lh + fs * 0.6 - y1;
    g.globalAlpha = c0 * out * blink; g.strokeStyle = g.shadowColor = HOT; g.lineWidth = W * 0.0024; g.shadowBlur = W * 0.012;
    g.strokeRect(x - pad, y1, w + pad * 2, h0 + (h1 - h0) * same); g.shadowBlur = 0;
  }
  g.globalAlpha = 1;
}

const _orb = new THREE.Vector3(), _tint = new THREE.Color();

// Le morceau de la séance : téléchargé pendant le chargement du niveau, joué à part, en fondu à la fin.
let _music = null; // { src, gain }
function _fadeMusic(sec) {
  if (!_music) return;
  const ctx = audioManager.getContext(), g = _music.gain.gain, src = _music.src;
  g.cancelScheduledValues(ctx.currentTime); g.setValueAtTime(g.value, ctx.currentTime);
  g.linearRampToValueAtTime(0, ctx.currentTime + sec);
  try { src.stop(ctx.currentTime + sec + 0.05); } catch (_) {}
  _music = null;
}
// La sonde derrière le noir : son style « Un seul trait » se dessine après la scène et passerait devant. Sa lampe reste
// allumée : une lampe de moins, et tous les shaders du niveau se recompilent (0,8 s d'arrêt).
let _hidden = null;
function _hideProbe(on) {
  if (on === !!_hidden) return;
  if (on) _hidden = getPlayer().children.filter(c => !c.isLight && c.visible);
  for (const c of _hidden) c.visible = !on;
  if (!on) _hidden = null;
}

// Presque retenue pendant la fissure, jusqu'au fondu final.
function _hushMusic() {
  if (!_music) return;
  const ctx = audioManager.getContext(), g = _music.gain.gain;
  g.cancelScheduledValues(ctx.currentTime); g.setValueAtTime(g.value, ctx.currentTime);
  g.linearRampToValueAtTime(audioManager.getVolume() * HUSH, ctx.currentTime + 0.5);
}
// Niveau quitté (déchargement de space.js) : coupe le morceau et lâche la musique du niveau.
export function stopSeanceMusic() {
  _fadeMusic(0.3);
  audioManager.unhold();
}

export function queueSeance(rig) {
  audioManager.hold(); // avant playLevelMusic (fin du chargement) : la musique du niveau n'arrive qu'au fondu
  const ctx = audioManager.getContext();
  // Vite répond index.html pour un fichier absent : le décodage échoue, on retombe sur la musique du niveau.
  const track = fetch('/audio/seance.mp3').then(r => (r.ok ? r.arrayBuffer() : Promise.reject()))
    .then(b => ctx.decodeAudioData(b)).catch(() => null);
  // Vite répond index.html pour un fichier absent : décodage raté → extension suivante.
  const loadVoice = async id => {
    for (const ext of ['mp3', 'm4a', 'wav']) {
      try {
        const r = await fetch(`/audio/voix/seance-${id}.${ext}`);
        if (r.ok) return await ctx.decodeAudioData(await r.arrayBuffer());
      } catch (_) {}
    }
    return null;
  };
  const voices = {};
  for (const [shot, v] of Object.entries(T.voice)) [].concat(v).forEach((_, i) => loadVoice(`${shot}-${i + 1}`).then(b => { voices[`${shot}-${i + 1}`] = b; }));
  let speaking = null;
  const say = id => {
    const buf = voices[id];
    if (!buf || faded) return;
    speaking?.stop();
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    gain.gain.value = audioManager.getVolume();
    src.buffer = buf;
    src.connect(gain).connect(ctx.destination);
    src.start();
    speaking = src;
    if (_music) {   // la musique s'efface sous la voix, puis revient
      const g = _music.gain.gain, t0 = ctx.currentTime, vol = audioManager.getVolume();
      g.cancelScheduledValues(t0); g.setValueAtTime(g.value, t0);
      g.linearRampToValueAtTime(vol * DUCK, t0 + 0.25);
      g.setValueAtTime(vol * DUCK, t0 + buf.duration);
      g.linearRampToValueAtTime(vol, t0 + buf.duration + 0.6);
    }
    src.onended = () => { if (speaking === src) speaking = null; };
  };
  let cur = -1, curEnd = 0;
  let elapsed = 0, faded = false;
  const crossfade = sec => { if (faded) return; faded = true; _fadeMusic(sec); audioManager.release(sec); };
  let rest, fov0, P, dir, S, order, tex, screen, log, logTex, black, zoomQ, half, ui, voice, voiceWho, css, shown = '', look;
  // Décors peints ici, pendant l'écran de chargement : sinon à-coups aux coupes.
  const ad = makeSeancePub({ ...T.ad, ...T.pub }, isLite() ? 1 : 2);
  ad.warm();
  document.fonts?.load('20px VT323', T.ad.coords).catch(() => {});
  const first = Math.max(1, getTransmissionCount() - ROWS.length + 1); // les dernières transmissions envoyées

  queueCinematic({
    key: 'seance', level: LV.SPACE, duration: END,
    start(r) {
      rest = r;
      fov0 = camera.fov;
      P = getPlayer().position.clone();
      rig.floor.uSeanceC.value.copy(P);
      dir = new THREE.Vector3(rig.marker.position.x - P.x, 0, rig.marker.position.z - P.z).normalize();
      const E = P.clone().addScaledVector(dir, -BACK).setY(P.y + EYE);
      S = P.clone().addScaledVector(dir, R - BACK).setY(P.y + LIFT);
      S.sub(E).setLength(R).add(E);
      look = P.clone().setY(P.y + 0.6);

      // Les voisines restent éteintes jusqu'au retour de la salle, puis s'allument de la plus proche à la plus lointaine.
      order = [...rig.planets].sort((a, b) => a.orbitRadius - b.orbitRadius);
      for (const p of order) p.group.visible = false;

      tex = new THREE.CanvasTexture(ad.canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      screen = new THREE.Mesh(
        new THREE.CylinderGeometry(R, R, HGT, 64, 1, true, -ARC / 2, ARC),
        new THREE.ShaderMaterial({
          uniforms: { map: { value: tex }, uTime: { value: 0 }, uOn: { value: 0 }, uSnow: { value: 1 }, uPause: { value: 0 }, uFade: { value: 0 }, uOff: { value: 0 }, uRow: { value: 1 - ad.mark.y },
            uFlat: { value: 0 }, uAim: { value: new THREE.Vector2() }, uAimP: { value: new THREE.Vector3() }, uAimX: { value: new THREE.Vector3() }, uAimY: { value: new THREE.Vector3() } },
          vertexShader: SCREEN_VS, fragmentShader: SCREEN_FS,
          side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false,
        }));
      screen.position.copy(E);
      screen.lookAt(S);
      // Le cadre du zoom : uAim, son centre dans l'image (u de gauche à droite, y au-dessus du milieu) ; ailleurs, son
      // plan face à la caméra, l'axe des x le long de l'arc de l'écran (la ligne des coordonnées reste horizontale).
      screen.updateMatrixWorld();
      const onScreen = (u, y) => screen.localToWorld(new THREE.Vector3(R * Math.sin((0.5 - u) * ARC), y, R * Math.cos((0.5 - u) * ARC)));
      const { x: mx, w: mw, y: my } = ad.mark, du = mw / FWID, frameW = du * ARC * R, frameH = frameW / ASPECT;
      const au = mx - FX * du + du / 2, ay = (0.5 - my) * HGT + (FY - 0.5) * frameH, A = onScreen(au, ay);
      const Z = P.clone().addScaledVector(dir, PUSH - BACK).setY(P.y + EYE).sub(A);
      half = frameW / 2 / Z.length();
      const Y = Z.normalize().clone().cross(onScreen(au + 0.01, ay).sub(onScreen(au - 0.01, ay))).normalize(), X = Y.clone().cross(Z);
      zoomQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
      const su = screen.material.uniforms;
      su.uAim.value.set(au, ay); su.uAimP.value.copy(A); su.uAimX.value.copy(X); su.uAimY.value.copy(Y);
      const c = document.createElement('canvas');
      c.width = isLite() ? 1100 : 1800; c.height = Math.round(c.width / ASPECT);
      logTex = new THREE.CanvasTexture(c);
      logTex.colorSpace = THREE.SRGBColorSpace;
      const flat = (geo, opts) => {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, ...opts }));
        m.position.copy(A); m.quaternion.copy(zoomQ); m.frustumCulled = false;
        scene.add(m);
        return m;
      };
      log = flat(new THREE.PlaneGeometry(frameW, frameH), { map: logTex });
      log.renderOrder = 11;
      black = flat(new THREE.PlaneGeometry(400, 400), { color: 0x000000, opacity: 0 }); // rien de la salle derrière le journal
      black.renderOrder = 9;
      screen.renderOrder = 10; // projetée sur la voûte : rien de la salle ne la coupe
      screen.frustumCulled = false;
      scene.add(screen);

      rig.starMat.opacity = 0;
      rig.marker.visible = false;
      ui = document.createElement('div');
      Object.assign(ui.style, { position: 'fixed', left: '12%', right: '12%', top: '6%', zIndex: '8500', pointerEvents: 'none',
        color: '#FFF', textAlign: 'center', textShadow: '0 0 8px #000, 0 0 2px #000', lineHeight: '1.7', opacity: '0', transition: 'opacity .35s' });
      ui.innerHTML = '<div style="font-size:10px;letter-spacing:.3em;opacity:.65;margin-bottom:6px"></div><div style="font-size:14px"></div>';
      document.body.appendChild(ui);
      // Pendant la fissure, la sonde parle sous son journal : en haut, le texte tomberait sur l'image.
      css = document.createElement('style');
      css.textContent = 'body.seance-fissure #probe-monologue { top: auto; bottom: 7%; font-size: 17px; max-width: 760px; background: none; border: 0; box-shadow: none; }';
      document.head.appendChild(css);
      voiceWho = ui.firstElementChild; voice = ui.lastElementChild;

      // Parti dès qu'il est décodé, calé sur le temps déjà écoulé de la séance.
      track.then(buf => {
        if (faded) return;
        if (!buf) { crossfade(2); return; }
        if (ctx.state === 'suspended') ctx.resume();
        const src = ctx.createBufferSource(), gain = ctx.createGain();
        gain.gain.value = audioManager.getVolume();
        src.buffer = buf;
        src.connect(gain).connect(ctx.destination);
        src.start(0, Math.min(elapsed, buf.duration - 0.05));
        _music = { src, gain };
      });
    },
    update(t, dt) {
      elapsed = t;
      const crossed = at => t - dt < at && t >= at;
      if (crossed(LIGHTS[0])) crossfade(XFADE);
      const w = (a, b) => easeInOut(phase(t, a, b));
      const lights = w(LIGHTS[0], LIGHTS[1]);

      // Salle noire ; le plancher s'allume en cercle ; la pub l'éclaire de sa couleur ; tout revient.
      const shot = SHOTS.find(([, a, b]) => t >= a && t < b) ?? (t >= FREEZE ? SHOTS[4] : null);
      const zoomed = w(ZOOM[0], ZOOM[1]), on = phase(t, POWER[0], POWER[1]), spill = on * (1 - phase(t, OFF[0], OFF[1]));
      const k = THREE.MathUtils.lerp(THREE.MathUtils.lerp(DARK, DIM, w(0.8, 6)), 1, lights);
      sun.intensity *= k; hemiLight.intensity *= k;
      ambLight.intensity = ambLight.intensity * k + 0.35 * spill * (1 - lights);
      if (shot) ambLight.color.lerp(_tint.setHex(SPILL[shot[0]]), 0.7 * spill * (1 - lights));
      scene.fog.color.multiplyScalar(k);
      renderer.setClearColor(scene.fog.color);
      for (const u of ['topColor', 'midColor', 'botColor']) skyMat.uniforms[u].value.multiplyScalar(k);
      sunSpriteMat.opacity *= k; haloSpriteMat.opacity *= k; starsMat.opacity *= k;
      for (const c of clouds) c.material.opacity *= k;
      rig.floor.uSeanceR.value = 80 * easeInOut(phase(t, 0.8, 7));
      rig.floor.uSeanceGlow.value = 1 - lights;
      rig.ballMat.emissiveIntensity = 0.12 * k;
      for (const b of rig.nodes) b.material.emissiveIntensity = 0.12 * k;
      if (crossed(0.8)) playTone(55, { dur: 3, vol: 0.12, type: 'sine', to: 110 });

      // L'écran : allumage, neige aux coupes, image arrêtée, extinction.
      const u = screen.material.uniforms;
      u.uTime.value = t;
      u.uOn.value = easeInOut(on);
      u.uFade.value = Math.min(1, phase(t, POWER[0] - 0.2, POWER[0]) * 4);
      const cut = SHOTS.some(([, a]) => t >= a && t < a + 0.12);
      u.uSnow.value = t < SNOW_END ? 1 - phase(t, SNOW_END - 0.8, SNOW_END) * 0.9 : cut ? 0.45 : 0;
      u.uPause.value = t >= FREEZE ? 1 : 0;
      u.uOff.value = phase(t, OFF[0], OFF[1]);
      u.uFlat.value = zoomed;
      black.material.opacity = zoomed * (1 - w(LIGHTS[0], LIGHTS[0] + 1.6));
      _hideProbe(black.material.opacity > 0.99);
      if (crossed(POWER[0])) playNoise(3000, { dur: 1.6, vol: 0.05, to: 6000, q: 0.7 });
      if (crossed(OFF[0])) { playTone(1800, { dur: 0.4, vol: 0.05, type: 'sine', to: 200 }); playNoise(2000, { dur: 0.3, vol: 0.05, q: 1 }); }
      for (const [, a] of SHOTS) if (a > SNOW_END && crossed(a)) playNoise(4000, { dur: 0.12, vol: 0.04, q: 0.8 });
      if (t >= POWER[0] && t < OFF[1]) {
        if (t >= FREEZE) ad.draw('arrivee', FREEZE - SHOTS[4][1], { freeze: true, osd: Math.floor(t * 1.5) % 2 ? T.ad.pause : '' });
        else if (shot) ad.draw(shot[0], t - shot[1], { osd: T.ad.play });
        else ad.draw('terrasse', 0);
        tex.needsUpdate = true;
      }

      // La salle revient : chaque voisine s'allume sur son orbite, le repère du monde retenu se cale sur la voûte.
      const now = performance.now() / 1000;
      order.forEach((p, i) => {
        const at = LIGHTS[0] + 0.4 + i * 0.3, pop = easeInOut(phase(t, at, at + 0.9));
        p.group.visible = pop > 0;
        p.group.scale.setScalar(Math.max(0.001, pop));
        rig.orbitPos(now * p.orbitSpeed + p.orbitPhase, p.orbitRadius, p.orbitTilt, p.axisAngle, _orb);
        p.group.position.copy(_orb);
        p.pop = 0.55 * pop * (1 - lights);
        if (crossed(at)) playTone(660 + i * 70, { dur: 0.7, vol: 0.05, type: 'sine', to: 330 + i * 35 });
      });
      rig.starMat.opacity = 0.9 * lights;
      if (crossed(LIGHTS[0] + 0.3)) rig.marker.visible = true;
      rig.marker.userData.lock = 1 - w(LIGHTS[0] + 0.3, LIGHTS[0] + 2);
      rig.dim(k, lights); // le reste de la salle, dans les shaders (levels/spaceLook.js)

      // La fissure : la sonde remarque l'adresse, ouvre son journal, comprend.
      if (crossed(FREEZE)) { playTone(73, { dur: 2.5, vol: 0.14, type: 'sine', to: 49 }); _hushMusic(); }
      SAYS.forEach((at, i) => { if (crossed(at)) triggerMonologue(T.fissure[i]); });
      document.body.classList.toggle('seance-fissure', t >= FREEZE && t < LIGHTS[0] + 1);
      if (crossed(LOG)) playTone(660, { dur: 0.08, vol: 0.05, type: 'square' });
      for (const r of ROWS) {
        for (let i = 0; i < 5; i++) if (crossed(r + i * 0.045)) playTone(1320, { dur: 0.03, vol: 0.035, type: 'square' });
        if (crossed(r + 0.25)) playTone(880, { dur: 0.14, vol: 0.06, type: 'square' });
      }
      if (crossed(SAME)) { for (const f of [220, 440, 659.3, 880]) playTone(f, { dur: 2.6, vol: 0.09, type: 'sine' }); playTone(55, { dur: 1.6, vol: 0.2, type: 'sine' }); }
      log.visible = t < 1 || (t >= SAYS[0] - 0.2 && t < OFF[1]); // t < 1 : vide, le temps de compiler
      if (log.visible) { _drawJournal(logTex.image.getContext('2d'), logTex.image.width, logTex.image.height, t, first); logTex.needsUpdate = true; }

      // Caméra : sur la sonde au départ, lève les yeux vers l'écran quand il s'allume, avance un peu pendant la pub,
      // plonge sur l'adresse à la fissure et n'en bouge plus, puis rend la main quand la salle se rallume.
      const ret = w(LIGHTS[0] + 0.2, END);
      look.lerp(_orb.copy(P).setY(P.y + 0.6).lerp(S, w(2.4, 5)), dt > 0 ? 1 - Math.exp(-dt * 3) : 1);
      const pos = P.clone().addScaledVector(dir, -BACK + PUSH * w(5.5, FREEZE)).setY(P.y + EYE);
      placeCamera(pos.lerp(rest.pos, ret), look.clone().lerp(rest.look, ret));
      camera.fov = fov0;
      const z = zoomed * (1 - ret);
      if (z > 0) {   // le cadre du journal remplit l'écran
        camera.quaternion.slerp(zoomQ, z);
        camera.fov = THREE.MathUtils.lerp(fov0, 2 * THREE.MathUtils.RAD2DEG * Math.atan(half / Math.min(camera.aspect, ASPECT)), z);
      }
      camera.updateProjectionMatrix();

      // Sous-titres : ARIA, puis la voix de la pub.
      // Réplique suivante : à son heure, mais jamais sur la voix d'avant (une prise plus longue que prévu
      // décale la suite au lieu de se faire couper).
      const next = LINES[cur + 1];
      if (next && t >= next.at && t >= curEnd && t < FREEZE && dt > 0) {
        cur++;
        const buf = voices[next.id];
        curEnd = t + (buf ? buf.duration + 0.4 : 1.4 + next.text.length * 0.055);
        say(next.id);
      }
      let line = null;
      if (t >= 0.8 && t < 5.5) line = ['aria', ARIA.opening];
      else if (cur >= 0 && t < curEnd && t < FREEZE) line = ['', LINES[cur].text];
      const key = line ? line[1] : '';
      if (key !== shown) {
        shown = key;
        ui.style.opacity = line ? '1' : '0';
        if (line) { voiceWho.textContent = line[0] ? T.speakers[line[0]] : ''; voice.textContent = line[1]; }
      }
    },
    end() {
      camera.fov = fov0;
      camera.updateProjectionMatrix();
      for (const m of [screen, log, black]) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
      tex.dispose(); logTex.dispose();
      rig.floor.uSeanceGlow.value = 0;
      rig.starMat.opacity = 0.9;
      rig.ballMat.emissiveIntensity = 0.12;
      for (const b of rig.nodes) b.material.emissiveIntensity = 0.12;
      rig.marker.visible = true;
      rig.marker.userData.lock = 0;
      for (const p of order) { p.group.visible = true; p.group.scale.setScalar(1); p.pop = 0; }
      _hideProbe(false);
      document.body.classList.remove('seance-fissure');
      css.remove();
      ui.remove();
      try { speaking?.stop(); } catch (_) {}
      // Échap : fondu plus court. Interrompue par un changement de niveau : rien ne doit repartir.
      if (isLevelLoading()) { faded = true; stopSeanceMusic(); } else crossfade(2);
      triggerMonologue(MONOLOGUES.l2_arrival, 'l2_arrival');
    },
  });
}
