import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DESTINATIONS } from '../src/config.js';

const root = new URL('../', import.meta.url);
const decimals = n => (String(n).split('.')[1] ?? '').length;

test('Work is a point rounded to 3 decimals (about 100 m), not one building', () => {
  const w = DESTINATIONS.work;
  assert.ok(decimals(w.lat) <= 3 && decimals(w.lon) <= 3, 'lat and lon have at most 3 decimals');
  const [lat, lon] = w.mapsQuery.split(',').map(s => s.trim());
  assert.ok(decimals(lat) <= 3 && decimals(lon) <= 3, 'the Google Maps destination has at most 3 decimals');
  assert.deepEqual([Number(lat), Number(lon)], [w.lat, w.lon], 'Maps opens the same point the times are measured to');
  assert.equal(w.address, 'Work');
});

// The work street and postcode live only in work.local.txt (gitignored, one string per line),
// so this guard never spells them out. Without the file the check is skipped.
const norm = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
const decode = s => s.replace(/(%[0-9a-f]{2})+/gi, m => { try { return decodeURIComponent(m); } catch { return m; } });
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('no tracked file names the work street or postcode (strings from work.local.txt)', t => {
  const local = new URL('work.local.txt', root);
  if (!existsSync(local)) return t.skip('work.local.txt is not present');
  const words = readFileSync(local, 'utf8').split('\n').map(s => norm(s.trim())).filter(s => s.length >= 3);
  assert.ok(words.length, 'work.local.txt lists at least one string');
  const patterns = words.map(w => new RegExp(/^\d+$/.test(w) ? `\\b${w}\\b` : escape(w)));

  let files;
  try {
    files = execFileSync('git', ['ls-files'], { cwd: fileURLToPath(root), encoding: 'utf8' }).split('\n').filter(Boolean);
  } catch {
    return t.skip('git is not available');
  }
  const hits = files.filter(f => !/\.(woff2?|png|jpe?g|gif|ico|pdf)$/i.test(f)).filter(f => {
    const text = norm(decode(readFileSync(new URL(f, root), 'utf8')));
    return patterns.some(p => p.test(text));
  });
  assert.deepEqual(hits, [], 'files that contain a string from work.local.txt');
});
