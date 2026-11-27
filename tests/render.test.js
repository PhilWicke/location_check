import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localSectionHtml, cottbusSectionHtml, summaryHtml, readoutHtml, tableHtml } from '../src/render.js';
import { cottbusSpans } from '../src/viz.js';
import { COTTBUS, DESTINATIONS } from '../src/config.js';

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;| /g, ' ').replace(/&amp;/g, '&')
  .replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const has = (html, s) => assert.ok(text(html).includes(s), `missing: "${s}"\n in: ${text(html).slice(0, 600)}`);

const REF = { work: { transit: 21, bike: 15, walk: 31 }, hbf: { transit: 13, bike: 16, walk: 38 } };
const KM = { work: { transit: 33, bike: 36, walk: 102 }, hbf: { transit: 24, bike: 36, walk: 104 } };
const ORIGIN = 'Karl-Marx-Straße 100, Berlin-Neukölln';
const local = (id, extra = {}) => localSectionHtml(id, { phase: 'done', times: KM[id], ref: REF[id], failed: [], origin: ORIGIN, max: 120, ...extra });

test('Work: the verdict names the light, the reason and both sides of the comparison', () => {
  const h = local('work');
  has(h, 'Work Most important of the three Much longer Red: 18 min longer is over the 10 min limit for yellow.');
  has(h, 'Quickest way from the new address 33 min by public transport');
  has(h, 'Quickest way from the current home 15 min by bike');
  has(h, 'Difference 18 min longer');
  assert.match(h, /aria-label="Red light"/);
});

test('Work: the two bars the light compares carry a "quickest" tag, and only those two', () => {
  const h = local('work');
  assert.equal((h.match(/class="pick"/g) ?? []).length, 2);
  assert.match(h, /aria-label="New address: 33 min by public transport, the quickest way from the new address"/);
  assert.match(h, /aria-label="Current home: 15 min by bike, the quickest way from the current home"/);
});

test('Work: every mode shows both addresses and the difference in words', () => {
  const h = local('work');
  assert.equal((h.match(/class="mode"/g) ?? []).length, 3);
  assert.equal((h.match(/bar bar--home/g) ?? []).length, 3);
  assert.equal((h.match(/bar bar--new/g) ?? []).length, 3);
  has(h, 'Difference 12 min longer');
  has(h, 'Difference 21 min longer');
  has(h, 'Difference 71 min longer not used for the light');
});

test('Work: Google Maps links use the rounded Work point, one per mode', () => {
  const h = local('work');
  const dest = encodeURIComponent(DESTINATIONS.work.mapsQuery);
  for (const mode of ['transit', 'bicycling', 'walking']) assert.ok(h.includes(`destination=${dest}&amp;travelmode=${mode}`), mode);
});

test('Hbf: the active band of the limits is bold', () => {
  const h = local('hbf');
  assert.match(h, /<b>up to 15 min longer is yellow<\/b>/);
  has(h, 'Berlin Hbf Second in importance Slightly longer');
  has(h, 'Quickest way from the current home 13 min by public transport');
});

test('bike failed: the receipt and the rule both say only public transport is compared', () => {
  const h = local('work', { times: { transit: 33, bike: null, walk: 102 }, failed: ['bike'] });
  has(h, 'Public transport from the new address 33 min');
  has(h, 'Public transport from the current home 21 min');
  has(h, 'Only public transport is compared, because the bike time for the new address is missing.');
  assert.ok(!text(h).includes('quicker of public transport and bike'));
  has(h, 'No answer from bike routing');
  has(h, 'Try again');
  has(h, 'Bike not compared');
  assert.match(h, /aria-label="New address: 33 min by public transport, compared for the light"/);
});

test('before a check: current home only, unlit light, "Not checked yet"', () => {
  const h = localSectionHtml('work', { phase: 'before', ref: REF.work, max: 45 });
  has(h, 'Not checked yet');
  has(h, 'Quickest way from the current home 15 min by bike');
  assert.ok(!text(h).includes('New address'));
  assert.match(h, /aria-label="Light not lit yet"/);
  assert.equal((h.match(/class="pick"/g) ?? []).length, 1);
});

test('while checking the lamp cycles and the new rows say so', () => {
  const h = localSectionHtml('hbf', { phase: 'checking', ref: REF.hbf, max: 45 });
  assert.match(h, /data-light="busy"/);
  has(h, 'New address Checking');
});

// ---- Cottbus -----------------------------------------------------------------------------------

const REFC = { '2026-12-01': 108, '2026-12-15': 160, '2027-01-05': 130, '2027-01-12': 154, '2027-01-19': 130, '2027-02-09': 130,
  '2027-02-23': 130, '2027-03-16': 130, '2027-03-30': 130, '2027-04-13': 130, '2027-04-20': 130, '2027-05-04': 130,
  '2027-05-18': 130, '2027-06-01': 130, '2027-06-15': 132, '2027-06-29': 132, '2027-07-13': 132, '2027-07-27': 132 };
const NEWC = [96, 144, 121, 138, 121, 121, 121, 121, 121, 121, 121, 121, 121, 121, 131, 131, 131, 131];
const LINES = ['RE2 Schöneweide', 'RE2 + bus Ostkreuz', ...Array(12).fill('RE20 Königs Wusterhausen'), ...Array(4).fill('RE20 Flughafen BER')];
const rows = cottbusSpans(COTTBUS.samples, COTTBUS.window.from).map((s, i) => {
  const [line, boardAt] = LINES[i].includes('+ bus') ? ['RE2 + bus', 'Ostkreuz'] : [LINES[i].split(' ')[0], LINES[i].split(' ').slice(1).join(' ')];
  return { ...s, ref: REFC[s.date], minutes: NEWC[i], estimated: COTTBUS.samples[i].override === 'luebben', line, boardAt, note: COTTBUS.samples[i].note };
});
const cmp = { newAvg: 123, refAvg: 131, deltaMin: -8, n: 18, coverage: 1 };

test('Cottbus: averages in a receipt and the weighting explained', () => {
  const h = cottbusSectionHtml({ phase: 'done', rows, cmp, refAvg: 131 });
  has(h, 'Cottbus Hbf Least important. A regular trip, public transport only Similar or shorter Green: 8 min shorter than from the current home.');
  has(h, 'Average trip from the new address 123 min');
  has(h, 'Average trip from the current home 131 min');
  has(h, 'Difference 8 min shorter');
  has(h, 'Average of 18 sample weekdays, 1 Dec 2026 to 27 Jul 2027. Each date counts for the number of days it stands for');
  has(h, 'Bus: 13 to 23 Dec 2026 and 8 to 15 Jan 2027');
  has(h, 'the train to Lübben plus 70 min by rail replacement bus');
  has(h, 'Every Cottbus time from 13 Dec 2026 on already includes the detour.');
  has(h, 'The RE20, which some trips on this page use, is not listed as affected.');
});

test('receipts print both totals as plain times, with no minus sign before the home value', () => {
  const all = [local('work'), local('hbf'), cottbusSectionHtml({ phase: 'done', rows, cmp, refAvg: 131 })].join(' ');
  assert.doesNotMatch(text(all), /−|minus/);
});

test('Cottbus: too few answers leave the light off and say how many came back', () => {
  const h = cottbusSectionHtml({ phase: 'done', rows, cmp: null, problem: 'incomplete', answered: 12, total: 18, refAvg: 131 });
  has(h, 'Only 12 of 18 dates answered');
  assert.match(h, /data-light="off"/);
  has(h, 'Try Cottbus again');
});

test('Cottbus readout: date, the days it stands for, both times with estimate flags, train', () => {
  const h = readoutHtml(rows[1], { origin: ORIGIN });
  has(h, 'Tue 15 Dec 2026');
  has(h, 'Stands for 11 days: 13 to 23 Dec 2026');
  has(h, 'New address 144 min estimated');
  has(h, 'Current home 160 min estimated');
  has(h, 'Difference 16 min shorter');
  has(h, 'RE2 + bus from Ostkreuz');
  has(h, 'Extended closure Lübben–Calau');
  assert.match(h, /destination=Cottbus\+Hauptbahnhof&amp;travelmode=transit/);
});

test('Cottbus readout before a check shows the current home only', () => {
  const h = readoutHtml({ ...rows[0], minutes: null, line: null, boardAt: null }, { origin: null });
  has(h, 'Current home 108 min');
  assert.ok(!text(h).includes('New address'));
});

test('Cottbus table: 18 dates, estimates flagged on both sides', () => {
  const h = tableHtml(rows, { origin: ORIGIN });
  assert.equal((h.match(/<tr>/g) ?? []).length, 19);
  assert.equal((h.match(/class="est"/g) ?? []).length, 4);
  has(h, 'RE20 from Königs Wusterhausen');
  has(h, '16 days');
});

test('Cottbus table: every cell is labelled on phones, and one Maps link sits under the table', () => {
  const h = tableHtml(rows, { origin: ORIGIN });
  assert.equal((h.match(/class="d-train" data-k="Main train, new address"/g) ?? []).length, 18);
  assert.equal((h.match(/<a /g) ?? []).length, 1);
  assert.match(h, /<\/table>[\s\S]*<a [^>]*destination=Cottbus\+Hauptbahnhof/);
});

test('summary rows give both totals and the modes, sized by rank', () => {
  const h = summaryHtml([
    { id: 'work', light: 'red', word: 'Much longer', fact: 'Fact W.' },
    { id: 'hbf', light: 'yellow', word: 'Slightly longer', fact: 'Fact H.' },
    { id: 'cottbus', light: null, word: 'Checking', fact: 'Fact C.', busy: true },
  ]);
  has(h, 'Work most important Much longer Fact W.');
  has(h, 'Berlin Hbf second in importance Slightly longer Fact H.');
  has(h, 'Cottbus Hbf least important Checking Fact C.');
  assert.match(h, /lamp--lg[\s\S]*lamp--md[\s\S]*lamp--sm/);
  assert.match(h, /href="#sec-work"/);
});

test('no middle dots, arrows or bare +N anywhere', () => {
  const all = [local('work'), local('hbf'), cottbusSectionHtml({ phase: 'done', rows, cmp, refAvg: 131 }),
    readoutHtml(rows[1], { origin: ORIGIN }), tableHtml(rows, { origin: ORIGIN })].map(text).join(' ');
  assert.ok(!/[·→]/.test(all));
  assert.ok(!/\+\s?\d/.test(all.replace(/RE2 \+ bus/g, '')));
});
