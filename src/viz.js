// Pure geometry and SVG for the ruler rows and the Cottbus timeline. No DOM access.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Scale for one ruler: covers today, the yellow limit and the new value, with headroom. */
export function rulerScale(today, now, t) {
  const hasNow = typeof now === 'number';
  const low = hasNow ? Math.min(today, now) : today;
  const min = today < 60 ? 0 : Math.floor((0.75 * low) / 30) * 30;
  const raw = 1.15 * Math.max(today + t.yellow, hasNow ? now : 0);
  const step = raw <= 90 ? 10 : 30;
  return { min, max: Math.ceil(raw / step) * step, step };
}

/** Position of a value on a track of the given width, clamped to the track. */
export function xOf(v, scale, width) {
  return clamp(((v - scale.min) / (scale.max - scale.min)) * width, 0, width);
}

const NAMES = [['work', 'work'], ['hbf', 'Hbf'], ['cottbus', 'Cottbus']];

/** "Compared with today: 12 min longer to work, …" */
export function summarySentence(deltas) {
  const parts = NAMES.flatMap(([id, name]) => {
    const d = deltas[id];
    if (typeof d !== 'number') return [];
    if (d === 0) return [`the same time to ${name}`];
    return [`${Math.abs(d)} min ${d > 0 ? 'longer' : 'shorter'} to ${name}`];
  });
  return parts.length ? `Compared with today: ${parts.join(', ')}.` : '';
}

const DAY = 86400000;
const t = date => Date.parse(`${date}T00:00:00Z`);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const TIMELINE_PAD = { l: 34, r: 10, t: 12, b: 22 };

/** Points, closure bands, y ticks and month labels for the Cottbus timeline. */
export function timelineGeometry(samples, refByDate, { width, height, window, periods }) {
  const P = TIMELINE_PAD;
  const t0 = t(window.from), t1 = t(window.to) + DAY;
  const xAt = ms => P.l + ((ms - t0) / (t1 - t0)) * (width - P.l - P.r);

  const values = samples.flatMap(s => [s.minutes, refByDate?.[s.date]]).filter(v => typeof v === 'number');
  const lo = values.length ? Math.floor((Math.min(...values) - 10) / 10) * 10 : 0;
  const hi = values.length ? Math.ceil((Math.max(...values) + 10) / 10) * 10 : 60;
  const yAt = v => P.t + ((hi - v) / (hi - lo)) * (height - P.t - P.b);
  const yOrNull = v => (typeof v === 'number' ? yAt(v) : null);

  const points = samples.map(s => ({
    date: s.date,
    x: xAt(t(s.date) + DAY / 2),
    yNew: yOrNull(s.minutes),
    yRef: yOrNull(refByDate?.[s.date]),
    estimated: Boolean(s.estimated),
  }));

  const bands = (periods ?? []).map(p => ({ kind: p.kind, x0: xAt(t(p.from)), x1: xAt(t(p.to) + DAY) }));

  const step = [10, 20, 30, 60].find(s => (hi - lo) / s <= 4) ?? 60;
  const yTicks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) yTicks.push({ v, y: yAt(v) });

  const months = [];
  const d = new Date(t0);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  while (d.getTime() < t1) {
    months.push({ label: MONTHS[d.getUTCMonth()], x: xAt(d.getTime()) });
    d.setUTCMonth(d.getUTCMonth() + 1);
  }

  return { points, bands, yTicks, months, domain: { lo, hi } };
}
