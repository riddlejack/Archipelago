// Stack scrubber logic (T5): the pure part of StackScrubber.astro, shared by its
// server render and its client script, and tested in scripts/stack-scrubber.test.mjs.
//
// A stack record comes from pipeline/stacks.py (vision section 4, item 10; handoff
// section 2, step 10). Three modes, decided only from the record:
//
//   frames                frames_available: true. Crossfade the precomputed
//                         intermediates at 1, 2, 4, ... 128 and all frames.
//   reconstructed-frames  intermediates that are simulated (reconstructed: true)
//                         and not backed by frames. Crossfaded, always labelled.
//   reconstructed-reveal  no intermediates because the frames are not on file.
//                         A radial reveal of the finished photograph, always
//                         labelled. It is an illustration and claims no frame
//                         counts: the slider reads in percent, not frames.
//
// planScrubber() throws on any record that would present unbacked intermediates
// as a real stack, so the site build fails instead of publishing it.

export const LADDER = [1, 2, 4, 8, 16, 32, 64, 128] as const;

export interface StackSize {
  w: number;
  avif: string;
  webp: string;
}

export interface StackIntermediate {
  frames: number;
  file: string;
  width?: number;
  height?: number;
  sizes?: StackSize[];
}

/** The content set's photo.stack as pipeline/stacks.py writes it (schema $defs/stack plus its extra keys). */
export interface StackRecord {
  frames: number;
  method: string;
  tool?: string;
  frames_source?: string;
  frames_available?: boolean;
  reconstructed?: boolean;
  per_frame_shutter_s?: number;
  total_exposure_s?: number;
  span_s?: number;
  aligned?: boolean;
  frame_decode?: string;
  intermediates?: StackIntermediate[];
}

export class StackRecordError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StackRecordError';
  }
}

export interface Stop {
  frames: number;
  /** "1 frame", "16 frames", "all 204 frames" */
  label: string;
  /** "1", "16", "all" */
  tick: string;
  intermediate: StackIntermediate;
}

export type ScrubberPlan =
  | { mode: 'frames'; reconstructed: false; total: number; stops: Stop[]; notice: null }
  | { mode: 'reconstructed-frames'; reconstructed: true; total: number; stops: Stop[]; notice: string }
  | { mode: 'reconstructed-reveal'; reconstructed: true; total: number; stops: []; notice: string };

function isCount(n: unknown, min: number): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= min;
}

/** A ladder stop this close to the whole stack looks the same as it (64 of 68 frames), so it is skipped. */
export const NEAR_ALL = 1.5;

/** Frame counts precomputed for an n-frame stack: the ladder below n (less any stop within NEAR_ALL of n), then all n. Same rule as pipeline/stacks.py. */
export function planStops(n: number): number[] {
  if (!isCount(n, 2)) throw new StackRecordError(`a stack needs an integer frame count of at least 2, got ${String(n)}`);
  return [...LADDER.filter((s) => s * NEAR_ALL <= n), n];
}

export function stopLabel(frames: number, total: number): string {
  if (frames === total) return `all ${total} frames`;
  return frames === 1 ? '1 frame' : `${frames} frames`;
}

export function tickLabel(frames: number, total: number): string {
  return frames === total ? 'all' : String(frames);
}

function sourceNote(source: string | undefined): string {
  if (!source || source === 'frames-on-disk') return '';
  if (source === 'jack') return ' The frame count comes from the photographer, not from the files.';
  return ` Frame count source: ${source}.`;
}

/** Decide what may be shown for a stack record. Throws StackRecordError on anything inconsistent. */
export function planScrubber(stack: StackRecord | null | undefined): ScrubberPlan {
  if (!stack || typeof stack !== 'object') throw new StackRecordError('photo has no stack record');
  const total = stack.frames;
  if (!isCount(total, 2)) throw new StackRecordError(`stack.frames must be an integer of at least 2, got ${String(total)}`);
  const inter = stack.intermediates ?? [];
  if (!Array.isArray(inter)) throw new StackRecordError('stack.intermediates must be a list');
  let prev = 0;
  for (const it of inter) {
    if (!isCount(it?.frames, 1) || it.frames > total) {
      throw new StackRecordError(`intermediate frame count ${String(it?.frames)} is outside 1..${total}`);
    }
    if (it.frames <= prev) throw new StackRecordError('intermediates must be in strictly increasing frame order');
    if (typeof it.file !== 'string' || it.file === '') throw new StackRecordError(`intermediate at ${it.frames} frames has no file`);
    prev = it.frames;
  }
  const stops: Stop[] = inter.map((it) => ({
    frames: it.frames,
    label: stopLabel(it.frames, total),
    tick: tickLabel(it.frames, total),
    intermediate: it,
  }));

  if (stack.frames_available === true) {
    if (stack.reconstructed === true) throw new StackRecordError('frames_available and reconstructed cannot both be true');
    const want = planStops(total);
    const got = inter.map((it) => it.frames);
    if (got.join(',') !== want.join(',')) {
      throw new StackRecordError(`frames_available but intermediates are at [${got}], expected [${want}]`);
    }
    return { mode: 'frames', reconstructed: false, total, stops, notice: null };
  }

  // Frames not on file.
  if (inter.length > 0) {
    if (stack.reconstructed !== true) {
      throw new StackRecordError(
        'intermediates without frames_available must be marked reconstructed; refusing to present them as the real stack',
      );
    }
    return {
      mode: 'reconstructed-frames',
      reconstructed: true,
      total,
      stops,
      notice: `Reconstruction. These steps are simulated; the ${total} real frames are not available.${sourceNote(stack.frames_source)}`,
    };
  }
  return {
    mode: 'reconstructed-reveal',
    reconstructed: true,
    total,
    stops: [],
    notice:
      `Reconstruction. The ${total} frames stacked for this photograph are not available, so this slider is only an ` +
      `illustration. It uncovers the finished image instead of showing the frames accumulate.${sourceNote(stack.frames_source)}`,
  };
}

export function clamp(x: number, lo: number, hi: number): number {
  if (!Number.isFinite(x)) return lo;
  return Math.min(hi, Math.max(lo, x));
}

/**
 * Opacity of each of `count` stacked layers at slider position p in [0, count - 1].
 * Layer floor(p) is opaque and layer floor(p) + 1, drawn above it, fades in by the
 * fractional part, so what shows is (1 - f) * A + f * B. Integers show one layer.
 */
export function crossfade(position: number, count: number): number[] {
  if (!isCount(count, 1)) return [];
  const p = clamp(position, 0, count - 1);
  const i = Math.floor(p);
  const f = p - i;
  return Array.from({ length: count }, (_, j) => (j === i ? 1 : j === i + 1 ? f : 0));
}

/** The stop a position settles on when released. */
export function nearestStop(position: number, count: number): number {
  return clamp(Math.round(clamp(position, 0, count - 1)), 0, Math.max(0, count - 1));
}

/** Next or previous stop from any position (keyboard). */
export function stepStop(position: number, delta: 1 | -1, count: number): number {
  const p = clamp(position, 0, count - 1);
  const next = delta > 0 ? Math.floor(p + 1e-9) + 1 : Math.ceil(p - 1e-9) - 1;
  return clamp(next, 0, Math.max(0, count - 1));
}

/**
 * CSS clip-path for the radial reveal at fraction t in [0, 1] of a box with the given
 * aspect ratio (width / height), centred at `center` (fractions of width and height).
 * A circle() percentage resolves against sqrt(w² + h²) / sqrt(2), so the radius is
 * scaled to reach the farthest corner exactly at t = 1, where the clip is removed.
 */
export function revealClipPath(t: number, aspect: number, center: readonly [number, number] = [0.5, 0.5]): string {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const k = clamp(t, 0, 1);
  if (k >= 1) return 'none';
  const cx = clamp(center[0], 0, 1);
  const cy = clamp(center[1], 0, 1);
  const far = Math.hypot(Math.max(cx, 1 - cx) * a, Math.max(cy, 1 - cy));
  const ref = Math.hypot(a, 1) / Math.SQRT2;
  const r = (k * far * 100) / ref;
  return `circle(${r.toFixed(3)}% at ${(cx * 100).toFixed(3)}% ${(cy * 100).toFixed(3)}%)`;
}

export function revealText(t: number): string {
  return `reveal ${Math.round(clamp(t, 0, 1) * 100)} percent, illustration`;
}

/** srcset for one format from an intermediate's sizes, narrowest first. */
export function intermediateSrcset(it: StackIntermediate, format: 'avif' | 'webp'): string {
  return [...(it.sizes ?? [])]
    .sort((x, y) => x.w - y.w)
    .map((s) => `${s[format]} ${s.w}w`)
    .join(', ');
}
