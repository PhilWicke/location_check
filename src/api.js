import { ENDPOINTS, TIMEOUT_MS } from './config.js';

export class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
  }
}

async function getJson(url, fetchFn) {
  const res = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`service answered ${res.status}`);
  return res.json();
}

/** First address match in the VBB area (Berlin and Brandenburg). */
export async function geocode(query, fetchFn = fetch) {
  const q = new URLSearchParams({ query, results: '1', addresses: 'true', stops: 'false', poi: 'false' });
  const hits = await getJson(`${ENDPOINTS.bvg}/locations?${q}`, fetchFn);
  const hit = Array.isArray(hits) ? hits.find(h => h.latitude != null && h.longitude != null) : null;
  if (!hit) throw new NotFoundError(`No address found for "${query}"`);
  return { address: hit.address ?? hit.name, lat: hit.latitude, lon: hit.longitude };
}

const start = l => l.departure ?? l.plannedDeparture;
const end = l => l.arrival ?? l.plannedArrival;

/** Door-to-door minutes of the fastest journey, or null if there is none. */
export function journeyMinutes(journeys) {
  let best = null;
  for (const j of journeys ?? []) {
    const legs = j.legs ?? [];
    if (!legs.length) continue;
    const ms = new Date(end(legs[legs.length - 1])) - new Date(start(legs[0]));
    if (!Number.isFinite(ms)) continue;
    const min = Math.round(ms / 60000);
    if (best === null || min < best) best = min;
  }
  return best;
}

function fromParams(from) {
  return { 'from.latitude': String(from.lat), 'from.longitude': String(from.lon), 'from.address': from.address ?? 'Start' };
}

function toParams(dest) {
  if (dest.stopId) return { to: dest.stopId };
  return { 'to.latitude': String(dest.lat), 'to.longitude': String(dest.lon), 'to.address': dest.address ?? dest.label };
}

/** Raw journeys from the VBB planner. */
export async function journeys(from, dest, departureIso, fetchFn = fetch, results = 3, extra = {}) {
  const q = new URLSearchParams({
    ...fromParams(from), ...toParams(dest),
    departure: departureIso, results: String(results), stopovers: 'false', remarks: 'false', ...extra,
  });
  const data = await getJson(`${ENDPOINTS.bvg}/journeys?${q}`, fetchFn);
  return data.journeys ?? [];
}

/** Public transport minutes, door to door. */
export async function transitMinutes(from, dest, departureIso, fetchFn = fetch) {
  const min = journeyMinutes(await journeys(from, dest, departureIso, fetchFn));
  if (min === null) throw new Error('no connection found');
  return min;
}

/** Bike or walking minutes from the OSM router. profile: 'bike' | 'foot'. */
export async function osrmMinutes(profile, from, dest, fetchFn = fetch) {
  const url = `${ENDPOINTS.osrm}/routed-${profile}/route/v1/driving/${from.lon},${from.lat};${dest.lon},${dest.lat}?overview=false`;
  const data = await getJson(url, fetchFn);
  const s = data?.routes?.[0]?.duration;
  if (data.code !== 'Ok' || typeof s !== 'number') throw new Error('no route found');
  return Math.round(s / 60);
}
