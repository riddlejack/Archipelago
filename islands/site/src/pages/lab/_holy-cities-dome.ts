// St Peter's dome drawn in section, a still: the lab page /lab/holy-cities-dome/. The pitch for the Holy Cities
// room's drawn piece, for Jack to say yes or no to before anything moves.
//
//   import { mountDome } from './_holy-cities-dome';
//   mountDome(hostEl);   // reads ?state=section|chain and ?ink=1 from the page's address
//
// What it draws, from the floor of the basilica to the cross, on the dark of the basilica:
//  - the cut, heaviest line, ruled: every straight run one segment, every curve one true arc (RULED in
//    _holy-cities-dome-data.ts, set out from Letarouilly's plates; sources and every approximation are there), its
//    poché an engraver's even 45° hatching clipped to the cut;
//  - the elevation beyond the cut, about half the cut's weight: the far half of the drum (paired pilasters, windows,
//    attic), the ribs and panels of the dome inside, the lantern seen through the eye, the drum's buttress columns and
//    the outer ribs outside, the grottoes' arcade under the floor, and the crossing looking north: the giant pilasters
//    of the piers, the main entablature, the north arch and its pendentives. Nothing beyond shows through the cut;
//  - ornament, finest, in gold: the mosaics' frames, the roundels, the friezes' lettering as a line;
//  - the light, the only soft thing: the sun's shafts through the two drum windows it reached at 10:38:56 on
//    14 April 2025 (below), traced in three dimensions from each window's clear opening to the first surface they
//    meet, where they land as lit patches; and the ground's warm lift around them;
//  - three figures six feet tall at true scale, in gold, ringed, where Jack photographed from, with leaders to labels;
//  - the title, set like the Australia room's passage titles, clear of the rail's 300 px.
// ?state=chain adds Poleni's hanging chain as a small diagram of its own under the title (computed: a funicular loaded
// like the dome, see chain()). ?ink=1 is the drawing alone: no light, no figures, no title.
//
// Drawn once per size as inline SVG (device-resolution lines) between two small canvases (the ground under it, the
// light over it). Nothing animates and no loop runs; a resize redraws.

import { CROSSING, CUT, DRUM, GROTTOES, INTRADOS_ARC, LANTERN, OUTER_SHELL, RULED } from './_holy-cities-dome-data';

// ---- the record --------------------------------------------------------------------------------------------------
// Where and when: Jack's iPhone photograph under the dome, 14 April 2025 at 10:38:56 CEST (08:38:56 UTC), GPS
// 41.90219 N 12.45417 E. The sun's position there and then, from astronomy-engine 2.1.19 (the library in
// pipeline/requirements.txt: Equator of date, Horizon with normal refraction, observer 30 m up):
export const RECORD = {
  lat: 41.90219,
  lon: 12.45417,
  local: '2025-04-14T10:38:56+02:00',
  azimuth: 123.22, // degrees east of north: the sun stood in the south-east
  altitude: 43.66, // degrees above the horizon
  /** the basilica's long axis, degrees east of north (OpenStreetMap footprint; see the data file) */
  axis: 89.5,
} as const;

const D2R = Math.PI / 180;
// The sun's direction in the section's frame: X east along the axis (to the right), Y up, Z north (into the page).
const SUN = (() => {
  const az = RECORD.azimuth * D2R;
  const alt = RECORD.altitude * D2R;
  const e = Math.cos(alt) * Math.sin(az);
  const n = Math.cos(alt) * Math.cos(az);
  const u = Math.sin(alt);
  const a = RECORD.axis * D2R;
  return { x: e * Math.sin(a) + n * Math.cos(a), z: -e * Math.cos(a) + n * Math.sin(a), y: u };
})();
/** the light travels opposite to the sun: west, north and down; on the section it falls at this angle */
const RAY = { x: -SUN.x, y: -SUN.y, z: -SUN.z };
export const SHAFT_DEG = Math.atan2(SUN.y, SUN.x) / D2R; // 48.9° below the horizontal, falling from right to left

// ---- inks and ground, sampled from Jack's photograph under the dome (fdf4eb234084, 1200 x 653, EXIF upright) ------
// The darkest warm tones in it (r > g >= b, the darkest 0.5%: the coffers of the arms' vaults and the frame's corners)
// average rgb(48 17 7). The ground keeps that hue (14°) and goes near black: at the screen's edges rgb(13 8 6); round
// the lit part of the drawing it lifts, warm, to rgb(38 21 12), as if the sunlight in the drum were the only light in
// the room. Inks: ivory, the mean of the brightest 5% of its warm, unsaturated pixels (the stucco of the ribs and
// drum); gold, the mean of its saturated mid-bright gold (hue 28-48°).
export const GROUND = 'rgb(13 8 6)';
const GROUND_RGB = [13, 8, 6];
const LIFT_RGB = [38, 21, 12];
const IVORY = '199 192 182';
const GOLD = '197 151 98';

// ---- geometry helpers ----------------------------------------------------------------------------------------------
type Pt = [number, number];
const pairs = (a: number[]): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i + 1 < a.length; i += 2) out.push([a[i], a[i + 1]]);
  return out;
};
const mirror = (ps: Pt[]): Pt[] => ps.map(([x, y]) => [-x, y] as Pt);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Catmull-Rom through measured points, sampled about every `step` metres (for the hand-measured curves). */
function smooth(ps: Pt[], step = 0.2): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < ps.length - 1; i++) {
    const p0 = ps[Math.max(0, i - 1)];
    const p1 = ps[i];
    const p2 = ps[i + 1];
    const p3 = ps[Math.min(ps.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(ps[ps.length - 1]);
  return out;
}

// ---- the ruled cut -------------------------------------------------------------------------------------------------
// RULED's paths in metres, put on the page as SVG path data: lines stay lines and arcs go out as SVG arcs, so the
// browser draws them true at any size. s = -1 draws a piece's mirror (west of the axis).
type Op = { c: 'M' | 'L'; x: number; y: number } | { c: 'A'; cx: number; cy: number; rx: number; ry: number; x: number; y: number; ccw: boolean } | { c: 'Z' };
function ops(d: (string | number)[]): Op[] {
  const out: Op[] = [];
  let i = 0;
  const n = () => d[i++] as number;
  while (i < d.length) {
    const c = d[i++];
    if (c === 'M' || c === 'L') out.push({ c, x: n(), y: n() });
    else if (c === 'A') {
      const cx = n();
      const cy = n();
      out.push({ c: 'A', cx, cy, rx: NaN, ry: NaN, x: n(), y: n(), ccw: n() === 1 });
    } else if (c === 'E') out.push({ c: 'A', cx: n(), cy: n(), rx: n(), ry: n(), x: n(), y: n(), ccw: n() === 1 });
    else out.push({ c: 'Z' });
  }
  return out;
}
const RULED_OPS = RULED.map((r) => ({ name: r.name, mirror: r.mirror, ops: ops(r.d) }));
/** every drawn copy of every cut piece: [ops, side] */
const CUT_COPIES: [Op[], 1 | -1][] = RULED_OPS.flatMap((r) => (r.mirror ? ([[r.ops, 1], [r.ops, -1]] as [Op[], 1 | -1][]) : ([[r.ops, 1]] as [Op[], 1 | -1][])));

/** SVG path data for a ruled piece; X, Y map metres to the page, `scale` is px per metre. */
function rulePath(o: Op[], s: 1 | -1, X: (x: number) => number, Y: (y: number) => number, scale: number): string {
  const f = (v: number) => (Math.round(v * 100) / 100).toString();
  let out = '';
  let px = 0;
  let py = 0;
  for (const op of o) {
    if (op.c === 'M' || op.c === 'L') {
      out += `${op.c}${f(X(s * op.x))} ${f(Y(op.y))}`;
      px = op.x;
      py = op.y;
    } else if (op.c === 'A') {
      const rx = Number.isNaN(op.rx) ? Math.hypot(px - op.cx, py - op.cy) : op.rx;
      const ry = Number.isNaN(op.ry) ? rx : op.ry;
      const a0 = Math.atan2((py - op.cy) / ry, (px - op.cx) / rx);
      const a1 = Math.atan2((op.y - op.cy) / ry, (op.x - op.cx) / rx);
      let span = op.ccw ? a1 - a0 : a0 - a1;
      while (span <= 0) span += 2 * Math.PI;
      while (span > 2 * Math.PI) span -= 2 * Math.PI;
      const large = span > Math.PI ? 1 : 0;
      // y up in metres, down on the page: counter-clockwise stays counter-clockwise to the eye, which in the page's
      // y-down frame is the negative-angle direction (sweep 0); a mirror turns it round
      const sweep = (op.ccw ? 0 : 1) ^ (s < 0 ? 1 : 0);
      out += `A${f(rx * scale)} ${f(ry * scale)} 0 ${large} ${sweep} ${f(X(s * op.x))} ${f(Y(op.y))}`;
      px = op.x;
      py = op.y;
    } else out += 'Z';
  }
  return out;
}

/** A ruled piece as polylines in metres (arcs sampled every `step` m), for tests against it. */
function ruleFlat(o: Op[], s: 1 | -1, step = 0.05): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  for (const op of o) {
    if (op.c === 'M') {
      cur = [[s * op.x, op.y]];
      out.push(cur);
    } else if (op.c === 'L') cur.push([s * op.x, op.y]);
    else if (op.c === 'A') {
      const [qx, qy] = cur[cur.length - 1];
      const px = s * qx;
      const rx = Number.isNaN(op.rx) ? Math.hypot(px - op.cx, qy - op.cy) : op.rx;
      const ry = Number.isNaN(op.ry) ? rx : op.ry;
      const a0 = Math.atan2((qy - op.cy) / ry, (px - op.cx) / rx);
      let a1 = Math.atan2((op.y - op.cy) / ry, (op.x - op.cx) / rx);
      if (op.ccw) while (a1 <= a0) a1 += 2 * Math.PI;
      else while (a1 >= a0) a1 -= 2 * Math.PI;
      const m = Math.max(2, Math.ceil((Math.abs(a1 - a0) * Math.max(rx, ry)) / step));
      for (let i = 1; i <= m; i++) {
        const a = lerp(a0, a1, i / m);
        cur.push([s * (op.cx + rx * Math.cos(a)), op.cy + ry * Math.sin(a)]);
      }
    } else cur.push(cur[0]);
  }
  return out;
}

/** The inner face of the inner shell, radius at height y (the fitted arc of the traced intrados; the attic below). */
function intrados(y: number): number {
  if (y <= 80) return lerp(21.5, 21.61, clamp((y - DRUM.attic.top) / (80 - DRUM.attic.top), 0, 1));
  const { cx, cy, r } = INTRADOS_ARC;
  const d = r * r - (y - cy) ** 2;
  return d > 0 ? cx + Math.sqrt(d) : 0;
}

/** Where the horizontal at y meets the drawn cut's inner face on the right (the ruled drum and dome). */
const DRUM_FLAT = RULED_OPS.filter((r) => r.name === 'drum' || r.name === 'pedestal').flatMap((r) => ruleFlat(r.ops, 1));
function innerFace(y: number, fallback: number): number {
  let best = Infinity;
  for (const ps of DRUM_FLAT) {
    for (let i = 0; i + 1 < ps.length; i++) {
      const [x0, y0] = ps[i];
      const [x1, y1] = ps[i + 1];
      if ((y0 <= y && y < y1) || (y1 <= y && y < y0)) {
        const x = x0 + ((y - y0) * (x1 - x0)) / (y1 - y0);
        if (x > 2 && x < best) best = x;
      }
    }
  }
  return best === Infinity ? fallback : best;
}
/** The traced outlines (the first pass), kept for Poleni's chain: its loads are computed from them, as before. */
const DOME_CUTS = CUT.filter((c) => c.src === '22').map((c) => pairs(c.p)).filter((ps) => ps.reduce((s, p) => s + p[0], 0) > 0);

// ---- the light: rays traced through a simple model of the inside -----------------------------------------------
// Air inside the building, in the section's frame (X east, Z north, Y up; metres). A model, not a survey: the floor; the
// crossing between the four piers (each pier's inner corner cut back on the diagonal); the arms beyond, 27.5 m wide (the
// openings under the crossing arches 20.8 m, Pl. 7); the arches' and arms' vaults; the drum (21.1 m) and the dome's
// measured intrados; the eye and the lantern.
function air(X: number, Y: number, Z: number): boolean {
  if (Y < 0) return false;
  const ax = Math.abs(X);
  const az = Math.abs(Z);
  const rho = Math.hypot(X, Z);
  if (ax > 70 || az > 70) return false;
  if (Y >= DRUM.ring.foot) {
    if (Y < DRUM.attic.top) return rho < 21.1;
    if (Y < DRUM.eye.y) return rho < intrados(Y) - 0.05;
    if (Y < LANTERN.panel) return rho < DRUM.eye.r;
    if (Y < LANTERN.entablature[1]) return rho < LANTERN.r;
    return false;
  }
  // the arms: east and west along X, north and south along Z; under the crossing arch the opening is 20.8 m
  const inArm = (along: number, across: number) => {
    if (along < 21) return false;
    const half = along < 27 ? 10.4 : 13.75;
    if (across >= half) return false;
    const crown = along < 27 ? CROSSING.arch.cy + Math.sqrt(Math.max(0, CROSSING.arch.r ** 2 - across ** 2)) : 32.7 + Math.sqrt(Math.max(0, 13.75 ** 2 - across ** 2));
    return Y < crown;
  };
  if (inArm(ax, az) || inArm(az, ax)) return true;
  if (ax >= 21 || az >= 21) return false;
  // the crossing: the pendentives above the order (taken as the drum's cylinder); the piers below
  if (Y >= CROSSING.entablature[5]) return rho < 21.0;
  if (ax > 10.4 && az > 10.4 && ax + az > 31.4) return false;
  return true;
}
/** March a ray from a point inside until it leaves the air; returns the last point in the air. */
function trace(X: number, Y: number, Z: number): { x: number; y: number; z: number; t: number } {
  let t = 0;
  const step = 0.04;
  let x = X;
  let y = Y;
  let z = Z;
  while (t < 200) {
    const nx = x + RAY.x * step;
    const ny = y + RAY.y * step;
    const nz = z + RAY.z * step;
    if (!air(nx, ny, nz)) break;
    x = nx;
    y = ny;
    z = nz;
    t += step;
  }
  return { x, y, z, t };
}

/** The sunlit windows and their rays. The drum has sixteen windows on the axes, each a clear opening 2.6 m wide from
 *  the sill at 61.2 m to the head at 66.5 m (Pl. 22) through a wall about 3 m deep. A point of the opening's inner face
 *  is lit when the line from it toward the sun also passes the opening's outer face, so the reveals cut the light
 *  exactly. At 10:38 two windows pass it, facing 112° and 134.5° (the sun at 123.2° stands almost exactly between
 *  them), each through the lower part of its opening. Each lit point's ray is followed through air() to the first
 *  surface it meets. The two lit windows are in the half of the drum in front of the section's plane; on the section
 *  they fall exactly where their twins on the far wall are drawn, so the shafts start at those drawn openings. */
interface SunRay {
  /** start (the window's inner face) and landing, section coords; z of the landing; weight */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  z1: number;
}
interface SunWindow {
  faces: number;
  rays: SunRay[];
  /** the opening on the section (projected): x range, sill and head */
  open: [number, number, number, number];
}
const WIN = { rIn: 21.1, depth: 3.0, half: 1.3, sill: DRUM.window.sill, head: DRUM.window.head };
function sunWindows(): SunWindow[] {
  const out: SunWindow[] = [];
  for (let j = 0; j < 16; j++) {
    const rel = 22.5 * j * D2R; // from east (the axis), toward the south (z < 0) for j = 1..7
    const nx = Math.cos(rel);
    const nz = -Math.sin(rel);
    const tx = -Math.sin(rel);
    const tz = -Math.cos(rel);
    const sn = SUN.x * nx + SUN.z * nz;
    if (sn <= 0.05) continue;
    // The windows facing 89.5° and 157°, 33.7° off the sun, pass under a tenth of their opening past the 3 m reveals,
    // and that sliver then runs into the buttress on the sun's side: the buttresses stand out to 29.6 m between the
    // windows (Pl. 22), their near face about 3 m from the window's centre line taking the paired columns as 3.5 m
    // across, and at 33.7° the sliver is 4.4 to 5 m off that line by then, still below the buttress's top. Left shut
    // (the first pass drew them faintly).
    const off = Math.abs(((RECORD.azimuth - (RECORD.axis + 22.5 * j) + 540) % 360) - 180);
    if (off > 20) continue;
    const rays: SunRay[] = [];
    const NU = 40;
    const NV = 64;
    for (let a = 0; a < NU; a++) {
      for (let b = 0; b < NV; b++) {
        const u = lerp(-WIN.half, WIN.half, (a + 0.5) / NU);
        const v = lerp(WIN.sill, WIN.head, (b + 0.5) / NV);
        const X = WIN.rIn * nx + u * tx;
        const Z = WIN.rIn * nz + u * tz;
        // toward the sun to the outer face
        const t = WIN.depth / sn;
        const Xo = X + SUN.x * t;
        const Yo = v + SUN.y * t;
        const Zo = Z + SUN.z * t;
        const uo = (Xo - (WIN.rIn + WIN.depth) * nx) * tx + (Zo - (WIN.rIn + WIN.depth) * nz) * tz;
        if (Math.abs(uo) > WIN.half || Yo < WIN.sill || Yo > WIN.head) continue;
        const s = { x: X - nx * 0.06, y: v, z: Z - nz * 0.06 };
        if (!air(s.x, s.y, s.z)) continue;
        const e = trace(s.x, s.y, s.z);
        rays.push({ x0: X, y0: v, x1: e.x, y1: e.y, z1: e.z });
      }
    }
    if (!rays.length) continue;
    const cx = WIN.rIn * nx;
    const hw = Math.abs(WIN.half * tx);
    out.push({ faces: (RECORD.axis + 22.5 * j) % 360, rays, open: [cx - hw, cx + hw, WIN.sill, WIN.head] });
  }
  return out;
}

// ---- Poleni's chain ----------------------------------------------------------------------------------------------
// Poleni (Memorie istoriche della gran cupola del Tempio Vaticano, Padua 1748) hung a chain loaded in proportion to
// the weights of the slices of a lune of the dome and the lantern on it, and found that, turned over, its line lay
// within the dome's thickness. His own weights are not to hand here, so the loads are taken from this measured
// section, as he took his from his: the dome's half-section from the springing (76.13 m, the top of the attic on
// Pl. 22) to the eye is cut into 16 voussoirs by rays from the intrados's centre; each weighs as its area times the
// distance of its centroid from the axis (a lune's slice, by Pappus), and the lantern's half-section loads the
// chain at the eye in the same way.
function inside(ps: Pt[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const [xi, yi] = ps[i];
    const [xj, yj] = ps[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
interface Chain {
  springY: number;
  /** the hanging chain's polygon, left to right, and its loads (x, y, weight 0..1) */
  line: Pt[];
  beads: { x: number; y: number; w: number }[];
  /** the largest distance (m, horizontally) by which the turned-over line leaves the dome's thickness (negative: it
   *  stays inside by that much at its closest) */
  outside: number;
}
function chain(): Chain {
  const springY = DRUM.attic.top;
  const shellBand: Pt[] = [...smooth(pairs(OUTER_SHELL.inner)), ...smooth(pairs(OUTER_SHELL.outer)).reverse()];
  const domeRight = DOME_CUTS;
  const lanternRight = CUT.filter((c) => c.src === '24').map((c) => pairs(c.p)).filter((ps) => ps.reduce((s, p) => s + p[0], 0) > 0);
  const inDome = (x: number, y: number) => domeRight.some((ps) => inside(ps, x, y)) || inside(shellBand, x, y) || (y < 107 && lanternRight.some((ps) => inside(ps, x, y)));
  const { cx, cy } = INTRADOS_ARC;
  const N = 16;
  const a0 = Math.atan2(springY - cy, 23.0 - cx);
  const a1 = Math.atan2(104.5 - cy, 3.45 - cx);
  const W = new Array(N).fill(0);
  const MX = new Array(N).fill(0);
  const h = 0.1;
  for (let x = 3.45; x < 26; x += h) {
    for (let y = springY; y < 106.6; y += h) {
      const px = x + h / 2;
      const py = y + h / 2;
      if (!inDome(px, py)) continue;
      const a = Math.atan2(py - cy, px - cx);
      const i = Math.floor(((a - a0) / (a1 - a0)) * N);
      if (i < 0 || i >= N) continue;
      W[i] += px * h * h;
      MX[i] += px * px * h * h;
    }
  }
  let lw = 0;
  let lmx = 0;
  for (let x = 0.05; x < 8; x += h) {
    for (let y = 104.5; y < 127; y += h) {
      if (!lanternRight.some((ps) => inside(ps, x, y))) continue;
      lw += x * h * h;
      lmx += x * x * h * h;
    }
  }
  const loads = W.map((w, i) => ({ x: MX[i] / Math.max(w, 1e-9), w })).concat([{ x: lmx / lw, w: lw }]).sort((p, q) => p.x - q.x);
  // the chain hangs from two points on the springing line and its lowest bead sits a given depth below it; Poleni's
  // question is whether any such chain, turned over, lies within the dome's thickness. Its ends are searched across
  // the wall's thickness at the springing and its depth across the shells' thickness at the eye, and the one that
  // stays deepest inside is drawn.
  const ext: Pt[] = [[DRUM.eye.r, 106.5], [8.0, 105.9], ...pairs(OUTER_SHELL.outer), [24.9, 80.0], [24.9, springY - 1]];
  const extX = (y: number) => {
    for (let i = 0; i < ext.length - 1; i++) {
      const [x0, y0] = ext[i];
      const [x1, y1] = ext[i + 1];
      if ((y <= y0 && y >= y1) || (y >= y0 && y <= y1)) return x0 + ((y - y0) * (x1 - x0)) / (y1 - y0 || 1e-9);
    }
    return 0;
  };
  const inX = (y: number) => (y >= DRUM.eye.y ? DRUM.eye.r : intrados(y));
  const shape = (H: number, xs: number) => {
    const pts: Pt[] = [[0, 0]];
    let slope = 0;
    let x = 0;
    let y = 0;
    for (const L of loads) {
      if (L.x >= xs) break;
      y += slope * (L.x - x);
      x = L.x;
      pts.push([x, y]);
      slope += L.w / H;
    }
    y += slope * (xs - x);
    pts.push([xs, y]);
    return pts;
  };
  const fit = (xs: number, rise: number) => {
    let lo = 1e-3;
    let hi = 1e7;
    for (let it = 0; it < 60; it++) {
      const mid = Math.sqrt(lo * hi);
      const sh = shape(mid, xs);
      if (sh[sh.length - 1][1] > rise) lo = mid;
      else hi = mid;
    }
    const half = shape(Math.sqrt(lo * hi), xs);
    let out = -Infinity;
    for (let i = 0; i < half.length - 1; i++) {
      for (let t = 0; t <= 1; t += 0.1) {
        const x = lerp(half[i][0], half[i + 1][0], t);
        const yUp = springY + (rise - lerp(half[i][1], half[i + 1][1], t));
        if (x < DRUM.eye.r) continue;
        out = Math.max(out, inX(yUp) - x, x - extX(yUp));
      }
    }
    return { half, out };
  };
  const wallIn = intrados(springY + 0.01);
  const wallOut = 24.9;
  let best = { half: [] as Pt[], out: Infinity, rise: 0 };
  for (let i = 1; i < 12; i++) {
    const xs = lerp(wallIn, wallOut, i / 12);
    for (let j = 1; j < 12; j++) {
      const rise = lerp(DRUM.eye.y, 106.4, j / 12) - springY;
      const f = fit(xs, rise);
      if (f.out < best.out) best = { ...f, rise };
    }
  }
  const half = best.half;
  const rise = best.rise;
  const outside = best.out;
  const line: Pt[] = [...mirror(half).reverse(), ...half.slice(1)].map(([x, y]) => [x, springY - rise + y] as Pt);
  const wmax = Math.max(...loads.map((l) => l.w));
  const xs = half[half.length - 1][0];
  const beads = loads
    .filter((l) => l.x < xs)
    .flatMap((l) => {
      const y = line.find((p) => Math.abs(p[0] - l.x) < 1e-6)?.[1] ?? springY;
      return [
        { x: l.x, y, w: l.w / wmax },
        { x: -l.x, y, w: l.w / wmax },
      ];
    });
  return { springY, line, beads, outside };
}

// ---- the drawing ---------------------------------------------------------------------------------------------------
type Style = 'elev' | 'fine' | 'orn' | 'figure';

interface Layout {
  W: number;
  H: number;
  k: number; // CSS px per metre
  ox: number; // the axis
  oy: number; // the floor
  /** the chain diagram's width (the free space under the title, clear of the drawing) */
  diagW: number;
}

/** Where the drawing goes. The rail keeps the leftmost 300 px; the title column starts at 340 px. The drawing fills the
 *  height; its axis sits right of centre, clear of the title (the drum and its buttresses, 30 m each side, at the
 *  title's height) and with room on the right for the labels; the space under the title, left of the crossing's
 *  faded ends, is the chain diagram's. */
function layout(W: number, H: number, titleRight: number, labelW: number): Layout {
  const top = Math.max(26, H * 0.03);
  const bottom = Math.max(30, H * 0.035);
  const k = (H - top - bottom) / (LANTERN.cross.top + 6.2);
  const lo = titleRight + 40 + 30.5 * k;
  const hi = W - 40 - labelW - (LABEL_X + 0.6) * k;
  const ox = lo > hi ? (lo + hi) / 2 : clamp(W * 0.62, lo, hi);
  const diagW = clamp(ox - 46 * k - 24 - 340, 0, 420);
  return { W, H, k, ox, oy: H - bottom - 5.6 * k, diagW };
}

class Ink {
  private d: Record<Style, string[]> = { elev: [], fine: [], orn: [], figure: [] };
  constructor(private L: Layout) {}
  sx = (x: number) => this.L.ox + x * this.L.k;
  sy = (y: number) => this.L.oy - y * this.L.k;
  private f = (v: number) => (Math.round(v * 10) / 10).toString();
  poly(style: Style, ps: Pt[], closed = false) {
    if (ps.length < 2) return;
    let s = `M${this.f(this.sx(ps[0][0]))} ${this.f(this.sy(ps[0][1]))}`;
    for (let i = 1; i < ps.length; i++) s += `L${this.f(this.sx(ps[i][0]))} ${this.f(this.sy(ps[i][1]))}`;
    if (closed) s += 'Z';
    this.d[style].push(s);
  }
  /** a polyline and its mirror about the axis */
  both(style: Style, ps: Pt[], closed = false) {
    this.poly(style, ps, closed);
    this.poly(style, mirror(ps), closed);
  }
  line(style: Style, x0: number, y0: number, x1: number, y1: number) {
    this.poly(style, [
      [x0, y0],
      [x1, y1],
    ]);
  }
  hline(style: Style, y: number, x0: number, x1: number) {
    this.line(style, x0, y, x1, y);
  }
  rect(style: Style, x0: number, y0: number, x1: number, y1: number) {
    this.poly(
      style,
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      true,
    );
  }
  ellipse(style: Style, cx: number, cy: number, rx: number, ry: number, n = 40) {
    const ps: Pt[] = [];
    for (let i = 0; i <= n; i++) ps.push([cx + rx * Math.cos((i / n) * 2 * Math.PI), cy + ry * Math.sin((i / n) * 2 * Math.PI)]);
    this.poly(style, ps);
  }
  arc(style: Style, cx: number, cy: number, r: number, a0: number, a1: number, n = 48) {
    const ps: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const a = lerp(a0, a1, i / n) * D2R;
      ps.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    this.poly(style, ps);
  }
  paths(): Record<Style, string> {
    const o = {} as Record<Style, string>;
    for (const k of Object.keys(this.d) as Style[]) o[k] = this.d[k].join('');
    return o;
  }
}

// ---- the figures: six feet (1.83 m) tall, drafted as an architect's scale figures ----------------------------------
// A closed outline in profile (facing +x before `dir`), metres from the feet. At this drawing's scale a figure is about
// fifteen pixels tall: the smallness is the point. Up: head back, the phone raised. Down: leaning on the rail, head
// bowed. Out: upright at the rail, a hand on it.
type Pose = 'up' | 'down' | 'out';
function figure(ink: Ink, fx: number, fy: number, pose: Pose, dir: 1 | -1) {
  const P = (ps: Pt[]): Pt[] => ps.map(([x, y]) => [fx + dir * x, fy + y] as Pt);
  const lean = pose === 'down' ? 0.16 : 0;
  // the torso leans by shearing everything above the hips
  const sh = (ps: Pt[]): Pt[] => ps.map(([x, y]) => [x + (y > 0.95 ? ((y - 0.95) / 0.75) * lean : 0), y] as Pt);
  const body: Pt[] = sh([
    [-0.07, 0.0],
    [-0.08, 0.3],
    [-0.06, 0.52],
    [-0.12, 0.92],
    [-0.1, 1.12],
    [-0.13, 1.38],
    [-0.1, 1.5],
    [-0.04, 1.56],
    [0.05, 1.56],
    [0.12, 1.44],
    [0.11, 1.16],
    [0.11, 0.95],
    [0.09, 0.52],
    [0.07, 0.1],
    [0.2, 0.02],
    [0.19, 0.0],
  ]);
  ink.poly('figure', P(body), true);
  // the head: back and up for 'up', forward and down for 'down'
  const hc: Pt = pose === 'up' ? [-0.04, 1.68] : pose === 'down' ? [0.06 + lean * 1.1, 1.62] : [0.02, 1.69];
  const hp: Pt[] = [];
  for (let i = 0; i <= 20; i++) hp.push([hc[0] + 0.105 * Math.cos((i / 20) * 2 * Math.PI), hc[1] + 0.12 * Math.sin((i / 20) * 2 * Math.PI)]);
  ink.poly('figure', P(hp), true);
  // the near leg's line, the arm
  ink.poly('figure', P([
    [0.02, 0.9],
    [0.0, 0.5],
    [-0.02, 0.08],
  ]));
  const arm: Pt[] =
    pose === 'up'
      ? [
          [0.0, 1.47],
          [0.1, 1.68],
          [0.08, 1.9],
        ]
      : pose === 'down'
        ? sh([
            [0.0, 1.47],
            [0.12, 1.22],
            [0.3, 1.1],
          ])
        : [
            [0.0, 1.47],
            [0.08, 1.2],
            [0.26, 1.06],
          ];
  ink.poly('figure', P(arm));
  if (pose === 'up') ink.poly('figure', P([[0.04, 1.92], [0.13, 1.88]]));
}

// ---- building the scene: everything beyond the cut ---------------------------------------------------------------
function buildInk(L: Layout, opts: { figures: boolean }) {
  const ink = new Ink(L);

  // the outer ribs beyond the cut (Pl. 22, measured column by column): the dome's silhouette
  ink.both('elev', smooth(pairs(OUTER_SHELL.rib)));

  // the window the section passes through, each side: its far reveal seen square on between the cut sill and head, and
  // its glazing in the thickness of the wall (Pl. 22)
  for (const s of [-1, 1]) {
    const g = 22.3;
    ink.line('elev', s * g, 60.53, s * g, 65.55);
    ink.line('fine', s * (g + 0.16), 60.53, s * (g + 0.16), 65.55);
    for (const y of [62.0, 63.6, 65.1]) ink.line('fine', s * g, y, s * (g + 0.16), y);
    ink.line('fine', s * 24.4, 61.0, s * 24.4, 66.89);
  }


  // ---- the drum inside, its far half: a true cylinder set out from Pl. 22's levels ----
  const R = DRUM.order.r;
  const xOf = (r: number, psiDeg: number) => r * Math.cos(psiDeg * D2R);
  const face = (y: number) => innerFace(y, 21.1);
  // levels across
  for (const y of [DRUM.pedestal.foot + 0.02, DRUM.pedestal.die, DRUM.pedestal.cap, DRUM.pedestal.top, DRUM.order.entablature, DRUM.order.frieze, DRUM.order.cornice, DRUM.order.top, DRUM.attic.panel, DRUM.attic.panelTop, DRUM.attic.top]) {
    const r = face(y);
    ink.hline('fine', y, -r, r);
  }
  // pilasters in pairs between the windows; bases and capitals
  for (let j = 0; j < 8; j++) {
    const pc = 11.25 + 22.5 * j;
    for (const s of [-1, 1]) {
      const c = pc + ((s * DRUM.pilaster.pairHalf) / R) / D2R;
      const hw = DRUM.pilaster.half / R / D2R;
      const xa = xOf(R, c - hw);
      const xb = xOf(R, c + hw);
      ink.line('fine', xa, DRUM.order.shaft, xa, DRUM.order.capital);
      ink.line('fine', xb, DRUM.order.shaft, xb, DRUM.order.capital);
      ink.line('orn', xOf(R, c), DRUM.order.shaft + 0.4, xOf(R, c), DRUM.order.capital - 0.3);
      const xa2 = xOf(R, c - hw * 1.18);
      const xb2 = xOf(R, c + hw * 1.18);
      ink.rect('fine', Math.min(xa2, xb2), DRUM.order.capital, Math.max(xa2, xb2), DRUM.order.entablature);
      ink.hline('orn', (DRUM.order.capital + DRUM.order.entablature) / 2, Math.min(xa2, xb2), Math.max(xa2, xb2));
      const xa3 = xOf(R, c - hw * 1.12);
      const xb3 = xOf(R, c + hw * 1.12);
      ink.rect('fine', Math.min(xa3, xb3), DRUM.order.base, Math.max(xa3, xb3), DRUM.order.shaft);
    }
    // the pedestal's block under the pair, and the attic's pilaster strip over it
    const hwp = (DRUM.pilaster.pairHalf + DRUM.pilaster.half + 0.15) / R / D2R;
    const pa = xOf(DRUM.pedestal.r, pc - hwp);
    const pb = xOf(DRUM.pedestal.r, pc + hwp);
    ink.line('fine', pa, DRUM.pedestal.die, pa, DRUM.pedestal.cap);
    ink.line('fine', pb, DRUM.pedestal.die, pb, DRUM.pedestal.cap);
    ink.line('fine', pa, DRUM.attic.panel, pa, DRUM.attic.panelTop);
    ink.line('fine', pb, DRUM.attic.panel, pb, DRUM.attic.panelTop);
  }
  // windows, on the axes, alternately with triangular and segmental pediments; the medallions under them
  const W = DRUM.window;
  for (let j = 1; j < 8; j++) {
    const pw = 22.5 * j;
    const xc = xOf(R, pw);
    const xf0 = xOf(R, pw + (W.frameHalf / R) / D2R);
    const xf1 = xOf(R, pw - (W.frameHalf / R) / D2R);
    const xo0 = xOf(R, pw + (W.openHalf / R) / D2R);
    const xo1 = xOf(R, pw - (W.openHalf / R) / D2R);
    ink.rect('fine', xf0, W.frameFoot, xf1, W.frameTop);
    ink.rect('fine', xo0, W.sill, xo1, W.head);
    if (j % 2 === 1) {
      ink.poly('fine', [
        [xf0, W.frameTop],
        [xc, W.apex],
        [xf1, W.frameTop],
      ]);
    } else {
      const ps: Pt[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        ps.push([lerp(xf0, xf1, t), W.frameTop + (W.apex - W.frameTop) * Math.sin(Math.PI * t)]);
      }
      ink.poly('fine', ps);
    }
    const sw = Math.sin(pw * D2R);
    ink.ellipse('orn', xc, 59.7, 0.32 * sw, 0.36, 16);
    ink.ellipse('orn', xOf(DRUM.pedestal.r, pw), (DRUM.pedestal.die + DRUM.pedestal.cap) / 2, 0.62 * sw, 0.95, 24);
    const a0 = xOf(R, pw + 1.6 / R / D2R);
    const a1 = xOf(R, pw - 1.6 / R / D2R);
    ink.rect('orn', a0, DRUM.attic.panel + 0.25, a1, DRUM.attic.panelTop - 0.25);
  }

  // ---- the dome inside: sixteen ribs over the pilasters, the mosaics' frames between them ----
  const yTop = DRUM.eye.y;
  const yAt = (t: number) => lerp(DRUM.attic.top, yTop, t);
  const ribHalf = (y: number) => lerp(DRUM.rib.foot, DRUM.rib.top, clamp((y - DRUM.attic.top) / (yTop - DRUM.attic.top), 0, 1));
  const meridian = (psi: (y: number, r: number) => number, ya = DRUM.attic.top, yb = yTop): Pt[] => {
    const ps: Pt[] = [];
    const n = 70;
    for (let i = 0; i <= n; i++) {
      const y = lerp(ya, yb, i / n);
      const r = intrados(y);
      ps.push([r * Math.cos(psi(y, r) * D2R), y]);
    }
    return ps;
  };
  const ribEdge = (pc: number, s: number) => (y: number, r: number) => pc + ((s * ribHalf(y)) / Math.max(r, 0.5)) / D2R;
  for (let j = 0; j < 8; j++) {
    const pc = 11.25 + 22.5 * j;
    ink.poly('fine', meridian(ribEdge(pc, -1)));
    ink.poly('fine', meridian(ribEdge(pc, 1)));
    ink.poly('orn', meridian((y, r) => pc - ((0.38 * ribHalf(y)) / Math.max(r, 0.5)) / D2R, DRUM.attic.top + 0.3, yTop - 0.4));
    ink.poly('orn', meridian((y, r) => pc + ((0.38 * ribHalf(y)) / Math.max(r, 0.5)) / D2R, DRUM.attic.top + 0.3, yTop - 0.4));
  }
  // the bays: bands, lunettes, panels, roundels
  const onSurface = (psi: number, y: number): Pt => {
    const r = intrados(y);
    return [r * Math.cos(psi * D2R), y];
  };
  for (let j = -1; j < 8; j++) {
    const pa = 11.25 + 22.5 * j;
    const pb = pa + 22.5;
    const lo = (y: number) => Math.max(0, pa + (ribHalf(y) / intrados(y)) / D2R);
    const hi = (y: number) => Math.min(180, pb - (ribHalf(y) / intrados(y)) / D2R);
    const across = (y: number, inset = 0) => {
      const a = lo(y) + (inset / intrados(y)) / D2R;
      const b = hi(y) - (inset / intrados(y)) / D2R;
      if (b <= a) return;
      const ps: Pt[] = [];
      for (let i = 0; i <= 10; i++) ps.push(onSurface(lerp(a, b, i / 10), y));
      ink.poly('orn', ps);
    };
    for (const y of DRUM.bands.slice(1)) across(y);
    // lunettes
    {
      const ps: Pt[] = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const y = DRUM.attic.top + (DRUM.lunetteTop - 0.15 - DRUM.attic.top) * Math.sin(Math.PI * t);
        const psi = lerp(lo(y), hi(y), t);
        ps.push(onSurface(clamp(psi, 0, 180), y));
      }
      if (pa >= -11.25) ink.poly('orn', ps);
    }
    // panels, inset from the ribs and bands
    for (const [y0, y1] of [
      [80.9, 88.6],
      [89.3, 93.4],
      [97.6, 99.8],
    ]) {
      const ins = 0.4;
      const ya = y0 + ins;
      const yb = y1 - ins;
      const ps: Pt[] = [];
      for (let i = 0; i <= 8; i++) {
        const y = lerp(ya, yb, i / 8);
        ps.push(onSurface(clamp(lo(y) + (ins / intrados(y)) / D2R, 0, 180), y));
      }
      for (let i = 0; i <= 8; i++) {
        const y = lerp(yb, ya, i / 8);
        ps.push(onSurface(clamp(hi(y) - (ins / intrados(y)) / D2R, 0, 180), y));
      }
      ps.push(ps[0]);
      if (hi(ya) - lo(ya) > 2) ink.poly('orn', ps);
    }
    // the roundel in each bay
    {
      const mid = (pa + pb) / 2;
      if (mid > 2 && mid < 178) {
        for (const rr of [1.75, 1.45]) {
          const ps: Pt[] = [];
          for (let i = 0; i <= 28; i++) {
            const a = (i / 28) * 2 * Math.PI;
            const y = DRUM.roundel.y + rr * Math.sin(a);
            ps.push(onSurface(mid + ((rr * Math.cos(a)) / intrados(y)) / D2R, y));
          }
          ink.poly('orn', ps);
        }
      }
    }
  }
  // the eye's rim
  ink.hline('fine', DRUM.eye.y - 0.3, -intrados(DRUM.eye.y - 0.3), intrados(DRUM.eye.y - 0.3));

  // ---- the lantern seen through the eye (Pl. 24) ----
  {
    const Lr = LANTERN.r;
    for (const y of [LANTERN.panel, LANTERN.window[0], LANTERN.entablature[0], LANTERN.entablature[1], 103.1, 104.4]) {
      const r = y < LANTERN.panel ? DRUM.eye.r : Lr;
      ink.hline('fine', y, -r, r);
    }
    for (let j = 1; j < 8; j++) {
      const pw = 22.5 * j;
      const half = 0.55 / Lr / D2R;
      const xa = xOf(Lr, pw - half);
      const xb = xOf(Lr, pw + half);
      const top = LANTERN.window[1] - 0.6;
      ink.poly('fine', [
        [xa, LANTERN.window[0] + 0.2],
        [xa, top],
      ]);
      ink.poly('fine', [
        [xb, LANTERN.window[0] + 0.2],
        [xb, top],
      ]);
      const ps: Pt[] = [];
      for (let i = 0; i <= 10; i++) ps.push([lerp(xa, xb, i / 10), top + 0.5 * Math.sin((Math.PI * i) / 10)]);
      ink.poly('fine', ps);
    }
  }

  // ---- the drum outside, beyond the cut: a buttress with its columns, the attic, both sides ----
  {
    const O = DRUM.outside;
    const colEdge = (x: number, ya: number, yb: number, s: Style) => ink.both(s, [
      [x, ya],
      [x, yb],
    ]);
    for (const x of O.column) colEdge(x, O.shaft, O.capital, 'elev');
    colEdge(O.columnBehind[0], O.shaft, O.capital, 'fine');
    ink.both('elev', [
      [O.column[0] - 0.25, O.base],
      [O.column[1] + 0.25, O.base],
      [O.column[1] + 0.25, O.shaft],
      [O.column[0] - 0.25, O.shaft],
      [O.column[0] - 0.25, O.base],
    ]);
    ink.both('elev', [
      [O.column[0] - 0.3, O.capital],
      [O.column[1] + 0.35, O.capital],
      [O.column[1] + 0.35, O.entablature],
      [O.column[0] - 0.3, O.entablature],
    ]);
    ink.both('orn', [
      [O.column[0] - 0.2, (O.capital + O.entablature) / 2],
      [O.column[1] + 0.25, (O.capital + O.entablature) / 2],
    ]);
    for (const [y, x1] of [
      [O.entablature, O.projection - 0.4],
      [O.frieze, O.projection - 0.4],
      [O.cornice, O.projection],
      [O.top, O.projection],
    ] as Pt[]) {
      ink.both('elev', [
        [O.face, y],
        [x1, y],
      ]);
    }
    ink.both('elev', [
      [O.projection - 0.4, O.entablature],
      [O.projection - 0.4, O.cornice],
      [O.projection, O.cornice],
      [O.projection, O.top],
    ]);
    ink.both('elev', [
      [O.attic, O.top],
      [O.attic, O.atticCornice],
      [O.atticProjection, O.atticCornice],
      [O.atticProjection, O.atticTop],
      [O.attic - 0.1, O.atticTop],
    ]);
  }

  // ---- the lantern outside, beyond its cut ----
  {
    const Lt = LANTERN;
    for (const x of Lt.columns) ink.both('elev', [
      [x, Lt.order.base],
      [x, Lt.order.capital],
    ]);
    ink.both('elev', [
      [Lt.columns[0] - 0.1, Lt.order.capital],
      [Lt.columns[1] + 0.2, Lt.order.capital],
      [Lt.columns[1] + 0.2, Lt.order.top],
      [Lt.order.projection, Lt.order.top],
      [Lt.order.projection, Lt.order.cornice],
      [Lt.columns[0], Lt.order.cornice],
    ]);
    // the volute buttress at its foot, and the walkway's balustrade
    {
      const ps: Pt[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        ps.push([lerp(5.0, 6.15, t) + 0.25 * Math.sin(Math.PI * t), lerp(109.2, 107.25, t)]);
      }
      ink.both('elev', ps);
      ink.both('orn', ellipsePts(6.15, 107.12, 0.17, 0.17));
    }
    const B = Lt.balustrade;
    ink.both('elev', [
      [B.x[0], Lt.walk],
      [B.x[0], B.top],
      [B.x[1], B.top],
      [B.x[1], Lt.walk],
    ]);
    for (let x = B.x[0] + 0.15; x < B.x[1] - 0.05; x += 0.15) ink.both('orn', [
      [x, Lt.walk + 0.08],
      [x, B.top - 0.12],
    ]);
    // candelabra on the attic
    {
      const [x0, x1] = Lt.candelabra.x;
      const [y0, y1] = Lt.candelabra.y;
      const xm = (x0 + x1) / 2;
      const ps: Pt[] = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        ps.push([xm + (x1 - x0) * 0.5 * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 1.25))), lerp(y0, y1, t)]);
      }
      ink.both('elev', ps);
      ink.both('elev', ps.map(([x, y]) => [2 * xm - x, y] as Pt));
    }
    // the neck of the spire, the ball, the cross edge on
    ink.both('elev', pairs(Lt.neck));
    ink.ellipse('elev', 0, Lt.ball.y, Lt.ball.r, Lt.ball.r, 48);
    ink.hline('orn', Lt.ball.y, -Lt.ball.r, Lt.ball.r);
    ink.ellipse('orn', 0, Lt.ball.y, Lt.ball.r * 0.42, Lt.ball.r, 32);
    ink.rect('elev', -Lt.cross.half, Lt.cross.foot, Lt.cross.half, Lt.cross.top);
    ink.rect('elev', -0.14, Lt.cross.arm[0], 0.14, Lt.cross.arm[1]);
  }

  // ---- the crossing, looking north (Pl. 7) ----
  {
    const C = CROSSING;
    const ent = C.entablature;
    const X = 44; // the drawing runs off both sides; its lines fade there
    // giant pilasters on the piers
    for (const [a, b] of C.pilasters) {
      ink.both('elev', [
        [a, C.base],
        [a, C.capital[0]],
      ]);
      ink.both('elev', [
        [b, C.base],
        [b, C.capital[0]],
      ]);
      for (let i = 1; i < 6; i++) {
        const x = lerp(a, b, i / 6);
        ink.both('fine', [
          [x, C.base + 0.5],
          [x, C.capital[0] - 0.4],
        ]);
      }
      ink.both('elev', [
        [a - 0.3, 0],
        [a - 0.3, 0.6],
        [a - 0.15, 0.6],
        [a - 0.15, C.base],
        [b + 0.15, C.base],
        [b + 0.15, 0.6],
        [b + 0.3, 0.6],
        [b + 0.3, 0],
      ]);
      ink.both('elev', [
        [a, C.capital[0]],
        [a - 0.35, C.capital[1] - 0.4],
        [a - 0.45, C.capital[1] - 0.4],
        [a - 0.45, C.capital[1]],
        [b + 0.45, C.capital[1]],
        [b + 0.45, C.capital[1] - 0.4],
        [b + 0.35, C.capital[1] - 0.4],
        [b, C.capital[0]],
      ]);
      ink.both('orn', [
        [a + 0.1, 23.2],
        [b - 0.1, 23.2],
      ]);
      ink.both('orn', [
        [a - 0.15, 24.3],
        [b + 0.15, 24.3],
      ]);
      ink.both('orn', ellipsePts(a - 0.05, 24.75, 0.32, 0.32));
      ink.both('orn', ellipsePts(b + 0.05, 24.75, 0.32, 0.32));
    }
    // the main entablature, the frieze's lettering as a line, the dentils
    for (const y of ent) ink.hline(y === ent[0] || y === ent[5] ? 'elev' : 'fine', y, -X, X);
    ink.hline('orn', (ent[1] + ent[2]) / 2, -X, X);
    for (let x = 0.2; x < X; x += 0.45) ink.both('orn', [
      [x, ent[3]],
      [x, ent[4]],
    ]);
    // the north arch: imposts, intrados, fascias, keystone
    const A = C.arch;
    ink.both('elev', [
      [A.r, ent[5]],
      [A.r, A.cy],
      [A.fascias[2] + 0.3, A.cy],
      [A.fascias[2] + 0.3, ent[5]],
    ]);
    ink.arc('elev', 0, A.cy, A.r, 0, 180, 90);
    for (const r of A.fascias) ink.arc(r === A.fascias[2] ? 'elev' : 'fine', 0, A.cy, r, 0, 180, 90);
    ink.poly('fine', [
      [-0.6, A.cy + A.r],
      [-0.8, A.cy + A.fascias[2]],
      [0.8, A.cy + A.fascias[2]],
      [0.6, A.cy + A.r],
    ]);
    // the soffit's coffers, seen beyond the arch's face
    for (let a = 12; a < 180; a += 12) {
      const c = Math.cos(a * D2R);
      const s = Math.sin(a * D2R);
      ink.line('orn', A.r * c, A.cy + A.r * s, (A.r - 0.7) * c, A.cy + (A.r - 0.7) * s);
    }
    // beyond the arch, the north transept: its pilasters, its window, the altar at its end
    for (const [a, b] of [[4.2, 7.0]] as Pt[]) {
      for (const x of [a, b]) ink.both('fine', [
        [x, C.base],
        [x, C.capital[0]],
      ]);
      ink.both('fine', [
        [a - 0.3, C.capital[0]],
        [a - 0.3, C.capital[1]],
        [b + 0.3, C.capital[1]],
        [b + 0.3, C.capital[0]],
      ]);
    }
    ink.rect('fine', -2.6, 19.0, 2.6, 24.0);
    ink.arc('fine', 0, 24.0, 2.6, 0, 180, 30);
    ink.rect('fine', -3.4, 0.4, 3.4, 11.4);
    ink.poly('fine', [
      [-3.8, 11.4],
      [0, 13.4],
      [3.8, 11.4],
      [-3.8, 11.4],
    ]);
    ink.rect('orn', -1.9, 2.0, 1.9, 9.6);
    // the pendentives: their outer edge, and the roundels (the plate draws them as upright ovals)
    ink.both('fine', [
      [C.roundel.x + 4.4, ent[5]],
      [C.roundel.x + 4.4, DRUM.ring.foot],
    ]);
    ink.both('elev', ellipsePts(C.roundel.x, C.roundel.y, C.roundel.rx + 0.45, C.roundel.ry + 0.45, 56));
    ink.both('orn', ellipsePts(C.roundel.x, C.roundel.y, C.roundel.rx, C.roundel.ry, 56));
    ink.both('orn', ellipsePts(C.roundel.x, C.roundel.y, C.roundel.rx - 0.3, C.roundel.ry - 0.3, 56));
    // the ring entablature over the pendentives, TV ES PETRVS ... in its frieze as a line
    const rr = DRUM.ring.r;
    for (const y of [DRUM.ring.foot, DRUM.ring.architrave, DRUM.ring.frieze]) ink.hline(y === DRUM.ring.foot ? 'elev' : 'fine', y, -rr, rr);
    ink.hline('fine', 52.2, -rr, rr);
    ink.hline('orn', (DRUM.ring.architrave + DRUM.ring.frieze) / 2, -rr, rr);
    // the niche and the relic balcony on each pier, the openings toward the arms
    const N = C.niche;
    archOpening(ink, N.x[0], N.x[1], N.foot, N.spring, 'fine');
    archOpening(ink, N.x[0] + 0.35, N.x[1] - 0.35, N.foot + 0.2, N.spring, 'orn');
    ink.both('fine', [
      [C.balcony.x[0], C.balcony.y[0]],
      [C.balcony.x[1], C.balcony.y[0]],
      [C.balcony.x[1], C.balcony.y[1]],
      [C.balcony.x[0], C.balcony.y[1]],
      [C.balcony.x[0], C.balcony.y[0]],
    ]);
    for (let x = C.balcony.x[0] + 0.25; x < C.balcony.x[1]; x += 0.25) ink.both('orn', [
      [x, C.balcony.y[0] + 0.1],
      [x, C.balcony.y[1] - 0.15],
    ]);
    archOpening(ink, C.loggia.x[0], C.loggia.x[1], C.loggia.foot, C.loggia.spring, 'fine');
    archOpening(ink, C.door.x[0], C.door.x[1], C.door.foot, C.door.spring, 'fine');
    archOpening(ink, C.upper.x[0], C.upper.x[1], C.upper.foot, C.upper.spring, 'fine');
    // the arm's first arch beyond the third pilaster
    {
      const Ar = C.arcade;
      const cx = (Ar.x[0] + Ar.x[1]) / 2;
      const r = (Ar.x[1] - Ar.x[0]) / 2;
      for (const s of [1, -1]) {
        ink.arc('fine', s * cx, Ar.spring, r, 0, 180, 40);
        ink.arc('fine', s * cx, Ar.spring, r + 0.6, 0, 180, 40);
        ink.line('fine', s * Ar.x[0], C.base, s * Ar.x[0], Ar.spring);
      }
    }
    // the arms' vaults beyond their cut crowns: the carved band at the foot, the coffers
    ink.both('fine', [
      [rr, C.vaultBand[0]],
      [X, C.vaultBand[0]],
    ]);
    ink.both('fine', [
      [rr, C.vaultBand[1]],
      [X, C.vaultBand[1]],
    ]);
    {
      const ps: Pt[] = [];
      for (let x = rr; x <= X; x += 0.25) ps.push([x, (C.vaultBand[0] + C.vaultBand[1]) / 2 + 0.55 * Math.sin(x * 2.1)]);
      ink.both('orn', ps);
    }
    for (const [y0, y1] of C.cofferRows) {
      for (const [x0, x1] of C.cofferCols) {
        ink.both('fine', [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
          [x0, y0],
        ]);
        if (y1 - y0 > 1.2) ink.both('orn', [
          [x0 + 0.3, y0 + 0.3],
          [x1 - 0.3, y0 + 0.3],
          [x1 - 0.3, y1 - 0.3],
          [x0 + 0.3, y1 - 0.3],
          [x0 + 0.3, y0 + 0.3],
        ]);
        if (x1 - x0 > 3 && y1 - y0 > 3) ink.both('orn', ellipsePts((x0 + x1) / 2, (y0 + y1) / 2, 0.75, 0.75, 20));
      }
    }
    // the roof's balustrade over the arms, beyond the drum's foot
    const Rf = C.roof;
    for (const y of [Rf.foot, Rf.foot + 0.4, Rf.top - 0.6, Rf.top]) ink.both('fine', [
      [31.2, y],
      [X, y],
    ]);
    for (let x = 31.5; x < X; x += 0.5) ink.both('orn', [
      [x, Rf.foot + 0.5],
      [x, Rf.top - 0.7],
    ]);
  }

  // ---- the grottoes under the floor east of the confessio (Pl. 7): their arcade beyond, between the cut slab and the
  // cut foundations ----
  {
    const G = GROTTOES;
    const X = 46;
    for (const [a0, a1] of G.arches) {
      if (a0 >= X) continue;
      const c = (a0 + a1) / 2;
      const h = (a1 - a0) / 2;
      for (const [inset, st] of [
        [0, 'elev'],
        [0.35, 'fine'],
      ] as [number, Style][]) {
        const ps: Pt[] = [[a0 + inset, G.floor]];
        for (let i = 0; i <= 32; i++) {
          const t = -1 + (2 * i) / 32;
          ps.push([c + t * (h - inset), G.spring + (G.crown - inset * 0.6 - G.spring) * Math.sqrt(Math.max(0, 1 - t * t))]);
        }
        ps.push([a1 - inset, G.floor]);
        ink.poly(st, ps.filter(([x]) => x <= X + 0.01));
      }
    }
  }

  // ---- figures ----
  if (opts.figures) {
    figure(ink, FIG.floor.x, FIG.floor.y, 'up', 1);
    figure(ink, FIG.gallery.x, FIG.gallery.y, 'down', -1);
    figure(ink, FIG.top.x, FIG.top.y, 'out', 1);
  }
  return ink;
}

const ellipsePts = (cx: number, cy: number, rx: number, ry: number, n = 18): Pt[] => {
  const ps: Pt[] = [];
  for (let i = 0; i <= n; i++) ps.push([cx + rx * Math.cos((i / n) * 2 * Math.PI), cy + ry * Math.sin((i / n) * 2 * Math.PI)]);
  return ps;
};
function archOpening(ink: Ink, x0: number, x1: number, foot: number, spring: number, s: Style) {
  const cx = (x0 + x1) / 2;
  const r = (x1 - x0) / 2;
  const ps: Pt[] = [[x0, foot]];
  for (let i = 0; i <= 24; i++) {
    const a = Math.PI - (i / 24) * Math.PI;
    ps.push([cx + r * Math.cos(a), spring + r * Math.sin(a)]);
  }
  ps.push([x1, foot]);
  ink.both(s, ps);
}

/** Where the three figures stand (metres): on the floor east of the confessio; on the inside gallery, on the cornice
 *  over the pendentives against the drum (the drawn cornice's top, 53.36 m on Pl. 22; the gallery's level from the
 *  written entablature is 53.23 m, both 175 ft); on the walkway round the lantern's foot, facing east, to the square.
 *  Which way round the ring each stood is not recorded: the section shows the height, not the bearing. */
const FIG = {
  floor: { x: 8.6, y: 0, label: 'LOOKING UP · 10:38', shelf: 3.0 },
  gallery: { x: 20.35, y: 53.36, label: 'LOOKING DOWN · 11:47 · 175 FT', shelf: (DRUM.window.sill + DRUM.window.head) / 2 },
  top: { x: 5.75, y: 106.58, label: 'THE SQUARE · 12:08 · 350 FT', shelf: 111.6 },
};
const LABEL_X = 37; // metres: the labels' column, beyond the drawing on the right
/** the ring round each figure: its centre above the feet and its radius, metres */
const RING = { up: 0.98, r: 1.15 };

// ---- the light ---------------------------------------------------------------------------------------------------
// Worked in floating point at the screen's device resolution, then written out once, dithered, so nothing bands.
//  - The shafts: each lit ray of each window laid along its path on the section, from the window's opening to where it
//    lands, all adding up. Where more rays overlap the shaft is brighter, so it has a slightly brighter core and thins
//    to nothing at its edges. The sun's disc is half a degree across, so its edges soften with distance from the
//    window, about half a metre by the time it lands: a blur that grows along the shaft.
//  - The lit patches: where the rays land, the same rays counted again, much brighter, softened by the same half metre.
//  - The windows: the part of each opening the sun comes through, bright, where each shaft begins.
//  - Dust: a few motes per shaft, fixed (seeded), a little brighter than the shaft round them.
// The canvas is screen-blended over the drawing, so its black adds nothing and the light lifts ground and ink alike.
const LIGHT_RGB = [255, 233, 196];
const BEAM_PEAK = 0.15; // the shafts' middle, as a fraction of full light
const PATCH_PEAK = 0.5; // the brightest of the lit patches
const OPEN_PEAK = 0.42; // the sunlit part of each window's opening
function blurF(src: Float32Array<ArrayBuffer>, w: number, h: number, r: number): Float32Array<ArrayBuffer> {
  // three box passes each way: close to a gaussian of sigma about r
  if (r < 0.5) return src;
  const b = Math.max(1, Math.round(r * 0.9));
  let a = src;
  let o = new Float32Array(a.length);
  const k = 2 * b + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      let s = 0;
      const row = y * w;
      for (let x = -b; x <= b; x++) s += a[row + clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) {
        o[row + x] = s / k;
        s += a[row + Math.min(w - 1, x + b + 1)] - a[row + Math.max(0, x - b)];
      }
    }
    [a, o] = [o, a];
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -b; y <= b; y++) s += a[clamp(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        o[y * w + x] = s / k;
        s += a[Math.min(h - 1, y + b + 1) * w + x] - a[Math.max(0, y - b) * w + x];
      }
    }
    [a, o] = [o, a];
  }
  return a;
}
function drawLight(cv: HTMLCanvasElement, L: Layout, wins: SunWindow[], show: boolean) {
  if (!show || !wins.length) {
    cv.width = 1;
    cv.height = 1;
    return;
  }
  const sx = (x: number) => L.ox + x * L.k;
  const sy = (y: number) => L.oy - y * L.k;
  let xmin = Infinity;
  let xmax = -Infinity;
  let ymin = Infinity;
  let ymax = -Infinity;
  for (const w of wins)
    for (const r of w.rays) {
      xmin = Math.min(xmin, r.x0, r.x1);
      xmax = Math.max(xmax, r.x0, r.x1);
      ymin = Math.min(ymin, r.y0, r.y1);
      ymax = Math.max(ymax, r.y0, r.y1);
    }
  const pad = 2.6;
  const x0 = Math.floor(sx(xmin - pad));
  const x1 = Math.ceil(sx(xmax + pad));
  const y0 = Math.floor(sy(ymax + pad));
  const y1 = Math.ceil(sy(ymin - pad));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round((x1 - x0) * dpr);
  const h = Math.round((y1 - y0) * dpr);
  cv.width = w;
  cv.height = h;
  Object.assign(cv.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
  const DX = (x: number) => (sx(x) - x0) * dpr;
  const DY = (y: number) => (sy(y) - y0) * dpr;
  const splat = (buf: Float32Array, X: number, Y: number, v: number) => {
    const ix = Math.floor(X - 0.5);
    const iy = Math.floor(Y - 0.5);
    const fx = X - 0.5 - ix;
    const fy = Y - 0.5 - iy;
    if (ix < 0 || iy < 0 || ix + 1 >= w || iy + 1 >= h) return;
    const i = iy * w + ix;
    buf[i] += v * (1 - fx) * (1 - fy);
    buf[i + 1] += v * fx * (1 - fy);
    buf[i + w] += v * (1 - fx) * fy;
    buf[i + w + 1] += v * fx * fy;
  };
  const m = L.k * dpr; // device px per metre
  // the shafts, near and far halves apart so the far half can be softened more (the penumbra grows)
  const near = new Float32Array(w * h);
  const far = new Float32Array(w * h);
  const patch = new Float32Array(w * h);
  const open = new Float32Array(w * h); // the part of each window's opening the sun comes through
  for (const win of wins) {
    for (const r of win.rays) {
      const X0 = DX(r.x0);
      const Y0 = DY(r.y0);
      const X1 = DX(r.x1);
      const Y1 = DY(r.y1);
      const len = Math.hypot(X1 - X0, Y1 - Y0);
      const n = Math.ceil(len / 0.5);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        // the shaft starts at the window's opening; its last half metre is left to the patch
        const fade = clamp((len * (1 - t)) / (0.5 * m), 0, 1);
        splat(t < 0.5 ? near : far, lerp(X0, X1, t), lerp(Y0, Y1, t), 0.5 * fade);
      }
      splat(patch, X1, Y1, 1);
      splat(open, X0, Y0, 1);
    }
  }
  const nb = blurF(near, w, h, 0.12 * m);
  const fb = blurF(far, w, h, 0.32 * m);
  const pb = blurF(patch, w, h, 0.26 * m);
  const ob = blurF(open, w, h, 0.1 * m);
  // normalise: the shafts' middle (their 97th percentile) to BEAM_PEAK, the patches' top to PATCH_PEAK
  const pct = (a: Float32Array, q: number) => {
    const v: number[] = [];
    for (let i = 0; i < a.length; i += 7) if (a[i] > 1e-6) v.push(a[i]);
    v.sort((p, q2) => p - q2);
    return v.length ? v[Math.floor(q * (v.length - 1))] : 1;
  };
  const beam = new Float32Array(w * h);
  for (let i = 0; i < beam.length; i++) beam[i] = nb[i] + fb[i];
  // the air round the shafts glows a little: the same shafts, much wider and weaker
  const glow = blurF(beam, w, h, 1.2 * m);
  const bn = BEAM_PEAK / pct(beam, 0.97);
  const gn = (0.4 * BEAM_PEAK) / pct(glow, 0.97);
  const pn = PATCH_PEAK / pct(pb, 0.995);
  const on = OPEN_PEAK / pct(ob, 0.9);
  // dust: motes in the shafts
  const dust = new Float32Array(w * h);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (const win of wins) {
    for (let i = 0; i < 70; i++) {
      const r = win.rays[Math.floor(rnd() * win.rays.length)];
      const t = 0.06 + rnd() * 0.86;
      const X = lerp(DX(r.x0), DX(r.x1), t);
      const Y = lerp(DY(r.y0), DY(r.y1), t);
      const v = (rnd() < 0.15 ? 0.34 : 0.14 + rnd() * 0.1) * (0.6 + 0.4 * dpr / 2);
      splat(dust, X, Y, v);
      splat(dust, X + 0.5, Y, v * 0.35);
      splat(dust, X, Y + 0.5, v * 0.35);
    }
  }
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let i = 0; i < w * h; i++) {
    const v = Math.min(1, beam[i] * bn + glow[i] * gn + pb[i] * pn + ob[i] * on + dust[i]);
    // dithered where there is light; where there is next to none, nothing (a dither clipped at black would leave the
    // canvas's rectangle a fraction of a level light)
    const dither = v * 255 < 1.5 ? 0 : rnd() + rnd() - 1;
    for (let c = 0; c < 3; c++) d[i * 4 + c] = clamp(Math.round(LIGHT_RGB[c] * v + dither), 0, 255);
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

// ---- the ground --------------------------------------------------------------------------------------------------
// Near black at the screen's edges, lifting softly and warmly round the lit part of the drawing (the shafts' middle),
// mixed in linear light and dithered (a triangular dither of one level) so the long gradient has no bands. Drawn at
// half the page's CSS resolution and scaled up: it holds no edge to lose.
function drawGround(cv: HTMLCanvasElement, L: Layout, centre: Pt) {
  const s = 0.5;
  const w = Math.ceil(L.W * s);
  const h = Math.ceil(L.H * s);
  cv.width = w;
  cv.height = h;
  Object.assign(cv.style, { left: '0px', top: '0px', width: `${L.W}px`, height: `${L.H}px` });
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const enc = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255;
  const g0 = GROUND_RGB.map(lin);
  const g1 = LIFT_RGB.map(lin);
  const cx = (L.ox + centre[0] * L.k) * s;
  const cy = (L.oy - centre[1] * L.k) * s;
  const rx = 0.5 * L.H * s;
  const ry = 0.56 * L.H * s;
  let seed = 3;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5 - cx) / rx;
      const v = (y + 0.5 - cy) / ry;
      const f = Math.exp(-(u * u + v * v) * 1.15);
      const i = (y * w + x) * 4;
      const dither = rnd() + rnd() - 1;
      for (let c = 0; c < 3; c++) d[i + c] = clamp(Math.round(enc(g0[c] + (g1[c] - g0[c]) * f) + dither), 0, 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

// ---- Poleni's chain, the diagram ---------------------------------------------------------------------------------
// Under the title, on its own: a level line (the dome's springing); above it the two shells in outline, from the
// springing to the lantern's foot (the ruled cut, clipped); below it, mirrored about the line, the hanging chain with
// its beads sized by their loads, and the same curve turned over, dotted, inside the shells. On a small canvas (an
// inline SVG of it stalled Chrome's GPU raster in headless runs; the canvas draws the same paths).
function chainDiagram(cv: HTMLCanvasElement, ch: Chain, width: number): number {
  const half = 25.6;
  const s = (0.74 * width) / (2 * half);
  const depth = ch.springY - Math.min(...ch.line.map((p) => p[1]));
  const topY = LANTERN.walk + 0.3; // up to the lantern's foot: the walkway round it
  const pad = 6;
  const yLine = pad + (topY - ch.springY) * s;
  const height = Math.ceil(yLine + depth * s + 0.9 * s + pad);
  const X = (x: number) => width / 2 + x * s;
  const Y = (y: number) => yLine - (y - ch.springY) * s;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(width * dpr);
  cv.height = Math.round(height * dpr);
  cv.style.width = `${width}px`;
  cv.style.height = `${height}px`;
  const g = cv.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, width, height);
  // the shells, and the lantern's foot they carry, cut off at the walkway
  g.save();
  g.beginPath();
  g.rect(0, Y(LANTERN.walk + 0.12), width, yLine - Y(LANTERN.walk + 0.12));
  g.clip();
  g.strokeStyle = `rgba(${IVORY.split(' ').join(', ')}, 0.92)`;
  g.lineWidth = 0.9;
  g.lineJoin = 'miter';
  g.miterLimit = 3;
  for (const r of RULED_OPS.filter((q) => q.name === 'drum' || q.name === 'lfoot'))
    for (const side of [1, -1] as const) g.stroke(new Path2D(rulePath(r.ops, side, X, Y, s)));
  g.restore();
  // the springing line
  g.strokeStyle = `rgba(${IVORY.split(' ').join(', ')}, 0.85)`;
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(0, yLine);
  g.lineTo(width, yLine);
  g.stroke();
  // the chain hanging, its beads and its two pins
  const gold = `rgb(${GOLD.split(' ').join(', ')})`;
  g.strokeStyle = gold;
  g.lineWidth = 0.9;
  g.beginPath();
  ch.line.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
  g.stroke();
  for (const b of ch.beads) {
    const r = Math.max(1.2, (0.1 + 0.24 * Math.cbrt(b.w)) * s);
    g.beginPath();
    g.arc(X(b.x), Y(b.y), r, 0, 2 * Math.PI);
    g.fillStyle = GROUND;
    g.fill();
    g.stroke();
  }
  // the two points it hangs from, on the line
  g.strokeStyle = `rgb(${IVORY.split(' ').join(', ')})`;
  g.lineWidth = 1.2;
  for (const p of [ch.line[0], ch.line[ch.line.length - 1]]) {
    g.beginPath();
    g.moveTo(X(p[0]), Y(p[1]) - 4);
    g.lineTo(X(p[0]), Y(p[1]) + 4);
    g.stroke();
  }
  // the same curve turned over, dotted, inside the shells: each half from the springing up to the lantern's load,
  // where it meets the lantern's foot (the chain's level link between the lantern's two weights, turned over, would
  // cross the open eye: left out)
  g.fillStyle = gold;
  const xl = Math.max(...ch.beads.map((b) => Math.abs(b.x)).filter((x) => x < 8)); // the lantern's bead
  for (const side of [-1, 1]) {
    const half = ch.line.filter(([x]) => side * x >= xl - 1e-6).map(([x, y]) => [X(x), Y(2 * ch.springY - y)] as Pt);
    if (side > 0) half.reverse();
    let carry = 0;
    for (let i = 0; i + 1 < half.length; i++) {
      const [ax, ay] = half[i];
      const [bx, by] = half[i + 1];
      const len = Math.hypot(bx - ax, by - ay);
      let t = carry;
      while (t <= len) {
        g.beginPath();
        g.arc(lerp(ax, bx, t / len), lerp(ay, by, t / len), 0.62, 0, 2 * Math.PI);
        g.fill();
        t += 3.4;
      }
      carry = t - len;
    }
  }
  return height;
}

// ---- mounting ------------------------------------------------------------------------------------------------------
// Three weights: the cut, heaviest; the elevation beyond about half of it; ornament and hatching finest and a little
// lower in contrast. The elevation's fine lines take its weight at less strength.
const STYLE: Record<Style | 'cut' | 'hatch' | 'leader', { ink: 'ivory' | 'gold'; w: number; a: number }> = {
  cut: { ink: 'ivory', w: 1.6, a: 1 },
  elev: { ink: 'ivory', w: 0.8, a: 0.86 },
  fine: { ink: 'ivory', w: 0.8, a: 0.58 },
  orn: { ink: 'gold', w: 0.5, a: 0.78 },
  hatch: { ink: 'ivory', w: 0.5, a: 0.4 },
  figure: { ink: 'gold', w: 1, a: 1 },
  leader: { ink: 'gold', w: 0.6, a: 0.9 },
};
/** the hatch: 45° lines, rising to the right as on the plates, every 4 CSS px along x + y (2.8 px apart), on whole
 *  device pixels so every line falls on the pixel grid the same way */
const HATCH_STEP = 4;

export function mountDome(host: HTMLElement) {
  const params = new URLSearchParams(location.search);
  const state = params.get('state') === 'chain' ? 'chain' : 'section';
  const inkOnly = params.get('ink') === '1';
  host.dataset.state = inkOnly ? 'ink' : state;
  host.dataset.sun = `azimuth ${RECORD.azimuth}°, altitude ${RECORD.altitude}°, on the section ${SHAFT_DEG.toFixed(1)}° below the horizontal`;

  const ground = document.createElement('canvas');
  ground.className = 'dome-ground';
  ground.setAttribute('aria-hidden', 'true');
  const light = document.createElement('canvas');
  light.className = 'dome-light';
  light.setAttribute('aria-hidden', 'true');
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'dome-ink');
  svg.setAttribute('aria-hidden', 'true');
  const labels = document.createElement('div');
  labels.className = 'dome-labels';
  labels.setAttribute('aria-hidden', 'true');
  host.append(ground, svg, light, labels);

  // the sunlit windows (traced once; ?ink=1 draws no light but keeps the same ground, lifted round where it falls)
  const lit = sunWindows();
  const wins = inkOnly ? [] : lit;
  host.dataset.windows = wins.map((w) => `${w.faces}°: ${w.rays.length} rays, landing x ${Math.min(...w.rays.map((r) => r.x1)).toFixed(1)}..${Math.max(...w.rays.map((r) => r.x1)).toFixed(1)} y ${Math.min(...w.rays.map((r) => r.y1)).toFixed(1)}..${Math.max(...w.rays.map((r) => r.y1)).toFixed(1)} z ${Math.min(...w.rays.map((r) => r.z1)).toFixed(1)}..${Math.max(...w.rays.map((r) => r.z1)).toFixed(1)} m`).join('; ');
  // the lift's centre: the middle of the shafts
  let cx = 0;
  let cy = 0;
  let n = 0;
  for (const w of lit)
    for (const r of w.rays) {
      cx += (r.x0 + r.x1) / 2;
      cy += (r.y0 + r.y1) / 2;
      n++;
    }
  const centre: Pt = n ? [cx / n, cy / n] : [0, 45];

  const ch = state === 'chain' && !inkOnly ? chain() : null;
  if (ch) host.dataset.chainOutside = ch.outside.toFixed(2);
  const chainFig = document.querySelector<HTMLElement>('.dome-chain');
  const title = document.querySelector<HTMLElement>('.dome-title');

  const draw = () => {
    const W = host.clientWidth;
    const H = host.clientHeight;
    // the title's right edge and a label's width, as set
    const probe = document.createElement('p');
    probe.className = 'dome-label';
    probe.textContent = FIG.gallery.label;
    labels.append(probe);
    const labelW = probe.getBoundingClientRect().width;
    probe.remove();
    const titleRight = title && !inkOnly ? title.getBoundingClientRect().right : 340;
    const L = layout(W, H, titleRight, labelW);
    const ink = buildInk(L, { figures: !inkOnly });
    const P = ink.paths();
    const fx = (x: number) => (L.ox + x * L.k).toFixed(1);
    const fy = (y: number) => (L.oy - y * L.k).toFixed(1);
    const X = (x: number) => L.ox + x * L.k;
    const Y = (y: number) => L.oy - y * L.k;
    // strokes fade where the drawing runs off its sides (the floor, the arms' vaults)
    const grad = (id: string, rgb: string) =>
      `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${fx(-46)}" y1="0" x2="${fx(46)}" y2="0">` +
      `<stop offset="0" stop-color="rgb(${rgb})" stop-opacity="0"/>` +
      `<stop offset="${((46 - 38) / 92).toFixed(3)}" stop-color="rgb(${rgb})" stop-opacity="1"/>` +
      `<stop offset="${((46 + 33) / 92).toFixed(3)}" stop-color="rgb(${rgb})" stop-opacity="1"/>` +
      `<stop offset="1" stop-color="rgb(${rgb})" stop-opacity="0"/></linearGradient>`;
    const wk = clamp(L.k / 8, 0.85, 1.2);
    // the cut, one path for all its pieces (holes by the even-odd rule)
    let cut = '';
    for (const [o, side] of CUT_COPIES) cut += rulePath(o, side, X, Y, L.k);
    // the hatch: each 45° line cut against the cut's outlines (arcs taken every 2 cm; the ends fall under the cut's
    // stroke), so it stops exactly at the outline and never crosses it
    // (one plain-coloured path per step of the side fade: a gradient stroke on the hatch stalled Chrome's GPU raster
    // in headless runs once the chain diagram was up)
    const hatch: string[] = [];
    {
      const polys = CUT_COPIES.flatMap(([o, side]) => ruleFlat(o, side, 0.02)).map((ps) => ps.map(([x, y]) => [X(x), Y(y)] as Pt));
      let cmin = Infinity;
      let cmax = -Infinity;
      for (const ps of polys)
        for (const [x, y] of ps) {
          cmin = Math.min(cmin, x + y);
          cmax = Math.max(cmax, x + y);
        }
      for (let c = Math.ceil(cmin / HATCH_STEP) * HATCH_STEP; c <= cmax; c += HATCH_STEP) {
        const xs: number[] = [];
        for (const ps of polys)
          for (let i = 0; i + 1 < ps.length; i++) {
            const s0 = ps[i][0] + ps[i][1] - c;
            const s1 = ps[i + 1][0] + ps[i + 1][1] - c;
            if (s0 < 0 !== s1 < 0) xs.push(ps[i][0] + ((ps[i + 1][0] - ps[i][0]) * s0) / (s0 - s1));
          }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          if (xs[i + 1] - xs[i] < 0.3) continue;
          // the fade where the drawing runs off its sides, by the segment's middle, in steps of 1/16
          const xm = ((xs[i] + xs[i + 1]) / 2 - L.ox) / L.k;
          const fade = xm < 0 ? clamp((xm + 46) / 8, 0, 1) : clamp((46 - xm) / 13, 0, 1);
          const b = Math.round(fade * 16);
          if (!b) continue;
          hatch[b] = (hatch[b] ?? '') + `M${xs[i].toFixed(2)} ${(c - xs[i]).toFixed(2)}L${xs[i + 1].toFixed(2)} ${(c - xs[i + 1]).toFixed(2)}`;
        }
      }
    }
    let body = `<defs>${grad('dome-ivory', IVORY)}${grad('dome-gold', GOLD)}` +
      `<mask id="dome-beyond" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="white"/><path d="${cut}" fill="black" fill-rule="evenodd"/></mask></defs>`;
    const stroke = (key: keyof typeof STYLE, w: number) => `fill="none" stroke="url(#dome-${STYLE[key].ink})" stroke-opacity="${STYLE[key].a}" stroke-width="${w.toFixed(2)}"`;
    hatch.forEach((d, b) => {
      if (d) body += `<path d="${d}" fill="none" stroke="rgb(${IVORY})" stroke-opacity="${((STYLE.hatch.a * b) / 16).toFixed(3)}" stroke-width="${STYLE.hatch.w}"/>`;
    });
    body += `<g mask="url(#dome-beyond)">`;
    for (const key of ['fine', 'orn', 'elev'] as Style[]) {
      if (!P[key]) continue;
      const w = key === 'elev' || key === 'fine' ? STYLE[key].w * wk : STYLE[key].w;
      body += `<path d="${P[key]}" ${stroke(key, w)} stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    body += `</g>`;
    body += `<path d="${cut}" ${stroke('cut', STYLE.cut.w * wk)} stroke-linejoin="miter" stroke-miterlimit="4" fill-rule="evenodd"/>`;
    // the figures, their rings and the leaders to the labels
    labels.textContent = '';
    if (!inkOnly) {
      if (P.figure) body += `<path d="${P.figure}" fill="none" stroke="rgb(${GOLD})" stroke-width="${STYLE.figure.w}" stroke-linejoin="round" stroke-linecap="round"/>`;
      let lead = '';
      for (const f of [FIG.floor, FIG.gallery, FIG.top]) {
        const rc: Pt = [f.x + (f === FIG.gallery ? -0.05 : 0.05), f.y + RING.up];
        body += `<circle cx="${fx(rc[0])}" cy="${fy(rc[1])}" r="${(RING.r * L.k).toFixed(2)}" fill="none" stroke="rgb(${GOLD})" stroke-opacity="0.95" stroke-width="0.75"/>`;
        // from the ring, at 45° up and to the right (straight up from the gallery), then level to the label
        const pts: Pt[] =
          f === FIG.gallery
            ? [
                [rc[0], rc[1] + RING.r],
                [rc[0], f.shelf],
                [LABEL_X - 0.3, f.shelf],
              ]
            : [
                [rc[0] + RING.r * Math.SQRT1_2, rc[1] + RING.r * Math.SQRT1_2],
                [rc[0] + RING.r * Math.SQRT1_2 + (f.shelf - rc[1] - RING.r * Math.SQRT1_2), f.shelf],
                [LABEL_X - 0.3, f.shelf],
              ];
        lead += 'M' + pts.map(([x, y]) => `${fx(x)} ${fy(y)}`).join('L');
        const el = document.createElement('p');
        el.className = 'dome-label';
        el.textContent = f.label;
        el.style.left = `${(L.ox + (LABEL_X + 0.6) * L.k).toFixed(1)}px`;
        el.style.top = `${fy(f.shelf)}px`;
        labels.append(el);
      }
      body += `<path d="${lead}" fill="none" stroke="rgb(${GOLD})" stroke-opacity="${STYLE.leader.a}" stroke-width="${STYLE.leader.w}"/>`;
    }
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = body;
    drawGround(ground, L, centre);
    drawLight(light, L, wins, !inkOnly);
    // the chain diagram under the title
    if (chainFig) {
      if (ch && L.diagW > 160) {
        chainFig.hidden = false;
        chainFig.style.width = `${Math.round(L.diagW)}px`;
        const words = chainFig.querySelector<HTMLElement>('.dome-chain__words');
        if (words) words.textContent = CHAIN_WORDS;
        chainDiagram(chainFig.querySelector<HTMLCanvasElement>('canvas')!, ch, Math.round(L.diagW));
      } else {
        chainFig.hidden = true;
        const cv = chainFig.querySelector('canvas');
        if (cv) cv.width = cv.height = 1;
      }
    }
    host.dataset.k = L.k.toFixed(3);
    host.dataset.axis = `${L.ox.toFixed(2)} ${L.oy.toFixed(2)}`;
    const chainCv = chainFig && !chainFig.hidden ? chainFig.querySelector('canvas') : null;
    host.dataset.canvasPx = String(ground.width * ground.height + light.width * light.height + (chainCv ? chainCv.width * chainCv.height : 0));
  };
  const t0 = performance.now();
  draw();
  host.dataset.drawMs = (performance.now() - t0).toFixed(0);
  let t = 0;
  const onResize = () => {
    clearTimeout(t);
    t = window.setTimeout(draw, 120);
  };
  addEventListener('resize', onResize);
  return {
    destroy() {
      removeEventListener('resize', onResize);
      host.replaceChildren();
    },
  };
}

export const CHAIN_WORDS = 'Hang a chain loaded like the dome and turn its curve over: it stands within the dome’s thickness. Giovanni Poleni tested this dome that way in 1748.';
