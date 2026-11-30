// Tiny DOM helpers. No framework — keeps the project dependency-free and easy to host anywhere.

/**
 * Create an element. `attrs` keys starting with "on" become listeners; `class`, `style`,
 * `html` (trusted markup only!) and boolean attributes are handled.
 * Children may be strings, nodes, arrays, or null/false (skipped).
 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * Inline "markdown-lite" used in all content strings: **bold**, *italic*, `code`, [text](href).
 * Input is escaped first, so content authors cannot inject markup.
 */
export function inline(text) {
  let s = escapeHtml(text ?? '');
  // Pull code spans out first so * and _ inside them (e.g. `*.example.com`) aren't treated as emphasis.
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[+i]}</code>`);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => {
    const safe = /^(#|https?:\/\/)/.test(href) ? href : '#';
    const ext = safe.startsWith('http') ? ' target="_blank" rel="noopener"' : '';
    return `<a href="${safe}"${ext}>${t}</a>`;
  });
  return s;
}

/** Element whose content is inline-markdown text. */
export function md(tag, text, attrs = {}) { return h(tag, { ...attrs, html: inline(text) }); }

export function fmtDate(ts) { return new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); }

export function pct(n, d) { return d ? Math.round((n / d) * 100) : 0; }

export function progressBar(value, cls = '') {
  return h('div', { class: `progress ${cls}`, role: 'progressbar', 'aria-valuenow': value, 'aria-valuemin': 0, 'aria-valuemax': 100 },
    h('span', { style: { width: `${Math.max(0, Math.min(100, value))}%` } }));
}

/** Like Element.append, but flattens arrays and skips null/false (use instead of el.append in views). */
export function put(el, ...children) { return append(el, children); }
