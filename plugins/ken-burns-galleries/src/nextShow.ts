import { gql } from "./api";
import { galleryTitle } from "./helpers";
import type { Gallery, Performer } from "./types";

export type Category = "star" | "quantity" | "o_count" | "rated" | "similar" | "random";

export interface NextOption {
  gallery: Gallery;
  title: string; // "Red Desires with Sandy"
  image: string; // the middle image of the gallery
  performers: Performer[]; // the first three
  category: Category;
  reason: string;
}

/** Four phrasings per category. {name} {pos} (her/his/their) {n} {tag} {hearts} are filled in. */
export const PHRASES: Record<Category, string[]> = {
  star: [
    "The star of this gallery; {name} is up to even more shenanigans",
    "{name} is back for round two, and nobody is complaining",
    "Same leading star, brand new trouble: {name} just cannot stay out of the spotlight",
    "You just met {name}, and there is clearly more to see",
  ],
  quantity: [
    "{name} was chosen because of {pos} high quantity of {n} legendary hot galleries",
    "{name} has a shocking {n} galleries in your collection; commitment like that deserves a visit",
    "With {n} galleries to {pos} name, {name} is basically a recurring character",
    "{name} brings {n} galleries to the table, and this is only one of them",
  ],
  o_count: [
    "{name} was chosen because of {pos} high o-count of {n}; this must be true love",
    "{name} has racked up an o-count of {n}; the numbers do not lie",
    "An o-count of {n} says you and {name} have history",
    "An o-count of {n} for {name}; the chemistry is undeniable",
  ],
  rated: [
    "Rated {hearts} hearts by none other than you; excellent taste, as always",
    "This one carries {hearts} hearts on its resume, so the reviews are in",
    "A {hearts}-heart gallery; the critics (that is you) approve",
    "{hearts} hearts: clearly a fan favourite in this household",
  ],
  similar: [
    "Similar vibes: it shares the \u201c{tag}\u201d tag with what you just watched",
    "If you liked \u201c{tag}\u201d, this one is cut from the same cloth",
    "Same \u201c{tag}\u201d energy, different cast",
    "Tagged \u201c{tag}\u201d like your last show; call it a close cousin",
  ],
  random: [
    "Pure chance; the dice rolled and this is what you got",
    "No algorithm, no logic, just a wild card from the collection",
    "A random pick; sometimes fate has better taste than we do",
    "Chosen blindly from the pile; trust the universe",
  ],
};

const pickOne = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

export function shuffle<T>(a: T[]): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const possessive = (p?: Performer) => (p?.gender === "FEMALE" ? "her" : p?.gender === "MALE" ? "his" : "their");

export function fillPhrase(tpl: string, vars: Record<string, string | number>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return names.slice(0, -1).join(", ") + " & " + names[names.length - 1];
}

const DETAIL = `
  id title created_at image_count rating100
  paths { cover }
  files { path }
  folder { path }
  performers { id name image_path gender gallery_count o_counter }
  tags { id name }
`;

const POOL_QUERY = `
  query KbgNextPool($filter: FindFilterType, $gf: GalleryFilterType) {
    findGalleries(filter: $filter, gallery_filter: $gf) { galleries { ${DETAIL} } }
  }
`;

async function pool(gf: unknown): Promise<Gallery[]> {
  const run = (sort: string, perPage: number) =>
    gql<{ findGalleries: { galleries: Gallery[] } }>(POOL_QUERY, { filter: { per_page: perPage, sort }, gf });
  let list: Gallery[];
  try {
    list = (await run(`random_${Math.floor(Math.random() * 1e9)}`, 40)).findGalleries.galleries;
  } catch {
    list = shuffle((await run("created_at", 100)).findGalleries.galleries); // no random sort: shuffle here instead
  }
  return list.filter((g) => g.image_count > 0);
}

async function middleImage(g: Gallery): Promise<string> {
  const page = Math.max(1, Math.ceil(g.image_count / 2));
  try {
    const d = await gql<{ findImages: { images: { paths: { image: string } }[] } }>(
      `query KbgMid($id: ID!, $page: Int!) {
         findImages(
           filter: { per_page: 1, page: $page, sort: "path", direction: ASC }
           image_filter: { galleries: { value: [$id], modifier: INCLUDES_ALL } }
         ) { images { paths { image } } }
       }`,
      { id: g.id, page }
    );
    return d.findImages.images[0]?.paths.image ?? g.paths.cover;
  } catch {
    return g.paths.cover;
  }
}

/**
 * Three suggestions for what to watch next: one with the same star, two that are
 * "similar" (shared tags or performers) or random. `seen` holds galleries that
 * were already shown in this session.
 */
export async function fetchNextOptions(current: Gallery, seen: Set<string>): Promise<NextOption[]> {
  const d = await gql<{ findGallery: Gallery | null }>(
    `query KbgNextCur($id: ID!) { findGallery(id: $id) { ${DETAIL} } }`,
    { id: current.id }
  );
  const cur = d.findGallery ?? current;
  const star = cur.performers?.[0];
  const tagIds = (cur.tags ?? []).map((t) => t.id);
  const perfIds = (cur.performers ?? []).map((p) => p.id);

  const [starPool, similarPool, anyPool] = await Promise.all([
    star ? pool({ performers: { value: [star.id], modifier: "INCLUDES" } }).catch(() => []) : Promise.resolve([] as Gallery[]),
    (tagIds.length
      ? pool({ tags: { value: tagIds, modifier: "INCLUDES" } })
      : perfIds.length
        ? pool({ performers: { value: perfIds, modifier: "INCLUDES" } })
        : Promise.resolve([] as Gallery[])
    ).catch(() => [] as Gallery[]),
    pool(undefined).catch(() => [] as Gallery[]),
  ]);

  const used = new Set<string>([current.id]);
  const take = (list: Gallery[], ok: (g: Gallery) => boolean = () => true, allowSeen = false): Gallery | undefined => {
    const c = shuffle(list).find((g) => !used.has(g.id) && (allowSeen || !seen.has(g.id)) && ok(g));
    if (c) used.add(c.id);
    return c;
  };
  const lead = (g: Gallery) => g.performers?.[0]?.id;

  let a: Gallery | undefined;
  let aIsStar = false;
  if (star) {
    a = take(starPool, (g) => !!g.performers?.some((p) => p.id === star.id)) ?? take(starPool, () => true, true);
    aIsStar = !!a;
  }
  a = a ?? take(similarPool) ?? take(anyPool);
  const b = take(similarPool) ?? take(anyPool) ?? take(similarPool, () => true, true) ?? take(anyPool, () => true, true);
  const c =
    take(similarPool, (g) => lead(g) !== lead(b ?? ({} as Gallery))) ??
    take(anyPool, (g) => lead(g) !== lead(b ?? ({} as Gallery))) ??
    take(similarPool) ?? take(anyPool) ?? take(anyPool, () => true, true);

  const picks = [a, b, c].filter((g): g is Gallery => !!g);
  const usedCats = new Set<Category>();
  if (aIsStar) usedCats.add("star");

  const options = await Promise.all(picks.map(async (g, i) => {
    const isStarPick = aIsStar && i === 0;
    const subject = isStarPick ? star : g.performers?.[0];
    const shared = (g.tags ?? []).filter((t) => tagIds.includes(t.id));

    let category: Category;
    if (isStarPick) {
      category = "star";
    } else {
      const eligible: Category[] = [];
      if (subject && (subject.o_counter ?? 0) >= 5) eligible.push("o_count");
      if (subject && subject.gallery_count >= 8) eligible.push("quantity");
      if ((g.rating100 ?? 0) >= 70) eligible.push("rated");
      if (shared.length) eligible.push("similar");
      eligible.push("random");
      category = eligible.find((e) => !usedCats.has(e)) ?? eligible[0];
    }
    usedCats.add(category);

    const reason = fillPhrase(pickOne(PHRASES[category]), {
      name: subject ? firstName(subject.name) : "This one",
      pos: possessive(subject),
      n: category === "o_count" ? subject?.o_counter ?? 0 : subject?.gallery_count ?? 0,
      tag: shared.length ? pickOne(shared).name : "",
      hearts: Math.round(((g.rating100 ?? 0) / 20) * 10) / 10,
    });

    const performers = (g.performers ?? []).slice(0, 3);
    const names = joinNames(performers.map((p) => firstName(p.name)));
    return {
      gallery: g,
      title: names ? `${galleryTitle(g)} with ${names}` : galleryTitle(g),
      image: await middleImage(g),
      performers,
      category,
      reason,
    } as NextOption;
  }));

  return shuffle(options);
}
