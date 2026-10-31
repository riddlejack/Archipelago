// Analytics (T16): the exposure ledger, the exposure clock, the histograms and the
// composition average. The pipeline stage pipeline/stats.py writes content.json's
// `analytics`; pipeline/segment.py writes each photo's `composition`.
//
// This module does not take the pipeline's word for any of it. computeAnalytics()
// recomputes the whole object from the photos, using the site's own display policy
// (displayable() in lib/content.ts) to pick the analysed set, and readAnalytics()
// throws AnalyticsDataError listing every disagreement with content.json, so no page
// builds on numbers the photos do not support. In particular a photo whose clock is
// not corrected (time.correction_source `none`) can never reach the clock: it is not
// placed by either implementation, and a clock entry for it is a disagreement. Each
// photo is placed by its own source and time, never by its crop partner's.
//
// Coverage. Every ledger entry and withheld ledger number, both histograms, the clock
// and the composition carry `coverage` ({counted, of, missing}): the frames (photos,
// for the clock and the composition) a number stands on and the ones it lacks. A frame
// whose photos carry no value for a field is named in `missing`, so an extreme over
// incomplete data says so, and a stale content.json that does not record the gap is a
// disagreement like any other.
//
// The camera body is never read here, so it cannot reach any analytics view.
import { content, displayable, type Photo } from '../lib/content.ts';

export const CORRECTED_SOURCES: readonly string[] = ['iphone-anchor', 'gps-exif', 'manual'];
export const SHOWN_CURATION = ['candidate', 'keep', 'flagship'] as const;
export const COMPOSITION_GROUPS = ['sky', 'water', 'mountain', 'vegetation', 'building', 'road', 'sand', 'person', 'other'] as const;
export const CHECK_VERDICTS = ['right', 'partly-wrong', 'wrong'] as const;
export const BASIS_RULE =
  'the photos the site shows: curation candidate, keep or flagship; people not friends-uncleared; wrong_version absent or false (site/src/lib/content.ts)';
const WEIGHTING = 'mean of per-photo pixel fractions; each photo counted once';
const ARCS_NOTE = "no stack record carries its first frame's corrected time";
const LOCAL_CLOCK = /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const TOLERANCE = 2e-6;

export type Group = (typeof COMPOSITION_GROUPS)[number];
export type Verdict = (typeof CHECK_VERDICTS)[number];

/** The photo fields analytics read, beyond the base type. */
export interface AnalyticsPhoto extends Photo {
  sha256?: string;
  same_frame_as?: string[];
  stack?: { frames?: number; total_exposure_s?: number; per_frame_shutter_s?: number };
  time: Photo['time'] & { corrected_local: string };
  composition?: Record<string, unknown> & {
    model?: string;
    unavailable?: string[];
    linear_rgb?: Record<string, number[]>;
    check?: { verdict: Verdict; note: string; checked_by: string; checker: 'ai' | 'jack'; checked_on: string };
  };
}

/** What a number stands on: `counted` of `of` frames (or photos), and the ids of the ones `missing`. */
export interface Coverage {
  counted: number;
  of: number;
  missing: string[];
}
export interface LedgerEntry {
  id: string;
  value: number | string;
  unit: string;
  op: string;
  source: string;
  inputs: string[];
  stacks_counted?: string[];
  coverage: Coverage;
}
export interface Withheld {
  id: string;
  reason: string;
  coverage?: Coverage;
}
export interface ClockEntry {
  id: string;
  frame: string;
  photos: string[];
  local: string;
  minute: number;
  correction_sources: string[];
  shutter_s: number | null;
}
export interface ClockExclusion {
  id: string;
  frame: string;
  photos: string[];
  reason: string;
}
export interface Analytics {
  basis: {
    rule: string;
    photos: string[];
    frames: number;
    same_frame: string[][];
    by_curation: Record<string, number>;
    left_out: number;
  };
  composition: {
    weighting: string;
    computed: 'model';
    photos_segmented: string[];
    photos_not_segmented: string[];
    coverage: Coverage;
    model?: string;
    unavailable?: string[];
    groups?: Record<Group, number>;
    colours?: Partial<Record<Group, string>>;
    check?: {
      checked: string[];
      not_checked: string[];
      by_verdict: Record<Verdict, number>;
      checked_by: string[];
      checker: string[];
      misread: { id: string; verdict: Verdict; note: string }[];
    };
  };
  exposure_ledger: { entries: LedgerEntry[]; withheld: Withheld[] };
  exposure_clock: {
    included: ClockEntry[];
    excluded: ClockExclusion[];
    excluded_by_reason: Record<string, number>;
    coverage: Coverage;
    arcs: unknown[];
    arcs_note: string;
  };
  histograms: {
    hour_of_day: { counts: number[]; exposures: number; photos_left_off: number };
    focal_35mm: { unit: string; source: string; values: { mm: number; frames: number; inputs: string[] }[]; coverage: Coverage };
    lens: { source: string; values: { lens: string; frames: number; inputs: string[] }[]; coverage: Coverage };
    withheld: Withheld[];
  };
}

export class AnalyticsDataError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`analytics: ${problems.join('; ')}`);
    this.name = 'AnalyticsDataError';
    this.problems = problems;
  }
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const round = (x: number, nd = 6) => Math.round(x * 10 ** nd) / 10 ** nd;

/** Two crops of one exposure (`same_frame_as`) are one frame; frames keep the photos' order. */
export function framesOf(photos: readonly AnalyticsPhoto[]): AnalyticsPhoto[][] {
  const byId = new Map(photos.map((p) => [p.id, p]));
  const parent = new Map(photos.map((p) => [p.id, p.id]));
  const find = (x: string): string => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)!)!);
      x = parent.get(x)!;
    }
    return x;
  };
  for (const p of photos) {
    for (const o of p.same_frame_as ?? []) {
      if (!byId.has(o)) continue;
      const a = find(p.id);
      const b = find(o);
      if (a !== b) {
        const [lo, hi] = cmp(a, b) <= 0 ? [a, b] : [b, a];
        parent.set(hi, lo);
      }
    }
  }
  const groups = new Map<string, AnalyticsPhoto[]>();
  for (const p of photos) {
    const r = find(p.id);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(p);
  }
  return [...groups.values()].map((g) => [...g].sort((a, b) => cmp(a.id, b.id)));
}

/** [h, m, s] of the corrected local time, or null when the clock is not corrected. */
export function localClock(p: AnalyticsPhoto): [number, number, number] | null {
  if (!CORRECTED_SOURCES.includes(p.time?.correction_source)) return null;
  const m = LOCAL_CLOCK.exec(String(p.time.corrected_local ?? ''));
  if (!m) return null;
  const [h, mi, s] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (h > 23 || mi > 59 || s > 59) return null;
  return [h, mi, s];
}

/** Why a photo is left off the clock. Fixed strings: the clock has a sentence for each. */
export const REASONS = {
  none: 'correction_source none',
  noSource: 'correction_source missing',
  unknownSource: 'correction_source unknown',
  unreadable: 'corrected_local unreadable',
  cropsDisagree: 'crops disagree on corrected time',
} as const;

function exclusionReason(p: AnalyticsPhoto): string {
  const src: unknown = p.time?.correction_source;
  if (typeof src === 'string' && CORRECTED_SOURCES.includes(src)) return REASONS.unreadable;
  if (src === 'none') return REASONS.none;
  if (typeof src !== 'string' || !src) return REASONS.noSource;
  return REASONS.unknownSource;
}

const pad = (n: number) => String(n).padStart(2, '0');
const exp = (p: AnalyticsPhoto, k: string): unknown => (p.exposure as Record<string, unknown> | undefined)?.[k];
const coverage = (of: number, missing: readonly string[]): Coverage => ({ counted: of - missing.length, of, missing: [...missing] });
const TEXT_FIELDS = ['lens'];

/**
 * The frame's value for an exposure field: what its photos carry, or null when none does.
 * Numbers must be finite; text is trimmed and must be non-empty. Photos of one exposure
 * that carry different values throw AnalyticsDataError.
 */
export function frameValue(frame: readonly AnalyticsPhoto[], field: string): number | string | null {
  const vals: [string, number | string][] = [];
  for (const p of frame) {
    const v = exp(p, field);
    if (TEXT_FIELDS.includes(field)) {
      if (typeof v === 'string' && v.trim()) vals.push([p.id, v.trim()]);
    } else if (num(v)) vals.push([p.id, v]);
  }
  if (!vals.length) return null;
  if (vals.some(([, v]) => v !== vals[0][1]))
    throw new AnalyticsDataError([`photos of one exposure disagree on exposure.${field}: ${vals.map(([i, v]) => `${i} ${JSON.stringify(v)}`).join(', ')}`]);
  return vals[0][1];
}

function frameStack(frame: readonly AnalyticsPhoto[]): AnalyticsPhoto['stack'] | null {
  const stacks = frame.filter((p) => p.stack && typeof p.stack === 'object');
  if (!stacks.length) return null;
  if (stacks.some((p) => canon(p.stack) !== canon(stacks[0].stack)))
    throw new AnalyticsDataError([`photos of one exposure carry different stack records: ${stacks.map((q) => q.id).join(', ')}`]);
  return stacks[0].stack!;
}

/** JSON with object keys sorted, for exact comparison. */
function canon(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canon).join(',')}]`;
  if (x && typeof x === 'object')
    return `{${Object.keys(x).sort(cmp).map((k) => `${JSON.stringify(k)}:${canon((x as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(x);
}

function ledger(frames: AnalyticsPhoto[][], clk: Analytics['exposure_clock']): Analytics['exposure_ledger'] {
  const fids = frames.map((f) => f[0].id);
  const n = frames.length;
  const entries: LedgerEntry[] = [];
  const withheld: Withheld[] = [];
  entries.push({ id: 'frames', value: n, unit: 'frames', op: 'count', source: 'exif', inputs: fids, coverage: coverage(n, []) });

  // Shutter-open total: a declared stack contributes its total exposure; a frame without a
  // shutter time, or a stack without its total, withholds the total rather than undercounting it.
  let total = 0;
  const missing: string[] = [];
  const stacked: string[] = [];
  for (const f of frames) {
    const fid = f[0].id;
    const st = frameStack(f);
    if (st) {
      if (num(st.total_exposure_s)) {
        total += st.total_exposure_s;
        stacked.push(fid);
      } else if (num(st.per_frame_shutter_s) && Number.isInteger(st.frames)) {
        total += st.per_frame_shutter_s * (st.frames as number);
        stacked.push(fid);
      } else missing.push(fid);
      continue;
    }
    const sh = frameValue(f, 'shutter_s');
    if (sh === null) missing.push(fid);
    else total += sh as number;
  }
  if (missing.length) withheld.push({ id: 'shutter-open', reason: 'exposure-missing', coverage: coverage(n, missing) });
  else
    entries.push({
      id: 'shutter-open', value: round(total), unit: 's', op: 'sum', source: 'exif',
      inputs: fids, stacks_counted: stacked, coverage: coverage(n, []),
    });

  const extreme = (id: string, field: string, unit: string) => {
    const vals: [number, string][] = [];
    const lacking: string[] = [];
    for (const f of frames) {
      const v = frameValue(f, field);
      if (v === null) lacking.push(f[0].id);
      else vals.push([v as number, f[0].id]);
    }
    if (!vals.length) {
      withheld.push({ id, reason: 'exposure-missing', coverage: coverage(n, lacking) });
      return;
    }
    const best = Math.max(...vals.map(([v]) => v));
    entries.push({
      id, value: best, unit, op: 'max', source: 'exif',
      inputs: vals.filter(([v]) => v === best).map(([, i]) => i).sort(cmp), coverage: coverage(n, lacking),
    });
  };
  extreme('longest-exposure', 'shutter_s', 's');
  extreme('highest-iso', 'iso', 'ISO');

  // Latest local time: the placed exposure furthest past noon, from the clock's own placement.
  const ticks = clk.included;
  const placedFrames = new Set(ticks.map((e) => e.frame));
  const unplaced = fids.filter((id) => !placedFrames.has(id));
  if (ticks.length) {
    const pastNoon = (e: ClockEntry) => {
      const [h, m, s] = e.local.split(':').map(Number);
      return ((((h - 12) % 24) + 24) % 24) * 3600 + m * 60 + s;
    };
    const best = Math.max(...ticks.map(pastNoon));
    const top = ticks.filter((e) => pastNoon(e) === best).sort((a, b) => cmp(a.id, b.id));
    entries.push({
      id: 'latest-local-time', value: top[0].local, unit: 'local time', op: 'latest-past-noon',
      source: 'exif, corrected', inputs: top.map((e) => e.id), coverage: coverage(n, unplaced),
    });
  } else withheld.push({ id: 'latest-local-time', reason: 'no-corrected-clock', coverage: coverage(n, unplaced) });
  withheld.push({ id: 'coldest-shoot', reason: 'no-weather-at-capture' });
  withheld.push({ id: 'highest-shoot', reason: 'no-verified-position' });
  return { entries, withheld };
}

/** Ticks (one per placed exposure) and the photos left off, each photo judged by its own clock. */
function clock(frames: AnalyticsPhoto[][]): [Analytics['exposure_clock'], Analytics['histograms']['hour_of_day']] {
  const included: ClockEntry[] = [];
  const excluded: ClockExclusion[] = [];
  const reasons: Record<string, number> = {};
  const leftIds: string[] = [];
  for (const f of frames) {
    const own = f.map((p) => [p, localClock(p)] as const);
    let placed = own.filter(([, c]) => c !== null) as (readonly [AnalyticsPhoto, [number, number, number]])[];
    let left = own.filter(([, c]) => c === null).map(([p]) => [p, exclusionReason(p)] as [AnalyticsPhoto, string]);
    if (new Set(placed.map(([, c]) => c.join(':'))).size > 1) {
      left = [...left, ...placed.map(([p]) => [p, REASONS.cropsDisagree] as [AnalyticsPhoto, string])].sort((a, b) => cmp(a[0].id, b[0].id));
      placed = [];
    }
    if (placed.length) {
      const [h, m, s] = placed[0][1];
      const sh = frameValue(f, 'shutter_s');
      included.push({
        id: placed[0][0].id, frame: f[0].id, photos: placed.map(([p]) => p.id),
        local: `${pad(h)}:${pad(m)}:${pad(s)}`, minute: round(h * 60 + m + s / 60, 4),
        correction_sources: [...new Set(placed.map(([p]) => p.time.correction_source as string))].sort(cmp),
        shutter_s: sh === null ? null : (sh as number),
      });
    }
    const groups = new Map<string, string[]>();
    for (const [p, why] of left) {
      if (!groups.has(why)) groups.set(why, []);
      groups.get(why)!.push(p.id);
    }
    for (const [why, ids] of groups) {
      excluded.push({ id: ids[0], frame: f[0].id, photos: ids, reason: why });
      reasons[why] = (reasons[why] ?? 0) + ids.length;
      leftIds.push(...ids);
    }
  }
  included.sort((a, b) => a.minute - b.minute || cmp(a.id, b.id));
  const counts = new Array<number>(24).fill(0);
  for (const e of included) counts[Math.floor(e.minute / 60)] += 1;
  const sortedReasons = Object.fromEntries(Object.entries(reasons).sort(([a], [b]) => cmp(a, b)));
  const nPhotos = frames.reduce((k, f) => k + f.length, 0);
  return [
    { included, excluded, excluded_by_reason: sortedReasons, coverage: coverage(nPhotos, leftIds), arcs: [], arcs_note: ARCS_NOTE },
    { counts, exposures: included.length, photos_left_off: leftIds.length },
  ];
}

function focal(frames: AnalyticsPhoto[][]): Analytics['histograms']['focal_35mm'] {
  const buckets = new Map<number, string[]>();
  const missing: string[] = [];
  for (const f of frames) {
    const v = frameValue(f, 'focal_35mm');
    if (v === null) {
      missing.push(f[0].id);
      continue;
    }
    if (!buckets.has(v as number)) buckets.set(v as number, []);
    buckets.get(v as number)!.push(f[0].id);
  }
  return {
    unit: 'mm, 35 mm equivalent', source: 'exif',
    values: [...buckets.entries()].sort(([a], [b]) => a - b).map(([mm, ids]) => ({ mm, frames: ids.length, inputs: [...ids].sort(cmp) })),
    coverage: coverage(frames.length, missing),
  };
}

function lens(frames: AnalyticsPhoto[][]): Analytics['histograms']['lens'] {
  const buckets = new Map<string, string[]>();
  const missing: string[] = [];
  for (const f of frames) {
    const v = frameValue(f, 'lens');
    if (v === null) {
      missing.push(f[0].id);
      continue;
    }
    if (!buckets.has(v as string)) buckets.set(v as string, []);
    buckets.get(v as string)!.push(f[0].id);
  }
  const values = [...buckets.entries()].map(([l, ids]) => ({ lens: l, frames: ids.length, inputs: [...ids].sort(cmp) }));
  values.sort((a, b) => b.frames - a.frames || cmp(a.lens, b.lens));
  return { source: 'exif', values, coverage: coverage(frames.length, missing) };
}

/** Linear-light sRGB (0..1) to #rrggbb, rounding half up, as pipeline/stats.py does. */
export function linearToHex(rgb: readonly number[]): string {
  return (
    '#' +
    rgb
      .map((x) => {
        const c = Math.min(1, Math.max(0, x));
        const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
        return Math.min(255, Math.max(0, Math.floor(v * 255 + 0.5))).toString(16).padStart(2, '0');
      })
      .join('')
  );
}

function composition(photos: AnalyticsPhoto[]): Analytics['composition'] {
  const seg = photos.filter((p) => p.composition && typeof p.composition === 'object');
  const notSegmented = photos.filter((p) => !seg.includes(p)).map((p) => p.id);
  const out: Analytics['composition'] = {
    weighting: WEIGHTING,
    computed: 'model',
    photos_segmented: seg.map((p) => p.id),
    photos_not_segmented: notSegmented,
    coverage: coverage(photos.length, notSegmented),
  };
  if (!seg.length) return out;
  const models = [...new Set(seg.map((p) => String(p.composition!.model)))].sort(cmp);
  if (models.length !== 1) throw new AnalyticsDataError([`composition from more than one model: ${models.join(', ')}`]);
  out.model = models[0];
  out.unavailable = [...new Set(seg.flatMap((p) => p.composition!.unavailable ?? []))].sort(cmp);
  const groups = {} as Record<Group, number>;
  for (const g of COMPOSITION_GROUPS) {
    const vals = seg.map((p) => p.composition![g]);
    if (!vals.every(num)) throw new AnalyticsDataError([`composition group ${g} missing on a segmented photo`]);
    groups[g] = round((vals as number[]).reduce((a, b) => a + b, 0) / vals.length);
  }
  out.groups = groups;
  const colours: Partial<Record<Group, string>> = {};
  for (const g of COMPOSITION_GROUPS) {
    let w = 0;
    const acc = [0, 0, 0];
    for (const p of seg) {
      const f = p.composition![g];
      const lin = p.composition!.linear_rgb?.[g];
      if (!num(f) || f <= 0 || !lin) continue;
      w += f;
      for (let k = 0; k < 3; k++) acc[k] += f * lin[k];
    }
    if (w > 0) colours[g] = linearToHex(acc.map((a) => a / w));
  }
  out.colours = colours;
  const checked = seg.filter((p) => p.composition!.check && typeof p.composition!.check === 'object');
  const by = Object.fromEntries(CHECK_VERDICTS.map((v) => [v, checked.filter((p) => p.composition!.check!.verdict === v).length])) as Record<Verdict, number>;
  if (Object.values(by).reduce((a, b) => a + b, 0) !== checked.length) throw new AnalyticsDataError(['a composition check has an unknown verdict']);
  out.check = {
    checked: checked.map((p) => p.id),
    not_checked: seg.filter((p) => !checked.includes(p)).map((p) => p.id),
    by_verdict: by,
    checked_by: [...new Set(checked.map((p) => p.composition!.check!.checked_by))].sort(cmp),
    checker: [...new Set(checked.map((p) => p.composition!.check!.checker))].sort(cmp),
    misread: checked
      .filter((p) => p.composition!.check!.verdict !== 'right')
      .map((p) => ({ id: p.id, verdict: p.composition!.check!.verdict, note: p.composition!.check!.note })),
  };
  return out;
}

/** The whole analytics object, from the photos alone. The analysed set is displayable(photos). */
export function computeAnalytics(photos: readonly Photo[] = content.photos): Analytics {
  const kept = displayable(photos as Photo[]) as AnalyticsPhoto[];
  const frames = framesOf(kept);
  const [clk, hours] = clock(frames); // before the ledger, whose latest local time uses the clock's placement
  return {
    basis: {
      rule: BASIS_RULE,
      photos: kept.map((p) => p.id),
      frames: frames.length,
      same_frame: frames.filter((f) => f.length > 1).map((f) => f.map((p) => p.id)),
      by_curation: Object.fromEntries(SHOWN_CURATION.map((c) => [c, kept.filter((p) => p.curation === c).length])),
      left_out: photos.length - kept.length,
    },
    composition: composition(kept),
    exposure_ledger: ledger(frames, clk),
    exposure_clock: clk,
    histograms: {
      hour_of_day: hours,
      focal_35mm: focal(frames),
      lens: lens(frames),
      withheld: [{ id: 'camera-split', reason: 'camera-bodies-unconfirmed' }],
    },
  };
}

function diff(a: unknown, b: unknown, path: string, out: string[]): void {
  if (out.length > 40) return;
  if (typeof a === 'number' && typeof b === 'number') {
    if (Math.abs(a - b) > TOLERANCE) out.push(`${path}: content.json has ${b}, the photos give ${a}`);
    return;
  }
  if (typeof a === 'string' && typeof b === 'string' && /\.colours\.\w+$/.test(path) && /^#[0-9a-f]{6}$/.test(a) && /^#[0-9a-f]{6}$/.test(b)) {
    const ch = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
    const [x, y] = [ch(a), ch(b)];
    if (x.some((v, i) => Math.abs(v - y[i]) > 1)) out.push(`${path}: content.json has ${b}, the photos give ${a}`);
    return;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      out.push(`${path}: content.json has ${JSON.stringify(b)}, the photos give ${JSON.stringify(a)}`);
      return;
    }
    a.forEach((v, i) => diff(v, b[i], `${path}[${i}]`, out));
    return;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of [...keys].sort(cmp)) {
      if (!(k in (a as object))) out.push(`${path}.${k}: in content.json but not computable from the photos`);
      else if (!(k in (b as object))) out.push(`${path}.${k}: missing from content.json`);
      else diff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`, out);
    }
    return;
  }
  if (a !== b) out.push(`${path}: content.json has ${JSON.stringify(b)}, the photos give ${JSON.stringify(a)}`);
}

/**
 * content.json's analytics, checked against the photos: the site recomputes the
 * whole object and throws AnalyticsDataError on any disagreement.
 */
export function readAnalytics(raw: unknown, photos: readonly Photo[] = content.photos): Analytics {
  if (!raw || typeof raw !== 'object') throw new AnalyticsDataError(['content.json has no analytics; run pipeline/run.sh']);
  const mine = computeAnalytics(photos);
  const problems = coverageProblems(mine);
  diff(mine, raw, 'analytics', problems);
  if (problems.length) throw new AnalyticsDataError(problems);
  return raw as Analytics;
}

/** Numbers withheld for a reason unrelated to the photos' fields; they carry no coverage. */
const UNCOMPUTED = ['coldest-shoot', 'highest-shoot', 'camera-split'];

/**
 * Every number states what it stands on: each ledger entry, each withheld ledger number
 * (except the uncomputed ones), both histograms, the clock and the composition carry a
 * coverage whose counts add up over the right set and whose missing ids are in it.
 */
export function coverageProblems(a: Analytics): string[] {
  const out: string[] = [];
  const frames = new Set(framesOfIds(a));
  const photos = new Set(a.basis.photos);
  const check = (where: string, c: Coverage | undefined, set: Set<string>) => {
    if (!c) return void out.push(`${where}: no coverage`);
    if (c.of !== set.size || c.counted + c.missing.length !== c.of) out.push(`${where}: coverage ${c.counted} + ${c.missing.length} missing is not ${set.size}`);
    for (const id of c.missing) if (!set.has(id)) out.push(`${where}: coverage names ${id}, which is not in the set`);
  };
  for (const e of a.exposure_ledger.entries) check(`exposure_ledger.${e.id}`, e.coverage, frames);
  for (const w of a.exposure_ledger.withheld) if (!UNCOMPUTED.includes(w.id)) check(`exposure_ledger.withheld.${w.id}`, w.coverage, frames);
  check('histograms.focal_35mm', a.histograms.focal_35mm.coverage, frames);
  check('histograms.lens', a.histograms.lens.coverage, frames);
  check('exposure_clock', a.exposure_clock.coverage, photos);
  check('composition', a.composition.coverage, photos);
  return out;
}

/** The id naming each frame: its first photo in id order. */
function framesOfIds(a: Analytics): string[] {
  const inGroup = new Set(a.basis.same_frame.flatMap((g) => g.slice(1)));
  return a.basis.photos.filter((id) => !inGroup.has(id));
}

export function contentAnalytics(): Analytics {
  return readAnalytics((content as unknown as { analytics?: unknown }).analytics, content.photos);
}

// --- display helpers -------------------------------------------------------------------------

/** Seconds as a reader would say them: 1/125 s, 30 s, 1 min 35 s, 2 h 31 min. */
export function formatSeconds(s: number): string {
  if (s <= 0) return '0 s';
  if (s < 0.5) return `1/${Math.round(1 / s)} s`;
  if (s < 60) return `${Number.isInteger(s) ? s : Number(s.toFixed(1))} s`;
  const whole = Math.round(s);
  if (whole < 3600) {
    const m = Math.floor(whole / 60);
    const r = whole % 60;
    return r ? `${m} min ${r} s` : `${m} min`;
  }
  const h = Math.floor(whole / 3600);
  const m = Math.round((whole % 3600) / 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** EXIF lens text as written on a lens: "18.0-300.0 mm f/3.5-5.6" -> "18–300 mm f/3.5–5.6". */
export function lensName(raw: string): string {
  return raw.replace(/(\d+)\.0(?!\d)/g, '$1').replace(/(\d)-(\d)/g, '$1–$2');
}

/** Whole percent, or "under 1" for a nonzero share below half a percent. */
export function percent(f: number): string {
  if (f > 0 && f < 0.005) return 'under 1';
  return String(Math.round(f * 100));
}

export const GROUP_LABEL: Record<Group, string> = {
  sky: 'Sky',
  water: 'Water',
  mountain: 'Mountain',
  vegetation: 'Plants',
  building: 'Buildings',
  road: 'Road',
  sand: 'Sand',
  person: 'People',
  other: 'Everything else',
};

/** A photo's display name: its title, or its place. */
export function nameOf(id: string, photos: readonly Photo[] = content.photos): string {
  const p = photos.find((q) => q.id === id);
  return p ? p.title ?? p.place : id;
}

/**
 * A photo as "Title (id)", or the id alone when the photo has no title or place. Titles
 * repeat (two photographs are "Abisko aurora", two "Morocco dunes"), so the exposure
 * ledger names each figure's photographs this way, and every gap (namedIds) names the
 * photographs it lacks this way.
 */
export function titledId(id: string, photos: readonly Photo[] = content.photos): string {
  const n = nameOf(id, photos);
  return n === id ? id : `${n} (${id})`;
}

/** Each id as "Title (id)", or the id alone when the photo has no title or place. */
export function namedIds(ids: readonly string[], photos: readonly Photo[] = content.photos): string {
  return ids.map((id) => titledId(id, photos)).join(', ');
}

/** "all 13 exposures" or "12 of 13 exposures". */
export function coveredText(c: Coverage, plural: string): string {
  return c.counted === c.of ? `all ${c.of} ${plural}` : `${c.counted} of ${c.of} ${plural}`;
}

/**
 * The gap in a number's data as a sentence, or '' when there is none. Every missing frame
 * is named unless it is all of them:
 * "No ISO on record for 1 of 13 exposures: Hallstatt lakefront (hallstatt-feb-20250224-001)."
 * "No ISO on record for any of the 13 exposures."
 */
export function gapText(c: Coverage, what: string, photos: readonly Photo[] = content.photos, plural = 'exposures'): string {
  const k = c.missing.length;
  if (!k) return '';
  if (k === c.of) return `No ${what} for any of the ${c.of} ${plural}.`;
  return `No ${what} for ${k} of ${c.of} ${plural}: ${namedIds(c.missing, photos)}.`;
}

/** Point on a 24-hour dial: midnight at the top, clockwise. */
export function dialPoint(minute: number, r: number, cx = 0, cy = 0): [number, number] {
  const a = (minute / 1440) * 2 * Math.PI;
  // `+ 0` turns -0 into 0.
  return [round(cx + r * Math.sin(a), 3) + 0, round(cy - r * Math.cos(a), 3) + 0];
}

/**
 * The analytics a component renders: content.json's by default; with `analytics`
 * and/or `photos` given (a preview or a planted test), those, checked the same way.
 */
export function analyticsFor(raw?: unknown, photos?: readonly Photo[]): { a: Analytics; photos: readonly Photo[] } {
  if (raw === undefined && photos === undefined) return { a: contentAnalytics(), photos: content.photos };
  const ps = photos ?? content.photos;
  const src = raw === undefined ? (content as unknown as { analytics?: unknown }).analytics : raw;
  return { a: readAnalytics(src, ps), photos: ps };
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** Small counts in words, larger ones in figures. */
export function countWord(n: number): string {
  return n >= 0 && n < WORDS.length ? WORDS[n] : String(n);
}
