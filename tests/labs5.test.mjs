import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/sims/asg-model.js';
import * as K from '../js/sims/kms-model.js';
import * as P from '../js/sims/phishing-model.js';

const passes = (sc, patch) => { const cfg = { ...A.defaultCfg(), ...patch }; return A.grade(sc, cfg, A.simulate(sc, cfg)).every((g) => g.pass); };

test('ASG: defaults fail every scenario; the intended policy passes each', () => {
  const S = A.ASG_SCENARIOS;
  for (const sc of Object.values(S)) assert.equal(passes(sc, {}), false);
  assert.ok(passes(S.daily, { max: 15, tracking: { on: true, target: 60 } }));
  assert.ok(passes(S.spike, { max: 25, tracking: { on: true, target: 60 }, scheduled: [{ at: 18, min: 18, desired: 18 }, { at: 92, min: 2, desired: 2 }] }));
  assert.ok(passes(S.spike, { max: 25, tracking: { on: true, target: 60 }, predictive: { on: true, target: 70 } }));
  assert.ok(passes(S.flash, { max: 40, tracking: { on: true, target: 40 } }));
});

test('ASG: reactive tracking alone cannot cover a slow-boot spike; min 1 fails HA', () => {
  const S = A.ASG_SCENARIOS;
  assert.equal(passes(S.spike, { max: 25, tracking: { on: true, target: 50 } }), false);
  const cfg = { ...A.defaultCfg(), min: 1, desired: 1, max: 15, tracking: { on: true, target: 60 } };
  const g = A.grade(S.daily, cfg, A.simulate(S.daily, cfg));
  assert.equal(g.find((x) => x.name.startsWith('Minimum')).pass, false);
});

test('ASG: instances only serve after booting; capacity never exceeds max', () => {
  const sc = { demand: Array(20).fill(1000), boot: 5 };
  const r = A.simulate(sc, { ...A.defaultCfg(), max: 12, tracking: { on: true, target: 60 } });
  assert.equal(r.series[0].capacity, 200);
  assert.equal(r.series[5].inService, 2);               // first launch at t=0 is ready at t=6
  assert.ok(r.series[6].inService > 2);
  assert.ok(r.series.every((p) => p.total <= 12));
});

test('KMS: starting policies fail, solutions pass', () => {
  const S = K.KMS_SCENARIOS, N = K.KMS_SNIPPETS;
  const all = (s, doc) => K.runKms(s, doc).every((r) => r.pass);
  for (const s of Object.values(S)) assert.equal(all(s, JSON.parse(s.start)), false);
  assert.ok(all(S.duties, { Statement: [N.admins.st(), N.users.st()] }));
  assert.ok(all(S.duties, { Statement: [N.root.st(), N.admins.st(), N.users.st(), N.denyPrincipal.st()] }));
  assert.ok(all(S.via, { Statement: [N.root.st(), N.via.st()] }));
  const x = { ...N.xacct.st(), Action: ['kms:Decrypt', 'kms:DescribeKey', 'kms:CreateGrant'] };
  assert.ok(all(S.dr, { Statement: [N.root.st(), x] }));
  assert.equal(all(S.dr, { Statement: [N.root.st(), N.xacct.st()] }), false); // kms:* is too broad
});

test('KMS: IAM alone cannot grant access without a root (delegation) statement', () => {
  const caller = { arn: 'arn:aws:iam::111111111111:role/X', account: '111111111111', identity: { Statement: [{ Effect: 'Allow', Action: 'kms:*', Resource: '*' }] } };
  assert.equal(K.authorizeKms('111111111111', { Statement: [] }, caller, { action: 'kms:Decrypt' }).allow, false);
  const root = { Statement: [K.KMS_SNIPPETS.root.st()] };
  assert.equal(K.authorizeKms('111111111111', root, caller, { action: 'kms:Decrypt' }).allow, true);
  const ext = { ...caller, arn: 'arn:aws:iam::222222222222:role/X', account: '222222222222', identity: null };
  const kp = { Statement: [{ Effect: 'Allow', Principal: { AWS: 'arn:aws:iam::222222222222:root' }, Action: 'kms:Decrypt', Resource: '*' }] };
  assert.equal(K.authorizeKms('111111111111', kp, ext, { action: 'kms:Decrypt' }).allow, false); // cross-account needs IAM too
});

test('Phishing: perfect answers meet every challenge; clicking a phish fails safety', () => {
  const perfect = Object.fromEntries(P.EMAILS.map((e) => [e.id, { verdict: e.verdict, flags: e.flags, action: e.good[0] }]));
  assert.deepEqual(P.challengeFlags(perfect), { verdicts: true, flags: true, safe: true });
  const clicked = { ...perfect, pw: { ...perfect.pw, action: 'click' } };
  assert.equal(P.challengeFlags(clicked).safe, false);
  assert.equal(P.gradeEmail(P.EMAILS[0], clicked.pw).unsafe, true);
  // Not complete until all six are answered.
  const { pw, ...partial } = perfect;
  assert.equal(P.challengeFlags(partial).verdicts, false);
});

test('Phishing: data integrity — fictitious domains, valid flags/actions, links resolve', () => {
  const ids = new Set();
  for (const e of P.EMAILS) {
    assert.ok(!ids.has(e.id)); ids.add(e.id);
    assert.ok(e.from.addr.endsWith('.example'), e.from.addr);
    for (const f of [...e.flags, ...e.optional]) assert.ok(P.FLAGS[f], f);
    for (const a of e.good) assert.ok(P.ACTIONS[a], a);
    for (const l of e.links) assert.match(new URL(l.href).hostname, /\.example$/);
    const refs = e.body.join(' ').match(/\[\[(\d+)\]\]/g) || [];
    for (const r of refs) assert.ok(e.links[+r.slice(2, -2)], `${e.id} ${r}`);
    if (e.verdict === 'legit') assert.equal(e.flags.length, 0);
  }
  assert.ok(P.EMAILS.some((e) => e.verdict === 'legit') && P.EMAILS.some((e) => e.verdict === 'phish'));
});

test('Phishing: optional flags are not counted as false flags', () => {
  const inv = P.EMAILS.find((e) => e.id === 'invoice');
  const g = P.gradeEmail(inv, { verdict: 'phish', flags: [...inv.flags, 'replyTo', 'qr'], action: 'report' });
  assert.deepEqual(g.falseFlags, ['qr']);
});
