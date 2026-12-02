import { h, clear, put } from '../core/dom.js';
import { isSectionLocked, domainName } from '../core/registry.js';
import { update, getSettings } from '../core/store.js';
import { recordActivity } from '../core/activity.js';
import { presentQuestion, score, shuffle, hasAnswer, isPbq } from '../core/quiz-engine.js';
import { link } from '../core/router.js';
import { renderQuestion } from './question.js';
import { lockedNotice } from './section.js';

export function quizView({ cert, params, refreshChrome }) {
  const s = cert._sections.get(params.sectionId);
  if (!s) throw new Error('Section not found.');
  if (isSectionLocked(cert, s)) return lockedNotice(cert, s);
  const root = h('div');
  const passMark = getSettings().sectionPassPercent;

  function start() {
    const items = shuffle(s.quiz).map((q) => presentQuestion(q));
    const answers = new Map();
    clear(root);
    const counter = h('span', { class: 'muted small' });
    const paintCounter = () => { counter.textContent = `${answers.size}/${items.length} answered`; };
    paintCounter();
    put(root, 
      h('div', { class: 'breadcrumb' }, h('a', { href: link('cert', cert.id) }, cert.code), ' › ', h('a', { href: link('cert', cert.id, 'section', s.id) }, s.title), ' › Quiz'),
      h('h1', {}, `${s.title} — Section quiz`),
      h('p', { class: 'muted' }, `${items.length} questions${items.some((it) => isPbq(it.q)) ? `, including ${items.filter((it) => isPbq(it.q)).length} performance-based (partial credit)` : ''}. Score ${passMark}% or higher to complete the section. Every answer links back to the chapter that covers it.`),
      items.map((item, i) => renderQuestion({ cert, item, number: i + 1, onChange: (sel) => { if (hasAnswer(item.q, sel)) answers.set(item.q.id, sel); else answers.delete(item.q.id); paintCounter(); } })),
      h('div', { class: 'row between' }, counter, h('button', { class: 'btn primary', onclick: () => submit(items, answers) }, 'Submit answers')),
    );
  }

  function submit(items, answers) {
    if (answers.size < items.length && !confirm(`You have ${items.length - answers.size} unanswered question(s). Submit anyway?`)) return;
    const result = score(items.map((it) => ({ q: it.q, selected: answers.get(it.q.id) || [] })));
    const passed = result.percent >= passMark;
    recordActivity('question', answers.size);
    update(cert.id, (p) => {
      const prev = p.quizzes[s.id] || { best: 0, attempts: 0 };
      p.quizzes[s.id] = { best: Math.max(prev.best, result.percent), last: result.percent, attempts: prev.attempts + 1, passedAt: prev.passedAt || (passed ? Date.now() : undefined) };
    });
    refreshChrome();
    clear(root);
    const nextSection = cert.sections[s._index + 1];
    put(root, 
      h('div', { class: 'breadcrumb' }, h('a', { href: link('cert', cert.id) }, cert.code), ' › ', h('a', { href: link('cert', cert.id, 'section', s.id) }, s.title), ' › Quiz results'),
      h('h1', {}, 'Quiz results'),
      h('div', { class: 'card' },
        h('div', { class: 'row between' },
          h('div', {}, h('div', { class: 'score-big' }, `${result.percent}%`), h('div', { class: 'muted' }, `${result.correct} of ${result.total} fully correct${result.points !== result.correct ? ' · includes partial credit' : ''}`)),
          h('span', { class: `badge ${passed ? 'good' : 'bad'}`, style: { fontSize: '1rem' } }, passed ? 'Section passed' : `Below ${passMark}% — review and retry`)),
        h('table', { class: 'data' }, h('tbody', {}, Object.entries(result.byDomain).map(([d, r]) => h('tr', {}, h('td', {}, domainName(cert, d)), h('td', {}, `${r.correct}/${r.total}${r.points !== r.correct ? ` (${Math.round((r.points / r.total) * 100)}% with partial credit)` : ''}`))))),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: start }, 'Retake quiz'),
          h('a', { class: 'btn', href: link('cert', cert.id, 'cheatsheet', s.id) }, 'Cheat sheet'),
          passed && nextSection ? h('a', { class: 'btn primary', href: link('cert', cert.id, 'section', nextSection.id) }, `Continue to ${nextSection.title} →`) : null,
          passed && !nextSection ? h('a', { class: 'btn primary', href: link('cert', cert.id, 'exam') }, 'Go to sample exam →') : null)),
      h('h2', {}, 'Review'),
      items.map((item, i) => renderQuestion({ cert, item, number: i + 1, selected: answers.get(item.q.id) || [], reveal: true })),
    );
    window.scrollTo(0, 0);
  }

  start();
  return root;
}
