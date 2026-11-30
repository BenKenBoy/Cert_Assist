// Persistence layer. Everything lives in localStorage, namespaced per certification,
// so adding a new cert never collides with existing progress. Swap this module to add sync later.

import { upgradeSchema } from './content.js';

const NS = 'certassist';
const SETTINGS_KEY = `${NS}:settings`;
const listeners = new Set();

export const DEFAULT_SETTINGS = Object.freeze({
  theme: null,                 // 'light' | 'dark' | null (system)
  strictMode: true,            // sections unlock in order (regimented study)
  sectionPassPercent: 80,      // end-of-section quiz score needed to complete a section
  unlockExamEarly: false,      // allow the sample exam before every section is complete
  newCardsPerSession: 20,
});

function read(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { console.warn('Storage write failed', e); }
  listeners.forEach((fn) => fn(key));
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function getSettings() { return { ...DEFAULT_SETTINGS, ...read(SETTINGS_KEY, {}) }; }
export function setSettings(patch) { write(SETTINGS_KEY, { ...getSettings(), ...patch }); }

function emptyProgress() {
  return {
    chapters: {},        // chapterId -> completedAt
    quizzes: {},         // sectionId -> { best, last, attempts, passedAt }
    cards: {},           // cardId -> SRS state
    customCards: [],     // [{ id, sectionId, front, back, custom: true }]
    cardEdits: {},       // builtInCardId -> { front, back }
    hiddenCards: [],     // builtInCardIds the learner chose to hide
    exams: [],           // [{ at, correct, total, percent, byDomain, timed, seconds }]
    sims: {},            // simId -> arbitrary saved sim state/challenge progress
    // Schema 2 (content versioning, see js/core/content.js): sectionsDone, updated, archive, content, contentNotice
  };
}

const key = (certId) => `${NS}:progress:${certId}`;

export function getProgress(certId) { return upgradeSchema({ ...emptyProgress(), ...read(key(certId), {}) }); }

/** Raw stored progress (no defaults) — used by content reconciliation. */
export function getStoredProgress(certId) { return read(key(certId), {}); }
export function replaceProgress(certId, p) { write(key(certId), p); }

/** Read-modify-write helper: `update(certId, p => { p.chapters[x] = Date.now(); })` */
export function update(certId, fn) {
  const p = getProgress(certId);
  fn(p);
  write(key(certId), p);
  return p;
}

export function resetProgress(certId) { write(key(certId), emptyProgress()); }

export function exportAll() {
  const out = { app: 'Cert_Assist', version: 2, exportedAt: new Date().toISOString(), data: {} };
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(`${NS}:`)) out.data[k] = read(k, null);
  }
  return out;
}

export function importAll(obj) {
  if (!obj || obj.app !== 'Cert_Assist' || typeof obj.data !== 'object') throw new Error('Not a Cert_Assist backup file.');
  for (const [k, v] of Object.entries(obj.data)) if (k.startsWith(`${NS}:`)) write(k, v);
}
