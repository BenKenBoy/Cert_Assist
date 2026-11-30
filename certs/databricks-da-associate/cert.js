// Databricks Certified Data Analyst Associate
// Domains, weights and exam facts from the official exam guide (exam published October 19, 2026;
// guide updated October 8, 2026 — terminology updates):
// https://www.databricks.com/learn/certification/data-analyst-associate
// 2026 names: Genie Code (formerly Databricks Assistant, renamed March 2026), Genie Agents (formerly
// Genie spaces), Lakeflow Spark Declarative Pipelines (formerly Delta Live Tables).

import platform from './sections/01-platform-catalog.js';
import querying from './sections/02-importing-querying.js';
import analyzing from './sections/03-analyzing.js';
import dashboards from './sections/04-dashboards.js';
import genie from './sections/05-genie.js';
import modelingSecurity from './sections/06-modeling-security.js';
import examBank from './exam-bank.js';
import diagrams from './diagrams.js';

export default {
  id: 'databricks-da-associate',
  code: 'DA Associate',
  vendor: 'Databricks',
  title: 'Databricks Certified Data Analyst Associate',
  status: 'active',
  description: 'Data analysis on the Databricks Data Intelligence Platform: Unity Catalog data management, Databricks SQL and SQL warehouses, query performance, AI/BI dashboards and alerts, Genie Agents, data modeling and securing data.',
  exam: {
    questions: 45,
    questionsNote: '45 scored multiple-choice (plus up to 10 unscored)',
    minutes: 90,
    passPercent: 70,
    passingNote: 'Not published by Databricks — this course treats 70% as a pass.',
    format: 'Multiple choice, mostly **SQL**-based. English only. Online proctored or test centre, no test aids. USD 200 plus tax. Valid for 2 years (recertify by passing the current exam).',
    guideUrl: 'https://www.databricks.com/learn/certification/data-analyst-associate',
  },
  domains: [
    { id: 'platform', name: 'Understanding of the Databricks Data Intelligence Platform', weight: 11 },
    { id: 'managing', name: 'Managing Data', weight: 8 },
    { id: 'importing', name: 'Importing Data', weight: 5 },
    { id: 'queries', name: 'Executing Queries Using Databricks SQL and SQL Warehouses', weight: 20 },
    { id: 'analyzing', name: 'Analyzing Queries', weight: 15 },
    { id: 'dashboards', name: 'Working with Dashboards and Visualizations', weight: 16 },
    { id: 'genie', name: 'Developing, Sharing, and Maintaining AI/BI Genie Agents', weight: 12 },
    { id: 'modeling', name: 'Data Modeling with Databricks SQL', weight: 5 },
    { id: 'securing', name: 'Securing Data', weight: 8 },
  ],
  sections: [platform, querying, analyzing, dashboards, genie, modelingSecurity],
  examBank,
  diagrams,
};
