import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mins, deltaWords, totals, MODE } from '../src/words.js';

const sp = s => s.replace(/ /g, ' ');

test('minutes always carry the unit, joined by a non-breaking space', () => {
  assert.equal(mins(33), '33 min');
});

test('a difference is a word, never a bare sign', () => {
  assert.equal(sp(deltaWords(12)), '12 min longer');
  assert.equal(sp(deltaWords(-8)), '8 min shorter');
  assert.equal(deltaWords(0), 'same');
});

test('totals give the new address first, then the current home', () => {
  assert.equal(sp(totals(33, 21)), '33 min (now 21)');
});

test('the three ways of travel have short names', () => {
  assert.deepEqual(MODE, { transit: 'Train', bike: 'Bike', walk: 'Walk' });
});
