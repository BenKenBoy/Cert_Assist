// KMS key-policy lab: edit a key policy (with insertable statements) and run access tests that
// explain how the key policy, IAM delegation and cross-account rules decide each request.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import { KMS_SCENARIOS as KS, KMS_SNIPPETS as KSN, runKms, KEY_ARN, ADMIN_ACTIONS, USER_ACTIONS } from './kms-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('AWS KMS — Key policy editor', 'KMS', 'Edit the policy, then Run access tests');
  const log = simLog();
  let key = KS[props.scenario] ? props.scenario : 'duties';
  let text = KS[key].start, parseError = null;
  const flags = {};
  const ch = challenges(Object.entries(KS).map(([id, s]) => ({ id, text: `Pass every test in "${s.title}".`, done: (f) => f[id] })), ctx, 'kms-policy');

  const view = h('div');
  const resultsEl = h('div');
  put(body, view, resultsEl, log.el, ch.el);

  function render() {
    clear(view);
    const s = KS[key];
    const ta = h('textarea', { spellcheck: false, style: { minHeight: '240px', fontFamily: 'var(--mono)', fontSize: '.8rem' }, oninput: (e) => { text = e.target.value; } });
    ta.value = text;
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; text = KS[key].start; clear(resultsEl); render(); } },
          Object.entries(KS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      h('details', { class: 'qa' }, h('summary', {}, 'Callers in this scenario'),
        h('div', { class: 'qa-body small' }, Object.values(s.callers).map((c) => h('div', { style: { marginBottom: '6px' } }, h('strong', {}, c.name), h('span', { class: 'mono' }, ` ${c.arn}`),
          c.identity ? h('pre', {}, JSON.stringify(c.identity, null, 2)) : h('div', { class: 'muted' }, 'No KMS permissions in IAM.'))))),
      h('details', { class: 'qa' }, h('summary', {}, 'Key administrator vs key user actions'),
        h('div', { class: 'qa-body small' }, h('p', {}, h('strong', {}, 'Administrators '), '(manage, never use): ', h('span', { class: 'mono' }, ADMIN_ACTIONS.join(', '))),
          h('p', {}, h('strong', {}, 'Users '), '(cryptographic use): ', h('span', { class: 'mono' }, USER_ACTIONS.join(', ')), ' — plus ', h('span', { class: 'mono' }, 'kms:CreateGrant'), ' when AWS services such as EBS or RDS need to use the key for them.'),
          h('p', { class: 'muted' }, `Key ARN: ${KEY_ARN}. Key policies use "Resource": "*" — it means "this key".`))),
      h('div', { class: 'row small', style: { margin: '8px 0' } }, 'Insert statement:', Object.entries(KSN).map(([id, sn]) => h('button', { class: `btn sm ${id === 'denyPrincipal' ? 'danger' : ''}`, onclick: () => insert(sn) }, sn.label))),
      h('label', { class: 'field' }, h('span', {}, `Key policy (key in account ${s.account})`), ta),
      h('div', { class: 'row' },
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn sm', onclick: () => { text = s.start; clear(resultsEl); render(); } }, 'Reset policy'),
        h('button', { class: 'btn primary', onclick: run }, 'Run access tests')),
      parseError ? h('p', { class: 'badge bad' }, `JSON error: ${parseError}`) : null,
    );
  }

  function insert(sn) {
    const s = KS[key];
    let doc;
    try { doc = JSON.parse(text); } catch (e) { parseError = e.message; render(); return; }
    doc.Statement = [...(Array.isArray(doc.Statement) ? doc.Statement : doc.Statement ? [doc.Statement] : []), sn.st()];
    text = JSON.stringify(doc, null, 2);
    parseError = null;
    log.info(`Inserted "${sn.label}" — review it before running`);
    render();
  }

  function run() {
    const s = KS[key];
    let doc;
    try { doc = JSON.parse(text); parseError = null; } catch (e) { parseError = e.message; render(); return; }
    render();
    const results = runKms(s, doc);
    const passed = results.filter((r) => r.pass).length;
    clear(resultsEl);
    put(resultsEl,
      h('p', {}, h('span', { class: `badge ${passed === results.length ? 'good' : 'warn'}` }, `${passed}/${results.length} tests passed`)),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Test', 'Expected', 'Result', 'Why'].map((c) => h('th', {}, c)))),
        h('tbody', {}, results.map((r) => h('tr', {}, h('td', {}, r.name), h('td', {}, r.expect ? 'allow' : 'deny'),
          h('td', {}, h('span', { class: `badge ${r.pass ? 'good' : 'bad'}` }, r.got ? 'allow' : 'deny')),
          h('td', { class: 'small' }, r.reason))))));
    log[passed === results.length ? 'ok' : 'info'](`${s.title}: ${passed}/${results.length}`);
    if (passed === results.length) { flags[key] = true; ch.check(flags); }
  }

  render();
  put(host, frame);
}
