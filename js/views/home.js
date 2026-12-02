import { h, md, progressBar } from '../core/dom.js';
import { listCerts, certStatus } from '../core/registry.js';
import { link } from '../core/router.js';
import { streakCard } from './streak.js';

export function homeView() {
  const certs = listCerts();
  const active = certs.filter((c) => c.status !== 'planned');
  const planned = certs.filter((c) => c.status === 'planned');
  const card = (c) => {
    const st = c.sections.length ? certStatus(c) : null;
    const inner = [
      h('div', { class: 'eyebrow' }, `${c.vendor} · ${c.code}`),
      h('h3', { style: { marginTop: '6px' } }, c.title),
      md('p', c.description, { class: 'small muted' }),
      st ? h('div', {}, h('div', { class: 'row between small muted' }, h('span', {}, `${st.sectionsComplete}/${st.sectionsTotal} sections`), h('span', {}, `${st.percent}%`)), progressBar(st.percent)) : h('span', { class: 'badge' }, 'Planned'),
    ];
    return c.status === 'planned' ? h('div', { class: 'card disabled' }, inner) : h('a', { class: 'card link', href: link('cert', c.id) }, inner);
  };
  return h('div', {},
    h('h1', {}, 'Certifications'),
    streakCard(),
    h('p', { class: 'muted' }, 'Pick a certification. Work through sections in order: read each chapter, pass the section quiz, then drill flashcards and cheat sheets. When every section is complete, sit the timed sample exam.'),
    h('div', { class: 'grid' }, active.map(card)),
    planned.length ? [h('h2', {}, 'On the roadmap'), h('div', { class: 'grid' }, planned.map(card))] : null,
  );
}
