// Unity Catalog access lab: build GRANT statements and test access with privilege inheritance, then
// choose a row filter and column mask and see what each user's query returns.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as U from './uc-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Unity Catalog — permissions lab', 'UC', 'Catalog prod · fictitious data', 'generic');
  const log = simLog();
  let part = props.part === 'fgac' ? 'fgac' : 'grants';
  let key = 'analysts';
  let grants = [];
  let filterKey = 'none', maskKey = 'none';
  const flags = {};
  const ch = challenges([
    ...Object.entries(U.UC_SCENARIOS).map(([id, s]) => ({ id, text: `Pass every access test in "${s.title}".`, done: (f) => f[id] })),
    { id: 'fgac', text: 'Pick the row filter and column mask that give every user exactly the right rows and values.', done: (f) => f.fgac },
  ], ctx, 'uc-grants');

  const tabs = h('div', { class: 'row' }), view = h('div'), out = h('div');
  put(body, tabs, view, out, log.el, ch.el);

  function paintTabs() {
    clear(tabs);
    put(tabs, [['grants', 'Grants & inheritance'], ['fgac', 'Row filters & column masks']].map(([id, l]) => h('button', { class: `btn sm ${part === id ? 'primary' : ''}`, onclick: () => { part = id; clear(out); paintTabs(); paint(); } }, l)));
  }
  const paint = () => { clear(view); (part === 'grants' ? paintGrants : paintFgac)(); };

  // ---------------- grants
  let pick = { principal: 'analysts', object: 'prod', priv: 'USE CATALOG' };
  function paintGrants() {
    const s = U.UC_SCENARIOS[key];
    const privSel = h('select', { 'aria-label': 'Privilege', onchange: (e) => { pick.priv = e.target.value; } });
    const fillPriv = () => { clear(privSel); const list = U.PRIVILEGES[U.OBJECTS[pick.object].type]; if (!list.includes(pick.priv)) pick.priv = list[0]; put(privSel, list.map((p) => h('option', { value: p, selected: p === pick.priv }, p))); };
    fillPriv();
    const list = h('div');
    const paintList = () => {
      clear(list);
      put(list, grants.length ? h('div', { class: 'uc-grants' }, grants.map((g, i) => h('div', { class: 'row uc-grant' }, h('code', {}, U.grantSql(g)), h('span', { class: 'spacer' }),
        h('button', { class: 'btn sm danger', onclick: () => { log.info(`REVOKE ${g.priv} ON ${g.object} FROM \`${g.principal}\``); grants.splice(i, 1); paintList(); } }, 'Revoke'))))
        : h('p', { class: 'small muted' }, 'No grants yet — nobody can access anything.'));
    };
    paintList();
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; grants = []; clear(out); paint(); } }, Object.entries(U.UC_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      h('details', { class: 'qa' }, h('summary', {}, 'Hint'), h('div', { class: 'qa-body small' }, s.hint)),
      h('div', { class: 'card' }, h('strong', {}, 'New grant'),
        h('div', { class: 'row small', style: { marginTop: '6px' } }, 'GRANT', privSel, 'ON',
          h('select', { 'aria-label': 'Securable', onchange: (e) => { pick.object = e.target.value; fillPriv(); } }, Object.entries(U.OBJECTS).map(([name, o]) => h('option', { value: name, selected: name === pick.object }, `${o.type} ${name}`))),
          'TO', h('select', { 'aria-label': 'Principal', onchange: (e) => { pick.principal = e.target.value; } }, Object.entries(U.PRINCIPALS).map(([p, l]) => h('option', { value: p, selected: p === pick.principal }, l))),
          h('button', { class: 'btn sm', onclick: () => {
            if (grants.some((g) => g.principal === pick.principal && g.priv === pick.priv && g.object === pick.object)) { log.err('That grant already exists.'); return; }
            grants.push({ ...pick }); log.ok(U.grantSql(pick)); paintList();
          } }, 'Run GRANT'))),
      h('h3', {}, 'Current grants'), list,
      h('div', { class: 'row' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: runGrants }, 'Run access tests')));
  }
  function runGrants() {
    const s = U.UC_SCENARIOS[key];
    const r = U.runUc(s, grants);
    const passed = r.filter((x) => x.pass).length, ok = passed === r.length;
    clear(out);
    put(out,
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${passed}/${r.length} tests passed`)),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Request', 'Expected', 'Result', 'Why'].map((c) => h('th', {}, c)))),
        h('tbody', {}, r.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, x.expect ? 'allow' : 'deny'), h('td', {}, h('span', { class: `badge ${x.pass ? 'good' : 'bad'}` }, x.got ? 'allow' : 'deny')), h('td', { class: 'small' }, x.reason))))));
    log[ok ? 'ok' : 'info'](`${s.title}: ${passed}/${r.length}`);
    if (ok) { flags[key] = true; ch.check(flags); }
  }

  // ---------------- fine-grained access
  function paintFgac() {
    const radios = (name, opts, cur, set) => h('div', { class: 'uc-opts' }, Object.entries(opts).map(([k, o]) => h('label', { class: 'uc-opt' },
      h('input', { type: 'radio', name, checked: cur === k, onchange: () => set(k) }), h('pre', {}, o.sql))));
    put(view,
      h('p', { class: 'small', html: inline('Requirement for **prod.silver.customers**: support staff see only customers in **their own region**; HR admins see **every** customer; only HR admins see **full SSNs** — everyone else sees just the last four digits.') }),
      h('div', { class: 'card' }, h('strong', {}, 'Row filter function'), radios('uc-rf', U.ROW_FILTERS, filterKey, (k) => { filterKey = k; })),
      h('div', { class: 'card' }, h('strong', {}, 'Column mask on ssn'), radios('uc-cm', U.MASKS, maskKey, (k) => { maskKey = k; })),
      h('div', { class: 'row' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: runFgac }, 'Run SELECT * as each user')));
  }
  function runFgac() {
    const r = U.gradeFgac(filterKey, maskKey);
    const ok = r.every((x) => x.pass);
    clear(out);
    put(out, h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${r.filter((x) => x.pass).length}/${r.length} users see exactly the right data`)),
      r.map((x) => h('div', { class: 'card' },
        h('div', { class: 'row' }, h('strong', {}, U.USERS[x.user].label), h('span', { class: `badge ${x.pass ? 'good' : 'bad'}` }, x.pass ? 'correct' : 'wrong')),
        h('table', { class: 'data small' }, h('thead', {}, h('tr', {}, ['id', 'name', 'region', 'ssn'].map((c) => h('th', {}, c)))),
          h('tbody', {}, x.got.length ? x.got.map((row) => h('tr', {}, h('td', {}, String(row.id)), h('td', {}, row.name), h('td', {}, row.region), h('td', { class: 'mono' }, row.ssn))) : h('tr', {}, h('td', { colspan: 4, class: 'muted' }, 'No rows returned')))),
        x.pass ? null : h('p', { class: 'small muted' }, `Should see: ${x.want.map((w) => `${w.name} (${w.ssn})`).join(', ') || 'no rows'}`))));
    log[ok ? 'ok' : 'info'](`Row filter + mask: ${r.filter((x) => x.pass).length}/${r.length} users correct`);
    if (ok) { flags.fgac = true; ch.check(flags); }
  }

  paintTabs(); paint();
  put(host, frame);
}
