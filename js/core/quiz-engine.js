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

/** Number of answers a question expects (multi-select questions say "Choose TWO" etc.). */
export function expectedCount(q) { return q.answer.length; }

/** A response is correct only if the selected set exactly equals the answer set. */
export function isCorrect(q, selected) {
  if (!Array.isArray(selected) || selected.length !== q.answer.length) return false;
  const want = new Set(q.answer);
  return selected.every((i) => want.has(i));
}

/**
 * Present a question with shuffled choices. Returns { q, order } where order[displayIdx] = originalIdx.
 * Questions may set `shuffle: false` (e.g. "All of the above" style or ordered choices).
 */
export function presentQuestion(q, rand = Math.random) {
  const idx = q.choices.map((_, i) => i);
  return { q, order: q.shuffle === false ? idx : shuffle(idx, rand) };
}

/** Score a list of { q, selected } responses, with per-domain breakdown. */
export function score(responses) {
  const byDomain = {};
  let correct = 0;
  for (const { q, selected } of responses) {
    const ok = isCorrect(q, selected || []);
    if (ok) correct++;
    const d = (byDomain[q.domain || 'general'] ||= { correct: 0, total: 0 });
    d.total++;
    if (ok) d.correct++;
  }
  return { correct, total: responses.length, percent: responses.length ? Math.round((correct / responses.length) * 100) : 0, byDomain };
}

/**
 * Pick `count` questions from `pool`, allocating by domain weight (largest remainder method),
 * then backfilling from any domain if a domain runs short.
 */
export function buildExam(pool, domains, count, rand = Math.random) {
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
  return shuffle(picked, rand);
}

/** Map a raw percentage onto a vendor's scaled range (e.g. AWS 100–1000). Linear approximation only. */
export function scaled(percent, [lo, hi] = [0, 100]) { return Math.round(lo + ((hi - lo) * percent) / 100); }
