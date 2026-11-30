// CloudFront cache-behavior lab: edit ordered behaviors, cache keys, TTLs, protocol and method
// settings, origin access and invalidations; replay a request timeline and check requirements.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as CF from './cloudfront-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Amazon CloudFront — distribution d111.cloudfront.net', 'CF', 'Simulated edge cache');
  const log = simLog();
  let key = CF.CF_SCENARIOS[props.scenario] ? props.scenario : 'site';
  let dist = CF.defaultDist();
  const flags = {};
  const ch = challenges(Object.entries(CF.CF_SCENARIOS).map(([id, s]) => ({ id, text: `Meet every requirement for "${s.title}".`, done: (f) => f[id] })), ctx, 'cloudfront-lab');

  const view = h('div');       // configuration — rebuilt only by selects/buttons, never by text input
  const resultsEl = h('div');
  const runRow = h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn primary', onclick: () => run() }, 'Replay requests & check'));
  put(body, view, runRow, resultsEl, log.el, ch.el);

  const sel = (val, opts, on) => h('select', { onchange: (e) => { on(e.target.value); clear(resultsEl); render(); } }, opts.map(([v, l]) => h('option', { value: v, selected: v === val }, l)));
  const txt = (val, on, w = '110px', ph = '') => h('input', { type: 'text', value: val, placeholder: ph, style: { width: w, fontFamily: 'var(--mono)', fontSize: '.8rem' }, oninput: (e) => on(e.target.value.trim()) });

  function render() {
    clear(view);
    const s = CF.CF_SCENARIOS[key];
    const last = dist.behaviors.length - 1;
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; dist = CF.defaultDist(); clear(resultsEl); render(); } },
          Object.entries(CF.CF_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      h('div', { class: 'card' }, h('strong', {}, 'Origins'),
        h('ul', { class: 'small', style: { margin: '6px 0' } }, h('li', {}, h('code', {}, 's3'), ' — S3 bucket assets-example (static files, index.html)'), h('li', {}, h('code', {}, 'alb'), ' — Application Load Balancer (dynamic API)')),
        h('div', { class: 'row small' }, 'S3 access:', sel(dist.s3Access, [['public-bucket', 'Public bucket (anyone can read)'], ['oac', 'Origin Access Control (bucket private)']], (v) => { dist.s3Access = v; }))),
      h('div', { class: 'card' }, h('strong', {}, 'Cache behaviors (evaluated top to bottom; the last is the default)'),
        h('table', { class: 'data' },
          h('thead', {}, h('tr', {}, ['#', 'Path pattern', 'Origin', 'Cache policy', 'Query strings in key', 'Cookies', 'Viewer protocol', 'Methods', ''].map((c) => h('th', {}, c)))),
          h('tbody', {}, dist.behaviors.map((b, i) => h('tr', {},
            h('td', {}, String(i + 1)),
            h('td', {}, i === last ? h('code', {}, '* (default)') : txt(b.path, (v) => { b.path = v || '/'; }, '100px', '/api/*')),
            h('td', {}, sel(b.origin, [['s3', 's3'], ['alb', 'alb']], (v) => { b.origin = v; })),
            h('td', {}, sel(b.cache, Object.entries(CF.CACHE_POLICIES).map(([k, p]) => [k, p.label]), (v) => { b.cache = v; })),
            h('td', {}, sel(b.qs, [['none', 'None'], ['all', 'All'], ['list', 'Include list…']], (v) => { b.qs = v; }), b.qs === 'list' ? txt(b.qsList, (v) => { b.qsList = v; }, '80px', 'q,page') : null),
            h('td', {}, sel(b.cookies, [['none', 'None'], ['all', 'All']], (v) => { b.cookies = v; })),
            h('td', {}, sel(b.protocol, [['allow-all', 'HTTP and HTTPS'], ['redirect', 'Redirect HTTP→HTTPS'], ['https-only', 'HTTPS only']], (v) => { b.protocol = v; })),
            h('td', {}, sel(b.methods, [['read', 'GET, HEAD'], ['read-options', 'GET, HEAD, OPTIONS'], ['all', 'All methods']], (v) => { b.methods = v; })),
            h('td', { style: { whiteSpace: 'nowrap' } }, i === last ? null : [
              h('button', { class: 'btn sm', disabled: i === 0, title: 'Move up', onclick: () => { [dist.behaviors[i - 1], dist.behaviors[i]] = [dist.behaviors[i], dist.behaviors[i - 1]]; render(); } }, '↑'),
              h('button', { class: 'btn sm', disabled: i === last - 1, title: 'Move down', onclick: () => { [dist.behaviors[i + 1], dist.behaviors[i]] = [dist.behaviors[i], dist.behaviors[i + 1]]; render(); } }, '↓'),
              h('button', { class: 'btn sm danger', title: 'Delete', onclick: () => { dist.behaviors.splice(i, 1); render(); } }, '✕')]))))),
        h('button', { class: 'btn sm', onclick: () => { dist.behaviors.splice(last, 0, { path: '/new/*', origin: 's3', cache: 'optimized', qs: 'none', qsList: '', cookies: 'none', protocol: 'redirect', methods: 'read' }); render(); } }, '+ Add behavior (above default)')),
      h('div', { class: 'card' }, h('strong', {}, 'Invalidations run after each deploy'),
        h('div', { class: 'row small', style: { marginTop: '6px' } }, 'Paths:', txt(dist.invalidations.join(', '), (v) => { dist.invalidations = v.split(',').map((x) => x.trim()).filter(Boolean); }, '220px', '/static/*  (comma-separated)')),
        h('p', { class: 'small muted' }, 'Alternatively, version file names (app.v2.js) so a deploy never needs an invalidation.')),
    );
  }

  function run() {
    const s = CF.CF_SCENARIOS[key];
    const sim = CF.simulate(dist, s.events);
    const tests = s.tests(dist, sim);
    const ok = tests.every((t) => t.pass);
    clear(resultsEl);
    const badge = { hit: ['good', 'Hit'], miss: ['warn', 'Miss'], pass: ['accent', 'To origin'], redirect: ['accent', '301'], forbidden: ['bad', '403'], method: ['bad', '403 method'], denied: ['good', 'Denied'], 'direct-ok': ['bad', 'Readable!'], deploy: ['', 'Deploy'], error: ['bad', 'Error'] };
    put(resultsEl,
      h('h3', {}, 'Request timeline'),
      h('p', { class: 'small' }, `Cache hit ratio for cacheable requests: ${Math.round(sim.hitRatio * 100)}% · origin requests: ${sim.originReqs}`),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['t', 'Request', 'Result', 'Detail'].map((c) => h('th', {}, c)))),
        h('tbody', {}, sim.results.map((r) => h('tr', {},
          h('td', { class: 'mono', style: { whiteSpace: 'nowrap' } }, `${r.ev.t}s`),
          h('td', { class: 'mono' }, r.ev.kind === 'deploy' ? `deploy ${r.ev.path}` : r.ev.direct ? `GET s3://assets-example${r.ev.path} (direct)` : `${r.ev.method} ${r.ev.proto}://…${r.ev.path}${r.ev.query ? '?' + r.ev.query : ''}`),
          h('td', {}, h('span', { class: `badge ${badge[r.result][0]}` }, badge[r.result][1])),
          h('td', { class: 'small' }, r.detail))))),
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${tests.filter((t) => t.pass).length}/${tests.length} requirements met`)),
      h('table', { class: 'data' }, h('tbody', {}, tests.map((t) => h('tr', {}, h('td', {}, t.name), h('td', {}, h('span', { class: `badge ${t.pass ? 'good' : 'bad'}` }, t.pass ? 'met' : 'not met')), h('td', { class: 'small' }, t.detail))))),
    );
    log[ok ? 'ok' : 'info'](`${s.title}: ${tests.filter((t) => t.pass).length}/${tests.length}`);
    if (ok) { flags[key] = true; ch.check(flags); }
  }

  render();
  put(host, frame);
}
