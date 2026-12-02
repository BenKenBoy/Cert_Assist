import { h, md } from '../core/dom.js';
import { isSectionLocked, domainName } from '../core/registry.js';
import { getProgress, update } from '../core/store.js';
import { link, navigate } from '../core/router.js';
import { renderBlocks } from '../render/blocks.js';
import { lockedNotice } from './section.js';
import { reportLink } from './report.js';
import { recordActivity } from '../core/activity.js';

export function chapterView({ cert, params, refreshChrome }) {
  const c = cert._chapters.get(params.chapterId);
  if (!c) throw new Error('Chapter not found.');
  const s = c._section;
  if (isSectionLocked(cert, s)) return lockedNotice(cert, s);

  const ctx = {
    cert,
    getSimState: (k) => getProgress(cert.id).sims[k],
    setSimState: (k, v) => update(cert.id, (p) => { p.sims[k] = v; }),
  };
  const done = () => !!getProgress(cert.id).chapters[c.id];
  // Content changed since the learner completed this chapter: say so once, then clear the flag.
  const updatedAt = getProgress(cert.id).updated[c.id];
  if (updatedAt) update(cert.id, (p) => { delete p.updated[c.id]; });

  // Linear "next" through the section, then to the quiz.
  const nextChapter = s.chapters[c._index + 1];
  const prevChapter = s.chapters[c._index - 1];
  const nextHref = nextChapter ? link('cert', cert.id, 'chapter', nextChapter.id) : link('cert', cert.id, 'quiz', s.id);
  const nextLabel = nextChapter ? `Next: ${nextChapter.title} →` : 'Take the section quiz →';

  const status = h('span');
  const paint = () => { status.replaceChildren(done() ? h('span', { class: 'badge good' }, '✓ Completed') : h('span', { class: 'badge' }, `~${c.minutes || 10} min read`)); };
  paint();

  return h('article', {},
    h('div', { class: 'breadcrumb' }, h('a', { href: link('cert', cert.id) }, cert.code), ' › ', h('a', { href: link('cert', cert.id, 'section', s.id) }, s.title), ` › Chapter ${c._index + 1}`),
    h('h1', {}, c.title),
    h('div', { class: 'row small' }, status, (c.domains || []).map((d) => h('span', { class: 'badge accent' }, domainName(cert, d)))),
    c.summary ? md('p', c.summary, { class: 'muted' }) : null,
    updatedAt ? h('div', { class: 'callout note' }, h('div', { class: 'callout-title' }, 'Updated since you completed it'), 'This chapter’s content was revised after you marked it complete. It’s still counted as complete — a quick re-read is worthwhile.') : null,
    renderBlocks(c.blocks || [], ctx),
    h('p', { class: 'small muted no-print' }, 'Spotted a mistake or something out of date? ',
      reportLink({ kind: 'chapter', cert, id: c.id, text: c.title, where: `Section ${s._index + 1}: ${s.title}`, itemVersion: cert._fp?.chapters[c.id] })),
    h('hr'),
    h('div', { class: 'row between no-print' },
      prevChapter ? h('a', { class: 'btn', href: link('cert', cert.id, 'chapter', prevChapter.id) }, `← ${prevChapter.title}`) : h('span'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => { update(cert.id, (p) => { if (p.chapters[c.id]) { delete p.chapters[c.id]; delete p.sectionsDone[s.id]; } else { p.chapters[c.id] = Date.now(); recordActivity('chapter'); } }); paint(); refreshChrome(); } }, 'Toggle complete'),
        h('button', { class: 'btn primary', onclick: () => { update(cert.id, (p) => { if (!p.chapters[c.id]) { p.chapters[c.id] = Date.now(); recordActivity('chapter'); } }); navigate(nextHref.slice(1)); } }, `Mark complete · ${nextLabel}`))),
  );
}
