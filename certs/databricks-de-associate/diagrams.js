// Diagram specs for the Databricks Certified Data Engineer Associate package.

export default {
  'dbx-architecture': {
    size: [760, 300],
    groups: [
      { x: 10, y: 10, w: 230, h: 280, label: 'Control plane (Databricks account)', cls: 'dash' },
      { x: 260, y: 10, w: 270, h: 280, label: 'Compute plane', cls: 'dash' },
      { x: 550, y: 10, w: 200, h: 280, label: 'Your cloud storage', cls: 'dash' },
    ],
    nodes: [
      { id: 'ws', x: 30, y: 44, w: 190, h: 48, label: 'Workspace UI & APIs', sub: 'notebooks, jobs, SQL editor', info: 'The web application, REST APIs and CLI you use to build notebooks, Lakeflow Jobs, pipelines, dashboards and queries.' },
      { id: 'uc', x: 30, y: 116, w: 190, h: 48, label: 'Unity Catalog', sub: 'metadata, grants, lineage', cls: 'accent', info: '**Unity Catalog** governs every table, view, volume, function and model: one permission model, auditing and lineage across workspaces.' },
      { id: 'jobs', x: 30, y: 188, w: 190, h: 48, label: 'Jobs & pipelines services', sub: 'scheduling, orchestration', info: 'Lakeflow Jobs and Lakeflow Spark Declarative Pipelines are scheduled and orchestrated from the control plane.' },
      { id: 'sl', x: 280, y: 44, w: 230, h: 48, label: 'Serverless compute', sub: 'runs in Databricks’ account', cls: 'good', info: '**Serverless** notebooks, jobs, pipelines and SQL warehouses start in seconds and scale automatically; Databricks manages the machines.' },
      { id: 'classic', x: 280, y: 116, w: 230, h: 48, label: 'Classic compute', sub: 'VMs in your cloud account', cls: 'warn', info: '**Classic** all-purpose and jobs compute run as VMs in your own cloud account; you choose instance types, autoscaling and runtime.' },
      { id: 'wh', x: 280, y: 188, w: 230, h: 48, label: 'SQL warehouses', sub: 'serverless, pro or classic', cls: 'good', info: 'Compute optimised for SQL, dashboards and BI tools.' },
      { id: 'delta', x: 570, y: 80, w: 160, h: 60, label: 'Delta Lake tables', sub: 'Parquet + transaction log', cls: 'accent', info: '**Delta Lake** stores data as Parquet files plus a `_delta_log` transaction log, giving ACID transactions, time travel and schema enforcement on object storage.' },
      { id: 'files', x: 570, y: 180, w: 160, h: 50, label: 'Volumes & raw files', sub: 'JSON, CSV, images…', info: '**Volumes** govern non-tabular files in Unity Catalog under `/Volumes/<catalog>/<schema>/<volume>/`.' },
    ],
    edges: [
      { from: 'ws', to: 'sl' }, { from: 'uc', to: 'classic' }, { from: 'jobs', to: 'wh' },
      { from: 'sl', to: 'delta' }, { from: 'classic', to: 'delta' }, { from: 'wh', to: 'files', dashed: true },
    ],
  },

  'dbx-medallion': {
    size: [780, 260],
    nodes: [
      { id: 'src1', x: 10, y: 30, w: 130, h: 44, label: 'Cloud files', sub: 'JSON / CSV / Parquet', info: 'Files landing in cloud storage or a volume — ingested with **Auto Loader** or **COPY INTO**.' },
      { id: 'src2', x: 10, y: 108, w: 130, h: 44, label: 'SaaS & databases', sub: 'Salesforce, SQL Server…', info: 'Enterprise sources ingested with **Lakeflow Connect managed connectors** (incremental, CDC).' },
      { id: 'src3', x: 10, y: 186, w: 130, h: 44, label: 'Event streams', sub: 'Kafka, Kinesis…', info: 'Message buses read with Structured Streaming or declarative pipelines (standard connectors).' },
      { id: 'bronze', x: 200, y: 100, w: 150, h: 60, label: 'Bronze', sub: 'raw, append-only', cls: 'warn', info: '**Bronze**: data as received, plus ingestion metadata (source file, load time). Keeps full history so you can reprocess.' },
      { id: 'silver', x: 400, y: 100, w: 150, h: 60, label: 'Silver', sub: 'cleaned, conformed', cls: 'box', info: '**Silver**: types standardised, nulls handled, duplicates removed, joined and validated with data-quality rules.' },
      { id: 'gold', x: 600, y: 100, w: 160, h: 60, label: 'Gold', sub: 'business aggregates', cls: 'good', info: '**Gold**: materialized views, views and tables shaped for BI, dashboards, ML features and reporting.' },
    ],
    edges: [
      { from: 'src1', to: 'bronze' }, { from: 'src2', to: 'bronze' }, { from: 'src3', to: 'bronze' },
      { from: 'bronze', to: 'silver' }, { from: 'silver', to: 'gold' },
    ],
  },

  'dbx-uc-hierarchy': {
    size: [760, 290],
    nodes: [
      { id: 'meta', x: 300, y: 10, w: 160, h: 48, label: 'Metastore', sub: 'one per region', cls: 'accent', info: 'The top-level container, attached to workspaces in a region. Holds catalogs plus storage credentials, external locations and connections.' },
      { id: 'cat1', x: 140, y: 90, w: 160, h: 46, label: 'Catalog: prod', info: 'Catalogs often separate environments (dev/prod) or business units. `USE CATALOG` is needed to reach anything inside.' },
      { id: 'cat2', x: 460, y: 90, w: 160, h: 46, label: 'Catalog: dev', info: 'Grants on a catalog are inherited by every schema and object inside it.' },
      { id: 'sch1', x: 60, y: 170, w: 150, h: 46, label: 'Schema: sales', info: 'A schema (database) groups tables, views, volumes, functions and models. `USE SCHEMA` is needed to reach objects inside.' },
      { id: 'sch2', x: 230, y: 170, w: 150, h: 46, label: 'Schema: finance', info: 'Three-level names: `catalog.schema.object`, e.g. `prod.finance.invoices`.' },
      { id: 't', x: 10, y: 240, w: 110, h: 40, label: 'Tables', cls: 'good', info: '**Managed** (Unity Catalog manages the files) or **external** (files in an external location you manage).' },
      { id: 'v', x: 130, y: 240, w: 90, h: 40, label: 'Views', cls: 'good', info: 'Views, materialized views and streaming tables.' },
      { id: 'vol', x: 230, y: 240, w: 100, h: 40, label: 'Volumes', cls: 'good', info: 'Governed storage for non-tabular files.' },
      { id: 'fn', x: 340, y: 240, w: 140, h: 40, label: 'Functions & models', cls: 'good', info: 'SQL/Python UDFs (also used for row filters and column masks) and registered ML models.' },
      { id: 'ext', x: 560, y: 10, w: 190, h: 56, label: 'External locations', sub: 'path + storage credential', cls: 'warn', info: 'An **external location** pairs a cloud storage path with a **storage credential**. Needed for external tables, external volumes and file arrival triggers.' },
    ],
    edges: [
      { from: 'meta', to: 'cat1' }, { from: 'meta', to: 'cat2' }, { from: 'cat1', to: 'sch1' }, { from: 'cat1', to: 'sch2' },
      { from: 'sch1', to: 't' }, { from: 'sch1', to: 'v' }, { from: 'sch2', to: 'vol' }, { from: 'sch2', to: 'fn' },
      { from: 'meta', to: 'ext', dashed: true },
    ],
  },

  'dbx-job-dag': {
    size: [820, 250],
    nodes: [
      { id: 'ingest', x: 10, y: 100, w: 140, h: 48, label: 'ingest_raw', sub: 'pipeline task', cls: 'accent', info: 'A **pipeline task** runs a Lakeflow Spark Declarative Pipeline (or a Lakeflow Connect ingestion pipeline).' },
      { id: 'orders', x: 200, y: 40, w: 150, h: 48, label: 'clean_orders', sub: 'notebook task', info: 'Two tasks that depend only on `ingest_raw` run **in parallel**.' },
      { id: 'cust', x: 200, y: 160, w: 150, h: 48, label: 'clean_customers', sub: 'notebook task', info: 'Each task can have its own **retries** and **timeout**.' },
      { id: 'gold', x: 400, y: 100, w: 140, h: 48, label: 'build_gold', sub: 'SQL task', info: 'Runs when both upstream tasks succeed (the default **Run if: All succeeded**).' },
      { id: 'check', x: 580, y: 100, w: 90, h: 48, label: 'if / else', sub: 'condition', cls: 'warn', info: 'An **If/else condition** task branches on a task value or job parameter, e.g. `{{tasks.build_gold.values.row_count}} > 0`.' },
      { id: 'dash', x: 700, y: 40, w: 110, h: 48, label: 'refresh', sub: 'if true · dashboard', cls: 'good', info: 'A **dashboard task** refreshes a dashboard and can email a snapshot.' },
      { id: 'alert', x: 700, y: 160, w: 110, h: 48, label: 'notify', sub: 'if false', cls: 'bad', info: 'The false branch — or a task with **Run if: At least one failed** — can alert the team.' },
    ],
    edges: [
      { from: 'ingest', to: 'orders' }, { from: 'ingest', to: 'cust' }, { from: 'orders', to: 'gold' }, { from: 'cust', to: 'gold' },
      { from: 'gold', to: 'check' }, { from: 'check', to: 'dash' }, { from: 'check', to: 'alert' },
    ],
  },
};
