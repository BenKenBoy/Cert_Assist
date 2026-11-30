// Pure EC2 Auto Scaling simulation, one step per minute. Unit tested.
//
// cfg = { min, max, desired, tracking: { on, target }, step: { on, out: [{ above, add }], inAt, inRemove, cooldown },
//         scheduled: [{ at, min, desired }], predictive: { on, target } }
// Instances take `boot` minutes to come InService. CPU = served / (inService × perInstance).

export const PER_INSTANCE = 100; // requests/minute one instance serves at 100% CPU

export function simulate(sc, cfg) {
  const T = sc.demand.length;
  let min = cfg.min, desired = Math.max(cfg.min, Math.min(cfg.max, cfg.desired));
  let instances = Array.from({ length: desired }, () => ({ readyAt: -1 }));
  let lastOut = -99, lastIn = -99, lastStep = -99;
  const series = [];
  let served = 0, dropped = 0, instMinutes = 0;

  for (let t = 0; t < T; t++) {
    // 1) scheduled actions take effect at their minute
    for (const a of cfg.scheduled || []) if (a.at === t) { min = Math.max(1, Math.min(cfg.max, a.min)); desired = Math.max(desired, a.desired ?? min, min); }

    // 2) serve this minute's demand
    const inService = instances.filter((i) => i.readyAt <= t).length;
    const capacity = inService * PER_INSTANCE;
    const d = sc.demand[t];
    const s = Math.min(d, capacity);
    served += s; dropped += d - s; instMinutes += instances.length;
    const cpu = capacity ? (s / capacity) * 100 : 100;
    series.push({ t, demand: d, capacity, inService, total: instances.length, cpu, dropped: d - s });

    // 3) policies decide the next desired capacity from this minute's metric
    let want = desired;
    if (cfg.tracking?.on) {
      const target = cfg.tracking.target;
      const needed = Math.ceil((cpu * inService) / target);   // instances to bring CPU back to target
      if (cpu > target && needed > want) { want = needed; lastOut = t; }
      else if (cpu < target * 0.85 && t - lastOut >= 5 && t - lastIn >= 5 && needed < want) { want = Math.max(needed, want - Math.ceil(want * 0.1)); lastIn = t; }
    }
    if (cfg.step?.on && t - lastStep >= (cfg.step.cooldown ?? 5)) {
      const steps = [...(cfg.step.out || [])].sort((a, b) => b.above - a.above);
      const hit = steps.find((x) => cpu > x.above);
      if (hit) { want = Math.max(want, instances.length + hit.add); lastStep = t; }
      else if (cpu < cfg.step.inAt) { want = Math.min(want, instances.length - (cfg.step.inRemove || 1)); lastStep = t; }
    }
    if (cfg.predictive?.on && sc.forecast) {
      // Launch ahead: plan for the forecast `boot` minutes from now at the chosen utilisation.
      const f = sc.forecast[Math.min(T - 1, t + sc.boot)];
      want = Math.max(want, Math.ceil(f / (PER_INSTANCE * (cfg.predictive.target / 100))));
    }
    desired = Math.max(min, Math.min(cfg.max, want));

    // 4) reconcile: launch or terminate (pending instances are terminated first)
    if (desired > instances.length) for (let k = instances.length; k < desired; k++) instances.push({ readyAt: t + 1 + sc.boot });
    else if (desired < instances.length) {
      instances.sort((a, b) => b.readyAt - a.readyAt);
      instances = instances.slice(instances.length - desired);
    }
  }
  const total = served + dropped;
  return { series, droppedPct: total ? (dropped / total) * 100 : 0, avgInstances: instMinutes / T, peakInstances: Math.max(...series.map((x) => x.total)) };
}

// ---------- scenario demand curves (requests/minute) ----------
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const smooth = range(180, (i) => Math.round(300 + 900 * Math.max(0, Math.sin((i / 179) * Math.PI)) ** 1.5));
const spike = range(120, (i) => (i < 30 ? 200 : i < 34 ? 200 + (i - 29) * 400 : i < 90 ? 1800 : 300));
const flash = range(120, (i) => (i < 40 ? 250 : i < 46 ? 250 + (i - 39) * 450 : i < 75 ? 2900 - (i - 46) * 20 : 400));

export const ASG_SCENARIOS = {
  daily: {
    title: 'Smooth daily traffic curve',
    brief: 'Traffic rises and falls smoothly over three hours (300 → 1,200 requests/min). Instances boot in **3 minutes**. Keep dropped requests **under 1%** without over-provisioning (average **≤ 12.5 instances**), and never run fewer than **2** instances (one per AZ).',
    demand: smooth, boot: 3, maxDropped: 1, maxAvg: 12.5,
  },
  spike: {
    title: 'Weekday 9:00 spike, slow boot',
    brief: 'Every weekday at **9:00 (minute 30)** traffic jumps from 200 to 1,800 requests/min within four minutes. Instances take **10 minutes** to boot (large app). Keep dropped requests **under 1%** and the average fleet **≤ 20** instances. (Predictive scaling has learned this pattern from previous weekdays.)',
    demand: spike, boot: 10, maxDropped: 1, maxAvg: 20, forecast: spike,
  },
  flash: {
    title: 'Unannounced flash sale',
    brief: 'A social-media post triggers an **unpredictable** surge at minute 40 to ~2,900 requests/min. Boot time is **4 minutes**. Schedules can’t help — react fast enough to keep dropped requests **under 10%**, with an average fleet **≤ 28**. With a 4-minute boot some loss is unavoidable; the question is how much.',
    demand: flash, boot: 4, maxDropped: 10, maxAvg: 28,
  },
};

export function grade(sc, cfg, res) {
  return [
    { name: `Dropped requests < ${sc.maxDropped}%`, pass: res.droppedPct < sc.maxDropped, detail: `${res.droppedPct.toFixed(2)}% of requests were dropped.` },
    { name: `Average fleet ≤ ${sc.maxAvg} instances (cost)`, pass: res.avgInstances <= sc.maxAvg, detail: `Average ${res.avgInstances.toFixed(1)} instances (peak ${res.peakInstances}).` },
    { name: 'Minimum capacity ≥ 2 (high availability across AZs)', pass: cfg.min >= 2 && (cfg.scheduled || []).every((a) => a.min >= 2), detail: `Minimum is ${cfg.min}.` },
    { name: 'Maximum leaves headroom for the peak', pass: cfg.max * PER_INSTANCE >= Math.max(...sc.demand), detail: `Max ${cfg.max} instances = ${cfg.max * PER_INSTANCE} req/min vs peak demand ${Math.max(...sc.demand)}.` },
  ];
}

export function defaultCfg() {
  return { min: 2, max: 10, desired: 2, tracking: { on: false, target: 60 }, step: { on: false, out: [{ above: 70, add: 1 }, { above: 90, add: 3 }], inAt: 30, inRemove: 1, cooldown: 5 }, scheduled: [], predictive: { on: false, target: 60 } };
}
