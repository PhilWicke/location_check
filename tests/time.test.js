import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextWeekdayDeparture, berlinIso, berlinHolidays } from '../src/time.js';

test('Friday afternoon -> Monday', () =>
  assert.equal(nextWeekdayDeparture(new Date('2026-11-27T15:00:00Z')), '2026-11-30T08:30:00+01:00'));
test('uses Berlin date, not UTC date', () =>
  assert.equal(nextWeekdayDeparture(new Date('2026-11-25T23:30:00Z')), '2026-11-27T08:30:00+01:00'));
test('Saturday -> Monday', () =>
  assert.equal(nextWeekdayDeparture(new Date('2026-11-28T10:00:00Z')), '2026-11-30T08:30:00+01:00'));
test('skips Christmas and the weekend', () =>
  assert.equal(nextWeekdayDeparture(new Date('2026-12-24T09:00:00Z')), '2026-12-28T08:30:00+01:00'));
test('skips Easter Monday and uses +02:00 after the March switch', () =>
  assert.equal(nextWeekdayDeparture(new Date('2027-03-26T12:00:00Z')), '2027-03-30T08:30:00+02:00'));
test('skips Ascension Day', () =>
  assert.equal(nextWeekdayDeparture(new Date('2027-05-05T12:00:00Z')), '2027-05-07T08:30:00+02:00'));
test('notBefore moves the date into the new timetable', () =>
  assert.equal(nextWeekdayDeparture(new Date('2026-11-27T15:00:00Z'), '08:30', '2026-12-14'), '2026-12-14T08:30:00+01:00'));
test('notBefore in the past changes nothing', () =>
  assert.equal(nextWeekdayDeparture(new Date('2027-01-20T15:00:00Z'), '08:30', '2026-12-14'), '2027-01-21T08:30:00+01:00'));
test('berlinIso picks the offset of the given date', () => {
  assert.equal(berlinIso('2027-03-27', '06:30'), '2027-03-27T06:30:00+01:00');
  assert.equal(berlinIso('2027-03-28', '06:30'), '2027-03-28T06:30:00+02:00');
  assert.equal(berlinIso('2027-10-31', '06:30'), '2027-10-31T06:30:00+01:00');
});
test('Berlin holidays 2027 include the movable feasts and Women\'s Day', () => {
  const h = berlinHolidays(2027);
  for (const d of ['2027-03-08', '2027-03-26', '2027-03-29', '2027-05-06', '2027-05-17']) assert.ok(h.has(d), d);
});
