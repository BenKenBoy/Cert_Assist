// Pure phishing-analysis model: a mock inbox and grading. Unit tested.
// All organisations and domains are fictitious (.example is reserved for documentation).

export const FLAGS = {
  lookalike: 'Sender domain is a lookalike of ours',
  replyTo: 'Reply-To differs from the From address',
  authFail: 'SPF / DKIM / DMARC failure',
  linkMismatch: 'Link text doesn’t match the real destination',
  urgency: 'Urgency, threats or deadlines',
  secrecy: 'Asks for secrecy or to skip normal process',
  payment: 'Unusual payment, wire or gift-card request',
  attachment: 'Dangerous attachment type',
  credentials: 'Asks for a password, MFA code or sign-in',
  freemail: 'Executive writing from a free-mail account',
  qr: 'QR code instead of a normal link',
};

export const ACTIONS = {
  report: 'Report it with the Phish Alert button',
  verify: 'Verify out-of-band (call a known number)',
  proceed: 'Legitimate — read it and carry on normally',
  reply: 'Reply to the sender',
  click: 'Open the link / attachment / scan the QR code',
};

const auth = (spf, dkim, dmarc, domain) => `mx.northwind.example; spf=${spf} smtp.mailfrom=${domain}; dkim=${dkim} header.d=${domain}; dmarc=${dmarc} header.from=${domain}`;

export const EMAILS = [
  {
    id: 'pw', from: { name: 'Northwind IT Service Desk', addr: 'helpdesk@northw1nd.example' }, replyTo: null, returnPath: 'bounce@northw1nd.example',
    subject: 'ACTION REQUIRED: Your password expires in 2 hours', date: 'Mon 30 Nov 2026 07:12',
    received: ['from vps-2231.hostcloud.example (203.0.113.45) by mx.northwind.example'], auth: auth('pass', 'pass', 'pass', 'northw1nd.example'),
    body: ['Dear user,', 'Your Northwind network password expires in **2 hours**. To avoid losing access to email and files, confirm your current password now:', '[[0]]', 'If you do not act, your account will be locked and you will need to visit the service desk in person.', 'IT Service Desk'],
    links: [{ text: 'https://portal.northwind.example/reset', href: 'https://northw1nd-login.example/reset?u=jsmith' }], attachments: [],
    verdict: 'phish', flags: ['lookalike', 'linkMismatch', 'urgency', 'credentials'], optional: [], good: ['report'],
    explain: 'Credential phishing. **northw1nd.example** uses the digit 1 in place of an L, and the link text shows our portal while the real link goes to the attacker’s domain. SPF, DKIM and DMARC all **pass** — the attacker owns that lookalike domain and set up authentication properly, so passing authentication only proves who sent it, not that they are trustworthy. Real IT teams never ask you to “confirm” your current password.',
  },
  {
    id: 'payslip', from: { name: 'Northwind HR', addr: 'hr@northwind.example' }, replyTo: null, returnPath: 'hr@northwind.example',
    subject: 'Your November payslip is available', date: 'Mon 30 Nov 2026 08:03',
    received: ['from mail-out1.northwind.example (198.51.100.10) by mx.northwind.example'], auth: auth('pass', 'pass', 'pass', 'northwind.example'),
    body: ['Hi Jordan,', 'Your November payslip is now available in the [[0]]. No action is needed if your details are correct.', 'Questions? Contact HR on extension 4410.', 'Northwind People Team'],
    links: [{ text: 'employee portal', href: 'https://portal.northwind.example/payslips' }], attachments: [],
    verdict: 'legit', flags: [], optional: [], good: ['proceed'],
    explain: 'Legitimate. It comes from our own domain with passing authentication, the link goes exactly where it says (our real portal), it asks for nothing, creates no urgency and gives an internal contact. Reporting real mail is not dangerous, but over-reporting wastes the security team’s time — this is what normal looks like.',
  },
  {
    id: 'bec', from: { name: 'Dana Whitfield (CEO)', addr: 'dana.whitfield.ceo@freemail.example' }, replyTo: 'dana.w.office@freemail.example', returnPath: 'dana.whitfield.ceo@freemail.example',
    subject: 'Quick favour — are you at your desk?', date: 'Mon 30 Nov 2026 09:41',
    received: ['from smtp.freemail.example (192.0.2.77) by mx.northwind.example'], auth: auth('pass', 'pass', 'pass', 'freemail.example'),
    body: ['Hi,', 'I need you to purchase **10 × $200 gift cards** for a client appreciation event this afternoon. I’m in back-to-back meetings and can’t take calls.', 'Please keep this between us until it’s announced — I’ll make sure you’re reimbursed today.', 'Scratch off the codes and reply with photos as soon as you can.', 'Dana', 'Sent from my phone'],
    links: [], attachments: [],
    verdict: 'phish', flags: ['freemail', 'replyTo', 'urgency', 'secrecy', 'payment'], optional: [], good: ['report', 'verify'],
    explain: 'Business email compromise (BEC) using CEO impersonation. There is no link or malware to scan — the attack is pure social engineering: a free-mail account wearing an executive’s name, a different Reply-To, urgency, secrecy, “can’t take calls” and a gift-card request. Authentication passes because a real free-mail provider sent it. Verify through a known channel (the CEO’s office number from the directory, not anything in the email) and report it.',
  },
  {
    id: 'invoice', from: { name: 'Harborline Supplies — Accounts', addr: 'accounts@harborline-supplies.example' }, replyTo: null, returnPath: 'bulk@srv-04.mailrelay.example',
    subject: 'OVERDUE invoice 88412 — service suspension in 24h', date: 'Mon 30 Nov 2026 10:15',
    received: ['from srv-04.mailrelay.example (203.0.113.199) by mx.northwind.example'], auth: auth('softfail', 'none', 'fail', 'harborline-supplies.example'),
    body: ['Hello,', 'Our records show invoice **88412** is now **45 days overdue**. Unless payment is received within 24 hours your account will be suspended and passed to collections.', 'The invoice is attached. Open it to review the amount and remittance details.', 'Accounts Receivable'],
    links: [], attachments: [{ name: 'Invoice_88412.pdf.exe', size: '412 KB' }],
    verdict: 'phish', flags: ['authFail', 'attachment', 'urgency'], optional: ['replyTo'], good: ['report'],
    explain: 'Malware delivery. The attachment’s real extension is **.exe** — “.pdf” is just part of the name (Windows hides known extensions by default, so many users see “Invoice_88412.pdf”). The message claims to be from a supplier but **DMARC fails**: it was sent from an unrelated relay that the supplier’s domain does not authorise. Add threats of suspension and you have three strong indicators. Report it; never open it.',
  },
  {
    id: 'parcel', from: { name: 'Parcelly', addr: 'notify@parcelly.example' }, replyTo: 'support@parcelly.example', returnPath: 'bounces@parcelly.example',
    subject: 'Your order from Northwind Office Supplies has shipped', date: 'Mon 30 Nov 2026 11:02',
    received: ['from out-7.parcelly.example (198.51.100.88) by mx.northwind.example'], auth: auth('pass', 'pass', 'pass', 'parcelly.example'),
    body: ['Good news — your parcel **NW-123456** (2 boxes) has shipped and is expected on **Thursday**.', '[[0]]', 'You don’t need to do anything; we’ll leave it at reception if nobody is available.'],
    links: [{ text: 'Track your parcel', href: 'https://track.parcelly.example/NW-123456' }], attachments: [],
    verdict: 'legit', flags: [], optional: ['replyTo'], good: ['proceed'],
    explain: 'Legitimate. Delivery notices are a favourite phishing theme, so check the details instead of reacting to the theme: authentication passes for the courier’s own domain, the tracking link stays on parcelly.example, it references a real order and asks for nothing — no fee, no login, no urgency. A Reply-To to the same company’s support address is normal for bulk senders.',
  },
  {
    id: 'quish', from: { name: 'Northwind Security', addr: 'security@northwind-mfa.example' }, replyTo: null, returnPath: 'security@northwind-mfa.example',
    subject: 'Multi-factor authentication will be disabled today', date: 'Mon 30 Nov 2026 13:27',
    received: ['from mail.northwind-mfa.example (203.0.113.12) by mx.northwind.example'], auth: auth('pass', 'none', 'none', 'northwind-mfa.example'),
    body: ['Your multi-factor authentication (MFA) enrolment **expires today**. To keep access to company systems, re-enrol now:', '1. Scan the QR code below with your **phone camera**.', '2. Sign in and enter the one-time code from your authenticator app.', '[[qr]]', 'Northwind Security Team'],
    links: [], qr: 'https://northwind-mfa.example/enrol?id=7731', attachments: [],
    verdict: 'phish', flags: ['lookalike', 'qr', 'credentials', 'urgency'], optional: ['authFail'], good: ['report'],
    explain: 'QR-code phishing (“quishing”). The domain **northwind-mfa.example** is not ours — attackers register plausible variations. A QR code hides the destination from email link-scanners and moves you to a phone, which is usually outside corporate web filtering, where the fake page captures your password and live MFA code (an adversary-in-the-middle attack). DKIM and DMARC are missing (“none”), which is weak evidence on its own.',
  },
];

export function gradeEmail(e, ans) {
  const sel = new Set(ans.flags || []);
  const truth = new Set(e.flags), opt = new Set(e.optional || []);
  const found = e.flags.filter((f) => sel.has(f));
  const missed = e.flags.filter((f) => !sel.has(f));
  const falseFlags = [...sel].filter((f) => !truth.has(f) && !opt.has(f));
  const unsafe = e.verdict === 'phish' && (ans.action === 'click' || ans.action === 'reply');
  return {
    verdictOk: ans.verdict === e.verdict,
    actionOk: e.good.includes(ans.action),
    unsafe,
    found, missed, falseFlags,
  };
}

export function summary(answers) {
  const graded = EMAILS.filter((e) => answers[e.id]).map((e) => ({ e, g: gradeEmail(e, answers[e.id]) }));
  const totalFlags = graded.reduce((n, { e }) => n + e.flags.length, 0);
  const found = graded.reduce((n, { g }) => n + g.found.length, 0);
  return {
    done: graded.length, total: EMAILS.length,
    verdicts: graded.filter(({ g }) => g.verdictOk).length,
    recall: totalFlags ? found / totalFlags : 0,
    falseFlags: graded.reduce((n, { g }) => n + g.falseFlags.length, 0),
    unsafe: graded.filter(({ g }) => g.unsafe).length,
    actions: graded.filter(({ g }) => g.actionOk).length,
  };
}

/** Challenge flags, only meaningful once all emails are analysed. */
export function challengeFlags(answers) {
  const s = summary(answers);
  const all = s.done === s.total;
  return { verdicts: all && s.verdicts === s.total, flags: all && s.recall >= 0.8 && s.falseFlags <= 2, safe: all && s.unsafe === 0 && s.actions === s.total };
}
