// Study streak card: today's progress toward the daily goal, current and best streak, and a 12-week
// activity calendar. Shown on the home page and every course dashboard (hide it in Settings).

import { h, progressBar } from '../core/dom.js';
import { getActivity, getSettings, setSettings } from '../core/store.js';
import { streaks, calendar, dayKey, dayTotals, GOALS, POINTS } from '../core/activity.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDay = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); };

// One hue, light → dark (sequential). Empty days use the neutral surface.
const level = (p, goal) => (p == null ? -1 : p <= 0 ? 0 : p < goal ? 1 : p < goal * 2 ? 2 : 3);
const FILL = ['var(--surface-2)', 'color-mix(in srgb, var(--viz-1) 35%, var(--surface))', 'color-mix(in srgb, var(--viz-1) 70%, var(--surface))', 'var(--viz-1)'];

export function streakCard({ compact = false } = {}) {
  const settings = getSettings();
  if (!settings.showStreaks) return null;
  const host = h('section', { class: 'card streak', 'aria-label': 'Study streak' });
  const paint = () => {
    const goal = getSettings().dailyGoal;
    const a = getActivity();
    const today = dayKey();
    const s = streaks(a, goal, today);
    const t = dayTotals(a, today);
    const pct = Math.min(100, Math.round((s.todayPoints / goal) * 100));
    const parts = [['chapter', 'chapter'], ['question', 'question'], ['card', 'flashcard'], ['sim', 'lab challenge']]
      .filter(([k]) => t[k]).map(([k, label]) => `${t[k]} ${label}${t[k] === 1 ? '' : 's'}`);
    host.replaceChildren(
      h('div', { class: 'row between', style: { alignItems: 'flex-start' } },
        h('div', {},
          h('div', { class: 'eyebrow' }, 'Study streak'),
          h('div', { class: 'streak-num' }, h('strong', {}, String(s.current)), ` day${s.current === 1 ? '' : 's'}`),
          h('div', { class: 'small muted' }, s.todayDone ? 'Today’s goal is done — streak extended.' : s.current ? `Reach today’s goal to make it ${s.current + 1}.` : 'Reach today’s goal to start a streak.', s.best > s.current ? ` Best: ${s.best} days.` : '')),
        h('label', { class: 'small muted', style: { display: 'flex', gap: '6px', alignItems: 'center' } }, 'Daily goal',
          h('select', { 'aria-label': 'Daily goal', onchange: (e) => { setSettings({ dailyGoal: +e.target.value }); paint(); } },
            GOALS.map((g) => h('option', { value: g.points, selected: g.points === goal }, `${g.label} · ${g.points} pts`))))),
      h('div', { style: { margin: '10px 0 4px' } },
        h('div', { class: 'row between small' }, h('span', {}, h('strong', {}, `${s.todayPoints}`), ` / ${goal} points today`), h('span', { class: 'muted' }, parts.join(' · ') || 'Nothing yet today')),
        progressBar(pct, s.todayDone ? 'good' : '')),
      compact ? null : heatmap(a, goal, today),
      h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, `Points: chapter ${POINTS.chapter} · quiz or exam question ${POINTS.question} · flashcard review ${POINTS.card} · lab challenge ${POINTS.sim}.`));
  };
  paint();
  return host;
}

function heatmap(a, goal, today) {
  const cols = calendar(a, today, 26);
  const C = 14, G = 3, L = 28, T = 16;
  const W = L + cols.length * (C + G), H = T + 7 * (C + G);
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `Study activity for the last 26 weeks; daily goal ${goal} points` });
  ['Mon', 'Wed', 'Fri'].forEach((d, i) => { const t = el('text', { x: 0, y: T + (i * 2 + 1) * (C + G) + C - 2, class: 'axis' }); t.textContent = d; svg.append(t); });
  let lastMonth = -1;
  const tip = h('div', { class: 'viz-tip', role: 'status' });
  cols.forEach((col, w) => {
    const m = +col[0].day.slice(5, 7) - 1;
    if (m !== lastMonth) { const t = el('text', { x: L + w * (C + G), y: 10, class: 'axis' }); t.textContent = MONTHS[m]; svg.append(t); lastMonth = m; }
    col.forEach((c, i) => {
      if (c.points == null) return;
      const lv = level(c.points, goal);
      const r = el('rect', { x: L + w * (C + G), y: T + i * (C + G), width: C, height: C, rx: 3, fill: FILL[lv], stroke: c.day === today ? 'var(--text)' : 'none', 'stroke-width': c.day === today ? 1.5 : 0, tabindex: -1 });
      const label = `${fmtDay(c.day)}: ${c.points} point${c.points === 1 ? '' : 's'}${c.points >= goal ? ' · goal met' : ''}`;
      r.setAttribute('aria-label', label);
      r.addEventListener('pointerenter', () => {
        tip.textContent = label; tip.style.display = 'block';
        tip.style.left = `${Math.min(W - 160, L + w * (C + G) - 40)}px`; tip.style.top = `${T + i * (C + G) - 30}px`;
      });
      r.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
      svg.append(r);
    });
  });
  return h('div', { class: 'viz streak-map', style: { overflowX: 'auto' } }, svg, tip,
    h('div', { class: 'viz-legend small' }, h('span', { class: 'muted' }, 'Less'), FILL.map((f, i) => h('span', { class: 'cell', style: { background: f }, title: ['No study', 'Below goal', 'Goal met', '2× goal'][i] })), h('span', { class: 'muted' }, 'More'),
      h('span', { class: 'muted', style: { marginLeft: '8px' } }, '· darker squares = goal met')));
}
