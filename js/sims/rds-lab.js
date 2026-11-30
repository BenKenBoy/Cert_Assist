// Aurora / RDS high-availability lab: pick a deployment, replicas, proxy, backups and endpoints,
// see the topology, then inject failures and read the downtime, data loss and read impact.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import { renderDiagram } from '../render/diagram.js';
import * as R from './rds-model.js';

function topology(cfg) {
  const nodes = [], groups = [], edges = [];
  const W = cfg.global || cfg.readReplica === 'cross' ? 820 : 640;
  groups.push({ x: 150, y: 10, w: 480, h: 220, label: 'Region us-east-1', cls: 'dash' });
  ['a', 'b', 'c'].forEach((az, i) => groups.push({ x: 160 + i * 156, y: 40, w: 148, h: 150, label: `AZ ${az}`, cls: 'box' }));
  nodes.push({ id: 'app', x: 10, y: 95, w: 120, h: 50, label: 'Application', sub: cfg.endpoint === 'instance' && (cfg.deploy === 'aurora' || cfg.deploy === 'mazCluster') ? 'instance endpoint' : 'writer endpoint' });
  const az = (i) => 168 + i * 156;
  nodes.push({ id: 'w', x: az(0), y: 70, w: 132, h: 48, label: 'Writer', sub: cfg.deploy === 'aurora' ? 'Aurora' : 'RDS', cls: 'accent', info: 'Handles every write.' });
  let entry = 'w';
  if (cfg.proxy) { nodes.push({ id: 'px', x: az(0), y: 136, w: 132, h: 40, label: 'RDS Proxy', cls: 'warn', info: 'Pools connections and routes them to the current writer during failover.' }); entry = 'px'; edges.push({ from: 'px', to: 'w' }); }
  edges.push({ from: 'app', to: entry });
  if (cfg.deploy === 'mazInstance') { nodes.push({ id: 's1', x: az(1), y: 70, w: 132, h: 48, label: 'Standby', sub: 'sync · not readable', cls: 'box' }); edges.push({ from: 'w', to: 's1', label: 'sync', dashed: true }); }
  if (cfg.deploy === 'mazCluster') [1, 2].forEach((i) => { nodes.push({ id: `s${i}`, x: az(i), y: 70, w: 132, h: 48, label: 'Readable standby', sub: 'semi-sync', cls: 'good' }); edges.push({ from: 'w', to: `s${i}`, dashed: true }); });
  if (cfg.deploy === 'aurora') {
    for (let i = 0; i < cfg.replicas; i++) { const col = 1 + (i % 2), row = Math.floor(i / 2); nodes.push({ id: `r${i}`, x: az(col), y: 64 + row * 52, w: 132, h: 44, label: `Aurora Replica ${i + 1}`, cls: 'good' }); }
    groups.push({ x: 160, y: 196, w: 460, h: 26, label: '', cls: 'accent' });
  }
  if (cfg.deploy !== 'aurora' && cfg.readReplica === 'same') { nodes.push({ id: 'rr', x: az(2), y: 132, w: 132, h: 48, label: 'Read replica', sub: 'async', cls: 'good' }); edges.push({ from: 'w', to: 'rr', label: 'async', dashed: true }); }
  if (cfg.global || cfg.readReplica === 'cross') {
    groups.push({ x: 650, y: 10, w: 160, h: 220, label: 'Region eu-west-1', cls: 'dash' });
    nodes.push({ id: 'x', x: 664, y: 95, w: 132, h: 50, label: cfg.deploy === 'aurora' ? 'Secondary cluster' : 'Cross-Region replica', sub: cfg.deploy === 'aurora' ? 'Global Database' : 'async', cls: 'good' });
    edges.push({ from: 'w', to: 'x', label: cfg.deploy === 'aurora' ? '~1 s' : 'async', dashed: true });
  }
  const texts = cfg.deploy === 'aurora' ? [{ x: 390, y: 213, text: 'Shared cluster storage: 6 copies across 3 AZs', cls: 'label', anchor: 'middle' }] : [];
  return { size: [W, 240], groups, nodes, edges, texts };
}

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Amazon RDS & Aurora — high-availability lab', 'RDS', 'Configure, then Inject failures');
  const log = simLog();
  let key = R.RDS_SCENARIOS[props.scenario] ? props.scenario : 'oltp';
  let cfg = R.defaultRdsCfg();
  const flags = {};
  const ch = challenges(Object.entries(R.RDS_SCENARIOS).map(([id, s]) => ({ id, text: `Pass every check in "${s.title}".`, done: (f) => f[id] })), ctx, 'rds-lab');
  const view = h('div'), diag = h('div'), out = h('div');
  put(body, view, diag, h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => run() }, 'Inject failures')), out, log.el, ch.el);

  const sel = (label, value, options, onchange, note = null) => h('label', { class: 'row small' }, label,
    h('select', { onchange: (e) => { onchange(e.target.value); render(); } }, options.map(([v, l]) => h('option', { value: v, selected: String(value) === String(v) }, l))), note);

  function render() {
    clear(view);
    const s = R.RDS_SCENARIOS[key];
    const a = cfg.deploy === 'aurora', clusterish = a || cfg.deploy === 'mazCluster';
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; cfg = R.defaultRdsCfg(); clear(out); render(); } }, Object.entries(R.RDS_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      h('div', { class: 'card' }, h('strong', {}, 'Deployment'),
        h('div', { class: 'small', style: { marginTop: '6px' } }, Object.entries(R.DEPLOYMENTS).map(([id, l]) => h('label', { style: { display: 'block' } },
          h('input', { type: 'radio', name: `rds-d-${key}`, checked: cfg.deploy === id, onchange: () => { cfg.deploy = id; if (id !== 'aurora') cfg.global = false; else cfg.readReplica = 'none'; render(); } }), ` ${l}`)))),
      h('div', { class: 'card', style: { display: 'grid', gap: '6px' } }, h('strong', {}, 'Options'),
        a ? sel('Aurora Replicas (spread across AZs)', cfg.replicas, [[0, '0'], [1, '1'], [2, '2'], [3, '3']], (v) => { cfg.replicas = +v; }) : null,
        a ? h('label', { class: 'toggle small' }, h('input', { type: 'checkbox', checked: cfg.global, onchange: (e) => { cfg.global = e.target.checked; render(); } }), 'Aurora Global Database (secondary Region)') : null,
        !a ? sel('Read replica', cfg.readReplica, [['none', 'None'], ['same', 'Same Region'], ['cross', 'Cross-Region']], (v) => { cfg.readReplica = v; }) : null,
        h('label', { class: 'toggle small' }, h('input', { type: 'checkbox', checked: cfg.proxy, onchange: (e) => { cfg.proxy = e.target.checked; render(); } }), 'RDS Proxy in front of the database'),
        sel('Automated backup retention', cfg.backupDays, [[0, 'Disabled'], [1, '1 day'], [7, '7 days'], [14, '14 days'], [35, '35 days (maximum)']], (v) => { cfg.backupDays = +v; }),
        clusterish ? sel('App connects to', cfg.endpoint, [['cluster', 'Writer (cluster) endpoint — follows failover'], ['instance', 'One instance’s own endpoint']], (v) => { cfg.endpoint = v; }) : null,
        sel('Report queries go to', cfg.readsTo, [['writer', 'Writer endpoint'], ['reader', 'Reader endpoint / read replica']], (v) => { cfg.readsTo = v; }),
        h('div', { class: 'small muted' }, `Cost: ${R.instances(cfg)} instance-equivalents (budget ${s.budget}).`)),
    );
    clear(diag); put(diag, renderDiagram(topology(cfg), 'Your deployment — click components for details'));
  }

  function run() {
    const s = R.RDS_SCENARIOS[key];
    const r = R.runRds(s, cfg);
    const passed = r.checks.filter((c) => c.pass).length, ok = passed === r.checks.length;
    clear(out);
    put(out,
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${passed}/${r.checks.length} checks passed`), h('span', { class: 'small muted' }, `  Targets: RTO ≤ ${R.fmtSeconds(s.maxRto)}, RPO ${s.maxRpo ? `≤ ${s.maxRpo} s` : '= 0'}.`)),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Injected event', 'Result', 'What happened'].map((c) => h('th', {}, c)))),
        h('tbody', {}, r.checks.map((c) => h('tr', {}, h('td', {}, c.name), h('td', {}, h('span', { class: `badge ${c.pass ? 'good' : 'bad'}` }, c.pass ? 'pass' : 'fail')), h('td', { class: 'small' }, c.detail))))),
      h('p', { class: 'small muted' }, 'Failover times follow AWS’s published typical values; restore durations and costs are illustrative.'));
    log[ok ? 'ok' : 'info'](`${s.title}: ${passed}/${r.checks.length}`);
    if (ok) { flags[key] = true; ch.check(flags); }
  }

  render();
  put(host, frame);
}
