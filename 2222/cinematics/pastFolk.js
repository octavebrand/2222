// Les gens du passé (flash du monolithe, choix du 20/10 sur la planche « Les gens
// du monolithe ») : des scaphandres — combinaison claire, casque, visière cyan,
// bonbonne dans le dos, parfois un sac — et un chien à masque. Ils racontent la
// stèle à l'image : « zone oxygène 13 % », l'air n'est plus respirable.
// Avant = +z local (Object3D.lookAt oriente donc le corps). Géométries et
// matériaux partagés par toute la foule ; makeFolkKit() en crée un jeu par scène,
// libéré par le dispose() habituel (traverse) de l'appelant.
import * as THREE from 'three';

export function makeFolkKit() {
  const suit  = new THREE.MeshLambertMaterial({ color: 0xC9B896, flatShading: true });
  const dark  = new THREE.MeshLambertMaterial({ color: 0x6B5A46, flatShading: true });
  const helm  = new THREE.MeshLambertMaterial({ color: 0xE2DCCD, flatShading: true });
  const tankM = new THREE.MeshLambertMaterial({ color: 0x8C7F6A, flatShading: true });
  const fur   = new THREE.MeshLambertMaterial({ color: 0x7A5A3A, flatShading: true });
  const visorM = new THREE.MeshBasicMaterial({ color: 0x6FF0FF });
  const G = {
    torso: new THREE.BoxGeometry(0.56, 0.78, 0.32),
    head:  new THREE.IcosahedronGeometry(0.27, 1),
    visor: new THREE.BoxGeometry(0.36, 0.13, 0.05),
    leg:   new THREE.BoxGeometry(0.19, 0.92, 0.19).translate(0, -0.46, 0),
    arm:   new THREE.BoxGeometry(0.14, 0.66, 0.14).translate(0, -0.33, 0),
    tank:  new THREE.CylinderGeometry(0.13, 0.13, 0.56, 8),
    bag:   new THREE.BoxGeometry(0.3, 0.34, 0.2).translate(0, -0.72, 0),
    dBody: new THREE.BoxGeometry(0.28, 0.3, 0.72),
    dHead: new THREE.BoxGeometry(0.24, 0.24, 0.3),
    dEars: new THREE.BoxGeometry(0.26, 0.1, 0.06),
    dLeg:  new THREE.BoxGeometry(0.08, 0.38, 0.08).translate(0, -0.19, 0),
    dTail: new THREE.BoxGeometry(0.06, 0.06, 0.32).translate(0, 0, -0.16),
    dMask: new THREE.BoxGeometry(0.2, 0.1, 0.06),
  };
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };

  // visorMat : matériau propre (la silhouette qui se retourne allume la sienne).
  function person({ scale = 1, bag = false, visorMat = visorM } = {}) {
    const g = new THREE.Group();
    g.add(mesh(G.torso, suit, 0, 1.34, 0));
    g.add(mesh(G.head, helm, 0, 1.98, 0));
    // z 0.26 : un sommet de l'icosaèdre du casque pointe à (0, 1.98, 0.27) — plus en
    // retrait, il perçait la visière comme un petit nez.
    const visor = mesh(G.visor, visorMat, 0, 2.0, 0.26); g.add(visor);
    g.add(mesh(G.tank, tankM, 0, 1.42, -0.27));
    const legs = [-0.14, 0.14].map(x => { const l = mesh(G.leg, suit, x, 0.95, 0); g.add(l); return l; });
    const arms = [-0.37, 0.37].map(x => { const a = mesh(G.arm, suit, x, 1.7, 0); g.add(a); return a; });
    if (bag) arms[1].add(mesh(G.bag, dark));
    g.scale.setScalar(scale);
    return { g, legs, arms, visor };
  }

  function dog() {
    const g = new THREE.Group();
    g.add(mesh(G.dBody, fur, 0, 0.5, 0));
    g.add(mesh(G.dHead, fur, 0, 0.72, 0.46));
    g.add(mesh(G.dEars, fur, 0, 0.86, 0.4));
    g.add(mesh(G.dMask, visorM, 0, 0.7, 0.62));
    const tail = mesh(G.dTail, fur, 0, 0.62, -0.36); tail.rotation.x = -0.6; g.add(tail);
    const legs = [[-0.1, 0.25], [0.1, 0.25], [-0.1, -0.25], [0.1, -0.25]].map(([x, z]) => { const l = mesh(G.dLeg, fur, x, 0.38, z); g.add(l); return l; });
    g.scale.setScalar(1.15);
    return { g, legs, arms: [], tail };
  }

  return { person, dog };
}

// Marche : jambes et bras en opposition (un quadrupède : diagonales ensemble).
export function animateWalk(f, phase, moving = true) {
  const a = moving ? 1 : 0;
  f.legs.forEach((l, i) => { l.rotation.x = Math.sin(phase + (f.legs.length === 4 ? (i === 0 || i === 3 ? 0 : Math.PI) : i * Math.PI)) * 0.5 * a; });
  f.arms.forEach((m, i) => { m.rotation.x = Math.sin(phase + i * Math.PI + Math.PI) * 0.4 * a; });
  if (f.tail) f.tail.rotation.y = Math.sin(phase * 2) * 0.5 * a;
}
