import { useState, useRef, useEffect, useCallback } from "./react";

/** One full revolution per heart would be a lot of arm work; this is a bit gentler. */
export const REV_PER_HEART = 0.8;
export const heartsFor = (revs: number) => Math.min(5, Math.floor(revs / REV_PER_HEART));

/**
 * Counts how much a pointer path has turned. A circle turns 2π per lap no
 * matter where its centre is or how big it is; straight lines and wiggles
 * add up to about zero. Points closer than `minStep` are ignored (jitter).
 */
export class TurnTracker {
  private px = 0;
  private py = 0;
  private heading: number | null = null;
  turn = 0;

  constructor(private minStep = 14) {}

  reset(x: number, y: number) {
    this.px = x; this.py = y; this.heading = null; this.turn = 0;
  }

  push(x: number, y: number) {
    const dx = x - this.px, dy = y - this.py;
    if (Math.hypot(dx, dy) < this.minStep) return;
    const hd = Math.atan2(dy, dx);
    if (this.heading !== null) {
      let d = hd - this.heading;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      this.turn += d;
    }
    this.heading = hd;
    this.px = x; this.py = y;
  }

  get revolutions() {
    return Math.abs(this.turn) / (2 * Math.PI);
  }
}

export interface GestureView {
  active: boolean; // a finger/button is down (or just was): don't change the slide
  oProgress: number | null; // 0..1 while the "o" bar is filling
  oDone: boolean;
  revs: number; // laps drawn so far
  circling: boolean;
}

const IDLE: GestureView = { active: false, oProgress: null, oDone: false, revs: 0, circling: false };
const BAR_DELAY_MS = 350; // the bar only pops up after a moment, so a plain click does nothing
const MOVE_TO_CIRCLE_PX = 28; // moving further than this turns "hold" into "draw"
const COOLDOWN_MS = 500;

interface Opts {
  enabled: boolean;
  holdMs: number;
  onO: () => void;
  onRate: (hearts: number) => void;
  onSwipe: (dir: 1 | -1) => void;
  onTap: () => void;
}

interface Active {
  id: number;
  x0: number; y0: number; t0: number;
  type: string;
  mode: "pending" | "circle";
  oDone: boolean;
  tracker: TurnTracker;
}

/**
 * Mouse/touch gestures on one element:
 *  - hold still for `holdMs`: a bar fills, then an "o" is registered
 *  - draw circles: hearts fill the longer you keep going; releasing sets the rating
 *  - short horizontal drag: previous / next
 *  - tap (touch only): onTap
 */
export function useGestures(opts: Opts) {
  const [view, setView] = useState<GestureView>(IDLE);
  const [endTick, setEndTick] = useState(0);
  const o = useRef(opts);
  o.current = opts;
  const g = useRef<Active | null>(null);
  const raf = useRef(0);
  const cool = useRef<number | undefined>(undefined);
  const last = useRef<GestureView>(IDLE);

  const publish = (v: GestureView) => {
    const p = last.current;
    if (p.active === v.active && p.oDone === v.oDone && p.circling === v.circling &&
        p.oProgress === v.oProgress && Math.abs(p.revs - v.revs) < 0.01) return;
    last.current = v;
    setView(v);
  };

  const loop = () => {
    const s = g.current;
    if (!s) return;
    if (s.mode === "pending") {
      const el = performance.now() - s.t0;
      if (el > BAR_DELAY_MS || s.oDone) {
        const p = Math.min(1, el / o.current.holdMs);
        if (p >= 1 && !s.oDone) {
          s.oDone = true;
          o.current.onO();
        }
        publish({ active: true, oProgress: p, oDone: s.oDone, revs: 0, circling: false });
      }
    }
    raf.current = requestAnimationFrame(loop);
  };

  useEffect(() => () => {
    cancelAnimationFrame(raf.current);
    clearTimeout(cool.current);
  }, []);

  const end = (e: any, cancelled: boolean) => {
    const s = g.current;
    if (!s || e.pointerId !== s.id) return;
    g.current = null;
    cancelAnimationFrame(raf.current);
    const dx = e.clientX - s.x0, dy = e.clientY - s.y0, dt = performance.now() - s.t0;

    if (!cancelled) {
      if (s.mode === "circle") {
        const hearts = heartsFor(s.tracker.revolutions);
        if (hearts >= 1) o.current.onRate(hearts);
      } else if (!s.oDone) {
        if (Math.abs(dx) > 70 && Math.abs(dy) < 90 && dt < 800) o.current.onSwipe(dx < 0 ? 1 : -1);
        else if (s.type !== "mouse" && Math.hypot(dx, dy) < 12 && dt < 300) o.current.onTap();
      }
    }

    // Keep the slide still for a moment so the result can be seen
    publish({ ...IDLE, active: true });
    clearTimeout(cool.current);
    cool.current = window.setTimeout(() => {
      publish(IDLE);
      setEndTick((n: number) => n + 1);
    }, COOLDOWN_MS);
  };

  const onPointerDown = useCallback((e: any) => {
    if (!o.current.enabled || g.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest?.(".kbg-bar, .kbg-dialog-back, .kbg-next, .kbg-handy-err")) return;
    clearTimeout(cool.current);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    g.current = {
      id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(),
      type: e.pointerType, mode: "pending", oDone: false, tracker: new TurnTracker(),
    };
    publish({ ...IDLE, active: true });
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(loop);
  }, []);

  /** Returns true while a gesture is in progress (so the caller can skip hover handling). */
  const onPointerMove = useCallback((e: any): boolean => {
    const s = g.current;
    if (!s || e.pointerId !== s.id) return false;
    if (s.mode === "pending" && !s.oDone && Math.hypot(e.clientX - s.x0, e.clientY - s.y0) > MOVE_TO_CIRCLE_PX) {
      s.mode = "circle";
      s.tracker.reset(s.x0, s.y0);
      s.tracker.push(e.clientX, e.clientY);
    } else if (s.mode === "circle") {
      s.tracker.push(e.clientX, e.clientY);
    }
    if (s.mode === "circle") {
      publish({ active: true, oProgress: null, oDone: false, revs: s.tracker.revolutions, circling: true });
    }
    return true;
  }, []);

  return {
    view,
    endTick,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: any) => end(e, false),
      onPointerCancel: (e: any) => end(e, true),
    },
  };
}
