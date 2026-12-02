// Study streaks and daily goals. Study actions earn points; meeting the daily goal on consecutive
// days builds a streak. Days are the learner's local calendar days. Activity is stored per device
// (so syncing two devices adds their points instead of double-counting) in `certassist:activity`.
// Everything above `recordActivity` is pure and unit tested.

export const POINTS = { chapter: 10, question: 1, card: 1, sim: 5 };
export const GOALS = [
  { points: 10, label: 'Casual' },
  { points: 20, label: 'Regular' },
  { points: 40, label: 'Serious' },
  { points: 60, label: 'Intense' },
];
const KEEP_DAYS = 400;

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
/** Shift a YYYY-MM-DD key by n days (DST-safe: works on calendar dates at local noon). */
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n, 12));
}

export function emptyActivity() { return { days: {} }; }

/** Add `n` actions of `kind` for this device on `day`. Mutates and returns `a`. */
export function addActivity(a, { kind, n = 1, device, day }) {
  if (!POINTS[kind] || n <= 0) return a;
  a.days ||= {};
  const d = (a.days[day] ||= {});
  const rec = (d[device] ||= { points: 0, chapter: 0, question: 0, card: 0, sim: 0 });
  rec[kind] = (rec[kind] || 0) + n;
  rec.points += POINTS[kind] * n;
  // Prune old days so storage stays small.
  const cutoff = addDays(day, -KEEP_DAYS);
  for (const k of Object.keys(a.days)) if (k < cutoff) delete a.days[k];
  return a;
}

/** Totals for one day, summed across devices. */
export function dayTotals(a, day) {
  const t = { points: 0, chapter: 0, question: 0, card: 0, sim: 0 };
  for (const rec of Object.values(a?.days?.[day] || {})) for (const k of Object.keys(t)) t[k] += rec[k] || 0;
  return t;
}

/**
 * Current streak = consecutive days meeting the goal, ending today (if today's goal is met)
 * or yesterday (today still has time). Best = longest run ever.
 */
export function streaks(a, goal, today = dayKey()) {
  const met = (k) => dayTotals(a, k).points >= goal;
  const todayDone = met(today);
  let current = 0;
  for (let k = todayDone ? today : addDays(today, -1); met(k); k = addDays(k, -1)) current++;
  const days = Object.keys(a?.days || {}).filter(met).sort();
  let best = 0, run = 0, prev = null;
  for (const k of days) { run = prev && addDays(prev, 1) === k ? run + 1 : 1; best = Math.max(best, run); prev = k; }
  return { current, best: Math.max(best, current), todayDone, todayPoints: dayTotals(a, today).points, goal };
}

/** Last `weeks` weeks as columns of 7 days (Sunday first), oldest first, ending with this week. */
export function calendar(a, today = dayKey(), weeks = 12) {
  const [y, m, d] = today.split('-').map(Number);
  const dow = new Date(y, m - 1, d, 12).getDay();
  const start = addDays(today, -dow - (weeks - 1) * 7);
  const cols = [];
  for (let w = 0; w < weeks; w++) {
    const col = [];
    for (let i = 0; i < 7; i++) {
      const k = addDays(start, w * 7 + i);
      col.push({ day: k, points: k > today ? null : dayTotals(a, k).points });
    }
    cols.push(col);
  }
  return cols;
}

/** Merge two activity records (sync): per day, per device, keep the larger record. */
export function mergeActivity(a, b) {
  const out = { days: {} };
  for (const src of [a, b]) for (const [day, devs] of Object.entries(src?.days || {})) {
    const o = (out.days[day] ||= {});
    for (const [dev, rec] of Object.entries(devs)) if (!o[dev] || (rec.points || 0) > (o[dev].points || 0)) o[dev] = { ...rec };
  }
  return out;
}

// ------------------------------------------------------------------ storage-backed helper
import { getActivity, setActivity, deviceId } from './store.js';

/** Record study actions for today on this device. Safe to call from any view. */
export function recordActivity(kind, n = 1) {
  if (!n) return;
  const a = getActivity();
  addActivity(a, { kind, n, device: deviceId(), day: dayKey() });
  setActivity(a);
}
