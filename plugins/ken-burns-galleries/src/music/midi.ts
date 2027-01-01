import { useState, useEffect } from "../react";
import { musicSettings } from "./settings";

export const TICKS_PER_BEAT = 24; // MIDI clock sends 24 ticks per quarter note
const MAX_INTERVALS = 48; // about two beats of ticks are averaged
const CLOCK_TIMEOUT_MS = 1000; // no tick for this long = the clock has stopped

export type MidiStatus = "off" | "requesting" | "ready" | "denied" | "unsupported" | "error";
export interface MidiInput { id: string; name: string }
export type Transport = "start" | "continue" | "stop";

class MidiClock {
  status: MidiStatus = "off";
  message = "";
  inputs: MidiInput[] = [];
  bpm = 0;
  receiving = false; // clock ticks are arriving
  running = false; // the sender said Start/Continue (and not Stop since)

  private access: any = null;
  private current: any = null;
  private intervals: number[] = [];
  private lastTs = 0;
  private lastNotify = 0;
  private watchdog: number | undefined;
  private subs = new Set<() => void>();
  private tickSubs = new Set<() => void>();
  private transportSubs = new Set<(t: Transport) => void>();

  constructor() {
    const ok = typeof navigator !== "undefined" && typeof (navigator as any).requestMIDIAccess === "function";
    if (!ok) {
      this.status = "unsupported";
      this.message = "This browser cannot read MIDI here. Web MIDI needs Chrome, Edge or Firefox, and an https:// or localhost address (not plain http:// on your network). Tap tempo works everywhere.";
    }
  }

  get supported() { return this.status !== "unsupported"; }

  subscribe(fn: () => void) {
    this.subs.add(fn);
    return () => { this.subs.delete(fn); };
  }
  /** Called for every one of the 24 ticks per beat. Keep it cheap. */
  onTick(fn: () => void) {
    this.tickSubs.add(fn);
    return () => { this.tickSubs.delete(fn); };
  }
  onTransport(fn: (t: Transport) => void) {
    this.transportSubs.add(fn);
    return () => { this.transportSubs.delete(fn); };
  }

  private notify(force = false) {
    const now = Date.now();
    if (!force && now - this.lastNotify < 250) return; // the UI needs no update per tick
    this.lastNotify = now;
    this.subs.forEach((s) => s());
  }

  /** Asks the browser for MIDI access (may show a permission prompt). */
  async enable() {
    if (!this.supported || this.access || this.status === "requesting") return;
    this.status = "requesting";
    this.notify(true);
    try {
      this.access = await (navigator as any).requestMIDIAccess({ sysex: false });
      this.status = "ready";
      this.message = "";
      this.access.onstatechange = () => this.refreshInputs();
      this.refreshInputs();
      this.watchdog = window.setInterval(() => {
        if (this.receiving && performance.now() - this.lastTs > CLOCK_TIMEOUT_MS) {
          this.receiving = false;
          this.notify(true);
        }
      }, 400);
    } catch (e: any) {
      const denied = e?.name === "SecurityError" || e?.name === "NotAllowedError";
      this.status = denied ? "denied" : "error";
      this.message = denied ? "MIDI access was not allowed for this page." : String(e?.message ?? e);
    }
    this.notify(true);
  }

  private refreshInputs() {
    if (!this.access) return;
    this.inputs = [...this.access.inputs.values()].map((i: any) => ({ id: i.id, name: i.name || i.id }));
    const wanted = musicSettings.get().inputId;
    const pick = this.inputs.find((i) => i.id === wanted) ?? (this.inputs.length === 1 ? this.inputs[0] : undefined);
    if (pick) this.attach(pick.id);
    else this.detach();
    this.notify(true);
  }

  private detach() {
    if (this.current) this.current.onmidimessage = null;
    this.current = null;
  }

  private attach(id: string) {
    this.detach();
    const input = this.access?.inputs.get(id);
    if (!input) return;
    this.current = input;
    input.onmidimessage = (e: any) => this.feed(e.data, e.timeStamp);
    this.intervals = [];
    this.lastTs = 0;
  }

  select(id: string) {
    musicSettings.patch({ inputId: id });
    this.refreshInputs();
  }

  /** Handles one raw MIDI message. (Public so it can be tested without a device.) */
  feed(data: ArrayLike<number>, ts: number) {
    const status = data[0];
    if (status === 0xf8) this.clock(ts);
    else if (status === 0xfa) { this.running = true; this.emitTransport("start"); }
    else if (status === 0xfb) { this.running = true; this.emitTransport("continue"); }
    else if (status === 0xfc) { this.running = false; this.emitTransport("stop"); }
  }

  private emitTransport(t: Transport) {
    this.transportSubs.forEach((s) => s(t));
    this.notify(true);
  }

  private clock(ts: number) {
    if (this.lastTs && ts - this.lastTs < 500) {
      this.intervals.push(ts - this.lastTs);
      if (this.intervals.length > MAX_INTERVALS) this.intervals.shift();
    } else {
      this.intervals = []; // first tick, or the clock stopped for a while
    }
    this.lastTs = ts;
    const wasReceiving = this.receiving;
    this.receiving = true;

    if (this.intervals.length >= 12) {
      const sorted = [...this.intervals].sort((a, b) => a - b);
      const median = sorted[sorted.length >> 1]; // the median ignores the odd late tick
      const bpm = 60000 / (median * TICKS_PER_BEAT);
      this.bpm = this.bpm && Math.abs(this.bpm - bpm) < this.bpm * 0.25 ? this.bpm * 0.6 + bpm * 0.4 : bpm;
    }

    this.tickSubs.forEach((s) => s());
    this.notify(!wasReceiving);
  }
}

export const midiClock = new MidiClock();

/** Re-renders the component whenever the MIDI state changes (throttled). */
export function useMidi() {
  const [, force] = useState(0);
  useEffect(() => midiClock.subscribe(() => force((n: number) => n + 1)), []);
  return {
    supported: midiClock.supported,
    status: midiClock.status,
    message: midiClock.message,
    inputs: midiClock.inputs,
    bpm: midiClock.bpm,
    receiving: midiClock.receiving,
    running: midiClock.running,
  };
}
