import { geocode, NotFoundError, RateLimitError } from './api.js';
import { checkPlace } from './check.js';
import { checkCottbus, compareCottbus } from './cottbus.js';
import { commute, lightFor, quickest } from './lights.js';
import { createRunGuard } from './latest.js';
import { berlinDate } from './time.js';
import { DESTINATIONS, THRESHOLDS, COTTBUS, LOCAL_DEPARTURE } from './config.js';
import { axisMax, cottbusSpans, timelineGeometry, timelineSvg } from './viz.js';
import { VERDICT, MODE, commuteFact, cottbusFact, homeFact, listJoin } from './words.js';
import {
  esc, summaryHtml, noticeHtml, localSectionHtml, cottbusSectionHtml, readoutHtml, tableHtml, PERIOD_LABELS,
} from './render.js';
import { REFERENCE } from '../reference.js';

const $ = (sel, root = document) => root.querySelector(sel);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const form = $('#check');
const input = $('#address');
const statusEl = $('#status');
const guard = createRunGuard();
const LOCAL = ['work', 'hbf'];

// ---- Theme switch: Auto (system), Light, Dark. The inline script in <head> applied it before paint. ----

const root = document.documentElement;
const savedTheme = root.getAttribute('data-theme') || 'auto';
const themeRadio = $(`#th-${savedTheme}`);
if (themeRadio) themeRadio.checked = true;
$('#theme').addEventListener('change', e => {
  const v = e.target.value;
  root.setAttribute('data-theme', v);
  try { localStorage.setItem('lc-theme', v); } catch { /* private mode: the choice just isn't remembered */ }
});

// ---- State ----------------------------------------------------------------------------------------

const S = {
  query: '',
  place: null,
  notice: '',            // a message above the summary (address not found, service busy, missing times)
  localPhase: 'before',  // 'before' | 'checking' | 'done'
  local: null,           // { times, failures }
  cottbusPhase: 'before',
  cottbus: null,         // { samples, errors }
  selected: 0,           // Cottbus date shown under the chart
  runId: 0,              // the check the current results belong to
};

const SPANS = cottbusSpans(COTTBUS.samples, COTTBUS.window.from);
const SAMPLE = Object.fromEntries(COTTBUS.samples.map(s => [s.date, s]));
const upcomingSpans = () => {
  const today = berlinDate(new Date());
  return SPANS.filter(s => s.date > today);
};

/** One row per upcoming sample date: current home, new address (if checked), estimate flag, train. */
function cottbusRows() {
  const byDate = Object.fromEntries((S.cottbus?.samples ?? []).map(s => [s.date, s]));
  return upcomingSpans().map(sp => {
    const n = byDate[sp.date];
    return {
      ...sp,
      ref: REFERENCE.cottbus[sp.date] ?? null,
      minutes: n?.minutes ?? null,
      line: n?.line ?? null,
      boardAt: n?.boardAt ?? null,
      estimated: SAMPLE[sp.date]?.override === 'luebben',
      note: SAMPLE[sp.date]?.note ?? null,
    };
  });
}

function refCottbusAvg() {
  const rows = cottbusRows();
  return compareCottbus(rows.map(r => ({ ...r, minutes: r.ref })), REFERENCE.cottbus)?.refAvg ?? null;
}

/** Cottbus verdict: { cmp } when the light can be lit, otherwise { problem, answered, total }. */
function cottbusResult() {
  const samples = S.cottbus?.samples ?? [];
  const total = samples.length;
  const answered = samples.filter(s => isNum(s.minutes)).length;
  if (!total) return { problem: 'over', answered, total };
  const cmp = compareCottbus(samples, REFERENCE.cottbus);
  if (!cmp) return { problem: 'failed', answered, total };
  if (cmp.coverage < COTTBUS.minCoverage) return { problem: 'incomplete', answered, total };
  return { cmp, answered, total };
}

// ---- Rendering --------------------------------------------------------------------------------------

function sharedAxisMax() {
  const values = [], pinned = [];
  for (const id of LOCAL) {
    const ref = REFERENCE[id];
    values.push(ref.transit, ref.bike, ref.walk);
    const times = S.localPhase === 'done' ? S.local?.times?.[id] : null;
    const c = times ? commute(times, ref) : null;
    if (times) values.push(times.transit, times.bike, times.walk);
    if (c) pinned.push(c.newMin, c.refMin);
    else pinned.push(quickest(ref).minutes);
  }
  return axisMax(values, pinned);
}

function summaryItems() {
  const items = LOCAL.map(id => {
    const ref = REFERENCE[id];
    const home = homeFact(quickest(ref));
    if (S.localPhase === 'checking') return { id, busy: true, word: 'Checking', fact: home };
    if (S.localPhase !== 'done') return { id, light: null, word: 'Not checked yet', fact: home };
    const c = commute(S.local.times[id], ref);
    if (!c) return { id, light: null, word: 'No result', fact: 'Public transport and bike both failed for the new address.' };
    const light = lightFor(c.deltaMin, THRESHOLDS[id]);
    return { id, light, word: VERDICT[light], fact: commuteFact(c) };
  });
  const avg = refCottbusAvg();
  const home = isNum(avg) ? homeFact({ minutes: avg }, 'cottbus') : '';
  if (S.cottbusPhase === 'checking') items.push({ id: 'cottbus', busy: true, word: 'Checking', fact: home });
  else if (S.cottbusPhase !== 'done') items.push({ id: 'cottbus', light: null, word: 'Not checked yet', fact: home });
  else {
    const r = cottbusResult();
    if (r.cmp) {
      const light = lightFor(r.cmp.deltaMin, THRESHOLDS.cottbus);
      items.push({ id: 'cottbus', light, word: VERDICT[light], fact: cottbusFact(r.cmp) });
    } else {
      const why = { over: 'All sample dates have passed.', failed: 'No Cottbus date answered.', incomplete: `Only ${r.answered} of ${r.total} dates answered.` }[r.problem];
      items.push({ id: 'cottbus', light: null, word: r.problem === 'incomplete' ? 'Incomplete' : 'No result', fact: why });
    }
  }
  return items;
}

function renderHead() {
  let head;
  const nDates = upcomingSpans().length;
  const busy = S.localPhase === 'checking' || S.cottbusPhase === 'checking';
  const working = `Looking up 6 routes to Work and Berlin Hbf, and trips to Cottbus on ${nDates} dates. This usually takes 5 to 15 seconds.`;
  if (S.place) {
    // A notice about missing times belongs to this address, so it follows its name.
    $('#head').innerHTML = `<h2 class="res-title sc" id="res-t">${esc(S.place.address)}</h2>
      <p class="res-sub">Matched from what you typed: “${esc(S.query)}”. Each light compares this address with the current home.${busy ? ` ${working}` : ''}</p>
      ${S.notice}${summaryHtml(summaryItems())}`;
    return;
  } else if (busy) {
    head = `<h2 class="res-title sc" id="res-t">Checking “${esc(S.query)}”</h2><p class="res-sub">Looking up the address.</p>`;
  } else {
    head = `<h2 class="res-title sc" id="res-t">The current home, for comparison</h2>
      <p class="res-sub">Type a flat's address above. Its times will appear next to these, with one light per destination.</p>`;
  }
  $('#head').innerHTML = `${S.notice}${head}${summaryHtml(summaryItems())}`;
}

function renderLocal(grow = false) {
  const max = sharedAxisMax();
  for (const id of LOCAL) {
    const done = S.localPhase === 'done';
    $(`#slot-${id}`).innerHTML = localSectionHtml(id, {
      phase: S.localPhase,
      times: done ? S.local.times[id] : null,
      failed: done ? S.local.failures.filter(f => f.dest === id).map(f => f.mode) : [],
      ref: REFERENCE[id],
      origin: S.place?.address ?? '',
      max,
      grow,
    });
  }
}

function renderCottbus(grow = false) {
  const rows = cottbusRows();
  const r = S.cottbusPhase === 'done' ? cottbusResult() : {};
  $('#slot-cottbus').innerHTML = cottbusSectionHtml({
    phase: S.cottbusPhase, rows, cmp: r.cmp ?? null, problem: r.problem ?? null,
    answered: r.answered ?? 0, total: r.total ?? 0, refAvg: refCottbusAvg(), grow,
  });
  S.selected = Math.min(S.selected, Math.max(0, rows.length - 1));
  drawTimeline();
  renderReadout();
  const slot = $('#sec-cottbus .table-slot');
  if (slot) slot.innerHTML = tableHtml(rows, { origin: S.place?.address ?? '' });
  wireTimeline();
}

function renderAll() {
  renderHead();
  renderLocal();
  renderCottbus();
}

// ---- Cottbus chart: tap, point or use the arrow keys; the panel below shows the chosen date ----------

let drawnWidth = 0;

function drawTimeline() {
  const el = $('#sec-cottbus .tl');
  if (!el) return;
  const rows = cottbusRows();
  if (!rows.length) { el.innerHTML = ''; return; }
  drawnWidth = el.clientWidth;
  const g = timelineGeometry(rows, { width: drawnWidth, window: COTTBUS.window, periods: COTTBUS.periods, labels: PERIOD_LABELS });
  el.innerHTML = timelineSvg(g, { selected: S.selected });
}

function renderReadout() {
  const el = $('#sec-cottbus .readout');
  const row = cottbusRows()[S.selected];
  if (!el || !row) return;
  const checked = S.cottbusPhase === 'done' && Boolean(S.place);
  el.innerHTML = readoutHtml(row, { origin: S.place?.address ?? null, checked });
}

function select(i) {
  const n = cottbusRows().length;
  const next = Math.max(0, Math.min(n - 1, i));
  if (next === S.selected) return;
  S.selected = next;
  drawTimeline();
  renderReadout();
}

function wireTimeline() {
  const el = $('#sec-cottbus .tl');
  if (!el) return;
  // A finger keeps its pointer captured on the first rect, so read what is under it instead of e.target.
  const pick = e => {
    const under = document.elementFromPoint(e.clientX, e.clientY) ?? e.target;
    const hit = under.closest?.('.hit');
    if (hit) select(Number(hit.dataset.i));
  };
  el.addEventListener('pointerdown', pick);
  el.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons || e.pressure > 0) pick(e); });
  el.addEventListener('keydown', e => {
    const last = cottbusRows().length - 1;
    const to = { ArrowRight: S.selected + 1, ArrowLeft: S.selected - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    select(to);
  });
}

// ---- Notices ------------------------------------------------------------------------------------

const RATE_LIMITED = 'The timetable service answers a limited number of requests per minute. Wait about a minute before trying again.';

function localNotice() {
  const failures = S.local?.failures ?? [];
  if (!failures.length) return '';
  const modes = [...new Set(failures.map(f => f.mode))];
  const title = modes.length === 1 ? `${MODE[modes[0]].name} times are missing` : 'Some times are missing';
  const what = listJoin(failures.map(f => `${MODE[f.mode].lower} to ${DESTINATIONS[f.dest].label}`));
  // What the missing times do to each light, one sentence per effect ("The Work and Berlin Hbf lights ...").
  // Key: null = light not lit, otherwise the one mode it compares.
  const byEffect = new Map();
  for (const id of LOCAL) {
    const c = commute(S.local.times[id], REFERENCE[id]);
    if (c && c.basis === 'best') continue;
    const key = c ? c.basis : null;
    byEffect.set(key, [...(byEffect.get(key) ?? []), DESTINATIONS[id].label]);
  }
  const effects = [...byEffect].map(([mode, names]) => {
    const many = names.length > 1;
    const verb = mode === null ? `${many ? 'are' : 'is'} not lit` : `${many ? 'compare' : 'compares'} ${MODE[mode].lower} only`;
    return `The ${listJoin(names)} ${many ? 'lights' : 'light'} ${verb}.`;
  });
  const limited = failures.some(f => /rate-limited/.test(f.message));
  const body = `<p>No answer for ${esc(what)}.${limited ? ` ${RATE_LIMITED}` : ''} ${esc(effects.join(' '))}</p>`;
  const label = modes.length === 1 ? `Try ${MODE[modes[0]].lower} again` : 'Try again';
  return noticeHtml({ title, body, actions: [{ label, attrs: 'data-retry="local"' }] });
}

function geocodeNotice(err, query) {
  if (err instanceof NotFoundError && err.closest) {
    return noticeHtml({
      role: 'alert',
      title: `No address found for “${query}”`,
      body: `<p>The closest match in Berlin and Brandenburg is <b>${esc(err.closest)}</b>.</p>`,
      actions: [{ label: `Check ${err.closest}`, attrs: `data-use="${esc(err.closest)}"` }],
      after: '<p class="hint">Or change the address above. Street name and house number work best.</p>',
    });
  }
  if (err instanceof NotFoundError) {
    return noticeHtml({
      role: 'alert',
      title: `No address found for “${query}”`,
      body: '<p>Nothing matched in Berlin or Brandenburg. Check the spelling or add the postcode. Street name and house number work best.</p>',
    });
  }
  if (err instanceof RateLimitError) {
    return noticeHtml({
      role: 'alert',
      title: 'The timetable service is busy',
      body: '<p>It answers a limited number of requests per minute, and that limit was reached. Wait about a minute, then check again.</p>',
      actions: [{ label: 'Check again', attrs: 'data-again' }],
    });
  }
  return noticeHtml({
    role: 'alert',
    title: 'The timetable service did not answer',
    body: `<p>${esc(err?.message ?? String(err))}. Try again in a minute.</p>`,
    actions: [{ label: 'Check again', attrs: 'data-again' }],
  });
}

// ---- A check -------------------------------------------------------------------------------------

function setStatus(text) { statusEl.textContent = text; }

function statusSummary() {
  return summaryItems().map(it => `${DESTINATIONS[it.id].label}: ${it.word.toLowerCase()}.`).join(' ');
}

const allFailed = message => ({
  times: Object.fromEntries(LOCAL.map(id => [id, { transit: null, bike: null, walk: null }])),
  failures: LOCAL.flatMap(dest => ['transit', 'bike', 'walk'].map(mode => ({ dest, mode, message }))),
});

async function run(query) {
  // The button stays usable: a new check simply replaces the running one.
  const id = guard.start();
  Object.assign(S, { runId: id, query, place: null, notice: '', localPhase: 'checking', local: null, cottbusPhase: 'checking', cottbus: null, selected: 0 });
  renderAll();
  setStatus(`Checking ${query}.`);

  let place;
  try {
    place = await geocode(query);
  } catch (err) {
    if (!guard.isCurrent(id)) return;
    Object.assign(S, { localPhase: 'before', cottbusPhase: 'before', notice: geocodeNotice(err, query) });
    renderAll();
    setStatus(err instanceof NotFoundError ? `No address found for ${query}.` : 'The timetable service did not answer.');
    return;
  }
  if (!guard.isCurrent(id)) return;
  S.place = place;
  renderHead();
  renderLocal();
  renderCottbus();

  const local = checkPlace(place)
    .catch(err => allFailed(String(err?.message ?? err)))
    .then(r => {
      if (!guard.isCurrent(id)) return;
      Object.assign(S, { local: r, localPhase: 'done' });
      S.notice = localNotice();
      renderLocal(true);
      renderHead();
    });
  const cottbus = checkCottbus(place)
    .catch(err => ({ samples: upcomingSpans().map(s => ({ date: s.date, days: s.days, minutes: null })), errors: [String(err?.message ?? err)] }))
    .then(c => {
      if (!guard.isCurrent(id)) return;
      Object.assign(S, { cottbus: c, cottbusPhase: 'done' });
      renderCottbus(true);
      renderHead();
    });
  await Promise.all([local, cottbus]);
  if (!guard.isCurrent(id)) return;
  setStatus(`Checked ${place.address}. ${statusSummary()}`);
}

/** Ask again only for the Work/Hbf lookups that failed, keep the rest. */
async function retryLocal(button) {
  const id = S.runId; // a new check makes this retry stale; the running check stays current
  const only = S.local.failures.map(f => [f.dest, f.mode]);
  disableRetry(button);
  setStatus('Trying the missing times again.');
  const r = await checkPlace(S.place, { only });
  if (!guard.isCurrent(id)) return;
  for (const dest of LOCAL) {
    for (const [mode, v] of Object.entries(r.times[dest])) if (isNum(v)) S.local.times[dest][mode] = v;
  }
  S.local.failures = r.failures;
  S.notice = localNotice();
  renderLocal(true);
  renderHead();
  setStatus(r.failures.length ? 'Some times are still missing.' : `All times are in. ${statusSummary()}`);
}

/** Ask again only for the Cottbus dates that got no answer. */
async function retryCottbus(button) {
  const id = S.runId;
  const missing = new Set(S.cottbus.samples.filter(s => !isNum(s.minutes)).map(s => s.date));
  disableRetry(button);
  setStatus('Trying the missing Cottbus dates again.');
  const c = await checkCottbus(S.place, { samples: COTTBUS.samples.filter(s => missing.has(s.date)) });
  if (!guard.isCurrent(id)) return;
  const byDate = Object.fromEntries(c.samples.map(s => [s.date, s]));
  S.cottbus.samples = S.cottbus.samples.map(s => (isNum(byDate[s.date]?.minutes) ? byDate[s.date] : s));
  renderCottbus(true);
  renderHead();
  setStatus(statusSummary());
}

function disableRetry(button) {
  document.querySelectorAll(`[data-retry="${button.dataset.retry}"]`).forEach(b => { b.disabled = true; b.textContent = 'Trying again'; });
}

form.addEventListener('submit', e => {
  e.preventDefault();
  const q = input.value.trim();
  if (q) run(q);
  else input.focus();
});

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.use) { input.value = b.dataset.use; run(b.dataset.use); }
  else if ('again' in b.dataset) run(S.query || input.value.trim());
  else if (b.dataset.retry === 'local' && S.place && S.local) retryLocal(b);
  else if (b.dataset.retry === 'cottbus' && S.place && S.cottbus) retryCottbus(b);
});

// The chart is drawn at its real pixel width (12 px text at any size), so redraw when the width changes.
let frame = 0;
new ResizeObserver(() => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const el = $('#sec-cottbus .tl');
    if (el && el.clientWidth !== drawnWidth) drawTimeline();
  });
}).observe($('main'));

// ---- First paint: the current home's times as context --------------------------------------------

renderAll();
const firstDay = new Date(`${LOCAL_DEPARTURE.notBefore}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(',', '');
const measured = new Date(`${REFERENCE.measured}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
$('#measured').textContent = 'All times are door to door, in minutes. '
  + `Work and Berlin Hbf: public transport is the fastest connection leaving at ${LOCAL_DEPARTURE.time} or later on ${firstDay}, the first working day of the 2027 timetable, or on the next working day once that date has passed (VBB planner). Bike and walking are OpenStreetMap routes. `
  + `Cottbus: the fastest public transport trip leaving at ${COTTBUS.departure} or later on each sample date. `
  + `The current home's times were looked up on ${measured} for the same departures.`;
