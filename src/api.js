import { ENDPOINTS, TIMEOUT_MS } from './config.js';

export class NotFoundError extends Error {
  constructor(message, closest = null) {
    super(message);
    this.name = 'NotFoundError';
    this.closest = closest; // the geocoder's best guess, if it had one
  }
}

export class RateLimitError extends Error {
  constructor() {
    super('rate-limited');
    this.name = 'RateLimitError';
  }
}

// Exported so tests can shorten the waits.
export const RETRY = { serverMs: 600, rateMs: 2000, rateJitterMs: 1500 };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function timeoutSignal(ms) {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const c = new AbortController(); // older Safari
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

/** GET JSON with a timeout; one retry when the free services hiccup or rate-limit. */
async function getJson(url, fetchFn, retries = 1) {
  const res = await fetchFn(url, { signal: timeoutSignal(TIMEOUT_MS) });
  if (res.ok) return res.json();
  if (retries > 0 && res.status === 429) {
    await sleep(RETRY.rateMs + Math.random() * RETRY.rateJitterMs);
    return getJson(url, fetchFn, retries - 1);
  }
  if (retries > 0 && [502, 503, 504].includes(res.status)) {
    await sleep(RETRY.serverMs);
    return getJson(url, fetchFn, retries - 1);
  }
  if (res.status === 429) throw new RateLimitError();
  const body = await res.json().catch(() => null);
  if (body?.hafasCode === 'H9220' || /H9220/.test(body?.message ?? '')) {
    throw new Error('no stops nearby, within walking distance');
  }
  throw new Error(`service answered ${res.status}`);
}

const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/ß/g, 'ss').replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
const GENERIC = new Set(['berlin', 'strasse', 'platz', 'allee', 'damm', 'chaussee', 'ufer']);
// First two postcode digits covered by the VBB area (Berlin, Brandenburg and its edges).
const VBB_POSTCODES = new Set(['01', '03', '04', '10', '11', '12', '13', '14', '15', '16', '17', '19']);
const words = s => (norm(s).match(/[a-z]{4,}/g) ?? []).filter(w => !GENERIC.has(w));

/**
 * Is the geocoder's match believable for what was typed?
 * - a typed postcode must lie in the VBB area,
 * - a typed house number must come back in the match,
 * - the street name (text before the first digit or comma) must share a word with the matched street.
 */
export function plausibleMatch(query, address) {
  const postcode = query.match(/\b(\d{5})\b/)?.[1];
  if (postcode && !VBB_POSTCODES.has(postcode.slice(0, 2))) return false;

  const queryNoPostcode = query.replace(/\b\d{5}\b/g, ' ');
  const typedNumber = /\b\d{1,4}\s?[a-z]?\b/i.test(queryNoPostcode);
  if (typedNumber && !/\d/.test(address)) return false;

  const streetTyped = words(queryNoPostcode.split(/[\d,]/)[0]);
  const streetMatched = norm(address.split(',')[0]);
  if (streetTyped.length) return streetTyped.some(w => streetMatched.includes(w.slice(0, 4)));

  const all = words(queryNoPostcode);
  return !all.length || all.some(w => norm(address).includes(w.slice(0, 4)));
}

// The timetable's address search is fuzzy: "Karl-Marx-Str 10" lists small towns before Berlin, and
// "Oranienstr" lists streets in Oranienburg. Ask for more and rank them.
const flat = s => norm(s).replace(/[\s.\-]/g, '');
const numberOf = s => s.match(/\b(\d{1,4}\s?[a-z]?)\b/i)?.[1].replace(/\s/g, '').toLowerCase() ?? null;

/** Typed street first (others dropped if any match), then Berlin, then the typed house number. Stable. */
export function rankSuggestions(query, list) {
  const typed = query.replace(/\b\d{5}\b/g, ' ');
  const street = flat(typed.split(/[\d,]/)[0]);
  const number = numberOf(typed);
  const scored = list.map((s, i) => {
    const [head, place = ''] = s.address.split(',');
    const streetHit = street.length >= 3 && flat(head.replace(/\d.*$/, '')).startsWith(street);
    const berlin = /^\s*Berlin(-|$)/.test(place);
    const numberHit = number !== null && numberOf(head) === number;
    return { s, i, streetHit, score: (streetHit ? 4 : 0) + (berlin ? 2 : 0) + (numberHit ? 1 : 0) };
  });
  const keep = scored.some(x => x.streetHit) ? scored.filter(x => x.streetHit) : scored;
  return keep.sort((a, b) => b.score - a.score || a.i - b.i).map(x => x.s);
}

/** Every address hit with coordinates, each once. */
async function addressHits(query, fetchFn, retries) {
  const q = new URLSearchParams({ query, results: '15', addresses: 'true', stops: 'false', poi: 'false' });
  const hits = await getJson(`${ENDPOINTS.bvg}/locations?${q}`, fetchFn, retries);
  const seen = new Set();
  return (Array.isArray(hits) ? hits : [])
    .filter(h => h.latitude != null && h.longitude != null)
    .map(h => ({ address: h.address ?? h.name, lat: h.latitude, lon: h.longitude }))
    .filter(h => h.address && !seen.has(h.address) && seen.add(h.address));
}

/** The best-ranked believable address in the VBB area (Berlin and Brandenburg). */
export async function geocode(query, fetchFn = fetch) {
  const ranked = rankSuggestions(query, await addressHits(query, fetchFn));
  if (!ranked.length) throw new NotFoundError(`No address found for "${query}"`);
  const hit = ranked.find(h => plausibleMatch(query, h.address));
  if (!hit) throw new NotFoundError(`No address found for "${query}"`, ranked[0].address);
  return hit;
}

/**
 * Up to 6 address suggestions for what has been typed so far, ranked.
 * Never retries and never throws: a busy or unreachable service just means no suggestions.
 */
export async function suggest(query, fetchFn = fetch) {
  const text = query.trim();
  if (text.length < 3) return [];
  try {
    return rankSuggestions(text, await addressHits(text, fetchFn, 0)).slice(0, 6);
  } catch {
    return [];
  }
}

const start = l => l.departure ?? l.plannedDeparture;
const end = l => l.arrival ?? l.plannedArrival;

/** Journeys that can actually be taken (no cancelled leg). */
export const usable = list => (list ?? []).filter(j => (j.legs ?? []).length && !j.legs.some(l => l.cancelled));

/** Door-to-door minutes of a journey. */
export const durationMin = j => Math.round((new Date(end(j.legs[j.legs.length - 1])) - new Date(start(j.legs[0]))) / 60000);

/** Door-to-door minutes of the fastest journey, or null if there is none. */
export function journeyMinutes(list) {
  let best = null;
  for (const j of usable(list)) {
    const min = durationMin(j);
    if (Number.isFinite(min) && (best === null || min < best)) best = min;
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
