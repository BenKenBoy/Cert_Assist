import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../js/sims/vpc-model.js';
import * as E from '../js/sims/ec2-model.js';

function solved() {
  const s = V.threeTierScenario();
  s.igwAttached = true;
  s.routeTables.find((r) => r.id === 'rt-public').routes.push({ dest: '0.0.0.0/0', target: 'igw' });
  s.subnets[0].routeTable = 'rt-public'; s.instances[0].publicIp = true;
  s.securityGroups[0].inbound = [{ proto: 'tcp', port: '443', source: '0.0.0.0/0' }];
  s.natGateways.push({ id: 'nat-1', subnet: 'subnet-pub-a' });
  s.routeTables.find((r) => r.id === 'rt-app').routes.push({ dest: '0.0.0.0/0', target: 'nat-1' }, { dest: 's3', target: 'vpce-s3' });
  s.subnets[1].routeTable = 'rt-app'; s.subnets[2].routeTable = 'rt-db';
  s.securityGroups[1].inbound = [{ proto: 'tcp', port: '8080', source: 'sg-web' }];
  s.securityGroups[2].inbound = [{ proto: 'tcp', port: '5432', source: 'sg-app' }];
  return s;
}

test('VPC: broken scenario fails, solved scenario passes every requirement', () => {
  const start = V.runTests(V.threeTierScenario(), V.THREE_TIER_TESTS);
  assert.ok(start.filter((t) => t.pass).length < start.length);
  const end = V.runTests(solved(), V.THREE_TIER_TESTS);
  assert.deepEqual(end.filter((t) => !t.pass).map((t) => t.name), []);
});

test('VPC: longest-prefix match and NAT placement', () => {
  const rt = { routes: [{ dest: '10.0.0.0/16', target: 'local' }, { dest: '0.0.0.0/0', target: 'igw' }, { dest: '10.0.5.0/24', target: 'nat-1' }] };
  assert.equal(V.lookup(rt, '10.0.5.9').target, 'nat-1');
  assert.equal(V.lookup(rt, '10.0.6.9').target, 'local');
  assert.equal(V.lookup(rt, '8.8.8.8').target, 'igw');
  const s = solved();
  s.natGateways[0].subnet = 'subnet-db-a'; // NAT in a private subnet can't reach the internet
  const r = V.egress(s, 'app');
  assert.equal(r.ok, false);
  assert.match(r.reason, /public subnet/);
});

test('VPC: S3 falls back to NAT path without an endpoint', () => {
  const s = solved();
  const rt = s.routeTables.find((r) => r.id === 'rt-app');
  rt.routes = rt.routes.filter((r) => r.dest !== 's3');
  const r = V.s3Access(s, 'app');
  assert.equal(r.ok, true);
  assert.equal(r.via, 'nat');
});

test('VPC: CIDR helpers and validation', () => {
  assert.ok(V.cidrWithin('10.0.1.0/24', '10.0.0.0/16'));
  assert.ok(!V.cidrWithin('10.1.0.0/24', '10.0.0.0/16'));
  assert.ok(V.cidrsOverlap('10.0.0.0/16', '10.0.4.0/22'));
  assert.ok(V.validateRoute(V.threeTierScenario(), { dest: '0.0.0.0/0', target: 'nat-9' }).length);
  assert.ok(V.validateSgRule({ proto: 'tcp', port: 'abc', source: '0.0.0.0/0' }).length);
});

test('EC2: architecture compatibility and boot-volume errors', () => {
  const c = { ...E.defaultConfig(), ami: 'win2025', type: 'm7g.large', volumeSize: 30 };
  assert.match(E.launchErrors(c)[0], /arm64/);
  assert.ok(E.launchErrors({ ...E.defaultConfig(), volumeType: 'st1' }).length);
  assert.ok(E.launchWarnings(E.defaultConfig()).some((w) => /0\.0\.0\.0\/0/.test(w)));
});

test('EC2: each scenario has a passing configuration and default fails', () => {
  const good = {
    web: { subnet: 'public', publicIp: true, rules: ['https-any'], role: 'app-s3-read', encrypted: true, imdsv2: true, purchase: 'on-demand', keyPair: 'none' },
    batch: { type: 'c7g.xlarge', purchase: 'spot', rules: [], subnet: 'private', publicIp: false, role: 'batch-s3-rw' },
    cache: { type: 'r7g.xlarge', ami: 'al2023', subnet: 'private', publicIp: false, rules: ['redis-app'], encrypted: true },
  };
  for (const [id, patch] of Object.entries(good)) {
    assert.equal(E.grade(E.defaultConfig(), id).passed, false, `${id} default should fail`);
    assert.equal(E.grade({ ...E.defaultConfig(), ...patch }, id).passed, true, `${id} solution should pass`);
  }
});

import { RESPONSIBILITY_SETS, gradeSort } from '../js/sims/responsibility-model.js';

test('responsibility sorter: perfect answers pass, one wrong fails, ids unique', () => {
  const ids = new Set();
  for (const set of Object.values(RESPONSIBILITY_SETS)) {
    const perfect = Object.fromEntries(set.items.map((i) => [i.id, i.owner]));
    assert.equal(gradeSort(set, perfect).pass, true);
    const wrong = { ...perfect, [set.items[0].id]: set.items[0].owner === 'aws' ? 'customer' : 'aws' };
    assert.equal(gradeSort(set, wrong).correct, set.items.length - 1);
    for (const i of set.items) { assert.ok(!ids.has(i.id)); ids.add(i.id); assert.ok(['aws', 'customer', 'shared'].includes(i.owner)); }
    assert.ok(set.items.some((i) => i.owner === 'shared'));
  }
});
