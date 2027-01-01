import type { KbOrient, Settings } from "./settings";

export interface Dim { w: number; h: number }
type RGB = [number, number, number];
export interface EdgeColors { top: RGB; bottom: RGB; left: RGB; right: RGB }
export interface Focus { x: number; y: number } // 0..1 in image coordinates

export interface ImageInfo {
  dim: Dim | null;
  colors: EdgeColors | null;
  focus: Focus | null;
}

export interface Kb {
  s0: number; s1: number;
  x0: number; y0: number; x1: number; y1: number;
  r0: number; r1: number;
}

export interface ActiveSlide {
  serial: number; // unique per displayed slide, so looping gets fresh motion
  pos: number; // position in the play order
  url: string;
  fit: "cover" | "contain";
  kb: Kb;
  bg: string; // CSS background behind the image
  blur: boolean; // draw a blurred copy of the image behind it
  finishing: boolean; // in the last part of the gallery
  seconds: number; // how long this slide is shown
}

/* ------------------------------ Image analysis ------------------------------ */

export const faceDetectionAvailable = () => "FaceDetector" in window;

function sampleColors(img: HTMLImageElement): EdgeColors {
  const W = 32, H = 32;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  // Colourful pixels count more, so a grey wall doesn't beat a red dress.
  const region = (x0: number, y0: number, x1: number, y1: number): RGB => {
    let r = 0, g = 0, b = 0, ws = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * 4;
        const R = d[i], G = d[i + 1], B = d[i + 2];
        const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
        const w = 0.15 + (mx ? (mx - mn) / mx : 0);
        r += R * w; g += G * w; b += B * w; ws += w;
      }
    }
    return [r / ws, g / ws, b / ws];
  };
  return {
    top: region(0, 0, W, 8),
    bottom: region(0, H - 8, W, H),
    left: region(0, 0, 8, H),
    right: region(W - 8, 0, W, H),
  };
}

/** Experimental browser API (Chromium behind a flag). Returns the biggest face. */
async function detectFocus(img: HTMLImageElement): Promise<Focus | null> {
  const FD = (window as any).FaceDetector;
  if (!FD) return null;
  try {
    const faces = await new FD({ fastMode: true, maxDetectedFaces: 5 }).detect(img);
    if (!faces?.length) return null;
    const area = (f: any) => f.boundingBox.width * f.boundingBox.height;
    const f = faces.reduce((a: any, b: any) => (area(a) >= area(b) ? a : b));
    const bb = f.boundingBox;
    return {
      x: (bb.x + bb.width / 2) / img.naturalWidth,
      y: (bb.y + bb.height / 2) / img.naturalHeight,
    };
  } catch {
    return null;
  }
}

const cache = new Map<string, Promise<ImageInfo>>();

/** Loads + decodes an image and analyses it (size, edge colours, optional face). */
export function loadInfo(url: string, wantFocus: boolean): Promise<ImageInfo> {
  const key = url + (wantFocus ? "#f" : "");
  let p = cache.get(key);
  if (!p) {
    p = new Promise<ImageInfo>((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = async () => {
        let colors: EdgeColors | null = null;
        try { colors = sampleColors(img); } catch { /* tainted canvas etc. */ }
        const focus = wantFocus ? await detectFocus(img) : null;
        resolve({ dim: { w: img.naturalWidth, h: img.naturalHeight }, colors, focus });
      };
      img.onerror = () => resolve({ dim: null, colors: null, focus: null });
      img.src = url;
    });
    cache.set(key, p);
    if (cache.size > 40) cache.delete(cache.keys().next().value as string);
  }
  return p;
}

/* ------------------------------ Slide building ------------------------------ */

/** True for the last `percent`% of the play order (at least one image). */
export function isFinishing(pos: number, total: number, s: Settings): boolean {
  if (!s.finishing.enabled || total < 2) return false;
  const count = Math.max(1, Math.round((total * s.finishing.percent) / 100));
  return pos >= total - count;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function chooseFit(o: KbOrient, dim: Dim | null): "cover" | "contain" {
  if (o.fit !== "auto") return o.fit;
  if (!dim) return "contain";
  // Fill the screen when the image shape is close to the screen shape,
  // otherwise letterbox it so nothing important is cropped away.
  const ratio = dim.w / dim.h / (window.innerWidth / window.innerHeight);
  return ratio > 0.75 && ratio < 1.33 ? "cover" : "contain";
}

function backgroundFor(s: Settings, colors: EdgeColors | null, fit: string, dim: Dim | null): string {
  if (s.background !== "color" || !colors) return "#000";
  const k = s.bgBrightness / 100;
  const css = (c: RGB) => `rgb(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)})`;
  const sideBars = fit === "contain" && !!dim && dim.w / dim.h < window.innerWidth / window.innerHeight;
  return sideBars
    ? `linear-gradient(to right, ${css(colors.left)}, ${css(colors.right)})`
    : `linear-gradient(to bottom, ${css(colors.top)}, ${css(colors.bottom)})`;
}

function makeKb(o: KbOrient, fit: "cover" | "contain", zoomOutChance: number, tiltChance: number, dim: Dim | null, focus: Focus | null): Kb {
  const scrAspect = window.innerWidth / window.innerHeight;
  // Only some slides tilt, like only some zoom out
  const maxTilt = Math.random() * 100 < tiltChance ? o.tilt : 0;
  const tilt = (maxTilt * Math.PI) / 180;
  // Rotating a covering image exposes its corners, so zoom in a little more.
  const rf = fit === "cover" && maxTilt > 0
    ? Math.cos(tilt) + Math.sin(tilt) * Math.max(scrAspect, 1 / scrAspect)
    : 1;

  const lo = Math.max(1, o.zoomMin);
  const hi = Math.max(lo, o.zoomMax);
  const far = hi > lo ? rand(lo + (hi - lo) * 0.6, hi) : lo;
  const zoomIn = focus ? true : Math.random() * 100 >= zoomOutChance;
  const s0 = (zoomIn ? lo : far) * rf;
  const s1 = (zoomIn ? far : lo) * rf;

  const edge = (s: number) => ((s - 1) / 2) * 100; // max shift that keeps the edges covered
  const pan = (s: number) => edge(s) * (o.pan / 100);
  const r = () => rand(-1, 1);
  let x0 = r() * pan(s0), y0 = r() * pan(s0);
  let x1 = r() * pan(s1), y1 = r() * pan(s1);

  if (focus && dim) {
    // Zoom in until the face sits in the middle of the screen.
    const ia = dim.w / dim.h;
    let wFrac = 1, hFrac = 1;
    if (fit === "contain") {
      if (ia > scrAspect) hFrac = scrAspect / ia; else wFrac = ia / scrAspect;
    } else if (ia > scrAspect) wFrac = ia / scrAspect; else hFrac = scrAspect / ia;
    const dx = (focus.x - 0.5) * 100 * wFrac;
    const dy = (focus.y - 0.5) * 100 * hFrac;
    x1 = clamp(-s1 * dx, -edge(s1), edge(s1));
    y1 = clamp(-s1 * dy, -edge(s1), edge(s1));
    x0 *= 0.3;
    y0 *= 0.3;
  }

  const t = () => rand(-maxTilt, maxTilt);
  return { s0, s1, x0, y0, x1, y1, r0: t(), r1: t() };
}

export function buildSlide(
  serial: number, pos: number, total: number, url: string, info: ImageInfo, s: Settings,
  secondsFor?: (finishing: boolean) => number // lets the music decide the time
): ActiveSlide {
  const dim = info.dim;
  const o = dim && dim.h > dim.w ? s.portrait : s.landscape;
  const fit = chooseFit(o, dim);
  const focus = s.faceZoom ? info.focus : null;
  const finishing = isFinishing(pos, total, s);
  return {
    serial, pos, url, fit, finishing,
    seconds: secondsFor ? secondsFor(finishing) : finishing ? s.finishing.duration : s.duration,
    kb: makeKb(o, fit, s.zoomOutChance, s.tiltChance, dim, focus),
    bg: backgroundFor(s, info.colors, fit, dim),
    blur: s.background === "blur",
  };
}
