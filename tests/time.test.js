import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextWeekdayDeparture } from '../src/time.js';

test('Friday afternoon -> Monday', () =>
  assert.equal(nextWeekdayDeparture(new Date('2026-11-27T15:00:00Z')), '2026-11-30T08:30:00+01:00'));
test('uses Berlin date, not UTC date', () =>
  assert.equal(nextWeekdayDeparture(new Date('2026-11-25T23:30:00Z')), '2026-11-27T08:30:00+01:00'));
test('uses +02:00 after the March switch', () =>
  assert.equal(nextWeekdayDeparture(new Date('2027-03-26T12:00:00Z')), '2027-03-29T08:30:00+02:00'));
test('Saturday -> Monday', () =>
  assert.equal(nextWeekdayDeparture(new Date('2026-11-28T10:00:00Z')), '2026-11-30T08:30:00+01:00'));
