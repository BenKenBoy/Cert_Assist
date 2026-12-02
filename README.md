# Cert_Assist
Browser Based Professional Certification assist 

[Github Pages Link](https://benkenboy.github.io/Cert_Assist/)

## Description
In order to better prepare for upcoming certifications, I'm creating a browser based study tool for any certifications I study for. Having taken the MCAT and pivoted to Full-Stack Development, I'd like to apply a strict regimented study approach for all future certifications and create a tool to help myself and others.

## Design
Each subject will be broken down into sections, Beginning from Introductory concepts and expanding domain knowledge by segmented introduction of new topics. 

For each section, There will be concise chapters to detail the most relevant topics, with illustrative/interactive diagrams, pages, and Q&As.

When relevant, in-browser recreations of IT environments (e.g. a section on S3 Bucket storage should render a GUI of an S3 bucket) will provide interactive means of learning the environment.

Each section will have end-of-section quizzes, high-level summaries of critical information (cheat-sheets), and a tool with pre-existing flashcards, with the option to make more or rewrite existing flashcards (to aid in memorization).

When all sections are complete a sample exam will be available, with option for timing and breakdowns of why an answer is right with references to the study material.

This repo and site were built from heavy AI development. I will supplement the AI study materials with updates as I take written exams in preparation for my tests and update the training materials as I see fit during my study efforts.

---

## Getting started

Requires only [Node.js](https://nodejs.org) 18+ (no `npm install` — the project has **zero dependencies**).

```bash
npm start            # serve at http://localhost:5173
npm run validate     # check all certification content for errors
npm test             # unit tests (SRS scheduler, exam builder, sims, every sim module loads) + content validation
npm run check        # validate + test — run before every commit
```

The app is fully static, so it can be hosted on GitHub Pages, S3 static hosting or any web server as-is. (ES modules don't load from `file://`, which is why `npm start` runs a tiny local server.)

## Design → implementation status

Each line of the Design section above, and where it lives in the code:

| Design requirement | Status | Implementation |
|---|---|---|
| Subjects broken into sections, introductory → advanced | ✅ | `certs/<id>/sections/*.js`, ordered in `cert.js` |
| Segmented, regimented progression | ✅ | **Strict mode** (default on): a section unlocks only after every chapter is read and the section quiz is passed (pass mark configurable, default 80%). Dashboard shows "Up next". |
| Concise chapters with interactive diagrams, pages, Q&As | ✅ | Content blocks rendered by `js/render/blocks.js`; declarative clickable SVG diagrams in `js/render/diagram.js`; collapsible `qa` self-checks |
| In-browser recreations of IT environments | ✅ | `js/sims/` — AWS: **S3 console** (buckets, naming rules, versioning, delete markers, Block Public Access, lifecycle + time machine), **IAM policy simulator**, **VPC builder** (route tables, IGW, NAT, S3 gateway endpoint, chained security groups, with reachability explanations) **EC2 launch wizard** (three scenarios graded on AMI/architecture, instance family, network, storage, IAM role, IMDSv2, purchasing), **Route 53 routing-policy lab** (weighted, latency, failover and geolocation scenarios; flip endpoint health and see what users in five cities resolve) **IAM cross-account role builder** (write trust, permissions and identity policies; MFA and ExternalId/confused-deputy scenarios), **CloudFront cache-behavior lab** (ordered behaviors, cache keys, TTLs, HTTPS redirect, OAC and invalidations, replayed as a request timeline with hits, misses and stale files) **S3 bucket-policy builder** (enforce HTTPS/SSE-KMS, cross-account prefix sharing, CloudFront OAC with Block Public Access; each decision explained), **Auto Scaling policy simulator** (target tracking, step, scheduled and predictive policies run minute by minute against three traffic patterns, with demand-vs-capacity and fleet-size charts) **KMS key-policy lab** (separation of duties, `kms:ViaService`, cross-account DR access; IAM delegation explained), **DynamoDB capacity & partition-key lab** (RCU/WCU math, per-key partition heat, on-demand vs provisioned vs auto scaling cost, DAX) **SQS/SNS decoupling designer** (choose a topology and queue settings, see it drawn, then replay outages, bursts, poison messages and retries), **Aurora/RDS high-availability lab** (Single-AZ, Multi-AZ instance/cluster, Aurora replicas, Global Database, RDS Proxy, backups; inject instance, AZ and Region failures, an accidental DELETE, read spikes and Lambda connection storms) **Organizations SCP designer** (attach SCPs across an OU tree; Region restrictions with global-service exemptions, security-baseline protection, sandbox allow lists), **Lambda concurrency & throttling lab** (reserved vs provisioned concurrency, SnapStart, SQS maximum concurrency; noisy-neighbour, cold-start and database-protection scenarios), **storage chooser** (filter EBS, instance store, EFS, FSx and S3 by requirements, then match ten workloads), **API Gateway throttling & caching lab** (usage plans per API key, stage throttling and the shared 10,000/s account limit replayed as token buckets second by second; REST API cache keys, TTL, cache size and invalidation authorization), and **AWS Backup plan designer** (rules with continuous backup, retention, cold storage and cross-Region/cross-account copies, tag-based assignment and Vault Lock modes, checked against RPO, retention, isolation and an illustrative budget). Cloud Practitioner: **shared-responsibility sorter** (assign tasks to AWS, customer or shared for EC2, RDS and serverless), the Auto Scaling simulator for elasticity and the storage chooser. Security+: **firewall ACL lab** (performance-based-question style scenarios), **hashing lab** (avalanche effect, salting), **risk calculator** (SLE/ALE, control cost-benefit), **log-analysis lab** (flag indicators in Windows, web and DNS logs, then answer analyst questions) **certificate-chain builder** (validate like a browser, diagnose expired, mismatched, revoked and untrusted chains) **incident-response tabletop** (ransomware and business-email-compromise exercises scored by IR phase) **network-segmentation lab** (turn a flat network into zones with least-privilege inter-zone rules; 18 required/forbidden flows) **phishing-email analysis lab** (a mock inbox with headers, SPF/DKIM/DMARC results, link inspection, attachments and a QR-code lure; graded on verdict, red flags and response) **vulnerability-scan triage lab** (turn a CVSS-sorted scan report into risk-based priorities: false positives, compensating controls, exceptions) **access-control lab** (RBAC matrix with least privilege and separation of duties, ABAC rules on department/shift/device, and identifying DAC/MAC/RBAC/rule-based/ABAC scenarios) **wireless configurator** (set up corporate, guest and legacy-IoT SSIDs — WPA3-Enterprise/EAP-TLS, Enhanced Open, PMF, VLANs — then replay evil-twin, deauth, WPS, dictionary and lateral-movement attacks) and **digital-forensics lab** (first response to a live ransomware host, order of volatility per RFC 3227, and auditing a chain-of-custody log for broken custody, unsecured storage, altered originals, missing write blockers and hash mismatches). Databricks (Data Engineer and Data Analyst): **Unity Catalog permissions lab** (build GRANTs with inheritance and path privileges for analysts, engineers and a job’s service principal; pick the row filter and column mask that give each user exactly the right rows and values). Every sim has a challenge checklist that saves your progress. |
| End-of-section quizzes | ✅ | `js/views/quiz.js` — shuffled questions and choices, single/multi-select, explanations + links back to chapters |
| Performance-based questions | ✅ | `js/views/pbq.js` — CompTIA-style **ordering**, **drag-and-drop**, **fill-in-the-configuration** (firewall rule tables, config files, DNS records — dropdowns or typed values) and **hotspot / click-on-the-diagram** questions with partial credit, in quizzes and the sample exam (Security+ opens the exam with them). Works with mouse, touch and keyboard. Security+ has 15. |
| Cheat sheets | ✅ | Per section or all-in-one, print / save-as-PDF friendly |
| Flashcards with add / rewrite | ✅ | Spaced repetition (SM-2 style), cram mode, add your own cards, edit built-in cards (saved as overrides, resettable), hide cards |
| Sample exam when all sections complete | ✅ | Unlocks when every section is complete (early-unlock toggle in Settings). Weighted by official domain %, optional timer at real-exam pace, flag & navigate, auto-submit on timeout |
| Answer breakdowns with references | ✅ | Per-question explanations, per-domain scores, approximate scaled score, "review these chapters" list built from missed questions, attempt history |
| Report an issue | ✅ | `js/core/report.js` — every question (after it's answered), chapter, flashcard and course dashboard has a **⚑ Report an issue** link that opens GitHub's new-issue page in a new tab, pre-filled with the item id, its text, the learner's answer (for questions), the content version and the page. Nothing is sent by the app: the learner reviews and submits the issue on GitHub themselves, so the site stays fully static. Set `ISSUES_URL` to `null` to hide the links (e.g. in a fork). |
| Progress survives content edits | ✅ | `js/core/content.js` — each chapter, question and flashcard has an automatic fingerprint; a course's **content version** is a fingerprint of all of them (shown on the dashboard). On load, saved progress is reconciled with the installed content: ids listed in `cert.renamed` carry completions, quiz scores, flashcard schedules and edits to their new ids; progress for removed items is archived (and restored if they return); completed sections stay complete when chapters are added, so later sections never re-lock; completed chapters that changed are marked **Updated**; personal flashcard edits whose original changed are marked **Original updated**; a one-time dashboard notice summarises what changed. |
| Study streaks & daily goals | ✅ | `js/core/activity.js` — chapters (10 points), quiz and exam questions (1), flashcard reviews (1) and lab challenges (5) earn study points. A card on the home page and each course dashboard shows today's progress toward the daily goal (10/20/40/60 points, set in Settings or on the card), the current and best streak, and a 26-week activity calendar. Today counts until midnight, so an unfinished day never breaks a streak early. Points are kept per device so synced devices add up instead of double-counting. |
| Optional sync | ✅ | `js/core/sync.js` — still no server. **File sync** (Chromium desktop browsers): create a sync file in a folder your cloud drive already syncs (OneDrive, Dropbox, iCloud Drive, Google Drive) and choose the same file on each computer; the app syncs on load, a few seconds after changes and when the tab regains focus. **Merge a backup** works in every browser. Merging keeps earliest completions, best quiz scores, the latest flashcard review, every exam attempt, newest settings and each device's study points; deleted custom flashcards stay deleted. For a self-hosted backend, set `SYNC_ENDPOINT` to a URL that answers GET/PUT with the backup JSON (cookie-authenticated by your server; the app never handles passwords or tokens). |

## Certifications

| Certification | Status | Content |
|---|---|---|
| AWS Certified Cloud Practitioner (CLF-C02) | **Active** | 6 sections · 18 chapters · 7 sims (shared-responsibility sorter, plus IAM, S3, EC2, Auto Scaling, storage and Route 53 labs) · 6 diagrams · 68 exam-pool questions · 60 flashcards. Billing content covers both the current (post-2025) Free Tier and Support plans and the legacy terms the exam was written with. |
| AWS Certified Solutions Architect – Associate (SAA-C03) | **Active** | 6 sections · 17 chapters · 18 sims · 6 diagrams · 84 exam-pool questions · 78 flashcards |
| CompTIA Security+ V8 (SY0-801) | **Active** | 6 sections · 23 chapters (all 27 official objectives, including the new AI-risk objective) · 12 labs · 5 diagrams · 101 exam-pool questions (15 performance-based) · 75 flashcards |
| Databricks Certified Data Engineer Associate | **Active** | 6 sections · 18 chapters · 1 lab (Unity Catalog grants, row filters and column masks) · 4 diagrams · 82 exam-pool questions · 58 flashcards. Uses the 2026 product names (Lakeflow Connect, Lakeflow Spark Declarative Pipelines, Lakeflow Jobs, Declarative Automation Bundles). |
| Databricks Certified Data Analyst Associate | **Active** | 6 sections · 15 chapters · 1 lab (Unity Catalog grants) · 4 diagrams · 83 exam-pool questions · 42 flashcards. Covers Databricks SQL, AI/BI dashboards and alerts, and Genie Agents, using the 2026 names (Genie Code, formerly Databricks Assistant; Genie Agents, formerly Genie spaces). |

Cloud Practitioner domains (Cloud Concepts 24% · Security and Compliance 30% · Cloud Technology and Services 34% · Billing, Pricing, and Support 12%) and exam facts (65 questions, 90 minutes, 700 on a 100–1,000 scale) come from the [official CLF-C02 exam guide](https://docs.aws.amazon.com/aws-certification/latest/examguides/cloud-practitioner-02.html).

Solutions Architect domain weights (Secure 30% · Resilient 26% · High-Performing 24% · Cost-Optimized 20%) and exam facts come from the [official SAA-C03 exam guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html).

Security+ V8 domains (General Security Concepts 16% · Threats, Vulnerabilities, and Attacks 24% · Security Architecture 19% · Security Operations 27% · Security Program Management and Oversight 14%) and exam facts (max 90 questions, 90 minutes, 750 on a 100–900 scale, launched November 17, 2026) come from [CompTIA's Security+ V8 page](https://www.comptia.org/en-us/certifications/security/v8/). SY0-701 remains bookable in English until June 11, 2027.

Databricks Data Engineer Associate domains (Databricks Intelligence Platform 6% · Data Ingestion and Loading 21% · Data Transformation and Modeling 22% · Working with Lakeflow Jobs 16% · Implementing CI/CD 10% · Troubleshooting, Monitoring, and Optimization 10% · Governance and Security 15%) and exam facts (45 scored questions plus up to 10 unscored, 90 minutes, USD 200, valid 2 years; exam version published May 4, 2026) come from the [official exam guide](https://www.databricks.com/learn/certification/data-engineer-associate) (updated August 6, 2026). Databricks doesn’t publish a passing score; the sample exam treats 70% as a pass.

Databricks Data Analyst Associate domains (Databricks Data Intelligence Platform 11% · Managing Data 8% · Importing Data 5% · Executing Queries Using Databricks SQL and SQL Warehouses 20% · Analyzing Queries 15% · Working with Dashboards and Visualizations 16% · Developing, Sharing, and Maintaining AI/BI Genie Agents 12% · Data Modeling with Databricks SQL 5% · Securing Data 8%) and exam facts (45 scored multiple-choice questions plus up to 10 unscored, 90 minutes, USD 200, valid 2 years; exam version published October 19, 2026) come from the [official exam guide](https://www.databricks.com/learn/certification/data-analyst-associate) (updated October 8, 2026). No passing score is published; the sample exam treats 70% as a pass.

All content is original study material, not exam dumps. Sample-exam "scaled scores" are linear estimates; vendors don't publish their scaling.

## Architecture

```
index.html              app shell
css/app.css             theme tokens (light/dark) + components
js/
  main.js               bootstrap, routes, top nav + sidebar
  core/                 cert-agnostic engine (no DOM in the pure modules → unit-testable)
    registry.js         loads cert packages, builds indexes, progress/gating rules
    store.js            localStorage persistence, namespaced per cert; export/import
    content.js          content fingerprints/versions + reconciling saved progress after edits (pure)
    report.js           pre-filled GitHub "report an issue" links (pure)
    activity.js         study points, streaks and the activity calendar
    sync.js             optional sync: merge (pure), sync-file and self-hosted HTTP adapters
    router.js           hash router + navigation guard
    srs.js              spaced-repetition scheduler (pure)
    quiz-engine.js      grading (incl. PBQ partial credit), shuffling, weighted exam assembly (pure)
    dom.js              tiny h() helper + safe inline markdown
  render/               content block + diagram renderers
  sims/                 reusable environment simulations (pure models + UI)
  views/                one module per screen
certs/
  index.js              list of installed cert packages
  aws-saa-c03/          first cert package (data only)
  security-plus/        CompTIA Security+ SY0-801 package
  _template/            copy this to start a new cert
scripts/                serve.mjs (dev server), validate.mjs (content linter)
tests/                  node:test suites
docs/                   ADDING_A_CERTIFICATION.md
```

**Guiding principles**

1. **The engine never knows which certification it is running.** Everything cert-specific is plain data in `certs/<id>/`. A new certification should need *zero* engine changes.
2. **Content is data, validated.** `npm run validate` catches broken references, bad answer indexes, unknown block types and domain-weight errors before they reach a learner.
3. **Sims are shared.** A simulation is registered once in `js/sims/index.js` and embedded by any cert (`{ type: 'sim', id: 'iam-policy' }`). Keep the behaviour model in a pure module (e.g. `s3-model.js`) so it can be unit-tested.
4. **Zero dependencies, static hosting.** Vanilla ES modules; no build step to rot.
5. **Learner data stays local.** Progress is in the browser's localStorage (`certassist:*` keys); Settings → Sync between devices (a file in your own cloud drive) or Export / Merge a backup moves it between devices. The sync file is the same data as a backup, so keep it in a private folder. Issue reports are written and submitted by the learner on GitHub; the app sends nothing.

## Adding a certification

See **[docs/ADDING_A_CERTIFICATION.md](docs/ADDING_A_CERTIFICATION.md)** for the full schema. In short:

1. `cp -r certs/_template certs/<new-id>` and edit `cert.js` (id, exam facts, domains with weights summing to 100).
2. Write sections in order, from introductory to advanced: chapters (blocks), quiz, cheat sheet, flashcards. Every quiz question needs `refs` to the chapters that teach it.
3. Register it in `certs/index.js`.
4. `npm run check`.

When editing an existing course, renaming or removing ids is safe: add old → new ids to `cert.renamed` (see the docs) and saved progress follows.

## Roadmap

- [x] Security+ SY0-801 content
- [x] VPC builder, EC2 launch wizard, log-analysis lab, certificate-chain builder
- [x] AWS Certified Cloud Practitioner (CLF-C02)
- [x] Route 53 routing-policy lab, IAM cross-account role builder, Security+ incident-response tabletop
- [x] CloudFront cache-behavior lab, S3 bucket-policy builder, Security+ network-segmentation lab
- [x] Auto Scaling policy simulator, KMS key-policy lab, Security+ phishing-email analysis lab
- [x] DynamoDB capacity/partition-key lab, SQS/SNS decoupling designer, Security+ vulnerability-scan triage lab
- [x] Aurora/RDS high-availability failover lab, AWS Organizations SCP designer, Security+ access-control (RBAC/ABAC) policy lab
- [x] Lambda concurrency & throttling lab, EBS/EFS/FSx storage chooser, Security+ wireless security (WPA3/802.1X) configurator
- [x] API Gateway throttling & caching lab, AWS Backup plan designer, Security+ digital forensics chain-of-custody lab
- [x] Performance-based question type (drag-and-drop / ordering) for CompTIA-style exams
- [x] More performance-based formats: fill-in-the-blank config (e.g. firewall rule fields) and hotspot/click-on-diagram
- [x] Per-question "report an issue" + content versioning so saved progress survives content edits
- [x] Optional sync without a server (sync file in your cloud drive, backup merging, pluggable self-hosted endpoint)
- [x] Study streaks / daily goals on the dashboard
