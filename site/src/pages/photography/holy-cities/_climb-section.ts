// St Peter's dome in section, for the passage "Between the two shells" (_climb.ts): the geometry of the drawing.
// The setting-out of the elevation beyond the cut, the ruled cut and the model of the air the sun's rays are followed
// through are the first thread's (site/src/pages/lab/_holy-cities-dome.ts, copied October 4, 2026; the account of
// every measurement is there and in _climb-data.ts). Here they are collected as paths in metres for a canvas, and the
// sun is a parameter (the room's _sun.ts gives it for the minute).
import { CROSSING, DRUM, INTRADOS_ARC, LANTERN, OUTER_SHELL, RULED } from './_climb-data';

export const D2R = Math.PI / 180;
/** the basilica's long axis, degrees east of north (OpenStreetMap footprint) */
export const AXIS = 89.5;
export interface V3 { x: number; y: number; z: number }
/** The sun's direction in the section's frame: x east along the axis (to the right), y up, z north (into the page). */
export function sunDir(azimuth: number, altitude: number): V3 {
  const az = azimuth * D2R;
  const alt = altitude * D2R;
  const e = Math.cos(alt) * Math.sin(az);
  const n = Math.cos(alt) * Math.cos(az);
  const a = AXIS * D2R;
  return { x: e * Math.sin(a) + n * Math.cos(a), z: -e * Math.cos(a) + n * Math.sin(a), y: Math.sin(alt) };
}

// ---- geometry helpers ----------------------------------------------------------------------------------------------
export type Pt = [number, number];
export const pairs = (a: number[]): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i + 1 < a.length; i += 2) out.push([a[i], a[i + 1]]);
  return out;
};
const mirror = (ps: Pt[]): Pt[] => ps.map(([x, y]) => [-x, y] as Pt);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Catmull-Rom through measured points, sampled about every `step` metres (for the hand-measured curves). */
export function smooth(ps: Pt[], step = 0.2): Pt[] {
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
export type Op = { c: 'M' | 'L'; x: number; y: number } | { c: 'A'; cx: number; cy: number; rx: number; ry: number; x: number; y: number; ccw: boolean } | { c: 'Z' };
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
export const RULED_OPS = RULED.map((r) => ({ name: r.name, mirror: r.mirror, ops: ops(r.d) }));
/** every drawn copy of every cut piece: [ops, side] */
export const CUT_COPIES: [Op[], 1 | -1][] = RULED_OPS.flatMap((r) => (r.mirror ? ([[r.ops, 1], [r.ops, -1]] as [Op[], 1 | -1][]) : ([[r.ops, 1]] as [Op[], 1 | -1][])));

/** A ruled piece as polylines in metres (arcs sampled every `step` m), for tests against it. */
export function ruleFlat(o: Op[], s: 1 | -1, step = 0.05): Pt[][] {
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
export function intrados(y: number): number {
  if (y <= 80) return lerp(21.5, 21.61, clamp((y - DRUM.attic.top) / (80 - DRUM.attic.top), 0, 1));
  const { cx, cy, r } = INTRADOS_ARC;
  const d = r * r - (y - cy) ** 2;
  return d > 0 ? cx + Math.sqrt(d) : 0;
}

/** Where the horizontal at y meets the drawn cut's inner face on the right (the ruled drum and dome). */
const DRUM_FLAT = RULED_OPS.filter((r) => r.name === 'drum' || r.name === 'pedestal').flatMap((r) => ruleFlat(r.ops, 1));
export function innerFace(y: number, fallback: number): number {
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

// ---- the light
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
function trace(RAY: V3, X: number, Y: number, Z: number): { x: number; y: number; z: number; t: number } {
  let t = 0;
  const step = 0.12;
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

export interface SunRay {
  /** start (the window's inner face) and landing, section coords; z of the landing; weight */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  z1: number;
}
export interface SunWindow {
  faces: number;
  rays: SunRay[];
  /** the opening on the section (projected): x range, sill and head */
  open: [number, number, number, number];
}
export const WIN = { rIn: 21.1, depth: 3.0, half: 1.3, sill: DRUM.window.sill, head: DRUM.window.head };
export function sunWindows(azimuth: number, altitude: number): SunWindow[] {
  const SUN = sunDir(azimuth, altitude);
  const RAY = { x: -SUN.x, y: -SUN.y, z: -SUN.z };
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
    const off = Math.abs(((azimuth - (AXIS + 22.5 * j) + 540) % 360) - 180);
    if (off > 24) continue;
    const rays: SunRay[] = [];
    const NU = 7;
    const NV = 14;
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
        const e = trace(RAY, s.x, s.y, s.z);
        rays.push({ x0: X, y0: v, x1: e.x, y1: e.y, z1: e.z });
      }
    }
    if (!rays.length) continue;
    const cx = WIN.rIn * nx;
    const hw = Math.abs(WIN.half * tx);
    out.push({ faces: (AXIS + 22.5 * j) % 360, rays, open: [cx - hw, cx + hw, WIN.sill, WIN.head] });
  }
  return out;
}

/** The drawing's lines, collected in metres (y up) as Path2D per weight; drawn under a transform that puts metres on
 *  the page. */
export type Style = 'elev' | 'fine' | 'orn';
export class Ink {
  d: Record<Style, Path2D> = { elev: new Path2D(), fine: new Path2D(), orn: new Path2D() };
  poly(style: Style, ps: Pt[], closed = false) {
    if (ps.length < 2) return;
    const p = this.d[style];
    p.moveTo(ps[0][0], ps[0][1]);
    for (let i = 1; i < ps.length; i++) p.lineTo(ps[i][0], ps[i][1]);
    if (closed) p.closePath();
  }
  both(style: Style, ps: Pt[], closed = false) {
    this.poly(style, ps, closed);
    this.poly(style, mirror(ps), closed);
  }
  line(style: Style, x0: number, y0: number, x1: number, y1: number) {
    this.poly(style, [[x0, y0], [x1, y1]]);
  }
  hline(style: Style, y: number, x0: number, x1: number) {
    this.line(style, x0, y, x1, y);
  }
  rect(style: Style, x0: number, y0: number, x1: number, y1: number) {
    this.poly(style, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true);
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
}

export function buildInk(): Ink {
  const ink = new Ink();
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
