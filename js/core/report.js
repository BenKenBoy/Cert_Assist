// "Report an issue": builds a link to GitHub's new-issue page with the title and body pre-filled.
// Nothing is sent anywhere by the app — the learner reviews the text on GitHub and submits it
// themselves, so the site stays fully static. Set ISSUES_URL to null to hide the links (e.g. forks).

export const ISSUES_URL = 'https://github.com/benkenboy/Cert_Assist/issues/new';

const MAX_URL = 7000; // GitHub rejects very long URLs; stay well under ~8 KB.
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
// Content strings use markdown-lite; strip it so the issue reads cleanly.
const plain = (s) => String(s ?? '').replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

const PROBLEMS = {
  question: ['The marked answer is wrong', 'The explanation is wrong or unclear', 'Out of date (the service or exam changed)', 'Typo, formatting or broken display', 'Something else'],
  chapter: ['Factually wrong', 'Out of date (the service or exam changed)', 'Unclear or missing something important', 'Typo, formatting, diagram or lab problem', 'Something else'],
  flashcard: ['The answer is wrong', 'Out of date', 'Unclear', 'Typo or formatting', 'Something else'],
  cert: ['Missing topic', 'Exam facts are out of date', 'Bug in the app', 'Something else'],
};

/**
 * @param {object} o
 * @param {'question'|'chapter'|'flashcard'|'cert'} o.kind
 * @param {{id:string, code:string, _version?:string}} o.cert
 * @param {string} [o.id]          item id
 * @param {string} [o.text]        stem / title / card front
 * @param {string} [o.where]       e.g. "Section 2 › VPC Basics"
 * @param {string} [o.itemVersion] item fingerprint
 * @param {string[]} [o.extra]     extra context lines (e.g. the learner's answer)
 * @param {string} [o.page]        page address (hash route only)
 * @param {string} [o.base]        override ISSUES_URL (tests)
 */
export function issueUrl({ kind, cert, id, text, where, itemVersion, extra = [], page, base = ISSUES_URL }) {
  if (!base) return null;
  const label = { question: 'question', chapter: 'chapter', flashcard: 'flashcard', cert: 'course' }[kind] || kind;
  const title = `[${cert.code}] ${label}${id ? ` ${id}` : ''}: ${clip(plain(text) || 'issue', 70)}`;
  const build = (n) => [
    '<!-- Issues are public. Please don’t include personal information. -->',
    '**What’s wrong?** (tick one)',
    ...(PROBLEMS[kind] || PROBLEMS.cert).map((x) => `- [ ] ${x}`),
    '',
    '**Details** (what should it say? a link to official docs helps):',
    '',
    '',
    '---',
    `- Course: ${cert.code} (\`${cert.id}\`)`,
    id ? `- Item: ${label} \`${id}\`${where ? ` — ${clip(plain(where), 120)}` : ''}` : null,
    text ? `- Text: ${clip(plain(text), n)}` : null,
    ...extra.map((x) => `- ${clip(plain(x), Math.max(80, n / 2))}`),
    `- Content version: ${cert._version || 'unknown'}${itemVersion ? ` · item ${itemVersion}` : ''}`,
    page ? `- Page: ${page}` : null,
  ].filter((x) => x != null).join('\n');
  let n = 400, url;
  do {
    const q = new URLSearchParams({ title, body: build(n), labels: 'content' });
    url = `${base}?${q.toString()}`;
    n = Math.floor(n * 0.6);
  } while (url.length > MAX_URL && n > 40);
  return url;
}

/** Answer text for an MCQ selection, using the letters the learner saw. */
export function describeSelection(q, order, selected) {
  if (!selected?.length || !Array.isArray(q.choices)) return null;
  const parts = selected.map((orig) => `${String.fromCharCode(65 + order.indexOf(orig))}. ${clip(plain(q.choices[orig]), 80)}`);
  const key = q.answer.map((orig) => String.fromCharCode(65 + order.indexOf(orig))).join(', ');
  return `My answer: ${parts.join('; ')} (marked correct: ${key})`;
}
