export default {
  id: 'da-platform',
  title: 'The Platform and Managing Data',
  summary: 'The components of the Databricks Data Intelligence Platform, finding and trusting data in Unity Catalog, and cleaning tables with SQL.',
  objectives: [
    'Describe Mosaic AI, Lakeflow, the Data Intelligence Engine, Delta Lake, Lakebase, Unity Catalog, Databricks SQL and Marketplace.',
    'Navigate catalogs, schemas, managed and external tables, views, metric views and certified data in Catalog Explorer.',
    'Apply governed tags and read lineage, including external lineage.',
    'Clean data with SQL: remove invalid records and handle missing values.',
  ],
  chapters: [
    {
      id: 'da-components',
      title: 'Platform Components',
      minutes: 12,
      domains: ['platform'],
      summary: 'What each part of the Data Intelligence Platform does, and where an analyst meets it.',
      blocks: [
        { type: 'p', text: 'The **Databricks Data Intelligence Platform** is a lakehouse: data lives once, in open formats on cloud storage, and every workload — SQL analytics, BI, data engineering and AI — works on it under one governance layer.' },
        { type: 'table', head: ['Component', 'What it is', 'Why an analyst cares'], rows: [
          ['**Delta Lake**', 'Open table format with ACID transactions, history and time travel', 'Reliable tables you can query as of an earlier version'],
          ['**Unity Catalog**', 'Governance for data and AI: three-level namespace, permissions, lineage, tags, auditing', 'Where you find, trust and secure data'],
          ['**Databricks SQL**', 'SQL warehouses, SQL editor, AI/BI dashboards, alerts, query history', 'Your main workspace'],
          ['**Data Intelligence Engine**', 'The AI layer that learns your data’s semantics', 'Powers Genie, Genie Code, AI-generated comments and automatic optimisations'],
          ['**Lakeflow**', 'Ingestion (Connect), declarative pipelines (formerly Delta Live Tables) and orchestration (Jobs)', 'Produces and refreshes the tables you analyse'],
          ['**Mosaic AI**', 'Tools to build, serve and evaluate ML models and AI agents', 'Models and agents built on governed data'],
          ['**Lakebase**', 'A managed, serverless Postgres (operational/OLTP) database integrated with the lakehouse', 'Low-latency transactional data for apps, synced with analytics'],
          ['**Marketplace**', 'Open exchange for data sets, notebooks, models and solutions, delivered with Delta Sharing', 'Get third-party data without building pipelines'],
        ] },
        { type: 'h', text: 'Databricks Marketplace' },
        { type: 'list', items: [
          'Providers publish **listings** (free or paid; public or in **private exchanges** for selected consumers). Consumers get access and the data appears as a read-only catalog — no copying or ETL.',
          'Built on **Delta Sharing**, an open protocol, so data stays live and governed by Unity Catalog permissions.',
          'Listings can include sample notebooks, dashboards, ML models and solution accelerators as well as tables.',
        ] },
        { type: 'callout', variant: 'exam', text: 'Need third-party data (e.g. weather or demographics) quickly with no pipeline to maintain → **Databricks Marketplace**. Need a governed semantic definition of “revenue” everyone reuses → a **metric view**.' },
      ],
    },
    {
      id: 'da-catalog',
      title: 'Unity Catalog and Catalog Explorer',
      minutes: 14,
      domains: ['platform', 'managing'],
      summary: 'The object hierarchy, table and view types, certified data, metric views, governed tags and lineage.',
      blocks: [
        { type: 'diagram', id: 'dbx-uc-hierarchy', caption: 'Unity Catalog hierarchy. Click each level.' },
        { type: 'table', head: ['Object', 'Notes'], rows: [
          ['**Managed table**', 'Unity Catalog manages the files. Dropping it deletes the data. The recommended default.'],
          ['**External table**', 'Data at a path you manage (an external location). Dropping it removes only the metadata — files remain.'],
          ['**View**', 'Saved query; no storage; runs each time it is read.'],
          ['**Dynamic view**', 'A view whose output depends on who queries it (e.g. `is_account_group_member()`), used to filter rows or mask columns.'],
          ['**Materialized view**', 'Precomputed, stored results that refresh — fast for dashboards.'],
          ['**Metric view**', 'Governed business metrics defined once (measures + dimensions, in YAML) and queried consistently from SQL, dashboards, Genie and BI tools.'],
        ] },
        { type: 'h', text: 'Discovering and trusting data' },
        { type: 'list', items: [
          '**Catalog Explorer** (Catalog in the sidebar) browses every catalog, schema and object: columns, comments, sample data, permissions, history, lineage and insights such as frequent users and queries.',
          '**Certified** and **deprecated** flags signal which assets the organisation vouches for and which to avoid. Prefer certified datasets for reporting.',
          '**Tags** categorise objects for search; **governed tags** restrict tag keys to approved values and can drive access policies (e.g. masking columns tagged as PII). Apply them on the asset’s Overview in Catalog Explorer or with `ALTER TABLE … SET TAGS`.',
          '**Lineage** shows upstream sources and downstream tables, notebooks, jobs and dashboards — down to columns. **External lineage** adds systems outside Databricks (e.g. a source database or a BI tool) to the graph.',
          'AI-generated comments can describe tables and columns; good comments help people — and Genie — understand the data.',
        ] },
        { type: 'code', lang: 'sql', text: `SHOW CATALOGS;
SHOW TABLES IN prod.sales;
DESCRIBE TABLE EXTENDED prod.sales.orders;   -- type (MANAGED/EXTERNAL), location, owner, properties
ALTER TABLE prod.sales.orders SET TAGS ('domain' = 'sales');
COMMENT ON TABLE prod.sales.orders IS 'One row per order line, refreshed hourly';` },
        { type: 'callout', variant: 'exam', text: 'A dashboard number changed unexpectedly → open **lineage** in Catalog Explorer to see which upstream table or pipeline feeds it, then check that table’s **history**.' },
      ],
    },
    {
      id: 'da-cleaning',
      title: 'Cleaning Data with SQL',
      minutes: 12,
      domains: ['managing'],
      summary: 'Removing invalid records, handling missing values and standardising data in Unity Catalog tables.',
      blocks: [
        { type: 'code', lang: 'sql', text: `-- Remove invalid records
DELETE FROM prod.sales.orders_clean WHERE order_id IS NULL OR amount < 0;

-- Fill or standardise values
UPDATE prod.sales.orders_clean SET channel = 'unknown' WHERE channel IS NULL;

-- Build a clean table in one statement
CREATE OR REPLACE TABLE prod.sales.orders_clean AS
SELECT DISTINCT
  order_id,
  COALESCE(channel, 'unknown')            AS channel,
  upper(trim(country))                    AS country,
  try_cast(amount AS DECIMAL(10,2))       AS amount,      -- NULL instead of an error for bad values
  to_date(order_ts)                       AS order_date
FROM prod.sales.orders_raw
WHERE order_id IS NOT NULL;` },
        { type: 'table', head: ['Problem', 'SQL tools'], rows: [
          ['Missing values', '`COALESCE`, `IFNULL`/`NVL`, `WHERE col IS NOT NULL`, `count(col)` vs `count(*)` to measure nulls'],
          ['Invalid or out-of-range values', '`WHERE` filters, `DELETE`, `CASE WHEN`, `try_cast`'],
          ['Inconsistent text', '`trim`, `upper`/`lower`, `regexp_replace`'],
          ['Duplicates', '`SELECT DISTINCT`, `QUALIFY ROW_NUMBER() OVER (PARTITION BY key ORDER BY ts DESC) = 1`'],
          ['Wrong types', '`CAST`, `try_cast`, `to_date`, `to_timestamp`'],
        ] },
        { type: 'list', items: [
          '`NULL = NULL` is not true — use `IS NULL` / `IS NOT NULL` (or the null-safe `<=>`).',
          '`CREATE OR REPLACE TABLE` replaces the contents atomically while keeping the table’s history and privileges; `DROP` then `CREATE` loses both.',
          'Delta tables can enforce rules for future writes with `CHECK` constraints and `NOT NULL`.',
        ] },
        { type: 'qa', q: 'How do you find how many rows have a missing email in one query?', a: '`SELECT count(*) - count(email) FROM customers;` — `count(email)` ignores nulls. (Or `count_if(email IS NULL)`.)' },
      ],
    },
  ],
  quiz: [
    { id: 'da1-q1', domain: 'platform', stem: 'Which platform component provides a managed, serverless Postgres database for operational (OLTP) data alongside the lakehouse?',
      choices: ['Lakebase', 'Delta Lake', 'Mosaic AI', 'Databricks Marketplace'], answer: [0],
      explanation: '**Lakebase** is the managed Postgres OLTP database. Delta Lake is the table format, Mosaic AI is for ML/AI, Marketplace is for sharing data products.', refs: ['da-components'] },
    { id: 'da1-q2', domain: 'platform', stem: 'An analyst needs third-party demographic data in Databricks today, without building or maintaining an ingestion pipeline. What should they use?',
      choices: ['Databricks Marketplace', 'Auto Loader', 'A Lakeflow Job', 'A SQL alert'], answer: [0],
      explanation: '**Marketplace** listings are delivered with Delta Sharing as read-only catalogs — no ETL.', refs: ['da-components'] },
    { id: 'da1-q3', domain: 'platform', stem: 'Which object defines business metrics such as revenue and active customers once, so every dashboard, Genie Agent and SQL query computes them consistently?',
      choices: ['A metric view', 'A temporary view', 'An external table', 'A volume'], answer: [0],
      explanation: '**Metric views** are governed Unity Catalog objects that separate measure definitions from dimensions and are reused across tools.', refs: ['da-catalog'] },
    { id: 'da1-q4', domain: 'managing', stem: 'Several tables in Catalog Explorer look similar. How can an analyst tell which one the data team vouches for?',
      choices: ['Look for the certified flag', 'Pick the most recently created table', 'Pick the table with the most columns', 'Check which table is external'], answer: [0],
      explanation: 'Assets can be marked **certified** (or **deprecated**) to signal trust.', refs: ['da-catalog'] },
    { id: 'da1-q5', domain: 'managing', stem: 'Where can an analyst see which upstream tables and pipelines feed a dashboard dataset, including systems outside Databricks?',
      choices: ['Lineage in Catalog Explorer (including external lineage)', 'The SQL warehouse monitoring tab', 'The query profile', 'The Marketplace listing'], answer: [0],
      explanation: '**Lineage** shows upstream and downstream assets; **external lineage** adds systems outside Databricks.', refs: ['da-catalog'] },
    { id: 'da1-q6', domain: 'managing', stem: 'Which query returns the number of rows where email is missing?',
      choices: ['SELECT count(*) - count(email) FROM customers', 'SELECT count(email) FROM customers WHERE email = NULL', 'SELECT count(*) FROM customers WHERE email = \'\'', 'SELECT sum(email) FROM customers'], answer: [0],
      explanation: '`count(email)` skips nulls, so the difference is the null count. `= NULL` is never true.', refs: ['da-cleaning'] },
    { id: 'da1-q7', domain: 'managing', stem: 'Bad source values like "N/A" in an amount column cause CAST to fail. Which function returns NULL for those values instead?',
      choices: ['try_cast', 'coalesce', 'nullif on the whole row', 'regexp_extract'], answer: [0],
      explanation: '`try_cast` returns NULL when the conversion fails instead of raising an error.', refs: ['da-cleaning'] },
    { id: 'da1-q8', domain: 'managing', stem: 'Which TWO are good ways to apply a governed tag such as pii=email to a column? (Choose TWO.)',
      choices: ['In Catalog Explorer on the table’s columns', 'With an ALTER TABLE … ALTER COLUMN … SET TAGS statement', 'By renaming the column with a pii_ prefix', 'In the dashboard’s widget settings', 'In the SQL warehouse configuration'], answer: [0, 1],
      explanation: 'Tags are applied in **Catalog Explorer** or with **SQL** (`SET TAGS`). Naming conventions are not tags.', refs: ['da-catalog'] },
  ],
  cheatsheet: [
    { heading: 'Components', items: ['Delta Lake (ACID, history) · Unity Catalog (governance) · Databricks SQL (warehouses, editor, dashboards, alerts).', 'Data Intelligence Engine (AI semantics → Genie, Genie Code) · Lakeflow (Connect, declarative pipelines, Jobs) · Mosaic AI (ML/agents) · Lakebase (managed Postgres OLTP).', 'Marketplace: data products via Delta Sharing; free/paid; private exchanges.'] },
    { heading: 'Objects', table: { head: ['Object', 'Key fact'], rows: [
      ['Managed table', 'DROP deletes data'], ['External table', 'DROP keeps files'], ['View', 'Computed on read'], ['Dynamic view', 'Output depends on the user'], ['Materialized view', 'Stored, refreshed results'], ['Metric view', 'Governed reusable KPIs'],
    ] } },
    { heading: 'Discover & clean', items: ['Catalog Explorer: details, sample data, permissions, history, lineage (incl. external), tags, certified/deprecated.', 'COALESCE · try_cast · trim/upper · IS NULL (not = NULL) · count(*) − count(col) = nulls · DISTINCT / QUALIFY ROW_NUMBER.', 'CREATE OR REPLACE keeps history and grants; DROP + CREATE loses them.'] },
  ],
  flashcards: [
    { id: 'da1-f1', front: 'What is Lakebase?', back: 'A managed, serverless Postgres (OLTP) database integrated with the Databricks lakehouse.' },
    { id: 'da1-f2', front: 'How is Marketplace data delivered?', back: 'Through Delta Sharing — the data appears as a read-only catalog, live and governed, without copying.' },
    { id: 'da1-f3', front: 'Metric view?', back: 'A Unity Catalog object defining reusable, governed business metrics (measures and dimensions) for SQL, dashboards, Genie and BI tools.' },
    { id: 'da1-f4', front: 'Certified flag?', back: 'Marks a data asset the organisation vouches for (deprecated marks one to avoid).' },
    { id: 'da1-f5', front: 'External lineage?', back: 'Lineage that includes systems outside Databricks, such as source databases or BI tools.' },
    { id: 'da1-f6', front: 'Count nulls in a column?', back: 'count(*) - count(col) or count_if(col IS NULL).' },
    { id: 'da1-f7', front: 'try_cast vs cast?', back: 'try_cast returns NULL for values that can’t convert; cast raises an error.' },
    { id: 'da1-f8', front: 'Dynamic view?', back: 'A view whose results depend on the querying user, e.g. using is_account_group_member() to filter or mask.' },
  ],
};
