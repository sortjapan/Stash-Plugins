import type { HspPoint } from "./curves";

/** Minimal Handy API v3 client: just what HSP streaming needs. */
export class HandyApi {
  private offset = 0;

  constructor(private base: string, private appId: string, private key: string) {
    this.base = base.replace(/\/+$/, "");
  }

  private async req(path: string, method = "GET", body?: unknown, keepalive = false): Promise<any> {
    const headers: Record<string, string> = {
      "X-Connection-Key": this.key,
      Accept: "application/json",
    };
    if (this.appId) headers.Authorization = `Bearer ${this.appId}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const res = await fetch(this.base + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      keepalive,
    });
    let data: any = null;
    let text = "";
    try {
      text = await res.text();
      data = text ? JSON.parse(text) : null;
    } catch { /* not JSON */ }
    if (!res.ok || data?.error) {
      const e = data?.error;
      const detail = e ? `${e.name ?? "Error"}: ${e.message ?? e.code ?? ""}`.trim() : text.slice(0, 160);
      throw new Error(`${method} ${path} -> HTTP ${res.status}${detail ? " - " + detail : ""}`);
    }
    return data?.result ?? data;
  }

  /** Raw call for diagnostics: never throws, returns status and the start of the body. */
  async call(method: string, path: string, body?: unknown): Promise<{ status: number; text: string }> {
    try {
      const headers: Record<string, string> = { "X-Connection-Key": this.key, Accept: "application/json" };
      if (this.appId) headers.Authorization = `Bearer ${this.appId}`;
      if (body !== undefined) headers["Content-Type"] = "application/json";
      const res = await fetch(this.base + path, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, text: (await res.text()).replace(/\s+/g, " ") };
    } catch (e: any) {
      return { status: 0, text: "network error: " + String(e?.message ?? e) };
    }
  }

  async connected(): Promise<boolean> {
    const r = await this.req("/connected");
    return !!r?.connected;
  }

  /** Estimates the offset between this computer's clock and Handy's server clock. */
  async syncClock(samples = 6): Promise<void> {
    const found: { rtd: number; offset: number }[] = [];
    for (let i = 0; i < samples; i++) {
      const t0 = Date.now();
      const res = await fetch(this.base + "/servertime");
      const data = await res.json();
      const t1 = Date.now();
      if (typeof data?.server_time !== "number") continue;
      found.push({ rtd: t1 - t0, offset: data.server_time + (t1 - t0) / 2 - t1 });
    }
    if (!found.length) throw new Error("Could not read the Handy server time");
    found.sort((a, b) => a.rtd - b.rtd);
    const best = found.slice(0, Math.max(1, Math.ceil(found.length * 0.6)));
    this.offset = best.reduce((s, f) => s + f.offset, 0) / best.length;
  }

  serverNow(): number {
    return Math.round(Date.now() + this.offset);
  }

  clockSync() { return this.req("/hstp/clocksync?s=true"); }
  hspSetup() { return this.req("/hsp/setup", "PUT", {}); }

  hspAdd(points: HspPoint[], tailIndex: number, flush: boolean) {
    return this.req("/hsp/add", "PUT", { points, tail_point_stream_index: tailIndex, flush });
  }

  hspPlay(startTime: number, serverTime: number) {
    return this.req("/hsp/play", "PUT", {
      start_time: startTime,
      server_time: serverTime,
      pause_on_starving: false,
      loop: false,
    });
  }

  /** Stops the stroke. Falls back to pause if this API version has no /hsp/stop. */
  async hspStop(keepalive = false) {
    try {
      return await this.req("/hsp/stop", "PUT", undefined, keepalive);
    } catch (e: any) {
      if (String(e?.message).includes("HTTP 404")) return this.req("/hsp/pause", "PUT", undefined, keepalive);
      throw e;
    }
  }
}
