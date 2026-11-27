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
