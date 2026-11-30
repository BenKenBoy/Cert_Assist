// Diagram specs for the Databricks Data Analyst Associate package. The medallion and Unity Catalog
// diagrams are shared with the Data Engineer Associate package.

import de from '../databricks-de-associate/diagrams.js';

export default {
  'dbx-medallion': de['dbx-medallion'],
  'dbx-uc-hierarchy': de['dbx-uc-hierarchy'],

  'da-star': {
    size: [720, 300],
    nodes: [
      { id: 'fact', x: 270, y: 120, w: 180, h: 60, label: 'fact_sales', sub: 'one row per order line', cls: 'accent', info: 'A **fact table** holds measurable events (quantity, revenue) plus foreign keys to dimensions. It is long and narrow.' },
      { id: 'date', x: 30, y: 30, w: 160, h: 48, label: 'dim_date', sub: 'day, month, quarter', cls: 'good', info: 'Dimensions describe the *who, what, when, where*. A date dimension makes “by month” or “by fiscal quarter” trivial.' },
      { id: 'cust', x: 30, y: 220, w: 160, h: 48, label: 'dim_customer', sub: 'segment, region', cls: 'good', info: 'In a **star schema** dimensions are denormalised: region and segment live directly on the customer row.' },
      { id: 'prod', x: 530, y: 30, w: 160, h: 48, label: 'dim_product', sub: 'name, category', cls: 'good', info: 'Splitting category into its own table would turn the star into a **snowflake** (normalised dimensions, more joins).' },
      { id: 'store', x: 530, y: 220, w: 160, h: 48, label: 'dim_store', sub: 'city, country', cls: 'good', info: 'Star schemas typically live in the **gold** layer, optimised for BI tools and dashboards.' },
      { id: 'cat', x: 560, y: 120, w: 130, h: 40, label: 'dim_category', sub: 'snowflaked', cls: 'warn', info: 'A normalised sub-dimension: saves duplication, costs an extra join.' },
    ],
    edges: [
      { from: 'fact', to: 'date' }, { from: 'fact', to: 'cust' }, { from: 'fact', to: 'prod' }, { from: 'fact', to: 'store' },
      { from: 'prod', to: 'cat', dashed: true },
    ],
  },

  'da-genie': {
    size: [800, 260],
    nodes: [
      { id: 'user', x: 10, y: 105, w: 130, h: 50, label: 'Business user', sub: 'asks in plain English', info: 'Users ask questions such as “top products by revenue last quarter” and get SQL, a results table and often a chart.' },
      { id: 'agent', x: 200, y: 95, w: 170, h: 70, label: 'Genie Agent', sub: 'formerly Genie space', cls: 'accent', info: 'A domain-specific chat interface over curated Unity Catalog data. Authors configure it; users with access converse with it.' },
      { id: 'data', x: 440, y: 10, w: 180, h: 44, label: 'Curated datasets', sub: 'tables, views, metric views', cls: 'good', info: 'Keep the set focused on one domain, with good table and column comments — Genie relies on Unity Catalog metadata.' },
      { id: 'instr', x: 440, y: 70, w: 180, h: 44, label: 'Instructions', sub: 'business rules, terms', cls: 'good', info: 'Plain-text guidance: how fiscal years work, what “active customer” means, preferred formats.' },
      { id: 'trusted', x: 440, y: 130, w: 180, h: 44, label: 'Trusted assets', sub: 'example SQL, verified queries', cls: 'good', info: '**Trusted assets** are verified, parameterised queries or functions; answers built from them are marked as trusted.' },
      { id: 'wh', x: 440, y: 190, w: 180, h: 44, label: 'SQL warehouse', sub: 'runs generated SQL', cls: 'warn', info: 'Every Genie Agent uses a SQL warehouse to execute the queries it generates.' },
      { id: 'bench', x: 670, y: 95, w: 120, h: 70, label: 'Benchmarks', sub: 'and feedback', cls: 'box', info: '**Benchmarks** are test questions with expected answers used only for evaluation; user feedback and question history show where to improve.' },
    ],
    edges: [
      { from: 'user', to: 'agent' }, { from: 'agent', to: 'data' }, { from: 'agent', to: 'instr' }, { from: 'agent', to: 'trusted' }, { from: 'agent', to: 'wh' },
      { from: 'instr', to: 'bench', dashed: true },
    ],
  },
};
