// AABB colliders — any level can register boxes, player resolves against them

const _colliders = [];

// Renvoie la boîte, pour un objet qui doit la retirer lui-même en cours de niveau (removeCollider) ;
// levelManager vide tout au déchargement.
export function addBoxCollider(cx, cz, hw, hd, maxY = Infinity) {
  const c = { minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd, maxY };
  _colliders.push(c);
  return c;
}
export function removeCollider(c) {
  const i = _colliders.indexOf(c);
  if (i >= 0) _colliders.splice(i, 1);
}

export function clearColliders() { _colliders.length = 0; _circles.length = 0; }

// Troncs, colonnes, rochers : cercles pris à ~0,6 u du sol (pied du tronc décalé sur les palmiers
// penchés), pour la sonde seule (player.js) : les ennemis du mode de tir, qui foncent droit sur le
// joueur, resteraient plantés derrière. obj caché ou retiré de la scène (flash du passé) :
// traversable.
const _circles = [];
export function addCircleCollider(x, z, r, maxY, obj) { _circles.push({ x, z, r, maxY, obj }); }
export function resolveCircles(px, pz, radius, playerY) {
  for (const t of _circles) {
    if (playerY >= t.maxY || !t.obj.visible || !t.obj.parent) continue;
    const dx = px - t.x, dz = pz - t.z, min = t.r + radius, d2 = dx * dx + dz * dz;
    if (d2 >= min * min) continue;
    if (d2 === 0) { px = t.x + min; continue; }
    const d = Math.sqrt(d2);
    px = t.x + dx / d * min; pz = t.z + dz / d * min;
  }
  return { x: px, z: pz };
}

// Circle vs AABB resolution — skips colliders the player is already above
export function resolvePosition(px, pz, radius, playerY = 0) {
  let nx = px, nz = pz;
  for (const c of _colliders) {
    if (playerY >= c.maxY) continue;
    const clampX = Math.max(c.minX, Math.min(c.maxX, nx));
    const clampZ = Math.max(c.minZ, Math.min(c.maxZ, nz));
    const dx = nx - clampX, dz = nz - clampZ;
    const distSq = dx * dx + dz * dz;
    // Centre entré dans la boîte (pas trop long sur une image) : sortie par la face la plus proche,
    // sinon la poussée était nulle et on traversait le mur.
    if (distSq === 0) {
      const pl = nx - c.minX, pr = c.maxX - nx, pb = nz - c.minZ, pf = c.maxZ - nz, m = Math.min(pl, pr, pb, pf);
      if (m === pl) nx = c.minX - radius; else if (m === pr) nx = c.maxX + radius;
      else if (m === pb) nz = c.minZ - radius; else nz = c.maxZ + radius;
      continue;
    }
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq) || 0.001;
      const overlap = radius - dist;
      nx += (dx / dist) * overlap;
      nz += (dz / dist) * overlap;
    }
  }
  return { x: nx, z: nz };
}
