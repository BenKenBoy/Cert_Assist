// Performance-based question renderers: ordering and drag-and-drop matching.
// Native drag-and-drop for mouse users, plus click/tap-to-place and keyboard controls so the
// questions work on touch screens and without a pointer.

import { h, clear, put, inline } from '../core/dom.js';
import { blankCorrect } from '../core/quiz-engine.js';

let uid = 0;

// ------------------------------------------------------------------ ordering
export function renderOrder({ q, order, selected = [], onChange, reveal = false }) {
  const arr = selected.length === q.items.length ? [...selected] : [...order];
  const wrap = h('div', { class: 'pbq' });
  const id = `pbq${++uid}`;

  if (reveal) {
    const answered = selected.length === q.items.length;
    put(wrap, h('div', { class: 'pbq-cols' },
      h('div', {}, h('div', { class: 'pbq-label' }, 'Your order'),
        answered ? h('ol', { class: 'pbq-order locked' }, selected.map((orig, pos) => h('li', { class: orig === pos ? 'correct' : 'incorrect' },
          h('span', { class: 'pbq-mark', 'aria-label': orig === pos ? 'correct position' : 'wrong position' }, orig === pos ? '✓' : '✗'), h('span', { html: inline(q.items[orig]) }))))
          : h('p', { class: 'muted small' }, 'Not answered.')),
      h('div', {}, h('div', { class: 'pbq-label' }, 'Correct order'),
        h('ol', { class: 'pbq-order locked' }, q.items.map((t) => h('li', { class: 'correct' }, h('span', { html: inline(t) })))))));
    return wrap;
  }

  const list = h('ol', { class: 'pbq-order', id, 'aria-label': 'Items to put in order' });
  const status = h('div', { class: 'sr-only', 'aria-live': 'polite' });
  let dragFrom = null;

  const move = (from, to, focusDir) => {
    if (to < 0 || to >= arr.length || from === to) return;
    const [x] = arr.splice(from, 1);
    arr.splice(to, 0, x);
    onChange?.([...arr]);
    paint();
    status.textContent = `${q.items[x].replace(/[*`]/g, '')} moved to position ${to + 1} of ${arr.length}.`;
    if (focusDir) list.children[to]?.querySelector(`[data-dir="${focusDir}"]`)?.focus();
  };

  function paint() {
    clear(list);
    arr.forEach((orig, pos) => {
      const li = h('li', { draggable: 'true', class: 'pbq-item' },
        h('span', { class: 'pbq-handle', 'aria-hidden': 'true' }, '⠿'),
        h('span', { class: 'pbq-text', html: inline(q.items[orig]) }),
        h('span', { class: 'pbq-moves' },
          h('button', { type: 'button', class: 'btn sm', 'data-dir': 'up', disabled: pos === 0, 'aria-label': `Move up: ${q.items[orig].replace(/[*`]/g, '')}`, onclick: () => move(pos, pos - 1, 'up') }, '↑'),
          h('button', { type: 'button', class: 'btn sm', 'data-dir': 'down', disabled: pos === arr.length - 1, 'aria-label': `Move down: ${q.items[orig].replace(/[*`]/g, '')}`, onclick: () => move(pos, pos + 1, 'down') }, '↓')));
      li.addEventListener('dragstart', (e) => { dragFrom = pos; li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(pos)); });
      li.addEventListener('dragend', () => { li.classList.remove('dragging'); list.querySelectorAll('.drop-before,.drop-after').forEach((n) => n.classList.remove('drop-before', 'drop-after')); });
      li.addEventListener('dragover', (e) => {
        if (dragFrom == null) return;
        e.preventDefault();
        const r = li.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
        li.classList.toggle('drop-after', after); li.classList.toggle('drop-before', !after);
      });
      li.addEventListener('dragleave', () => li.classList.remove('drop-before', 'drop-after'));
      li.addEventListener('drop', (e) => {
        e.preventDefault();
        if (dragFrom == null) return;
        const r = li.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
        let to = pos + (after ? 1 : 0);
        if (dragFrom < to) to--;
        const from = dragFrom; dragFrom = null;
        move(from, to);
      });
      put(list, li);
    });
  }
  paint();
  put(wrap, h('p', { class: 'pbq-hint small muted' }, 'Drag the items into the correct order, or use the ↑ ↓ buttons.'), list, status,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn sm', onclick: () => { arr.splice(0, arr.length, ...order); onChange?.([]); paint(); } }, 'Reset')));
  return wrap;
}

// ------------------------------------------------------------------ drag-and-drop matching
export function renderMatch({ q, order, selected = [], onChange, reveal = false }) {
  const resp = selected.length === q.items.length ? [...selected] : q.items.map(() => null);
  const wrap = h('div', { class: 'pbq' });
  const hasDistractors = q.items.some((it) => it.target == null);

  if (reveal) {
    const answered = selected.some((t) => t != null);
    const chip = (i) => {
      const it = q.items[i], mine = resp[i] ?? null, ok = mine === (it.target ?? null);
      return h('span', { class: `pbq-chip locked ${ok ? 'correct' : 'incorrect'}` }, h('span', { class: 'pbq-mark' }, ok ? '✓' : '✗'), ' ', h('span', { html: inline(it.text) }),
        ok ? null : h('span', { class: 'small' }, ` → ${it.target == null ? 'not used' : q.targets[it.target]}`));
    };
    put(wrap,
      answered ? null : h('p', { class: 'muted small' }, 'Not answered.'),
      h('div', { class: 'pbq-targets' }, q.targets.map((t, ti) => h('div', { class: 'pbq-zone locked' }, h('div', { class: 'pbq-zone-title', html: inline(t) }),
        h('div', { class: 'pbq-zone-body' }, order.filter((i) => resp[i] === ti).map(chip))))),
      order.some((i) => resp[i] == null) ? h('div', { class: 'pbq-bank locked' }, h('div', { class: 'pbq-label' }, 'Left unplaced'), h('div', { class: 'pbq-zone-body' }, order.filter((i) => resp[i] == null).map(chip))) : null,
      h('details', { class: 'small', open: !answered }, h('summary', {}, 'Correct placement'),
        h('ul', {}, q.targets.map((t, ti) => h('li', {}, h('strong', { html: inline(t) }), ': ', q.items.filter((it) => it.target === ti).map((it) => it.text.replace(/[*`]/g, '')).join(', '))),
          hasDistractors ? h('li', {}, h('strong', {}, 'Not used'), ': ', q.items.filter((it) => it.target == null).map((it) => it.text.replace(/[*`]/g, '')).join(', ')) : null)));
    return wrap;
  }

  let picked = null;      // item index selected for tap-to-place
  let dragItem = null;
  const status = h('div', { class: 'sr-only', 'aria-live': 'polite' });
  const board = h('div');

  const place = (i, target) => {
    resp[i] = target;
    picked = null;
    onChange?.(resp.some((t) => t != null) ? [...resp] : []);
    status.textContent = `${q.items[i].text.replace(/[*`]/g, '')} ${target == null ? 'returned to the item bank' : `placed in ${q.targets[target].replace(/[*`]/g, '')}`}.`;
    paint();
    board.querySelector(`[data-item="${i}"]`)?.focus();
  };

  const chip = (i) => {
    const b = h('button', { type: 'button', class: `pbq-chip ${picked === i ? 'picked' : ''}`, draggable: 'true', 'aria-pressed': String(picked === i),
      onclick: (e) => { e.stopPropagation(); picked = picked === i ? null : i; paint(); board.querySelector(`[data-item="${i}"]`)?.focus(); } },
    h('span', { html: inline(q.items[i].text) }));
    b.dataset.item = i;
    b.addEventListener('dragstart', (e) => { dragItem = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); b.classList.add('dragging'); });
    b.addEventListener('dragend', () => { dragItem = null; b.classList.remove('dragging'); board.querySelectorAll('.over').forEach((n) => n.classList.remove('over')); });
    return b;
  };

  const zone = (cls, title, target, items) => {
    const z = h('div', { class: cls, role: 'group', 'aria-label': title.replace(/[*`]/g, '') },
      h('div', { class: 'pbq-zone-title' }, h('span', { html: inline(title) }),
        picked != null && resp[picked] !== target ? h('button', { type: 'button', class: 'btn sm pbq-here', onclick: (e) => { e.stopPropagation(); place(picked, target); } }, target == null ? 'Return here' : 'Place here') : null),
      h('div', { class: 'pbq-zone-body' }, items.length ? items.map(chip) : h('span', { class: 'muted small' }, target == null ? 'All items placed.' : 'Drop items here')));
    z.addEventListener('click', () => { if (picked != null && resp[picked] !== target) place(picked, target); });
    z.addEventListener('dragover', (e) => { if (dragItem == null) return; e.preventDefault(); z.classList.add('over'); });
    z.addEventListener('dragleave', (e) => { if (!z.contains(e.relatedTarget)) z.classList.remove('over'); });
    z.addEventListener('drop', (e) => { e.preventDefault(); z.classList.remove('over'); if (dragItem != null) { const i = dragItem; dragItem = null; place(i, target); } });
    return z;
  };

  function paint() {
    clear(board);
    put(board,
      zone(`pbq-bank ${picked != null ? 'armed' : ''}`, 'Item bank', null, order.filter((i) => resp[i] == null)),
      h('div', { class: 'pbq-targets' }, q.targets.map((t, ti) => zone(`pbq-zone ${picked != null ? 'armed' : ''}`, t, ti, order.filter((i) => resp[i] === ti)))));
  }
  paint();
  put(wrap,
    h('p', { class: 'pbq-hint small muted' }, `Drag each item to where it belongs, or tap an item and then tap its destination.${hasDistractors ? ' Not every item is used.' : ''} A box can hold more than one item.`),
    board, status,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn sm', onclick: () => { resp.fill(null); picked = null; onChange?.([]); paint(); } }, 'Reset')));
  return wrap;
}

// ------------------------------------------------------------------ fill in the blanks

export function renderFill({ q, selected = [], onChange, reveal = false }) {
  const resp = selected.length === q.blanks.length ? [...selected] : q.blanks.map(() => '');
  const emit = () => onChange?.(resp.some((v) => String(v ?? '').trim()) ? [...resp] : []);
  const label = (i) => q.blanks[i].label || `Blank ${i + 1}`;

  const blank = (i) => {
    const b = q.blanks[i];
    if (reveal) {
      const ok = blankCorrect(b, resp[i]);
      return h('span', { class: `pbq-blank ${ok ? 'correct' : 'incorrect'}`, title: label(i) },
        h('span', { class: 'pbq-mark' }, ok ? '✓' : '✗'), ' ', resp[i] ? String(resp[i]) : '—',
        ok ? null : h('span', { class: 'pbq-expected' }, ` → ${b.accept[0]}`));
    }
    if (b.options) {
      return h('select', { class: 'pbq-input', 'aria-label': label(i), onchange: (e) => { resp[i] = e.target.value; emit(); } },
        h('option', { value: '' }, '—'), b.options.map((o) => h('option', { value: o, selected: resp[i] === o }, o)));
    }
    const inp = h('input', { type: 'text', class: 'pbq-input', 'aria-label': label(i), spellcheck: false, autocomplete: 'off', placeholder: b.placeholder || '', style: { width: `${Math.max(6, b.width || 10) + 3}ch` }, oninput: (e) => { resp[i] = e.target.value; emit(); } });
    inp.value = resp[i] || '';
    return inp;
  };

  const cell = (c) => (c && typeof c === 'object' && 'blank' in c ? blank(c.blank) : h('span', { html: inline(String(c)) }));
  const body = [];
  if (q.table) {
    body.push(h('div', { class: 'pbq-table-wrap' }, h('table', { class: 'data pbq-fill-table' },
      h('thead', {}, h('tr', {}, q.table.head.map((x) => h('th', {}, x)))),
      h('tbody', {}, q.table.rows.map((row) => h('tr', {}, row.map((c) => h('td', {}, cell(c)))))))));
  }
  if (q.template) {
    body.push(h('div', { class: 'pbq-template', role: 'group', 'aria-label': 'Configuration' }, q.template.map((line) => {
      const parts = String(line).split(/(\{\{\d+\}\})/);
      return h('div', { class: 'pbq-line' }, parts.map((p) => {
        const m = p.match(/^\{\{(\d+)\}\}$/);
        return m ? blank(+m[1]) : p ? h('span', {}, p) : null;
      }));
    })));
  }
  return h('div', { class: 'pbq' },
    reveal ? null : h('p', { class: 'pbq-hint small muted' }, q.blanks.some((b) => !b.options) ? 'Choose or type the value for each blank. Typed answers ignore capitalisation and extra spaces.' : 'Choose the value for each blank.'),
    body);
}

// ------------------------------------------------------------------ hotspot (click on the diagram)
function edgeEnd(n, tx, ty) {
  const cx = n.x + n.w / 2, cy = n.y + n.h / 2, dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return [cx, cy];
  const t = Math.min(dx ? n.w / 2 / Math.abs(dx) : Infinity, dy ? n.h / 2 / Math.abs(dy) : Infinity);
  return [cx + dx * t, cy + dy * t];
}

export function renderHotspot({ q, selected = [], onChange, reveal = false }) {
  const SV = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs = {}, text) => { const e = document.createElementNS(SV, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
  const d = q.diagram, single = q.answer.length === 1, want = new Set(q.answer);
  const sel = new Set(selected);
  const nodes = new Map(d.nodes.map((n) => [n.id, { w: 120, h: 44, ...n }]));
  const [W, H] = d.size || [640, 320];
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'hs-svg', role: 'group', 'aria-label': 'Clickable diagram' });
  const counter = h('div', { class: 'small muted' });
  const status = h('div', { class: 'sr-only', 'aria-live': 'polite' });
  const paintCounter = () => { counter.textContent = single ? (sel.size ? `Selected: ${nodes.get([...sel][0]).label}` : 'Nothing selected yet.') : `Selected ${sel.size} of ${q.answer.length}.`; };

  for (const g of d.groups || []) {
    svg.append(sv('rect', { x: g.x, y: g.y, width: g.w, height: g.h, rx: 10, class: 'hs-group' }));
    if (g.label) svg.append(sv('text', { x: g.x + 10, y: g.y + 18, class: 'hs-group-label' }, g.label));
  }
  for (const e of d.edges || []) {
    const a = nodes.get(e.from), b = nodes.get(e.to);
    const [x1, y1] = edgeEnd(a, b.x + b.w / 2, b.y + b.h / 2), [x2, y2] = edgeEnd(b, a.x + a.w / 2, a.y + a.h / 2);
    svg.append(sv('line', { x1, y1, x2, y2, class: 'hs-edge', 'stroke-dasharray': e.dashed ? '5 4' : null }));
  }
  for (const t of d.texts || []) svg.append(sv('text', { x: t.x, y: t.y, class: 'hs-text', 'text-anchor': t.anchor || 'start' }, t.text));

  const els = new Map();
  for (const n of nodes.values()) {
    const g = sv('g', { class: 'hs-node', 'data-id': n.id });
    g.append(sv('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 8 }));
    const cy = n.y + n.h / 2 + (n.sub ? -3 : 4);
    const tx = n.align === 'left' ? n.x + 12 : n.x + n.w / 2, anchor = n.align === 'left' ? 'start' : 'middle';
    g.append(sv('text', { x: tx, y: cy, 'text-anchor': anchor, class: 'hs-label' }, n.label));
    if (n.sub) g.append(sv('text', { x: tx, y: cy + 15, 'text-anchor': anchor, class: 'hs-sub' }, n.sub));
    if (reveal) {
      const s = sel.has(n.id), r = want.has(n.id);
      if (s && r) g.classList.add('correct'); else if (s) g.classList.add('wrong'); else if (r) g.classList.add('missed');
      const mark = s && r ? '✓' : s ? '✗' : r ? '◌' : '';
      if (mark) g.append(sv('text', { x: n.x + n.w - 8, y: n.y + 15, 'text-anchor': 'end', class: 'hs-mark' }, mark));
    } else {
      g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button');
      g.setAttribute('aria-label', `${n.label}${n.sub ? ` — ${n.sub}` : ''}`);
      const toggle = () => {
        if (single) { const was = sel.has(n.id); sel.clear(); if (!was) sel.add(n.id); }
        else if (sel.has(n.id)) sel.delete(n.id); else sel.add(n.id);
        for (const [id, el] of els) { el.classList.toggle('selected', sel.has(id)); el.setAttribute('aria-pressed', String(sel.has(id))); }
        status.textContent = `${n.label} ${sel.has(n.id) ? 'selected' : 'deselected'}.`;
        paintCounter();
        onChange?.([...sel]);
      };
      g.addEventListener('click', toggle);
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } });
      g.classList.toggle('selected', sel.has(n.id)); g.setAttribute('aria-pressed', String(sel.has(n.id)));
    }
    els.set(n.id, g);
    svg.append(g);
  }
  paintCounter();
  return h('div', { class: 'pbq' },
    reveal ? h('p', { class: 'small muted' }, '✓ correct selection · ✗ wrong selection · ◌ should have been selected')
      : h('p', { class: 'pbq-hint small muted' }, single ? 'Click (or tab to and press Enter on) the correct part of the diagram.' : `Click to select ${q.answer.length} parts of the diagram; click again to deselect.`),
    h('div', { class: 'hs-wrap' }, svg), reveal ? null : counter, status,
    reveal ? null : h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn sm', onclick: () => { sel.clear(); for (const el of els.values()) { el.classList.remove('selected'); el.setAttribute('aria-pressed', 'false'); } paintCounter(); onChange?.([]); } }, 'Clear selection')));
}
