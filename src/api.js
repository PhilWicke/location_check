import { ENDPOINTS, TIMEOUT_MS } from './config.js';

export class NotFoundError extends Error {
  constructor(message, closest = null) {
    super(message);
    this.name = 'NotFoundError';
    this.closest = closest; // the geocoder's best guess, if it had one
  }
}

const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/ß/g, 'ss').replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
const GENERIC = new Set(['berlin', 'strasse', 'platz', 'allee', 'damm', 'chaussee', 'ufer']);

/** Does the matched address share at least one real word (first 4 letters) with the query? */
export function plausibleMatch(query, address) {
  const words = (norm(query).match(/[a-z]{4,}/g) ?? []).filter(w => !GENERIC.has(w));
  if (!words.length) return true;
  const target = norm(address);
  return words.some(w => target.includes(w.slice(0, 4)));
}

const RETRY_STATUS = new Set([429, 502, 503, 504]);

/** GET JSON with a timeout; one retry after a short pause when the free services hiccup. */
async function getJson(url, fetchFn, retries = 1) {
  const res = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) {
    if (retries > 0 && RETRY_STATUS.has(res.status)) {
      await new Promise(r => setTimeout(r, 600));
      return getJson(url, fetchFn, retries - 1);
    }
    throw new Error(`service answered ${res.status}`);
  }
  return res.json();
}

/** First address match in the VBB area (Berlin and Brandenburg). */
export async function geocode(query, fetchFn = fetch) {
  const q = new URLSearchParams({ query, results: '1', addresses: 'true', stops: 'false', poi: 'false' });
  const hits = await getJson(`${ENDPOINTS.bvg}/locations?${q}`, fetchFn);
  const hit = Array.isArray(hits) ? hits.find(h => h.latitude != null && h.longitude != null) : null;
  if (!hit) throw new NotFoundError(`No address found for "${query}"`);
  const address = hit.address ?? hit.name;
  if (!plausibleMatch(query, address)) throw new NotFoundError(`No address found for "${query}"`, address);
  return { address, lat: hit.latitude, lon: hit.longitude };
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
