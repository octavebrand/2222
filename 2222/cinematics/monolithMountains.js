// Flash du passé à la stèle de la montagne (« SECTEUR 4 — EAU POTABLE JUSQU'AU 15 »). Idée de l'utilisateur,
// validée sur la planche jouable du 14/11 : une jolie source de montagne en plein cadre ; on recule, c'est un
// panneau publicitaire pour de l'eau industrielle, planté dans la montagne desséchée. Un seul plan, comme
// l'océan :
//   A. la vue du joueur grésille, la musique s'étouffe, coupe dans le glitch ;
//   B. la source en plein cadre (scène à part rendue sur l'écran, cinematics/sourceAd.js), son plein et
//      proche ; la pub s'écrit par-dessus (marque, bouteille, slogan, petites lignes) ;
//   C. l'image se déchire une fraction de seconde (c'est un écran), puis un long recul : le cadre, le mât, la
//      passerelle, puis la montagne cuite, les arbres morts, la borne allumée (« AUJOURD'HUI : 15 ») ; la
//      source ne s'entend plus que par les haut-parleurs, le vent monte. Un scaphandre passe avec son chien et
//      un bidon vide, s'arrête sous la pub, lève la tête, secoue le bidon, repart ;
//   D. l'écran coupe, la pub recommence ; le monde clignote vers le présent : la même pente, verte, sous la
//      pluie, plus de panneau ; on s'y attarde, puis la caméra rentre vers la sonde.
// Le panneau est posé au déclenchement d'après la stèle (même disposition que la planche : stèle 31 m devant
// lui, décalée de 5 m ; caméra finale 25 m derrière la stèle), sur l'azimut le plus plat d'où le relief ne
// cache pas l'écran. Le niveau fournit setPast(on) (terrain sec, arbres morts, vie et PNJ masqués, pluie
// suspendue, borne masquée). Sons : cine-pub-jingle, cine-pub-coupure, cine-secheresse-vent (+ glitch et
// retour des autres flashs) ; la source et ses oiseaux sont synthétisés, filtrés en haut-parleur au recul.
import * as THREE from 'three';
import { scene, camera, renderer } from '../world.js';
import { skyMat, ambLight, hemiLight, sun, clouds } from '../sky.js';
import { getPlayer } from '../player.js';
import { stashPortals } from '../portals.js';
import { playTone, playNoise, playSfxOr, getSfxContext } from '../audio/sfx.js';
import { audioManager } from '../audio/AudioManager.js';
import { triggerMonologue } from '../monologue.js';
import { MONOLOGUES, SOURCE_PUB } from '../dialogues.js';
import { makeFolkKit, animateWalk } from './pastFolk.js';
import { makeSpring, makeAdLayer, makeBillboard, makePastStele, SCR_Y, SCR_W, SCR_H } from './sourceAd.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';

const CUT = 1.4, TEAR = CUT + 6.0, TEAR_END = TEAR + 0.35, PULL0 = CUT + 6.6, PULL1 = CUT + 16.4;
const LOOP_OFF = CUT + 17.25, LOOP = CUT + 17.4, FLIP1 = CUT + 18.8;
const WALK0 = CUT + 10.4, STOP0 = CUT + 14.4, STOP1 = CUT + 16.2, SHAKE0 = CUT + 15.1, SHAKE1 = CUT + 15.9;
// Instants où le monde bascule au retour (présent sur les indices pairs) : le clignotement des autres flashs.
const UNFLIPS = [0, 0.12, 0.35, 0.45, 0.75, 0.86, 1.2].map(f => FLIP1 + f), BACK = UNFLIPS[UNFLIPS.length - 1];
const OUT0 = BACK + 1.8, END = OUT0 + 3.6;
const PAST_SKY = { top: new THREE.Color(0x8FB0C8), mid: new THREE.Color(0xD9CBA4), bot: new THREE.Color(0xF2E3BF) };
const PAST_FOG = new THREE.Color(0xE6D6B0), PAST_AMB = new THREE.Color(0xFFE8C0);
const FOV_PULL = 46;

// Repère de la planche : x à droite vu de la caméra, z de l'écran vers la caméra, pied du panneau en (0, 0),
// stèle en (5, zS). Le relief de la montagne est accidenté : on essaie chaque azimut, la planche et son miroir,
// trois reculs, et on garde le plus plat d'où l'écran, la stèle et le passant se voient, sans arbre ni tour
// (obstacles : { x, z, r, obj? } du niveau) devant la caméra. Les feuillages qui restent dans l'axe sont masqués
// le temps du flash (obj), sinon le présent du plan large n'est qu'un mur d'arbres.
function pickSite(S, H, obstacles) {
  let best = null;
  const hits = (x, z, m, set) => { for (const o of obstacles) if (Math.hypot(o.x - x, o.z - z) < o.r + m) set.add(o); };
  for (let k = 0; k < 48; k++) for (const side of [1, -1]) for (const zS of [26, 31, 36]) {
    const a = k / 48 * Math.PI * 2;
    const f = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), r = new THREE.Vector3(f.z * side, 0, -f.x * side);
    const at = (x, z) => new THREE.Vector3(S.x + r.x * (x - 5) + f.x * (z - zS), 0, S.z + r.z * (x - 5) + f.z * (z - zS));
    const B = at(0, 0), P1 = at(-4.5, zS + 25);
    if (Math.hypot(B.x, B.z) > 60 || Math.hypot(P1.x, P1.z) > 62) continue;
    const by = H(B.x, B.z);
    let lo = Infinity, hi = -Infinity;
    for (const [dx, dz] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) { const y = H(B.x + dx, B.z + dz); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const eye = new THREE.Vector3(P1.x, H(P1.x, P1.z) + 2.8, P1.z);
    const F = at(-2, zS - 3);
    const targets = [[B.x, by + SCR_Y, B.z], [B.x, by + SCR_Y - SCR_H / 2, B.z], [B.x + r.x * 7, by + SCR_Y, B.z + r.z * 7],
      [B.x - r.x * 7, by + SCR_Y, B.z - r.z * 7], [S.x, S.y + 2.5, S.z], [F.x, H(F.x, F.z) + 1.5, F.z]];
    let clear = Infinity;
    const blockers = new Set();
    for (const [tx, ty, tz] of targets) for (let s = 0.04; s < 0.96; s += 0.03) {
      const x = eye.x + (tx - eye.x) * s, z = eye.z + (tz - eye.z) * s;
      clear = Math.min(clear, eye.y + (ty - eye.y) * s - H(x, z));
      if (s < 0.9) hits(x, z, 0.5, blockers);
    }
    hits(P1.x, P1.z, 4, blockers);
    const score = (hi - lo) + Math.abs(eye.y - 2.8 - by) * 0.4 + Math.max(0, 6 - clear) * 0.5
      + (clear < 1 ? 100 : 0) + blockers.size * 6 + [...blockers].filter(o => !o.obj).length * 60;
    if (!best || score < best.score) best = { score, f, r, at, zS, by, foot: lo - by - 0.5, hide: [...blockers].map(o => o.obj).filter(Boolean) };
  }
  return best;
}

// Sons de la source : eau et oiseaux passent par un « haut-parleur » (passe-haut et passe-bas qui se
// resserrent avec le recul) ; vent synthétisé si le fichier manque.
function makeSourceSound() {
  const ctx = getSfxContext();
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const noise = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
  const out = ctx.createGain(); out.gain.value = 0.7; out.connect(ctx.destination);
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 20;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000;
  const ad = ctx.createGain(); ad.gain.value = 0;
  hp.connect(lp).connect(ad).connect(out);
  const water = ctx.createBiquadFilter(); water.type = 'bandpass'; water.frequency.value = 900; water.Q.value = 0.6;
  const wG = ctx.createGain(); wG.gain.value = 0.5;
  const srcs = [noise(), noise()];
  srcs[0].connect(water).connect(wG).connect(hp);
  const wind = ctx.createBiquadFilter(); wind.type = 'lowpass'; wind.frequency.value = 380;
  const windG = ctx.createGain(); windG.gain.value = 0;
  srcs[1].connect(wind).connect(windG).connect(out);
  let synthWind = false;
  const set = (p, v) => p.setTargetAtTime(v, ctx.currentTime, 0.06);
  return {
    hp,
    useSynthWind() { synthWind = true; },
    // ad : volume de la source ; u : avancée du recul (0 = plein cadre, 1 = plan large)
    mix(adLevel, u, windLevel) {
      set(ad.gain, adLevel); set(hp.frequency, 20 + 680 * u); set(lp.frequency, 18000 + (2800 - 18000) * u);
      set(windG.gain, synthWind ? windLevel : 0);
    },
    chirp() {
      const t0 = ctx.currentTime, f = 2600 + Math.random() * 1600;
      for (const [at, k, v] of [[0, 1, 0.05], [0.1, 1.1, 0.04]]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(f * k, t0 + at); o.frequency.exponentialRampToValueAtTime(f * k * 1.45, t0 + at + 0.07);
        g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(v, t0 + at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.08);
        o.connect(g).connect(hp); o.start(t0 + at); o.stop(t0 + at + 0.1);
      }
    },
    jingle() {
      const t0 = ctx.currentTime;
      [659.3, 784, 987.8, 1318.5].forEach((f, i) => {
        for (const [type, k, v, dur] of [['triangle', 1, 0.09, 0.5], ['sine', 0.5, 0.05, 0.6]]) {
          const o = ctx.createOscillator(), g = ctx.createGain(), at = t0 + i * 0.13;
          o.type = type; o.frequency.value = f * k;
          g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
          o.connect(g).connect(hp); o.start(at); o.stop(at + dur + 0.05);
        }
      });
    },
    stop() {
      const n = ctx.currentTime;
      out.gain.cancelScheduledValues(n); out.gain.setValueAtTime(out.gain.value, n); out.gain.linearRampToValueAtTime(0, n + 0.4);
      for (const s of srcs) try { s.stop(n + 0.45); } catch {}
    },
  };
}

export function queueMountainsMonolith({ monolith, setPast, heightFn: H, obstacles = [] }) {
  let rest, fov0, saved, overlay, site, spring, adLayer, board, pastStele, folk, dog, dust, snd, past = false;
  let P0, PC, P1, L0, L1, fx = [], nextChirp = 0, stashed = false;
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3();
  const add = o => { scene.add(o); fx.push(o); return o; };
  const stash = on => { if (stashed !== on) { stashed = on; stashPortals(on); } };
  const walkX = t => t < WALK0 ? -6.2 : t < STOP0 ? -6.2 + 5.4 * (t - WALK0) / (STOP0 - WALK0) : t < STOP1 ? -0.8 : -0.8 + (t - STOP1) * 1.35;

  function setPastState(on) {
    if (past === on) return;
    past = on;
    setPast(on);
    if (!on) for (const o of site.hide) o.visible = false;
    for (const o of fx) o.visible = on;
    getPlayer().visible = !on; // la sonde n'était pas là
    for (const c of clouds) c.visible = !on;
  }
  function glitch(level) {
    overlay.style.opacity = level ? String(Math.min(1, level * (0.5 + Math.random() * 0.5))) : '0';
    overlay.style.transform = level ? `translate(${(Math.random() - 0.5) * 30 * level}px, ${(Math.random() - 0.5) * 8 * level}px)` : 'none';
    overlay.style.filter = level ? `hue-rotate(${Math.random() * 360}deg)` : 'none';
  }
  const ground = p => p.setY(H(p.x, p.z));

  queueCinematic({
    key: 'monolithe-mountains', duration: END, replay: true,
    start(r) {
      rest = r;
      fov0 = camera.fov;
      saved = { near: scene.fog.near, far: scene.fog.far };
      const S = monolith.position;
      site = pickSite(S, H, obstacles);
      if (!site) return false;
      const { at, zS, by, f, r: right } = site;
      const B = at(0, 0).setY(by);

      spring = makeSpring();
      adLayer = makeAdLayer(SOURCE_PUB);
      board = makeBillboard(spring.texture, adLayer.texture, site.foot);
      board.g.position.copy(B);
      board.g.rotation.y = Math.atan2(f.x, f.z);
      add(board.g);

      pastStele = makePastStele(SOURCE_PUB);
      pastStele.g.position.copy(S);
      const P1g = at(-4.5, zS + 25);
      pastStele.g.rotation.y = Math.atan2(P1g.x - S.x, P1g.z - S.z);
      add(pastStele.g);

      // Le passant : la tête sur un pivot (pour lever les yeux vers la pub), un bidon vide dans la main droite.
      const kit = makeFolkKit();
      folk = kit.person({ scale: 1 });
      const neck = new THREE.Group(); neck.position.y = 1.72;
      for (const m of [folk.g.children[1], folk.g.children[2]]) { m.position.y -= 1.72; neck.add(m); }
      folk.g.add(neck); folk.neck = neck;
      const can = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.14).translate(0, -0.19, 0), new THREE.MeshPhongMaterial({ color: 0xA8442E, flatShading: true }));
      can.position.set(0, -0.6, 0.02); folk.arms[1].add(can);
      dog = kit.dog();
      add(folk.g); add(dog.g);

      const DN = 500, seeds = Array.from({ length: DN }, () => [Math.random() * 90 - 45, Math.random() * 4, 10 + Math.random() * 60, 0.5 + Math.random()]);
      const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DN * 3), 3));
      dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xD9C49A, size: 0.12, transparent: true, opacity: 0.7, depthWrite: false }));
      dust.frustumCulled = false; dust.userData.seeds = seeds;
      add(dust);
      for (const o of fx) o.visible = false;

      // Plein cadre : l'écran couvre toute l'image, quel que soit le format de la fenêtre.
      const tan = Math.tan(THREE.MathUtils.degToRad(40) / 2);
      const d0 = Math.min((SCR_H / 2) * 0.97 / tan, (SCR_W / 2) * 0.97 / (tan * camera.aspect));
      L0 = B.clone().setY(by + SCR_Y);
      P0 = L0.clone().addScaledVector(f, d0);
      PC = at(-1.5, zS + 2).setY(by + 12.6);
      P1 = ground(P1g); P1.y += 2.8;
      L1 = B.clone().addScaledVector(right, 1.5).setY(by + 7.5);

      overlay = document.createElement('div');
      Object.assign(overlay.style, { position: 'fixed', inset: '0', zIndex: '9000', pointerEvents: 'none', opacity: '0',
        mixBlendMode: 'screen',
        background: 'repeating-linear-gradient(0deg, rgba(255,255,255,.09) 0 1px, transparent 1px 3px), linear-gradient(90deg, rgba(255,0,60,.22), transparent 25%, transparent 75%, rgba(0,200,255,.22))' });
      document.body.appendChild(overlay);

      snd = makeSourceSound();
      triggerMonologue(MONOLOGUES.l3_archive_debut);
      audioManager.setMuffle(1, 2.5);
      playSfxOr('cine-monolithe-glitch', () => playNoise(2500, { dur: 1.2, vol: 0.09, q: 3 }));
    },
    update(t, dt) {
      const crossed = a => t - dt < a && t >= a;
      stash(t < END - 0.5);
      setPastState(t >= CUT && UNFLIPS.filter(f => t >= f).length % 2 === 0);
      const screenOff = t >= LOOP_OFF && t < LOOP;
      const ta = t >= LOOP ? t - LOOP : Math.max(0, t - CUT);

      if (crossed(CUT) || UNFLIPS.some(f => crossed(f))) playSfxOr('cine-monolithe-glitch', () => playNoise(2500, { dur: 0.3, vol: 0.08, q: 3 }));
      if (crossed(CUT + 3.6)) playSfxOr('cine-pub-jingle', () => snd.jingle());
      if (crossed(TEAR)) playSfxOr('cine-pub-coupure', () => playTone(110, { type: 'square', dur: 0.3, vol: 0.08 }));
      if (crossed(PULL0)) playSfxOr('cine-secheresse-vent', () => snd.useSynthWind());
      if (crossed(LOOP_OFF)) playTone(70, { type: 'sine', dur: 0.2, vol: 0.2 });
      if (crossed(BACK)) {
        playSfxOr('cine-monolithe-retour', () => playNoise(600, { dur: 1.4, vol: 0.08, to: 200, q: 1 }));
        audioManager.setMuffle(0, 2.5);
      }
      const u = easeInOut(phase(t, PULL0, PULL1));
      snd.mix(past && !screenOff ? 1 - 0.62 * u : 0, u, past ? 0.03 + 0.17 * u : 0);
      if (past && !screenOff && dt > 0 && t >= nextChirp) { snd.chirp(); nextChirp = t + 0.35 + Math.random() * 0.9; }

      if (past) {
        skyMat.uniforms.topColor.value.copy(PAST_SKY.top);
        skyMat.uniforms.midColor.value.copy(PAST_SKY.mid);
        skyMat.uniforms.botColor.value.copy(PAST_SKY.bot);
        scene.fog.color.copy(PAST_FOG);
        scene.fog.near = 70; scene.fog.far = 340;
        renderer.setClearColor(PAST_FOG);
        ambLight.color.lerp(PAST_AMB, 0.6);
        ambLight.intensity = Math.max(ambLight.intensity, 0.55);
        hemiLight.color.set(0xFFF1D6); hemiLight.groundColor.set(0x8A7050); hemiLight.intensity = 0.75;
        sun.color.set(0xFFF0D0); sun.intensity = Math.max(sun.intensity, 1.4);

        spring.update(ta);
        spring.render(renderer);
        adLayer.draw(ta);
        const tear = t >= TEAR && t < TEAR_END ? 1 : 0, U = board.screenMat.uniforms;
        U.tear.value = tear; U.tt.value = t; U.black.value = screenOff ? 1 : 0;
        U.rows.value = THREE.MathUtils.smoothstep(t, PULL0 - 0.6, PULL0 + 1.5);
        board.overlay.visible = !screenOff && !(tear && Math.random() < 0.4);
        board.overlay.position.x = tear ? (Math.random() - 0.5) * 0.5 : 0;
        pastStele.draw(Math.sin(t * 5) > -0.2);

        // le passant et son chien
        const x = walkX(t), walking = t < STOP0 || t >= STOP1, fp = ground(site.at(x, site.zS - 3));
        folk.g.position.copy(fp);
        if (walking) folk.g.position.y += Math.abs(Math.sin(t * 6.5)) * 0.04;
        const turn = THREE.MathUtils.smoothstep(t, STOP0, STOP0 + 0.5) - THREE.MathUtils.smoothstep(t, STOP1 - 0.4, STOP1);
        const yWalk = Math.atan2(site.r.x, site.r.z), yStop = Math.atan2(-site.f.x, -site.f.z);
        folk.g.rotation.y = yWalk + Math.atan2(Math.sin(yStop - yWalk), Math.cos(yStop - yWalk)) * turn;
        animateWalk(folk, t * 6.5, walking);
        const shake = t > SHAKE0 && t < SHAKE1;
        if (shake) folk.arms[1].rotation.x = -0.95 + Math.sin(t * 24) * 0.28;
        folk.neck.rotation.x = -0.5 * THREE.MathUtils.smoothstep(t, STOP0 + 0.3, STOP0 + 0.9) * (1 - THREE.MathUtils.smoothstep(t, SHAKE0 - 0.1, SHAKE0 + 0.2)) - (shake ? 0.25 : 0);
        dog.g.position.copy(ground(site.at(walkX(t - 0.5) - 1.1, site.zS - 2.3)));
        dog.g.rotation.y = yWalk;
        animateWalk(dog, t * 11, walking);

        const seeds = dust.userData.seeds, p = dust.geometry.attributes.position.array;
        seeds.forEach(([x0, y0, z0, s], i) => {
          const q = site.at(((x0 + t * s * 1.6 + 45) % 90) - 45, z0 - 31 + site.zS);
          p[i * 3] = q.x; p[i * 3 + 1] = H(q.x, q.z) + y0 + Math.sin(t + i) * 0.2; p[i * 3 + 2] = q.z;
        });
        dust.geometry.attributes.position.needsUpdate = true;
      } else {
        scene.fog.near = saved.near; scene.fog.far = saved.far;
      }

      const glow = (a, b, k = 1) => t >= a && t < b ? k : 0;
      glitch(Math.max(t >= CUT - 0.7 && t < CUT ? 0.5 + 0.5 * phase(t, CUT - 0.7, CUT) : 0, glow(CUT, CUT + 0.25, 0.7), glow(FLIP1, BACK, 0.9)));

      let fov = fov0;
      if (t < CUT) {                                   // la vue du joueur, qui grésille
        pos.copy(rest.pos); tgt.copy(rest.look);
      } else if (t < PULL0) {                          // la source en plein cadre
        pos.copy(P0); tgt.copy(L0); fov = 40;
      } else if (t < PULL1) {                          // le long recul
        const m = 1 - u;
        pos.set(m * m * P0.x + 2 * m * u * PC.x + u * u * P1.x, m * m * P0.y + 2 * m * u * PC.y + u * u * P1.y, m * m * P0.z + 2 * m * u * PC.z + u * u * P1.z);
        tgt.lerpVectors(L0, L1, u);
        fov = 40 + (FOV_PULL - 40) * u;
      } else if (t < OUT0) {                           // plan large, au passé puis au présent
        pos.copy(P1); tgt.copy(L1); fov = FOV_PULL;
      } else {                                         // la caméra rentre vers la sonde
        const k = easeInOut(phase(t, OUT0, END));
        pos.lerpVectors(P1, rest.pos, k);
        pos.y += Math.sin(Math.PI * k) * 10;   // par-dessus le relief, pas à travers
        tgt.lerpVectors(L1, rest.look, k);
        fov = FOV_PULL + (fov0 - FOV_PULL) * k;
      }
      camera.fov = fov;
      camera.updateProjectionMatrix();
      if (t >= PULL0) pos.y = Math.max(pos.y, H(pos.x, pos.z) + 0.7);
      placeCamera(pos, tgt);
    },
    end() {
      stash(false);
      setPastState(false);
      for (const o of site?.hide ?? []) o.visible = true;
      getPlayer().visible = true;
      scene.fog.near = saved.near;
      scene.fog.far = saved.far;
      camera.fov = fov0;
      camera.updateProjectionMatrix();
      audioManager.setMuffle(0, 1.5);
      snd?.stop();
      for (const o of fx) { scene.remove(o); o.traverse(c => { c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose(); }); }
      fx = [];
      spring?.dispose();
      overlay?.remove();
      triggerMonologue(MONOLOGUES.l3_archive_fin);
    },
  });
}
