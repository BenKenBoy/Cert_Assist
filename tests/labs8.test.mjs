import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/sims/lambda-model.js';
import * as M from '../js/sims/storage-model.js';
import * as W from '../js/sims/wifi-model.js';

const run = (k, p) => L.runLambda(L.LAMBDA_SCENARIOS[k], { ...L.defaultLambdaCfg(), ...p }, k);
const pass = (k, p) => { const r = run(k, p); return !r.error && r.checks.every((c) => c.pass); };

test('Lambda: defaults fail; intended configurations pass', () => {
  for (const k of Object.keys(L.LAMBDA_SCENARIOS)) assert.equal(pass(k, {}), false, k);
  assert.ok(pass('neighbour', { reserved: { checkout: 100, resize: 300 } }));
  assert.ok(pass('coldstart', { provisioned: 50 }));
  assert.ok(pass('sqs', { esmMax: 50, visibility: 180, maxReceive: 5 }));
});

test('Lambda: rules and classic mistakes', () => {
  assert.match(run('neighbour', { reserved: { checkout: 500, resize: 450 } }).error, /at least 100/);
  assert.match(run('coldstart', { provisioned: 50, snapStart: true }).error, /SnapStart/);
  assert.equal(pass('neighbour', { reserved: { resize: 400 } }), false);           // checkout not guaranteed
  assert.equal(pass('neighbour', { reserved: { checkout: 100, resize: 0 } }), false); // events expire
  assert.equal(pass('coldstart', { snapStart: true }), false);                     // faster, not fast enough
  assert.equal(pass('sqs', { reserved: { ingest: 50 }, visibility: 180, maxReceive: 2 }), false); // throttling → DLQ
  const a = L.allocate([{ id: 'x', demand: 900 }, { id: 'y', demand: 300 }], {});
  assert.equal(Math.round(a.alloc.x + a.alloc.y), 1000);
});

test('Storage: filters exclude for the right reasons', () => {
  const pick = (f) => M.filterServices({ ...M.defaultFilters(), ...f }).filter((r) => r.ok).map((r) => r.id);
  assert.deepEqual(pick({ kind: 'block', iops: 150000, shared: 'yes' }), ['io2']);
  assert.ok(!pick({ kind: 'block', iops: 100000 }).includes('gp3'));
  assert.ok(pick({ kind: 'block', iops: 80000 }).includes('gp3'));
  assert.deepEqual(pick({ protocol: 'smb', multiAz: 'yes' }).sort(), ['fsxOntap', 'fsxWindows']);
  assert.ok(!pick({ boot: 'yes' }).includes('st1'));
  assert.ok(!pick({ persistent: 'yes' }).includes('instanceStore'));
});

test('Storage: workloads grade correctly', () => {
  const right = Object.fromEntries(M.WORKLOADS.map((w) => [w.id, w.accept[0]]));
  assert.ok(M.gradeWorkloads(right).every((x) => x.pass));
  assert.equal(M.gradeWorkloads({ ...right, w2: 'gp3' })[1].pass, false);
  for (const w of M.WORKLOADS) for (const a of w.accept) assert.ok(M.SERVICES[a], a);
});

test('Wi-Fi: defaults fail; a sound configuration meets every requirement', () => {
  const d = W.defaultWifiCfg();
  for (const id of Object.keys(W.NETWORKS)) assert.equal(W.checkNetwork(id, d[id]).every((x) => x.pass), false, id);
  const corp = { ...d.corp, security: 'wpa3ent', eap: 'eaptls', certValidation: true, wps: false, vlan: 'corp' };
  const guest = { ...d.guest, security: 'owe', isolation: true, vlan: 'guest', captive: true, wps: false };
  const sensors = { ...d.sensors, security: 'wpa2psk', pmf: 'optional', passphrase: 'v7#Qe9!pLm2@Xz4rT8w&', vlan: 'iot', wps: false };
  assert.ok(W.checkNetwork('corp', corp).every((x) => x.pass));
  assert.ok(W.checkNetwork('guest', guest).every((x) => x.pass));
  assert.ok(W.checkNetwork('sensors', sensors).every((x) => x.pass));
  // WPA3 forces PMF; legacy sensors break with WPA3 or PMF required.
  assert.equal(W.effectivePmf({ security: 'wpa3sae', pmf: 'off' }), 'required');
  assert.equal(W.checkNetwork('sensors', { ...sensors, security: 'wpa3sae' })[1].pass, false);
  assert.equal(W.checkNetwork('sensors', { ...sensors, pmf: 'required' })[1].pass, false);
});

test('Wi-Fi: attacks and passphrases', () => {
  assert.ok(W.passphraseStrong('v7#Qe9!pLm2@Xz4rT8w&'));
  assert.equal(W.passphraseStrong('Northwind2024!'), false);
  assert.equal(W.passphraseStrong('correcthorsebatterystaple'), false); // one character class
  const base = W.defaultWifiCfg().corp;
  const evil = (c) => W.attacks('corp', c).find((a) => a.attack.startsWith('Evil twin')).result;
  assert.equal(evil({ ...base, security: 'wpa2ent', eap: 'peap', certValidation: false }), 'succeeds');
  assert.equal(evil({ ...base, security: 'wpa3ent', eap: 'eaptls', certValidation: true }), 'blocked');
  const deauth = (c) => W.attacks('corp', c).find((a) => a.attack.startsWith('Deauth')).result;
  assert.equal(deauth({ ...base, security: 'wpa2psk', pmf: 'optional' }), 'succeeds');
  assert.equal(deauth({ ...base, security: 'wpa3sae', pmf: 'off' }), 'blocked');
  assert.equal(W.warnings({ hidden: true, macFilter: true }).length, 2);
});
