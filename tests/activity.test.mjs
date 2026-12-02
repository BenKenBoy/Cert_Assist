import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, addDays, emptyActivity, addActivity, dayTotals, streaks, calendar, mergeActivity, POINTS } from '../js/core/activity.js';

test('day keys are local calendar days and survive DST/month/year edges', () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-08', 1), '2026-03-09');   // US DST change
  assert.equal(addDays('2026-11-01', -1), '2026-10-31');
});

test('points accumulate per device and kind', () => {
  const a = emptyActivity();
  addActivity(a, { kind: 'chapter', device: 'd1', day: '2026-12-01' });
  addActivity(a, { kind: 'question', n: 8, device: 'd1', day: '2026-12-01' });
  addActivity(a, { kind: 'card', n: 5, device: 'd2', day: '2026-12-01' });
  addActivity(a, { kind: 'nonsense', device: 'd1', day: '2026-12-01' });
  const t = dayTotals(a, '2026-12-01');
  assert.equal(t.points, POINTS.chapter + 8 + 5);
  assert.equal(t.chapter, 1); assert.equal(t.card, 5);
});

test('streaks: today still counts until it ends; best run tracked', () => {
  const a = emptyActivity();
  const put = (day, pts) => addActivity(a, { kind: 'question', n: pts, device: 'd', day });
  ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23'].forEach((d) => put(d, 25)); // 4-day run
  put('2026-11-27', 5);                         // below goal, breaks nothing new
  ['2026-11-28', '2026-11-29', '2026-11-30'].forEach((d) => put(d, 20));
  let s = streaks(a, 20, '2026-12-01');
  assert.equal(s.current, 3); assert.equal(s.todayDone, false); assert.equal(s.best, 4);
  put('2026-12-01', 20);
  s = streaks(a, 20, '2026-12-01');
  assert.equal(s.current, 4); assert.equal(s.todayDone, true); assert.equal(s.todayPoints, 20);
  assert.equal(streaks(a, 20, '2026-12-03').current, 0, 'a missed day resets the streak');
  assert.equal(streaks(a, 40, '2026-12-01').current, 0);
});

test('calendar: 12 week columns ending with the current week, future days empty', () => {
  const a = emptyActivity();
  addActivity(a, { kind: 'card', n: 3, device: 'd', day: '2026-12-01' });
  const cols = calendar(a, '2026-12-01', 12);   // a Tuesday
  assert.equal(cols.length, 12);
  assert.ok(cols.every((c) => c.length === 7));
  const last = cols[11];
  assert.equal(last[0].day, '2026-11-29');       // Sunday
  assert.equal(last[2].points, 3);
  assert.equal(last[3].points, null);
});

test('merging two devices adds their points without double counting on re-sync', () => {
  const a = emptyActivity(), b = emptyActivity();
  addActivity(a, { kind: 'question', n: 10, device: 'laptop', day: '2026-12-01' });
  addActivity(b, { kind: 'question', n: 6, device: 'phone', day: '2026-12-01' });
  const m1 = mergeActivity(a, b);
  assert.equal(dayTotals(m1, '2026-12-01').points, 16);
  addActivity(a, { kind: 'question', n: 2, device: 'laptop', day: '2026-12-01' });
  const m2 = mergeActivity(mergeActivity(a, m1), m1);
  assert.equal(dayTotals(m2, '2026-12-01').points, 18);
});
