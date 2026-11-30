// AWS Certified Solutions Architect – Associate (SAA-C03)
// Domain weights and exam facts from the official exam guide:
// https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html

import foundations from './sections/01-foundations.js';
import security from './sections/02-security.js';
import storage from './sections/03-storage.js';
import computeNetworking from './sections/04-compute-networking.js';
import databases from './sections/05-databases.js';
import resilience from './sections/06-resilience-cost.js';
import examBank from './exam-bank.js';
import diagrams from './diagrams.js';

export default {
  id: 'aws-saa-c03',
  code: 'SAA-C03',
  vendor: 'AWS',
  title: 'AWS Certified Solutions Architect – Associate',
  status: 'active',
  description: 'Design secure, resilient, high-performing and cost-optimized architectures on AWS, aligned to the Well-Architected Framework.',
  exam: {
    questions: 65,
    questionsNote: '65 (50 scored + 15 unscored)',
    minutes: 130,
    passingScore: 720,
    scale: [100, 1000],
    passPercent: 72,
    format: 'Multiple choice (one correct answer) and multiple response (two or more correct answers). Scenario-based.',
    guideUrl: 'https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html',
  },
  domains: [
    { id: 'secure', name: 'Design Secure Architectures', weight: 30 },
    { id: 'resilient', name: 'Design Resilient Architectures', weight: 26 },
    { id: 'performant', name: 'Design High-Performing Architectures', weight: 24 },
    { id: 'cost', name: 'Design Cost-Optimized Architectures', weight: 20 },
  ],
  sections: [foundations, security, storage, computeNetworking, databases, resilience],
  examBank,
  diagrams,
};
