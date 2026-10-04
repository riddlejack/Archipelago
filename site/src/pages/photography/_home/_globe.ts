// The rail's globe on the photography homepage (brief: docs/photography-run/homepage.md, "the globe"): a small
// orthographic globe that turns by itself to the place of the cover on the stage, draws the great circle there from
// Vienna, and gives the distance in a straight line under it. _Globe.astro renders the figure; the cover stage mounts
// it and calls setPlace(). It knows nothing about the stage: the places are passed in.
//
//   const globe = mountGlobe(host, { places, origin: 'vienna', place: 'abisko' });   // or mountGlobe(host): the
//   globe.setPlace('australia');                                                     // options _Globe.astro wrote
//   globe.destroy();
//
// Drawn on a 2D canvas at the device's pixel ratio: every frame of a turn re-projects about 2,800 coast points and
// cuts them at the horizon, which a canvas path does in well under a millisecond and an SVG could only do by
// rewriting and re-parsing a 40 kB path string. The sphere is see-through: its sea is a cool veil and its land a
// warm one over whatever ground the rail has, so it takes the cover's colours with the rail; only the shading is its own.
//
// Motion: setPlace turns the globe along the shortest rotation in TURN_MS with an ease that starts and ends at
// rest; called mid-turn, the new turn is blended in over the old one, so neither position nor speed jumps. The arc
// draws from the origin as the globe turns, and one ring opens from the place as it lands. Then nothing runs: no
// animation frame is requested at rest, off screen, or while the page is hidden. A drag turns the globe under the
// pointer; RETURN_AFTER_MS after release it eases back. Reduced motion, a window under 960 px, or `still`: setPlace
// jumps and the arc is whole. The wheel is never listened to, and a vertical touch scrolls the page (pan-y).
//
// The view for a place: centred on the middle of the great circle from the origin, north up, so both ends are on
// the near side at any distance. A great circle through the centre of an orthographic view is a straight line on
// screen, so for a long arc the centre is moved off it sideways (toward Vienna's own latitude, up to BOW degrees):
// the arc then shows its curve over the ball, and both ends stay inside the limb.
//
// Sources: land from Natural Earth 1:110m (public domain; _globe.json, written by pipeline/home_atlas.py); distances
// are straight lines over the Earth on WGS84 (_geo.ts), shown in miles by the site's units helper.
// (the rings alone: named, so the file's notes about itself stay out of the script)
import { holes, rings as landRings } from './_globe.json';
import { distanceKm, greatCircle } from './_geo';
import { milesText } from '../../../components/ledger/units';

export interface GlobePlace {
  id: string;
  /** the name as shown beside its dot */
  name: string;
  lat: number;
  lon: number;
  /** a very faint dot at this place at all times (the semester's places) */
  dot?: boolean;
}

export interface GlobeOptions {
  places: GlobePlace[];
  /** the id of the place every line starts from */
  origin: string;
  /** the place shown first; the origin if absent */
  place?: string;
  /** true stops every movement of its own: setPlace jumps and the arc is whole */
  still?: boolean;
}

export interface Globe {
  /** Turn to a place (an id from `places`) and measure it from the origin. */
  setPlace(id: string): void;
  destroy(): void;
}

/** "1,397 mi": the straight line between two places over the Earth, as the site shows a distance. */
export const straightLine = (a: GlobePlace, b: GlobePlace) => milesText(distanceKm(a, b));
/** The words that follow the number. */
export const straightLineWords = (origin: GlobePlace) => ` from ${origin.name} in a straight line`;
/** The options _Globe.astro wrote on its figure. */
export const globeOptions = (host: HTMLElement): GlobeOptions => JSON.parse(host.dataset.globe ?? '{}');

const TURN_MS = 1200;
const RETURN_AFTER_MS = 1500;
const FADE_MS = 300;
/** the ring that opens from the place as the arc lands: when it starts (after the turn began) and how long it lasts */
const PULSE_AT = TURN_MS - 150;
const PULSE_MS = 650;
/** px a pressed pointer must travel before it is a drag */
const DRAG_PX = 4;
/** how far, in degrees, the view's centre is moved off a long arc so the arc shows its curve */
const BOW = 18;
/** the globe's diameter as a share of the column (250 px in the rail's 284) */
const SPAN = 0.88;
const ARC_N = 96;
/** px the arc stops short of the origin's ring and of the place's dot */
const GAP0 = 4.5;
const GAP1 = 7;
/** px between the origin and the place, at rest, from which the origin is named too */
const NAME_ORIGIN_FROM = 72;
const INK = '#ebe7e0';
const INK_MUTED = '#a8a39a';
const FONT = "400 12px ui-sans-serif, system-ui, -apple-system, 'Helvetica Neue', sans-serif";

type V3 = [number, number, number];
type Q = [number, number, number, number];
const RAD = Math.PI / 180;
const TAU = Math.PI * 2;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => ((x = clamp01(x)), x * x * (3 - 2 * x));
const smoother = (x: number) => ((x = clamp01(x)), x * x * x * (x * (6 * x - 15) + 10));
/** The turn's ease: its speed is 20 s (1 - s)^3, zero at both ends, quickest a quarter of the way in; it never passes 1. */
const ease = (s: number) => ((s = clamp01(s)), 1 - (1 - s) ** 4 * (1 + 4 * s));
const wrap = (a: number) => a - TAU * Math.round(a / TAU);

const vec = (lat: number, lon: number): V3 => {
  const c = Math.cos(lat * RAD);
  return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)];
};
const unit = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** a ∘ b: the rotation b, then the rotation a */
const qmul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
/** From a toward b by the shorter way. */
function slerp(a: Q, b: Q, t: number): Q {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d *= s;
  let ka = 1 - t;
  let kb = t;
  if (d < 0.9995) {
    const th = Math.acos(d);
    ka = Math.sin((1 - t) * th) / Math.sin(th);
    kb = Math.sin(t * th) / Math.sin(th);
  }
  kb *= s;
  const q: Q = [ka * a[0] + kb * b[0], ka * a[1] + kb * b[1], ka * a[2] + kb * b[2], ka * a[3] + kb * b[3]];
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
/** The rotation that carries the unit vector a to b (both in the view's space). */
function between(a: V3, b: V3): Q {
  const c = cross(a, b);
  const w = 1 + dot(a, b);
  const l = Math.hypot(c[0], c[1], c[2], w);
  return l < 1e-9 ? [0, 1, 0, 0] : [c[0] / l, c[1] / l, c[2] / l, w / l];
}
/** The view with the point c at its centre and north up: world (x to 0° E on the equator, z to the pole) to screen (x right, y up, z out). */
function viewOf(c: V3): Q {
  const a = (-Math.atan2(c[1], c[0]) - Math.PI / 2) / 2;
  const b = (Math.asin(Math.max(-1, Math.min(1, c[2]))) - Math.PI / 2) / 2;
  return qmul([Math.sin(b), 0, 0, Math.cos(b)], [0, 0, Math.sin(a), Math.cos(a)]);
}
/**
 * Where the view centres for the arc from o to p: its middle, moved off a long arc sideways, toward the origin's own
 * latitude (so the globe keeps as near as it can to the tilt it has at home). The move grows from nothing at 30° of
 * arc to BOW at 70°, and eases back past 100°: the ends of the longest arcs sit near the limb, where a strong bow
 * would lay the arc along the names.
 */
function centreOf(o: V3, p: V3): V3 {
  const ang = Math.acos(Math.max(-1, Math.min(1, dot(o, p))));
  if (ang < 1e-6) return o;
  const mid = unit([o[0] + p[0], o[1] + p[1], o[2] + p[2]]);
  const n = unit(cross(o, p));
  const deg = ang / RAD;
  const d = BOW * RAD * smooth((deg - 30) / 40) * (1 - 0.55 * smooth((deg - 100) / 45)) * (n[2] > 0 === mid[2] > o[2] ? -1 : 1);
  return unit([mid[0] * Math.cos(d) + n[0] * Math.sin(d), mid[1] * Math.cos(d) + n[1] * Math.sin(d), mid[2] * Math.cos(d) + n[2] * Math.sin(d)]);
}
function matrix(q: Q, m: Float64Array): Float64Array {
  const [x, y, z, w] = q;
  m[0] = 1 - 2 * (y * y + z * z);
  m[1] = 2 * (x * y - z * w);
  m[2] = 2 * (x * z + y * w);
  m[3] = 2 * (x * y + z * w);
  m[4] = 1 - 2 * (x * x + z * z);
  m[5] = 2 * (y * z - x * w);
  m[6] = 2 * (x * z - y * w);
  m[7] = 2 * (y * z + x * w);
  m[8] = 1 - 2 * (x * x + y * y);
  return m;
}

// --- the land and the graticule, as unit vectors, built once -------------------------------------------------------

interface Ring {
  p: Float32Array;
  n: number;
  /** 1 when the ring runs anticlockwise seen from outside the globe, else -1 */
  s: number;
  /** per point, 1 when the edge arriving at it is not coast: the source cuts land along the 180° meridian and runs Antarctica's ring to the pole */
  cut: Uint8Array;
}
let rings: Ring[] | null = null;
let graticule: Float32Array[] | null = null;
let ringMax = 0;

function build() {
  if (rings) return;
  rings = [...(landRings as number[][][]), ...(holes as number[][][])].map((r) => {
    const n = r.length;
    const p = new Float32Array(n * 3);
    const cut = new Uint8Array(n);
    const seam = (q: number[]) => Math.abs(q[0]) === 180 || Math.abs(q[1]) === 90;
    let area = 0;
    for (let i = 0; i < n; i++) {
      const [lon, lat] = r[i];
      const [lon2, lat2] = r[(i + 1) % n];
      area += lon * lat2 - lon2 * lat;
      p.set(vec(lat, lon), i * 3);
      if (seam(r[i]) && seam(r[(i + 1) % n])) cut[(i + 1) % n] = 1;
    }
    ringMax = Math.max(ringMax, n);
    return { p, n, s: area > 0 ? 1 : -1, cut };
  });
  graticule = [];
  const line = (pts: V3[]) => {
    const a = new Float32Array(pts.length * 3);
    pts.forEach((v, i) => a.set(v, i * 3));
    graticule!.push(a);
  };
  // meridians every 30° (they stop at 80° so the poles stay clean), parallels every 30°
  for (let lon = -180; lon < 180; lon += 30) line(Array.from({ length: 41 }, (_, i) => vec(-80 + i * 4, lon)));
  for (let lat = -60; lat <= 60; lat += 30) line(Array.from({ length: 91 }, (_, i) => vec(lat, i * 4)));
}

// --- the globe -----------------------------------------------------------------------------------------------------

interface Label {
  text: string;
  dx: number;
  dy: number;
  align: CanvasTextAlign;
  w: number;
}
/** One place as the globe shows it: its dot, its arc from the origin and its name. */
interface Shown {
  place: GlobePlace;
  v: V3;
  /** the view it rests in */
  view: Q;
  /** the great circle from the origin as ARC_N + 1 unit vectors, or null for the origin itself */
  arc: Float32Array | null;
  /** the stretch of the arc that is drawn, as positions along its samples: clear of the two marks */
  i0: number;
  i1: number;
  name: Label | null;
  /** the origin's name, when the two are far enough apart on screen */
  from: Label | null;
  /** when it began to draw in (-Infinity: it is whole) */
  t0: number;
  /** when it began to fade out (Infinity: it is the current place), and how much of its arc was drawn then */
  out: number;
  p: number;
}
/** Where a name may sit round its dot, in order of preference: offset from the dot to the text's anchor, and its alignment. */
const SPOTS: [number, number, CanvasTextAlign][] = [
  [9, 4, 'left'],
  [-9, 4, 'right'],
  [10, 0, 'left'],
  [10, 9, 'left'],
  [-10, 0, 'right'],
  [-10, 9, 'right'],
  [7, 15, 'left'],
  [7, -7, 'left'],
  [-7, 15, 'right'],
  [-7, -7, 'right'],
  [0, 19, 'center'],
  [0, -10, 'center'],
];

export function mountGlobe(host: HTMLElement, options: GlobeOptions = globeOptions(host)): Globe {
  const canvas = host.querySelector('canvas');
  const c = canvas?.getContext('2d');
  if (!canvas || !c) throw new Error('mountGlobe: the host has no canvas (render _Globe.astro)');
  const read = host.querySelector<HTMLElement>('[data-globe-read]');
  const num = read?.querySelector<HTMLElement>('[data-globe-num]');
  const words = read?.querySelector<HTMLElement>('[data-globe-words]');
  const byId = new Map(options.places.map((p) => [p.id, p]));
  const origin = byId.get(options.origin);
  if (!origin) throw new Error(`mountGlobe: no place "${options.origin}" to measure from`);
  build();
  const originV = vec(origin.lat, origin.lon);
  const dots = options.places.filter((p) => p.dot).map((p) => vec(p.lat, p.lon));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 959px)');
  /** no movement of its own: the option, reduced motion, or a narrow window */
  const quiet = () => Boolean(options.still) || reduce.matches || narrow.matches;

  // size: CSS px, the pixel ratio, the sphere's centre and radius, and the shading that goes with them
  let W = 0;
  let H = 0;
  let R = 0;
  let cx = 0;
  let cy = 0;
  let dpr = 1;
  let gSea: CanvasGradient;
  let gLight: CanvasGradient;
  let gShade: CanvasGradient;
  let gGlow: CanvasGradient;
  let gLimb: CanvasGradient;
  let gRim: CanvasGradient;
  let accent = INK;

  const M = new Float64Array(9);
  const M2 = new Float64Array(9);
  const X = new Float32Array(ringMax);
  const Y = new Float32Array(ringMax);
  const Z = new Float32Array(ringMax);
  const scratch = new Float32Array((ARC_N + 3) * 3);

  // orientation: a resting view, and the turns under way on top of it (each blends the one before into its own view)
  let base: Q;
  const turns: { q: Q; t0: number }[] = [];
  let drag: { v0: V3; q0: Q; q: Q } | null = null;
  let press: { id: number; x: number; y: number } | null = null;
  let cur: Shown;
  const fading: Shown[] = [];

  let raf = 0;
  let dirty = false;
  let seen = true;
  let back = 0;
  let readTimer = 0;
  let inkStale = true;

  function shown(p: GlobePlace, t0: number): Shown {
    const v = vec(p.lat, p.lon);
    let arc: Float32Array | null = null;
    if (p !== origin) {
      arc = new Float32Array((ARC_N + 1) * 3);
      greatCircle(origin!, p, ARC_N).forEach((g, i) => arc!.set(vec(g.lat, g.lon), i * 3));
    }
    return { place: p, v, view: viewOf(centreOf(originV, v)), arc, i0: 0, i1: 0, name: null, from: null, t0, out: Infinity, p: 1 };
  }

  /** A name's place round its dot in the resting view: inside the limb, off the arc, off the other mark and the other name. */
  function label(text: string, x: number, y: number, marks: number[][], pts: number[], other: number[] | null): [Label, number[]] {
    const w = c!.measureText(text).width;
    let best: Label = { text, dx: 0, dy: 0, align: 'left', w };
    let bestBox: number[] = [];
    let bestCost = Infinity;
    for (let k = 0; k < SPOTS.length; k++) {
      const [dx, dy, align] = SPOTS[k];
      const x0 = x + dx - (align === 'right' ? w : align === 'center' ? w / 2 : 0);
      const x1 = x0 + w;
      const y0 = y + dy - 9.5;
      const y1 = y + dy + 2;
      let cost = k;
      for (const [bx, by] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) cost += 200 * Math.max(0, Math.hypot(bx - cx, by - cy) - (R - 5));
      let through = 0;
      for (let i = 0; i < pts.length; i += 2) if (pts[i] > x0 - 3 && pts[i] < x1 + 3 && pts[i + 1] > y0 - 2.5 && pts[i + 1] < y1 + 2.5) through++;
      cost += Math.min(60, 12 * through);
      for (const [mx, my] of marks) if ((mx !== x || my !== y) && mx > x0 - 6 && mx < x1 + 6 && my > y0 - 6 && my < y1 + 6) cost += 60;
      if (other && x0 < other[2] + 4 && x1 > other[0] - 4 && y0 < other[3] + 2 && y1 > other[1] - 2) cost += 60;
      if (cost < bestCost) {
        bestCost = cost;
        best = { text, dx, dy, align, w };
        bestBox = [x0, y0, x1, y1];
      }
    }
    return [best, bestBox];
  }

  /** What depends on the size: where a place's arc starts and stops, and where its names sit, in its resting view. */
  function layout(s: Shown) {
    const m = matrix(s.view, M2);
    const at = (v: ArrayLike<number>, o = 0) => [cx + R * (m[0] * v[o] + m[1] * v[o + 1] + m[2] * v[o + 2]), cy - R * (m[3] * v[o] + m[4] * v[o + 1] + m[5] * v[o + 2])];
    const [px, py] = at(s.v);
    const [ox, oy] = at(originV);
    const pts: number[] = [];
    s.i0 = s.i1 = 0;
    if (s.arc) {
      const all: number[][] = [];
      for (let i = 0; i <= ARC_N; i++) all.push(at(s.arc, i * 3));
      const step = (i: number) => Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]);
      let i0 = ARC_N;
      let i1 = 0;
      for (let i = 1, acc = 0; i <= ARC_N; acc += step(i++)) {
        if (acc + step(i) >= GAP0) {
          i0 = i - 1 + (GAP0 - acc) / step(i);
          break;
        }
      }
      for (let i = ARC_N, acc = 0; i >= 1; acc += step(i--)) {
        if (acc + step(i) >= GAP1) {
          i1 = i - (GAP1 - acc) / step(i);
          break;
        }
      }
      if (i1 > i0) {
        s.i0 = i0;
        s.i1 = i1;
        for (let i = Math.ceil(i0); i <= i1; i++) pts.push(all[i][0], all[i][1]);
      }
    }
    c!.font = FONT;
    const marks = s.place === origin ? [[px, py]] : [[px, py], [ox, oy]];
    const [name, box] = label(s.place.name, px, py, marks, pts, null);
    s.name = name;
    s.from = s.place !== origin && Math.hypot(px - ox, py - oy) >= NAME_ORIGIN_FROM ? label(origin!.name, ox, oy, marks, pts, box)[0] : null;
  }

  function size(): boolean {
    const w = canvas!.clientWidth;
    const h = canvas!.clientHeight;
    const d = Math.min(window.devicePixelRatio || 1, 3);
    if (!w || !h || (w === W && h === H && d === dpr)) return false;
    W = w;
    H = h;
    dpr = d;
    canvas!.width = Math.round(w * d);
    canvas!.height = Math.round(h * d);
    R = Math.min((w * SPAN) / 2, (h - 6) / 2);
    cx = w / 2;
    cy = h / 2;
    // The light comes from the upper left. The sea is a cool veil over the rail's ground, thinning away from the
    // light; a little warm light lies over land and sea alike near it; the far side falls into shadow; the limb darkens
    // all round and, on the lit side only, catches the light in its last few px; the rim is a hairline, bright there.
    const lx = cx - 0.4 * R;
    const ly = cy - 0.46 * R;
    gSea = c!.createRadialGradient(lx, ly, 0, lx, ly, 1.9 * R);
    gSea.addColorStop(0, 'rgba(150, 186, 206, 0.3)');
    gSea.addColorStop(0.42, 'rgba(122, 158, 180, 0.19)');
    gSea.addColorStop(1, 'rgba(92, 122, 144, 0.06)');
    gLight = c!.createRadialGradient(lx, ly, 0, lx, ly, 1.2 * R);
    gLight.addColorStop(0, 'rgba(244, 238, 226, 0.13)');
    gLight.addColorStop(1, 'rgba(244, 238, 226, 0)');
    gShade = c!.createRadialGradient(lx, ly, 0.7 * R, lx, ly, 1.85 * R);
    gShade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    gShade.addColorStop(0.5, 'rgba(0, 0, 0, 0.34)');
    gShade.addColorStop(1, 'rgba(0, 0, 0, 0.8)');
    gLimb = c!.createRadialGradient(cx, cy, 0.6 * R, cx, cy, R);
    gLimb.addColorStop(0, 'rgba(0, 0, 0, 0)');
    gLimb.addColorStop(0.7, 'rgba(0, 0, 0, 0.1)');
    gLimb.addColorStop(0.92, 'rgba(0, 0, 0, 0.3)');
    gLimb.addColorStop(1, 'rgba(0, 0, 0, 0.58)');
    gGlow = c!.createRadialGradient(cx + 0.07 * R, cy + 0.08 * R, 0.93 * R, cx + 0.07 * R, cy + 0.08 * R, 1.08 * R);
    gGlow.addColorStop(0, 'rgba(226, 236, 240, 0)');
    gGlow.addColorStop(1, 'rgba(226, 236, 240, 0.3)');
    gRim = c!.createLinearGradient(cx - 0.66 * R, cy - 0.75 * R, cx + 0.66 * R, cy + 0.75 * R);
    gRim.addColorStop(0, 'rgba(235, 231, 224, 0.75)');
    gRim.addColorStop(0.5, 'rgba(235, 231, 224, 0.3)');
    gRim.addColorStop(1, 'rgba(235, 231, 224, 0.1)');
    return true;
  }

  // --- drawing ---------------------------------------------------------------------------------------------------

  /** Add the near-side part of a line of n unit vectors to the path, cut at the horizon. */
  function polyline(P: Float32Array, n: number) {
    let px = 0;
    let py = 0;
    let pz = 0;
    for (let i = 0; i < n; i++) {
      const a = P[i * 3];
      const b = P[i * 3 + 1];
      const d = P[i * 3 + 2];
      const x = M[0] * a + M[1] * b + M[2] * d;
      const y = M[3] * a + M[4] * b + M[5] * d;
      const z = M[6] * a + M[7] * b + M[8] * d;
      if (i > 0 && z > 0 !== pz > 0) {
        const t = pz / (pz - z);
        const hx = px + t * (x - px);
        const hy = py + t * (y - py);
        const l = Math.hypot(hx, hy) || 1;
        if (z > 0) c!.moveTo(cx + (R * hx) / l, cy - (R * hy) / l);
        else c!.lineTo(cx + (R * hx) / l, cy - (R * hy) / l);
      }
      if (z > 0) {
        if (i === 0) c!.moveTo(cx + R * x, cy - R * y);
        else c!.lineTo(cx + R * x, cy - R * y);
      }
      px = x;
      py = y;
      pz = z;
    }
  }

  /**
   * The land, as two paths. `fill` is for an even-odd fill inside a clip to the disc: a ring's far-side stretch is
   * carried round outside the limb by the bearing it has from the centre, which closes the near-side part correctly
   * however the ring crosses the horizon; a ring that holds the point directly behind the globe is turned inside out
   * with one more circle (its winding about the centre says so). `coast` is the near-side coastline alone, for the
   * hairline: no horizon, and none of the source's cuts along the 180° meridian.
   */
  function landPaths(): [Path2D, Path2D] {
    const Ro = R + 3;
    const fill = new Path2D();
    const coast = new Path2D();
    for (const { p, n, s, cut } of rings!) {
      let first = -1;
      for (let i = 0; i < n; i++) {
        const a = p[i * 3];
        const b = p[i * 3 + 1];
        const d = p[i * 3 + 2];
        X[i] = M[0] * a + M[1] * b + M[2] * d;
        Y[i] = M[3] * a + M[4] * b + M[5] * d;
        if ((Z[i] = M[6] * a + M[7] * b + M[8] * d) > 0 && first < 0) first = i;
      }
      if (first < 0) continue;
      fill.moveTo(cx + R * X[first], cy - R * Y[first]);
      coast.moveTo(cx + R * X[first], cy - R * Y[first]);
      let j = first;
      let hidden = false;
      let turn = 0; // the ring's winding about the centre, by bearing
      let aj = Math.atan2(Y[j], X[j]);
      let a0 = 0; // the bearing where the ring went behind, the bearing it has now, and how far round it has gone
      let ah = 0;
      let sweep = 0;
      for (let k = 1; k <= n; k++) {
        const i = (first + k) % n;
        const a = Math.atan2(Y[i], X[i]);
        turn += wrap(a - aj);
        aj = a;
        if (Z[i] > 0 !== Z[j] > 0) {
          // the horizon, on the great circle between the two points
          const t = Z[j] / (Z[j] - Z[i]);
          let hx = X[j] + t * (X[i] - X[j]);
          let hy = Y[j] + t * (Y[i] - Y[j]);
          const l = Math.hypot(hx, hy) || 1;
          hx = cx + (R * hx) / l;
          hy = cy - (R * hy) / l;
          const ac = Math.atan2(cy - hy, hx - cx);
          if (Z[i] > 0) {
            sweep += wrap(ac - ah);
            // (canvas angles run the other way: y is down)
            if (Math.abs(sweep) > 1e-4) fill.arc(cx, cy, Ro, -a0, -(a0 + sweep), sweep > 0);
            hidden = false;
            coast.moveTo(hx, hy);
          } else {
            a0 = ah = ac;
            sweep = 0;
            hidden = true;
            if (!cut[i]) coast.lineTo(hx, hy);
          }
          fill.lineTo(hx, hy);
        }
        if (hidden) {
          sweep += wrap(a - ah);
          ah = a;
        } else {
          const x = cx + R * X[i];
          const y = cy - R * Y[i];
          fill.lineTo(x, y);
          if (cut[i]) coast.moveTo(x, y);
          else coast.lineTo(x, y);
        }
        j = i;
      }
      fill.closePath();
      if (Math.round(turn / TAU) === -s) {
        fill.moveTo(cx + Ro, cy);
        fill.arc(cx, cy, Ro, 0, TAU);
      }
    }
    return [fill, coast];
  }

  /** A point on screen: x, y and how far it stands toward the eye (0 on the limb, 1 at the centre; under 0 behind). */
  const at = (v: V3) => [cx + R * (M[0] * v[0] + M[1] * v[1] + M[2] * v[2]), cy - R * (M[3] * v[0] + M[4] * v[1] + M[5] * v[2]), M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
  /** Marks thin out as they near the limb, and are gone behind it. */
  const near = (z: number) => clamp01(z / 0.14);

  function text(l: Label, x: number, y: number, alpha: number, colour: string) {
    if (alpha < 0.01) return;
    let tx = x + l.dx;
    // (only while the globe is away from its resting view can a name reach the canvas's edge: keep it on)
    const left = tx - (l.align === 'right' ? l.w : l.align === 'center' ? l.w / 2 : 0);
    tx += Math.max(0, 2 - left) - Math.max(0, left + l.w - (W - 2));
    c!.globalAlpha = alpha;
    c!.textAlign = l.align;
    c!.strokeStyle = 'rgba(0, 0, 0, 0.5)';
    c!.lineWidth = 3;
    c!.strokeText(l.text, tx, y + l.dy);
    c!.fillStyle = colour;
    c!.fillText(l.text, tx, y + l.dy);
  }

  /** One place: its arc as far as it has drawn, its dot, the ring that opens as the arc lands, its name. */
  function mark(s: Shown, alpha: number, now: number, oxyz: number[]) {
    const t = now - s.t0;
    const p = s.out < Infinity ? s.p : smoother((t - 100) / (TURN_MS - 100));
    const [x, y, z] = at(s.v);
    if (s.arc && s.i1 > s.i0 && p > 0) {
      const end = s.i0 + p * (s.i1 - s.i0);
      let n = 0;
      const put = (i: number) => {
        const k = Math.min(ARC_N - 1, Math.floor(i));
        const f = i - k;
        const v = unit([0, 1, 2].map((o) => s.arc![k * 3 + o] * (1 - f) + s.arc![k * 3 + 3 + o] * f) as V3);
        scratch.set(v, n++ * 3);
      };
      put(s.i0);
      for (let i = Math.floor(s.i0) + 1; i < end; i++) put(i);
      put(end);
      c!.beginPath();
      polyline(scratch, n);
      c!.globalAlpha = alpha;
      c!.strokeStyle = accent;
      c!.lineWidth = 1.25;
      c!.stroke();
    }
    const k = alpha * smooth(t / 240) * near(z);
    if (k > 0.01) {
      c!.fillStyle = accent;
      c!.globalAlpha = 0.16 * k;
      c!.beginPath();
      c!.arc(x, y, 7.5, 0, TAU);
      c!.fill();
      c!.globalAlpha = k;
      c!.beginPath();
      c!.arc(x, y, 3.1, 0, TAU);
      c!.fill();
      c!.strokeStyle = 'rgba(0, 0, 0, 0.6)';
      c!.lineWidth = 1.1;
      c!.stroke();
      const u = (t - PULSE_AT) / PULSE_MS;
      if (u > 0 && u < 1 && s.out === Infinity) {
        c!.globalAlpha = 0.6 * (1 - u) * (1 - u) * k;
        c!.strokeStyle = accent;
        c!.lineWidth = 1;
        c!.beginPath();
        c!.arc(x, y, 4 + 13 * (1 - (1 - u) ** 3), 0, TAU);
        c!.stroke();
      }
    }
    const named = alpha * smooth((t - 0.45 * TURN_MS) / (0.4 * TURN_MS));
    if (s.name) text(s.name, x, y, named * near(z), INK);
    if (s.from) text(s.from, oxyz[0], oxyz[1], named * near(oxyz[2]), INK_MUTED);
  }

  function draw(q: Q, now: number) {
    matrix(q, M);
    c!.setTransform(dpr, 0, 0, dpr, 0, 0);
    c!.clearRect(0, 0, W, H);
    c!.globalAlpha = 1;
    c!.lineJoin = 'round';
    c!.font = FONT;

    // the ball: sea and graticule; the land's shadow on the sea; the land, cut out of all that and laid on the rail's
    // ground as a warm veil with a hairline coast; then the light and the shading over land and sea alike
    const all = [cx - R, cy - R, 2 * R, 2 * R] as const;
    c!.save();
    c!.beginPath();
    c!.arc(cx, cy, R, 0, TAU);
    c!.clip();
    c!.fillStyle = gSea;
    c!.fillRect(...all);
    c!.beginPath();
    for (const g of graticule!) polyline(g, g.length / 3);
    c!.strokeStyle = INK;
    c!.globalAlpha = 0.16;
    c!.lineWidth = 0.5;
    c!.stroke();
    const [landmass, coast] = landPaths();
    c!.fillStyle = '#000';
    c!.globalAlpha = 0.36;
    c!.translate(0.8, 1);
    c!.fill(landmass, 'evenodd');
    c!.translate(-0.8, -1);
    c!.globalAlpha = 1;
    c!.globalCompositeOperation = 'destination-out';
    c!.fill(landmass, 'evenodd');
    c!.globalCompositeOperation = 'source-over';
    c!.fillStyle = INK;
    c!.globalAlpha = 0.3;
    c!.fill(landmass, 'evenodd');
    c!.strokeStyle = INK;
    c!.globalAlpha = 0.5;
    c!.lineWidth = 0.6;
    c!.lineCap = 'round';
    c!.stroke(coast);
    c!.lineCap = 'butt';
    c!.globalAlpha = 1;
    for (const g of [gLight, gShade, gLimb, gGlow]) {
      c!.fillStyle = g;
      c!.fillRect(...all);
    }
    c!.restore();
    c!.beginPath();
    c!.arc(cx, cy, R - 0.5, 0, TAU);
    c!.strokeStyle = gRim;
    c!.lineWidth = 1;
    c!.stroke();

    // the semester's places, the origin's ring, then the places leaving and the place it is on
    c!.fillStyle = INK;
    for (const d of dots) {
      const [x, y, z] = at(d);
      if (z <= 0) continue;
      c!.globalAlpha = 0.42 * near(z);
      c!.beginPath();
      c!.arc(x, y, 1.1, 0, TAU);
      c!.fill();
    }
    const o = at(originV);
    if (o[2] > 0) {
      c!.globalAlpha = near(o[2]);
      c!.beginPath();
      c!.arc(o[0], o[1], 3.1, 0, TAU);
      c!.fillStyle = 'rgba(0, 0, 0, 0.4)';
      c!.fill();
      c!.strokeStyle = INK;
      c!.lineWidth = 1.1;
      c!.stroke();
    }
    for (const s of fading) mark(s, clamp01(1 - (now - s.out) / FADE_MS), now, o);
    mark(cur, 1, now, o);
  }

  // --- time ------------------------------------------------------------------------------------------------------

  /** The orientation now: under the pointer, or the resting view carried through each turn under way. */
  function orient(now: number): Q {
    if (drag) return drag.q;
    let q = base;
    let done = -1;
    turns.forEach((t, i) => {
      const s = (now - t.t0) / TURN_MS;
      if (s >= 1) {
        q = t.q;
        done = i;
      } else q = slerp(q, t.q, ease(s));
    });
    if (done >= 0) {
      base = turns[done].q;
      turns.splice(0, done + 1);
    }
    return q;
  }

  function ink() {
    const was = accent;
    accent = getComputedStyle(host).getPropertyValue('--accent').trim() || INK;
    inkStale = false;
    return accent !== was;
  }

  function tick(now: number) {
    raf = 0;
    dirty = false;
    if (!W) return;
    if (inkStale) ink();
    // (before drawing: a place that has finished fading must not be drawn once more)
    for (let i = fading.length - 1; i >= 0; i--) if (now - fading[i].out >= FADE_MS) fading.splice(i, 1);
    const q = orient(now);
    draw(q, now);
    if (turns.length || fading.length || now - cur.t0 < PULSE_AT + PULSE_MS) request();
    // settled: the accent may have been eased by the page while the globe turned
    else if (!drag && ink()) draw(q, now);
  }
  /** Ask for one frame, unless one is coming or nobody could see it (it is then drawn when it can be seen). */
  function request() {
    dirty = true;
    if (!raf && seen && !document.hidden) raf = requestAnimationFrame(tick);
  }

  function reading(now: boolean) {
    const p = cur.place;
    const mi = p === origin ? '' : straightLine(origin!, p);
    host.setAttribute('aria-label', mi ? `Globe: ${p.name}, ${mi.replace(/ mi$/, ' miles')}${straightLineWords(origin!)}` : `Globe: ${p.name}`);
    if (!read || !num || !words) return;
    clearTimeout(readTimer);
    const set = () => {
      num.textContent = mi;
      words.textContent = mi ? straightLineWords(origin!) : '';
      read.style.opacity = mi ? '1' : '0';
    };
    if (now) return set();
    read.style.opacity = '0';
    readTimer = window.setTimeout(set, 0.5 * TURN_MS);
  }

  function setPlace(id: string) {
    const p = byId.get(id);
    if (!p || p === cur.place) return;
    const now = performance.now();
    const still = quiet();
    fading.length = still ? 0 : fading.length;
    if (!still) {
      cur.p = smoother((now - cur.t0 - 100) / (TURN_MS - 100));
      cur.out = now;
      fading.push(cur);
    }
    cur = shown(p, still ? -Infinity : now);
    if (W) layout(cur);
    if (still) {
      base = cur.view;
      turns.length = 0;
      clearTimeout(back);
    } else if (!drag) {
      clearTimeout(back);
      turns.push({ q: cur.view, t0: now });
    }
    inkStale = true;
    reading(still);
    request();
  }

  // --- the pointer -----------------------------------------------------------------------------------------------

  /** The point of the sphere under the pointer, in the view's space; outside the disc, the nearest point of the limb. */
  function grab(x: number, y: number): V3 {
    const r = canvas!.getBoundingClientRect();
    const u = (x - r.left - cx) / R;
    const v = -(y - r.top - cy) / R;
    const l = u * u + v * v;
    return l > 1 ? [u / Math.sqrt(l), v / Math.sqrt(l), 0] : [u, v, Math.sqrt(1 - l)];
  }
  const onDown = (e: PointerEvent) => {
    if (!e.isPrimary || e.button !== 0) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    if (!drag) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_PX) return;
      clearTimeout(back);
      const q0 = orient(performance.now());
      base = q0;
      turns.length = 0;
      drag = { v0: grab(press.x, press.y), q0, q: q0 };
      host.setAttribute('data-dragging', '');
    }
    drag.q = qmul(between(drag.v0, grab(e.clientX, e.clientY)), drag.q0);
    request();
  };
  const onUp = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    press = null;
    if (!drag) return;
    base = drag.q;
    drag = null;
    host.removeAttribute('data-dragging');
    back = window.setTimeout(() => {
      if (Boolean(options.still) || reduce.matches) base = cur.view;
      else turns.push({ q: cur.view, t0: performance.now() });
      request();
    }, RETURN_AFTER_MS);
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  // --- start -----------------------------------------------------------------------------------------------------

  const onSee = () => {
    if (dirty) request();
  };
  const io = new IntersectionObserver((es) => {
    seen = es[es.length - 1].isIntersecting;
    onSee();
  });
  io.observe(canvas);
  document.addEventListener('visibilitychange', onSee);
  const fit = () => {
    if (!size()) return;
    layout(cur);
    for (const s of fading) layout(s);
    request();
  };
  const ro = new ResizeObserver(fit);

  cur = shown(byId.get(options.place ?? '') ?? origin, -Infinity);
  base = cur.view;
  if (size()) {
    layout(cur);
    tick(performance.now());
  }
  ro.observe(canvas);
  addEventListener('resize', fit); // (a change of pixel ratio alone)
  reading(true);

  return {
    setPlace,
    destroy() {
      cancelAnimationFrame(raf);
      clearTimeout(back);
      clearTimeout(readTimer);
      io.disconnect();
      ro.disconnect();
      removeEventListener('resize', fit);
      document.removeEventListener('visibilitychange', onSee);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
    },
  };
}
