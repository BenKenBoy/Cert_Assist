// Pure CloudFront model: ordered cache behaviors, cache keys, TTLs, viewer protocol policy,
// allowed methods, S3 origin access, and invalidations. A request timeline is simulated at one
// edge location. Unit tested.
//
// dist = { s3Access: 'public-bucket'|'oac', behaviors: [{ path, origin, cache: 'optimized'|'short'|'disabled',
//          qs: 'none'|'all'|'list', qsList: 'q,page', cookies: 'none'|'all', protocol: 'allow-all'|'redirect'|'https-only',
//          methods: 'read'|'read-options'|'all' }], invalidations: ['/static/*'] }

export const CACHE_POLICIES = {
  optimized: { label: 'CachingOptimized (TTL 1 day)', ttl: 86400 },
  short: { label: 'Short TTL (60 s)', ttl: 60 },
  disabled: { label: 'CachingDisabled', ttl: 0 },
};
export const METHODS = { read: ['GET', 'HEAD'], 'read-options': ['GET', 'HEAD', 'OPTIONS'], all: ['GET', 'HEAD', 'OPTIONS', 'PUT', 'POST', 'PATCH', 'DELETE'] };

export function globToRegExp(p) {
  return new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
}

/** Behaviors are evaluated in order; the last one is the default (*). */
export function matchBehavior(dist, path) {
  const i = dist.behaviors.findIndex((b) => globToRegExp(b.path).test(path));
  return i < 0 ? { behavior: null, index: -1 } : { behavior: dist.behaviors[i], index: i };
}

export function cacheKey(b, req) {
  const params = new URLSearchParams(req.query || '');
  let qs = '';
  if (b.qs === 'all') qs = [...params.entries()].sort().map(([k, v]) => `${k}=${v}`).join('&');
  else if (b.qs === 'list') {
    const allow = (b.qsList || '').split(',').map((s) => s.trim()).filter(Boolean);
    qs = [...params.entries()].filter(([k]) => allow.includes(k)).sort().map(([k, v]) => `${k}=${v}`).join('&');
  }
  const ck = b.cookies === 'all' ? (req.cookie || '') : '';
  return `${req.path}?${qs}#${ck}`;
}

/**
 * Simulate a timeline. events: [{ t, kind: 'req', method, path, query, cookie, proto, direct }]
 *                                | { t, kind: 'deploy', path }   (origin content changes)
 * Returns per-event results and stats.
 */
export function simulate(dist, events) {
  const cache = new Map();          // key -> { version, expires, path }
  const version = {};               // path -> origin content version
  const out = [];
  let hits = 0, cacheable = 0, originReqs = 0;
  for (const ev of events) {
    if (ev.kind === 'deploy') {
      version[ev.path] = (version[ev.path] || 1) + 1;
      const inv = (dist.invalidations || []).filter((p) => globToRegExp(p).test(ev.path));
      if (inv.length) for (const [k, v] of cache) if (inv.some((p) => globToRegExp(p).test(v.path))) cache.delete(k);
      out.push({ ev, result: 'deploy', detail: `New version v${version[ev.path]} of ${ev.path} uploaded to the origin${inv.length ? ` — invalidation ${inv.join(', ')} clears cached copies` : ' (no invalidation)'}.` });
      continue;
    }
    if (ev.direct) {
      const ok = dist.s3Access === 'public-bucket';
      out.push({ ev, result: ok ? 'direct-ok' : 'denied', detail: ok ? 'The bucket is public, so anyone can bypass CloudFront and read S3 directly.' : 'AccessDenied — with Origin Access Control the bucket policy only allows the CloudFront distribution.' });
      continue;
    }
    const { behavior: b, index } = matchBehavior(dist, ev.path);
    if (!b) { out.push({ ev, result: 'error', detail: 'No behavior matches (a default * behavior is required).' }); continue; }
    const where = `behavior #${index + 1} (${b.path} → ${b.origin})`;
    if (ev.proto === 'http' && b.protocol === 'redirect') { out.push({ ev, result: 'redirect', behavior: index, detail: `301 redirect to HTTPS by ${where}.` }); continue; }
    if (ev.proto === 'http' && b.protocol === 'https-only') { out.push({ ev, result: 'forbidden', behavior: index, detail: `403 — ${where} is HTTPS only.` }); continue; }
    if (!METHODS[b.methods].includes(ev.method)) { out.push({ ev, result: 'method', behavior: index, detail: `${ev.method} not allowed by ${where} (allowed: ${METHODS[b.methods].join(', ')}).` }); continue; }
    const v = version[ev.path] || 1;
    const ttl = CACHE_POLICIES[b.cache].ttl;
    const isRead = ev.method === 'GET' || ev.method === 'HEAD';
    if (!isRead || ttl === 0) {
      originReqs++;
      out.push({ ev, result: 'pass', behavior: index, version: v, key: cacheKey(b, ev), detail: `Forwarded to ${b.origin} (${!isRead ? `${ev.method} requests are never cached` : 'caching disabled'}).` });
      continue;
    }
    cacheable++;
    const key = cacheKey(b, ev);
    const hit = cache.get(key);
    if (hit && hit.expires > ev.t) {
      hits++;
      out.push({ ev, result: 'hit', behavior: index, version: hit.version, key, detail: `Hit from edge cache (key ${key}); served v${hit.version}${hit.version < v ? ' — STALE, origin has v' + v : ''}.` });
    } else {
      originReqs++;
      cache.set(key, { version: v, expires: ev.t + ttl, path: ev.path });
      out.push({ ev, result: 'miss', behavior: index, version: v, key, detail: `Miss → fetched v${v} from ${b.origin}, cached for ${ttl}s (key ${key}).` });
    }
  }
  return { results: out, hits, cacheable, hitRatio: cacheable ? hits / cacheable : 0, originReqs };
}

const R = (t, method, path, extra = {}) => ({ t, kind: 'req', method, path, proto: 'https', ...extra });

export const CF_SCENARIOS = {
  site: {
    title: 'Static site + API on one domain',
    brief: 'One distribution serves **/static/*** (CSS/JS) and the home page from a **private S3 bucket**, and **/api/*** from an ALB. Static files should be cached for a long time; API responses must **never** be cached and must support POST. All traffic must use HTTPS, and nobody may read the bucket directly.',
    events: [R(0, 'GET', '/static/app.js'), R(5, 'GET', '/static/app.js'), R(6, 'GET', '/static/app.js', { proto: 'http' }), R(10, 'GET', '/api/products', { query: 'page=2' }), R(11, 'GET', '/api/products', { query: 'page=2' }), R(12, 'POST', '/api/orders'), R(15, 'GET', '/index.html'), R(16, 'GET', '/static/app.js', { direct: true })],
    tests(dist, sim) {
      const r = sim.results;
      return [
        { name: 'Second request for /static/app.js is an edge cache hit', pass: r[1].result === 'hit', detail: r[1].detail },
        { name: 'Plain-HTTP request is redirected to HTTPS', pass: r[2].result === 'redirect', detail: r[2].detail },
        { name: '/api/* responses are never cached (both requests reach the ALB)', pass: r[3].result === 'pass' && r[4].result === 'pass', detail: r[4].detail },
        { name: 'POST /api/orders is allowed and forwarded to the ALB', pass: r[5].result === 'pass' && dist.behaviors[r[5].behavior]?.origin === 'alb', detail: r[5].detail },
        { name: '/index.html is served from S3', pass: ['hit', 'miss'].includes(r[6].result) && dist.behaviors[r[6].behavior]?.origin === 's3', detail: r[6].detail },
        { name: 'Direct S3 access is denied (Origin Access Control)', pass: r[7].result === 'denied', detail: r[7].detail },
      ];
    },
  },
  ratio: {
    title: 'Fix a poor cache hit ratio',
    brief: 'Product images under **/images/*** are linked from marketing emails with tracking parameters (`utm_source`, `utm_campaign`), so the same image is requested with many different query strings. Get the image cache hit ratio to **80%+**. The **/search** page must still return different results for different `q` values.',
    events: [
      ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map((s, i) => R(i, 'GET', '/images/shoe.jpg', { query: `utm_source=${s}&utm_campaign=fall` })),
      R(20, 'GET', '/search', { query: 'q=shoes' }), R(21, 'GET', '/search', { query: 'q=hats' }), R(22, 'GET', '/search', { query: 'q=shoes&utm_source=x' }),
    ],
    tests(dist, sim) {
      const img = sim.results.slice(0, 10), hits = img.filter((x) => x.result === 'hit').length;
      const [s1, s2, s3] = sim.results.slice(10);
      return [
        { name: 'Image hit ratio is at least 80%', pass: hits >= 8, detail: `${hits}/10 image requests were hits. Tracking parameters in the cache key create a new cache entry per URL.` },
        { name: '/search?q=hats is not served the cached q=shoes page', pass: s2.result === 'miss' || s2.result === 'pass', detail: s2.detail },
        { name: '/search?q=shoes&utm_source=x reuses the q=shoes entry (or is uncached)', pass: s3.result === 'hit' || s3.result === 'pass', detail: s3.detail },
        { name: 'Search is still cached (not CachingDisabled) for performance', pass: s1.result !== 'pass', detail: s1.detail },
      ];
    },
  },
  deploy: {
    title: 'Ship a new version without stale files',
    brief: 'You deploy a new **/static/app.js** while it is cached for a day. Users must get the new version straight away after the deploy, without turning caching off.',
    events: [R(0, 'GET', '/static/app.js'), R(30, 'GET', '/static/app.js'), { t: 60, kind: 'deploy', path: '/static/app.js' }, R(90, 'GET', '/static/app.js'), R(120, 'GET', '/static/app.js')],
    tests(dist, sim) {
      const r = sim.results;
      return [
        { name: 'Before the deploy, the file is served from cache', pass: r[1].result === 'hit', detail: r[1].detail },
        { name: 'After the deploy, users get v2', pass: r[3].version === 2, detail: r[3].detail },
        { name: 'v2 is cached again afterwards', pass: r[4].result === 'hit' && r[4].version === 2, detail: r[4].detail },
      ];
    },
  },
};

export function defaultDist() {
  return {
    s3Access: 'public-bucket',
    invalidations: [],
    behaviors: [{ path: '*', origin: 's3', cache: 'optimized', qs: 'all', qsList: '', cookies: 'none', protocol: 'allow-all', methods: 'read' }],
  };
}
