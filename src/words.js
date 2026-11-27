// Every sentence the page uses to state a time. Pure functions, no DOM.
// Rules: a total always carries "min"; a difference is always "N min longer/shorter", never a bare +N.

const NBSP = ' ';

/** "33 min", with a non-breaking space. */
export const mins = n => `${n}${NBSP}min`;

export const MODE = {
  transit: { name: 'Public transport', lower: 'public transport', by: 'by public transport' },
  bike: { name: 'Bike', lower: 'bike', by: 'by bike' },
  walk: { name: 'Walking', lower: 'walking', by: 'on foot' },
};

export const VERDICT = { green: 'Similar or shorter', yellow: 'Slightly longer', red: 'Much longer' };
export const COLOUR = { green: 'Green', yellow: 'Yellow', red: 'Red' };

/** "12 min longer", "8 min shorter", "the same time". */
export function diffText(d) {
  if (d > 0) return `${mins(d)} longer`;
  if (d < 0) return `${mins(-d)} shorter`;
  return 'the same time';
}

/** "18 min longer than from the current home", or "The same time as from the current home". */
export function vsHome(d) {
  return d === 0 ? 'The same time as from the current home' : `${diffText(d)} than from the current home`;
}

/** Why the light has its colour, naming the limit that decided it. */
export function reasonText(d, t) {
  if (d > t.yellow) return `Red: ${diffText(d)} is over the ${mins(t.yellow)} limit for yellow.`;
  if (d > t.green) {
    return `Yellow: ${diffText(d)} is over the ${mins(t.green)} limit for green and within the ${mins(t.yellow)} limit for yellow.`;
  }
  if (d > 0) return `Green: ${diffText(d)} is within the ${mins(t.green)} limit for green.`;
  if (d < 0) return `Green: ${diffText(d)} than from the current home.`;
  return 'Green: the same time as from the current home.';
}

/** "up to 3 min longer is green", "up to 10 min longer is yellow", "more is red". */
export function limitParts(t) {
  return [
    { light: 'green', text: `up to ${mins(t.green)} longer is green` },
    { light: 'yellow', text: `up to ${mins(t.yellow)} longer is yellow` },
    { light: 'red', text: 'more is red' },
  ];
}

/** Summary line for Work or Hbf: the difference, then both totals with the mode each side used. */
export function commuteFact(c) {
  const head = `${vsHome(c.deltaMin)}.`;
  if (c.basis === 'best') {
    return `${head} Quickest way: ${mins(c.newMin)} ${MODE[c.newMode].by} from the new address, `
      + `instead of ${mins(c.refMin)} ${MODE[c.refMode].by} from the current home.`;
  }
  const other = c.basis === 'transit' ? 'bike' : 'public transport';
  return `${head} ${MODE[c.basis].name} only, because the ${other} time is missing: `
    + `${mins(c.newMin)} from the new address, instead of ${mins(c.refMin)} from the current home.`;
}

/** Summary line for Cottbus: the difference of the averages, then both averages. */
export function cottbusFact(cmp) {
  return `${vsHome(cmp.deltaMin)}, on average. Average trip: ${mins(cmp.newAvg)} from the new address, `
    + `instead of ${mins(cmp.refAvg)} from the current home.`;
}

/** Summary line before a check: what the current home takes. */
export function homeFact(q, dest = 'local') {
  if (dest === 'cottbus') return `Current home: ${mins(q.minutes)} on average, door to door by public transport.`;
  return `Current home: ${mins(q.minutes)} ${MODE[q.mode].by}, the quicker of public transport and bike.`;
}

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parts = date => { const d = new Date(`${date}T12:00:00Z`); return { wd: WD[d.getUTCDay()], d: d.getUTCDate(), m: MO[d.getUTCMonth()], y: d.getUTCFullYear() }; };

/** "Tue 15 Dec 2026". */
export function fmtDate(date) {
  const p = parts(date);
  return `${p.wd} ${p.d} ${p.m} ${p.y}`;
}

/** "27 Nov to 12 Dec 2026", "13 to 23 Dec 2026", "24 Dec 2026 to 7 Jan 2027". */
export function fmtRange(from, to) {
  const a = parts(from), b = parts(to);
  const end = `${b.d} ${b.m} ${b.y}`;
  if (from === to) return end;
  if (a.y !== b.y) return `${a.d} ${a.m} ${a.y} to ${end}`;
  if (a.m !== b.m) return `${a.d} ${a.m} to ${end}`;
  return `${a.d} to ${end}`;
}

/** "a", "a and b", "a, b and c". */
export function listJoin(items) {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
