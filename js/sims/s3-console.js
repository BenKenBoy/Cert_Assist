// Interactive mock of the S3 console: buckets, uploads, versioning, delete markers,
// Block Public Access and lifecycle rules with a "fast-forward time" control.

import { h, clear, put } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as S3 from './s3-model.js';

const REGIONS = ['us-east-1', 'us-west-2', 'eu-west-1', 'ap-southeast-2'];
const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const className = (id) => S3.STORAGE_CLASSES.find((c) => c.id === id)?.name ?? id;

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Amazon S3', 'S3', 'Simulated console — nothing leaves your browser');
  const log = simLog();
  const state = { buckets: [], view: 'list', current: null, tab: props.tab || 'objects', showVersions: false, flags: {} };

  const ch = challenges([
    { id: 'create', text: 'Create a bucket (try an invalid or taken name first, e.g. "My_Bucket" or "images").', done: (s) => s.created },
    { id: 'version', text: 'Enable versioning, then upload the same key twice — see two versions.', done: (s) => s.twoVersions },
    { id: 'marker', text: 'Delete a versioned object and find its delete marker with "Show versions".', done: (s) => s.marker },
    { id: 'restore', text: 'Restore the object by deleting the delete marker.', done: (s) => s.restored },
    { id: 'bpa', text: 'Try to add a public-read bucket policy while Block Public Access is on.', done: (s) => s.bpaBlocked },
    { id: 'lifecycle', text: 'Add a lifecycle rule and fast-forward time until an object transitions.', done: (s) => s.transitioned },
  ], ctx, 's3-console');
  const flag = (k) => { state.flags[k] = true; ch.check(state.flags); };

  const view = h('div');
  put(body, view, log.el, ch.el);

  function render() {
    clear(view);
    if (state.view === 'list') renderList();
    else if (state.view === 'create') renderCreate();
    else renderBucket();
  }

  // ---------- Bucket list ----------
  function renderList() {
    put(view, 
      h('div', { class: 'row between' }, h('h3', {}, `Buckets (${state.buckets.length})`),
        h('button', { class: 'btn primary sm', onclick: () => { state.view = 'create'; render(); } }, 'Create bucket')),
      h('p', { class: 'muted small' }, 'Buckets are created in a Region, but the S3 console lists every bucket in your account. Bucket names share one global namespace.'),
      state.buckets.length
        ? h('table', { class: 'data' },
            h('thead', {}, h('tr', {}, ['Name', 'Region', 'Versioning', 'Access'].map((t) => h('th', {}, t)))),
            h('tbody', {}, state.buckets.map((b) => h('tr', {},
              h('td', {}, h('a', { href: 'javascript:void 0', onclick: () => { state.current = b; state.view = 'bucket'; state.tab = 'objects'; render(); } }, b.name)),
              h('td', {}, b.region), h('td', {}, b.versioning),
              h('td', {}, S3.publicAccessResult(b).public ? h('span', { class: 'badge bad' }, 'Public') : h('span', { class: 'badge good' }, 'Private'))))))
        : h('p', { class: 'muted' }, 'You don’t have any buckets yet.'),
    );
  }

  // ---------- Create bucket ----------
  function renderCreate() {
    const name = h('input', { type: 'text', placeholder: 'e.g. acme-reports-2026', style: { width: '100%' } });
    const region = h('select', {}, REGIONS.map((r) => h('option', { value: r }, r)));
    const errs = h('ul', { class: 'small', style: { color: 'var(--bad)' } });
    const validate = () => {
      clear(errs);
      const e = S3.validateBucketName(name.value.trim(), state.buckets.map((b) => b.name));
      e.forEach((m) => put(errs, h('li', {}, m)));
      return e;
    };
    name.addEventListener('input', validate);
    put(view, 
      h('div', { class: 'sim-crumbs' }, h('a', { onclick: () => { state.view = 'list'; render(); } }, 'Buckets'), ' › Create bucket'),
      h('h3', {}, 'Create bucket'),
      h('label', { class: 'field' }, h('span', {}, 'Bucket name'), name), errs,
      h('label', { class: 'field' }, h('span', {}, 'AWS Region'), region),
      h('p', { class: 'small muted' }, 'Defaults: Block all public access ✓ · Versioning disabled · Default encryption SSE-S3.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: () => {
          const n = name.value.trim();
          const e = validate();
          if (e.length) { log.err(`CreateBucket ${n || '(empty)'} failed: ${e[0]}`); return; }
          const b = S3.createBucket(n, region.value);
          state.buckets.push(b); state.current = b; state.view = 'bucket'; state.tab = 'objects';
          log.ok(`CreateBucket ${n} in ${region.value}`);
          flag('created'); render();
        } }, 'Create bucket'),
        h('button', { class: 'btn', onclick: () => { state.view = 'list'; render(); } }, 'Cancel')),
    );
    name.focus();
  }

  // ---------- Bucket detail ----------
  function renderBucket() {
    const b = state.current;
    const tabs = [['objects', 'Objects'], ['properties', 'Properties'], ['permissions', 'Permissions'], ['management', 'Management']];
    put(view, 
      h('div', { class: 'sim-crumbs' }, h('a', { onclick: () => { state.view = 'list'; render(); } }, 'Buckets'), ` › ${b.name}`),
      h('div', { class: 'row between' }, h('h3', {}, b.name), h('span', { class: 'badge' }, `${b.region} · day ${b.day}`)),
      h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([id, label]) =>
        h('button', { class: state.tab === id ? 'on' : '', role: 'tab', onclick: () => { state.tab = id; render(); } }, label))),
    );
    ({ objects: tabObjects, properties: tabProperties, permissions: tabPermissions, management: tabManagement })[state.tab](b);
  }

  function tabObjects(b) {
    const key = h('input', { type: 'text', placeholder: 'key, e.g. logs/app.log', value: state.lastKey || '', style: { flex: 1, minWidth: '160px' }, oninput: (e) => { state.lastKey = e.target.value; } });
    const cls = h('select', { onchange: (e) => { state.lastClass = e.target.value; } }, S3.STORAGE_CLASSES.map((c) => h('option', { value: c.id, selected: c.id === state.lastClass }, c.name)));
    const file = h('input', { type: 'file', style: { display: 'none' }, onchange: (e) => {
      const f = e.target.files[0]; if (!f) return;
      key.value = key.value.trim() || f.name; state.lastKey = key.value; doUpload(f.size); file.value = '';
    } });
    const doUpload = (size = Math.floor(500 + Math.random() * 3_000_000)) => {
      const k = key.value.trim();
      state.lastKey = k;
      if (!k) { log.err('PutObject failed: a key is required.'); return; }
      const v = S3.putObject(b, k, size, cls.value);
      log.ok(`PutObject ${k} → versionId ${v.versionId} (${className(v.storageClass)})`);
      if (b.versioning === 'Enabled' && b.objects[k].filter((x) => !x.deleteMarker).length >= 2) flag('twoVersions');
      render();
    };
    put(view, 
      h('div', { class: 'row' }, key, cls,
        h('button', { class: 'btn primary sm', onclick: () => doUpload() }, 'Upload (simulated)'),
        h('button', { class: 'btn sm', onclick: () => file.click() }, 'Pick a file…'), file),
      h('p', { class: 'small muted' }, 'S3 is flat: "folders" are just key prefixes. Picking a real file only reads its name and size.'),
      h('label', { class: 'toggle small' }, h('input', { type: 'checkbox', checked: state.showVersions, onchange: (e) => { state.showVersions = e.target.checked; render(); } }), 'Show versions'),
    );

    const rows = [];
    if (state.showVersions) {
      for (const k of Object.keys(b.objects).sort()) {
        b.objects[k].forEach((v, i) => rows.push(h('tr', {},
          h('td', {}, i === 0 ? k : h('span', { class: 'muted' }, '↳ ' + k)),
          h('td', { style: { fontFamily: 'var(--mono)', fontSize: '.78rem' } }, v.versionId, i === 0 ? h('span', { class: 'badge accent', style: { marginLeft: '6px' } }, 'current') : null),
          h('td', {}, v.deleteMarker ? h('span', { class: 'badge warn' }, 'Delete marker') : className(v.storageClass)),
          h('td', {}, v.deleteMarker ? '—' : fmtSize(v.size)),
          h('td', {}, h('button', { class: 'btn sm danger', onclick: () => {
            const wasMarker = v.deleteMarker && i === 0;
            S3.deleteVersion(b, k, v.versionId);
            log.info(`DeleteObject ${k} versionId=${v.versionId} (permanent)`);
            if (wasMarker && S3.latest(b, k)) { log.ok(`${k} restored — previous version is current again.`); flag('restored'); }
            render();
          } }, 'Delete version')))));
      }
    } else {
      for (const o of S3.listObjects(b)) rows.push(h('tr', {},
        h('td', {}, o.key), h('td', {}, className(o.current.storageClass)), h('td', {}, fmtSize(o.current.size)),
        h('td', {}, `day ${o.current.created}`),
        h('td', {}, h('button', { class: 'btn sm danger', onclick: () => {
          const r = S3.deleteObject(b, o.key);
          if (r.permanent) log.info(`DeleteObject ${o.key} — permanently removed (versioning disabled).`);
          else { log.info(`DeleteObject ${o.key} — delete marker ${r.marker.versionId} added; older versions retained.`); flag('marker'); }
          render();
        } }, 'Delete'))));
    }
    const head = state.showVersions ? ['Key', 'Version ID', 'Storage class', 'Size', ''] : ['Key', 'Storage class', 'Size', 'Uploaded', ''];
    put(view, rows.length
      ? h('table', { class: 'data' }, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))), h('tbody', {}, rows))
      : h('p', { class: 'muted' }, 'No objects.'));
  }

  function tabProperties(b) {
    const opts = b.versioning === 'Disabled' ? ['Disabled', 'Enabled'] : ['Enabled', 'Suspended'];
    put(view, 
      h('div', { class: 'card' }, h('h3', {}, 'Bucket Versioning'),
        h('p', { class: 'small muted' }, 'Keeps every version of every object. Once enabled, it can only be suspended — never disabled.'),
        h('div', { class: 'row' }, opts.map((o) => h('label', { class: 'toggle' },
          h('input', { type: 'radio', name: 'ver', checked: b.versioning === o, onchange: () => { S3.setVersioning(b, o); log.ok(`PutBucketVersioning ${o}`); render(); } }), o)))),
      h('div', { class: 'card' }, h('h3', {}, 'Default encryption'),
        h('p', { class: 'small muted' }, 'All new objects are encrypted at rest. SSE-KMS adds key policies, CloudTrail audit of key use and rotation control.'),
        h('select', { onchange: (e) => { b.encryption = e.target.value; log.ok(`PutBucketEncryption ${b.encryption}`); } },
          ['SSE-S3', 'SSE-KMS', 'DSSE-KMS'].map((e) => h('option', { selected: b.encryption === e }, e)))),
    );
  }

  function tabPermissions(b) {
    const res = S3.publicAccessResult(b);
    put(view, 
      h('div', { class: 'card' }, h('h3', {}, 'Block Public Access (bucket settings)'),
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: b.blockPublicAccess, onchange: (e) => {
          b.blockPublicAccess = e.target.checked; log.info(`PutPublicAccessBlock BlockAll=${b.blockPublicAccess}`); render();
        } }), 'Block all public access'),
        h('p', { class: 'small muted' }, 'On by default. Overrides ACLs and bucket policies that would grant public access. Can also be enforced account-wide.')),
      h('div', { class: 'card' }, h('h3', {}, 'Bucket policy'),
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: b.publicReadPolicy, onchange: (e) => {
          if (e.target.checked && b.blockPublicAccess) {
            log.err('PutBucketPolicy failed: AccessDenied — Block Public Access (BlockPublicPolicy) prevents public policies.');
            flag('bpaBlocked'); render(); return;
          }
          b.publicReadPolicy = e.target.checked; log.info(`PutBucketPolicy public-read=${b.publicReadPolicy}`); render();
        } }), 'Attach policy: Allow s3:GetObject to Principal "*"'),
        h('pre', {}, '{\n  "Effect": "Allow",\n  "Principal": "*",\n  "Action": "s3:GetObject",\n  "Resource": "arn:aws:s3:::' + b.name + '/*"\n}')),
      h('p', {}, 'Anonymous internet access: ', h('span', { class: `badge ${res.public ? 'bad' : 'good'}` }, res.public ? 'PUBLIC' : 'Denied'), ' ', h('span', { class: 'small muted' }, res.reason)),
    );
  }

  function tabManagement(b) {
    const prefix = h('input', { type: 'text', placeholder: 'prefix (blank = all objects)', style: { width: '180px' } });
    const t1c = h('select', {}, S3.STORAGE_CLASSES.slice(1).map((c) => h('option', { value: c.id, selected: c.id === 'STANDARD_IA' }, c.name)));
    const t1d = h('input', { type: 'number', value: 30, min: 0, style: { width: '80px' } });
    const t2c = h('select', {}, h('option', { value: '' }, '(none)'), S3.STORAGE_CLASSES.slice(2).map((c) => h('option', { value: c.id, selected: c.id === 'GLACIER' }, c.name)));
    const t2d = h('input', { type: 'number', value: 90, min: 0, style: { width: '80px' } });
    const exp = h('input', { type: 'number', placeholder: '—', min: 1, style: { width: '80px' } });

    put(view, 
      h('div', { class: 'card' }, h('h3', {}, 'Lifecycle rules'),
        b.lifecycle.length
          ? h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Prefix', 'Transitions', 'Expire', ''].map((t) => h('th', {}, t)))),
              h('tbody', {}, b.lifecycle.map((r, i) => h('tr', {},
                h('td', {}, r.prefix || '(all)'),
                h('td', {}, r.transitions.map((t) => `${t.days}d → ${className(t.storageClass)}`).join('; ')),
                h('td', {}, r.expireDays ? `${r.expireDays}d` : '—'),
                h('td', {}, h('button', { class: 'btn sm danger', onclick: () => { b.lifecycle.splice(i, 1); render(); } }, 'Remove'))))))
          : h('p', { class: 'muted small' }, 'No rules. Lifecycle rules transition or expire objects automatically based on age.'),
        h('div', { class: 'row small' }, 'Prefix', prefix),
        h('div', { class: 'row small' }, 'After', t1d, 'days →', t1c),
        h('div', { class: 'row small' }, 'After', t2d, 'days →', t2c),
        h('div', { class: 'row small' }, 'Expire after', exp, 'days'),
        h('button', { class: 'btn primary sm', style: { marginTop: '8px' }, onclick: () => {
          const transitions = [{ days: +t1d.value, storageClass: t1c.value }];
          if (t2c.value) transitions.push({ days: +t2d.value, storageClass: t2c.value });
          const rule = { prefix: prefix.value.trim(), transitions, expireDays: exp.value ? +exp.value : null };
          const errs = S3.validateLifecycleRule(rule);
          if (errs.length) { errs.forEach((e) => log.err(`PutLifecycleConfiguration: ${e}`)); return; }
          b.lifecycle.push(rule); log.ok('PutLifecycleConfiguration saved'); render();
        } }, 'Add rule')),
      h('div', { class: 'card' }, h('h3', {}, 'Time machine'),
        h('p', { class: 'small muted' }, 'Fast-forward simulated days to watch lifecycle rules act on current object versions.'),
        h('div', { class: 'row' }, [1, 30, 90, 180].map((d) => h('button', { class: 'btn sm', onclick: () => {
          const ev = S3.advanceDays(b, d);
          log.info(`+${d} days (now day ${b.day})`);
          ev.forEach((e) => log.ok(e));
          if (ev.some((e) => e.includes('→'))) flag('transitioned');
          render();
        } }, `+${d} days`)))),
    );
  }

  render();
  put(host, frame);
}
