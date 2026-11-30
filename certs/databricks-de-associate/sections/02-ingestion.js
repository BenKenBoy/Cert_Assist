export default {
  id: 'dbx-ingestion',
  title: 'Data Ingestion and Loading',
  summary: 'Getting data into Unity Catalog tables: batch, streaming and incremental patterns with COPY INTO, Auto Loader, Lakeflow Connect connectors and custom JDBC/REST code.',
  objectives: [
    'Choose batch, streaming or incremental ingestion for a source.',
    'Load files incrementally with COPY INTO and Auto Loader, including schema inference, enforcement and evolution.',
    'Configure Lakeflow Connect standard and managed connectors.',
    'Land semi-structured JSON and nested data in Delta tables.',
    'Pick the right ingestion method for volume, frequency, data type and governance needs.',
  ],
  chapters: [
    {
      id: 'dbx-ingest-patterns',
      title: 'Ingestion Patterns, Volumes and COPY INTO',
      minutes: 14,
      domains: ['ingestion'],
      summary: 'Batch vs streaming vs incremental, uploading local files, volumes, read_files and idempotent loading with COPY INTO.',
      blocks: [
        { type: 'table', head: ['Pattern', 'How it works', 'Typical tools'], rows: [
          ['**Batch**', 'Process a full or bounded set of data each run.', 'CTAS, `read_files`, JDBC reads, scheduled jobs'],
          ['**Incremental batch**', 'Each run picks up only what is new since last time, then stops.', 'COPY INTO; Auto Loader with `trigger(availableNow=True)`; streaming tables refreshed on a schedule'],
          ['**Streaming**', 'Continuously processes new data with low latency.', 'Structured Streaming, Auto Loader, continuous pipelines, Kafka/Kinesis connectors'],
        ] },
        { type: 'p', text: 'Most production ingestion is **incremental**: you avoid reprocessing old files, and checkpoints or load history make reruns safe (**idempotent**).' },
        { type: 'h', text: 'Local files and volumes' },
        { type: 'list', items: [
          '**Upload local files** (CSV, JSON, Parquet, Avro, text…) through the *Create or modify table* / *Add data* UI to create a managed Delta table, or upload them to a **volume**.',
          '**Volumes** are Unity Catalog objects for non-tabular files: `/Volumes/<catalog>/<schema>/<volume>/path`. Use them as landing zones, for checkpoints and schema locations, and for libraries.',
          '`read_files()` is a SQL table-valued function that reads files from a path with schema inference: `SELECT * FROM read_files(\'/Volumes/prod/landing/orders/\', format => \'json\')`.',
        ] },
        { type: 'h', text: 'COPY INTO' },
        { type: 'code', lang: 'sql', text: `CREATE TABLE IF NOT EXISTS prod.sales.orders_bronze;   -- schemaless placeholder is allowed

COPY INTO prod.sales.orders_bronze
FROM '/Volumes/prod/landing/orders/'
FILEFORMAT = JSON
FORMAT_OPTIONS ('inferSchema' = 'true')
COPY_OPTIONS ('mergeSchema' = 'true');` },
        { type: 'list', items: [
          '**Idempotent**: COPY INTO records which files it has loaded and skips them on the next run, so rerunning is safe. `COPY_OPTIONS (\'force\' = \'true\')` reloads everything.',
          'Good for scheduled SQL loads of up to thousands of files. For millions of files or continuous arrival, prefer **Auto Loader**.',
          '`mergeSchema` lets new columns evolve the table; without it, schema enforcement rejects mismatches.',
        ] },
        { type: 'h', text: 'JDBC, ODBC and REST sources in notebooks' },
        { type: 'code', lang: 'python', text: `jdbc = (spark.read.format("jdbc")
    .option("url", "jdbc:postgresql://db.internal:5432/erp")
    .option("dbtable", "public.invoices")
    .option("user", dbutils.secrets.get("erp", "user"))
    .option("password", dbutils.secrets.get("erp", "password"))
    .load())
jdbc.write.mode("append").saveAsTable("prod.finance.invoices_bronze")` },
        { type: 'p', text: 'For sources without a connector, read them with JDBC/ODBC or a REST client in a notebook, land the data in a table or volume, and schedule the notebook with **Lakeflow Jobs**. Keep credentials in **secret scopes** (`dbutils.secrets.get`), never in code.' },
        { type: 'callout', variant: 'exam', text: 'Rerunning a COPY INTO statement does **not** duplicate data — already-loaded files are skipped. That idempotency is the usual reason to choose it over a plain `INSERT INTO … SELECT FROM read_files(…)`.' },
        { type: 'qa', q: 'A team wants to query a PostgreSQL database from Databricks occasionally without copying the data. What should they use instead of an ingestion pipeline?', a: '**Lakehouse Federation** — a Unity Catalog connection and foreign catalog that queries the source in place.' },
      ],
    },
    {
      id: 'dbx-autoloader',
      title: 'Auto Loader',
      minutes: 16,
      domains: ['ingestion'],
      summary: 'Incremental file ingestion with cloudFiles: schema inference, hints, evolution modes, the rescued data column, discovery modes and triggers.',
      blocks: [
        { type: 'p', text: '**Auto Loader** (`cloudFiles`) incrementally and efficiently processes new files as they arrive in cloud storage or a volume. It tracks discovered files in its **checkpoint**, so each file is processed exactly once, and it scales to millions of files.' },
        { type: 'code', lang: 'python', text: `(spark.readStream.format("cloudFiles")
    .option("cloudFiles.format", "json")
    .option("cloudFiles.schemaLocation", "/Volumes/prod/landing/_schemas/orders")
    .option("cloudFiles.inferColumnTypes", "true")
    .option("cloudFiles.schemaEvolutionMode", "addNewColumns")
    .load("/Volumes/prod/landing/orders/")
  .writeStream
    .option("checkpointLocation", "/Volumes/prod/landing/_checkpoints/orders")
    .trigger(availableNow=True)          # process everything new, then stop
    .toTable("prod.sales.orders_bronze"))` },
        { type: 'code', lang: 'sql', text: `-- The same idea in SQL, as a streaming table
CREATE OR REFRESH STREAMING TABLE prod.sales.orders_bronze AS
SELECT *, _metadata.file_path AS source_file
FROM STREAM read_files('/Volumes/prod/landing/orders/', format => 'json');` },
        { type: 'h', text: 'Schema inference and evolution' },
        { type: 'list', items: [
          '`cloudFiles.schemaLocation` stores the inferred schema and its changes over time — required when Auto Loader infers the schema.',
          'For JSON and CSV, columns are inferred as **strings** by default; set `cloudFiles.inferColumnTypes` to `true`, or supply `cloudFiles.schemaHints` (e.g. `"amount DECIMAL(10,2)"`).',
          'The **`_rescued_data`** column captures values that don’t fit the schema (type mismatches, unexpected columns) instead of dropping them.',
        ] },
        { type: 'table', head: ['`cloudFiles.schemaEvolutionMode`', 'When a new column appears'], rows: [
          ['`addNewColumns` (default without a provided schema)', 'The stream fails, the new column is added to the schema; on restart, processing continues with the new schema.'],
          ['`rescue`', 'Schema never changes; new columns go into `_rescued_data`.'],
          ['`failOnNewColumns`', 'The stream fails and stays failed until you update the schema or remove the file.'],
          ['`none`', 'New columns are ignored (not rescued unless you set a rescued data column).'],
        ] },
        { type: 'h', text: 'File discovery modes and triggers' },
        { type: 'list', items: [
          '**Directory listing** (default) lists the input path to find new files — simple, no extra setup.',
          '**File notification** subscribes to cloud storage events (queues and notifications) — better for very large directories or high file volumes. With Unity Catalog external locations, **file events** can be managed for you.',
          '`trigger(availableNow=True)` processes all available files then stops — incremental **batch** on a schedule. Omit it (or use a processing-time trigger) for a continuously running stream.',
        ] },
        { type: 'callout', variant: 'exam', text: 'Keywords: “millions of files”, “files arrive continuously”, “schema changes over time”, “don’t lose malformed records” → **Auto Loader** with a schema location and the rescued data column.' },
        { type: 'qa', q: 'An Auto Loader stream using addNewColumns stopped with an error after a new field appeared in the JSON. Is data lost?', a: '**No.** This is expected: the schema is updated in the schema location; restart the stream (jobs usually do this automatically with retries) and it continues, including the new column.' },
      ],
    },
    {
      id: 'dbx-lakeflow-connect',
      title: 'Lakeflow Connect and Semi-Structured Data',
      minutes: 14,
      domains: ['ingestion'],
      summary: 'Standard vs managed connectors, ingesting SaaS apps and databases, nested JSON, and choosing an ingestion method.',
      blocks: [
        { type: 'table', head: ['', 'Standard connectors', 'Managed connectors'], rows: [
          ['Sources', 'Cloud storage files (Auto Loader, COPY INTO), message buses (Kafka, Kinesis, Pub/Sub, Pulsar), local upload', 'SaaS applications (e.g. Salesforce, ServiceNow, Google Analytics) and databases (e.g. SQL Server, MySQL, PostgreSQL) via change data capture'],
          ['Customisation', 'High — you write the Structured Streaming or declarative pipeline code', 'Low — choose objects, destination, schedule; Databricks runs the ingestion'],
          ['Runs on', 'Your choice of compute', 'Serverless, as an ingestion pipeline (database connectors add an ingestion gateway)'],
          ['Schema changes', 'You configure evolution', 'New and deleted columns handled automatically'],
        ] },
        { type: 'list', items: [
          'Managed connectors **ingest incrementally**: an initial full load, then only changes. They write to Unity Catalog streaming tables and retry automatically.',
          'Each schedule you add creates a **Lakeflow Job** with the ingestion pipeline as a task — you can add downstream tasks to the same job.',
          'Connections (credentials to the source) are Unity Catalog objects, so access to them is governed and audited.',
        ] },
        { type: 'h', text: 'Semi-structured and nested data' },
        { type: 'code', lang: 'sql', text: `-- JSON stored in a STRING column: path syntax
SELECT raw:customer.id AS customer_id, raw:items[0].sku AS first_sku
FROM prod.sales.events_bronze;

-- Parse to a struct and explode an array
SELECT o.order_id, item.sku, item.qty
FROM (SELECT from_json(raw, 'order_id STRING, items ARRAY<STRUCT<sku: STRING, qty: INT>>') AS o
      FROM prod.sales.events_bronze)
LATERAL VIEW explode(o.items) AS item;

-- VARIANT keeps flexible JSON efficiently
SELECT parse_json(raw):customer.tier::string AS tier FROM prod.sales.events_bronze;` },
        { type: 'p', text: 'Auto Loader and managed connectors infer nested structures as **structs** and **arrays**. Land them as-is in bronze, then flatten in silver with dot notation (`col.field`), `explode` for arrays, and `from_json`/`schema_of_json` or **VARIANT** for flexible payloads. Unstructured files (PDFs, images) usually land in a **volume**.' },
        { type: 'h', text: 'Choosing an ingestion method' },
        { type: 'table', head: ['Situation', 'Choose'], rows: [
          ['Files arriving continuously or in huge numbers; evolving schema', '**Auto Loader** / streaming table with `read_files`'],
          ['Scheduled SQL load of a manageable number of files; idempotent reruns', '**COPY INTO**'],
          ['Salesforce, ServiceNow, SQL Server… with minimal maintenance', '**Lakeflow Connect managed connector**'],
          ['Kafka or Kinesis events', 'Standard streaming connector (Structured Streaming or declarative pipeline)'],
          ['Source with no connector (internal API, niche database)', 'JDBC/REST in a notebook, scheduled by Lakeflow Jobs — or a **partner connector**'],
          ['Query another database in place, no copy', '**Lakehouse Federation**'],
          ['Share or receive live data across organisations', '**Delta Sharing**'],
        ] },
        { type: 'callout', variant: 'exam', text: 'If the requirement stresses *least operational overhead* for a supported SaaS app or database, pick the **managed connector**. If it stresses *full control over transformation logic*, pick a **standard connector** with your own pipeline code.' },
      ],
    },
  ],
  quiz: [
    { id: 'dbx2-q1', domain: 'ingestion', stem: 'A COPY INTO statement that loads JSON files from a volume is accidentally run twice. What happens to files loaded by the first run?',
      choices: ['They are skipped; COPY INTO tracks loaded files', 'They are loaded again, creating duplicates', 'The second run fails with a conflict error', 'The table is overwritten with only the newest files'], answer: [0],
      explanation: 'COPY INTO is **idempotent**: it remembers which files it loaded and skips them unless you set `force = true`.', refs: ['dbx-ingest-patterns'] },
    { id: 'dbx2-q2', domain: 'ingestion', stem: 'Millions of small JSON files land in cloud storage throughout the day, and producers occasionally add new fields. Which approach is MOST appropriate?',
      choices: ['Auto Loader with a schema location and schema evolution', 'A nightly CREATE OR REPLACE TABLE AS SELECT over all files', 'COPY INTO with force set to true', 'Lakehouse Federation'], answer: [0],
      explanation: '**Auto Loader** scales to millions of files, processes each once using its checkpoint, and handles schema evolution. Reprocessing everything nightly is wasteful; `force` reloads duplicates; federation queries databases.', refs: ['dbx-autoloader'] },
    { id: 'dbx2-q3', domain: 'ingestion', stem: 'With Auto Loader, where do values that don’t match the expected schema go when the rescued data column is enabled?',
      choices: ['_rescued_data', '_corrupt_record in the checkpoint', 'A dead-letter queue', 'They are silently dropped'], answer: [0],
      explanation: 'The **`_rescued_data`** column keeps mismatched values with the row so nothing is lost.', refs: ['dbx-autoloader'] },
    { id: 'dbx2-q4', domain: 'ingestion', stem: 'An Auto Loader job must ingest all new files once per hour and then shut down to save cost. Which trigger should it use?',
      choices: ['trigger(availableNow=True)', 'A continuous processing trigger', 'trigger(processingTime="1 second")', 'No trigger, running 24/7'], answer: [0],
      explanation: '`availableNow` processes everything that has arrived and then stops — incremental batch, scheduled by a job.', refs: ['dbx-autoloader'] },
    { id: 'dbx2-q5', domain: 'ingestion', stem: 'Which Auto Loader schema evolution mode keeps the schema fixed and places new columns in the rescued data column?',
      choices: ['rescue', 'addNewColumns', 'failOnNewColumns', 'mergeSchema'], answer: [0],
      explanation: '`rescue` never evolves the schema; unexpected columns go to `_rescued_data`. `addNewColumns` evolves the schema after restarting; `failOnNewColumns` stops the stream.', refs: ['dbx-autoloader'] },
    { id: 'dbx2-q6', domain: 'ingestion', stem: 'A company wants Salesforce and SQL Server data in Unity Catalog with incremental updates and the LEAST maintenance. What should it use?',
      choices: ['Lakeflow Connect managed connectors', 'Custom REST and JDBC notebooks', 'COPY INTO from exported CSV files', 'Delta Sharing'], answer: [0],
      explanation: '**Managed connectors** handle incremental ingestion (including CDC for databases), schema changes and retries on serverless compute.', refs: ['dbx-lakeflow-connect'] },
    { id: 'dbx2-q7', domain: 'ingestion', stem: 'A bronze table stores each event as a JSON string in column `raw`. Which TWO expressions extract nested values in Databricks SQL? (Choose TWO.)',
      choices: ['raw:customer.id', 'from_json(raw, schema) followed by dot notation', 'raw->>customer', 'explode(raw)', 'CAST(raw AS STRUCT)'], answer: [0, 1],
      explanation: 'Databricks SQL supports the **colon path syntax** on JSON strings and **`from_json`** to parse into a struct. `explode` works on arrays/maps, not strings.', refs: ['dbx-lakeflow-connect'] },
    { id: 'dbx2-q8', domain: 'ingestion', stem: 'An internal REST API has no connector. The data must land in a Unity Catalog table daily. What is the recommended approach?',
      choices: ['Call the API from a notebook, write to a table, and schedule it with Lakeflow Jobs', 'Use Lakehouse Federation against the API', 'Use COPY INTO pointed at the API URL', 'Create a managed connector for the API in the UI'], answer: [0],
      explanation: 'Custom sources are read with REST/JDBC clients in a notebook (credentials in secret scopes) and orchestrated with **Lakeflow Jobs**.', refs: ['dbx-ingest-patterns'] },
    { id: 'dbx2-q9', domain: 'ingestion', stem: 'When Auto Loader infers the schema of CSV files without extra options, how are column types inferred?',
      choices: ['As strings, unless inferColumnTypes is enabled or schema hints are given', 'From the first row of every file', 'As the widest numeric type', 'From the target table only'], answer: [0],
      explanation: 'For JSON and CSV, Auto Loader defaults to **string** columns to avoid type conflicts. Enable `cloudFiles.inferColumnTypes` or provide `cloudFiles.schemaHints`.', refs: ['dbx-autoloader'] },
  ],
  cheatsheet: [
    { heading: 'Patterns', items: ['Batch (bounded) · incremental batch (new data, then stop) · streaming (continuous).', 'Volumes: `/Volumes/catalog/schema/volume/` for raw files, checkpoints, schemas.', '`read_files(path, format => …)` in SQL; `STREAM read_files(…)` for streaming tables.'] },
    { heading: 'COPY INTO vs Auto Loader', table: { head: ['', 'COPY INTO', 'Auto Loader'], rows: [
      ['Interface', 'SQL statement', 'cloudFiles stream (Python/SQL)'], ['Scale', 'Thousands of files', 'Millions of files'], ['Tracking', 'Load history (idempotent)', 'Checkpoint (exactly once)'], ['Schema', 'mergeSchema', 'schemaLocation, evolution modes, _rescued_data'],
    ] } },
    { heading: 'Auto Loader options', items: ['`cloudFiles.format`, `cloudFiles.schemaLocation`, `cloudFiles.inferColumnTypes`, `cloudFiles.schemaHints`, `cloudFiles.schemaEvolutionMode` = addNewColumns | rescue | failOnNewColumns | none.', 'Directory listing (default) vs file notification / file events.', '`trigger(availableNow=True)` = run once over new files, then stop.'] },
    { heading: 'Lakeflow Connect', items: ['Standard: files, Kafka/Kinesis/Pub/Sub/Pulsar — you write the pipeline.', 'Managed: SaaS + database CDC — serverless, incremental, automatic schema changes, scheduled as jobs.', 'No copy: Lakehouse Federation. Cross-org: Delta Sharing.'] },
  ],
  flashcards: [
    { id: 'dbx2-f1', front: 'Why is COPY INTO idempotent?', back: 'It tracks the files it has loaded and skips them on later runs (unless force = true).' },
    { id: 'dbx2-f2', front: 'What does cloudFiles.schemaLocation store?', back: 'The schema Auto Loader inferred and its evolution over time.' },
    { id: 'dbx2-f3', front: 'Auto Loader default type inference for JSON/CSV?', back: 'Strings — enable cloudFiles.inferColumnTypes or use schemaHints for real types.' },
    { id: 'dbx2-f4', front: 'What happens with addNewColumns when a new field appears?', back: 'The stream fails, the schema is updated, and processing resumes with the new column after restart.' },
    { id: 'dbx2-f5', front: 'Purpose of _rescued_data?', back: 'Holds values that don’t fit the schema so malformed or unexpected data isn’t lost.' },
    { id: 'dbx2-f6', front: 'Directory listing vs file notification?', back: 'Listing scans the path (default, simple). Notification subscribes to storage events — better for huge directories/high volume.' },
    { id: 'dbx2-f7', front: 'trigger(availableNow=True)?', back: 'Process all currently available data incrementally, then stop. Incremental batch.' },
    { id: 'dbx2-f8', front: 'Managed vs standard Lakeflow Connect connectors?', back: 'Managed: fully run by Databricks for SaaS apps and databases. Standard: files and message buses, with your own pipeline code.' },
    { id: 'dbx2-f9', front: 'Extract a nested field from a JSON string column in SQL?', back: 'raw:customer.id (colon path syntax), or from_json(raw, schema).field.' },
    { id: 'dbx2-f10', front: 'Query an external database in place without ingesting?', back: 'Lakehouse Federation (a connection + foreign catalog in Unity Catalog).' },
  ],
};
