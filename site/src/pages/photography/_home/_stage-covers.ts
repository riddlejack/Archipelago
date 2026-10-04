// The cover stage's own reading of _home.ts STAGE (the homepage's first screen: docs/photography-run/homepage.md,
// part 1). Build time only, no DOM: for each cover, the shape it is shown at, its ground and inks, the ground under
// a wide cover, the caption a room would put under it, and what the client code (_stage.ts) needs to play it.
//
// One colour system, the rooms': a cover's ground is the ambient its photograph makes alone (lib/ambient.ts), held
// under the homepage's clamp the way a room holds its night ground (room.ts holdNight), and rounded the way the
// room's client rounds it (room-client.ts quant). With Abisko's clamps that is the Abisko room's own ground at its
// opener, to the digit. The ground under a wide cover runs the photograph's bottom-edge colours
// (pipeline/home_cover_edges.py, _cover-edges.json) through the same functions, one stop at a time.
import { content, srcset, type Photo, type RenditionSize } from '../../../lib/content';
import { accent, ambient, ambientCss, oklchToHex, type AmbientSwatch, type Oklch } from '../../../lib/ambient';
import { INK, INK_MUTED, contrast, exposureParts, holdNight, photoAccent, signature, type Signature } from '../../../components/room/room';
import { GROUND_LIGHTNESS, STAGE, type StageCover, type StageId } from './_home';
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

/** The room's own `sizes` for a full-width photograph beside the rail (Room.astro SIZES): the same file, so it is cached on entering. */
export const SIZES = '(min-width: 960px) calc(100vw - 260px), 100vw';

// --- resolution --------------------------------------------------------------------------------------------------

export interface Scene {
  cover: StageCover;
  fit: Fit;
  /** the shape the photograph is shown at: its own, or the slot's when it fills it */
  ar: number;
  /** CSS aspect-ratio of its frame, and where the photograph sits in it (object-position) */
  frame: string;
  focal: string;
  /** the ground: oklch() CSS, the same as #rrggbb, and the accent that reads on it */
  ground: string;
  groundHex: string;
  accent: string;
  /** the signature line's colour (RoomPhoto's --photo-accent) */
  photoAccent: string;
  /** CSS background for the ground under a cover wider than the slot, or null: the flat ground */
  under: string | null;
  /** the room's caption: the signature line and the exposure */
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

function readable(what: string, hex: string): void {
  for (const [name, ink] of [['ink', INK], ['muted ink', INK_MUTED]] as const)
    if (contrast(ink, hex) < 4.5) throw new Error(`photography homepage stage: ${what} ${hex}: ${name} ${ink} is under 4.5:1`);
}

function fitOf(id: StageId, own: number): Required<CoverFit> {
  const set = COVER_FIT[id];
  const off = Math.abs(own / SLOT - 1);
  return { fit: set?.fit ?? (off > SAME && off <= FILL ? 'fill' : 'whole'), focal: set?.focal ?? [0.5, 0.5] };
}

/** The ground under a wide cover: its bottom-edge colours across, at full strength behind the caption, down into the flat ground. */
function underGround(photo: Photo, ground: Oklch): string | null {
  const stops = (edges.photos as Record<string, { bottom: number[][] } | undefined>)[photo.id]?.bottom;
  if (!stops?.length) return null;
  const flat = oklchToHex(ground);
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
  return {
    cover,
    fit,
    ar: fill ? SLOT : own,
    frame: fill ? '3/2' : `${p.width}/${p.height}`,
    focal: `${(focal[0] * 100).toFixed(1)}% ${(focal[1] * 100).toFixed(1)}%`,
    ground: ambientCss(ground),
    groundHex,
    accent: ambientCss(quant(accent(night))),
    photoAccent: photoAccent(p.palette),
    under: !fill && own > SLOT * (1 + SAME) ? underGround(p, ground) : null,
    sig: signature(p, trip),
    exposure: exposureParts(p).join(' · '),
    // A door's title is its room's; the photograph's own words describe the picture.
    alt: p.title ?? (cover.kind === 'photo' ? cover.title : p.place),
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
  place: string;
  kind: 'door' | 'photo';
  href: string | null;
  title: string;
  line: string;
  alt: string;
  width: number;
  height: number;
  avif: string;
  webp: string;
  src: string;
  ground: string;
  groundHex: string;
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
    place: s.cover.place,
    kind: s.cover.kind,
    href: s.cover.href,
    title: s.cover.title,
    line: s.cover.line,
    alt: s.alt,
    width: s.cover.photo.width,
    height: s.cover.photo.height,
    avif: s.avif,
    webp: s.webp,
    src: s.largest.webp,
    ground: s.ground,
    groundHex: s.groundHex,
    accent: s.accent,
  }));
}
