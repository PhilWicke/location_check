import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lightFor, commute, quickest } from '../src/lights.js';

test('lightFor boundaries', () => {
  const t = { green: 3, yellow: 10 };
  assert.equal(lightFor(-5, t), 'green');
  assert.equal(lightFor(3, t), 'green');
  assert.equal(lightFor(4, t), 'yellow');
  assert.equal(lightFor(10, t), 'yellow');
  assert.equal(lightFor(11, t), 'red');
});

test('commute uses the faster mode on each side and names it', () =>
  assert.deepEqual(commute({ transit: 20, bike: 15 }, { transit: 12, bike: 18 }),
    { newMin: 15, refMin: 12, deltaMin: 3, basis: 'best', newMode: 'bike', refMode: 'transit' }));

test('commute compares across modes like the page says (Karl-Marx-Str. 100 to Work)', () =>
  assert.deepEqual(commute({ transit: 33, bike: 36, walk: 102 }, { transit: 21, bike: 15, walk: 31 }),
    { newMin: 33, refMin: 15, deltaMin: 18, basis: 'best', newMode: 'transit', refMode: 'bike' }));

test('commute names public transport on a tie', () =>
  assert.equal(commute({ transit: 20, bike: 20 }, { transit: 12, bike: 12 }).newMode, 'transit'));

test('commute falls back to the available mode', () => {
  assert.deepEqual(commute({ transit: null, bike: 15 }, { transit: 12, bike: 18 }),
    { newMin: 15, refMin: 18, deltaMin: -3, basis: 'bike', newMode: 'bike', refMode: 'bike' });
  assert.deepEqual(commute({ transit: 20, bike: null }, { transit: 12, bike: 18 }),
    { newMin: 20, refMin: 12, deltaMin: 8, basis: 'transit', newMode: 'transit', refMode: 'transit' });
  assert.equal(commute({ transit: null, bike: null }, { transit: 12, bike: 18 }), null);
});

test('quickest is the faster of public transport and bike at one address', () => {
  assert.deepEqual(quickest({ transit: 21, bike: 15, walk: 31 }), { minutes: 15, mode: 'bike' });
  assert.deepEqual(quickest({ transit: 13, bike: 16, walk: 38 }), { minutes: 13, mode: 'transit' });
  assert.deepEqual(quickest({ transit: null, bike: 16 }), { minutes: 16, mode: 'bike' });
  assert.equal(quickest({ transit: null, bike: null, walk: 5 }), null);
});
