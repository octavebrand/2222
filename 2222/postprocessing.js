import * as THREE from 'three';
import { EffectComposer }  from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass }      from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass }      from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader }      from 'three/examples/jsm/shaders/FXAAShader.js';
import { renderer, scene, camera } from './world.js';

// ── Encoding correct pour que le composer ne dessature pas ────────────────────
renderer.outputEncoding = THREE.sRGBEncoding;

const renderTarget = new THREE.WebGLRenderTarget(innerWidth, innerHeight, {
  encoding: THREE.sRGBEncoding,
});

export const composer = new EffectComposer(renderer, renderTarget);

// 1. Rendu de base
composer.addPass(new RenderPass(scene, camera));

// 2. Bloom doux
export const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(innerWidth, innerHeight),
  0.50,  // strength
  0.60,  // radius
  0.78   // threshold — seulement les éléments très lumineux (portails, déesse)
);
composer.addPass(bloomPass);

// 3. FXAA
const fxaaPass = new ShaderPass(FXAAShader);
fxaaPass.material.uniforms['resolution'].value.set(1 / innerWidth, 1 / innerHeight);
composer.addPass(fxaaPass);

// ── RESIZE ────────────────────────────────────────────────────────────────────
window.addEventListener('resize', () => {
  composer.setSize(innerWidth, innerHeight);
  fxaaPass.material.uniforms['resolution'].value.set(1 / innerWidth, 1 / innerHeight);
  bloomPass.setSize(innerWidth, innerHeight);
});