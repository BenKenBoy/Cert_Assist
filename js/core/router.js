// Minimal hash router. Routes look like "#/cert/:certId/chapter/:chapterId".
// Hash routing means the app works on any static host (GitHub Pages, S3, a USB stick + `npm start`).

const routes = [];

export function route(pattern, handler) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/\//g, '\\/').replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '\\/?$');
  routes.push({ re, keys, handler });
}

export function parseHash(hash = location.hash) {
  const raw = hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(qs)) };
}

export function resolve(hash) {
  const { path, query } = parseHash(hash);
  for (const r of routes) {
    const m = path.match(r.re);
    if (m) return { handler: r.handler, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])), query, path };
  }
  return null;
}

export function navigate(path) { location.hash = path; }

export function link(...parts) { return '#/' + parts.map(encodeURIComponent).join('/'); }

// Navigation guard — a view (e.g. an exam in progress) can ask to confirm before leaving.
let leaveGuard = null;
export function setLeaveGuard(fn) { leaveGuard = fn; }
export function getLeaveGuard() { return leaveGuard; }
