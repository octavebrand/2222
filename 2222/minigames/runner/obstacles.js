import * as THREE from 'three';
import { scene } from '../../world.js';

const OBS_COUNT      = 22;
const HIT_R          = 1.15;   // collision horizontale
const HIT_VERT       = 0.65;   // demi-hauteur de collision verticale
const NEAR_R         = 2.2;
const NEAR_VERT      = 1.10;
const BOOST_COUNT    = 8;
const BOOST_CD       = 2.5;
const BOOST_PICKUP_R = 1.2;
const _NEON_COLS     = [0xFF2288, 0x22FFDD, 0xFF8800, 0x8822FF];
const _ROAD_OBS      = 4.5;    // portée latérale max (± du centre)

// 5 tiers : sol → très haut (plafond runner à 5u)
const _TIER_Y = [0.35, 1.20, 2.20, 3.40, 4.70];

function _pickTier() {
  const r = Math.random();
  if (r < 0.35) return 0;   // 35% sol
  if (r < 0.57) return 1;   // 22% bas
  if (r < 0.77) return 2;   // 20% mid
  if (r < 0.91) return 3;   // 14% haut
  return 4;                  //  9% très haut
}

let _pool       = [];
let _boostPool  = [];
let _theme      = 0;
let _totalLen   = 1;
let _ready      = false;

let _edgeMeshes  = [];
let _edgeGeo     = null;
let _rockIM      = null;
let _stumpIM     = null;
let _boostIM     = null;
let _boostBeamIM = null;

const _dummy = new THREE.Object3D();

export function initObstacles(theme, path) {
  _theme     = theme;
  _totalLen  = path.totalLen;
  _ready     = false;
  _pool      = [];
  _boostPool = [];

  if (theme === 0) {
    _edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.58, 0.58, 0.58));
  }

  // Pré-déterminer types + positions pour allouer les InstancedMeshes au plus juste
  const slotLen = _totalLen / OBS_COUNT;
  const minGap  = slotLen * 0.45;
  const obsData = [];

  for (let i = 0; i < OBS_COUNT; i++) {
    const tier     = _pickTier();
    const yOff     = _TIER_Y[tier];
    const pathDist = (slotLen * i + minGap + Math.random() * (slotLen - minGap)) % _totalLen;
    const laneOff  = (Math.random() * 2 - 1) * _ROAD_OBS;
    const { pos, right } = path.getAt(pathDist);
    const wx = pos.x + right.x * laneOff;
    const wy = pos.y;
    const wz = pos.z + right.z * laneOff;
    // Souches uniquement au sol (tier 0), rochers à toutes les hauteurs
    const isStump = theme === 1 && tier === 0 && Math.random() < 0.40;
    obsData.push({ wx, wy, wz, yOff, tier, isStump });
  }

  if (theme === 1) {
    const nRocks  = obsData.filter(o => !o.isStump).length;
    const nStumps = obsData.filter(o =>  o.isStump).length;
    _rockIM = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.65, 0),
      new THREE.MeshPhongMaterial({ color: 0x706050, flatShading: true }),
      nRocks
    );
    scene.add(_rockIM);
    if (nStumps > 0) {
      _stumpIM = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.35, 0.5, 1.1, 6),
        new THREE.MeshPhongMaterial({ color: 0x5C3A18, flatShading: true }),
        nStumps
      );
      scene.add(_stumpIM);
    }
  }

  let ri = 0, si = 0;

  for (const o of obsData) {
    const { wx, wy, wz, yOff, tier, isStump } = o;

    if (theme === 0) {
      const ry0 = Math.random() * Math.PI * 2;
      const ls  = new THREE.LineSegments(
        _edgeGeo,
        new THREE.LineBasicMaterial({ color: _NEON_COLS[_edgeMeshes.length % _NEON_COLS.length] })
      );
      ls.position.set(wx, wy + yOff, wz);
      ls.rotation.set(0, ry0, 0);
      scene.add(ls);
      _edgeMeshes.push(ls);
      _pool.push({ wx, wz, yOff, ry: ry0, rotSpd: 0.30 + Math.random() * 0.45 });
    } else {
      // Rochers aériens légèrement plus grands (plus visibles)
      const scale = isStump ? 1 : (0.75 + tier * 0.18 + Math.random() * 0.30);
      _dummy.position.set(wx, wy + yOff, wz);
      _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      if (isStump) _stumpIM.setMatrixAt(si++, _dummy.matrix);
      else         _rockIM.setMatrixAt(ri++,  _dummy.matrix);
      _pool.push({ wx, wz, yOff });
    }
  }

  if (_rockIM)  _rockIM.instanceMatrix.needsUpdate  = true;
  if (_stumpIM) _stumpIM.instanceMatrix.needsUpdate = true;

  _initBoostMarks(theme, path);
  _ready = true;
}

function _makeBoostGradTex(colorHex) {
  const cv = document.createElement('canvas');
  cv.width = 2; cv.height = 64;
  const ctx = cv.getContext('2d');
  const c = new THREE.Color(colorHex);
  const [r, g, b] = [Math.round(c.r*255), Math.round(c.g*255), Math.round(c.b*255)];
  const grd = ctx.createLinearGradient(0, 0, 0, 64);
  grd.addColorStop(0, `rgba(${r},${g},${b},0)`);    // canvas top → sol → transparent
  grd.addColorStop(1, `rgba(${r},${g},${b},0.20)`); // canvas bas → plafond → 20%
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 2, 64);
  return new THREE.CanvasTexture(cv);
}

// Prisme en forme de double-flèche montant jusqu'à H — mêmes coordonnées XZ que les flèches
function _makeEmanationGeo(H) {
  const tris = [
    [[-0.95, -0.45], [-0.48,  0.62], [-0.05, -0.45]],
    [[ 0.02, -0.45], [ 0.48,  0.62], [ 0.95, -0.45]],
  ];
  const pos = [], uv = [], idx = [];
  let vi = 0;
  for (const [[ax,az],[bx,bz],[cx,cz]] of tris) {
    pos.push(ax,0,az, bx,0,bz, cx,0,cz, ax,H,az, bx,H,bz, cx,H,cz);
    uv.push(0,0, 0,0, 0,0,  0,1, 0,1, 0,1);
    const [b0,b1,b2, t0,t1,t2] = [vi,vi+1,vi+2, vi+3,vi+4,vi+5];
    vi += 6;
    idx.push(b0,b1,b2);                        // face basse
    idx.push(b0,b1,t1, b0,t1,t0);             // paroi AB
    idx.push(b1,b2,t2, b1,t2,t1);             // paroi BC
    idx.push(b2,b0,t0, b2,t0,t2);             // paroi CA
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv',       new THREE.Float32BufferAttribute(uv,  2));
  geo.setIndex(idx);
  return geo;
}

function _makeDoubleArrowGeo() {
  const t1 = new THREE.Shape();
  t1.moveTo(-0.85, -0.45); t1.lineTo(-0.38, 0.62); t1.lineTo( 0.05, -0.45); t1.closePath();
  const t2 = new THREE.Shape();
  t2.moveTo( 0.12, -0.45); t2.lineTo( 0.58, 0.62); t2.lineTo( 1.05, -0.45); t2.closePath();
  const geo = new THREE.ExtrudeGeometry([t1, t2], { depth: 0.10, bevelEnabled: false });
  geo.translate(-0.10, 0, 0);
  geo.rotateX(Math.PI / 2);   // à plat dans XZ, pointe dans +Z
  return geo;
}

function _initBoostMarks(theme, path) {
  const L   = path.totalLen;
  const geo = _makeDoubleArrowGeo();
  const mat = new THREE.MeshBasicMaterial({
    color:       theme === 0 ? 0x00FFCC : 0xFFAA22,
    transparent: true,
    opacity:     0.90,
    side:        THREE.DoubleSide,
  });
  _boostIM = new THREE.InstancedMesh(geo, mat, BOOST_COUNT);
  scene.add(_boostIM);

  const emanColor = theme === 0 ? 0x00FFCC : 0xFFAA22;
  const emanGeo   = _makeEmanationGeo(1.1);
  const emanMat   = new THREE.MeshBasicMaterial({
    map:         _makeBoostGradTex(emanColor),
    transparent: true,
    side:        THREE.DoubleSide,
    depthWrite:  false,
    blending:    THREE.AdditiveBlending,
  });
  _boostBeamIM = new THREE.InstancedMesh(emanGeo, emanMat, BOOST_COUNT);
  scene.add(_boostBeamIM);

  const lanes = [-3.5, 3.5, 0, -3.5, 3.5, 0, -3.5, 3.5];
  for (let i = 0; i < BOOST_COUNT; i++) {
    const dist               = ((i + 0.5) / BOOST_COUNT) * L;
    const { pos, tan, right } = path.getAt(dist);
    const laneOff            = lanes[i % lanes.length];
    const wx                 = pos.x + right.x * laneOff;
    const wz                 = pos.z + right.z * laneOff;

    _dummy.position.set(wx, pos.y + 0.08, wz);
    _dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
    _dummy.scale.setScalar(1.6);
    _dummy.updateMatrix();
    _boostIM.setMatrixAt(i, _dummy.matrix);
    _boostBeamIM.setMatrixAt(i, _dummy.matrix);  // même transform que les flèches

    _boostPool.push({ wx, wz, cd: 0 });
  }
  _boostIM.instanceMatrix.needsUpdate     = true;
  _boostBeamIM.instanceMatrix.needsUpdate = true;
}

function _animateCubes(dt) {
  for (let i = 0; i < _pool.length; i++) {
    const obs = _pool[i];
    obs.ry += dt * obs.rotSpd;
    _edgeMeshes[i].rotation.set(Math.sin(obs.ry * 0.7) * 0.22, obs.ry, 0);
  }
}

export function updateObstacles(dt, _speed) {
  for (const b of _boostPool) { if (b.cd > 0) b.cd -= dt; }
  if (_theme === 0) _animateCubes(dt);
}

// Collision horizontale ET verticale par obstacle — le saut n'efface plus tout d'un coup
export function checkCollision(px, pz, vehicleAboveGround) {
  if (!_ready) return null;
  let isNear = false;
  for (const obs of _pool) {
    const dx = px - obs.wx, dz = pz - obs.wz;
    const d2 = dx * dx + dz * dz;
    const dv = Math.abs(vehicleAboveGround - obs.yOff);
    if (d2 < HIT_R  * HIT_R  && dv < HIT_VERT)  return 'hit';
    if (d2 < NEAR_R * NEAR_R && dv < NEAR_VERT)  isNear = true;
  }
  return isNear ? 'near' : null;
}

export function checkBoostMark(px, pz) {
  if (!_ready || !_boostPool.length) return false;
  const r2 = BOOST_PICKUP_R * BOOST_PICKUP_R;
  for (const b of _boostPool) {
    if (b.cd > 0) continue;
    const dx = px - b.wx, dz = pz - b.wz;
    if (dx * dx + dz * dz < r2) { b.cd = BOOST_CD; return true; }
  }
  return false;
}

export function disposeObstacles() {
  _ready     = false;
  _pool      = [];
  _boostPool = [];
  for (const ls of _edgeMeshes) { ls.material.dispose(); scene.remove(ls); }
  if (_edgeGeo) { _edgeGeo.dispose(); _edgeGeo = null; }
  _edgeMeshes = [];
  for (const im of [_rockIM, _stumpIM, _boostIM, _boostBeamIM]) {
    if (!im) continue;
    im.geometry.dispose();
    [].concat(im.material).forEach(m => m.dispose());
    scene.remove(im);
  }
  _rockIM = _stumpIM = _boostIM = _boostBeamIM = null;
}
