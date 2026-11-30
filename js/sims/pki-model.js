// Pure certificate-chain validation, modelled on what a browser checks. Unit tested.
// cert = { id, subject, issuer, signedBy, san: [], isCA, notBefore, notAfter, revoked }

export function hostMatches(pattern, host) {
  pattern = pattern.toLowerCase(); host = host.toLowerCase();
  if (!pattern.startsWith('*.')) return pattern === host;
  const rest = pattern.slice(2);
  const i = host.indexOf('.');
  return i > 0 && host.slice(i + 1) === rest; // a wildcard covers exactly one label
}

/**
 * Validate an ordered chain (leaf first). Returns { valid, checks: [{ name, pass, detail }] }.
 * scenario = { host, now, trustStore: [subject], certs: [cert] }
 */
export function validateChain(scenario, chainIds) {
  const certs = chainIds.map((id) => scenario.certs.find((c) => c.id === id));
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass, detail });
  if (!certs.length) { add('Chain present', false, 'Add certificates, leaf first.'); return { valid: false, checks }; }

  const leaf = certs[0];
  add('Leaf is an end-entity certificate', !leaf.isCA, leaf.isCA ? `${leaf.subject} is a CA certificate — start with the server's certificate.` : `${leaf.subject} is the server certificate.`);
  const nameOk = leaf.san.some((p) => hostMatches(p, scenario.host));
  add(`Name matches ${scenario.host}`, nameOk, nameOk ? `SAN ${leaf.san.find((p) => hostMatches(p, scenario.host))} covers the host.` : `SANs [${leaf.san.join(', ')}] don't cover ${scenario.host}. A wildcard covers exactly one label.`);

  for (let i = 0; i < certs.length - 1; i++) {
    const c = certs[i], p = certs[i + 1];
    const linked = c.issuer === p.subject;
    add(`${c.subject} → issued by ${p.subject}`, linked && c.signedBy === p.id,
      !linked ? `Issuer field "${c.issuer}" doesn't match next certificate's subject "${p.subject}" — wrong order or wrong certificate.`
        : c.signedBy !== p.id ? `Names match, but the signature doesn't verify with ${p.subject}'s public key (a different key with the same name).`
          : 'Issuer name matches and the signature verifies.');
    add(`${p.subject} is allowed to sign certificates`, p.isCA, p.isCA ? 'basicConstraints CA:TRUE.' : 'Not a CA certificate (CA:FALSE) — it cannot issue certificates.');
  }

  const now = new Date(scenario.now);
  for (const c of certs) {
    const ok = new Date(c.notBefore) <= now && now <= new Date(c.notAfter);
    add(`${c.subject} is within its validity period`, ok, ok ? `Valid ${c.notBefore} → ${c.notAfter}.` : `Valid ${c.notBefore} → ${c.notAfter}; today is ${scenario.now}.`);
  }
  for (const c of certs.slice(0, -1)) add(`${c.subject} not revoked (OCSP/CRL)`, !c.revoked, c.revoked ? 'OCSP responder reports status: revoked.' : 'OCSP status: good.');

  const root = certs.at(-1);
  const selfSigned = root.subject === root.issuer && root.signedBy === root.id;
  add('Chain ends at a self-signed root', selfSigned, selfSigned ? `${root.subject} is self-signed.` : `${root.subject} is not a root — the chain is incomplete.`);
  const trusted = scenario.trustStore.includes(root.subject);
  add('Root is in the client trust store', selfSigned && trusted, trusted ? `${root.subject} ships in the trust store.` : `${root.subject} is not trusted by this client.`);

  return { valid: checks.every((k) => k.pass), checks };
}

const NOW = '2026-11-30';
const root = { id: 'root', subject: 'Example Root CA', issuer: 'Example Root CA', signedBy: 'root', san: [], isCA: true, notBefore: '2016-01-01', notAfter: '2036-01-01', revoked: false };
const int2 = { id: 'int2', subject: 'Example Issuing CA 2', issuer: 'Example Root CA', signedBy: 'root', san: [], isCA: true, notBefore: '2024-01-01', notAfter: '2029-01-01', revoked: false };
const int1old = { id: 'int1', subject: 'Example Issuing CA 1', issuer: 'Example Root CA', signedBy: 'root', san: [], isCA: true, notBefore: '2018-01-01', notAfter: '2025-06-30', revoked: false };
const leaf = (o) => ({ id: 'leaf', subject: 'shop.example.com', issuer: 'Example Issuing CA 2', signedBy: 'int2', san: ['shop.example.com', 'www.example.com'], isCA: false, notBefore: '2026-06-01', notAfter: '2027-06-01', revoked: false, ...o });
const TRUST = ['Example Root CA', 'Other Public Root CA'];

export const PKI_SCENARIOS = {
  good: {
    title: 'Build a valid chain', host: 'shop.example.com', now: NOW, trustStore: TRUST,
    brief: 'A browser connects to https://shop.example.com. Assemble the chain the server should send, leaf first, then validate it. One intermediate in the pool is a distractor.',
    certs: [leaf(), int1old, int2, root],
    diagnosis: null,
  },
  expired: {
    title: 'Expired intermediate', host: 'shop.example.com', now: NOW, trustStore: TRUST,
    brief: 'Users report certificate warnings on https://shop.example.com. Build the chain and validate it.',
    certs: [leaf({ issuer: 'Example Issuing CA 1', signedBy: 'int1' }), int1old, root],
    diagnosis: { q: 'What is the problem?', choices: ['Hostname mismatch', 'The intermediate CA certificate has expired', 'The root is untrusted', 'The leaf is revoked'], answer: 1, why: 'Every certificate in the chain must be within its validity period — an **expired intermediate** breaks trust even though the leaf is fine. Reissue the leaf from a current intermediate.' },
  },
  mismatch: {
    title: 'Wildcard mismatch', host: 'api.dev.example.com', now: NOW, trustStore: TRUST,
    brief: 'A developer installed the company wildcard certificate on https://api.dev.example.com and browsers complain. Build and validate.',
    certs: [leaf({ subject: '*.example.com', san: ['*.example.com', 'example.com'] }), int2, root],
    diagnosis: { q: 'Why does validation fail?', choices: ['A wildcard covers only one subdomain level, so *.example.com doesn’t match api.dev.example.com', 'Wildcards are never trusted by browsers', 'The intermediate is expired', 'The root is missing'], answer: 0, why: '`*.example.com` matches `api.example.com` but **not** `api.dev.example.com`. Use a `*.dev.example.com` or SAN certificate.' },
  },
  revoked: {
    title: 'Revoked leaf', host: 'shop.example.com', now: NOW, trustStore: TRUST,
    brief: 'The server’s private key was leaked last week and the security team acted. Clients are now failing. Build and validate.',
    certs: [leaf({ revoked: true }), int2, root],
    diagnosis: { q: 'What does validation reveal, and what is the fix?', choices: ['Expired root — renew the root', 'The leaf was revoked; generate a new key pair and CSR and get a new certificate issued', 'Name mismatch — add a SAN', 'Nothing; clients are wrong'], answer: 1, why: 'Revocation (checked via **OCSP or CRL**) is the right response to a key compromise. Deploy a new certificate with a **new private key**.' },
  },
  untrusted: {
    title: 'Internal CA not trusted', host: 'intranet.corp.example', now: NOW, trustStore: TRUST,
    brief: 'IT built an internal CA for https://intranet.corp.example. Company laptops trust it, but a contractor’s laptop shows a warning. Build and validate as the contractor’s browser.',
    certs: [
      { id: 'leaf', subject: 'intranet.corp.example', issuer: 'Corp Internal Root', signedBy: 'iroot', san: ['intranet.corp.example'], isCA: false, notBefore: '2026-01-01', notAfter: '2027-01-01', revoked: false },
      { id: 'iroot', subject: 'Corp Internal Root', issuer: 'Corp Internal Root', signedBy: 'iroot', san: [], isCA: true, notBefore: '2024-01-01', notAfter: '2034-01-01', revoked: false },
    ],
    diagnosis: { q: 'Why does the contractor see a warning?', choices: ['The leaf is expired', 'The internal root CA is not in that device’s trust store', 'The hostname is wrong', 'Internal CAs can’t issue server certificates'], answer: 1, why: 'Private CAs are trusted only where their root is installed (e.g. pushed via **GPO/MDM** to managed devices). Unmanaged devices don’t have it — use a public CA for services those devices need.' },
  },
};
