// Security+ wireless configurator: configure three SSIDs (corporate, guest, legacy IoT), then run a
// security assessment that checks requirements and replays common wireless attacks.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as W from './wifi-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Wireless controller — Northwind office', 'Wi-Fi', 'The organisation is fictitious', 'generic');
  const log = simLog();
  let cfg = W.defaultWifiCfg();
  let tab = 'corp';
  const flags = {};
  const ch = challenges(Object.entries(W.NETWORKS).map(([id, n]) => ({ id, text: `Meet every requirement for ${n.ssid}.`, done: (f) => f[id] })), ctx, 'wifi-lab');
  const tabs = h('div', { class: 'row' }), form = h('div'), out = h('div');
  put(body,
    h('p', { class: 'small', html: inline('Configure each SSID on the wireless controller, then run the assessment. It checks each network’s requirements and replays **eavesdropping, offline dictionary, deauthentication, WPS, evil-twin and lateral-movement** attacks.') }),
    tabs, form,
    h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn sm', onclick: () => { cfg = W.defaultWifiCfg(); clear(out); paintTabs(); paintForm(); log.info('Controller reset'); } }, 'Reset controller'), h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: run }, 'Run security assessment')),
    out, log.el, ch.el);

  function paintTabs() {
    clear(tabs);
    put(tabs, Object.entries(W.NETWORKS).map(([id, n]) => h('button', { class: `btn sm ${id === tab ? 'primary' : ''}`, onclick: () => { tab = id; paintTabs(); paintForm(); } }, n.ssid)));
  }

  function paintForm() {
    clear(form);
    const c = cfg[tab], n = W.NETWORKS[tab];
    const ent = W.isEnterprise(c.security), forced = W.pmfMandatory(c.security), psk = ['wpa2psk', 'wpa3transition', 'wpa3sae'].includes(c.security);
    const chk = (k, label) => h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: c[k], onchange: (e) => { c[k] = e.target.checked; } }), label);
    put(form, h('div', { class: 'card small', style: { display: 'grid', gap: '8px' } },
      h('div', {}, h('strong', {}, `SSID ${n.ssid}`), h('div', { class: 'muted' }, n.who)),
      h('label', { class: 'row' }, 'Security mode', h('select', { onchange: (e) => { c.security = e.target.value; paintForm(); } }, Object.entries(W.SECURITY).map(([k, l]) => h('option', { value: k, selected: c.security === k }, l)))),
      ent ? h('div', { class: 'wifi-sub' },
        h('label', { class: 'row' }, 'EAP method', h('select', { onchange: (e) => { c.eap = e.target.value; } }, Object.entries(W.EAP).map(([k, l]) => h('option', { value: k, selected: c.eap === k }, l)))),
        h('div', { class: 'muted' }, 'Authentication server: RADIUS (radius1.northwind.example)'),
        chk('certValidation', 'Clients validate the RADIUS server certificate (trusted CA + server name)')) : null,
      psk ? h('label', { class: 'row' }, 'Passphrase', h('input', { type: 'text', value: c.passphrase, spellcheck: false, autocomplete: 'off', style: { width: '260px', fontFamily: 'var(--mono)' }, oninput: (e) => { c.passphrase = e.target.value; } })) : null,
      h('label', { class: 'row' }, 'Protected management frames (802.11w)', h('select', { disabled: forced, onchange: (e) => { c.pmf = e.target.value; } },
        ['off', 'optional', 'required'].map((v) => h('option', { value: v, selected: (forced ? 'required' : c.pmf) === v }, v[0].toUpperCase() + v.slice(1)))),
        forced ? h('span', { class: 'muted' }, 'Required by this security mode') : null),
      h('label', { class: 'row' }, 'VLAN', h('select', { onchange: (e) => { c.vlan = e.target.value; } }, Object.entries(W.VLANS).map(([k, l]) => h('option', { value: k, selected: c.vlan === k }, l)))),
      h('div', { class: 'wifi-toggles' },
        chk('isolation', 'Client isolation'), chk('captive', 'Captive portal (AUP)'), chk('wps', 'Wi-Fi Protected Setup (WPS)'),
        chk('hidden', 'Hide SSID'), chk('macFilter', 'MAC address filtering'))));
  }

  function run() {
    clear(out);
    let allOk = true;
    for (const [id, n] of Object.entries(W.NETWORKS)) {
      const c = cfg[id];
      const checks = W.checkNetwork(id, c), att = W.attacks(id, c), warn = W.warnings(c);
      const passed = checks.filter((x) => x.pass).length, ok = passed === checks.length;
      allOk &&= ok;
      put(out, h('div', { class: 'card' },
        h('div', { class: 'row' }, h('h3', { style: { margin: 0 } }, n.ssid), h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${passed}/${checks.length} requirements met`), h('span', { class: 'small muted' }, W.SECURITY[c.security])),
        h('table', { class: 'data' }, h('tbody', {}, checks.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, h('span', { class: `badge ${x.pass ? 'good' : 'bad'}` }, x.pass ? 'met' : 'not met')), h('td', { class: 'small' }, x.detail))))),
        h('details', { class: 'qa', open: !ok }, h('summary', {}, 'Attack replay'),
          h('div', { class: 'qa-body' }, h('table', { class: 'data' }, h('tbody', {}, att.map((a) => h('tr', {}, h('td', {}, a.attack),
            h('td', {}, h('span', { class: `badge ${a.result === 'blocked' ? 'good' : a.result === 'n/a' ? '' : 'bad'}` }, a.result === 'succeeds' ? '⚠ succeeds' : a.result)), h('td', { class: 'small' }, a.detail || 'Not applicable to this mode.'))))))),
        warn.length ? h('div', { class: 'callout note' }, h('div', { class: 'callout-title' }, 'No security benefit'), h('ul', {}, warn.map((w) => h('li', {}, w)))) : null));
      if (ok) flags[id] = true;
    }
    ch.check(flags);
    log[allOk ? 'ok' : 'info'](`Assessment: ${Object.keys(W.NETWORKS).filter((id) => W.checkNetwork(id, cfg[id]).every((x) => x.pass)).length}/3 networks meet requirements`);
  }

  paintTabs(); paintForm();
  put(host, frame);
}
