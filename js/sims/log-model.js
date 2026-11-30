// Log-analysis scenarios + grading. Pure data/functions — unit tested in tests/secplus-sims.test.mjs.
// Each line: { id, ts, src, text, ioc }. Learners flag suspicious lines and answer questions.

const L = (id, ts, src, text, ioc = false) => ({ id, ts, src, text, ioc });

export const LOG_SCENARIOS = {
  spray: {
    title: 'Windows: from failed logons to domain foothold',
    brief: 'The SIEM raised a low-severity alert for failed logons on the RDP gateway. Review the Windows Security events (event IDs: 4624 logon success, 4625 logon failure, 4672 special privileges, 4720 account created, 4732 added to local group, 1102 audit log cleared, 4634 logoff).',
    lines: [
      L('s1', '08:58:11', 'Security', 'EventID=4624 Logon success User=mgarcia LogonType=2 Workstation=FIN-PC07 Src=10.0.5.21'),
      L('s2', '09:02:40', 'Security', 'EventID=4624 Logon success User=svc-sql LogonType=5 (service) Src=-'),
      L('s3', '09:10:03', 'Security', 'EventID=4625 Logon failure User=mgarcia Reason=bad password Src=10.0.5.21'),
      L('s4', '09:10:20', 'Security', 'EventID=4624 Logon success User=mgarcia LogonType=2 Src=10.0.5.21'),
      L('s5', '09:14:02', 'Security', 'EventID=4625 Logon failure User=aturner Reason=bad password Src=198.51.100.23', true),
      L('s6', '09:14:03', 'Security', 'EventID=4625 Logon failure User=bnguyen Reason=bad password Src=198.51.100.23', true),
      L('s7', '09:14:03', 'Security', 'EventID=4625 Logon failure User=cpatel Reason=bad password Src=198.51.100.23', true),
      L('s8', '09:14:04', 'Security', 'EventID=4625 Logon failure User=dlee Reason=bad password Src=198.51.100.23', true),
      L('s9', '09:14:06', 'Security', 'EventID=4624 Logon success User=jsmith LogonType=10 (RemoteInteractive) Src=198.51.100.23', true),
      L('s10', '09:15:40', 'Security', 'EventID=4672 Special privileges assigned User=jsmith Privileges=SeDebugPrivilege,SeBackupPrivilege', true),
      L('s11', '09:17:12', 'Security', 'EventID=4720 User account created NewAccount=svc-backup2 By=jsmith', true),
      L('s12', '09:17:30', 'Security', 'EventID=4732 Member added to group=Administrators Member=svc-backup2 By=jsmith', true),
      L('s13', '09:20:02', 'Security', 'EventID=4634 Logoff User=mgarcia'),
      L('s14', '09:21:55', 'Security', 'EventID=1102 The audit log was cleared By=jsmith', true),
    ],
    questions: [
      { q: 'What initial attack technique do the 09:14 events show?', choices: ['Brute force against one account', 'Password spraying across many accounts', 'Pass-the-hash', 'Phishing'], answer: 1, why: 'One failure per account, many accounts, same source, seconds apart = **password spraying**.' },
      { q: 'Which account was compromised?', choices: ['mgarcia', 'svc-sql', 'jsmith', 'svc-backup2'], answer: 2, why: '**jsmith** logged on successfully via RDP from the attacker’s IP right after the spray. mgarcia’s single failure was an internal typo followed by success.' },
      { q: 'Which event indicates the attacker tried to cover their tracks?', choices: ['4672', '4720', '4634', '1102'], answer: 3, why: '**1102** — the security audit log was cleared. Missing or cleared logs are themselves an indicator.' },
      { q: 'What is the best immediate containment step?', choices: ['Wait for more evidence', 'Disable jsmith and svc-backup2, block 198.51.100.23, preserve logs', 'Reimage every workstation', 'Email all staff a password reminder'], answer: 1, why: 'Contain: disable the compromised and attacker-created accounts, block the source, and preserve evidence (forward logs to the SIEM).' },
    ],
  },
  web: {
    title: 'Web server: injection and data theft',
    brief: 'An online store’s database CPU spiked overnight. Review the web server access log (format: client IP · request · status · bytes · user-agent).',
    lines: [
      L('w1', '02:11:05', 'access', '198.51.100.14 "GET /products?id=12" 200 5321 "Mozilla/5.0 (Windows NT 10.0)"'),
      L('w2', '02:11:09', 'access', '198.51.100.14 "GET /favicon.ico" 404 209 "Mozilla/5.0 (Windows NT 10.0)"'),
      L('w3', '02:12:30', 'access', '66.249.66.1 "GET /robots.txt" 200 112 "Googlebot/2.1"'),
      L('w4', '02:14:51', 'access', '203.0.113.77 "GET /products?id=12\'" 500 731 "sqlmap/1.8"', true),
      L('w5', '02:14:52', 'access', '203.0.113.77 "GET /products?id=12\' OR \'1\'=\'1" 200 98114 "sqlmap/1.8"', true),
      L('w6', '02:15:07', 'access', '203.0.113.77 "GET /products?id=12 UNION SELECT username,password_hash FROM users--" 200 48211 "sqlmap/1.8"', true),
      L('w7', '02:15:40', 'access', '203.0.113.77 "GET /download?file=../../../../etc/passwd" 403 199 "sqlmap/1.8"', true),
      L('w8', '02:16:02', 'access', '192.0.2.40 "POST /cart/add" 302 0 "Mozilla/5.0 (iPhone)"'),
      L('w9', '02:16:30', 'access', '192.0.2.40 "GET /checkout" 200 7710 "Mozilla/5.0 (iPhone)"'),
    ],
    questions: [
      { q: 'Which attack is primarily being performed?', choices: ['Cross-site scripting', 'SQL injection', 'CSRF', 'DDoS'], answer: 1, why: 'Quote characters, `OR \'1\'=\'1` and `UNION SELECT` in a parameter are **SQL injection**.' },
      { q: 'What in the log points to an automated attack tool?', choices: ['The 404 for favicon.ico', 'The user-agent "sqlmap/1.8"', 'The POST to /cart/add', 'Googlebot’s robots.txt request'], answer: 1, why: '**sqlmap** is an automated SQL injection tool, and it identifies itself in the user-agent by default.' },
      { q: 'What evidence suggests data was actually extracted?', choices: ['The 500 error on the first probe', 'The 403 on the traversal attempt', 'A 200 response of ~48 KB to the UNION SELECT request', 'The iPhone checkout'], answer: 2, why: 'A **successful (200), unusually large** response to a UNION query against the users table indicates data was returned.' },
      { q: 'Which fix addresses the root cause?', choices: ['Block the user-agent string', 'Parameterised queries / prepared statements', 'Add more database CPU', 'Enable directory listing'], answer: 1, why: '**Parameterised queries** fix the injection flaw; a WAF and IP blocks are useful compensating layers, but attackers can change user-agents.' },
    ],
  },
  dns: {
    title: 'Network: suspicious DNS from a workstation',
    brief: 'Egress filtering only allows workstations to use the internal resolver. Review DNS resolver logs and firewall logs for the last 10 minutes.',
    lines: [
      L('d1', '14:00:01', 'dns', '10.0.2.18 A login.microsoftonline.com → NOERROR'),
      L('d2', '14:00:05', 'dns', '10.0.2.44 TXT q7v2k9xa1b0p3mzt8e.cdn-sync-update.net → NOERROR', true),
      L('d3', '14:00:12', 'dns', '10.0.2.31 A www.google.com → NOERROR'),
      L('d4', '14:01:05', 'dns', '10.0.2.44 TXT 9fj2la0qk3m1zt7c5w.cdn-sync-update.net → NOERROR', true),
      L('d5', '14:01:30', 'fw', 'DENY udp 10.0.2.44:53122 → 8.8.8.8:53', true),
      L('d6', '14:01:44', 'dns', '10.0.2.18 A teams.microsoft.com → NOERROR'),
      L('d7', '14:02:05', 'dns', '10.0.2.44 TXT x0b8n2kq9d4l6rf1ha.cdn-sync-update.net → NOERROR', true),
      L('d8', '14:02:40', 'fw', 'ALLOW tcp 10.0.2.31:51544 → 142.250.80.36:443'),
      L('d9', '14:03:05', 'dns', '10.0.2.44 TXT m3c7q1z8w2e5r9t0ya.cdn-sync-update.net → NOERROR', true),
      L('d10', '14:03:20', 'dns', '10.0.2.18 AAAA outlook.office.com → NOERROR'),
    ],
    questions: [
      { q: 'What activity do 10.0.2.44’s queries most likely represent?', choices: ['Normal CDN traffic', 'DNS tunnelling / C2 beaconing', 'A DNS amplification attack against 10.0.2.44', 'Cache poisoning'], answer: 1, why: 'Exactly every 60 seconds, long random subdomains under one domain, TXT records = **beaconing/tunnelling** over DNS.' },
      { q: 'Which detail is the strongest indicator of automation?', choices: ['NOERROR responses', 'The precise 60-second interval', 'Use of IPv4', 'Queries to microsoft.com'], answer: 1, why: 'Humans don’t browse at perfectly regular intervals; **fixed-interval** traffic suggests malware calling home.' },
      { q: 'What does the firewall DENY to 8.8.8.8:53 tell you?', choices: ['Google DNS is down', 'The host tried to bypass the internal resolver, and egress filtering blocked it', 'The firewall is misconfigured', 'Nothing relevant'], answer: 1, why: 'Malware often tries public resolvers; **egress filtering** blocked it and created a useful indicator.' },
      { q: 'Best next steps?', choices: ['Isolate 10.0.2.44 and block/sinkhole cdn-sync-update.net', 'Delete the DNS logs', 'Allow 8.8.8.8 so the errors stop', 'Reboot the DNS server'], answer: 0, why: 'Contain the host and block the C2 domain, then investigate (EDR, memory capture) before eradication.' },
    ],
  },
};

/** Grade flagged line ids against the scenario's indicators. */
export function gradeFlags(scenario, flagged) {
  const set = new Set(flagged);
  const iocs = scenario.lines.filter((l) => l.ioc).map((l) => l.id);
  const hits = iocs.filter((id) => set.has(id));
  const missed = iocs.filter((id) => !set.has(id));
  const falsePositives = [...set].filter((id) => !iocs.includes(id));
  return { hits, missed, falsePositives, total: iocs.length, pass: missed.length === 0 && falsePositives.length <= 1 };
}

export function gradeAnswers(scenario, answers) {
  const results = scenario.questions.map((q, i) => ({ ...q, chosen: answers[i], correct: answers[i] === q.answer }));
  return { results, correct: results.filter((r) => r.correct).length, pass: results.every((r) => r.correct) };
}
