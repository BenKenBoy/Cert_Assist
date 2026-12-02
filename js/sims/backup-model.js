// Pure AWS Backup plan model. Unit tested.
//
// A backup plan has rules (frequency, retention, optional move to cold storage, optional copy to
// another Region or account) and a resource assignment (here: by tag). Every rule applies to every
// assigned resource. Facts enforced:
//   • continuous backups (point-in-time restore) only for supported types (RDS, Aurora, S3 here) and
//     kept at most 35 days; other resources get snapshots at the rule's frequency
//   • cold storage only for supported types (EBS, EFS, DynamoDB with advanced features); recovery
//     points must stay in cold storage at least 90 days, so retention ≥ cold-after + 90
//   • Vault Lock: governance mode can be removed by privileged users; compliance mode becomes
//     immutable after a grace time of at least 3 days; jobs whose retention is outside the lock's
//     min/max retention fail
// Storage prices are illustrative (per GB-month), not current AWS pricing.

export const PITR_MAX_DAYS = 35;
export const COLD_MIN_DAYS = 90;
export const GRACE_MIN_DAYS = 3;
export const PRICE = { warm: 0.05, cold: 0.01 };   // illustrative $/GB-month

export const FREQS = {
  hourly: { label: 'Every hour', minutes: 60 },
  '12h': { label: 'Every 12 hours', minutes: 720 },
  daily: { label: 'Daily', minutes: 1440 },
  weekly: { label: 'Weekly', minutes: 10080 },
  monthly: { label: 'Monthly', minutes: 43200 },
};
export const TYPES = {
  rds: { label: 'RDS DB instance', pitr: true, cold: false },
  aurora: { label: 'Aurora cluster', pitr: true, cold: false },
  s3: { label: 'S3 bucket', pitr: true, cold: false },
  ec2: { label: 'EC2 instance', pitr: false, cold: false },
  ebs: { label: 'EBS volume', pitr: false, cold: true },
  efs: { label: 'EFS file system', pitr: false, cold: true },
  ddb: { label: 'DynamoDB table (advanced features)', pitr: false, cold: true },
};
const PITR_RPO_MIN = 5;   // continuous backups restore to within seconds; RDS's latest restorable time lags ~5 min

const f0 = (n) => Math.round(n).toLocaleString('en-US');
const days = (d) => (d == null ? 'forever' : d >= 365 && d % 365 === 0 ? `${d / 365} year${d === 365 ? '' : 's'}` : `${f0(d)} days`);

// ------------------------------------------------------------------ scenarios
// Resource requirement fields: rpo (minutes), keep (days of daily-or-better restore points),
// longTerm (days of monthly restore points), maxKeep (records must be deleted after this many days),
// dr (copy in another Region), isolated (copy in a separate account), immutable (compliance lock).
export const BACKUP_SCENARIOS = {
  store: {
    title: 'Online store: database, uploads and web tier',
    brief: 'Back up the production store with **one backup plan**. **rds-orders** (PostgreSQL, 200 GB) must be restorable to **any point in the last 14 days**, losing at most **15 minutes** of data, with **monthly** restore points kept **1 year**. **efs-uploads** (2 TB) needs a **daily** backup kept **35 days** and monthly ones kept **1 year** — keep the cost down by moving old ones to cold storage. A disaster-recovery copy of every daily backup must exist in **us-west-2**. **ec2-web** is stateless (rebuilt from a golden image, so backing it up only adds cost) and **dev-db** must **not** be backed up. Budget: **$550/month** (illustrative prices).',
    budget: 550,
    resources: [
      { id: 'rds-orders', type: 'rds', gb: 200, change: 0.01, tags: { tier: 'gold', env: 'prod' }, need: { rpo: 15, keep: 14, longTerm: 365, pitrDays: 14, dr: true } },
      { id: 'efs-uploads', type: 'efs', gb: 2000, change: 0.005, tags: { tier: 'gold', env: 'prod' }, need: { rpo: 1440, keep: 35, longTerm: 365, dr: true } },
      { id: 'ec2-web', type: 'ec2', gb: 30, change: 0.02, tags: { tier: 'bronze', env: 'prod' }, need: 'exclude' },
      { id: 'dev-db', type: 'rds', gb: 100, change: 0.05, tags: { env: 'dev' }, need: 'exclude' },
    ],
  },
  ransomware: {
    title: 'Ransomware-proof backups',
    brief: 'After a ransomware scare, the CISO wants backups that **nobody can delete early — not even an administrator in the production account, and not AWS**. **orders-table** (DynamoDB with advanced features, 300 GB) and **app-volumes** (EBS, 1 TB) need **daily** backups kept **35 days**, and a copy in the separate **backup account**. The backup-account vault must enforce a **minimum retention of 35 days** in a mode no one can override, with the shortest grace time AWS allows so mistakes can still be fixed. Budget: **$250/month**.',
    budget: 250,
    lockTarget: 'copy',
    resources: [
      { id: 'orders-table', type: 'ddb', gb: 300, change: 0.02, tags: { backup: 'critical' }, need: { rpo: 1440, keep: 35, isolated: true, immutable: true } },
      { id: 'app-volumes', type: 'ebs', gb: 1000, change: 0.02, tags: { backup: 'critical' }, need: { rpo: 1440, keep: 35, isolated: true, immutable: true } },
      { id: 'scratch-volume', type: 'ebs', gb: 500, change: 0.3, tags: { backup: 'none' }, need: 'exclude' },
    ],
  },
  records: {
    title: '7-year records retention at the lowest cost',
    brief: 'Finance must keep **monthly** restore points of **ledger-volumes** (EBS, 800 GB) for exactly **7 years (2,555 days)** — the records policy also says they **must be deleted after 7 years**. Day-to-day operations need **daily** restore points for **30 days**. Use cold storage where it’s allowed to stay under **$200/month**. AWS Backup recommends at least **8 days** in warm storage before moving to cold.',
    budget: 200,
    resources: [
      { id: 'ledger-volumes', type: 'ebs', gb: 800, change: 0.005, tags: { app: 'ledger' }, need: { rpo: 1440, keep: 30, longTerm: 2555, maxKeep: 2555 } },
    ],
  },
};

export function newRule(i = 1) { return { name: `rule-${i}`, freq: 'daily', continuous: false, retain: 35, coldAfter: null, copy: 'none' }; }
export function defaultBackupCfg() {
  return { rules: [newRule(1)], select: [], lock: { mode: 'none', min: null, max: null, grace: null } };
}
export function tagPairs(sc) {
  const set = new Set();
  for (const r of sc.resources) for (const [k, v] of Object.entries(r.tags)) set.add(`${k}=${v}`);
  return [...set].sort();
}
export function selected(sc, cfg) {
  return sc.resources.filter((r) => cfg.select.some((p) => { const [k, v] = p.split('='); return r.tags[k] === v; }));
}

// ------------------------------------------------------------------ validation (what AWS would reject)
export function validateBackup(cfg) {
  if (!cfg.rules.length) return 'A backup plan needs at least one rule.';
  const names = new Set();
  for (const r of cfg.rules) {
    if (!/^[A-Za-z0-9-]{1,50}$/.test(r.name || '')) return `Rule name "${r.name}" is invalid: use 1–50 letters, numbers or hyphens.`;
    if (names.has(r.name)) return `Two rules are named "${r.name}".`;
    names.add(r.name);
    if (r.retain != null && r.retain < 1) return `${r.name}: retention must be at least 1 day.`;
    if (r.continuous && (r.retain == null || r.retain > PITR_MAX_DAYS)) return `${r.name}: continuous backups can be kept for at most ${PITR_MAX_DAYS} days.`;
    if (r.continuous && r.coldAfter != null) return `${r.name}: continuous backups can’t move to cold storage.`;
    if (r.coldAfter != null && r.retain != null && r.retain < r.coldAfter + COLD_MIN_DAYS) return `${r.name}: backups must stay in cold storage at least ${COLD_MIN_DAYS} days, so retention must be ≥ ${r.coldAfter + COLD_MIN_DAYS} days (cold after ${r.coldAfter} + ${COLD_MIN_DAYS}).`;
  }
  const L = cfg.lock;
  if (L.mode !== 'none') {
    if (L.min == null || L.min < 1) return 'Vault Lock: set a minimum retention of at least 1 day.';
    if (L.max != null && L.max < L.min) return 'Vault Lock: maximum retention can’t be less than the minimum.';
    if (L.mode === 'compliance' && (L.grace == null || L.grace < GRACE_MIN_DAYS)) return `Vault Lock in compliance mode needs a grace time of at least ${GRACE_MIN_DAYS} days (72 hours).`;
  }
  return null;
}

// ------------------------------------------------------------------ evaluation
function rpoFor(res, rules) {
  const t = TYPES[res.type];
  let best = Infinity;
  for (const r of rules) best = Math.min(best, r.continuous && t.pitr ? PITR_RPO_MIN : FREQS[r.freq].minutes);
  return best;
}
/** Monthly storage estimate for one rule on one resource (illustrative). */
export function ruleCost(res, r) {
  const t = TYPES[res.type];
  const every = r.continuous && t.pitr ? 1440 : FREQS[r.freq].minutes;   // continuous ≈ a daily base plus logs
  const keep = r.retain ?? 3650;                                         // "forever" estimated as 10 years
  const points = Math.max(1, (keep * 1440) / every);
  const incr = res.gb * Math.min(1, res.change * (every / 1440));       // changed data captured per restore point
  const totalGB = res.gb + (points - 1) * incr;
  const coldShare = r.coldAfter != null && t.cold ? Math.max(0, (keep - r.coldAfter) / keep) : 0;
  let cost = totalGB * ((1 - coldShare) * PRICE.warm + coldShare * PRICE.cold);
  if (r.copy !== 'none') cost *= 2;
  return cost;
}

export function runBackup(key, cfg) {
  const sc = BACKUP_SCENARIOS[key];
  const err = validateBackup(cfg);
  if (err) return { error: err, checks: [], rows: [] };
  const checks = [], rows = [], notes = [];
  const add = (name, pass, detail) => checks.push({ name, pass, detail });
  const sel = new Set(selected(sc, cfg).map((r) => r.id));
  const L = cfg.lock;
  let total = 0;

  // Vault Lock blocks jobs whose retention falls outside min/max.
  const lockFails = (r) => L.mode !== 'none' && ((r.retain ?? Infinity) < L.min || (L.max != null && (r.retain ?? Infinity) > L.max));
  const lockApplies = (r) => L.mode !== 'none' && (sc.lockTarget === 'copy' ? r.copy === 'account' : true);
  const working = cfg.rules.filter((r) => !(lockApplies(r) && lockFails(r)));
  for (const r of cfg.rules) if (lockApplies(r) && lockFails(r)) notes.push(`${r.name}: ${sc.lockTarget === 'copy' ? 'copy jobs to the locked vault' : 'backup jobs'} fail — retention ${days(r.retain)} is outside the Vault Lock range (${days(L.min)}–${L.max ? days(L.max) : 'no max'}).`);
  for (const r of cfg.rules) if (r.coldAfter != null && r.coldAfter < 8) notes.push(`${r.name}: AWS Backup recommends at least 8 days in warm storage before cold.`);

  for (const res of sc.resources) {
    const t = TYPES[res.type];
    const on = sel.has(res.id);
    const applied = on ? working : [];
    const cost = applied.reduce((n, r) => n + ruleCost(res, r), 0);
    total += cost;
    const rpo = on ? rpoFor(res, applied) : Infinity;
    for (const r of applied) if (r.coldAfter != null && !t.cold) notes.push(`${r.name} on ${res.id}: ${t.label} backups can’t move to cold storage, so the lifecycle setting is ignored.`);
    rows.push({ id: res.id, type: t.label, on, rpo, cost, tags: res.tags });
    const n = res.need;
    if (n === 'exclude') { add(`${res.id} is not backed up`, !on, on ? `${res.id} matches the plan’s tag selection and costs about $${f0(cost)}/month.` : 'Excluded by the tag selection.'); continue; }
    if (!n) continue;
    if (!on) { add(`${res.id} is protected`, false, `${res.id} isn’t selected by the plan’s resource assignment (tags: ${Object.entries(res.tags).map(([k, v]) => `${k}=${v}`).join(', ')}).`); continue; }
    add(`${res.id}: RPO ≤ ${n.rpo >= 1440 ? `${n.rpo / 1440} day` : `${n.rpo} minutes`}`, rpo <= n.rpo,
      rpo === Infinity ? 'No working rule backs it up.' : `Best rule gives an RPO of about ${rpo >= 1440 ? `${rpo / 1440} day(s)` : rpo >= 60 ? `${rpo / 60} hour(s)` : `${rpo} minutes`}${rpo === PITR_RPO_MIN ? ' (continuous backup)' : ''}.${n.rpo < 60 && !applied.some((r) => r.continuous) ? ' Snapshots run at most hourly — only continuous backup gets below that.' : ''}`);
    if (n.pitrDays) {
      const p = applied.filter((r) => r.continuous && t.pitr).reduce((m, r) => Math.max(m, r.retain), 0);
      add(`${res.id}: point-in-time restore for ${n.pitrDays} days`, p >= n.pitrDays, p ? `Continuous backups kept ${p} days.` : 'No continuous (PITR) rule applies.');
    }
    const daily = applied.filter((r) => (r.continuous && t.pitr) || FREQS[r.freq].minutes <= 1440).reduce((m, r) => Math.max(m, r.retain ?? Infinity), 0);
    add(`${res.id}: daily (or better) restore points for ${n.keep} days`, daily >= n.keep, daily ? `Kept ${days(daily === Infinity ? null : daily)}.` : 'No daily or more frequent rule applies.');
    if (n.longTerm) {
      const lt = applied.filter((r) => !r.continuous && FREQS[r.freq].minutes <= 43200).reduce((m, r) => Math.max(m, r.retain ?? Infinity), 0);
      add(`${res.id}: monthly restore points for ${days(n.longTerm)}`, lt >= n.longTerm, lt ? `Longest snapshot retention: ${days(lt === Infinity ? null : lt)}.` : 'No snapshot rule applies.');
    }
    if (n.maxKeep) {
      const over = applied.filter((r) => r.retain == null || r.retain > n.maxKeep);
      add(`${res.id}: nothing kept longer than ${days(n.maxKeep)}`, !over.length, over.length ? `${over.map((r) => r.name).join(', ')} keep${over.length === 1 ? 's' : ''} restore points ${over.some((r) => r.retain == null) ? 'forever' : 'too long'} — the records policy requires deletion.` : 'Every rule deletes on time.');
    }
    if (n.dr) {
      const c = applied.some((r) => r.copy === 'region' && ((r.continuous && t.pitr) || FREQS[r.freq].minutes <= 1440));
      add(`${res.id}: daily copies in another Region`, c, c ? 'Copied to us-west-2.' : 'No daily rule copies to another Region.');
    }
    if (n.isolated) {
      const c = applied.some((r) => r.copy === 'account');
      add(`${res.id}: copy in the separate backup account`, c, c ? 'Copied to the backup account’s vault.' : 'No rule copies to another account — a compromised production account could delete every backup.');
    }
  }
  const imm = sc.resources.some((r) => r.need?.immutable);
  if (imm) {
    const comp = L.mode === 'compliance';
    add('Backups can’t be deleted early by anyone', comp && (L.min ?? 0) >= 35,
      L.mode === 'governance' ? 'Governance mode: users with the right IAM permissions can still remove the lock or delete recovery points.' : comp ? `Compliance mode, minimum retention ${days(L.min)}.` : 'No Vault Lock.');
    add('Grace time is the shortest allowed (3 days)', comp && L.grace === GRACE_MIN_DAYS, comp ? `Grace time ${L.grace} days — after it ends the lock can’t be changed, even by AWS.` : 'Only compliance mode has a grace time.');
  }
  for (const nte of notes) if (/fail/.test(nte)) add('All backup and copy jobs succeed', false, nte);
  if (!notes.some((x) => /fail/.test(x))) add('All backup and copy jobs succeed', true, 'No job is rejected by Vault Lock.');
  add(`Within budget ($${sc.budget}/month)`, total <= sc.budget, `Estimated storage cost ≈ **$${f0(total)}/month** (illustrative prices: warm $${PRICE.warm}, cold $${PRICE.cold} per GB-month; copies double).`);
  return { checks, rows, notes: notes.filter((x) => !/fail/.test(x)), total };
}
