// La séance du planétarium (PLANETARIUM.md, chantier 4) : à la première arrivée, le dôme s'allume
// comme un écran et passe la pub HORIZONS, celle qui a vendu le départ à la population (dessin :
// seanceAd.js). Pas de spectateurs. Réglée au chrono en attendant son morceau (slug `seance`), qui
// sera composé sur ce déroulé :
//
//    0 –  5,5 s  Noir. Le plancher s'allume en cercle autour de la sonde. ARIA : « Ah… quelqu'un. »
//                L'écran s'ouvre (ligne qui s'élargit, neige).
//    5,5 – 14 s  Ouverture : couchant, relief en lignes de niveau, logo HORIZONS.
//   14 – 26 s    Les voisines : le système au trait, les huit planètes cochées « exploitée » une à une
//                (une toutes les 1,3 s) ; la planète de la maquette s'allume dans la salle en même temps.
//   26 – 36 s    L'eldorado : « Respirez. », la fenêtre sur deux soleils, la famille sans scaphandre.
//   36 – 44 s    La destination : le globe et sa fiche.
//   44 – 54,5 s  Packshot : la carte d'embarquement, les petites lignes qui défilent.
//   54,5 – 62 s  La fissure : image arrêtée, les coordonnées encadrées, la sonde les reconnaît (voix off) ;
//                le repère du monde retenu s'allume sur la voûte ; l'écran s'éteint, la salle revient.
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
import { SOURCES } from '../observatory.js';
import { SEANCE as T, ARIA, OBSERVATOIRE, MONOLOGUES } from '../dialogues.js';
import { LV } from '../levelIds.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';
import { makeSeanceAd } from './seanceAd.js';

const END = 62;
const POWER = [3.2, 4.4], SNOW_END = 5.5;
const SHOTS = [['ouverture', 5.5, 14], ['voisines', 14, 26], ['eldorado', 26, 36], ['destination', 36, 44], ['packshot', 44, 54.5]];
const FREEZE = 54.5, OFF = [58.5, 59.3], LIGHTS = [58.5, 62];
// Fissure : zoom sur les coordonnées encadrées des petites lignes (vers u = 0,27, en bas de l'image),
// puis on lève les yeux vers le repère qui s'allume sur la voûte.
const ZOOM = [FREEZE, FREEZE + 1.3], LOOK_UP = [FREEZE + 2.6, FREEZE + 4], COORDS_U = 0.27, COORDS_V = 0.03;
const VOISINE = i => 14 + 0.5 + i * 1.3;          // même rythme que seanceAd.js
// Ce que la pub renvoie sur la salle, plan par plan (couleur de l'ambiante).
const SPILL = { ouverture: 0xC04A9A, voisines: 0x6A3A9A, eldorado: 0xF3DCC8, destination: 0x3F9FAC, packshot: 0xE2457A };
const DARK = 0.04, DIM = 0.14;
// Écran : portion de cylindre vue de l'intérieur, centrée sur l'œil de la caméra et tournée vers lui
// (pas de trapèze quand on lève les yeux), dans la direction du repère du monde retenu.
const R = 34, HGT = 26, ARC = HGT * (860 / 400) / R, LIFT = 16, BACK = 6, EYE = 2.2;
// Maquette pendant la pub : frise de planètes juste au-dessus de l'écran, toutes à la même taille apparente.
const FRIEZE_D = 160, FRIEZE_R = 5.5;

const SCREEN_VS = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// Bande vidéo : couleurs décalées, lignes, grain, bande de tracking qui roule, vignette ; uOn ramène
// l'image à une ligne (allumage, extinction), uSnow la noie dans la neige (coupes, allumage).
const SCREEN_FS = `
  uniform sampler2D map; uniform float uTime, uOn, uSnow, uPause, uFade;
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
    gl_FragColor = vec4(col, uFade);
    #include <colorspace_fragment>
  }`;

const XFADE = 6; // s, fondu enchaîné vers la musique du niveau, à partir de LIGHTS[0]
const DUCK = 0.55; // volume de la musique sous la voix off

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
  // Les répliques à l'heure prévue : chaque plan les répartit au prorata de leur longueur.
  const LINES = [];
  for (const [shot, a, b] of SHOTS) {
    const v = [].concat(T.voice[shot]), total = v.reduce((n, s) => n + s.length, 0);
    let s0 = a + 0.8;
    v.forEach((text, i) => { const d = (b - 0.4 - a - 0.8) * text.length / total; LINES.push({ id: `${shot}-${i + 1}`, text, start: s0, end: s0 + d }); s0 += d; });
  }
  let cur = -1, curEnd = 0;
  let elapsed = 0, faded = false;
  const crossfade = sec => { if (faded) return; faded = true; _fadeMusic(sec); audioManager.release(sec); };
  let rest, far0, fov0, P, dir, S, coordsPt, order, ad, tex, screen, ui, voice, voiceWho, shown = '', look;

  queueCinematic({
    key: 'seance', level: LV.SPACE, duration: END,
    start(r) {
      rest = r;
      far0 = camera.far; fov0 = camera.fov;
      camera.far = 800; // la maquette au-dessus de l'écran va jusqu'à 260 u
      camera.updateProjectionMatrix();
      P = getPlayer().position.clone();
      rig.floor.uSeanceC.value.copy(P);
      dir = new THREE.Vector3(rig.marker.position.x - P.x, 0, rig.marker.position.z - P.z).normalize();
      const E = P.clone().addScaledVector(dir, -BACK).setY(P.y + EYE);
      S = P.clone().addScaledVector(dir, R - BACK).setY(P.y + LIFT);
      S.sub(E).setLength(R).add(E);
      look = P.clone().setY(P.y + 0.6);

      // Les voisines, de la plus proche à la plus lointaine, avec leur nom de l'Observatoire.
      const byBody = Object.fromEntries(SOURCES.filter(s => typeof s.body === 'number').map(s => [s.body, s.id]));
      order = rig.planets.map((p, i) => ({ p, id: byBody[i] })).sort((a, b) => a.p.orbitRadius - b.p.orbitRadius);
      order.forEach((o, i) => {
        o.reveal = VOISINE(i); o.pos = new THREE.Vector3(); o.p.group.visible = false;
        const m = o.p.sphere.material;  // éclairées « au projecteur » : le soleil est éteint avec la salle
        o.em0 = m.emissive.clone(); o.ei0 = m.emissiveIntensity;
        m.emissive.copy(o.p.group.children[1].material.color);
      });

      ad = makeSeanceAd({ ...T.ad, names: OBSERVATOIRE.sources }, order.map(o => o.id));
      tex = new THREE.CanvasTexture(ad.canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      screen = new THREE.Mesh(
        new THREE.CylinderGeometry(R, R, HGT, 64, 1, true, -ARC / 2, ARC),
        new THREE.ShaderMaterial({
          uniforms: { map: { value: tex }, uTime: { value: 0 }, uOn: { value: 0 }, uSnow: { value: 1 }, uPause: { value: 0 }, uFade: { value: 0 } },
          vertexShader: SCREEN_VS, fragmentShader: SCREEN_FS,
          side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false,
        }));
      screen.position.copy(E);
      screen.lookAt(S);
      const ca = (0.5 - COORDS_U) * ARC; // l'image est retournée dans le shader (vue de l'intérieur)
      coordsPt = screen.localToWorld(new THREE.Vector3(R * Math.sin(ca), (COORDS_V - 0.5) * HGT, R * Math.cos(ca)));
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
      const on = phase(t, POWER[0], POWER[1]) * (1 - phase(t, OFF[0], OFF[1]));
      const k = THREE.MathUtils.lerp(THREE.MathUtils.lerp(DARK, DIM, w(0.8, 6)), 1, lights);
      sun.intensity *= k; hemiLight.intensity *= k;
      ambLight.intensity = ambLight.intensity * k + 0.35 * on * (1 - lights);
      if (shot) ambLight.color.lerp(_tint.setHex(SPILL[shot[0]]), 0.7 * on * (1 - lights));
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
      if (crossed(POWER[0])) playNoise(3000, { dur: 1.6, vol: 0.05, to: 6000, q: 0.7 });
      if (crossed(OFF[0])) { playTone(1800, { dur: 0.4, vol: 0.05, type: 'sine', to: 200 }); playNoise(2000, { dur: 0.3, vol: 0.05, q: 1 }); }
      for (const [, a] of SHOTS) if (a > SNOW_END && crossed(a)) playNoise(4000, { dur: 0.12, vol: 0.04, q: 0.8 });
      if (t >= POWER[0] && t < OFF[1]) {
        if (t >= FREEZE) ad.draw('packshot', FREEZE - SHOTS[4][1], { freeze: true, osd: Math.floor(t * 1.5) % 2 ? 'pause' : null });
        else if (shot) ad.draw(shot[0], t - shot[1]);
        else ad.draw('ouverture', 0);
        tex.needsUpdate = true;
      }

      // La maquette : chaque voisine s'allume au-dessus de l'écran quand la pub la coche, puis rejoint
      // son orbite quand la salle se rallume.
      const now = performance.now() / 1000, th = Math.atan2(dir.x, dir.z);
      order.forEach((o, i) => {
        const pop = easeInOut(phase(t, o.reveal, o.reveal + 0.9));
        o.p.group.visible = pop > 0;
        const small = FRIEZE_R / o.p.sphere.geometry.parameters.radius;
        o.p.group.scale.setScalar(Math.max(0.001, pop * THREE.MathUtils.lerp(small, 1, lights)));
        const az = th + (i - 3.5) * 0.2 + Math.max(0, t - o.reveal) * 0.006, el = 0.87 + 0.03 * (i % 2), r = FRIEZE_D;
        o.pos.set(P.x + Math.sin(az) * Math.cos(el) * r, P.y + Math.sin(el) * r, P.z + Math.cos(az) * Math.cos(el) * r);
        rig.orbitPos(now * o.p.orbitSpeed + o.p.orbitPhase, o.p.orbitRadius, o.p.orbitTilt, o.p.axisAngle, _orb);
        o.p.group.position.copy(o.pos).lerp(_orb, lights);
        o.p.sphere.material.emissiveIntensity = THREE.MathUtils.lerp(0.55 * pop, o.ei0, lights);
        if (crossed(o.reveal)) playTone(660 + i * 70, { dur: 0.7, vol: 0.06, type: 'sine', to: 330 + i * 35 });
      });

      // La fissure : la voûte s'étoile, le repère s'allume au-dessus de l'écran, la sonde parle.
      rig.starMat.opacity = 0.9 * w(LOOK_UP[0] - 0.2, LOOK_UP[1] + 0.5);
      if (crossed(LOOK_UP[0] - 0.2)) rig.marker.visible = true;
      rig.marker.userData.lock = 1 - w(LOOK_UP[0] - 0.2, LOOK_UP[1] + 0.3);
      if (crossed(FREEZE + 0.6)) { triggerMonologue(T.fissure); playTone(73, { dur: 2.5, vol: 0.14, type: 'sine', to: 49 }); }
      if (crossed(LOOK_UP[1] + 0.3)) { playTone(880, { dur: 0.25, vol: 0.07, type: 'sine' }); playTone(1320, { dur: 0.5, vol: 0.05, type: 'sine' }); }

      // Caméra : sur la sonde au départ, lève les yeux vers l'écran quand il s'allume, avance un peu
      // pendant la pub, monte vers le repère à la fissure, puis rend la main.
      const tgt = _orb.copy(P).setY(P.y + 0.6).lerp(S, w(2.4, 5));
      tgt.lerp(coordsPt, w(ZOOM[0], ZOOM[1]) * (1 - w(LOOK_UP[0], LOOK_UP[1])));
      tgt.lerp(rig.marker.position, w(LOOK_UP[0], LOOK_UP[1]));
      look.lerp(tgt, dt > 0 ? 1 - Math.exp(-dt * 3) : 1);
      camera.fov = THREE.MathUtils.lerp(fov0, 30, w(ZOOM[0], ZOOM[1]) * (1 - w(LOOK_UP[0], LOOK_UP[1])));
      camera.updateProjectionMatrix();
      const pos = P.clone().addScaledVector(dir, -BACK + 1.5 * w(5.5, FREEZE)).setY(P.y + EYE);
      const ret = w(LIGHTS[0] + 1, END);
      placeCamera(pos.lerp(rest.pos, ret), look.clone().lerp(rest.look, ret));

      // Sous-titres : ARIA, puis la voix de la pub.
      // Réplique suivante : à son heure, mais jamais sur la voix d'avant (une prise plus longue que prévu
      // décale la suite au lieu de se faire couper).
      const next = LINES[cur + 1];
      if (next && t >= next.start && t >= curEnd && t < FREEZE && dt > 0) {
        cur++;
        const buf = voices[next.id];
        curEnd = buf ? t + buf.duration + 0.25 : next.end;
        say(next.id);
      }
      let line = null;
      if (t >= 0.8 && t < 5.5) line = ['aria', ARIA.opening];
      else if (cur >= 0 && t < Math.max(curEnd, LINES[cur].end) && t < FREEZE) line = ['', LINES[cur].text];
      const key = line ? line[1] : '';
      if (key !== shown) {
        shown = key;
        ui.style.opacity = line ? '1' : '0';
        if (line) { voiceWho.textContent = line[0] ? T.speakers[line[0]] : ''; voice.textContent = line[1]; }
      }
    },
    end() {
      camera.far = far0; camera.fov = fov0;
      camera.updateProjectionMatrix();
      scene.remove(screen);
      screen.geometry.dispose(); screen.material.dispose(); tex.dispose();
      rig.floor.uSeanceGlow.value = 0;
      rig.starMat.opacity = 0.9;
      rig.ballMat.emissiveIntensity = 0.12;
      for (const b of rig.nodes) b.material.emissiveIntensity = 0.12;
      rig.marker.visible = true;
      rig.marker.userData.lock = 0;
      for (const o of order) {
        o.p.group.visible = true;
        o.p.group.scale.setScalar(1);
        o.p.sphere.material.emissive.copy(o.em0);
        o.p.sphere.material.emissiveIntensity = o.ei0;
      }
      ui.remove();
      try { speaking?.stop(); } catch (_) {}
      // Échap : fondu plus court. Interrompue par un changement de niveau : rien ne doit repartir.
      if (isLevelLoading()) { faded = true; stopSeanceMusic(); } else crossfade(2);
      triggerMonologue(MONOLOGUES.l2_arrival, 'l2_arrival');
    },
  });
}
