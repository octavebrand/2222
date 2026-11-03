// Passage d'une vague à l'autre, façon Rez : une sphère filaire part du joueur
// et balaie l'île (le « scan » de la vague analysée), l'analyzation monte à
// l'écran, puis le numéro de la vague suivante arrive en glitch entre deux
// lignes de balayage. Remplace le simple « COUCHE n/9 » (retour du 16/10).
// Écran : du DOM animé en transform/opacity seulement ; scène : une seule sphère.
import * as THREE from 'three';
import { scene, camera, renderer } from '../../world.js';
import { playTone } from '../../audio/sfx.js';

const DUR      = 2.6;
const SCAN_T   = 1.6;
const SCAN_R   = 80;
const COUNT_T  = 0.9;    // l'analyzation monte pendant ce temps

let _sphere = null, _ring = null, _el = null, _pctEl = null, _t = -1, _from = 0, _to = 0;

function _style() {
  if (document.getElementById('wave-fx-style')) return;
  const st = document.createElement('style');
  st.id = 'wave-fx-style';
  st.textContent = `
    #wave-fx { position:fixed; inset:0; z-index:57; pointer-events:none; font-family:monospace; color:#E8FBFF; }
    #wave-fx .lf-line { position:absolute; left:0; right:0; height:1px; background:currentColor; box-shadow:0 0 12px currentColor;
      opacity:0; animation:lf-sweep 1.1s ease-out forwards; }
    #wave-fx .lf-line.up { animation-name:lf-sweep-up; }
    @keyframes lf-sweep    { 0% { transform:translateY(50vh); opacity:.9; } 100% { transform:translateY(100vh); opacity:0; } }
    @keyframes lf-sweep-up { 0% { transform:translateY(50vh); opacity:.9; } 100% { transform:translateY(0); opacity:0; } }
    #wave-fx .lf-box { position:absolute; left:50%; top:50%; width:min(460px,80vw); transform:translate(-50%,-50%);
      animation:lf-box ${DUR}s ease-in-out forwards; }
    @keyframes lf-box { 0% { opacity:0; } 8% { opacity:1; } 82% { opacity:1; } 100% { opacity:0; } }
    #wave-fx .lf-corner { position:absolute; width:22px; height:22px; border:2px solid currentColor; opacity:.8;
      animation:lf-corner .5s cubic-bezier(.2,1.6,.4,1) forwards; }
    @keyframes lf-corner { 0% { transform:scale(1.8); opacity:0; } 100% { transform:scale(1); opacity:.8; } }
    #wave-fx .lf-label { font-size:11px; letter-spacing:.4em; opacity:.7; display:flex; justify-content:space-between; }
    #wave-fx .lf-bar { height:3px; margin:8px 0 18px; background:rgba(255,255,255,.15); overflow:hidden; }
    #wave-fx .lf-fill { height:100%; background:currentColor; box-shadow:0 0 10px currentColor; transform-origin:left;
      transition:transform ${COUNT_T}s cubic-bezier(.3,0,.2,1); }
    #wave-fx .lf-kicker { font-size:12px; letter-spacing:.6em; padding-left:.6em; opacity:0; text-align:center; animation:lf-in .4s ${COUNT_T}s ease-out forwards; }
    #wave-fx .lf-big { text-align:center; letter-spacing:.12em; padding-left:.12em; line-height:1.1; text-shadow:0 0 24px currentColor; }
    #wave-fx .lf-big span { display:inline-block; opacity:0; animation:lf-glitch .45s steps(4) forwards; }
    @keyframes lf-in { from { opacity:0; transform:translateY(6px); } to { opacity:.8; transform:none; } }
    @keyframes lf-glitch {
      0%  { opacity:0; transform:translate(-14px,0) skewX(30deg); }
      30% { opacity:1; transform:translate(8px,-3px) skewX(-20deg); }
      60% { opacity:.6; transform:translate(-4px,2px); }
      100%{ opacity:1; transform:none; }
    }
  `;
  document.head.appendChild(st);
}

// label : libellé de la jauge (« analyzation ») ; kicker / big : ce qui arrive (« 4 / 9 »
// seul — le mot « vague » a été retiré le 16/10 —, ou « alerte » / le nom du boss) ;
// size : taille de big en px ; from / to : analyzation avant / après (0-1) ;
// col : couleur (CSS) ; origin : centre du balayage dans la scène.
// Balayage de la traversée d'un portail : même grille que la vague, mais sur un canevas à part au-dessus
// du fondu au noir (z 101 > 100), pour la voir passer sur le noir. Elle s'étend lentement (SPREAD_T) mais
// s'estompe vite (FADE_FROM → END, le noir est complet à ~0,65 s). Sa caméra suit celle du jeu jusqu'au
// déchargement du niveau (FREEZE_AT = l'attente de loadLevel) : à l'arrivée elle saute au spawn.
// Horloge réelle, hors de l'état de la vague (le mode de tir peut en jouer une en même temps).
const SPREAD_T = 3.2, FREEZE_AT = 0.65, FADE_FROM = 0.3, END = 0.6;
export function playScanFx({ col, origin }) {
  const rdr = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  rdr.setPixelRatio(renderer.getPixelRatio());
  rdr.setSize(window.innerWidth, window.innerHeight);
  const cv = rdr.domElement;
  Object.assign(cv.style, { position: 'fixed', inset: '0', zIndex: '101', pointerEvents: 'none' });
  document.body.appendChild(cv);
  const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera();
  const mat = (o, extra = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(col), transparent: true, opacity: o, depthWrite: false, ...extra });
  const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), mat(0.8, { wireframe: true }));
  const rg = new THREE.RingGeometry(0.96, 1, 96); rg.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(rg, mat(0.9, { side: THREE.DoubleSide }));
  sphere.position.copy(origin); ring.position.copy(origin).setY(origin.y + 0.1);
  sc.add(sphere, ring);
  playTone(160, { dur: 1.3, vol: 0.07, type: 'sawtooth', to: 1400, cutoff: 2600 });

  const t0 = performance.now();
  const step = now => {
    const t = (now - t0) / 1000;
    if (t >= END) {
      for (const m of [sphere, ring]) { m.geometry.dispose(); m.material.dispose(); }
      rdr.dispose(); rdr.forceContextLoss(); cv.remove();
      return;
    }
    if (t < FREEZE_AT) {
      camera.updateMatrixWorld();
      camera.matrixWorld.decompose(cam.position, cam.quaternion, cam.scale);
      cam.fov = camera.fov; cam.aspect = camera.aspect; cam.near = camera.near; cam.far = camera.far;
      cam.updateProjectionMatrix();
    }
    const u = t / SPREAD_T, e = 1 - (1 - u) * (1 - u);
    const f = (x => 1 - x * x * (3 - 2 * x))(Math.min(1, Math.max(0, (t - FADE_FROM) / (END - FADE_FROM))));
    sphere.rotation.y = t * 0.6;
    sphere.scale.setScalar(1 + e * SCAN_R); sphere.material.opacity = 0.8 * f;
    ring.scale.setScalar(1 + e * SCAN_R * 1.2); ring.material.opacity = 0.9 * f;
    rdr.render(sc, cam);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function playWaveFx({ label, kicker, big, size = 36, from, to, col = '#9FF4FF', origin }) {
  disposeWaveFx();
  _style();
  _from = from; _to = to; _t = 0;

  _sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(col),
    wireframe: true, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  const rg = new THREE.RingGeometry(0.96, 1, 96); rg.rotateX(-Math.PI / 2);
  _ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: new THREE.Color(col), transparent: true, opacity: 0.8,
    depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  _sphere.position.copy(origin); _ring.position.copy(origin).setY(origin.y + 0.1);
  scene.add(_sphere, _ring);

  _el = document.createElement('div');
  _el.id = 'wave-fx';
  _el.style.color = col;
  const corners = [['left:-14px;top:-14px', 'border-right:0;border-bottom:0'], ['right:-14px;top:-14px', 'border-left:0;border-bottom:0'],
    ['left:-14px;bottom:-14px', 'border-right:0;border-top:0'], ['right:-14px;bottom:-14px', 'border-left:0;border-top:0']]
    .map(([pos, b]) => `<div class="lf-corner" style="${pos};${b}"></div>`).join('');
  const letters = [...big].map((c, i) => `<span style="animation-delay:${(COUNT_T + 0.15 + i * 0.06).toFixed(2)}s">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
  _el.innerHTML = `<div class="lf-line"></div><div class="lf-line up"></div>
    <div class="lf-box">${corners}
      <div class="lf-label"><span>${label}</span><span class="lf-pct">${(from * 100).toFixed(2)}%</span></div>
      <div class="lf-bar"><div class="lf-fill" style="transform:scaleX(${from})"></div></div>
      ${kicker ? `<div class="lf-kicker">${kicker}</div>` : ''}
      <div class="lf-big" style="font-size:${size}px">${letters}</div>
    </div>`;
  document.body.appendChild(_el);
  _pctEl = _el.querySelector('.lf-pct');
  requestAnimationFrame(() => { const f = _el?.querySelector('.lf-fill'); if (f) f.style.transform = `scaleX(${to})`; });

  playTone(160, { dur: 1.3, vol: 0.07, type: 'sawtooth', to: 1400, cutoff: 2600 });
  [0, 4, 7, 12].forEach((s, i) => setTimeout(() => playTone(440 * Math.pow(2, s / 12), { dur: 0.25, vol: 0.06 }), 120 + i * 110));
}

export function updateWaveFx(dt) {
  if (_t < 0) return;
  _t += dt;
  const u = Math.min(1, _t / SCAN_T), e = 1 - Math.pow(1 - u, 3);
  if (_sphere) {
    _sphere.scale.setScalar(1 + e * SCAN_R);
    _sphere.rotation.y += dt * 0.6;
    _sphere.material.opacity = 0.5 * (1 - u);
    _ring.scale.setScalar(1 + e * SCAN_R * 1.2);
    _ring.material.opacity = 0.8 * (1 - u);
  }
  if (_pctEl) {
    const c = Math.min(1, _t / COUNT_T);
    _pctEl.textContent = `${((_from + (_to - _from) * c) * 100).toFixed(2)}%`;
  }
  if (_t >= DUR) disposeWaveFx();
}

export function disposeWaveFx() {
  for (const m of [_sphere, _ring]) {
    if (!m) continue;
    m.geometry.dispose(); m.material.dispose(); scene.remove(m);
  }
  _sphere = _ring = null;
  _el?.remove(); _el = null; _pctEl = null;
  _t = -1;
}
