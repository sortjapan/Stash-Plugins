import { h, useMemo } from "./react";
import { REV_PER_HEART } from "./gestures";
import type { ActiveSlide } from "./kenburns";

/** 0..5 hearts as text, e.g. ♥♥♥♡♡ */
export const heartsText = (rating100: number | null | undefined) => {
  const n = Math.round((rating100 ?? 0) / 20);
  return "♥".repeat(n) + "♡".repeat(5 - n);
};

/** The bar that fills with champagne while you hold the button. */
export function ChampagneBar({ progress, done }: { progress: number; done: boolean }) {
  const bubbles = useMemo(
    () => Array.from({ length: 16 }, () => ({
      x: Math.random() * 100,
      size: 3 + Math.random() * 5,
      delay: Math.random() * 1.6,
      dur: 0.9 + Math.random() * 1.1,
    })),
    []
  );
  return (
    <div className={"kbg-champ" + (done ? " kbg-champ-done" : "")}>
      <div className="kbg-champ-glass">
        <div className="kbg-champ-fill" style={{ width: `${progress * 100}%` }}>
          {bubbles.map((b, i) => (
            <span key={i} className="kbg-bubble"
              style={{ left: `${b.x}%`, width: b.size, height: b.size, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s` }} />
          ))}
          <span className="kbg-champ-foam" />
        </div>
      </div>
      <div className="kbg-champ-label">{done ? "O!" : "Keep holding…"}</div>
    </div>
  );
}

/** Five hearts that fill while you draw circles. */
export function HeartsMeter({ revs }: { revs: number }) {
  const x = revs / REV_PER_HEART;
  return (
    <div className="kbg-hearts">
      {[0, 1, 2, 3, 4].map((i) => {
        const f = Math.max(0, Math.min(1, x - i));
        return (
          <span key={i} className={"kbg-heart" + (f >= 1 ? " kbg-heart-full" : "")} style={{ ["--f" as any]: f }}>♥</span>
        );
      })}
    </div>
  );
}

/** Glow + zoom ("radial") blur over the current image when an "o" is registered. */
export function OBurst({ serial, slide }: { serial: number; slide: ActiveSlide | null }) {
  if (!serial) return null;
  return (
    <div key={serial} className="kbg-oburst">
      {slide && (
        <div className="kbg-oburst-zoom">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <img key={i} src={slide.url} draggable={false}
              style={{ objectFit: slide.fit, ["--i" as any]: i }} />
          ))}
        </div>
      )}
      <div className="kbg-oburst-glow" />
      <div className="kbg-oburst-ring" />
    </div>
  );
}

export function Toast({ text, error }: { text: string; error?: boolean }) {
  return <div className={"kbg-toast" + (error ? " kbg-toast-err" : "")}>{text}</div>;
}
