// Renders chapter content blocks. Adding a new block type = add a case here + document it in
// docs/ADDING_A_CERTIFICATION.md + teach scripts/validate.mjs about it.

import { h, md, inline } from '../core/dom.js';
import { renderDiagram } from './diagram.js';
import { mountSim } from '../sims/index.js';

export const BLOCK_TYPES = ['p', 'h', 'list', 'callout', 'table', 'code', 'diagram', 'qa', 'sim'];

export function renderBlocks(blocks, ctx) {
  return h('div', { class: 'prose' }, blocks.map((b) => renderBlock(b, ctx)));
}

export function renderBlock(b, ctx) {
  switch (b.type) {
    case 'p': return md('p', b.text);
    case 'h': return md(b.level === 3 ? 'h3' : 'h2', b.text);
    case 'list': return h(b.ordered ? 'ol' : 'ul', {}, b.items.map((i) => md('li', i)));
    case 'callout': {
      const titles = { exam: 'Exam tip', tip: 'Tip', warning: 'Watch out', note: 'Note' };
      return h('div', { class: `callout ${b.variant || 'note'}` },
        h('div', { class: 'callout-title' }, b.title || titles[b.variant] || 'Note'),
        md('div', b.text));
    }
    case 'table':
      return h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, b.head.map((c) => md('th', c)))),
        h('tbody', {}, b.rows.map((r) => h('tr', {}, r.map((c) => md('td', c))))));
    case 'code': return h('pre', {}, h('code', {}, b.text));
    case 'diagram': {
      const spec = b.spec || ctx.cert.diagrams[b.id];
      if (!spec) return h('p', { class: 'muted' }, `[missing diagram: ${b.id}]`);
      return renderDiagram(spec, b.caption);
    }
    case 'qa':
      return h('details', { class: 'qa' }, h('summary', { html: inline(b.q) }), md('div', b.a, { class: 'qa-body' }));
    case 'sim': {
      const host = h('div');
      mountSim(b.id, host, b.props || {}, ctx);
      return host;
    }
    default:
      return h('p', { class: 'muted' }, `[unknown block type: ${b.type}]`);
  }
}
