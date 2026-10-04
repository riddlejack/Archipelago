// The Duomo, Florence: the dome, its drum and its lantern as a set of measured points seen from the top of Giotto's
// bell tower, and the drawing of them in flat tone and fine line. Used by _duomo.ts (the passage into the Florence
// section and the band between its rows). Sources, what is estimated and the house rules are in _duomo.ts's header.
//
// Everything here is a point in metres (x along the nave's axis toward the apse, bearing 91.3°; y to the left of it,
// bearing 1.3°; z up from the pavement; the origin under the dome's centre) put through one projection from the
// eye's place on the tower. The projection keeps uprights upright (a view camera's rising front), as an
// architectural drawing does.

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
const R0 = 54.8 / 2;
/** The dome springs "a circa 55 metri dal suolo"; the drum under it "misura 13 metri". */
export const SPRING = 55;
const DRUM = 13;
/** The outer corner profile is "un sesto di quarto acuto": an arc whose radius is three quarters of the span. */
const ARC_R = 0.75 * 54.8;
const ARC_OFF = ARC_R - R0;
/** The tower: 84.7 m (277.9 ft), 14.45 m square. */
export const TOWER_H = 84.7;

// --- estimated (read off frames -004 and -006 against the cited figures) --------------------------------------------
/** The lantern's platform: where the corner arc has come in to 7.4 m, 35.3 m above the springing (90.3 m). With the
 *  lantern's parts below it tops out at 114.8 m against the cited 114.5 m. */
const PLATFORM_R = 7.4;
const TOP_T = Math.acos((PLATFORM_R + ARC_OFF) / ARC_R);
export const PLATFORM = SPRING + ARC_R * Math.sin(TOP_T);
/** The eye: on the terrace's east side, 1.7 m under the tower's cited top. */
export const EYE: V3 = [-93.8, -31.9, TOWER_H - 1.7];

const C8 = Math.cos(22.5 * RAD);
/** Corner k of the octagon stands at this angle (from the axis, counter-clockwise seen from above): face k runs from
 *  corner k to corner k+1 and looks toward 180° + 45k: 0 the nave's side (west), 1 south-west, 2 south, and round. */
const cornerAngle = (k: number) => (157.5 + 45 * k) * RAD;
const faceAngle = (k: number) => (180 + 45 * k) * RAD;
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
// Sampled from the frames (the tile from -003 and -006, the marble and the drum's stone from -006, the gilt ball and
// the lantern's weathered white from -004), then set a little lighter than the photographs' deep exposure.
const TILE: RGB = [196, 96, 48];
const MARBLE: RGB = [240, 232, 214];
const GREEN: RGB = [58, 82, 68];
const PINK: RGB = [206, 148, 128];
const STONE: RGB = [206, 176, 132];
const BROWN: RGB = [160, 118, 74];
const GLASS: RGB = [44, 56, 68];
const GILT: RGB = [204, 158, 62];
const INK = 'rgba(46,30,24,';

/** A flat tone: the surface's own colour in warm low sun on the side turned to it, in the sky's cool light elsewhere. */
function tone(base: RGB, nx: number, ny: number, nz: number, sun: V3, k = 1): string {
  const lam = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]);
  const amb = 0.43 + 0.09 * nz;
  const r = base[0] * (amb * 0.84 + lam * 0.8) * k;
  const g = base[1] * (amb * 0.92 + lam * 0.7) * k;
  const b = base[2] * (amb * 1.12 + lam * 0.5) * k;
  return `rgb(${Math.min(255, r) | 0},${Math.min(255, g) | 0},${Math.min(255, b) | 0})`;
}
const hash = (a: number, b: number, c = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

export interface Scene {
  ctx: CanvasRenderingContext2D;
  cam: Cam;
  sun: V3;
  /** False: the flat tones alone (the stage before the detail arrives). */
  detail: boolean;
  /** Line weight, CSS px (finer on the wide view, a little heavier near). */
  line: number;
}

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

// --- the dome --------------------------------------------------------------------------------------------------------

/** The corner arc at angle t along it (0 at the springing): its distance from the axis and its height. */
const arcR = (t: number) => ARC_R * Math.cos(t) - ARC_OFF;
const arcZ = (t: number) => SPRING + ARC_R * Math.sin(t);
const corner = (k: number, r: number): P2 => [r * Math.cos(cornerAngle(k)), r * Math.sin(cornerAngle(k))];

/** The eight ribs as lines, each from the springing to where it has risen by `grow` (0 to 1), all eight, the far
 *  ones seen through: the first thing drawn, converging on the lantern's foot. */
export function ribLines(s: Scene, grow: number): void {
  const { ctx, cam } = s;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const tEnd = Math.acos(ARC_OFF / ARC_R); // the arcs carried on to meet at one point over the axis
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < 8; k++) {
      const far = depthOf(cam, ...corner(k, R0)) > RANGE + 2;
      ctx.beginPath();
      const n = 48;
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * tEnd * grow;
        const [x, y] = corner(k, Math.max(0, arcR(t)));
        const p = project(cam, x, y, arcZ(t));
        if (i) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      }
      if (pass === 0) {
        ctx.strokeStyle = `${INK}${far ? 0.3 : 0.75})`;
        ctx.lineWidth = far ? 2.2 : 4.4;
      } else {
        ctx.strokeStyle = far ? 'rgba(246,240,226,0.8)' : 'rgb(248,243,230)';
        ctx.lineWidth = far ? 1.2 : 2.8;
      }
      ctx.stroke();
    }
  }
  // the springing as one line round the eight sides
  ctx.beginPath();
  for (let k = 0; k <= 8; k++) {
    const p = project(cam, ...corner(k % 8, R0), SPRING);
    if (k) ctx.lineTo(p[0], p[1]);
    else ctx.moveTo(p[0], p[1]);
  }
  ctx.strokeStyle = `${INK}0.55)`;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function fields(s: Scene): void {
  const { ctx, cam, sun } = s;
  const order = [...Array(8).keys()].sort((a, b) => {
    const da = depthOf(cam, Math.cos(faceAngle(a)) * 20, Math.sin(faceAngle(a)) * 20);
    const db = depthOf(cam, Math.cos(faceAngle(b)) * 20, Math.sin(faceAngle(b)) * 20);
    return db - da;
  });
  const courseH = s.detail ? 0.31 : 2.6;
  const N = Math.round((TOP_T * ARC_R) / courseH);
  for (const k of order) {
    const nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
    const a0 = corner(k, 1), b0 = corner(k + 1, 1);
    const tx = b0[0] - a0[0], ty = b0[1] - a0[1];
    const tl = Math.hypot(tx, ty);
    const th: P2 = [tx / tl, ty / tl];
    // which rib's shadow lies on this field: the one at the end nearer the sun
    const along = sun[0] * th[0] + sun[1] * th[1];
    const variants: Path2D[] = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    const joints = new Path2D();
    const courses = new Path2D();
    const shadow = new Path2D();
    let shadowOpen = false;
    let any = false;
    for (let i = 0; i < N; i++) {
      const t0 = (i / N) * TOP_T, t1 = ((i + 1) / N) * TOP_T, tm = (t0 + t1) / 2;
      // the field's own normal at this course
      const nl = Math.hypot(Math.cos(tm), C8 * Math.sin(tm));
      const nx = (nh[0] * Math.cos(tm)) / nl, ny = (nh[1] * Math.cos(tm)) / nl, nz = (C8 * Math.sin(tm)) / nl;
      const r0 = arcR(t0), r1 = arcR(t1), z0 = arcZ(t0), z1 = arcZ(t1);
      const A0 = corner(k, r0), B0 = corner(k + 1, r0), A1 = corner(k, r1), B1 = corner(k + 1, r1);
      const mx = (A0[0] + B0[0]) / 2, my = (A0[1] + B0[1]) / 2;
      if ((EYE[0] - mx) * nx + (EYE[1] - my) * ny + (EYE[2] - z0) * nz <= 0) continue;
      any = true;
      const pa0 = project(cam, A0[0], A0[1], z0), pb0 = project(cam, B0[0], B0[1], z0);
      const pa1 = project(cam, A1[0], A1[1], z1), pb1 = project(cam, B1[0], B1[1], z1);
      // each course its own slight tone
      const vary = s.detail ? 0.95 + 0.1 * hash(k, i, 3) : 1;
      fillQ(s, pa0, pb0, pb1, pa1, tone(TILE, nx, ny, nz, sun, vary));
      // the rib's shadow, where the sun reaches the field at all
      const facing = nx * sun[0] + ny * sun[1] + nz * sun[2];
      if (facing > 0.02 && Math.abs(along) > 0.05) {
        const w0 = Math.min(0.34 * 2 * r0 * Math.sin(22.5 * RAD), 1.2 - 0.42 * (t0 / TOP_T) + (0.9 * Math.abs(along)) / Math.max(0.2, facing));
        const from = along > 0 ? B0 : A0, from1 = along > 0 ? B1 : A1, sgn = along > 0 ? -1 : 1;
        const q0 = project(cam, from[0] + th[0] * sgn * w0, from[1] + th[1] * sgn * w0, z0);
        const q1 = project(cam, from1[0] + th[0] * sgn * w0, from1[1] + th[1] * sgn * w0, z1);
        const e0 = along > 0 ? pb0 : pa0, e1 = along > 0 ? pb1 : pa1;
        shadow.moveTo(e0[0], e0[1]);
        shadow.lineTo(q0[0], q0[1]);
        shadow.lineTo(q1[0], q1[1]);
        shadow.lineTo(e1[0], e1[1]);
        shadow.closePath();
        shadowOpen = true;
      }
      if (!s.detail) continue;
      courses.moveTo(pa0[0], pa0[1]);
      courses.lineTo(pb0[0], pb0[1]);
      // the tiles of this course: every one a quad, some a shade off their neighbours, some weathered dark
      const len = 2 * r0 * Math.sin(22.5 * RAD);
      const n = Math.max(3, Math.round(len / 0.44));
      const off = i % 2 ? 0.5 : 0;
      let prev0 = pa0, prev1 = pa1;
      for (let j = 0; j <= n; j++) {
        const u = Math.min(1, (j + 1 - off) / n);
        const c0: P2 = [pa0[0] + (pb0[0] - pa0[0]) * u, pa0[1] + (pb0[1] - pa0[1]) * u];
        const c1: P2 = [pa1[0] + (pb1[0] - pa1[0]) * u, pa1[1] + (pb1[1] - pa1[1]) * u];
        const h = hash(k * 31 + i, j, 7);
        // weathering gathers in patches: a slow field over the tiles, as frame -004 has it
        const pu = j / n, pv = i / N;
        const patch = 0.5 + 0.28 * Math.sin(pu * 9 + k * 2.3 + 2.4 * Math.sin(pv * 11 + k)) + 0.22 * Math.sin(pv * 23 + pu * 5 + k * 1.7) - 0.25 * pv;
        const v = h < 0.14 ? 0 : h < 0.26 ? 1 : h < 0.26 + Math.max(0, patch - 0.42) * 1.1 ? 2 : h > 0.975 ? 3 : -1;
        if (v >= 0) {
          const p = variants[v];
          p.moveTo(prev0[0], prev0[1]);
          p.lineTo(c0[0], c0[1]);
          p.lineTo(c1[0], c1[1]);
          p.lineTo(prev1[0], prev1[1]);
          p.closePath();
        }
        if (u < 1) {
          joints.moveTo(c0[0], c0[1]);
          joints.lineTo(c1[0], c1[1]);
        }
        prev0 = c0;
        prev1 = c1;
        if (u >= 1) break;
      }
    }
    if (!any) continue;
    if (s.detail) {
      ctx.fillStyle = 'rgba(255,196,130,0.15)';
      ctx.fill(variants[0]);
      ctx.fillStyle = 'rgba(92,30,12,0.15)';
      ctx.fill(variants[1]);
      ctx.fillStyle = 'rgba(70,40,24,0.3)';
      ctx.fill(variants[2]);
      ctx.fillStyle = 'rgba(52,50,30,0.5)';
      ctx.fill(variants[3]);
      ctx.strokeStyle = 'rgba(70,24,10,0.22)';
      ctx.lineWidth = s.line * 0.5;
      ctx.stroke(joints);
      ctx.strokeStyle = 'rgba(64,22,10,0.4)';
      ctx.lineWidth = s.line * 0.6;
      ctx.stroke(courses);
    }
    if (shadowOpen) {
      ctx.fillStyle = 'rgba(52,20,24,0.46)';
      ctx.fill(shadow);
    }
    if (s.detail) openings(s, k, nh, th);
  }
}

/** The small round openings in each tile field (three rows; placed by eye from frames -004 and -006). */
function openings(s: Scene, k: number, nh: P2, th: P2): void {
  const { ctx, cam } = s;
  const rows: [number, number][] = [[0.3, 3], [0.6, 2], [0.86, 2]];
  for (const [ft, count] of rows) {
    const t = ft * TOP_T;
    const r = arcR(t), z = arcZ(t);
    const half = r * Math.sin(22.5 * RAD);
    const nl = Math.hypot(Math.cos(t), C8 * Math.sin(t));
    const nz = (C8 * Math.sin(t)) / nl, nxy = Math.cos(t) / nl;
    const mid: P2 = [nh[0] * r * C8, nh[1] * r * C8];
    if ((EYE[0] - mid[0]) * nh[0] * nxy + (EYE[1] - mid[1]) * nh[1] * nxy + (EYE[2] - z) * nz <= 0.5) continue;
    for (let j = 0; j < count; j++) {
      const u = ((j + 0.5) / count - 0.5) * 2 * half * 0.72;
      const cx = mid[0] + th[0] * u, cy = mid[1] + th[1] * u;
      // a ring on the field's own plane: across it, and up its slope
      const ring = (rad: number) => {
        ctx.beginPath();
        for (let a = 0; a <= 24; a++) {
          const ca = Math.cos((a / 24) * 2 * Math.PI) * rad, sa = Math.sin((a / 24) * 2 * Math.PI) * rad;
          const p = project(cam, cx + th[0] * ca - nh[0] * nz * sa, cy + th[1] * ca - nh[1] * nz * sa, z + nxy * sa);
          if (a) ctx.lineTo(p[0], p[1]);
          else ctx.moveTo(p[0], p[1]);
        }
        ctx.closePath();
      };
      ring(0.5);
      ctx.fillStyle = 'rgb(214,196,170)';
      ctx.fill();
      ink(s, 0.5, 0.7);
      ring(0.33);
      ctx.fillStyle = 'rgb(40,26,22)';
      ctx.fill();
    }
  }
}

function ribs(s: Scene): void {
  const { ctx, cam, sun } = s;
  const N = s.detail ? 44 : 14;
  const proud = 0.5;
  const order = [...Array(8).keys()].sort((a, b) => depthOf(cam, ...corner(b, 20)) - depthOf(cam, ...corner(a, 20)));
  for (const k of order) {
    for (const side of [-1, 1]) {
      // this half lies on the face it belongs to: face k-1 on one side of the corner, face k on the other
      const f = side < 0 ? (k + 7) % 8 : k;
      const nh: P2 = [Math.cos(faceAngle(f)), Math.sin(faceAngle(f))];
      const o = corner(side < 0 ? k - 1 : k + 1, 1), c1 = corner(k, 1);
      const dl = Math.hypot(o[0] - c1[0], o[1] - c1[1]);
      const dir: P2 = [(o[0] - c1[0]) / dl, (o[1] - c1[1]) / dl];
      const edgeA = new Path2D(), edgeB = new Path2D();
      let drew = false;
      for (let i = 0; i < N; i++) {
        const t0 = (i / N) * TOP_T, t1 = ((i + 1) / N) * TOP_T, tm = (t0 + t1) / 2;
        const nl = Math.hypot(Math.cos(tm), C8 * Math.sin(tm));
        const nx = (nh[0] * Math.cos(tm)) / nl, ny = (nh[1] * Math.cos(tm)) / nl, nz = (C8 * Math.sin(tm)) / nl;
        const at = (t: number, w: number): P2 => {
          const c = corner(k, arcR(t) + proud);
          return project(cam, c[0] + dir[0] * w, c[1] + dir[1] * w, arcZ(t) + proud * Math.sin(t) * 0.6);
        };
        const c = corner(k, arcR(tm));
        if ((EYE[0] - c[0]) * nx + (EYE[1] - c[1]) * ny + (EYE[2] - arcZ(tm)) * nz <= 0) continue;
        const w0 = 1.15 - 0.42 * (t0 / TOP_T), w1 = 1.15 - 0.42 * (t1 / TOP_T);
        const a0 = at(t0, 0), a1 = at(t1, 0), b0 = at(t0, w0), b1 = at(t1, w1);
        // the rib's flank, where it stands proud of the tiles and is turned to the eye
        const g0 = project(cam, corner(k, arcR(t0))[0] + dir[0] * w0, corner(k, arcR(t0))[1] + dir[1] * w0, arcZ(t0));
        const g1 = project(cam, corner(k, arcR(t1))[0] + dir[0] * w1, corner(k, arcR(t1))[1] + dir[1] * w1, arcZ(t1));
        if ((EYE[0] - c[0]) * dir[0] + (EYE[1] - c[1]) * dir[1] > 0) fillQ(s, b0, g0, g1, b1, tone(MARBLE, dir[0], dir[1], 0, sun, 0.84));
        const stain = s.detail ? 0.93 + 0.09 * hash(k * 5 + side, i, 11) : 1;
        fillQ(s, a0, b0, b1, a1, tone(MARBLE, nx, ny, nz, sun, stain));
        edgeA.moveTo(a0[0], a0[1]);
        edgeA.lineTo(a1[0], a1[1]);
        edgeB.moveTo(b0[0], b0[1]);
        edgeB.lineTo(b1[0], b1[1]);
        drew = true;
      }
      if (drew) {
        ctx.lineCap = 'round';
        ctx.strokeStyle = `${INK}0.34)`;
        ctx.lineWidth = s.line * 0.7;
        ctx.stroke(edgeA);
        ctx.strokeStyle = `${INK}0.7)`;
        ctx.lineWidth = s.line;
        ctx.stroke(edgeB);
      }
    }
  }
}

// --- the drum --------------------------------------------------------------------------------------------------------

function drum(s: Scene): void {
  const { ctx, cam, sun } = s;
  const L = 2 * R0 * Math.sin(22.5 * RAD);
  const order = [...Array(8).keys()].sort((a, b) => {
    const da = depthOf(cam, Math.cos(faceAngle(a)) * 25, Math.sin(faceAngle(a)) * 25);
    const db = depthOf(cam, Math.cos(faceAngle(b)) * 25, Math.sin(faceAngle(b)) * 25);
    return db - da;
  });
  const Z0 = SPRING - DRUM;
  for (const k of order) {
    const nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
    const A = corner(k, R0), B = corner(k + 1, R0);
    if ((EYE[0] - A[0]) * nh[0] + (EYE[1] - A[1]) * nh[1] <= 0) continue;
    const th: P2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    /** A point on this face: u metres along it, z up, `out` metres proud of it. */
    const fp = (u: number, z: number, out = 0): P2 => project(cam, A[0] + th[0] * u + nh[0] * out, A[1] + th[1] * u + nh[1] * out, z);
    const rect = (u0: number, z0: number, u1: number, z1: number, style: string, out = 0) => fillQ(s, fp(u0, z0, out), fp(u1, z0, out), fp(u1, z1, out), fp(u0, z1, out), style);
    const line = (u0: number, z0: number, u1: number, z1: number, out = 0) => {
      const a = fp(u0, z0, out), b = fp(u1, z1, out);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    };
    const lit = (base: RGB, kk = 1) => tone(base, nh[0], nh[1], 0, sun, kk);
    const under = (base: RGB, kk = 1) => tone(base, nh[0] * 0.3, nh[1] * 0.3, -0.95, sun, kk);
    // the octagon's body under the drum (seen only in a tall window): plain marble, three green-framed panels
    rect(0, Z0 - 14, L, Z0 - 1.6, lit(MARBLE, 0.97));
    if (s.detail) for (let j = 0; j < 3; j++) panel(s, fp, 1.6 + j * (L - 3.2) / 3 + 0.5, Z0 - 12.6, 1.6 + (j + 1) * (L - 3.2) / 3 - 0.5, Z0 - 2.6, lit);
    // the gallery at the drum's foot: a shelf on small arches
    rect(-0.5, Z0 - 1.6, L + 0.5, Z0, lit(MARBLE, 0.9), 0.4);
    fillQ(s, fp(-0.9, Z0, 0.9), fp(L + 0.9, Z0, 0.9), fp(L + 0.5, Z0 - 0.5, 0.4), fp(-0.5, Z0 - 0.5, 0.4), under(MARBLE));
    rect(-0.9, Z0, L + 0.9, Z0 + 0.5, lit(MARBLE, 1.02), 0.9);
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
    // the panelled wall
    rect(0, Z0 + 0.5, L, SPRING - 3.4, lit(MARBLE));
    // the unfinished gallery under the springing: rough brown masonry with its row of projecting stones, a pale band
    rect(0, SPRING - 3.4, L, SPRING - 1.5, lit(BROWN));
    rect(0, SPRING - 1.5, L, SPRING - 0.4, lit(STONE));
    if (s.detail) {
      // courses of the rough masonry
      ctx.beginPath();
      for (let z = SPRING - 3.1; z < SPRING - 1.5; z += 0.32) line(0, z, L, z);
      ink(s, 0.22, 0.6);
      for (let u = 1.2; u < L - 0.6; u += 1.75) {
        rect(u, SPRING - 2.75, u + 0.5, SPRING - 2.3, lit(STONE, 1.06), 0.45);
        fillQ(s, fp(u, SPRING - 2.75, 0.45), fp(u + 0.5, SPRING - 2.75, 0.45), fp(u + 0.5, SPRING - 2.75), fp(u, SPRING - 2.75), under(BROWN, 0.7));
        // its shadow on the wall, thrown down and away from the sun
        const sx = -(sun[0] * th[0] + sun[1] * th[1]) * 0.5;
        fillQ(s, fp(u, SPRING - 2.75), fp(u + 0.5, SPRING - 2.75), fp(u + 0.5 + sx, SPRING - 3.25), fp(u + sx, SPRING - 3.25), 'rgba(60,30,20,0.3)');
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
    // the cornice the dome springs from
    fillQ(s, fp(-0.6, SPRING - 0.4, 0.7), fp(L + 0.6, SPRING - 0.4, 0.7), fp(L, SPRING - 0.9), fp(0, SPRING - 0.9), under(MARBLE));
    rect(-0.6, SPRING - 0.4, L + 0.6, SPRING + 0.35, lit(MARBLE, 1.03), 0.7);
    // corner pilasters, standing a little proud
    const zt = SPRING - 3.4, zb = Z0 + 0.5;
    for (const [u0, u1] of [[0, 2.3], [L - 2.3, L]] as const) {
      rect(u0, zb, u1, zt, lit(MARBLE, 1.03), 0.3);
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
    // the round window: one in each side of the drum
    const oz = (zb + zt) / 2, ou = L / 2;
    const ring = (rad: number, out = 0) => {
      ctx.beginPath();
      for (let a = 0; a <= 40; a++) {
        const p = fp(ou + Math.cos((a / 40) * 2 * Math.PI) * rad, oz + Math.sin((a / 40) * 2 * Math.PI) * rad, out);
        if (a) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      }
      ctx.closePath();
    };
    ring(3.75, 0.12);
    ctx.fillStyle = lit(MARBLE, 1.04);
    ctx.fill();
    ink(s, 0.6);
    ring(3.4, 0.12);
    ctx.fillStyle = lit(PINK);
    ctx.fill();
    if (s.detail) {
      // the inlaid ring: white points on the pink, a green line each side
      ctx.beginPath();
      const n = 28;
      for (let a = 0; a < n; a++) {
        const a0 = (a / n) * 2 * Math.PI, a1 = ((a + 1) / n) * 2 * Math.PI, am = (a0 + a1) / 2;
        const p0 = fp(ou + Math.cos(a0) * 2.9, oz + Math.sin(a0) * 2.9, 0.12), p1 = fp(ou + Math.cos(a1) * 2.9, oz + Math.sin(a1) * 2.9, 0.12);
        const pm = fp(ou + Math.cos(am) * 3.36, oz + Math.sin(am) * 3.36, 0.12);
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(pm[0], pm[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.closePath();
      }
      ctx.fillStyle = lit(MARBLE);
      ctx.fill();
      ring(3.4, 0.12);
      ctx.strokeStyle = lit(GREEN);
      ctx.lineWidth = s.line * 1.3;
      ctx.stroke();
    }
    ring(2.85, 0.12);
    ctx.fillStyle = lit(MARBLE, 0.96);
    ctx.fill();
    if (s.detail) {
      ctx.strokeStyle = lit(GREEN);
      ctx.lineWidth = s.line * 1.3;
      ctx.stroke();
    }
    // the splay of the opening: its far side catches the light or holds the shade, then the glass
    ring(2.45, 0.12);
    ctx.fillStyle = lit(STONE, 0.72);
    ctx.fill();
    ink(s, 0.55, 0.9);
    ring(2.05, -0.5);
    ctx.fillStyle = `rgb(${GLASS[0]},${GLASS[1]},${GLASS[2]})`;
    ctx.fill();
    ink(s, 0.6, 0.8);
    if (s.detail) {
      // the leading of the glass: a wheel
      ctx.beginPath();
      for (let a = 0; a < 6; a++) line(ou + Math.cos((a / 6) * Math.PI) * 2.05, oz + Math.sin((a / 6) * Math.PI) * 2.05, ou - Math.cos((a / 6) * Math.PI) * 2.05, oz - Math.sin((a / 6) * Math.PI) * 2.05, -0.5);
      ctx.strokeStyle = 'rgba(150,170,180,0.3)';
      ctx.lineWidth = s.line * 0.6;
      ctx.stroke();
      ring(1.1, -0.5);
      ctx.stroke();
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

/** A panel of white marble framed in green, as the drum's and the flank's are in frame -006. */
function panel(s: Scene, fp: (u: number, z: number) => P2, u0: number, z0: number, u1: number, z1: number, lit: (base: RGB, k?: number) => string): void {
  const { ctx } = s;
  const r = (a: number, b: number, c: number, d: number) => quad(ctx, fp(a, b), fp(c, b), fp(c, d), fp(a, d));
  r(u0, z0, u1, z1);
  ctx.fillStyle = lit(GREEN);
  ctx.fill();
  const w = Math.min(0.3, (u1 - u0) * 0.16);
  r(u0 + w, z0 + w, u1 - w, z1 - w);
  ctx.fillStyle = lit(MARBLE, 0.99);
  ctx.fill();
  if (u1 - u0 > 1.2) {
    r(u0 + w * 2.1, z0 + w * 2.1, u1 - w * 2.1, z1 - w * 2.1);
    ctx.strokeStyle = lit(PINK, 0.95);
    ctx.lineWidth = s.line * 1.1;
    ctx.stroke();
  }
}

// --- the lantern -----------------------------------------------------------------------------------------------------
// Its 21 m divided by eye from frame -004: heights above the platform in metres.
const LANT = { sill: 1.0, spring: 6.7, arch: 7.6, core: 9.6, corniceTop: 10.7, attic: 13.0, cone: 19.2, collar: 19.8, ball: 21.0, ballR: 1.15, crossFoot: 22.1, crossTop: 24.5, crossArm: 23.5 };
const CORE_R = 3.0, BUTT_R = 6.0, CORNICE_R = 3.95, ATTIC_R = 3.3, CONE_R = 3.05;

function lantern(s: Scene): void {
  const { ctx, cam, sun } = s;
  const z0 = PLATFORM;
  const P = (x: number, y: number, h: number) => project(cam, x, y, z0 + h);
  const oct = (k: number, r: number, h: number) => P(...corner(k, r), h);
  const byDepth = (r: number) => [...Array(8).keys()].sort((a, b) => depthOf(cam, Math.cos(faceAngle(b)) * r, Math.sin(faceAngle(b)) * r) - depthOf(cam, Math.cos(faceAngle(a)) * r, Math.sin(faceAngle(a)) * r));
  const seen = (k: number, r: number, h: number, below = false) => {
    const nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
    const c = corner(k, r);
    return (EYE[0] - c[0]) * nh[0] + (EYE[1] - c[1]) * nh[1] > 0 && (!below || EYE[2] < z0 + h);
  };
  const faceTone = (k: number, base: RGB, kk = 1) => tone(base, Math.cos(faceAngle(k)), Math.sin(faceAngle(k)), 0, sun, kk);
  /** An eight-sided band: each visible side from (r0, h0) up to (r1, h1). */
  const band = (r0: number, h0: number, r1: number, h1: number, base: RGB, kk = 1, edge = 0.55) => {
    const slope = Math.atan2(r0 - r1, h1 - h0);
    for (const k of byDepth(r0)) {
      if (!seen(k, Math.max(r0, r1), 0)) continue;
      const nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
      const a = oct(k, r0, h0), b = oct(k + 1, r0, h0), c = oct(k + 1, r1, h1), d = oct(k, r1, h1);
      fillQ(s, a, b, c, d, tone(base, nh[0] * Math.cos(slope), nh[1] * Math.cos(slope), Math.sin(slope), sun, kk));
      if (edge) {
        quad(ctx, a, b, c, d);
        ink(s, edge, 0.8);
      }
    }
  };
  /** The underside of an eight-sided shelf, seen from below. */
  const soffit = (rIn: number, rOut: number, h: number, base: RGB) => {
    for (const k of byDepth(rOut)) {
      if (!seen(k, rOut, h, true)) continue;
      fillQ(s, oct(k, rIn, h), oct(k + 1, rIn, h), oct(k + 1, rOut, h), oct(k, rOut, h), tone(base, 0, 0, -0.2, sun, 0.88));
    }
  };

  // the platform the ribs run into, and the gallery's edge
  band(PLATFORM_R, -0.9, PLATFORM_R + 0.25, -0.2, MARBLE, 0.98);
  band(PLATFORM_R + 0.25, -0.2, PLATFORM_R + 0.25, 0.1, MARBLE, 1.04);

  // the eight buttresses, far ones first, with the core between the far and the near
  const butt = (k: number) => {
    const a = cornerAngle(k);
    const rad: P2 = [Math.cos(a), Math.sin(a)], tan: P2 = [-Math.sin(a), Math.cos(a)];
    const half = 0.3;
    const at = (r: number, h: number, w: number) => P(rad[0] * r + tan[0] * w, rad[1] * r + tan[1] * w, h);
    // the profile of the fin: up its outer end, over the scroll, and in a long curve to the core
    const prof: P2[] = [[BUTT_R, 0], [BUTT_R, 3.3], [BUTT_R + 0.25, 3.5], [BUTT_R + 0.25, 4.0], [BUTT_R - 0.1, 4.7], [BUTT_R - 0.7, 5.0], [BUTT_R - 1.3, 5.25], [BUTT_R - 1.9, 5.7], [BUTT_R - 2.5, 6.3], [CORE_R + 0.4, 6.9], [CORE_R, 7.3], [CORE_R, 0]];
    for (const side of [-1, 1]) {
      const n: P2 = [tan[0] * side, tan[1] * side];
      const c = [rad[0] * 4.5 + n[0] * half, rad[1] * 4.5 + n[1] * half];
      if ((EYE[0] - c[0]) * n[0] + (EYE[1] - c[1]) * n[1] <= 0) continue;
      ctx.beginPath();
      prof.forEach(([r, h], i) => {
        const p = at(r, h, side * half);
        if (i) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      });
      ctx.closePath();
      ctx.fillStyle = tone(MARBLE, n[0], n[1], 0, sun, 0.97);
      ctx.fill();
      ink(s, 0.6, 0.9);
      // the way through it, round-headed, the shell in its head
      ctx.beginPath();
      const d0 = at(CORE_R + 0.55, 0, side * half), d1 = at(CORE_R + 0.55, 2.5, side * half), d2 = at(BUTT_R - 0.8, 2.5, side * half), d3 = at(BUTT_R - 0.8, 0, side * half);
      const dm = at((CORE_R + 0.55 + BUTT_R - 0.8) / 2, 4.3, side * half);
      ctx.moveTo(d0[0], d0[1]);
      ctx.lineTo(d1[0], d1[1]);
      ctx.quadraticCurveTo(dm[0], dm[1], d2[0], d2[1]);
      ctx.lineTo(d3[0], d3[1]);
      ctx.closePath();
      ctx.fillStyle = 'rgb(96,104,116)';
      ctx.fill();
      ink(s, 0.5, 0.8);
      if (s.detail) {
        // the scroll
        const sc = at(BUTT_R - 0.62, 4.2, side * half);
        const k1 = Math.abs(at(BUTT_R - 0.62, 4.75, side * half)[1] - sc[1]);
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const a2 = (i / 40) * Math.PI * 3.4, rr = k1 * (1 - i / 52);
          const x = sc[0] + Math.cos(a2) * rr * (at(BUTT_R, 4.2, side * half)[0] > sc[0] ? 1 : -1), y = sc[1] - Math.sin(a2) * rr;
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ink(s, 0.55, 0.8);
      }
    }
    // its outer end, with a shell-headed niche
    if ((EYE[0] - rad[0] * BUTT_R) * rad[0] + (EYE[1] - rad[1] * BUTT_R) * rad[1] > 0) {
      const a0 = at(BUTT_R, 0, -half), a1 = at(BUTT_R, 0, half), a2 = at(BUTT_R, 3.3, half), a3 = at(BUTT_R, 3.3, -half);
      fillQ(s, a0, a1, a2, a3, tone(MARBLE, rad[0], rad[1], 0, sun));
      const c0 = at(BUTT_R + 0.25, 3.5, -half - 0.12), c1 = at(BUTT_R + 0.25, 3.5, half + 0.12), c2 = at(BUTT_R + 0.25, 4.0, half + 0.12), c3 = at(BUTT_R + 0.25, 4.0, -half - 0.12);
      fillQ(s, a3, a2, c1, c0, tone(MARBLE, rad[0] * 0.5, rad[1] * 0.5, -0.8, sun));
      fillQ(s, c0, c1, c2, c3, tone(MARBLE, rad[0], rad[1], 0, sun, 1.04));
      quad(ctx, a0, a1, a2, a3);
      ink(s, 0.6, 0.9);
      quad(ctx, c0, c1, c2, c3);
      ink(s, 0.55, 0.8);
      if (s.detail) {
        ctx.beginPath();
        const n0 = at(BUTT_R, 0.5, -half * 0.55), n1 = at(BUTT_R, 2.0, -half * 0.55), n2 = at(BUTT_R, 2.0, half * 0.55), n3 = at(BUTT_R, 0.5, half * 0.55), nm = at(BUTT_R, 2.9, 0);
        ctx.moveTo(n0[0], n0[1]);
        ctx.lineTo(n1[0], n1[1]);
        ctx.quadraticCurveTo(nm[0], nm[1], n2[0], n2[1]);
        ctx.lineTo(n3[0], n3[1]);
        ctx.closePath();
        ctx.fillStyle = tone(STONE, rad[0], rad[1], 0, sun, 0.78);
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
  const W = 2 * CORE_R * Math.sin(22.5 * RAD);
  for (const k of byDepth(CORE_R)) {
    if (!seen(k, CORE_R, 0)) continue;
    const A = corner(k, CORE_R), B = corner(k + 1, CORE_R);
    const th: P2 = [(B[0] - A[0]) / W, (B[1] - A[1]) / W], nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
    const fp = (u: number, h: number, out = 0) => P(A[0] + th[0] * u + nh[0] * out, A[1] + th[1] * u + nh[1] * out, h);
    fillQ(s, fp(0, 0), fp(W, 0), fp(W, LANT.core), fp(0, LANT.core), faceTone(k, MARBLE));
    // the window: glass a little way in, the sun's side of its reveal lit
    const wl = W * 0.24, wr = W * 0.76;
    ctx.beginPath();
    const p0 = fp(wl, LANT.sill), p1 = fp(wl, LANT.spring), p2 = fp(wr, LANT.spring), p3 = fp(wr, LANT.sill), pm = fp(W / 2, LANT.arch + (LANT.arch - LANT.spring) * 0.7);
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.quadraticCurveTo(pm[0], pm[1], p2[0], p2[1]);
    ctx.lineTo(p3[0], p3[1]);
    ctx.closePath();
    ctx.fillStyle = `rgb(${GLASS[0]},${GLASS[1]},${GLASS[2]})`;
    ctx.fill();
    ink(s, 0.65, 0.9);
    if (s.detail) {
      // the moulding round the window's head
      const o0 = fp(wl - W * 0.07, LANT.sill), o1 = fp(wl - W * 0.07, LANT.spring), o2 = fp(wr + W * 0.07, LANT.spring), o3 = fp(wr + W * 0.07, LANT.sill), om = fp(W / 2, LANT.arch + (LANT.arch - LANT.spring) * 0.7 + 0.5);
      ctx.beginPath();
      ctx.moveTo(o0[0], o0[1]);
      ctx.lineTo(o1[0], o1[1]);
      ctx.quadraticCurveTo(om[0], om[1], o2[0], o2[1]);
      ctx.lineTo(o3[0], o3[1]);
      ink(s, 0.4, 0.7);
      ctx.beginPath();
      for (let h = LANT.sill + 0.7; h < LANT.spring + 0.3; h += 0.7) {
        const a = fp(wl, h), b = fp(wr, h);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
      const a = fp(W / 2, LANT.sill), b = fp(W / 2, LANT.arch);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = 'rgba(160,176,186,0.34)';
      ctx.lineWidth = s.line * 0.6;
      ctx.stroke();
    }
    // corner pilasters with their capitals
    for (const [u0, u1] of [[-0.08, W * 0.16], [W * 0.84, W + 0.08]] as const) {
      fillQ(s, fp(u0, 0, 0.16), fp(u1, 0, 0.16), fp(u1, LANT.arch + 0.6, 0.16), fp(u0, LANT.arch + 0.6, 0.16), faceTone(k, MARBLE, 1.05));
      fillQ(s, fp(u0 - 0.06, LANT.arch + 0.6, 0.24), fp(u1 + 0.06, LANT.arch + 0.6, 0.24), fp(u1 + 0.1, LANT.arch + 1.25, 0.3), fp(u0 - 0.1, LANT.arch + 1.25, 0.3), faceTone(k, STONE, 1.02));
      if (s.detail) {
        quad(ctx, fp(u0, 0, 0.16), fp(u1, 0, 0.16), fp(u1, LANT.arch + 0.6, 0.16), fp(u0, LANT.arch + 0.6, 0.16));
        ink(s, 0.45, 0.7);
        quad(ctx, fp(u0 - 0.06, LANT.arch + 0.6, 0.24), fp(u1 + 0.06, LANT.arch + 0.6, 0.24), fp(u1 + 0.1, LANT.arch + 1.25, 0.3), fp(u0 - 0.1, LANT.arch + 1.25, 0.3));
        ink(s, 0.5, 0.7);
      }
    }
    quad(ctx, fp(0, 0), fp(W, 0), fp(W, LANT.core), fp(0, LANT.core));
    ink(s, 0.5, 0.8);
  }
  nearButts.forEach(butt);

  // the entablature: a frieze, then the cornice standing well out, its underside in shade
  band(CORE_R + 0.3, LANT.arch + 1.25, CORE_R + 0.3, LANT.core, MARBLE, 1.02);
  soffit(CORE_R + 0.3, CORNICE_R, LANT.core, MARBLE);
  band(CORNICE_R, LANT.core, CORNICE_R + 0.2, LANT.core + 0.45, MARBLE, 1.02);
  band(CORNICE_R + 0.2, LANT.core + 0.45, CORNICE_R + 0.2, LANT.corniceTop, MARBLE, 1.05);
  // the finials: turned, a ball on each (drawn as the turned things they are, about their own upright)
  const turned = (x: number, y: number, h: number, prof: P2[], style: string, lineA = 0.55) => {
    const base = P(x, y, h), up = P(x, y, h + 1);
    const m = Math.abs(base[1] - up[1]);
    ctx.beginPath();
    prof.forEach(([r, hh], i) => (i ? ctx.lineTo(base[0] + r * m, base[1] - hh * m) : ctx.moveTo(base[0] + r * m, base[1] - hh * m)));
    for (let i = prof.length - 1; i >= 0; i--) ctx.lineTo(base[0] - prof[i][0] * m, base[1] - prof[i][1] * m);
    ctx.closePath();
    ctx.fillStyle = style;
    ctx.fill();
    ink(s, lineA, 0.8);
  };
  const FINIAL: P2[] = [[0.32, 0], [0.32, 0.5], [0.18, 0.62], [0.26, 0.95], [0.3, 1.3], [0.16, 1.7], [0.1, 1.95], [0.2, 2.1], [0.22, 2.3], [0.12, 2.5], [0, 2.56]];
  const finial = (k: number) => {
    const c = corner(k, CORNICE_R - 0.3);
    turned(c[0], c[1], LANT.corniceTop, FINIAL, tone(MARBLE, Math.cos(cornerAngle(k)) * 0.8, Math.sin(cornerAngle(k)) * 0.8, 0.5, sun, 1.02));
  };
  farButts.forEach(finial);
  // the attic: a shell-headed niche in each side, a finial over each corner
  band(ATTIC_R, LANT.corniceTop, ATTIC_R, LANT.attic, MARBLE);
  const WA = 2 * ATTIC_R * Math.sin(22.5 * RAD);
  for (const k of byDepth(ATTIC_R)) {
    if (!seen(k, ATTIC_R, 0)) continue;
    const A = corner(k, ATTIC_R), B = corner(k + 1, ATTIC_R);
    const th: P2 = [(B[0] - A[0]) / WA, (B[1] - A[1]) / WA];
    const fp = (u: number, h: number) => P(A[0] + th[0] * u, A[1] + th[1] * u, h);
    ctx.beginPath();
    const p0 = fp(WA * 0.26, LANT.corniceTop + 0.25), p1 = fp(WA * 0.26, LANT.corniceTop + 1.2), p2 = fp(WA * 0.74, LANT.corniceTop + 1.2), p3 = fp(WA * 0.74, LANT.corniceTop + 0.25), pm = fp(WA / 2, LANT.corniceTop + 2.5);
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.quadraticCurveTo(pm[0], pm[1], p2[0], p2[1]);
    ctx.lineTo(p3[0], p3[1]);
    ctx.closePath();
    ctx.fillStyle = faceTone(k, STONE, 0.74);
    ctx.fill();
    ink(s, 0.55, 0.8);
    if (s.detail) {
      // the shell's flutes
      const c = fp(WA / 2, LANT.corniceTop + 1.15);
      ctx.beginPath();
      for (let i = 1; i < 6; i++) {
        const e = fp(WA * (0.26 + 0.48 * (i / 6)), LANT.corniceTop + 1.2 + Math.sin((i / 6) * Math.PI) * 0.62);
        ctx.moveTo(c[0], c[1]);
        ctx.lineTo(e[0], e[1]);
      }
      ink(s, 0.35, 0.6);
    }
  }
  band(ATTIC_R + 0.15, LANT.attic - 0.3, ATTIC_R + 0.15, LANT.attic, MARBLE, 1.04);
  // the cone, eight-sided, a rib up each corner
  for (const k of byDepth(CONE_R)) {
    const nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
    const slope = Math.atan2(CONE_R - 0.55, LANT.cone - LANT.attic);
    const c = corner(k, CONE_R * 0.6);
    if ((EYE[0] - c[0]) * nh[0] * Math.cos(slope) + (EYE[1] - c[1]) * nh[1] * Math.cos(slope) + (EYE[2] - z0 - 16) * Math.sin(slope) <= 0) continue;
    const a = oct(k, CONE_R, LANT.attic), b = oct(k + 1, CONE_R, LANT.attic), cc = oct(k + 1, 0.55, LANT.cone), d = oct(k, 0.55, LANT.cone);
    fillQ(s, a, b, cc, d, tone(MARBLE, nh[0] * Math.cos(slope), nh[1] * Math.cos(slope), Math.sin(slope), sun, 0.97));
    if (s.detail) {
      // weathering runs down the cone, as frame -004 has it
      ctx.beginPath();
      for (let i = 1; i < 5; i++) {
        const u = i / 5, h0 = 0.08 + 0.5 * hash(k, i, 5), h1 = h0 + 0.25 + 0.2 * hash(k, i, 6);
        const at = (hh: number): P2 => {
          const l: P2 = [a[0] + (d[0] - a[0]) * hh, a[1] + (d[1] - a[1]) * hh], r: P2 = [b[0] + (cc[0] - b[0]) * hh, b[1] + (cc[1] - b[1]) * hh];
          return [l[0] + (r[0] - l[0]) * u, l[1] + (r[1] - l[1]) * u];
        };
        const q0 = at(h0), q1 = at(Math.min(0.96, h1));
        ctx.moveTo(q0[0], q0[1]);
        ctx.lineTo(q1[0], q1[1]);
      }
      ink(s, 0.2, 0.9);
      // its courses of marble slabs
      ctx.beginPath();
      for (let i = 1; i < 12; i++) {
        const hh = 1 - (1 - i / 12) ** 1.15;
        ctx.moveTo(a[0] + (d[0] - a[0]) * hh, a[1] + (d[1] - a[1]) * hh);
        ctx.lineTo(b[0] + (cc[0] - b[0]) * hh, b[1] + (cc[1] - b[1]) * hh);
      }
      ink(s, 0.22, 0.6);
    }
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(d[0], d[1]);
    ctx.moveTo(b[0], b[1]);
    ctx.lineTo(cc[0], cc[1]);
    ink(s, 0.6, 0.9);
  }
  nearButts.forEach(finial);
  // the collar, the gilt ball and the cross
  turned(0, 0, LANT.cone, [[0.6, 0], [0.75, 0.2], [0.5, 0.42], [0.42, 0.6]], tone(GILT, -0.6, -0.5, 0.3, sun, 0.9));
  const bc = P(0, 0, LANT.ball), br = Math.abs(P(0, 0, LANT.ball + LANT.ballR)[1] - bc[1]);
  // the cross first (it stands behind the ball's top)
  const arm = (h0: number, h1: number, w: number) => {
    const a = P(0, 0, h0), b = P(0, 0, h1), m = Math.abs(P(0, 0, h0 + 1)[1] - a[1]);
    ctx.beginPath();
    ctx.rect(a[0] - w * m, b[1], 2 * w * m, a[1] - b[1]);
  };
  for (const [h0, h1, w] of [[LANT.crossFoot - 0.2, LANT.crossTop, 0.13], [LANT.crossArm - 0.13, LANT.crossArm + 0.13, 0.95]] as const) {
    arm(h0, h1, w);
    ctx.fillStyle = tone(GILT, -0.6, -0.5, 0.2, sun);
    ctx.fill();
    ink(s, 0.6, 0.8);
  }
  // the ball in three flat tones: shade, gilt, and the light where the sun strikes it
  const sunR = sun[0] * cam.rt[0] + sun[1] * cam.rt[1], sunU = sun[2];
  ctx.beginPath();
  ctx.arc(bc[0], bc[1], br, 0, 2 * Math.PI);
  ctx.fillStyle = 'rgb(150,104,40)';
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.arc(bc[0] + sunR * br * 0.42, bc[1] - sunU * br * 0.42 - br * 0.08, br * 0.98, 0, 2 * Math.PI);
  ctx.fillStyle = 'rgb(206,158,62)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(bc[0] + sunR * br * 0.62, bc[1] - sunU * br * 0.62 - br * 0.18, br * 0.42, 0, 2 * Math.PI);
  ctx.fillStyle = 'rgb(244,214,128)';
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(bc[0], bc[1], br, 0, 2 * Math.PI);
  ink(s, 0.7, 0.9);
}

/** The gallery's rail round the lantern's foot, the side toward the eye (drawn over the visitors standing at it). */
export function railing(s: Scene): void {
  const { ctx, cam } = s;
  const r = PLATFORM_R + 0.1;
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const nh: P2 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k))];
    const A = corner(k, r), B = corner(k + 1, r);
    if ((EYE[0] - A[0]) * nh[0] + (EYE[1] - A[1]) * nh[1] <= 0) continue;
    for (const h of [0.55, 1.1]) {
      const a = project(cam, A[0], A[1], PLATFORM + h), b = project(cam, B[0], B[1], PLATFORM + h);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const x = A[0] + ((B[0] - A[0]) * i) / n, y = A[1] + ((B[1] - A[1]) * i) / n;
      const a = project(cam, x, y, PLATFORM), b = project(cam, x, y, PLATFORM + 1.1);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
  }
  ctx.strokeStyle = 'rgba(40,34,32,0.85)';
  ctx.lineWidth = s.line * 0.75;
  ctx.stroke();
}

/** A place on the gallery: `a` round it (radians, from the axis), as a screen point and the px of one metre there. */
export function galleryPoint(cam: Cam, a: number): { x: number; y: number; m: number; near: boolean } {
  const r = PLATFORM_R - 0.45;
  const x = Math.cos(a) * r, y = Math.sin(a) * r;
  const p = project(cam, x, y, PLATFORM);
  const q = project(cam, x, y, PLATFORM + 1);
  return { x: p[0], y: p[1], m: p[1] - q[1], near: depthOf(cam, x, y) < RANGE - 0.4 };
}

/** The whole of it, back to front. */
export function drawDome(s: Scene): void {
  s.ctx.lineJoin = 'round';
  drum(s);
  fields(s);
  ribs(s);
  lantern(s);
  if (s.detail) railing(s);
}

/** The box the dome takes on the screen (CSS px), from the drum's foot to the cross. */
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
export const LANTERN_TOP = PLATFORM + LANT.crossTop;
