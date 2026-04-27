// Shared mini-game utilities

export function fmtNumber(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

// 5% of current candies × (level+1) × (series+1)
export function calcCandyReward(currentCandies, level, series) {
  return Math.floor(currentCandies * 0.05 * (level + 1) * (series + 1));
}

// ── DYNAMIC HUD SLOTS ─────────────────────────────────────────────────────────
// Each mini-game gets its own slot; multiple games can display simultaneously.

const _hudContainer = document.getElementById('minigame-hud');

export function createHudSlot(id, html) {
  let el = document.getElementById(`mg-${id}`);
  if (!el) {
    el = document.createElement('div');
    el.id = `mg-${id}`;
    el.className = 'mg-slot';
    _hudContainer.appendChild(el);
  }
  el.innerHTML = html;
  el.style.display = 'block';
  return el;
}

export function updateHudSlot(id, html) {
  const el = document.getElementById(`mg-${id}`);
  if (el) el.innerHTML = html;
}

export function removeHudSlot(id) {
  const el = document.getElementById(`mg-${id}`);
  if (el) el.style.display = 'none';
}
