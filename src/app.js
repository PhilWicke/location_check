import { geocode, NotFoundError, RateLimitError } from './api.js';
import { checkPlace } from './check.js';
import { checkCottbus, compareCottbus } from './cottbus.js';
import { commute, lightFor } from './lights.js';
import { createRunGuard } from './latest.js';
import { berlinDate } from './time.js';
import { DESTINATIONS, THRESHOLDS, COTTBUS } from './config.js';
import { rulerScale, rulerSvg, summarySentence, timelineGeometry, timelineSvg } from './viz.js';
import { REFERENCE } from '../reference.js';

const $ = (sel, root = document) => root.querySelector(sel);
const form = $('#check');
const input = $('#address');
const statusEl = $('#status');
const summaryEl = $('#summary');
const errorsEl = $('#errors');
const guard = createRunGuard();

const IDS = ['work', 'hbf', 'cottbus'];
const VERDICT = { green: 'About the same or better', yellow: 'A bit further', red: 'Much further', none: 'No result' };
const RATE_LIMITED = 'The free timetable service only answers a few checks per minute. Wait a minute, then check again.';
const MODES = [
  ['transit', 'Public transport', 'transit'],
  ['bike', 'Bike', 'bicycling'],
  ['walk', 'Walking', 'walking'],
];
const RULER_H = { work: 46, hbf: 40, cottbus: 36 };

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const signed = d => (d === 0 ? '±0' : `${d > 0 ? '+' : '−'}${Math.abs(d)}`);
const num = v => typeof v === 'number';
const dayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtDay = date => dayFmt.format(new Date(`${date}T12:00:00Z`));

function mapsUrl(origin, dest, travelmode) {
  const q = new URLSearchParams({ api: '1', origin, destination: dest.mapsQuery, travelmode });
  return `https://www.google.com/maps/dir/?${q}`;
}

// ---- Reference values (current home) -------------------------------------------------------

const refCommute = id => Math.min(REFERENCE[id].transit, REFERENCE[id].bike);
const upcoming = () => {
  const today = berlinDate(new Date());
  return COTTBUS.samples.filter(s => s.date > today);
};
function refCottbusAvg() {
  const ss = upcoming().map(s => ({ ...s, minutes: REFERENCE.cottbus[s.date] }));
  return compareCottbus(ss, REFERENCE.cottbus)?.refAvg ?? null;
}

// ---- Destination rows ----------------------------------------------------------------------

const view = { work: null, hbf: null, cottbus: null, timeline: null };

function drawRuler(id) {
  const v = view[id];
  const slot = $(`#dest-${id} .ruler-slot`);
  if (!v || !num(v.today)) { slot.innerHTML = ''; return; }
  const width = Math.max(200, Math.floor(slot.clientWidth));
  const t = THRESHOLDS[id];
  slot.innerHTML = rulerSvg({
    today: v.today, now: v.now, scale: rulerScale(v.today, v.now, t), thresholds: t,
    state: v.state, width, height: RULER_H[id], label: v.label,
  });
}

function setDest(id, { state, now = null, today = null, deltaMin = null, basis = '', fresh = false }) {
  const sec = $(`#dest-${id}`);
  const name = DESTINATIONS[id].label;
  sec.dataset.state = state;
  $('.now', sec).textContent = num(now) ? `${now} min` : '–';
  $('.vs', sec).textContent = !num(today) ? ''
    : num(deltaMin) ? `today ${today} min, ${signed(deltaMin)}` : `today ${today} min`;
  $('.verdict', sec).textContent = state === 'checking' ? 'Checking…'
    : VERDICT[state] ?? (state === 'off' ? 'Type an address above' : '');
  $('.basis', sec).textContent = basis;

  const label = num(now)
    ? `${name}: new ${now} min, today ${today} min, ${deltaMin === 0 ? 'the same' : `${Math.abs(deltaMin)} min ${deltaMin > 0 ? 'longer' : 'shorter'}`}. ${VERDICT[state] ?? ''}.`
    : `${name}: today ${today} min.`;
  view[id] = { today, now, state, label };
  drawRuler(id);
  if (fresh) {
    sec.classList.remove('fresh');
    void sec.offsetWidth; // restart the slide animation
    sec.classList.add('fresh');
  }
}

function homeLine(id) {
  const r = REFERENCE[id];
  return `Current home: ${r.transit} min by public transport, ${r.bike} by bike, ${r.walk} on foot.`;
}

function resetDests(state = 'off') {
  setDest('work', { state, today: refCommute('work'), basis: homeLine('work') });
  setDest('hbf', { state, today: refCommute('hbf'), basis: homeLine('hbf') });
  const avg = refCottbusAvg();
  setDest('cottbus', { state, today: avg, basis: num(avg) ? `Current home: about ${avg} min on average until the end of July.` : '' });
  for (const id of IDS) $(`#dest-${id} .modes`).innerHTML = '';
  $('#dest-cottbus .timeline-block').hidden = true;
  view.timeline = null;
}

function basisText(c) {
  if (c.basis === 'bike') return 'Bike only: the public transport lookup failed.';
  if (c.basis === 'transit') return 'Public transport only: the bike lookup failed.';
  return 'Faster of public transport and bike.';
}

const deltas = { work: null, hbf: null, cottbus: null };
const renderSummary = () => { summaryEl.textContent = summarySentence(deltas); };

function renderLocal(result, place) {
  for (const id of ['work', 'hbf']) {
    const c = commute(result.times[id], REFERENCE[id]);
    deltas[id] = c ? c.deltaMin : null;
    if (!c) setDest(id, { state: 'none', today: refCommute(id), basis: 'Public transport and bike lookups both failed.' });
    else setDest(id, { state: lightFor(c.deltaMin, THRESHOLDS[id]), now: c.newMin, today: c.refMin, deltaMin: c.deltaMin, basis: basisText(c), fresh: true });

    const dest = DESTINATIONS[id];
    $(`#dest-${id} .modes`).innerHTML = MODES.map(([mode, label, gm]) => {
      const now = result.times[id][mode], ref = REFERENCE[id][mode];
      const val = num(now) ? `${ref} → ${now} min<span class="d">(${signed(now - ref)})</span>` : `${ref} → no result`;
      return `<li><span class="m">${label}</span>${val}<a href="${esc(mapsUrl(place.address, dest, gm))}" target="_blank" rel="noopener">Maps</a></li>`;
    }).join('');
  }
  renderSummary();
}

// ---- Cottbus -------------------------------------------------------------------------------

function renderCottbus(result, place) {
  const cmp = compareCottbus(result.samples, REFERENCE.cottbus);
  const answered = result.samples.filter(s => num(s.minutes)).length;
  const avg = refCottbusAvg();
  deltas.cottbus = null;
  if (!result.samples.length) {
    setDest('cottbus', { state: 'none', today: avg, basis: 'All sample dates (until the end of July 2027) have passed.' });
  } else if (!cmp) {
    setDest('cottbus', { state: 'none', today: avg, basis: 'The Cottbus lookups failed. Try again in a minute.' });
  } else if (cmp.coverage < COTTBUS.minCoverage) {
    setDest('cottbus', { state: 'none', today: cmp.refAvg, basis: `Incomplete: only ${answered} of ${result.samples.length} dates answered. Try again in a minute.` });
  } else {
    deltas.cottbus = cmp.deltaMin;
    setDest('cottbus', {
      state: lightFor(cmp.deltaMin, THRESHOLDS.cottbus), now: cmp.newAvg, today: cmp.refAvg, deltaMin: cmp.deltaMin, fresh: true,
      basis: `Average of the fastest morning trip on ${cmp.n} weekdays until the end of July, weighted by how long each period lasts.`,
    });
  }
  renderSummary();

  $('#dest-cottbus .modes').innerHTML = `<li><span class="m">Public transport, door to door</span>`
    + `<a href="${esc(mapsUrl(place.address, DESTINATIONS.cottbus, 'transit'))}" target="_blank" rel="noopener">Maps</a></li>`;
  view.timeline = { samples: result.samples, place };
  $('#dest-cottbus .timeline-block').hidden = false;
  drawTimeline();
  $('#dest-cottbus .table-slot').innerHTML = cottbusTable(result.samples);
}

function drawTimeline() {
  if (!view.timeline) return;
  const { samples } = view.timeline;
  const slot = $('#dest-cottbus .timeline-slot');
  const width = Math.max(260, Math.floor(slot.clientWidth));
  const height = width < 480 ? 150 : 170;
  const g = timelineGeometry(samples, REFERENCE.cottbus, { width, height, window: COTTBUS.window, periods: COTTBUS.periods });
  const pointLabels = samples.map(s => `${fmtDay(s.date)}: new ${num(s.minutes) ? `${s.minutes} min` : 'no result'}, today ${REFERENCE.cottbus[s.date] ?? '–'} min`);
  slot.innerHTML = timelineSvg(g, {
    width, height, pointLabels,
    label: 'Door-to-door trip to Cottbus on sample weekdays from December to July, new address against current home',
  });

  const tip = $('#dest-cottbus .tip');
  const show = i => {
    const s = samples[i], p = g.points[i], ref = REFERENCE.cottbus[s.date];
    const nowTxt = num(s.minutes) ? `${s.estimated ? '≈' : ''}${s.minutes} min` : 'no result';
    const diff = num(s.minutes) && num(ref) ? ` (${signed(s.minutes - ref)})` : '';
    const route = s.line ? `${s.line} from ${s.boardAt ?? 'Berlin'}` : '';
    tip.innerHTML = `<b>${esc(fmtDay(s.date))}</b><br>New ${esc(nowTxt)}, today ${esc(ref ?? '–')} min${esc(diff)}`
      + (route ? `<br>${esc(route)}` : '') + (s.note ? `<br><span class="t-note">${esc(s.note)}</span>` : '');
    const top = Math.min(...[p.yNew, p.yRef].filter(num));
    tip.style.left = `${Math.min(Math.max(p.x, 120), width - 120)}px`;
    tip.style.top = `${top}px`;
    tip.hidden = false;
    slot.querySelectorAll('.pt').forEach(el => el.classList.toggle('on', Number(el.dataset.i) === i));
  };
  const hide = () => {
    tip.hidden = true;
    slot.querySelectorAll('.pt.on').forEach(el => el.classList.remove('on'));
  };
  slot.querySelectorAll('.pt').forEach(el => {
    const i = Number(el.dataset.i);
    el.addEventListener('pointerenter', () => show(i));
    el.addEventListener('pointerdown', () => show(i));
    el.addEventListener('focus', () => show(i));
    el.addEventListener('pointerleave', hide);
    el.addEventListener('blur', hide);
  });
}

function cottbusTable(samples) {
  const groups = [];
  for (const s of samples) {
    const last = groups[groups.length - 1];
    if (last && last.note === s.note) last.items.push(s);
    else groups.push({ note: s.note, items: [s] });
  }
  const body = groups.map(g => `
    <tbody>
      ${g.note ? `<tr class="period-head"><th colspan="4" scope="rowgroup">${esc(g.note)}</th></tr>` : ''}
      ${g.items.map(s => {
        const ref = REFERENCE.cottbus[s.date];
        const now = num(s.minutes) ? `${s.estimated ? '≈' : ''}${s.minutes} min` : '–';
        const diff = num(s.minutes) && num(ref) ? signed(s.minutes - ref) : '–';
        const route = s.line ? `${s.line} from ${s.boardAt ?? 'Berlin'}` : '';
        return `<tr><th scope="row">${esc(fmtDay(s.date))}<span class="route">${esc(route)}</span></th>
          <td class="num">${esc(now)}</td><td class="num">${num(ref) ? `${ref} min` : '–'}</td><td class="num">${esc(diff)}</td></tr>`;
      }).join('')}
    </tbody>`).join('');
  return `<table><thead><tr><th>Day and route</th><th class="num">New</th><th class="num">Today</th><th class="num">Difference</th></tr></thead>${body}</table>`;
}

// ---- Errors and status ---------------------------------------------------------------------

function setStatus(text, kind = '') {
  statusEl.textContent = text;
  statusEl.dataset.kind = kind;
}

function renderErrors(list) {
  const limited = list.some(e => e.includes('rate-limited'));
  const rest = list.filter(e => !e.includes('rate-limited'));
  errorsEl.innerHTML = [...(limited ? [RATE_LIMITED] : []), ...rest].map(e => `<li>${esc(e)}</li>`).join('');
}

// ---- A check -------------------------------------------------------------------------------

async function run(query) {
  // The button stays usable: a new check simply replaces the running one.
  const id = guard.start();
  Object.assign(deltas, { work: null, hbf: null, cottbus: null });
  summaryEl.textContent = '';
  renderErrors([]);
  resetDests('checking');
  setStatus('Looking up the address…');

  let place;
  try {
    place = await geocode(query);
  } catch (err) {
    if (!guard.isCurrent(id)) return;
    resetDests('off');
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
    if (s.status !== 'rejected') return;
    const ids = i === 0 ? ['work', 'hbf'] : ['cottbus'];
    for (const d of ids) setDest(d, { state: 'none', today: view[d]?.today, basis: String(s.reason?.message ?? s.reason) });
  });
}

form.addEventListener('submit', e => {
  e.preventDefault();
  const q = input.value.trim();
  if (q) run(q);
});

// Rulers and timeline are drawn at real pixel width, so redraw when the layout changes.
// Only width matters; height changes (results appearing) must not restart the slide animation.
let frame = 0, lastWidth = 0;
new ResizeObserver(([entry]) => {
  const w = Math.round(entry.contentRect.width);
  if (w === lastWidth) return;
  lastWidth = w;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    IDS.forEach(id => $(`#dest-${id}`).classList.remove('fresh'));
    IDS.forEach(drawRuler);
    drawTimeline();
  });
}).observe($('main'));

resetDests('off');
$('#measured').textContent =
  `Today’s times were measured on ${new Date(`${REFERENCE.measured}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}. Work and Hbf: next working day at 08:30 (2027 timetable). Cottbus: fastest trip from ${COTTBUS.departure} on each sample day.`;
