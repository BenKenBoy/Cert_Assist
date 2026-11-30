// Pure vulnerability-scan triage model. Unit tested.
// Hosts and findings are fictitious; finding names are generic on purpose (no real CVE IDs).

export const RESPONSES = {
  emergency: 'Emergency remediation now (patch / reconfigure under an emergency change)',
  scheduled: 'Remediate within the policy deadline (next maintenance window)',
  compensate: 'Compensating controls + time-limited exception',
  accept: 'Accept the risk (documented exception, risk owner approval)',
  fp: 'False positive — document the evidence and tune the scanner',
};

export const POLICY = [
  ['P1', 'Critical risk', '72 hours'],
  ['P2', 'High risk', '30 days'],
  ['P3', 'Medium risk', '90 days'],
  ['P4', 'Low risk', 'Next quarterly cycle or accept'],
];

export const ASSETS = {
  web01: { role: 'Customer-facing e-commerce web server', exposure: 'Internet', data: 'Payment card data (PCI DSS scope)', criticality: 'High' },
  vpn01: { role: 'Remote-access VPN appliance', exposure: 'Internet', data: 'Gateway to the internal network', criticality: 'High' },
  db01: { role: 'Customer database', exposure: 'Internal, segmented (app tier only)', data: 'Customer PII', criticality: 'High' },
  app02: { role: 'Internal application server (Linux)', exposure: 'Internal', data: 'Order processing', criticality: 'Medium' },
  hr01: { role: 'Legacy HR system on an end-of-life OS', exposure: 'Internal', data: 'Employee records', criticality: 'Medium' },
  prn03: { role: 'Office network printer', exposure: 'Internal (user VLAN)', data: 'Printed documents', criticality: 'Low' },
  adm02: { role: 'Admin portal for marketing staff', exposure: 'VPN only', data: 'Marketing content', criticality: 'Medium' },
  dev14: { role: 'Developer workstation (Linux)', exposure: 'Internal', data: 'Source code', criticality: 'Medium' },
  lab07: { role: 'Isolated test lab VM, decommissioned next week', exposure: 'Isolated lab network', data: 'None', criticality: 'Low' },
};

export const FINDINGS = [
  { id: 'V-101', host: 'web01', name: 'HTTP server remote code execution', cvss: 9.8, exploit: 'Exploited in the wild (on the Known Exploited Vulnerabilities list)', detection: 'Credentialed scan: vulnerable package version installed', patch: 'Vendor patch available',
    answer: { verdict: 'tp', priority: 'P1', response: 'emergency' }, explain: 'Internet-facing, in PCI scope, critical score and **actively exploited** — the textbook P1. Patch under an emergency change, then rescan to validate.' },
  { id: 'V-102', host: 'vpn01', name: 'Authentication bypass in VPN web portal', cvss: 9.1, exploit: 'Exploited in the wild; ransomware groups using it', detection: 'Version check against vendor advisory', patch: 'Vendor firmware fix available',
    answer: { verdict: 'tp', priority: 'P1', response: 'emergency' }, explain: 'Edge devices are prime initial-access targets. An exploited authentication bypass on the VPN is P1 — patch immediately (and hunt for signs of prior compromise).' },
  { id: 'V-110', host: 'web01', name: 'TLS library memory disclosure (leaks session data)', cvss: 7.5, exploit: 'Exploited in the wild; mass scanning observed', detection: 'Credentialed scan: vulnerable library version loaded', patch: 'Library update available; restart required',
    answer: { verdict: 'tp', priority: 'P1', response: 'emergency' }, explain: 'Only “High” by base score, yet it sits on the internet-facing payment server and is being **mass-exploited** to steal session data. Threat and environmental context make it more urgent than the 8.8 on the segmented database — P1.' },
  { id: 'V-103', host: 'db01', name: 'Database server local privilege escalation', cvss: 8.8, exploit: 'No known exploit; requires an authenticated database account', detection: 'Credentialed scan', patch: 'Patch available; needs a 30-minute outage',
    answer: { verdict: 'tp', priority: 'P2', response: 'scheduled' }, explain: 'High score and sensitive data, but it needs prior authenticated access, the host is segmented and nothing is exploiting it. **Environmental context** lowers urgency: P2 in the next maintenance window.' },
  { id: 'V-104', host: 'app02', name: 'SSH daemon version vulnerable to remote code execution', cvss: 8.1, exploit: 'Public proof-of-concept', detection: 'Non-credentialed: version banner only. Credentialed rescan shows the vendor’s backported fix is installed.', patch: 'Fixed in installed package (backport)',
    answer: { verdict: 'fp', priority: 'P4', response: 'fp' }, explain: 'Linux distributions often **backport** security fixes without changing the upstream version string, so banner-based checks misfire. The credentialed result is the evidence: document it and tune the scanner (prefer credentialed scans).' },
  { id: 'V-105', host: 'hr01', name: 'File-sharing service remote code execution', cvss: 9.0, exploit: 'Public exploit code', detection: 'Credentialed scan', patch: 'No patch — operating system is end of life',
    answer: { verdict: 'tp', priority: 'P1', response: 'compensate' }, explain: 'Critical and exploitable, but **no patch will ever come**. Apply compensating controls now — isolate it on its own segment, block the file-sharing port except from the one system that needs it, extra monitoring — under a time-limited exception while the replacement is funded.' },
  { id: 'V-106', host: 'prn03', name: 'SNMP default community string "public"', cvss: 7.5, exploit: 'Trivial to use; exposes configuration', detection: 'Network probe succeeded', patch: 'Configuration change',
    answer: { verdict: 'tp', priority: 'P3', response: 'scheduled' }, explain: 'Real (the probe worked) and easy to fix, but it’s a low-criticality internal device with no sensitive data, so its environmental risk is well below its base score. Change it within the medium-risk window — and add printer hardening to your baseline.' },
  { id: 'V-107', host: 'adm02', name: 'Stored cross-site scripting in admin portal', cvss: 6.1, exploit: 'None known', detection: 'Dynamic application scan (DAST) proof', patch: 'Fix in next application release',
    answer: { verdict: 'tp', priority: 'P3', response: 'scheduled' }, explain: 'Confirmed by the DAST proof, medium score, reachable only over VPN. Fix it in the next release (P3).' },
  { id: 'V-108', host: 'dev14', name: 'Windows file-sharing (SMBv1) vulnerability', cvss: 8.1, exploit: 'Exploited in the wild', detection: 'OS fingerprint guess; credentialed check shows a Linux host with port 445 closed', patch: 'n/a',
    answer: { verdict: 'fp', priority: 'P4', response: 'fp' }, explain: 'A Windows-only flaw reported on a Linux workstation with the port closed — the scanner guessed the OS wrong. A **false positive**; document the evidence and correct the asset fingerprint.' },
  { id: 'V-109', host: 'lab07', name: 'Web server discloses its version in headers', cvss: 3.7, exploit: 'Information only', detection: 'HTTP response header', patch: 'Configuration change',
    answer: { verdict: 'tp', priority: 'P4', response: 'accept' }, explain: 'True but low risk on an isolated VM that will be gone next week. Spending effort here is waste: **accept** it with a documented, expiring exception.' },
];

// The report lists findings the way scanners do: by CVSS base score, highest first.
FINDINGS.sort((a, b) => b.cvss - a.cvss);

export function gradeFinding(f, a) {
  const verdictOk = a.verdict === f.answer.verdict;
  const priorityOk = f.answer.verdict === 'fp' ? true : a.priority === f.answer.priority;
  const responseOk = a.response === f.answer.response;
  return { verdictOk, priorityOk, responseOk, score: (verdictOk ? 1 : 0) + (priorityOk ? 1 : 0) + (responseOk ? 1 : 0) };
}

export function triageSummary(answers) {
  const done = FINDINGS.filter((f) => answers[f.id]);
  const g = done.map((f) => ({ f, r: gradeFinding(f, answers[f.id]) }));
  const fps = FINDINGS.filter((f) => f.answer.verdict === 'fp');
  const p1 = FINDINGS.filter((f) => f.answer.priority === 'P1');
  return {
    done: done.length, total: FINDINGS.length,
    score: g.reduce((n, x) => n + x.r.score, 0), max: FINDINGS.length * 3,
    fpFound: fps.filter((f) => answers[f.id]?.verdict === 'fp').length, fpTotal: fps.length,
    tpMarkedFp: FINDINGS.filter((f) => f.answer.verdict === 'tp' && answers[f.id]?.verdict === 'fp').length,
    p1Found: p1.filter((f) => answers[f.id]?.priority === 'P1' && answers[f.id]?.verdict === 'tp').length, p1Total: p1.length,
    p1Extra: FINDINGS.filter((f) => f.answer.priority !== 'P1' && answers[f.id]?.priority === 'P1' && answers[f.id]?.verdict === 'tp').length,
  };
}

export function triageFlags(answers) {
  const s = triageSummary(answers);
  const all = s.done === s.total;
  return { fps: all && s.fpFound === s.fpTotal && s.tpMarkedFp === 0, p1: all && s.p1Found === s.p1Total && s.p1Extra === 0, overall: all && s.score / s.max >= 0.8 };
}
