// App bootstrap: loads cert packages, wires routes, renders chrome (top nav + sidebar).

import { h, clear } from './core/dom.js';
import { route, resolve, link, parseHash, getLeaveGuard, setLeaveGuard } from './core/router.js';
import { loadAll, getCert, sectionStatus, isSectionLocked, certStatus, syncCompletions, reconcileAll } from './core/registry.js';
import { startAutoSync } from './core/sync.js';
import { getProgress, getSettings, setSettings } from './core/store.js';

import { homeView } from './views/home.js';
import { dashboardView } from './views/dashboard.js';
import { sectionView } from './views/section.js';
import { chapterView } from './views/chapter.js';
import { quizView } from './views/quiz.js';
import { cheatsheetView } from './views/cheatsheet.js';
import { flashcardsView } from './views/flashcards.js';
import { examView } from './views/exam.js';
import { settingsView } from './views/settings.js';

const app = document.getElementById('app');
const sidebar = document.getElementById('sidebar');
const topnav = document.getElementById('topnav');
const layout = document.querySelector('.layout');

let lastHash = location.hash;

route('/', homeView);
route('/settings', settingsView);
route('/cert/:certId', dashboardView);
route('/cert/:certId/section/:sectionId', sectionView);
route('/cert/:certId/chapter/:chapterId', chapterView);
route('/cert/:certId/quiz/:sectionId', quizView);
route('/cert/:certId/cheatsheet/:sectionId', cheatsheetView);
route('/cert/:certId/flashcards', flashcardsView);
route('/cert/:certId/exam', examView);

function renderTopnav(cert, path) {
  clear(topnav);
  if (!cert) return;
  const base = `/cert/${cert.id}`;
  const items = [[base, cert.code || cert.title], [`${base}/flashcards`, 'Flashcards'], [`${base}/cheatsheet/all`, 'Cheat sheets'], [`${base}/exam`, 'Sample exam']];
  for (const [p, label] of items) {
    const active = p === base ? path === base || path.startsWith(`${base}/section`) || path.startsWith(`${base}/chapter`) || path.startsWith(`${base}/quiz`) : path.startsWith(p);
    topnav.append(h('a', { href: `#${p}`, class: active ? 'active' : '' }, label));
  }
}

function renderSidebar(cert, params) {
  clear(sidebar);
  if (!cert || !cert.sections.length) { layout.classList.add('no-sidebar'); return; }
  layout.classList.remove('no-sidebar');
  const progress = getProgress(cert.id);
  const settings = getSettings();
  const st = certStatus(cert, progress, settings);
  sidebar.append(
    h('a', { href: link('cert', cert.id), class: !params.sectionId && !params.chapterId ? 'active' : '' }, h('span', { class: 'tick' }, '⌂'), 'Overview'),
    h('div', { style: { padding: '6px 8px 0' } }, h('div', { class: 'small muted' }, `${st.percent}% complete`), h('div', { class: 'progress', style: { marginTop: '4px' } }, h('span', { style: { width: `${st.percent}%` } }))),
  );
  for (const s of cert.sections) {
    const status = sectionStatus(cert, s, progress, settings);
    const locked = isSectionLocked(cert, s, progress, settings);
    sidebar.append(h('h4', {}, `${s._index + 1}. ${s.title}`));
    sidebar.append(h('a', { href: link('cert', cert.id, 'section', s.id), class: params.sectionId === s.id && !params.chapterId ? 'active' : '' },
      h('span', { class: 'tick' }, locked ? '🔒' : status.complete ? '✓' : '•'), 'Section overview'));
    if (locked) continue;
    for (const c of s.chapters) {
      sidebar.append(h('a', { class: `sub ${params.chapterId === c.id ? 'active' : ''}`, href: link('cert', cert.id, 'chapter', c.id) },
        h('span', { class: 'tick' }, progress.chapters[c.id] ? '✓' : ''), c.title));
    }
    if (s.quiz.length) {
      sidebar.append(h('a', { class: 'sub', href: link('cert', cert.id, 'quiz', s.id) },
        h('span', { class: 'tick' }, status.quizPassed ? '✓' : ''), 'Section quiz'));
    }
  }
  sidebar.append(h('h4', {}, 'Final'), h('a', { href: link('cert', cert.id, 'exam') }, h('span', { class: 'tick' }, st.examUnlocked ? '★' : '🔒'), 'Sample exam'));
}

function notFound(msg = 'Page not found.') {
  return h('div', {}, h('h1', {}, 'Not found'), h('p', {}, msg), h('a', { class: 'btn', href: '#/' }, 'Back to certifications'));
}

async function render() {
  const guard = getLeaveGuard();
  if (guard && location.hash !== lastHash) {
    if (!guard()) { history.replaceState(null, '', lastHash); return; }
    setLeaveGuard(null);
  }
  lastHash = location.hash;
  const match = resolve(location.hash);
  const { path } = parseHash();
  const cert = match?.params.certId ? getCert(match.params.certId) : null;
  if (cert) syncCompletions(cert);
  renderTopnav(cert, path);
  renderSidebar(cert, match?.params || {});
  clear(app);
  if (!match) { app.append(notFound()); return; }
  if (match.params.certId && !cert) { app.append(notFound(`No certification "${match.params.certId}" is installed.`)); return; }
  try {
    const out = await match.handler({ params: match.params, query: match.query, cert, rerender: render, refreshChrome: () => { syncCompletions(cert); renderSidebar(cert, match.params); } });
    if (out) app.append(out);
  } catch (e) {
    console.error(e);
    app.append(notFound(e.message));
  }
  app.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

document.getElementById('theme-toggle').addEventListener('click', () => {
  const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  setSettings({ theme: next });
});
if (!getSettings().theme && matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark';

window.addEventListener('beforeunload', (e) => { if (getLeaveGuard()) { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('hashchange', render);
await loadAll();
render();

// Optional sync: when another device's progress arrives, refresh overview pages automatically and
// offer a refresh elsewhere (never mid-quiz or mid-exam, where it would wipe unsaved answers).
function toast(text, action) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast', role: 'status' }, text,
    action ? h('button', { class: 'btn sm', onclick: () => { el.remove(); action.run(); } }, action.label) : null,
    h('button', { class: 'btn sm', 'aria-label': 'Dismiss', onclick: () => el.remove() }, '✕'));
  document.body.append(el);
  setTimeout(() => el.remove(), 15000);
}
startAutoSync({ onRemoteChange: () => {
  reconcileAll();
  const { path } = parseHash();
  const overview = path === '/' || /^\/cert\/[^/]+$/.test(path) || path === '/settings';
  if (overview && !getLeaveGuard()) render();
  else toast('Progress synced from another device.', getLeaveGuard() ? null : { label: 'Refresh page', run: render });
} });
