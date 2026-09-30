// Typed access to the pipeline's content set. The shape is enforced by
// scripts/validate-content.mjs against content/photography/photo-schema.json
// before every build; these types cover the fields the site reads.
import raw from '../../../content/photography/content.json';

export type Confidence = 'verified' | 'derived' | 'area' | 'unknown';
export type Curation = 'candidate' | 'keep' | 'flagship' | 'reject';
export type People = 'none' | 'strangers' | 'friends-cleared' | 'friends-uncleared';

export interface LatLon {
  lat: number;
  lon: number;
  confidence: Confidence;
  source: 'exif' | 'iphone-sidecar' | 'trip-centroid' | 'manual' | 'plate-solve';
}

export interface CaptureTime {
  camera_local: string;
  corrected_utc: string;
  corrected_local: string;
  tz: string;
  offset_applied_s: number;
  correction_source: 'iphone-anchor' | 'gps-exif' | 'manual' | 'none';
}

export interface RenditionSize {
  w: number;
  avif: string;
  webp: string;
}

export interface Swatch {
  hex: string;
  oklch?: [number, number, number];
  weight: number;
}

export interface Photo {
  id: string;
  file: string;
  width: number;
  height: number;
  trip: string;
  place: string;
  title?: string;
  time: CaptureTime;
  location: LatLon;
  exposure: Record<string, string | number | boolean>;
  palette: Swatch[];
  people?: People;
  curation: Curation;
  final_confirmed?: boolean;
  renditions: { lqip_hex: string; sizes: RenditionSize[] };
}

export interface Trip {
  id: string;
  name: string;
  sequence: number;
  start: string;
  end: string;
  nights: number;
  centroid: LatLon;
}

export interface ContentSet {
  generated_at: string;
  photos: Photo[];
  trips: Trip[];
  stories: unknown[];
  rooms: unknown[];
}

export const content = raw as unknown as ContentSet;

/** Photos that may appear on a page: never rejected, never uncleared friends. */
export function displayable(photos: Photo[] = content.photos): Photo[] {
  return photos.filter((p) => p.curation !== 'reject' && p.people !== 'friends-uncleared');
}

export function srcset(p: Photo, format: 'avif' | 'webp'): string {
  return [...p.renditions.sizes]
    .sort((a, b) => a.w - b.w)
    .map((s) => `${s[format]} ${s.w}w`)
    .join(', ');
}
