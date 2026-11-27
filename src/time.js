const TZ = 'Europe/Berlin';
const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const offsetFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'longOffset' });

/** Berlin calendar date of an instant, as YYYY-MM-DD. */
export function berlinDate(instant) {
  return dateFmt.format(instant);
}

/** ISO timestamp for a Berlin wall-clock time on a given date, with that date's UTC offset. */
export function berlinIso(dateStr, hhmm) {
  // Evaluated at 07:30 UTC: always after a DST switch (01:00 UTC) on that day.
  const name = offsetFmt.formatToParts(new Date(`${dateStr}T07:30:00Z`)).find(p => p.type === 'timeZoneName').value;
  const offset = name === 'GMT' ? '+00:00' : name.replace('GMT', '');
  return `${dateStr}T${hhmm}:00${offset}`;
}

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Next Monday to Friday strictly after today's Berlin date, at the given Berlin time. */
export function nextWeekdayDeparture(now, hhmm = '08:30') {
  let day = berlinDate(now);
  do {
    day = addDays(day, 1);
  } while ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay()));
  return berlinIso(day, hhmm);
}
