import { test } from 'node:test';
import assert from 'node:assert/strict';
import { axisMax, axisTicks, barParts, cottbusSpans, timelineGeometry, timelineSvg } from '../src/viz.js';
import { COTTBUS } from '../src/config.js';

// ---- Work / Hbf bars --------------------------------------------------------------------------

test('the shared axis is a round number of minutes above every value', () => {
  assert.equal(axisMax([21, 15, 31, 13, 16, 38]), 45); // current home only
  assert.equal(axisMax([21, 15, 31, 13, 16, 38, 33, 36, 102, 24, 36, 104]), 120); // Karl-Marx-Str. 100
  assert.equal(axisMax([21, 15, 31, 13, 16, 38, 22, 16, 45, 8, 11, 20]), 45); // Pariser Platz 1
});

test('values tagged "quickest" stay in the left part of the axis, so their tag fits', () => {
  assert.equal(axisMax([40, 50, 60], [40]), 90);
  assert.equal(axisMax([33, 102], [33, 15]), 120);
});

test('axis ticks every 15 min up to 60, every 30 above', () => {
  assert.deepEqual(axisTicks(45), [0, 15, 30, 45]);
  assert.deepEqual(axisTicks(120), [0, 30, 60, 90, 120]);
});

test('a longer new bar is solid up to the home time and hatched beyond', () => {
  assert.deepEqual(barParts(33, 21, 120), { width: 27.5, solid: 63.64, longer: true });
  assert.deepEqual(barParts(8, 13, 45), { width: 17.78, solid: 100, longer: false });
  assert.deepEqual(barParts(21, null, 45), { width: 46.67, solid: 100, longer: false });
});

// ---- Cottbus step chart ------------------------------------------------------------------------

const spans = cottbusSpans(COTTBUS.samples, COTTBUS.window.from);

test('each sample covers the run of days it stands for, back to back over the window', () => {
  assert.deepEqual(spans.slice(0, 2).map(s => [s.date, s.a, s.b, s.from, s.to]),
    [['2026-12-01', 0, 16, '2026-11-27', '2026-12-12'], ['2026-12-15', 16, 27, '2026-12-13', '2026-12-23']]);
  spans.forEach((s, i) => { if (i) assert.equal(s.a, spans[i - 1].b); });
  assert.equal(spans[spans.length - 1].to, COTTBUS.window.to);
});

const LABELS = { extended: 'Bus', tunnel: 'Single track', gruenau: 'Grünauer Kreuz' };
const ref = { '2026-12-01': 108, '2026-12-15': 160, '2027-01-05': 130, '2027-01-12': 154 };
const rows = spans.slice(0, 4).map((s, i) => ({
  ...s, ref: ref[s.date], minutes: [96, 144, null, 138][i], estimated: s.date === '2026-12-15' || s.date === '2027-01-12',
}));
const geo = width => timelineGeometry(rows, { width, window: COTTBUS.window, periods: COTTBUS.periods, labels: LABELS });

test('closure bands line up with the samples that stand for them', () => {
  const g = geo(600);
  const bus = g.bands.find(b => b.kind === 'extended');
  assert.equal(bus.x0, g.hits[1].x0);
  assert.equal(bus.x1, g.hits[1].x1);
  assert.equal(bus.est, true);
  assert.equal(g.bands.find(b => b.kind === 'tunnel').est, false);
});

test('a missing value breaks the new-address line; estimates are marked on the dots', () => {
  const g = geo(600);
  assert.equal((g.newPath.match(/M/g) ?? []).length, 2);
  assert.equal((g.refPath.match(/M/g) ?? []).length, 1);
  assert.deepEqual(g.dots.filter(d => d.series === 'new').map(d => d.est), [false, true, true]);
  assert.deepEqual(g.dots.filter(d => d.series === 'ref').map(d => d.est), [false, true, false, true]);
});

test('more minutes sit higher; gridlines every 30 min', () => {
  const g = geo(600);
  const [a, b] = g.dots.filter(d => d.series === 'ref');
  assert.ok(b.y < a.y);
  assert.ok(g.yTicks.length >= 2 && g.yTicks.every(t => t.v % 30 === 0));
});

test('period labels never overlap and stay inside the chart, from 280 to 1000 px', () => {
  const full = cottbusSpans(COTTBUS.samples, COTTBUS.window.from).map(s => ({ ...s, ref: 130, minutes: 120, estimated: false }));
  for (const width of [280, 320, 358, 600, 1000]) {
    const g = timelineGeometry(full, { width, window: COTTBUS.window, periods: COTTBUS.periods, labels: LABELS });
    assert.equal(g.labels.length, 4, `all four labels shown at ${width}px`);
    for (const L of g.labels) assert.ok(L.x >= 0 && L.x + L.w <= width, `label inside at ${width}px`);
    for (const A of g.labels) for (const B of g.labels) {
      if (A !== B && A.lane === B.lane) assert.ok(A.x + A.w <= B.x || B.x + B.w <= A.x, `${A.text} and ${B.text} overlap at ${width}px`);
    }
  }
});

test('tap areas are back to back and cover every sample', () => {
  const g = geo(320);
  assert.equal(g.hits.length, rows.length);
  g.hits.forEach((h, i) => { assert.ok(h.x1 > h.x0); if (i) assert.equal(h.x0, g.hits[i - 1].x1); });
});

test('the chart draws with CSS classes only, hollow dots for estimates, a highlight for the chosen date', () => {
  const svg = timelineSvg(geo(600), { selected: 1 });
  assert.ok(!/#[0-9a-f]{3,6}\b/i.test(svg), 'no hard-coded colours');
  assert.equal((svg.match(/class="dot dot-new est"/g) ?? []).length, 2);
  assert.match(svg, /<pattern id="tl-hatch"/);
  assert.match(svg, /class="hl"/);
  assert.equal((svg.match(/class="hit"/g) ?? []).length, 4);
  assert.match(svg, /aria-hidden="true"/);
});

test('the chosen date is a shaded column behind the lines, not an outline on top of them', () => {
  const svg = timelineSvg(geo(600), { selected: 1 });
  const hl = svg.indexOf('class="hl"');
  assert.ok(hl > 0 && hl < svg.indexOf('class="ref-line"') && hl < svg.indexOf('class="new-line"'));
});
