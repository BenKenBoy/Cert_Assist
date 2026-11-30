// DynamoDB capacity & partition-key lab: choose the primary key and capacity settings, then run a
// load test that shows capacity-unit math, per-key partition heat, throttling and monthly cost.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as D from './ddb-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Amazon DynamoDB — table design & capacity', 'DDB', 'Prices are illustrative');
  const log = simLog();
  let key = D.DDB_SCENARIOS[props.scenario] ? props.scenario : 'iot';
  let cfg = D.defaultDdbCfg(D.DDB_SCENARIOS[key]);
  const flags = {};
  const ch = challenges(Object.entries(D.DDB_SCENARIOS).map(([id, s]) => ({ id, text: `Meet every requirement for "${s.title}".`, done: (f) => f[id] })), ctx, 'ddb-lab');
  const view = h('div'), out = h('div');
  put(body, view, h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn primary', onclick: () => run() }, 'Run load test')), out, log.el, ch.el);

  const num = (get, set) => h('input', { type: 'number', min: 1, value: get(), style: { width: '90px' }, oninput: (e) => set(Math.max(0, +e.target.value || 0)) });
  const radio = (name, val, cur, label, onchange, extra = null) => h('label', { style: { display: 'block' } }, h('input', { type: 'radio', name, checked: cur === val, onchange }), ` ${label}`, extra);

  function render() {
    clear(view);
    const s = D.DDB_SCENARIOS[key];
    const uid = `ddb-${key}`;
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; cfg = D.defaultDdbCfg(D.DDB_SCENARIOS[key]); clear(out); render(); } },
          Object.entries(D.DDB_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      h('div', { class: 'card' }, h('strong', {}, 'Primary key'),
        h('div', { class: 'small', style: { marginTop: '6px' } }, h('div', { class: 'muted' }, 'Partition key'),
          Object.entries(s.keys).map(([id, k]) => radio(`${uid}-pk`, id, cfg.pk, '', () => { cfg.pk = id; }, h('span', {}, h('span', { class: 'mono' }, k.label), h('span', { class: 'muted' }, ` — ${k.note}`))))),
        h('label', { class: 'row small', style: { marginTop: '6px' } }, 'Sort key',
          h('select', { onchange: (e) => { cfg.sk = e.target.value; } }, Object.entries(s.sortKeys).map(([id, l]) => h('option', { value: id, selected: cfg.sk === id }, l))))),
      h('div', { class: 'card' }, h('strong', {}, 'Capacity'),
        h('div', { class: 'small', style: { marginTop: '6px' } },
          radio(`${uid}-mode`, 'ondemand', cfg.mode, 'On-demand — pay per request, no capacity planning', () => { cfg.mode = 'ondemand'; render(); }),
          radio(`${uid}-mode`, 'provisioned', cfg.mode, 'Provisioned — pay per hour for the capacity you set', () => { cfg.mode = 'provisioned'; render(); })),
        cfg.mode === 'provisioned' ? h('div', { class: 'small', style: { marginTop: '6px' } },
          h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: cfg.autoScaling, onchange: (e) => { cfg.autoScaling = e.target.checked; render(); } }), 'Auto scaling (target 70% utilisation)'),
          cfg.autoScaling ? h('p', { class: 'muted' }, 'Capacity follows the average load; scaling up takes minutes.')
            : h('div', { class: 'row' }, 'Read capacity', num(() => cfg.rcu, (v) => { cfg.rcu = v; }), 'RCU · Write capacity', num(() => cfg.wcu, (v) => { cfg.wcu = v; }), 'WCU')) : null),
      h('div', { class: 'card' }, h('strong', {}, 'Reads'),
        h('div', { class: 'small', style: { marginTop: '6px' } },
          radio(`${uid}-c`, 'eventual', cfg.consistency, 'Eventually consistent (0.5 RCU per 4 KB)', () => { cfg.consistency = 'eventual'; }),
          radio(`${uid}-c`, 'strong', cfg.consistency, 'Strongly consistent (1 RCU per 4 KB)', () => { cfg.consistency = 'strong'; })),
        s.dax ? h('label', { class: 'toggle small' }, h('input', { type: 'checkbox', checked: cfg.dax, onchange: (e) => { cfg.dax = e.target.checked; } }), `DAX cache (≈${Math.round(s.daxHit * 100)}% hit rate for eventually consistent reads, ~$${D.PRICE.daxMonth}/month)`) : null),
      h('details', { class: 'qa' }, h('summary', {}, 'Capacity-unit cheat sheet'),
        h('div', { class: 'qa-body small' }, h('ul', {},
          h('li', {}, '1 WCU = 1 write/s up to 1 KB (round item size up to the next KB). Transactional writes cost 2×.'),
          h('li', {}, '1 RCU = 1 strongly consistent read/s up to 4 KB, or 2 eventually consistent reads. Transactional reads cost 2×.'),
          h('li', {}, `Each partition key value can sustain at most ${D.PART_RCU.toLocaleString()} RCU and ${D.PART_WCU.toLocaleString()} WCU — table capacity can’t fix a hot key.`)))),
    );
  }

  function heat(s, r) {
    const k = s.keys[cfg.pk];
    const rows = k.top.map((share, i) => ({ label: k.top.length === 1 ? `${k.label} (every item)` : `${k.label} value #${i + 1}`, wcu: r.need.wcuPeak * share, rcu: r.need.rcuPeak * share }));
    const bar = (v, limit) => {
      const pct = Math.min(100, (v / limit) * 100);
      return h('div', { class: 'heat-row' }, h('div', { class: 'heat' }, h('div', { class: `heat-fill ${v > limit ? 'over' : ''}`, style: { width: `${Math.max(pct, 0.5)}%` } })), h('span', { class: 'heat-val' }, `${v > limit ? '⚠ ' : ''}${Math.round(v).toLocaleString('en-US')} / ${limit.toLocaleString('en-US')}`));
    };
    return h('div', {},
      h('h3', {}, 'Partition heat at peak (busiest key values)'),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, h('th', {}, 'Key value'), h('th', {}, 'Writes: WCU used / per-key limit'), h('th', {}, 'Reads: RCU used / per-key limit'))),
        h('tbody', {}, rows.map((x) => h('tr', {}, h('td', { class: 'small' }, x.label), h('td', {}, bar(x.wcu, D.PART_WCU)), h('td', {}, bar(x.rcu, D.PART_RCU)))))));
  }

  function run() {
    const s = D.DDB_SCENARIOS[key];
    const r = D.evaluateDdb(s, cfg);
    const g = D.gradeDdb(s, cfg, r);
    const ok = g.every((x) => x.pass);
    const f = (n) => Math.round(n).toLocaleString('en-US');
    clear(out);
    put(out,
      h('h3', {}, 'Capacity math'),
      h('table', { class: 'data' }, h('tbody', {},
        h('tr', {}, h('th', {}, 'Each write'), h('td', {}, `${s.writes.kb} KB → ${r.wPer} WCU`), h('td', {}, `peak ${f(s.writes.peak)}/s × ${r.wPer} = ${f(r.need.wcuPeak)} WCU · average ${f(r.need.wcuAvg)} WCU`)),
        h('tr', {}, h('th', {}, 'Each read'), h('td', {}, `${s.reads.kb} KB, ${cfg.consistency} → ${r.rPer} RCU`), h('td', {}, `peak ${f(s.reads.peak)}/s × ${r.rPer}${r.daxHit ? ` × ${1 - r.daxHit} (DAX misses)` : ''} = ${f(r.need.rcuPeak)} RCU · average ${f(r.need.rcuAvg)} RCU`)),
        h('tr', {}, h('th', {}, 'Monthly cost'), h('td', { colspan: 2 }, `$${f(r.cost)} (${cfg.mode === 'ondemand' ? 'per-request pricing on average traffic' : `${f(r.cap.rcu)} RCU + ${f(r.cap.wcu)} WCU provisioned for 730 h`}${cfg.dax ? ' + DAX cluster' : ''})`)))),
      heat(s, r),
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${g.filter((x) => x.pass).length}/${g.length} requirements met`)),
      h('table', { class: 'data' }, h('tbody', {}, g.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, h('span', { class: `badge ${x.pass ? 'good' : 'bad'}` }, x.pass ? 'met' : 'not met')), h('td', { class: 'small' }, x.detail))))),
    );
    log[ok ? 'ok' : 'info'](`${s.title}: ${g.filter((x) => x.pass).length}/${g.length} · ~$${f(r.cost)}/month`);
    if (ok) { flags[key] = true; ch.check(flags); }
  }

  render();
  put(host, frame);
}
