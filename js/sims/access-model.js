// Pure access-control model for the Security+ RBAC/ABAC lab. Unit tested.
// The clinic, people and records are fictitious.

// ------------------------------------------------------------------ RBAC
export const ROLES = { physician: 'Physician', nurse: 'Nurse', reception: 'Receptionist', clerk: 'Billing clerk', manager: 'Billing manager' };
export const PERMS = { viewChart: 'View chart', editChart: 'Edit chart', prescribe: 'Prescribe', schedule: 'Schedule appointments', viewBilling: 'View billing', issueRefund: 'Issue refund', approveRefund: 'Approve refund' };

export const JOBS = {
  physician: 'Examines patients, updates their charts and prescribes medication.',
  nurse: 'Reads charts and records vitals and notes in them. Cannot prescribe.',
  reception: 'Books appointments. Has no reason to see clinical or billing details.',
  clerk: 'Reviews invoices and issues refunds — which someone else must approve.',
  manager: 'Reviews billing and approves refunds issued by clerks.',
};

/** The permissions each job needs — anything beyond this violates least privilege. */
export const NEEDED = {
  physician: ['viewChart', 'editChart', 'prescribe'],
  nurse: ['viewChart', 'editChart'],
  reception: ['schedule'],
  clerk: ['viewBilling', 'issueRefund'],
  manager: ['viewBilling', 'approveRefund'],
};

export const RBAC_TESTS = [
  { name: 'Dr. Patel (Physician) prescribes medication', role: 'physician', perm: 'prescribe', expect: true },
  { name: 'Nurse Lee (Nurse) records vitals in a chart', role: 'nurse', perm: 'editChart', expect: true },
  { name: 'Nurse Lee (Nurse) prescribes medication', role: 'nurse', perm: 'prescribe', expect: false },
  { name: 'Ana (Receptionist) books an appointment', role: 'reception', perm: 'schedule', expect: true },
  { name: 'Ana (Receptionist) opens a patient chart', role: 'reception', perm: 'viewChart', expect: false },
  { name: 'Sam (Billing clerk) issues a refund', role: 'clerk', perm: 'issueRefund', expect: true },
  { name: 'Sam (Billing clerk) approves his own refund', role: 'clerk', perm: 'approveRefund', expect: false },
  { name: 'Jo (Billing manager) approves a refund', role: 'manager', perm: 'approveRefund', expect: true },
  { name: 'Dr. Patel (Physician) views billing records', role: 'physician', perm: 'viewBilling', expect: false },
];

/** matrix: { role: Set(perm) } */
export function gradeRbac(matrix) {
  const tests = RBAC_TESTS.map((t) => { const got = matrix[t.role].has(t.perm); return { ...t, got, pass: got === t.expect }; });
  const excess = Object.entries(matrix).flatMap(([r, ps]) => [...ps].filter((p) => !NEEDED[r].includes(p)).map((p) => `${ROLES[r]}: ${PERMS[p]}`));
  const missing = Object.entries(NEEDED).flatMap(([r, ps]) => ps.filter((p) => !matrix[r].has(p)).map((p) => `${ROLES[r]}: ${PERMS[p]}`));
  const sod = Object.entries(matrix).filter(([, ps]) => ps.has('issueRefund') && ps.has('approveRefund')).map(([r]) => ROLES[r]);
  const checks = [
    { name: 'Every job can do its work', pass: !missing.length, detail: missing.length ? `Missing: ${missing.join('; ')}.` : 'All required permissions are granted.' },
    { name: 'Least privilege — no unneeded permissions', pass: !excess.length, detail: excess.length ? `Not needed: ${excess.join('; ')}.` : 'Each role has only what its job needs.' },
    { name: 'Separation of duties — nobody can both issue and approve a refund', pass: !sod.length, detail: sod.length ? `${sod.join(', ')} can do both.` : 'Issuing and approving refunds are held by different roles.' },
  ];
  return { tests, checks };
}

export const emptyMatrix = () => Object.fromEntries(Object.keys(ROLES).map((r) => [r, new Set()]));

// ------------------------------------------------------------------ ABAC
export const ABAC_ROLES = { physician: 'Physician', nurse: 'Nurse', clerk: 'Billing clerk' };
export const ABAC_ACTIONS = { view: 'View chart', edit: 'Edit chart', billing: 'View billing record' };
export const CONDITIONS = {
  sameDept: 'subject.department = resource.department',
  managed: 'subject.device = managed',
  onShift: 'environment.time is within subject.shift',
  emergency: 'environment.emergencyDeclared = true',
  erDept: 'subject.department = Emergency',
};

const SUBJECTS = {
  patel: { name: 'Dr. Patel', role: 'physician', dept: 'Cardiology', shift: 'day' },
  lee: { name: 'Nurse Lee', role: 'nurse', dept: 'Oncology', shift: 'night' },
  okafor: { name: 'Dr. Okafor', role: 'physician', dept: 'Emergency', shift: 'night' },
  sam: { name: 'Sam', role: 'clerk', dept: 'Billing', shift: 'day' },
};
const onShift = (shift, hour) => (shift === 'day' ? hour >= 7 && hour < 19 : hour >= 19 || hour < 7);

export const ABAC_TESTS = [
  { name: 'Dr. Patel (Cardiology) views a Cardiology chart on a hospital laptop at 10:00', who: 'patel', action: 'view', dept: 'Cardiology', device: 'managed', hour: 10, expect: true },
  { name: 'Dr. Patel views an Oncology chart on a hospital laptop at 10:00', who: 'patel', action: 'view', dept: 'Oncology', device: 'managed', hour: 10, expect: false },
  { name: 'Dr. Patel edits a Cardiology chart from his personal phone at 11:00', who: 'patel', action: 'edit', dept: 'Cardiology', device: 'personal', hour: 11, expect: false },
  { name: 'Nurse Lee (Oncology, night shift) edits an Oncology chart at 02:00', who: 'lee', action: 'edit', dept: 'Oncology', device: 'managed', hour: 2, expect: true },
  { name: 'Nurse Lee views an Oncology chart at 14:00 while off shift', who: 'lee', action: 'view', dept: 'Oncology', device: 'managed', hour: 14, expect: false },
  { name: 'Dr. Okafor (Emergency) views an Oncology patient’s chart during a declared emergency', who: 'okafor', action: 'view', dept: 'Oncology', device: 'managed', hour: 3, emergency: true, expect: true },
  { name: 'Dr. Okafor views the same chart with no emergency declared', who: 'okafor', action: 'view', dept: 'Oncology', device: 'managed', hour: 3, expect: false },
  { name: 'Sam (Billing clerk) views a Cardiology billing record', who: 'sam', action: 'billing', dept: 'Cardiology', device: 'managed', hour: 10, expect: true },
  { name: 'Sam opens a Cardiology chart', who: 'sam', action: 'view', dept: 'Cardiology', device: 'managed', hour: 10, expect: false },
];

function condTrue(c, s, t) {
  switch (c) {
    case 'sameDept': return s.dept === t.dept;
    case 'managed': return t.device === 'managed';
    case 'onShift': return onShift(s.shift, t.hour);
    case 'emergency': return !!t.emergency;
    case 'erDept': return s.dept === 'Emergency';
    default: return false;
  }
}

/** rules: [{ effect: 'allow'|'deny', roles: Set, actions: Set, conds: Set }] — deny overrides, default deny. */
export function decideAbac(rules, t) {
  const s = SUBJECTS[t.who];
  const hits = rules.map((r, i) => ({ r, i })).filter(({ r }) => r.roles.has(s.role) && r.actions.has(t.action) && [...r.conds].every((c) => condTrue(c, s, t)));
  const deny = hits.find((x) => x.r.effect === 'deny'), allow = hits.find((x) => x.r.effect === 'allow');
  if (deny) return { allow: false, reason: `Denied by rule ${deny.i + 1}.` };
  if (allow) return { allow: true, reason: `Allowed by rule ${allow.i + 1}.` };
  const near = rules.map((r, i) => ({ r, i })).find(({ r }) => r.effect === 'allow' && r.roles.has(s.role) && r.actions.has(t.action));
  if (near) {
    const failed = [...near.r.conds].filter((c) => !condTrue(c, s, t)).map((c) => CONDITIONS[c]);
    return { allow: false, reason: `Rule ${near.i + 1} applies to this role and action, but its condition failed: ${failed.join('; ')}. Default deny.` };
  }
  return { allow: false, reason: 'No rule allows this role to do this. Default deny.' };
}

export function gradeAbac(rules) {
  return ABAC_TESTS.map((t) => { const d = decideAbac(rules, t); return { ...t, got: d.allow, pass: d.allow === t.expect, reason: d.reason }; });
}

export function startRules() {
  return [
    { effect: 'allow', roles: new Set(['physician', 'nurse']), actions: new Set(['view', 'edit']), conds: new Set() },
    { effect: 'allow', roles: new Set(['clerk']), actions: new Set(['billing']), conds: new Set() },
  ];
}

// ------------------------------------------------------------------ choose the model
export const MODELS = { dac: 'Discretionary (DAC)', mac: 'Mandatory (MAC)', rbac: 'Role-based (RBAC)', rule: 'Rule-based', abac: 'Attribute-based (ABAC)', tod: 'Time-of-day restrictions', least: 'Least privilege' };
export const MODEL_ITEMS = [
  { id: 'm1', text: 'Employees decide who can open the spreadsheets they create and can share them with anyone they like.', accept: ['dac'], why: 'The **owner** decides — discretionary.' },
  { id: 'm2', text: 'Files carry labels such as Secret; the operating system lets a user read one only with equal or higher clearance, and no user can override it.', accept: ['mac'], why: 'System-enforced labels and clearances — mandatory.' },
  { id: 'm3', text: 'When someone joins Accounts Payable, they automatically get the AP permission set; when they move teams, it is removed.', accept: ['rbac'], why: 'Permissions follow the **job role**.' },
  { id: 'm4', text: 'Access is granted only if the user’s department matches the record’s department and the device is compliant.', accept: ['abac'], why: 'A decision combining **subject, resource and environment attributes**.' },
  { id: 'm5', text: 'A firewall policy blocks all inbound traffic except TCP 443 to the web server, for every user.', accept: ['rule'], why: 'Administrator-defined rules applied to everyone — rule-based.' },
  { id: 'm6', text: 'Contractors can sign in only between 08:00 and 18:00 on weekdays.', accept: ['tod', 'rule'], why: '**Time-of-day restrictions**, usually implemented as a rule (rule-based) or as an environmental attribute.' },
  { id: 'm7', text: 'A help-desk technician can reset passwords but cannot change group memberships or read mailboxes.', accept: ['least'], why: 'Only what the job requires — **least privilege**.' },
];
export function gradeModels(answers) {
  return MODEL_ITEMS.map((m) => ({ ...m, got: answers[m.id] || null, pass: m.accept.includes(answers[m.id]) }));
}
