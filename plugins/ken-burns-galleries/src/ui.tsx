import { h, Fragment, lib } from "./react";
import { galleryTitle } from "./helpers";
import type { Gallery } from "./types";

export const ROUTE = "/plugin/ken-burns-galleries";

/** Client-side link when the router is available, plain anchor otherwise. */
export function AppLink(props: { to: string; className?: string; children?: any }) {
  const RouterLink = lib.ReactRouterDOM?.Link;
  return RouterLink ? (
    <RouterLink to={props.to} className={props.className}>{props.children}</RouterLink>
  ) : (
    <a href={props.to} className={props.className}>{props.children}</a>
  );
}

export function GalleryCard({ gallery: g, onOpen }: { gallery: Gallery; onOpen: (g: Gallery) => void }) {
  return (
    <button className="kbg-card" onClick={() => onOpen(g)}>
      <div className="kbg-thumb">
        <img src={g.paths.cover} loading="lazy" alt="" />
        <span className="kbg-badge">{g.image_count}</span>
        {g.rating100 ? <span className="kbg-rating">★ {(g.rating100 / 20).toFixed(1)}</span> : null}
      </div>
      <div className="kbg-card-title">{galleryTitle(g)}</div>
      <div className="kbg-card-date">{new Date(g.created_at).toLocaleDateString()}</div>
    </button>
  );
}

interface SectionProps {
  title: string;
  avatar?: string | null;
  viewAllTo?: string;
  children?: any;
}

/** A header (+ optional "View all") followed by its content. */
export function Section({ title, avatar, viewAllTo, children }: SectionProps) {
  return (
    <section className="kbg-section">
      <div className="kbg-section-head">
        {avatar ? <img className="kbg-avatar" src={avatar} alt="" /> : null}
        <h3>{title}</h3>
        {viewAllTo ? <AppLink to={viewAllTo} className="kbg-viewall">View all →</AppLink> : null}
      </div>
      {children}
    </section>
  );
}
