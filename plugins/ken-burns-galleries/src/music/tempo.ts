import { midiClock } from "./midi";
import { musicSettings } from "./settings";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The tempo in use right now: the MIDI clock while it is arriving, otherwise the tapped / manual one. */
export function currentBpm(): number {
  const s = musicSettings.get();
  if (s.source === "midi" && midiClock.receiving && midiClock.bpm > 0) return midiClock.bpm;
  return s.bpm;
}

export const midiInCharge = () => {
  const s = musicSettings.get();
  return s.enabled && s.source === "midi" && midiClock.receiving;
};

/** How long an image is shown when the music decides (falls back to `fallback` seconds when it doesn't). */
export function secondsFor(finishing: boolean, fallback: number): number {
  const s = musicSettings.get();
  if (!s.enabled) return fallback;
  const beats = finishing ? s.finishBeats : s.beatsPerImage;
  return clamp((beats * 60) / currentBpm(), 1, 120);
}

let taps: number[] = [];

/** Tap tempo: call on every tap. Returns the new BPM once there are two taps. */
export function tapTempo(now = performance.now()): number | null {
  if (taps.length && now - taps[taps.length - 1] > 2500) taps = []; // a pause starts a new count
  taps.push(now);
  taps = taps.slice(-7);
  if (taps.length < 2) return null;
  const avg = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
  const bpm = clamp(Math.round((60000 / avg) * 10) / 10, 30, 300);
  musicSettings.patch({ bpm });
  return bpm;
}
