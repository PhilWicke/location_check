import { COTTBUS, DESTINATIONS } from './config.js';
import { journeys } from './api.js';
import { berlinDate, berlinIso } from './time.js';

const start = l => l.departure ?? l.plannedDeparture;
const end = l => l.arrival ?? l.plannedArrival;

/** "S+U Potsdamer Platz Bhf (Berlin)" -> "Potsdamer Platz". */
export function stationName(name = '') {
  return name
    .replace(/^(S\+U|S|U)\s+/, '')
    .replace(/\s*\(Berlin\)/, '')
    .replace(/,?\s+Bahnhof\b/, '')
    .replace(/\s+Bhf\b/, '')
    .trim();
}

/** Fastest journey, door to door, with the line and station where the main train is boarded. */
export function fastestTrip(list) {
  let best = null;
  for (const j of list ?? []) {
    const legs = j.legs ?? [];
    if (!legs.length) continue;
    const minutes = Math.round((new Date(end(legs[legs.length - 1])) - new Date(start(legs[0]))) / 60000);
    if (!Number.isFinite(minutes)) continue;
    if (best && minutes >= best.minutes) continue;
    const main = legs.find(l => !l.walking && ['regional', 'express'].includes(l.line?.product));
    best = { minutes, line: main?.line?.name ?? null, boardAt: main ? stationName(main.origin?.name) : null };
  }
  return best;
}

/** Door-to-door Cottbus trips for every sample date after today (Berlin), in parallel. */
export async function checkCottbus(place, { fetchFn = fetch, now = new Date(), samples = COTTBUS.samples } = {}) {
  const today = berlinDate(now);
  const upcoming = samples.filter(s => s.date > today);
  const lb = COTTBUS.luebben;
  const settled = await Promise.allSettled(upcoming.map(s => {
    const dep = berlinIso(s.date, COTTBUS.departure);
    return s.override === 'luebben'
      ? journeys(place, { stopId: lb.stopId }, dep, fetchFn, lb.results, { via: lb.via })
        .then(list => list.filter(j => !(j.legs ?? []).some(l => lb.excludeLines.includes(l.line?.name))))
      : journeys(place, DESTINATIONS.cottbus, dep, fetchFn, COTTBUS.results);
  }));
  const errors = [];
  const out = upcoming.map((s, i) => {
    const r = settled[i];
    let trip = r.status === 'fulfilled' ? fastestTrip(r.value) : null;
    const estimated = s.override === 'luebben';
    if (trip && estimated) trip = { ...trip, minutes: trip.minutes + lb.busMinutes, line: `${trip.line ?? 'train'} + bus` };
    if (r.status === 'rejected') errors.push(`Cottbus · ${s.date}: ${r.reason?.message ?? r.reason}`);
    else if (!trip) errors.push(`Cottbus · ${s.date}: no connection found`);
    return { date: s.date, days: s.days, note: s.note ?? null, estimated, minutes: trip?.minutes ?? null, line: trip?.line ?? null, boardAt: trip?.boardAt ?? null };
  });
  return { samples: out, errors };
}

/** Day-weighted average of the new trips vs. the home reference, over dates both sides have. */
export function compareCottbus(newSamples, refByDate) {
  let wNew = 0, wRef = 0, days = 0, n = 0;
  for (const s of newSamples) {
    const ref = refByDate?.[s.date];
    if (typeof s.minutes !== 'number' || typeof ref !== 'number') continue;
    wNew += s.minutes * s.days;
    wRef += ref * s.days;
    days += s.days;
    n++;
  }
  if (!n) return null;
  const newAvg = Math.round(wNew / days), refAvg = Math.round(wRef / days);
  return { newAvg, refAvg, deltaMin: newAvg - refAvg, n };
}
