// Security+ phishing-email analysis lab: inspect each message in a mock inbox (headers,
// authentication results, real link targets, attachments), then give a verdict, mark the red
// flags and choose a response. Feedback explains each message.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import { EMAILS, FLAGS, ACTIONS, gradeEmail, summary, challengeFlags } from './phishing-model.js';

const SVGNS = 'http://www.w3.org/2000/svg';

// A decorative, non-decodable QR-style pattern (fixed seed) so nothing real is ever encoded.
function qrGraphic() {
  const n = 21, c = 6, svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${n * c} ${n * c}`); svg.setAttribute('width', '126'); svg.setAttribute('height', '126'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR code image');
  let seed = 7731; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const finder = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  const ring = (x, y, ox, oy) => { const dx = x - ox, dy = y - oy; const m = Math.max(Math.abs(dx - 3), Math.abs(dy - 3)); return m === 3 || m <= 1; };
  const bg = document.createElementNS(SVGNS, 'rect'); bg.setAttribute('width', n * c); bg.setAttribute('height', n * c); bg.setAttribute('fill', '#fff'); svg.append(bg);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let on;
    if (finder(x, y)) on = ring(x, y, x < 7 ? 0 : n - 7, y < 7 ? 0 : n - 7);
    else on = rnd() > 0.5;
    if (on) { const r = document.createElementNS(SVGNS, 'rect'); r.setAttribute('x', x * c); r.setAttribute('y', y * c); r.setAttribute('width', c); r.setAttribute('height', c); r.setAttribute('fill', '#111'); svg.append(r); }
  }
  return svg;
}

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Phishing analysis — security awareness inbox', 'MAIL', 'All organisations and domains are fictitious', 'generic');
  const log = simLog();
  const answers = {};           // id -> submitted answer
  const drafts = {};            // id -> { verdict, flags:Set, action }
  let current = EMAILS[0].id;
  const ch = challenges([
    { id: 'verdicts', text: 'Classify all six messages correctly (phishing vs legitimate).', done: (f) => f.verdicts },
    { id: 'flags', text: 'Find at least 80% of the red flags with no more than two false flags.', done: (f) => f.flags },
    { id: 'safe', text: 'Choose a safe, correct response for every message — never click or reply to a phish.', done: (f) => f.safe },
  ], ctx, 'phishing-lab');

  const inbox = h('div', { class: 'mail-list' });
  const pane = h('div', { class: 'mail-pane' });
  const score = h('div');
  put(body, h('p', { class: 'small', html: inline('You are **Jordan Smith** (jsmith@northwind.example). Analyse each message: open the headers, **inspect links before trusting them**, then submit a verdict, the red flags you spotted and what you would do.') }),
    h('div', { class: 'mail-wrap' }, inbox, pane), score, log.el, ch.el,
    h('div', { class: 'row' }, h('span', { class: 'spacer' }), h('button', { class: 'btn sm', onclick: () => { for (const k of Object.keys(answers)) delete answers[k]; for (const k of Object.keys(drafts)) delete drafts[k]; log.info('Lab reset'); renderAll(); } }, 'Reset lab')));

  const draft = (id) => (drafts[id] ||= { verdict: null, flags: new Set(), action: null });

  function renderInbox() {
    clear(inbox);
    for (const e of EMAILS) {
      const a = answers[e.id], g = a && gradeEmail(e, a);
      put(inbox, h('button', { class: `mail-item ${e.id === current ? 'active' : ''}`, onclick: () => { current = e.id; renderAll(); } },
        h('div', { class: 'mail-item-top' }, h('strong', { class: 'mail-from' }, e.from.name),
          a ? h('span', { class: `badge ${g.verdictOk ? 'good' : 'bad'}` }, g.verdictOk ? '✓' : '✗') : h('span', { class: 'badge' }, 'new')),
        h('div', { class: 'small' }, e.subject), h('div', { class: 'small muted' }, e.date)));
    }
  }

  function bodyPara(e, text) {
    if (text === '[[qr]]') return h('div', { class: 'mail-qr' }, qrGraphic(),
      h('details', {}, h('summary', { class: 'small' }, '🔍 Decode QR (safely, in the lab)'), h('div', { class: 'small mono' }, e.qr)));
    const parts = text.split(/(\[\[\d+\]\])/);
    return h('p', {}, parts.map((p) => {
      const m = p.match(/^\[\[(\d+)\]\]$/);
      if (!m) return h('span', { html: inline(p) });
      const l = e.links[+m[1]];
      const real = h('span', { class: 'mail-href mono small', hidden: true }, `→ ${l.href}`);
      return h('span', {}, h('a', { class: 'mail-link', href: '#', title: 'Use Inspect to see the real destination', onclick: (ev) => { ev.preventDefault(); log.err('In real life that click would have opened the link. Inspect links instead of clicking.'); } }, l.text),
        ' ', h('button', { class: 'btn sm', onclick: (ev) => { real.hidden = !real.hidden; ev.target.textContent = real.hidden ? '🔍 Inspect' : 'Hide'; } }, '🔍 Inspect'), ' ', real);
    }));
  }

  function renderPane() {
    clear(pane);
    const e = EMAILS.find((x) => x.id === current);
    const a = answers[e.id];
    const d = draft(e.id);
    put(pane,
      h('div', { class: 'mail-head' },
        h('div', { class: 'mail-subject' }, e.subject),
        h('div', { class: 'small' }, h('strong', {}, e.from.name), ' ', h('span', { class: 'mono' }, `<${e.from.addr}>`)),
        h('div', { class: 'small muted' }, `To: jsmith@northwind.example · ${e.date}`),
        h('details', { class: 'small' }, h('summary', {}, 'Show full headers'),
          h('pre', { class: 'mail-raw' }, [
            `From: "${e.from.name}" <${e.from.addr}>`,
            e.replyTo ? `Reply-To: <${e.replyTo}>` : null,
            `Return-Path: <${e.returnPath}>`,
            ...e.received.map((r) => `Received: ${r}`),
            `Authentication-Results: ${e.auth}`,
            `Subject: ${e.subject}`,
          ].filter(Boolean).join('\n')))),
      h('div', { class: 'mail-body' }, e.body.map((p) => bodyPara(e, p)),
        e.attachments.length ? h('div', { class: 'row' }, e.attachments.map((t) => h('span', { class: 'mail-att', title: 'Attachments cannot be opened in the lab' }, '📎 ', h('span', { class: 'mono' }, t.name), h('span', { class: 'muted' }, ` · ${t.size}`)))) : null),
      a ? feedback(e, a) : form(e, d),
    );
  }

  function form(e, d) {
    const submit = h('button', { class: 'btn primary', onclick: () => {
      if (!d.verdict || !d.action) { log.err('Choose a verdict and a response before submitting.'); return; }
      answers[e.id] = { verdict: d.verdict, flags: [...d.flags], action: d.action };
      const g = gradeEmail(e, answers[e.id]);
      log[g.verdictOk && g.actionOk ? 'ok' : 'info'](`${e.subject.slice(0, 40)}… — ${g.verdictOk ? 'correct verdict' : 'wrong verdict'}${g.unsafe ? ', UNSAFE response' : ''}`);
      if (g.unsafe) log.err(d.action === 'click' ? 'You opened attacker content. Report it to the security team immediately.' : 'Replying confirms your address is live and engages the attacker.');
      ch.check(challengeFlags(answers));
      renderAll();
    } }, 'Submit analysis');
    // Inputs mutate the draft only; nothing re-renders until Submit.
    return h('div', { class: 'card' },
      h('strong', {}, 'Your analysis'),
      h('div', { class: 'row small', style: { marginTop: '6px' } }, 'Verdict:',
        ['phish', 'legit'].map((v) => h('label', {}, h('input', { type: 'radio', name: `v-${e.id}`, checked: d.verdict === v, onchange: () => { d.verdict = v; } }), v === 'phish' ? ' Phishing / malicious' : ' Legitimate'))),
      h('div', { class: 'small', style: { marginTop: '8px' } }, h('div', { class: 'muted' }, 'Red flags you found (tick none for a clean message):'),
        h('div', { class: 'flag-grid' }, Object.entries(FLAGS).map(([id, label]) => h('label', {}, h('input', { type: 'checkbox', checked: d.flags.has(id), onchange: (ev) => { ev.target.checked ? d.flags.add(id) : d.flags.delete(id); } }), ` ${label}`)))),
      h('div', { class: 'small', style: { marginTop: '8px' } }, h('div', { class: 'muted' }, 'What do you do?'),
        Object.entries(ACTIONS).map(([id, label]) => h('div', {}, h('label', {}, h('input', { type: 'radio', name: `a-${e.id}`, checked: d.action === id, onchange: () => { d.action = id; } }), ` ${label}`)))),
      h('div', { class: 'row', style: { marginTop: '8px' } }, submit));
  }

  function feedback(e, a) {
    const g = gradeEmail(e, a);
    return h('div', { class: `callout ${g.unsafe ? 'warning' : g.verdictOk && g.actionOk ? 'tip' : 'note'}` },
      h('div', { class: 'callout-title' }, `${e.verdict === 'phish' ? 'Phishing' : 'Legitimate'} — your verdict was ${g.verdictOk ? 'correct' : 'wrong'}`),
      h('p', { html: inline(e.explain) }),
      e.flags.length ? h('p', { class: 'small' }, h('strong', {}, 'Red flags: '), e.flags.map((f) => h('span', { class: `badge ${a.flags.includes(f) ? 'good' : 'bad'}`, style: { marginRight: '4px' } }, `${a.flags.includes(f) ? '✓' : 'missed'} ${FLAGS[f]}`))) : null,
      g.falseFlags.length ? h('p', { class: 'small' }, h('strong', {}, 'Not actually present: '), g.falseFlags.map((f) => FLAGS[f]).join('; ')) : null,
      h('p', { class: 'small' }, h('strong', {}, 'Your response: '), ACTIONS[a.action], ' — ', g.unsafe ? h('span', { class: 'badge bad' }, 'unsafe') : g.actionOk ? h('span', { class: 'badge good' }, 'good choice') : h('span', { class: 'badge warn' }, `better: ${e.good.map((x) => ACTIONS[x]).join(' or ')}`)));
  }

  function renderScore() {
    const s = summary(answers);
    clear(score);
    if (!s.done) return;
    put(score, h('div', { class: 'row small', style: { margin: '8px 0' } },
      h('span', { class: 'badge' }, `${s.done}/${s.total} analysed`),
      h('span', { class: `badge ${s.verdicts === s.done ? 'good' : 'warn'}` }, `${s.verdicts} correct verdicts`),
      h('span', { class: `badge ${s.recall >= 0.8 ? 'good' : 'warn'}` }, `${Math.round(s.recall * 100)}% of red flags found`),
      h('span', { class: `badge ${s.falseFlags <= 2 ? 'good' : 'warn'}` }, `${s.falseFlags} false flags`),
      h('span', { class: `badge ${s.unsafe ? 'bad' : 'good'}` }, `${s.unsafe} unsafe responses`)));
  }

  function renderAll() { renderInbox(); renderPane(); renderScore(); }
  renderAll();
  put(host, frame);
}
