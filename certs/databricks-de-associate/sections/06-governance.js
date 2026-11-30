export default {
  id: 'dbx-governance',
  title: 'Governance and Security with Unity Catalog',
  summary: 'Managed vs external tables, storage access, privileges and grants, row filters and column masks, ABAC policies, auditing and lineage.',
  objectives: [
    'Differentiate managed and external tables and convert between them.',
    'Create, modify and drop tables, volumes and external locations in Unity Catalog.',
    'Grant and revoke privileges to users, groups and service principals at the right level of the hierarchy.',
    'Restrict rows and columns by group with row filters, column masks and ABAC policies.',
    'Find activity in audit logs, system tables and lineage.',
  ],
  chapters: [
    {
      id: 'dbx-uc-objects',
      title: 'Unity Catalog Objects and Storage',
      minutes: 16,
      domains: ['governance'],
      summary: 'The object hierarchy, managed vs external tables and volumes, external locations, converting table types, auditing and lineage.',
      blocks: [
        { type: 'diagram', id: 'dbx-uc-hierarchy', caption: 'Metastore → catalog → schema → objects. Click each level.' },
        { type: 'table', head: ['', 'Managed table', 'External table'], rows: [
          ['Data location', 'Unity Catalog’s managed storage for the catalog/schema', 'A path you specify in an **external location**'],
          ['Lifecycle', 'Unity Catalog manages files; `DROP` deletes the data (recoverable with `UNDROP` for 7 days)', 'You manage files; `DROP` removes only the metadata — files stay'],
          ['Optimisation', 'Predictive optimization, automatic features', 'You run maintenance yourself'],
          ['Recommended', '**Yes — the default**', 'When other tools must write the same files, or data must stay in an existing path'],
        ] },
        { type: 'code', lang: 'sql', text: `-- Managed (default)
CREATE TABLE prod.sales.orders (order_id STRING, amount DECIMAL(10,2));

-- External: needs an external location covering the path
CREATE EXTERNAL LOCATION erp_landing
  URL 's3://acme-erp/landing/' WITH (STORAGE CREDENTIAL erp_cred);
CREATE TABLE prod.erp.invoices LOCATION 's3://acme-erp/landing/invoices/';

-- Convert external → managed in place, keeping history and grants
ALTER TABLE prod.erp.invoices SET MANAGED;
-- Roll back to external (only within a limited window after conversion)
ALTER TABLE prod.erp.invoices UNSET MANAGED;

ALTER TABLE prod.sales.orders ADD COLUMN channel STRING;
DROP TABLE prod.sales.orders_tmp;
UNDROP TABLE prod.sales.orders_tmp;   -- managed tables, within 7 days` },
        { type: 'list', items: [
          'A **storage credential** wraps a cloud identity (IAM role, managed identity, service account). An **external location** pairs a storage path with a credential; grants on it (e.g. `READ FILES`, `CREATE EXTERNAL TABLE`) control who can use the path.',
          '**Volumes** are managed or external too: managed volumes live in Unity Catalog storage, external volumes point at an external location.',
          '`SET MANAGED` (recent runtimes or serverless) copies the table into managed storage with minimal downtime and keeps its history, permissions and views; `CREATE TABLE … AS SELECT` also works but loses history. `UNSET MANAGED` reverts within the rollback window.',
          '**Lineage** is captured automatically (table and column level) for queries run through Unity Catalog — see it in Catalog Explorer or system tables.',
          '**Audit logs**: query the `system.access.audit` system table (recommended), or configure **audit log delivery** of JSON files to your storage. Delivery takes up to an hour to begin after setup, events typically appear within about 15 minutes, and delivered files can be overwritten.',
        ] },
        { type: 'callout', variant: 'exam', text: 'Dropping an **external** table never deletes its files; dropping a **managed** table does. If a question says “the files must survive dropping the table”, it wants an external table.' },
      ],
    },
    {
      id: 'dbx-access',
      title: 'Privileges and Grants',
      minutes: 16,
      domains: ['governance'],
      summary: 'Principals, the privilege model and inheritance, GRANT/REVOKE/SHOW GRANTS, ownership, and where DENY fits.',
      blocks: [
        { type: 'p', text: 'Unity Catalog permissions are **allow-only grants** to **principals** — users, **groups** (preferred, defined at account level) and **service principals** (for jobs and CI/CD). Privileges granted on a container are **inherited** by everything inside it, including objects created later.' },
        { type: 'table', head: ['To…', 'You need'], rows: [
          ['Read a table', '`USE CATALOG` on the catalog + `USE SCHEMA` on the schema + `SELECT` on the table (or on the schema/catalog)'],
          ['Write to a table', 'The same path privileges + `MODIFY`'],
          ['Create a table', '`USE CATALOG` + `USE SCHEMA` + `CREATE TABLE` on the schema'],
          ['Read/write files in a volume', '`READ VOLUME` / `WRITE VOLUME` (plus the path privileges)'],
          ['Run a function', '`EXECUTE`'],
          ['See an object’s metadata only', '`BROWSE`'],
          ['Manage grants on an object', 'Ownership or `MANAGE`'],
        ] },
        { type: 'code', lang: 'sql', text: `GRANT USE CATALOG ON CATALOG prod TO \`analysts\`;
GRANT USE SCHEMA, SELECT ON SCHEMA prod.gold TO \`analysts\`;   -- every current and future table in gold
GRANT MODIFY ON TABLE prod.silver.orders TO \`sp-orders-job\`;
REVOKE SELECT ON SCHEMA prod.gold FROM \`contractors\`;
SHOW GRANTS ON SCHEMA prod.gold;
ALTER TABLE prod.gold.daily_sales OWNER TO \`data-engineering\`;` },
        { type: 'list', items: [
          'Grant at the **lowest level that covers the need**: `SELECT` on a schema for “all tables in gold”, on a table for one table. Granting on the catalog reaches every schema, including sensitive ones.',
          '`ALL PRIVILEGES` grants every applicable privilege; owners implicitly have all privileges and can grant them.',
          '**DENY**: the classic `DENY` SQL statement applies only to the legacy `hive_metastore`. In Unity Catalog, access is removed with `REVOKE`, and explicit denials are expressed as **ABAC DENY policies** (Beta), which always take precedence over grants.',
          'Workspace objects (notebooks, jobs, clusters, warehouses) use separate access-control lists — e.g. *Can View*, *Can Run*, *Can Manage* on a job.',
        ] },
        { type: 'p', text: 'Try it: grant the privileges each scenario needs and run the access tests. Watch for the classic mistakes — a missing `USE CATALOG`, or a grant on the whole catalog that also exposes silver.' },
        { type: 'sim', id: 'uc-grants', props: { part: 'grants' } },
        { type: 'callout', variant: 'exam', text: 'A user has `SELECT` on a table but still gets a permission error → they’re missing **USE CATALOG** and/or **USE SCHEMA** on the parents.' },
      ],
    },
    {
      id: 'dbx-fine-grained',
      title: 'Row Filters, Column Masks and ABAC',
      minutes: 14,
      domains: ['governance'],
      summary: 'Restricting which rows and column values each group sees, table by table or centrally with governed tags.',
      blocks: [
        { type: 'code', lang: 'sql', text: `-- Row filter: support agents see only their region; HR admins see everything
CREATE FUNCTION prod.sec.region_filter(region STRING)
RETURN is_account_group_member('hr_admin')
    OR (region = 'US' AND is_account_group_member('support_us'))
    OR (region = 'EU' AND is_account_group_member('support_eu'));
ALTER TABLE prod.silver.customers SET ROW FILTER prod.sec.region_filter ON (region);

-- Column mask: only HR sees full SSNs
CREATE FUNCTION prod.sec.mask_ssn(ssn STRING)
RETURN CASE WHEN is_account_group_member('hr_admin') THEN ssn
            ELSE concat('***-**-', right(ssn, 4)) END;
ALTER TABLE prod.silver.customers ALTER COLUMN ssn SET MASK prod.sec.mask_ssn;` },
        { type: 'list', items: [
          'A **row filter** is a SQL UDF returning a boolean, applied to every query of the table. A **column mask** is a UDF that returns the value to show instead.',
          '`is_account_group_member()` and `current_user()` make filters and masks depend on who runs the query; everyone queries the same table.',
          '**Dynamic views** are the older pattern: a view with the same logic, granted instead of the table.',
          '**ABAC policies** apply filters and masks **centrally**: tag data with **governed tags** (e.g. columns tagged `pii`), then define a policy on a catalog or schema that applies a mask or filter to every matching table and column — including future ones — for chosen principals, with exceptions. Tags inherit down the hierarchy.',
        ] },
        { type: 'p', text: 'Try it: choose a row filter and a column mask, then see exactly what each person gets back from the same query.' },
        { type: 'sim', id: 'uc-grants', props: { part: 'fgac' } },
        { type: 'callout', variant: 'exam', text: 'One rule across hundreds of tables containing PII → **ABAC policy** on governed tags. One table with a specific rule → **row filter / column mask** on that table.' },
      ],
    },
  ],
  quiz: [
    { id: 'dbx6-q1', domain: 'governance', stem: 'An analyst has SELECT on prod.gold.daily_sales but gets a permission error querying it. What is the MOST likely cause?',
      choices: ['Missing USE CATALOG on prod and/or USE SCHEMA on prod.gold', 'The table is managed instead of external', 'The analyst needs MODIFY', 'Predictive optimization is disabled'], answer: [0],
      explanation: 'Reading a table requires **USE CATALOG** and **USE SCHEMA** on its parents in addition to SELECT.', refs: ['dbx-access'] },
    { id: 'dbx6-q2', domain: 'governance', stem: 'What happens to the data files when you drop an external table in Unity Catalog?',
      choices: ['They remain in the external location; only metadata is removed', 'They are deleted immediately', 'They are moved to managed storage', 'They are archived for 30 days, then deleted'], answer: [0],
      explanation: 'Dropping an **external** table removes only its metadata. Dropping a **managed** table deletes the data (recoverable with UNDROP for 7 days).', refs: ['dbx-uc-objects'] },
    { id: 'dbx6-q3', domain: 'governance', stem: 'Analysts must read every current and future table in prod.gold, but nothing in prod.silver. Which grants are correct?',
      choices: ['USE CATALOG on prod; USE SCHEMA and SELECT on schema prod.gold', 'SELECT on catalog prod', 'USE CATALOG and SELECT on catalog prod', 'SELECT on each table in prod.gold only'], answer: [0],
      explanation: 'A **schema-level SELECT** covers current and future tables in gold. Catalog-level SELECT would also expose silver; per-table grants miss future tables; and USE SCHEMA is still needed.', refs: ['dbx-access'] },
    { id: 'dbx6-q4', domain: 'governance', stem: 'A team wants an external table converted to a managed table while keeping its history and permissions. Which command should they use?',
      choices: ['ALTER TABLE … SET MANAGED', 'CREATE TABLE … AS SELECT', 'CONVERT TO DELTA', 'VACUUM … RETAIN 0 HOURS'], answer: [0],
      explanation: '`SET MANAGED` converts in place with minimal downtime, keeping history, grants and views. CTAS copies data but loses history.', refs: ['dbx-uc-objects'] },
    { id: 'dbx6-q5', domain: 'governance', stem: 'Shortly after converting a table with SET MANAGED, downstream tools that read the old path break. How can the team revert?',
      choices: ['Run ALTER TABLE … UNSET MANAGED within the rollback window', 'Run RESTORE TABLE to the version before conversion', 'Drop the table and UNDROP it', 'Revoke USE SCHEMA from the tools'], answer: [0],
      explanation: '`UNSET MANAGED` rolls the table back to external, but only within a limited time after conversion.', refs: ['dbx-uc-objects'] },
    { id: 'dbx6-q6', domain: 'governance', stem: 'Only members of the hr_admin group should see full SSNs; everyone else should see the last four digits, from the same table. What should you implement?',
      choices: ['A column mask using is_account_group_member(\'hr_admin\')', 'A separate table for HR', 'A row filter on the ssn column', 'REVOKE SELECT from non-HR users'], answer: [0],
      explanation: 'A **column mask** UDF returns the full value for HR and a masked value for others. Row filters remove rows, not values.', refs: ['dbx-fine-grained'] },
    { id: 'dbx6-q7', domain: 'governance', stem: 'Security wants one policy that masks every column tagged as PII across hundreds of tables, including tables created later. What fits BEST?',
      choices: ['An ABAC policy on governed tags at the catalog level', 'A column mask on each table', 'A dynamic view per table', 'Workspace ACLs on notebooks'], answer: [0],
      explanation: '**ABAC policies** apply masks and filters centrally to all objects whose governed tags match — present and future.', refs: ['dbx-fine-grained'] },
    { id: 'dbx6-q8', domain: 'governance', stem: 'Which principal type should a production Lakeflow Job and a CI/CD pipeline use?',
      choices: ['A service principal', 'The personal account of the engineer who wrote it', 'The account admin', 'An anonymous user'], answer: [0],
      explanation: '**Service principals** are non-human identities for automation, so jobs don’t depend on (or gain) a person’s permissions.', refs: ['dbx-access'] },
    { id: 'dbx6-q9', domain: 'governance', stem: 'Where is the recommended place to query who accessed which Unity Catalog tables?',
      choices: ['The system.access.audit system table', 'The Spark UI', 'The driver logs of each cluster', 'DESCRIBE HISTORY on each table'], answer: [0],
      explanation: 'The **audit log system table** records account activity; Databricks recommends it over configuring file delivery. DESCRIBE HISTORY shows table writes, not reads.', refs: ['dbx-uc-objects'] },
  ],
  cheatsheet: [
    { heading: 'Objects', items: ['Metastore → catalog → schema → table / view / volume / function / model. Names: catalog.schema.object.', 'Managed (default; DROP deletes data, UNDROP 7 days; predictive optimization) vs external (LOCATION in an external location; DROP keeps files).', 'Storage credential + path = external location. SET MANAGED converts external → managed; UNSET MANAGED rolls back within the window.'] },
    { heading: 'Privileges', table: { head: ['Action', 'Needs'], rows: [
      ['Read table', 'USE CATALOG + USE SCHEMA + SELECT'], ['Write table', '+ MODIFY'], ['Create table', 'USE CATALOG + USE SCHEMA + CREATE TABLE'], ['Volume files', 'READ VOLUME / WRITE VOLUME'], ['Manage grants', 'Owner or MANAGE'],
    ] } },
    { heading: 'Fine-grained access', items: ['Row filter: ALTER TABLE t SET ROW FILTER fn ON (col). Column mask: ALTER TABLE t ALTER COLUMN c SET MASK fn.', 'is_account_group_member(\'g\') / current_user() inside the UDF. Dynamic views = older alternative.', 'ABAC: governed tags + catalog/schema policies apply filters/masks centrally; ABAC DENY policies (Beta) override grants.'] },
    { heading: 'Audit & lineage', items: ['system.access.audit (recommended) or audit log delivery (JSON; ~15 min typical latency; files can be overwritten).', 'Automatic table- and column-level lineage in Catalog Explorer and system tables.', 'Legacy DENY statement = hive_metastore only; Unity Catalog uses GRANT/REVOKE.'] },
  ],
  flashcards: [
    { id: 'dbx6-f1', front: 'Privileges to read a Unity Catalog table?', back: 'USE CATALOG on the catalog, USE SCHEMA on the schema and SELECT on the table (or inherited from schema/catalog).' },
    { id: 'dbx6-f2', front: 'Managed vs external table on DROP?', back: 'Managed: data deleted (UNDROP within 7 days). External: metadata removed, files remain.' },
    { id: 'dbx6-f3', front: 'Convert external → managed keeping history?', back: 'ALTER TABLE … SET MANAGED (rollback with UNSET MANAGED within the allowed window).' },
    { id: 'dbx6-f4', front: 'What is an external location?', back: 'A cloud storage path paired with a storage credential, governing access to files outside managed storage.' },
    { id: 'dbx6-f5', front: 'Grant on a schema affects…?', back: 'All current and future objects in that schema (privileges inherit downward).' },
    { id: 'dbx6-f6', front: 'Row filter vs column mask?', back: 'Row filter decides which rows a user sees; column mask decides what value a user sees in a column.' },
    { id: 'dbx6-f7', front: 'Function used to make filters depend on group membership?', back: 'is_account_group_member(\'group_name\').' },
    { id: 'dbx6-f8', front: 'ABAC policies in Unity Catalog?', back: 'Policies driven by governed tags that centrally apply row filters and column masks to all matching objects.' },
    { id: 'dbx6-f9', front: 'Does the DENY SQL statement work in Unity Catalog?', back: 'No — it applies only to the legacy hive_metastore. Unity Catalog uses GRANT/REVOKE; explicit denials use ABAC DENY policies (Beta).' },
    { id: 'dbx6-f10', front: 'Recommended way to query audit events?', back: 'The system.access.audit system table.' },
  ],
};
