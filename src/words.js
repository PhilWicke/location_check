// Words for times. Pure functions, no DOM.
// A difference is always "N min longer", "N min shorter" or "same", never a bare +N.

const NBSP = ' ';

/** "33 min", with a non-breaking space. */
export const mins = n => `${n}${NBSP}min`;

export const MODE = { transit: 'Train', bike: 'Bike', walk: 'Walk' };

/** "12 min longer", "8 min shorter", "same". */
export function deltaWords(d) {
  if (d > 0) return `${mins(d)} longer`;
  if (d < 0) return `${mins(-d)} shorter`;
  return 'same';
}

/** "33 min (now 21)": the new address, then the current home. */
export const totals = (n, ref) => `${mins(n)} (now${NBSP}${ref})`;
