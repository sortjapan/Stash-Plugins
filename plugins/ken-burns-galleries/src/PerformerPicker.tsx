import { h, useState, useEffect, useRef, useCallback } from "./react";
import { PICKER_SORTS, fetchPickerPerformers, newCursor } from "./api";
import { AppLink, ROUTE } from "./ui";
import type { Performer } from "./types";

const PREF_KEY = "kbg:picker";
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

function loadPrefs(): { sortId: string; hideMale: boolean } {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || "{}");
    return { sortId: PICKER_SORTS.some((s) => s.id === p.sortId) ? p.sortId : PICKER_SORTS[0].id, hideMale: !!p.hideMale };
  } catch {
    return { sortId: PICKER_SORTS[0].id, hideMale: false };
  }
}

/** 10 performers in view (5 × 2), more load as you scroll. */
export function PerformerPicker() {
  const initial = useRef(loadPrefs()).current;
  const [sortId, setSortId] = useState(initial.sortId);
  const [hideMale, setHideMale] = useState(initial.hideMale);
  const [items, setItems] = useState<Performer[]>([]);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cursor = useRef(newCursor());
  const generation = useRef(0);
  const busy = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const loadMore = useCallback(async () => {
    if (busy.current || cursor.current.done) return;
    busy.current = true;
    const gen = generation.current;
    try {
      const batch = await fetchPickerPerformers(sortId, hideMale, cursor.current);
      if (gen !== generation.current) return;
      setItems((prev: Performer[]) => [...prev, ...batch]);
      setDone(cursor.current.done);
      setError(null);
    } catch (e: any) {
      if (gen === generation.current) {
        setError(String(e?.message ?? e));
        setDone(true);
      }
    } finally {
      busy.current = false;
    }
  }, [sortId, hideMale]);

  // New sort/filter: start over
  useEffect(() => {
    generation.current++;
    busy.current = false;
    cursor.current = newCursor();
    setItems([]);
    setDone(false);
    setError(null);
    try { localStorage.setItem(PREF_KEY, JSON.stringify({ sortId, hideMale })); } catch { /* ignore */ }
    loadMore();
  }, [sortId, hideMale]);

  // Infinite scroll: load more whenever the bottom marker comes into view
  useEffect(() => {
    const el = sentinel.current;
    if (!el || done || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) loadMore(); },
      { root: scroller.current, rootMargin: "120px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore, items.length, done]);

  return (
    <div className="kbg-picker">
      <div className="kbg-perf-scroll" ref={scroller}>
        <div className="kbg-perf-grid">
          {items.map((p) => (
            <AppLink key={p.id} to={`${ROUTE}?performer=${p.id}`} className="kbg-perf">
              <img src={p.image_path ?? ""} alt="" loading="lazy" />
              <span>{firstName(p.name)}</span>
            </AppLink>
          ))}
        </div>
        {!done && <div ref={sentinel} className="kbg-perf-more">Loading…</div>}
        {done && !items.length && !error && <p className="kbg-note">No performers with galleries found.</p>}
        {error && <p className="kbg-error">{error}</p>}
      </div>

      <div className="kbg-picker-controls">
        <label>
          Sort by
          <select value={sortId} onChange={(e: any) => setSortId(e.target.value)}>
            {PICKER_SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label>
          Show
          <select value={hideMale ? "nomen" : "all"} onChange={(e: any) => setHideMale(e.target.value === "nomen")}>
            <option value="all">Everyone</option>
            <option value="nomen">Hide men</option>
          </select>
        </label>
      </div>
    </div>
  );
}
