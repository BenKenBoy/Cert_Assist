import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeData, mergeProgress, httpAdapter } from '../js/core/sync.js';

const P = 'certassist:progress:demo';

test('progress merge keeps the best of both devices', () => {
  const laptop = {
    chapters: { c1: 100, c2: 300 }, sectionsDone: { s1: 400 },
    quizzes: { s1: { best: 70, last: 70, attempts: 1 } },
    cards: { f1: { last: 500, due: 9 }, f2: { last: 100, due: 1 } },
    customCards: [{ id: 'custom-a', front: 'A (edited)', back: 'x', updatedAt: 900 }, { id: 'custom-gone', front: 'g', back: 'g', updatedAt: 1 }],
    cardEdits: { f3: { front: 'old', back: 'old', at: 10 } },
    hiddenCards: ['f9'], exams: [{ at: 1, percent: 60 }], sims: { lab: { done: ['a'] } },
  };
  const phone = {
    chapters: { c1: 50, c3: 700 },
    quizzes: { s1: { best: 90, last: 85, attempts: 3, passedAt: 650 } },
    cards: { f1: { last: 200, due: 2 }, f2: { last: 800, due: 5 }, 'custom-gone': { last: 5 } },
    customCards: [{ id: 'custom-a', front: 'A', back: 'x', updatedAt: 100 }, { id: 'custom-b', front: 'B', back: 'y', updatedAt: 50 }],
    deletedCards: { 'custom-gone': 950 },
    cardEdits: { f3: { front: 'new', back: 'new', at: 20 } },
    hiddenCards: ['f8'], exams: [{ at: 1, percent: 60 }, { at: 2, percent: 80 }], sims: { lab: { done: ['b'] } },
  };
  const m = mergeProgress(laptop, phone);
  assert.deepEqual(m.chapters, { c1: 50, c2: 300, c3: 700 });
  assert.deepEqual(m.quizzes.s1, { best: 90, last: 85, attempts: 3, passedAt: 650 });
  assert.equal(m.cards.f1.due, 9);               // laptop reviewed more recently
  assert.equal(m.cards.f2.due, 5);               // phone reviewed more recently
  assert.deepEqual(m.customCards.map((c) => c.id).sort(), ['custom-a', 'custom-b']);
  assert.equal(m.customCards.find((c) => c.id === 'custom-a').front, 'A (edited)');
  assert.equal(m.cards['custom-gone'], undefined, 'deleted custom cards stay deleted');
  assert.equal(m.cardEdits.f3.front, 'new');
  assert.deepEqual(m.hiddenCards.sort(), ['f8', 'f9']);
  assert.deepEqual(m.exams.map((e) => e.at), [1, 2]);
  assert.deepEqual(m.sims.lab.done.sort(), ['a', 'b']);
  assert.deepEqual(m.sectionsDone, { s1: 400 });
});

test('merging is idempotent and order-insensitive for the important fields', () => {
  const a = { chapters: { c1: 5 }, quizzes: { s1: { best: 50, attempts: 1 } }, exams: [{ at: 3 }] };
  const b = { chapters: { c2: 6 }, quizzes: { s1: { best: 80, attempts: 2 } }, exams: [{ at: 4 }] };
  const once = mergeProgress(a, b);
  const twice = mergeProgress(once, mergeProgress(b, a));
  assert.deepEqual(twice.chapters, once.chapters);
  assert.equal(twice.quizzes.s1.best, 80);
  assert.equal(twice.exams.length, 2);
});

test('data merge: settings follow the newest change; device-only keys never travel', () => {
  const local = { 'certassist:settings': { dailyGoal: 20, _updatedAt: 10 }, 'certassist:device': 'd-laptop', 'certassist:sync': { mode: 'file' }, [P]: { chapters: { c1: 1 } } };
  const remote = { 'certassist:settings': { dailyGoal: 40, _updatedAt: 20 }, 'certassist:device': 'd-phone', [P]: { chapters: { c2: 2 } }, 'other:key': 1,
    'certassist:activity': { days: { '2026-12-01': { 'd-phone': { points: 12 } } } } };
  const m = mergeData(local, remote);
  assert.equal(m['certassist:settings'].dailyGoal, 40);
  assert.equal(m['certassist:device'], undefined);
  assert.equal(m['certassist:sync'], undefined);
  assert.equal(m['other:key'], undefined);
  assert.deepEqual(Object.keys(m[P].chapters).sort(), ['c1', 'c2']);
  assert.equal(m['certassist:activity'].days['2026-12-01']['d-phone'].points, 12);
});

test('http adapter: GET/PUT with cookies, 404 means empty, errors surface', async () => {
  const calls = [];
  const store = { body: null };
  const fake = async (url, opts = {}) => {
    calls.push([opts.method || 'GET', opts.credentials]);
    if ((opts.method || 'GET') === 'PUT') { store.body = opts.body; return { ok: true, status: 204 }; }
    return store.body ? { ok: true, status: 200, json: async () => JSON.parse(store.body) } : { ok: false, status: 404 };
  };
  const ad = httpAdapter('https://sync.example.test/me', fake);
  assert.equal(await ad.read(), null);
  await ad.write({ app: 'Cert_Assist', data: { x: 1 } });
  assert.deepEqual((await ad.read()).data, { x: 1 });
  assert.ok(calls.every(([, c]) => c === 'include'));
  assert.equal(await ad.label(), 'sync.example.test');
  const broken = httpAdapter('https://sync.example.test/me', async () => ({ ok: false, status: 500 }));
  await assert.rejects(broken.read(), /500/);
  assert.equal(await httpAdapter(null).permission(), 'none');
});
