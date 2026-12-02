// Pure digital-forensics model for the Security+ chain-of-custody lab. Unit tested.
//
// Part 1 — order of volatility (RFC 3227, "Guidelines for Evidence Collection and Archiving"):
// collect the evidence that disappears soonest first. Items in the same tier may be collected in
// either order. Part 2 — review a chain-of-custody log and flag every entry that would let opposing
// counsel challenge the evidence. The case is fictional.

// ------------------------------------------------------------------ order of volatility
export const VOLATILITY_ITEMS = [
  { id: 'regs', tier: 1, label: 'CPU registers and cache', why: 'Change every few nanoseconds; usually only captured as part of a memory dump.' },
  { id: 'net', tier: 2, label: 'Network state: routing table, ARP cache, open connections, process table', why: 'Gone the moment the machine is powered off or the connections time out.' },
  { id: 'ram', tier: 2, label: 'Memory (RAM) — running malware, decryption keys, command history', why: 'Lost at power-off; fileless malware and encryption keys may exist only here.' },
  { id: 'tmp', tier: 3, label: 'Temporary file systems and swap/page file', why: 'Overwritten as the system keeps running, but survives a power-off.' },
  { id: 'disk', tier: 4, label: 'Disk (bit-for-bit image of the drive)', why: 'Persistent, but changes while the system runs — image it with a write blocker.' },
  { id: 'logs', tier: 5, label: 'Remote logging and monitoring data (SIEM, firewall, EDR)', why: 'Stored elsewhere, but log retention eventually rolls it over.' },
  { id: 'topo', tier: 6, label: 'Physical configuration and network topology', why: 'Changes only when someone re-cables or reconfigures.' },
  { id: 'archive', tier: 7, label: 'Archival media (backup tapes, offline backups)', why: 'Designed to last for years.' },
];

/** A shuffled starting order that is never already correct. */
export function startOrder(seed = 7) {
  const ids = VOLATILITY_ITEMS.map((i) => i.id);
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  if (scoreOrder(ids).correct) ids.reverse();
  return ids;
}

/** Count pairs collected in the wrong order (a less volatile item before a more volatile one). */
export function scoreOrder(order) {
  const tier = Object.fromEntries(VOLATILITY_ITEMS.map((i) => [i.id, i.tier]));
  const wrong = [];
  for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) if (tier[order[i]] > tier[order[j]]) wrong.push([order[i], order[j]]);
  const misplaced = new Set(wrong.flat());
  return { correct: wrong.length === 0, inversions: wrong.length, misplaced: [...misplaced], maxInversions: 27 };
}

export const FIRST_ACTIONS = {
  prompt: 'A file server is still running and ransomware is encrypting shares. Legal says the case may go to court. What do you do first?',
  options: [
    { id: 'isolate', text: 'Disconnect it from the network (keep it powered on), then capture memory', best: true, why: 'Isolation stops the spread and the attacker’s access while preserving the volatile evidence in RAM.' },
    { id: 'poweroff', text: 'Pull the power cord immediately', why: 'Stops encryption, but destroys RAM — running processes, network connections and possibly the encryption key.' },
    { id: 'antivirus', text: 'Run a full antivirus scan on the server', why: 'Writes to the disk, may delete malware samples, and the attacker stays connected.' },
    { id: 'reimage', text: 'Restore the server from backup right away', why: 'Recovery before evidence collection destroys the evidence and the root cause is never found.' },
  ],
};

// ------------------------------------------------------------------ chain of custody
export const CASE = {
  title: 'Case 2026-114: suspected theft of the customer database',
  brief: 'A departing sales manager is suspected of copying the customer database. HR and legal approve seizing the company laptop (**E-01**, serial 5CD2141XQ) and a USB drive found in the docking station (**E-02**). Review the custody log and flag every entry that would let the other side challenge the evidence. Times in entries 1–5 are local (EST, UTC−5); entries 6–12 are recorded in UTC.',
  entries: [
    { id: 1, time: '09:12 EST', item: 'E-01, E-02', who: 'J. Ortiz (IR lead)', action: 'Photographed laptop and USB drive in place at the desk. Laptop running, screen locked. Captured RAM to a sterile external drive; SHA-256 of memory image recorded.', defect: null },
    { id: 2, time: '09:40 EST', item: 'E-01, E-02', who: 'J. Ortiz', action: 'Powered down; placed items in evidence bags #4471 and #4472, sealed with tamper-evident tape, signed and dated across the seal.', defect: null },
    { id: 3, time: '10:05 EST', item: 'E-01, E-02', who: 'J. Ortiz → “front desk”', action: 'Left with reception for safekeeping while the IR lead attended a meeting.', defect: 'Custody passed to an unnamed person with no signature, so nobody can account for the evidence during that time.' },
    { id: 4, time: '18:00–08:30 EST', item: 'E-01, E-02', who: 'J. Ortiz', action: 'Stored overnight in the IR lead’s desk drawer (unlocked).', defect: 'Evidence wasn’t in secured, access-controlled storage, so tampering can’t be ruled out. It belongs in an evidence locker with an access log.' },
    { id: 5, time: '08:45 EST', item: 'E-01, E-02', who: 'J. Ortiz → M. Chen (forensic examiner)', action: 'Seals inspected and intact. Both parties signed the transfer.', defect: null },
    { id: 6, time: '14:10 UTC', item: 'E-01', who: 'M. Chen', action: 'Removed the SSD and imaged it through a hardware write blocker. SHA-256 of drive and image: 9f2c…a71.', defect: null },
    { id: 7, time: '16:30 UTC', item: 'E-01', who: 'M. Chen', action: 'Reinstalled the SSD and booted the original laptop to “check which apps were installed”.', defect: 'Booting the original changed it (timestamps, logs, swap). Analysis must use the verified image, never the original.' },
    { id: 8, time: '19:00 UTC', item: 'E-01 image', who: 'M. Chen', action: 'Copied the image to the analysis workstation; SHA-256 of the copy: 9f2c…a71.', defect: null },
    { id: 9, time: '21:20 UTC', item: 'E-02', who: 'M. Chen', action: 'Browsed the USB drive directly on the analysis workstation (no write blocker). Hash recorded afterwards.', defect: 'No write blocker and no hash before access, so there is no way to show the drive wasn’t altered. Hash first, then work from a write-blocked image.' },
    { id: 10, time: '+1 day 13:05 UTC', item: 'E-01 image', who: 'M. Chen', action: 'Re-verified the working copy before writing the report: SHA-256 41be…03d. Continued the analysis.', defect: 'The hash no longer matches the acquisition hash (9f2c…a71), so integrity is broken. Stop, investigate and re-verify against the original image before going on.' },
    { id: 11, time: '+1 day 15:40 UTC', item: 'E-01, E-02', who: 'M. Chen → evidence locker (L. Park, custodian)', action: 'Re-sealed in new bags #4480/#4481; old seals kept with the evidence. Custodian signed; locker access log updated.', defect: null },
    { id: 12, time: '+1 day 16:00 UTC', item: '—', who: 'Legal (R. Singh)', action: 'Issued a legal hold to IT and the manager: preserve the user’s mailbox, file shares and VPN logs; suspend automatic deletion.', defect: null },
  ],
  // Common false alarms and why they're fine.
  notDefects: {
    1: 'Capturing RAM before powering down follows the order of volatility.',
    2: 'Sealed, signed and dated: exactly right.',
    5: 'A documented, signed transfer with seals checked.',
    6: 'Write blocker plus matching hashes: a forensically sound image.',
    8: 'Working copy verified against the acquisition hash.',
    11: 'Re-sealing and recording old seals keeps the trail unbroken.',
    12: 'A legal hold preserves other relevant data; it isn’t a custody problem.',
    tz: 'Switching from local time to UTC is fine because the offset is written down. Recording time zones is good practice.',
  },
};

export function scoreCustody(flagged) {
  const set = new Set(flagged);
  const defects = CASE.entries.filter((e) => e.defect).map((e) => e.id);
  const found = defects.filter((id) => set.has(id));
  const missed = defects.filter((id) => !set.has(id));
  const falseFlags = [...set].filter((id) => !defects.includes(id));
  return { found, missed, falseFlags, total: defects.length, perfect: !missed.length && !falseFlags.length };
}
