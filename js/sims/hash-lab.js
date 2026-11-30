// Hash lab: see fixed-length output, the avalanche effect, and how a salt changes stored hashes.

import { h, clear, put } from '../core/dom.js';
import { simFrame, challenges } from './index.js';
import { HASH_ALGS, hexDigest, bitDiff, randomSalt } from './crypto-util.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Hashing Lab', 'HASH', 'Runs locally with the Web Crypto API', 'generic');
  if (!globalThis.crypto?.subtle) { put(body, h('p', { class: 'muted' }, 'Web Crypto is unavailable (open the app via https or localhost).')); put(host, frame); return; }

  const flags = {};
  const ch = challenges([
    { id: 'avalanche', text: 'Change a single character in B and watch roughly half of the output bits flip (avalanche effect).', done: (s) => s.avalanche },
    { id: 'same', text: 'Make A and B identical — identical input always gives an identical hash (integrity checking).', done: (s) => s.same },
    { id: 'salt', text: 'Salt the password: same password, different salts → different stored hashes.', done: (s) => s.salt },
  ], ctx, 'hash-lab');

  const alg = h('select', { onchange: () => run() }, HASH_ALGS.map((a) => h('option', { selected: a === 'SHA-256' }, a)));
  let touched = false;
  const a = h('input', { type: 'text', value: 'Transfer $100 to Alice', style: { width: '100%' }, oninput: () => { touched = true; run(); } });
  const b = h('input', { type: 'text', value: 'Transfer $100 to Alice!', style: { width: '100%' }, oninput: () => { touched = true; run(); } });
  const out = h('div');

  const pw = h('input', { type: 'text', value: 'Summer2026!', style: { width: '100%' }, oninput: () => runSalt() });
  let salts = [randomSalt(), randomSalt()];
  const saltOut = h('div');

  async function run() {
    const [ha, hb] = await Promise.all([hexDigest(alg.value, a.value), hexDigest(alg.value, b.value)]);
    const diff = bitDiff(ha, hb);
    const n = diff.filter(Boolean).length;
    clear(out);
    put(out,
      h('div', { class: 'small muted' }, `${alg.value} · ${ha.length * 4}-bit digest regardless of input length`),
      h('div', { class: 'mono' }, h('strong', {}, 'A: '), ha),
      h('div', { class: 'mono' }, h('strong', {}, 'B: '), hb),
      h('div', { class: 'bitgrid', style: { gridTemplateColumns: `repeat(${Math.min(64, diff.length)}, 1fr)` } }, diff.map((d) => h('span', { class: d ? 'diff' : '' }))),
      h('p', { class: 'small' }, n === 0
        ? h('span', { class: 'badge good' }, 'Hashes match — inputs are identical')
        : [h('span', { class: 'badge warn' }, `${n} of ${diff.length} bits differ (${Math.round((n / diff.length) * 100)}%)`), ' A tiny input change produces an unrecognisably different digest.']),
      alg.value === 'SHA-1' ? h('p', { class: 'small', style: { color: 'var(--bad)' } }, 'SHA-1 is deprecated: practical collisions have been demonstrated. Use SHA-256 or stronger.') : null,
    );
    if (!touched) return;
    const lenDiff = Math.abs(a.value.length - b.value.length);
    if (n === 0 && a.value.length) flags.same = true;
    if (n > diff.length * 0.3 && lenDiff === 0 && [...a.value].filter((c, i) => c !== b.value[i]).length === 1) flags.avalanche = true;
    ch.check(flags);
  }

  async function runSalt() {
    const [h1, h2, plain] = await Promise.all([hexDigest('SHA-256', salts[0] + pw.value), hexDigest('SHA-256', salts[1] + pw.value), hexDigest('SHA-256', pw.value)]);
    clear(saltOut);
    put(saltOut,
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, h('th', {}, 'Account'), h('th', {}, 'Salt'), h('th', {}, 'Stored hash = SHA-256(salt + password)'))),
        h('tbody', {},
          h('tr', {}, h('td', {}, 'alice'), h('td', { class: 'mono' }, salts[0]), h('td', { class: 'mono' }, h1.slice(0, 32) + '…')),
          h('tr', {}, h('td', {}, 'bob'), h('td', { class: 'mono' }, salts[1]), h('td', { class: 'mono' }, h2.slice(0, 32) + '…')),
          h('tr', {}, h('td', {}, h('span', { class: 'muted' }, 'unsalted')), h('td', {}, '—'), h('td', { class: 'mono' }, plain.slice(0, 32) + '…')))),
      h('p', { class: 'small muted' }, 'Both users chose the same password, but their stored hashes differ, so a precomputed rainbow table or one cracked hash doesn’t reveal the other. Real systems also use slow key-stretching functions (bcrypt, scrypt, Argon2, PBKDF2) instead of a single fast SHA-256.'),
    );
    flags.salt = true; ch.check(flags);
  }

  put(body,
    h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Algorithm:'), alg),
    h('label', { class: 'field' }, h('span', {}, 'Input A'), a),
    h('label', { class: 'field' }, h('span', {}, 'Input B'), b),
    out,
    h('h3', { style: { marginTop: '18px' } }, 'Salting passwords'),
    h('label', { class: 'field' }, h('span', {}, 'Password chosen by both users'), pw),
    h('button', { class: 'btn sm', onclick: () => { salts = [randomSalt(), randomSalt()]; runSalt(); } }, 'New random salts'),
    saltOut,
    ch.el,
  );
  run();
  // Don't auto-complete the salt challenge on load: render the table only when the learner interacts.
  put(saltOut, h('button', { class: 'btn primary sm', onclick: runSalt }, 'Hash with salts'));
  put(host, frame);
}
