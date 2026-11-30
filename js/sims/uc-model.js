// Pure Unity Catalog access model: privilege inheritance and path privileges for grants, and row
// filter / column mask evaluation for fine-grained access. Unit tested.

export const OBJECTS = {
  'prod': { type: 'catalog' },
  'prod.bronze': { type: 'schema' }, 'prod.silver': { type: 'schema' }, 'prod.gold': { type: 'schema' }, 'prod.landing': { type: 'schema' },
  'prod.bronze.orders_raw': { type: 'table' },
  'prod.silver.orders': { type: 'table' }, 'prod.silver.customers': { type: 'table' },
  'prod.gold.daily_sales': { type: 'table' }, 'prod.gold.churn_scores': { type: 'table' },
  'prod.landing.files': { type: 'volume' },
};
export const PRINCIPALS = { analysts: 'analysts (group)', data_engineers: 'data_engineers (group)', 'sp-orders-job': 'sp-orders-job (service principal)' };
export const PRIVILEGES = {
  catalog: ['USE CATALOG', 'USE SCHEMA', 'SELECT', 'MODIFY', 'CREATE TABLE', 'READ VOLUME', 'ALL PRIVILEGES'],
  schema: ['USE SCHEMA', 'SELECT', 'MODIFY', 'CREATE TABLE', 'READ VOLUME', 'WRITE VOLUME', 'ALL PRIVILEGES'],
  table: ['SELECT', 'MODIFY', 'ALL PRIVILEGES'],
  volume: ['READ VOLUME', 'WRITE VOLUME', 'ALL PRIVILEGES'],
};

const ancestors = (name) => { const p = name.split('.'); return p.map((_, i) => p.slice(0, i + 1).join('.')); };

/** Does `principal` hold `priv` on `object`, directly or inherited from a parent? */
export function holds(grants, principal, priv, object) {
  const chain = ancestors(object);
  return grants.some((g) => g.principal === principal && chain.includes(g.object) && (g.priv === priv || g.priv === 'ALL PRIVILEGES'));
}

/** request: { principal, action: 'SELECT'|'MODIFY'|'CREATE TABLE'|'READ VOLUME'|'WRITE VOLUME', object } */
export function authorize(grants, r) {
  const [cat, sch] = r.object.split('.');
  const schema = `${cat}.${sch}`;
  if (!holds(grants, r.principal, 'USE CATALOG', cat)) return { allow: false, reason: `Missing USE CATALOG on ${cat}.` };
  if (!holds(grants, r.principal, 'USE SCHEMA', schema)) return { allow: false, reason: `Missing USE SCHEMA on ${schema}.` };
  if (!holds(grants, r.principal, r.action, r.object)) return { allow: false, reason: `No ${r.action} on ${r.object} or its parents.` };
  const via = ancestors(r.object).find((o) => grants.some((g) => g.principal === r.principal && g.object === o && (g.priv === r.action || g.priv === 'ALL PRIVILEGES')));
  return { allow: true, reason: `${r.action} ${via === r.object ? `granted on ${via}` : `inherited from ${via}`}.` };
}

const T = (name, principal, action, object, expect) => ({ name, principal, action, object, expect });

export const UC_SCENARIOS = {
  analysts: {
    title: 'Analysts read gold',
    brief: 'The **analysts** group must read **every current and future table in prod.gold** for dashboards — and nothing in silver or bronze. They must not change data.',
    tests: [
      T('analysts read prod.gold.daily_sales', 'analysts', 'SELECT', 'prod.gold.daily_sales', true),
      T('analysts read prod.gold.churn_scores (created next month)', 'analysts', 'SELECT', 'prod.gold.churn_scores', true),
      T('analysts read prod.silver.customers', 'analysts', 'SELECT', 'prod.silver.customers', false),
      T('analysts update prod.gold.daily_sales', 'analysts', 'MODIFY', 'prod.gold.daily_sales', false),
    ],
    hint: 'Reading needs USE CATALOG + USE SCHEMA + SELECT. Grant SELECT at the level that covers future gold tables without reaching silver.',
  },
  engineers: {
    title: 'Engineers build silver',
    brief: '**data_engineers** create and update tables in **prod.silver**, read **prod.bronze**, and must not change gold (owned by the BI team).',
    tests: [
      T('data_engineers create a table in prod.silver', 'data_engineers', 'CREATE TABLE', 'prod.silver', true),
      T('data_engineers update prod.silver.orders', 'data_engineers', 'MODIFY', 'prod.silver.orders', true),
      T('data_engineers read prod.bronze.orders_raw', 'data_engineers', 'SELECT', 'prod.bronze.orders_raw', true),
      T('data_engineers update prod.gold.daily_sales', 'data_engineers', 'MODIFY', 'prod.gold.daily_sales', false),
      T('data_engineers update prod.bronze.orders_raw', 'data_engineers', 'MODIFY', 'prod.bronze.orders_raw', false),
    ],
    hint: 'MODIFY lets you change table data; CREATE TABLE is granted on the schema. Remember the read-side privileges for bronze.',
  },
  job: {
    title: 'Least privilege for a job’s service principal',
    brief: 'The orders job runs as **sp-orders-job**. It reads files from the volume **prod.landing.files** and **prod.bronze.orders_raw**, and writes **only prod.silver.orders**. Grant exactly that.',
    tests: [
      T('job reads files in prod.landing.files', 'sp-orders-job', 'READ VOLUME', 'prod.landing.files', true),
      T('job reads prod.bronze.orders_raw', 'sp-orders-job', 'SELECT', 'prod.bronze.orders_raw', true),
      T('job writes prod.silver.orders', 'sp-orders-job', 'MODIFY', 'prod.silver.orders', true),
      T('job writes prod.silver.customers', 'sp-orders-job', 'MODIFY', 'prod.silver.customers', false),
      T('job writes files to prod.landing.files', 'sp-orders-job', 'WRITE VOLUME', 'prod.landing.files', false),
      T('job reads prod.gold.daily_sales', 'sp-orders-job', 'SELECT', 'prod.gold.daily_sales', false),
    ],
    hint: 'A job writing a table usually needs SELECT and MODIFY on it — but the tests only require MODIFY. Grant on individual objects, not whole schemas.',
  },
};

export function runUc(sc, grants) {
  return sc.tests.map((t) => { const r = authorize(grants, t); return { ...t, got: r.allow, pass: r.allow === t.expect, reason: r.reason }; });
}

export const grantSql = (g) => `GRANT ${g.priv} ON ${OBJECTS[g.object].type.toUpperCase()} ${g.object} TO \`${g.principal}\`;`;

// ------------------------------------------------------------------ fine-grained access
export const CUSTOMERS = [
  { id: 1, name: 'Ana Ruiz', region: 'US', ssn: '123-45-6789' },
  { id: 2, name: 'Ben Okoro', region: 'EU', ssn: '987-65-4321' },
  { id: 3, name: 'Chen Li', region: 'US', ssn: '555-12-3456' },
  { id: 4, name: 'Dora Klein', region: 'EU', ssn: '222-33-4444' },
  { id: 5, name: 'Eli Park', region: 'APAC', ssn: '777-88-9999' },
];
export const USERS = {
  maya: { label: 'maya — support_us', groups: ['support_us'] },
  lukas: { label: 'lukas — support_eu', groups: ['support_eu'] },
  priya: { label: 'priya — hr_admin', groups: ['hr_admin'] },
};
const member = (u, g) => USERS[u].groups.includes(g);

export const ROW_FILTERS = {
  none: { sql: '(no row filter)', fn: () => true },
  us: { sql: "RETURN region = 'US'", fn: () => (r) => r.region === 'US' },
  group: { sql: "RETURN is_account_group_member('hr_admin')\n    OR (region = 'US' AND is_account_group_member('support_us'))\n    OR (region = 'EU' AND is_account_group_member('support_eu'))", fn: (u) => (r) => member(u, 'hr_admin') || (r.region === 'US' && member(u, 'support_us')) || (r.region === 'EU' && member(u, 'support_eu')) },
  supportOnly: { sql: "RETURN is_account_group_member('support_us') OR is_account_group_member('support_eu')", fn: (u) => () => member(u, 'support_us') || member(u, 'support_eu') },
};
export const MASKS = {
  none: { sql: '(no column mask)', fn: () => (v) => v },
  always: { sql: "RETURN '***-**-****'", fn: () => () => '***-**-****' },
  hrLast4: { sql: "RETURN CASE WHEN is_account_group_member('hr_admin') THEN ssn\n            ELSE concat('***-**-', right(ssn, 4)) END", fn: (u) => (v) => (member(u, 'hr_admin') ? v : `***-**-${v.slice(-4)}`) },
  supportFull: { sql: "RETURN CASE WHEN is_account_group_member('support_us') THEN ssn ELSE '***' END", fn: (u) => (v) => (member(u, 'support_us') ? v : '***') },
};

export function queryAs(user, filterKey, maskKey) {
  const f = ROW_FILTERS[filterKey].fn(user), m = MASKS[maskKey].fn(user);
  const keep = typeof f === 'function' ? f : () => f;
  return CUSTOMERS.filter((r) => keep(r)).map((r) => ({ ...r, ssn: m(r.ssn) }));
}

/** Requirement: support staff see only their region; HR sees all rows; only HR sees full SSNs, others the last four digits. */
export function expected(user) {
  const rows = CUSTOMERS.filter((r) => member(user, 'hr_admin') || (r.region === 'US' && member(user, 'support_us')) || (r.region === 'EU' && member(user, 'support_eu')));
  return rows.map((r) => ({ ...r, ssn: member(user, 'hr_admin') ? r.ssn : `***-**-${r.ssn.slice(-4)}` }));
}

export function gradeFgac(filterKey, maskKey) {
  return Object.keys(USERS).map((u) => {
    const got = queryAs(u, filterKey, maskKey), want = expected(u);
    return { user: u, got, want, pass: JSON.stringify(got) === JSON.stringify(want) };
  });
}
