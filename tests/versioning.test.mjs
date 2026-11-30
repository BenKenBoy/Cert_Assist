import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fingerprints, contentVersion, reconcile, describeNotice } from '../js/core/content.js';
import { issueUrl, describeSelection } from '../js/core/report.js';
import { sectionStatus, isSectionLocked } from '../js/core/registry.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const base = () => ({
  id: 'demo', code: 'DEMO',
  domains: [{ id: 'd1', name: 'One', weight: 60 }, { id: 'd2', name: 'Two', weight: 40 }],
  sections: [
    { id: 's1', title: 'S1', chapters: [{ id: 'c1', title: 'Intro', blocks: [{ type: 'p', text: 'Hello' }] }, { id: 'c2', title: 'More', blocks: [] }],
      quiz: [{ id: 'q1', domain: 'd1', stem: 'Pick A', choices: ['A', 'B'], answer: [0], explanation: 'A.', refs: ['c1'] }],
      flashcards: [{ id: 'f1', front: 'Front', back: 'Back' }, { id: 'f2', front: 'F2', back: 'B2' }] },
    { id: 's2', title: 'S2', chapters: [{ id: 'c3', title: 'Next', blocks: [] }], quiz: [], flashcards: [] },
  ],
  examBank: [{ id: 'x1', domain: 'd2', stem: 'Pick B', choices: ['A', 'B'], answer: [1], explanation: 'B.' }],
});
const started = () => ({
  chapters: { c1: 1, c2: 2 }, quizzes: { s1: { best: 90, attempts: 1 } }, cards: { f1: { due: 5 }, 'custom-a': { due: 1 } },
  customCards: [{ id: 'custom-a', sectionId: 's1', front: 'x', back: 'y', custom: true }],
  cardEdits: { f2: { front: 'my F2', back: 'my B2' } }, hiddenCards: [], exams: [{ at: 1, byDomain: { d1: { correct: 1, total: 1 } } }], sims: {},
});

test('fingerprints track graded/read content only', () => {
  const a = base(), b = base();
  b.sections[0].quiz[0].refs = ['c2'];               // metadata only
  assert.equal(contentVersion(fingerprints(a)), contentVersion(fingerprints(b)));
  b.sections[0].quiz[0].answer = [1];                 // answer key changed
  assert.notEqual(fingerprints(a).questions.q1, fingerprints(b).questions.q1);
  assert.equal(fingerprints(a).questions.x1, fingerprints(b).questions.x1);
});

test('first reconcile stamps the version without a notice; a second run is a no-op', () => {
  const cert = base();
  const r1 = reconcile(cert, started(), { now: 10 });
  assert.equal(r1.notice, null);
  assert.equal(r1.progress.content.version, contentVersion(fingerprints(cert)));
  assert.equal(r1.progress.schema, 2);
  const r2 = reconcile(cert, r1.progress, { now: 20 });
  assert.equal(r2.changed, false);
});

test('edited content: completed chapters flagged as updated, edited flashcards flagged stale', () => {
  const v1 = reconcile(base(), started(), { now: 10 }).progress;
  const cert = base();
  cert.sections[0].chapters[0].blocks.push({ type: 'p', text: 'New paragraph' });
  cert.sections[0].flashcards[1].back = 'Corrected';
  cert.examBank.push({ id: 'x2', domain: 'd1', stem: 'New', choices: ['A', 'B'], answer: [0], explanation: '.' });
  const { progress: p, notice } = reconcile(cert, v1, { now: 30 });
  assert.equal(p.updated.c1, 30);
  assert.equal(p.cardEdits.f2.stale, true);
  assert.equal(p.chapters.c1, 1, 'completion kept');
  assert.deepEqual(notice.chapters, { added: 0, changed: 1, removed: 0 });
  assert.deepEqual(notice.questions, { added: 1, changed: 0, removed: 0 });
  assert.equal(describeNotice(notice), '1 chapter revised, 1 question added, 1 flashcard revised');
});

test('renamed ids carry progress across and are not reported as add/remove', () => {
  const v1 = reconcile(base(), started(), { now: 10 }).progress;
  const cert = base();
  cert.sections[0].id = 's1-new';
  cert.sections[0].chapters[0].id = 'c1-new';
  cert.sections[0].flashcards[0].id = 'f1-new';
  cert.domains[0].id = 'd1-new';
  cert.renamed = { sections: { s1: 's1-new' }, chapters: { c1: 'c1-new' }, cards: { f1: 'f1-new' }, domains: { d1: 'd1-new' } };
  const { progress: p, notice } = reconcile(cert, v1, { now: 40 });
  assert.equal(p.chapters['c1-new'], 1);
  assert.equal(p.quizzes['s1-new'].best, 90);
  assert.deepEqual(p.cards['f1-new'], { due: 5 });
  assert.equal(p.customCards[0].sectionId, 's1-new');
  assert.ok(p.exams[0].byDomain['d1-new']);
  assert.equal(notice.renames, 4);
  assert.deepEqual(notice.chapters, { added: 0, changed: 0, removed: 0 });
  assert.equal(Object.keys(p.archive.chapters).length, 0);
});

test('removed items are archived, then restored if they return', () => {
  const v1 = reconcile(base(), started(), { now: 10 }).progress;
  const cert = base();
  cert.sections[0].chapters.splice(1, 1);            // drop c2
  cert.sections[0].flashcards.splice(0, 1);          // drop f1
  const { progress: p2, notice } = reconcile(cert, v1, { now: 50 });
  assert.equal(p2.chapters.c2, undefined);
  assert.equal(p2.archive.chapters.c2, 2);
  assert.deepEqual(p2.archive.cards.f1, { due: 5 });
  assert.ok(p2.cards['custom-a'], 'custom card SRS state is never archived');
  assert.equal(notice.chapters.removed, 1);
  const { progress: p3 } = reconcile(base(), p2, { now: 60 });
  assert.equal(p3.chapters.c2, 2);
  assert.deepEqual(p3.cards.f1, { due: 5 });
  assert.equal(Object.keys(p3.archive.chapters).length, 0);
});

test('a later rename can recover progress that was archived', () => {
  const v1 = reconcile(base(), started(), { now: 10 }).progress;
  const cert = base();
  cert.sections[0].chapters[1].id = 'c2-renamed';     // renamed without a mapping → archived
  const p2 = reconcile(cert, v1, { now: 20 }).progress;
  assert.equal(p2.archive.chapters.c2, 2);
  cert.renamed = { chapters: { c2: 'c2-renamed' } };   // author adds the mapping in a later release
  const p3 = reconcile(cert, p2, { now: 30 }).progress;
  assert.equal(p3.chapters['c2-renamed'], 2);
});

test('custom cards in a removed section move to the first section', () => {
  const v1 = reconcile(base(), started(), { now: 10 }).progress;
  const cert = base();
  cert.sections.reverse();
  cert.sections = cert.sections.filter((s) => s.id !== 's1');
  const p = reconcile(cert, v1, { now: 20 }).progress;
  assert.equal(p.customCards[0].sectionId, 's2');
  assert.equal(p.customCards[0].originalSectionId, 's1');
});

test('sections stay complete (and the next stays unlocked) when chapters are added', () => {
  const cert = base();
  cert.sections.forEach((s, i) => { s._index = i; });
  const settings = { strictMode: true, sectionPassPercent: 80 };
  const p = { ...started(), sectionsDone: {}, updated: {} };
  assert.equal(sectionStatus(cert, cert.sections[0], p, settings).complete, true);
  cert.sections[0].chapters.push({ id: 'c9', title: 'Added later', blocks: [] });
  assert.equal(isSectionLocked(cert, cert.sections[1], p, settings), true, 'without the sticky flag the next section re-locks');
  p.sectionsDone.s1 = 5;
  const st = sectionStatus(cert, cert.sections[0], p, settings);
  assert.equal(st.complete, true);
  assert.deepEqual(st.newChapters, ['c9']);
  assert.equal(isSectionLocked(cert, cert.sections[1], p, settings), false);
});

test('report links: pre-filled, bounded in length, disabled without a URL', () => {
  const cert = { id: 'demo', code: 'DEMO', _version: 'abc1234' };
  const url = issueUrl({ kind: 'question', cert, id: 'q1', text: '**Which** `x`?', where: 'S1', itemVersion: 'zz', extra: ['My answer: B'], page: '#/cert/demo/quiz/s1', base: 'https://example.test/new' });
  const u = new URL(url);
  assert.equal(u.searchParams.get('title'), '[DEMO] question q1: Which x?');
  const body = u.searchParams.get('body');
  assert.match(body, /Content version: abc1234 · item zz/);
  assert.match(body, /My answer: B/);
  assert.match(body, /Issues are public/);
  const long = issueUrl({ kind: 'chapter', cert, id: 'c1', text: 'word '.repeat(5000), base: 'https://example.test/new' });
  assert.ok(long.length <= 7000);
  assert.equal(issueUrl({ kind: 'cert', cert, base: null }), null);
  const q = { choices: ['zero', 'one', 'two'], answer: [2] };
  assert.equal(describeSelection(q, [2, 0, 1], [0]), 'My answer: B. zero (marked correct: A)');
});
