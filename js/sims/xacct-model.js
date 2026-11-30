// Cross-account role model: trust policy (who may assume), caller identity policy (may they call
// sts:AssumeRole), and the role's permissions policy (what the session can do). Unit tested.

import { evaluate, wildcardToRegExp, conditionMatches } from './iam-eval.js';

const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Does a trust-policy Principal block match the caller? */
export function principalMatches(principal, caller) {
  if (principal === '*' || principal?.AWS === '*') return { ok: true, wildcard: true };
  for (const p of arr(principal?.AWS)) {
    if (p === caller.arn) return { ok: true, how: 'exact principal ARN' };
    if (p === `arn:aws:iam::${caller.account}:root` || p === caller.account) return { ok: true, how: `the whole account ${caller.account} (delegated to that account's IAM policies)` };
  }
  return { ok: false };
}

/** Evaluate a role trust policy for sts:AssumeRole. */
export function evaluateTrust(doc, caller, context = {}) {
  let allow = null, deny = null, nearMiss = null;
  for (const st of arr(doc?.Statement)) {
    if (!arr(st.Action).some((a) => wildcardToRegExp(a).test('sts:AssumeRole'))) continue;
    const pm = principalMatches(st.Principal, caller);
    if (!pm.ok) continue;
    if (!conditionMatches(st.Condition, context)) { nearMiss = st; continue; }
    if (st.Effect === 'Deny') deny = st; else if (st.Effect === 'Allow') allow = { st, pm };
  }
  if (deny) return { ok: false, reason: 'An explicit Deny in the trust policy matches.' };
  if (allow) return { ok: true, wildcard: !!allow.pm.wildcard, reason: allow.pm.wildcard ? 'Principal "*" lets ANY AWS account assume this role.' : `Trust policy allows ${allow.pm.how}${allow.st.Condition ? ' and its conditions are met' : ''}.` };
  if (nearMiss) return { ok: false, reason: 'The principal is trusted, but the trust policy’s Condition is not met (e.g. MFA or ExternalId).' };
  return { ok: false, reason: `The trust policy does not trust ${caller.arn}.` };
}

/** Full AssumeRole decision: identity side (caller's own account) AND trust side (role's account). */
export function assumeRole(s, docs, caller, context) {
  const steps = [];
  let identityOk;
  if (caller.identityPolicy === 'external') {
    identityOk = true;
    steps.push({ label: `${caller.name}: identity policy in account ${caller.account}`, pass: true, reason: 'Managed by the other account — assumed to allow sts:AssumeRole.' });
  } else {
    const idDoc = caller.identityPolicy === 'editable' ? docs.identity : caller.identityPolicy;
    const r = evaluate([idDoc], { action: 'sts:AssumeRole', resource: s.roleArn, context });
    identityOk = r.decision === 'Allow';
    steps.push({ label: `${caller.name}: identity policy allows sts:AssumeRole on the role`, pass: identityOk, reason: identityOk ? 'Allowed by the caller’s own identity policy.' : `Caller’s identity policy result: ${r.decision}. Both sides must allow cross-account access.` });
  }
  const t = evaluateTrust(docs.trust, caller, context);
  steps.push({ label: 'Role trust policy trusts the caller', pass: t.ok, reason: t.reason, wildcard: t.wildcard });
  return { ok: identityOk && t.ok, steps, wildcard: t.wildcard };
}

export function sessionCan(docs, action, resource) {
  return evaluate([docs.permissions], { action, resource, context: {} }).decision === 'Allow';
}

export function parseDocs(texts) {
  const out = {}, errors = [];
  for (const [k, v] of Object.entries(texts)) {
    try { out[k] = JSON.parse(v); } catch (e) { errors.push(`${k}: ${e.message}`); }
  }
  return { docs: out, errors };
}

/**
 * tests: [{ name, kind: 'assume', caller, context, expect } | { name, kind: 'session', action, resource, expect }]
 * Session tests are only meaningful once the intended principal can assume the role.
 */
export function runXacct(s, docs) {
  return s.tests.map((t) => {
    if (t.kind === 'assume') {
      const caller = s.callers[t.caller];
      const r = assumeRole(s, docs, caller, t.context || {});
      return { ...t, got: r.ok, pass: r.ok === t.expect && !r.wildcard, steps: r.steps, detail: r.wildcard ? 'Trust policy uses Principal "*" — never trust every AWS account.' : r.steps.find((x) => !x.pass)?.reason || r.steps.at(-1).reason };
    }
    const ok = sessionCan(docs, t.action, t.resource);
    return { ...t, got: ok, pass: ok === t.expect, detail: `${t.action} on ${t.resource}: ${ok ? 'Allow' : 'Deny'} by the role’s permissions policy.` };
  });
}

const pretty = (o) => JSON.stringify(o, null, 2);

export const XACCT_SCENARIOS = {
  dev: {
    title: 'Developers read production reports',
    brief: 'Developer **alice** in the dev account (111111111111) needs **read-only** access to the `reports-prod` bucket in the prod account (222222222222), using a role, and only when she has signed in with **MFA**. **bob** in the same dev account has a broad policy but must **not** get in. Fix the three policies.',
    roleArn: 'arn:aws:iam::222222222222:role/ReportsReadOnly',
    callers: {
      alice: { name: 'alice (dev)', arn: 'arn:aws:iam::111111111111:user/alice', account: '111111111111', identityPolicy: 'editable' },
      bob: { name: 'bob (dev)', arn: 'arn:aws:iam::111111111111:user/bob', account: '111111111111', identityPolicy: { Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: 'sts:AssumeRole', Resource: '*' }] } },
    },
    start: {
      trust: pretty({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Principal: { AWS: 'arn:aws:iam::111111111111:root' }, Action: 'sts:AssumeRole' }] }),
      permissions: pretty({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: 's3:*', Resource: '*' }] }),
      identity: pretty({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: 'ec2:Describe*', Resource: '*' }] }),
    },
    tabs: [['trust', 'Prod account: role trust policy'], ['permissions', 'Prod account: role permissions policy'], ['identity', 'Dev account: alice’s identity policy']],
    tests: [
      { name: 'alice (signed in with MFA) can assume the role', kind: 'assume', caller: 'alice', context: { 'aws:MultiFactorAuthPresent': 'true' }, expect: true },
      { name: 'alice without MFA is refused', kind: 'assume', caller: 'alice', context: { 'aws:MultiFactorAuthPresent': 'false' }, expect: false },
      { name: 'bob is refused even with MFA and a broad policy', kind: 'assume', caller: 'bob', context: { 'aws:MultiFactorAuthPresent': 'true' }, expect: false },
      { name: 'Session can read an object in reports-prod', kind: 'session', action: 's3:GetObject', resource: 'arn:aws:s3:::reports-prod/2026/q3.csv', expect: true },
      { name: 'Session can list reports-prod', kind: 'session', action: 's3:ListBucket', resource: 'arn:aws:s3:::reports-prod', expect: true },
      { name: 'Session cannot write to reports-prod', kind: 'session', action: 's3:PutObject', resource: 'arn:aws:s3:::reports-prod/new.csv', expect: false },
      { name: 'Session cannot read other buckets (payroll-prod)', kind: 'session', action: 's3:GetObject', resource: 'arn:aws:s3:::payroll-prod/salaries.csv', expect: false },
    ],
  },
  vendor: {
    title: 'Third-party auditor (confused deputy)',
    brief: 'An audit vendor (account 333333333333) needs read-only access to your CloudTrail log bucket `cloudtrail-logs-222222222222`. The vendor serves many customers, so require the **ExternalId** `audit-7f3k` that the vendor gave you — this stops another of the vendor’s customers from tricking the vendor into accessing your account.',
    roleArn: 'arn:aws:iam::222222222222:role/AuditReadOnly',
    callers: {
      vendor: { name: 'audit vendor', arn: 'arn:aws:iam::333333333333:role/AuditorService', account: '333333333333', identityPolicy: 'external' },
      stranger: { name: 'unknown account', arn: 'arn:aws:iam::444444444444:user/mallory', account: '444444444444', identityPolicy: 'external' },
    },
    start: {
      trust: pretty({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Principal: { AWS: '*' }, Action: 'sts:AssumeRole' }] }),
      permissions: pretty({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: ['s3:GetObject', 's3:DeleteObject'], Resource: '*' }] }),
    },
    tabs: [['trust', 'Your account: role trust policy'], ['permissions', 'Your account: role permissions policy']],
    tests: [
      { name: 'Vendor with the correct ExternalId can assume the role', kind: 'assume', caller: 'vendor', context: { 'sts:ExternalId': 'audit-7f3k' }, expect: true },
      { name: 'Vendor without an ExternalId is refused', kind: 'assume', caller: 'vendor', context: {}, expect: false },
      { name: 'Vendor with a wrong ExternalId is refused', kind: 'assume', caller: 'vendor', context: { 'sts:ExternalId': 'other-customer-id' }, expect: false },
      { name: 'An unrelated account is refused', kind: 'assume', caller: 'stranger', context: { 'sts:ExternalId': 'audit-7f3k' }, expect: false },
      { name: 'Session can read log objects', kind: 'session', action: 's3:GetObject', resource: 'arn:aws:s3:::cloudtrail-logs-222222222222/AWSLogs/x.json.gz', expect: true },
      { name: 'Session can list the log bucket', kind: 'session', action: 's3:ListBucket', resource: 'arn:aws:s3:::cloudtrail-logs-222222222222', expect: true },
      { name: 'Session cannot delete logs', kind: 'session', action: 's3:DeleteObject', resource: 'arn:aws:s3:::cloudtrail-logs-222222222222/AWSLogs/x.json.gz', expect: false },
      { name: 'Session cannot read other buckets', kind: 'session', action: 's3:GetObject', resource: 'arn:aws:s3:::reports-prod/q3.csv', expect: false },
    ],
  },
};
