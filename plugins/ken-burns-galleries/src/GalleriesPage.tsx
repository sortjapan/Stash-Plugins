import { h, lib, useState, useEffect } from "./react";
import {
  fetchGalleries,
  fetchPerformer,
  fetchRecentGalleries,
  fetchRecentlyPlayedPerformers,
  fetchTopRatedGalleries,
} from "./api";
import { PerformerPicker } from "./PerformerPicker";
import { SettingsDialog } from "./SettingsDialog";
import { Slideshow } from "./Slideshow";
import { AppLink, GalleryCard, ROUTE, Section } from "./ui";
import type { Gallery, Performer } from "./types";

const errMsg = (e: any) => String(e?.message ?? e);
const performerUrl = (id: string) => `${ROUTE}?performer=${id}`;

interface ViewProps {
  onOpen: (g: Gallery) => void;
}

/* ------------------------------ Home view ------------------------------ */

interface PerformerRow {
  performer: Performer;
  galleries: Gallery[];
}

function HomeView({ onOpen }: ViewProps) {
  const [rows, setRows] = useState<PerformerRow[]>([]);
  const [topRated, setTopRated] = useState<Gallery[]>([]);
  const [recent, setRecent] = useState<Gallery[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Recently added is the core list: it drives the loading/error state.
    fetchRecentGalleries(60)
      .then((p) => setRecent(p.galleries))
      .catch((e) => setError(errMsg(e)));

    // The extras are best-effort: if they fail the page still works.
    fetchTopRatedGalleries(20).then(setTopRated).catch((e) => console.warn("[KBG] top rated:", e));

    fetchRecentlyPlayedPerformers(5)
      .then((performers) =>
        Promise.all(
          performers.map(async (performer) => ({
            performer,
            galleries: (await fetchGalleries({ perPage: 12, performerId: performer.id })).galleries,
          }))
        )
      )
      .then((r) => setRows(r.filter((x) => x.galleries.length)))
      .catch((e) => console.warn("[KBG] performers:", e));
  }, []);

  return (
    <div>
      <Section title="Performers">
        <PerformerPicker />
      </Section>

      {rows.map(({ performer, galleries }) => (
        <Section
          key={performer.id}
          title={performer.name}
          avatar={performer.image_path}
          viewAllTo={performerUrl(performer.id)}
        >
          <div className="kbg-row">
            {galleries.map((g) => <GalleryCard key={g.id} gallery={g} onOpen={onOpen} />)}
          </div>
        </Section>
      ))}

      {topRated.length > 0 && (
        <Section title="Highest rated galleries">
          <div className="kbg-row">
            {topRated.map((g) => <GalleryCard key={g.id} gallery={g} onOpen={onOpen} />)}
          </div>
        </Section>
      )}

      <Section title="Recently added galleries">
        {error && <p className="kbg-error">{error}</p>}
        {!recent && !error && <p>Loading…</p>}
        {recent && !recent.length && <p>No galleries found.</p>}
        <div className="kbg-grid">
          {recent?.map((g) => <GalleryCard key={g.id} gallery={g} onOpen={onOpen} />)}
        </div>
      </Section>
    </div>
  );
}

/* ---------------------------- Performer view ---------------------------- */

const PER_PAGE = 48;

function PerformerView({ id, onOpen }: ViewProps & { id: string }) {
  const [performer, setPerformer] = useState<Performer | null>(null);
  const [galleries, setGalleries] = useState<Gallery[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reset when switching performer
  useEffect(() => {
    setGalleries([]);
    setCount(0);
    setPage(1);
    setError(null);
    fetchPerformer(id).then(setPerformer).catch((e) => setError(errMsg(e)));
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchGalleries({ perPage: PER_PAGE, page, performerId: id })
      .then((r) => {
        if (cancelled) return;
        setCount(r.count);
        setGalleries((prev) => (page === 1 ? r.galleries : [...prev, ...r.galleries]));
      })
      .catch((e) => !cancelled && setError(errMsg(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id, page]);

  return (
    <div>
      <AppLink to={ROUTE} className="kbg-back">← All galleries</AppLink>
      <Section title={performer ? `${performer.name} (${count})` : "Loading…"} avatar={performer?.image_path}>
        {error && <p className="kbg-error">{error}</p>}
        <div className="kbg-grid">
          {galleries.map((g) => <GalleryCard key={g.id} gallery={g} onOpen={onOpen} />)}
        </div>
        {loading && <p>Loading…</p>}
        {!loading && galleries.length < count && (
          <button className="btn btn-secondary kbg-more" onClick={() => setPage((p) => p + 1)}>
            Load more
          </button>
        )}
      </Section>
    </div>
  );
}

/* --------------------------------- Page --------------------------------- */

export function GalleriesPage() {
  // Re-renders when the query string changes (e.g. clicking "View all")
  const location = lib.ReactRouterDOM?.useLocation?.();
  const search = location?.search ?? window.location.search;
  const performerId = new URLSearchParams(search).get("performer");

  const [open, setOpen] = useState<Gallery | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const portal = (window as any).PluginApi?.ReactDOM?.createPortal;
  const dialog = settingsOpen ? <SettingsDialog onClose={() => setSettingsOpen(false)} /> : null;

  return (
    <div className="kbg-page">
      <button className="btn btn-secondary btn-sm kbg-settings-btn" onClick={() => setSettingsOpen(true)}>
        ⚙ Slideshow &amp; Handy settings
      </button>
      {performerId ? (
        <PerformerView id={performerId} onOpen={setOpen} />
      ) : (
        <HomeView onOpen={setOpen} />
      )}
      {open && <Slideshow gallery={open} onClose={() => setOpen(null)} />}
      {dialog && (portal ? portal(dialog, document.body) : dialog)}
    </div>
  );
}
