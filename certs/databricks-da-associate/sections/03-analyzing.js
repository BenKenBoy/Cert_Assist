export default {
  id: 'da-analyzing',
  title: 'Analyzing Queries',
  summary: 'Making queries fast and correct: Photon, query history and profiles, caching, Delta history for validation, predictive optimization and automatic liquid clustering, and fixing queries that return the wrong answer.',
  objectives: [
    'Explain Photon’s benefits and the workloads it accelerates.',
    'Find slow queries with query history, query insights and the query profile.',
    'Use caching and query history to cut latency and development time.',
    'Validate results and trends with Delta history and time travel.',
    'Decide when predictive optimization and automatic liquid clustering help.',
    'Fix a query so it returns the intended results.',
  ],
  chapters: [
    {
      id: 'da-performance',
      title: 'Photon, Query History, Profiles and Caching',
      minutes: 14,
      domains: ['analyzing'],
      summary: 'Where to look when a query is slow, and what makes repeated queries fast.',
      blocks: [
        { type: 'h', text: 'Photon' },
        { type: 'list', items: [
          '**Photon** is Databricks’ vectorised query engine, written in C++. It speeds up SQL and DataFrame workloads — especially large **scans, joins, aggregations** and writes on Delta/Parquet — and lowers cost per query.',
          'It is on by default in SQL warehouses and needs no code changes.',
          'It helps least with very short queries and with code that can’t be vectorised, such as many Python UDFs.',
        ] },
        { type: 'h', text: 'Finding slow queries' },
        { type: 'table', head: ['Tool', 'What it shows'], rows: [
          ['**Query history**', 'Every query run on SQL warehouses and serverless compute — filter by **user, date range, compute and status**; see duration, rows, bytes read and the query text.'],
          ['**Query profile**', 'The execution plan as a graph of operators with time, rows and memory per step — spot the expensive scan, join or exchange (shuffle), spilling and poor file pruning.'],
          ['**Query insights**', 'Warnings and recommendations surfaced for a query (e.g. full table scans, skew, missing filters), plus history available in system tables for trend analysis.'],
          ['**Warehouse monitoring and logs**', 'Running vs queued queries, scaling events and errors for a SQL warehouse.'],
        ] },
        { type: 'h', text: 'Caching' },
        { type: 'list', items: [
          'The **query result cache** returns stored results when an identical query runs again on unchanged data — no recomputation.',
          'The **disk cache** keeps copies of remote data files on warehouse nodes, so later queries read them faster.',
          'Use **query history** to reopen, compare and rerun earlier queries instead of rewriting them.',
        ] },
        { type: 'callout', variant: 'exam', text: 'Find out which user ran the slowest queries yesterday on a specific warehouse → **query history** (filter by user, date, compute, status). See *why* one query is slow → **query profile**.' },
      ],
    },
    {
      id: 'da-delta-history',
      title: 'Delta History, Validation and Table Optimization',
      minutes: 12,
      domains: ['analyzing'],
      summary: 'Using table history to audit and compare results, and when predictive optimization and automatic liquid clustering pay off.',
      blocks: [
        { type: 'code', lang: 'sql', text: `DESCRIBE HISTORY prod.sales.orders;          -- version, timestamp, user, operation (WRITE, MERGE, DELETE…), metrics

-- Did last night's load change yesterday's revenue?
SELECT (SELECT sum(amount) FROM prod.sales.orders) -
       (SELECT sum(amount) FROM prod.sales.orders TIMESTAMP AS OF '2026-11-29') AS revenue_change;` },
        { type: 'list', items: [
          '`DESCRIBE HISTORY` is an audit trail of every change to a table: who, when, which operation and how many rows were affected.',
          'Compare current results with a past version to validate a fix, explain a dashboard change or chart a trend.',
          '`RESTORE TABLE … TO VERSION AS OF n` rolls back a bad change, while the old files still exist.',
        ] },
        { type: 'h', text: 'Predictive optimization and automatic liquid clustering' },
        { type: 'list', items: [
          '**Predictive optimization** automatically runs maintenance (compaction, statistics, cleanup with `VACUUM`) on Unity Catalog **managed** tables when it will help — no schedules to manage.',
          '**Liquid clustering** co-locates data by clustering keys so queries that filter on those columns skip most files. **Automatic liquid clustering** (`CLUSTER BY AUTO`) lets Databricks choose and adjust the keys from observed query patterns.',
          'They help most for large, frequently queried tables with selective filters (e.g. by date or customer) and changing access patterns. Small tables or full-table scans gain little.',
        ] },
        { type: 'code', lang: 'sql', text: 'ALTER TABLE prod.sales.orders CLUSTER BY AUTO;' },
        { type: 'callout', variant: 'exam', text: 'A large managed table is queried by different filters over time and nobody wants to tune it → **automatic liquid clustering** with **predictive optimization**.' },
      ],
    },
    {
      id: 'da-fix-queries',
      title: 'Fixing Queries That Return the Wrong Answer',
      minutes: 12,
      domains: ['analyzing', 'queries'],
      summary: 'The classic SQL mistakes behind wrong numbers, and how to correct them.',
      blocks: [
        { type: 'table', head: ['Symptom', 'Cause', 'Fix'], rows: [
          ['Error: column not in GROUP BY', 'Non-aggregated column selected', 'Add it to `GROUP BY` (or use `GROUP BY ALL`)'],
          ['Rows with NULLs silently disappear', '`WHERE col = NULL` or `col <> \'x\'` excludes NULLs', 'Use `IS NULL` / `IS NOT NULL`, or `COALESCE` in the comparison'],
          ['Totals inflated after a join', 'One-to-many join duplicates the left rows (fan-out)', 'Aggregate before joining, or join on the full key'],
          ['Orders missing after a join', '`INNER JOIN` drops rows without a match', 'Use `LEFT JOIN`'],
          ['Filter on aggregate fails', '`WHERE sum(x) > …`', 'Move it to `HAVING`'],
          ['Average looks wrong', '`avg(col)` ignores NULLs; `count(col)` too', 'Decide whether NULL means 0 and `COALESCE` it'],
          ['Duplicates in a combined list', '`UNION ALL` keeps duplicates', 'Use `UNION` or `DISTINCT`'],
          ['Date filter misses the last day', '`ts <= \'2026-11-30\'` stops at midnight', 'Use `ts < \'2026-12-01\'` or compare `to_date(ts)`'],
        ] },
        { type: 'code', lang: 'sql', text: `-- Wrong: revenue doubles because each order has several shipments
SELECT o.region, sum(o.amount) FROM orders o JOIN shipments s ON o.order_id = s.order_id GROUP BY o.region;

-- Right: aggregate the many side first (or don't join it at all)
SELECT o.region, sum(o.amount)
FROM orders o
WHERE EXISTS (SELECT 1 FROM shipments s WHERE s.order_id = o.order_id)
GROUP BY o.region;` },
        { type: 'callout', variant: 'tip', text: 'Validate a fix by comparing it with a known total, a past table version, or a simpler query over the same data — and ask Genie Code to `/explain` the query.' },
      ],
    },
  ],
  quiz: [
    { id: 'da3-q1', domain: 'analyzing', stem: 'Which workloads benefit MOST from Photon?',
      choices: ['Large scans, joins and aggregations in SQL and DataFrames', 'Row-by-row Python UDFs', 'Notebook markdown rendering', 'Uploading files through the UI'], answer: [0],
      explanation: 'Photon is a vectorised engine for SQL and DataFrame operations; non-vectorisable Python UDFs benefit little.', refs: ['da-performance'] },
    { id: 'da3-q2', domain: 'analyzing', stem: 'Which TWO statements about query history are TRUE? (Choose TWO.)',
      choices: ['It can be filtered by user, date range, compute and status', 'It shows metrics such as duration and bytes read', 'It only shows queries run from notebooks', 'Entries are deleted after 24 hours', 'It requires an enterprise licence'], answer: [0, 1],
      explanation: 'Query history covers SQL warehouses and serverless compute, with filters and execution metrics.', refs: ['da-performance'] },
    { id: 'da3-q3', domain: 'analyzing', stem: 'A query is slow and you need to see which operator — scan, join or shuffle — takes the most time. Where should you look?',
      choices: ['The query profile', 'Catalog Explorer lineage', 'The dashboard schedule', 'DESCRIBE HISTORY'], answer: [0],
      explanation: 'The **query profile** breaks execution into operators with time, rows and memory.', refs: ['da-performance'] },
    { id: 'da3-q4', domain: 'analyzing', stem: 'An identical dashboard query runs every minute on data that changes hourly. What makes most of those runs nearly instant?',
      choices: ['The query result cache', 'Running VACUUM before each query', 'Disabling Photon', 'A dynamic view'], answer: [0],
      explanation: 'The **result cache** returns stored results when the same query runs on unchanged data.', refs: ['da-performance'] },
    { id: 'da3-q5', domain: 'analyzing', stem: 'Revenue for last month changed overnight. How can an analyst see what changed the table and when?',
      choices: ['DESCRIBE HISTORY on the table, then compare with TIMESTAMP AS OF', 'Clear the result cache', 'Check the warehouse size', 'Look at the dashboard theme'], answer: [0],
      explanation: '**Table history** lists operations, users and times; time travel lets you compare results before and after.', refs: ['da-delta-history'] },
    { id: 'da3-q6', domain: 'analyzing', stem: 'When does automatic liquid clustering help MOST?',
      choices: ['Large tables queried with selective filters whose patterns change over time', 'Tiny lookup tables', 'Tables only ever read in full', 'External CSV files that are never queried'], answer: [0],
      explanation: 'Clustering lets selective queries skip files; automatic mode adapts keys as patterns change.', refs: ['da-delta-history'] },
    { id: 'da3-q7', domain: 'analyzing', stem: 'After joining orders to shipments, total revenue is higher than finance reports. What is the MOST likely cause?',
      choices: ['A one-to-many join duplicated order rows', 'Photon rounding errors', 'The result cache is stale', 'UNION was used instead of UNION ALL'], answer: [0],
      explanation: 'Each order with several shipments appears several times, inflating `sum(amount)` — aggregate before joining.', refs: ['da-fix-queries'] },
    { id: 'da3-q8', domain: 'queries', stem: 'A query uses WHERE status <> \'cancelled\' and returns fewer rows than expected. Some rows have a NULL status. Why?',
      choices: ['Comparisons with NULL are not true, so NULL-status rows are excluded', 'NULL is treated as "cancelled"', 'The query cache hides NULLs', '<> is not valid SQL'], answer: [0],
      explanation: 'NULL compared with anything is unknown, so those rows fail the filter. Add `OR status IS NULL` or use `COALESCE`.', refs: ['da-fix-queries'] },
    { id: 'da3-q9', domain: 'analyzing', stem: 'Which tables does predictive optimization maintain automatically?',
      choices: ['Unity Catalog managed tables', 'External tables only', 'Temporary views', 'Foreign catalogs'], answer: [0],
      explanation: 'Predictive optimization runs on **managed** tables.', refs: ['da-delta-history'] },
  ],
  cheatsheet: [
    { heading: 'Performance', items: ['Photon: vectorised C++ engine; scans/joins/aggregations; default in SQL warehouses; little help for Python UDFs.', 'Query history (filter user/date/compute/status; metrics) → query profile (operators, time, rows, spill) → insights.', 'Result cache (same query, unchanged data) · disk cache (files on nodes).'] },
    { heading: 'Validate & optimise', items: ['DESCRIBE HISTORY = audit trail; compare with VERSION/TIMESTAMP AS OF; RESTORE to roll back.', 'Predictive optimization: automatic maintenance of managed tables. CLUSTER BY AUTO: Databricks picks clustering keys.'] },
    { heading: 'Wrong-answer checklist', table: { head: ['Symptom', 'Fix'], rows: [
      ['GROUP BY error', 'Add column / GROUP BY ALL'], ['NULL rows vanish', 'IS NULL / COALESCE'], ['Inflated totals', 'Aggregate before join'], ['Missing rows', 'LEFT JOIN'], ['Filter on aggregate', 'HAVING'], ['Last day missing', 'ts < next day'],
    ] } },
  ],
  flashcards: [
    { id: 'da3-f1', front: 'What is Photon?', back: 'Databricks’ vectorised C++ query engine that accelerates SQL and DataFrame workloads.' },
    { id: 'da3-f2', front: 'Query history vs query profile?', back: 'History lists queries with filters and metrics; the profile shows one query’s execution plan and where time went.' },
    { id: 'da3-f3', front: 'Query result cache?', back: 'Returns stored results when the same query runs again on unchanged data.' },
    { id: 'da3-f4', front: 'Audit who changed a table and when?', back: 'DESCRIBE HISTORY <table>.' },
    { id: 'da3-f5', front: 'CLUSTER BY AUTO?', back: 'Automatic liquid clustering — Databricks selects and adjusts clustering keys from query patterns.' },
    { id: 'da3-f6', front: 'Why do totals inflate after a join?', back: 'One-to-many fan-out duplicates rows; aggregate the many side first.' },
    { id: 'da3-f7', front: 'col <> \'x\' and NULLs?', back: 'Rows with NULL are excluded — NULL comparisons are never true.' },
  ],
};
