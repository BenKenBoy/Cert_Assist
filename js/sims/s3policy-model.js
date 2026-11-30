// Pure S3 authorization model: bucket policy + caller identity policy + Block Public Access.
// Same-account: identity OR bucket policy may allow. Cross-account: BOTH must allow.
// Anonymous and service principals: only the bucket policy can allow. Explicit Deny always wins.
// Unit tested.

import { evaluate, wildcardToRegExp, conditionMatches } from './iam-eval.js';

const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const NON_PUBLIC_KEYS = ['aws:SourceVpce', 'aws:SourceVpc', 'aws:SourceArn', 'aws:SourceAccount', 'aws:PrincipalOrgID', 'aws:PrincipalAccount', 'aws:SourceOwner'];

export function principalMatches(p, caller) {
  if (p === '*' || p?.AWS === '*') return true;
  if (caller.type === 'Service') return arr(p?.Service).includes(caller.service);
  if (caller.type === 'AWS') return arr(p?.AWS).some((x) => x === caller.arn || x === caller.account || x === `arn:aws:iam::${caller.account}:root`);
  return false; // anonymous only matches "*"
}

/** A policy is "public" if an Allow grants Principal "*" without a condition that pins it to known sources. */
export function isPublic(doc) {
  return arr(doc?.Statement).some((st) => st.Effect === 'Allow' && (st.Principal === '*' || st.Principal?.AWS === '*')
    && !Object.values(st.Condition || {}).some((kv) => Object.keys(kv).some((k) => NON_PUBLIC_KEYS.includes(k))));
}

function bucketStatements(doc, caller, req) {
  return arr(doc?.Statement).filter((st) => principalMatches(st.Principal, caller)
    && arr(st.Action).some((a) => wildcardToRegExp(a).test(req.action))
    && arr(st.Resource).some((r) => wildcardToRegExp(r).test(req.resource))
    && conditionMatches(st.Condition, req.context || {}));
}

/** Returns { allow, reason }. `bpa` = Block Public Access on; a public policy is rejected (not applied). */
export function authorize(s, doc, bpa, caller, req) {
  const policy = bpa && isPublic(doc) ? null : doc;
  const bs = bucketStatements(policy, caller, req);
  const bDeny = bs.find((x) => x.Effect === 'Deny'), bAllow = bs.find((x) => x.Effect === 'Allow');
  const id = caller.identity ? evaluate([caller.identity], { action: req.action, resource: req.resource, context: req.context || {} }) : null;
  const sid = (st) => (st.Sid ? `"${st.Sid}"` : 'a statement');
  if (bDeny) return { allow: false, reason: `Explicit Deny in the bucket policy (${sid(bDeny)}).` };
  if (id?.decision === 'ExplicitDeny') return { allow: false, reason: 'Explicit Deny in the caller’s identity policy.' };
  const idAllow = id?.decision === 'Allow';
  if (caller.type !== 'AWS') return bAllow ? { allow: true, reason: `Bucket policy ${sid(bAllow)} allows this ${caller.type === 'Service' ? 'service principal' : 'anonymous request'}.` } : { allow: false, reason: `Only the bucket policy can grant access to ${caller.type === 'Service' ? 'a service principal' : 'anonymous users'}, and nothing allows it.` };
  if (caller.account === s.account) {
    if (idAllow || bAllow) return { allow: true, reason: `Same account: allowed by ${idAllow ? 'the identity policy' : ''}${idAllow && bAllow ? ' and ' : ''}${bAllow ? `bucket policy ${sid(bAllow)}` : ''}.` };
    return { allow: false, reason: 'Same account, but neither the identity policy nor the bucket policy allows it.' };
  }
  if (idAllow && bAllow) return { allow: true, reason: `Cross-account: the caller’s identity policy AND bucket policy ${sid(bAllow)} both allow it.` };
  return { allow: false, reason: `Cross-account access needs both sides: identity policy ${idAllow ? 'allows' : 'does not allow'}, bucket policy ${bAllow ? 'allows' : 'does not allow'}.` };
}

export function runS3(s, doc, bpa) {
  const rejected = bpa && isPublic(doc);
  const results = s.tests.map((t) => {
    if (t.kind === 'notPublic') return { ...t, got: !rejected && !isPublic(doc) && bpa, pass: !rejected && !isPublic(doc) && bpa, reason: rejected ? 'Block Public Access rejected the policy because it is public.' : !bpa ? 'Block Public Access is turned off.' : isPublic(doc) ? 'The policy is public.' : 'Block Public Access is on and the policy is not public.' };
    const r = authorize(s, doc, bpa, s.callers[t.caller], t);
    return { ...t, got: r.allow, pass: r.allow === t.expect, reason: r.reason };
  });
  return { rejected, results };
}

const pretty = (o) => JSON.stringify(o, null, 2);
const HTTPS = { 'aws:SecureTransport': 'true' };

export const S3P_SCENARIOS = {
  encrypt: {
    title: 'Enforce HTTPS and SSE-KMS',
    brief: 'Bucket **finance-data** (account 111111111111). The Analyst role’s identity policy already allows `s3:*` on the bucket. Use the **bucket policy** to make sure every request uses **HTTPS**, and every upload is encrypted with **SSE-KMS** (`aws:kms`).',
    account: '111111111111', bucket: 'finance-data',
    callers: {
      analyst: { name: 'Analyst role', type: 'AWS', arn: 'arn:aws:iam::111111111111:role/Analyst', account: '111111111111', identity: { Statement: [{ Effect: 'Allow', Action: 's3:*', Resource: ['arn:aws:s3:::finance-data', 'arn:aws:s3:::finance-data/*'] }] } },
      anon: { name: 'Anonymous internet user', type: 'anonymous' },
    },
    start: pretty({ Version: '2012-10-17', Statement: [] }),
    tests: [
      { name: 'Analyst reads an object over HTTPS', caller: 'analyst', action: 's3:GetObject', resource: 'arn:aws:s3:::finance-data/q3.xlsx', context: HTTPS, expect: true },
      { name: 'Analyst reads an object over plain HTTP', caller: 'analyst', action: 's3:GetObject', resource: 'arn:aws:s3:::finance-data/q3.xlsx', context: { 'aws:SecureTransport': 'false' }, expect: false },
      { name: 'Analyst uploads with SSE-KMS over HTTPS', caller: 'analyst', action: 's3:PutObject', resource: 'arn:aws:s3:::finance-data/q4.xlsx', context: { ...HTTPS, 's3:x-amz-server-side-encryption': 'aws:kms' }, expect: true },
      { name: 'Analyst uploads with no encryption header', caller: 'analyst', action: 's3:PutObject', resource: 'arn:aws:s3:::finance-data/q4.xlsx', context: HTTPS, expect: false },
      { name: 'Analyst uploads with SSE-S3 (AES256) instead of KMS', caller: 'analyst', action: 's3:PutObject', resource: 'arn:aws:s3:::finance-data/q4.xlsx', context: { ...HTTPS, 's3:x-amz-server-side-encryption': 'AES256' }, expect: false },
      { name: 'Anonymous user cannot read', caller: 'anon', action: 's3:GetObject', resource: 'arn:aws:s3:::finance-data/q3.xlsx', context: HTTPS, expect: false },
    ],
  },
  partner: {
    title: 'Share one prefix with a partner account',
    brief: 'Partner account **222222222222** needs **read-only** access to objects under **shared/** in bucket **data-exchange** (your account 111111111111). Their admin gave the PartnerReader role broad S3 permissions, so your bucket policy is the control. Your own DataTeam role must keep full access.',
    account: '111111111111', bucket: 'data-exchange',
    callers: {
      partner: { name: 'PartnerReader role (222222222222)', type: 'AWS', arn: 'arn:aws:iam::222222222222:role/PartnerReader', account: '222222222222', identity: { Statement: [{ Effect: 'Allow', Action: ['s3:GetObject', 's3:PutObject', 's3:ListBucket'], Resource: '*' }] } },
      team: { name: 'DataTeam role (your account)', type: 'AWS', arn: 'arn:aws:iam::111111111111:role/DataTeam', account: '111111111111', identity: { Statement: [{ Effect: 'Allow', Action: 's3:*', Resource: ['arn:aws:s3:::data-exchange', 'arn:aws:s3:::data-exchange/*'] }] } },
      anon: { name: 'Anonymous internet user', type: 'anonymous' },
    },
    start: pretty({ Version: '2012-10-17', Statement: [{ Sid: 'PartnerAccess', Effect: 'Allow', Principal: { AWS: 'arn:aws:iam::222222222222:root' }, Action: 's3:*', Resource: 'arn:aws:s3:::data-exchange/*' }] }),
    tests: [
      { name: 'Partner reads shared/report.csv', caller: 'partner', action: 's3:GetObject', resource: 'arn:aws:s3:::data-exchange/shared/report.csv', context: HTTPS, expect: true },
      { name: 'Partner cannot read private/salaries.csv', caller: 'partner', action: 's3:GetObject', resource: 'arn:aws:s3:::data-exchange/private/salaries.csv', context: HTTPS, expect: false },
      { name: 'Partner cannot upload to shared/', caller: 'partner', action: 's3:PutObject', resource: 'arn:aws:s3:::data-exchange/shared/upload.csv', context: HTTPS, expect: false },
      { name: 'Your DataTeam can still read private/salaries.csv', caller: 'team', action: 's3:GetObject', resource: 'arn:aws:s3:::data-exchange/private/salaries.csv', context: HTTPS, expect: true },
      { name: 'Anonymous user cannot read shared/report.csv', caller: 'anon', action: 's3:GetObject', resource: 'arn:aws:s3:::data-exchange/shared/report.csv', context: HTTPS, expect: false },
    ],
  },
  oac: {
    title: 'Private bucket behind CloudFront (OAC)',
    brief: 'Bucket **site-assets** serves a website through CloudFront distribution **E1ABC** in your account. Keep **Block Public Access on**: only that distribution may read objects — not the public, and not anyone else’s distribution. CloudFront calls S3 as the service principal `cloudfront.amazonaws.com` and sends `aws:SourceArn` = `arn:aws:cloudfront::111111111111:distribution/E1ABC`.',
    account: '111111111111', bucket: 'site-assets',
    callers: {
      e1: { name: 'Your distribution E1ABC', type: 'Service', service: 'cloudfront.amazonaws.com' },
      e9: { name: 'Another account’s distribution', type: 'Service', service: 'cloudfront.amazonaws.com' },
      anon: { name: 'Anonymous internet user', type: 'anonymous' },
    },
    start: pretty({ Version: '2012-10-17', Statement: [{ Sid: 'PublicRead', Effect: 'Allow', Principal: '*', Action: 's3:GetObject', Resource: 'arn:aws:s3:::site-assets/*' }] }),
    tests: [
      { name: 'Distribution E1ABC reads index.html', caller: 'e1', action: 's3:GetObject', resource: 'arn:aws:s3:::site-assets/index.html', context: { 'aws:SourceArn': 'arn:aws:cloudfront::111111111111:distribution/E1ABC' }, expect: true },
      { name: 'Another account’s distribution is refused', caller: 'e9', action: 's3:GetObject', resource: 'arn:aws:s3:::site-assets/index.html', context: { 'aws:SourceArn': 'arn:aws:cloudfront::999999999999:distribution/E9XYZ' }, expect: false },
      { name: 'Direct anonymous access is refused', caller: 'anon', action: 's3:GetObject', resource: 'arn:aws:s3:::site-assets/index.html', context: {}, expect: false },
      { name: 'E1ABC cannot write objects', caller: 'e1', action: 's3:PutObject', resource: 'arn:aws:s3:::site-assets/index.html', context: { 'aws:SourceArn': 'arn:aws:cloudfront::111111111111:distribution/E1ABC' }, expect: false },
      { name: 'Block Public Access stays on and accepts the policy', kind: 'notPublic', expect: true },
    ],
  },
};

export const SNIPPETS = {
  denyHttp: { label: 'Deny non-HTTPS', st: (b) => ({ Sid: 'DenyInsecureTransport', Effect: 'Deny', Principal: '*', Action: 's3:*', Resource: [`arn:aws:s3:::${b}`, `arn:aws:s3:::${b}/*`], Condition: { Bool: { 'aws:SecureTransport': 'false' } } }) },
  requireKms: { label: 'Require SSE-KMS on upload', st: (b) => ({ Sid: 'DenyUnencryptedUploads', Effect: 'Deny', Principal: '*', Action: 's3:PutObject', Resource: `arn:aws:s3:::${b}/*`, Condition: { StringNotEquals: { 's3:x-amz-server-side-encryption': 'aws:kms' } } }) },
  crossAccountRead: { label: 'Cross-account read (edit ARN/prefix)', st: (b) => ({ Sid: 'PartnerRead', Effect: 'Allow', Principal: { AWS: 'arn:aws:iam::222222222222:role/PartnerReader' }, Action: 's3:GetObject', Resource: `arn:aws:s3:::${b}/shared/*` }) },
  oac: { label: 'CloudFront OAC read', st: (b) => ({ Sid: 'AllowCloudFrontOAC', Effect: 'Allow', Principal: { Service: 'cloudfront.amazonaws.com' }, Action: 's3:GetObject', Resource: `arn:aws:s3:::${b}/*`, Condition: { StringEquals: { 'aws:SourceArn': 'arn:aws:cloudfront::111111111111:distribution/E1ABC' } } }) },
  publicRead: { label: 'Public read (dangerous)', st: (b) => ({ Sid: 'PublicRead', Effect: 'Allow', Principal: '*', Action: 's3:GetObject', Resource: `arn:aws:s3:::${b}/*` }) },
};
