// Style « Un seul trait » : la silhouette de la sonde, rien dedans (planche de l'atelier, 23/12).
// La sonde est dessinée invisible (elle garde son ombre), puis en blanc dans un masque à part (calque 1) ;
// un quad plein écran trace le bord du masque d'une ligne fine qui ondule. Rendu après la scène, par-dessus.
import * as THREE from 'three';

export const TRAIT_LAYER = 1;
const hide = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const maskMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF, side: THREE.DoubleSide, fog: false });
export function traitify(root) {
  root.traverse(o => {
    if (o.isSprite) o.visible = false;
    else if (o.isMesh) { o.material = hide; o.layers.enable(TRAIT_LAYER); }
  });
}

// Une passe par renderer (le jeu, l'atelier, l'aperçu du menu Tab) : son masque est à sa taille.
export function makeTraitPass() {
  const rt = new THREE.WebGLRenderTarget(4, 4);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { uMask: { value: rt.texture }, uRes: { value: new THREE.Vector2(4, 4) }, uColor: { value: new THREE.Vector3() }, uW: { value: 2 }, uAmp: { value: .6 }, uT: { value: 0 } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      uniform sampler2D uMask; uniform vec2 uRes; uniform vec3 uColor; uniform float uW, uAmp, uT;
      void main() {
        vec2 p = gl_FragCoord.xy;
        p += vec2(sin(p.y * .045 + uT * 2.1), cos(p.x * .05 + uT * 1.7)) * uAmp;
        float lo = 1., hi = 0.;
        for (int i = 0; i < 12; i++) {
          float a = float(i) * .5236;
          float m = texture2D(uMask, (p + vec2(cos(a), sin(a)) * uW) / uRes).r;
          lo = min(lo, m); hi = max(hi, m);
        }
        float e = hi - lo;
        if (e < .02) discard;
        gl_FragColor = vec4(uColor, smoothstep(.0, .6, e));
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
  const ovScene = new THREE.Scene(); ovScene.add(quad);
  const ovCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2(), cc = new THREE.Color();
  return {
    // hex : couleur du trait ; speedN : il ondule un peu plus en courant.
    render(renderer, scene, camera, hex, speedN, t) {
      renderer.getDrawingBufferSize(size);
      if (rt.width !== size.x || rt.height !== size.y) rt.setSize(size.x, size.y);
      const bg = scene.background, fog = scene.fog, layers = camera.layers.mask, ca = renderer.getClearAlpha(), auto = renderer.shadowMap.autoUpdate;
      renderer.getClearColor(cc);
      scene.background = null; scene.fog = null; scene.overrideMaterial = maskMat; camera.layers.set(TRAIT_LAYER);
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
      renderer.setRenderTarget(null); renderer.setClearColor(cc, ca);
      renderer.shadowMap.autoUpdate = auto;
      scene.background = bg; scene.fog = fog; scene.overrideMaterial = null; camera.layers.mask = layers;
      const u = mat.uniforms, pr = renderer.getPixelRatio();
      u.uRes.value.copy(size); u.uW.value = 1.25 * pr; u.uAmp.value = (.5 + speedN * 1.4) * pr; u.uT.value = t;
      u.uColor.value.set((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255);
      const ac = renderer.autoClear;
      renderer.autoClear = false; renderer.render(ovScene, ovCam); renderer.autoClear = ac;
    },
    dispose() { rt.dispose(); mat.dispose(); quad.geometry.dispose(); },
  };
}
