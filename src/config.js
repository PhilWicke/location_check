// Fixed destinations, traffic-light limits and service endpoints.
// The home address is deliberately not here: see tools/make-reference.js.

export const DESTINATIONS = {
  work: {
    id: 'work',
    label: 'Work',
    // Rounded to 3 decimals (a grid of about 100 m), so the repository doesn't pin down one building.
    // The work street address is deliberately not in this repository.
    lat: 52.504,
    lon: 13.340,
    address: 'Work', // only a name
    mapsQuery: '52.504,13.340', // Google Maps destination: the same rounded point
  },
  hbf: {
    id: 'hbf',
    label: 'Berlin Hbf',
    lat: 52.525607,
    lon: 13.369072,
    stopId: '900003201',
    mapsQuery: 'Berlin Hauptbahnhof',
  },
  cottbus: {
    id: 'cottbus',
    label: 'Cottbus Hbf',
    lat: 51.750989,
    lon: 14.324464,
    stopId: '900470000',
    mapsQuery: 'Cottbus Hauptbahnhof',
  },
};

// Minutes longer than today that still count as green / yellow.
export const THRESHOLDS = {
  work: { green: 3, yellow: 10 },
  hbf: { green: 5, yellow: 15 },
  cottbus: { green: 5, yellow: 15 },
};

// Cottbus: door-to-door trips sampled over the coming months so timetable changes
// and track closures count in proportion to how long they last.
// Each sample is a weekday; `days` is how many calendar days (27 Nov 2026 to 31 Jul 2027) it stands for.
// Sources for the closure periods: see README.md, "Cottbus closures".
const EXTENDED = 'Extended closure Lübben–Calau: RE20 only to BER, RE2 ends at Lübben, bus onwards (bus time estimated)';
const STADTBAHN = 'Stadtbahn closed to regional trains; RE2 via Ostkreuz runs through to Cottbus';
const MAIN = 'Lübbenau–Cottbus closed all year: RE20 via Calau, or RE2 + bus from Lübbenau';
const TUNNEL = 'Single-track running Hbf (lower level)–Südkreuz; RE20 not listed as affected';
const GRUENAU = 'Grünauer Kreuz closure: RE2/RE7 restrictions announced, details not yet in the timetable';

export const COTTBUS = {
  departure: '06:30', // fastest connection leaving from this Berlin time
  results: 4,
  // Extended closure model: planner trip to Lübben + replacement bus.
  // RE7 and RE20 don't reach Lübben during those weeks, so trips arriving on them are dropped
  // (an RE7 ride to Königs Wusterhausen followed by the RE2 is fine).
  luebben: { stopId: '900261512', busMinutes: 70, results: 6, excludeLines: ['RE7', 'RE20'] },
  minCoverage: 0.75, // share of the remaining days that must have answered before the light is lit
  window: { from: '2026-11-27', to: '2027-07-31' },
  // Periods that differ from the year-long Lübbenau–Cottbus closure, drawn as bands on the timeline.
  periods: [
    { from: '2026-12-13', to: '2026-12-23', kind: 'extended' },
    { from: '2027-01-08', to: '2027-01-15', kind: 'extended' },
    { from: '2027-02-18', to: '2027-03-09', kind: 'tunnel' },
    { from: '2027-04-19', to: '2027-07-09', kind: 'gruenau' },
  ],
  samples: [
    { date: '2026-12-01', days: 16, note: STADTBAHN },
    { date: '2026-12-15', days: 11, note: EXTENDED, override: 'luebben' },
    { date: '2027-01-05', days: 15, note: MAIN },
    { date: '2027-01-12', days: 8, note: EXTENDED, override: 'luebben' },
    { date: '2027-01-19', days: 17, note: MAIN },
    { date: '2027-02-09', days: 16, note: MAIN },
    { date: '2027-02-23', days: 20, note: TUNNEL },
    { date: '2027-03-16', days: 14, note: MAIN },
    { date: '2027-03-30', days: 14, note: MAIN },
    { date: '2027-04-13', days: 12, note: MAIN },
    { date: '2027-04-20', days: 14, note: GRUENAU },
    { date: '2027-05-04', days: 14, note: GRUENAU },
    { date: '2027-05-18', days: 14, note: GRUENAU },
    { date: '2027-06-01', days: 14, note: GRUENAU },
    { date: '2027-06-15', days: 14, note: GRUENAU },
    { date: '2027-06-29', days: 12, note: GRUENAU },
    { date: '2027-07-13', days: 11, note: MAIN },
    { date: '2027-07-27', days: 11, note: MAIN },
  ],
};

// Work and Hbf: the next working day, but no earlier than the first weekday of the
// 2027 timetable, so new checks and the stored reference use the same timetable.
export const LOCAL_DEPARTURE = { time: '08:30', notBefore: '2026-12-14' };

export const ENDPOINTS = {
  bvg: 'https://v6.bvg.transport.rest',
  osrm: 'https://routing.openstreetmap.de',
};

export const TIMEOUT_MS = 15000;
