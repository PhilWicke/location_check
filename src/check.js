import { DESTINATIONS, LOCAL_DEPARTURE } from './config.js';
import { geocode, transitMinutes, osrmMinutes } from './api.js';
import { nextWeekdayDeparture } from './time.js';

const MODES = [
  ['transit', 'public transport'],
  ['bike', 'bike'],
  ['walk', 'walking'],
];

/**
 * Look up an address and its travel times to work and Berlin Hbf.
 * Rejects only if the address can't be found; a failed mode becomes null plus an error line.
 */
export async function checkAddress(query, { fetchFn = fetch, now = new Date() } = {}) {
  const place = await geocode(query, fetchFn);
  return checkPlace(place, { fetchFn, now });
}

/** Travel times from an already geocoded place to work and Berlin Hbf. */
export async function checkPlace(place, { fetchFn = fetch, now = new Date() } = {}) {
  const departure = nextWeekdayDeparture(now, LOCAL_DEPARTURE.time, LOCAL_DEPARTURE.notBefore);
  const dests = [DESTINATIONS.work, DESTINATIONS.hbf];

  const jobs = dests.flatMap(dest => MODES.map(([mode, label]) => ({
    dest, mode, label,
    run: () => mode === 'transit'
      ? transitMinutes(place, dest, departure, fetchFn)
      : osrmMinutes(mode === 'walk' ? 'foot' : 'bike', place, dest, fetchFn),
  })));

  const settled = await Promise.allSettled(jobs.map(j => j.run()));
  const times = Object.fromEntries(dests.map(d => [d.id, { transit: null, bike: null, walk: null }]));
  const errors = [];
  settled.forEach((s, i) => {
    const { dest, mode, label } = jobs[i];
    if (s.status === 'fulfilled') times[dest.id][mode] = s.value;
    else errors.push(`${dest.label} · ${label}: ${s.reason?.message ?? s.reason}`);
  });
  return { place, departure, times, errors };
}
