import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mins, diffText, vsHome, reasonText, limitParts, commuteFact, cottbusFact, homeFact,
  fmtDate, fmtRange, listJoin,
} from '../src/words.js';

const sp = s => s.replace(/ /g, ' ');
const WORK = { green: 3, yellow: 10 }, HBF = { green: 5, yellow: 15 };

test('minutes always carry the unit, joined by a non-breaking space', () => {
  assert.equal(mins(33), '33 min');
  assert.match(diffText(12), /^12 min longer$/);
});

test('a difference is always a sentence, never a bare +N', () => {
  assert.equal(sp(diffText(12)), '12 min longer');
  assert.equal(sp(diffText(-8)), '8 min shorter');
  assert.equal(diffText(0), 'the same time');
  assert.equal(sp(vsHome(18)), '18 min longer than from the current home');
  assert.equal(sp(vsHome(-8)), '8 min shorter than from the current home');
  assert.equal(vsHome(0), 'The same time as from the current home');
});

test('the reason line names the colour and the limit that decided it', () => {
  assert.equal(sp(reasonText(18, WORK)), 'Red: 18 min longer is over the 10 min limit for yellow.');
  assert.equal(sp(reasonText(11, HBF)), 'Yellow: 11 min longer is over the 5 min limit for green and within the 15 min limit for yellow.');
  assert.equal(sp(reasonText(2, WORK)), 'Green: 2 min longer is within the 3 min limit for green.');
  assert.equal(sp(reasonText(-8, HBF)), 'Green: 8 min shorter than from the current home.');
  assert.equal(reasonText(0, HBF), 'Green: the same time as from the current home.');
});

test('the limits sentence comes in three parts, one per light', () =>
  assert.deepEqual(limitParts(WORK).map(p => [p.light, sp(p.text)]), [
    ['green', 'up to 3 min longer is green'],
    ['yellow', 'up to 10 min longer is yellow'],
    ['red', 'more is red'],
  ]));

test('the summary names both totals and both modes (Karl-Marx-Str. 100)', () => {
  assert.equal(sp(commuteFact({ newMin: 33, refMin: 15, deltaMin: 18, basis: 'best', newMode: 'transit', refMode: 'bike' })),
    '18 min longer than from the current home. Quickest way: 33 min by public transport from the new address, instead of 15 min by bike from the current home.');
  assert.equal(sp(commuteFact({ newMin: 24, refMin: 13, deltaMin: 11, basis: 'best', newMode: 'transit', refMode: 'transit' })),
    '11 min longer than from the current home. Quickest way: 24 min by public transport from the new address, instead of 13 min by public transport from the current home.');
});

test('the summary says when only one mode could be compared', () =>
  assert.equal(sp(commuteFact({ newMin: 33, refMin: 21, deltaMin: 12, basis: 'transit', newMode: 'transit', refMode: 'transit' })),
    '12 min longer than from the current home. Public transport only, because the bike time is missing: 33 min from the new address, instead of 21 min from the current home.'));

test('the Cottbus summary gives both averages', () =>
  assert.equal(sp(cottbusFact({ newAvg: 123, refAvg: 131, deltaMin: -8 })),
    '8 min shorter than from the current home, on average. Average trip: 123 min from the new address, instead of 131 min from the current home.'));

test('before a check, the summary gives the current home time', () => {
  assert.equal(sp(homeFact({ minutes: 15, mode: 'bike' })), 'Current home: 15 min by bike, the quicker of public transport and bike.');
  assert.equal(sp(homeFact({ minutes: 131 }, 'cottbus')), 'Current home: 131 min on average, door to door by public transport.');
});

test('dates and date ranges', () => {
  assert.equal(fmtDate('2026-12-15'), 'Tue 15 Dec 2026');
  assert.equal(fmtRange('2026-11-27', '2026-12-12'), '27 Nov to 12 Dec 2026');
  assert.equal(fmtRange('2026-12-13', '2026-12-23'), '13 to 23 Dec 2026');
  assert.equal(fmtRange('2026-12-24', '2027-01-07'), '24 Dec 2026 to 7 Jan 2027');
  assert.equal(fmtRange('2027-07-27', '2027-07-27'), '27 Jul 2027');
});

test('lists read as a sentence', () => {
  assert.equal(listJoin(['bike']), 'bike');
  assert.equal(listJoin(['bike', 'walking']), 'bike and walking');
  assert.equal(listJoin(['a', 'b', 'c']), 'a, b and c');
});
