// Pure AWS Organizations SCP model. Unit tested.
//
// For a member account, a request is allowed only if EVERY level on the path Root → OUs → account
// has an attached SCP that allows it, no SCP on the path explicitly denies it, and the principal's
// own IAM policy allows it (SCPs never grant). SCPs do not affect the management account.

import { evaluate } from './iam-eval.js';

export const FULL_ACCESS = { Version: '2012-10-17', Statement: [{ Sid: 'FullAWSAccess', Effect: 'Allow', Action: '*', Resource: '*' }] };

export const ORG = {
  root: { name: 'Root', kind: 'root', parent: null },
  mgmt: { name: 'Management account', kind: 'account', parent: 'root', id: '111111111111', management: true },
  security: { name: 'Security OU', kind: 'ou', parent: 'root' },
  log: { name: 'Log Archive', kind: 'account', parent: 'security', id: '222222222222' },
  tooling: { name: 'Security Tooling', kind: 'account', parent: 'security', id: '333333333333' },
  workloads: { name: 'Workloads OU', kind: 'ou', parent: 'root' },
  prodou: { name: 'Prod OU', kind: 'ou', parent: 'workloads' },
  prod: { name: 'prod-app', kind: 'account', parent: 'prodou', id: '444444444444' },
  devou: { name: 'Dev OU', kind: 'ou', parent: 'workloads' },
  dev: { name: 'dev-sandbox', kind: 'account', parent: 'devou', id: '555555555555' },
};

export const pathTo = (id) => { const p = []; for (let n = id; n; n = ORG[n].parent) p.unshift(n); return p; };
export const depth = (id) => pathTo(id).length - 1;

const ADMIN = { Statement: [{ Effect: 'Allow', Action: '*', Resource: '*' }] };
const PRINCIPALS = {
  admin: { label: 'Admin role', arn: (a) => `arn:aws:iam::${a}:role/Admin` },
  root: { label: 'account root user', arn: (a) => `arn:aws:iam::${a}:root` },
  breakglass: { label: 'OrgBreakGlass role', arn: (a) => `arn:aws:iam::${a}:role/OrgBreakGlass` },
};

/** state: { [nodeId]: { full: bool, doc: parsed policy | null } } */
export function authorizeScp(state, t) {
  const acct = ORG[t.account];
  const principalArn = PRINCIPALS[t.principal].arn(acct.id);
  const req = { action: t.action, resource: t.resource || '*', context: { 'aws:RequestedRegion': t.region, 'aws:PrincipalArn': principalArn, ...(t.context || {}) } };
  const who = `${acct.name} ${PRINCIPALS[t.principal].label}`;
  if (acct.management) {
    return { allow: true, reason: 'SCPs never apply to the management account, so only its IAM policies count (the Admin role allows everything). Protect it by keeping workloads out of it and limiting who can sign in.' };
  }
  for (const node of pathTo(t.account)) {
    const st = state[node];
    const docs = [...(st.full ? [FULL_ACCESS] : []), ...(st.doc ? [st.doc] : [])];
    const r = evaluate(docs, req);
    if (r.decision === 'ExplicitDeny') {
      const m = r.matched.find((x) => x.effect === 'Deny');
      return { allow: false, reason: `Explicit Deny${m.sid ? ` "${m.sid}"` : ''} in the SCP attached to ${ORG[node].name}.` };
    }
    if (r.decision !== 'Allow') return { allow: false, reason: `No SCP attached to ${ORG[node].name} allows ${t.action}${st.full ? '' : ' (FullAWSAccess is detached there)'} — every level from Root to the account must allow it.` };
  }
  if (t.principal !== 'root') {
    const id = evaluate([ADMIN], req);
    if (id.decision !== 'Allow') return { allow: false, reason: 'The identity policy does not allow it.' };
  }
  return { allow: true, reason: `Every level from Root to ${acct.name} allows it, and the ${PRINCIPALS[t.principal].label}${t.principal === 'root' ? ' has full access within the SCP limits' : '’s IAM policy allows it'}.`, who };
}

export function runScp(sc, state) {
  return sc.tests.map((t) => {
    const r = authorizeScp(state, t);
    return { ...t, got: r.allow, pass: r.allow === t.expect, reason: r.reason };
  });
}

export function emptyState() {
  return Object.fromEntries(Object.keys(ORG).map((id) => [id, { full: true, text: '' }]));
}

/** Turn editor state (text) into evaluation state (parsed docs). Throws with the node name on bad JSON. */
export function parseState(state) {
  const out = {};
  for (const [id, s] of Object.entries(state)) {
    let doc = null;
    if (s.text.trim()) {
      try { doc = JSON.parse(s.text); } catch (e) { throw new Error(`${ORG[id].name}: ${e.message}`); }
    }
    out[id] = { full: s.full, doc };
  }
  return out;
}

const T = (name, account, principal, action, region, expect, extra = {}) => ({ name, account, principal, action, region, expect, ...extra });

export const SCP_SCENARIOS = {
  regions: {
    title: 'Keep workloads in the EU',
    brief: 'Data-residency rules say member accounts may only use **eu-west-1** and **eu-central-1**. Global services whose API lives in us-east-1 (**IAM, CloudFront, Route 53, STS, Support, Organizations**) must keep working, and the **OrgBreakGlass** role must stay exempt for emergencies.',
    tests: [
      T('prod-app Admin launches EC2 in eu-west-1', 'prod', 'admin', 'ec2:RunInstances', 'eu-west-1', true),
      T('prod-app Admin launches EC2 in us-east-1', 'prod', 'admin', 'ec2:RunInstances', 'us-east-1', false),
      T('dev-sandbox Admin creates a bucket in ap-southeast-2', 'dev', 'admin', 's3:CreateBucket', 'ap-southeast-2', false),
      T('prod-app Admin creates an IAM role (global, us-east-1)', 'prod', 'admin', 'iam:CreateRole', 'us-east-1', true),
      T('prod-app Admin creates a CloudFront distribution', 'prod', 'admin', 'cloudfront:CreateDistribution', 'us-east-1', true),
      T('Security Tooling Admin enables GuardDuty in eu-central-1', 'tooling', 'admin', 'guardduty:CreateDetector', 'eu-central-1', true),
      T('prod-app OrgBreakGlass launches EC2 in us-east-1', 'prod', 'breakglass', 'ec2:RunInstances', 'us-east-1', true),
    ],
  },
  baseline: {
    title: 'Protect the security baseline',
    brief: 'No one in any member account — **including each account’s root user** — may stop or delete CloudTrail trails, delete GuardDuty detectors or leave the organization. In **Log Archive**, the bucket **org-cloudtrail-logs** must not be deleted or have its policy changed. Everything else stays normal.',
    tests: [
      T('prod-app Admin stops CloudTrail logging', 'prod', 'admin', 'cloudtrail:StopLogging', 'eu-west-1', false),
      T('dev-sandbox root user deletes the trail', 'dev', 'root', 'cloudtrail:DeleteTrail', 'eu-west-1', false),
      T('dev-sandbox Admin leaves the organization', 'dev', 'admin', 'organizations:LeaveOrganization', 'us-east-1', false),
      T('Security Tooling Admin deletes the GuardDuty detector', 'tooling', 'admin', 'guardduty:DeleteDetector', 'eu-west-1', false),
      T('Log Archive Admin deletes org-cloudtrail-logs', 'log', 'admin', 's3:DeleteBucket', 'eu-west-1', false, { resource: 'arn:aws:s3:::org-cloudtrail-logs' }),
      T('Log Archive Admin reads a log file', 'log', 'admin', 's3:GetObject', 'eu-west-1', true, { resource: 'arn:aws:s3:::org-cloudtrail-logs/AWSLogs/x.json.gz' }),
      T('prod-app Admin deletes its own temp bucket', 'prod', 'admin', 's3:DeleteBucket', 'eu-west-1', true, { resource: 'arn:aws:s3:::prod-app-temp' }),
      T('prod-app Admin searches CloudTrail events', 'prod', 'admin', 'cloudtrail:LookupEvents', 'eu-west-1', true),
      T('Management account Admin stops CloudTrail (SCPs don’t apply)', 'mgmt', 'admin', 'cloudtrail:StopLogging', 'us-east-1', true),
    ],
  },
  sandbox: {
    title: 'Sandbox guardrails for Dev',
    brief: 'Developers in **Dev OU** may use only **EC2, S3, Lambda, DynamoDB, CloudWatch and CloudWatch Logs** (an allow list), may launch only `t3.*` or `t4g.*` instances, and must not create IAM users or access keys. **Prod OU must not be affected.**',
    tests: [
      T('dev-sandbox launches a t3.micro', 'dev', 'admin', 'ec2:RunInstances', 'eu-west-1', true, { context: { 'ec2:InstanceType': 't3.micro' } }),
      T('dev-sandbox launches a p5.48xlarge GPU instance', 'dev', 'admin', 'ec2:RunInstances', 'eu-west-1', false, { context: { 'ec2:InstanceType': 'p5.48xlarge' } }),
      T('dev-sandbox creates a Lambda function', 'dev', 'admin', 'lambda:CreateFunction', 'eu-west-1', true),
      T('dev-sandbox writes CloudWatch Logs', 'dev', 'admin', 'logs:PutLogEvents', 'eu-west-1', true),
      T('dev-sandbox creates a Redshift cluster', 'dev', 'admin', 'redshift:CreateCluster', 'eu-west-1', false),
      T('dev-sandbox creates an IAM user', 'dev', 'admin', 'iam:CreateUser', 'us-east-1', false),
      T('prod-app launches a p5.48xlarge GPU instance', 'prod', 'admin', 'ec2:RunInstances', 'eu-west-1', true, { context: { 'ec2:InstanceType': 'p5.48xlarge' } }),
      T('prod-app creates a Redshift cluster', 'prod', 'admin', 'redshift:CreateCluster', 'eu-west-1', true),
    ],
  },
};

export const SCP_SNIPPETS = {
  denyRegions: { label: 'Deny outside approved Regions', st: { Sid: 'DenyOutsideApprovedRegions', Effect: 'Deny', NotAction: ['iam:*', 'cloudfront:*', 'route53:*', 'sts:*', 'support:*', 'organizations:*'], Resource: '*', Condition: { StringNotEquals: { 'aws:RequestedRegion': ['eu-west-1', 'eu-central-1'] }, ArnNotLike: { 'aws:PrincipalArn': 'arn:aws:iam::*:role/OrgBreakGlass' } } } },
  protectLogging: { label: 'Protect CloudTrail, GuardDuty, org', st: { Sid: 'ProtectSecurityServices', Effect: 'Deny', Action: ['cloudtrail:StopLogging', 'cloudtrail:DeleteTrail', 'guardduty:DeleteDetector', 'organizations:LeaveOrganization'], Resource: '*' } },
  protectBucket: { label: 'Protect a bucket', st: { Sid: 'ProtectLogBucket', Effect: 'Deny', Action: ['s3:DeleteBucket', 's3:PutBucketPolicy'], Resource: 'arn:aws:s3:::org-cloudtrail-logs' } },
  instanceTypes: { label: 'Limit EC2 instance types', st: { Sid: 'OnlySmallInstances', Effect: 'Deny', Action: 'ec2:RunInstances', Resource: '*', Condition: { StringNotLike: { 'ec2:InstanceType': ['t3.*', 't4g.*'] } } } },
  denyIamUsers: { label: 'Deny IAM users/keys', st: { Sid: 'NoIamUsers', Effect: 'Deny', Action: ['iam:CreateUser', 'iam:CreateAccessKey'], Resource: '*' } },
  allowList: { label: 'Allow list of services', st: { Sid: 'AllowListedServices', Effect: 'Allow', Action: ['ec2:*', 's3:*', 'lambda:*', 'dynamodb:*', 'cloudwatch:*', 'logs:*'], Resource: '*' } },
};
