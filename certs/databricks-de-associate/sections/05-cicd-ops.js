export default {
  id: 'dbx-cicd-ops',
  title: 'CI/CD, Troubleshooting and Optimization',
  summary: 'Shipping code with Git folders, Declarative Automation Bundles and the Databricks CLI; then monitoring jobs, reading the Spark UI, fixing common failures and keeping tables fast.',
  objectives: [
    'Branch, commit, push and open pull requests with Git folders.',
    'Use Declarative Automation Bundles with variables and targets to promote jobs and pipelines from dev to prod.',
    'Validate and deploy bundles with the Databricks CLI in CI/CD.',
    'Spot performance trends and upstream blockers in the Lakeflow Jobs UI.',
    'Diagnose skew, shuffle and spill in the Spark UI, and cluster start, library and memory failures.',
    'Explain liquid clustering and predictive optimization.',
  ],
  chapters: [
    {
      id: 'dbx-git',
      title: 'Git Folders',
      minutes: 10,
      domains: ['cicd'],
      summary: 'Working with remote repositories from the workspace UI: clone, branch, commit, push, pull and pull requests.',
      blocks: [
        { type: 'p', text: '**Git folders** (formerly Repos) clone a remote Git repository — GitHub, GitLab, Azure DevOps, Bitbucket and others — into the workspace so notebooks and files are version-controlled. You connect your Git credentials once in user settings.' },
        { type: 'list', ordered: true, items: [
          '**Clone** the repository into a Git folder (Workspace → Create → Git folder).',
          '**Create or switch a branch** from the Git dialog — work on a feature branch, never directly on `main`.',
          'Edit notebooks and files; the dialog shows changed files and diffs.',
          '**Commit and push** with a message.',
          '**Pull** to bring in teammates’ changes; resolve any merge conflicts in the dialog.',
          '**Create a pull request** (the dialog links to your Git provider), get it reviewed and merge to `main` — which CI/CD then deploys.',
        ] },
        { type: 'callout', variant: 'tip', text: 'Git folders are for *developing*. Promoting to test and production should be automated: CI runs on the merged branch and deploys with **Declarative Automation Bundles** — not by people editing production notebooks.' },
        { type: 'qa', q: 'Two engineers need to work on the same pipeline without overwriting each other. What should each do in Git folders?', a: 'Work on **separate branches**, commit and push their changes, and merge through **pull requests**.' },
      ],
    },
    {
      id: 'dbx-bundles',
      title: 'Declarative Automation Bundles and the CLI',
      minutes: 16,
      domains: ['cicd'],
      summary: 'Defining jobs and pipelines as code, variables and target overrides for dev/test/prod, secrets, and CLI commands for CI/CD.',
      blocks: [
        { type: 'p', text: '**Declarative Automation Bundles** (renamed from *Databricks Asset Bundles* in March 2026 — same `databricks bundle` commands, same YAML) describe a project’s resources — Lakeflow Jobs, Lakeflow Spark Declarative Pipelines, dashboards and more — as YAML files alongside the source code. The **Databricks CLI** validates and deploys them to any workspace.' },
        { type: 'code', lang: 'yaml', text: `# databricks.yml
bundle:
  name: orders_pipeline

include:
  - resources/*.yml

variables:
  catalog:
    description: Target catalog
    default: dev

targets:
  dev:
    mode: development        # prefixes resource names with [dev <user>], pauses schedules
    default: true
    workspace:
      host: https://dev-workspace.cloud.databricks.com
  prod:
    mode: production
    workspace:
      host: https://prod-workspace.cloud.databricks.com
    variables:
      catalog: prod          # override per target
    run_as:
      service_principal_name: 6f1c…   # production runs as a service principal

resources:
  jobs:
    orders_job:
      name: orders-\${bundle.target}
      tasks:
        - task_key: ingest
          notebook_task:
            notebook_path: ./src/ingest.py
            base_parameters:
              catalog: \${var.catalog}` },
        { type: 'table', head: ['Command', 'Does'], rows: [
          ['`databricks bundle init`', 'Create a project from a template'],
          ['`databricks bundle validate -t prod`', 'Check the configuration resolves for a target'],
          ['`databricks bundle deploy -t prod`', 'Upload files and create/update resources in the target workspace'],
          ['`databricks bundle run -t prod orders_job`', 'Run a deployed job or pipeline'],
          ['`databricks bundle destroy -t dev`', 'Remove deployed resources'],
        ] },
        { type: 'list', items: [
          '**Variables** (`${var.name}`) hold environment-specific values; set them with defaults, per-target overrides, `--var="catalog=qa"` or `BUNDLE_VAR_catalog` environment variables.',
          '**Targets** map to environments (dev, test, prod) with their own workspace, mode, permissions and `run_as` identity.',
          '`mode: development` deploys per-user copies with prefixed names and paused triggers; `mode: production` applies stricter checks and leaves schedules active.',
          '**Secrets** never go in bundle YAML or Git: keep them in Databricks **secret scopes** (read with `dbutils.secrets.get` or `{{secrets/scope/key}}` references) and keep CI credentials — e.g. a service principal’s OAuth client ID and secret — in the CI system’s secret store.',
        ] },
        { type: 'code', lang: 'yaml', text: `# CI (sketch): on merge to main
- run: databricks bundle validate -t prod
- run: databricks bundle deploy -t prod
  env:
    DATABRICKS_HOST: \${{ secrets.DATABRICKS_HOST }}
    DATABRICKS_CLIENT_ID: \${{ secrets.SP_CLIENT_ID }}
    DATABRICKS_CLIENT_SECRET: \${{ secrets.SP_CLIENT_SECRET }}` },
        { type: 'callout', variant: 'exam', text: 'Same job, different catalog and cluster size per environment → one bundle with **variables** and **target overrides**, deployed with `databricks bundle deploy -t <target>`. Don’t copy and edit the YAML per environment.' },
      ],
    },
    {
      id: 'dbx-troubleshooting',
      title: 'Monitoring and Troubleshooting',
      minutes: 16,
      domains: ['ops'],
      summary: 'Run history and baselines, statuses and upstream blockers, Spark UI signs of skew, shuffle and spill, and common compute failures.',
      blocks: [
        { type: 'h', text: 'Monitoring in the Lakeflow Jobs UI' },
        { type: 'list', items: [
          'The **runs list and matrix view** show each run’s status and per-task duration over time. Compare today’s duration with the historical **baseline** — a steady climb usually means data growth, skew or small-file build-up.',
          'In a failed run’s **task graph**, the first red task is the root cause; downstream tasks show **Upstream failed** or are skipped. Fix the blocker, then **repair** the run.',
          'Track **failure rates** and durations across runs (also queryable from Lakeflow system tables) and set **duration warnings** and failure notifications.',
        ] },
        { type: 'h', text: 'Reading the Spark UI' },
        { type: 'table', head: ['Symptom in stage metrics', 'Likely cause', 'Typical fixes'], rows: [
          ['Max task duration ≫ median; one task reads far more data', '**Data skew** on a join or group key', 'Adaptive query execution skew handling, filter null/hot keys, salting, broadcast the small side'],
          ['Large **shuffle read/write** between stages', 'Wide operations (joins, groupBy, distinct) moving lots of data', 'Broadcast joins, filter and select columns early, pre-aggregate'],
          ['**Spill (memory/disk)** values above zero', 'Partitions too big for executor memory', 'More shuffle partitions, fix skew, larger-memory instances'],
          ['Thousands of tiny tasks taking milliseconds', 'Too many partitions / small files', 'Fewer shuffle partitions, OPTIMIZE, let AQE coalesce'],
        ] },
        { type: 'h', text: 'Common failures' },
        { type: 'table', head: ['Failure', 'Look for', 'Fix'], rows: [
          ['**Cluster fails to start**', 'Compute event log: cloud capacity or quota errors, invalid instance type, failing init script, network/permission misconfiguration', 'Different instance type or zone, raise quota, fix the init script or network settings — or use serverless'],
          ['**Library conflicts**', '`ImportError`, version mismatch with the runtime’s built-in libraries', 'Pin compatible versions, use notebook-scoped `%pip install` or environment-specific libraries, match the runtime version'],
          ['**Driver out of memory**', '`collect()`, `toPandas()` or a huge broadcast', 'Keep data distributed, write results to tables, larger driver'],
          ['**Executor out of memory**', 'Skewed or oversized partitions, exploding arrays', 'Repartition, fix skew, more memory per executor'],
        ] },
        { type: 'callout', variant: 'exam', text: 'In the Spark UI, one task in a stage takes 40 minutes while the median is 20 seconds → **data skew**. Spill columns above zero → partitions don’t fit in memory.' },
      ],
    },
    {
      id: 'dbx-optimization',
      title: 'Liquid Clustering and Predictive Optimization',
      minutes: 10,
      domains: ['ops'],
      summary: 'Keeping Delta tables fast with flexible clustering and automatic maintenance.',
      blocks: [
        { type: 'code', lang: 'sql', text: `CREATE TABLE prod.sales.orders (order_id STRING, customer_id STRING, order_date DATE, amount DECIMAL(10,2))
CLUSTER BY (customer_id, order_date);

ALTER TABLE prod.sales.orders CLUSTER BY (order_date);   -- change keys without rewriting the table
ALTER TABLE prod.sales.events CLUSTER BY AUTO;           -- let Databricks choose keys from query patterns
OPTIMIZE prod.sales.orders;                               -- clusters data incrementally` },
        { type: 'list', items: [
          '**Liquid clustering** replaces Hive-style partitioning and `ZORDER`: it co-locates data on the clustering keys so queries skip files, and you can **change keys** later without rewriting existing data.',
          'Choose keys that queries filter on most; high-cardinality columns are fine. A table can’t combine liquid clustering with partitioning or ZORDER.',
          '`CLUSTER BY AUTO` lets Databricks pick and adjust keys based on query history (requires predictive optimization).',
          '**Predictive optimization** automatically runs **OPTIMIZE**, **VACUUM** and **ANALYZE** (statistics) on **Unity Catalog managed tables** when it’s worthwhile — no maintenance jobs to schedule. It’s enabled at account, catalog or schema level and is on by default for newer accounts.',
        ] },
        { type: 'callout', variant: 'exam', text: 'Predictive optimization only maintains **managed** tables — one more reason Databricks recommends managed tables over external ones.' },
        { type: 'qa', q: 'Query filters on a large table changed from region to customer_id. The table uses liquid clustering on region. What do you do?', a: '`ALTER TABLE … CLUSTER BY (customer_id)` — liquid clustering keys can change without a full rewrite; new and optimized data follows the new keys.' },
      ],
    },
  ],
  quiz: [
    { id: 'dbx5-q1', domain: 'cicd', stem: 'A team wants the same job deployed to dev and prod, writing to the dev catalog in dev and the prod catalog in prod. What is the BEST approach with Declarative Automation Bundles?',
      choices: ['Define a catalog variable and override it in the prod target', 'Maintain two copies of the bundle YAML', 'Edit the job in the prod workspace UI after each deployment', 'Hard-code the prod catalog and change it manually in dev'], answer: [0],
      explanation: '**Variables** with **per-target overrides** keep one definition and vary environment-specific values. Manual edits and duplicated YAML drift.', refs: ['dbx-bundles'] },
    { id: 'dbx5-q2', domain: 'cicd', stem: 'Which Databricks CLI command checks that a bundle’s configuration is valid for the prod target before deploying?',
      choices: ['databricks bundle validate -t prod', 'databricks bundle run -t prod', 'databricks bundle destroy -t prod', 'databricks bundle init'], answer: [0],
      explanation: '`bundle validate` resolves and checks the configuration; `deploy` then creates or updates the resources.', refs: ['dbx-bundles'] },
    { id: 'dbx5-q3', domain: 'cicd', stem: 'A bundle needs a database password at runtime. Where should the password be kept?',
      choices: ['In a Databricks secret scope, read at runtime', 'In databricks.yml as a variable default', 'In a notebook cell committed to Git', 'In the job name'], answer: [0],
      explanation: 'Secrets belong in **secret scopes** (or the CI system’s secret store for CI credentials), never in YAML or Git.', refs: ['dbx-bundles'] },
    { id: 'dbx5-q4', domain: 'cicd', stem: 'An engineer finished a feature in a Git folder on branch feature/orders. What should happen next to get it to production?',
      choices: ['Commit and push, then open a pull request to main for review; CI deploys after merge', 'Copy the notebooks into the production workspace folder', 'Commit directly to main from production', 'Export the notebooks as HTML and email them'], answer: [0],
      explanation: 'Push the branch and merge via a **pull request**; automated CI/CD deploys from `main`.', refs: ['dbx-git'] },
    { id: 'dbx5-q5', domain: 'ops', stem: 'In the Spark UI, a stage’s maximum task duration is 35 minutes while the median is 15 seconds, and the slow task read 50 times more data. What is the MOST likely issue?',
      choices: ['Data skew', 'Too few executors', 'The driver ran out of memory', 'The cluster is in the wrong region'], answer: [0],
      explanation: 'A few tasks processing much more data than the rest is **skew**, typically on a join or grouping key.', refs: ['dbx-troubleshooting'] },
    { id: 'dbx5-q6', domain: 'ops', stem: 'A notebook fails with an out-of-memory error on the driver right after `df.toPandas()` on a 400 GB DataFrame. What is the BEST fix?',
      choices: ['Keep the data distributed and write results to a table instead of collecting', 'Add more worker nodes', 'Increase spark.sql.shuffle.partitions', 'Enable Photon'], answer: [0],
      explanation: '`toPandas()`/`collect()` pull everything to the driver. Process and write in Spark; more workers don’t help driver memory.', refs: ['dbx-troubleshooting'] },
    { id: 'dbx5-q7', domain: 'ops', stem: 'Which statement about predictive optimization is correct?',
      choices: ['It automatically runs OPTIMIZE, VACUUM and ANALYZE on Unity Catalog managed tables', 'It only works on external tables', 'It replaces the need for Unity Catalog', 'It must be scheduled as a nightly job'], answer: [0],
      explanation: 'Predictive optimization maintains **managed** tables automatically when worthwhile — no scheduled maintenance jobs.', refs: ['dbx-optimization'] },
    { id: 'dbx5-q8', domain: 'ops', stem: 'Query patterns on a liquid-clustered table changed. What is the advantage of liquid clustering here?',
      choices: ['Clustering keys can be changed without rewriting existing data', 'It automatically creates new partitions per value', 'It removes the need for statistics', 'It disables time travel'], answer: [0],
      explanation: 'With liquid clustering, `ALTER TABLE … CLUSTER BY` changes keys without a full rewrite — unlike partitioning.', refs: ['dbx-optimization'] },
    { id: 'dbx5-q9', domain: 'ops', stem: 'A job has run in about 20 minutes daily for months, but this week takes 70 minutes. Where should the engineer start?',
      choices: ['Compare the run’s task durations with the historical baseline in the run history, then inspect the slow task in the Spark UI', 'Delete and recreate the job', 'Increase retries', 'Switch the trigger to continuous'], answer: [0],
      explanation: 'Run history identifies which task regressed against its baseline; the Spark UI then shows why (skew, spill, more data).', refs: ['dbx-troubleshooting'] },
  ],
  cheatsheet: [
    { heading: 'Git folders', items: ['Clone → branch → edit → commit & push → pull → pull request → merge to main → CI deploys.'] },
    { heading: 'Bundles', items: ['databricks.yml: bundle, include, variables, targets (dev/test/prod), resources (jobs, pipelines…).', '${var.x} with defaults, per-target overrides, --var, BUNDLE_VAR_x. mode: development (prefix, paused triggers) vs production.', 'CLI: bundle init · validate · deploy -t · run -t · destroy. CI authenticates as a service principal; secrets in secret scopes / CI secret store.'] },
    { heading: 'Spark UI', table: { head: ['Sign', 'Means'], rows: [
      ['max ≫ median task time', 'Skew'], ['Big shuffle read/write', 'Wide ops moving data'], ['Spill > 0', 'Partitions too big for memory'], ['Thousands of tiny tasks', 'Too many partitions / small files'],
    ] } },
    { heading: 'Failures & optimization', items: ['Start failure → event log (capacity, quota, init script, network). Library conflict → pin versions, %pip. Driver OOM → stop collect/toPandas.', 'Liquid clustering: CLUSTER BY (cols) / AUTO; change keys freely; replaces partitioning + ZORDER.', 'Predictive optimization: auto OPTIMIZE, VACUUM, ANALYZE on UC managed tables.'] },
  ],
  flashcards: [
    { id: 'dbx5-f1', front: 'Declarative Automation Bundles were formerly called…?', back: 'Databricks Asset Bundles (renamed March 2026; commands and YAML unchanged).' },
    { id: 'dbx5-f2', front: 'Set a per-environment value in a bundle?', back: 'Define a variable and override it under targets.<env>.variables (or pass --var / BUNDLE_VAR_name).' },
    { id: 'dbx5-f3', front: 'What does mode: development do?', back: 'Deploys per-user copies with [dev <user>] name prefixes and pauses schedules and triggers.' },
    { id: 'dbx5-f4', front: 'Bundle CLI sequence in CI?', back: 'databricks bundle validate -t prod, then databricks bundle deploy -t prod (authenticated as a service principal).' },
    { id: 'dbx5-f5', front: 'Spark UI sign of skew?', back: 'A few tasks take far longer and read far more data than the median task in the same stage.' },
    { id: 'dbx5-f6', front: 'Spill in the Spark UI means…?', back: 'Partitions didn’t fit in executor memory and were written to disk — increase partitions, fix skew or add memory.' },
    { id: 'dbx5-f7', front: 'Where to find why a cluster failed to start?', back: 'The compute event log (capacity, quota, init script, network or permission errors).' },
    { id: 'dbx5-f8', front: 'Liquid clustering vs partitioning?', back: 'Liquid clustering keys can change without rewrites and handle high cardinality; it replaces partitioning and ZORDER.' },
    { id: 'dbx5-f9', front: 'What does predictive optimization run?', back: 'OPTIMIZE, VACUUM and ANALYZE automatically on Unity Catalog managed tables.' },
    { id: 'dbx5-f10', front: 'Upstream failed status?', back: 'A task didn’t run because a task it depends on failed — fix the first failed task, then repair the run.' },
  ],
};
