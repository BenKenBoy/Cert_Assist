// AWS Organizations SCP designer: attach and write service control policies on an OU tree, then
// run access tests that show which level allowed or blocked each request.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as S from './scp-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('AWS Organizations — SCP designer', 'ORG', 'Select a node, edit its SCPs, then Run tests');
  const log = simLog();
  let key = S.SCP_SCENARIOS[props.scenario] ? props.scenario : 'regions';
  let state = S.emptyState();
  let selected = 'root';
  const flags = {};
  const ch = challenges(Object.entries(S.SCP_SCENARIOS).map(([id, s]) => ({ id, text: `Pass every test in "${s.title}".`, done: (f) => f[id] })), ctx, 'scp-lab');

  const head = h('div'), tree = h('div', { class: 'org-tree' }), editor = h('div', { class: 'org-editor' }), results = h('div');
  put(body, head, h('div', { class: 'org-wrap' }, tree, editor),
    h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn sm', onclick: () => { state = S.emptyState(); clear(results); paintTree(); paintEditor(); log.info('All SCPs reset to FullAWSAccess'); } }, 'Reset organization'), h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: () => run() }, 'Run access tests')),
    results, log.el, ch.el);

  function paintHead() {
    clear(head);
    const s = S.SCP_SCENARIOS[key];
    put(head,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; state = S.emptyState(); selected = 'root'; clear(results); paintHead(); paintTree(); paintEditor(); } },
          Object.entries(S.SCP_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      h('details', { class: 'qa' }, h('summary', {}, 'How SCPs are evaluated'), h('div', { class: 'qa-body small' }, h('ul', {},
        h('li', {}, 'An action is allowed in an account only if an SCP at **every** level from Root down to the account allows it. Detaching FullAWSAccess at a level turns that level into an allow list.'.replace(/\*\*/g, '')),
        h('li', {}, 'An explicit Deny at any level wins. SCPs never grant permissions — IAM policies must still allow the action.'),
        h('li', {}, 'SCPs restrict every principal in member accounts, including the account root user, but never the management account (or service-linked roles).')))));
  }

  function paintTree() {
    clear(tree);
    for (const [id, n] of Object.entries(S.ORG)) {
      const st = state[id];
      const hasCustom = st.text.trim() && st.text.trim() !== '{}';
      put(tree, h('button', { class: `org-node ${id === selected ? 'active' : ''} ${n.kind}`, style: { marginLeft: `${S.depth(id) * 18}px` }, onclick: () => { selected = id; paintTree(); paintEditor(); } },
        h('span', { class: 'org-icon', 'aria-hidden': 'true' }, n.kind === 'root' ? '⌂' : n.kind === 'ou' ? '▣' : '◉'),
        h('span', {}, n.name, n.id ? h('span', { class: 'muted small' }, ` ${n.id}`) : null),
        n.management ? h('span', { class: 'badge' }, 'management') : h('span', { class: 'org-chips' },
          st.full ? h('span', { class: 'badge' }, 'FullAWSAccess') : h('span', { class: 'badge warn' }, 'no FullAWSAccess'),
          hasCustom ? h('span', { class: 'badge good' }, 'custom SCP') : null)));
    }
  }

  function paintEditor() {
    clear(editor);
    const n = S.ORG[selected], st = state[selected];
    if (n.management) {
      put(editor, h('h3', {}, n.name), h('p', { class: 'small' }, 'Service control policies **never** affect the management account. Keep workloads out of it and tightly control who can sign in to it.'.replace(/\*\*/g, '')));
      return;
    }
    const ta = h('textarea', { spellcheck: false, placeholder: 'No custom SCP attached. Insert a statement or paste a policy.', style: { minHeight: '220px', fontFamily: 'var(--mono)', fontSize: '.78rem' }, oninput: (e) => { st.text = e.target.value; paintTree(); } });
    ta.value = st.text;
    put(editor,
      h('h3', {}, `${n.name} — attached SCPs`),
      h('label', { class: 'toggle small' }, h('input', { type: 'checkbox', checked: st.full, onchange: (e) => { st.full = e.target.checked; paintTree(); log.info(`FullAWSAccess ${st.full ? 'attached to' : 'detached from'} ${n.name}`); } }), 'FullAWSAccess (AWS managed)'),
      h('div', { class: 'row small', style: { margin: '6px 0' } }, 'Insert statement:', Object.entries(S.SCP_SNIPPETS).map(([id, sn]) => h('button', { class: 'btn sm', onclick: () => insert(sn) }, sn.label))),
      h('label', { class: 'field' }, h('span', {}, 'Custom SCP'), ta),
      h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => { st.text = ''; paintTree(); paintEditor(); } }, 'Detach custom SCP')));
  }

  function insert(sn) {
    const st = state[selected];
    let doc = { Version: '2012-10-17', Statement: [] };
    if (st.text.trim()) { try { doc = JSON.parse(st.text); } catch (e) { log.err(`Fix the JSON first: ${e.message}`); return; } }
    doc.Statement = [...(Array.isArray(doc.Statement) ? doc.Statement : doc.Statement ? [doc.Statement] : []), JSON.parse(JSON.stringify(sn.st))];
    st.text = JSON.stringify(doc, null, 2);
    log.info(`Inserted "${sn.label}" into ${S.ORG[selected].name} — review it before running`);
    paintTree(); paintEditor();
  }

  function run() {
    const s = S.SCP_SCENARIOS[key];
    let parsed;
    try { parsed = S.parseState(state); } catch (e) { log.err(`JSON error in ${e.message}`); return; }
    const r = S.runScp(s, parsed);
    const passed = r.filter((x) => x.pass).length, ok = passed === r.length;
    clear(results);
    put(results,
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${passed}/${r.length} tests passed`)),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Test', 'Expected', 'Result', 'Why'].map((c) => h('th', {}, c)))),
        h('tbody', {}, r.map((x) => h('tr', {}, h('td', {}, x.name, h('div', { class: 'small muted mono' }, `${x.action} · ${x.region}`)), h('td', {}, x.expect ? 'allow' : 'deny'),
          h('td', {}, h('span', { class: `badge ${x.pass ? 'good' : 'bad'}` }, x.got ? 'allow' : 'deny')), h('td', { class: 'small' }, x.reason))))));
    log[ok ? 'ok' : 'info'](`${s.title}: ${passed}/${r.length}`);
    if (ok) { flags[key] = true; ch.check(flags); }
  }

  paintHead(); paintTree(); paintEditor();
  put(host, frame);
}
