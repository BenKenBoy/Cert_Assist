// Firewall ACL lab — performance-based-question style. Edit ordered rules until every
// requirement in the scenario passes. Teaches first-match ordering, implicit deny and least privilege.

import { h, clear, put } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as FW from './firewall-model.js';

const SCENARIOS = {
  dmz: {
    name: 'Inbound: DMZ web server',
    brief: 'Web server **10.0.1.10** in the DMZ. Admin workstations live in **10.0.50.0/24**. Threat intel flags **203.0.113.66** as malicious. Publish HTTPS only, allow SSH only from admins, block the malicious host entirely, deny everything else.',
    start: [
      { action: 'allow', proto: 'tcp', src: 'any', dst: '10.0.1.10', port: 'any' },
      { action: 'deny', proto: 'any', src: '203.0.113.66', dst: 'any', port: 'any' },
      { action: 'allow', proto: 'tcp', src: '10.0.50.0/24', dst: '10.0.1.10', port: '22' },
    ],
    tests: [
      { name: 'Internet client → web server HTTPS', packet: { proto: 'tcp', src: '198.51.100.7', dst: '10.0.1.10', port: 443 }, expect: 'allow' },
      { name: 'Internet client → web server HTTP (cleartext)', packet: { proto: 'tcp', src: '198.51.100.7', dst: '10.0.1.10', port: 80 }, expect: 'deny' },
      { name: 'Admin workstation → web server SSH', packet: { proto: 'tcp', src: '10.0.50.20', dst: '10.0.1.10', port: 22 }, expect: 'allow' },
      { name: 'Internet client → web server SSH', packet: { proto: 'tcp', src: '198.51.100.7', dst: '10.0.1.10', port: 22 }, expect: 'deny' },
      { name: 'Malicious host → web server HTTPS', packet: { proto: 'tcp', src: '203.0.113.66', dst: '10.0.1.10', port: 443 }, expect: 'deny' },
      { name: 'Internet client → internal file server SMB', packet: { proto: 'tcp', src: '198.51.100.7', dst: '10.0.2.15', port: 445 }, expect: 'deny' },
    ],
  },
  egress: {
    name: 'Outbound: workstation egress filtering',
    brief: 'Workstations are **10.0.2.0/24**; the internal DNS resolver is **10.0.0.53**. Workstations may browse the web over HTTPS and query DNS only via the internal resolver (UDP 53). Everything else outbound is denied — this stops malware calling home over odd ports and DNS tunnelling to outside resolvers.',
    start: [{ action: 'allow', proto: 'any', src: 'any', dst: 'any', port: 'any' }],
    tests: [
      { name: 'Workstation → website HTTPS', packet: { proto: 'tcp', src: '10.0.2.30', dst: '93.184.216.34', port: 443 }, expect: 'allow' },
      { name: 'Workstation → internal DNS', packet: { proto: 'udp', src: '10.0.2.30', dst: '10.0.0.53', port: 53 }, expect: 'allow' },
      { name: 'Workstation → external DNS 8.8.8.8', packet: { proto: 'udp', src: '10.0.2.30', dst: '8.8.8.8', port: 53 }, expect: 'deny' },
      { name: 'Workstation → IRC C2 server port 6667', packet: { proto: 'tcp', src: '10.0.2.30', dst: '198.51.100.99', port: 6667 }, expect: 'deny' },
      { name: 'Workstation → website HTTP', packet: { proto: 'tcp', src: '10.0.2.30', dst: '93.184.216.34', port: 80 }, expect: 'deny' },
      { name: 'Guest Wi-Fi 10.0.9.5 → website HTTPS', packet: { proto: 'tcp', src: '10.0.9.5', dst: '93.184.216.34', port: 443 }, expect: 'deny' },
    ],
  },
};

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Firewall ACL Lab', 'ACL', 'First match wins · implicit deny at the end', 'generic');
  const log = simLog();
  let key = SCENARIOS[props.scenario] ? props.scenario : 'dmz';
  let rules = structuredClone(SCENARIOS[key].start);
  const flags = {};
  const ch = challenges([
    { id: 'dmz', text: 'Make every DMZ scenario requirement pass.', done: (s) => s.dmz },
    { id: 'egress', text: 'Make every egress scenario requirement pass.', done: (s) => s.egress },
    { id: 'lean', text: 'Pass a scenario with no shadowed (unreachable) rules.', done: (s) => s.lean },
  ], ctx, 'firewall-acl');

  const view = h('div');
  put(body, view, log.el, ch.el);

  function render() {
    clear(view);
    const sc = SCENARIOS[key];
    const sel = (opts, val, on) => h('select', { onchange: (e) => { on(e.target.value); render(); } }, opts.map((o) => h('option', { selected: o === val }, o)));
    // Text edits update the model and the status badges only — a full re-render on blur would
    // destroy a button the learner is in the middle of clicking.
    const inp = (val, on, w = '120px') => h('input', { type: 'text', value: val, style: { width: w, fontFamily: 'var(--mono)', fontSize: '.8rem' }, onchange: (e) => { on(e.target.value.trim()); paintFlags(); } });
    const flagCells = [];
    const paintFlags = () => {
      const sh = FW.shadowed(rules);
      flagCells.forEach((td, i) => {
        const errs = FW.validateRule(rules[i]);
        td.parentElement.title = errs.join(' ');
        td.replaceChildren(String(i + 1),
          sh[i] ? h('span', { class: 'badge warn', style: { marginLeft: '4px' }, title: 'An earlier rule already matches everything this rule matches.' }, 'shadowed') : '',
          errs.length ? h('span', { class: 'badge bad', style: { marginLeft: '4px' } }, 'invalid') : '');
      });
    };

    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; rules = structuredClone(SCENARIOS[key].start); log.info(`Loaded scenario: ${SCENARIOS[key].name}`); render(); } },
          Object.entries(SCENARIOS).map(([k, s]) => h('option', { value: k, selected: k === key }, s.name)))),
      h('p', { class: 'small', html: sc.brief.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>') }),
      h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, ['#', 'Action', 'Proto', 'Source', 'Destination', 'Dst port', ''].map((t) => h('th', {}, t)))),
        h('tbody', {},
          rules.map((r, i) => {
            const flagTd = h('td');
            flagCells[i] = flagTd;
            return h('tr', {},
              flagTd,
              h('td', {}, sel(['allow', 'deny'], r.action, (v) => { r.action = v; })),
              h('td', {}, sel(FW.PROTOS, r.proto, (v) => { r.proto = v; if (v === 'icmp') r.port = 'any'; })),
              h('td', {}, inp(r.src, (v) => { r.src = v || 'any'; })),
              h('td', {}, inp(r.dst, (v) => { r.dst = v || 'any'; })),
              h('td', {}, inp(r.port, (v) => { r.port = v || 'any'; }, '90px')),
              h('td', { style: { whiteSpace: 'nowrap' } },
                h('button', { class: 'btn sm', disabled: i === 0, title: 'Move up', onclick: () => { [rules[i - 1], rules[i]] = [rules[i], rules[i - 1]]; render(); } }, '↑'),
                h('button', { class: 'btn sm', disabled: i === rules.length - 1, title: 'Move down', onclick: () => { [rules[i + 1], rules[i]] = [rules[i], rules[i + 1]]; render(); } }, '↓'),
                h('button', { class: 'btn sm danger', title: 'Delete', onclick: () => { rules.splice(i, 1); render(); } }, '✕')));
          }),
          h('tr', { class: 'muted' }, h('td', {}, '∞'), h('td', {}, 'deny'), h('td', {}, 'any'), h('td', {}, 'any'), h('td', {}, 'any'), h('td', {}, 'any'), h('td', { class: 'small' }, 'implicit deny')))),
      h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: () => { rules.push({ action: 'allow', proto: 'tcp', src: 'any', dst: 'any', port: '443' }); render(); } }, '+ Add rule'),
        h('button', { class: 'btn sm', onclick: () => { rules = structuredClone(sc.start); render(); } }, 'Reset rules'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn primary sm', onclick: check }, 'Check requirements')),
      results,
    );
    paintFlags();
  }

  const results = h('div');
  function check() {
    const invalid = rules.map(FW.validateRule).flat();
    clear(results);
    if (invalid.length) { invalid.forEach((e) => log.err(e)); put(results, h('p', { class: 'badge bad' }, 'Fix invalid rules first.')); return; }
    const out = FW.runTests(rules, SCENARIOS[key].tests);
    const passed = out.filter((t) => t.pass).length;
    put(results,
      h('p', {}, h('span', { class: `badge ${passed === out.length ? 'good' : 'warn'}` }, `${passed}/${out.length} requirements met`)),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Requirement', 'Packet', 'Expected', 'Result', 'Matched'].map((t) => h('th', {}, t)))),
        h('tbody', {}, out.map((t) => h('tr', {},
          h('td', {}, t.name),
          h('td', { class: 'mono' }, `${t.packet.proto} ${t.packet.src} → ${t.packet.dst}${t.packet.proto === 'icmp' ? '' : ':' + t.packet.port}`),
          h('td', {}, t.expect), h('td', {}, h('span', { class: `badge ${t.pass ? 'good' : 'bad'}` }, t.got)),
          h('td', { class: 'small' }, t.index < 0 ? 'implicit deny' : `rule ${t.index + 1}`))))));
    log[passed === out.length ? 'ok' : 'info'](`${SCENARIOS[key].name}: ${passed}/${out.length} passed`);
    if (passed === out.length) {
      flags[key] = true;
      if (!FW.shadowed(rules).some(Boolean)) flags.lean = true;
      ch.check(flags);
    }
  }

  render();
  put(host, frame);
}
