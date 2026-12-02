// API Gateway throttling & caching lab: configure usage plans, stage throttling and the REST API
// cache, then replay the traffic and see which requests get HTTP 429 and how much reaches the backend.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as A from './apigw-model.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}) => { const el = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
const SLOTS = ['var(--viz-1)', 'var(--viz-2)', 'var(--viz-3)'];
const f0 = (n) => Math.round(n).toLocaleString('en-US');

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Amazon API Gateway — throttling & caching', 'API', 'Account limit: 10,000 requests/s, burst 5,000 (per Region)');
  const log = simLog();
  let key = A.APIGW_SCENARIOS[props.scenario] ? props.scenario : 'tiers';
  let cfg = A.defaultApigwCfg(key);
  const flags = {};
  const ch = challenges(Object.entries(A.APIGW_SCENARIOS).map(([id, s]) => ({ id, text: `Pass every check in "${s.title}".`, done: (f) => f[id] })), ctx, 'apigw-lab');
  const view = h('div'), out = h('div');
  put(body, view, h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn primary', onclick: () => run() }, 'Replay traffic')), out, log.el, ch.el);

  // Inputs only mutate cfg; nothing re-renders until Replay (so a click never lands on a re-built control).
  const num = (get, set, attrs = {}) => h('input', { type: 'number', min: 0, value: get() ?? '', style: { width: '96px' }, oninput: (e) => set(e.target.value === '' ? null : Math.max(0, Math.floor(+e.target.value))), ...attrs });

  function render() {
    clear(view);
    const s = A.APIGW_SCENARIOS[key];
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; cfg = A.defaultApigwCfg(key); clear(out); render(); } }, Object.entries(A.APIGW_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      s.kind === 'cache' ? cacheForm(s) : throttleForm(s));
  }

  function throttleForm(s) {
    return h('div', {},
      h('div', { class: 'card', style: { overflowX: 'auto' } }, h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, ['Client', 'API', 'Usage plan', 'Traffic'].map((c) => h('th', {}, c)))),
        h('tbody', {}, s.clients.map((c) => h('tr', {}, h('td', { class: 'mono' }, c.id), h('td', { class: 'mono small' }, c.api), h('td', {}, c.plan ? h('span', { class: 'badge' }, c.plan) : h('span', { class: 'muted small' }, 'none (no API key)')), h('td', { class: 'small' }, c.desc)))))),
      s.plans.length ? h('div', { class: 'card small', style: { overflowX: 'auto' } }, h('strong', {}, 'Usage plans (per API key)'),
        h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Plan', 'Rate (requests/s)', 'Burst', 'Quota (requests/day)'].map((c) => h('th', {}, c)))),
          h('tbody', {}, s.plans.map((p) => h('tr', {}, h('td', {}, h('strong', {}, p)),
            h('td', {}, num(() => cfg.plans[p].rate, (v) => { cfg.plans[p].rate = v; }, { placeholder: 'no limit' })),
            h('td', {}, num(() => cfg.plans[p].burst, (v) => { cfg.plans[p].burst = v; }, { placeholder: 'no limit' })),
            h('td', {}, num(() => cfg.plans[p].quota, (v) => { cfg.plans[p].quota = v; }, { placeholder: 'none' })))))),
        h('p', { class: 'muted' }, 'Rate refills the client’s token bucket every second; burst is the bucket’s size. A quota caps total requests per day, week or month.')) : null,
      h('div', { class: 'card small', style: { overflowX: 'auto' } }, h('strong', {}, 'Stage throttling (shared by every client of the stage)'),
        h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['API / stage', 'Rate (requests/s)', 'Burst'].map((c) => h('th', {}, c)))),
          h('tbody', {}, s.apis.map((a) => h('tr', {}, h('td', { class: 'mono' }, `${a} / prod`),
            h('td', {}, num(() => cfg.stages[a].rate, (v) => { cfg.stages[a].rate = v; })),
            h('td', {}, num(() => cfg.stages[a].burst, (v) => { cfg.stages[a].burst = v; })))))),
        h('p', { class: 'muted' }, 'Defaults to the account limits. Order applied: usage plan → stage/method → account (Region).')));
  }

  function cacheForm(s) {
    const c = cfg;
    const box = (label, get, set, extra) => h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: get(), onchange: (e) => set(e.target.checked) }), label, extra || null);
    return h('div', { class: 'card small', style: { display: 'grid', gap: '8px' } },
      h('div', { class: 'row' }, 'API type', h('select', { onchange: (e) => { c.apiType = e.target.value; } }, ['REST', 'HTTP'].map((t) => h('option', { value: t, selected: c.apiType === t }, `${t} API`)))),
      box(h('strong', {}, 'Provision API cache for the prod stage'), () => c.enabled, (v) => { c.enabled = v; }),
      h('div', { class: 'row' }, 'Cache capacity', h('select', { onchange: (e) => { c.size = +e.target.value; } }, A.CACHE_SIZES.map((g) => h('option', { value: g, selected: c.size === g }, `${g} GB`))),
        'TTL', num(() => c.ttl, (v) => { c.ttl = v ?? 0; }, { max: A.TTL_MAX }), h('span', { class: 'muted' }, `s (0–${f0(A.TTL_MAX)}, default ${A.TTL_DEFAULT})`)),
      h('div', {}, h('strong', {}, 'Cache key parameters for GET /products/{id}'),
        h('div', { class: 'row' },
          box(h('span', { class: 'mono' }, 'method.request.path.id'), () => c.keys.id, (v) => { c.keys.id = v; }),
          box(h('span', { class: 'mono' }, 'method.request.querystring.currency'), () => c.keys.currency, (v) => { c.keys.currency = v; }),
          box(h('span', { class: 'mono' }, 'method.request.querystring.utm_source'), () => c.keys.utm, (v) => { c.keys.utm = v; }))),
      box('Require authorization to invalidate the cache (Cache-Control: max-age=0)', () => c.requireAuth, (v) => { c.requireAuth = v; }),
      box(h('span', {}, 'Also enable caching on ', h('span', { class: 'mono' }, 'POST /cart')), () => c.cachePost, (v) => { c.cachePost = v; }),
      h('p', { class: 'muted' }, 'Only GET methods are cached by default. Parameters are part of the cache key only if you add them.'));
  }

  function chart({ title, series, limit, n }) {
    const W = 680, H = 220, L = 54, R = 112, T = 10, B = 26;
    const top = Math.max(limit?.value || 0, ...series.flatMap((s) => s.values)) * 1.1 || 1;
    const raw = top / 4, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * mag).find((v) => v >= raw);
    const yMax = step * 4;
    const x = (i) => L + (i / (n - 1)) * (W - L - R);
    const y = (v) => T + (1 - v / yMax) * (H - T - B);
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': title });
    for (let k = 0; k <= 4; k++) {
      const v = (yMax * k) / 4, yy = y(v);
      svg.append(sv('line', { x1: L, x2: W - R, y1: yy, y2: yy, class: 'grid' }));
      const t = sv('text', { x: L - 6, y: yy + 4, 'text-anchor': 'end', class: 'axis' }); t.textContent = f0(v); svg.append(t);
    }
    for (let m = 0; m < n; m += n > 100 ? 30 : 10) { const t = sv('text', { x: x(m), y: H - 8, 'text-anchor': 'middle', class: 'axis' }); t.textContent = `${m}s`; svg.append(t); }
    if (limit) {
      svg.append(sv('line', { x1: L, x2: W - R, y1: y(limit.value), y2: y(limit.value), stroke: 'var(--viz-critical)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }));
      const t = sv('text', { x: W - R + 6, y: y(limit.value) + 4, class: 'lbl' }); t.textContent = limit.label; svg.append(t);
    }
    const ends = [];
    for (const s of series) {
      svg.append(sv('polyline', { points: s.values.map((v, i) => `${x(i)},${y(v)}`).join(' '), fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
      ends.push({ s, yy: y(s.values[n - 1]) + 4 });
    }
    // Keep end labels from colliding with each other and with the limit label.
    // Place from the bottom up, nudging upwards so labels near the baseline never overlap.
    ends.sort((a, b) => b.yy - a.yy);
    const taken = limit ? [y(limit.value) + 4] : [];
    for (const e of ends) { let yy = Math.min(H - B, e.yy); while (taken.some((t) => Math.abs(t - yy) < 13)) yy -= 13; taken.push(yy); const t = sv('text', { x: W - R + 6, y: yy, class: 'lbl' }); t.textContent = e.s.name; svg.append(t); }
    const hair = sv('line', { y1: T, y2: H - B, stroke: 'var(--muted)', 'stroke-width': 1, visibility: 'hidden' });
    const hit = sv('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'transparent' });
    svg.append(hair, hit);
    const tip = h('div', { class: 'viz-tip', role: 'status' });
    const wrap = h('div', { class: 'viz' }, h('h3', {}, title),
      h('div', { class: 'viz-legend' }, series.map((s) => h('span', {}, h('span', { class: 'sw', style: { borderColor: s.color } }), s.name)), limit ? h('span', {}, h('span', { class: 'sw', style: { borderColor: 'var(--viz-critical)', borderTopStyle: 'dashed' } }), limit.label) : null),
      svg, tip);
    const move = (ev) => {
      const r = svg.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1))));
      hair.setAttribute('x1', x(i)); hair.setAttribute('x2', x(i)); hair.setAttribute('visibility', 'visible');
      tip.replaceChildren(h('div', {}, h('strong', {}, `Second ${i}`)), ...series.map((s) => h('div', {}, h('strong', {}, f0(s.values[i])), ` ${s.name}`, s.sent ? h('span', { class: 'muted' }, ` of ${f0(s.sent[i])} sent`) : null)));
      tip.style.display = 'block';
      tip.style.left = `${Math.min(r.width - 200, Math.max(0, (x(i) / W) * r.width + 12))}px`; tip.style.top = '40px';
    };
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerleave', () => { tip.style.display = 'none'; hair.setAttribute('visibility', 'hidden'); });
    return wrap;
  }

  function checksTable(r) {
    const passed = r.checks.filter((c) => c.pass).length;
    return [
      h('p', {}, h('span', { class: `badge ${passed === r.checks.length ? 'good' : 'warn'}` }, `${passed}/${r.checks.length} checks passed`)),
      h('table', { class: 'data' }, h('tbody', {}, r.checks.map((c) => h('tr', {}, h('td', {}, c.name), h('td', {}, h('span', { class: `badge ${c.pass ? 'good' : 'bad'}` }, c.pass ? 'pass' : 'fail')), h('td', { class: 'small', html: inline(c.detail) }))))),
    ];
  }

  function run() {
    const s = A.APIGW_SCENARIOS[key];
    const r = A.runApigw(key, cfg);
    clear(out);
    if (r.error) { put(out, h('div', { class: 'callout warning' }, h('div', { class: 'callout-title' }, 'API Gateway rejected this configuration'), r.error)); log.err(r.error); return; }
    if (s.kind === 'cache') {
      const c = r.cache;
      const tile = (label, value, bad) => h('div', { class: 'card', style: { flex: '1', minWidth: '140px', margin: 0 } }, h('div', { class: 'small muted' }, label), h('div', { style: { fontSize: '1.4rem', fontWeight: 700, color: bad ? 'var(--viz-critical)' : 'inherit' } }, value));
      put(out, h('div', { class: 'row', style: { alignItems: 'stretch', margin: '8px 0' } },
        tile('Cache keys', c.on ? f0(c.keys) : '—'),
        tile('Working set', c.on ? (c.workingGB < 1 ? `${f0(c.workingGB * 1000)} MB` : `${c.workingGB.toFixed(1)} GB`) : '—'),
        tile('Hit ratio', c.on ? `${c.hitRatio >= 0.99 ? (c.hitRatio * 100).toFixed(1) : Math.round(c.hitRatio * 100)}%` : 'off'),
        tile('Backend load', `${f0(c.misses)}/s`, c.misses > s.backend)),
        h('div', { class: 'heat', style: { margin: '0 0 12px' }, role: 'img', 'aria-label': `Backend load ${f0(c.misses)} of ${s.backend} requests per second` }, h('div', { class: `heat-fill ${c.misses > s.backend ? 'over' : ''}`, style: { width: `${Math.min(100, (c.misses / s.backend) * 100)}%` } })),
        h('p', { class: 'small muted' }, `Backend capacity: ${s.backend} requests/s. Estimate assumes requests are spread evenly across products and currencies.`));
    } else {
      const sim = r.sim;
      const series = s.clients.map((cl, i) => ({ name: cl.id, color: SLOTS[i], values: sim.series.map((p) => p[cl.id]), sent: sim.series.map((p) => cl.demand(p.t)) }));
      put(out, chart({ title: 'Requests that got through (per second)', series, n: s.seconds, limit: key === 'tiers' ? { value: s.backend, label: `backend ${s.backend}/s` } : { value: A.ACCOUNT.rate, label: 'account 10,000/s' } }),
        h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Client', 'Sent', 'Succeeded', 'HTTP 429', 'Throttled by'].map((x) => h('th', {}, x)))),
          h('tbody', {}, s.clients.map((cl) => { const p = sim.per[cl.id]; const by = Object.entries(p.byLayer).filter(([, v]) => v > 0.5).map(([k, v]) => `${k} ${f0(v)}`).join(' · ');
            return h('tr', {}, h('td', { class: 'mono' }, cl.id), h('td', {}, f0(p.sent)), h('td', {}, f0(p.ok)), h('td', {}, p.throttled > 0.5 ? h('span', { class: 'badge bad' }, f0(p.throttled)) : '0'), h('td', { class: 'small' }, by || '—')); }))));
    }
    put(out, ...checksTable(r));
    const ok = r.checks.every((c) => c.pass);
    log[ok ? 'ok' : 'info'](`${s.title}: ${r.checks.filter((c) => c.pass).length}/${r.checks.length}`);
    if (ok) { flags[key] = true; ch.check(flags); }
  }

  render();
  put(host, frame);
}
