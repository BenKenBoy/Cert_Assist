export default {
  id: 'da-dashboards',
  title: 'Dashboards, Visualizations and Alerts',
  summary: 'Building AI/BI dashboards, choosing visualizations, parameters and filters, sharing and embedding, scheduled refreshes and SQL alerts.',
  objectives: [
    'Build AI/BI dashboards with multiple pages, datasets and widgets.',
    'Create visualizations in notebooks and the SQL editor and choose effective chart types.',
    'Define and test parameters in queries and dashboards.',
    'Share dashboards with users and groups, via links and by embedding.',
    'Schedule refreshes and configure alerts with thresholds and destinations.',
  ],
  chapters: [
    {
      id: 'da-build',
      title: 'Building AI/BI Dashboards and Visualizations',
      minutes: 16,
      domains: ['dashboards'],
      summary: 'Datasets, pages, widgets, parameters and filters, and picking the right chart.',
      blocks: [
        { type: 'p', text: 'An **AI/BI dashboard** has two parts: the **Data** tab, where you define **datasets** (a table, metric view or SQL query each), and one or more **pages** (tabs) where you place **widgets** — visualizations, counters, tables, text, images and filters. Every widget is backed by a dataset; one dataset can feed many widgets.' },
        { type: 'list', items: [
          'Use several pages to separate audiences or topics (e.g. *Overview*, *Regions*, *Products*).',
          'Describe a chart in plain English and the AI assistant drafts the visualization for you to refine.',
          '**Filters** (field filters) narrow widgets on a page by a dataset column. **Parameters** substitute a value into the dataset’s SQL.',
          'Notebooks and the SQL editor can also create visualizations from a results table (*+* → *Visualization*); notebook results also offer a **data profile** with summary statistics and histograms per column.',
        ] },
        { type: 'h', text: 'Parameters' },
        { type: 'code', lang: 'sql', text: `SELECT order_date, sum(amount) AS revenue
FROM prod.sales.orders
WHERE order_date BETWEEN :start_date AND :end_date     -- named parameter markers
  AND region = :region
GROUP BY order_date;` },
        { type: 'p', text: 'In the SQL editor, parameters appear as widgets above the query so you can **test** values before saving. On a dashboard, a date-range widget bound to `:start_date`/`:end_date` substitutes the chosen values into the dataset’s `WHERE` clause on every refresh — it is not an axis setting or static text.' },
        { type: 'h', text: 'Choosing a visualization' },
        { type: 'table', head: ['Question', 'Chart'], rows: [
          ['How does a value change over time?', '**Line** (or area)'],
          ['How do categories compare?', '**Bar** (horizontal for long labels)'],
          ['What is the single headline number?', '**Counter** (with a comparison target)'],
          ['How are two numeric measures related?', '**Scatter**'],
          ['How is a value distributed?', '**Histogram** or box plot'],
          ['Where is it happening?', '**Map** (point or choropleth)'],
          ['How do parts make up a whole (few parts)?', 'Stacked bar; **pie** only for 2–4 slices'],
          ['Exact values to look up', '**Table** or pivot'],
          ['Drop-off between stages', '**Funnel**'],
        ] },
        { type: 'callout', variant: 'exam', text: 'Trend → line. Comparison → bar. KPI → counter. Correlation → scatter. Geography → map. Many categories as a pie chart is almost always the wrong answer.' },
      ],
    },
    {
      id: 'da-share-alerts',
      title: 'Sharing, Scheduling and Alerts',
      minutes: 14,
      domains: ['dashboards'],
      summary: 'Publishing with embedded or individual credentials, permissions, links and embedding, scheduled refreshes and subscriptions, and SQL alerts.',
      blocks: [
        { type: 'h', text: 'Publishing and permissions' },
        { type: 'table', head: ['Publish setting', 'Queries run as', 'Use when'], rows: [
          ['**Embed credentials / shared data permissions** (default)', 'The publisher', 'Viewers should see the dashboard even without access to the underlying tables — e.g. sharing with anyone in the account'],
          ['**Individual data permissions**', 'Each viewer', 'Results must respect each viewer’s own Unity Catalog permissions (row filters, masks)'],
        ] },
        { type: 'list', items: [
          'Dashboard permission levels: **Can View**, **Can Run**, **Can Edit**, **Can Manage**. Share with users, **groups** (preferred) or all account users; account users don’t need workspace access to view a dashboard published with embedded credentials.',
          '**Shareable links** go to the published dashboard; recipients still need permission.',
          '**Embedding**: editors can generate iframe code from the *Share* dialog for sites where workspace admins allow it (viewers sign in); **embedding for external users** lets an application show dashboards to people without Databricks accounts, authenticating as a service principal.',
        ] },
        { type: 'h', text: 'Schedules and subscriptions' },
        { type: 'p', text: 'Add a **schedule** to refresh the published dashboard automatically (e.g. hourly, or every weekday at 07:00). **Subscribers** — users, or Slack and Microsoft Teams destinations — receive a snapshot after each scheduled refresh.' },
        { type: 'h', text: 'SQL alerts' },
        { type: 'code', lang: 'sql', text: `-- Alert query: average temperature over the last 15 minutes
SELECT avg(temperature_c) AS avg_temp
FROM prod.iot.readings
WHERE reading_ts >= current_timestamp() - INTERVAL 15 MINUTES;` },
        { type: 'list', items: [
          'An **alert** runs a query on a **schedule**, evaluates a **condition** on a result column (e.g. `avg_temp > 30`) and notifies **destinations** — email, Slack, Microsoft Teams, PagerDuty or webhooks — when it triggers.',
          'Choose whether to notify only when the state changes or on every evaluation while triggered; customise the message with template variables.',
          'Alerts are the right tool for “tell me immediately when…”; dashboards are for looking, not notifying.',
        ] },
        { type: 'callout', variant: 'exam', text: 'Viewers must only see rows their own permissions allow → publish with **individual data permissions**. Operations needs a notification when a metric crosses a threshold → **SQL alert** with a destination.' },
      ],
    },
  ],
  quiz: [
    { id: 'da4-q1', domain: 'dashboards', stem: 'Which visualization BEST shows how daily revenue changed over the past year?',
      choices: ['Line chart', 'Pie chart', 'Counter', 'Scatter plot'], answer: [0],
      explanation: 'A **line chart** shows trends over time. Pies show parts of a whole; counters show one number.', refs: ['da-build'] },
    { id: 'da4-q2', domain: 'dashboards', stem: 'A dashboard has a date-range widget bound to :start_date and :end_date. What happens when a viewer changes it?',
      choices: ['The values are substituted into the dataset query’s WHERE clause and widgets refresh', 'Only the chart’s x-axis range changes', 'It sets a global default for all dashboards', 'It is static text and changes nothing'], answer: [0],
      explanation: 'Parameters substitute values into the dataset SQL, so the query returns new results.', refs: ['da-build'] },
    { id: 'da4-q3', domain: 'dashboards', stem: 'Operations wants an immediate notification when the 15-minute average temperature exceeds 30 °C. What should the analyst configure?',
      choices: ['A SQL alert on the average-temperature query with a threshold and a destination', 'A dashboard refreshed every 15 minutes', 'A cluster log rule', 'A Genie Agent instruction'], answer: [0],
      explanation: 'A **SQL alert** evaluates the query on a schedule and notifies destinations when the condition is met.', refs: ['da-share-alerts'] },
    { id: 'da4-q4', domain: 'dashboards', stem: 'A dashboard must show each regional manager only the rows their Unity Catalog row filter allows. How should it be published?',
      choices: ['With individual data permissions', 'With embedded (shared) credentials', 'As an external table', 'With the publisher as the only viewer'], answer: [0],
      explanation: '**Individual data permissions** run queries as each viewer, so row filters and masks apply per person.', refs: ['da-share-alerts'] },
    { id: 'da4-q5', domain: 'dashboards', stem: 'Executives without access to the underlying tables need to view a sales dashboard. Which publish option allows this?',
      choices: ['Embed credentials (shared data permissions)', 'Individual data permissions', 'Drafts only', 'A personal access token per executive'], answer: [0],
      explanation: 'With **embedded credentials**, queries run with the publisher’s permissions, so viewers don’t need table access.', refs: ['da-share-alerts'] },
    { id: 'da4-q6', domain: 'dashboards', stem: 'A team wants the dashboard refreshed every weekday at 07:00 and a snapshot sent to a Slack channel. What should they set up?',
      choices: ['A dashboard schedule with the Slack destination as a subscriber', 'A SQL alert with no condition', 'Embedding in Slack via iframe', 'A Genie benchmark'], answer: [0],
      explanation: '**Schedules** refresh published dashboards; **subscribers** (users, Slack or Teams) receive snapshots.', refs: ['da-share-alerts'] },
    { id: 'da4-q7', domain: 'dashboards', stem: 'What backs every widget on an AI/BI dashboard?',
      choices: ['A dataset defined on the Data tab', 'A notebook cell', 'A separate SQL warehouse per widget', 'A Delta Sharing recipient'], answer: [0],
      explanation: 'Widgets visualise **datasets** (tables, metric views or queries) defined on the Data tab.', refs: ['da-build'] },
    { id: 'da4-q8', domain: 'dashboards', stem: 'Which TWO are valid ways to share an AI/BI dashboard? (Choose TWO.)',
      choices: ['Grant Can View to a group', 'Embed it in an approved external website', 'Email the SQL warehouse ID', 'Copy the underlying Delta files to the viewer', 'Add the viewer as table owner'], answer: [0, 1],
      explanation: 'Share via **permissions** (users/groups) or **embedding**; warehouse IDs and file copies don’t share dashboards.', refs: ['da-share-alerts'] },
  ],
  cheatsheet: [
    { heading: 'Build', items: ['Data tab: datasets (table / metric view / SQL). Pages (tabs) hold widgets: charts, counters, tables, text, images, filters.', 'Filters narrow by a column; parameters (:name) substitute into dataset SQL. Test parameters in the SQL editor.', 'Notebook results: visualizations + data profile (stats, histograms).'] },
    { heading: 'Chart choice', table: { head: ['Goal', 'Chart'], rows: [
      ['Trend', 'Line'], ['Compare categories', 'Bar'], ['Headline KPI', 'Counter'], ['Relationship', 'Scatter'], ['Distribution', 'Histogram'], ['Geography', 'Map'], ['Few parts of a whole', 'Pie / stacked bar'],
    ] } },
    { heading: 'Share & notify', items: ['Embedded credentials (publisher’s access) vs individual data permissions (viewer’s access).', 'Can View · Can Run · Can Edit · Can Manage; share with groups; links; iframe embedding; external-user embedding via service principal.', 'Schedule refresh + subscribers (email, Slack, Teams). Alert = scheduled query + condition + destination.'] },
  ],
  flashcards: [
    { id: 'da4-f1', front: 'Dataset vs widget?', back: 'A dataset is the query/table on the Data tab; widgets on pages visualise datasets.' },
    { id: 'da4-f2', front: 'Filter vs parameter?', back: 'A filter narrows results by a column; a parameter substitutes a value into the dataset’s SQL.' },
    { id: 'da4-f3', front: 'Embedded credentials?', back: 'Published dashboard queries run with the publisher’s permissions, so viewers need no table access.' },
    { id: 'da4-f4', front: 'Individual data permissions?', back: 'Each viewer’s own permissions apply — row filters and masks work per person.' },
    { id: 'da4-f5', front: 'Parts of a SQL alert?', back: 'A query, a schedule, a condition/threshold on a column, and notification destinations.' },
    { id: 'da4-f6', front: 'Best chart for a single KPI?', back: 'Counter.' },
    { id: 'da4-f7', front: 'Dashboard permission levels?', back: 'Can View, Can Run, Can Edit, Can Manage.' },
  ],
};
