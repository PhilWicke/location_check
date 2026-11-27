import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latestOnly } from '../src/latest.js';

test('latestOnly marks the older call stale', async () => {
  const slow = (ms, v) => new Promise(r => setTimeout(() => r(v), ms));
  const g = latestOnly(slow);
  const a = g(30, 'old');
  const b = g(5, 'new');
  assert.deepEqual(await b, { stale: false, value: 'new' });
  assert.deepEqual(await a, { stale: true, value: 'old' });
});

import { createRunGuard } from '../src/latest.js';

test('createRunGuard: only the newest run is current', () => {
  const g = createRunGuard();
  const a = g.start();
  assert.equal(g.isCurrent(a), true);
  const b = g.start();
  assert.equal(g.isCurrent(a), false);
  assert.equal(g.isCurrent(b), true);
});
