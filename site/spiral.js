// Copie autonome de la spirale de 2222/introVortex.js : le site est déployé
// sans passer par le bundler du jeu, il ne peut donc pas l'importer.
const VERT_SRC = `
  attribute vec2 aPos;
  void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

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
    col *= mix(0.30, 1.0, smoothstep(4.0, 16.0, r));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const canvas = document.getElementById('spiral');
const gl = canvas.getContext('webgl');

if (gl) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT_SRC], [gl.FRAGMENT_SHADER, FRAG_SRC]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  gl.useProgram(prog);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uRes   = gl.getUniformLocation(prog, 'uResolution');
  const uTime  = gl.getUniformLocation(prog, 'uTime');
  const uScale = gl.getUniformLocation(prog, 'uScale');

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let t = 0, last = performance.now();

  function draw() {
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function resize() {
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width  = canvas.clientWidth  * dpr;
    canvas.height = canvas.clientHeight * dpr;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1f(uScale, 24 / Math.min(canvas.width, canvas.height));
    if (still) draw();
  }
  addEventListener('resize', resize);
  resize();

  if (!still) {
    (function frame() {
      const now = performance.now();
      t += Math.min(0.1, (now - last) / 1000);
      last = now;
      draw();
      requestAnimationFrame(frame);
    })();
  }
}

