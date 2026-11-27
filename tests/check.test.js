import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAddress } from '../src/check.js';
import { stubFetch, leg } from './stubfetch.js';
import { DESTINATIONS } from '../src/config.js';

const NOW = new Date('2026-11-27T15:00:00Z');
const place = [{ type: 'location', address: 'Pariser Platz 1, Berlin-Mitte', latitude: 52.5163, longitude: 13.3777 }];
const journeys = { journeys: [{ legs: [leg('2026-12-14T08:31:00+01:00', '2026-12-14T08:49:00+01:00')] }] };
const osrm = { code: 'Ok', routes: [{ duration: 600 }] };

test('checkAddress keeps partial results', async () => {
  const f = stubFetch([
    ['/locations', place],
    ['/journeys', journeys],
    ['/routed-foot/', osrm],
    ['/routed-bike/', {}, 503],
  ]);
  const r = await checkAddress('Pariser Platz 1', { fetchFn: f, now: NOW });
  assert.equal(r.place.address, 'Pariser Platz 1, Berlin-Mitte');
  assert.equal(r.times.work.bike, null);
  assert.equal(r.times.hbf.bike, null);
  assert.equal(r.times.work.transit, 18);
  assert.equal(r.times.hbf.walk, 10);
  assert.equal(r.errors.length, 2);
  assert.match(r.errors[0], /bike/i);
});

test('checkAddress requests Hbf by stop id and departs on the first 2027-timetable weekday', async () => {
  const f = stubFetch([['/locations', place], ['/journeys', journeys], ['/routed-', osrm]]);
  await checkAddress('Pariser Platz 1', { fetchFn: f, now: NOW });
  const transit = f.calls.filter(u => u.includes('/journeys'));
  assert.ok(transit.some(u => u.includes('to=900003201')));
  assert.ok(transit.some(u => u.includes(`to.latitude=${DESTINATIONS.work.lat}&`)));
  assert.ok(transit.every(u => u.includes('departure=2026-12-14T08%3A30%3A00%2B01%3A00')));
});

test('checkAddress rejects when the address is not found', async () => {
  const f = stubFetch([['/locations', []]]);
  await assert.rejects(checkAddress('asdfghjkl', { fetchFn: f, now: NOW }), { name: 'NotFoundError' });
});

import { checkPlace } from '../src/check.js';
const placeObj = { address: 'Pariser Platz 1, Berlin-Mitte', lat: 52.5163, lon: 13.3777 };

test('checkPlace lists each failed lookup as destination, mode and reason', async () => {
  const f = stubFetch([['/journeys', journeys], ['/routed-foot/', osrm], ['/routed-bike/', {}, 503]]);
  const r = await checkPlace(placeObj, { fetchFn: f, now: NOW });
  assert.deepEqual(r.failures.map(x => [x.dest, x.mode]), [['work', 'bike'], ['hbf', 'bike']]);
  assert.match(r.failures[0].message, /503/);
  assert.equal(r.errors.length, 2, 'the plain error lines stay for tools/make-reference.js');
});

test('checkPlace can run only some lookups, for a retry', async () => {
  const f = stubFetch([['/journeys', journeys], ['/routed-', osrm]]);
  const r = await checkPlace(placeObj, { fetchFn: f, now: NOW, only: [['work', 'bike'], ['hbf', 'bike']] });
  assert.equal(f.calls.length, 2);
  assert.ok(f.calls.every(u => u.includes('/routed-bike/')));
  assert.deepEqual(r.times, { work: { transit: null, bike: 10, walk: null }, hbf: { transit: null, bike: 10, walk: null } });
  assert.deepEqual(r.failures, []);
});
