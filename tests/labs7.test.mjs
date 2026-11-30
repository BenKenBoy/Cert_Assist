import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/sims/rds-model.js';
import * as S from '../js/sims/scp-model.js';
import * as A from '../js/sims/access-model.js';

const rdsPass = (sc, p) => R.runRds(sc, { ...R.defaultRdsCfg(), ...p }).checks.every((c) => c.pass);

test('RDS: defaults fail; intended deployments pass', () => {
  const X = R.RDS_SCENARIOS;
  for (const sc of Object.values(X)) assert.equal(rdsPass(sc, {}), false);
  assert.ok(rdsPass(X.oltp, { deploy: 'mazInstance', backupDays: 7 }));
  assert.ok(rdsPass(X.oltp, { deploy: 'aurora', replicas: 1, backupDays: 7 }));
  assert.ok(rdsPass(X.saas, { deploy: 'aurora', replicas: 1, proxy: true, readsTo: 'reader', backupDays: 7 }));
  assert.ok(rdsPass(X.saas, { deploy: 'mazCluster', proxy: true, readsTo: 'reader', backupDays: 7 }));
  assert.ok(rdsPass(X.global, { deploy: 'aurora', replicas: 1, global: true, backupDays: 7 }));
});

test('RDS: classic mistakes fail', () => {
  const X = R.RDS_SCENARIOS;
  assert.equal(rdsPass(X.oltp, { deploy: 'mazInstance', backupDays: 1 }), false);            // retention too short
  assert.equal(rdsPass(X.oltp, { deploy: 'mazCluster', backupDays: 7 }), false);             // over budget
  assert.equal(rdsPass(X.saas, { deploy: 'aurora', replicas: 1, readsTo: 'reader', backupDays: 7 }), false); // no proxy
  assert.equal(rdsPass(X.saas, { deploy: 'mazInstance', readReplica: 'same', proxy: true, readsTo: 'reader' }), false); // 120 s failover
  assert.equal(rdsPass(X.global, { deploy: 'mazInstance', readReplica: 'cross', backupDays: 7 }), false);
  // Instance endpoint does not follow failover.
  const e = R.runEvent({ ...R.defaultRdsCfg(), deploy: 'aurora', replicas: 1, endpoint: 'instance' }, 'crash');
  assert.ok(e.rto > 600);
  // Replicas copy deletes: no backups means data is gone even with Global Database.
  assert.equal(R.runEvent({ ...R.defaultRdsCfg(), deploy: 'aurora', replicas: 2, global: true }, 'delete').rpo, Infinity);
});

const doc = (...sts) => ({ Version: '2012-10-17', Statement: sts });
const st = (patch) => { const s = S.parseState(S.emptyState()); for (const [k, v] of Object.entries(patch)) Object.assign(s[k], v); return s; };
const scpPass = (sc, state) => S.runScp(sc, state).every((r) => r.pass);

test('SCP: starting org fails; intended guardrails pass', () => {
  const X = S.SCP_SCENARIOS, N = S.SCP_SNIPPETS;
  for (const sc of Object.values(X)) assert.equal(scpPass(sc, st({})), false);
  assert.ok(scpPass(X.regions, st({ root: { doc: doc(N.denyRegions.st) } })));
  assert.ok(scpPass(X.baseline, st({ root: { doc: doc(N.protectLogging.st) }, log: { doc: doc(N.protectBucket.st) } })));
  assert.ok(scpPass(X.sandbox, st({ devou: { full: false, doc: doc(N.allowList.st, N.instanceTypes.st) } })));
});

test('SCP: inheritance is an intersection; management account is exempt; mistakes are caught', () => {
  const X = S.SCP_SCENARIOS, N = S.SCP_SNIPPETS;
  const noNot = { ...N.denyRegions.st, Action: '*' }; delete noNot.NotAction;
  assert.equal(scpPass(X.regions, st({ root: { doc: doc(noNot) } })), false);                         // breaks global services
  assert.equal(scpPass(X.sandbox, st({ workloads: { full: false, doc: doc(N.allowList.st, N.instanceTypes.st) } })), false); // hits prod
  assert.equal(scpPass(X.sandbox, st({ devou: { doc: doc(N.instanceTypes.st, N.denyIamUsers.st) } })), false); // no allow list
  const detached = st({ prodou: { full: false } });
  const r = S.authorizeScp(detached, { account: 'prod', principal: 'admin', action: 's3:GetObject', region: 'eu-west-1' });
  assert.equal(r.allow, false);
  assert.match(r.reason, /Prod OU/);
  const m = S.authorizeScp(st({ root: { full: false } }), { account: 'mgmt', principal: 'admin', action: 'cloudtrail:StopLogging', region: 'us-east-1' });
  assert.equal(m.allow, true);
  assert.equal(S.depth('dev'), 3);
});

test('Access control: RBAC least privilege and separation of duties', () => {
  const m = A.emptyMatrix();
  for (const [r, ps] of Object.entries(A.NEEDED)) ps.forEach((p) => m[r].add(p));
  const g = A.gradeRbac(m);
  assert.ok(g.tests.every((t) => t.pass) && g.checks.every((c) => c.pass));
  m.manager.add('issueRefund');
  const g2 = A.gradeRbac(m);
  assert.equal(g2.checks.find((c) => c.name.startsWith('Separation')).pass, false);
  assert.equal(g2.checks.find((c) => c.name.startsWith('Least')).pass, false);
});

test('Access control: ABAC start fails, solution passes, deny overrides', () => {
  const Set_ = (a) => new Set(a);
  assert.equal(A.gradeAbac(A.startRules()).every((r) => r.pass), false);
  const sol = [
    { effect: 'allow', roles: Set_(['physician', 'nurse']), actions: Set_(['view', 'edit']), conds: Set_(['sameDept', 'managed', 'onShift']) },
    { effect: 'allow', roles: Set_(['physician']), actions: Set_(['view']), conds: Set_(['erDept', 'emergency', 'managed']) },
    { effect: 'allow', roles: Set_(['clerk']), actions: Set_(['billing']), conds: Set_(['managed']) },
  ];
  assert.ok(A.gradeAbac(sol).every((r) => r.pass));
  const withDeny = [...sol, { effect: 'deny', roles: Set_(['physician']), actions: Set_(['view']), conds: Set_() }];
  assert.equal(A.decideAbac(withDeny, A.ABAC_TESTS[0]).allow, false);
});

test('Access control: model identification', () => {
  const right = Object.fromEntries(A.MODEL_ITEMS.map((m) => [m.id, m.accept[0]]));
  assert.ok(A.gradeModels(right).every((x) => x.pass));
  assert.ok(A.gradeModels({ ...right, m6: 'rule' }).every((x) => x.pass)); // time-of-day as a rule is accepted
  assert.equal(A.gradeModels({ ...right, m1: 'mac' })[0].pass, false);
});
