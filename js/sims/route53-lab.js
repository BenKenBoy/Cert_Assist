// Route 53 routing-policy lab: configure records for app.example.com, flip endpoint health,
// watch how clients around the world resolve, then check the scenario's requirements.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as R from './route53-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Amazon Route 53 — app.example.com', 'R53', 'Simulated DNS · nothing leaves your browser');
  const log = simLog();
  let key = R.R53_SCENARIOS[props.scenario] ? props.scenario : 'canary';
  let sc = R.R53_SCENARIOS[key];
  let cfg = R.defaultConfig(sc);
  let health = Object.fromEntries(sc.endpoints.map((e) => [e.id, true]));
  let results = null;
  const flags = {};
  const ch = challenges(Object.entries(R.R53_SCENARIOS).map(([id, s]) => ({ id, text: `Meet every requirement for "${s.title}".`, done: (f) => f[id] })), ctx, 'route53-lab');

  const view = h('div');      // configuration (rebuilt on structural changes)
  const out = h('div');       // client resolution table (rebuilt on any change, never contains buttons)
  const resultsEl = h('div');
  const checkRow = h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => check() }, 'Check requirements'));
  put(body, view, out, checkRow, resultsEl, log.el, ch.el);
  const epLabel = (id) => sc.endpoints.find((e) => e.id === id)?.label ?? id;

  function render() {
    clear(view);
    const p = cfg.policy;
    const cols = ['Include', 'Endpoint', 'Value'];
    if (p === 'weighted') cols.push('Weight');
    if (p === 'failover') cols.push('Failover role');
    if (p === 'geolocation') cols.push('Location');
    if (p !== 'simple') cols.push('Health check');

    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; sc = R.R53_SCENARIOS[key]; cfg = R.defaultConfig(sc); health = Object.fromEntries(sc.endpoints.map((x) => [x.id, true])); results = null; render(); } },
          Object.entries(R.R53_SCENARIOS).map(([id, s]) => h('option', { value: id, selected: id === key }, s.title)))),
      h('p', { class: 'small', html: inline(sc.brief) }),
      h('div', { class: 'card' },
        h('div', { class: 'row' }, h('strong', {}, 'Record: app.example.com (A)'), h('span', { class: 'spacer' }), 'Routing policy',
          h('select', { onchange: (e) => { cfg.policy = e.target.value; results = null; log.info(`Routing policy → ${cfg.policy}`); render(); } }, R.POLICIES.map((x) => h('option', { selected: x === p }, x)))),
        h('table', { class: 'data' }, h('thead', {}, h('tr', {}, cols.map((c) => h('th', {}, c)))),
          h('tbody', {}, cfg.records.map((r) => {
            const ep = sc.endpoints.find((e) => e.id === r.endpoint);
            const cells = [
              h('td', {}, h('input', { type: 'checkbox', checked: r.include, onchange: (e) => { r.include = e.target.checked; results = null; render(); } })),
              h('td', {}, ep.label), h('td', { class: 'mono' }, ep.ip)];
            if (p === 'weighted') cells.push(h('td', {}, h('input', { type: 'number', min: 0, max: 255, value: r.weight, style: { width: '70px' }, onchange: (e) => { r.weight = Math.max(0, Math.min(255, +e.target.value || 0)); results = null; renderOut(); } })));
            if (p === 'failover') cells.push(h('td', {}, h('select', { onchange: (e) => { r.role = e.target.value; results = null; render(); } }, ['primary', 'secondary'].map((x) => h('option', { selected: x === r.role }, x)))));
            if (p === 'geolocation') cells.push(h('td', {}, h('select', { onchange: (e) => { r.location = e.target.value; results = null; render(); } }, R.LOCATIONS.map((x) => h('option', { selected: x === r.location }, x)))));
            if (p !== 'simple') cells.push(h('td', {}, h('label', { class: 'toggle small' }, h('input', { type: 'checkbox', checked: r.healthCheck, onchange: (e) => { r.healthCheck = e.target.checked; results = null; render(); } }), 'associate')));
            return h('tr', {}, cells);
          }))),
        h('p', { class: 'small muted' }, policyHint(p))),
      h('div', { class: 'card' }, h('strong', {}, 'Endpoint health (what is really happening)'),
        h('div', { class: 'row', style: { marginTop: '6px' } }, sc.endpoints.map((e) => h('label', { class: 'toggle small' },
          h('input', { type: 'checkbox', checked: health[e.id], onchange: (ev) => { health[e.id] = ev.target.checked; log.info(`${e.label} is now ${health[e.id] ? 'healthy' : 'DOWN'}`); render(); } }),
          h('span', { class: `badge ${health[e.id] ? 'good' : 'bad'}` }, health[e.id] ? 'healthy' : 'down'), e.label))),
        h('p', { class: 'small muted' }, 'Route 53 only notices a failure if the record has an associated health check.')),
    );
    renderOut();
  }

  // Number edits only refresh this part, so a blur-triggered refresh never destroys a button mid-click.
  function renderOut() {
    clear(out); clear(resultsEl);
    const p = cfg.policy;
    put(out,
      h('h3', {}, 'What do users around the world get?'),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Client', 'Answer', 'Why'].map((c) => h('th', {}, c)))),
        h('tbody', {}, R.CLIENTS.map((c) => {
          const res = R.resolve(cfg, sc.endpoints, c.id, health, () => 0.5);
          const dist = p === 'weighted' ? R.distribution(cfg, sc.endpoints, c.id, health, 1000) : null;
          const broken = res.answers.some((a) => !health[a]);
          return h('tr', {},
            h('td', {}, c.name),
            h('td', {}, dist ? Object.entries(dist).map(([id, f]) => `${epLabel(id)} ${Math.round(f * 100)}%`).join(' · ') || 'no answer'
              : res.answers.length ? res.answers.map(epLabel).join(', ') : h('span', { class: 'badge bad' }, 'no answer'),
              broken ? h('span', { class: 'badge bad', style: { marginLeft: '6px' } }, 'sent to a DOWN endpoint') : null),
            h('td', { class: 'small' }, dist ? 'Distribution over 1,000 simulated queries.' : res.reason));
        }))),
    );
    put(resultsEl,
      results ? h('div', {},
        h('p', {}, h('span', { class: `badge ${results.every((t) => t.pass) ? 'good' : 'warn'}` }, `${results.filter((t) => t.pass).length}/${results.length} requirements met`)),
        h('table', { class: 'data' }, h('tbody', {}, results.map((t) => h('tr', {}, h('td', {}, t.name), h('td', {}, h('span', { class: `badge ${t.pass ? 'good' : 'bad'}` }, t.pass ? 'met' : 'not met')), h('td', { class: 'small', html: inline(t.detail) })))))) : null,
    );
  }

  function check() {
    results = sc.tests(cfg);
    const ok = results.every((t) => t.pass);
    log[ok ? 'ok' : 'info'](`${sc.title}: ${results.filter((t) => t.pass).length}/${results.length}`);
    if (ok) { flags[key] = true; ch.check(flags); }
    renderOut();
  }

  render();
  put(host, frame);
}

function policyHint(p) {
  return {
    simple: 'Simple: one record set, all values returned; no health checks.',
    weighted: 'Weighted: split traffic by relative weight (0–255). Use for canary/blue-green releases.',
    latency: 'Latency: answer with the Region that has the lowest latency for the user.',
    failover: 'Failover: one primary, one secondary. The primary needs a health check, or Route 53 never fails over.',
    geolocation: 'Geolocation: route by the user’s country/continent. Add a "default" record for unmatched locations.',
    multivalue: 'Multivalue answer: return up to 8 healthy records (simple client-side load spreading).',
  }[p];
}
