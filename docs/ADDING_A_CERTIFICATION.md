# Adding a certification

A certification is a **package of plain data** under `certs/<cert-id>/`. The engine renders it; you never need to touch `js/` to add one (only to add a new *kind* of block or simulation).

## 1. Scaffold

```bash
cp -r certs/_template certs/my-new-cert
```

Register it in `certs/index.js`:

```js
export const CERTS = [
  () => import('./aws-saa-c03/cert.js'),
  () => import('./security-plus/cert.js'),
  () => import('./my-new-cert/cert.js'),
];
```

Run `npm run validate` after every editing session.

## 2. `cert.js`

| Field | Required | Notes |
|---|---|---|
| `id` | ✓ | Lowercase/digits/hyphens. Also namespaces saved progress, so **don't rename it** after people start studying. |
| `code`, `vendor`, `title`, `description` | ✓ | Shown on the home page, dashboard and nav. |
| `status` | ✓ | `'active'` or `'planned'` (planned = roadmap card, not clickable). |
| `exam` | | `{ questions, questionsNote?, minutes, passingScore?, scale?: [lo, hi], passingNote?, passPercent, format?, guideUrl?, pbqFirst? }`. Use `passingNote` when the vendor doesn’t publish a passing score. `minutes / questions` sets the timed sample exam's pace; `passPercent` is the raw % treated as a pass. |
| `domains` | ✓ (active) | `[{ id, name, weight }]`, weights summing to **100**. Used to weight the sample exam and break down results. |
| `sections` | ✓ (active) | Ordered array: introductory first. With strict mode, each unlocks after the previous one is complete. |
| `examBank` | | Extra exam-only questions. The exam pool = every section quiz question + `examBank`. |
| `diagrams` | | `{ [id]: diagramSpec }` referenced from chapter blocks. |

## 3. Sections

```js
export default {
  id: 'network-security',          // unique within the cert
  title: 'Network Security',
  summary: 'One sentence.',
  objectives: ['…'],               // shown on the section page
  chapters: [ /* chapter */ ],
  quiz: [ /* question */ ],        // end-of-section quiz (aim for 6–10)
  cheatsheet: [ /* group */ ],
  flashcards: [ /* card */ ],
};
```

### Chapters

```js
{ id: 'firewalls', title: 'Firewalls', minutes: 12, domains: ['d3'], summary: '…', blocks: [ … ] }
```

**Block types** (rendered by `js/render/blocks.js`). Strings support inline markdown: `**bold**`, `*italic*`, `` `code` ``, `[text](https://…)` — HTML is escaped.

| Block | Shape |
|---|---|
| Paragraph | `{ type: 'p', text }` |
| Heading | `{ type: 'h', text, level?: 3 }` (default level 2) |
| List | `{ type: 'list', items: [...], ordered?: true }` |
| Callout | `{ type: 'callout', variant: 'exam' \| 'tip' \| 'warning' \| 'note', title?, text }` |
| Table | `{ type: 'table', head: [...], rows: [[...], ...] }` (every row must match the header length) |
| Code | `{ type: 'code', text }` |
| Diagram | `{ type: 'diagram', id, caption? }` or `{ type: 'diagram', spec: {...}, caption? }` |
| Self-check Q&A | `{ type: 'qa', q, a }` (collapsible) |
| Simulation | `{ type: 'sim', id, props? }` — id must be registered in `js/sims/index.js` |

### Diagram specs

Declarative SVG (see `js/render/diagram.js`). Coordinates are in the `size` viewBox. Nodes with `info` become clickable and show the text below the diagram.

```js
{
  size: [700, 300],
  groups: [{ x, y, w, h, label, cls: 'dash' | 'accent' | 'box' | 'good' }],
  nodes:  [{ id, x, y, w, h, label, sub?, cls?: 'box' | 'accent' | 'good' | 'warn' | 'bad' | 'dash', info? }],
  edges:  [{ from, to, label?, dashed?, both? }],
  texts:  [{ x, y, text, cls?: 'label' | 'title' | 'text', anchor?: 'start' | 'middle' | 'end' }],
}
```

Tip: lay groups out first, then nodes, and check that edges don't cross unrelated boxes.

### Questions (quiz and examBank)

```js
{
  id: 'net-q1',                    // unique within the cert
  domain: 'd3',                    // must be a cert domain id
  stem: 'Scenario… Which TWO…? (Choose TWO.)',
  choices: ['…', '…', '…', '…'],
  answer: [0, 2],                  // indexes into choices; >1 = multi-select
  explanation: 'Why the right answers are right AND why the distractors are wrong.',
  refs: ['firewalls'],             // chapter ids — power "Review:" links and exam study recommendations
  shuffle: false,                  // optional: keep choice order (e.g. "All of the above")
}
```

#### Performance-based questions (CompTIA-style)

Four extra types render as interactive questions in quizzes and the sample exam: ordering, drag-and-drop, fill-in-the-configuration and hotspot. They earn **partial credit** (the exam percentage counts fractions; "fully correct" counts only perfect answers). Drag-and-drop works with a mouse, by tapping an item and then its destination, or with the keyboard (Tab to an item, Enter, then "Place here"); ordering also has ↑ ↓ buttons.

```js
// Ordering — list the items in the CORRECT order; they are shuffled when shown (never starting solved).
// Credit = items in the right position ÷ items.
{ id: 'ir-pbq1', type: 'order', domain: 'operations', stem: 'Put the phases in order.',
  items: ['Preparation', 'Detection', 'Analysis', 'Containment'],
  explanation: '…', refs: ['incident-response'] }

// Drag and drop — each item names its target index; target: null = distractor that should stay in the bank.
// Targets may receive several items. Credit = items placed correctly ÷ items.
{ id: 'ctl-pbq1', type: 'match', domain: 'concepts', stem: 'Drag each control to its category.',
  targets: ['Technical', 'Physical'],
  items: [{ text: 'Firewall ACL', target: 0 }, { text: 'Bollards', target: 1 }, { text: 'Coffee machine', target: null }],
  explanation: '…', refs: ['security-controls'] }
// Fill in the configuration — a table (cells may be { blank: n }) or a template (lines with {{n}}).
// A blank with `options` renders a dropdown; without, a text box (answers are trimmed, lower-cased and
// whitespace-collapsed before comparing with `accept`). Credit = correct blanks ÷ blanks.
{ id: 'fw-pbq1', type: 'fill', domain: 'architecture', stem: 'Complete the rule…',
  table: { head: ['Source', 'Port', 'Action'], rows: [['Any', { blank: 0 }, { blank: 1 }]] },
  blanks: [{ label: 'Port', options: ['22', '443'], accept: ['443'] }, { label: 'Action', options: ['Allow', 'Deny'], accept: ['Allow'] }],
  explanation: '…', refs: ['enterprise-infrastructure'] }
{ id: 'spf-pbq1', type: 'fill', domain: 'operations', stem: '…',
  template: ['example.com TXT "v=spf1 ip4:203.0.113.0/24 {{0}}"'],
  blanks: [{ label: 'SPF qualifier', accept: ['-all'], width: 5 }], explanation: '…', refs: ['secure-computing'] }

// Hotspot — click on a diagram. Nodes are the clickable parts (groups, edges and texts are decoration,
// in the same layout format as diagrams; `align: 'left'` left-aligns a node's text). One answer = single
// select; several = multi-select where each wrong pick cancels a right one. Credit = net hits ÷ answers.
{ id: 'spof-pbq1', type: 'hotspot', domain: 'architecture', stem: 'Click the single point of failure.',
  diagram: { size: [640, 200], nodes: [{ id: 'fw', x: 260, y: 80, w: 110, h: 44, label: 'Firewall' }, …], edges: [{ from: 'r1', to: 'fw' }] },
  answer: ['fw'], explanation: '…', refs: ['resilience-recovery'] }
```

Keep ordering questions to 3–8 items, drag-and-drop to about 4–10 items, and hotspot diagrams around 640–800 px wide so they fit on a phone. Give every fill-in blank a `label` — it’s what screen readers announce. Set `exam.pbqFirst: true` in `cert.js` to open the sample exam with its performance-based questions, as CompTIA does. The validator checks types, target indexes, duplicate items, targets that receive nothing, blanks referenced exactly once (with accepted answers among their options) and hotspot answers/edges that point at real nodes.

Writing guidance (the regimen depends on question quality):
- Use realistic scenarios with a qualifier ("MOST cost-effective", "LEAST operational overhead").
- Distractors should be plausible — real services/terms that are wrong *for this scenario*.
- Multi-select stems must say "(Choose TWO.)" etc.
- Always include `refs`.

### Cheat sheets

```js
cheatsheet: [
  { heading: 'Key facts', items: ['…', '…'] },
  { heading: 'Comparison', table: { head: ['A', 'B'], rows: [['…', '…']] } },
]
```

### Flashcards

```js
flashcards: [{ id: 'net-f1', front: 'Question', back: 'Answer' }]
```

Learners can edit these in the app; edits are stored as overrides keyed by `id`, so **keep ids stable**. Changing an id orphans the learner's edits and review history for that card.

### Sharing content between packages

Packages are plain ES modules, so related certifications can share data. For example, `certs/aws-clf-c02/diagrams.js` imports diagram specs from `certs/aws-saa-c03/diagrams.js`. Keep ids unique within each package.

## 4. Simulations

Reuse existing sims where they fit (`s3-console`, `iam-policy`, `vpc-builder`, `ec2-launch`, `firewall-acl`, `hash-lab`, `risk-calculator`, `log-analysis`, `pki-chain`, `responsibility-sorter`, `route53-lab`, `xacct-role`, `ir-tabletop`, `cloudfront-lab`, `s3-policy`, `segmentation-lab`, `asg-sim`, `kms-policy`, `phishing-lab`, `ddb-lab`, `decouple-lab`, `vulnscan-lab`, `rds-lab`, `scp-lab`, `access-lab`, `lambda-lab`, `storage-lab`, `wifi-lab`, `uc-grants`). Pass `theme: 'generic'` to `simFrame` for non-AWS styling. To add one:

1. Put the behaviour in a pure module (`js/sims/<name>-model.js`), with no DOM, and unit-test it in `tests/`.
2. Build the UI module exporting `mount(host, props, ctx)`. Keep buttons out of any area that re-renders when a text or number field changes — a field's change event fires on blur, and rebuilding the DOM then would swallow the click that caused the blur. Use `simFrame`, `simLog` and `challenges` from `js/sims/index.js` for consistent chrome, an event log and a persisted challenge checklist.
3. Register it in `SIMS` in `js/sims/index.js`. `tests/sims-load.test.mjs` imports every registered sim, so a syntax error or missing `mount` export fails `npm test`.
4. Embed with `{ type: 'sim', id: '<name>', props: {...} }`.

`ctx` provides `cert`, `getSimState(key)` and `setSimState(key, value)` for persistence.

## 5. Editing content without breaking learners' progress

Progress is stored in each learner's browser, keyed by ids, so ids are the contract:

- **Change text freely.** Each chapter, question and flashcard has an automatic fingerprint, and the course's content version (shown on its dashboard) changes with them — there is nothing to bump by hand. Learners who completed a chapter you changed see it marked **Updated**; flashcards they had edited are marked **Original updated** so they can reset to your fix.
- **Add chapters, questions and cards freely.** Sections a learner already completed stay complete (and later sections stay unlocked); new chapters in them are marked **New**.
- **Renaming an id?** Add it to `cert.renamed` so completions, quiz scores, flashcard schedules, edits and exam-history domain scores move with it:

```js
renamed: {
  chapters: { 'old-chapter-id': 'new-chapter-id' },
  sections: { 'old-section-id': 'new-section-id' },
  cards: { 'old-card-id': 'new-card-id' },
  domains: { 'old-domain-id': 'new-domain-id' },
},
```

  Keep entries indefinitely (they're cheap) and point old ids straight at the newest id; `npm run validate` rejects mappings whose target doesn't exist, whose source still exists, or that chain. Question ids need no mapping — no progress is stored per question.
- **Removing something?** The learner's progress for it is archived, not deleted, and comes back if the id (or a `renamed` mapping to it) reappears. Custom flashcards in a removed section move to the first section.
- Before publishing, tell learners what changed in the commit message or release notes; the app shows a one-time summary ("2 chapters revised, 5 questions added…").

## 6. Checklist before committing

- [ ] `npm run check` passes (0 errors; read the warnings)
- [ ] Domain weights sum to 100 and match the official exam objectives
- [ ] Every chapter is reachable, every question has `refs`
- [ ] Facts checked against the vendor's current documentation (cite the exam guide URL in `cert.js`)
- [ ] Walked through it in the browser with strict mode on
