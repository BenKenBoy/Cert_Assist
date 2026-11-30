// Network segmentation model: devices placed in zones, default-deny inter-zone rules, and
// required/forbidden flows. Traffic inside a zone is unrestricted (no firewall in between).
// Unit tested.

export const ZONES = [
  { id: 'internet', name: 'Internet', fixed: true, note: 'Untrusted.' },
  { id: 'dmz', name: 'Screened subnet (DMZ)', note: 'Internet-facing services.' },
  { id: 'servers', name: 'Internal servers', note: 'Databases, directory services.' },
  { id: 'users', name: 'User LAN', note: 'Employee workstations and printers.' },
  { id: 'pci', name: 'Cardholder data environment', note: 'PCI DSS scope — keep it small and isolated.' },
  { id: 'iot', name: 'IoT / OT VLAN', note: 'Cameras, building systems — rarely patched.' },
  { id: 'guest', name: 'Guest Wi-Fi', note: 'Visitors: internet only.' },
  { id: 'mgmt', name: 'Management', note: 'Jump server; the only admin path.' },
];

export const SERVICES = [
  ['https', 'HTTPS (443)'], ['sql', 'SQL (1433)'], ['directory', 'LDAP/Kerberos (AD)'], ['admin', 'SSH/RDP (admin)'], ['print', 'Printing (9100)'], ['any', 'ANY (all services)'],
];

export const DEVICES = [
  { id: 'web', name: 'Public web server' },
  { id: 'db', name: 'Customer database' },
  { id: 'dc', name: 'Domain controller' },
  { id: 'hr', name: 'HR workstations' },
  { id: 'printer', name: 'Office printer' },
  { id: 'pos', name: 'POS terminals' },
  { id: 'camera', name: 'IP cameras' },
  { id: 'hvac', name: 'HVAC controller' },
  { id: 'guest', name: 'Visitor laptop' },
  { id: 'jump', name: 'Jump server' },
];
export const EXTERNAL = [
  { id: 'users-net', name: 'Internet users', zone: 'internet' },
  { id: 'sites', name: 'Internet websites', zone: 'internet' },
  { id: 'processor', name: 'Payment processor API', zone: 'internet' },
];

export const zoneName = (id) => ZONES.find((z) => z.id === id)?.name ?? id;
const nameOf = (id) => [...DEVICES, ...EXTERNAL].find((d) => d.id === id)?.name ?? id;

export function zoneOf(state, id) {
  const ext = EXTERNAL.find((e) => e.id === id);
  return ext ? ext.zone : state.placement[id];
}

export function flow(state, from, to, service) {
  const z1 = zoneOf(state, from), z2 = zoneOf(state, to);
  if (!z1 || !z2) return { allow: false, reason: 'A device is not placed in a zone.' };
  if (z1 === z2) return { allow: true, reason: `Same zone (${zoneName(z1)}) — no firewall between them, so everything is reachable.` };
  const rule = state.rules.find((r) => r.from === z1 && r.to === z2 && (r.service === service || r.service === 'any'));
  return rule
    ? { allow: true, reason: `Rule ${zoneName(z1)} → ${zoneName(z2)} allows ${rule.service === 'any' ? 'ANY service' : service}.` }
    : { allow: false, reason: `Default deny: no rule ${zoneName(z1)} → ${zoneName(z2)} for ${service}.` };
}

export const REQUIREMENTS = [
  { from: 'users-net', to: 'web', service: 'https', expect: true, why: 'The public website must be reachable.' },
  { from: 'users-net', to: 'web', service: 'admin', expect: false, why: 'Never expose admin protocols to the internet.' },
  { from: 'users-net', to: 'db', service: 'sql', expect: false, why: 'Databases must not be internet-reachable.' },
  { from: 'web', to: 'db', service: 'sql', expect: true, why: 'The web tier queries the database.' },
  { from: 'web', to: 'db', service: 'admin', expect: false, why: 'A compromised web server must not get admin access to the database.' },
  { from: 'web', to: 'hr', service: 'admin', expect: false, why: 'The DMZ must not be able to pivot into the user LAN.' },
  { from: 'hr', to: 'web', service: 'https', expect: true, why: 'Employees use the website too.' },
  { from: 'hr', to: 'dc', service: 'directory', expect: true, why: 'Workstations authenticate against Active Directory.' },
  { from: 'hr', to: 'db', service: 'sql', expect: false, why: 'Users go through the application, not straight to the database.' },
  { from: 'hr', to: 'printer', service: 'print', expect: true, why: 'Staff need to print.' },
  { from: 'hr', to: 'pos', service: 'admin', expect: false, why: 'Isolating POS shrinks PCI DSS scope.' },
  { from: 'pos', to: 'processor', service: 'https', expect: true, why: 'Terminals send transactions to the processor.' },
  { from: 'guest', to: 'sites', service: 'https', expect: true, why: 'Visitors get internet access.' },
  { from: 'guest', to: 'dc', service: 'directory', expect: false, why: 'Guests must not reach any internal system.' },
  { from: 'camera', to: 'sites', service: 'https', expect: false, why: 'IoT devices shouldn’t talk to the internet (botnets, data leaks).' },
  { from: 'camera', to: 'hr', service: 'admin', expect: false, why: 'A hacked camera must not reach workstations.' },
  { from: 'jump', to: 'hvac', service: 'admin', expect: true, why: 'Admins and vendors maintain OT only via the jump server.' },
  { from: 'hr', to: 'db', service: 'admin', expect: false, why: 'Admin access goes through the jump server, not from workstations.' },
];

export function checkAll(state) {
  return REQUIREMENTS.map((r) => {
    const f = flow(state, r.from, r.to, r.service);
    return { ...r, label: `${nameOf(r.from)} → ${nameOf(r.to)} (${r.service})`, got: f.allow, pass: f.allow === r.expect, reason: f.reason };
  });
}

export function flatNetwork() {
  return { placement: Object.fromEntries(DEVICES.map((d) => [d.id, 'users'])), rules: [{ from: 'internet', to: 'users', service: 'https' }, { from: 'users', to: 'internet', service: 'any' }] };
}
