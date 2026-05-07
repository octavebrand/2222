export const priestCaptured = [false, false, false, false, false];

export function markPriestCaptured(levelIndex) {
  priestCaptured[levelIndex] = true;
  return priestCaptured.every(Boolean);
}

export function isPriestCaptured(levelIndex) {
  return priestCaptured[levelIndex];
}
