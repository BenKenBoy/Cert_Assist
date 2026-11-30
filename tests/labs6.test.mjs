import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../js/sims/ddb-model.js';
import * as M from '../js/sims/decouple-model.js';
import * as V from '../js/sims/vulnscan-model.js';

const ddbPass = (sc, patch) => { const cfg = { ...D.defaultDdbCfg(sc), ...patch }; return D.gradeDdb(sc, cfg, D.evaluateDdb(sc, cfg)).every((g) => g.pass); };

test('DynamoDB: capacity-unit math', () => {
  assert.equal(D.rcuPerRead(6, 'strong'), 2);
  assert.equal(D.rcuPerRead(6, 'eventual'), 1);
  assert.equal(D.rcuPerRead(4, 'eventual'), 0.5);
  assert.equal(D.wcuPerWrite(0.8), 1);
  assert.equal(D.wcuPerWrite(1.5), 2);
});

test('DynamoDB: defaults fail; intended designs pass; wrong choices fail', () => {
  const S = D.DDB_SCENARIOS;
  for (const sc of Object.values(S)) assert.equal(ddbPass(sc, {}), false);
  assert.ok(ddbPass(S.iot, { pk: 'deviceId', sk: 'timestamp', wcu: 3100, rcu: 60, consistency: 'eventual' }));
  assert.equal(ddbPass(S.iot, { pk: 'deviceId', sk: 'timestamp', mode: 'ondemand', consistency: 'eventual' }), false); // too expensive for steady load
  assert.equal(ddbPass(S.iot, { pk: 'date', sk: 'timestamp', wcu: 20000, rcu: 60, consistency: 'eventual' }), false); // hot key
  assert.ok(ddbPass(S.catalog, { pk: 'productId', rcu: 12000, wcu: 120, consistency: 'eventual' }));
  assert.ok(ddbPass(S.catalog, { pk: 'productId', rcu: 1200, wcu: 120, consistency: 'eventual', dax: true }));
  assert.equal(ddbPass(S.catalog, { pk: 'productId', rcu: 24000, wcu: 120, consistency: 'strong' }), false);
  assert.ok(ddbPass(S.flash, { pk: 'orderId', mode: 'ondemand', consistency: 'eventual' }));
  assert.equal(ddbPass(S.flash, { pk: 'orderId', autoScaling: true, consistency: 'eventual' }), false); // can't react to bursts
  assert.equal(ddbPass(S.flash, { pk: 'status', mode: 'ondemand', consistency: 'eventual' }), false);
});

test('DynamoDB: DAX does not serve strongly consistent reads', () => {
  const sc = D.DDB_SCENARIOS.catalog;
  const strong = D.evaluateDdb(sc, { ...D.defaultDdbCfg(sc), pk: 'productId', consistency: 'strong', dax: true });
  assert.equal(strong.daxHit, 0);
});

test('Decoupling: defaults fail; intended designs pass every check', () => {
  const S = M.DC_SCENARIOS, d = M.defaultDecoupleCfg();
  const all = (sc, p) => M.runDecouple(sc, { ...d, ...p }).checks.every((c) => c.pass);
  for (const sc of Object.values(S)) assert.equal(all(sc, {}), false);
  assert.ok(all(S.fanout, { topology: 'fanout', waitTime: 20 }));
  assert.ok(all(S.transcode, { topology: 'queue', visibility: 360, dlq: true, maxReceive: 3, waitTime: 20 }));
  assert.ok(all(S.ledger, { topology: 'queue', queueType: 'fifo', groupId: 'entity', dedup: true, dlq: true }));
});

test('Decoupling: classic mistakes are caught', () => {
  const S = M.DC_SCENARIOS, d = M.defaultDecoupleCfg();
  const failing = (sc, p) => M.runDecouple(sc, { ...d, ...p }).checks.filter((c) => !c.pass).map((c) => c.name);
  assert.ok(failing(S.fanout, { topology: 'queue', waitTime: 20 }).some((n) => n.startsWith('Every consumer')));
  assert.ok(failing(S.fanout, { topology: 'topic' }).some((n) => n.startsWith('No orders lost')));
  assert.ok(failing(S.transcode, { topology: 'queue', dlq: true, maxReceive: 3, waitTime: 20 }).some((n) => n.startsWith('Visibility')));
  assert.ok(failing(S.ledger, { topology: 'queue', queueType: 'fifo', groupId: 'constant', dedup: true, dlq: true }).some((n) => n.startsWith('Keeps up')));
  assert.ok(failing(S.ledger, { topology: 'queue', dlq: true }).some((n) => n.startsWith('No duplicate')));
  assert.ok(M.emptyReceives({ waitTime: 0 }, 1) > M.emptyReceives({ waitTime: 20 }, 1) * 10);
});

test('Decoupling: diagram spec references existing nodes', () => {
  for (const sc of Object.values(M.DC_SCENARIOS)) for (const topology of Object.keys(M.TOPOLOGIES)) {
    const spec = M.designDiagram(sc, { ...M.defaultDecoupleCfg(), topology });
    const ids = new Set(spec.nodes.map((n) => n.id));
    for (const e of spec.edges) assert.ok(ids.has(e.from) && ids.has(e.to), `${sc.id}/${topology}`);
  }
});

test('Vulnerability triage: perfect answers meet every challenge; mistakes are caught', () => {
  const perfect = Object.fromEntries(V.FINDINGS.map((f) => [f.id, { ...f.answer }]));
  assert.deepEqual(V.triageFlags(perfect), { fps: true, p1: true, overall: true });
  const dismissed = { ...perfect, 'V-101': { verdict: 'fp', priority: null, response: 'fp' } };
  assert.equal(V.triageFlags(dismissed).fps, false);
  const overP1 = { ...perfect, 'V-103': { verdict: 'tp', priority: 'P1', response: 'emergency' } };
  assert.equal(V.triageFlags(overP1).p1, false);
  const { 'V-109': _, ...partial } = perfect;
  assert.equal(V.triageFlags(partial).overall, false);
});

test('Vulnerability triage: data integrity', () => {
  const ids = new Set();
  for (const f of V.FINDINGS) {
    assert.ok(!ids.has(f.id)); ids.add(f.id);
    assert.ok(V.ASSETS[f.host], f.host);
    assert.ok(V.RESPONSES[f.answer.response]);
    assert.ok(V.POLICY.some(([p]) => p === f.answer.priority));
    assert.equal(f.answer.verdict === 'fp', f.answer.response === 'fp');
  }
  // Context must matter: at least one lower-scored finding outranks a higher-scored one.
  const rank = (p) => +p.slice(1);
  const tps = V.FINDINGS.filter((f) => f.answer.verdict === 'tp');
  assert.ok(tps.some((a) => tps.some((b) => a.cvss < b.cvss && rank(a.answer.priority) < rank(b.answer.priority))));
});
