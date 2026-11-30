export default {
  id: 'dbx-platform',
  title: 'The Databricks Data Intelligence Platform',
  summary: 'What the lakehouse is, how Databricks is put together, Delta Lake fundamentals and how to choose compute for a workload.',
  objectives: [
    'Describe the lakehouse and the roles of Delta Lake and Unity Catalog in it.',
    'Distinguish the control plane from the compute plane.',
    'Choose between serverless compute, SQL warehouses, jobs compute and all-purpose compute.',
    'Use Delta Lake features: ACID transactions, time travel, RESTORE, VACUUM, MERGE and schema enforcement.',
  ],
  chapters: [
    {
      id: 'dbx-lakehouse',
      title: 'Lakehouse Architecture',
      minutes: 12,
      domains: ['platform'],
      summary: 'Why a lakehouse, the control and compute planes, and the medallion pattern you will use throughout the course.',
      blocks: [
        { type: 'p', text: 'A **lakehouse** keeps data in open formats on cheap cloud object storage (like a data lake) while adding the reliability, governance and performance of a data warehouse. On Databricks that means **Delta Lake** tables governed by **Unity Catalog**, processed by Spark and Databricks SQL, and orchestrated by **Lakeflow**.' },
        { type: 'h', text: 'How the platform is put together' },
        { type: 'diagram', id: 'dbx-architecture', caption: 'Control plane, compute plane and your storage. Click a component.' },
        { type: 'list', items: [
          '**Control plane** — run by Databricks: the workspace UI, REST APIs, job scheduler, notebook storage and Unity Catalog metadata.',
          '**Compute plane** — where data is processed. **Serverless** compute runs in Databricks’ account; **classic** compute runs as VMs in your own cloud account.',
          '**Storage** — your data lives in your cloud object storage (S3, ADLS, GCS) as Delta tables and files in volumes.',
          '**Workspace** — the environment teams work in: notebooks, Git folders, jobs, pipelines, dashboards, SQL editor. One Unity Catalog **metastore** per region can serve many workspaces.',
        ] },
        { type: 'h', text: 'The building blocks you will meet' },
        { type: 'table', head: ['Component', 'What it does'], rows: [
          ['**Delta Lake**', 'Open table format: Parquet files plus a transaction log, giving ACID transactions, time travel and schema enforcement.'],
          ['**Unity Catalog**', 'Governance for all data and AI assets: three-level namespace `catalog.schema.object`, grants, lineage, auditing, row filters and column masks.'],
          ['**Lakeflow Connect**', 'Ingestion: standard connectors (Auto Loader, COPY INTO, Kafka…) and fully managed connectors for SaaS apps and databases.'],
          ['**Lakeflow Spark Declarative Pipelines**', 'Declarative ETL with streaming tables, materialized views and data-quality expectations (formerly Delta Live Tables).'],
          ['**Lakeflow Jobs**', 'Orchestration: tasks in a DAG with triggers, retries, branching and looping (formerly Workflows).'],
          ['**Databricks SQL**', 'SQL warehouses, the SQL editor, dashboards and alerts.'],
        ] },
        { type: 'h', text: 'Medallion architecture' },
        { type: 'diagram', id: 'dbx-medallion', caption: 'Bronze → silver → gold. Click each layer.' },
        { type: 'p', text: 'The **medallion architecture** refines data in layers: **bronze** keeps raw data exactly as received (so you can always reprocess), **silver** holds cleaned and conformed records, and **gold** contains business-level aggregates for BI and ML. It is a convention, not a product feature — but exam questions assume it.' },
        { type: 'callout', variant: 'exam', text: 'If a question asks where to keep the untouched source data for replay or audit, the answer is **bronze**. Deduplication, type casting and data-quality rules belong in **silver**; aggregates for dashboards belong in **gold**.' },
        { type: 'qa', q: 'Your company processes data in Databricks but must keep all data in its own cloud account. Where does the data live when you use serverless compute?', a: 'In **your cloud object storage** — serverless changes where the compute runs (Databricks’ account), not where the tables are stored.' },
      ],
    },
    {
      id: 'dbx-compute',
      title: 'Choosing Compute',
      minutes: 14,
      domains: ['platform'],
      summary: 'Serverless, SQL warehouses, jobs compute and all-purpose compute — characteristics, limits, cost models and which to pick.',
      blocks: [
        { type: 'p', text: 'Databricks bills compute in **DBUs** (Databricks Units) per hour, at different rates per compute type; classic compute also incurs your cloud provider’s VM charges. Picking the right compute is usually the biggest cost lever you have.' },
        { type: 'table', head: ['Compute', 'Best for', 'Notes'], rows: [
          ['**Serverless compute** (notebooks, jobs, pipelines)', 'Most notebooks, jobs and pipelines', 'Starts in seconds, scales automatically, no instance types to choose. Databricks’ general recommendation.'],
          ['**SQL warehouse** (serverless, pro, classic)', 'SQL queries, dashboards, BI tools, SQL tasks', 'Serverless starts in seconds with intelligent workload management; pro and classic run in your account and take minutes to start.'],
          ['**Jobs compute** (classic)', 'Scheduled non-SQL jobs needing custom settings', 'Created for a job run and terminated afterwards. Cheaper DBU rate than all-purpose.'],
          ['**All-purpose compute** (classic)', 'Interactive development and collaboration', 'Stays up until it auto-terminates. Avoid for production jobs — it costs more and is shared.'],
        ] },
        { type: 'h', text: 'Classic compute settings' },
        { type: 'list', items: [
          '**Access mode**: **Standard** (formerly *shared*) lets many users share a cluster with Lakeguard isolation; **Dedicated** (formerly *single user*) is assigned to one user or group and supports the widest range of features.',
          '**Databricks Runtime** version (choose an **LTS** release for production); the **ML** runtime adds ML libraries.',
          '**Photon** — a vectorised engine that speeds up SQL and DataFrame workloads.',
          '**Autoscaling** (min/max workers) and **auto-termination** after idle minutes — the main cost controls for all-purpose compute.',
          '**Instance pools** keep idle VMs ready to cut cluster start time.',
          '**Cluster policies** restrict what users can configure (instance types, maximum workers, tags) to control cost.',
        ] },
        { type: 'callout', variant: 'exam', text: 'Production pipeline on a schedule → **serverless jobs compute** (or classic **jobs compute** when you need custom settings), never an always-on all-purpose cluster. Dashboards and BI tools → **serverless SQL warehouse**. Interactive exploration by a team → all-purpose (or serverless notebooks) with auto-termination.' },
        { type: 'qa', q: 'A nightly SQL-only transformation and a BI dashboard both need compute. What should you use?', a: 'A **serverless SQL warehouse** for both: SQL tasks in a job can run on a SQL warehouse, and dashboards use one too.' },
      ],
    },
    {
      id: 'dbx-delta',
      title: 'Delta Lake Essentials',
      minutes: 16,
      domains: ['platform', 'transform', 'ops'],
      summary: 'The transaction log, ACID guarantees, time travel, RESTORE, VACUUM, MERGE and schema enforcement.',
      blocks: [
        { type: 'p', text: 'A Delta table is a folder of **Parquet** data files plus a **`_delta_log`** directory of JSON commits (with periodic checkpoints). Every write is an atomic commit to the log, so readers always see a consistent snapshot and concurrent writers are reconciled with optimistic concurrency.' },
        { type: 'h', text: 'Everyday commands' },
        { type: 'code', lang: 'sql', text: `-- Create a table from a query (CTAS)
CREATE OR REPLACE TABLE prod.sales.orders_silver AS
SELECT * FROM prod.sales.orders_bronze WHERE order_id IS NOT NULL;

-- Upsert changes
MERGE INTO prod.sales.customers AS t
USING updates AS s ON t.customer_id = s.customer_id
WHEN MATCHED THEN UPDATE SET *
WHEN NOT MATCHED THEN INSERT *;

-- History and time travel
DESCRIBE HISTORY prod.sales.orders_silver;
SELECT * FROM prod.sales.orders_silver VERSION AS OF 12;
SELECT * FROM prod.sales.orders_silver TIMESTAMP AS OF '2026-11-01';
RESTORE TABLE prod.sales.orders_silver TO VERSION AS OF 12;

-- Housekeeping
OPTIMIZE prod.sales.orders_silver;   -- compact small files
VACUUM prod.sales.orders_silver;     -- delete unreferenced files older than the retention (7 days by default)` },
        { type: 'list', items: [
          '**Time travel** reads an older version by number or timestamp; **RESTORE** rolls the table back (as a new commit).',
          '**VACUUM** permanently removes data files no longer referenced by the log and older than the retention threshold (**7 days** by default). After vacuuming, you can’t time-travel to versions that needed those files.',
          '**Schema enforcement** rejects writes whose columns or types don’t match the table. **Schema evolution** adds new columns when you allow it, e.g. `.option("mergeSchema", "true")` or `MERGE WITH SCHEMA EVOLUTION`.',
          '`INSERT OVERWRITE` / `CREATE OR REPLACE` replace data atomically, keeping history; dropping and recreating a table loses it.',
          '**Deletion vectors** mark deleted rows without rewriting whole files, making DELETE, UPDATE and MERGE faster.',
        ] },
        { type: 'callout', variant: 'exam', text: 'A bad job overwrote a table an hour ago → **RESTORE TABLE … TO VERSION AS OF** (or TIMESTAMP AS OF). It works only while the old files still exist, i.e. they haven’t been vacuumed.' },
        { type: 'qa', q: 'Why might `SELECT … VERSION AS OF 3` fail on a table that has version 3 in its history?', a: '**VACUUM** has removed the data files version 3 needs (they were older than the retention period). The log entry remains, but the files are gone.' },
      ],
    },
  ],
  quiz: [
    { id: 'dbx1-q1', domain: 'platform', stem: 'Where does Databricks serverless compute run, and where is the data stored?',
      choices: ['Compute in the Databricks account; data in your cloud object storage', 'Compute and data both in the Databricks account', 'Compute in your cloud account; data in the control plane', 'Compute and data both in the control plane'], answer: [0],
      explanation: 'Serverless compute runs in Databricks’ account (the serverless compute plane). Your tables and files stay in **your** cloud storage. The control plane holds the UI, APIs and metadata, not your data.', refs: ['dbx-lakehouse'] },
    { id: 'dbx1-q2', domain: 'platform', stem: 'A team schedules a nightly Python transformation that needs a specific init script and instance type not available in serverless. Which compute is MOST appropriate?',
      choices: ['Classic jobs compute', 'An always-on all-purpose cluster', 'A serverless SQL warehouse', 'A pro SQL warehouse'], answer: [0],
      explanation: '**Jobs compute** is created for the run and terminated afterwards, at a lower DBU rate than all-purpose. Use it when a job needs custom classic settings; otherwise prefer serverless jobs compute. SQL warehouses run SQL, not arbitrary Python.', refs: ['dbx-compute'] },
    { id: 'dbx1-q3', domain: 'platform', stem: 'Which layer of the medallion architecture should keep source data exactly as received so it can be reprocessed later?',
      choices: ['Bronze', 'Silver', 'Gold', 'Platinum'], answer: [0],
      explanation: '**Bronze** stores raw, append-only data with ingestion metadata. Silver cleans and conforms; gold aggregates for consumption.', refs: ['dbx-lakehouse'] },
    { id: 'dbx1-q4', domain: 'transform', stem: 'A job accidentally overwrote a Delta table two hours ago. What is the FASTEST way to return the table to its previous state?',
      choices: ['RESTORE TABLE to the version before the overwrite', 'Run VACUUM with a 0-hour retention', 'Drop and recreate the table from bronze', 'Run OPTIMIZE'], answer: [0],
      explanation: '`RESTORE TABLE … TO VERSION AS OF n` (or TIMESTAMP AS OF) rolls back using the transaction log, as long as the old files haven’t been vacuumed. VACUUM would destroy the very files you need.', refs: ['dbx-delta'] },
    { id: 'dbx1-q5', domain: 'ops', stem: 'What does VACUUM do on a Delta table by default?',
      choices: ['Removes data files no longer referenced by the transaction log and older than 7 days', 'Compacts small files into larger ones', 'Deletes rows older than 7 days', 'Rewrites the transaction log into a single file'], answer: [0],
      explanation: 'VACUUM deletes unreferenced files past the retention threshold (7 days by default). Compaction is **OPTIMIZE**. VACUUM never deletes rows that are part of the current table.', refs: ['dbx-delta'] },
    { id: 'dbx1-q6', domain: 'platform', stem: 'Analysts run ad hoc SQL and power BI dashboards throughout the day with unpredictable spikes. Which compute fits BEST?',
      choices: ['Serverless SQL warehouse', 'All-purpose cluster with no auto-termination', 'Classic jobs compute', 'A single-node dedicated cluster'], answer: [0],
      explanation: 'A **serverless SQL warehouse** starts in seconds and autoscales quickly for bursty SQL and BI workloads.', refs: ['dbx-compute'] },
    { id: 'dbx1-q7', domain: 'transform', stem: 'A write to a Delta table fails because the incoming DataFrame has an extra column. Which TWO statements are true? (Choose TWO.)',
      choices: ['Schema enforcement blocked the write', 'Setting mergeSchema to true on the write would add the new column', 'Delta Lake silently drops unknown columns', 'Running OPTIMIZE first would let the write succeed', 'Only VACUUM can change a table schema'], answer: [0, 1],
      explanation: '**Schema enforcement** rejects mismatched writes. Enabling **schema evolution** (`mergeSchema`) adds the new column. Delta never silently drops data; OPTIMIZE and VACUUM don’t change the schema.', refs: ['dbx-delta'] },
    { id: 'dbx1-q8', domain: 'platform', stem: 'Which component provides a single permission model, lineage and auditing for tables, volumes, functions and models across workspaces?',
      choices: ['Unity Catalog', 'Delta Lake', 'Photon', 'Lakeflow Jobs'], answer: [0],
      explanation: '**Unity Catalog** is the governance layer. Delta Lake is the table format, Photon is an execution engine, Lakeflow Jobs is orchestration.', refs: ['dbx-lakehouse'] },
  ],
  cheatsheet: [
    { heading: 'Platform', items: ['Control plane: UI, APIs, scheduler, UC metadata. Compute plane: serverless (Databricks account) or classic (your account). Data: your cloud storage.', 'Lakehouse = open formats on object storage + warehouse reliability: Delta Lake + Unity Catalog.', 'Medallion: bronze (raw) → silver (clean) → gold (aggregates).'] },
    { heading: 'Compute', table: { head: ['Workload', 'Pick'], rows: [
      ['Notebooks, jobs, pipelines (default)', 'Serverless'], ['SQL, dashboards, BI', 'Serverless SQL warehouse'], ['Scheduled job needing custom settings', 'Classic jobs compute'], ['Interactive team dev', 'All-purpose (auto-terminate) or serverless notebooks'],
    ] } },
    { heading: 'Delta Lake', items: ['`_delta_log` = ACID commits. DESCRIBE HISTORY · VERSION/TIMESTAMP AS OF · RESTORE.', 'OPTIMIZE compacts; VACUUM removes unreferenced files (7-day default) and limits time travel.', 'Schema enforcement by default; evolve with mergeSchema / WITH SCHEMA EVOLUTION. MERGE INTO for upserts.'] },
  ],
  flashcards: [
    { id: 'dbx1-f1', front: 'Control plane vs compute plane?', back: 'Control plane: Databricks-run UI, APIs, scheduler, metadata. Compute plane: where data is processed — serverless (Databricks account) or classic (your account).' },
    { id: 'dbx1-f2', front: 'What is a DBU?', back: 'Databricks Unit — the unit of processing capacity billed per hour, at different rates for each compute type.' },
    { id: 'dbx1-f3', front: 'Jobs compute vs all-purpose compute?', back: 'Jobs compute: created per run, terminated after, cheaper. All-purpose: interactive, stays up until auto-termination, costs more.' },
    { id: 'dbx1-f4', front: 'Standard vs Dedicated access mode?', back: 'Standard (formerly shared): multi-user with Lakeguard isolation. Dedicated (formerly single user): one user or group.' },
    { id: 'dbx1-f5', front: 'What is in a Delta table folder?', back: 'Parquet data files plus the _delta_log transaction log (JSON commits and checkpoints).' },
    { id: 'dbx1-f6', front: 'Default VACUUM retention?', back: '7 days (168 hours). Files older than this and unreferenced are deleted; time travel beyond it breaks.' },
    { id: 'dbx1-f7', front: 'Roll a Delta table back to yesterday?', back: 'RESTORE TABLE t TO TIMESTAMP AS OF \'…\' (or VERSION AS OF n).' },
    { id: 'dbx1-f8', front: 'Medallion layers?', back: 'Bronze (raw as received) → silver (cleaned, deduplicated, validated) → gold (business aggregates).' },
    { id: 'dbx1-f9', front: 'What does Photon do?', back: 'Vectorised query engine that speeds up SQL and DataFrame workloads.' },
  ],
};
