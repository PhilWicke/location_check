// Pure geometry and SVG for the mode bars and the Cottbus step chart. No DOM access.
// Colours come from CSS classes (see style.css), so a theme switch needs no redraw.

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const r2 = v => Math.round(v * 100) / 100;
const r1 = v => Math.round(v * 10) / 10;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---- Work / Hbf bars --------------------------------------------------------------------------

const niceMax = v => { const step = v > 60 ? 30 : 15; return Math.max(step, Math.ceil(v / step) * step); };

/**
 * End of the shared minute axis: a round number above every value.
 * `pinned` values (the two the light compares, which carry a "quickest" tag) are kept in the
 * left `share` of the axis so the tag still fits beside the bar on a phone.
 */
export function axisMax(values, pinned = [], share = 0.62) {
  const all = [...values.filter(isNum), ...pinned.filter(isNum).map(v => v / share)];
  return niceMax(all.length ? Math.max(...all) : 45);
}

/** Tick values from 0: every 15 min up to 60, every 30 min above. */
export function axisTicks(max) {
  const step = max > 60 ? 30 : 15, out = [];
  for (let v = 0; v <= max; v += step) out.push(v);
  return out;
}

/**
 * One bar in percent of the axis. For the new address, `solid` is the share of the bar up to the
 * current home's time; the rest (when longer) is drawn hatched.
 */
export function barParts(value, ref, max) {
  const longer = isNum(ref) && value > ref;
  return { width: r2((value / max) * 100), solid: longer ? r2((ref / value) * 100) : 100, longer };
}

// ---- Cottbus step chart ------------------------------------------------------------------------

const DAY = 86400000;
const ms = date => Date.parse(`${date}T00:00:00Z`);
const dayIdx = (date, from) => Math.round((ms(date) - ms(from)) / DAY);
const addDays = (date, n) => new Date(ms(date) + n * DAY).toISOString().slice(0, 10);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The run of days each sample stands for, back to back from the start of the window.
 * a/b are day offsets (b exclusive); from/to are the first and last calendar day.
 */
export function cottbusSpans(samples, windowFrom) {
  let cum = 0;
  return samples.map(s => {
    const a = cum;
    cum += s.days;
    return { date: s.date, days: s.days, a, b: cum, from: addDays(windowFrom, a), to: addDays(windowFrom, cum - 1) };
  });
}

/**
 * Coordinates for the step chart. rows: spans plus { ref, minutes, estimated }.
 * Each sample is a horizontal step as wide as the days it stands for.
 */
export function timelineGeometry(rows, { width, window, periods = [], labels = {} }) {
  const W = Math.max(260, Math.round(width));
  const narrow = W < 520;
  const H = narrow ? 210 : 250;
  const m = { l: 34, r: 8, b: 26 };
  const total = dayIdx(window.to, window.from) + 1;
  const pw = W - m.l - m.r;
  const x = d => r1(m.l + (d / total) * pw);

  const bands = periods.map(p => ({
    kind: p.kind, est: p.kind === 'extended',
    x0: x(dayIdx(p.from, window.from)), x1: x(dayIdx(p.to, window.from) + 1),
  }));

  // Period names above the plot, in as few lanes as fit (narrow screens need two).
  const lanes = [];
  const placed = bands.map(b => {
    const text = labels[b.kind] ?? b.kind;
    const w = r1(text.length * 6.4 + 2);
    const cx = (b.x0 + b.x1) / 2;
    const left = r1(Math.max(m.l, Math.min(cx - w / 2, W - m.r - w)));
    let lane = lanes.findIndex(right => left >= right + 6);
    if (lane < 0) { lanes.push(-Infinity); lane = lanes.length - 1; }
    lanes[lane] = left + w;
    return { text, x: left, w, lane, cx: r1(cx) };
  });
  m.t = 16 + Math.max(1, lanes.length) * 15;
  const ph = H - m.t - m.b;
  const labelsOut = placed.map(L => ({ ...L, y: m.t - 8 - L.lane * 15, leader: L.lane > 0 ? { x: L.cx, y1: m.t - 8 - L.lane * 15 + 4, y2: m.t } : null }));

  const vals = rows.flatMap(r => [r.ref, r.minutes]).filter(isNum);
  const lo = vals.length ? Math.floor((Math.min(...vals) - 8) / 15) * 15 : 60;
  const hi = vals.length ? Math.ceil((Math.max(...vals) + 6) / 15) * 15 : 180;
  const y = v => r1(m.t + ((hi - v) / (hi - lo)) * ph);

  const yTicks = [];
  for (let v = Math.ceil(lo / 30) * 30; v <= hi; v += 30) yTicks.push({ v, y: y(v) });

  const months = [];
  const d = new Date(ms(window.from));
  d.setUTCDate(1);
  if (d.getTime() < ms(window.from)) d.setUTCMonth(d.getUTCMonth() + 1);
  for (; d.getTime() <= ms(window.to); d.setUTCMonth(d.getUTCMonth() + 1)) {
    const mo = d.getUTCMonth();
    const first = d.toISOString().slice(0, 10);
    const withYear = !narrow && (mo === 0 || months.length === 0);
    months.push({ x: x(dayIdx(first, window.from)), label: MONTHS[mo] + (withYear ? ` ${d.getUTCFullYear()}` : '') });
  }

  const path = key => {
    let s = '';
    rows.forEach((r, i) => {
      if (!isNum(r[key])) return;
      const prev = rows[i - 1];
      const joined = prev && isNum(prev[key]) && prev.b === r.a;
      s += `${joined ? `V${y(r[key])}` : `M${x(r.a)},${y(r[key])}`}H${x(r.b)}`;
    });
    return s;
  };

  const dots = [];
  for (const series of ['ref', 'new']) {
    const key = series === 'ref' ? 'ref' : 'minutes';
    for (const r of rows) {
      if (isNum(r[key])) dots.push({ series, x: x(dayIdx(r.date, window.from) + 0.5), y: y(r[key]), est: Boolean(r.estimated) });
    }
  }

  return {
    width: W, height: H, narrow, m, plot: { x0: m.l, x1: W - m.r, y0: m.t, y1: H - m.b },
    bands, labels: labelsOut, yTicks, unitY: r1((yTicks.length ? yTicks[yTicks.length - 1].y : m.t) - 14),
    months, refPath: path('ref'), newPath: path('minutes'), dots,
    hits: rows.map((r, i) => ({ i, x0: x(r.a), x1: x(r.b) })),
  };
}

/** SVG markup for the step chart. `selected` shades one sample's span, behind the lines. */
export function timelineSvg(g, { selected = -1 } = {}) {
  const { width: W, height: H, plot: P } = g;
  const o = [];
  o.push(`<svg class="tl-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">`);
  o.push('<defs><pattern id="tl-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
    + '<line class="hatch" x1="0" y1="0" x2="0" y2="6"/></pattern></defs>');
  for (const b of g.bands) {
    const w = r1(Math.max(1, b.x1 - b.x0));
    o.push(`<rect class="band" x="${b.x0}" y="${P.y0}" width="${w}" height="${r1(P.y1 - P.y0)}"/>`);
    if (b.est) o.push(`<rect class="band-hatch" x="${b.x0}" y="${P.y0}" width="${w}" height="${r1(P.y1 - P.y0)}" fill="url(#tl-hatch)"/>`);
  }
  const h = g.hits[selected];
  if (h) o.push(`<rect class="hl" x="${h.x0}" y="${P.y0}" width="${r1(Math.max(2, h.x1 - h.x0))}" height="${r1(P.y1 - P.y0)}" />`);
  for (const L of g.labels) {
    o.push(`<text class="blab" x="${L.x}" y="${L.y}">${esc(L.text)}</text>`);
    if (L.leader) o.push(`<line class="leader" x1="${L.leader.x}" x2="${L.leader.x}" y1="${L.leader.y1}" y2="${L.leader.y2}"/>`);
  }
  for (const t of g.yTicks) {
    o.push(`<line class="grid" x1="${P.x0}" x2="${P.x1}" y1="${t.y}" y2="${t.y}"/>`);
    o.push(`<text class="tick" x="${P.x0 - 6}" y="${r1(t.y + 4)}" text-anchor="end">${t.v}</text>`);
  }
  o.push(`<text class="tick" x="${P.x0 - 6}" y="${g.unitY}" text-anchor="end">min</text>`);
  o.push(`<line class="axis" x1="${P.x0}" x2="${P.x1}" y1="${P.y1}" y2="${P.y1}"/>`);
  for (const mo of g.months) {
    o.push(`<line class="mtick" x1="${mo.x}" x2="${mo.x}" y1="${P.y1}" y2="${P.y1 + 5}"/>`);
    o.push(`<text class="tick" x="${r1(mo.x + 3)}" y="${P.y1 + 17}">${esc(mo.label)}</text>`);
  }
  if (g.refPath) o.push(`<path class="ref-line" d="${g.refPath}"/>`);
  if (g.newPath) o.push(`<path class="new-line" d="${g.newPath}"/>`);
  for (const d of g.dots) {
    o.push(`<circle class="dot dot-${d.series}${d.est ? ' est' : ''}" cx="${d.x}" cy="${d.y}" r="${d.series === 'new' ? 4 : 3.5}"/>`);
  }
  for (const t of g.hits) o.push(`<rect class="hit" data-i="${t.i}" x="${t.x0}" y="0" width="${r1(t.x1 - t.x0)}" height="${H}"/>`);
  o.push('</svg>');
  return o.join('');
}
