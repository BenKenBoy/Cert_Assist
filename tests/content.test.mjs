// Runs the content validator as part of the test suite so broken content fails CI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('all certification content validates', () => {
  const out = execFileSync(process.execPath, ['scripts/validate.mjs'], { encoding: 'utf8' });
  assert.match(out, /✓ 0 error/);
});
