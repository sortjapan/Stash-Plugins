import { h, useState, useEffect, useRef, useMemo, useCallback } from "./react";
import { fetchGalleryImages } from "./api";
import { FADE_MS } from "./constants";
import { galleryTitle } from "./helpers";
import { ActiveSlide, buildSlide, loadInfo } from "./kenburns";
import { Settings, settingsStore } from "./settings";
import { SettingsDialog, Tab } from "./SettingsDialog";
import { handy, useHandyStatus } from "./handy/controller";
import { handySettings } from "./handy/settings";
import type { Gallery, SlideImage } from "./types";

const DURATIONS = [3, 5, 8, 12, 20, 30];

function makeOrder(n: number, shuffle: boolean): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  if (shuffle) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  return order;
}

interface SlideViewProps {
  slide: ActiveSlide;
  leaving: boolean;
  settings: Settings;
  paused: boolean;
}

function SlideView({ slide, leaving, settings, paused }: SlideViewProps) {
  const kenburns = settings.effect === "kenburns";
  const { kb } = slide;
  const style: any = { objectFit: slide.fit };
  if (kenburns) {
    style["--x0"] = `${kb.x0}%`;
    style["--y0"] = `${kb.y0}%`;
    style["--x1"] = `${kb.x1}%`;
    style["--y1"] = `${kb.y1}%`;
    style["--s0"] = kb.s0;
    style["--s1"] = kb.s1;
    style["--r0"] = `${kb.r0}deg`;
    style["--r1"] = `${kb.r1}deg`;
    style.animationDuration = `${slide.seconds * 1000 + FADE_MS + 300}ms`;
    style.animationPlayState = paused ? "paused" : "running";
  }
  return (
    <div className={"kbg-slide " + (leaving ? "kbg-leave" : "kbg-enter")} style={{ background: slide.bg }}>
      {slide.blur && <img className="kbg-bgblur" src={slide.url} draggable={false} />}
      <img className={"kbg-img" + (kenburns ? " kbg-kb" : "")} src={slide.url} style={style} draggable={false} />
    </div>
  );
}

interface Props {
  gallery: Gallery;
  onClose: () => void;
}

export function Slideshow({ gallery, onClose }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [images, setImages] = useState<SlideImage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const settings = settingsStore.use();
  const handyCfg = handySettings.use();
  const handyState = useHandyStatus();
  const [cur, setCur] = useState<ActiveSlide | null>(null);
  const [prev, setPrev] = useState<ActiveSlide | null>(null);
  const [paused, setPaused] = useState(false);
  const [uiVisible, setUiVisible] = useState(true);
  const [dialog, setDialog] = useState<Tab | null>(null);

  const curRef = useRef<ActiveSlide | null>(null);
  curRef.current = cur;
  const busy = useRef(false);
  const serial = useRef(0);
  const hideTimer = useRef<number | undefined>(undefined);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const touchX = useRef<number | null>(null);

  // The slideshow stands still while the settings dialog is open.
  const halted = paused || dialog !== null;

  // --- Load images -------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    fetchGalleryImages(gallery.id)
      .then((imgs) => {
        if (cancelled) return;
        if (!imgs.length) setError("This gallery has no images.");
        setImages(imgs);
      })
      .catch((e) => !cancelled && setError(String(e?.message ?? e)));
    return () => {
      cancelled = true;
    };
  }, [gallery.id]);

  const order = useMemo(
    () => (images ? makeOrder(images.length, settings.shuffle) : []),
    [images, settings.shuffle]
  );

  // --- Slide switching ---------------------------------------------------
  const show = useCallback(
    async (pos: number) => {
      if (busy.current || !images || !order.length) return;
      busy.current = true;
      try {
        const url = images[order[pos]].url;
        const faces = settingsStore.get().faceZoom;
        const info = await loadInfo(url, faces); // wait until decoded -> no flicker
        setPrev(curRef.current);
        setCur(buildSlide(++serial.current, pos, order.length, url, info, settingsStore.get()));
        loadInfo(images[order[(pos + 1) % order.length]].url, faces); // warm up next
      } finally {
        busy.current = false;
      }
    },
    [images, order]
  );

  const step = useCallback(
    (delta: number) => {
      const n = order.length;
      if (!n) return;
      const base = curRef.current ? curRef.current.pos : 0;
      show((base + delta + n) % n);
    },
    [order, show]
  );

  useEffect(() => {
    if (images && order.length && !curRef.current) show(0);
  }, [images, order, show]);

  // Auto-advance
  useEffect(() => {
    if (!cur || halted || order.length < 2) return;
    const t = window.setTimeout(() => step(1), cur.seconds * 1000);
    return () => clearTimeout(t);
  }, [cur, halted, order, step]);

  useEffect(() => {
    if (!prev) return;
    const t = window.setTimeout(() => setPrev(null), FADE_MS + 150);
    return () => clearTimeout(t);
  }, [prev]);

  // --- Handy: every new slide is beat 1 of the curve ------------------------
  useEffect(() => {
    handy.begin();
    return () => {
      handy.pause();
    };
  }, []);

  useEffect(() => {
    if (!cur) return;
    if (halted || !handyCfg.enabled) {
      handy.pause();
      return;
    }
    handy.playSlide(cur.seconds * 1000, cur.serial, cur.finishing);
  }, [cur?.serial, halted, handyCfg.enabled]);

  // --- Fullscreen + wake lock -------------------------------------------
  useEffect(() => {
    rootRef.current?.requestFullscreen?.().catch(() => {});
    const onFs = () => {
      if (!document.fullscreenElement) onCloseRef.current();
    };
    document.addEventListener("fullscreenchange", onFs);
    let lock: any;
    (navigator as any).wakeLock?.request("screen").then((l: any) => (lock = l)).catch(() => {});
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      lock?.release?.();
    };
  }, []);

  // --- UI auto-hide ------------------------------------------------------
  const poke = useCallback(() => {
    setUiVisible(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setUiVisible(false), 2500);
  }, []);
  useEffect(() => {
    poke();
    return () => clearTimeout(hideTimer.current);
  }, [poke]);

  // --- Keyboard ----------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Esc closes the dialog first, then the slideshow
        if (dialog !== null) setDialog(null);
        else onCloseRef.current();
        return;
      }
      const el = e.target as HTMLElement;
      if (dialog !== null || ["INPUT", "SELECT", "TEXTAREA", "CANVAS"].includes(el?.tagName)) return;
      switch (e.key) {
        case "ArrowRight": step(1); break;
        case "ArrowLeft": step(-1); break;
        case " ": setPaused((p) => !p); e.preventDefault(); break;
        default: return;
      }
      poke();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, poke, dialog]);

  const toggleHandy = () => {
    if (!handyCfg.appId || !handyCfg.connectionKey) setDialog("handy");
    else handySettings.patch({ enabled: !handyCfg.enabled });
  };

  // --- Render ------------------------------------------------------------
  const slides = [prev, cur].filter(Boolean) as ActiveSlide[]; // keyed -> DOM of cur survives becoming prev
  const total = images?.length ?? 0;
  const position = cur && order.length ? order[cur.pos] + 1 : 0;
  const handyDot = !handyCfg.enabled ? "off" : handyState.status;

  const node = (
    <div
      ref={rootRef}
      className={"kbg-overlay" + (uiVisible || halted ? " kbg-ui" : "")}
      onMouseMove={poke}
      onTouchStart={(e: any) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e: any) => {
        const start = touchX.current;
        touchX.current = null;
        if (start == null || dialog !== null) return;
        const dx = e.changedTouches[0].clientX - start;
        if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
        else poke();
      }}
    >
      {slides.map((s) => (
        <SlideView key={s.serial} slide={s} leaving={!cur || s.serial !== cur.serial} settings={settings} paused={halted} />
      ))}

      {!cur && !error && <div className="kbg-msg">Loading…</div>}
      {error && <div className="kbg-msg">{error}</div>}

      <div className="kbg-bar kbg-top">
        <div className="kbg-title">{galleryTitle(gallery)}</div>
        {cur?.finishing && <div className="kbg-finish">Finishing</div>}
        <div className="kbg-counter">{position} / {total}</div>
        <button className="kbg-btn" title="Close (Esc)" onClick={() => onClose()}>✕</button>
      </div>

      <div className="kbg-bar kbg-bottom">
        <button className="kbg-btn" title="Previous (←)" onClick={() => step(-1)}>‹</button>
        <button className="kbg-btn" title="Play/Pause (Space)" onClick={() => setPaused((p) => !p)}>
          {paused ? "▶" : "❚❚"}
        </button>
        <button className="kbg-btn" title="Next (→)" onClick={() => step(1)}>›</button>

        <span className="kbg-spacer" />

        <label className="kbg-field">
          Delay
          <select value={settings.duration} onChange={(e: any) => settingsStore.patch({ duration: Number(e.target.value) })}>
            {DURATIONS.map((d) => <option key={d} value={d}>{d}s</option>)}
          </select>
        </label>
        <label className="kbg-field">
          <input type="checkbox" checked={settings.shuffle} onChange={(e: any) => settingsStore.patch({ shuffle: e.target.checked })} />
          Shuffle
        </label>
        <button
          className="kbg-btn kbg-btn-wide"
          title={handyState.message || `Handy: ${handyDot}` + (handyState.pattern && handyDot === "playing" ? ` (${handyState.pattern})` : "")}
          onClick={toggleHandy}
        >
          <span className={"kbg-dot kbg-dot-" + ({ off: "grey", connecting: "orange", ready: "green", playing: "green", error: "red" } as any)[handyDot]} />
          Handy
        </button>
        <button className="kbg-btn" title="Settings" onClick={() => setDialog("look")}>⚙</button>
      </div>

      {handyCfg.enabled && handyState.status === "error" && (
        <div className="kbg-handy-err" onClick={() => setDialog("handy")}>
          Handy: {handyState.message} (click for settings)
        </div>
      )}

      {dialog !== null && <SettingsDialog initialTab={dialog} onClose={() => setDialog(null)} />}
    </div>
  );

  const portal = (window as any).PluginApi?.ReactDOM?.createPortal;
  return portal ? portal(node, document.body) : node;
}
