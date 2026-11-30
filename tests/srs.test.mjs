import { test } from 'node:test';
import assert from 'node:assert/strict';
import { review, GRADES, buildQueue, newCardState, isDue } from '../js/core/srs.js';

const DAY = 86400000;
const now = Date.UTC(2026, 0, 1);

test('first Good review schedules 1 day, then 6 days, then grows by ease', () => {
  let s = review(newCardState(), GRADES.GOOD, now);
  assert.equal(s.interval, 1);
  s = review(s, GRADES.GOOD, now + DAY);
  assert.equal(s.interval, 6);
  s = review(s, GRADES.GOOD, now + 7 * DAY);
  assert.equal(s.interval, 15); // round(6 * 2.5)
});

test('Again resets reps, lowers ease, and re-shows within minutes', () => {
  let s = review(newCardState(), GRADES.GOOD, now);
  s = review(s, GRADES.AGAIN, now);
  assert.equal(s.reps, 0);
  assert.equal(s.lapses, 1);
  assert.ok(s.ease < 2.5);
  assert.ok(s.due - now <= 15 * 60 * 1000);
});

test('ease never drops below 1.3', () => {
  let s = newCardState();
  for (let i = 0; i < 20; i++) s = review(s, GRADES.AGAIN, now);
  assert.equal(s.ease, 1.3);
});

test('buildQueue puts overdue reviews first and limits new cards', () => {
  const cards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const states = { a: { last: now - 5 * DAY, due: now - DAY }, b: { last: now - 9 * DAY, due: now - 3 * DAY }, c: { last: now, due: now + DAY } };
  const q = buildQueue(cards, states, { now, newLimit: 1 });
  assert.deepEqual(q.map((c) => c.id), ['b', 'a', 'd']);
  assert.equal(isDue(states.c, now), false);
});
