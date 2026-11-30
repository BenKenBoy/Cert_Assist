// Databricks Certified Data Engineer Associate
// Domains, weights and exam facts from the official exam guide (exam published May 4, 2026; guide
// updated August 6, 2026): https://www.databricks.com/learn/certification/data-engineer-associate
// Product names follow the 2026 naming: Lakeflow Connect, Lakeflow Spark Declarative Pipelines
// (formerly Delta Live Tables), Lakeflow Jobs (formerly Workflows) and Declarative Automation Bundles
// (formerly Databricks Asset Bundles, renamed March 2026).

import platform from './sections/01-platform.js';
import ingestion from './sections/02-ingestion.js';
import transformation from './sections/03-transformation.js';
import jobs from './sections/04-jobs.js';
import cicdOps from './sections/05-cicd-ops.js';
import governance from './sections/06-governance.js';
import examBank from './exam-bank.js';
import diagrams from './diagrams.js';

export default {
  id: 'databricks-de-associate',
  code: 'DE Associate',
  vendor: 'Databricks',
  title: 'Databricks Certified Data Engineer Associate',
  status: 'active',
  description: 'Foundational data engineering on the Databricks Data Intelligence Platform: ingestion with Auto Loader and Lakeflow Connect, PySpark and SQL transformations, Lakeflow Jobs, CI/CD with bundles, troubleshooting, and Unity Catalog governance.',
  exam: {
    questions: 45,
    questionsNote: '45 scored multiple-choice (plus up to 10 unscored)',
    minutes: 90,
    passPercent: 70,
    passingNote: 'Not published by Databricks — this course treats 70% as a pass.',
    format: 'Multiple choice; the objectives cover both **SQL** and **PySpark**. Online proctored or test centre, no test aids. USD 200 plus tax. Valid for 2 years (renewal exam or the current full exam).',
    guideUrl: 'https://www.databricks.com/learn/certification/data-engineer-associate',
  },
  domains: [
    { id: 'platform', name: 'Databricks Intelligence Platform', weight: 6 },
    { id: 'ingestion', name: 'Data Ingestion and Loading', weight: 21 },
    { id: 'transform', name: 'Data Transformation and Modeling', weight: 22 },
    { id: 'jobs', name: 'Working with Lakeflow Jobs', weight: 16 },
    { id: 'cicd', name: 'Implementing CI/CD', weight: 10 },
    { id: 'ops', name: 'Troubleshooting, Monitoring, and Optimization', weight: 10 },
    { id: 'governance', name: 'Governance and Security', weight: 15 },
  ],
  sections: [platform, ingestion, transformation, jobs, cicdOps, governance],
  examBank,
  diagrams,
};
