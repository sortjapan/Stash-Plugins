export interface CrtSettings {
  enabled: boolean;
  hideInFullscreen: boolean; // dissolve the filter in fullscreen players/slideshows
  scanlines: number; // 0-100
  glow: number;
  vignette: number;
  mask: number; // RGB phosphor mask
  flicker: number;
  roll: number; // slow rolling bright bar
}

export type Tunable = Exclude<keyof CrtSettings, "enabled" | "hideInFullscreen">;

export const SLIDERS: { key: Tunable; label: string }[] = [
  { key: "scanlines", label: "Scanlines" },
  { key: "glow", label: "Glow" },
  { key: "mask", label: "RGB mask" },
  { key: "vignette", label: "Vignette" },
  { key: "flicker", label: "Flicker" },
  { key: "roll", label: "Rolling bar" },
];

export const PRESETS: Record<string, Pick<CrtSettings, Tunable>> = {
  Subtle: { scanlines: 30, glow: 25, mask: 10, vignette: 30, flicker: 0, roll: 0 },
  Classic: { scanlines: 60, glow: 40, mask: 25, vignette: 50, flicker: 25, roll: 30 },
  Heavy: { scanlines: 90, glow: 70, mask: 50, vignette: 80, flicker: 50, roll: 60 },
};

const KEY = "crt:settings";
const DEFAULTS: CrtSettings = { enabled: true, hideInFullscreen: true, ...PRESETS.Classic };

function load(): CrtSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { ...DEFAULTS };
}

let state = load();
const listeners = new Set<(s: CrtSettings) => void>();

export const get = () => state;

export function set(patch: Partial<CrtSettings>) {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l(state));
}

export function subscribe(fn: (s: CrtSettings) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
