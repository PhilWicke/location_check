import { test } from 'node:test';
import assert from 'node:assert/strict';
import { destHtml, cottbusHtml, suggestionsHtml } from '../src/render.js';

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;| /g, ' ').replace(/&amp;/g, '&')
  .replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const has = (html, s) => assert.ok(text(html).includes(s), `missing: "${s}"\n in: ${text(html).slice(0, 600)}`);

const REF = { work: { transit: 21, bike: 15, walk: 31 }, hbf: { transit: 13, bike: 16, walk: 38 } };
const KM = { work: { transit: 33, bike: 36, walk: 102 }, hbf: { transit: 24, bike: 36, walk: 104 } };
const CMP = { newAvg: 123, refAvg: 131, deltaMin: -8, n: 18, coverage: 1 };

test('Work: a light, then each way of travel with the difference and both totals', () => {
  const h = destHtml('work', { phase: 'done', times: KM.work, ref: REF.work });
  has(h, 'Work Train 12 min longer 33 min (now 21) Bike 21 min longer 36 min (now 15) Walk 71 min longer 102 min (now 31)');
  assert.match(h, /aria-label="Red light"/);
  assert.doesNotMatch(h, /data-retry/);
});

test('shorter and equal times say so', () => {
  const h = destHtml('hbf', { phase: 'done', times: { transit: 8, bike: 11, walk: 38 }, ref: REF.hbf });
  has(h, 'Berlin Hbf Train 5 min shorter 8 min (now 13) Bike 5 min shorter 11 min (now 16) Walk same 38 min (now 38)');
  assert.match(h, /aria-label="Green light"/);
});

test('while checking, the light cycles and the current home times stand in', () => {
  const h = destHtml('work', { phase: 'checking', ref: REF.work });
  has(h, 'Work Train checking now 21 min Bike checking now 15 min Walk checking now 31 min');
  assert.match(h, /data-light="busy"/);
});

test('a missing time says no answer, offers to try again, and the light compares what is left', () => {
  const h = destHtml('work', { phase: 'done', times: { transit: 33, bike: null, walk: 102 }, ref: REF.work, failed: ['bike'] });
  has(h, 'Bike no answer now 15 min');
  assert.match(h, /<button[^>]*data-retry="local"[^>]*>Try again<\/button>/);
  assert.match(h, /aria-label="Red light"/);
});

test('Cottbus: one train row with the day-weighted averages', () => {
  const h = cottbusHtml({ phase: 'done', cmp: CMP, refAvg: 131 });
  has(h, 'Cottbus Hbf average Train 8 min shorter 123 min (now 131)');
  assert.doesNotMatch(text(h), /Bike|Walk/);
  assert.match(h, /aria-label="Green light"/);
});

test('Cottbus without enough answers: no light, no answer, try again', () => {
  const h = cottbusHtml({ phase: 'done', problem: 'incomplete', refAvg: 131 });
  has(h, 'Train no answer now 131 min');
  assert.match(h, /data-light="off"/);
  assert.match(h, /data-retry="cottbus"/);
});

test('suggestions: one option per address, escaped, the active one selected', () => {
  const h = suggestionsHtml([{ address: 'A <b>1</b>' }, { address: 'B 2' }], 1);
  assert.equal((h.match(/role="option"/g) ?? []).length, 2);
  assert.match(h, /A &lt;b&gt;1&lt;\/b&gt;/);
  assert.match(h, /id="sg-1"[^>]*aria-selected="true"/);
  assert.match(h, /id="sg-0"[^>]*aria-selected="false"/);
});

test('the results carry only names, ways of travel and minutes', () => {
  const all = text(destHtml('work', { phase: 'done', times: KM.work, ref: REF.work })
    + destHtml('hbf', { phase: 'done', times: KM.hbf, ref: REF.hbf }) + cottbusHtml({ phase: 'done', cmp: CMP, refAvg: 131 }));
  assert.ok(all.split(' ').length <= 75, `${all.split(' ').length} words: ${all}`);
  assert.doesNotMatch(all, /current home|quickest|limit|because|light/i);
});

// Each way of travel gets its own small light, judged by the same limits as its destination.
const rowLights = html => [...html.matchAll(/<div class="row">.*?<\/div>/gs)]
  .map(m => m[0].match(/class="lamp mini" data-light="(\w+)"/)?.[1] ?? 'none');

test('every row has its own small light: within 3 min green, within 10 yellow, beyond red (work)', () => {
  const h = destHtml('work', { phase: 'done', times: { transit: 23, bike: 22, walk: 102 }, ref: REF.work });
  assert.deepEqual(rowLights(h), ['green', 'yellow', 'red']);
  assert.match(h, /<h2[^>]*><span class="lamp" data-light="yellow"/); // the block light still compares the quicker of train and bike
});

test('row lights use the destination limits (Hbf: 5 and 15)', () => {
  const h = destHtml('hbf', { phase: 'done', times: { transit: 18, bike: 30, walk: 39 }, ref: REF.hbf });
  assert.deepEqual(rowLights(h), ['green', 'yellow', 'green']);
});

test('row lights stay dark while checking and for a missing time; only the block light cycles', () => {
  assert.deepEqual(rowLights(destHtml('work', { phase: 'checking', ref: REF.work })), ['off', 'off', 'off']);
  const h = destHtml('work', { phase: 'done', times: { transit: 23, bike: null, walk: 102 }, ref: REF.work, failed: ['bike'] });
  assert.deepEqual(rowLights(h), ['green', 'off', 'red']);
  assert.equal((h.match(/data-light="busy"/g) ?? []).length, 0);
});

test('a lit row light is named for screen readers, a dark one is hidden', () => {
  const h = destHtml('work', { phase: 'done', times: { transit: 23, bike: null, walk: 102 }, ref: REF.work, failed: ['bike'] });
  assert.match(h, /class="lamp mini" data-light="green" role="img" aria-label="Green light"/);
  assert.match(h, /class="lamp mini" data-light="off" aria-hidden="true"/);
});

test('Cottbus: the train row light matches the average', () => {
  assert.deepEqual(rowLights(cottbusHtml({ phase: 'done', cmp: CMP, refAvg: 131 })), ['green']);
  assert.deepEqual(rowLights(cottbusHtml({ phase: 'done', cmp: { ...CMP, newAvg: 143, deltaMin: 12 }, refAvg: 131 })), ['yellow']);
  assert.deepEqual(rowLights(cottbusHtml({ phase: 'done', problem: 'incomplete', refAvg: 131 })), ['off']);
});
