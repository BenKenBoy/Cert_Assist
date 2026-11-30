// TEMPLATE — copy this folder to certs/<cert-id>/, rename ids, then register it in certs/index.js.
// Full schema reference: docs/ADDING_A_CERTIFICATION.md

import example from './sections/01-example.js';

export default {
  id: 'my-cert-id',              // unique, URL-safe; also namespaces saved progress
  code: 'EXAM-CODE',             // short code shown in nav (e.g. SAA-C03)
  vendor: 'Vendor',
  title: 'Full Certification Title',
  status: 'active',              // 'active' | 'planned' (planned = shown on roadmap, not clickable)
  description: 'One or two sentences about the certification.',
  exam: {
    questions: 90,               // real exam length (used to pace the timed sample exam)
    minutes: 90,
    passingScore: 750,           // optional: vendor scaled pass mark
    scale: [100, 900],           // optional: vendor scale for the approximate scaled score
    passPercent: 75,             // raw % treated as a pass in the sample exam
    format: 'Multiple choice and performance-based.',
    guideUrl: 'https://example.com/exam-objectives',
  },
  domains: [                     // weights should sum to 100 — used to weight the sample exam
    { id: 'd1', name: 'Domain One', weight: 60 },
    { id: 'd2', name: 'Domain Two', weight: 40 },
  ],
  sections: [example],           // ordered: introductory → advanced
  examBank: [],                  // extra exam-only questions (same shape as quiz questions)
  diagrams: {},                  // id → diagram spec (see js/render/diagram.js)
};
