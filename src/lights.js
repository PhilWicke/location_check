/** Traffic-light colour for a time difference in minutes (positive = longer than today). */
export function lightFor(deltaMin, t) {
  if (deltaMin <= t.green) return 'green';
  if (deltaMin <= t.yellow) return 'yellow';
  return 'red';
}

const isNum = v => typeof v === 'number' && Number.isFinite(v);

/** The faster of public transport and bike at one address (public transport on a tie), or null. */
export function quickest(times) {
  const t = isNum(times.transit), b = isNum(times.bike);
  if (t && (!b || times.transit <= times.bike)) return { minutes: times.transit, mode: 'transit' };
  if (b) return { minutes: times.bike, mode: 'bike' };
  return null;
}

/**
 * Commute comparison: the faster of public transport and bike on each side.
 * The two sides can use different modes; newMode and refMode say which one each side used.
 * If one mode is missing for the new address, compare that same mode only (like for like).
 */
export function commute(now, ref) {
  const t = isNum(now.transit), b = isNum(now.bike);
  if (t && b) {
    const n = quickest(now), r = quickest(ref);
    return { newMin: n.minutes, refMin: r.minutes, deltaMin: n.minutes - r.minutes, basis: 'best', newMode: n.mode, refMode: r.mode };
  }
  const only = b ? 'bike' : t ? 'transit' : null;
  if (!only) return null;
  return { newMin: now[only], refMin: ref[only], deltaMin: now[only] - ref[only], basis: only, newMode: only, refMode: only };
}
