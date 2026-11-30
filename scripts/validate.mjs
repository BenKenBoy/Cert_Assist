#!/usr/bin/env node
// Content validator: run `npm run validate` before committing new or edited certification content.
// Checks schema shape, unique ids, answer indexes, domain/chapter references, block/diagram/sim ids.

import { CERTS } from '../certs/index.js';
import { SIMS } from '../js/sims/index.js';
import template from '../certs/_template/cert.js';

const BLOCK_TYPES = new Set(['p', 'h', 'list', 'callout', 'table', 'code', 'diagram', 'qa', 'sim']);
const CALLOUTS = new Set(['exam', 'tip', 'warning', 'note', undefined]);
let errors = 0, warnings = 0;

function validateCert(cert, label) {
  const err = (m) => { errors++; console.error(`  ✗ ${m}`); };
  const warn = (m) => { warnings++; console.warn(`  ! ${m}`); };
  console.log(`\n${label}: ${cert.id ?? '(no id)'}`);

  for (const f of ['id', 'code', 'vendor', 'title', 'status', 'description']) if (!cert[f]) err(`missing cert.${f}`);
  if (!/^[a-z0-9-]+$/.test(cert.id || '')) err('cert.id must be lowercase letters, digits and hyphens');
  if (!['active', 'planned'].includes(cert.status)) err('cert.status must be "active" or "planned"');
  const sections = cert.sections || [];
  if (cert.status === 'active' && !sections.length) err('active certs need at least one section');

  const domains = new Set((cert.domains || []).map((d) => d.id));
  if (cert.status === 'active') {
    const total = (cert.domains || []).reduce((s, d) => s + (d.weight || 0), 0);
    if (total !== 100) err(`domain weights sum to ${total}, expected 100`);
  }

  const ids = new Map();
  const unique = (id, kind) => {
    if (!id) { err(`${kind} without id`); return; }
    if (ids.has(id)) err(`duplicate id "${id}" (${kind} and ${ids.get(id)})`);
    ids.set(id, kind);
  };
  const chapterIds = new Set(sections.flatMap((s) => (s.chapters || []).map((c) => c.id)));

  const checkQuestion = (q, where) => {
    unique(q.id, 'question');
    const p = `${where} › ${q.id}`;
    if (!q.stem) err(`${p}: missing stem`);
    const type = q.type || 'mcq';
    if (type === 'order') {
      if (!Array.isArray(q.items) || q.items.length < 3) err(`${p}: ordering questions need ≥3 items`);
      else if (new Set(q.items).size !== q.items.length) err(`${p}: duplicate ordering items`);
      if (q.items?.length > 8) warn(`${p}: more than 8 items is hard to order on small screens`);
    } else if (type === 'match') {
      if (!Array.isArray(q.targets) || q.targets.length < 2) err(`${p}: drag-and-drop questions need ≥2 targets`);
      if (!Array.isArray(q.items) || q.items.length < 3) err(`${p}: drag-and-drop questions need ≥3 items`);
      for (const [i, it] of (q.items || []).entries()) {
        if (!it?.text) err(`${p}: item ${i} needs text`);
        if (it?.target != null && (!Number.isInteger(it.target) || it.target < 0 || it.target >= (q.targets || []).length)) err(`${p}: item ${i} target ${it.target} out of range`);
      }
      const used = new Set((q.items || []).map((it) => it.target).filter((t) => t != null));
      (q.targets || []).forEach((t, i) => { if (!used.has(i)) warn(`${p}: target "${t}" receives no items`); });
      if (new Set((q.items || []).map((it) => it.text)).size !== (q.items || []).length) err(`${p}: duplicate item text`);
    } else if (type === 'fill') {
      if (!Array.isArray(q.blanks) || !q.blanks.length) err(`${p}: fill-in questions need blanks`);
      const refs = [];
      if (q.table) for (const row of q.table.rows || []) for (const c of row) if (c && typeof c === 'object' && 'blank' in c) refs.push(c.blank);
      if (q.template) for (const line of q.template) for (const m of String(line).matchAll(/\{\{(\d+)\}\}/g)) refs.push(+m[1]);
      if (!q.table && !q.template) err(`${p}: fill-in questions need a table or a template`);
      (q.blanks || []).forEach((b, i) => {
        const n = refs.filter((r) => r === i).length;
        if (n !== 1) err(`${p}: blank ${i} is referenced ${n} times (expected once)`);
        if (!b.accept?.length) err(`${p}: blank ${i} has no accepted answers`);
        if (b.options && !b.accept?.every((a) => b.options.includes(a))) err(`${p}: blank ${i} accepts a value that isn't one of its options`);
      });
      for (const r of refs) if (!q.blanks?.[r]) err(`${p}: placeholder for missing blank ${r}`);
    } else if (type === 'hotspot') {
      const ids = new Set((q.diagram?.nodes || []).map((n) => n.id));
      if (ids.size < 3) err(`${p}: hotspot diagrams need at least 3 clickable nodes`);
      if (!q.answer?.length) err(`${p}: hotspot questions need an answer`);
      for (const a of q.answer || []) if (!ids.has(a)) err(`${p}: answer "${a}" is not a node id`);
      for (const e of q.diagram?.edges || []) if (!ids.has(e.from) || !ids.has(e.to)) err(`${p}: edge ${e.from}→${e.to} references a missing node`);
      if (q.answer?.length > 1 && !/choose|select/i.test(q.stem)) warn(`${p}: multi-answer hotspot stem should say how many to select`);
    } else if (type !== 'mcq') {
      err(`${p}: unknown question type "${type}"`);
    } else {
      if (!Array.isArray(q.choices) || q.choices.length < 2) err(`${p}: needs ≥2 choices`);
      if (!Array.isArray(q.answer) || !q.answer.length) err(`${p}: answer must be a non-empty array of indexes`);
      else {
        if (new Set(q.answer).size !== q.answer.length) err(`${p}: duplicate answer indexes`);
        for (const a of q.answer) if (!Number.isInteger(a) || a < 0 || a >= (q.choices || []).length) err(`${p}: answer index ${a} out of range`);
        if (q.answer.length >= (q.choices || []).length) err(`${p}: every choice is correct`);
      }
    }
    if (domains.size && !domains.has(q.domain)) err(`${p}: unknown domain "${q.domain}"`);
    if (!q.explanation) err(`${p}: missing explanation`);
    if (!q.refs?.length) warn(`${p}: no refs — results can't link back to study material`);
    for (const r of q.refs || []) if (!chapterIds.has(r)) err(`${p}: ref "${r}" is not a chapter id`);
    if (type === 'mcq' && q.answer?.length > 1 && !/choose/i.test(q.stem)) warn(`${p}: multi-select stem should say "(Choose TWO.)" etc.`);
  };

  for (const s of sections) {
    unique(s.id, 'section');
    const sp = `section ${s.id}`;
    if (!s.title) err(`${sp}: missing title`);
    if (!s.chapters?.length) err(`${sp}: no chapters`);
    if (!s.quiz?.length) warn(`${sp}: no quiz questions`);
    if (!s.flashcards?.length) warn(`${sp}: no flashcards`);
    if (!s.cheatsheet?.length) warn(`${sp}: no cheat sheet`);
    for (const c of s.chapters || []) {
      unique(c.id, 'chapter');
      const cp = `${sp} › ${c.id}`;
      if (!c.title) err(`${cp}: missing title`);
      for (const d of c.domains || []) if (domains.size && !domains.has(d)) err(`${cp}: unknown domain "${d}"`);
      (c.blocks || []).forEach((b, i) => {
        const bp = `${cp} block ${i}`;
        if (!BLOCK_TYPES.has(b.type)) { err(`${bp}: unknown type "${b.type}"`); return; }
        if (['p', 'h'].includes(b.type) && !b.text) err(`${bp}: missing text`);
        if (b.type === 'list' && !b.items?.length) err(`${bp}: list needs items`);
        if (b.type === 'callout' && !CALLOUTS.has(b.variant)) err(`${bp}: unknown callout variant "${b.variant}"`);
        if (b.type === 'table') {
          if (!b.head?.length || !b.rows?.length) err(`${bp}: table needs head and rows`);
          b.rows?.forEach((r, ri) => { if (r.length !== b.head.length) err(`${bp}: row ${ri} has ${r.length} cells, header has ${b.head.length}`); });
        }
        if (b.type === 'diagram') {
          const spec = b.spec || cert.diagrams?.[b.id];
          if (!spec) err(`${bp}: diagram "${b.id}" not found`);
          else {
            const nodeIds = new Set((spec.nodes || []).map((n) => n.id));
            for (const e of spec.edges || []) if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) err(`${bp}: edge ${e.from}→${e.to} references a missing node`);
          }
        }
        if (b.type === 'sim' && !SIMS[b.id]) err(`${bp}: simulation "${b.id}" is not registered in js/sims/index.js`);
        if (b.type === 'qa' && (!b.q || !b.a)) err(`${bp}: qa needs q and a`);
      });
    }
    for (const q of s.quiz || []) checkQuestion(q, sp);
    for (const f of s.flashcards || []) { unique(f.id, 'flashcard'); if (!f.front || !f.back) err(`${sp} › ${f.id}: flashcard needs front and back`); }
    for (const g of s.cheatsheet || []) if (!g.heading || (!g.items && !g.table)) err(`${sp}: cheat sheet group needs heading and items or table`);
  }
  for (const q of cert.examBank || []) checkQuestion(q, 'examBank');

  // cert.renamed: { chapters|sections|cards|domains: { oldId: newId } } — lets saved progress follow renamed ids.
  if (cert.renamed != null) {
    const live = {
      chapters: chapterIds,
      sections: new Set(sections.map((s) => s.id)),
      cards: new Set(sections.flatMap((s) => (s.flashcards || []).map((f) => f.id))),
      domains,
    };
    for (const [kind, map] of Object.entries(cert.renamed)) {
      if (!live[kind]) { err(`renamed.${kind}: unknown kind (use chapters, sections, cards or domains)`); continue; }
      for (const [from, to] of Object.entries(map || {})) {
        if (!live[kind].has(to)) err(`renamed.${kind}: "${from}" → "${to}" but "${to}" does not exist`);
        if (live[kind].has(from)) err(`renamed.${kind}: "${from}" still exists — rename it or remove the entry`);
        if (map[to]) err(`renamed.${kind}: chained rename ${from} → ${to} → ${map[to]}; point "${from}" straight at "${map[to]}"`);
      }
    }
  }

  const pool = sections.reduce((n, s) => n + (s.quiz?.length || 0), 0) + (cert.examBank?.length || 0);
  if (cert.status === 'active') console.log(`  ${sections.length} sections · ${chapterIds.size} chapters · ${pool} exam-pool questions · ${sections.reduce((n, s) => n + (s.flashcards?.length || 0), 0)} flashcards`);
}

const seen = new Set();
for (const load of CERTS) {
  const cert = (await load()).default;
  if (seen.has(cert.id)) { errors++; console.error(`✗ duplicate cert id ${cert.id}`); }
  seen.add(cert.id);
  validateCert(cert, 'cert');
}
validateCert(template, 'template');

console.log(`\n${errors ? '✗' : '✓'} ${errors} error(s), ${warnings} warning(s)`);
process.exit(errors ? 1 : 0);
