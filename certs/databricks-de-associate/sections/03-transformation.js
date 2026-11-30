export default {
  id: 'dbx-transformation',
  title: 'Data Transformation and Modeling',
  summary: 'Turning bronze into silver and gold with PySpark and SQL: cleaning, reshaping, deduplicating, joining and aggregating, basic tuning, and declarative pipelines with data-quality expectations.',
  objectives: [
    'Clean bronze data with PySpark or SQL and write silver tables.',
    'Join, union, reshape, deduplicate and aggregate DataFrames.',
    'Explain basic tuning parameters and re-measure after changing them.',
    'Build gold objects: materialized views, views, streaming tables and tables.',
    'Apply data-quality checks with expectations and constraints.',
  ],
  chapters: [
    {
      id: 'dbx-cleaning',
      title: 'Cleaning and Reshaping Data',
      minutes: 16,
      domains: ['transform'],
      summary: 'Nulls, types, column and row operations, exploding arrays, deduplication and aggregations — in PySpark and SQL.',
      blocks: [
        { type: 'p', text: 'Silver tables are where raw data becomes trustworthy: consistent types, sensible handling of nulls, one row per business key and only valid records. Expect exam questions to show short PySpark or SQL snippets.' },
        { type: 'code', lang: 'python', text: `from pyspark.sql import functions as F

bronze = spark.read.table("prod.sales.orders_bronze")
silver = (bronze
    .filter(F.col("order_id").isNotNull())                       # drop rows without a key
    .withColumn("amount", F.col("amount").cast("decimal(10,2)"))  # standardise types
    .withColumn("order_date", F.to_date("order_ts"))
    .withColumn("country", F.upper(F.trim("country")))
    .fillna({"channel": "unknown"})                               # default for nulls
    .withColumn("tags", F.split("tag_list", ","))                 # string -> array
    .withColumnRenamed("cust", "customer_id")
    .drop("tag_list", "_rescued_data")
    .dropDuplicates(["order_id"]))                                # one row per order
silver.write.mode("overwrite").saveAsTable("prod.sales.orders_silver")` },
        { type: 'table', head: ['Task', 'PySpark', 'SQL'], rows: [
          ['Filter rows', '`filter()` / `where()`', '`WHERE`'],
          ['Add / replace a column', '`withColumn()`', 'expression `AS name`'],
          ['Rename / drop', '`withColumnRenamed()`, `drop()`', '`AS`, select fewer columns'],
          ['Handle nulls', '`fillna()`, `na.drop()`, `F.coalesce()`', '`COALESCE`, `IFNULL`, `WHERE col IS NOT NULL`'],
          ['Split / explode', '`F.split()`, `F.explode()`', '`split()`, `explode()` / `LATERAL VIEW explode`'],
          ['Exact duplicates', '`distinct()`', '`SELECT DISTINCT`'],
          ['Duplicates by key', '`dropDuplicates(["key"])`', '`QUALIFY ROW_NUMBER() OVER (…) = 1`'],
        ] },
        { type: 'h', text: 'Keeping the latest record per key' },
        { type: 'code', lang: 'sql', text: `SELECT *
FROM prod.crm.customers_bronze
QUALIFY ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY updated_at DESC) = 1;` },
        { type: 'p', text: '`dropDuplicates` keeps an arbitrary row per key; when you need the *latest* version, use a window function ordered by a timestamp (or `MERGE` into the silver table).' },
        { type: 'h', text: 'Aggregations' },
        { type: 'code', lang: 'python', text: `(silver.groupBy("country")
    .agg(F.count("*").alias("orders"),
         F.approx_count_distinct("customer_id").alias("customers_approx"),
         F.avg("amount").alias("avg_amount")))

silver.select("amount").summary().show()   # count, mean, stddev, min, quartiles, max` },
        { type: 'list', items: [
          '`count("*")` counts rows; `count(col)` ignores nulls; `countDistinct` is exact but expensive.',
          '`approx_count_distinct` (HyperLogLog) is much cheaper on large data, with a small configurable error.',
          '`describe()` and `summary()` give quick statistics for profiling a column.',
        ] },
        { type: 'callout', variant: 'exam', text: '“Count unique users across billions of rows quickly, small error acceptable” → **approx_count_distinct**. “Keep only the most recent row per customer” → window **ROW_NUMBER … ORDER BY updated_at DESC** (QUALIFY), not `dropDuplicates`.' },
      ],
    },
    {
      id: 'dbx-joins-tuning',
      title: 'Joins, Unions and Basic Tuning',
      minutes: 14,
      domains: ['transform', 'ops'],
      summary: 'Join types and broadcast joins, unions, and the handful of Spark settings the exam expects you to recognise.',
      blocks: [
        { type: 'code', lang: 'python', text: `orders.join(customers, on="customer_id", how="inner")
orders.join(customers, on=["customer_id", "region"], how="left")      # multi-key
orders.join(F.broadcast(countries), "country_code")                   # small dimension table
sizes.crossJoin(colors)                                              # every combination

bronze_eu.union(bronze_us)          # by POSITION, keeps duplicates (like UNION ALL)
bronze_eu.unionByName(bronze_us)    # by column NAME` },
        { type: 'table', head: ['Join', 'Returns'], rows: [
          ['**Inner**', 'Only rows with a match on both sides'],
          ['**Left (outer)**', 'All left rows; right columns null where no match'],
          ['**Left semi / anti**', 'Left rows that do / don’t have a match (no right columns)'],
          ['**Cross**', 'Every combination (Cartesian product) — use deliberately'],
          ['**Broadcast**', 'Sends a small table to every executor, avoiding a shuffle of the large table'],
        ] },
        { type: 'p', text: 'In SQL, `UNION` removes duplicates and `UNION ALL` keeps them. In PySpark, `union()` behaves like **UNION ALL** — add `.distinct()` if you need de-duplication.' },
        { type: 'h', text: 'Tuning parameters to recognise' },
        { type: 'table', head: ['Setting', 'What it controls'], rows: [
          ['`spark.sql.shuffle.partitions`', 'Number of partitions after a shuffle (joins, aggregations). Default 200; adaptive query execution (AQE) coalesces small partitions automatically.'],
          ['`spark.default.parallelism`', 'Default partition count for RDD operations (usually total cores).'],
          ['`spark.sql.autoBroadcastJoinThreshold`', 'Largest table size broadcast automatically (default 10 MB; -1 disables).'],
          ['`spark.executor.memory` / `spark.driver.memory`', 'Memory per executor / for the driver, set on classic compute. Driver memory matters for `collect()` and large broadcasts.'],
        ] },
        { type: 'code', lang: 'python', text: `spark.conf.set("spark.sql.shuffle.partitions", "64")   # small data: fewer, larger partitions
spark.conf.set("spark.sql.autoBroadcastJoinThreshold", str(50 * 1024 * 1024))` },
        { type: 'list', items: [
          'Change **one setting at a time**, rerun, and **re-measure** (run duration, Spark UI stage metrics) against the baseline before keeping it.',
          'Serverless compute manages most of these settings for you — tuning is mainly a classic-compute concern.',
          'Too many shuffle partitions → many tiny tasks with scheduling overhead. Too few → huge partitions that spill to disk.',
        ] },
        { type: 'callout', variant: 'exam', text: 'Joining a large fact table to a small lookup table is slow because of a shuffle → **broadcast** the small table (`F.broadcast()` or raise `autoBroadcastJoinThreshold`).' },
      ],
    },
    {
      id: 'dbx-declarative',
      title: 'Declarative Pipelines, Gold Objects and Data Quality',
      minutes: 16,
      domains: ['transform'],
      summary: 'Lakeflow Spark Declarative Pipelines: streaming tables, materialized views and views; expectations and constraints for reliable silver and gold.',
      blocks: [
        { type: 'p', text: '**Lakeflow Spark Declarative Pipelines** (formerly Delta Live Tables) let you declare *what* each dataset should contain; the pipeline works out dependencies, incremental processing, retries and infrastructure. You write SQL or Python; the pipeline builds a dependency graph from your queries.' },
        { type: 'code', lang: 'sql', text: `-- Bronze: incremental file ingestion
CREATE OR REFRESH STREAMING TABLE orders_bronze AS
SELECT * FROM STREAM read_files('/Volumes/prod/landing/orders/', format => 'json');

-- Silver: cleaned, with data-quality expectations
CREATE OR REFRESH STREAMING TABLE orders_silver (
  CONSTRAINT valid_id     EXPECT (order_id IS NOT NULL) ON VIOLATION DROP ROW,
  CONSTRAINT valid_amount EXPECT (amount >= 0)          ON VIOLATION FAIL UPDATE,
  CONSTRAINT has_country  EXPECT (country IS NOT NULL)            -- warn: keep row, record metric
) AS
SELECT order_id, CAST(amount AS DECIMAL(10,2)) AS amount, upper(country) AS country, order_date
FROM STREAM(orders_bronze);

-- Gold: business aggregate for BI
CREATE OR REFRESH MATERIALIZED VIEW daily_sales AS
SELECT order_date, country, SUM(amount) AS revenue, COUNT(*) AS orders
FROM orders_silver GROUP BY order_date, country;` },
        { type: 'table', head: ['Object', 'Use for'], rows: [
          ['**Streaming table**', 'Append-style, incremental processing of new data exactly once (ingestion, bronze/silver).'],
          ['**Materialized view**', 'Precomputed query results refreshed as sources change (incrementally where possible) — gold aggregates for dashboards.'],
          ['**View**', 'Saved query, computed when read; no storage. Good for light reshaping or security.'],
          ['**Table**', 'A regular Delta table you write explicitly (CTAS, INSERT, MERGE).'],
        ] },
        { type: 'h', text: 'Expectations' },
        { type: 'table', head: ['Clause', 'Invalid rows', 'Pipeline'], rows: [
          ['`EXPECT (…)` (no action)', 'Kept and written', 'Continues; violations recorded in metrics'],
          ['`ON VIOLATION DROP ROW`', 'Dropped', 'Continues; drop counts recorded'],
          ['`ON VIOLATION FAIL UPDATE`', '—', 'The update fails; fix the data or rule'],
        ] },
        { type: 'p', text: 'In Python the same rules are decorators: `@dp.expect`, `@dp.expect_or_drop` and `@dp.expect_or_fail` (`from pyspark import pipelines as dp`; older code uses `import dlt`). Expectation results appear in the pipeline UI and event log.' },
        { type: 'list', items: [
          'Outside pipelines, enforce rules on Delta tables with **constraints**: `ALTER TABLE t ADD CONSTRAINT positive CHECK (amount > 0)` and `NOT NULL` — violating writes fail.',
          'Change data capture into silver with **AUTO CDC** (formerly `APPLY CHANGES INTO`) handles ordering and SCD type 1 or 2 history.',
          'Materialized views and streaming tables can also be created in Databricks SQL with a refresh schedule, without a separate pipeline.',
        ] },
        { type: 'callout', variant: 'exam', text: 'Match the requirement to the action: “quarantine/skip bad rows but keep the pipeline running” → **DROP ROW**; “stop immediately if any invalid data arrives” → **FAIL UPDATE**; “just monitor quality” → plain **EXPECT**.' },
        { type: 'qa', q: 'A dashboard query over billions of silver rows is slow and runs hundreds of times a day. Which gold object helps most?', a: 'A **materialized view** that precomputes the aggregate and refreshes as data changes, instead of a plain view that recomputes on every read.' },
      ],
    },
  ],
  quiz: [
    { id: 'dbx3-q1', domain: 'transform', stem: 'A silver table must keep only the most recent record for each customer_id based on updated_at. Which approach is correct?',
      choices: ['Use ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY updated_at DESC) and keep row 1', 'Use dropDuplicates(["customer_id"])', 'Use SELECT DISTINCT *', 'Use UNION instead of UNION ALL'], answer: [0],
      explanation: 'A window ordered by `updated_at DESC` guarantees the latest row per key. `dropDuplicates` keeps an arbitrary row; DISTINCT removes only identical rows.', refs: ['dbx-cleaning'] },
    { id: 'dbx3-q2', domain: 'transform', stem: 'Which PySpark call turns a column of comma-separated tags into one row per tag?',
      choices: ['F.explode(F.split("tags", ","))', 'F.concat_ws(",", "tags")', 'df.dropDuplicates(["tags"])', 'F.collect_list("tags")'], answer: [0],
      explanation: '`split` creates an array; `explode` produces one row per element. `collect_list` does the opposite.', refs: ['dbx-cleaning'] },
    { id: 'dbx3-q3', domain: 'transform', stem: 'You union two DataFrames with df1.union(df2) and see duplicate rows. Why?',
      choices: ['DataFrame union keeps duplicates, like SQL UNION ALL', 'union always removes duplicates; the data must differ', 'union matches columns by name and creates duplicates', 'Delta Lake adds duplicates on write'], answer: [0],
      explanation: 'PySpark `union()` is positional and keeps duplicates. Add `.distinct()`, or use SQL `UNION` (which de-duplicates).', refs: ['dbx-joins-tuning'] },
    { id: 'dbx3-q4', domain: 'transform', stem: 'A join between a 2 TB fact table and a 5 MB lookup table spends most of its time shuffling. What is the BEST fix?',
      choices: ['Broadcast the lookup table', 'Increase spark.sql.shuffle.partitions to 10,000', 'Use a cross join', 'Collect the fact table to the driver'], answer: [0],
      explanation: 'A **broadcast join** sends the small table to every executor so the large table doesn’t shuffle.', refs: ['dbx-joins-tuning'] },
    { id: 'dbx3-q5', domain: 'transform', stem: 'A pipeline must keep running when rows have a null order_id, but those rows must not reach the silver table. Which expectation clause fits?',
      choices: ['ON VIOLATION DROP ROW', 'ON VIOLATION FAIL UPDATE', 'EXPECT with no action', 'A CHECK constraint on the target table'], answer: [0],
      explanation: '**DROP ROW** discards invalid records and records the count while the pipeline continues. FAIL UPDATE stops it; plain EXPECT keeps the bad rows; a CHECK constraint would fail the write.', refs: ['dbx-declarative'] },
    { id: 'dbx3-q6', domain: 'transform', stem: 'Which gold-layer object stores precomputed aggregate results and refreshes them as source tables change?',
      choices: ['Materialized view', 'Temporary view', 'Standard view', 'External location'], answer: [0],
      explanation: 'A **materialized view** persists results and refreshes (incrementally when possible). Views recompute on every query.', refs: ['dbx-declarative'] },
    { id: 'dbx3-q7', domain: 'transform', stem: 'Analysts need an estimate of distinct visitors across 30 billion events, quickly. Which function is BEST?',
      choices: ['approx_count_distinct', 'countDistinct', 'count("*")', 'collect_set followed by size'], answer: [0],
      explanation: '`approx_count_distinct` trades a small error for big speed and memory savings. Exact distinct counts and `collect_set` are expensive at this scale.', refs: ['dbx-cleaning'] },
    { id: 'dbx3-q8', domain: 'ops', stem: 'After lowering spark.sql.shuffle.partitions for a small daily job, what should the engineer do NEXT?',
      choices: ['Rerun and compare run time and stage metrics with the previous baseline', 'Change several other settings at the same time', 'Set the value on every cluster in the workspace', 'Disable adaptive query execution'], answer: [0],
      explanation: 'Tuning is iterative: change one thing, **re-measure** against the baseline, keep it only if it helps.', refs: ['dbx-joins-tuning'] },
    { id: 'dbx3-q9', domain: 'transform', stem: 'Which TWO are appropriate uses of a streaming table in a declarative pipeline? (Choose TWO.)',
      choices: ['Incrementally ingesting new files from a volume', 'Appending cleaned records from a bronze streaming table into silver', 'A gold aggregate recomputed over all history for a dashboard', 'A lookup of country names that is fully replaced daily', 'Masking a column for one group'], answer: [0, 1],
      explanation: 'Streaming tables process new, append-style data exactly once — ingestion and incremental bronze→silver. Full-history aggregates fit materialized views; masking is a governance feature.', refs: ['dbx-declarative'] },
  ],
  cheatsheet: [
    { heading: 'PySpark ↔ SQL', items: ['filter/where · withColumn · withColumnRenamed · drop · fillna/na.drop/coalesce · split + explode · cast · to_date.', 'distinct (exact rows) · dropDuplicates(keys) (arbitrary row) · ROW_NUMBER … QUALIFY = 1 (latest row).', 'count(*) vs count(col) (ignores nulls) · countDistinct (exact) vs approx_count_distinct (fast) · summary()/describe().'] },
    { heading: 'Joins & unions', items: ['inner · left · left_semi/left_anti · cross · F.broadcast(small) / /*+ BROADCAST(t) */.', 'SQL UNION de-duplicates, UNION ALL keeps all. DataFrame union() = UNION ALL by position; unionByName by name.'] },
    { heading: 'Tuning', table: { head: ['Setting', 'Default / note'], rows: [
      ['spark.sql.shuffle.partitions', '200; AQE coalesces'], ['spark.sql.autoBroadcastJoinThreshold', '10 MB; -1 disables'], ['spark.default.parallelism', 'RDD default (≈ cores)'], ['spark.executor/driver.memory', 'classic compute; driver for collect/broadcast'],
    ] } },
    { heading: 'Declarative pipelines', items: ['Streaming table (incremental, exactly once) · materialized view (precomputed, refreshed) · view (computed on read).', 'EXPECT (warn) · ON VIOLATION DROP ROW · ON VIOLATION FAIL UPDATE. Python: @dp.expect / expect_or_drop / expect_or_fail.', 'Delta constraints: CHECK and NOT NULL fail violating writes. AUTO CDC for change data capture.'] },
  ],
  flashcards: [
    { id: 'dbx3-f1', front: 'dropDuplicates vs distinct?', back: 'distinct removes rows identical in every column; dropDuplicates(cols) keeps one (arbitrary) row per key.' },
    { id: 'dbx3-f2', front: 'Keep the latest row per key in SQL?', back: 'QUALIFY ROW_NUMBER() OVER (PARTITION BY key ORDER BY ts DESC) = 1' },
    { id: 'dbx3-f3', front: 'PySpark union() duplicates?', back: 'Kept — union() behaves like UNION ALL and matches by position. unionByName matches by name.' },
    { id: 'dbx3-f4', front: 'When to broadcast a join?', back: 'When one side is small enough to copy to every executor, avoiding a shuffle of the large side.' },
    { id: 'dbx3-f5', front: 'Default spark.sql.shuffle.partitions?', back: '200 (AQE can coalesce them at runtime).' },
    { id: 'dbx3-f6', front: 'Default autoBroadcastJoinThreshold?', back: '10 MB; set to -1 to disable automatic broadcast joins.' },
    { id: 'dbx3-f7', front: 'Streaming table vs materialized view?', back: 'Streaming table: incremental append-style processing of new data. Materialized view: precomputed query results refreshed as sources change.' },
    { id: 'dbx3-f8', front: 'Three expectation behaviours?', back: 'EXPECT (keep + record), ON VIOLATION DROP ROW (drop + record), ON VIOLATION FAIL UPDATE (stop the update).' },
    { id: 'dbx3-f9', front: 'approx_count_distinct?', back: 'Fast approximate distinct count (HyperLogLog) for very large datasets.' },
    { id: 'dbx3-f10', front: 'Enforce amount > 0 on a regular Delta table?', back: 'ALTER TABLE t ADD CONSTRAINT positive CHECK (amount > 0) — violating writes fail.' },
  ],
};
