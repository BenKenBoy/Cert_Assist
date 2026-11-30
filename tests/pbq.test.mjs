import { test } from 'node:test';
import assert from 'node:assert/strict';
import { credit, isCorrect, hasAnswer, presentQuestion, score, buildExam, rng, isPbq, normalise, pbqParts } from '../js/core/quiz-engine.js';
import { CERTS } from '../certs/index.js';

const order = { id: 'o', type: 'order', domain: 'a', items: ['A', 'B', 'C', 'D'] };
const match = { id: 'm', type: 'match', domain: 'b', targets: ['X', 'Y'], items: [{ text: '1', target: 0 }, { text: '2', target: 1 }, { text: '3', target: 1 }, { text: 'decoy', target: null }] };

test('ordering: full, partial and no credit', () => {
  assert.equal(credit(order, [0, 1, 2, 3]), 1);
  assert.equal(credit(order, [1, 0, 2, 3]), 0.5);
  assert.equal(credit(order, [3, 2, 1, 0]), 0);
  assert.equal(credit(order, []), 0);
  assert.equal(credit(order, [0, 1]), 0);
  assert.ok(isCorrect(order, [0, 1, 2, 3]));
});

test('drag-and-drop: placements and distractors', () => {
  assert.equal(credit(match, [0, 1, 1, null]), 1);
  assert.equal(credit(match, [0, 1, 1, 0]), 0.75);   // decoy placed
  assert.equal(credit(match, [1, 0, null, null]), 0.25);
  assert.equal(hasAnswer(match, [null, null, null, null]), false);
  assert.equal(hasAnswer(match, [0, null, null, null]), true);
});

test('presentQuestion: ordering never starts solved; match shuffles bank', () => {
  for (let s = 1; s < 200; s++) {
    const { order: o } = presentQuestion(order, rng(s));
    assert.notDeepEqual(o, [0, 1, 2, 3]);
    assert.deepEqual([...o].sort(), [0, 1, 2, 3]);
  }
  assert.equal(presentQuestion(match, rng(3)).order.length, 4);
});

test('score uses partial credit for percent but counts only full credit as correct', () => {
  const r = score([{ q: order, selected: [1, 0, 2, 3] }, { q: { domain: 'a', answer: [0], choices: ['x', 'y'] }, selected: [0] }]);
  assert.equal(r.correct, 1);
  assert.equal(r.points, 1.5);
  assert.equal(r.percent, 75);
  assert.equal(r.byDomain.a.points, 1.5);
});

test('buildExam can put PBQs first', () => {
  const pool = [order, match, ...Array.from({ length: 10 }, (_, i) => ({ id: `q${i}`, domain: 'a', answer: [0], choices: ['x', 'y'] }))];
  const ex = buildExam(pool, [{ id: 'a', weight: 50 }, { id: 'b', weight: 50 }], 12, rng(7), { pbqFirst: true });
  assert.ok(isPbq(ex[0]) && isPbq(ex[1]));
  assert.ok(ex.slice(2).every((q) => !isPbq(q)));
});

test('content: every PBQ is solvable and its answer earns full credit', async () => {
  let n = 0;
  for (const load of CERTS) {
    const cert = (await load()).default;
    for (const q of [...cert.sections.flatMap((s) => s.quiz), ...(cert.examBank || [])].filter(isPbq)) {
      n++;
      const perfect = q.type === 'order' ? q.items.map((_, i) => i)
        : q.type === 'match' ? q.items.map((it) => it.target ?? null)
          : q.type === 'fill' ? q.blanks.map((b) => b.accept[0])
            : [...q.answer];
      assert.equal(credit(q, perfect), 1, q.id);
    }
  }
  assert.ok(n >= 15, `expected at least 15 PBQs, found ${n}`);
});

const fill = { id: 'f', type: 'fill', domain: 'a', template: ['port {{0}} action {{1}}'], blanks: [{ accept: ['443'] }, { accept: ['-all', '- all'] }] };
const hot = { id: 'h', type: 'hotspot', domain: 'a', answer: ['a', 'b'], diagram: { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] } };

test('fill: normalised matching and partial credit', () => {
  assert.equal(normalise('  -ALL '), '-all');
  assert.equal(credit(fill, ['443', '-all']), 1);
  assert.equal(credit(fill, [' 443 ', '- ALL']), 1);
  assert.equal(credit(fill, ['443', '~all']), 0.5);
  assert.equal(hasAnswer(fill, ['', '  ']), false);
  assert.equal(hasAnswer(fill, ['', '22']), true);
  assert.equal(pbqParts(fill), 2);
});

test('hotspot: wrong picks cancel right ones; selecting everything earns nothing', () => {
  assert.equal(credit(hot, ['a', 'b']), 1);
  assert.equal(credit(hot, ['b']), 0.5);
  assert.equal(credit(hot, ['a', 'c']), 0);
  assert.equal(credit(hot, ['a', 'b', 'c', 'd']), 0);
  assert.equal(credit(hot, ['a', 'a']), 0.5);
  assert.deepEqual(presentQuestion(hot).order, []);
});
