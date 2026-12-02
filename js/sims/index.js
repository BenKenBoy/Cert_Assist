// Simulation registry. Sims are reusable across certifications: an AWS cert and a Security+ cert can
// both embed `iam-policy` for example. Each sim module exports `mount(host, props, ctx)`.
// Modules load lazily so chapters without sims stay light.

import { h, put } from '../core/dom.js';
import { recordActivity } from '../core/activity.js';

export const SIMS = {
  's3-console': () => import('./s3-console.js'),
  'iam-policy': () => import('./iam-policy.js'),
  'firewall-acl': () => import('./firewall-acl.js'),
  'hash-lab': () => import('./hash-lab.js'),
  'risk-calculator': () => import('./risk-calculator.js'),
  'vpc-builder': () => import('./vpc-builder.js'),
  'ec2-launch': () => import('./ec2-launch.js'),
  'log-analysis': () => import('./log-analysis.js'),
  'pki-chain': () => import('./pki-chain.js'),
  'responsibility-sorter': () => import('./responsibility-sorter.js'),
  'route53-lab': () => import('./route53-lab.js'),
  'xacct-role': () => import('./xacct-role.js'),
  'ir-tabletop': () => import('./ir-tabletop.js'),
  'cloudfront-lab': () => import('./cloudfront-lab.js'),
  's3-policy': () => import('./s3-policy.js'),
  'segmentation-lab': () => import('./segmentation-lab.js'),
  'asg-sim': () => import('./asg-sim.js'),
  'kms-policy': () => import('./kms-policy.js'),
  'phishing-lab': () => import('./phishing-lab.js'),
  'ddb-lab': () => import('./ddb-lab.js'),
  'decouple-lab': () => import('./decouple-lab.js'),
  'vulnscan-lab': () => import('./vulnscan-lab.js'),
  'rds-lab': () => import('./rds-lab.js'),
  'scp-lab': () => import('./scp-lab.js'),
  'access-lab': () => import('./access-lab.js'),
  'lambda-lab': () => import('./lambda-lab.js'),
  'storage-lab': () => import('./storage-lab.js'),
  'wifi-lab': () => import('./wifi-lab.js'),
  'uc-grants': () => import('./uc-grants.js'),
  'apigw-lab': () => import('./apigw-lab.js'),
  'backup-lab': () => import('./backup-lab.js'),
  'forensics-lab': () => import('./forensics-lab.js'),
};

export async function mountSim(id, host, props, ctx) {
  const loader = SIMS[id];
  if (!loader) { put(host, h('p', { class: 'muted' }, `[unknown simulation: ${id}]`)); return; }
  try {
    const mod = await loader();
    mod.mount(host, props, ctx);
  } catch (e) {
    console.error(e);
    put(host, h('p', { class: 'muted' }, `Simulation "${id}" failed to load.`));
  }
}

/** Shared chrome so every sim looks like a console window. theme: 'aws' (default) | 'generic'. */
export function simFrame(title, tag, hint, theme = 'aws') {
  const body = h('div', { class: 'sim-body' });
  const frame = h('section', { class: 'sim', 'aria-label': `${title} simulation` },
    h('div', { class: `sim-head ${theme}` }, h('span', { class: 'sim-tag' }, tag), h('strong', {}, title), hint ? h('span', { class: 'sim-hint' }, hint) : null),
    body);
  return { frame, body };
}

/** Small event log helper used by sims to narrate what the "service" did. */
export function simLog() {
  const el = h('div', { class: 'sim-log', 'aria-live': 'polite' });
  const add = (msg, cls = '') => { el.prepend(h('div', { class: cls }, `${new Date().toLocaleTimeString()}  ${msg}`)); };
  return { el, ok: (m) => add(m, 'ok'), err: (m) => add(m, 'err'), info: (m) => add(m) };
}

/** Challenge checklist: [{ id, text, done: state => bool }]. Persists completion via ctx. */
export function challenges(list, ctx, simKey) {
  const saved = new Set(ctx?.getSimState?.(simKey)?.done || []);
  const items = list.map((c) => ({ ...c, li: h('li', {}, c.text) }));
  const el = h('div', { class: 'sim-challenge' }, h('strong', {}, 'Try it: '), h('ul', {}, items.map((i) => i.li)));
  const check = (state) => {
    let changed = 0;
    for (const i of items) {
      if (!saved.has(i.id) && i.done(state)) { saved.add(i.id); changed++; }
      i.li.classList.toggle('done', saved.has(i.id));
    }
    if (changed) { ctx?.setSimState?.(simKey, { done: [...saved] }); if (ctx?.setSimState) recordActivity('sim', changed); }
  };
  check({});
  return { el, check };
}
