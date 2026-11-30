// TEMPLATE section — every id must be unique within the certification.

export default {
  id: 'example-section',
  title: 'Example Section',
  summary: 'What this section covers, in one sentence.',
  objectives: ['Objective learners should be able to do after this section.'],
  chapters: [
    {
      id: 'example-chapter',
      title: 'Example Chapter',
      minutes: 10,
      domains: ['d1'],
      summary: 'Optional one-line summary.',
      blocks: [
        { type: 'p', text: 'Paragraph with **bold**, *italic*, `code` and [a link](https://example.com).' },
        { type: 'h', text: 'A heading' },
        { type: 'list', items: ['First point', 'Second point'] },
        { type: 'callout', variant: 'exam', text: 'Exam tips use variant "exam". Others: tip, warning, note.' },
        { type: 'table', head: ['Column A', 'Column B'], rows: [['a1', 'b1'], ['a2', 'b2']] },
        { type: 'diagram', spec: { size: [400, 120], nodes: [
          { id: 'a', x: 20, y: 35, w: 120, h: 50, label: 'Client', info: 'Clicking a node shows this text.' },
          { id: 'b', x: 260, y: 35, w: 120, h: 50, label: 'Server', cls: 'accent' },
        ], edges: [{ from: 'a', to: 'b', label: 'request' }] }, caption: 'Inline diagram spec.' },
        { type: 'qa', q: 'A self-check question?', a: 'The collapsible answer.' },
        // { type: 'sim', id: 'iam-policy' },   // embed a registered simulation (js/sims/index.js)
      ],
    },
  ],
  quiz: [
    { id: 'ex-q1', domain: 'd1', stem: 'Single-answer question?', choices: ['Right', 'Wrong', 'Wrong', 'Wrong'], answer: [0], explanation: 'Why the answer is right (and why others are wrong).', refs: ['example-chapter'] },
    { id: 'ex-q2', domain: 'd2', stem: 'Multi-select question? (Choose TWO.)', choices: ['Right', 'Wrong', 'Right', 'Wrong'], answer: [0, 2], explanation: 'Explanation.', refs: ['example-chapter'] },
  ],
  cheatsheet: [
    { heading: 'Key facts', items: ['High-yield fact one', 'High-yield fact two'] },
    { heading: 'Comparison', table: { head: ['Thing', 'Use when'], rows: [['A', 'situation 1'], ['B', 'situation 2']] } },
  ],
  flashcards: [
    { id: 'ex-f1', front: 'Question side', back: 'Answer side' },
  ],
};
