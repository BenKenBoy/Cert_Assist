// Diagram specs for Security+ SY0-801 (rendered by js/render/diagram.js).

export default {
  'zero-trust': {
    size: [740, 300],
    groups: [
      { x: 10, y: 10, w: 720, h: 120, label: 'Control plane — decides', cls: 'accent' },
      { x: 10, y: 150, w: 720, h: 140, label: 'Data plane — enforces', cls: 'dash' },
    ],
    nodes: [
      { id: 'pe', x: 60, y: 50, w: 200, h: 54, label: 'Policy Engine', sub: 'grant / deny / revoke', info: 'Evaluates each access request against policy plus signals (identity, device posture, location, threat intel) and makes the **decision**. This is **adaptive identity** and **policy-driven access control** in practice.' },
      { id: 'pa', x: 460, y: 50, w: 220, h: 54, label: 'Policy Administrator', sub: 'issues / kills session creds', info: 'Executes the Policy Engine’s decision by creating or tearing down the session path, e.g. issuing short-lived tokens, and tells the PEP what to do.' },
      { id: 'subj', x: 40, y: 200, w: 150, h: 54, label: 'Subject / system', sub: 'user + device', info: 'Users and devices are **never trusted by location**. Being "on the corporate network" earns nothing; every request is authenticated and authorised.' },
      { id: 'pep', x: 300, y: 200, w: 150, h: 54, label: 'Policy Enforcement Point', cls: 'warn', info: 'The gatekeeper in the data path (gateway, proxy, agent). It allows or blocks the connection as instructed by the PA.' },
      { id: 'res', x: 560, y: 200, w: 150, h: 54, label: 'Enterprise resource', cls: 'good', info: 'Resources sit in small **implicit trust zones** behind the PEP, which keeps **threat scope** small: a compromise can’t roam freely.' },
    ],
    edges: [
      { from: 'subj', to: 'pep', label: 'request' }, { from: 'pep', to: 'res', label: 'if allowed' },
      { from: 'pe', to: 'pa', label: 'decision' }, { from: 'pa', to: 'pep', label: 'configure', dashed: true },
    ],
  },

  'pki-chain': {
    size: [740, 220],
    nodes: [
      { id: 'root', x: 20, y: 70, w: 170, h: 64, label: 'Root CA', sub: 'self-signed · offline', cls: 'accent', info: 'The **root of trust**. Its self-signed certificate ships in OS/browser trust stores. Kept offline; compromise would undermine everything it signed.' },
      { id: 'int', x: 280, y: 70, w: 170, h: 64, label: 'Intermediate CA', sub: 'signed by root', info: 'Issues day-to-day certificates so the root key can stay offline. Revoking an intermediate limits blast radius.' },
      { id: 'leaf', x: 540, y: 70, w: 180, h: 64, label: 'Server certificate', sub: 'www.example.com', cls: 'good', info: 'Holds the server’s **public key**, subject/SANs, validity and the issuer’s signature. The client walks the chain up to a trusted root and checks revocation via **CRL** or **OCSP** (stapling avoids a client lookup).' },
    ],
    edges: [{ from: 'root', to: 'int', label: 'signs' }, { from: 'int', to: 'leaf', label: 'signs' }],
    texts: [{ x: 20, y: 30, text: 'Chain of trust: the browser trusts the leaf because it trusts the root that (indirectly) signed it.' }, { x: 540, y: 170, text: 'Requested with a CSR (contains public key, not private)' }],
  },

  'network-zones': {
    size: [760, 260],
    groups: [
      { x: 250, y: 20, w: 220, h: 220, label: 'Screened subnet (DMZ)', cls: 'warn' },
      { x: 560, y: 20, w: 190, h: 220, label: 'Internal / trusted', cls: 'good' },
    ],
    nodes: [
      { id: 'inet', x: 10, y: 105, w: 110, h: 50, label: 'Internet', sub: 'untrusted', info: 'Untrusted zone. Assume hostile traffic.' },
      { id: 'fw1', x: 150, y: 100, w: 80, h: 60, label: 'NGFW', cls: 'accent', info: 'Perimeter next-generation firewall: application awareness, IPS, TLS inspection. Default-deny inbound except published services.' },
      { id: 'web', x: 270, y: 60, w: 180, h: 46, label: 'Web server / WAF', info: 'Internet-facing services live in the screened subnet so a compromise doesn’t land directly in the internal network. A **WAF** filters layer-7 attacks (SQLi, XSS).' },
      { id: 'proxy', x: 270, y: 150, w: 180, h: 46, label: 'Reverse proxy / jump server', info: 'A **jump server** (bastion) is the single hardened, audited entry point for administrators into secure zones.' },
      { id: 'fw2', x: 480, y: 100, w: 70, h: 60, label: 'FW', cls: 'accent', info: 'Internal firewall: only specific DMZ → internal flows allowed (e.g. web server to the app tier on one port).' },
      { id: 'app', x: 580, y: 60, w: 150, h: 46, label: 'App & DB servers', info: 'Segment further (VLANs, microsegmentation) so a breach of one system can’t reach everything.' },
      { id: 'ids', x: 580, y: 150, w: 150, h: 46, label: 'IDS sensor (tap)', cls: 'box', info: 'An **IDS** on a tap/SPAN port is **passive**: it only alerts and can’t block. An inline **IPS** can block, but it sits in the traffic path and has a fail-open/fail-closed choice.' },
    ],
    edges: [{ from: 'inet', to: 'fw1', both: true }, { from: 'fw1', to: 'web' }, { from: 'fw1', to: 'proxy' }, { from: 'web', to: 'fw2' }, { from: 'fw2', to: 'app' }],
  },

  'saml-flow': {
    size: [740, 250],
    nodes: [
      { id: 'user', x: 20, y: 95, w: 130, h: 56, label: 'User (browser)', info: 'The principal. Authenticates **once** at the IdP and then reaches many apps (SSO).' },
      { id: 'sp', x: 300, y: 20, w: 170, h: 56, label: 'Service provider', sub: 'the SaaS app', cls: 'accent', info: 'Trusts the IdP. Never sees the user’s password: it validates the IdP’s **signed assertion** instead.' },
      { id: 'idp', x: 300, y: 170, w: 170, h: 56, label: 'Identity provider', sub: 'Entra ID, Okta, AD FS…', cls: 'good', info: 'Authenticates the user (password + MFA) and issues a signed **SAML assertion** (XML) or an **OIDC ID token** (JWT).' },
      { id: 'app', x: 570, y: 95, w: 150, h: 56, label: 'Access granted', cls: 'good' },
    ],
    edges: [
      { from: 'user', to: 'sp', label: '1 request app' }, { from: 'sp', to: 'idp', label: '2 redirect', dashed: true },
      { from: 'idp', to: 'user', label: '3 login + assertion' }, { from: 'sp', to: 'app', label: '4 validate → session' },
    ],
    texts: [{ x: 20, y: 240, text: 'SAML = authentication (XML assertions) · OAuth 2.0 = delegated authorization (access tokens) · OIDC = authentication layer on OAuth (ID tokens)' }],
  },

  'ir-lifecycle': {
    size: [760, 200],
    nodes: [
      { id: 'prep', x: 10, y: 60, w: 100, h: 60, label: 'Preparation', cls: 'accent', info: 'Policies, playbooks, contact lists, tooling, training and **tabletop exercises**, done before anything happens.' },
      { id: 'det', x: 125, y: 60, w: 95, h: 60, label: 'Detection', info: 'Alerts from SIEM/EDR/IDS, user reports, threat hunting. Determine whether an event is an **incident**.' },
      { id: 'ana', x: 235, y: 60, w: 95, h: 60, label: 'Analysis', info: 'Scope, severity, affected systems, indicators of compromise, initial root cause. Prioritise.' },
      { id: 'con', x: 345, y: 60, w: 105, h: 60, label: 'Containment', cls: 'warn', info: 'Stop the spread: isolate hosts, block IOCs, disable accounts. Preserve evidence. Containment comes **before** eradication.' },
      { id: 'era', x: 465, y: 60, w: 100, h: 60, label: 'Eradication', cls: 'warn', info: 'Remove the cause: malware, persistence, compromised accounts; patch the exploited vulnerability.' },
      { id: 'rec', x: 580, y: 60, w: 85, h: 60, label: 'Recovery', cls: 'good', info: 'Restore from known-good backups, rebuild, monitor closely for reinfection, return to normal operations.' },
      { id: 'les', x: 675, y: 60, w: 75, h: 60, label: 'Lessons', sub: 'learned', cls: 'good', info: 'Post-incident review: what happened, what worked, what to change. Feeds back into **preparation**.' },
    ],
    edges: [{ from: 'prep', to: 'det' }, { from: 'det', to: 'ana' }, { from: 'ana', to: 'con' }, { from: 'con', to: 'era' }, { from: 'era', to: 'rec' }, { from: 'rec', to: 'les' }],
    texts: [{ x: 380, y: 170, text: 'Lessons learned feed back into Preparation — it is a cycle', anchor: 'middle' }],
  },
};
