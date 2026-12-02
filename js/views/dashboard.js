import { h, md, progressBar, pct } from '../core/dom.js';
import { sectionStatus, isSectionLocked, certStatus, effectiveCards, domainName } from '../core/registry.js';
import { getProgress, getSettings, update } from '../core/store.js';
import { describeNotice } from '../core/content.js';
import { reportLink } from './report.js';
import { streakCard } from './streak.js';
import { buildQueue } from '../core/srs.js';
import { link } from '../core/router.js';

export function dashboardView({ cert }) {
  const progress = getProgress(cert.id);
  const settings = getSettings();
  const st = certStatus(cert, progress, settings);
  const due = buildQueue(effectiveCards(cert, progress), progress.cards, { newLimit: 0 }).length;
  const lastExam = progress.exams.at(-1);

  // Recommend the next concrete step — the "regimented" part of the study plan.
  let next = null;
  for (const s of cert.sections) {
    if (isSectionLocked(cert, s, progress, settings)) break;
    const ss = sectionStatus(cert, s, progress, settings);
    if (ss.complete) continue;
    const ch = s.chapters.find((c) => !progress.chapters[c.id]);
    next = ch
      ? { href: link('cert', cert.id, 'chapter', ch.id), label: `Read: ${ch.title}`, sub: `${s.title} · ~${ch.minutes || 10} min` }
      : { href: link('cert', cert.id, 'quiz', s.id), label: `Take the ${s.title} quiz`, sub: `Score ${settings.sectionPassPercent}%+ to complete the section` };
    break;
  }
  if (!next && st.examUnlocked) next = { href: link('cert', cert.id, 'exam'), label: 'Sit the sample exam', sub: 'All sections complete' };

  // One-time summary of content changes since the learner's last visit (see core/content.js).
  const n = progress.contentNotice;
  const newChapters = cert.sections.flatMap((s) => sectionStatus(cert, s, progress, settings).newChapters.map((id) => cert._chapters.get(id)));
  const updatedChapters = Object.keys(progress.updated).map((id) => cert._chapters.get(id)).filter(Boolean);
  const chapterLinks = (list) => list.map((c, i) => [i ? ', ' : '', h('a', { href: link('cert', cert.id, 'chapter', c.id) }, c.title)]);
  const notice = n || newChapters.length || updatedChapters.length ? h('div', { class: 'callout note' },
    h('div', { class: 'callout-title' }, 'Course content updated'),
    n ? h('p', {}, `Since your last visit: ${describeNotice(n) || 'minor edits'}. Your progress was kept.`) : null,
    updatedChapters.length ? h('p', {}, 'Revised after you completed them: ', chapterLinks(updatedChapters), '.') : null,
    newChapters.length ? h('p', {}, 'New in sections you’ve already completed: ', chapterLinks(newChapters), '.') : null,
    n?.staleEdits?.length ? h('p', {}, `${n.staleEdits.length} built-in flashcard${n.staleEdits.length === 1 ? '' : 's'} you edited changed — see `, h('a', { href: `${link('cert', cert.id, 'flashcards')}?mode=manage` }, 'Flashcards › Manage'), '.') : null,
    n ? h('button', { class: 'btn sm', onclick: (e) => { update(cert.id, (p) => { delete p.contentNotice; }); e.target.closest('.callout').remove(); } }, 'Dismiss') : null) : null;

  return h('div', {},
    h('div', { class: 'eyebrow' }, `${cert.vendor} · ${cert.code}`),
    h('h1', {}, cert.title),
    md('p', cert.description, { class: 'muted' }),
    notice,
    streakCard({ compact: true }),

    h('div', { class: 'grid' },
      h('div', { class: 'card' }, h('div', { class: 'small muted' }, 'Overall progress'), h('div', { class: 'score-big' }, `${st.percent}%`), progressBar(st.percent), h('div', { class: 'small muted', style: { marginTop: '6px' } }, `${st.sectionsComplete} of ${st.sectionsTotal} sections complete`)),
      h('a', { class: 'card link', href: link('cert', cert.id, 'flashcards') }, h('div', { class: 'small muted' }, 'Flashcards due'), h('div', { class: 'score-big' }, String(due)), h('div', { class: 'small muted' }, 'Spaced-repetition reviews waiting')),
      h('a', { class: 'card link', href: link('cert', cert.id, 'exam') }, h('div', { class: 'small muted' }, 'Sample exam'),
        h('div', { class: 'score-big' }, lastExam ? `${lastExam.percent}%` : st.examUnlocked ? 'Ready' : '🔒'),
        h('div', { class: 'small muted' }, lastExam ? `Last attempt · ${progress.exams.length} total` : st.examUnlocked ? 'Unlocked' : 'Unlocks when all sections are complete')),
    ),

    next ? h('a', { class: 'card link', href: next.href, style: { marginTop: '14px', borderColor: 'var(--accent)' } },
      h('div', { class: 'eyebrow' }, 'Up next'), h('h3', { style: { margin: '4px 0' } }, next.label), h('div', { class: 'small muted' }, next.sub)) : null,

    cert.exam ? [
      h('h2', {}, 'About the exam'),
      h('table', { class: 'data' }, h('tbody', {},
        cert.exam.questions ? h('tr', {}, h('th', {}, 'Questions'), h('td', {}, cert.exam.questionsNote || String(cert.exam.questions))) : null,
        cert.exam.minutes ? h('tr', {}, h('th', {}, 'Time'), h('td', {}, `${cert.exam.minutes} minutes`)) : null,
        cert.exam.passingScore ? h('tr', {}, h('th', {}, 'Passing score'), h('td', {}, `${cert.exam.passingScore} (scaled ${cert.exam.scale?.join('–')})`)) : cert.exam.passingNote ? h('tr', {}, h('th', {}, 'Passing score'), h('td', {}, cert.exam.passingNote)) : null,
        cert.exam.format ? h('tr', {}, h('th', {}, 'Format'), md('td', cert.exam.format)) : null,
        cert.exam.guideUrl ? h('tr', {}, h('th', {}, 'Official guide'), h('td', {}, h('a', { href: cert.exam.guideUrl, target: '_blank', rel: 'noopener' }, 'Exam guide ↗'))) : null,
      )),
    ] : null,

    cert.domains.length ? [
      h('h2', {}, 'Exam domains'),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, h('th', {}, 'Domain'), h('th', {}, 'Weight'), h('th', {}, 'Your last exam'))),
        h('tbody', {}, cert.domains.map((d) => {
          const r = lastExam?.byDomain?.[d.id];
          return h('tr', {}, h('td', {}, d.name), h('td', {}, `${d.weight}%`), h('td', {}, r ? `${pct(r.correct, r.total)}% (${r.correct}/${r.total})` : '—'));
        }))),
    ] : null,

    h('h2', {}, 'Study plan'),
    cert.sections.map((s) => {
      const ss = sectionStatus(cert, s, progress, settings);
      const locked = isSectionLocked(cert, s, progress, settings);
      const domains = [...new Set(s.chapters.flatMap((c) => c.domains || []))];
      return h(locked ? 'div' : 'a', { class: `card ${locked ? 'disabled' : 'link'}`, href: locked ? null : link('cert', cert.id, 'section', s.id) },
        h('div', { class: 'row between' },
          h('div', {}, h('div', { class: 'eyebrow' }, `Section ${s._index + 1}`), h('h3', { style: { margin: '2px 0' } }, s.title)),
          locked ? h('span', { class: 'badge' }, '🔒 Locked') : ss.complete ? h('span', { class: 'badge good' }, '✓ Complete') : h('span', { class: 'badge accent' }, `${ss.percent}%`)),
        md('p', s.summary, { class: 'small muted' }),
        h('div', { class: 'row small muted' },
          h('span', {}, `${ss.read}/${ss.total} chapters`), '·',
          h('span', {}, ss.quiz ? `Quiz best ${ss.quiz.best}%` : 'Quiz not taken'),
          domains.length ? ['·', h('span', {}, domains.map((d) => domainName(cert, d)).join(', '))] : null),
        progressBar(ss.percent, ss.complete ? 'good' : ''));
    }),
    settings.strictMode ? h('p', { class: 'small muted' }, 'Strict mode is on: each section unlocks after the previous one is complete. You can change this in ', h('a', { href: '#/settings' }, 'Settings'), '.') : null,
    h('p', { class: 'small muted', style: { marginTop: '24px' } }, `Content version ${cert._version}. `, reportLink({ kind: 'cert', cert, text: 'General feedback' }, 'Suggest a topic or report a problem')),
  );
}
