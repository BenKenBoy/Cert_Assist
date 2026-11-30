// Incident-response tabletop: work through timed injects, choose an action at each step,
// get immediate feedback, then a debrief scored by IR phase.

import { h, clear, put, inline, progressBar } from '../core/dom.js';
import { simFrame, challenges } from './index.js';
import { IR_SCENARIOS, scoreRun } from './ir-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Incident Response Tabletop', 'IR', 'Choose the best action at each inject', 'generic');
  let key = IR_SCENARIOS[props.scenario] ? props.scenario : 'ransomware';
  let picks = [], answered = false;
  const flags = {};
  const ch = challenges(Object.entries(IR_SCENARIOS).map(([id, s]) => ({ id, text: `Score 90%+ on "${s.title}".`, done: (f) => f[id] })), ctx, 'ir-tabletop');
  const view = h('div');
  put(body, view, ch.el);

  function render() {
    clear(view);
    const s = IR_SCENARIOS[key];
    const i = picks.length - (answered ? 1 : 0);
    put(view, h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Exercise:'),
      h('select', { onchange: (e) => { key = e.target.value; picks = []; answered = false; render(); } },
        Object.entries(IR_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))));

    if (picks.length === s.steps.length && !answered) return debrief(s);

    const st = s.steps[i];
    put(view,
      h('p', { class: 'small muted' }, s.brief),
      h('div', { class: 'row small' }, h('span', { class: 'badge accent' }, st.phase), h('span', { class: 'mono' }, st.time), h('span', { class: 'spacer' }), `Inject ${i + 1} of ${s.steps.length}`),
      progressBar(Math.round((i / s.steps.length) * 100)),
      h('div', { class: 'callout note', style: { marginTop: '12px' } }, h('div', { class: 'callout-title' }, 'Inject'), h('div', { html: inline(st.inject) })),
      h('div', { class: 'choices' }, st.choices.map((c, ci) => {
        const chosen = answered && picks[i] === ci;
        const cls = !answered ? '' : c.score === 3 ? 'correct' : chosen ? 'incorrect' : 'locked';
        return h('button', { class: `choice ${cls}`, style: { textAlign: 'left', font: 'inherit', color: 'inherit' }, disabled: answered, onclick: () => { picks.push(ci); answered = true; render(); } }, c.text);
      })),
      answered ? (() => {
        const c = st.choices[picks[i]];
        return h('div', { class: 'explain' },
          h('span', { class: `badge ${c.score === 3 ? 'good' : c.score === 1 ? 'warn' : 'bad'}` }, c.score === 3 ? 'Best action (+3)' : c.score === 1 ? 'Partial (+1)' : 'Harmful (+0)'), ' ', c.feedback,
          c.consequence ? h('div', { style: { marginTop: '6px' } }, h('strong', {}, 'Consequence: '), c.consequence) : null,
          h('div', { style: { marginTop: '10px' } }, h('button', { class: 'btn primary sm', onclick: () => { answered = false; render(); } }, i === s.steps.length - 1 ? 'Finish exercise' : 'Next inject →')));
      })() : null,
    );
  }

  function debrief(s) {
    const r = scoreRun(s, picks);
    if (r.pct >= 90) { flags[key] = true; ch.check(flags); }
    put(view,
      h('h3', {}, 'Debrief'),
      h('div', { class: 'row' }, h('span', { class: 'score-big' }, `${r.pct}%`), h('span', {}, `${r.score}/${r.max} points · `, h('strong', {}, r.rating))),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Phase', 'Score', ''].map((t) => h('th', {}, t)))),
        h('tbody', {}, Object.entries(r.byPhase).map(([p, v]) => h('tr', {}, h('td', {}, p), h('td', {}, `${v.score}/${v.max}`), h('td', { style: { width: '40%' } }, progressBar(Math.round((v.score / v.max) * 100), v.score === v.max ? 'good' : '')))))),
      h('h3', {}, 'Your decisions'),
      h('ol', { class: 'small' }, r.log.map((l) => h('li', { style: { marginBottom: '8px' } },
        h('span', { class: 'badge accent' }, l.step.phase), ' ', h('span', { class: `badge ${l.choice.score === 3 ? 'good' : l.choice.score === 1 ? 'warn' : 'bad'}` }, `+${l.choice.score}`), ' ', l.choice.text,
        l.choice.score < 3 ? h('div', { class: 'muted' }, 'Best: ', l.best.text) : null))),
      h('button', { class: 'btn primary', onclick: () => { picks = []; answered = false; render(); } }, 'Run the exercise again'),
    );
  }

  render();
  put(host, frame);
}
