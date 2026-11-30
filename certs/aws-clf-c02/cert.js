// AWS Certified Cloud Practitioner (CLF-C02)
// Domains, weights and exam facts from the official exam guide:
// https://docs.aws.amazon.com/aws-certification/latest/examguides/cloud-practitioner-02.html
// Billing content reflects the July 2025 Free Tier change and the December 2025 Support plan changes,
// alongside the legacy terms the exam was written with.

import concepts from './sections/01-cloud-concepts.js';
import security from './sections/02-security-compliance.js';
import infrastructure from './sections/03-infrastructure-deployment.js';
import core from './sections/04-core-services.js';
import more from './sections/05-ai-analytics-more.js';
import billing from './sections/06-billing-support.js';
import examBank from './exam-bank.js';
import diagrams from './diagrams.js';

export default {
  id: 'aws-clf-c02',
  code: 'CLF-C02',
  vendor: 'AWS',
  title: 'AWS Certified Cloud Practitioner',
  status: 'active',
  description: 'Foundational AWS knowledge for technical and non-technical roles: cloud concepts, security and compliance, core services, and billing, pricing and support.',
  exam: {
    questions: 65,
    questionsNote: '65 (50 scored + 15 unscored)',
    minutes: 90,
    passingScore: 700,
    scale: [100, 1000],
    passPercent: 70,
    format: 'Multiple choice (one correct of four) and multiple response (two or more correct of five or more). No penalty for guessing.',
    guideUrl: 'https://docs.aws.amazon.com/aws-certification/latest/examguides/cloud-practitioner-02.html',
  },
  domains: [
    { id: 'concepts', name: 'Cloud Concepts', weight: 24 },
    { id: 'security', name: 'Security and Compliance', weight: 30 },
    { id: 'technology', name: 'Cloud Technology and Services', weight: 34 },
    { id: 'billing', name: 'Billing, Pricing, and Support', weight: 12 },
  ],
  sections: [concepts, security, infrastructure, core, more, billing],
  examBank,
  diagrams,
};
