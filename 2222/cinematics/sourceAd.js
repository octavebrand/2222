// La source du flash de la stèle de la montagne (cinematics/monolithMountains.js), validée sur la planche du
// 14/11 : une source de montagne de carte postale, rendue dans sa propre scène et projetée sur l'écran d'un
// panneau publicitaire géant planté dans la montagne desséchée. En plein cadre au début, on y croit ; la pub
// s'écrit par-dessus (calque canvas : marque, bouteille, slogan, petites lignes), l'image se déchire, puis la
// caméra recule. Aussi : la borne telle qu'elle était le jour du 15, et la boue craquelée du passé (le niveau
// la pose sur son terrain, levels/mountains.js).
// Les couleurs écrites en dur dans les shaders sont en sRGB : remises en linéaire avant colorspace_fragment.
import * as THREE from 'three';
import { isLite } from '../quality.js';

function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const clamp01 = x => Math.min(1, Math.max(0, x));
const easeOut = u => 1 - Math.pow(1 - clamp01(u), 3);
const phong = c => new THREE.MeshPhongMaterial({ color: c, flatShading: true, shininess: 6, specular: 0x111111 });
const put = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
const VERT_UV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const canvasTex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
function radialTex(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return canvasTex(c);
}

// ── La source ────────────────────────────────────────────────────────────────
// update(ta) : ta = temps de la pub (elle reboucle) ; render(renderer) la dessine dans sa cible.
export function makeSpring() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xDCE9D6, 22, 70);
  const cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 300);
  const rt = isLite() ? new THREE.WebGLRenderTarget(1024, 576) : new THREE.WebGLRenderTarget(1600, 900, { samples: 4 });
  const r = rng(7);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(0x78B4E0) }, mid: { value: new THREE.Color(0xF5E7C2) }, bot: { value: new THREE.Color(0xCFE2C6) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 top, mid, bot; varying vec3 vP;
      void main(){ float h = vP.y; vec3 c = h > 0. ? mix(mid, top, smoothstep(0., .55, h)) : mix(mid, bot, smoothstep(0., -.25, h));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  scene.add(sky);
  scene.add(new THREE.HemisphereLight(0xFFF6E0, 0x4E7A3E, 0.95));
  const sunL = new THREE.DirectionalLight(0xFFE2A6, 1.05); sunL.position.set(-8, 14, 6); scene.add(sunL);
  const ground = put(scene, new THREE.PlaneGeometry(120, 120), phong(0x74AE4C), 0, -0.04, 0);
  ground.rotation.x = -Math.PI / 2;

  const rockM = [phong(0x8F9584), phong(0x828A7A), phong(0x9CA08E)], mossM = [phong(0x6FB04A), phong(0x82C255), phong(0x5C9E3E)];
  const rock = (x, y, z, s, moss = true) => {
    const m = put(scene, new THREE.IcosahedronGeometry(s, 1), rockM[Math.floor(r() * 3)], x, y, z);
    m.rotation.set(r() * 3, r() * 3, r() * 3); m.scale.set(1, 0.8 + r() * 0.4, 1);
    if (moss) { const c = put(scene, new THREE.IcosahedronGeometry(s * 0.82, 1), mossM[Math.floor(r() * 3)], x, y + s * 0.55, z); c.scale.set(1, 0.35, 1); c.rotation.y = r() * 3; }
  };
  // Falaise en arc, ouverte au centre pour la cascade
  for (let i = 0; i < 22; i++) {
    const a = -1.35 + i * (2.7 / 21);
    if (Math.abs(a) < 0.3) continue;
    const R = 10.5 + r() * 1.2;
    rock(Math.sin(a) * R, 1.6 + r() * 1.5, -Math.cos(a) * R + 1.5, 2.6 + r() * 1.4);
    rock(Math.sin(a) * (R + 1.8), 5 + r() * 2.5, -Math.cos(a) * (R + 1.8) + 1.5, 2.4 + r() * 1.6);
  }
  for (let i = 0; i < 6; i++) rock(-3 + i * 1.2, 2 + (i % 2) * 4, -13.2, 2.8 + r(), i % 2 === 1);
  rock(0, 9.4, -12.6, 3.4); rock(-2.6, 8.6, -11.8, 2.6); rock(2.8, 8.8, -11.9, 2.7);
  const coneM = phong(0x3F8A42), bushM = phong(0x6AAE4A);
  for (let i = 0; i < 28; i++) {
    const a = -1.2 + r() * 2.4, R = 12.5 + r() * 3;
    const x = Math.sin(a) * R, z = -Math.cos(a) * R + 1.5, y = 8.5 + r() * 2.5;
    if (r() < 0.55) { const h = 2.5 + r() * 3; put(scene, new THREE.ConeGeometry(0.8 + r() * 0.5, h, 6), coneM, x, y + h / 2, z).rotation.y = r() * 3; }
    else put(scene, new THREE.IcosahedronGeometry(1 + r() * 0.8, 0), bushM, x, y + 0.6, z);
  }

  const fallMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 } }, vertexShader: VERT_UV,
    fragmentShader: `uniform float t; varying vec2 vUv;
      void main(){ float x = vUv.x; float edge = smoothstep(0., .2, x) * smoothstep(1., .8, x);
        float s = fract(vUv.y * 3.2 + t * 1.5 + sin(x * 23.) * .35);
        float n = sin(x * 61. + t * 2.3) * .5 + .5;
        float st = smoothstep(0., .5, s) * .55 + n * .3;
        vec3 c = mix(vec3(.6, .85, .95), vec3(1.), st) + smoothstep(.12, 0., vUv.y) * .2;
        gl_FragColor = vec4(pow(min(c, 1.), vec3(2.2)), edge * (.72 + st * .28));
        #include <colorspace_fragment>
      }`,
  });
  put(scene, new THREE.PlaneGeometry(2.6, 10), fallMat, 0, 4.9, -8.6);
  put(scene, new THREE.PlaneGeometry(0.9, 5), fallMat, -5.2, 3.6, -7.6).rotation.y = 0.45;
  const poolMat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } }, vertexShader: VERT_UV,
    fragmentShader: `uniform float t; varying vec2 vUv;
      void main(){ float r = length(vUv - .5) * 2.;
        float d = distance(vUv, vec2(.5, .79));
        float rip = (sin(d * 70. - t * 5.) * .5 + .5) * smoothstep(.65, 0., d);
        vec3 c = mix(vec3(.05, .36, .42), vec3(.45, .8, .72), smoothstep(.25, 1., r)) + rip * .13;
        float sp = step(.988, fract(sin(dot(floor(vUv * 140.), vec2(12.9898, 78.233)) + floor(t * 6.)) * 43758.5453));
        gl_FragColor = vec4(pow(min(c + sp * .55, 1.), vec3(2.2)), 1.);
        #include <colorspace_fragment>
      }`,
  });
  const pool = put(scene, new THREE.CircleGeometry(7, 40), poolMat, 0, 0.02, -4.4);
  pool.rotation.x = -Math.PI / 2;
  for (let i = 0; i < 18; i++) { const a = Math.PI * 0.15 + i * (Math.PI * 1.7 / 17); rock(Math.cos(a) * 7.2, 0.2, -4.4 - Math.sin(a) * 6.84, 0.5 + r() * 0.5, r() < 0.5); }
  rock(-4.6, 0.5, 4.2, 1.5); rock(5.0, 0.6, 3.4, 1.7); rock(-6.4, 0.4, 1.4, 1.1);

  const leafGeo = new THREE.ConeGeometry(0.16, 1.4, 4).translate(0, 0.7, 0).scale(1, 1, 0.3);
  const fernM = [phong(0x7CCB4E), phong(0x66B840), phong(0x92D85E)];
  for (const [x, z] of [[-3.4, 3.2], [-5.6, 3.6], [3.6, 2.4], [6.2, 2.0], [-7.4, -1], [7.6, -1.6], [-2.2, 5.2], [2.6, 4.8], [-8.2, -5], [8.4, -6], [-6.6, -9.4], [6.8, -9.6], [-3.8, -10.4], [3.6, -10.6]]) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(0.8 + r() * 0.6); g.rotation.y = r() * 6;
    const m = fernM[Math.floor(r() * 3)];
    for (let k = 0; k < 8; k++) { const h = new THREE.Group(); h.rotation.y = k * Math.PI / 4; const l = new THREE.Mesh(leafGeo, m); l.rotation.x = 0.85 + r() * 0.3; h.add(l); g.add(h); }
    scene.add(g);
  }
  const N = 90, stem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 3).translate(0, 0.2, 0), phong(0x4A8A32), N);
  const head = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.08, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
  const fc = [0xFFFFFF, 0xFFE066, 0xFF9EC4, 0xB9A4FF].map(c => new THREE.Color(c)), mm = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    let x, z; do { x = (r() - 0.5) * 18; z = -2 + (r() - 0.5) * 14; } while (Math.hypot(x, (z + 4.4) / 0.95) < 7.4);
    const h = 0.6 + r() * 0.8;
    stem.setMatrixAt(i, mm.makeScale(1, h, 1).setPosition(x, 0, z));
    head.setMatrixAt(i, mm.makeTranslation(x, 0.4 * h, z)); head.setColorAt(i, fc[Math.floor(r() * 4)]);
  }
  scene.add(stem, head);

  const rayC = document.createElement('canvas'); rayC.width = 64; rayC.height = 4;
  const rg = rayC.getContext('2d'), gr = rg.createLinearGradient(0, 0, 64, 0);
  gr.addColorStop(0, 'rgba(255,240,200,0)'); gr.addColorStop(0.5, 'rgba(255,240,200,.5)'); gr.addColorStop(1, 'rgba(255,240,200,0)');
  rg.fillStyle = gr; rg.fillRect(0, 0, 64, 4);
  const rayTex = canvasTex(rayC), rays = [];
  for (let i = 0; i < 4; i++) {
    const m = put(scene, new THREE.PlaneGeometry(2 + i * 0.6, 26), new THREE.MeshBasicMaterial({ map: rayTex, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), -7 + i * 3.4, 9, -5 + i * 0.6);
    m.rotation.z = -0.55; rays.push(m);
  }
  const MN = 260, mistSeed = Array.from({ length: MN }, () => [(r() - 0.5) * 4.5, r(), (r() - 0.5) * 2.5, 0.3 + r() * 0.6]);
  const mistGeo = new THREE.BufferGeometry(); mistGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MN * 3), 3));
  const mist = new THREE.Points(mistGeo, new THREE.PointsMaterial({ size: 0.45, map: radialTex('rgba(255,255,255,.9)', 'rgba(255,255,255,0)'), transparent: true, depthWrite: false, opacity: 0.6 }));
  mist.frustumCulled = false; scene.add(mist);
  const wingGeo = new THREE.PlaneGeometry(0.22, 0.18).translate(0.11, 0, 0);
  const flies = [0xFFD24A, 0x8FD3FF].map(c => {
    const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
    const L = new THREE.Mesh(wingGeo, m), R = new THREE.Mesh(wingGeo, m); g.add(L, R); scene.add(g);
    return { g, L, R };
  });

  function update(ta) {
    fallMat.uniforms.t.value = ta; poolMat.uniforms.t.value = ta;
    rays.forEach((m, i) => { m.material.opacity = 0.14 + 0.1 * Math.sin(ta * 0.7 + i * 1.7); });
    const p = mistGeo.attributes.position.array;
    mistSeed.forEach(([x, ph, z, sp], i) => { const u = (ph + ta * sp * 0.25) % 1; p[i * 3] = x * (0.6 + u); p[i * 3 + 1] = u * 2.6; p[i * 3 + 2] = -8 + z + u; });
    mistGeo.attributes.position.needsUpdate = true;
    flies.forEach((f, i) => {
      const k = ta * (0.35 + i * 0.12) + i * 2;
      f.g.position.set(Math.sin(k) * (3 + i), 1.6 + Math.sin(k * 2.3) * 0.5 + i * 0.6, 1 + Math.cos(k * 0.8) * 2.4 - i * 2);
      f.g.rotation.y = -k; const fl = Math.sin(ta * 18 + i) * 1.1; f.L.rotation.y = fl; f.R.rotation.y = Math.PI - fl;
    });
    const u = clamp01(ta / 14);
    cam.position.set(u, 2.3 + 0.3 * u, 9.6 - 2.7 * u);
    cam.lookAt(0.4 * u, 3.7 - 0.3 * u, -8);
  }
  function render(renderer) {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    renderer.setRenderTarget(prev);
  }
  function dispose() {
    scene.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } });
    rt.dispose();
  }
  return { texture: rt.texture, update, render, dispose };
}

// ── La pub, par-dessus l'image de la source ─────────────────────────────────
const SERIF = 'Didot, "Bodoni 72", Baskerville, Georgia, serif';
const SANS = '"Avenir Next", Futura, "Helvetica Neue", Arial, sans-serif';
const BRAND = '#2A3466';
function spaced(g, s, x, y, sp, align = 'left') {
  let w = -sp; for (const ch of s) w += g.measureText(ch).width + sp;
  let cx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  g.textAlign = 'left';
  for (const ch of s) { g.fillText(ch, cx, y); cx += g.measureText(ch).width + sp; }
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function bottle(g, x, y, s, brand) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.save(); g.globalAlpha = 0.25; g.fillStyle = '#0a2a3a'; g.beginPath(); g.ellipse(0, 6, 90, 14, 0, 0, Math.PI * 2); g.fill(); g.restore();
  g.beginPath();
  g.moveTo(-75, -20); g.lineTo(-75, -300); g.quadraticCurveTo(-75, -350, -30, -380); g.lineTo(-27, -420); g.lineTo(27, -420); g.lineTo(30, -380);
  g.quadraticCurveTo(75, -350, 75, -300); g.lineTo(75, -20); g.quadraticCurveTo(75, 0, 55, 0); g.lineTo(-55, 0); g.quadraticCurveTo(-75, 0, -75, -20); g.closePath();
  const gr = g.createLinearGradient(-75, 0, 75, 0); gr.addColorStop(0, 'rgba(170,220,245,.78)'); gr.addColorStop(0.35, 'rgba(240,250,255,.92)'); gr.addColorStop(1, 'rgba(140,200,235,.8)');
  g.fillStyle = gr; g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke();
  g.fillStyle = 'rgba(255,255,255,.7)'; roundRect(g, -52, -330, 12, 280, 6); g.fill();
  g.fillStyle = BRAND; roundRect(g, -75, -230, 150, 110, 4); g.fill();
  // les sommets enneigés de l'étiquette
  g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(-42, -150); g.lineTo(-16, -184); g.lineTo(-2, -168); g.lineTo(12, -190); g.lineTo(42, -150); g.closePath(); g.fill();
  g.fillStyle = '#fff'; g.font = `600 ${brand.length > 5 ? 26 : 34}px ${SERIF}`; g.textAlign = 'center'; g.fillText(brand, 0, -182);
  g.fillStyle = '#F5F8FA'; roundRect(g, -31, -462, 62, 44, 6); g.fill();
  g.fillStyle = BRAND; for (let i = 0; i < 5; i++) g.fillRect(-27 + i * 12, -458, 4, 36);
  g.restore();
}
// T : SOURCE_PUB (dialogues/mountains.js). draw(ta) ne redessine que pendant les entrées de la pub.
export function makeAdLayer(T) {
  const c = document.createElement('canvas'); c.width = 1600; c.height = 900;
  const g = c.getContext('2d'), texture = canvasTex(c);
  let sig = '';
  function draw(ta) {
    const anim = ta > 2.6 && ta < 7.2, s = anim ? ta.toFixed(2) : ta < 2.6 ? 'vide' : 'plein';
    if (s === sig) return;
    sig = s;
    g.clearRect(0, 0, 1600, 900);
    const fl = g.createRadialGradient(180, 120, 0, 180, 120, 760); fl.addColorStop(0, 'rgba(255,232,175,.42)'); fl.addColorStop(1, 'rgba(255,232,175,0)');
    g.fillStyle = fl; g.fillRect(0, 0, 1600, 900);
    const aB = clamp01((ta - 2.8) / 0.8), aBot = easeOut((ta - 3.6) / 0.9), aS = clamp01((ta - 4.4) / 0.7), aP = clamp01((ta - 5.6) / 0.6);
    if (aB > 0) {
      const v = g.createLinearGradient(0, 900, 0, 380); v.addColorStop(0, `rgba(8,30,40,${0.42 * aB})`); v.addColorStop(1, 'rgba(8,30,40,0)');
      g.fillStyle = v; g.fillRect(0, 380, 1600, 520);
      g.save(); g.globalAlpha = aB; g.shadowColor = 'rgba(0,30,50,.45)'; g.shadowBlur = 18; g.fillStyle = '#fff';
      g.font = `600 ${T.marque.length > 5 ? 112 : 140}px ${SERIF}`; spaced(g, T.marque, 96, 210 - (1 - aB) * 20, 10);
      g.font = `500 26px ${SANS}`; spaced(g, T.sousTitre, 102, 262, 9);
      g.fillRect(102, 286, 220 * aB, 2);
      g.restore();
    }
    if (aBot > 0) bottle(g, 1760 - 460 * aBot, 820, 1.38, T.marque);
    if (aS > 0) { g.save(); g.globalAlpha = aS; g.shadowColor = 'rgba(0,30,50,.5)'; g.shadowBlur = 14; g.fillStyle = '#fff'; g.font = `italic 400 76px ${SERIF}`; g.textAlign = 'left'; g.fillText(T.slogan, 96, 760); g.restore(); }
    if (aP > 0) {
      g.save(); g.globalAlpha = 0.85 * aP; g.fillStyle = '#fff'; g.font = `400 19px ${SANS}`; g.textAlign = 'left';
      T.mentions.forEach((l, i) => g.fillText(l, 98, 832 + i * 26));
      g.globalAlpha = aP;
      // le soleil rayé de la pub HORIZONS (cinematics/seanceAd.js), en tout petit
      const cx = 1500, cy = 846, R = 17;
      g.save(); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
      const sg = g.createLinearGradient(0, cy - R, 0, cy + R); sg.addColorStop(0, '#6B1F7A'); sg.addColorStop(0.55, '#E2457A'); sg.addColorStop(1, '#FFA85C');
      g.fillStyle = sg; g.fillRect(cx - R, cy - R, R * 2, R * 2);
      g.fillStyle = 'rgba(20,10,40,.9)'; for (let i = 0; i < 3; i++) g.fillRect(cx - R, cy + 2 + i * 5, R * 2, 2);
      g.restore();
      g.fillStyle = '#fff'; g.font = `500 15px ${SANS}`; spaced(g, T.groupe, cx - 28, cy + 5, 3, 'right');
      g.restore();
    }
    texture.needsUpdate = true;
  }
  return { texture, draw };
}

// ── Le panneau ──────────────────────────────────────────────────────────────
// Écran de 16 × 9 m centré à SCR_Y au-dessus du pied, face à +z local. Le pied descend jusqu'à `footY`
// (relatif) pour ne pas flotter sur la pente. tear : déchirure (bandes décalées, couleurs séparées) ;
// rows : trame de l'écran, qui ne se voit qu'en reculant ; black : écran coupé.
export const SCR_Y = 12.1, SCR_W = 16, SCR_H = 9;
export function makeBillboard(screenTex, adTex, footY = -0.5) {
  const g = new THREE.Group();
  const steel = phong(0x5E636B), dark = phong(0x2B2E33);
  const screenMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: screenTex }, rows: { value: 0 }, tear: { value: 0 }, tt: { value: 0 }, black: { value: 0 } },
    vertexShader: VERT_UV,
    fragmentShader: `uniform sampler2D map; uniform float rows, tear, tt, black; varying vec2 vUv;
      float hash(float n){ return fract(sin(n) * 43758.5453); }
      void main(){
        vec2 uv = vUv;
        float band = step(abs(uv.y - .38 - .2 * sin(tt * 31.)), .07) + step(abs(uv.y - .71 + .1 * sin(tt * 17.)), .03);
        uv.x += tear * band * (.05 + .05 * hash(floor(tt * 40.)));
        vec3 c = vec3(texture2D(map, uv + vec2(.009 * tear, 0.)).r, texture2D(map, uv).g, texture2D(map, uv - vec2(.009 * tear, 0.)).b);
        c *= 1. - tear * band * .45;
        float f = fwidth(vUv.y * 300.);
        c *= 1. - rows * .14 * (.5 + .5 * sin(vUv.y * 1884.96)) * (1. - smoothstep(.25, .7, f));
        c = mix(c, vec3(.0005), black);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const top = 7.4;
  put(g, new THREE.CylinderGeometry(0.62, 0.82, top - footY, 12), steel, 0, (top + footY) / 2, -0.6);
  put(g, new THREE.BoxGeometry(SCR_W + 0.9, SCR_H + 0.9, 0.8), dark, 0, SCR_Y, -0.5);
  put(g, new THREE.PlaneGeometry(SCR_W, SCR_H), screenMat, 0, SCR_Y, -0.08);
  const overlay = put(g, new THREE.PlaneGeometry(SCR_W, SCR_H), new THREE.MeshBasicMaterial({ map: adTex, transparent: true, depthWrite: false, fog: false }), 0, SCR_Y, -0.05);
  put(g, new THREE.BoxGeometry(SCR_W + 0.9, 0.12, 1.3), steel, 0, 7.3, 0.3);
  put(g, new THREE.BoxGeometry(SCR_W + 0.9, 0.06, 0.06), steel, 0, 8.3, 0.92);
  for (let x = -8; x <= 8; x += 2) put(g, new THREE.BoxGeometry(0.06, 1, 0.06), steel, x, 7.8, 0.92);
  const hornM = new THREE.MeshPhongMaterial({ color: 0x8E939A, flatShading: true, side: THREE.DoubleSide });
  for (const x of [-7.9, 7.9]) put(g, new THREE.CylinderGeometry(0.06, 0.36, 0.7, 10, 1, true), hornM, x, 7.95, 0.55).rotation.x = -Math.PI / 2;
  const lampM = new THREE.MeshBasicMaterial({ color: 0xFFF2C8 });
  for (const x of [-5.5, 0, 5.5]) {
    put(g, new THREE.BoxGeometry(0.1, 0.1, 1.7), steel, x, SCR_Y + 5.0, 0.4);
    put(g, new THREE.BoxGeometry(0.6, 0.3, 0.4), lampM, x, SCR_Y + 4.9, 1.2).rotation.x = 0.5;
  }
  for (const x of [-6, -2, 2, 6]) put(g, new THREE.BoxGeometry(0.18, SCR_H + 0.9, 0.18), steel, x, SCR_Y, -1.05);
  put(g, new THREE.BoxGeometry(SCR_W, 0.18, 0.18), steel, 0, SCR_Y - 2, -1.05);
  put(g, new THREE.BoxGeometry(SCR_W, 0.18, 0.18), steel, 0, SCR_Y + 2, -1.05);
  return { g, screenMat, overlay };
}

// ── La borne le jour du 15 ──────────────────────────────────────────────────
// Même borne que celle du niveau (vestiges.js), écran allumé ; la vraie est masquée pendant le flash.
export function makePastStele(T) {
  const g = new THREE.Group();
  const obs = new THREE.MeshPhongMaterial({ color: 0x15181C, shininess: 60, flatShading: true });
  const c = document.createElement('canvas'); c.width = 256; c.height = 460;
  const tex = canvasTex(c), cx = c.getContext('2d');
  put(g, new THREE.BoxGeometry(1.25, 3.8, 0.55), obs, 0, 1.9, 0);
  put(g, new THREE.BoxGeometry(1.37, 0.14, 0.67), obs, 0, 3.87, 0);
  put(g, new THREE.PlaneGeometry(0.95, 1.71), new THREE.MeshBasicMaterial({ map: tex, fog: false }), 0, 2.17, 0.28);
  put(g, new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0x6FF0FF }), 0, 3.42, 0.3);
  let blink = null;
  function draw(on) {
    if (on === blink) return;
    blink = on;
    cx.fillStyle = '#06201F'; cx.fillRect(0, 0, 256, 460);
    cx.fillStyle = '#7FF6FF'; cx.textAlign = 'center';
    cx.font = '600 30px Menlo, monospace';
    T.borne.forEach((s, i) => cx.fillText(s, 128, 60 + i * 44));
    cx.font = '700 96px Menlo, monospace'; cx.fillText(T.borneJour, 128, 360);
    if (on) { cx.fillStyle = '#FFD27A'; cx.font = '500 22px Menlo, monospace'; cx.fillText(T.aujourdhui, 128, 420); }
    tex.needsUpdate = true;
  }
  draw(true);
  return { g, draw };
}

// ── Boue craquelée ──────────────────────────────────────────────────────────
// Voronoï raccordable (distances prises sur le tore), comme les bobines de la station.
export function makeCrackTexture(repeat) {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S), d = img.data, r = rng(3), P = [];
  for (let i = 0; i < 26; i++) P.push([r() * S, r() * S, r()]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let f1 = 1e9, f2 = 1e9, id = 0;
    for (const [px, py, k] of P) {
      let dx = Math.abs(x - px), dy = Math.abs(y - py); dx = Math.min(dx, S - dx); dy = Math.min(dy, S - dy);
      const dd = Math.hypot(dx, dy); if (dd < f1) { f2 = f1; f1 = dd; id = k; } else if (dd < f2) f2 = dd;
    }
    const e = clamp01((f2 - f1) / 2.2), v = Math.min(255, (0.88 + id * 0.12) * (0.55 + 0.45 * e * e * (3 - 2 * e)) * 255), o = (y * S + x) * 4;
    d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = canvasTex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8;
  return t;
}
