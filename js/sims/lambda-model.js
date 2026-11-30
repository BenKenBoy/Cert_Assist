// Pure AWS Lambda concurrency model. Unit tested.
//
// Concurrency = requests per second × duration in seconds. The Regional account quota defaults to
// 1,000 concurrent executions shared by every function; reserved concurrency carves out (and caps)
// a share, and at least 100 must stay unreserved. Each function scales by up to 1,000 execution
// environments every 10 seconds. Cold-start and cost figures are illustrative.

export const ACCOUNT_LIMIT = 1000;
export const MIN_UNRESERVED = 100;
const ASYNC_RETRY_SECONDS = 6 * 3600;   // Lambda retries throttled async events for up to 6 hours

const f0 = (n) => Math.round(n).toLocaleString('en-US');
const fmtT = (s) => (s === Infinity ? 'never' : s >= 3600 ? `${(s / 3600).toFixed(1)} h` : s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`);

/** Share the unreserved pool among unreserved functions in proportion to demand. */
export function allocate(fns, reserved) {
  const sumRes = Object.values(reserved).reduce((n, v) => n + (v ?? 0), 0);
  const pool = ACCOUNT_LIMIT - sumRes;
  const unres = fns.filter((f) => reserved[f.id] == null);
  const demandU = unres.reduce((n, f) => n + f.demand, 0);
  const ratio = demandU > pool ? pool / demandU : 1;
  const out = {};
  for (const f of fns) out[f.id] = reserved[f.id] != null ? Math.min(f.demand, reserved[f.id]) : f.demand * ratio;
  return { alloc: out, pool, sumRes };
}

// ------------------------------------------------------------------ scenarios
export const LAMBDA_SCENARIOS = {
  neighbour: {
    title: 'Noisy neighbour: bulk upload vs checkout',
    brief: 'Three functions share the account’s **1,000** concurrency. A marketing team bulk-uploads images: **2,000 S3 events/s for 5 minutes** trigger **resize** (0.6 s each, invoked asynchronously). **checkout** behind API Gateway (synchronous) peaks at **60** concurrent executions and must never throttle — and must keep guaranteed capacity even if other teams add functions. resize writes to a database that accepts at most **400** connections. The nightly **report** function needs about 20.',
    fns: [
      { id: 'checkout', label: 'checkout', trigger: 'API Gateway (synchronous)', demand: 60, duration: 0.5 },
      { id: 'resize', label: 'resize', trigger: 'S3 events (asynchronous)', demand: 1200, duration: 0.6, events: 600000 },
      { id: 'report', label: 'report', trigger: 'EventBridge schedule (asynchronous)', demand: 20, duration: 30 },
    ],
  },
  coldstart: {
    title: 'Cold starts on a latency-sensitive API',
    brief: 'A Java **quote** API is idle overnight. At 09:00 traffic ramps to **200 requests/s** (0.25 s each, so a peak of **50** concurrent executions). Initialising a new execution environment takes about **3 s**. The SLA says **no request may take longer than 500 ms**. Budget: at most **75** units of provisioned concurrency.',
    fns: [{ id: 'quote', label: 'quote', trigger: 'API Gateway (synchronous)', demand: 50, duration: 0.25, init: 3, snapInit: 0.4 }],
  },
  sqs: {
    title: 'SQS consumer protecting a database',
    brief: 'An **orders** queue receives bursts of **50,000 messages**. The **ingest** function takes **1 s** per message and writes to a database that allows at most **50 connections**. Throttling must not push healthy messages into the dead-letter queue, and the backlog should clear within **30 minutes**.',
    fns: [{ id: 'ingest', label: 'ingest', trigger: 'SQS event source mapping', demand: 1000, duration: 1, messages: 50000 }],
  },
};

export function defaultLambdaCfg() {
  return { reserved: {}, provisioned: 0, snapStart: false, esmMax: null, visibility: 30, timeout: 30, maxReceive: 2 };
}

export function runLambda(sc, cfg, key) {
  const checks = [], rows = [];
  const add = (name, pass, detail) => checks.push({ name, pass, detail });
  const reserved = cfg.reserved || {};
  const sumRes = Object.values(reserved).reduce((n, v) => n + (v ?? 0), 0);
  if (sumRes > ACCOUNT_LIMIT - MIN_UNRESERVED) {
    return { error: `Reserved concurrency totals ${sumRes}. Lambda keeps at least ${MIN_UNRESERVED} unreserved, so you can reserve at most ${ACCOUNT_LIMIT - MIN_UNRESERVED} of ${ACCOUNT_LIMIT}.`, checks: [], rows: [] };
  }

  if (key === 'neighbour') {
    const { alloc, pool } = allocate(sc.fns, reserved);
    for (const f of sc.fns) rows.push({ fn: f.label, trigger: f.trigger, demand: f.demand, reserved: reserved[f.id] ?? '—', got: alloc[f.id], throttled: Math.max(0, 1 - alloc[f.id] / f.demand) });
    const co = sc.fns[0], rs = sc.fns[1], rp = sc.fns[2];
    const coThr = 1 - alloc.checkout / co.demand;
    const drain = alloc.resize > 0 ? rs.events / (alloc.resize / rs.duration) : Infinity;
    add('checkout never throttles (customers would get HTTP 429)', coThr <= 0, coThr > 0 ? `${Math.round(coThr * 100)}% of checkout requests throttled — the burst took the shared pool.` : `checkout got all ${co.demand} executions it needed.`);
    add('checkout has guaranteed capacity (reserved ≥ its peak of 60)', (reserved.checkout ?? 0) >= co.demand, reserved.checkout != null ? `Reserved ${reserved.checkout}.` : 'No reservation: a new function or another burst could take the pool.');
    add('resize stays within the database’s 400 connections', alloc.resize <= 400, `resize peaked at ${f0(alloc.resize)} concurrent executions.`);
    add('No resize events lost', drain <= ASYNC_RETRY_SECONDS, drain === Infinity ? 'resize can’t run at all (reserved concurrency 0): events expire after Lambda’s 6-hour retry window.' : `Throttled async events are retried; the 600,000-event backlog clears in ${fmtT(drain)} (limit: 6 h of retries).`);
    add('report still gets its ~20 executions', alloc.report >= rp.demand - 0.5, `report got ${f0(alloc.report)}. Unreserved pool: ${pool}.`);
  }

  if (key === 'coldstart') {
    const f = sc.fns[0], P = cfg.provisioned || 0;
    if (P > 0 && cfg.snapStart) return { error: 'SnapStart and provisioned concurrency can’t be used on the same function version. Choose one.', checks: [], rows: [] };
    if (reserved.quote != null && P > reserved.quote) return { error: `Provisioned concurrency (${P}) can’t exceed the function’s reserved concurrency (${reserved.quote}).`, checks: [], rows: [] };
    const init = cfg.snapStart ? f.snapInit : f.init;
    const cold = Math.max(0, f.demand - P);
    const worst = cold > 0 ? (init + f.duration) * 1000 : f.duration * 1000;
    rows.push({ fn: f.label, trigger: f.trigger, demand: f.demand, reserved: reserved.quote ?? '—', got: f.demand, provisioned: P, cold, worst });
    add('No request slower than 500 ms', worst <= 500, cold ? `${cold} requests hit a cold start during the ramp: ${f0(init * 1000)} ms initialisation + ${f.duration * 1000} ms = ${f0(worst)} ms.${cfg.snapStart ? ' SnapStart cut initialisation from ~3 s, but not enough for this SLA.' : ''}` : `All ${f.demand} concurrent executions were pre-initialised: ${f.duration * 1000} ms.`);
    add('Provisioned concurrency within budget (≤ 75)', P <= 75, `Provisioned ${P}.`);
    add('Peak traffic served without throttling', reserved.quote == null || reserved.quote >= f.demand, reserved.quote != null && reserved.quote < f.demand ? `Reserved concurrency ${reserved.quote} caps the function below its peak of ${f.demand}.` : `Peak ${f.demand} is far below the 1,000-per-10-seconds scaling rate and the account quota.`);
  }

  if (key === 'sqs') {
    const f = sc.fns[0];
    if (cfg.esmMax != null && (cfg.esmMax < 2 || cfg.esmMax > 1000)) return { error: 'Maximum concurrency for an SQS event source must be between 2 and 1,000.', checks: [], rows: [] };
    const cap = Math.min(cfg.esmMax ?? ACCOUNT_LIMIT, reserved.ingest ?? ACCOUNT_LIMIT);
    const throttles = reserved.ingest != null && (cfg.esmMax == null || cfg.esmMax > reserved.ingest);
    const drain = cap > 0 ? f.messages / (cap / f.duration) : Infinity;
    rows.push({ fn: f.label, trigger: f.trigger, demand: cfg.esmMax ?? 'scales up', reserved: reserved.ingest ?? '—', got: cap, throttled: throttles ? 1 : 0 });
    add('Database sees at most 50 connections', cap <= 50, `Up to ${f0(cap)} concurrent invocations${cfg.esmMax == null && reserved.ingest == null ? ' (the event source keeps scaling while messages are waiting)' : ''}.`);
    add('Event source mapping is not throttled', !throttles, throttles ? `Reserved concurrency ${reserved.ingest} is below what the poller tries to invoke, so batches are throttled and return to the queue. Set the event source’s **maximum concurrency** instead (or keep it ≤ reserved).` : 'Pollers never invoke more than the function can run.');
    add('Healthy messages never reach the DLQ', !(throttles && cfg.maxReceive < 5) && cfg.timeout >= f.duration, cfg.timeout < f.duration ? `Function timeout ${cfg.timeout} s is shorter than the ${f.duration} s of work: every message fails.` : throttles && cfg.maxReceive < 5 ? `Throttled batches count as receives; with maxReceiveCount ${cfg.maxReceive} good messages hit the DLQ. AWS suggests at least 5.` : `maxReceiveCount ${cfg.maxReceive}.`);
    add('Visibility timeout ≥ 6 × function timeout', cfg.visibility >= 6 * cfg.timeout, `Visibility ${cfg.visibility} s vs function timeout ${cfg.timeout} s (AWS recommends at least six times, to allow for retries).`);
    add('Backlog clears within 30 minutes', drain <= 1800, `${f0(f.messages)} messages at ${f0(cap)} per second → ${fmtT(drain)}.`);
  }
  return { checks, rows };
}
