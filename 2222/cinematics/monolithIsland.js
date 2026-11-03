// Flash du passé à la stèle de l'île (« EVACUATION DEFINITIVE - DERNIERS DEPARTS LE 13 »). v3, après
// brainstorm avec l'utilisateur (29/10) et planche de cadrages : l'île était à l'image du monde de son
// époque, ni accueillante ni saine, et elle brûle ; un hélico évacue les derniers habitants. Références :
// l'ouverture d'Apocalypse Now (l'hélico traverse un ciel enfumé devant la jungle en flammes), le dernier
// regard par la porte ouverte (Saïgon, 1975) ; l'hélico est celui du mode de tir (units.js, makeHeli).
//   A. l'image grésille, la musique s'étouffe, coupe dans le glitch (pas de gros plan d'ouverture sur la stèle) ;
//   B. UN SEUL CADRE jusqu'à l'embarquement (retour de l'utilisateur : « on change très vite de cadrage, je préfère le
//      premier ») : loin sur la plage, un bout d'horizon, la pente de l'île, la stèle au bord du cadre ; au présent
//      c'est vide. Le monde clignote vers le passé : fumée noire, feu partout sur l'île ; un habitant de dos, en amorce
//      au bord du cadre, regarde, immobile, l'hélico arriver tout petit au loin dans la fumée (plan A de la planche,
//      ouverture d'Apocalypse Now), et l'hélico grossit jusqu'à se poser ; (containers et foule sur la plage
//      essayés puis retirés : « ça ne marche pas », 29/10)
//   C. coupe dans le glitch sur la porte de l'hélico (le dernier regard, Saïgon) : on embarque, il s'élève en vibrant,
//      l'île entière apparaît en contrebas, en feu, et rapetisse ;
//   D. au plus haut, le monde clignote vers le présent : le même plan, l'île verte et calme, plus de cadre de porte ;
//      on s'y attarde ; la caméra redescend vers la sonde.
// Le niveau (levels/island.js) fournit setPast(on) : il masque la vie, teint terrain et mer. Tout le reste
// (hélico, habitant, feux, fumées, brume) n'existe que dans le flash, construit au début et
// libéré à la fin. Sons : emplacements cine-evac-pales / -incendie, cine-contamination-bourdon (+ glitch et
// retour de la forêt).
import * as THREE from 'three';
import { scene, camera, renderer } from '../world.js';
import { activeHeightFn as H } from '../levelManager.js';
import { skyMat, ambLight, clouds } from '../sky.js';
import { getPlayer } from '../player.js';
import { stashPortals } from '../portals.js';
import { playTone, playNoise, playSfxOr } from '../audio/sfx.js';
import { audioManager } from '../audio/AudioManager.js';
import { triggerMonologue } from '../monologue.js';
import { MONOLOGUES } from '../dialogues.js';
import { makeFolkKit } from './pastFolk.js';
import { makeHeli } from '../minigames/islandShooter/units.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';

const CUT0 = 0.5, FLIP0 = 2.2, HELI0 = 3.6, LAND = 9.4, CUT2 = 9.8, LIFT0 = 12.0, FLIP1 = 17.4, TOP = 18.4, OUT_CUT = 20.8, END = 24.6;
// Instants où le monde bascule pendant le clignotement (passé sur les indices pairs) ; mêmes instants relatifs au retour.
const BLINK = [0, 0.12, 0.35, 0.45, 0.75, 0.86, 1.2];
const FLIPS = BLINK.map(f => FLIP0 + f), UNFLIPS = BLINK.map(f => FLIP1 + f);
const PAST_T = FLIPS[FLIPS.length - 1], BACK = UNFLIPS[UNFLIPS.length - 1];
const PAST_SKY = { top: new THREE.Color(0x6E7058), mid: new THREE.Color(0xA39A72), bot: new THREE.Color(0xC9A86F) };
const PAST_FOG = new THREE.Color(0x938A6C), PAST_AMB = new THREE.Color(0xD6C294);
const FOV_S1 = 30, FOV_C0 = 55, FOV_C1 = 62, HELI_SCALE = 2.2;

const tex = (draw, size = 128) => {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  return new THREE.CanvasTexture(c);
};
const softTex = () => tex((x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
}, 64);
// L'encadrement de la porte de l'hélico, par-dessus l'image : le cadre est noir, l'ouverture claire.
const DOOR_SVG = `<svg viewBox="0 0 160 90" preserveAspectRatio="none" width="100%" height="100%">
  <path fill-rule="evenodd" fill="#0C0E09" d="M0 0H160V90H0z M10 7H126Q148 7 148 28V76H10z"/>
  <rect x="0" y="76" width="160" height="14" fill="#171A11"/><rect x="0" y="75" width="160" height="1.2" fill="#2C3022"/>
  <path d="M126 7Q148 7 148 28" fill="none" stroke="#232719" stroke-width="2"/>
  <rect x="146" y="28" width="14" height="48" fill="#0C0E09"/></svg>`;

export function queueIslandMonolith({ monolith, site, setPast, waterY }) {
  let rest, mono, d, side, saved, overlay, door, decor, fov0, past = false, siteC, out, hdg, kit;
  let pEnd, c1, c1e, t1, fA, rA, L, S0, Cb, P2, aim, tC0, isl;
  let fx = [], crowd = [], steam, smoke, smoke2, ambient, fireBig, fireMid, fireSmall, heli, chop = 0, synthChop = false;
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), hp = new THREE.Vector3(), hp2 = new THREE.Vector3();
  const add = o => { scene.add(o); fx.push(o); return o; };
  // Un portail dans le plan large ruinerait le passé (ils ne respectent pas le couloir réservé) : masqués le temps du flash.
  let stashed = false;
  const stash = on => { if (stashed !== on) { stashed = on; stashPortals(on); } };
  // Position sur la plage : u le long de la côte, v vers la mer.
  const at = (u, v) => new THREE.Vector3(siteC.x + hdg.x * u + out.x * v, 0, siteC.z + hdg.z * u + out.z * v);
  const onGround = p => p.setY(H(p.x, p.z));

  function setPastState(on) {
    if (past === on) return;
    past = on;
    setPast(on);
    decor.visible = on;
    getPlayer().visible = !on; // l'observatrice n'était pas là
    for (const c of clouds) c.visible = !on;
  }
  function glitch(level) {
    overlay.style.opacity = level ? String(Math.min(1, level * (0.5 + Math.random() * 0.5))) : '0';
    overlay.style.transform = level ? `translate(${(Math.random() - 0.5) * 30 * level}px, ${(Math.random() - 0.5) * 8 * level}px)` : 'none';
    overlay.style.filter = level ? `hue-rotate(${Math.random() * 360}deg)` : 'none';
  }
  // Un point de mer devant le parc, de part et d'autre.
  const seaPoint = () => {
    for (let i = 0; i < 60; i++) {
      const a = 6 + Math.random() * 40, l = (Math.random() - 0.5) * 80;
      const x = siteC.x + out.x * a + hdg.x * l, z = siteC.z + out.z * a + hdg.z * l;
      if (H(x, z) < -0.6) return [x, z];
    }
    return [siteC.x + out.x * 30, siteC.z + out.z * 30];
  };
  // Un nuage de points qui monte du sol et se fond dans la brume en haut (la couleur rejoint celle du
  // brouillard : pas de pop au bouclage). bases : [[x, z, phase, vitesse, y0]...].
  const makeSmoke = (bases, { size, color, opacity, height, spread = 4 }) => {
    const n = bases.length, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ map: softTex(), size, vertexColors: true, transparent: true, opacity,
      depthWrite: false }));
    p.frustumCulled = false;
    p.renderOrder = 3;   // l'eau transparente est triée à l'origine du monde, comme ceci : après elle
    return { p, bases, base: new THREE.Color(color), height, spread, n };
  };
  const stepSmoke = (s, t) => {
    const pa = s.p.geometry.attributes.position.array, ca = s.p.geometry.attributes.color.array;
    for (let i = 0; i < s.n; i++) {
      const [bx, bz, ph, sp, y0] = s.bases[i], f = (ph + t * sp) % 1, w = 1 + f * s.spread;
      pa[i * 3] = bx + Math.sin(t * 0.3 + ph * 9) * w + side.x * f * 8;
      pa[i * 3 + 1] = y0 + f * s.height;
      pa[i * 3 + 2] = bz + Math.cos(t * 0.27 + ph * 7) * w + side.z * f * 8;
      const k = f * f * f;
      ca[i * 3] = s.base.r + (PAST_FOG.r - s.base.r) * k; ca[i * 3 + 1] = s.base.g + (PAST_FOG.g - s.base.g) * k; ca[i * 3 + 2] = s.base.b + (PAST_FOG.b - s.base.b) * k;
    }
    s.p.geometry.attributes.position.needsUpdate = true; s.p.geometry.attributes.color.needsUpdate = true;
  };

  queueCinematic({
    key: 'monolithe-island', duration: END, replay: true,
    start(r) {
      rest = r;
      fov0 = camera.fov;
      const pp = getPlayer().position;
      mono = monolith.position.clone();
      d = new THREE.Vector3(mono.x - pp.x, 0, mono.z - pp.z);
      if (d.lengthSq() < 0.01) d.set(0, 0, -1);
      d.normalize();
      side = new THREE.Vector3(-d.z, 0, d.x);
      saved = { near: scene.fog.near, far: scene.fog.far };

      hdg = site.hdg;
      out = new THREE.Vector3(site.x, 0, site.z).normalize();
      siteC = new THREE.Vector3(site.x, H(site.x, site.z), site.z);
      decor = new THREE.Group();
      add(decor).visible = false;

      // L'île brûle : beaucoup de foyers sur les pentes et au bord du cratère (trois nuages de points additifs, un halo
      // large, des flammes empilées et un cœur vif, qui palpitent) et une quarantaine de colonnes de fumée noire et
      // grise qui s'élargissent. Pas de PointLight (le niveau en a déjà assez).
      const spots = [], Lc = at(2, 0);
      for (let i = 0; i < 2400 && spots.length < 200; i++) {
        const a = Math.random() * 6.283, rr = 12 + Math.random() * 92, x = Math.cos(a) * rr, z = Math.sin(a) * rr - 20, h = H(x, z);
        if (h > 1.2 && h < 48 && Math.hypot(x - Lc.x, z - Lc.z) > 12 && Math.hypot(x - siteC.x, z - siteC.z) > 9) spots.push([x, z, h]);
      }
      for (let i = 0; i < 34; i++) { const a = Math.random() * 6.283, x = Math.cos(a) * (14 + Math.random() * 10), z = -45 + Math.sin(a) * (14 + Math.random() * 10); spots.push([x, z, H(x, z)]); }
      const firePts = (size, color, opacity, ys) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spots.flatMap(([x, z, h]) => ys.flatMap(y => [x, h + y, z]))), 3));
        const p = new THREE.Points(g, new THREE.PointsMaterial({ map: softTex(), size, color, transparent: true, opacity, depthWrite: false,
          blending: THREE.AdditiveBlending }));
        p.frustumCulled = false; p.renderOrder = 4;
        return p;
      };
      fireBig = firePts(32, 0xFF5A14, 0.5, [1.5]); fireMid = firePts(15, 0xFF9A33, 0.75, [1.5, 3.8, 6.2]); fireSmall = firePts(7, 0xFFE08A, 0.95, [1.3, 3]);
      const cols = spots.filter((_, i) => i % 5 === 0).slice(0, 40);
      const column = list => list.flatMap(([x, z, h]) => Array.from({ length: 36 }, (_, i) => [x, z, i / 36 + Math.random() * 0.02, 0.03 + Math.random() * 0.012, h + 1.5]));
      smoke = makeSmoke(column(cols.filter((_, i) => i % 2 === 0)), { size: 34, color: 0x1D1D19, opacity: 0.82, height: 100, spread: 9 });
      smoke2 = makeSmoke(column(cols.filter((_, i) => i % 2 === 1)), { size: 34, color: 0x5E5D52, opacity: 0.7, height: 100, spread: 9 });
      // Fumée noire ambiante : des paquets sombres qui dérivent partout dans l'air, sur l'île comme sur la mer, à toutes les hauteurs.
      ambient = makeSmoke(Array.from({ length: 900 }, () => {
        const x = siteC.x * 0.5 + (Math.random() - 0.5) * 230, z = siteC.z * 0.3 + (Math.random() - 0.5) * 230;
        return [x, z, Math.random(), 0.012 + Math.random() * 0.02, Math.max(H(x, z), waterY) + 0.5];
      }), { size: 70, color: 0x23221D, opacity: 0.2, height: 38, spread: 8 });
      // Brume basse sur la mer devant la plage.
      steam = makeSmoke(Array.from({ length: 200 }, () => [...seaPoint(), Math.random(), 0.04 + Math.random() * 0.05, waterY + 0.25]),
        { size: 14, color: 0xA9B070, opacity: 0.45, height: 4 });
      decor.add(fireBig, fireMid, fireSmall, smoke.p, smoke2.p, ambient.p, steam.p);

      // L'hélico du mode de tir : il arrive de très loin à gauche, petit dans la fumée, descend devant la pente de l'île et
      // se pose en L (courbe de Bézier) ; il ne se montre que pendant le plan A, ensuite la caméra est à son bord.
      // Un seul cadre jusqu'à l'embarquement (retour de l'utilisateur : « on change très vite de cadrage, je préfère le premier
      // cadre ») : loin sur la plage, un bout d'horizon à gauche, la pente de l'île à droite, l'habitant en amorce.
      c1 = onGround(at(-52, 9)); c1.y += 2.4;
      t1 = at(8, -22); t1.y = c1.y + 3.5;
      c1e = c1.clone().lerp(t1, 0.03);
      L = onGround(at(2, 0));
      fA = new THREE.Vector3(t1.x - c1.x, 0, t1.z - c1.z).normalize();
      rA = new THREE.Vector3(-fA.z, 0, fA.x);
      S0 = at(150, 0); S0.y = siteC.y + 24;
      Cb = c1.clone().addScaledVector(fA, 85).addScaledVector(rA, -22); Cb.y = siteC.y + 12;
      P2 = L.clone(); P2.y += 1.9 * HELI_SCALE;
      heli = makeHeli();
      heli.body.scale.setScalar(HELI_SCALE);
      heli.body.rotation.order = 'YXZ';
      heli.body.visible = false;
      decor.add(heli.body);
      aim = t1.clone();
      // Plan C : la porte regarde l'île ; en montant, le regard glisse vers le cratère.
      tC0 = L.clone().addScaledVector(out, -40).setY(L.y + 6);
      isl = new THREE.Vector3(0, 14, -22);

      // Un habitant en amorce, de dos au bord du cadre, immobile, qui regarde l'hélico arriver.
      kit = makeFolkKit();
      const f = kit.person({ scale: 1.0, bag: true });
      const fp = c1.clone().addScaledVector(fA, 9.5).addScaledVector(rA, 1.6);
      fp.y = H(fp.x, fp.z);
      f.g.position.copy(fp);
      f.g.rotation.y = Math.atan2(L.x - fp.x, L.z - fp.z);
      f.g.visible = false;
      decor.add(f.g); crowd.push(f);

      // Le point le plus haut du plan C, d'où la caméra redescend vers la sonde à la fin.
      pEnd = L.clone().addScaledVector(out, 62); pEnd.y = L.y + 2.6 + 88;

      overlay = document.createElement('div');
      Object.assign(overlay.style, { position: 'fixed', inset: '0', zIndex: '9000', pointerEvents: 'none', opacity: '0',
        mixBlendMode: 'screen',
        background: 'repeating-linear-gradient(0deg, rgba(255,255,255,.09) 0 1px, transparent 1px 3px), linear-gradient(90deg, rgba(255,0,60,.22), transparent 25%, transparent 75%, rgba(0,200,255,.22))' });
      document.body.appendChild(overlay);
      door = document.createElement('div');
      Object.assign(door.style, { position: 'fixed', inset: '-2%', zIndex: '8000', pointerEvents: 'none', display: 'none' });
      door.innerHTML = DOOR_SVG;
      document.body.appendChild(door);
      triggerMonologue(MONOLOGUES.l9_archive_debut);
      audioManager.setMuffle(1, 2.5);
      playSfxOr('cine-monolithe-glitch', () => playNoise(2500, { dur: 1.2, vol: 0.09, q: 3 }));
      playSfxOr('cine-contamination-bourdon', () => {
        playTone(55, { dur: 10, vol: 0.07, type: 'sawtooth', to: 52, cutoff: 220 });
        [220, 207.6, 185, 164.8].forEach((f, i) => setTimeout(() => playTone(f, { dur: 2.4, vol: 0.045, type: 'triangle' }), 600 + i * 2300));
      });
    },
    update(t, dt) {
      const crossed = a => t - dt < a && t >= a;

      stash(t < END - 0.5);
      // Bascule : 7 clignotements à l'aller (le passé tient après), les mêmes au retour (le présent tient après).
      // Sans mémoire de l'instant d'avant : Échap saute à la fin et retombe au présent.
      setPastState(FLIPS.filter(f => t >= f).length % 2 === 1 && UNFLIPS.filter(f => t >= f).length % 2 === 0);
      if ([...FLIPS, ...UNFLIPS].some(f => crossed(f))) playNoise(1800, { dur: 0.08, vol: 0.08, q: 2 });
      if (crossed(HELI0 - 0.6)) {
        playSfxOr('cine-evac-pales', () => { synthChop = true; });
        playSfxOr('cine-evac-incendie', () => playNoise(1100, { dur: 14, vol: 0.035, to: 700, q: 0.8 }));
      }
      if (crossed(CUT0) || crossed(CUT2)) playSfxOr('cine-monolithe-glitch', () => playNoise(2500, { dur: 0.6, vol: 0.09, q: 3 }));
      if (crossed(BACK)) {
        playSfxOr('cine-monolithe-retour', () => playNoise(600, { dur: 1.4, vol: 0.08, to: 200, q: 1 }));
        audioManager.setMuffle(0, 2.5);
      }
      // Pales synthétisées (si pas de fichier) : un battement de basses, plus fort à l'approche et au passage.
      if (synthChop && past && t >= HELI0 - 0.6 && t < FLIP1 + 0.6) {
        chop += dt;
        const env = t < LAND ? 0.03 + 0.07 * easeInOut(phase(t, HELI0, 7.8)) : 0.1 - 0.05 * phase(t, LIFT0, FLIP1);
        while (chop > 0.085) { chop -= 0.085; playNoise(170, { dur: 0.07, vol: env, q: 1.2 }); }
      }

      // Ambiance du passé : ciel, brouillard, lumière (réécrits chaque image par sky.js). Le brouillard recule pour
      // garder l'île entière lisible dans la fumée depuis le plan C.
      if (past) {
        skyMat.uniforms.topColor.value.copy(PAST_SKY.top);
        skyMat.uniforms.midColor.value.copy(PAST_SKY.mid);
        skyMat.uniforms.botColor.value.copy(PAST_SKY.bot);
        scene.fog.color.copy(PAST_FOG);
        scene.fog.near = 28; scene.fog.far = 230;
        renderer.setClearColor(PAST_FOG);
        ambLight.color.lerp(PAST_AMB, 0.6);
      } else {
        scene.fog.near = saved.near; scene.fog.far = saved.far;
      }

      // Décor vivant : feux, fumée, brume, hélico, habitants.
      if (past) {
        stepSmoke(steam, t); stepSmoke(smoke, t); stepSmoke(smoke2, t); stepSmoke(ambient, t);
        fireBig.material.opacity = 0.5 + 0.12 * Math.sin(t * 9) + 0.06 * Math.sin(t * 23);
        fireMid.material.opacity = 0.75 + 0.15 * Math.sin(t * 13 + 1);
        fireSmall.material.opacity = 0.85 + 0.15 * Math.sin(t * 17);
        const p = easeInOut(phase(t, HELI0, LAND)), uu = 1 - (1 - phase(t, HELI0, LAND)) ** 1.6;
        const bez = (u, out_) => out_.copy(S0).multiplyScalar((1 - u) * (1 - u)).addScaledVector(Cb, 2 * (1 - u) * u).addScaledVector(P2, u * u);
        bez(uu, hp);
        heli.body.visible = t >= HELI0 && t < CUT2;
        if (heli.body.visible) {
          bez(Math.min(1, uu + 0.02), hp2);
          const vx = hp2.x - hp.x, vz = hp2.z - hp.z, sp = Math.hypot(vx, vz);
          heli.body.position.copy(hp);
          if (sp > 1e-4) heli.body.userData.yaw = Math.atan2(vx, vz);
          heli.body.rotation.set(-0.22 * Math.min(1, sp * 12) * (1 - p), heli.body.userData.yaw ?? 0, 0.12 * (1 - p));
          heli.rotor.rotation.y += dt * 38;
        }
        for (const f of crowd) {
          f.g.visible = t < CUT2;
        }
      }

      const glow = (a, b, k = 1) => t >= a && t < b ? k : 0;
      glitch(Math.max(t < CUT0 + 0.25 ? 0.7 : 0, glow(CUT2 - 0.4, CUT2 + 0.25),
        glow(FLIP0, PAST_T, 0.9), glow(FLIP1, BACK, 0.9)));
      door.style.display = past && t >= CUT2 && t < OUT_CUT ? 'block' : 'none';

      // Plans.
      let fov = fov0;
      if (t < CUT0) {                                   // la vue du joueur, qui grésille, puis coupe
        pos.copy(rest.pos); tgt.copy(rest.look);
      } else if (t < CUT2) {                            // le premier cadre, qui pousse lentement ; le regard glisse vers l'hélico
        pos.lerpVectors(c1, c1e, easeInOut(phase(t, CUT0, CUT2)));
        const want = heli.body.visible ? t1.clone().lerp(hp, 0.22) : t1;
        aim.lerp(want, 1 - Math.exp(-dt * 2));
        tgt.copy(aim);
        fov = FOV_S1;
      } else if (t < OUT_CUT) {                         // plan C : à bord, au sol puis qui s'élève ; le regard glisse vers l'île
        const k = easeInOut(phase(t, LIFT0, TOP));
        const shake = 0.04 + 0.1 * Math.min(1, k * 3) * (1 - k * 0.6);
        pos.copy(L).addScaledVector(out, 62 * k);
        pos.y = L.y + 2.6 + 88 * k;
        pos.x += (Math.random() - 0.5) * shake; pos.y += (Math.random() - 0.5) * shake; pos.z += (Math.random() - 0.5) * shake;
        tgt.lerpVectors(tC0, isl, easeInOut(phase(t, LIFT0 - 0.4, TOP)));
        fov = THREE.MathUtils.lerp(FOV_C0, FOV_C1, k);
        door.style.transform = `translate(${(Math.random() - 0.5) * 3 * (0.3 + k)}px, ${(Math.random() - 0.5) * 3 * (0.3 + k)}px)`;
      } else {                                          // le plan large au présent, puis la caméra redescend vers la sonde
        const k = easeInOut(phase(t, OUT_CUT, END));
        pos.lerpVectors(pEnd, rest.pos, k);
        tgt.lerpVectors(isl, rest.look, k);
        fov = THREE.MathUtils.lerp(FOV_C1, fov0, k);
      }
      camera.fov = fov;   // déjà adouci par k : un lissage en plus traînerait et end() claquerait le champ à fov0
      camera.updateProjectionMatrix();
      pos.y = Math.max(pos.y, H(pos.x, pos.z) + 0.7);   // jamais sous le relief
      placeCamera(pos, tgt);
    },
    end() {
      stash(false);
      setPastState(false);
      getPlayer().visible = true;
      scene.fog.near = saved.near;
      scene.fog.far = saved.far;
      camera.fov = fov0;
      camera.updateProjectionMatrix();
      audioManager.setMuffle(0, 1.5);
      for (const o of fx) { scene.remove(o); o.traverse(c => { c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose(); }); }
      fx = [];
      overlay?.remove(); door?.remove();
      triggerMonologue(MONOLOGUES.l9_archive_fin);
    },
  });
}
