import { h, md } from '../core/dom.js';
import { link } from '../core/router.js';

function sheet(cert, s) {
  return h('section', { class: 'card', style: { marginBottom: '14px' } },
    h('div', { class: 'row between' }, h('h2', { style: { marginTop: 0 } }, `${s._index + 1}. ${s.title}`),
      h('a', { class: 'small no-print', href: link('cert', cert.id, 'section', s.id) }, 'Open section')),
    s.cheatsheet.length ? s.cheatsheet.map((grp) => [
      h('h3', {}, grp.heading),
      grp.table ? h('table', { class: 'data' }, h('thead', {}, h('tr', {}, grp.table.head.map((c) => md('th', c)))), h('tbody', {}, grp.table.rows.map((r) => h('tr', {}, r.map((c) => md('td', c)))))) : null,
      grp.items ? h('ul', { class: 'prose' }, grp.items.map((i) => md('li', i))) : null,
    ]) : h('p', { class: 'muted' }, 'No cheat sheet for this section yet.'));
}

export function cheatsheetView({ cert, params }) {
  const all = params.sectionId === 'all';
  const sections = all ? cert.sections : [cert._sections.get(params.sectionId)].filter(Boolean);
  if (!sections.length) throw new Error('Section not found.');
  return h('div', {},
    h('div', { class: 'row between no-print' },
      h('div', { class: 'breadcrumb' }, h('a', { href: link('cert', cert.id) }, cert.code), ' › Cheat sheets'),
      h('button', { class: 'btn sm', onclick: () => window.print() }, '🖨 Print / save PDF')),
    h('h1', {}, all ? `${cert.code} cheat sheets` : `Cheat sheet: ${sections[0].title}`),
    all ? h('p', { class: 'muted' }, 'Every section’s high-yield facts on one page — review the night before your exam.') : null,
    sections.map((s) => sheet(cert, s)),
  );
}
