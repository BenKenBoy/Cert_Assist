// Settings card for optional sync (see js/core/sync.js).

import { h } from '../core/dom.js';
import { reconcileAll } from '../core/registry.js';
import * as S from '../core/sync.js';

const when = (t) => (t ? new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'never');

export function syncPanel({ rerender }) {
  const host = h('div', { class: 'card' });
  const afterSync = (r) => { if (r?.changed?.length) reconcileAll(); paint(); if (r?.changed?.length) rerender(); };
  const act = (fn) => async () => { try { afterSync(await fn()); } catch (e) { if (e?.name !== 'AbortError') alert(`Sync: ${e.message || e}`); paint(); } };

  async function paint() {
    const st = S.syncStatus();
    const supported = S.fileSupported();
    const http = !!S.SYNC_ENDPOINT;
    const perm = st.mode === 'file' && supported ? await S.fileAdapter.permission() : null;
    const badge = st.mode === 'off' ? h('span', { class: 'badge' }, 'Off')
      : st.state === 'error' ? h('span', { class: 'badge bad' }, 'Error')
        : perm && perm !== 'granted' ? h('span', { class: 'badge warn' }, 'Paused')
          : h('span', { class: 'badge good' }, 'On');
    host.replaceChildren(
      h('div', { class: 'row between' }, h('strong', {}, 'Sync between devices'), badge),
      st.mode === 'off'
        ? h('p', { class: 'small muted' }, supported
          ? 'Keep progress in step across computers without an account: create a sync file in a folder your cloud drive already syncs (OneDrive, Dropbox, iCloud Drive, Google Drive), then choose the same file on your other computers. Cert_Assist only reads and writes the file on this computer — your cloud drive moves it.'
          : 'File sync needs a Chromium desktop browser (Chrome, Edge, Brave, Opera). In this browser, export a backup on one device and use “Merge a backup” on the other — progress from both is combined.')
        : h('div', { class: 'small' },
          h('div', {}, st.mode === 'file' ? 'Sync file: ' : 'Server: ', h('span', { class: 'mono' }, st.target || '—')),
          h('div', { class: 'muted' }, `Last synced: ${when(st.lastSync)}`),
          st.state === 'error' ? h('div', { style: { color: 'var(--bad)' } }, st.error) : null,
          perm && perm !== 'granted' ? h('div', { class: 'muted' }, 'The browser needs your permission again to use the sync file.') : null),
      h('div', { class: 'row', style: { marginTop: '8px' } },
        st.mode === 'off' && supported ? [
          h('button', { class: 'btn primary', onclick: act(async () => { await S.fileAdapter.choose(true); return S.enableSync('file'); }) }, 'Create sync file…'),
          h('button', { class: 'btn', onclick: act(async () => { await S.fileAdapter.choose(false); return S.enableSync('file'); }) }, 'Use existing sync file…'),
        ] : null,
        st.mode === 'off' && http ? h('button', { class: 'btn', onclick: act(() => S.enableSync('http')) }, 'Sync with server') : null,
        st.mode !== 'off' && perm && perm !== 'granted' ? h('button', { class: 'btn primary', onclick: act(async () => { await S.fileAdapter.permission(true); return S.syncNow(); }) }, 'Reconnect') : null,
        st.mode !== 'off' ? h('button', { class: 'btn', onclick: act(() => S.syncNow()) }, 'Sync now') : null,
        st.mode !== 'off' ? h('button', { class: 'btn', onclick: act(() => S.disableSync()) }, 'Turn off') : null),
      h('p', { class: 'small muted', style: { margin: '8px 0 0' } }, 'Merging keeps the best of both: chapter completions, best quiz scores, the latest flashcard review, every exam attempt and each device’s study points. The sync file holds the same data as an exported backup — keep it in a private folder.'));
  }
  paint();
  return host;
}
