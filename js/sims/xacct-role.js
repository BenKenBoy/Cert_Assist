// IAM cross-account role builder: edit the trust policy, the role's permissions policy and the
// caller's identity policy, then run the access tests to see each AssumeRole decision step.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import { XACCT_SCENARIOS, parseDocs, runXacct } from './xacct-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('IAM — Cross-account role builder', 'IAM', 'Edit the JSON, then Run access tests');
  const log = simLog();
  let key = XACCT_SCENARIOS[props.scenario] ? props.scenario : 'dev';
  let texts = { ...XACCT_SCENARIOS[key].start };
  let tab = XACCT_SCENARIOS[key].tabs[0][0];
  let results = null, parseErrors = [];
  const flags = {};
  const ch = challenges([
    ...Object.entries(XACCT_SCENARIOS).map(([id, s]) => ({ id, text: `Pass every test in "${s.title}".`, done: (f) => f[id] })),
    { id: 'hint', text: 'Discover that trusting an account’s root ARN lets in anyone that account’s admins allow (try the starting dev policies).', done: (f) => f.hint },
  ], ctx, 'xacct-role');

  const view = h('div');
  put(body, view, log.el, ch.el);

  function render() {
    clear(view);
    const s = XACCT_SCENARIOS[key];
    const ta = h('textarea', { spellcheck: false, style: { minHeight: '230px', fontFamily: 'var(--mono)', fontSize: '.8rem' }, oninput: (e) => { texts[tab] = e.target.value; } });
    ta.value = texts[tab];
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; texts = { ...XACCT_SCENARIOS[key].start }; tab = XACCT_SCENARIOS[key].tabs[0][0]; results = null; render(); } },
          Object.entries(XACCT_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      h('p', { class: 'small mono' }, `Role: ${s.roleArn}`),
      h('div', { class: 'tabs' }, s.tabs.map(([id, label]) => h('button', { class: tab === id ? 'on' : '', onclick: () => { tab = id; render(); } }, label))),
      ta,
      h('div', { class: 'row', style: { marginTop: '8px' } },
        h('button', { class: 'btn primary', onclick: run }, 'Run access tests'),
        h('button', { class: 'btn sm', onclick: () => { texts[tab] = s.start[tab]; render(); } }, 'Reset this policy'),
        h('span', { class: 'small muted' }, 'Condition keys available: aws:MultiFactorAuthPresent (Bool), sts:ExternalId (StringEquals).')),
      parseErrors.length ? h('ul', { class: 'small', style: { color: 'var(--bad)' } }, parseErrors.map((e) => h('li', {}, e))) : null,
      results ? h('div', {},
        h('p', {}, h('span', { class: `badge ${results.every((r) => r.pass) ? 'good' : 'warn'}` }, `${results.filter((r) => r.pass).length}/${results.length} tests passed`)),
        h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Test', 'Expected', 'Result', 'Why'].map((c) => h('th', {}, c)))),
          h('tbody', {}, results.map((r) => h('tr', {},
            h('td', {}, r.name), h('td', {}, r.expect ? 'allowed' : 'denied'),
            h('td', {}, h('span', { class: `badge ${r.pass ? 'good' : 'bad'}` }, r.got ? 'allowed' : 'denied')),
            h('td', { class: 'small' }, r.steps ? h('ol', { style: { margin: 0, paddingLeft: '18px' } }, r.steps.map((st) => h('li', {}, h('span', { style: { color: st.pass ? 'var(--good)' : 'var(--bad)' } }, st.pass ? '✓ ' : '✗ '), `${st.label}: ${st.reason}`))) : r.detail)))))) : null,
    );
  }

  function run() {
    const s = XACCT_SCENARIOS[key];
    const p = parseDocs(texts);
    parseErrors = p.errors;
    if (parseErrors.length) { results = null; log.err('Fix the JSON errors first.'); render(); return; }
    results = runXacct(s, p.docs);
    const passed = results.filter((r) => r.pass).length;
    log[passed === results.length ? 'ok' : 'info'](`${s.title}: ${passed}/${results.length}`);
    if (key === 'dev' && results.find((r) => r.caller === 'bob')?.got) flags.hint = true;
    if (passed === results.length) flags[key] = true;
    ch.check(flags);
    render();
  }

  render();
  put(host, frame);
}
