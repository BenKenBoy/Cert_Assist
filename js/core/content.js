// Content versioning. Every chapter, question and flashcard gets a short fingerprint computed from its
// content, and a cert's content version is a fingerprint of all of them — no manual version bumps.
// `reconcile()` runs when the app loads and brings saved progress in line with the current content:
//   • ids listed in cert.renamed are moved to their new ids (completions, quiz scores, SRS state, edits…)
//   • progress for ids that no longer exist is archived, not deleted, and restored if the id comes back
//   • completed chapters whose content changed are flagged "updated"; personal flashcard edits whose
//     original changed are flagged "stale"
//   • a one-time notice summarises what changed since the learner's last visit
// Pure functions only (no DOM, no storage) so they can be unit tested.

/** FNV-1a 32-bit → 7 base-36 characters. Not cryptographic; only detects edits. */
export function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36).padStart(7, '0');
}

// Only fields that change what a learner reads or how an answer is graded. Order matters for JSON.
const QUESTION_FIELDS = ['type', 'stem', 'choices', 'answer', 'items', 'targets', 'blanks', 'table', 'template', 'diagram', 'explanation'];
const pick = (o, fields) => fields.map((f) => o[f] ?? null);

export function fingerprints(cert) {
  const fp = { sections: {}, chapters: {}, questions: {}, cards: {} };
  for (const s of cert.sections || []) {
    for (const c of s.chapters || []) fp.chapters[c.id] = hash(JSON.stringify([c.title, c.summary ?? null, c.blocks ?? []]));
    for (const q of s.quiz || []) fp.questions[q.id] = hash(JSON.stringify(pick(q, QUESTION_FIELDS)));
    for (const f of s.flashcards || []) fp.cards[f.id] = hash(JSON.stringify([f.front, f.back]));
    fp.sections[s.id] = hash(JSON.stringify([(s.chapters || []).map((c) => c.id), (s.quiz || []).map((q) => q.id)]));
  }
  for (const q of cert.examBank || []) fp.questions[q.id] = hash(JSON.stringify(pick(q, QUESTION_FIELDS)));
  return fp;
}

export function contentVersion(fp) {
  const flat = Object.entries(fp).flatMap(([k, m]) => Object.keys(m).sort().map((id) => `${k}:${id}:${m[id]}`));
  return hash(flat.join('|'));
}

const KINDS = ['chapters', 'questions', 'cards'];
const isCustom = (id) => String(id).startsWith('custom-');

/** Fill in fields added in later storage schemas. Mutates and returns `p`. */
export function upgradeSchema(p) {
  p.chapters ||= {}; p.quizzes ||= {}; p.cards ||= {}; p.customCards ||= []; p.cardEdits ||= {}; p.hiddenCards ||= []; p.exams ||= []; p.sims ||= {};
  p.sectionsDone ||= {};   // sectionId -> first time it was complete (keeps later sections unlocked when content grows)
  p.updated ||= {};        // chapterId -> when its content changed after the learner completed it
  p.archive ||= {};        // progress for ids that no longer exist, kept in case they come back
  for (const k of ['chapters', 'quizzes', 'cards', 'cardEdits', 'sectionsDone', 'updated']) p.archive[k] ||= {};
  p.archive.hiddenCards ||= [];
  p.schema = 2;
  return p;
}

function moveKey(obj, from, to) {
  if (!obj || !(from in obj)) return false;
  if (!(to in obj)) obj[to] = obj[from];
  delete obj[from];
  return true;
}

/**
 * @param {object} cert   indexed cert (sections, examBank, renamed?)
 * @param {object} saved  stored progress (any schema); not mutated
 * @param {object} [o]
 * @param {number} [o.now]
 * @returns {{ progress: object, changed: boolean, notice: object|null }}
 */
export function reconcile(cert, saved, { now = Date.now() } = {}) {
  const before = JSON.stringify(saved ?? {});
  const p = upgradeSchema(JSON.parse(before));
  const fp = fingerprints(cert);
  const version = contentVersion(fp);
  const renamed = cert.renamed || {};
  const has = {
    sections: new Set(Object.keys(fp.sections)), chapters: new Set(Object.keys(fp.chapters)),
    cards: new Set(Object.keys(fp.cards)), domains: new Set((cert.domains || []).map((d) => d.id)),
  };
  let renames = 0;

  // 1. Renamed ids — from live progress and from the archive.
  const stores = {
    chapters: ['chapters', 'updated'],
    sections: ['quizzes', 'sectionsDone'],
    cards: ['cards', 'cardEdits'],
  };
  for (const [kind, keys] of Object.entries(stores)) {
    for (const [from, to] of Object.entries(renamed[kind] || {})) {
      let moved = false;
      for (const k of keys) {
        if (moveKey(p[k], from, to)) moved = true;
        else if (p.archive[k] && from in p.archive[k]) { if (!(to in p[k])) p[k][to] = p.archive[k][from]; delete p.archive[k][from]; moved = true; }
      }
      if (kind === 'cards') {
        for (const list of [p.hiddenCards, p.archive.hiddenCards]) {
          const i = list.indexOf(from);
          if (i >= 0) { list.splice(i, 1); if (!p.hiddenCards.includes(to)) p.hiddenCards.push(to); moved = true; }
        }
      }
      if (kind === 'sections') for (const c of p.customCards) if (c.sectionId === from) { c.sectionId = to; moved = true; }
      if (moved) renames++;
    }
  }
  for (const [from, to] of Object.entries(renamed.domains || {})) {
    let moved = false;
    for (const e of p.exams) if (e.byDomain) moved = moveKey(e.byDomain, from, to) || moved;
    if (moved) renames++;
  }

  // 2. Restore archived progress whose id exists again; archive progress whose id is gone.
  const scope = { chapters: has.chapters, updated: has.chapters, quizzes: has.sections, sectionsDone: has.sections, cards: has.cards, cardEdits: has.cards };
  for (const [k, ids] of Object.entries(scope)) {
    for (const id of Object.keys(p.archive[k])) if (ids.has(id)) { if (!(id in p[k])) p[k][id] = p.archive[k][id]; delete p.archive[k][id]; }
    for (const id of Object.keys(p[k])) if (!ids.has(id) && !(k === 'cards' && isCustom(id))) { p.archive[k][id] = p[k][id]; delete p[k][id]; }
  }
  p.archive.hiddenCards = p.archive.hiddenCards.filter((id) => { if (has.cards.has(id)) { if (!p.hiddenCards.includes(id)) p.hiddenCards.push(id); return false; } return true; });
  p.hiddenCards = p.hiddenCards.filter((id) => { if (has.cards.has(id)) return true; if (!p.archive.hiddenCards.includes(id)) p.archive.hiddenCards.push(id); return false; });
  const firstSection = cert.sections?.[0]?.id;
  for (const c of p.customCards) if (!has.sections.has(c.sectionId) && firstSection) { c.originalSectionId ||= c.sectionId; c.sectionId = firstSection; }

  // 3. Diff against the content the learner last saw.
  let notice = null;
  const prev = p.content?.fp;
  if (prev && p.content.version !== version) {
    const diff = {};
    const renamedTo = (kind) => new Set(Object.values(renamed[kind] || {}));
    for (const kind of KINDS) {
      const old = prev[kind] || {}, cur = fp[kind];
      const rn = renamedTo(kind);
      const renamedFrom = new Map(Object.entries(renamed[kind] || {}).map(([a, b]) => [b, a]));
      const added = [], changed = [], removed = [];
      for (const id of Object.keys(cur)) {
        const oldId = id in old ? id : renamedFrom.get(id);
        if (oldId === undefined || !(oldId in old)) { if (!rn.has(id)) added.push(id); }
        else if (old[oldId] !== cur[id]) changed.push(id);
      }
      for (const id of Object.keys(old)) if (!(id in cur) && !(renamed[kind] && renamed[kind][id] in cur)) removed.push(id);
      diff[kind] = { added, changed, removed };
    }
    const updatedChapters = diff.chapters.changed.filter((id) => p.chapters[id]);
    for (const id of updatedChapters) p.updated[id] = now;
    const staleEdits = diff.cards.changed.filter((id) => p.cardEdits[id]);
    for (const id of staleEdits) p.cardEdits[id] = { ...p.cardEdits[id], stale: true };
    const count = (k) => diff[k].added.length + diff[k].changed.length + diff[k].removed.length;
    if (KINDS.some((k) => count(k)) || renames) {
      notice = { at: now, from: p.content.version, to: version, renames, updatedChapters, staleEdits,
        ...Object.fromEntries(KINDS.map((k) => [k, { added: diff[k].added.length, changed: diff[k].changed.length, removed: diff[k].removed.length }])) };
      p.contentNotice = notice;
    }
  }
  p.content = { version, fp, at: p.content?.version === version ? p.content.at : now };

  const after = JSON.stringify(p);
  return { progress: p, changed: after !== before, notice };
}

/** Plain-English summary of a notice, e.g. "2 chapters updated, 5 questions added". */
export function describeNotice(n) {
  const parts = [];
  const nouns = { chapters: 'chapter', questions: 'question', cards: 'flashcard' };
  for (const [k, noun] of Object.entries(nouns)) {
    for (const [verb, label] of [['added', 'added'], ['changed', 'revised'], ['removed', 'removed']]) {
      const n2 = n[k]?.[verb] || 0;
      if (n2) parts.push(`${n2} ${noun}${n2 === 1 ? '' : 's'} ${label}`);
    }
  }
  if (n.renames) parts.push(`${n.renames} item${n.renames === 1 ? '' : 's'} renamed`);
  return parts.join(', ');
}
