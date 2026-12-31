import { useState, useEffect } from "../react";
import { FADE_MS } from "../constants";
import { HandyApi } from "./api";
import { buildPoints, minCycleMs, makePattern, Pattern } from "./curves";
import { HandySettings, handySettings } from "./settings";

export type HandyStatus = "off" | "connecting" | "ready" | "playing" | "error";

/**
 * Drives a Handy over the cloud API (HSP streaming). Every slide change is
 * "beat 1" of the chosen curve; the curve then repeats `cyclesPerSlide` times.
 * Points are only ever scheduled for about one slide ahead, so if this page
 * dies the device runs out of points and holds still.
 */
class HandyController {
  status: HandyStatus = "off";
  message = "";
  pattern = "";

  private api: HandyApi | null = null;
  private sig = "";
  private t0 = 0;
  private session = false;
  private tail = 0;
  private counter = 0;
  private lastSerial = -1;
  private failures = 0;
  private pickIdx = -1;
  private chain: Promise<unknown> = Promise.resolve();
  private testTimer: number | undefined;
  private listeners = new Set<() => void>();

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  private set(status: HandyStatus, message = "") {
    this.status = status;
    this.message = message;
    this.listeners.forEach((l) => l());
  }

  private enqueue(fn: () => Promise<void>) {
    this.chain = this.chain.then(fn).catch((e) => this.fail(e));
    return this.chain;
  }

  private fail(e: any) {
    this.session = false;
    this.api?.hspStop().catch(() => {});
    this.set("error", String(e?.message ?? e));
  }

  private getApi(s: HandySettings): HandyApi {
    const sig = [s.apiBase, s.appId, s.connectionKey].join("|");
    if (!this.api || sig !== this.sig) {
      this.api = new HandyApi(s.apiBase, s.appId, s.connectionKey);
      this.sig = sig;
      this.session = false;
      if (this.status !== "error") this.set("off");
    }
    return this.api;
  }

  /** Call when a slideshow starts. */
  begin() {
    this.failures = 0;
    this.counter = 0;
    this.lastSerial = -1;
    this.pickIdx = -1;
  }

  private async connectInner() {
    const s = handySettings.get();
    if (!s.appId || !s.connectionKey) throw new Error("Enter the Application ID and Connection key first.");
    const api = this.getApi(s);
    this.set("connecting");
    if (!(await api.connected())) throw new Error("The Handy is not connected - check the connection key and that it is online.");
    await api.syncClock();
    try { await api.clockSync(); } catch { /* optional */ }
    this.set("ready");
  }

  /** Checks the key and the device (used by the "Connect" button). */
  connect() {
    this.failures = 0;
    return this.enqueue(() => this.connectInner());
  }

  private choosePattern(s: HandySettings): Pattern {
    const list = s.patterns.length ? s.patterns : [makePattern()];
    const every = Math.max(1, s.every);
    if (s.mode === "sequence") {
      this.pickIdx = Math.floor(this.counter / every) % list.length;
    } else if (s.mode === "random") {
      if (this.pickIdx < 0 || this.counter % every === 0) {
        let n = Math.floor(Math.random() * list.length);
        if (list.length > 1 && n === this.pickIdx) n = (n + 1) % list.length;
        this.pickIdx = n;
      }
    } else {
      return list.find((p) => p.id === s.activeId) ?? list[0];
    }
    return list[this.pickIdx % list.length];
  }

  /**
   * Every slide starts a fresh HSP session: setup -> add points -> play. Stream
   * time 0 is scheduled `lead` ms from now, so beat 1 of the curve lands just
   * after the picture changes no matter how long the requests take (as long as
   * they finish within `lead`).
   */
  private async plan(durationMs: number, pattern: Pattern, cycles: number) {
    const s = handySettings.get();
    const api = this.getApi(s);

    await api.hspSetup();
    const lead = Math.max(s.latencyMs, 700);
    this.t0 = api.serverNow() + lead;
    this.tail = 0;
    this.session = true;

    const range = Math.max(1, s.rangeMax - s.rangeMin);
    const requested = durationMs / Math.max(1, cycles);
    const cycleMs = Math.max(requested, minCycleMs(pattern, range, s.maxSpeed), 250);

    const pts = buildPoints(pattern, {
      startMs: 50,
      windowMs: durationMs + FADE_MS + 1000,
      cycleMs,
      minPct: s.rangeMin,
      maxPct: s.rangeMax,
    });
    for (let i = 0; i < pts.length; i += 100) {
      const chunk = pts.slice(i, i + 100);
      this.tail += chunk.length;
      await api.hspAdd(chunk, this.tail - 1, i === 0);
    }
    await api.hspPlay(0, this.t0);

    this.pattern = pattern.name;
    this.set("playing");
  }

  /** Call once per shown slide (and again if its duration changes). */
  playSlide(durationMs: number, serial: number, finishing = false) {
    return this.enqueue(async () => {
      const s = handySettings.get();
      if (!s.enabled) return;
      if (this.status === "error" && this.failures >= 3) return; // gave up; "Connect / test" tries again
      try {
        if (this.status === "off" || this.status === "connecting" || this.status === "error") {
          await this.connectInner();
        }
        if (serial !== this.lastSerial) {
          this.lastSerial = serial;
          this.counter++;
        }
        const finish = finishing ? s.patterns.find((p) => p.id === s.finishPatternId) : undefined;
        if (finish) {
          await this.plan(durationMs, finish, s.finishCycles > 0 ? s.finishCycles : s.cyclesPerSlide);
        } else {
          await this.plan(durationMs, this.choosePattern(s), s.cyclesPerSlide);
        }
        this.failures = 0;
      } catch (e) {
        this.failures++;
        throw e;
      }
    });
  }

  /** Plays one pattern for a few seconds (the "Test" button). */
  test(pattern: Pattern, ms = 8000) {
    window.clearTimeout(this.testTimer);
    return this.enqueue(async () => {
      if (this.status === "off" || this.status === "connecting" || this.status === "error") {
        this.set("off");
        await this.connectInner();
      }
      await this.plan(ms, pattern, handySettings.get().cyclesPerSlide);
      this.testTimer = window.setTimeout(() => this.pause(), ms + 500);
    });
  }

  /** Stops the stroke (but keeps the connection). */
  pause() {
    window.clearTimeout(this.testTimer);
    if (!this.session) return Promise.resolve();
    return this.enqueue(async () => {
      this.session = false;
      try { await this.api?.hspStop(); } catch { /* the device runs dry on its own */ }
      if (this.status === "playing") this.set("ready");
    });
  }

  /** Panic: stops right now (not queued behind other requests) and switches the Handy off. */
  panic() {
    window.clearTimeout(this.testTimer);
    this.session = false;
    handySettings.patch({ enabled: false });
    this.api?.hspStop().catch(() => {});
    if (this.status !== "error") this.set("ready");
  }

  /** Walks through the API calls one by one and reports what each answered. */
  async diagnose(): Promise<string[]> {
    const s = handySettings.get();
    if (!s.connectionKey) return ["No connection key entered."];
    const out = [
      `API address: ${s.apiBase}`,
      `Application ID: ${s.appId ? `entered (${s.appId.length} characters)` : "MISSING"}`,
    ];
    const api = this.getApi(s);
    const steps: [string, string, unknown?][] = [
      ["GET", "/connected"],
      ["GET", "/info"],
      ["GET", "/mode"],
      ["PUT", "/hsp/setup", {}],
      ["GET", "/hsp/state"],
      ["PUT", "/hsp/stop"],
    ];
    for (const [method, path, body] of steps) {
      const r = await api.call(method, path, body);
      out.push(`${method} ${path} -> ${r.status}${r.text ? "  " + r.text.slice(0, 240) : ""}`);
    }
    this.session = false;
    return out;
  }

  /** Best-effort stop when the tab is closed. */
  stopOnUnload() {
    if (this.session) this.api?.hspStop(true).catch(() => {});
  }
}

export const handy = new HandyController();

window.addEventListener("pagehide", () => handy.stopOnUnload());

export function useHandyStatus() {
  const [, force] = useState(0);
  useEffect(() => handy.subscribe(() => force((n: number) => n + 1)), []);
  return { status: handy.status, message: handy.message, pattern: handy.pattern };
}
