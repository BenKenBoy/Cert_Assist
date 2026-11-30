import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/sims/route53-model.js';
import * as X from '../js/sims/xacct-model.js';
import { IR_SCENARIOS, scoreRun, maxScore } from '../js/sims/ir-model.js';

// ---------- Route 53 ----------
const R53_SOLUTIONS = {
  canary: () => ({ policy: 'weighted', records: [{ endpoint: 'blue', include: true, weight: 90 }, { endpoint: 'green', include: true, weight: 10 }] }),
  latency: (s) => ({ policy: 'latency', records: s.endpoints.map((e) => ({ endpoint: e.id, include: true, healthCheck: true })) }),
  failover: () => ({ policy: 'failover', records: [{ endpoint: 'prod', include: true, role: 'primary', healthCheck: true }, { endpoint: 'dr', include: true, role: 'secondary' }] }),
  geo: () => ({ policy: 'geolocation', records: [{ endpoint: 'eu', include: true, location: 'Europe' }, { endpoint: 'us', include: true, location: 'default' }] }),
};

test('Route 53: every scenario fails by default and passes when solved', () => {
  for (const [k, s] of Object.entries(R.R53_SCENARIOS)) {
    assert.ok(s.tests(R.defaultConfig(s)).some((t) => !t.pass), `${k} default should fail`);
    assert.deepEqual(s.tests(R53_SOLUTIONS[k](s)).filter((t) => !t.pass).map((t) => t.name), [], k);
  }
});

test('Route 53: records without health checks are treated as healthy', () => {
  const s = R.R53_SCENARIOS.failover;
  const cfg = { policy: 'failover', records: [{ endpoint: 'prod', include: true, role: 'primary', healthCheck: false }, { endpoint: 'dr', include: true, role: 'secondary' }] };
  assert.deepEqual(R.resolve(cfg, s.endpoints, 'nyc', { prod: false, dr: true }).answers, ['prod']);
});

test('Route 53: geolocation needs a default; weighted distribution follows weights', () => {
  const g = R.R53_SCENARIOS.geo;
  const noDefault = { policy: 'geolocation', records: [{ endpoint: 'eu', include: true, location: 'Europe' }, { endpoint: 'us', include: true, location: 'North America' }] };
  assert.deepEqual(R.resolve(noDefault, g.endpoints, 'syd', {}).answers, []);
  const c = R.R53_SCENARIOS.canary;
  const d = R.distribution({ policy: 'weighted', records: [{ endpoint: 'blue', include: true, weight: 3 }, { endpoint: 'green', include: true, weight: 1 }] }, c.endpoints, 'nyc', {}, 4000);
  assert.ok(Math.abs(d.green - 0.25) < 0.03, `green ${d.green}`);
});

// ---------- Cross-account roles ----------
const J = JSON.stringify;
const X_SOLUTIONS = {
  dev: {
    trust: J({ Statement: [{ Effect: 'Allow', Principal: { AWS: 'arn:aws:iam::111111111111:user/alice' }, Action: 'sts:AssumeRole', Condition: { Bool: { 'aws:MultiFactorAuthPresent': 'true' } } }] }),
    permissions: J({ Statement: [{ Effect: 'Allow', Action: 's3:GetObject', Resource: 'arn:aws:s3:::reports-prod/*' }, { Effect: 'Allow', Action: 's3:ListBucket', Resource: 'arn:aws:s3:::reports-prod' }] }),
    identity: J({ Statement: [{ Effect: 'Allow', Action: 'sts:AssumeRole', Resource: 'arn:aws:iam::222222222222:role/ReportsReadOnly' }] }),
  },
  vendor: {
    trust: J({ Statement: [{ Effect: 'Allow', Principal: { AWS: 'arn:aws:iam::333333333333:root' }, Action: 'sts:AssumeRole', Condition: { StringEquals: { 'sts:ExternalId': 'audit-7f3k' } } }] }),
    permissions: J({ Statement: [{ Effect: 'Allow', Action: ['s3:GetObject', 's3:ListBucket'], Resource: ['arn:aws:s3:::cloudtrail-logs-222222222222', 'arn:aws:s3:::cloudtrail-logs-222222222222/*'] }] }),
  },
};

test('Cross-account: starting policies fail, solutions pass', () => {
  for (const [k, s] of Object.entries(X.XACCT_SCENARIOS)) {
    assert.ok(X.runXacct(s, X.parseDocs(s.start).docs).some((t) => !t.pass), `${k} start should fail`);
    assert.deepEqual(X.runXacct(s, X.parseDocs(X_SOLUTIONS[k]).docs).filter((t) => !t.pass).map((t) => t.name), [], k);
  }
});

test('Cross-account: account-root principal delegates; both sides must allow; wildcard flagged', () => {
  const caller = { arn: 'arn:aws:iam::111111111111:user/bob', account: '111111111111' };
  assert.equal(X.principalMatches({ AWS: 'arn:aws:iam::111111111111:root' }, caller).ok, true);
  assert.equal(X.principalMatches({ AWS: 'arn:aws:iam::111111111111:user/alice' }, caller).ok, false);
  const s = X.XACCT_SCENARIOS.dev;
  const docs = X.parseDocs({ ...X_SOLUTIONS.dev, identity: J({ Statement: [{ Effect: 'Allow', Action: 's3:*', Resource: '*' }] }) }).docs;
  assert.equal(X.assumeRole(s, docs, s.callers.alice, { 'aws:MultiFactorAuthPresent': 'true' }).ok, false, 'identity side must allow too');
  assert.equal(X.evaluateTrust({ Statement: [{ Effect: 'Allow', Principal: '*', Action: 'sts:AssumeRole' }] }, caller).wildcard, true);
});

// ---------- IR tabletop ----------
test('IR tabletop: best path scores 100%, worst scores 0, each step has a best answer', () => {
  for (const s of Object.values(IR_SCENARIOS)) {
    const best = s.steps.map((st) => st.choices.findIndex((c) => c.score === 3));
    assert.ok(best.every((i) => i >= 0));
    assert.equal(scoreRun(s, best).pct, 100);
    const worst = s.steps.map((st) => st.choices.findIndex((c) => c.score === 0));
    assert.equal(scoreRun(s, worst).score, 0);
    assert.equal(maxScore(s), s.steps.length * 3);
  }
});
