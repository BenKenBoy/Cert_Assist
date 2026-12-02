import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/sims/apigw-model.js';
import * as B from '../js/sims/backup-model.js';
import * as F from '../js/sims/forensics-model.js';

const apigw = (k, p) => A.runApigw(k, { ...A.defaultApigwCfg(k), ...p });
const apigwPass = (k, p) => { const r = apigw(k, p); return !r.error && r.checks.every((c) => c.pass); };

test('API Gateway: defaults fail; intended configurations pass', () => {
  for (const k of Object.keys(A.APIGW_SCENARIOS)) assert.equal(apigwPass(k, {}), false, k);
  assert.ok(apigwPass('tiers', { plans: { free: { rate: 10, burst: 20, quota: 10000 }, premium: { rate: 100, burst: 300, quota: null } } }));
  assert.ok(apigwPass('shared', { stages: { 'checkout-api': { rate: 10000, burst: 5000 }, 'ingest-api': { rate: 7000, burst: 2000 } } }));
  assert.ok(apigwPass('cache', { enabled: true, ttl: 300, keys: { id: true, currency: true, utm: false }, requireAuth: true }));
});

test('API Gateway: token buckets and classic mistakes', () => {
  // A stage limit alone protects the backend but punishes well-behaved clients.
  assert.equal(apigwPass('tiers', { stages: { weather: { rate: 500, burst: 500 } } }), false);
  // A premium burst too small for the spike throttles the paying customer.
  const small = apigw('tiers', { plans: { free: { rate: 10, burst: 20, quota: 10000 }, premium: { rate: 100, burst: 100, quota: null } } });
  assert.equal(small.checks.find((c) => /premium-c/.test(c.name)).pass, false);
  // A rate above the burst still sustains the rate (100 ms ticks).
  const sim = A.simulateThrottle({ seconds: 5, clients: [{ id: 'x', plan: null, api: 'a', demand: () => 8000 }], apis: ['a'], plans: [] }, { plans: {}, stages: { a: { rate: 6000, burst: 1000 } } });
  assert.ok(Math.abs(sim.series[4].x - 6000) < 1);
  assert.match(apigw('tiers', { plans: { free: { rate: 10, burst: null, quota: null }, premium: { rate: null, burst: null, quota: null } } }).error, /both a rate and a burst/);
  assert.match(apigw('shared', { stages: { 'checkout-api': { rate: 20000, burst: 5000 }, 'ingest-api': { rate: 1, burst: 1 } } }).error, /account limits/);
});

test('API Gateway cache: keys, TTL, invalidation, API type', () => {
  const base = { enabled: true, ttl: 300, keys: { id: true, currency: true, utm: false }, requireAuth: true };
  const c = A.cacheEstimate(A.APIGW_SCENARIOS.cache, { ...A.defaultApigwCfg('cache'), ...base });
  assert.equal(c.keys, 1500);
  assert.ok(c.misses < 10);
  assert.equal(apigwPass('cache', { ...base, keys: { id: true, currency: false, utm: false } }), false); // wrong currency served
  assert.equal(apigwPass('cache', { ...base, keys: { id: true, currency: true, utm: true } }), false);   // hit ratio collapses
  assert.equal(apigwPass('cache', { ...base, ttl: 3600 }), false);                                        // stale prices
  assert.equal(apigwPass('cache', { ...base, requireAuth: false }), false);                               // bot flushes cache
  assert.equal(apigwPass('cache', { ...base, size: 1.6 }), false);                                        // oversized
  assert.equal(apigwPass('cache', { ...base, cachePost: true }), false);
  assert.match(apigw('cache', { ...base, apiType: 'HTTP' }).error, /HTTP APIs/);
  assert.match(apigw('cache', { ...base, ttl: 4000 }).error, /3,600/);
});

const R = (o) => ({ ...B.newRule(), ...o });
const backup = (k, p) => B.runBackup(k, { ...B.defaultBackupCfg(), ...p });
const backupPass = (k, p) => { const r = backup(k, p); return !r.error && r.checks.every((c) => c.pass); };
const STORE_OK = { select: ['tier=gold'], rules: [R({ name: 'pitr', continuous: true, retain: 14 }), R({ name: 'daily', retain: 35, copy: 'region' }), R({ name: 'monthly', freq: 'monthly', retain: 365, coldAfter: 30 })] };
const RANSOM_OK = { select: ['backup=critical'], rules: [R({ name: 'daily', retain: 35, copy: 'account' })], lock: { mode: 'compliance', min: 35, max: null, grace: 3 } };
const RECORDS_OK = { select: ['app=ledger'], rules: [R({ name: 'daily', retain: 30 }), R({ name: 'monthly', freq: 'monthly', retain: 2555, coldAfter: 30 })] };

test('AWS Backup: defaults fail; intended plans pass', () => {
  for (const k of Object.keys(B.BACKUP_SCENARIOS)) assert.equal(backupPass(k, {}), false, k);
  assert.ok(backupPass('store', STORE_OK));
  assert.ok(backupPass('ransomware', RANSOM_OK));
  assert.ok(backupPass('records', RECORDS_OK));
});

test('AWS Backup: service rules are enforced', () => {
  assert.match(backup('store', { ...STORE_OK, rules: [R({ continuous: true, retain: 60 })] }).error, /35 days/);
  assert.match(backup('records', { ...RECORDS_OK, rules: [R({ retain: 35, coldAfter: 10 })] }).error, /≥ 100 days/);
  assert.match(backup('ransomware', { ...RANSOM_OK, lock: { mode: 'compliance', min: 35, max: null, grace: 1 } }).error, /at least 3 days/);
  assert.match(backup('store', { rules: [R({ name: 'a' }), R({ name: 'a' })] }).error, /Two rules/);
});

test('AWS Backup: classic design mistakes fail', () => {
  const swap = (base, i, o) => ({ ...base, rules: base.rules.map((r, j) => (j === i ? { ...r, ...o } : r)) });
  assert.equal(backupPass('store', swap(STORE_OK, 0, { continuous: false, freq: 'hourly' })), false);  // RPO 60 min > 15
  assert.equal(backupPass('store', { ...STORE_OK, select: ['env=prod'] }), false);                     // ec2-web backed up
  assert.equal(backupPass('store', swap(STORE_OK, 2, { coldAfter: null })), false);                   // over budget
  assert.equal(backupPass('store', swap(STORE_OK, 1, { copy: 'none' })), false);                      // no DR copy
  assert.equal(backupPass('ransomware', { ...RANSOM_OK, lock: { mode: 'governance', min: 35, max: null, grace: null } }), false);
  assert.equal(backupPass('ransomware', { ...RANSOM_OK, lock: { ...RANSOM_OK.lock, min: 60 } }), false); // copy jobs fail
  assert.equal(backupPass('ransomware', { ...RANSOM_OK, lock: { ...RANSOM_OK.lock, grace: 7 } }), false);
  assert.equal(backupPass('ransomware', swap(RANSOM_OK, 0, { copy: 'region' })), false);
  assert.equal(backupPass('records', swap(RECORDS_OK, 1, { retain: null, coldAfter: 30 })), false);  // kept forever
  // Lifecycle on a resource type without cold storage is ignored, with a note.
  const r = backup('store', swap(STORE_OK, 2, { coldAfter: 30 }));
  assert.ok(r.notes.some((n) => /ignored/.test(n)));
});

test('Forensics: order of volatility scoring', () => {
  const ideal = ['regs', 'ram', 'net', 'tmp', 'disk', 'logs', 'topo', 'archive'];
  assert.equal(F.scoreOrder(ideal).correct, true);
  assert.equal(F.scoreOrder(['regs', 'net', 'ram', 'tmp', 'disk', 'logs', 'topo', 'archive']).correct, true); // same tier either way
  const swapped = F.scoreOrder(['regs', 'ram', 'net', 'disk', 'tmp', 'logs', 'topo', 'archive']);
  assert.equal(swapped.inversions, 1);
  assert.deepEqual(swapped.misplaced.sort(), ['disk', 'tmp']);
  assert.equal(F.scoreOrder([...ideal].reverse()).inversions, 27);
  for (const seed of [1, 7, 42, 999]) assert.equal(F.scoreOrder(F.startOrder(seed)).correct, false);
  assert.equal(F.FIRST_ACTIONS.options.filter((o) => o.best).length, 1);
});

test('Forensics: chain-of-custody review', () => {
  const defects = F.CASE.entries.filter((e) => e.defect).map((e) => e.id);
  assert.deepEqual(defects, [3, 4, 7, 9, 10]);
  assert.equal(F.scoreCustody(defects).perfect, true);
  const r = F.scoreCustody([3, 4, 6]);
  assert.deepEqual(r.missed, [7, 9, 10]);
  assert.deepEqual(r.falseFlags, [6]);
  for (const e of F.CASE.entries) if (!e.defect) assert.ok(F.CASE.notDefects[e.id], `explanation for sound entry ${e.id}`);
});
