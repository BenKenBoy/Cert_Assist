// Question grading, shuffling and exam assembly. Pure functions — unit tested.

/** Deterministic PRNG so a given exam attempt can be reproduced from its seed. */
export function rng(seed = Date.now()) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(arr, rand = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------------------------------------
// Question types
//   mcq   (default)  { choices, answer: [idx…] }            response: [choiceIdx…]
//   order            { items: [text…] } in the correct order   response: [itemIdx…] in the learner's order
//   match            { targets: [text…], items: [{ text, target }] }  (target null = distractor, leave unplaced)
//                                                             response: [targetIdx|null per item]
//   fill             { blanks: [{ accept: [..], options? }], table? | template? }  response: [string per blank]
//   hotspot          { diagram: { size, groups?, edges?, nodes: [{ id, … }] }, answer: [nodeId…] }
//                                                             response: [nodeId…] selected
// Performance-based questions (order, match) earn partial credit.
// ---------------------------------------------------------------------------------------------

export const qType = (q) => q.type || 'mcq';
export const isPbq = (q) => qType(q) !== 'mcq';

/** Number of answers a multiple-choice question expects (multi-select questions say "Choose TWO" etc.). */
export function expectedCount(q) { return q.answer.length; }

/** Whether the learner has given any answer at all. */
export function hasAnswer(q, resp) {
  if (!Array.isArray(resp) || !resp.length) return false;
  if (qType(q) === 'match') return resp.some((t) => t != null);
  if (qType(q) === 'fill') return resp.some((v) => v != null && String(v).trim() !== '');
  return true;
}

/** Normalise a typed answer: trim, lower-case, collapse whitespace. */
export const normalise = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
export const blankCorrect = (b, v) => (b.accept || []).some((a) => normalise(a) === normalise(v));

/** How many scoring parts a PBQ has (for "5/7 correct" style feedback). */
export function pbqParts(q) {
  const t = qType(q);
  return t === 'fill' ? q.blanks.length : t === 'hotspot' ? q.answer.length : q.items?.length || 1;
}

/** Fraction of credit earned, 0–1. Multiple choice is all-or-nothing. */
export function credit(q, resp) {
  const t = qType(q);
  if (!Array.isArray(resp) || !resp.length) return 0;
  if (t === 'order') {
    if (resp.length !== q.items.length) return 0;
    return resp.filter((orig, pos) => orig === pos).length / q.items.length;
  }
  if (t === 'match') {
    return q.items.filter((it, i) => (resp[i] ?? null) === (it.target ?? null)).length / q.items.length;
  }
  if (t === 'fill') {
    return q.blanks.filter((b, i) => blankCorrect(b, resp[i])).length / q.blanks.length;
  }
  if (t === 'hotspot') {
    // Each correct selection earns a share; each wrong selection cancels one (no credit for "select everything").
    const want = new Set(q.answer);
    const sel = [...new Set(resp)];
    const hits = sel.filter((id) => want.has(id)).length, wrong = sel.length - hits;
    return Math.max(0, hits - wrong) / q.answer.length;
  }
  if (resp.length !== q.answer.length) return 0;
  const want = new Set(q.answer);
  return resp.every((i) => want.has(i)) ? 1 : 0;
}

/** A response is correct only if it earns full credit. */
export function isCorrect(q, resp) { return credit(q, resp) === 1; }

/**
 * Present a question. Returns { q, order }:
 *   mcq   — order[displayIdx] = original choice index (shuffled unless `shuffle: false`)
 *   order — the shuffled starting arrangement (never already correct)
 *   match — the order in which items appear in the bank
 */
export function presentQuestion(q, rand = Math.random) {
  const t = qType(q);
  if (t === 'order') {
    const idx = q.items.map((_, i) => i);
    let o = shuffle(idx, rand);
    for (let k = 0; k < 10 && o.every((v, i) => v === i); k++) o = shuffle(idx, rand);
    if (o.every((v, i) => v === i) && o.length > 1) o = [...o.slice(1), o[0]];
    return { q, order: o };
  }
  if (t === 'match') return { q, order: shuffle(q.items.map((_, i) => i), rand) };
  if (t === 'fill' || t === 'hotspot') return { q, order: [] };
  const idx = q.choices.map((_, i) => i);
  return { q, order: q.shuffle === false ? idx : shuffle(idx, rand) };
}

/** Score a list of { q, selected } responses, with per-domain breakdown. Percent uses partial credit. */
export function score(responses) {
  const byDomain = {};
  let correct = 0, points = 0;
  for (const { q, selected } of responses) {
    const c = credit(q, selected || []);
    points += c;
    if (c === 1) correct++;
    const d = (byDomain[q.domain || 'general'] ||= { correct: 0, total: 0, points: 0 });
    d.total++; d.points += c;
    if (c === 1) d.correct++;
  }
  const total = responses.length;
  return { correct, points, total, percent: total ? Math.round((points / total) * 100) : 0, byDomain };
}

/**
 * Pick `count` questions from `pool`, allocating by domain weight (largest remainder method),
 * then backfilling from any domain if a domain runs short.
 */
export function buildExam(pool, domains, count, rand = Math.random, { pbqFirst = false } = {}) {
  const n = Math.min(count, pool.length);
  const byDomain = new Map(domains.map((d) => [d.id, []]));
  const other = [];
  for (const q of shuffle(pool, rand)) (byDomain.get(q.domain) || other).push(q);

  const totalW = domains.reduce((s, d) => s + d.weight, 0) || 1;
  const alloc = domains.map((d) => {
    const exact = (n * d.weight) / totalW;
    return { id: d.id, take: Math.floor(exact), rem: exact - Math.floor(exact) };
  });
  let left = n - alloc.reduce((s, a) => s + a.take, 0);
  for (const a of [...alloc].sort((x, y) => y.rem - x.rem)) { if (left <= 0) break; a.take++; left--; }

  const picked = [];
  const leftovers = [...other];
  for (const a of alloc) {
    const qs = byDomain.get(a.id);
    picked.push(...qs.slice(0, a.take));
    leftovers.push(...qs.slice(a.take));
  }
  for (const q of shuffle(leftovers, rand)) { if (picked.length >= n) break; picked.push(q); }
  const out = shuffle(picked, rand);
  // CompTIA exams usually open with their performance-based questions.
  return pbqFirst ? [...out.filter(isPbq), ...out.filter((q) => !isPbq(q))] : out;
}

/** Map a raw percentage onto a vendor's scaled range (e.g. AWS 100–1000). Linear approximation only. */
export function scaled(percent, [lo, hi] = [0, 100]) { return Math.round(lo + ((hi - lo) * percent) / 100); }
