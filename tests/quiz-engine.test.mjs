import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCorrect, score, buildExam, rng, presentQuestion, scaled } from '../js/core/quiz-engine.js';

test('isCorrect requires the exact answer set', () => {
  const q = { answer: [0, 2] };
  assert.equal(isCorrect(q, [2, 0]), true);
  assert.equal(isCorrect(q, [0]), false);
  assert.equal(isCorrect(q, [0, 1]), false);
  assert.equal(isCorrect(q, [0, 1, 2]), false);
});

test('score breaks results down by domain', () => {
  const r = score([
    { q: { domain: 'a', answer: [1] }, selected: [1] },
    { q: { domain: 'a', answer: [1] }, selected: [0] },
    { q: { domain: 'b', answer: [0] }, selected: [0] },
  ]);
  assert.equal(r.correct, 2);
  assert.equal(r.percent, 67);
  assert.deepEqual(r.byDomain, { a: { correct: 1, total: 2, points: 1 }, b: { correct: 1, total: 1, points: 1 } });
});

test('buildExam allocates by domain weight and never duplicates', () => {
  const pool = [];
  for (let i = 0; i < 50; i++) pool.push({ id: `a${i}`, domain: 'a' });
  for (let i = 0; i < 50; i++) pool.push({ id: `b${i}`, domain: 'b' });
  const exam = buildExam(pool, [{ id: 'a', weight: 70 }, { id: 'b', weight: 30 }], 20, rng(42));
  assert.equal(exam.length, 20);
  assert.equal(new Set(exam.map((q) => q.id)).size, 20);
  assert.equal(exam.filter((q) => q.domain === 'a').length, 14);
});

test('buildExam backfills when a domain runs short', () => {
  const pool = [{ id: 'a1', domain: 'a' }, ...Array.from({ length: 10 }, (_, i) => ({ id: `b${i}`, domain: 'b' }))];
  const exam = buildExam(pool, [{ id: 'a', weight: 90 }, { id: 'b', weight: 10 }], 8, rng(1));
  assert.equal(exam.length, 8);
});

test('presentQuestion produces a permutation and respects shuffle:false', () => {
  const { order } = presentQuestion({ choices: ['a', 'b', 'c', 'd'] }, rng(7));
  assert.deepEqual([...order].sort(), [0, 1, 2, 3]);
  assert.deepEqual(presentQuestion({ choices: ['a', 'b', 'c'], shuffle: false }).order, [0, 1, 2]);
});

test('scaled maps percentages onto a vendor range', () => {
  assert.equal(scaled(0, [100, 1000]), 100);
  assert.equal(scaled(100, [100, 1000]), 1000);
  assert.equal(scaled(72, [100, 1000]), 748);
});
