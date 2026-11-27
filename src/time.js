const TZ = 'Europe/Berlin';
const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
});

/** Berlin calendar date of an instant, as YYYY-MM-DD. */
export function berlinDate(instant) {
  return dateFmt.format(instant);
}

/** Berlin UTC offset (e.g. "+01:00") at an instant. Works without Intl 'longOffset' (older Safari). */
function berlinOffset(instant) {
  const p = Object.fromEntries(partsFmt.formatToParts(instant).map(x => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  const mins = Math.round((asUtc - Math.floor(instant.getTime() / 60000) * 60000) / 60000);
  const sign = mins < 0 ? '-' : '+';
  const a = Math.abs(mins);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

/** ISO timestamp for a Berlin wall-clock time on a given date, with that date's UTC offset. */
export function berlinIso(dateStr, hhmm) {
  // Evaluated at 07:30 UTC: always after a DST switch (01:00 UTC) on that day.
  return `${dateStr}T${hhmm}:00${berlinOffset(new Date(`${dateStr}T07:30:00Z`))}`;
}

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function easterSunday(year) {
  // Anonymous Gregorian algorithm
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Public holidays in Berlin (they run on a Sunday timetable). */
export function berlinHolidays(year) {
  const easter = easterSunday(year);
  return new Set([
    `${year}-01-01`, `${year}-03-08`, `${year}-05-01`, `${year}-10-03`, `${year}-12-25`, `${year}-12-26`,
    addDays(easter, -2), addDays(easter, 1), addDays(easter, 39), addDays(easter, 50),
  ]);
}

const isWorkday = day => ![0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())
  && !berlinHolidays(+day.slice(0, 4)).has(day);

/**
 * Next working day (Mon to Fri, not a Berlin holiday) strictly after today's Berlin date,
 * and not before `notBefore` (YYYY-MM-DD) if given, at the given Berlin time.
 */
export function nextWeekdayDeparture(now, hhmm = '08:30', notBefore = null) {
  let day = berlinDate(now);
  if (notBefore && addDays(notBefore, -1) > day) day = addDays(notBefore, -1);
  do {
    day = addDays(day, 1);
  } while (!isWorkday(day));
  return berlinIso(day, hhmm);
}
