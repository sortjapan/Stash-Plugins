export interface Gallery {
  id: string;
  title: string | null;
  created_at: string;
  image_count: number;
  rating100: number | null;
  paths: { cover: string };
  files: { path: string }[];
  folder: { path: string } | null;
}

export interface SlideImage {
  id: string;
  url: string;
}

export interface Performer {
  id: string;
  name: string;
  image_path: string | null;
  gallery_count: number;
  gender?: string | null;
  birthdate?: string | null;
}

export interface GalleryPage {
  count: number;
  galleries: Gallery[];
}
