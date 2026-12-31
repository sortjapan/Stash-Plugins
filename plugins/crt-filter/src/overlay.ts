import { CrtSettings, get, subscribe } from "./store";

const LAYERS = ["glow", "mask", "scan", "vignette", "roll", "flicker"];
// Elements that cannot have children, so the overlay can't live inside them.
const NO_CHILDREN = ["VIDEO", "IFRAME", "IMG", "CANVAS"];

let root: HTMLDivElement;
let dissolved = false; // true while the filter is faded out for fullscreen
let lastHideSetting = true;

function apply(s: CrtSettings) {
  root.style.display = s.enabled ? "" : "none";
  const v = (n: number) => String(n / 100);
  root.style.setProperty("--crt-scan", v(s.scanlines));
  root.style.setProperty("--crt-glow", v(s.glow));
  root.style.setProperty("--crt-mask", v(s.mask));
  root.style.setProperty("--crt-vig", v(s.vignette));
  root.style.setProperty("--crt-flicker", v(s.flicker));
  root.style.setProperty("--crt-roll", v(s.roll));

  // Don't pay for a layer that is turned off (backdrop-filter is the costly one).
  const show = (name: string, on: boolean) => {
    const el = root.querySelector<HTMLElement>(".crt-" + name);
    if (el) el.style.display = on ? "" : "none";
  };
  show("glow", s.glow > 0);
  show("scan", s.scanlines > 0);
  show("mask", s.mask > 0);
  show("vignette", s.vignette > 0);
  show("roll", s.roll > 0);
  show("flicker", s.flicker > 0);

  // "Dissolve in fullscreen" toggled while already fullscreen
  if (s.hideInFullscreen !== lastHideSetting) {
    lastHideSetting = s.hideInFullscreen;
    onFullscreenChange();
  }
}

/** Fade the filter out ("out") or back in ("in"), driven by the --crt-fade variable. */
function dissolve(dir: "out" | "in") {
  root.classList.remove("crt-out", "crt-in", "crt-gone");
  void root.offsetWidth; // restart the animation
  root.classList.add(dir === "out" ? "crt-out" : "crt-in");
  dissolved = dir === "out";
}

function onFullscreenChange() {
  const fs = document.fullscreenElement;
  if (fs) {
    // Browsers only draw the fullscreen element and its children, so move in
    // there to be visible while we dissolve.
    const host = !NO_CHILDREN.includes(fs.tagName) ? fs : document.body;
    if (root.parentElement !== host) host.appendChild(root);
    if (get().hideInFullscreen) {
      if (!dissolved) dissolve("out");
    } else if (dissolved) {
      dissolve("in");
    }
  } else {
    if (root.parentElement !== document.body) document.body.appendChild(root);
    if (dissolved) dissolve("in");
  }
}

export function initOverlay() {
  root = document.createElement("div");
  root.id = "crt-root";
  root.setAttribute("aria-hidden", "true");
  for (const name of LAYERS) {
    const layer = document.createElement("div");
    layer.className = "crt-layer crt-" + name;
    root.appendChild(layer);
  }

  root.addEventListener("animationend", (e) => {
    if (e.target !== root) return; // ignore the layers' own animations
    if (root.classList.contains("crt-out")) {
      // Fully dissolved: stop rendering so video playback pays nothing for it.
      root.classList.remove("crt-out");
      root.classList.add("crt-gone");
    } else if (root.classList.contains("crt-in")) {
      root.classList.remove("crt-in");
    }
  });

  document.body.appendChild(root);
  lastHideSetting = get().hideInFullscreen;
  subscribe(apply);
  apply(get());
  document.addEventListener("fullscreenchange", onFullscreenChange);
}
