import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geocode, journeyMinutes, osrmMinutes, NotFoundError } from '../src/api.js';
import { DESTINATIONS } from '../src/config.js';
import { stubFetch, leg } from './stubfetch.js';

test('geocode returns the first address hit', async () => {
  const f = stubFetch([['/locations', [
    { type: 'location', address: 'Unter den Linden 6, Berlin-Mitte', latitude: 52.517689, longitude: 13.393557 },
    { type: 'location', address: 'Unter den Linden 77, Berlin-Mitte', latitude: 52.5162, longitude: 13.3801 },
  ]]]);
  assert.deepEqual(await geocode('Unter den Linden 6', f),
    { address: 'Unter den Linden 6, Berlin-Mitte', lat: 52.517689, lon: 13.393557 });
  assert.match(f.calls[0], /addresses=true/);
  assert.match(f.calls[0], /stops=false/);
});

test('geocode throws NotFound on empty result', async () => {
  const f = stubFetch([['/locations', []]]);
  await assert.rejects(geocode('asdfghjkl', f), NotFoundError);
});

test('journeyMinutes picks the shortest journey', () => {
  const j = (d, a) => ({ legs: [leg(d, a)] });
  assert.equal(journeyMinutes([
    j('2026-11-30T08:30:00+01:00', '2026-11-30T09:05:00+01:00'),
    j('2026-11-30T08:34:00+01:00', '2026-11-30T09:02:00+01:00'),
  ]), 28);
  assert.equal(journeyMinutes([]), null);
});

test('journeyMinutes falls back to planned times when realtime is missing', () => {
  const l = leg('2026-11-30T08:30:00+01:00', '2026-11-30T08:50:00+01:00');
  l.departure = null;
  assert.equal(journeyMinutes([{ legs: [l] }]), 20);
});

test('osrmMinutes rounds seconds', async () => {
  const f = stubFetch([['/routed-bike/', { code: 'Ok', routes: [{ duration: 590.9, distance: 1712 }] }]]);
  assert.equal(await osrmMinutes('bike', { lat: 52.5, lon: 13.3 }, DESTINATIONS.hbf, f), 10);
  assert.match(f.calls[0], /routed-bike\/route\/v1\/driving\/13\.3,52\.5;13\.369072,52\.525607\?overview=false/);
});

test('non-2xx responses throw', async () => {
  const f = stubFetch([['/routed-foot/', {}, 503]]);
  await assert.rejects(osrmMinutes('foot', { lat: 52.5, lon: 13.3 }, DESTINATIONS.hbf, f), /503/);
});

import { plausibleMatch } from '../src/api.js';

test('plausibleMatch accepts real matches and rejects fuzzy nonsense', () => {
  assert.equal(plausibleMatch('Karl-Marx-Str. 100, 12043 Berlin', 'Karl-Marx-Straße 100, Berlin-Neukölln'), true);
  assert.equal(plausibleMatch('Pariser Platz 1', 'Pariser Platz 1, Berlin-Mitte'), true);
  assert.equal(plausibleMatch('Kurfuerstendamm 26', 'Kurfürstendamm 26, Berlin-Charlottenburg'), true);
  assert.equal(plausibleMatch('Straße des 17. Juni 135', 'Straße des 17. Juni 135, Berlin-Tiergarten'), true);
  assert.equal(plausibleMatch('asdfghjkl qwertz', 'Erich-Weinert-Straße, Basdorf'), false);
});

test('geocode rejects an implausible match and passes on the closest guess', async () => {
  const f = stubFetch([['/locations', [{ type: 'location', address: 'Erich-Weinert-Straße, Basdorf', latitude: 52.7, longitude: 13.4 }]]]);
  await assert.rejects(geocode('asdfghjkl qwertz', f), e => e instanceof NotFoundError && e.closest === 'Erich-Weinert-Straße, Basdorf');
});

test('a 502 is retried once, then succeeds', async () => {
  let n = 0;
  const f = async () => (++n === 1
    ? { ok: false, status: 502, json: async () => ({}) }
    : { ok: true, status: 200, json: async () => ({ code: 'Ok', routes: [{ duration: 120 }] }) });
  assert.equal(await osrmMinutes('bike', { lat: 52.5, lon: 13.3 }, DESTINATIONS.hbf, f), 2);
  assert.equal(n, 2);
});

test('a 503 that persists fails after one retry', async () => {
  let n = 0;
  const f = async () => { n++; return { ok: false, status: 503, json: async () => ({}) }; };
  await assert.rejects(osrmMinutes('bike', { lat: 52.5, lon: 13.3 }, DESTINATIONS.hbf, f), /503/);
  assert.equal(n, 2);
});

test('plausibleMatch rejects other cities, missing house numbers and district-only overlaps', () => {
  assert.equal(plausibleMatch('Marienplatz 1, 80331 München', 'Marienplatz 1, Berlin-Lichterfelde'), false);
  assert.equal(plausibleMatch('Hauptstr. 5', 'Hauptstraße, Ahrensdorf'), false);
  assert.equal(plausibleMatch('Fakestraße 12, Kreuzberg', 'Oranienstraße 12, Berlin-Kreuzberg'), false);
  assert.equal(plausibleMatch('Hauptstraße, Ahrensdorf', 'Hauptstraße, Ahrensdorf'), true);
  assert.equal(plausibleMatch('Wiener Str. 10, 10999 Berlin', 'Wiener Straße 10, Berlin-Kreuzberg'), true);
  assert.equal(plausibleMatch('Bahnhofstr. 1, 03046 Cottbus', 'Bahnhofstraße 1, Cottbus'), true);
});

test('journeyMinutes ignores journeys with a cancelled leg', () => {
  const cancelled = { legs: [{ ...leg('2026-11-30T08:30:00+01:00', '2026-11-30T08:40:00+01:00'), cancelled: true }] };
  const ok = { legs: [leg('2026-11-30T08:30:00+01:00', '2026-11-30T08:55:00+01:00')] };
  assert.equal(journeyMinutes([cancelled, ok]), 25);
});

test('H9220 (no stops near the address) becomes a walking-distance message', async () => {
  const { transitMinutes } = await import('../src/api.js');
  const f = stubFetch([['/journeys', { hafasCode: 'H9220', message: 'H9220: Nearby to the given address stations could not be found.' }, 404]]);
  await assert.rejects(transitMinutes({ lat: 52.5, lon: 13.3 }, DESTINATIONS.hbf, '2026-11-30T08:30:00+01:00', f), /walking distance/);
});

test('a persistent 429 ends in RateLimitError after one retry', async () => {
  const { RETRY, RateLimitError } = await import('../src/api.js');
  Object.assign(RETRY, { rateMs: 1, rateJitterMs: 0 });
  let n = 0;
  const f = async () => { n++; return { ok: false, status: 429, json: async () => ({}) }; };
  await assert.rejects(osrmMinutes('bike', { lat: 52.5, lon: 13.3 }, DESTINATIONS.hbf, f), RateLimitError);
  assert.equal(n, 2);
});
