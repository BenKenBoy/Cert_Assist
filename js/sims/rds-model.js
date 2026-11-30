// Pure RDS / Aurora high-availability model: inject failures against a deployment and report
// downtime (RTO), data loss (RPO) and read impact. Unit tested.
//
// Failover times follow AWS documentation: Multi-AZ DB instance typically 60–120 s, Multi-AZ DB
// cluster typically under 35 s, Aurora replica promotion ~30 s (an Aurora cluster with no replica
// recreates the writer, typically within ~10 minutes), Aurora Global Database RPO ~1 s and RTO
// under a minute. Restore times and cost units are illustrative.

export const DEPLOYMENTS = {
  single: 'RDS Single-AZ DB instance',
  mazInstance: 'RDS Multi-AZ DB instance (one standby, not readable)',
  mazCluster: 'RDS Multi-AZ DB cluster (two readable standbys)',
  aurora: 'Aurora cluster (shared storage across 3 AZs)',
};

const DNS_DELAY = 30;       // clients noticing the endpoint change and reconnecting (RDS Proxy avoids this)
const RESTORE = 45 * 60;    // point-in-time restore to a new instance (illustrative)
const MANUAL = 30 * 60;     // someone notices and reconfigures the app

export function defaultRdsCfg() {
  return { deploy: 'single', replicas: 0, readReplica: 'none', global: false, proxy: false, backupDays: 0, endpoint: 'cluster', readsTo: 'writer' };
}

export function instances(cfg) {
  let n = { single: 1, mazInstance: 2, mazCluster: 3, aurora: 1 + cfg.replicas }[cfg.deploy];
  if (cfg.deploy !== 'aurora' && cfg.readReplica !== 'none') n += 1;
  if (cfg.deploy === 'aurora' && cfg.global) n += 1;
  return n + (cfg.proxy ? 0.25 : 0);
}

const readable = (cfg) => cfg.deploy === 'mazCluster' || (cfg.deploy === 'aurora' && cfg.replicas > 0) || (cfg.deploy !== 'aurora' && cfg.readReplica === 'same');

/** Writer failover within the Region: { seconds, note } */
function failover(cfg, azOutage) {
  const d = cfg.deploy;
  let s, note;
  if (d === 'single') {
    if (azOutage) return cfg.backupDays > 0 ? { seconds: RESTORE, rpo: 300, note: 'No standby: restore the latest automated backup into another AZ (up to ~5 minutes of transactions lost).' }
      : { seconds: Infinity, rpo: Infinity, note: 'No standby and no backups: the database is gone until the AZ recovers — and may be lost.' };
    s = 10 * 60; note = 'No standby: RDS recovers the instance on new hardware (data is on EBS, so nothing is lost).';
  } else if (d === 'mazInstance') { s = 120; note = 'Automatic failover to the synchronous standby (typically 60–120 s).'; }
  else if (d === 'mazCluster') { s = 35; note = 'Automatic failover to a readable standby (typically under 35 s).'; }
  else if (cfg.replicas > 0) { s = 30; note = 'An Aurora Replica in another AZ is promoted (~30 s).'; }
  else { s = 10 * 60; note = azOutage ? 'No replica: Aurora recreates the writer in a healthy AZ; the data survives because storage spans three AZs.' : 'No replica: Aurora recreates the writer instance.'; }
  if ((d === 'mazCluster' || d === 'aurora') && cfg.endpoint === 'instance') return { seconds: s + MANUAL, rpo: 0, note: `${note} But the app connects to the old writer’s instance endpoint, so it keeps failing until someone repoints it.` };
  if (!cfg.proxy) { s += DNS_DELAY; note += ' Clients reconnect once the endpoint’s DNS changes (+~30 s).'; }
  else note += ' RDS Proxy holds client connections and routes them to the new writer.';
  return { seconds: s, rpo: 0, note };
}

export function runEvent(cfg, ev) {
  if (ev === 'crash' || ev === 'az') {
    const f = failover(cfg, ev === 'az');
    const readsOk = ev === 'az' && cfg.readsTo === 'reader' && readable(cfg);
    return { rto: f.seconds, rpo: f.rpo, note: f.note + (readsOk ? ' Reads kept flowing through the reader endpoint.' : '') };
  }
  if (ev === 'region') {
    if (cfg.deploy === 'aurora' && cfg.global) return { rto: 60, rpo: 1, note: 'Aurora Global Database: the secondary Region is promoted (RPO typically ~1 s, RTO under a minute).' };
    if (cfg.deploy !== 'aurora' && cfg.readReplica === 'cross') return { rto: 15 * 60, rpo: 60, note: 'The cross-Region read replica is promoted manually and the app is repointed; asynchronous lag loses recent writes.' };
    return { rto: Infinity, rpo: Infinity, note: 'Nothing exists outside the failed Region — down until it recovers.' };
  }
  if (ev === 'delete') {
    if (cfg.backupDays > 0) return { rto: RESTORE, rpo: 0, note: 'Standbys and replicas faithfully copied the DELETE. Point-in-time restore to a new instance just before it, then copy the table back.' };
    return { rto: Infinity, rpo: Infinity, note: 'Standbys and replicas copied the DELETE, and there are no automated backups — the data is gone.' };
  }
  if (ev === 'reads') {
    const ok = cfg.readsTo === 'reader' && readable(cfg);
    return { rto: 0, rpo: 0, slow: !ok, note: ok ? 'Reports ran on readable replicas; the writer was unaffected.' : cfg.readsTo === 'reader' ? 'There is no readable replica, so “reader” traffic still lands on the writer and write latency spikes.' : 'Reports run on the writer, so write latency spikes.' };
  }
  if (ev === 'storm') {
    return { rto: 0, rpo: 0, slow: !cfg.proxy, note: cfg.proxy ? 'RDS Proxy pooled thousands of Lambda connections into a few database connections.' : 'Thousands of short-lived Lambda connections exhausted max_connections — “too many connections” errors.' };
  }
  return { rto: 0, rpo: 0, note: '' };
}

export const EVENTS = {
  crash: 'Writer instance fails',
  az: 'Writer’s Availability Zone goes offline',
  region: 'Entire Region outage',
  delete: 'Accidental DELETE of the orders table (10 minutes ago)',
  reads: 'Reporting dashboard sends 5× normal read traffic',
  storm: 'Lambda burst opens 5,000 connections',
};

export const RDS_SCENARIOS = {
  oltp: {
    title: 'Order database: survive an AZ failure',
    brief: 'A MySQL order database must recover **automatically** from an instance or AZ failure with **RTO ≤ 3 minutes** and **no data loss**, and the team must be able to recover from an accidental delete for **7 days**. Budget: **2 instance-equivalents**.',
    events: ['crash', 'az', 'delete'], maxRto: 180, maxRpo: 0, budget: 2, minBackup: 7,
  },
  saas: {
    title: 'SaaS app: fast failover, heavy reads, Lambda',
    brief: 'A PostgreSQL-compatible SaaS backend. App-visible failover must be **≤ 40 s**. A reporting dashboard bursts to 5× read traffic and must **not slow writes**. The API runs on **Lambda**, which opens thousands of connections. Budget: **4 instance-equivalents**.',
    events: ['crash', 'az', 'reads', 'storm'], maxRto: 40, maxRpo: 0, budget: 4, minBackup: 1,
  },
  global: {
    title: 'Global retailer: Region-level disaster recovery',
    brief: 'Customers worldwide. The business requires surviving a **full Region outage** with **RPO ≤ 1 s and RTO ≤ 1 minute**, AZ failures handled within **1 minute**, and recovery from accidental deletes. Budget: **5 instance-equivalents**.',
    events: ['az', 'region', 'delete'], maxRto: 60, maxRpo: 1, budget: 5, minBackup: 1, deleteSeparate: true,
  },
};

const fmt = (s) => (s === Infinity ? 'unbounded' : s >= 3600 ? `${(s / 3600).toFixed(1)} h` : s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`);
export { fmt as fmtSeconds };

export function runRds(sc, cfg) {
  const results = sc.events.map((ev) => {
    const r = runEvent(cfg, ev);
    let pass;
    if (ev === 'reads' || ev === 'storm') pass = !r.slow;
    else if (ev === 'delete') pass = r.rpo !== Infinity && cfg.backupDays >= sc.minBackup;
    else pass = r.rto <= sc.maxRto && r.rpo <= sc.maxRpo;
    return { ev, label: EVENTS[ev], ...r, pass };
  });
  const cost = instances(cfg);
  const checks = [
    ...results.map((r) => ({ name: r.label, pass: r.pass, detail: `${r.ev === 'reads' || r.ev === 'storm' ? (r.slow ? 'Impact: degraded. ' : 'Impact: none. ') : `Downtime ${fmt(r.rto)} · data lost ${r.rpo === Infinity ? 'all' : r.rpo ? `~${fmt(r.rpo)}` : 'none'}. `}${r.note}${r.ev === 'delete' && cfg.backupDays > 0 && cfg.backupDays < sc.minBackup ? ` (Retention is ${cfg.backupDays} days; ${sc.minBackup} required.)` : ''}` })),
    { name: `Cost ≤ ${sc.budget} instance-equivalents`, pass: cost <= sc.budget, detail: `${cost} instance-equivalents running.` },
  ];
  return { results, checks, cost };
}
