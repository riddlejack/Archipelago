// Journey numbers (T11): the pure part, tested in scripts/journey-numbers.test.mjs.
// The pipeline stage pipeline/journey.py writes content.json's `journey`: the
// semester's numbers, each naming the records it was computed from (timeline
// segments or cleared travel legs), how it was computed, the evidence status of
// those records and whether any of them is an estimate.
//
// This module does not take the pipeline's word for any of that. readJourney()
// recomputes every number from the records it names, checks that it names every
// record of its kind, recomputes its status and whether it is estimated, and
// throws JourneyDataError listing every disagreement, so the page does not build.
// A number whose legs include an estimated distance therefore cannot reach the
// page marked as anything but estimated, and shownNumbers() puts the word
// "estimated" into the text of every estimated number (and checks that it did).
//
// Numbers describe recorded travel. A trip missing from the timeline is missing
// from every number, which the component says under the list.
import { content, displayable, type Photo } from '../../lib/content.ts';

export const MODES = ['flight', 'rail', 'bus', 'car', 'ferry', 'walk'] as const;
export const LEG_STATUSES = ['flown', 'booked-unused', 'estimated'] as const;
export const TAKEN: readonly string[] = ['flown', 'estimated'];
export const DISTANCE_SOURCES = ['great-circle', 'route', 'estimated'] as const;
export const DURATION_SOURCES = ['record', 'estimated'] as const;
const LEG_KEYS = ['id', 'trip', 'from', 'to', 'mode', 'date', 'status', 'distance_km', 'distance_source', 'duration_min', 'duration_source'];

/** Evidence status, weakest last. `counted` is the site's own photo count. */
export const STATUSES = ['supported', 'reported', 'derived', 'estimated', 'counted'] as const;
export type Status = (typeof STATUSES)[number];
const RANK: Record<string, number> = { supported: 0, reported: 1, derived: 2, estimated: 3 };

export type Mode = (typeof MODES)[number];
export type Op = 'span' | 'sum' | 'span-minus-sum' | 'count' | 'chains';
export type Field = 'nights' | 'distance_km' | 'duration_min';

export interface Scope {
  base: string;
  name: string;
  start: string;
  end: string;
  status: 'supported' | 'reported';
  recorded_nights: number;
  recorded_nights_status: string;
}

export interface Segment {
  id: string;
  start: string;
  end: string;
  nights: number;
  status: 'supported' | 'reported';
  nights_status: 'supported' | 'reported' | 'derived';
}

export interface Leg {
  id: string;
  trip: string;
  from: string;
  to: string;
  mode: Mode;
  date: string;
  status: (typeof LEG_STATUSES)[number];
  distance_km?: number;
  distance_source?: (typeof DISTANCE_SOURCES)[number];
  duration_min?: number;
  duration_source?: (typeof DURATION_SOURCES)[number];
}

export interface JourneyNumber {
  id: string;
  value: number;
  unit: string;
  op: Op;
  field?: Field;
  inputs: { kind: 'scope' | 'segments' | 'legs'; ids: string[] };
  status: Exclude<Status, 'counted'>;
  estimated: boolean;
  source: 'timeline' | 'legs';
  basis?: { distance_source?: Record<string, number>; duration_source?: Record<string, number>; modes?: string[] };
}

export interface Journey {
  scope: Scope;
  segments: Segment[];
  legs: Leg[];
  numbers: JourneyNumber[];
  withheld: { id: string; reason: string; legs?: string[] }[];
}

/**
 * What each number is, as the pipeline computes it: unit, operation, the records it
 * must use (all of them) and the field it sums. A number the site has no entry for
 * fails the build rather than rendering without copy.
 */
interface Spec {
  unit: string;
  op: Op;
  field?: Field;
  kind: 'scope' | 'segments' | 'legs';
  source: 'timeline' | 'legs';
  select: (j: Journey, scopeTrips: Set<string>) => string[];
}

const stays = (j: Journey) => j.segments.filter((g) => g.nights > 0).map((g) => g.id);
const legsWhere = (pred: (l: Leg) => boolean) => (j: Journey, scopeTrips: Set<string>) =>
  j.legs.filter((l) => scopeTrips.has(l.trip) && pred(l)).map((l) => l.id);
const takenFlight = (l: Leg) => l.mode === 'flight' && TAKEN.includes(l.status);

export const SPECS: Record<string, Spec> = {
  'semester-nights': { unit: 'nights', op: 'span', kind: 'scope', source: 'timeline', select: (j) => [j.scope.base] },
  'nights-away': { unit: 'nights', op: 'sum', field: 'nights', kind: 'segments', source: 'timeline', select: stays },
  'vienna-nights': { unit: 'nights', op: 'span-minus-sum', field: 'nights', kind: 'segments', source: 'timeline', select: stays },
  'trips-away': { unit: 'trips', op: 'chains', kind: 'segments', source: 'timeline', select: stays },
  'flights-taken': { unit: 'flights', op: 'count', kind: 'legs', source: 'legs', select: legsWhere(takenFlight) },
  'flight-km': { unit: 'km', op: 'sum', field: 'distance_km', kind: 'legs', source: 'legs', select: legsWhere(takenFlight) },
  'flight-time': { unit: 'min', op: 'sum', field: 'duration_min', kind: 'legs', source: 'legs', select: legsWhere(takenFlight) },
  'ground-km': {
    unit: 'km',
    op: 'sum',
    field: 'distance_km',
    kind: 'legs',
    source: 'legs',
    select: legsWhere((l) => l.mode !== 'flight' && TAKEN.includes(l.status)),
  },
  'flights-booked-unused': {
    unit: 'flights',
    op: 'count',
    kind: 'legs',
    source: 'legs',
    select: legsWhere((l) => l.mode === 'flight' && l.status === 'booked-unused'),
  },
};

/** Display order. The photo count is the site's own and comes last. */
export const ORDER = [
  'semester-nights',
  'nights-away',
  'vienna-nights',
  'trips-away',
  'flights-taken',
  'flight-km',
  'flight-time',
  'ground-km',
  'flights-booked-unused',
  'photos-shown',
] as const;

export class JourneyDataError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`journey: ${problems.join('; ')}`);
    this.name = 'JourneyDataError';
    this.problems = problems;
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (x: unknown): x is Record<string, any> => typeof x === 'object' && x !== null && !Array.isArray(x);
const nonEmpty = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isDate = (x: unknown): x is string => typeof x === 'string' && ISO_DATE.test(x) && !Number.isNaN(Date.parse(`${x}T00:00:00Z`));
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const weakest = (...s: string[]) => s.reduce((a, b) => (RANK[b] > RANK[a] ? b : a));

/** Whether a leg makes a number over `field` an estimate. */
export function legEstimated(l: Leg, field: Field | undefined): boolean {
  if (l.status === 'estimated') return true;
  if (field === 'distance_km') return l.distance_source === 'estimated';
  if (field === 'duration_min') return l.duration_source === 'estimated';
  return false;
}

function checkShape(raw: unknown): string[] {
  const p: string[] = [];
  if (!isObj(raw)) return ['content.json has no journey object; run pipeline/run.sh'];
  const s = raw.scope;
  if (!isObj(s)) p.push('scope is missing');
  else {
    if (!nonEmpty(s.base) || !nonEmpty(s.name)) p.push('scope needs base and name');
    if (!isDate(s.start) || !isDate(s.end) || s.end < s.start) p.push('scope needs start and end dates in order');
    if (s.status !== 'supported' && s.status !== 'reported') p.push('scope status must be supported or reported');
    if (!Number.isInteger(s.recorded_nights)) p.push('scope recorded_nights must be an integer');
  }
  for (const k of ['segments', 'legs', 'numbers', 'withheld']) if (!Array.isArray(raw[k])) p.push(`${k} must be a list`);
  if (p.length) return p;
  const segIds = new Set<string>();
  for (const [i, g] of (raw.segments as unknown[]).entries()) {
    const at = `segment ${isObj(g) && nonEmpty(g.id) ? g.id : `#${i}`}`;
    if (!isObj(g) || !nonEmpty(g.id)) {
      p.push(`${at}: needs an id`);
      continue;
    }
    if (segIds.has(g.id)) p.push(`${at}: duplicate id`);
    segIds.add(g.id);
    if (!isDate(g.start) || !isDate(g.end) || g.end < g.start) p.push(`${at}: needs start and end dates in order`);
    else if (g.nights !== days(g.start, g.end)) p.push(`${at}: nights ${g.nights} disagree with its dates`);
    if (g.status !== 'supported' && g.status !== 'reported') p.push(`${at}: status must be supported or reported`);
    if (!['supported', 'reported', 'derived'].includes(g.nights_status)) p.push(`${at}: unknown nights_status`);
  }
  const legIds = new Set<string>();
  for (const [i, l] of (raw.legs as unknown[]).entries()) {
    const at = `leg ${isObj(l) && nonEmpty(l.id) ? l.id : `#${i}`}`;
    if (!isObj(l) || !nonEmpty(l.id)) {
      p.push(`${at}: needs an id`);
      continue;
    }
    if (legIds.has(l.id)) p.push(`${at}: duplicate id`);
    legIds.add(l.id);
    const extra = Object.keys(l).filter((k) => !LEG_KEYS.includes(k));
    if (extra.length) p.push(`${at}: keys not allowed: ${extra.join(', ')}`);
    if (!nonEmpty(l.trip)) p.push(`${at}: needs a trip`);
    for (const k of ['from', 'to']) {
      if (!nonEmpty(l[k]) || /\d/.test(l[k])) p.push(`${at}: ${k} must be a place name without digits`);
    }
    if (!(MODES as readonly string[]).includes(l.mode)) p.push(`${at}: unknown mode`);
    if (!(LEG_STATUSES as readonly string[]).includes(l.status)) p.push(`${at}: unknown status`);
    if (!isDate(l.date)) p.push(`${at}: date must be YYYY-MM-DD`);
    for (const [f, src, list] of [
      ['distance_km', 'distance_source', DISTANCE_SOURCES],
      ['duration_min', 'duration_source', DURATION_SOURCES],
    ] as const) {
      if ((f in l) !== (src in l)) p.push(`${at}: ${f} and ${src} come together`);
      if (f in l && !(finite(l[f]) && l[f] > 0)) p.push(`${at}: ${f} must be a positive number`);
      if (src in l && !(list as readonly string[]).includes(l[src])) p.push(`${at}: unknown ${src}`);
    }
  }
  const numIds = new Set<string>();
  for (const [i, n] of (raw.numbers as unknown[]).entries()) {
    const at = `number ${isObj(n) && nonEmpty(n.id) ? n.id : `#${i}`}`;
    if (!isObj(n) || !nonEmpty(n.id)) {
      p.push(`${at}: needs an id`);
      continue;
    }
    if (numIds.has(n.id)) p.push(`${at}: duplicate id`);
    numIds.add(n.id);
    if (!(n.id in SPECS)) {
      p.push(`${at}: the site has no copy for this number`);
      continue;
    }
    if (!finite(n.value) || n.value < 0) p.push(`${at}: value must be a number, zero or more`);
    if (typeof n.estimated !== 'boolean') p.push(`${at}: estimated must be true or false`);
    if (!['supported', 'reported', 'derived', 'estimated'].includes(n.status)) p.push(`${at}: unknown status`);
    if (!isObj(n.inputs) || !Array.isArray(n.inputs.ids) || !n.inputs.ids.every(nonEmpty)) p.push(`${at}: inputs must list ids`);
  }
  for (const w of raw.withheld as unknown[]) {
    if (!isObj(w) || !nonEmpty(w.id) || !nonEmpty(w.reason)) p.push('each withheld entry needs an id and a reason');
  }
  return p;
}

/** Recompute one number from its records; every disagreement with the pipeline, as messages. */
export function recheck(n: JourneyNumber, j: Journey): string[] {
  const p: string[] = [];
  const spec = SPECS[n.id];
  const at = `number ${n.id}`;
  if (n.unit !== spec.unit) p.push(`${at}: unit ${n.unit}, expected ${spec.unit}`);
  if (n.op !== spec.op) p.push(`${at}: op ${n.op}, expected ${spec.op}`);
  if ((n.field ?? undefined) !== spec.field) p.push(`${at}: field ${n.field}, expected ${spec.field}`);
  if (n.source !== spec.source) p.push(`${at}: source ${n.source}, expected ${spec.source}`);
  if (n.inputs.kind !== spec.kind) p.push(`${at}: inputs are ${n.inputs.kind}, expected ${spec.kind}`);
  if (p.length) return p;

  const scopeTrips = new Set([j.scope.base, ...j.segments.map((g) => g.id)]);
  const expectedIds = spec.select(j, scopeTrips);
  if (JSON.stringify([...n.inputs.ids].sort()) !== JSON.stringify([...expectedIds].sort())) {
    p.push(`${at}: its inputs are not every record of its kind (${n.inputs.ids.join(', ')} vs ${expectedIds.join(', ')})`);
    return p;
  }
  const segs = new Map(j.segments.map((g) => [g.id, g]));
  const legs = new Map(j.legs.map((l) => [l.id, l]));
  const span = days(j.scope.start, j.scope.end);

  let value: number;
  let status: string;
  let estimated = false;
  if (spec.kind === 'scope') {
    value = span;
    status = j.scope.status;
  } else if (spec.kind === 'segments') {
    const gs = n.inputs.ids.map((id) => segs.get(id)!).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    const sum = gs.reduce((t, g) => t + g.nights, 0);
    const inputStatus = gs.length ? weakest(...gs.map((g) => g.nights_status)) : 'supported';
    if (spec.op === 'sum') {
      value = sum;
      status = inputStatus;
    } else if (spec.op === 'span-minus-sum') {
      value = span - sum;
      status = weakest('derived', j.scope.status, inputStatus);
    } else {
      value = gs.filter((g, i) => i === 0 || gs[i - 1].end !== g.start).length;
      status = weakest('derived', inputStatus);
    }
  } else {
    const ls = n.inputs.ids.map((id) => legs.get(id)!);
    if (spec.op === 'count') value = ls.length;
    else {
      const lacking = ls.filter((l) => l[spec.field as 'distance_km' | 'duration_min'] === undefined).map((l) => l.id);
      if (lacking.length) {
        p.push(`${at}: legs ${lacking.join(', ')} have no ${spec.field}; the total would be short`);
        return p;
      }
      value = ls.reduce((t, l) => t + (l[spec.field as 'distance_km' | 'duration_min'] as number), 0);
    }
    estimated = n.id !== 'flights-booked-unused' && ls.some((l) => legEstimated(l, spec.field));
    status = estimated ? 'estimated' : 'supported';
  }
  const tol = spec.field === 'distance_km' ? 0.051 : 0;
  if (Math.abs(value - n.value) > tol) p.push(`${at}: value ${n.value} does not match its records (${value})`);
  if (estimated && !n.estimated) p.push(`${at}: its records include an estimate but it is not marked estimated`);
  if (n.estimated !== (n.status === 'estimated')) p.push(`${at}: estimated is ${n.estimated} but status is ${n.status}`);
  if (status !== n.status) p.push(`${at}: status ${n.status}, but its records give ${status}`);
  return p;
}

/** The journey from content.json, checked and recomputed. Throws JourneyDataError on any problem. */
export function readJourney(raw: unknown): Journey {
  const problems = checkShape(raw);
  if (problems.length) throw new JourneyDataError(problems);
  const j = raw as Journey;
  const segIds = new Set(j.segments.map((g) => g.id));
  const legIds = new Set(j.legs.map((l) => l.id));
  for (const n of j.numbers) {
    const known = n.inputs.kind === 'segments' ? segIds : n.inputs.kind === 'legs' ? legIds : new Set([j.scope.base]);
    const missing = n.inputs.ids.filter((id) => !known.has(id));
    if (missing.length) problems.push(`number ${n.id}: inputs not in the journey: ${missing.join(', ')}`);
    else problems.push(...recheck(n, j));
  }
  if (problems.length) throw new JourneyDataError(problems);
  return j;
}

/** The journey in the committed content set. */
export function contentJourney(): Journey {
  return readJourney((content as unknown as { journey?: unknown }).journey);
}

// --- copy -----------------------------------------------------------------------------------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2025-01-14" -> "January 14, 2025". */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** "January 14 to May 10, 2025", or with both years when they differ. */
export function dateRange(a: string, b: string): string {
  const [ya] = a.split('-');
  const [yb] = b.split('-');
  const start = longDate(a);
  return ya === yb ? `${start.slice(0, start.lastIndexOf(','))} to ${longDate(b)}` : `${start} to ${longDate(b)}`;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

function listWords(words: string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

const MODE_WORDS: Record<string, string> = { rail: 'train', bus: 'bus', car: 'car', ferry: 'ferry', walk: 'on foot' };

/**
 * How a distance or duration total was measured, from the count of legs per source:
 * one source gives its full description, several give "great-circle for 12 flights,
 * estimated for 1".
 */
function basisLine(counts: Record<string, number> | undefined, kind: 'distance' | 'duration', noun: [string, string]): string | null {
  const entries = Object.entries(counts ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));
  if (entries.length === 0) return null;
  const whole = kind === 'distance' ? DISTANCE_WHOLE : DURATION_WHOLE;
  const part = kind === 'distance' ? DISTANCE_PART : DURATION_PART;
  if (entries.length === 1) return whole[entries[0][0]] ?? entries[0][0];
  const text = entries.map(([k, c]) => `${part[k] ?? k} for ${c} ${plural(c, noun[0], noun[1])}`).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const DISTANCE_WHOLE: Record<string, string> = {
  'great-circle': 'Great-circle distance from departure to arrival',
  route: 'Measured along the route',
  estimated: 'Estimated distances',
};
const DISTANCE_PART: Record<string, string> = { 'great-circle': 'great-circle', route: 'measured along the route', estimated: 'estimated' };
const DURATION_WHOLE: Record<string, string> = { record: 'Durations as recorded', estimated: 'Estimated durations' };
const DURATION_PART: Record<string, string> = { record: 'as recorded', estimated: 'estimated' };

const SOURCE_STATUS: Record<string, string> = {
  'timeline supported': 'Travel timeline, supported by records',
  'timeline reported': 'Travel timeline, reported but not documented',
  'timeline derived': 'Derived from the travel timeline',
  'legs supported': 'Travel records',
  'legs estimated': 'Travel records, estimated',
  'site counted': 'Counted from the photographs on this site',
};

/** One number as the component shows it. */
export interface ShownNumber {
  id: string;
  /** The figure, formatted: "116", "12,345", "31.5". */
  figure: string;
  /** What the figure counts, with its unit: "nights away from Vienna". */
  label: string;
  /** "estimated" for an estimated number, else null. The component prints it beside the figure. */
  qualifier: 'estimated' | null;
  detail: string | null;
  provenance: string;
  status: Status;
  estimated: boolean;
  /** The row as one line of text; contains "estimated" whenever the number is estimated. */
  text: string;
}

function copyFor(n: JourneyNumber, j: Journey): { figure: string; label: string; detail: string | null } {
  const v = n.value;
  const place = j.scope.name.split(',')[0].trim();
  const int = (x: number) => Math.round(x).toLocaleString('en-US');
  switch (n.id) {
    case 'semester-nights':
      return { figure: int(v), label: `${plural(v, 'night', 'nights')} abroad`, detail: null };
    case 'nights-away':
      return { figure: int(v), label: `${plural(v, 'night', 'nights')} away from ${place}`, detail: null };
    case 'vienna-nights':
      return { figure: int(v), label: `${plural(v, 'night', 'nights')} in ${place}`, detail: 'Nights not spent on a trip' };
    case 'trips-away':
      return { figure: int(v), label: `${plural(v, 'trip', 'trips')} out of ${place}`, detail: 'Stays on back-to-back nights count as one trip' };
    case 'flights-taken':
      return { figure: int(v), label: `${plural(v, 'flight', 'flights')} taken`, detail: null };
    case 'flight-km': {
      const routeOnly = Object.keys(n.basis?.distance_source ?? {}).every((k) => k === 'route');
      return {
        figure: int(v),
        label: routeOnly ? 'km flown' : 'flight km',
        detail: basisLine(n.basis?.distance_source, 'distance', ['flight', 'flights']),
      };
    }
    case 'flight-time':
      return {
        figure: (v / 60).toLocaleString('en-US', { maximumFractionDigits: 1 }),
        label: 'flight hours',
        detail: basisLine(n.basis?.duration_source, 'duration', ['flight', 'flights']),
      };
    case 'ground-km':
      return {
        figure: int(v),
        label: `km by ${listWords((n.basis?.modes ?? []).map((m) => MODE_WORDS[m] ?? m))}`,
        detail: basisLine(n.basis?.distance_source, 'distance', ['leg', 'legs']),
      };
    case 'flights-booked-unused':
      return { figure: int(v), label: `${plural(v, 'flight', 'flights')} booked but not taken`, detail: 'Not counted in the flights above' };
    default:
      throw new JourneyDataError([`number ${n.id}: the site has no copy for this number`]);
  }
}

function finish(row: Omit<ShownNumber, 'text'>): ShownNumber {
  const text = [row.figure, row.label, row.qualifier].filter(Boolean).join(' ');
  if (row.estimated && !/\bestimated\b/.test(text)) {
    throw new JourneyDataError([`number ${row.id}: estimated but its text does not say so`]);
  }
  return { ...row, text };
}

/** The photos this build shows from the journey's scope (base and in-scope trips). */
export function photosInScope(j: Journey, photos: readonly Photo[]): Photo[] {
  const trips = new Set([j.scope.base, ...j.segments.map((g) => g.id)]);
  return photos.filter((p) => trips.has(p.trip));
}

/**
 * The rows the component renders, in display order. `photos` are the photos this
 * build displays (displayable() by default; a publish build refuses to build while
 * any of them is not publishable, so it is the same set there).
 */
export function shownNumbers(j: Journey, photos: readonly Photo[] = displayable()): ShownNumber[] {
  const rows: ShownNumber[] = [];
  const byId = new Map(j.numbers.map((n) => [n.id, n]));
  for (const id of ORDER) {
    if (id === 'photos-shown') {
      const count = photosInScope(j, photos).length;
      if (count > 0) {
        rows.push(
          finish({
            id,
            figure: count.toLocaleString('en-US'),
            label: `${plural(count, 'photograph', 'photographs')} from these months`,
            qualifier: null,
            detail: 'Not a count of every photograph taken',
            provenance: SOURCE_STATUS['site counted'],
            status: 'counted',
            estimated: false,
          }),
        );
      }
      continue;
    }
    const n = byId.get(id);
    if (!n) continue;
    const estimated = n.estimated || n.status === 'estimated' || recheckEstimated(n, j);
    const provenance = SOURCE_STATUS[`${n.source} ${n.status}`];
    if (!provenance) throw new JourneyDataError([`number ${n.id}: no provenance line for ${n.source} ${n.status}`]);
    const { figure, label, detail } = copyFor(n, j);
    rows.push(finish({ id, figure, label, qualifier: estimated ? 'estimated' : null, detail, provenance, status: n.status, estimated }));
  }
  return rows;
}

/** Estimated from the legs themselves, whatever the number's own flag says. */
function recheckEstimated(n: JourneyNumber, j: Journey): boolean {
  if (n.inputs.kind !== 'legs' || n.id === 'flights-booked-unused') return false;
  const legs = new Map(j.legs.map((l) => [l.id, l]));
  return n.inputs.ids.some((id) => {
    const l = legs.get(id);
    return l ? legEstimated(l, SPECS[n.id]?.field) : false;
  });
}

/** Under the list: what the numbers cover. */
export const COVERAGE_NOTE = 'These numbers count recorded travel only, so a trip missing from the record is not included.';
