// Pure AWS KMS authorization model. Unit tested.
//
// The key policy is the primary control: no IAM policy can grant access to a KMS key unless the
// key policy allows it. A key-policy statement whose principal is an account root
// ("arn:aws:iam::<acct>:root") delegates to that account's IAM policies. A statement naming a
// role ARN directly grants that role access on its own (in the key's account).
// Cross-account callers always need BOTH the key policy and their own IAM policy.
// An explicit Deny in either wins.

import { evaluate, wildcardToRegExp, conditionMatches } from './iam-eval.js';

const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
export const KEY_ARN = 'arn:aws:kms:us-east-1:111111111111:key/1234abcd-12ab-34cd-56ef-1234567890ab';
export const ADMIN_ACTIONS = ['kms:Create*', 'kms:Describe*', 'kms:Enable*', 'kms:List*', 'kms:Put*', 'kms:Update*', 'kms:Revoke*', 'kms:Disable*', 'kms:Get*', 'kms:Delete*', 'kms:TagResource', 'kms:UntagResource', 'kms:ScheduleKeyDeletion', 'kms:CancelKeyDeletion', 'kms:RotateKeyOnDemand'];
export const USER_ACTIONS = ['kms:Encrypt', 'kms:Decrypt', 'kms:ReEncrypt*', 'kms:GenerateDataKey*', 'kms:DescribeKey'];

/** 'direct' when the statement names the caller (or "*"), 'root' when it names the caller's account. */
export function principalKind(p, caller) {
  if (p === '*' || p?.AWS === '*') return 'direct';
  const list = arr(p?.AWS);
  if (list.includes(caller.arn)) return 'direct';
  if (list.includes(`arn:aws:iam::${caller.account}:root`) || list.includes(caller.account)) return 'root';
  return null;
}

function matching(doc, caller, req) {
  return arr(doc?.Statement).map((st) => ({ st, kind: principalKind(st.Principal, caller) }))
    .filter(({ st, kind }) => kind
      && arr(st.Action).some((a) => wildcardToRegExp(a).test(req.action))
      && arr(st.Resource ?? '*').some((r) => wildcardToRegExp(r).test(KEY_ARN))
      && conditionMatches(st.Condition, req.context || {}));
}

const sid = (st) => (st.Sid ? `"${st.Sid}"` : 'a statement');

/** Returns { allow, reason }. */
export function authorizeKms(keyAccount, doc, caller, req) {
  const ms = matching(doc, caller, req);
  const deny = ms.find((m) => m.st.Effect === 'Deny');
  if (deny) return { allow: false, reason: `Explicit Deny in the key policy (${sid(deny.st)}).` };
  const id = caller.identity ? evaluate([caller.identity], { action: req.action, resource: KEY_ARN, context: req.context || {} }) : { decision: 'ImplicitDeny' };
  if (id.decision === 'ExplicitDeny') return { allow: false, reason: 'Explicit Deny in the caller’s IAM policy.' };
  const idAllow = id.decision === 'Allow';
  const direct = ms.find((m) => m.st.Effect === 'Allow' && m.kind === 'direct');
  const root = ms.find((m) => m.st.Effect === 'Allow' && m.kind === 'root');
  if (caller.account === keyAccount) {
    if (direct) return { allow: true, reason: `Key policy ${sid(direct.st)} names this principal directly.` };
    if (root && idAllow) return { allow: true, reason: `Key policy ${sid(root.st)} delegates to IAM, and the caller’s IAM policy allows it.` };
    if (root) return { allow: false, reason: `Key policy ${sid(root.st)} delegates to IAM, but the caller’s IAM policy does not allow ${req.action}.` };
    return { allow: false, reason: idAllow ? 'The IAM policy allows it, but the key policy neither allows this principal nor delegates to IAM (no account-root statement), so IAM cannot grant access.' : 'Nothing in the key policy allows this principal.' };
  }
  const kp = direct || root;
  if (kp && idAllow) return { allow: true, reason: `Cross-account: key policy ${sid(kp.st)} AND the caller’s IAM policy both allow it.` };
  return { allow: false, reason: `Cross-account access needs both: key policy ${kp ? 'allows' : 'does not allow'}, caller’s IAM policy ${idAllow ? 'allows' : 'does not allow'}.` };
}

export function runKms(s, doc) {
  return s.tests.map((t) => {
    const r = authorizeKms(s.account, doc, s.callers[t.caller], t);
    return { ...t, got: r.allow, pass: r.allow === t.expect, reason: r.reason };
  });
}

const pretty = (o) => JSON.stringify(o, null, 2);
const ROOT = { Sid: 'EnableIAMUserPermissions', Effect: 'Allow', Principal: { AWS: 'arn:aws:iam::111111111111:root' }, Action: 'kms:*', Resource: '*' };
const role = (acct, name) => `arn:aws:iam::${acct}:role/${name}`;
const iam = (actions) => ({ Statement: [{ Effect: 'Allow', Action: actions, Resource: '*' }] });

export const KMS_SCENARIOS = {
  duties: {
    title: 'Separation of duties',
    brief: 'Customer managed key in account **111111111111**, currently using the **default key policy** (account root has `kms:*`, which hands control to IAM). A **Developer** role has an IAM policy granting `kms:*` — it must not be able to use or manage this key. **SecurityAdmins** must manage the key but never decrypt data. **AppRole** must encrypt and decrypt but never manage or delete the key.',
    account: '111111111111',
    callers: {
      sec: { name: 'SecurityAdmins role', arn: role('111111111111', 'SecurityAdmins'), account: '111111111111', identity: null },
      app: { name: 'AppRole', arn: role('111111111111', 'AppRole'), account: '111111111111', identity: null },
      dev: { name: 'Developer role', arn: role('111111111111', 'Developer'), account: '111111111111', identity: iam('kms:*') },
    },
    start: pretty({ Version: '2012-10-17', Statement: [ROOT] }),
    tests: [
      { name: 'SecurityAdmins update the key policy', caller: 'sec', action: 'kms:PutKeyPolicy', expect: true },
      { name: 'SecurityAdmins disable the key', caller: 'sec', action: 'kms:DisableKey', expect: true },
      { name: 'SecurityAdmins cannot decrypt', caller: 'sec', action: 'kms:Decrypt', expect: false },
      { name: 'AppRole encrypts', caller: 'app', action: 'kms:Encrypt', expect: true },
      { name: 'AppRole decrypts', caller: 'app', action: 'kms:Decrypt', expect: true },
      { name: 'AppRole generates a data key', caller: 'app', action: 'kms:GenerateDataKey', expect: true },
      { name: 'AppRole cannot schedule key deletion', caller: 'app', action: 'kms:ScheduleKeyDeletion', expect: false },
      { name: 'Developer (IAM kms:*) cannot decrypt', caller: 'dev', action: 'kms:Decrypt', expect: false },
      { name: 'Developer (IAM kms:*) cannot change the key policy', caller: 'dev', action: 'kms:PutKeyPolicy', expect: false },
    ],
  },
  via: {
    title: 'Only through S3 (kms:ViaService)',
    brief: 'AppRole stores objects in S3 with **SSE-KMS** using this key. Security wants AppRole to use the key **only when S3 in us-east-1 calls KMS on its behalf** — never directly from the CLI or from another service. The key policy already names AppRole directly; the account root statement must stay so the KeyAdmin role (IAM `kms:*`) can still manage the key. AppRole has no KMS permissions in IAM.',
    account: '111111111111',
    callers: {
      app: { name: 'AppRole', arn: role('111111111111', 'AppRole'), account: '111111111111', identity: null },
      admin: { name: 'KeyAdmin role', arn: role('111111111111', 'KeyAdmin'), account: '111111111111', identity: iam('kms:*') },
    },
    start: pretty({ Version: '2012-10-17', Statement: [ROOT, { Sid: 'AllowAppRoleUse', Effect: 'Allow', Principal: { AWS: role('111111111111', 'AppRole') }, Action: ['kms:Encrypt', 'kms:Decrypt', 'kms:GenerateDataKey*', 'kms:DescribeKey'], Resource: '*' }] }),
    tests: [
      { name: 'S3 (us-east-1) generates a data key for AppRole', caller: 'app', action: 'kms:GenerateDataKey', context: { 'kms:ViaService': 's3.us-east-1.amazonaws.com' }, expect: true },
      { name: 'S3 (us-east-1) decrypts for AppRole', caller: 'app', action: 'kms:Decrypt', context: { 'kms:ViaService': 's3.us-east-1.amazonaws.com' }, expect: true },
      { name: 'AppRole calls Decrypt directly from the CLI', caller: 'app', action: 'kms:Decrypt', context: {}, expect: false },
      { name: 'EBS on EC2 decrypts for AppRole', caller: 'app', action: 'kms:Decrypt', context: { 'kms:ViaService': 'ec2.us-east-1.amazonaws.com' }, expect: false },
      { name: 'S3 in eu-west-1 decrypts for AppRole', caller: 'app', action: 'kms:Decrypt', context: { 'kms:ViaService': 's3.eu-west-1.amazonaws.com' }, expect: false },
      { name: 'KeyAdmin can still update the key policy', caller: 'admin', action: 'kms:PutKeyPolicy', context: {}, expect: true },
    ],
  },
  dr: {
    title: 'Cross-account disaster recovery',
    brief: 'Encrypted snapshots are copied to the DR account **333333333333**. Its **DRRestore** role must be able to `Decrypt`, `DescribeKey` and `CreateGrant` (EBS/RDS create grants when restoring) with this key — **nothing else**, even though its admin gave it `kms:*` in IAM. Other roles in 333333333333 that lack IAM permissions must stay denied, account **444444444444** gets nothing, and your own KeyAdmin keeps control.',
    account: '111111111111',
    callers: {
      dr: { name: 'DRRestore role (333333333333)', arn: role('333333333333', 'DRRestore'), account: '333333333333', identity: iam('kms:*') },
      intern: { name: 'Intern role (333333333333)', arn: role('333333333333', 'Intern'), account: '333333333333', identity: null },
      other: { name: 'Admin role (444444444444)', arn: role('444444444444', 'Admin'), account: '444444444444', identity: iam('kms:*') },
      admin: { name: 'KeyAdmin role (your account)', arn: role('111111111111', 'KeyAdmin'), account: '111111111111', identity: iam('kms:*') },
    },
    start: pretty({ Version: '2012-10-17', Statement: [ROOT] }),
    tests: [
      { name: 'DRRestore decrypts a snapshot', caller: 'dr', action: 'kms:Decrypt', expect: true },
      { name: 'DRRestore describes the key', caller: 'dr', action: 'kms:DescribeKey', expect: true },
      { name: 'DRRestore creates a grant (restore)', caller: 'dr', action: 'kms:CreateGrant', expect: true },
      { name: 'DRRestore cannot schedule key deletion', caller: 'dr', action: 'kms:ScheduleKeyDeletion', expect: false },
      { name: 'DRRestore cannot change the key policy', caller: 'dr', action: 'kms:PutKeyPolicy', expect: false },
      { name: 'Intern (333333333333, no IAM permissions) cannot decrypt', caller: 'intern', action: 'kms:Decrypt', expect: false },
      { name: 'Account 444444444444 cannot decrypt', caller: 'other', action: 'kms:Decrypt', expect: false },
      { name: 'Your KeyAdmin still updates the key policy', caller: 'admin', action: 'kms:PutKeyPolicy', expect: true },
    ],
  },
};

export const KMS_SNIPPETS = {
  root: { label: 'Enable IAM policies (account root)', st: () => ROOT },
  admins: { label: 'Key administrators', st: () => ({ Sid: 'AllowKeyAdministration', Effect: 'Allow', Principal: { AWS: role('111111111111', 'SecurityAdmins') }, Action: ADMIN_ACTIONS, Resource: '*' }) },
  users: { label: 'Key users', st: () => ({ Sid: 'AllowKeyUse', Effect: 'Allow', Principal: { AWS: role('111111111111', 'AppRole') }, Action: USER_ACTIONS, Resource: '*' }) },
  denyPrincipal: { label: 'Deny a principal', st: () => ({ Sid: 'DenyDeveloper', Effect: 'Deny', Principal: { AWS: role('111111111111', 'Developer') }, Action: 'kms:*', Resource: '*' }) },
  via: { label: 'Condition: via S3 only', st: () => ({ Sid: 'AllowUseViaS3Only', Effect: 'Allow', Principal: { AWS: role('111111111111', 'AppRole') }, Action: ['kms:Encrypt', 'kms:Decrypt', 'kms:GenerateDataKey*', 'kms:DescribeKey'], Resource: '*', Condition: { StringEquals: { 'kms:ViaService': 's3.us-east-1.amazonaws.com' } } }) },
  xacct: { label: 'Cross-account use (edit actions)', st: () => ({ Sid: 'AllowDRAccount', Effect: 'Allow', Principal: { AWS: 'arn:aws:iam::333333333333:root' }, Action: 'kms:*', Resource: '*' }) },
};
