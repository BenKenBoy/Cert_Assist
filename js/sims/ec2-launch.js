// EC2 launch wizard: configure an instance like the console's "Launch an instance" page,
// then launch it against a scenario and see which requirements you met.

import { h, clear, put } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as E from './ec2-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Launch an instance', 'EC2', 'Simulated console — nothing is launched');
  const log = simLog();
  let scenario = E.SCENARIOS[props.scenario] ? props.scenario : 'web';
  let c = E.defaultConfig();
  const flags = {};
  const ch = challenges(Object.entries(E.SCENARIOS).map(([id, s]) => ({ id, text: `Launch the "${s.title}" with every requirement met.`, done: (f) => f[id] })), ctx, 'ec2-launch');

  const form = h('div');
  const side = h('div');
  const results = h('div');
  put(body,
    h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
      h('select', { onchange: (e) => { scenario = e.target.value; c = E.defaultConfig(); clear(results); render(); } },
        Object.entries(E.SCENARIOS).map(([id, s]) => h('option', { value: id, selected: id === scenario }, s.title)))),
    h('div', { class: 'callout note', style: { marginTop: '8px' } }, h('div', { class: 'callout-title' }, 'Requirements'), h('div', { class: 'brief small' })),
    h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(220px, 1fr)', gap: '16px', alignItems: 'start' } }, form, side),
    results, log.el, ch.el);

  const section = (title, ...kids) => h('div', { class: 'card' }, h('h3', {}, title), ...kids);
  const set = (k) => (e) => { c[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? +e.target.value : e.target.value; render(); };
  const select = (k, opts) => h('select', { onchange: set(k), style: { maxWidth: '100%' } }, opts.map(([v, l]) => h('option', { value: v, selected: String(c[k]) === String(v) }, l)));

  function render() {
    body.querySelector('.brief').textContent = E.SCENARIOS[scenario].brief;
    clear(form);
    const t = E.typeOf(c.type);
    put(form,
      section('Name and tags', h('input', { type: 'text', value: c.name, placeholder: 'e.g. web-prod-1', style: { width: '100%' }, onchange: (e) => { c.name = e.target.value; } })),
      section('Application and OS image (AMI)', select('ami', E.AMIS.map((a) => [a.id, `${a.name} (${a.arch.join(', ')})`]))),
      section('Instance type', select('type', E.INSTANCE_TYPES.map((x) => [x.id, `${x.id} — ${x.vcpu} vCPU, ${x.mem} GiB · ${x.family} · ${x.arch}`])), h('p', { class: 'small muted' }, t.note)),
      section('Key pair (login)', select('keyPair', [['new-key', 'Create/choose a key pair (SSH/RDP)'], ['none', 'Proceed without a key pair (use Session Manager)']])),
      section('Network settings',
        h('div', { class: 'row small' }, 'Subnet', select('subnet', [['public', 'public-a (route to IGW)'], ['private', 'private-a (route to NAT)']]),
          h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: c.publicIp, onchange: set('publicIp') }), 'Auto-assign public IP')),
        h('div', { class: 'small', style: { marginTop: '8px' } }, 'Security group inbound rules:'),
        E.INBOUND_RULES.map((r) => h('label', { class: 'toggle small', style: { display: 'flex' } },
          h('input', { type: 'checkbox', checked: c.rules.includes(r.id), onchange: (e) => { c.rules = e.target.checked ? [...c.rules, r.id] : c.rules.filter((x) => x !== r.id); render(); } }), r.label))),
      section('Configure storage',
        h('div', { class: 'row small' }, h('input', { type: 'number', min: 1, value: c.volumeSize, style: { width: '80px' }, oninput: (e) => { c.volumeSize = +e.target.value || 0; } }), 'GiB',
          select('volumeType', [['gp3', 'gp3 (SSD)'], ['gp2', 'gp2 (SSD)'], ['io2', 'io2 (provisioned IOPS)'], ['st1', 'st1 (HDD)']]),
          h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: c.encrypted, onchange: set('encrypted') }), 'Encrypted'))),
      section('Advanced details',
        h('label', { class: 'field' }, h('span', {}, 'IAM instance profile'), select('role', E.ROLES.map((r) => [r.id, r.label]))),
        h('label', { class: 'field' }, h('span', {}, 'Metadata version'), select('imdsv2', [['false', 'V1 and V2 (token optional)'], ['true', 'V2 only (token required)']])),
        h('label', { class: 'field' }, h('span', {}, 'Purchasing option'), select('purchase', [['on-demand', 'On-Demand'], ['spot', 'Spot Instances']])),
        h('label', { class: 'field' }, h('span', {}, 'Placement group'), select('placement', [['none', 'None'], ['cluster', 'Cluster'], ['spread', 'Spread'], ['partition', 'Partition']])),
        h('label', { class: 'field' }, h('span', {}, 'User data (runs at first boot)'), h('textarea', { placeholder: '#!/bin/bash\ndnf -y update', onchange: (e) => { c.userData = e.target.value; } }, c.userData))),
    );
    // Selects deliver strings; normalise booleans.
    c.imdsv2 = c.imdsv2 === true || c.imdsv2 === 'true';

    clear(side);
    const errs = E.launchErrors(c), warns = E.launchWarnings(c);
    put(side, h('div', { class: 'card', style: { position: 'sticky', top: '70px' } },
      h('h3', {}, 'Summary'),
      h('div', { class: 'small' }, `${E.amiOf(c.ami).name} · ${c.type}`), h('div', { class: 'small' }, `${c.volumeSize} GiB ${c.volumeType}${c.encrypted ? ' (encrypted)' : ''} · ${c.purchase}`),
      errs.length ? h('ul', { class: 'small', style: { color: 'var(--bad)' } }, errs.map((e) => h('li', {}, e))) : null,
      warns.length ? h('ul', { class: 'small', style: { color: 'var(--warn)' } }, warns.map((w) => h('li', {}, w))) : null,
      h('button', { class: 'btn primary', style: { width: '100%', justifyContent: 'center' }, onclick: launch }, 'Launch instance')));
  }

  function launch() {
    render(); // refresh the summary with any edits that didn't trigger a re-render
    const g = E.grade(c, scenario);
    clear(results);
    if (g.errors.length) { g.errors.forEach((e) => log.err(`RunInstances failed: ${e}`)); put(results, h('p', {}, h('span', { class: 'badge bad' }, 'Launch failed — see errors in the summary'))); return; }
    const met = g.results.filter((r) => r.pass).length;
    log[g.passed ? 'ok' : 'info'](`RunInstances ${c.type} (${c.purchase}) — ${met}/${g.results.length} requirements met`);
    put(results,
      h('p', {}, h('span', { class: `badge ${g.passed ? 'good' : 'warn'}` }, `${met}/${g.results.length} requirements met`)),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Requirement', 'Result', 'Hint'].map((x) => h('th', {}, x)))),
        h('tbody', {}, g.results.map((r) => h('tr', {}, h('td', {}, r.label), h('td', {}, h('span', { class: `badge ${r.pass ? 'good' : 'bad'}` }, r.pass ? 'met' : 'not met')), h('td', { class: 'small muted' }, r.pass ? '' : r.hint))))));
    if (g.passed) { flags[scenario] = true; ch.check(flags); }
  }

  render();
  put(host, frame);
}
