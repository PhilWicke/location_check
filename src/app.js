import { geocode, NotFoundError, RateLimitError } from './api.js';
import { checkPlace } from './check.js';
import { checkCottbus, compareCottbus } from './cottbus.js';
import { commute, lightFor } from './lights.js';
import { createRunGuard } from './latest.js';
import { DESTINATIONS, THRESHOLDS, COTTBUS } from './config.js';
import { REFERENCE } from '../reference.js';

const $ = sel => document.querySelector(sel);
const form = $('#check');
const input = $('#address');
const statusEl = $('#status');
const details = $('#details');
const errorsEl = $('#errors');
const guard = createRunGuard();

const VERDICT = { green: 'About the same or better', yellow: 'A bit further', red: 'Much further', none: 'No result' };
const RATE_LIMITED = 'The free timetable service only answers a few checks per minute. Wait a minute, then check again.';
const MODES = [
  ['transit', 'Public transport', 'transit'],
  ['bike', 'Bike', 'bicycling'],
  ['walk', 'Walking', 'walking'],
];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const signedMin = d => (d === 0 ? '±0 min' : `${d > 0 ? '+' : '−'}${Math.abs(d)} min`);
const deltaText = d => (d === 0 ? ['Same as today', ''] : [signedMin(d), ' vs today']);
const min = v => (typeof v === 'number' ? `${v} min` : '–');
const dayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtDay = date => dayFmt.format(new Date(`${date}T12:00:00Z`));

function mapsUrl(origin, dest, travelmode) {
  const q = new URLSearchParams({ api: '1', origin, destination: dest.mapsQuery, travelmode });
  return `https://www.google.com/maps/dir/?${q}`;
}

function setSignal(id, state, { delta = ['', ''], basis = '' } = {}) {
  const fig = $(`#signal-${id}`);
  fig.dataset.state = state;
  const lit = ['green', 'yellow', 'red', 'none'].includes(state);
  const vs = document.createElement('span');
  vs.className = 'vs';
  vs.textContent = delta[1];
  fig.querySelector('.delta').replaceChildren(...(delta[0] ? [document.createTextNode(delta[0])] : []), ...(delta[1] ? [vs] : []));
  delta = delta.join('');
  fig.querySelector('.verdict').textContent = lit ? VERDICT[state] : '';
  fig.querySelector('.basis').textContent = basis;
  const label = DESTINATIONS[id].label;
  fig.setAttribute('aria-label', lit ? `${label}: ${VERDICT[state]}. ${delta}. ${basis}` : `${label}: ${state === 'checking' ? 'checking' : 'no result yet'}`);
}

function setStatus(text, kind = '') {
  statusEl.textContent = text;
  statusEl.dataset.kind = kind;
}

function basisText(c) {
  const nums = `${c.newMin} min (today ${c.refMin})`;
  if (c.basis === 'bike') return `Bike only, public transport lookup failed: ${nums}`;
  if (c.basis === 'transit') return `Public transport only, bike lookup failed: ${nums}`;
  return `Faster of public transport and bike: ${nums}`;
}

function renderLocal(result, place) {
  for (const id of ['work', 'hbf']) {
    const c = commute(result.times[id], REFERENCE[id]);
    if (!c) setSignal(id, 'none', { basis: 'Public transport and bike lookups both failed.' });
    else setSignal(id, lightFor(c.deltaMin, THRESHOLDS[id]), { delta: deltaText(c.deltaMin), basis: basisText(c) });

    const dest = DESTINATIONS[id];
    const rows = MODES.map(([mode, label, gm]) => {
      const now = result.times[id][mode];
      const ref = REFERENCE[id][mode];
      const diff = typeof now === 'number' ? signedMin(now - ref) : '–';
      return `<tr><th scope="row">${label}</th><td class="num">${min(now)}</td><td class="num">${min(ref)}</td><td class="num">${diff}</td>
        <td class="link"><a href="${esc(mapsUrl(place.address, dest, gm))}" target="_blank" rel="noopener"><span class="long">Google </span>Maps</a></td></tr>`;
    }).join('');
    $(`#detail-${id}`).innerHTML = `
      <h2>${esc(dest.label)}</h2>
      <table>
        <thead><tr><th>Mode</th><th class="num">New</th><th class="num">Today</th><th class="num">Difference</th><th><span class="visually-hidden">Open in Google Maps</span></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  }
}

function renderCottbus(result, place) {
  const cmp = compareCottbus(result.samples, REFERENCE.cottbus);
  const answered = result.samples.filter(s => typeof s.minutes === 'number').length;
  if (!result.samples.length) {
    setSignal('cottbus', 'none', { basis: 'All sample dates (until end of July 2027) have passed.' });
  } else if (!cmp) {
    setSignal('cottbus', 'none', { basis: 'The Cottbus lookups failed. Try again in a minute.' });
  } else if (cmp.coverage < COTTBUS.minCoverage) {
    setSignal('cottbus', 'none', { basis: `Incomplete: only ${answered} of ${result.samples.length} dates answered. Try again in a minute.` });
  } else {
    setSignal('cottbus', lightFor(cmp.deltaMin, THRESHOLDS.cottbus), {
      delta: deltaText(cmp.deltaMin),
      basis: `Average over ${cmp.n} weekdays until end of July: ${cmp.newAvg} min (today ${cmp.refAvg})`,
    });
  }

  // Group consecutive samples that share the same closure note.
  const groups = [];
  for (const s of result.samples) {
    const last = groups[groups.length - 1];
    if (last && last.note === s.note) last.items.push(s);
    else groups.push({ note: s.note, items: [s] });
  }
  const estTitle = `Estimated: train to Lübben plus ${COTTBUS.luebben.busMinutes} min for the replacement bus, whose times are not published yet`;
  const body = groups.map(g => `
    <tbody>
      ${g.note ? `<tr class="period-head"><th colspan="4" scope="rowgroup">${esc(g.note)}</th></tr>` : ''}
      ${g.items.map(s => {
        const ref = REFERENCE.cottbus[s.date];
        const now = s.minutes === null ? '–'
          : s.estimated ? `<span class="est" title="${esc(estTitle)}">≈${s.minutes} min</span>` : `${s.minutes} min`;
        const diff = typeof s.minutes === 'number' && typeof ref === 'number' ? signedMin(s.minutes - ref) : '–';
        const route = s.line ? `${s.line} from ${s.boardAt ?? 'Berlin'}` : '';
        return `<tr><th scope="row">${esc(fmtDay(s.date))}<span class="route">${esc(route)}</span></th>
          <td class="num">${now}</td><td class="num">${min(ref)}</td><td class="num">${diff}</td></tr>`;
      }).join('')}
    </tbody>`).join('');

  $('#detail-cottbus').innerHTML = `
    <h2>Cottbus Hbf, door to door</h2>
    <p class="sub">Fastest morning connection (leaving from ${COTTBUS.departure}) on sample weekdays, weighted by how long each closure lasts.
      <a href="${esc(mapsUrl(place.address, DESTINATIONS.cottbus, 'transit'))}" target="_blank" rel="noopener">Google Maps</a></p>
    <table class="cottbus">
      <thead><tr><th>Day and route</th><th class="num">New</th><th class="num">Today</th><th class="num">Difference</th></tr></thead>
      ${body}
    </table>`;
}

function renderErrors(list) {
  // Rate-limit failures come in bunches; say it once.
  const limited = list.some(e => e.includes('rate-limited'));
  const rest = list.filter(e => !e.includes('rate-limited'));
  errorsEl.innerHTML = [...(limited ? [RATE_LIMITED] : []), ...rest].map(e => `<li>${esc(e)}</li>`).join('');
}

async function run(query) {
  // The button stays usable: a new check simply replaces the running one.
  const id = guard.start();
  for (const s of ['work', 'hbf', 'cottbus']) setSignal(s, 'checking');
  setStatus('Looking up the address…');

  let place;
  try {
    place = await geocode(query);
  } catch (err) {
    if (!guard.isCurrent(id)) return;
    for (const s of ['work', 'hbf', 'cottbus']) setSignal(s, 'off');
    details.hidden = true;
    if (err instanceof NotFoundError && err.closest) {
      setStatus('Couldn’t find that address. Closest match: ', 'error');
      const use = document.createElement('button');
      use.type = 'button';
      use.textContent = err.closest;
      use.addEventListener('click', () => { input.value = err.closest; run(err.closest); });
      statusEl.append(use);
    } else {
      setStatus(err instanceof NotFoundError
        ? 'Couldn’t find that address in Berlin or Brandenburg. Try adding the postcode.'
        : err instanceof RateLimitError ? RATE_LIMITED
        : `The timetable service didn’t answer (${err.message}). Try again in a minute.`, 'error');
    }
    return;
  }
  if (!guard.isCurrent(id)) return;
  setStatus(`Checking: ${place.address}`);
  details.hidden = false;
  for (const el of ['#detail-work', '#detail-hbf', '#detail-cottbus']) $(el).innerHTML = '';
  renderErrors([]);

  const errors = [];
  const local = checkPlace(place).then(r => {
    if (!guard.isCurrent(id)) return;
    renderLocal(r, place);
    errors.push(...r.errors);
    renderErrors(errors);
  });
  const cottbus = checkCottbus(place).then(c => {
    if (!guard.isCurrent(id)) return;
    renderCottbus(c, place);
    errors.push(...c.errors);
    renderErrors(errors);
  });
  const settled = await Promise.allSettled([local, cottbus]);
  if (!guard.isCurrent(id)) return;
  setStatus(`Checked: ${place.address}`);
  settled.forEach((s, i) => {
    if (s.status === 'rejected') {
      const ids = i === 0 ? ['work', 'hbf'] : ['cottbus'];
      for (const d of ids) setSignal(d, 'none', { basis: String(s.reason?.message ?? s.reason) });
    }
  });
}

form.addEventListener('submit', e => {
  e.preventDefault();
  const q = input.value.trim();
  if (q) run(q);
});

$('#measured').textContent =
  `Today’s times were measured on ${new Date(`${REFERENCE.measured}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}. Work and Hbf: next working day at 08:30 (2027 timetable). Cottbus: fastest trip from ${COTTBUS.departure} on each sample day.`;
