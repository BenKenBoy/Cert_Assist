// Quantitative risk calculator: SLE, ALE, and whether a control is worth its cost.

import { h, clear, put } from '../core/dom.js';
import { simFrame, challenges } from './index.js';
import { analyze, fmtMoney } from './risk-model.js';

const PRESETS = {
  'Laptop theft': { assetValue: 2500, ef: 100, aro: 4, controlCost: 3000, efAfter: 100, aroAfter: 1, control: 'Cable locks + full-disk encryption + user training' },
  'Data center flood': { assetValue: 2000000, ef: 40, aro: 0.02, controlCost: 25000, efAfter: 10, aroAfter: 0.02, control: 'Raised floor and water sensors' },
  'Ransomware on file server': { assetValue: 400000, ef: 60, aro: 0.5, controlCost: 60000, efAfter: 10, aroAfter: 0.3, control: 'EDR + immutable offline backups' },
};

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Risk Calculator', 'RISK', 'SLE = AV × EF · ALE = SLE × ARO', 'generic');
  const flags = {};
  const ch = challenges([
    { id: 'worth', text: 'Find a scenario where the control is worth its cost (net benefit > 0).', done: (s) => s.worth },
    { id: 'notworth', text: 'Find one where the control costs more than the risk it removes — accepting or transferring may be wiser.', done: (s) => s.notworth },
  ], ctx, 'risk-calculator');

  const fields = {};
  let touched = false;
  const num = (k, label, help, step = 'any') => {
    fields[k] = h('input', { type: 'number', step, min: 0, style: { width: '140px' }, oninput: () => { touched = true; run(); } });
    return h('label', { class: 'field' }, h('span', {}, label, help ? h('span', { class: 'small muted' }, ` — ${help}`) : null), fields[k]);
  };
  const controlName = h('div', { class: 'small muted' });
  const out = h('div', { 'aria-live': 'polite' });

  const load = (name) => { const p = PRESETS[name]; for (const k of Object.keys(fields)) fields[k].value = p[k]; controlName.textContent = `Control: ${p.control}`; run(); };

  function run() {
    const v = Object.fromEntries(Object.entries(fields).map(([k, el]) => [k, Math.max(0, +el.value || 0)]));
    const r = analyze({ assetValue: v.assetValue, ef: v.ef / 100, aro: v.aro, controlCost: v.controlCost, efAfter: v.efAfter / 100, aroAfter: v.aroAfter });
    clear(out);
    put(out,
      h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Without control'), h('th', {}, 'With control'))),
        h('tbody', {},
          h('tr', {}, h('th', {}, 'SLE (AV × EF)'), h('td', {}, fmtMoney(r.before.sle)), h('td', {}, fmtMoney(r.after.sle))),
          h('tr', {}, h('th', {}, 'ALE (SLE × ARO)'), h('td', {}, fmtMoney(r.before.ale)), h('td', {}, fmtMoney(r.after.ale))))),
      h('p', {}, `Annual risk reduction ${fmtMoney(r.reduction)} − control cost ${fmtMoney(v.controlCost)} = `,
        h('span', { class: `badge ${r.worthIt ? 'good' : 'bad'}`, style: { fontSize: '.9rem' } }, `${fmtMoney(r.net)} / year`)),
      h('p', { class: 'small muted' }, r.worthIt
        ? 'Mitigate: the control removes more expected loss each year than it costs.'
        : 'The control costs more than the loss it prevents. Consider accepting the risk (documented with an exception), transferring it (insurance), or a cheaper control.'),
    );
    if (touched && r.before.ale > 0) { if (r.worthIt) flags.worth = true; else flags.notworth = true; ch.check(flags); }
  }

  put(body,
    h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'), h('select', { onchange: (e) => { touched = true; load(e.target.value); } }, Object.keys(PRESETS).map((n) => h('option', {}, n)))),
    controlName,
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0 18px' } },
      num('assetValue', 'Asset value (AV) $'), num('ef', 'Exposure factor (EF) %', '% of the asset lost per incident'), num('aro', 'ARO', 'expected incidents per year'),
      num('controlCost', 'Annual control cost $'), num('efAfter', 'EF with control %'), num('aroAfter', 'ARO with control')),
    out, ch.el);
  load(Object.keys(PRESETS)[0]);
  put(host, frame);
}
