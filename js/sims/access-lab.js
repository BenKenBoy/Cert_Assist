// Security+ access-control lab: design an RBAC permission matrix (least privilege, separation of
// duties), write ABAC rules from subject/resource/environment attributes, and identify which
// access-control model a scenario describes.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as A from './access-model.js';

const PARTS = { rbac: 'Part 1 — RBAC permission matrix', abac: 'Part 2 — ABAC policy rules', models: 'Part 3 — Which model is it?' };

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Access control — Riverside Clinic records system', 'IAM', 'The clinic and people are fictitious', 'generic');
  const log = simLog();
  let part = PARTS[props.part] ? props.part : 'rbac';
  const matrix = A.emptyMatrix();
  let rules = A.startRules();
  const modelAnswers = {};
  const flags = {};
  const ch = challenges([
    { id: 'rbac', text: 'Build an RBAC matrix that passes every request with least privilege and separation of duties.', done: (f) => f.rbac },
    { id: 'abac', text: 'Write ABAC rules that make every request decision correct.', done: (f) => f.abac },
    { id: 'models', text: 'Identify the access-control model in all seven scenarios.', done: (f) => f.models },
  ], ctx, 'access-lab');

  const head = h('div'), view = h('div'), out = h('div');
  put(body, head, view, out, log.el, ch.el);

  function paintHead() {
    clear(head);
    put(head, h('div', { class: 'row' }, Object.entries(PARTS).map(([id, label]) => h('button', { class: `btn sm ${id === part ? 'primary' : ''}`, onclick: () => { part = id; clear(out); paintHead(); paint(); } }, label))));
  }

  function paint() {
    clear(view);
    if (part === 'rbac') paintRbac();
    if (part === 'abac') paintAbac();
    if (part === 'models') paintModels();
  }

  // ---------- RBAC
  function paintRbac() {
    put(view,
      h('p', { class: 'small', html: inline('Grant each role exactly the permissions its job needs. Users get permissions **only through their role**. Refunds need **separation of duties**: the person who issues one must not be able to approve it.') }),
      h('div', { class: 'card', style: { overflowX: 'auto' } }, h('table', { class: 'data rbac' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Role'), Object.values(A.PERMS).map((p) => h('th', { class: 'small' }, p)))),
        h('tbody', {}, Object.entries(A.ROLES).map(([r, label]) => h('tr', {},
          h('th', {}, label, h('div', { class: 'small muted', style: { fontWeight: 400 } }, A.JOBS[r])),
          Object.entries(A.PERMS).map(([p, pl]) => h('td', { style: { textAlign: 'center' } }, h('input', { type: 'checkbox', 'aria-label': `${label}: ${pl}`, checked: matrix[r].has(p), onchange: (e) => { e.target.checked ? matrix[r].add(p) : matrix[r].delete(p); } })))))))),
      h('div', { class: 'row' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: runRbac }, 'Check access')));
  }
  function runRbac() {
    const g = A.gradeRbac(matrix);
    const all = [...g.tests.map((t) => t.pass), ...g.checks.map((c) => c.pass)];
    const ok = all.every(Boolean);
    clear(out);
    put(out,
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${all.filter(Boolean).length}/${all.length} checks passed`)),
      h('table', { class: 'data' }, h('tbody', {},
        g.checks.map((c) => h('tr', {}, h('td', {}, h('strong', {}, c.name)), h('td', {}, h('span', { class: `badge ${c.pass ? 'good' : 'bad'}` }, c.pass ? 'pass' : 'fail')), h('td', { class: 'small' }, c.detail))),
        g.tests.map((t) => h('tr', {}, h('td', {}, t.name), h('td', {}, h('span', { class: `badge ${t.pass ? 'good' : 'bad'}` }, t.got ? 'allowed' : 'denied')), h('td', { class: 'small' }, `Expected ${t.expect ? 'allow' : 'deny'}.`))))));
    log[ok ? 'ok' : 'info'](`RBAC: ${all.filter(Boolean).length}/${all.length}`);
    if (ok) { flags.rbac = true; ch.check(flags); }
  }

  // ---------- ABAC
  function paintAbac() {
    const box = (set, key, label) => h('label', { class: 'abac-opt' }, h('input', { type: 'checkbox', checked: set.has(key), onchange: (e) => { e.target.checked ? set.add(key) : set.delete(key); } }), ' ', label);
    put(view,
      h('p', { class: 'small', html: inline('RBAC alone can’t say “only **your department’s** patients, only **on shift**, only from a **managed device**”. Write attribute-based rules. Evaluation is **default deny**, and a matching **deny** rule overrides any allow. All conditions in a rule must be true.') }),
      h('details', { class: 'qa' }, h('summary', {}, 'People and their attributes'), h('div', { class: 'qa-body small' }, h('ul', {},
        h('li', {}, 'Dr. Patel — Physician, Cardiology, day shift (07:00–19:00)'),
        h('li', {}, 'Nurse Lee — Nurse, Oncology, night shift (19:00–07:00)'),
        h('li', {}, 'Dr. Okafor — Physician, Emergency, night shift'),
        h('li', {}, 'Sam — Billing clerk, Billing, day shift')))),
      rules.map((r, i) => h('div', { class: 'card abac-rule' },
        h('div', { class: 'row' }, h('strong', {}, `Rule ${i + 1}`),
          h('select', { onchange: (e) => { r.effect = e.target.value; } }, h('option', { value: 'allow', selected: r.effect === 'allow' }, 'Allow'), h('option', { value: 'deny', selected: r.effect === 'deny' }, 'Deny')),
          h('span', { class: 'spacer' }), h('button', { class: 'btn sm danger', onclick: () => { rules.splice(i, 1); paint(); } }, 'Delete rule')),
        h('div', { class: 'abac-grid small' },
          h('div', {}, h('div', { class: 'muted' }, 'Subject role is any of'), Object.entries(A.ABAC_ROLES).map(([k, l]) => box(r.roles, k, l))),
          h('div', {}, h('div', { class: 'muted' }, 'Action is any of'), Object.entries(A.ABAC_ACTIONS).map(([k, l]) => box(r.actions, k, l))),
          h('div', {}, h('div', { class: 'muted' }, 'Only when ALL of these are true'), Object.entries(A.CONDITIONS).map(([k, l]) => box(r.conds, k, h('span', { class: 'mono' }, l))))))),
      h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: () => { rules.push({ effect: 'allow', roles: new Set(), actions: new Set(), conds: new Set() }); paint(); } }, '+ Add rule'),
        h('button', { class: 'btn sm', onclick: () => { rules = A.startRules(); clear(out); paint(); } }, 'Reset rules'),
        h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: runAbac }, 'Evaluate requests')));
  }
  function runAbac() {
    const r = A.gradeAbac(rules);
    const passed = r.filter((x) => x.pass).length, ok = passed === r.length;
    clear(out);
    put(out,
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${passed}/${r.length} decisions correct`)),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Request', 'Expected', 'Decision', 'Why'].map((c) => h('th', {}, c)))),
        h('tbody', {}, r.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, x.expect ? 'allow' : 'deny'), h('td', {}, h('span', { class: `badge ${x.pass ? 'good' : 'bad'}` }, x.got ? 'allow' : 'deny')), h('td', { class: 'small' }, x.reason))))));
    log[ok ? 'ok' : 'info'](`ABAC: ${passed}/${r.length}`);
    if (ok) { flags.abac = true; ch.check(flags); }
  }

  // ---------- Models
  function paintModels() {
    put(view,
      h('p', { class: 'small' }, 'Choose the access-control model or principle each scenario describes.'),
      h('ol', { class: 'model-list' }, A.MODEL_ITEMS.map((m) => h('li', {}, h('div', {}, m.text),
        h('select', { 'aria-label': `Model for scenario ${m.id.slice(1)}`, onchange: (e) => { modelAnswers[m.id] = e.target.value; } },
          h('option', { value: '' }, 'Choose…'), Object.entries(A.MODELS).map(([k, l]) => h('option', { value: k, selected: modelAnswers[m.id] === k }, l)))))),
      h('div', { class: 'row' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: runModels }, 'Check answers')));
  }
  function runModels() {
    const r = A.gradeModels(modelAnswers);
    const passed = r.filter((x) => x.pass).length, ok = passed === r.length;
    clear(out);
    put(out,
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${passed}/${r.length} correct`)),
      h('table', { class: 'data' }, h('tbody', {}, r.map((x, i) => h('tr', {}, h('td', {}, `${i + 1}`), h('td', {}, h('span', { class: `badge ${x.pass ? 'good' : 'bad'}` }, x.got ? A.MODELS[x.got] : 'no answer')),
        h('td', { class: 'small', html: inline(`${x.pass ? '' : `Answer: ${x.accept.map((k) => A.MODELS[k]).join(' or ')}. `}${x.why}`) }))))));
    log[ok ? 'ok' : 'info'](`Models: ${passed}/${r.length}`);
    if (ok) { flags.models = true; ch.check(flags); }
  }

  paintHead(); paint();
  put(host, frame);
}
