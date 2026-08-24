import * as THREE from 'three';
import { scene } from '../world.js';
import { makeAntenna, removeAntenna, animateAntenna } from '../antenna.js';

export function swapTrees() {}

export const atmosphere = {
  fogColor: 0x030508,
  fogNear:  30,
  fogFar:   100,
};

export function heightFn() { return 0; }

let _floor  = null;
let _stars  = null;

export function load(_scene) {
  // Sol sombre et légèrement brillant
  const floorGeo = new THREE.PlaneGeometry(300, 300, 1, 1);
  const floorMat = new THREE.MeshPhongMaterial({
    color:    0x080C14,
    emissive: 0x010306,
    shininess: 25,
  });
  _floor = new THREE.Mesh(floorGeo, floorMat);
  _floor.rotation.x = -Math.PI / 2;
  _floor.receiveShadow = true;
  scene.add(_floor);

  // Champ d'étoiles — points statiques autour du niveau
  const starCount = 600;
  const starGeo   = new THREE.BufferGeometry();
  const positions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi   = Math.acos(2 * Math.random() - 1);
    const r     = 80 + Math.random() * 40;
    positions[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) * 0.6 + 8; // au-dessus du sol
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  _stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xCCDDFF, size: 0.28, sizeAttenuation: true }),
  );
  scene.add(_stars);

  // L'antenne au centre
  makeAntenna(0, 0);
}

export function unload(_scene) {
  scene.remove(_floor);
  _floor.geometry.dispose();
  _floor.material.dispose();
  _floor = null;

  scene.remove(_stars);
  _stars.geometry.dispose();
  _stars.material.dispose();
  _stars = null;

  removeAntenna();
}

export function animate(dt) {
  animateAntenna(dt);
}
