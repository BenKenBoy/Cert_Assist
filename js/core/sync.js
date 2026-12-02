// Optional sync. The site stays static: there is no Cert_Assist server. Two adapters:
//
//   • file — a JSON file the learner picks in a folder their cloud drive already syncs (OneDrive,
//     Dropbox, iCloud Drive, Google Drive…), via the browser's File System Access API (Chrome, Edge
//     and other Chromium desktop browsers). Choose the same file on each device; the cloud drive
//     moves it, Cert_Assist only reads and writes it locally.
//   • http — for people who host their own backend: set SYNC_ENDPOINT to a URL that answers
//     GET (current JSON, or 404) and PUT (store JSON). Authentication is the backend's job (cookies
//     are sent with `credentials: 'include'`); the app never asks for or stores a password or token.
//     Off by default.
//
// Each sync reads the remote copy, merges it with this browser's data key by key (mergeData — pure,
// unit tested), writes the result locally and back to the remote. Merging is designed so syncing
// repeatedly is harmless: completions keep their earliest time, quiz bests keep the maximum,
// flashcards keep the most recent review, exam histories are unioned, deleted custom cards stay
// deleted, settings follow the most recent change, and study points are kept per device.

import { exportAll, readKey, writeKey, onChange, LOCAL_ONLY, SYNC_KEY } from './store.js';
import { mergeActivity } from './activity.js';

export const SYNC_ENDPOINT = null;   // e.g. 'https://sync.example.com/cert-assist' (self-hosted)
const NS = 'certassist:';

// ------------------------------------------------------------------ pure merge
const minDefined = (...xs) => { const v = xs.filter((x) => x != null); return v.length ? Math.min(...v) : undefined; };

function unionMin(a = {}, b = {}) {
  const out = { ...b };
  for (const [k, v] of Object.entries(a)) out[k] = k in out ? minDefined(v, out[k]) ?? v : v;
  return out;
}

export function mergeProgress(a = {}, b = {}) {
  const out = { ...b, ...a };   // unknown fields: prefer local
  out.chapters = unionMin(a.chapters, b.chapters);
  out.sectionsDone = unionMin(a.sectionsDone, b.sectionsDone);
  out.updated = { ...(b.updated || {}), ...(a.updated || {}) };

  out.quizzes = { ...(b.quizzes || {}) };
  for (const [id, q] of Object.entries(a.quizzes || {})) {
    const r = out.quizzes[id];
    if (!r) { out.quizzes[id] = q; continue; }
    const newer = (q.attempts || 0) >= (r.attempts || 0) ? q : r;
    out.quizzes[id] = { best: Math.max(q.best || 0, r.best || 0), last: newer.last, attempts: Math.max(q.attempts || 0, r.attempts || 0), passedAt: minDefined(q.passedAt, r.passedAt) };
  }

  const deleted = { ...(b.deletedCards || {}) };
  for (const [id, t] of Object.entries(a.deletedCards || {})) deleted[id] = Math.max(t, deleted[id] || 0);
  out.deletedCards = deleted;

  out.cards = { ...(b.cards || {}) };
  for (const [id, c] of Object.entries(a.cards || {})) if (!out.cards[id] || (c?.last || 0) >= (out.cards[id]?.last || 0)) out.cards[id] = c;
  for (const id of Object.keys(deleted)) delete out.cards[id];

  const custom = new Map();
  for (const c of [...(b.customCards || []), ...(a.customCards || [])]) {
    const prev = custom.get(c.id);
    if (!prev || (c.updatedAt || 0) >= (prev.updatedAt || 0)) custom.set(c.id, c);
  }
  out.customCards = [...custom.values()].filter((c) => !(c.id in deleted));

  out.cardEdits = { ...(b.cardEdits || {}) };
  for (const [id, e] of Object.entries(a.cardEdits || {})) if (!out.cardEdits[id] || (e.at || 0) >= (out.cardEdits[id].at || 0)) out.cardEdits[id] = e;

  out.hiddenCards = [...new Set([...(b.hiddenCards || []), ...(a.hiddenCards || [])])];

  const exams = new Map();
  for (const e of [...(b.exams || []), ...(a.exams || [])]) exams.set(`${e.at}`, e);
  out.exams = [...exams.values()].sort((x, y) => x.at - y.at);

  out.sims = { ...(b.sims || {}) };
  for (const [k, v] of Object.entries(a.sims || {})) {
    const r = out.sims[k];
    out.sims[k] = r && Array.isArray(v?.done) && Array.isArray(r?.done) ? { ...r, ...v, done: [...new Set([...r.done, ...v.done])] } : v;
  }

  if (a.archive || b.archive) {
    out.archive = {};
    for (const k of new Set([...Object.keys(a.archive || {}), ...Object.keys(b.archive || {})])) {
      const x = a.archive?.[k], y = b.archive?.[k];
      out.archive[k] = Array.isArray(x) || Array.isArray(y) ? [...new Set([...(y || []), ...(x || [])])] : { ...(y || {}), ...(x || {}) };
    }
  }
  return out;
}

/** Merge two export `data` maps (key → value). `local` wins ties. */
export function mergeData(local = {}, remote = {}) {
  const out = {};
  for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    if (!k.startsWith(NS) || LOCAL_ONLY.has(k)) continue;
    const a = local[k], b = remote[k];
    if (a == null || b == null) { out[k] = a ?? b; continue; }
    if (k === `${NS}settings`) out[k] = (b._updatedAt || 0) > (a._updatedAt || 0) ? b : a;
    else if (k === `${NS}activity`) out[k] = mergeActivity(a, b);
    else if (k.startsWith(`${NS}progress:`)) out[k] = mergeProgress(a, b);
    else out[k] = a;
  }
  return out;
}

// ------------------------------------------------------------------ adapters
const IDB = { db: 'certassist', store: 'handles', key: 'syncFile' };
function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(IDB.db, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(IDB.store);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(IDB.store, mode);
      const req = fn(tx.objectStore(IDB.store));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    };
  });
}

export const fileSupported = () => typeof window !== 'undefined' && 'showSaveFilePicker' in window && 'indexedDB' in window;

export const fileAdapter = {
  kind: 'file',
  async handle() { try { return await idb('readonly', (s) => s.get(IDB.key)); } catch { return null; } },
  async choose(create) {
    const opts = { types: [{ description: 'Cert_Assist sync file', accept: { 'application/json': ['.json'] } }] };
    const h = create ? await window.showSaveFilePicker({ ...opts, suggestedName: 'cert-assist-sync.json' }) : (await window.showOpenFilePicker(opts))[0];
    await idb('readwrite', (s) => s.put(h, IDB.key));
    return h;
  },
  async forget() { try { await idb('readwrite', (s) => s.delete(IDB.key)); } catch { /* ignore */ } },
  /** 'granted' | 'prompt' | 'denied' | 'none'. Pass ask=true only from a click. */
  async permission(ask = false) {
    const h = await this.handle();
    if (!h) return 'none';
    const o = { mode: 'readwrite' };
    let p = await h.queryPermission(o);
    if (p !== 'granted' && ask) p = await h.requestPermission(o);
    return p;
  },
  async read() {
    const h = await this.handle();
    const text = await (await h.getFile()).text();
    if (!text.trim()) return null;
    const obj = JSON.parse(text);
    if (obj?.app !== 'Cert_Assist') throw new Error('That file isn’t a Cert_Assist sync file.');
    return obj;
  },
  async write(obj) {
    const h = await this.handle();
    const w = await h.createWritable();
    await w.write(JSON.stringify(obj));
    await w.close();
  },
  async label() { return (await this.handle())?.name || null; },
};

export function httpAdapter(url = SYNC_ENDPOINT, fetchFn = (...a) => fetch(...a)) {
  return {
    kind: 'http',
    async permission() { return url ? 'granted' : 'none'; },
    async read() {
      const r = await fetchFn(url, { credentials: 'include', headers: { Accept: 'application/json' } });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`Sync server answered ${r.status}.`);
      return r.json();
    },
    async write(obj) {
      const r = await fetchFn(url, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
      if (!r.ok) throw new Error(`Sync server answered ${r.status}.`);
    },
    async label() { return url ? new URL(url).host : null; },
  };
}

// ------------------------------------------------------------------ engine
let applying = false, running = null, again = false, timer = null;
const listeners = new Set();

export function syncStatus() { return readKey(SYNC_KEY) || { mode: 'off' }; }
function setStatus(patch) { applying = true; writeKey(SYNC_KEY, { ...syncStatus(), ...patch }); applying = false; listeners.forEach((fn) => fn(syncStatus())); }
export function onSyncStatus(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function adapterFor(mode) { return mode === 'file' ? fileAdapter : mode === 'http' ? httpAdapter() : null; }

/** Apply a merged data map locally; returns the keys that changed. */
function applyLocal(merged, local) {
  const changed = [];
  applying = true;
  try {
    for (const [k, v] of Object.entries(merged)) if (JSON.stringify(v) !== JSON.stringify(local[k])) { writeKey(k, v); changed.push(k); }
  } finally { applying = false; }
  return changed;
}

/** Merge a backup file into this browser (no remote). Returns the changed keys. */
export function mergeBackup(obj) {
  if (!obj || obj.app !== 'Cert_Assist' || typeof obj.data !== 'object') throw new Error('Not a Cert_Assist backup file.');
  const local = exportAll().data;
  return applyLocal(mergeData(local, obj.data), local);
}

/** One sync round. Resolves to { changed: [keys] }. Concurrent calls coalesce. */
export async function syncNow(adapter = adapterFor(syncStatus().mode)) {
  if (!adapter) return { changed: [] };
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      if ((await adapter.permission()) !== 'granted') { setStatus({ state: 'paused' }); return { changed: [] }; }
      const remote = await adapter.read();
      const local = exportAll().data;
      const merged = remote?.data ? mergeData(local, remote.data) : local;
      const changed = applyLocal(merged, local);
      await adapter.write({ app: 'Cert_Assist', version: 2, exportedAt: new Date().toISOString(), data: merged });
      setStatus({ state: 'ok', lastSync: Date.now(), error: null, target: await adapter.label() });
      return { changed };
    } catch (e) {
      setStatus({ state: 'error', error: e.message || String(e) });
      return { changed: [], error: e };
    } finally {
      running = null;
      if (again) { again = false; setTimeout(() => syncNow(adapter), 0); }
    }
  })();
  return running;
}

/** Start background sync: on load, after local changes (debounced) and when the tab regains focus. */
export function startAutoSync({ onRemoteChange } = {}) {
  const run = async () => { const r = await syncNow(); if (r.changed?.length) onRemoteChange?.(r.changed); };
  if (syncStatus().mode !== 'off') run();
  onChange((k) => {
    if (applying || LOCAL_ONLY.has(k) || syncStatus().mode === 'off') return;
    clearTimeout(timer); timer = setTimeout(run, 3000);
  });
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && syncStatus().mode !== 'off') run(); });
  return run;
}

export async function enableSync(mode) { setStatus({ mode, state: 'pending', error: null }); return syncNow(adapterFor(mode)); }
export async function disableSync() { if (syncStatus().mode === 'file') await fileAdapter.forget(); setStatus({ mode: 'off', state: null, error: null, target: null }); }
