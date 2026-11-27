import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lightFor, commute } from '../src/lights.js';

test('lightFor boundaries', () => {
  const t = { green: 3, yellow: 10 };
  assert.equal(lightFor(-5, t), 'green');
  assert.equal(lightFor(3, t), 'green');
  assert.equal(lightFor(4, t), 'yellow');
  assert.equal(lightFor(10, t), 'yellow');
  assert.equal(lightFor(11, t), 'red');
});
test('commute uses the faster mode on each side', () =>
  assert.deepEqual(commute({ transit: 20, bike: 15 }, { transit: 12, bike: 18 }),
    { newMin: 15, refMin: 12, deltaMin: 3, basis: 'best' }));
test('commute falls back to the available mode', () => {
  assert.deepEqual(commute({ transit: null, bike: 15 }, { transit: 12, bike: 18 }),
    { newMin: 15, refMin: 18, deltaMin: -3, basis: 'bike' });
  assert.deepEqual(commute({ transit: 20, bike: null }, { transit: 12, bike: 18 }),
    { newMin: 20, refMin: 12, deltaMin: 8, basis: 'transit' });
  assert.equal(commute({ transit: null, bike: null }, { transit: 12, bike: 18 }), null);
});
