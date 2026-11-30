// Lambda concurrency & throttling lab: set reserved and provisioned concurrency, SnapStart and SQS
// event-source settings, then run the scenario and see how the account's concurrency is shared.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as L from './lambda-model.js';

const SLOTS = ['var(--viz-1)', 'var(--viz-2)', 'var(--viz-3)'];

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('AWS Lambda — concurrency & throttling', 'λ', 'Account quota: 1,000 concurrent executions');
  const log = simLog();
  let key = L.LAMBDA_SCENARIOS[props.scenario] ? props.scenario : 'neighbour';
  let cfg = L.defaultLambdaCfg();
  const flags = {};
  const ch = challenges(Object.entries(L.LAMBDA_SCENARIOS).map(([id, s]) => ({ id, text: `Pass every check in "${s.title}".`, done: (f) => f[id] })), ctx, 'lambda-lab');
  const view = h('div'), out = h('div');
  put(body, view, h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn primary', onclick: () => run() }, 'Run scenario')), out, log.el, ch.el);

  // Inputs mutate state only; nothing re-renders until Run (no blur-swallowed clicks).
  const num = (get, set, attrs = {}) => h('input', { type: 'number', value: get() ?? '', style: { width: '90px' }, oninput: (e) => set(e.target.value === '' ? null : Math.max(0, Math.floor(+e.target.value))), ...attrs });

  function render() {
    clear(view);
    const s = L.LAMBDA_SCENARIOS[key];
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; cfg = L.defaultLambdaCfg(); clear(out); render(); } }, Object.entries(L.LAMBDA_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      h('div', { class: 'card', style: { overflowX: 'auto' } }, h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, ['Function', 'Trigger', 'Peak demand', 'Reserved concurrency'].map((c) => h('th', {}, c)))),
        h('tbody', {}, s.fns.map((f) => h('tr', {}, h('td', { class: 'mono' }, f.label), h('td', { class: 'small' }, f.trigger),
          h('td', {}, key === 'sqs' ? 'scales with queue depth' : `${f.demand} (${f.duration} s each)`),
          h('td', {}, num(() => cfg.reserved[f.id], (v) => { if (v == null) delete cfg.reserved[f.id]; else cfg.reserved[f.id] = v; }, { placeholder: 'none' }))))))),
      key === 'coldstart' ? h('div', { class: 'card small', style: { display: 'grid', gap: '6px' } }, h('strong', {}, 'Startup options'),
        h('div', { class: 'row' }, 'Provisioned concurrency', num(() => cfg.provisioned, (v) => { cfg.provisioned = v ?? 0; })),
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: cfg.snapStart, onchange: (e) => { cfg.snapStart = e.target.checked; } }), 'SnapStart (snapshot of the initialised environment)'),
        h('p', { class: 'muted' }, 'Provisioned concurrency keeps environments initialised and is billed while configured. SnapStart restores from a snapshot instead of initialising from scratch.')) : null,
      key === 'sqs' ? h('div', { class: 'card small', style: { display: 'grid', gap: '6px' } }, h('strong', {}, 'Event source and queue'),
        h('div', { class: 'row' }, 'Event source maximum concurrency', num(() => cfg.esmMax, (v) => { cfg.esmMax = v; }, { placeholder: 'not set' }), h('span', { class: 'muted' }, '(2–1,000)')),
        h('div', { class: 'row' }, 'Function timeout', num(() => cfg.timeout, (v) => { cfg.timeout = v ?? 0; }), 's · Queue visibility timeout', num(() => cfg.visibility, (v) => { cfg.visibility = v ?? 0; }), 's'),
        h('div', { class: 'row' }, 'DLQ maxReceiveCount', num(() => cfg.maxReceive, (v) => { cfg.maxReceive = v ?? 1; }))) : null,
    );
  }

  function poolBar(s, r) {
    if (key !== 'neighbour') return null;
    const segs = r.rows.map((x, i) => ({ label: x.fn, value: x.got, color: SLOTS[i] }));
    const used = segs.reduce((n, x) => n + x.value, 0);
    const free = Math.max(0, L.ACCOUNT_LIMIT - used);
    return h('div', { class: 'viz' },
      h('h3', {}, 'Account concurrency during the burst (1,000)'),
      h('div', { class: 'viz-legend' }, segs.map((x) => h('span', {}, h('span', { class: 'sw-box', style: { background: x.color } }), `${x.label} ${Math.round(x.value)}`)), h('span', {}, h('span', { class: 'sw-box', style: { background: 'var(--viz-grid)' } }), `idle ${Math.round(free)}`)),
      h('div', { class: 'pool-bar', role: 'img', 'aria-label': segs.map((x) => `${x.label} ${Math.round(x.value)}`).join(', ') },
        segs.filter((x) => x.value > 0).map((x) => h('div', { class: 'pool-seg', style: { width: `${(x.value / L.ACCOUNT_LIMIT) * 100}%`, background: x.color }, title: `${x.label}: ${Math.round(x.value)}` })),
        free > 0 ? h('div', { class: 'pool-seg', style: { width: `${(free / L.ACCOUNT_LIMIT) * 100}%`, background: 'var(--viz-grid)' } }) : null));
  }

  function run() {
    const s = L.LAMBDA_SCENARIOS[key];
    const r = L.runLambda(s, cfg, key);
    clear(out);
    if (r.error) { put(out, h('div', { class: 'callout warning' }, h('div', { class: 'callout-title' }, 'Lambda rejected this configuration'), r.error)); log.err(r.error); return; }
    const passed = r.checks.filter((c) => c.pass).length, ok = passed === r.checks.length;
    put(out,
      poolBar(s, r),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Function', 'Concurrency it got', 'Throttled'].map((c) => h('th', {}, c)))),
        h('tbody', {}, r.rows.map((x) => h('tr', {}, h('td', { class: 'mono' }, x.fn), h('td', {}, String(Math.round(x.got))), h('td', {}, x.throttled ? `${Math.round(x.throttled * 100)}%` : x.cold ? `${x.cold} cold starts` : 'none'))))),
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${passed}/${r.checks.length} checks passed`)),
      h('table', { class: 'data' }, h('tbody', {}, r.checks.map((c) => h('tr', {}, h('td', {}, c.name), h('td', {}, h('span', { class: `badge ${c.pass ? 'good' : 'bad'}` }, c.pass ? 'pass' : 'fail')), h('td', { class: 'small', html: inline(c.detail) }))))));
    log[ok ? 'ok' : 'info'](`${s.title}: ${passed}/${r.checks.length}`);
    if (ok) { flags[key] = true; ch.check(flags); }
  }

  render();
  put(host, frame);
}
