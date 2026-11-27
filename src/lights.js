/** Traffic-light colour for a time difference in minutes (positive = longer than today). */
export function lightFor(deltaMin, t) {
  if (deltaMin <= t.green) return 'green';
  if (deltaMin <= t.yellow) return 'yellow';
  return 'red';
}

const isNum = v => typeof v === 'number' && Number.isFinite(v);

/**
 * Commute comparison: the faster of public transport and bike on each side.
 * If one mode is missing for the new address, compare that same mode only (like for like).
 */
export function commute(now, ref) {
  const t = isNum(now.transit), b = isNum(now.bike);
  if (t && b) {
    const newMin = Math.min(now.transit, now.bike);
    const refMin = Math.min(ref.transit, ref.bike);
    return { newMin, refMin, deltaMin: newMin - refMin, basis: 'best' };
  }
  if (b) return { newMin: now.bike, refMin: ref.bike, deltaMin: now.bike - ref.bike, basis: 'bike' };
  if (t) return { newMin: now.transit, refMin: ref.transit, deltaMin: now.transit - ref.transit, basis: 'transit' };
  return null;
}
