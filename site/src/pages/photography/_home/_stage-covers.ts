// The cover stage's own reading of _home.ts STAGE (the homepage's first screen: docs/photography-run/homepage.md,
// part 1). Build time only, no DOM: for each cover, the shape it is shown at, its ground and inks, the ground under
// a wide cover, the caption a room would put under it, and what the client code (_stage.ts) needs to play it.
//
// One colour system, the rooms': a cover's flat ground is the ambient its photograph makes alone (lib/ambient.ts),
// held under the homepage's clamp the way a room holds its night ground (room.ts holdNight), and rounded the way
// the room's client rounds it (room-client.ts quant). With Abisko's clamps that is the Abisko room's own ground at
// its opener, to the digit, and the Abisko cover stands on it and nothing else: entering the room changes no colour.
//
// Every other cover stands on a living ground (FIELD, below): one field behind the whole first screen, rail and
// column alike, that runs from top to bottom through the colours of the photograph's own left side at the height
// they occur (pipeline/home_cover_edges.py, _cover-edges.json), darkened until the rail's inks read on it. The
// ground under a cover wider than its slot runs the photograph's bottom-edge colours across, over that field.
import { content, srcset, type Photo, type RenditionSize } from '../../../lib/content';
import { accent, ambient, ambientCss, oklchToHex, type AmbientSwatch, type Oklch } from '../../../lib/ambient';
import { INK, INK_MUTED, contrast, exposureParts, holdNight, photoAccent, signature, statedDate, type Signature } from '../../../components/room/room';
import { GROUND_LIGHTNESS, PLACES, ROOMS, STAGE, type Place, type StageCover, type StageId } from './_home';
import { ATLAS_TOP } from './_atlas';
import type { ViewerPayload, ViewerPhoto } from './_page';
import edges from './_cover-edges.json';

// --- the switches ------------------------------------------------------------------------------------------------

export type Fit = 'fill' | 'whole';
export interface CoverFit {
  /** fill: cropped to the 3:2 opener slot. whole: at its own shape, uncropped, as its room's opener shows it. */
  fit: Fit;
  /** For fill: the point of the photograph that stays in view, as fractions of its width and height. Default the middle. */
  focal?: [number, number];
}

/**
 * One line per cover to overrule the rule below, after looking: e.g. `hallstatt: { fit: 'whole' }` shows the lake
 * stack uncropped (shorter than the slot), `hallstatt: { fit: 'fill', focal: [0.42, 0.5] }` keeps the spire central.
 */
export const COVER_FIT: Partial<Record<StageId, CoverFit>> = {
  // The three wide covers fill the slot (October 4, after looking: shown whole they left 270 to 400 px of dark
  // band under them on the first screen). The viewer still shows each whole. Decision 6 in homepage-decisions.md.
  'holy-cities': { fit: 'fill', focal: [0.5, 0.5] }, // the dome is symmetric: both sides lose the same
  meteora: { fit: 'fill', focal: [0.55, 0.5] }, // keeps the monastery and its rock; loses the left cliff's edge and the far right ridge
  wyoming: { fit: 'fill', focal: [0.4, 0.5] }, // keeps Mount Moran and the two riders ahead; trims the near rider's back
};

/** The opener slot: the shape of a room's first photograph. */
export const SLOT = 3 / 2;
/** A cover this close to the slot's shape is the slot (under 3 px in 1,100): shown at its own shape, nothing lost. */
const SAME = 0.01;
/** A cover within this of the slot's shape fills it, losing a sliver; a wider (or taller) one is shown whole. */
const FILL = 0.08;

/** How long the first cover holds, how long each of the others, the crossfade, and the wait after the pointer leaves: ms. */
export const HOLD_FIRST_MS = 9000;
export const HOLD_MS = 6000;
export const FADE_MS = 900;
export const RESUME_MS = 4000;

/**
 * The chroma ceiling that goes with GROUND_LIGHTNESS: the Abisko nights' (abisko/_room.ts `night.maxC`), so the
 * Abisko cover stands on the Abisko room's own ground and entering the room changes no colour.
 */
export const GROUND_CHROMA = 0.045;

/**
 * Covers that stand on their flat ground alone. Abisko: its room's ground at its opener is that flat green, and
 * entering the room must change nothing.
 */
export const FLAT_GROUND: StageId[] = ['abisko'];

/**
 * The living ground of every other cover: how the colours of the photograph's left side become a dark field.
 *
 * - `reach`: how far in from the visible left edge colour is taken, as a share of the visible width. Columns are
 *   weighted by a Gaussian of this sigma from the edge, so the edge leads and the photograph behind it still counts
 *   (the Twelve Apostles' edge is white surf from the middle down; the sand starts a sixth of the way in).
 * - `key`: the share of the whole photograph's own colour (the pixel-weighted mean of its palette, the hue its flat
 *   ground has) added to every reading. Under the dome the left side's lower third is grey stone and blue mosaic,
 *   which alone would end the ground on a grey; with the key it stays a brown to the bottom, only duller there.
 *   More than this and the dome's ground is one flat brown. A photograph of two opposite colours (the Twelve
 *   Apostles' blue and sand) has a neutral key: no change.
 * - lightness: `minL + gainL * L` of the photograph, never over `maxL`. A bright sky gives a ground a little lighter
 *   than a dark sea does, and all of it stays as dark as a room's rail: the muted ink keeps `contrast` or better at
 *   every height (the build stops if a stop cannot hold it).
 * - chroma: `maxC * (1 - exp(-C / kneeC))`, then inside sRGB. A faint tint in the photograph (stone, haze) still
 *   colours the ground, and a strong one (a daylight sea, the dome's gold) stops at `maxC`, well under the
 *   photograph's own, so the ground never competes with it.
 * - `soften`: passes of a 1-2-1 average over the darkened readings, down the height. Where a photograph turns from
 *   one hue to its opposite (Wyoming's blue range over its yellow brush) the chroma curve would otherwise make
 *   the turn in a few dozen pixels, and the rail would show a line there.
 * - `stops`: the field is written as this many stops of a smooth curve through the readings in OKLab, close enough
 *   together that no two neighbours differ by a visible step.
 */
export const FIELD = { reach: 0.2, key: 0.25, minL: 0.15, gainL: 0.12, maxL: 0.26, maxC: 0.06, kneeC: 0.028, soften: 2, stops: 48, contrast: 4.6 };

/** The room's own `sizes` for a full-width photograph beside the rail (Room.astro SIZES): the same file, so it is cached on entering. */
export const SIZES = '(min-width: 960px) calc(100vw - 260px), 100vw';

/**
 * The colour the first screen's ground eases into at its foot: the atlas's top row, one dark Arctic sea colour that
 * the map itself eases out of (_atlas.ts ATLAS_TOP, also the atlas's `--atlas-top`; on a phone the atlas's ground
 * starts from the same colour). Named here so the first screen reads it in one place.
 */
export const SEAM_TO = ATLAS_TOP;
/** The tallest the ease is, on a wide window: it runs from under the caption to the foot of the first screen, at most this. */
export const SEAM_MAX = '8rem';

/**
 * A ground's last stretch as a CSS image: nothing at its top, all `hex` at its foot, by a curve that starts and
 * ends level (no edge where it begins, none where the map takes over). It lies over whatever ground the cover has,
 * the same in every scene, so two scenes crossfading end on the one colour at every moment.
 */
export function seamCss(hex: string, steps = 12): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const stops = Array.from({ length: steps + 1 }, (_, k) => {
    const t = k / steps;
    return `rgb(${r} ${g} ${b} / ${(t * t * (3 - 2 * t)).toFixed(4)}) ${(t * 100).toFixed(2)}%`;
  });
  return `linear-gradient(to bottom, ${stops.join(', ')})`;
}

// --- resolution --------------------------------------------------------------------------------------------------

export interface Field {
  /** CSS background-image: the field from the top of the photograph to its bottom edge */
  css: string;
  /** the colour it begins on and the colour it ends on (#rrggbb); it holds the last from the photograph's bottom edge down */
  top: string;
  end: string;
  /** every stop as [share of the photograph's height, #rrggbb], for the checks */
  stops: [number, string][];
}

export interface Scene {
  cover: StageCover;
  fit: Fit;
  /** the shape the photograph is shown at: its own, or the slot's when it fills it */
  ar: number;
  /** CSS aspect-ratio of its frame, and where the photograph sits in it (object-position) */
  frame: string;
  focal: string;
  /** the flat ground: oklch() CSS, the same as #rrggbb, and the accent that reads on it */
  ground: string;
  groundHex: string;
  accent: string;
  /** the living ground behind the whole first screen, or null: the flat ground alone (FLAT_GROUND) */
  field: Field | null;
  /** the colour at the top of the first screen (#rrggbb): where the field begins, or the flat ground */
  topHex: string;
  /** the signature line's colour (RoomPhoto's --photo-accent) */
  photoAccent: string;
  /** CSS background for the ground under a cover wider than the slot, or null */
  under: string | null;
  /** the caption: a door's is its room's own, word for word; a photograph in place says its place, coordinates and date, no clock */
  sig: Signature;
  exposure: string;
  alt: string;
  largest: RenditionSize;
  avif: string;
  webp: string;
}

// room-client.ts `quant`: the precision an 8-bit display shows, and the rounding the room's ground carries.
const quant = (c: Oklch): Oklch => ({ l: Math.round(c.l * 300) / 300, c: Math.round(c.c * 500) / 500, h: Math.round(c.h) });
const CLAMP = { maxL: GROUND_LIGHTNESS, maxC: GROUND_CHROMA };

/** The ground a set of swatches makes: the room's ambient, held under the homepage's clamp. */
function held(palette: readonly AmbientSwatch[]): Oklch {
  return holdNight(ambient([{ palette, area: 1 }]), CLAMP);
}

function readable(what: string, hex: string, least = 4.5): void {
  for (const [name, ink] of [['ink', INK], ['muted ink', INK_MUTED]] as const)
    if (contrast(ink, hex) < least) throw new Error(`photography homepage stage: ${what} ${hex}: ${name} ${ink} is under ${least}:1`);
}

function fitOf(id: StageId, own: number): Required<CoverFit> {
  const set = COVER_FIT[id];
  const off = Math.abs(own / SLOT - 1);
  return { fit: set?.fit ?? (off > SAME && off <= FILL ? 'fill' : 'whole'), focal: set?.focal ?? [0.5, 0.5] };
}

// --- the living ground (FIELD) -----------------------------------------------------------------------------------

type Lab = [number, number, number];
const labOf = (c: readonly number[]): Lab => [c[0], c[1] * Math.cos((c[2] * Math.PI) / 180), c[1] * Math.sin((c[2] * Math.PI) / 180)];
const lchOf = ([l, a, b]: Lab): Oklch => ({ l, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 });
/** OKLab inside sRGB (lib/ambient.ts keeps its own copy of the matrix to itself). */
function inSrgb([L, a, b]: Lab): boolean {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return rgb.every((v) => v >= -1e-7 && v <= 1 + 1e-7);
}
/** The same lightness and hue with the most chroma sRGB can show, at most its own. */
function insideSrgb(c: Lab): Lab {
  if (inSrgb(c)) return c;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (inSrgb([c[0], c[1] * mid, c[2] * mid])) lo = mid;
    else hi = mid;
  }
  return [c[0], c[1] * lo, c[2] * lo];
}
/** A smooth curve through evenly spaced points (Catmull-Rom), read at u in units of the spacing; held flat past both ends. */
function along(pts: readonly Lab[], u: number): Lab {
  const n = pts.length;
  const x = Math.min(n - 1, Math.max(0, u));
  const i = Math.min(n - 2, Math.floor(x));
  const t = x - i;
  const p = (k: number) => pts[Math.min(n - 1, Math.max(0, k))];
  const [p0, p1, p2, p3] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  return [0, 1, 2].map(
    (k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t),
  ) as Lab;
}

/** The part of the photograph the first screen shows, as shares of its width and height. */
interface Visible {
  x0: number;
  w: number;
  y0: number;
  h: number;
}

/**
 * The living ground of a cover: the colours of its left side, column by column from the visible left edge inward
 * (weighted toward the edge), at each height; darkened and calmed by FIELD; drawn as one smooth curve from the top
 * of the photograph to its bottom edge. Null where the photograph's edges have not been read.
 */
function fieldOf(photo: Photo, vis: Visible): Field | null {
  const cols = (edges.photos as Record<string, { left?: number[][][] } | undefined>)[photo.id]?.left;
  if (!cols?.length) return null;
  const cw = edges.left.col;
  const n = edges.left.stops;
  // each column's weight: the part of it inside the visible photograph, by how far that part is from the visible edge
  const weights = cols.map((_, c) => {
    const from = Math.max(c * cw, vis.x0);
    const to = Math.min((c + 1) * cw, vis.x0 + vis.w);
    if (to <= from) return 0;
    const d = ((from + to) / 2 - vis.x0) / vis.w;
    return (to - from) * Math.exp(-0.5 * (d / FIELD.reach) ** 2);
  });
  const total = weights.reduce((x, y) => x + y, 0);
  if (!(total > 0)) return null;
  // the photograph's key: the pixel-weighted mean of its palette (lib/ambient.ts takes its hue the same way)
  const swatches = photo.palette.filter((sw) => Array.isArray(sw.oklch) && sw.weight > 0);
  const share = swatches.reduce((x, sw) => x + sw.weight, 0) || 1;
  const key = [1, 2].map((k) => swatches.reduce((x, sw) => x + (sw.weight / share) * labOf(sw.oklch!)[k], 0));
  const readings: Lab[] = [];
  for (let i = 0; i < n; i++) {
    const at: Lab = [0, FIELD.key * key[0], FIELD.key * key[1]];
    cols.forEach((col, c) => labOf(col[i]).forEach((v, k) => (at[k] += (weights[c] / total) * v)));
    const chroma = Math.hypot(at[1], at[2]);
    const keep = chroma > 1e-6 ? (FIELD.maxC * (1 - Math.exp(-chroma / FIELD.kneeC))) / chroma : 0;
    readings.push([Math.min(FIELD.maxL, FIELD.minL + FIELD.gainL * at[0]), at[1] * keep, at[2] * keep]);
  }
  for (let pass = 0; pass < FIELD.soften; pass++) {
    const was = readings.map((r) => [...r] as Lab);
    readings.forEach((r, i) => r.forEach((_, k) => (r[k] = 0.25 * was[Math.max(0, i - 1)][k] + 0.5 * was[i][k] + 0.25 * was[Math.min(n - 1, i + 1)][k])));
  }
  const stops: [number, string][] = [];
  for (let k = 0; k < FIELD.stops; k++) {
    const t = k / (FIELD.stops - 1);
    // the readings sit at the middles of n equal parts of the whole photograph's height
    let c = insideSrgb(along(readings, (vis.y0 + t * vis.h) * n - 0.5));
    c = insideSrgb([Math.min(FIELD.maxL, c[0]), c[1], c[2]]);
    let hex = oklchToHex(lchOf(c));
    // the inks hold at every height: a stop that cannot is darkened until it can
    for (let i = 0; i < 40 && Math.min(contrast(INK, hex), contrast(INK_MUTED, hex)) < FIELD.contrast; i++) {
      c = insideSrgb([c[0] - 0.004, c[1], c[2]]);
      hex = oklchToHex(lchOf(c));
    }
    readable(`the ground of ${photo.id} at ${(t * 100).toFixed(0)}% of its height`, hex, FIELD.contrast);
    stops.push([t, hex]);
  }
  return {
    css: `linear-gradient(to bottom, ${stops.map(([t, hex]) => `${hex} ${(t * 100).toFixed(2)}%`).join(', ')})`,
    top: stops[0][1],
    end: stops[stops.length - 1][1],
    stops,
  };
}

/** The ground under a wide cover: its bottom-edge colours across, at full strength behind the caption, down into the ground it lies on (#rrggbb). */
function underGround(photo: Photo, flat: string): string | null {
  const stops = (edges.photos as Record<string, { bottom: number[][] } | undefined>)[photo.id]?.bottom;
  if (!stops?.length) return null;
  const clear = `${flat}00`;
  const across = stops.map((s, i) => {
    const hex = oklchToHex(quant(held([{ oklch: s, weight: 1 }])));
    readable(`the ground under ${photo.id}`, hex);
    return `${hex} ${(((i + 0.5) / stops.length) * 100).toFixed(2)}%`;
  });
  return [
    `linear-gradient(to bottom, ${clear} 0, ${clear} 2.6rem, ${flat} 100%)`,
    `linear-gradient(to right, ${flat} 0, ${clear} 9%, ${clear} 91%, ${flat} 100%)`,
    `linear-gradient(to right, ${across.join(', ')})`,
  ].join(', ');
}

function resolve(cover: StageCover): Scene {
  const p = cover.photo;
  const own = p.width / p.height;
  const { fit, focal } = fitOf(cover.id, own);
  const fill = fit === 'fill';
  const night = held(p.palette);
  const ground = quant(night);
  const groundHex = oklchToHex(ground);
  readable(`cover ${cover.id}: ground`, groundHex);
  const trip = content.trips.find((t) => t.id === p.trip);
  if (!trip) throw new Error(`photography homepage stage: cover ${cover.id}: trip ${p.trip} is not in the content set`);
  const largest = [...p.renditions.sizes].sort((a, b) => b.w - a.w)[0];
  // what the slot shows of a cover that fills it: all of its height and SLOT / own of its width, or the other way round
  const vis: Visible =
    !fill ? { x0: 0, w: 1, y0: 0, h: 1 }
    : own > SLOT ? { x0: (1 - SLOT / own) * focal[0], w: SLOT / own, y0: 0, h: 1 }
    : { x0: 0, w: 1, y0: (1 - own / SLOT) * focal[1], h: own / SLOT }; // prettier-ignore
  const field = FLAT_GROUND.includes(cover.id) ? null : fieldOf(p, vis);
  // A door's caption is its room's own. A photograph in place has no room to answer for its clock yet: its place,
  // its coordinates with their confidence, and its date; no time of day, on the line or among the exposure.
  const door = cover.kind === 'door';
  const sig = signature(p, trip);
  const parts = exposureParts(p);
  return {
    cover,
    fit,
    ar: fill ? SLOT : own,
    frame: fill ? '3/2' : `${p.width}/${p.height}`,
    focal: `${(focal[0] * 100).toFixed(1)}% ${(focal[1] * 100).toFixed(1)}%`,
    ground: ambientCss(ground),
    groundHex,
    accent: ambientCss(quant(accent(night))),
    field,
    topHex: field?.top ?? groundHex,
    photoAccent: photoAccent(p.palette),
    under: !fill && own > SLOT * (1 + SAME) ? underGround(p, field?.end ?? groundHex) : null,
    sig: door ? sig : { ...sig, time: null, clock: null },
    // (exposureParts ends on the time of day, or on "time unverified", unless the file has only a stated date)
    exposure: (door || statedDate(p.time) ? parts : parts.slice(0, -1)).join(' · '),
    // The photograph's own words describe the picture; the name in the list is its room's or its place's.
    alt: cover.photoTitle || p.place,
    largest,
    avif: srcset(p, 'avif'),
    webp: srcset(p, 'webp'),
  };
}

let cache: Scene[] | null = null;
/** The stage's covers, in STAGE order, each resolved to what the first screen draws. */
export function scenes(): Scene[] {
  return (cache ??= STAGE.map(resolve));
}

// --- the page's payload for _stage.ts ----------------------------------------------------------------------------

export interface ClientCover {
  id: string;
  /** its photograph's id: what the viewer is asked for */
  photo: string;
  place: string;
  kind: 'door' | 'photo';
  href: string | null;
  /** the name in the rail's list: the room's title for a door, the place's name for a photograph in place */
  title: string;
  /** the photograph's own title, for the viewer */
  photoTitle: string;
  line: string;
  alt: string;
  width: number;
  height: number;
  avif: string;
  webp: string;
  src: string;
  ground: string;
  groundHex: string;
  /** the colour at the top of the first screen on a wide window (#rrggbb): what shows above the page when it is pulled down */
  topHex: string;
  accent: string;
}

export interface StagePayload {
  autoplay: boolean;
  holdFirst: number;
  hold: number;
  fade: number;
  resume: number;
  covers: ClientCover[];
}

export function clientCovers(): ClientCover[] {
  return scenes().map((s) => ({
    id: s.cover.id,
    photo: s.cover.photo.id,
    place: s.cover.place,
    kind: s.cover.kind,
    href: s.cover.href,
    title: s.cover.title,
    photoTitle: s.cover.photoTitle,
    line: s.cover.line,
    alt: s.alt,
    width: s.cover.photo.width,
    height: s.cover.photo.height,
    avif: s.avif,
    webp: s.webp,
    src: s.largest.webp,
    ground: s.ground,
    groundHex: s.groundHex,
    topHex: s.topHex,
    accent: s.accent,
  }));
}

// --- the page's payload for the viewer (_page.ts, _Viewer.astro) --------------------------------------------------

const capital = (t: string) => t.replace(/^./, (c) => c.toUpperCase());

/** The visit a photograph was taken on: the one its date falls in (the id of a photograph carries its date), else every visit. */
function visitOf(p: Place, photo: Photo): string {
  const m = photo.id.match(/-(\d{4})(\d{2})(\d{2})-\d+$/);
  const day = m ? `${m[1]}-${m[2]}-${m[3]}` : (photo.time?.corrected_local?.slice(0, 10) ?? '');
  const visits = p.visits.filter((v) => day >= v.start && day <= v.end);
  return visits.length === 1 ? visits[0].dates : p.dates;
}

/** A place's photograph that is not a cover: its own title, and a line worded the way a cover's is (_home.ts resolveStage). */
function placePhoto(p: Place): ViewerPhoto {
  const photo = p.photo!;
  const night = held(photo.palette);
  const largest = [...photo.renditions.sizes].sort((a, b) => b.w - a.w)[0];
  const named = photo.place.toLowerCase().includes(p.name.toLowerCase());
  const where = [capital(photo.place), photo.place === p.name ? p.country : named ? null : p.name].filter(Boolean).join(', ');
  const room = p.room ? ROOMS[p.room] : null;
  return {
    id: photo.id,
    title: photo.title ?? p.name,
    line: `${where} · ${visitOf(p, photo)}`,
    alt: photo.title ?? photo.place,
    width: photo.width,
    height: photo.height,
    avif: srcset(photo, 'avif'),
    webp: srcset(photo, 'webp'),
    src: largest.webp,
    maxW: largest.w,
    ground: ambientCss(quant(night)),
    accent: ambientCss(quant(accent(night))),
    enter: p.href && room ? { href: p.href, text: `Enter ${room.title}` } : null,
  };
}

/**
 * Every photograph the page can open large, and the two runs the arrows step through: the covers in the stage's
 * order, and the map's places that have a photograph in date order (Vienna, the semester's places by first visit,
 * then Wyoming and Australia). A place whose photograph is a cover is the cover's entry: one photograph, one set
 * of words.
 */
export function viewerPayload(): ViewerPayload {
  const photos = new Map<string, ViewerPhoto>();
  for (const s of scenes())
    photos.set(s.cover.photo.id, {
      id: s.cover.photo.id,
      title: s.cover.photoTitle,
      line: s.cover.line,
      alt: s.alt,
      width: s.cover.photo.width,
      height: s.cover.photo.height,
      avif: s.avif,
      webp: s.webp,
      src: s.largest.webp,
      maxW: s.largest.w,
      ground: s.ground,
      accent: s.accent,
      enter: s.cover.kind === 'door' && s.cover.href ? { href: s.cover.href, text: `Enter ${s.cover.roomTitle}` } : null,
    });
  const first = (p: Place) => p.visits[0]?.start ?? '';
  const onMap = PLACES.filter((p) => p.showOnMap && p.photo).sort((a, b) => (a.base !== b.base ? (a.base ? -1 : 1) : first(a) < first(b) ? -1 : first(a) > first(b) ? 1 : 0));
  for (const p of onMap) if (!photos.has(p.photo!.id)) photos.set(p.photo!.id, placePhoto(p));
  return {
    photos: [...photos.values()],
    sets: { covers: scenes().map((s) => s.cover.photo.id), map: onMap.map((p) => p.photo!.id) },
  };
}
