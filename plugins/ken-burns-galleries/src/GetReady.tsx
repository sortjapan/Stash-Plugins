import { h, useState, useEffect, useRef } from "./react";
import { fetchGalleryPeople } from "./api";
import { countryInfo } from "./countries";
import { galleryTitle } from "./helpers";
import { firstName } from "./nextShow";
import type { Gallery, Performer, SlideImage } from "./types";

interface Props {
  gallery: Gallery;
  images: SlideImage[] | null; // null while the gallery is still loading
  seconds: number; // auto-start after this long; 0 = wait for a click / Enter
  onStart: () => void;
}

const joinNames = (names: string[]) =>
  names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " & " + names[names.length - 1];

/** The Y2K "Get ready" page shown before a gallery starts. */
export function GetReady({ gallery, images, seconds, onStart }: Props) {
  const [people, setPeople] = useState<Performer[] | null>(null);
  const [left, setLeft] = useState(seconds);
  const started = useRef(false);

  const start = () => {
    if (started.current || !images) return;
    started.current = true;
    onStart();
  };
  const startRef = useRef(start);
  startRef.current = start;

  useEffect(() => {
    let cancelled = false;
    fetchGalleryPeople(gallery.id)
      .then((p) => !cancelled && setPeople(p))
      .catch(() => !cancelled && setPeople([]));
    return () => {
      cancelled = true;
    };
  }, [gallery.id]);

  // Countdown starts when there is something to show
  useEffect(() => {
    if (!images || seconds <= 0) return;
    const t0 = performance.now();
    const id = window.setInterval(() => {
      const rest = seconds - (performance.now() - t0) / 1000;
      setLeft(Math.max(0, rest));
      if (rest <= 0) {
        clearInterval(id);
        startRef.current();
      }
    }, 200);
    return () => clearInterval(id);
  }, [images, seconds]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        startRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const lead = people?.[0];
  const names = (people ?? []).slice(0, 3).map((p) => firstName(p.name));
  const who = joinNames(names);
  const sameCountry = !!people && people.every((p) => (p.country ?? "") === (lead?.country ?? ""));
  const country = lead && sameCountry ? countryInfo(lead.country) : null;
  const title = galleryTitle(gallery);
  const photo = lead?.image_path || gallery.paths.cover;

  // first, middle and last image of the gallery
  const n = images?.length ?? 0;
  const picks = images
    ? [...new Set([0, Math.floor((n - 1) / 2), n - 1])].map((i, k, arr) => ({
        img: images[i],
        label: arr.length === 1 ? "THE SHOT" : k === 0 ? "OPENING" : k === arr.length - 1 ? "FINALE" : "MIDDLE",
        mid: arr.length === 3 && k === 1,
      }))
    : [];

  return (
    <div className="kbg-ready" onClick={() => start()}>
      <div className="kbg-ready-stars" />
      <div className="kbg-ready-blob kbg-ready-blob-a" />
      <div className="kbg-ready-blob kbg-ready-blob-b" />

      <div className="kbg-ready-inner">
        <div className="kbg-ready-kicker kbg-chrome">✦ GET READY ✦</div>

        <div className="kbg-ready-profile">
          <div className="kbg-ready-ring">
            <img src={photo} alt="" draggable={false} />
          </div>
          {country && (
            <div className="kbg-ready-country">
              {country.flag && <span>{country.flag}</span>} {country.label}
            </div>
          )}
        </div>

        <h1 className="kbg-ready-headline">
          {who && <span className="kbg-ready-who">{who}</span>}
          {who && country && <span className="kbg-ready-from"> from {country.label}</span>}
          {who && <span className="kbg-ready-in"> in </span>}
          <span className="kbg-ready-title kbg-chrome">{title}</span>
        </h1>

        <div className="kbg-ready-shots">
          {!images && <div className="kbg-ready-loading">Loading…</div>}
          {picks.map((p) => (
            <figure key={p.img.id} className={"kbg-ready-shot" + (p.mid ? " kbg-ready-shot-mid" : "")}>
              <img src={p.img.url} alt="" draggable={false} />
              <figcaption>{p.label}</figcaption>
            </figure>
          ))}
        </div>

        <div className="kbg-ready-go">
          <button className="kbg-ready-btn" disabled={!images} onClick={(e: any) => { e.stopPropagation(); start(); }}>
            BLAST OFF <span>▶</span>
          </button>
          {images && seconds > 0 && (
            <div className="kbg-ready-count">
              <div className="kbg-ready-bar"><div style={{ width: `${(1 - left / seconds) * 100}%` }} /></div>
              <span>starting in {Math.ceil(left)}</span>
            </div>
          )}
          {images && seconds <= 0 && <div className="kbg-ready-count"><span>press Enter or click to start</span></div>}
        </div>
      </div>
    </div>
  );
}
