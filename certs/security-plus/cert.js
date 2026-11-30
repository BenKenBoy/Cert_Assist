// CompTIA Security+ V8 (SY0-801)
// Domains, weights and exam facts from CompTIA's official V8 page and exam objectives:
// https://www.comptia.org/en-us/certifications/security/v8/
// Launch: November 17, 2026. SY0-701 (English) retires June 11, 2027.

import generalConcepts from './sections/01-general-concepts.js';
import threats from './sections/02-threats.js';
import architecture from './sections/03-architecture.js';
import operationsProtect from './sections/04-operations-protect.js';
import operationsRespond from './sections/05-operations-respond.js';
import programManagement from './sections/06-program-management.js';
import examBank from './exam-bank.js';
import diagrams from './diagrams.js';

export default {
  id: 'security-plus-sy0-801',
  code: 'SY0-801',
  vendor: 'CompTIA',
  title: 'CompTIA Security+ (V8)',
  status: 'active',
  description: 'Foundational cybersecurity for security administrators: controls and cryptography, threats (including AI risks), architecture, security operations, and program oversight.',
  exam: {
    questions: 90,
    questionsNote: 'Maximum of 90 (multiple-choice and performance-based)',
    minutes: 90,
    passingScore: 750,
    scale: [100, 900],
    passPercent: 81, // 750 on a linear 100–900 mapping ≈ 81% (CompTIA scaling is not linear — estimate only)
    format: 'Multiple-choice and **performance-based** questions (simulations such as configuring firewall rules). The labs in this course practise that style.',
    guideUrl: 'https://www.comptia.org/en-us/certifications/security/v8/',
    pbqFirst: true, // CompTIA exams open with their performance-based questions
  },
  domains: [
    { id: 'concepts', name: '1.0 General Security Concepts', weight: 16 },
    { id: 'threats', name: '2.0 Threats, Vulnerabilities, and Attacks', weight: 24 },
    { id: 'architecture', name: '3.0 Security Architecture', weight: 19 },
    { id: 'operations', name: '4.0 Security Operations', weight: 27 },
    { id: 'program', name: '5.0 Security Program Management and Oversight', weight: 14 },
  ],
  sections: [generalConcepts, threats, architecture, operationsProtect, operationsRespond, programManagement],
  examBank,
  diagrams,
};
