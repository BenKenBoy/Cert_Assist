// Pure Amazon API Gateway throttling & caching model. Unit tested.
//
// Throttling uses token buckets: `rate` tokens per second refill a bucket that holds at most `burst`
// tokens; each request takes one token or gets HTTP 429. Limits apply in order: the client's usage
// plan (per API key), then the stage/method limit (shared by every client of that stage), then the
// account limit per Region (10,000 requests per second with a 5,000-request bucket, shared by every
// API in the account). The simulation steps in 100 ms ticks so a rate above the burst still sustains.
//
// Caching (REST APIs only): responses are stored per cache key for the TTL (default 300 s, max
// 3,600 s, 0 = off). Path, query-string and header parameters are only part of the key if you add
// them. Backend load and hit ratio are a steady-state estimate; prices are not modelled.

export const ACCOUNT = { rate: 10000, burst: 5000 };
export const TTL_DEFAULT = 300, TTL_MAX = 3600;
export const CACHE_SIZES = [0.5, 1.6, 6.1, 13.5, 28.4, 58.2, 118, 237];   // GB (cacheClusterSize values)
const TICKS = 10;

const f0 = (n) => Math.round(n).toLocaleString('en-US');

/** A token bucket that starts full. `rate`/`burst` null = no limit at this layer. */
export function bucket(rate, burst) {
  const on = rate != null && burst != null;
  return { on, rate: rate ?? Infinity, burst: burst ?? Infinity, tokens: burst ?? Infinity };
}
function refill(b) { if (b.on) b.tokens = Math.min(b.burst, b.tokens + b.rate / TICKS); }

/** Grant up to `wants[i]` requests from a shared bucket, splitting proportionally when short. */
function share(b, wants) {
  const total = wants.reduce((n, w) => n + w, 0);
  if (!b.on || total <= b.tokens) { if (b.on) b.tokens -= total; return wants.slice(); }
  const ratio = b.tokens / total;
  b.tokens = 0;
  return wants.map((w) => w * ratio);
}

// ------------------------------------------------------------------ scenarios
export const APIGW_SCENARIOS = {
  tiers: {
    title: 'Usage plans for partner tiers',
    kind: 'throttle',
    brief: 'A weather API sells two tiers through **API keys and usage plans**. **Free**: 10 requests/s, bursts of 20, at most **10,000 requests per day**. **Premium**: 100 requests/s sustained with bursts up to **300**. Partner **free-a** sends a steady 5 requests/s. Partner **free-b** has a runaway script that sends **600 requests/s** for 30 seconds. **premium-c** sends 80 requests/s and spikes to **150/s** for 3 seconds. The backend handles at most **500 requests/s**. Paying customers and well-behaved partners must never see HTTP 429.',
    seconds: 60,
    backend: 500,
    clients: [
      { id: 'free-a', plan: 'free', api: 'weather', desc: 'steady 5/s', demand: () => 5 },
      { id: 'free-b', plan: 'free', api: 'weather', desc: '600/s from 10 s to 40 s (runaway script), otherwise 2/s', demand: (t) => (t >= 10 && t < 40 ? 600 : 2) },
      { id: 'premium-c', plan: 'premium', api: 'weather', desc: '80/s, spikes to 150/s from 20 s to 23 s', demand: (t) => (t >= 20 && t < 23 ? 150 : 80) },
    ],
    apis: ['weather'],
    plans: ['free', 'premium'],
  },
  shared: {
    title: 'Two APIs sharing the account limit',
    kind: 'throttle',
    brief: 'Two APIs run in the same account and Region. **checkout-api** serves a steady **1,500 requests/s** and must never throttle. A partner starts a backfill against **ingest-api** that fires **12,000 requests/s** for two minutes. The account limit is **10,000 requests/s (bucket of 5,000)**, shared by both APIs, and a quota increase takes days. The partner’s contract says the backfill may be throttled but must get **at least 5,000 requests/s**.',
    seconds: 150,
    clients: [
      { id: 'shoppers', plan: null, api: 'checkout-api', desc: 'steady 1,500/s', demand: () => 1500 },
      { id: 'partner-backfill', plan: null, api: 'ingest-api', desc: '12,000/s from 15 s to 135 s', demand: (t) => (t >= 15 && t < 135 ? 12000 : 0) },
    ],
    apis: ['checkout-api', 'ingest-api'],
    plans: [],
  },
  cache: {
    title: 'Caching a read-heavy endpoint',
    kind: 'cache',
    brief: 'During a flash sale, `GET /products/{id}?currency=…&utm_source=…` receives **2,000 requests/s** across **500 products** and **3 currencies**. Marketing links add `utm_source` (about **200 values**) that doesn’t change the response. Each response is about **20 KB**. Prices change every **10 minutes**, so a cached price may be at most 10 minutes old. The Lambda-and-database backend handles **400 requests/s**. A price-scraping bot sends **400 requests/s** with `Cache-Control: max-age=0`. `POST /cart` returns each shopper’s own cart and must never be cached. The stage was created by a script that turned **off** “Require authorization” for cache invalidation. Use the smallest cache that holds the working set.',
    rps: 2000, products: 500, currencies: 3, utms: 200, kb: 20, freshness: 600, backend: 400, botRps: 400,
  },
};

export function defaultApigwCfg(key) {
  const sc = APIGW_SCENARIOS[key];
  if (sc.kind === 'cache') return { apiType: 'REST', enabled: false, size: 0.5, ttl: TTL_DEFAULT, keys: { id: false, currency: false, utm: false }, requireAuth: false, cachePost: false };
  return {
    plans: Object.fromEntries(sc.plans.map((p) => [p, { rate: null, burst: null, quota: null }])),
    stages: Object.fromEntries(sc.apis.map((a) => [a, { rate: ACCOUNT.rate, burst: ACCOUNT.burst }])),
  };
}

// ------------------------------------------------------------------ throttling
/** Simulate second by second; returns per-client and per-second results. */
export function simulateThrottle(sc, cfg) {
  const planB = {}, stageB = {};
  for (const c of sc.clients) if (c.plan) planB[c.id] = bucket(cfg.plans[c.plan]?.rate, cfg.plans[c.plan]?.burst);
  for (const a of sc.apis) stageB[a] = bucket(cfg.stages[a]?.rate, cfg.stages[a]?.burst);
  const acct = bucket(ACCOUNT.rate, ACCOUNT.burst);
  const per = Object.fromEntries(sc.clients.map((c) => [c.id, { sent: 0, ok: 0, throttled: 0, worstSecond: 0, byLayer: { plan: 0, stage: 0, account: 0 } }]));
  const series = [];
  for (let t = 0; t < sc.seconds; t++) {
    const sec = Object.fromEntries(sc.clients.map((c) => [c.id, { sent: 0, ok: 0 }]));
    for (let k = 0; k < TICKS; k++) {
      Object.values(planB).forEach(refill); Object.values(stageB).forEach(refill); refill(acct);
      // 1. usage plan (per client)
      const afterPlan = sc.clients.map((c) => {
        const want = c.demand(t) / TICKS;
        sec[c.id].sent += want;
        if (!planB[c.id]) return want;
        const got = share(planB[c.id], [want])[0];
        per[c.id].byLayer.plan += want - got;
        return got;
      });
      // 2. stage (shared per API)
      const afterStage = afterPlan.slice();
      for (const a of sc.apis) {
        const idx = sc.clients.map((c, i) => (c.api === a ? i : -1)).filter((i) => i >= 0);
        const got = share(stageB[a], idx.map((i) => afterPlan[i]));
        idx.forEach((i, j) => { per[sc.clients[i].id].byLayer.stage += afterPlan[i] - got[j]; afterStage[i] = got[j]; });
      }
      // 3. account (shared by everything)
      const got = share(acct, afterStage);
      sc.clients.forEach((c, i) => { per[c.id].byLayer.account += afterStage[i] - got[i]; sec[c.id].ok += got[i]; });
    }
    for (const c of sc.clients) {
      const s = sec[c.id], p = per[c.id];
      p.sent += s.sent; p.ok += s.ok;
      const thr = s.sent - s.ok;
      if (s.sent > 0) p.worstSecond = Math.max(p.worstSecond, thr / s.sent);
    }
    series.push({ t, ...Object.fromEntries(sc.clients.map((c) => [c.id, sec[c.id].ok])), total: sc.clients.reduce((n, c) => n + sec[c.id].ok, 0) });
  }
  for (const p of Object.values(per)) p.throttled = p.sent - p.ok;
  return { per, series };
}

const EPS = 0.5; // tolerance for fractional requests in the proportional split

function validateThrottle(sc, cfg) {
  for (const [name, p] of Object.entries(cfg.plans || {})) {
    if ((p.rate == null) !== (p.burst == null)) return `Usage plan "${name}": set both a rate and a burst, or neither.`;
    if (p.rate != null && p.rate > ACCOUNT.rate) return `Usage plan "${name}": a rate above the account limit (${f0(ACCOUNT.rate)}/s) can never be reached.`;
  }
  for (const [api, s] of Object.entries(cfg.stages || {})) {
    if (s.rate == null || s.burst == null) return `Stage throttling for ${api}: enter both a rate and a burst.`;
    if (s.rate > ACCOUNT.rate || s.burst > ACCOUNT.burst) return `Stage throttling for ${api} can’t exceed the account limits (${f0(ACCOUNT.rate)}/s, burst ${f0(ACCOUNT.burst)}).`;
  }
  return null;
}

// ------------------------------------------------------------------ caching
export function cacheEstimate(sc, cfg) {
  if (cfg.apiType === 'HTTP') return { error: 'HTTP APIs don’t offer API caching. Use a REST API, or put CloudFront in front of the HTTP API.' };
  if (cfg.ttl < 0 || cfg.ttl > TTL_MAX) return { error: `TTL must be between 0 and ${f0(TTL_MAX)} seconds.` };
  const on = cfg.enabled && cfg.ttl > 0;
  const k = cfg.keys;
  const keys = (k.id ? sc.products : 1) * (k.currency ? sc.currencies : 1) * (k.utm ? sc.utms : 1);
  const workingGB = (keys * sc.kb) / 1e6;
  const fit = on ? Math.min(1, cfg.size / workingGB) : 0;
  const userRps = sc.rps;
  // Bot requests bypass the cache (and refresh entries) unless invalidation requires authorization.
  const botBypass = on && !cfg.requireAuth ? sc.botRps : 0;
  const botServed = on && cfg.requireAuth ? sc.botRps : 0;      // treated as normal cached reads
  let misses;
  if (!on) misses = userRps + sc.botRps;
  else {
    const reads = userRps + botServed;
    const perKey = reads / keys;
    const steady = keys / (cfg.ttl + 1 / perKey);                // one miss per key per TTL (+ wait for the next request)
    const cachedShare = Math.min(reads, steady) / reads;         // fraction of reads that miss when everything fits
    const missRatio = 1 - (1 - cachedShare) * fit;               // entries that don't fit are evicted and miss
    misses = reads * missRatio + botBypass;
  }
  const served = userRps + sc.botRps;
  const smallest = CACHE_SIZES.find((s) => s >= workingGB) ?? CACHE_SIZES[CACHE_SIZES.length - 1];
  return { on, keys, workingGB, fit, misses, hitRatio: on ? 1 - misses / served : 0, smallest, staleness: on ? cfg.ttl : 0 };
}

// ------------------------------------------------------------------ run
export function runApigw(key, cfg) {
  const sc = APIGW_SCENARIOS[key];
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass, detail });

  if (sc.kind === 'cache') {
    const r = cacheEstimate(sc, cfg);
    if (r.error) return { error: r.error, checks: [] };
    const correct = !r.on || (cfg.keys.id && cfg.keys.currency);
    add('Shoppers get the right product in the right currency', correct,
      correct ? (r.on ? 'Both `{id}` and `currency` are cache key parameters.' : 'No cache, so every response comes from the backend.')
        : `Missing from the cache key: ${[!cfg.keys.id && '`{id}`', !cfg.keys.currency && '`currency`'].filter(Boolean).join(' and ')} — shoppers would get another product’s or currency’s cached response.`);
    add('Carts are never cached', !(r.on && cfg.cachePost), r.on && cfg.cachePost ? 'Caching `POST /cart` would serve one shopper’s cart to another. By default only GET methods are cached.' : '`POST /cart` always reaches the backend.');
    add('Backend stays under 400 requests/s', r.misses <= sc.backend,
      `About **${f0(r.misses)} requests/s** reach the backend${r.on ? ` (hit ratio ${r.hitRatio >= 0.99 ? (r.hitRatio * 100).toFixed(1) : Math.round(r.hitRatio * 100)}%)` : ' — caching is off'}.${r.on && !cfg.requireAuth ? ` The bot’s ${f0(sc.botRps)} requests/s with \`Cache-Control: max-age=0\` bypass the cache because invalidation doesn’t require authorization.` : ''}${r.on && r.fit < 1 ? ` The working set (${r.workingGB.toFixed(1)} GB) doesn’t fit in the ${cfg.size} GB cache, so entries are evicted.` : ''}`);
    add('Prices are at most 10 minutes old', !r.on || cfg.ttl <= sc.freshness, r.on ? `Cached responses live up to ${f0(cfg.ttl)} s.` : 'Nothing is cached.');
    add('Only clients allowed to invalidate can flush the cache', !r.on || cfg.requireAuth, !r.on ? 'Nothing is cached.' : cfg.requireAuth ? 'Invalidation requires the `execute-api:InvalidateCache` permission; other requests’ `Cache-Control: max-age=0` is ignored or rejected.' : 'Anyone can send `Cache-Control: max-age=0` and force a backend call.');
    add('Smallest cache that holds the working set', !r.on || cfg.size === r.smallest, r.on ? `Working set ≈ ${r.workingGB < 1 ? `${f0(r.workingGB * 1000)} MB` : `${r.workingGB.toFixed(1)} GB`} (${f0(r.keys)} cache keys × ${sc.kb} KB); smallest size that fits: ${r.smallest} GB.` : 'No cache provisioned.');
    return { checks, cache: r };
  }

  const err = validateThrottle(sc, cfg);
  if (err) return { error: err, checks: [] };
  const sim = simulateThrottle(sc, cfg);
  const P = sim.per;
  const pct = (x) => `${Math.round(x * 100)}%`;
  if (key === 'tiers') {
    const peak = Math.max(...sim.series.map((s) => s.total));
    const fb = P['free-b'];
    const fbPeak = Math.max(...sim.series.map((s) => s['free-b']));
    add('premium-c is never throttled', P['premium-c'].throttled <= EPS, P['premium-c'].throttled <= EPS ? 'Every premium request succeeded, including the spike.' : `${f0(P['premium-c'].throttled)} premium requests got HTTP 429 (worst second: ${pct(P['premium-c'].worstSecond)}).`);
    add('free-a is never throttled', P['free-a'].throttled <= EPS, P['free-a'].throttled <= EPS ? 'free-a’s 5 requests/s all succeeded.' : `${f0(P['free-a'].throttled)} of free-a’s requests were throttled — the runaway partner is hurting a well-behaved one.`);
    add('free-b is held to the Free contract (10/s, bursts of 20)', fbPeak <= 30 + EPS && (fb.ok / sc.seconds) <= 10 + EPS, `free-b’s busiest second got ${f0(fbPeak)} requests through (a full bucket of 20 plus 10 refilled tokens allows at most 30); it averaged ${(fb.ok / sc.seconds).toFixed(1)}/s.`);
    add('Backend never exceeds 500 requests/s', peak <= sc.backend + EPS, `Peak load on the backend: ${f0(peak)} requests/s.`);
    const q = cfg.plans.free.quota;
    add('Free plan has a 10,000/day quota', q != null && q > 0 && q <= 10000, q ? `Quota ${f0(q)} requests per day.` : 'No quota: a free partner could make unlimited calls per day.');
    return { checks, sim };
  }
  // shared
  const sh = P.shoppers, bf = P['partner-backfill'];
  const activeSecs = 120;
  const bfRate = bf.ok / activeSecs;
  add('checkout-api is never throttled', sh.throttled <= EPS, sh.throttled <= EPS ? 'All 1,500 requests/s succeeded.' : `${f0(sh.throttled)} checkout requests got HTTP 429 (worst second ${pct(sh.worstSecond)}) — the backfill used up the account’s shared limit.`);
  add('The backfill gets at least 5,000 requests/s', bfRate >= 5000 - EPS, `The backfill averaged ${f0(bfRate)} requests/s.`);
  add('Throttling happens at ingest-api’s stage, not the account limit', bf.byLayer.account <= EPS * 100, bf.byLayer.account > EPS * 100 ? `${f0(bf.byLayer.account)} backfill requests were rejected by the account limit, which also hits other APIs.` : 'The account limit never kicked in.');
  return { checks, sim };
}
