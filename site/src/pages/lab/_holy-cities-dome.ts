// St Peter's dome drawn in section, a still: the lab page /lab/holy-cities-dome/. The pitch for the Holy Cities
// room's drawn piece, for Jack to say yes or no to before anything moves.
//
//   import { mountDome } from './_holy-cities-dome';
//   mountDome(hostEl);   // reads ?state=section|chain and ?ink=1 from the page's address
//
// What it draws, from the floor of the basilica to the cross, on a dark warm ground:
//  - the cut (heaviest line, with poché hatching): the drum and both shells with the stair between them, the
//    lantern, the arms' vaults cut at their crowns, the floor and the confessio. Traced from Letarouilly's plates
//    (the measurements, sources and every approximation are in _holy-cities-dome-data.ts);
//  - the elevation beyond the cut (lighter): the far half of the drum (paired pilasters, windows, attic), the ribs and
//    panels of the dome inside, the lantern seen through the eye, the drum's buttress columns and the outer ribs
//    outside, and below, the crossing looking north: the giant pilasters of the piers, the main entablature, the north
//    arch and its pendentives;
//  - ornament (finest, in gold): the mosaics' frames, the roundels, the friezes' lettering as a line;
//  - the light, the only soft thing: the sun's shafts through the drum's windows for 10:38:56 on
//    14 April 2025 (below), computed in three dimensions and projected onto the section;
//  - three figures six feet tall at true scale, where Jack photographed from, with leaders to small labels;
//  - the title, set like the Australia room's passage titles.
// ?state=chain adds Poleni's hanging chain under the springing line (computed: a funicular loaded like the dome, see
// chain()). ?ink=1 is the drawing alone: no light, no figures, no title.
//
// Drawn once per size as inline SVG (device-resolution lines) over a small canvas for the light. Nothing animates and
// no loop runs; a resize redraws.

import { CROSSING, CUT, DRUM, GROTTOES, INTRADOS_ARC, LANTERN, OUTER_SHELL } from './_holy-cities-dome-data';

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

// ---- inks and ground, sampled from Jack's photograph under the dome (fdf4eb234084, 1200 x 653) -------------------
// ground: the mean of the darkest 2% of its warm pixels (r > g >= b); ivory: the mean of the brightest 5% of its warm,
// unsaturated pixels (the stucco of the ribs and drum); gold: the mean of its saturated mid-bright gold (hue 28-48°).
export const GROUND = 'rgb(58 27 15)';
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

/** The inner face of the inner shell, radius at height y (the fitted arc of the traced intrados; the attic below). */
function intrados(y: number): number {
  if (y <= 80) return lerp(21.5, 21.61, clamp((y - DRUM.attic.top) / (80 - DRUM.attic.top), 0, 1));
  const { cx, cy, r } = INTRADOS_ARC;
  const d = r * r - (y - cy) ** 2;
  return d > 0 ? cx + Math.sqrt(d) : 0;
}

/** Where the horizontal at y meets the cut's inner face on the right (the drum's and dome's traced outline). */
const DOME_CUTS = CUT.filter((c) => c.src === '22').map((c) => pairs(c.p)).filter((ps) => ps.reduce((s, p) => s + p[0], 0) > 0);
function innerFace(y: number, fallback: number): number {
  let best = Infinity;
  for (const ps of DOME_CUTS) {
    for (let i = 0; i < ps.length; i++) {
      const [x0, y0] = ps[i];
      const [x1, y1] = ps[(i + 1) % ps.length];
      if ((y0 <= y && y < y1) || (y1 <= y && y < y0)) {
        const x = x0 + ((y - y0) * (x1 - x0)) / (y1 - y0);
        if (x > 2 && x < best) best = x;
      }
    }
  }
  return best === Infinity ? fallback : best;
}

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
  const step = 0.08;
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

interface Beam {
  /** the window: its centre on the drum's inner face (section coords), its opening's vertical extent */
  x: number;
  z: number;
  y0: number;
  y1: number;
  halfW: number;
  /** relative strength: how much of the window the reveals leave open to the sun (a rough model) */
  k: number;
  /** compass bearing the window faces */
  faces: number;
  kind: 'drum' | 'lantern';
}
/** The windows the sun reaches: sixteen in the drum, on the axes. A window is open to the sun by what its reveal
 *  leaves clear: 1 - depth x tan(angle) / width, across and up (the drum's wall about 3 m deep at a 2.6 m by 5.3 m
 *  opening, read off Pl. 22). At 10:38 two windows take the sun, facing 112° and 134.5°. */
function beams(): Beam[] {
  const out: Beam[] = [];
  const add = (kind: Beam['kind'], R: number, depth: number, w: number, h: number, y0: number, y1: number) => {
    for (let j = 0; j < 16; j++) {
      const faces = RECORD.axis + 22.5 * j;
      let d = ((RECORD.azimuth - faces + 540) % 360) - 180;
      if (Math.abs(d) >= 89) continue;
      d *= D2R;
      const across = 1 - (depth * Math.tan(Math.abs(d))) / w;
      const up = 1 - (depth * Math.tan(RECORD.altitude * D2R)) / (h * Math.cos(d));
      const k = Math.max(0, across) * Math.max(0, up) * Math.cos(d);
      if (k < 0.04) continue;
      const rel = (faces - RECORD.axis) * D2R;
      out.push({ x: R * Math.cos(rel), z: -R * Math.sin(rel), y0, y1, halfW: w / 2, k, faces: faces % 360, kind });
    }
  };
  add('drum', 21.0, 3.0, 2.6, 5.3, DRUM.window.sill, DRUM.window.head);
  // (the lantern's windows are lit too, but their light crosses only the lantern's 22 ft and would draw as a smudge
  // at this scale, so it is left out)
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
type Style = 'cut' | 'hatch' | 'elev' | 'fine' | 'orn' | 'figure' | 'leader' | 'chain' | 'turned' | 'axis';

interface Layout {
  W: number;
  H: number;
  k: number; // CSS px per metre
  ox: number; // the axis
  oy: number; // the floor
}

function layout(W: number, H: number): Layout {
  const top = Math.max(26, H * 0.03);
  const bottom = Math.max(30, H * 0.035);
  const k = (H - top - bottom) / (LANTERN.cross.top + 6.2);
  // clear of the title on the left (its column ends near 6vw + 560 px), labels on the right
  const titleRight = Math.min(W * 0.06 + 560, W * 0.46);
  const ox = Math.max(W * 0.575, titleRight + 34 * k + 30);
  return { W, H, k, ox, oy: H - bottom - 5.6 * k };
}

class Ink {
  private d: Record<Style, string[]> = { cut: [], hatch: [], elev: [], fine: [], orn: [], figure: [], leader: [], chain: [], turned: [], axis: [] };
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
  /** poché: hatching at 45° ("/"), a fixed pitch in screen px, aligned across all cuts */
  hatch(ps: Pt[], pitch: number) {
    const P = ps.map(([x, y]) => [this.sx(x), this.sy(y)] as Pt);
    let cmin = Infinity;
    let cmax = -Infinity;
    for (const [x, y] of P) {
      cmin = Math.min(cmin, x + y);
      cmax = Math.max(cmax, x + y);
    }
    const step = pitch * Math.SQRT2;
    for (let c = Math.ceil(cmin / step) * step; c <= cmax; c += step) {
      const xs: number[] = [];
      for (let i = 0; i < P.length; i++) {
        const [x0, y0] = P[i];
        const [x1, y1] = P[(i + 1) % P.length];
        const s0 = x0 + y0 - c;
        const s1 = x1 + y1 - c;
        if (s0 < 0 !== s1 < 0) {
          const t = s0 / (s0 - s1);
          xs.push(x0 + (x1 - x0) * t);
        }
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        if (xs[i + 1] - xs[i] < 0.4) continue;
        this.d.hatch.push(`M${this.f(xs[i])} ${this.f(c - xs[i])}L${this.f(xs[i + 1])} ${this.f(c - xs[i + 1])}`);
      }
    }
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

// ---- building the scene --------------------------------------------------------------------------------------------
function buildInk(L: Layout, opts: { figures: boolean; chainState: Chain | null }) {
  const ink = new Ink(L);
  const { k } = L;

  // ---- the cut ----
  const pitch = clamp(2.2 + 0.11 * k, 2.6, 3.4);
  for (const c of CUT) {
    const ps = pairs(c.p);
    for (const q of c.src === '7' ? [ps] : [ps, mirror(ps)]) {
      ink.poly('cut', q, true);
      ink.hatch(q, pitch);
    }
  }
  // the grottoes' vaults under the floor east of the confessio, cut (Pl. 7), and the floor line west of them
  {
    const G = GROTTOES;
    const X = 46;
    const archY = (a: number[], x: number) => {
      const c = (a[0] + a[1]) / 2;
      const h = (a[1] - a[0]) / 2;
      const t = clamp((x - c) / h, -1, 1);
      return G.spring + (G.crown - G.spring) * Math.sqrt(1 - t * t);
    };
    const ps: Pt[] = [
      [G.from, 0],
      [X, 0],
    ];
    const arches = G.arches.filter((a) => a[0] < X).slice().reverse();
    for (let i = 0; i < arches.length; i++) {
      const a = arches[i];
      const right = Math.min(a[1], X);
      if (a[1] <= X) ps.push([right, G.floor]);
      for (let j = 0; j <= 16; j++) {
        const x = lerp(right, a[0], j / 16);
        ps.push([x, archY(a, x)]);
      }
      ps.push([a[0], G.floor]);
    }
    ps.push([G.from, G.floor]);
    ink.poly('cut', ps, true);
    ink.hatch(ps, pitch);
    for (const [x0, x1] of G.floorLine) ink.line('cut', x0, 0, x1, 0);
  }

  // the outer shell where the passage runs between the shells (measured column by column on Pl. 22)
  const osIn = smooth(pairs(OUTER_SHELL.inner));
  const osOut = smooth(pairs(OUTER_SHELL.outer));
  const band: Pt[] = [...osIn, ...osOut.slice().reverse()];
  for (const ps of [band, mirror(band)]) {
    ink.poly('cut', ps, true);
    ink.hatch(ps, pitch);
  }
  // the outer ribs beyond the cut
  ink.both('elev', smooth(pairs(OUTER_SHELL.rib)));

  // the window the section passes through, each side: its far reveal seen square on between the cut sill and head, and
  // its glazing in the thickness of the wall (Pl. 22)
  for (const s of [-1, 1]) {
    const g = 22.3;
    ink.line('elev', s * g, 60.35, s * g, 66.5);
    ink.line('fine', s * (g + 0.16), 60.4, s * (g + 0.16), 66.45);
    for (const y of [62.0, 63.6, 65.1]) ink.line('fine', s * g, y, s * (g + 0.16), y);
    ink.line('fine', s * 24.75, 60.8, s * 24.75, 66.9);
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

  // ---- figures ----
  if (opts.figures) {
    figure(ink, FIG.floor.x, FIG.floor.y, 'up', 1);
    figure(ink, FIG.gallery.x, FIG.gallery.y, 'down', -1);
    figure(ink, FIG.top.x, FIG.top.y, 'out', 1);
  }

  // ---- the chain ----
  if (opts.chainState) {
    const ch = opts.chainState;
    ink.poly('axis', [
      [-30, ch.springY],
      [30, ch.springY],
    ]);
    ink.poly('chain', ch.line);
    ink.poly(
      'turned',
      ch.line.map(([x, y]) => [x, 2 * ch.springY - y] as Pt),
    );
    // the pins it hangs from
    for (const s of [-1, 1]) {
      const p = ch.line[s < 0 ? 0 : ch.line.length - 1];
      ink.poly('chain', ellipsePts(p[0], p[1], 0.32, 0.32, 14));
    }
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
 *  over the pendentives against the drum; on the walkway round the lantern's foot, facing east, to the square. Which
 *  way round the ring each stood is not recorded: the section shows the height, not the bearing. */
const FIG = {
  floor: { x: 8.6, y: 0, label: 'LOOKING UP · 10:38', shelf: 3.0 },
  gallery: { x: 20.35, y: DRUM.gallery, label: 'LOOKING DOWN · 11:47 · 175 FT', shelf: (DRUM.window.sill + DRUM.window.head) / 2 },
  top: { x: 5.75, y: LANTERN.walk, label: 'THE SQUARE · 12:08 · 350 FT', shelf: 111.6 },
};
const LABEL_X = 37; // metres: the labels' column, beyond the drawing on the right

// ---- the light ---------------------------------------------------------------------------------------------------
// Each lit window's shaft is traced as many parallel rays across its opening (in 3D, through air()); on the section
// each ray is a thin strip as long as it travels, its strength rising smoothly from nothing at the shaft's edges,
// coming in from nothing at the window and thinning along its length. The strips are laid down sharp on an offscreen
// canvas, then put on the page three times: a wide haze, a softer body and a fine core, so the shaft has no edge.
function drawLight(cv: HTMLCanvasElement, L: Layout, show: boolean) {
  const sx = (x: number) => L.ox + x * L.k;
  const sy = (y: number) => L.oy - y * L.k;
  const x0 = Math.floor(sx(-64));
  const x1 = Math.ceil(sx(26));
  const y0 = Math.floor(sy(116));
  const y1 = Math.ceil(sy(-1.5));
  const w = Math.max(1, x1 - x0);
  const h = Math.max(1, y1 - y0);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  Object.assign(cv.style, { left: `${x0}px`, top: `${y0}px`, width: `${w}px`, height: `${h}px` });
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (!show) return;
  const off = document.createElement('canvas');
  off.width = cv.width;
  off.height = cv.height;
  const o = off.getContext('2d')!;
  o.setTransform(dpr, 0, 0, dpr, -x0 * dpr, -y0 * dpr);
  o.globalCompositeOperation = 'lighter';
  o.lineCap = 'butt';
  const dl = Math.hypot(RAY.x, RAY.y);
  const nx = RAY.y / dl; // across the shaft, on the section
  const ny = -RAY.x / dl;
  let seed = 11;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const tone = (a: number) => `rgba(240, 214, 170, ${a.toFixed(4)})`;
  for (const b of beams()) {
    const rel = Math.atan2(-b.z, b.x);
    const tx = -Math.sin(rel); // the window's width runs along the drum's tangent
    const tz = -Math.cos(rel);
    const strips: { v: number; s0: Pt; s1: Pt }[] = [];
    const nv = b.kind === 'drum' ? 60 : 24;
    const nw = 7;
    for (let i = 0; i < nv; i++) {
      for (let q = 0; q < nw; q++) {
        const fy = (i + 0.5) / nv;
        const fw = (q + 0.5) / nw - 0.5;
        const X = b.x * 0.995 + tx * fw * 2 * b.halfW;
        const Z = b.z * 0.995 + tz * fw * 2 * b.halfW;
        const Y = lerp(b.y0, b.y1, fy);
        if (!air(X, Y, Z)) continue;
        const end = trace(X, Y, Z);
        if (end.t < 0.5) continue;
        strips.push({ v: X * nx + Y * ny, s0: [X, Y], s1: [end.x, end.y] });
      }
    }
    if (!strips.length) continue;
    const vmin = Math.min(...strips.map((s) => s.v));
    const vmax = Math.max(...strips.map((s) => s.v));
    const strength = b.k * (b.kind === 'drum' ? 0.03 : 0.022);
    for (const s of strips) {
      const across = vmax > vmin ? (s.v - vmin) / (vmax - vmin) : 0.5;
      const ss = (e: number) => {
        const t = clamp(e / 0.32, 0, 1);
        return t * t * (3 - 2 * t);
      };
      const soft = ss(across) * ss(1 - across); // a broad body, soft edges
      const a = strength * soft * (0.7 + 0.6 * rnd());
      if (a < 0.0015) continue;
      const X0 = sx(s.s0[0]);
      const Y0 = sy(s.s0[1]);
      const X1 = sx(s.s1[0]);
      const Y1 = sy(s.s1[1]);
      const len = Math.hypot(X1 - X0, Y1 - Y0);
      const g = o.createLinearGradient(X0, Y0, X1, Y1);
      const inF = clamp((4 * L.k) / Math.max(len, 1), 0.02, 0.45);
      g.addColorStop(0, tone(0));
      g.addColorStop(inF, tone(a));
      g.addColorStop(0.55, tone(a * 0.8));
      g.addColorStop(clamp(1 - (1.5 * L.k) / Math.max(len, 1), 0.56, 0.99), tone(a * 0.55));
      g.addColorStop(1, tone(0));
      o.strokeStyle = g;
      o.lineWidth = Math.max(1, (b.kind === 'drum' ? 0.5 : 0.3) * L.k);
      o.beginPath();
      o.moveTo(X0, Y0);
      o.lineTo(X1, Y1);
      o.stroke();
    }
  }
  ctx.globalCompositeOperation = 'lighter';
  for (const [blur, alpha] of [
    [3.6 * L.k * dpr, 1.1],
    [1.1 * L.k * dpr, 0.62],
    [0.3 * L.k * dpr, 0.34],
  ]) {
    ctx.filter = `blur(${blur.toFixed(1)}px)`;
    ctx.globalAlpha = alpha;
    ctx.drawImage(off, 0, 0);
  }
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// ---- mounting ------------------------------------------------------------------------------------------------------
const STYLE: Record<Style, { ink: 'ivory' | 'gold'; w: number; a: number; dash?: string }> = {
  cut: { ink: 'ivory', w: 1.25, a: 0.96 },
  hatch: { ink: 'ivory', w: 0.42, a: 0.46 },
  elev: { ink: 'ivory', w: 0.7, a: 0.8 },
  fine: { ink: 'ivory', w: 0.5, a: 0.6 },
  orn: { ink: 'gold', w: 0.42, a: 0.72 },
  figure: { ink: 'ivory', w: 0.55, a: 1 },
  leader: { ink: 'ivory', w: 0.45, a: 0.8 },
  chain: { ink: 'ivory', w: 0.7, a: 0.95 },
  turned: { ink: 'gold', w: 0.9, a: 1 },
  axis: { ink: 'ivory', w: 0.45, a: 0.6, dash: '12 3 2 3' },
};

export function mountDome(host: HTMLElement) {
  const params = new URLSearchParams(location.search);
  const state = params.get('state') === 'chain' ? 'chain' : 'section';
  const inkOnly = params.get('ink') === '1';
  host.dataset.state = inkOnly ? 'ink' : state;
  host.dataset.sun = `azimuth ${RECORD.azimuth}°, altitude ${RECORD.altitude}°, on the section ${SHAFT_DEG.toFixed(1)}° below the horizontal`;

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
  host.append(svg, light, labels);

  const ch = state === 'chain' && !inkOnly ? chain() : null;
  if (ch) host.dataset.chainOutside = ch.outside.toFixed(2);

  const draw = () => {
    const W = host.clientWidth;
    const H = host.clientHeight;
    const L = layout(W, H);
    const ink = buildInk(L, { figures: !inkOnly, chainState: ch });
    const P = ink.paths();
    const fx = (x: number) => (L.ox + x * L.k).toFixed(1);
    // strokes fade where the drawing runs off its sides (the floor, the arms' vaults)
    const grad = (id: string, rgb: string) =>
      `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${fx(-46)}" y1="0" x2="${fx(46)}" y2="0">` +
      `<stop offset="0" stop-color="rgb(${rgb})" stop-opacity="0"/>` +
      `<stop offset="${((46 - 38) / 92).toFixed(3)}" stop-color="rgb(${rgb})" stop-opacity="1"/>` +
      `<stop offset="${((46 + 33) / 92).toFixed(3)}" stop-color="rgb(${rgb})" stop-opacity="1"/>` +
      `<stop offset="1" stop-color="rgb(${rgb})" stop-opacity="0"/></linearGradient>`;
    const wk = clamp(L.k / 8, 0.8, 1.25);
    let body = `<defs>${grad('dome-ivory', IVORY)}${grad('dome-gold', GOLD)}</defs>`;
    for (const key of ['hatch', 'fine', 'orn', 'elev', 'cut', 'axis', 'turned', 'chain', 'figure', 'leader'] as Style[]) {
      if (!P[key]) continue;
      const s = STYLE[key];
      const w = key === 'hatch' || key === 'orn' || key === 'fine' ? s.w : s.w * wk;
      body += `<path d="${P[key]}" fill="none" stroke="url(#dome-${s.ink})" stroke-opacity="${s.a}" stroke-width="${w.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`;
    }
    // the chain's beads, and the same beads turned over the springing line, in gold
    if (ch) {
      for (const bd of ch.beads) {
        const r = (0.22 + 0.38 * Math.cbrt(bd.w)) * L.k;
        body += `<circle cx="${fx(bd.x)}" cy="${(L.oy - bd.y * L.k).toFixed(1)}" r="${r.toFixed(2)}" fill="none" stroke="rgb(${IVORY})" stroke-opacity="0.95" stroke-width="${(0.7 * wk).toFixed(2)}"/>`;
        body += `<circle cx="${fx(bd.x)}" cy="${(L.oy - (2 * ch.springY - bd.y) * L.k).toFixed(1)}" r="${(r * 0.8).toFixed(2)}" fill="none" stroke="rgb(${GOLD})" stroke-opacity="1" stroke-width="${(0.8 * wk).toFixed(2)}"/>`;
      }
    }
    // leaders to the labels
    labels.textContent = '';
    if (!inkOnly) {
      let lead = '';
      for (const f of [FIG.floor, FIG.gallery, FIG.top]) {
        const head = f.y + 1.9;
        const hx = f.x + (f === FIG.gallery ? -0.05 : 0.25);
        const pts: Pt[] =
          f === FIG.gallery
            ? [
                [hx, head + 0.3],
                [hx, f.shelf],
                [LABEL_X - 0.3, f.shelf],
              ]
            : [
                [hx, head + 0.15],
                [hx + (f.shelf - head - 0.15), f.shelf],
                [LABEL_X - 0.3, f.shelf],
              ];
        lead += 'M' + pts.map(([x, y]) => `${fx(x)} ${(L.oy - y * L.k).toFixed(1)}`).join('L');
        const el = document.createElement('p');
        el.className = 'dome-label';
        el.textContent = f.label;
        el.style.left = `${(L.ox + (LABEL_X + 0.6) * L.k).toFixed(1)}px`;
        el.style.top = `${(L.oy - f.shelf * L.k).toFixed(1)}px`;
        labels.append(el);
      }
      body += `<path d="${lead}" fill="none" stroke="rgb(${IVORY})" stroke-opacity="${STYLE.leader.a}" stroke-width="${STYLE.leader.w}"/>`;
      if (ch) {
        const el = document.createElement('p');
        el.className = 'dome-chain-words';
        el.textContent = CHAIN_WORDS;
        el.style.right = `${(W - (L.ox - 33.5 * L.k)).toFixed(1)}px`;
        el.style.top = `${(L.oy - (ch.springY - 12) * L.k).toFixed(1)}px`;
        labels.append(el);
      }
    }
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = body;
    drawLight(light, L, !inkOnly);
    host.dataset.k = L.k.toFixed(3);
  };
  draw();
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
