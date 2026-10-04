// The climb (High places room, the drawn night): the view from the emergency staircase beside the
// Salzbergbahn at Hallstatt on the night of 27 April 2025, ending on the framing of the Milky Way photograph.
// Markup and styles in _HighPlacesClimb.astro; the drawing in _high-places-climb-gl.ts and -glsl.ts; the
// records in atmosphere/records/generated/high-places/ (pipeline/high_places_climb.py).
//
// REAL
//   - every star's place and brightness (HYG v4.4 to V 9.5; 15,657 in the part of the sky looked at),
//     and its colour from its B-V
//   - the sky's turning: the stars are placed for the instant shown, from 23:22 CEST (the "Going up" clip's own
//     time) to 00:42 CEST (the photograph), at the top station's latitude and longitude
//   - the Milky Way's shape and colour (ESA Gaia DR2's map of 1.7 billion stars)
//   - the ridge and every slope (Copernicus GLO-30), seen from the camera's real place on the track at each height
//   - the track, its two heights (1,680 and 2,770 ft) and where it runs (OpenStreetMap's Salzbergbahn, the
//     relief record's profile)
//   - the streets the lamps stand along, which are tagged lit or unlit, and the lake's outline (OpenStreetMap)
//   - the view at the top: the photograph's plate-solved pointing (azimuth 53.6, altitude 19.4, rolled 1.1
//     degrees) and its 30 mm lens on the D7500 (41.7 degrees across)
//   - the spruce's outline (traced from the camera's own frame of that exposure) and the sky's colours (measured
//     in the photograph and in the camera's unedited frame)
// DRAWN
//   - how fast he climbed: the height runs evenly across the eighty minutes (he did not log it), eased over
//     the first and last two seconds of the loop
//   - how the town's light dims the stars and how it leaves the sky with height; how the stars twinkle
//   - where each lamp stands along its street (OpenStreetMap maps no lamps here), which houses show a light,
//     the lamps' colours, their glare and the ripple in their reflections; and which lamps are drawn at all:
//     Obertraun's across the lake and the east shore's, not Lahn's and the market town's under the stairs
//     (within 1,000 m of the valley station none, beyond 1,500 m all), which from so near looked like lights
//     on bare ground without their houses
//   - the staircase: its rails, treads and the torch on them (their slope and bearing are the track's; the
//     view of them is from twenty feet beside the stairs, since from on them they are out of the frame)
//   - the camera before the top: at the valley station it looks east by south (bearing 88 degrees), 3 degrees
//     above level, 70 degrees across, over the lake to Obertraun; from a third of the way up it tightens and
//     tilts, and from under half way it turns north, to end on the photograph's framing. (Along the
//     photograph's own bearing the mountain's shoulder hides the market town from the stairs until the top,
//     and there it is 30 degrees under the frame: the lights in view are Obertraun's across the water.)
//   - the Milky Way's fine grain, and its brightness, which is held under the level at which white type reads
//     (the photograph below is brighter)
//   - the lake's ripple and what it does to the sky and the slopes mirrored in it
//   - the forest's roughness on the skyline, the rock and snow on the slopes, how the spruce comes in
//
// The loop: 45 s of climb, 15 s held at the top, then the first seconds of the next climb under a slow fade
// of the top's last frame. It runs on its own clock; scroll only decides whether it is on screen, and the
// clock stops while it is off screen or the page is hidden, so leaving and returning carries on. The first
// arrival is a third of the way up.
//
// Still (reduced motion, below 960 px, the governor's last tier, ?climb=still): the top of the climb, drawn once.
// The governor's tiers: 1 a canvas 0.82 as large each way, 2 and 3 0.66 and the ground at one point per cell
// instead of two, 3 every other frame, 4 the still.
// Debug: ?climb=<0..1> pins the climb; ?climb=top; ?climb=still; ?swan=1 holds the constellation on;
// ?cap=<megapixels> caps the canvas (default 2.5); ?at=<seconds> starts the loop's clock there; ?climblog
// collects frame times on window.__climb; ?tier=0..4 holds the governor's tier; ?cam=<bearing>,<tilt>,<field>
// tries another camera at the valley station.
import { governor, TIER_MAX } from '../../components/room/governor';
import { horizonMatrix, julianDate, radecToVec, starColour, apply, type Mat3 } from '../../atmosphere/sky/sky';
import { ClimbRenderer, type Assets, type ClimbRecord, type Frame, type Segment, type Vec3 } from './_high-places-climb-gl';
import recordUrl from '../../atmosphere/records/generated/high-places/climb.json?url';
import starsUrl from '../../atmosphere/records/generated/high-places/climb-stars.json?url';
import terrainUrl from '../../atmosphere/records/generated/high-places/climb-terrain.png?url';
import lakeUrl from '../../atmosphere/records/generated/high-places/climb-lake.png?url';
import milkywayUrl from '../../atmosphere/records/generated/high-places/climb-milkyway.webp?url';
import spruceUrl from '../../atmosphere/records/generated/high-places/climb-spruce.webp?url';

/** ?cam=<bearing>,<tilt>,<field> tries another camera at the valley station (debug). */
const camQ = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('cam')?.split(',').map(Number) : undefined;
const cam0 = camQ && camQ.length === 3 && camQ.every(Number.isFinite) ? camQ : null;

export const CLIMB = {
  /** seconds: the climb, the hold at the top, the fade into the next round */
  climb: 45,
  hold: 15,
  fade: 4,
  /** seconds of easing at each end of the climb */
  ease: 2,
  /** where the loop's clock stands on the first arrival */
  enter: 14,
  /** the camera at the valley station: field across, tilt and bearing, degrees */
  hfov0: cam0?.[2] ?? 70,
  pitch0: cam0?.[1] ?? 3,
  az0: cam0?.[0] ?? 88,
  /** megapixels */
  cap: 2.5,
  /** the title holds while the band has scrolled less than this share of a screen past the top */
  titleUntil: 0.5,
  /** and at least this long after an arrival, seconds */
  titleFor: 2.6,
  stillBelow: 960,
};

const DEG = Math.PI / 180;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const smoother = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The climb's progress, 0..1, from the loop's clock: even, eased over the first and last seconds. */
export function progressAt(u: number): number {
  const T = CLIMB.climb;
  const a = CLIMB.ease;
  if (u >= T) return 1;
  const v = 1 / (T - a);
  if (u < a) return (v * u * u) / (2 * a);
  if (u > T - a) return 1 - (v * (T - u) * (T - u)) / (2 * a);
  return v * (u - a / 2);
}

const fmtFt = (ft: number) => (Math.round(ft / 10) * 10).toLocaleString('en-US');
/** "2,140 ft · 00:07 CEST" */
export function readingAt(rec: Pick<ClimbRecord, 'time' | 'track'>, p: number): string {
  const m = lerp(rec.track.valley_m, rec.track.top_m, p);
  const ms = lerp(Date.parse(rec.time.start_utc), Date.parse(rec.time.end_utc), p) + rec.time.utc_offset_hours * 3600000;
  const d = new Date(ms);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${fmtFt(m / 0.3048)} ft · ${hh}:${mm} CEST`;
}

const img = (url: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.decoding = 'async';
    i.onload = () => res(i);
    i.onerror = () => rej(new Error(`climb: ${url} did not load`));
    i.src = url;
  });

let loading: Promise<Assets> | null = null;
function load(): Promise<Assets> {
  loading ??= (async () => {
    const [record, starFile, terrain, lake, milkyway, spruce] = await Promise.all([
      fetch(recordUrl).then((r) => r.json() as Promise<ClimbRecord>),
      fetch(starsUrl).then((r) => r.json() as Promise<{ count: number; data: number[] }>),
      img(terrainUrl),
      img(lakeUrl),
      img(milkywayUrl),
      img(spruceUrl),
    ]);
    const n = starFile.count;
    const stars = new Float32Array(n * 7);
    for (let i = 0; i < n; i++) {
      const d = starFile.data;
      const v = radecToVec(d[i * 4] / 1e4, d[i * 4 + 1] / 1e4);
      const bv = d[i * 4 + 3] === 9999 ? null : d[i * 4 + 3] / 100;
      // its colour, a little deeper than the eye gives a point of light (the photograph's stars are coloured)
      const c = starColour(bv).map((x) => x / 255);
      const mean = (c[0] + c[1] + c[2]) / 3;
      const k = c.map((x) => Math.min(1, Math.max(0, mean + (x - mean) * 1.7)));
      stars.set([v[0], v[1], v[2], d[i * 4 + 2] / 100, k[0], k[1], k[2]], i * 7);
    }
    return { record, stars, terrain, lake, milkyway, spruce };
  })();
  loading.catch(() => (loading = null));
  return loading;
}

/** The camera at progress p, for a canvas w by h (px). */
function cameraAt(rec: ClimbRecord, p: number, w: number, h: number) {
  const top = rec.camera_top;
  const pts = rec.track.points;
  const x = p * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(x));
  const t = x - i;
  const eye: Vec3 = [lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t), lerp(pts[i][2], pts[i + 1][2], t)];
  // the photograph's framing at the top: its width fills the canvas, or its height where the canvas is the taller shape
  const fTop = Math.max(w * top.f_over_width, h * top.f_over_height);
  const hfov = lerp(CLIMB.hfov0, top.hfov_deg, smoother(0.3, 1, p));
  const focal = (fTop * Math.tan((top.hfov_deg * DEG) / 2)) / Math.tan((hfov * DEG) / 2);
  const alt = lerp(CLIMB.pitch0, top.alt_deg, smoother(0.3, 1, p)) * DEG;
  const az = lerp(CLIMB.az0, top.az_deg, smoother(0.45, 1, p)) * DEG;
  const roll = top.roll_deg * DEG * smooth(0.3, 1, p);
  const fwd: Vec3 = [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
  const r0: Vec3 = [Math.cos(az), -Math.sin(az), 0];
  const u0: Vec3 = [r0[1] * fwd[2] - r0[2] * fwd[1], r0[2] * fwd[0] - r0[0] * fwd[2], r0[0] * fwd[1] - r0[1] * fwd[0]];
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  const right: Vec3 = [r0[0] * c - u0[0] * s, r0[1] * c - u0[1] * s, r0[2] * c - u0[2] * s];
  const up: Vec3 = [u0[0] * c + r0[0] * s, u0[1] * c + r0[1] * s, u0[2] * c + r0[2] * s];
  return { eye, fwd, right, up, focal, az, hfov };
}

// --- the staircase -----------------------------------------------------------------------------
// Its slope and bearing are the track's (70.9 percent, toward 341 degrees: up to the left of the view). It is
// seen from about twenty feet to its west, looking across it toward the lake: from on the stairs themselves nothing of them
// is inside this frame. Wooden treads on two steel beams, a flat steel rail each side on posts (the "Going up"
// and "Coming down" clips). Solid faces lit by the climber's torch, held low just up the stair, with fine
// lines on the edges that catch it; where the torch does not reach, the stair is a black shape.
const STAIR = {
  grade: Math.atan(0.709),
  /** the stair's centre line where the torch is, from the eye: metres right, forward and up, along the bearing the climb starts on */
  at: [-2.64, 5.94, -1.74] as Vec3,
  half: 0.42,
  step: 0.33,
  going: 0.27,
  rail: 1.0,
  mid: 0.5,
  post: 1.65,
  from: -4.2,
  to: 4.6,
  /** the torch: this far up the stair from the centre, toward the lake, above the treads */
  torch: [0.15, 0.0, 0.75] as Vec3,
  reach: 1.15,
  /** metres of stair passed per second */
  pace: 0.42,
};
const WOOD: Vec3 = [1.0, 0.76, 0.5];
const STEEL: Vec3 = [0.8, 0.74, 0.66];

interface Stair {
  lines: Segment[];
  faces: Float32Array;
  faceCount: number;
}
function buildStair(az: number, bearing: number, slide: number, gain: number, drop: number, st: Stair): void {
  st.lines.length = 0;
  st.faceCount = 0;
  if (gain <= 0.004 || drop > 7.5) return;
  const F: Vec3 = [Math.sin(az), Math.cos(az), 0];
  const R: Vec3 = [Math.cos(az), -Math.sin(az), 0];
  const tH: Vec3 = [Math.sin(bearing), Math.cos(bearing), 0];
  const cg = Math.cos(STAIR.grade);
  const sg = Math.sin(STAIR.grade);
  const ax: Vec3 = [tH[0] * cg, tH[1] * cg, sg];
  // toward the lake: to the right of the way up
  const lat: Vec3 = [Math.cos(bearing), -Math.sin(bearing), 0];
  const Q: Vec3 = [R[0] * STAIR.at[0] + F[0] * STAIR.at[1], R[1] * STAIR.at[0] + F[1] * STAIR.at[1], STAIR.at[2] - drop];
  // a point: s metres up the slope, l metres toward the lake, h metres above the treads' line, g metres level along the track
  const pt = (s: number, l: number, h: number, g = 0): Vec3 => [
    Q[0] + s * ax[0] + l * lat[0] + g * tH[0],
    Q[1] + s * ax[1] + l * lat[1] + g * tH[1],
    Q[2] + s * ax[2] + h,
  ];
  const T = pt(STAIR.torch[0], STAIR.torch[1], STAIR.torch[2]);
  const r2 = STAIR.reach * STAIR.reach;
  /** the torch's light at a point, on a face whose normal is n (or none: an edge) */
  const light = (p: Vec3, n?: Vec3): number => {
    const dx = T[0] - p[0];
    const dy = T[1] - p[1];
    const dz = T[2] - p[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    let k = 1;
    if (n) {
      const d = Math.sqrt(d2) || 1;
      k = Math.max(0.12, (n[0] * dx + n[1] * dy + n[2] * dz) / d);
    }
    return (gain * k) / (1 + d2 / r2 + (d2 * d2) / (r2 * r2 * 6));
  };
  const push = (p: Vec3, tone: Vec3, I: number) => {
    let f = st.faces;
    const o = st.faceCount * 6;
    if (o + 6 > f.length) {
      f = new Float32Array(f.length * 2);
      f.set(st.faces);
      st.faces = f;
    }
    f[o] = p[0];
    f[o + 1] = p[1];
    f[o + 2] = p[2];
    // the unlit stair is not quite black: the sky's own light is on it
    f[o + 3] = 0.012 + tone[0] * I;
    f[o + 4] = 0.012 + tone[1] * I * 0.96;
    f[o + 5] = 0.014 + tone[2] * I * 0.9;
    st.faceCount++;
  };
  const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, tone: Vec3, n: Vec3 | undefined, k: number) => {
    const ia = light(a, n) * k;
    const ib = light(b, n) * k;
    const ic = light(c, n) * k;
    const id = light(d, n) * k;
    push(a, tone, ia);
    push(b, tone, ib);
    push(c, tone, ic);
    push(a, tone, ia);
    push(c, tone, ic);
    push(d, tone, id);
  };
  const edge = (a: Vec3, b: Vec3, width: number, tone: Vec3, k: number) => {
    const m: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const I = light(m) * k;
    if (I < 0.02) return;
    st.lines.push({ a, b, width, col: [tone[0], tone[1] * 0.97, tone[2] * 0.93, Math.min(1, I)] });
  };
  const up: Vec3 = [0, 0, 1];
  const back: Vec3 = [-tH[0], -tH[1], 0];
  const piece = 0.3;
  for (const l of [STAIR.half, -STAIR.half]) {
    // the face the eye sees is the one that looks away from the lake: lit on the far rail, in shadow on the near
    const side: Vec3 = [-lat[0], -lat[1], 0];
    const off = l > 0 ? 0.05 : -0.05;
    for (let s = STAIR.from; s < STAIR.to; s += piece) {
      // the beam the treads sit on, and the flat rail: both stand on edge, lit on the side that faces the torch
      quad(pt(s, l, -0.2), pt(s + piece, l, -0.2), pt(s + piece, l, -0.03), pt(s, l, -0.03), STEEL, side, 0.5);
      quad(pt(s, l + off, STAIR.rail - 0.085), pt(s + piece, l + off, STAIR.rail - 0.085), pt(s + piece, l + off, STAIR.rail), pt(s, l + off, STAIR.rail), STEEL, side, 0.95);
      edge(pt(s, l + off, STAIR.rail), pt(s + piece, l + off, STAIR.rail), 1.3, [1, 0.95, 0.85], 1.5);
      edge(pt(s, l + off, STAIR.mid), pt(s + piece, l + off, STAIR.mid), 1.2, STEEL, 0.9);
    }
  }
  // posts and treads pass as the stair is climbed
  const p0 = ((slide % STAIR.post) + STAIR.post) % STAIR.post;
  for (let s = STAIR.from - p0 + STAIR.post; s < STAIR.to; s += STAIR.post) {
    for (const l of [STAIR.half + 0.05, -STAIR.half - 0.05]) {
      const n = 4;
      for (let i = 0; i < n; i++) edge(pt(s, l, -0.1 + ((STAIR.rail + 0.1) * i) / n), pt(s, l, -0.1 + ((STAIR.rail + 0.1) * (i + 1)) / n), 1.7, STEEL, 1.0);
    }
  }
  const t0 = ((slide % STAIR.step) + STAIR.step) % STAIR.step;
  for (let s = STAIR.from - t0 + STAIR.step; s < STAIR.to; s += STAIR.step) {
    const a = pt(s, -STAIR.half, 0);
    const b = pt(s, STAIR.half, 0);
    const c = pt(s, STAIR.half, 0, STAIR.going);
    const d = pt(s, -STAIR.half, 0, STAIR.going);
    const a2 = pt(s, -STAIR.half, -0.05);
    const b2 = pt(s, STAIR.half, -0.05);
    // the plank's top, in two halves so the torch's pool has a shape, and its front
    const m1 = pt(s, 0, 0);
    const m2 = pt(s, 0, 0, STAIR.going);
    quad(a, m1, m2, d, WOOD, up, 1.0);
    quad(m1, b, c, m2, WOOD, up, 1.0);
    quad(a2, b2, b, a, WOOD, back, 0.7);
    edge(a, m1, 1.2, [1, 0.88, 0.7], 1.3);
    edge(m1, b, 1.2, [1, 0.88, 0.7], 1.3);
  }
}

// --- the swan ------------------------------------------------------------------------------------

interface Swan {
  /** per stroke, the J2000 unit vectors of its stars */
  strokes: Vec3[][];
  named: { key: string; name: string; v: Vec3 }[];
  /** every star of the figure, for the pointer's distance */
  all: Vec3[];
}
function swanOf(rec: ClimbRecord): Swan {
  const v = (k: string) => radecToVec(rec.swan.stars[k].ra_deg, rec.swan.stars[k].dec_deg) as Vec3;
  return {
    strokes: rec.swan.strokes.map((s) => s.map(v)),
    named: rec.swan.named.map((k) => ({ key: k, name: rec.swan.stars[k].name ?? k, v: v(k) })),
    all: Object.keys(rec.swan.stars).map(v),
  };
}
const norm = (a: Vec3): Vec3 => {
  const m = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / m, a[1] / m, a[2] / m];
};
/** The swan's lines for a reveal 0..1 (stroke by stroke) and an opacity; directions in (east, north, up). */
function swanLines(sw: Swan, H: Mat3, reveal: number, alpha: number, out: Segment[]): Segment[] {
  out.length = 0;
  if (alpha <= 0.004) return out;
  const total = sw.strokes.reduce((n, s) => n + s.length - 1, 0);
  let done = 0;
  for (const stroke of sw.strokes) {
    for (let k = 0; k + 1 < stroke.length; k++) {
      const part = clamp01(reveal * total - done);
      done++;
      if (part <= 0) continue;
      const a = apply(H, stroke[k]) as Vec3;
      const b = apply(H, stroke[k + 1]) as Vec3;
      // stand a little off each star, and draw as far as this stroke has got
      const gap = 0.013 / Math.max(0.05, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
      const t0 = gap;
      const t1 = lerp(gap, 1 - gap, part);
      const n = 6;
      for (let i = 0; i < n; i++) {
        const u0 = lerp(t0, t1, i / n);
        const u1 = lerp(t0, t1, (i + 1) / n);
        out.push({
          a: norm([lerp(a[0], b[0], u0), lerp(a[1], b[1], u0), lerp(a[2], b[2], u0)]),
          b: norm([lerp(a[0], b[0], u1), lerp(a[1], b[1], u1), lerp(a[2], b[2], u1)]),
          width: 1.2,
          col: [0.86, 0.9, 1.0, 0.62 * alpha],
        });
      }
    }
  }
  return out;
}

// --- mount -----------------------------------------------------------------------------------------

export interface ClimbHandle {
  /** the loop's clock, seconds */
  clock(): number;
  destroy(): void;
}
export interface ClimbOptions {
  /** report frame intervals to the room's governor (true where no room loop does it, as on the lab page) */
  feedGovernor?: boolean;
}

export function mount(el: HTMLElement, opts: ClimbOptions = {}): ClimbHandle {
  const q = new URLSearchParams(location.search);
  const dbg = q.get('climb');
  const pinned = dbg === 'top' ? 1 : dbg !== null && dbg !== 'still' && Number.isFinite(Number(dbg)) ? clamp01(Number(dbg)) : null;
  const swanHeld = q.get('swan') === '1';
  const cap = Number(q.get('cap')) > 0 ? Number(q.get('cap')) : CLIMB.cap;
  const log = q.has('climblog');
  const stage = el.querySelector<HTMLElement>('[data-climb-stage]')!;
  const canvas = el.querySelector<HTMLCanvasElement>('[data-climb-canvas]')!;
  const title = el.querySelector<HTMLElement>('[data-climb-title]');
  const readEl = el.querySelector<HTMLElement>('[data-climb-read]');
  const labels = [...el.querySelectorAll<HTMLElement>('[data-climb-star]')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();
  const feed = opts.feedGovernor ?? !document.querySelector('[data-room]');

  let assets: Assets | null = null;
  let gl: ClimbRenderer | null = null;
  let swan: Swan | null = null;
  let failed = false;
  let raf = 0;
  let near = false;
  let seen = false;
  let u = Number(q.get('at')) >= 0 && q.has('at') ? Number(q.get('at')) : CLIMB.enter;
  let shimmer = 0;
  let last = 0;
  let fade = 0;
  let slide = 0;
  let cssW = 0;
  let cssH = 0;
  let scale = 1;
  let odd = false;
  let stillDrawn = '';
  let readShown = '';
  const stair: Stair = { lines: [], faces: new Float32Array(6 * 6 * 700), faceCount: 0 };
  const swanSegs: Segment[] = [];
  // the swan: how much of it is drawn, and how much it shows
  let swanReveal = swanHeld ? 1 : 0;
  let swanAlpha = swanHeld ? 1 : 0;
  let pointer: { x: number; y: number; at: number } | null = null;
  // the title: on while the band has scrolled little, and for a moment after any arrival
  let bandTop = 0;
  let bandH = 1;
  let stageLeft = 0;
  let vh = 1;
  let arrivedAt = -1e9;

  const still = () => reduce.matches || window.innerWidth < CLIMB.stillBelow || dbg === 'still' || gov.tier >= TIER_MAX;
  const canRun = () => near && !document.hidden && !failed;

  const size = () => {
    const r = stage.getBoundingClientRect();
    cssW = Math.max(1, Math.round(r.width));
    cssH = Math.max(1, Math.round(r.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const tier = [1, 0.82, 0.66, 0.66, 0.66][Math.min(TIER_MAX, gov.tier)];
    scale = Math.min(dpr, Math.sqrt((cap * 1e6) / (cssW * cssH))) * tier;
    const w = Math.max(2, Math.round(cssW * scale));
    const h = Math.max(2, Math.round(cssH * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl?.drop();
      fade = 0;
    }
    const band = el.getBoundingClientRect();
    bandTop = band.top + window.scrollY;
    bandH = band.height;
    stageLeft = r.left;
    vh = window.innerHeight;
  };
  /** The stage's top in the window, from the scroll alone (it holds at 0 while the band passes). */
  const stageTop = () => {
    const y = window.scrollY - bandTop;
    const held = bandH - cssH;
    return y < 0 ? -y : y > held ? held - y : 0;
  };

  const frameFor = (p: number, time: number): Frame => {
    const rec = assets!.record;
    const cam = cameraAt(rec, p, canvas.width, canvas.height);
    const ms = lerp(Date.parse(rec.time.start_utc), Date.parse(rec.time.end_utc), p);
    const H = horizonMatrix(julianDate(ms), rec.frame.origin.lat, rec.frame.origin.lon);
    // the stair falls away below the view as it lifts to the sky (the last steps are onto the station's platform)
    buildStair(CLIMB.az0 * DEG, rec.track.bearing_deg * DEG, slide, 1, 8 * smoother(0.5, 0.8, p), stair);
    swanLines(swan!, H, swanReveal, swanAlpha, swanSegs);
    return {
      eye: cam.eye,
      right: cam.right,
      up: cam.up,
      fwd: cam.fwd,
      focal: cam.focal,
      hor: H as unknown as number[],
      wash: 1 - smooth(0.02, 0.9, p),
      limit: lerp(5.0, 9.7, smooth(0.08, 1, p)),
      mw: smooth(0.35, 1, p),
      time,
      stairs: stair.lines,
      faces: stair.faces,
      faceCount: stair.faceCount,
      swan: swanSegs,
      spruce: smoother(0.84, 1, p),
      fade,
      stride: gov.tier >= 2 ? 2 : 1,
    };
  };

  /** The reading goes out and comes back as the loop comes round, so its numbers never snap. */
  let turnTimer = 0;
  const turnReading = () => {
    if (!readEl) return;
    readEl.dataset.turn = '1';
    window.clearTimeout(turnTimer);
    turnTimer = window.setTimeout(() => delete readEl.dataset.turn, 550);
  };
  const showReading = (p: number) => {
    if (!readEl || !assets) return;
    // while the reading is out (the loop coming round) it keeps the top's numbers
    if (readEl.dataset.turn && readShown) return;
    const text = readingAt(assets.record, p);
    if (text !== readShown) {
      readShown = text;
      readEl.textContent = text;
    }
  };

  /** Where a J2000 direction falls on the stage, CSS px, or null behind the camera. */
  const place = (f: Frame, v: Vec3): [number, number] | null => {
    const d = apply(f.hor as unknown as Mat3, v);
    const z = d[0] * f.fwd[0] + d[1] * f.fwd[1] + d[2] * f.fwd[2];
    if (z < 0.05) return null;
    const x = (d[0] * f.right[0] + d[1] * f.right[1] + d[2] * f.right[2]) / z;
    const y = (d[0] * f.up[0] + d[1] * f.up[1] + d[2] * f.up[2]) / z;
    return [cssW / 2 + (x * f.focal) / scale, cssH / 2 - (y * f.focal) / scale];
  };

  const updateSwan = (f: Frame, dt: number, now: number) => {
    if (!swan) return;
    let want = swanHeld;
    if (!want && pointer && now - pointer.at > 220) {
      // resting within a hand's width of the figure
      const reach = Math.max(150, cssW * 0.085);
      for (const v of swan.all) {
        const s = place(f, v);
        if (s && Math.hypot(s[0] - pointer.x, s[1] - pointer.y) < reach) {
          want = true;
          break;
        }
      }
    }
    if (want) {
      swanAlpha = Math.min(1, swanAlpha + dt / 0.35);
      swanReveal = Math.min(1, swanReveal + dt / 1.7);
    } else {
      swanAlpha = Math.max(0, swanAlpha - dt / 0.9);
      if (swanAlpha <= 0) swanReveal = 0;
    }
    const total = swan.strokes.reduce((n, s) => n + s.length - 1, 0);
    // a name comes once the line has reached its star
    const reached: Record<string, number> = { deneb: 0.01, sadr: 1 / total, gienah: (swan.strokes[0].length - 1 + swan.strokes[1].length - 1 + 1) / total };
    for (const lab of labels) {
      const key = lab.dataset.climbStar!;
      const star = swan.named.find((n) => n.key === key);
      const s = star ? place(f, star.v) : null;
      const on = s && swanAlpha > 0.01 ? swanAlpha * smooth(reached[key] ?? 0, (reached[key] ?? 0) + 0.12, swanReveal) : 0;
      if (on > 0.01 && s) {
        lab.style.opacity = on.toFixed(3);
        lab.style.transform = `translate3d(${(s[0] + 12).toFixed(1)}px, ${(s[1] - 16).toFixed(1)}px, 0)`;
      } else if (lab.style.opacity !== '0') lab.style.opacity = '0';
    }
  };

  const drawStill = () => {
    if (!gl || !assets) return;
    size();
    const key = `${canvas.width}x${canvas.height}|${swanHeld}`;
    if (key === stillDrawn) return;
    stillDrawn = key;
    fade = 0;
    const f = frameFor(1, 7.3);
    gl.draw(f, scale);
    showReading(1);
    updateSwan(f, 1, performance.now());
    el.dataset.climb = 'still';
  };

  const times: number[] = [];
  const frame = (now: number) => {
    raf = 0;
    if (!canRun() || !gl || !assets) return;
    if (still()) {
      drawStill();
      return;
    }
    const dtMs = last ? now - last : 0;
    last = now;
    if (feed && dtMs > 0) gov.frame(dtMs, now);
    raf = requestAnimationFrame(frame);
    // at the governor's third tier, every other frame
    odd = !odd;
    if (gov.tier >= 3 && odd) return;
    const dt = Math.min(0.1, (gov.tier >= 3 ? dtMs * 2 : dtMs) / 1000);
    shimmer += dt;
    let p: number;
    if (pinned !== null) p = pinned;
    else {
      const period = CLIMB.climb + CLIMB.hold;
      u += dt;
      if (u >= period) {
        // round again: the top is drawn once more and kept, and fades over the first seconds of the next climb
        u -= period;
        gl.draw(frameFor(1, shimmer), scale);
        gl.hold();
        fade = 1;
        turnReading();
      }
      p = progressAt(u);
      if (fade > 0) fade = Math.max(0, fade - dt / CLIMB.fade);
      if (fade === 0) gl.drop();
    }
    if (p < 1) slide += dt * STAIR.pace;
    const f = frameFor(p, shimmer);
    // the fade eases at both ends
    f.fade = fade * fade * (3 - 2 * fade);
    updateSwan(f, dt, now);
    if (swanSegs.length || swanAlpha > 0) swanLines(swan!, f.hor as unknown as Mat3, swanReveal, swanAlpha, swanSegs);
    const t0 = log ? performance.now() : 0;
    gl.draw(f, scale);
    showReading(p);
    if (log) {
      times.push(performance.now() - t0);
      (window as unknown as { __climb: unknown }).__climb = { times, u, p, tier: gov.tier, scale, canvas: [canvas.width, canvas.height], landVerts: gl.landVerts, segs: stair.lines.length, faces: stair.faceCount };
    }
    if (el.dataset.climb !== 'live') el.dataset.climb = 'live';
  };
  const kick = () => {
    if (!raf && canRun() && gl) {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  };

  // the title
  let titleTimer = 0;
  const setTitle = () => {
    if (!title) return;
    const s = (window.scrollY - bandTop) / vh;
    // on whenever the scene is off screen, so whoever arrives finds it whole, not fading in
    const on = still() || !near || s < CLIMB.titleUntil || performance.now() - arrivedAt < CLIMB.titleFor * 1000;
    if ((title.dataset.on === '1') !== on) title.dataset.on = on ? '1' : '0';
    window.clearTimeout(titleTimer);
    const left = CLIMB.titleFor * 1000 - (performance.now() - arrivedAt);
    if (on && left > 0 && s >= CLIMB.titleUntil) titleTimer = window.setTimeout(setTitle, left + 30);
  };
  let queued = false;
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      setTitle();
    });
  };

  const start = () => {
    if (assets || failed) return;
    load()
      .then((a) => {
        assets = a;
        swan = swanOf(a.record);
        gl = ClimbRenderer.create(canvas, a);
        if (!gl) {
          failed = true;
          el.dataset.climb = 'none';
          return;
        }
        size();
        // one frame at once, so the scene is whole before it is seen
        if (still()) drawStill();
        else {
          gl.draw(frameFor(pinned ?? progressAt(u), 0), scale);
          showReading(pinned ?? progressAt(u));
          el.dataset.climb = 'live';
        }
        kick();
      })
      .catch((e) => {
        failed = true;
        el.dataset.climb = 'none';
        console.warn(e);
      });
  };

  const offs: (() => void)[] = [];
  const on = <K extends keyof WindowEventMap>(t: EventTarget, type: K | string, fn: EventListener, o?: AddEventListenerOptions) => {
    t.addEventListener(type, fn, o);
    offs.push(() => t.removeEventListener(type, fn, o));
  };
  // records and shaders are fetched and built while the scene is still two screens off
  const nearIO = new IntersectionObserver(
    (es) => {
      if (es.some((e) => e.isIntersecting)) start();
    },
    { rootMargin: '250% 0px 250% 0px' },
  );
  nearIO.observe(el);
  const seeIO = new IntersectionObserver(
    (es) => {
      const was = near;
      // on screen means some of it is: a band that only touches the window's edge is not
      near = es.some((e) => e.isIntersecting && e.intersectionRect.height > 1);
      if (near && !was) {
        arrivedAt = performance.now();
        if (!seen) seen = true;
        setTitle();
        kick();
      }
      if (!near && was) {
        cancelAnimationFrame(raf);
        raf = 0;
        gov.reset();
        setTitle();
      }
    },
    { rootMargin: '0px', threshold: [0, 0.001] },
  );
  seeIO.observe(el);
  on(document, 'visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else kick();
  });
  on(window, 'scroll', onScroll, { passive: true });
  const resized = () => {
    size();
    stillDrawn = '';
    setTitle();
    if (gl && assets && (still() || !raf)) {
      if (still()) drawStill();
      else kick();
    }
  };
  on(window, 'resize', resized, { passive: true });
  on(window, 'load', resized);
  const ro = new ResizeObserver(() => {
    const band = el.getBoundingClientRect();
    bandTop = band.top + window.scrollY;
    bandH = band.height;
    setTitle();
  });
  ro.observe(document.body);
  reduce.addEventListener('change', resized);
  gov.onChange(() => {
    size();
    stillDrawn = '';
    kick();
  });
  on(stage, 'pointermove', ((e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const x = e.clientX - stageLeft;
    const y = e.clientY - stageTop();
    if (!pointer || Math.hypot(x - pointer.x, y - pointer.y) > 5) pointer = { x, y, at: performance.now() };
  }) as EventListener, { passive: true });
  on(stage, 'pointerleave', (() => (pointer = null)) as EventListener, { passive: true });
  on(canvas, 'webglcontextlost', ((e: Event) => {
    e.preventDefault();
    if (gl) gl.lost = true;
  }) as EventListener);
  on(canvas, 'webglcontextrestored', (() => {
    gl?.restore();
    stillDrawn = '';
    kick();
  }) as EventListener);
  size();
  setTitle();

  return {
    clock: () => u,
    destroy() {
      cancelAnimationFrame(raf);
      nearIO.disconnect();
      seeIO.disconnect();
      ro.disconnect();
      reduce.removeEventListener('change', resized);
      for (const off of offs) off();
    },
  };
}
