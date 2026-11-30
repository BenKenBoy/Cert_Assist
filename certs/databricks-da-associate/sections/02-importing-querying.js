export default {
  id: 'da-querying',
  title: 'Importing Data and Querying with Databricks SQL',
  summary: 'Ways data reaches the lakehouse, SQL warehouses and Genie Code, and the SQL you will write daily: filtering, aggregating, joining, set operations, tables, materialized views, federation and time travel.',
  objectives: [
    'Explain ingestion approaches and upload a file through the workspace UI.',
    'Explain the role of a SQL warehouse and use Genie Code to write and debug queries.',
    'Aggregate, sort, filter, join and combine tables with UNION / UNION ALL.',
    'Create managed and external tables, materialized views and streaming tables; tell dynamic and materialized views apart.',
    'Join a Delta table with a federated source and query old table versions with time travel.',
  ],
  chapters: [
    {
      id: 'da-import',
      title: 'Bringing Data In',
      minutes: 10,
      domains: ['importing'],
      summary: 'Uploading files, cloud storage, Auto Loader, Lakeflow Connect, APIs, Delta Sharing and Marketplace — and which to pick.',
      blocks: [
        { type: 'table', head: ['Approach', 'Use when'], rows: [
          ['**Upload a file** (Add data / Create or modify table)', 'A CSV, JSON, Parquet or Excel-style file on your computer should become a table quickly'],
          ['**Cloud storage (e.g. S3)**', 'Files already land in a bucket; read them with `read_files`, COPY INTO or create tables over an external location'],
          ['**Auto Loader**', 'Files keep arriving and must be loaded incrementally (set up by data engineers)'],
          ['**Lakeflow Connect managed connectors**', 'SaaS apps and databases such as Salesforce or SQL Server, with incremental updates and little maintenance'],
          ['**API-driven intake**', 'A system only exposes a REST API — a scheduled notebook calls it and writes a table'],
          ['**Delta Sharing**', 'Receive live data from another organisation or platform without copying'],
          ['**Marketplace**', 'Third-party data products, delivered through Delta Sharing'],
        ] },
        { type: 'h', text: 'Uploading a file' },
        { type: 'list', ordered: true, items: [
          'Click **New → Add or upload data** (or *Create or modify table*).',
          'Drop the file; review the inferred column names and types and adjust them.',
          'Choose the target **catalog and schema** and a table name; create the managed Delta table.',
          'Alternatively upload to a **volume** to keep the raw file and query it with `read_files`.',
        ] },
        { type: 'code', lang: 'sql', text: `SELECT * FROM read_files('/Volumes/prod/landing/uploads/targets.csv', format => 'csv', header => true);` },
        { type: 'callout', variant: 'exam', text: 'One-off small file from your laptop → **upload UI**. Continuous files in S3 → **Auto Loader**. A partner organisation shares live tables → **Delta Sharing**.' },
      ],
    },
    {
      id: 'da-sql',
      title: 'SQL Warehouses, Genie Code and Core SQL',
      minutes: 16,
      domains: ['queries'],
      summary: 'What a SQL warehouse does, getting help from Genie Code, and filtering, sorting, aggregating, joining and set operations.',
      blocks: [
        { type: 'p', text: 'A **SQL warehouse** is the compute that runs your SQL from the SQL editor, dashboards, alerts, Genie Agents and BI tools. **Serverless** warehouses start in seconds and autoscale; pro and classic run in your cloud account. Warehouses use **Photon** and cache results to speed up repeated queries.' },
        { type: 'h', text: 'Genie Code' },
        { type: 'p', text: '**Genie Code** (the renamed Databricks Assistant) is the AI assistant in the SQL editor and notebooks. Describe what you want in English, or use slash commands: `/explain` (explain a query step by step), `/fix` (propose a fix for an error), `/optimize` (suggest performance improvements), `/doc` (add comments) and `/findTables` (search Unity Catalog). Review generated SQL before running it.' },
        { type: 'h', text: 'Everyday SQL' },
        { type: 'code', lang: 'sql', text: `SELECT region,
       count(*)                          AS orders,
       count(DISTINCT customer_id)       AS customers,
       approx_count_distinct(session_id) AS sessions_approx,
       avg(amount)                       AS avg_amount
FROM prod.sales.orders
WHERE order_date >= '2026-01-01'
GROUP BY region
HAVING count(*) > 100
ORDER BY orders DESC
LIMIT 10;` },
        { type: 'list', items: [
          'Every non-aggregated column in `SELECT` must be in `GROUP BY`. `WHERE` filters rows before grouping; `HAVING` filters groups after.',
          '`approx_count_distinct` is far cheaper than `count(DISTINCT …)` on huge data, with a small error.',
          'Summary statistics: `min`, `max`, `avg`/`mean`, `stddev`, `percentile_approx`; in notebooks the results table’s **data profile** shows statistics and histograms per column.',
        ] },
        { type: 'table', head: ['Join', 'Returns'], rows: [
          ['`INNER JOIN`', 'Only matching rows from both tables'],
          ['`LEFT JOIN`', 'All rows from the left table, matched right rows or NULLs'],
          ['`RIGHT JOIN`', 'All rows from the right table, matched left rows or NULLs'],
          ['`FULL OUTER JOIN`', 'All rows from both, NULLs where no match'],
          ['`LEFT SEMI` / `LEFT ANTI`', 'Left rows that do / don’t have a match'],
          ['`CROSS JOIN`', 'Every combination'],
        ] },
        { type: 'code', lang: 'sql', text: `SELECT o.order_id, c.segment
FROM prod.sales.orders o
LEFT JOIN prod.crm.customers c
  ON o.customer_id = c.customer_id AND o.region = c.region;   -- multi-key join

SELECT customer_id FROM prod.sales.web_orders
UNION            -- removes duplicates
SELECT customer_id FROM prod.sales.store_orders;
-- UNION ALL keeps every row (faster, no de-duplication)` },
        { type: 'callout', variant: 'exam', text: 'Selecting `region, count(*)` without `GROUP BY region` is an error. A query “losing” orders without customers is using **INNER** instead of **LEFT** join.' },
      ],
    },
    {
      id: 'da-sql-objects',
      title: 'Tables, Views, Federation and Time Travel',
      minutes: 14,
      domains: ['queries'],
      summary: 'Creating managed and external tables from mixed sources, materialized views vs streaming tables vs dynamic views, querying federated sources and older versions.',
      blocks: [
        { type: 'code', lang: 'sql', text: `-- Managed table unifying CSV, Parquet and Delta sources
CREATE OR REPLACE TABLE prod.sales.orders_unified AS
SELECT order_id, amount, 'web'   AS source FROM read_files('/Volumes/prod/landing/web/', format => 'csv', header => true)
UNION ALL
SELECT order_id, amount, 'store' AS source FROM parquet.\`/Volumes/prod/landing/store/\`
UNION ALL
SELECT order_id, amount, 'app'   AS source FROM prod.sales.app_orders;

-- External table over files you manage (needs an external location)
CREATE TABLE prod.sales.legacy_orders LOCATION 's3://acme-legacy/orders/';

-- Materialized view for a dashboard
CREATE OR REPLACE MATERIALIZED VIEW prod.gold.daily_revenue
  SCHEDULE EVERY 1 HOUR AS
SELECT order_date, region, sum(amount) AS revenue FROM prod.sales.orders GROUP BY ALL;` },
        { type: 'table', head: ['', 'Streaming table', 'Materialized view', 'Dynamic view'], rows: [
          ['Stores data?', 'Yes', 'Yes (precomputed)', 'No — computed per query'],
          ['Best for', 'Continuously arriving, append-only data (events, sensor feeds)', 'Complex, frequent queries over relatively static data (BI dashboards)', 'Showing different rows/values to different users'],
          ['Refresh', 'Processes only new data', 'Refreshed on schedule or on change (incrementally when possible)', 'Always current'],
        ] },
        { type: 'h', text: 'Federated queries' },
        { type: 'code', lang: 'sql', text: `-- pg_erp is a foreign catalog created with Lakehouse Federation (a connection to PostgreSQL)
SELECT o.order_id, o.amount, i.status
FROM prod.sales.orders o
JOIN pg_erp.public.invoices i ON o.order_id = i.order_id;` },
        { type: 'p', text: '**Lakehouse Federation** registers an external database (PostgreSQL, MySQL, SQL Server, Snowflake…) as a **foreign catalog**, so you can join it with Delta tables without copying the data — governed by Unity Catalog.' },
        { type: 'h', text: 'Time travel' },
        { type: 'code', lang: 'sql', text: `DESCRIBE HISTORY prod.sales.orders;
SELECT count(*) FROM prod.sales.orders VERSION AS OF 41;
SELECT count(*) FROM prod.sales.orders TIMESTAMP AS OF '2026-11-29T08:00:00';` },
        { type: 'callout', variant: 'exam', text: 'Time travel fails for an old version when **VACUUM** has removed the files that version needed. It is not caused by schema changes, renames or permissions.' },
      ],
    },
  ],
  quiz: [
    { id: 'da2-q1', domain: 'queries', stem: 'Which query correctly returns the number of customers in each region?',
      choices: ['SELECT region, count(*) FROM customers GROUP BY region', 'SELECT region, count(*) FROM customers', 'SELECT region, count(*) FROM customers HAVING region', 'SELECT count(*) FROM customers ORDER BY region'], answer: [0],
      explanation: 'Selecting `region` with an aggregate requires `GROUP BY region`.', refs: ['da-sql'] },
    { id: 'da2-q2', domain: 'queries', stem: 'An analyst wants every order, with customer details where available. Which join?',
      choices: ['orders LEFT JOIN customers', 'orders INNER JOIN customers', 'orders LEFT ANTI JOIN customers', 'orders CROSS JOIN customers'], answer: [0],
      explanation: 'A **LEFT JOIN** keeps all orders and fills customer columns with NULL when there is no match.', refs: ['da-sql'] },
    { id: 'da2-q3', domain: 'queries', stem: 'What is the difference between UNION and UNION ALL?',
      choices: ['UNION removes duplicate rows; UNION ALL keeps them', 'UNION ALL removes duplicates; UNION keeps them', 'UNION joins on keys; UNION ALL does not', 'There is no difference in Databricks SQL'], answer: [0],
      explanation: '`UNION` de-duplicates (more work); `UNION ALL` returns every row.', refs: ['da-sql'] },
    { id: 'da2-q4', domain: 'queries', stem: 'Sensor readings arrive continuously and must be appended to a table with each reading processed once. Which object fits BEST?',
      choices: ['Streaming table', 'Materialized view', 'Dynamic view', 'Temporary view'], answer: [0],
      explanation: '**Streaming tables** process new, continuously arriving data incrementally. Materialized views suit complex queries over relatively static data.', refs: ['da-sql-objects'] },
    { id: 'da2-q5', domain: 'queries', stem: 'A query using VERSION AS OF 12 fails, although DESCRIBE HISTORY lists version 12. What is the MOST likely reason?',
      choices: ['VACUUM removed files required by that version', 'The table was renamed', 'A column was added', 'The analyst lacks MODIFY'], answer: [0],
      explanation: 'VACUUM deletes unreferenced files older than the retention period, breaking time travel to versions that need them.', refs: ['da-sql-objects'] },
    { id: 'da2-q6', domain: 'queries', stem: 'An analyst must join a Delta table with live data in the company’s PostgreSQL database without copying it. What enables this?',
      choices: ['Lakehouse Federation (a foreign catalog)', 'Marketplace', 'An external volume', 'A materialized view'], answer: [0],
      explanation: '**Lakehouse Federation** exposes the database as a foreign catalog you can join directly.', refs: ['da-sql-objects'] },
    { id: 'da2-q7', domain: 'queries', stem: 'Which Genie Code command gives a step-by-step explanation of a query and flags potential issues?',
      choices: ['/explain', '/doc', '/prettify', '/findTables'], answer: [0],
      explanation: '`/explain` explains code; `/fix` proposes fixes, `/optimize` suggests performance improvements, `/doc` adds comments.', refs: ['da-sql'] },
    { id: 'da2-q8', domain: 'importing', stem: 'A manager emails an analyst a 2 MB CSV of sales targets to join with production data this afternoon. What is the quickest way to make it a governed table?',
      choices: ['Upload it with the Add data / Create table UI into a Unity Catalog schema', 'Ask engineering to build an Auto Loader pipeline', 'Request a Lakeflow Connect managed connector', 'Publish it on Marketplace'], answer: [0],
      explanation: 'The **upload UI** creates a managed table from a local file in minutes.', refs: ['da-import'] },
    { id: 'da2-q9', domain: 'queries', stem: 'What does a SQL warehouse do?',
      choices: ['Provides the compute that executes SQL from the editor, dashboards, alerts, Genie and BI tools', 'Stores Delta table files', 'Manages Unity Catalog permissions', 'Schedules notebooks'], answer: [0],
      explanation: 'A **SQL warehouse** is compute for SQL workloads. Storage is in cloud object storage; permissions are Unity Catalog’s job.', refs: ['da-sql'] },
  ],
  cheatsheet: [
    { heading: 'Importing', items: ['Upload UI (local file → table) · S3/cloud files (read_files, COPY INTO) · Auto Loader (continuous files) · Lakeflow Connect managed connectors (SaaS/DB) · API via scheduled notebook · Delta Sharing (live, cross-org) · Marketplace.'] },
    { heading: 'SQL', items: ['WHERE before grouping, HAVING after. Non-aggregated SELECT columns must be in GROUP BY (or GROUP BY ALL).', 'count(*) · count(col) · count(DISTINCT) · approx_count_distinct · avg · percentile_approx.', 'INNER · LEFT · RIGHT · FULL OUTER · SEMI/ANTI · CROSS. UNION de-dups; UNION ALL keeps all.'] },
    { heading: 'Objects', table: { head: ['Need', 'Use'], rows: [
      ['Continuous appends', 'Streaming table'], ['Fast dashboard aggregate', 'Materialized view'], ['Per-user rows/values', 'Dynamic view'], ['Join external DB live', 'Lakehouse Federation'], ['Old version', 'VERSION / TIMESTAMP AS OF'],
    ] } },
    { heading: 'Genie Code', items: ['/explain · /fix · /optimize · /doc · /findTables · @ to reference tables. Always review generated SQL.'] },
  ],
  flashcards: [
    { id: 'da2-f1', front: 'WHERE vs HAVING?', back: 'WHERE filters rows before aggregation; HAVING filters groups after aggregation.' },
    { id: 'da2-f2', front: 'UNION vs UNION ALL?', back: 'UNION removes duplicates; UNION ALL keeps every row.' },
    { id: 'da2-f3', front: 'Streaming table vs materialized view?', back: 'Streaming table: continuously arriving data processed incrementally. Materialized view: precomputed results of complex queries for BI.' },
    { id: 'da2-f4', front: 'Dynamic view vs materialized view?', back: 'Dynamic view stores nothing and returns user-dependent results; materialized view stores precomputed results.' },
    { id: 'da2-f5', front: 'What is a foreign catalog?', back: 'A Lakehouse Federation catalog that mirrors an external database so you can query it in place.' },
    { id: 'da2-f6', front: 'Genie Code was formerly…?', back: 'Databricks Assistant (renamed March 2026).' },
    { id: 'da2-f7', front: 'Why might time travel to an old version fail?', back: 'VACUUM removed data files that version needed.' },
    { id: 'da2-f8', front: 'LEFT ANTI JOIN returns…?', back: 'Rows from the left table that have no match in the right table.' },
  ],
};
