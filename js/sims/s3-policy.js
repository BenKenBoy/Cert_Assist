// S3 bucket-policy builder: write a bucket policy (with insertable snippets), toggle Block Public
// Access, and run access tests that explain each allow/deny decision.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import { S3P_SCENARIOS, SNIPPETS, runS3 } from './s3policy-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Amazon S3 — Bucket policy builder', 'S3', 'Edit the policy, then Run access tests');
  const log = simLog();
  let key = S3P_SCENARIOS[props.scenario] ? props.scenario : 'encrypt';
  let text = S3P_SCENARIOS[key].start, bpa = true, parseError = null;
  const flags = {};
  const ch = challenges(Object.entries(S3P_SCENARIOS).map(([id, s]) => ({ id, text: `Pass every test in "${s.title}".`, done: (f) => f[id] })), ctx, 's3-policy');

  const view = h('div');
  const resultsEl = h('div');
  put(body, view, resultsEl, log.el, ch.el);

  function render() {
    clear(view);
    const s = S3P_SCENARIOS[key];
    const ta = h('textarea', { spellcheck: false, style: { minHeight: '240px', fontFamily: 'var(--mono)', fontSize: '.8rem' }, oninput: (e) => { text = e.target.value; } });
    ta.value = text;
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; text = S3P_SCENARIOS[key].start; bpa = true; clear(resultsEl); render(); } },
          Object.entries(S3P_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      h('details', { class: 'qa' }, h('summary', {}, 'Callers in this scenario'),
        h('div', { class: 'qa-body small' }, Object.values(s.callers).map((c) => h('div', { style: { marginBottom: '6px' } }, h('strong', {}, c.name), c.arn ? h('span', { class: 'mono' }, ` ${c.arn}`) : null,
          c.identity ? h('pre', {}, JSON.stringify(c.identity, null, 2)) : h('div', { class: 'muted' }, c.type === 'Service' ? `Service principal ${c.service} — no identity policy.` : 'No AWS credentials.'))))),
      h('div', { class: 'row small', style: { margin: '8px 0' } }, 'Insert statement:', Object.entries(SNIPPETS).map(([id, sn]) => h('button', { class: `btn sm ${id === 'publicRead' ? 'danger' : ''}`, onclick: () => insert(sn) }, sn.label))),
      h('label', { class: 'field' }, h('span', {}, `Bucket policy for ${s.bucket}`), ta),
      h('div', { class: 'row' },
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: bpa, onchange: (e) => { bpa = e.target.checked; log.info(`Block Public Access ${bpa ? 'ON' : 'OFF'}`); } }), 'Block Public Access (bucket settings)'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn sm', onclick: () => { text = s.start; clear(resultsEl); render(); } }, 'Reset policy'),
        h('button', { class: 'btn primary', onclick: run }, 'Run access tests')),
      parseError ? h('p', { class: 'badge bad' }, `JSON error: ${parseError}`) : null,
    );
  }

  function insert(sn) {
    const s = S3P_SCENARIOS[key];
    let doc;
    try { doc = JSON.parse(text); } catch (e) { parseError = e.message; render(); return; }
    doc.Statement = [...(Array.isArray(doc.Statement) ? doc.Statement : doc.Statement ? [doc.Statement] : []), sn.st(s.bucket)];
    text = JSON.stringify(doc, null, 2);
    parseError = null;
    log.info(`Inserted "${sn.label}" — review it before running`);
    render();
  }

  function run() {
    const s = S3P_SCENARIOS[key];
    let doc;
    try { doc = JSON.parse(text); parseError = null; } catch (e) { parseError = e.message; render(); return; }
    render();
    const { rejected, results } = runS3(s, doc, bpa);
    const passed = results.filter((r) => r.pass).length;
    clear(resultsEl);
    put(resultsEl,
      rejected ? h('div', { class: 'callout warning' }, h('div', { class: 'callout-title' }, 'PutBucketPolicy rejected'), 'Block Public Access refuses this policy because it grants public access, so the bucket has no policy applied.') : null,
      h('p', {}, h('span', { class: `badge ${passed === results.length ? 'good' : 'warn'}` }, `${passed}/${results.length} tests passed`)),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Test', 'Expected', 'Result', 'Why'].map((c) => h('th', {}, c)))),
        h('tbody', {}, results.map((r) => h('tr', {}, h('td', {}, r.name), h('td', {}, r.kind === 'notPublic' ? 'yes' : r.expect ? 'allow' : 'deny'),
          h('td', {}, h('span', { class: `badge ${r.pass ? 'good' : 'bad'}` }, r.kind === 'notPublic' ? (r.got ? 'yes' : 'no') : r.got ? 'allow' : 'deny')),
          h('td', { class: 'small' }, r.reason))))));
    log[passed === results.length ? 'ok' : 'info'](`${s.title}: ${passed}/${results.length}`);
    if (passed === results.length) { flags[key] = true; ch.check(flags); }
  }

  render();
  put(host, frame);
}
