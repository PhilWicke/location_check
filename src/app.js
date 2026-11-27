import { geocode, suggest, NotFoundError, RateLimitError } from './api.js';
import { checkPlace } from './check.js';
import { checkCottbus, compareCottbus } from './cottbus.js';
import { createRunGuard } from './latest.js';
import { berlinDate } from './time.js';
import { COTTBUS } from './config.js';
import { esc, destHtml, cottbusHtml, suggestionsHtml } from './render.js';
import { REFERENCE } from '../reference.js';

const $ = sel => document.querySelector(sel);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const form = $('#check');
const input = $('#address');
const list = $('#suggest');
const msg = $('#msg');
const statusEl = $('#status');
const results = $('#results');
const guard = createRunGuard();
const LOCAL = ['work', 'hbf'];

// ---- Theme switch: Auto (system), Light, Dark. The inline script in <head> applied it before paint. ----

const root = document.documentElement;
const themeRadio = $(`#th-${root.getAttribute('data-theme') || 'auto'}`);
if (themeRadio) themeRadio.checked = true;
$('#theme').addEventListener('change', e => {
  root.setAttribute('data-theme', e.target.value);
  try { localStorage.setItem('lc-theme', e.target.value); } catch { /* private mode: not remembered */ }
});

// ---- State and results ------------------------------------------------------------------------------

const S = { runId: 0, place: null, localPhase: null, local: null, cottbusPhase: null, cottbus: null };

const upcoming = () => {
  const today = berlinDate(new Date());
  return COTTBUS.samples.filter(s => s.date > today);
};

/** The current home's day-weighted Cottbus average over the dates still ahead. */
function refCottbusAvg() {
  const samples = upcoming().map(s => ({ date: s.date, days: s.days, minutes: REFERENCE.cottbus[s.date] ?? null }));
  return compareCottbus(samples, REFERENCE.cottbus)?.refAvg ?? null;
}

/** Cottbus verdict: { cmp } when the light can be lit, otherwise { problem }. */
function cottbusResult() {
  const samples = S.cottbus?.samples ?? [];
  if (!samples.length) return { problem: 'over' };
  const cmp = compareCottbus(samples, REFERENCE.cottbus);
  if (!cmp) return { problem: 'failed' };
  if (cmp.coverage < COTTBUS.minCoverage) return { problem: 'incomplete' };
  return { cmp };
}

function render() {
  if (!S.localPhase) { results.innerHTML = ''; return; }
  const local = LOCAL.map(id => destHtml(id, {
    phase: S.localPhase,
    times: S.local?.times?.[id] ?? null,
    ref: REFERENCE[id],
    failed: (S.local?.failures ?? []).filter(f => f.dest === id).map(f => f.mode),
  })).join('');
  const r = S.cottbusPhase === 'done' ? cottbusResult() : {};
  results.innerHTML = local + cottbusHtml({ phase: S.cottbusPhase, cmp: r.cmp ?? null, problem: r.problem ?? null, refAvg: refCottbusAvg() });
}

const setStatus = text => { statusEl.textContent = text; };
const say = html => { msg.innerHTML = html; };
const BUSY = 'The timetable service is busy. Wait a minute, then try again.';

function geocodeMessage(err) {
  if (err instanceof NotFoundError && err.closest) {
    return `No address found. <button class="retry" type="button" data-use="${esc(err.closest)}">Check ${esc(err.closest)}</button>`;
  }
  if (err instanceof NotFoundError) return 'No address found in Berlin or Brandenburg.';
  if (err instanceof RateLimitError) return `${BUSY} <button class="retry" type="button" data-again>Try again</button>`;
  return 'The timetable service did not answer. <button class="retry" type="button" data-again>Try again</button>';
}

// ---- A check ------------------------------------------------------------------------------------------

const allFailed = message => ({
  times: Object.fromEntries(LOCAL.map(id => [id, { transit: null, bike: null, walk: null }])),
  failures: LOCAL.flatMap(dest => ['transit', 'bike', 'walk'].map(mode => ({ dest, mode, message }))),
});

/** Check an address; `chosen` is a suggestion that already has coordinates. A new check replaces a running one. */
async function run(query, chosen = null) {
  closeSuggest();
  const id = guard.start();
  Object.assign(S, { runId: id, place: null, localPhase: 'checking', local: null, cottbusPhase: 'checking', cottbus: null });
  say('');
  render();
  setStatus(`Checking ${query}.`);

  let place = chosen;
  if (!place) {
    try {
      place = await geocode(query);
    } catch (err) {
      if (!guard.isCurrent(id)) return;
      Object.assign(S, { localPhase: null, cottbusPhase: null });
      render();
      say(geocodeMessage(err));
      setStatus(msg.textContent);
      return;
    }
    if (!guard.isCurrent(id)) return;
    if (input.value.trim() === query) input.value = place.address; // show what was matched
  }
  S.place = place;

  const local = checkPlace(place)
    .catch(err => allFailed(String(err?.message ?? err)))
    .then(r => {
      if (!guard.isCurrent(id)) return;
      Object.assign(S, { local: r, localPhase: 'done' });
      if (r.failures.some(f => /rate-limited/.test(f.message))) say(BUSY);
      render();
    });
  const cottbus = checkCottbus(place)
    .catch(() => ({ samples: upcoming().map(s => ({ date: s.date, days: s.days, minutes: null })) }))
    .then(c => {
      if (!guard.isCurrent(id)) return;
      Object.assign(S, { cottbus: c, cottbusPhase: 'done' });
      render();
    });
  await Promise.all([local, cottbus]);
  if (guard.isCurrent(id)) setStatus(`Checked ${place.address}.`);
}

/** Ask again only for the Work/Hbf lookups that failed, keep the rest. */
async function retryLocal() {
  const id = S.runId;
  const r = await checkPlace(S.place, { only: S.local.failures.map(f => [f.dest, f.mode]) });
  if (!guard.isCurrent(id)) return;
  for (const dest of LOCAL) {
    for (const [mode, v] of Object.entries(r.times[dest])) if (isNum(v)) S.local.times[dest][mode] = v;
  }
  S.local.failures = r.failures;
  say(r.failures.some(f => /rate-limited/.test(f.message)) ? BUSY : '');
  render();
}

/** Ask again only for the Cottbus dates that got no answer. */
async function retryCottbus() {
  const id = S.runId;
  const missing = new Set(S.cottbus.samples.filter(s => !isNum(s.minutes)).map(s => s.date));
  const c = await checkCottbus(S.place, { samples: COTTBUS.samples.filter(s => missing.has(s.date)) });
  if (!guard.isCurrent(id)) return;
  const byDate = Object.fromEntries(c.samples.map(s => [s.date, s]));
  S.cottbus.samples = S.cottbus.samples.map(s => (isNum(byDate[s.date]?.minutes) ? byDate[s.date] : s));
  render();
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
  if (b.dataset.use) { input.value = b.dataset.use; run(b.dataset.use); return; }
  if ('again' in b.dataset) { const q = input.value.trim(); if (q) run(q); return; }
  if (!b.dataset.retry || !S.place) return;
  b.disabled = true;
  b.textContent = 'Trying again';
  if (b.dataset.retry === 'local' && S.local) retryLocal();
  if (b.dataset.retry === 'cottbus' && S.cottbus) retryCottbus();
});

// ---- Address suggestions while typing --------------------------------------------------------------------

let items = [], active = -1, seq = 0, timer = 0;
const cache = new Map();

function showSuggest() {
  if (!items.length || document.activeElement !== input) { closeSuggest(); return; }
  list.innerHTML = suggestionsHtml(items, active);
  list.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  if (active >= 0) {
    input.setAttribute('aria-activedescendant', `sg-${active}`);
    $(`#sg-${active}`)?.scrollIntoView({ block: 'nearest' });
  } else input.removeAttribute('aria-activedescendant');
}

function closeSuggest() {
  seq++; // drop any answer still on its way
  clearTimeout(timer);
  items = [];
  active = -1;
  list.hidden = true;
  list.innerHTML = '';
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
}

function pick(i) {
  const p = items[i];
  if (!p) return;
  input.value = p.address;
  if (matchMedia('(pointer: coarse)').matches) input.blur(); // put the phone keyboard away so the results show
  run(p.address, p);
}

input.addEventListener('input', () => {
  const q = input.value.trim();
  clearTimeout(timer);
  if (q.length < 3) { closeSuggest(); return; }
  const my = ++seq;
  timer = setTimeout(async () => {
    const found = cache.get(q) ?? await suggest(q);
    cache.set(q, found);
    if (my !== seq) return;
    items = found;
    active = -1;
    showSuggest();
  }, 250);
});

input.addEventListener('keydown', e => {
  const n = items.length;
  if (e.key === 'ArrowDown' && n) { e.preventDefault(); active = (active + 1) % n; showSuggest(); }
  else if (e.key === 'ArrowUp' && n) { e.preventDefault(); active = active <= 0 ? n - 1 : active - 1; showSuggest(); }
  else if (e.key === 'Enter' && n && active >= 0) { e.preventDefault(); pick(active); }
  else if (e.key === 'Escape' && n) { e.preventDefault(); closeSuggest(); }
});

// pointerdown, not click: the field keeps focus, so the list does not close before the pick.
list.addEventListener('pointerdown', e => {
  const li = e.target.closest('li[data-i]');
  if (!li) return;
  e.preventDefault();
  pick(Number(li.dataset.i));
});
input.addEventListener('blur', () => closeSuggest());
