import { createStore } from "../store";
import { makePattern, PRESETS, Pattern } from "./curves";

export interface HandySettings {
  enabled: boolean;
  appId: string; // Application ID (API key) from your Handy account
  connectionKey: string;
  apiBase: string;
  rangeMin: number; // % of the stroke that is used
  rangeMax: number;
  maxSpeed: number; // % of the full stroke per second
  cyclesPerSlide: number; // curve repeats per slide; the slide change is always beat 1
  latencyMs: number; // how far ahead of the visuals the device is scheduled
  mode: "fixed" | "random" | "sequence";
  every: number; // random/sequence: change pattern every N slides
  activeId: string;
  patterns: Pattern[];
  finishPatternId: string; // curve used while finishing ("" = just use the normal one)
  finishCycles: number; // strokes per image while finishing (0 = same as normal)
}

const firstPatterns = [0, 1, 3, 2].map((i) => makePattern(PRESETS[i]));

export const DEFAULT_HANDY: HandySettings = {
  enabled: false,
  appId: "",
  connectionKey: "",
  apiBase: "https://www.handyfeeling.com/api/handy-rest/v3",
  rangeMin: 20,
  rangeMax: 80,
  maxSpeed: 200,
  cyclesPerSlide: 4,
  latencyMs: 900,
  mode: "fixed",
  every: 10,
  activeId: firstPatterns[0].id,
  patterns: firstPatterns,
  finishPatternId: "",
  finishCycles: 0,
};

export const handySettings = createStore<HandySettings>("kbg:handy", DEFAULT_HANDY);
