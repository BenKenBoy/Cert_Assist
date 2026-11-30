import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as FW from '../js/sims/firewall-model.js';
import { hexDigest, bitDiff } from '../js/sims/crypto-util.js';
import { analyze, sle, ale } from '../js/sims/risk-model.js';

test('firewall: first match wins and implicit deny applies', () => {
  const rules = [
    { action: 'deny', proto: 'any', src: '203.0.113.66', dst: 'any', port: 'any' },
    { action: 'allow', proto: 'tcp', src: 'any', dst: '10.0.1.10', port: '443' },
  ];
  assert.deepEqual(FW.evaluate(rules, { proto: 'tcp', src: '203.0.113.66', dst: '10.0.1.10', port: 443 }), { action: 'deny', index: 0 });
  assert.deepEqual(FW.evaluate(rules, { proto: 'tcp', src: '1.2.3.4', dst: '10.0.1.10', port: 443 }), { action: 'allow', index: 1 });
  assert.deepEqual(FW.evaluate(rules, { proto: 'tcp', src: '1.2.3.4', dst: '10.0.1.10', port: 80 }), { action: 'deny', index: -1 });
});

test('firewall: CIDR, port ranges and validation', () => {
  assert.ok(FW.addrMatches('10.0.50.0/24', '10.0.50.200'));
  assert.ok(!FW.addrMatches('10.0.50.0/24', '10.0.51.1'));
  assert.ok(FW.portMatches('1024-65535', 50000));
  assert.ok(!FW.portMatches('1024-65535', 80));
  assert.equal(FW.validateRule({ action: 'allow', proto: 'tcp', src: '10.0.0.0/33', dst: 'any', port: '443' }).length, 1);
  assert.equal(FW.validateRule({ action: 'allow', proto: 'icmp', src: 'any', dst: 'any', port: '22' }).length, 1);
});

test('firewall: shadowed rule detection', () => {
  const rules = [
    { action: 'allow', proto: 'tcp', src: 'any', dst: '10.0.1.10', port: 'any' },
    { action: 'deny', proto: 'tcp', src: '203.0.113.66', dst: '10.0.1.10', port: '443' },
  ];
  assert.deepEqual(FW.shadowed(rules), [false, true]);
});

test('hashing: deterministic, fixed length, avalanche', async () => {
  const a = await hexDigest('SHA-256', 'abc');
  assert.equal(a, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const b = await hexDigest('SHA-256', 'abd');
  const diff = bitDiff(a, b).filter(Boolean).length;
  assert.equal(bitDiff(a, a).filter(Boolean).length, 0);
  assert.ok(diff > 80 && diff < 176, `expected ~128 differing bits, got ${diff}`);
});

test('risk: SLE/ALE formulas and control value', () => {
  assert.equal(sle(100000, 0.25), 25000);
  assert.equal(ale(25000, 2), 50000);
  const r = analyze({ assetValue: 2500, ef: 1, aro: 4, controlCost: 3000, aroAfter: 1 });
  assert.equal(r.before.ale, 10000);
  assert.equal(r.after.ale, 2500);
  assert.equal(r.net, 4500);
  assert.equal(r.worthIt, true);
});

import { LOG_SCENARIOS, gradeFlags, gradeAnswers } from '../js/sims/log-model.js';
import { PKI_SCENARIOS, validateChain, hostMatches } from '../js/sims/pki-model.js';

test('logs: grading flags and answers', () => {
  for (const sc of Object.values(LOG_SCENARIOS)) {
    const iocs = sc.lines.filter((l) => l.ioc).map((l) => l.id);
    assert.ok(iocs.length >= 3);
    assert.equal(gradeFlags(sc, iocs).pass, true);
    assert.equal(gradeFlags(sc, iocs.slice(1)).pass, false);
    assert.equal(gradeAnswers(sc, sc.questions.map((q) => q.answer)).pass, true);
    for (const q of sc.questions) assert.ok(q.answer < q.choices.length);
  }
  const sc = LOG_SCENARIOS.spray;
  const all = sc.lines.map((l) => l.id);
  assert.equal(gradeFlags(sc, all).pass, false, 'flagging everything is not a pass');
});

test('PKI: wildcard matches exactly one label', () => {
  assert.ok(hostMatches('*.example.com', 'api.example.com'));
  assert.ok(!hostMatches('*.example.com', 'api.dev.example.com'));
  assert.ok(!hostMatches('*.example.com', 'example.com'));
  assert.ok(hostMatches('Shop.Example.com', 'shop.example.com'));
});

test('PKI: valid chain passes; wrong order and distractor fail', () => {
  const g = PKI_SCENARIOS.good;
  assert.equal(validateChain(g, ['leaf', 'int2', 'root']).valid, true);
  assert.equal(validateChain(g, ['leaf', 'root', 'int2']).valid, false);
  assert.equal(validateChain(g, ['leaf', 'int1', 'root']).valid, false);
  assert.equal(validateChain(g, ['leaf', 'int2']).valid, false, 'incomplete chain');
});

test('PKI: each broken scenario fails for the diagnosed reason', () => {
  const failed = (k, chain) => validateChain(PKI_SCENARIOS[k], chain).checks.filter((c) => !c.pass).map((c) => c.name).join(' | ');
  assert.match(failed('expired', ['leaf', 'int1', 'root']), /Issuing CA 1 is within its validity/);
  assert.match(failed('mismatch', ['leaf', 'int2', 'root']), /Name matches/);
  assert.match(failed('revoked', ['leaf', 'int2', 'root']), /not revoked/);
  assert.match(failed('untrusted', ['leaf', 'iroot']), /trust store/);
  for (const k of ['expired', 'mismatch', 'revoked', 'untrusted']) assert.equal(validateChain(PKI_SCENARIOS[k], PKI_SCENARIOS[k].certs.map((c) => c.id)).valid, false);
});
