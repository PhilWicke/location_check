import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rulerScale, xOf, summarySentence, timelineGeometry } from '../src/viz.js';

const T = { green: 3, yellow: 10 };

test('scale for a 21-minute commute is 0..40 in steps of 10', () =>
  assert.deepEqual(rulerScale(21, 16, T), { min: 0, max: 40, step: 10 }));

test('scale grows to fit the new value', () =>
  assert.deepEqual(rulerScale(15, 70, T), { min: 0, max: 90, step: 10 }));

test('scale without a new value still covers today + the yellow limit', () =>
  assert.deepEqual(rulerScale(21, null, T), { min: 0, max: 40, step: 10 }));

test('cottbus scale starts near the data', () =>
  assert.deepEqual(rulerScale(131, 117, { green: 5, yellow: 15 }), { min: 60, max: 180, step: 30 }));

test('xOf maps linearly and clamps to the track', () => {
  const s = { min: 0, max: 40, step: 10 };
  assert.equal(xOf(20, s, 400), 200);
  assert.equal(xOf(-5, s, 400), 0);
  assert.equal(xOf(55, s, 400), 400);
});

test('summary names each destination', () =>
  assert.equal(summarySentence({ work: 12, hbf: 11, cottbus: -8 }),
    'Compared with today: 12 min longer to work, 11 min longer to Hbf, 8 min shorter to Cottbus.'));

test('summary says the same for 0 and skips null', () => {
  assert.equal(summarySentence({ work: 0, hbf: null, cottbus: -8 }),
    'Compared with today: the same time to work, 8 min shorter to Cottbus.');
  assert.equal(summarySentence({ work: null, hbf: null, cottbus: null }), '');
});

test('timeline maps dates and minutes', () => {
  const samples = [
    { date: '2026-12-01', minutes: 104, estimated: false },
    { date: '2026-12-15', minutes: 147, estimated: true },
    { date: '2027-01-05', minutes: 114, estimated: false },
  ];
  const ref = { '2026-12-01': 108, '2026-12-15': 160, '2027-01-05': 130 };
  const g = timelineGeometry(samples, ref, {
    width: 600, height: 160,
    window: { from: '2026-11-27', to: '2027-07-31' },
    periods: [{ from: '2026-12-13', to: '2026-12-23', kind: 'extended' }],
  });
  const [a, b, c] = g.points;
  assert.ok(a.x > 0 && a.x < b.x && b.x < c.x && c.x < 600);
  assert.ok(b.yRef < a.yRef, 'more minutes sit higher');
  assert.equal(b.estimated, true);
  assert.equal(g.bands[0].kind, 'extended');
  assert.ok(g.bands[0].x0 < b.x && b.x < g.bands[0].x1);
  assert.ok(g.yTicks.length >= 2);
  assert.deepEqual(g.months.slice(0, 2).map(m => m.label), ['Dec', 'Jan']);
});

test('timeline keeps missing values as null', () => {
  const g = timelineGeometry([{ date: '2027-01-05', minutes: null }], { '2027-01-05': 130 }, {
    width: 600, height: 160, window: { from: '2026-11-27', to: '2027-07-31' }, periods: [],
  });
  assert.equal(g.points[0].yNew, null);
  assert.equal(typeof g.points[0].yRef, 'number');
});

import { rulerSvg, timelineSvg } from '../src/viz.js';

const S = { min: 0, max: 40, step: 10 };
const attr = (svg, cls, name) => Number(svg.match(new RegExp(`class="[^"]*\\b${cls}\\b[^"]*"[^>]*\\b${name}="([\\d.]+)"`))?.[1]);

test('ruler without a new value draws no dot', () => {
  const svg = rulerSvg({ today: 21, now: null, scale: S, thresholds: T, state: 'none', width: 400, height: 44, label: 'Work' });
  assert.ok(!svg.includes('<circle'));
  assert.ok(svg.includes('class="today"'));
});

test('segment runs left when new is shorter', () => {
  const svg = rulerSvg({ today: 21, now: 16, scale: S, thresholds: T, state: 'green', width: 400, height: 44, label: 'Work' });
  assert.ok(attr(svg, 'seg', 'x2') < attr(svg, 'seg', 'x1'));
  assert.match(svg, /class="seg s-green"/);
  assert.match(svg, /class="dot s-green"/);
});

test('ruler has an accessible label and three bands', () => {
  const svg = rulerSvg({ today: 21, now: 33, scale: S, thresholds: T, state: 'red', width: 400, height: 44,
    label: 'Work: 33 min, today 21 min <x>' });
  assert.match(svg, /role="img"/);
  assert.match(svg, /aria-label="Work: 33 min, today 21 min &lt;x&gt;"/);
  assert.equal((svg.match(/class="band b\d"/g) ?? []).length, 3);
});

const W = { width: 600, height: 160, window: { from: '2026-11-27', to: '2027-07-31' }, periods: [{ from: '2027-04-19', to: '2027-07-09', kind: 'gruenau' }] };
const samples5 = [
  { date: '2027-01-05', minutes: 104 }, { date: '2027-01-19', minutes: 110 }, { date: '2027-02-09', minutes: null },
  { date: '2027-02-23', minutes: 114, estimated: true }, { date: '2027-03-16', minutes: 120 },
];
const ref5 = { '2027-01-05': 130, '2027-01-19': 130, '2027-02-09': 130, '2027-02-23': 130, '2027-03-16': 130 };

test('timeline breaks the line at missing dates and hollows estimates', () => {
  const svg = timelineSvg(timelineGeometry(samples5, ref5, W), { width: 600, height: 160, label: 'Cottbus' });
  assert.equal((svg.match(/class="new-line"/g) ?? []).length, 2);
  assert.equal((svg.match(/class="ref-line"/g) ?? []).length, 1);
  assert.equal((svg.match(/class="dot new est"/g) ?? []).length, 1);
  assert.equal((svg.match(/class="dot new"/g) ?? []).length, 3);
});

test('timeline points are focusable for tooltips and hatched bands use a pattern', () => {
  const svg = timelineSvg(timelineGeometry(samples5, ref5, W), { width: 600, height: 160, label: 'Cottbus' });
  assert.equal((svg.match(/tabindex="0"/g) ?? []).length, 5);
  assert.match(svg, /<pattern id="hatch"/);
  assert.match(svg, /class="band band-gruenau"/);
});
