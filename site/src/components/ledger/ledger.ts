// What-It-Took ledger and stories (T6): the pure part, tested in
// scripts/ledger.test.mjs. Stories live in content/photography/stories/<id>.json;
// stories.ts loads them with their data and calls resolveStory().
//
// The rule this module enforces: a number on screen has a source, and the source
// is where the number came from. A story file declares each ledger entry with a
// `source` and, for anything but Jack's own words, a `from` reference that the
// resolver follows to the data (T8's relief ledger, a photo's corrected capture
// time, a generated data file). Typed-in labels and details may not contain
// digits, so no number can enter by hand. An entry without a source, with an
// unknown source, or whose reference disagrees with its declared source fails
// validation, and resolveStory() throws: the page does not build.
//
// Separately, an entry whose source exists but has no valid value yet (a capture
// time with correction_source "none") is withheld with a reason, not shown and not
// an error. Ledger.astro also drops any entry without a source, so a caller that
// bypasses the resolver still cannot render an unsourced number.
import type { BuildMode, Photo } from '../../lib/content';

export const KNOWN_SOURCES = ['dem', 'exif', 'jack', 'light-pollution-atlas', 'open-meteo', 'astronomy', 'plate-solve', 'gfz-kp'] as const;

/** Fields of a photo record a ledger entry may read (source "exif"). */
export const PHOTO_FIELDS = ['time', 'exposure', 'stack.frames', 'stack.total_exposure_s', 'stack.span_s', 'stack.first_frame'] as const;
export type SourceKey = (typeof KNOWN_SOURCES)[number];

export const MEDIA_KINDS = ['setup-photo', 'climb-video', 'failed-attempt', 'frame-sample'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const VIDEO_EXTENSIONS = ['mp4', 'webm', 'm4v'] as const;

/** A ledger entry as it is shown: the schema's ledger_entry plus how to credit it. */
export interface ShownEntry {
  id: string;
  label: string;
  value: number | string;
  unit: string;
  source: SourceKey;
  estimated: boolean;
  detail?: string;
  /** Human name of the source, printed beside the entry. */
  source_label: string;
  source_url?: string;
  /** Further references the source asks to be cited (e.g. the paper beside the dataset). */
  links?: { label: string; url: string }[];
  /** Short licence name, printed after the source; omitted when a notice covers it. */
  licence?: string;
  licence_url?: string;
  /** Attribution the data's licence requires wherever it is shown. */
  notice?: string;
  /** How the entry reads in a one-line ledger, "{value} frames"; absent: the entry is in the full list only. */
  inline?: string;
  /** The record's unrounded metric figure, when it has one (for the display units, units.ts). */
  exact?: number;
}

export type WithheldReason = 'time-uncorrected' | 'photo-withheld';

export interface WithheldEntry {
  id: string;
  label: string;
  source: string;
  reason: WithheldReason;
  message: string;
}

export interface StoryMedia {
  kind: MediaKind;
  file: string;
  caption?: string;
  /** Built URL when the file is present in content/photography/stories/, else null. */
  url: string | null;
  /** Built URL of the poster frame, when the story names one and it is present. */
  poster?: string | null;
  /** When the clip was recorded, local wall time as HH:MM plus zone, from the clip's own metadata. */
  recorded?: { hhmm: string; zone: string; source: string } | null;
}

/** A word in Jack's text that the data corrects on screen: shown struck through, with the value beside it. */
export interface Correction {
  text: string;
  value: string;
  note: string;
}

export interface ResolvedStory {
  id: string;
  title: string;
  photos: string[];
  text: string | null;
  text_status: 'draft' | 'approved';
  /** False when any of the story's photos may not be shown (rejected, uncleared friends, wrong version). */
  visible: boolean;
  shown: ShownEntry[];
  withheld: WithheldEntry[];
  media: StoryMedia[];
  relief: string | null;
  corrections: Correction[];
}

/** The parts of T8's generated relief data the resolver reads. */
export interface ReliefLike {
  ledger: { id: string; label: string; value: number | string; unit: string; source: string; estimated?: boolean }[];
  attribution: string[];
  sources: { name: string; url: string; licence: string; licence_url?: string; notice?: string }[];
}

/** A generated data file beside the stories (content/photography/stories/data/<name>.json). */
export interface DataFileLike {
  ledger?: { id: string; label: string; value: number | string; unit: string; source: string; estimated?: boolean; [k: string]: unknown }[];
  dataset?: { name?: string; doi_url?: string; paper_url?: string; licence?: string; licence_short?: string; licence_url?: string; notice?: string; citations?: string[] };
  [k: string]: unknown;
}

export interface Deps {
  photos: readonly Photo[];
  isDisplayable: (p: Photo) => boolean;
  /** T8's relief data for a region; throws when the region has none. */
  relief: (region: string) => ReliefLike;
  reliefRegions: readonly string[];
  /** Generated data files by name (file name without .json). */
  data: Readonly<Record<string, unknown>>;
  /** Media present on disk, by path relative to content/photography/stories/, to its built URL. */
  media: Readonly<Record<string, string>>;
}

export class StoryDataError extends Error {
  readonly story: string;
  readonly problems: string[];
  constructor(story: string, problems: string[]) {
    super(`story "${story}": ${problems.join('; ')}`);
    this.name = 'StoryDataError';
    this.story = story;
    this.problems = problems;
  }
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const nonEmpty = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';

/** A usable source: a non-empty string. Ledger.astro renders nothing without one. */
export function hasSource(e: { source?: unknown }): boolean {
  return nonEmpty(e.source);
}

/** A usable value: a finite number or a non-empty string. */
export function hasValue(e: { value?: unknown }): boolean {
  return (typeof e.value === 'number' && Number.isFinite(e.value)) || nonEmpty(e.value);
}

/** The entries Ledger.astro may render: a source and a value, nothing else. */
export function renderable<T extends { source?: unknown; value?: unknown }>(entries: readonly T[]): T[] {
  return entries.filter((e) => hasSource(e) && hasValue(e));
}

/**
 * Every problem with a story file, as messages; empty when it is valid. Checks
 * shape only; references are followed by resolveStory().
 */
export function validateStoryFile(file: unknown): string[] {
  const p: string[] = [];
  if (!isObj(file)) return ['story file is not an object'];
  if (!nonEmpty(file.id) || !SLUG.test(file.id)) p.push('id must be a lower-case slug');
  if (!nonEmpty(file.title)) p.push('title is missing');
  if (!Array.isArray(file.photos) || file.photos.length === 0 || !file.photos.every(nonEmpty)) {
    p.push('photos must list at least one photo id');
  }
  if (file.text_status !== 'draft' && file.text_status !== 'approved') p.push('text_status must be "draft" or "approved"');
  if (file.text !== undefined && !nonEmpty(file.text)) p.push('text, when present, must be non-empty');
  if (file.text_status === 'approved' && !nonEmpty(file.text)) p.push('approved text_status without text');
  if (nonEmpty(file.text) && !(isObj(file.text_source) && nonEmpty(file.text_source.file))) {
    p.push("text needs text_source.file naming the record of Jack's words it comes from");
  }
  if (!Array.isArray(file.ledger)) p.push('ledger must be an array');
  const seen = new Set<string>();
  for (const [i, raw] of (Array.isArray(file.ledger) ? file.ledger : []).entries()) {
    const at = isObj(raw) && nonEmpty(raw.id) ? `ledger entry ${raw.id}` : `ledger entry #${i}`;
    if (!isObj(raw)) {
      p.push(`${at} is not an object`);
      continue;
    }
    if (!nonEmpty(raw.id) || !SLUG.test(raw.id)) p.push(`${at}: id must be a lower-case slug`);
    else if (seen.has(raw.id)) p.push(`${at}: duplicate id`);
    else seen.add(raw.id);
    if (!nonEmpty(raw.label)) p.push(`${at}: label is missing`);
    if (!hasSource(raw)) {
      p.push(`${at} has no source`);
    } else if (!(KNOWN_SOURCES as readonly string[]).includes(raw.source as string)) {
      p.push(`${at}: unknown source "${String(raw.source)}" (known: ${KNOWN_SOURCES.join(', ')})`);
    }
    for (const k of ['label', 'detail'] as const) {
      if (nonEmpty(raw[k]) && /\d/.test(raw[k] as string)) p.push(`${at}: ${k} contains a digit; numbers come from sources, not typed text`);
    }
    if (raw.detail !== undefined && !nonEmpty(raw.detail)) p.push(`${at}: detail, when present, must be non-empty`);
    if (raw.inline !== undefined && !(nonEmpty(raw.inline) && (raw.inline as string).includes('{value}') && !/\d/.test(raw.inline as string))) {
      p.push(`${at}: inline must contain {value} and no digits`);
    }
    const from = raw.from;
    if (from === undefined) {
      // A literal entry: only Jack's own words, quoted.
      if (raw.source !== 'jack') p.push(`${at}: only source "jack" may give a value directly; other sources need "from"`);
      if (!hasValue(raw)) p.push(`${at}: a literal entry needs a value`);
      if (typeof raw.value === 'number') p.push(`${at}: Jack's words are text, not a typed number`);
      if (typeof raw.unit !== 'string') p.push(`${at}: unit must be a string (may be empty)`);
      if (!nonEmpty(raw.quote)) p.push(`${at}: a "jack" entry needs the quote it comes from`);
      else if (nonEmpty(raw.value) && !(raw.quote as string).includes(raw.value as string)) {
        p.push(`${at}: the value is not in the quote`);
      }
    } else if (!isObj(from)) {
      p.push(`${at}: from must be an object`);
    } else {
      if ('value' in raw || 'unit' in raw) p.push(`${at}: an entry with "from" takes its value and unit from the source`);
      const kinds = ['relief', 'data', 'photo'].filter((k) => k in from);
      if (kinds.length !== 1) p.push(`${at}: from needs exactly one of relief, data, photo`);
      else if (kinds[0] === 'photo') {
        if (!nonEmpty(from.photo)) p.push(`${at}: from.photo is empty`);
        if (!(PHOTO_FIELDS as readonly string[]).includes(from.field as string)) p.push(`${at}: from.field must be one of ${PHOTO_FIELDS.join(', ')}`);
        if (raw.source !== 'exif') p.push(`${at}: a photo field's source is "exif"`);
      } else {
        if (!nonEmpty(from[kinds[0]])) p.push(`${at}: from.${kinds[0]} is empty`);
        if (!nonEmpty(from.entry)) p.push(`${at}: from.entry is missing`);
      }
    }
  }
  if (file.media !== undefined && !Array.isArray(file.media)) p.push('media must be an array');
  for (const [i, m] of (Array.isArray(file.media) ? file.media : []).entries()) {
    if (!isObj(m) || !(MEDIA_KINDS as readonly string[]).includes(m.kind as string)) {
      p.push(`media #${i}: kind must be one of ${MEDIA_KINDS.join(', ')}`);
      continue;
    }
    if (!nonEmpty(m.file) || m.file.startsWith('/') || m.file.split('/').includes('..')) {
      p.push(`media #${i}: file must be a path inside content/photography/stories/`);
    } else if (m.kind === 'climb-video' && !VIDEO_EXTENSIONS.some((x) => (m.file as string).toLowerCase().endsWith(`.${x}`))) {
      p.push(`media #${i}: a video must be ${VIDEO_EXTENSIONS.join(', ')}`);
    }
    if (m.caption !== undefined && !nonEmpty(m.caption)) p.push(`media #${i}: caption, when present, must be non-empty`);
    if (nonEmpty(m.caption) && /\d/.test(m.caption as string)) p.push(`media #${i}: caption contains a digit; numbers come from sources`);
    if (m.poster !== undefined && (!nonEmpty(m.poster) || m.poster.startsWith('/') || m.poster.split('/').includes('..'))) {
      p.push(`media #${i}: poster must be a path inside content/photography/stories/`);
    }
    if (m.recorded_local !== undefined && !(nonEmpty(m.recorded_local) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?[+-]\d{2}:\d{2}$/.test(m.recorded_local) && nonEmpty(m.recorded_source))) {
      p.push(`media #${i}: recorded_local must be an ISO local time with its offset, and needs recorded_source`);
    }
  }
  if (file.corrections !== undefined && !Array.isArray(file.corrections)) p.push('corrections must be an array');
  for (const [i, c] of (Array.isArray(file.corrections) ? file.corrections : []).entries()) {
    if (!isObj(c) || !nonEmpty(c.text) || !isObj(c.from) || !nonEmpty(c.from.photo) || !(PHOTO_FIELDS as readonly string[]).includes(c.from.field as string)) {
      p.push(`correction #${i}: needs text and from.photo with a field of ${PHOTO_FIELDS.join(', ')}`);
      continue;
    }
    if (!nonEmpty(file.text) || !(file.text as string).includes(c.text as string)) p.push(`correction #${i}: "${c.text}" is not in the text`);
    if (c.note !== undefined && (!nonEmpty(c.note) || /\d/.test(c.note as string))) p.push(`correction #${i}: note must be words, no digits`);
  }
  if (file.relief !== undefined && !nonEmpty(file.relief)) p.push('relief, when present, names a relief region');
  return p;
}

const TIME_SOURCES: Record<string, { label: string; estimated: boolean }> = {
  'gps-exif': { label: 'Camera clock, checked against GPS time', estimated: false },
  manual: { label: 'Camera clock, corrected by Jack', estimated: false },
  'iphone-anchor': { label: 'Camera clock, corrected against iPhone photos', estimated: true },
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The zone's short name at an instant, e.g. "CEST" for Europe/Vienna in summer. */
export function zoneName(tz: string, utc: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date(utc)).find((x) => x.type === 'timeZoneName')?.value ?? '';
  } catch {
    return '';
  }
}

/** A zone name for a fixed ISO offset in central Europe, where the room's clips were recorded. */
function offsetZone(iso: string): string {
  const m = /([+-]\d{2}):(\d{2})$/.exec(iso);
  if (!m) return '';
  return m[1] === '+01' ? 'CET' : m[1] === '+02' ? 'CEST' : `UTC${m[1]}`;
}

/** "1/4 s", "30 s", "16.7 s". */
export function seconds(s: number): string {
  if (s >= 1) return `${Number(s.toFixed(1))} s`;
  const n = Math.round(1 / s);
  return Math.abs(1 / s - n) / n < 0.02 ? `1/${n} s` : `${Number(s.toFixed(2))} s`;
}

/** "00:42" and "April 28, 2025" from an ISO local time, or null. */
export function localClock(iso: string): { hhmm: string; date: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return null;
  return { hhmm: `${m[4]}:${m[5]}`, date: `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` };
}

/** Value and unit as printed: "330 m", "57 µcd/m²", "at least an hour", "−6 °C" (a true minus sign). */
export function formatValue(e: { value: number | string; unit: string }): string {
  const v = typeof e.value === 'number' ? e.value.toLocaleString('en-US').replace(/^-/, '\u2212') : e.value;
  return e.unit ? `${v} ${e.unit}` : v;
}

/**
 * Follow every reference in a story file and return what may be shown. Throws
 * StoryDataError listing every problem when the file is invalid or a reference
 * does not resolve; never fills a gap with a stand-in.
 */
export function resolveStory(file: unknown, deps: Deps): ResolvedStory {
  const problems = validateStoryFile(file);
  const id = isObj(file) && nonEmpty(file.id) ? file.id : '(no id)';
  if (problems.length) throw new StoryDataError(id, problems);
  const f = file as Record<string, any>;

  const photos = new Map(deps.photos.map((p) => [p.id, p]));
  for (const pid of f.photos as string[]) if (!photos.has(pid)) problems.push(`photo ${pid} is not in the content set`);
  const visible = (f.photos as string[]).every((pid) => photos.has(pid) && deps.isDisplayable(photos.get(pid)!));

  const shown: ShownEntry[] = [];
  const withheld: WithheldEntry[] = [];
  for (const e of f.ledger as Record<string, any>[]) {
    const at = `ledger entry ${e.id}`;
    const base = {
      id: e.id as string,
      label: e.label as string,
      source: e.source as SourceKey,
      ...(e.detail ? { detail: e.detail as string } : {}),
      ...(e.inline ? { inline: e.inline as string } : {}),
    };
    if (!e.from) {
      shown.push({ ...base, value: e.value, unit: e.unit, estimated: false, source_label: 'Jack, from memory' });
      continue;
    }
    const from = e.from as Record<string, string>;
    if (from.relief !== undefined) {
      if (!deps.reliefRegions.includes(from.relief)) {
        problems.push(`${at}: no relief data for region "${from.relief}"`);
        continue;
      }
      const r = deps.relief(from.relief);
      const src = r.ledger.find((x) => x.id === from.entry);
      if (!src) {
        problems.push(`${at}: relief "${from.relief}" has no ledger entry "${from.entry}"`);
        continue;
      }
      if (src.source !== e.source) {
        problems.push(`${at}: declared source "${e.source}" but relief entry "${from.entry}" has source "${src.source}"`);
        continue;
      }
      if (!hasValue(src)) {
        problems.push(`${at}: relief entry "${from.entry}" has no value`);
        continue;
      }
      const dem = r.sources.find((s) => /copernicus/i.test(s.name));
      const notice = r.attribution.find((a) => /copernicus/i.test(a));
      if (!dem || !notice) {
        problems.push(`${at}: relief "${from.relief}" does not credit its elevation model`);
        continue;
      }
      shown.push({
        ...base,
        value: src.value,
        unit: src.unit,
        estimated: src.estimated === true,
        ...(() => {
          const x = (src as unknown as { exact_m?: unknown }).exact_m;
          return typeof x === 'number' && Number.isFinite(x) ? { exact: x } : {};
        })(),
        source_label: /GLO-30/.test(dem.name) ? 'Copernicus GLO-30 elevation model' : dem.name,
        source_url: dem.licence_url ?? dem.url,
        notice,
      });
    } else if (from.data !== undefined) {
      const d = deps.data[from.data] as DataFileLike | undefined;
      if (!isObj(d)) {
        problems.push(`${at}: no data file "${from.data}" in content/photography/stories/data/`);
        continue;
      }
      const src = (d.ledger ?? []).find((x) => x.id === from.entry);
      if (!src) {
        problems.push(`${at}: data "${from.data}" has no ledger entry "${from.entry}"`);
        continue;
      }
      if (src.source !== e.source) {
        problems.push(`${at}: declared source "${e.source}" but data entry "${from.entry}" has source "${src.source}"`);
        continue;
      }
      if (!hasValue(src)) {
        problems.push(`${at}: data entry "${from.entry}" has no value`);
        continue;
      }
      const ds = d.dataset ?? {};
      if (!nonEmpty(ds.name) || !nonEmpty(ds.licence)) {
        problems.push(`${at}: data "${from.data}" does not name its dataset and licence`);
        continue;
      }
      const detail = e.source === 'light-pollution-atlas' ? atlasDetail(src) : nonEmpty(src.detail) ? (src.detail as string) : null;
      if (e.source === 'light-pollution-atlas' && !detail) {
        problems.push(`${at}: atlas entry lacks percent_above_natural or data_year`);
        continue;
      }
      shown.push({
        ...base,
        ...(detail ? { detail: e.detail ? `${e.detail}; ${detail}` : detail } : {}),
        value: src.value,
        unit: src.unit,
        estimated: src.estimated === true,
        ...(() => {
          const x = [src.exact_c, src.exact_m, src.speed_ms, src.km].find((v) => typeof v === 'number' && Number.isFinite(v));
          return typeof x === 'number' ? { exact: x } : {};
        })(),
        source_label: e.source === 'light-pollution-atlas' ? `${ds.name} (Falchi et al. 2016)` : ds.name,
        ...(nonEmpty(ds.doi_url) ? { source_url: ds.doi_url } : {}),
        ...(nonEmpty(ds.paper_url) ? { links: [{ label: 'paper', url: ds.paper_url }] } : {}),
        licence: nonEmpty(ds.licence_short) ? ds.licence_short : ds.licence,
        ...(nonEmpty(ds.licence_url) ? { licence_url: ds.licence_url } : {}),
        ...(nonEmpty(ds.notice) ? { notice: ds.notice } : {}),
      });
    } else if (from.photo !== undefined) {
      const ph = photos.get(from.photo);
      if (!ph) {
        problems.push(`${at}: photo ${from.photo} is not in the content set`);
        continue;
      }
      if (!deps.isDisplayable(ph)) {
        withheld.push({ ...base, reason: 'photo-withheld', message: `photo ${ph.id} may not be shown` });
        continue;
      }
      if (from.field !== 'time') {
        const r = photoField(ph, from.field);
        if (typeof r === 'string') {
          problems.push(`${at}: ${r}`);
          continue;
        }
        const detail = [e.detail, r.detail].filter(Boolean).join('; ');
        shown.push({ ...base, ...r, ...(detail ? { detail } : {}) });
        continue;
      }
      const cs = ph.time?.correction_source;
      const how = cs ? TIME_SOURCES[cs] : undefined;
      const clock = ph.time ? localClock(ph.time.corrected_local) : null;
      if (!how || !clock) {
        withheld.push({
          ...base,
          reason: 'time-uncorrected',
          message: `photo ${ph.id} has correction_source "${cs ?? 'missing'}"; its camera clock is not corrected, so no local time is shown (blocked on T1's anchor data)`,
        });
        continue;
      }
      shown.push({
        ...base,
        value: clock.hhmm,
        unit: ph.time.tz ? zoneName(ph.time.tz, ph.time.corrected_utc) : '',
        estimated: how.estimated,
        detail: e.detail ? `${clock.date}; ${e.detail}` : clock.date,
        source_label: how.label,
      });
    }
  }

  const media: StoryMedia[] = ((f.media ?? []) as Record<string, string>[]).map((m) => {
    const clock = m.recorded_local ? localClock(m.recorded_local) : null;
    return {
      kind: m.kind as MediaKind,
      file: m.file,
      ...(m.caption ? { caption: m.caption } : {}),
      url: deps.media[m.file] ?? null,
      poster: m.poster ? (deps.media[m.poster] ?? null) : null,
      recorded: clock ? { hhmm: clock.hhmm, zone: offsetZone(m.recorded_local), source: m.recorded_source } : null,
    };
  });

  const corrections: Correction[] = [];
  for (const c of (f.corrections ?? []) as Record<string, any>[]) {
    const ph = photos.get(c.from.photo);
    const r = ph ? photoField(ph, c.from.field) : `photo ${c.from.photo} is not in the content set`;
    if (typeof r === 'string') problems.push(`correction "${c.text}": ${r}`);
    else corrections.push({ text: c.text, value: String(r.value), note: c.note ?? '' });
  }

  const relief = (f.relief as string | undefined) ?? null;
  if (relief !== null && !deps.reliefRegions.includes(relief)) problems.push(`relief "${relief}" has no generated data`);

  if (problems.length) throw new StoryDataError(id, problems);
  return {
    id: f.id,
    title: f.title,
    photos: f.photos,
    text: f.text ?? null,
    text_status: f.text_status,
    visible,
    shown,
    withheld,
    media,
    relief,
    corrections,
  };
}

type FieldValue = Pick<ShownEntry, 'value' | 'unit' | 'estimated' | 'source_label'> & { detail?: string };

/** A photo record's field as a ledger value, or the reason it has none. Everything is read from the record. */
export function photoField(ph: Photo, field: string): FieldValue | string {
  const st = (ph as Photo & { stack?: Record<string, any> }).stack;
  const e = ph.exposure ?? {};
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  if (field === 'exposure') {
    const parts = [
      num(e.shutter_s) ? seconds(e.shutter_s) : null,
      num(e.aperture) ? `f/${Number(e.aperture.toFixed(1))}` : null,
      num(e.iso) ? `ISO ${e.iso}` : null,
      num(e.focal_mm) ? `${Number(e.focal_mm.toFixed(1))} mm` : null,
    ].filter(Boolean);
    if (parts.length < 2) return `photo ${ph.id} has no exposure in its EXIF`;
    return { value: parts.join(' · '), unit: '', estimated: false, source_label: 'EXIF of the file' };
  }
  if (!st) return `photo ${ph.id} has no stack record`;
  if (st.frames_available !== true) return `photo ${ph.id}'s stack frames are not on file; no frame numbers are shown`;
  const label = `EXIF of the ${st.frames} exported frames`;
  if (field === 'stack.frames') {
    return { value: st.frames, unit: '', estimated: false, source_label: 'The exported frames, counted on disk' };
  }
  if (field === 'stack.total_exposure_s') {
    if (!num(st.total_exposure_s)) return `photo ${ph.id}'s stack has no total exposure`;
    const mix = Array.isArray(st.shutter_counts)
      ? st.shutter_counts.map((c: { shutter_s: number; frames: number }) => `${c.frames} at ${seconds(c.shutter_s)}`)
      : [];
    return {
      value: Number(st.total_exposure_s.toFixed(1)),
      unit: 's',
      estimated: false,
      source_label: label,
      ...(mix.length ? { detail: `${mix.join(' and ')}, added up` } : {}),
    };
  }
  if (field === 'stack.span_s') {
    if (!num(st.span_s)) return `photo ${ph.id}'s stack has no span`;
    return { value: Math.round(st.span_s), unit: 's', estimated: false, source_label: label, detail: "from the first frame's shutter opening to the last one's closing" };
  }
  if (field === 'stack.first_frame') {
    const clock = typeof st.first_frame_local === 'string' ? localClock(st.first_frame_local) : null;
    const how = st.frame_clock ? TIME_SOURCES[st.frame_clock] : undefined;
    if (!clock || !how) return `photo ${ph.id}'s frames have no corrected clock`;
    return {
      value: clock.hhmm,
      unit: ph.time?.tz ? zoneName(ph.time.tz, ph.time.corrected_utc) : '',
      estimated: how.estimated,
      source_label: `${label}; ${how.label.charAt(0).toLowerCase()}${how.label.slice(1)}`,
      detail: clock.date,
    };
  }
  return `unknown field ${field}`;
}

function atlasDetail(src: Record<string, unknown>): string | null {
  const pct = src.percent_above_natural;
  const year = src.data_year;
  if (typeof pct !== 'number' || !Number.isFinite(pct) || typeof year !== 'number' || !Number.isInteger(year)) return null;
  return `about ${pct}% brighter than a natural night sky, straight overhead (modeled from ${year} satellite data)`;
}

/**
 * What the story's text looks like in a build: approved text always; draft text
 * with the draft badge in a local build; nothing at all in a publish build, so
 * drafted words are never published as if Jack had approved them.
 */
export function storyText(s: Pick<ResolvedStory, 'text' | 'text_status'>, mode: BuildMode): { paragraphs: string[]; draft: boolean } | null {
  if (!s.text) return null;
  if (s.text_status === 'draft' && mode === 'publish') return null;
  return { paragraphs: s.text.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean), draft: s.text_status === 'draft' };
}

/** The story as the schema's `story` entity: shown entries only, present media only. */
export function schemaStory(s: ResolvedStory): Record<string, unknown> {
  return {
    id: s.id,
    title: s.title,
    photos: s.photos,
    ledger: s.shown.map(({ label, value, unit, source, estimated }) => ({ label, value, unit, source, estimated })),
    media: s.media.filter((m) => m.url).map(({ kind, file, caption }) => ({ kind, file, ...(caption ? { caption } : {}) })),
    ...(s.text ? { text: s.text } : {}),
    text_status: s.text_status,
  };
}

/** The first playable video of a kind, or null: the video slot renders nothing then. */
export function videoFor(s: Pick<ResolvedStory, 'media'>, kind: MediaKind = 'climb-video'): StoryMedia | null {
  return s.media.find((m) => m.kind === kind && typeof m.url === 'string' && m.url !== '') ?? null;
}
