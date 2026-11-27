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
};

// Minutes longer than today that still count as green / yellow.
export const THRESHOLDS = {
  work: { green: 3, yellow: 10 },
  hbf: { green: 5, yellow: 15 },
};

export const ENDPOINTS = {
  bvg: 'https://v6.bvg.transport.rest',
  osrm: 'https://routing.openstreetmap.de',
};

export const TIMEOUT_MS = 15000;
