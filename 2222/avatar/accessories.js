// Accessoires de la sonde, accrochés aux ancrages du style (tête, cou, taille, hanche), cumulables.
import * as THREE from 'three';
import { TAU, clamp, lerp, rs, mesh, grp, glowSprite, vspring, _p } from './parts.js';

export function makeAccessories(kit, b, set) {
  const parts = [];
  // Ce qui flotte à part du corps (nuage, compagnon, ballon) vit dans le monde, sous un seul groupe
  // qu'on cache avec la sonde (vue FPS, vue de haut).
  const world = grp(kit.fx.parent);
  // Le centre de la tête (ou de la boule de la Sonde v1) et son rayon, lus sur l'ancrage du sommet.
  const hg = b.anchors.crown.parent, hr = b.anchors.crown.position.y, hw = b.anchors.ear.position.x;
  // Orbite : un anneau et trois satellites autour de la tête.
  if (set.has('orbite')) {
    const tilt = grp(hg); tilt.rotation.set(.4, 0, -.25);
    const spin = grp(tilt), R = Math.max(hr, hw) + .2;
    kit.part(new THREE.TorusGeometry(R, .01, 6, 80), 'trim', spin).rotation.x = Math.PI / 2;
    const dots = [0, 1, 2].map(i => { const d = mesh(new THREE.SphereGeometry(.035, 12, 10), kit.light(2), spin); const a = i / 3 * TAU; d.position.set(Math.cos(a) * R, 0, Math.sin(a) * R); return d; });
    parts.push({ update(c) { spin.rotation.y += c.dt * (.8 + c.speedN * 2); tilt.rotation.z = -.25 + Math.sin(c.t * .7) * .08; dots.forEach((d, i) => d.scale.setScalar(1 + (i === c.beatI % 3 ? c.beat * 1.2 : 0))); }, dispose() { tilt.parent?.remove(tilt); } });
  }
  // Casque audio : un arceau par-dessus la tête, deux gros écouteurs qui s'allument sur le kick.
  if (set.has('audio')) {
    const g = grp(hg), W = hw + .04;
    const band = kit.part(new THREE.TorusGeometry(W, .03, 8, 36, Math.PI), 'grey', g);
    band.scale.y = Math.max(1, (hr + .03) / W);
    const cups = [-1, 1].map(s => {
      const cg = grp(g, s * (W + .02), 0, 0); cg.rotation.z = Math.PI / 2;
      kit.part(new THREE.CylinderGeometry(.12, .12, .09, 24), 'boots', cg);
      kit.part(new THREE.TorusGeometry(.11, .03, 8, 24), 'trim', cg, 0, -s * .05, 0).rotation.x = Math.PI / 2;
      const led = mesh(new THREE.CircleGeometry(.06, 20), kit.light(1.8), cg, 0, s * .047, 0); led.rotation.x = -s * Math.PI / 2;
      return { cg, led };
    });
    parts.push({ update(c) { cups.forEach(({ cg }) => cg.scale.setScalar(1 + c.beat * .1)); }, dispose() { g.parent?.remove(g); } });
  }
  // Nuage : un petit nuage qui suit la tête avec du retard et pleut dessus.
  if (set.has('nuage')) {
    const cl = grp(world), puffs = grp(cl);
    const cm = new THREE.MeshPhongMaterial({ color: 0xFFFFFF, shininess: 4 });
    for (const [x, y, z, r] of [[0, 0, 0, .17], [-.17, -.04, .02, .12], [.17, -.04, -.01, .13], [.07, .08, .05, .12], [-.08, .06, -.06, .11]]) mesh(new THREE.SphereGeometry(r, 18, 12), cm, puffs, x, y, z).castShadow = true;
    const vs = vspring(22, 5), a = new THREE.Vector3(), tgt = new THREE.Vector3();
    let acc = 0;
    parts.push({
      update(c) {
        b.anchors.crown.getWorldPosition(a);
        tgt.set(a.x, a.y + .6 + (c.helice ? .35 : 0), a.z);
        const p = vs.step(tgt, c.dt);
        cl.position.copy(p);
        cl.rotation.z = clamp((p.x - a.x) * -1.5, -.4, .4);
        puffs.scale.set(1 + c.beat * .12, 1 - c.beat * .1, 1 + c.beat * .12);
        acc += c.dt * 22;
        while (acc >= 1) { acc -= 1; _p.set(p.x + rs() * .2, p.y - .1, p.z + rs() * .1); kit.fx.emit(_p, 0, -2.2, 0, .45, .05, .03, 0x6FA8FF, .85, -9); }
      },
      dispose() { world.remove(cl); },
    });
  }
  // Compagnon : une Sonde v1 en miniature qui suit en flottant, et saute sur le kick.
  if (set.has('compagnon')) {
    const cp = grp(world), ball = grp(cp);
    kit.part(new THREE.SphereGeometry(.13, 24, 16), 'suit', ball);
    kit.part(new THREE.TorusGeometry(.132, .012, 6, 40), 'trim', ball).rotation.y = Math.PI / 2;
    mesh(new THREE.SphereGeometry(.03, 10, 8), kit.light(2.4), ball, 0, 0, .125);
    const glow = glowSprite(.35, kit.lightHex, .3); glow.position.z = .12; ball.add(glow);
    const vs = vspring(9, 3.4), off = new THREE.Vector3(), lookAt = new THREE.Vector3();
    let hop = 0;
    parts.push({
      update(c) {
        off.set(-.75, .75 + Math.sin(c.t * 2.3) * .06, -.35);
        b.root.localToWorld(off);
        const p = vs.step(off, c.dt);
        if (c.beatHit) hop = 1;
        hop = Math.max(0, hop - c.dt * 5);
        cp.position.set(p.x, p.y + Math.sin(hop * Math.PI) * .12, p.z);
        // Il regarde dans la même direction que la sonde, un peu vers elle.
        b.root.getWorldPosition(lookAt); lookAt.y = p.y;
        cp.rotation.y = lerp(b.root.rotation.y, Math.atan2(lookAt.x - p.x, lookAt.z - p.z), .35);
        ball.rotation.x = c.speedN * .4;
        ball.scale.set(1 + hop * .15, 1 - hop * .15, 1 + hop * .15);
      },
      dispose() { world.remove(cp); },
    });
  }
  // Ballon : attaché à la ceinture, il suit avec du retard et tire sur sa ficelle.
  if (set.has('ballon')) {
    const bal = grp(world);
    const bm = new THREE.MeshPhongMaterial({ color: kit.lightHex, shininess: 80 });
    const sph = mesh(new THREE.SphereGeometry(.2, 24, 18), bm, bal); sph.scale.set(1, 1.15, 1); sph.castShadow = true;
    mesh(new THREE.ConeGeometry(.035, .05, 10), bm, bal, 0, -.24, 0).rotation.x = Math.PI;
    const vs = vspring(16, 3.2), a = new THREE.Vector3(), tgt = new THREE.Vector3(), knot = new THREE.Vector3(), mid = new THREE.Vector3();
    const smat = new THREE.MeshPhongMaterial({ color: kit.fx.cable });
    let tube = null;
    parts.push({
      update(c) {
        b.anchors.hip.getWorldPosition(a);
        tgt.set(a.x + .25, a.y + 1.3, a.z - .2);
        const p = vs.step(tgt, c.dt);
        bal.position.copy(p);
        bal.rotation.z = clamp((a.x - p.x) * .8, -.5, .5); bal.rotation.x = clamp((p.z - a.z) * .8, -.5, .5);
        knot.set(0, -.26, 0).applyEuler(bal.rotation).add(p);
        mid.lerpVectors(a, knot, .5); mid.x += .05;
        if (tube) { world.remove(tube); tube.geometry.dispose(); }
        tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a.clone(), mid.clone(), knot.clone()), 16, .006, 4), smat);
        world.add(tube);
      },
      dispose() { world.remove(bal); if (tube) { world.remove(tube); tube.geometry.dispose(); } },
    });
  }
  // Fleur : piquée sur le côté du crâne, elle ploie quand on court.
  if (set.has('fleur')) {
    const g = grp(b.anchors.crown, .14, -.07, .04); g.rotation.z = -.45;
    const green = new THREE.MeshPhongMaterial({ color: 0x6FBF73 });
    mesh(new THREE.CylinderGeometry(.012, .012, .2, 6), green, g, 0, .1, 0);
    const fh = grp(g, 0, .21, 0); fh.rotation.x = .9;
    const petal = new THREE.MeshPhongMaterial({ color: 0xFFFFFF });
    for (let i = 0; i < 5; i++) { const t = i / 5 * TAU; mesh(new THREE.SphereGeometry(.05, 12, 8), petal, fh, Math.cos(t) * .055, 0, Math.sin(t) * .055).scale.set(1, .35, 1); }
    mesh(new THREE.SphereGeometry(.035, 12, 8), kit.light(1.5), fh, 0, .015, 0);
    parts.push({ update(c) { g.rotation.x = Math.sin(c.t * 2) * .08 + c.speedN * .5 - c.beat * .2; }, dispose() { g.parent?.remove(g); } });
  }
  return { world, update(c) { parts.forEach(p => p.update(c)); }, dispose() { parts.forEach(p => p.dispose()); world.parent?.remove(world); } };
}
