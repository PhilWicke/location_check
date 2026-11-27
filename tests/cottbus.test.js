import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fastestTrip, checkCottbus, compareCottbus } from '../src/cottbus.js';
import { stubFetch, leg } from './stubfetch.js';

const walk = (d, a) => ({ ...leg(d, a), walking: true, origin: { name: 'Start' } });
const ride = (d, a, name, product, origin) => ({ ...leg(d, a), line: { name, product }, origin: { name: origin } });

test('fastestTrip picks the shortest and names the boarding station', () => {
  const slow = { legs: [walk('2027-01-12T06:30:00+01:00', '2027-01-12T06:40:00+01:00'),
    ride('2027-01-12T06:43:00+01:00', '2027-01-12T08:40:00+01:00', 'RE2', 'regional', 'S Ostkreuz Bhf (Berlin)')] };
  const fast = { legs: [walk('2027-01-12T06:50:00+01:00', '2027-01-12T06:55:00+01:00'),
    ride('2027-01-12T06:57:00+01:00', '2027-01-12T07:05:00+01:00', 'S2', 'suburban', 'S Yorckstr. (Berlin)'),
    ride('2027-01-12T07:10:00+01:00', '2027-01-12T08:49:00+01:00', 'RE20', 'regional', 'S Südkreuz Bhf (Berlin)')] };
  assert.deepEqual(fastestTrip([slow, fast]), { minutes: 119, line: 'RE20', boardAt: 'Südkreuz' });
  assert.equal(fastestTrip([]), null);
});

test('fastestTrip strips S+U prefixes from the boarding station', () => {
  const j = { legs: [ride('2027-01-12T07:00:00+01:00', '2027-01-12T08:50:00+01:00', 'RE20', 'regional', 'S+U Berlin Hauptbahnhof [Gleis 1-8]')] };
  assert.equal(fastestTrip([j]).boardAt, 'Berlin Hauptbahnhof [Gleis 1-8]');
});

const place = { address: 'Pariser Platz 1', lat: 52.5159, lon: 13.378 };
const journeysBody = { journeys: [{ legs: [ride('2027-01-12T07:00:00+01:00', '2027-01-12T08:50:00+01:00', 'RE20', 'regional', 'S+U Potsdamer Platz Bhf (Berlin)')] }] };
const samples = [
  { date: '2026-11-24', days: 14 },
  { date: '2026-12-08', days: 14 },
  { date: '2027-01-12', days: 14 },
];

test('checkCottbus skips past dates and departs 06:30 Berlin time', async () => {
  const f = stubFetch([['/journeys', journeysBody]]);
  const r = await checkCottbus(place, { fetchFn: f, now: new Date('2026-11-27T15:00:00Z'), samples });
  assert.deepEqual(r.samples.map(s => s.date), ['2026-12-08', '2027-01-12']);
  assert.ok(f.calls.every(u => u.includes('to=900470000')));
  assert.ok(f.calls.some(u => u.includes('departure=2026-12-08T06%3A30%3A00%2B01%3A00')));
  assert.equal(r.samples[0].minutes, 110);
  assert.equal(r.samples[0].boardAt, 'Potsdamer Platz');
});

test('checkCottbus keeps failed dates as null with an error', async () => {
  const f = stubFetch([['2026-12-08', {}, 503], ['/journeys', journeysBody]]);
  const r = await checkCottbus(place, { fetchFn: f, now: new Date('2026-11-27T15:00:00Z'), samples });
  assert.equal(r.samples[0].minutes, null);
  assert.equal(r.samples[1].minutes, 110);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /2026-12-08/);
});

test('compareCottbus weights by days and ignores dates missing on either side', () => {
  const now = [
    { date: '2026-12-08', days: 10, minutes: 100 },
    { date: '2027-01-12', days: 30, minutes: 120 },
    { date: '2027-02-09', days: 14, minutes: null },
    { date: '2027-03-09', days: 14, minutes: 200 },
  ];
  const ref = { '2026-12-08': 80, '2027-01-12': 100, '2027-02-09': 90 };
  // new: (100*10 + 120*30)/40 = 115 ; ref: (80*10 + 100*30)/40 = 95
  // coverage: 40 answered days out of 54 days that have a reference
  assert.deepEqual(compareCottbus(now, ref), { newAvg: 115, refAvg: 95, deltaMin: 20, n: 2, coverage: 0.74 });
  assert.equal(compareCottbus([{ date: '2027-02-09', days: 14, minutes: null }], ref), null);
});

test('extended-closure dates route to Lübben, drop arrivals on RE7/RE20, add the bus estimate', async () => {
  const toLuebben = { journeys: [
    { legs: [ride('2026-12-15T06:45:00+01:00', '2026-12-15T07:40:00+01:00', 'RE7', 'regional', 'S+U Berlin Hauptbahnhof')] },
    { legs: [ride('2026-12-15T06:50:00+01:00', '2026-12-15T07:45:00+01:00', 'RE20', 'regional', 'S Südkreuz Bhf (Berlin)')] },
    { legs: [ride('2026-12-15T07:02:00+01:00', '2026-12-15T07:30:00+01:00', 'RE7', 'regional', 'S Ostkreuz Bhf (Berlin)'),
      ride('2026-12-15T07:42:00+01:00', '2026-12-15T08:30:00+01:00', 'RE2', 'regional', 'S Königs Wusterhausen Bhf')] },
    { legs: [ride('2026-12-15T07:25:00+01:00', '2026-12-15T08:37:00+01:00', 'RE2', 'regional', 'S+U Berlin Hauptbahnhof')] },
  ] };
  const f = stubFetch([['to=900261512', toLuebben], ['/journeys', journeysBody]]);
  const r = await checkCottbus(place, {
    fetchFn: f, now: new Date('2026-11-27T15:00:00Z'),
    samples: [{ date: '2026-12-15', days: 11, override: 'luebben' }, { date: '2027-01-19', days: 17 }],
  });
  const lb = f.calls.find(u => u.includes('to=900261512'));
  assert.ok(lb && !lb.includes('via='));
  // RE7 (55) and RE20 (55) arrivals are dropped; RE7 then RE2 (88) loses to the direct RE2 (72).
  assert.deepEqual(
    { minutes: r.samples[0].minutes, line: r.samples[0].line, estimated: r.samples[0].estimated },
    { minutes: 72 + 70, line: 'RE2 + bus', estimated: true });
  assert.equal(r.samples[1].estimated, false);
  assert.equal(r.samples[1].minutes, 110);
});

test('sample days cover 27 Nov 2026 to 31 Jul 2027 exactly', async () => {
  const { COTTBUS } = await import('../src/config.js');
  assert.equal(COTTBUS.samples.reduce((a, s) => a + s.days, 0), 247);
});
