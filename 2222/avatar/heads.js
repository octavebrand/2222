// Têtes de la sonde : chacune renvoie son groupe, son rayon, son oreille, son sommet et son update.
// La tête part au combat dans le mode de tir (helmetLaunch.js) : seul le Casque sait le faire pour l'instant.
import * as THREE from 'three';
import { TAU, clamp, spring, mesh, grp, basic, cutSphere, canvasTex, glowSprite, spiralTex, PAL } from './parts.js';

// Facettes : des solides mats à très peu de faces, un trait fin sur les arêtes vives, une seule pièce de couleur.
// Il flotte comme le Flotteur, sur une pointe hexagonale.
export function facetMats(kit) {
  const f = c => new THREE.MeshPhongMaterial({ color: c, shininess: 4, flatShading: true });
  return { suit: f(PAL.suit), trim: f(kit.trimHex), dark: f(0x3A3644) };
}
const facetEdge = () => new THREE.LineBasicMaterial({ color: 0x2A2632, transparent: true, opacity: .35 });
export function facet(geo, m, parent, x = 0, y = 0, z = 0) {
  const s = mesh(geo, m, parent, x, y, z); s.castShadow = true;
  const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), facetEdge()); s.add(l);
  return s;
}
function headCasque(kit) {
  const g = new THREE.Group(), HR = .4, HOLE = .92;
  kit.part(cutSphere(HR, HOLE), 'suit', g);
  mesh(cutSphere(HR * .96, HOLE), new THREE.MeshPhongMaterial({ color: 0x23202F, side: THREE.BackSide }), g);
  kit.part(new THREE.TorusGeometry(HR * Math.sin(HOLE), .035, 10, 36), 'trim', g, 0, 0, HR * Math.cos(HOLE));
  const core = mesh(new THREE.SphereGeometry(.13, 20, 14), kit.light(2.2), g, 0, -.02, .1);
  const spiral = new THREE.Sprite(new THREE.SpriteMaterial({ map: spiralTex(), color: 0xB48CFF, transparent: true, depthWrite: false }));
  spiral.scale.setScalar(.26); spiral.position.set(0, -.02, .25); spiral.renderOrder = 3; g.add(spiral);
  const halo = glowSprite(.75, kit.lightHex, .4); halo.position.set(0, -.02, .12); g.add(halo);
  const glass = mesh(new THREE.SphereGeometry(HR * 1.006, 36, 10, 0, TAU, 0, HOLE + .02),
    new THREE.MeshPhongMaterial({ color: 0x1B2140, shininess: 120, specular: 0xFFFFFF, transparent: true, opacity: .42, depthWrite: false }), g);
  glass.rotation.x = Math.PI / 2; glass.renderOrder = 2;
  mesh(new THREE.CapsuleGeometry(.022, .1, 4, 8), basic(0xFFFFFF, { transparent: true, opacity: .75 }), g, -.14, .13, .35).rotation.z = -.7;
  for (const s of [-1, 1]) kit.part(new THREE.CylinderGeometry(.09, .09, .08, 18), 'trim', g, s * .39, 0, 0).rotation.z = Math.PI / 2;
  const ant = grp(g, .16, .33, -.12);
  kit.part(new THREE.CylinderGeometry(.014, .014, .4, 6), 'boots', ant, 0, .2, 0);
  const antBall = mesh(new THREE.SphereGeometry(.055, 14, 10), kit.light(1.4, kit.trimHex), ant, 0, .42, 0);
  const antX = spring(45, 5), antZ = spring(45, 5);
  return {
    g, r: HR, ear: grp(g, .44, 0, 0), crown: grp(g, 0, .42, 0), antenna: ant, launch: true,
    update(c) {
      if (c.beatHit) antX.v -= 1.4;
      ant.rotation.x = antX.step(-c.speedN * .5 - clamp(c.accF * .03, -.4, .4) + c.vy * .02, c.dt);
      ant.rotation.z = antZ.step(clamp(c.turn * .1, -.5, .5), c.dt);
      core.scale.setScalar(1 + c.beat * .15);
      halo.material.opacity = .3 + c.beat * .4;
      spiral.material.rotation = -c.t * 2;
      antBall.visible = !c.helice;
    },
  };
}
function headCapuche(kit) {
  const g = new THREE.Group(), R = .3, OPEN = .85;
  kit.part(cutSphere(R, OPEN, 32, 22), 'cloth', g);
  const voidM = basic(0x07060B);
  mesh(cutSphere(R * .96, OPEN, 32, 22), basic(0x07060B, { side: THREE.BackSide }), g);
  mesh(new THREE.SphereGeometry(R * .75, 20, 14), voidM, g, 0, -.01, -.03);
  kit.part(new THREE.TorusGeometry(R * Math.sin(OPEN), .02, 8, 32), 'trim', g, 0, 0, R * Math.cos(OPEN));
  const slit = mesh(new THREE.BoxGeometry(.17, .024, .012), kit.light(2.4), g, 0, .0, .2);
  const glow = glowSprite(.45, kit.lightHex, .4); glow.position.set(0, 0, .23); g.add(glow);
  kit.part(new THREE.ConeGeometry(.13, .3, 20), 'cloth', g, 0, .2, -.16).rotation.x = -1.1;
  return {
    g, r: R, ear: grp(g, .31, 0, 0), crown: grp(g, 0, .34, 0),
    update(c) { slit.scale.x = 1 + c.beat * .25; glow.material.opacity = .25 + .35 * c.beat; },
  };
}
function headEcran(kit) {
  const g = new THREE.Group(), R = .32;
  kit.part(new THREE.SphereGeometry(R, 32, 22), 'suit', g);
  mesh(new THREE.PlaneGeometry(.3, .15), basic(0x0D0B14), g, 0, -.01, R + .004);
  kit.part(new THREE.TorusGeometry(.17, .016, 6, 4), 'trim', g, 0, -.01, R + .002).rotation.z = Math.PI / 4;
  const bars = [0, 1, 2, 3, 4].map(i => mesh(new THREE.BoxGeometry(.036, 1, .01), kit.light(2), g, -.1 + i * .05, -.07, R + .012));
  for (const s of [-1, 1]) kit.part(new THREE.CylinderGeometry(.06, .06, .06, 14), 'trim', g, s * .32, 0, 0).rotation.z = Math.PI / 2;
  const eq = [0, 0, 0, 0, 0];
  return {
    g, r: R, ear: grp(g, .36, 0, 0), crown: grp(g, 0, .34, 0),
    update(c) {
      // Égaliseur : graves sur le kick, médiums sur le clap, aigus sur les charleys.
      const lv = [c.beat, c.beat * .7 + c.clap * .3, c.clap * .8 + .1, c.off * .7 + c.clap * .2, c.off];
      bars.forEach((b, i) => {
        eq[i] = Math.max(eq[i] - c.dt * 2.2, lv[i] * (.75 + Math.random() * .25), .08 + c.moving * .15 * Math.abs(Math.sin(c.t * 9 + i)));
        const h = .015 + eq[i] * .1;
        b.scale.y = h; b.position.y = -.075 + h / 2;
      });
    },
  };
}
function headLanterne(kit) {
  const g = new THREE.Group(), R = .36, CUT = Math.PI * .56;
  const domeGeo = new THREE.SphereGeometry(R, 36, 18, 0, TAU, 0, CUT);
  const dome = mesh(domeGeo, new THREE.MeshStandardMaterial({ color: 0xF6F0FF, roughness: .15, transparent: true, opacity: .5, side: THREE.DoubleSide, depthWrite: false }), g);
  dome.renderOrder = 2; dome.castShadow = true;
  const rimY = R * Math.cos(CUT), rimR = R * Math.sin(CUT);
  kit.part(new THREE.TorusGeometry(rimR, .028, 8, 40), 'trim', g, 0, rimY, 0).rotation.x = Math.PI / 2;
  const core = mesh(new THREE.SphereGeometry(.13, 20, 14), kit.light(2.4), g, 0, .02, 0);
  const glow = glowSprite(.8, kit.lightHex, .45); glow.position.set(0, .02, 0); g.add(glow);
  const tent = [0, 1, 2, 3, 4, 5].map(i => {
    const a = i / 6 * TAU + .3, p = grp(g, Math.sin(a) * rimR * .8, rimY, Math.cos(a) * rimR * .8);
    kit.part(new THREE.CapsuleGeometry(.02, .18, 4, 8), 'suit', p, 0, -.11, 0);
    return { p, a };
  });
  return {
    g, r: R, ear: grp(g, .38, 0, 0), crown: grp(g, 0, .4, 0),
    update(c) {
      core.scale.setScalar(1 + c.beat * .2); glow.material.opacity = .3 + .4 * c.beat;
      tent.forEach(({ p, a }, i) => {
        p.rotation.x = Math.sin(c.t * 3 + i) * .25 + c.speedN * .9 + Math.cos(a) * .25;
        p.rotation.z = Math.cos(c.t * 2.6 + i) * .2 - Math.sin(a) * .25;
      });
    },
  };
}
// Visière : la tête de la Pochette (planche 9), un bandeau lumineux et une crête.
function headVisiere(kit) {
  const g = new THREE.Group(), R = .38;
  kit.part(new THREE.SphereGeometry(R, 36, 24), 'suit', g);
  kit.part(new THREE.CylinderGeometry(R + .006, R + .006, .2, 40, 1, true, -1.2, 2.4), 'boots', g, 0, -.02, 0);
  const bandM = kit.light(2.4); bandM.side = THREE.DoubleSide;
  const band = mesh(new THREE.CylinderGeometry(R + .012, R + .012, .055, 40, 1, true, -1.05, 2.1), bandM, g, 0, -.02, 0);
  for (const s of [-1, 1]) kit.part(new THREE.CylinderGeometry(.07, .07, .06, 16), 'trim', g, s * R, -.02, 0).rotation.z = Math.PI / 2;
  kit.part(new THREE.BoxGeometry(.04, .1, .32), 'trim', g, 0, R - .02, -.04);
  return { g, r: R, ear: grp(g, R + .04, 0, 0), crown: grp(g, 0, R + .1, 0), update(c) { band.scale.y = 1 + c.beat * .5; } };
}
// Télé : un vieux poste, la spirale à l'écran, deux antennes en V.
function headTele(kit) {
  const g = new THREE.Group();
  kit.part(new THREE.BoxGeometry(.62, .46, .44), 'suit', g);
  kit.part(new THREE.BoxGeometry(.64, .05, .46), 'trim', g, 0, -.2, 0);
  mesh(new THREE.PlaneGeometry(.42, .3), basic(0x0D0B14), g, -.05, .02, .221);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: spiralTex(), color: kit.lightHex, transparent: true, depthWrite: false }));
  sp.scale.setScalar(.22); sp.position.set(-.05, .02, .235); g.add(sp);
  for (let i = 0; i < 2; i++) kit.part(new THREE.CylinderGeometry(.03, .03, .03, 12), 'trim', g, .23, .08 - i * .12, .225).rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) {
    const a = grp(g, s * .06, .23, -.05); a.rotation.z = -s * .45;
    kit.part(new THREE.CylinderGeometry(.01, .01, .3, 6), 'boots', a, 0, .15, 0);
    mesh(new THREE.SphereGeometry(.03, 10, 8), kit.light(1.4, kit.trimHex), a, 0, .31, 0);
  }
  return {
    g, r: .34, ear: grp(g, .32, 0, 0), crown: grp(g, 0, .5, 0),
    update(c) { sp.material.rotation = -c.t * 2; sp.material.opacity = .82 + Math.random() * .18; },
  };
}
// Bocal : une bulle de verre à moitié pleine d'eau, une pousse qui y grandit.
function headBocal(kit) {
  const g = new THREE.Group(), R = .38;
  const green = new THREE.MeshStandardMaterial({ color: 0x6FBF73, roughness: .6 });
  const stem = grp(g, 0, -.24, 0);
  mesh(new THREE.CylinderGeometry(.012, .016, .3, 6), green, stem, 0, .15, 0);
  for (const s of [-1, 1]) { const l = mesh(new THREE.SphereGeometry(.07, 12, 8), green, stem, s * .06, .2 + s * .03, 0); l.scale.set(1, .25, .55); l.rotation.z = s * .5; }
  const bud = mesh(new THREE.SphereGeometry(.045, 12, 10), kit.light(2), stem, 0, .32, 0);
  const waterM = new THREE.MeshStandardMaterial({ color: 0x7FC8E8, roughness: .1, transparent: true, opacity: .45, depthWrite: false });
  const wy = R * .97 * Math.cos(Math.PI * .58);
  mesh(new THREE.SphereGeometry(R * .97, 32, 14, 0, TAU, Math.PI * .58, Math.PI * .42), waterM, g).renderOrder = 2;
  const surf = mesh(new THREE.CircleGeometry(R * .97 * Math.sin(Math.PI * .58), 32), waterM, g, 0, wy, 0); surf.rotation.x = -Math.PI / 2; surf.renderOrder = 2;
  const glass = mesh(new THREE.SphereGeometry(R, 40, 28), new THREE.MeshStandardMaterial({ color: 0xEAF6FF, roughness: .05, metalness: .1, transparent: true, opacity: .25, depthWrite: false }), g);
  glass.renderOrder = 3;
  mesh(new THREE.CapsuleGeometry(.022, .12, 4, 8), basic(0xFFFFFF, { transparent: true, opacity: .8 }), g, -.17, .17, .27).rotation.z = -.7;
  kit.part(new THREE.TorusGeometry(.22, .04, 8, 28), 'trim', g, 0, -R * .84, 0).rotation.x = Math.PI / 2;
  return {
    g, r: R, ear: grp(g, R + .02, 0, 0), crown: grp(g, 0, R + .04, 0),
    update(c) { stem.rotation.z = Math.sin(c.t * 1.3) * .08 + c.beat * .1; stem.rotation.x = c.speedN * .3; bud.scale.setScalar(1 + c.beat * .3); },
  };
}
// Cristal : un icosaèdre teinté de la couleur du cœur, qui tourne lentement.
function headCristal(kit) {
  const g = new THREE.Group(), R = .36, spin = grp(g);
  const geo = new THREE.IcosahedronGeometry(R, 0);
  const col = new THREE.Color(kit.lightHex).lerp(new THREE.Color(0xFFFFFF), .55);
  mesh(geo, new THREE.MeshStandardMaterial({ color: col, flatShading: true, roughness: .12, metalness: .1, transparent: true, opacity: .8 }), spin).castShadow = true;
  const core = mesh(new THREE.SphereGeometry(.11, 16, 12), kit.light(2.6), g);
  kit.part(new THREE.TorusGeometry(.2, .035, 8, 24), 'trim', g, 0, -.3, 0).rotation.x = Math.PI / 2;
  return { g, r: R, ear: grp(g, R, 0, 0), crown: grp(g, 0, R + .06, 0), update(c) { spin.rotation.y += c.dt * .4; core.scale.setScalar(1 + c.beat * .25); } };
}

// Enceinte : une caisse ronde, le woofer pousse sur le kick, le tweeter clignote sur les charleys.
function headEnceinte(kit) {
  const g = new THREE.Group();
  kit.part(new THREE.BoxGeometry(.56, .6, .44), 'suit', g);
  for (const y of [-.3, .3]) kit.part(new THREE.BoxGeometry(.58, .04, .46), 'trim', g, 0, y, 0);
  const F = .222;
  mesh(new THREE.CircleGeometry(.19, 32), basic(0x15121C), g, 0, -.06, F);
  kit.part(new THREE.TorusGeometry(.19, .025, 8, 36), 'trim', g, 0, -.06, F);
  const cone = grp(g, 0, -.06, F);
  kit.part(new THREE.ConeGeometry(.16, .07, 32, 1, true), 'boots', cone, 0, 0, .02).rotation.x = -Math.PI / 2;
  const cap = mesh(new THREE.SphereGeometry(.06, 16, 10, 0, TAU, 0, Math.PI / 2), kit.light(2), cone, 0, 0, .0);
  cap.rotation.x = Math.PI / 2;
  mesh(new THREE.CircleGeometry(.065, 20), basic(0x15121C), g, 0, .19, F);
  const tw = mesh(new THREE.SphereGeometry(.04, 14, 10), kit.light(1.6), g, 0, .19, F);
  return {
    g, r: .34, ear: grp(g, .3, 0, 0), crown: grp(g, 0, .34, 0),
    update(c) {
      const idle = Math.sin(c.t * 1.6) * .1;
      cone.position.z = F + (c.beat * .05 + (c.beat ? 0 : idle * .02));
      cone.scale.setScalar(1 + c.beat * .08);
      tw.scale.setScalar(1 + c.off * .5);
    },
  };
}
// Planète : une boule baguée, un anneau incliné et une petite lune qui tourne.
function headPlanete(kit) {
  const g = new THREE.Group(), R = .34;
  kit.part(new THREE.SphereGeometry(R, 36, 24), 'suit', g);
  for (const y of [-.12, .1]) kit.part(new THREE.CylinderGeometry(R * Math.cos(Math.asin(y / R)) + .004, R * Math.cos(Math.asin(y / R)) + .004, .05, 40, 1, true), 'grey', g, 0, y, 0);
  const core = mesh(new THREE.SphereGeometry(.07, 14, 10), kit.light(2.2), g, 0, 0, R - .03);
  const tilt = grp(g); tilt.rotation.set(.35, 0, .3);
  const ring = kit.part(new THREE.RingGeometry(R + .1, R + .2, 48), 'coat', tilt);
  ring.rotation.x = -Math.PI / 2;
  const moonA = grp(tilt);
  mesh(new THREE.SphereGeometry(.05, 12, 10), kit.light(1.8), moonA, R + .32, 0, 0);
  return {
    g, r: R, ear: grp(g, R + .02, 0, 0), crown: grp(g, 0, R + .06, 0),
    update(c) { moonA.rotation.y += c.dt * (1.2 + c.speedN * 2); core.scale.setScalar(1 + c.beat * .3); tilt.rotation.z = .3 + c.beat * .05; },
  };
}
export const HEADS = { casque: headCasque, visiere: headVisiere, capuche: headCapuche, ecran: headEcran, tele: headTele, enceinte: headEnceinte, bocal: headBocal, lanterne: headLanterne, cristal: headCristal, planete: headPlanete };
export function headFacettes(kit) {
  const g = new THREE.Group(), M = facetMats(kit), R = .22;
  facet(new THREE.IcosahedronGeometry(R, 0), M.suit, g);
  const vis = facet(new THREE.CylinderGeometry(.11, .11, .04, 6), M.dark, g, 0, 0, R * .82); vis.rotation.x = Math.PI / 2;
  const core = mesh(new THREE.CircleGeometry(.04, 6), kit.light(2.4), g, 0, 0, R * .82 + .021);
  facet(new THREE.CylinderGeometry(.04, .04, .07, 6), M.trim, g, 0, R + .02, 0);
  return { g, r: R, ear: grp(g, R + .02, 0, 0), crown: grp(g, 0, R + .07, 0), update(c) { core.scale.setScalar(1 + c.beat * .3); } };
}
