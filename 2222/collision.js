// AABB colliders — any level can register boxes, player resolves against them

const _colliders = [];

export function addBoxCollider(cx, cz, hw, hd, maxY = Infinity) {
  _colliders.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd, maxY });
}

export function clearColliders() { _colliders.length = 0; }

// Circle vs AABB resolution — skips colliders the player is already above
export function resolvePosition(px, pz, radius, playerY = 0) {
  let nx = px, nz = pz;
  for (const c of _colliders) {
    if (playerY >= c.maxY) continue;
    const clampX = Math.max(c.minX, Math.min(c.maxX, nx));
    const clampZ = Math.max(c.minZ, Math.min(c.maxZ, nz));
    const dx = nx - clampX, dz = nz - clampZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq) || 0.001;
      const overlap = radius - dist;
      nx += (dx / dist) * overlap;
      nz += (dz / dist) * overlap;
    }
  }
  return { x: nx, z: nz };
}
