// Auto Scaling policy simulator: configure capacity limits and scaling policies, run a
// minute-by-minute simulation, and read demand vs capacity and fleet size off two charts.

import { h, clear, put, inline } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as A from './asg-model.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('EC2 Auto Scaling — policy simulator', 'ASG', 'Each step = 1 minute · 1 instance serves 100 req/min');
  const log = simLog();
  let key = A.ASG_SCENARIOS[props.scenario] ? props.scenario : 'daily';
  let cfg = A.defaultCfg();
  const flags = {};
  const ch = challenges(Object.entries(A.ASG_SCENARIOS).map(([id, s]) => ({ id, text: `Meet every requirement for "${s.title}".`, done: (f) => f[id] })), ctx, 'asg-sim');

  const view = h('div');
  const out = h('div');
  const runRow = h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn primary', onclick: () => run() }, 'Run simulation'));
  put(body, view, runRow, out, log.el, ch.el);

  // Number inputs mutate state only (no re-render) so a blur never swallows a click.
  const num = (get, set, w = '64px', attrs = {}) => h('input', { type: 'number', value: get(), style: { width: w }, oninput: (e) => set(+e.target.value), ...attrs });

  function render() {
    clear(view);
    const s = A.ASG_SCENARIOS[key];
    put(view,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Scenario:'),
        h('select', { onchange: (e) => { key = e.target.value; cfg = A.defaultCfg(); clear(out); render(); } },
          Object.entries(A.ASG_SCENARIOS).map(([id, x]) => h('option', { value: id, selected: id === key }, x.title)))),
      h('p', { class: 'small', html: inline(s.brief) }),
      h('div', { class: 'card' }, h('strong', {}, 'Group capacity'),
        h('div', { class: 'row small', style: { marginTop: '6px' } },
          'Min', num(() => cfg.min, (v) => { cfg.min = Math.max(0, v | 0); }), 'Desired', num(() => cfg.desired, (v) => { cfg.desired = Math.max(0, v | 0); }), 'Max', num(() => cfg.max, (v) => { cfg.max = Math.max(1, v | 0); }))),
      h('div', { class: 'card' },
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: cfg.tracking.on, onchange: (e) => { cfg.tracking.on = e.target.checked; render(); } }), h('strong', {}, 'Target tracking')),
        cfg.tracking.on ? h('div', { class: 'row small', style: { marginTop: '6px' } }, 'Keep average CPU at', num(() => cfg.tracking.target, (v) => { cfg.tracking.target = Math.min(95, Math.max(10, v)); }), '%') : null,
        h('p', { class: 'small muted' }, 'Adds capacity in proportion to the breach; scales in slowly and conservatively.')),
      h('div', { class: 'card' },
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: cfg.step.on, onchange: (e) => { cfg.step.on = e.target.checked; render(); } }), h('strong', {}, 'Step scaling')),
        cfg.step.on ? h('div', { class: 'small', style: { marginTop: '6px' } },
          cfg.step.out.map((st, i) => h('div', { class: 'row' }, `Step ${i + 1}: when CPU >`, num(() => st.above, (v) => { st.above = v; }), '% add', num(() => st.add, (v) => { st.add = Math.max(0, v | 0); }), 'instances')),
          h('div', { class: 'row' }, 'Scale in: when CPU <', num(() => cfg.step.inAt, (v) => { cfg.step.inAt = v; }), '% remove', num(() => cfg.step.inRemove, (v) => { cfg.step.inRemove = Math.max(0, v | 0); }), '· cooldown', num(() => cfg.step.cooldown, (v) => { cfg.step.cooldown = Math.max(0, v | 0); }), 'min')) : null,
        h('p', { class: 'small muted' }, 'Bigger breaches trigger bigger steps — useful for sudden surges.')),
      h('div', { class: 'card' }, h('strong', {}, 'Scheduled actions'),
        cfg.scheduled.length ? h('ul', { class: 'small' }, cfg.scheduled.map((a, i) => h('li', {}, `At minute ${a.at}: min ${a.min}, desired ${a.desired} `, h('button', { class: 'btn sm danger', onclick: () => { cfg.scheduled.splice(i, 1); render(); } }, 'Remove')))) : h('p', { class: 'small muted' }, 'None.'),
        (() => {
          const at = h('input', { type: 'number', placeholder: 'minute', style: { width: '80px' } }), mn = h('input', { type: 'number', placeholder: 'min', style: { width: '64px' } }), ds = h('input', { type: 'number', placeholder: 'desired', style: { width: '74px' } });
          return h('div', { class: 'row small' }, 'At', at, 'set min', mn, 'desired', ds, h('button', { class: 'btn sm', onclick: () => {
            const a = { at: +at.value, min: +mn.value, desired: +ds.value || +mn.value };
            if (!Number.isFinite(a.at) || at.value === '' || mn.value === '') { log.err('Enter a minute and a minimum.'); return; }
            cfg.scheduled.push(a); cfg.scheduled.sort((x, y) => x.at - y.at); log.ok(`Scheduled action at minute ${a.at}`); render();
          } }, 'Add'));
        })(),
        h('p', { class: 'small muted' }, 'For known, recurring peaks: raise capacity before the spike (allow for boot time) and lower it afterwards.')),
      h('div', { class: 'card' },
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: cfg.predictive.on, disabled: !s.forecast, onchange: (e) => { cfg.predictive.on = e.target.checked; render(); } }), h('strong', {}, 'Predictive scaling'), s.forecast ? null : h('span', { class: 'small muted' }, ' (no history for this pattern)')),
        cfg.predictive.on ? h('div', { class: 'row small', style: { marginTop: '6px' } }, 'Plan capacity for', num(() => cfg.predictive.target, (v) => { cfg.predictive.target = Math.min(95, Math.max(10, v)); }), '% utilisation, launching ahead by the boot time') : null,
        h('p', { class: 'small muted' }, 'Forecasts from historical cyclical traffic and launches instances before they are needed.')),
    );
  }

  function chart({ title, series, yMax, ySuffix, shade, legend }) {
    const W = 680, H = 210, L = 44, R = 92, T = 10, B = 26;
    const n = series[0].values.length;
    const x = (i) => L + (i / (n - 1)) * (W - L - R);
    const y = (v) => T + (1 - v / yMax) * (H - T - B);
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': title });
    for (let k = 0; k <= 4; k++) {
      const v = (yMax * k) / 4, yy = y(v);
      svg.append(sv('line', { x1: L, x2: W - R, y1: yy, y2: yy, class: 'grid' }));
      const t = sv('text', { x: L - 6, y: yy + 4, 'text-anchor': 'end', class: 'axis' }); t.textContent = `${Math.round(v)}`; svg.append(t);
    }
    for (let m = 0; m < n; m += 30) { const t = sv('text', { x: x(m), y: H - 8, 'text-anchor': 'middle', class: 'axis' }); t.textContent = `${m}m`; svg.append(t); }
    if (shade) {
      // Dropped-request regions: between demand (above) and capacity (below).
      let d = '';
      for (let i = 0; i < n; i++) if (shade.top[i] > shade.bottom[i]) d += `M${x(i) - 0.5 * (W - L - R) / n},${y(shade.top[i])}V${y(shade.bottom[i])}H${x(i) + 0.5 * (W - L - R) / n}V${y(shade.top[i])}Z`;
      svg.append(sv('path', { d, fill: 'var(--viz-critical)', 'fill-opacity': 0.22 }));
    }
    for (const s of series) {
      const pts = s.values.map((v, i) => `${x(i)},${y(Math.min(v, yMax))}`);
      svg.append(sv('polyline', { points: pts.join(' '), fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-dasharray': s.dash || '' }));
      const lbl = sv('text', { x: W - R + 6, y: y(Math.min(s.values[n - 1], yMax)) + 4 + (s.labelDy || 0), class: 'lbl' }); lbl.textContent = s.name; svg.append(lbl);
    }
    // Hover layer: crosshair + one tooltip listing every series at that minute.
    const hair = sv('line', { y1: T, y2: H - B, stroke: 'var(--muted)', 'stroke-width': 1, visibility: 'hidden' });
    const hit = sv('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'transparent' });
    svg.append(hair, hit);
    const tip = h('div', { class: 'viz-tip', role: 'status' });
    const wrap = h('div', { class: 'viz' },
      h('div', { class: 'viz-legend' }, legend.map((l) => h('span', {}, l.swatch, l.label))),
      svg, tip);
    const move = (ev) => {
      const r = svg.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1))));
      hair.setAttribute('x1', x(i)); hair.setAttribute('x2', x(i)); hair.setAttribute('visibility', 'visible');
      tip.replaceChildren(h('div', {}, h('strong', {}, `Minute ${i}`)), ...series.map((s) => h('div', {}, h('strong', {}, `${Math.round(s.values[i])}${ySuffix}`), ` ${s.name}`)), ...(shade && shade.top[i] > shade.bottom[i] ? [h('div', { style: { color: 'var(--viz-critical)' } }, '⚠ ', h('strong', {}, `${Math.round(shade.top[i] - shade.bottom[i])}`), ' req dropped')] : []));
      tip.style.display = 'block';
      const left = (x(i) / W) * r.width;
      tip.style.left = `${Math.min(r.width - 170, Math.max(0, left + 12))}px`; tip.style.top = '28px';
    };
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerleave', () => { tip.style.display = 'none'; hair.setAttribute('visibility', 'hidden'); });
    return wrap;
  }

  function run() {
    const s = A.ASG_SCENARIOS[key];
    if (cfg.min > cfg.max) { log.err('Min cannot exceed max.'); return; }
    const res = A.simulate(s, cfg);
    const g = A.grade(s, cfg, res);
    const ok = g.every((x) => x.pass);
    const dem = res.series.map((p) => p.demand), cap = res.series.map((p) => p.capacity);
    const yMax = Math.ceil((Math.max(...dem, ...cap) * 1.02) / 500) * 500;
    const sw = (color, dash) => h('span', { class: 'sw', style: { borderTopColor: color, borderTopStyle: dash ? 'dashed' : 'solid' } });
    clear(out);
    put(out,
      h('h3', {}, 'Demand vs in-service capacity (requests/min)'),
      chart({ title: 'Demand versus capacity per minute', ySuffix: ' req/min', yMax, series: [{ name: 'Demand', color: 'var(--viz-2)', values: dem, labelDy: -6 }, { name: 'Capacity', color: 'var(--viz-1)', values: cap, labelDy: 8 }],
        shade: { top: dem, bottom: cap },
        legend: [{ swatch: sw('var(--viz-2)'), label: 'Demand' }, { swatch: sw('var(--viz-1)'), label: 'In-service capacity' }, { swatch: h('span', { class: 'sw', style: { borderTop: '8px solid var(--viz-critical)', opacity: 0.35 } }), label: '⚠ Requests dropped' }] }),
      h('h3', {}, 'Fleet size (instances)'),
      chart({ title: 'Instances per minute', ySuffix: '', yMax: Math.ceil((Math.max(...res.series.map((p) => p.total)) + 1) / 4) * 4, series: [{ name: 'In service', color: 'var(--viz-1)', values: res.series.map((p) => p.inService), labelDy: 8 }, { name: 'Launched', color: 'var(--viz-1)', dash: '5 4', values: res.series.map((p) => p.total), labelDy: -6 }],
        legend: [{ swatch: sw('var(--viz-1)'), label: 'In service' }, { swatch: sw('var(--viz-1)', true), label: 'Launched (includes booting)' }] }),
      h('table', { class: 'data' }, h('tbody', {},
        h('tr', {}, h('th', {}, 'Dropped requests'), h('td', {}, `${res.droppedPct.toFixed(2)}%`)),
        h('tr', {}, h('th', {}, 'Average instances (cost proxy)'), h('td', {}, res.avgInstances.toFixed(1))),
        h('tr', {}, h('th', {}, 'Peak instances'), h('td', {}, String(res.peakInstances))))),
      h('details', { class: 'qa' }, h('summary', {}, 'Data table (every 5 minutes)'),
        h('div', { class: 'qa-body' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Minute', 'Demand', 'Capacity', 'CPU %', 'In service', 'Launched', 'Dropped'].map((c) => h('th', {}, c)))),
          h('tbody', {}, res.series.filter((p) => p.t % 5 === 0).map((p) => h('tr', {}, [p.t, p.demand, p.capacity, Math.round(p.cpu), p.inService, p.total, p.dropped].map((v) => h('td', {}, String(v))))))))),
      h('p', {}, h('span', { class: `badge ${ok ? 'good' : 'warn'}` }, `${g.filter((x) => x.pass).length}/${g.length} requirements met`)),
      h('table', { class: 'data' }, h('tbody', {}, g.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, h('span', { class: `badge ${x.pass ? 'good' : 'bad'}` }, x.pass ? 'met' : 'not met')), h('td', { class: 'small' }, x.detail))))),
    );
    log[ok ? 'ok' : 'info'](`${s.title}: dropped ${res.droppedPct.toFixed(2)}%, avg ${res.avgInstances.toFixed(1)} instances`);
    if (ok) { flags[key] = true; ch.check(flags); }
  }

  render();
  put(host, frame);
}
