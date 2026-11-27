// HTML for the results and the suggestion list. Pure functions: data in, markup out, no DOM access.

import { DESTINATIONS, THRESHOLDS } from './config.js';
import { commute, lightFor } from './lights.js';
import { mins, deltaWords, totals, MODE } from './words.js';

const isNum = v => typeof v === 'number' && Number.isFinite(v);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const LAMP_LABEL = { red: 'Red light', yellow: 'Yellow light', green: 'Green light', busy: 'Checking', off: 'No light' };

/** Three-lamp housing. light: 'red' | 'yellow' | 'green' | 'busy' | null (unlit). mini: the small one on each row. */
export function lampHtml(light, { mini = false } = {}) {
  const l = light ?? 'off';
  const name = mini && l === 'off' ? 'aria-hidden="true"' : `role="img" aria-label="${LAMP_LABEL[l]}"`;
  return `<span class="lamp${mini ? ' mini' : ''}" data-light="${l}" ${name}>`
    + '<i class="l-r"></i><i class="l-y"></i><i class="l-g"></i></span>';
}

/** One way of travel: its own light, name, difference, totals. state: 'ok' | 'checking' | 'missing' | 'over'. */
function rowHtml(id, mode, state, n, ref) {
  const known = isNum(ref);
  let delta, tot, light = null;
  if (state === 'ok') { delta = deltaWords(n - ref); tot = totals(n, ref); light = lightFor(n - ref, THRESHOLDS[id]); }
  else {
    delta = { checking: 'checking', missing: 'no answer', over: 'no dates left' }[state];
    tot = known ? `now ${mins(ref)}` : '';
  }
  const cls = state === 'ok' ? (n - ref > 0 ? ' up' : ' down') : ' wait';
  return `<div class="row"><dt>${lampHtml(light, { mini: true })}<span>${MODE[mode]}</span></dt>`
    + `<dd class="delta${cls}">${delta}</dd><dd class="tot">${tot}</dd></div>`;
}

function blockHtml(id, light, rows, { sub = '', retry = '' } = {}) {
  const name = esc(DESTINATIONS[id].label) + (sub ? ` <small>${sub}</small>` : '');
  return `<section class="dest" id="d-${id}" aria-labelledby="h-${id}">
    <h2 class="d-name" id="h-${id}">${lampHtml(light)}<span>${name}</span></h2>
    <dl class="modes">${rows.join('')}</dl>
    ${retry ? `<button class="retry" type="button" data-retry="${retry}">Try again</button>` : ''}
  </section>`;
}

/** Work or Berlin Hbf. phase: 'checking' | 'done'. failed: modes that got no answer. */
export function destHtml(id, { phase, times = null, ref, failed = [] }) {
  const done = phase === 'done' && times;
  const missing = m => done && (!isNum(times[m]) || failed.includes(m));
  const c = done ? commute(times, ref) : null;
  const light = phase === 'checking' ? 'busy' : c ? lightFor(c.deltaMin, THRESHOLDS[id]) : null;
  const rows = ['transit', 'bike', 'walk'].map(m => {
    if (!done) return rowHtml(id, m, 'checking', null, ref[m]);
    if (missing(m)) return rowHtml(id, m, 'missing', null, ref[m]);
    return rowHtml(id, m, 'ok', times[m], ref[m]);
  });
  const anyMissing = done && ['transit', 'bike', 'walk'].some(missing);
  return blockHtml(id, light, rows, { retry: anyMissing ? 'local' : '' });
}

/** Cottbus: public transport only, day-weighted averages. problem: null | 'incomplete' | 'failed' | 'over'. */
export function cottbusHtml({ phase, cmp = null, problem = null, refAvg = null }) {
  let light = null, row;
  if (phase === 'checking') { light = 'busy'; row = rowHtml('cottbus', 'transit', 'checking', null, refAvg); }
  else if (cmp && !problem) { light = lightFor(cmp.deltaMin, THRESHOLDS.cottbus); row = rowHtml('cottbus', 'transit', 'ok', cmp.newAvg, cmp.refAvg); }
  else row = rowHtml('cottbus', 'transit', problem === 'over' ? 'over' : 'missing', null, refAvg);
  const retry = phase === 'done' && (problem === 'incomplete' || problem === 'failed') ? 'cottbus' : '';
  return blockHtml('cottbus', light, [row], { sub: 'average', retry });
}

/** The suggestion list under the address field. */
export function suggestionsHtml(list, active = -1) {
  return list.map((s, i) => `<li role="option" id="sg-${i}" data-i="${i}" aria-selected="${i === active}">${esc(s.address)}</li>`).join('');
}
