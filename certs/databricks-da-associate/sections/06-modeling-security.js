export default {
  id: 'da-model-secure',
  title: 'Data Modeling and Securing Data',
  summary: 'Star, snowflake and data vault models and where they sit in the medallion architecture; Unity Catalog privileges, ownership and protecting PII.',
  objectives: [
    'Compare star, snowflake and data vault models and map them to medallion layers.',
    'Use the three-level namespace and Unity Catalog privileges to grant least-privilege access.',
    'Manage sharing settings for workspace objects such as queries, dashboards and Genie Agents.',
    'Apply ownership and PII-protection best practices.',
  ],
  chapters: [
    {
      id: 'da-modeling',
      title: 'Data Modeling',
      minutes: 12,
      domains: ['modeling'],
      summary: 'Fact and dimension tables, star vs snowflake, data vault, and the medallion layers.',
      blocks: [
        { type: 'diagram', id: 'da-star', caption: 'A star schema with one snowflaked dimension. Click a table.' },
        { type: 'table', head: ['Model', 'Shape', 'Strengths', 'Typical layer'], rows: [
          ['**Star**', 'One fact table joined directly to denormalised dimensions', 'Simple, few joins, fast for BI and Genie', '**Gold**'],
          ['**Snowflake**', 'Star whose dimensions are normalised into sub-dimensions', 'Less duplication; more joins', 'Gold (when dimensions are large or shared)'],
          ['**Data vault**', 'Hubs (business keys), links (relationships) and satellites (history of attributes)', 'Auditable, flexible integration of many sources, full history', '**Silver** (raw vault) feeding gold marts'],
        ] },
        { type: 'diagram', id: 'dbx-medallion', caption: 'Medallion layers: bronze (raw), silver (cleaned, conformed), gold (business-ready).' },
        { type: 'list', items: [
          '**Fact tables** record events with measures (amount, quantity) and foreign keys; **dimension tables** describe them (customer, product, date).',
          'Declare **primary and foreign keys** in Unity Catalog (`PRIMARY KEY`, `FOREIGN KEY … REFERENCES`). They are informational (not enforced) but document relationships for people, BI tools and Genie.',
          'Analysts mostly query **gold** star schemas and metric views; silver holds integrated detail.',
        ] },
        { type: 'code', lang: 'sql', text: `CREATE TABLE prod.gold.dim_customer (
  customer_key BIGINT NOT NULL PRIMARY KEY,
  customer_name STRING, segment STRING, region STRING);

CREATE TABLE prod.gold.fact_sales (
  order_line_id BIGINT NOT NULL PRIMARY KEY,
  customer_key BIGINT FOREIGN KEY REFERENCES prod.gold.dim_customer,
  order_date DATE, quantity INT, amount DECIMAL(12,2));` },
        { type: 'callout', variant: 'exam', text: 'Fastest, simplest model for dashboards → **star schema in gold**. Integrating many changing sources with full auditability → **data vault in silver**.' },
      ],
    },
    {
      id: 'da-security',
      title: 'Securing Data',
      minutes: 16,
      domains: ['securing'],
      summary: 'The three-level namespace, privileges and inheritance, workspace object sharing, ownership and PII.',
      blocks: [
        { type: 'p', text: 'Every Unity Catalog object is addressed as **catalog.schema.object** (e.g. `prod.sales.orders`). To read a table you need **USE CATALOG** on the catalog, **USE SCHEMA** on the schema and **SELECT** on the table (or on a parent — privileges granted on a catalog or schema are inherited by everything inside it).' },
        { type: 'code', lang: 'sql', text: `GRANT USE CATALOG ON CATALOG prod TO \`analysts\`;
GRANT USE SCHEMA  ON SCHEMA  prod.gold TO \`analysts\`;
GRANT SELECT      ON SCHEMA  prod.gold TO \`analysts\`;   -- every current and future table in gold
SHOW GRANTS ON TABLE prod.gold.fact_sales;
REVOKE SELECT ON SCHEMA prod.gold FROM \`interns\`;` },
        { type: 'sim', id: 'uc-grants', props: { part: 'grants' } },
        { type: 'table', head: ['Concept', 'Notes'], rows: [
          ['**Owner**', 'Every object has one owner (user, service principal or group) with full control, including granting. Prefer a **group** as owner so access survives staff changes: `ALTER TABLE … OWNER TO data_team`'],
          ['**Metastore / workspace admins**', 'Administrative roles; admins can manage ownership and grants'],
          ['**Workspace objects**', 'Queries, dashboards, alerts, notebooks and Genie Agents have their own sharing settings (Can View / Can Run / Can Edit / Can Manage) — separate from table privileges'],
          ['**Groups**', 'Grant to groups, not individuals; easier to audit and maintain'],
        ] },
        { type: 'h', text: 'Protecting PII' },
        { type: 'list', items: [
          'Tag sensitive columns with **governed tags** (e.g. `pii = email`) so they are discoverable and can drive policies.',
          'Use **column masks** to redact values (e.g. show only the last four digits) and **row filters** to limit rows by group — or a **dynamic view** using `is_account_group_member()`.',
          'Grant access to masked views or gold aggregates rather than raw PII tables; keep raw PII in restricted schemas.',
          'Publishing a dashboard with **embedded credentials** shows data with the publisher’s access — use **individual data permissions** when masks must apply per viewer.',
        ] },
        { type: 'callout', variant: 'exam', text: 'A user has SELECT on a table but still gets “permission denied” → they are missing **USE CATALOG** or **USE SCHEMA** on a parent.' },
      ],
    },
  ],
  quiz: [
    { id: 'da6-q1', domain: 'modeling', stem: 'Which model has a central fact table joined directly to denormalised dimension tables?',
      choices: ['Star schema', 'Snowflake schema', 'Data vault', 'Third normal form'], answer: [0],
      explanation: 'A **star** keeps dimensions denormalised; a snowflake normalises them.', refs: ['da-modeling'] },
    { id: 'da6-q2', domain: 'modeling', stem: 'In a medallion architecture, where do star schemas for BI typically live?',
      choices: ['Gold', 'Bronze', 'Landing volumes', 'Hive metastore'], answer: [0],
      explanation: '**Gold** holds business-ready models for reporting.', refs: ['da-modeling'] },
    { id: 'da6-q3', domain: 'modeling', stem: 'Which model uses hubs, links and satellites to integrate many sources with full history?',
      choices: ['Data vault', 'Star schema', 'Snowflake schema', 'One big table'], answer: [0],
      explanation: '**Data vault** separates business keys (hubs), relationships (links) and attributes over time (satellites).', refs: ['da-modeling'] },
    { id: 'da6-q4', domain: 'modeling', stem: 'What is the main trade-off of a snowflake schema compared with a star schema?',
      choices: ['Less duplication but more joins', 'More duplication but fewer joins', 'It cannot store history', 'It requires streaming tables'], answer: [0],
      explanation: 'Normalising dimensions removes duplication at the cost of extra joins.', refs: ['da-modeling'] },
    { id: 'da6-q5', domain: 'securing', stem: 'An analyst has SELECT on prod.gold.sales but gets a permission error. What is MOST likely missing?',
      choices: ['USE CATALOG on prod or USE SCHEMA on prod.gold', 'MODIFY on the table', 'Ownership of the table', 'A personal SQL warehouse'], answer: [0],
      explanation: 'Reading requires **USE CATALOG** and **USE SCHEMA** on the parents as well as SELECT.', refs: ['da-security'] },
    { id: 'da6-q6', domain: 'securing', stem: 'Which statement lets the analysts group read every current and future table in prod.gold (given USE privileges)?',
      choices: ['GRANT SELECT ON SCHEMA prod.gold TO `analysts`', 'GRANT SELECT ON TABLE prod.gold.* TO `analysts`', 'GRANT READ ON CATALOG prod TO `analysts`', 'ALTER SCHEMA prod.gold OWNER TO `analysts`'], answer: [0],
      explanation: 'Privileges granted on a schema are **inherited** by its tables. Making analysts the owner would give far more than read access.', refs: ['da-security'] },
    { id: 'da6-q7', domain: 'securing', stem: 'Why should a production table be owned by a group rather than an individual?',
      choices: ['Control survives when people change roles or leave', 'Groups query faster', 'Individuals cannot own tables', 'Group ownership enables time travel'], answer: [0],
      explanation: 'Group ownership avoids orphaned objects and is easier to manage.', refs: ['da-security'] },
    { id: 'da6-q8', domain: 'securing', stem: 'Support staff must see customers’ emails partly hidden, while the privacy team sees them in full. What should be applied?',
      choices: ['A column mask that checks group membership', 'A materialized view per person', 'Removing SELECT from everyone', 'A dashboard filter'], answer: [0],
      explanation: 'A **column mask** (or dynamic view) using `is_account_group_member()` shows different values per group.', refs: ['da-security'] },
  ],
  cheatsheet: [
    { heading: 'Models', table: { head: ['Model', 'Layer', 'Note'], rows: [
      ['Star', 'Gold', 'Denormalised dims, few joins'], ['Snowflake', 'Gold', 'Normalised dims, more joins'], ['Data vault', 'Silver', 'Hubs, links, satellites; history'],
    ] } },
    { heading: 'Privileges', items: ['catalog.schema.object. Read = USE CATALOG + USE SCHEMA + SELECT. Grants on parents are inherited.', 'Owner has full control; prefer group owners. Grant to groups. SHOW GRANTS / REVOKE.', 'Workspace objects (queries, dashboards, alerts, Genie) have their own Can View/Run/Edit/Manage.'] },
    { heading: 'PII', items: ['Governed tags → column masks / row filters / dynamic views. Share masked views or aggregates. Individual data permissions on dashboards when masks must apply per viewer.'] },
  ],
  flashcards: [
    { id: 'da6-f1', front: 'Star vs snowflake?', back: 'Star: denormalised dimensions, fewer joins. Snowflake: normalised dimensions, more joins.' },
    { id: 'da6-f2', front: 'Data vault parts?', back: 'Hubs (business keys), links (relationships), satellites (attributes over time).' },
    { id: 'da6-f3', front: 'Privileges to read a table?', back: 'USE CATALOG on the catalog, USE SCHEMA on the schema, SELECT on the table or a parent.' },
    { id: 'da6-f4', front: 'Are UC primary/foreign keys enforced?', back: 'No — they are informational, documenting relationships for people, tools and Genie.' },
    { id: 'da6-f5', front: 'Best practice for owners?', back: 'Make a group the owner so access doesn’t depend on one person.' },
    { id: 'da6-f6', front: 'Hide part of a column for some groups?', back: 'A column mask (or dynamic view) using is_account_group_member().' },
  ],
};
