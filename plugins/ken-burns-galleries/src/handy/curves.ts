export interface CurvePoint { x: number; y: number } // both 0..1 (y: 0 = bottom, 1 = top)

export interface Pattern {
  id: string;
  name: string;
  smooth: boolean;
  points: CurvePoint[]; // sorted by x; first x = 0, last x = 1, same y at both ends
}

export interface HspPoint { t: number; x: number }

export const newId = () =>
  (crypto as any).randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);

/* --------------------------------- Presets --------------------------------- */

const sine = (n: number): CurvePoint[] =>
  Array.from({ length: n + 1 }, (_, i) => ({ x: i / n, y: (1 - Math.cos((2 * Math.PI * i) / n)) / 2 }));

export const PRESETS: { name: string; smooth: boolean; points: CurvePoint[] }[] = [
  { name: "Sine", smooth: true, points: sine(8) },
  { name: "Triangle", smooth: false, points: [{ x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1, y: 0 }] },
  { name: "Slow up, fast down", smooth: false, points: [{ x: 0, y: 0 }, { x: 0.85, y: 1 }, { x: 1, y: 0 }] },
  {
    name: "Double tap",
    smooth: false,
    points: [{ x: 0, y: 0 }, { x: 0.15, y: 1 }, { x: 0.3, y: 0.3 }, { x: 0.45, y: 1 }, { x: 0.65, y: 0 }, { x: 1, y: 0 }],
  },
  { name: "Plateau", smooth: true, points: [{ x: 0, y: 0 }, { x: 0.3, y: 1 }, { x: 0.7, y: 1 }, { x: 1, y: 0 }] },
  {
    name: "Flutter",
    smooth: true,
    points: [{ x: 0, y: 0.35 }, { x: 0.125, y: 0.7 }, { x: 0.25, y: 0.35 }, { x: 0.375, y: 0.7 }, { x: 0.5, y: 0.35 }, { x: 0.75, y: 1 }, { x: 1, y: 0.35 }],
  },
];

export const makePattern = (preset = PRESETS[0]): Pattern => ({
  id: newId(),
  name: preset.name,
  smooth: preset.smooth,
  points: preset.points.map((p) => ({ ...p })),
});

/* ------------------------------- Evaluation ------------------------------- */

/** Returns f(x) for x in 0..1. Smooth curves use a monotone cubic (never overshoots). */
export function makeEval(points: CurvePoint[], smooth: boolean): (x: number) => number {
  const n = points.length;
  if (n === 0) return () => 0;
  if (n === 1) return () => points[0].y;

  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(Math.max(1e-6, points[i + 1].x - points[i].x));
    m.push((points[i + 1].y - points[i].y) / dx[i]);
  }
  const tan: number[] = new Array(n).fill(0);
  if (smooth) {
    tan[0] = m[0];
    tan[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) tan[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (m[i] === 0) { tan[i] = 0; tan[i + 1] = 0; continue; }
      const a = tan[i] / m[i], b = tan[i + 1] / m[i];
      const s = a * a + b * b;
      if (s > 9) { const k = 3 / Math.sqrt(s); tan[i] = k * a * m[i]; tan[i + 1] = k * b * m[i]; }
    }
  }

  return (x: number) => {
    if (x <= points[0].x) return points[0].y;
    if (x >= points[n - 1].x) return points[n - 1].y;
    let i = 0;
    while (i < n - 2 && x > points[i + 1].x) i++;
    const t = (x - points[i].x) / dx[i];
    if (!smooth) return points[i].y + t * (points[i + 1].y - points[i].y);
    const t2 = t * t, t3 = t2 * t;
    const y =
      (2 * t3 - 3 * t2 + 1) * points[i].y +
      (t3 - 2 * t2 + t) * dx[i] * tan[i] +
      (-2 * t3 + 3 * t2) * points[i + 1].y +
      (t3 - t2) * dx[i] * tan[i + 1];
    return Math.min(1, Math.max(0, y));
  };
}

/** Steepest slope of the curve, in "full range per full cycle". */
export function maxSlope(p: Pattern): number {
  const f = makeEval(p.points, p.smooth);
  const N = 400;
  let best = 0;
  let prev = f(0);
  for (let i = 1; i <= N; i++) {
    const y = f(i / N);
    best = Math.max(best, Math.abs(y - prev) * N);
    prev = y;
  }
  return best;
}

/**
 * Shortest cycle (ms) that keeps the stroke under `maxSpeed` (% of the full
 * stroke per second), given the used range in %.
 */
export function minCycleMs(p: Pattern, rangePct: number, maxSpeed: number): number {
  if (maxSpeed <= 0) return 0;
  return (maxSlope(p) * rangePct * 1000) / maxSpeed;
}

/* ------------------------------ Point generation ------------------------------ */

export interface BuildOptions {
  startMs: number; // stream time of the first point (the "beat")
  windowMs: number; // how long to keep generating
  cycleMs: number;
  minPct: number;
  maxPct: number;
}

/** Turns a pattern into timed HSP points (t in ms, x in 0..100). */
export function buildPoints(p: Pattern, o: BuildOptions): HspPoint[] {
  const f = makeEval(p.points, p.smooth);
  const cycles = Math.max(1, Math.ceil(o.windowMs / o.cycleMs));

  // Linear curves only need their corners; smooth ones are sampled.
  let xs: number[];
  if (p.smooth) {
    const perCycle = Math.max(8, Math.min(20, Math.floor(300 / cycles)));
    xs = Array.from({ length: perCycle }, (_, i) => i / perCycle);
  } else {
    xs = p.points.slice(0, -1).map((q) => q.x);
  }

  const out: HspPoint[] = [];
  const pos = (y: number) => Math.round(o.minPct + y * (o.maxPct - o.minPct)); // the API only takes whole numbers
  let last = -1;
  const push = (t: number, y: number) => {
    const tt = Math.round(t);
    if (tt <= last) return;
    last = tt;
    const x = pos(y);
    out.push({ t: tt, x });
  };

  for (let c = 0; c < cycles; c++) {
    for (const x of xs) {
      const t = o.startMs + (c + x) * o.cycleMs;
      if (t > o.startMs + o.windowMs + o.cycleMs) break;
      push(t, f(x));
    }
  }
  push(o.startMs + cycles * o.cycleMs, f(1)); // close the last cycle
  return out;
}
