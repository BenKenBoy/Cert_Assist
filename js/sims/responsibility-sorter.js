// Shared responsibility sorter: assign each task to AWS, the customer, or both, per service type.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, challenges } from './index.js';
import { RESPONSIBILITY_SETS, gradeSort } from './responsibility-model.js';

const OWNERS = [['aws', 'AWS'], ['customer', 'Customer'], ['shared', 'Shared']];

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Shared Responsibility Sorter', 'SRM', 'Who owns each task?');
  let key = RESPONSIBILITY_SETS[props.set] ? props.set : 'ec2';
  let answers = {}, graded = null;
  const flags = {};
  const ch = challenges(Object.entries(RESPONSIBILITY_SETS).map(([id, s]) => ({ id, text: `Sort every task correctly for ${s.title}.`, done: (f) => f[id] })), ctx, 'responsibility-sorter');
  const view = h('div');
  put(body, view, ch.el);

  function render() {
    clear(view);
    const set = RESPONSIBILITY_SETS[key];
    const res = graded && Object.fromEntries(graded.results.map((r) => [r.id, r]));
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Service:'),
        h('select', { onchange: (e) => { key = e.target.value; answers = {}; graded = null; render(); } },
          Object.entries(RESPONSIBILITY_SETS).map(([id, s]) => h('option', { value: id, selected: id === key }, s.title)))),
      h('p', { class: 'small' }, set.intro),
      set.items.map((it) => {
        const r = res?.[it.id];
        return h('div', { class: 'card', style: { padding: '10px 14px', marginTop: '8px', borderColor: r ? (r.correct ? 'var(--good)' : 'var(--bad)') : '' } },
          h('div', { class: 'row between' }, h('span', {}, it.text),
            h('div', { class: 'row' }, OWNERS.map(([v, label]) => h('button', {
              class: `btn sm ${answers[it.id] === v ? 'primary' : ''}`, 'aria-pressed': answers[it.id] === v,
              onclick: () => { answers[it.id] = v; graded = null; render(); },
            }, label)))),
          r ? h('div', { class: 'small', style: { marginTop: '6px' } }, h('span', { class: `badge ${r.correct ? 'good' : 'bad'}` }, r.correct ? 'Correct' : `Answer: ${OWNERS.find(([v]) => v === it.owner)[1]}`), ' ', h('span', { html: inline(it.why) })) : null);
      }),
      h('div', { class: 'row', style: { marginTop: '12px' } },
        h('button', { class: 'btn primary', disabled: Object.keys(answers).length < set.items.length, onclick: () => {
          graded = gradeSort(set, answers);
          if (graded.pass) { flags[key] = true; ch.check(flags); }
          render();
        } }, 'Check answers'),
        graded ? h('span', { class: `badge ${graded.pass ? 'good' : 'warn'}` }, `${graded.correct}/${graded.total} correct`) : h('span', { class: 'small muted' }, `${Object.keys(answers).length}/${set.items.length} sorted`)),
    );
  }

  render();
  put(host, frame);
}
