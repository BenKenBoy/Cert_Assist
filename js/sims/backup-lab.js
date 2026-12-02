// AWS Backup plan designer: write backup rules (frequency, continuous backup, retention, cold storage,
// copies), assign resources by tag, optionally lock the vault, then check the plan against the brief.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as B from './backup-model.js';

const f0 = (n) => Math.round(n).toLocaleString('en-US');
const rpoText = (m) => (m === Infinity ? '—' : m >= 1440 ? `${m / 1440} day` : m >= 60 ? `${m / 60} h` : `${m} min`);

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('AWS Backup — backup plan designer', 'Backup', 'One plan · rules apply to every assigned resource');
  const log = simLog();
  let key = B.BACKUP_SCENARIOS[props.scenario] ? props.scenario : 'store';
  let cfg = B.defaultBackupCfg();
  const flags = {};
  const ch = challenges(Object.entries(B.BACKUP_SCENARIOS).map(([id, s]) => ({ id, text: `Pass every check in "${s.title}".`, done: (f) => f[id] })), ctx, 'backup-lab');
  const view = h('div'), out = h('div');
  put(body, view, h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn primary', onclick: () => run() }, 'Check plan')), out, log.el, ch.el);

  // Inputs only mutate cfg; only Add/Remove rule rebuild the rules table (on click, never on blur).
  const num = (get, set, attrs = {}) => h('input', { type: 'number', min: 0, value: get() ?? '', style: { width: '72px' }, oninput: (e) => set(e.target.value === '' ? null : Math.max(0, Math.floor(+e.target.value))), ...attrs });
  const rulesHost = h('div');

  function rulesTable() {
    clear(rulesHost);
    put(rulesHost, h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'data' },
      h('thead', {}, h('tr', {}, ['Rule name', 'Frequency', 'PITR', 'Retain (days)', 'Cold after (days)', 'Copy to', ''].map((c) => h('th', {}, c)))),
      h('tbody', {}, cfg.rules.map((r, i) => h('tr', {},
        h('td', {}, h('input', { type: 'text', value: r.name, style: { width: '96px' }, 'aria-label': 'Rule name', oninput: (e) => { r.name = e.target.value.trim(); } })),
        h('td', {}, h('select', { 'aria-label': 'Frequency', onchange: (e) => { r.freq = e.target.value; } }, Object.entries(B.FREQS).map(([k, v]) => h('option', { value: k, selected: r.freq === k }, v.label)))),
        h('td', { style: { textAlign: 'center' } }, h('input', { type: 'checkbox', checked: r.continuous, 'aria-label': 'Continuous backups (PITR) for supported resources', title: 'Continuous backups for supported resources', onchange: (e) => { r.continuous = e.target.checked; } })),
        h('td', {}, num(() => r.retain, (v) => { r.retain = v; }, { placeholder: 'forever', 'aria-label': 'Retention days' })),
        h('td', {}, num(() => r.coldAfter, (v) => { r.coldAfter = v; }, { placeholder: 'never', 'aria-label': 'Move to cold storage after days' })),
        h('td', {}, h('select', { 'aria-label': 'Copy to', onchange: (e) => { r.copy = e.target.value; } }, [['none', 'No copy'], ['region', 'us-west-2'], ['account', 'Backup account']].map(([v, l]) => h('option', { value: v, selected: r.copy === v }, l)))),
        h('td', {}, cfg.rules.length > 1 ? h('button', { class: 'btn sm', 'aria-label': `Remove ${r.name}`, title: 'Remove rule', onclick: () => { cfg.rules.splice(i, 1); rulesTable(); } }, '✕') : null)))))),
      h('div', { class: 'row', style: { marginTop: '6px' } }, h('button', { class: 'btn sm', onclick: () => { cfg.rules.push(B.newRule(cfg.rules.length + 1)); rulesTable(); } }, '+ Add rule'),
        h('span', { class: 'small muted' }, `PITR = continuous backup for RDS, Aurora and S3, kept at most ${B.PITR_MAX_DAYS} days. Cold storage: EBS, EFS, DynamoDB (advanced) — at least ${B.COLD_MIN_DAYS} days in cold.`)));
  }

  function render() {
    clear(view);
    const s = B.BACKUP_SCENARIOS[key];
    const L = cfg.lock;
    rulesTable();
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; cfg = B.defaultBackupCfg(); clear(out); render(); } }, Object.entries(B.BACKUP_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      h('div', { class: 'card', style: { overflowX: 'auto' } }, h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, ['Resource', 'Type', 'Size', 'Tags'].map((c) => h('th', {}, c)))),
        h('tbody', {}, s.resources.map((r) => h('tr', {}, h('td', { class: 'mono' }, r.id), h('td', { class: 'small' }, B.TYPES[r.type].label), h('td', {}, `${f0(r.gb)} GB`),
          h('td', {}, Object.entries(r.tags).map(([k, v]) => h('span', { class: 'badge', style: { marginRight: '4px' } }, `${k}=${v}`)))))))),
      h('div', { class: 'card small' }, h('strong', {}, 'Resource assignment — include resources with any of these tags'),
        h('div', { class: 'row', style: { marginTop: '6px' } }, B.tagPairs(s).map((p) => h('label', { class: 'toggle' },
          h('input', { type: 'checkbox', checked: cfg.select.includes(p), onchange: (e) => { cfg.select = e.target.checked ? [...cfg.select, p] : cfg.select.filter((x) => x !== p); } }), h('span', { class: 'mono' }, p))))),
      h('div', { class: 'card small' }, h('strong', {}, 'Backup rules'), rulesHost),
      h('div', { class: 'card small', style: { display: 'grid', gap: '6px' } },
        h('strong', {}, s.lockTarget === 'copy' ? 'Vault Lock on the backup account’s vault (copy destination)' : 'Vault Lock on the plan’s backup vault'),
        h('div', { class: 'row' }, 'Mode', h('select', { onchange: (e) => { L.mode = e.target.value; } }, [['none', 'No lock'], ['governance', 'Governance'], ['compliance', 'Compliance']].map(([v, l]) => h('option', { value: v, selected: L.mode === v }, l))),
          'Min retention', num(() => L.min, (v) => { L.min = v; }, { placeholder: 'days' }),
          'Max retention', num(() => L.max, (v) => { L.max = v; }, { placeholder: 'none' }),
          'Grace time', num(() => L.grace, (v) => { L.grace = v; }, { placeholder: 'days' })),
        h('p', { class: 'muted' }, 'Governance: users with the right IAM permissions can remove the lock. Compliance: after the grace time (≥ 3 days) nobody — including AWS — can change it while it holds recovery points.')));
  }

  function run() {
    const s = B.BACKUP_SCENARIOS[key];
    const r = B.runBackup(key, cfg);
    clear(out);
    if (r.error) { put(out, h('div', { class: 'callout warning' }, h('div', { class: 'callout-title' }, 'AWS Backup rejected this plan'), r.error)); log.err(r.error); return; }
    const passed = r.checks.filter((c) => c.pass).length, ok = passed === r.checks.length;
    put(out,
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Resource', 'In plan', 'Best RPO', 'Est. cost / month'].map((c) => h('th', {}, c)))),
        h('tbody', {}, r.rows.map((x) => h('tr', {}, h('td', { class: 'mono' }, x.id), h('td', {}, x.on ? h('span', { class: 'badge good' }, 'yes') : h('span', { class: 'badge' }, 'no')), h('td', {}, x.on ? rpoText(x.rpo) : '—'), h('td', {}, x.on ? `$${f0(x.cost)}` : '—')))),
        h('tfoot', {}, h('tr', {}, h('td', { colspan: 3 }, h('strong', {}, 'Total (illustrative)')), h('td', {}, h('strong', { style: { color: r.total > s.budget ? 'var(--viz-critical)' : 'inherit' } }, `$${f0(r.total)}`), h('span', { class: 'muted small' }, ` / $${s.budget}`))))),
      r.notes.length ? h('div', { class: 'callout note' }, h('div', { class: 'callout-title' }, 'Notes'), h('ul', {}, r.notes.map((n) => h('li', {}, n)))) : null,
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${passed}/${r.checks.length} checks passed`)),
      h('table', { class: 'data' }, h('tbody', {}, r.checks.map((c) => h('tr', {}, h('td', {}, c.name), h('td', {}, h('span', { class: `badge ${c.pass ? 'good' : 'bad'}` }, c.pass ? 'pass' : 'fail')), h('td', { class: 'small', html: inline(c.detail) }))))));
    log[ok ? 'ok' : 'info'](`${s.title}: ${passed}/${r.checks.length}`);
    if (ok) { flags[key] = true; ch.check(flags); }
  }

  render();
  put(host, frame);
}
