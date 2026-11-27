// Fixed destinations, traffic-light limits and service endpoints.
// The home address is deliberately not here: see tools/make-reference.js.

export const DESTINATIONS = {
  work: {
    id: 'work',
    label: 'Work',
    lat: 52.504,
    lon: 13.340,
    address: 'Work',
    mapsQuery: '52.504,13.340',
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
  // Extended closure model: planner trip to Lübben on the RE2 corridor + replacement bus.
  // RE7 and RE20 don't reach Lübben during those weeks, so trips using them are dropped.
  luebben: { stopId: '900261512', via: '900120003', busMinutes: 70, results: 6, excludeLines: ['RE7', 'RE20'] },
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

export const ENDPOINTS = {
  bvg: 'https://v6.bvg.transport.rest',
  osrm: 'https://routing.openstreetmap.de',
};

export const TIMEOUT_MS = 15000;
