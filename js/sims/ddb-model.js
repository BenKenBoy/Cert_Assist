// Pure DynamoDB capacity and partition-key model. Unit tested.
//
// Capacity units: 1 WCU = one write/s of up to 1 KB (transactional ×2). 1 RCU = one strongly
// consistent read/s of up to 4 KB, or two eventually consistent reads (transactional ×2).
// A single partition key value is limited to 3,000 RCU and 1,000 WCU per second, however much
// capacity the table has, so a low-cardinality or skewed key throttles ("hot partition").
// Prices are illustrative (roughly us-east-1 list prices) — the lesson is the comparison.

export const PART_RCU = 3000, PART_WCU = 1000;
export const PRICE = { wcuHour: 0.00065, rcuHour: 0.00013, perMillionWrites: 0.625, perMillionReads: 0.125, daxMonth: 600 };
const HOURS = 730, SECONDS = 730 * 3600;

export const rcuPerRead = (kb, consistency) => Math.ceil(kb / 4) * (consistency === 'strong' ? 1 : 0.5);
export const wcuPerWrite = (kb) => Math.ceil(kb);

/** cfg = { pk, sk, mode: 'provisioned'|'ondemand', rcu, wcu, autoScaling, consistency: 'eventual'|'strong', dax } */
export function evaluateDdb(sc, cfg) {
  const key = sc.keys[cfg.pk];
  const daxHit = cfg.dax && cfg.consistency === 'eventual' ? sc.daxHit : 0; // DAX can't serve strongly consistent reads
  const rPer = rcuPerRead(sc.reads.kb, cfg.consistency), wPer = wcuPerWrite(sc.writes.kb);
  const need = { rcuPeak: sc.reads.peak * rPer * (1 - daxHit), wcuPeak: sc.writes.peak * wPer, rcuAvg: sc.reads.avg * rPer * (1 - daxHit), wcuAvg: sc.writes.avg * wPer };
  const hot = { rcu: need.rcuPeak * key.hotShare, wcu: need.wcuPeak * key.hotShare };
  const hotThrottle = hot.rcu > PART_RCU || hot.wcu > PART_WCU;

  let cap = null, capThrottle = false, cost;
  if (cfg.mode === 'provisioned') {
    cap = cfg.autoScaling
      ? { rcu: Math.ceil(Math.max(need.rcuAvg / 0.7, 5)), wcu: Math.ceil(Math.max(need.wcuAvg / 0.7, 5)) } // tracks the average at 70% target; minutes to react
      : { rcu: cfg.rcu, wcu: cfg.wcu };
    capThrottle = cap.rcu < need.rcuPeak || cap.wcu < need.wcuPeak;
    cost = cap.rcu * PRICE.rcuHour * HOURS + cap.wcu * PRICE.wcuHour * HOURS;
  } else {
    cost = (need.rcuAvg * SECONDS / 1e6) * PRICE.perMillionReads + (need.wcuAvg * SECONDS / 1e6) * PRICE.perMillionWrites;
  }
  if (cfg.dax) cost += PRICE.daxMonth;
  const accessOk = cfg.pk === sc.access.pk && (!sc.access.sk || cfg.sk === sc.access.sk);
  return { need, hot, hotThrottle, cap, capThrottle, cost, accessOk, rPer, wPer, daxHit };
}

export function gradeDdb(sc, cfg, r) {
  const f = (n) => Math.round(n).toLocaleString('en-US');
  return [
    { name: `Supports the access pattern: ${sc.access.text}`, pass: r.accessOk, detail: r.accessOk ? 'The primary key serves this query directly.' : `Needs partition key ${sc.keys[sc.access.pk].label}${sc.access.sk ? ` and sort key ${sc.sortKeys[sc.access.sk]}` : ''}; anything else means a Scan or a secondary index.` },
    { name: 'No hot partition', pass: !r.hotThrottle, detail: `Busiest key value at peak: ${f(r.hot.wcu)} WCU / ${f(r.hot.rcu)} RCU (limit ${PART_WCU.toLocaleString()} WCU / ${PART_RCU.toLocaleString()} RCU per key value).` },
    { name: 'Table capacity covers the peak', pass: cfg.mode === 'ondemand' || !r.capThrottle, detail: cfg.mode === 'ondemand' ? 'On-demand scales with traffic instantly (up to double the previous peak).' : `Provisioned ${f(r.cap.wcu)} WCU / ${f(r.cap.rcu)} RCU vs peak need ${f(r.need.wcuPeak)} WCU / ${f(r.need.rcuPeak)} RCU${cfg.autoScaling ? ' (auto scaling tracks the average and takes minutes to react)' : ''}.` },
    { name: `Monthly cost ≤ $${sc.budget.toLocaleString()}`, pass: r.cost <= sc.budget, detail: `About $${f(r.cost)}/month.` },
    ...(sc.needStrong ? [{ name: 'Reads are strongly consistent', pass: cfg.consistency === 'strong', detail: 'Required by this scenario.' }] : []),
  ];
}

export const DDB_SCENARIOS = {
  iot: {
    title: 'IoT telemetry ingest',
    brief: '**20,000 sensors** each report every few seconds: a **steady 3,000 writes/s** of 0.8 KB items, around the clock. A dashboard reads a device’s history (~100 reads/s, 2 KB, eventually consistent). The main query is **“readings for one device over a time range.”** Budget: **$2,000/month**.',
    keys: {
      deviceId: { label: 'deviceId', note: '20,000 distinct values, evenly used', hotShare: 1 / 20000, top: [0.00005, 0.00005, 0.00005] },
      date: { label: 'date (YYYY-MM-DD)', note: 'one value per day — all of today’s writes share it', hotShare: 1, top: [1] },
      sensorType: { label: 'sensorType', note: '3 values: temperature, humidity, pressure', hotShare: 0.5, top: [0.5, 0.3, 0.2] },
    },
    sortKeys: { none: '(none)', timestamp: 'timestamp', deviceId: 'deviceId' },
    access: { pk: 'deviceId', sk: 'timestamp', text: 'one device’s readings between two times' },
    reads: { avg: 90, peak: 100, kb: 2 }, writes: { avg: 2900, peak: 3000, kb: 0.8 }, daxHit: 0.5, budget: 2000,
  },
  catalog: {
    title: 'Read-heavy product catalog',
    brief: 'An online store reads product records **12,000 times/s** at peak (6 KB items; about 9,000/s on average). Prices update rarely (~20 writes/s). Showing a price that is a second stale is fine. Pages load products **by productId**. Budget: **$1,500/month**.',
    keys: {
      productId: { label: 'productId', note: '500,000 products; the best seller gets 0.2% of reads', hotShare: 0.002, top: [0.002, 0.0015, 0.001] },
      category: { label: 'category', note: '20 categories; “Electronics” gets 35% of reads', hotShare: 0.35, top: [0.35, 0.2, 0.1] },
      brand: { label: 'brand', note: '400 brands; the top brand gets 12% of reads', hotShare: 0.12, top: [0.12, 0.08, 0.05] },
    },
    sortKeys: { none: '(none)', price: 'price', productId: 'productId' },
    access: { pk: 'productId', sk: null, text: 'GetItem for one productId' },
    reads: { avg: 9000, peak: 12000, kb: 6 }, writes: { avg: 15, peak: 20, kb: 6 }, daxHit: 0.9, budget: 1500, dax: true,
  },
  flash: {
    title: 'Flash-sale order table',
    brief: 'A new shopping app averages **50 orders/s**, but several times a day an influencer post drives **4,000 orders/s for about 10 minutes** — at unpredictable times. Orders are 1.5 KB; order-status reads average 200/s (peak 600/s, eventually consistent). The main query is **“get an order by orderId.”** Budget: **$800/month**.',
    keys: {
      orderId: { label: 'orderId (UUID)', note: 'unique per order', hotShare: 1 / 1e6, top: [0.000001] },
      status: { label: 'status', note: 'PENDING, PAID, SHIPPED… 80% of writes are PENDING', hotShare: 0.8, top: [0.8, 0.15, 0.05] },
      saleId: { label: 'saleId', note: 'every order during a sale shares one value', hotShare: 1, top: [1] },
    },
    sortKeys: { none: '(none)', createdAt: 'createdAt', status: 'status' },
    access: { pk: 'orderId', sk: null, text: 'GetItem for one orderId' },
    reads: { avg: 200, peak: 600, kb: 1.5 }, writes: { avg: 133, peak: 4000, kb: 1.5 }, daxHit: 0.5, budget: 800,
  },
};

export function defaultDdbCfg(sc) {
  const keys = Object.keys(sc.keys);
  return { pk: keys[1], sk: 'none', mode: 'provisioned', rcu: 1000, wcu: 1000, autoScaling: false, consistency: 'strong', dax: false };
}
