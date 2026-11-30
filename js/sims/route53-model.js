// Pure Route 53 resolver model: routing policies, health checks, and scenario grading. Unit tested.
//
// cfg = { policy, records: [{ endpoint, include, weight, role: 'primary'|'secondary', location, healthCheck }] }
// health = { [endpointId]: boolean }   (actual endpoint health; only *observed* by records with a health check)

import { rng } from '../core/quiz-engine.js';

export const POLICIES = ['simple', 'weighted', 'latency', 'failover', 'geolocation', 'multivalue'];
export const LOCATIONS = ['default', 'North America', 'Europe', 'Asia', 'Oceania', 'United States', 'Germany', 'Japan'];

export const CLIENTS = [
  { id: 'nyc', name: 'New York', continent: 'North America', country: 'United States' },
  { id: 'sfo', name: 'San Francisco', continent: 'North America', country: 'United States' },
  { id: 'fra', name: 'Frankfurt', continent: 'Europe', country: 'Germany' },
  { id: 'tyo', name: 'Tokyo', continent: 'Asia', country: 'Japan' },
  { id: 'syd', name: 'Sydney', continent: 'Oceania', country: 'Australia' },
];

// Illustrative round-trip latencies (ms) from each client to each Region.
export const LATENCY = {
  nyc: { 'us-east-1': 12, 'us-west-2': 70, 'eu-central-1': 90, 'ap-northeast-1': 170 },
  sfo: { 'us-east-1': 68, 'us-west-2': 22, 'eu-central-1': 150, 'ap-northeast-1': 110 },
  fra: { 'us-east-1': 92, 'us-west-2': 155, 'eu-central-1': 8, 'ap-northeast-1': 230 },
  tyo: { 'us-east-1': 165, 'us-west-2': 105, 'eu-central-1': 235, 'ap-northeast-1': 9 },
  syd: { 'us-east-1': 200, 'us-west-2': 140, 'eu-central-1': 280, 'ap-northeast-1': 110 },
};

/** Route 53 treats a record with no health check as always healthy. */
const isHealthy = (rec, health) => !rec.healthCheck || health[rec.endpoint] !== false;
const client = (id) => CLIENTS.find((c) => c.id === id);

/**
 * Resolve one DNS query. Returns { answers: [endpointId], reason } — answers empty = no answer (NODATA).
 * `rand` is used for weighted / simple selection.
 */
export function resolve(cfg, endpoints, clientId, health, rand = Math.random) {
  const recs = cfg.records.filter((r) => r.include);
  const c = client(clientId);
  const region = (r) => endpoints.find((e) => e.id === r.endpoint).region;
  if (!recs.length) return { answers: [], reason: 'No records exist for this name.' };

  switch (cfg.policy) {
    case 'simple': {
      // One record set; values returned in random order; no health checks.
      return { answers: recs.map((r) => r.endpoint), reason: 'Simple routing returns all values; the client picks one. Health checks are not supported.' };
    }
    case 'weighted': {
      const pool = recs.filter((r) => isHealthy(r, health));
      if (!pool.length) return { answers: [], reason: 'No healthy weighted records.' };
      const total = pool.reduce((s, r) => s + Math.max(0, +r.weight || 0), 0);
      if (total === 0) { const r = pool[Math.floor(rand() * pool.length)]; return { answers: [r.endpoint], reason: 'All weights are 0, so records are chosen with equal probability.' }; }
      let x = rand() * total;
      for (const r of pool) { x -= Math.max(0, +r.weight || 0); if (x < 0) return { answers: [r.endpoint], reason: `Chosen with probability ${Math.round(((+r.weight) / total) * 100)}% (weight ${r.weight} of ${total}).` }; }
      return { answers: [pool.at(-1).endpoint], reason: 'Weighted choice.' };
    }
    case 'latency': {
      const pool = recs.filter((r) => isHealthy(r, health));
      if (!pool.length) return { answers: [], reason: 'No healthy latency records.' };
      const best = pool.reduce((a, b) => (LATENCY[clientId][region(a)] <= LATENCY[clientId][region(b)] ? a : b));
      return { answers: [best.endpoint], reason: `Lowest latency from ${c.name}: ${region(best)} (${LATENCY[clientId][region(best)]} ms)${pool.length < recs.length ? ' — unhealthy Regions skipped' : ''}.` };
    }
    case 'failover': {
      const primary = recs.find((r) => r.role === 'primary');
      const secondary = recs.find((r) => r.role === 'secondary');
      if (!primary) return { answers: secondary ? [secondary.endpoint] : [], reason: 'No primary record configured.' };
      if (isHealthy(primary, health)) return { answers: [primary.endpoint], reason: primary.healthCheck ? 'Primary health check is passing.' : 'Primary has no health check, so Route 53 always treats it as healthy — even if the server is down.' };
      if (secondary) return { answers: [secondary.endpoint], reason: 'Primary health check failed → answering with the secondary.' };
      return { answers: [primary.endpoint], reason: 'Primary failed but there is no secondary record.' };
    }
    case 'geolocation': {
      const match = (loc) => recs.find((r) => r.location === loc && isHealthy(r, health));
      const chosen = match(c.country) || match(c.continent) || match('default');
      if (!chosen) return { answers: [], reason: `No record matches ${c.name} (${c.country}, ${c.continent}) and there is no default record → no answer.` };
      const how = chosen.location === c.country ? 'country' : chosen.location === c.continent ? 'continent' : 'default';
      return { answers: [chosen.endpoint], reason: `Matched by ${how} (${chosen.location}).` };
    }
    case 'multivalue': {
      const pool = recs.filter((r) => isHealthy(r, health)).slice(0, 8);
      return { answers: pool.map((r) => r.endpoint), reason: `Returns up to 8 healthy records (${pool.length} here)${pool.length < recs.length ? '; unhealthy records are omitted' : ''}.` };
    }
    default: return { answers: [], reason: 'Unknown policy.' };
  }
}

/** Fraction of N queries answered with each endpoint (for weighted/simple). Deterministic via seed. */
export function distribution(cfg, endpoints, clientId, health, n = 2000, seed = 7) {
  const r = rng(seed), counts = {};
  for (let i = 0; i < n; i++) {
    const a = resolve(cfg, endpoints, clientId, health, r).answers[0];
    if (a) counts[a] = (counts[a] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, v / n]));
}

const names = (eps, ids) => ids.map((id) => eps.find((e) => e.id === id)?.label ?? id).join(', ');
const allHealthy = (eps) => Object.fromEntries(eps.map((e) => [e.id, true]));

export const R53_SCENARIOS = {
  canary: {
    title: 'Canary release (blue/green)',
    brief: 'Version 2 of the app runs on the green stack. Send roughly **10%** of users to green and the rest to blue, so you can watch error rates before shifting more traffic.',
    endpoints: [{ id: 'blue', label: 'blue (v1)', region: 'us-east-1', ip: '198.51.100.10' }, { id: 'green', label: 'green (v2)', region: 'us-east-1', ip: '198.51.100.20' }],
    tests(cfg) {
      const eps = this.endpoints, d = distribution(cfg, eps, 'nyc', allHealthy(eps));
      const g = d.green || 0;
      return [
        { name: 'Uses weighted routing', pass: cfg.policy === 'weighted', detail: `Policy is ${cfg.policy}.` },
        { name: '~10% of queries go to green (5–15%)', pass: g >= 0.05 && g <= 0.15, detail: `Green received ${Math.round(g * 100)}% of 2,000 simulated queries.` },
        { name: 'Blue still serves most traffic', pass: (d.blue || 0) >= 0.8, detail: `Blue received ${Math.round((d.blue || 0) * 100)}%.` },
      ];
    },
  },
  latency: {
    title: 'Global app: lowest latency',
    brief: 'The app runs in **us-east-1**, **eu-central-1** and **ap-northeast-1**. Every user should reach the Region with the lowest latency, and if a Region becomes unhealthy, its users must automatically go to the next-best Region.',
    endpoints: [{ id: 'use1', label: 'us-east-1 ALB', region: 'us-east-1', ip: '203.0.113.11' }, { id: 'euc1', label: 'eu-central-1 ALB', region: 'eu-central-1', ip: '203.0.113.12' }, { id: 'apne1', label: 'ap-northeast-1 ALB', region: 'ap-northeast-1', ip: '203.0.113.13' }],
    tests(cfg) {
      const eps = this.endpoints, h = allHealthy(eps);
      const r = (c, hh = h) => resolve(cfg, eps, c, hh, () => 0.5).answers;
      const down = { ...h, euc1: false };
      return [
        { name: 'Uses latency-based routing', pass: cfg.policy === 'latency', detail: `Policy is ${cfg.policy}.` },
        { name: 'New York → us-east-1', pass: r('nyc')[0] === 'use1', detail: `Got ${names(eps, r('nyc')) || 'no answer'}.` },
        { name: 'Frankfurt → eu-central-1', pass: r('fra')[0] === 'euc1', detail: `Got ${names(eps, r('fra')) || 'no answer'}.` },
        { name: 'Tokyo → ap-northeast-1', pass: r('tyo')[0] === 'apne1', detail: `Got ${names(eps, r('tyo')) || 'no answer'}.` },
        { name: 'If eu-central-1 fails, Frankfurt moves to us-east-1', pass: r('fra', down)[0] === 'use1', detail: `With eu-central-1 down, Frankfurt got ${names(eps, r('fra', down)) || 'no answer'}. Records need health checks to detect failures.` },
      ];
    },
  },
  failover: {
    title: 'Active-passive disaster recovery',
    brief: 'Production runs in **us-east-1**. A static "we’ll be right back" site in S3 (**us-west-2**) should take over automatically only when production is unhealthy.',
    endpoints: [{ id: 'prod', label: 'production (us-east-1)', region: 'us-east-1', ip: '203.0.113.21' }, { id: 'dr', label: 'S3 static site (us-west-2)', region: 'us-west-2', ip: '203.0.113.22' }],
    tests(cfg) {
      const eps = this.endpoints, h = allHealthy(eps);
      const up = resolve(cfg, eps, 'nyc', h, () => 0.5).answers, down = resolve(cfg, eps, 'nyc', { ...h, prod: false }, () => 0.5).answers;
      return [
        { name: 'Uses failover routing', pass: cfg.policy === 'failover', detail: `Policy is ${cfg.policy}.` },
        { name: 'Normally, users get production', pass: up.length === 1 && up[0] === 'prod', detail: `Got ${names(eps, up) || 'no answer'}.` },
        { name: 'When production fails, users get the S3 site', pass: down.length === 1 && down[0] === 'dr', detail: `With production down, got ${names(eps, down) || 'no answer'}. The primary needs a health check.` },
      ];
    },
  },
  geo: {
    title: 'Data residency by location',
    brief: 'For GDPR, users in **Europe** must be served from **eu-central-1**. Everyone else is served from **us-east-1** — including countries you haven’t thought of.',
    endpoints: [{ id: 'eu', label: 'eu-central-1', region: 'eu-central-1', ip: '203.0.113.31' }, { id: 'us', label: 'us-east-1', region: 'us-east-1', ip: '203.0.113.32' }],
    tests(cfg) {
      const eps = this.endpoints, h = allHealthy(eps);
      const r = (c) => resolve(cfg, eps, c, h, () => 0.5).answers;
      return [
        { name: 'Uses geolocation routing', pass: cfg.policy === 'geolocation', detail: `Policy is ${cfg.policy}. (Latency routing can’t guarantee where users are served from.)` },
        { name: 'Frankfurt → eu-central-1', pass: r('fra')[0] === 'eu', detail: `Got ${names(eps, r('fra')) || 'no answer'}.` },
        { name: 'New York → us-east-1', pass: r('nyc')[0] === 'us', detail: `Got ${names(eps, r('nyc')) || 'no answer'}.` },
        { name: 'Sydney (no specific rule) still gets an answer → us-east-1', pass: r('syd')[0] === 'us', detail: `Got ${names(eps, r('syd')) || 'no answer'}. Add a **default** location record.` },
      ];
    },
  },
};

export function defaultConfig(scenario) {
  return { policy: 'simple', records: scenario.endpoints.map((e) => ({ endpoint: e.id, include: true, weight: 1, role: 'primary', location: 'default', healthCheck: false })) };
}
