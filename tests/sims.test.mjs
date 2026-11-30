import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../js/sims/iam-eval.js';
import * as S3 from '../js/sims/s3-model.js';

test('IAM: explicit deny beats allow; no match is implicit deny', () => {
  const p = { Statement: [{ Effect: 'Allow', Action: 'ec2:*', Resource: '*' }, { Effect: 'Deny', Action: 'ec2:TerminateInstances', Resource: '*' }] };
  assert.equal(evaluate([p], { action: 'ec2:StartInstances', resource: 'x' }).decision, 'Allow');
  assert.equal(evaluate([p], { action: 'ec2:TerminateInstances', resource: 'x' }).decision, 'ExplicitDeny');
  assert.equal(evaluate([p], { action: 's3:GetObject', resource: 'x' }).decision, 'ImplicitDeny');
});

test('IAM: conditions (IpAddress CIDR, Bool) and resource wildcards', () => {
  const p = { Statement: [
    { Effect: 'Allow', Action: 's3:GetObject', Resource: 'arn:aws:s3:::b/*', Condition: { IpAddress: { 'aws:SourceIp': '203.0.113.0/24' } } },
    { Effect: 'Deny', Action: 's3:*', Resource: '*', Condition: { Bool: { 'aws:SecureTransport': 'false' } } },
  ] };
  const req = (ip, tls) => ({ action: 's3:GetObject', resource: 'arn:aws:s3:::b/k', context: { 'aws:SourceIp': ip, 'aws:SecureTransport': tls } });
  assert.equal(evaluate([p], req('203.0.113.9', 'true')).decision, 'Allow');
  assert.equal(evaluate([p], req('198.51.100.1', 'true')).decision, 'ImplicitDeny');
  assert.equal(evaluate([p], req('203.0.113.9', 'false')).decision, 'ExplicitDeny');
});

test('S3: bucket naming rules and global uniqueness', () => {
  assert.equal(S3.validateBucketName('acme-reports-2026').length, 0);
  assert.ok(S3.validateBucketName('My_Bucket').length);
  assert.ok(S3.validateBucketName('ab').length);
  assert.ok(S3.validateBucketName('192.168.1.1').length);
  assert.ok(S3.validateBucketName('a..b').length);
  assert.match(S3.validateBucketName('images')[0], /globally unique/);
});

test('S3: versioning, delete markers and restore', () => {
  const b = S3.createBucket('x-bucket', 'us-east-1');
  S3.putObject(b, 'k', 10);
  S3.putObject(b, 'k', 20);
  assert.equal(b.objects.k.length, 1, 'unversioned overwrite keeps one version');
  S3.setVersioning(b, 'Enabled');
  S3.putObject(b, 'k', 30);
  assert.equal(b.objects.k.length, 2);
  const r = S3.deleteObject(b, 'k');
  assert.ok(r.marker);
  assert.equal(S3.latest(b, 'k'), null);
  S3.deleteVersion(b, 'k', r.marker.versionId);
  assert.equal(S3.latest(b, 'k').size, 30);
  assert.throws(() => S3.setVersioning(b, 'Disabled'));
});

test('S3: lifecycle validation and transitions over time', () => {
  assert.ok(S3.validateLifecycleRule({ transitions: [{ days: 10, storageClass: 'STANDARD_IA' }] }).length);
  const rule = { prefix: 'logs/', transitions: [{ days: 30, storageClass: 'STANDARD_IA' }, { days: 90, storageClass: 'GLACIER' }], expireDays: 365 };
  assert.deepEqual(S3.validateLifecycleRule(rule), []);
  const b = S3.createBucket('y-bucket', 'us-east-1');
  b.lifecycle.push(rule);
  S3.putObject(b, 'logs/a', 1);
  S3.putObject(b, 'other', 1);
  S3.advanceDays(b, 30);
  assert.equal(S3.latest(b, 'logs/a').storageClass, 'STANDARD_IA');
  assert.equal(S3.latest(b, 'other').storageClass, 'STANDARD');
  S3.advanceDays(b, 60);
  assert.equal(S3.latest(b, 'logs/a').storageClass, 'GLACIER');
  S3.advanceDays(b, 300);
  assert.equal(S3.latest(b, 'logs/a'), null);
});

test('S3: Block Public Access overrides a public policy', () => {
  const b = S3.createBucket('z-bucket', 'us-east-1');
  b.publicReadPolicy = true;
  assert.equal(S3.publicAccessResult(b).public, false);
  b.blockPublicAccess = false;
  assert.equal(S3.publicAccessResult(b).public, true);
});
