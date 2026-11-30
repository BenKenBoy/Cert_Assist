// Pure SQS/SNS decoupling model: given an architecture, replay a scenario's failure injections
// and report what each consumer experiences. Unit tested.
//
// cfg = { topology: 'direct'|'queue'|'topic'|'fanout', queueType: 'standard'|'fifo',
//         groupId: 'none'|'constant'|'entity', dedup, visibility, dlq, maxReceive, waitTime }

export const TOPOLOGIES = {
  direct: 'Synchronous calls (producer calls each consumer’s API)',
  queue: 'One SQS queue shared by all consumers',
  topic: 'SNS topic pushing directly to each consumer',
  fanout: 'SNS topic → one SQS queue per consumer (fan-out)',
};

const usesQueue = (c) => c.topology === 'queue' || c.topology === 'fanout';

export function defaultDecoupleCfg() {
  return { topology: 'direct', queueType: 'standard', groupId: 'none', dedup: false, visibility: 30, dlq: false, maxReceive: 5, waitTime: 0 };
}

/** Returns { stats: [{label,value}], checks: [{name,pass,detail}], timeline: [string] } */
export function runDecouple(sc, cfg) {
  const checks = [], stats = [], timeline = [];
  const q = usesQueue(cfg);
  const fifo = q && cfg.queueType === 'fifo';
  const add = (name, pass, detail) => checks.push({ name, pass, detail });

  if (sc.id === 'fanout') {
    const N = sc.events, consumers = sc.consumers.length;
    const each = cfg.topology === 'queue' ? Math.round(N / consumers) : cfg.topology === 'direct' ? N - sc.outageEvents : cfg.topology === 'topic' ? N - sc.outageEvents : N;
    const emailGot = cfg.topology === 'queue' ? each : cfg.topology === 'fanout' ? N : N - sc.outageEvents;
    stats.push({ label: 'Orders placed', value: N }, { label: 'Events each consumer received', value: cfg.topology === 'queue' ? `≈${each} (competing consumers)` : `${N} (email: ${emailGot})` },
      { label: 'Checkouts failed or slowed during the email outage', value: cfg.topology === 'direct' ? sc.outageEvents : 0 });
    timeline.push('09:00 Orders flow normally.', '09:10 Email service goes down for 15 minutes.');
    if (cfg.topology === 'direct') timeline.push(`09:10 Checkout calls the email API synchronously: ${sc.outageEvents} checkouts time out or fail.`);
    if (cfg.topology === 'topic') timeline.push('09:10 SNS retries delivery to the email endpoint, then gives up — those notifications are lost.');
    if (cfg.topology === 'fanout') timeline.push('09:10 Messages wait in the email queue; checkout is unaffected.', '09:25 Email service recovers and drains its backlog.');
    if (cfg.topology === 'queue') timeline.push('All three services poll one queue: each message goes to whichever consumer receives it first, so each service sees only about a third of the orders.');
    add('Checkout never waits on, or fails because of, a consumer', cfg.topology !== 'direct', cfg.topology === 'direct' ? 'Synchronous calls couple checkout to every downstream service’s availability and latency.' : 'The producer publishes and moves on.');
    add('Every consumer gets every order', cfg.topology === 'topic' || cfg.topology === 'fanout', cfg.topology === 'queue' ? 'A queue delivers each message to ONE consumer. Consumers sharing a queue compete for messages.' : cfg.topology === 'direct' ? 'Only while every service is up.' : 'SNS delivers a copy to every subscriber.');
    add('No orders lost while a consumer is down for 15 minutes', cfg.topology === 'fanout', cfg.topology === 'fanout' ? 'Each consumer’s queue buffers messages (retention up to 14 days).' : cfg.topology === 'queue' ? 'The other services keep taking messages from the shared queue, so the email service never sees its share.' : 'Nothing buffers messages for the failed consumer.');
    if (q) add('Long polling enabled (WaitTimeSeconds > 0)', cfg.waitTime > 0, `${emptyReceives(cfg, 3)} empty ReceiveMessage calls per day across 3 consumers.`);
  }

  if (sc.id === 'transcode') {
    const dup = q && cfg.visibility < sc.processing ? Math.round(sc.jobs * 0.9) : 0;
    const poisonReceives = !q ? 0 : cfg.dlq ? sc.poison * cfg.maxReceive : sc.poison * Math.floor((4 * 86400) / Math.max(cfg.visibility, 1));
    const lostDirect = cfg.topology === 'direct' || cfg.topology === 'topic' ? Math.round(sc.jobs * 0.55) : 0;
    stats.push({ label: 'Upload jobs', value: sc.jobs }, { label: 'Jobs processed twice (visibility timeout expired mid-job)', value: dup },
      { label: 'Wasted attempts on corrupt files', value: poisonReceives.toLocaleString() }, { label: 'Jobs rejected during the burst', value: lostDirect });
    timeline.push('Burst: 2,000 uploads arrive in 5 minutes; 20 workers each take up to 5 minutes per video.');
    if (!q) timeline.push('No buffer: when every worker is busy, new jobs are refused or dropped.');
    if (q && cfg.visibility < sc.processing) timeline.push(`After ${cfg.visibility} s the message becomes visible again while the first worker is still transcoding — a second worker starts the same job.`);
    if (q && !cfg.dlq) timeline.push('Corrupt files crash the worker, reappear after the visibility timeout and are retried until the 4-day retention expires.');
    if (q && cfg.dlq) timeline.push(`Corrupt files move to the dead-letter queue after ${cfg.maxReceive} failed attempts for investigation.`);
    add('Burst is buffered — no jobs rejected', q, q ? 'The queue absorbs the burst; workers drain it (scale them on backlog per instance).' : 'Push or synchronous delivery fails when consumers are saturated.');
    add(`Visibility timeout ≥ processing time (${sc.processing} s)`, q && cfg.visibility >= sc.processing, q ? `Visibility timeout is ${cfg.visibility} s.` : 'No queue.');
    add('Poison messages isolated in a dead-letter queue', q && cfg.dlq && cfg.maxReceive >= 2 && cfg.maxReceive <= 10, !cfg.dlq ? 'No DLQ configured.' : cfg.maxReceive < 2 ? 'maxReceiveCount 1 sends any transient failure straight to the DLQ.' : cfg.maxReceive > 10 ? 'More than 10 attempts wastes worker time on files that will never succeed.' : `maxReceiveCount ${cfg.maxReceive}.`);
    add('Long polling enabled (WaitTimeSeconds > 0)', q && cfg.waitTime > 0, q ? `${emptyReceives(cfg, 20).toLocaleString()} empty receives per day across 20 workers.` : 'No queue.');
    add('Standard queue (no ordering needed; maximum throughput)', q && cfg.queueType === 'standard', fifo ? 'FIFO adds ordering you don’t need and caps throughput.' : '');
  }

  if (sc.id === 'ledger') {
    const parallel = fifo ? (cfg.groupId === 'entity' ? Infinity : 1) : Infinity;
    const throughput = Math.min(parallel === Infinity ? 1e9 : parallel / sc.processing, sc.workers / sc.processing);
    const backlogPerMin = Math.max(0, Math.round((sc.rate - throughput) * 60));
    const outOfOrder = q && !fifo ? Math.round(sc.rate * 60 * 0.004) : 0;
    const dupes = q && (!fifo || !cfg.dedup) ? Math.round(sc.rate * 60 * 0.001) : 0;
    stats.push({ label: 'Postings per minute', value: sc.rate * 60 }, { label: 'Processed per minute', value: Math.round(Math.min(throughput, sc.rate) * 60) },
      { label: 'Backlog growth per minute', value: backlogPerMin }, { label: 'Out-of-order postings per minute', value: outOfOrder }, { label: 'Duplicate postings per minute', value: dupes });
    if (!fifo) timeline.push('Standard queues deliver at least once with best-effort ordering: a withdrawal can be applied before the deposit that funds it, and a retried send creates a second posting.');
    if (fifo && cfg.groupId === 'constant') timeline.push('Every message shares one MessageGroupId, so only one message can be in flight at a time — the whole bank waits in a single line.');
    if (fifo && cfg.groupId === 'entity') timeline.push('MessageGroupId = accountId: order is kept per account while different accounts are processed in parallel.');
    if (fifo && !cfg.dedup) timeline.push('Producer retries after a timeout send the same posting again; without a deduplication ID or content-based deduplication both are delivered.');
    if (fifo && !cfg.dlq) timeline.push('A posting that always fails blocks the rest of its account’s group until it expires.');
    add('Queue between producer and ledger service', q, q ? '' : 'Without a queue there is no ordering or deduplication guarantee to rely on.');
    add('Postings for an account are applied in order', fifo && cfg.groupId !== 'none', fifo ? (cfg.groupId === 'none' ? 'FIFO messages need a MessageGroupId.' : 'FIFO preserves order within each message group.') : 'Standard queues only offer best-effort ordering.');
    add(`Keeps up with ${sc.rate} postings/s`, q && backlogPerMin === 0 && (!fifo || cfg.groupId === 'entity'), `Processing ${Math.round(Math.min(throughput, sc.rate))}/s.`);
    add('No duplicate postings', fifo && cfg.dedup, fifo ? (cfg.dedup ? 'Deduplication drops repeats sent within the 5-minute window.' : 'Turn on content-based deduplication or send a MessageDeduplicationId.') : 'Standard queues are at-least-once.');
    add('A failing posting can’t block its account forever (DLQ)', q && cfg.dlq, cfg.dlq ? `Moves to the DLQ after ${cfg.maxReceive} attempts.` : 'No DLQ.');
  }
  return { checks, stats, timeline };
}

/** Empty receives/day for idle consumers: short polling returns immediately; long polling waits up to WaitTimeSeconds. */
export function emptyReceives(cfg, consumers, idleFraction = 0.6) {
  const perSecond = cfg.waitTime > 0 ? 1 / cfg.waitTime : 1;
  return Math.round(86400 * idleFraction * perSecond * consumers);
}

export const DC_SCENARIOS = {
  fanout: {
    id: 'fanout', title: 'Order events to three services',
    brief: 'When a customer checks out, **Inventory**, **Email** and **Analytics** must each process **every** order. Checkout must stay fast even if a downstream service is slow or down. During the test, the **email service is down for 15 minutes**.',
    consumers: ['Inventory', 'Email', 'Analytics'], events: 1200, outageEvents: 150,
  },
  transcode: {
    id: 'transcode', title: 'Video transcoding workers',
    brief: 'Users upload videos; a fleet of **20 workers** transcodes them, taking **up to 5 minutes (300 s)** each. Uploads arrive in bursts of thousands. About **1% of files are corrupt** and crash the worker every time. Order doesn’t matter.',
    consumers: ['Transcoding workers'], jobs: 2000, processing: 300, poison: 20,
  },
  ledger: {
    id: 'ledger', title: 'Bank ledger postings',
    brief: 'Deposits and withdrawals for **50,000 accounts** arrive at **200 postings/s**. For each account they must be applied **in order** and **exactly once** (producers retry on timeouts). Each posting takes 50 ms; 40 ledger workers are available.',
    consumers: ['Ledger service'], rate: 200, processing: 0.05, workers: 40,
  },
};

/** Diagram spec for the current design (renderDiagram format). */
export function designDiagram(sc, cfg) {
  const cons = sc.consumers;
  const H = Math.max(150, cons.length * 70 + 20);
  const nodes = [{ id: 'p', x: 10, y: H / 2 - 25, w: 130, h: 50, label: sc.id === 'fanout' ? 'Checkout' : sc.id === 'transcode' ? 'Upload API' : 'Payments API', sub: 'producer' }];
  const edges = [];
  const cy = (i) => (H / (cons.length + 1)) * (i + 1) - 25;
  const qLabel = cfg.queueType === 'fifo' ? 'SQS FIFO' : 'SQS';
  if (cfg.topology === 'direct') cons.forEach((c, i) => { nodes.push({ id: `c${i}`, x: 470, y: cy(i), w: 150, h: 50, label: c, cls: 'good' }); edges.push({ from: 'p', to: `c${i}`, label: 'sync call' }); });
  if (cfg.topology === 'queue') {
    nodes.push({ id: 'q', x: 230, y: H / 2 - 25, w: 140, h: 50, label: qLabel, sub: cfg.dlq ? `DLQ after ${cfg.maxReceive}` : 'no DLQ', cls: 'accent' });
    edges.push({ from: 'p', to: 'q' });
    cons.forEach((c, i) => { nodes.push({ id: `c${i}`, x: 470, y: cy(i), w: 150, h: 50, label: c, cls: 'good' }); edges.push({ from: `c${i}`, to: 'q', label: 'poll', dashed: true }); });
  }
  if (cfg.topology === 'topic') {
    nodes.push({ id: 't', x: 230, y: H / 2 - 25, w: 120, h: 50, label: 'SNS topic', cls: 'warn' });
    edges.push({ from: 'p', to: 't' });
    cons.forEach((c, i) => { nodes.push({ id: `c${i}`, x: 470, y: cy(i), w: 150, h: 50, label: c, cls: 'good' }); edges.push({ from: 't', to: `c${i}`, label: 'push' }); });
  }
  if (cfg.topology === 'fanout') {
    nodes.push({ id: 't', x: 170, y: H / 2 - 25, w: 110, h: 50, label: 'SNS topic', cls: 'warn' });
    edges.push({ from: 'p', to: 't' });
    cons.forEach((c, i) => {
      nodes.push({ id: `q${i}`, x: 330, y: cy(i), w: 120, h: 50, label: qLabel, sub: cfg.dlq ? '+ DLQ' : '', cls: 'accent' }, { id: `c${i}`, x: 500, y: cy(i), w: 130, h: 50, label: c, cls: 'good' });
      edges.push({ from: 't', to: `q${i}` }, { from: `c${i}`, to: `q${i}`, dashed: true });
    });
  }
  return { size: [640, H], nodes, edges };
}
