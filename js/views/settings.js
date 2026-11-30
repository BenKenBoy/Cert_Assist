import { h } from '../core/dom.js';
import { getSettings, setSettings, exportAll, importAll, resetProgress } from '../core/store.js';
import { listCerts, reconcileAll } from '../core/registry.js';

export function settingsView({ rerender }) {
  const s = getSettings();
  const toggle = (key, label, help) => h('div', { class: 'card' },
    h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: s[key], onchange: (e) => setSettings({ [key]: e.target.checked }) }), h('strong', {}, label)),
    h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, help));

  const fileInput = h('input', { type: 'file', accept: 'application/json', style: { display: 'none' }, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { importAll(JSON.parse(await f.text())); reconcileAll(); alert('Progress imported.'); rerender(); }
    catch (err) { alert(`Import failed: ${err.message}`); }
  } });

  return h('div', {},
    h('h1', {}, 'Settings & data'),
    h('h2', {}, 'Study regimen'),
    toggle('strictMode', 'Strict mode', 'Sections unlock in order: read every chapter and pass the quiz before moving on.'),
    h('div', { class: 'card' },
      h('label', { class: 'field' }, h('span', {}, 'Section quiz pass mark (%)'),
        h('input', { type: 'number', min: 50, max: 100, value: s.sectionPassPercent, onchange: (e) => setSettings({ sectionPassPercent: Math.min(100, Math.max(50, +e.target.value || 80)) }) })),
      h('label', { class: 'field' }, h('span', {}, 'New flashcards per review session'),
        h('input', { type: 'number', min: 0, max: 200, value: s.newCardsPerSession, onchange: (e) => setSettings({ newCardsPerSession: Math.max(0, +e.target.value || 0) }) }))),
    toggle('unlockExamEarly', 'Unlock sample exams early', 'Take a sample exam before finishing every section — useful for a diagnostic baseline.'),

    h('h2', {}, 'Your data'),
    h('p', { class: 'muted small' }, 'Progress, flashcard edits and exam history are stored only in this browser (localStorage). Export a backup to move between devices.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => {
        const blob = new Blob([JSON.stringify(exportAll(), null, 2)], { type: 'application/json' });
        const a = h('a', { href: URL.createObjectURL(blob), download: `cert-assist-backup-${new Date().toISOString().slice(0, 10)}.json` });
        a.click(); URL.revokeObjectURL(a.href);
      } }, 'Export backup'),
      h('button', { class: 'btn', onclick: () => fileInput.click() }, 'Import backup'), fileInput),
    h('h3', {}, 'Reset progress'),
    listCerts().filter((c) => c.sections.length).map((c) => h('div', { class: 'row', style: { marginBottom: '8px' } },
      h('span', {}, c.title), h('span', { class: 'spacer' }),
      h('button', { class: 'btn sm danger', onclick: () => { if (confirm(`Erase ALL progress, custom flashcards and exam history for ${c.code}? This cannot be undone.`)) { resetProgress(c.id); alert('Progress reset.'); } } }, 'Reset'))),
  );
}
