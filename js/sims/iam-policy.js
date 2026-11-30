// IAM Policy Simulator: edit a policy, send a request, see Allow / Explicit Deny / Implicit Deny
// and which statements matched. Reusable by any cert that teaches policy evaluation.

import { h, clear, put } from '../core/dom.js';
import { simFrame, challenges } from './index.js';
import { evaluate } from './iam-eval.js';

const PRESETS = {
  'Read-only S3 bucket': {
    policy: {
      Version: '2012-10-17',
      Statement: [
        { Sid: 'ListBucket', Effect: 'Allow', Action: 's3:ListBucket', Resource: 'arn:aws:s3:::reports-bucket' },
        { Sid: 'ReadObjects', Effect: 'Allow', Action: 's3:GetObject', Resource: 'arn:aws:s3:::reports-bucket/*' },
      ],
    },
    request: { action: 's3:GetObject', resource: 'arn:aws:s3:::reports-bucket/2026/q3.csv', context: {} },
  },
  'Allow all EC2, deny terminate': {
    policy: {
      Version: '2012-10-17',
      Statement: [
        { Sid: 'Ec2Admin', Effect: 'Allow', Action: 'ec2:*', Resource: '*' },
        { Sid: 'NoTerminate', Effect: 'Deny', Action: 'ec2:TerminateInstances', Resource: '*' },
      ],
    },
    request: { action: 'ec2:TerminateInstances', resource: 'arn:aws:ec2:us-east-1:111122223333:instance/i-0abc', context: {} },
  },
  'Require HTTPS + office IP': {
    policy: {
      Version: '2012-10-17',
      Statement: [
        { Sid: 'FromOffice', Effect: 'Allow', Action: 's3:*', Resource: '*', Condition: { IpAddress: { 'aws:SourceIp': '203.0.113.0/24' } } },
        { Sid: 'DenyInsecure', Effect: 'Deny', Action: 's3:*', Resource: '*', Condition: { Bool: { 'aws:SecureTransport': 'false' } } },
      ],
    },
    request: { action: 's3:PutObject', resource: 'arn:aws:s3:::uploads/file.txt', context: { 'aws:SourceIp': '203.0.113.25', 'aws:SecureTransport': 'true' } },
  },
};

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('IAM Policy Simulator', 'IAM', 'Edit the JSON, then Evaluate');
  const presetNames = Object.keys(PRESETS);
  const start = PRESETS[props.preset] || PRESETS[presetNames[0]];

  const policyBox = h('textarea', { spellcheck: false, style: { minHeight: '220px', fontFamily: 'var(--mono)', fontSize: '.8rem' } });
  const action = h('input', { type: 'text', style: { width: '100%' } });
  const resource = h('input', { type: 'text', style: { width: '100%' } });
  const contextBox = h('textarea', { spellcheck: false, style: { minHeight: '60px', fontFamily: 'var(--mono)', fontSize: '.8rem' } });
  const result = h('div', { 'aria-live': 'polite' });

  const load = (p) => {
    policyBox.value = JSON.stringify(p.policy, null, 2);
    action.value = p.request.action;
    resource.value = p.request.resource;
    contextBox.value = JSON.stringify(p.request.context, null, 2);
    clear(result);
  };

  const ch = challenges([
    { id: 'allow', text: 'Produce an Allow decision.', done: (s) => s.decision === 'Allow' },
    { id: 'explicit', text: 'Show that an explicit Deny overrides an Allow (both match).', done: (s) => s.decision === 'ExplicitDeny' && s.matched?.some((m) => m.effect === 'Allow') },
    { id: 'implicit', text: 'Trigger an Implicit Deny (no statement matches).', done: (s) => s.decision === 'ImplicitDeny' },
    { id: 'cond', text: 'Get a different result by changing only the request context (a Condition).', done: (s) => s.condFlip },
  ], ctx, 'iam-policy');

  let lastByContext = null;
  const run = () => {
    clear(result);
    let policy, context;
    try { policy = JSON.parse(policyBox.value); } catch (e) { put(result, h('p', { class: 'badge bad' }, `Policy JSON error: ${e.message}`)); return; }
    try { context = contextBox.value.trim() ? JSON.parse(contextBox.value) : {}; } catch (e) { put(result, h('p', { class: 'badge bad' }, `Context JSON error: ${e.message}`)); return; }
    let out;
    try { out = evaluate([policy], { action: action.value.trim(), resource: resource.value.trim(), context }); }
    catch (e) { put(result, h('p', { class: 'badge warn' }, e.message)); return; }

    const sig = policyBox.value + action.value + resource.value;
    const condFlip = lastByContext && lastByContext.sig === sig && lastByContext.ctx !== contextBox.value && lastByContext.decision !== out.decision;
    lastByContext = { sig, ctx: contextBox.value, decision: out.decision };

    const cls = out.decision === 'Allow' ? 'good' : 'bad';
    const why = {
      Allow: 'At least one Allow statement matched and no Deny matched.',
      ExplicitDeny: 'A Deny statement matched. Explicit Deny always wins, regardless of any Allow.',
      ImplicitDeny: 'No statement matched this request. Everything not explicitly allowed is denied by default.',
    }[out.decision];
    put(result, 
      h('p', {}, h('span', { class: `badge ${cls}`, style: { fontSize: '.9rem' } }, out.decision), ' ', why),
      out.matched.length
        ? h('table', { class: 'data' }, h('thead', {}, h('tr', {}, h('th', {}, 'Statement'), h('th', {}, 'Effect'))),
            h('tbody', {}, out.matched.map((m) => h('tr', {}, h('td', {}, m.sid || `#${m.statement + 1}`), h('td', {}, m.effect)))))
        : null,
    );
    ch.check({ ...out, condFlip });
  };

  const presetSel = h('select', { onchange: (e) => load(PRESETS[e.target.value]) }, presetNames.map((n) => h('option', { value: n, selected: PRESETS[n] === start }, n)));

  put(body, 
    h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'), presetSel),
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px', marginTop: '10px' } },
      h('label', { class: 'field' }, h('span', {}, 'Identity policy (JSON)'), policyBox),
      h('div', {},
        h('label', { class: 'field' }, h('span', {}, 'Action'), action),
        h('label', { class: 'field' }, h('span', {}, 'Resource ARN'), resource),
        h('label', { class: 'field' }, h('span', {}, 'Request context (condition keys)'), contextBox),
        h('button', { class: 'btn primary', onclick: run }, 'Evaluate'))),
    result,
    ch.el,
  );
  load(start);
  put(host, frame);
}
