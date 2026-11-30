import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as CF from '../js/sims/cloudfront-model.js';
import * as P from '../js/sims/s3policy-model.js';
import * as SEG from '../js/sims/segmentation-model.js';
import { conditionMatches } from '../js/sims/iam-eval.js';

const D = (b) => ({ path: '*', origin: 's3', cache: 'optimized', qs: 'none', qsList: '', cookies: 'none', protocol: 'redirect', methods: 'read', ...b });
const CF_SOL = {
  site: { s3Access: 'oac', invalidations: [], behaviors: [D({ path: '/api/*', origin: 'alb', cache: 'disabled', qs: 'all', methods: 'all' }), D({})] },
  ratio: { s3Access: 'oac', invalidations: [], behaviors: [D({ path: '/images/*' }), D({ path: '/search', qs: 'list', qsList: 'q' }), D({})] },
  deploy: { s3Access: 'oac', invalidations: ['/static/*'], behaviors: [D({})] },
};

test('CloudFront: scenarios fail by default and pass when solved', () => {
  for (const [k, s] of Object.entries(CF.CF_SCENARIOS)) {
    assert.ok(s.tests(CF.defaultDist(), CF.simulate(CF.defaultDist(), s.events)).some((t) => !t.pass), k);
    assert.deepEqual(s.tests(CF_SOL[k], CF.simulate(CF_SOL[k], s.events)).filter((t) => !t.pass).map((t) => t.name), [], k);
  }
});

test('CloudFront: behavior order, cache keys and stale content', () => {
  const dist = { behaviors: [D({ path: '/api/*', origin: 'alb' }), D({ path: '/api/public/*' }), D({})] };
  assert.equal(CF.matchBehavior(dist, '/api/public/x').index, 0, 'first match wins, even if a later pattern is more specific');
  assert.equal(CF.cacheKey(D({ qs: 'list', qsList: 'q' }), { path: '/s', query: 'utm=1&q=a' }), '/s?q=a#');
  const sim = CF.simulate(D({}) && { s3Access: 'oac', invalidations: [], behaviors: [D({})] }, CF.CF_SCENARIOS.deploy.events);
  assert.equal(sim.results[3].result, 'hit');
  assert.equal(sim.results[3].version, 1, 'without invalidation users get the stale v1');
});

const S = P.SNIPPETS;
const P_SOL = {
  encrypt: { Statement: [S.denyHttp.st('finance-data'), S.requireKms.st('finance-data')] },
  partner: { Statement: [S.crossAccountRead.st('data-exchange')] },
  oac: { Statement: [S.oac.st('site-assets')] },
};

test('S3 policy: scenarios fail at start and pass when solved', () => {
  for (const [k, s] of Object.entries(P.S3P_SCENARIOS)) {
    assert.ok(P.runS3(s, JSON.parse(s.start), true).results.some((r) => !r.pass), k);
    assert.deepEqual(P.runS3(s, P_SOL[k], true).results.filter((r) => !r.pass).map((r) => r.name), [], k);
  }
});

test('S3 policy: public detection, BPA rejection and cross-account rules', () => {
  assert.equal(P.isPublic({ Statement: [S.publicRead.st('b')] }), true);
  assert.equal(P.isPublic({ Statement: [S.oac.st('b')] }), false);
  const s = P.S3P_SCENARIOS.partner;
  const doc = { Statement: [] };
  const r = P.authorize(s, doc, true, s.callers.partner, { action: 's3:GetObject', resource: 'arn:aws:s3:::data-exchange/shared/a', context: {} });
  assert.equal(r.allow, false, 'cross-account needs the bucket policy too');
  const t = P.authorize(s, doc, true, s.callers.team, { action: 's3:GetObject', resource: 'arn:aws:s3:::data-exchange/private/a', context: {} });
  assert.equal(t.allow, true, 'same account: identity policy alone is enough');
});

test('IAM conditions: negated operators match missing keys; Null and Arn operators', () => {
  assert.equal(conditionMatches({ StringNotEquals: { k: 'aws:kms' } }, {}), true);
  assert.equal(conditionMatches({ StringNotEquals: { k: 'aws:kms' } }, { k: 'aws:kms' }), false);
  assert.equal(conditionMatches({ StringEquals: { k: 'x' } }, {}), false);
  assert.equal(conditionMatches({ Null: { k: 'true' } }, {}), true);
  assert.equal(conditionMatches({ Null: { k: 'true' } }, { k: 'v' }), false);
  assert.equal(conditionMatches({ ArnLike: { a: 'arn:aws:cloudfront::111111111111:distribution/*' } }, { a: 'arn:aws:cloudfront::111111111111:distribution/E1' }), true);
});

test('Segmentation: flat network fails; segmented design passes all flows', () => {
  assert.ok(SEG.checkAll(SEG.flatNetwork()).some((r) => !r.pass));
  const sol = { placement: { web: 'dmz', db: 'servers', dc: 'servers', hr: 'users', printer: 'users', pos: 'pci', camera: 'iot', hvac: 'iot', guest: 'guest', jump: 'mgmt' },
    rules: [['internet', 'dmz', 'https'], ['dmz', 'servers', 'sql'], ['users', 'dmz', 'https'], ['users', 'servers', 'directory'], ['pci', 'internet', 'https'], ['guest', 'internet', 'https'], ['mgmt', 'servers', 'admin'], ['mgmt', 'iot', 'admin']].map(([from, to, service]) => ({ from, to, service })) };
  assert.deepEqual(SEG.checkAll(sol).filter((r) => !r.pass).map((r) => r.label), []);
  sol.placement.pos = 'users';
  assert.ok(SEG.checkAll(sol).some((r) => !r.pass && r.to === 'pos'), 'POS on the user LAN breaks isolation');
});
