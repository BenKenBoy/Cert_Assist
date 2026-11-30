// Declarative, interactive SVG diagrams. Content authors describe boxes, groups and edges as data;
// clicking a node reveals its `info` text. Theme-aware via CSS classes (.dg-*) in app.css.
//
// spec = {
//   size: [width, height],
//   groups: [{ x, y, w, h, label, cls: 'dash'|'accent'|'box' }],      // containers (VPC, AZ, Region…)
//   nodes:  [{ id, x, y, w, h, label, sub, cls: 'box'|'accent'|'good'|'warn'|'bad', info }],
//   edges:  [{ from, to, label, dashed }],
//   texts:  [{ x, y, text, cls: 'label'|'title'|'text', anchor }]
// }

import { h, inline } from '../core/dom.js';

const SVGNS = 'http://www.w3.org/2000/svg';
let uid = 0;

function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  kids.flat().forEach((k) => k != null && el.append(k instanceof Node ? k : document.createTextNode(String(k))));
  return el;
}

/** Point where the segment from rect centre towards (tx,ty) exits the rect. */
function edgePoint(n, tx, ty) {
  const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
  const dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return [cx, cy];
  const sx = dx ? (n.w / 2) / Math.abs(dx) : Infinity;
  const sy = dy ? (n.h / 2) / Math.abs(dy) : Infinity;
  const t = Math.min(sx, sy);
  return [cx + dx * t, cy + dy * t];
}

export function renderDiagram(spec, caption) {
  const id = `dg${++uid}`;
  const [W, H] = spec.size || [640, 320];
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': caption || 'Diagram' });
  svg.append(s('defs', {}, s('marker', { id: `${id}-arrow`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
    s('path', { d: 'M0,0 L10,5 L0,10 z', fill: 'var(--muted)' }))));

  for (const g of spec.groups || []) {
    svg.append(s('rect', { x: g.x, y: g.y, width: g.w, height: g.h, rx: 10, class: `dg-${g.cls || 'dash'}` }));
    if (g.label) svg.append(s('text', { x: g.x + 10, y: g.y + 18, class: 'dg-title' }, g.label));
  }

  const nodes = new Map((spec.nodes || []).map((n) => [n.id, { w: 120, h: 48, ...n }]));
  for (const e of spec.edges || []) {
    const a = nodes.get(e.from), b = nodes.get(e.to);
    if (!a || !b) continue;
    const [x1, y1] = edgePoint(a, b.x + b.w / 2, b.y + b.h / 2);
    const [x2, y2] = edgePoint(b, a.x + a.w / 2, a.y + a.h / 2);
    svg.append(s('line', { x1, y1, x2, y2, class: 'dg-line', 'stroke-dasharray': e.dashed ? '5 4' : null, 'marker-end': `url(#${id}-arrow)`, 'marker-start': e.both ? `url(#${id}-arrow)` : null }));
    if (e.label) svg.append(s('text', { x: (x1 + x2) / 2 + 4, y: (y1 + y2) / 2 - 5, class: 'dg-label' }, e.label));
  }

  const info = h('div', { class: 'dg-info muted', 'aria-live': 'polite' }, 'Click a component to learn what it does.');
  let active = null;
  for (const n of nodes.values()) {
    const g = s('g', { class: n.info ? 'dg-hot' : '', tabindex: n.info ? 0 : null, role: n.info ? 'button' : null });
    g.append(s('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 8, class: `dg-${n.cls || 'box'}` }));
    const cy = n.y + n.h / 2 + (n.sub ? -3 : 4);
    g.append(s('text', { x: n.x + n.w / 2, y: cy, 'text-anchor': 'middle', class: 'dg-text' }, n.label));
    if (n.sub) g.append(s('text', { x: n.x + n.w / 2, y: cy + 15, 'text-anchor': 'middle', class: 'dg-label' }, n.sub));
    if (n.info) {
      const show = () => {
        active?.classList.remove('on'); active = g; g.classList.add('on');
        info.classList.remove('muted');
        info.innerHTML = `<strong>${inline(n.label)}</strong> — ${inline(n.info)}`;
      };
      g.addEventListener('click', show);
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); show(); } });
    }
    svg.append(g);
  }

  for (const t of spec.texts || []) svg.append(s('text', { x: t.x, y: t.y, class: `dg-${t.cls || 'label'}`, 'text-anchor': t.anchor || 'start' }, t.text));

  const hasInfo = [...nodes.values()].some((n) => n.info);
  return h('figure', { class: 'diagram' }, svg, hasInfo ? info : null, caption ? h('figcaption', { html: inline(caption) }) : null);
}
