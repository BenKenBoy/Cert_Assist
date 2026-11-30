import { test } from 'node:test';
import assert from 'node:assert/strict';
import cert from '../certs/databricks-da-associate/cert.js';

test('Databricks DA package: weights sum to 100 and the pool tracks them', () => {
  assert.equal(cert.domains.reduce((n, d) => n + d.weight, 0), 100);
  const pool = [...cert.sections.flatMap((s) => s.quiz), ...cert.examBank];
  for (const d of cert.domains) {
    const share = (pool.filter((q) => q.domain === d.id).length / pool.length) * 100;
    assert.ok(Math.abs(share - d.weight) <= 3, `${d.id}: ${share.toFixed(1)}% vs ${d.weight}%`);
  }
  assert.ok(pool.length >= 45, 'pool must fill a full exam');
});

test('Databricks DA package: exam facts and diagram references resolve', () => {
  assert.equal(cert.exam.questions, 45);
  assert.equal(cert.exam.minutes, 90);
  const ids = new Set(cert.sections.flatMap((s) => s.chapters.map((c) => c.id)));
  for (const s of cert.sections) for (const c of s.chapters) for (const b of c.blocks) {
    if (b.type === 'diagram') assert.ok(cert.diagrams[b.id], `missing diagram ${b.id}`);
  }
  for (const q of [...cert.sections.flatMap((s) => s.quiz), ...cert.examBank]) for (const r of q.refs || []) assert.ok(ids.has(r), `${q.id} ref ${r}`);
});
