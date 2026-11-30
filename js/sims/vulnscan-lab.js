// Security+ vulnerability-scan triage lab: review each scanner finding with its asset context,
// confirm true or false positive, assign a priority under the organisation's policy and choose a
// response. Feedback explains how context changes priority.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import { FINDINGS, ASSETS, RESPONSES, POLICY, gradeFinding, triageSummary, triageFlags } from './vulnscan-model.js';

const sevClass = (c) => (c >= 9 ? 'bad' : c >= 7 ? 'warn' : c >= 4 ? '' : 'good');
const sevLabel = (c) => (c >= 9 ? 'Critical' : c >= 7 ? 'High' : c >= 4 ? 'Medium' : 'Low');

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Vulnerability scan triage — weekly report', 'VULN', 'Hosts and findings are fictitious', 'generic');
  const log = simLog();
  const answers = {}, drafts = {};
  let current = FINDINGS[0].id;
  const ch = challenges([
    { id: 'fps', text: 'Identify both false positives without dismissing a real finding.', done: (f) => f.fps },
    { id: 'p1', text: 'Assign P1 to exactly the findings that need it.', done: (f) => f.p1 },
    { id: 'overall', text: 'Score at least 80% across verdicts, priorities and responses.', done: (f) => f.overall },
  ], ctx, 'vulnscan-lab');

  const list = h('div', { class: 'mail-list' }), pane = h('div', { class: 'mail-pane' }), score = h('div');
  put(body,
    h('p', { class: 'small', html: inline('The scanner sorted findings by **CVSS base score**. Your job is to turn scores into **risk**: confirm each finding, weigh exposure, exploitation and asset value, then assign a priority and response under the policy below.') }),
    h('details', { class: 'qa' }, h('summary', {}, 'Remediation policy'), h('div', { class: 'qa-body' },
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Priority', 'Meaning', 'Remediate within'].map((c) => h('th', {}, c)))), h('tbody', {}, POLICY.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))))),
      h('p', { class: 'small muted' }, 'Exceptions must be documented, approved by the risk owner and time-limited. Rescan after every fix to validate it.'))),
    h('div', { class: 'mail-wrap' }, list, pane), score, log.el, ch.el,
    h('div', { class: 'row' }, h('span', { class: 'spacer' }), h('button', { class: 'btn sm', onclick: () => { for (const o of [answers, drafts]) for (const k of Object.keys(o)) delete o[k]; log.info('Triage reset'); renderAll(); } }, 'Reset triage')));

  const draft = (id) => (drafts[id] ||= { verdict: null, priority: null, response: null });

  function renderList() {
    clear(list);
    for (const f of FINDINGS) {
      const a = answers[f.id], g = a && gradeFinding(f, a);
      put(list, h('button', { class: `mail-item ${f.id === current ? 'active' : ''}`, onclick: () => { current = f.id; renderAll(); } },
        h('div', { class: 'mail-item-top' }, h('strong', { class: 'mail-from' }, `${f.id} · ${f.host}`),
          a ? h('span', { class: `badge ${g.score === 3 ? 'good' : g.score === 2 ? 'warn' : 'bad'}` }, `${g.score}/3`) : h('span', { class: `badge ${sevClass(f.cvss)}` }, f.cvss.toFixed(1))),
        h('div', { class: 'small' }, f.name)));
    }
  }

  function renderPane() {
    clear(pane);
    const f = FINDINGS.find((x) => x.id === current), A = ASSETS[f.host], a = answers[f.id];
    put(pane,
      h('div', { class: 'mail-head' },
        h('div', { class: 'mail-subject' }, f.name),
        h('div', { class: 'row small' }, h('span', { class: `badge ${sevClass(f.cvss)}` }, `CVSS ${f.cvss.toFixed(1)} · ${sevLabel(f.cvss)}`), h('span', { class: 'mono' }, `${f.id} on ${f.host}`))),
      h('table', { class: 'data small' }, h('tbody', {},
        [['Asset', A.role], ['Exposure', A.exposure], ['Data / function', A.data], ['Business criticality', A.criticality],
          ['Exploitation', f.exploit], ['How it was detected', f.detection], ['Fix', f.patch]].map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v))))),
      a ? feedback(f, a) : form(f, draft(f.id)));
  }

  function form(f, d) {
    const prio = h('select', { disabled: d.verdict === 'fp', onchange: (e) => { d.priority = e.target.value; } },
      h('option', { value: '' }, 'Choose…'), POLICY.map(([p, m]) => h('option', { value: p, selected: d.priority === p }, `${p} — ${m}`)));
    return h('div', { class: 'card' }, h('strong', {}, 'Your triage'),
      h('div', { class: 'row small', style: { marginTop: '6px' } }, 'Finding is:',
        h('label', {}, h('input', { type: 'radio', name: `vv-${f.id}`, checked: d.verdict === 'tp', onchange: () => { d.verdict = 'tp'; prio.disabled = false; } }), ' True positive'),
        h('label', {}, h('input', { type: 'radio', name: `vv-${f.id}`, checked: d.verdict === 'fp', onchange: () => { d.verdict = 'fp'; prio.disabled = true; } }), ' False positive')),
      h('div', { class: 'row small', style: { marginTop: '6px' } }, 'Priority:', prio, h('span', { class: 'muted' }, '(not needed for a false positive)')),
      h('div', { class: 'small', style: { marginTop: '6px' } }, h('div', { class: 'muted' }, 'Response:'),
        Object.entries(RESPONSES).map(([id, label]) => h('div', {}, h('label', {}, h('input', { type: 'radio', name: `vr-${f.id}`, checked: d.response === id, onchange: () => { d.response = id; } }), ` ${label}`)))),
      h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn primary', onclick: () => {
        if (!d.verdict || !d.response || (d.verdict === 'tp' && !d.priority)) { log.err('Choose a verdict, a priority (for true positives) and a response.'); return; }
        answers[f.id] = { ...d };
        const g = gradeFinding(f, answers[f.id]);
        log[g.score === 3 ? 'ok' : 'info'](`${f.id} ${f.host}: ${g.score}/3`);
        ch.check(triageFlags(answers));
        renderAll();
      } }, 'Submit triage')));
  }

  function feedback(f, a) {
    const g = gradeFinding(f, a), ans = f.answer;
    const line = (label, ok, mine, right) => h('div', {}, h('span', { class: `badge ${ok ? 'good' : 'bad'}` }, ok ? '✓' : '✗'), ` ${label}: ${mine}`, ok ? null : h('span', { class: 'muted' }, ` — expected ${right}`));
    return h('div', { class: `callout ${g.score === 3 ? 'tip' : 'note'}` },
      h('div', { class: 'callout-title' }, `${g.score}/3 — ${ans.verdict === 'fp' ? 'False positive' : `True positive, ${ans.priority}`}`),
      h('div', { class: 'small' },
        line('Verdict', g.verdictOk, a.verdict === 'tp' ? 'true positive' : 'false positive', ans.verdict === 'tp' ? 'true positive' : 'false positive'),
        ans.verdict === 'tp' ? line('Priority', g.priorityOk, a.priority || '—', ans.priority) : null,
        line('Response', g.responseOk, RESPONSES[a.response], RESPONSES[ans.response])),
      h('p', { html: inline(f.explain) }));
  }

  function renderScore() {
    const s = triageSummary(answers);
    clear(score);
    if (!s.done) return;
    put(score, h('div', { class: 'row small', style: { margin: '8px 0' } },
      h('span', { class: 'badge' }, `${s.done}/${s.total} triaged`),
      h('span', { class: `badge ${s.score / s.max >= 0.8 ? 'good' : 'warn'}` }, `Score ${s.score}/${s.max}`),
      h('span', { class: `badge ${s.fpFound === s.fpTotal && !s.tpMarkedFp ? 'good' : 'warn'}` }, `False positives ${s.fpFound}/${s.fpTotal}${s.tpMarkedFp ? ` · ${s.tpMarkedFp} real finding(s) dismissed` : ''}`),
      h('span', { class: `badge ${s.p1Found === s.p1Total && !s.p1Extra ? 'good' : 'warn'}` }, `P1 found ${s.p1Found}/${s.p1Total}${s.p1Extra ? ` · ${s.p1Extra} over-prioritised` : ''}`)));
  }

  function renderAll() { renderList(); renderPane(); renderScore(); }
  renderAll();
  put(host, frame);
}
