import { h, useRef, useEffect, useState } from "./react";
import { CurvePoint, Pattern, makeEval } from "./handy/curves";

const W = 560, H = 220, PAD = 16;
const X = (x: number) => PAD + x * (W - 2 * PAD);
const Y = (y: number) => H - PAD - y * (H - 2 * PAD);
const unX = (px: number) => (px - PAD) / (W - 2 * PAD);
const unY = (py: number) => (H - PAD - py) / (H - 2 * PAD);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const MIN_GAP = 0.015;

interface Props {
  pattern: Pattern;
  cycleMs: number; // preview speed
  onChange: (p: Pattern) => void;
}

/**
 * Edits one cycle of the stroke curve. Drag points; double-click empty space
 * to add one, double-click a point (or Alt+click) to remove it. The two end
 * points keep their x and always share the same height so the loop is seamless.
 */
export function CurveEditor({ pattern, cycleMs, onChange }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(pattern);
  latest.current = pattern;
  const drag = useRef<number | null>(null);
  const [hover, setHover] = useState(false);

  // Draw loop (also animates the preview dot)
  useEffect(() => {
    let raf = 0;
    const draw = (now: number) => {
      const c = canvas.current;
      if (c) {
        const ctx = c.getContext("2d")!;
        const p = latest.current;
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = "#17212a";
        ctx.fillRect(0, 0, W, H);

        ctx.strokeStyle = "rgba(255,255,255,.08)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i <= 4; i++) {
          ctx.moveTo(X(i / 4), Y(0)); ctx.lineTo(X(i / 4), Y(1));
          ctx.moveTo(X(0), Y(i / 4)); ctx.lineTo(X(1), Y(i / 4));
        }
        ctx.stroke();

        const f = makeEval(p.points, p.smooth);
        ctx.strokeStyle = "#4fc3f7";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 0; i <= 200; i++) {
          const x = i / 200;
          i ? ctx.lineTo(X(x), Y(f(x))) : ctx.moveTo(X(x), Y(f(x)));
        }
        ctx.stroke();

        // preview dot
        const ph = ((now % cycleMs) / cycleMs);
        ctx.strokeStyle = "rgba(255,255,255,.25)";
        ctx.beginPath(); ctx.moveTo(X(ph), Y(0)); ctx.lineTo(X(ph), Y(1)); ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.beginPath(); ctx.arc(X(ph), Y(f(ph)), 5, 0, Math.PI * 2); ctx.fill();

        // control points
        for (const q of p.points) {
          ctx.fillStyle = "#ffb74d";
          ctx.strokeStyle = "#000";
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(X(q.x), Y(q.y), 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [cycleMs]);

  const toLocal = (e: any) => {
    const r = canvas.current!.getBoundingClientRect();
    return { px: ((e.clientX - r.left) / r.width) * W, py: ((e.clientY - r.top) / r.height) * H };
  };

  const hit = (px: number, py: number): number => {
    const pts = latest.current.points;
    let best = -1, bd = 14 * 14;
    pts.forEach((q, i) => {
      const d = (X(q.x) - px) ** 2 + (Y(q.y) - py) ** 2;
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  };

  const emit = (points: CurvePoint[]) => onChange({ ...latest.current, points });

  const removeAt = (i: number) => {
    const pts = latest.current.points;
    if (i <= 0 || i >= pts.length - 1) return; // keep the ends
    emit(pts.filter((_, k) => k !== i));
  };

  const onDown = (e: any) => {
    const { px, py } = toLocal(e);
    const i = hit(px, py);
    if (i >= 0 && e.altKey) { removeAt(i); return; }
    if (i < 0) return;
    drag.current = i;
    canvas.current!.setPointerCapture(e.pointerId);
  };

  const onMove = (e: any) => {
    const i = drag.current;
    if (i === null) return;
    const { px, py } = toLocal(e);
    const pts = latest.current.points.map((q) => ({ ...q }));
    const y = clamp(unY(py), 0, 1);
    const last = pts.length - 1;
    if (i === 0 || i === last) {
      pts[0].y = y;
      pts[last].y = y; // seamless loop
    } else {
      pts[i].x = clamp(unX(px), pts[i - 1].x + MIN_GAP, pts[i + 1].x - MIN_GAP);
      pts[i].y = y;
    }
    emit(pts);
  };

  const onUp = () => { drag.current = null; };

  const onDouble = (e: any) => {
    const { px, py } = toLocal(e);
    const i = hit(px, py);
    if (i >= 0) { removeAt(i); return; }
    const x = clamp(unX(px), MIN_GAP, 1 - MIN_GAP);
    const pts = latest.current.points;
    if (pts.some((q) => Math.abs(q.x - x) < MIN_GAP)) return;
    emit([...pts, { x, y: clamp(unY(py), 0, 1) }].sort((a, b) => a.x - b.x));
  };

  return (
    <canvas
      ref={canvas}
      width={W}
      height={H}
      className="kbg-curve"
      style={{ cursor: hover ? "grab" : "crosshair" }}
      onPointerDown={onDown}
      onPointerMove={(e: any) => {
        onMove(e);
        if (drag.current === null) {
          const { px, py } = toLocal(e);
          setHover(hit(px, py) >= 0);
        }
      }}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onDoubleClick={onDouble}
      onContextMenu={(e: any) => e.preventDefault()}
    />
  );
}
