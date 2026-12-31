import type { Gallery } from "./types";

const base = (p?: string) => (p ? p.split(/[\\/]/).filter(Boolean).pop() : undefined);

export function galleryTitle(g: Gallery): string {
  return g.title || base(g.files[0]?.path) || base(g.folder?.path) || `Gallery ${g.id}`;
}
