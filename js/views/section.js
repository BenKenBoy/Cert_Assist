import { h, md, progressBar } from '../core/dom.js';
import { sectionStatus, isSectionLocked, effectiveCards } from '../core/registry.js';
import { getProgress, getSettings } from '../core/store.js';
import { link } from '../core/router.js';

export function lockedNotice(cert, section) {
  const prev = cert.sections[section._index - 1];
  return h('div', {},
    h('h1', {}, `🔒 ${section.title}`),
    h('p', {}, 'This section unlocks once you complete ', h('a', { href: link('cert', cert.id, 'section', prev.id) }, prev.title), ' (read every chapter and pass its quiz).'),
    h('p', { class: 'small muted' }, 'Prefer to jump around? Turn off strict mode in ', h('a', { href: '#/settings' }, 'Settings'), '.'));
}

export function sectionView({ cert, params }) {
  const s = cert._sections.get(params.sectionId);
  if (!s) throw new Error('Section not found.');
  if (isSectionLocked(cert, s)) return lockedNotice(cert, s);
  const progress = getProgress(cert.id);
  const settings = getSettings();
  const st = sectionStatus(cert, s, progress, settings);
  const cards = effectiveCards(cert, progress, s.id);

  return h('div', {},
    h('div', { class: 'breadcrumb' }, h('a', { href: link('cert', cert.id) }, cert.code), ` › Section ${s._index + 1}`),
    h('h1', {}, s.title),
    md('p', s.summary, { class: 'muted' }),
    progressBar(st.percent, st.complete ? 'good' : ''),
    s.objectives?.length ? [h('h2', {}, 'Learning objectives'), h('ul', {}, s.objectives.map((o) => md('li', o)))] : null,

    h('h2', {}, 'Chapters'),
    s.chapters.map((c, i) => h('a', { class: 'card link', href: link('cert', cert.id, 'chapter', c.id) },
      h('div', { class: 'row between' },
        h('strong', {}, `${s._index + 1}.${i + 1}  ${c.title}`),
        h('span', { class: 'row small' },
          progress.updated[c.id] ? h('span', { class: 'badge warn' }, 'Updated') : null,
          st.newChapters.includes(c.id) ? h('span', { class: 'badge accent' }, 'New') : null,
          progress.chapters[c.id] ? h('span', { class: 'badge good' }, '✓ Read') : h('span', { class: 'badge' }, `~${c.minutes || 10} min`))),
      c.summary ? md('div', c.summary, { class: 'small muted' }) : null)),

    h('h2', {}, 'Practice & review'),
    h('div', { class: 'grid' },
      h('a', { class: 'card link', href: link('cert', cert.id, 'quiz', s.id) },
        h('h3', {}, 'Section quiz'),
        h('p', { class: 'small muted' }, `${s.quiz.length} questions · pass mark ${settings.sectionPassPercent}%`),
        st.quiz ? h('span', { class: `badge ${st.quizPassed ? 'good' : 'warn'}` }, `Best ${st.quiz.best}% · ${st.quiz.attempts} attempt(s)`) : h('span', { class: 'badge' }, 'Not attempted')),
      h('a', { class: 'card link', href: link('cert', cert.id, 'cheatsheet', s.id) },
        h('h3', {}, 'Cheat sheet'), h('p', { class: 'small muted' }, 'High-yield facts on one printable page.')),
      h('a', { class: 'card link', href: `${link('cert', cert.id, 'flashcards')}?section=${s.id}` },
        h('h3', {}, 'Flashcards'), h('p', { class: 'small muted' }, `${cards.length} cards · edit or add your own`)),
    ),
  );
}
