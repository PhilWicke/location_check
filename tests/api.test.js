import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geocode, suggest, rankSuggestions, journeyMinutes, osrmMinutes, NotFoundError } from '../src/api.js';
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

test('suggest asks for up to 6 addresses and lists each one once, with coordinates', async () => {
  const f = stubFetch([['/locations', [
    { type: 'location', address: 'Karl-Marx-Straße 100, Berlin-Neukölln', latitude: 52.4794, longitude: 13.4369 },
    { type: 'location', address: 'Karl-Marx-Straße 100, Berlin-Neukölln', latitude: 52.4794, longitude: 13.4369 },
    { type: 'location', address: 'Karl-Marx-Allee 1, Berlin-Mitte', latitude: 52.5217, longitude: 13.4142 },
    { type: 'location', name: 'without coordinates' },
  ]]]);
  assert.deepEqual(await suggest('Karl-Marx', f), [
    { address: 'Karl-Marx-Straße 100, Berlin-Neukölln', lat: 52.4794, lon: 13.4369 },
    { address: 'Karl-Marx-Allee 1, Berlin-Mitte', lat: 52.5217, lon: 13.4142 },
  ]);
  const q = new URL(f.calls[0]).searchParams;
  assert.equal(q.get('results'), '15');
  assert.equal(q.get('addresses'), 'true');
  assert.equal(q.get('stops'), 'false');
  assert.equal(q.get('poi'), 'false');
});

test('suggest waits for at least 3 characters', async () => {
  const f = stubFetch([['/locations', []]]);
  assert.deepEqual(await suggest(' Ka ', f), []);
  assert.equal(f.calls.length, 0);
});

test('suggest gives up quietly when the service is busy or down', async () => {
  const busy = async () => ({ ok: false, status: 429, json: async () => ({}) });
  assert.deepEqual(await suggest('Karl-Marx', busy), []);
  const down = async () => { throw new TypeError('Failed to fetch'); };
  assert.deepEqual(await suggest('Karl-Marx', down), []);
});

const addr = list => list.map(address => ({ address }));

test('suggestions: the typed street first, Berlin before Brandenburg, the typed house number on top', () => {
  const ranked = rankSuggestions('Karl-Marx-Str 10', addr([
    'Karl-Marx-Straße 10, Ahrensfelde', 'Karl-Marx-Straße 11, Berlin-Neukölln', 'Karl-Marx-Allee 10, Berlin-Mitte',
    'Karl-Marx-Straße 10, Berlin-Neukölln', 'Karl-Marx-Straße 10, Bernau bei Berlin',
  ]));
  assert.deepEqual(ranked.map(s => s.address), [
    'Karl-Marx-Straße 10, Berlin-Neukölln', 'Karl-Marx-Straße 11, Berlin-Neukölln',
    'Karl-Marx-Straße 10, Ahrensfelde', 'Karl-Marx-Straße 10, Bernau bei Berlin',
  ]);
});

test('suggestions: a town whose name merely contains the typed text drops out', () => {
  const ranked = rankSuggestions('Oranienstr', addr(['Agnetenstraße, Oranienburg', 'Oranienstraße, Berlin-Kreuzberg', 'Grünstraße, Oranienburg']));
  assert.deepEqual(ranked.map(s => s.address), ['Oranienstraße, Berlin-Kreuzberg']);
});

test('suggestions: without a matching street, nothing is dropped', () => {
  const ranked = rankSuggestions('12043', addr(['Hermannstraße 1, Berlin-Neukölln', 'Karl-Marx-Straße 2, Berlin-Neukölln']));
  assert.equal(ranked.length, 2);
});

test('geocode checks the best-ranked match, not just the first one', async () => {
  const f = stubFetch([['/locations', [
    { type: 'location', address: 'Karl-Marx-Straße 10, Ahrensfelde', latitude: 52.6, longitude: 13.6 },
    { type: 'location', address: 'Karl-Marx-Straße 10, Berlin-Neukölln', latitude: 52.48, longitude: 13.43 },
  ]]]);
  assert.equal((await geocode('Karl-Marx-Str 10', f)).address, 'Karl-Marx-Straße 10, Berlin-Neukölln');
});
