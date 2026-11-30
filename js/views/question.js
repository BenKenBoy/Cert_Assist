// Shared question renderer for section quizzes and the sample exam.

import { h, md, inline } from '../core/dom.js';
import { isCorrect, credit, qType, hasAnswer, pbqParts } from '../core/quiz-engine.js';
import { renderOrder, renderMatch, renderFill, renderHotspot } from './pbq.js';
import { link } from '../core/router.js';
import { describeSelection } from '../core/report.js';
import { reportLink } from './report.js';

const NUM_WORDS = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE'];

/**
 * @param {object} o
 * @param {object} o.cert
 * @param {{q:object, order:number[]}} o.item   presented question
 * @param {number[]} o.selected                 original choice indexes
 * @param {(sel:number[])=>void} [o.onChange]
 * @param {boolean} [o.reveal]                  show correctness + explanation
 * @param {number} [o.number]
 */
export function renderQuestion({ cert, item, selected = [], onChange, reveal = false, number }) {
  const { q, order } = item;
  if (qType(q) !== 'mcq') return renderPbqQuestion({ cert, item, selected, onChange, reveal, number });
  const multi = q.answer.length > 1;
  const name = `q-${q.id}-${Math.random().toString(36).slice(2, 7)}`;
  const sel = new Set(selected);

  const choices = order.map((orig, disp) => {
    const input = h('input', { type: multi ? 'checkbox' : 'radio', name, checked: sel.has(orig), disabled: reveal });
    const label = h('label', { class: 'choice' }, input, h('span', { html: `<strong>${String.fromCharCode(65 + disp)}.</strong> ${inline(q.choices[orig])}` }));
    if (reveal) {
      label.classList.add('locked');
      if (q.answer.includes(orig)) label.classList.add('correct');
      else if (sel.has(orig)) label.classList.add('incorrect');
    } else {
      if (sel.has(orig)) label.classList.add('selected');
      input.addEventListener('change', () => {
        if (multi) {
          if (input.checked) sel.add(orig); else sel.delete(orig);
        } else { sel.clear(); sel.add(orig); }
        label.parentElement.querySelectorAll('.choice').forEach((el, i) => el.classList.toggle('selected', sel.has(order[i])));
        onChange?.([...sel]);
      });
    }
    return label;
  });

  const ok = isCorrect(q, selected);
  return h('div', { class: 'question', id: `question-${q.id}` },
    h('div', { class: 'stem' },
      number ? h('span', { class: 'muted' }, `${number}. `) : null,
      h('span', { html: inline(q.stem) }),
      multi && !/choose/i.test(q.stem) ? h('span', { class: 'muted' }, ` (Choose ${NUM_WORDS[q.answer.length] || q.answer.length}.)`) : null),
    h('div', { class: 'choices' }, choices),
    reveal ? explain(cert, q, h('span', { class: `badge ${ok ? 'good' : 'bad'}` }, ok ? 'Correct' : selected.length ? 'Incorrect' : 'Unanswered'), describeSelection(q, order, selected)) : null,
  );
}

function explain(cert, q, badge, answerLine = null) {
  const refs = (q.refs || []).map((id) => cert._chapters.get(id)).filter(Boolean);
  const where = [q._section ? cert._sections.get(q._section)?.title : 'Exam bank', q.domain ? cert.domains.find((d) => d.id === q.domain)?.name : null].filter(Boolean).join(' · ');
  return h('div', { class: 'explain' },
    h('div', { class: 'row between' }, badge,
      reportLink({ kind: 'question', cert, id: q.id, text: q.stem, where, itemVersion: cert._fp?.questions[q.id], extra: answerLine ? [answerLine] : [] })),
    md('div', q.explanation, { style: { marginTop: '6px' } }),
    refs.length ? h('div', { class: 'refs' }, 'Review: ', refs.map((c, i) => [i ? ' · ' : '', h('a', { href: link('cert', cert.id, 'chapter', c.id) }, `${c._section.title} › ${c.title}`)])) : null);
}

/** Performance-based question (ordering or drag-and-drop) with partial credit. */
function renderPbqQuestion({ cert, item, selected, onChange, reveal, number }) {
  const { q, order } = item;
  const t = qType(q);
  const body = ({ order: renderOrder, match: renderMatch, fill: renderFill, hotspot: renderHotspot })[t]({ q, order, selected, onChange, reveal });
  let badge = null;
  if (reveal) {
    const c = credit(q, selected);
    const n = pbqParts(q), got = Math.round(c * n);
    badge = !hasAnswer(q, selected) ? h('span', { class: 'badge bad' }, 'Unanswered')
      : c === 1 ? h('span', { class: 'badge good' }, `Correct — ${n}/${n}`)
        : h('span', { class: `badge ${c >= 0.5 ? 'warn' : 'bad'}` }, `Partial credit — ${got}/${n} ${({ order: 'in the right position', match: 'placed correctly', fill: 'blanks correct', hotspot: 'correct (each wrong pick cancels one)' })[t]} (${Math.round(c * 100)}%)`);
  }
  return h('div', { class: 'question pbq-question', id: `question-${q.id}` },
    h('div', { class: 'stem' },
      number ? h('span', { class: 'muted' }, `${number}. `) : null,
      h('span', { class: 'badge pbq-tag' }, `Performance-based · ${({ order: 'Ordering', match: 'Drag and drop', fill: 'Fill in the configuration', hotspot: 'Click on the diagram' })[t]}`), ' ',
      h('span', { html: inline(q.stem) })),
    body,
    reveal ? explain(cert, q, badge) : null);
}
