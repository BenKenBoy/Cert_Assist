import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../js/sims/uc-model.js';
import cert from '../certs/databricks-de-associate/cert.js';

const G = (principal, priv, object) => ({ principal, priv, object });
const pass = (k, grants) => U.runUc(U.UC_SCENARIOS[k], grants).every((r) => r.pass);

test('UC lab: empty grants fail every scenario; least-privilege solutions pass', () => {
  for (const k of Object.keys(U.UC_SCENARIOS)) assert.equal(pass(k, []), false, k);
  assert.ok(pass('analysts', [G('analysts', 'USE CATALOG', 'prod'), G('analysts', 'USE SCHEMA', 'prod.gold'), G('analysts', 'SELECT', 'prod.gold')]));
  assert.ok(pass('engineers', [G('data_engineers', 'USE CATALOG', 'prod'), G('data_engineers', 'USE SCHEMA', 'prod.silver'), G('data_engineers', 'CREATE TABLE', 'prod.silver'), G('data_engineers', 'MODIFY', 'prod.silver'), G('data_engineers', 'USE SCHEMA', 'prod.bronze'), G('data_engineers', 'SELECT', 'prod.bronze')]));
  assert.ok(pass('job', [G('sp-orders-job', 'USE CATALOG', 'prod'), G('sp-orders-job', 'USE SCHEMA', 'prod.landing'), G('sp-orders-job', 'READ VOLUME', 'prod.landing.files'), G('sp-orders-job', 'USE SCHEMA', 'prod.bronze'), G('sp-orders-job', 'SELECT', 'prod.bronze.orders_raw'), G('sp-orders-job', 'USE SCHEMA', 'prod.silver'), G('sp-orders-job', 'MODIFY', 'prod.silver.orders')]));
});

test('UC lab: path privileges, inheritance and ALL PRIVILEGES', () => {
  const r = U.authorize([G('analysts', 'SELECT', 'prod.gold.daily_sales')], { principal: 'analysts', action: 'SELECT', object: 'prod.gold.daily_sales' });
  assert.equal(r.allow, false);
  assert.match(r.reason, /USE CATALOG/);
  assert.equal(pass('analysts', [G('analysts', 'USE CATALOG', 'prod'), G('analysts', 'USE SCHEMA', 'prod'), G('analysts', 'SELECT', 'prod')]), false); // exposes silver
  assert.ok(U.holds([G('x', 'ALL PRIVILEGES', 'prod')], 'x', 'MODIFY', 'prod.silver.orders'));
  assert.equal(U.grantSql(G('analysts', 'SELECT', 'prod.gold')), 'GRANT SELECT ON SCHEMA prod.gold TO `analysts`;');
});

test('UC lab: only the group-aware filter + HR mask meet the requirement', () => {
  let solutions = 0;
  for (const f of Object.keys(U.ROW_FILTERS)) for (const m of Object.keys(U.MASKS)) if (U.gradeFgac(f, m).every((x) => x.pass)) solutions++;
  assert.equal(solutions, 1);
  assert.ok(U.gradeFgac('group', 'hrLast4').every((x) => x.pass));
  assert.equal(U.queryAs('maya', 'group', 'hrLast4').length, 2);
  assert.equal(U.queryAs('priya', 'group', 'hrLast4')[0].ssn, '123-45-6789');
  assert.equal(U.queryAs('lukas', 'group', 'hrLast4')[0].ssn, '***-**-4321');
});

test('Databricks package: weights sum to 100 and the pool tracks them', () => {
  assert.equal(cert.domains.reduce((n, d) => n + d.weight, 0), 100);
  const pool = [...cert.sections.flatMap((s) => s.quiz), ...cert.examBank];
  for (const d of cert.domains) {
    const share = (pool.filter((q) => q.domain === d.id).length / pool.length) * 100;
    assert.ok(Math.abs(share - d.weight) <= 3, `${d.id}: ${share.toFixed(1)}% vs ${d.weight}%`);
  }
  assert.equal(cert.exam.questions, 45);
  assert.equal(cert.exam.minutes, 90);
});
