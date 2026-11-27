// HTML for the result sections. Pure functions: data in, markup out, no DOM access.
// Rules: a total is a bar tip or a receipt value with "min"; a difference is always words.

import { DESTINATIONS, THRESHOLDS, COTTBUS } from './config.js';
import { commute, lightFor, quickest } from './lights.js';
import {
  mins, diffText, reasonText, limitParts, MODE, VERDICT, fmtDate, fmtRange, listJoin,
} from './words.js';
import { axisTicks, barParts } from './viz.js';

const isNum = v => typeof v === 'number' && Number.isFinite(v);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

export function mapsUrl(origin, destination, travelmode) {
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', origin, destination, travelmode })}`;
}
const newTab = '<span class="vh"> (opens in a new tab)</span>';

// ---- Lamp --------------------------------------------------------------------------------------

const LAMP_LABEL = { red: 'Red light', yellow: 'Yellow light', green: 'Green light', busy: 'Checking', off: 'Light not lit yet' };
export const LAMP_SIZE = { work: 'lg', hbf: 'md', cottbus: 'sm' };

/** Three-lamp housing. light: 'red' | 'yellow' | 'green' | 'busy' | null (unlit). */
export function lampHtml(light, size) {
  const l = light ?? 'off';
  return `<span class="lamp lamp--${size}" data-light="${l}" role="img" aria-label="${LAMP_LABEL[l]}">`
    + '<i class="l-r"></i><i class="l-y"></i><i class="l-g"></i></span>';
}

// ---- Summary -----------------------------------------------------------------------------------

const RANK_SHORT = { work: 'most important', hbf: 'second in importance', cottbus: 'least important' };

/** One row per destination, sized by importance. items: [{ id, light, word, fact, busy }]. */
export function summaryHtml(items) {
  return `<ol class="summary">${items.map(it => `<li><a class="sum-item sum--${it.id}" href="#sec-${it.id}">
      ${lampHtml(it.busy ? 'busy' : it.light, LAMP_SIZE[it.id])}
      <span class="sum-body"><span class="sum-dest">${esc(DESTINATIONS[it.id].label)} <span class="sum-rank">${RANK_SHORT[it.id]}</span></span>
      <span class="sum-word sc">${esc(it.word)}</span>
      <span class="sum-fact">${esc(it.fact)}</span></span></a></li>`).join('')}</ol>`;
}

/** A boxed message with optional buttons: actions [{ label, attrs }]. */
export function noticeHtml({ title, body, actions = [], role = 'status', after = '' }) {
  return `<div class="notice" role="${role}"><h3 class="sc">${esc(title)}</h3>${body}`
    + (actions.length ? `<div class="acts">${actions.map(a => `<button class="btn" type="button" ${a.attrs}>${esc(a.label)}</button>`).join('')}</div>` : '')
    + `${after}</div>`;
}

// ---- Shared verdict pieces ---------------------------------------------------------------------

const RANK = {
  work: 'Most important of the three',
  hbf: 'Second in importance',
  cottbus: 'Least important. A regular trip, public transport only',
};

function verdictHead(id, light, word, reason) {
  return `<div class="v-head">${lampHtml(light, LAMP_SIZE[id])}
      <div><h2 class="v-name sc" id="h-${id}">${esc(DESTINATIONS[id].label)}</h2><p class="v-rank">${RANK[id]}</p>
      <p class="v-word sc">${esc(word)}</p>${reason ? `<p class="v-reason">${esc(reason)}</p>` : ''}</div>
    </div>`;
}

/** rows: [{ label, value, by, minus, sum }] */
function receiptHtml(rows) {
  return `<dl class="receipt">${rows.map(r => `<div class="r-row${r.sum ? ' sum' : ''}"><dt>${esc(r.label)}</dt><dd>`
    + (r.minus ? '<span class="op" aria-hidden="true">−</span><span class="vh">minus </span>' : '')
    + `<b>${esc(r.value)}</b>${r.by ? `<span class="by">${esc(r.by)}</span>` : ''}</dd></div>`).join('')}</dl>`;
}

/** "up to 3 min longer is green, up to 10 min longer is yellow, more is red", active band in bold. */
function limitsText(t, active, capital = false) {
  return limitParts(t).map((p, i) => {
    const txt = esc(capital && i === 0 ? cap(p.text) : p.text);
    return p.light === active ? `<b>${txt}</b>` : txt;
  }).join(', ');
}

// ---- Work / Hbf --------------------------------------------------------------------------------

const ICON = {
  transit: '<svg viewBox="0 0 22 22" aria-hidden="true"><rect x="5" y="2.5" width="12" height="13" rx="3"/><path d="M5 9.5h12"/><path d="M8.2 12.6h.01M13.8 12.6h.01" stroke-width="2.2"/><path d="M8 15.5 6 19M14 15.5l2 3.5M7 17.6h8"/></svg>',
  bike: '<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="5" cy="14.5" r="3.6"/><circle cx="17" cy="14.5" r="3.6"/><path d="M5 14.5 8.6 7.5h6.2L17 14.5M8.6 7.5l3 7h-6.6M11.6 14.5l3.2-7M13 4.5h2.4"/></svg>',
  walk: '<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="11.5" cy="3.6" r="1.7"/><path d="M10.6 7.2 8 10.4l2.4 1.2M10.6 7.2l1.9 5-2.3 6.6M12.5 12.2l2.3 2.6.6 3.9M11 7.4l3.1 2.6 2.4.4"/></svg>',
};
const MODES = ['transit', 'bike', 'walk'];
const GM = { transit: 'transit', bike: 'bicycling', walk: 'walking' };
const NO_ANSWER = { transit: 'No answer from the timetable service', bike: 'No answer from bike routing', walk: 'No answer from walking routing' };

function axisHtml(max) {
  const ticks = axisTicks(max);
  return `<div class="axis" aria-hidden="true"><span></span><div class="plot">${ticks.map((v, i) => {
    const last = i === ticks.length - 1;
    return `<span class="${last ? 'end' : ''}${i % 2 && !last ? ' minor' : ''}" style="left:${((v / max) * 100).toFixed(2)}%">${v}${last ? ' min' : ''}</span>`;
  }).join('')}</div></div>`;
}

/** One bar row: who, bar, total at the tip, optional tag. */
function barRow({ who, isNew, value, ref, max, mode, pick, pickWhy }) {
  const p = barParts(value, isNew ? ref : null, max);
  const inner = isNew
    ? (p.longer ? `<i class="base" style="width:calc(${p.solid}% - 1px)"></i><i class="extra"></i>` : '<i class="base"></i>')
    : '<i></i>';
  const label = `${who}: ${mins(value)} ${MODE[mode].by}${pick ? `, ${pickWhy}` : ''}`;
  return `<span class="who${isNew ? ' who--new' : ''}">${who}</span>
      <div class="track" role="img" aria-label="${esc(label)}"><div class="plotw">
        <span class="bar ${isNew ? 'bar--new' : 'bar--home'}" style="width:${p.width}%">${inner}</span>
        <span class="val${isNew ? '' : ' val--home'}" style="left:calc(${p.width}% + 8px)">${mins(value)}${pick ? `<span class="pick">${esc(pick)}</span>` : ''}</span>
      </div></div>`;
}

/**
 * A Work or Hbf section.
 * opts: { phase: 'before'|'checking'|'done', times, ref, failed: [mode], origin, max, grow }
 */
export function localSectionHtml(id, { phase, times = null, ref, failed = [], origin = '', max, grow = false }) {
  const t = THRESHOLDS[id];
  const done = phase === 'done' && times;
  const c = done ? commute(times, ref) : null;
  const homeBest = quickest(ref);
  const missing = m => done && (!isNum(times[m]) || failed.includes(m));

  // Verdict column
  let light = null, word, reason = '', receipt, rule;
  const walkNote = 'Walking is shown but not used.';
  if (c) {
    light = lightFor(c.deltaMin, t);
    word = VERDICT[light];
    reason = reasonText(c.deltaMin, t);
    const best = c.basis === 'best';
    receipt = receiptHtml([
      { label: best ? 'Quickest way from the new address' : `${MODE[c.basis].name} from the new address`, value: mins(c.newMin), by: best ? MODE[c.newMode].by : '' },
      { label: best ? 'Quickest way from the current home' : `${MODE[c.basis].name} from the current home`, value: mins(c.refMin), by: best ? MODE[c.refMode].by : '', minus: true },
      { label: 'Difference', value: diffText(c.deltaMin), sum: true },
    ]);
    rule = best
      ? `The light uses the quicker of public transport and bike at each address, so the two sides can use different ways of travel. ${walkNote}`
      : `Only ${MODE[c.basis].lower} is compared, because the ${c.basis === 'transit' ? 'bike' : 'public transport'} time for the new address is missing. ${walkNote}`;
  } else {
    word = phase === 'checking' ? 'Checking' : done ? 'No result' : 'Not checked yet';
    if (phase === 'checking') light = 'busy';
    receipt = receiptHtml([{ label: 'Quickest way from the current home', value: mins(homeBest.minutes), by: MODE[homeBest.mode].by }]);
    rule = done
      ? `Public transport and bike both failed for the new address, so this light is not lit. ${walkNote}`
      : `The light uses the quicker of public transport and bike at each address, so the two sides can use different ways of travel. ${walkNote}`;
  }
  const limits = `<p class="limits">For ${esc(DESTINATIONS[id].label)}: ${limitsText(t, light)}.</p><p class="limits">${esc(rule)}</p>`;

  // Which bars feed the light
  const pickText = c && c.basis !== 'best' ? 'compared' : 'quickest';
  const pickNew = c ? c.newMode : null;
  const pickRef = c ? c.refMode : homeBest.mode;
  const why = side => (pickText === 'compared' ? 'compared for the light' : `the quickest way from the ${side}`);

  const modes = MODES.map(m => {
    const r = ref[m];
    const n = done ? times[m] : null;
    const notCompared = missing(m) && m !== 'walk';
    const link = done
      ? `<a class="maps" href="${esc(mapsUrl(origin, DESTINATIONS[id].mapsQuery, GM[m]))}" target="_blank" rel="noopener"><span class="vh">${MODE[m].name} route from the new address in </span>Google Maps${newTab}</a>`
      : '';
    const rows = [barRow({ who: 'Current home', isNew: false, value: r, max, mode: m, pick: m === pickRef ? pickText : '', pickWhy: why('current home') })];
    if (phase === 'checking') rows.push('<span class="who who--new">New address</span><div class="pending">Checking</div>');
    else if (done && missing(m)) {
      rows.push(`<span class="who who--new">New address</span><div class="missing"><span class="slot">${NO_ANSWER[m]}</span>`
        + '<button class="btn btn--quiet" type="button" data-retry="local">Try again</button></div>');
    } else if (done) rows.push(barRow({ who: 'New address', isNew: true, value: n, ref: r, max, mode: m, pick: m === pickNew ? pickText : '', pickWhy: why('new address') }));

    const walk = m === 'walk' ? '<span class="mode-note">not used for the light</span>' : '';
    if (done) {
      rows.push(`<span class="who dl">Difference</span><p class="dval">${isNum(n) && !missing(m) ? `<b>${diffText(n - r)}</b>` : '<span class="mode-note">not available</span>'}${walk}</p>`);
    } else if (walk) rows.push(`<span class="who"></span><p class="dval">${walk}</p>`);

    return `<div class="mode" role="group" aria-labelledby="m-${id}-${m}">
        <div class="mode-head">${ICON[m]}<h4 class="mode-name" id="m-${id}-${m}">${MODE[m].name}</h4>${notCompared ? '<span class="mode-note">not compared</span>' : ''}${link}</div>
        <div class="rows">${rows.join('')}</div>
      </div>`;
  }).join('');

  const legend = `<ul class="legend" aria-hidden="true"><li><span class="key key--home"></span>Current home</li>`
    + (done ? '<li><span class="key key--new"></span>New address</li><li><span class="key key--extra"></span>Minutes more than from the current home</li>' : '')
    + `<li><span class="pick pick--key">${pickText}</span>${done ? 'The two times the light compares' : 'The time the light compares'}</li></ul>`;

  return `<section class="dest dest--${id}${grow ? ' grow' : ''}" id="sec-${id}" aria-labelledby="h-${id}">
    <div class="verdict">${verdictHead(id, light, word, reason)}${receipt}${limits}</div>
    <div class="evidence">
      <h3 class="ev-title sc">Door to door, by each way of travel</h3>
      ${legend}
      <div class="chart">${axisHtml(max)}${modes}</div>
    </div>
  </section>`;
}

// ---- Cottbus -----------------------------------------------------------------------------------

export const PERIOD_LABELS = { extended: 'Bus', tunnel: 'Single track', gruenau: 'Grünauer Kreuz' };

function periodNotes() {
  const ps = COTTBUS.periods;
  const of = kind => listJoin(ps.filter(p => p.kind === kind).map(p => fmtRange(p.from, p.to)));
  const note = (key, title, body) => `<li><span class="key ${key}" aria-hidden="true"></span><p><b>${esc(title)}</b><span>${esc(body)}</span></p></li>`;
  return `<ul class="periods">
      ${note('key--none', 'From 13 Dec 2026, for a year', 'Lübbenau to Cottbus is closed. Every time on this page already includes the detour.')}
      ${note('key--band-est', `Bus: ${of('extended')}`, `Lübben to Calau is closed as well. The times for these weeks are estimates for both addresses: the train to Lübben plus ${COTTBUS.luebben.busMinutes} min by rail replacement bus. The chart draws them as hollow dots.`)}
      ${note('key--band', `Single track: ${of('tunnel')}`, 'Only one track between Hbf and Südkreuz. The RE20 is not listed as affected.')}
      ${note('key--band', `Grünauer Kreuz: ${of('gruenau')}`, 'RE2 and RE7 are affected. The changes are not in the timetable yet, so these dates may get slower.')}
    </ul>`;
}

const train = r => (r.line ? `${r.line} from ${r.boardAt ?? 'Berlin'}` : '');

/**
 * The Cottbus section. rows: spans with { ref, minutes, estimated, line, boardAt, note }.
 * opts: { phase, rows, cmp, problem: null|'incomplete'|'failed'|'over', answered, total, refAvg, grow }
 */
export function cottbusSectionHtml({ phase, rows = [], cmp = null, problem = null, answered = 0, total = 0, refAvg, grow = false }) {
  const t = THRESHOLDS.cottbus;
  let light = null, word, reason = '', receipt, extra = '';
  if (phase === 'done' && cmp && !problem) {
    light = lightFor(cmp.deltaMin, t);
    word = VERDICT[light];
    reason = reasonText(cmp.deltaMin, t);
    receipt = receiptHtml([
      { label: 'Average trip from the new address', value: mins(cmp.newAvg) },
      { label: 'Average trip from the current home', value: mins(cmp.refAvg), minus: true },
      { label: 'Difference', value: diffText(cmp.deltaMin), sum: true },
    ]);
    const got = rows.filter(r => isNum(r.minutes)).length;
    if (got < rows.length) extra = `<p class="limits">${rows.length - got} of ${rows.length} dates got no answer. The average uses the other ${got}.</p>`;
  } else {
    if (phase === 'checking') { light = 'busy'; word = 'Checking'; } else if (phase === 'done') word = problem === 'incomplete' ? 'Incomplete' : 'No result';
    else word = 'Not checked yet';
    receipt = isNum(refAvg) ? receiptHtml([{ label: 'Average trip from the current home', value: mins(refAvg) }]) : '';
    const retry = '<div class="acts"><button class="btn btn--quiet" type="button" data-retry="cottbus">Try Cottbus again</button></div>';
    if (problem === 'incomplete') extra = `<p class="limits"><b>Only ${answered} of ${total} dates answered</b>, too few for a fair average. Try again in a minute.</p>${retry}`;
    if (problem === 'failed') extra = `<p class="limits"><b>No Cottbus date answered.</b> The timetable service may be busy. Try again in a minute.</p>${retry}`;
    if (problem === 'over') extra = '<p class="limits"><b>All sample dates (until the end of July 2027) have passed.</b></p>';
  }
  const span = rows.length ? fmtRange(rows[0].date, rows[rows.length - 1].date) : '';
  const limits = `<p class="limits">Average of ${rows.length} sample weekdays, ${span}. Each date counts for the number of days it stands for, so long closures weigh more. ${limitsText(t, light, true)}.</p>`;

  const checked = phase === 'done' && rows.some(r => isNum(r.minutes));
  const legend = `<ul class="legend" aria-hidden="true"><li><span class="key key--line-home"></span>Current home</li>`
    + (checked ? '<li><span class="key key--line-new"></span>New address</li>' : '')
    + '<li><span class="key key--dot"></span>Sample date</li><li><span class="key key--dot-est"></span>Estimated time</li>'
    + '<li><span class="key key--band-est"></span>Rail replacement bus</li><li><span class="key key--band"></span>Other works</li></ul>';
  const tlLabel = checked
    ? `Trip time to Cottbus on ${rows.length} sample dates, new address against current home. Use the left and right arrow keys to read each date below the chart.`
    : `Trip time to Cottbus from the current home on ${rows.length} sample dates. Use the left and right arrow keys to read each date below the chart.`;

  return `<section class="dest dest--cottbus${grow ? ' grow' : ''}" id="sec-cottbus" aria-labelledby="h-cottbus">
    <div class="verdict">${verdictHead('cottbus', light, word, reason)}${receipt}${limits}${extra}</div>
    <div class="evidence">
      <h3 class="ev-title sc">Door-to-door trip on each sample date</h3>
      ${legend}
      <div class="tl" tabindex="0" role="img" aria-label="${esc(tlLabel)}"></div>
      <p class="tl-hint">Tap or point at the chart, or focus it and use the arrow keys, to see one date.</p>
      <div class="readout" aria-live="polite"></div>
      ${periodNotes()}
      ${checked ? `<details class="dates"><summary>All ${rows.length} sample dates as a table</summary><div class="table-slot"></div></details>` : ''}
    </div>
  </section>`;
}

/** The panel under the chart for one sample date. */
export function readoutHtml(r, { origin = null, checked = Boolean(origin) } = {}) {
  const est = r.estimated ? ' <span class="est-tag">estimated</span>' : '';
  const items = [];
  if (checked) items.push(['New address', isNum(r.minutes) ? `<b>${mins(r.minutes)}</b>${est}` : 'no answer for this date']);
  items.push(['Current home', isNum(r.ref) ? `<b>${mins(r.ref)}</b>${est}` : 'not measured']);
  if (checked && isNum(r.minutes) && isNum(r.ref)) items.push(['Difference', esc(diffText(r.minutes - r.ref))]);
  if (checked && r.line) items.push(['Main train, new address', esc(train(r))]);
  const link = checked
    ? `<p class="ro-maps"><a class="maps" href="${esc(mapsUrl(origin, DESTINATIONS.cottbus.mapsQuery, 'transit'))}" target="_blank" rel="noopener"><span class="vh">Cottbus route from the new address in </span>Google Maps${newTab}</a><span class="fine-inline">opens with today's timetable, not this date</span></p>`
    : '';
  return `<p class="ro-date"><b>${fmtDate(r.date)}</b><span>Stands for ${r.days} days: ${fmtRange(r.from, r.to)}</span></p>
    <dl class="ro-list">${items.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${r.note ? `<p class="ro-note">${esc(r.note)}</p>` : ''}${link}`;
}

/** Every sample date as a table (reflows into labelled blocks on phones). */
export function tableHtml(rows, { origin }) {
  const href = esc(mapsUrl(origin, DESTINATIONS.cottbus.mapsQuery, 'transit'));
  return `<table class="dt">
      <caption class="vh">Door-to-door trip to Cottbus Hbf on each sample date</caption>
      <thead><tr><th scope="col">Date</th><th scope="col" class="num">New address</th><th scope="col" class="num">Current home</th><th scope="col">Difference</th><th scope="col">Main train, new address</th><th scope="col" class="num">Counts for</th><th scope="col"><span class="vh">Map</span></th></tr></thead>
      <tbody>${rows.map(r => {
        const est = r.estimated ? '<span class="est">estimated</span>' : '';
        return `<tr>
          <td class="d-date">${fmtDate(r.date)}</td>
          <td class="num" data-k="New address">${isNum(r.minutes) ? mins(r.minutes) : 'no answer'}${est}</td>
          <td class="num" data-k="Current home">${isNum(r.ref) ? mins(r.ref) : 'not measured'}${est}</td>
          <td class="d-diff" data-k="Difference">${isNum(r.minutes) && isNum(r.ref) ? diffText(r.minutes - r.ref) : ''}</td>
          <td class="d-train">${esc(train(r))}</td>
          <td class="num" data-k="Counts for">${r.days} days</td>
          <td class="d-map"><a href="${href}" target="_blank" rel="noopener">Google Maps${newTab}</a></td>
        </tr>`;
      }).join('')}</tbody>
    </table>
    <p class="fine">Google Maps opens with today's timetable, not the sample date.</p>`;
}
