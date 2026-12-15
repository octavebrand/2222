// Bobines d'archive de la station de la montagne (Pluie infinie) : un clip muet par montée du monte-charge
// (levels/station.js), sans un mot (planche du 10/11 : l'image parle, angle « on se prend pour des
// dieux »). Chaque bobine a sa scène et son canvas, posés au-dessus du jeu et du HUD le temps du clip.
// Image propre, dans la palette des flashs du passé des stèles (monolithOcean.js : ciel blafard, sable),
// et leur grésillement (lignes, franges rouge et cyan) aux collures, à l'entrée et à la sortie ; le vieux
// film sépia ne raccordait pas avec le jeu (11/11). Pas la boucle des cinematics/ : elle ne tourne pas
// pendant le mode de tir. Rejouée à chaque montée, partie après partie (11/11 : le joueur peut vouloir
// les revoir ; Échap la passe).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { playNoise, getSfxContext } from '../audio/sfx.js';
import { audioManager } from '../audio/AudioManager.js';
import { pixelRatio, isLite } from '../quality.js';

const FADE_IN = 0.5, FADE_OUT = 0.6, GLITCH = 0.22;
// Temps des bobines = temps réel × PACE : écrites trop vives (retour du 11/11), on les étire d'un bloc,
// son compris (sound reçoit la conversion des délais).
const PACE = 0.7;

let _cur = null;
export function isReelPlaying() { return !!_cur; }

// Relief de la maquette : une cuvette au centre (le piquet, la tour), un cercle de montagnes au loin.
function _h(x, z) {
  const r = Math.hypot(x, z);
  const hills = Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.04 + 0.4) * 5 + Math.sin(x * 0.11 + 2.1) * Math.cos(z * 0.09 + 1.7) * 2;
  const ring = Math.max(0, r - 75) * 0.32 * (1 + 0.4 * Math.sin(Math.atan2(z, x) * 5 + 1));
  return hills * Math.min(1, r / 20) * (z > 0 ? 0.5 : 1) + ring;
}

// Boue séchée : cellules de Voronoï raccordables (distances prises sur le tore), teinte un peu
// différente par plaque, fente fine et peu contrastée entre deux. Sans le filtre du premier jet, des
// traits tirés au hasard se voyaient trop (11/11).
function _crackTex() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S), d = img.data;
  const P = [];
  for (let i = 0; i < 34; i++) P.push([Math.random() * S, Math.random() * S, Math.random()]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let f1 = 1e9, f2 = 1e9, id = 0;
    for (const [px, py, v] of P) {
      let dx = Math.abs(x - px), dy = Math.abs(y - py);
      dx = Math.min(dx, S - dx); dy = Math.min(dy, S - dy);
      const dd = dx * dx + dy * dy;
      if (dd < f1) { f2 = f1; f1 = dd; id = v; } else if (dd < f2) f2 = dd;
    }
    const e = Math.sqrt(f2) - Math.sqrt(f1);
    const k = (0.95 + id * 0.06) * (e < 7 ? 0.97 + e * 0.004 : 1) * (e < 1.6 ? 0.72 : 1) * (0.98 + Math.random() * 0.04);
    const o = (y * S + x) * 4;
    d[o] = 0xC4 * k; d[o + 1] = 0x90 * k; d[o + 2] = 0x5A * k; d[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 40); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// Grain rond et flou pour les Points (sinon des carrés).
function _dot() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

// La montagne d'autrefois, commune aux bobines : ciel, soleil, relief craquelé, arbres morts, cailloux, sable
// qui court au ras du sol. tick(t) anime le sable.
function _mountain() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xE6D6B0, 60, 260);
  const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });

  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    // Dégradé du ciel de sky.js, aux couleurs du passé de l'océan (PAST_SKY de monolithOcean.js).
    uniforms: { uLight: { value: 1 }, uTop: { value: new THREE.Color(0x8FB0C8) }, uMid: { value: new THREE.Color(0xD9CBA4) }, uBot: { value: new THREE.Color(0xF2E3BF) } },
    vertexShader: 'varying float vY; void main(){ vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform float uLight; uniform vec3 uTop, uMid, uBot; varying float vY; void main(){ float t = clamp((vY + 1.) / 2., 0., 1.); vec3 c = t < .15 ? uBot : t < .4 ? mix(uBot, uMid, (t - .15) / .25) : mix(uMid, uTop, (t - .4) / .6); gl_FragColor = vec4(c * uLight, 1.); }',
  }));
  scene.add(sky);
  const sun = new THREE.Mesh(new THREE.CircleGeometry(14, 32), new THREE.MeshBasicMaterial({ color: 0xFFFBEF, fog: false }));
  sun.position.set(70, 62, -300); sun.lookAt(0, 0, 0); scene.add(sun);
  const halo = new THREE.Mesh(new THREE.CircleGeometry(40, 32), new THREE.MeshBasicMaterial({ color: 0xFFF3D8, fog: false, transparent: true, opacity: 0.25, depthWrite: false }));
  halo.position.set(0, 0, 3); sun.add(halo);

  const hemi = new THREE.HemisphereLight(0xFFE6B8, 0x5A3418, 0.7); scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xFFF4DC, 2.4); dir.position.set(40, 60, -80); scene.add(dir);

  const ground = new THREE.PlaneGeometry(320, 320, 110, 110); ground.rotateX(-Math.PI / 2);
  const pos = ground.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, _h(pos.getX(i), pos.getZ(i)));
  ground.computeVertexNormals();
  const groundMesh = new THREE.Mesh(ground, lam(0xFFFFFF, { map: _crackTex() })); scene.add(groundMesh);

  // Arbres morts : tronc et trois branches fusionnés, instanciés.
  const limb = (len, r, rx, rz, y) => { const g = new THREE.CylinderGeometry(r * 0.6, r, len, 5); g.translate(0, len / 2, 0); g.rotateX(rx); g.rotateZ(rz); g.translate(0, y, 0); return g; };
  const treeGeo = mergeGeometries([limb(3.4, 0.22, 0, 0, 0), limb(1.6, 0.12, 0.2, 0.9, 2.0), limb(1.3, 0.1, -0.3, -0.8, 2.6), limb(1.0, 0.08, 0.7, 0.2, 3.0)]);
  const trees = [[-14, 12], [-22, -4], [17, 6], [26, -10], [-8, -18], [9, -24], [-31, 16], [34, 14], [-40, -20], [42, -26], [4, 18]];
  const treeMesh = new THREE.InstancedMesh(treeGeo, lam(0x5A3A22), trees.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  trees.forEach(([x, z], k) => {
    q.setFromEuler(e.set((k % 3 - 1) * 0.08, k * 1.7, (k % 2 - 0.5) * 0.12));
    m4.compose(p.set(x, _h(x, z) - 0.1, z), q, s.setScalar(0.9 + (k % 4) * 0.2));
    treeMesh.setMatrixAt(k, m4);
  });
  scene.add(treeMesh);

  const rockMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), lam(0x9A6E44), 40);
  for (let k = 0; k < 40; k++) {
    const a = k * 2.399, r = 8 + (k * 7.3) % 46, x = Math.cos(a) * r, z = Math.sin(a) * r;
    q.setFromEuler(e.set(k, k * 0.7, 0));
    m4.compose(p.set(x, _h(x, z), z), q, s.set(0.4 + (k % 5) * 0.25, 0.3 + (k % 3) * 0.15, 0.5 + (k % 4) * 0.2));
    rockMesh.setMatrixAt(k, m4);
  }
  scene.add(rockMesh);

  const M = 600, drift = new Float32Array(M * 3), driftX = [];
  for (let i = 0; i < M; i++) { driftX.push(Math.random() * 90); drift[i * 3 + 2] = Math.random() * 60 - 20; }
  const driftGeo = new THREE.BufferGeometry(); driftGeo.setAttribute('position', new THREE.BufferAttribute(drift, 3));
  scene.add(new THREE.Points(driftGeo, new THREE.PointsMaterial({ color: 0xF0D8A8, size: 0.2, map: _dot(), transparent: true, opacity: 0.6, depthWrite: false })));

  return {
    scene, lam, sky, sun, hemi, dir, ground: groundMesh,
    tick(t) {
      for (let i = 0; i < M; i++) {
        const x = ((driftX[i] - t * (6 + (i % 7))) % 90 + 90) % 90 - 45;
        drift[i * 3] = x;
        drift[i * 3 + 1] = _h(x, drift[i * 3 + 2]) + 0.15 + 0.25 * Math.abs(Math.sin(t * 3 + i));
      }
      driftGeo.attributes.position.needsUpdate = true;
    },
  };
}

// Fin de la bobine 1 = début de la bobine 2 : même cadre.
const WIDE = { pos: new THREE.Vector3(0, 10, 30), look: new THREE.Vector3(0, 5.5, -24) };

// ── Bobine 1 : la montagne morte ─────────────────────────────────────────────
// Montagne ocre et craquelée sous un soleil blanc, arbres morts ; au centre, le piquet de géomètre là où
// la tour s'élèvera (bobine 2, même cadre). Plan large qui avance à peine. La chaleur : le soleil qui
// éblouit (flare qui respire) et l'air qui tremble sur l'horizon (post, passe du grésillement).
function _bobine1() {
  const W = _mountain(), { scene, lam } = W;

  // Le piquet et son fanion, au centre : là où la tour poussera.
  const stake = new THREE.Group(); stake.position.set(0, _h(0, 0), 0); scene.add(stake);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.8, 5), lam(0x3A2A18)); pole.position.y = 1.4; stake.add(pole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.55, 6, 1), new THREE.MeshLambertMaterial({ color: 0xC8402E, side: THREE.DoubleSide }));
  flag.geometry.translate(0.5, 0, 0); flag.position.y = 2.5; stake.add(flag);
  const flagBase = flag.geometry.attributes.position.array.slice();
  const halo = W.sun.children[0];

  const camera = new THREE.PerspectiveCamera(42, 1, 0.3, 900);
  const c0 = new THREE.Vector3(0, 15, 48);

  return {
    scene, camera, duration: 6.5, sunPos: W.sun.position,
    update(t, u) {
      camera.position.lerpVectors(c0, WIDE.pos, u);
      camera.lookAt(WIDE.look);
      W.tick(t);
      halo.scale.setScalar(1 + 0.08 * Math.sin(t * 2.1) + 0.04 * Math.sin(t * 5.3));
      const fp = flag.geometry.attributes.position;
      for (let i = 0; i < fp.count; i++) fp.setZ(i, flagBase[i * 3 + 2] + Math.sin(t * 9 - flagBase[i * 3] * 6) * 0.1 * flagBase[i * 3]);
      fp.needsUpdate = true;
    },
    post: t => ({ flare: 0.85 + 0.15 * Math.sin(t * 2.1) + 0.05 * Math.sin(t * 7.7), haze: 1, hazeY: 0.6 }),
    sound(s) {
      // Rafales de vent sec, le sable qui crépite, et le sifflement aigu de la chaleur.
      for (let k = 0; k < 5; k++) playNoise(320 + k * 40, { dur: s(2.6), vol: 0.07, to: 200, q: 0.5, delay: s(k * 1.3) });
      for (let k = 0; k < 30; k++) playNoise(4000 + Math.random() * 3000, { dur: 0.03, vol: 0.02, type: 'highpass', delay: s(Math.random() * 6.2) });
      playNoise(5600, { dur: s(6.3), vol: 0.018, to: 6400, q: 8 });
    },
  };
}

// ── Bobine 2 : on bâtit ──────────────────────────────────────────────────────
// Même cadre que la bobine 1, en accéléré : les jours défilent (soleil qui file, lumière qui bat), la
// tour monte tronçon par tronçon dans ses échafaudages, la grue pose un anneau entre deux, les
// scaphandres s'agitent au pied et sur le chantier. Coupe : contre-plongée sur la tour finie, seule
// dans un ciel vide, sans grue ni échafaudage ; le chantier se tait.
// Maquette à 0,45 de la tour de mountains.js (TOWER_H 40, SHAFT_R 4,4) pour tenir dans le cadre large.
const TS = 0.45, TH = 40 * TS, R0 = 4.4 * TS, R1 = 3.3 * TS;
const BUILD_A = 0.5, BUILD_D = 0.72, CUT = 5.3, DAY = 1.15;

// La tour neuve de la maquette, sur le piquet de la bobine 1 : socle, six tronçons, anneaux, sommet
// (verrière, turbine). glass et blades pour l'allumage (bobine 3).
function _tower(W) {
  const { scene, lam } = W, y0 = _h(0, 0);
  const tower = new THREE.Group(); tower.position.set(0, y0, 0); scene.add(tower);
  const add = (geo, mat, y, parent = tower) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; parent.add(m); return m; };
  const base = add(new THREE.CylinderGeometry(6 * TS, 6.6 * TS, 2.4 * TS, 24), lam(0x9AA0A8), -0.2);
  const rad = y => R0 - (R0 - R1) * y / TH;
  const sections = [], rings = [];
  for (let k = 0; k < 6; k++) {
    const ya = k * TH / 6, yb = (k + 1) * TH / 6;
    const g = new THREE.CylinderGeometry(rad(yb), rad(ya), yb - ya, 24); g.translate(0, (yb - ya) / 2, 0);
    sections.push(add(g, lam(0xB9C7D3), ya));
    if (k) { const r = add(new THREE.TorusGeometry(rad(ya) + 0.03, 0.22 * TS * 1.1, 6, 32), lam(k % 2 ? 0x8E96A3 : 0xC9D3DC), ya); r.rotation.x = Math.PI / 2; rings.push(r); }
  }
  const top = new THREE.Group(); top.position.y = TH; tower.add(top);
  add(new THREE.CylinderGeometry(4.6 * TS, 3.6 * TS, 3 * TS, 24), lam(0x8E96A3), 1.5 * TS, top);
  const glass = add(new THREE.CylinderGeometry(4.2 * TS, 4.2 * TS, 1.8 * TS, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0x6E7E8A, side: THREE.DoubleSide }), 3.9 * TS, top);
  add(new THREE.CylinderGeometry(4.4 * TS, 4.4 * TS, 1.2 * TS, 24), lam(0x8E96A3), 5.4 * TS, top);
  add(new THREE.TorusGeometry(4.1 * TS, 0.3 * TS, 8, 32), lam(0xC9D3DC), 6.1 * TS, top).rotation.x = Math.PI / 2;
  const blades = new THREE.Group(); blades.position.y = 6.1 * TS; top.add(blades);
  for (let k = 0; k < 9; k++) {
    const b = add(new THREE.BoxGeometry(0.5 * TS, 0.1 * TS, 3.4 * TS), lam(0xC9D3DC), 0, blades), a = k / 9 * Math.PI * 2;
    b.position.x = Math.sin(a) * 1.9 * TS; b.position.z = Math.cos(a) * 1.9 * TS; b.rotation.set(0.35, a, 0);
  }
  return { tower, base, sections, rings, top, glass, blades };
}

// Scaphandre : corps et casque fusionnés pour l'instanciation.
function _suitGeo() {
  const body = new THREE.CapsuleGeometry(0.2, 0.3, 3, 6); body.translate(0, 0.35, 0);
  const head = new THREE.SphereGeometry(0.19, 8, 6); head.translate(0, 0.82, 0);
  return mergeGeometries([body, head]);
}

function _bobine2() {
  const W = _mountain(), { scene, lam } = W;
  const y0 = _h(0, 0);
  const { base, sections, rings, top } = _tower(W);

  // Échafaudage : treillis carré autour du fût, dévoilé étage par étage (drawRange), toujours un peu
  // au-dessus du tronçon en cours.
  const SW = R0 + 0.6, LV = 1.5, NL = Math.ceil((TH + 4 * TS) / LV), pts = [];
  const C = [[-SW, -SW], [SW, -SW], [SW, SW], [-SW, SW]];
  for (let l = 0; l < NL; l++) {
    const ya = l * LV, yb = ya + LV;
    for (let c = 0; c < 4; c++) {
      const [x, z] = C[c], [x2, z2] = C[(c + 1) % 4];
      pts.push(x, ya, z, x, yb, z);              // montant
      pts.push(x, yb, z, x2, yb, z2);            // lisse
      pts.push(x, ya, z, x2, yb, z2);            // diagonale
    }
  }
  const scafGeo = new THREE.BufferGeometry(); scafGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const scaf = new THREE.LineSegments(scafGeo, new THREE.LineBasicMaterial({ color: 0x5A3A22 }));
  scaf.position.y = y0; scene.add(scaf);
  const PER_LEVEL = 4 * 3 * 2;

  // Grue à tour : mât, flèche qui pivote entre le tas de pièces et la tour, chariot, câble, crochet.
  const CX = 6.5, CZ = -3.5, CH = TH + 5;
  const crane = new THREE.Group(); crane.position.set(CX, _h(CX, CZ), CZ); scene.add(crane);
  const add = (geo, mat, y, parent) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; parent.add(m); return m; };
  const yellow = lam(0xD8B04A);
  add(new THREE.BoxGeometry(0.5, CH, 0.5), yellow, CH / 2, crane);
  const jib = new THREE.Group(); jib.position.y = CH; crane.add(jib);
  const reach = Math.hypot(CX, CZ);
  const arm = add(new THREE.BoxGeometry(reach + 2, 0.35, 0.35), yellow, 0, jib); arm.position.x = (reach + 2) / 2;
  const back = add(new THREE.BoxGeometry(4, 0.35, 0.35), yellow, 0, jib); back.position.x = -2;
  const weight = add(new THREE.BoxGeometry(1.2, 1.0, 0.9), lam(0x6E7E8C), -0.6, jib); weight.position.x = -3.4;
  add(new THREE.BoxGeometry(0.9, 0.8, 0.8), lam(0x8E96A3), -0.6, jib).position.x = 0.7;
  const cable = add(new THREE.CylinderGeometry(0.03, 0.03, 1, 4), lam(0x2A2018), 0, jib); cable.position.x = reach;
  const load = add(new THREE.TorusGeometry(R0, 0.22 * TS * 1.1, 6, 24), lam(0xC9D3DC), 0, jib); load.position.x = reach; load.rotation.x = Math.PI / 2;
  const OVER = Math.atan2(CZ, -CX), PICK = OVER + 1.7;   // rotation.y : +X local de la flèche vers la tour

  // Scaphandres : corps et casque fusionnés, instanciés ; ils changent de place par à-coups (accéléré).
  const NW = 18, workers = new THREE.InstancedMesh(_suitGeo(), lam(0xE2D8C0), NW);
  workers.frustumCulled = false;
  scene.add(workers);
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), qq = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), yAx = new THREE.Vector3(0, 1, 0);
  const hash = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

  const camera = new THREE.PerspectiveCamera(42, 1, 0.3, 900);
  const low = new THREE.Vector3(2.6, y0 + 1.2, 9), lowEnd = new THREE.Vector3(1.8, y0 + 0.9, 6.5);
  const lookA = new THREE.Vector3(0, y0 + TH * 0.3, 0), lookB = new THREE.Vector3(0, y0 + TH + 3, 0);
  // Le cadre large recule et lève les yeux à mesure que la tour monte.
  const farPos = new THREE.Vector3(0, 15, 52), farLook = new THREE.Vector3(0, 9.5, 0), lookNow = new THREE.Vector3();
  const sunAt = new THREE.Vector3();

  return {
    scene, camera, duration: 8.4,
    update(t) {
      W.tick(t);
      const built = t >= CUT;
      // Avancement : nombre de tronçons montés (fractionnaire) ; la tour finie après la coupe.
      const prog = built ? 6 : Math.max(0, Math.min(6, (t - BUILD_A) / BUILD_D));
      const done = Math.floor(prog), frac = prog - done;
      base.scale.y = built ? 1 : Math.min(1, t / BUILD_A + 0.05);
      sections.forEach((m, k) => { m.visible = prog > k; m.scale.y = Math.max(0.001, Math.min(1, prog - k)); });
      rings.forEach((r, k) => { r.visible = done >= k + 1; });
      top.visible = prog >= 6;
      const hTop = built ? TH : (done + Math.min(1, frac)) * TH / 6;
      scaf.visible = crane.visible = workers.visible = !built;
      if (!built) {
        scafGeo.setDrawRange(0, Math.min(NL, Math.ceil((hTop + 2) / LV)) * PER_LEVEL);
        // Un aller-retour de flèche par tronçon : au-dessus de la tour à chaque anneau posé.
        const swing = 0.5 - 0.5 * Math.cos(frac * Math.PI * 2);
        jib.rotation.y = done >= 6 ? OVER + 0.6 : OVER + (PICK - OVER) * swing;
        // Crochet : chargé, il descend l'anneau sur le tronçon ; à vide, il pend plus haut.
        const hookY = y0 + hTop + (frac > 0.5 ? 1.2 + (1 - frac) * 6 : 4);
        load.visible = frac > 0.5 && done < 5;
        load.position.y = Math.min(-0.5, hookY - crane.position.y - CH);
        cable.scale.y = -load.position.y; cable.position.y = load.position.y / 2;
        const step = Math.floor(t * 8);
        for (let i = 0; i < NW; i++) {
          const up = i < 4 && hTop > 2;   // quelques-uns sur le chantier, en haut
          const a = hash(step * 31 + i) * Math.PI * 2, r = up ? SW - 0.2 : 3.4 + hash(step * 17 + i * 3) * 5;
          const x = Math.cos(a) * r, z = Math.sin(a) * r;
          v.set(x, up ? y0 + Math.max(0, hTop - 0.2) : _h(x, z), z);
          m4.compose(v, qq.setFromAxisAngle(yAx, a), one);
          workers.setMatrixAt(i, m4);
        }
        workers.instanceMatrix.needsUpdate = true;
        // Les jours défilent : le soleil file d'est en ouest, la lumière bat.
        const day = (t / DAY) % 1, sa = day * Math.PI;
        sunAt.set(Math.cos(sa) * 300, 20 + Math.sin(sa) * 140, -260);
        W.sun.position.copy(sunAt); W.sun.lookAt(0, 0, 0);
        const light = 0.55 + 0.45 * Math.sin(sa);
        W.dir.position.set(Math.cos(sa) * 80, 10 + Math.sin(sa) * 50, 60);   // de face : la tour à contre-jour devenait noire
        W.dir.intensity = 2.6 * light; W.hemi.intensity = 0.4 + 0.4 * light;
        W.sky.material.uniforms.uLight.value = 0.7 + 0.3 * light;
        const f = Math.min(1, Math.max(0, (t - 0.3) / (CUT - 0.8))), kf = f * f * (3 - 2 * f);
        camera.position.lerpVectors(WIDE.pos, farPos, kf);
        camera.lookAt(lookNow.lerpVectors(WIDE.look, farLook, kf));
      } else {
        W.sun.position.set(-90, 150, -260); W.sun.lookAt(0, 0, 0);
        W.dir.position.set(-30, 22, 45); W.dir.intensity = 2.6; W.hemi.intensity = 0.9;
        W.sky.material.uniforms.uLight.value = 1;
        const u = (t - CUT) / (8.4 - CUT), k = u * u * (3 - 2 * u);
        camera.position.lerpVectors(low, lowEnd, k);
        camera.lookAt(v.lerpVectors(lookA, lookB, k));
      }
    },
    cuts: [CUT],
    sound(s) {
      // Martèlements de plus en plus serrés, grincements de la grue à chaque anneau, puis le silence.
      for (let d = BUILD_A * 0.6; d < CUT - 0.1;) {
        playNoise(1600 + Math.random() * 1800, { dur: 0.05, vol: 0.07, q: 9, delay: s(d) });
        d += 0.34 - 0.27 * (d / CUT);
      }
      for (let k = 0; k < 6; k++) playNoise(260, { dur: s(0.5), vol: 0.06, to: 150, q: 14, delay: s(BUILD_A + k * BUILD_D + BUILD_D * 0.5) });
      playNoise(300, { dur: s(3), vol: 0.04, to: 220, q: 0.5, delay: s(CUT + 0.2) });
    },
  };
}

// ── Bobine 3 : on convoque le ciel ───────────────────────────────────────────
// Personne (retour du 11/11). La tour seule en plan large, la caméra en fait le tour ; la verrière s'allume, la
// turbine se lance. Coupe : contre-plongée au pied de la tour ; les spores montent du sommet dans un
// faisceau, les nuages naissent de rien autour de la tour et s'enroulent en spirale jusqu'à couvrir le
// ciel. Le regard redescend vers l'horizon : sous les nuages, la pluie commence à tomber, par endroits
// d'abord. Le bourdonnement du Cœur monte jusqu'à saturer.
const LIGHT_ON = 2.2, CUT3 = 3.8, SPORES = 4.0, CLOUDS = 4.6, RAIN3 = 9.0, END3 = 12.5;

function _bobine3() {
  const W = _mountain(), { scene, lam } = W;
  const y0 = _h(0, 0), T = _tower(W), topY = y0 + TH + 6.1 * TS;
  const ss = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), yAx = new THREE.Vector3(0, 1, 0);

  // Faisceau de spores : une colonne de grains qui monte du sommet et s'évase, et sa lueur.
  const NS = 600, sp = new Float32Array(NS * 3), spSeed = [];
  for (let i = 0; i < NS; i++) spSeed.push({ o: Math.random(), a: Math.random() * Math.PI * 2, w: 0.5 + Math.random() });
  const spGeo = new THREE.BufferGeometry(); spGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const spMat = new THREE.PointsMaterial({ color: 0xFFFFFF, size: 0.35, map: _dot(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  scene.add(new THREE.Points(spGeo, spMat));
  const beamGeo = new THREE.CylinderGeometry(3.5, 0.9, 70, 24, 1, true); beamGeo.translate(0, 35, 0);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xFFF6E0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const beam = new THREE.Mesh(beamGeo, beamMat); beam.position.set(0, topY, 0); scene.add(beam);

  // Nuages : deux bras de spirale qui naissent près de la tour et s'étendent en tournant.
  const NK = 140, clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), lam(0xD2D6DE, { emissive: 0x8A8E98, flatShading: false }), NK);   // vus d'en dessous : sans lueur propre, des rochers noirs
  const ck = [];
  for (let i = 0; i < NK; i++) { const k = i / NK; ck.push({ k, a0: (i % 2) * Math.PI + k * 6.5 + Math.random() * 0.4, born: CLOUDS + k * 4, y: TH + 9 + k * 7 + Math.random() * 2, size: 2.6 + k * 10 + Math.random() * 2.5, x: 0, z: 0 }); }
  clouds.frustumCulled = false;
  scene.add(clouds);

  // Pluie : des traits sous les nuages déjà formés, chacun rattaché à un nuage (il tourne avec lui) ;
  // les premiers partent à RAIN3, les autres s'y mettent un à un, d'où des rideaux qui s'épaississent.
  const NR = 3200, rain = new Float32Array(NR * 6), rs = [];
  for (let i = 0; i < NR; i++) {
    const c = 20 + Math.floor(Math.random() * (NK - 20)), a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * ck[c].size * 0.8;
    rs.push({ c, dx: Math.cos(a) * r, dz: Math.sin(a) * r, start: RAIN3 + (ck[c].k * 1.6 + Math.random() * 1.6), v: 22 + Math.random() * 8, o: Math.random() });
  }
  const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rain, 3));
  const rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xDDE4EC, transparent: true, opacity: 0.6, depthWrite: false }));
  rainLines.frustumCulled = false; scene.add(rainLines);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.3, 900);
  const lookA = new THREE.Vector3(0, y0 + 11, 0);
  const low = new THREE.Vector3(0.6, _h(0.6, 10.6) + 0.6, 10.6), lowEnd = new THREE.Vector3(1.4, _h(1.4, 12.5) + 1.2, 12.5);
  const lookB = new THREE.Vector3(0, y0 + TH * 0.7, 0), lookC = new THREE.Vector3(0, y0 + TH + 26, -6), lookD = new THREE.Vector3(-34, y0 + 30, -55), lookNow = new THREE.Vector3();
  // Hors de l'axe de la tour : derrière le sommet, il mangeait la verrière qui s'allume.
  W.sun.position.set(170, 120, -200); W.sun.lookAt(0, 0, 0);
  W.dir.position.set(-30, 30, 45);

  return {
    scene, camera, duration: END3,
    update(t) {
      W.tick(t);
      // La verrière s'allume en clignotant, puis la turbine se lance.
      const on = t < LIGHT_ON ? 0 : t < LIGHT_ON + 0.5 ? (Math.floor(t * 14) % 2) : 1;
      T.glass.material.color.setHex(on ? 0xFFFFFF : 0x6E7E8A);
      T.blades.rotation.y = 6 * Math.max(0, t - LIGHT_ON - 0.3) ** 1.7;
      if (t < CUT3) {
        // Plan large : le sommet, qui s'allume, reste dans le cadre (11/11).
        const a = 0.25 + t * 0.05, r = 44 - t * 2.2, x = Math.sin(a) * r, z = Math.cos(a) * r;
        camera.position.set(x, Math.max(y0 + 9, _h(x, z) + 4), z);
        camera.lookAt(lookA);
      } else {
        camera.position.lerpVectors(low, lowEnd, ss(CUT3, END3, t));
        if (t < RAIN3 - 0.8) lookNow.lerpVectors(lookB, lookC, ss(CUT3, RAIN3 - 0.8, t));
        else lookNow.lerpVectors(lookC, lookD, ss(RAIN3 - 0.8, RAIN3 + 1.8, t));
        camera.lookAt(lookNow);
      }
      const sk = ss(SPORES, SPORES + 1.5, t);
      spMat.opacity = 0.8 * sk; beamMat.opacity = 0.16 * sk;
      for (let i = 0; i < NS; i++) {
        const S = spSeed[i], h = ((t - SPORES) * 9 * S.w + S.o * 70) % 70, r = 0.4 + h * 0.045, a = S.a + t * 1.5;
        sp[i * 3] = Math.cos(a) * r; sp[i * 3 + 1] = topY + Math.max(0, h); sp[i * 3 + 2] = Math.sin(a) * r;
      }
      spGeo.attributes.position.needsUpdate = true;
      for (let i = 0; i < NK; i++) {
        const C = ck[i], g = ss(C.born, C.born + 1.4, t), age = Math.max(0, t - C.born);
        const r = 3 + C.k * 52 + age * 1.5, a = C.a0 + (t - CLOUDS) * 0.35;
        C.x = Math.cos(a) * r; C.z = Math.sin(a) * r;
        m4.compose(v.set(C.x, y0 + C.y, C.z), q.setFromAxisAngle(yAx, a), sc.set(C.size * g, C.size * 0.5 * g, C.size * g));
        clouds.setMatrixAt(i, m4);
      }
      clouds.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < NR; i++) {
        const R = rs[i], C = ck[R.c], x = C.x + R.dx, z = C.z + R.dz, top = y0 + C.y - C.size * 0.3, ground = _h(x, z);
        const fall = top - ground, d = (t - R.start) * R.v;
        // Avant son départ, un trait de longueur nulle (rien à l'écran) ; la première chute part du nuage.
        const y = d < 0 ? top : top - (d < fall ? d : (d + R.o * fall) % fall), l = d < 0 ? 0 : 1;
        rain[i * 6] = x; rain[i * 6 + 1] = y; rain[i * 6 + 2] = z;
        rain[i * 6 + 3] = x + 0.08 * l; rain[i * 6 + 4] = y - 1.4 * l; rain[i * 6 + 5] = z;
      }
      rainGeo.attributes.position.needsUpdate = true;
      // Le ciel se couvre : moins de soleil, ciel plus bas.
      const cover = ss(CLOUDS, RAIN3 + 1, t);
      W.dir.intensity = 2.6 - 1.7 * cover; W.hemi.intensity = 0.8 - 0.35 * cover;
      W.sky.material.uniforms.uLight.value = 1 - 0.45 * cover;
      W.sun.material.transparent = true; W.sun.material.opacity = 1 - cover; W.sun.children[0].material.opacity = 0.25 * (1 - cover);
    },
    cuts: [CUT3],
    // Le bourdonnement du Cœur : dents de scie en quinte sous un filtre qui s'ouvre, de l'allumage
    // jusqu'à la fin, coupé net avec la bobine ; la pluie qui s'installe par-dessous.
    sound(s) {
      const ctx = getSfxContext(), now = ctx.currentTime, t0 = now + s(LIGHT_ON), t1 = now + s(END3);
      const gain = ctx.createGain(), f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.setValueAtTime(180, t0); f.frequency.exponentialRampToValueAtTime(2600, t1);
      gain.gain.setValueAtTime(0.0001, t0); gain.gain.exponentialRampToValueAtTime(0.14, t1);
      f.connect(gain).connect(ctx.destination);
      const oscs = [55, 82.5, 110.6].map(fr => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(fr, t0); o.frequency.linearRampToValueAtTime(fr * 1.5, t1); o.connect(f); o.start(t0); o.stop(t1 + 0.05); return o; });
      playNoise(2400, { dur: 0.25, vol: 0.08, q: 3, delay: s(LIGHT_ON) });   // le claquement de l'allumage
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(), rf = ctx.createBiquadFilter(), rg = ctx.createGain();
      src.buffer = buf; src.loop = true; rf.type = 'bandpass'; rf.frequency.value = 2200; rf.Q.value = 0.35;
      rg.gain.setValueAtTime(0.0001, now + s(RAIN3)); rg.gain.exponentialRampToValueAtTime(0.1, now + s(END3));
      src.connect(rf).connect(rg).connect(ctx.destination); src.start(now + s(RAIN3));
      return () => {
        const n = ctx.currentTime;
        for (const g of [gain, rg]) { g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0, n + 0.05); }
        oscs.forEach(o => { try { o.stop(n + 0.06); } catch {} });
        try { src.stop(n + 0.06); } catch {}
      };
    },
  };
}

// ── Bobine 4 : la première pluie ─────────────────────────────────────────────
// Personne (note de la planche : « il pourrait ne plus y avoir personne » ; on ne dit pas pourquoi).
// La tour couronnée de nuages, le ciel bas ; les premières gouttes, puis la pluie ; la foudre frappe
// le sommet, et l'herbe repousse en vague depuis la tour. Coupe : au pied de la tour, là où se tenait
// le cercle, des flaques et de l'herbe sous la pluie, vide. Un dernier éclair, blanc, et le noir.
const RAIN4 = 1.2, STRIKE1 = 2.6, GREEN4 = 3.0, CUT4 = 6.2, STRIKE2 = 9.6, END4 = 10.5;

function _bobine4() {
  const W = _mountain(), { scene, lam } = W;
  const y0 = _h(0, 0), T = _tower(W), topY = y0 + TH + 6.1 * TS;
  const ss = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  T.glass.material.color.setHex(0xFFFFFF);
  W.sun.visible = false;

  // Sol : mouillé, puis vert dans un rayon qui grandit depuis la tour.
  const gu = { uR: { value: 0 }, uWet: { value: 0 } };
  W.ground.material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, gu);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uR, uWet;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat gr = 1. - smoothstep(uR - 7., uR, length(vWp.xz));\ndiffuseColor.rgb = mix(diffuseColor.rgb * (1. - .4 * uWet), vec3(.26, .44, .2), gr * .8);');
  };

  // Touffes d'herbe qui sortent quand la vague passe.
  const blade = (rz, ry) => { const g = new THREE.ConeGeometry(0.07, 0.6, 4); g.translate(0, 0.3, 0); g.rotateZ(rz); g.rotateY(ry); return g; };
  const NG = 2600, grass = new THREE.InstancedMesh(mergeGeometries([blade(0, 0), blade(0.35, 1), blade(-0.35, 2.2)]), lam(0x4E8A3A), NG);
  grass.frustumCulled = false;
  const gp = [];
  for (let i = 0; i < NG; i++) { const a = Math.random() * Math.PI * 2, r = 3.4 + Math.pow(Math.random(), 0.7) * 70; gp.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, d: r, s: 0.7 + Math.random() * 0.8, ry: Math.random() * 6 }); }
  scene.add(grass);

  // Plafond de nuages en spirale, comme à la fin de la bobine 3, qui tourne doucement.
  const NK = 140, clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), lam(0xA8ACB4, { emissive: 0x5E626C, flatShading: false }), NK);
  clouds.frustumCulled = false;
  const ck = [];
  for (let i = 0; i < NK; i++) { const k = i / NK; ck.push({ r: 3 + k * 60, a0: (i % 2) * Math.PI + k * 6.5 + Math.random() * 0.4, y: TH + 9 + k * 7 + Math.random() * 2, size: 3 + k * 11 + Math.random() * 2.5 }); }
  scene.add(clouds);

  // Pluie : des traits qui tombent dans une boîte autour de la caméra ; la densité monte avec drawRange.
  const NR = 2400, rain = new Float32Array(NR * 6), rs = [];
  for (let i = 0; i < NR; i++) rs.push({ x: (Math.random() - 0.5) * 50, z: (Math.random() - 0.5) * 50, o: Math.random() * 30, v: 26 + Math.random() * 8 });
  const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rain, 3));
  const rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xE8EEF4, transparent: true, opacity: 0.55, depthWrite: false }));
  rainLines.frustumCulled = false; scene.add(rainLines);

  // Flaques au pied de la tour, là où se tenait le cercle, et les ronds des gouttes.
  const pud = [[2.5, 5.4, 1.6], [-1.8, 6.2, 1.2], [0.6, 4.6, 0.9], [4.2, 3.6, 1.1], [-3.6, 4.4, 1.4], [1.6, 7.4, 0.8]];
  const puddles = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xB4BEC6, emissive: 0x3A4048 }), pud.length);
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), yAx = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  pud.forEach(([x, z, r], i) => { m4.compose(v.set(x, _h(x, z) + 0.04, z), q.identity(), sc.set(r * 1.3, 1, r)); puddles.setMatrixAt(i, m4); });
  scene.add(puddles);
  const NP = 60, ripples = new THREE.InstancedMesh(new THREE.RingGeometry(0.8, 1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), NP);
  ripples.frustumCulled = false;
  const rp = [], col = new THREE.Color();
  for (let i = 0; i < NP; i++) { const [px, pz, pr] = pud[i % pud.length], a = Math.random() * 6.28, r = Math.random() * pr * 0.8; rp.push({ x: px + Math.cos(a) * r * 1.3, z: pz + Math.sin(a) * r, o: Math.random(), y: _h(px, pz) + 0.06 }); ripples.setColorAt(i, col.setScalar(0)); }
  scene.add(ripples);

  // Éclairs : une ligne brisée de cylindres du ciel au sommet de la tour.
  const bolt = (seed, from) => {
    const parts = [], a = new THREE.Vector3().copy(from), b = new THREE.Vector3(), to = new THREE.Vector3(0, topY + 0.3, 0);
    for (let k = 1; k <= 9; k++) {
      b.lerpVectors(from, to, k / 9);
      if (k < 9) b.x += (hash(seed + k) - 0.5) * 3, b.y += (hash(seed + k * 3) - 0.5) * 2.5;
      const len = a.distanceTo(b), g = new THREE.CylinderGeometry(0.3, 0.3, len, 5);
      g.applyMatrix4(m4.compose(v.lerpVectors(a, b, 0.5), q.setFromUnitVectors(yAx, sc.subVectors(b, a).normalize()), one));
      parts.push(g); a.copy(b);
    }
    const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ color: 0xFFFFFF, fog: false }));
    m.visible = false; scene.add(m); return m;
  };
  const hash = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
  // Partis juste sous le plafond de nuages, qui les cacherait.
  const bolts = [bolt(3, new THREE.Vector3(-15, y0 + TH + 8.5, -4)), bolt(11, new THREE.Vector3(14, y0 + TH + 8.5, -3))];

  const camera = new THREE.PerspectiveCamera(42, 1, 0.3, 900);
  const a0 = new THREE.Vector3(0, 15, 52), a1 = new THREE.Vector3(0, 12.5, 42), lookA = new THREE.Vector3(0, 9.5, 0);
  const b0 = new THREE.Vector3(3.2, _h(3.2, 10) + 0.7, 10), b1 = new THREE.Vector3(2.4, _h(2.4, 8.4) + 0.6, 8.4), lookB = new THREE.Vector3(-0.5, y0 + 1.6, 1);

  return {
    scene, camera, duration: END4,
    update(t) {
      W.tick(t);
      const flash = (t >= STRIKE1 && t < STRIKE1 + 0.25) || (t >= STRIKE2 && t < STRIKE2 + 0.3);
      bolts[0].visible = t >= STRIKE1 && t < STRIKE1 + 0.22 && (t < STRIKE1 + 0.08 || t > STRIKE1 + 0.13);
      bolts[1].visible = t >= STRIKE2 && t < STRIKE2 + 0.25;
      W.dir.position.set(-30, 40, 30);
      W.dir.intensity = flash ? 5 : 1.1; W.hemi.intensity = flash ? 1.4 : 0.45;
      W.sky.material.uniforms.uLight.value = flash ? 1.2 : 0.55;
      T.blades.rotation.y = t * 9;
      for (let i = 0; i < NK; i++) {
        const C = ck[i], a = C.a0 + t * 0.12;
        m4.compose(v.set(Math.cos(a) * C.r, y0 + C.y, Math.sin(a) * C.r), q.setFromAxisAngle(yAx, a), sc.set(C.size, C.size * 0.5, C.size));
        clouds.setMatrixAt(i, m4);
      }
      clouds.instanceMatrix.needsUpdate = true;

      if (t < CUT4) { camera.position.lerpVectors(a0, a1, ss(0, CUT4, t)); camera.lookAt(lookA); }
      else { camera.position.lerpVectors(b0, b1, ss(CUT4, END4, t)); camera.lookAt(lookB); }

      const dens = ss(RAIN4, RAIN4 + 3, t);
      const cx = camera.position.x, cz = camera.position.z, cy = camera.position.y;
      for (let i = 0; i < NR; i++) {
        const R = rs[i], y = cy + 18 - ((t * R.v + R.o) % 30), x = cx + R.x - (y - cy) * 0.08, z = cz + R.z;
        rain.set([x, y, z, x + 0.05, y - 0.7, z], i * 6);
      }
      rainGeo.attributes.position.needsUpdate = true;
      rainGeo.setDrawRange(0, Math.floor(NR * (0.04 + 0.96 * dens)) * 2 * (t >= RAIN4 ? 1 : 0));
      gu.uWet.value = dens;
      const R = 70 * ss(GREEN4, CUT4 - 0.4, t);
      gu.uR.value = R;
      for (let i = 0; i < NG; i++) {
        const G = gp[i], g = Math.min(1, Math.max(0, (R - G.d) / 5)) * G.s;
        m4.compose(v.set(G.x, _h(G.x, G.z) - 0.05, G.z), q.setFromAxisAngle(yAx, G.ry), sc.set(g || 1e-4, g || 1e-4, g || 1e-4));
        grass.setMatrixAt(i, m4);
      }
      grass.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < NP; i++) {
        const P = rp[i], u = (t * 1.6 + P.o) % 1;
        m4.compose(v.set(P.x, P.y, P.z), q.identity(), sc.setScalar(0.05 + u * 0.45));
        ripples.setMatrixAt(i, m4); ripples.setColorAt(i, col.setScalar(0.5 * (1 - u) * dens));
      }
      ripples.instanceMatrix.needsUpdate = true; ripples.instanceColor.needsUpdate = true;
    },
    cuts: [CUT4],
    exposure: t => (t >= STRIKE1 && t < STRIKE1 + 0.08) ? 2.2 : (t >= STRIKE1 + 0.13 && t < STRIKE1 + 0.2) ? 1.6
      : (t >= STRIKE2 && t < STRIKE2 + 0.12) ? 2.8 : (t >= STRIKE2 + 0.16 && t < STRIKE2 + 0.24) ? 2 : 1,
    // La pluie en boucle (bruit filtré qui enfle), coupée avec la bobine ; grondement, gouttes, tonnerre.
    sound(s) {
      const ctx = getSfxContext(), now = ctx.currentTime;
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), gain = ctx.createGain();
      src.buffer = buf; src.loop = true; f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.35;
      gain.gain.setValueAtTime(0.0001, now + s(RAIN4)); gain.gain.exponentialRampToValueAtTime(0.16, now + s(RAIN4 + 3.2));
      src.connect(f).connect(gain).connect(ctx.destination); src.start(now + s(RAIN4));
      playNoise(90, { dur: s(2.4), vol: 0.12, to: 50, q: 0.8, delay: s(0.3) });
      for (let k = 0; k < 14; k++) playNoise(3500 + Math.random() * 2500, { dur: 0.03, vol: 0.05, q: 4, delay: s(RAIN4 + Math.random() * 1.4) });
      for (const [at, v] of [[STRIKE1, 0.26], [STRIKE2, 0.34]]) {
        playNoise(3200, { dur: 0.12, vol: v * 0.8, q: 0.5, delay: s(at) });
        playNoise(110, { dur: s(2.6), vol: v, to: 45, q: 0.6, delay: s(at + 0.1) });
      }
      return () => { const n = ctx.currentTime; gain.gain.cancelScheduledValues(n); gain.gain.setValueAtTime(gain.gain.value, n); gain.gain.linearRampToValueAtTime(0, n + 0.3); try { src.stop(n + 0.32); } catch {} };
    },
  };
}

const REELS = [_bobine1, _bobine2, _bobine3, _bobine4];

// ── Grésillement ─────────────────────────────────────────────────────────────
// Celui des flashs du passé (overlay de monolithFlashback.js) : lignes qui se décalent, couleurs qui se
// séparent, trame et franges rouge/cyan sur les bords. uGlitch 0 = image propre.
// Et ce que la bobine demande par post(t) : air qui tremble sur une bande (uHaze, centrée sur uHazeY),
// flare du soleil (uFlare, uSun = sa place à l'écran) : halo, trait horizontal, reflets sur l'axe.
const FLASH_FRAG = `
  uniform sampler2D tMap; uniform float uTime, uFade, uGlitch, uHaze, uHazeY, uFlare, uAspect; uniform vec2 uSun;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float ghost(vec2 p, float r) { return smoothstep(r, r * .55, length((vUv - p) * vec2(uAspect, 1.))); }
  void main() {
    float fr = floor(uTime * 24.), g = uGlitch * (.5 + .5 * hash(vec2(fr, 4.)));
    vec2 uv = vUv;
    float hb = uHaze * smoothstep(uHazeY - .16, uHazeY, vUv.y) * (1. - smoothstep(uHazeY, uHazeY + .1, vUv.y));
    uv += vec2(sin(vUv.y * 150. + uTime * 5.) * .0022, sin(vUv.x * 60. + vUv.y * 110. + uTime * 3.) * .0016) * hb;
    float row = floor(vUv.y * 36.);
    uv.x += (hash(vec2(row, fr)) - .5) * .09 * g * step(.55, hash(vec2(row * .37, fr + 1.)));
    float sp = .014 * g;
    vec3 c = vec3(texture2D(tMap, uv + vec2(sp, 0.)).r, texture2D(tMap, uv).g, texture2D(tMap, uv - vec2(sp, 0.)).b);
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
    c = gl_FragColor.rgb;
    if (uFlare > 0.) {
      vec2 d = (vUv - uSun) * vec2(uAspect, 1.), ax = vec2(.5) - uSun;
      float r = length(d);
      c += uFlare * (vec3(1., .92, .76) * (exp(-r * 8.) * .55 + exp(-r * 2.4) * .2) + vec3(1., .86, .62) * exp(-abs(d.y) * 140.) * exp(-abs(d.x) * 2.2) * .3);
      c += uFlare * (ghost(uSun + ax * .55, .035) * vec3(.16, .11, .04) + ghost(uSun + ax * 1.15, .08) * vec3(.05, .09, .07)
        + ghost(uSun + ax * 1.45, .02) * vec3(.14, .1, .06) + ghost(uSun + ax * 1.9, .14) * vec3(.05, .05, .07));
    }
    c += g * (.1 * step(mod(gl_FragCoord.y, 3.), 1.) + vec3(.24, 0., .07) * (1. - smoothstep(0., .25, vUv.x)) + vec3(0., .2, .24) * smoothstep(.75, 1., vUv.x));
    gl_FragColor = vec4(c * uFade, 1.);
  }`;

// i : index de la bobine (0 = montée 1). onDone appelé à la fin ou quand on la passe (Échap).
// false si la bobine n'existe pas encore : l'appelant garde son fondu court.
export function playReel(i, onDone) {
  const make = REELS[i];
  if (!make || _cur) return false;
  // Une bobine qui plante laisserait le monte-charge figé : on rend la main comme sans bobine.
  let R;
  try { R = make(); } catch (e) { console.error(e); return false; }
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: '8500', background: '#05070C' });
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(pixelRatio());
  // La scène passe par une cible (le grésillement relit l'image) : l'antialias se fait là.
  const rt = new THREE.WebGLRenderTarget(1, 1, { samples: isLite() ? 0 : 4 });
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { tMap: { value: rt.texture }, uTime: { value: 0 }, uFade: { value: 0 }, uGlitch: { value: 0 },
      uHaze: { value: 0 }, uHazeY: { value: 0.6 }, uFlare: { value: 0 }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: FLASH_FRAG, depthTest: false, depthWrite: false,
  }));
  const flashScene = new THREE.Scene(); flashScene.add(flash);
  const flashCam = new THREE.Camera();
  const resize = () => {
    const w = innerWidth, h = innerHeight, pr = pixelRatio();
    renderer.setSize(w, h, false);
    rt.setSize(Math.round(w * pr), Math.round(h * pr));
    R.camera.aspect = w / h; R.camera.updateProjectionMatrix();
    flash.material.uniforms.uAspect.value = w / h;
  };
  resize();
  addEventListener('resize', resize);

  audioManager.duck(0.25, 0.5);
  const endSound = R.sound(x => x / PACE);
  // Le grésillement des stèles à l'entrée, aux collures et à la sortie.
  const cuts = (R.cuts ?? []).map(c => c / PACE), len = R.duration / PACE;
  for (const d of [0, ...cuts, len - FADE_OUT]) playNoise(2500, { dur: d ? 0.35 : 0.6, vol: 0.07, q: 3, delay: d });

  let real = 0, prev = performance.now(), raf = 0;
  const sun = new THREE.Vector3();
  const stop = () => {
    if (!_cur) return;
    _cur = null;
    cancelAnimationFrame(raf);
    removeEventListener('resize', resize);
    removeEventListener('keydown', onKey, true);
    audioManager.duck(1, 0.8);
    endSound?.();
    R.scene.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } });
    flash.geometry.dispose(); flash.material.dispose(); rt.dispose();
    renderer.dispose(); renderer.forceContextLoss();
    canvas.remove();
    onDone?.();
  };
  const onKey = e => { if (e.code === 'Escape') stop(); };
  addEventListener('keydown', onKey, true);
  const frame = now => {
    raf = requestAnimationFrame(frame);
    real += Math.min((now - prev) / 1000, 0.05); prev = now;
    const t = real * PACE;
    if (t >= R.duration) { stop(); return; }
    R.update(t, t / R.duration);
    const out = (R.duration - t) / PACE;
    flash.material.uniforms.uFade.value = Math.min(real / FADE_IN, out / FADE_OUT, 1) * (R.exposure?.(t) ?? 1);
    flash.material.uniforms.uGlitch.value = real < FADE_IN || out < FADE_OUT || cuts.some(c => real >= c && real < c + GLITCH) ? 0.9 : 0;
    flash.material.uniforms.uTime.value = real;
    const P = R.post?.(t), U = flash.material.uniforms;
    U.uHaze.value = P?.haze ?? 0; U.uHazeY.value = P?.hazeY ?? 0.6; U.uFlare.value = 0;
    if (R.sunPos && P?.flare) {
      sun.copy(R.sunPos).project(R.camera);
      if (sun.z < 1) { U.uSun.value.set(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5); U.uFlare.value = P.flare; }
    }
    renderer.setRenderTarget(rt); renderer.render(R.scene, R.camera);
    renderer.setRenderTarget(null); renderer.render(flashScene, flashCam);
  };
  _cur = { stop };
  raf = requestAnimationFrame(frame);
  return true;
}
