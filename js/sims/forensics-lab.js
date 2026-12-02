// Digital forensics lab (Security+): choose the first response action, put evidence in order of
// volatility, then audit a chain-of-custody log for entries that would break admissibility.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as F from './forensics-model.js';

const byId = Object.fromEntries(F.VOLATILITY_ITEMS.map((i) => [i.id, i]));

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Digital forensics — evidence handling', 'DFIR', 'Order of volatility · chain of custody', 'generic');
  const log = simLog();
  const parts = props.part === 'volatility' ? ['volatility'] : props.part === 'custody' ? ['custody'] : ['volatility', 'custody'];
  let tab = parts[0];
  const st = { first: null, firstShown: false, order: F.startOrder(), checked: null, flags: new Set(), review: null };
  const done = {};
  const ch = challenges([
    { id: 'volatility', text: 'Choose the right first action and collect evidence in order of volatility.', done: (d) => d.volatility },
    { id: 'custody', text: 'Find every chain-of-custody problem without flagging a sound entry.', done: (d) => d.custody },
  ].filter((c) => parts.includes(c.id)), ctx, 'forensics-lab');
  const tabs = h('div', { class: 'row', role: 'tablist' });
  const view = h('div');
  put(body, parts.length > 1 ? tabs : null, view, log.el, ch.el);

  function renderTabs() {
    clear(tabs);
    put(tabs, parts.map((p, i) => h('button', { class: `btn sm ${tab === p ? 'primary' : ''}`, role: 'tab', 'aria-selected': String(tab === p), onclick: () => { tab = p; renderTabs(); render(); } }, `${i + 1} · ${p === 'volatility' ? 'Order of volatility' : 'Chain of custody'}`)));
  }

  function render() { clear(view); put(view, tab === 'volatility' ? volatility() : custody()); }

  // ---------------------------------------------------------------- part 1
  function volatility() {
    const fa = F.FIRST_ACTIONS;
    const feedback = h('div');
    const showFirst = () => {
      clear(feedback);
      const o = fa.options.find((x) => x.id === st.first);
      if (!o) return;
      put(feedback, h('div', { class: `callout ${o.best ? 'tip' : 'warning'}` }, h('div', { class: 'callout-title' }, o.best ? 'Right call' : 'Not the best first step'), o.why,
        o.best ? null : h('div', { class: 'small', style: { marginTop: '4px' } }, 'Best: ', fa.options.find((x) => x.best).text, '.')));
    };
    const list = h('ol', { style: { paddingLeft: '0', listStyle: 'none', display: 'grid', gap: '6px' } });
    const result = h('div');
    const drawList = (focusId, dir) => {
      clear(list);
      const bad = new Set(st.checked && !st.checked.correct ? st.checked.misplaced : []);
      st.order.forEach((id, i) => {
        const it = byId[id];
        const up = h('button', { class: 'btn sm', 'aria-label': `Move "${it.label}" earlier`, disabled: i === 0, onclick: () => move(i, -1) }, '↑');
        const down = h('button', { class: 'btn sm', 'aria-label': `Move "${it.label}" later`, disabled: i === st.order.length - 1, onclick: () => move(i, 1) }, '↓');
        put(list, h('li', { class: 'card', style: { margin: 0, display: 'flex', gap: '10px', alignItems: 'center', padding: '8px 12px', borderColor: bad.has(id) ? 'var(--viz-critical)' : '' } },
          h('strong', { style: { width: '1.6em' } }, `${i + 1}.`),
          h('div', { style: { flex: 1 } }, it.label, st.checked?.correct ? h('div', { class: 'small muted' }, it.why) : null),
          up, down));
        if (focusId === id) setTimeout(() => (dir < 0 ? (i === 0 ? down : up) : (i === st.order.length - 1 ? up : down)).focus(), 0);
      });
    };
    const move = (i, d) => {
      const j = i + d; if (j < 0 || j >= st.order.length) return;
      const id = st.order[i];
      [st.order[i], st.order[j]] = [st.order[j], st.order[i]];
      st.checked = null; clear(result); drawList(id, d);
    };
    const check = () => {
      st.checked = F.scoreOrder(st.order);
      drawList();
      clear(result);
      const firstOk = fa.options.find((x) => x.id === st.first)?.best;
      put(result, st.checked.correct
        ? h('div', { class: 'callout tip' }, h('div', { class: 'callout-title' }, 'Correct order'), 'Most volatile first, as RFC 3227 recommends. Items in the same tier (network state and RAM) can be collected in either order. Hash each image as you acquire it, and log every step in the chain of custody.')
        : h('div', { class: 'callout warning' }, h('div', { class: 'callout-title' }, `${st.checked.inversions} pair${st.checked.inversions === 1 ? '' : 's'} in the wrong order`), 'Items outlined in red are out of place. Ask yourself: what disappears first if the power goes off — and what disappears if you just wait?'),
        firstOk ? null : h('p', { class: 'small muted' }, 'Also answer the first-action question above to complete this part.'));
      log[st.checked.correct ? 'ok' : 'info'](`Order of volatility: ${st.checked.correct ? 'correct' : `${st.checked.inversions} inversions`}`);
      if (st.checked.correct && firstOk) { done.volatility = true; ch.check(done); }
    };
    drawList();
    if (st.first) showFirst();
    return h('div', {},
      h('div', { class: 'card small' }, h('strong', {}, fa.prompt),
        h('div', { role: 'radiogroup', style: { display: 'grid', gap: '4px', marginTop: '6px' } }, fa.options.map((o) => h('label', { class: 'toggle' },
          h('input', { type: 'radio', name: 'dfir-first', checked: st.first === o.id, onchange: () => { st.first = o.id; showFirst(); log.info(`First action: ${o.text}`); if (o.best && st.checked?.correct) { done.volatility = true; ch.check(done); } } }), o.text))),
        feedback),
      h('p', { class: 'small' }, 'The server is now isolated and still running. Put the evidence in the order you will collect it — most volatile first. Use the arrow buttons (or Tab to a button and press Enter).'),
      list,
      h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn primary', onclick: check }, 'Check order'),
        h('button', { class: 'btn', onclick: () => { st.order = F.startOrder(Math.floor(Math.random() * 1e6) + 1); st.checked = null; clear(result); drawList(); } }, 'Shuffle')),
      result);
  }

  // ---------------------------------------------------------------- part 2
  function custody() {
    const c = F.CASE;
    const r = st.review;
    const rowState = (e) => {
      if (!r) return null;
      if (e.defect && st.flags.has(e.id)) return { cls: 'good', label: 'Found', text: e.defect };
      if (e.defect) return { cls: 'bad', label: 'Missed', text: e.defect };
      if (st.flags.has(e.id)) return { cls: 'warn', label: 'Not a problem', text: c.notDefects[e.id] || 'This entry is sound.' };
      return null;
    };
    const summary = h('div');
    if (r) put(summary, r.perfect
      ? h('div', { class: 'callout tip' }, h('div', { class: 'callout-title' }, `All ${r.total} problems found`), 'Each one gives the other side grounds to argue the evidence was tampered with or contaminated. ', h('span', { class: 'small' }, c.notDefects.tz))
      : h('div', { class: 'callout warning' }, h('div', { class: 'callout-title' }, `Found ${r.found.length} of ${r.total}${r.falseFlags.length ? ` · ${r.falseFlags.length} sound entr${r.falseFlags.length === 1 ? 'y' : 'ies'} flagged` : ''}`), 'Review the highlighted rows, change your flags and submit again. ', h('span', { class: 'small' }, c.notDefects.tz)));
    return h('div', {},
      h('h3', { style: { marginTop: '8px' } }, c.title),
      h('p', { class: 'small', html: inline(c.brief) }),
      h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, ['#', 'Time', 'Item', 'Custodian / transfer', 'Action', 'Flag'].map((x) => h('th', {}, x)))),
        h('tbody', {}, c.entries.map((e) => {
          const s = rowState(e);
          return [
            h('tr', {}, h('td', {}, String(e.id)), h('td', { class: 'small mono', style: { whiteSpace: 'nowrap' } }, e.time), h('td', { class: 'small' }, e.item), h('td', { class: 'small' }, e.who), h('td', { class: 'small' }, e.action),
              h('td', {}, h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: st.flags.has(e.id), 'aria-label': `Flag entry ${e.id}`, onchange: (ev) => { if (ev.target.checked) st.flags.add(e.id); else st.flags.delete(e.id); } }), h('span', { class: 'small' }, 'problem')))),
            s ? h('tr', {}, h('td', {}), h('td', { colspan: 5, class: 'small' }, h('span', { class: `badge ${s.cls}` }, s.label), ' ', s.text)) : null,
          ];
        })))),
      h('div', { class: 'row', style: { marginTop: '8px' } },
        h('button', { class: 'btn primary', onclick: () => { st.review = F.scoreCustody([...st.flags]); render(); const x = st.review; log[x.perfect ? 'ok' : 'info'](`Custody review: ${x.found.length}/${x.total} found, ${x.falseFlags.length} false flags`); if (x.perfect) { done.custody = true; ch.check(done); } } }, 'Submit review'),
        r ? h('button', { class: 'btn', onclick: () => { st.review = null; render(); } }, 'Hide results') : null),
      summary);
  }

  renderTabs();
  render();
  put(host, frame);
}
