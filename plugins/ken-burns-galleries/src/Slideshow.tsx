import { h, useState, useEffect, useRef, useMemo, useCallback } from "./react";
import { fetchGalleryImages, incrementImageO, setImageRating } from "./api";
import { FADE_MS } from "./constants";
import { galleryTitle } from "./helpers";
import { ActiveSlide, buildSlide, loadInfo } from "./kenburns";
import { Settings, settingsStore } from "./settings";
import { SettingsDialog, Tab } from "./SettingsDialog";
import { useGestures } from "./gestures";
import { ChampagneBar, HeartsMeter, OBurst, Toast, heartsText } from "./fx";
import { NextShow } from "./NextShow";
import { GetReady } from "./GetReady";
import { midiClock, useMidi } from "./music/midi";
import { musicSettings } from "./music/settings";
import { currentBpm, midiInCharge, secondsFor as musicSeconds, tapTempo } from "./music/tempo";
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

interface Meta { rating: number | null; o: number }
const EDGE_PX = 36; // mouse this close to the left/right edge = previous/next
const DWELL_MS = 700; // rest at the top/bottom edge this long to show the controls

export function Slideshow({ gallery, onClose }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Gallery>(gallery);
  const [images, setImages] = useState<SlideImage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const settings = settingsStore.use();
  const handyCfg = handySettings.use();
  const handyState = useHandyStatus();
  const [cur, setCur] = useState<ActiveSlide | null>(null);
  const [prev, setPrev] = useState<ActiveSlide | null>(null);
  const [paused, setPaused] = useState(false);
  const [uiVisible, setUiVisible] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [dialog, setDialog] = useState<Tab | null>(null);
  const [ended, setEnded] = useState(false);
  const [ready, setReady] = useState(false); // the "Get ready" page has been dismissed
  const music = musicSettings.use();
  const midi = useMidi();
  const [meta, setMeta] = useState<Record<string, Meta>>({});
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const [burst, setBurst] = useState(0);

  const curRef = useRef<ActiveSlide | null>(null);
  curRef.current = cur;
  const activeRef = useRef(active.id);
  const busy = useRef(false);
  const serial = useRef(0);
  const seen = useRef(new Set<string>());
  const hideTimer = useRef<number | undefined>(undefined);
  const dwellTimer = useRef<number | undefined>(undefined);
  const toastTimer = useRef<number | undefined>(undefined);
  const overBar = useRef(false);
  const armed = useRef(true);
  const lastEdge = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // --- Load the gallery (again when "next show" switches to another one) ----
  useEffect(() => {
    let cancelled = false;
    activeRef.current = active.id;
    seen.current.add(active.id);
    setImages(null); setError(null); setCur(null); setPrev(null);
    curRef.current = null;
    busy.current = false;
    setEnded(false); setMeta({}); setReady(false);
    handy.begin();
    fetchGalleryImages(active.id)
      .then((imgs) => {
        if (cancelled) return;
        if (!imgs.length) setError("This gallery has no images.");
        setMeta(Object.fromEntries(imgs.map((i) => [i.id, { rating: i.rating100, o: i.o_counter }])));
        setImages(imgs);
      })
      .catch((e) => !cancelled && setError(String(e?.message ?? e)));
    return () => {
      cancelled = true;
    };
  }, [active.id]);

  const order = useMemo(
    () => (images ? makeOrder(images.length, settings.shuffle) : []),
    [images, settings.shuffle]
  );

  // --- Slide switching ---------------------------------------------------
  const show = useCallback(
    async (pos: number) => {
      if (busy.current || !images || !order.length) return;
      busy.current = true;
      const forGallery = activeRef.current;
      try {
        const url = images[order[pos]].url;
        const faces = settingsStore.get().faceZoom;
        const info = await loadInfo(url, faces); // wait until decoded -> no flicker
        if (activeRef.current !== forGallery) return; // switched gallery meanwhile
        setPrev(curRef.current);
        const st = settingsStore.get();
        setCur(buildSlide(++serial.current, pos, order.length, url, info, st,
          (finishing) => musicSeconds(finishing, finishing ? st.finishing.duration : st.duration))); // the music can decide the time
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

  /** Next image; after the last one comes the "choose next show" screen. */
  const goNext = useCallback(() => {
    const n = order.length;
    const c = curRef.current;
    if (n && c && c.pos === n - 1 && settingsStore.get().endScreen) setEnded(true);
    else step(1);
  }, [order, step]);
  const goPrev = useCallback(() => step(-1), [step]);

  const started = ready || !settings.getReady;
  useEffect(() => {
    if (started && images && order.length && !curRef.current) show(0);
  }, [started, images, order, show]);

  // --- "o" and ratings -----------------------------------------------------
  const currentImage = (): SlideImage | null =>
    images && curRef.current && order.length ? images[order[curRef.current.pos]] : null;

  const say = (text: string, isError = false) => {
    setToast({ text, error: isError });
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), isError ? 4000 : 1800);
  };

  const addO = async () => {
    const img = currentImage();
    if (!img) return;
    setBurst((n: number) => n + 1); // celebrate right away, save in the background
    try {
      const n = await incrementImageO(img.id);
      setMeta((m: Record<string, Meta>) => ({ ...m, [img.id]: { rating: m[img.id]?.rating ?? null, o: n } }));
      say(`O registered (${n})`);
    } catch (e: any) {
      say("Could not save the o: " + String(e?.message ?? e), true);
    }
  };

  const rate = async (hearts: number) => {
    const img = currentImage();
    if (!img) return;
    const rating = hearts > 0 ? Math.min(5, hearts) * 20 : null;
    setMeta((m: Record<string, Meta>) => ({ ...m, [img.id]: { rating, o: m[img.id]?.o ?? 0 } }));
    say(rating ? heartsText(rating) : "Rating removed");
    try {
      await setImageRating(img.id, rating);
    } catch (e: any) {
      say("Could not save the rating: " + String(e?.message ?? e), true);
    }
  };

  // --- Controls: when they show up ------------------------------------------
  const poke = useCallback(() => {
    setUiVisible(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (overBar.current) poke();
      else setUiVisible(false);
    }, 2500);
  }, []);
  useEffect(() => () => {
    clearTimeout(hideTimer.current);
    clearTimeout(dwellTimer.current);
    clearTimeout(toastTimer.current);
  }, []);

  // --- Gestures: hold = o, circles = hearts, swipe = previous/next --------------
  const gestures = useGestures({
    enabled: settings.gestures && started && !!cur && dialog === null && !ended,
    holdMs: settings.oHoldSeconds * 1000,
    onO: addO,
    onRate: rate,
    onSwipe: (dir: 1 | -1) => (dir > 0 ? goNext() : goPrev()),
    onTap: () => (uiVisible ? setUiVisible(false) : poke()),
  });
  const gv = gestures.view;

  const timerHalted = !started || paused || dialog !== null || ended || gv.active;
  const handyHalted = !started || paused || dialog !== null || ended;
  const hudVisible = started && !ended && (uiVisible || pinned || paused || dialog !== null);
  // MIDI clock in charge + "lock to the beat": images change exactly on the beat
  const lockMode = music.enabled && music.source === "midi" && music.lock && midi.receiving;

  // Auto-advance (waits while you hold, draw, rate, or the dialog is open)
  useEffect(() => {
    if (!cur || timerHalted) return;
    if (order.length < 2 && !settings.endScreen) return;

    if (lockMode) {
      // count MIDI ticks (24 per beat); the timer is only a safety net if the clock dies mid-image
      const need = (cur.finishing ? music.finishBeats : music.beatsPerImage) * 24;
      let n = 0;
      const off = midiClock.onTick(() => {
        if (++n >= need) { off(); goNext(); }
      });
      const watchdog = window.setTimeout(() => { off(); goNext(); }, cur.seconds * 1500 + 500);
      return () => { off(); clearTimeout(watchdog); };
    }

    const t = window.setTimeout(() => goNext(), cur.seconds * 1000);
    return () => clearTimeout(t);
  }, [cur, timerHalted, order, goNext, settings.endScreen, lockMode, music.beatsPerImage, music.finishBeats]);

  useEffect(() => {
    if (!prev) return;
    const t = window.setTimeout(() => setPrev(null), FADE_MS + 150);
    return () => clearTimeout(t);
  }, [prev]);

  // --- Handy: every new slide is beat 1 of the curve ------------------------
  useEffect(() => () => {
    handy.pause();
  }, []);

  useEffect(() => {
    if (!cur) return;
    if (handyHalted || !handyCfg.enabled) {
      handy.pause();
      return;
    }
    // with a live MIDI clock the image can run a little long, so plan the strokes a little longer too
    handy.playSlide(cur.seconds * 1000 * (midiInCharge() ? 1.3 : 1), cur.serial, cur.finishing);
  }, [cur?.serial, handyHalted, handyCfg.enabled, gestures.endTick]);

  // --- Music: MIDI access, and Start/Stop from the DAW -----------------------
  useEffect(() => {
    if (music.enabled && music.source === "midi") midiClock.enable();
  }, [music.enabled, music.source]);
  useEffect(() => {
    if (!music.enabled || music.source !== "midi" || !music.transport) return;
    return midiClock.onTransport((t) => setPaused(t === "stop"));
  }, [music.enabled, music.source, music.transport]);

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

  // --- Keyboard ----------------------------------------------------------
  const DURATIONS = [3, 5, 8, 12, 20, 30];
  const act = useRef<any>({});
  act.current = { dialog, ended, started, goNext, goPrev, addO, rate, poke };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const a = act.current;
      if (e.key === "Escape") {
        if (a.dialog !== null) setDialog(null);
        else onCloseRef.current();
        return;
      }
      const el = e.target as HTMLElement;
      if (a.dialog !== null || a.ended || !a.started || e.ctrlKey || e.metaKey || e.altKey) return;
      if (["INPUT", "SELECT", "TEXTAREA", "CANVAS"].includes(el?.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === "arrowright") a.goNext();
      else if (k === "arrowleft") a.goPrev();
      else if (k === " ") { setPaused((p: boolean) => !p); e.preventDefault(); }
      else if (k === "o") a.addO();
      else if (/^[0-5]$/.test(k)) a.rate(Number(k));
      else if (k === "h") setPinned((p: boolean) => !p);
      else if (k === "s") setDialog("look");
      else if (k === "?") setDialog("keys");
      else if (k === "t") {
        if (midiInCharge()) say("The MIDI clock sets the tempo");
        else {
          const b = tapTempo();
          if (!musicSettings.get().enabled) musicSettings.patch({ enabled: true, source: "tap" }); // tapping turns tap tempo on
          say(b ? `${b} BPM` : "Tap again…");
        }
      }
      else if (k === "d") handySettings.patch({ enabled: !handySettings.get().enabled });
      else if (k === "+" || k === "=" || k === "-") {
        const cur = settingsStore.get().duration;
        const i = DURATIONS.indexOf(cur);
        const next = k === "-" ? DURATIONS[Math.max(0, (i < 0 ? 2 : i) - 1)] : DURATIONS[Math.min(DURATIONS.length - 1, (i < 0 ? 2 : i) + 1)];
        settingsStore.patch({ duration: next });
        say(`${next} s per image`);
      } else return;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // --- Mouse without a button: edge swipe and edge-dwell for the controls ----------
  const hover = (e: any) => {
    if (e.pointerType !== "mouse" || dialog !== null || ended) return;
    const W = window.innerWidth, H = window.innerHeight, x = e.clientX, y = e.clientY;
    const s = settingsStore.get();

    if (s.hud === "move") poke();
    else if (s.hud === "edges") {
      const atEdge = y < 40 || y > H - 40;
      if (atEdge && !dwellTimer.current) dwellTimer.current = window.setTimeout(() => { dwellTimer.current = undefined; poke(); }, DWELL_MS);
      else if (!atEdge && dwellTimer.current) { clearTimeout(dwellTimer.current); dwellTimer.current = undefined; }
    }

    if (s.edgeSwipe) {
      const now = Date.now();
      if (armed.current && now - lastEdge.current > 700) {
        if (x > W - EDGE_PX) { armed.current = false; lastEdge.current = now; goNext(); }
        else if (x < EDGE_PX) { armed.current = false; lastEdge.current = now; goPrev(); }
      }
      if (x > 140 && x < W - 140) armed.current = true; // must leave the edge before it fires again
    }
  };

  const toggleHandy = () => {
    if (!handyCfg.appId || !handyCfg.connectionKey) setDialog("handy");
    else handySettings.patch({ enabled: !handyCfg.enabled });
  };

  // --- Render ------------------------------------------------------------
  const slides = [prev, cur].filter(Boolean) as ActiveSlide[]; // keyed -> DOM of cur survives becoming prev
  const total = images?.length ?? 0;
  const img = images && cur && order.length ? images[order[cur.pos]] : null;
  const m = img ? meta[img.id] : undefined;
  const position = cur && order.length ? order[cur.pos] + 1 : 0;
  const handyDot = !handyCfg.enabled ? "off" : handyState.status;
  const dots: Record<string, string> = { off: "grey", connecting: "orange", ready: "green", playing: "green", error: "red" };

  const node = (
    <div
      ref={rootRef}
      className={"kbg-overlay" + (hudVisible ? " kbg-ui" : "") + (gv.active ? " kbg-dragging" : "") + (ended || !started ? " kbg-ended" : "")}
      onPointerDown={gestures.handlers.onPointerDown}
      onPointerMove={(e: any) => {
        if (!gestures.handlers.onPointerMove(e)) hover(e);
      }}
      onPointerUp={gestures.handlers.onPointerUp}
      onPointerCancel={gestures.handlers.onPointerCancel}
    >
      {slides.map((s) => (
        <SlideView key={s.serial} slide={s} leaving={!cur || s.serial !== cur.serial} settings={settings} paused={timerHalted} />
      ))}

      {started && !cur && !error && <div className="kbg-msg">Loading…</div>}
      {error && <div className="kbg-msg">{error}</div>}

      <OBurst serial={burst} slide={cur} />
      {gv.oProgress !== null && <ChampagneBar progress={gv.oProgress} done={gv.oDone} />}
      {gv.circling && <HeartsMeter revs={gv.revs} />}
      {toast && <Toast text={toast.text} error={toast.error} />}

      <div className="kbg-bar kbg-top" onPointerEnter={() => { overBar.current = true; }} onPointerLeave={() => { overBar.current = false; }}>
        <div className="kbg-title">{galleryTitle(active)}</div>
        {cur?.finishing && <div className="kbg-finish">Finishing</div>}
        <div className="kbg-imgmeta">
          <span className="kbg-hearts-row" title="Rate this image (keys 1-5)">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} className={"kbg-heartbtn" + ((m?.rating ?? 0) >= n * 20 ? " kbg-heartbtn-on" : "")}
                onClick={() => rate((m?.rating ?? 0) === n * 20 ? 0 : n)}>♥</button>
            ))}
          </span>
          <button className="kbg-obtn" title="Register an o (key O, or hold the mouse button)" onClick={() => addO()}>
            O{m && m.o > 0 ? ` ${m.o}` : ""}
          </button>
        </div>
        <div className="kbg-counter">{position} / {total}</div>
        <button className="kbg-btn" title="Close (Esc)" onClick={() => onClose()}>✕</button>
      </div>

      <div className="kbg-bar kbg-bottom" onPointerEnter={() => { overBar.current = true; }} onPointerLeave={() => { overBar.current = false; }}>
        <button className="kbg-btn" title="Previous (←)" onClick={() => goPrev()}>‹</button>
        <button className="kbg-btn" title="Play/Pause (Space)" onClick={() => setPaused((p: boolean) => !p)}>
          {paused ? "▶" : "❚❚"}
        </button>
        <button className="kbg-btn" title="Next (→)" onClick={() => goNext()}>›</button>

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
          title={handyState.message || `Handy: ${handyDot}` + (handyState.pattern && handyDot === "playing" ? ` (${handyState.pattern})` : "") + " (key D)"}
          onClick={toggleHandy}
        >
          <span className={"kbg-dot kbg-dot-" + dots[handyDot]} />
          Handy
        </button>
        {music.enabled && (
          <button className="kbg-btn kbg-btn-wide" title="Music tempo (tap it with T)" onClick={() => setDialog("music")}>
            <span className={"kbg-dot kbg-dot-" + (music.source === "midi" ? (midi.receiving ? "green" : "orange") : "green")} />
            ♪ {Math.round(currentBpm())}
          </button>
        )}
        <button className="kbg-btn" title="Settings (S) - keys: ?" onClick={() => setDialog("look")}>⚙</button>
      </div>

      {handyCfg.enabled && handyState.status === "error" && (
        <div className="kbg-handy-err" onClick={() => setDialog("handy")}>
          Handy: {handyState.message} (click for settings)
        </div>
      )}

      {!started && !error && (
        <GetReady key={active.id} gallery={active} images={images} seconds={settings.getReadySeconds} onStart={() => setReady(true)} />
      )}

      {ended && (
        <NextShow
          gallery={active}
          seen={seen.current}
          onPick={(g: Gallery) => setActive(g)}
          onReplay={() => {
            setEnded(false); setCur(null); setPrev(null);
            curRef.current = null;
            busy.current = false;
            handy.begin();
            show(0);
          }}
          onClose={() => onClose()}
        />
      )}

      {dialog !== null && <SettingsDialog initialTab={dialog} onClose={() => setDialog(null)} />}
    </div>
  );

  const portal = (window as any).PluginApi?.ReactDOM?.createPortal;
  return portal ? portal(node, document.body) : node;
}
