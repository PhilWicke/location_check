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
