// Basin relief logic (T8): the pure part of Relief.astro, tested in
// scripts/relief.test.mjs. The data comes from pipeline/terrain.py, which writes
// generated/<region>.json and the hillshade images beside it.
//
// checkRelief() is the site-side gate. It throws ReliefDataError, which fails the
// build, when a region has no generated data, when its DEM has no relief, when an
// image the data names is missing, or when a line, profile or ledger entry is
// inconsistent. Nothing here draws a stand-in: a missing relief is an error, not
// a flat grey box.

export const TOLERANCE_M = 20;

export interface ReliefImage {
  file: string;
  width: number;
  height: number;
  sha256: string;
}

export interface Station {
  role: 'valley' | 'top';
  osm_node: number;
  name: string | null;
  lon: number;
  lat: number;
  ele_dem_m: number;
}

export interface ReliefLine {
  name: string;
  kind: string;
  osm_way: number;
  osm_version: number;
  osm_as_of: string;
  lonlat: [number, number][];
  xy: [number, number][];
  extra: { osm_way: number; xy: [number, number][] }[];
  stations: Station[];
  claim: string;
}

export interface ReliefProfile {
  step_m: number;
  points: [number, number][];
  horizontal_m: number;
  rise_m: number;
  slope_length_m: number;
  cumulative_gain_m: number;
  mean_grade_pct: number | null;
}

export interface LedgerEntry {
  id: string;
  label: string;
  value: number | string;
  unit: string;
  source: string;
  estimated?: boolean;
  [key: string]: unknown;
}

export interface Check {
  role: string;
  diff_m: number;
  tolerance_m: number;
  pass: boolean;
  [key: string]: unknown;
}

export interface ReliefData {
  region: string;
  name: string;
  trips: string[];
  projection: { width_px: number; height_px: number; cell_m: number; width_m: number; height_m: number };
  dem: { min_m: number; max_m: number; surface: string; vertical_datum: string };
  hillshade: { algorithm: string; azimuth_deg: number; altitude_deg: number; images: ReliefImage[] };
  line: ReliefLine | null;
  profile: ReliefProfile | null;
  checks: { endpoints?: Check[]; reference?: Check[] };
  ledger: LedgerEntry[];
  attribution: string[];
  sources: { name: string; url: string; licence: string; notice?: string }[];
}

export class ReliefDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReliefDataError';
  }
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

function fail(region: string, why: string): never {
  throw new ReliefDataError(`relief "${region}": ${why}`);
}

/**
 * Validate one region's generated data. `imageFiles` is the set of file names
 * present in generated/. Returns the data typed, or throws ReliefDataError.
 */
export function checkRelief(region: string, data: unknown, imageFiles: ReadonlySet<string>): ReliefData {
  if (data === undefined || data === null) {
    fail(
      region,
      `no generated data (expected src/atmosphere/relief/generated/${region}.json). ` +
        'Run pipeline/run.sh, or python -m pipeline.terrain build, with the region cached; ' +
        'a relief without real elevation data is not rendered.',
    );
  }
  const d = data as ReliefData;
  if (d.region !== region) fail(region, `file holds region "${String(d.region)}"`);
  const W = d.projection?.width_px;
  const H = d.projection?.height_px;
  if (!finite(W) || !finite(H) || W <= 0 || H <= 0) fail(region, 'projection has no image size');
  if (!finite(d.dem?.min_m) || !finite(d.dem?.max_m) || d.dem.max_m - d.dem.min_m < 1) {
    fail(region, `DEM is flat or missing (${d.dem?.min_m} to ${d.dem?.max_m} m); refusing a flat relief`);
  }
  const images = d.hillshade?.images ?? [];
  if (images.length === 0) fail(region, 'no hillshade image listed');
  for (const im of images) {
    if (!imageFiles.has(im.file)) fail(region, `hillshade image ${im.file} is missing from generated/`);
    if (!finite(im.width) || !finite(im.height) || Math.abs(im.width / im.height - W / H) > 0.01) {
      fail(region, `hillshade image ${im.file} does not match the projection's aspect`);
    }
  }
  for (const c of [...(d.checks?.endpoints ?? []), ...(d.checks?.reference ?? [])]) {
    if (!c.pass || !finite(c.diff_m) || Math.abs(c.diff_m) > TOLERANCE_M) {
      fail(region, `elevation check for ${c.role} did not pass (${c.diff_m} m)`);
    }
  }
  if (d.line) {
    const xy = d.line.xy ?? [];
    if (xy.length < 2) fail(region, 'line has fewer than two points');
    for (const [x, y] of xy) {
      if (!finite(x) || !finite(y) || x < 0 || y < 0 || x > W || y > H) fail(region, `line point ${x}, ${y} is off the image`);
    }
    if (d.line.stations?.length !== 2) fail(region, 'line needs a valley and a top station');
    const p = d.profile;
    if (!p || (p.points ?? []).length < 2) fail(region, 'line has no elevation profile');
    if (!finite(p.rise_m) || p.rise_m <= 0) fail(region, `profile has no rise (${p.rise_m} m)`);
    const [first, last] = [p.points[0], p.points[p.points.length - 1]];
    const [valley, top] = d.line.stations;
    if (Math.abs(first[1] - valley.ele_dem_m) > TOLERANCE_M || Math.abs(last[1] - top.ele_dem_m) > TOLERANCE_M) {
      fail(region, 'profile endpoints disagree with the station elevations');
    }
    if (d.checks?.endpoints?.length !== 2 || d.checks?.reference?.length !== 2) {
      fail(region, 'line was generated without its endpoint and reference checks');
    }
  }
  for (const e of d.ledger ?? []) {
    if (typeof e.source !== 'string' || e.source.trim() === '') fail(region, `ledger entry ${e.id} has no source`);
    if (e.value === undefined || e.value === null || e.value === '') fail(region, `ledger entry ${e.id} has no value`);
  }
  if (!Array.isArray(d.attribution) || d.attribution.length === 0) fail(region, 'no attribution notice');
  return d;
}

/** SVG path through image-pixel points. */
export function linePath(xy: readonly (readonly [number, number])[]): string {
  return xy.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
}

export interface ProfileView {
  viewBox: string;
  width: number;
  height: number;
  line: string;
  area: string;
}

/**
 * The profile at true scale (one metre across equals one metre up), in metres:
 * x is horizontal distance from the valley station, y runs down from the
 * highest point. `pad` metres of air above and below.
 */
export function profileView(profile: ReliefProfile, pad = 12): ProfileView {
  const pts = profile.points;
  const zs = pts.map((p) => p[1]);
  const zTop = Math.max(...zs) + pad;
  const zBottom = Math.min(...zs) - pad;
  const width = pts[pts.length - 1][0];
  const height = zTop - zBottom;
  const coords = pts.map(([d, z]) => `${d.toFixed(1)} ${(zTop - z).toFixed(1)}`);
  const line = `M${coords.join(' L')}`;
  const area = `${line} L${width.toFixed(1)} ${height.toFixed(1)} L0 ${height.toFixed(1)} Z`;
  return { viewBox: `0 0 ${width.toFixed(1)} ${height.toFixed(1)}`, width, height, line, area };
}

export const metres = (n: number) => `${Math.round(n).toLocaleString('en-US')} m`;
