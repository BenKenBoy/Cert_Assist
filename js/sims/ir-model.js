// Incident-response tabletop scenarios + scoring. Pure — unit tested.
// Each step: { id, phase, time, inject, choices: [{ text, score: 0|1|3, feedback, consequence? }] }

const C = (text, score, feedback, consequence) => ({ text, score, feedback, consequence });

export const IR_PHASES = ['Preparation', 'Detection', 'Analysis', 'Containment', 'Eradication', 'Recovery', 'Lessons learned'];

export const IR_SCENARIOS = {
  ransomware: {
    title: 'Friday-afternoon ransomware',
    brief: 'You are the on-call incident handler for a 400-person company. It is Friday at 4:47 p.m.',
    steps: [
      { id: 'r1', phase: 'Detection', time: 'Fri 16:47', inject: 'The help desk has taken three calls in ten minutes: files on the shared S: drive now end in **.locked**, and a **README_RESTORE.txt** ransom note appears in every folder.',
        choices: [
          C('Declare a security incident: open an incident ticket, page the IR lead and start a timestamped incident log.', 3, 'Correct. Formally declaring the incident triggers the playbook, roles and documentation from the start.'),
          C('Tell the callers to reboot their PCs and see if that fixes it.', 0, 'Rebooting destroys volatile evidence in memory and can help ransomware spread or finish encrypting.', 'Two more users rebooted — one PC now fails to boot and its memory evidence is gone.'),
          C('It’s nearly the weekend — log it and look on Monday.', 0, 'Ransomware spreads in minutes. Delay massively increases the damage.', 'By 18:00 a second file server is encrypting.'),
        ] },
      { id: 'r2', phase: 'Analysis', time: 'Fri 17:05', inject: 'EDR shows active encryption on file server **FS01** and workstations **PC-114** and **PC-207**. PC-114’s user opened an "invoice" attachment at **15:58**; the process then contacted **update-cdn-sync.net**.',
        choices: [
          C('Scope it: list affected hosts, collect IOCs (file hash, C2 domain, accounts), check whether backups are intact, and assign a severity.', 3, 'Correct. Analysis determines scope and severity so containment is targeted and complete.'),
          C('Start restoring FS01 from backup right now.', 1, 'Recovery before containment risks re-encryption and destroys evidence. Understand scope first.'),
          C('Post a notice on the company’s public social media account.', 0, 'External communication follows the communication plan and legal guidance — not the first analysis step.'),
        ] },
      { id: 'r3', phase: 'Containment', time: 'Fri 17:20', inject: 'Scope is confirmed: three hosts and one user account. Encryption is still running on FS01.',
        choices: [
          C('Isolate FS01, PC-114 and PC-207 with EDR network isolation, disable the user’s account, and block update-cdn-sync.net at DNS and the firewall.', 3, 'Correct. Targeted isolation stops the spread while keeping the machines (and their memory) available for forensics.'),
          C('Pull the power on every affected machine immediately.', 1, 'It stops encryption, but you lose volatile memory evidence (keys, processes, network connections). Isolate instead if you can.'),
          C('Shut down the entire corporate network and internet connection until further notice.', 1, 'Disproportionate: it halts the business and still doesn’t eradicate anything. Contain the affected scope.'),
        ] },
      { id: 'r4', phase: 'Analysis', time: 'Fri 17:40', inject: 'Legal says the company may pursue charges, so evidence must be admissible. PC-114 is isolated but still powered on.',
        choices: [
          C('Capture RAM from PC-114 first, then image the disk; hash both images and start a chain-of-custody record.', 3, 'Correct — order of volatility (memory before disk), integrity via hashing, admissibility via chain of custody.'),
          C('Image the disk first, then capture memory.', 1, 'Memory is more volatile than disk — capture it first.'),
          C('Reimage PC-114 now so the user can work on Monday.', 0, 'That destroys the evidence and the root cause. Never rebuild before preserving evidence.'),
        ] },
      { id: 'r5', phase: 'Containment', time: 'Fri 18:30', inject: 'A second note appears: pay **15 BTC** within 72 hours or the attackers will **publish data they exfiltrated**.',
        choices: [
          C('Escalate to leadership, legal counsel and the cyber-insurance carrier; consider contacting law enforcement; follow the communication plan; assess breach-notification obligations.', 3, 'Correct. Ransom, extortion and possible data breach are business, legal and regulatory decisions — not the handler’s alone.'),
          C('Quietly pay the ransom from the IT budget so the problem goes away.', 0, 'Paying doesn’t guarantee decryption or deletion, may be illegal (sanctions), and must never be decided unilaterally.'),
          C('Email all staff a detailed account of the attack and what data may have leaked.', 1, 'Communication should follow the comms plan on a need-to-know basis, coordinated with legal.'),
        ] },
      { id: 'r6', phase: 'Eradication', time: 'Sat 09:00', inject: 'Forensics shows the malware created a scheduled task for persistence and harvested cached credentials from PC-114.',
        choices: [
          C('Remove the malware and its persistence, reset all exposed credentials (including privileged accounts), patch the initial vector and tighten email attachment filtering.', 3, 'Correct. Eradication removes the cause and closes the door it came through.'),
          C('Delete the ransom notes from the shares.', 0, 'Cosmetic. The malware, persistence and stolen credentials remain.'),
          C('Reset only the PC-114 user’s password.', 1, 'Other cached credentials — possibly privileged ones — were harvested too.'),
        ] },
      { id: 'r7', phase: 'Recovery', time: 'Sat 14:00', inject: 'Two backups exist: an immutable offline copy from **Thursday 23:00**, and an online backup from **today 16:30** (after the 15:58 infection).',
        choices: [
          C('Restore from the Thursday immutable backup, scan restored systems before reconnecting, and monitor closely for reinfection.', 3, 'Correct. Restore from a known-clean point and verify before returning to production.'),
          C('Restore from the 16:30 backup — it has the newest data.', 1, 'That backup was taken after infection and may contain the malware or encrypted files. Weigh RPO against reinfection risk.'),
          C('Reconnect everything as soon as files open again.', 0, 'Recovery without verification and monitoring invites reinfection.'),
        ] },
      { id: 'r8', phase: 'Lessons learned', time: 'Following week', inject: 'Systems are back. Leadership asks what happens next.',
        choices: [
          C('Hold a blameless post-incident review: root cause, timeline, what worked, update the playbook, add phishing training, and track action items to completion.', 3, 'Correct. Lessons learned feeds back into preparation — the IR cycle closes.'),
          C('Close the ticket — everything works again.', 0, 'Skipping lessons learned means repeating the same incident.'),
          C('Discipline the employee who opened the attachment.', 0, 'Blame discourages people from reporting quickly. Fix processes and controls.'),
        ] },
    ],
  },
  bec: {
    title: 'Business email compromise',
    brief: 'You lead security for a mid-sized manufacturer. It is Tuesday morning.',
    steps: [
      { id: 'b1', phase: 'Detection', time: 'Tue 09:10', inject: 'Accounts payable says a long-standing supplier emailed **new bank details** last week, and a **$48,000** payment went to the new account yesterday. The supplier has now called asking why they haven’t been paid.',
        choices: [
          C('Declare an incident, involve the finance lead, and contact your bank immediately to try to recall the wire.', 3, 'Correct. Speed matters for wire recall; formal declaration starts the playbook.'),
          C('Reply to the supplier email thread asking them to confirm the change.', 0, 'The attacker may control that thread — verify out of band using a known phone number.'),
          C('Wait to see whether the supplier sends a formal complaint.', 0, 'Every hour reduces the chance of recovering the funds.'),
        ] },
      { id: 'b2', phase: 'Analysis', time: 'Tue 09:40', inject: 'Sign-in logs show the **CFO’s mailbox** accessed from an overseas IP minutes after a domestic login (impossible travel). There is an **inbox rule** forwarding emails containing "invoice" to an external address and deleting the originals.',
        choices: [
          C('Review sign-in logs, all mailbox rules and forwarding, OAuth app consents, and check other accounts for the same indicators.', 3, 'Correct. Determine full scope before acting — attackers often compromise several mailboxes and add persistence.'),
          C('Assume it’s just this one email and move on.', 1, 'The forwarding rule shows ongoing access; scope is unknown.'),
          C('Delete the CFO’s mailbox to remove the problem.', 0, 'That destroys evidence and business records.'),
        ] },
      { id: 'b3', phase: 'Containment', time: 'Tue 10:15', inject: 'Only the CFO account appears compromised. The attacker’s session is still active.',
        choices: [
          C('Revoke all sessions and tokens, reset the password, enforce MFA, remove the malicious rule and forwarding, and block the attacker’s IP.', 3, 'Correct. A password reset alone doesn’t end existing sessions or remove persistence like inbox rules.'),
          C('Reset the CFO’s password.', 1, 'Active sessions/tokens and the forwarding rule survive a password change.'),
          C('Disable email for the whole company.', 1, 'Disproportionate — contain the compromised account.'),
        ] },
      { id: 'b4', phase: 'Containment', time: 'Tue 11:00', inject: 'The CFO asks who else needs to know.',
        choices: [
          C('Notify legal and the cyber insurer, report to law enforcement (e.g. the FBI’s IC3 in the US), and warn the real supplier using a verified phone number.', 3, 'Correct. Legal, insurance and law-enforcement involvement help recovery and meet obligations.'),
          C('Email the supplier at the address that sent the fraudulent request.', 0, 'That address may belong to the attacker.'),
          C('Tell no one to avoid embarrassment.', 0, 'Concealment harms recovery and may breach legal duties.'),
        ] },
      { id: 'b5', phase: 'Eradication', time: 'Week 1', inject: 'You have budget for hardening.',
        choices: [
          C('Roll out phishing-resistant MFA, disable legacy authentication, block automatic forwarding to external domains, and enforce DMARC.', 3, 'Correct. These controls remove the techniques the attacker used.'),
          C('Rely on staff training alone.', 1, 'Training helps, but technical controls stop the same attack recurring.'),
          C('No changes — the account is clean now.', 0, 'The same weaknesses remain open.'),
        ] },
      { id: 'b6', phase: 'Lessons learned', time: 'Week 2', inject: 'Time for the post-incident review.',
        choices: [
          C('Add an out-of-band verification procedure and dual approval for any bank-detail change, and track the actions from a blameless review.', 3, 'Correct — fix the business process that allowed the fraud.'),
          C('Blame accounts payable and move on.', 0, 'Blame doesn’t fix the process gap.'),
          C('Skip the review.', 0, 'Lessons learned prevent repeats.'),
        ] },
    ],
  },
};

export const maxScore = (s) => s.steps.reduce((t, st) => t + Math.max(...st.choices.map((c) => c.score)), 0);

/** Score a full run. picks[i] = chosen index for step i. */
export function scoreRun(s, picks) {
  const log = s.steps.map((st, i) => ({ step: st, choice: st.choices[picks[i]], best: st.choices.reduce((b, c) => (c.score > b.score ? c : b)) }));
  const score = log.reduce((t, l) => t + (l.choice?.score ?? 0), 0);
  const max = maxScore(s);
  const byPhase = {};
  for (const l of log) { const p = (byPhase[l.step.phase] ||= { score: 0, max: 0 }); p.score += l.choice?.score ?? 0; p.max += l.best.score; }
  const pct = Math.round((score / max) * 100);
  const rating = pct >= 90 ? 'Excellent' : pct >= 70 ? 'Solid — review the misses' : pct >= 50 ? 'Needs work' : 'Revisit the IR process';
  return { score, max, pct, rating, byPhase, log };
}
