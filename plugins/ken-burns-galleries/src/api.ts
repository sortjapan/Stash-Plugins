import type { Gallery, GalleryPage, Performer, SlideImage } from "./types";

export async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const url = new URL("graphql", document.baseURI).toString();
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GraphQL request failed (${res.status})`);
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(json.errors.map((e: { message: string }) => e.message).join("; "));
  }
  return json.data as T;
}

/* ------------------------------ Galleries ------------------------------ */

const FIND_GALLERIES = `
  query KbgGalleries($filter: FindFilterType, $gf: GalleryFilterType) {
    findGalleries(filter: $filter, gallery_filter: $gf) {
      count
      galleries {
        id
        title
        created_at
        image_count
        rating100
        paths { cover }
        files { path }
        folder { path }
      }
    }
  }
`;

interface GalleryQuery {
  perPage: number;
  page?: number;
  sort?: string;
  performerId?: string;
}

export async function fetchGalleries(q: GalleryQuery): Promise<GalleryPage> {
  const gf = q.performerId
    ? { performers: { value: [q.performerId], modifier: "INCLUDES" } }
    : undefined;
  const data = await gql<{ findGalleries: GalleryPage }>(FIND_GALLERIES, {
    filter: {
      per_page: q.perPage,
      page: q.page ?? 1,
      sort: q.sort ?? "created_at",
      direction: "DESC",
    },
    gf,
  });
  return data.findGalleries;
}

/** Newest galleries first. */
export const fetchRecentGalleries = (perPage = 60) =>
  fetchGalleries({ perPage, sort: "created_at" });

/** Best rated galleries first (unrated ones are dropped). */
export async function fetchTopRatedGalleries(perPage = 20): Promise<Gallery[]> {
  const page = await fetchGalleries({ perPage, sort: "rating" });
  return page.galleries.filter((g) => (g.rating100 ?? 0) > 0);
}

/* ------------------------------ Performers ----------------------------- */

const PLAYED_SCENES = `
  query KbgPlayedScenes($perPage: Int!) {
    findScenes(filter: { per_page: $perPage, sort: "last_played_at", direction: DESC }) {
      scenes {
        last_played_at
        performers { id name image_path gallery_count }
      }
    }
  }
`;

/**
 * The performers you watched most recently, newest first. Performers have no
 * "last played" of their own, so it is derived from the scenes' last_played_at.
 * Only performers that appear in at least one gallery are kept.
 */
export async function fetchRecentlyPlayedPerformers(limit = 5): Promise<Performer[]> {
  const data = await gql<{
    findScenes: { scenes: { last_played_at: string | null; performers: Performer[] }[] };
  }>(PLAYED_SCENES, { perPage: 200 });

  const seen = new Set<string>();
  const result: Performer[] = [];
  for (const scene of data.findScenes.scenes) {
    if (!scene.last_played_at) break; // sorted DESC: the rest were never played
    for (const p of scene.performers) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      if (p.gallery_count > 0) result.push(p);
      if (result.length >= limit) return result;
    }
  }
  return result;
}

export async function fetchPerformer(id: string): Promise<Performer | null> {
  const data = await gql<{ findPerformer: Performer | null }>(
    `query KbgPerformer($id: ID!) { findPerformer(id: $id) { id name image_path gallery_count } }`,
    { id }
  );
  return data.findPerformer;
}

/* ------------------------------ Slideshow ------------------------------ */

const GALLERY_IMAGES = `
  query KbgGalleryImages($id: ID!) {
    findImages(
      filter: { per_page: -1, sort: "path", direction: ASC }
      image_filter: { galleries: { value: [$id], modifier: INCLUDES_ALL } }
    ) {
      images { id rating100 o_counter paths { image } }
    }
  }
`;

export async function fetchGalleryImages(galleryId: string): Promise<SlideImage[]> {
  const data = await gql<{
    findImages: { images: { id: string; rating100: number | null; o_counter: number | null; paths: { image: string } }[] };
  }>(GALLERY_IMAGES, { id: galleryId });
  return data.findImages.images.map((i) => ({
    id: i.id,
    url: i.paths.image,
    rating100: i.rating100,
    o_counter: i.o_counter ?? 0,
  }));
}

/* --------------------------- Stash configuration --------------------------- */

/** The Handy connection key saved in Stash's own interface settings. */
export async function fetchStashHandyKey(): Promise<string> {
  const data = await gql<{ configuration: { interface: { handyKey: string | null } } }>(
    `query KbgHandyKey { configuration { interface { handyKey } } }`
  );
  return data.configuration.interface.handyKey ?? "";
}

/* ----------------------------- Performer picker ----------------------------- */

export interface PickerSort {
  id: string;
  label: string;
  /** "scenes": performers are collected from scenes in this order; "performers": server-side sort. */
  kind: "scenes" | "performers";
  sort: string;
  direction?: "ASC" | "DESC";
}

export const PICKER_SORTS: PickerSort[] = [
  { id: "newest_scene", label: "Newest scene", kind: "scenes", sort: "created_at" },
  { id: "recently_played", label: "Recently played", kind: "scenes", sort: "last_played_at" },
  { id: "o_counter", label: "Most O", kind: "performers", sort: "o_counter", direction: "DESC" },
  { id: "rating", label: "Highest rated", kind: "performers", sort: "rating", direction: "DESC" },
  { id: "youngest", label: "Youngest", kind: "performers", sort: "birthdate", direction: "DESC" },
  { id: "galleries", label: "Most galleries", kind: "performers", sort: "galleries_count", direction: "DESC" },
  { id: "name", label: "Name A–Z", kind: "performers", sort: "name", direction: "ASC" },
];

export interface PickerCursor { page: number; seen: Set<string>; done: boolean }
export const newCursor = (): PickerCursor => ({ page: 0, seen: new Set(), done: false });

const PERFORMER_FIELDS = "id name image_path gender gallery_count birthdate";
const BATCH = 40;

async function sceneBatch(sort: PickerSort, cur: PickerCursor): Promise<Performer[]> {
  cur.page++;
  const data = await gql<{
    findScenes: { scenes: { last_played_at: string | null; performers: Performer[] }[] };
  }>(
    `query KbgPickerScenes($filter: FindFilterType) {
       findScenes(filter: $filter) { scenes { last_played_at performers { ${PERFORMER_FIELDS} } } }
     }`,
    { filter: { per_page: BATCH, page: cur.page, sort: sort.sort, direction: "DESC" } }
  );
  const scenes = data.findScenes.scenes;
  if (scenes.length < BATCH) cur.done = true;
  const out: Performer[] = [];
  for (const sc of scenes) {
    if (sort.id === "recently_played" && !sc.last_played_at) { cur.done = true; break; } // never played
    out.push(...sc.performers);
  }
  return out;
}

async function performerBatch(sort: PickerSort, cur: PickerCursor): Promise<Performer[]> {
  cur.page++;
  const query = (withFilter: boolean) =>
    gql<{ findPerformers: { performers: Performer[] } }>(
      `query KbgPickerPerformers($filter: FindFilterType, $pf: PerformerFilterType) {
         findPerformers(filter: $filter, performer_filter: $pf) { performers { ${PERFORMER_FIELDS} } }
       }`,
      {
        filter: { per_page: BATCH, page: cur.page, sort: sort.sort, direction: sort.direction ?? "DESC" },
        pf: withFilter ? { gallery_count: { value: 0, modifier: "GREATER_THAN" } } : undefined,
      }
    );
  let data;
  try {
    data = await query(true);
  } catch {
    data = await query(false); // older Stash: filter client-side instead
  }
  const list = data.findPerformers.performers;
  if (list.length < BATCH) cur.done = true;
  return list;
}

/**
 * Next batch of performers for the picker: only people that appear in at
 * least one gallery, optionally without men.
 */
export async function fetchPickerPerformers(
  sortId: string,
  hideMale: boolean,
  cur: PickerCursor,
  want = 20
): Promise<Performer[]> {
  const sort = PICKER_SORTS.find((s) => s.id === sortId) ?? PICKER_SORTS[0];
  const out: Performer[] = [];
  let loops = 0;
  while (out.length < want && !cur.done && loops++ < 8) {
    const batch = sort.kind === "scenes" ? await sceneBatch(sort, cur) : await performerBatch(sort, cur);
    for (const p of batch) {
      if (cur.seen.has(p.id)) continue;
      cur.seen.add(p.id);
      if (p.gallery_count <= 0) continue;
      if (hideMale && p.gender === "MALE") continue;
      out.push(p);
    }
  }
  return out;
}

/* ------------------------------ Rating and "o" ------------------------------ */

/** Sets (or, with null, clears) the rating of one image. rating100: 20 = one heart. */
export async function setImageRating(id: string, rating100: number | null): Promise<void> {
  await gql(`mutation KbgRate($input: ImageUpdateInput!) { imageUpdate(input: $input) { id } }`, {
    input: { id, rating100 },
  });
}

/** Adds one "o" to an image and returns the new count. Tries the names used by different Stash versions. */
export async function incrementImageO(id: string): Promise<number> {
  try {
    const d = await gql<{ imageIncrementO: number }>(`mutation KbgO($id: ID!) { imageIncrementO(id: $id) }`, { id });
    return d.imageIncrementO;
  } catch (first) {
    try {
      const d = await gql<{ imageAddO: { count: number } }>(`mutation KbgO2($id: ID!) { imageAddO(id: $id) { count } }`, { id });
      return d.imageAddO.count;
    } catch {
      throw first;
    }
  }
}

/* ------------------------------- Get ready page ------------------------------- */

/** The performers of one gallery, with the fields the "Get ready" page shows. */
export async function fetchGalleryPeople(id: string): Promise<Performer[]> {
  const d = await gql<{ findGallery: { performers: Performer[] } | null }>(
    `query KbgPeople($id: ID!) { findGallery(id: $id) { performers { id name image_path gender country } } }`,
    { id }
  );
  return d.findGallery?.performers ?? [];
}
