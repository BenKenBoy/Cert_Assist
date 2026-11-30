// Network segmentation lab: start from a flat network, move devices into zones, write
// default-deny inter-zone rules, then check required and forbidden flows.

import { h, clear, put } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as S from './segmentation-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Network Segmentation Lab', 'NET', 'Flat network → zones + least-privilege rules', 'generic');
  const log = simLog();
  let state = S.flatNetwork();
  const flags = {};
  const ch = challenges([
    { id: 'all', text: 'Meet all 18 flow requirements.', done: (f) => f.all },
    { id: 'lean', text: 'Meet them all without any "ANY" service rule.', done: (f) => f.lean },
    { id: 'pci', text: 'Isolate the POS terminals in the cardholder data environment.', done: (f) => f.pci },
  ], ctx, 'segmentation-lab');

  const view = h('div');
  const resultsEl = h('div');
  const checkRow = h('div', { class: 'row', style: { marginTop: '10px' } },
    h('button', { class: 'btn primary', onclick: () => check() }, 'Check flows'),
    h('button', { class: 'btn sm', onclick: () => { state = S.flatNetwork(); clear(resultsEl); log.info('Reset to flat network'); render(); } }, 'Reset to flat network'));
  put(body, view, checkRow, resultsEl, log.el, ch.el);

  function render() {
    clear(view);
    const from = h('select', {}, S.ZONES.map((z) => h('option', { value: z.id }, z.name)));
    const to = h('select', {}, S.ZONES.map((z) => h('option', { value: z.id, selected: z.id === 'dmz' }, z.name)));
    const svc = h('select', {}, S.SERVICES.map(([v, l]) => h('option', { value: v }, l)));
    put(view,
      h('p', { class: 'small' }, 'The company runs on one flat network: every device can reach every other device, and a single rule lets the internet into it. Move each device into a zone (traffic inside a zone is unrestricted), then allow only the inter-zone flows that are needed. Everything else is denied by default.'),
      h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '10px' } },
        S.ZONES.map((z) => h('div', { class: 'card', style: { padding: '10px 12px', marginTop: 0 } },
          h('div', { class: 'small' }, h('strong', {}, z.name)), h('div', { class: 'small muted' }, z.note),
          z.fixed
            ? h('ul', { class: 'small', style: { margin: '6px 0 0', paddingLeft: '16px' } }, S.EXTERNAL.map((e) => h('li', {}, e.name)))
            : h('div', { style: { marginTop: '6px' } }, S.DEVICES.filter((d) => state.placement[d.id] === z.id).map((d) =>
                h('div', { class: 'row small', style: { gap: '4px', marginTop: '4px' } }, h('span', { class: 'badge accent' }, d.name),
                  h('select', { title: `Move ${d.name}`, style: { fontSize: '.75rem', padding: '2px 4px' }, onchange: (e) => { state.placement[d.id] = e.target.value; log.info(`${d.name} → ${S.zoneName(e.target.value)}`); clear(resultsEl); render(); } },
                    S.ZONES.filter((x) => !x.fixed).map((x) => h('option', { value: x.id, selected: x.id === z.id }, x.id === z.id ? 'move…' : x.name))))))))),
      h('div', { class: 'card' }, h('strong', {}, 'Inter-zone firewall rules (default deny)'),
        h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['From zone', 'To zone', 'Service', ''].map((c) => h('th', {}, c)))),
          h('tbody', {}, state.rules.length ? state.rules.map((r, i) => h('tr', {}, h('td', {}, S.zoneName(r.from)), h('td', {}, S.zoneName(r.to)),
            h('td', {}, r.service === 'any' ? h('span', { class: 'badge warn' }, 'ANY') : S.SERVICES.find(([v]) => v === r.service)[1]),
            h('td', {}, h('button', { class: 'btn sm danger', onclick: () => { state.rules.splice(i, 1); clear(resultsEl); render(); } }, 'Delete'))))
            : h('tr', {}, h('td', { colspan: 4, class: 'muted small' }, 'No rules — every inter-zone flow is denied.')))),
        h('div', { class: 'row small' }, 'Allow', from, '→', to, svc, h('button', { class: 'btn sm', onclick: () => {
          const r = { from: from.value, to: to.value, service: svc.value };
          if (r.from === r.to) { log.err('Rules are between different zones — traffic inside a zone is already unrestricted.'); return; }
          if (state.rules.some((x) => x.from === r.from && x.to === r.to && x.service === r.service)) { log.err('That rule already exists.'); return; }
          state.rules.push(r); log.ok(`Rule added: ${S.zoneName(r.from)} → ${S.zoneName(r.to)} ${r.service}`); clear(resultsEl); render();
        } }, 'Add rule'))),
    );
  }

  function check() {
    const out = S.checkAll(state);
    const passed = out.filter((r) => r.pass).length;
    clear(resultsEl);
    put(resultsEl,
      h('p', {}, h('span', { class: `badge ${passed === out.length ? 'good' : 'warn'}` }, `${passed}/${out.length} flow requirements met`)),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Flow', 'Should be', 'Is', 'Why'].map((c) => h('th', {}, c)))),
        h('tbody', {}, out.map((r) => h('tr', {}, h('td', {}, r.label), h('td', {}, r.expect ? 'allowed' : 'blocked'),
          h('td', {}, h('span', { class: `badge ${r.pass ? 'good' : 'bad'}` }, r.got ? 'allowed' : 'blocked')),
          h('td', { class: 'small' }, r.pass ? r.reason : `${r.reason} — ${r.why}`))))));
    log[passed === out.length ? 'ok' : 'info'](`Flow check: ${passed}/${out.length}`);
    if (passed === out.length) { flags.all = true; if (!state.rules.some((r) => r.service === 'any')) flags.lean = true; }
    if (state.placement.pos === 'pci' && Object.entries(state.placement).filter(([, z]) => z === 'pci').length === 1) flags.pci = true;
    ch.check(flags);
  }

  render();
  put(host, frame);
}
