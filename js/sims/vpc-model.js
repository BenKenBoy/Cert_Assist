// Pure VPC model: subnets, route tables (longest-prefix match), IGW, NAT gateways, an S3 gateway
// endpoint and security groups. Answers "can A reach B?" with a reason, like a mini Reachability Analyzer.
// Unit tested in tests/aws-sims.test.mjs.

import { addrMatches, validAddr } from './firewall-model.js';

export const INTERNET_HOST = '203.0.113.50';   // a client on the internet
export const INTERNET_DEST = '198.51.100.80';   // an update server on the internet

const bits = (cidr) => +(cidr.split('/')[1] ?? 32);

export function cidrWithin(inner, outer) {
  return validAddr(inner) && validAddr(outer) && bits(inner) >= bits(outer) && addrMatches(outer, inner.split('/')[0]);
}
export function cidrsOverlap(a, b) { return cidrWithin(a, b) || cidrWithin(b, a); }

export const subnetOf = (s, id) => s.subnets.find((x) => x.id === id);
export const rtOf = (s, subnetId) => s.routeTables.find((r) => r.id === subnetOf(s, subnetId)?.routeTable);
export const instance = (s, id) => s.instances.find((i) => i.id === id);
export const sg = (s, id) => s.securityGroups.find((g) => g.id === id);

/** Longest-prefix match. Destination 's3' is matched only by a gateway endpoint route. */
export function lookup(rt, dest) {
  if (!rt) return null;
  if (dest === 's3') return rt.routes.find((r) => r.dest === 's3') || lookup(rt, INTERNET_DEST);
  let best = null;
  for (const r of rt.routes) {
    if (r.dest === 's3' || !validAddr(r.dest)) continue;
    if (addrMatches(r.dest, dest) && (!best || bits(r.dest) > bits(best.dest))) best = r;
  }
  return best;
}

function sgAllows(s, inst, proto, port, srcIp, srcInst) {
  for (const gid of inst.sgs) {
    const g = sg(s, gid);
    if (!g) continue;
    for (const r of g.inbound) {
      if (r.proto !== 'all' && r.proto !== proto) continue;
      if (r.proto !== 'all' && String(r.port) !== String(port)) continue;
      if (r.source.startsWith('sg-') ? srcInst?.sgs.includes(r.source) : addrMatches(r.source, srcIp)) return { ok: true, rule: `${g.id}: ${r.proto}/${r.port} from ${r.source}` };
    }
  }
  return { ok: false };
}

const fail = (reason) => ({ ok: false, reason });
const pass = (reason, via) => ({ ok: true, reason, via });

/** Internet client → instance:port (inbound). */
export function internetInbound(s, instId, port, proto = 'tcp') {
  const inst = instance(s, instId);
  const rt = rtOf(s, inst.subnet);
  if (!inst.publicIp) return fail(`${inst.name} has no public IP address, so it can't be addressed from the internet.`);
  if (!s.igwAttached) return fail('No internet gateway is attached to the VPC.');
  const route = lookup(rt, INTERNET_HOST);
  if (route?.target !== 'igw') return fail(`Return traffic can't leave: route table ${rt?.id ?? '(none)'} has no 0.0.0.0/0 → igw route, so ${subnetOf(s, inst.subnet).name} isn't a public subnet.`);
  const a = sgAllows(s, inst, proto, port, INTERNET_HOST, null);
  if (!a.ok) return fail(`Security group(s) ${inst.sgs.join(', ')} have no inbound rule allowing ${proto}/${port} from the internet.`);
  return pass(`Public IP + IGW route + ${a.rule}.`, 'igw');
}

/** Instance → instance:port within the VPC (local route; destination security group decides). */
export function connect(s, fromId, toId, port, proto = 'tcp') {
  const src = instance(s, fromId), dst = instance(s, toId);
  const route = lookup(rtOf(s, src.subnet), dst.ip);
  if (route?.target !== 'local') return fail(`No local route from ${src.name} to ${dst.ip}.`);
  const a = sgAllows(s, dst, proto, port, src.ip, src);
  if (!a.ok) return fail(`${dst.name}'s security group(s) ${dst.sgs.join(', ')} don't allow ${proto}/${port} from ${src.name} (${src.ip}, ${src.sgs.join(', ')}).`);
  return pass(`Local route + ${a.rule}.`, 'local');
}

/** Instance → internet (outbound-initiated, e.g. downloading patches). Security groups allow all outbound by default. */
export function egress(s, instId, dest = INTERNET_DEST) {
  const inst = instance(s, instId);
  const rt = rtOf(s, inst.subnet);
  const route = lookup(rt, dest);
  if (!route || route.target === 'local') return fail(`Route table ${rt?.id ?? '(none)'} has no route to the internet (0.0.0.0/0).`);
  if (route.target === 'igw') {
    if (!s.igwAttached) return fail('Route points at an internet gateway that is not attached.');
    if (!inst.publicIp) return fail(`Route goes straight to the IGW but ${inst.name} has no public IP — private instances need a NAT gateway.`);
    return pass('Direct via internet gateway (public IP).', 'igw');
  }
  if (route.target.startsWith('nat-')) {
    const nat = s.natGateways.find((n) => n.id === route.target);
    if (!nat) return fail(`Route targets ${route.target}, which doesn't exist.`);
    const natRoute = lookup(rtOf(s, nat.subnet), dest);
    if (natRoute?.target !== 'igw' || !s.igwAttached) return fail(`${nat.id} sits in ${subnetOf(s, nat.subnet).name}, which has no working route to the internet gateway. A NAT gateway must live in a public subnet.`);
    return pass(`Via ${nat.id} in ${subnetOf(s, nat.subnet).name} → internet gateway.`, 'nat');
  }
  return fail(`Unknown route target ${route.target}.`);
}

/** Instance → Amazon S3. Prefers a gateway endpoint (private, no NAT charges). */
export function s3Access(s, instId) {
  const inst = instance(s, instId);
  const route = lookup(rtOf(s, inst.subnet), 's3');
  if (route?.target === 'vpce-s3') return pass('Via the S3 gateway endpoint — traffic stays on the AWS network and avoids NAT data-processing charges.', 'endpoint');
  const e = egress(s, instId);
  return e.ok ? pass(`Over the internet path (${e.reason}) — works, but private-subnet traffic pays NAT charges. A gateway endpoint is better.`, e.via) : fail(`No S3 gateway endpoint route, and ${e.reason[0].toLowerCase()}${e.reason.slice(1)}`);
}

export function validateRoute(s, r) {
  const errs = [];
  if (r.dest !== 's3' && !validAddr(r.dest)) errs.push(`Destination "${r.dest}" is not a valid CIDR.`);
  if (r.dest === 's3' && r.target !== 'vpce-s3') errs.push('The S3 prefix list can only target the S3 gateway endpoint.');
  if (r.target === 'vpce-s3' && r.dest !== 's3') errs.push('A gateway endpoint route uses the S3 prefix list as its destination.');
  if (r.target.startsWith('nat-') && !s.natGateways.some((n) => n.id === r.target)) errs.push(`NAT gateway ${r.target} doesn't exist.`);
  if (!['local', 'igw', 'vpce-s3'].includes(r.target) && !r.target.startsWith('nat-')) errs.push(`Unknown target ${r.target}.`);
  return errs;
}

export function validateSgRule(r) {
  const errs = [];
  if (!['tcp', 'udp', 'all'].includes(r.proto)) errs.push('Protocol must be tcp, udp or all.');
  if (r.proto !== 'all' && !/^\d{1,5}$/.test(String(r.port))) errs.push('Port must be a number.');
  if (!r.source.startsWith('sg-') && !validAddr(r.source)) errs.push(`Source "${r.source}" must be a CIDR or a security group id.`);
  return errs;
}

/** tests: [{ name, kind: 'inbound'|'connect'|'egress'|'s3', from?, to?, port?, expect: bool, via? }] */
export function runTests(s, tests) {
  return tests.map((t) => {
    let r;
    if (t.kind === 'inbound') r = internetInbound(s, t.to, t.port);
    else if (t.kind === 'connect') r = connect(s, t.from, t.to, t.port);
    else if (t.kind === 'egress') r = egress(s, t.from);
    else r = s3Access(s, t.from);
    const pass = r.ok === t.expect && (!t.via || !t.expect || r.via === t.via);
    return { ...t, result: r, pass };
  });
}

/** Scenario: a classic three-tier app, deliberately mis-configured. */
export function threeTierScenario() {
  return {
    vpc: { cidr: '10.0.0.0/16' },
    igwAttached: false,
    subnets: [
      { id: 'subnet-pub-a', name: 'public-a', cidr: '10.0.1.0/24', az: 'us-east-1a', routeTable: 'rt-main' },
      { id: 'subnet-app-a', name: 'app-a', cidr: '10.0.11.0/24', az: 'us-east-1a', routeTable: 'rt-main' },
      { id: 'subnet-db-a', name: 'db-a', cidr: '10.0.21.0/24', az: 'us-east-1a', routeTable: 'rt-main' },
    ],
    routeTables: [
      { id: 'rt-main', name: 'main (default)', routes: [{ dest: '10.0.0.0/16', target: 'local' }] },
      { id: 'rt-public', name: 'public', routes: [{ dest: '10.0.0.0/16', target: 'local' }] },
      { id: 'rt-app', name: 'private-app', routes: [{ dest: '10.0.0.0/16', target: 'local' }] },
      { id: 'rt-db', name: 'private-db', routes: [{ dest: '10.0.0.0/16', target: 'local' }] },
    ],
    natGateways: [],
    securityGroups: [
      { id: 'sg-web', name: 'web', inbound: [{ proto: 'tcp', port: '22', source: '0.0.0.0/0' }] },
      { id: 'sg-app', name: 'app', inbound: [] },
      { id: 'sg-db', name: 'db', inbound: [{ proto: 'tcp', port: '5432', source: '10.0.0.0/16' }] },
    ],
    instances: [
      { id: 'web', name: 'web-1', subnet: 'subnet-pub-a', ip: '10.0.1.10', publicIp: false, sgs: ['sg-web'] },
      { id: 'app', name: 'app-1', subnet: 'subnet-app-a', ip: '10.0.11.10', publicIp: false, sgs: ['sg-app'] },
      { id: 'db', name: 'db-1', subnet: 'subnet-db-a', ip: '10.0.21.10', publicIp: false, sgs: ['sg-db'] },
    ],
  };
}

export const THREE_TIER_TESTS = [
  { name: 'Internet → web-1 HTTPS (443)', kind: 'inbound', to: 'web', port: 443, expect: true },
  { name: 'Internet → web-1 SSH (22) is blocked', kind: 'inbound', to: 'web', port: 22, expect: false },
  { name: 'web-1 → app-1 on 8080', kind: 'connect', from: 'web', to: 'app', port: 8080, expect: true },
  { name: 'Internet → app-1 is blocked', kind: 'inbound', to: 'app', port: 8080, expect: false },
  { name: 'app-1 → db-1 PostgreSQL (5432)', kind: 'connect', from: 'app', to: 'db', port: 5432, expect: true },
  { name: 'web-1 → db-1 is blocked (no tier skipping)', kind: 'connect', from: 'web', to: 'db', port: 5432, expect: false },
  { name: 'app-1 can download OS patches via a NAT gateway', kind: 'egress', from: 'app', expect: true, via: 'nat' },
  { name: 'db-1 has no internet path at all', kind: 'egress', from: 'db', expect: false },
  { name: 'app-1 reaches S3 through a gateway endpoint', kind: 's3', from: 'app', expect: true, via: 'endpoint' },
];
