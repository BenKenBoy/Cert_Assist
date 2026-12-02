import { h, md, clear, put } from '../core/dom.js';
import { effectiveCards } from '../core/registry.js';
import { getProgress, update, getSettings } from '../core/store.js';
import { reportLink } from './report.js';
import { recordActivity } from '../core/activity.js';
import { buildQueue, review, previewInterval, GRADES, isNew } from '../core/srs.js';
import { shuffle } from '../core/quiz-engine.js';
import { link, navigate } from '../core/router.js';

export function flashcardsView({ cert, query }) {
  const sectionId = query.section || '';
  const mode = query.mode || 'review';
  const root = h('div');
  const go = (patch) => {
    const q = new URLSearchParams({ ...query, ...patch });
    [...q.keys()].forEach((k) => { if (!q.get(k)) q.delete(k); });
    navigate(`/cert/${cert.id}/flashcards${q.toString() ? '?' + q : ''}`);
  };

  const sectionSel = h('select', { onchange: (e) => go({ section: e.target.value }) },
    h('option', { value: '' }, 'All sections'),
    cert.sections.map((s) => h('option', { value: s.id, selected: s.id === sectionId }, `${s._index + 1}. ${s.title}`)));

  put(root, 
    h('div', { class: 'breadcrumb' }, h('a', { href: link('cert', cert.id) }, cert.code), ' › Flashcards'),
    h('h1', {}, 'Flashcards'),
    h('div', { class: 'row' }, sectionSel, h('span', { class: 'spacer' }),
      ['review', 'cram', 'manage'].map((m) => h('button', { class: `btn sm ${mode === m ? 'primary' : ''}`, onclick: () => go({ mode: m }) },
        { review: 'Spaced review', cram: 'Cram (all cards)', manage: 'Edit & add cards' }[m]))),
  );
  const body = h('div');
  put(root, body);
  if (mode === 'manage') manage(cert, sectionId, body);
  else study(cert, sectionId, body, mode === 'cram');
  return root;
}

function study(cert, sectionId, body, cram) {
  const progress = getProgress(cert.id);
  const cards = effectiveCards(cert, progress, sectionId || null);
  let queue = cram ? shuffle(cards) : buildQueue(cards, progress.cards, { newLimit: getSettings().newCardsPerSession });
  let reviewed = 0;
  const startSize = queue.length;

  if (!cards.length) { put(body, h('p', { class: 'muted' }, 'No cards here yet — add some in "Edit & add cards".')); return; }

  const stats = h('p', { class: 'small muted' });
  const stage = h('div');
  put(body, 
    h('p', { class: 'muted small' }, cram
      ? 'Cram mode runs through every card once without changing your review schedule.'
      : 'Cards are scheduled with spaced repetition: grade honestly and each card comes back just before you would forget it. Keys: Space = flip, 1–4 = grade.'),
    stats, stage);

  function paint() {
    clear(stage);
    stats.textContent = `${reviewed} reviewed · ${queue.length} remaining${cram ? '' : ` · ${cards.filter((c) => isNew(getProgress(cert.id).cards[c.id])).length} new in deck`}`;
    const card = queue[0];
    if (!card) {
      put(stage, h('div', { class: 'card', style: { textAlign: 'center' } },
        h('h3', {}, startSize ? '🎉 Session complete' : 'Nothing due right now'),
        h('p', { class: 'muted' }, startSize ? `You reviewed ${reviewed} card(s).` : 'Come back later, or cram the whole deck.')));
      return;
    }
    const st = getProgress(cert.id).cards[card.id];
    const fc = h('div', { class: 'flashcard', tabindex: 0, role: 'button', 'aria-label': 'Flip card' },
      h('div', { class: 'flashcard-inner' },
        h('div', { class: 'flashcard-face front' }, h('span', { class: 'face-label' }, card.custom ? 'Your card · Question' : 'Question'), md('div', card.front)),
        h('div', { class: 'flashcard-face back' }, h('span', { class: 'face-label' }, 'Answer'), md('div', card.back))));
    const flip = () => { fc.classList.toggle('flipped'); grades.style.visibility = 'visible'; };
    fc.addEventListener('click', flip);

    const grade = (g) => {
      if (!cram) update(cert.id, (p) => { p.cards[card.id] = review(p.cards[card.id], g); });
      recordActivity('card');
      reviewed++;
      queue.shift();
      if (g === GRADES.AGAIN) queue.splice(Math.min(3, queue.length), 0, card); // re-show soon this session
      paint();
    };
    const labels = [['Again', GRADES.AGAIN, 'danger'], ['Hard', GRADES.HARD, ''], ['Good', GRADES.GOOD, 'primary'], ['Easy', GRADES.EASY, '']];
    const grades = h('div', { class: 'row grade-row', style: { visibility: 'hidden' } },
      labels.map(([l, g, cls], i) => h('button', { class: `btn ${cls}`, onclick: () => grade(g) }, `${i + 1} · ${l}`, cram ? null : h('span', { class: 'small muted' }, ` ${previewInterval(st, g)}`))));
    const sec = cert._sections.get(card.sectionId)?.title;
    put(stage, fc, grades, card.custom ? null : h('div', { class: 'small muted', style: { textAlign: 'center', marginTop: '10px' } },
      card.stale ? [h('span', { class: 'badge warn' }, 'Original updated since you edited this card'), ' '] : null,
      reportLink({ kind: 'flashcard', cert, id: card.id, text: card.front, where: sec, itemVersion: cert._fp?.cards[card.id] }, 'Report a problem with this card')));
    stage._keys = (e) => {
      if (e.target.matches('input, textarea, select')) return;
      if (e.key === ' ') { e.preventDefault(); flip(); }
      else if (fc.classList.contains('flipped') && ['1', '2', '3', '4'].includes(e.key)) grade(labels[+e.key - 1][1]);
    };
  }
  // One keyboard listener for the life of the view.
  const onKey = (e) => { if (!document.body.contains(stage)) { document.removeEventListener('keydown', onKey); return; } stage._keys?.(e); };
  document.addEventListener('keydown', onKey);
  paint();
}

function manage(cert, sectionId, body) {
  const progress = getProgress(cert.id);
  const builtIn = cert.sections.filter((s) => !sectionId || s.id === sectionId).flatMap((s) => s.flashcards);
  const hidden = new Set(progress.hiddenCards);
  const custom = progress.customCards.filter((c) => !sectionId || c.sectionId === sectionId);
  const refresh = () => { clear(body); manage(cert, sectionId, body); };

  // ---- Add card ----
  const secSel = h('select', {}, cert.sections.map((s) => h('option', { value: s.id, selected: s.id === (sectionId || cert.sections[0]?.id) }, s.title)));
  const front = h('textarea', { placeholder: 'Question / prompt (supports **bold** and `code`)' });
  const back = h('textarea', { placeholder: 'Answer' });
  put(body, h('div', { class: 'card' },
    h('h3', {}, 'Add a card'),
    h('label', { class: 'field' }, h('span', {}, 'Section'), secSel),
    h('label', { class: 'field' }, h('span', {}, 'Front'), front),
    h('label', { class: 'field' }, h('span', {}, 'Back'), back),
    h('button', { class: 'btn primary', onclick: () => {
      if (!front.value.trim() || !back.value.trim()) { alert('Both sides need text.'); return; }
      update(cert.id, (p) => p.customCards.push({ id: `custom-${Date.now().toString(36)}`, sectionId: secSel.value, front: front.value.trim(), back: back.value.trim(), custom: true, updatedAt: Date.now() }));
      refresh();
    } }, 'Add card')));

  const row = (card, kind) => {
    const edit = progress.cardEdits[card.id];
    const shown = kind === 'custom' ? card : { ...card, ...(edit || {}) };
    const view = h('div', {},
      h('div', { class: 'row between' },
        h('div', { class: 'row small' },
          kind === 'custom' ? h('span', { class: 'badge accent' }, 'Yours') : edit ? h('span', { class: 'badge warn' }, 'Edited') : h('span', { class: 'badge' }, 'Built-in'),
          edit?.stale ? h('span', { class: 'badge bad', title: 'The built-in card changed after you edited it. Reset to see the new version, or save your edit again to keep yours.' }, 'Original updated') : null,
          hidden.has(card.id) ? h('span', { class: 'badge bad' }, 'Hidden') : null,
          h('span', { class: 'muted' }, cert._sections.get(card.sectionId)?.title || '')),
        h('div', { class: 'row' },
          h('button', { class: 'btn sm', onclick: () => startEdit() }, 'Edit'),
          kind === 'builtin' && edit ? h('button', { class: 'btn sm', onclick: () => { update(cert.id, (p) => { delete p.cardEdits[card.id]; }); refresh(); } }, 'Reset') : null,
          kind === 'builtin' ? h('button', { class: 'btn sm', onclick: () => { update(cert.id, (p) => { p.hiddenCards = hidden.has(card.id) ? p.hiddenCards.filter((x) => x !== card.id) : [...p.hiddenCards, card.id]; }); refresh(); } }, hidden.has(card.id) ? 'Unhide' : 'Hide') : null,
          kind === 'custom' ? h('button', { class: 'btn sm danger', onclick: () => { if (confirm('Delete this card?')) { update(cert.id, (p) => { p.customCards = p.customCards.filter((c) => c.id !== card.id); delete p.cards[card.id]; (p.deletedCards ||= {})[card.id] = Date.now(); }); refresh(); } } }, 'Delete') : null)),
      md('div', shown.front, { style: { fontWeight: 600, marginTop: '6px' } }),
      md('div', shown.back, { class: 'small muted' }),
      kind === 'builtin' ? h('div', { class: 'small', style: { marginTop: '6px' } }, reportLink({ kind: 'flashcard', cert, id: card.id, text: card.front, where: cert._sections.get(card.sectionId)?.title, itemVersion: cert._fp?.cards[card.id] })) : null);
    const wrap = h('div', { class: 'card' }, view);
    function startEdit() {
      const f = h('textarea', {}); f.value = shown.front;
      const b = h('textarea', {}); b.value = shown.back;
      wrap.replaceChildren(
        h('label', { class: 'field' }, h('span', {}, 'Front'), f),
        h('label', { class: 'field' }, h('span', {}, 'Back'), b),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary sm', onclick: () => {
            update(cert.id, (p) => {
              if (kind === 'custom') Object.assign(p.customCards.find((c) => c.id === card.id), { front: f.value.trim(), back: b.value.trim(), updatedAt: Date.now() });
              else p.cardEdits[card.id] = { front: f.value.trim(), back: b.value.trim(), at: Date.now() };
            });
            refresh();
          } }, 'Save'),
          h('button', { class: 'btn sm', onclick: refresh }, 'Cancel')));
    }
    return wrap;
  };

  put(body, 
    h('h2', {}, `Your cards (${custom.length})`),
    custom.length ? custom.map((c) => row(c, 'custom')) : h('p', { class: 'muted small' }, 'None yet. Writing your own cards is one of the best ways to memorise.'),
    h('h2', {}, `Built-in cards (${builtIn.length})`),
    h('p', { class: 'small muted' }, 'Edits are saved as your personal overrides — you can always reset to the original.'),
    builtIn.map((c) => row(c, 'builtin')),
  );
}
