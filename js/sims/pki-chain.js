// PKI chain builder: pick certificates in order (leaf → intermediate → root), validate like a browser,
// and diagnose what's broken.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import { PKI_SCENARIOS, validateChain } from './pki-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Certificate Chain Builder', 'PKI', 'Leaf first · validate like a browser', 'generic');
  const log = simLog();
  let key = 'good', chain = [], result = null, diag = null, diagChecked = false;
  const flags = {};
  const ch = challenges([
    { id: 'good', text: 'Build a fully valid chain for shop.example.com (ignore the distractor).', done: (f) => f.good },
    { id: 'diagnose', text: 'Correctly diagnose all four broken scenarios.', done: (f) => ['expired', 'mismatch', 'revoked', 'untrusted'].every((k) => f[k]) },
  ], ctx, 'pki-chain');

  const view = h('div');
  put(body, view, log.el, ch.el);

  const certCard = (c, actions) => h('div', { class: 'card', style: { padding: '10px 12px', marginTop: '8px' } },
    h('div', { class: 'row between' }, h('strong', {}, c.subject), h('div', { class: 'row' }, c.isCA ? h('span', { class: 'badge accent' }, c.subject === c.issuer ? 'Root CA' : 'CA') : h('span', { class: 'badge' }, 'End-entity'), actions)),
    h('div', { class: 'small mono' }, `Issuer: ${c.issuer}`),
    c.san.length ? h('div', { class: 'small mono' }, `SAN: ${c.san.join(', ')}`) : null,
    h('div', { class: 'small mono' }, `Valid: ${c.notBefore} → ${c.notAfter}`));

  function render() {
    clear(view);
    const sc = PKI_SCENARIOS[key];
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; chain = []; result = null; diag = null; diagChecked = false; render(); } },
          Object.entries(PKI_SCENARIOS).map(([id, s]) => h('option', { value: id, selected: id === key }, s.title)))),
      h('p', { class: 'small', html: inline(sc.brief) }),
      h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' } },
        h('div', {}, h('h3', {}, 'Certificate pool'),
          sc.certs.filter((c) => !chain.includes(c.id)).map((c) => certCard(c, h('button', { class: 'btn sm', onclick: () => { chain.push(c.id); result = null; render(); } }, 'Add →'))),
          sc.certs.every((c) => chain.includes(c.id)) ? h('p', { class: 'small muted' }, 'All certificates are in the chain.') : null),
        h('div', {}, h('h3', {}, 'Chain (leaf → root)'),
          chain.length ? chain.map((id, i) => certCard(sc.certs.find((c) => c.id === id), [
            h('button', { class: 'btn sm', disabled: i === 0, title: 'Move up', onclick: () => { [chain[i - 1], chain[i]] = [chain[i], chain[i - 1]]; result = null; render(); } }, '↑'),
            h('button', { class: 'btn sm', disabled: i === chain.length - 1, title: 'Move down', onclick: () => { [chain[i + 1], chain[i]] = [chain[i], chain[i + 1]]; result = null; render(); } }, '↓'),
            h('button', { class: 'btn sm danger', title: 'Remove', onclick: () => { chain.splice(i, 1); result = null; render(); } }, '✕')]))
            : h('p', { class: 'small muted' }, 'Empty. Add the server (leaf) certificate first.'),
          h('button', { class: 'btn primary sm', style: { marginTop: '10px' }, onclick: validate }, 'Validate chain'))),
      result ? h('div', {},
        h('p', {}, h('span', { class: `badge ${result.valid ? 'good' : 'bad'}`, style: { fontSize: '.9rem' } }, result.valid ? '🔒 Connection trusted' : '⚠ Browser warning: not trusted')),
        h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Check', 'Result', 'Detail'].map((t) => h('th', {}, t)))),
          h('tbody', {}, result.checks.map((k) => h('tr', {}, h('td', {}, k.name), h('td', {}, h('span', { class: `badge ${k.pass ? 'good' : 'bad'}` }, k.pass ? 'pass' : 'fail')), h('td', { class: 'small' }, k.detail)))))) : null,
      result && sc.diagnosis ? h('div', { class: 'question' },
        h('div', { class: 'stem' }, sc.diagnosis.q),
        h('div', { class: 'choices' }, sc.diagnosis.choices.map((c, i) => h('label', { class: `choice ${diag === i ? 'selected' : ''} ${diagChecked ? (i === sc.diagnosis.answer ? 'correct' : diag === i ? 'incorrect' : '') : ''}` },
          h('input', { type: 'radio', name: `pki-${key}`, checked: diag === i, onchange: () => { diag = i; diagChecked = false; render(); } }), h('span', {}, c)))),
        h('button', { class: 'btn sm', style: { marginTop: '8px' }, disabled: diag === null, onclick: () => {
          diagChecked = true;
          if (diag === sc.diagnosis.answer) { flags[key] = true; ch.check(flags); log.ok(`Diagnosed: ${sc.title}`); } else log.err('Not quite — re-read the failed checks.');
          render();
        } }, 'Check diagnosis'),
        diagChecked ? h('div', { class: 'explain', html: inline(sc.diagnosis.why) }) : null) : null,
    );
  }

  function validate() {
    const sc = PKI_SCENARIOS[key];
    result = validateChain(sc, chain);
    log[result.valid ? 'ok' : 'info'](`Validate ${sc.host}: ${result.valid ? 'trusted' : `${result.checks.filter((k) => !k.pass).length} check(s) failed`}`);
    if (key === 'good' && result.valid) { flags.good = true; ch.check(flags); }
    render();
  }

  render();
  put(host, frame);
}
