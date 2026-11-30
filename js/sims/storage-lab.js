// EBS / EFS / FSx storage chooser: filter the storage services by requirements and see why each
// is in or out, then match ten workloads to the right service.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as M from './storage-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('AWS storage chooser — EBS, instance store, EFS, FSx, S3', 'EBS', 'Filter by requirements, then match the workloads');
  const log = simLog();
  const f = M.defaultFilters();
  const answers = {};
  const flags = {};
  const ch = challenges([
    { id: 'explore', text: 'Use the filters to narrow the list to exactly one service.', done: (x) => x.explore },
    { id: 'match', text: 'Match all ten workloads to the right storage service.', done: (x) => x.match },
  ], ctx, 'storage-lab');

  const table = h('div'), results = h('div');
  const sel = (label, k, opts) => h('label', { class: 'row small' }, label, h('select', { onchange: (e) => { f[k] = e.target.value; paintTable(); } }, opts.map(([v, l]) => h('option', { value: v, selected: f[k] === v }, l))));
  const num = (label, k) => h('label', { class: 'row small' }, label, h('input', { type: 'number', min: 0, value: f[k] || '', placeholder: 'any', style: { width: '100px' }, oninput: (e) => { f[k] = Math.max(0, +e.target.value || 0); paintTable(); } }));
  const yn = [['any', 'Doesn’t matter'], ['yes', 'Required']];

  put(body,
    h('h3', {}, '1. Requirements explorer'),
    h('div', { class: 'card storage-filters' },
      sel('Access type', 'kind', [['any', 'Any'], ['block', 'Block'], ['file', 'File'], ['object', 'Object']]),
      sel('Protocol', 'protocol', Object.entries(M.PROTOCOLS)),
      sel('Shared by many instances', 'shared', yn),
      sel('Survives an AZ failure', 'multiAz', yn),
      sel('Data survives instance stop', 'persistent', yn),
      sel('Bootable (root volume)', 'boot', yn),
      num('IOPS needed', 'iops'), num('Throughput needed (MiB/s)', 'mibs')),
    table,
    h('h3', {}, '2. Match the workloads'),
    h('ol', { class: 'model-list' }, M.WORKLOADS.map((w) => h('li', {}, h('div', {}, w.text),
      h('select', { 'aria-label': `Storage for workload ${w.id.slice(1)}`, onchange: (e) => { answers[w.id] = e.target.value; } },
        h('option', { value: '' }, 'Choose…'), Object.entries(M.SERVICES).map(([id, s]) => h('option', { value: id }, s.name)))))),
    h('div', { class: 'row' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: check }, 'Check answers')),
    results, log.el, ch.el);

  function paintTable() {
    const rows = M.filterServices(f);
    const n = rows.filter((r) => r.ok).length;
    clear(table);
    put(table,
      h('p', { class: 'small' }, h('span', { class: `badge ${n === 1 ? 'good' : n ? '' : 'bad'}` }, `${n} of ${rows.length} services fit`)),
      h('table', { class: 'data' }, h('tbody', {}, rows.map((r) => h('tr', { class: r.ok ? '' : 'muted-row' },
        h('td', {}, h('span', { class: `badge ${r.ok ? 'good' : 'bad'}`, 'aria-label': r.ok ? 'fits' : 'excluded' }, r.ok ? '✓' : '✗')),
        h('td', {}, h('strong', {}, r.name), h('div', { class: 'small muted' }, r.note)),
        h('td', { class: 'small' }, r.ok ? '' : r.why.join(' · ')))))));
    if (n === 1 && !flags.explore) { flags.explore = true; ch.check(flags); log.ok(`Narrowed to ${rows.find((r) => r.ok).name}`); }
  }

  function check() {
    const r = M.gradeWorkloads(answers);
    const passed = r.filter((x) => x.pass).length, ok = passed === r.length;
    clear(results);
    put(results,
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${passed}/${r.length} correct`)),
      h('table', { class: 'data' }, h('tbody', {}, r.map((x, i) => h('tr', {}, h('td', {}, String(i + 1)),
        h('td', {}, h('span', { class: `badge ${x.pass ? 'good' : 'bad'}` }, x.got ? M.SERVICES[x.got].name : 'no answer')),
        h('td', { class: 'small', html: inline(`${x.pass ? '' : `Answer: ${x.accept.map((k) => M.SERVICES[k].name).join(' or ')}. `}${x.why}`) }))))));
    log[ok ? 'ok' : 'info'](`Workloads: ${passed}/${r.length}`);
    if (ok) { flags.match = true; ch.check(flags); }
  }

  paintTable();
  put(host, frame);
}
