// Spaced-repetition scheduler (simplified SM-2). Pure functions — unit tested in tests/srs.test.mjs.

export const GRADES = Object.freeze({ AGAIN: 0, HARD: 1, GOOD: 2, EASY: 3 });
const DAY = 24 * 60 * 60 * 1000;
const MIN_EASE = 1.3;

export function newCardState() {
  return { ease: 2.5, interval: 0, reps: 0, lapses: 0, due: 0, last: 0 };
}

/**
 * Return the next scheduling state after reviewing a card.
 * interval is in days; `due` is an epoch-ms timestamp.
 */
export function review(state, grade, now = Date.now()) {
  const s = { ...newCardState(), ...state };
  if (grade === GRADES.AGAIN) {
    s.reps = 0;
    s.lapses += 1;
    s.interval = 0;
    s.ease = Math.max(MIN_EASE, s.ease - 0.2);
    s.due = now + 10 * 60 * 1000; // see again in ~10 minutes
  } else {
    if (s.reps === 0) s.interval = grade === GRADES.EASY ? 3 : 1;
    else if (s.reps === 1) s.interval = grade === GRADES.HARD ? 3 : grade === GRADES.EASY ? 8 : 6;
    else {
      const mult = grade === GRADES.HARD ? 1.2 : grade === GRADES.EASY ? s.ease * 1.3 : s.ease;
      s.interval = Math.max(s.interval + 1, Math.round(s.interval * mult));
    }
    s.ease = Math.max(MIN_EASE, s.ease + (grade === GRADES.HARD ? -0.15 : grade === GRADES.EASY ? 0.15 : 0));
    s.reps += 1;
    s.due = now + s.interval * DAY;
  }
  s.last = now;
  return s;
}

export function isDue(state, now = Date.now()) { return !state || (state.due ?? 0) <= now; }
export function isNew(state) { return !state || !state.last; }

/** Human label for the interval a grade would produce — shown on grade buttons. */
export function previewInterval(state, grade, now = Date.now()) {
  const next = review(state, grade, now);
  const ms = next.due - now;
  if (ms < 60 * 60 * 1000) return `${Math.max(1, Math.round(ms / 60000))}m`;
  if (ms < DAY) return `${Math.round(ms / 3600000)}h`;
  return `${Math.round(ms / DAY)}d`;
}

/**
 * Build a study queue: due review cards first (most overdue first), then up to `newLimit` new cards.
 */
export function buildQueue(cards, states, { now = Date.now(), newLimit = 20 } = {}) {
  const due = [], fresh = [];
  for (const c of cards) {
    const st = states[c.id];
    if (isNew(st)) fresh.push(c);
    else if (isDue(st, now)) due.push(c);
  }
  due.sort((a, b) => states[a.id].due - states[b.id].due);
  return [...due, ...fresh.slice(0, newLimit)];
}
