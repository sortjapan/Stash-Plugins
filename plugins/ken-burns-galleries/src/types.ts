export interface Gallery {
  id: string;
  title: string | null;
  created_at: string;
  image_count: number;
  rating100: number | null;
  paths: { cover: string };
  files: { path: string }[];
  folder: { path: string } | null;
  performers?: Performer[];
  tags?: { id: string; name: string }[];
}

export interface SlideImage {
  id: string;
  url: string;
  rating100: number | null;
  o_counter: number;
}

export interface Performer {
  id: string;
  name: string;
  image_path: string | null;
  gallery_count: number;
  gender?: string | null;
  o_counter?: number;
  country?: string | null;
  birthdate?: string | null;
}

export interface GalleryPage {
  count: number;
  galleries: Gallery[];
}
