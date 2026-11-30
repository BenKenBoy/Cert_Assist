// Certification registry: loads cert packages listed in certs/index.js and builds lookup indexes.
// A "cert package" is plain data (see docs/ADDING_A_CERTIFICATION.md) — the engine is cert-agnostic.

import { CERTS } from '../../certs/index.js';
import { getProgress, getSettings, getStoredProgress, replaceProgress, update } from './store.js';
import { fingerprints, contentVersion, reconcile } from './content.js';

const certs = new Map();

export async function loadAll() {
  const results = await Promise.allSettled(CERTS.map((load) => load()));
  for (const r of results) {
    if (r.status === 'rejected') { console.error('Failed to load cert package', r.reason); continue; }
    const cert = index(r.value.default ?? r.value);
    certs.set(cert.id, cert);
  }
  reconcileAll();
  return listCerts();
}

/** Bring saved progress in line with the installed content (renames, removals, edits). See content.js. */
export function reconcileAll() {
  for (const cert of certs.values()) {
    try {
      const stored = getStoredProgress(cert.id);
      if (!stored || !Object.keys(stored).length) continue; // not started: nothing to migrate
      const { progress, changed } = reconcile(cert, stored);
      if (changed) replaceProgress(cert.id, progress);
      syncCompletions(cert);
    } catch (e) { console.error(`Could not reconcile progress for ${cert.id}`, e); }
  }
}

function index(cert) {
  cert.sections ||= [];
  cert.domains ||= [];
  cert.examBank ||= [];
  cert.diagrams ||= {};
  cert._chapters = new Map();
  cert._sections = new Map();
  cert._questions = new Map();
  cert.sections.forEach((s, si) => {
    s._index = si;
    s.chapters ||= []; s.quiz ||= []; s.flashcards ||= []; s.cheatsheet ||= [];
    cert._sections.set(s.id, s);
    s.chapters.forEach((c, ci) => { c._section = s; c._index = ci; cert._chapters.set(c.id, c); });
    s.quiz.forEach((q) => { q._section = s.id; cert._questions.set(q.id, q); });
    s.flashcards.forEach((f) => { f.sectionId = s.id; });
  });
  cert.examBank.forEach((q) => cert._questions.set(q.id, q));
  cert._fp = fingerprints(cert);
  cert._version = contentVersion(cert._fp);
  return cert;
}

export const listCerts = () => [...certs.values()];
export const getCert = (id) => certs.get(id);
export const domainName = (cert, id) => cert.domains.find((d) => d.id === id)?.name ?? id;

/** All questions eligible for the sample exam: section quizzes + the dedicated exam bank. */
export function examPool(cert) { return [...cert.sections.flatMap((s) => s.quiz), ...cert.examBank]; }

/** Flashcards after applying the learner's edits, hides and custom cards. */
export function effectiveCards(cert, progress = getProgress(cert.id), sectionId = null) {
  const hidden = new Set(progress.hiddenCards);
  const builtIn = cert.sections.flatMap((s) => s.flashcards)
    .filter((c) => !hidden.has(c.id))
    .map((c) => (progress.cardEdits[c.id] ? { ...c, ...progress.cardEdits[c.id], edited: true } : c));
  const all = [...builtIn, ...progress.customCards];
  return sectionId ? all.filter((c) => c.sectionId === sectionId) : all;
}

// ---------- Progress / gating rules ----------

export function sectionStatus(cert, section, progress = getProgress(cert.id), settings = getSettings()) {
  const read = section.chapters.filter((c) => progress.chapters[c.id]).length;
  const quiz = progress.quizzes[section.id];
  const quizPassed = section.quiz.length === 0 || (quiz?.best ?? 0) >= settings.sectionPassPercent;
  const chaptersDone = read === section.chapters.length;
  // Once a section has been complete it stays complete, so content added later never re-locks the course.
  const everDone = !!progress.sectionsDone?.[section.id];
  const complete = (chaptersDone && quizPassed) || everDone;
  const newChapters = everDone ? section.chapters.filter((c) => !progress.chapters[c.id]).map((c) => c.id) : [];
  const steps = section.chapters.length + 1;
  const percent = Math.round(((read + (quizPassed ? 1 : 0)) / steps) * 100);
  return { read, total: section.chapters.length, quiz, quizPassed, chaptersDone, complete, percent, newChapters };
}

/** Record sections that are complete now, so they stay complete if content is added later. */
export function syncCompletions(cert) {
  const progress = getProgress(cert.id), settings = getSettings();
  const fresh = cert.sections.filter((s) => !progress.sectionsDone[s.id] && sectionStatus(cert, s, progress, settings).complete);
  if (fresh.length) update(cert.id, (p) => { for (const s of fresh) p.sectionsDone[s.id] = Date.now(); });
}

export function isSectionLocked(cert, section, progress = getProgress(cert.id), settings = getSettings()) {
  if (!settings.strictMode || section._index === 0) return false;
  const prev = cert.sections[section._index - 1];
  return !sectionStatus(cert, prev, progress, settings).complete;
}

export function certStatus(cert, progress = getProgress(cert.id), settings = getSettings()) {
  const statuses = cert.sections.map((s) => sectionStatus(cert, s, progress, settings));
  const complete = statuses.filter((s) => s.complete).length;
  const allDone = cert.sections.length > 0 && complete === cert.sections.length;
  return {
    sectionsComplete: complete,
    sectionsTotal: cert.sections.length,
    percent: statuses.length ? Math.round(statuses.reduce((a, s) => a + s.percent, 0) / statuses.length) : 0,
    examUnlocked: allDone || settings.unlockExamEarly,
    allDone,
  };
}
