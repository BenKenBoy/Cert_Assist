// Pure stateless-ACL model: ordered rules, first match wins, implicit deny. Unit tested.
// rule   = { action: 'allow'|'deny', proto: 'tcp'|'udp'|'icmp'|'any', src: 'any'|CIDR|IP, dst: same, port: 'any'|'443'|'1024-65535' }
// packet = { proto, src, dst, port }

export const PROTOS = ['any', 'tcp', 'udp', 'icmp'];

export function ipToInt(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || +p > 255)) return null;
  return parts.reduce((n, o) => (n << 8) + +o, 0) >>> 0;
}

export function validAddr(a) {
  if (a === 'any') return true;
  const [ip, bits] = a.split('/');
  if (ipToInt(ip) === null) return false;
  return bits === undefined || (/^\d{1,2}$/.test(bits) && +bits <= 32);
}

export function addrMatches(spec, ip) {
  if (spec === 'any') return true;
  const [base, bits = '32'] = spec.split('/');
  const mask = +bits === 0 ? 0 : (~0 << (32 - +bits)) >>> 0;
  return ((ipToInt(ip) & mask) >>> 0) === ((ipToInt(base) & mask) >>> 0);
}

export function validPort(p) {
  if (p === 'any') return true;
  const m = String(p).match(/^(\d{1,5})(?:-(\d{1,5}))?$/);
  if (!m) return false;
  const lo = +m[1], hi = m[2] ? +m[2] : lo;
  return lo >= 0 && hi <= 65535 && lo <= hi;
}

export function portMatches(spec, port) {
  if (spec === 'any') return true;
  const [lo, hi = lo] = String(spec).split('-').map(Number);
  return port >= lo && port <= hi;
}

export function validateRule(r) {
  const errs = [];
  if (!['allow', 'deny'].includes(r.action)) errs.push('Action must be allow or deny.');
  if (!PROTOS.includes(r.proto)) errs.push('Unknown protocol.');
  if (!validAddr(r.src)) errs.push(`Invalid source "${r.src}" (use any, an IP, or CIDR like 10.0.0.0/24).`);
  if (!validAddr(r.dst)) errs.push(`Invalid destination "${r.dst}".`);
  if (!validPort(r.port)) errs.push(`Invalid port "${r.port}" (use any, 443, or 1024-65535).`);
  if (r.proto === 'icmp' && r.port !== 'any') errs.push('ICMP has no ports — use "any".');
  return errs;
}

export function ruleMatches(r, p) {
  return (r.proto === 'any' || r.proto === p.proto)
    && addrMatches(r.src, p.src) && addrMatches(r.dst, p.dst)
    && (p.proto === 'icmp' || portMatches(r.port, p.port));
}

/** @returns {{ action: 'allow'|'deny', index: number }} index = matching rule, or -1 for the implicit deny */
export function evaluate(rules, p) {
  const index = rules.findIndex((r) => ruleMatches(r, p));
  return index < 0 ? { action: 'deny', index: -1 } : { action: rules[index].action, index };
}

/** Run a scenario's required tests. tests = [{ name, packet, expect }] */
export function runTests(rules, tests) {
  return tests.map((t) => {
    const r = evaluate(rules, t.packet);
    return { ...t, got: r.action, index: r.index, pass: r.action === t.expect };
  });
}

/** Rules that can never match because an earlier rule fully covers them (simple shadowing check). */
export function shadowed(rules) {
  const covers = (a, b) => {
    const addrCovers = (x, y) => {
      if (x === 'any') return true;
      if (y === 'any') return false;
      const xb = +(x.split('/')[1] ?? 32), yb = +(y.split('/')[1] ?? 32);
      return xb <= yb && addrMatches(x, y.split('/')[0]);
    };
    const portCovers = (x, y) => {
      if (x === 'any') return true;
      if (y === 'any') return false;
      const [xl, xh = xl] = x.split('-').map(Number), [yl, yh = yl] = y.split('-').map(Number);
      return xl <= yl && xh >= yh;
    };
    return (a.proto === 'any' || a.proto === b.proto) && addrCovers(a.src, b.src) && addrCovers(a.dst, b.dst) && portCovers(a.port, b.port);
  };
  return rules.map((r, i) => rules.slice(0, i).some((e) => covers(e, r)));
}
