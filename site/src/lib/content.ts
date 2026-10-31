// Typed access to the pipeline's content set, and the one definition of what
// may be shown. The shape is enforced by scripts/validate-content.mjs against
// content/photography/photo-schema.json before every build; these types cover
// the fields the site reads.
//
// The policy functions below are imported by the pages, by the build gate
// (scripts/validate-content.mjs) and by the rendition copy
// (scripts/stage-renditions.mjs). Node 22.18 or later strips the types, which is
// why the JSON import carries its type attribute. One definition means a page,
// the gate and dist/photos cannot disagree about a photo.
//
// Two levels:
// - displayable: may appear on a page of a local build. Never a rejected photo,
//   never uncleared friends, never a file Jack marked as the wrong version.
// - publishable: displayable, and Jack has said who is in the frame (`people`
//   set to none, strangers or friends-cleared). A publish build (PUBLISH=1)
//   refuses to build while any displayable photo is not publishable, so in a
//   publish build displayable() and publishable() return the same photos and
//   pages need no mode switch.
import raw from '../../../content/photography/content.json' with { type: 'json' };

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
  /** Jack's value from review.csv; absent until he sets it. */
  people?: People;
  curation: Curation;
  final_confirmed?: boolean;
  /** Written by the pipeline only when Jack marked this file as not the real final. */
  wrong_version?: boolean;
  /** `sizes`: every rendition a page may ask for. `cut`: the islands' covers' CUT_WIDTH rendition, which only Enter's
   *  cut and the room's first screen ask for (below). */
  renditions: { lqip_hex: string; sizes: RenditionSize[]; cut?: RenditionSize[] };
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

/**
 * The width of the islands' six covers' largest rendition (the devices audit's call 9, October 29, 2026;
 * pipeline/config/renditions.json): the photograph Enter cuts to fills the window, and from the 3200 it drew at 0.75
 * to 0.83 rendition px per device px on his 2000 x 1200 at 2 and on a 4K screen. content.json lists it with the other
 * renditions (so the rendition copy keeps it and the publish gate checks its bytes); here it is taken out of
 * `renditions.sizes`, which every page reads, into `renditions.cut`, which only the cut's choosers (the islands page's
 * widths, the trip's) and the room's first screen (RoomPhoto, the Wyoming cover) read. Every other page asks for the
 * files it asked for before.
 */
export const CUT_WIDTH = 4096;

const split = (p: Photo): Photo => {
  const cut = p.renditions.sizes.filter((s) => s.w === CUT_WIDTH);
  return cut.length ? { ...p, renditions: { ...p.renditions, sizes: p.renditions.sizes.filter((s) => s.w !== CUT_WIDTH), cut } } : p;
};

const loaded = raw as unknown as ContentSet;
export const content: ContentSet = { ...loaded, photos: loaded.photos.map(split) };

/** Every rendition width of a photograph, its CUT_WIDTH one included: for the cut's choosers (the islands page's
 *  [data-photo-widths], the trip's widths; islands/shot-width.ts). */
export const cutWidths = (p: Photo): number[] => [...p.renditions.sizes, ...(p.renditions.cut ?? [])].map((s) => s.w);

/** Why a photo may not appear on any page. */
export type Withheld =
  | 'reject'
  | 'curation-unknown'
  | 'friends-uncleared'
  | 'wrong-version'
  | 'research-folder'
  | 'file-unknown';

/**
 * The fields the policy reads, so callers can pass any photo-shaped record.
 * `file` is optional here only so that policy-only records (tests, the Python
 * mirror's cases) need not carry one; every content.json photo has it.
 */
export type PolicyFields = Pick<Photo, 'curation' | 'people' | 'wrong_version'> & { file?: Photo['file'] };

/** Curation values that may appear. Anything else, including a typo, is withheld. */
export const SHOWN_CURATION: readonly string[] = ['candidate', 'keep', 'flagship'];

/** People values that clear a photo for publishing. Unset is not cleared. */
export const CLEARED_PEOPLE: readonly string[] = ['none', 'strangers', 'friends-cleared'];

/**
 * Every reason a photo is withheld from all pages; empty when it may be shown
 * on a local build. Fails closed: an unknown curation value, or a
 * wrong_version that is anything but absent or false, withholds the photo.
 * Nothing from the archive's research/ folder is ever shown: a `file` with any
 * path component named research (any case, either slash, after NFKC, the same
 * reading as pipeline/config.py names_research) is withheld, and a
 * `file` that is present but not a string is withheld because it cannot be
 * shown to lie outside that folder. This reads the path only; the pipeline
 * refuses a research/ source, symlinks included, before reading it.
 */
export function withheldReasons(p: PolicyFields): Withheld[] {
  const out: Withheld[] = [];
  const curation: unknown = p.curation;
  if (curation === 'reject') out.push('reject');
  else if (typeof curation !== 'string' || !SHOWN_CURATION.includes(curation)) out.push('curation-unknown');
  if (p.people === 'friends-uncleared') out.push('friends-uncleared');
  const wrong: unknown = p.wrong_version;
  if (wrong !== undefined && wrong !== false) out.push('wrong-version');
  if ('file' in p) {
    const file: unknown = p.file;
    if (typeof file !== 'string') out.push('file-unknown');
    else if (file.split(/[\\/]/).some((part) => part.normalize('NFKC').toLowerCase() === 'research')) out.push('research-folder');
  }
  return out;
}

export function isDisplayable(p: PolicyFields): boolean {
  return withheldReasons(p).length === 0;
}

/** Displayable, and Jack has set who is in the frame to a cleared value. */
export function isPublishable(p: PolicyFields): boolean {
  const people: unknown = p.people;
  return isDisplayable(p) && typeof people === 'string' && CLEARED_PEOPLE.includes(people);
}

/** Photos that may appear on a page of a local build. */
export function displayable(photos: Photo[] = content.photos): Photo[] {
  return photos.filter(isDisplayable);
}

/** Photos that may be published: displayable, with people set. */
export function publishable(photos: Photo[] = content.photos): Photo[] {
  return photos.filter(isPublishable);
}

/** Photos a page would show that a publish build must refuse: people not set. */
export function blockingPublish(photos: Photo[] = content.photos): Photo[] {
  return photos.filter((p) => isDisplayable(p) && !isPublishable(p));
}

export type BuildMode = 'local' | 'publish';

/**
 * The build mode from the PUBLISH environment value: unset, empty or "0" is a
 * local build, "1" is a publish build. Any other value throws, so a typo such
 * as PUBLISH=true can never fall back to the unchecked local build.
 */
export function buildMode(value: string | undefined): BuildMode {
  if (value === undefined || value === '' || value === '0') return 'local';
  if (value === '1') return 'publish';
  throw new Error(`PUBLISH must be 1 (publish build) or 0/unset (local build), got ${JSON.stringify(value)}`);
}

/** The renditions as srcset candidates; `cut`: with the CUT_WIDTH one, where the photograph has it (only Enter's cut
 *  and the room's first screen ask for it). */
export function srcset(p: Photo, format: 'avif' | 'webp', { cut = false }: { cut?: boolean } = {}): string {
  return [...p.renditions.sizes, ...(cut ? (p.renditions.cut ?? []) : [])]
    .sort((a, b) => a.w - b.w)
    .map((s) => `${s[format]} ${s.w}w`)
    .join(', ');
}
