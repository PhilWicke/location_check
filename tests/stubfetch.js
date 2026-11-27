// Minimal fetch stub: routes by URL substring, records requested URLs.
export function stubFetch(routes) {
  const calls = [];
  const fn = async (url) => {
    calls.push(String(url));
    const hit = routes.find(([needle]) => String(url).includes(needle));
    if (!hit) return { ok: false, status: 404, json: async () => ({}) };
    const [, body, status = 200] = hit;
    return { ok: status < 300, status, json: async () => (typeof body === 'function' ? body(url) : body) };
  };
  fn.calls = calls;
  return fn;
}

export const leg = (dep, arr, extra = {}) => ({
  departure: dep, plannedDeparture: dep, arrival: arr, plannedArrival: arr, ...extra,
});
