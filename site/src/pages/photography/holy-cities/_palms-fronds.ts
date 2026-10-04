// The palms' drawing: what was carried in St Peter's Square on 13 April 2025, as Jack's frames show it, built once
// from a seed and posed and painted every frame on a 2D canvas (_palms.ts drives it).
//
// Three things, each after a frame:
//   palm   a plain date-palm frond (rome-first-20250413-002, "Folding a palm"; -006, "The crowd with palms"): a curved
//          rachis, long folded leaflets leaving it at a steep angle, longest below the middle, shortening to the tip.
//   woven  a plaited palm (rome-first-20250413-007, "The cardinals"): a straight stem, a ruffled plait of short curled
//          loops along it, a plume of long plain blades at the top, bleached straw-yellow.
//   olive  an olive branch (-006, -010 "Gathering olive branches"): a thin woody twig with side twigs, narrow leaves
//          in opposite pairs, dark above and pale beneath (the pale side shows as the wind turns them).
// Colours are sampled from those frames (medians and the 15th and 85th percentiles of the regions named below).
//
// A frond is a tree of axes (the rachis, an olive's side twigs), each a chain bent from its base (a cantilever:
// the bend grows toward the tip), and leaves set along them. Every leaf is a tapered blade in two halves, one each
// side of its fold, toned by how each half faces the light.

export type Kind = 'palm' | 'woven' | 'olive';

export interface Axis {
  /** Index of the axis this one grows from, -1 for the stem. */
  parent: number;
  /** Where on the parent it leaves (0 base, 1 tip), and at what angle to it (radians, clockwise positive). */
  at: number;
  angle: number;
  /** Length as a share of the frond's. */
  len: number;
  /** The axis's own curve from base to tip (radians) and how much of the wind's bend it takes. */
  arch: number;
  flex: number;
  /** Width at the base, as a share of the frond's length. */
  w: number;
}

export interface Frond {
  kind: Kind;
  /** 0 far, 1 middle, 2 near. */
  layer: number;
  axes: Axis[];
  n: number;
  /** Per leaf: axis, place along it, side (-1, 1), angle to the axis, length and width (shares of the frond's
   *  length), droop toward its side, tremble amplitude, phase, rate, tone offset, a number 0..1 of its own. */
  lax: Uint8Array;
  lu: Float32Array;
  ls: Int8Array;
  la: Float32Array;
  ll: Float32Array;
  lw: Float32Array;
  ld: Float32Array;
  lm: Float32Array;
  lp: Float32Array;
  lo: Float32Array;
  lt: Float32Array;
  lr: Float32Array;
  /** Five tones, dark to light, and the stem's two. */
  ramp: string[];
  stem: string;
  stemLit: string;
}

type RGB = [number, number, number];
// rome-first-20250413-002, the frond on the man's knee: leaflets 148,168,133 (15th percentile 78,96,62; 85th
// 175,196,165); rachis 179,180,135 to 216,220,169.
const SAGE: RGB[] = [[66, 84, 54], [100, 120, 84], [138, 158, 122], [166, 186, 152], [194, 208, 178]];
// rome-first-20250413-006, the fronds over the crowd: 27,28,12 in their own shade to 68,67,51; the lit leaflets
// olive-green.
const DEEP: RGB[] = [[34, 42, 20], [56, 66, 32], [84, 96, 50], [118, 128, 76], [156, 162, 108]];
// rome-first-20250413-007, the plaited palms: 161,128,52 / 166,139,69 / 175,150,82 / 185,164,98 / 201,181,116 at the
// 5th to 95th percentiles of their yellow pixels, the brightest loops paler still.
const STRAW: RGB[] = [[146, 112, 40], [178, 144, 58], [204, 174, 84], [224, 198, 114], [240, 222, 156]];
// -006 and -010, the olive: upper faces 40,41,32 to 94,92,82; undersides 132,128,124 to 156,160,146.
const OLIVE: RGB[] = [[44, 52, 38], [64, 74, 54], [90, 100, 76], [140, 146, 130], [180, 184, 170]];
const STEMS: Record<Kind, [RGB, RGB]> = {
  palm: [[150, 152, 104], [206, 210, 160]],
  woven: [[170, 136, 54], [226, 200, 120]],
  olive: [[98, 88, 72], [150, 140, 122]],
};
/** The air between the viewer and a far frond: the pale sky of rome-first-20250413-009 (237,247,255), warmed. */
const HAZE: RGB = [234, 238, 238];
const HAZE_BY_LAYER = [0.5, 0.24, 0];

const mix = (c: RGB, d: RGB, k: number): RGB => [c[0] + (d[0] - c[0]) * k, c[1] + (d[1] - c[1]) * k, c[2] + (d[2] - c[2]) * k];
const css = (c: RGB) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Leaf { ax: number; u: number; s: number; a: number; l: number; w: number; d: number; m: number; t: number }

function pack(kind: Kind, layer: number, axes: Axis[], leaves: Leaf[], ramp: RGB[], R: () => number): Frond {
  const n = leaves.length;
  const f: Frond = {
    kind, layer, axes, n,
    lax: new Uint8Array(n), lu: new Float32Array(n), ls: new Int8Array(n), la: new Float32Array(n), ll: new Float32Array(n),
    lw: new Float32Array(n), ld: new Float32Array(n), lm: new Float32Array(n), lp: new Float32Array(n), lo: new Float32Array(n),
    lt: new Float32Array(n), lr: new Float32Array(n),
    ramp: ramp.map((c) => css(mix(c, HAZE, HAZE_BY_LAYER[layer]))),
    stem: css(mix(STEMS[kind][0], HAZE, HAZE_BY_LAYER[layer])),
    stemLit: css(mix(STEMS[kind][1], HAZE, HAZE_BY_LAYER[layer])),
  };
  leaves.forEach((q, i) => {
    f.lax[i] = q.ax; f.lu[i] = q.u; f.ls[i] = q.s; f.la[i] = q.a; f.ll[i] = q.l; f.lw[i] = q.w; f.ld[i] = q.d; f.lm[i] = q.m; f.lt[i] = q.t;
    f.lp[i] = R() * 6.2832; f.lo[i] = 4.2 + R() * 6.5; f.lr[i] = R();
  });
  return f;
}

/** A plain palm frond. `detail` scales the number of leaflets (near fronds carry more). */
function palm(R: () => number, layer: number): Frond {
  const perSide = [20, 28, 40][layer];
  const open = 0.42 + R() * 0.42; // the leaflets' angle to the rachis low on the frond: steep in -006, wider in -002
  const reach = 0.25 + R() * 0.09;
  const wide = 0.0105 + R() * 0.004;
  const axes: Axis[] = [{ parent: -1, at: 0, angle: 0, len: 1, arch: (R() - 0.5) * (layer === 2 ? 0.7 : 0.45), flex: 1, w: 0.011 }];
  const leaves: Leaf[] = [];
  const u0 = 0.2 + R() * 0.06;
  for (let s = -1; s <= 1; s += 2) {
    for (let i = 0; i < perSide; i++) {
      const v = (i + (s > 0 ? 0.5 : 0) + (R() - 0.5) * 0.5) / perSide;
      const u = u0 + (0.985 - u0) * v;
      const prof = (0.5 + 0.5 * Math.sin((Math.PI / 2) * Math.min(1, v / 0.42))) * (1 - 0.62 * v ** 2.3);
      const bent = R() < 0.07;
      leaves.push({
        ax: 0, u, s,
        a: (open + (0.13 - open) * v ** 1.25) * (0.86 + R() * 0.28),
        l: reach * prof * (0.86 + R() * 0.26),
        w: wide * (0.8 + R() * 0.4) * (1 - 0.3 * v),
        d: bent ? 0.5 + R() * 0.5 : 0.04 + R() * 0.26,
        m: 0.035 + R() * 0.05,
        t: (R() - 0.5) * 1.1,
      });
    }
  }
  // the terminal pair
  for (let s = -1; s <= 1; s += 2) leaves.push({ ax: 0, u: 0.995, s, a: 0.05 + R() * 0.06, l: reach * 0.36, w: wide * 0.7, d: 0.05, m: 0.06, t: 0 });
  return pack('palm', layer, axes, leaves, R() < (layer === 2 ? 0.7 : 0.45) ? DEEP : SAGE, R);
}

/** A plaited palm: bare stem, a ruffled plait of short loops, a plume of long blades. */
function woven(R: () => number, layer: number): Frond {
  const axes: Axis[] = [{ parent: -1, at: 0, angle: 0, len: 1, arch: (R() - 0.5) * 0.16, flex: 0.5, w: 0.007 }];
  const leaves: Leaf[] = [];
  const p0 = 0.26 + R() * 0.1;
  const p1 = 0.7 + R() * 0.1;
  const loops = Math.round([13, 19, 27][layer] * (p1 - p0) / 0.45);
  const fat = 0.75 + R() * 0.5;
  for (let s = -1; s <= 1; s += 2) {
    for (let i = 0; i < loops; i++) {
      const v = (i + (s > 0 ? 0.5 : 0)) / loops;
      const swell = 0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, v * 1.15)); // the plait is fullest in its middle
      leaves.push({
        ax: 0, u: p0 + (p1 - p0) * v, s,
        a: 0.75 + R() * 0.75,
        l: (0.03 + R() * 0.026) * swell * fat,
        w: (0.011 + R() * 0.007) * swell * fat,
        d: 0.5 + R() * 0.9, // each loop curls back on itself
        m: 0.03 + R() * 0.03,
        t: (R() - 0.5) * 1.6 + 0.3,
      });
    }
  }
  // the plume: a few long plain blades, nearly along the stem
  const blades = 3 + Math.floor(R() * 3);
  for (let i = 0; i < blades; i++) {
    const s = i % 2 ? 1 : -1;
    leaves.push({ ax: 0, u: p1 + 0.01 + R() * 0.03, s, a: 0.015 + R() * 0.07, l: (1 - p1) * (0.72 + R() * 0.3), w: 0.006 + R() * 0.004, d: R() * 0.1, m: 0.05 + R() * 0.03, t: 0.4 + R() * 0.5 });
  }
  // one or two long loose blades from the plait's foot (the left palms of the frame)
  const loose = R() < 0.6 ? 1 + Math.floor(R() * 2) : 0;
  for (let i = 0; i < loose; i++) {
    const s = R() < 0.5 ? -1 : 1;
    leaves.push({ ax: 0, u: p0 + R() * 0.2, s, a: 0.35 + R() * 0.5, l: 0.2 + R() * 0.12, w: 0.0045 + R() * 0.002, d: 0.15 + R() * 0.3, m: 0.07, t: 0.2 });
  }
  return pack('woven', layer, axes, leaves, STRAW, R);
}

/** An olive branch: a twig, two to four side twigs, leaves in opposite pairs. */
function olive(R: () => number, layer: number): Frond {
  const axes: Axis[] = [{ parent: -1, at: 0, angle: 0, len: 1, arch: (R() - 0.5) * 0.7, flex: 0.85, w: 0.0062 }];
  const twigs = 2 + Math.floor(R() * 3);
  let side = R() < 0.5 ? -1 : 1;
  for (let i = 0; i < twigs; i++) {
    axes.push({ parent: 0, at: 0.24 + (i + R() * 0.7) * (0.5 / twigs), angle: side * (0.38 + R() * 0.4), len: 0.26 + R() * 0.24, arch: side * (R() - 0.3) * 0.5, flex: 1.1, w: 0.0036 });
    side = -side;
  }
  const leaves: Leaf[] = [];
  const pitch = [0.052, 0.043, 0.036][layer];
  axes.forEach((A, ax) => {
    const nodes = Math.max(3, Math.round(A.len / pitch));
    const first = ax === 0 ? 0.2 : 0.12;
    for (let i = 0; i < nodes; i++) {
      const u = first + (1 - first) * ((i + 0.5) / nodes);
      for (let s = -1; s <= 1; s += 2) {
        if (R() < 0.06) continue; // a leaf lost
        leaves.push({ ax, u: Math.min(0.99, u + (R() - 0.5) * 0.012), s, a: 0.5 + R() * 0.55, l: (0.058 + R() * 0.03) * (1 - 0.25 * u), w: 0.0115 + R() * 0.004, d: (R() - 0.35) * 0.5, m: 0.06 + R() * 0.07, t: (R() - 0.5) * 1.2 });
      }
    }
    leaves.push({ ax, u: 0.995, s: 1, a: R() * 0.2 - 0.1, l: 0.06, w: 0.012, d: 0, m: 0.08, t: 0 });
  });
  return pack('olive', layer, axes, leaves, OLIVE, R);
}

export function makeFrond(kind: Kind, layer: number, seed: number): Frond {
  const R = rng(seed);
  return kind === 'palm' ? palm(R, layer) : kind === 'woven' ? woven(R, layer) : olive(R, layer);
}

// --- pose and paint ---------------------------------------------------------------------------------------------

const SEG = 18;
const MAX_AXES = 6;
const MAX_LEAVES = 400;
const AX = new Float32Array(MAX_AXES * (SEG + 1) * 3);
const LF = new Float32Array(MAX_LEAVES * 8);
const BA = new Uint8Array(MAX_LEAVES);
const BB = new Uint8Array(MAX_LEAVES);
const S3 = new Float32Array(3);

function sampleAxis(a: number, u: number): void {
  const x = Math.min(SEG - 0.0001, Math.max(0, u * SEG));
  const i = Math.floor(x);
  const f = x - i;
  const o = (a * (SEG + 1) + i) * 3;
  S3[0] = AX[o] + (AX[o + 3] - AX[o]) * f;
  S3[1] = AX[o + 1] + (AX[o + 4] - AX[o + 1]) * f;
  S3[2] = AX[o + 2] + (AX[o + 5] - AX[o + 2]) * f;
}

export interface Pose {
  /** Base of the stem (px), the frond's length (px), its lean from upright (radians, clockwise). */
  x: number;
  y: number;
  L: number;
  lean: number;
  /** The wind's bend at the tip (radians, clockwise positive), the push from the pointer (same), and the local
   *  gust 0..1 (the leaflets' tremble and the olive's turned leaves follow it). */
  bend: number;
  push: number;
  gust: number;
  /** Seconds on the scene's clock. */
  t: number;
  /** The light: a unit-ish vector toward the sun on the screen (y down) and its strength 0..1. */
  lx: number;
  ly: number;
  lk: number;
  /** The pointer, or a radius of 0. */
  px: number;
  py: number;
  pr: number;
  pk: number;
}

/** Work out the axes and every leaf for a pose. Returns the top of the frond (smallest y) and its x extent. */
export function pose(f: Frond, P: Pose, ext?: { top: number; left: number; right: number }): void {
  const axes = f.axes;
  for (let a = 0; a < axes.length; a++) {
    const A = axes[a];
    let x = P.x, y = P.y, th0 = P.lean;
    if (A.parent >= 0) {
      sampleAxis(A.parent, A.at);
      x = S3[0]; y = S3[1]; th0 = S3[2] + A.angle;
    }
    const ds = (A.len * P.L) / SEG;
    const o = a * (SEG + 1) * 3;
    for (let k = 0; k <= SEG; k++) {
      const u = k / SEG;
      const th = th0 + A.arch * u + P.bend * A.flex * u * Math.sqrt(u) + P.push * u;
      AX[o + k * 3] = x; AX[o + k * 3 + 1] = y; AX[o + k * 3 + 2] = th;
      x += Math.sin(th) * ds; y -= Math.cos(th) * ds;
    }
  }
  const isOlive = f.kind === 'olive';
  const lively = 0.35 + 1.5 * P.gust;
  const sweep = P.bend * 0.55; // the leaflets are swept the way the frond bends
  for (let i = 0; i < f.n; i++) {
    sampleAxis(f.lax[i], f.lu[i]);
    const bx = S3[0], by = S3[1];
    const s = f.ls[i];
    let phi = S3[2] + s * f.la[i] + f.lm[i] * lively * Math.sin(f.lo[i] * P.t + f.lp[i]);
    phi += sweep * Math.cos(phi - S3[2]) * (0.6 + 0.8 * f.lr[i]);
    const len = f.ll[i] * P.L;
    if (P.pr > 0) {
      const mx = bx + Math.sin(phi) * len * 0.5 - P.px, my = by - Math.cos(phi) * len * 0.5 - P.py;
      const d = Math.hypot(mx, my);
      if (d < P.pr) {
        const fall = (1 - d / P.pr) ** 2;
        // turn the blade away from the pointer
        const c = Math.sin(phi) * -my - -Math.cos(phi) * -mx;
        phi -= (c > 0 ? 1 : -1) * fall * 0.85 * P.pk;
      }
    }
    const dx = Math.sin(phi), dy = -Math.cos(phi);
    const pt = phi + s * f.ld[i];
    const tx = bx + Math.sin(pt) * len, ty = by - Math.cos(pt) * len;
    const cx = bx + dx * len * 0.5, cy = by + dy * len * 0.5;
    let nx = -(ty - by), ny = tx - bx;
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl; ny /= nl;
    const w = Math.max(f.layer === 0 ? 1.1 : 1.4, f.lw[i] * P.L);
    const o = i * 8;
    LF[o] = bx; LF[o + 1] = by; LF[o + 2] = cx; LF[o + 3] = cy; LF[o + 4] = tx; LF[o + 5] = ty; LF[o + 6] = nx * w; LF[o + 7] = ny * w;
    const dot = (nx * P.lx + ny * P.ly) * P.lk;
    if (isOlive) {
      // the pale underside shows on some leaves at rest and on more as a gust turns them
      if (f.lr[i] < 0.2 + 0.55 * P.gust) { BA[i] = dot > 0 ? 4 : 3; BB[i] = 3; }
      else { const b = Math.max(0, Math.min(2, Math.round(1 + f.lt[i] * 0.8 + dot * 1.3))); BA[i] = b; BB[i] = Math.max(0, b - 1); }
    } else {
      const base = 2 + f.lt[i];
      BA[i] = Math.max(0, Math.min(4, Math.round(base + dot * 1.5)));
      BB[i] = Math.max(0, Math.min(4, Math.round(base - dot * 1.5 - 0.55)));
    }
    if (ext) {
      if (ty < ext.top) ext.top = ty;
      if (tx < ext.left) ext.left = tx;
      if (tx > ext.right) ext.right = tx;
    }
  }
  if (ext) {
    const o = SEG * 3;
    if (AX[o + 1] < ext.top) ext.top = AX[o + 1];
    if (AX[o] < ext.left) ext.left = AX[o];
    if (AX[o] > ext.right) ext.right = AX[o];
  }
}

function axisPath(ctx: CanvasRenderingContext2D, a: number, w0: number, taper: number): void {
  const o = a * (SEG + 1) * 3;
  for (let k = 0; k <= SEG; k++) {
    const th = AX[o + k * 3 + 2];
    const w = Math.max(0.5, w0 * (1 - taper * (k / SEG))) * 0.5;
    const x = AX[o + k * 3] - Math.cos(th) * w, y = AX[o + k * 3 + 1] - Math.sin(th) * w;
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let k = SEG; k >= 0; k--) {
    const th = AX[o + k * 3 + 2];
    const w = Math.max(0.5, w0 * (1 - taper * (k / SEG))) * 0.5;
    ctx.lineTo(AX[o + k * 3] + Math.cos(th) * w, AX[o + k * 3 + 1] + Math.sin(th) * w);
  }
  ctx.closePath();
}

/** Paint the frond posed last: leaves tone by tone (each blade's two halves), then its stem and twigs over them. */
export function paint(ctx: CanvasRenderingContext2D, f: Frond, P: Pose): void {
  const n = f.n;
  // an olive's twigs go under its leaves; a palm's rachis over its leaflets' feet
  if (f.kind === 'olive') paintAxes(ctx, f, P);
  for (let b = 0; b < 5; b++) {
    let any = false;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const o = i * 8;
      if (BA[i] === b) {
        any = true;
        ctx.moveTo(LF[o], LF[o + 1]);
        ctx.quadraticCurveTo(LF[o + 2] + LF[o + 6], LF[o + 3] + LF[o + 7], LF[o + 4], LF[o + 5]);
        ctx.quadraticCurveTo(LF[o + 2], LF[o + 3], LF[o], LF[o + 1]);
      }
      if (BB[i] === b) {
        any = true;
        ctx.moveTo(LF[o], LF[o + 1]);
        ctx.quadraticCurveTo(LF[o + 2] - LF[o + 6], LF[o + 3] - LF[o + 7], LF[o + 4], LF[o + 5]);
        ctx.quadraticCurveTo(LF[o + 2], LF[o + 3], LF[o], LF[o + 1]);
      }
    }
    if (any) { ctx.fillStyle = f.ramp[b]; ctx.fill(); }
  }
  if (f.kind !== 'olive') paintAxes(ctx, f, P);
}

function paintAxes(ctx: CanvasRenderingContext2D, f: Frond, P: Pose): void {
  ctx.beginPath();
  for (let a = 0; a < f.axes.length; a++) axisPath(ctx, a, Math.max(1.2, f.axes[a].w * P.L), 0.82);
  ctx.fillStyle = f.stem;
  ctx.fill();
  // the lit edge of the stem: a line down the side the sun is on
  const side = P.lx >= 0 ? 1 : -1;
  ctx.beginPath();
  for (let a = 0; a < f.axes.length; a++) {
    const w0 = Math.max(1.2, f.axes[a].w * P.L);
    if (w0 < 2.2) continue;
    const o = a * (SEG + 1) * 3;
    for (let k = 0; k <= SEG - 2; k++) {
      const th = AX[o + k * 3 + 2];
      const w = w0 * (1 - 0.82 * (k / SEG)) * 0.22 * side;
      const x = AX[o + k * 3] + Math.cos(th) * w, y = AX[o + k * 3 + 1] + Math.sin(th) * w;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
  }
  ctx.strokeStyle = f.stemLit;
  ctx.lineWidth = Math.max(0.8, f.axes[0].w * P.L * 0.3);
  ctx.lineCap = 'round';
  ctx.stroke();
}

/** The frond posed last as one flat shape (its shadow): every blade whole, the stem and twigs. Caller fills. */
export function silhouette(ctx: CanvasRenderingContext2D, f: Frond, P: Pose): void {
  for (let i = 0; i < f.n; i++) {
    const o = i * 8;
    ctx.moveTo(LF[o], LF[o + 1]);
    ctx.quadraticCurveTo(LF[o + 2] + LF[o + 6], LF[o + 3] + LF[o + 7], LF[o + 4], LF[o + 5]);
    ctx.quadraticCurveTo(LF[o + 2] - LF[o + 6], LF[o + 3] - LF[o + 7], LF[o], LF[o + 1]);
  }
  for (let a = 0; a < f.axes.length; a++) axisPath(ctx, a, Math.max(1.5, f.axes[a].w * P.L), 0.82);
}
