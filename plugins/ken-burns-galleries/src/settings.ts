import { createStore } from "./store";

export interface KbOrient {
  zoomMin: number; // 1 = no zoom
  zoomMax: number;
  pan: number; // % of the maximum pan that keeps the edges covered
  tilt: number; // max rotation in degrees
  fit: "auto" | "cover" | "contain";
}

export interface Settings {
  duration: number; // seconds per image
  effect: "kenburns" | "fade";
  shuffle: boolean;
  zoomOutChance: number; // % of slides that zoom out instead of in
  landscape: KbOrient;
  portrait: KbOrient;
  background: "black" | "color" | "blur";
  bgBrightness: number; // % for the colour background
  faceZoom: boolean;
  tiltChance: number; // % of slides that tilt at all
  oHoldSeconds: number; // hold the mouse button this long to register an "o"
  hud: "edges" | "move" | "keys"; // when the controls show up
  edgeSwipe: boolean; // move the mouse to the left/right edge = previous/next
  gestures: boolean; // hold = o, draw circles = hearts
  endScreen: boolean; // after the last image: pick the next show
  getReady: boolean; // show the "Get ready" page before a gallery starts
  getReadySeconds: number; // 0 = wait for a click
  finishing: {
    enabled: boolean;
    percent: number; // last N% of the gallery
    duration: number; // seconds per image while finishing
  };
}

export const DEFAULT_SETTINGS: Settings = {
  duration: 8,
  effect: "kenburns",
  shuffle: false,
  zoomOutChance: 50,
  landscape: { zoomMin: 1.05, zoomMax: 1.22, pan: 70, tilt: 0, fit: "auto" },
  portrait: { zoomMin: 1.0, zoomMax: 1.15, pan: 50, tilt: 0, fit: "auto" },
  background: "color",
  bgBrightness: 55,
  faceZoom: false,
  tiltChance: 60,
  oHoldSeconds: 5,
  hud: "edges",
  edgeSwipe: true,
  gestures: true,
  endScreen: true,
  getReady: true,
  getReadySeconds: 8,
  finishing: { enabled: false, percent: 15, duration: 5 },
};

export const settingsStore = createStore<Settings>("kbg:settings", DEFAULT_SETTINGS);
