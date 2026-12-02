import { h, clear, fmtDate, pct, progressBar, put } from '../core/dom.js';
import { certStatus, examPool, domainName } from '../core/registry.js';
import { getProgress, update } from '../core/store.js';
import { recordActivity } from '../core/activity.js';
import { buildExam, presentQuestion, score, scaled, hasAnswer, isPbq, credit } from '../core/quiz-engine.js';
import { link, setLeaveGuard } from '../core/router.js';
import { renderQuestion } from './question.js';

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export function examView({ cert, refreshChrome }) {
  const root = h('div');
  const st = certStatus(cert);
  const pool = examPool(cert);
  const ex = cert.exam || {};
  const passPercent = ex.passPercent ?? 72;
  const secPerQ = ex.minutes && ex.questions ? (ex.minutes * 60) / ex.questions : 120;
  let timerId = null;
  const stopTimer = () => { clearInterval(timerId); timerId = null; };

  function crumbs(label) { return h('div', { class: 'breadcrumb' }, h('a', { href: link('cert', cert.id) }, cert.code), ` › ${label}`); }

  // ---------------- Setup ----------------
  function setup() {
    stopTimer(); setLeaveGuard(null); clear(root);
    put(root, crumbs('Sample exam'), h('h1', {}, 'Sample exam'));
    if (!st.examUnlocked) {
      put(root, 
        h('div', { class: 'card' }, h('h3', {}, '🔒 Complete every section first'),
          h('p', {}, `You have completed ${st.sectionsComplete} of ${st.sectionsTotal} sections. The sample exam unlocks when all sections are complete — that's the regimen.`),
          progressBar(Math.round((st.sectionsComplete / Math.max(1, st.sectionsTotal)) * 100)),
          h('p', { class: 'small muted' }, 'Need a baseline before you start? You can unlock it early in ', h('a', { href: '#/settings' }, 'Settings'), '.')));
      history();
      return;
    }
    const sizes = [...new Set([10, 25, 40, ex.questions || 65].map((n) => Math.min(n, pool.length)))];
    const count = h('select', {}, sizes.map((n) => h('option', { value: n, selected: n === Math.min(25, pool.length) }, n === pool.length ? `${n} (entire bank)` : `${n} questions`)));
    const timed = h('input', { type: 'checkbox', checked: true });
    const mins = h('span', { class: 'muted small' });
    const paintMins = () => { mins.textContent = timed.checked ? `${Math.round((+count.value * secPerQ) / 60)} minutes — same pace as the real exam` : 'untimed'; };
    count.addEventListener('change', paintMins); timed.addEventListener('change', paintMins); paintMins();
    put(root, 
      h('div', { class: 'card' },
        h('p', {}, `Questions are drawn from a bank of ${pool.length}${pool.some(isPbq) ? ` (${pool.filter(isPbq).length} performance-based)` : ''}, weighted by the official domain percentages.${ex.pbqFirst && pool.some(isPbq) ? ' As on the real exam, performance-based questions come first; they earn partial credit.' : ''} You can flag questions and move freely before submitting. Every answer is explained with links back to the study material.`),
        h('label', { class: 'field' }, h('span', {}, 'Length'), count),
        h('label', { class: 'toggle' }, timed, 'Timed'), ' ', mins,
        h('div', { class: 'row', style: { marginTop: '14px' } }, h('button', { class: 'btn primary', onclick: () => run(+count.value, timed.checked) }, 'Start exam'))),
    );
    history();
  }

  function history() {
    const exams = getProgress(cert.id).exams;
    if (!exams.length) return;
    put(root, h('h2', {}, 'Previous attempts'),
      h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, ['Date', 'Score', 'Result', 'Questions', 'Time', ...cert.domains.map((d) => d.name)].map((t) => h('th', {}, t)))),
        h('tbody', {}, exams.slice().reverse().map((e) => h('tr', {},
          h('td', {}, fmtDate(e.at)), h('td', {}, `${e.percent}%`),
          h('td', {}, h('span', { class: `badge ${e.percent >= passPercent ? 'good' : 'bad'}` }, e.percent >= passPercent ? 'Pass' : 'Fail')),
          h('td', {}, `${e.correct}/${e.total}`), h('td', {}, e.timed ? fmtTime(e.seconds) : 'untimed'),
          cert.domains.map((d) => h('td', {}, e.byDomain[d.id] ? `${pct(e.byDomain[d.id].points ?? e.byDomain[d.id].correct, e.byDomain[d.id].total)}%` : '—')))))));
  }

  // ---------------- Running ----------------
  function run(n, timed) {
    const items = buildExam(pool, cert.domains, n, Math.random, { pbqFirst: !!ex.pbqFirst }).map((q) => presentQuestion(q));
    const answers = new Map();
    const flags = new Set();
    let cur = 0;
    const limit = Math.round(n * secPerQ);
    const started = Date.now();
    const elapsed = () => Math.round((Date.now() - started) / 1000);
    setLeaveGuard(() => confirm('Leave the exam? Your progress on this attempt will be lost.'));

    clear(root);
    const timer = h('span', { class: 'timer' });
    const nav = h('div', { class: 'qnav' });
    const stage = h('div');
    put(root, 
      h('div', { class: 'row between' }, h('h1', { style: { margin: 0 } }, 'Sample exam'), timed ? timer : h('span', { class: 'badge' }, 'Untimed')),
      nav, stage);

    const tick = () => {
      if (!document.body.contains(root)) { stopTimer(); return; } // learner navigated away
      const left = limit - elapsed();
      timer.textContent = fmtTime(left);
      timer.classList.toggle('low', left <= 300);
      if (left <= 0) { stopTimer(); finish(items, answers, true, timed, limit); }
    };
    if (timed) { tick(); timerId = setInterval(tick, 1000); }

    function paintNav() {
      clear(nav);
      items.forEach((it, i) => put(nav, h('button', {
        class: [answers.has(it.q.id) ? 'answered' : '', flags.has(it.q.id) ? 'flagged' : '', i === cur ? 'current' : ''].join(' '),
        title: flags.has(it.q.id) ? 'Flagged for review' : '', onclick: () => { cur = i; paint(); },
      }, i + 1)));
    }
    function paint() {
      paintNav(); clear(stage);
      const item = items[cur];
      put(stage, 
        h('div', { class: 'card' },
          h('div', { class: 'row between small muted' }, h('span', {}, `Question ${cur + 1} of ${items.length}`),
            h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: flags.has(item.q.id), onchange: (e) => { if (e.target.checked) flags.add(item.q.id); else flags.delete(item.q.id); paintNav(); } }), 'Flag for review')),
          renderQuestion({ cert, item, selected: answers.get(item.q.id) || [], onChange: (sel) => { if (hasAnswer(item.q, sel)) answers.set(item.q.id, sel); else answers.delete(item.q.id); paintNav(); } })),
        h('div', { class: 'row between', style: { marginTop: '12px' } },
          h('button', { class: 'btn', disabled: cur === 0, onclick: () => { cur--; paint(); } }, '← Previous'),
          h('span', { class: 'small muted' }, `${answers.size} answered · ${flags.size} flagged`),
          cur < items.length - 1
            ? h('button', { class: 'btn primary', onclick: () => { cur++; paint(); } }, 'Next →')
            : h('button', { class: 'btn primary', onclick: () => {
                const un = items.length - answers.size;
                if (!confirm(un ? `${un} unanswered and ${flags.size} flagged. Submit the exam?` : `Submit the exam?${flags.size ? ` (${flags.size} flagged)` : ''}`)) return;
                stopTimer(); finish(items, answers, false, timed, limit);
              } }, 'Submit exam')));
    }
    function finish(itemsArg, answersArg, timeUp, timedArg, lim) {
      setLeaveGuard(null);
      const seconds = Math.min(elapsed(), timedArg ? lim : Infinity);
      const result = score(itemsArg.map((it) => ({ q: it.q, selected: answersArg.get(it.q.id) || [] })));
      recordActivity('question', answersArg.size);
      update(cert.id, (p) => p.exams.push({ at: Date.now(), correct: result.correct, points: result.points, total: result.total, percent: result.percent, byDomain: result.byDomain, timed: timedArg, seconds }));
      refreshChrome();
      results(itemsArg, answersArg, result, timeUp, seconds, timedArg);
    }
    paint();
  }

  // ---------------- Results ----------------
  function results(items, answers, result, timeUp, seconds, timed) {
    clear(root);
    const passed = result.percent >= passPercent;
    let wrongOnly = false;
    const review = h('div');
    const paintReview = () => {
      clear(review);
      items.forEach((item, i) => {
        const sel = answers.get(item.q.id) || [];
        const right = credit(item.q, sel) === 1;
        if (wrongOnly && right) return;
        put(review, h('div', { class: 'card' }, h('div', { class: 'small muted' }, domainName(cert, item.q.domain)), renderQuestion({ cert, item, number: i + 1, selected: sel, reveal: true })));
      });
      if (!review.children.length) put(review, h('p', { class: 'muted' }, 'Nothing to show — every answer was correct.'));
    };
    paintReview();

    // Study recommendations: weakest domain → chapters referenced by missed questions.
    const missedRefs = new Map();
    for (const it of items) {
      if (credit(it.q, answers.get(it.q.id) || []) === 1) continue;
      for (const r of it.q.refs || []) missedRefs.set(r, (missedRefs.get(r) || 0) + 1);
    }
    const recs = [...missedRefs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) => ({ c: cert._chapters.get(id), n })).filter((r) => r.c);

    put(root, 
      crumbs('Sample exam results'),
      h('h1', {}, 'Exam results'),
      timeUp ? h('div', { class: 'callout warning' }, h('div', { class: 'callout-title' }, 'Time expired'), 'The exam was submitted automatically.') : null,
      h('div', { class: 'grid' },
        h('div', { class: 'card' }, h('div', { class: 'small muted' }, 'Score'), h('div', { class: 'score-big' }, `${result.percent}%`), h('div', { class: 'small muted' }, `${result.correct}/${result.total} fully correct${result.points !== result.correct ? ' · partial credit counted' : ''}`)),
        ex.scale ? h('div', { class: 'card' }, h('div', { class: 'small muted' }, 'Approx. scaled score'), h('div', { class: 'score-big' }, String(scaled(result.percent, ex.scale))), h('div', { class: 'small muted' }, `Pass mark ${ex.passingScore} · linear estimate only`)) : null,
        h('div', { class: 'card' }, h('div', { class: 'small muted' }, 'Result'), h('div', { class: 'score-big', style: { color: passed ? 'var(--good)' : 'var(--bad)' } }, passed ? 'PASS' : 'FAIL'), h('div', { class: 'small muted' }, timed ? `Time used ${fmtTime(seconds)}` : 'Untimed'))),
      h('h2', {}, 'Breakdown by domain'),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, h('th', {}, 'Domain'), h('th', {}, 'Weight'), h('th', {}, 'Correct'), h('th', { style: { width: '35%' } }, ''))),
        h('tbody', {}, cert.domains.map((d) => {
          const r = result.byDomain[d.id] || { correct: 0, total: 0 };
          const p = pct(r.points ?? r.correct, r.total);
          return h('tr', {}, h('td', {}, d.name), h('td', {}, `${d.weight}%`), h('td', {}, r.total ? `${r.correct}/${r.total} (${p}%)` : '—'), h('td', {}, r.total ? progressBar(p, p >= passPercent ? 'good' : '') : null));
        }))),
      recs.length ? [h('h2', {}, 'Review these chapters'), h('ul', {}, recs.map((r) => h('li', {}, h('a', { href: link('cert', cert.id, 'chapter', r.c.id) }, `${r.c._section.title} › ${r.c.title}`), h('span', { class: 'muted small' }, ` — ${r.n} missed`))))] : null,
      h('div', { class: 'row', style: { margin: '18px 0' } },
        h('button', { class: 'btn primary', onclick: setup }, 'New attempt'),
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', onchange: (e) => { wrongOnly = e.target.checked; paintReview(); } }), 'Show only questions I missed')),
      h('h2', {}, 'Answer review'),
      review,
    );
    window.scrollTo(0, 0);
  }

  setup();
  return root;
}
