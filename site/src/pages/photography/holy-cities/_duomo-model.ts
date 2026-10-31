// The Duomo, Florence: the dome, its drum and its lantern as a set of measured points seen from the top of Giotto's
// bell tower, and the drawing of them in flat tone and fine line. Used by _duomo.ts (the passage into the Florence
// section and the band between its rows). Sources, what is estimated and the house rules are in _duomo.ts's header.
//
// Everything here is a point in metres (x along the nave's axis toward the apse, bearing 91.3°; y to the left of it,
// bearing 1.3°; z up from the pavement; the origin under the dome's centre) put through one projection from the
// eye's place on the tower. The projection keeps uprights upright (a view camera's rising front), as an
// architectural drawing does.
//
// The hand: every tile, every block of marble and every slab is one flat tone. The richness is in how many there are
// and in what each takes from where it lies: the sun's angle on its own face (so each curved field turns slowly from
// light to shade up its height), a rib's shadow, the weathering that gathers high on the dome and beside the ribs
// (frame -004), the stain that runs down marble. No gradient is used on the building.

export type V3 = [number, number, number];
export type P2 = [number, number];
type RGB = [number, number, number];

const RAD = Math.PI / 180;

/** The nave's axis, degrees clockwise from north, toward the apse (OpenStreetMap way 43768260, its long walls). */
export const AXIS = 91.3;
/** The dome's centre and the tower's centre (OpenStreetMap ways 43768260 and 251650632). */
export const DOME_AT = { lat: 43.773117, lon: 11.256948 };
export const TOWER_AT = { lat: 43.77285, lon: 11.255696 };

// --- cited dimensions (metres; addresses in _duomo.ts) -------------------------------------------------------------
/** The outer dome across its corners ("quello dell'esterna è di 54,8"). */
export const R0 = 54.8 / 2;
/** The dome springs "a circa 55 metri dal suolo"; the drum under it "misura 13 metri". */
export const SPRING = 55;
export const DRUM = 13;
export const DRUM_FOOT = SPRING - DRUM;
/** The outer corner profile is "un sesto di quarto acuto": an arc whose radius is three quarters of the span. */
export const ARC_R = 0.75 * 54.8;
export const ARC_OFF = ARC_R - R0;
/** The tower: 84.7 m (277.9 ft), 14.45 m square. */
export const TOWER_H = 84.7;

// --- estimated (read off frames -004 and -006 against the cited figures) --------------------------------------------
/** The lantern's platform: where the corner arc has come in to 7.4 m, 35.3 m above the springing (90.3 m). */
export const PLATFORM_R = 7.4;
export const TOP_T = Math.acos((PLATFORM_R + ARC_OFF) / ARC_R);
export const PLATFORM = SPRING + ARC_R * Math.sin(TOP_T);
/** The eye: on the terrace's east side, 1.7 m under the tower's cited top. */
export const EYE: V3 = [-93.8, -31.9, TOWER_H - 1.7];

export const C8 = Math.cos(22.5 * RAD);
export const S8 = Math.sin(22.5 * RAD);
/** Corner k of the octagon stands at this angle (from the axis, counter-clockwise seen from above): face k runs from
 *  corner k to corner k+1 and looks toward 180° + 45k: 0 the nave's side (west), 1 south-west, 2 south, and round. */
export const cornerAngle = (k: number) => (157.5 + 45 * k) * RAD;
export const faceAngle = (k: number) => (180 + 45 * k) * RAD;
export const FACE_NAMES = ['west', 'south-west', 'south', 'south-east', 'east', 'north-east', 'north', 'north-west'];
/** The bearing a face looks toward, degrees clockwise from north. */
export const faceBearing = (k: number) => (((AXIS + 180 - 45 * k) % 360) + 360) % 360;

/** The sun as a unit vector toward it, from its azimuth and altitude in degrees. */
export function sunVector(azimuth: number, altitude: number): V3 {
  const e = Math.sin(azimuth * RAD) * Math.cos(altitude * RAD);
  const n = Math.cos(azimuth * RAD) * Math.cos(altitude * RAD);
  const sA = Math.sin(AXIS * RAD), cA = Math.cos(AXIS * RAD);
  return [e * sA + n * cA, -e * cA + n * sA, Math.sin(altitude * RAD)];
}

/** How squarely the sun met each of the dome's eight sides at the springing: the cosine between them (under 0: shade). */
export function sidesInSun(azimuth: number, altitude: number): { name: string; bearing: number; cos: number }[] {
  const s = sunVector(azimuth, altitude);
  return FACE_NAMES.map((name, k) => ({ name, bearing: faceBearing(k), cos: Math.cos(faceAngle(k)) * s[0] + Math.sin(faceAngle(k)) * s[1] }));
}

// --- the projection --------------------------------------------------------------------------------------------------

export interface Cam {
  /** Forward and right, unit, level. */
  fw: P2;
  rt: P2;
  /** Focal length in px, the screen x of the dome's axis and the screen y of the eye's level. */
  f: number;
  cx: number;
  hy: number;
}
export function camera(f: number, cx: number, hy: number): Cam {
  const d = Math.hypot(EYE[0], EYE[1]);
  const fw: P2 = [-EYE[0] / d, -EYE[1] / d];
  return { fw, rt: [fw[1], -fw[0]], f, cx, hy };
}
/** The eye's distance from the dome's axis (m). */
export const RANGE = Math.hypot(EYE[0], EYE[1]);

export function project(c: Cam, x: number, y: number, z: number): P2 {
  const dx = x - EYE[0], dy = y - EYE[1];
  const k = c.f / Math.max(4, dx * c.fw[0] + dy * c.fw[1]);
  return [c.cx + (dx * c.rt[0] + dy * c.rt[1]) * k, c.hy - (z - EYE[2]) * k];
}
const depthOf = (c: Cam, x: number, y: number) => (x - EYE[0]) * c.fw[0] + (y - EYE[1]) * c.fw[1];

// --- colour ----------------------------------------------------------------------------------------------------------
// Sampled from the frames: the tile's oranges and red-browns from -003 and -006, its weathered browns and grey-greens
// from -004; the marble, the drum's stone and brick from -006; the gilt ball and the lantern's stained white from -004.
const TILE_A: RGB = [214, 106, 52];
const TILE_B: RGB = [180, 78, 40];
const TILE_PALE: RGB = [232, 142, 84];
const TILE_DARK: RGB = [136, 60, 36];
const LICHEN_BROWN: RGB = [98, 68, 50];
const LICHEN_GREY: RGB = [126, 116, 92];
const TILE_JOINT: RGB = [104, 46, 30];
const MARBLE: RGB = [242, 234, 216];
const STAIN: RGB = [150, 146, 136];
const STAIN_DEEP: RGB = [104, 100, 94];
const RUST: RGB = [196, 160, 118];
const GREEN: RGB = [52, 78, 64];
const PINK: RGB = [204, 140, 120];
const STONE: RGB = [208, 178, 134];
const BROWN: RGB = [164, 120, 76];
const BRICK_DARK: RGB = [120, 84, 54];
const GLASS: RGB = [30, 38, 48];
const GILT: RGB = [206, 158, 60];
const INK = 'rgba(46,30,24,';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hash = (a: number, b: number, c = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Value noise, 0 to 1, and three octaves of it. */
function vnoise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, 2.3), b = hash(xi + 1, yi, 2.3), c = hash(xi, yi + 1, 2.3), d = hash(xi + 1, yi + 1, 2.3);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x: number, y: number) => 0.55 * vnoise(x, y) + 0.3 * vnoise(x * 2.1 + 7.3, y * 2.1 + 1.9) + 0.15 * vnoise(x * 4.3 + 3.1, y * 4.3 + 8.7);

/** What the light does to a surface with this normal: the warm low sun on the side turned to it, the sky's cool
 *  light everywhere, a little of the sun thrown back up from the roofs below. */
function light(nx: number, ny: number, nz: number, sun: V3): RGB {
  const lam = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]);
  const amb = 0.35 + 0.1 * nz;
  return [amb * 0.78 + lam * 0.94, amb * 0.92 + lam * 0.78, amb * 1.2 + lam * 0.52];
}
const css = (c: RGB, f: RGB = [1, 1, 1], k = 1) => `rgb(${Math.min(255, c[0] * f[0] * k) | 0},${Math.min(255, c[1] * f[1] * k) | 0},${Math.min(255, c[2] * f[2] * k) | 0})`;
/** A flat tone for a base colour on a surface. */
const tone = (base: RGB, nx: number, ny: number, nz: number, sun: V3, k = 1) => css(base, light(nx, ny, nz, sun), k);

export interface Scene {
  ctx: CanvasRenderingContext2D;
  cam: Cam;
  sun: V3;
  /** False: the flat tones alone (the stage before the detail arrives). */
  detail: boolean;
  /** Line weight, CSS px. */
  line: number;
  /** The rows of the picture this canvas holds (CSS px): nothing outside them is drawn. */
  y0?: number;
  y1?: number;
  /** Leave the drum out (the lantern's nearer view). */
  noDrum?: boolean;
}
const offscreen = (s: Scene, ...ys: number[]) => (s.y1 !== undefined && Math.min(...ys) > s.y1 + 30) || (s.y0 !== undefined && Math.max(...ys) < s.y0 - 30);

function quad(ctx: CanvasRenderingContext2D, a: P2, b: P2, c: P2, d: P2): void {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.lineTo(c[0], c[1]);
  ctx.lineTo(d[0], d[1]);
  ctx.closePath();
}
const fillQ = (s: Scene, a: P2, b: P2, c: P2, d: P2, style: string) => {
  quad(s.ctx, a, b, c, d);
  s.ctx.fillStyle = style;
  s.ctx.fill();
  // a hairline of the same tone closes the seam between neighbours
  s.ctx.strokeStyle = style;
  s.ctx.lineWidth = 0.5;
  s.ctx.stroke();
};
const ink = (s: Scene, alpha: number, w = 1) => {
  s.ctx.strokeStyle = `${INK}${alpha})`;
  s.ctx.lineWidth = s.line * w;
  s.ctx.stroke();
};

/**
 * A surface of marble (or stone, or brick) in blocks: `at(a, b)` gives the screen point at a (across, 0 to 1) and b
 * (up, 0 to 1); `na` by `nb` blocks, each its own flat tone: a little lighter or darker than its neighbours, greyed
 * where stain runs down it (the runs keep their place from course to course), warmed here and there.
 */
function blocks(s: Scene, at: (a: number, b: number) => P2, na: number, nb: number, base: RGB, n: V3, seed: number, o: { stain?: number; vary?: number; joint?: number; bond?: boolean; k?: number; to?: RGB } = {}): void {
  const { ctx, sun } = s;
  const f = light(n[0], n[1], n[2], sun);
  const kk = o.k ?? 1;
  if (!s.detail) {
    fillQ(s, at(0, 0), at(1, 0), at(1, 1), at(0, 1), css(base, f, kk));
    return;
  }
  const c00 = at(0, 0), c11 = at(1, 1), c10 = at(1, 0), c01 = at(0, 1);
  if (offscreen(s, c00[1], c11[1], c10[1], c01[1])) return;
  const stain = o.stain ?? 0.4, vary = o.vary ?? 0.07, to = o.to ?? STAIN;
  const joints = new Path2D();
  for (let b = 0; b < nb; b++) {
    const off = o.bond && b % 2 ? 0.5 : 0;
    const b0 = b / nb, b1 = (b + 1) / nb;
    for (let a = off ? -1 : 0; a < na; a++) {
      const a0 = clamp((a + off) / na), a1 = clamp((a + 1 + off) / na);
      if (a1 <= a0) continue;
      const h = hash(seed + a * 7.31, b, 1);
      const run = fbm(seed * 1.7 + (a + off) * 0.83, 3.1 + b * 0.07) - 0.5;
      const blot = fbm(seed + 9 + (a + off) * 0.37, b * 0.41) - 0.5;
      const st = clamp(run * 2.8 + blot * 1.6 + 0.12) * stain * 1.5;
      let col = mix(base, to, clamp(st));
      if (h > 0.9) col = mix(col, RUST, 0.25 * stain);
      const p0 = at(a0, b0), p1 = at(a1, b0), p2 = at(a1, b1), p3 = at(a0, b1);
      fillQ(s, p0, p1, p2, p3, css(col, f, kk * (1 - vary / 2 + vary * h)));
      joints.moveTo(p0[0], p0[1]);
      joints.lineTo(p1[0], p1[1]);
      if (a0 > 0) {
        joints.moveTo(p0[0], p0[1]);
        joints.lineTo(p3[0], p3[1]);
      }
    }
  }
  if (o.joint !== 0) {
    ctx.strokeStyle = `${INK}${o.joint ?? 0.2})`;
    ctx.lineWidth = s.line * 0.5;
    ctx.stroke(joints);
  }
}

// --- the dome --------------------------------------------------------------------------------------------------------

/** The corner arc at angle t along it (0 at the springing): its distance from the axis and its height. */
export const arcR = (t: number) => ARC_R * Math.cos(t) - ARC_OFF;
export const arcZ = (t: number) => SPRING + ARC_R * Math.sin(t);
export const corner = (k: number, r: number): P2 => [r * Math.cos(cornerAngle(k)), r * Math.sin(cornerAngle(k))];

/** The eight ribs as screen polylines from the springing to the one point they would meet at over the axis, the far
 *  ones marked, and the springing as one line round the eight sides: the first thing drawn. */
export function ribPaths(cam: Cam): { ribs: { pts: P2[]; far: boolean }[]; springing: P2[] } {
  const tEnd = Math.acos(ARC_OFF / ARC_R);
  const ribs = [];
  for (let k = 0; k < 8; k++) {
    const far = depthOf(cam, ...corner(k, R0)) > RANGE + 2;
    const pts: P2[] = [];
    for (let i = 0; i <= 56; i++) {
      const t = (i / 56) * tEnd;
      pts.push(project(cam, ...corner(k, Math.max(0, arcR(t))), arcZ(t)));
    }
    ribs.push({ pts, far });
  }
  const springing: P2[] = [];
  for (let k = 0; k <= 8; k++) springing.push(project(cam, ...corner(k % 8, R0), SPRING));
  return { ribs, springing };
}

/** A face of the dome: its outward level normal, its level tangent (from corner k toward corner k+1), and a point on
 *  it at arc angle t and u metres from its centre line. The courses dip a little toward the middle of each field (the
 *  "corda blanda" of the beds under them; how far the tiles follow it is estimated). */
export function face(k: number) {
  const nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
  const th: P2 = [-nh[1], nh[0]];
  const point = (t: number, u: number, lift = 0): V3 => {
    const r = arcR(t), half = r * S8;
    const sag = 0.3 * Math.sin(t) * (1 - (u / half) ** 2) * (half / 10.5);
    const m = r * C8 + lift * Math.cos(t);
    return [nh[0] * m + th[0] * u, nh[1] * m + th[1] * u, arcZ(t) - sag + lift * Math.sin(t) * C8];
  };
  const normal = (t: number): V3 => {
    const nl = Math.hypot(Math.cos(t), C8 * Math.sin(t));
    return [(nh[0] * Math.cos(t)) / nl, (nh[1] * Math.cos(t)) / nl, (C8 * Math.sin(t)) / nl];
  };
  return { nh, th, point, normal };
}
const facesBackToFront = (cam: Cam, r: number) => [...Array(8).keys()].sort((a, b) => depthOf(cam, Math.cos(faceAngle(b)) * r, Math.sin(faceAngle(b)) * r) - depthOf(cam, Math.cos(faceAngle(a)) * r, Math.sin(faceAngle(a)) * r));
const sees = (p: V3, n: V3) => (EYE[0] - p[0]) * n[0] + (EYE[1] - p[1]) * n[1] + (EYE[2] - p[2]) * n[2] > 0;

/** The small openings in each tile field, in three rows (placed by eye from frames -004 and -006). */
export const OPENINGS: [number, number][] = [[0.3, 3], [0.6, 2], [0.86, 2]];
const TILE_W = 0.31, COURSE = 0.3;
const ARC_LEN = TOP_T * ARC_R;

/** One tile's own colour, before the light: orange or red-brown, now and then pale or burnt; weathered brown or
 *  grey-green where the weathering has gathered: high on the dome, beside the ribs, in slow patches, in runs under
 *  the openings. */
function tileColour(k: number, i: number, j: number, u: number, v: number, half: number): RGB {
  const h = hash(k * 13 + i, j, 7), h2 = hash(k * 13 + i, j, 9), h3 = hash(k * 13 + i, j, 11);
  // courses differ a little from one another (a batch of tiles, a repair), tiles a little within a course
  let base = mix(TILE_A, TILE_B, 0.18 + 0.34 * hash(k, i, 21) + 0.3 * h);
  if (h2 < 0.035) base = mix(base, TILE_PALE, 0.6);
  else if (h2 > 0.94) base = mix(base, TILE_DARK, 0.7);
  const up = v / ARC_LEN;
  const edge = Math.exp(-(half - Math.abs(u)) / 1.3);
  const slow = fbm(u * 0.085 + k * 9.1, v * 0.06 + k * 3.3) - 0.5;
  const fine = fbm(u * 0.42 + k * 2.1, v * 0.3 + 5) - 0.5;
  let run = 0;
  for (const [ft, count] of OPENINGS) {
    const below = ft * ARC_LEN - v;
    if (below < 0.3 || below > 9) continue;
    const halfAt = arcR(ft * TOP_T) * S8;
    for (let q = 0; q < count; q++) {
      const uo = ((q + 0.5) / count - 0.5) * 2 * halfAt * 0.72;
      run = Math.max(run, Math.exp(-(((u - uo) / 0.45) ** 2)) * (1 - below / 9));
    }
  }
  const lichen = clamp(slow * 2.6 + fine * 1.1 + 0.85 * up ** 1.5 + 0.55 * edge + 0.7 * run - 0.3);
  if (h3 < lichen * 0.9) base = mix(base, h2 < 0.82 ? LICHEN_BROWN : LICHEN_GREY, 0.35 + 0.5 * hash(i, j, k + 3));
  else base = mix(base, LICHEN_BROWN, 0.3 * lichen);
  return base;
}

function fields(s: Scene): void {
  const { ctx, cam, sun } = s;
  const CH = s.detail ? COURSE : 1.7;
  const N = Math.round(ARC_LEN / CH);
  for (const k of facesBackToFront(cam, 20)) {
    const fc = face(k);
    const along = sun[0] * fc.th[0] + sun[1] * fc.th[1];
    const shadow = new Path2D();
    let shadowOpen = false, any = false;
    const P = (t: number, u: number) => {
      const p = fc.point(t, u);
      return project(cam, p[0], p[1], p[2]);
    };
    for (let i = 0; i < N; i++) {
      const t0 = (i / N) * TOP_T, t1 = ((i + 1) / N) * TOP_T, tm = (t0 + t1) / 2;
      const n = fc.normal(tm);
      const h0 = arcR(t0) * S8, h1 = arcR(t1) * S8;
      if (!sees(fc.point(t0, 0), n)) continue;
      any = true;
      const f = light(n[0], n[1], n[2], sun);
      const facing = n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2];
      const pa0 = P(t0, -h0), pb0 = P(t0, h0), pa1 = P(t1, -h1), pb1 = P(t1, h1);
      // the rib's shadow on the field beside it away from the sun, where the sun reaches the field at all
      if (facing > 0.02 && Math.abs(along) > 0.05) {
        const w = (hh: number, t: number) => Math.min(0.5 * hh, 1.25 - 0.45 * (t / TOP_T) + (0.75 * Math.abs(along)) / Math.max(0.22, facing));
        const sg = along > 0 ? 1 : -1;
        const e0 = P(t0, sg * h0), e1 = P(t1, sg * h1), q0 = P(t0, sg * (h0 - w(h0, t0))), q1 = P(t1, sg * (h1 - w(h1, t1)));
        shadow.moveTo(e0[0], e0[1]);
        shadow.lineTo(q0[0], q0[1]);
        shadow.lineTo(q1[0], q1[1]);
        shadow.lineTo(e1[0], e1[1]);
        shadow.closePath();
        shadowOpen = true;
      }
      if (offscreen(s, pa0[1], pb0[1], pa1[1], pb1[1])) continue;
      if (!s.detail) {
        fillQ(s, pa0, pb0, pb1, pa1, css(mix(mix(TILE_A, TILE_B, 0.5), LICHEN_BROWN, 0.12 + 0.2 * (t0 / TOP_T)), f));
        continue;
      }
      // the course's bed: the joints' tone, following the course's dip
      ctx.beginPath();
      for (let q = 0; q <= 8; q++) {
        const p = P(t0, -h0 + (2 * h0 * q) / 8);
        if (q) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      }
      for (let q = 8; q >= 0; q--) {
        const p = P(t1, -h1 + (2 * h1 * q) / 8);
        ctx.lineTo(p[0], p[1]);
      }
      ctx.closePath();
      ctx.fillStyle = css(TILE_JOINT, f);
      ctx.fill();
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 0.6;
      ctx.stroke();
      // its tiles: columns that keep their line up the field and are cut by the ribs
      const v = tm * ARC_R;
      const jn = Math.ceil(h0 / TILE_W) + 1;
      const stagger = i % 2 ? 0.5 : 0;
      let l0 = P(t0, -h0), l1 = P(t1, -h1);
      for (let j = -jn; j < jn; j++) {
        const ur = (j + 1 - stagger) * TILE_W;
        const u0r = clamp(ur, -h0, h0), u1r = clamp(ur, -h1, h1);
        if (u0r <= -h0 && u1r <= -h1) continue;
        const r0 = P(t0, u0r), r1 = P(t1, u1r);
        const col = tileColour(k, i, j, (j + 0.5 - stagger) * TILE_W, v, h0);
        const g = 0.96 + 0.08 * hash(k + i * 3.7, j, 5);
        // inset a little so that the bed shows as the joint
        const ix = Math.sign(r0[0] - l0[0]) * 0.2, iy = 0.5;
        ctx.beginPath();
        ctx.moveTo(l0[0] + ix, l0[1] - iy);
        ctx.lineTo(r0[0] - ix, r0[1] - iy);
        ctx.lineTo(r1[0] - ix, r1[1] + iy * 0.3);
        ctx.lineTo(l1[0] + ix, l1[1] + iy * 0.3);
        ctx.closePath();
        ctx.fillStyle = css(col, f, g);
        ctx.fill();
        l0 = r0;
        l1 = r1;
        if (ur >= h0) break;
      }
    }
    if (!any) continue;
    if (shadowOpen) {
      ctx.fillStyle = 'rgba(44,22,40,0.5)';
      ctx.fill(shadow);
    }
    if (s.detail) openings(s, k);
  }
}

/** The small openings in a tile field: a hole with a raised rim of tile, lit on the lip the sun reaches. */
function openings(s: Scene, k: number): void {
  const { ctx, cam, sun } = s;
  const fc = face(k);
  for (const [ft, count] of OPENINGS) {
    const t = ft * TOP_T;
    const n = fc.normal(t);
    if (!sees(fc.point(t, 0), [n[0] * 0.96, n[1] * 0.96, n[2] * 0.96 - 0.02])) continue;
    const half = arcR(t) * S8;
    // up the slope, on the field
    const up: V3 = [-fc.nh[0] * n[2], -fc.nh[1] * n[2], Math.hypot(n[0], n[1])];
    for (let j = 0; j < count; j++) {
      const u = ((j + 0.5) / count - 0.5) * 2 * half * 0.72;
      const c = fc.point(t, u);
      const ring = (rad: number, lift: number, a0 = 0, a1 = 2 * Math.PI) => {
        ctx.beginPath();
        for (let a = 0; a <= 28; a++) {
          const an = a0 + ((a1 - a0) * a) / 28;
          const ca = Math.cos(an) * rad, sa = Math.sin(an) * rad;
          const p = project(cam, c[0] + fc.th[0] * ca + up[0] * sa + n[0] * lift, c[1] + fc.th[1] * ca + up[1] * sa + n[1] * lift, c[2] + up[2] * sa + n[2] * lift);
          if (a) ctx.lineTo(p[0], p[1]);
          else ctx.moveTo(p[0], p[1]);
        }
      };
      if (offscreen(s, project(cam, c[0], c[1], c[2])[1])) continue;
      const f = light(n[0], n[1], n[2], sun);
      // the rim: a collar of tile standing off the field, its shadow down the slope
      ring(0.78, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(40,20,30,0.34)';
      ctx.save();
      ctx.translate(-(sun[0] * cam.rt[0] + sun[1] * cam.rt[1]) * 0.012 * cam.f * 0.25, 0.01 * cam.f * 0.25);
      ctx.fill();
      ctx.restore();
      ring(0.66, 0.16);
      ctx.closePath();
      ctx.fillStyle = css(mix(TILE_B, LICHEN_BROWN, 0.35), f, 0.92);
      ctx.fill();
      ink(s, 0.55, 0.7);
      ring(0.6, 0.2, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.strokeStyle = css(TILE_PALE, f, 1.08);
      ctx.lineWidth = s.line * 1.4;
      ctx.stroke();
      ring(0.42, 0.16);
      ctx.closePath();
      ctx.fillStyle = 'rgb(30,20,20)';
      ctx.fill();
    }
  }
}

function ribs(s: Scene): void {
  const { ctx, cam, sun } = s;
  const N = s.detail ? 64 : 16;
  const proud = 0.5;
  const order = [...Array(8).keys()].sort((a, b) => depthOf(cam, ...corner(b, 20)) - depthOf(cam, ...corner(a, 20)));
  for (const k of order) {
    for (const side of [-1, 1]) {
      // this half lies on the face it belongs to: face k-1 on one side of the corner, face k on the other
      const fk = side < 0 ? (k + 7) % 8 : k;
      const fc = face(fk);
      const o = corner(side < 0 ? k - 1 : k + 1, 1), c1 = corner(k, 1);
      const dl = Math.hypot(o[0] - c1[0], o[1] - c1[1]);
      const dir: P2 = [(o[0] - c1[0]) / dl, (o[1] - c1[1]) / dl];
      const wAt = (t: number) => 1.18 - 0.42 * (t / TOP_T);
      const at = (t: number, w: number, out = proud): P2 => {
        const c = corner(k, arcR(t) + out);
        return project(cam, c[0] + dir[0] * w, c[1] + dir[1] * w, arcZ(t) + out * Math.sin(t) * 0.6);
      };
      const edge = new Path2D(), roll = new Path2D(), joints = new Path2D();
      let drew = false;
      for (let i = 0; i < N; i++) {
        const t0 = (i / N) * TOP_T, t1 = ((i + 1) / N) * TOP_T, tm = (t0 + t1) / 2;
        const n = fc.normal(tm);
        const c = corner(k, arcR(tm));
        if (!sees([c[0], c[1], arcZ(tm)], n)) continue;
        const w0 = wAt(t0), w1 = wAt(t1);
        const a0 = at(t0, 0), a1 = at(t1, 0), b0 = at(t0, w0), b1 = at(t1, w1);
        if (offscreen(s, a0[1], a1[1], b0[1], b1[1])) continue;
        const f = light(n[0], n[1], n[2], sun);
        // the rib's flank, where it stands proud of the tiles and is turned to the eye
        if ((EYE[0] - c[0]) * dir[0] + (EYE[1] - c[1]) * dir[1] > 0) fillQ(s, b0, at(t0, w0, 0), at(t1, w1, 0), b1, tone(mix(MARBLE, STAIN, 0.3), dir[0], dir[1], 0, sun, 0.86));
        // the block: its own tone, greyed where the weather has run down the rib (more of it high up, as in -004)
        const h = s.detail ? hash(k * 5 + side, i, 11) : 0.5;
        const up = t0 / TOP_T;
        const st = s.detail ? clamp((fbm(k * 3.1 + side, i * 0.16) - 0.5) * 2.4 + (fbm(k + 20 + side * 3, i * 0.55) - 0.5) * 1.4 + 0.1 + 0.42 * up) : 0.2;
        const col = st > 0.74 ? mix(MARBLE, STAIN_DEEP, 0.3 + 0.6 * (st - 0.74) / 0.26) : mix(MARBLE, STAIN, st * 0.95);
        const m0 = at(t0, w0 * 0.34, proud + 0.14), m1 = at(t1, w1 * 0.34, proud + 0.14);
        const r0 = at(t0, 0, proud + 0.14), r1 = at(t1, 0, proud + 0.14);
        // the flat band, then the roll that runs up the corner, a little proud of it and a tone lighter
        fillQ(s, at(t0, w0 * 0.3), b0, b1, at(t1, w1 * 0.3), css(col, f, 0.93 + 0.08 * h));
        fillQ(s, r0, m0, m1, r1, css(mix(col, MARBLE, 0.4), f, 1.03));
        if (s.detail) {
          roll.moveTo(m0[0], m0[1]);
          roll.lineTo(m1[0], m1[1]);
          joints.moveTo(m0[0], m0[1]);
          joints.lineTo(b0[0], b0[1]);
          if (i % 2 === 0) {
            joints.moveTo(r0[0], r0[1]);
            joints.lineTo(m0[0], m0[1]);
          }
        }
        edge.moveTo(b0[0], b0[1]);
        edge.lineTo(b1[0], b1[1]);
        drew = true;
      }
      if (drew) {
        ctx.lineCap = 'round';
        ctx.strokeStyle = `${INK}0.34)`;
        ctx.lineWidth = s.line * 0.6;
        ctx.stroke(joints);
        ctx.strokeStyle = `${INK}0.42)`;
        ctx.lineWidth = s.line * 0.7;
        ctx.stroke(roll);
        ctx.strokeStyle = `${INK}0.7)`;
        ctx.lineWidth = s.line;
        ctx.stroke(edge);
      }
    }
  }
}

// --- the drum --------------------------------------------------------------------------------------------------------

function drum(s: Scene): void {
  const { ctx, cam, sun } = s;
  const L = 2 * R0 * S8;
  const Z0 = DRUM_FOOT;
  for (const k of facesBackToFront(cam, 25)) {
    const nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
    const A = corner(k, R0), B = corner(k + 1, R0);
    if ((EYE[0] - A[0]) * nh[0] + (EYE[1] - A[1]) * nh[1] <= 0) continue;
    const th: P2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    const N3: V3 = [nh[0], nh[1], 0];
    /** A point on this face: u metres along it, z up, `out` metres proud of it. */
    const fp = (u: number, z: number, out = 0): P2 => project(cam, A[0] + th[0] * u + nh[0] * out, A[1] + th[1] * u + nh[1] * out, z);
    if (offscreen(s, fp(0, SPRING + 1)[1], fp(L, SPRING + 1)[1], fp(0, Z0 - 15)[1], fp(L, Z0 - 15)[1])) continue;
    const rect = (u0: number, z0: number, u1: number, z1: number, style: string, out = 0) => fillQ(s, fp(u0, z0, out), fp(u1, z0, out), fp(u1, z1, out), fp(u0, z1, out), style);
    const wall = (u0: number, z0: number, u1: number, z1: number, bw: number, bh: number, base: RGB, seed: number, o: Parameters<typeof blocks>[7] = {}, out = 0) =>
      blocks(s, (a, b) => fp(u0 + (u1 - u0) * a, z0 + (z1 - z0) * b, out), Math.max(1, Math.round((u1 - u0) / bw)), Math.max(1, Math.round((z1 - z0) / bh)), base, N3, seed + k * 17, o);
    const line = (u0: number, z0: number, u1: number, z1: number, out = 0) => {
      const a = fp(u0, z0, out), b = fp(u1, z1, out);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    };
    const lit = (base: RGB, kk = 1) => tone(base, nh[0], nh[1], 0, sun, kk);
    const under = (base: RGB, kk = 1) => tone(base, nh[0] * 0.3, nh[1] * 0.3, -0.95, sun, kk);
    // how far a thing standing `d` proud throws its shadow along the wall, and down it
    const facing = Math.max(0.12, nh[0] * sun[0] + nh[1] * sun[1]);
    const sx = (-(sun[0] * th[0] + sun[1] * th[1]) / facing), sz = -sun[2] / facing;
    const inSun = nh[0] * sun[0] + nh[1] * sun[1] > 0.04;
    const casts = nh[0] * sun[0] + nh[1] * sun[1] > 0.3;
    const cast = (u0: number, z0: number, u1: number, z1: number, d: number) => {
      if (!casts) return;
      quad(ctx, fp(u0 + sx * d, z0 + sz * d), fp(u1 + sx * d, z0 + sz * d), fp(u1 + sx * d, z1 + sz * d), fp(u0 + sx * d, z1 + sz * d));
      ctx.fillStyle = 'rgba(60,40,44,0.32)';
      ctx.fill();
    };
    // the octagon's body under the drum (the far sides show it): marble, three green-framed panels
    wall(0, Z0 - 14, L, Z0 - 1.6, 1.5, 0.8, MARBLE, 1, { stain: 0.35, k: 0.97, bond: true });
    if (s.detail) for (let j = 0; j < 3; j++) panel(s, fp, 1.6 + (j * (L - 3.2)) / 3 + 0.5, Z0 - 12.6, 1.6 + ((j + 1) * (L - 3.2)) / 3 - 0.5, Z0 - 2.6, lit);
    // the gallery at the drum's foot: a shelf on small arches
    rect(-0.5, Z0 - 1.6, L + 0.5, Z0, lit(MARBLE, 0.9), 0.4);
    fillQ(s, fp(-0.9, Z0, 0.9), fp(L + 0.9, Z0, 0.9), fp(L + 0.5, Z0 - 0.5, 0.4), fp(-0.5, Z0 - 0.5, 0.4), under(MARBLE));
    if (s.detail) {
      ctx.beginPath();
      for (let u = 0.4; u < L - 0.3; u += 1.05) {
        const a = fp(u, Z0 - 1.5, 0.42), b = fp(u, Z0 - 0.9, 0.42), c = fp(u + 0.7, Z0 - 0.9, 0.42), d = fp(u + 0.7, Z0 - 1.5, 0.42);
        const m = fp(u + 0.35, Z0 - 0.5, 0.42);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.quadraticCurveTo(m[0], m[1], c[0], c[1]);
        ctx.lineTo(d[0], d[1]);
        ctx.closePath();
      }
      ctx.fillStyle = lit(GREEN, 0.8);
      ctx.fill();
    }
    wall(-0.9, Z0, L + 0.9, Z0 + 0.5, 1.4, 0.5, MARBLE, 2, { stain: 0.3, k: 1.03 }, 0.9);
    // the panelled wall
    const zt = SPRING - 3.4, zb = Z0 + 0.5;
    wall(0, zb, L, zt, 1.3, 0.76, MARBLE, 3, { stain: 0.42, bond: true });
    // the unfinished gallery under the springing (seven of the eight sides, all those seen from here): rough brown
    // masonry in courses, its row of projecting stones and the holes of the scaffold, a pale band over it
    wall(0, SPRING - 3.4, L, SPRING - 1.5, 0.62, 0.21, BROWN, 4, { stain: 0.8, vary: 0.2, bond: true, to: BRICK_DARK, joint: 0.16 });
    wall(0, SPRING - 1.5, L, SPRING - 0.4, 1.1, 0.55, STONE, 5, { stain: 0.5, vary: 0.1, bond: true });
    if (s.detail) {
      for (let u = 1.2; u < L - 0.6; u += 1.75) {
        cast(u, SPRING - 2.75, u + 0.5, SPRING - 2.3, 0.45);
        rect(u, SPRING - 2.75, u + 0.5, SPRING - 2.3, lit(STONE, 1.08), 0.45);
        fillQ(s, fp(u, SPRING - 2.75, 0.45), fp(u + 0.5, SPRING - 2.75, 0.45), fp(u + 0.5, SPRING - 2.75), fp(u, SPRING - 2.75), under(BROWN, 0.7));
        quad(ctx, fp(u, SPRING - 2.75, 0.45), fp(u + 0.5, SPRING - 2.75, 0.45), fp(u + 0.5, SPRING - 2.3, 0.45), fp(u, SPRING - 2.3, 0.45));
        ink(s, 0.45, 0.6);
      }
      ctx.beginPath();
      for (let u = 2.2; u < L - 1; u += 3.5) {
        const a = fp(u, SPRING - 1.95), b = fp(u + 0.34, SPRING - 1.95), c = fp(u + 0.34, SPRING - 1.65), d = fp(u, SPRING - 1.65);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.lineTo(c[0], c[1]);
        ctx.lineTo(d[0], d[1]);
        ctx.closePath();
      }
      ctx.fillStyle = 'rgb(44,28,22)';
      ctx.fill();
    }
    // the cornice the dome springs from: small brackets under it, its shadow on the band below
    cast(0, SPRING - 0.4, L, SPRING + 0.35, 0.7);
    fillQ(s, fp(-0.6, SPRING - 0.4, 0.7), fp(L + 0.6, SPRING - 0.4, 0.7), fp(L, SPRING - 0.9), fp(0, SPRING - 0.9), under(MARBLE));
    if (s.detail) {
      for (let u = 0.3; u < L - 0.3; u += 0.62) rect(u, SPRING - 0.86, u + 0.3, SPRING - 0.42, under(MARBLE, 1.25), 0.34);
    }
    wall(-0.6, SPRING - 0.4, L + 0.6, SPRING + 0.35, 1.2, 0.75, MARBLE, 6, { stain: 0.45, k: 1.03 }, 0.7);
    // corner pilasters, standing a little proud
    for (const [u0, u1, sd] of [[0, 2.3, 7], [L - 2.3, L, 8]] as const) {
      cast(Math.max(0, u0), zb, Math.min(L, u1), zt, 0.3);
      wall(u0, zb, u1, zt, 1.15, 0.76, MARBLE, sd, { stain: 0.4, k: 1.03, bond: true }, 0.3);
      if (s.detail) panel(s, (u, z) => fp(u, z, 0.3), u0 + 0.42, zb + 0.6, u1 - 0.42, zt - 0.6, lit);
    }
    if (s.detail) {
      // two by two panels to each side of the round window
      const zm = (zb + zt) / 2;
      for (const [u0, u1] of [[2.75, 6.45], [L - 6.45, L - 2.75]] as const) {
        const um = (u0 + u1) / 2;
        panel(s, fp, u0, zb + 0.45, um - 0.12, zm - 0.12, lit);
        panel(s, fp, um + 0.12, zb + 0.45, u1, zm - 0.12, lit);
        panel(s, fp, u0, zm + 0.12, um - 0.12, zt - 0.45, lit);
        panel(s, fp, um + 0.12, zm + 0.12, u1, zt - 0.45, lit);
      }
    }
    // the round window: one in each side of the drum, cut deep through the wall
    const oz = (zb + zt) / 2, ou = L / 2;
    const rp = (rad: number, a: number, out: number) => fp(ou + Math.cos(a) * rad, oz + Math.sin(a) * rad, out);
    const ring = (rad: number, out = 0) => {
      ctx.beginPath();
      for (let a = 0; a <= 48; a++) {
        const p = rp(rad, (a / 48) * 2 * Math.PI, out);
        if (a) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      }
      ctx.closePath();
    };
    /** A splayed ring between two radii and depths, in flat facets: each takes the sun on the side that faces it. */
    const splay = (r0: number, out0: number, r1: number, out1: number, base: RGB, kk = 1) => {
      const slope = Math.atan2(out0 - out1, r0 - r1);
      const n = 32;
      for (let a = 0; a < n; a++) {
        const a0 = (a / n) * 2 * Math.PI, a1 = ((a + 1) / n) * 2 * Math.PI, am = (a0 + a1) / 2;
        // the facet looks inward toward the window's own axis, and outward from the wall
        const ci = -Math.cos(am) * Math.sin(slope), si = -Math.sin(am) * Math.sin(slope), co = Math.cos(slope);
        const nn: V3 = [th[0] * ci + nh[0] * co, th[1] * ci + nh[1] * co, si];
        let f = light(nn[0], nn[1], nn[2], sun);
        // the side of the opening nearer the sun is in the wall's own shadow
        if (inSun && out1 < -0.3 && (-(sun[0] * th[0] + sun[1] * th[1])) * Math.cos(am) + -sun[2] * Math.sin(am) < -0.15) f = light(-nn[0], -nn[1], -0.3, sun);
        fillQ(s, rp(r0, a0, out0), rp(r0, a1, out0), rp(r1, a1, out1), rp(r1, a0, out1), css(base, f, kk));
      }
    };
    ring(3.8, 0.14);
    ctx.fillStyle = lit(MARBLE, 1.04);
    ctx.fill();
    ink(s, 0.6);
    splay(3.8, 0.14, 3.55, 0.02, MARBLE, 0.98);
    ring(3.45, 0.14);
    ctx.fillStyle = lit(PINK);
    ctx.fill();
    if (s.detail) {
      // the inlaid ring: white points on the red, a green line each side, a row of small green squares
      ctx.beginPath();
      const n = 30;
      for (let a = 0; a < n; a++) {
        const a0 = (a / n) * 2 * Math.PI, a1 = ((a + 1) / n) * 2 * Math.PI, am = (a0 + a1) / 2;
        const p0 = rp(2.95, a0, 0.14), p1 = rp(2.95, a1, 0.14), pm = rp(3.4, am, 0.14);
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(pm[0], pm[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.closePath();
      }
      ctx.fillStyle = lit(MARBLE);
      ctx.fill();
      ctx.beginPath();
      for (let a = 0; a < n; a++) {
        const am = ((a + 0.5) / n) * 2 * Math.PI;
        const p0 = rp(3.02, am, 0.14), p1 = rp(3.14, am - 0.035, 0.14), p2 = rp(3.26, am, 0.14), p3 = rp(3.14, am + 0.035, 0.14);
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.closePath();
      }
      ctx.fillStyle = lit(GREEN);
      ctx.fill();
      ring(3.45, 0.14);
      ctx.strokeStyle = lit(GREEN);
      ctx.lineWidth = s.line * 1.5;
      ctx.stroke();
    }
    ring(2.92, 0.14);
    ctx.fillStyle = lit(MARBLE, 0.97);
    ctx.fill();
    if (s.detail) {
      ctx.strokeStyle = lit(GREEN);
      ctx.lineWidth = s.line * 1.5;
      ctx.stroke();
    }
    // the mouldings stepping in, then the deep reveal, then the glass a long way back
    splay(2.92, 0.14, 2.7, -0.05, MARBLE, 1.0);
    splay(2.7, -0.05, 2.5, -0.3, STONE, 0.98);
    // what lies behind the opening is seen only through it
    ctx.save();
    ring(2.5, -0.3);
    ctx.clip();
    splay(2.5, -0.3, 2.28, -1.7, STONE, 0.9);
    ring(2.28, -1.7);
    ctx.fillStyle = css(GLASS);
    ctx.fill();
    if (s.detail) {
      // the leading of the glass: a wheel, the sky's light faint on it
      ctx.beginPath();
      for (let a = 0; a < 6; a++) {
        const p = rp(2.28, (a / 6) * Math.PI, -1.7), q = rp(2.28, (a / 6) * Math.PI + Math.PI, -1.7);
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(q[0], q[1]);
      }
      ctx.strokeStyle = 'rgba(150,170,184,0.26)';
      ctx.lineWidth = s.line * 0.6;
      ctx.stroke();
      ring(1.2, -1.7);
      ctx.stroke();
      ring(2.28, -1.7);
      ink(s, 0.5, 0.7);
    }
    ctx.restore();
    if (s.detail) {
      ctx.beginPath();
      for (const [r, o] of [[2.7, -0.05], [2.5, -0.3]] as const) {
        for (let a = 0; a <= 48; a++) {
          const p = rp(r, (a / 48) * 2 * Math.PI, o);
          if (a) ctx.lineTo(p[0], p[1]);
          else ctx.moveTo(p[0], p[1]);
        }
      }
      ink(s, 0.4, 0.7);
    }
    // the face's own edges
    ctx.beginPath();
    line(0, Z0 + 0.5, 0, SPRING - 0.4);
    line(L, Z0 + 0.5, L, SPRING - 0.4);
    line(0, SPRING - 3.4, L, SPRING - 3.4);
    line(0, SPRING - 1.5, L, SPRING - 1.5);
    line(-0.6, SPRING - 0.4, L + 0.6, SPRING - 0.4, 0.7);
    line(-0.6, SPRING + 0.35, L + 0.6, SPRING + 0.35, 0.7);
    line(-0.9, Z0, L + 0.9, Z0, 0.9);
    line(-0.9, Z0 + 0.5, L + 0.9, Z0 + 0.5, 0.9);
    if (s.detail) {
      line(2.3, zb, 2.3, zt, 0.3);
      line(L - 2.3, zb, L - 2.3, zt, 0.3);
    }
    ink(s, 0.6);
  }
}

/** A panel of white marble framed in green with a line of red inside it, as the drum's are in frame -006. */
function panel(s: Scene, fp: (u: number, z: number) => P2, u0: number, z0: number, u1: number, z1: number, lit: (base: RGB, k?: number) => string): void {
  const { ctx } = s;
  const r = (a: number, b: number, c: number, d: number) => quad(ctx, fp(a, b), fp(c, b), fp(c, d), fp(a, d));
  r(u0, z0, u1, z1);
  ctx.fillStyle = lit(GREEN);
  ctx.fill();
  ink(s, 0.5, 0.6);
  const w = Math.min(0.3, (u1 - u0) * 0.16);
  r(u0 + w, z0 + w, u1 - w, z1 - w);
  ctx.fillStyle = lit(MARBLE, 0.97 + 0.05 * hash(u0, z0, 4));
  ctx.fill();
  ink(s, 0.35, 0.5);
  if (u1 - u0 > 1.2) {
    r(u0 + w * 2.1, z0 + w * 2.1, u1 - w * 2.1, z1 - w * 2.1);
    ctx.strokeStyle = lit(PINK, 0.95);
    ctx.lineWidth = s.line * 1.2;
    ctx.stroke();
  }
}

// --- the lantern -----------------------------------------------------------------------------------------------------
// Its parts and their heights above the platform are read off frame -004 (the gallery's width there, 15 m, sets the
// scale), in metres. Estimated, every one.
const LANT = { sill: 1.7, spring: 6.75, arch: 7.85, cap: 8.55, core: 9.9, corniceTop: 10.9, attic: 13.2, cone: 19.7, collar: 20.25, ball: 21.5, ballR: 1.19, crossFoot: 22.6, crossTop: 24.7, crossArm: 23.85 };
export const CORE_R = 3.9, BUTT_R = 6.55, CORNICE_R = 4.8, ATTIC_R = 3.95, CONE_R = 3.2;

function lantern(s: Scene): void {
  const { ctx, cam, sun } = s;
  const z0 = PLATFORM;
  if (offscreen(s, project(cam, 0, 0, z0 - 2)[1], project(cam, 0, 0, z0 + LANT.crossTop + 1)[1])) return;
  const P = (x: number, y: number, h: number) => project(cam, x, y, z0 + h);
  const oct = (k: number, r: number, h: number) => P(...corner(k, r), h);
  const seen = (k: number, r: number, h: number, below = false) => {
    const nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
    const c = corner(k, r);
    return (EYE[0] - c[0]) * nh[0] + (EYE[1] - c[1]) * nh[1] > 0 && (!below || EYE[2] < z0 + h);
  };
  const faceN = (k: number, slope = 0): V3 => [Math.cos(faceAngle(k)) * Math.cos(slope), Math.sin(faceAngle(k)) * Math.cos(slope), Math.sin(slope)];
  const faceTone = (k: number, base: RGB, kk = 1) => tone(base, Math.cos(faceAngle(k)), Math.sin(faceAngle(k)), 0, sun, kk);
  /** An eight-sided band in blocks: each visible side from (r0, h0) up to (r1, h1). */
  const band = (r0: number, h0: number, r1: number, h1: number, base: RGB, seed: number, o: Parameters<typeof blocks>[7] & { na?: number; nb?: number; edge?: number } = {}) => {
    const slope = Math.atan2(r0 - r1, h1 - h0);
    for (const k of facesBackToFront(cam, r0)) {
      if (!seen(k, Math.max(r0, r1), 0)) continue;
      const a = oct(k, r0, h0), b = oct(k + 1, r0, h0), c = oct(k + 1, r1, h1), d = oct(k, r1, h1);
      const at = (u: number, v: number): P2 => {
        const l: P2 = [a[0] + (d[0] - a[0]) * v, a[1] + (d[1] - a[1]) * v], r: P2 = [b[0] + (c[0] - b[0]) * v, b[1] + (c[1] - b[1]) * v];
        return [l[0] + (r[0] - l[0]) * u, l[1] + (r[1] - l[1]) * u];
      };
      blocks(s, at, o.na ?? 3, o.nb ?? 1, base, faceN(k, slope), seed + k * 3.3, o);
      if (o.edge !== 0) {
        quad(ctx, a, b, c, d);
        ink(s, o.edge ?? 0.55, 0.8);
      }
    }
  };
  /** The underside of an eight-sided shelf, seen from below. */
  const soffit = (rIn: number, rOut: number, h: number, base: RGB) => {
    for (const k of facesBackToFront(cam, rOut)) {
      if (!seen(k, rOut, h, true)) continue;
      fillQ(s, oct(k, rIn, h), oct(k + 1, rIn, h), oct(k + 1, rOut, h), oct(k, rOut, h), tone(base, Math.cos(faceAngle(k)) * 0.3, Math.sin(faceAngle(k)) * 0.3, -0.9, sun, 1.0));
    }
  };
  /** A spiral on a plane, about a centre, from radius r down to nothing over `turns`. */
  const spiral = (at: (r: number, h: number) => P2, cr: number, ch: number, rad: number, turns: number, dirSign: number, start: number) => {
    ctx.beginPath();
    const n = Math.ceil(turns * 26);
    for (let i = 0; i <= n; i++) {
      const q = i / n, an = start + dirSign * q * turns * 2 * Math.PI, rr = rad * (1 - q * 0.86);
      const p = at(cr + Math.cos(an) * rr, ch + Math.sin(an) * rr);
      if (i) ctx.lineTo(p[0], p[1]);
      else ctx.moveTo(p[0], p[1]);
    }
  };

  // the platform the ribs run into: a wide band of marble (frame -004 has it), and the gallery's edge
  band(PLATFORM_R + 0.2, -1.9, PLATFORM_R + 0.2, -0.25, MARBLE, 30, { na: 6, nb: 2, stain: 0.75, bond: true });
  band(PLATFORM_R + 0.2, -0.25, PLATFORM_R + 0.45, 0.1, MARBLE, 31, { na: 5, stain: 0.5, k: 1.05 });

  // the eight buttresses, far ones first, with the core between the far and the near
  const butt = (k: number) => {
    const a = cornerAngle(k);
    const rad: P2 = [Math.cos(a), Math.sin(a)], tan: P2 = [-Math.sin(a), Math.cos(a)];
    const half = 0.34;
    const at3 = (r: number, h: number, w: number) => P(rad[0] * r + tan[0] * w, rad[1] * r + tan[1] * w, h);
    // the fin's profile: up its outer pier, over the pier's cap, a small scroll, then the long hollow sweep up to
    // the large scroll that lies against the core
    const prof: P2[] = [[BUTT_R, 0], [BUTT_R, 3.45], [BUTT_R + 0.22, 3.55], [BUTT_R + 0.22, 4.0], [BUTT_R, 4.1]];
    for (let i = 0; i <= 10; i++) {
      const an = (-20 + i * 20) * RAD;
      prof.push([BUTT_R - 0.62 + Math.cos(an) * 0.56, 4.62 + Math.sin(an) * 0.56]);
    }
    for (let i = 1; i <= 8; i++) {
      const q = i / 8;
      prof.push([BUTT_R - 1.2 - (BUTT_R - 1.2 - CORE_R - 1.25) * q, 4.55 + 1.75 * q ** 1.9]);
    }
    for (let i = 0; i <= 9; i++) {
      const an = (-60 + i * 22) * RAD;
      prof.push([CORE_R + 0.72 + Math.cos(an) * 0.68, 6.9 + Math.sin(an) * 0.68]);
    }
    prof.push([CORE_R, 7.2], [CORE_R, 0]);
    for (const side of [-1, 1]) {
      const n: P2 = [tan[0] * side, tan[1] * side];
      const c = [rad[0] * 4.8 + n[0] * half, rad[1] * 4.8 + n[1] * half];
      if ((EYE[0] - c[0]) * n[0] + (EYE[1] - c[1]) * n[1] <= 0) continue;
      const at = (r: number, h: number) => at3(r, h, side * half);
      const f = light(n[0], n[1], 0, sun);
      ctx.beginPath();
      prof.forEach(([r, h], i) => {
        const p = at(r, h);
        if (i) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      });
      ctx.closePath();
      ctx.fillStyle = css(mix(MARBLE, STAIN, 0.12), f, 0.98);
      ctx.fill();
      if (s.detail) {
        // stain down the fin from the scrolls, in flat runs
        ctx.save();
        ctx.clip();
        for (let i = 0; i < 7; i++) {
          const r = CORE_R + 0.3 + (BUTT_R - CORE_R) * hash(k * 7 + side, i, 2), w = 0.1 + 0.2 * hash(k, i, 3), top = 3 + 4 * hash(k + side, i, 4), len = 1.2 + 2.6 * hash(k, i, 5);
          quad(ctx, at(r, top), at(r + w, top), at(r + w * 0.6, top - len), at(r + w * 0.2, top - len));
          ctx.fillStyle = css(STAIN, f, 0.98);
          ctx.globalAlpha = 0.5;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        // the pier's cap and the courses of the pier
        ctx.beginPath();
        for (const h of [0.9, 1.8, 2.7, 3.45, 4.0]) {
          const p = at(BUTT_R - (h > 3 ? 1.25 : 0.95), h), q = at(BUTT_R + (h > 3.4 ? 0.22 : 0), h);
          ctx.moveTo(p[0], p[1]);
          ctx.lineTo(q[0], q[1]);
        }
        ink(s, 0.3, 0.6);
        ctx.restore();
      }
      ctx.beginPath();
      prof.forEach(([r, h], i) => {
        const p = at(r, h);
        if (i) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      });
      ctx.closePath();
      ink(s, 0.62, 0.9);
      // the way through it, round-headed
      const d0 = CORE_R + 0.5, d1 = BUTT_R - 1.25;
      ctx.beginPath();
      const q0 = at(d0, 0), q1 = at(d0, 2.3);
      ctx.moveTo(q0[0], q0[1]);
      ctx.lineTo(q1[0], q1[1]);
      for (let i = 1; i <= 12; i++) {
        const an = Math.PI - (i / 12) * Math.PI;
        const p = at((d0 + d1) / 2 + (Math.cos(an) * (d1 - d0)) / 2, 2.3 + (Math.sin(an) * (d1 - d0)) / 2);
        ctx.lineTo(p[0], p[1]);
      }
      const q3 = at(d1, 0);
      ctx.lineTo(q3[0], q3[1]);
      ctx.closePath();
      ctx.fillStyle = css([70, 76, 92]);
      ctx.fill();
      ink(s, 0.55, 0.8);
      if (s.detail) {
        // the opening's moulding, and the two scrolls
        ctx.beginPath();
        const m0 = at(d0 - 0.2, 0), m1 = at(d0 - 0.2, 2.3);
        ctx.moveTo(m0[0], m0[1]);
        ctx.lineTo(m1[0], m1[1]);
        for (let i = 1; i <= 12; i++) {
          const an = Math.PI - (i / 12) * Math.PI;
          const p = at((d0 + d1) / 2 + Math.cos(an) * ((d1 - d0) / 2 + 0.2), 2.3 + Math.sin(an) * ((d1 - d0) / 2 + 0.2));
          ctx.lineTo(p[0], p[1]);
        }
        const m3 = at(d1 + 0.2, 0);
        ctx.lineTo(m3[0], m3[1]);
        ink(s, 0.35, 0.6);
        spiral(at, BUTT_R - 0.62, 4.62, 0.5, 2.1, 1, -0.4);
        ink(s, 0.55, 0.8);
        spiral(at, CORE_R + 0.72, 6.9, 0.62, 2.3, -1, Math.PI * 1.3);
        ink(s, 0.55, 0.8);
        for (const [cr, ch] of [[BUTT_R - 0.62, 4.62], [CORE_R + 0.72, 6.9]] as const) {
          const e = at(cr, ch), e1 = at(cr, ch + 0.1);
          ctx.beginPath();
          ctx.arc(e[0], e[1], Math.max(0.8, Math.abs(e1[1] - e[1])), 0, 2 * Math.PI);
          ctx.fillStyle = `${INK}0.6)`;
          ctx.fill();
        }
      }
    }
    // its outer end: a pier with a shell-headed niche, a cap over it
    if ((EYE[0] - rad[0] * BUTT_R) * rad[0] + (EYE[1] - rad[1] * BUTT_R) * rad[1] > 0) {
      blocks(s, (u, v) => at3(BUTT_R, v * 3.45, (u - 0.5) * 2 * half), 1, 4, MARBLE, [rad[0], rad[1], 0], 40 + k, { stain: 0.5 });
      const c0 = at3(BUTT_R + 0.22, 3.55, -half - 0.12), c1 = at3(BUTT_R + 0.22, 3.55, half + 0.12), c2 = at3(BUTT_R + 0.22, 4.0, half + 0.12), c3 = at3(BUTT_R + 0.22, 4.0, -half - 0.12);
      const a3 = at3(BUTT_R, 3.45, -half), a2 = at3(BUTT_R, 3.45, half);
      fillQ(s, a3, a2, c1, c0, tone(MARBLE, rad[0] * 0.5, rad[1] * 0.5, -0.8, sun));
      fillQ(s, c0, c1, c2, c3, tone(MARBLE, rad[0], rad[1], 0, sun, 1.04));
      quad(ctx, at3(BUTT_R, 0, -half), at3(BUTT_R, 0, half), a2, a3);
      ink(s, 0.6, 0.9);
      quad(ctx, c0, c1, c2, c3);
      ink(s, 0.55, 0.8);
      if (s.detail) {
        ctx.beginPath();
        const n0 = at3(BUTT_R, 0.45, -half * 0.6), n1 = at3(BUTT_R, 2.1, -half * 0.6), n2 = at3(BUTT_R, 2.1, half * 0.6), n3 = at3(BUTT_R, 0.45, half * 0.6), nm = at3(BUTT_R, 3.0, 0);
        ctx.moveTo(n0[0], n0[1]);
        ctx.lineTo(n1[0], n1[1]);
        ctx.quadraticCurveTo(nm[0], nm[1], n2[0], n2[1]);
        ctx.lineTo(n3[0], n3[1]);
        ctx.closePath();
        ctx.fillStyle = tone(STONE, rad[0] * 0.4, rad[1] * 0.4, -0.5, sun, 0.92);
        ctx.fill();
        ink(s, 0.5, 0.7);
      }
    }
  };
  const corners = [...Array(8).keys()].sort((a, b) => depthOf(cam, ...corner(b, 5)) - depthOf(cam, ...corner(a, 5)));
  const farButts = corners.filter((k) => depthOf(cam, ...corner(k, 5)) > RANGE);
  const nearButts = corners.filter((k) => depthOf(cam, ...corner(k, 5)) <= RANGE);
  farButts.forEach(butt);

  // the core: eight sides, a tall round-headed window in each, a pilaster at each corner
  const W = 2 * CORE_R * S8;
  for (const k of facesBackToFront(cam, CORE_R)) {
    if (!seen(k, CORE_R, 0)) continue;
    const A = corner(k, CORE_R), B = corner(k + 1, CORE_R);
    const th: P2 = [(B[0] - A[0]) / W, (B[1] - A[1]) / W], nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
    const fp = (u: number, h: number, out = 0) => P(A[0] + th[0] * u + nh[0] * out, A[1] + th[1] * u + nh[1] * out, h);
    blocks(s, (u, v) => fp(u * W, v * LANT.core), 3, 13, MARBLE, [nh[0], nh[1], 0], 50 + k, { stain: 0.6, bond: true });
    // the window: tall, round-headed, the glass a little way in and dark, its fine leading
    const wl = W * 0.27, wr = W * 0.73, wm = W / 2, rr = (wr - wl) / 2;
    const arch = (l: number, r: number, sill: number, spring: number, out: number) => {
      ctx.beginPath();
      const p0 = fp(l, sill, out), p1 = fp(l, spring, out);
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      for (let i = 1; i <= 14; i++) {
        const an = Math.PI - (i / 14) * Math.PI;
        const p = fp((l + r) / 2 + (Math.cos(an) * (r - l)) / 2, spring + (Math.sin(an) * (r - l)) / 2, out);
        ctx.lineTo(p[0], p[1]);
      }
      const p3 = fp(r, sill, out);
      ctx.lineTo(p3[0], p3[1]);
      ctx.closePath();
    };
    arch(wl - 0.22, wr + 0.22, LANT.sill - 0.15, LANT.spring, 0.06);
    ctx.fillStyle = faceTone(k, MARBLE, 1.05);
    ctx.fill();
    ink(s, 0.5, 0.7);
    arch(wl, wr, LANT.sill, LANT.spring, 0);
    ctx.fillStyle = faceTone(k, STONE, 0.6);
    ctx.fill();
    arch(wl + 0.06, wr - 0.06, LANT.sill, LANT.spring, -0.35);
    ctx.fillStyle = css(GLASS);
    ctx.fill();
    ink(s, 0.65, 0.9);
    if (s.detail) {
      ctx.save();
      ctx.clip();
      ctx.beginPath();
      for (let h = LANT.sill + 0.42; h < LANT.spring + rr; h += 0.42) {
        const a = fp(wl, h, -0.35), b = fp(wr, h, -0.35);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
      for (const u of [wm - rr * 0.34, wm + rr * 0.34]) {
        const a = fp(u, LANT.sill, -0.35), b = fp(u, LANT.spring + rr, -0.35);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.strokeStyle = 'rgba(150,168,184,0.3)';
      ctx.lineWidth = s.line * 0.55;
      ctx.stroke();
      ctx.restore();
    }
    // corner pilasters with their capitals: a tone lighter than the wall, the capital carved (three small leaves)
    for (const [u0, u1, sd] of [[-0.06, W * 0.17, 0], [W * 0.83, W + 0.06, 1]] as const) {
      blocks(s, (u, v) => fp(u0 + (u1 - u0) * u, v * LANT.arch, 0.18), 1, 9, MARBLE, [nh[0], nh[1], 0], 60 + k * 2 + sd, { stain: 0.5, k: 1.05 });
      fillQ(s, fp(u0 - 0.04, LANT.arch, 0.24), fp(u1 + 0.04, LANT.arch, 0.24), fp(u1 + 0.14, LANT.cap, 0.32), fp(u0 - 0.14, LANT.cap, 0.32), faceTone(k, mix(STONE, MARBLE, 0.4), 1.02));
      if (s.detail) {
        quad(ctx, fp(u0, 0, 0.18), fp(u1, 0, 0.18), fp(u1, LANT.arch, 0.18), fp(u0, LANT.arch, 0.18));
        ink(s, 0.45, 0.7);
        quad(ctx, fp(u0 - 0.04, LANT.arch, 0.24), fp(u1 + 0.04, LANT.arch, 0.24), fp(u1 + 0.14, LANT.cap, 0.32), fp(u0 - 0.14, LANT.cap, 0.32));
        ink(s, 0.5, 0.7);
        ctx.beginPath();
        for (let i = 1; i < 4; i++) {
          const u = u0 + ((u1 - u0) * i) / 4;
          const a = fp(u, LANT.arch + 0.08, 0.25), b = fp(u + (i - 2) * 0.06, LANT.cap - 0.1, 0.31);
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
        }
        const a = fp(u0, LANT.arch - 0.25, 0.18), b = fp(u1, LANT.arch - 0.25, 0.18);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ink(s, 0.35, 0.55);
      }
    }
    quad(ctx, fp(0, 0), fp(W, 0), fp(W, LANT.core), fp(0, LANT.core));
    ink(s, 0.5, 0.8);
  }
  nearButts.forEach(butt);

  // the entablature: architrave and frieze, then the cornice standing well out, its underside in shade
  band(CORE_R + 0.28, LANT.cap, CORE_R + 0.28, LANT.cap + 0.5, MARBLE, 70, { na: 3, stain: 0.4, k: 1.03 });
  band(CORE_R + 0.2, LANT.cap + 0.5, CORE_R + 0.2, LANT.core, MARBLE, 71, { na: 4, stain: 0.7 });
  soffit(CORE_R + 0.2, CORNICE_R, LANT.core, MARBLE);
  band(CORNICE_R, LANT.core, CORNICE_R + 0.22, LANT.core + 0.42, MARBLE, 72, { na: 5, stain: 0.4, k: 1.02 });
  band(CORNICE_R + 0.22, LANT.core + 0.42, CORNICE_R + 0.22, LANT.corniceTop, MARBLE, 73, { na: 5, stain: 0.45, k: 1.06 });
  // the finials: turned, a ball on each (drawn about their own upright: shade side, body, lit side)
  const turned = (x: number, y: number, h: number, prof: P2[], base: RGB, lineA = 0.55) => {
    const b0 = P(x, y, h), up = P(x, y, h + 1);
    const m = Math.abs(b0[1] - up[1]);
    const sunR = sun[0] * cam.rt[0] + sun[1] * cam.rt[1];
    const shape = (k0: number, k1: number) => {
      ctx.beginPath();
      prof.forEach(([r, hh], i) => (i ? ctx.lineTo(b0[0] + r * k1 * m, b0[1] - hh * m) : ctx.moveTo(b0[0] + r * k1 * m, b0[1] - hh * m)));
      for (let i = prof.length - 1; i >= 0; i--) ctx.lineTo(b0[0] + prof[i][0] * k0 * m, b0[1] - prof[i][1] * m);
      ctx.closePath();
    };
    shape(-1, 1);
    ctx.fillStyle = tone(base, cam.rt[0] * 0.2 - cam.fw[0] * 0.8, cam.rt[1] * 0.2 - cam.fw[1] * 0.8, 0.3, sun);
    ctx.fill();
    const sg = sunR >= 0 ? 1 : -1;
    shape(-sg, -sg * 0.35);
    ctx.fillStyle = tone(mix(base, STAIN, 0.3), -sun[0], -sun[1], 0, sun);
    ctx.fill();
    shape(sg * 0.45, sg);
    ctx.fillStyle = tone(base, sun[0], sun[1], 0.2, sun, 1.02);
    ctx.fill();
    shape(-1, 1);
    ink(s, lineA, 0.8);
  };
  const FINIAL: P2[] = [[0.33, 0], [0.33, 0.6], [0.15, 0.7], [0.15, 0.84], [0.27, 0.98], [0.32, 1.2], [0.26, 1.48], [0.13, 1.72], [0.11, 1.82], [0.23, 1.88], [0.23, 1.98], [0.11, 2.04], [0.11, 2.16], [0.2, 2.26], [0.27, 2.46], [0.2, 2.68], [0.08, 2.8], [0.05, 2.96], [0, 3.02]];
  const finial = (k: number) => {
    const c = corner(k, CORNICE_R - 0.25);
    turned(c[0], c[1], LANT.corniceTop, FINIAL, MARBLE);
  };
  farButts.forEach(finial);
  // the attic: a shell-headed niche in each side
  band(ATTIC_R, LANT.corniceTop, ATTIC_R, LANT.attic - 0.28, MARBLE, 74, { na: 3, nb: 4, stain: 0.6, bond: true });
  const WA = 2 * ATTIC_R * S8;
  for (const k of facesBackToFront(cam, ATTIC_R)) {
    if (!seen(k, ATTIC_R, 0)) continue;
    const A = corner(k, ATTIC_R), B = corner(k + 1, ATTIC_R);
    const th: P2 = [(B[0] - A[0]) / WA, (B[1] - A[1]) / WA], nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
    const fp = (u: number, h: number, out = 0) => P(A[0] + th[0] * u + nh[0] * out, A[1] + th[1] * u + nh[1] * out, h);
    const l = WA * 0.22, r = WA * 0.78, rr = (r - l) / 2, sp = LANT.corniceTop + 0.95;
    const niche = (inset: number, out: number) => {
      ctx.beginPath();
      const p0 = fp(l + inset, LANT.corniceTop + 0.2 + inset, out), p1 = fp(l + inset, sp, out);
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      for (let i = 1; i <= 12; i++) {
        const an = Math.PI - (i / 12) * Math.PI;
        const p = fp(WA / 2 + Math.cos(an) * (rr - inset), sp + Math.sin(an) * (rr - inset), out);
        ctx.lineTo(p[0], p[1]);
      }
      const p3 = fp(r - inset, LANT.corniceTop + 0.2 + inset, out);
      ctx.lineTo(p3[0], p3[1]);
      ctx.closePath();
    };
    niche(-0.14, 0.05);
    ctx.fillStyle = faceTone(k, MARBLE, 1.05);
    ctx.fill();
    ink(s, 0.5, 0.7);
    niche(0, 0);
    ctx.fillStyle = tone(STONE, nh[0] * 0.4, nh[1] * 0.4, -0.4, sun, 0.86);
    ctx.fill();
    ink(s, 0.55, 0.8);
    if (s.detail) {
      // the shell's flutes, and the lit side of the hollow
      const c = fp(WA / 2, sp - 0.05);
      ctx.beginPath();
      for (let i = 1; i < 8; i++) {
        const an = Math.PI - (i / 8) * Math.PI;
        const e = fp(WA / 2 + Math.cos(an) * rr, sp + Math.sin(an) * rr);
        ctx.moveTo(c[0], c[1]);
        ctx.lineTo(e[0], e[1]);
      }
      const a = fp(l, sp), b = fp(r, sp);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ink(s, 0.35, 0.55);
    }
  }
  band(ATTIC_R + 0.16, LANT.attic - 0.28, ATTIC_R + 0.16, LANT.attic, MARBLE, 75, { na: 3, stain: 0.4, k: 1.05 });
  // the cone, eight-sided: slabs of marble, weathered darkest toward its top, a roll up each corner
  const coneSlope = Math.atan2(CONE_R - 0.5, LANT.cone - LANT.attic);
  for (const k of facesBackToFront(cam, CONE_R)) {
    const n = faceN(k, coneSlope);
    const c = corner(k, CONE_R * 0.6);
    if (!sees([c[0], c[1], z0 + 16], n)) continue;
    const a = oct(k, CONE_R, LANT.attic), b = oct(k + 1, CONE_R, LANT.attic), cc = oct(k + 1, 0.5, LANT.cone), d = oct(k, 0.5, LANT.cone);
    const at = (u: number, v: number): P2 => {
      const vv = 1 - (1 - v) ** 1.12;
      const l: P2 = [a[0] + (d[0] - a[0]) * vv, a[1] + (d[1] - a[1]) * vv], r: P2 = [b[0] + (cc[0] - b[0]) * vv, b[1] + (cc[1] - b[1]) * vv];
      return [l[0] + (r[0] - l[0]) * u, l[1] + (r[1] - l[1]) * u];
    };
    blocks(s, at, 2, 15, MARBLE, n, 80 + k, { stain: 1.0, vary: 0.1, bond: true, joint: 0.24 });
    if (s.detail) {
      // long runs of weather down the slabs
      ctx.beginPath();
      for (let i = 0; i < 7; i++) {
        const u = 0.08 + 0.84 * hash(k, i, 5), v0 = 0.25 + 0.7 * hash(k, i, 6), v1 = Math.max(0.03, v0 - 0.2 - 0.4 * hash(k, i, 7));
        const q0 = at(u, v0), q1 = at(u + (hash(k, i, 8) - 0.5) * 0.05, v1);
        ctx.moveTo(q0[0], q0[1]);
        ctx.lineTo(q1[0], q1[1]);
      }
      ctx.strokeStyle = css(STAIN, light(n[0], n[1], n[2], sun), 0.86);
      ctx.lineWidth = s.line * 1.6;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(d[0], d[1]);
    ctx.moveTo(b[0], b[1]);
    ctx.lineTo(cc[0], cc[1]);
    ctx.strokeStyle = tone(MARBLE, n[0], n[1], n[2], sun, 1.08);
    ctx.lineWidth = s.line * 2.6;
    ctx.stroke();
    ink(s, 0.55, 0.8);
  }
  nearButts.forEach(finial);
  // the collar, the gilt ball and the cross
  turned(0, 0, LANT.cone - 0.1, [[0.56, 0], [0.56, 0.12], [0.8, 0.2], [0.8, 0.32], [0.5, 0.45], [0.42, 0.62]], GILT);
  const bc = P(0, 0, LANT.ball), br = Math.abs(P(0, 0, LANT.ball + LANT.ballR)[1] - bc[1]);
  // the cross first (it stands behind the ball's top)
  const m1 = Math.abs(P(0, 0, 1)[1] - P(0, 0, 0)[1]);
  const top = P(0, 0, LANT.crossTop), foot = P(0, 0, LANT.crossFoot - 0.3), armY = P(0, 0, LANT.crossArm)[1];
  for (const [x, y, w, h] of [[top[0] - 0.12 * m1, top[1], 0.24 * m1, foot[1] - top[1]], [top[0] - 0.88 * m1, armY - 0.12 * m1, 1.76 * m1, 0.24 * m1]] as const) {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.fillStyle = tone(GILT, sun[0], sun[1], 0.2, sun, 0.94);
    ctx.fill();
    ink(s, 0.6, 0.8);
  }
  if (s.detail) {
    // the cross's lit edge
    ctx.beginPath();
    const sr = sun[0] * cam.rt[0] + sun[1] * cam.rt[1] >= 0 ? 1 : -1;
    ctx.rect(top[0] + sr * 0.05 * m1 - 0.035 * m1, top[1], 0.07 * m1, foot[1] - top[1]);
    ctx.rect(top[0] - 0.88 * m1, armY - 0.1 * m1, 1.76 * m1, 0.07 * m1);
    ctx.fillStyle = 'rgb(246,214,130)';
    ctx.fill();
  }
  // the ball in five flat tones, from its shade round to where the sun strikes it
  const sunR = sun[0] * cam.rt[0] + sun[1] * cam.rt[1], sunU = sun[2];
  ctx.beginPath();
  ctx.arc(bc[0], bc[1], br, 0, 2 * Math.PI);
  ctx.fillStyle = 'rgb(108,74,34)';
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (const [off, rad, col] of [[0.2, 1.0, 'rgb(150,104,40)'], [0.36, 0.9, 'rgb(190,140,52)'], [0.5, 0.72, 'rgb(216,170,70)'], [0.62, 0.44, 'rgb(240,206,112)'], [0.7, 0.2, 'rgb(255,240,188)']] as const) {
    ctx.beginPath();
    ctx.arc(bc[0] + sunR * br * off, bc[1] - sunU * br * off - br * 0.12 * off, br * rad, 0, 2 * Math.PI);
    ctx.fillStyle = col;
    ctx.fill();
  }
  if (s.detail) {
    // the seams of its copper sheets
    ctx.beginPath();
    for (const q of [-0.5, 0, 0.5]) ctx.ellipse(bc[0], bc[1], Math.abs(br * Math.sin(q * 1.9 + 0.5)), br, 0, 0, 2 * Math.PI);
    ctx.strokeStyle = 'rgba(70,44,16,0.3)';
    ctx.lineWidth = s.line * 0.6;
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(bc[0], bc[1], br, 0, 2 * Math.PI);
  ink(s, 0.7, 0.9);
}

/** The gallery's rail round the lantern's foot, the side toward the eye (drawn over the visitors standing at it). */
export function railing(s: Scene): void {
  const { ctx, cam } = s;
  const r = PLATFORM_R + 0.3;
  const bars = new Path2D(), rails = new Path2D();
  for (let k = 0; k < 8; k++) {
    const nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
    const A = corner(k, r), B = corner(k + 1, r);
    if ((EYE[0] - A[0]) * nh[0] + (EYE[1] - A[1]) * nh[1] <= 0) continue;
    for (const h of [0.12, 0.6, 1.15]) {
      const a = project(cam, A[0], A[1], PLATFORM + h), b = project(cam, B[0], B[1], PLATFORM + h);
      rails.moveTo(a[0], a[1]);
      rails.lineTo(b[0], b[1]);
    }
    const n = 22;
    for (let i = 0; i <= n; i++) {
      const x = A[0] + ((B[0] - A[0]) * i) / n, y = A[1] + ((B[1] - A[1]) * i) / n;
      const a = project(cam, x, y, PLATFORM), b = project(cam, x, y, PLATFORM + 1.15);
      (i % 11 === 0 ? rails : bars).moveTo(a[0], a[1]);
      (i % 11 === 0 ? rails : bars).lineTo(b[0], b[1]);
    }
  }
  ctx.strokeStyle = 'rgba(34,28,28,0.7)';
  ctx.lineWidth = s.line * 0.5;
  ctx.stroke(bars);
  ctx.strokeStyle = 'rgba(30,24,24,0.9)';
  ctx.lineWidth = s.line * 0.95;
  ctx.stroke(rails);
}

/** A place on the gallery: `a` round it (radians, from the axis), as a screen point and the px of one metre there. */
export function galleryPoint(cam: Cam, a: number): { x: number; y: number; m: number; near: boolean } {
  const r = PLATFORM_R - 0.35;
  const x = Math.cos(a) * r, y = Math.sin(a) * r;
  const p = project(cam, x, y, PLATFORM);
  const q = project(cam, x, y, PLATFORM + 1);
  return { x: p[0], y: p[1], m: p[1] - q[1], near: depthOf(cam, x, y) < RANGE - 0.4 };
}

/** The whole of it, back to front. */
export function drawDome(s: Scene): void {
  s.ctx.lineJoin = 'round';
  if (!s.noDrum) drum(s);
  fields(s);
  ribs(s);
  lantern(s);
  if (s.detail) railing(s);
}

/**
 * Where the sun falls on the dome and the drum, as a picture: each side that sees the eye, opaque by how squarely
 * the sun meets it (nothing where it is in shade). A cloud's shadow is drawn through this, so that it takes the sun
 * off the lit sides and leaves the shaded ones as they were.
 */
export function drawLit(ctx: CanvasRenderingContext2D, cam: Cam, sun: V3): void {
  for (const k of facesBackToFront(cam, 20)) {
    const fc = face(k);
    const N = 14;
    for (let i = 0; i < N; i++) {
      const t0 = (i / N) * TOP_T, t1 = ((i + 1) / N) * TOP_T, tm = (t0 + t1) / 2;
      const n = fc.normal(tm);
      if (!sees(fc.point(t0, 0), n)) continue;
      const lam = clamp((n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2]) * 1.5);
      const h0 = arcR(t0) * S8 + 0.6, h1 = arcR(t1) * S8 + 0.6;
      const pr = (t: number, u: number) => {
        const p = fc.point(t, u);
        return project(cam, p[0], p[1], p[2]);
      };
      quad(ctx, pr(t0, -h0), pr(t0, h0), pr(t1, h1), pr(t1, -h1));
      // clear first: a nearer side replaces what is behind it
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `rgba(0,0,0,${lam.toFixed(3)})`;
      ctx.fill();
    }
  }
  const L = 2 * R0 * S8;
  for (const k of facesBackToFront(cam, 25)) {
    const nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
    const A = corner(k, R0), B = corner(k + 1, R0);
    if ((EYE[0] - A[0]) * nh[0] + (EYE[1] - A[1]) * nh[1] <= 0) continue;
    const lam = clamp((nh[0] * sun[0] + nh[1] * sun[1]) * 1.5);
    quad(ctx, project(cam, A[0], A[1], DRUM_FOOT - 14), project(cam, B[0], B[1], DRUM_FOOT - 14), project(cam, B[0], B[1], SPRING + 0.3), project(cam, A[0], A[1], SPRING + 0.3));
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(0,0,0,${lam.toFixed(3)})`;
    ctx.fill();
  }
}

/** The box the dome takes on the screen (CSS px), from `zBottom` on the nearest side to the cross. */
export function domeBox(cam: Cam, zBottom: number): { left: number; top: number; right: number; bottom: number } {
  let l = Infinity, r = -Infinity, b = -Infinity;
  for (let k = 0; k < 8; k++) {
    for (const z of [zBottom, SPRING]) {
      const p = project(cam, ...corner(k, R0 + 1.6), z);
      l = Math.min(l, p[0]);
      r = Math.max(r, p[0]);
      b = Math.max(b, p[1]);
    }
  }
  const top = project(cam, 0, 0, PLATFORM + LANT.crossTop)[1];
  return { left: l - 6, top: top - 8, right: r + 6, bottom: b + 4 };
}
/** The dome's width on the screen at the springing, corner to corner (CSS px), for a focal length of 1. */
export function domeSpan(): number {
  const c = camera(1, 0, 0);
  let l = Infinity, r = -Infinity;
  for (let k = 0; k < 8; k++) {
    const p = project(c, ...corner(k, R0), SPRING);
    l = Math.min(l, p[0]);
    r = Math.max(r, p[0]);
  }
  return r - l;
}
/** How far below the eye's level the foot of the nearest round window stands, for a focal length of 1. */
export function oculusFoot(): number {
  const c = camera(1, 0, 0);
  let b = -Infinity;
  for (let k = 0; k < 8; k++) {
    const m: P2 = [Math.cos(faceAngle(k)) * R0 * C8, Math.sin(faceAngle(k)) * R0 * C8];
    b = Math.max(b, project(c, m[0], m[1], DRUM_FOOT + 0.5 + (DRUM - 3.9) / 2 - 3.8)[1]);
  }
  return b;
}
export const LANTERN_TOP = PLATFORM + LANT.crossTop;
export const LANTERN_PARTS = LANT;
