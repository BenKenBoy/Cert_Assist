// Log-analysis lab: filter logs, flag indicators of compromise, answer analyst questions.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import { LOG_SCENARIOS, gradeFlags, gradeAnswers } from './log-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Log Analysis Lab', 'SIEM', 'Flag suspicious lines, then answer the analyst questions', 'generic');
  const log = simLog();
  let key = LOG_SCENARIOS[props.scenario] ? props.scenario : 'spray';
  let flagged = new Set(), answers = {}, filter = '', srcFilter = '', graded = null;
  const flags = {};
  const ch = challenges(Object.entries(LOG_SCENARIOS).map(([id, s]) => ({ id, text: `Solve "${s.title}" — all indicators flagged and every question right.`, done: (f) => f[id] })), ctx, 'log-analysis');

  const view = h('div');
  put(body, view, log.el, ch.el);

  function render() {
    clear(view);
    const sc = LOG_SCENARIOS[key];
    const sources = [...new Set(sc.lines.map((l) => l.src))];
    const q = filter.toLowerCase();
    const shown = sc.lines.filter((l) => (!srcFilter || l.src === srcFilter) && (!q || `${l.ts} ${l.src} ${l.text}`.toLowerCase().includes(q)));
    const g = graded?.flags;
    const rowClass = (l) => !g ? '' : g.hits.includes(l.id) ? 'hit' : g.missed.includes(l.id) ? 'missed' : g.falsePositives.includes(l.id) ? 'fp' : '';
    const search = h('input', { type: 'text', value: filter, placeholder: 'Filter, e.g. 198.51.100.23 or 4625', style: { flex: 1, minWidth: '180px' } });
    search.addEventListener('input', () => { filter = search.value; render(); const el = view.querySelector('input[type=text]'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); });

    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Case:'),
        h('select', { onchange: (e) => { key = e.target.value; flagged = new Set(); answers = {}; filter = ''; srcFilter = ''; graded = null; render(); } },
          Object.entries(LOG_SCENARIOS).map(([id, s]) => h('option', { value: id, selected: id === key }, s.title)))),
      h('p', { class: 'small', html: inline(sc.brief) }),
      h('div', { class: 'row' }, search,
        h('select', { onchange: (e) => { srcFilter = e.target.value; render(); } }, h('option', { value: '' }, 'All sources'), sources.map((s) => h('option', { selected: s === srcFilter }, s))),
        h('span', { class: 'small muted' }, `${shown.length}/${sc.lines.length} lines · ${flagged.size} flagged`)),
      h('table', { class: 'data loglines' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Flag'), h('th', {}, 'Time'), h('th', {}, 'Source'), h('th', {}, 'Event'))),
        h('tbody', {}, shown.map((l) => h('tr', { class: rowClass(l) },
          h('td', {}, h('input', { type: 'checkbox', checked: flagged.has(l.id), 'aria-label': `Flag line ${l.ts}`, onchange: (e) => { if (e.target.checked) flagged.add(l.id); else flagged.delete(l.id); graded = null; render(); } })),
          h('td', { class: 'mono' }, l.ts), h('td', {}, l.src), h('td', { class: 'mono' }, l.text))))),
      g ? h('p', { class: 'small' },
        h('span', { class: 'badge good' }, `${g.hits.length}/${g.total} indicators found`), ' ',
        g.missed.length ? h('span', { class: 'badge bad' }, `${g.missed.length} missed (red)`) : null, ' ',
        g.falsePositives.length ? h('span', { class: 'badge warn' }, `${g.falsePositives.length} false positive(s) (amber)`) : null) : null,
      h('h3', { style: { marginTop: '14px' } }, 'Analyst questions'),
      sc.questions.map((qq, i) => {
        const res = graded?.answers.results[i];
        return h('div', { class: 'question' },
          h('div', { class: 'stem' }, `${i + 1}. ${qq.q}`),
          h('div', { class: 'choices' }, qq.choices.map((c, ci) => h('label', { class: `choice ${answers[i] === ci ? 'selected' : ''} ${res ? (ci === qq.answer ? 'correct' : answers[i] === ci ? 'incorrect' : '') : ''}` },
            h('input', { type: 'radio', name: `lq-${key}-${i}`, checked: answers[i] === ci, onchange: () => { answers[i] = ci; graded = null; render(); } }), h('span', {}, c)))),
          res ? h('div', { class: 'explain', html: inline(qq.why) }) : null);
      }),
      h('button', { class: 'btn primary', onclick: submit }, 'Submit analysis'),
    );
  }

  function submit() {
    const sc = LOG_SCENARIOS[key];
    graded = { flags: gradeFlags(sc, [...flagged]), answers: gradeAnswers(sc, answers) };
    const ok = graded.flags.pass && graded.answers.pass;
    log[ok ? 'ok' : 'info'](`${sc.title}: ${graded.flags.hits.length}/${graded.flags.total} indicators, ${graded.answers.correct}/${sc.questions.length} answers`);
    if (ok) { flags[key] = true; ch.check(flags); }
    render();
  }

  render();
  put(host, frame);
}
