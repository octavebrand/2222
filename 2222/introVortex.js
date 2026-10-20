// Fond animé de l'écran d'accueil — même spirale violette que l'item du shop
// (city.js/_makeVortexMaterial) et la zone Éclipse de l'Observatoire
// (levels/levelAntenna.js/setPlazaVortex), rejouée en WebGL brut plutôt qu'en
// Three.js : ouvrir une scène/caméra pour un simple fond plein écran derrière
// un menu HTML serait too much, et le renderer principal n'a pas encore de
// niveau chargé à cet instant (le jeu démarre seulement au clic sur le menu).
const VERT_SRC = `
  attribute vec2 aPos;
  void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// Mêmes formules que le shader Three.js d'origine (spirale + assombrissement
// en bord de champ), rebasées sur les coordonnées écran via uScale à la place
// des coordonnées monde — le rendu reste visuellement identique.
const FRAG_SRC = `
  precision mediump float;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uScale;
  void main() {
    vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) * uScale;
    float r = length(p);
    float a = atan(p.y, p.x);
    float spiral = sin(r * 0.4 - a * 3.0 - uTime * 1.3);
    float rings  = smoothstep(0.1, 1.0, spiral);
    vec3 base = vec3(0.07, 0.015, 0.16);
    vec3 glow = vec3(0.58, 0.16, 0.90);
    vec3 col  = mix(base, glow, rings);
    col *= 1.0 - smoothstep(20.0, 55.0, r) * 0.35;
    // Le menu HTML se centre exactement sur r=0 (cf CSS #intro-screen,
    // justify-content/align-items:center) : la spirale y reste pleinement
    // visible et animée, mais assombrie sous les boutons pour que le texte
    // reste lisible sans la cacher ni l'arrêter ailleurs à l'écran.
    col *= mix(0.30, 1.0, smoothstep(4.0, 16.0, r));
    gl_FragColor = vec4(col, 1.0);
  }
`;

function _compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return s;
}

// Retourne une fonction stop() — pas besoin de plus, l'écran d'accueil ne se
// réaffiche que via le raccourci manette (cf main.js), un cas assez rare pour
// simplement relancer proprement plutôt que garder l'état en pause.
// speed : { value } lu à chaque frame — l'écran de transmission s'en sert pour
// figer la spirale à T10 (le temps est intégré, pas recalculé depuis t0, sinon
// changer la vitesse ferait sauter la phase).
export function startIntroVortex(canvas, speed = { value: 1 }) {
  const gl = canvas.getContext('webgl');
  if (!gl) return () => {}; // dégradé silencieux : le fond noir de #intro-screen sert de secours

  const prog = gl.createProgram();
  gl.attachShader(prog, _compile(gl, gl.VERTEX_SHADER, VERT_SRC));
  gl.attachShader(prog, _compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  // Triangle unique surdimensionné : couvre tout le viewport en un seul
  // draw call, sans buffer d'indices ni second triangle.
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uRes   = gl.getUniformLocation(prog, 'uResolution');
  const uTime  = gl.getUniformLocation(prog, 'uTime');
  const uScale = gl.getUniformLocation(prog, 'uScale');

  function resize() {
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width  = canvas.clientWidth  * dpr;
    canvas.height = canvas.clientHeight * dpr;
    gl.viewport(0, 0, canvas.width, canvas.height);
    // Une dizaine de tours de spirale visibles quelle que soit la taille de
    // fenêtre : l'échelle suit la plus petite dimension, pas les pixels bruts.
    gl.uniform1f(uScale, 24 / Math.min(canvas.width, canvas.height));
  }
  window.addEventListener('resize', resize);
  resize();

  let raf = null;
  let t = 0, last = performance.now();
  function frame() {
    const now = performance.now();
    t += Math.min(0.1, (now - last) / 1000) * speed.value;
    last = now;
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    raf = requestAnimationFrame(frame);
  }
  frame();

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
  };
}
