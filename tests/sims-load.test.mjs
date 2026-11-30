// Every registered simulation must import cleanly and export mount(). Sims load lazily in the
// browser, so without this test a syntax error in one would only show up when a learner opens it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SIMS } from '../js/sims/index.js';

test('every registered sim module loads and exports mount()', async () => {
  for (const [id, load] of Object.entries(SIMS)) {
    const mod = await load();
    assert.equal(typeof mod.mount, 'function', `${id} must export mount(host, props, ctx)`);
  }
});
