// Corps de la sonde : chacun porte une tête sur son cou (sauf la Sonde v1, qui est sa propre tête)
// et expose ses ancrages pour les accessoires (accessories.js).
import * as THREE from 'three';
import { TAU, clamp, lerp, rs, qz, spring, mesh, grp, basic, css, canvasTex, spiralTex, backSpiralAt, WALKS, chalo,
  makeGait, makeAir, makeFlip, makeGlide, stepFeet, landRing, dustFn, poseArms, poseNeck, mountHead, _p } from './parts.js';
import { facetMats, facet } from './heads.js';

// Corps humanoïdes (Scaphandre, Ciré, Boîte) : même squelette, même marche ; chaque style ne dessine
// que son torse, ses bras et ses pieds (cfg), et dit où se trouvent le cou, les épaules et les tuyères.
function styleHumanoid(kit, head, att, build) {
  const P = kit.part, W = WALKS[att.walk];
  const root = new THREE.Group();
  const squash = grp(root), flip = grp(squash, 0, .75, 0), body = grp(flip, 0, -.75, 0);
  const hips = grp(body, 0, .44, 0), torso = grp(hips);
  const cfg = build(P, torso, kit);
  const neck = grp(torso, 0, cfg.neckY, 0); mountHead(neck, head);
  const hands = [];
  const arms = [-1, 1].map(s => {
    const sh = grp(torso, s * cfg.sh[0], cfg.sh[1], 0);
    hands.push(grp(sh, 0, -cfg.arm(P, sh, s), 0));
    return { s, sh };
  });
  const fx = (cfg.footX ?? .15) * W.footX;
  const feet = [-1, 1].map(s => { const g = grp(body, s * fx, .11, 0); cfg.foot(P, g); return { s, g, lastU: 0 }; });
  const gait = makeGait(W.lw), air = makeAir(), flipFn = makeFlip(att);
  const glide = makeGlide(kit, att, cfg.jets.map(j => [torso, ...j]), head.crown, hands);
  const lean = spring(45, 12), bank = spring(45, 12), headY = spring(60, 11);
  const launch = head.launch ? makeLaunchParts(kit, torso, head, cfg.neckY) : null;
  let ritual = null;
  // Décrochage du casque (helmetLaunch.js) : la pose est écrite de l'extérieur, par-dessus la pose normale.
  // { listen, armUp, armLift, twist, lift, slump, flame, wake, pop,
  //   head: null | { pos, quat, scale, w } — pose du casque dans le monde, mêlée à celle du col (w) }
  function applyRitual(r, c) {
    hips.position.set(0, .44 - r.slump * .09 + Math.sin(c.t * 1.4) * .012 * (1 - r.slump), 0); hips.rotation.set(0, 0, 0);
    torso.rotation.set(r.slump * .38, 0, -r.listen * .06);
    arms.forEach(({ s: side, sh }) => {
      // Moufles contre les écouteurs du casque ; affaissé, les bras pendent en avant.
      sh.rotation.x = lerp(lerp(0, -2.8 - r.armLift * .35, r.armUp), -.35, r.slump * (1 - r.armUp));
      sh.rotation.z = side * lerp(.16, .22, r.armUp);
    });
    neck.position.set(0, cfg.neckY + r.lift, 0);
    neck.rotation.set(0, r.twist + r.listen * .45, 0);
    head.g.position.set(0, head.r * .68, 0); head.g.quaternion.identity(); head.g.scale.setScalar(1);
    if (r.head && r.head.w > 0) {
      // Pose du monde ramenée dans le repère du cou, mêlée à la pose du col.
      root.updateWorldMatrix(true, true);
      head.g.getWorldPosition(_rp); head.g.getWorldQuaternion(_hq);
      _rp.lerp(r.head.pos, r.head.w); _hq.slerp(r.head.quat, r.head.w);
      neck.getWorldQuaternion(_tq);
      head.g.position.copy(neck.worldToLocal(_rp));
      head.g.quaternion.copy(_tq.invert().multiply(_hq));
      head.g.scale.setScalar(lerp(1, r.head.scale, r.head.w));
    }
    launch.update(r, c, root, torso);
    kit.setRitualLights(r.wake, r.slump);
  }
  return {
    root, girth: cfg.girth, canLaunch: !!launch,
    setRitual(r) {
      ritual = r;
      if (r) return;
      neck.position.set(0, cfg.neckY, 0); head.g.position.set(0, head.r * .68, 0); head.g.quaternion.identity(); head.g.scale.setScalar(1);
      launch?.reset(); kit.setRitualLights(0, 0);
    },
    anchors: {
      neck: grp(torso, 0, cfg.neckY + .03, -cfg.backZ), chest: grp(torso, 0, cfg.chestY, 0), waist: grp(torso, 0, cfg.waistY, 0),
      hip: grp(torso, cfg.girth - .03, cfg.hipY, .08), crown: head.crown, ear: head.ear, front: head.front,
    },
    update(c) {
      gait.step(c); air.step(c);
      const m = gait.moving, idle = (1 - m) * (1 - air.a), ch = chalo(W, gait.phase, m);
      const bobW = att.walk === 'robot' ? Math.abs(Math.sin(gait.phase)) * 2 - 1 : Math.cos(gait.phase * 2);
      c.moving = m; c.helice = att.glide === 'helice' && air.glideS > .05;
      // À l'arrêt, groove allumé, il danse : flexion sur le kick, comme on hoche la tête en club.
      hips.position.set(ch.x, .44 - bobW * W.bob * m + W.float * Math.sin(gait.phase) * m - c.beat * .045 * idle + Math.sin(c.t * 1.4) * .01, 0);
      hips.rotation.set(0, ch.twist, ch.roll);
      root.updateMatrixWorld(true);
      stepFeet(feet, gait, air, c, { x: fx, y0: .11, lift: W.lift, puff: dustFn(kit) });
      if (att.jump === 'bond') feet.forEach(f => { f.g.position.y += air.a * .1; f.g.position.z *= 1 - air.a * .5; });
      landRing(kit, c);
      poseArms(arms, c, gait, air, att, W, idle);
      torso.rotation.x = lean.step(c.speedN * .26 + clamp(c.accF * .015, -.12, .12) + air.glideS * (att.glide === 'planeur' ? .55 : .3) - (att.walk === 'lunaire' ? .06 * m : 0) - ch.back, c.dt);
      torso.rotation.y = ch.counter;
      torso.rotation.z = (att.walk === 'robot' ? 0 : bank.step(clamp(-c.turn * .05 * (1 + air.glideS * 2), -.4, .4), c.dt)) + ch.troll + Math.sin(gait.phase) * .04 * m * (1 - W.chalo) + Math.sin(c.beatN * Math.PI) * .05 * idle;
      poseNeck(neck, headY, c, torso.rotation.x, idle, W, -(ch.roll + ch.troll), -(ch.twist + ch.counter));
      const k = air.k * (att.jump === 'bond' ? 1.4 : 1);
      squash.scale.set(1 - k * .45, 1 + k, 1 - k * .45);
      flipFn(c, flip);
      head.update(c);
      root.updateMatrixWorld(true);
      glide.update(c, air);
      cfg.update?.(c, air);
      if (ritual) applyRitual(ritual, c);
    },
  };
}
const _rp = new THREE.Vector3(), _rb = new THREE.Vector3(), _hq = new THREE.Quaternion(), _tq = new THREE.Quaternion();
// Ce qui ne sert qu'au décrochage : le col fileté (caché dans le casque tant qu'il est vissé), sa lueur,
// et la couronne de tuyère sous le casque.
function makeLaunchParts(kit, torso, head, neckY) {
  kit.part(new THREE.CylinderGeometry(.15, .15, .06, 24), 'grey', torso, 0, neckY + .04, 0);
  const glow = new THREE.MeshPhongMaterial({ color: 0xFFE7B8, emissive: 0xFFE7B8, emissiveIntensity: .6 });
  mesh(new THREE.CircleGeometry(.12, 24), glow, torso, 0, neckY + .071, 0).rotation.x = -Math.PI / 2;
  const y = -head.r * .9;
  kit.part(new THREE.TorusGeometry(.13, .03, 8, 24), 'boots', head.g, 0, y, 0).rotation.x = Math.PI / 2;
  const jet = grp(head.g, 0, y - .02, 0);
  jet.rotation.x = Math.PI; jet.visible = false;
  const fl = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
  mesh(new THREE.ConeGeometry(.1, .5, 16, 1, true), fl(0xFF8A3D, .75), jet, 0, .25, 0);
  mesh(new THREE.ConeGeometry(.05, .3, 12, 1, true), fl(0xFFF0B0, .9), jet, 0, .15, 0);
  const tip = new THREE.Object3D(); tip.position.y = .45; jet.add(tip);
  return {
    update(r, c, root, torso) {
      jet.visible = r.flame > .02;
      jet.scale.set(.8 + r.flame * .3, r.flame * (.85 + .2 * Math.sin(c.t * 47)), .8 + r.flame * .3);
      glow.emissiveIntensity = .3 + clamp((r.lift + (r.head?.w ?? 0)) * 4, 0, 1) * (r.slump > .5 ? .6 + .6 * Math.sin(c.t * 2) : 1.2);
      root.updateWorldMatrix(true, true);
      if (r.flame > .3 && Math.random() < c.dt * 40) {
        tip.getWorldPosition(_rp);
        kit.fx.emit(_rp, rs() * .4, -1.2 - Math.random() * .5, rs() * .4, .9, .1, .5, kit.fx.smoke, .45);
      }
      if (r.pop) {
        torso.localToWorld(_rb.set(0, .6, 0));
        for (let n = 0; n < 14; n++) { const a = n / 14 * TAU; kit.fx.emit(_rb, Math.cos(a) * 1.6, .3, Math.sin(a) * 1.6, .7, .12, .45, kit.fx.smoke, .55); }
        r.pop = false;
      }
    },
    reset() { jet.visible = false; glow.emissiveIntensity = .6; },
  };
}
// Le Scaphandre du jeu : combinaison ivoire, ceinture orange, panneau à voyants, sac à spirale.
const styleScaph = (kit, head, att) => styleHumanoid(kit, head, att, (P, torso, kit) => {
  P(new THREE.CapsuleGeometry(.27, .2, 8, 20), 'suit', torso, 0, .25, 0);
  P(new THREE.TorusGeometry(.272, .045, 10, 30), 'trim', torso, 0, .1, 0).rotation.x = Math.PI / 2;
  P(new THREE.BoxGeometry(.2, .13, .06), 'grey', torso, 0, .3, .25);
  const ledA = mesh(new THREE.SphereGeometry(.028, 10, 8), kit.light(2), torso, .05, .31, .285);
  mesh(new THREE.SphereGeometry(.028, 10, 8), kit.light(2, kit.trimHex), torso, -.05, .31, .285);
  P(new THREE.BoxGeometry(.4, .42, .2), 'grey', torso, 0, .3, -.27);
  P(new THREE.CylinderGeometry(.05, .05, .08, 12), 'boots', torso, -.1, .53, -.27);
  P(new THREE.CylinderGeometry(.05, .05, .08, 12), 'boots', torso, .1, .53, -.27);
  P(new THREE.TorusGeometry(.2, .06, 10, 26), 'grey', torso, 0, .53, 0).rotation.x = Math.PI / 2;
  const spiral = backSpiralAt(torso, 0, .31, -.373);
  P(new THREE.CircleGeometry(.118, 32), 'boots', torso, 0, .31, -.371).rotation.y = Math.PI;
  P(new THREE.TorusGeometry(.12, .016, 8, 32), 'trim', torso, 0, .31, -.372);
  for (const s of [-1, 1]) P(new THREE.CylinderGeometry(.05, .04, .07, 14), 'boots', torso, s * .1, .06, -.27);
  let spin = 0;
  return {
    neckY: .53, sh: [.33, .42], chestY: .28, waistY: .1, hipY: .12, girth: .3, backZ: .14,
    jets: [[-.1, .025, -.27], [.1, .025, -.27]],
    arm: (P, sh) => { P(new THREE.CapsuleGeometry(.075, .17, 6, 12), 'suit', sh, 0, -.15, 0); P(new THREE.SphereGeometry(.095, 14, 10), 'trim', sh, 0, -.33, 0); return .33; },
    foot: (P, g) => { P(new THREE.SphereGeometry(.14, 18, 14), 'boots', g).scale.set(1, .72, 1.3); P(new THREE.TorusGeometry(.1, .025, 8, 22), 'trim', g, 0, .07, -.01).rotation.x = Math.PI / 2; },
    update(c, air) {
      spin += c.dt * (.6 + c.speedN * 3 + air.fl * 7);
      spiral.rotation.z = -spin; spiral.scale.setScalar(1 + c.beat * .1);
      ledA.material.emissiveIntensity = c.beat > .5 || (!c.beat && Math.sin(c.t * 3) > .6) ? 3 : .5;
    },
  };
});
// Le Ciré : un imperméable orange sur la combinaison, capuche baissée dans le dos.
const styleCire = (kit, head, att) => styleHumanoid(kit, head, att, (P, torso, kit) => {
  P(new THREE.CapsuleGeometry(.24, .2, 8, 20), 'suit', torso, 0, .25, 0);
  const coat = grp(torso, 0, .54, 0);
  const H = .62, RT = .22, RB = .38;
  P(new THREE.CylinderGeometry(RT, RB, H, 28, 1, true), 'coat', coat, 0, -H / 2, 0);
  const rAt = y => lerp(RB, RT, (y + H) / H);   // y : sous le col (0 = col, -H = ourlet)
  for (let i = 0; i < 3; i++) { const y = -.14 - i * .14; P(new THREE.SphereGeometry(.024, 10, 8), 'grey', coat, 0, y, rAt(y) + .006); }
  for (const s of [-1, 1]) { const y = -.44; const f = P(new THREE.BoxGeometry(.12, .025, .05), 'grey', coat, s * .17, y, rAt(y) * .86); f.rotation.y = s * .5; }
  P(new THREE.TorusGeometry(.215, .045, 8, 26), 'suit', torso, 0, .54, 0).rotation.x = Math.PI / 2;
  const hood = P(new THREE.SphereGeometry(.2, 20, 12, 0, TAU, 0, Math.PI / 2), 'coat', torso, 0, .48, -.2);
  hood.rotation.x = -1.9;
  const spiral = backSpiralAt(coat, 0, -.28, -rAt(-.28) - .008, .2);
  spiral.rotation.x = -Math.atan((RB - RT) / H);
  let spin = 0;
  return {
    neckY: .55, sh: [.29, .44], chestY: .3, waistY: .12, hipY: .1, girth: .36, backZ: .2,
    jets: [[-.1, .02, -.3], [.1, .02, -.3]],
    arm: (P, sh) => { P(new THREE.CapsuleGeometry(.08, .16, 6, 12), 'coat', sh, 0, -.15, 0); P(new THREE.SphereGeometry(.085, 14, 10), 'suit', sh, 0, -.32, 0); return .32; },
    foot: (P, g) => { P(new THREE.CylinderGeometry(.09, .11, .2, 16), 'boots', g, 0, .07, 0); P(new THREE.SphereGeometry(.13, 16, 12), 'boots', g, 0, -.02, .04).scale.set(1, .6, 1.3); },
    update(c, air) {
      // L'ourlet s'évase avec la vitesse et en vol plané.
      coat.scale.set(1 + c.speedN * .12 + air.glideS * .15, 1, 1 + c.speedN * .08 + air.glideS * .1);
      coat.rotation.x = -c.speedN * .12 - air.glideS * .1;
      spin += c.dt * (.6 + c.speedN * 3 + air.fl * 7); spiral.rotation.z = -spin;
    },
  };
});
// La Boîte : un robot carré en carton peint, pinces au bout des bras.
const styleBoite = (kit, head, att) => styleHumanoid(kit, head, att, (P, torso, kit) => {
  P(new THREE.BoxGeometry(.54, .48, .4), 'suit', torso, 0, .27, 0);
  P(new THREE.BoxGeometry(.56, .06, .42), 'trim', torso, 0, .07, 0);
  P(new THREE.BoxGeometry(.3, .16, .03), 'grey', torso, 0, .32, .205);
  const leds = [-1, 0, 1].map(i => mesh(new THREE.BoxGeometry(.05, .05, .02), kit.light(2), torso, i * .08, .32, .225));
  P(new THREE.BoxGeometry(.32, .32, .06), 'grey', torso, 0, .29, -.22);
  const spiral = backSpiralAt(torso, 0, .29, -.255);
  P(new THREE.CylinderGeometry(.09, .11, .08, 12), 'grey', torso, 0, .54, 0);
  for (const s of [-1, 1]) P(new THREE.CylinderGeometry(.05, .05, .04, 12), 'trim', torso, s * .29, .42, 0).rotation.z = Math.PI / 2;
  let spin = 0;
  return {
    neckY: .56, sh: [.33, .42], chestY: .28, waistY: .12, hipY: .14, girth: .36, backZ: .21, footX: .14,
    jets: [[-.1, .05, -.22], [.1, .05, -.22]],
    arm: (P, sh) => {
      P(new THREE.CylinderGeometry(.05, .05, .24, 12), 'grey', sh, 0, -.14, 0);
      P(new THREE.BoxGeometry(.12, .07, .1), 'trim', sh, 0, -.29, 0);
      for (const x of [-.035, .035]) P(new THREE.BoxGeometry(.03, .08, .08), 'trim', sh, x, -.36, 0);
      return .36;
    },
    foot: (P, g) => { P(new THREE.BoxGeometry(.2, .12, .28), 'boots', g, 0, -.01, .02); P(new THREE.BoxGeometry(.21, .03, .29), 'trim', g, 0, .06, .02); },
    update(c, air) {
      const k = c.beat ? c.beatI % 3 : Math.floor(c.t * 2.5) % 3;
      leds.forEach((l, i) => { l.material.emissiveIntensity = i === k ? 3 : .5; });
      spin += c.dt * (.6 + c.speedN * 3 + air.fl * 7); spiral.rotation.z = -spin;
    },
  };
});

// La Doudoune : trois boudins de la couleur choisie, col montant, moufles et après-ski.
const styleDoudoune = (kit, head, att) => styleHumanoid(kit, head, att, (P, torso, kit) => {
  P(new THREE.CapsuleGeometry(.24, .2, 8, 20), 'suit', torso, 0, .27, 0);
  const puffs = [[.1, .27], [.26, .29], [.42, .25]].map(([y, r]) => {
    const t = P(new THREE.TorusGeometry(r, .1, 14, 32), 'coat', torso, 0, y, 0); t.rotation.x = Math.PI / 2; return t;
  });
  P(new THREE.CylinderGeometry(.17, .2, .12, 24, 1, true), 'coat', torso, 0, .55, 0);
  P(new THREE.BoxGeometry(.025, .44, .02), 'grey', torso, 0, .3, .37).rotation.x = -.08;
  P(new THREE.BoxGeometry(.3, .3, .14), 'grey', torso, 0, .3, -.36);
  const spiral = backSpiralAt(torso, 0, .3, -.432, .2);
  let spin = 0;
  return {
    neckY: .58, sh: [.36, .42], chestY: .28, waistY: .1, hipY: .12, girth: .38, backZ: .2, footX: .16,
    jets: [[-.1, .02, -.33], [.1, .02, -.33]],
    arm: (P, sh) => {
      P(new THREE.SphereGeometry(.1, 14, 10), 'coat', sh, 0, -.07, 0);
      P(new THREE.SphereGeometry(.09, 14, 10), 'coat', sh, 0, -.19, 0);
      P(new THREE.SphereGeometry(.085, 14, 10), 'suit', sh, 0, -.31, 0).scale.set(1, 1.1, .85);
      return .31;
    },
    foot: (P, g) => { P(new THREE.CylinderGeometry(.11, .12, .16, 16), 'suit', g, 0, .06, 0); P(new THREE.SphereGeometry(.14, 16, 12), 'boots', g, 0, -.02, .03).scale.set(1, .55, 1.3); },
    update(c, air) {
      puffs.forEach((p, i) => p.scale.setScalar(1 + Math.sin(c.t * 1.8 - i * .6) * .015 + (i === c.beatI % 3 ? c.beat * .06 : 0)));
      spin += c.dt * (.6 + c.speedN * 3 + air.fl * 7); spiral.rotation.z = -spin;
    },
  };
});

const hemTex = () => canvasTex('hem', 256, 128, (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 3;
  // Liseré de l'ourlet (bas de l'image = bas de la cape) : deux traits et une frise de losanges, plus un galon devant.
  g.fillRect(0, h - 10, w, 4); g.fillRect(0, h - 40, w, 2);
  for (let x = 0; x < w; x += 32) {
    g.beginPath(); g.moveTo(x, h - 24); g.lineTo(x + 8, h - 33); g.lineTo(x + 16, h - 24); g.lineTo(x + 8, h - 15); g.closePath(); g.stroke();
  }
  g.fillRect(w * .75 - 2, 14, 4, h - 58);
}, false);
function styleSilhouette(kit, head, att) {
  const P = kit.part, W = WALKS[att.walk];
  const root = new THREE.Group();
  const squash = grp(root), flip = grp(squash, 0, .75, 0), body = grp(flip, 0, -.75, 0), lift = grp(body);
  const CH = 1.0, TOPY = 1.12;
  const cloakGeo = new THREE.CylinderGeometry(.17, .46, CH, 28, 8, true);
  const base = cloakGeo.attributes.position.array.slice();
  P(cloakGeo, 'cloth', lift, 0, TOPY - CH / 2, 0);
  mesh(cloakGeo, new THREE.MeshBasicMaterial({ color: kit.trimHex, alphaMap: hemTex(), transparent: true, side: THREE.DoubleSide, depthWrite: false }), lift, 0, TOPY - CH / 2, 0).renderOrder = 1;
  P(new THREE.TorusGeometry(.18, .035, 8, 24), 'trim', lift, 0, TOPY, 0).rotation.x = Math.PI / 2;
  const core = mesh(new THREE.OctahedronGeometry(.06), kit.light(2.2), lift, 0, .98, .22);
  // La spirale violette dans le dos, comme sur le sac du Scaphandre : sans elle, de dos, la cape faisait pion d'échecs.
  const backSpiral = mesh(new THREE.PlaneGeometry(.26, .26), new THREE.MeshBasicMaterial({ map: spiralTex(), color: 0x8E5CFF, transparent: true, depthWrite: false }), lift, 0, .78, -.315);
  backSpiral.rotation.set(-.33, Math.PI, 0);
  let spin = 0;
  const neck = grp(lift, 0, TOPY, 0); mountHead(neck, head);
  const feet = [-1, 1].map(s => {
    const g = grp(body, s * .11, .07, 0);
    P(new THREE.SphereGeometry(.09, 14, 10), 'boots', g).scale.set(1, .7, 1.4);
    return { s, g, lastU: 0 };
  });
  const hem = [grp(lift, -.4, .2, 0), grp(lift, .4, .2, 0)];
  const gait = makeGait(W.lw * .8), air = makeAir(), flipFn = makeFlip(att);
  const glide = makeGlide(kit, att, [[lift, -.1, .62, -.2], [lift, .1, .62, -.2]], head.crown, hem);
  const lean = spring(40, 11), bank = spring(40, 11), headY = spring(50, 10);
  return {
    root, girth: .34, anchors: { neck: grp(lift, 0, 1.08, -.12), chest: grp(lift, 0, .8, 0), waist: grp(lift, 0, .62, 0), hip: grp(lift, .33, .58, .06), crown: head.crown, ear: head.ear, front: head.front },
    update(c) {
      gait.step(c); air.step(c);
      const m = gait.moving, idle = (1 - m) * (1 - air.a);
      c.moving = m; c.helice = att.glide === 'helice' && air.glideS > .05;
      const ch = chalo(W, gait.phase, m);
      lift.position.x = ch.x * .7;
      lift.position.y = -Math.cos(gait.phase * 2) * W.bob * .7 * m + W.float * Math.sin(gait.phase) * m + Math.sin(c.t * 1.3) * .02 - c.beat * .025 * idle;
      lift.rotation.x = lean.step(c.speedN * .18 + air.glideS * (att.glide === 'planeur' ? .35 : .15), c.dt);
      lift.rotation.z = (att.walk === 'robot' ? 0 : bank.step(clamp(-c.turn * .04, -.3, .3), c.dt)) + ch.roll * .6 + Math.sin(c.beatN * Math.PI) * .04 * idle;
      lift.rotation.y = ch.twist * .6;
      poseNeck(neck, headY, c, lift.rotation.x, idle, W, -ch.roll * .6, -ch.twist * .6);
      // Cape : l'ourlet traîne en arrière avec la vitesse, ondule, s'ouvre en vol plané comme des ailes.
      const pos = cloakGeo.attributes.position.array, flare = air.glideS * (att.glide === 'planeur' ? 1.3 : .9) + air.burst * .6 + air.a * .2;
      for (let i = 0; i < pos.length; i += 3) {
        const bx = base[i], by = base[i + 1], bz = base[i + 2];
        const h = (CH / 2 - by) / CH, ang = Math.atan2(bx, bz), r = Math.hypot(bx, bz);
        const rr = r * (1 + flare * h * h * (.6 + .4 * Math.abs(Math.sin(ang)))) + c.beat * .03 * h * idle + Math.sin(c.t * 7 + ang * 3 + h * 5) * .025 * h * (.3 + c.speedN);
        pos[i] = Math.sin(ang) * rr;
        pos[i + 2] = Math.cos(ang) * rr - h * h * (c.speedN * .55 + air.glideS * .25);
        pos[i + 1] = by + h * h * flare * .25;
      }
      cloakGeo.attributes.position.needsUpdate = true;
      cloakGeo.computeVertexNormals();
      core.scale.setScalar(1 + c.beat * .5); core.rotation.y = c.t * 1.5;
      spin += c.dt * (.6 + c.speedN * 3 + air.fl * 7);
      backSpiral.rotation.z = -spin;
      backSpiral.position.z = -.315 - air.glideS * .12 - c.speedN * .1;
      root.updateMatrixWorld(true);
      stepFeet(feet, gait, air, c, { x: .11 * W.footX, y0: .07, lift: W.lift * .8, puff: dustFn(kit) });
      landRing(kit, c);
      const k = air.k * (att.jump === 'bond' ? 1.4 : 1);
      squash.scale.set(1 - k * .25, 1 + k * .55, 1 - k * .25);
      flipFn(c, flip);
      head.update(c);
      root.updateMatrixWorld(true);
      glide.update(c, air);
    },
  };
}

function vinylFor(hex, trim) {
  return canvasTex('vinyl' + hex + trim, 128, 128, (g, w) => {
    g.fillStyle = '#16121E'; g.beginPath(); g.arc(w / 2, w / 2, w / 2, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(200,190,220,.22)'; g.lineWidth = 1;
    for (let r = 22; r < 62; r += 3) { g.beginPath(); g.arc(w / 2, w / 2, r, 0, TAU); g.stroke(); }
    g.fillStyle = css(hex); g.beginPath(); g.arc(w / 2, w / 2, 18, 0, TAU); g.fill();
    g.fillStyle = css(trim); g.fillRect(w / 2 - 2, w / 2 - 16, 4, 12);
    g.fillStyle = '#16121E'; g.beginPath(); g.arc(w / 2, w / 2, 3, 0, TAU); g.fill();
  });
}
// L'Instrument corrigé : pile solidaire, qui ne bouge qu'en rythme et penche d'un bloc.
function styleInstrument(kit, head, att) {
  const P = kit.part, W = WALKS[att.walk];
  const root = new THREE.Group();
  const squash = grp(root), flip = grp(squash, 0, .75, 0), body = grp(flip, 0, -.75, 0), stack = grp(body);
  const RAD = [.27, .3, .29, .26, .22], DH = .075;
  const discs = RAD.map((r, i) => {
    const g = grp(stack);
    P(new THREE.CylinderGeometry(r, r * .96, DH, 36), i % 2 ? 'grey' : 'suit', g);
    P(new THREE.TorusGeometry(r + .004, .014, 6, 48), 'trim', g, 0, -DH / 2 + .012, 0).rotation.x = Math.PI / 2;
    return g;
  });
  const vinyl = mesh(new THREE.CircleGeometry(.24, 40), new THREE.MeshPhongMaterial({ map: vinylFor(kit.lightHex, kit.trimHex), side: THREE.DoubleSide, shininess: 60 }), discs[2], 0, .26, -.33);
  vinyl.rotation.y = Math.PI;
  P(new THREE.BoxGeometry(.06, .3, .06), 'boots', discs[2], 0, .12, -.29);
  const led = mesh(new THREE.SphereGeometry(.028, 10, 8), kit.light(2), discs[1], 0, 0, .31);
  const neck = grp(stack); mountHead(neck, head);
  const hands = [];
  const arms = [-1, 1].map(s => {
    const sh = grp(discs[3], s * .29, 0, 0);
    P(new THREE.CapsuleGeometry(.05, .18, 4, 10), 'suit', sh, 0, -.14, 0);
    P(new THREE.SphereGeometry(.08, 14, 10), 'trim', sh, 0, -.29, 0);
    hands.push(grp(sh, 0, -.29, 0));
    return { s, sh };
  });
  const feet = [-1, 1].map(s => {
    const g = grp(body, s * .15, .08, 0);
    P(new THREE.CylinderGeometry(.12, .1, .07, 24), 'boots', g).scale.set(1, 1, 1.25);
    P(new THREE.TorusGeometry(.1, .02, 6, 28), 'trim', g, 0, .03, 0).rotation.x = Math.PI / 2;
    return { s, g, lastU: 0 };
  });
  const gait = makeGait(W.lw * .9), air = makeAir(), flipFn = makeFlip(att);
  const glide = makeGlide(kit, att, [[discs[0], -.1, -DH / 2, 0], [discs[0], .1, -DH / 2, 0]], head.crown, hands);
  const lean = spring(45, 12), bank = spring(45, 12), headY = spring(50, 10);
  let spin = 0;
  return {
    root, girth: .31, anchors: { neck: grp(discs[4], 0, .04, -.2), chest: grp(discs[2], 0, 0, 0), waist: discs[1], hip: grp(discs[1], .3, 0, .06), crown: head.crown, ear: head.ear, front: head.front },
    update(c) {
      gait.step(c); air.step(c);
      const m = gait.moving, idle = (1 - m) * (1 - air.a);
      c.moving = m; c.helice = att.glide === 'helice' && air.glideS > .05;
      // La pile respire : elle se serre sur le kick, s'ouvre sur les charleys, s'écarte au double saut.
      const gap = Math.max(.012, .045 * (1 - c.beat * (.2 + .35 * idle)) + .012 * c.off + air.burst * .1 + air.glideS * .03 - air.k * .03);
      const ch = chalo(W, gait.phase, m);
      stack.position.x = ch.x;
      let y = .4 - Math.cos(gait.phase * 2) * W.bob * m + W.float * Math.sin(gait.phase) * m + Math.sin(c.t * 1.4) * .01;
      discs.forEach(g => { g.position.set(0, y, 0); y += DH + gap; });
      neck.position.set(0, y - DH * .3, 0);
      stack.rotation.x = lean.step(c.speedN * .2 + clamp(c.accF * .012, -.1, .1) + air.glideS * (att.glide === 'planeur' ? .45 : .25), c.dt);
      stack.rotation.z = (att.walk === 'robot' ? 0 : bank.step(clamp(-c.turn * .05, -.35, .35), c.dt)) + ch.roll + Math.sin(gait.phase) * .03 * m * (1 - W.chalo) + Math.sin(c.beatN * Math.PI) * .04 * idle;
      stack.rotation.y = ch.twist;
      poseNeck(neck, headY, c, stack.rotation.x, idle, W, -ch.roll, -ch.twist);
      root.updateMatrixWorld(true);
      stepFeet(feet, gait, air, c, { x: .15 * W.footX, y0: .08, lift: W.lift * .9, puff: dustFn(kit) });
      landRing(kit, c);
      poseArms(arms, c, gait, air, att, W, idle);
      const k = air.k * (att.jump === 'bond' ? 1.4 : 1);
      squash.scale.set(1 - k * .3, 1 + k * .5, 1 - k * .3);
      flipFn(c, flip);
      head.update(c);
      root.updateMatrixWorld(true);
      glide.update(c, air);
      spin += c.dt * (1.2 + c.speedN * 5 + air.fl * 8);
      vinyl.rotation.z = -spin;
      led.material.emissiveIntensity = c.off > .5 ? 3 : .6;
    },
  };
}

// La Sonde v1 : la boule d'origine, telle que player.js la dessine en jeu (deux formes emboîtées, le cœur et sa spirale).
// Ici pour l'atelier et l'aperçu du menu Tab ; elle est sa propre tête et ne porte pas d'accessoires.
function styleSonde(kit) {
  const root = new THREE.Group(), ball = grp(root, 0, .9, 0);
  const outer = mesh(new THREE.SphereGeometry(.55, 32, 24), new THREE.MeshPhongMaterial({ color: 0xFFF5E4, emissive: 0xFFEED0, emissiveIntensity: .55, transparent: true, opacity: .82, depthWrite: false }), ball);
  const inner = mesh(new THREE.SphereGeometry(.28, 24, 16), kit.light(1.1, 0xFFF8EE), ball);
  inner.renderOrder = 1;
  const spiral = new THREE.Sprite(new THREE.SpriteMaterial({ map: spiralTex(), depthWrite: false, opacity: .8 }));
  spiral.scale.setScalar(.5); inner.add(spiral);
  const crown = grp(ball, 0, .6, 0), ear = grp(ball, .58, 0, 0);
  return {
    root, girth: .55, ball: true, anchors: { neck: grp(ball, 0, .3, -.4), chest: ball, waist: ball, hip: grp(ball, .5, -.1, .1), crown, ear, front: grp(ball, 0, .25, .5) },
    update(c) {
      outer.rotation.y += c.dt * .4; outer.rotation.x += c.dt * .24;
      inner.rotation.y -= c.dt * .7; inner.rotation.z += c.dt * .35;
      const pulse = 1 + c.beat * .22;
      outer.scale.setScalar(pulse); inner.scale.setScalar(pulse * .85);
      ball.position.y = .9 + c.beat * .1;
      spiral.material.rotation = -c.t * 2.5;
    },
  };
}
// Corps flottants (Flotteur, Facettes) : pas de jambes, un buste sur un coussin d'air. Chaque style dessine
// son buste, ses bras et sa base lumineuse (cfg), le flottement, la poussière et les poses sont communs.
function styleHover(kit, head, att, build) {
  const P = kit.part, W = WALKS[att.walk];
  const root = new THREE.Group();
  const squash = grp(root), flip = grp(squash, 0, .75, 0), body = grp(flip, 0, -.75, 0), float = grp(body, 0, .62, 0), torso = grp(float);
  const cfg = build(P, torso, kit);
  const neck = grp(torso, 0, cfg.neckY, 0); mountHead(neck, head);
  const hands = [];
  const arms = [-1, 1].map(s => {
    const sh = grp(torso, s * cfg.sh[0], cfg.sh[1], 0);
    hands.push(grp(sh, 0, -cfg.arm(P, sh, s), 0));
    return { s, sh };
  });
  const gait = makeGait(W.lw), air = makeAir(), flipFn = makeFlip(att);
  const glide = makeGlide(kit, att, cfg.jets.map(j => [torso, ...j]), head.crown, hands);
  const lean = spring(30, 8), bank = spring(30, 8), headY = spring(50, 10);
  let acc = 0;
  return {
    root, girth: cfg.girth,
    anchors: { neck: grp(torso, 0, cfg.neckY, -cfg.backZ), chest: grp(torso, 0, cfg.chestY, 0), waist: grp(torso, 0, cfg.waistY, 0), hip: grp(torso, cfg.girth - .05, cfg.waistY - .02, .1), crown: head.crown, ear: head.ear, front: head.front },
    update(c) {
      gait.step(c); air.step(c);
      const m = gait.moving, idle = (1 - m) * (1 - air.a);
      c.moving = m; c.helice = att.glide === 'helice' && air.glideS > .05;
      const hov = Math.sin(c.t * (att.walk === 'lunaire' ? 1.2 : 2.2));
      float.position.y = .62 + qz(hov, W.quant ? .5 : 0) * .04 + W.float * 1.5 - c.beat * .03 * idle;
      torso.rotation.x = lean.step(c.speedN * .55 + clamp(c.accF * .02, -.2, .2) + air.glideS * .3, c.dt);
      torso.rotation.z = bank.step(clamp(-c.turn * .08, -.5, .5), c.dt) + Math.sin(gait.phase) * .12 * W.chalo * m + Math.sin(c.beatN * Math.PI) * .05 * idle;
      poseNeck(neck, headY, c, torso.rotation.x, idle, W, -Math.sin(gait.phase) * .1 * W.chalo * m);
      poseArms(arms, c, gait, air, att, W, idle);
      cfg.disc.scale.setScalar(1 + c.beat * .2 + m * .15);
      cfg.beam.material.opacity = (.12 + .05 * Math.sin(c.t * 23)) * (1 - air.a * .7);
      cfg.beam.scale.y = 1 - air.a * .5;
      // Le coussin d'air soulève la poussière sous lui.
      acc += c.dt * (6 + 30 * c.speedN) * (1 - air.a) * kit.fx.dustN / 3;
      while (acc >= 1) { acc -= 1; const a = Math.random() * TAU; _p.set(c.pos.x + Math.cos(a) * .2, c.pos.y + .05, c.pos.z + Math.sin(a) * .2); kit.fx.emit(_p, Math.cos(a) * 1.2, .15, Math.sin(a) * 1.2, .5, .1, .3, kit.fx.dust, .35, .2); }
      landRing(kit, c);
      const k = air.k * (att.jump === 'bond' ? 1.4 : 1);
      squash.scale.set(1 - k * .3, 1 + k * .6, 1 - k * .3);
      flipFn(c, flip);
      head.update(c);
      root.updateMatrixWorld(true);
      glide.update(c, air);
      cfg.update?.(c, air);
    },
  };
}
// Le Flotteur : un corps en œuf.
const styleFlotteur = (kit, head, att) => styleHover(kit, head, att, (P, torso, kit) => {
  P(new THREE.SphereGeometry(.3, 32, 22), 'suit', torso).scale.set(1, 1.1, .95);
  P(new THREE.TorusGeometry(.3, .04, 10, 32), 'trim', torso, 0, -.04, 0).rotation.x = Math.PI / 2;
  P(new THREE.BoxGeometry(.16, .1, .05), 'grey', torso, 0, .08, .27);
  const led = mesh(new THREE.SphereGeometry(.026, 10, 8), kit.light(2), torso, 0, .08, .3);
  P(new THREE.TorusGeometry(.18, .055, 10, 32), 'grey', torso, 0, -.33, 0).rotation.x = Math.PI / 2;
  const disc = mesh(new THREE.CircleGeometry(.16, 24), kit.light(2.4), torso, 0, -.35, 0); disc.rotation.x = Math.PI / 2;
  const beam = mesh(new THREE.ConeGeometry(.24, .5, 24, 1, true), basic(kit.lightHex, { transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide }), torso, 0, -.6, 0);
  P(new THREE.BoxGeometry(.26, .26, .14), 'grey', torso, 0, .02, -.3);
  const spiral = backSpiralAt(torso, 0, .02, -.372, .18);
  let spin = 0;
  return {
    neckY: .3, sh: [.31, .08], chestY: .02, waistY: -.08, girth: .33, backZ: .2, disc, beam,
    jets: [[-.08, -.12, -.3], [.08, -.12, -.3]],
    arm: (P, sh) => { P(new THREE.CapsuleGeometry(.06, .12, 6, 12), 'suit', sh, 0, -.11, 0); P(new THREE.SphereGeometry(.08, 14, 10), 'trim', sh, 0, -.25, 0); return .25; },
    update(c, air) {
      spin += c.dt * (1 + c.speedN * 4 + air.fl * 7); spiral.rotation.z = -spin;
      led.material.emissiveIntensity = c.beat > .5 || (!c.beat && Math.sin(c.t * 3) > .6) ? 3 : .5;
    },
  };
});
const styleFacettes = (kit, head, att) => styleHover(kit, head, att, (P, torso, kit) => {
  const M = facetMats(kit);
  facet(new THREE.CylinderGeometry(.13, .16, .36, 6), M.suit, torso, 0, .02, 0);
  facet(new THREE.CylinderGeometry(.165, .165, .07, 6), M.trim, torso, 0, -.17, 0);
  facet(new THREE.CylinderGeometry(.15, 0, .2, 6), M.suit, torso, 0, -.3, 0);
  const disc = mesh(new THREE.CircleGeometry(.05, 6), kit.light(2.4), torso, 0, -.405, 0); disc.rotation.x = Math.PI / 2;
  const beam = mesh(new THREE.ConeGeometry(.16, .35, 6, 1, true), basic(kit.lightHex, { transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide }), torso, 0, -.58, 0);
  const pack = facet(new THREE.BoxGeometry(.2, .24, .08), M.suit, torso, 0, .02, -.17);
  const knob = facet(new THREE.CylinderGeometry(.04, .04, .04, 8), M.trim, pack, .05, .06, -.06); knob.rotation.x = Math.PI / 2;
  facet(new THREE.CylinderGeometry(.05, .05, .04, 6), M.dark, torso, 0, .22, 0);
  return {
    neckY: .24, sh: [.18, .14], chestY: .02, waistY: -.17, girth: .18, backZ: .15, disc, beam,
    jets: [[-.06, -.08, -.22], [.06, -.08, -.22]],
    arm: (P, sh) => { facet(new THREE.CylinderGeometry(.035, .035, .22, 5), M.suit, sh, 0, -.13, 0); facet(new THREE.OctahedronGeometry(.05), M.trim, sh, 0, -.28, 0); return .28; },
    update(c) { knob.rotation.z += c.dt * (.5 + c.beat * 4); },
  };
});

export const STYLES = { scaph: styleScaph, cire: styleCire, doudoune: styleDoudoune, trait: styleScaph, facettes: styleFacettes, boite: styleBoite, silhouette: styleSilhouette, instrument: styleInstrument, flotteur: styleFlotteur, sonde: styleSonde };
