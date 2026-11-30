// Performance-based question renderers: ordering and drag-and-drop matching.
// Native drag-and-drop for mouse users, plus click/tap-to-place and keyboard controls so the
// questions work on touch screens and without a pointer.

import { h, clear, put, inline } from '../core/dom.js';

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
