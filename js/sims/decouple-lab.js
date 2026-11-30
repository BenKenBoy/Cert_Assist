// SQS/SNS decoupling designer: pick a messaging topology and queue settings, see the architecture
// drawn, then replay the scenario's failures (outages, bursts, poison messages, retries).

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import { renderDiagram } from '../render/diagram.js';
import * as M from './decouple-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Amazon SQS & SNS — decoupling designer', 'SQS', 'Design, then Replay the scenario');
  const log = simLog();
  let key = M.DC_SCENARIOS[props.scenario] ? props.scenario : 'fanout';
  let cfg = M.defaultDecoupleCfg();
  const flags = {};
  const ch = challenges(Object.entries(M.DC_SCENARIOS).map(([id, s]) => ({ id, text: `Pass every check in "${s.title}".`, done: (f) => f[id] })), ctx, 'decouple-lab');
  const view = h('div'), diag = h('div'), out = h('div');
  put(body, view, diag, h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => run() }, 'Replay scenario')), out, log.el, ch.el);

  const num = (get, set, w = '80px') => h('input', { type: 'number', value: get(), style: { width: w }, oninput: (e) => set(+e.target.value || 0) });
  const drawDiagram = () => { clear(diag); put(diag, renderDiagram(M.designDiagram(M.DC_SCENARIOS[key], cfg), 'Your design')); };

  function render() {
    clear(view);
    const s = M.DC_SCENARIOS[key];
    const q = cfg.topology === 'queue' || cfg.topology === 'fanout';
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; cfg = M.defaultDecoupleCfg(); clear(out); render(); } },
          Object.entries(M.DC_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      h('div', { class: 'card' }, h('strong', {}, 'Topology'),
        h('div', { class: 'small', style: { marginTop: '6px' } }, Object.entries(M.TOPOLOGIES).map(([id, label]) =>
          h('label', { style: { display: 'block' } }, h('input', { type: 'radio', name: `dc-top-${key}`, checked: cfg.topology === id, onchange: () => { cfg.topology = id; render(); } }), ` ${label}`)))),
      q ? h('div', { class: 'card' }, h('strong', {}, 'Queue settings'),
        h('div', { class: 'small', style: { marginTop: '6px', display: 'grid', gap: '6px' } },
          h('label', { class: 'row' }, 'Queue type', h('select', { onchange: (e) => { cfg.queueType = e.target.value; render(); } },
            h('option', { value: 'standard', selected: cfg.queueType === 'standard' }, 'Standard (at-least-once, best-effort order)'),
            h('option', { value: 'fifo', selected: cfg.queueType === 'fifo' }, 'FIFO (.fifo — ordered, exactly-once processing)'))),
          cfg.queueType === 'fifo' ? h('label', { class: 'row' }, 'MessageGroupId', h('select', { onchange: (e) => { cfg.groupId = e.target.value; } },
            h('option', { value: 'none', selected: cfg.groupId === 'none' }, '(not set)'),
            h('option', { value: 'constant', selected: cfg.groupId === 'constant' }, 'Same value for every message'),
            h('option', { value: 'entity', selected: cfg.groupId === 'entity' }, sc0(s)))) : null,
          cfg.queueType === 'fifo' ? h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: cfg.dedup, onchange: (e) => { cfg.dedup = e.target.checked; } }), 'Content-based deduplication (5-minute window)') : null,
          h('div', { class: 'row' }, 'Visibility timeout', num(() => cfg.visibility, (v) => { cfg.visibility = Math.max(0, v); }), 's · Receive wait time (long polling)', num(() => cfg.waitTime, (v) => { cfg.waitTime = Math.min(20, Math.max(0, v)); }, '64px'), 's (0–20)'),
          h('div', { class: 'row' }, h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: cfg.dlq, onchange: (e) => { cfg.dlq = e.target.checked; drawDiagram(); } }), 'Dead-letter queue'), 'maxReceiveCount', num(() => cfg.maxReceive, (v) => { cfg.maxReceive = Math.max(1, v | 0); }, '64px')))) : null,
    );
    drawDiagram();
  }
  function sc0(s) { return s.id === 'ledger' ? 'accountId (one group per account)' : s.id === 'fanout' ? 'orderId' : 'videoId'; }

  function run() {
    const s = M.DC_SCENARIOS[key];
    drawDiagram();
    const r = M.runDecouple(s, cfg);
    const passed = r.checks.filter((c) => c.pass).length, ok = passed === r.checks.length;
    clear(out);
    put(out,
      h('h3', {}, 'Replay'),
      h('ul', { class: 'small' }, r.timeline.map((t) => h('li', {}, t))),
      h('table', { class: 'data' }, h('tbody', {}, r.stats.map((x) => h('tr', {}, h('th', {}, x.label), h('td', {}, String(x.value)))))),
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${passed}/${r.checks.length} checks passed`)),
      h('table', { class: 'data' }, h('tbody', {}, r.checks.map((c) => h('tr', {}, h('td', {}, c.name), h('td', {}, h('span', { class: `badge ${c.pass ? 'good' : 'bad'}` }, c.pass ? 'pass' : 'fail')), h('td', { class: 'small' }, c.detail))))));
    log[ok ? 'ok' : 'info'](`${s.title}: ${passed}/${r.checks.length}`);
    if (ok) { flags[key] = true; ch.check(flags); }
  }

  render();
  put(host, frame);
}
