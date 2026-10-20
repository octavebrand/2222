import * as THREE from 'three';
import { scene } from '../../world.js';
import { cueManager } from '../../audio/CueManager.js';

const OBS_COUNT      = 22;
const DESERT_OBS     = 34;   // réserve : la densité de cactus est pilotée par le morceau (setObstacleDensity)
const DESERT_BOOST   = 16;   // idem : 8 plots d'origine + 8 bonus révélés après le drop 2
const DENSITY_WINDOW = 95;   // on ne (dé)active jamais un objet dans les 95u devant le joueur : pas de pop-in visible
const HIT_R          = 1.15;   // collision horizontale
const HIT_VERT       = 0.65;   // demi-hauteur de collision verticale
const NEAR_R         = 2.2;
const NEAR_VERT      = 1.10;
export const BOOST_COUNT = 8;
const BOOST_CD       = 2.5;
const BOOST_PICKUP_R = 2.1;  // était 1.2 (30/09) — plus petit que le marquage
                              // visuel lui-même (double-flèche ~±1.5-1.9u après
                              // scale 1.6, cf _makeDoubleArrowGeo/_initBoostMarks) :
                              // on pouvait visuellement rouler sur le plot sans
                              // le déclencher. Couvre maintenant tout le marquage.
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
let _cactusBodyIM = null;
let _cactusArmHIM = null;
let _cactusArmVIM = null;
let _paletteFlashTimer = null; // one-off 6 (30/09)
let _densCactus = 1, _densBoost = 1;
const _zeroM = new THREE.Matrix4().makeScale(0, 0, 0);

const _dummy = new THREE.Object3D();
const _col   = new THREE.Color();
// Même vert que buildCacti() dans levels/desert.js (niveau désert normal) —
// demandé explicitement : les mêmes cactus des deux côtés.
const CACTUS_COLOR = 0x3A6828;
// Lagon : roche volcanique hors de l'eau, coraux dans le tunnel.
const LAGOON_ROCK  = 0x4A4038;
const LAGOON_CORAL = [0xFF6F91, 0xFF9A5A, 0xB46BFF, 0xFFD45A];

export function initObstacles(theme, path) {
  _theme     = theme;
  _totalLen  = path.totalLen;
  _ready     = false;
  _pool      = [];
  _boostPool = [];
  const obsCount = theme === 3 ? DESERT_OBS : OBS_COUNT;

  if (theme === 0) {
    _edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.58, 0.58, 0.58));
  }

  // Pré-déterminer types + positions pour allouer les InstancedMeshes au plus juste
  const slotLen = _totalLen / obsCount;
  const minGap  = slotLen * 0.45;
  const obsData = [];

  for (let i = 0; i < obsCount; i++) {
    const tier     = _pickTier();
    const yOff     = _TIER_Y[tier];
    const pathDist = (slotLen * i + minGap + Math.random() * (slotLen - minGap)) % _totalLen;
    const laneOff  = (Math.random() * 2 - 1) * _ROAD_OBS;
    const { pos, right } = path.getAt(pathDist);
    const wx = pos.x + right.x * laneOff;
    const wy = pos.y;
    const wz = pos.z + right.z * laneOff;
    // Souches uniquement au sol (tier 0, Forêt seulement — le désert n'a
    // qu'un type d'obstacle, le cactus, sur tous les paliers).
    const isStump = theme === 1 && tier === 0 && Math.random() < 0.40;
    obsData.push({ wx, wy, wz, yOff, tier, isStump, pathDist });
  }

  if (theme === 3) {
    // Désert : cactus plantés au sol (voir _buildCactusObstacles), pas des
    // cailloux flottants centrés sur le palier — gère aussi le _pool lui-même.
    _buildCactusObstacles(obsData);
  } else if (theme !== 0) {
    const nRocks  = obsData.filter(o => !o.isStump).length;
    const nStumps = obsData.filter(o =>  o.isStump).length;
    _rockIM = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.65, 0),
      new THREE.MeshPhongMaterial({ color: theme === 4 ? 0x4C5662 : theme === 6 ? 0xFFFFFF : 0x706050, flatShading: true }),
      nRocks
    );
    scene.add(_rockIM);

    if (nStumps > 0) {
      _stumpIM = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.35, 0.50, 1.1, 6),
        new THREE.MeshPhongMaterial({ color: 0x5C3A18, flatShading: true }),
        nStumps
      );
      scene.add(_stumpIM);
    }

    let ri = 0, si = 0;
    for (const o of obsData) {
      const { wx, wy, wz, yOff, tier, isStump } = o;
      _dummy.position.set(wx, wy + yOff, wz);
      _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      // Rochers/souches aériens légèrement plus grands (plus visibles)
      const scale = isStump ? 1 : (0.75 + tier * 0.18 + Math.random() * 0.30);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      if (isStump) _stumpIM.setMatrixAt(si++, _dummy.matrix);
      else {
        if (theme === 6) _rockIM.setColorAt(ri, _col.set(wy < -2 ? LAGOON_CORAL[ri % LAGOON_CORAL.length] : LAGOON_ROCK));
        _rockIM.setMatrixAt(ri++, _dummy.matrix);
      }
      _pool.push({ wx, wz, yOff });
    }
    _rockIM.instanceMatrix.needsUpdate = true;
    if (_rockIM.instanceColor) _rockIM.instanceColor.needsUpdate = true;
    if (_stumpIM) _stumpIM.instanceMatrix.needsUpdate = true;
  }

  if (theme === 0) {
    for (const o of obsData) {
      const { wx, wy, wz, yOff } = o;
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
    }
  }

  _initBoostMarks(theme, path);
  _ready = true;
}

// Cactus saguaro — corps conique + 2 bras (un horizontal, un vertical par
// bras), même construction que buildCacti() dans levels/desert.js. Planté au
// sol (base à wy, pas centré sur yOff) : même les obstacles "haut palier"
// sont un vrai cactus qui monte depuis le sable jusqu'à cette hauteur, pas un
// blob flottant sans rien dessous.
function _buildCactusObstacles(obsData) {
  const n = obsData.length;
  const mat     = new THREE.MeshPhongMaterial({ color: CACTUS_COLOR, flatShading: true, shininess: 6 });
  const bodyGeo = new THREE.CylinderGeometry(0.14, 0.20, 1, 7);
  const armGeo  = new THREE.CylinderGeometry(0.07, 0.10, 1, 6);

  _cactusBodyIM = new THREE.InstancedMesh(bodyGeo, mat, n);
  _cactusArmHIM = new THREE.InstancedMesh(armGeo,  mat, n * 2);
  _cactusArmVIM = new THREE.InstancedMesh(armGeo,  mat, n * 2);

  const _m = () => _dummy.matrix.clone();
  obsData.forEach((o, i) => {
    const mats = [];
    // La hauteur totale dépasse yOff (le centre de la hitbox) d'une bonne
    // marge : le cactus doit visiblement dépasser le point qui bloque, pas
    // s'arrêter pile dessus.
    const tall  = o.yOff + 0.9 + Math.random() * 0.6;
    const armL  = 0.9 + Math.random() * 0.9;
    const armVH = tall * (0.22 + Math.random() * 0.18);
    const armY  = o.wy + tall * (0.45 + Math.random() * 0.2);

    _dummy.position.set(o.wx, o.wy + tall * 0.5, o.wz);
    _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    _dummy.scale.set(1, tall, 1);
    _dummy.updateMatrix();
    _cactusBodyIM.setMatrixAt(i, _dummy.matrix);
    mats.push(_m());

    for (const [s, idx] of [[-1, i * 2], [1, i * 2 + 1]]) {
      _dummy.position.set(o.wx + s * armL * 0.5, armY, o.wz);
      _dummy.rotation.set(0, 0, Math.PI / 2);
      _dummy.scale.set(1, armL, 1);
      _dummy.updateMatrix();
      _cactusArmHIM.setMatrixAt(idx, _dummy.matrix);
      mats.push(_m());

      _dummy.position.set(o.wx + s * armL, armY + armVH * 0.5, o.wz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, armVH, 1);
      _dummy.updateMatrix();
      _cactusArmVIM.setMatrixAt(idx, _dummy.matrix);
      mats.push(_m());
    }

    // rang pseudo-régulier (nombre d'or) : à densité d, les objets actifs
    // restent répartis le long du tour plutôt que groupés
    _pool.push({ wx: o.wx, wz: o.wz, yOff: o.yOff, on: true, rank: (i * 0.6180339887) % 1,
                 pathDist: o.pathDist, mats });
  });

  _cactusBodyIM.instanceMatrix.needsUpdate = true;
  _cactusArmHIM.instanceMatrix.needsUpdate = true;
  _cactusArmVIM.instanceMatrix.needsUpdate = true;
  scene.add(_cactusBodyIM); scene.add(_cactusArmHIM); scene.add(_cactusArmVIM);
  _applyDensity(null);
}

// mats : [corps, brasH(-1), brasV(-1), brasH(+1), brasV(+1)] dans l'ordre de push
function _setCactusOn(i, on) {
  const o = _pool[i];
  o.on = on;
  const [body, h0, v0, h1, v1] = o.mats;
  _cactusBodyIM.setMatrixAt(i, on ? body : _zeroM);
  _cactusArmHIM.setMatrixAt(i * 2,     on ? h0 : _zeroM);
  _cactusArmVIM.setMatrixAt(i * 2,     on ? v0 : _zeroM);
  _cactusArmHIM.setMatrixAt(i * 2 + 1, on ? h1 : _zeroM);
  _cactusArmVIM.setMatrixAt(i * 2 + 1, on ? v1 : _zeroM);
}

function _setBoostOn(b, i, on) {
  b.on = on;
  _boostIM.setMatrixAt(i, on ? b.m : _zeroM);
  _boostBeamIM.setMatrixAt(i, on ? b.m : _zeroM);
}

// playerDist === null : application immédiate (init), sans garde anti pop-in.
function _applyDensity(playerDist) {
  const L = _totalLen;
  const safe = d => playerDist == null || (((d - playerDist) % L) + L) % L > DENSITY_WINDOW;
  let cDirty = false, bDirty = false;
  if (_cactusBodyIM) {
    for (let i = 0; i < _pool.length; i++) {
      const o = _pool[i], want = o.rank < _densCactus;
      if (want !== o.on && safe(o.pathDist)) { _setCactusOn(i, want); cDirty = true; }
    }
  }
  if (_boostIM && _boostPool.length > 8) {
    for (let i = 0; i < _boostPool.length; i++) {
      const b = _boostPool[i], want = b.rank < _densBoost;
      if (want !== b.on && safe(b.pathDist)) { _setBoostOn(b, i, want); bDirty = true; }
    }
  }
  if (cDirty) {
    _cactusBodyIM.instanceMatrix.needsUpdate = true;
    _cactusArmHIM.instanceMatrix.needsUpdate = true;
    _cactusArmVIM.instanceMatrix.needsUpdate = true;
  }
  if (bDirty) {
    _boostIM.instanceMatrix.needsUpdate = true;
    _boostBeamIM.instanceMatrix.needsUpdate = true;
  }
}

// Désert : le morceau pilote la tension (cactus) et la récompense (plots).
export function setObstacleDensity(cactusK, boostK) { _densCactus = cactusK; _densBoost = boostK; }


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
  const nBoost = theme === 3 ? DESERT_BOOST : BOOST_COUNT;
  _boostIM = new THREE.InstancedMesh(geo, mat, nBoost);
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
  _boostBeamIM = new THREE.InstancedMesh(emanGeo, emanMat, nBoost);
  scene.add(_boostBeamIM);

  const lanes = [-3.5, 3.5, 0, -3.5, 3.5, 0, -3.5, 3.5];
  for (let i = 0; i < nBoost; i++) {
    // Désert : les 8 premiers sont les plots d'origine ; les 8 suivants (bonus,
    // intercalés entre eux) ne sont révélés qu'après le drop 2.
    const extra              = i >= BOOST_COUNT;
    const k                  = extra ? i - BOOST_COUNT : i;
    const dist               = ((k + (extra ? 1 : 0.5)) / BOOST_COUNT) * L;
    const { pos, tan, right } = path.getAt(dist);
    const laneOff            = lanes[(k + (extra ? 1 : 0)) % lanes.length];
    const wx                 = pos.x + right.x * laneOff;
    const wz                 = pos.z + right.z * laneOff;

    _dummy.position.set(wx, pos.y + 0.08, wz);
    _dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
    _dummy.scale.setScalar(1.6);
    _dummy.updateMatrix();
    _boostIM.setMatrixAt(i, _dummy.matrix);
    _boostBeamIM.setMatrixAt(i, _dummy.matrix);  // même transform que les flèches

    _boostPool.push({ wx, wz, cd: 0, on: true, rank: extra ? 0.75 : 0.25,
                      pathDist: dist, m: _dummy.matrix.clone() });
  }
  _boostIM.instanceMatrix.needsUpdate     = true;
  _boostBeamIM.instanceMatrix.needsUpdate = true;
  if (theme === 3) _applyDensity(null);
}

function _animateCubes(dt) {
  // Continuous 3 (30/09) : un coup de rotation en plus du tour continu, sur
  // le beat réel — même courbe "sèche" (pow(1-phase,3)) que le flash/FOV,
  // pas la douce du saut : un cube qui accélère net sur le kick, pas qui
  // "respire".
  const beatKick = cueManager.isBeatCalibrated() ? Math.pow(1 - cueManager.getBeatPhase(), 3) : 0;
  for (let i = 0; i < _pool.length; i++) {
    const obs = _pool[i];
    obs.ry += dt * (obs.rotSpd + beatKick * 6);
    _edgeMeshes[i].rotation.set(Math.sin(obs.ry * 0.7) * 0.22, obs.ry, 0);
  }
}

export function updateObstacles(dt, _speed, playerDist = 0) {
  for (const b of _boostPool) { if (b.cd > 0) b.cd -= dt; }
  if (_theme === 0) _animateCubes(dt);
  else if (_theme === 3) _applyDensity(playerDist);
}

// Collision horizontale ET verticale par obstacle — le saut n'efface plus tout d'un coup
let _nearObs = null;
export function getNearObstacle() { return _nearObs; }

export function checkCollision(px, pz, vehicleAboveGround) {
  _nearObs = null;
  if (!_ready) return null;
  let isNear = false;
  for (const obs of _pool) {
    if (obs.on === false) continue;
    const dx = px - obs.wx, dz = pz - obs.wz;
    const d2 = dx * dx + dz * dz;
    const dv = Math.abs(vehicleAboveGround - obs.yOff);
    if (d2 < HIT_R  * HIT_R  && dv < HIT_VERT)  return 'hit';
    if (d2 < NEAR_R * NEAR_R && dv < NEAR_VERT)  { isNear = true; _nearObs = obs; }
  }
  return isNear ? 'near' : null;
}

export function checkBoostMark(px, pz) {
  if (!_ready || !_boostPool.length) return false;
  const r2 = BOOST_PICKUP_R * BOOST_PICKUP_R;
  for (const b of _boostPool) {
    if (b.cd > 0 || b.on === false) continue;
    const dx = px - b.wx, dz = pz - b.wz;
    if (dx * dx + dz * dz < r2) { b.cd = BOOST_CD; return true; }
  }
  return false;
}

// One-off 6 (30/09) : tous les cubes néon (thème 0 uniquement — les autres
// obstacles sont des InstancedMesh sans matériau individuel, pas de sens à y
// appliquer un flash palette par instance) snappent sur UNE couleur puis
// reviennent à leur couleur d'origine — la même formule que celle utilisée à
// la construction (_NEON_COLS[i % length]), pas de stockage supplémentaire.
export function flashPalette(color, durationMs = 220) {
  if (_theme !== 0 || !_edgeMeshes.length) return;
  if (_paletteFlashTimer) clearTimeout(_paletteFlashTimer);
  for (const ls of _edgeMeshes) ls.material.color.setHex(color);
  _paletteFlashTimer = setTimeout(() => {
    _edgeMeshes.forEach((ls, i) => ls.material.color.setHex(_NEON_COLS[i % _NEON_COLS.length]));
    _paletteFlashTimer = null;
  }, durationMs);
}

export function disposeObstacles() {
  _ready     = false;
  _pool      = [];
  _boostPool = [];
  if (_paletteFlashTimer) { clearTimeout(_paletteFlashTimer); _paletteFlashTimer = null; }
  for (const ls of _edgeMeshes) { ls.material.dispose(); scene.remove(ls); }
  if (_edgeGeo) { _edgeGeo.dispose(); _edgeGeo = null; }
  _edgeMeshes = [];
  for (const im of [_rockIM, _stumpIM, _boostIM, _boostBeamIM,
                    _cactusBodyIM, _cactusArmHIM, _cactusArmVIM]) {
    if (!im) continue;
    im.geometry.dispose();
    [].concat(im.material).forEach(m => m.dispose());
    scene.remove(im);
  }
  _rockIM = _stumpIM = _boostIM = _boostBeamIM = null;
  _cactusBodyIM = _cactusArmHIM = _cactusArmVIM = null;
}
