import { h, useState, useEffect, useRef } from "./react";
import { fetchNextOptions, firstName, NextOption } from "./nextShow";
import type { Gallery } from "./types";

interface Props {
  gallery: Gallery;
  seen: Set<string>;
  onPick: (g: Gallery) => void;
  onReplay: () => void;
  onClose: () => void;
}

/** "Choose next show": three suggestions shown with the middle image of each gallery. */
export function NextShow({ gallery, seen, onPick, onReplay, onClose }: Props) {
  const [options, setOptions] = useState<NextOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const optRef = useRef<NextOption[] | null>(null);
  optRef.current = options;

  useEffect(() => {
    let cancelled = false;
    fetchNextOptions(gallery, seen)
      .then((o) => !cancelled && setOptions(o))
      .catch((e) => !cancelled && setError(String(e?.message ?? e)));
    return () => {
      cancelled = true;
    };
  }, [gallery.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const i = ["1", "2", "3"].indexOf(e.key);
      if (i >= 0 && optRef.current?.[i]) onPick(optRef.current[i].gallery);
      else if (e.key.toLowerCase() === "r") onReplay();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPick, onReplay]);

  return (
    <div className="kbg-next">
      <h2>Choose next show</h2>

      {!options && !error && <p className="kbg-next-msg">Finding something good…</p>}
      {error && <p className="kbg-next-msg">Could not find suggestions: {error}</p>}
      {options && !options.length && <p className="kbg-next-msg">No other galleries found.</p>}

      <div className="kbg-next-grid">
        {options?.map((o, i) => (
          <button key={o.gallery.id} className="kbg-next-card" onClick={() => onPick(o.gallery)}>
            <img className="kbg-next-bg" src={o.image} alt="" draggable={false} />
            <div className="kbg-next-top">
              {o.performers.map((p) => (
                <div key={p.id} className="kbg-next-perf">
                  <img src={p.image_path ?? ""} alt="" draggable={false} />
                  <span>{firstName(p.name)}</span>
                </div>
              ))}
            </div>
            <div className="kbg-next-bottom">
              <div className="kbg-next-title">{o.title}</div>
              <div className="kbg-next-reason">({o.reason})</div>
            </div>
            <span className="kbg-next-key">{i + 1}</span>
          </button>
        ))}
      </div>

      <div className="kbg-next-actions">
        <button className="btn btn-secondary" onClick={onReplay}>↺ Replay (R)</button>
        <button className="btn btn-secondary" onClick={onClose}>Close (Esc)</button>
      </div>
    </div>
  );
}
