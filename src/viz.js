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
export const TIMELINE_PAD = { l: 34, r: 44, t: 12, b: 22 };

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

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r1 = v => Math.round(v * 10) / 10;

/**
 * Bullet-graph ruler: three grey bands (fine / a bit further / much further), a tick for today,
 * and, when there is a new value, a segment and dot in the verdict colour.
 */
export function rulerSvg({ today, now, scale, thresholds, state, width, height, label }) {
  const pad = 6;
  const track = width - 2 * pad;
  const X = v => r1(pad + xOf(v, scale, track));
  const cy = Math.round(height * 0.36);
  const bandH = Math.max(8, Math.round(height * 0.26));
  const r = r1(Math.max(4.5, height / 7));
  const edges = [scale.min, today + thresholds.green, today + thresholds.yellow, scale.max].map(X);

  const bands = [0, 1, 2].map(i =>
    `<rect class="band b${i}" x="${edges[i]}" y="${cy - bandH / 2}" width="${r1(Math.max(0, edges[i + 1] - edges[i]))}" height="${bandH}"/>`).join('');

  // Labels under the track, dropped when they would collide.
  const baseY = height - 3;
  const shown = [];
  const label_ = (x, text, anchor = 'middle', minGap = 30) => {
    if (x < pad || x > width - pad + 0.5) return '';
    if (shown.some(s => Math.abs(s - x) < minGap)) return '';
    shown.push(x);
    return `<text class="lbl" x="${x}" y="${baseY}" text-anchor="${anchor}">${esc(text)}</text>`;
  };
  const labels = [
    label_(X(today), 'today'),
    label_(edges[1], `+${thresholds.green}`),
    label_(edges[2], `+${thresholds.yellow}`),
    scale.min > 0 ? label_(pad, `${scale.min}`, 'start', 36) : '',
    label_(width - pad, `${scale.max} min`, 'end', 44),
  ].join('');

  const tick = `<line class="today" x1="${X(today)}" x2="${X(today)}" y1="${cy - bandH / 2 - 5}" y2="${cy + bandH / 2 + 5}"/>`;

  let mark = '';
  if (typeof now === 'number') {
    const x1 = X(today), x2 = X(now), len = r1(Math.abs(x2 - x1));
    mark = `<line class="seg s-${state}" x1="${x1}" y1="${cy}" x2="${x2}" y2="${cy}" style="--len:${len}px"/>`
      + `<circle class="dot s-${state}" cx="${x2}" cy="${cy}" r="${r}" style="--from:${r1(x1 - x2)}px"/>`;
  }

  return `<svg class="ruler" role="img" aria-label="${esc(label)}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
    + `${bands}${tick}${mark}${labels}</svg>`;
}

/** Cottbus timeline: closure bands, today line (grey), new line (ink), focusable points for tooltips. */
export function timelineSvg(g, { width, height, label, pointLabels = [] }) {
  const P = TIMELINE_PAD;
  const plotH = height - P.t - P.b;
  const out = [];
  out.push(`<svg class="timeline" role="img" aria-label="${esc(label)}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`);
  out.push('<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
    + '<line class="hatch-line" x1="0" y1="0" x2="0" y2="6"/></pattern></defs>');

  for (const b of g.bands) {
    out.push(`<rect class="band band-${b.kind}" x="${r1(b.x0)}" y="${P.t}" width="${r1(Math.max(1, b.x1 - b.x0))}" height="${plotH}"/>`);
  }
  for (const t of g.yTicks) {
    out.push(`<line class="grid" x1="${P.l}" x2="${width - P.r}" y1="${r1(t.y)}" y2="${r1(t.y)}"/>`);
    out.push(`<text class="lbl" x="${P.l - 6}" y="${r1(t.y + 4)}" text-anchor="end">${t.v}</text>`);
  }
  const every = g.months.length > 1 && g.months[1].x - g.months[0].x < 30 ? 2 : 1;
  g.months.forEach((m, i) => {
    if (i % every) return;
    out.push(`<line class="mtick" x1="${r1(m.x)}" x2="${r1(m.x)}" y1="${P.t + plotH}" y2="${P.t + plotH + 4}"/>`);
    out.push(`<text class="lbl" x="${r1(m.x + 3)}" y="${height - 5}">${m.label}</text>`);
  });

  const line = (pts, cls) => pts.length > 1
    ? `<polyline class="${cls}" points="${pts.map(p => `${r1(p[0])},${r1(p[1])}`).join(' ')}"/>` : '';
  const ref = g.points.filter(p => p.yRef !== null).map(p => [p.x, p.yRef]);
  out.push(line(ref, 'ref-line'));
  const runs = [[]];
  for (const p of g.points) {
    if (p.yNew === null) runs.push([]);
    else runs[runs.length - 1].push([p.x, p.yNew]);
  }
  for (const run of runs) out.push(line(run, 'new-line'));

  for (const p of g.points) {
    if (p.yRef !== null) out.push(`<circle class="dot ref" cx="${r1(p.x)}" cy="${r1(p.yRef)}" r="2.5"/>`);
    if (p.yNew !== null) out.push(`<circle class="dot new${p.estimated ? ' est' : ''}" cx="${r1(p.x)}" cy="${r1(p.yNew)}" r="3.5"/>`);
  }

  // Direct end labels, nudged apart when they would overlap.
  const lastRef = [...g.points].reverse().find(p => p.yRef !== null);
  const lastNew = [...g.points].reverse().find(p => p.yNew !== null);
  if (lastRef && lastNew) {
    let yr = lastRef.yRef + 4, yn = lastNew.yNew + 4;
    if (Math.abs(yr - yn) < 12) { if (yr <= yn) { yr -= 6; yn += 6; } else { yr += 6; yn -= 6; } }
    out.push(`<text class="end ref" x="${r1(lastRef.x + 7)}" y="${r1(yr)}">today</text>`);
    out.push(`<text class="end new" x="${r1(lastNew.x + 7)}" y="${r1(yn)}">new</text>`);
  }

  // Each point owns the area halfway to its neighbours, so close dates never steal each other's taps.
  g.points.forEach((p, i) => {
    const prev = g.points[i - 1], next = g.points[i + 1];
    const x0 = r1(prev ? (prev.x + p.x) / 2 : p.x - 12);
    const x1 = r1(next ? (p.x + next.x) / 2 : p.x + 12);
    out.push(`<g class="pt" tabindex="0" data-i="${i}"${pointLabels[i] ? ` aria-label="${esc(pointLabels[i])}"` : ''}>`
      + `<rect class="hit" x="${x0}" y="${P.t}" width="${r1(x1 - x0)}" height="${plotH}"/></g>`);
  });
  out.push('</svg>');
  return out.join('');
}
